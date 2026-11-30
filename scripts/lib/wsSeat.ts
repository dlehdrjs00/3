/**
 * 리플레이용 WebSocket 좌석 — 소켓 하나 = 좌석 하나. [담당: 리플레이 작업자]
 *
 *  - 이 좌석이 **자기 소켓으로 받은 메시지**만 보관한다(원문 로그 포함). 다른 좌석의 뷰에 손댈 길이 없다.
 *  - 명령은 room-core 공통 봉투 {gameId, roomId, commandId, expectedVersion, type, payload} 로 보낸다.
 *    expectedVersion 은 이 좌석이 마지막으로 받은 버전이다.
 *  - 두 좌석이 번갈아 움직일 때 낡은 버전으로 보내지 않도록, 방의 최신 커밋 버전(공개 숫자)만 공유하는
 *    RoomClock 을 둔다. 뷰 내용은 공유하지 않는다.
 */
import WebSocket from 'ws';
import type { JoinResult, Receipt, ServerMessage } from '@cage/room-core';

/** 방의 최신 커밋 버전 — 두 좌석이 공유하는 유일한 값(뷰 내용 아님) */
export class RoomClock {
  latest = 0;
  bump(v: number): void {
    if (v > this.latest) this.latest = v;
  }
}

export interface RawEntry {
  /** 받은 순서 */
  seq: number;
  /** 메시지 종류(t) */
  t: string;
  /** 받은 원문 그대로 */
  raw: string;
  /** 이 메시지를 받았을 때(또는 담긴 뷰의) 장 ID */
  chapterId: string | null;
  /** 이 메시지 시점에 도록(ended) 단계였는가 */
  ended: boolean;
}

export interface CommandOutcome<V> {
  receipt: Receipt;
  version: number;
  view: V;
  /** 이 명령에 쓴 봉투(재전송 검사용) */
  envelope: { commandId: string; expectedVersion: number; type: string; payload: unknown };
}

export class ReplayError extends Error {}

interface Pending {
  resolve: (m: ServerMessage) => void;
  reject: (e: Error) => void;
}

interface ViewLike {
  common?: { chapter?: { id?: string }; ended?: boolean };
}

const WAIT_MS = 10_000;

export class WsSeat<V> {
  private ws: WebSocket | null = null;
  private pending = new Map<string, Pending>();
  private waiters = new Set<() => void>();
  private reqSeq = 0;
  private cmdSeq = 0;
  private rawSeq = 0;
  private closedByMe = false;

  gameId = '';
  roomId = '';
  roomCode = '';
  seatId = '';
  reconnectKey = '';
  version = 0;
  view: V | null = null;
  /** 이 좌석(모든 소켓 세대 합쳐)이 받은 원문 */
  readonly raw: RawEntry[] = [];
  /** 보낸 명령 수(거절·재전송 포함) */
  sent = 0;
  /** 낡은 버전으로 거절되어 다시 보낸 횟수(정상 진행이면 0) */
  staleRetries = 0;
  /** 소켓을 새로 연 횟수(처음 1 + 재접속) */
  sockets = 0;

  constructor(
    private readonly url: string,
    /** commandId 접두어(결정론적 명령 ID) */
    private readonly tag: string,
    private readonly clock: RoomClock,
  ) {}

  // ── 연결 ───────────────────────────────────────────────

  async open(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    this.closedByMe = false;
    const ws = new WebSocket(this.url, { perMessageDeflate: false });
    this.ws = ws;
    this.sockets += 1;
    await new Promise<void>((resolve, reject) => {
      const onErr = (e: Error) => reject(e);
      ws.once('error', onErr);
      ws.once('open', () => {
        ws.off('error', onErr);
        resolve();
      });
    });
    ws.on('message', (data) => this.onMessage(String(data)));
    ws.on('close', () => {
      if (this.ws === ws) this.ws = null;
      const err = new ReplayError(this.closedByMe ? '소켓을 닫았다' : '소켓이 서버 쪽에서 닫혔다');
      for (const [, p] of this.pending) p.reject(err);
      this.pending.clear();
      this.notify();
    });
  }

