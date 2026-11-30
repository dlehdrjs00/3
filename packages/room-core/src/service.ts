/**
 * RoomService — 방 생성·입장·복귀·명령 중복 방지. [담당: 방 서버 작업자]
 * 공개 API 시그니처는 팀장 고정. 구현만 채운다.
 *
 * 명령 처리 순서 (protocol.ts 계약)
 *  ① 세션 확인(봉투의 gameId/roomId 가 세션과 다르면 wrong_room)
 *  ② 같은 (gameId, roomId, seatId, commandId) 영수증이 있으면 그대로 반환 — 버전 검사보다 먼저
 *  ③ expectedVersion ≠ 현재 버전 → 'stale' 영수증 저장 + 그 좌석 최신 뷰
 *  ④ 어댑터 적용 (예외는 거부 영수증 code 'internal')
 *  ⑤ 승인 → store.commit(CAS) 로 상태+버전+영수증 원자 저장 / 거부 → 'rejected' 영수증만 저장
 *  ⑥ 발신 좌석의 뷰를 돌려준다 (다른 좌석 발행은 전송 계층이 viewFor 로)
 *
 * 입장·생성 멱등 (RR-13, 팀장 결정)
 *  - join/createRoom 은 선택 인자 claimNonce(클라이언트 비밀 난수, 소문자 hex 32~128자)를 받는다. 해시만 저장한다.
 *  - 이미 점유된 좌석에 같은 nonce 로 join → 새 재접속 키를 발급(keyHash 교체, 이전 키 무효)해 같은 JoinResult 모양으로.
 *    nonce 가 없거나 다르거나 유효 시간(CLAIM_NONCE_TTL_MS, 처음 점유 시각부터)이 지났으면 지금처럼 seat_taken.
 *  - 같은 게임에서 같은 nonce 로 createRoom → 새 방을 만들지 않고 처음 방을 돌려준다(claimAll 이면 모든 좌석 새 키).
 *    같은 nonce 로 다른 요청(옵션이 다름)이거나 유효 시간이 지났으면 bad_request.
 *  - 방 코드는 좌석 소유권이 아니다: nonce 는 처음 보낸 클라이언트만 알고, 어떤 응답에도 되돌려 주지 않는다.
 */
import type { GameAdapter } from './adapter.ts';
import {
  CLAIM_NONCE_TTL_MS,
  defaultRandomBytes,
  generateRoomCode,
  hashClaimNonce,
  hashesEqual,
  hashReconnectKey,
  isClaimNonce,
  newReconnectKey,
  normalizeRoomCode,
  reconnectKeyMatches,
  seedFromBytes,
  uuidFromBytes,
  type RandomBytesFn,
} from './codes.ts';
import { RoomError, type CommandEnvelope, type JoinResult, type Presence, type Receipt } from './protocol.ts';
import type { RoomRecord, RoomStore } from './store.ts';

export interface RoomServiceOptions {
  /** 테스트용 결정론 주입 */
  now?: () => number;
  randomBytes?: (n: number) => Uint8Array;
  /** (추가) 어댑터 예외 등 내부 오류 기록. 기본은 아무것도 하지 않는다 */
  onInternalError?: (error: unknown, context: { where: string; gameId: string; roomId?: string }) => void;
  /** (추가) claimNonce 로 다시 받을 수 있는 시간(ms). 기본 CLAIM_NONCE_TTL_MS(10분) */
  claimNonceTtlMs?: number;
}

export interface SessionRef {
  gameId: string;
  roomId: string;
  seatId: string;
}

export interface CommandOutcome<V = unknown> {
  receipt: Receipt;
  /** 발신 좌석의 최신 뷰 */
  view: V;
  version: number;
  /** 새로 커밋되었는가 (true 면 다른 좌석에도 뷰 발행) */
  committed: boolean;
}

/** 명령 ID·종류 길이 제한 */
const MAX_COMMAND_ID = 200;
const MAX_TYPE = 100;
/** 방 코드 충돌 시 다시 뽑는 횟수 */
const MAX_CODE_ATTEMPTS = 64;

const SEP = '\u0000';

