/**
 * [review-room] 클라이언트 RoomClient 적대적 검토 — Node 에서 ws 대체 생성자를 주입한다.
 *  - 실제 서버 + 프록시 소켓(ws 를 감싸 보낸 프레임 기록·받은 프레임 버리기·강제 끊기)
 *  - 가짜 소켓(서버 없이 메시지를 손으로 넣는다)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket as NodeWS } from 'ws';
import type { ServerMessage } from '@cage/room-core';
import { RoomClient } from '../../client/src/net/roomClient.ts';
import { startServer, type RunningServer } from '../src/server.ts';
import { makeSecretGame, type SecretView } from '../../../packages/room-core/test/helpers/fakeGame.ts';
import { connect, sleep, waitFor, type TestClient } from './helpers/wsClient.ts';

const GAME = 'test-secret';
type ViewMsg = Extract<ServerMessage<SecretView>, { t: 'view' }>;
type Joined = Extract<ServerMessage<SecretView>, { t: 'joined' }>;

type Coded = Error & { code?: string };

/** 약속이 ms 안에 끝나는지 — 끝나면 결과, 아니면 'pending' */
async function settleWithin<T>(p: Promise<T>, ms: number): Promise<{ ok: true; value: T } | { ok: false; error: Coded } | 'pending'> {
  return Promise.race([
    p.then(
      (value) => ({ ok: true as const, value }),
      (error: Coded) => ({ ok: false as const, error }),
    ),
    sleep(ms).then(() => 'pending' as const),
  ]);
}

// ── 실제 ws 를 감싼 프록시 소켓 ───────────────────────────────

interface ProxyHooks {
  /** true 를 돌려주면 그 프레임을 클라이언트에 넘기지 않고 소켓을 끊는다(응답 유실 흉내) */
  dropIncoming?: (text: string) => boolean;
}

function proxyFactory(hooks: ProxyHooks = {}) {
  const sockets: ProxySocket[] = [];
  const sent: { socket: number; msg: Record<string, unknown> }[] = [];
  class ProxySocket {
    readonly inner: NodeWS;
    readonly index: number;
    onopen: ((ev: unknown) => void) | null = null;
    onmessage: ((ev: { data: string }) => void) | null = null;
    onclose: ((ev: unknown) => void) | null = null;
    onerror: ((ev: unknown) => void) | null = null;
    constructor(url: string) {
      this.index = sockets.length;
      sockets.push(this);
      this.inner = new NodeWS(url);
      this.inner.on('open', () => this.onopen?.({}));
      this.inner.on('message', (data) => {
        const text = data.toString();
        if (hooks.dropIncoming?.(text)) {
          this.inner.terminate();
          return;
        }
        this.onmessage?.({ data: text });
      });
      this.inner.on('close', () => this.onclose?.({}));
      this.inner.on('error', () => this.onerror?.({}));
    }
    get readyState() {
      return this.inner.readyState;
    }
    send(data: string) {
      sent.push({ socket: this.index, msg: JSON.parse(data) as Record<string, unknown> });
      this.inner.send(data);
    }
    close() {
      this.inner.close();
    }
    terminate() {
      this.inner.terminate();
    }
  }
  return { WS: ProxySocket as unknown as typeof globalThis.WebSocket, sockets, sent };
}

// ── 서버 없는 가짜 소켓 ──────────────────────────────────────

function fakeFactory() {
  const sockets: FakeSocket[] = [];
  class FakeSocket {
    readyState = 0;
    readonly url: string;
    readonly sent: Record<string, unknown>[] = [];
    onopen: ((ev: unknown) => void) | null = null;
    onmessage: ((ev: { data: string }) => void) | null = null;
    onclose: ((ev: unknown) => void) | null = null;
    onerror: ((ev: unknown) => void) | null = null;
    constructor(url: string) {
      this.url = url;
      sockets.push(this);
    }
    send(data: string) {
      if (this.readyState !== 1) throw new Error('열리지 않은 소켓에 보냈다');
      this.sent.push(JSON.parse(data) as Record<string, unknown>);
    }
    close() {
      if (this.readyState >= 2) return;
      this.readyState = 3;
      setTimeout(() => this.onclose?.({}), 0);
    }
    // ── 테스트 조작 ──
    accept() {
      this.readyState = 1;
      this.onopen?.({});
    }
    deliver(msg: unknown) {
      this.onmessage?.({ data: JSON.stringify(msg) });
    }
    drop() {
      this.readyState = 3;
      this.onclose?.({});
    }
    last(t: string) {
      return [...this.sent].reverse().find((m) => m.t === t);
    }
  }
  return { WS: FakeSocket as unknown as typeof globalThis.WebSocket, sockets };
}

