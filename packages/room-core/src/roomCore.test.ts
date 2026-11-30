/**
 * room-core 단위 테스트(게임과 무관한 가짜 '카운터' 어댑터 사용).
 */
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_COMMANDS_PER_SEAT, RoomError, type CommandOutcome, type GameAdapter, type Requester } from './contracts.ts';
import { DEFAULT_CODE_ALPHABET, generateCode, normalizeCode } from './codes.ts';
import { keyMatches } from './keys.ts';
import { createRoomCore, type RoomCore } from './roomCore.ts';

class Clock {
  t = 1_000_000;
  now() {
    return this.t;
  }
}

interface CounterView {
  seat: string;
  value: number;
  version: number;
}

/** 테스트 제어용 스위치 */
const ctl = { throwOnHandle: false, lastRequester: undefined as Requester | null | undefined, isClosedCalls: 0 };

function counterAdapter(gameId = 'counter'): GameAdapter<CounterView, { value: number }> {
  const t = `cnt_${gameId.replace(/\W/g, '')}`;
  return {
    gameId,
    seatIds: ['X', 'Y'],
    migrate(db) {
      db.exec(`CREATE TABLE IF NOT EXISTS ${t} (room_id TEXT PRIMARY KEY, value INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0,
               mark_change INTEGER NOT NULL DEFAULT 0, mark_purge INTEGER NOT NULL DEFAULT 0, mark_close INTEGER NOT NULL DEFAULT 0,
               joined TEXT NOT NULL DEFAULT '')`);
    },
    initRoom(tx, meta, options, _now, requester) {
      ctl.lastRequester = requester;
      const o = (options ?? {}) as { fail?: boolean; boom?: boolean; touch?: string };
      if (o.boom) throw new Error('init boom');
      tx.db.prepare(`INSERT INTO ${t} (room_id, value) VALUES (?, 0)`).run(meta.roomId);
      if (o.fail) return { ok: false, code: 'NOPE', message: '안 돼요' };
      if (o.touch) return { ok: true, changedRooms: [o.touch] };
      return { ok: true };
    },
    canJoin(tx, meta) {
      const r = tx.db.prepare(`SELECT closed FROM ${t} WHERE room_id = ?`).get(meta.roomId);
      return Number(r?.closed) === 1 ? { ok: false, code: 'CLOSED_ROOM', message: '닫힌 방' } : { ok: true };
    },
    onSeatJoined(tx, meta, seatId) {
      tx.db.prepare(`UPDATE ${t} SET joined = joined || ? WHERE room_id = ?`).run(seatId, meta.roomId);
    },
    requiresFreshVersion(type) {
      return type === 'inc' || type === 'writeThenReject';
    },
    // 4단계(9.1 S10): 닫힌 방 판정
    isClosed(tx, meta) {
      ctl.isClosedCalls += 1;
      return Number(tx.db.prepare(`SELECT closed FROM ${t} WHERE room_id = ?`).get(meta.roomId)?.closed) === 1;
    },
    handle(tx, ctx, type) {
      const db = tx.db;
      const id = ctx.meta.roomId;
      switch (type) {
        case 'inc':
        case 'incNoBump':
        case 'incLoose': {
          if (ctl.throwOnHandle) {
            db.prepare(`UPDATE ${t} SET value = value + 1000 WHERE room_id = ?`).run(id);
            throw new Error('handle boom');
          }
          db.prepare(`UPDATE ${t} SET value = value + 1 WHERE room_id = ?`).run(id);
          const v = Number(db.prepare(`SELECT value FROM ${t} WHERE room_id = ?`).get(id)?.value);
          return type === 'incNoBump' ? { kind: 'commit', receipt: { value: v }, bumpVersion: false } : { kind: 'commit', receipt: { value: v } };
        }
        case 'writeThenReject':
          db.prepare(`UPDATE ${t} SET value = 999 WHERE room_id = ?`).run(id);
          return { kind: 'reject', code: 'NO_THANKS', message: '거절', detail: { why: 'test' } };
        case 'close':
          db.prepare(`UPDATE ${t} SET closed = 1 WHERE room_id = ?`).run(id);
          // 4단계(9.1 S2): 방을 닫는 명령은 closesRoom
          return { kind: 'commit', receipt: { value: -1 }, closesRoom: true };
        case 'markClose':
          db.prepare(`UPDATE ${t} SET mark_close = 1 WHERE room_id = ?`).run(id);
          return { kind: 'commit', receipt: { value: -2 }, bumpVersion: false };
        case 'rejectWithDetail':
          return { kind: 'reject', code: 'NO_THANKS', message: '거절', detail: { secret: 'detail-bytes' } };
        case 'markChange':
          db.prepare(`UPDATE ${t} SET mark_change = 1 WHERE room_id = ?`).run(id);
          return { kind: 'commit', receipt: { value: -1 }, bumpVersion: false };
        case 'markPurge':
          db.prepare(`UPDATE ${t} SET mark_purge = 1 WHERE room_id = ?`).run(id);
          return { kind: 'commit', receipt: { value: -1 }, bumpVersion: false };
        default:
          return { kind: 'reject', code: 'UNKNOWN', message: '모름' };
      }
    },
    view(db, meta, seatId) {
      const r = db.prepare(`SELECT value FROM ${t} WHERE room_id = ?`).get(meta.roomId);
      return { seat: seatId, value: Number(r?.value), version: meta.version };
    },
    tick(tx) {
      const changed = tx.db
        .prepare(`SELECT room_id FROM ${t} WHERE mark_change = 1`)
        .all()
        .map((r) => String(r.room_id));
      tx.db.prepare(`UPDATE ${t} SET mark_change = 0`).run();
      const purge = tx.db
        .prepare(`SELECT room_id FROM ${t} WHERE mark_purge = 1`)
        .all()
        .map((r) => String(r.room_id));
      // 4단계(9.1 S2): tick이 닫은 방
      const closed = tx.db
        .prepare(`SELECT room_id FROM ${t} WHERE mark_close = 1`)
        .all()
        .map((r) => String(r.room_id));
      tx.db.prepare(`UPDATE ${t} SET closed = 1, mark_close = 0 WHERE mark_close = 1`).run();
      return { changed: [...changed, ...closed], purge, closed };
    },
    purgeRoom(tx, roomId) {
      tx.db.prepare(`DELETE FROM ${t} WHERE room_id = ?`).run(roomId);
    },
  };
}

