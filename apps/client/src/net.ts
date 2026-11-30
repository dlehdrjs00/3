/**
 * WebSocket 전송(room-core 계약 프로토콜 v1).
 *
 * - 같은 호스트의 /ws (https 면 wss). 요청마다 reqId 로 응답을 짝짓는다.
 * - 끊기면 지수 백오프(최대 10초)로 다시 연결하고, 묶여 있던 좌석이 있으면 먼저 resume 한다.
 * - 응답을 못 받은 명령(cmd)은 resume 뒤 **같은 봉투(같은 commandId)** 로 다시 보낸다.
 *   서버는 같은 좌석·같은 commandId 에 처음 처리한 결과를 그대로 돌려준다(중복 처리 없음).
 * - 결과를 알 수 없게 된 create/join 은 다시 보내지 않는다(방이 두 개 생기거나 좌석을 두 번 차지하지 않도록).
 * - 아직 보내지 못한 create/join 은 화면이 떠나면 취소하고(AbortSignal → cancel), 15초 안에 연결되지 않으면 실패로 알린다
 *   (나중에 연결이 돌아왔을 때 사용자가 포기한 방 만들기·입장이 뒤늦게 실행되지 않게).
 *   이미 보낸 뒤 취소된 create/join 의 응답(joined)은 쓰지 않고, 원래 묶음으로 되돌리거나(resume) 연결을 놓는다.
 * - 서버가 RATE_LIMITED(빈도 제한, 저장 안 함)로 답한 명령은 0.5~2초 뒤 **같은 봉투**로 자동으로 다시 보낸다.
 * - 지수 백오프 횟수는 연결이 열렸다는 것만으로 초기화하지 않는다(열리자마자 닫히는 연결에서 0.5초 고정 재시도가 되지 않게).
 *   좌석 복귀(joined)가 성공하거나 몇 초 동안 안정적으로 열려 있을 때만 0으로 되돌린다.
 */
import type {
  ClientMessage,
  CommandEnvelope,
  CommandResponse,
  JoinResult,
  ServerMessage,
} from '../../../packages/room-core/src/contracts.ts';
import { GAME_ID } from '../../../packages/word-mass/src/contracts.ts';
import { newReqId } from './ids.ts';

export class TransportError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'TransportError';
  }
}

export type ConnState = 'idle' | 'connecting' | 'open' | 'waiting';

export interface ConnStatus {
  state: ConnState;
  /** waiting 일 때 다음 연결 시도 시각(Date.now 기준) */
  retryAt: number | null;
  /** 연속 실패 횟수 */
  attempt: number;
}

/** 좌석 복귀가 더는 불가능할 때(키 불일치·방 삭제) 알리는 내부 사건 */
export interface ResumeFailed {
  t: 'resumeFailed';
  roomId: string;
  code: string;
  message: string;
}

export type ConnEvent = ServerMessage | ResumeFailed;

interface Pending {
  reqId: string;
  msg: ClientMessage;
  kind: 'create' | 'join' | 'cmd' | 'ping';
  sent: boolean;
  resolve: (m: ServerMessage) => void;
  reject: (e: TransportError) => void;
  /** 보낸 뒤 화면이 떠나 취소됨(응답이 와도 쓰지 않는다) */
  cancelled?: boolean;
  /** create/join: 연결 제한 시간 타이머 */
  connectTimer?: number;
  /** RATE_LIMITED 뒤 이 시각(Date.now) 전에는 다시 보내지 않는다 */
  notBefore?: number;
  rateTimer?: number;
  rateRetries?: number;
}

export interface RequestOptions {
  /** 화면이 떠날 때 abort 하면 아직 보내지 않은 요청을 취소한다 */
  signal?: AbortSignal;
}

interface Waiter {
  resolve: (r: JoinResult) => void;
  reject: (e: TransportError) => void;
}

const MAX_BACKOFF_MS = 10_000;
const BASE_BACKOFF_MS = 500;
const PING_EVERY_MS = 20_000;
const PING_TIMEOUT_MS = 8_000;
/** 열린 연결이 이만큼 유지되면 백오프 횟수를 0으로 되돌린다 */
const STABLE_OPEN_MS = 5_000;
/** 보내지 못한 create/join 을 들고 기다리는 최대 시간 */
export const CONNECT_TIMEOUT_MS = 15_000;
/** RATE_LIMITED 자동 재시도 간격(무작위)과 최대 횟수 */
const RATE_RETRY_MIN_MS = 500;
const RATE_RETRY_MAX_MS = 2_000;
const RATE_RETRY_MAX = 6;
/** 복귀를 다시 시도해도 소용없는 오류 */
const FATAL_RESUME = new Set(['BAD_KEY', 'ROOM_NOT_FOUND', 'BAD_REQUEST', 'UNKNOWN_GAME']);

