/**
 * 4단계 회귀 테스트: 서버 독립 검토(ARCHITECTURE 9.1)의 재현을 서버(HTTP + WebSocket) 수준으로 옮겨 고정한다.
 *
 *  S1  파일 DB(서버와 같은 openDb)에서 종료 뒤 .sqlite·-wal·-shm 바이트에 원문이 없고, 24시간 삭제 뒤 집계도 없다(재현 r1_disk_remnant)
 *  S3  상대가 손 내밀기를 숨겨도 내 연결에 같은 뷰가 다시 오지 않는다(재현 r3_hide_side_channel)
 *  S4  초대 코드 대입: IP당 join 실패 창, 연결당 실패 상한(재현 r4_flood (c))
 *  S5  방 생성·연결 수·명령 빈도 제한, 좌석당 명령 상한(재현 r4_flood (a)(b))
 *  S11 같은 commandId·다른 type → error COMMAND_ID_REUSED
 *  S14 create·join·resume의 문자열 필드 타입 검사 → BAD_REQUEST(재현 r9_http_ws_input)
 *  C18 정적 응답 보안 헤더(CSP·nosniff·no-referrer)
 *
 * 4단계 재검증(독립 검증 담당의 '아직 열림' 판정)에서 더한 것
 *  N1  다시 붙기로 연결당 토큰 버킷을 우회하지 못한다 + IP 공용 버킷(재현 verify-server/s5_bypass (2)(3))
 *  N2  다른 연결이 읽기 트랜잭션을 잡고 있어도 end가 서버를 멈추지 않고, 체크포인트는 tick에서 다시 시도(재현 s_atomic 5번)
 *  N3  수정 전 서버(secure_delete 꺼짐)가 남긴 빈 공간의 원문도 새 서버로 처음 열 때 정리(재현 s1_legacy)
 *  N4  상한에 닿은 좌석도 end로 방을 끝낼 수 있다(재현 s_misc 'S5 좌석당 저장 명령 상한 경계')
 */
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { MAX_COMMANDS_PER_SEAT, type CommandEnvelope, type ServerMessage } from '../../../packages/room-core/src/contracts.ts';
import { GAME_ID, RETENTION_MS, type WMView } from '../../../packages/word-mass/src/contracts.ts';
import { FakeClock, fakeAnalyze, fakePreview, mulberry32 } from '../../../packages/word-mass/src/adapter/fakeEngine.testutil.ts';
import { FAKE_DICTS, activeRoom, cmd, fakeGetDict, makeHarness, send } from '../../../packages/word-mass/src/adapter/testHarness.testutil.ts';
import { SCRUB_KEY, SERVER_META_TABLE, openDb, startAppServer, type AppServerOptions, type RunningServer } from './app.ts';
import { CONTENT_SECURITY_POLICY, NOT_BUILT_HTML } from './http.ts';
import { DEFAULT_LIMITS, RELAXED_LIMITS, type TransportLimits } from './ws.ts';

const DEPS = { analyze: fakeAnalyze, getDict: fakeGetDict, currentDictVersion: 'fake-1' };

