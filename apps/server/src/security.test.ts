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
 *
 * 4단계 재검증 뒤 결정(ARCHITECTURE 9.3)
 *  V1  처리 비용 폭주: ping 버킷, JSON.parse 전 프레임·바이트 1초 창(연결·IP), 홍수면 오류 없이 1008 + IP 벌점(새 연결 429),
 *      maxPayload 32KiB(1009). 정상 클라이언트의 최대 버스트는 닿지 않는다(재현 verify-server/v_flood_proc)
 *  V2  옛 DB를 처음 열 때 다른 연결이 읽고 있으면 표시를 남기지 않고, 첫 tick의 체크포인트가 끝난 뒤 표시(재현 v_n3 (b))
 *  N5  CSP connect-src를 요청 Host로(형식이 틀린 Host는 'self'만)
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect as netConnect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { MAX_COMMANDS_PER_SEAT, type CommandEnvelope, type ServerMessage } from '../../../packages/room-core/src/contracts.ts';
import { GAME_ID, RETENTION_MS, type WMView } from '../../../packages/word-mass/src/contracts.ts';
import { FakeClock, fakeAnalyze, fakePreview, mulberry32 } from '../../../packages/word-mass/src/adapter/fakeEngine.testutil.ts';
import { FAKE_DICTS, activeRoom, cmd, fakeGetDict, makeHarness, send } from '../../../packages/word-mass/src/adapter/testHarness.testutil.ts';
import { SCRUB_KEY, SERVER_META_TABLE, openDb, openServerDb, startAppServer, type AppServerOptions, type RunningServer } from './app.ts';
import { CONTENT_SECURITY_POLICY, NOT_BUILT_HTML, contentSecurityPolicy, isCspSafeHost } from './http.ts';
import { DEFAULT_LIMITS, RELAXED_LIMITS, newFrameScanner, scanFrames, type TransportLimits } from './ws.ts';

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

/**
 * 같은 쪽 끝 주소로 WebSocket 연결을 열어 본다: 성공 'open', 거절이면 'refused: <오류>'
 * (벌점 중인 IP는 TCP 연결을 받자마자 끊으므로 socket hang up·ECONNRESET, 업그레이드 단계 거절이면 429)
 */
function tryOpen(port: number, ip?: string): Promise<string> {
  return new Promise((res) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, ip ? { localAddress: ip } : {});
    ws.once('open', () => {
      ws.close();
      res('open');
    });
    ws.once('error', (e) => res(`refused: ${String((e as Error).message)}`));
  });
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

  it('index·SPA 폴백·자산·404·healthz 모두 CSP(N5: 요청 Host로 만든 connect-src)·X-Content-Type-Options·Referrer-Policy', async () => {
    // Host가 없거나 형식이 틀릴 때의 값(9.1 C18 그대로)
    expect(CONTENT_SECURITY_POLICY).toBe(
      "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    const host = `127.0.0.1:${srv.port}`;
    const expected = `default-src 'self'; connect-src 'self' ws://${host} wss://${host}; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`;
    expect(contentSecurityPolicy(host)).toBe(expected);
    const base = `http://${host}`;
    for (const path of ['/', '/room/K7QX2M', '/assets/app-abc.js', '/assets/none.js', '/healthz', '/ws']) {
      const r = await fetch(`${base}${path}`);
      expect(r.headers.get('content-security-policy'), path).toBe(expected);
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
      expect(r.headers.get('content-security-policy')).toBe(contentSecurityPolicy(`127.0.0.1:${s2.port}`));
    } finally {
      await s2.close();
    }
  });
});

// ===========================================================================
// N5 CSP connect-src(요청 Host로)
// ===========================================================================

/** 원시 HTTP 요청(Host 헤더를 마음대로). hostLine이 null이면 Host 없는 HTTP/1.0 요청 */
function rawGet(port: number, hostLine: string | null, path = '/'): Promise<{ status: number; headers: Record<string, string> }> {
  return new Promise((res, rej) => {
    const sock = netConnect(port, '127.0.0.1', () => {
      sock.write(hostLine === null ? `GET ${path} HTTP/1.0\r\n\r\n` : `GET ${path} HTTP/1.1\r\nHost: ${hostLine}\r\nConnection: close\r\n\r\n`);
    });
    let buf = '';
    sock.setEncoding('latin1');
    sock.on('data', (d: string) => {
      buf += d;
    });
    sock.on('error', rej);
    sock.on('close', () => {
      const head = buf.split('\r\n\r\n')[0] ?? '';
      const [statusLine, ...lines] = head.split('\r\n');
      const headers: Record<string, string> = {};
      for (const l of lines) {
        const i = l.indexOf(':');
        if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
      }
      res({ status: Number(statusLine?.split(' ')[1] ?? 0), headers });
    });
  });
}

