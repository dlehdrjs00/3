/**
 * WebSocket 전송(room-core 계약 프로토콜 v1).
 *
 * - 같은 호스트의 /ws (https 면 wss). 요청마다 reqId 로 응답을 짝짓는다.
 * - 끊기면 지수 백오프(최대 10초)로 다시 연결하고, 묶여 있던 좌석이 있으면 먼저 resume 한다.
 * - 응답을 못 받은 명령(cmd)은 resume 뒤 **같은 봉투(같은 commandId)** 로 다시 보낸다.
 *   서버는 같은 좌석·같은 commandId 에 처음 처리한 결과를 그대로 돌려준다(중복 처리 없음).
 * - create/join 은 요청 키(requestKey, 좌석 복구 계약 v2 R1)를 싣는다. 서버는 같은 키를 한 번만 실행하고, 다시 오면 처음 배정한
 *   방·좌석을 돌려준다(recovered). 그래서 **응답 유실**(보낸 뒤 연결이 끊김)이면, 그 요청을 기다리는 화면이 살아 있는 동안
 *   다시 연결되는 대로 **같은 메시지(같은 키·같은 내용)** 를 다시 보낸다(새 판은 옛 방 좌석 복귀 뒤). 끊긴 뒤 15초 안에 다시 싣지
 *   못하면 UNCONFIRMED(결과 미확인)로 알린다. 보류 기록(pending.ts)은 부른 쪽이 남겨 두고 나중에 recover로 확인한다.
 *   요청 키가 없는 create/join(시험·구버전 호환)은 예전처럼 다시 보내지 않고 DISCONNECTED로 끝낸다.
 * - **의도한 떠남**(화면이 떠나 AbortSignal → cancel)은 응답 유실과 다르다: 자동 재전송을 멈춘다. 아직 한 번도 싣지 않았으면
 *   서버는 모른다. 이미 실었으면 늦게 온 응답을 화면에 쓰지 않고(원래 묶음으로 되돌리거나 연결을 놓음) onLate로만 알려
 *   부른 쪽이 좌석을 기록하게 한다(좌석 반납 leave는 범위 밖, R9). 15초 안에 연결되지 않은 create/join 도 실패로 알린다.
 * - recover(R4)는 실행하지 않고 그 키의 결과만 묻는다. 끊기면 다시 보내지 않고 DISCONNECTED(부른 쪽이 나중에 다시 확인).
 * - 오류(TransportError)에는 info가 붙는다: reply(서버가 이 요청에 직접 답한 오류) · maybeSent(이 탭이 이 요청을 소켓에 실은 적이 있음).
 *   보류 기록을 지울지(결과 확정) 남길지(결과 미확인)는 부른 쪽이 이것으로 정한다.
 * - 서버가 RATE_LIMITED(빈도 제한, 저장 안 함)로 답한 명령은 0.5~2초 뒤 **같은 봉투**로 자동으로 다시 보낸다.
 * - 지수 백오프 횟수는 연결이 열렸다는 것만으로 초기화하지 않는다(열리자마자 닫히는 연결에서 0.5초 고정 재시도가 되지 않게).
 *   좌석 복귀(joined)가 성공하거나 몇 초 동안 안정적으로 열려 있을 때만 0으로 되돌린다.
 * - 서버가 제한으로 닫은 연결(1008 정책 위반·처리 비용 폭주, 1009 메시지 너무 큼, 1013 IP당 연결 수 상한)은 곧바로 다시 붙지 않는다:
 *   첫 재연결을 몇 초 뒤로 미루고 거듭되면 늘린다. 이 벌점은 좌석 복귀 성공만으로는 풀지 않고, 연결이 몇 초 안정적으로 열려 있어야 푼다
 *   (복귀 직후 다시 닫히는 고리에서 0.5초 간격 재연결 폭주가 되지 않게). 벌점 중에는 화면 복귀·온라인 사건도 그 기다림을 앞당기지 않는다
 *   ([지금 다시 연결]을 직접 누를 때만 앞당긴다). 1009로 닫혔으면 답을 못 받은 명령을 같은 봉투로 다시
 *   보내지 않고 TOO_LARGE로 끝낸다(같은 프레임이 같은 이유로 다시 닫히는 고리 방지). 보내기 전에도 프레임 크기를 재어
 *   MAX_FRAME_BYTES를 넘는 명령은 보내지 않는다.
 * - ping은 응답을 기다리는 동안이나 직전 ping 뒤 MIN_PING_GAP_MS 안에는 다시 보내지 않는다(화면 전환·온라인 사건이 잦아도
 *   서버의 ping 버킷에 닿지 않게).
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

export interface TransportInfo {
  /** 서버가 이 요청에 직접 답한 오류다(전송 계층이 만든 끊김·취소·시간 초과가 아님) */
  reply?: boolean;
  /** 이 탭이 이 요청을 소켓에 실은 적이 있다(서버에 닿았을 수 있음) */
  maybeSent?: boolean;
}

