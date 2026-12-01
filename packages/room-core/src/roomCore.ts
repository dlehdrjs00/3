/**
 * room-core 구현: 게임과 무관한 방 생성·입장·복귀·명령 중복 방지·버전 검사·뷰 발행 알림.
 *
 * 명령 처리 순서(계약 핵심 규칙 2 그대로):
 *   (봉투 검증) → BEGIN IMMEDIATE → 중복 확인(같은 commandId인데 type이 다르면 COMMAND_ID_REUSED) → 방 존재 확인
 *   → 좌석당 저장 명령 상한(MAX_COMMANDS_PER_SEAT, 넘으면 TOO_MANY_COMMANDS. 단 방을 닫는 커밋(closesRoom)만은
 *   상한에 닿아도 처리·저장한다 — N4, 계약 핵심 규칙 2의 상한 예외) → (새 버전이 필요한 명령) 닫힌 방 판정
 *   (adapter.isClosed → ROOM_CLOSED) → (필요 시) 버전 검사 → 어댑터 처리(SAVEPOINT) → 버전+1
 *   → (closesRoom이면 그 방의 저장된 결과 축소) → 결과 저장 → COMMIT → (닫았으면 WAL 체크포인트) → 좌석별 뷰 발행(알림)
 *
 * 핵심 규칙 7: 방이 닫히면(commit의 closesRoom, tick의 closed) 같은 트랜잭션에서 그 방의 저장된 결과를 줄이고,
 * 방을 닫거나 지운 트랜잭션을 커밋한 뒤에는 트랜잭션 밖에서 PRAGMA wal_checkpoint(TRUNCATE)를 실행한다.
 *
 * node:sqlite는 동기식이라 단일 프로세스 안에서 트랜잭션이 자연히 직렬화된다. 이 순서가 "서버 커밋 순서"다.
 *
 * 좌석 복구 계약 v2(contracts.ts R1~R5, 7단계):
 * - create·join에 requestKey가 있으면 한 트랜잭션(BEGIN IMMEDIATE) 안에서 req_hash로 기록을 찾고 분기한다:
 *   'done' + 같은 지문 → 그 방·좌석으로 복구(재실행 없음, recovered: true, 닫힌 방이면 닫힌 방 뷰) / 다른 지문 → REQUEST_KEY_REUSED,
 *   'abandoned'·'purged' → REQUEST_EXPIRED, 기록 없음 → 원래 처리 + 같은 트랜잭션에서 'done' 기록(거절·오류는 기록 없음).
 *   좌석 key_hash = hashKey(requestKey), JoinResult.reconnectKey = requestKey.
 * - recover는 실행하지 않고 결과만 되찾는다. 기록이 없고 abandon이면 같은 트랜잭션에서 'abandoned' 묘비를 남긴다.
 * - tick이 방을 지우는 트랜잭션에서 그 방의 'done' 기록을 'purged' 묘비로 바꾸고(room_id·seat_id·fp 지움),
 *   보관 기한(REQUEST_TOMBSTONE_MS)이 지난 묘비는 tick이 지운다(지운 뒤 WAL 체크포인트, 핵심 규칙 7과 같게).
 */
import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  MAX_COMMANDS_PER_SEAT,
  REQUEST_TOMBSTONE_MS,
  RoomError,
  type AdapterResult,
  type Clock,
  type CommandEnvelope,
  type CommandOutcome,
  type CommandResponse,
  type GameAdapter,
  type JoinResult,
  type Requester,
  type RoomCoreApi,
  type RoomMeta,
  type SeatId,
  type Tx,
} from './contracts.ts';
import { DEFAULT_CODE_ALPHABET, assertValidAlphabet, generateCode, normalizeCode, type RandomBytes } from './codes.ts';
import {
  hashKey,
  keyMatches,
  looksLikeKey,
  looksLikeRequestKey,
  looksLikeRoomId,
  newReconnectKey,
  newRoomId,
  requestFingerprint,
  requestHash,
} from './keys.ts';
import { CoreStore } from './store.ts';

export interface RoomCoreOptions {
  db: DatabaseSync;
  clock: Clock;
  /** 초대 코드 알파벳(기본: 혼동 문자 제외 31자) */
  codeAlphabet?: string;
  /** 난수 공급원(기본 crypto.randomBytes). 테스트에서 고정 시드 주입용 */
  random?: RandomBytes;
  /**
   * V2(4단계 재검증 뒤 결정 9.3): 시작할 때 이미 끝나지 못한 WAL 체크포인트가 있다(예: 서버 기동 체크포인트가
   * 다른 프로세스의 읽기 트랜잭션 때문에 끝나지 못함). true면 첫 tick부터 끝날 때까지 다시 시도한다. 기본 false
   */
  checkpointPending?: boolean;
  /**
   * 체크포인트(TRUNCATE)가 끝까지 끝났을 때마다(WAL이 비었거나 WAL이 아님) 트랜잭션 밖에서 부른다.
   * 서버는 기동 정리(VACUUM)가 체크포인트를 기다리는 중이면 이때 정리 완료 표시를 남긴다(V2). 예외는 삼킨다.
   */
  onCheckpointed?: () => void;
}