let db: DatabaseSync;
let clock: Clock;
let core: RoomCore;
let events: Array<[string, string]>;

function count(table: string, where = '', ...args: Array<string | number>): number {
  return Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get(...args)?.n);
}

function value(roomId: string): number {
  return Number(db.prepare('SELECT value FROM cnt_counter WHERE room_id = ?').get(roomId)?.value);
}

function env(roomId: string, commandId: string, expectedVersion: number, type = 'inc', payload: unknown = {}) {
  return { gameId: 'counter', roomId, commandId, expectedVersion, type, payload };
}

function expectRoomError(fn: () => unknown, code: string): RoomError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(RoomError);
    expect((e as RoomError).code).toBe(code);
    return e as RoomError;
  }
  throw new Error(`RoomError(${code})가 나지 않음`);
}

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  clock = new Clock();
  core = createRoomCore({ db, clock });
  core.register(counterAdapter());
  events = [];
  core.onRoomChanged((g, r) => events.push([g, r]));
  ctl.throwOnHandle = false;
  ctl.lastRequester = undefined;
  ctl.isClosedCalls = 0;
});

describe('코드·키 발급', () => {
  it('코드는 혼동 문자 없는 6자, roomId 128비트 이상, reconnectKey 256비트 base64url, 해시만 저장', () => {
    const r = core.create('counter', {}, null);
    expect(r.seatId).toBe('X');
    expect(r.version).toBe(1);
    const meta = db.prepare('SELECT code FROM core_rooms WHERE room_id = ?').get(r.roomId);
    const code = String(meta?.code);
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    expect(code).not.toMatch(/[01ILO]/);
    expect(Buffer.from(r.roomId, 'base64url').length).toBeGreaterThanOrEqual(16);
    expect(r.reconnectKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(r.reconnectKey, 'base64url').length).toBe(32);
    const seat = db.prepare('SELECT key_hash FROM core_seats WHERE room_id = ?').get(r.roomId);
    expect(String(seat?.key_hash)).toBe(createHash('sha256').update(r.reconnectKey).digest('hex'));
    // 원문 키는 DB 어디에도 없다
    for (const t of ['core_rooms', 'core_seats', 'core_commands']) {
      const dump = JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all());
      expect(dump.includes(r.reconnectKey)).toBe(false);
    }
    expect(keyMatches(String(seat?.key_hash), r.reconnectKey)).toBe(true);
    expect(keyMatches(String(seat?.key_hash), r.reconnectKey + 'x')).toBe(false);
  });

  it('코드 생성은 알파벳만 쓰고 정규화는 소문자·공백·하이픈을 받아 준다', () => {
    let i = 0;
    const rnd = (n: number) => Uint8Array.from({ length: n }, () => (i++ * 37) % 256);
    for (let k = 0; k < 200; k++) {
      const c = generateCode(rnd);
      expect(c).toHaveLength(6);
      for (const ch of c) expect(DEFAULT_CODE_ALPHABET.includes(ch)).toBe(true);
    }
    expect(normalizeCode(' k7q-x2m ')).toBe('K7QX2M');
    expect(normalizeCode('K7QX2')).toBeNull();
    expect(normalizeCode('K7QX2O')).toBeNull(); // O는 알파벳에 없음
    expect(normalizeCode(123)).toBeNull();
  });

  it('코드는 게임별 네임스페이스에서 유일하다(다른 게임은 같은 코드 가능)', () => {
    let n = 0;
    // 코드 요청(12바이트)은 항상 0 → 'AAAAAA', 그 밖(방 ID·키)은 매번 다른 바이트
    const rnd = (size: number) =>
      size === 12 ? new Uint8Array(12) : Uint8Array.from({ length: size }, (_, k) => (n++ * 131 + k * 7) % 256);
    const db2 = new DatabaseSync(':memory:');
    const c2 = createRoomCore({ db: db2, clock, random: rnd });
    c2.register(counterAdapter('counter'));
    c2.register(counterAdapter('other'));
    c2.create('counter', {}, null);
    c2.create('other', {}, null);
    const codes = db2.prepare('SELECT game_id, code FROM core_rooms ORDER BY game_id').all();
    expect(codes.map((r) => r.code)).toEqual(['AAAAAA', 'AAAAAA']);
    // 같은 게임에서 코드가 고갈되면 INTERNAL(중복 발급하지 않음)
    expectRoomError(() => c2.create('counter', {}, null), 'INTERNAL');
    expect(Number(db2.prepare("SELECT COUNT(*) AS n FROM core_rooms WHERE game_id = 'counter'").get()?.n)).toBe(1);
  });

  it('많이 만들어도 코드가 겹치지 않는다', () => {
    const codes = new Set<string>();
    for (let k = 0; k < 300; k++) {
      const r = core.create('counter', {}, null);
      codes.add(String(db.prepare('SELECT code FROM core_rooms WHERE room_id = ?').get(r.roomId)?.code));
    }
    expect(codes.size).toBe(300);
  });
});

