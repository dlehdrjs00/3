/**
 * WebSocket 방 클라이언트 (팀장 고정) — 좌석 하나당 소켓 하나.
 *  - create/join/resume 은 reqId 로 응답을 짝짓는다.
 *  - send(type,payload) 는 commandId 를 발급하고 expectedVersion = 마지막으로 받은 버전.
 *  - 연결이 끊기면 지수 백오프로 다시 붙고, 저장된 좌석 키로 resume 한 뒤
 *    영수증을 못 받은 명령을 **같은 commandId** 로 재전송한다(서버가 처음 영수증을 돌려줌).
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

export class RoomClient<V = unknown> {
  private ws: WebSocket | null = null;
  private state: ConnState = 'idle';
  private pending = new Map<string, Pending>();
  private ticket: SeatTicket | null = null;
  private backoff = 500;
  private closedByUser = false;
  private openWaiters: (() => void)[] = [];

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
    this.state = s;
    for (const l of this.stateListeners) l(s);
  }

  connect(): Promise<void> {
    if (this.state === 'open') return Promise.resolve();
    this.closedByUser = false;
    return new Promise((resolve) => {
      this.openWaiters.push(resolve);
      if (this.state === 'connecting' || this.state === 'reconnecting') return;
      this.open();
    });
  }

  private open() {
    this.setState(this.ticket ? 'reconnecting' : 'connecting');
    const ws = new this.WS(this.url);
    this.ws = ws;
    ws.onopen = async () => {
      this.backoff = 500;
      this.setState('open');
      // 좌석이 있으면 복귀 후 미수신 명령 재전송
      if (this.ticket) {
        try {
          const t = this.ticket;
          await this.request({
            t: 'resume',
            reqId: newId('req'),
            gameId: t.gameId,
            roomId: t.roomId,
            seatId: t.seatId,
            reconnectKey: t.reconnectKey,
          }).then((m) => {
            if (m.t === 'joined') this.acceptJoin(m.result as JoinResult<V>);
          });
          for (const [, p] of this.pending) if (p.resend) this.raw(p.resend);
        } catch (e) {
          for (const l of this.errorListeners) l({ code: 'resume_failed', message: String((e as Error).message) });
        }
      }
      const waiters = this.openWaiters;
      this.openWaiters = [];
      for (const w of waiters) w();
    };
    ws.onmessage = (ev) => {
      let msg: ServerMessage<V>;
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
      } catch {
        return;
      }
      this.handle(msg);
    };
    ws.onclose = () => {
      this.ws = null;
      if (this.closedByUser) {
        this.setState('closed');
        return;
      }
      this.setState('reconnecting');
      const delay = this.backoff;
      this.backoff = Math.min(this.backoff * 2, 8000);
      setTimeout(() => {
        if (!this.closedByUser) this.open();
      }, delay);
    };
    ws.onerror = () => {
      /* onclose 가 처리 */
    };
  }

  close() {
    this.closedByUser = true;
    this.ws?.close();
  }

  private raw(msg: ClientMessage) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  private request(msg: ClientMessage & { reqId: string }, resend = false): Promise<ServerMessage> {
    return new Promise((resolve, reject) => {
      this.pending.set(msg.reqId, { resolve, reject, resend: resend ? msg : undefined });
      this.raw(msg);
    });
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
          p.reject(Object.assign(new Error(msg.message), { code: msg.code }));
        } else {
          for (const l of this.errorListeners) l({ code: String(msg.code), message: msg.message });
        }
        return;
      }
    }
  }

  private acceptView(version: number, view: V) {
    if (version < this.version) return; // 더 오래된 뷰는 무시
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
    this.version = 0;
    this.acceptView(r.version, r.view);
  }

  async create(
    gameId: string,
    options?: Record<string, unknown>,
  ): Promise<{ roomId: string; roomCode: string; claimed?: JoinResult<V>[] }> {
    await this.connect();
    const m = await this.request({ t: 'create', reqId: newId('req'), gameId, options });
    if (m.t !== 'created') throw new Error('예상치 못한 응답');
    return { roomId: m.roomId, roomCode: m.roomCode, claimed: m.claimed as JoinResult<V>[] | undefined };
  }

  async join(gameId: string, roomCode: string, seatId: string): Promise<JoinResult<V>> {
    await this.connect();
    const m = await this.request({ t: 'join', reqId: newId('req'), gameId, roomCode, seatId });
    if (m.t !== 'joined') throw new Error('예상치 못한 응답');
    this.acceptJoin(m.result as JoinResult<V>);
    return m.result as JoinResult<V>;
  }

  /** 저장된 좌석 키로 복귀 (같은 좌석의 최신 역할별 뷰) */
  async resume(ticket: SeatTicket): Promise<JoinResult<V>> {
    this.ticket = ticket;
    await this.connect();
    if (this.view && this.ticket === ticket) {
      // connect() 의 onopen 에서 이미 resume 했을 수 있음
    }
    const m = await this.request({
      t: 'resume',
      reqId: newId('req'),
      gameId: ticket.gameId,
      roomId: ticket.roomId,
      seatId: ticket.seatId,
      reconnectKey: ticket.reconnectKey,
    });
    if (m.t !== 'joined') throw new Error('예상치 못한 응답');
    this.acceptJoin(m.result as JoinResult<V>);
    return m.result as JoinResult<V>;
  }

  /** 명령 전송. 응답 전에 끊기면 재접속 후 같은 commandId 로 자동 재전송된다. */
  async send(type: string, payload: unknown, opts?: { commandId?: string; expectedVersion?: number }): Promise<CommandResult<V>> {
    if (!this.ticket) throw new Error('좌석에 앉지 않았습니다');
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
    if (m.t !== 'receipt') throw new Error('예상치 못한 응답');
    return { receipt: m.receipt, version: m.version, view: m.view as V };
  }
}
