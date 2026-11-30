/**
 * [review-room] 방 계약 적대적 검토 — RoomService + 저장소(Memory / SQLite).
 *
 * 계약 원문: 같은 좌석의 같은 명령 재전송 → 처음 영수증 / 중복 여부를 버전 검사보다 먼저 /
 * 오래된 명령은 그 역할에 허용된 최신 상태와 함께 / 승인된 변경을 한 번만 커밋 /
 * 게임별 네임스페이스 / 서버가 발급한 좌석별 재접속 키 / 방 코드는 좌석 소유권이 아님.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MemoryStore,
  RoomError,
  RoomService,
  SqliteStore,
  hashReconnectKey,
  type CommandEnvelope,
  type GameAdapter,
  type Receipt,
  type RoomStore,
} from '../src/index.ts';
import { makeSecretGame, manualClock, seqRandom, type SecretState, type SecretView } from './helpers/fakeGame.ts';

const GAME = 'test-secret';
const OTHER = 'other-game';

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

/** 사건·거부 상세에 JSON 으로 못 옮기는 값을 넣는 규칙 위반 어댑터 (가짜 비밀 게임 위에 명령 몇 개 추가) */
function makeSloppyGame(gameId = GAME): GameAdapter<SecretState, SecretView> {
  const base = makeSecretGame(gameId);
  return {
    ...base,
    apply(state, seatId, command) {
      switch (command.type) {
        case 'bigintEvent':
          return { ok: true, state: { ...state, counter: state.counter + 1 }, events: [{ n: 10n }] };
        case 'cyclicEvent': {
          const ev: Record<string, unknown> = { 문장: '고리' };
          ev.self = ev;
          return { ok: true, state: { ...state, counter: state.counter + 1 }, events: [ev] };
        }
        case 'fnEvent':
          return { ok: true, state: { ...state, counter: state.counter + 1 }, events: [{ 문장: '함수 섞임', f: () => 1 }] };
        case 'bigintDetails':
          return { ok: false, code: 'nope', message: '거부', details: { n: 1n } };
        default:
          return base.apply(state, seatId, command);
      }
    },
  };
}

const stores: [string, () => RoomStore][] = [
  ['MemoryStore', () => new MemoryStore()],
  ['SqliteStore(:memory:)', () => new SqliteStore(':memory:')],
];