export class TransportError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly info: TransportInfo = {},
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
  kind: 'create' | 'join' | 'recover' | 'cmd' | 'ping';
  sent: boolean;
  /** 한 번이라도 소켓에 실었다(지금 sent가 아니어도: 끊겨서 다시 보낼 차례) */
  everSent?: boolean;
  /** 보낸 뒤 화면이 떠나(취소) 쓰지 않게 된 요청의 응답이 오면 알린다 */
  onLate?: (m: ServerMessage) => void;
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
  /** 화면이 떠날 때(의도한 떠남) abort 하면 요청을 취소한다: 아직 싣지 않았으면 보내지 않고, 실었으면 자동 재전송을 멈춘다 */
  signal?: AbortSignal;
}

export interface SeatRequestOptions extends RequestOptions {
  /** 좌석 복구 계약 v2 R1: 보내기 전에 만든 요청 키(같은 요청을 다시 보낼 때는 같은 키) */
  requestKey?: string;
  /** 취소한 뒤(이미 실은 요청) 늦게 도착한 응답(joined 또는 error). 화면에는 쓰지 않고 좌석 기록 등에만 쓴다 */
  onLate?: (m: ServerMessage) => void;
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
/** 서버가 제한으로 닫을 때 쓰는 close 코드(1008 정책 위반·홍수, 1009 메시지 너무 큼, 1013 연결 수 상한) */
const LIMIT_CLOSE_CODES = new Set([1008, 1009, 1013]);
/** 제한으로 닫힌 뒤 첫 재연결까지 최소 대기. 거듭되면 두 배씩(최대 LIMIT_MAX_BACKOFF_MS) */
export const LIMIT_MIN_BACKOFF_MS = 3_000;
const LIMIT_MAX_BACKOFF_MS = 30_000;
/**
 * 보낼 수 있는 한 프레임의 최대 바이트(UTF-8). 정상 명령은 1~수 KB다(본문 200자, 보내기 전에 공백·보이지 않는 문자를 정리).
 * 넘는 명령은 보내지 않고 TOO_LARGE로 거절한다(서버 maxPayload에 닿아 1009로 끊기고 다시 보내는 고리 방지).
 */
export const MAX_FRAME_BYTES = 16 * 1024;
/** ping 사이 최소 간격(응답을 기다리는 중에는 새 ping을 보내지 않는다) */
const MIN_PING_GAP_MS = 2_000;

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
  /** 서버가 제한(1008·1009·1013)으로 닫은 횟수. 연결이 몇 초 안정적으로 열려 있어야 0이 된다 */
  private limitStrikes = 0;
  private lastPingAt = 0;
  private pingInFlight = false;
  private reconnectTimer = 0;
  private pingTimer = 0;
  private pingDeadline = 0;
  private stableTimer = 0;
  private resumeRetryTimer = 0;
  private wanted = false;
  private listeners = new Set<(e: ConnEvent) => void>();
  private statusListeners = new Set<(s: ConnStatus) => void>();
  status: ConnStatus = { state: 'idle', retryAt: null, attempt: 0 };

  private readonly onOnline = (): void => this.retryNow(false);
  private readonly onVisible = (): void => {
    if (document.visibilityState === 'visible') this.retryNow(false);
  };

