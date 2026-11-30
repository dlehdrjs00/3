/**
 * room-core 구현: 게임과 무관한 방 생성·입장·복귀·명령 중복 방지·버전 검사·뷰 발행 알림.
 *
 * 명령 처리 순서(계약 주석 그대로):
 *   (봉투 검증) → BEGIN IMMEDIATE → 중복 확인 → 방 존재 확인 → (필요 시) 버전 검사
 *   → 어댑터 처리(SAVEPOINT) → 버전+1 → 결과 저장 → COMMIT → 좌석별 뷰 발행(알림)
 *
 * node:sqlite는 동기식이라 단일 프로세스 안에서 트랜잭션이 자연히 직렬화된다. 이 순서가 "서버 커밋 순서"다.
 */
import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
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
import { hashKey, keyMatches, looksLikeKey, looksLikeRoomId, newReconnectKey, newRoomId } from './keys.ts';
import { CoreStore } from './store.ts';

export interface RoomCoreOptions {
  db: DatabaseSync;
  clock: Clock;
  /** 초대 코드 알파벳(기본: 혼동 문자 제외 31자) */
  codeAlphabet?: string;
  /** 난수 공급원(기본 crypto.randomBytes). 테스트에서 고정 시드 주입용 */
  random?: RandomBytes;
}

/** 전송 계층용 좌석 스냅숏(뷰 + 그 시점 방 버전) */
export interface RoomSnapshot {
  version: number;
  view: unknown;
}

/** 계약 RoomCoreApi에 전송 계층이 쓰는 조회 함수 두 개를 더한 것 */
export interface RoomCore extends RoomCoreApi {
  /** 좌석 기준 최신 뷰와 방 버전. 방이 없으면 null */
  snapshot(gameId: string, roomId: string, seatId: SeatId): RoomSnapshot | null;
  /** 방에 앉은 좌석 id 목록(없으면 빈 배열) */
  seatsOf(gameId: string, roomId: string): SeatId[];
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
} as const;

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

    create(gameId, options, requester) {
      const adapter = adapterOf(gameId);
      const now = clock.now();
      let changed: string[] = [];
      const result = transaction<JoinResult>(() => {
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
        const reconnectKey = newReconnectKey(random);
        store.insertSeat(roomId, seatId, hashKey(reconnectKey), now);
        try {
          adapter.onSeatJoined(txh, meta, seatId, now);
        } catch (e) {
          throw new AdapterFailure(e);
        }
        changed = (init.changedRooms ?? []).filter((r) => r !== roomId);
        const view = safeView(adapter, meta, seatId, now);
        return { gameId, roomId, seatId, reconnectKey, version: meta.version, view };
      });
      emit(unique(changed).map((r) => [gameId, r] as const));
      return result;
    },

    join(gameId, code) {
      const adapter = adapterOf(gameId);
      const norm = normalizeCode(code, alphabet);
      if (!norm) throw new RoomError('ROOM_NOT_FOUND', MSG.roomNotFound);
      const now = clock.now();
      const result = transaction<JoinResult>(() => {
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
        const reconnectKey = newReconnectKey(random);
        store.insertSeat(meta0.roomId, seatId, hashKey(reconnectKey), now);
        try {
          adapter.onSeatJoined(txh, meta0, seatId, now);
        } catch (e) {
          throw new AdapterFailure(e);
        }
        // 상대 입장은 방 상태 변화다(준비 가능 여부가 바뀜) → 버전+1
        store.bumpVersion(meta0.roomId);
        const meta: RoomMeta = { ...meta0, version: meta0.version + 1 };
        const view = safeView(adapter, meta, seatId, now);
        return { gameId, roomId: meta.roomId, seatId, reconnectKey, version: meta.version, view };
      });
      emit([[gameId, result.roomId]]);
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

      const response = transaction<CommandResponse>(() => {
        // ---- 1. 중복 확인(버전 검사보다 먼저) ----
        const stored = store.findCommandOutcome(roomId, seatId, commandId);
        if (stored !== null) {
          const outcome = JSON.parse(stored) as CommandOutcome;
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

        let meta = meta0;
        let outcome: CommandOutcome;

        // ---- 3. 버전 검사 ----
        if (adapter.requiresFreshVersion(type) && expectedVersion !== meta.version) {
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
          // ---- 4. 어댑터 처리(SAVEPOINT) ----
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
            // ---- 5. 버전+1 ----
            if (result.bumpVersion !== false) {
              store.bumpVersion(roomId);
              meta = { ...meta, version: meta.version + 1 };
            }
            notify = true;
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

        // ---- 6. 결과 저장(수락·거절 모두 최종 결과) ----
        const outcomeJson = JSON.stringify(outcome);
        store.insertCommand(roomId, seatId, commandId, type, outcomeJson, now);
        const view = safeView(adapter, meta, seatId, now);
        // 첫 응답과 중복 응답이 완전히 같도록 저장한 JSON에서 다시 읽는다
        return { outcome: JSON.parse(outcomeJson) as CommandOutcome, duplicate: false, version: meta.version, view };
      });
      // ---- 7. COMMIT 뒤 뷰 발행 알림 ----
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
      for (const adapter of adapters.values()) {
        const gameId = adapter.gameId;
        try {
          const local = transaction(() => {
            let r: { changed: string[]; purge: string[] };
            try {
              r = adapter.tick(txh, now);
            } catch (e) {
              throw new AdapterFailure(e);
            }
            const purgeSet = new Set(unique(r?.purge ?? []));
            const ch: Requester[] = [];
            const pu: Array<{ gameId: string; roomId: string }> = [];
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
              store.deleteRoomRows(roomId);
              pu.push({ gameId, roomId });
            }
            return { ch, pu };
          });
          changed.push(...local.ch);
          purged.push(...local.pu);
          for (const roomId of unique(local.ch.map((c) => c.roomId))) toEmit.push([gameId, roomId]);
          for (const p of local.pu) toEmit.push([gameId, p.roomId]);
        } catch (e) {
          failure = e instanceof RoomError ? e : new RoomError('INTERNAL', MSG.internal);
        }
      }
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