describe('입장·복귀', () => {
  it('빈 좌석에만 앉고 꽉 차면 ROOM_FULL, 입장은 버전+1과 알림', () => {
    const a = core.create('counter', {}, null);
    const code = String(db.prepare('SELECT code FROM core_rooms WHERE room_id = ?').get(a.roomId)?.code);
    events.length = 0;
    const b = core.join('counter', code.toLowerCase());
    expect(b.seatId).toBe('Y');
    expect(b.roomId).toBe(a.roomId);
    expect(b.version).toBe(2);
    expect(b.reconnectKey).not.toBe(a.reconnectKey);
    expect(events).toEqual([['counter', a.roomId]]);
    expectRoomError(() => core.join('counter', code), 'ROOM_FULL');
    expectRoomError(() => core.join('counter', 'ZZZZZZ'), 'ROOM_NOT_FOUND');
    expectRoomError(() => core.join('counter', '이상한코드'), 'ROOM_NOT_FOUND');
    expectRoomError(() => core.join('nope', code), 'UNKNOWN_GAME');
  });

  it('어댑터 canJoin 거절은 그 코드로, 아무것도 쓰지 않는다', () => {
    const a = core.create('counter', {}, null);
    core.command({ gameId: 'counter', roomId: a.roomId, seatId: 'X' }, env(a.roomId, 'c1', 1, 'close'));
    const code = String(db.prepare('SELECT code FROM core_rooms WHERE room_id = ?').get(a.roomId)?.code);
    expectRoomError(() => core.join('counter', code), 'CLOSED_ROOM');
    expect(count('core_seats')).toBe(1);
  });

  it('resume: 키 검증, 같은 좌석 최신 뷰, 같은 키 반환', () => {
    const a = core.create('counter', {}, null);
    const code = String(db.prepare('SELECT code FROM core_rooms WHERE room_id = ?').get(a.roomId)?.code);
    const b = core.join('counter', code);
    core.command({ gameId: 'counter', roomId: a.roomId, seatId: 'X' }, env(a.roomId, 'c1', 2));
    const ra = core.resume('counter', a.roomId, a.reconnectKey);
    expect(ra.seatId).toBe('X');
    expect(ra.reconnectKey).toBe(a.reconnectKey);
    expect(ra.version).toBe(3);
    expect(ra.view).toEqual({ seat: 'X', value: 1, version: 3 });
    const rb = core.resume('counter', a.roomId, b.reconnectKey);
    expect(rb.seatId).toBe('Y');
    expectRoomError(() => core.resume('counter', a.roomId, a.reconnectKey.slice(0, -2) + 'AA'), 'BAD_KEY');
    expectRoomError(() => core.resume('counter', a.roomId, 'x'), 'BAD_KEY');
    expectRoomError(() => core.resume('counter', 'AAAAAAAAAAAAAAAAAAAAAAAA', a.reconnectKey), 'ROOM_NOT_FOUND');
  });

  it('create의 requester는 실제 좌석일 때만 어댑터에 전달되고, changedRooms는 알림된다', () => {
    const a = core.create('counter', {}, null);
    const req = { gameId: 'counter', roomId: a.roomId, seatId: 'X' };
    events.length = 0;
    core.create('counter', { touch: a.roomId }, req);
    expect(ctl.lastRequester).toEqual(req);
    expect(events).toEqual([['counter', a.roomId]]);
    core.create('counter', {}, { gameId: 'counter', roomId: a.roomId, seatId: 'Y' }); // 앉지 않은 좌석
    expect(ctl.lastRequester).toBeNull();
    core.create('counter', {}, { gameId: 'counter', roomId: 'nope-nope-nope', seatId: 'X' });
    expect(ctl.lastRequester).toBeNull();
  });

  it('initRoom 거절·예외는 전체 롤백', () => {
    expectRoomError(() => core.create('counter', { fail: true }, null), 'NOPE');
    expectRoomError(() => core.create('counter', { boom: true }, null), 'INTERNAL');
    expect(count('core_rooms')).toBe(0);
    expect(count('core_seats')).toBe(0);
    expect(count('cnt_counter')).toBe(0);
  });
});

