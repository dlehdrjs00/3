/**
 * LiveClient 통합 시험: 가짜 방 서버(ws)와 실제 WebSocket으로 주고받는다 (Node 22 내장 WebSocket).
 * 확인: create/resume·세션 저장, stale → 새 commandId로 1회 재시도, 응답 없음 → 재연결·resume 후 같은 commandId 재전송,
 *       rejected 토스트, replaced 후 재연결 중단, 끊기면 자동 resume, ping/pong 시계 보정.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocketServer, type WebSocket as WsSocket } from 'ws';
import type { GameView } from '@de/devils-edit/client-safe';
import type { ClientMessage, CommandEnvelope, ServerMessage } from '@de/room-core/contract';
import { LiveClient } from '../src/net';
import { SESSION_KEY, type KeyValueStorage } from '../src/lib/session';

type FakeView = { phase: string; n: number };
const asView = (v: FakeView) => v as unknown as GameView;

function memStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

interface Mock {
  url: string;
  wss: WebSocketServer;
  received: ClientMessage[];
  connections: number;
  close(): Promise<void>;
}

const SKEW = 5000;

async function mockServer(onMsg: (m: ClientMessage, ws: WsSocket, mock: Mock) => void): Promise<Mock> {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((r) => wss.once('listening', () => r()));
  const port = (wss.address() as { port: number }).port;
  const mock: Mock = {
    url: `ws://127.0.0.1:${port}/ws`,
    wss,
    received: [],
    connections: 0,
    close: () =>
      new Promise<void>((r) => {
        for (const c of wss.clients) c.terminate();
        wss.close(() => r());
      }),
  };
  wss.on('connection', (ws) => {
    mock.connections++;
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw)) as ClientMessage;
      mock.received.push(m);
      if (m.t === 'ping') {
        send(ws, { t: 'pong', clientTime: m.clientTime, serverNow: Date.now() + SKEW });
        return;
      }
      onMsg(m, ws, mock);
    });
  });
  return mock;
}

function send(ws: WsSocket, m: ServerMessage<FakeView>) {
  ws.send(JSON.stringify(m));
}

function joined(ws: WsSocket, reqId: string, version = 1, view: FakeView = { phase: 'lobby', n: 1 }) {
  send(ws, {
    t: 'joined',
    reqId,
    serverNow: Date.now() + SKEW,
    result: { gameId: 'devils-edit', roomId: 'room-1', roomCode: 'ABCD', seatId: 'seat-1', reconnectKey: 'key-1', version, view },
  });
}

const commands = (m: Mock) => m.received.filter((x): x is Extract<ClientMessage, { t: 'command' }> => x.t === 'command').map((x) => x.envelope);

async function until(pred: () => boolean, ms = 3000) {
  const t0 = Date.now();
  while (!pred()) {
    if (Date.now() - t0 > ms) throw new Error('timeout waiting for condition');
    await new Promise((r) => setTimeout(r, 10));
  }
}

let cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const f of cleanup.reverse()) await f();
  cleanup = [];
});

function client(mock: Mock, storage = memStorage()) {
  const c = new LiveClient(mock.url, { commandTimeoutMs: 250, requestTimeoutMs: 1000, backoffBaseMs: 20, backoffMaxMs: 80, pingIntervalMs: 100, storage });
  cleanup.push(() => c.dispose());
  return { c, storage };
}

describe('LiveClient (가짜 서버)', () => {
  it('create → joined: 세션 저장, 뷰·버전 반영, 연결됨, 서버 시계 보정', async () => {
    const mock = await mockServer((m, ws) => {
      if (m.t === 'create') joined(ws, m.reqId);
    });
    cleanup.push(() => mock.close());
    const { c, storage } = client(mock);
    expect(await c.create('지수')).toBe(true);
    const s = c.store.get();
    expect(s.conn).toBe('online');
    expect(s.version).toBe(1);
    expect(s.session?.roomCode).toBe('ABCD');
    expect(JSON.parse(storage.data.get(SESSION_KEY)!)).toEqual({ gameId: 'devils-edit', roomId: 'room-1', seatId: 'seat-1', reconnectKey: 'key-1', roomCode: 'ABCD' });
    const create = mock.received.find((x) => x.t === 'create');
    expect(create).toMatchObject({ t: 'create', gameId: 'devils-edit', nickname: '지수' });
    await until(() => mock.received.filter((x) => x.t === 'ping').length >= 2);
    await new Promise((r) => setTimeout(r, 30));
    expect(Math.abs(c.serverNow() - (Date.now() + SKEW))).toBeLessThan(150);
  });

  it('stale → 최신 뷰 반영 후 의도가 유효하면 새 commandId·새 expectedVersion으로 1회 재시도', async () => {
    const mock = await mockServer((m, ws) => {
      if (m.t === 'create') joined(ws, m.reqId);
      if (m.t === 'command') {
        const env = m.envelope;
        if (env.expectedVersion === 1) {
          send(ws, { t: 'receipt', serverNow: Date.now(), receipt: { commandId: env.commandId, status: 'stale', code: 'stale-version', version: 2, currentVersion: 2, view: { phase: 'lobby', n: 2 } } });
        } else {
          send(ws, { t: 'receipt', serverNow: Date.now(), receipt: { commandId: env.commandId, status: 'accepted', version: 3 } });
          send(ws, { t: 'state', version: 3, serverNow: Date.now(), view: { phase: 'lobby', n: 3 } });
        }
      }
    });
    cleanup.push(() => mock.close());
    const { c } = client(mock);
    await c.create('지수');
    const out = await c.command('setRounds', { rounds: 4 }, { isStillValid: (v) => (v as unknown as FakeView).n === 2 });
    expect(out).toBe('accepted');
    const envs = commands(mock);
    expect(envs).toHaveLength(2);
    expect(envs[0]!.commandId).not.toBe(envs[1]!.commandId);
    expect(envs[0]!.expectedVersion).toBe(1);
    expect(envs[1]!.expectedVersion).toBe(2);
    expect(envs[1]!.payload).toEqual({ rounds: 4 });
    await until(() => c.store.get().version === 3);
    expect(c.store.get().view).toEqual(asView({ phase: 'lobby', n: 3 }));
  });

  it('stale + 의도가 더는 유효하지 않으면 재시도하지 않고 안내', async () => {
    const mock = await mockServer((m, ws) => {
      if (m.t === 'create') joined(ws, m.reqId);
      if (m.t === 'command')
        send(ws, { t: 'receipt', serverNow: Date.now(), receipt: { commandId: m.envelope.commandId, status: 'stale', version: 2, currentVersion: 2, view: { phase: 'round', n: 2 } } });
    });
    cleanup.push(() => mock.close());
    const { c } = client(mock);
    await c.create('지수');
    const out = await c.command('start', {}, { isStillValid: (v) => (v as unknown as FakeView).phase === 'lobby' });
    expect(out).toBe('stale');
    expect(commands(mock)).toHaveLength(1);
    expect(c.store.get().version).toBe(2);
    expect(c.store.get().toasts.some((t) => t.text.includes('상황이 바뀌어서'))).toBe(true);
  });

  it('rejected → 한국어 메시지 토스트', async () => {
    const mock = await mockServer((m, ws) => {
      if (m.t === 'create') joined(ws, m.reqId);
      if (m.t === 'command')
        send(ws, { t: 'receipt', serverNow: Date.now(), receipt: { commandId: m.envelope.commandId, status: 'rejected', code: 'queue-capacity', message: '상대가 남은 턴 안에 답할 수 없어요.', version: 1 } });
    });
    cleanup.push(() => mock.close());
    const { c } = client(mock);
    await c.create('지수');
    expect(await c.command('submitTurn', { turnIndex: 0, lines: [{ kind: 'answer' }] })).toBe('rejected');
    expect(c.store.get().toasts.map((t) => t.kind + ':' + t.text)).toContain('error:상대가 남은 턴 안에 답할 수 없어요.');
  });

  it('응답이 없으면 재연결 → resume → 같은 commandId로 재전송 (중복 영수증은 조용히 처리)', async () => {
    let firstSeen = false;
    const mock = await mockServer((m, ws) => {
      if (m.t === 'create' || m.t === 'resume') joined(ws, m.reqId, 5);
      if (m.t === 'command') {
        if (!firstSeen) {
          firstSeen = true; // 처리했지만 영수증이 사라진 상황
          return;
        }
        send(ws, { t: 'receipt', serverNow: Date.now(), receipt: { commandId: m.envelope.commandId, status: 'accepted', version: 6, duplicate: true } });
      }
    });
    cleanup.push(() => mock.close());
    const { c } = client(mock);
    await c.create('지수');
    const out = await c.command('ready', { ready: true });
    expect(out).toBe('accepted');
    const envs = commands(mock);
    expect(envs).toHaveLength(2);
    expect(envs[1]!.commandId).toBe(envs[0]!.commandId);
    expect(envs[1]!.expectedVersion).toBe(envs[0]!.expectedVersion);
    const resume = mock.received.find((x) => x.t === 'resume');
    expect(resume).toMatchObject({ t: 'resume', roomId: 'room-1', seatId: 'seat-1', reconnectKey: 'key-1' });
    expect(mock.connections).toBeGreaterThanOrEqual(2);
    expect(c.store.get().toasts.filter((t) => t.kind === 'error')).toEqual([]);
  });

  it('서버가 연결을 끊으면 지수 백오프로 재연결하고 저장된 세션으로 자동 resume', async () => {
    let sock: WsSocket | null = null;
    const mock = await mockServer((m, ws) => {
      sock = ws;
      if (m.t === 'create') joined(ws, m.reqId, 1);
      if (m.t === 'resume') joined(ws, m.reqId, 7, { phase: 'round', n: 7 });
    });
    cleanup.push(() => mock.close());
    const { c } = client(mock);
    await c.create('지수');
    (sock as WsSocket | null)?.close();
    await until(() => c.store.get().conn === 'reconnecting', 1000);
    await until(() => c.store.get().conn === 'online' && c.store.get().version === 7, 3000);
    expect(mock.received.some((x) => x.t === 'resume')).toBe(true);
  });

  /**
   * 반쯤 열린(좀비) 소켓 흉내: 첫 연결은 입장 응답 뒤 TCP 읽기를 멈춰(pause) 아무것도 오가지 않고,
   * 닫기 핸드셰이크에도 답하지 않는다. 클라이언트는 close 이벤트를 받지 못한다.
   */
  async function zombieServer() {
    const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    await new Promise<void>((r) => wss.once('listening', () => r()));
    const port = (wss.address() as { port: number }).port;
    const state = { connections: 0, resumes: 0 };
    wss.on('connection', (ws) => {
      state.connections++;
      ws.on('message', (raw) => {
        const m = JSON.parse(String(raw)) as ClientMessage;
        if (m.t === 'ping') return send(ws, { t: 'pong', clientTime: m.clientTime, serverNow: Date.now() });
        if (m.t === 'create') {
          joined(ws, m.reqId, 1);
          setTimeout(() => (ws as unknown as { _socket: { pause(): void } })._socket.pause(), 30);
        }
        if (m.t === 'resume') {
          state.resumes++;
          joined(ws, m.reqId, 3, { phase: 'round', n: 3 });
        }
      });
    });
    cleanup.push(
      () =>
        new Promise<void>((r) => {
          for (const s of wss.clients) s.terminate();
          wss.close(() => r());
        }),
    );
    return { url: `ws://127.0.0.1:${port}/ws`, state };
  }

  it('좀비 소켓: 주기 ping에 응답이 없으면 close를 기다리지 않고 새 소켓으로 resume', async () => {
    const z = await zombieServer();
    const c = new LiveClient(z.url, { commandTimeoutMs: 5000, requestTimeoutMs: 1000, backoffBaseMs: 20, backoffMaxMs: 80, pingIntervalMs: 100, livenessTimeoutMs: 150, storage: memStorage() });
    cleanup.push(() => c.dispose());
    expect(await c.create('지수')).toBe(true);
    await until(() => z.state.resumes === 1 && c.store.get().conn === 'online' && c.store.get().version === 3, 3000);
    expect(z.state.connections).toBe(2);
  });

  it('좀비 소켓: 화면 복귀(kick) 때 확인 ping에 응답이 없으면 바로 재연결', async () => {
    const z = await zombieServer();
    // 주기 ping은 길게 두어 화면 복귀 확인 경로만 시험한다
    const c = new LiveClient(z.url, { commandTimeoutMs: 5000, requestTimeoutMs: 1000, backoffBaseMs: 2000, backoffMaxMs: 4000, pingIntervalMs: 60_000, livenessTimeoutMs: 150, storage: memStorage() });
    cleanup.push(() => c.dispose());
    expect(await c.create('지수')).toBe(true);
    await new Promise((r) => setTimeout(r, 2700)); // 시작 직후의 빠른 ping(1초·2.5초)이 지나간 뒤
    expect(z.state.connections).toBe(1);
    const t0 = Date.now();
    (c as unknown as { kick(): void }).kick();
    await until(() => z.state.resumes === 1 && c.store.get().conn === 'online', 2000);
    // 확인 시간(150ms) + 즉시 재연결 — 백오프(2초)를 기다리지 않는다
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  it('살아 있는 연결은 확인 ping 때문에 다시 연결하지 않는다', async () => {
    const mock = await mockServer((m, ws) => {
      if (m.t === 'create') joined(ws, m.reqId, 1);
    });
    cleanup.push(() => mock.close());
    const c = new LiveClient(mock.url, { commandTimeoutMs: 5000, requestTimeoutMs: 1000, backoffBaseMs: 20, backoffMaxMs: 80, pingIntervalMs: 50, livenessTimeoutMs: 150, storage: memStorage() });
    cleanup.push(() => c.dispose());
    await c.create('지수');
    (c as unknown as { kick(): void }).kick();
    await new Promise((r) => setTimeout(r, 600));
    expect(mock.connections).toBe(1);
    expect(c.store.get().conn).toBe('online');
  });

  it("'replaced'를 받으면 재연결을 멈추고 안내", async () => {
    const mock = await mockServer((m, ws) => {
      if (m.t === 'create') {
        joined(ws, m.reqId);
        setTimeout(() => send(ws, { t: 'replaced', message: '다른 기기에서 접속했어요.' }), 20);
      }
    });
    cleanup.push(() => mock.close());
    const { c } = client(mock);
    await c.create('지수');
    await until(() => c.store.get().conn === 'replaced');
    expect(c.store.get().notice).toBe('다른 기기에서 접속했어요.');
    const n = mock.connections;
    await new Promise((r) => setTimeout(r, 300));
    expect(mock.connections).toBe(n);
  });

  it('resume 실패(bad-key) → 저장된 세션 삭제, 홈으로', async () => {
    const mock = await mockServer((m, ws) => {
      if (m.t === 'resume') send(ws, { t: 'join-error', reqId: m.reqId, code: 'bad-key', message: '재접속 키가 맞지 않아요.' });
    });
    cleanup.push(() => mock.close());
    const storage = memStorage();
    storage.setItem(SESSION_KEY, JSON.stringify({ gameId: 'devils-edit', roomId: 'room-1', seatId: 'seat-1', reconnectKey: 'old', roomCode: 'ABCD' }));
    const { c } = client(mock, storage);
    expect(c.store.get().savedSession?.roomCode).toBe('ABCD');
    expect(await c.resumeSaved()).toBe(false);
    expect(storage.data.has(SESSION_KEY)).toBe(false);
    expect(c.store.get().session).toBeNull();
    expect(c.store.get().savedSession).toBeNull();
    expect(c.store.get().toasts.some((t) => t.text === '재접속 키가 맞지 않아요.')).toBe(true);
  });

  it('commandId 형식과 봉투 필드', async () => {
    const mock = await mockServer((m, ws) => {
      if (m.t === 'create') joined(ws, m.reqId, 4);
      if (m.t === 'command') send(ws, { t: 'receipt', serverNow: Date.now(), receipt: { commandId: m.envelope.commandId, status: 'accepted', version: 5 } });
    });
    cleanup.push(() => mock.close());
    const { c } = client(mock);
    await c.create('지수');
    await c.command('sealCut', { start: 3 });
    const env: CommandEnvelope = commands(mock)[0]!;
    expect(env.commandId).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(env).toMatchObject({ gameId: 'devils-edit', roomId: 'room-1', expectedVersion: 4, type: 'sealCut', payload: { start: 3 } });
  });
});