const SEAT_TAKEN_MESSAGE = '그 좌석은 이미 누군가 앉아 있다. 방 코드만으로는 좌석을 가져올 수 없다.';

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function joinResult(room: RoomRecord, seatId: string, reconnectKey: string, view: unknown): JoinResult {
  return {
    gameId: room.gameId,
    roomId: room.roomId,
    roomCode: room.roomCode,
    seatId,
    reconnectKey,
    version: room.version,
    view,
  };
}

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * 어댑터가 돌려준 값을 JSON 으로 한 번 옮긴다. 영수증은 저장소(SQLite: JSON)와 전송(WS: JSON) 모두 JSON 이라
 * 처음 보낸 영수증과 재전송 때 저장본에서 꺼낸 영수증이 같아야 하고, 옮길 수 없는 값(BigInt·순환)은
 * 커밋 **전에** 걸러야 한다 — 안 그러면 상태만 커밋되고 영수증이 전송·저장되지 못한다.
 */
function jsonCopy<T>(v: T): T {
  const text = JSON.stringify(v);
  if (typeof text !== 'string') throw new Error('JSON 으로 옮길 수 없는 값이다.');
  return JSON.parse(text) as T;
}

export class RoomService {
  private readonly store: RoomStore;
  private readonly adapters = new Map<string, GameAdapter>();
  private readonly now: () => number;
  private readonly rand: RandomBytesFn;
  private readonly onInternalError: NonNullable<RoomServiceOptions['onInternalError']>;
  private readonly claimNonceTtlMs: number;
  /** (gameId, roomId) → 좌석별 연결 수. 같은 좌석에 소켓이 여럿이면 하나라도 남으면 connected */
  private readonly connections = new Map<string, Map<string, number>>();

  constructor(store: RoomStore, adapters: GameAdapter[], options: RoomServiceOptions = {}) {
    this.store = store;
    for (const a of adapters) {
      if (!a || typeof a.gameId !== 'string' || a.gameId.length === 0) {
        throw new Error('어댑터에 gameId 가 없다.');
      }
      if (this.adapters.has(a.gameId)) throw new Error(`같은 gameId 의 어댑터가 둘이다: ${a.gameId}`);
      if (!Array.isArray(a.seats) || a.seats.length === 0) throw new Error(`좌석이 없는 어댑터: ${a.gameId}`);
      if (new Set(a.seats).size !== a.seats.length) throw new Error(`좌석 ID 가 겹친다: ${a.gameId}`);
      this.adapters.set(a.gameId, a);
    }
    this.now = options.now ?? (() => Date.now());
    this.rand = options.randomBytes ?? defaultRandomBytes;
    this.onInternalError = options.onInternalError ?? (() => {});
    const ttl = options.claimNonceTtlMs;
    this.claimNonceTtlMs = typeof ttl === 'number' && Number.isFinite(ttl) && ttl >= 0 ? ttl : CLAIM_NONCE_TTL_MS;
  }

  /** 등록된 게임 ID 목록 */
  get gameIds(): string[] {
    return [...this.adapters.keys()];
  }

  // ── 방 생성 ────────────────────────────────────────────────