/** 전송 계층용 좌석 스냅숏(뷰 + 그 시점 방 버전) */
export interface RoomSnapshot {
  version: number;
  view: unknown;
}

/** 요청 종류(R2 지문의 kind) */
export type RequestKind = 'create' | 'join';

/** 계약 RoomCoreApi에 전송 계층이 쓰는 조회 함수들을 더한 것 */
export interface RoomCore extends RoomCoreApi {
  /** 좌석 기준 최신 뷰와 방 버전. 방이 없으면 null */
  snapshot(gameId: string, roomId: string, seatId: SeatId): RoomSnapshot | null;
  /** 방에 앉은 좌석 id 목록(없으면 빈 배열) */
  seatsOf(gameId: string, roomId: string): SeatId[];
  /**
   * 좌석 복구 계약 v2 R3의 (a)·(b)만: 같은 요청(kind·input·requestKey)의 이전 실행 결과를 실행 없이 되찾는다.
   * 'done' + 같은 지문 → JoinResult(recovered: true), 다른 지문 → REQUEST_KEY_REUSED, 묘비 → REQUEST_EXPIRED,
   * 기록 없음 → null(아무것도 쓰지 않는다). input은 create면 options, join이면 초대 코드(create·join과 같은 지문 규칙).
   * 전송 계층이 방 생성 수·join 실패 창이 찼을 때 '새로 실행하지는 않지만 이미 실행된 것은 돌려준다'(R8)에 쓴다
   */
  lookupRequest(gameId: string, kind: RequestKind, input: unknown, requestKey: string): JoinResult | null;
}

/** 첫 방 버전 */
export const INITIAL_ROOM_VERSION = 1;
export const COMMAND_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const COMMAND_TYPE_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_CODE_ATTEMPTS = 64;

const MSG = {
  unknownGame: '알 수 없는 게임이에요.',
  roomNotFound: '그 코드의 방을 찾을 수 없어요. 코드를 다시 확인해 주세요.',
  roomGone: '방이 없거나 보관 기한이 지나 삭제되었어요.',
  roomFull: '이 방은 이미 두 사람이 모두 들어왔어요.',
  badKey: '재접속 키가 맞지 않아요. 이 기기에서 들어간 방이 아니면 초대 코드로 새로 들어가 주세요.',
  badRequest: '요청 형식이 올바르지 않아요.',
  wrongRoom: '지금 연결된 방과 좌석에 맞지 않는 명령이에요.',
  stale: '방 상태가 바뀌었어요. 최신 화면을 확인한 뒤 다시 보내 주세요.',
  internal: '서버 내부 오류로 처리하지 못했어요. 잠시 뒤 같은 명령을 다시 보내 주세요.',
  closed: '서버가 종료 중이에요.',
  roomClosed: '이미 닫힌 방이에요. 더 보내거나 바꿀 수 없어요.',
  commandIdReused: '이미 다른 종류의 명령에 쓴 명령 ID예요. 새 명령 ID로 보내 주세요.',
  tooManyCommands: '이 방에서 보낼 수 있는 명령 수를 넘었어요. 대화를 끝내고 새 판을 열어 주세요.',
  badRequestKey: '요청 키 형식이 올바르지 않아요.',
  requestKeyReused: '이 요청 키는 이미 다른 요청에 썼어요. 새 요청 키로 보내 주세요.',
  requestExpired: '그 요청은 이미 끝났거나 보관 기한이 지났어요. 처음부터 다시 해 주세요.',
  requestNotFound: '그 요청으로 앉은 좌석을 찾지 못했어요.',
} as const;

/** 요청 키 처리용 준비 값(트랜잭션 밖에서 계산: 키 형식·해시·지문) */
interface PreparedRequest {
  key: string;
  hash: string;
  fp: string;
}

/** 어댑터 내부 예외 표시(전체 롤백 후 INTERNAL로 바꾼다) */
class AdapterFailure extends Error {
  constructor(readonly original: unknown) {
    super('adapter failure');
  }
}

