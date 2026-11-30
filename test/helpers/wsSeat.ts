/**
 * 인수 테스트용 WebSocket 좌석 클라이언트 — 실제 서버(apps/server)에 소켓 하나로 좌석 하나를 붙인다.
 *
 *  - create / join / resume / cmd 를 reqId 로 짝짓는다(서버 protocol.ts 그대로).
 *  - 마지막으로 받은 view·version 을 보관한다(receipt·view·joined 중 버전이 가장 높은 것).
 *  - 받은 **모든 원문 메시지**를 raw 에 기록한다 — 정보 분리(누출) 검사용.
 *  - 엔진·RoomService 를 직접 부르지 않는다. 오직 소켓으로만 말한다.
 */
import { WebSocket } from 'ws';
import type { JoinResult, Presence, Receipt, ServerMessage } from '@cage/room-core';

export const GAME_ID = 'cage-scholars';

export interface SeatTicket {
  gameId: string;
  roomId: string;
  roomCode: string;
  seatId: string;
  reconnectKey: string;
}

export interface CmdOutcome<V> {
  receipt: Receipt;
  version: number;
  view: V;
  commandId: string;
  expectedVersion: number;
}

/** 서버가 {t:'error'} 로 답한 요청 */
export class ServerError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(`${code}: ${message}`);
  }
}

let seq = 0;
/** 테스트 프로세스 안에서 겹치지 않는 ID */
export function uid(prefix: string): string {
  seq += 1;
  return `${prefix}-${process.pid}-${seq}`;
}

interface Waiter {
  pred: (m: ServerMessage, idx: number) => boolean;
  resolve: (m: ServerMessage) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  from: number;
}

export class WsSeat<V = unknown> {
  /** 받은 원문 전부(수신 순서) */
  readonly raw: string[] = [];
  readonly messages: ServerMessage<V>[] = [];
  view: V | null = null;
  version = -1;
  presence: Presence = {};
  ticket: SeatTicket | null = null;
  closed = false;
  private waiters: Waiter[] = [];

  private constructor(
    readonly ws: WebSocket,
    readonly url: string,
  ) {
    ws.on('message', (data) => this.onMessage(data.toString()));
    ws.on('close', () => {
      this.closed = true;
      for (const w of this.waiters.splice(0)) {
        clearTimeout(w.timer);
        w.reject(new Error('소켓이 닫혔다'));
      }
    });
  }

  static async open<V = unknown>(url: string): Promise<WsSeat<V>> {
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    return new WsSeat<V>(ws, url);
  }

  private onMessage(text: string) {
    this.raw.push(text);
    const m = JSON.parse(text) as ServerMessage<V>;
    this.messages.push(m);
    const idx = this.messages.length - 1;
    if (m.t === 'view' || m.t === 'receipt') {
      if (m.version >= this.version) {
        this.version = m.version;
        this.view = m.view;
      }
      if (m.t === 'view') this.presence = m.presence;
    } else if (m.t === 'joined') {
      const r = m.result as JoinResult<V>;
      if (r.version >= this.version) {
        this.version = r.version;
        this.view = r.view;
      }
    } else if (m.t === 'presence') {
      this.presence = m.presence;
    }
    for (const w of [...this.waiters]) {
      if (idx >= w.from && w.pred(m as ServerMessage, idx)) {
        this.waiters.splice(this.waiters.indexOf(w), 1);
        clearTimeout(w.timer);
        w.resolve(m as ServerMessage);
      }
    }
  }

  /** 지금 이후(from 이후) 받는 메시지 중 조건에 맞는 것을 기다린다 */
  waitFor(pred: (m: ServerMessage) => boolean, timeoutMs = 5000, from = this.messages.length): Promise<ServerMessage> {
    for (let i = from; i < this.messages.length; i++) {
      if (pred(this.messages[i] as ServerMessage)) return Promise.resolve(this.messages[i] as ServerMessage);
    }
    return new Promise((resolve, reject) => {
      const w: Waiter = {
        pred: (m) => pred(m),
        resolve,
        reject,
        from,
        timer: setTimeout(() => {
          const i = this.waiters.indexOf(w);
          if (i >= 0) this.waiters.splice(i, 1);
          reject(new Error(`메시지 대기 시간 초과. 마지막 수신: ${this.raw.slice(-2).join(' | ').slice(0, 600)}`));
        }, timeoutMs),
      };
      this.waiters.push(w);
    });
  }

