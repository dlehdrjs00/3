import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import WebSocket from 'ws';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CommandEnvelope, JoinResult, ServerMessage } from '@de/room-core/contract';
import { MAX_MESSAGE_BYTES } from '@de/room-core/contract';
import { createServerApp, type ServerApp } from '../src/app';
import { createDummyAdapter, secretFor, type DummyView } from '../../../packages/room-core/test/helpers/dummy-adapter';
import { makeTempDir, quietLogger } from '../../../packages/room-core/test/helpers/harness';
import { TestClient, rawGet } from './helpers/ws-client';

const SECRET_FILE_CONTENT = 'SERVER-SIDE-SECRET-DO-NOT-SERVE';

function makeClientDist(root: string): string {
  const dist = join(root, 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>악마의 편집</title><div id="app"></div>');
  writeFileSync(join(dist, 'assets', 'index-AbC12_xY.js'), 'console.log("앱")');
  writeFileSync(join(dist, 'assets', 'index-Zz98Qw7e.css'), 'body{}');
  writeFileSync(join(dist, 'assets', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  writeFileSync(join(dist, 'favicon.ico'), Buffer.from([0, 0, 1, 0]));
  writeFileSync(join(dist, 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  writeFileSync(join(dist, 'manifest.webmanifest'), '{"name":"악마의 편집"}');
  writeFileSync(join(dist, 'data.json'), '{"a":1}');
  writeFileSync(join(dist, '.env'), SECRET_FILE_CONTENT);
  // 클라이언트 빌드 밖(서빙하면 안 되는 파일)
  writeFileSync(join(root, 'secret.txt'), SECRET_FILE_CONTENT);
  return dist;
}

describe('서버 앱 (HTTP + WebSocket 왕복)', () => {
  const tmp = makeTempDir('server-app-');
  let app: ServerApp;
  let port: number;
  let url: string;
  const clients: TestClient[] = [];

  beforeAll(async () => {
    const clientDist = makeClientDist(tmp.dir);
    app = createServerApp({
      port: 0,
      host: '127.0.0.1',
      dbPath: join(tmp.dir, 'db', 'rooms.sqlite'),
      adapters: [createDummyAdapter({ gameId: 'dummy', maxSeats: 4, tickMs: 40 }), createDummyAdapter({ gameId: 'other' })],
      clientDist,
      logger: quietLogger(),
    });
    port = (await app.listen()).port;
    url = `ws://127.0.0.1:${port}/ws`;
  });
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((c) => c.close()));
  });
  afterAll(async () => {
    await app.close();
    tmp.cleanup();
  });

  const connect = async () => {
    const c = await TestClient.connect(url);
    clients.push(c);
    return c;
  };
  let reqSeq = 0;
  const createRoom = async (c: TestClient, nickname = '방장', gameId = 'dummy') => {
    const reqId = `q${++reqSeq}`;
    c.send({ t: 'create', reqId, gameId, nickname });
    const m = await c.waitFor((x) => (x.t === 'joined' || x.t === 'join-error') && x.reqId === reqId);
    if (m.t !== 'joined') throw new Error(JSON.stringify(m));
    return m.result;
  };
  const joinRoom = async (c: TestClient, roomCode: string, nickname: string) => {
    const reqId = `q${++reqSeq}`;
    c.send({ t: 'join', reqId, gameId: 'dummy', roomCode, nickname });
    const m = await c.waitFor((x) => (x.t === 'joined' || x.t === 'join-error') && x.reqId === reqId);
    if (m.t !== 'joined') throw new Error(JSON.stringify(m));
    return m.result;
  };
  const envelope = (r: JoinResult, version: number, type: string, payload: unknown = {}, commandId = `c${++reqSeq}`): CommandEnvelope => ({
    gameId: r.gameId,
    roomId: r.roomId,
    commandId,
    expectedVersion: version,
    type,
    payload,
  });

  it('GET /healthz → {ok, rooms}', async () => {
    const before = await rawGet(port, '/healthz');
    expect(before.status).toBe(200);
    expect(before.headers['content-type']).toContain('application/json');
    const body = JSON.parse(before.body) as { ok: boolean; rooms: number };
    expect(body.ok).toBe(true);
    const c = await connect();
    await createRoom(c);
    const after = JSON.parse((await rawGet(port, '/healthz')).body) as { rooms: number };
    expect(after.rooms).toBe(body.rooms + 1);
  });

  it('create → join → command → 양쪽 state 수신 (좌석별 뷰만)', async () => {
    const host = await connect();
    const guest = await connect();
    const h = await createRoom(host, '방장');
    expect(h.version).toBe(1);
    const joinedMsg = host.of('joined')[0]!;
    expect(typeof joinedMsg.serverNow).toBe('number');
    const g = await joinRoom(guest, h.roomCode.toLowerCase(), '손님');
    expect(g.roomId).toBe(h.roomId);
    const hostSees = await host.waitType('state', (m) => m.version === 2);
    expect((hostSees.view as DummyView).others[0]!.nickname).toBe('손님');

    guest.send({ t: 'command', envelope: envelope(g, 2, 'inc', { by: 3 }) });
    const rc = await guest.waitType('receipt');
    expect(rc.receipt).toMatchObject({ status: 'accepted', version: 3, result: { counter: 3 } });
    expect(typeof rc.serverNow).toBe('number');
    const gs = await guest.waitType('state', (m) => m.version === 3);
    const hs = await host.waitType('state', (m) => m.version === 3);
    expect((gs.view as DummyView).counter).toBe(3);
    expect((hs.view as DummyView).counter).toBe(3);
    // 발신자에게는 receipt가 state보다 먼저
    const order = guest.messages.filter((m) => m.t === 'receipt' || m.t === 'state').map((m) => m.t);
    expect(order).toEqual(['receipt', 'state']);

    // 중복 전송
    const dupEnv = envelope(g, 3, 'inc');
    guest.send({ t: 'command', envelope: dupEnv });
    guest.send({ t: 'command', envelope: dupEnv });
    const first = await guest.waitType('receipt', (m) => m.receipt.commandId === dupEnv.commandId);
    const second = await guest.waitType('receipt', (m) => m.receipt.commandId === dupEnv.commandId);
    expect(first.receipt.duplicate).toBeUndefined();
    expect(second.receipt).toMatchObject({ status: 'accepted', version: first.receipt.version, duplicate: true });
    expect(app.manager.snapshot('dummy', h.roomId)!.version).toBe(4);

    // 좌석별 뷰: 각 연결이 받은 모든 메시지에 다른 좌석의 비밀이 없다
    expect(host.text()).toContain(secretFor(h.seatId));
    expect(host.text()).not.toContain(secretFor(g.seatId));
    expect(guest.text()).toContain(secretFor(g.seatId));
    expect(guest.text()).not.toContain(secretFor(h.seatId));
  });

  it('resume: 같은 좌석으로 복귀, 이전 연결은 replaced를 받고 닫힌다', async () => {
    const host = await connect();
    const h = await createRoom(host);
    const second = await connect();
    second.send({ t: 'resume', reqId: 'r1', gameId: 'dummy', roomId: h.roomId, seatId: h.seatId, reconnectKey: h.reconnectKey });
    const joined = await second.waitType('joined');
    expect(joined.result.seatId).toBe(h.seatId);
    expect(joined.result.reconnectKey).toBe(h.reconnectKey);
    await host.waitType('replaced');
    const closed = await host.closed;
    expect(closed.code).toBe(4000);
    // 새 연결은 정상 동작
    second.send({ t: 'command', envelope: envelope(joined.result, joined.result.version, 'inc') });
    expect((await second.waitType('receipt')).receipt.status).toBe('accepted');

    const third = await connect();
    third.send({ t: 'resume', reqId: 'r2', gameId: 'dummy', roomId: h.roomId, seatId: h.seatId, reconnectKey: 'wrong-key' });
    expect(await third.waitType('join-error')).toMatchObject({ reqId: 'r2', code: 'bad-key' });
    third.send({ t: 'resume', reqId: 'r3', gameId: 'other', roomId: h.roomId, seatId: h.seatId, reconnectKey: h.reconnectKey });
    expect(await third.waitType('join-error')).toMatchObject({ reqId: 'r3', code: 'room-not-found' });
  });

  it('입장 오류는 join-error(reqId 포함)로 응답', async () => {
    const c = await connect();
    c.send({ t: 'create', reqId: 'a', gameId: 'dummy', nickname: '가\n나' });
    expect(await c.waitType('join-error')).toMatchObject({ reqId: 'a', code: 'bad-nickname' });
    c.send({ t: 'create', reqId: 'b', gameId: 'nope', nickname: '가' });
    expect(await c.waitType('join-error')).toMatchObject({ reqId: 'b', code: 'unknown-game' });
    c.send({ t: 'join', reqId: 'c', gameId: 'dummy', roomCode: 'ZZZZ', nickname: '가' });
    expect(await c.waitType('join-error')).toMatchObject({ reqId: 'c', code: 'room-not-found' });
    c.send({ t: 'create', reqId: 'd', nickname: '가' });
    expect(await c.waitType('join-error')).toMatchObject({ reqId: 'd', code: 'bad-request' });
  });

  it('세션 없이 command/export → error no-session', async () => {
    const c = await connect();
    c.send({ t: 'command', envelope: { gameId: 'dummy', roomId: 'r_x', commandId: 'a', expectedVersion: 1, type: 'inc', payload: {} } });
    expect(await c.waitType('error')).toMatchObject({ code: 'no-session' });
    c.send({ t: 'export', reqId: 'e1' });
    expect(await c.waitType('error')).toMatchObject({ code: 'no-session' });
  });

  it('잘못된 JSON·형식 오류·바이너리 → error, 연결은 유지', async () => {
    const c = await connect();
    c.send('{not json');
    expect(await c.waitType('error')).toMatchObject({ code: 'bad-json' });
    c.send('[1,2,3]');
    expect(await c.waitType('error')).toMatchObject({ code: 'bad-message' });
    c.send('"hello"');
    expect(await c.waitType('error')).toMatchObject({ code: 'bad-message' });
    c.send({ t: 'nope' });
    expect(await c.waitType('error')).toMatchObject({ code: 'bad-message' });
    c.send({ t: 'create', reqId: 5, gameId: 'dummy', nickname: 'x' });
    expect(await c.waitType('error')).toMatchObject({ code: 'bad-message' });
    c.ws.send(Buffer.from([1, 2, 3]), { binary: true });
    expect(await c.waitType('error')).toMatchObject({ code: 'bad-message' });
    c.send({ t: 'ping', clientTime: 123 });
    const pong = await c.waitType('pong');
    expect(pong.clientTime).toBe(123);
    expect(Math.abs(pong.serverNow - Date.now())).toBeLessThan(5_000);
  });

  it(`MAX_MESSAGE_BYTES(${MAX_MESSAGE_BYTES}) 초과 메시지는 거절, 아주 큰 프레임은 연결 종료`, async () => {
    const c = await connect();
    const h = await createRoom(c);
    const big = JSON.stringify({ t: 'command', envelope: envelope(h, h.version, 'inc', { pad: 'x'.repeat(MAX_MESSAGE_BYTES) }) });
    expect(Buffer.byteLength(big)).toBeGreaterThan(MAX_MESSAGE_BYTES);
    c.send(big);
    expect(await c.waitType('error')).toMatchObject({ code: 'too-large' });
    expect(c.of('receipt')).toHaveLength(0);
    expect(app.manager.snapshot('dummy', h.roomId)!.version).toBe(h.version);
    // 한계 이내(한글 멀티바이트 포함)는 정상 처리
    const okPayload = { pad: '가'.repeat(Math.floor((MAX_MESSAGE_BYTES - 400) / 3)) };
    const okMsg = JSON.stringify({ t: 'command', envelope: envelope(h, h.version, 'inc', okPayload) });
    expect(Buffer.byteLength(okMsg)).toBeLessThanOrEqual(MAX_MESSAGE_BYTES);
    c.send(okMsg);
    expect((await c.waitType('receipt')).receipt.status).toBe('accepted');

    const c2 = await connect();
    c2.send('x'.repeat(MAX_MESSAGE_BYTES * 8));
    const closed = await c2.closed;
    expect(closed.code).toBe(1009);
  });

  it('좌석당 초당 20개 초과 → error rate-limited', async () => {
    const c = await connect();
    const h = await createRoom(c);
    for (let i = 0; i < 30; i++) c.send({ t: 'command', envelope: envelope(h, h.version, 'fail', {}, `rl${i}`) });
    await c.waitFor(() => c.of('receipt').length + c.of('error').length >= 30);
    const limited = c.of('error').filter((m) => m.code === 'rate-limited');
    expect(limited.length).toBeGreaterThanOrEqual(5);
    expect(c.of('receipt').length).toBeLessThanOrEqual(25);
    expect(c.of('receipt').length).toBeGreaterThanOrEqual(20);
  });

  it('export → {t:export, reqId, data}', async () => {
    const c = await connect();
    const h = await createRoom(c);
    c.send({ t: 'export', reqId: 'x1' });
    const m = await c.waitType('export');
    expect(m).toEqual({ t: 'export', reqId: 'x1', data: { counter: 0, mine: secretFor(h.seatId) } });
  });

  it('실제 타이머: tick이 커밋되어 state로 발행된다', async () => {
    const c = await connect();
    const h = await createRoom(c);
    c.send({ t: 'command', envelope: envelope(h, h.version, 'start') });
    expect((await c.waitType('receipt')).receipt.status).toBe('accepted');
    const st = await c.waitType('state', (m) => (m.view as DummyView).ticks >= 2, 3_000);
    expect(st.version).toBeGreaterThanOrEqual(h.version + 3);
  });

  it('끊긴 좌석은 다른 좌석에 connected=false로 발행된다', async () => {
    const host = await connect();
    const h = await createRoom(host);
    const guest = await TestClient.connect(url);
    await joinRoom(guest, h.roomCode, '손님');
    await host.waitType('state', (m) => (m.view as DummyView).others.length === 1);
    await guest.close();
    const st = await host.waitType('state', (m) => (m.view as DummyView).others[0]?.connected === false);
    expect(st.version).toBe(3); // 생성 1 → 입장 2 → 끊김 3
  });

  it('/ws 외 경로의 업그레이드는 거절', async () => {
    const err = await new Promise<Error | null>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/other`);
      ws.on('open', () => {
        ws.close();
        resolve(null);
      });
      ws.on('error', (e) => resolve(e));
    });
    expect(err).not.toBeNull();
  });

  describe('정적 파일', () => {
    it('index.html·SPA fallback은 no-cache, 해시 자산은 장기 캐시, Content-Type', async () => {
      const root = await rawGet(port, '/');
      expect(root.status).toBe(200);
      expect(root.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(root.headers['cache-control']).toBe('no-cache');
      expect(root.body).toContain('악마의 편집');

      const spa = await rawGet(port, '/room/ABCD?x=1');
      expect(spa.status).toBe(200);
      expect(spa.body).toBe(root.body);
      expect(spa.headers['cache-control']).toBe('no-cache');

      const js = await rawGet(port, '/assets/index-AbC12_xY.js');
      expect(js.headers['content-type']).toBe('text/javascript; charset=utf-8');
      expect(js.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      const css = await rawGet(port, '/assets/index-Zz98Qw7e.css');
      expect(css.headers['content-type']).toBe('text/css; charset=utf-8');
      expect(css.headers['cache-control']).toContain('immutable');
      const types: Array<[string, string]> = [
        ['/assets/logo.svg', 'image/svg+xml'],
        ['/favicon.ico', 'image/x-icon'],
        ['/icon.png', 'image/png'],
        ['/manifest.webmanifest', 'application/manifest+json; charset=utf-8'],
        ['/data.json', 'application/json; charset=utf-8'],
        ['/index.html', 'text/html; charset=utf-8'],
      ];
      for (const [p, t] of types) {
        const r = await rawGet(port, p);
        expect(r.status, p).toBe(200);
        expect(r.headers['content-type'], p).toBe(t);
        expect(r.headers['x-content-type-options']).toBe('nosniff');
      }
      expect((await rawGet(port, '/assets/logo.svg')).headers['cache-control']).not.toContain('immutable');
      expect((await rawGet(port, '/missing.js')).status).toBe(404);
      const head = await rawGet(port, '/', 'HEAD');
      expect(head.status).toBe(200);
      expect(head.body).toBe('');
      expect((await rawGet(port, '/', 'POST')).status).toBe(405);
    });

    it('경로 탈출(.. 및 인코딩 우회)·숨김 파일 차단', async () => {
      const attacks = [
        '/../secret.txt',
        '/assets/../../secret.txt',
        '/%2e%2e/secret.txt',
        '/%2E%2E/secret.txt',
        '/.%2e/secret.txt',
        '/..%2fsecret.txt',
        '/..%2Fsecret.txt',
        '/assets/..%2f..%2fsecret.txt',
        '/%2e%2e%2fsecret.txt',
        '/..%5csecret.txt',
        '/..\\secret.txt',
        '/assets/%2e%2e/%2e%2e/secret.txt',
        '/%252e%252e/secret.txt',
        '/%c0%ae%c0%ae/secret.txt',
        '/secret.txt%00.html',
        '/.env',
        '/assets/%2e/../../secret.txt',
        '//secret.txt',
        `/${encodeURIComponent(join(tmp.dir, 'secret.txt'))}`,
      ];
      for (const p of attacks) {
        const r = await rawGet(port, p);
        expect(r.body, p).not.toContain(SECRET_FILE_CONTENT);
        if (r.status === 200) expect(r.body, p).toContain('<div id="app">'); // SPA fallback만 허용
      }
      expect((await rawGet(port, '/../secret.txt')).status).toBe(403);
      expect((await rawGet(port, '/%2e%2e/secret.txt')).status).toBe(403);
      expect((await rawGet(port, '/%zz')).status).toBe(400);
    });
  });
});

describe('서버 앱: 클라이언트 빌드가 없을 때', () => {
  it('한국어 안내 HTML(npm run build 먼저)', async () => {
    const tmp = makeTempDir('server-nobuild-');
    const app = createServerApp({
      port: 0,
      host: '127.0.0.1',
      dbPath: ':memory:',
      adapters: [createDummyAdapter()],
      clientDist: join(tmp.dir, 'nope'),
      logger: quietLogger(),
    });
    const { port } = await app.listen();
    const r = await rawGet(port, '/');
    expect(r.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(r.body).toContain('npm run build');
    expect(r.body).toContain('빌드');
    expect((await rawGet(port, '/room/ABCD')).body).toContain('npm run build');
    expect(JSON.parse((await rawGet(port, '/healthz')).body)).toEqual({ ok: true, rooms: 0 });
    await app.close();
    tmp.cleanup();
  });
});

describe('서버 앱 재시작 (같은 DB 파일) 후 WebSocket resume', () => {
  it('방·좌석·영수증이 남아 있고 같은 키로 복귀한다', async () => {
    const tmp = makeTempDir('server-restart-');
    const dbPath = join(tmp.dir, 'data', 'rooms.sqlite');
    const adapters = [createDummyAdapter()];
    const mk = () => createServerApp({ port: 0, host: '127.0.0.1', dbPath, adapters, clientDist: join(tmp.dir, 'none'), logger: quietLogger() });

    let app = mk();
    let { port } = await app.listen();
    let c = await TestClient.connect(`ws://127.0.0.1:${port}/ws`);
    c.send({ t: 'create', reqId: '1', gameId: 'dummy', nickname: '방장' });
    const h = (await c.waitType('joined')).result;
    const env: CommandEnvelope = { gameId: 'dummy', roomId: h.roomId, commandId: 'keep-1', expectedVersion: h.version, type: 'inc', payload: { by: 7 } };
    c.send({ t: 'command', envelope: env });
    const first = (await c.waitType('receipt')).receipt;
    expect(first.status).toBe('accepted');
    await c.close();
    await app.close();

    app = mk();
    ({ port } = await app.listen());
    expect(app.manager.roomCount()).toBe(1);
    c = await TestClient.connect(`ws://127.0.0.1:${port}/ws`);
    c.send({ t: 'resume', reqId: '2', gameId: 'dummy', roomId: h.roomId, seatId: h.seatId, reconnectKey: h.reconnectKey });
    const resumed = (await c.waitType('joined')).result;
    expect(resumed.seatId).toBe(h.seatId);
    expect((resumed.view as DummyView).counter).toBe(7);
    c.send({ t: 'command', envelope: { ...env, expectedVersion: resumed.version } });
    const dup = (await c.waitType('receipt')).receipt;
    expect(dup).toMatchObject({ commandId: 'keep-1', status: 'accepted', version: first.version, duplicate: true });
    expect((app.manager.snapshot('dummy', h.roomId)!.state as { counter: number }).counter).toBe(7);
    await c.close();
    await app.close();
    tmp.cleanup();
  });
});

export type { ServerMessage };