describe('N5 CSP connect-src(요청 Host로 만든 ws:·wss:)', () => {
  it('형식에 맞는 Host만 넣는다: 이름·IPv4(+포트), 대괄호 IPv6(+포트). 나머지는 connect-src \'self\'만', () => {
    const tail = "img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
    for (const host of ['localhost:8787', '192.168.0.5:8787', 'wm-lan.test', '[::1]:8787', '[fe80::1]', '[::ffff:192.168.0.5]:80', 'A-b.C.example:1']) {
      expect(isCspSafeHost(host), host).toBe(true);
      expect(contentSecurityPolicy(host)).toBe(`default-src 'self'; connect-src 'self' ws://${host} wss://${host}; ${tail}`);
    }
    const bad = [
      undefined,
      '',
      'evil.example; script-src *',
      "a.example 'unsafe-inline'",
      'a.example,b.example',
      'a.example"x',
      "a.example'x",
      'a.example:80 wss://evil.example',
      'a.example:80;',
      '[::1]:8787; script-src *',
      '[::1',
      'a.example:123456',
      'user@a.example',
      '*.example',
      'a.example/x',
      'a.example\tb',
      `${'a'.repeat(300)}.example`,
      ['a.example'],
    ];
    for (const host of bad) {
      expect(isCspSafeHost(host), JSON.stringify(host)).toBe(false);
      expect(contentSecurityPolicy(host), JSON.stringify(host)).toBe(CONTENT_SECURITY_POLICY);
    }
    // 지시어는 언제나 9.1의 8개 그대로(connect-src 값만 다르다)
    const names = (csp: string) => csp.split('; ').map((d) => d.split(' ')[0]);
    expect(names(contentSecurityPolicy('[::1]:8787'))).toEqual(names(CONTENT_SECURITY_POLICY));
    expect(names(CONTENT_SECURITY_POLICY)).toEqual([
      'default-src',
      'connect-src',
      'img-src',
      'style-src',
      'script-src',
      'object-src',
      'base-uri',
      'frame-ancestors',
    ]);
  });

  it('실제 요청: Host에 공백·세미콜론·따옴표·쉼표를 넣어도 CSP가 바뀌지 않고, Host가 없으면 \'self\'만', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wm-n5-dist-'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>앱</title>');
    const { srv } = await server({ staticDir: dir });
    try {
      for (const host of [
        'evil.example; script-src *',
        "evil.example 'unsafe-inline'",
        'a.example, evil.example',
        'a.example"; script-src *',
        "a.example'; script-src *",
        `127.0.0.1:${srv.port} wss://evil.example`,
      ]) {
        for (const path of ['/', '/healthz', '/nope.js']) {
          const r = await rawGet(srv.port, host, path);
          expect(r.status, `${host} ${path}`).toBeGreaterThanOrEqual(200);
          expect(r.headers['content-security-policy'], `${host} ${path}`).toBe(CONTENT_SECURITY_POLICY);
        }
      }
      // Host 없음(HTTP/1.0)
      expect((await rawGet(srv.port, null)).headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
      // 맞는 Host(LAN IP·IPv6)는 그 Host의 ws:·wss:
      for (const host of [`192.168.0.5:${srv.port}`, `[::1]:${srv.port}`, 'wm-lan.test']) {
        const r = await rawGet(srv.port, host);
        expect(r.status).toBe(200);
        expect(r.headers['content-security-policy']).toBe(contentSecurityPolicy(host));
        expect(r.headers['content-security-policy']).toContain(`connect-src 'self' ws://${host} wss://${host};`);
      }
    } finally {
      await srv.close();
      rmSync(dir, { recursive: true, force: true });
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
  it('운영 기본값은 9.1 그대로(+ N1의 IP 공용 버킷, V1의 ping 버킷·프레임 창·벌점·maxPayload·쓰기 버퍼·HTTP 요청 창)', () => {
    // 4단계 재검증 N1로 IP 공용 버킷(용량 60, 초당 20)을, 9.3 V1로 처리 비용 제한을 더했다. 9.1의 나머지 값은 그대로
    expect({ ...DEFAULT_LIMITS }).toEqual({
      maxConnectionsPerIp: 50,
      bucketCapacity: 20,
      refillPerSecond: 5,
      ipBucketCapacity: 60,
      ipRefillPerSecond: 20,
      pingBucketCapacity: 10,
      pingRefillPerSecond: 1,
      maxFramesPerSecond: 2000,
      maxBytesPerSecond: 1024 * 1024,
      maxIpFramesPerSecond: 4000,
      maxIpBytesPerSecond: 2 * 1024 * 1024,
      floodPenaltyMs: 5000,
      maxBufferedBytes: 8 * 1024 * 1024,
      maxIpBufferedBytes: 16 * 1024 * 1024,
      maxHttpRequestsPerSecond: 200,
      maxPayloadBytes: 32 * 1024,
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

  it('S5: 연결당 토큰 버킷 — 넘치면 RATE_LIMITED(reqId 포함, 저장 안 함), ping은 제외(ping 버킷은 V1에서 따로), 시간이 지나면 다시', async () => {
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
      // ping은 토큰 버킷에서 쓰지 않는다(V1의 ping 버킷은 이 시험에서 넉넉한 값)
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
// V1 처리 비용 폭주(9.3)
// ===========================================================================

describe('V1 처리 비용 폭주: ping 버킷·프레임 창·IP 벌점·maxPayload', () => {
  /** 연결이 받은 응답(reqId 있는 것) 수 */
  const replies = (c: Client) => c.msgs.filter((m) => 'reqId' in m && m.reqId).length;

  it('ping 버킷: 용량을 넘으면 RATE_LIMITED(reqId 포함, 연결 유지), 1초에 1개씩 다시 찬다. 운영값에서 정상 ping 주기는 막히지 않는다', async () => {
    const lc = limitClock();
    const { srv } = await server({ limits: { ...RELAXED_LIMITS, pingBucketCapacity: 3, pingRefillPerSecond: 1, now: lc.now } });
    try {
      const c = await Client.connect(srv.port);
      for (let i = 0; i < 3; i++) expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'error', code: 'RATE_LIMITED', reqId: expect.any(String) });
      // ping 버킷은 명령 토큰과 따로다
      expect(await c.request({ t: 'create', gameId: GAME_ID })).toMatchObject({ t: 'joined' });
      lc.advance(1000);
      expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      await c.close();
    } finally {
      await srv.close();
    }
    // 운영 기본값: 클라이언트는 20초마다 ping(PING_EVERY_MS) + 화면·온라인 복귀 때 한 번. 복귀를 몰아 해도(10번 연속) 막히지 않는다
    const lc2 = limitClock();
    const { srv: s2 } = await server({ limits: { now: lc2.now } });
    try {
      const c = await Client.connect(s2.port);
      for (let i = 0; i < 10; i++) expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      for (let k = 0; k < 30; k++) {
        lc2.advance(20_000);
        expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'pong' }); // 주기 ping
        expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'pong' }); // 화면 복귀
        expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'pong' }); // 온라인 복귀
      }
      await c.close();
    } finally {
      await s2.close();
    }
  });

  it('연결당 프레임 창: 넘으면 오류 응답 없이 close 1008, 그 IP는 벌점 동안 새 연결을 받자마자 끊는다. 이미 열린 같은 IP 연결·다른 IP는 그대로', async () => {
    const lc = limitClock();
    const { srv, logs } = await server({ limits: { ...RELAXED_LIMITS, maxFramesPerSecond: 50, floodPenaltyMs: 5000, now: lc.now } });
    try {
      const bystander = await Client.connect(srv.port); // 같은 IP의 다른 사람(먼저 연결)
      const atk = await Client.connect(srv.port);
      for (let i = 0; i < 80; i++) atk.ws.send(JSON.stringify({ t: 'ping', reqId: `f${i}` }));
      expect(await atk.closed).toBe(1008);
      // 창 안의 것만 처리하고(상한을 넘긴 소켓 조각은 해석 전에 버린다, V1-B1), 마지막 오류 응답은 없다
      expect(atk.msgs.length).toBeLessThanOrEqual(50);
      expect(atk.msgs.every((m) => m.t === 'pong')).toBe(true);
      // 벌점: 같은 IP 새 연결은 TCP 단계에서 끊고(업그레이드 전), 다른 IP는 열린다
      expect(await tryOpen(srv.port)).toMatch(/^refused/);
      expect(await tryOpen(srv.port, '127.0.0.9')).toBe('open');
      // 먼저 열려 있던 같은 IP 연결은 끊지 않는다
      expect(await bystander.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      // 벌점이 지나면 다시 연결된다
      lc.advance(5001);
      expect(await tryOpen(srv.port)).toBe('open');
      // 로그에는 코드만(IP·내용 없음)
      expect(logs).toEqual(['[ws] 처리 비용 폭주(프레임 홍수)로 연결을 닫음 code=1008']);
      await bystander.close();
    } finally {
      await srv.close();
    }
  });

  it('창은 1초마다 새로 센다(같은 연결도 다음 창에서는 처리), 바이트 상한도 같은 방식', async () => {
    const lc = limitClock();
    const { srv } = await server({ limits: { ...RELAXED_LIMITS, maxFramesPerSecond: 5, maxBytesPerSecond: 4000, now: lc.now } });
    try {
      const c = await Client.connect(srv.port);
      for (let round = 0; round < 3; round++) {
        for (let i = 0; i < 5; i++) expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
        lc.advance(1000);
      }
      // 바이트: 1000바이트 넘는 ping 4개면 4000을 넘는다
      const pad = 'x'.repeat(1000);
      for (let i = 0; i < 3; i++) expect(await c.request({ t: 'ping', pad })).toMatchObject({ t: 'pong' });
      c.ws.send(JSON.stringify({ t: 'ping', reqId: 'big4', pad }));
      expect(await c.closed).toBe(1008);
    } finally {
      await srv.close();
    }
  });

  it('IP 전체 프레임 창: 같은 IP 연결 여럿의 합이 넘으면 넘게 만든 연결을 닫는다(벌점 0이면 새 연결은 받는다), 다른 IP는 따로', async () => {
    const lc = limitClock();
    const { srv } = await server({ limits: { ...RELAXED_LIMITS, maxIpFramesPerSecond: 30, floodPenaltyMs: 0, now: lc.now } });
    try {
      const cs = [await Client.connect(srv.port), await Client.connect(srv.port), await Client.connect(srv.port)];
      const other = await Client.connect(srv.port, '127.0.0.4');
      for (const c of cs) for (let i = 0; i < 10; i++) expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      for (let i = 0; i < 30; i++) expect(await other.request({ t: 'ping' })).toMatchObject({ t: 'pong' }); // 다른 IP는 자기 창을 따로 쓴다
      cs[1].ws.send(JSON.stringify({ t: 'ping', reqId: 'over' }));
      expect(await cs[1].closed).toBe(1008);
      lc.advance(1000);
      expect(await cs[0].request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      expect(await tryOpen(srv.port)).toBe('open');
      await Promise.all([cs[0].close(), cs[2].close(), other.close()]);
    } finally {
      await srv.close();
    }
  });

  it('운영값: 연결 하나의 작은 ping 2만 개 홍수 → 창 상한(2000) 안에서 닫힘(1008), 같은 IP 새 연결 거절, 다른 IP는 정상', async () => {
    // 재현 verify-server/v_flood_proc (1s-1): 전에는 20만 개/초를 모두 처리하며 다른 IP 피해자 ping p50 444ms, 연결을 닫지 않았다
    const { srv } = await server();
    try {
      const atk = await Client.connect(srv.port, '127.0.0.21');
      const frame = '{"t":"ping","reqId":"p"}';
      for (let i = 0; i < 20_000; i++) atk.ws.send(frame);
      expect(await atk.closed).toBe(1008);
      expect(atk.msgs.length).toBeLessThanOrEqual(DEFAULT_LIMITS.maxFramesPerSecond);
      // ping 버킷(10) 뒤로는 RATE_LIMITED(상한을 넘긴 소켓 조각은 통째로 버리므로 pong은 많아야 10개)
      expect(atk.msgs.filter((m) => m.t === 'pong').length).toBeLessThanOrEqual(DEFAULT_LIMITS.pingBucketCapacity);
      expect(atk.msgs.every((m) => m.t === 'pong' || (m.t === 'error' && m.code === 'RATE_LIMITED'))).toBe(true);
      expect(await tryOpen(srv.port, '127.0.0.21')).toMatch(/^refused/);
      const victim = await Client.connect(srv.port, '127.0.0.22');
      expect(await victim.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      await victim.close();
    } finally {
      await srv.close();
    }
  });

  it('정상 클라이언트 최대 버스트(운영값, 같은 1초 창): 재연결 직후 resume + 몰린 ack 300 + send 재전송, RATE_LIMITED 자동 재시도 2번씩 — 같은 IP 두 사람이 동시에 해도 연결 유지·모든 프레임에 응답', async () => {
    const lc = limitClock(); // 멈춘 제한 시계: 모든 프레임이 한 창에 들어가는 가장 나쁜 경우
    const { srv } = await server({ limits: { now: lc.now } });
    try {
      // 전송 계층 밖에서 B가 300개(방 상한)를 보낸 방을 만든다
      const made = srv.core.create(GAME_ID, {}, null);
      const roomId = made.roomId;
      const joinedB = srv.core.join(GAME_ID, (made.view as WMView).code);
      const seatA = { gameId: GAME_ID, roomId, seatId: 'A' };
      const seatB = { gameId: GAME_ID, roomId, seatId: 'B' };
      let v = joinedB.version;
      v = srv.core.command(seatA, env(roomId, 'ra', v, 'ready', { ready: true })).version;
      v = srv.core.command(seatB, env(roomId, 'rb', v, 'ready', { ready: true })).version;
      const text = '응';
      for (let i = 0; i < 300; i++) {
        const r = srv.core.command(seatB, env(roomId, `m${i}`, v, 'send', { text, choices: [], preview: fakePreview(text, FAKE_DICTS['fake-1']) }));
        expect(r.outcome.status).toBe('accepted');
        v = r.version;
      }
      /** 한 사람의 버스트: 묶음 하나를 한꺼번에 보내고, RATE_LIMITED는 같은 봉투로 두 번까지 다시 보낸다 */
      async function burst(c: Client, key: string, frames: Array<Record<string, unknown>>): Promise<number> {
        let sent = 0;
        let batch = frames.map((f, i) => ({ f, reqId: `${key}${i}` }));
        for (let attempt = 0; attempt < 3 && batch.length > 0; attempt++) {
          const ids = batch.map((b, i) => ({ ...b, reqId: `${b.reqId}r${attempt}x${i}` }));
          for (const b of ids) c.ws.send(JSON.stringify({ ...b.f, reqId: b.reqId }));
          sent += ids.length;
          const got = await Promise.all(ids.map((b) => c.waitFor((m) => 'reqId' in m && m.reqId === b.reqId, 10_000)));
          batch = ids.filter((_, i) => got[i].t === 'error' && (got[i] as { code?: string }).code === 'RATE_LIMITED' && ids[i].f.t === 'cmd');
        }
        return sent;
      }
      const a = await Client.connect(srv.port);
      const b = await Client.connect(srv.port);
      const framesA: Array<Record<string, unknown>> = [
        { t: 'resume', gameId: GAME_ID, roomId, reconnectKey: made.reconnectKey },
        ...Array.from({ length: 300 }, (_, i) => ({ t: 'cmd', env: env(roomId, `ack${i + 1}`, v, 'ack', { seq: i + 1 }) })),
        { t: 'cmd', env: env(roomId, 'a-send', v, 'send', { text, choices: [], preview: fakePreview(text, FAKE_DICTS['fake-1']) }) },
        { t: 'ping' },
      ];
      const framesB: Array<Record<string, unknown>> = [
        { t: 'resume', gameId: GAME_ID, roomId, reconnectKey: joinedB.reconnectKey },
        // 응답을 잃은 send 300개 재전송(같은 commandId → 중복 응답)
        ...Array.from({ length: 300 }, (_, i) => ({
          t: 'cmd',
          env: env(roomId, `m${i}`, v, 'send', { text, choices: [], preview: fakePreview(text, FAKE_DICTS['fake-1']) }),
        })),
        { t: 'ping' },
      ];
      const [na, nb] = await Promise.all([burst(a, 'a', framesA), burst(b, 'b', framesB)]);
      // 각 연결이 한 창에 약 860프레임(연결 상한 2000, IP 상한 4000 아래)
      expect(na).toBeGreaterThan(800);
      expect(nb).toBeGreaterThan(800);
      expect(replies(a)).toBe(na);
      expect(replies(b)).toBe(nb);
      expect(a.closeCode).toBeNull();
      expect(b.closeCode).toBeNull();
      expect(await a.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      await Promise.all([a.close(), b.close()]);
    } finally {
      await srv.close();
    }
  });

  it('maxPayload 32KiB: 이론상 가장 큰 정상 send 프레임(원문 2000자 중 1800자가 이스케이프되는 공백, 뜻 선택 64개)은 처리되고, 32KiB를 넘는 프레임은 1009로 닫힌다', async () => {
    const { srv } = await server({ limits: RELAXED_LIMITS });
    try {
      expect(DEFAULT_LIMITS.maxPayloadBytes).toBe(32 * 1024);
      const c = await Client.connect(srv.port);
      const j = await c.request<Extract<ServerMessage, { t: 'joined' }>>({ t: 'create', gameId: GAME_ID });
      // 정규화 뒤 200자(사과 66번), 원문은 JSON에서 6바이트로 이스케이프되는 세로 탭(U+000B, 공백으로 접힘)으로 2000자까지
      const canonical = Array(66).fill('사과').join(' ');
      const text = canonical + String.fromCharCode(0x0b).repeat(2000 - canonical.length);
      const choices = Array.from({ length: 64 }, (_, i) => ({ start: i * 3, end: i * 3 + 2, surface: '사과', lexemeId: '사과#과일' }));
      const frame = JSON.stringify({
        t: 'cmd',
        reqId: 'AbCdEfGh.zz',
        env: env(j.result.roomId, 'B'.repeat(22), 99_999, 'send', { text, choices, preview: { canonical, moves: [{ lexemeId: '사과#과일', count: 66 }] } }),
      });
      const size = Buffer.byteLength(frame);
      expect(size).toBeGreaterThan(16 * 1024);
      expect(size).toBeLessThan(DEFAULT_LIMITS.maxPayloadBytes);
      c.ws.send(frame);
      expect(await c.waitFor((m) => 'reqId' in m && m.reqId === 'AbCdEfGh.zz')).toMatchObject({ t: 'cmdResult' });
      // 넘는 프레임: ws가 1009로 닫고, 서버는 곧 소켓을 정리한다
      c.ws.send('x'.repeat(DEFAULT_LIMITS.maxPayloadBytes + 1));
      expect(await c.closed).toBe(1009);
      await waitConnections(srv, 0);
    } finally {
      await srv.close();
    }
  });
});

// ===========================================================================
// V1 재수정(9.3 V1의 남은 경로): 프로토콜 프레임·쓰기 버퍼·HTTP 요청 홍수
// ===========================================================================

/** 마스크한 클라이언트 → 서버 WebSocket 프레임(원시 소켓 시험용) */
function wsFrame(fin: boolean, opcode: number, payload: Buffer = Buffer.alloc(0)): Buffer {
  const b0 = (fin ? 0x80 : 0) | opcode;
  const len = payload.length;
  let head: Buffer;
  if (len < 126) head = Buffer.from([b0, 0x80 | len]);
  else if (len < 65536) head = Buffer.from([b0, 0x80 | 126, len >> 8, len & 0xff]);
  else {
    head = Buffer.alloc(10);
    head[0] = b0;
    head[1] = 0x80 | 127;
    head.writeBigUInt64BE(BigInt(len), 2);
  }
  const mask = randomBytes(4);
  const body = Buffer.from(payload);
  for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
  return Buffer.concat([head, mask, body]);
}

interface RawWs {
  sock: Socket;
  /** 소켓이 닫히면 풀린다 */
  closed: Promise<void>;
  isClosed(): boolean;
}

/**
 * 원시 소켓으로 WebSocket 핸드셰이크(101)까지 한다. 그 뒤로는 프레임을 직접 쓴다.
 * read=false면 받은 바이트를 읽지 않는다(pause: 응답을 읽지 않는 상대)
 */
function rawWs(port: number, ip?: string, read = true): Promise<RawWs> {
  return new Promise((res, rej) => {
    const sock = netConnect({ port, host: '127.0.0.1', ...(ip ? { localAddress: ip } : {}) });
    let buf = Buffer.alloc(0);
    let opened = false;
    let isClosed = false;
    const closed = new Promise<void>((r) =>
      sock.once('close', () => {
        isClosed = true;
        if (!opened) rej(new Error('핸드셰이크 전에 닫힘'));
        r();
      }),
    );
    sock.on('error', () => {});
    sock.once('connect', () =>
      sock.write(
        `GET /ws HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      ),
    );
    const onData = (d: Buffer) => {
      if (opened) return;
      buf = Buffer.concat([buf, d]);
      if (buf.indexOf('\r\n\r\n') < 0) return;
      if (!buf.subarray(0, 12).toString('latin1').startsWith('HTTP/1.1 101')) {
        sock.destroy();
        return;
      }
      opened = true;
      if (!read) {
        sock.off('data', onData);
        sock.pause();
      }
      res({ sock, closed, isClosed: () => isClosed });
    };
    sock.on('data', onData);
  });
}

/** 소켓이 닫힐 때까지(최대 ms) 같은 블록을 쓴다. 서버가 닫았으면 true */
async function floodUntilClosed(c: RawWs, block: Buffer, ms = 3000): Promise<boolean> {
  const until = Date.now() + ms;
  while (!c.isClosed() && Date.now() < until) {
    if (!c.sock.write(block)) await Promise.race([new Promise((r) => c.sock.once('drain', r)), c.closed, sleep(20)]);
    else await new Promise((r) => setImmediate(r));
  }
  await Promise.race([c.closed, sleep(500)]);
  return c.isClosed();
}

/** 원시 HTTP(파이프라인 가능): 받은 바이트 전체와 서버가 닫았는지. 연결이 바로 끊기면 refused */
function rawHttp(port: number, request: string, ip?: string, ms = 3000): Promise<{ text: string; closed: boolean; refused: boolean }> {
  return new Promise((res) => {
    const sock = netConnect({ port, host: '127.0.0.1', ...(ip ? { localAddress: ip } : {}) });
    let text = '';
    let gotData = false;
    sock.setEncoding('latin1');
    sock.on('data', (d: string) => {
      gotData = true;
      text += d;
    });
    sock.on('error', () => {});
    sock.once('connect', () => sock.write(request));
    const timer = setTimeout(() => {
      sock.destroy();
      res({ text, closed: false, refused: false });
    }, ms);
    sock.once('close', () => {
      clearTimeout(timer);
      res({ text, closed: true, refused: !gotData });
    });
  });
}

const statusCount = (text: string, code: number) => text.split(`HTTP/1.1 ${code} `).length - 1;

/** 300개 메시지(199자씩)가 오간 방: resume 응답(joined) 하나가 UTF-8로 약 143KB(가짜 엔진). 응답마다 뷰 전체가 실린다 */
function bigRoom(srv: RunningServer): { roomId: string; resumeA: string } {
  const made = srv.core.create(GAME_ID, {}, null);
  const roomId = made.roomId;
  const joinedB = srv.core.join(GAME_ID, (made.view as WMView).code);
  const seatA = { gameId: GAME_ID, roomId, seatId: 'A' };
  const seatB = { gameId: GAME_ID, roomId, seatId: 'B' };
  let v = joinedB.version;
  v = srv.core.command(seatA, env(roomId, 'ra', v, 'ready', { ready: true })).version;
  v = srv.core.command(seatB, env(roomId, 'rb', v, 'ready', { ready: true })).version;
  const text = Array(100).fill('응').join(' ');
  for (let i = 0; i < 300; i++) {
    const r = srv.core.command(i % 2 ? seatA : seatB, env(roomId, `m${i}`, v, 'send', { text, choices: [], preview: fakePreview(text, FAKE_DICTS['fake-1']) }));
    expect(r.outcome.status).toBe('accepted');
    v = r.version;
  }
  const resumeA = JSON.stringify({ t: 'resume', gameId: GAME_ID, roomId, reconnectKey: made.reconnectKey, reqId: 'slow' });
  return { roomId, resumeA };
}

describe('V1 재수정: 프로토콜 프레임(V1-B1)·쓰기 버퍼(V1-B2)·HTTP 요청 홍수(V1-B3)', () => {
  it('프레임 경계 추적(scanFrames): 길이 0·125·16비트·64비트 길이·이어짐·제어 프레임을 어느 자리에서 잘라 넣어도 같은 수, 상한을 넘으면 거기서 멈춘다', () => {
    const frames = [
      wsFrame(true, 0x1, Buffer.from('{"t":"ping","reqId":"a"}')),
      wsFrame(true, 0x9, Buffer.alloc(125, 1)),
      wsFrame(false, 0x1, Buffer.alloc(126, 2)),
      wsFrame(false, 0x0),
      wsFrame(false, 0x0, Buffer.alloc(300, 3)),
      wsFrame(true, 0x0, Buffer.alloc(70_000, 4)),
      wsFrame(true, 0xa),
      wsFrame(true, 0x8, Buffer.from([0x03, 0xe8])),
    ];
    const stream = Buffer.concat(frames);
    for (const step of [1, 2, 3, 5, 7, 13, 14, 64, 1000, 65_536, stream.length]) {
      const sc = newFrameScanner();
      let n = 0;
      for (let i = 0; i < stream.length; i += step) n += scanFrames(sc, stream.subarray(i, i + step));
      expect(n, `step ${step}`).toBe(frames.length);
      expect(sc.skip).toBe(0);
      expect(sc.headLen).toBe(0);
    }
    // 작은 흐름은 모든 자리에서 둘로 잘라 본다
    const small = Buffer.concat([wsFrame(true, 0x9), wsFrame(false, 0x1, Buffer.alloc(200, 5)), wsFrame(true, 0x0, Buffer.alloc(3)), wsFrame(true, 0xa, Buffer.alloc(9))]);
    for (let cut = 0; cut <= small.length; cut++) {
      const sc = newFrameScanner();
      expect(scanFrames(sc, small.subarray(0, cut)) + scanFrames(sc, small.subarray(cut)), `cut ${cut}`).toBe(4);
    }
    const many = Buffer.concat(Array.from({ length: 100 }, () => wsFrame(true, 0x9)));
    expect(scanFrames(newFrameScanner(), many, 10)).toBe(11);
    expect(scanFrames(newFrameScanner(), many)).toBe(100);
  });

  it('제어 ping 프레임: ping 버킷 안에서만 같은 값으로 pong(앱 ping과 같은 버킷), 넘치면 답하지 않고 연결은 유지', async () => {
    const lc = limitClock();
    const { srv } = await server({ limits: { ...RELAXED_LIMITS, pingBucketCapacity: 3, pingRefillPerSecond: 1, now: lc.now } });
    try {
      const c = await Client.connect(srv.port);
      const pongs: string[] = [];
      c.ws.on('pong', (d: Buffer) => pongs.push(d.toString()));
      for (let i = 0; i < 3; i++) c.ws.ping(Buffer.from(`p${i}`));
      expect(await c.request({ t: 'ping' })).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      c.ws.ping(Buffer.from('over'));
      await sleep(100);
      expect(pongs).toEqual(['p0', 'p1', 'p2']);
      lc.advance(1000);
      c.ws.ping(Buffer.from('again'));
      await sleep(100);
      expect(pongs).toEqual(['p0', 'p1', 'p2', 'again']);
      expect(c.closeCode).toBeNull();
      await c.close();
    } finally {
      await srv.close();
    }
  });

  it('운영값: ws.ping() 제어 프레임 3만 개 → 1008(홍수) + 같은 IP 새 연결 거절, pong은 ping 버킷 수까지만, 다른 IP는 정상', async () => {
    // 재현 verify5-server/v5_penalty (5): 전에는 3만 개에 모두 자동 pong을 쓰며 연결도 벌점도 그대로였다
    const { srv, logs } = await server();
    try {
      const c = await Client.connect(srv.port, '127.0.0.41');
      let pongs = 0;
      c.ws.on('pong', () => pongs++);
      for (let i = 0; i < 30_000; i++) c.ws.ping();
      expect(await c.closed).toBe(1008);
      expect(pongs).toBeLessThanOrEqual(DEFAULT_LIMITS.pingBucketCapacity);
      expect(await tryOpen(srv.port, '127.0.0.41')).toMatch(/^refused/);
      expect(await tryOpen(srv.port, '127.0.0.42')).toBe('open');
      expect(logs).toContain('[ws] 처리 비용 폭주(프레임 홍수)로 연결을 닫음 code=1008');
    } finally {
      await srv.close();
    }
  });

  it('운영값(원시 소켓): 길이 0 제어 ping, 요청 없는 pong, FIN 없는 텍스트 뒤 길이 0 이어짐 프레임 홍수 → 모두 서버가 닫고 그 IP에 벌점', async () => {
    // 재현 verify5-server/v5_flood ctlping0_49·ctlpong49·cont0_49: 전에는 앱 계량('message')에 잡히지 않아 서버가 닫은 연결 0
    const { srv } = await server();
    try {
      const cases: Array<[string, Buffer, Buffer | null]> = [
        ['ctlping0', wsFrame(true, 0x9), null],
        ['ctlpong', wsFrame(true, 0xa), null],
        ['cont0', wsFrame(false, 0x0), wsFrame(false, 0x1, Buffer.from('{'))],
      ];
      let ipN = 50;
      for (const [name, unit, first] of cases) {
        const ip = `127.0.0.${ipN++}`;
        const c = await rawWs(srv.port, ip);
        if (first) c.sock.write(first);
        const block = Buffer.concat(Array.from({ length: 4096 }, () => unit));
        expect(await floodUntilClosed(c, block), name).toBe(true);
        expect(await tryOpen(srv.port, ip), name).toMatch(/^refused/);
      }
      await waitConnections(srv, 0);
      const ok = await Client.connect(srv.port, '127.0.0.60');
      expect(await ok.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      await ok.close();
    } finally {
      await srv.close();
    }
  });

  it('제한으로 거절한 연결(IP당 연결 수 상한)이 계속 프레임을 보내도 곧 끊는다(닫는 동안 30초씩 읽지 않음)', async () => {
    const { srv } = await server({ limits: { ...RELAXED_LIMITS, maxConnectionsPerIp: 1 } });
    try {
      const first = await Client.connect(srv.port);
      const extra = await rawWs(srv.port);
      const started = Date.now();
      expect(await floodUntilClosed(extra, Buffer.concat(Array.from({ length: 1024 }, () => wsFrame(true, 0x9))), 3000)).toBe(true);
      expect(Date.now() - started).toBeLessThan(2000);
      expect(await first.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      await first.close();
    } finally {
      await srv.close();
    }
  });

  it('쓰기 버퍼(연결): 응답을 읽지 않는 연결의 쌓인 쓰기 버퍼가 maxBufferedBytes를 넘으면 그 연결만 끊는다(같은 IP의 읽는 연결은 그대로)', async () => {
    // 재현 verify5-server/v5_flood ctlping1_noread: 전에는 연결 1개로 서버 RSS 78→1833MiB, 연결도 닫히지 않았다
    const { srv, logs } = await server({ limits: { ...RELAXED_LIMITS, maxBufferedBytes: 1024 * 1024 } });
    try {
      const { resumeA } = bigRoom(srv);
      const reader = await Client.connect(srv.port);
      expect(await reader.request({ ...JSON.parse(resumeA), reqId: undefined })).toMatchObject({ t: 'joined' });
      const slow = await rawWs(srv.port, undefined, false);
      await waitConnections(srv, 2);
      // resume 응답마다 약 143KB 뷰: 80번이면 약 11MB(커널 버퍼 몇 MB를 넘어 서버 쪽에 쌓인다)
      const frame = wsFrame(true, 0x1, Buffer.from(resumeA));
      for (let i = 0; i < 80; i++) slow.sock.write(frame);
      await waitConnections(srv, 1);
      expect(logs).toContain('[ws] 읽지 않는 연결의 쓰기 버퍼가 상한을 넘어 끊음');
      expect(await reader.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      slow.sock.destroy();
      await reader.close();
    } finally {
      await srv.close();
    }
  });

  it('쓰기 버퍼(IP 합): 연결 하나하나는 상한 아래여도 같은 IP의 쌓인 버퍼 합이 maxIpBufferedBytes를 넘으면 끊는다, 다른 IP는 따로', async () => {
    // 응답(resume joined) 95개 ≈ 13.6MB: 연결 하나에 쌓이는 양은 그보다 작아(커널 버퍼가 일부를 받는다) 혼자서는 IP 상한(14MiB) 아래,
    // 둘이면 합이 넘는다(커널 버퍼가 연결마다 6MB 아래면. 이 기계에서 약 2.3MB)
    const { srv } = await server({ limits: { ...RELAXED_LIMITS, maxBufferedBytes: 64 * 1024 * 1024, maxIpBufferedBytes: 14 * 1024 * 1024 } });
    try {
      const { resumeA } = bigRoom(srv);
      const frame = wsFrame(true, 0x1, Buffer.from(resumeA));
      const burst = Buffer.concat(Array.from({ length: 95 }, () => frame));
      const reader = await Client.connect(srv.port, '127.0.0.31');
      expect(await reader.request({ ...JSON.parse(resumeA), reqId: undefined })).toMatchObject({ t: 'joined' });
      const s1 = await rawWs(srv.port, '127.0.0.31', false);
      s1.sock.write(burst);
      const other = await rawWs(srv.port, '127.0.0.32', false);
      other.sock.write(burst);
      await sleep(500);
      expect(await reader.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      // 혼자서는 IP 상한 아래: 아무것도 끊지 않는다
      expect(srv.transport.connectionCount()).toBe(3);
      const s2 = await rawWs(srv.port, '127.0.0.31', false);
      s2.sock.write(burst);
      // 같은 IP(.31)의 합이 넘는다: 쌓인 연결 하나를 끊으면 합이 상한 아래로 내려가므로 하나만 끊긴다
      await waitConnections(srv, 3);
      await sleep(300);
      expect(srv.transport.connectionCount()).toBe(3);
      expect(await reader.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      for (const r of [s1, s2, other]) r.sock.destroy();
      await reader.close();
    } finally {
      await srv.close();
    }
  });

  it('생존 확인: 연결마다 무작위 값을 실은 ping에 같은 값으로 답한 연결만 산다(요청 없는 pong만 보내며 읽지 않는 연결은 다음 확인에서 끊김)', async () => {
    const { srv } = await server({ limits: RELAXED_LIMITS });
    try {
      const good = await Client.connect(srv.port);
      const sly = await rawWs(srv.port, undefined, false);
      await waitConnections(srv, 2);
      for (let round = 0; round < 3; round++) {
        srv.transport.heartbeat();
        // 읽지 않는 쪽은 요청 없는 pong(아무 값)만 보낸다
        sly.sock.write(Buffer.concat([wsFrame(true, 0xa), wsFrame(true, 0xa, Buffer.from('12345678'))]));
        await sleep(100);
      }
      await waitConnections(srv, 1);
      expect(await good.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      expect(good.closeCode).toBeNull();
      sly.sock.destroy();
      await good.close();
    } finally {
      await srv.close();
    }
  });

  it('HTTP 요청 창: IP당 초당 상한을 넘으면 429(Connection: close·Retry-After·보안 헤더) + 벌점(같은 IP 새 TCP·WebSocket 연결 거절), 열린 WebSocket·다른 IP는 그대로', async () => {
    // 재현 verify5-server/v5_flood http_healthz8: 전에는 요청 76만 개를 모두 처리하며 다른 IP 피해자 ping p50 1.9초
    const lc = limitClock();
    const { srv, logs } = await server({ limits: { ...RELAXED_LIMITS, maxHttpRequestsPerSecond: 5, floodPenaltyMs: 5000, now: lc.now } });
    try {
      const ws = await Client.connect(srv.port, '127.0.0.81'); // 먼저 열린 같은 IP의 WebSocket
      const get = `GET /healthz HTTP/1.1\r\nHost: 127.0.0.1:${srv.port}\r\nConnection: close\r\n\r\n`;
      for (let i = 0; i < 5; i++) expect(statusCount((await rawHttp(srv.port, get, '127.0.0.81')).text, 200)).toBe(1);
      const over = await rawHttp(srv.port, get, '127.0.0.81');
      expect(over.text.startsWith('HTTP/1.1 429 ')).toBe(true);
      const head = over.text.split('\r\n\r\n')[0].toLowerCase();
      expect(head).toContain('connection: close');
      expect(head).toContain('retry-after: 5');
      expect(head).toContain('content-security-policy: ');
      expect(head).toContain('x-content-type-options: nosniff');
      // 벌점: 같은 IP의 새 TCP 연결은 요청을 읽기 전에 끊고, WebSocket도 열리지 않는다
      expect((await rawHttp(srv.port, get, '127.0.0.81')).refused).toBe(true);
      expect(await tryOpen(srv.port, '127.0.0.81')).toMatch(/^refused/);
      // 다른 IP와 먼저 열린 같은 IP의 WebSocket은 그대로
      expect(statusCount((await rawHttp(srv.port, get, '127.0.0.82')).text, 200)).toBe(1);
      expect(await ws.request({ t: 'ping' })).toMatchObject({ t: 'pong' });
      expect(logs.filter((l) => l.startsWith('[http]'))).toEqual(['[http] 요청 홍수로 429 응답 후 연결을 닫음']);
      // 벌점이 지나면 다시. 파이프라인으로 몰아 보내면 상한까지만 처리하고 그 연결을 닫는다
      lc.advance(5001);
      const pipelined = `GET /healthz HTTP/1.1\r\nHost: 127.0.0.1:${srv.port}\r\n\r\n`.repeat(50);
      const piped = await rawHttp(srv.port, pipelined, '127.0.0.81');
      expect(piped.closed).toBe(true);
      expect(statusCount(piped.text, 200)).toBeGreaterThanOrEqual(1);
      expect(statusCount(piped.text, 200)).toBeLessThanOrEqual(5);
      expect(statusCount(piped.text, 429)).toBeLessThanOrEqual(1);
      expect((await rawHttp(srv.port, get, '127.0.0.81')).refused).toBe(true);
      lc.advance(5001);
      expect(statusCount((await rawHttp(srv.port, get, '127.0.0.81')).text, 200)).toBe(1);
      await ws.close();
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

  it('V2: 옛 DB를 처음 열 때 다른 연결이 읽기 트랜잭션을 잡고 있으면 -wal에 옛 원문을 옮겨 적지 않고 표시도 남기지 않으며, 첫 tick의 체크포인트가 끝나면 정리·표시', async () => {
    // 재현 verify-server/v_n3 (b): 전에는 openDb가 5초 기다린 뒤 체크포인트에 실패했는데도 표시 '1'을 남겼고,
    // .sqlite 880/1200·-wal 180/1200 조각이 tick 뒤에도 남았다(-wal 조각은 VACUUM 전 CREATE TABLE srv_meta가 옛 빈 페이지를 재사용한 것)
    const dir = mkdtempSync(join(tmpdir(), 'wm-v2-'));
    const path = join(dir, 'wm.sqlite');
    let reader: ChildProcess | null = null;
    try {
      const texts = randomTexts(12, 60, 120);
      {
        // 수정 전 서버의 DB 설정: WAL, secure_delete 꺼짐. 원문 60개 뒤 종료, 정상 종료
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
      expect(Object.keys(scan(path, frs))).toContain('.sqlite'); // 감도 확인
      // 다른 프로세스(백업 도구·sqlite3 CLI 흉내)가 읽기 트랜잭션을 잡고 있다. 표준입력이 닫히면 COMMIT 하고 끝난다
      const holdScript = [
        "const { DatabaseSync } = require('node:sqlite');",
        'const db = new DatabaseSync(process.argv[1]);',
        "db.exec('BEGIN');",
        "db.prepare('SELECT COUNT(*) AS n FROM core_rooms').get();",
        "process.stdout.write('HOLD\\n');",
        "process.stdin.on('end', () => { db.exec('COMMIT'); db.close(); process.exit(0); });",
        'process.stdin.resume();',
      ].join('\n');
      const child = spawn(process.execPath, ['--no-warnings', '-e', holdScript, path], { stdio: ['pipe', 'pipe', 'ignore'] });
      reader = child;
      const readerExited = new Promise<void>((res) => child.once('exit', () => res()));
      await new Promise<void>((res, rej) => {
        const timer = setTimeout(() => rej(new Error('읽기 프로세스가 준비되지 않음')), 10_000);
        child.stdout.on('data', (d) => {
          if (String(d).includes('HOLD')) {
            clearTimeout(timer);
            res();
          }
        });
      });
      const t0 = performance.now();
      const { srv } = await server({ dbPath: path, tickMs: 0, limits: RELAXED_LIMITS });
      try {
        expect(performance.now() - t0).toBeLessThan(2000); // 기동 체크포인트는 기다리지 않는다(전: 5047ms)
        const marker = () =>
          srv.db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?").get(SERVER_META_TABLE)
            ? (srv.db.prepare(`SELECT value FROM ${SERVER_META_TABLE} WHERE key = ?`).get(SCRUB_KEY)?.value ?? null)
            : null;
        expect(marker()).toBeNull(); // 정리가 끝나지 않았으므로 표시 없음
        const during = scan(path, frs);
        expect(during['-wal']).toBeUndefined(); // VACUUM을 표시 테이블보다 먼저: 옛 빈 페이지가 -wal로 옮겨지지 않는다
        expect(Object.keys(during)).toEqual(['.sqlite']); // 본 파일은 읽는 쪽 스냅숏이 끝날 때까지 어쩔 수 없다
        // 읽는 동안의 tick: 다시 시도하되 기다리지 않는다
        const t1 = performance.now();
        srv.tickNow();
        expect(performance.now() - t1).toBeLessThan(1000);
        expect(marker()).toBeNull();
        child.stdin.end();
        await readerExited;
        // 첫 tick(방 종료·삭제 없음)에서 체크포인트가 끝나 본 파일이 정리되고, 그때 표시를 남긴다
        srv.tickNow();
        expect(scan(path, frs)).toEqual({});
        expect(marker()).toBe('1');
        // 정리 뒤에도 옛 방(집계)은 그대로
        expect(Number(srv.db.prepare("SELECT COUNT(*) AS n FROM wm_rooms WHERE phase = 'ended'").get()?.n)).toBe(1);
      } finally {
        await srv.close();
      }
      expect(scan(path, frs)).toEqual({});
      // 다음 기동: 표시가 있으므로 VACUUM 없이 열리고, 체크포인트도 바로 끝난다
      const again = openServerDb(path);
      expect(again).toMatchObject({ checkpointPending: false, scrubPending: false });
      again.db.close();
    } finally {
      if (reader && reader.exitCode === null && reader.signalCode === null) reader.kill('SIGKILL');
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('V2: 표시가 있는 DB(비정상 종료가 남긴 -wal)도 기동 체크포인트가 읽기 때문에 끝나지 못하면 첫 tick부터 다시 시도한다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wm-v2b-'));
    const path = join(dir, 'wm.sqlite');
    try {
      openDb(path).close(); // 표시를 남긴 새 서버 DB
      const first = openServerDb(path);
      expect(first).toMatchObject({ checkpointPending: false, scrubPending: false });
      const h = makeHarness({ db: first.db });
      const r = activeRoom(h);
      const texts = randomTexts(31, 10, 90);
      texts.forEach((t, i) => send(h, r, i % 2 ? 'B' : 'A', t, { choices: [] }));
      const frs = fragments(texts);
      // 끝내지 않고 연결을 둔 채로(비정상 종료 흉내) 다른 읽기 + 새 서버 기동
      expect(Object.keys(scan(path, frs))).toContain('-wal');
      const reader = new DatabaseSync(path);
      reader.exec('BEGIN');
      reader.prepare('SELECT COUNT(*) AS n FROM core_rooms').get();
      const second = openServerDb(path);
      expect(second).toMatchObject({ checkpointPending: true, scrubPending: false });
      reader.exec('COMMIT');
      reader.close();
      h.core.close();
      first.db.close();
      // room-core에 미완 표시를 넘기면 첫 tick(종료·삭제 없음)에서 체크포인트가 끝난다
      const { createRoomCore } = await import('../../../packages/room-core/src/roomCore.ts');
      let done = 0;
      const core = createRoomCore({ db: second.db, clock: new FakeClock(), checkpointPending: second.checkpointPending, onCheckpointed: () => (done += 1) });
      expect(existsSync(`${path}-wal`) ? readFileSync(`${path}-wal`).length : 0).toBeGreaterThan(0);
      core.tick();
      expect(done).toBe(1);
      expect(readFileSync(`${path}-wal`).length).toBe(0);
      core.tick(); // 끝난 뒤에는 다시 하지 않는다
      expect(done).toBe(1);
      core.close();
      second.db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
