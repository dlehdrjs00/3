/**
 * 방 서버 통합 테스트 — 실제 HTTP + WebSocket 왕복 (가짜 비밀 게임).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { JoinResult, Receipt, ServerMessage } from '@cage/room-core';
import { startServer, type RunningServer } from '../src/server.ts';
import { makeSecretGame, secretFor, type SecretView } from '../../../packages/room-core/test/helpers/fakeGame.ts';
import { connect, sleep, type TestClient } from './helpers/wsClient.ts';

const GAME = 'test-secret';

type Created = Extract<ServerMessage, { t: 'created' }>;
type Joined = Extract<ServerMessage<SecretView>, { t: 'joined' }>;
type ReceiptMsg = Extract<ServerMessage<SecretView>, { t: 'receipt' }>;
type ViewMsg = Extract<ServerMessage<SecretView>, { t: 'view' }>;
type PresenceMsg = Extract<ServerMessage, { t: 'presence' }>;
type ErrorMsg = Extract<ServerMessage, { t: 'error' }>;

function get(url: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(url, { method: 'GET', headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

/** 경로를 정규화하지 않고 그대로 보낸다 (경로 탈출 시험용) */
function getRawPath(port: number, path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method: 'GET' }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

let seq = 0;
const rid = (p = 'r') => `${p}-${++seq}`;