  /**
   * 방 생성. claimNonce 를 주면 멱등: 같은 게임에서 같은 nonce 의 방이 이미 있으면(유효 시간 안, 같은 요청)
   * 새로 만들지 않고 그 방을 돌려준다 — claimAll 이면 그 nonce 로 점유한 좌석마다 새 키를 발급한다.
   */
  createRoom(
    gameId: string,
    options: Record<string, unknown> = {},
    claimNonce?: string,
  ): { roomId: string; roomCode: string; claimed?: JoinResult[] } {
    const adapter = this.adapter(gameId);
    const nonceHash = this.claimNonceHash(claimNonce);
    if (options === undefined || options === null) options = {};
    if (!isPlainObject(options)) throw new RoomError('bad_request', '방 옵션은 객체여야 한다.');
    const claimAllRaw = options.claimAll;
    if (claimAllRaw !== undefined && claimAllRaw !== null && typeof claimAllRaw !== 'boolean') {
      throw new RoomError('bad_request', "옵션 'claimAll' 은 참/거짓이어야 한다.");
    }
    const claimAll = claimAllRaw === true;

    let normalized: Record<string, unknown>;
    try {
      normalized = adapter.normalizeOptions ? adapter.normalizeOptions({ ...options }) : { ...options };
    } catch (e) {
      throw new RoomError('bad_request', `방 옵션이 잘못되었다: ${errMessage(e)}`);
    }
    if (!isPlainObject(normalized)) normalized = {};

    // 같은 nonce 로 이미 만든 방 — 응답이 유실돼 다시 온 요청이다
    if (nonceHash !== null) {
      const prior = this.store.getRoomByClaimNonce(gameId, nonceHash);
      if (prior) return this.replayCreate(adapter, prior, normalized, claimAll, nonceHash);
    }

    const seed = seedFromBytes(this.rand);
    let stateJson: string;
    try {
      const state = adapter.createState({ seed, options: normalized });
      stateJson = JSON.stringify(state);
      if (typeof stateJson !== 'string') throw new Error('초기 상태를 직렬화할 수 없다.');
    } catch (e) {
      this.onInternalError(e, { where: 'createState', gameId });
      throw new RoomError('internal', '방 초기 상태를 만들지 못했다.');
    }

    const now = this.now();
    const expiresAt = typeof adapter.retentionMs === 'number' && adapter.retentionMs > 0 ? now + adapter.retentionMs : null;

    let record: RoomRecord | null = null;
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS && !record; attempt++) {
      const roomCode = generateRoomCode(this.rand);
      if (this.store.getRoomByCode(gameId, roomCode)) continue;
      const candidate: RoomRecord = {
        gameId,
        roomId: uuidFromBytes(this.rand),
        roomCode,
        seed,
        options: normalized,
        stateJson,
        version: 0,
        createdAt: now,
        updatedAt: now,
        expiresAt,
        claimNonceHash: nonceHash,
      };
      try {
        this.store.insertRoom(candidate);
        record = candidate;
      } catch (e) {
        // 다른 프로세스가 같은 nonce 로 먼저 만들었다 — 그 방을 돌려준다
        if (nonceHash !== null) {
          const raced = this.store.getRoomByClaimNonce(gameId, nonceHash);
          if (raced) return this.replayCreate(adapter, raced, normalized, claimAll, nonceHash);
        }
        // 다른 프로세스가 같은 코드를 먼저 썼을 수 있다 — 코드가 잡혔으면 다시 뽑고, 아니면 진짜 오류
        if (this.store.getRoomByCode(gameId, roomCode)) continue;
        this.onInternalError(e, { where: 'insertRoom', gameId });
        throw new RoomError('internal', '방을 저장하지 못했다.');
      }
    }
    if (!record) throw new RoomError('internal', '빈 방 코드를 찾지 못했다. 잠시 뒤 다시 시도하라.');