  /** 소켓을 닫는다(좌석 키는 보관 — resume 으로 돌아올 수 있다) */
  async close(): Promise<void> {
    const ws = this.ws;
    if (!ws) return;
    this.closedByMe = true;
    if (ws.readyState === WebSocket.CLOSED) return;
    await new Promise<void>((done) => {
      ws.once('close', () => done());
      ws.close(1000, 'replay');
    });
  }

  private onMessage(raw: string): void {
    let msg: ServerMessage<V>;
    try {
      msg = JSON.parse(raw) as ServerMessage<V>;
    } catch {
      this.logRaw('?', raw, null);
      return;
    }
    let carried: V | null = null;
    if (msg.t === 'view' || msg.t === 'receipt') carried = msg.view;
    else if (msg.t === 'joined') carried = msg.result.view as V;
    else if (msg.t === 'created' && msg.claimed && msg.claimed[0]) carried = msg.claimed[0].view as V;
    this.logRaw(msg.t, raw, carried);

    switch (msg.t) {
      case 'view':
        this.accept(msg.version, msg.view);
        break;
      case 'receipt':
        this.accept(msg.version, msg.view);
        this.settle(msg.reqId ?? msg.receipt.commandId, msg);
        break;
      case 'created':
      case 'joined':
      case 'pong':
        if (msg.reqId) this.settle(msg.reqId, msg);
        break;
      case 'error': {
        const p = msg.reqId ? this.pending.get(msg.reqId) : undefined;
        if (p && msg.reqId) {
          this.pending.delete(msg.reqId);
          p.reject(new ReplayError(`[${msg.code}] ${msg.message}`));
        }
        break;
      }
      case 'presence':
        break;
    }
    this.notify();
  }

  private logRaw(t: string, raw: string, carried: V | null): void {
    const prev = this.raw[this.raw.length - 1];
    const c = (carried as ViewLike | null)?.common;
    const chapterId = c?.chapter?.id ?? (this.view as ViewLike | null)?.common?.chapter?.id ?? prev?.chapterId ?? null;
    const ended = c ? c.ended === true : (prev?.ended ?? false);
    this.raw.push({ seq: ++this.rawSeq, t, raw, chapterId, ended });
  }

  private accept(version: number, view: V): void {
    if (version >= this.version || this.view === null) {
      this.version = version;
      this.view = view;
    }
    this.clock.bump(version);
  }

  private settle(key: string, msg: ServerMessage): void {
    const p = this.pending.get(key);
    if (!p) return;
    this.pending.delete(key);
    p.resolve(msg);
  }

  private notify(): void {
    for (const w of [...this.waiters]) w();
  }