export function createRoomCore(opts: RoomCoreOptions): RoomCore {
  const { db, clock } = opts;
  const alphabet = opts.codeAlphabet ?? DEFAULT_CODE_ALPHABET;
  assertValidAlphabet(alphabet);
  const random: RandomBytes = opts.random ?? ((n) => randomBytes(n));
  const store = new CoreStore(db);
  const adapters = new Map<string, GameAdapter<any, any>>();
  const listeners = new Set<(gameId: string, roomId: string) => void>();
  const txh: Tx = { db };
  let inTx = false;
  let closed = false;
  /**
   * 방을 닫거나 지운 뒤의 WAL 체크포인트가 끝나지 못했다(N2): tick마다 다시 시도한다.
   * 시작 값은 옵션(V2: 서버 기동 체크포인트가 끝나지 못했으면 첫 tick부터 다시 시도)
   */
  let checkpointPending = opts.checkpointPending === true;

  function assertOpen(): void {
    if (closed) throw new RoomError('CLOSED', MSG.closed);
  }

  function adapterOf(gameId: unknown): GameAdapter<any, any> {
    assertOpen();
    const a = typeof gameId === 'string' ? adapters.get(gameId) : undefined;
    if (!a) throw new RoomError('UNKNOWN_GAME', MSG.unknownGame);
    return a;
  }

  /**
   * BEGIN IMMEDIATE … COMMIT. 예외가 나면 전체 ROLLBACK.
   * RoomError는 그대로, 그 밖의 예외(어댑터 포함)는 INTERNAL로 바꿔 던진다.
   */
  function transaction<T>(fn: () => T): T {
    if (inTx) throw new RoomError('INTERNAL', MSG.internal);
    db.exec('BEGIN IMMEDIATE');
    inTx = true;
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (e) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // 이미 롤백된 경우 무시
      }
      if (e instanceof RoomError) throw e;
      throw new RoomError('INTERNAL', MSG.internal);
    } finally {
      inTx = false;
    }
  }

  /**
   * 핵심 규칙 7: 방을 닫거나 지운 트랜잭션을 커밋한 뒤, 트랜잭션 밖에서 WAL을 본 DB에 옮기고 비운다.
   * (secure_delete=ON으로 지운 페이지가 0으로 덮인 뒤 옛 페이지 사본이 WAL에 남지 않게)
   * ':memory:'·WAL이 아닌 DB에서는 결과가 (busy 0, log -1)이라 할 일이 없다.
   *
   * N2(4단계 재검증): 요청 처리 경로에서 돌므로 기다리지 않는다. 체크포인트 동안만 busy_timeout을 0으로 낮췄다가
   * 되돌린다(다른 연결이 읽기 트랜잭션을 잡고 있어도 서버가 busy_timeout만큼 멈추지 않게). 결과 행을 보고
   * 끝나지 못했으면(busy=1, WAL이 비워지지 않음, 예외) 미완 표시를 남기고 tick마다 다시 시도한다.
   */
  function checkpoint(): void {
    if (inTx || db.isTransaction) {
      checkpointPending = true;
      return;
    }
    let restore: number | null = null;
    try {
      const cur = Number(db.prepare('PRAGMA busy_timeout').get()?.timeout);
      if (Number.isSafeInteger(cur) && cur > 0) {
        restore = cur;
        db.exec('PRAGMA busy_timeout = 0');
      }
      const row = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
      const busy = Number(row?.busy ?? 0);
      const log = Number(row?.log ?? -1);
      // TRUNCATE가 끝나면 (0, 0, 0), WAL이 아니면 (0, -1, -1). 그 밖에는 WAL에 프레임이 남아 있다
      checkpointPending = busy !== 0 || log > 0;
    } catch {
      checkpointPending = true;
    } finally {
      if (restore !== null) {
        try {
          db.exec(`PRAGMA busy_timeout = ${restore}`);
        } catch {
          // 되돌리지 못해도 처리는 계속한다(다음 체크포인트에서 다시 읽는다)
        }
      }
    }
    // V2: 끝까지 끝났으면 알린다(busy_timeout을 되돌린 뒤, 트랜잭션 밖)
    if (!checkpointPending && opts.onCheckpointed) {
      try {
        opts.onCheckpointed();
      } catch {
        // 알림 받는 쪽의 실패가 명령·tick 처리에 번지지 않게 한다
      }
    }
  }

  function emit(rooms: Iterable<readonly [string, string]>): void {
    for (const [gameId, roomId] of rooms) {
      for (const l of [...listeners]) {
        try {
          l(gameId, roomId);
        } catch {
          // 구독자 오류가 방 처리에 번지지 않게 한다(본문이 섞일 수 있으므로 내용은 기록하지 않는다)
          console.error('[room-core] 방 변경 구독자 오류');
        }
      }
    }
  }

  /** 요청자가 실제로 앉아 있는 좌석인지 확인. 아니면 null */
  function verifiedRequester(requester: Requester | null): Requester | null {
    if (!requester || typeof requester !== 'object') return null;
    const { gameId, roomId, seatId } = requester;
    if (typeof gameId !== 'string' || typeof roomId !== 'string' || typeof seatId !== 'string') return null;
    if (!adapters.has(gameId)) return null;
    const meta = store.getRoom(gameId, roomId);
    if (!meta) return null;
    if (!store.seats(roomId).some((s) => s.seatId === seatId)) return null;
    return { gameId, roomId, seatId };
  }

  function uniqueCode(gameId: string): string {
    for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) {
      const code = generateCode(random, alphabet);
      if (!store.codeExists(gameId, code)) return code;
    }
    throw new RoomError('INTERNAL', '초대 코드를 발급하지 못했어요. 다시 시도해 주세요.');
  }

  function safeView(adapter: GameAdapter<any, any>, meta: RoomMeta, seatId: SeatId, now: number): unknown {
    try {
      return adapter.view(db, meta, seatId, now);
    } catch (e) {
      throw new AdapterFailure(e);
    }
  }

  /** R2의 params: create는 options(없거나 null이면 {}), join은 정규화한 코드(정규화할 수 없으면 원래 값) */
  function requestParams(kind: RequestKind, input: unknown): unknown {
    if (kind === 'create') return input === undefined || input === null ? {} : input;
    return normalizeCode(input, alphabet) ?? input;
  }

  /** R1·R2: 키 형식 확인(아니면 BAD_REQUEST), 요청 기록 해시·내용 지문 계산. requestKey가 없으면 null(예전 방식) */
  function prepareRequest(gameId: string, kind: RequestKind, input: unknown, requestKey: unknown): PreparedRequest | null {
    if (requestKey === undefined) return null;
    if (!looksLikeRequestKey(requestKey)) throw new RoomError('BAD_REQUEST', MSG.badRequestKey);
    let fp: string;
    try {
      fp = requestFingerprint(gameId, kind, requestParams(kind, input));
    } catch {
      // 표현할 수 없는 값·너무 깊은 중첩(실제 옵션은 깊이 1)
      throw new RoomError('BAD_REQUEST', MSG.badRequest);
    }
    return { key: requestKey, hash: requestHash(requestKey), fp };
  }

  /**
   * 'done' 기록의 좌석으로 복구한 결과(R3 (a)·R4). 트랜잭션 안에서 부른다.
   * 방이 닫혔어도(종료) 있는 동안은 닫힌 방의 현재 뷰를 준다(다시 열지 않는다). 방·좌석이 없으면(묘비로 바뀌기 전의 틈) REQUEST_EXPIRED.
   * 좌석의 key_hash가 이 요청 키의 것인지도 확인한다(기록이 가리키는 좌석이 다른 사람 것이면 돌려주지 않는다)
   */
  function recoveredSeat(
    adapter: GameAdapter<any, any>,
    gameId: string,
    roomId: string,
    seatId: SeatId,
    key: string,
    now: number,
  ): JoinResult {
    const meta = store.getRoom(gameId, roomId);
    if (!meta) throw new RoomError('REQUEST_EXPIRED', MSG.requestExpired);
    const seat = store.seats(roomId).find((s) => s.seatId === seatId);
    if (!seat || !keyMatches(seat.keyHash, key)) throw new RoomError('REQUEST_EXPIRED', MSG.requestExpired);
    const view = safeView(adapter, meta, seatId, now);
    return { gameId, roomId, seatId, reconnectKey: key, version: meta.version, view, recovered: true };
  }

  /**
   * R3 (a)·(b): 같은 요청 키의 기록이 있으면 실행하지 않고 결과를 정한다. 기록이 없으면 null(호출자가 실행한다).
   * 트랜잭션 안에서 부른다. 다른 게임의 기록이면 지문(gameId 포함)이 다르므로 REQUEST_KEY_REUSED다
   */
  function priorResult(adapter: GameAdapter<any, any>, gameId: string, req: PreparedRequest, now: number): JoinResult | null {
    const rec = store.findRequest(req.hash);
    if (rec === null) return null;
    if (rec.state !== 'done') throw new RoomError('REQUEST_EXPIRED', MSG.requestExpired);
    if (rec.gameId !== gameId || rec.fp !== req.fp) throw new RoomError('REQUEST_KEY_REUSED', MSG.requestKeyReused);
    return recoveredSeat(adapter, gameId, rec.roomId, rec.seatId, req.key, now);
  }

  const api: RoomCore = {
    register(adapter) {
      assertOpen();
      if (!adapter || typeof adapter.gameId !== 'string' || adapter.gameId.length === 0) {
        throw new Error('어댑터 gameId가 필요합니다');
      }
      if (adapters.has(adapter.gameId)) throw new Error(`이미 등록된 게임입니다: ${adapter.gameId}`);
      if (!Array.isArray(adapter.seatIds) || adapter.seatIds.length === 0) throw new Error('좌석 목록이 비었습니다');
      adapter.migrate(db);
      adapters.set(adapter.gameId, adapter);
    },

    create(gameId, options, requester, requestKey) {
      const adapter = adapterOf(gameId);
      const prepared = prepareRequest(gameId, 'create', options, requestKey);
      const now = clock.now();
      let changed: string[] = [];
      const result = transaction<JoinResult>(() => {
        // R3: 같은 요청 키의 기록이 있으면 실행하지 않는다(새 판의 요청자 확인도 실행할 때만 한다)
        if (prepared) {
          const prior = priorResult(adapter, gameId, prepared, now);
          if (prior) return prior;
        }
        const req = verifiedRequester(requester);
        const code = uniqueCode(gameId);
        const roomId = newRoomId(random);
        const meta: RoomMeta = { roomId, gameId, code, version: INITIAL_ROOM_VERSION, createdAt: now };
        store.insertRoom(meta);
        let init: ReturnType<GameAdapter['initRoom']>;
        try {
          init = adapter.initRoom(txh, meta, options, now, req);
        } catch (e) {
          throw new AdapterFailure(e);
        }
        if (!init.ok) throw new RoomError(init.code, init.message);
        const seatId = adapter.seatIds[0];
        // R1: 요청 키가 있으면 그것이 이 좌석의 재접속 키다(서버는 해시만 저장)
        const reconnectKey = prepared ? prepared.key : newReconnectKey(random);
        store.insertSeat(roomId, seatId, hashKey(reconnectKey), now);
        try {
          adapter.onSeatJoined(txh, meta, seatId, now);
        } catch (e) {
          throw new AdapterFailure(e);
        }
        changed = (init.changedRooms ?? []).filter((r) => r !== roomId);
        // R3 (c): 실행에 성공했을 때만 같은 트랜잭션에서 'done' 기록
        if (prepared) store.insertRequestDone(prepared.hash, gameId, prepared.fp, roomId, seatId, now);
        const view = safeView(adapter, meta, seatId, now);
        return { gameId, roomId, seatId, reconnectKey, version: meta.version, view };
      });
      // 복구(재실행 없음)는 바뀐 방이 없다
      if (result.recovered !== true) emit(unique(changed).map((r) => [gameId, r] as const));
      return result;
    },

    join(gameId, code, requestKey) {
      const adapter = adapterOf(gameId);
      const norm = normalizeCode(code, alphabet);
      // R2: 지문은 정규화한 코드(정규화할 수 없으면 원래 값). 기록 조회가 코드 검사보다 먼저다(같은 키 + 다른 내용 → REQUEST_KEY_REUSED)
      const prepared = prepareRequest(gameId, 'join', code, requestKey);
      if (!norm && !prepared) throw new RoomError('ROOM_NOT_FOUND', MSG.roomNotFound);
      const now = clock.now();
      const result = transaction<JoinResult>(() => {
        if (prepared) {
          const prior = priorResult(adapter, gameId, prepared, now);
          if (prior) return prior;
        }
        if (!norm) throw new RoomError('ROOM_NOT_FOUND', MSG.roomNotFound);
        const meta0 = store.getRoomByCode(gameId, norm);
        if (!meta0) throw new RoomError('ROOM_NOT_FOUND', MSG.roomNotFound);
        const taken = new Set(store.seats(meta0.roomId).map((s) => s.seatId));
        const seatId = adapter.seatIds.find((s) => !taken.has(s));
        if (seatId === undefined) throw new RoomError('ROOM_FULL', MSG.roomFull);
        let check: ReturnType<GameAdapter['canJoin']>;
        try {
          check = adapter.canJoin(txh, meta0, now);
        } catch (e) {
          throw new AdapterFailure(e);
        }
        if (!check.ok) throw new RoomError(check.code, check.message);
        // R1: 요청 키가 있으면 그것이 이 좌석의 재접속 키다
        const reconnectKey = prepared ? prepared.key : newReconnectKey(random);
        store.insertSeat(meta0.roomId, seatId, hashKey(reconnectKey), now);
        try {
          adapter.onSeatJoined(txh, meta0, seatId, now);
        } catch (e) {
          throw new AdapterFailure(e);
        }
        // 상대 입장은 방 상태 변화다(준비 가능 여부가 바뀜) → 버전+1
        store.bumpVersion(meta0.roomId);
        const meta: RoomMeta = { ...meta0, version: meta0.version + 1 };
        // R3 (c): 같은 트랜잭션에서 'done' 기록
        if (prepared) store.insertRequestDone(prepared.hash, gameId, prepared.fp, meta.roomId, seatId, now);
        const view = safeView(adapter, meta, seatId, now);
        return { gameId, roomId: meta.roomId, seatId, reconnectKey, version: meta.version, view };
      });
      if (result.recovered !== true) emit([[gameId, result.roomId]]);
      return result;
    },

    resume(gameId, roomId, reconnectKey) {
      const adapter = adapterOf(gameId);
      if (!looksLikeRoomId(roomId)) throw new RoomError('ROOM_NOT_FOUND', MSG.roomGone);
      if (!looksLikeKey(reconnectKey)) throw new RoomError('BAD_KEY', MSG.badKey);
      const now = clock.now();
      return transaction<JoinResult>(() => {
        const meta = store.getRoom(gameId, roomId);
        if (!meta) throw new RoomError('ROOM_NOT_FOUND', MSG.roomGone);
        // 모든 좌석과 상수 시간 비교(일치해도 중단하지 않는다)
        let matched: SeatId | null = null;
        for (const seat of store.seats(roomId)) {
          if (keyMatches(seat.keyHash, reconnectKey) && matched === null) matched = seat.seatId;
        }
        if (matched === null) throw new RoomError('BAD_KEY', MSG.badKey);
        const view = safeView(adapter, meta, matched, now);
        return { gameId, roomId, seatId: matched, reconnectKey, version: meta.version, view };
      });
    },

    recover(gameId, requestKey, abandon) {
      // R4: 실행하지 않고 요청 키의 결과만 되찾는다
      const adapter = adapterOf(gameId);
      if (!looksLikeRequestKey(requestKey)) throw new RoomError('BAD_REQUEST', MSG.badRequestKey);
      const hash = requestHash(requestKey);
      const now = clock.now();
      // 기록 없음은 예외로 바로 던지면 abandon 묘비까지 롤백되므로, 트랜잭션은 결과를 돌려주고 커밋한 뒤에 던진다
      const out = transaction<JoinResult | null>(() => {
        const rec = store.findRequest(hash);
        if (rec === null) {
          // abandon: 늦게 도착한 원래 요청이 나중에 실행되지 않게 묘비(해시·게임·시각만)를 남긴다
          if (abandon === true) store.insertRequestAbandoned(hash, gameId, now, now + REQUEST_TOMBSTONE_MS);
          return null;
        }
        if (rec.state !== 'done') throw new RoomError('REQUEST_EXPIRED', MSG.requestExpired);
        // 다른 게임의 기록: 이 게임에는 그 요청으로 앉은 좌석이 없다(그 키는 이 게임에서 이미 REQUEST_KEY_REUSED라 묘비가 필요 없다)
        if (rec.gameId !== gameId) return null;
        return recoveredSeat(adapter, gameId, rec.roomId, rec.seatId, requestKey, now);
      });
      if (out === null) throw new RoomError('REQUEST_NOT_FOUND', MSG.requestNotFound);
      return out;
    },

    lookupRequest(gameId, kind, input, requestKey) {
      const adapter = adapterOf(gameId);
      if (kind !== 'create' && kind !== 'join') throw new RoomError('BAD_REQUEST', MSG.badRequest);
      const prepared = prepareRequest(gameId, kind, input, requestKey);
      if (!prepared) throw new RoomError('BAD_REQUEST', MSG.badRequestKey);
      const now = clock.now();
      return transaction<JoinResult | null>(() => priorResult(adapter, gameId, prepared, now));
    },

    command(seat, env) {
      // ---- 봉투 검증 ----
      if (!seat || typeof seat !== 'object' || typeof seat.seatId !== 'string') {
        throw new RoomError('BAD_REQUEST', MSG.badRequest);
      }
      const adapter = adapterOf(seat.gameId);
      if (!env || typeof env !== 'object') throw new RoomError('BAD_REQUEST', MSG.badRequest);
      if (env.gameId !== seat.gameId || env.roomId !== seat.roomId) {
        throw new RoomError('WRONG_ROOM', MSG.wrongRoom);
      }
      if (typeof env.commandId !== 'string' || !COMMAND_ID_RE.test(env.commandId)) {
        throw new RoomError('BAD_REQUEST', '명령 ID 형식이 올바르지 않아요(1~64자 영문·숫자·_·-).');
      }
      if (typeof env.expectedVersion !== 'number' || !Number.isSafeInteger(env.expectedVersion)) {
        throw new RoomError('BAD_REQUEST', '방 버전(expectedVersion)은 정수여야 해요.');
      }
      if (typeof env.type !== 'string' || !COMMAND_TYPE_RE.test(env.type)) {
        throw new RoomError('BAD_REQUEST', '명령 종류 형식이 올바르지 않아요.');
      }
      const { gameId, roomId, seatId } = seat;
      const { commandId, type, expectedVersion } = env;
      const now = clock.now();
      let notify = false;
      let closedRoom = false;

      const response = transaction<CommandResponse>(() => {
        // ---- 1. 중복 확인(버전 검사보다 먼저) ----
        const stored = store.findCommand(roomId, seatId, commandId);
        if (stored !== null) {
          // 같은 commandId를 다른 종류의 명령에 다시 쓰면 처음 결과를 조용히 돌려주지 않는다(저장 안 함)
          if (stored.type !== type) throw new RoomError('COMMAND_ID_REUSED', MSG.commandIdReused);
          const outcome = JSON.parse(stored.outcomeJson) as CommandOutcome;
          const meta = store.getRoom(gameId, roomId);
          return {
            outcome,
            duplicate: true,
            version: meta ? meta.version : outcome.versionAfter,
            view: meta ? safeView(adapter, meta, seatId, now) : null,
          };
        }

        // ---- 2. 방 존재 확인 ----
        const meta0 = store.getRoom(gameId, roomId);
        if (!meta0) {
          // 방이 이미 삭제됨: 결과를 저장할 곳이 없으므로 저장하지 않는다
          return {
            outcome: { commandId, type, status: 'rejected', code: 'ROOM_NOT_FOUND', message: MSG.roomGone, versionAfter: 0, at: now },
            duplicate: false,
            version: 0,
            view: null,
          };
        }
        if (!store.seats(roomId).some((s) => s.seatId === seatId)) {
          throw new RoomError('WRONG_ROOM', MSG.wrongRoom);
        }

        // ---- 3. 좌석당 저장 명령 상한(저장 안 함) ----
        // N4(4단계 재검증): 상한에 닿은 좌석도 방을 끝낼 수는 있어야 한다(안내: "대화를 끝내고 새 판을 열어 주세요").
        // 그래서 상한에 닿으면 어댑터가 방을 닫는 커밋(closesRoom)을 낼 때만 처리·저장하고,
        // 그 밖의 모든 결과(닫힌 방·버전 불일치·어댑터 거절·닫지 않는 커밋)는 되돌리고 TOO_MANY_COMMANDS(저장 안 함).
        // 방은 한 번만 닫히므로 좌석당 저장 수는 상한 + 1을 넘지 않는다.
        const overCap = store.countSeatCommands(roomId, seatId) >= MAX_COMMANDS_PER_SEAT;
        const capReached = (): never => {
          throw new RoomError('TOO_MANY_COMMANDS', MSG.tooManyCommands);
        };

        let meta = meta0;
        let outcome: CommandOutcome;
        const fresh = adapter.requiresFreshVersion(type);
        let isClosed = false;
        if (fresh && typeof adapter.isClosed === 'function') {
          try {
            isClosed = adapter.isClosed(txh, meta, now) === true;
          } catch (e) {
            throw new AdapterFailure(e);
          }
        }

        if (isClosed) {
          // ---- 4. 닫힌 방 판정(버전 검사보다 먼저: 늦게 온 전송은 STALE이 아니라 ROOM_CLOSED) ----
          if (overCap) capReached();
          outcome = {
            commandId,
            type,
            status: 'rejected',
            code: 'ROOM_CLOSED',
            message: MSG.roomClosed,
            versionAfter: meta.version,
            at: now,
          };
        } else if (fresh && expectedVersion !== meta.version) {
          // ---- 5. 버전 검사 ----
          if (overCap) capReached();
          outcome = {
            commandId,
            type,
            status: 'rejected',
            code: 'STALE_VERSION',
            message: MSG.stale,
            detail: { expectedVersion, currentVersion: meta.version },
            versionAfter: meta.version,
            at: now,
          };
        } else {
          // ---- 6. 어댑터 처리(SAVEPOINT) ----
          db.exec('SAVEPOINT core_cmd');
          let result: AdapterResult<unknown>;
          try {
            result = adapter.handle(txh, { meta, seatId, now, commandId }, type, env.payload);
            if (!result || (result.kind !== 'commit' && result.kind !== 'reject')) {
              throw new Error('어댑터가 알 수 없는 결과를 돌려주었습니다');
            }
          } catch (e) {
            throw new AdapterFailure(e);
          }
          // 상한에 닿은 좌석: 방을 닫는 커밋이 아니면 되돌리고 거절(저장 안 함, 위 3 참고). 던지면 전체 롤백된다
          if (overCap && !(result.kind === 'commit' && result.closesRoom === true)) capReached();
          if (result.kind === 'reject') {
            db.exec('ROLLBACK TO SAVEPOINT core_cmd');
            db.exec('RELEASE SAVEPOINT core_cmd');
            outcome = {
              commandId,
              type,
              status: 'rejected',
              code: String(result.code),
              message: String(result.message),
              ...(result.detail !== undefined ? { detail: result.detail } : {}),
              versionAfter: meta.version,
              at: now,
            };
          } else {
            db.exec('RELEASE SAVEPOINT core_cmd');
            // ---- 7. 버전+1 ----
            if (result.bumpVersion !== false) {
              store.bumpVersion(roomId);
              meta = { ...meta, version: meta.version + 1 };
            }
            notify = true;
            // ---- 8. 방이 닫혔으면 그 방의 저장된 결과를 줄인다(닫는 명령 자신의 결과는 그 뒤에 저장) ----
            if (result.closesRoom === true) {
              store.reduceRoomOutcomes(roomId);
              closedRoom = true;
            }
            outcome = {
              commandId,
              type,
              status: 'accepted',
              ...(result.receipt !== undefined ? { receipt: result.receipt } : {}),
              versionAfter: meta.version,
              at: now,
            };
          }
        }

        // ---- 9. 결과 저장(수락·거절 모두 최종 결과) ----
        const outcomeJson = JSON.stringify(outcome);
        store.insertCommand(roomId, seatId, commandId, type, outcomeJson, now);
        const view = safeView(adapter, meta, seatId, now);
        // 첫 응답과 중복 응답이 완전히 같도록 저장한 JSON에서 다시 읽는다
        return { outcome: JSON.parse(outcomeJson) as CommandOutcome, duplicate: false, version: meta.version, view };
      });
      // ---- 10. COMMIT 뒤: 방을 닫았으면 WAL 체크포인트, 뷰 발행 알림 ----
      if (closedRoom) checkpoint();
      if (notify) emit([[gameId, roomId]]);
      return response;
    },

    view(gameId, roomId, seatId) {
      return api.snapshot(gameId, roomId, seatId)?.view ?? null;
    },

    snapshot(gameId, roomId, seatId) {
      const adapter = adapterOf(gameId);
      const meta = store.getRoom(gameId, roomId);
      if (!meta) return null;
      if (!store.seats(roomId).some((s) => s.seatId === seatId)) return null;
      try {
        return { version: meta.version, view: adapter.view(db, meta, seatId, clock.now()) };
      } catch {
        throw new RoomError('INTERNAL', MSG.internal);
      }
    },

    seatsOf(gameId, roomId) {
      assertOpen();
      const meta = store.getRoom(gameId, roomId);
      if (!meta) return [];
      return store.seats(roomId).map((s) => s.seatId);
    },

    tick() {
      assertOpen();
      const now = clock.now();
      const changed: Requester[] = [];
      const purged: Array<{ gameId: string; roomId: string }> = [];
      const toEmit: Array<readonly [string, string]> = [];
      let failure: RoomError | null = null;
      let needCheckpoint = false;
      for (const adapter of adapters.values()) {
        const gameId = adapter.gameId;
        try {
          const local = transaction(() => {
            let r: ReturnType<GameAdapter['tick']>;
            try {
              r = adapter.tick(txh, now);
            } catch (e) {
              throw new AdapterFailure(e);
            }
            const purgeSet = new Set(unique(r?.purge ?? []));
            const ch: Requester[] = [];
            const pu: Array<{ gameId: string; roomId: string }> = [];
            let closedAny = false;
            // 핵심 규칙 7: 이번에 닫힌 방의 저장된 결과를 같은 트랜잭션에서 줄인다
            for (const roomId of unique(r?.closed ?? [])) {
              if (purgeSet.has(roomId)) continue;
              if (!store.getRoom(gameId, roomId)) continue;
              store.reduceRoomOutcomes(roomId);
              closedAny = true;
            }
            for (const roomId of unique(r?.changed ?? [])) {
              if (purgeSet.has(roomId)) continue;
              const meta = store.getRoom(gameId, roomId);
              if (!meta) continue;
              store.bumpVersion(roomId);
              for (const s of store.seats(roomId)) ch.push({ gameId, roomId, seatId: s.seatId });
            }
            for (const roomId of purgeSet) {
              try {
                adapter.purgeRoom(txh, roomId);
              } catch (e) {
                throw new AdapterFailure(e);
              }
              // R5: 방을 지우는 같은 트랜잭션에서 그 방의 요청 기록을 묘비로(지운 방을 같은 키로 되살리지 않게)
              store.retireRoomRequests(roomId, now + REQUEST_TOMBSTONE_MS);
              store.deleteRoomRows(roomId);
              pu.push({ gameId, roomId });
            }
            return { ch, pu, closedAny };
          });
          changed.push(...local.ch);
          purged.push(...local.pu);
          if (local.closedAny || local.pu.length > 0) needCheckpoint = true;
          for (const roomId of unique(local.ch.map((c) => c.roomId))) toEmit.push([gameId, roomId]);
          for (const p of local.pu) toEmit.push([gameId, p.roomId]);
        } catch (e) {
          failure = e instanceof RoomError ? e : new RoomError('INTERNAL', MSG.internal);
        }
      }
      // R5: 보관 기한이 지난 묘비(해시·시각만)를 지운다. 지웠으면 방을 지운 때와 같이 체크포인트한다
      try {
        if (transaction(() => store.deleteExpiredRequests(now)) > 0) needCheckpoint = true;
      } catch (e) {
        failure = e instanceof RoomError ? e : new RoomError('INTERNAL', MSG.internal);
      }
      // 방을 닫거나 지운 트랜잭션을 커밋한 뒤(트랜잭션 밖) WAL 체크포인트. 앞서 끝나지 못한 것도 여기서 다시 시도(N2)
      if (needCheckpoint || checkpointPending) checkpoint();
      emit(toEmit);
      if (failure) throw failure;
      return { changed, purged };
    },

    onRoomChanged(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    close() {
      closed = true;
      listeners.clear();
    },
  };
  return api;
}

function unique<T>(xs: readonly T[]): T[] {
  return [...new Set(xs)];
}
