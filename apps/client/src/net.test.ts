/**
 * 전송(net.ts) 단위 시험 — 좌석 복구 계약 v2 R1·R4·R6(클라이언트 재전송), 기존 백오프·제한 규칙 유지.
 * 가짜 WebSocket(test-fakes.ts)과 가짜 타이머로 서버 쪽 동작(열림·답·끊김)을 시험이 직접 흉내 낸다.
 * - 서버 처리 전 끊김 / 커밋 뒤 응답만 유실: 다시 연결되면 **같은 메시지(같은 키·같은 내용)** 를 다시 보낸다
 * - 새 판 create는 옛 방 좌석 복귀(resume) 뒤에 다시 보낸다
 * - 의도한 떠남(취소)은 다시 보내지 않고, 늦은 응답은 onLate로만 알린다
 * - 끊긴 뒤 15초 안에 다시 못 보내면 UNCONFIRMED(maybeSent), 한 번도 못 보냈으면 CONNECT_TIMEOUT
 * - 요청 키 없는 create는 예전처럼 DISCONNECTED(호환)
 * - recover는 끊기면 다시 보내지 않는다
 * - 재연결은 백오프를 지키고, 제한 close(1008)는 최소 3초 벌점
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JoinResult } from '../../../packages/room-core/src/contracts.ts';
import { FakeWebSocket, installWindow, uninstallWindow } from './test-fakes.ts';

type Net = typeof import('./net.ts');
let net: Net;
const KEY = 'k'.repeat(43);
const KEY2 = 'j'.repeat(43);

function joined(reqId: unknown, over: Partial<JoinResult> = {}): unknown {
  return {
    t: 'joined',
    reqId,
    result: { gameId: 'word-mass', roomId: 'room_NEWNEWNEWNEW', seatId: 'A', reconnectKey: KEY, version: 1, view: { code: 'K7QX2M' }, ...over },
  };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

/** 지금 연결 중인 소켓이 생길 때까지 시간을 보낸다(백오프) */
async function nextSocket(after: FakeWebSocket | null, maxMs = 20_000): Promise<FakeWebSocket> {
  let waited = 0;
  while (waited < maxMs) {
    const last = FakeWebSocket.all[FakeWebSocket.all.length - 1];
    if (last && last !== after) return last;
    vi.advanceTimersByTime(50);
    waited += 50;
  }
  throw new Error('새 소켓이 없다');
}

beforeEach(async () => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  installWindow();
  vi.resetModules();
  net = await import('./net.ts');
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  uninstallWindow();
});

