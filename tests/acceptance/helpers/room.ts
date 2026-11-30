/**
 * 인수 테스트 공용 도구 — 방 서버 수준 (RoomManager + 실제 devilsEditAdapter + ':memory:' SQLite + 가짜 시계)
 *
 * room-core의 테스트 하네스와 독립적으로 작성했다(같은 아이디어: 가짜 시계 + 수동 스케줄러 + 메시지 수집 sink).
 * 전송 계층(ws.ts)이 보내는 'joined'·'export' 메시지는 manager가 sink로 보내지 않고 반환값으로 돌려주므로,
 * 여기서 같은 모양으로 sink 기록에 덧붙여 "그 좌석의 소켓으로 나간 모든 메시지"를 재현한다.
 */
import type { CommandReceipt, JoinResult, ServerMessage } from '../../../packages/room-core/src/contract';
import { RoomManager, type Logger, type MessageSink, type Scheduler, type Session } from '../../../packages/room-core/src/manager';
import { RoomStore } from '../../../packages/room-core/src/store';
import type { RandomBytes } from '../../../packages/room-core/src/ids';
import { devilsEditAdapter } from '../../../packages/devils-edit/src/adapter';
import type { GameState, GameView } from '../../../packages/devils-edit/src/types';

export const GAME = 'devils-edit';

export class FakeClock {
  now: number;
  private seq = 1;
  private readonly timers = new Map<number, { at: number; fn: () => void }>();
  constructor(start = 1_760_000_000_000) {
    this.now = start;
  }
  readonly clock = (): number => this.now;
  readonly scheduler: Scheduler = {
    setTimeout: (fn, ms) => {
      const id = this.seq++;
      this.timers.set(id, { at: this.now + Math.max(0, ms), fn });
      return id;
    },
    clearTimeout: (h) => {
      this.timers.delete(h as number);
    },
  };
  /** target까지 시계를 진행하며 그 사이 예약된 타이머를 시각 순서대로 실행 */
  advanceTo(target: number): void {
    for (let guard = 0; guard < 100_000; guard++) {
      let id: number | null = null;
      let at = Infinity;
      for (const [k, t] of this.timers) if (t.at <= target && t.at < at) (at = t.at), (id = k);
      if (id === null) break;
      const t = this.timers.get(id)!;
      this.timers.delete(id);
      if (t.at > this.now) this.now = t.at;
      t.fn();
    }
    if (target > this.now) this.now = target;
  }
  pendingCount(): number {
    return this.timers.size;
  }
}

/** 그 좌석의 소켓으로 나간 메시지 기록 (JSON 왕복으로 실제 전송을 흉내) */
export class Wire implements MessageSink {
  readonly messages: ServerMessage[] = [];
  closed = false;
  send(msg: ServerMessage): void {
    this.messages.push(JSON.parse(JSON.stringify(msg)) as ServerMessage);
  }
  close(): void {
    this.closed = true;
  }
  /** ws 계층이 보낼 메시지를 같은 기록에 덧붙인다 */
  record(msg: ServerMessage): void {
    this.send(msg);
  }
  states(): Extract<ServerMessage, { t: 'state' }>[] {
    return this.messages.filter((m) => m.t === 'state') as Extract<ServerMessage, { t: 'state' }>[];
  }
  lastView(): GameView | null {
    const s = this.states();
    return s.length ? (s[s.length - 1]!.view as GameView) : null;
  }
}

/** 결정적 난수 바이트 (mulberry32) — 방 시드·좌석 id·키를 재현 가능하게 */
export function seededBytes(seed: number): RandomBytes {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  return (size) => {
    const out = new Uint8Array(size);
    for (let i = 0; i < size; i++) out[i] = next() & 0xff;
    return out;
  };
}

export interface Seat {
  nick: string;
  seatId: string;
  reconnectKey: string;
  session: Session;
  wire: Wire;
  /** 이 좌석의 소켓으로 나간 모든 메시지(재접속 전후 포함, 시간 순) */
  log: ServerMessage[];
}

export function quietLogger(): Logger & { errors: unknown[][] } {
  const errors: unknown[][] = [];
  return { errors, info: () => {}, warn: () => {}, error: (...a) => errors.push(a) };
}

let cmdN = 0;
export const newId = (p = 'cmd') => `${p}_${++cmdN}`;

export class Table {
  readonly time = new FakeClock();
  readonly store = new RoomStore(':memory:');
  readonly logger = quietLogger();
  mgr: RoomManager;
  readonly seats: Seat[] = [];
  private readonly randomSeed: number;
  roomId = '';
  roomCode = '';

  constructor(randomSeed: number) {
    this.randomSeed = randomSeed;
    this.mgr = new RoomManager({
      store: this.store,
      adapters: [devilsEditAdapter],
      clock: this.time.clock,
      scheduler: this.time.scheduler,
      randomBytes: seededBytes(randomSeed),
      logger: this.logger,
    });
  }

