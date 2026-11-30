/**
 * RR-13 입장·생성 멱등 (claimNonce) — RoomService + 저장소(Memory / SQLite) + SQLite 스키마 이전.
 *
 * 결함: 서버가 join 을 처리해 좌석을 점유한 직후 'joined' 응답이 유실되면 아무도 재접속 키를 모르고,
 * 다시 join 하면 seat_taken — 좌석은 보관 기한(14일)까지 잠겼다.
 * 결정: join/create 에 클라이언트가 만든 비밀 claimNonce 를 실어 보낸다. 서버는 해시만 저장하고,
 * 같은 nonce 로 다시 오면 새 재접속 키를 발급(keyHash 교체)해 같은 모양으로 돌려준다.
 * 방 코드는 여전히 좌석 소유권이 아니다 — nonce 가 없거나 다르면 지금처럼 seat_taken.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CLAIM_NONCE_TTL_MS,
  MemoryStore,
  RoomError,
  RoomService,
  SqliteStore,
  hashClaimNonce,
  hashReconnectKey,
  isClaimNonce,
  type CommandEnvelope,
  type GameAdapter,
  type RoomStore,
} from '../src/index.ts';
import { makeSecretGame, manualClock, seqRandom, type SecretState, type SecretView } from './helpers/fakeGame.ts';
import { V1_FIXTURE, writeV1Db } from './helpers/v1db.ts';

// node:sqlite 는 Vite 가 정적 import 를 풀지 못한다 — 저장소처럼 실행 시에 꺼낸다
const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');

const GAME = 'test-secret';
const OTHER = 'other-game';
const N1 = 'a1'.repeat(32);
const N2 = 'b2'.repeat(32);

function errOf(fn: () => unknown): RoomError | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof RoomError) return e;
    throw e;
  }
  return undefined;
}
const codeOf = (fn: () => unknown) => errOf(fn)?.code;

function env(roomId: string, commandId: string, expectedVersion: number, type: string, payload: unknown = {}): CommandEnvelope {
  return { gameId: GAME, roomId, commandId, expectedVersion, type, payload };
}

const stores: [string, () => RoomStore][] = [
  ['MemoryStore', () => new MemoryStore()],
  ['SqliteStore(:memory:)', () => new SqliteStore(':memory:')],
];

describe('claimNonce 형식·해시', () => {
  it('32~128자 소문자 16진수만 받는다', () => {
    expect(isClaimNonce('a'.repeat(32))).toBe(true);
    expect(isClaimNonce('0123456789abcdef'.repeat(8))).toBe(true);
    for (const bad of ['', 'a'.repeat(31), 'a'.repeat(129), 'AB'.repeat(32), 'zz'.repeat(32), ' ' + 'a'.repeat(32), 123, null, {}, ['a'.repeat(32)]]) {
      expect(isClaimNonce(bad), JSON.stringify(bad)).toBe(false);
    }
  });
  it('해시는 sha256 hex 이고 재접속 키 해시와 도메인이 갈린다(같은 문자열이라도 다른 값)', () => {
    expect(hashClaimNonce(N1)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashClaimNonce(N1)).not.toBe(hashReconnectKey(N1));
    expect(hashClaimNonce(N1)).not.toBe(hashClaimNonce(N2));
  });
});

describe.each(stores)('RR-13 입장·생성 멱등 · %s', (_name, makeStore) => {
  const opened: RoomStore[] = [];
  afterEach(() => {
    for (const s of opened.splice(0)) s.close?.();
  });

  function setup(adapters: GameAdapter[] = [makeSecretGame(GAME), makeSecretGame(OTHER)]) {
    const store = makeStore();
    opened.push(store);
    const clock = manualClock();
    const errors: unknown[] = [];
    const svc = new RoomService(store, adapters as GameAdapter[], {
      now: clock,
      randomBytes: seqRandom(),
      onInternalError: (e) => errors.push(e),
    });
    return { svc, store, clock, errors };
  }

  it('같은 claimNonce 로 다시 입장하면(응답 유실 뒤 재시도) 새 재접속 키를 발급하고 이전 키는 무효 — 결과 모양은 같다', () => {
    const { svc, store } = setup();
    const { roomId, roomCode } = svc.createRoom(GAME);
    const lost = svc.join(GAME, roomCode, 'red', N1); // 이 응답이 망에서 사라졌다고 친다
    const again = svc.join(GAME, roomCode, 'red', N1);
    expect(Object.keys(again).sort()).toEqual(Object.keys(lost).sort());
    expect(again).toMatchObject({ gameId: GAME, roomId, roomCode, seatId: 'red', version: 0 });
    expect(again.reconnectKey).toMatch(/^[0-9a-f]{64}$/);
    expect(again.reconnectKey).not.toBe(lost.reconnectKey);
    expect((again.view as SecretView).seatId).toBe('red');
    // 유실된 키는 더는 통하지 않고, 새 키로 복귀한다
    expect(codeOf(() => svc.resume(GAME, roomId, 'red', lost.reconnectKey))).toBe('bad_reconnect_key');
    expect(svc.resume(GAME, roomId, 'red', again.reconnectKey).seatId).toBe('red');
    // 저장소에는 해시만 — nonce·키 원문은 어디에도 없다
    const seat = store.getSeat(GAME, roomId, 'red')!;
    expect(seat.claimNonceHash).toBe(hashClaimNonce(N1));
    expect(seat.keyHash).toBe(hashReconnectKey(again.reconnectKey));
    const dump = JSON.stringify([seat, store.getRoom(GAME, roomId), store.listSeats(GAME, roomId)]);
    expect(dump).not.toContain(N1);
    expect(dump).not.toContain(again.reconnectKey);
    // 좌석은 하나만 점유, 상태·버전 불변
    expect(svc.presence(GAME, roomId)).toEqual({ red: { claimed: true, connected: false }, blue: { claimed: false, connected: false } });
    expect(store.listSeats(GAME, roomId)).toHaveLength(1);
    expect(store.getRoom(GAME, roomId)!.version).toBe(0);
  });

  it('nonce 재입장은 그 좌석의 최신 뷰를 돌려주고(상대 비밀 없음), 점유 시각은 처음 그대로', () => {
    const { svc, store, clock } = setup();
    const { roomId, roomCode } = svc.createRoom(GAME);
    svc.join(GAME, roomCode, 'red', N1);
    const claimedAt = store.getSeat(GAME, roomId, 'red')!.claimedAt;
    svc.join(GAME, roomCode, 'blue');
    svc.handleCommand({ gameId: GAME, roomId, seatId: 'blue' }, env(roomId, 'b1', 0, 'inc', { by: 4 }));
    clock.advance(1000);
    const again = svc.join(GAME, roomCode, 'red', N1);
    expect(again.version).toBe(1);
    const v = again.view as SecretView;
    expect(v).toMatchObject({ seatId: 'red', counter: 4, version: 1 });
    expect(JSON.stringify(v)).not.toContain('BLUE-비밀');
    expect(store.getSeat(GAME, roomId, 'red')!.claimedAt).toBe(claimedAt);
  });

  it('nonce 가 없거나 다르면 지금처럼 seat_taken(같은 문장) — 방 코드는 좌석 소유권이 아니고, 키도 바뀌지 않는다', () => {
    const { svc, store } = setup();
    const { roomId, roomCode } = svc.createRoom(GAME);
    const red = svc.join(GAME, roomCode, 'red', N1);
    const keyHash = store.getSeat(GAME, roomId, 'red')!.keyHash;
    const noNonce = errOf(() => svc.join(GAME, roomCode, 'red'));
    const otherNonce = errOf(() => svc.join(GAME, roomCode, 'red', N2));
    expect(noNonce?.code).toBe('seat_taken');
    expect(otherNonce?.code).toBe('seat_taken');
    // nonce 가 틀렸는지·좌석에 nonce 가 있는지 문장으로 구별되지 않는다
    expect(otherNonce?.message).toBe(noNonce?.message);
    expect(store.getSeat(GAME, roomId, 'red')!.keyHash).toBe(keyHash);
    expect(svc.resume(GAME, roomId, 'red', red.reconnectKey).seatId).toBe('red');
    // nonce 없이 점유한 좌석은 어떤 nonce 로도 가져갈 수 없다
    svc.join(GAME, roomCode, 'blue');
    expect(store.getSeat(GAME, roomId, 'blue')!.claimNonceHash ?? null).toBeNull();
    expect(codeOf(() => svc.join(GAME, roomCode, 'blue', N1))).toBe('seat_taken');
    // 내 nonce 로 다른 방의 같은 좌석은 못 가져간다
    const other = svc.createRoom(GAME);
    svc.join(GAME, other.roomCode, 'red', N2);
    expect(codeOf(() => svc.join(GAME, other.roomCode, 'red', N1))).toBe('seat_taken');
  });

  it(`nonce 유효 시간(${CLAIM_NONCE_TTL_MS / 60000}분)이 지나면 같은 nonce 라도 seat_taken — 새어 나간 nonce 로 오래 뒤 좌석을 빼앗지 못한다`, () => {
    const { svc, clock } = setup();
    const { roomCode } = svc.createRoom(GAME);
    svc.join(GAME, roomCode, 'red', N1);
    clock.advance(CLAIM_NONCE_TTL_MS - 1);
    expect(svc.join(GAME, roomCode, 'red', N1).seatId).toBe('red');
    clock.advance(1); // 유효 시간은 처음 점유 시각부터 — 재발급으로 늘어나지 않는다
    expect(codeOf(() => svc.join(GAME, roomCode, 'red', N1))).toBe('seat_taken');
  });

  it('claimNonce 형식이 틀리면 bad_request 이고 좌석은 점유되지 않는다', () => {
    const { svc, store } = setup();
    const { roomId, roomCode } = svc.createRoom(GAME);
    for (const bad of ['', 'ab', 'AB'.repeat(32), 'zz'.repeat(32), 'a'.repeat(129), 7, {}]) {
      expect(codeOf(() => svc.join(GAME, roomCode, 'red', bad as string)), JSON.stringify(bad)).toBe('bad_request');
      expect(codeOf(() => svc.createRoom(GAME, {}, bad as string)), JSON.stringify(bad)).toBe('bad_request');
    }
    expect(store.listSeats(GAME, roomId)).toEqual([]);
    // 없는 방이면 형식 검사가 먼저 — 형식 오류는 방 코드 추측 실패로 세지 않는다
    expect(codeOf(() => svc.join(GAME, 'ZZZZZ', 'red', 'nope'))).toBe('bad_request');
    expect(codeOf(() => svc.join(GAME, 'CCCCC', 'red', N1))).toBe('room_not_found');
  });

  it('만료된 방은 nonce 가 맞아도 room_expired', () => {
    const { svc, clock } = setup([makeSecretGame(GAME, { retentionMs: 1000 })]);
    const { roomCode } = svc.createRoom(GAME);
    svc.join(GAME, roomCode, 'red', N1);
    clock.advance(1000);
    expect(codeOf(() => svc.join(GAME, roomCode, 'red', N1))).toBe('room_expired');
  });

  // ── create ────────────────────────────────────────────────

  it('create 멱등: 같은 claimNonce 로 다시 만들면 같은 방(새 방 없음), nonce 가 다르거나 없으면 새 방', () => {
    const { svc, store } = setup();
    const a = svc.createRoom(GAME, {}, N1);
    const b = svc.createRoom(GAME, {}, N1);
    expect(b).toEqual(a);
    expect(store.getRoom(GAME, a.roomId)!.claimNonceHash).toBe(hashClaimNonce(N1));
    expect(JSON.stringify(store.getRoom(GAME, a.roomId))).not.toContain(N1);
    const c = svc.createRoom(GAME, {}, N2);
    const d = svc.createRoom(GAME, {});
    const e = svc.createRoom(GAME, {});
    expect(new Set([a.roomId, c.roomId, d.roomId, e.roomId]).size).toBe(4);
    expect(store.getRoom(GAME, d.roomId)!.claimNonceHash ?? null).toBeNull();
    // 게임별 네임스페이스: 다른 게임에서 같은 nonce 는 별개 요청
    const o = svc.createRoom(OTHER, {}, N1);
    expect(o.roomId).not.toBe(a.roomId);
    expect(store.getRoom(OTHER, a.roomId)).toBeNull();
    expect(svc.createRoom(OTHER, {}, N1)).toEqual(o);
  });

  it('create claimAll 멱등: 응답(created.claimed) 유실 뒤 같은 nonce → 같은 방, 모든 좌석 새 키(이전 키 무효)', () => {
    const { svc, store } = setup();
    const lost = svc.createRoom(GAME, { claimAll: true }, N1);
    const again = svc.createRoom(GAME, { claimAll: true }, N1);
    expect(again.roomId).toBe(lost.roomId);
    expect(again.roomCode).toBe(lost.roomCode);
    expect(again.claimed!.map((c) => c.seatId)).toEqual(['red', 'blue']);
    for (const seatId of ['red', 'blue']) {
      const oldKey = lost.claimed!.find((c) => c.seatId === seatId)!.reconnectKey;
      const newKey = again.claimed!.find((c) => c.seatId === seatId)!.reconnectKey;
      expect(newKey).not.toBe(oldKey);
      expect(codeOf(() => svc.resume(GAME, lost.roomId, seatId, oldKey))).toBe('bad_reconnect_key');
      expect(svc.resume(GAME, lost.roomId, seatId, newKey).seatId).toBe(seatId);
    }
    expect(store.listSeats(GAME, lost.roomId)).toHaveLength(2);
    // 방 코드만 아는 사람은 여전히 못 앉는다
    expect(codeOf(() => svc.join(GAME, lost.roomCode, 'red'))).toBe('seat_taken');
  });

  it('create: 같은 nonce 로 다른 요청(옵션·claimAll 다름)은 bad_request, 유효 시간이 지난 nonce 재사용도 bad_request', () => {
    const { svc, clock } = setup();
    svc.createRoom(GAME, {}, N1);
    expect(codeOf(() => svc.createRoom(GAME, { mode: 'hard' }, N1))).toBe('bad_request');
    expect(codeOf(() => svc.createRoom(GAME, { claimAll: true }, N1))).toBe('bad_request');
    svc.createRoom(GAME, { claimAll: true }, N2);
    expect(codeOf(() => svc.createRoom(GAME, {}, N2))).toBe('bad_request');
    clock.advance(CLAIM_NONCE_TTL_MS);
    expect(codeOf(() => svc.createRoom(GAME, {}, N1))).toBe('bad_request');
    expect(codeOf(() => svc.createRoom(GAME, { claimAll: true }, N2))).toBe('bad_request');
  });

  it('claimAll 생성이 좌석 일부만 점유한 채 실패해도 같은 nonce 재시도가 나머지를 마저 점유한다', () => {
    const base = makeSecretGame(GAME);
    let flaky = true;
    const adapter: GameAdapter<SecretState, SecretView> = {
      ...base,
      view(state, seatId, meta) {
        if (flaky && seatId === 'blue') throw new Error('잠깐 실패');
        return base.view(state, seatId, meta);
      },
    };
    const { svc, store } = setup([adapter as GameAdapter]);
    expect(codeOf(() => svc.createRoom(GAME, { claimAll: true }, N1))).toBe('internal');
    flaky = false;
    const again = svc.createRoom(GAME, { claimAll: true }, N1);
    expect(again.claimed!.map((c) => c.seatId)).toEqual(['red', 'blue']);
    for (const c of again.claimed!) expect(svc.resume(GAME, again.roomId, c.seatId, c.reconnectKey).seatId).toBe(c.seatId);
    expect(store.listSeats(GAME, again.roomId).map((s) => s.claimNonceHash)).toEqual([hashClaimNonce(N1), hashClaimNonce(N1)]);
  });
});

// ── SQLite 스키마 이전 (v1 → v2) ───────────────────────────────

describe('SqliteStore 스키마 이전: v1 파일 DB 를 열면 claim_nonce_hash 열을 붙이고 기존 방·좌석·영수증은 그대로', () => {
  let dir: string | null = null;
  const opened: { close(): void }[] = [];
  afterEach(() => {
    for (const s of opened.splice(0)) s.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  const { roomId: ROOM_ID, roomCode: CODE, redKey: RED_KEY } = V1_FIXTURE;

  function inspect(file: string) {
    const db = new DatabaseSync(file);
    try {
      const uv = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
      const cols = (t: string) => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
      const idx = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'rooms'").all() as { name: string }[]).map((r) => r.name);
      return { uv: Number(uv), rooms: cols('rooms'), seats: cols('seats'), idx };
    } finally {
      db.close();
    }
  }

  it('v1 → v2 이전, 다시 열어도 그대로(멱등), 이전 좌석은 nonce 로 못 가져가고 새 좌석·방은 nonce 멱등', () => {
    dir = mkdtempSync(join(tmpdir(), 'cage-migrate-'));
    const file = join(dir, 'rooms.sqlite');
    const oldReceipt = writeV1Db(file);
    expect(inspect(file).uv).toBe(1);
    expect(inspect(file).seats).not.toContain('claim_nonce_hash');

    const clock = manualClock(1_700_000_001_000);
    let store = new SqliteStore(file);
    opened.push(store);
    const after = inspect(file);
    expect(after.uv).toBe(2);
    expect(after.rooms).toContain('claim_nonce_hash');
    expect(after.seats).toContain('claim_nonce_hash');
    expect(after.idx).toContain('rooms_by_claim_nonce');

    let svc = new RoomService(store, [makeSecretGame(GAME)], { now: clock });
    // 기존 데이터: 방·좌석(해시 null)·키·영수증 그대로
    const room = store.getRoomByCode(GAME, CODE)!;
    expect(room).toMatchObject({ roomId: ROOM_ID, version: 1, seed: 77 });
    expect(room.claimNonceHash ?? null).toBeNull();
    expect(store.getSeat(GAME, ROOM_ID, 'red')!.claimNonceHash ?? null).toBeNull();
    const back = svc.resume(GAME, ROOM_ID, 'red', RED_KEY);
    expect(back.view as SecretView).toMatchObject({ counter: 3, version: 1 });
    const red = { gameId: GAME, roomId: ROOM_ID, seatId: 'red' };
    expect(svc.handleCommand(red, env(ROOM_ID, 'old-1', 0, 'inc', { by: 3 })).receipt).toEqual({ ...oldReceipt, duplicate: true });
    // 이전 좌석은 어떤 nonce 로도 seat_taken
    expect(codeOf(() => svc.join(GAME, CODE, 'red', N1))).toBe('seat_taken');
    // 새 좌석: nonce 멱등
    const blueLost = svc.join(GAME, CODE, 'blue', N2);
    const blue = svc.join(GAME, CODE, 'blue', N2);
    expect(blue.reconnectKey).not.toBe(blueLost.reconnectKey);
    // 새 방: nonce 멱등
    const created = svc.createRoom(GAME, {}, N1);
    store.close();
    opened.splice(0);

    // 다시 열기(이미 v2): 오류 없이 그대로, nonce 해시도 남아 있어 재시작 뒤에도 재시도가 통한다
    store = new SqliteStore(file);
    opened.push(store);
    expect(inspect(file).uv).toBe(2);
    svc = new RoomService(store, [makeSecretGame(GAME)], { now: clock });
    expect(svc.resume(GAME, ROOM_ID, 'blue', blue.reconnectKey).seatId).toBe('blue');
    const blue2 = svc.join(GAME, CODE, 'blue', N2);
    expect(codeOf(() => svc.resume(GAME, ROOM_ID, 'blue', blue.reconnectKey))).toBe('bad_reconnect_key');
    expect(svc.resume(GAME, ROOM_ID, 'blue', blue2.reconnectKey).seatId).toBe('blue');
    expect(svc.createRoom(GAME, {}, N1)).toEqual(created);
    expect(svc.resume(GAME, ROOM_ID, 'red', RED_KEY).seatId).toBe('red');
  });

  it('이 서버보다 새 스키마(user_version 3)의 DB 는 열지 않는다', () => {
    dir = mkdtempSync(join(tmpdir(), 'cage-migrate-'));
    const file = join(dir, 'future.sqlite');
    const db = new DatabaseSync(file);
    db.exec('PRAGMA user_version = 3');
    db.close();
    expect(() => new SqliteStore(file)).toThrow(/새롭다/);
  });

  it('같은 파일 DB 를 쓰는 두 서비스(두 프로세스 흉내): 한쪽이 점유한 좌석을 다른 쪽에서 같은 nonce 로 재시도해도 키를 다시 받는다', () => {
    dir = mkdtempSync(join(tmpdir(), 'cage-migrate-'));
    const file = join(dir, 'shared.sqlite');
    const s1 = new SqliteStore(file);
    const s2 = new SqliteStore(file);
    opened.push(s1, s2);
    const svc1 = new RoomService(s1, [makeSecretGame(GAME)]);
    const svc2 = new RoomService(s2, [makeSecretGame(GAME)]);
    const { roomId, roomCode } = svc1.createRoom(GAME, {}, N1);
    expect(svc2.createRoom(GAME, {}, N1)).toEqual({ roomId, roomCode });
    const lost = svc1.join(GAME, roomCode, 'red', N2);
    const again = svc2.join(GAME, roomCode, 'red', N2);
    expect(codeOf(() => svc1.resume(GAME, roomId, 'red', lost.reconnectKey))).toBe('bad_reconnect_key');
    expect(svc1.resume(GAME, roomId, 'red', again.reconnectKey).seatId).toBe('red');
    expect(codeOf(() => svc2.join(GAME, roomCode, 'red'))).toBe('seat_taken');
  });
});
