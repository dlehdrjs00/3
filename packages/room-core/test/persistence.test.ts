import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CommandEnvelope, CommandReceipt, GameAdapter } from '../src/contract';
import { RoomManager, type Session, type SessionResult } from '../src/manager';
import { RoomStore } from '../src/store';
import { createDummyAdapter, type DummyState, type DummyView } from './helpers/dummy-adapter';
import { CaptureSink, FakeTime, makeTempDir, newCommandId, quietLogger } from './helpers/harness';

function ok(res: SessionResult): Extract<SessionResult, { ok: true }> {
  if (!res.ok) throw new Error(`입장 실패: ${res.code} ${res.message}`);
  return res;
}

function envFor(mgr: RoomManager, s: Session, type: string, payload: unknown = {}, over: Partial<CommandEnvelope> = {}): CommandEnvelope {
  return {
    gameId: s.gameId,
    roomId: s.roomId,
    commandId: newCommandId(),
    expectedVersion: mgr.snapshot(s.gameId, s.roomId)!.version,
    type,
    payload,
    ...over,
  };
}

describe('타이머 tick 커밋·발행 (가짜 시계 + 수동 스케줄러)', () => {
  let time: FakeTime;
  let store: RoomStore;
  let mgr: RoomManager;
  beforeEach(() => {
    time = new FakeTime();
    store = new RoomStore(':memory:');
    mgr = new RoomManager({
      store,
      adapters: [createDummyAdapter({ tickMs: 1_000 })],
      clock: time.clock,
      scheduler: time.scheduler,
      logger: quietLogger(),
    });
  });
  afterEach(() => {
    mgr.shutdown();
    store.close();
  });

  it('nextWakeAt에 맞춰 깨어나 tick → 커밋(version+1) → 모든 좌석에 발행 → 재예약', () => {
    const hs = new CaptureSink();
    const h = ok(mgr.create('dummy', '방장', hs));
    const gs = new CaptureSink();
    ok(mgr.join('dummy', h.result.roomCode, '손님', gs));
    expect(time.pending()).toEqual([]); // 로비에서는 타이머 없음

    const start = time.now;
    mgr.command(h.session, envFor(mgr, h.session, 'start'));
    expect(time.pending()).toEqual([start + 1_000]);
    const v = mgr.snapshot('dummy', h.result.roomId)!.version;
    hs.clear();
    gs.clear();

    time.advance(999);
    expect(hs.messages).toHaveLength(0);
    time.advance(1);
    expect(mgr.snapshot('dummy', h.result.roomId)!.version).toBe(v + 1);
    for (const sink of [hs, gs]) {
      const st = sink.last('state')!;
      expect(st.version).toBe(v + 1);
      expect((st.view as DummyView).ticks).toBe(1);
      expect(st.serverNow).toBe(start + 1_000);
    }
    expect(time.pending()).toEqual([start + 2_000]);

    time.advance(3_000);
    expect((mgr.snapshot('dummy', h.result.roomId)!.state as DummyState).timer.ticks).toBe(4);
    expect(mgr.snapshot('dummy', h.result.roomId)!.version).toBe(v + 4);
    expect(hs.of('state')).toHaveLength(4);
    // DB에도 커밋되어 있다
    const row = store.loadAll()[0]!.room;
    expect(row.version).toBe(v + 4);
    expect((JSON.parse(row.stateJson) as DummyState).timer.ticks).toBe(4);
  });

  it('과거 시각의 nextWakeAt은 0ms로 예약된다', () => {
    const h = ok(mgr.create('dummy', '방장', new CaptureSink()));
    mgr.command(h.session, envFor(mgr, h.session, 'start'));
    // 타이머가 실행되지 못한 채 시간이 크게 흐른 상황(이벤트 루프 지연 등)
    time.now += 10_000;
    const sink = new CaptureSink();
    mgr.disconnect(h.session); // 처리 중 tick이 반영되고 재예약됨
    ok(mgr.resume('dummy', h.result.roomId, h.result.seatId, h.result.reconnectKey, sink));
    const ticks = (mgr.snapshot('dummy', h.result.roomId)!.state as DummyState).timer.ticks;
    expect(ticks).toBe(10);
    expect(time.pending()[0]).toBeGreaterThan(time.now);
  });

  it('nextWakeAt이 과거에 머무는 어댑터 버그에도 바쁜 반복 없이 물러난다', () => {
    const base = createDummyAdapter({ gameId: 'stuck' });
    const stuck: GameAdapter<DummyState, DummyView> = {
      ...base,
      gameId: 'stuck',
      nextWakeAt: () => 0, // 언제나 과거
      tick: () => null, // 그런데 변화도 없음
    };
    const s2 = new RoomStore(':memory:');
    const t2 = new FakeTime();
    const logger = quietLogger();
    const m2 = new RoomManager({ store: s2, adapters: [stuck], clock: t2.clock, scheduler: t2.scheduler, logger });
    ok(m2.create('stuck', '방장', new CaptureSink()));
    let fired = 0;
    const real = t2.scheduler.setTimeout;
    t2.scheduler.setTimeout = (fn, ms) => real(() => (fired++, fn()), ms);
    t2.advance(5_000);
    expect(fired).toBeLessThan(40);
    expect(t2.pending()[0]).toBeGreaterThan(t2.now - 1);
    m2.shutdown();
    s2.close();
  });

  it('tick 예외는 상태를 바꾸지 않고 서버는 계속 동작', () => {
    const base = createDummyAdapter({ gameId: 'flaky' });
    let explode = true;
    const flaky: GameAdapter<DummyState, DummyView> = {
      ...base,
      gameId: 'flaky',
      tick: (state, now) => {
        if (explode && state.timer.nextAt != null && now >= state.timer.nextAt) throw new Error('tick 폭발');
        return base.tick(state, now);
      },
    };
    const s2 = new RoomStore(':memory:');
    const t2 = new FakeTime();
    const m2 = new RoomManager({ store: s2, adapters: [flaky], clock: t2.clock, scheduler: t2.scheduler, logger: quietLogger() });
    const h = ok(m2.create('flaky', '방장', new CaptureSink()));
    m2.command(h.session, envFor(m2, h.session, 'start'));
    const v = m2.snapshot('flaky', h.result.roomId)!.version;
    t2.advance(1_000);
    expect(m2.snapshot('flaky', h.result.roomId)!.version).toBe(v);
    expect(m2.command(h.session, envFor(m2, h.session, 'inc'))!.status).toBe('accepted');
    explode = false;
    t2.advance(2_000);
    expect((m2.snapshot('flaky', h.result.roomId)!.state as DummyState).timer.ticks).toBeGreaterThan(0);
    m2.shutdown();
    s2.close();
  });
});

