import { randomBytes } from 'node:crypto';
import { connect as netConnect, type Socket } from 'node:net';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createServerApp } from '../src/app';
import { createDummyAdapter, type DummyView } from '../../../packages/room-core/test/helpers/dummy-adapter';
import { makeTempDir, quietLogger } from '../../../packages/room-core/test/helpers/harness';
import { TestClient } from './helpers/ws-client';

function mkApp(extra: Parameters<typeof createServerApp>[0]['ws'] = {}) {
  const tmp = makeTempDir('server-life-');
  const app = createServerApp({
    port: 0,
    host: '127.0.0.1',
    dbPath: join(tmp.dir, 'x.sqlite'),
    adapters: [createDummyAdapter()],
    clientDist: join(tmp.dir, 'none'),
    logger: quietLogger(),
    ws: extra,
  });
  return { app, tmp };
}

/** ping에 절대 답하지 않는 "죽은" WebSocket 연결(핸드셰이크만 직접 수행) */
function deadSocket(port: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const sock = netConnect(port, '127.0.0.1', () => {
      sock.write(
        'GET /ws HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
          `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      );
    });
    sock.once('data', (d) => {
      if (d.toString().startsWith('HTTP/1.1 101')) resolve(sock);
      else reject(new Error(d.toString()));
    });
    sock.on('error', () => {});
  });
}

describe('WebSocket 연결 수명', () => {
  it('서버 종료 시 클라이언트는 1001(going away)로 닫힌다', async () => {
    const { app, tmp } = mkApp();
    const { port } = await app.listen();
    const c = await TestClient.connect(`ws://127.0.0.1:${port}/ws`);
    c.send({ t: 'create', reqId: '1', gameId: 'dummy', nickname: '방장' });
    await c.waitType('joined');
    await app.close();
    expect((await c.closed).code).toBe(1001);
    tmp.cleanup();
  });

  it('ping에 답하지 않는 죽은 연결은 heartbeat가 정리한다', async () => {
    const { app, tmp } = mkApp({ heartbeatMs: 40 });
    const { port } = await app.listen();
    const sock = await deadSocket(port);
    const closed = new Promise<void>((r) => sock.once('close', () => r()));
    const t0 = Date.now();
    await closed;
    expect(Date.now() - t0).toBeLessThan(2_000);
    await app.close();
    tmp.cleanup();
  });

  it('한 연결에서 다른 방을 만들면 이전 좌석은 끊김으로 처리된다', async () => {
    const { app, tmp } = mkApp();
    const { port } = await app.listen();
    const url = `ws://127.0.0.1:${port}/ws`;
    const a = await TestClient.connect(url);
    a.send({ t: 'create', reqId: '1', gameId: 'dummy', nickname: '방장' });
    const r1 = (await a.waitType('joined')).result;
    const b = await TestClient.connect(url);
    b.send({ t: 'join', reqId: '2', gameId: 'dummy', roomCode: r1.roomCode, nickname: '손님' });
    await b.waitType('joined');
    a.send({ t: 'create', reqId: '3', gameId: 'dummy', nickname: '방장' });
    const r2 = (await a.waitType('joined', (m) => m.reqId === '3')).result;
    expect(r2.roomId).not.toBe(r1.roomId);
    const st = await b.waitType('state', (m) => (m.view as DummyView).others[0]?.connected === false);
    expect(st.version).toBe(3);
    // 새 방에서 명령이 정상 처리되고, 이전 방으로는 가지 않는다
    a.send({ t: 'command', envelope: { gameId: 'dummy', roomId: r2.roomId, commandId: 'x1', expectedVersion: r2.version, type: 'inc', payload: {} } });
    expect((await a.waitType('receipt')).receipt.status).toBe('accepted');
    a.send({ t: 'command', envelope: { gameId: 'dummy', roomId: r1.roomId, commandId: 'x2', expectedVersion: 3, type: 'inc', payload: {} } });
    expect((await a.waitType('receipt', (m) => m.receipt.commandId === 'x2')).receipt).toMatchObject({
      status: 'rejected',
      code: 'wrong-room',
    });
    await Promise.all([a.close(), b.close()]);
    await app.close();
    tmp.cleanup();
  });
});
