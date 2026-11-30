/**
 * room-core 단위 테스트(게임과 무관한 가짜 '카운터' 어댑터 사용).
 */
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { RoomError, type GameAdapter, type Requester } from './contracts.ts';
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
const ctl = { throwOnHandle: false, lastRequester: undefined as Requester | null | undefined };

function counterAdapter(gameId = 'counter'): GameAdapter<CounterView, { value: number }> {
  const t = `cnt_${gameId.replace(/\W/g, '')}`;
  return {
    gameId,
    seatIds: ['X', 'Y'],
    migrate(db) {
      db.exec(`CREATE TABLE IF NOT EXISTS ${t} (room_id TEXT PRIMARY KEY, value INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0,
               mark_change INTEGER NOT NULL DEFAULT 0, mark_purge INTEGER NOT NULL DEFAULT 0, joined TEXT NOT NULL DEFAULT '')`);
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
          return { kind: 'commit', receipt: { value: -1 } };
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
      return { changed, purge };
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