  constructor(private readonly url: () => string = wsUrl) {
    // 온라인 복귀·화면 복귀는 저절로 일어나는 사건이다: 서버가 제한으로 닫은 벌점 중에는 기다림을 줄이지 않는다
    window.addEventListener('online', this.onOnline);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  /** 잠깐 쓰는 연결(보류 기록 확인용)을 버린다: 요청·묶음을 정리하고 창 사건 처리기도 뗀다 */
  dispose(): void {
    this.release();
    window.removeEventListener('online', this.onOnline);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.listeners.clear();
    this.statusListeners.clear();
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

  create(options: unknown, opts: SeatRequestOptions = {}): Promise<JoinResult> {
    const msg: ClientMessage = { t: 'create', reqId: newReqId(), gameId: GAME_ID, options };
    if (opts.requestKey) msg.requestKey = opts.requestKey;
    return this.request(msg, 'create', opts.signal, opts.onLate).then((m) => this.joinedResult(m));
  }

  join(code: string, opts: SeatRequestOptions = {}): Promise<JoinResult> {
    const msg: ClientMessage = { t: 'join', reqId: newReqId(), gameId: GAME_ID, code };
    if (opts.requestKey) msg.requestKey = opts.requestKey;
    return this.request(msg, 'join', opts.signal, opts.onLate).then((m) => this.joinedResult(m));
  }

  /**
   * 좌석 복구 계약 v2 R4: 요청 키의 결과만 묻는다(실행하지 않음). 찾으면 joined(result.recovered = true)이고 이 연결이 그 좌석에 묶인다.
   * abandon=true면 서버에 기록이 없을 때 '포기' 묘비를 남겨, 늦게 도착한 원래 요청이 나중에 실행되지 않게 한다.
   * 끊기면 다시 보내지 않는다(DISCONNECTED).
   */
  recover(requestKey: string, abandon: boolean, opts: RequestOptions = {}): Promise<JoinResult> {
    return this.request({ t: 'recover', reqId: newReqId(), gameId: GAME_ID, requestKey, abandon }, 'recover', opts.signal).then((m) => this.joinedResult(m));
  }

  /** 서버가 제한(1008·1009·1013)으로 닫은 벌점 중인가(이때는 덧붙는 확인 연결을 열지 않는다) */
  penalized(): boolean {
    return this.limitStrikes > 0;
  }

  /**
   * 요청 취소. 아직 보내지 않았으면 목록에서 빼고(서버는 모른다), 이미 보냈으면 응답을 쓰지 않도록 표시한다.
   * 어느 쪽이든 약속은 CANCELLED 로 거절된다.
   */
  cancel(reqId: string): void {
    const p = this.pending.get(reqId);
    if (!p || p.cancelled) return;
    this.clearPendingTimers(p);
    if (!p.sent) {
      // 지금 소켓에 실려 있지 않다: 목록에서 빼면 다시 보내지 않는다(전에 실은 적이 있으면 서버에 닿았을 수 있음)
      this.pending.delete(reqId);
      p.reject(new TransportError('CANCELLED', '요청을 취소했어요.', { maybeSent: !!p.everSent }));
      this.idleIfUnused();
      return;
    }
    p.cancelled = true;
    p.reject(new TransportError('CANCELLED', '요청을 취소했어요.', { maybeSent: true }));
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
      if (!p.cancelled) p.reject(new TransportError('RELEASED', '방을 떠났어요.', { maybeSent: !!p.everSent }));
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

  private request(msg: ClientMessage, kind: Pending['kind'], signal?: AbortSignal, onLate?: (m: ServerMessage) => void): Promise<ServerMessage> {
    return new Promise<ServerMessage>((resolve, reject) => {
      if (kind === 'cmd' && !this.binding) {
        reject(new TransportError('NOT_BOUND', '먼저 방에 들어가야 해요.'));
        return;
      }
      if (signal?.aborted) {
        reject(new TransportError('CANCELLED', '요청을 취소했어요.'));
        return;
      }
      const p: Pending = { reqId: msg.reqId, msg, kind, sent: false, resolve, reject, onLate };
      this.pending.set(p.reqId, p);
      if (kind === 'create' || kind === 'join' || kind === 'recover') {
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

  /**
   * 15초 안에 (다시) 싣지 못한 create/join/recover: 실패로 알리고, 다른 일이 없으면 재연결도 멈춘다.
   * 한 번이라도 실었던 요청이면 결과를 모르는 것이므로 UNCONFIRMED(보류 기록은 부른 쪽이 남긴다)
   */
  private connectTimedOut(p: Pending): void {
    if (this.pending.get(p.reqId) !== p || p.sent) return;
    this.pending.delete(p.reqId);
    this.clearPendingTimers(p);
    if (p.everSent) p.reject(new TransportError('UNCONFIRMED', '연결이 끊겨 결과를 아직 확인하지 못했어요.', { maybeSent: true }));
    else p.reject(new TransportError('CONNECT_TIMEOUT', '서버에 연결하지 못했어요.'));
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
        if (this.ws === ws && this.isOpen()) {
          this.attempt = 0;
          this.limitStrikes = 0;
        }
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
    ws.onclose = (ev: CloseEvent) => {
      if (this.ws !== ws) return;
      this.onSocketGone(ev.code);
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

  private onSocketGone(closeCode = 0): void {
    this.ws = null;
    this.bound = false;
    this.resumeInFlight = null;
    window.clearTimeout(this.stableTimer);
    this.stopPing();
    if (LIMIT_CLOSE_CODES.has(closeCode)) this.limitStrikes += 1;
    for (const p of [...this.pending.values()]) {
      if (!p.sent) continue;
      if (p.kind === 'cmd' && closeCode === 1009) {
        // 서버가 '메시지가 너무 크다'며 닫았다: 같은 봉투를 다시 보내면 같은 이유로 또 닫힌다. 다시 보내지 않고 끝낸다
        this.pending.delete(p.reqId);
        this.clearPendingTimers(p);
        p.reject(new TransportError('TOO_LARGE', '보낼 내용이 너무 커서 서버가 받지 않았어요.'));
      } else if (p.kind === 'cmd') {
        // 같은 봉투로 다시 보낸다(resume 뒤)
        p.sent = false;
      } else if (p.cancelled) {
        // 의도한 떠남 뒤의 요청: 다시 보내지 않는다
        this.pending.delete(p.reqId);
      } else if ((p.kind === 'create' || p.kind === 'join') && hasRequestKey(p.msg)) {
        // 응답 유실: 서버가 실행했는지 모른다. 같은 키·같은 내용으로 다시 연결되면 다시 보낸다(서버가 한 번만 실행, R3).
        // 끊긴 때부터 15초 안에 다시 싣지 못하면 UNCONFIRMED
        p.sent = false;
        window.clearTimeout(p.connectTimer);
        p.connectTimer = window.setTimeout(() => this.connectTimedOut(p), CONNECT_TIMEOUT_MS);
      } else {
        this.pending.delete(p.reqId);
        this.clearPendingTimers(p);
        p.reject(
          new TransportError(
            'DISCONNECTED',
            p.kind === 'ping' ? '연결이 끊겼어요.' : '연결이 끊겨 요청 결과를 알 수 없어요. 잠시 뒤 다시 시도해 주세요.',
            { maybeSent: true },
          ),
        );
      }
    }
    if (this.wanted && (this.binding || this.pending.size > 0)) this.scheduleReconnect();
    else this.setStatus({ state: 'idle', retryAt: null, attempt: this.attempt });
  }

  private scheduleReconnect(): void {
    window.clearTimeout(this.reconnectTimer);
    const jitter = 0.75 + Math.random() * 0.5;
    const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** this.attempt);
    let delay = Math.min(MAX_BACKOFF_MS, Math.round(exp * jitter));
    if (this.limitStrikes > 0) {
      // 서버가 제한으로 닫았다: 최소 몇 초, 거듭되면 두 배씩(좌석 복귀가 성공해도 줄이지 않는다)
      const floor = Math.min(LIMIT_MAX_BACKOFF_MS, LIMIT_MIN_BACKOFF_MS * 2 ** (this.limitStrikes - 1));
      delay = Math.max(delay, Math.round(floor * jitter));
    }
    this.attempt += 1;
    const retryAt = Date.now() + delay;
    this.setStatus({ state: 'waiting', retryAt, attempt: this.attempt });
    this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
  }

  /**
   * 기다리지 않고 바로 연결([지금 다시 연결] = manual). 온라인 복귀·화면 복귀(manual=false)는 서버가 제한(1008·1009·1013)으로
   * 닫은 벌점 중이면 예약된 재연결을 앞당기지 않는다(화면 전환이 잦아도 재연결이 몰리지 않게)
   */
  retryNow(manual = true): void {
    if (this.status.state === 'waiting') {
      if (!manual && this.limitStrikes > 0) return;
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
    this.pingInFlight = false;
  }

  private sendPing(): void {
    if (!this.isOpen()) return;
    // 응답을 기다리는 중이거나 방금 보냈으면 보내지 않는다(화면 전환이 잦아도 ping이 몰리지 않게)
    if (this.pingInFlight || Date.now() - this.lastPingAt < MIN_PING_GAP_MS) return;
    this.pingInFlight = true;
    this.lastPingAt = Date.now();
    window.clearTimeout(this.pingDeadline);
    this.pingDeadline = window.setTimeout(() => {
      // 응답이 없으면 죽은 연결로 보고 새로 연결한다
      this.pingInFlight = false;
      this.dropSocket(true);
    }, PING_TIMEOUT_MS);
    // 오류 응답(예: RATE_LIMITED)도 서버가 살아 있다는 뜻이다. 끊김(DISCONNECTED·RELEASED)만 그대로 둔다
    const ws = this.ws;
    const settle = (): void => {
      if (this.ws === ws) this.pingInFlight = false;
    };
    this.request({ t: 'ping', reqId: newReqId() }, 'ping').then(
      () => {
        settle();
        window.clearTimeout(this.pingDeadline);
      },
      (e: unknown) => {
        settle();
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
      const raw = JSON.stringify(p.msg);
      if (p.kind === 'cmd' && utf8Length(raw) > MAX_FRAME_BYTES) {
        // 서버가 받지 않을 크기: 보내지 않고 끝낸다(1009로 끊기고 다시 보내는 고리 방지)
        this.pending.delete(p.reqId);
        this.clearPendingTimers(p);
        p.reject(new TransportError('TOO_LARGE', '보낼 내용이 너무 커서 보내지 않았어요.'));
        continue;
      }
      p.sent = true;
      p.everSent = true;
      this.rawSendText(raw);
    }
  }

  private rawSend(msg: ClientMessage): void {
    this.rawSendText(JSON.stringify(msg));
  }

  private rawSendText(raw: string): void {
    try {
      this.ws?.send(raw);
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
              // 서버가 이 요청에 답한 것이 아니다(옛 방 복귀 실패). 전에 실었던 새 판 요청이면 결과를 모른다
              if (!p.cancelled) p.reject(new TransportError(m.code, m.message, { maybeSent: !!p.everSent }));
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
          // 화면이 떠난 뒤 도착한 응답: 화면에는 쓰지 않는다. 부른 쪽이 좌석·보류 기록만 정리하게 알린다(onLate)
          this.pending.delete(reqId);
          this.clearPendingTimers(p);
          try {
            p.onLate?.(m);
          } catch (err) {
            console.error('[연결] 늦은 응답 처리 중 오류', err);
          }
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
          p.reject(new TransportError(m.code, m.message, { reply: true, maybeSent: true }));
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

/** 요청 키를 실은 create/join 인가(응답을 잃으면 같은 메시지로 다시 보낼 수 있다) */
function hasRequestKey(msg: ClientMessage): boolean {
  return (msg.t === 'create' || msg.t === 'join') && typeof msg.requestKey === 'string' && msg.requestKey.length > 0;
}

/** 문자열의 UTF-8 바이트 수 */
function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      // 대리 쌍(4바이트)
      n += 4;
      i += 1;
    } else n += 3;
  }
  return n;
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
