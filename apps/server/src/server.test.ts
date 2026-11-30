/**
 * 서버 전체(HTTP + WebSocket + room-core + word-mass 어댑터)를 가짜 분석기로 띄워 왕복을 검사한다.
 * 실제 언어 엔진(main.ts)은 거치지 않는다.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { CommandEnvelope, CommandResponse, JoinResult, ServerMessage } from '../../../packages/room-core/src/contracts.ts';
import { GAME_ID, RETENTION_MS, type SendReceipt, type WMView } from '../../../packages/word-mass/src/contracts.ts';
import { FakeClock, fakeAnalyze, fakePreview } from '../../../packages/word-mass/src/adapter/fakeEngine.testutil.ts';
import { FAKE_DICTS, fakeGetDict } from '../../../packages/word-mass/src/adapter/testHarness.testutil.ts';
import { startAppServer, type RunningServer } from './app.ts';
import { RELAXED_LIMITS } from './ws.ts';

class Client {
  readonly msgs: ServerMessage[] = [];
  private consumed = new Set<number>();
  private waiters: Array<() => void> = [];
  private reqSeq = 0;
  constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      this.msgs.push(JSON.parse(String(data)) as ServerMessage);
      for (const w of [...this.waiters]) w();
    });
  }

  static connect(port: number): Promise<Client> {
    return new Promise((res, rej) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const c = new Client(ws);
      ws.once('open', () => res(c));
      ws.once('error', rej);
    });
  }

  sendRaw(s: string): void {
    this.ws.send(s);
  }

  /** 아직 소비하지 않은 메시지 중 조건에 맞는 첫 메시지를 기다린다 */
  waitFor<T extends ServerMessage>(pred: (m: ServerMessage) => boolean, timeoutMs = 3000): Promise<T> {
    return new Promise((res, rej) => {
      const check = () => {
        for (let i = 0; i < this.msgs.length; i++) {
          if (!this.consumed.has(i) && pred(this.msgs[i])) {
            this.consumed.add(i);
            this.waiters = this.waiters.filter((w) => w !== check);
            clearTimeout(timer);
            res(this.msgs[i] as T);
            return true;
          }
        }
        return false;
      };
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== check);
        rej(new Error(`메시지 대기 시간 초과. 받은 것: ${JSON.stringify(this.msgs.map((m) => m.t))}`));
      }, timeoutMs);
      if (!check()) this.waiters.push(check);
    });
  }

  /** 소비하지 않은 메시지 중 조건에 맞는 것이 지금 없는지 */
  hasUnconsumed(pred: (m: ServerMessage) => boolean): boolean {
    return this.msgs.some((m, i) => !this.consumed.has(i) && pred(m));
  }

  request<T extends ServerMessage>(msg: Record<string, unknown>): Promise<T> {
    const reqId = `q${++this.reqSeq}`;
    this.ws.send(JSON.stringify({ ...msg, reqId }));
    return this.waitFor<T>((m) => 'reqId' in m && m.reqId === reqId);
  }

  async joinLike(msg: Record<string, unknown>): Promise<JoinResult> {
    const m = await this.request(msg);
    if (m.t !== 'joined') throw new Error(`입장 실패: ${JSON.stringify(m)}`);
    return m.result;
  }

  async cmd(env: CommandEnvelope): Promise<CommandResponse> {
    const m = await this.request({ t: 'cmd', env });
    if (m.t !== 'cmdResult') throw new Error(`명령 실패: ${JSON.stringify(m)}`);
    return m.response;
  }

  waitView(pred: (v: WMView, version: number) => boolean = () => true): Promise<Extract<ServerMessage, { t: 'view' }>> {
    return this.waitFor((m) => m.t === 'view' && pred(m.view as WMView, m.version));
  }

  close(): Promise<void> {
    return new Promise((res) => {
      if (this.ws.readyState === WebSocket.CLOSED) return res();
      this.ws.once('close', () => res());
      this.ws.close();
    });
  }
}

function sendEnv(roomId: string, commandId: string, expectedVersion: number, text: string): CommandEnvelope {
  return {
    gameId: GAME_ID,
    roomId,
    commandId,
    expectedVersion,
    type: 'send',
    payload: { text, choices: [], preview: fakePreview(text, FAKE_DICTS['fake-1']) },
  };
}

function env(roomId: string, commandId: string, expectedVersion: number, type: string, payload: unknown): CommandEnvelope {
  return { gameId: GAME_ID, roomId, commandId, expectedVersion, type, payload };
}

let server: RunningServer;
let clock: FakeClock;
let staticDir: string;
const logs: string[] = [];

