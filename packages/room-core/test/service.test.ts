/**
 * RoomService + 저장소(Memory / SQLite) 단위 테스트 — 가짜 비밀 게임으로.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MemoryStore,
  ROOM_CODE_ALPHABET,
  RoomError,
  RoomService,
  SqliteStore,
  UUID_RE,
  hashReconnectKey,
  type CommandEnvelope,
  type RoomStore,
} from '../src/index.ts';
import { makeSecretGame, manualClock, secretFor, seqRandom, type SecretView } from './helpers/fakeGame.ts';

const GAME = 'test-secret';

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof RoomError) return e.code;
    throw e;
  }
  return undefined;
}

function env(roomId: string, commandId: string, expectedVersion: number, type: string, payload: unknown = {}, gameId = GAME): CommandEnvelope {
  return { gameId, roomId, commandId, expectedVersion, type, payload };
}

const stores: [string, () => RoomStore][] = [
  ['MemoryStore', () => new MemoryStore()],
  ['SqliteStore(:memory:)', () => new SqliteStore(':memory:')],
];

describe.each(stores)('RoomService · %s', (_name, makeStore) => {
  let store: RoomStore;
  const opened: RoomStore[] = [];
  afterEach(() => {
    for (const s of opened.splice(0)) s.close?.();
  });

  function setup(opts: { retentionMs?: number } = {}) {
    store = makeStore();
    opened.push(store);
    const clock = manualClock();
    const rand = seqRandom();
    const svc = new RoomService(store, [makeSecretGame(GAME, opts), makeSecretGame('other-game')], { now: clock, randomBytes: rand });
    return { svc, clock, rand, store };
  }

  it('방 생성: 5자 코드(지정 알파벳)·UUID·uint32 시드·버전 0 상태 저장', () => {
    const { svc, store } = setup();
    const r = svc.createRoom(GAME, { mode: 'hard' });
    expect(r.roomCode).toMatch(new RegExp(`^[${ROOM_CODE_ALPHABET}]{5}$`));
    expect(r.roomId).toMatch(UUID_RE);
    expect(r.claimed).toBeUndefined();
    const rec = store.getRoom(GAME, r.roomId)!;
    expect(rec.version).toBe(0);
    expect(rec.roomCode).toBe(r.roomCode);
    expect(Number.isInteger(rec.seed) && rec.seed >= 0 && rec.seed <= 0xffffffff).toBe(true);
    expect(rec.options).toEqual({ mode: 'hard' });
    expect(JSON.parse(rec.stateJson)).toMatchObject({ seed: rec.seed, mode: 'hard', counter: 0 });
    expect(store.getRoomByCode(GAME, r.roomCode)?.roomId).toBe(r.roomId);
  });

  it('방 생성: 같은 난수원이면 같은 시드·코드 (결정론 주입)', () => {
    const a = setup();
    const ra = a.svc.createRoom(GAME);
    const b = setup();
    const rb = b.svc.createRoom(GAME);
    expect(rb.roomCode).toBe(ra.roomCode);
    expect(b.store.getRoom(GAME, rb.roomId)!.seed).toBe(a.store.getRoom(GAME, ra.roomId)!.seed);
  });

  it('방 생성 오류: 모르는 게임 / 옵션 정규화 실패 / claimAll 형식', () => {
    const { svc } = setup();
    expect(codeOf(() => svc.createRoom('nope'))).toBe('unknown_game');
    expect(codeOf(() => svc.createRoom(GAME, { weird: 1 }))).toBe('bad_request');
    expect(codeOf(() => svc.createRoom(GAME, { claimAll: 'yes' }))).toBe('bad_request');
  });

  it('입장: 재접속 키 64자 hex 발급, 저장소엔 sha256 해시만', () => {
    const { svc, store } = setup();
    const { roomId, roomCode } = svc.createRoom(GAME);
    const j = svc.join(GAME, roomCode.toLowerCase(), 'red');
    expect(j).toMatchObject({ gameId: GAME, roomId, roomCode, seatId: 'red', version: 0 });
    expect(j.reconnectKey).toMatch(/^[0-9a-f]{64}$/);
    const seat = store.getSeat(GAME, roomId, 'red')!;
    expect(seat.keyHash).toBe(hashReconnectKey(j.reconnectKey));
    expect(seat.keyHash).not.toContain(j.reconnectKey);
    const view = j.view as SecretView;
    const seed = store.getRoom(GAME, roomId)!.seed;
    expect(view.mySecret).toBe(secretFor(seed, 'red'));
    expect(JSON.stringify(view)).not.toContain(secretFor(seed, 'blue'));
    expect(view.presence).toEqual({ red: { claimed: true, connected: false }, blue: { claimed: false, connected: false } });
  });

  it('입장 오류: 없는 코드 / 형식 틀린 코드 / 없는 좌석 / 이미 점유(방 코드는 소유권 아님)', () => {
    const { svc } = setup();
    const { roomCode } = svc.createRoom(GAME);
    expect(codeOf(() => svc.join(GAME, 'AAAAA', 'red'))).toBe('room_not_found');
    expect(codeOf(() => svc.join(GAME, '!!', 'red'))).toBe('room_not_found');
    expect(codeOf(() => svc.join(GAME, roomCode, 'green'))).toBe('seat_unknown');
    svc.join(GAME, roomCode, 'red');
    expect(codeOf(() => svc.join(GAME, roomCode, 'red'))).toBe('seat_taken');
    expect(codeOf(() => svc.join('nope', roomCode, 'red'))).toBe('unknown_game');
  });

  it('복귀: 맞는 키면 같은 좌석 최신 뷰, 틀린 키·남의 키·빈 좌석은 bad_reconnect_key', () => {
    const { svc } = setup();
    const { roomId, roomCode } = svc.createRoom(GAME);
    const red = svc.join(GAME, roomCode, 'red');
    const blue = svc.join(GAME, roomCode, 'blue');
    const sess = { gameId: GAME, roomId, seatId: 'red' };
    svc.handleCommand(sess, env(roomId, 'c1', 0, 'inc', { by: 3 }));
    const back = svc.resume(GAME, roomId, 'red', red.reconnectKey);
    expect(back).toMatchObject({ seatId: 'red', version: 1, roomCode, reconnectKey: red.reconnectKey });
    expect((back.view as SecretView).counter).toBe(3);
    expect(codeOf(() => svc.resume(GAME, roomId, 'red', 'f'.repeat(64)))).toBe('bad_reconnect_key');
    expect(codeOf(() => svc.resume(GAME, roomId, 'red', blue.reconnectKey))).toBe('bad_reconnect_key');
    expect(codeOf(() => svc.resume(GAME, roomId, 'red', ''))).toBe('bad_reconnect_key');
    expect(codeOf(() => svc.resume(GAME, roomId, 'red', 42 as unknown as string))).toBe('bad_reconnect_key');
    expect(codeOf(() => svc.resume(GAME, roomId, 'green', red.reconnectKey))).toBe('seat_unknown');
    expect(codeOf(() => svc.resume(GAME, '00000000-0000-4000-8000-000000000000', 'red', red.reconnectKey))).toBe('room_not_found');

    const { roomId: r2, roomCode: c2 } = svc.createRoom(GAME);
    svc.join(GAME, c2, 'blue');
    expect(codeOf(() => svc.resume(GAME, r2, 'red', red.reconnectKey))).toBe('bad_reconnect_key');
  });

  it('명령 커밋: 버전 +1, 영수증 committed + 사건, 발신 좌석 뷰', () => {
    const { svc, store } = setup();
    const { roomId, roomCode } = svc.createRoom(GAME);
    svc.join(GAME, roomCode, 'red');
    const out = svc.handleCommand({ gameId: GAME, roomId, seatId: 'red' }, env(roomId, 'c1', 0, 'inc', { by: 2 }));
    expect(out.committed).toBe(true);
    expect(out.version).toBe(1);
    expect(out.receipt).toEqual({ commandId: 'c1', seatId: 'red', type: 'inc', status: 'committed', version: 1, events: ['red 가 2 올렸다'] });
    expect((out.view as SecretView).counter).toBe(2);
    expect((out.view as SecretView).version).toBe(1);
    expect(store.getRoom(GAME, roomId)!.version).toBe(1);
    expect(store.getReceipt(GAME, roomId, 'red', 'c1')).toEqual(out.receipt);
  });

  it('중복 명령: 버전이 지난 뒤 재전송해도 처음 영수증(duplicate) — 버전 검사보다 먼저', () => {
    const { svc, store } = setup();
    const { roomId, roomCode } = svc.createRoom(GAME);
    svc.join(GAME, roomCode, 'red');
    svc.join(GAME, roomCode, 'blue');
    const red = { gameId: GAME, roomId, seatId: 'red' };
    const blue = { gameId: GAME, roomId, seatId: 'blue' };
    const first = svc.handleCommand(red, env(roomId, 'same', 0, 'inc', { by: 1 }));
    svc.handleCommand(blue, env(roomId, 'b1', 1, 'inc', { by: 5 }));
    svc.handleCommand(blue, env(roomId, 'b2', 2, 'inc', { by: 5 }));
    // 낡은 expectedVersion(0) 그대로 재전송 → stale 이 아니라 처음 영수증
    const again = svc.handleCommand(red, env(roomId, 'same', 0, 'inc', { by: 1 }));
    expect(again.committed).toBe(false);
    expect(again.receipt).toEqual({ ...first.receipt, duplicate: true });
    expect(again.receipt.version).toBe(1);
    expect(again.version).toBe(3);
    expect((again.view as SecretView).counter).toBe(11);
    expect(store.getRoom(GAME, roomId)!.version).toBe(3);
    // 저장본엔 duplicate 표시가 없다
    expect(store.getReceipt(GAME, roomId, 'red', 'same')!.duplicate).toBeUndefined();
    // 같은 commandId 라도 다른 좌석이면 별개 명령
    const blueSame = svc.handleCommand(blue, env(roomId, 'same', 3, 'inc', { by: 1 }));
    expect(blueSame.committed).toBe(true);
    expect(blueSame.receipt.duplicate).toBeUndefined();
  });

  it('버전 낡음: stale 영수증 + 그 좌석 최신 뷰, 상태 불변, 재전송도 같은 stale 영수증', () => {
    const { svc, store } = setup();
    const { roomId, roomCode } = svc.createRoom(GAME);
    svc.join(GAME, roomCode, 'red');
    svc.join(GAME, roomCode, 'blue');
    const red = { gameId: GAME, roomId, seatId: 'red' };
    const blue = { gameId: GAME, roomId, seatId: 'blue' };
    svc.handleCommand(blue, env(roomId, 'b1', 0, 'whisper', { text: '파랑의 쪽지' }));
    const before = store.getRoom(GAME, roomId)!;
    const out = svc.handleCommand(red, env(roomId, 'r1', 0, 'inc', { by: 4 }));
    expect(out.committed).toBe(false);
    expect(out.receipt.status).toBe('stale');
    expect(out.receipt.version).toBe(1);
    expect(out.receipt.error?.code).toBe('stale');
    expect(out.version).toBe(1);
    const v = out.view as SecretView;
    expect(v.seatId).toBe('red');
    expect(v.version).toBe(1);
    expect(v.counter).toBe(0);
    expect(JSON.stringify(v)).not.toContain('파랑의 쪽지');
    expect(store.getRoom(GAME, roomId)).toEqual(before);
    expect(store.getReceipt(GAME, roomId, 'red', 'r1')?.status).toBe('stale');
    const again = svc.handleCommand(red, env(roomId, 'r1', 1, 'inc', { by: 4 }));
    expect(again.receipt).toMatchObject({ status: 'stale', duplicate: true });
    expect(store.getRoom(GAME, roomId)!.version).toBe(1);
  });

  it('거부: rejected 영수증, 상태·버전 불변 / 어댑터 예외는 internal / 제자리 변경해도 저장본 안전', () => {
    const errors: unknown[] = [];
    store = makeStore();
    opened.push(store);
    const svc = new RoomService(store, [makeSecretGame(GAME)], {
      now: manualClock(),
      randomBytes: seqRandom(),
      onInternalError: (e) => errors.push(e),
    });
    const { roomId, roomCode } = svc.createRoom(GAME);
    svc.join(GAME, roomCode, 'red');
    const red = { gameId: GAME, roomId, seatId: 'red' };
    const before = store.getRoom(GAME, roomId)!;

    const bad = svc.handleCommand(red, env(roomId, 'x1', 0, 'inc', { by: 99 }));
    expect(bad.committed).toBe(false);
    expect(bad.receipt).toMatchObject({ status: 'rejected', version: 0, error: { code: 'invalid_payload', details: { by: 99 } } });
    expect(store.getRoom(GAME, roomId)).toEqual(before);

    const boom = svc.handleCommand(red, env(roomId, 'x2', 0, 'boom'));
    expect(boom.receipt).toMatchObject({ status: 'rejected', error: { code: 'internal' } });
    expect(errors).toHaveLength(1);

    const mut = svc.handleCommand(red, env(roomId, 'x3', 0, 'mutateThenReject'));
    expect(mut.receipt.status).toBe('rejected');
    expect((mut.view as SecretView).counter).toBe(0);
    expect(store.getRoom(GAME, roomId)).toEqual(before);

    // 거부 영수증도 재전송하면 그대로
    const again = svc.handleCommand(red, env(roomId, 'x1', 0, 'inc', { by: 1 }));
    expect(again.receipt).toMatchObject({ status: 'rejected', duplicate: true, error: { code: 'invalid_payload' } });
    expect(store.getRoom(GAME, roomId)!.version).toBe(0);
  });

  it('세션 확인: 다른 방 봉투는 wrong_room, 형식 오류는 bad_request', () => {
    const { svc } = setup();
    const a = svc.createRoom(GAME);
    const b = svc.createRoom(GAME);
    svc.join(GAME, a.roomCode, 'red');
    const red = { gameId: GAME, roomId: a.roomId, seatId: 'red' };
    expect(codeOf(() => svc.handleCommand(red, env(b.roomId, 'w1', 0, 'inc', { by: 1 })))).toBe('wrong_room');
    expect(codeOf(() => svc.handleCommand(red, env(a.roomId, 'w2', 0, 'inc', { by: 1 }, 'other-game')))).toBe('wrong_room');
    expect(codeOf(() => svc.handleCommand(red, env(a.roomId, '', 0, 'inc')))).toBe('bad_request');
    expect(codeOf(() => svc.handleCommand(red, env(a.roomId, 'w3', -1, 'inc')))).toBe('bad_request');
    expect(codeOf(() => svc.handleCommand(red, env(a.roomId, 'w4', 1.5, 'inc')))).toBe('bad_request');
    expect(codeOf(() => svc.handleCommand(red, { ...env(a.roomId, 'w5', 0, 'inc'), type: 7 as unknown as string }))).toBe('bad_request');
  });

  it('네임스페이스: 같은 방 코드·같은 roomId 라도 gameId 가 다르면 별개 방', () => {
    const { svc, rand, store } = setup();
    rand.reset(7);
    const a = svc.createRoom(GAME);
    rand.reset(7);
    const b = svc.createRoom('other-game');
    expect(b.roomCode).toBe(a.roomCode);
    expect(b.roomId).toBe(a.roomId);
    // 같은 게임 안에서는 코드 충돌 시 다른 코드를 뽑는다
    rand.reset(7);
    const c = svc.createRoom(GAME);
    expect(c.roomCode).not.toBe(a.roomCode);

    svc.join(GAME, a.roomCode, 'red');
    // 다른 게임의 같은 코드 좌석은 비어 있다
    const ob = svc.join('other-game', a.roomCode, 'red');
    expect(ob.roomId).toBe(b.roomId);
    svc.handleCommand({ gameId: GAME, roomId: a.roomId, seatId: 'red' }, env(a.roomId, 'n1', 0, 'inc', { by: 7 }));
    expect(store.getRoom(GAME, a.roomId)!.version).toBe(1);
    expect(store.getRoom('other-game', b.roomId)!.version).toBe(0);
    expect(store.getReceipt('other-game', b.roomId, 'red', 'n1')).toBeNull();
    // 다른 게임 세션의 같은 commandId 는 중복이 아니다
    const ox = svc.handleCommand({ gameId: 'other-game', roomId: b.roomId, seatId: 'red' }, env(b.roomId, 'n1', 0, 'inc', { by: 1 }, 'other-game'));
    expect(ox.committed).toBe(true);
    expect(svc.presence(GAME, a.roomId).red.claimed).toBe(true);
    expect(svc.presence('other-game', b.roomId).red.claimed).toBe(true);
    expect(svc.presence('other-game', b.roomId).blue.claimed).toBe(false);
  });

  it('claimAll: 모든 좌석을 즉시 점유해 JoinResult[] 반환', () => {
    const { svc } = setup();
    const r = svc.createRoom(GAME, { claimAll: true });
    expect(r.claimed).toHaveLength(2);
    const seats = r.claimed!.map((c) => c.seatId).sort();
    expect(seats).toEqual(['blue', 'red']);
    for (const c of r.claimed!) {
      expect(c).toMatchObject({ gameId: GAME, roomId: r.roomId, roomCode: r.roomCode, version: 0 });
      expect((c.view as SecretView).seatId).toBe(c.seatId);
      const back = svc.resume(GAME, r.roomId, c.seatId, c.reconnectKey);
      expect(back.seatId).toBe(c.seatId);
    }
    expect(r.claimed![0]!.reconnectKey).not.toBe(r.claimed![1]!.reconnectKey);
    expect(codeOf(() => svc.join(GAME, r.roomCode, 'red'))).toBe('seat_taken');
    expect(svc.presence(GAME, r.roomId)).toEqual({ red: { claimed: true, connected: false }, blue: { claimed: true, connected: false } });
  });

  it('보관 기한: retentionMs 가 지나면 room_expired (중복 영수증 조회는 그대로)', () => {
    const { svc, clock, store } = setup({ retentionMs: 60_000 });
    const { roomId, roomCode } = svc.createRoom(GAME);
    const rec = store.getRoom(GAME, roomId)!;
    expect(rec.expiresAt).toBe(rec.createdAt + 60_000);
    const red = svc.join(GAME, roomCode, 'red');
    const sess = { gameId: GAME, roomId, seatId: 'red' };
    svc.handleCommand(sess, env(roomId, 'e1', 0, 'inc', { by: 1 }));
    clock.advance(60_000);
    expect(codeOf(() => svc.join(GAME, roomCode, 'blue'))).toBe('room_expired');
    expect(codeOf(() => svc.resume(GAME, roomId, 'red', red.reconnectKey))).toBe('room_expired');
    expect(codeOf(() => svc.handleCommand(sess, env(roomId, 'e2', 1, 'inc', { by: 1 })))).toBe('room_expired');
    expect(svc.handleCommand(sess, env(roomId, 'e1', 0, 'inc', { by: 1 })).receipt.duplicate).toBe(true);
    // 기한 없는 게임
    const other = svc.createRoom('other-game');
    expect(store.getRoom('other-game', other.roomId)!.expiresAt).toBeNull();
    clock.advance(10 ** 12);
    expect(() => svc.join('other-game', other.roomCode, 'red')).not.toThrow();
  });

  it('presence: 좌석별 연결 수를 세어 하나라도 남으면 connected', () => {
    const { svc } = setup();
    const { roomId, roomCode } = svc.createRoom(GAME);
    svc.join(GAME, roomCode, 'red');
    const red = { gameId: GAME, roomId, seatId: 'red' };
    svc.setConnected(red, true);
    svc.setConnected(red, true);
    expect(svc.presence(GAME, roomId).red).toEqual({ claimed: true, connected: true });
    svc.setConnected(red, false);
    expect(svc.presence(GAME, roomId).red.connected).toBe(true);
    svc.setConnected(red, false);
    expect(svc.presence(GAME, roomId).red.connected).toBe(false);
    svc.setConnected(red, false); // 남는 false 는 무시
    svc.setConnected(red, true);
    expect(svc.presence(GAME, roomId).red.connected).toBe(true);
    expect((svc.viewFor(red).view as SecretView).presence.red!.connected).toBe(true);
    expect(codeOf(() => svc.presence(GAME, '00000000-0000-4000-8000-000000000000'))).toBe('room_not_found');
  });

  it('저장소 CAS: 버전이 다르면 commit 이 false 이고 아무것도 바뀌지 않는다', () => {
    const { svc, store } = setup();
    const { roomId } = svc.createRoom(GAME);
    const before = store.getRoom(GAME, roomId)!;
    const receipt = { commandId: 'cas', seatId: 'red', type: 'inc', status: 'committed' as const, version: 6 };
    expect(store.commit({ gameId: GAME, roomId, expectedVersion: 5, nextVersion: 6, stateJson: '{}', receipt, now: 1 })).toBe(false);
    expect(store.getRoom(GAME, roomId)).toEqual(before);
    expect(store.getReceipt(GAME, roomId, 'red', 'cas')).toBeNull();
    expect(store.commit({ gameId: 'other-game', roomId, expectedVersion: 0, nextVersion: 1, stateJson: '{}', receipt, now: 1 })).toBe(false);
    const ok = store.commit({ gameId: GAME, roomId, expectedVersion: 0, nextVersion: 1, stateJson: '{"x":1}', receipt: { ...receipt, version: 1 }, now: 2 });
    expect(ok).toBe(true);
    expect(store.getRoom(GAME, roomId)).toMatchObject({ version: 1, stateJson: '{"x":1}', updatedAt: 2 });
    // 같은 영수증으로 다시 커밋할 수 없다
    expect(store.commit({ gameId: GAME, roomId, expectedVersion: 1, nextVersion: 2, stateJson: '{}', receipt, now: 3 })).toBe(false);
    expect(store.getRoom(GAME, roomId)!.version).toBe(1);
  });

  it('저장소: 좌석 점유는 한 번만, 없는 방 좌석은 점유 불가, 처음 영수증이 이긴다', () => {
    const { svc, store } = setup();
    const { roomId } = svc.createRoom(GAME);
    const seat = { gameId: GAME, roomId, seatId: 'red', keyHash: 'aa', claimedAt: 1 };
    expect(store.claimSeat(seat)).toBe(true);
    expect(store.claimSeat({ ...seat, keyHash: 'bb' })).toBe(false);
    expect(store.getSeat(GAME, roomId, 'red')!.keyHash).toBe('aa');
    expect(store.claimSeat({ ...seat, gameId: 'other-game' })).toBe(false);
    expect(store.listSeats(GAME, roomId).map((s) => s.seatId)).toEqual(['red']);
    store.putReceipt(GAME, roomId, { commandId: 'p', seatId: 'red', type: 't', status: 'rejected', version: 0 });
    store.putReceipt(GAME, roomId, { commandId: 'p', seatId: 'red', type: 't', status: 'stale', version: 9 });
    expect(store.getReceipt(GAME, roomId, 'red', 'p')).toMatchObject({ status: 'rejected', version: 0 });
  });
});

describe('SqliteStore 파일 DB', () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('재시작 후 방·좌석·버전·영수증이 복원되고 재접속 키·중복 영수증이 그대로 통한다', () => {
    dir = mkdtempSync(join(tmpdir(), 'cage-room-'));
    const file = join(dir, 'nested', 'rooms.sqlite');
    const clock = manualClock();
    let store = new SqliteStore(file);
    let svc = new RoomService(store, [makeSecretGame(GAME)], { now: clock });
    const created = svc.createRoom(GAME, { claimAll: true, mode: 'hard' });
    const red = created.claimed!.find((c) => c.seatId === 'red')!;
    const sess = { gameId: GAME, roomId: created.roomId, seatId: 'red' };
    const first = svc.handleCommand(sess, env(created.roomId, 'k1', 0, 'inc', { by: 6 }));
    svc.handleCommand(sess, env(created.roomId, 'k2', 1, 'whisper', { text: '빨강 쪽지' }));
    svc.handleCommand(sess, env(created.roomId, 'k3', 0, 'inc', { by: 1 })); // stale
    store.close();

    store = new SqliteStore(file);
    svc = new RoomService(store, [makeSecretGame(GAME)], { now: clock });
    try {
      const back = svc.resume(GAME, created.roomId, 'red', red.reconnectKey);
      expect(back.version).toBe(2);
      expect(back.roomCode).toBe(created.roomCode);
      expect(back.view as SecretView).toMatchObject({ counter: 6, myNote: '빨강 쪽지', mode: 'hard' });
      const dup = svc.handleCommand(sess, env(created.roomId, 'k1', 2, 'inc', { by: 6 }));
      expect(dup.receipt).toEqual({ ...first.receipt, duplicate: true });
      expect(svc.handleCommand(sess, env(created.roomId, 'k3', 2, 'inc', { by: 1 })).receipt).toMatchObject({ status: 'stale', duplicate: true });
      expect(svc.presence(GAME, created.roomId)).toEqual({ red: { claimed: true, connected: false }, blue: { claimed: true, connected: false } });
      expect(codeOf(() => svc.join(GAME, created.roomCode, 'blue'))).toBe('seat_taken');
      const next = svc.handleCommand(sess, env(created.roomId, 'k4', 2, 'inc', { by: 1 }));
      expect(next).toMatchObject({ committed: true, version: 3 });
    } finally {
      store.close();
    }
  });

  it('purgeExpired: 기한이 지난 방과 좌석·영수증을 지운다', () => {
    const store = new SqliteStore(':memory:');
    const clock = manualClock();
    const svc = new RoomService(store, [makeSecretGame(GAME, { retentionMs: 1000 })], { now: clock });
    const a = svc.createRoom(GAME, { claimAll: true });
    clock.advance(5000);
    const b = svc.createRoom(GAME);
    expect(store.purgeExpired(clock())).toBe(1);
    expect(store.getRoom(GAME, a.roomId)).toBeNull();
    expect(store.listSeats(GAME, a.roomId)).toEqual([]);
    expect(store.getRoom(GAME, b.roomId)).not.toBeNull();
    store.close();

    const mem = new MemoryStore();
    const svc2 = new RoomService(mem, [makeSecretGame(GAME, { retentionMs: 1000 })], { now: clock });
    const c = svc2.createRoom(GAME, { claimAll: true });
    clock.advance(5000);
    expect(mem.purgeExpired(clock())).toBe(1);
    expect(mem.getRoomByCode(GAME, c.roomCode)).toBeNull();
    expect(mem.listSeats(GAME, c.roomId)).toEqual([]);
  });
});

describe('RoomService 생성자', () => {
  it('같은 gameId 어댑터 둘·좌석 없는 어댑터는 거절', () => {
    const store = new MemoryStore();
    expect(() => new RoomService(store, [makeSecretGame('x'), makeSecretGame('x')])).toThrow();
    expect(() => new RoomService(store, [{ ...makeSecretGame('y'), seats: [] }])).toThrow();
  });

  it('입장 뷰 투영이 실패하면 internal 이고 좌석은 점유되지 않는다(키 없이 잠기지 않음)', () => {
    let broken = true;
    const base = makeSecretGame(GAME);
    const flaky = {
      ...base,
      view: (...args: Parameters<typeof base.view>) => {
        if (broken) throw new Error('뷰 고장');
        return base.view(...args);
      },
    };
    const store = new MemoryStore();
    const svc = new RoomService(store, [flaky], { now: manualClock(), randomBytes: seqRandom() });
    const r = svc.createRoom(GAME);
    expect(codeOf(() => svc.join(GAME, r.roomCode, 'red'))).toBe('internal');
    expect(store.getSeat(GAME, r.roomId, 'red')).toBeNull();
    broken = false;
    const j = svc.join(GAME, r.roomCode, 'red');
    expect((j.view as SecretView).presence.red).toEqual({ claimed: true, connected: false });
  });

  it('기본 난수원(node:crypto)으로도 생성·입장·복귀가 된다', () => {
    const svc = new RoomService(new MemoryStore(), [makeSecretGame(GAME)]);
    const r = svc.createRoom(GAME);
    const j = svc.join(GAME, r.roomCode, 'blue');
    expect(svc.resume(GAME, r.roomId, 'blue', j.reconnectKey).seatId).toBe('blue');
  });
});
