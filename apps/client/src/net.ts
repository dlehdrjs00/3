/**
 * 실제 방 서버용 WebSocket 클라이언트.
 *
 *  - 주소: 현재 location 기준 ws/wss + '/ws'
 *  - create/join/resume: reqId로 응답(joined/join-error) 매칭
 *  - localStorage 'de:session' = {gameId, roomId, seatId, reconnectKey, roomCode}
 *  - 끊기면 지수 백오프(0.5초→8초)로 재연결 후 자동 resume, 'replaced'를 받으면 재연결 중단
 *  - command: commandId(crypto.randomUUID 또는 대체), expectedVersion = 마지막으로 본 version
 *    응답이 8초 안에 없으면 재연결 → resume 후 같은 commandId로 재전송(중복이면 서버가 원래 영수증을 돌려줌)
 *  - 영수증: accepted 조용히 / rejected 토스트 / stale 최신 뷰 반영 후 의도가 유효하면 새 commandId로 1회 재시도 / duplicate 무시
 *  - ping/pong 5초마다 → 서버 시계 오프셋(RTT/2 보정, 이동 평균) → serverNow()
 *  - 살아 있는지 확인: 보낸 ping에 LIVENESS_TIMEOUT_MS 동안 아무 메시지도 없으면(반쯤 열린 '좀비' 소켓) 소켓을 버리고 재연결.
 *    화면 복귀(visibilitychange)·온라인 전환 때는 곧바로 ping을 보내 확인한다.
 *    죽은 소켓의 close()는 닫기 핸드셰이크가 끝나지 않아 onclose가 한참(수십 초) 늦으므로 기다리지 않고 끊긴 것으로 처리한다.
 */
import { GAME_ID } from '@de/devils-edit/client-safe';
import type { CommandMap, CommandType, GameView } from '@de/devils-edit/client-safe';
import type { ClientMessage, CommandEnvelope, CommandReceipt, JoinResult, ServerMessage } from '@de/room-core/contract';
import { BaseClient, type CommandOptions, type GameClient } from './client';
import { ClockEstimator, sampleFromPong } from './lib/clock';
import {
  COMMAND_TIMEOUT_MS,
  LIVENESS_TIMEOUT_MS,
  PING_INTERVAL_MS,
  REQUEST_TIMEOUT_MS,
  backoffDelay,
  decideReceipt,
  isNewerOrSame,
  makeCommandId,
  shouldRetryStale,
  staleRetryDelay,
  STALE_GIVE_UP_MESSAGE,
  wsUrlFor,
  type CommandOutcome,
} from './lib/netlogic';
import { clearSession, defaultStorage, loadSession, saveSession, type KeyValueStorage, type SavedSession } from './lib/session';

interface PendingCommand {
  envelope: CommandEnvelope;
  isStillValid?: (v: GameView) => boolean;
  retries: number;
  /** 실제로 소켓에 실어 보낸 횟수 중 응답 없이 시간 초과된 횟수 */
  timeouts: number;
  sent: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  resolve: (o: CommandOutcome) => void;
}