  /** 방을 만들고 nicks[1..]가 방 코드로 입장 */
  static open(nicks: string[], randomSeed = 1): Table {
    const t = new Table(randomSeed);
    const wire0 = new Wire();
    const r0 = t.mgr.create(GAME, nicks[0], wire0);
    if (!r0.ok) throw new Error(`방 생성 실패 ${r0.code}`);
    t.roomId = r0.result.roomId;
    t.roomCode = r0.result.roomCode;
    t.addSeat(nicks[0]!, r0.session, r0.result, wire0);
    for (let i = 1; i < nicks.length; i++) {
      t.time.advanceTo(t.time.now + 5);
      const w = new Wire();
      const r = t.mgr.join(GAME, t.roomCode, nicks[i], w);
      if (!r.ok) throw new Error(`입장 실패 ${r.code}`);
      t.addSeat(nicks[i]!, r.session, r.result, w);
    }
    return t;
  }

  private addSeat(nick: string, session: Session, result: JoinResult, wire: Wire): void {
    // sink 기록과 joined 메시지를 하나의 시간 순 로그로 합친다
    const log: ServerMessage[] = [];
    const seatObj: Seat = { nick, seatId: result.seatId, reconnectKey: result.reconnectKey, session, wire, log };
    this.bindWire(seatObj, wire);
    log.push(JSON.parse(JSON.stringify({ t: 'joined', reqId: 'r', result, serverNow: this.time.now })) as ServerMessage);
    this.seats.push(seatObj);
  }

  private bindWire(s: Seat, wire: Wire): void {
    const orig = wire.send.bind(wire);
    wire.send = (msg: ServerMessage) => {
      orig(msg);
      s.log.push(wire.messages[wire.messages.length - 1]!);
    };
  }

  close(): void {
    this.mgr.shutdown();
    this.store.close();
  }

  /** 서버 재시작 흉내: 같은 SQLite 저장소로 새 RoomManager를 만든다(모든 좌석은 끊김으로 복원). */
  restart(): void {
    this.mgr.shutdown();
    this.mgr = new RoomManager({
      store: this.store,
      adapters: [devilsEditAdapter],
      clock: this.time.clock,
      scheduler: this.time.scheduler,
      randomBytes: seededBytes(this.randomSeed + 1_000_003),
      logger: this.logger,
    });
  }

  snapshot() {
    return this.mgr.snapshot(GAME, this.roomId)!;
  }
  state(): GameState {
    return this.snapshot().state as GameState;
  }
  version(): number {
    return this.snapshot().version;
  }
  seatIndexOf(seatId: string): number {
    return this.seats.findIndex((s) => s.seatId === seatId);
  }
  /** 이번 판 배역/배심원 좌석 */
  roleSeat(role: 'A' | 'B'): Seat {
    return this.seats[this.seatIndexOf(this.state().round!.roles[role])]!;
  }
  jurorSeats(): Seat[] {
    return this.state().round!.jurors.map((j) => this.seats[this.seatIndexOf(j)]!);
  }

  /** 명령 보내기 (기본: 현재 버전, 새 commandId) */
  cmd(
    s: Seat,
    type: string,
    payload: unknown,
    opts: { commandId?: string; expectedVersion?: number; extra?: Record<string, unknown> } = {},
  ): CommandReceipt {
    const envelope = {
      gameId: GAME,
      roomId: this.roomId,
      commandId: opts.commandId ?? newId(),
      expectedVersion: opts.expectedVersion ?? this.version(),
      type,
      payload,
      ...(opts.extra ?? {}),
    };
    const r = this.mgr.command(s.session, envelope);
    if (!r) throw new Error('세션이 유효하지 않음');
    return r;
  }

  okCmd(s: Seat, type: string, payload: unknown, opts: { commandId?: string } = {}): CommandReceipt {
    const r = this.cmd(s, type, payload, opts);
    if (r.status !== 'accepted') throw new Error(`${type} 거절: ${r.status} ${r.code} ${r.message}`);
    return r;
  }

  disconnect(s: Seat): void {
    this.mgr.disconnect(s.session);
  }

  /** 같은 좌석으로 복귀(새 연결) — joined 결과를 로그에 덧붙이고 새 sink를 연결 */
  resume(s: Seat): JoinResult {
    const w = new Wire();
    this.bindWire(s, w);
    const r = this.mgr.resume(GAME, this.roomId, s.seatId, s.reconnectKey, w);
    if (!r.ok) throw new Error(`복귀 실패 ${r.code}`);
    s.session = r.session;
    s.wire = w;
    s.log.push(JSON.parse(JSON.stringify({ t: 'joined', reqId: 'r', result: r.result, serverNow: this.time.now })) as ServerMessage);
    return r.result;
  }

  /** 내보내기 요청 — ws 계층이 보낼 {t:'export'} 메시지를 로그에 덧붙인다 */
  exportFor(s: Seat): unknown {
    const data = this.mgr.exportFor(s.session);
    s.log.push(JSON.parse(JSON.stringify({ t: 'export', reqId: 'x', data })) as ServerMessage);
    return data;
  }

  advanceTo(at: number): void {
    this.time.advanceTo(at);
  }

  /* ── 진행 보조 ── */
  debate() {
    return this.state().round!.debate!;
  }
  turnOpen(t = this.debate().turnIndex): number {
    const d = this.debate();
    return d.startedAt + t * d.turnMs;
  }
  turnClose(t = this.debate().turnIndex): number {
    return this.turnOpen(t) + this.debate().turnMs;
  }
}
