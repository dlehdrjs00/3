/**
 * [보안] 서버 전역 자원: 방 생성 남발·연결 남발·영수증 누적 — 한도가 있는지 "측정"하고, 서버가 계속 응답하는지 확인한다.
 * (전역 한도가 없다는 사실 자체는 결함 목록에 note로 위험도를 적는다. 여기서는 가용성만 단언하고 수치는 기록한다.)
 * 실제 속도 제한(기본값) 서버를 쓴다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startSecServer, type SecServer } from './helpers/server';
import { GAME_ID, Table } from './helpers/table';
import { SecClient, rawHttp } from './helpers/ws-client';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitUntil(pred: () => boolean, timeoutMs = 10_000): Promise<void> {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeoutMs) throw new Error('조건 대기 시간 초과');
    await sleep(20);
  }
}

describe('[보안] 전역 자원 한도 측정 (기본 속도 제한)', () => {
  let server: SecServer;
  const all: SecClient[] = [];
  const measured: Record<string, number | string> = {};

  beforeAll(async () => {
    server = await startSecServer({ realRateLimits: true, fakeTime: false });
  });
  afterAll(async () => {
    await Promise.all(all.map((c) => c.terminate()));
    console.info('[resources] 측정값', JSON.stringify(measured));
    await server?.close();
  });

  it('연결 300개 동시 개설 → 전역 연결 한도 측정, 서버는 /healthz에 응답', async () => {
    const t0 = Date.now();
    const settled = await Promise.allSettled(Array.from({ length: 300 }, () => SecClient.connect(server.url)));
    const ok = settled.filter((s): s is PromiseFulfilledResult<SecClient> => s.status === 'fulfilled').map((s) => s.value);
    all.push(...ok);
    measured.connectionsAccepted = ok.length;
    measured.connectMs = Date.now() - t0;
    const h = await rawHttp(server.port, '/healthz');
    expect(h.status).toBe(200);
  });

  it('연결 40개 × 방 생성 20개(연결당 버킷 한도) → 1초 남짓에 만들어지는 방 수 측정(전역 한도 유무)', async () => {
    const conns = all.slice(0, 40);
    const rooms0 = server.app.manager.roomCount();
    const t0 = Date.now();
    conns.forEach((c, ci) => {
      for (let i = 0; i < 20; i++) c.send({ t: 'create', reqId: `f${ci}-${i}`, gameId: GAME_ID, nickname: `방${ci}-${i}` });
    });
    await waitUntil(() => conns.every((c) => c.count((m) => m.t === 'joined' || m.t === 'join-error') >= 20));
    const created = server.app.manager.roomCount() - rooms0;
    measured.roomsCreatedIn1Burst = created;
    measured.roomBurstMs = Date.now() - t0;
    measured.roomsPerSecondEstimate = Math.round((created / Math.max(1, Date.now() - t0)) * 1000);
    const h = await rawHttp(server.port, '/healthz');
    expect(h.status).toBe(200);
    expect(JSON.parse(h.body).rooms).toBe(server.app.manager.roomCount());
    // 한 연결의 세션은 하나 → 방장은 마지막 방에만 남고 나머지 방은 '방장 끊김' 상태로 보관 기한(6시간)까지 남는다
    measured.sessionsAfterBurst = server.app.manager.sessionCount();
  });

  it('방 코드 무차별 입장: 연결 40개 × 20회 무작위 코드 → 초당 시도 수 측정(로비 방 발견 가능성)', async () => {
    await sleep(1_100);
    const conns = all.slice(40, 80);
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const rnd = () => Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * 32)]).join('');
    const t0 = Date.now();
    conns.forEach((c, ci) => {
      for (let i = 0; i < 20; i++) c.send({ t: 'join', reqId: `b${ci}-${i}`, gameId: GAME_ID, roomCode: rnd(), nickname: '탐색' });
    });
    await waitUntil(() => conns.every((c) => c.count((m) => m.t === 'joined' || m.t === 'join-error') >= 20));
    const answered = conns.reduce((n, c) => n + c.count((m) => (m.t === 'joined' || (m.t === 'join-error' && m.code !== 'rate-limited'))), 0);
    const hits = conns.reduce((n, c) => n + c.count((m) => m.t === 'joined'), 0);
    measured.bruteforceAttemptsProcessed = answered;
    measured.bruteforceHits = hits;
    measured.bruteforceMs = Date.now() - t0;
    measured.codeSpace = 32 ** 4;
    expect(answered).toBeGreaterThan(0);
  });

  it('재접속 반복(새 연결마다 새 버킷): 좌석 하나가 끊기·복귀를 되풀이하면 커밋·전원 발행이 얼마나 생기는지 측정', async () => {
    const t = await Table.open(server, ['반복', '관객1', '관객2']);
    await sleep(1_100);
    const seat = t.seats[0]!;
    const watcher = t.seats[1]!;
    const v0 = t.version();
    const states0 = watcher.client.count((m) => m.t === 'state');
    const t0 = Date.now();
    const cycles = 60;
    for (let i = 0; i < cycles; i++) {
      await seat.client.close();
      const c = await SecClient.connect(server.url, 'churn');
      seat.clients.push(c);
      c.send({ t: 'resume', reqId: `ch${i}`, gameId: GAME_ID, roomId: seat.roomId, seatId: seat.seatId, reconnectKey: seat.key });
      await c.waitFor((m) => m.reqId === `ch${i}`);
    }
    await watcher.client.settle();
    const ms = Date.now() - t0;
    measured.churnCycles = cycles;
    measured.churnMs = ms;
    measured.churnCommits = t.version() - v0;
    measured.churnStatesToOthers = watcher.client.count((m) => m.t === 'state') - states0;
    measured.churnCommitsPerSecond = Math.round(((t.version() - v0) / Math.max(1, ms)) * 1000);
    // 가용성: 그동안에도 서버는 응답
    expect((await rawHttp(server.port, '/healthz')).status).toBe(200);
    for (const s of t.seats) for (const c of s.clients) await c.close();
  }, 30_000);

  it('거절·stale 명령도 영수증으로 저장되어 DB가 누적된다(좌석당 초당 20개) — 누적량 측정', async () => {
    const t = await Table.open(server, ['누적', '둘', '셋']);
    await sleep(1_100);
    const before = server.app.store.listReceipts(GAME_ID, t.roomId).length;
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 20; i++) {
        t.host.client.send({ t: 'command', envelope: { gameId: GAME_ID, roomId: t.roomId, commandId: `junk${round}x${i}`, expectedVersion: 0, type: 'setRounds', payload: { rounds: 9 } } });
      }
      await sleep(1_000);
    }
    const after = server.app.store.listReceipts(GAME_ID, t.roomId).length;
    measured.receiptsStoredFrom60JunkCommands = after - before;
    expect(after - before).toBeGreaterThan(0);
    for (const s of t.seats) for (const c of s.clients) await c.close();
  }, 20_000);
});