describe('create/join 응답 유실과 재전송', () => {
  it('보낸 뒤(서버 처리 전이든 커밋 뒤든) 끊기면 다시 연결되는 대로 같은 메시지(같은 키·같은 options·같은 reqId)를 다시 보낸다', async () => {
    const c = new net.Connection(() => 'ws://t/ws');
    const p = c.create({}, { requestKey: KEY });
    const ws1 = FakeWebSocket.last();
    ws1.serverOpen();
    expect(ws1.sentMessages()).toEqual([{ t: 'create', reqId: expect.any(String), gameId: 'word-mass', options: {}, requestKey: KEY }]);
    const first = ws1.sent[0];
    ws1.serverClose(1006);
    const ws2 = await nextSocket(ws1);
    ws2.serverOpen();
    expect(ws2.sent).toEqual([first]);
    ws2.serverSend(joined(ws2.sentMessages()[0].reqId, { recovered: true }));
    const r = await p;
    expect(r.recovered).toBe(true);
    expect(r.reconnectKey).toBe(KEY);
    expect(c.boundRoom()).toBe('room_NEWNEWNEWNEW');
  });

  it('여러 번 끊겨도 같은 메시지만 다시 보낸다(방·좌석을 더 만들 새 요청이 생기지 않음). join도 같다', async () => {
    const c = new net.Connection(() => 'ws://t/ws');
    const p = c.join('K7QX2M', { requestKey: KEY2 });
    let ws = FakeWebSocket.last();
    ws.serverOpen();
    const first = ws.sent[0];
    expect(JSON.parse(first)).toMatchObject({ t: 'join', code: 'K7QX2M', requestKey: KEY2 });
    for (let i = 0; i < 3; i++) {
      ws.serverClose(1006);
      ws = await nextSocket(ws);
      ws.serverOpen();
      expect(ws.sent).toEqual([first]);
    }
    ws.serverSend(joined(JSON.parse(first).reqId, { reconnectKey: KEY2, seatId: 'B' }));
    expect((await p).seatId).toBe('B');
    const all = FakeWebSocket.all.flatMap((s) => s.sentMessages()).filter((m) => m.t === 'join');
    expect(new Set(all.map((m) => m.requestKey))).toEqual(new Set([KEY2]));
  });

  it('새 판 create는 옛 방 좌석 복귀(resume)가 끝난 뒤에 다시 보낸다(요청자 확인은 옛 방 좌석 연결에서)', async () => {
    const c = new net.Connection(() => 'ws://t/ws');
    const res = c.resume('room_OLDOLDOLDOLD', 'r'.repeat(43));
    let ws = FakeWebSocket.last();
    ws.serverOpen();
    const resume1 = ws.sentMessages()[0];
    expect(resume1.t).toBe('resume');
    ws.serverSend(joined(resume1.reqId, { roomId: 'room_OLDOLDOLDOLD', reconnectKey: 'r'.repeat(43) }));
    await res;
    const p = c.create({ rematchOf: 'room_OLDOLDOLDOLD' }, { requestKey: KEY });
    const createMsg = ws.sent[1];
    expect(JSON.parse(createMsg)).toMatchObject({ t: 'create', options: { rematchOf: 'room_OLDOLDOLDOLD' }, requestKey: KEY });
    ws.serverClose(1006);
    ws = await nextSocket(ws);
    ws.serverOpen();
    // 먼저 복귀만 보낸다
    expect(ws.sentMessages().map((m) => m.t)).toEqual(['resume']);
    ws.serverSend(joined(ws.sentMessages()[0].reqId, { roomId: 'room_OLDOLDOLDOLD', reconnectKey: 'r'.repeat(43) }));
    expect(ws.sent.slice(1)).toEqual([createMsg]);
    ws.serverSend(joined(JSON.parse(createMsg).reqId, { recovered: true }));
    expect((await p).roomId).toBe('room_NEWNEWNEWNEW');
  });

  it('끊긴 뒤 15초 안에 다시 보내지 못하면 UNCONFIRMED(maybeSent). 한 번도 못 보냈으면 CONNECT_TIMEOUT(maybeSent 없음)', async () => {
    const c = new net.Connection(() => 'ws://t/ws');
    const p = c.create({}, { requestKey: KEY });
    const caught = p.catch((e: unknown) => e);
    const ws1 = FakeWebSocket.last();
    ws1.serverOpen();
    ws1.serverClose(1006);
    // 다시 붙으려는 소켓은 모두 열리기 전에 끊긴다
    for (let t = 0; t < 16_000; t += 100) {
      const last = FakeWebSocket.last();
      if (last !== ws1 && last.readyState === FakeWebSocket.CONNECTING) last.serverClose(1006);
      vi.advanceTimersByTime(100);
    }
    const e = (await caught) as InstanceType<Net['TransportError']>;
    expect(e.code).toBe('UNCONFIRMED');
    expect(e.info).toEqual({ maybeSent: true });
    expect(c.status.state).toBe('idle');

    const c2 = new net.Connection(() => 'ws://t/ws');
    const p2 = c2.join('K7QX2M', { requestKey: KEY2 }).catch((x: unknown) => x);
    vi.advanceTimersByTime(15_001);
    const e2 = (await p2) as InstanceType<Net['TransportError']>;
    expect(e2.code).toBe('CONNECT_TIMEOUT');
    expect(e2.info.maybeSent).toBeFalsy();
  });

  it('요청 키 없는 create는 예전처럼 다시 보내지 않고 DISCONNECTED(호환)', async () => {
    const c = new net.Connection(() => 'ws://t/ws');
    const p = c.create({}).catch((e: unknown) => e);
    const ws1 = FakeWebSocket.last();
    ws1.serverOpen();
    expect(ws1.sentMessages()[0].requestKey).toBeUndefined();
    ws1.serverClose(1006);
    const e = (await p) as InstanceType<Net['TransportError']>;
    expect(e.code).toBe('DISCONNECTED');
    expect(e.info.maybeSent).toBe(true);
  });

  it('서버 거절은 reply 표시와 함께 그대로 알린다. create/join의 RATE_LIMITED는 예전처럼 자동으로 다시 보내지 않는다', async () => {
    const c = new net.Connection(() => 'ws://t/ws');
    const p = c.create({ rematchOf: 'x' }, { requestKey: KEY }).catch((e: unknown) => e);
    const ws = FakeWebSocket.last();
    ws.serverOpen();
    ws.serverSend({ t: 'error', reqId: ws.sentMessages()[0].reqId, code: 'REMATCH_EXISTS', message: '이미 새 판이 열렸어요.' });
    const e = (await p) as InstanceType<Net['TransportError']>;
    expect(e.code).toBe('REMATCH_EXISTS');
    expect(e.info).toEqual({ reply: true, maybeSent: true });
    const p2 = c.join('K7QX2M', { requestKey: KEY2 }).catch((x: unknown) => x);
    ws.serverSend({ t: 'error', reqId: ws.sentMessages()[1].reqId, code: 'RATE_LIMITED', message: '잦아요' });
    expect(((await p2) as InstanceType<Net['TransportError']>).code).toBe('RATE_LIMITED');
    vi.advanceTimersByTime(5_000);
    expect(ws.sentMessages().filter((m) => m.t === 'join')).toHaveLength(1);
  });
});