  private request(msg: Record<string, unknown> & { reqId: string }): Promise<ServerMessage> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.reject(new ReplayError('소켓이 열려 있지 않다'));
    return new Promise<ServerMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(msg.reqId);
        reject(new ReplayError(`응답 시간 초과: ${String(msg.t)} ${msg.reqId}`));
      }, WAIT_MS);
      this.pending.set(msg.reqId, {
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      ws.send(JSON.stringify(msg));
    });
  }

  private nextReq(kind: string): string {
    this.reqSeq += 1;
    return `${this.tag}.${kind}.${this.reqSeq}`;
  }

  // ── 방 ─────────────────────────────────────────────────

  async create(gameId: string, options: Record<string, unknown>): Promise<{ roomId: string; roomCode: string }> {
    const m = await this.request({ t: 'create', reqId: this.nextReq('create'), gameId, options });
    if (m.t !== 'created') throw new ReplayError(`방 만들기 응답이 이상하다: ${m.t}`);
    return { roomId: m.roomId, roomCode: m.roomCode };
  }

  async join(gameId: string, roomCode: string, seatId: string): Promise<JoinResult<V>> {
    const m = await this.request({ t: 'join', reqId: this.nextReq('join'), gameId, roomCode, seatId });
    if (m.t !== 'joined') throw new ReplayError(`입장 응답이 이상하다: ${m.t}`);
    return this.adopt(m.result as JoinResult<V>);
  }

  /** 서버가 발급한 좌석 재접속 키로 복귀 (새 소켓) */
  async resume(): Promise<JoinResult<V>> {
    const m = await this.request({
      t: 'resume',
      reqId: this.nextReq('resume'),
      gameId: this.gameId,
      roomId: this.roomId,
      seatId: this.seatId,
      reconnectKey: this.reconnectKey,
    });
    if (m.t !== 'joined') throw new ReplayError(`복귀 응답이 이상하다: ${m.t}`);
    return this.adopt(m.result as JoinResult<V>);
  }

  private adopt(r: JoinResult<V>): JoinResult<V> {
    this.gameId = r.gameId;
    this.roomId = r.roomId;
    this.roomCode = r.roomCode;
    this.seatId = r.seatId;
    this.reconnectKey = r.reconnectKey;
    this.version = r.version;
    this.view = r.view;
    this.clock.bump(r.version);
    return r;
  }

  // ── 대기 ───────────────────────────────────────────────

  /** 자기 뷰가 조건을 만족할 때까지 기다린다(자기 소켓으로 받은 뷰만 본다) */
  waitFor(pred: (view: V, version: number) => boolean, what: string, ms = WAIT_MS): Promise<V> {
    return new Promise<V>((resolve, reject) => {
      const check = (): boolean => {
        if (this.view !== null && pred(this.view, this.version)) {
          cleanup();
          resolve(this.view);
          return true;
        }
        return false;
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new ReplayError(`${this.seatId} 좌석 대기 시간 초과: ${what} (버전 ${this.version})`));
      }, ms);
      const cleanup = () => {
        clearTimeout(timer);
        this.waiters.delete(waiter);
      };
      const waiter = () => {
        check();
      };
      this.waiters.add(waiter);
      check();
    });
  }

  /** 방의 최신 커밋 버전까지 이 좌석의 뷰가 따라잡을 때까지 */
  async sync(): Promise<void> {
    const target = this.clock.latest;
    if (this.version >= target) return;
    await this.waitFor((_v, ver) => ver >= target, `버전 ${target} 수신`);
  }

  // ── 명령 ───────────────────────────────────────────────

  /** 공통 봉투로 명령을 보낸다. 낡음(stale)이면 받은 최신 뷰로 한 번 다시 보낸다. */
  async command(type: string, payload: unknown): Promise<CommandOutcome<V>> {
    await this.sync();
    for (let attempt = 0; ; attempt++) {
      this.cmdSeq += 1;
      const envelope = {
        commandId: `${this.tag}.${this.cmdSeq}`,
        expectedVersion: this.version,
        type,
        payload,
      };
      const out = await this.sendEnvelope(envelope);
      if (out.receipt.status === 'stale' && attempt === 0) {
        this.staleRetries += 1;
        continue;
      }
      return out;
    }
  }

  /** 봉투를 그대로 보낸다(같은 commandId 재전송 검사에도 쓴다) */
  async sendEnvelope(envelope: CommandOutcome<V>['envelope']): Promise<CommandOutcome<V>> {
    this.sent += 1;
    const m = await this.request({
      t: 'cmd',
      reqId: envelope.commandId,
      gameId: this.gameId,
      roomId: this.roomId,
      commandId: envelope.commandId,
      expectedVersion: envelope.expectedVersion,
      type: envelope.type,
      payload: envelope.payload,
    });
    if (m.t !== 'receipt') throw new ReplayError(`명령 응답이 이상하다: ${m.t}`);
    return { receipt: m.receipt, version: m.version, view: m.view as V, envelope };
  }
}
