/**
 * RoomManager — 전송 계층과 무관한 방 서버 핵심 로직.
 *
 * 같은 프로세스·단일 스레드에서 모든 처리를 동기로 직렬 수행한다(await 없음 → 방 단위 경합 없음).
 * 바깥으로 나가는 메시지는 outbox에 모았다가 작업이 끝날 때 순서대로 보낸다.
 * sink.send 안에서 manager를 다시 호출해도 메시지 순서가 뒤집히지 않는다.
 *
 * 명령 처리 순서(contract.ts 불변식 그대로)
 *   세션 확인 → 봉투 검사 → 중복 영수증 조회 → tick 커밋·발행 → 버전 검사 → adapter.command
 *   → 성공: version+1, 상태+영수증 한 트랜잭션 저장, 발신자에게 receipt → 접속한 모든 좌석에 각자의 state
 *   → 실패: rejected 영수증 저장, 상태 불변
 */
import type {
  CommandEnvelope,
  CommandReceipt,
  GameAdapter,
  GameId,
  JoinErrorCode,
  JoinResult,
  RoomId,
  SeatId,
  ServerMessage,
} from './contract';
import {
  defaultRandomBytes,
  generateReconnectKey,
  generateRoomCode,
  generateRoomId,
  generateSeatId,
  generateSeed,
  hashKey,
  normalizeRoomCode,
  verifyKey,
  type RandomBytes,
} from './ids';
import { normalizeNickname } from './nickname';
import type { RoomStore } from './store';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGameAdapter = GameAdapter<any, any>;

export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** 한 세션(접속)의 출구. 전송 계층이 구현한다. */
export interface MessageSink {
  send(msg: ServerMessage): void;
  /** 다른 연결이 같은 좌석으로 복귀해 이 세션이 밀려났을 때 등 서버가 연결을 끊을 때 호출 */
  close?(): void;
}