class Client {
  readonly msgs: ServerMessage[] = [];
  private consumed = new Set<number>();
  private waiters: Array<() => void> = [];
  private reqSeq = 0;
  closeCode: number | null = null;
  readonly closed: Promise<number>;
  constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      this.msgs.push(JSON.parse(String(data)) as ServerMessage);
      for (const w of [...this.waiters]) w();
    });
    this.closed = new Promise((res) =>
      ws.once('close', (code: number) => {
        this.closeCode = code;
        res(code);
      }),
    );
  }
  /** ip: 보내는 쪽 루프백 주소(127.0.0.x)로 다른 IP를 흉내 낸다(N1) */
  static connect(port: number, ip?: string): Promise<Client> {
    return new Promise((res, rej) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, ip ? { localAddress: ip } : {});
      const c = new Client(ws);
      ws.once('open', () => res(c));
      ws.once('error', rej);
    });
  }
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
        rej(new Error(`대기 시간 초과: ${JSON.stringify(this.msgs.map((m) => m.t))}`));
      }, timeoutMs);
      if (!check()) this.waiters.push(check);
    });
  }
  request<T extends ServerMessage = ServerMessage>(msg: Record<string, unknown>): Promise<T> {
    const reqId = `q${++this.reqSeq}`;
    this.ws.send(JSON.stringify({ ...msg, reqId }));
    return this.waitFor<T>((m) => 'reqId' in m && m.reqId === reqId);
  }
  views(): Array<Extract<ServerMessage, { t: 'view' }>> {
    return this.msgs.filter((m): m is Extract<ServerMessage, { t: 'view' }> => m.t === 'view');
  }
  close(): Promise<void> {
    if (this.ws.readyState === WebSocket.CLOSED) return Promise.resolve();
    this.ws.close();
    return this.closed.then(() => undefined);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 서버 쪽 연결 수가 n이 될 때까지 기다린다(서버가 close를 처리한 뒤 다음 연결을 열도록) */
async function waitConnections(srv: RunningServer, n: number): Promise<void> {
  const until = Date.now() + 3000;
  while (srv.transport.connectionCount() !== n) {
    if (Date.now() > until) throw new Error(`연결 수 ${srv.transport.connectionCount()} ≠ ${n}`);
    await sleep(5);
  }
}

function env(roomId: string, commandId: string, expectedVersion: number, type: string, payload: unknown): CommandEnvelope {
  return { gameId: GAME_ID, roomId, commandId, expectedVersion, type, payload };
}

async function server(o: Partial<AppServerOptions> = {}): Promise<{ srv: RunningServer; clock: FakeClock; logs: string[] }> {
  const clock = new FakeClock();
  const logs: string[] = [];
  const srv = await startAppServer({
    port: 0,
    host: '127.0.0.1',
    dbPath: ':memory:',
    clock,
    tickMs: 0,
    staticDir: join(tmpdir(), 'wm-security-no-static'),
    log: (l) => logs.push(l),
    deps: DEPS,
    ...o,
  });
  return { srv, clock, logs };
}

/** 제한 판정용 가짜 시계 */
function limitClock(): { now: () => number; advance(ms: number): void } {
  let t = 1_000_000;
  return {
    now: () => t,
    advance(ms: number) {
      t += ms;
    },
  };
}

/** A가 만들고 B가 들어와 둘 다 준비한 방 */
async function wsActive(port: number): Promise<{ a: Client; b: Client; roomId: string; code: string; version: number }> {
  const a = await Client.connect(port);
  const b = await Client.connect(port);
  const ja = await a.request<Extract<ServerMessage, { t: 'joined' }>>({ t: 'create', gameId: GAME_ID });
  const code = (ja.result.view as WMView).code;
  await b.request({ t: 'join', gameId: GAME_ID, code });
  const roomId = ja.result.roomId;
  const ra = await a.request<Extract<ServerMessage, { t: 'cmdResult' }>>({ t: 'cmd', env: env(roomId, 'ra', 2, 'ready', { ready: true }) });
  const rb = await b.request<Extract<ServerMessage, { t: 'cmdResult' }>>({
    t: 'cmd',
    env: env(roomId, 'rb', ra.response.version, 'ready', { ready: true }),
  });
  return { a, b, roomId, code, version: rb.response.version };
}

// ===========================================================================
// C18 보안 헤더
// ===========================================================================

describe('C18 정적 응답 보안 헤더', () => {
  let dir: string;
  let srv: RunningServer;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'wm-sec-dist-'));
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>앱</title><div id="app"></div>');
    writeFileSync(join(dir, 'assets', 'app-abc.js'), 'console.log(1)');
    ({ srv } = await server({ staticDir: dir }));
  });
  afterAll(async () => {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('index·SPA 폴백·자산·404·healthz 모두 CSP(9.1의 정확한 값)·X-Content-Type-Options·Referrer-Policy', async () => {
    expect(CONTENT_SECURITY_POLICY).toBe(
      "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    const base = `http://127.0.0.1:${srv.port}`;
    for (const path of ['/', '/room/K7QX2M', '/assets/app-abc.js', '/assets/none.js', '/healthz', '/ws']) {
      const r = await fetch(`${base}${path}`);
      expect(r.headers.get('content-security-policy'), path).toBe(CONTENT_SECURITY_POLICY);
      expect(r.headers.get('x-content-type-options'), path).toBe('nosniff');
      expect(r.headers.get('referrer-policy'), path).toBe('no-referrer');
      await r.arrayBuffer();
    }
  });

  it('빌드 전 안내 페이지에도 CSP가 붙고, CSP에 막히는 인라인 style·script가 없다', async () => {
    expect(NOT_BUILT_HTML).not.toMatch(/<style|<script|style=/i);
    const { srv: s2 } = await server({ staticDir: join(tmpdir(), 'wm-sec-missing-dist') });
    try {
      const r = await fetch(`http://127.0.0.1:${s2.port}/`);
      expect(await r.text()).toContain('npm run build');
      expect(r.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
    } finally {
      await s2.close();
    }
  });
});

// ===========================================================================
// S14 입력 타입
// ===========================================================================

describe('S14 create·join·resume 문자열 필드 타입 검사', () => {
  it('문자열이 아닌 gameId·code·roomId·reconnectKey는 BAD_REQUEST(INTERNAL·오류 로그 없음)', async () => {
    const { srv, logs } = await server({ limits: RELAXED_LIMITS });
    try {
      const c = await Client.connect(srv.port);
      const weird: Array<Record<string, unknown>> = [
        { t: 'create', gameId: { toString: 1 } }, // 재현 r9: 전에는 String() 예외 → INTERNAL + '[ws] 예기치 못한 오류 t=create'
        { t: 'create', gameId: ['word-mass'] },
        { t: 'create', gameId: 42 },
        { t: 'create' },
        { t: 'join', gameId: GAME_ID, code: ['ABCDEF'] },
        { t: 'join', gameId: { toString: 1 }, code: 'ABCDEF' },
        { t: 'join', gameId: GAME_ID },
        { t: 'resume', gameId: GAME_ID, roomId: 'AAAAAAAAAAAAAAAAAAAAAAAA', reconnectKey: 7 },
        { t: 'resume', gameId: { toString: 1 }, roomId: 'AAAAAAAAAAAAAAAAAAAAAAAA', reconnectKey: 'A'.repeat(43) },
        { t: 'resume', gameId: GAME_ID, roomId: null, reconnectKey: 'A'.repeat(43) },
      ];
      for (const w of weird) {
        const m = await c.request(w);
        expect(m, JSON.stringify(w)).toMatchObject({ t: 'error', code: 'BAD_REQUEST' });
      }
      // 문자열이면 원래 오류 코드
      expect(await c.request({ t: 'create', gameId: 'nope' })).toMatchObject({ t: 'error', code: 'UNKNOWN_GAME' });
      expect(await c.request({ t: 'join', gameId: GAME_ID, code: 'ZZZZZZ' })).toMatchObject({ t: 'error', code: 'ROOM_NOT_FOUND' });
      expect(logs).toEqual([]);
      await c.close();
    } finally {
      await srv.close();
    }
  });
});

// ===========================================================================
// S3 숨김 부채널
// ===========================================================================

describe('S3 연결별 마지막 발행 뷰 지문', () => {
  it('B가 A의 손 내밀기를 숨겨도 A 연결에 view가 하나도 더 오지 않는다(serverNow만 다른 같은 뷰도 보내지 않음)', async () => {
    const { srv, clock } = await server({ limits: RELAXED_LIMITS });
    try {
      const { a, b, roomId, version } = await wsActive(srv.port);
      await a.request({ t: 'cmd', env: env(roomId, 'sig', version, 'signal', { lexemeId: '사랑' }) });
      await b.waitFor((m) => m.t === 'view' && (m.view as WMView).signals.theirs?.lexemeId === '사랑');
      await sleep(100);
      const aBefore = a.views().length;
      const bBefore = b.views().length;
      clock.advance(5000); // 시각만 달라지게(serverNow)
      const hide = await b.request<Extract<ServerMessage, { t: 'cmdResult' }>>({ t: 'cmd', env: env(roomId, 'hide', version, 'hideSignal', {}) });
      expect(hide.response.outcome.status).toBe('accepted');
      // 숨긴 B 자신의 뷰는 cmdResult로 그대로 받고, B의 다른 연결을 위해 발행은 한다(내용이 바뀌었으므로)
      expect((hide.response.view as WMView).signals.theirs).toBeNull();
      await sleep(150);
      expect(a.views().length).toBe(aBefore); // 재현 r3: 전에는 5 → 6
      expect(b.views().length).toBe(bBefore + 1);
      // A가 거두면 A의 뷰는 바뀌지만 B의 뷰(이미 숨김 → null)는 그대로 → B에게도 더 오지 않는다
      await a.request({ t: 'cmd', env: env(roomId, 'wd', version, 'withdrawSignal', {}) });
      await sleep(150);
      expect(b.views().length).toBe(bBefore + 1);
      // 같은 낱말로 다시 내밀어도(S9: 숨김 유지) B에게 오지 않는다
      await a.request({ t: 'cmd', env: env(roomId, 'sig2', version, 'signal', { lexemeId: '사랑' }) });
      await sleep(150);
      expect(b.views().length).toBe(bBefore + 1);
      // 실제 변화(메시지)는 둘 다 받는다
      const text = '저녁 먹었어?';
      await a.request({
        t: 'cmd',
        env: env(roomId, 'send1', version, 'send', { text, choices: [], preview: fakePreview(text, FAKE_DICTS['fake-1']) }),
      });
      await b.waitFor((m) => m.t === 'view' && (m.view as WMView).messages.length === 1);
      await a.waitFor((m) => m.t === 'view' && (m.view as WMView).messages.length === 1);
      await Promise.all([a.close(), b.close()]);
    } finally {
      await srv.close();
    }
  });

  it('같은 좌석의 새 연결(resume)은 처음 발행을 그대로 받는다(지문은 연결마다)', async () => {
    const { srv } = await server({ limits: RELAXED_LIMITS });
    try {
      const a = await Client.connect(srv.port);
      const ja = await a.request<Extract<ServerMessage, { t: 'joined' }>>({ t: 'create', gameId: GAME_ID });
      const b = await Client.connect(srv.port);
      await b.request({ t: 'join', gameId: GAME_ID, code: (ja.result.view as WMView).code });
      await a.waitFor((m) => m.t === 'view' && (m.view as WMView).seats.B.connected);
      const a2 = await Client.connect(srv.port);
      await a2.request({ t: 'resume', gameId: GAME_ID, roomId: ja.result.roomId, reconnectKey: ja.result.reconnectKey });
      // a2가 붙어도 A 좌석의 접속 상태는 그대로(이미 접속) → 발행 없음. B가 나가면 a·a2 모두 받는다
      await b.close();
      await a.waitFor((m) => m.t === 'view' && !(m.view as WMView).seats.B.connected);
      await a2.waitFor((m) => m.t === 'view' && !(m.view as WMView).seats.B.connected);
      await Promise.all([a.close(), a2.close()]);
    } finally {
      await srv.close();
    }
  });
});

// ===========================================================================
// S4·S5 제한
// ===========================================================================

describe('S4·S5 전송 계층 제한', () => {
  it('운영 기본값은 9.1 그대로(+ N1의 IP 공용 버킷)', () => {
    // 4단계 재검증 N1로 IP 공용 버킷(용량 60, 초당 20)을 더했다. 9.1의 나머지 값은 그대로
    expect({ ...DEFAULT_LIMITS }).toEqual({
      maxConnectionsPerIp: 50,
      bucketCapacity: 20,
      refillPerSecond: 5,
      ipBucketCapacity: 60,
      ipRefillPerSecond: 20,
      createWindowMs: 600_000,
      maxCreatesPerWindow: 20,
      joinFailWindowMs: 60_000,
      maxJoinFailsPerWindow: 10,
      maxJoinFailsPerConnection: 20,
    } satisfies TransportLimits);
  });

  it('S4: IP당 join 실패 10회/1분 → 창이 지날 때까지 조회 없이 RATE_LIMITED(맞는 코드여도 좌석 안 줌), 연결당 20회 실패면 연결 종료', async () => {
    const lc = limitClock();
    const { srv } = await server({ limits: { ...RELAXED_LIMITS, maxJoinFailsPerWindow: 10, maxJoinFailsPerConnection: 20, joinFailWindowMs: 60_000, now: lc.now } });
    try {
      const host = await Client.connect(srv.port);
      const jh = await host.request<Extract<ServerMessage, { t: 'joined' }>>({ t: 'create', gameId: GAME_ID });
      const realCode = (jh.result.view as WMView).code;
      const atk = await Client.connect(srv.port);
      const codes: string[] = [];
      for (let i = 0; i < 10; i++) {
        const m = await atk.request({ t: 'join', gameId: GAME_ID, code: 'ZZZZZZ' });
        codes.push((m as { code?: string }).code ?? m.t);
      }
      expect(codes).toEqual(Array(10).fill('ROOM_NOT_FOUND'));
      // 같은 IP의 다른 연결도 막힌다(IP 단위), 맞는 코드여도 조회하지 않는다
      const other = await Client.connect(srv.port);
      expect(await other.request({ t: 'join', gameId: GAME_ID, code: realCode })).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      expect(srv.core.seatsOf(GAME_ID, jh.result.roomId)).toEqual(['A']);
      // 창이 지나면 다시 조회(맞는 코드로 입장)
      lc.advance(60_001);
      expect(await other.request({ t: 'join', gameId: GAME_ID, code: realCode })).toMatchObject({ t: 'joined' });
      // 연결당 실패 20회(제한으로 거절된 것 포함)면 연결을 닫는다
      for (let i = 0; i < 9; i++) await atk.request({ t: 'join', gameId: GAME_ID, code: 'ZZZZZZ' }); // 실패 19회
      const last = await atk.request({ t: 'join', gameId: GAME_ID, code: 'ZZZZZZ' }); // 20회째
      expect(last).toMatchObject({ t: 'error' });
      expect(await atk.closed).toBe(1008);
      await Promise.all([host.close(), other.close()]);
    } finally {
      await srv.close();
    }
  });

  it('S5: IP당 방 생성 10분에 20개(연결을 바꿔도 IP 단위), 실패한 create는 세지 않음, 창이 지나면 다시', async () => {
    const lc = limitClock();
    // 토큰 버킷은 기본값(20/초당 5): 한 연결로 21개를 보내면 버킷에 먼저 걸리므로 연결 두 개로 나눈다
    const { srv } = await server({ limits: { now: lc.now } });
    try {
      const c1 = await Client.connect(srv.port);
      const c2 = await Client.connect(srv.port);
      expect(await c1.request({ t: 'create', gameId: 'nope' })).toMatchObject({ code: 'UNKNOWN_GAME' }); // 세지 않음
      for (let i = 0; i < 15; i++) expect(await c1.request({ t: 'create', gameId: GAME_ID })).toMatchObject({ t: 'joined' });
      for (let i = 0; i < 5; i++) expect(await c2.request({ t: 'create', gameId: GAME_ID })).toMatchObject({ t: 'joined' });
      const over = await c2.request({ t: 'create', gameId: GAME_ID });
      expect(over).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      expect(Number(srv.db.prepare('SELECT COUNT(*) AS n FROM core_rooms').get()?.n)).toBe(20);
      lc.advance(10 * 60 * 1000 + 1);
      expect(await c2.request({ t: 'create', gameId: GAME_ID })).toMatchObject({ t: 'joined' });
      await Promise.all([c1.close(), c2.close()]);
    } finally {
      await srv.close();
    }
  });

  it('S5: 연결당 토큰 버킷 — 넘치면 RATE_LIMITED(reqId 포함, 저장 안 함), ping은 제외, 시간이 지나면 다시', async () => {
    const lc = limitClock();
    const { srv } = await server({ limits: { ...RELAXED_LIMITS, bucketCapacity: 5, refillPerSecond: 2, now: lc.now } });
    try {
      const c = await Client.connect(srv.port);
      const j = await c.request<Extract<ServerMessage, { t: 'joined' }>>({ t: 'create', gameId: GAME_ID }); // 토큰 1
      const roomId = j.result.roomId;
      for (let i = 0; i < 4; i++) {
        const m = await c.request({ t: 'cmd', env: env(roomId, `e${i}`, 0, 'ack', { seq: 1 }) });
        expect(m.t).toBe('cmdResult');
      }
      const limited = await c.request({ t: 'cmd', env: env(roomId, 'over', 0, 'ack', { seq: 1 }) });
      expect(limited).toMatchObject({ t: 'error', code: 'RATE_LIMITED', reqId: expect.any(String) });
      // 형식이 틀린 메시지도 토큰을 쓴다(빈 버킷이면 RATE_LIMITED)
      c.ws.send('{not json');
      expect(await c.waitFor((m) => m.t === 'error' && !('reqId' in m && m.reqId))).toMatchObject({ code: 'RATE_LIMITED' });
      // ping은 제한하지 않는다
      for (let i = 0; i < 10; i++) expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      // 거절된 명령은 저장되지 않았다
      expect(srv.db.prepare("SELECT COUNT(*) AS n FROM core_commands WHERE command_id = 'over'").get()?.n).toBe(0);
      // 0.5초(토큰 1개) 뒤 같은 commandId로 재시도하면 처리된다
      lc.advance(500);
      expect(await c.request({ t: 'cmd', env: env(roomId, 'over', 0, 'ack', { seq: 1 }) })).toMatchObject({ t: 'cmdResult' });
      await c.close();
    } finally {
      await srv.close();
    }
  });

  it('S5: IP당 동시 연결 상한 — 넘는 연결은 error RATE_LIMITED 뒤 닫힘(1013), 하나 닫으면 다시 연결 가능', async () => {
    const { srv } = await server({ limits: { ...RELAXED_LIMITS, maxConnectionsPerIp: 3 } });
    try {
      const cs = [await Client.connect(srv.port), await Client.connect(srv.port), await Client.connect(srv.port)];
      const extra = await Client.connect(srv.port);
      expect(await extra.waitFor((m) => m.t === 'error')).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      expect(await extra.closed).toBe(1013);
      expect(srv.transport.connectionCount()).toBe(3);
      await cs[0].close();
      await sleep(50);
      const again = await Client.connect(srv.port);
      expect(await again.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      await Promise.all([cs[1].close(), cs[2].close(), again.close()]);
    } finally {
      await srv.close();
    }
  });

  it('N1: 다시 붙어도 연결 버킷이 새로 차지 않는다(같은 IP에서 끊긴 연결의 잔량을 이어받음), 다른 IP는 따로', async () => {
    // 재현 verify-server/s5_bypass (2): 연결 → resume → 같은 commandId 재전송 19건 → 닫기를 반복하면
    // 연결마다 가득 찬 버킷(20)으로 시작해 초당 311건이 처리됐다(RATE_LIMITED 0). 운영 기본값, 제한 시계는 멈춰 둔다
    const lc = limitClock();
    const { srv } = await server({ limits: { now: lc.now } });
    try {
      const made = srv.core.create(GAME_ID, {}, null); // 전송 계층 밖에서 방을 만든다(토큰을 쓰지 않음)
      const resumeMsg = { t: 'resume', gameId: GAME_ID, roomId: made.roomId, reconnectKey: made.reconnectKey };
      const dupCmd = { t: 'cmd', env: env(made.roomId, 'dup', made.version, 'ack', { seq: 1 }) };
      let processed = 0;
      let limited = 0;
      for (let round = 0; round < 10; round++) {
        const c = await Client.connect(srv.port);
        const r = await c.request(resumeMsg);
        if (r.t === 'error') limited += 1;
        for (let i = 0; i < 19; i++) {
          const m = await c.request(dupCmd);
          if (m.t === 'cmdResult') processed += 1;
          else if (m.t === 'error' && m.code === 'RATE_LIMITED') limited += 1;
        }
        await c.close();
        await waitConnections(srv, 0);
      }
      // 첫 연결만 20개(resume 1 + 재전송 19), 나머지 9번은 시작 잔량 0 → 전부 RATE_LIMITED(전: 190건 처리, 0건 제한)
      expect(processed).toBe(19);
      expect(limited).toBe(9 * 20);
      // 다른 IP는 영향 없음
      const other = await Client.connect(srv.port, '127.0.0.2');
      expect(await other.request(resumeMsg)).toMatchObject({ t: 'joined' });
      await other.close();
      await waitConnections(srv, 0);
      // 시간이 지나면 잔량도 다시 찬다: 1초 = 토큰 5개
      lc.advance(1000);
      const again = await Client.connect(srv.port);
      expect(await again.request(resumeMsg)).toMatchObject({ t: 'joined' });
      for (let i = 0; i < 4; i++) expect(await again.request(dupCmd)).toMatchObject({ t: 'cmdResult' });
      expect(await again.request(dupCmd)).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      await again.close();
    } finally {
      await srv.close();
    }
  });

  it('N1: IP 공용 버킷 — 같은 IP의 연결 여럿을 합쳐도 용량을 넘지 못하고(ping 제외), 다른 IP는 따로', async () => {
    // 재현 verify-server/s5_bypass (3): 연결 49개가 각자 다시 붙기를 반복 → 초당 342건, 다른 IP의 ping 지연 p50 106ms
    const lc = limitClock();
    const { srv } = await server({ limits: { ...RELAXED_LIMITS, ipBucketCapacity: 6, ipRefillPerSecond: 2, now: lc.now } });
    try {
      const cs = [await Client.connect(srv.port), await Client.connect(srv.port), await Client.connect(srv.port)];
      const unbound = { t: 'cmd', env: env('nope', 'c1', 0, 'ack', {}) }; // NOT_BOUND(토큰은 쓴다)
      for (const c of cs) {
        for (let i = 0; i < 2; i++) expect(await c.request(unbound)).toMatchObject({ t: 'error', code: 'NOT_BOUND' });
      }
      // 연결 버킷은 넉넉하지만 IP 버킷(6)이 비었다: 어느 연결이든, 새 연결이든 RATE_LIMITED
      for (const c of cs) expect(await c.request(unbound)).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      const fresh = await Client.connect(srv.port);
      expect(await fresh.request({ t: 'create', gameId: GAME_ID })).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      expect(await fresh.request({ t: 'ping' })).toMatchObject({ t: 'pong' }); // ping은 세지 않는다
      // 다른 IP는 따로
      const other = await Client.connect(srv.port, '127.0.0.3');
      expect(await other.request(unbound)).toMatchObject({ t: 'error', code: 'NOT_BOUND' });
      // 0.5초 = IP 토큰 1개
      lc.advance(500);
      expect(await cs[1].request(unbound)).toMatchObject({ t: 'error', code: 'NOT_BOUND' });
      expect(await cs[2].request(unbound)).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      await Promise.all([...cs, fresh, other].map((c) => c.close()));
    } finally {
      await srv.close();
    }
  });

  it('S5·S11: 좌석당 명령 상한 TOO_MANY_COMMANDS, 같은 commandId·다른 type COMMAND_ID_REUSED는 error 응답(저장 안 함)', async () => {
    const { srv } = await server({ limits: RELAXED_LIMITS });
    try {
      const { a, b, roomId, version } = await wsActive(srv.port);
      const text = '저녁 먹었어?';
      const s = await a.request({
        t: 'cmd',
        env: env(roomId, 'dup', version, 'send', { text, choices: [], preview: fakePreview(text, FAKE_DICTS['fake-1']) }),
      });
      expect(s.t).toBe('cmdResult');
      expect(await a.request({ t: 'cmd', env: env(roomId, 'dup', 0, 'end', {}) })).toMatchObject({ t: 'error', code: 'COMMAND_ID_REUSED' });
      expect((srv.core.view(GAME_ID, roomId, 'A') as WMView).phase).toBe('active');
      // 좌석 B의 명령 기록을 상한까지 채운다(시험용 직접 삽입)
      const n0 = Number(srv.db.prepare("SELECT COUNT(*) AS n FROM core_commands WHERE room_id = ? AND seat_id = 'B'").get(roomId)?.n);
      const ins = srv.db.prepare("INSERT INTO core_commands (room_id, seat_id, command_id, type, outcome_json, created_at) VALUES (?, 'B', ?, 'ack', '{}', 0)");
      for (let i = n0; i < MAX_COMMANDS_PER_SEAT; i++) ins.run(roomId, `fill${i}`);
      const countB = () => Number(srv.db.prepare("SELECT COUNT(*) AS n FROM core_commands WHERE room_id = ? AND seat_id = 'B'").get(roomId)?.n);
      // 방을 닫지 않는 명령은 TOO_MANY_COMMANDS(저장 안 함)
      expect(await b.request({ t: 'cmd', env: env(roomId, 'b-over', 0, 'ack', { seq: 1 }) })).toMatchObject({ t: 'error', code: 'TOO_MANY_COMMANDS' });
      expect(countB()).toBe(MAX_COMMANDS_PER_SEAT);
      expect((srv.core.view(GAME_ID, roomId, 'A') as WMView).phase).toBe('active');
      // N4(4단계 재검증): 전에는 상한에 닿은 B의 end도 TOO_MANY_COMMANDS였다(안내 "[지금 끝내기]로 마친 뒤 새 판"과 어긋남).
      // 이제 방을 닫는 end는 상한과 무관하게 처리·저장된다(재현 s_misc 'S5 좌석당 저장 명령 상한 경계')
      const endB = await b.request<Extract<ServerMessage, { t: 'cmdResult' }>>({ t: 'cmd', env: env(roomId, 'b-end', 0, 'end', {}) });
      expect(endB.response.outcome.status).toBe('accepted');
      expect((srv.core.view(GAME_ID, roomId, 'A') as WMView).phase).toBe('ended');
      expect(countB()).toBe(MAX_COMMANDS_PER_SEAT + 1);
      // 닫힌 뒤 B의 새 명령은 다시 TOO_MANY_COMMANDS(ROOM_CLOSED 결과도 저장하지 않는다), 같은 commandId 재전송은 처음 결과
      expect(await b.request({ t: 'cmd', env: env(roomId, 'b-end2', 0, 'end', {}) })).toMatchObject({ t: 'error', code: 'TOO_MANY_COMMANDS' });
      const dupB = await b.request<Extract<ServerMessage, { t: 'cmdResult' }>>({ t: 'cmd', env: env(roomId, 'b-end', 0, 'end', {}) });
      expect(dupB.response.duplicate).toBe(true);
      expect(countB()).toBe(MAX_COMMANDS_PER_SEAT + 1);
      // A는 따로 센다(이미 닫힌 방이라 ROOM_CLOSED 결과)
      expect(await a.request({ t: 'cmd', env: env(roomId, 'a-end', 0, 'end', {}) })).toMatchObject({
        t: 'cmdResult',
        response: { outcome: { status: 'rejected', code: 'ROOM_CLOSED' } },
      });
      await Promise.all([a.close(), b.close()]);
    } finally {
      await srv.close();
    }
  });
});

// ===========================================================================
// S1 파일 잔존 원문
// ===========================================================================

describe('S1 파일 DB 잔존 바이트(서버와 같은 openDb)', () => {
  function scan(path: string, needles: string[]): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const f of [path, `${path}-wal`, `${path}-shm`]) {
      if (!existsSync(f)) continue;
      const buf = readFileSync(f);
      const hits = needles.filter((n) => buf.indexOf(Buffer.from(n, 'utf8')) >= 0);
      if (hits.length) out[f.slice(path.length) || '.sqlite'] = hits;
    }
    return out;
  }

  it('send → end 뒤 .sqlite·-wal·-shm에 원문 UTF-8 0건, 24시간 삭제 뒤 집계 JSON도 0건', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wm-s1-'));
    const path = join(dir, 'wm.sqlite');
    try {
      const db = openDb(path);
      expect(Number(db.prepare('PRAGMA secure_delete').get()?.secure_delete)).toBe(1);
      expect(String(db.prepare('PRAGMA journal_mode').get()?.journal_mode)).toBe('wal');
      const h = makeHarness({ db });
      const r = activeRoom(h);
      const texts = ['저녁 먹었어? 진짜 기다려 방금', '사랑해 사랑해 미안해 그래서', '사과할게 정말로 오늘은'];
      send(h, r, 'A', texts[0]);
      send(h, r, 'B', texts[1]);
      send(h, r, 'A', texts[2], { choices: [] });
      cmd(h, r, 'B', 'signal', { lexemeId: '저녁' });
      // 검사가 실제로 작동함: 종료 전에는 파일(WAL 또는 본 DB)에 원문이 있다
      expect(Object.keys(scan(path, [texts[0]])).length).toBeGreaterThan(0);

      expect(cmd(h, r, 'A', 'end', {}).outcome.status).toBe('accepted');
      expect(scan(path, texts)).toEqual({});
      const agg = String(db.prepare('SELECT aggregate_json AS x FROM wm_rooms WHERE room_id = ?').get(r.roomId)?.x);
      expect(agg.length).toBeGreaterThan(50);
      expect(Object.keys(scan(path, [agg])).length).toBeGreaterThan(0); // 집계는 24시간 남는다

      h.clock.advance(RETENTION_MS);
      expect(h.core.tick().purged).toEqual([{ gameId: GAME_ID, roomId: r.roomId }]);
      expect(scan(path, [agg, ...texts])).toEqual({});
      h.core.close();
      db.close();
      // 닫은 뒤에도 없다
      expect(scan(path, [agg, ...texts])).toEqual({});
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  /** 무작위 한글 음절 문장(시드 고정). 조각 검색용으로 어절 앞 3글자를 쓴다 */
  function randomTexts(seed: number, n: number, len: number): string[] {
    const rnd = mulberry32(seed);
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      let t = '';
      for (let k = 0; k < len; k++) {
        t += String.fromCharCode(0xac00 + Math.floor(rnd() * 11172));
        if (k % 6 === 5) t += ' ';
      }
      out.push(t.trim());
    }
    return out;
  }
  const fragments = (texts: string[]) => texts.flatMap((t) => t.split(' ').filter((w) => w.length >= 3).map((w) => w.slice(0, 3)));

  it('N2: 다른 연결이 읽기 트랜잭션을 잡고 있어도 end는 기다리지 않고, 체크포인트는 다음 tick에서 다시 시도해 -wal의 원문을 지운다', () => {
    // 재현 verify-server/s_atomic 5번: 전에는 end 처리 5015ms(busy_timeout만큼 이벤트 루프 정지),
    // 읽기를 끝낸 뒤·다른 방 활동 뒤에도 -wal에 조각 300/300이 남았다(다음 종료·삭제 때까지 재시도 없음)
    const dir = mkdtempSync(join(tmpdir(), 'wm-n2-'));
    const path = join(dir, 'wm.sqlite');
    try {
      const db = openDb(path);
      const h = makeHarness({ db });
      const r = activeRoom(h);
      const texts = randomTexts(99, 20, 90);
      texts.forEach((t, i) => expect(send(h, r, i % 2 ? 'B' : 'A', t, { choices: [] }).outcome.status).toBe('accepted'));
      const frs = fragments(texts);
      expect(Object.keys(scan(path, frs)).length).toBeGreaterThan(0); // 검사가 작동함
      const reader = new DatabaseSync(path);
      reader.exec('BEGIN');
      reader.prepare('SELECT COUNT(*) AS n FROM core_rooms').get();
      const t0 = performance.now();
      expect(cmd(h, r, 'A', 'end', {}).outcome.status).toBe('accepted');
      const ms = performance.now() - t0;
      expect(ms).toBeLessThan(1000); // 전: 5015ms
      expect(Number(db.prepare('PRAGMA busy_timeout').get()?.timeout)).toBe(5000); // 되돌려 놓았다
      // 읽기가 열려 있는 동안은 WAL을 비우지 못한다(미완 표시). tick도 기다리지 않는다
      const t1 = performance.now();
      h.core.tick();
      expect(performance.now() - t1).toBeLessThan(1000);
      reader.exec('COMMIT');
      reader.close();
      // 다음 tick이 다시 시도해 비운다(종료·삭제가 없어도)
      h.core.tick();
      expect(scan(path, frs)).toEqual({});
      expect(existsSync(`${path}-wal`) ? readFileSync(`${path}-wal`).length : 0).toBe(0);
      h.core.close();
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('N3: 수정 전 서버(secure_delete 꺼짐)가 지운 원문이 남은 파일도 새 서버(openDb)로 처음 열 때 정리된다(한 번만)', () => {
    // 재현 verify-server/s1_legacy: 옛 설정으로 종료한 방의 조각 880/1200이 새 서버로 방 3개 종료·24시간 삭제 뒤에도 680/1200 남았다
    const dir = mkdtempSync(join(tmpdir(), 'wm-n3-'));
    const path = join(dir, 'wm.sqlite');
    try {
      const texts = randomTexts(5, 30, 120);
      {
        // 수정 전 서버의 DB 설정: WAL, secure_delete 꺼짐
        const old = new DatabaseSync(path);
        old.exec('PRAGMA journal_mode = WAL');
        old.exec('PRAGMA secure_delete = OFF');
        const h = makeHarness({ db: old });
        const r = activeRoom(h);
        texts.forEach((t, i) => send(h, r, i % 2 ? 'B' : 'A', t, { choices: [] }));
        expect(cmd(h, r, 'A', 'end', {}).outcome.status).toBe('accepted');
        h.core.close();
        old.close();
      }
      const frs = fragments(texts);
      expect(Object.keys(scan(path, frs))).toContain('.sqlite'); // 옛 서버는 빈 공간에 원문을 남겼다(감도 확인)
      const db = openDb(path);
      expect(scan(path, frs)).toEqual({});
      expect(db.prepare(`SELECT value FROM ${SERVER_META_TABLE} WHERE key = ?`).get(SCRUB_KEY)?.value).toBe('1');
      // 정리 뒤에도 방·집계는 그대로 남아 있다(살아 있는 행은 지우지 않음)
      expect(Number(db.prepare("SELECT COUNT(*) AS n FROM wm_rooms WHERE phase = 'ended'").get()?.n)).toBe(1);
      db.close();
      expect(scan(path, frs)).toEqual({});
      // 두 번째로 열 때는 VACUUM 하지 않는다(표시가 있으므로): 빈 페이지가 생겨도 그대로 둔다
      const db2 = openDb(path);
      const h2 = makeHarness({ db: db2 });
      const r2 = activeRoom(h2);
      randomTexts(6, 40, 120).forEach((t, i) => send(h2, r2, i % 2 ? 'B' : 'A', t, { choices: [] }));
      cmd(h2, r2, 'A', 'end', {});
      h2.core.close();
      db2.close();
      const db3 = openDb(path);
      expect(Number(db3.prepare('PRAGMA freelist_count').get()?.freelist_count)).toBeGreaterThan(0);
      db3.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