describe('방 서버 (가짜 비밀 게임)', () => {
  let srv: RunningServer;
  const clients: TestClient[] = [];
  const open = async () => {
    const c = await connect(srv.wsUrl);
    clients.push(c);
    return c;
  };

  beforeAll(async () => {
    srv = await startServer({ port: 0, dbPath: ':memory:', adapters: [makeSecretGame(GAME)], quiet: true });
  });
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((c) => c.close()));
  });
  afterAll(async () => {
    await srv.close();
  });

  async function createRoom(c: TestClient, options?: Record<string, unknown>) {
    const m = await c.request<Created>({ t: 'create', reqId: rid('create'), gameId: GAME, options });
    expect(m.t).toBe('created');
    return m;
  }
  async function join(c: TestClient, roomCode: string, seatId: string) {
    const m = await c.request<Joined>({ t: 'join', reqId: rid('join'), gameId: GAME, roomCode, seatId });
    expect(m.t, JSON.stringify(m)).toBe('joined');
    return m.result as JoinResult<SecretView>;
  }
  async function cmd(c: TestClient, r: { roomId: string }, commandId: string, expectedVersion: number, type: string, payload: unknown = {}) {
    const reqId = rid('cmd');
    return c.request<ReceiptMsg | ErrorMsg>({ t: 'cmd', reqId, gameId: GAME, roomId: r.roomId, commandId, expectedVersion, type, payload });
  }

  it('GET /healthz → 200 ok, /ws 일반 GET 은 426, POST 는 405', async () => {
    const h = await get(`${srv.url}/healthz`);
    expect(h.status).toBe(200);
    expect(h.body).toBe('ok');
    expect((await get(`${srv.url}/ws`)).status).toBe(426);
    const post = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(`${srv.url}/healthz`, { method: 'POST' }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(post).toBe(405);
  });

  it('두 소켓 실제 왕복: 영수증은 발신자 뷰, 상대에게는 각자 뷰 발행, 비밀은 새지 않는다', async () => {
    const a = await open();
    const b = await open();
    const created = await createRoom(a);
    expect(created.roomCode).toMatch(/^[ACDEFGHJKLMNPQRTUVWXY34679]{5}$/);
    const ra = await join(a, created.roomCode, 'red');
    const seed = secretSeed(ra.view.mySecret);
    expect(ra.view.mySecret).toBe(secretFor(seed, 'red'));
    expect(ra.view.presence.red).toEqual({ claimed: true, connected: true });
    // 입장 직후 presence 도 받는다
    await a.next<PresenceMsg>((m) => m.t === 'presence' && m.presence.red?.connected === true);

    const rb = await join(b, created.roomCode.toLowerCase(), 'blue');
    expect(rb.view.mySecret).toBe(secretFor(seed, 'blue'));
    // a 는 b 의 접속을 presence 로 안다
    const pa = await a.next<PresenceMsg>((m) => m.t === 'presence' && m.presence.blue?.connected === true);
    expect(pa.presence).toEqual({ red: { claimed: true, connected: true }, blue: { claimed: true, connected: true } });

    // b 가 쪽지(비밀)를 쓴다 → a 에게는 a 의 뷰만
    const w = (await cmd(b, rb, 'b-note', 0, 'whisper', { text: '파랑만-아는-쪽지' })) as ReceiptMsg;
    expect(w.t).toBe('receipt');
    expect(w.receipt.status).toBe('committed');
    expect(w.view.myNote).toBe('파랑만-아는-쪽지');
    const va = await a.next<ViewMsg>((m) => m.t === 'view');
    expect(va.version).toBe(1);
    expect(va.view.seatId).toBe('red');
    expect(va.view.mySecret).toBe(secretFor(seed, 'red'));
    expect(va.presence.blue?.connected).toBe(true);

    // a 가 명령 → receipt reqId 는 요청 reqId, b 는 view
    const reqId = rid('cmd');
    a.send({ t: 'cmd', reqId, gameId: GAME, roomId: ra.roomId, commandId: 'a-1', expectedVersion: 1, type: 'inc', payload: { by: 4 } });
    const r1 = await a.reply<ReceiptMsg>(reqId);
    expect(r1).toMatchObject({ t: 'receipt', reqId, version: 2 });
    expect(r1.receipt).toMatchObject({ commandId: 'a-1', seatId: 'red', status: 'committed', version: 2, events: ['red 가 4 올렸다'] });
    expect(r1.view.counter).toBe(4);
    const vb = await b.next<ViewMsg>((m) => m.t === 'view');
    expect(vb.view).toMatchObject({ seatId: 'blue', counter: 4, version: 2, myNote: '파랑만-아는-쪽지' });

    // 발신자에게는 view 가 따로 가지 않는다 (receipt 에 자기 뷰)
    await sleep(50);
    expect(a.count((m) => m.t === 'view' && m.version === 2)).toBe(0);

    // 원문 전체 검사: 상대 좌석의 비밀·쪽지가 내 소켓에 오지 않았다
    const aRaw = a.raw.join('\n');
    const bRaw = b.raw.join('\n');
    expect(aRaw).not.toContain(secretFor(seed, 'blue'));
    expect(aRaw).not.toContain('파랑만-아는-쪽지');
    expect(bRaw).not.toContain(secretFor(seed, 'red'));
    expect(aRaw).not.toContain(rb.reconnectKey);
    expect(bRaw).not.toContain(ra.reconnectKey);
  });

  it('끊고 resume → 같은 commandId 재전송은 duplicate 영수증, 상대에겐 다시 발행하지 않는다', async () => {
    const a = await open();
    const b = await open();
    const created = await createRoom(a);
    const ra = await join(a, created.roomCode, 'red');
    const rb = await join(b, created.roomCode, 'blue');
    await b.next<PresenceMsg>((m) => m.t === 'presence' && m.presence.red?.connected === true && m.presence.blue?.connected === true);

    const first = (await cmd(a, ra, 'once', 0, 'inc', { by: 2 })) as ReceiptMsg;
    expect(first.receipt.status).toBe('committed');
    await b.next<ViewMsg>((m) => m.t === 'view' && m.version === 1);
    // b 가 한 번 더 진행시켜 버전을 올려 둔다
    const bb = (await cmd(b, rb, 'b-1', 1, 'inc', { by: 1 })) as ReceiptMsg;
    expect(bb.version).toBe(2);

    // a 연결 끊김 → b 에게 presence(red 끊김)
    b.mark();
    await a.close();
    const gone = await b.next<PresenceMsg>((m) => m.t === 'presence' && m.presence.red?.connected === false);
    expect(gone.presence.red).toEqual({ claimed: true, connected: false });

    // 새 소켓으로 복귀
    const a2 = await open();
    const back = await a2.request<Joined>({
      t: 'resume',
      reqId: rid('resume'),
      gameId: GAME,
      roomId: ra.roomId,
      seatId: 'red',
      reconnectKey: ra.reconnectKey,
    });
    expect(back.t).toBe('joined');
    expect(back.result).toMatchObject({ seatId: 'red', version: 2, roomCode: created.roomCode });
    expect((back.result.view as SecretView).counter).toBe(3);
    await b.next<PresenceMsg>((m) => m.t === 'presence' && m.presence.red?.connected === true);

    // 낡은 expectedVersion(0) 그대로 같은 commandId 재전송 → 처음 영수증
    b.mark();
    const again = (await cmd(a2, ra, 'once', 0, 'inc', { by: 2 })) as ReceiptMsg;
    expect(again.t).toBe('receipt');
    expect(again.receipt).toEqual({ ...first.receipt, duplicate: true } as Receipt);
    expect(again.version).toBe(2);
    expect(again.view.counter).toBe(3);
    await sleep(80);
    expect(b.count((m) => m.t === 'view')).toBe(0);
  });

  it('낡은 버전 → stale 영수증 + 최신 뷰, 거부 → 상태 불변, 상대에게 발행 없음', async () => {
    const a = await open();
    const b = await open();
    const created = await createRoom(a);
    const ra = await join(a, created.roomCode, 'red');
    const rb = await join(b, created.roomCode, 'blue');
    await cmd(b, rb, 'b-x', 0, 'inc', { by: 1 });
    await a.next<ViewMsg>((m) => m.t === 'view' && m.version === 1);
    b.mark();
    const stale = (await cmd(a, ra, 'a-stale', 0, 'inc', { by: 1 })) as ReceiptMsg;
    expect(stale.receipt.status).toBe('stale');
    expect(stale.version).toBe(1);
    expect(stale.view).toMatchObject({ seatId: 'red', counter: 1, version: 1 });
    const rej = (await cmd(a, ra, 'a-bad', 1, 'inc', { by: 1000 })) as ReceiptMsg;
    expect(rej.receipt).toMatchObject({ status: 'rejected', version: 1, error: { code: 'invalid_payload' } });
    expect(rej.view.counter).toBe(1);
    const boom = (await cmd(a, ra, 'a-boom', 1, 'boom')) as ReceiptMsg;
    expect(boom.receipt).toMatchObject({ status: 'rejected', error: { code: 'internal' } });
    await sleep(50);
    expect(b.count((m) => m.t === 'view')).toBe(0);
  });

  it('오류 응답: 잘못된 JSON·모르는 t·필드 누락은 bad_request, 미입장 cmd 는 not_joined, 다른 방은 wrong_room', async () => {
    const a = await open();
    a.sendRaw('{이건 JSON 이 아니다');
    const e1 = await a.next<ErrorMsg>((m) => m.t === 'error');
    expect(e1.code).toBe('bad_request');
    a.send({ t: 'dance', reqId: 'd1' });
    const e2 = await a.reply<ErrorMsg>('d1');
    expect(e2).toMatchObject({ t: 'error', code: 'bad_request' });
    a.send({ t: 'join', reqId: 'j1', gameId: GAME });
    expect(await a.reply<ErrorMsg>('j1')).toMatchObject({ t: 'error', code: 'bad_request' });
    a.send([1, 2, 3]);
    expect((await a.next<ErrorMsg>((m) => m.t === 'error')).code).toBe('bad_request');

    a.send({ t: 'cmd', reqId: 'c1', gameId: GAME, roomId: 'x', commandId: 'c1', expectedVersion: 0, type: 'inc', payload: {} });
    expect(await a.reply<ErrorMsg>('c1')).toMatchObject({ t: 'error', code: 'not_joined' });
    a.send({ t: 'cmd', reqId: 'c2', gameId: GAME, roomId: 'x', commandId: 'c2', expectedVersion: -3, type: 'inc' });
    expect(await a.reply<ErrorMsg>('c2')).toMatchObject({ code: 'bad_request' });

    expect(await a.request<ErrorMsg>({ t: 'create', reqId: 'g1', gameId: 'nope' })).toMatchObject({ t: 'error', code: 'unknown_game' });
    expect(await a.request<ErrorMsg>({ t: 'create', reqId: 'g2', gameId: GAME, options: { weird: true } })).toMatchObject({ code: 'bad_request' });
    expect(await a.request<ErrorMsg>({ t: 'join', reqId: 'g3', gameId: GAME, roomCode: 'AAAAA', seatId: 'red' })).toMatchObject({ code: 'room_not_found' });

    const created = await createRoom(a);
    const other = await createRoom(a);
    expect(await a.request<ErrorMsg>({ t: 'join', reqId: 'g4', gameId: GAME, roomCode: created.roomCode, seatId: 'green' })).toMatchObject({ code: 'seat_unknown' });
    const ra = await join(a, created.roomCode, 'red');
    const b = await open();
    expect(await b.request<ErrorMsg>({ t: 'join', reqId: 'g5', gameId: GAME, roomCode: created.roomCode, seatId: 'red' })).toMatchObject({ code: 'seat_taken' });
    expect(
      await b.request<ErrorMsg>({ t: 'resume', reqId: 'g6', gameId: GAME, roomId: ra.roomId, seatId: 'red', reconnectKey: '0'.repeat(64) }),
    ).toMatchObject({ code: 'bad_reconnect_key' });
    const wrong = await cmd(a, { roomId: other.roomId }, 'w-1', 0, 'inc', { by: 1 });
    expect(wrong).toMatchObject({ t: 'error', code: 'wrong_room' });

    // ping/pong
    expect(await a.request({ t: 'ping', reqId: 'p1' })).toEqual({ t: 'pong', reqId: 'p1' });
  });

  it('발신 좌석은 세션으로만 정한다 — 봉투에 다른 seatId 를 넣어도 내 좌석으로 처리', async () => {
    const a = await open();
    const created = await createRoom(a);
    const ra = await join(a, created.roomCode, 'red');
    const reqId = rid('spoof');
    a.send({ t: 'cmd', reqId, seatId: 'blue', gameId: GAME, roomId: ra.roomId, commandId: 'spoof', expectedVersion: 0, type: 'whisper', payload: { text: '누구 쪽지?' } });
    const r = await a.reply<ReceiptMsg>(reqId);
    expect(r.receipt.seatId).toBe('red');
    expect(r.view).toMatchObject({ seatId: 'red', myNote: '누구 쪽지?' });
    const b = await open();
    const rb = await join(b, created.roomCode, 'blue');
    expect(rb.view.myNote).toBeNull();
  });

  it('64KB 넘는 메시지는 bad_request 로 답하고 처리하지 않는다 (아주 크면 소켓을 닫는다)', async () => {
    const a = await open();
    a.send({ t: 'ping', reqId: 'big', pad: 'x'.repeat(70 * 1024) });
    const e = await a.next<ErrorMsg>((m) => m.t === 'error');
    expect(e.code).toBe('bad_request');
    expect(a.count((m) => m.t === 'pong')).toBe(0);
    expect(await a.request({ t: 'ping', reqId: 'small' })).toEqual({ t: 'pong', reqId: 'small' });

    const huge = await open();
    const closed = new Promise<number>((resolve) => huge.ws.once('close', (code) => resolve(code)));
    huge.send({ t: 'ping', pad: 'y'.repeat(300 * 1024) });
    expect(await closed).toBe(1009);
  });

  it('claimAll: created.claimed 로 모든 좌석 표를 받고, 각 소켓으로 resume 할 수 있다', async () => {
    const a = await open();
    const created = await createRoom(a, { claimAll: true });
    expect(created.claimed).toHaveLength(2);
    const [x, y] = created.claimed!;
    expect(new Set([x!.seatId, y!.seatId])).toEqual(new Set(['red', 'blue']));
    const c1 = await open();
    const c2 = await open();
    const j1 = await c1.request<Joined>({ t: 'resume', reqId: 'cr1', gameId: GAME, roomId: created.roomId, seatId: 'red', reconnectKey: created.claimed!.find((c) => c.seatId === 'red')!.reconnectKey });
    const j2 = await c2.request<Joined>({ t: 'resume', reqId: 'cr2', gameId: GAME, roomId: created.roomId, seatId: 'blue', reconnectKey: created.claimed!.find((c) => c.seatId === 'blue')!.reconnectKey });
    expect(j1.result.seatId).toBe('red');
    expect(j2.result.seatId).toBe('blue');
    // 같은 소켓에서 같은 좌석으로 두 번 resume 해도 괜찮다 (클라이언트가 실제로 그렇게 한다)
    const again = await c1.request<Joined>({ t: 'resume', reqId: 'cr3', gameId: GAME, roomId: created.roomId, seatId: 'red', reconnectKey: j1.result.reconnectKey });
    expect(again.t).toBe('joined');
    await cmd(c1, j1.result, 'p-1', 0, 'inc', { by: 1 });
    const v = await c2.next<ViewMsg>((m) => m.t === 'view');
    expect(v.view.seatId).toBe('blue');
    // 같은 좌석 연결이 하나 남아 있으면 connected 유지
    const c3 = await open();
    await c3.request<Joined>({ t: 'resume', reqId: 'cr4', gameId: GAME, roomId: created.roomId, seatId: 'red', reconnectKey: j1.result.reconnectKey });
    c2.mark();
    await c3.close();
    const p = await c2.next<PresenceMsg>((m) => m.t === 'presence');
    expect(p.presence.red?.connected).toBe(true);
    // 같은 좌석의 다른 소켓에도 그 좌석 뷰가 간다
    c1.mark();
    const c4 = await open();
    await c4.request<Joined>({ t: 'resume', reqId: 'cr5', gameId: GAME, roomId: created.roomId, seatId: 'red', reconnectKey: j1.result.reconnectKey });
    await cmd(c4, j1.result, 'p-2', 1, 'inc', { by: 1 });
    const same = await c1.next<ViewMsg>((m) => m.t === 'view');
    expect(same.view).toMatchObject({ seatId: 'red', counter: 2 });
  });
});