export interface Logger {
  info?(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

export interface RoomManagerOptions {
  store: RoomStore;
  adapters: ReadonlyArray<AnyGameAdapter> | Readonly<Record<string, AnyGameAdapter>>;
  clock?: () => number;
  scheduler?: Scheduler;
  randomBytes?: RandomBytes;
  logger?: Logger;
  /** 서버 전체 활성 방 수 상한 (기본 2,000). 넘으면 방 만들기는 join-error 'rate-limited' */
  maxRooms?: number;
  /**
   * 끊김 커밋 지연(ms, 기본 0 = 즉시). 끊긴 좌석이 이 시간 안에 복귀하면 끊김·복귀를 커밋하지 않는다.
   * 순간적인 망 끊김이 다른 사람 화면에 깜빡이지 않고, 끊기·복귀 반복으로 커밋·발행을 증폭하는 공격을 막는다.
   * 지연 후 커밋할 때 어댑터에는 "실제로 끊긴 시각"을 넘긴다(장기 이탈 판정 기준 유지).
   */
  presenceGraceMs?: number;
}

/** 접속 세션. 좌석 소유의 유일한 근거다(봉투의 좌석 정보는 믿지 않는다). */
export interface Session {
  readonly id: number;
  readonly gameId: GameId;
  readonly roomId: RoomId;
  readonly seatId: SeatId;
  /** 밀려났거나 끊겼거나 방이 삭제되면 false */
  readonly active: boolean;
}

export type SessionResult<V = unknown> =
  | { ok: true; session: Session; result: JoinResult<V> }
  | { ok: false; code: JoinErrorCode; message: string };

/** 테스트·운영 점검용 방 스냅샷(서버 내부 전용 — 클라이언트에 보내지 말 것) */
export interface RoomSnapshot {
  gameId: GameId;
  roomId: RoomId;
  roomCode: string;
  version: number;
  seed: string;
  state: unknown;
  createdAt: number;
  updatedAt: number;
  seats: Array<{ seatId: SeatId; nickname: string; createdAt: number; connected: boolean }>;
  /** 예약된 타이머의 기상 시각(nextWakeAt). 없으면 null */
  timerAt: number | null;
}

class SessionImpl implements Session {
  active = true;
  /** 이 세션에 마지막으로 보낸 뷰의 키(serverNow 제외). 같으면 다시 보내지 않는다(부수 채널 차단). */
  lastViewKey: string | null = null;
  constructor(
    readonly id: number,
    readonly gameId: GameId,
    readonly roomId: RoomId,
    readonly seatId: SeatId,
    readonly sink: MessageSink,
  ) {}
}

/** 발행 중복 판정용 키: 뷰 최상위의 serverNow(매번 바뀌는 시계 값)는 무시한다 */
function viewKey(view: unknown): string {
  if (view && typeof view === 'object' && !Array.isArray(view) && 'serverNow' in (view as object)) {
    const { serverNow: _clock, ...rest } = view as Record<string, unknown>;
    void _clock;
    return JSON.stringify(rest);
  }
  return JSON.stringify(view);
}

interface SeatRecord {
  seatId: SeatId;
  nickname: string;
  keyHash: string;
  createdAt: number;
}

interface RoomEntry {
  gameId: GameId;
  roomId: RoomId;
  roomCode: string;
  seed: string;
  createdAt: number;
  updatedAt: number;
  version: number;
  state: unknown;
  /** 마지막으로 커밋된 상태(JSON). 어댑터가 예외로 상태를 망가뜨렸을 때 되돌리는 기준 */
  stateJson: string;
  adapter: AnyGameAdapter;
  seats: Map<SeatId, SeatRecord>;
  sessions: Map<SeatId, SessionImpl>;
  timer: unknown;
  timerAt: number | null;
  /** 변화 없이 깨어난 연속 횟수(nextWakeAt이 과거에 머무는 어댑터 버그에서 바쁜 반복을 막는다) */
  idleWakes: number;
  deleted: boolean;
}

type OutboxItem = { sink: MessageSink; msg: ServerMessage } | { sink: MessageSink; close: true };

const COMMAND_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const TYPE_MAX = 40;
/** setTimeout 최대 지연(약 24.8일). 그보다 먼 기상은 중간에 한 번 깨어 다시 예약한다. */
const MAX_TIMEOUT_MS = 2_147_483_647;
const IDLE_BACKOFF_MAX_MS = 1_000;

const MSG = {
  tooManyRooms: '서버에 열린 방이 너무 많아요. 잠시 후 다시 시도해 주세요.',
  unknownGame: '알 수 없는 게임이에요.',
  roomNotFound: '방을 찾을 수 없어요. 방 코드를 확인해 주세요.',
  roomFull: '방이 가득 찼어요.',
  badKey: '이 좌석으로 돌아갈 수 없어요. 재접속 정보가 맞지 않아요.',
  badRequest: '요청 형식이 올바르지 않아요.',
  createFailed: '방을 만들지 못했어요. 잠시 후 다시 시도해 주세요.',
  joinFailed: '방에 들어가지 못했어요. 잠시 후 다시 시도해 주세요.',
  wrongRoom: '지금 접속한 방의 명령이 아니에요.',
  badEnvelope: '명령 형식이 올바르지 않아요.',
  stale: '그사이 상태가 바뀌었어요. 최신 화면을 확인하고 다시 시도해 주세요.',
  internal: '서버 내부 오류로 명령을 처리하지 못했어요.',
  replaced: '다른 연결에서 이 좌석으로 다시 들어왔어요. 이 화면은 연결이 끊겼어요.',
  expired: '보관 기한이 지나 방이 정리되었어요.',
  noSession: '방에 접속되어 있지 않아요.',
} as const;

const defaultScheduler: Scheduler = {
  setTimeout(fn, ms) {
    const h = setTimeout(fn, ms);
    (h as { unref?: () => void }).unref?.();
    return h;
  },
  clearTimeout(handle) {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

const defaultLogger: Logger = {
  info: (...a) => console.log('[room-core]', ...a),
  warn: (...a) => console.warn('[room-core]', ...a),
  error: (...a) => console.error('[room-core]', ...a),
};

const VIEW_FAILED = Symbol('view-failed');

export class RoomManager {
  readonly store: RoomStore;
  private readonly adapters = new Map<GameId, AnyGameAdapter>();
  private readonly clock: () => number;
  private readonly maxRooms: number;
  private readonly presenceGraceMs: number;
  /** 끊김 커밋 대기: `${roomId}\n${seatId}` → 타이머·끊긴 시각 */
  private readonly pendingOffline = new Map<string, { handle: unknown; at: number }>();
  private readonly scheduler: Scheduler;
  private readonly randomBytes: RandomBytes;
  private readonly log: Logger;

  private readonly rooms = new Map<RoomId, RoomEntry>();
  /** `${gameId}\n${roomCode}` → 방 */
  private readonly roomsByCode = new Map<string, RoomEntry>();
  private readonly outbox: OutboxItem[] = [];
  private flushing = false;
  private nextSessionId = 1;
  private stopped = false;

  constructor(opts: RoomManagerOptions) {
    this.store = opts.store;
    this.clock = opts.clock ?? (() => Date.now());
    this.maxRooms = opts.maxRooms ?? 2_000;
    this.presenceGraceMs = Math.max(0, opts.presenceGraceMs ?? 0);
    this.scheduler = opts.scheduler ?? defaultScheduler;
    this.randomBytes = opts.randomBytes ?? defaultRandomBytes;
    this.log = opts.logger ?? defaultLogger;
    const list = Array.isArray(opts.adapters)
      ? (opts.adapters as ReadonlyArray<AnyGameAdapter>)
      : Object.values(opts.adapters as Record<string, AnyGameAdapter>);
    for (const a of list) {
      if (!a || typeof a.gameId !== 'string' || a.gameId.length === 0) throw new Error('어댑터에 gameId가 없습니다.');
      if (this.adapters.has(a.gameId)) throw new Error(`같은 gameId의 어댑터가 두 번 등록되었습니다: ${a.gameId}`);
      this.adapters.set(a.gameId, a);
    }
    this.restore();
  }

  /* ───────────────────────── 공개 API ───────────────────────── */

  now(): number {
    return this.clock();
  }

  hasGame(gameId: unknown): boolean {
    return typeof gameId === 'string' && this.adapters.has(gameId);
  }

  roomCount(): number {
    return this.rooms.size;
  }

  sessionCount(): number {
    let n = 0;
    for (const r of this.rooms.values()) n += r.sessions.size;
    return n;
  }

  isActive(session: Session | null | undefined): boolean {
    if (!session || !(session instanceof SessionImpl) || !session.active) return false;
    const room = this.rooms.get(session.roomId);
    return !!room && !room.deleted && room.sessions.get(session.seatId) === session;
  }

  /** 새 방을 만들고 방장 좌석으로 접속한다. */
  create(gameId: GameId, nickname: unknown, sink: MessageSink): SessionResult {
    const adapter = this.adapterFor(gameId);
    if (!adapter) return fail('unknown-game', MSG.unknownGame);
    const nick = normalizeNickname(nickname);
    if (!nick.ok) return fail('bad-nickname', nick.message);
    if (this.liveRoomCount() >= this.maxRooms) return fail('rate-limited', MSG.tooManyRooms);

    const now = this.clock();
    let room: RoomEntry;
    let reconnectKey: string;
    let seatId: SeatId;
    try {
      const roomId = this.uniqueRoomId();
      const roomCode = this.uniqueRoomCode(gameId);
      seatId = generateSeatId(this.randomBytes);
      reconnectKey = generateReconnectKey(this.randomBytes);
      const seed = generateSeed(this.randomBytes);
      let state: unknown = adapter.createState({
        roomId,
        roomCode,
        hostSeatId: seatId,
        hostNickname: nick.nickname,
        seed,
        now,
      });
      const present = adapter.presence(state, seatId, true, now);
      if (present != null) state = present;
      const stateJson = JSON.stringify(state);
      const seat: SeatRecord = { seatId, nickname: nick.nickname, keyHash: hashKey(reconnectKey), createdAt: now };
      room = {
        gameId,
        roomId,
        roomCode,
        seed,
        createdAt: now,
        updatedAt: now,
        version: 1,
        state,
        stateJson,
        adapter,
        seats: new Map([[seatId, seat]]),
        sessions: new Map(),
        timer: null,
        timerAt: null,
        idleWakes: 0,
        deleted: false,
      };
      this.store.insertRoom(
        { gameId, roomId, roomCode, version: 1, seed, stateJson, createdAt: now, updatedAt: now },
        { gameId, roomId, seatId, nickname: seat.nickname, keyHash: seat.keyHash, createdAt: now },
      );
    } catch (err) {
      this.log.error('방 생성 실패', gameId, err);
      return fail('internal', MSG.createFailed);
    }
    this.rooms.set(room.roomId, room);
    this.roomsByCode.set(codeKey(gameId, room.roomCode), room);
    const session = this.attach(room, seatId, sink);
    this.schedule(room, now);
    const result = this.joinResult(room, seatId, reconnectKey, now);
    this.flush();
    return { ok: true, session, result };
  }

  /** 방 코드로 "새 좌석"을 만들어 입장한다. 코드로는 기존 좌석을 얻을 수 없다. */
  join(gameId: GameId, roomCode: unknown, nickname: unknown, sink: MessageSink): SessionResult {
    const adapter = this.adapterFor(gameId);
    if (!adapter) return fail('unknown-game', MSG.unknownGame);
    const nick = normalizeNickname(nickname);
    if (!nick.ok) return fail('bad-nickname', nick.message);
    const code = normalizeRoomCode(roomCode);
    if (!code) return fail('room-not-found', MSG.roomNotFound);
    const now = this.clock();
    const room = this.liveRoom(this.roomsByCode.get(codeKey(gameId, code)), gameId, now);
    if (!room) return fail('room-not-found', MSG.roomNotFound);

    this.advance(room, now);
    const denied = this.joinDenied(room);
    if (denied) {
      this.schedule(room, now);
      this.flush();
      return denied;
    }

    let seatId: SeatId;
    let reconnectKey: string;
    try {
      do seatId = generateSeatId(this.randomBytes);
      while (room.seats.has(seatId));
      reconnectKey = generateReconnectKey(this.randomBytes);
      let next: unknown = adapter.join(room.state, { seatId, nickname: nick.nickname }, now);
      const present = adapter.presence(next, seatId, true, now);
      if (present != null) next = present;
      const stateJson = JSON.stringify(next);
      const seat: SeatRecord = { seatId, nickname: nick.nickname, keyHash: hashKey(reconnectKey), createdAt: now };
      const version = room.version + 1;
      this.store.addSeat(
        { gameId, roomId: room.roomId, seatId, nickname: seat.nickname, keyHash: seat.keyHash, createdAt: now },
        { gameId, roomId: room.roomId, prevVersion: room.version, version, stateJson, updatedAt: now },
      );
      room.seats.set(seatId, seat);
      this.applyCommitted(room, next, stateJson, version, now);
    } catch (err) {
      this.log.error('입장 처리 실패', gameId, room.roomId, err);
      this.restoreState(room);
      this.flush();
      return fail('internal', MSG.joinFailed);
    }
    this.publish(room, now);
    const session = this.attach(room, seatId, sink);
    this.schedule(room, now);
    const result = this.joinResult(room, seatId, reconnectKey, now);
    this.flush();
    return { ok: true, session, result };
  }

  /** 좌석 id + 재접속 키로 같은 좌석에 복귀한다. 이전 연결이 있으면 'replaced'를 보내고 끊는다. */
  resume(gameId: GameId, roomId: unknown, seatId: unknown, reconnectKey: unknown, sink: MessageSink): SessionResult {
    const adapter = this.adapterFor(gameId);
    if (!adapter) return fail('unknown-game', MSG.unknownGame);
    if (typeof roomId !== 'string' || typeof seatId !== 'string' || typeof reconnectKey !== 'string') {
      return fail('bad-request', MSG.badRequest);
    }
    const now = this.clock();
    const room = this.liveRoom(this.rooms.get(roomId), gameId, now);
    if (!room) return fail('room-not-found', MSG.roomNotFound);
    const seat = room.seats.get(seatId);
    if (!seat || !verifyKey(reconnectKey, seat.keyHash)) return fail('bad-key', MSG.badKey);

    this.advance(room, now);
    const previous = room.sessions.get(seatId);
    if (previous) {
      previous.active = false;
      room.sessions.delete(seatId);
      // 같은 출구(같은 연결)로 다시 복귀한 경우에는 자기 자신을 끊지 않는다.
      if (previous.sink !== sink) {
        this.enqueue(previous.sink, { t: 'replaced', message: MSG.replaced });
        this.outbox.push({ sink: previous.sink, close: true });
      }
    } else {
      const key = `${room.roomId}\n${seatId}`;
      const pending = this.pendingOffline.get(key);
      if (pending) {
        // 끊김이 아직 커밋되지 않았다 → 끊김·복귀 모두 커밋하지 않는다(상태상 계속 접속 중)
        this.scheduler.clearTimeout(pending.handle);
        this.pendingOffline.delete(key);
      } else {
        this.presenceChange(room, seatId, true, now);
      }
    }
    const session = this.attach(room, seatId, sink);
    this.schedule(room, now);
    const result = this.joinResult(room, seatId, reconnectKey, now);
    this.flush();
    return { ok: true, session, result };
  }

  /** 명령 처리. 발신자에게 보낸 영수증을 돌려준다(세션이 유효하지 않으면 null). */
  command(session: Session, envelope: unknown): CommandReceipt | null {
    if (!this.isActive(session)) {
      const sink = session instanceof SessionImpl ? session.sink : null;
      if (sink) {
        this.enqueue(sink, { t: 'error', code: 'no-session', message: MSG.noSession });
        this.flush();
      }
      return null;
    }
    const s = session as SessionImpl;
    const room = this.rooms.get(s.roomId)!;
    const now = this.clock();
    const receipt = this.processCommand(room, s, envelope, now);
    this.enqueue(s.sink, { t: 'receipt', receipt, serverNow: now });
    if (receipt.status === 'accepted' && !receipt.duplicate) this.publish(room, now);
    this.schedule(room, now);
    this.flush();
    return receipt;
  }

  /** 내보내기 데이터(어댑터 exportFor). 없거나 실패하면 null. */
  exportFor(session: Session): unknown {
    if (!this.isActive(session)) return null;
    const room = this.rooms.get(session.roomId)!;
    const now = this.clock();
    this.advance(room, now);
    this.schedule(room, now);
    let data: unknown = null;
    try {
      data = room.adapter.exportFor?.(room.state, session.seatId, now) ?? null;
    } catch (err) {
      this.log.error('exportFor 실패', room.gameId, room.roomId, err);
      data = null;
    }
    this.flush();
    return data;
  }

  /** 세션 종료(연결 끊김). 이미 밀려난 세션이면 아무 일도 하지 않는다. */
  disconnect(session: Session | null | undefined): void {
    if (!session || !(session instanceof SessionImpl)) return;
    const room = this.rooms.get(session.roomId);
    if (!room || room.deleted || room.sessions.get(session.seatId) !== session) {
      session.active = false;
      return;
    }
    session.active = false;
    room.sessions.delete(session.seatId);
    if (this.stopped) return;
    const now = this.clock();
    if (this.presenceGraceMs > 0) {
      const key = `${room.roomId}\n${session.seatId}`;
      const prev = this.pendingOffline.get(key);
      if (prev) this.scheduler.clearTimeout(prev.handle);
      const seatId = session.seatId;
      const handle = this.scheduler.setTimeout(() => {
        this.pendingOffline.delete(key);
        if (this.stopped || room.deleted || room.sessions.has(seatId)) return;
        const t = this.clock();
        this.advance(room, t);
        this.presenceChange(room, seatId, false, now);
        this.schedule(room, t);
        this.flush();
      }, this.presenceGraceMs);
      this.pendingOffline.set(key, { handle, at: now });
      return;
    }
    this.advance(room, now);
    this.presenceChange(room, session.seatId, false, now);
    this.schedule(room, now);
    this.flush();
  }

  /** 보관 기한(updated_at + retentionMs)이 지난 방을 삭제한다. 삭제한 방 수를 돌려준다. */
  sweep(now: number = this.clock()): number {
    let removed = 0;
    for (const room of [...this.rooms.values()]) {
      if (this.isExpired(room, now)) {
        this.removeRoom(room);
        removed++;
      }
    }
    this.flush();
    return removed;
  }

  /** 타이머를 모두 멈춘다(서버 종료 시). DB는 호출한 쪽이 닫는다. */
  shutdown(): void {
    this.stopped = true;
    for (const room of this.rooms.values()) this.clearTimer(room);
    for (const p of this.pendingOffline.values()) this.scheduler.clearTimeout(p.handle);
    this.pendingOffline.clear();
  }

  /** 테스트·운영 점검용(서버 내부 전용). */
  snapshot(gameId: GameId, roomId: RoomId): RoomSnapshot | null {
    const room = this.rooms.get(roomId);
    if (!room || room.gameId !== gameId) return null;
    return {
      gameId: room.gameId,
      roomId: room.roomId,
      roomCode: room.roomCode,
      version: room.version,
      seed: room.seed,
      state: room.state,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
      seats: [...room.seats.values()].map((s) => ({
        seatId: s.seatId,
        nickname: s.nickname,
        createdAt: s.createdAt,
        connected: room.sessions.has(s.seatId),
      })),
      timerAt: room.timer != null ? room.timerAt : null,
    };
  }

  /** 방 코드로 방 id 찾기(테스트·점검용) */
  findRoomIdByCode(gameId: GameId, roomCode: string): RoomId | null {
    const code = normalizeRoomCode(roomCode);
    if (!code) return null;
    return this.roomsByCode.get(codeKey(gameId, code))?.roomId ?? null;
  }

  /* ───────────────────────── 명령 처리 ───────────────────────── */

  private processCommand(room: RoomEntry, s: SessionImpl, envelope: unknown, now: number): CommandReceipt {
    const env = (typeof envelope === 'object' && envelope !== null ? envelope : null) as Partial<CommandEnvelope> | null;
    const rawId = env && typeof env.commandId === 'string' ? env.commandId.slice(0, 64) : '';
    if (!env) return this.unsaved(room, rawId, 'bad-envelope', MSG.badEnvelope);

    // 1) 세션 확인: 봉투의 방이 세션의 방과 다르면 거절
    if (env.gameId !== s.gameId || env.roomId !== s.roomId) {
      return this.unsaved(room, rawId, 'wrong-room', MSG.wrongRoom);
    }
    // 2) 봉투 검사 (저장하지 않음)
    const { commandId, expectedVersion, type } = env;
    if (
      typeof commandId !== 'string' ||
      !COMMAND_ID_RE.test(commandId) ||
      typeof expectedVersion !== 'number' ||
      !Number.isInteger(expectedVersion) ||
      typeof type !== 'string' ||
      type.length < 1 ||
      type.length > TYPE_MAX
    ) {
      return this.unsaved(room, rawId, 'bad-envelope', MSG.badEnvelope);
    }

    // 3) 중복 영수증 조회 — 버전 검사보다 먼저. 아무 것도 커밋·발행하지 않는다.
    const stored = this.lookupReceipt(room, s.seatId, commandId);
    if (stored) {
      const view = this.safeView(room, s.seatId, now);
      return {
        ...stored,
        duplicate: true,
        ...(view !== VIEW_FAILED ? { view } : {}),
        currentVersion: room.version,
      };
    }

    // 4) 시간 경과 반영(변화 시 커밋·발행)
    this.advance(room, now);

    // 5) 버전 검사
    if (expectedVersion !== room.version) {
      const base: CommandReceipt = {
        commandId,
        status: 'stale',
        code: 'stale-version',
        message: MSG.stale,
        version: room.version,
      };
      this.saveReceipt(room, s.seatId, base, now);
      const view = this.safeView(room, s.seatId, now);
      return { ...base, ...(view !== VIEW_FAILED ? { view } : {}), currentVersion: room.version };
    }

    // 6) 어댑터 명령 — 발신 좌석은 언제나 세션 값
    let outcome: ReturnType<AnyGameAdapter['command']> | undefined;
    try {
      outcome = room.adapter.command(room.state, s.seatId, type, env.payload, now);
    } catch (err) {
      this.log.error('adapter.command 예외', room.gameId, room.roomId, type, err);
      this.restoreState(room);
      return this.rejectAndSave(room, s.seatId, commandId, 'internal', MSG.internal, now);
    }
    if (!outcome || typeof outcome !== 'object' || typeof (outcome as { ok?: unknown }).ok !== 'boolean') {
      this.log.error('adapter.command 결과 형식 오류', room.gameId, room.roomId, type);
      this.restoreState(room);
      return this.rejectAndSave(room, s.seatId, commandId, 'internal', MSG.internal, now);
    }
    if (!outcome.ok) {
      const code = typeof outcome.code === 'string' && outcome.code ? outcome.code : 'rejected';
      const message = typeof outcome.message === 'string' ? outcome.message : '';
      return this.rejectAndSave(room, s.seatId, commandId, code, message, now);
    }

    // 7) 커밋: 상태 + 영수증 한 트랜잭션
    const version = room.version + 1;
    const receipt: CommandReceipt = { commandId, status: 'accepted', version };
    if (outcome.result !== undefined) receipt.result = outcome.result;
    try {
      const stateJson = JSON.stringify(outcome.state);
      if (stateJson === undefined) throw new Error('상태를 직렬화할 수 없습니다.');
      const receiptJson = JSON.stringify(receipt);
      this.store.commit(
        { gameId: room.gameId, roomId: room.roomId, prevVersion: room.version, version, stateJson, updatedAt: now },
        { gameId: room.gameId, roomId: room.roomId, seatId: s.seatId, commandId, receiptJson, createdAt: now },
      );
      this.applyCommitted(room, outcome.state, stateJson, version, now);
    } catch (err) {
      this.log.error('명령 커밋 실패', room.gameId, room.roomId, type, err);
      this.restoreState(room);
      return this.rejectAndSave(room, s.seatId, commandId, 'internal', MSG.internal, now);
    }
    return receipt;
  }

  /** 저장하지 않는 거절(wrong-room, bad-envelope) */
  private unsaved(room: RoomEntry, commandId: string, code: string, message: string): CommandReceipt {
    return { commandId, status: 'rejected', code, message, version: room.version };
  }

  private rejectAndSave(
    room: RoomEntry,
    seatId: SeatId,
    commandId: string,
    code: string,
    message: string,
    now: number,
  ): CommandReceipt {
    const receipt: CommandReceipt = { commandId, status: 'rejected', code, message, version: room.version };
    this.saveReceipt(room, seatId, receipt, now);
    return receipt;
  }

  private saveReceipt(room: RoomEntry, seatId: SeatId, receipt: CommandReceipt, now: number): void {
    try {
      this.store.saveReceipt({
        gameId: room.gameId,
        roomId: room.roomId,
        seatId,
        commandId: receipt.commandId,
        receiptJson: JSON.stringify(receipt),
        createdAt: now,
      });
      if (now > room.updatedAt) room.updatedAt = now;
    } catch (err) {
      this.log.error('영수증 저장 실패', room.gameId, room.roomId, receipt.commandId, err);
    }
  }

  private lookupReceipt(room: RoomEntry, seatId: SeatId, commandId: string): CommandReceipt | null {
    let json: string | null;
    try {
      json = this.store.getReceipt(room.gameId, room.roomId, seatId, commandId);
    } catch (err) {
      this.log.error('영수증 조회 실패', room.gameId, room.roomId, err);
      return null;
    }
    if (json == null) return null;
    try {
      return JSON.parse(json) as CommandReceipt;
    } catch {
      return { commandId, status: 'rejected', code: 'internal', message: MSG.internal, version: room.version };
    }
  }

  /* ───────────────────────── 상태 변경 공통 ───────────────────────── */

  /** adapter.tick(now) — 변화가 있으면 커밋(version+1)하고 접속한 모든 좌석에 발행 */
  private advance(room: RoomEntry, now: number): boolean {
    if (room.deleted || this.stopped) return false;
    let next: unknown;
    try {
      next = room.adapter.tick(room.state, now);
    } catch (err) {
      this.log.error('adapter.tick 예외', room.gameId, room.roomId, err);
      this.restoreState(room);
      return false;
    }
    if (next == null || next === room.state) return false;
    if (!this.commitState(room, next, now)) return false;
    this.publish(room, now);
    return true;
  }

  /** adapter.presence — 변화가 있으면 커밋하고 (아직 등록되지 않은 새 세션을 뺀) 접속 좌석에 발행 */
  private presenceChange(room: RoomEntry, seatId: SeatId, connected: boolean, now: number): void {
    let next: unknown;
    try {
      next = room.adapter.presence(room.state, seatId, connected, now);
    } catch (err) {
      this.log.error('adapter.presence 예외', room.gameId, room.roomId, err);
      this.restoreState(room);
      return;
    }
    if (next == null || next === room.state) return;
    if (this.commitState(room, next, now)) this.publish(room, now);
  }

  /** 영수증 없는 상태 커밋(tick, presence). 실패하면 메모리 상태를 되돌리고 false. */
  private commitState(room: RoomEntry, next: unknown, now: number): boolean {
    const version = room.version + 1;
    try {
      const stateJson = JSON.stringify(next);
      if (stateJson === undefined) throw new Error('상태를 직렬화할 수 없습니다.');
      this.store.commit({
        gameId: room.gameId,
        roomId: room.roomId,
        prevVersion: room.version,
        version,
        stateJson,
        updatedAt: now,
      });
      this.applyCommitted(room, next, stateJson, version, now);
      return true;
    } catch (err) {
      this.log.error('상태 커밋 실패', room.gameId, room.roomId, err);
      this.restoreState(room);
      return false;
    }
  }

  private applyCommitted(room: RoomEntry, state: unknown, stateJson: string, version: number, now: number): void {
    room.state = state;
    room.stateJson = stateJson;
    room.version = version;
    if (now > room.updatedAt) room.updatedAt = now;
  }

  /** 마지막 커밋 상태로 되돌린다(어댑터가 입력을 변경한 채 예외를 던진 경우 대비). */
  private restoreState(room: RoomEntry): void {
    try {
      room.state = JSON.parse(room.stateJson);
    } catch {
      /* stateJson은 언제나 우리가 만든 JSON이다 */
    }
  }

  /* ───────────────────────── 발행 ───────────────────────── */

  /**
   * 커밋 후 각 좌석에 "그 좌석의" 뷰를 발행한다. 그 좌석의 뷰가 직전에 보낸 것과 같으면(serverNow 제외) 보내지 않는다.
   * → 다른 좌석의 행동(예: 공방 중 배역의 수동 제출)이 배심원 소켓의 메시지 수·시각으로 새어 나가지 않는다.
   */
  private publish(room: RoomEntry, now: number): void {
    for (const [seatId, s] of room.sessions) {
      const view = this.safeView(room, seatId, now);
      if (view === VIEW_FAILED) {
        this.enqueue(s.sink, { t: 'error', code: 'internal', message: '화면 정보를 만들지 못했어요.' });
        continue;
      }
      const key = viewKey(view);
      if (s.lastViewKey === key) continue;
      s.lastViewKey = key;
      this.enqueue(s.sink, { t: 'state', version: room.version, view, serverNow: now });
    }
  }

  private safeView(room: RoomEntry, seatId: SeatId, now: number): unknown {
    try {
      return room.adapter.view(room.state, seatId, now);
    } catch (err) {
      this.log.error('adapter.view 예외', room.gameId, room.roomId, seatId, err);
      return VIEW_FAILED;
    }
  }

  private joinResult(room: RoomEntry, seatId: SeatId, reconnectKey: string, now: number): JoinResult {
    const view = this.safeView(room, seatId, now);
    const session = room.sessions.get(seatId);
    if (session && view !== VIEW_FAILED) session.lastViewKey = viewKey(view);
    return {
      gameId: room.gameId,
      roomId: room.roomId,
      roomCode: room.roomCode,
      seatId,
      reconnectKey,
      version: room.version,
      view: view === VIEW_FAILED ? null : view,
    };
  }

  private enqueue(sink: MessageSink, msg: ServerMessage): void {
    this.outbox.push({ sink, msg });
  }

  private flush(): void {
    if (this.flushing) return;
    this.flushing = true;
    try {
      for (let item = this.outbox.shift(); item; item = this.outbox.shift()) {
        try {
          if ('close' in item) item.sink.close?.();
          else item.sink.send(item.msg);
        } catch (err) {
          this.log.warn('세션 전송 실패', err);
        }
      }
    } finally {
      this.flushing = false;
    }
  }

  /* ───────────────────────── 타이머 ───────────────────────── */

  private schedule(room: RoomEntry, now: number = this.clock()): void {
    if (room.deleted || this.stopped) return;
    let wake: number | null;
    try {
      wake = room.adapter.nextWakeAt(room.state);
    } catch (err) {
      this.log.error('adapter.nextWakeAt 예외', room.gameId, room.roomId, err);
      wake = null;
    }
    if (wake == null || typeof wake !== 'number' || !Number.isFinite(wake)) {
      this.clearTimer(room);
      return;
    }
    if (wake > now) room.idleWakes = 0;
    if (room.timer != null && room.timerAt === wake && room.idleWakes === 0) return;
    this.clearTimer(room);
    let delay = Math.max(0, wake - now);
    if (delay === 0 && room.idleWakes > 0) delay = Math.min(IDLE_BACKOFF_MAX_MS, 10 * 2 ** room.idleWakes);
    delay = Math.min(delay, MAX_TIMEOUT_MS);
    room.timerAt = wake;
    room.timer = this.scheduler.setTimeout(() => this.onWake(room), delay);
  }

  private onWake(room: RoomEntry): void {
    room.timer = null;
    room.timerAt = null;
    if (room.deleted || this.stopped) return;
    const now = this.clock();
    const changed = this.advance(room, now);
    room.idleWakes = changed ? 0 : room.idleWakes + 1;
    if (room.idleWakes === 20) this.log.warn('tick이 변화 없이 계속 깨어납니다(nextWakeAt이 과거).', room.gameId, room.roomId);
    this.schedule(room, now);
    this.flush();
  }

  private clearTimer(room: RoomEntry): void {
    if (room.timer != null) {
      this.scheduler.clearTimeout(room.timer);
      room.timer = null;
      room.timerAt = null;
    }
  }

  /* ───────────────────────── 방 관리 ───────────────────────── */

  private adapterFor(gameId: unknown): AnyGameAdapter | undefined {
    return typeof gameId === 'string' ? this.adapters.get(gameId) : undefined;
  }

  private liveRoomCount(): number {
    let n = 0;
    for (const r of this.rooms.values()) if (!r.deleted) n++;
    return n;
  }

  private attach(room: RoomEntry, seatId: SeatId, sink: MessageSink): SessionImpl {
    const session = new SessionImpl(this.nextSessionId++, room.gameId, room.roomId, seatId, sink);
    room.sessions.set(seatId, session);
    return session;
  }

  private joinDenied(room: RoomEntry): SessionResult | null {
    if (room.seats.size >= room.adapter.maxSeats) return fail('room-full', MSG.roomFull);
    try {
      const res = room.adapter.canJoin(room.state);
      if (!res.ok) return fail(res.code, res.message);
    } catch (err) {
      this.log.error('adapter.canJoin 예외', room.gameId, room.roomId, err);
      return fail('internal', MSG.joinFailed);
    }
    return null;
  }

  /** 같은 gameId의 살아 있는 방만 돌려준다. 보관 기한이 지났으면 그 자리에서 정리한다. */
  private liveRoom(room: RoomEntry | undefined, gameId: GameId, now: number): RoomEntry | null {
    if (!room || room.deleted || room.gameId !== gameId) return null;
    if (this.isExpired(room, now)) {
      this.removeRoom(room);
      this.flush();
      return null;
    }
    return room;
  }

  private isExpired(room: RoomEntry, now: number): boolean {
    const retention = room.adapter.retentionMs;
    return Number.isFinite(retention) && room.updatedAt + retention < now;
  }

  private removeRoom(room: RoomEntry): void {
    try {
      this.store.deleteRoom(room.gameId, room.roomId);
    } catch (err) {
      this.log.error('방 삭제 실패', room.gameId, room.roomId, err);
      return;
    }
    room.deleted = true;
    this.clearTimer(room);
    this.rooms.delete(room.roomId);
    if (this.roomsByCode.get(codeKey(room.gameId, room.roomCode)) === room) {
      this.roomsByCode.delete(codeKey(room.gameId, room.roomCode));
    }
    for (const s of room.sessions.values()) {
      s.active = false;
      this.enqueue(s.sink, { t: 'error', code: 'room-expired', message: MSG.expired });
      this.outbox.push({ sink: s.sink, close: true });
    }
    room.sessions.clear();
  }

  private uniqueRoomId(): RoomId {
    for (let i = 0; i < 20; i++) {
      const id = generateRoomId(this.randomBytes);
      if (!this.rooms.has(id)) return id;
    }
    throw new Error('방 id를 만들지 못했습니다.');
  }

  private uniqueRoomCode(gameId: GameId): string {
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode(this.randomBytes);
      if (!this.roomsByCode.has(codeKey(gameId, code))) return code;
    }
    throw new Error('사용 가능한 방 코드가 없습니다.');
  }

  /** 서버 시작: 모든 방을 읽고, 모든 좌석을 끊김으로 반영하고, 타이머를 다시 건다. */
  private restore(): void {
    const now = this.clock();
    let loaded: ReturnType<RoomStore['loadAll']>;
    try {
      loaded = this.store.loadAll();
    } catch (err) {
      this.log.error('방 목록을 읽지 못했습니다.', err);
      throw err;
    }
    for (const { room: row, seats } of loaded) {
      const adapter = this.adapters.get(row.gameId);
      if (!adapter) {
        this.log.warn('등록되지 않은 게임의 방은 건너뜁니다.', row.gameId, row.roomId);
        continue;
      }
      if (Number.isFinite(adapter.retentionMs) && row.updatedAt + adapter.retentionMs < now) {
        try {
          this.store.deleteRoom(row.gameId, row.roomId);
        } catch (err) {
          this.log.error('만료된 방 삭제 실패', row.gameId, row.roomId, err);
        }
        continue;
      }
      let state: unknown;
      try {
        state = JSON.parse(row.stateJson);
      } catch (err) {
        this.log.error('방 상태 JSON이 손상되어 건너뜁니다.', row.gameId, row.roomId, err);
        continue;
      }
      const room: RoomEntry = {
        gameId: row.gameId,
        roomId: row.roomId,
        roomCode: row.roomCode,
        seed: row.seed,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        version: row.version,
        state,
        stateJson: row.stateJson,
        adapter,
        seats: new Map(
          seats.map((s) => [s.seatId, { seatId: s.seatId, nickname: s.nickname, keyHash: s.keyHash, createdAt: s.createdAt }]),
        ),
        sessions: new Map(),
        timer: null,
        timerAt: null,
        idleWakes: 0,
        deleted: false,
      };
      this.rooms.set(room.roomId, room);
      this.roomsByCode.set(codeKey(room.gameId, room.roomCode), room);

      // 재시작 직후에는 아무도 접속해 있지 않다 → 모든 좌석 끊김 반영(변화가 있으면 한 번만 커밋)
      let next: unknown = state;
      let changed = false;
      for (const seat of room.seats.values()) {
        try {
          const p = adapter.presence(next, seat.seatId, false, now);
          if (p != null && p !== next) {
            next = p;
            changed = true;
          }
        } catch (err) {
          this.log.error('복원 중 adapter.presence 예외', room.gameId, room.roomId, err);
        }
      }
      if (changed) this.commitState(room, next, now);
      this.schedule(room, now);
    }
    if (this.rooms.size > 0) this.log.info?.(`방 ${this.rooms.size}개를 복원했습니다.`);
  }
}

function fail(code: JoinErrorCode, message: string): SessionResult {
  return { ok: false, code, message };
}

function codeKey(gameId: GameId, code: string): string {
  return `${gameId}\n${code}`;
}