const TICKET = { gameId: GAME, roomId: '11111111-1111-4111-8111-111111111111', roomCode: 'ACDEF', seatId: 'red', reconnectKey: 'a'.repeat(64) };
function joinedFor(reqId: string, version: number, counter = 0): Joined {
  return {
    t: 'joined',
    reqId,
    result: {
      gameId: GAME,
      roomId: TICKET.roomId,
      roomCode: TICKET.roomCode,
      seatId: 'red',
      reconnectKey: TICKET.reconnectKey,
      version,
      view: { seatId: 'red', counter, version } as unknown as SecretView,
    },
  };
}

// ── 실제 서버 ───────────────────────────────────────────────

describe('[review-room] RoomClient · 실제 서버', () => {
  const servers: RunningServer[] = [];
  const clients: RoomClient<SecretView>[] = [];
  const testClients: TestClient[] = [];
  afterEach(async () => {
    for (const c of clients.splice(0)) c.close();
    await Promise.all(testClients.splice(0).map((c) => c.close()));
    await Promise.all(servers.splice(0).map((s) => s.close()));
  });

  async function boot(port = 0) {
    const s = await startServer({ port, host: '127.0.0.1', dbPath: ':memory:', adapters: [makeSecretGame(GAME)], quiet: true });
    servers.push(s);
    return s;
  }
  async function duo(srv: RunningServer, WS: typeof globalThis.WebSocket) {
    const client = new RoomClient<SecretView>(srv.wsUrl, WS);
    clients.push(client);
    const created = await client.create(GAME);
    await client.join(GAME, created.roomCode, 'red');
    const blue = await connect(srv.wsUrl);
    testClients.push(blue);
    const jb = await blue.request<Joined>({ t: 'join', reqId: 'b-join', gameId: GAME, roomCode: created.roomCode, seatId: 'blue' });
    expect(jb.t).toBe('joined');
    return { client, blue, created };
  }

  it('ROOM-client-resend: 끊긴 동안 보낸 명령은 복귀 뒤 같은 commandId 로 한 번만 전송·커밋된다', async () => {
    const srv = await boot();
    const px = proxyFactory();
    const { client, blue } = await duo(srv, px.WS);
    blue.mark();
    px.sockets[0]!.terminate();
    await waitFor(() => client.connState === 'reconnecting');
    const p = client.send('inc', { by: 2 }, { commandId: 'offline-1' });
    const res = await p;
    expect(res.receipt).toMatchObject({ commandId: 'offline-1', status: 'committed', version: 1 });
    expect(res.receipt.duplicate).toBeUndefined();
    const cmdFrames = px.sent.filter((s) => s.msg.t === 'cmd');
    expect(cmdFrames.map((s) => s.msg.commandId)).toEqual(['offline-1']);
    expect(cmdFrames[0]!.msg.expectedVersion).toBe(0);
    // 재연결 소켓에서 resume 이 cmd 보다 먼저
    const second = px.sent.filter((s) => s.socket === 1).map((s) => s.msg.t);
    expect(second.slice(0, 2)).toEqual(['resume', 'cmd']);
    await blue.next<ViewMsg>((m) => m.t === 'view' && m.version === 1);
    await sleep(60);
    expect(blue.count((m) => m.t === 'view')).toBe(1);
  });

  it('ROOM-client-resend: 서버가 커밋했는데 영수증이 오기 전에 끊기면 → 재접속·같은 commandId 재전송 → duplicate 영수증으로 끝나고 커밋은 한 번', async () => {
    const srv = await boot();
    let dropped = 0;
    const px = proxyFactory({
      dropIncoming: (text) => {
        if (dropped === 0 && text.includes('"t":"receipt"') && text.includes('"lost-1"')) {
          dropped += 1;
          return true;
        }
        return false;
      },
    });
    const { client, blue } = await duo(srv, px.WS);
    blue.mark();
    const res = await client.send('inc', { by: 4 }, { commandId: 'lost-1' });
    expect(dropped).toBe(1);
    expect(res.receipt).toMatchObject({ commandId: 'lost-1', status: 'committed', version: 1, duplicate: true });
    expect(res.view.counter).toBe(4);
    expect(client.version).toBe(1);
    expect(px.sent.filter((s) => s.msg.t === 'cmd' && s.msg.commandId === 'lost-1')).toHaveLength(2);
    await sleep(80);
    expect(blue.count((m) => m.t === 'view')).toBe(1);
    // 다음 명령은 새 commandId·최신 버전
    const next = await client.send('inc', { by: 1 });
    expect(next.receipt.commandId).not.toBe('lost-1');
    expect(next.receipt).toMatchObject({ status: 'committed', version: 2 });
  });

  it('ROOM-client-resend: stale 뒤에는 새 commandId 로 다시 보내 커밋된다 (같은 commandId 를 다시 쓰지 않는다)', async () => {
    const srv = await boot();
    const px = proxyFactory();
    const { client, blue, created } = await duo(srv, px.WS);
    // blue 가 먼저 커밋 → client 에 view 가 오기 전에 낡은 버전으로 보낸다
    const firstRes = await client.send('inc', { by: 1 }, { expectedVersion: 0, commandId: 'first' });
    expect(firstRes.receipt.status).toBe('committed');
    await blue.request({ t: 'cmd', reqId: 'b1', gameId: GAME, roomId: created.roomId, commandId: 'b1', expectedVersion: 1, type: 'inc', payload: { by: 1 } });
    const stale = await client.send('inc', { by: 1 }, { expectedVersion: 1 });
    expect(stale.receipt.status).toBe('stale');
    expect(stale.version).toBe(2);
    expect(client.version).toBe(2); // 최신 뷰를 받아 들였다
    const retry = await client.send('inc', { by: 1 });
    expect(retry.receipt.commandId).not.toBe(stale.receipt.commandId);
    expect(retry.receipt).toMatchObject({ status: 'committed', version: 3 });
  });

  it('ROOM-client-resume-fail: 서버가 재시작돼 방이 사라지면 자동 복귀가 한 번 실패하고 멈춘다 — 대기 중 명령은 그 오류로 끝나고, 재연결을 반복하지 않는다', async () => {
    const srv = await boot();
    const px = proxyFactory();
    const { client } = await duo(srv, px.WS);
    const errors: { code: string; message: string }[] = [];
    client.onError((e) => errors.push(e));
    const port = srv.port;
    await srv.close();
    servers.splice(servers.indexOf(srv), 1);
    await waitFor(() => client.connState === 'reconnecting');
    const pending = client.send('inc', { by: 1 }, { commandId: 'orphan' });
    // 같은 포트로 새 서버(:memory: — 방 없음)
    await boot(port);
    const r = await settleWithin(pending, 3000);
    expect(r, '명령 약속이 영원히 걸려 있으면 안 된다').not.toBe('pending');
    expect(r !== 'pending' && !r.ok && r.error.code).toBe('room_not_found');
    expect(client.connState).toBe('closed');
    expect(errors.map((e) => e.code)).toEqual(['room_not_found']);
    const n = px.sockets.length;
    await sleep(1300);
    expect(px.sockets.length, '복귀 실패 뒤 재연결을 반복하지 않는다').toBe(n);
  });

  it('ROOM-client-resume-fail: 키가 틀린 이어하기는 resume 을 한 번만 보내고 bad_reconnect_key 로 거절, 리스너 중복 알림·재시도 없음', async () => {
    const srv = await boot();
    const px = proxyFactory();
    const { client: owner, created } = await duo(srv, proxyFactory().WS);
    const client = new RoomClient<SecretView>(srv.wsUrl, px.WS);
    clients.push(client);
    const errors: unknown[] = [];
    client.onError((e) => errors.push(e));
    const r = await settleWithin(client.resume({ ...owner.seat!, reconnectKey: 'f'.repeat(64) }), 3000);
    expect(r).not.toBe('pending');
    expect(r !== 'pending' && !r.ok && r.error.code).toBe('bad_reconnect_key');
    expect(px.sent.filter((s) => s.msg.t === 'resume')).toHaveLength(1);
    expect(errors).toEqual([]); // 부른 쪽이 거절로 받는다 — 토스트 중복 없음
    await sleep(1200);
    expect(px.sockets).toHaveLength(1);
    expect(client.connState).toBe('closed');
    expect(created.roomCode).toBeTruthy();
  });

  it('ROOM-client-resume: 맞는 키로 이어하기는 resume 을 한 번만 보내고 최신 뷰를 받는다', async () => {
    const srv = await boot();
    const { client: owner, blue, created } = await duo(srv, proxyFactory().WS);
    await blue.request({ t: 'cmd', reqId: 'b1', gameId: GAME, roomId: created.roomId, commandId: 'b1', expectedVersion: 0, type: 'inc', payload: { by: 3 } });
    const px = proxyFactory();
    const tab = new RoomClient<SecretView>(srv.wsUrl, px.WS);
    clients.push(tab);
    const r = await tab.resume(owner.seat!);
    expect(r).toMatchObject({ seatId: 'red', version: 1 });
    expect(tab.view).toMatchObject({ seatId: 'red', counter: 3 });
    expect(px.sent.filter((s) => s.msg.t === 'resume')).toHaveLength(1);
  });
});