describe('방 서버 정적 파일', () => {
  let dir: string;
  let srv: RunningServer;
  let bare: RunningServer;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'cage-static-'));
    const dist = join(dir, 'dist');
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>새장</title><div id="app"></div>');
    writeFileSync(join(dist, 'assets', 'app-123.js'), 'console.log("새장");');
    writeFileSync(join(dist, 'assets', 'style.css'), 'body{}');
    writeFileSync(join(dist, '.secret'), 'hidden');
    writeFileSync(join(dir, 'outside.txt'), '바깥 파일');
    srv = await startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', staticDir: dist, adapters: [makeSecretGame(GAME)], quiet: true });
    bare = await startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', staticDir: join(dir, 'no-build'), adapters: [makeSecretGame(GAME)], quiet: true });
  });
  afterAll(async () => {
    await srv.close();
    await bare.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('index.html·자산·Content-Type·SPA fallback', async () => {
    const root = await get(`${srv.url}/`);
    expect(root.status).toBe(200);
    expect(root.headers['content-type']).toContain('text/html');
    expect(root.body).toContain('<div id="app">');
    expect(root.headers['cache-control']).toBe('no-cache');

    const js = await get(`${srv.url}/assets/app-123.js`);
    expect(js.status).toBe(200);
    expect(js.headers['content-type']).toContain('text/javascript');
    expect(js.headers['cache-control']).toContain('immutable');
    expect(js.body).toContain('새장');
    const etag = js.headers['etag'] as string;
    expect((await get(`${srv.url}/assets/app-123.js`, { 'If-None-Match': etag })).status).toBe(304);

    expect((await get(`${srv.url}/assets/style.css`)).headers['content-type']).toContain('text/css');

    const spa = await get(`${srv.url}/room/ABCDE?x=1`);
    expect(spa.status).toBe(200);
    expect(spa.body).toContain('<div id="app">');

    expect((await get(`${srv.url}/assets/missing.js`)).status).toBe(404);
  });

  it('경로 탈출·숨김 파일 차단', async () => {
    for (const p of ['/../outside.txt', '/assets/../../outside.txt', '/%2e%2e/outside.txt', '/..%2foutside.txt', '/assets/%2e%2e%2f%2e%2e%2foutside.txt', '/%00', '/.secret', '/..\\outside.txt']) {
      const r = await getRawPath(srv.port, p);
      expect(r.status, p).toBeGreaterThanOrEqual(400);
      expect(r.body, p).not.toContain('바깥 파일');
      expect(r.body, p).not.toContain('hidden');
    }
  });

  it('빌드가 없으면 안내 HTML', async () => {
    const r = await get(`${bare.url}/`);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('text/html');
    expect(r.body).toContain('npm run build');
    expect((await get(`${bare.url}/healthz`)).body).toBe('ok');
  });

  it('/ws 가 아닌 경로로 WebSocket 업그레이드는 거절', async () => {
    const { WebSocket } = await import('ws');
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/other`);
    const err = await new Promise<string>((resolve) => {
      ws.once('error', (e) => resolve(String(e.message)));
      ws.once('open', () => resolve('열림'));
    });
    expect(err).not.toBe('열림');
  });
});

describe('방 서버 파일 DB 재시작', () => {
  it('서버를 껐다 켜도 같은 키로 복귀하고 중복 영수증이 유지된다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cage-db-'));
    const dbPath = join(dir, 'cage.sqlite');
    try {
      let srv = await startServer({ port: 0, host: '127.0.0.1', dbPath, adapters: [makeSecretGame(GAME)], quiet: true });
      let a = await connect(srv.wsUrl);
      const created = await a.request<Created>({ t: 'create', reqId: 'k1', gameId: GAME });
      const joined = await a.request<Joined>({ t: 'join', reqId: 'k2', gameId: GAME, roomCode: created.roomCode, seatId: 'red' });
      const first = await a.request<ReceiptMsg>({ t: 'cmd', reqId: 'k3', gameId: GAME, roomId: created.roomId, commandId: 'only', expectedVersion: 0, type: 'inc', payload: { by: 9 } });
      expect(first.receipt.status).toBe('committed');
      await a.close();
      await srv.close();

      srv = await startServer({ port: 0, host: '127.0.0.1', dbPath, adapters: [makeSecretGame(GAME)], quiet: true });
      a = await connect(srv.wsUrl);
      const back = await a.request<Joined>({ t: 'resume', reqId: 'k4', gameId: GAME, roomId: created.roomId, seatId: 'red', reconnectKey: joined.result.reconnectKey });
      expect(back.result.version).toBe(1);
      expect((back.result.view as SecretView).counter).toBe(9);
      const dup = await a.request<ReceiptMsg>({ t: 'cmd', reqId: 'k5', gameId: GAME, roomId: created.roomId, commandId: 'only', expectedVersion: 0, type: 'inc', payload: { by: 9 } });
      expect(dup.receipt).toEqual({ ...first.receipt, duplicate: true });
      await a.close();
      await srv.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('실제 게임(cageAdapter) 스모크', () => {
  it('방 생성 → 두 좌석 입장 → 뷰 수신 → 과거가 move 한 번 → 미래에게 뷰 발행', async () => {
    let cageAdapter: unknown;
    try {
      ({ cageAdapter } = await import('@cage/game'));
    } catch (e) {
      console.warn('cageAdapter 를 불러오지 못해 스모크를 건너뜀:', (e as Error).message);
      return;
    }
    const srv = await startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', quiet: true });
    try {
      const past = await connect(srv.wsUrl);
      const future = await connect(srv.wsUrl);
      const created = await past.request<Created>({ t: 'create', reqId: 's1', gameId: 'cage-scholars', options: {} });
      expect(created.t, JSON.stringify(created)).toBe('created');
      const jp = await past.request<Joined>({ t: 'join', reqId: 's2', gameId: 'cage-scholars', roomCode: created.roomCode, seatId: 'past' });
      expect(jp.t, JSON.stringify(jp).slice(0, 300)).toBe('joined');
      const jf = await future.request<Joined>({ t: 'join', reqId: 's3', gameId: 'cage-scholars', roomCode: created.roomCode, seatId: 'future' });
      expect(jf.t).toBe('joined');
      const pv = jp.result.view as unknown as { role: string; actions: { type: string; payload: unknown; enabled: boolean; group: string }[] };
      const fv = jf.result.view as unknown as { role: string };
      expect(pv.role).toBe('past');
      expect(fv.role).toBe('future');
      const move = pv.actions.find((x) => x.type === 'move' && x.enabled);
      expect(move, '과거 뷰에 가능한 move 가 있어야 한다').toBeTruthy();
      const r = await past.request<ReceiptMsg>({
        t: 'cmd',
        reqId: 's4',
        gameId: 'cage-scholars',
        roomId: created.roomId,
        commandId: 'smoke-move',
        expectedVersion: jp.result.version,
        type: move!.type,
        payload: move!.payload,
      });
      expect(r.t).toBe('receipt');
      expect(r.receipt.status, JSON.stringify(r.receipt)).toBe('committed');
      const fview = await future.next<ViewMsg>((m) => m.t === 'view');
      expect((fview.view as unknown as { role: string }).role).toBe('future');
      expect(fview.version).toBe(r.version);
      // 미래 소켓으로 과거 지도가 오지 않는다
      expect(future.raw.join('\n')).not.toContain('"map"');
      await past.close();
      await future.close();
    } finally {
      await srv.close();
    }
    expect(cageAdapter).toBeTruthy();
  });
});

function secretSeed(secret: string): number {
  return parseInt(secret.split('-').pop()!, 16);
}
