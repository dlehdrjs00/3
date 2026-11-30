/**
 * RR-13 입장·생성 멱등 (claimNonce) — 실제 HTTP+WS 서버와 실제 ws 소켓, 그리고 실제 RoomClient.
 *
 *  - 'joined'/'created' 응답이 망에서 사라지는 상황을 프록시 소켓으로 흉내 낸다(그 프레임을 넘기지 않고 끊는다).
 *  - 같은 claimNonce 로 다시 오면 서버는 새 재접속 키를 발급하고(이전 키 무효) 같은 모양으로 답한다.
 *  - nonce 가 없거나 다르면 seat_taken — 방 코드는 좌석 소유권이 아니다.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket as NodeWS } from 'ws';
import { MemoryStore, hashClaimNonce, type RoomRecord, type ServerMessage } from '@cage/room-core';
import { RoomClient } from '../../client/src/net/roomClient.ts';
import { startServer, type RunningServer, type StartServerOptions } from '../src/server.ts';
import { makeSecretGame, seqRandom, type SecretView } from '../../../packages/room-core/test/helpers/fakeGame.ts';
import { V1_FIXTURE, writeV1Db } from '../../../packages/room-core/test/helpers/v1db.ts';
import { connect, sleep, waitFor, type TestClient } from './helpers/wsClient.ts';

const GAME = 'test-secret';
const N1 = '5e'.repeat(32);
const N2 = '7f'.repeat(32);

type Created = Extract<ServerMessage, { t: 'created' }>;
type Joined = Extract<ServerMessage<SecretView>, { t: 'joined' }>;
type ErrorMsg = Extract<ServerMessage, { t: 'error' }>;
type Coded = Error & { code?: string };

let seq = 0;
const rid = (p = 'r') => `${p}-${++seq}`;

async function settleWithin<T>(p: Promise<T>, ms: number): Promise<{ ok: true; value: T } | { ok: false; error: Coded } | 'pending'> {
  return Promise.race([
    p.then(
      (value) => ({ ok: true as const, value }),
      (error: Coded) => ({ ok: false as const, error }),
    ),
    sleep(ms).then(() => 'pending' as const),
  ]);
}

/**
 * 실제 ws 를 감싼 프록시 소켓. dropIncoming 이 true 를 돌려준 프레임은 클라이언트에 넘기지 않고 소켓을 끊는다
 * (서버는 처리를 마쳤는데 응답이 망에서 사라진 상황). 끊긴 프레임 원문은 dropped 에 남겨 이전 키 무효를 확인한다.
 */