describe('의도한 떠남(취소)', () => {
  it('보낸 뒤 취소하면 끊겨도 다시 보내지 않고, 늦게 온 joined는 화면 대신 onLate로만 알린 뒤 그 좌석 묶음을 놓는다', async () => {
    const c = new net.Connection(() => 'ws://t/ws');
    const ac = new AbortController();
    const late = vi.fn();
    const p = c.create({}, { requestKey: KEY, signal: ac.signal, onLate: late }).catch((e: unknown) => e);
    const ws = FakeWebSocket.last();
    ws.serverOpen();
    ac.abort();
    const e = (await p) as InstanceType<Net['TransportError']>;
    expect(e.code).toBe('CANCELLED');
    expect(e.info.maybeSent).toBe(true);
    ws.serverSend(joined(ws.sentMessages()[0].reqId));
    expect(late).toHaveBeenCalledTimes(1);
    expect(late.mock.calls[0][0]).toMatchObject({ t: 'joined', result: { reconnectKey: KEY } });
    // 묶을 좌석이 없으므로 연결을 놓는다(그 좌석이 '접속 중'으로 남지 않게)
    expect(c.boundRoom()).toBeNull();
    expect(ws.readyState).toBe(FakeWebSocket.CLOSED);
    const n = FakeWebSocket.all.length;
    vi.advanceTimersByTime(30_000);
    expect(FakeWebSocket.all.length).toBe(n);
  });

  it('보낸 뒤 끊겨 다시 보낼 차례에 취소하면 다시 보내지 않는다(maybeSent=true: 서버에 닿았을 수 있음)', async () => {
    const c = new net.Connection(() => 'ws://t/ws');
    const ac = new AbortController();
    const p = c.join('K7QX2M', { requestKey: KEY2, signal: ac.signal }).catch((e: unknown) => e);
    const ws1 = FakeWebSocket.last();
    ws1.serverOpen();
    ws1.serverClose(1006);
    ac.abort();
    const e = (await p) as InstanceType<Net['TransportError']>;
    expect(e.code).toBe('CANCELLED');
    expect(e.info.maybeSent).toBe(true);
    vi.advanceTimersByTime(30_000);
    const later = FakeWebSocket.all.slice(1);
    for (const s of later) if (s.readyState === FakeWebSocket.CONNECTING) s.serverOpen();
    expect(later.flatMap((s) => s.sentMessages())).toEqual([]);
  });

  it('한 번도 싣기 전에 취소하면 서버는 모른다(maybeSent 없음)', async () => {
    const c = new net.Connection(() => 'ws://t/ws');
    const ac = new AbortController();
    const p = c.create({}, { requestKey: KEY, signal: ac.signal }).catch((e: unknown) => e);
    ac.abort();
    const e = (await p) as InstanceType<Net['TransportError']>;
    expect(e.code).toBe('CANCELLED');
    expect(e.info.maybeSent).toBe(false);
    for (const s of FakeWebSocket.all) expect(s.sent).toEqual([]);
  });
});

