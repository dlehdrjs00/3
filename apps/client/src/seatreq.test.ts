/**
 * 좌석 요청 흐름(seatreq.ts) 단위 시험 — 좌석 복구 계약 v2 R3·R4·R6·R7을 클라이언트 쪽에서.
 * 가짜 연결(create/join/recover 결과를 시험이 정함)과 가짜 저장소로 확인한다:
 * - joined(새로 실행·recovered) → 좌석 저장 뒤 그 키의 기록 삭제
 * - 결과 미확인(UNCONFIRMED·떠남) → 기록을 남기고(released) 다시 누르면 같은 키
 * - 한 번도 싣지 않음 → 기록 삭제 / 서버 거절 → 이 탭 기록만 삭제 / 빈도 제한 → 남김
 * - REQUEST_EXPIRED·REQUEST_KEY_REUSED → 그 키 기록 삭제 후 새 키로 한 번만
 * - 떠난 뒤 늦게 온 joined → 좌석만 저장
 * - 확인(sweep): 주인 없는 키는 recover(abandon=true), 다른 탭이 기다리는 키는 건드리지 않거나(peekLive면 abandon 없이 읽기만),
 *   찾으면 좌석 저장, 없으면 삭제, 연결 실패면 남기고 멈춤, 제한 벌점 중이면 확인 연결을 열지 않음, 한 번에 최대 8개
 * - 다른 참가자의 키로는 내 기기 기록이 없으므로 확인 대상이 아니다(초대 코드·방 ID만으로 recover하지 않음)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JoinResult, ServerMessage } from '../../../packages/room-core/src/contracts.ts';
import { FakeLocalStorage, installWindow, uninstallWindow, type FakeEnv } from './test-fakes.ts';

type P = typeof import('./pending.ts');
type S = typeof import('./seatreq.ts');
type St = typeof import('./storage.ts');
type N = typeof import('./net.ts');

const GAME = 'word-mass';
const OLD = 'room_OLDOLDOLDOLD';
let env: FakeEnv;
let p: P;
let s: S;
let st: St;
let net: N;

async function load(): Promise<void> {
  vi.resetModules();
  p = await import('./pending.ts');
  s = await import('./seatreq.ts');
  st = await import('./storage.ts');
  net = await import('./net.ts');
}

function result(key: string, over: Partial<JoinResult> = {}): JoinResult {
  return { gameId: GAME, roomId: 'room_NEWNEWNEWNEW', seatId: 'A', reconnectKey: key, version: 1, view: { code: 'K7QX2M' }, ...over };
}

type Call = { kind: 'create' | 'join'; arg: unknown; key: string | undefined; onLate?: (m: ServerMessage) => void; signal?: AbortSignal };

function fakeConn(answer: (c: Call, n: number) => Promise<JoinResult>): { conn: import('./seatreq.ts').SeatConn; calls: Call[] } {
  const calls: Call[] = [];
  const run = (kind: 'create' | 'join', arg: unknown, o: { signal?: AbortSignal; requestKey?: string; onLate?: (m: ServerMessage) => void }): Promise<JoinResult> => {
    const c: Call = { kind, arg, key: o.requestKey, onLate: o.onLate, signal: o.signal };
    calls.push(c);
    return answer(c, calls.length);
  };
  return { conn: { create: (o, opts) => run('create', o, opts), join: (code, opts) => run('join', code, opts) }, calls };
}

const err = (code: string, info: { reply?: boolean; maybeSent?: boolean }): Error => new net.TransportError(code, code, info);
const rematchReq = (conn: import('./seatreq.ts').SeatConn, extra: Partial<import('./seatreq.ts').SeatRequest> = {}): import('./seatreq.ts').SeatRequest => ({
  spec: { kind: 'create', gameId: GAME, params: { rematchOf: OLD }, purpose: p.rematchPurpose(OLD) },
  shared: true,
  conn,
  ...extra,
});

beforeEach(async () => {
  env = installWindow(new FakeLocalStorage());
  await load();
});

afterEach(() => {
  vi.useRealTimers();
  uninstallWindow();
});

describe('sendSeatRequest', () => {
  it('보내기 전에 기록을 적고(그 키로 보냄) joined면 좌석을 먼저 저장한 뒤 그 키의 기록을 모두 지운다', async () => {
    let seenRecords = 0;
    const { conn, calls } = fakeConn(async (c) => {
      seenRecords = p.listRecords().filter((r) => r.key === c.key).length;
      return result(c.key as string, { recovered: true });
    });
    const r = await s.sendSeatRequest(rematchReq(conn));
    expect(seenRecords).toBe(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ kind: 'create', arg: { rematchOf: OLD } });
    expect(r.reconnectKey).toBe(calls[0].key);
    expect(st.loadSeat('room_NEWNEWNEWNEW')).toEqual({ roomId: 'room_NEWNEWNEWNEW', seatId: 'A', reconnectKey: calls[0].key, code: 'K7QX2M' });
    expect(p.listRecords()).toEqual([]);
  });

  it('결과 미확인(UNCONFIRMED)이면 기록을 남기고(released) 같은 화면에서 다시 누르면 같은 기록·같은 키로 보낸다', async () => {
    let held: import('./pending.ts').PendingRecord | null = null;
    const { conn, calls } = fakeConn(async (_c, n) => {
      if (n === 1) throw err('UNCONFIRMED', { maybeSent: true });
      return result(calls[1].key as string);
    });
    await expect(s.sendSeatRequest(rematchReq(conn, { onRecord: (r) => (held = r) }))).rejects.toMatchObject({ code: 'UNCONFIRMED' });
    const left = p.listRecords();
    expect(left).toHaveLength(1);
    expect(left[0].released).toBe(true);
    expect(p.isWaitingHere(left[0].id)).toBe(false);
    await s.sendSeatRequest(rematchReq(conn, { reuse: held }));
    expect(calls[1].key).toBe(calls[0].key);
    expect(p.listRecords()).toEqual([]);
  });

  it('한 번도 싣지 못했으면(CONNECT_TIMEOUT·떠남) 기록을 지운다. 실은 뒤 떠났으면 남긴다', async () => {
    const a = fakeConn(async () => {
      throw err('CONNECT_TIMEOUT', {});
    });
    await expect(s.sendSeatRequest(rematchReq(a.conn))).rejects.toMatchObject({ code: 'CONNECT_TIMEOUT' });
    expect(p.listRecords()).toEqual([]);
    const b = fakeConn(async () => {
      throw err('CANCELLED', { maybeSent: false });
    });
    await expect(s.sendSeatRequest(rematchReq(b.conn))).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(p.listRecords()).toEqual([]);
    const c = fakeConn(async () => {
      throw err('CANCELLED', { maybeSent: true });
    });
    await expect(s.sendSeatRequest(rematchReq(c.conn))).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(p.listRecords()).toHaveLength(1);
  });

  it('서버 거절(REMATCH_EXISTS 등)은 이 탭 기록만 지운다(같은 키를 기다리는 다른 탭 기록은 남음). 빈도 제한·일시 오류는 남긴다', async () => {
    // 다른 탭이 같은 새 판 키로 기다리는 중
    const other = await (async () => {
      vi.resetModules();
      const p2: P = await import('./pending.ts');
      const r = p2.openRecord({ kind: 'create', gameId: GAME, params: { rematchOf: OLD }, purpose: p2.rematchPurpose(OLD) }, { shared: true });
      return r;
    })();
    const { conn, calls } = fakeConn(async () => {
      throw err('REMATCH_EXISTS', { reply: true, maybeSent: true });
    });
    await expect(s.sendSeatRequest(rematchReq(conn))).rejects.toMatchObject({ code: 'REMATCH_EXISTS' });
    expect(calls[0].key).toBe(other.key);
    expect(p.listRecords().map((r) => r.id)).toEqual([other.id]);
    for (const code of ['RATE_LIMITED', 'INTERNAL', 'CLOSED']) {
      const x = fakeConn(async () => {
        throw err(code, { reply: true, maybeSent: true });
      });
      await expect(s.sendSeatRequest({ spec: { kind: 'join', gameId: GAME, params: 'ZZZZZZ', purpose: p.joinPurpose('ZZZZZZ') }, shared: true, conn: x.conn })).rejects.toMatchObject({ code });
      expect(p.recordsFor('join:ZZZZZZ')).toHaveLength(1);
    }
  });

  it('REQUEST_EXPIRED·REQUEST_KEY_REUSED: 그 키 기록(다른 탭 것 포함)을 지우고 새 키로 한 번만 다시 보낸다', async () => {
    for (const code of ['REQUEST_EXPIRED', 'REQUEST_KEY_REUSED']) {
      const { conn, calls } = fakeConn(async (c, n) => {
        if (n === 1) throw err(code, { reply: true, maybeSent: true });
        return result(c.key as string);
      });
      await s.sendSeatRequest(rematchReq(conn));
      expect(calls).toHaveLength(2);
      expect(calls[1].key).not.toBe(calls[0].key);
      expect(p.listRecords()).toEqual([]);
    }
    // 두 번째도 만료면 더 보내지 않는다
    const { conn, calls } = fakeConn(async () => {
      throw err('REQUEST_EXPIRED', { reply: true, maybeSent: true });
    });
    await expect(s.sendSeatRequest(rematchReq(conn))).rejects.toMatchObject({ code: 'REQUEST_EXPIRED' });
    expect(calls).toHaveLength(2);
    expect(p.listRecords()).toEqual([]);
  });

  it('떠난 뒤 늦게 온 joined는 좌석만 저장하고 기록을 지운다(자동 이동 없음). 늦은 거절은 기록을 지운다', async () => {
    let lateFn: ((m: ServerMessage) => void) | undefined;
    const { conn } = fakeConn(async (c) => {
      lateFn = c.onLate;
      throw err('CANCELLED', { maybeSent: true });
    });
    await expect(s.sendSeatRequest({ spec: { kind: 'join', gameId: GAME, params: 'K7QX2M', purpose: p.joinPurpose('K7QX2M') }, shared: true, conn })).rejects.toMatchObject({
      code: 'CANCELLED',
    });
    const rec = p.listRecords()[0];
    expect(rec.released).toBe(true);
    lateFn?.({ t: 'joined', reqId: 'x', result: result(rec.key, { roomId: 'room_JOINJOINJOIN', seatId: 'B', view: { code: 'K7QX2M' } }) });
    expect(st.findSeatByCode('K7QX2M')).toMatchObject({ roomId: 'room_JOINJOINJOIN', seatId: 'B', reconnectKey: rec.key });
    expect(p.listRecords()).toEqual([]);
  });
});

describe('sweepRecords(주인 없는 기록 확인)', () => {
  function probe(answer: (key: string, abandon: boolean) => Promise<JoinResult>): { open: () => import('./seatreq.ts').ProbeConn; calls: Array<{ key: string; abandon: boolean }>; disposed: () => number } {
    const calls: Array<{ key: string; abandon: boolean }> = [];
    let disposed = 0;
    return {
      open: () => ({
        recover: (key: string, abandon: boolean) => {
          calls.push({ key, abandon });
          return answer(key, abandon);
        },
        dispose: () => {
          disposed += 1;
        },
      }),
      calls,
      disposed: () => disposed,
    };
  }
  const main = { penalized: () => false };

  async function orphanFromOtherTab(spec: Parameters<P['openRecord']>[0], shared = true): Promise<import('./pending.ts').PendingRecord> {
    vi.resetModules();
    const other: P = await import('./pending.ts');
    const r = other.openRecord(spec, { shared });
    other.beginWaiting(r.id);
    other.endWaiting(r.id); // 떠남·새로 고침(released)
    vi.resetModules();
    p = await import('./pending.ts');
    s = await import('./seatreq.ts');
    st = await import('./storage.ts');
    net = await import('./net.ts');
    return r;
  }

  it('확인할 것이 없으면 확인 연결을 열지 않는다', async () => {
    const pr = probe(async () => result('x'));
    const res = await s.sweepRecords({ openProbe: pr.open, main });
    expect(res).toEqual({ found: [], cleared: 0, unchecked: 0, waitingElsewhere: 0 });
    expect(pr.disposed()).toBe(0);
  });

  it('주인 없는 키: recover(abandon=true). 찾으면 좌석 저장·기록 삭제, 없으면(묘비 남김) 삭제, 만료면 삭제', async () => {
    const a = await orphanFromOtherTab({ kind: 'create', gameId: GAME, params: { rematchOf: OLD }, purpose: `rematch:${OLD}` });
    const b = await orphanFromOtherTab({ kind: 'join', gameId: GAME, params: 'ZZZZZZ', purpose: 'join:ZZZZZZ' });
    const c = await orphanFromOtherTab({ kind: 'create', gameId: GAME, params: {}, purpose: 'create' }, false);
    const pr = probe(async (key) => {
      if (key === a.key) return result(key, { recovered: true, view: { code: 'K7QX2M' } });
      if (key === b.key) throw err('REQUEST_NOT_FOUND', { reply: true, maybeSent: true });
      throw err('REQUEST_EXPIRED', { reply: true, maybeSent: true });
    });
    const res = await s.sweepRecords({ openProbe: pr.open, main });
    const byKey = (x: { key: string }, y: { key: string }): number => (x.key < y.key ? -1 : 1);
    expect([...pr.calls].sort(byKey)).toEqual(
      [
        { key: a.key, abandon: true },
        { key: b.key, abandon: true },
        { key: c.key, abandon: true },
      ].sort(byKey),
    );
    expect(res.found).toEqual([{ roomId: 'room_NEWNEWNEWNEW', seatId: 'A', reconnectKey: a.key, code: 'K7QX2M' }]);
    expect(res.cleared).toBe(2);
    expect(st.findSeatByCode('K7QX2M')?.reconnectKey).toBe(a.key);
    expect(p.listRecords()).toEqual([]);
    expect(pr.disposed()).toBe(1);
  });

  it('다른 탭이 아직 기다리는 키는 건드리지 않는다. peekLive면 abandon 없이 읽기만 하고 없으면 그대로 둔다', async () => {
    vi.resetModules();
    const other: P = await import('./pending.ts');
    const live = other.openRecord({ kind: 'create', gameId: GAME, params: { rematchOf: OLD }, purpose: `rematch:${OLD}` }, { shared: true });
    other.beginWaiting(live.id);
    const pr = probe(async () => {
      throw err('REQUEST_NOT_FOUND', { reply: true, maybeSent: true });
    });
    const res = await s.sweepRecords({ openProbe: pr.open, main });
    expect(res.waitingElsewhere).toBe(1);
    expect(pr.calls).toEqual([]);
    const res2 = await s.sweepRecords({ openProbe: pr.open, main, peekLive: true });
    expect(pr.calls).toEqual([{ key: live.key, abandon: false }]);
    expect(res2.waitingElsewhere).toBe(1);
    expect(p.listRecords().map((r) => r.id)).toEqual([live.id]);
    other.endWaiting(live.id);
  });

  it('이 탭이 지금 보내는 키는 건너뛴다(그 화면이 다룬다)', async () => {
    const r = p.openRecord({ kind: 'join', gameId: GAME, params: 'K7QX2M', purpose: 'join:K7QX2M' }, { shared: true });
    p.beginWaiting(r.id);
    const pr = probe(async () => result('x'));
    const res = await s.sweepRecords({ openProbe: pr.open, main, peekLive: true });
    expect(pr.calls).toEqual([]);
    expect(res).toEqual({ found: [], cleared: 0, unchecked: 0, waitingElsewhere: 0 });
    p.endWaiting(r.id);
  });

  it('연결 실패면 남기고 그 확인을 멈춘다. 빈도 제한·일시 오류도 남긴다. 화면 연결이 제한 벌점 중이면 확인 연결을 열지 않는다', async () => {
    const a = await orphanFromOtherTab({ kind: 'create', gameId: GAME, params: { rematchOf: OLD }, purpose: `rematch:${OLD}` });
    const b = await orphanFromOtherTab({ kind: 'join', gameId: GAME, params: 'ZZZZZZ', purpose: 'join:ZZZZZZ' });
    const down = probe(async () => {
      throw err('CONNECT_TIMEOUT', {});
    });
    const r1 = await s.sweepRecords({ openProbe: down.open, main });
    expect(down.calls).toHaveLength(1);
    expect(r1.unchecked).toBe(2);
    expect(p.listRecords()).toHaveLength(2);
    const limited = probe(async () => {
      throw err('RATE_LIMITED', { reply: true, maybeSent: true });
    });
    const r2 = await s.sweepRecords({ openProbe: limited.open, main });
    expect(limited.calls.map((c) => c.key).sort()).toEqual([a.key, b.key].sort());
    expect(r2.unchecked).toBe(2);
    expect(p.listRecords()).toHaveLength(2);
    const never = probe(async () => result('x'));
    const r3 = await s.sweepRecords({ openProbe: never.open, main: { penalized: () => true } });
    expect(never.calls).toEqual([]);
    expect(never.disposed()).toBe(0);
    expect(r3.unchecked).toBe(2);
  });

  it('한 번에 최대 8개 키만 확인한다(확인 연결 토큰 버킷 안)', async () => {
    for (let i = 0; i < 10; i++) await orphanFromOtherTab({ kind: 'join', gameId: GAME, params: `CODE${i}A`, purpose: `join:CODE${i}A` });
    const pr = probe(async () => {
      throw err('REQUEST_NOT_FOUND', { reply: true, maybeSent: true });
    });
    const res = await s.sweepRecords({ openProbe: pr.open, main });
    expect(pr.calls).toHaveLength(s.SWEEP_MAX_KEYS);
    expect(res.cleared).toBe(8);
    expect(res.unchecked).toBe(2);
    expect(p.listRecords()).toHaveLength(2);
  });

  it('동시에 불러도 차례로 돈다(확인 연결을 한 번에 하나만)', async () => {
    await orphanFromOtherTab({ kind: 'join', gameId: GAME, params: 'ZZZZZZ', purpose: 'join:ZZZZZZ' });
    let open = 0;
    let maxOpen = 0;
    const mk = (): import('./seatreq.ts').ProbeConn => {
      open += 1;
      maxOpen = Math.max(maxOpen, open);
      return {
        recover: async () => {
          await new Promise((r) => setTimeout(r, 5));
          throw err('REQUEST_NOT_FOUND', { reply: true, maybeSent: true });
        },
        dispose: () => {
          open -= 1;
        },
      };
    };
    await Promise.all([s.sweepRecords({ openProbe: mk, main }), s.sweepRecords({ openProbe: mk, main }), s.sweepRecords({ openProbe: mk, main })]);
    expect(maxOpen).toBe(1);
    expect(p.listRecords()).toEqual([]);
    void env;
  });

  it('이 서버로 확인할 수 없는 키(모르는 메시지 등)는 24시간 묶이지 않게 지운다', async () => {
    await orphanFromOtherTab({ kind: 'join', gameId: GAME, params: 'ZZZZZZ', purpose: 'join:ZZZZZZ' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const pr = probe(async () => {
      throw err('UNKNOWN_TYPE', { reply: true, maybeSent: true });
    });
    const res = await s.sweepRecords({ openProbe: pr.open, main });
    expect(res.cleared).toBe(1);
    expect(p.listRecords()).toEqual([]);
    // 로그에 키·기록 원문이 없다
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/[A-Za-z0-9_-]{43}/);
    warn.mockRestore();
  });
});

describe('기기 공유 기록 열기와 탭 사이 잠금(R7)', () => {
  it('navigator.locks가 있으면 기기 공유 요청(새 판·코드 입장)만 잠금 wm:req:<목적> 안에서 기록을 연다. 방 만들기는 잠그지 않는다', async () => {
    const names: string[] = [];
    vi.stubGlobal('navigator', {
      locks: {
        request: async (name: string, _o: unknown, cb: () => unknown) => {
          names.push(name);
          return cb();
        },
      },
    });
    try {
      const { conn, calls } = fakeConn(async (c) => result(c.key as string));
      await s.sendSeatRequest(rematchReq(conn));
      await s.sendSeatRequest({ spec: { kind: 'join', gameId: GAME, params: 'K7QX2M', purpose: 'join:K7QX2M' }, shared: true, conn });
      await s.sendSeatRequest({ spec: { kind: 'create', gameId: GAME, params: {}, purpose: 'create' }, shared: false, conn });
      expect(names).toEqual([`wm:req:rematch:${OLD}`, 'wm:req:join:K7QX2M']);
      expect(calls).toHaveLength(3);
      expect(p.listRecords()).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('findSameDeviceJoinSeat(같은 기기 두 탭 같은 코드 입장, ROOM_FULL 뒤 확인)', () => {
  const CODE = 'K7QX2M';
  const ROOM = 'room_JOINJOINJOIN';
  const spec = (code = CODE): import('./pending.ts').RecordSpec => ({ kind: 'join', gameId: GAME, params: code, purpose: `join:${code}` });
  const main = { penalized: () => false };
  const K = 'k'.repeat(43);

  function probe(answer: (key: string, abandon: boolean) => Promise<JoinResult>): { open: () => import('./seatreq.ts').ProbeConn; calls: Array<{ key: string; abandon: boolean }> } {
    const calls: Array<{ key: string; abandon: boolean }> = [];
    return {
      open: () => ({
        recover: (key: string, abandon: boolean) => {
          calls.push({ key, abandon });
          return answer(key, abandon);
        },
        dispose: () => undefined,
      }),
      calls,
    };
  }
  const sweepWith = (pr: { open: () => import('./seatreq.ts').ProbeConn }) => (o: import('./seatreq.ts').SweepOptions) => s.sweepRecords({ ...o, openProbe: pr.open, main });

  /** 같은 저장소를 쓰는 다른 탭(모듈 인스턴스). 이 탭 모듈은 다시 읽는다 */
  async function otherTab(): Promise<P> {
    vi.resetModules();
    const other: P = await import('./pending.ts');
    await load();
    return other;
  }

  it('이 기기에 그 코드 좌석이 이미 저장돼 있으면(다른 탭이 먼저 앉아 저장) 확인 연결·기다림 없이 그 좌석', async () => {
    st.saveSeat({ roomId: ROOM, seatId: 'B', reconnectKey: K, code: CODE });
    const sweep = vi.fn();
    const waitChange = vi.fn();
    expect(await s.findSameDeviceJoinSeat('k7qx2m', { sweep, waitChange })).toEqual({ roomId: ROOM, seatId: 'B', reconnectKey: K, code: CODE });
    expect(sweep).not.toHaveBeenCalled();
    expect(waitChange).not.toHaveBeenCalled();
  });

  it('다른 탭이 아직 기다리는 같은 코드 입장 기록(다른 키)은 recover로 읽기만(abandon 없음) → 좌석 저장. 이 탭의 키(ROOM_FULL)는 확인하지 않는다', async () => {
    const other = await otherTab();
    const theirs = other.openRecord(spec(), { shared: false });
    other.beginWaiting(theirs.id);
    const mine = p.openRecord(spec(), { shared: false });
    expect(mine.key).not.toBe(theirs.key);
    const pr = probe(async (key) => result(key, { roomId: ROOM, seatId: 'B', recovered: true, view: { code: CODE } }));
    const seat = await s.findSameDeviceJoinSeat(CODE, {
      exceptKey: mine.key,
      sweep: sweepWith(pr),
      waitChange: async () => {
        throw new Error('기다리면 안 된다');
      },
    });
    expect(pr.calls).toEqual([{ key: theirs.key, abandon: false }]);
    expect(seat).toEqual({ roomId: ROOM, seatId: 'B', reconnectKey: theirs.key, code: CODE });
    expect(st.findSeatByCode(CODE)?.reconnectKey).toBe(theirs.key);
    expect(p.listRecords().map((r) => r.key)).toEqual([mine.key]);
    other.endWaiting(theirs.id);
  });

  it('처음엔 아무것도 안 보이다가(탭 사이 전파가 늦음) 저장소 바뀜 뒤 다른 탭 기록이 보이면 확인한다. 다른 코드의 좌석·기록은 보지 않는다', async () => {
    const other = await otherTab();
    st.saveSeat({ roomId: 'room_OTHEROTHEROT', seatId: 'B', reconnectKey: K, code: 'ZZZZZZ' });
    const elsewhere = other.openRecord(spec('ZZZZZZ'), { shared: false });
    let theirs: import('./pending.ts').PendingRecord | null = null;
    const waits: number[] = [];
    const pr = probe(async (key) => result(key, { roomId: ROOM, seatId: 'B', recovered: true, view: { code: CODE } }));
    const seat = await s.findSameDeviceJoinSeat(CODE, {
      sweep: sweepWith(pr),
      waitChange: async (ms) => {
        waits.push(ms);
        if (waits.length === 2) theirs = other.openRecord(spec(), { shared: false });
      },
    });
    expect(waits).toHaveLength(2);
    expect(waits.every((ms) => ms > 0 && ms <= s.SAME_DEVICE_POLL_MS)).toBe(true);
    expect(theirs).not.toBeNull();
    // 막 적힌 다른 탭 기록은 그 탭이 기다리는 중(갱신 시각이 새것)이라 읽기만 한다
    expect(pr.calls).toEqual([{ key: (theirs as unknown as { key: string }).key, abandon: false }]);
    expect(seat?.roomId).toBe(ROOM);
    expect(p.listRecords().map((r) => r.id)).toEqual([elsewhere.id]);
  });

  it('끝까지 아무것도 없으면 SAME_DEVICE_RECHECK_MS 뒤 null. storage 사건(wm:seat:*)이 오면 주기를 기다리지 않고 곧바로 다시 본다', async () => {
    vi.useFakeTimers();
    const sweep = vi.fn();
    let done = false;
    const none = s.findSameDeviceJoinSeat(CODE, { sweep }).then((v) => {
      done = true;
      return v;
    });
    await vi.advanceTimersByTimeAsync(s.SAME_DEVICE_RECHECK_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await none).toBeNull();
    expect(sweep).not.toHaveBeenCalled();

    const quick = s.findSameDeviceJoinSeat(CODE, { sweep });
    await vi.advanceTimersByTimeAsync(10);
    st.saveSeat({ roomId: ROOM, seatId: 'B', reconnectKey: K, code: CODE });
    env.fire('storage', { key: `wm:seat:${ROOM}` });
    await vi.advanceTimersByTimeAsync(0);
    expect((await quick)?.roomId).toBe(ROOM);
  });

  it('한 키는 한 번만 확인한다(REQUEST_NOT_FOUND 뒤 다시 두드리지 않음). 저장소를 못 쓰면 기다리지 않는다. 떠나면(abort) 곧바로 null', async () => {
    vi.useFakeTimers();
    const other = await otherTab();
    const theirs = other.openRecord(spec(), { shared: false });
    other.beginWaiting(theirs.id);
    const pr = probe(async () => {
      throw err('REQUEST_NOT_FOUND', { reply: true, maybeSent: true });
    });
    const res = s.findSameDeviceJoinSeat(CODE, { sweep: sweepWith(pr) });
    await vi.advanceTimersByTimeAsync(s.SAME_DEVICE_RECHECK_MS + 10);
    expect(await res).toBeNull();
    expect(pr.calls).toEqual([{ key: theirs.key, abandon: false }]);
    expect(p.listRecords().map((r) => r.id)).toEqual([theirs.id]);
    other.endWaiting(theirs.id);

    const ac = new AbortController();
    const aborted = s.findSameDeviceJoinSeat('ZZZZZZ', { signal: ac.signal, sweep: vi.fn() });
    await vi.advanceTimersByTimeAsync(10);
    ac.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(await aborted).toBeNull();

    env.ls.full = true;
    const waitChange = vi.fn();
    expect(await s.findSameDeviceJoinSeat('ZZZZZZ', { sweep: vi.fn(), waitChange })).toBeNull();
    expect(waitChange).not.toHaveBeenCalled();
  });
});