describe('명령 처리', () => {
  let roomId: string;
  let X: Requester;
  let Y: Requester;
  beforeEach(() => {
    const a = core.create('counter', {}, null);
    roomId = a.roomId;
    const code = String(db.prepare('SELECT code FROM core_rooms WHERE room_id = ?').get(roomId)?.code);
    core.join('counter', code);
    X = { gameId: 'counter', roomId, seatId: 'X' };
    Y = { gameId: 'counter', roomId, seatId: 'Y' };
    events.length = 0;
  });

  it('봉투 검증: WRONG_ROOM, commandId 형식, expectedVersion 정수', () => {
    expectRoomError(() => core.command(X, { ...env(roomId, 'c1', 2), roomId: 'other-room-id' }), 'WRONG_ROOM');
    expectRoomError(() => core.command(X, { ...env(roomId, 'c1', 2), gameId: 'other' }), 'WRONG_ROOM');
    for (const bad of ['', 'a b', '한글', 'x'.repeat(65), 'a/b']) {
      expectRoomError(() => core.command(X, env(roomId, bad, 2)), 'BAD_REQUEST');
    }
    expectRoomError(() => core.command(X, env(roomId, 'c1', 1.5)), 'BAD_REQUEST');
    expectRoomError(() => core.command(X, env(roomId, 'c1', '2' as unknown as number)), 'BAD_REQUEST');
    expectRoomError(() => core.command({ ...X, gameId: 'nope' }, { ...env(roomId, 'c1', 2), gameId: 'nope' }), 'UNKNOWN_GAME');
    // 앉지 않은 좌석 이름으로는 처리하지 않는다
    expectRoomError(() => core.command({ ...X, seatId: 'Z' }, env(roomId, 'c1', 2)), 'WRONG_ROOM');
    expect(count('core_commands')).toBe(0);
    expect('x'.repeat(64)).toHaveLength(64);
    expect(core.command(X, env(roomId, 'x'.repeat(64), 2)).outcome.status).toBe('accepted');
  });

  it('수락: 버전+1, 결과 저장, 알림, 최신 뷰', () => {
    const r = core.command(X, env(roomId, 'c1', 2));
    expect(r.duplicate).toBe(false);
    expect(r.outcome).toMatchObject({ commandId: 'c1', type: 'inc', status: 'accepted', receipt: { value: 1 }, versionAfter: 3, at: clock.t });
    expect(r.version).toBe(3);
    expect(r.view).toEqual({ seat: 'X', value: 1, version: 3 });
    expect(events).toEqual([['counter', roomId]]);
    expect(count('core_commands')).toBe(1);
  });

  it('중복 재전송은 버전 검사보다 먼저: 오래된 expectedVersion이어도 처음 결과 그대로, 두 번 적용 안 함', () => {
    const first = core.command(X, env(roomId, 'c1', 2));
    core.command(Y, env(roomId, 'y1', 3)); // 버전 4
    events.length = 0;
    clock.t += 5000;
    const dup = core.command(X, env(roomId, 'c1', 2));
    expect(dup.duplicate).toBe(true);
    expect(dup.outcome).toEqual(first.outcome);
    expect(dup.version).toBe(4);
    expect(dup.view).toEqual({ seat: 'X', value: 2, version: 4 });
    expect(value(roomId)).toBe(2);
    expect(events).toEqual([]);
    // 좌석이 다르면 같은 commandId라도 별개 명령
    const other = core.command(Y, env(roomId, 'c1', 4));
    expect(other.duplicate).toBe(false);
    expect(value(roomId)).toBe(3);
  });

  it('STALE_VERSION 거절 + 최신 뷰, 상태 무변경, 거절도 최종 결과로 저장', () => {
    const r = core.command(X, env(roomId, 'c1', 1));
    expect(r.outcome.status).toBe('rejected');
    expect(r.outcome.code).toBe('STALE_VERSION');
    expect(r.outcome.message).toBeTruthy();
    expect(r.outcome.versionAfter).toBe(2);
    expect(r.version).toBe(2);
    expect(r.view).toEqual({ seat: 'X', value: 0, version: 2 });
    expect(value(roomId)).toBe(0);
    expect(events).toEqual([]);
    // 같은 commandId로 올바른 버전을 보내도 처음 거절이 그대로(새 commandId로 다시 시도해야 함)
    const again = core.command(X, env(roomId, 'c1', 2));
    expect(again.duplicate).toBe(true);
    expect(again.outcome.code).toBe('STALE_VERSION');
    expect(value(roomId)).toBe(0);
    expect(core.command(X, env(roomId, 'c2', 2)).outcome.status).toBe('accepted');
  });

  it('버전 검사가 필요 없는 명령은 오래된 버전으로도 처리, bumpVersion:false는 버전 유지·알림', () => {
    const r = core.command(X, env(roomId, 'n1', 0, 'incNoBump'));
    expect(r.outcome.status).toBe('accepted');
    expect(r.version).toBe(2);
    expect(r.outcome.versionAfter).toBe(2);
    expect(events).toEqual([['counter', roomId]]);
    const r2 = core.command(X, env(roomId, 'n2', 0, 'incLoose'));
    expect(r2.version).toBe(3);
  });

  it('어댑터 거절은 SAVEPOINT로 되돌린다(쓰기 흔적 없음), 거절 결과는 저장', () => {
    const r = core.command(X, env(roomId, 'w1', 2, 'writeThenReject'));
    expect(r.outcome).toMatchObject({ status: 'rejected', code: 'NO_THANKS', detail: { why: 'test' }, versionAfter: 2 });
    expect(value(roomId)).toBe(0);
    expect(count('core_commands')).toBe(1);
    expect(events).toEqual([]);
  });

  it('어댑터 예외: 전체 롤백, 저장 안 함, RoomError(INTERNAL). 같은 commandId로 다시 보내면 새로 처리', () => {
    ctl.throwOnHandle = true;
    expectRoomError(() => core.command(X, env(roomId, 'e1', 2)), 'INTERNAL');
    expect(value(roomId)).toBe(0);
    expect(count('core_commands')).toBe(0);
    expect(Number(db.prepare('SELECT version FROM core_rooms').get()?.version)).toBe(2);
    expect(events).toEqual([]);
    ctl.throwOnHandle = false;
    const r = core.command(X, env(roomId, 'e1', 2));
    expect(r.duplicate).toBe(false);
    expect(r.outcome.status).toBe('accepted');
    expect(value(roomId)).toBe(1);
    // 트랜잭션이 남아 있지 않다
    expect(db.isTransaction).toBe(false);
  });

  it('같은 버전으로 두 좌석이 동시에 보내면 먼저 커밋된 하나만 수락', () => {
    const a = core.command(X, env(roomId, 'x1', 2));
    const b = core.command(Y, env(roomId, 'y1', 2));
    expect(a.outcome.status).toBe('accepted');
    expect(b.outcome.code).toBe('STALE_VERSION');
    expect(value(roomId)).toBe(1);
  });

  it('tick: changed는 버전+1·좌석 목록·알림, purge는 게임·core 행 삭제·알림, 이후 명령은 view null', () => {
    core.command(X, env(roomId, 'm1', 0, 'markChange'));
    events.length = 0;
    const t1 = core.tick();
    expect(t1.changed).toEqual([
      { gameId: 'counter', roomId, seatId: 'X' },
      { gameId: 'counter', roomId, seatId: 'Y' },
    ]);
    expect(t1.purged).toEqual([]);
    expect(events).toEqual([['counter', roomId]]);
    expect(core.snapshot('counter', roomId, 'X')?.version).toBe(3);

    core.command(X, env(roomId, 'p1', 0, 'markPurge'));
    events.length = 0;
    const t2 = core.tick();
    expect(t2.purged).toEqual([{ gameId: 'counter', roomId }]);
    expect(events).toEqual([['counter', roomId]]);
    for (const tb of ['core_rooms', 'core_seats', 'core_commands', 'cnt_counter']) expect(count(tb)).toBe(0);
    expect(core.view('counter', roomId, 'X')).toBeNull();
    expect(core.snapshot('counter', roomId, 'X')).toBeNull();
    // 이전 commandId도 메타데이터와 함께 지워졌다
    const after = core.command(X, env(roomId, 'p1', 0, 'markPurge'));
    expect(after.duplicate).toBe(false);
    expect(after.view).toBeNull();
    expect(after.outcome.code).toBe('ROOM_NOT_FOUND');
    expect(count('core_commands')).toBe(0);
  });

  it('구독자 오류는 처리에 번지지 않고, 해지하면 더 이상 받지 않는다', () => {
    const off = core.onRoomChanged(() => {
      throw new Error('listener boom');
    });
    const orig = console.error;
    console.error = () => {};
    try {
      expect(core.command(X, env(roomId, 'c1', 2)).outcome.status).toBe('accepted');
    } finally {
      console.error = orig;
    }
    off();
    expect(core.command(X, env(roomId, 'c2', 3)).outcome.status).toBe('accepted');
    expect(events.length).toBe(2);
  });

  it('close 뒤에는 요청을 받지 않는다', () => {
    core.close();
    expectRoomError(() => core.command(X, env(roomId, 'c1', 2)), 'CLOSED');
  });
});