interface PendingRequest {
  resolve: (m: ServerMessage<GameView>) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

type JoinReply = Extract<ServerMessage<GameView>, { t: 'joined' } | { t: 'join-error' }>;

const FATAL_RESUME_CODES = new Set(['bad-key', 'room-not-found', 'unknown-game']);

/** 시험·조정용 옵션 (기본값은 netlogic의 상수) */
export interface LiveClientOptions {
  commandTimeoutMs?: number;
  requestTimeoutMs?: number;
  pingIntervalMs?: number;
  /** 보낸 ping에 응답이 없을 때 연결이 죽었다고 보는 시간 */
  livenessTimeoutMs?: number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  storage?: KeyValueStorage | null;
}

export class LiveClient extends BaseClient implements GameClient {
  private ws: WebSocket | null = null;
  private openPromise: Promise<WebSocket> | null = null;
  private joinedOnSocket = false;
  private readonly clock = new ClockEstimator();
  private readonly requests = new Map<string, PendingRequest>();
  private readonly pending = new Map<string, PendingCommand>();
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private quickPings: ReturnType<typeof setTimeout>[] = [];
  /** 응답(서버 메시지)을 기다리는 가장 오래된 ping을 보낸 시각. 무엇이든 받으면 null */
  private awaitingSince: number | null = null;
  /** 서버에서 마지막으로 무엇이든 받은 시각 */
  private lastRecvAt = 0;
  /** 화면 복귀·온라인 전환 때 보낸 확인 ping의 시간 제한 */
  private probeTimer: ReturnType<typeof setTimeout> | undefined;
  /** 지금 소켓을 close 이벤트를 기다리지 않고 끊긴 것으로 처리 (죽은 소켓용) */
  private abandonSocket: (() => void) | null = null;
  /** 재연결을 멈춤 (replaced, 방 나가기) */
  private halted = false;
  private reqSeq = 0;

  private readonly opt: Required<Omit<LiveClientOptions, 'storage'>>;
  private readonly storage: KeyValueStorage | null;