function proxyFactory(dropIncoming: (msg: ServerMessage) => boolean) {
  const sent: { socket: number; msg: Record<string, unknown> }[] = [];
  const dropped: ServerMessage[] = [];
  let sockets = 0;
  class ProxySocket {
    readonly inner: NodeWS;
    readonly index: number;
    onopen: ((ev: unknown) => void) | null = null;
    onmessage: ((ev: { data: string }) => void) | null = null;
    onclose: ((ev: unknown) => void) | null = null;
    onerror: ((ev: unknown) => void) | null = null;
    constructor(url: string) {
      this.index = sockets++;
      this.inner = new NodeWS(url);
      this.inner.on('open', () => this.onopen?.({}));
      this.inner.on('message', (data) => {
        const text = data.toString();
        const msg = JSON.parse(text) as ServerMessage;
        if (dropIncoming(msg)) {
          dropped.push(msg);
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
  }
  return {
    WS: ProxySocket as unknown as typeof globalThis.WebSocket,
    sent,
    dropped,
    sockets: () => sockets,
    sentOf: (t: string) => sent.filter((s) => s.msg.t === t),
  };
}

/** 앞에서부터 n 번째까지의 t 프레임을 떨어뜨린다 */
function dropFirst(t: ServerMessage['t'], n = 1) {
  let left = n;
  return (m: ServerMessage) => {
    if (m.t !== t || left <= 0) return false;
    left -= 1;
    return true;
  };
}

describe('RR-13 claimNonce · 실제 서버', () => {
  const servers: RunningServer[] = [];
  const clients: RoomClient<SecretView>[] = [];
  const sockets: TestClient[] = [];
  afterEach(async () => {
    for (const c of clients.splice(0)) c.close();
    await Promise.all(sockets.splice(0).map((c) => c.close()));
    await Promise.all(servers.splice(0).map((s) => s.close()));
  });

  async function boot(extra: Partial<StartServerOptions> = {}) {
    const s = await startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', adapters: [makeSecretGame(GAME)], quiet: true, ...extra });
    servers.push(s);
    return s;
  }
  async function sock(srv: RunningServer) {
    const c = await connect(srv.wsUrl);
    sockets.push(c);
    return c;
  }
  function client(srv: RunningServer, WS?: typeof globalThis.WebSocket) {
    const c = new RoomClient<SecretView>(srv.wsUrl, WS ?? (NodeWS as unknown as typeof globalThis.WebSocket));
    clients.push(c);
    return c;
  }

  it('기본 게임(startServer 기본값): join 응답이 사라진 뒤 같은 nonce 로 다시 join → 새 키로 앉고 이전 키는 무효, nonce 없거나 다르면 seat_taken', async () => {
    const srv = await startServer({ port: 0, dbPath: ':memory:', quiet: true });
    servers.push(srv);
    const game = srv.service.gameIds[0]!;
    const maker = await sock(srv);
    const created = await maker.request<Created>({ t: 'create', reqId: rid('c'), gameId: game });
    const observer = await sock(srv);
    await observer.request<Joined>({ t: 'join', reqId: rid('j'), gameId: game, roomCode: created.roomCode, seatId: 'future' });

    // 서버는 처리했지만 이 소켓은 응답을 읽기 전에 끊겼다
    const lostSock = await sock(srv);
    const lost = await lostSock.request<Joined>({ t: 'join', reqId: rid('j'), gameId: game, roomCode: created.roomCode, seatId: 'past', claimNonce: N1 });
    expect(lost.t).toBe('joined');
    lostSock.ws.terminate();
    await waitFor(() => srv.service.presence(game, created.roomId).past!.connected === false);
    expect(srv.service.presence(game, created.roomId).past!.claimed).toBe(true);

    const retry = await sock(srv);
    const none = await retry.request<ErrorMsg>({ t: 'join', reqId: rid('j'), gameId: game, roomCode: created.roomCode, seatId: 'past' });
    expect(none).toMatchObject({ t: 'error', code: 'seat_taken' });
    const wrong = await retry.request<ErrorMsg>({ t: 'join', reqId: rid('j'), gameId: game, roomCode: created.roomCode, seatId: 'past', claimNonce: N2 });
    expect(wrong).toMatchObject({ t: 'error', code: 'seat_taken', message: none.message });
    const again = await retry.request<Joined>({ t: 'join', reqId: rid('j'), gameId: game, roomCode: created.roomCode, seatId: 'past', claimNonce: N1 });
    expect(again.t).toBe('joined');
    expect(Object.keys(again.result).sort()).toEqual(Object.keys(lost.result).sort());
    expect(again.result).toMatchObject({ gameId: game, roomId: created.roomId, roomCode: created.roomCode, seatId: 'past' });
    expect(again.result.reconnectKey).not.toBe(lost.result.reconnectKey);
    expect(srv.service.presence(game, created.roomId).past).toEqual({ claimed: true, connected: true });

    const third = await sock(srv);
    const old = await third.request<ErrorMsg>({ t: 'resume', reqId: rid('r'), gameId: game, roomId: created.roomId, seatId: 'past', reconnectKey: lost.result.reconnectKey });
    expect(old).toMatchObject({ t: 'error', code: 'bad_reconnect_key' });
    const ok = await third.request<Joined>({ t: 'resume', reqId: rid('r'), gameId: game, roomId: created.roomId, seatId: 'past', reconnectKey: again.result.reconnectKey });
    expect(ok.t).toBe('joined');

    // nonce·그 해시·새 키는 다른 좌석 소켓에 실리지 않는다
    await sleep(50);
    const seen = observer.raw.join('\n');
    for (const secret of [N1, hashClaimNonce(N1), again.result.reconnectKey, lost.result.reconnectKey]) expect(seen).not.toContain(secret);
    // 서버 응답 어디에도 nonce 를 되돌려 주지 않는다
    expect(retry.raw.join('\n')).not.toContain(N1);
  });

  it('RoomClient.join: 첫 joined 가 유실되면 같은 claimNonce 로 한 번 자동 재시도해 앉는다 — 새 키로 복귀·명령이 된다', async () => {
    const srv = await boot();
    const maker = await sock(srv);
    const created = await maker.request<Created>({ t: 'create', reqId: rid('c'), gameId: GAME });
    const px = proxyFactory(dropFirst('joined'));
    const c = client(srv, px.WS);
    const r = await c.join(GAME, created.roomCode, 'red');
    const joins = px.sentOf('join');
    expect(joins).toHaveLength(2);
    expect(joins.map((j) => j.socket)).toEqual([0, 1]);
    const nonce = joins[0]!.msg.claimNonce as string;
    expect(nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(joins[1]!.msg.claimNonce).toBe(nonce);
    expect(joins[1]!.msg.reqId).not.toBe(joins[0]!.msg.reqId);
    const lost = (px.dropped[0] as Joined).result;
    expect(r.reconnectKey).not.toBe(lost.reconnectKey);
    expect(c.seat).toMatchObject({ roomId: created.roomId, seatId: 'red', reconnectKey: r.reconnectKey });
    expect(c.connState).toBe('open');
    // 앉은 소켓으로 명령이 바로 커밋된다
    const res = await c.send('inc', { by: 2 });
    expect(res.receipt).toMatchObject({ status: 'committed', version: 1 });
    // 새 키는 통하고 유실된 키는 막힌다
    const other = await sock(srv);
    expect(await other.request<ErrorMsg>({ t: 'resume', reqId: rid('r'), gameId: GAME, roomId: created.roomId, seatId: 'red', reconnectKey: lost.reconnectKey })).toMatchObject({ code: 'bad_reconnect_key' });
    expect((await other.request<Joined>({ t: 'resume', reqId: rid('r'), gameId: GAME, roomId: created.roomId, seatId: 'red', reconnectKey: r.reconnectKey })).result.version).toBe(1);
  });

  it('RoomClient.join: 재시도는 한 번뿐 — 두 번 다 유실되면 disconnected, 같은 탭에서 다시 누르면 같은 nonce 로 좌석을 되찾는다', async () => {
    const srv = await boot();
    const maker = await sock(srv);
    const created = await maker.request<Created>({ t: 'create', reqId: rid('c'), gameId: GAME });
    const px = proxyFactory(dropFirst('joined', 2));
    const c1 = client(srv, px.WS);
    const r1 = await settleWithin(c1.join(GAME, created.roomCode, 'blue'), 5000);
    expect(r1 !== 'pending' && !r1.ok && r1.error.code).toBe('disconnected');
    expect(px.sentOf('join')).toHaveLength(2);
    c1.close();
    expect(srv.service.presence(GAME, created.roomId).blue!.claimed).toBe(true);
    // 다른 사람(다른 탭)은 nonce 를 모른다
    const stranger = await sock(srv);
    expect(await stranger.request<ErrorMsg>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: created.roomCode, seatId: 'blue' })).toMatchObject({ code: 'seat_taken' });
    // 같은 탭의 새 RoomClient(로비에서 다시 '입장')는 결과를 모르는 nonce 를 이어 쓴다
    const px2 = proxyFactory(() => false);
    const c2 = client(srv, px2.WS);
    const r2 = await c2.join(GAME, created.roomCode.toLowerCase(), 'blue');
    expect(px2.sentOf('join')[0]!.msg.claimNonce).toBe(px.sentOf('join')[0]!.msg.claimNonce);
    expect(r2.seatId).toBe('blue');
    expect((await c2.send('inc', { by: 1 })).receipt.status).toBe('committed');
    // 성공한 뒤에는 nonce 를 버린다 — 다음 입장은 새 nonce
    const px3 = proxyFactory(() => false);
    const c3 = client(srv, px3.WS);
    const r3 = await settleWithin(c3.join(GAME, created.roomCode, 'blue'), 3000);
    expect(r3 !== 'pending' && !r3.ok && r3.error.code).toBe('seat_taken');
    expect(px3.sentOf('join')[0]!.msg.claimNonce).not.toBe(px2.sentOf('join')[0]!.msg.claimNonce);
  });

  it('RoomClient.create: created 가 유실되면 같은 nonce 로 재시도해 같은 방을 받는다(방은 하나만 생김)', async () => {
    const store = new MemoryStore();
    const inserted: RoomRecord[] = [];
    const orig = store.insertRoom.bind(store);
    store.insertRoom = (r: RoomRecord) => {
      orig(r);
      inserted.push(r);
    };
    const srv = await boot({ store });
    const px = proxyFactory(dropFirst('created'));
    const c = client(srv, px.WS);
    const made = await c.create(GAME, { mode: 'hard' });
    expect(inserted).toHaveLength(1);
    expect(made).toMatchObject({ roomId: inserted[0]!.roomId, roomCode: inserted[0]!.roomCode });
    const creates = px.sentOf('create');
    expect(creates).toHaveLength(2);
    expect(creates[1]!.msg.claimNonce).toBe(creates[0]!.msg.claimNonce);
    expect((px.dropped[0] as Created).roomId).toBe(made.roomId);
    expect(inserted[0]!.claimNonceHash).toBe(hashClaimNonce(creates[0]!.msg.claimNonce as string));
    store.close();
  });

  it('RoomClient.create(claimAll): created 가 유실돼도 같은 방의 모든 좌석 새 키를 받는다 — 유실된 키는 무효', async () => {
    const srv = await boot();
    const px = proxyFactory(dropFirst('created'));
    const c = client(srv, px.WS);
    const made = await c.create(GAME, { claimAll: true });
    const lost = px.dropped[0] as Created;
    expect(made.roomId).toBe(lost.roomId);
    const s = await sock(srv);
    for (const seatId of ['red', 'blue']) {
      const fresh = made.claimed!.find((x) => x.seatId === seatId)!;
      const old = lost.claimed!.find((x) => x.seatId === seatId)!;
      expect(fresh.reconnectKey).not.toBe(old.reconnectKey);
      expect(await s.request<ErrorMsg>({ t: 'resume', reqId: rid('r'), gameId: GAME, roomId: made.roomId, seatId, reconnectKey: old.reconnectKey })).toMatchObject({ code: 'bad_reconnect_key' });
      expect(await s.request<Joined>({ t: 'resume', reqId: rid('r'), gameId: GAME, roomId: made.roomId, seatId, reconnectKey: fresh.reconnectKey })).toMatchObject({ t: 'joined' });
    }
  });

  it('claimNonce 형식이 틀리면 bad_request(같은 reqId), 좌석은 점유되지 않고 방도 생기지 않는다 / null 은 없는 것으로 친다', async () => {
    const srv = await boot();
    const s = await sock(srv);
    const created = await s.request<Created>({ t: 'create', reqId: rid('c'), gameId: GAME });
    for (const bad of ['xyz', 'AB'.repeat(32), 'a'.repeat(31), 'a'.repeat(129), 42, { n: 1 }, ['a'.repeat(32)]]) {
      const reqId = rid('j');
      const e = await s.request<ErrorMsg>({ t: 'join', reqId, gameId: GAME, roomCode: created.roomCode, seatId: 'red', claimNonce: bad });
      expect(e, JSON.stringify(bad)).toMatchObject({ t: 'error', reqId, code: 'bad_request' });
      const ec = await s.request<ErrorMsg>({ t: 'create', reqId: rid('c'), gameId: GAME, claimNonce: bad });
      expect(ec.code).toBe('bad_request');
    }
    expect(srv.service.presence(GAME, created.roomId).red!.claimed).toBe(false);
    const j = await s.request<Joined>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: created.roomCode, seatId: 'red', claimNonce: null });
    expect(j.t).toBe('joined');
  });

  it('nonce 가 틀린 seat_taken 은 방 코드 추측 실패로 세지 않는다(rate_limited 아님)', async () => {
    const srv = await boot({ guessLimit: { max: 2, windowMs: 60_000 } });
    const s = await sock(srv);
    const created = await s.request<Created>({ t: 'create', reqId: rid('c'), gameId: GAME });
    await s.request<Joined>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: created.roomCode, seatId: 'red', claimNonce: N1 });
    const t = await sock(srv);
    for (let i = 0; i < 5; i++) {
      const e = await t.request<ErrorMsg>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: created.roomCode, seatId: 'red', claimNonce: i % 2 ? N2 : undefined });
      expect(e.code).toBe('seat_taken');
    }
    const ok = await t.request<Joined>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: created.roomCode, seatId: 'red', claimNonce: N1 });
    expect(ok.t).toBe('joined');
  });

  it('StartServerOptions.serviceOptions: 난수원을 넘기면 방 코드·roomId 가 재현된다(기존 호출은 그대로)', async () => {
    const a = await boot({ serviceOptions: { randomBytes: seqRandom(42) } });
    const b = await boot({ serviceOptions: { randomBytes: seqRandom(42) } });
    const sa = await sock(a);
    const sb = await sock(b);
    const ra = await sa.request<Created>({ t: 'create', reqId: rid('c'), gameId: GAME });
    const rb = await sb.request<Created>({ t: 'create', reqId: rid('c'), gameId: GAME });
    expect(rb.roomCode).toBe(ra.roomCode);
    expect(rb.roomId).toBe(ra.roomId);
    const errors: unknown[] = [];
    const base = makeSecretGame(GAME);
    const c = await boot({ adapters: [{ ...base, createState: () => { throw new Error('일부러'); } }], serviceOptions: { onInternalError: (e) => errors.push(e) } });
    const sc = await sock(c);
    expect(await sc.request<ErrorMsg>({ t: 'create', reqId: rid('c'), gameId: GAME })).toMatchObject({ code: 'internal' });
    expect(errors).toHaveLength(1);
  });
});

