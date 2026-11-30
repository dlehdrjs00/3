/**
 * 보안 검수 발견 사항 수정 확인 (통합 책임자 작성)
 * - IP별 연결 상한·방 만들기 제한(루프백도 제한하도록 limitLoopback: true로 시험)
 * - 끊김 커밋 지연(presenceGraceMs): 끊기·복귀 반복이 커밋·발행을 증폭하지 못함, 장기 이탈은 실제 끊긴 시각 기준
 * - WebSocket Origin 검사, HTTP 보안 헤더, /healthz 공개 범위
 * - 잘못된 입장 요청이 기존 세션을 끊지 않음
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { startSecServer, type SecServer } from './helpers/server';
import { SecClient } from './helpers/ws-client';

const require = createRequire(import.meta.url);
const WebSocket = require('ws');

let server: SecServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

function rawConnect(url: string, headers: Record<string, string> = {}): Promise<{ ok: boolean; status?: number; ws?: any }> {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { headers });
    ws.on('open', () => resolve({ ok: true, ws }));
    ws.on('unexpected-response', (_req: unknown, res: { statusCode: number }) => resolve({ ok: false, status: res.statusCode }));
    ws.on('error', () => resolve({ ok: false }));
  });
}

describe('[보안 수정] 전송 계층 한도', () => {
  it('IP별 동시 연결 상한을 넘으면 429로 거절한다', async () => {
    server = await startSecServer({ ws: { limitLoopback: true, maxConnectionsPerIp: 5, rateLimit: { perSecond: 1000, burst: 1000 }, connectionRateLimit: { perSecond: 1000, burst: 1000 } } });
    const opened: any[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await rawConnect(server.url);
      expect(r.ok).toBe(true);
      opened.push(r.ws);
    }
    const sixth = await rawConnect(server.url);
    expect(sixth).toMatchObject({ ok: false, status: 429 });
    for (const w of opened) w.close();
  });

  it('IP별 방 만들기 제한을 넘으면 join-error rate-limited', async () => {
    server = await startSecServer({ ws: { limitLoopback: true, createRateLimit: { perSecond: 0.0001, burst: 3 }, rateLimit: { perSecond: 1000, burst: 1000 }, connectionRateLimit: { perSecond: 1000, burst: 1000 } } });
    const codes: string[] = [];
    for (let i = 0; i < 4; i++) {
      const c = await SecClient.connect(server.url, `mk${i}`);
      c.send({ t: 'create', reqId: `c${i}`, gameId: 'devils-edit', nickname: `방장${i}` });
      const m = await c.waitFor((x: any) => x.t === 'joined' || x.t === 'join-error');
      codes.push(m.t === 'joined' ? 'joined' : m.code);
      await c.close();
    }
    expect(codes).toEqual(['joined', 'joined', 'joined', 'rate-limited']);
  });

  it('다른 출처(Origin)의 WebSocket 업그레이드는 403, 같은 출처·Origin 없음은 허용', async () => {
    server = await startSecServer();
    expect(await rawConnect(server.url, { Origin: 'http://evil.example' })).toMatchObject({ ok: false, status: 403 });
    const same = await rawConnect(server.url, { Origin: `http://127.0.0.1:${server.port}` });
    expect(same.ok).toBe(true);
    same.ws.close();
    const none = await rawConnect(server.url);
    expect(none.ok).toBe(true);
    none.ws.close();
  });

  it('잘못된 입장 요청은 이미 들어가 있는 세션을 끊지 않는다', async () => {
    server = await startSecServer();
    const c = await SecClient.connect(server.url, 'keep');
    c.send({ t: 'create', reqId: 'c1', gameId: 'devils-edit', nickname: '방장' });
    await c.waitFor((x: any) => x.t === 'joined');
    c.send({ t: 'create', reqId: 'c2', gameId: 'devils-edit', nickname: { bad: true } });
    expect(await c.waitFor((x: any) => x.t === 'join-error')).toMatchObject({ code: 'bad-nickname' });
    c.send({ t: 'export', reqId: 'e1' });
    const m = await c.waitFor((x: any) => x.t === 'export' || x.t === 'error');
    expect(m.t).toBe('export');
    await c.close();
  });
});

describe('[보안 수정] 끊김 커밋 지연', () => {
  it('끊긴 뒤 2초 안에 복귀하면 끊김·복귀를 커밋하지 않는다(버전 불변), 2초가 지나면 실제 끊긴 시각으로 커밋한다', async () => {
    server = await startSecServer();
    const host = await SecClient.connect(server.url, 'host');
    host.send({ t: 'create', reqId: 'c1', gameId: 'devils-edit', nickname: '방장' });
    const joined: any = await host.waitFor((x: any) => x.t === 'joined');
    const { roomId, roomCode } = joined.result;
    const guest = await SecClient.connect(server.url, 'guest');
    guest.send({ t: 'join', reqId: 'j1', gameId: 'devils-edit', roomCode, nickname: '손님' });
    const gj: any = await guest.waitFor((x: any) => x.t === 'joined');
    const snap = () => server!.app.manager.snapshot('devils-edit', roomId)!;
    const v0 = snap().version;

    // 빠른 끊기·복귀 20회 → 커밋 0
    let key = gj.result.reconnectKey as string;
    const seatId = gj.result.seatId as string;
    let cur = guest;
    for (let i = 0; i < 20; i++) {
      await cur.close();
      cur = await SecClient.connect(server.url, `g${i}`);
      cur.send({ t: 'resume', reqId: `r${i}`, gameId: 'devils-edit', roomId, seatId, reconnectKey: key });
      await cur.waitFor((x: any) => x.t === 'joined');
    }
    expect(snap().version).toBe(v0);

    // 끊고 2초 넘게 기다리면 끊김이 "끊긴 시각"으로 커밋된다
    const t0 = server.ft!.clock();
    await cur.close();
    server.ft!.advanceTo(t0 + 2_500);
    await new Promise((r) => setTimeout(r, 50));
    const st: any = snap().state;
    const p = st.players.find((x: any) => x.seatId === seatId);
    expect(p.connected).toBe(false);
    expect(p.disconnectedAt).toBe(t0);
    expect(snap().version).toBe(v0 + 1);
    await host.close();
  });
});

describe('[보안 수정] HTTP', () => {
  it('보안 헤더(CSP, X-Frame-Options)와 /healthz 공개 범위', async () => {
    server = await startSecServer();
    const r = await fetch(`http://127.0.0.1:${server.port}/healthz`);
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(r.headers.get('x-frame-options')).toBe('DENY');
    // 루프백 요청이므로 방 수 포함(원격 요청에는 ok만)
    expect(await r.json()).toMatchObject({ ok: true, rooms: expect.any(Number) });
  });
});