  constructor(
    private readonly url: string = wsUrlFor(location),
    options: LiveClientOptions = {},
  ) {
    super('live');
    this.opt = {
      commandTimeoutMs: options.commandTimeoutMs ?? COMMAND_TIMEOUT_MS,
      requestTimeoutMs: options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS,
      pingIntervalMs: options.pingIntervalMs ?? PING_INTERVAL_MS,
      livenessTimeoutMs: options.livenessTimeoutMs ?? LIVENESS_TIMEOUT_MS,
      backoffBaseMs: options.backoffBaseMs ?? 500,
      backoffMaxMs: options.backoffMaxMs ?? 8000,
    };
    this.storage = options.storage === undefined ? defaultStorage() : options.storage;
    this.store.set({ savedSession: loadSession(this.storage) });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        // 모바일에서 화면을 다시 켰을 때 소켓이 죽어 있으면 바로 재연결
        if (document.visibilityState === 'visible') this.kick();
      });
      window.addEventListener('online', () => this.kick());
    }
  }

  serverNow(): number {
    return this.clock.serverNow(Date.now());
  }

  /* ───────────── 소켓 ───────────── */

  private ensureSocket(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return Promise.resolve(this.ws);
    if (this.openPromise) return this.openPromise;
    this.store.set({ conn: this.store.get().session ? 'reconnecting' : 'connecting' });
    this.openPromise = new Promise<WebSocket>((resolve, reject) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(this.url);
      } catch (e) {
        this.openPromise = null;
        reject(e instanceof Error ? e : new Error(String(e)));
        return;
      }
      this.ws = ws;
      this.joinedOnSocket = false;
      ws.onopen = () => {
        this.openPromise = null;
        // 백오프 단계는 입장/복귀가 성공했을 때만 초기화한다 (열리자마자 끊기는 서버에 짧은 주기로 매달리지 않게)
        this.startPing();
        resolve(ws);
      };
      // 버린 소켓에 뒤늦게 온 메시지는 무시한다
      ws.onmessage = (ev) => {
        if (this.ws === ws) this.onMessage(ev.data);
      };
      ws.onerror = () => {
        /* close에서 처리 */
      };
      let closed = false;
      const handleClose = () => {
        if (closed) return;
        closed = true;
        if (this.abandonSocket === abandon) this.abandonSocket = null;
        const current = this.ws === ws;
        const wasOpening = current && this.openPromise !== null;
        if (current) {
          this.openPromise = null;
          this.ws = null;
          this.joinedOnSocket = false;
          this.stopPing();
          for (const [id, r] of this.requests) {
            clearTimeout(r.timer);
            r.reject(new Error('연결이 끊겼어요.'));
            this.requests.delete(id);
          }
          for (const p of this.pending.values()) {
            p.sent = false;
            if (p.timer) clearTimeout(p.timer);
            p.timer = undefined;
          }
        }
        if (wasOpening) reject(new Error('서버에 연결할 수 없어요.'));
        // 이미 버리고 새 소켓을 연 뒤 옛 소켓의 close가 늦게 오면 아무것도 하지 않는다
        if (current) this.onSocketLost();
      };
      const abandon = () => {
        ws.onclose = null;
        ws.onmessage = null;
        try {
          ws.close(4000, 'timeout');
        } catch {
          /* 무시 */
        }
        handleClose();
      };
      this.abandonSocket = abandon;
      ws.onclose = handleClose;
    });
    return this.openPromise;
  }

  private onSocketLost(): void {
    if (this.halted) return;
    const s = this.store.get();
    if (!s.session) {
      this.store.set({ conn: 'idle' });
      return;
    }
    this.store.set({ conn: 'reconnecting' });
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.halted) return;
    const delay = backoffDelay(this.attempt++, this.opt.backoffBaseMs, this.opt.backoffMaxMs);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.reconnectNow();
    }, delay);
  }

  private async reconnectNow(): Promise<void> {
    const s = this.store.get().session;
    if (!s || this.halted) return;
    try {
      await this.doResume(s, true);
    } catch {
      // 소켓을 못 열었으면 onclose가 다음 시도를 예약한다. 소켓은 열렸는데 요청이 실패했으면 여기서 예약.
      if (this.ws && this.ws.readyState === WebSocket.OPEN && !this.joinedOnSocket) this.scheduleReconnect();
    }
  }

  /** 화면 복귀·온라인 전환 시 즉시 재시도 (소켓이 열려 있다고 나오면 살아 있는지 ping으로 확인) */
  private kick(): void {
    if (this.halted || !this.store.get().session) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.probeLiveness();
      return;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    this.attempt = 0;
    void this.reconnectNow();
  }

  /** ping을 보내고 LIVENESS_TIMEOUT_MS 안에 아무 메시지도 없으면 소켓을 버리고 재연결 */
  private probeLiveness(): void {
    const ws = this.ws;
    const sentAt = Date.now();
    this.sendPing();
    if (this.probeTimer) clearTimeout(this.probeTimer);
    this.probeTimer = setTimeout(() => {
      this.probeTimer = undefined;
      if (this.halted || this.ws !== ws) return;
      // 확인 ping을 보낸 뒤 아무것도 받지 못했다
      if (this.lastRecvAt < sentAt) {
        this.forceReconnect();
        // 사람이 막 화면으로 돌아온 참이므로 백오프를 기다리지 않고 바로 다시 연결
        this.kick();
      }
    }, this.opt.livenessTimeoutMs);
  }

  /**
   * 응답이 없을 때 소켓을 버리고 새로 연결 (재연결 → resume → 같은 commandId로 재전송).
   * 죽은(반쯤 열린) 소켓은 close()의 닫기 핸드셰이크가 끝나지 않아 onclose가 수십 초 늦으므로 기다리지 않는다.
   */
  private forceReconnect(): void {
    const ws = this.ws;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) && this.abandonSocket) {
      this.abandonSocket();
    } else if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      try {
        ws.close(4000, 'timeout');
      } catch {
        /* 무시 */
      }
    } else {
      this.onSocketLost();
    }
  }

  private send(msg: ClientMessage): boolean {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  private startPing(): void {
    this.stopPing();
    this.awaitingSince = null;
    this.sendPing();
    // 처음 몇 번은 빠르게 표본을 모은다
    this.quickPings = [setTimeout(() => this.sendPing(), 1000), setTimeout(() => this.sendPing(), 2500)];
    this.pingTimer = setInterval(() => {
      // 앞서 보낸 ping에 한참 아무 응답이 없으면 죽은 소켓으로 본다
      if (this.awaitingSince !== null && Date.now() - this.awaitingSince >= this.opt.livenessTimeoutMs) {
        this.forceReconnect();
        return;
      }
      this.sendPing();
    }, this.opt.pingIntervalMs);
  }

  private stopPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = undefined;
    for (const t of this.quickPings) clearTimeout(t);
    this.quickPings = [];
    if (this.probeTimer) clearTimeout(this.probeTimer);
    this.probeTimer = undefined;
    this.awaitingSince = null;
  }

  private sendPing(): void {
    if (this.send({ t: 'ping', clientTime: Date.now() }) && this.awaitingSince === null) this.awaitingSince = Date.now();
  }

  /* ───────────── 요청/응답 ───────────── */

  private nextReqId(): string {
    return `r${Date.now().toString(36)}${(++this.reqSeq).toString(36)}`;
  }

  private request(build: (reqId: string) => ClientMessage): Promise<ServerMessage<GameView>> {
    return this.ensureSocket().then(
      () =>
        new Promise<ServerMessage<GameView>>((resolve, reject) => {
          const reqId = this.nextReqId();
          const timer = setTimeout(() => {
            this.requests.delete(reqId);
            reject(new Error('서버 응답이 늦어요. 잠시 후 다시 시도해 주세요.'));
          }, this.opt.requestTimeoutMs);
          this.requests.set(reqId, { resolve, reject, timer });
          if (!this.send(build(reqId))) {
            clearTimeout(timer);
            this.requests.delete(reqId);
            reject(new Error('서버에 연결할 수 없어요.'));
          }
        }),
    );
  }

  private async joinLike(build: (reqId: string) => ClientMessage): Promise<boolean> {
    this.halted = false;
    this.store.set({ busy: true, notice: null });
    try {
      const reply = (await this.request(build)) as JoinReply;
      if (reply.t === 'join-error') {
        this.toast(reply.message || '입장할 수 없어요.', 'error');
        if (!this.store.get().session) this.store.set({ conn: 'idle' });
        return false;
      }
      this.onJoined(reply.result, reply.serverNow);
      return true;
    } catch (e) {
      this.toast(e instanceof Error ? e.message : '서버에 연결할 수 없어요.', 'error');
      if (!this.store.get().session) this.store.set({ conn: 'idle' });
      return false;
    } finally {
      this.store.set({ busy: false });
    }
  }

  create(nickname: string): Promise<boolean> {
    return this.joinLike((reqId) => ({ t: 'create', reqId, gameId: GAME_ID, nickname }));
  }

  join(roomCode: string, nickname: string): Promise<boolean> {
    return this.joinLike((reqId) => ({ t: 'join', reqId, gameId: GAME_ID, roomCode, nickname }));
  }

  private async doResume(s: SavedSession, automatic: boolean): Promise<boolean> {
    const reply = (await this.request((reqId) => ({
      t: 'resume',
      reqId,
      gameId: s.gameId,
      roomId: s.roomId,
      seatId: s.seatId,
      reconnectKey: s.reconnectKey,
    }))) as JoinReply;
    if (reply.t === 'join-error') {
      if (FATAL_RESUME_CODES.has(reply.code)) {
        clearSession(this.storage);
        this.dropAllPending();
        this.store.set({ session: null, savedSession: null, view: null, version: 0, conn: 'idle' });
        this.toast(reply.message || '이전 방에 다시 들어갈 수 없어요.', 'error');
        this.closeQuietly();
        return false;
      }
      if (automatic) throw new Error(reply.message);
      this.toast(reply.message || '다시 연결하지 못했어요.', 'error');
      return false;
    }
    this.onJoined(reply.result, reply.serverNow);
    return true;
  }

  async resumeSaved(): Promise<boolean> {
    const s = this.store.get().savedSession ?? loadSession(this.storage);
    if (!s) return false;
    this.halted = false;
    this.store.set({ busy: true, notice: null, session: s });
    try {
      return await this.doResume(s, false);
    } catch (e) {
      this.toast(e instanceof Error ? e.message : '다시 연결하지 못했어요.', 'error');
      // 세션은 유지: 연결이 돌아오면 자동 재시도 (소켓은 열렸는데 응답만 없었던 경우도 재시도 예약)
      if (this.ws && this.ws.readyState === WebSocket.OPEN && !this.joinedOnSocket) this.scheduleReconnect();
      return false;
    } finally {
      this.store.set({ busy: false });
    }
  }

  private onJoined(result: JoinResult<GameView>, serverNow: number): void {
    this.clock.addRough(serverNow, Date.now());
    const session: SavedSession = {
      gameId: result.gameId,
      roomId: result.roomId,
      seatId: result.seatId,
      reconnectKey: result.reconnectKey,
      roomCode: result.roomCode,
    };
    saveSession(session, this.storage);
    this.joinedOnSocket = true;
    this.attempt = 0;
    const cur = this.store.get();
    const sameRoom = cur.session?.roomId === session.roomId;
    const keep = sameRoom && cur.view && cur.version > result.version;
    this.store.set({
      session,
      savedSession: session,
      conn: 'online',
      notice: null,
      view: keep ? cur.view : result.view,
      version: keep ? cur.version : result.version,
    });
    // 응답을 못 받은 명령은 같은 commandId로 재전송 (서버가 중복이면 원래 영수증을 돌려준다)
    for (const p of this.pending.values()) this.transmit(p);
  }

  forgetSession(): void {
    clearSession(this.storage);
    this.store.set({ savedSession: null });
  }

  leaveRoom(): void {
    this.halted = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.dropAllPending();
    this.closeQuietly();
    this.store.set({ session: null, view: null, version: 0, conn: 'idle', notice: null, savedSession: loadSession(this.storage) });
  }

  private closeQuietly(): void {
    const ws = this.ws;
    this.ws = null;
    this.abandonSocket = null;
    this.joinedOnSocket = false;
    this.stopPing();
    if (ws) {
      ws.onclose = null;
      ws.onmessage = null;
      try {
        ws.close(1000, 'bye');
      } catch {
        /* 무시 */
      }
    }
    this.openPromise = null;
  }

  /* ───────────── 명령 ───────────── */

  command<T extends CommandType>(type: T, payload: CommandMap[T], opts?: CommandOptions): Promise<CommandOutcome> {
    const s = this.store.get();
    if (!s.session) {
      this.toast('방에 연결되어 있지 않아요.', 'error');
      return Promise.resolve('dropped');
    }
    const envelope: CommandEnvelope = {
      gameId: s.session.gameId,
      roomId: s.session.roomId,
      commandId: makeCommandId(),
      expectedVersion: s.version,
      type,
      payload,
    };
    return new Promise<CommandOutcome>((resolve) => {
      const p: PendingCommand = {
        envelope,
        isStillValid: opts?.isStillValid,
        retries: 0,
        timeouts: 0,
        sent: false,
        timer: undefined,
        resolve,
      };
      this.pending.set(envelope.commandId, p);
      this.transmit(p);
    });
  }

  private transmit(p: PendingCommand): void {
    if (p.timer) clearTimeout(p.timer);
    p.sent = this.joinedOnSocket && this.send({ t: 'command', envelope: p.envelope });
    p.timer = setTimeout(() => this.onCommandTimeout(p), this.opt.commandTimeoutMs);
  }

  private onCommandTimeout(p: PendingCommand): void {
    p.timer = undefined;
    if (!this.pending.has(p.envelope.commandId)) return;
    if (p.sent) p.timeouts++;
    if (p.timeouts >= 3) {
      this.finish(p, 'dropped');
      this.toast('서버가 응답하지 않아 요청을 취소했어요.', 'error');
      return;
    }
    if (p.sent) {
      // 보냈는데 응답이 없다 → 연결이 죽었다고 보고 재연결. resume 후 같은 commandId로 재전송된다.
      this.forceReconnect();
    }
    p.timer = setTimeout(() => this.onCommandTimeout(p), this.opt.commandTimeoutMs);
  }

  private finish(p: PendingCommand, outcome: CommandOutcome): void {
    if (p.timer) clearTimeout(p.timer);
    p.timer = undefined;
    this.pending.delete(p.envelope.commandId);
    p.resolve(outcome);
  }

  private dropAllPending(): void {
    for (const p of [...this.pending.values()]) this.finish(p, 'dropped');
  }

  private onReceipt(r: CommandReceipt<GameView>): void {
    const p = this.pending.get(r.commandId);
    if (r.view) {
      const v = r.currentVersion ?? r.version;
      if (isNewerOrSame(v, this.store.get().version)) this.store.set({ view: r.view, version: v });
    }
    const action = decideReceipt(r, p, this.store.get().view);
    if (action.kind === 'ignore' || !p) return;
    if (action.kind === 'retry') {
      this.pending.delete(p.envelope.commandId);
      if (p.timer) clearTimeout(p.timer);
      p.timer = undefined;
      p.retries += 1;
      p.timeouts = 0;
      // 새 commandId로, 지터 뒤 "보내는 순간"의 최신 버전으로 재시도
      const newId = makeCommandId();
      p.envelope = { ...p.envelope, commandId: newId };
      this.pending.set(newId, p);
      setTimeout(() => {
        if (this.pending.get(newId) !== p) return;
        const latest = this.store.get();
        if (!shouldRetryStale({ retries: p.retries - 1, isStillValid: p.isStillValid }, latest.view)) {
          this.toast(STALE_GIVE_UP_MESSAGE, 'info');
          this.finish(p, 'stale');
          return;
        }
        p.envelope = { ...p.envelope, expectedVersion: latest.version };
        this.transmit(p);
      }, staleRetryDelay(p.retries));
      return;
    }
    if (action.toast) this.toast(action.toast, action.outcome === 'rejected' ? 'error' : 'info');
    this.finish(p, action.outcome);
  }

  /* ───────────── 수신 ───────────── */

  private onMessage(data: unknown): void {
    // 무엇이든 받았으면 연결은 살아 있다
    this.awaitingSince = null;
    this.lastRecvAt = Date.now();
    if (typeof data !== 'string') return;
    let m: ServerMessage<GameView>;
    try {
      m = JSON.parse(data) as ServerMessage<GameView>;
    } catch {
      return;
    }
    const now = Date.now();
    switch (m.t) {
      case 'joined':
      case 'join-error':
      case 'export': {
        const r = this.requests.get(m.reqId);
        if (r) {
          clearTimeout(r.timer);
          this.requests.delete(m.reqId);
          r.resolve(m);
        }
        return;
      }
      case 'state': {
        this.clock.addRough(m.serverNow, now);
        if (isNewerOrSame(m.version, this.store.get().version) || !this.store.get().view) {
          this.store.set({ view: m.view, version: m.version });
        }
        return;
      }
      case 'receipt':
        this.clock.addRough(m.serverNow, now);
        this.onReceipt(m.receipt);
        return;
      case 'pong':
        this.clock.add(sampleFromPong(m.clientTime, m.serverNow, now));
        return;
      case 'replaced':
        this.halted = true;
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = undefined;
        this.dropAllPending();
        this.closeQuietly();
        this.store.set({
          conn: 'replaced',
          notice: m.message || '다른 탭이나 기기에서 이 자리로 다시 접속해서 여기 연결은 끊었어요.',
        });
        return;
      case 'error':
        this.toast(m.message || '서버 오류가 났어요.', 'error');
        return;
      default:
        return;
    }
  }

  /** 연결을 완전히 닫는다 (시험·페이지 정리용) */
  dispose(): void {
    this.halted = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.dropAllPending();
    this.closeQuietly();
  }

  /* ───────────── 내보내기 ───────────── */

  async requestExport(): Promise<unknown> {
    if (!this.store.get().session) return null;
    const reply = await this.request((reqId) => ({ t: 'export', reqId }));
    return reply.t === 'export' ? reply.data : null;
  }
}