    const out: { roomId: string; roomCode: string; claimed?: JoinResult[] } = {
      roomId: record.roomId,
      roomCode: record.roomCode,
    };
    if (claimAll) {
      out.claimed = adapter.seats.map((seatId) => this.claim(adapter, record!, seatId, nonceHash));
    }
    return out;
  }

  // ── 입장·복귀 ──────────────────────────────────────────────

  /**
   * 방 코드로 빈 좌석에 앉는다. claimNonce 를 주면 멱등: 그 좌석을 같은 nonce 로 점유했었다면(유효 시간 안)
   * 새 재접속 키를 발급해 같은 모양으로 돌려준다. nonce 가 없거나 다르면 seat_taken.
   */
  join(gameId: string, roomCode: string, seatId: string, claimNonce?: string): JoinResult {
    const adapter = this.adapter(gameId);
    // 형식 검사가 먼저 — 형식 오류는 방이 있는지 알려 주지 않는다
    const nonceHash = this.claimNonceHash(claimNonce);
    const code = normalizeRoomCode(roomCode);
    const room = code ? this.store.getRoomByCode(gameId, code) : null;
    if (!room) throw new RoomError('room_not_found', '그런 방 코드가 없다.');
    this.assertAlive(room);
    this.assertSeat(adapter, seatId);
    return this.claim(adapter, room, seatId, nonceHash);
  }

  resume(gameId: string, roomId: string, seatId: string, reconnectKey: string): JoinResult {
    const adapter = this.adapter(gameId);
    const room = typeof roomId === 'string' ? this.store.getRoom(gameId, roomId) : null;
    if (!room) throw new RoomError('room_not_found', '그런 방이 없다.');
    this.assertAlive(room);
    this.assertSeat(adapter, seatId);
    const seat = this.store.getSeat(gameId, room.roomId, seatId);
    // 좌석이 비어 있어도 같은 오류 — 키 없이 좌석 점유 여부를 캐낼 수 없게
    if (!seat || !reconnectKeyMatches(reconnectKey, seat.keyHash)) {
      throw new RoomError('bad_reconnect_key', '재접속 키가 맞지 않는다.');
    }
    const view = this.project(adapter, room, seatId);
    return {
      gameId,
      roomId: room.roomId,
      roomCode: room.roomCode,
      seatId,
      reconnectKey,
      version: room.version,
      view,
    };
  }

  // ── 명령 ──────────────────────────────────────────────────

  handleCommand(session: SessionRef, envelope: CommandEnvelope): CommandOutcome {
    if (!session || typeof session.gameId !== 'string' || typeof session.roomId !== 'string') {
      throw new RoomError('not_joined', '좌석에 앉지 않았다.');
    }
    const env = this.checkEnvelope(envelope);
    // ① 세션 확인
    if (env.gameId !== session.gameId || env.roomId !== session.roomId) {
      throw new RoomError('wrong_room', '이 연결이 앉은 방과 다른 방의 명령이다.');
    }
    const adapter = this.adapter(session.gameId);
    this.assertSeat(adapter, session.seatId);
    const { gameId, roomId, seatId } = session;
    let room = this.store.getRoom(gameId, roomId);
    if (!room) throw new RoomError('room_not_found', '그런 방이 없다.');

    // ② 같은 명령의 영수증 — 버전 검사보다 먼저
    const prior = this.store.getReceipt(gameId, roomId, seatId, env.commandId);
    if (prior) return this.duplicateOutcome(adapter, room, seatId, prior);

    this.assertAlive(room);

    // ③ 버전 낡음
    if (env.expectedVersion !== room.version) return this.staleOutcome(adapter, room, seatId, env);

    // ④ 어댑터 적용 (상태는 저장본에서 새로 풀어 어댑터가 실수로 바꿔도 저장본은 안전)
    let result: ReturnType<GameAdapter['apply']>;
    let nextJson: string | null = null;
    let events: unknown[] | undefined;
    try {
      const state = JSON.parse(room.stateJson) as unknown;
      result = adapter.apply(state, seatId, { type: env.type, payload: env.payload });
      if (!result || typeof result !== 'object' || typeof result.ok !== 'boolean') {
        throw new Error('어댑터가 올바른 결과를 돌려주지 않았다.');
      }
      if (result.ok) {
        nextJson = JSON.stringify(result.state);
        if (typeof nextJson !== 'string') throw new Error('다음 상태를 직렬화할 수 없다.');
        // 사건도 커밋 전에 JSON 으로 옮긴다 (못 옮기면 커밋하지 않고 internal 거부)
        if (Array.isArray(result.events) && result.events.length > 0) events = jsonCopy(result.events);
      }
    } catch (e) {
      this.onInternalError(e, { where: 'apply', gameId, roomId });
      const receipt: Receipt = {
        commandId: env.commandId,
        seatId,
        type: env.type,
        status: 'rejected',
        version: room.version,
        error: { code: 'internal', message: '명령을 처리하는 중에 서버 오류가 났다. 상태는 바뀌지 않았다.' },
      };
      return this.storeRejection(adapter, room, seatId, receipt);
    }

    if (!result.ok) {
      const error: NonNullable<Receipt['error']> = {
        code: String(result.code || 'rejected'),
        message: String(result.message ?? ''),
      };
      if (result.details !== undefined) {
        try {
          error.details = jsonCopy(result.details);
        } catch (e) {
          // 상세는 덤이다 — 옮길 수 없으면 빼고 거부 코드·문장만 남긴다
          this.onInternalError(e, { where: 'apply.details', gameId, roomId });
        }
      }
      const receipt: Receipt = {
        commandId: env.commandId,
        seatId,
        type: env.type,
        status: 'rejected',
        version: room.version,
        error,
      };
      return this.storeRejection(adapter, room, seatId, receipt);
    }

    // ⑤ 원자 커밋 (CAS)
    const nextVersion = room.version + 1;
    const receipt: Receipt = {
      commandId: env.commandId,
      seatId,
      type: env.type,
      status: 'committed',
      version: nextVersion,
    };
    if (events && events.length > 0) receipt.events = events;
    const ok = this.store.commit({
      gameId,
      roomId,
      expectedVersion: room.version,
      nextVersion,
      stateJson: nextJson!,
      receipt,
      now: this.now(),
    });
    if (!ok) {
      // 그사이 다른 쓰기가 끼어들었다 — 같은 명령이 이미 처리됐는지 먼저 보고, 아니면 낡음으로 처리
      room = this.store.getRoom(gameId, roomId);
      if (!room) throw new RoomError('room_not_found', '그런 방이 없다.');
      const again = this.store.getReceipt(gameId, roomId, seatId, env.commandId);
      if (again) return this.duplicateOutcome(adapter, room, seatId, again);
      return this.staleOutcome(adapter, room, seatId, env);
    }

    // ⑥ 발신 좌석 뷰 (저장본과 같은 JSON 에서 투영)
    const committedRoom: RoomRecord = { ...room, stateJson: nextJson!, version: nextVersion };
    return { receipt, view: this.project(adapter, committedRoom, seatId), version: nextVersion, committed: true };
  }

  viewFor(session: SessionRef): { version: number; view: unknown } {
    const adapter = this.adapter(session.gameId);
    this.assertSeat(adapter, session.seatId);
    const room = this.store.getRoom(session.gameId, session.roomId);
    if (!room) throw new RoomError('room_not_found', '그런 방이 없다.');
    return { version: room.version, view: this.project(adapter, room, session.seatId) };
  }

  // ── 접속 상태 ──────────────────────────────────────────────

  /**
   * 연결 상태는 서버(전송 계층)가 알려준다.
   * 소켓 하나가 좌석에 붙을 때 true, 떨어질 때 false 를 **짝지어** 부른다 (좌석별 연결 수를 센다).
   */
  setConnected(session: SessionRef, connected: boolean): void {
    const rk = session.gameId + SEP + session.roomId;
    let seats = this.connections.get(rk);
    if (!seats) {
      if (!connected) return;
      seats = new Map();
      this.connections.set(rk, seats);
    }
    const n = (seats.get(session.seatId) ?? 0) + (connected ? 1 : -1);
    if (n > 0) seats.set(session.seatId, n);
    else seats.delete(session.seatId);
    if (seats.size === 0) this.connections.delete(rk);
  }

  presence(gameId: string, roomId: string): Presence {
    const adapter = this.adapter(gameId);
    const room = this.store.getRoom(gameId, roomId);
    if (!room) throw new RoomError('room_not_found', '그런 방이 없다.');
    return this.presenceOf(adapter, room);
  }

  // ── 내부 ──────────────────────────────────────────────────

  private adapter(gameId: string): GameAdapter {
    const a = typeof gameId === 'string' ? this.adapters.get(gameId) : undefined;
    if (!a) throw new RoomError('unknown_game', `등록되지 않은 게임이다: ${String(gameId)}`);
    return a;
  }

  private assertSeat(adapter: GameAdapter, seatId: string) {
    if (typeof seatId !== 'string' || !adapter.seats.includes(seatId)) {
      throw new RoomError('seat_unknown', `이 게임에 없는 좌석이다: ${String(seatId)}`);
    }
  }

  private assertAlive(room: RoomRecord) {
    if (room.expiresAt !== null && this.now() >= room.expiresAt) {
      throw new RoomError('room_expired', '보관 기한이 지난 방이다.');
    }
  }

  private checkEnvelope(envelope: CommandEnvelope): CommandEnvelope {
    if (!envelope || typeof envelope !== 'object') throw new RoomError('bad_request', '명령 봉투가 없다.');
    const { gameId, roomId, commandId, expectedVersion, type } = envelope;
    if (typeof gameId !== 'string' || typeof roomId !== 'string') {
      throw new RoomError('bad_request', '명령 봉투에 gameId/roomId 가 없다.');
    }
    if (typeof commandId !== 'string' || commandId.length === 0 || commandId.length > MAX_COMMAND_ID) {
      throw new RoomError('bad_request', `commandId 는 1~${MAX_COMMAND_ID}자 문자열이어야 한다.`);
    }
    if (typeof expectedVersion !== 'number' || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
      throw new RoomError('bad_request', 'expectedVersion 은 0 이상의 정수여야 한다.');
    }
    if (typeof type !== 'string' || type.length === 0 || type.length > MAX_TYPE) {
      throw new RoomError('bad_request', `명령 종류(type)는 1~${MAX_TYPE}자 문자열이어야 한다.`);
    }
    return envelope;
  }

  /** claimNonce 검사·해시. 없으면 null, 형식이 틀리면 bad_request */
  private claimNonceHash(claimNonce: unknown): string | null {
    if (claimNonce === undefined || claimNonce === null) return null;
    if (!isClaimNonce(claimNonce)) {
      throw new RoomError('bad_request', 'claimNonce 는 소문자 16진수 32~128자여야 한다.');
    }
    return hashClaimNonce(claimNonce);
  }

  /** 저장된 nonce 해시가 제시된 것과 같고 유효 시간 안인가 (상수 시간 비교) */
  private nonceValid(stored: string | null | undefined, given: string | null, since: number): boolean {
    if (given === null || typeof stored !== 'string') return false;
    const same = hashesEqual(given, stored);
    return same && this.now() < since + this.claimNonceTtlMs;
  }

  /** 같은 nonce 로 다시 온 create: 처음 방을 돌려준다 (claimAll 이면 그 좌석들 새 키) */
  private replayCreate(
    adapter: GameAdapter,
    room: RoomRecord,
    normalized: Record<string, unknown>,
    claimAll: boolean,
    nonceHash: string,
  ): { roomId: string; roomCode: string; claimed?: JoinResult[] } {
    if (!this.nonceValid(room.claimNonceHash, nonceHash, room.createdAt)) {
      throw new RoomError('bad_request', '이미 쓴 claimNonce 다(유효 시간이 지났다). 새 값으로 다시 요청하라.');
    }
    // 같은 nonce 는 같은 요청에만 — 옵션이 다르면 처음 결과를 돌려주지 않는다
    if (JSON.stringify(normalized) !== JSON.stringify(room.options ?? {})) {
      throw new RoomError('bad_request', '같은 claimNonce 로 다른 방 생성 요청을 보냈다. 새 값으로 다시 요청하라.');
    }
    this.assertAlive(room);
    const out: { roomId: string; roomCode: string; claimed?: JoinResult[] } = { roomId: room.roomId, roomCode: room.roomCode };
    // 일부 좌석만 점유된 채 실패했던 claimAll 도 여기서 마저 점유한다 (남이 앉은 좌석이면 seat_taken)
    if (claimAll) out.claimed = adapter.seats.map((seatId) => this.claim(adapter, room, seatId, nonceHash));
    return out;
  }

  /**
   * 좌석 점유 + 재접속 키 발급 (해시만 저장).
   * 이미 점유된 좌석이면: 같은 claimNonce(유효 시간 안)일 때만 새 키를 발급하고, 아니면 seat_taken.
   */
  private claim(adapter: GameAdapter, room: RoomRecord, seatId: string, nonceHash: string | null = null): JoinResult {
    const existing = this.store.getSeat(room.gameId, room.roomId, seatId);
    if (existing) return this.reclaim(adapter, room, seatId, existing.claimNonceHash, existing.claimedAt, nonceHash);
    // 뷰를 먼저 만든다 — 투영이 실패해도 좌석이 키 없이 잠기지 않게 (점유된 것으로 보고 투영)
    const view = this.project(adapter, room, seatId, seatId);
    const reconnectKey = newReconnectKey(this.rand);
    const ok = this.store.claimSeat({
      gameId: room.gameId,
      roomId: room.roomId,
      seatId,
      keyHash: hashReconnectKey(reconnectKey),
      claimedAt: this.now(),
      claimNonceHash: nonceHash,
    });
    if (!ok) {
      // 다른 프로세스가 먼저 앉았다 — 같은 nonce 의 재시도였다면 그쪽 점유를 이어받는다
      const raced = this.store.getSeat(room.gameId, room.roomId, seatId);
      if (raced) return this.reclaim(adapter, room, seatId, raced.claimNonceHash, raced.claimedAt, nonceHash);
      throw new RoomError('seat_taken', SEAT_TAKEN_MESSAGE);
    }
    return joinResult(room, seatId, reconnectKey, view);
  }

  /** 이미 점유된 좌석을 같은 nonce 로 되찾는다 — 새 키 발급(이전 키 무효). nonce 가 안 맞으면 seat_taken */
  private reclaim(
    adapter: GameAdapter,
    room: RoomRecord,
    seatId: string,
    storedNonceHash: string | null | undefined,
    claimedAt: number,
    nonceHash: string | null,
  ): JoinResult {
    // nonce 가 없을 때·틀렸을 때·만료됐을 때 모두 같은 오류·같은 문장 — 좌석에 nonce 가 있는지 캐낼 수 없게
    if (!this.nonceValid(storedNonceHash, nonceHash, claimedAt)) throw new RoomError('seat_taken', SEAT_TAKEN_MESSAGE);
    // 뷰를 먼저 만든다 — 투영이 실패하면 키를 바꾸지 않는다(이전 키가 살아 있어 다시 시도할 수 있다)
    const view = this.project(adapter, room, seatId);
    const reconnectKey = newReconnectKey(this.rand);
    const ok = this.store.rekeySeat({
      gameId: room.gameId,
      roomId: room.roomId,
      seatId,
      claimNonceHash: storedNonceHash!,
      keyHash: hashReconnectKey(reconnectKey),
    });
    if (!ok) throw new RoomError('seat_taken', SEAT_TAKEN_MESSAGE);
    return joinResult(room, seatId, reconnectKey, view);
  }

  /** assumeClaimed: 아직 저장 전이지만 점유된 것으로 칠 좌석 */
  private presenceOf(adapter: GameAdapter, room: RoomRecord, assumeClaimed?: string): Presence {
    const claimed = new Set(this.store.listSeats(room.gameId, room.roomId).map((s) => s.seatId));
    if (assumeClaimed !== undefined) claimed.add(assumeClaimed);
    const conns = this.connections.get(room.gameId + SEP + room.roomId);
    const out: Presence = {};
    for (const seatId of adapter.seats) {
      out[seatId] = { claimed: claimed.has(seatId), connected: (conns?.get(seatId) ?? 0) > 0 };
    }
    return out;
  }

  /** 좌석별 투영 — 저장된 JSON 에서 새로 풀어 넘긴다 */
  private project(adapter: GameAdapter, room: RoomRecord, seatId: string, assumeClaimed?: string): unknown {
    try {
      const state = JSON.parse(room.stateJson) as unknown;
      const view = adapter.view(state, seatId, {
        roomId: room.roomId,
        roomCode: room.roomCode,
        version: room.version,
        seatId,
        presence: this.presenceOf(adapter, room, assumeClaimed),
      });
      // 전송은 JSON 이다 — 옮길 수 없는 뷰(BigInt·순환)는 여기서 잡는다.
      // 입장 때는 좌석 점유 **전에** 걸러야 키를 못 받은 채 좌석이 잠기지 않는다.
      if (typeof JSON.stringify(view) !== 'string') throw new Error('뷰를 JSON 으로 옮길 수 없다.');
      return view;
    } catch (e) {
      this.onInternalError(e, { where: 'view', gameId: room.gameId, roomId: room.roomId });
      throw new RoomError('internal', '화면 정보를 만들지 못했다.');
    }
  }

  private duplicateOutcome(adapter: GameAdapter, room: RoomRecord, seatId: string, prior: Receipt): CommandOutcome {
    return {
      receipt: { ...prior, duplicate: true },
      view: this.project(adapter, room, seatId),
      version: room.version,
      committed: false,
    };
  }

  private staleOutcome(adapter: GameAdapter, room: RoomRecord, seatId: string, env: CommandEnvelope): CommandOutcome {
    const receipt: Receipt = {
      commandId: env.commandId,
      seatId,
      type: env.type,
      status: 'stale',
      version: room.version,
      error: {
        code: 'stale',
        message: `그사이 상태가 바뀌었다(현재 버전 ${room.version}). 최신 화면을 보고 다시 시도하라.`,
        details: { expectedVersion: env.expectedVersion, currentVersion: room.version },
      },
    };
    this.store.putReceipt(room.gameId, room.roomId, receipt);
    const stored = this.store.getReceipt(room.gameId, room.roomId, seatId, env.commandId);
    if (stored && stored.status !== 'stale') return this.duplicateOutcome(adapter, room, seatId, stored);
    return { receipt, view: this.project(adapter, room, seatId), version: room.version, committed: false };
  }

  private storeRejection(adapter: GameAdapter, room: RoomRecord, seatId: string, receipt: Receipt): CommandOutcome {
    this.store.putReceipt(room.gameId, room.roomId, receipt);
    return { receipt, view: this.project(adapter, room, seatId), version: room.version, committed: false };
  }
}
