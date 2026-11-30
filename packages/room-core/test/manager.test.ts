import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CommandEnvelope, CommandReceipt, JoinResult } from '../src/contract';
import { RoomManager, type Session, type SessionResult } from '../src/manager';
import { RoomStore } from '../src/store';
import { createDummyAdapter, secretFor, type DummyView } from './helpers/dummy-adapter';
import { CaptureSink, FakeTime, newCommandId, quietLogger } from './helpers/harness';

type Ok = Extract<SessionResult, { ok: true }>;

function ok(res: SessionResult): Ok {
  if (!res.ok) throw new Error(`입장 실패: ${res.code} ${res.message}`);
  return res;
}

interface Player {
  session: Session;
  result: JoinResult;
  sink: CaptureSink;
}

describe('RoomManager — 생성·입장·복귀', () => {
  let time: FakeTime;
  let store: RoomStore;
  let adapter: ReturnType<typeof createDummyAdapter>;
  let other: ReturnType<typeof createDummyAdapter>;
  let mgr: RoomManager;
  let logger: ReturnType<typeof quietLogger>;

  beforeEach(() => {
    time = new FakeTime();
    store = new RoomStore(':memory:');
    adapter = createDummyAdapter({ gameId: 'dummy', maxSeats: 4 });
    other = createDummyAdapter({ gameId: 'other-game', maxSeats: 4 });
    logger = quietLogger();
    mgr = new RoomManager({ store, adapters: [adapter, other], clock: time.clock, scheduler: time.scheduler, logger });
  });
  afterEach(() => {
    mgr.shutdown();
    store.close();
  });

  const create = (nick = '방장', gameId = 'dummy'): Player => {
    const sink = new CaptureSink(nick);
    const r = ok(mgr.create(gameId, nick, sink));
    return { session: r.session, result: r.result, sink };
  };
  const join = (code: string, nick: string, gameId = 'dummy'): Player => {
    const sink = new CaptureSink(nick);
    const r = ok(mgr.join(gameId, code, nick, sink));
    return { session: r.session, result: r.result, sink };
  };

  it('create → JoinResult(gameId, roomId, roomCode, seatId, reconnectKey, version, view)', () => {
    const host = create('방장');
    const r = host.result;
    expect(r.gameId).toBe('dummy');
    expect(r.roomId).toMatch(/^r_/);
    expect(r.roomCode).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
    expect(r.seatId).toMatch(/^s_[a-z2-7]{10}$/);
    expect(r.reconnectKey).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(r.version).toBe(1);
    const view = r.view as DummyView;
    expect(view.me).toEqual({ seatId: r.seatId, nickname: '방장', secret: secretFor(r.seatId) });
    expect(mgr.roomCount()).toBe(1);
    // DB에는 키 해시만
    const loaded = store.loadAll();
    expect(loaded[0]!.seats[0]!.keyHash).not.toBe(r.reconnectKey);
    expect(JSON.stringify(loaded)).not.toContain(r.reconnectKey);
  });

  it('join → 새 좌석, 기존 좌석에 state 발행, 버전 증가', () => {
    const host = create('방장');
    const guest = join(host.result.roomCode.toLowerCase(), '손님');
    expect(guest.result.roomId).toBe(host.result.roomId);
    expect(guest.result.seatId).not.toBe(host.result.seatId);
    expect(guest.result.version).toBe(2);
    const st = host.sink.last('state')!;
    expect(st.version).toBe(2);
    expect((st.view as DummyView).others.map((o) => o.nickname)).toEqual(['손님']);
    expect(st.serverNow).toBe(time.now);
    // 입장한 쪽은 joined 결과로 최신 뷰를 받으므로 별도 state가 없다
    expect(guest.sink.of('state')).toHaveLength(0);
  });

  it('방 코드는 공백·대소문자 무시', () => {
    const host = create();
    const code = host.result.roomCode;
    const spaced = ` ${code[0]!.toLowerCase()} ${code.slice(1, 3)}  ${code[3]!.toLowerCase()} `;
    expect(mgr.join('dummy', spaced, '손님', new CaptureSink()).ok).toBe(true);
  });

  it('resume → 같은 좌석·최신 뷰, 같은 키 반환', () => {
    const host = create('방장');
    const guest = join(host.result.roomCode, '손님');
    mgr.disconnect(guest.session);
    const sink = new CaptureSink();
    const r = ok(mgr.resume('dummy', guest.result.roomId, guest.result.seatId, guest.result.reconnectKey, sink));
    expect(r.result.seatId).toBe(guest.result.seatId);
    expect(r.result.reconnectKey).toBe(guest.result.reconnectKey);
    expect(r.result.version).toBe(4); // join(2) → 끊김(3) → 복귀(4)
    expect((r.result.view as DummyView).me!.secret).toBe(secretFor(guest.result.seatId));
  });

  it('잘못된 키·없는 좌석·다른 좌석의 키 → bad-key', () => {
    const host = create();
    const guest = join(host.result.roomCode, '손님');
    const { roomId } = host.result;
    const bad = (seatId: string, key: string) => mgr.resume('dummy', roomId, seatId, key, new CaptureSink());
    expect(bad(host.result.seatId, 'x'.repeat(32))).toMatchObject({ ok: false, code: 'bad-key' });
    expect(bad(host.result.seatId, guest.result.reconnectKey)).toMatchObject({ ok: false, code: 'bad-key' });
    expect(bad('s_nonexistent', host.result.reconnectKey)).toMatchObject({ ok: false, code: 'bad-key' });
    expect(bad(host.result.seatId, '')).toMatchObject({ ok: false, code: 'bad-key' });
    expect(mgr.resume('dummy', roomId, host.result.seatId, 123 as unknown as string, new CaptureSink())).toMatchObject({
      ok: false,
      code: 'bad-request',
    });
    expect(mgr.resume('dummy', 'r_nope', host.result.seatId, host.result.reconnectKey, new CaptureSink())).toMatchObject({
      ok: false,
      code: 'room-not-found',
    });
    // 실패한 시도는 기존 세션에 영향이 없다
    expect(mgr.isActive(host.session)).toBe(true);
  });

  it('방 코드로는 기존 좌석을 얻을 수 없다(언제나 새 좌석, 남의 비밀 없음)', () => {
    const host = create('방장');
    mgr.disconnect(host.session);
    const intruder = join(host.result.roomCode, '방장'); // 같은 닉네임으로 시도
    expect(intruder.result.seatId).not.toBe(host.result.seatId);
    expect(intruder.result.reconnectKey).not.toBe(host.result.reconnectKey);
    expect(JSON.stringify(intruder.result)).not.toContain(secretFor(host.result.seatId));
    expect(mgr.snapshot('dummy', host.result.roomId)!.seats).toHaveLength(2);
  });

  it('gameId 네임스페이스: 다른 게임의 방 코드·방 id로는 들어갈 수 없다', () => {
    const host = create('방장', 'dummy');
    expect(mgr.join('other-game', host.result.roomCode, '손님', new CaptureSink())).toMatchObject({
      ok: false,
      code: 'room-not-found',
    });
    expect(
      mgr.resume('other-game', host.result.roomId, host.result.seatId, host.result.reconnectKey, new CaptureSink()),
    ).toMatchObject({ ok: false, code: 'room-not-found' });
    expect(mgr.create('no-such-game', '나', new CaptureSink())).toMatchObject({ ok: false, code: 'unknown-game' });
    expect(mgr.join('no-such-game', host.result.roomCode, '나', new CaptureSink())).toMatchObject({
      ok: false,
      code: 'unknown-game',
    });
  });

  it('방 코드는 gameId 안에서만 유일: 다른 게임은 같은 코드를 쓸 수 있다', () => {
    // 모든 바이트가 0 → 방 코드는 언제나 'AAAA'를 먼저 뽑는다
    let calls = 0;
    const rb = (n: number) => {
      calls++;
      const b = new Uint8Array(n);
      b.fill(calls); // 방 id·좌석 id·키는 서로 달라지게
      return b;
    };
    const t2 = new FakeTime();
    const s2 = new RoomStore(':memory:');
    const codeFirst = (n: number) => (n === 4 ? new Uint8Array(4) : rb(n));
    const m2 = new RoomManager({ store: s2, adapters: [adapter, other], clock: t2.clock, scheduler: t2.scheduler, randomBytes: codeFirst, logger });
    const a = ok(m2.create('dummy', '가', new CaptureSink()));
    const b = ok(m2.create('other-game', '나', new CaptureSink()));
    expect(a.result.roomCode).toBe('AAAA');
    expect(b.result.roomCode).toBe('AAAA');
    // 같은 게임에서는 'AAAA'가 이미 쓰이고 있으므로 만들 수 없다(무작위가 항상 AAAA라면 실패)
    expect(m2.create('dummy', '다', new CaptureSink())).toMatchObject({ ok: false });
    // 각자 자기 게임의 방으로 들어간다
    const ja = ok(m2.join('dummy', 'aaaa', '라', new CaptureSink()));
    const jb = ok(m2.join('other-game', 'aaaa', '마', new CaptureSink()));
    expect(ja.result.roomId).toBe(a.result.roomId);
    expect(jb.result.roomId).toBe(b.result.roomId);
    m2.shutdown();
    s2.close();
  });

  it('정원 초과 → room-full (maxSeats 및 어댑터 canJoin)', () => {
    const host = create();
    for (const n of ['둘', '셋', '넷']) join(host.result.roomCode, n);
    expect(mgr.join('dummy', host.result.roomCode, '다섯', new CaptureSink())).toMatchObject({ ok: false, code: 'room-full' });

    const small = createDummyAdapter({ gameId: 'small', maxSeats: 8, capacity: 2 });
    const s2 = new RoomStore(':memory:');
    const m2 = new RoomManager({ store: s2, adapters: [small], clock: time.clock, scheduler: time.scheduler, logger });
    const h = ok(m2.create('small', '방장', new CaptureSink()));
    ok(m2.join('small', h.result.roomCode, '둘', new CaptureSink()));
    expect(m2.join('small', h.result.roomCode, '셋', new CaptureSink())).toMatchObject({ ok: false, code: 'room-full' });
    m2.shutdown();
    s2.close();
  });

  it('시작 후 입장 → join-closed, 하지만 기존 좌석 복귀는 가능', () => {
    const host = create();
    const guest = join(host.result.roomCode, '손님');
    const rc = mgr.command(host.session, env(host, 'start'))!;
    expect(rc.status).toBe('accepted');
    expect(mgr.join('dummy', host.result.roomCode, '늦둥이', new CaptureSink())).toMatchObject({
      ok: false,
      code: 'join-closed',
    });
    mgr.disconnect(guest.session);
    expect(mgr.resume('dummy', guest.result.roomId, guest.result.seatId, guest.result.reconnectKey, new CaptureSink()).ok).toBe(true);
  });

  it('닉네임 검사 → bad-nickname (create·join 모두)', () => {
    const host = create();
    for (const bad of ['', '   ', '가\n나', '가\u{200B}나', '열세글자닉네임입니다요오오', 7]) {
      expect(mgr.create('dummy', bad, new CaptureSink())).toMatchObject({ ok: false, code: 'bad-nickname' });
      expect(mgr.join('dummy', host.result.roomCode, bad, new CaptureSink())).toMatchObject({ ok: false, code: 'bad-nickname' });
    }
    const p = join(host.result.roomCode, '  열두글자닉네임입니다요오  ');
    expect((p.result.view as DummyView).me!.nickname).toBe('열두글자닉네임입니다요오');
  });

  it('없는 방 코드·형식 틀린 코드 → room-not-found', () => {
    create();
    expect(mgr.join('dummy', 'ZZZZ', '손님', new CaptureSink())).toMatchObject({ ok: false, code: 'room-not-found' });
    expect(mgr.join('dummy', '!!', '손님', new CaptureSink())).toMatchObject({ ok: false, code: 'room-not-found' });
    expect(mgr.join('dummy', undefined, '손님', new CaptureSink())).toMatchObject({ ok: false, code: 'room-not-found' });
  });

  it('같은 좌석이 다시 resume → 이전 세션에 replaced 후 닫힘, 접속 상태 변화 없음', () => {
    const host = create();
    const guest = join(host.result.roomCode, '손님');
    const before = mgr.snapshot('dummy', host.result.roomId)!.version;
    const sink2 = new CaptureSink();
    const r = ok(mgr.resume('dummy', guest.result.roomId, guest.result.seatId, guest.result.reconnectKey, sink2));
    expect(guest.sink.last('replaced')).toBeDefined();
    expect(guest.sink.closed).toBe(true);
    expect(mgr.isActive(guest.session)).toBe(false);
    expect(mgr.isActive(r.session)).toBe(true);
    expect(mgr.snapshot('dummy', host.result.roomId)!.version).toBe(before);
    // 밀려난 세션의 명령·끊김은 무시된다
    expect(mgr.command(guest.session, env(guest, 'inc'))).toBeNull();
    expect(guest.sink.last('error')).toMatchObject({ code: 'no-session' });
    mgr.disconnect(guest.session);
    expect(mgr.isActive(r.session)).toBe(true);
    expect(mgr.snapshot('dummy', host.result.roomId)!.seats.find((s) => s.seatId === guest.result.seatId)!.connected).toBe(true);
  });

  it('같은 sink로 다시 resume하면 자기 자신을 끊지 않는다', () => {
    const host = create();
    const r = ok(mgr.resume('dummy', host.result.roomId, host.result.seatId, host.result.reconnectKey, host.sink));
    expect(host.sink.of('replaced')).toHaveLength(0);
    expect(host.sink.closed).toBe(false);
    expect(mgr.isActive(r.session)).toBe(true);
    expect(mgr.isActive(host.session)).toBe(false);
  });

  it('presence: 끊김·복귀 시 커밋하고 다른 좌석에 발행', () => {
    const host = create();
    const guest = join(host.result.roomCode, '손님');
    host.sink.clear();
    mgr.disconnect(guest.session);
    const st = host.sink.last('state')!;
    expect((st.view as DummyView).others[0]!.connected).toBe(false);
    expect(st.version).toBe(3);
    ok(mgr.resume('dummy', guest.result.roomId, guest.result.seatId, guest.result.reconnectKey, new CaptureSink()));
    expect((host.sink.last('state')!.view as DummyView).others[0]!.connected).toBe(true);
    expect(host.sink.last('state')!.version).toBe(4);
  });

  function env(p: Player, type: string, payload: unknown = {}, over: Partial<CommandEnvelope> = {}): CommandEnvelope {
    const snap = mgr.snapshot(p.result.gameId, p.result.roomId)!;
    return {
      gameId: p.result.gameId,
      roomId: p.result.roomId,
      commandId: newCommandId(),
      expectedVersion: snap.version,
      type,
      payload,
      ...over,
    };
  }

  it('export: 자기 좌석 데이터만, exportFor 없는 어댑터는 null', () => {
    const host = create();
    const guest = join(host.result.roomCode, '손님');
    expect(mgr.exportFor(guest.session)).toEqual({ counter: 0, mine: secretFor(guest.result.seatId) });
    const plain = createDummyAdapter({ gameId: 'plain', withExport: false });
    const s2 = new RoomStore(':memory:');
    const m2 = new RoomManager({ store: s2, adapters: [plain], clock: time.clock, scheduler: time.scheduler, logger });
    const h = ok(m2.create('plain', '방장', new CaptureSink()));
    expect(m2.exportFor(h.session)).toBeNull();
    m2.shutdown();
    s2.close();
  });
});