beforeAll(async () => {
  clock = new FakeClock();
  staticDir = mkdtempSync(join(tmpdir(), 'wm-static-'));
  server = await startAppServer({
    port: 0,
    host: '127.0.0.1',
    dbPath: ':memory:',
    clock,
    tickMs: 0,
    staticDir: join(staticDir, 'missing'),
    log: (l) => logs.push(l),
    deps: { analyze: fakeAnalyze, getDict: fakeGetDict, currentDictVersion: 'fake-1' },
    limits: RELAXED_LIMITS,
  });
});

afterAll(async () => {
  await server.close();
  rmSync(staticDir, { recursive: true, force: true });
});

describe('HTTP', () => {
  it('/healthz, dist가 없을 때 안내 페이지, 확장자 있는 없는 파일은 404', async () => {
    const base = `http://127.0.0.1:${server.port}`;
    const hz = await fetch(`${base}/healthz`);
    expect(hz.status).toBe(200);
    expect(await hz.json()).toEqual({ ok: true, serverNow: clock.t });
    const home = await fetch(`${base}/`);
    expect(home.status).toBe(200);
    expect(home.headers.get('content-type')).toContain('text/html');
    expect(await home.text()).toContain('npm run build');
    expect((await fetch(`${base}/room/ABC`)).status).toBe(200);
    expect((await fetch(`${base}/nope.js`)).status).toBe(404);
    expect((await fetch(`${base}/ws`)).status).toBe(426);
    expect((await fetch(`${base}/healthz`, { method: 'POST' })).status).toBe(405);
  });

  it('dist가 있으면 정적 제공 + SPA 폴백, 경로 탈출 불가', async () => {
    const dist = join(staticDir, 'dist');
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>앱</title><div id="app"></div>');
    writeFileSync(join(dist, 'assets', 'app-abc.js'), 'console.log(1)');
    const s2 = await startAppServer({
      port: 0,
      host: '127.0.0.1',
      dbPath: ':memory:',
      clock,
      tickMs: 0,
      staticDir: dist,
      log: () => {},
      deps: { analyze: fakeAnalyze, getDict: fakeGetDict, currentDictVersion: 'fake-1' },
    });
    try {
      const base = `http://127.0.0.1:${s2.port}`;
      const idx = await fetch(`${base}/`);
      expect(await idx.text()).toContain('id="app"');
      const spa = await fetch(`${base}/room/K7QX2M`);
      expect(spa.status).toBe(200);
      expect(await spa.text()).toContain('id="app"');
      const js = await fetch(`${base}/assets/app-abc.js`);
      expect(js.headers.get('content-type')).toContain('javascript');
      expect(js.headers.get('cache-control')).toContain('immutable');
      expect(await js.text()).toBe('console.log(1)');
      expect((await fetch(`${base}/assets/none.js`)).status).toBe(404);
      expect((await fetch(`${base}/..%2f..%2fpackage.json`)).status).toBe(404);
      expect((await fetch(`${base}/%2e%2e/%2e%2e/package.json`)).status).toBe(404);
    } finally {
      await s2.close();
    }
  });
});