describe('서버 재시작 (같은 DB 파일)', () => {
  let tmp: ReturnType<typeof makeTempDir>;
  beforeEach(() => {
    tmp = makeTempDir();
  });
  afterEach(() => tmp.cleanup());

  it('방·버전·좌석 키·영수증 복원, 모든 좌석 끊김 반영, 타이머 재예약, 재시작 후 resume 성공', () => {
    const dbPath = join(tmp.dir, 'rooms.sqlite');
    const time = new FakeTime();
    const adapter = createDummyAdapter({ tickMs: 1_000 });

    // 1차 서버
    let store = new RoomStore(dbPath);
    let mgr = new RoomManager({ store, adapters: [adapter], clock: time.clock, scheduler: time.scheduler, logger: quietLogger() });
    const h = ok(mgr.create('dummy', '방장', new CaptureSink()));
    const g = ok(mgr.join('dummy', h.result.roomCode, '손님', new CaptureSink()));
    const incEnv = envFor(mgr, g.session, 'inc', { by: 5 });
    const accepted = mgr.command(g.session, incEnv)!;
    const staleEnv = envFor(mgr, h.session, 'inc', {}, { expectedVersion: 1 });
    const stale = mgr.command(h.session, staleEnv)!;
    expect(stale.status).toBe('stale');
    mgr.command(h.session, envFor(mgr, h.session, 'start'));
    time.advance(2_500); // tick 2회
    const before = mgr.snapshot('dummy', h.result.roomId)!;
    expect((before.state as DummyState).timer.ticks).toBe(2);
    expect(before.seats.every((s) => s.connected)).toBe(true);

    // 비정상 종료 흉내: 정리 없이 타이머만 멈추고 DB를 닫는다(끊김 반영 전)
    mgr.shutdown();
    store.close();
    time.timers.clear();
    time.now += 300; // 다음 tick(3000ms 지점) 전에 다시 켜진다

    // 2차 서버
    store = new RoomStore(dbPath);
    mgr = new RoomManager({ store, adapters: [adapter], clock: time.clock, scheduler: time.scheduler, logger: quietLogger() });
    const after = mgr.snapshot('dummy', h.result.roomId)!;
    expect(after.roomCode).toBe(before.roomCode);
    expect(after.seed).toBe(before.seed);
    expect(after.version).toBe(before.version + 1); // 모든 좌석 끊김 반영(한 번에 커밋)
    expect(after.seats.map((s) => s.seatId)).toEqual([h.result.seatId, g.result.seatId]);
    expect((after.state as DummyState).seats.every((s) => !s.connected)).toBe(true);
    expect((after.state as DummyState).counter).toBe(5);
    // 타이머 재예약: 다음 tick 시각(3000ms 지점)
    expect(after.timerAt).toBe((before.state as DummyState).timer.nextAt);
    expect(time.pending()).toEqual([(before.state as DummyState).timer.nextAt]);

    // 재시작 후 resume 성공(같은 키), 잘못된 키는 거절
    expect(mgr.resume('dummy', h.result.roomId, h.result.seatId, g.result.reconnectKey, new CaptureSink())).toMatchObject({
      ok: false,
      code: 'bad-key',
    });
    const gs = new CaptureSink();
    const g2 = ok(mgr.resume('dummy', g.result.roomId, g.result.seatId, g.result.reconnectKey, gs));
    expect((g2.result.view as DummyView).counter).toBe(5);
    expect((g2.result.view as DummyView).me!.seatId).toBe(g.result.seatId);

    // 영수증 복원: 같은 commandId 재전송 → 처음 영수증(accepted·stale) 그대로
    const dupAccepted = mgr.command(g2.session, incEnv)!;
    expect(dupAccepted).toMatchObject({ ...stripVolatile(accepted), duplicate: true });
    const h2 = ok(mgr.resume('dummy', h.result.roomId, h.result.seatId, h.result.reconnectKey, new CaptureSink()));
    const dupStale = mgr.command(h2.session, staleEnv)!;
    expect(dupStale).toMatchObject({ ...stripVolatile(stale), duplicate: true });
    expect((mgr.snapshot('dummy', h.result.roomId)!.state as DummyState).counter).toBe(5);

    // 재예약된 타이머가 실제로 동작
    gs.clear();
    time.advanceTo((before.state as DummyState).timer.nextAt!);
    expect((gs.last('state')!.view as DummyView).ticks).toBe(3);

    // 방 코드로 새 입장은 여전히 가능(로비가 아니므로 join-closed)
    expect(mgr.join('dummy', h.result.roomCode, '새손님', new CaptureSink())).toMatchObject({ ok: false, code: 'join-closed' });
    mgr.shutdown();
    store.close();
  });

  it('등록되지 않은 게임의 방은 건드리지 않고 남겨 둔다', () => {
    const dbPath = join(tmp.dir, 'rooms.sqlite');
    const time = new FakeTime();
    let store = new RoomStore(dbPath);
    let mgr = new RoomManager({ store, adapters: [createDummyAdapter({ gameId: 'a' })], clock: time.clock, scheduler: time.scheduler, logger: quietLogger() });
    ok(mgr.create('a', '방장', new CaptureSink()));
    mgr.shutdown();
    store.close();
    store = new RoomStore(dbPath);
    mgr = new RoomManager({ store, adapters: [createDummyAdapter({ gameId: 'b' })], clock: time.clock, scheduler: time.scheduler, logger: quietLogger() });
    expect(mgr.roomCount()).toBe(0);
    expect(store.countRooms()).toBe(1);
    mgr.shutdown();
    store.close();
  });
});