// ---------------------------------------------------------------------------
// 4단계(ARCHITECTURE 9.1) 회귀 테스트: 검토 보고 S2·S5·S10·S11의 재현을 room-core 수준에서 고정
// ---------------------------------------------------------------------------

describe('4단계: 명령 처리 순서·닫힌 방·명령 상한(9.1)', () => {
  let roomId: string;
  let X: Requester;
  let Y: Requester;
  beforeEach(() => {
    const a = core.create('counter', {}, null);
    roomId = a.roomId;
    const code = String(db.prepare('SELECT code FROM core_rooms WHERE room_id = ?').get(roomId)?.code);
    core.join('counter', code);
    X = { gameId: 'counter', roomId, seatId: 'X' };
    Y = { gameId: 'counter', roomId, seatId: 'Y' };
    events.length = 0;
  });

  function outcomes(): CommandOutcome[] {
    return db
      .prepare('SELECT outcome_json FROM core_commands WHERE room_id = ? ORDER BY created_at, command_id')
      .all(roomId)
      .map((r) => JSON.parse(String(r.outcome_json)) as CommandOutcome);
  }

  it('S11: 같은 좌석·같은 commandId로 다른 type → COMMAND_ID_REUSED(저장·적용 안 함), 같은 type이면 처음 결과', () => {
    // 검토 재현 r8 (2): 'dup'으로 send 뒤 같은 id로 end → 전에는 duplicate=true로 send 결과를 돌려주고 방은 그대로였다
    const first = core.command(X, env(roomId, 'dup', 2, 'inc'));
    expect(first.outcome.status).toBe('accepted');
    const before = count('core_commands');
    expectRoomError(() => core.command(X, env(roomId, 'dup', 3, 'close')), 'COMMAND_ID_REUSED');
    expect(count('core_commands')).toBe(before);
    expect(Number(db.prepare('SELECT closed FROM cnt_counter WHERE room_id = ?').get(roomId)?.closed)).toBe(0);
    expect(db.isTransaction).toBe(false);
    // 같은 type이면 그대로 중복 처리
    const dup = core.command(X, env(roomId, 'dup', 1, 'inc'));
    expect(dup.duplicate).toBe(true);
    expect(dup.outcome).toEqual(first.outcome);
    // 다른 좌석은 별개 네임스페이스
    expect(core.command(Y, env(roomId, 'dup', 3, 'close')).outcome.status).toBe('accepted');
  });

  it(`S5: 좌석당 저장 명령 ${MAX_COMMANDS_PER_SEAT}개에 닿으면 TOO_MANY_COMMANDS(저장 안 함), 중복 재전송·다른 좌석은 그대로`, () => {
    // 검토 재현 r4 (b): 끝난 방에 서로 다른 commandId 거절 명령 5000건 → core_commands 5001행(24시간)
    for (let i = 0; i < MAX_COMMANDS_PER_SEAT; i++) {
      const r = core.command(X, env(roomId, `x${i}`, 0, 'nope'));
      expect(r.outcome.code).toBe('UNKNOWN');
    }
    expect(count('core_commands', 'WHERE seat_id = ?', 'X')).toBe(MAX_COMMANDS_PER_SEAT);
    expectRoomError(() => core.command(X, env(roomId, 'over-1', 0, 'nope')), 'TOO_MANY_COMMANDS');
    expectRoomError(() => core.command(X, env(roomId, 'over-2', 2, 'inc')), 'TOO_MANY_COMMANDS');
    expect(count('core_commands', 'WHERE seat_id = ?', 'X')).toBe(MAX_COMMANDS_PER_SEAT);
    expect(value(roomId)).toBe(0);
    // 이미 저장된 commandId의 재전송은 상한과 무관하게 처음 결과
    expect(core.command(X, env(roomId, 'x7', 0, 'nope')).duplicate).toBe(true);
    // 다른 좌석은 따로 센다
    expect(core.command(Y, env(roomId, 'y1', 2, 'inc')).outcome.status).toBe('accepted');
  });

  it('N4: 상한에 닿은 좌석도 방을 닫는 명령(closesRoom 커밋)은 처리·저장, 그 밖의 결과는 모두 되돌리고 TOO_MANY_COMMANDS', () => {
    // 재검증 재현 verify-server/s_misc 'S5 좌석당 저장 명령 상한 경계': 전에는 상한에 닿은 A의 end도 TOO_MANY_COMMANDS라
    // 안내("대화를 끝내고 새 판을 열어 주세요")대로 할 수 없었다
    const ins = db.prepare("INSERT INTO core_commands (room_id, seat_id, command_id, type, outcome_json, created_at) VALUES (?, 'X', ?, 'nope', '{}', 0)");
    for (let i = 0; i < MAX_COMMANDS_PER_SEAT; i++) ins.run(roomId, `fill${i}`);
    const stored = () => count('core_commands', 'WHERE room_id = ? AND seat_id = ?', roomId, 'X');
    // 닫지 않는 커밋(markClose: bumpVersion false 커밋)·버전 맞는 inc·어댑터 거절·버전 불일치 → 모두 되돌리고 거절
    expectRoomError(() => core.command(X, env(roomId, 'mc', 0, 'markClose')), 'TOO_MANY_COMMANDS');
    expectRoomError(() => core.command(X, env(roomId, 'i1', 2, 'inc')), 'TOO_MANY_COMMANDS');
    expectRoomError(() => core.command(X, env(roomId, 'r1', 0, 'rejectWithDetail')), 'TOO_MANY_COMMANDS');
    expectRoomError(() => core.command(X, env(roomId, 'i2', 1, 'inc')), 'TOO_MANY_COMMANDS');
    expect(value(roomId)).toBe(0);
    expect(Number(db.prepare('SELECT mark_close FROM cnt_counter WHERE room_id = ?').get(roomId)?.mark_close)).toBe(0);
    expect(stored()).toBe(MAX_COMMANDS_PER_SEAT);
    expect(db.isTransaction).toBe(false);
    // 방을 닫는 명령은 처리·저장된다(상한 + 1)
    const close = core.command(X, env(roomId, 'close-x', 0, 'close'));
    expect(close.outcome).toMatchObject({ status: 'accepted', receipt: { value: -1 } });
    expect(stored()).toBe(MAX_COMMANDS_PER_SEAT + 1);
    expect(events).toEqual([['counter', roomId]]);
    // 닫힌 뒤: 같은 commandId는 처음 결과, 새 명령은 ROOM_CLOSED도 저장하지 않고 TOO_MANY_COMMANDS(닫기 두 번째는 어댑터가 닫지 않음)
    expect(core.command(X, env(roomId, 'close-x', 0, 'close')).duplicate).toBe(true);
    expectRoomError(() => core.command(X, env(roomId, 'i3', close.version, 'inc')), 'TOO_MANY_COMMANDS');
    expect(stored()).toBe(MAX_COMMANDS_PER_SEAT + 1);
    // 다른 좌석은 평소대로(닫힌 방 → ROOM_CLOSED 결과 저장)
    expect(core.command(Y, env(roomId, 'y1', close.version, 'inc')).outcome.code).toBe('ROOM_CLOSED');
  });

  it('S10: isClosed면 새 버전이 필요한 명령은 버전 검사 전에 ROOM_CLOSED(저장), 그 밖의 명령은 어댑터가 판단', () => {
    // 검토 재현 r8 (3): 종료가 먼저 커밋되면 늦은 send가 ROOM_CLOSED가 아니라 STALE_VERSION으로 저장됐다
    const close = core.command(Y, env(roomId, 'c-close', 0, 'close'));
    expect(close.outcome.status).toBe('accepted');
    const v = close.version;
    const late = core.command(X, env(roomId, 'late', v - 1, 'inc')); // 닫히기 전 버전
    expect(late.outcome).toMatchObject({ status: 'rejected', code: 'ROOM_CLOSED', versionAfter: v });
    expect(late.outcome.detail).toBeUndefined();
    expect(core.command(X, env(roomId, 'late2', v, 'inc')).outcome.code).toBe('ROOM_CLOSED'); // 최신 버전이어도
    expect(value(roomId)).toBe(0);
    // 결과는 저장된다(같은 commandId 재전송은 처음 결과)
    const again = core.command(X, env(roomId, 'late', v, 'inc'));
    expect(again.duplicate).toBe(true);
    expect(again.outcome.code).toBe('ROOM_CLOSED');
    // 버전이 필요 없는 명령은 isClosed를 부르지 않고 어댑터로 간다
    const calls = ctl.isClosedCalls;
    expect(core.command(X, env(roomId, 'loose', 0, 'incLoose')).outcome.status).toBe('accepted');
    expect(ctl.isClosedCalls).toBe(calls);
  });

  it('S2: closesRoom이면 같은 트랜잭션에서 그 방의 저장된 결과를 {commandId,type,status,code,versionAfter,at}로 줄이고, 닫는 명령 결과는 그 뒤에 저장', () => {
    // 검토 재현 r2: 종료 뒤에도 core_commands.outcome_json에 영수증·거절 detail이 24시간 남았다
    const acc = core.command(X, env(roomId, 'a1', 2, 'inc'));
    expect(acc.outcome.receipt).toEqual({ value: 1 });
    const rej = core.command(Y, env(roomId, 'r1', 0, 'rejectWithDetail'));
    expect(rej.outcome.detail).toEqual({ secret: 'detail-bytes' });
    const stale = core.command(Y, env(roomId, 's1', 1, 'inc'));
    expect(stale.outcome.code).toBe('STALE_VERSION');
    // 다른 방은 영향 없음
    const other = core.create('counter', {}, null);
    const O = { gameId: 'counter', roomId: other.roomId, seatId: 'X' };
    core.command(O, env(other.roomId, 'o1', 1, 'inc'));

    const close = core.command(X, env(roomId, 'close-1', 0, 'close'));
    expect(close.outcome.receipt).toEqual({ value: -1 });
    const all = outcomes();
    const byId = new Map(all.map((o) => [o.commandId, o]));
    expect(byId.get('a1')).toEqual({ commandId: 'a1', type: 'inc', status: 'accepted', versionAfter: 3, at: clock.t });
    expect(byId.get('r1')).toEqual({ commandId: 'r1', type: 'rejectWithDetail', status: 'rejected', code: 'NO_THANKS', versionAfter: 3, at: clock.t });
    expect(byId.get('s1')).toEqual({ commandId: 's1', type: 'inc', status: 'rejected', code: 'STALE_VERSION', versionAfter: 3, at: clock.t });
    // 닫는 명령 자신의 결과(영수증)는 줄이지 않고 그 뒤에 저장
    expect(byId.get('close-1')?.receipt).toEqual({ value: -1 });
    const dump = JSON.stringify(db.prepare('SELECT outcome_json FROM core_commands WHERE room_id = ?').all(roomId));
    expect(dump).not.toContain('detail-bytes');
    expect(dump).not.toContain('"message"');
    // 키 순서까지 계약 그대로
    expect(Object.keys(byId.get('r1')!)).toEqual(['commandId', 'type', 'status', 'code', 'versionAfter', 'at']);
    // 종료 뒤 같은 commandId 재전송: 축소된 결과(receipt 없음, duplicate=true)
    const dup = core.command(X, env(roomId, 'a1', 0, 'inc'));
    expect(dup.duplicate).toBe(true);
    expect(dup.outcome).toEqual({ commandId: 'a1', type: 'inc', status: 'accepted', versionAfter: 3, at: clock.t });
    // 다른 방의 결과는 그대로(영수증 있음)
    const otherRow = db.prepare('SELECT outcome_json FROM core_commands WHERE room_id = ?').get(other.roomId);
    expect(JSON.parse(String(otherRow?.outcome_json)).receipt).toEqual({ value: 1 });
  });

  it('S2: tick의 closed도 같은 트랜잭션에서 결과를 줄이고, 버전+1·알림(changed)', () => {
    core.command(X, env(roomId, 'a1', 2, 'inc'));
    core.command(Y, env(roomId, 'r1', 0, 'rejectWithDetail'));
    core.command(X, env(roomId, 'mc', 0, 'markClose'));
    events.length = 0;
    const t = core.tick();
    expect(t.changed.map((c) => c.seatId)).toEqual(['X', 'Y']);
    expect(events).toEqual([['counter', roomId]]);
    const dump = JSON.stringify(db.prepare('SELECT outcome_json FROM core_commands WHERE room_id = ?').all(roomId));
    expect(dump).not.toContain('detail-bytes');
    expect(dump).not.toContain('receipt');
    expect(dump).not.toContain('"message"');
    // 이제 닫힌 방: 새 버전이 필요한 명령은 ROOM_CLOSED
    expect(core.command(X, env(roomId, 'late', 4, 'inc')).outcome.code).toBe('ROOM_CLOSED');
  });

  it('S1: 방을 닫거나 지운 트랜잭션 커밋 뒤 WAL 체크포인트(TRUNCATE): 파일 DB의 -wal이 0바이트로 줄어든다', async () => {
    const { mkdtempSync, rmSync, statSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'wm-core-wal-'));
    try {
      const file = join(dir, 'core.sqlite');
      const fdb = new DatabaseSync(file);
      fdb.exec('PRAGMA journal_mode = WAL');
      fdb.exec('PRAGMA secure_delete = ON');
      const c = createRoomCore({ db: fdb, clock });
      c.register(counterAdapter());
      const a = c.create('counter', {}, null);
      const P = { gameId: 'counter', roomId: a.roomId, seatId: 'X' };
      for (let i = 0; i < 20; i++) c.command(P, env(a.roomId, `w${i}`, 1 + i, 'inc'));
      expect(statSync(`${file}-wal`).size).toBeGreaterThan(0);
      c.command(P, env(a.roomId, 'close', 0, 'close'));
      expect(statSync(`${file}-wal`).size).toBe(0);
      // 삭제(purge)도 마찬가지
      c.command(P, env(a.roomId, 'p', 0, 'markPurge'));
      expect(statSync(`${file}-wal`).size).toBeGreaterThan(0);
      expect(c.tick().purged).toHaveLength(1);
      expect(statSync(`${file}-wal`).size).toBe(0);
      c.close();
      fdb.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('N2: 체크포인트는 기다리지 않는다(busy_timeout을 잠시 0으로) — 다른 연결이 읽고 있으면 미완으로 두고 tick마다 다시 시도', async () => {
    // 재검증 재현 verify-server/s_atomic 5번: 다른 연결이 읽기 트랜잭션을 잡고 있으면 닫기가 busy_timeout(5초)만큼 멈췄고,
    // 체크포인트가 끝나지 못해도 다음 종료·삭제 때까지 다시 시도하지 않았다
    const { mkdtempSync, rmSync, statSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'wm-core-busy-'));
    try {
      const file = join(dir, 'core.sqlite');
      const fdb = new DatabaseSync(file);
      fdb.exec('PRAGMA journal_mode = WAL');
      fdb.exec('PRAGMA secure_delete = ON');
      fdb.exec('PRAGMA busy_timeout = 5000');
      const c = createRoomCore({ db: fdb, clock });
      c.register(counterAdapter());
      const a = c.create('counter', {}, null);
      const P = { gameId: 'counter', roomId: a.roomId, seatId: 'X' };
      for (let i = 0; i < 20; i++) c.command(P, env(a.roomId, `w${i}`, 1 + i, 'inc'));
      const reader = new DatabaseSync(file);
      reader.exec('BEGIN');
      reader.prepare('SELECT COUNT(*) AS n FROM core_rooms').get();
      const t0 = performance.now();
      expect(c.command(P, env(a.roomId, 'close', 0, 'close')).outcome.status).toBe('accepted');
      expect(performance.now() - t0).toBeLessThan(1000); // 전: 약 5000ms
      expect(Number(fdb.prepare('PRAGMA busy_timeout').get()?.timeout)).toBe(5000); // 되돌려 놓았다
      expect(statSync(`${file}-wal`).size).toBeGreaterThan(0); // 읽기 때문에 비우지 못함(미완)
      const t1 = performance.now();
      c.tick(); // 아직 읽는 중: 다시 시도하되 기다리지 않는다
      expect(performance.now() - t1).toBeLessThan(1000);
      expect(statSync(`${file}-wal`).size).toBeGreaterThan(0);
      reader.exec('COMMIT');
      reader.close();
      c.tick(); // 닫거나 지운 방이 없어도 미완 체크포인트를 다시 시도
      expect(statSync(`${file}-wal`).size).toBe(0);
      // 끝난 뒤에는 표시가 지워져 평소 tick은 체크포인트를 하지 않는다(WAL이 다시 쌓여도 그대로)
      const b = c.create('counter', {}, null);
      c.command({ gameId: 'counter', roomId: b.roomId, seatId: 'X' }, env(b.roomId, 'b1', 1, 'inc'));
      c.tick();
      expect(statSync(`${file}-wal`).size).toBeGreaterThan(0);
      c.close();
      fdb.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('V2: 옵션 checkpointPending이면 첫 tick(닫거나 지운 방이 없어도)부터 체크포인트를 다시 시도하고, 끝날 때마다 onCheckpointed를 부른다', async () => {
    // 재검증 재현 verify-server/v_n3 (b): 서버 기동 체크포인트가 다른 프로세스의 읽기 때문에 끝나지 못해도
    // room-core는 그것을 몰라 다음 종료·삭제 때까지 다시 시도하지 않았다
    const { mkdtempSync, rmSync, statSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'wm-core-pending-'));
    try {
      const file = join(dir, 'core.sqlite');
      const fdb = new DatabaseSync(file);
      fdb.exec('PRAGMA journal_mode = WAL');
      fdb.exec('PRAGMA busy_timeout = 5000');
      fdb.exec('CREATE TABLE junk (x TEXT)');
      for (let i = 0; i < 50; i++) fdb.prepare('INSERT INTO junk (x) VALUES (?)').run(`row-${i}`);
      expect(statSync(`${file}-wal`).size).toBeGreaterThan(0);
      // 미완 표시 없이 시작한 core: 평소 tick은 체크포인트를 하지 않는다
      const plain = createRoomCore({ db: fdb, clock });
      plain.register(counterAdapter());
      plain.tick();
      expect(statSync(`${file}-wal`).size).toBeGreaterThan(0);
      plain.close();
      // 미완 표시로 시작: 읽는 쪽이 있으면 기다리지 않고 미완으로 두고, 읽기가 끝난 뒤 첫 tick에서 끝낸다
      const reader = new DatabaseSync(file);
      reader.exec('BEGIN');
      reader.prepare('SELECT COUNT(*) AS n FROM junk').get();
      let notified = 0;
      const c = createRoomCore({ db: fdb, clock, checkpointPending: true, onCheckpointed: () => (notified += 1) });
      c.register(counterAdapter('counter2'));
      const t0 = performance.now();
      c.tick();
      expect(performance.now() - t0).toBeLessThan(1000);
      expect(statSync(`${file}-wal`).size).toBeGreaterThan(0);
      expect(notified).toBe(0);
      reader.exec('COMMIT');
      reader.close();
      c.tick();
      expect(statSync(`${file}-wal`).size).toBe(0);
      expect(notified).toBe(1);
      c.tick(); // 끝난 뒤에는 다시 하지 않는다
      expect(notified).toBe(1);
      // 방을 닫으면 다시 체크포인트(알림도 다시). 알림 쪽 예외는 명령 처리에 번지지 않는다
      const c2 = createRoomCore({ db: fdb, clock, onCheckpointed: () => {
        notified += 1;
        throw new Error('구독자 실패');
      } });
      c2.register(counterAdapter('counter3'));
      const a = c2.create('counter3', {}, null);
      const P = { gameId: 'counter3', roomId: a.roomId, seatId: 'X' };
      expect(c2.command(P, { gameId: 'counter3', roomId: a.roomId, commandId: 'cl', expectedVersion: 0, type: 'close', payload: {} }).outcome.status).toBe('accepted');
      expect(notified).toBe(2);
      c.close();
      c2.close();
      fdb.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
