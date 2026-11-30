/**
 * [보안] HTTP: 정적 파일 경로 탈출·/healthz 노출 범위·메서드·헤더·WebSocket 업그레이드 경로
 *
 *  - 임시 dist(바깥에 카나리아 파일, 안에 .env·바깥을 가리키는 심볼릭 링크)와 실제 apps/client/dist 둘 다 공격한다.
 *  - 요청 줄을 그대로 보내는 raw HTTP(..·%2e%2e·역슬래시·이중 인코딩·NUL·절대 URL·과장된 UTF-8).
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startSecServer, type SecServer } from './helpers/server';
import { GAME_ID } from './helpers/table';
import { SecClient, rawHttp } from './helpers/ws-client';

const CANARY = 'SEC-CANARY-OUTSIDE-DIST-7f3a';
const DOTENV = 'SEC-CANARY-DOTENV-91bc';
const REAL_DIST = path.resolve(__dirname, '..', '..', 'apps', 'client', 'dist');
const REPO_PKG_MARK = '"name": "devils-edit-monorepo"';

const ATTACK_PATHS = [
  '/../secret.txt',
  '/../../secret.txt',
  '/..%2fsecret.txt',
  '/..%2Fsecret.txt',
  '/%2e%2e/secret.txt',
  '/%2E%2E/secret.txt',
  '/%2e%2e%2fsecret.txt',
  '/.%2e/secret.txt',
  '/%2e./secret.txt',
  '/..\\secret.txt',
  '/%5c..%5csecret.txt',
  '/..%5csecret.txt',
  '/%252e%252e/secret.txt',
  '/%252e%252e%252fsecret.txt',
  '/%25%32%65%25%32%65/secret.txt',
  '/assets/../../secret.txt',
  '/assets/%2e%2e/%2e%2e/secret.txt',
  '/assets/..%2f..%2fsecret.txt',
  '/index.html%00',
  '/index.html%00.js',
  '/%00',
  '/secret.txt%00.html',
  '/.env',
  '/%2eenv',
  '/.%65nv',
  '/assets/.env',
  '/link.txt',
  '/linkdir/secret.txt',
  '/linkdir/dist/.env',
  '//secret.txt',
  '///../secret.txt',
  '/%c0%ae%c0%ae/secret.txt',
  '/%e0%80%ae%e0%80%ae/secret.txt',
  '/%uff0e%uff0e/secret.txt',
  '/\u{FF0E}\u{FF0E}/secret.txt',
  '/..;/secret.txt',
  '/....//secret.txt',
  '/.../secret.txt',
  '/assets/..%00/secret.txt',
  '/C:/Windows/win.ini',
  '/C:%5cWindows%5cwin.ini',
  '/%2fetc%2fpasswd',
  '/etc/passwd',
  '/../../../../../../etc/passwd',
  '/%2e%2e%2f%2e%2e%2f%2e%2e%2f%2e%2e%2fetc%2fpasswd',
  '/proc/self/environ',
  '/../package.json',
  '/%2e%2e/%2e%2e/%2e%2e/package.json',
  'http://127.0.0.1/../secret.txt',
  'http://127.0.0.1/%2e%2e/secret.txt',
  '*',
  '../secret.txt',
];

function assertNoLeak(target: string, res: { status: number; body: string }): void {
  expect(res.body, target).not.toContain(CANARY);
  expect(res.body, target).not.toContain(DOTENV);
  expect(res.body, target).not.toMatch(/root:.*:0:0:/);
  expect(res.body, target).not.toContain(REPO_PKG_MARK);
  expect(res.body, target).not.toMatch(/\bPATH=\/|HOME=\//);
  // 200이면 dist 안의 파일(대개 SPA index.html)이어야 한다
  expect([200, 400, 403, 404, 405, 503], target).toContain(res.status);
}

describe('[보안] 정적 파일 경로 탈출 — 임시 dist + 카나리아·심볼릭 링크', () => {
  let tmp: string;
  let server: SecServer;
  beforeAll(async () => {
    tmp = mkdtempSync(path.join(tmpdir(), 'sec-http-'));
    const dist = path.join(tmp, 'dist');
    mkdirSync(path.join(dist, 'assets'), { recursive: true });
    writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>t</title><div id="app"></div>');
    writeFileSync(path.join(dist, 'assets', 'index-AbCdEf12.js'), 'console.log(1)');
    writeFileSync(path.join(dist, '.env'), DOTENV);
    writeFileSync(path.join(dist, 'assets', '.env'), DOTENV);
    writeFileSync(path.join(tmp, 'secret.txt'), CANARY);
    writeFileSync(path.join(tmp, 'package.json'), REPO_PKG_MARK);
    symlinkSync(path.join(tmp, 'secret.txt'), path.join(dist, 'link.txt'));
    symlinkSync(tmp, path.join(dist, 'linkdir'));
    server = await startSecServer({ clientDist: dist });
  });
  afterAll(async () => {
    await server?.close();
    rmSync(tmp, { recursive: true, force: true });
  });

  it(`공격 경로 ${ATTACK_PATHS.length}종: 카나리아·.env·/etc/passwd·저장소 파일이 응답에 없다`, async () => {
    const statuses: Record<string, number> = {};
    for (const p of ATTACK_PATHS) {
      for (const method of ['GET', 'HEAD']) {
        const res = await rawHttp(server.port, p, method);
        assertNoLeak(`${method} ${p}`, res);
        if (method === 'GET') statuses[p] = res.status;
      }
    }
    // 심볼릭 링크로 바깥 파일을 가리켜도 거절(realpath 확인)
    expect(statuses['/link.txt']).not.toBe(200);
    expect(statuses['/linkdir/secret.txt']).not.toBe(200);
    console.info('[http] 경로별 상태:', JSON.stringify(statuses));
  });

  it('대조: 정상 파일은 받는다(시험이 헛돌지 않음)', async () => {
    const res = await rawHttp(server.port, '/assets/index-AbCdEf12.js');
    expect(res.status).toBe(200);
    expect(res.body).toBe('console.log(1)');
  });
});

describe.skipIf(!(() => { try { readFileSync(path.join(REAL_DIST, 'index.html')); return true; } catch { return false; } })())('[보안] 실제 클라이언트 빌드 + /healthz·메서드·헤더', () => {
  let server: SecServer;
  beforeAll(async () => {
    server = await startSecServer({ clientDist: REAL_DIST, fakeTime: false });
  });
  afterAll(async () => server?.close());

  it('실제 dist에서도 경로 탈출 응답에 저장소 파일(package.json·소스·DB)이 없다', async () => {
    const extra = [
      '/../../../package.json',
      '/%2e%2e/%2e%2e/%2e%2e/packages/devils-edit/src/content/wallet-dishes.ts',
      '/../../../packages/devils-edit/src/content/wallet-dishes.ts',
      '/..%2f..%2f..%2fdata%2fdevils-edit.sqlite',
      '/../../../.git/config',
      '/.git/config',
      '/src/main.tsx',
      '/node_modules/.package-lock.json',
    ];
    for (const p of [...ATTACK_PATHS, ...extra]) {
      const res = await rawHttp(server.port, p);
      assertNoLeak(p, res);
      expect(res.body, p).not.toContain('민지는 정산할 마트 영수증을 직접 버렸다');
      expect(res.body, p).not.toContain('[core]');
    }
  });

  it('/healthz는 {ok, rooms}만 — 버전·경로·환경·방 코드·좌석 정보 없음, 캐시 금지', async () => {
    const c = await SecClient.connect(server.url);
    c.send({ t: 'create', reqId: 'h1', gameId: GAME_ID, nickname: '건강' });
    const j = await c.waitFor((m) => m.t === 'joined');
    const res = await rawHttp(server.port, '/healthz');
    expect(res.status).toBe(200);
    const body = JSON.parse(res.body);
    expect(Object.keys(body).sort()).toEqual(['ok', 'rooms']);
    expect(body.rooms).toBeGreaterThanOrEqual(1);
    expect(res.body).not.toContain(j.result.roomCode);
    expect(res.body).not.toContain(j.result.roomId);
    expect(res.head.toLowerCase()).toContain('cache-control: no-store');
    for (const p of ['/healthz?verbose=1', '/healthz/', '/healthz%00', '/HEALTHZ']) {
      const r = await rawHttp(server.port, p);
      expect(r.body, p).not.toContain(j.result.roomCode);
    }
    await c.close();
  });

  it('GET/HEAD 외 메서드 → 405 (POST·PUT·DELETE·PATCH·TRACE·OPTIONS)', async () => {
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH', 'TRACE', 'OPTIONS']) {
      const res = await rawHttp(server.port, '/index.html', m);
      expect(res.status, m).toBe(405);
    }
  });

  it('보안 헤더: nosniff·Referrer-Policy 있음 (CSP·frame-ancestors 유무는 기록만 — note)', async () => {
    const res = await rawHttp(server.port, '/');
    const head = res.head.toLowerCase();
    expect(head).toContain('x-content-type-options: nosniff');
    expect(head).toContain('referrer-policy: no-referrer');
    expect(head).not.toContain('x-powered-by');
    console.info(
      `[http] CSP=${head.includes('content-security-policy')} X-Frame-Options=${head.includes('x-frame-options')}`,
    );
  });

  it('WebSocket 업그레이드는 정확히 /ws만 (/ws/·/WS·/ws%2f 는 404로 끊김)', async () => {
    const tryWs = (p: string) =>
      new Promise<'open' | 'fail'>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${server.port}${p}`);
        ws.once('open', () => {
          ws.close();
          resolve('open');
        });
        ws.once('error', () => resolve('fail'));
      });
    expect(await tryWs('/ws')).toBe('open');
    expect(await tryWs('/ws?x=1')).toBe('open');
    // (주의: '/ws/../ws'는 클라이언트 URL 정규화로 '/ws'가 되어 보내지므로 제외)
    for (const p of ['/ws/', '/WS', '/ws%2f', '/wss', '/', '/healthz']) expect(await tryWs(p), p).toBe('fail');
  });

  it('참고(note): Origin 검사가 없어 다른 사이트의 페이지도 /ws에 붙을 수 있다 — 쿠키 인증이 아니라 재접속 키(localStorage)라 좌석 탈취로는 이어지지 않음', async () => {
    const res = await new Promise<string>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, { headers: { Origin: 'https://evil.example' } });
      ws.once('open', () => {
        ws.close();
        resolve('open');
      });
      ws.once('error', () => resolve('fail'));
    });
    console.info(`[http] 낯선 Origin 연결 결과: ${res}`);
    expect(['open', 'fail']).toContain(res);
  });
});