  /** 이 좌석이 버전 v 이상의 뷰를 받을 때까지 기다린다 (다른 좌석 커밋 뒤 방송 수신 확인) */
  async waitVersion(v: number, timeoutMs = 5000): Promise<void> {
    if (this.version >= v) return;
    await this.waitFor((m) => (m.t === 'view' || m.t === 'receipt') && m.version >= v, timeoutMs, 0);
  }

  sendRaw(msg: unknown) {
    this.ws.send(JSON.stringify(msg));
  }

  private async request(msg: { reqId: string } & Record<string, unknown>): Promise<ServerMessage> {
    const reqId = msg.reqId;
    const p = this.waitFor((m) => 'reqId' in m && (m as { reqId?: string }).reqId === reqId);
    this.sendRaw(msg);
    const reply = await p;
    if (reply.t === 'error') throw new ServerError(reply.code, reply.message);
    return reply;
  }

  async create(options: Record<string, unknown> = {}): Promise<{ roomId: string; roomCode: string }> {
    const m = await this.request({ t: 'create', reqId: uid('req'), gameId: GAME_ID, options });
    if (m.t !== 'created') throw new Error(`created 가 아닌 응답: ${m.t}`);
    return { roomId: m.roomId, roomCode: m.roomCode };
  }

  async join(roomCode: string, seatId: string): Promise<JoinResult<V>> {
    const m = await this.request({ t: 'join', reqId: uid('req'), gameId: GAME_ID, roomCode, seatId });
    if (m.t !== 'joined') throw new Error(`joined 가 아닌 응답: ${m.t}`);
    const r = m.result as JoinResult<V>;
    this.ticket = { gameId: r.gameId, roomId: r.roomId, roomCode: r.roomCode, seatId: r.seatId, reconnectKey: r.reconnectKey };
    return r;
  }

  async resume(t: SeatTicket): Promise<JoinResult<V>> {
    const m = await this.request({
      t: 'resume',
      reqId: uid('req'),
      gameId: t.gameId,
      roomId: t.roomId,
      seatId: t.seatId,
      reconnectKey: t.reconnectKey,
    });
    if (m.t !== 'joined') throw new Error(`joined 가 아닌 응답: ${m.t}`);
    const r = m.result as JoinResult<V>;
    this.ticket = { gameId: r.gameId, roomId: r.roomId, roomCode: r.roomCode, seatId: r.seatId, reconnectKey: r.reconnectKey };
    return r;
  }

  /**
   * 명령 봉투 전송. expectedVersion 기본값 = 마지막으로 받은 버전, commandId 기본값 = 새 ID.
   * 영수증(committed/rejected/stale)을 돌려준다. 방 오류({t:'error'})는 ServerError 로 던진다.
   */
  async cmd(
    type: string,
    payload: Record<string, unknown> = {},
    opts: { commandId?: string; expectedVersion?: number; roomId?: string } = {},
  ): Promise<CmdOutcome<V>> {
    if (!this.ticket) throw new Error('좌석에 앉기 전이다');
    const commandId = opts.commandId ?? uid('cmd');
    const expectedVersion = opts.expectedVersion ?? this.version;
    const m = await this.request({
      t: 'cmd',
      reqId: uid('req'),
      gameId: this.ticket.gameId,
      roomId: opts.roomId ?? this.ticket.roomId,
      commandId,
      expectedVersion,
      type,
      payload,
    });
    if (m.t !== 'receipt') throw new Error(`receipt 가 아닌 응답: ${m.t}`);
    return { receipt: m.receipt, version: m.version, view: m.view as V, commandId, expectedVersion };
  }

  async ping(): Promise<void> {
    const reqId = uid('ping');
    const p = this.waitFor((m) => m.t === 'pong' && (m as { reqId?: string }).reqId === reqId);
    this.sendRaw({ t: 'ping', reqId });
    await p;
  }

  async close(): Promise<void> {
    if (this.closed || this.ws.readyState === WebSocket.CLOSED) {
      this.closed = true;
      return;
    }
    await new Promise<void>((resolve) => {
      this.ws.once('close', () => resolve());
      this.ws.close();
    });
  }
}
