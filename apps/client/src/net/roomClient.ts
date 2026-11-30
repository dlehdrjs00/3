/**
 * WebSocket 방 클라이언트 (팀장 고정) — 좌석 하나당 소켓 하나.
 *  - create/join/resume 은 reqId 로 응답을 짝짓는다.
 *  - send(type,payload) 는 commandId 를 발급하고 expectedVersion = 마지막으로 받은 버전.
 *  - 연결이 끊기면 지수 백오프로 다시 붙고, 저장된 좌석 키로 resume 한 뒤
 *    영수증을 못 받은 명령을 **같은 commandId** 로 재전송한다(서버가 처음 영수증을 돌려줌).
 *
 * 연결·복귀 규칙 ([review-room] 보강)
 *  - 명령(cmd)은 이 소켓이 좌석에 앉은(join/resume 성공) 뒤에만 실제로 나간다. 그 전에 보낸 명령은 대기열에 있다가
 *    복귀가 끝나면 resume → cmd 순서로 **한 번만** 나간다.
 *  - 끊기면: 명령은 재전송 대상으로 남고, 그 밖의 요청(create/join/resume/ping)은 'disconnected' 로 바로 끝난다
 *    (영원히 걸려 있지 않다).
 *  - 자동 복귀가 좌석을 되찾을 수 없는 오류(bad_reconnect_key·room_not_found·room_expired 등)로 실패하면
 *    재연결을 멈추고(closed) 대기 중 명령을 그 오류로 끝낸다. 일시적 오류(internal 등)면 백오프로 다시 붙는다.
 *  - close() 뒤에는 재연결하지 않고, 대기 중인 모든 요청·명령을 'closed' 로 끝낸다.
 *  - 이미 받은 것보다 낮은 버전의 뷰는 무시한다(입장·복귀 결과는 서버 기준으로 다시 맞춘다).
 *
 * 입장·생성 멱등 (RR-13)
 *  - join/create 는 claimNonce(32바이트 난수 hex)를 만들어 함께 보낸다. 응답 전에 'disconnected' 로 끊기면
 *    재연결 뒤 **같은 nonce** 로 한 번만 자동 재시도한다 — 서버가 처리했으면 같은 좌석의 새 키(같은 방)를 돌려준다.
 *  - 결과를 모르는 채 끝난 nonce(끊김·닫힘·internal·rate_limited)는 이 탭 메모리에 5분 동안 남겨,
 *    같은 대상(서버·게임·방 코드·좌석 / 서버·게임·옵션)으로 다시 부르면(새 RoomClient 라도) 이어 쓴다.
 *    성공하거나 서버가 확정 오류(seat_taken·room_not_found 등)로 답하면 버린다. 저장소(localStorage)에는 남기지 않는다.
 */
import type { ClientMessage, JoinResult, Presence, Receipt, ServerMessage } from '@cage/room-core';

export type ConnState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface SeatTicket {
  gameId: string;
  roomId: string;
  roomCode: string;
  seatId: string;
  reconnectKey: string;
}

export interface CommandResult<V> {
  receipt: Receipt;
  version: number;
  view: V;
}

type Listener<T> = (v: T) => void;

/** 코드가 붙은 오류 (서버 오류 코드 또는 'disconnected' / 'closed' / 'bad_response') */
export type RoomClientError = Error & { code: string };

function codedError(code: string, message: string): RoomClientError {
  return Object.assign(new Error(message), { code });
}

/** 복귀로는 좌석을 되찾을 수 없는 오류 — 재연결을 멈춘다 */
const TERMINAL_RESUME_CODES = new Set(['bad_reconnect_key', 'room_not_found', 'room_expired', 'seat_unknown', 'unknown_game', 'bad_request']);

const OPEN = 1;
const BACKOFF_START = 500;
const BACKOFF_MAX = 8000;

// ── claimNonce (RR-13) ─────────────────────────────────────────