describe('RR-13 claimNonce · 이전 스키마(v1) 파일 DB 로 서버 시작', () => {
  it('startServer({dbPath: v1 파일}) → 열면서 v2 로 이전, 기존 좌석은 옛 키로 복귀·중복 영수증 그대로, 빈 좌석은 nonce 멱등 입장, 재시작 뒤에도 nonce 재시도가 통한다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cage-v1-server-'));
    const file = join(dir, 'rooms.sqlite');
    const f = V1_FIXTURE;
    const oldReceipt = writeV1Db(file);
    const opened: TestClient[] = [];
    let srv: RunningServer | null = null;
    try {
      srv = await startServer({ port: 0, host: '127.0.0.1', dbPath: file, adapters: [makeSecretGame(GAME)], quiet: true });
      const red = await connect(srv.wsUrl);
      opened.push(red);
      const back = await red.request<Joined>({ t: 'resume', reqId: rid('r'), gameId: GAME, roomId: f.roomId, seatId: 'red', reconnectKey: f.redKey });
      expect(back.result).toMatchObject({ roomCode: f.roomCode, version: 1 });
      expect(back.result.view).toMatchObject({ counter: 3 });
      const dup = await red.request<Extract<ServerMessage, { t: 'receipt' }>>({ t: 'cmd', reqId: rid('k'), gameId: GAME, roomId: f.roomId, commandId: 'old-1', expectedVersion: 0, type: 'inc', payload: { by: 3 } });
      expect(dup.receipt).toEqual({ ...oldReceipt, duplicate: true });
      // 옛 좌석은 nonce 로 못 가져간다
      const thief = await connect(srv.wsUrl);
      opened.push(thief);
      expect(await thief.request<ErrorMsg>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: f.roomCode, seatId: 'red', claimNonce: N1 })).toMatchObject({ code: 'seat_taken' });
      // 빈 좌석: 응답 유실 뒤 같은 nonce
      const lostSock = await connect(srv.wsUrl);
      const lost = await lostSock.request<Joined>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: f.roomCode, seatId: 'blue', claimNonce: N2 });
      lostSock.ws.terminate();
      await Promise.all(opened.splice(0).map((c) => c.close()));
      await srv.close();
      srv = null;

      // 재시작(이미 v2): nonce 해시가 남아 있어 재시도로 키를 다시 받는다
      srv = await startServer({ port: 0, host: '127.0.0.1', dbPath: file, adapters: [makeSecretGame(GAME)], quiet: true });
      const again = await connect(srv.wsUrl);
      opened.push(again);
      const blue = await again.request<Joined>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: f.roomCode, seatId: 'blue', claimNonce: N2 });
      expect(blue.t).toBe('joined');
      expect(blue.result.reconnectKey).not.toBe(lost.result.reconnectKey);
      expect(blue.result.version).toBe(1);
      const probe = await connect(srv.wsUrl);
      opened.push(probe);
      expect(await probe.request<ErrorMsg>({ t: 'resume', reqId: rid('r'), gameId: GAME, roomId: f.roomId, seatId: 'blue', reconnectKey: lost.result.reconnectKey })).toMatchObject({ code: 'bad_reconnect_key' });
      expect((await probe.request<Joined>({ t: 'resume', reqId: rid('r'), gameId: GAME, roomId: f.roomId, seatId: 'red', reconnectKey: f.redKey })).t).toBe('joined');
    } finally {
      await Promise.all(opened.map((c) => c.close()));
      if (srv) await srv.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('RR-13 claimNonce · RoomClient 가짜 소켓', () => {
  const clients: RoomClient<unknown>[] = [];
  afterEach(() => {
    for (const c of clients.splice(0)) c.close();
  });

  function fakeFactory() {
    const sockets: FakeSocket[] = [];
    class FakeSocket {
      readyState = 0;
      readonly sent: Record<string, unknown>[] = [];
      onopen: ((ev: unknown) => void) | null = null;
      onmessage: ((ev: { data: string }) => void) | null = null;
      onclose: ((ev: unknown) => void) | null = null;
      onerror: ((ev: unknown) => void) | null = null;
      constructor(_url: string) {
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

  it('입장마다 새 nonce(64자 hex)를 만든다 — 대상이 다르면 nonce 도 다르다', async () => {
    const f = fakeFactory();
    const c = new RoomClient('ws://fake/ws', f.WS);
    clients.push(c);
    const p1 = c.join(GAME, 'QQQQQ', 'red');
    f.sockets[0]!.accept();
    await waitFor(() => !!f.sockets[0]!.last('join'));
    const j1 = f.sockets[0]!.last('join')!;
    f.sockets[0]!.deliver({ t: 'error', reqId: j1.reqId, code: 'room_not_found', message: '없다' });
    await expect(p1).rejects.toMatchObject({ code: 'room_not_found' });
    const p2 = c.join(GAME, 'WWWWW', 'red');
    await waitFor(() => f.sockets[0]!.sent.filter((m) => m.t === 'join').length === 2);
    const j2 = f.sockets[0]!.last('join')!;
    f.sockets[0]!.deliver({ t: 'error', reqId: j2.reqId, code: 'room_not_found', message: '없다' });
    await expect(p2).rejects.toMatchObject({ code: 'room_not_found' });
    expect(j1.claimNonce).toMatch(/^[0-9a-f]{64}$/);
    expect(j2.claimNonce).toMatch(/^[0-9a-f]{64}$/);
    expect(j2.claimNonce).not.toBe(j1.claimNonce);
  });

  it('재시도를 기다리는 동안 close() 하면 다시 보내지 않고 closed 로 끝난다(소켓도 새로 열지 않는다)', async () => {
    const f = fakeFactory();
    const c = new RoomClient('ws://fake/ws', f.WS);
    clients.push(c);
    const p = c.join(GAME, 'KKKKK', 'red');
    f.sockets[0]!.accept();
    await waitFor(() => !!f.sockets[0]!.last('join'));
    f.sockets[0]!.drop();
    await sleep(10);
    c.close();
    const r = await settleWithin(p, 1500);
    expect(r !== 'pending' && !r.ok && r.error.code).toBe('closed');
    expect(f.sockets).toHaveLength(1);
    expect(c.connState).toBe('closed');
  });

  it('재시도 응답이 서버 오류면 그 오류로 끝난다(seat_taken — 첫 요청이 서버에 닿지 않았고 그새 남이 앉음)', async () => {
    const f = fakeFactory();
    const c = new RoomClient('ws://fake/ws', f.WS);
    clients.push(c);
    const p = c.join(GAME, 'PPPPP', 'red');
    f.sockets[0]!.accept();
    await waitFor(() => !!f.sockets[0]!.last('join'));
    const first = f.sockets[0]!.last('join')!;
    f.sockets[0]!.drop();
    await waitFor(() => f.sockets.length === 2, 3000);
    f.sockets[1]!.accept();
    await waitFor(() => !!f.sockets[1]!.last('join'));
    const second = f.sockets[1]!.last('join')!;
    expect(second.claimNonce).toBe(first.claimNonce);
    f.sockets[1]!.deliver({ t: 'error', reqId: second.reqId, code: 'seat_taken', message: '이미 앉아 있다' });
    await expect(p).rejects.toMatchObject({ code: 'seat_taken' });
    expect(f.sockets[1]!.sent.filter((m) => m.t === 'join')).toHaveLength(1);
  });
});