// ── 가짜 소켓 ───────────────────────────────────────────────

describe('[review-room] RoomClient · 가짜 소켓', () => {
  const clients: RoomClient<SecretView>[] = [];
  afterEach(() => {
    for (const c of clients.splice(0)) c.close();
  });
  function make() {
    const f = fakeFactory();
    const client = new RoomClient<SecretView>('ws://fake/ws', f.WS);
    clients.push(client);
    return { f, client };
  }
  async function seated() {
    const { f, client } = make();
    const p = client.join(GAME, TICKET.roomCode, 'red');
    f.sockets[0]!.accept();
    await waitFor(() => !!f.sockets[0]!.last('join'));
    f.sockets[0]!.deliver(joinedFor(f.sockets[0]!.last('join')!.reqId as string, 3));
    await p;
    return { f, client };
  }

  it('ROOM-client-old-view: 더 낮은 버전의 view 는 무시하고, 같거나 높은 버전만 받는다', async () => {
    const { f, client } = await seated();
    const seen: number[] = [];
    client.onView(({ version }) => seen.push(version));
    const s = f.sockets[0]!;
    s.deliver({ t: 'view', version: 2, view: { seatId: 'red', counter: -1, version: 2 }, presence: {} });
    expect(client.version).toBe(3);
    expect((client.view as unknown as { counter: number }).counter).toBe(0);
    s.deliver({ t: 'view', version: 5, view: { seatId: 'red', counter: 9, version: 5 }, presence: {} });
    s.deliver({ t: 'view', version: 4, view: { seatId: 'red', counter: -4, version: 4 }, presence: {} });
    expect(client.version).toBe(5);
    expect((client.view as unknown as { counter: number }).counter).toBe(9);
    expect(seen).toEqual([5]);
  });

  it('ROOM-client-close: close() 뒤에는 재연결하지 않고 closed, 대기 중 명령은 closed 로 끝난다', async () => {
    const { f, client } = await seated();
    const p = client.send('inc', { by: 1 });
    client.close();
    const r = await settleWithin(p, 500);
    expect(r).not.toBe('pending');
    expect(r !== 'pending' && !r.ok && r.error.code).toBe('closed');
    await sleep(700);
    expect(client.connState).toBe('closed');
    expect(f.sockets).toHaveLength(1);
  });

  it('ROOM-client-close: 재연결을 기다리는 중(소켓 없음)에 close() 해도 closed 가 되고 새 소켓을 열지 않는다', async () => {
    const { f, client } = await seated();
    const p = client.send('inc', { by: 1 }, { commandId: 'queued' });
    f.sockets[0]!.drop();
    expect(client.connState).toBe('reconnecting');
    client.close();
    expect(client.connState).toBe('closed');
    const r = await settleWithin(p, 300);
    expect(r !== 'pending' && !r.ok && r.error.code).toBe('closed');
    await sleep(800);
    expect(f.sockets).toHaveLength(1);
  });

  it('ROOM-client-disconnect: 응답 전에 끊긴 입장·생성 요청은 걸려 있지 않고, 같은 claimNonce 로 한 번 다시 보낸 뒤에도 끊기면 disconnected 로 끝난다 (명령은 재전송 대상으로 남는다)', async () => {
    // RR-13 이후 계약: 입장·생성은 응답 전에 끊기면 재연결 뒤 같은 claimNonce 로 **한 번만** 자동 재시도한다
    const { f, client } = make();
    const joinP = client.join(GAME, 'HJKLM', 'red');
    f.sockets[0]!.accept();
    await waitFor(() => !!f.sockets[0]!.last('join'));
    f.sockets[0]!.drop();
    expect(await settleWithin(joinP, 100), '재시도를 기다리는 중').toBe('pending');
    await waitFor(() => f.sockets.length === 2, 2000);
    f.sockets[1]!.accept();
    await waitFor(() => !!f.sockets[1]!.last('join'));
    expect(f.sockets[1]!.last('join')!.claimNonce).toBe(f.sockets[0]!.last('join')!.claimNonce);
    f.sockets[1]!.drop();
    const r = await settleWithin(joinP, 300);
    expect(r, '입장 약속이 걸려 있으면 안 된다').not.toBe('pending');
    expect(r !== 'pending' && !r.ok && r.error.code).toBe('disconnected');
    await sleep(700);
    expect(f.sockets.filter((s) => s.sent.some((m) => m.t === 'join'))).toHaveLength(2);
  });

  it('ROOM-client-resend: 복귀(resume) 응답 전에 보낸 명령은 복귀가 끝난 뒤 한 번만 나간다 (resume → cmd 순서, 중복 전송 없음)', async () => {
    const { f, client } = await seated();
    f.sockets[0]!.drop();
    await waitFor(() => f.sockets.length === 2, 2000);
    const s2 = f.sockets[1]!;
    s2.accept();
    const resumeMsg = s2.last('resume');
    expect(resumeMsg).toBeTruthy();
    const p = client.send('inc', { by: 1 }, { commandId: 'during-resume' });
    expect(s2.sent.filter((m) => m.t === 'cmd')).toHaveLength(0);
    s2.deliver(joinedFor(resumeMsg!.reqId as string, 3));
    await waitFor(() => s2.sent.some((m) => m.t === 'cmd'));
    await sleep(20);
    expect(s2.sent.map((m) => m.t)).toEqual(['resume', 'cmd']);
    expect(s2.last('cmd')).toMatchObject({ commandId: 'during-resume', expectedVersion: 3 });
    s2.deliver({ t: 'receipt', reqId: 'during-resume', receipt: { commandId: 'during-resume', seatId: 'red', type: 'inc', status: 'committed', version: 4 }, version: 4, view: { seatId: 'red', counter: 1, version: 4 } });
    const res = await p;
    expect(res.receipt.status).toBe('committed');
    expect(client.version).toBe(4);
  });

  it('ROOM-client-resend: 끊김 전에 보낸 명령은 재접속 뒤 처음 commandId·expectedVersion 그대로 재전송된다', async () => {
    const { f, client } = await seated();
    const p = client.send('inc', { by: 2 });
    const first = f.sockets[0]!.last('cmd')!;
    f.sockets[0]!.drop();
    await waitFor(() => f.sockets.length === 2, 2000);
    const s2 = f.sockets[1]!;
    s2.accept();
    s2.deliver(joinedFor(s2.last('resume')!.reqId as string, 3));
    await waitFor(() => !!s2.last('cmd'));
    expect(s2.last('cmd')).toEqual(first);
    s2.deliver({ t: 'receipt', reqId: first.reqId, receipt: { commandId: first.commandId, seatId: 'red', type: 'inc', status: 'committed', version: 4, duplicate: true }, version: 4, view: { seatId: 'red', counter: 2, version: 4 } });
    expect((await p).receipt.duplicate).toBe(true);
  });

  it('ROOM-client-resume-fail: 자동 복귀가 서버 내부 오류(일시적)로 실패하면 멈추지 않고 백오프로 다시 붙는다', async () => {
    const { f, client } = await seated();
    const p = client.send('inc', { by: 1 }, { commandId: 'keep' });
    f.sockets[0]!.drop();
    await waitFor(() => f.sockets.length === 2, 2000);
    const s2 = f.sockets[1]!;
    s2.accept();
    s2.deliver({ t: 'error', reqId: s2.last('resume')!.reqId, code: 'internal', message: '서버 내부 오류가 났다.' });
    await waitFor(() => f.sockets.length === 3, 3000);
    const s3 = f.sockets[2]!;
    s3.accept();
    s3.deliver(joinedFor(s3.last('resume')!.reqId as string, 3));
    await waitFor(() => !!s3.last('cmd'));
    s3.deliver({ t: 'receipt', reqId: 'keep', receipt: { commandId: 'keep', seatId: 'red', type: 'inc', status: 'committed', version: 4 }, version: 4, view: { seatId: 'red', counter: 1, version: 4 } });
    expect((await p).receipt.status).toBe('committed');
    expect(client.connState).toBe('open');
  });
});