/** 이 탭에서 결과를 모르는 nonce 를 다시 쓸 수 있는 시간 — 서버 유효 시간(10분)보다 짧게 */
const CLAIM_NONCE_REUSE_MS = 5 * 60 * 1000;
/** 이 오류로 끝나면 서버가 그 nonce 로 처리했는지 알 수 없다 → nonce 를 남겨 다음 시도에 이어 쓴다 */
const OUTCOME_UNKNOWN_CODES = new Set(['disconnected', 'closed', 'connect_failed', 'bad_response', 'internal', 'rate_limited']);

/** 32바이트 난수 hex(64자). 보안 난수원이 없으면 undefined(그때는 nonce 없이 보낸다 — Math.random 은 쓰지 않는다) */
export function newClaimNonce(): string | undefined {
  const c = (globalThis as { crypto?: { getRandomValues?: <T extends Uint8Array>(a: T) => T } }).crypto;
  if (!c || typeof c.getRandomValues !== 'function') return undefined;
  const bytes = c.getRandomValues(new Uint8Array(32));
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

interface HeldNonce {
  nonce: string;
  /** 처음 만든 시각 — 다시 써도 늘리지 않는다(서버 유효 시간은 처음 처리 시각부터) */
  at: number;
  /** 지금 이 nonce 로 요청 중인가 (동시에 같은 대상을 부르면 새 nonce 를 쓴다) */
  busy: boolean;
}
const heldNonces = new Map<string, HeldNonce>();

interface NonceLease {
  nonce: string | undefined;
  /** ok: 성공 / final: 서버가 확정 오류로 답함 / unknown: 처리됐는지 모름 */
  done(outcome: 'ok' | 'final' | 'unknown'): void;
}

function leaseNonce(key: string): NonceLease {
  const now = Date.now();
  for (const [k, h] of heldNonces) if (!h.busy && now - h.at >= CLAIM_NONCE_REUSE_MS) heldNonces.delete(k);
  const held = heldNonces.get(key);
  if (held?.busy) return { nonce: newClaimNonce(), done: () => {} };
  let h = held;
  if (!h) {
    const nonce = newClaimNonce();
    if (nonce === undefined) return { nonce: undefined, done: () => {} };
    h = { nonce, at: now, busy: false };
    heldNonces.set(key, h);
  }
  const lease = h;
  lease.busy = true;
  return {
    nonce: lease.nonce,
    done(outcome) {
      lease.busy = false;
      if (outcome !== 'unknown' && heldNonces.get(key) === lease) heldNonces.delete(key);
    },
  };
}

function outcomeOf(e: unknown): 'final' | 'unknown' {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === 'string' && !OUTCOME_UNKNOWN_CODES.has(code) ? 'final' : 'unknown';
}

/** 방 코드 정규화 (서버 normalizeRoomCode 와 같은 규칙: 공백·하이픈 제거, 대문자) */
function roomCodeKey(code: string): string {
  return String(code).replace(/[\s-]+/g, '').toUpperCase();
}

let idCounter = 0;
export function newId(prefix: string): string {
  idCounter += 1;
  const rnd =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${idCounter}-${rnd}`;
}

export function defaultWsUrl(): string {
  if (typeof location === 'undefined') return 'ws://localhost:8787/ws';
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}

interface Pending {
  resolve: (msg: ServerMessage) => void;
  reject: (err: Error) => void;
  /** 재전송 대상 원문(명령만) */
  resend?: ClientMessage;
}

interface Waiter {
  resolve: () => void;
  reject: (err: Error) => void;
}

export class RoomClient<V = unknown> {
  private ws: WebSocket | null = null;
  private state: ConnState = 'idle';
  private pending = new Map<string, Pending>();
  private ticket: SeatTicket | null = null;
  private backoff = BACKOFF_START;
  private closedByUser = false;
  private openWaiters: Waiter[] = [];
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /** 지금 소켓이 좌석에 앉았는가 (join/resume 성공) — 명령은 이때만 실제로 나간다 */
  private bound = false;
  /** 가장 최근 자동 복귀(onopen) — resume() 이 이어받는다 */
  private autoResume: Promise<JoinResult<V>> | null = null;
  /** resume() 을 기다리는 호출 수 — 그동안 복귀 실패는 리스너가 아니라 호출자에게 거절로 알린다 */
  private explicitResumes = 0;

  version = 0;
  view: V | null = null;
  presence: Presence = {};

  private viewListeners = new Set<Listener<{ version: number; view: V }>>();
  private stateListeners = new Set<Listener<ConnState>>();
  private presenceListeners = new Set<Listener<Presence>>();
  private errorListeners = new Set<Listener<{ code: string; message: string }>>();

  constructor(
    private url: string = defaultWsUrl(),
    private WS: typeof WebSocket = WebSocket,
  ) {}

  get connState(): ConnState {
    return this.state;
  }
  get seat(): SeatTicket | null {
    return this.ticket;
  }

  onView(cb: Listener<{ version: number; view: V }>): () => void {
    this.viewListeners.add(cb);
    return () => this.viewListeners.delete(cb);
  }
  onState(cb: Listener<ConnState>): () => void {
    this.stateListeners.add(cb);
    return () => this.stateListeners.delete(cb);
  }
  onPresence(cb: Listener<Presence>): () => void {
    this.presenceListeners.add(cb);
    return () => this.presenceListeners.delete(cb);
  }
  onError(cb: Listener<{ code: string; message: string }>): () => void {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  private setState(s: ConnState) {
    if (this.state === s) return;
    this.state = s;
    for (const l of this.stateListeners) l(s);
  }

  private emitError(code: string, message: string) {
    for (const l of this.errorListeners) l({ code, message });
  }

  /** 소켓이 열려 있고(좌석이 있으면 복귀까지 끝나) 쓸 수 있을 때 풀린다. close() 나 복귀 불가 오류면 거절. */
  connect(): Promise<void> {
    this.closedByUser = false;
    if (this.state === 'open' && this.ws && this.ws.readyState === OPEN && (this.bound || !this.ticket)) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      this.openWaiters.push({ resolve, reject });
      // 이미 연결 중이거나 재연결을 기다리는 중이면 그 결과를 기다린다
      if (this.ws || this.reconnectTimer) return;
      this.open();
    });
  }

  private open() {
    this.reconnectTimer = null;
    this.bound = false;
    this.setState(this.ticket ? 'reconnecting' : 'connecting');
    let ws: WebSocket;
    try {
      ws = new this.WS(this.url);
    } catch (e) {
      // 주소 자체가 잘못됨 — 다시 해도 같다
      this.fail(codedError('connect_failed', `서버 주소로 연결할 수 없습니다: ${(e as Error).message}`), true);
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.setState('open');
      if (!this.ticket) {
        this.backoff = BACKOFF_START;
        this.flushWaiters();
        return;
      }
      // 좌석이 있으면 복귀 후 미수신 명령 재전송
      const p = this.resumeOn(ws, this.ticket);
      this.autoResume = p;
      p.then(
        () => this.flushWaiters(),
        (e: RoomClientError) => {
          if (this.ws !== ws) return; // 복귀 중에 끊겼다 — 다음 연결이 다시 복귀한다
          if (TERMINAL_RESUME_CODES.has(e.code)) {
            this.fail(e, this.explicitResumes === 0);
          } else {
            // 일시적 실패(internal 등): 알리고 백오프로 다시 붙는다
            if (this.explicitResumes === 0) this.emitError(e.code ?? 'resume_failed', e.message);
            this.ws = null;
            this.rejectTransient(codedError('disconnected', '연결을 다시 맺습니다.'));
            try {
              ws.close();
            } catch {
              /* 이미 닫힘 */
            }
            this.scheduleReconnect();
          }
        },
      );
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let msg: ServerMessage<V>;
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      this.handle(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return; // 이미 버린 소켓
      this.ws = null;
      this.bound = false;
      // 명령은 재전송 대상으로 남기고, 나머지 요청은 바로 끝낸다
      this.rejectTransient(codedError('disconnected', '응답을 받기 전에 연결이 끊겼습니다.'));
      if (this.closedByUser) {
        this.rejectWaiters(codedError('closed', '연결을 닫았습니다.'));
        this.setState('closed');
        return;
      }
      this.scheduleReconnect();
    };
    ws.onerror = () => {
      /* onclose 가 처리 */
    };
  }

  private scheduleReconnect() {
    if (this.closedByUser || this.reconnectTimer) return;
    this.setState('reconnecting');
    const delay = this.backoff;
    this.backoff = Math.min(this.backoff * 2, BACKOFF_MAX);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closedByUser && !this.ws) this.open();
    }, delay);
  }

  close() {
    this.closedByUser = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const ws = this.ws;
    this.ws = null;
    this.bound = false;
    const err = codedError('closed', '연결을 닫았습니다.');
    this.rejectAll(err);
    if (ws) {
      try {
        ws.close();
      } catch {
        /* 이미 닫힘 */
      }
    }
    this.setState('closed');
  }

  /** 복구할 수 없는 실패: 재연결을 멈추고 모든 대기를 그 오류로 끝낸다 */
  private fail(err: RoomClientError, notify: boolean) {
    this.closedByUser = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const ws = this.ws;
    this.ws = null;
    this.bound = false;
    this.rejectAll(err);
    if (ws) {
      try {
        ws.close();
      } catch {
        /* 이미 닫힘 */
      }
    }
    this.setState('closed');
    if (notify) this.emitError(err.code, err.message);
  }

  private flushWaiters() {
    const waiters = this.openWaiters;
    this.openWaiters = [];
    for (const w of waiters) w.resolve();
  }
  private rejectWaiters(err: Error) {
    const waiters = this.openWaiters;
    this.openWaiters = [];
    for (const w of waiters) w.reject(err);
  }
  /** 재전송 대상이 아닌 요청만 끝낸다 */
  private rejectTransient(err: Error) {
    for (const [key, p] of [...this.pending]) {
      if (p.resend) continue;
      this.pending.delete(key);
      p.reject(err);
    }
  }
  private rejectAll(err: Error) {
    const all = [...this.pending.values()];
    this.pending.clear();
    for (const p of all) p.reject(err);
    this.rejectWaiters(err);
  }

  private raw(msg: ClientMessage): boolean {
    const ws = this.ws;
    if (!ws || ws.readyState !== OPEN) return false;
    // 명령은 좌석에 앉은 소켓으로만 — 복귀 전이면 대기열에 두었다가 복귀 뒤 한 번에 보낸다
    if (msg.t === 'cmd' && !this.bound) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  private request(msg: ClientMessage & { reqId: string }, resend = false): Promise<ServerMessage> {
    return new Promise((resolve, reject) => {
      this.pending.set(msg.reqId, { resolve, reject, resend: resend ? msg : undefined });
      const sent = this.raw(msg);
      if (!sent && !resend) {
        // 열린 소켓이 없다 — 재전송 대상이 아닌 요청은 걸어 두지 않는다
        this.pending.delete(msg.reqId);
        reject(codedError('disconnected', '서버에 연결되어 있지 않습니다.'));
      }
    });
  }

  private resendPending() {
    for (const [, p] of this.pending) if (p.resend) this.raw(p.resend);
  }

  /** 이 소켓에서 좌석 복귀. 성공하면 최신 뷰를 받아들이고 대기 중 명령을 재전송한다. */
  private async resumeOn(ws: WebSocket, t: SeatTicket): Promise<JoinResult<V>> {
    this.bound = false;
    const m = await this.request({
      t: 'resume',
      reqId: newId('req'),
      gameId: t.gameId,
      roomId: t.roomId,
      seatId: t.seatId,
      reconnectKey: t.reconnectKey,
    });
    if (m.t !== 'joined') throw codedError('bad_response', '예상치 못한 응답');
    if (this.ws !== ws) throw codedError('disconnected', '복귀 중에 연결이 바뀌었습니다.');
    this.acceptJoin(m.result as JoinResult<V>);
    this.bound = true;
    this.backoff = BACKOFF_START;
    this.resendPending();
    return m.result as JoinResult<V>;
  }

  private handle(msg: ServerMessage<V>) {
    switch (msg.t) {
      case 'view':
        this.presence = msg.presence;
        this.acceptView(msg.version, msg.view);
        for (const l of this.presenceListeners) l(msg.presence);
        return;
      case 'presence':
        this.presence = msg.presence;
        for (const l of this.presenceListeners) l(msg.presence);
        return;
      case 'receipt': {
        this.acceptView(msg.version, msg.view);
        const key = msg.reqId ?? msg.receipt.commandId;
        const p = this.pending.get(key);
        if (p) {
          this.pending.delete(key);
          p.resolve(msg);
        }
        return;
      }
      case 'created':
      case 'joined':
      case 'pong': {
        const p = msg.reqId ? this.pending.get(msg.reqId) : undefined;
        if (p && msg.reqId) {
          this.pending.delete(msg.reqId);
          p.resolve(msg);
        }
        return;
      }
      case 'error': {
        const p = msg.reqId ? this.pending.get(msg.reqId) : undefined;
        if (p && msg.reqId) {
          this.pending.delete(msg.reqId);
          p.reject(codedError(String(msg.code), msg.message));
        } else {
          this.emitError(String(msg.code), msg.message);
        }
        return;
      }
    }
  }

  private acceptView(version: number, view: V) {
    if (typeof version !== 'number' || version < this.version) return; // 더 오래된 뷰는 무시
    this.version = version;
    this.view = view;
    for (const l of this.viewListeners) l({ version, view });
  }

  private acceptJoin(r: JoinResult<V>) {
    this.ticket = {
      gameId: r.gameId,
      roomId: r.roomId,
      roomCode: r.roomCode,
      seatId: r.seatId,
      reconnectKey: r.reconnectKey,
    };
    // 입장·복귀 결과는 서버 기준 — 버전을 그 값으로 다시 맞춘다
    this.version = 0;
    this.acceptView(r.version, r.view);
  }

  /**
   * 입장·생성 요청을 claimNonce 와 함께 보낸다. 응답 전에 'disconnected' 로 끊기면 재연결 뒤 같은 nonce 로 한 번만 다시 보낸다.
   * expect: 기대하는 응답 종류(다르면 bad_response). 돌려준 ws 는 응답을 받은 소켓.
   */
  private async claimRequest(
    cacheKey: string,
    expect: 'created' | 'joined',
    build: (reqId: string, claimNonce: string | undefined) => ClientMessage & { reqId: string },
  ): Promise<{ msg: ServerMessage; ws: WebSocket | null }> {
    const lease = leaseNonce(cacheKey);
    try {
      for (let attempt = 0; ; attempt++) {
        await this.connect();
        const ws = this.ws;
        try {
          const msg = await this.request(build(newId('req'), lease.nonce));
          if (msg.t !== expect) throw codedError('bad_response', '예상치 못한 응답');
          lease.done('ok');
          return { msg, ws };
        } catch (e) {
          const retry =
            attempt === 0 && lease.nonce !== undefined && !this.closedByUser && (e as RoomClientError).code === 'disconnected';
          if (!retry) throw e;
          // 서버가 처리했는지 모른다 — 다시 붙은 뒤 같은 nonce 로 한 번 더 (처리됐으면 같은 좌석·방의 새 키)
        }
      }
    } catch (e) {
      lease.done(outcomeOf(e));
      throw e;
    }
  }

  async create(
    gameId: string,
    options?: Record<string, unknown>,
  ): Promise<{ roomId: string; roomCode: string; claimed?: JoinResult<V>[] }> {
    let optionsKey: string;
    try {
      optionsKey = JSON.stringify(options ?? {});
    } catch {
      optionsKey = newId('opts'); // 옮길 수 없는 옵션 — 보낼 수도 없으니 nonce 를 이어 쓸 일이 없다
    }
    const { msg: m } = await this.claimRequest(`create\u0000${this.url}\u0000${gameId}\u0000${optionsKey}`, 'created', (reqId, claimNonce) => {
      const msg: Extract<ClientMessage, { t: 'create' }> = { t: 'create', reqId, gameId, options };
      if (claimNonce !== undefined) msg.claimNonce = claimNonce;
      return msg;
    });
    if (m.t !== 'created') throw codedError('bad_response', '예상치 못한 응답');
    return { roomId: m.roomId, roomCode: m.roomCode, claimed: m.claimed as JoinResult<V>[] | undefined };
  }

  async join(gameId: string, roomCode: string, seatId: string): Promise<JoinResult<V>> {
    const key = `join\u0000${this.url}\u0000${gameId}\u0000${roomCodeKey(roomCode)}\u0000${seatId}`;
    const { msg: m, ws } = await this.claimRequest(key, 'joined', (reqId, claimNonce) => {
      const msg: Extract<ClientMessage, { t: 'join' }> = { t: 'join', reqId, gameId, roomCode, seatId };
      if (claimNonce !== undefined) msg.claimNonce = claimNonce;
      return msg;
    });
    if (m.t !== 'joined') throw codedError('bad_response', '예상치 못한 응답');
    this.acceptJoin(m.result as JoinResult<V>);
    if (this.ws === ws) {
      this.bound = true;
      this.resendPending();
    }
    return m.result as JoinResult<V>;
  }

  /** 저장된 좌석 키로 복귀 (같은 좌석의 최신 역할별 뷰). resume 은 한 번만 보낸다. */
  async resume(ticket: SeatTicket): Promise<JoinResult<V>> {
    this.ticket = ticket;
    this.closedByUser = false;
    const ws = this.ws;
    if (ws && ws.readyState === OPEN && this.state === 'open') {
      // 이미 열린 소켓(예: create 뒤 같은 소켓) — 지금 여기서 복귀
      const p = this.resumeOn(ws, ticket);
      this.autoResume = p;
      return p;
    }
    // 소켓을 열면 onopen 이 이 표로 복귀한다 — 그 결과를 이어받는다
    this.autoResume = null;
    this.explicitResumes += 1;
    try {
      await this.connect();
    } finally {
      this.explicitResumes -= 1;
    }
    if (!this.autoResume) throw codedError('bad_response', '복귀 결과가 없습니다.');
    return this.autoResume;
  }

  /** 명령 전송. 응답 전에 끊기면 재접속 후 같은 commandId 로 자동 재전송된다. */
  async send(type: string, payload: unknown, opts?: { commandId?: string; expectedVersion?: number }): Promise<CommandResult<V>> {
    if (!this.ticket) throw new Error('좌석에 앉지 않았습니다');
    if (this.closedByUser && this.state === 'closed') throw codedError('closed', '연결을 닫았습니다.');
    const commandId = opts?.commandId ?? newId('cmd');
    const msg: ClientMessage & { reqId: string } = {
      t: 'cmd',
      reqId: commandId,
      gameId: this.ticket.gameId,
      roomId: this.ticket.roomId,
      commandId,
      expectedVersion: opts?.expectedVersion ?? this.version,
      type,
      payload,
    };
    const m = await this.request(msg, true);
    if (m.t !== 'receipt') throw codedError('bad_response', '예상치 못한 응답');
    return { receipt: m.receipt, version: m.version, view: m.view as V };
  }
}