describe('WebSocket 왕복', () => {
  it('create/join/ready/send/중복 재전송/동시 송신/두 탭/접속 상태/resume/gone', async () => {
    const a = await Client.connect(server.port);
    const b = await Client.connect(server.port);

    // ---- 잘못된 메시지 ----
    a.sendRaw('{not json');
    expect(await a.waitFor((m) => m.t === 'error')).toMatchObject({ t: 'error', code: 'BAD_JSON' });
    a.sendRaw(JSON.stringify({ t: 'dance', reqId: 'x1' }));
    expect(await a.waitFor((m) => m.t === 'error')).toMatchObject({ t: 'error', reqId: 'x1', code: 'UNKNOWN_TYPE' });
    expect(await a.request({ t: 'cmd', env: env('r', 'c', 1, 'end', {}) })).toMatchObject({ t: 'error', code: 'NOT_BOUND' });
    expect(await a.request({ t: 'ping' })).toEqual({ t: 'pong', reqId: expect.any(String), serverNow: clock.t });
    expect(await a.request({ t: 'create', gameId: 'nope' })).toMatchObject({ t: 'error', code: 'UNKNOWN_GAME' });

    // ---- 만들기·입장 ----
    const ja = await a.joinLike({ t: 'create', gameId: GAME_ID, options: { cardId: 'last-train' } });
    expect(ja.seatId).toBe('A');
    const va0 = ja.view as WMView;
    expect(va0.seats.A.connected).toBe(true);
    expect(va0.cardId).toBe('last-train');
    const roomId = ja.roomId;
    expect(await b.request({ t: 'join', gameId: GAME_ID, code: 'ZZZZZZ' })).toMatchObject({ t: 'error', code: 'ROOM_NOT_FOUND' });
    const jb = await b.joinLike({ t: 'join', gameId: GAME_ID, code: va0.code.toLowerCase() });
    expect(jb.seatId).toBe('B');
    expect(jb.version).toBe(2);
    expect((jb.view as WMView).seats.A.connected).toBe(true);
    expect((jb.view as WMView).seats.B.connected).toBe(true);
    const aSeesB = await a.waitView((v, ver) => ver === 2 && v.seats.B.joined && v.seats.B.connected);
    expect((aSeesB.view as WMView).you).toBe('A');
    const c3 = await Client.connect(server.port);
    expect(await c3.request({ t: 'join', gameId: GAME_ID, code: va0.code })).toMatchObject({ t: 'error', code: 'ROOM_FULL' });

    // ---- 시작 ----
    expect((await a.cmd(env(roomId, 'a-ready', 2, 'ready', { ready: true }))).outcome.status).toBe('accepted');
    const rb = await b.cmd(env(roomId, 'b-ready', 3, 'ready', { ready: true }));
    expect(rb.outcome.receipt).toMatchObject({ kind: 'ready', started: true });
    await a.waitView((v, ver) => ver === 4 && v.phase === 'active');

    // ---- 보내기 ----
    const s1 = await a.cmd(sendEnv(roomId, 'a-send-1', 4, '저녁 먹었어?'));
    expect(s1.outcome.status).toBe('accepted');
    expect((s1.outcome.receipt as SendReceipt).after).toEqual({ 먹다: { A: 0, B: 2 }, 저녁: { A: 0, B: 2 } });
    const bView = await b.waitView((v, ver) => ver === 5 && v.messages.length === 1);
    expect((bView.view as WMView).messages[0]).toMatchObject({ seq: 1, from: 'A', text: '저녁 먹었어?' });
    expect((bView.view as WMView).pockets.mine['저녁']).toBe(2);

    // ---- 응답 유실 뒤 같은 commandId 재전송(오래된 버전) ----
    const dup = await a.cmd(sendEnv(roomId, 'a-send-1', 4, '저녁 먹었어?'));
    expect(dup.duplicate).toBe(true);
    expect(dup.outcome).toEqual(s1.outcome);
    expect(dup.version).toBe(5);
    expect((dup.view as WMView).pockets.mine['저녁']).toBe(0);

    // ---- 같은 버전으로 동시 송신: 하나만 수락 ----
    const [ra, rb2] = await Promise.all([
      a.cmd(sendEnv(roomId, 'a-love', 5, '사랑해')),
      b.cmd(sendEnv(roomId, 'b-love', 5, '사랑해')),
    ]);
    const statuses = [ra.outcome.status === 'accepted' ? 'ok' : ra.outcome.code, rb2.outcome.status === 'accepted' ? 'ok' : rb2.outcome.code].sort();
    expect(statuses).toEqual(['STALE_VERSION', 'ok']);
    const loser = ra.outcome.status === 'accepted' ? rb2 : ra;
    expect((loser.view as WMView).version).toBe(6);

    // ---- 두 탭(같은 좌석) ----
    const a2 = await Client.connect(server.port);
    const ra2 = await a2.joinLike({ t: 'resume', gameId: GAME_ID, roomId, reconnectKey: ja.reconnectKey });
    expect(ra2.seatId).toBe('A');
    expect(ra2.reconnectKey).toBe(ja.reconnectKey);
    expect((ra2.view as WMView).messages.length).toBe(2);
    expect(await a2.request({ t: 'resume', gameId: GAME_ID, roomId, reconnectKey: jb.reconnectKey + 'x' })).toMatchObject({
      t: 'error',
      code: 'BAD_KEY',
    });
    // 잘못된 resume 시도 뒤에도 a2는 A 좌석에 묶여 있다
    const ackSeq = 1;
    const ack = await b.cmd(env(roomId, 'b-ack', 0, 'ack', { seq: ackSeq }));
    expect(ack.outcome.status).toBe('accepted');
    await a.waitView((v) => v.messages[0]?.acked === true);
    await a2.waitView((v) => v.messages[0]?.acked === true);

    // 다른 방 봉투는 WRONG_ROOM
    expect(await a2.request({ t: 'cmd', env: env('other-room-0000000000', 'w1', 6, 'end', {}) })).toMatchObject({
      t: 'error',
      code: 'WRONG_ROOM',
    });

    // ---- 접속 상태: 탭 하나만 닫으면 그대로, 둘 다 닫으면 상대 뷰에서 미접속(같은 버전) ----
    await a.close();
    await new Promise((r) => setTimeout(r, 50));
    expect(b.hasUnconsumed((m) => m.t === 'view' && (m.view as WMView).seats.A.connected === false)).toBe(false);
    const verBefore = server.core.snapshot(GAME_ID, roomId, 'B')!.version;
    await a2.close();
    const off = await b.waitView((v) => v.seats.A.connected === false);
    expect(off.version).toBe(verBefore);

    // ---- 재접속(resume): 최신 뷰 + 상대에게 접속 알림 ----
    const a3 = await Client.connect(server.port);
    const ra3 = await a3.joinLike({ t: 'resume', gameId: GAME_ID, roomId, reconnectKey: ja.reconnectKey });
    expect(ra3.version).toBe(verBefore);
    expect((ra3.view as WMView).seats.A.connected).toBe(true);
    await b.waitView((v) => v.seats.A.connected === true);

    // ---- 종료 → 원문 사라짐, 종료 뒤 중복 재전송에도 원문 없음 ----
    const end = await b.cmd(env(roomId, 'b-end', 0, 'end', {}));
    expect(end.outcome.receipt).toMatchObject({ kind: 'end', reason: 'manual' });
    const endedView = await a3.waitView((v) => v.phase === 'ended');
    expect((endedView.view as WMView).messages).toEqual([]);
    const dupAfterEnd = await a3.cmd(sendEnv(roomId, 'a-send-1', 4, '저녁 먹었어?'));
    expect(dupAfterEnd.duplicate).toBe(true);
    // 4단계(ARCHITECTURE 9.1 S2, 핵심 규칙 7)로 기대가 바뀜: 종료 때 저장된 결과를 줄이므로 영수증(receipt) 없는 축소된 결과
    expect(dupAfterEnd.outcome).toEqual({
      commandId: 'a-send-1',
      type: 'send',
      status: 'accepted',
      versionAfter: s1.outcome.versionAfter,
      at: s1.outcome.at,
    });
    // 요청 자체(원문 재전송)를 뺀 응답 메시지에는 본문이 없다
    const lastResult = a3.msgs.filter((m) => m.t === 'cmdResult').at(-1)!;
    expect(JSON.stringify(lastResult)).not.toContain('먹었어');
    expect((await a3.cmd(sendEnv(roomId, 'a-late', 7, '사랑해'))).outcome.code).toBe('ROOM_CLOSED');

    // ---- 새 판 ----
    const nr = await a3.joinLike({ t: 'create', gameId: GAME_ID, options: { rematchOf: roomId } });
    expect(nr.roomId).not.toBe(roomId);
    const bRematch = await b.waitView((v) => v.ended?.rematchCode === (nr.view as WMView).code);
    expect((bRematch.view as WMView).seats.A.connected).toBe(false); // a3는 새 방으로 옮겨 감

    // ---- 24시간 뒤 삭제 → gone ----
    clock.advance(RETENTION_MS + 1);
    const t = server.tickNow();
    expect(t.purged.map((p) => p.roomId)).toContain(roomId);
    expect(await b.waitFor((m) => m.t === 'gone')).toEqual({ t: 'gone', gameId: GAME_ID, roomId });
    // 묶음이 풀렸으므로 명령은 NOT_BOUND
    expect(await b.request({ t: 'cmd', env: env(roomId, 'b-x', 0, 'end', {}) })).toMatchObject({ t: 'error', code: 'NOT_BOUND' });
    // 새 판 로비도 6시간이 지났으므로 함께 삭제되어 a3도 gone
    expect(await a3.waitFor((m) => m.t === 'gone')).toEqual({ t: 'gone', gameId: GAME_ID, roomId: nr.roomId });

    // 로그에 본문 없음
    expect(logs.join('\n')).not.toContain('먹었어');
    expect(logs.join('\n')).not.toContain('사랑해');

    await Promise.all([b.close(), a3.close(), c3.close()]);
  });

  it('잘못된 입력: 배열·reqId 없음·바이너리', async () => {
    const c = await Client.connect(server.port);
    c.sendRaw('[1,2]');
    expect(await c.waitFor((m) => m.t === 'error')).toMatchObject({ code: 'BAD_REQUEST' });
    c.sendRaw(JSON.stringify({ t: 'ping' }));
    expect(await c.waitFor((m) => m.t === 'error')).toMatchObject({ code: 'BAD_REQUEST' });
    c.ws.send(Buffer.from([1, 2, 3]), { binary: true });
    expect(await c.waitFor((m) => m.t === 'error')).toMatchObject({ code: 'BAD_REQUEST' });
    expect(await c.request({ t: 'resume', gameId: GAME_ID, roomId: 'abcdefghijklmnop', reconnectKey: 'k'.repeat(43) })).toMatchObject({
      code: 'ROOM_NOT_FOUND',
    });
    await c.close();
  });
});