describe.each(stores)('[review-room] 방 계약 · %s', (_name, makeStore) => {
  const opened: RoomStore[] = [];
  afterEach(() => {
    for (const s of opened.splice(0)) s.close?.();
  });

  function setup(adapters: GameAdapter[] = [makeSecretGame(GAME), makeSecretGame(OTHER)]) {
    const store = makeStore();
    opened.push(store);
    const errors: unknown[] = [];
    const svc = new RoomService(store, adapters as GameAdapter[], {
      now: manualClock(),
      randomBytes: seqRandom(),
      onInternalError: (e) => errors.push(e),
    });
    return { svc, store, errors };
  }

  function duo(svc: RoomService, gameId = GAME) {
    const { roomId, roomCode } = svc.createRoom(gameId);
    const redJ = svc.join(gameId, roomCode, 'red');
    const blueJ = svc.join(gameId, roomCode, 'blue');
    return {
      roomId,
      roomCode,
      redJ,
      blueJ,
      red: { gameId, roomId, seatId: 'red' },
      blue: { gameId, roomId, seatId: 'blue' },
    };
  }

  // ── ROOM-dedup-before-version ─────────────────────────────

  it('ROOM-dedup-key: 중복 키는 (gameId, roomId, seatId, commandId) — 좌석·방·게임이 다르면 같은 commandId 라도 별개 명령', () => {
    const { svc, store } = setup();
    const a = duo(svc);
    const b = duo(svc);
    const o = duo(svc, OTHER);
    const r1 = svc.handleCommand(a.red, env(a.roomId, 'same-id', 0, 'inc', { by: 1 }));
    const r2 = svc.handleCommand(a.blue, env(a.roomId, 'same-id', 1, 'inc', { by: 2 }));
    const r3 = svc.handleCommand(b.red, env(b.roomId, 'same-id', 0, 'inc', { by: 3 }));
    const r4 = svc.handleCommand(o.red, env(o.roomId, 'same-id', 0, 'inc', { by: 4 }, OTHER));
    for (const r of [r1, r2, r3, r4]) {
      expect(r.committed).toBe(true);
      expect(r.receipt.duplicate).toBeUndefined();
    }
    expect((r2.view as SecretView).counter).toBe(3);
    expect((r3.view as SecretView).counter).toBe(3);
    expect((r4.view as SecretView).counter).toBe(4);
    expect(store.getReceipt(GAME, a.roomId, 'red', 'same-id')!.version).toBe(1);
    expect(store.getReceipt(GAME, a.roomId, 'blue', 'same-id')!.version).toBe(2);
    expect(store.getReceipt(GAME, b.roomId, 'blue', 'same-id')).toBeNull();
    expect(store.getReceipt(OTHER, o.roomId, 'red', 'same-id')!.version).toBe(1);
    // 같은 좌석 재전송만 처음 영수증
    const again = svc.handleCommand(a.red, env(a.roomId, 'same-id', 2, 'inc', { by: 9 }));
    expect(again.receipt).toEqual({ ...r1.receipt, duplicate: true });
    expect(store.getRoom(GAME, a.roomId)!.version).toBe(2);
  });

  it('ROOM-dedup-before-version: 거부·낡음 영수증도 처음 것이 이긴다 — 상태가 바뀌어 이제는 유효해도 같은 commandId 는 다시 적용하지 않는다', () => {
    const { svc, store } = setup();
    const d = duo(svc);
    // 거부: 1~10 이 아닌 값
    const rej = svc.handleCommand(d.red, env(d.roomId, 'r-rej', 0, 'inc', { by: 11 }));
    expect(rej.receipt.status).toBe('rejected');
    // 같은 commandId 로 이번엔 맞는 payload·맞는 버전 → 그래도 처음(거부) 영수증
    const rejAgain = svc.handleCommand(d.red, env(d.roomId, 'r-rej', 0, 'inc', { by: 1 }));
    expect(rejAgain.receipt).toEqual({ ...rej.receipt, duplicate: true });
    expect(store.getRoom(GAME, d.roomId)!.version).toBe(0);

    // 낡음: blue 가 먼저 커밋 → red 의 v0 명령은 stale
    svc.handleCommand(d.blue, env(d.roomId, 'b1', 0, 'inc', { by: 2 }));
    const stale = svc.handleCommand(d.red, env(d.roomId, 'r-stale', 0, 'inc', { by: 3 }));
    expect(stale.receipt).toMatchObject({ status: 'stale', version: 1 });
    // 오래된 명령은 그 좌석의 최신 상태와 함께
    expect(stale.version).toBe(1);
    expect((stale.view as SecretView)).toMatchObject({ seatId: 'red', counter: 2, version: 1 });
    // 같은 commandId 를 최신 버전으로 재시도해도 stale 그대로 (처음 영수증) — 상태는 바뀌지 않는다
    const staleAgain = svc.handleCommand(d.red, env(d.roomId, 'r-stale', 1, 'inc', { by: 3 }));
    expect(staleAgain.receipt).toEqual({ ...stale.receipt, duplicate: true });
    expect(staleAgain.committed).toBe(false);
    expect(store.getRoom(GAME, d.roomId)!.version).toBe(1);
    // 그 뒤 blue 가 한 번 더 커밋해도 중복 영수증의 뷰는 '지금' 최신
    svc.handleCommand(d.blue, env(d.roomId, 'b2', 1, 'inc', { by: 2 }));
    const late = svc.handleCommand(d.red, env(d.roomId, 'r-stale', 0, 'inc', { by: 3 }));
    expect(late.receipt.version).toBe(1); // 영수증은 처음 그대로
    expect(late.version).toBe(2); // 뷰는 최신
    expect((late.view as SecretView).counter).toBe(4);
    // 새 commandId + 최신 버전이면 정상 커밋 (클라이언트 정책: stale 뒤에는 새 commandId)
    const fresh = svc.handleCommand(d.red, env(d.roomId, 'r-new', 2, 'inc', { by: 3 }));
    expect(fresh).toMatchObject({ committed: true, version: 3 });
    expect((fresh.view as SecretView).counter).toBe(7);
  });

  // ── ROOM-commit-once / 동시성 ─────────────────────────────

  it('ROOM-commit-once: 두 좌석이 같은 expectedVersion 으로 동시에 → 하나만 커밋, 다른 하나는 stale + 앞선 변경이 반영된 자기 좌석 뷰', () => {
    const { svc, store } = setup();
    const d = duo(svc);
    svc.handleCommand(d.blue, env(d.roomId, 'b-note', 0, 'whisper', { text: '파랑만-아는-쪽지' }));
    const a = svc.handleCommand(d.red, env(d.roomId, 'race-r', 1, 'inc', { by: 5 }));
    const b = svc.handleCommand(d.blue, env(d.roomId, 'race-b', 1, 'inc', { by: 7 }));
    expect([a.receipt.status, b.receipt.status]).toEqual(['committed', 'stale']);
    expect(b.version).toBe(2);
    const bv = b.view as SecretView;
    expect(bv).toMatchObject({ seatId: 'blue', counter: 5, myNote: '파랑만-아는-쪽지' });
    expect(JSON.stringify(a.view)).not.toContain('파랑만-아는-쪽지');
    expect(store.getRoom(GAME, d.roomId)!.version).toBe(2);
    expect(JSON.parse(store.getRoom(GAME, d.roomId)!.stateJson).counter).toBe(5);
  });

  it('ROOM-commit-once: 사건(events)이 JSON 으로 옮겨지지 않는 어댑터(BigInt·순환) → 커밋하지 않고 internal 거부 영수증, 재전송도 같은 영수증', () => {
    const { svc, store, errors } = setup([makeSloppyGame(GAME)]);
    const d = duo(svc);
    const before = store.getRoom(GAME, d.roomId)!;
    for (const type of ['bigintEvent', 'cyclicEvent']) {
      const out = svc.handleCommand(d.red, env(d.roomId, `bad-${type}`, 0, type));
      expect(out.committed, type).toBe(false);
      expect(out.receipt, type).toMatchObject({ status: 'rejected', version: 0, error: { code: 'internal' } });
      expect(store.getRoom(GAME, d.roomId), type).toEqual(before);
      // 전송 계층이 그대로 JSON 으로 보낼 수 있어야 한다
      expect(() => JSON.stringify(out.receipt)).not.toThrow();
      const again = svc.handleCommand(d.red, env(d.roomId, `bad-${type}`, 0, type));
      expect(again.receipt).toEqual({ ...out.receipt, duplicate: true });
    }
    expect(errors.length).toBeGreaterThanOrEqual(2);
    // 거부 상세(details)가 JSON 이 아니어도 영수증은 저장·전송 가능해야 한다
    const det = svc.handleCommand(d.red, env(d.roomId, 'bad-details', 0, 'bigintDetails'));
    expect(det.receipt.status).toBe('rejected');
    expect(() => JSON.stringify(det.receipt)).not.toThrow();
    expect(svc.handleCommand(d.red, env(d.roomId, 'bad-details', 0, 'bigintDetails')).receipt).toMatchObject({ duplicate: true, status: 'rejected' });
    // 정상 명령은 그대로 커밋
    expect(svc.handleCommand(d.red, env(d.roomId, 'ok', 0, 'inc', { by: 1 }))).toMatchObject({ committed: true, version: 1 });
  });

  it('ROOM-commit-once: 함수가 섞인 사건은 JSON 규칙대로 버리고 커밋 — 처음 영수증과 재전송 영수증이 같다(저장소 무관)', () => {
    const { svc, store } = setup([makeSloppyGame(GAME)]);
    const d = duo(svc);
    const out = svc.handleCommand(d.red, env(d.roomId, 'fn', 0, 'fnEvent'));
    expect(out.committed).toBe(true);
    expect(out.receipt.events).toEqual([{ 문장: '함수 섞임' }]);
    const again = svc.handleCommand(d.red, env(d.roomId, 'fn', 0, 'fnEvent'));
    expect(again.receipt).toEqual({ ...out.receipt, duplicate: true });
    expect(store.getRoom(GAME, d.roomId)!.version).toBe(1);
  });

  it('저장소 commit 원자성: 영수증을 저장하다 실패하면 상태·버전도 그대로(부분 커밋 없음)', () => {
    const { svc, store } = setup();
    const d = duo(svc);
    const before = store.getRoom(GAME, d.roomId)!;
    const receipt = { commandId: 'atom', seatId: 'red', type: 'inc', status: 'committed', version: 1, events: [{ n: 1n }] } as unknown as Receipt;
    // 영수증 직렬화(구조 복제·JSON) 실패를 흉내 — 어떤 저장소든 상태를 먼저 바꾸면 안 된다
    expect(() => store.commit({ gameId: GAME, roomId: d.roomId, expectedVersion: 0, nextVersion: 1, stateJson: '{"counter":42}', receipt, now: 1 })).toThrow();
    expect(store.getRoom(GAME, d.roomId)).toEqual(before);
    expect(store.getReceipt(GAME, d.roomId, 'red', 'atom')).toBeNull();
    // 이후 정상 커밋은 된다
    const ok = { commandId: 'atom', seatId: 'red', type: 'inc', status: 'committed', version: 1 } as Receipt;
    expect(store.commit({ gameId: GAME, roomId: d.roomId, expectedVersion: 0, nextVersion: 1, stateJson: before.stateJson, receipt: ok, now: 2 })).toBe(true);
  });

  it('입장 뷰가 JSON 으로 옮겨지지 않으면(BigInt) 입장은 internal 이고 좌석은 점유되지 않는다 — 키를 못 받은 채 좌석이 잠기지 않게', () => {
    const base = makeSecretGame(GAME);
    const broken: GameAdapter<SecretState, SecretView> = {
      ...base,
      view: (s, seat, meta) => ({ ...base.view(s, seat, meta), big: 1n }) as unknown as SecretView,
    };
    const { svc, store } = setup([broken]);
    const { roomId, roomCode } = svc.createRoom(GAME);
    expect(codeOf(() => svc.join(GAME, roomCode, 'red'))).toBe('internal');
    expect(store.getSeat(GAME, roomId, 'red')).toBeNull();
    expect(codeOf(() => svc.createRoom(GAME, { claimAll: true }))).toBe('internal');
  });

  // ── ROOM-namespace ─────────────────────────────────────────

  it('ROOM-namespace: 다른 게임 세션으로 같은 roomId 를 겨냥하거나 다른 게임 코드로 입장해도 닿지 않는다', () => {
    const { svc, store } = setup();
    const a = duo(svc);
    // 다른 게임에 같은 코드의 방은 없다
    expect(codeOf(() => svc.join(OTHER, a.roomCode, 'red'))).toBe('room_not_found');
    expect(codeOf(() => svc.resume(OTHER, a.roomId, 'red', a.redJ.reconnectKey))).toBe('room_not_found');
    // other-game 세션을 자칭해도 그 게임엔 이 방이 없다
    expect(codeOf(() => svc.handleCommand({ gameId: OTHER, roomId: a.roomId, seatId: 'red' }, env(a.roomId, 'x', 0, 'inc', { by: 1 }, OTHER)))).toBe('room_not_found');
    // 모르는 게임
    expect(codeOf(() => svc.handleCommand({ gameId: 'nope', roomId: a.roomId, seatId: 'red' }, env(a.roomId, 'x', 0, 'inc', { by: 1 }, 'nope')))).toBe('unknown_game');
    expect(store.getRoom(GAME, a.roomId)!.version).toBe(0);
  });

  // ── ROOM-reconnect-key ─────────────────────────────────────

  it('ROOM-reconnect-key: 키는 좌석·방마다 다르고 방 코드·roomId 로 유추되지 않으며, 저장된 해시를 키로 내밀어도 통하지 않는다', () => {
    const store = makeStore();
    opened.push(store);
    // 기본 난수원(node:crypto) — 결정론 주입 없이
    const svc = new RoomService(store, [makeSecretGame(GAME)]);
    const keys = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const c = svc.createRoom(GAME, { claimAll: true });
      for (const j of c.claimed!) {
        expect(j.reconnectKey).toMatch(/^[0-9a-f]{64}$/);
        expect(j.reconnectKey).not.toContain(c.roomCode.toLowerCase());
        expect(j.reconnectKey).not.toContain(c.roomId.replace(/-/g, '').slice(0, 8));
        keys.add(j.reconnectKey);
        const seat = store.getSeat(GAME, c.roomId, j.seatId)!;
        expect(seat.keyHash).toBe(hashReconnectKey(j.reconnectKey));
        expect(seat.keyHash).not.toBe(j.reconnectKey);
        // 해시(저장소 유출 가정)로는 복귀 불가
        expect(codeOf(() => svc.resume(GAME, c.roomId, j.seatId, seat.keyHash))).toBe('bad_reconnect_key');
      }
    }
    expect(keys.size).toBe(80);
    // 키의 hex 글자 분포가 대략 균등 (엔트로피 거친 확인: 80×64=5120 글자, 글자당 기대 320)
    const counts = new Map<string, number>();
    for (const k of keys) for (const ch of k) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    expect(counts.size).toBe(16);
    for (const n of counts.values()) expect(n).toBeGreaterThan(200);
  });

  it('ROOM-reconnect-key: 방 코드를 아는 사람도 점유된 좌석을 못 가져가고, 틀린 키·다른 좌석 키·대소문자 바꾼 키는 모두 같은 오류', () => {
    const { svc } = setup();
    const d = duo(svc);
    for (const seat of ['red', 'blue']) {
      expect(codeOf(() => svc.join(GAME, d.roomCode, seat))).toBe('seat_taken');
      expect(codeOf(() => svc.join(GAME, d.roomCode.toLowerCase(), seat))).toBe('seat_taken');
      expect(codeOf(() => svc.join(GAME, ` ${d.roomCode.slice(0, 2)}-${d.roomCode.slice(2)} `, seat))).toBe('seat_taken');
    }
    const k = d.redJ.reconnectKey;
    const variants = [k.toUpperCase(), k.slice(0, 63), k + '0', ` ${k}`, d.blueJ.reconnectKey, d.roomCode, d.roomId, hashReconnectKey(k)];
    for (const bad of variants) expect(codeOf(() => svc.resume(GAME, d.roomId, 'red', bad))).toBe('bad_reconnect_key');
    // 진짜 키는 여전히 통한다 (좌석이 바뀌지 않았다)
    expect(svc.resume(GAME, d.roomId, 'red', k).seatId).toBe('red');
  });

  // ── ROOM-resume-latest ─────────────────────────────────────

  it('ROOM-resume-latest: 복귀하면 상대 커밋까지 반영된 같은 좌석의 최신 뷰 — 다른 좌석 비밀은 없다', () => {
    const { svc } = setup();
    const d = duo(svc);
    svc.handleCommand(d.blue, env(d.roomId, 'b1', 0, 'whisper', { text: '파랑-비밀-쪽지' }));
    svc.handleCommand(d.blue, env(d.roomId, 'b2', 1, 'inc', { by: 9 }));
    const back = svc.resume(GAME, d.roomId, 'red', d.redJ.reconnectKey);
    expect(back).toMatchObject({ gameId: GAME, roomId: d.roomId, roomCode: d.roomCode, seatId: 'red', version: 2 });
    expect(back.view as SecretView).toMatchObject({ seatId: 'red', counter: 9, version: 2, myNote: null });
    const raw = JSON.stringify(back);
    expect(raw).not.toContain('파랑-비밀-쪽지');
    expect(raw).not.toContain(d.blueJ.reconnectKey);
    expect(raw).not.toContain((d.blueJ.view as SecretView).mySecret);
  });

  // ── 입력: 프로토타입 키 ────────────────────────────────────

  it('프로토타입 오염 키: 옵션·payload 의 __proto__/constructor 는 그냥 데이터로 다뤄지고 Object.prototype 은 오염되지 않는다', () => {
    const { svc, store } = setup();
    // 옵션 정규화가 모르는 키(__proto__)를 거부해야 한다(가짜 게임 규칙)
    expect(codeOf(() => svc.createRoom(GAME, JSON.parse('{"__proto__":{"claimAll":true}}')))).toBe('bad_request');
    const d = duo(svc);
    const out = svc.handleCommand(d.red, env(d.roomId, 'p1', 0, 'inc', JSON.parse('{"__proto__":{"by":3},"constructor":{"prototype":{"x":1}}}')));
    expect(out.receipt).toMatchObject({ status: 'rejected', error: { code: 'invalid_payload' } });
    const out2 = svc.handleCommand(d.red, env(d.roomId, 'p2', 0, 'whisper', JSON.parse('{"text":"ok","__proto__":{"polluted":true}}')));
    expect(out2.committed).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).by).toBeUndefined();
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    expect(store.getRoom(GAME, d.roomId)!.version).toBe(1);
  });
});