export function wsUrl(): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}

export class Connection {
  private ws: WebSocket | null = null;
  private pending = new Map<string, Pending>();
  private binding: { roomId: string; reconnectKey: string } | null = null;
  private bound = false;
  private resumeInFlight: string | null = null;
  private resumeWaiters: Waiter[] = [];
  private attempt = 0;
  private reconnectTimer = 0;
  private pingTimer = 0;
  private pingDeadline = 0;
  private stableTimer = 0;
  private resumeRetryTimer = 0;
  private wanted = false;
  private listeners = new Set<(e: ConnEvent) => void>();
  private statusListeners = new Set<(s: ConnStatus) => void>();
  status: ConnStatus = { state: 'idle', retryAt: null, attempt: 0 };

  constructor(private readonly url: () => string = wsUrl) {
    window.addEventListener('online', () => this.retryNow());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.retryNow();
    });
  }

  on(fn: (e: ConnEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onStatus(fn: (s: ConnStatus) => void): () => void {
    this.statusListeners.add(fn);
    fn(this.status);
    return () => this.statusListeners.delete(fn);
  }

  /** 지금 묶여 있는(또는 묶으려는) 방 */
  boundRoom(): string | null {
    return this.binding?.roomId ?? null;
  }

  isBoundTo(roomId: string): boolean {
    return this.bound && this.binding?.roomId === roomId && this.isOpen();
  }

  // ---------------------------------------------------------------- 공개 요청

  create(options: unknown, opts: RequestOptions = {}): Promise<JoinResult> {
    return this.request({ t: 'create', reqId: newReqId(), gameId: GAME_ID, options }, 'create', opts.signal).then((m) => this.joinedResult(m));
  }

  join(code: string, opts: RequestOptions = {}): Promise<JoinResult> {
    return this.request({ t: 'join', reqId: newReqId(), gameId: GAME_ID, code }, 'join', opts.signal).then((m) => this.joinedResult(m));
  }

  /**
   * 요청 취소. 아직 보내지 않았으면 목록에서 빼고(서버는 모른다), 이미 보냈으면 응답을 쓰지 않도록 표시한다.
   * 어느 쪽이든 약속은 CANCELLED 로 거절된다.
   */
  cancel(reqId: string): void {
    const p = this.pending.get(reqId);
    if (!p || p.cancelled) return;
    this.clearPendingTimers(p);
    const err = new TransportError('CANCELLED', '요청을 취소했어요.');
    if (!p.sent) {
      this.pending.delete(reqId);
      p.reject(err);
      this.idleIfUnused();
      return;
    }
    p.cancelled = true;
    p.reject(err);
  }

  /** 좌석 복귀. 이후 끊겼다 다시 연결되면 자동으로 다시 복귀한다 */
  resume(roomId: string, reconnectKey: string): Promise<JoinResult> {
    const same = this.binding && this.binding.roomId === roomId && this.binding.reconnectKey === reconnectKey;
    if (!same) {
      this.binding = { roomId, reconnectKey };
      this.bound = false;
    }
    return new Promise<JoinResult>((resolve, reject) => {
      this.resumeWaiters.push({ resolve, reject });
      // 이미 같은 좌석에 묶여 있어도 최신 뷰를 받기 위해 한 번 더 복귀한다
      this.bound = false;
      this.wanted = true;
      this.ensureResume();
    });
  }

  command(env: CommandEnvelope): Promise<CommandResponse> {
    return this.request({ t: 'cmd', reqId: newReqId(), env }, 'cmd').then((m) => {
      if (m.t !== 'cmdResult') throw new TransportError('BAD_RESPONSE', '서버 응답 형식이 올바르지 않아요.');
      return m.response;
    });
  }

  /** 방을 떠난다: 좌석 묶음을 풀고 연결을 닫는다(상대 화면에 '연결 끊김'으로 보이게) */
  release(): void {
    this.binding = null;
    this.bound = false;
    this.wanted = false;
    this.resumeInFlight = null;
    this.rejectWaiters(new TransportError('RELEASED', '방을 떠났어요.'));
    for (const p of [...this.pending.values()]) {
      this.pending.delete(p.reqId);
      this.clearPendingTimers(p);
      p.reject(new TransportError('RELEASED', '방을 떠났어요.'));
    }
    window.clearTimeout(this.reconnectTimer);
    window.clearTimeout(this.resumeRetryTimer);
    this.dropSocket(false);
    this.attempt = 0;
    this.setStatus({ state: 'idle', retryAt: null, attempt: 0 });
  }

  // ---------------------------------------------------------------- 내부

  private joinedResult(m: ServerMessage): JoinResult {
    if (m.t !== 'joined') throw new TransportError('BAD_RESPONSE', '서버 응답 형식이 올바르지 않아요.');
    return m.result;
  }

  private request(msg: ClientMessage, kind: Pending['kind'], signal?: AbortSignal): Promise<ServerMessage> {
    return new Promise<ServerMessage>((resolve, reject) => {
      if (kind === 'cmd' && !this.binding) {
        reject(new TransportError('NOT_BOUND', '먼저 방에 들어가야 해요.'));
        return;
      }
      if (signal?.aborted) {
        reject(new TransportError('CANCELLED', '요청을 취소했어요.'));
        return;
      }
      const p: Pending = { reqId: msg.reqId, msg, kind, sent: false, resolve, reject };
      this.pending.set(p.reqId, p);
      if (kind === 'create' || kind === 'join') {
        p.connectTimer = window.setTimeout(() => this.connectTimedOut(p), CONNECT_TIMEOUT_MS);
        signal?.addEventListener('abort', () => this.cancel(p.reqId), { once: true });
      }
      this.wanted = true;
      this.flush();
    });
  }

  private clearPendingTimers(p: Pending): void {
    window.clearTimeout(p.connectTimer);
    window.clearTimeout(p.rateTimer);
  }

  /** 15초 안에 보내지 못한 create/join: 실패로 알리고, 다른 일이 없으면 재연결도 멈춘다 */
  private connectTimedOut(p: Pending): void {
    if (this.pending.get(p.reqId) !== p || p.sent) return;
    this.pending.delete(p.reqId);
    this.clearPendingTimers(p);
    p.reject(new TransportError('CONNECT_TIMEOUT', '서버에 연결하지 못했어요.'));
    this.idleIfUnused();
  }

  /** 묶인 좌석도, 기다리는 요청도 없으면 재연결을 멈추고 연결을 놓는다 */
  private idleIfUnused(): void {
    if (this.binding || this.pending.size > 0) return;
    this.wanted = false;
    window.clearTimeout(this.reconnectTimer);
    this.dropSocket(false);
    this.attempt = 0;
    this.setStatus({ state: 'idle', retryAt: null, attempt: 0 });
  }

  private isOpen(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  private setStatus(s: ConnStatus): void {
    this.status = s;
    for (const fn of [...this.statusListeners]) fn(s);
  }

  private emit(e: ConnEvent): void {
    for (const fn of [...this.listeners]) {
      try {
        fn(e);
      } catch (err) {
        console.error('[연결] 처리 중 오류', err);
      }
    }
  }

  private connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) return;
    window.clearTimeout(this.reconnectTimer);
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url());
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    this.bound = false;
    // 이전 소켓에서 보낸 복귀 요청은 이 소켓과 무관하다
    this.resumeInFlight = null;
    this.setStatus({ state: 'connecting', retryAt: null, attempt: this.attempt });
    ws.onopen = () => {
      if (this.ws !== ws) return;
      // 열렸다는 것만으로 백오프를 초기화하지 않는다(곧바로 닫히는 연결 대비). 몇 초 유지되면 초기화
      window.clearTimeout(this.stableTimer);
      this.stableTimer = window.setTimeout(() => {
        if (this.ws === ws && this.isOpen()) this.attempt = 0;
      }, STABLE_OPEN_MS);
      this.setStatus({ state: 'open', retryAt: null, attempt: this.attempt });
      this.startPing();
      if (this.binding) this.ensureResume();
      this.flush();
    };
    ws.onmessage = (ev: MessageEvent) => {
      if (this.ws !== ws) return;
      this.onMessage(ev.data);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.onSocketGone();
    };
    ws.onerror = () => {
      // close 이벤트에서 정리한다
    };
  }

  /** 소켓을 버린다. reconnect=true 면 곧바로 끊김 처리(재연결 예약)까지 한다 */
  private dropSocket(reconnect: boolean): void {
    const ws = this.ws;
    if (!ws) return;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
    try {
      ws.close();
    } catch {
      // 무시
    }
    if (reconnect) this.onSocketGone();
    else {
      this.ws = null;
      this.bound = false;
      this.resumeInFlight = null;
      window.clearTimeout(this.stableTimer);
      this.stopPing();
    }
  }

  private onSocketGone(): void {
    this.ws = null;
    this.bound = false;
    this.resumeInFlight = null;
    window.clearTimeout(this.stableTimer);
    this.stopPing();
    for (const p of [...this.pending.values()]) {
      if (!p.sent) continue;
      if (p.kind === 'cmd') {
        // 같은 봉투로 다시 보낸다(resume 뒤)
        p.sent = false;
      } else if (p.cancelled) {
        this.pending.delete(p.reqId);
      } else {
        this.pending.delete(p.reqId);
        this.clearPendingTimers(p);
        p.reject(
          new TransportError(
            'DISCONNECTED',
            p.kind === 'ping' ? '연결이 끊겼어요.' : '연결이 끊겨 요청 결과를 알 수 없어요. 잠시 뒤 다시 시도해 주세요.',
          ),
        );
      }
    }
    if (this.wanted && (this.binding || this.pending.size > 0)) this.scheduleReconnect();
    else this.setStatus({ state: 'idle', retryAt: null, attempt: this.attempt });
  }

  private scheduleReconnect(): void {
    window.clearTimeout(this.reconnectTimer);
    const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** this.attempt);
    const delay = Math.min(MAX_BACKOFF_MS, Math.round(exp * (0.75 + Math.random() * 0.5)));
    this.attempt += 1;
    const retryAt = Date.now() + delay;
    this.setStatus({ state: 'waiting', retryAt, attempt: this.attempt });
    this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
  }

  /** 온라인 복귀·화면 복귀 때 기다리지 않고 바로 연결 */
  retryNow(): void {
    if (this.status.state === 'waiting') {
      window.clearTimeout(this.reconnectTimer);
      this.connect();
    } else if (this.isOpen()) {
      // 잠든 사이 끊겼을 수 있으니 확인
      this.sendPing();
    }
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = window.setInterval(() => this.sendPing(), PING_EVERY_MS);
  }

  private stopPing(): void {
    window.clearInterval(this.pingTimer);
    window.clearTimeout(this.pingDeadline);
  }

  private sendPing(): void {
    if (!this.isOpen()) return;
    window.clearTimeout(this.pingDeadline);
    this.pingDeadline = window.setTimeout(() => {
      // 응답이 없으면 죽은 연결로 보고 새로 연결한다
      this.dropSocket(true);
    }, PING_TIMEOUT_MS);
    // 오류 응답(예: RATE_LIMITED)도 서버가 살아 있다는 뜻이다. 끊김(DISCONNECTED·RELEASED)만 그대로 둔다
    this.request({ t: 'ping', reqId: newReqId() }, 'ping').then(
      () => window.clearTimeout(this.pingDeadline),
      (e: unknown) => {
        const code = e instanceof TransportError ? e.code : '';
        if (code !== 'DISCONNECTED' && code !== 'RELEASED') window.clearTimeout(this.pingDeadline);
      },
    );
  }

  private ensureResume(): void {
    if (!this.binding) return;
    if (!this.isOpen()) {
      this.connect();
      return;
    }
    if (this.resumeInFlight) return;
    const reqId = newReqId();
    this.resumeInFlight = reqId;
    this.rawSend({ t: 'resume', reqId, gameId: GAME_ID, roomId: this.binding.roomId, reconnectKey: this.binding.reconnectKey });
  }

  private flush(): void {
    if (!this.isOpen()) {
      this.connect();
      return;
    }
    const canCmd = this.bound && !this.resumeInFlight;
    const now = Date.now();
    for (const p of this.pending.values()) {
      if (p.sent || p.cancelled) continue;
      if (p.notBefore !== undefined && p.notBefore > now) continue;
      if (p.kind === 'cmd' && !canCmd) continue;
      // 새 판(create)은 옛 방 좌석에 묶인 연결에서 보내야 하므로 복귀가 끝난 뒤 보낸다
      if (p.kind === 'create' && this.binding && !canCmd) continue;
      p.sent = true;
      this.rawSend(p.msg);
    }
  }

  private rawSend(msg: ClientMessage): void {
    try {
      this.ws?.send(JSON.stringify(msg));
    } catch {
      this.dropSocket(true);
    }
  }

  private rejectWaiters(e: TransportError): void {
    const ws = this.resumeWaiters;
    this.resumeWaiters = [];
    for (const w of ws) w.reject(e);
  }

  private onMessage(data: unknown): void {
    let m: ServerMessage;
    try {
      m = JSON.parse(String(data)) as ServerMessage;
    } catch {
      return;
    }
    if (!m || typeof m !== 'object' || typeof (m as { t?: unknown }).t !== 'string') return;
    const reqId = 'reqId' in m ? (m as { reqId?: string }).reqId : undefined;

    // 좌석 복귀 응답
    if (reqId !== undefined && reqId === this.resumeInFlight) {
      this.resumeInFlight = null;
      if (m.t === 'joined') {
        if (this.binding && m.result.roomId !== this.binding.roomId) {
          // 그 사이 다른 방으로 옮겨 갔다: 지금 방으로 다시 복귀한다
          this.ensureResume();
          return;
        }
        this.attempt = 0;
        this.bound = true;
        this.binding = { roomId: m.result.roomId, reconnectKey: m.result.reconnectKey };
        const ws = this.resumeWaiters;
        this.resumeWaiters = [];
        for (const w of ws) w.resolve(m.result);
        this.emit(m);
        this.flush();
        return;
      }
      if (m.t === 'error') {
        const roomId = this.binding?.roomId ?? '';
        if (FATAL_RESUME.has(m.code)) {
          this.binding = null;
          this.bound = false;
          const err = new TransportError(m.code, m.message);
          this.rejectWaiters(err);
          for (const p of [...this.pending.values()]) {
            if (p.kind === 'cmd' || p.kind === 'create') {
              this.pending.delete(p.reqId);
              this.clearPendingTimers(p);
              p.reject(err);
            }
          }
          this.emit({ t: 'resumeFailed', roomId, code: m.code, message: m.message });
          this.flush();
        } else if (m.code === 'RATE_LIMITED') {
          // 빈도 제한: 연결은 그대로 두고 잠시 뒤 다시 복귀한다
          window.clearTimeout(this.resumeRetryTimer);
          this.resumeRetryTimer = window.setTimeout(() => this.ensureResume(), rateDelay());
        } else {
          // 서버 종료 중·내부 오류: 잠시 뒤 다시 연결해서 복귀
          this.dropSocket(true);
        }
        return;
      }
    }

    if (reqId !== undefined) {
      const p = this.pending.get(reqId);
      if (p) {
        if (p.cancelled) {
          // 화면이 떠난 뒤 도착한 응답: 쓰지 않는다
          this.pending.delete(reqId);
          this.clearPendingTimers(p);
          if (m.t === 'joined') this.dropUnwantedSeat();
          else this.idleIfUnused();
          return;
        }
        if (m.t === 'error') {
          if (p.kind === 'cmd' && m.code === 'NOT_BOUND' && this.binding) {
            // 서버가 좌석 묶음을 잃었다: 복귀 뒤 같은 봉투로 다시 보낸다
            p.sent = false;
            this.bound = false;
            this.ensureResume();
            return;
          }
          if (p.kind === 'cmd' && m.code === 'RATE_LIMITED' && (p.rateRetries ?? 0) < RATE_RETRY_MAX) {
            // 빈도 제한(저장 안 함): 잠시 뒤 같은 봉투(같은 commandId)로 다시 보낸다
            p.rateRetries = (p.rateRetries ?? 0) + 1;
            p.sent = false;
            const delay = rateDelay();
            p.notBefore = Date.now() + delay;
            window.clearTimeout(p.rateTimer);
            p.rateTimer = window.setTimeout(() => this.flush(), delay);
            return;
          }
          this.pending.delete(reqId);
          this.clearPendingTimers(p);
          p.reject(new TransportError(m.code, m.message));
          return;
        }
        this.pending.delete(reqId);
        this.clearPendingTimers(p);
        if (m.t === 'joined') {
          this.attempt = 0;
          this.bound = true;
          this.binding = { roomId: m.result.roomId, reconnectKey: m.result.reconnectKey };
        }
        p.resolve(m);
        this.emit(m);
        return;
      }
    }
    this.emit(m);
  }

  /**
   * 취소된 create/join 이 서버에서 처리되어 이 연결이 원치 않는 좌석에 묶였다.
   * 원래 묶음이 있으면 그 좌석으로 다시 복귀하고, 없으면 (다른 요청이 없을 때) 연결을 놓아 그 좌석이 '접속 중'으로 남지 않게 한다.
   */
  private dropUnwantedSeat(): void {
    if (this.binding) {
      this.bound = false;
      this.ensureResume();
      return;
    }
    this.bound = false;
    if (this.pending.size === 0) {
      this.dropSocket(false);
      this.idleIfUnused();
    }
  }
}

function rateDelay(): number {
  return Math.round(RATE_RETRY_MIN_MS + Math.random() * (RATE_RETRY_MAX_MS - RATE_RETRY_MIN_MS));
}

/** 앱 전체에서 연결 하나 */
let shared: Connection | null = null;
export function connection(): Connection {
  if (!shared) shared = new Connection();
  return shared;
}