describe('recover(R4)', () => {
  it('메시지 모양 {t, reqId, gameId, requestKey, abandon}. joined면 그 좌석에 묶이고, 끊기면 다시 보내지 않고 DISCONNECTED', async () => {
    const c = new net.Connection(() => 'ws://t/ws');
    const p = c.recover(KEY, true);
    const ws = FakeWebSocket.last();
    ws.serverOpen();
    const m = ws.sentMessages()[0];
    expect(m).toEqual({ t: 'recover', reqId: expect.any(String), gameId: 'word-mass', requestKey: KEY, abandon: true });
    ws.serverSend(joined(m.reqId, { recovered: true }));
    expect((await p).recovered).toBe(true);
    expect(c.boundRoom()).toBe('room_NEWNEWNEWNEW');
    c.dispose();

    const c2 = new net.Connection(() => 'ws://t/ws');
    const p2 = c2.recover(KEY2, false).catch((e: unknown) => e);
    const ws2 = FakeWebSocket.last();
    ws2.serverOpen();
    ws2.serverClose(1006);
    expect(((await p2) as InstanceType<Net['TransportError']>).code).toBe('DISCONNECTED');
    expect(c2.status.state).toBe('idle');
  });

  it('dispose는 창 사건 처리기를 뗀다(잠깐 쓰는 확인 연결이 쌓이지 않게)', async () => {
    const env = installWindow();
    vi.resetModules();
    net = await import('./net.ts');
    const c = new net.Connection(() => 'ws://t/ws');
    expect(env.listeners.get('online')).toHaveLength(1);
    expect(env.listeners.get('visibilitychange')).toHaveLength(1);
    c.dispose();
    expect(env.listeners.get('online')).toHaveLength(0);
    expect(env.listeners.get('visibilitychange')).toHaveLength(0);
  });
});

describe('재연결 백오프(기존 규칙 유지)', () => {
  it('끊기면 바로 다시 붙지 않고(0.5초부터) 거듭되면 두 배로 늘어난다. 제한 close(1008)면 최소 3초 + penalized', async () => {
    // 지터를 고정한다(Math.random 0.5 → 1.0배). 좌석 묶음(resume)은 15초 제한 없이 계속 다시 붙는다.
    // 처음에는 create를 들고 시험해 지터 합이 15초를 넘는 실행에서 UNCONFIRMED로 연결이 멈춰 간헐 실패했다(시험 설계 문제, 6회 중 5회)
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const c = new net.Connection(() => 'ws://t/ws');
    void c.resume('room_OLDOLDOLDOLD', 'r'.repeat(43)).catch(() => undefined);
    let ws = FakeWebSocket.last();
    ws.serverOpen();
    const gaps: number[] = [];
    for (let i = 0; i < 4; i++) {
      ws.serverClose(1006);
      const t0 = Date.now();
      ws = await nextSocket(ws);
      gaps.push(Date.now() - t0);
    }
    expect(gaps[0]).toBeGreaterThanOrEqual(500);
    expect(gaps).toEqual([500, 1000, 2000, 4000]);
    expect(c.penalized()).toBe(false);
    ws.serverClose(1008);
    expect(c.penalized()).toBe(true);
    const t1 = Date.now();
    ws = await nextSocket(ws);
    expect(Date.now() - t1).toBeGreaterThanOrEqual(net.LIMIT_MIN_BACKOFF_MS);
    await flush();
    vi.restoreAllMocks();
  });
});