describe('보관 기한 sweep', () => {
  it('updated_at + retentionMs < now 인 방은 방·좌석·영수증 삭제, 그 방으로 resume → room-not-found', () => {
    const time = new FakeTime();
    const store = new RoomStore(':memory:');
    const retentionMs = 60_000;
    const mgr = new RoomManager({
      store,
      adapters: [createDummyAdapter({ retentionMs })],
      clock: time.clock,
      scheduler: time.scheduler,
      logger: quietLogger(),
    });
    const hs = new CaptureSink();
    const h = ok(mgr.create('dummy', '방장', hs));
    const g = ok(mgr.join('dummy', h.result.roomCode, '손님', new CaptureSink()));
    mgr.command(g.session, envFor(mgr, g.session, 'inc'));
    mgr.command(g.session, envFor(mgr, g.session, 'fail'));
    mgr.disconnect(g.session);
    const keep = ok(mgr.create('dummy', '다른방', new CaptureSink()));

    time.advance(30_000);
    // 다른 방은 계속 활동
    mgr.command(keep.session, envFor(mgr, keep.session, 'inc'));
    time.advance(30_000);
    expect(mgr.sweep(time.now)).toBe(0); // 정확히 기한(=)은 아직 보관
    time.advance(1);
    expect(store.listReceipts('dummy', h.result.roomId).length).toBe(2);
    expect(mgr.sweep(time.now)).toBe(1);

    expect(mgr.roomCount()).toBe(1);
    expect(store.countRooms()).toBe(1);
    expect(store.listReceipts('dummy', h.result.roomId)).toEqual([]);
    expect(store.loadAll().map((r) => r.room.roomId)).toEqual([keep.result.roomId]);
    expect(store.loadAll()[0]!.seats).toHaveLength(1);
    // 접속해 있던 세션은 안내 후 닫힘
    expect(hs.last('error')).toMatchObject({ code: 'room-expired' });
    expect(hs.closed).toBe(true);
    expect(mgr.isActive(h.session)).toBe(false);

    expect(mgr.resume('dummy', g.result.roomId, g.result.seatId, g.result.reconnectKey, new CaptureSink())).toMatchObject({
      ok: false,
      code: 'room-not-found',
    });
    expect(mgr.join('dummy', h.result.roomCode, '손님', new CaptureSink())).toMatchObject({ ok: false, code: 'room-not-found' });
    mgr.shutdown();
    store.close();
  });

  it('sweep 전이라도 기한이 지난 방으로의 resume은 room-not-found (즉시 정리)', () => {
    const time = new FakeTime();
    const store = new RoomStore(':memory:');
    const mgr = new RoomManager({ store, adapters: [createDummyAdapter({ retentionMs: 1_000 })], clock: time.clock, scheduler: time.scheduler, logger: quietLogger() });
    const h = ok(mgr.create('dummy', '방장', new CaptureSink()));
    mgr.disconnect(h.session);
    time.advance(1_001);
    expect(mgr.resume('dummy', h.result.roomId, h.result.seatId, h.result.reconnectKey, new CaptureSink())).toMatchObject({
      ok: false,
      code: 'room-not-found',
    });
    expect(store.countRooms()).toBe(0);
    mgr.shutdown();
    store.close();
  });

  it('재시작 시 이미 기한이 지난 방은 불러오지 않고 삭제', () => {
    const tmp = makeTempDir();
    try {
      const dbPath = join(tmp.dir, 'r.sqlite');
      const time = new FakeTime();
      const adapter = createDummyAdapter({ retentionMs: 10_000 });
      let store = new RoomStore(dbPath);
      let mgr = new RoomManager({ store, adapters: [adapter], clock: time.clock, scheduler: time.scheduler, logger: quietLogger() });
      ok(mgr.create('dummy', '방장', new CaptureSink()));
      mgr.shutdown();
      store.close();
      time.now += 10_001;
      store = new RoomStore(dbPath);
      mgr = new RoomManager({ store, adapters: [adapter], clock: time.clock, scheduler: time.scheduler, logger: quietLogger() });
      expect(mgr.roomCount()).toBe(0);
      expect(store.countRooms()).toBe(0);
      mgr.shutdown();
      store.close();
    } finally {
      tmp.cleanup();
    }
  });
});

/** 처음 응답에만 붙는 view/currentVersion은 비교에서 뺀다 */
function stripVolatile(r: CommandReceipt): CommandReceipt {
  const { view: _v, currentVersion: _c, duplicate: _d, ...rest } = r;
  return rest;
}