describe('RoomManager — 명령', () => {
  let time: FakeTime;
  let store: RoomStore;
  let adapter: ReturnType<typeof createDummyAdapter>;
  let mgr: RoomManager;
  let host: Player;
  let guest: Player;
  let third: Player;
  let logger: ReturnType<typeof quietLogger>;

  beforeEach(() => {
    time = new FakeTime();
    store = new RoomStore(':memory:');
    adapter = createDummyAdapter({ gameId: 'dummy', maxSeats: 4 });
    logger = quietLogger();
    mgr = new RoomManager({ store, adapters: [adapter], clock: time.clock, scheduler: time.scheduler, logger });
    const hs = new CaptureSink('host');
    const h = ok(mgr.create('dummy', '방장', hs));
    host = { session: h.session, result: h.result, sink: hs };
    const gs = new CaptureSink('guest');
    const g = ok(mgr.join('dummy', h.result.roomCode, '손님', gs));
    guest = { session: g.session, result: g.result, sink: gs };
    const ts = new CaptureSink('third');
    const t = ok(mgr.join('dummy', h.result.roomCode, '셋째', ts));
    third = { session: t.session, result: t.result, sink: ts };
    for (const p of [host, guest, third]) p.sink.clear();
  });
  afterEach(() => {
    mgr.shutdown();
    store.close();
  });

  const version = () => mgr.snapshot('dummy', host.result.roomId)!.version;
  const counter = () => (mgr.snapshot('dummy', host.result.roomId)!.state as { counter: number }).counter;
  const env = (type: string, payload: unknown = {}, over: Partial<CommandEnvelope> = {}): CommandEnvelope => ({
    gameId: 'dummy',
    roomId: host.result.roomId,
    commandId: newCommandId(),
    expectedVersion: version(),
    type,
    payload,
    ...over,
  });
  const send = (p: Player, e: CommandEnvelope): CommandReceipt => mgr.command(p.session, e)!;

  it('accepted: version+1, 발신자에게 receipt 먼저, 그다음 모든 좌석에 각자의 state', () => {
    const v0 = version();
    const e = env('inc', { by: 2 });
    const rc = send(guest, e);
    expect(rc).toMatchObject({ commandId: e.commandId, status: 'accepted', version: v0 + 1, result: { counter: 2 } });
    expect(rc.duplicate).toBeUndefined();
    expect(guest.sink.messages.map((m) => m.t)).toEqual(['receipt', 'state']);
    expect(guest.sink.messages[0]).toMatchObject({ t: 'receipt', serverNow: time.now });
    for (const p of [host, guest, third]) {
      const st = p.sink.last('state')!;
      expect(st.version).toBe(v0 + 1);
      expect((st.view as DummyView).counter).toBe(2);
      expect((st.view as DummyView).me!.seatId).toBe(p.result.seatId);
    }
    expect(host.sink.of('receipt')).toHaveLength(0);
  });

  it('같은 commandId 재전송 → 처음 영수증 그대로(duplicate) & 상태는 1회만 변경', () => {
    const e = env('inc');
    const first = send(guest, e);
    for (const p of [host, guest, third]) p.sink.clear();
    const again = send(guest, e);
    const again2 = send(guest, { ...e });
    expect(counter()).toBe(1);
    expect(adapter.calls.command).toBe(1);
    for (const r of [again, again2]) {
      expect(r).toMatchObject({ ...first, duplicate: true, currentVersion: first.version });
      expect((r.view as DummyView).counter).toBe(1);
    }
    // 중복은 아무 것도 발행하지 않는다
    expect(host.sink.messages).toHaveLength(0);
    expect(third.sink.messages).toHaveLength(0);
    expect(guest.sink.messages.map((m) => m.t)).toEqual(['receipt', 'receipt']);
  });

  it('중복 확인이 버전 검사보다 먼저: 버전이 올라간 뒤 재전송해도 stale이 아니라 원래 accepted', () => {
    const e = env('inc');
    const first = send(guest, e);
    send(host, env('inc'));
    send(third, env('inc'));
    expect(version()).toBe(first.version + 2);
    const again = send(guest, e); // expectedVersion은 이제 오래됨
    expect(again.status).toBe('accepted');
    expect(again.duplicate).toBe(true);
    expect(again.version).toBe(first.version);
    expect(again.currentVersion).toBe(first.version + 2);
    expect(counter()).toBe(3);
  });

  it('다른 좌석의 같은 commandId는 별개 명령', () => {
    const e = env('inc');
    const a = send(guest, e);
    const b = send(host, { ...e, expectedVersion: version() });
    expect(a.status).toBe('accepted');
    expect(b.status).toBe('accepted');
    expect(b.duplicate).toBeUndefined();
    expect(counter()).toBe(2);
  });

  it('stale: 오래된 expectedVersion → stale + 그 좌석의 최신 뷰(남의 비밀 없음), 저장되어 재전송도 같은 stale', () => {
    const old = version();
    send(host, env('inc'));
    for (const p of [host, guest, third]) p.sink.clear();
    const e = env('inc', {}, { expectedVersion: old });
    const rc = send(guest, e);
    expect(rc).toMatchObject({ status: 'stale', code: 'stale-version', version: old + 1, currentVersion: old + 1 });
    expect(typeof rc.message).toBe('string');
    const view = rc.view as DummyView;
    expect(view.me!.seatId).toBe(guest.result.seatId);
    expect(view.counter).toBe(1);
    const text = JSON.stringify(rc);
    expect(text).not.toContain(secretFor(host.result.seatId));
    expect(text).not.toContain(secretFor(third.result.seatId));
    expect(counter()).toBe(1);
    // stale은 아무 것도 발행하지 않는다
    expect(host.sink.messages).toHaveLength(0);

    send(host, env('inc')); // 버전이 또 바뀐 뒤
    const again = send(guest, { ...e, expectedVersion: version() }); // 같은 commandId → 같은 stale
    expect(again).toMatchObject({ status: 'stale', code: 'stale-version', version: old + 1, duplicate: true, currentVersion: old + 2 });
    expect(counter()).toBe(2);
    // 재시도는 새 commandId로
    expect(send(guest, env('inc')).status).toBe('accepted');
  });

  it('rejected: 상태 불변, 영수증 저장, 재전송도 같은 rejected', () => {
    const v0 = version();
    const e = env('fail');
    const rc = send(guest, e);
    expect(rc).toMatchObject({ status: 'rejected', code: 'nope', message: '일부러 거절했어요.', version: v0 });
    expect(version()).toBe(v0);
    expect(guest.sink.messages.map((m) => m.t)).toEqual(['receipt']);
    expect(host.sink.messages).toHaveLength(0);
    expect(send(guest, e)).toMatchObject({ status: 'rejected', code: 'nope', duplicate: true });
    expect(adapter.calls.command).toBe(1);
  });

  it('어댑터 예외 → rejected internal, 상태 불변(입력 변경도 되돌림), 서버는 계속 동작', () => {
    send(guest, env('inc'));
    const v = version();
    const rc = send(guest, env('boom'));
    expect(rc).toMatchObject({ status: 'rejected', code: 'internal', version: v });
    expect(counter()).toBe(1);
    expect(version()).toBe(v);
    expect(logger.errors.length).toBeGreaterThan(0);
    expect(send(guest, env('inc')).status).toBe('accepted');
    expect(counter()).toBe(2);
  });

  it('발신 좌석은 언제나 세션: payload의 좌석 정보는 무시', () => {
    const rc = send(guest, env('whoami', { seatId: host.result.seatId, by: host.result.seatId }));
    expect(rc.result).toEqual({ seatId: guest.result.seatId });
    const state = mgr.snapshot('dummy', host.result.roomId)!.state as { ops: Array<{ by: string }> };
    expect(state.ops.at(-1)!.by).toBe(guest.result.seatId);
    // 방장 전용 명령을 손님이 payload로 위장해도 거절
    expect(send(guest, env('start', { seatId: host.result.seatId, asHost: true })).code).toBe('not-host');
  });

  it('봉투의 gameId/roomId가 세션과 다르면 wrong-room (저장 안 함)', () => {
    const e = env('inc', {}, { roomId: 'r_other' });
    expect(send(guest, e)).toMatchObject({ status: 'rejected', code: 'wrong-room' });
    expect(send(guest, { ...env('inc'), gameId: 'other' })).toMatchObject({ code: 'wrong-room' });
    // 저장되지 않았으므로 같은 commandId로 올바른 방에 보내면 정상 처리
    expect(send(guest, { ...e, roomId: host.result.roomId, expectedVersion: version() }).status).toBe('accepted');
  });

  it('봉투 검사 위반 → bad-envelope (저장 안 함)', () => {
    const cases: unknown[] = [
      null,
      'x',
      { ...env('inc'), commandId: 'has space' },
      { ...env('inc'), commandId: '' },
      { ...env('inc'), commandId: 'a'.repeat(65) },
      { ...env('inc'), commandId: '한글' },
      { ...env('inc'), commandId: 12 },
      { ...env('inc'), expectedVersion: 1.5 },
      { ...env('inc'), expectedVersion: '3' },
      { ...env('inc'), expectedVersion: null },
      { ...env('inc'), type: '' },
      { ...env('inc'), type: 'x'.repeat(41) },
      { ...env('inc'), type: 5 },
    ];
    for (const c of cases) {
      const rc = mgr.command(guest.session, c)!;
      expect(rc.status, JSON.stringify(c)).toBe('rejected');
      expect(rc.code, JSON.stringify(c)).toMatch(/^(bad-envelope|wrong-room)$/);
    }
    expect(adapter.calls.command).toBe(0);
    expect(store.listReceipts('dummy', host.result.roomId)).toHaveLength(0);
    // 64자·허용 문자는 통과
    expect(send(guest, env('inc', {}, { commandId: 'A-z_0'.padEnd(64, 'x') })).status).toBe('accepted');
    expect(send(guest, env('x'.repeat(40))).code).toBe('unknown-command');
  });

  it('좌석별 뷰만 전송: 모든 sink 메시지에 다른 좌석의 비밀이 절대 없다', () => {
    const players = [host, guest, third];
    // 여러 종류의 메시지를 만들어 낸다
    send(host, env('inc'));
    send(guest, env('inc', {}, { expectedVersion: 1 })); // stale
    const dup = env('inc');
    send(third, dup);
    send(third, dup); // duplicate
    send(guest, env('fail'));
    mgr.disconnect(third.session);
    const t2 = new CaptureSink('third-2');
    const r = ok(mgr.resume('dummy', third.result.roomId, third.result.seatId, third.result.reconnectKey, t2));
    third = { ...third, session: r.session };
    send(host, env('start'));
    time.advance(5_000); // tick 발행
    mgr.exportFor(guest.session);
    for (const p of players) {
      const others = players.filter((q) => q !== p).map((q) => secretFor(q.result.seatId));
      const texts = [p.sink.text(), ...(p === third ? [t2.text(), JSON.stringify(r.result)] : [])];
      for (const text of texts) {
        expect(text).toContain(secretFor(p.result.seatId));
        for (const s of others) expect(text).not.toContain(s);
      }
    }
    expect(JSON.stringify(mgr.exportFor(guest.session))).not.toContain(secretFor(host.result.seatId));
  });

  it('명령 전에 tick을 적용: 시간이 지났으면 tick 커밋·발행 후 버전 검사(stale)', () => {
    send(host, env('start'));
    const v = version();
    const e = env('inc'); // v 기준
    // 타이머를 실행하지 않고 시계만 진행 → 명령 처리에서 tick이 먼저 반영된다
    time.now += 1_000;
    for (const p of [host, guest, third]) p.sink.clear();
    const rc = send(guest, e);
    expect(rc.status).toBe('stale');
    expect(rc.currentVersion).toBe(v + 1);
    expect((rc.view as DummyView).ticks).toBe(1);
    expect(guest.sink.messages.map((m) => m.t)).toEqual(['state', 'receipt']);
    expect((host.sink.last('state')!.view as DummyView).ticks).toBe(1);
  });

  it('stale 이후 중복 조회는 tick도 커밋하지 않는다', () => {
    send(host, env('start'));
    const e = env('inc');
    const first = send(guest, e);
    const v = version();
    time.now += 3_000; // tick이 필요한 시각이지만
    const dup = send(guest, e); // 중복 → 아무 것도 커밋하지 않음
    expect(dup.duplicate).toBe(true);
    expect(dup.version).toBe(first.version);
    expect(version()).toBe(v);
  });
});