// ── SQLite: 트랜잭션 중간 실패 주입 / 두 프로세스 흉내 ───────────

describe('[review-room] SqliteStore 원자성·CAS', () => {
  let dir: string | null = null;
  const opened: SqliteStore[] = [];
  afterEach(() => {
    for (const s of opened.splice(0)) s.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  function dbOf(store: SqliteStore): { exec(sql: string): void } {
    return (store as unknown as { db: { exec(sql: string): void } }).db;
  }

  it('ROOM-commit-once: 영수증 INSERT 가 트랜잭션 안에서 실패하면(트리거 주입) 상태·버전·영수증 모두 롤백, 같은 commandId 재전송은 한 번만 커밋', () => {
    const store = new SqliteStore(':memory:');
    opened.push(store);
    const svc = new RoomService(store, [makeSecretGame(GAME)], { now: manualClock(), randomBytes: seqRandom() });
    const { roomId, roomCode } = svc.createRoom(GAME);
    svc.join(GAME, roomCode, 'red');
    const red = { gameId: GAME, roomId, seatId: 'red' };
    const before = store.getRoom(GAME, roomId)!;
    dbOf(store).exec(`CREATE TRIGGER inject_fail BEFORE INSERT ON receipts WHEN NEW.command_id = 'boom'
      BEGIN SELECT RAISE(ABORT, 'injected receipt failure'); END;`);
    expect(() => svc.handleCommand(red, env(roomId, 'boom', 0, 'inc', { by: 3 }))).toThrow(/injected/);
    expect(store.getRoom(GAME, roomId)).toEqual(before);
    expect(store.getReceipt(GAME, roomId, 'red', 'boom')).toBeNull();
    // 트랜잭션이 열린 채 남지 않았다 — 다른 명령이 정상 커밋
    expect(svc.handleCommand(red, env(roomId, 'other', 0, 'inc', { by: 1 }))).toMatchObject({ committed: true, version: 1 });
    dbOf(store).exec('DROP TRIGGER inject_fail');
    // 같은 commandId 재전송(최신 버전으로) → 이번엔 한 번만 커밋
    const retry = svc.handleCommand(red, env(roomId, 'boom', 1, 'inc', { by: 3 }));
    expect(retry).toMatchObject({ committed: true, version: 2 });
    const dup = svc.handleCommand(red, env(roomId, 'boom', 1, 'inc', { by: 3 }));
    expect(dup.receipt).toMatchObject({ duplicate: true, status: 'committed', version: 2 });
    expect(JSON.parse(store.getRoom(GAME, roomId)!.stateJson).counter).toBe(4);
  });

  it('ROOM-commit-once: 방 UPDATE 가 실패해도(트리거 주입) 영수증이 남지 않는다', () => {
    const store = new SqliteStore(':memory:');
    opened.push(store);
    const svc = new RoomService(store, [makeSecretGame(GAME)], { now: manualClock(), randomBytes: seqRandom() });
    const { roomId, roomCode } = svc.createRoom(GAME);
    svc.join(GAME, roomCode, 'red');
    const red = { gameId: GAME, roomId, seatId: 'red' };
    dbOf(store).exec(`CREATE TRIGGER inject_room BEFORE UPDATE ON rooms BEGIN SELECT RAISE(ABORT, 'injected room failure'); END;`);
    expect(() => svc.handleCommand(red, env(roomId, 'u1', 0, 'inc', { by: 3 }))).toThrow(/injected/);
    expect(store.getReceipt(GAME, roomId, 'red', 'u1')).toBeNull();
    expect(store.getRoom(GAME, roomId)!.version).toBe(0);
  });

  it('ROOM-commit-once: 같은 파일 DB 를 쓰는 두 서비스(두 프로세스 흉내)가 같은 버전으로 동시에 → CAS 로 하나만, 진 쪽은 stale + 최신 뷰 / 같은 좌석·같은 commandId 면 duplicate', () => {
    dir = mkdtempSync(join(tmpdir(), 'review-room-'));
    const file = join(dir, 'rooms.sqlite');
    const s1 = new SqliteStore(file);
    const s2 = new SqliteStore(file);
    opened.push(s1, s2);
    const svc1 = new RoomService(s1, [makeSecretGame(GAME)]);
    const svc2 = new RoomService(s2, [makeSecretGame(GAME)]);
    const { roomId, roomCode } = svc1.createRoom(GAME);
    // 좌석 경쟁: 한쪽만 점유
    const j1 = svc1.join(GAME, roomCode, 'red');
    expect(codeOf(() => svc2.join(GAME, roomCode, 'red'))).toBe('seat_taken');
    svc2.join(GAME, roomCode, 'blue');
    const red = { gameId: GAME, roomId, seatId: 'red' };
    const blue = { gameId: GAME, roomId, seatId: 'blue' };

    // 두 서비스가 모두 버전 0 을 읽은 뒤 커밋하는 상황: 저장소 CAS 를 직접 끼워 넣는다
    const origGet = s2.getRoom.bind(s2);
    let raced = false;
    s2.getRoom = (g: string, r: string) => {
      const room = origGet(g, r);
      if (!raced && room && room.version === 0) {
        raced = true;
        // svc2 가 버전 0 을 읽은 직후 svc1 이 먼저 커밋
        expect(svc1.handleCommand(red, env(roomId, 'p1-red', 0, 'inc', { by: 5 }))).toMatchObject({ committed: true, version: 1 });
      }
      return room;
    };
    const lost = svc2.handleCommand(blue, env(roomId, 'p2-blue', 0, 'inc', { by: 7 }));
    expect(raced).toBe(true);
    expect(lost.receipt).toMatchObject({ status: 'stale', version: 1 });
    expect(lost.version).toBe(1);
    expect((lost.view as SecretView)).toMatchObject({ seatId: 'blue', counter: 5 });
    expect(s1.getRoom(GAME, roomId)!.version).toBe(1);

    // 같은 좌석·같은 commandId 가 두 프로세스에 동시에 → 하나만 커밋, 다른 쪽은 처음 영수증
    // (svc2 가 '영수증 없음'을 읽은 직후 svc1 이 커밋 → svc2 의 commit 이 트랜잭션 안에서 영수증을 보고 물러난다)
    s2.getRoom = origGet;
    const origReceipt = s2.getReceipt.bind(s2);
    raced = false;
    s2.getReceipt = (g: string, r: string, seat: string, cid: string) => {
      const found = origReceipt(g, r, seat, cid);
      if (!raced && cid === 'twin') {
        raced = true;
        expect(svc1.handleCommand(red, env(roomId, 'twin', 1, 'inc', { by: 1 }))).toMatchObject({ committed: true, version: 2 });
      }
      return found;
    };
    const twin = svc2.handleCommand(red, env(roomId, 'twin', 1, 'inc', { by: 1 }));
    expect(raced).toBe(true);
    expect(twin.committed).toBe(false);
    expect(twin.receipt).toMatchObject({ status: 'committed', version: 2, duplicate: true });
    expect(JSON.parse(s1.getRoom(GAME, roomId)!.stateJson).counter).toBe(6);
    expect(j1.seatId).toBe('red');
  });
});
