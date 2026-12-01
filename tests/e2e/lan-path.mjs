#!/usr/bin/env node
/**
 * 《악마의 편집》 LAN 경로 E2E — 루프백이 아닌 주소로 접속해 방 만들기→입장→시작→한 판 완주 (Playwright Chromium)
 *
 *   cd /home/user/3 && node tests/e2e/lan-path.mjs        (약 4~5분: 1판 실시간 12턴 × 15초)
 *   옵션: --port=19150 (19150~19159만)  --ip=<비루프백 IPv4>  --no-build(apps/client/dist 재사용)  --dist=<클라이언트 빌드 경로>
 *
 * 왜 필요한가
 *   다른 브라우저 E2E(full-round·layouts)는 모두 http://127.0.0.1 로 접속한다. 루프백은 서버의 IP별 한도(연결 64·방 만들기 분당 10)가
 *   면제되고, 브라우저도 127.0.0.1을 '보안 컨텍스트'로 취급해 crypto.randomUUID 등이 열린다. 휴대폰·태블릿은 http://<LAN IP> 로 접속하므로
 *   IP 한도·Origin 검사·Host 헤더가 실제로 적용되고 보안 컨텍스트가 아니다. 이 스크립트는 그 경로를 이 컨테이너의 비루프백 주소로 재현한다.
 *
 * 한계 (반드시 함께 기록)
 *   - 주소는 이 컨테이너의 내부 IPv4(예: 192.0.2.x)다. 사용자의 Wi-Fi가 아니며, 사용자 망의 기기에서는 이 주소에 접근할 수 없다.
 *   - 브라우저와 서버가 같은 컴퓨터라 무선 구간·공유기·방화벽·단말 격리는 재현하지 않는다.
 *   - 모바일은 Chromium 기기 에뮬레이션이다(Pixel 7, iPad gen 7). 실기기·WebKit·실제 IME가 아니다.
 *
 * 흐름
 *   서버(HOST=0.0.0.0) 시작 → 시작 안내의 '휴대폰·태블릿에서 열 주소'가 시험 주소인지 → /healthz·/·자산·/ws(Origin) 확인
 *   → 3명(데스크톱 마우스·Pixel 7 터치·iPad 터치)이 http://<IP>:<포트> 로 방 만들기→방 코드 입장→라운드 1→시작
 *   → 공방(턴1 질문·턴2 선서 답·턴3 15자 자유 줄·턴4 터치 자유 줄, 공방 중 새로고침 복귀, 나머지 자동) → 발췌 봉인 → 배심 투표 → 공개 → 종료
 *   → 같은 IP 한도 확인(연결 64개 초과 → 429, 방 만들기 버킷 10 초과 → rate-limited) · 루프백은 면제(대조) → 서버 로그 경고 없음
 * 결과: artifacts/e2e-lan/report.json, 스크린샷 artifacts/e2e-lan/<단계>-<기기>.png (실패 검사가 있으면 종료 코드 1)
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { networkInterfaces, tmpdir } from 'node:os';
import path from 'node:path';
import {
  REPO_ROOT,
  createRecorder,
  environmentInfo,
  expectedScore,
  fmtScore,
  loadPlaywright,
  makePlayer,
  roundOf,
  shoot,
  sleep,
  stageOf,
  startServer,
  waitStage,
  waitUntil,
  writeJson,
} from './lib.mjs';

const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const { chromium, devices } = loadPlaywright();

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = 'true'] = a.replace(/^--/, '').split('=');
    return [k, v];
  }),
);
const PORT = Number(args.port ?? 19150);
if (!(PORT >= 19150 && PORT <= 19159)) {
  console.error(`--port는 19150~19159만 써요 (받은 값: ${args.port})`);
  process.exit(2);
}
const OUT = path.join(REPO_ROOT, 'artifacts', 'e2e-lan');

/** 이 컨테이너(컴퓨터)의 비루프백 IPv4. 169.254.x.x 제외 */
function pickLanIp() {
  if (args.ip && args.ip !== 'true') return { ip: args.ip, iface: '(--ip)' };
  for (const [iface, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      const v4 = a.family === 'IPv4' || a.family === 4;
      if (v4 && !a.internal && !a.address.startsWith('169.254.')) return { ip: a.address, iface };
    }
  }
  return null;
}

/** Chromium 실행 환경: 시험 주소를 프록시 예외에 추가 (프록시 변수가 없으면 그대로) */
function browserEnv(ip) {
  const env = { ...process.env };
  for (const k of ['no_proxy', 'NO_PROXY']) env[k] = env[k] ? `${env[k]},${ip}` : ip;
  return env;
}

const strip = (d) => {
  const { defaultBrowserType, ...rest } = d;
  return rest;
};

const SPECS = {
  desktop: {
    name: 'desktop',
    label: '데스크톱 1280×800 (마우스)',
    emulation: 'Chromium 데스크톱',
    input: 'mouse',
    nick: '하린',
    routeWs: false,
    contextOptions: { viewport: { width: 1280, height: 800 } },
  },
  pixel: {
    name: 'pixel7',
    label: "Pixel 7 세로 (devices['Pixel 7'])",
    emulation: 'Android Chrome 에뮬레이션 (Chromium, isMobile·hasTouch) — 실기기 아님',
    input: 'touch',
    nick: '태오',
    routeWs: false,
    contextOptions: strip(devices['Pixel 7']),
  },
  ipad: {
    name: 'ipad',
    label: "iPad (gen 7) 세로 (devices['iPad (gen 7)'])",
    emulation: 'iPad 뷰포트·UA 에뮬레이션 — Chromium 엔진, iPad Safari(WebKit) 아님',
    input: 'touch',
    nick: '나래',
    routeWs: false,
    contextOptions: strip(devices['iPad (gen 7)']),
  },
};

const rec = createRecorder();
const { log, check } = rec;
const shots = [];
const notes = [];
const observations = [];

let server = null;
let browser = null;
let players = [];
let desk;
let pixel;
let ipad;
let lan = null;
let builtDist = null;
let buildDir = null;

/* ───────────── 조작 도우미 (마우스 / 터치) ───────────── */

const seatOf = (p) => p.view?.you?.seatId;
const findBySeat = (seat) => players.find((p) => seatOf(p) === seat);
const debateOf = (p) => p.view?.round?.debate;
const textOf = (p, sel) => p.page.locator(sel).first().textContent({ timeout: 3000 }).then((t) => (t ?? '').trim()).catch(() => null);
const countOf = (p, sel) => p.page.locator(sel).count();

async function act(p, selector, { nth = 0, hasText } = {}) {
  const loc = (hasText ? p.page.locator(selector, { hasText }) : p.page.locator(selector)).nth(nth);
  if (p.input === 'touch') await loc.tap();
  else await loc.click();
}

async function typeInto(p, selector, text) {
  await act(p, selector);
  await p.page.keyboard.type(text);
}

async function shotAll(stage, list = players) {
  await Promise.all(list.map((p) => shoot(p, stage, OUT, rec, shots)));
}

async function waitTurnOpen(p, t) {
  const d0 = debateOf(p);
  const opensIn = d0 && d0.kind === 'role' ? d0.startedAt + t * d0.turnMs - Date.now() : 0;
  await waitUntil(
    () => {
      const d = debateOf(p);
      return d && d.kind === 'role' && d.turnIndex === t && Date.now() >= d.startedAt + t * d.turnMs;
    },
    { timeout: Math.max(0, opensIn) + 20_000, label: `${p.name}: 턴 ${t + 1} 열림` },
  );
}

async function waitLines(p, n, timeout = 20_000) {
  await waitUntil(() => (debateOf(p)?.lines?.length ?? 0) >= n, { timeout, label: `${p.name}: 원문 ${n}줄` });
  return debateOf(p).lines;
}

async function submitTurn(p) {
  await p.page.waitForSelector('.submit-row button:not([disabled])', { timeout: 12_000 });
  const before = p.sent.filter((s) => s.type === 'submitTurn').length;
  await act(p, '.submit-row button');
  await waitUntil(() => p.sent.filter((s) => s.type === 'submitTurn').length > before, { timeout: 4000, label: `${p.name} submitTurn 전송` });
}

/* ───────────── 원시 HTTP·WebSocket (Node) ───────────── */

/** WebSocket 업그레이드 결과: {opened, status} */
function wsProbe(url, { origin } = {}) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, origin ? { origin } : {});
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => {
      ws.terminate();
      finish({ opened: false, status: 'timeout' });
    }, 5000);
    ws.on('open', () => {
      finish({ opened: true, status: 101, ws });
    });
    ws.on('unexpected-response', (_req, res) => {
      finish({ opened: false, status: res.statusCode });
      ws.terminate();
    });
    ws.on('error', (e) => finish({ opened: false, status: `error ${e.message}` }));
  });
}

/** 한 연결로 create를 연달아 보내 응답을 모은다 (각 응답을 기다린 뒤 다음 요청) */
async function createBurst(url, origin, n) {
  const r = await wsProbe(url, { origin });
  if (!r.opened) return { error: r.status, results: [] };
  const ws = r.ws;
  const results = [];
  for (let i = 0; i < n; i++) {
    const reqId = `lan-${i}`;
    const reply = await new Promise((resolve) => {
      const onMsg = (d) => {
        let m;
        try {
          m = JSON.parse(String(d));
        } catch {
          return;
        }
        if (m.reqId !== reqId) return;
        ws.off('message', onMsg);
        resolve(m);
      };
      ws.on('message', onMsg);
      ws.send(JSON.stringify({ t: 'create', reqId, gameId: 'devils-edit', nickname: `한도${i}` }));
      setTimeout(() => resolve({ t: 'timeout' }), 4000);
    });
    results.push(reply.t === 'joined' ? 'joined' : `${reply.t}:${reply.code ?? ''}`);
    if (reply.t !== 'joined') break;
  }
  ws.close();
  await sleep(500); // 서버가 연결 종료를 반영(IP별 연결 수 감소)할 시간
  return { results };
}

/** 동시 연결을 하나씩 늘려 처음 거절되는 지점과 상태 코드를 찾는다 */
async function connectionCeiling(url, origin, max) {
  const open = [];
  let rejected = null;
  for (let i = 0; i < max; i++) {
    const r = await wsProbe(url, { origin });
    if (!r.opened) {
      rejected = { index: i + 1, status: r.status };
      break;
    }
    open.push(r.ws);
  }
  const accepted = open.length;
  for (const ws of open) ws.terminate();
  await sleep(500);
  return { accepted, rejected };
}

/* ───────────── 단계 ───────────── */

async function buildIsolated() {
  if (args.dist && args.dist !== 'true') {
    builtDist = path.resolve(args.dist);
    log(`클라이언트 빌드 재사용: ${builtDist}`);
    return null;
  }
  if (args['no-build'] === 'true') {
    builtDist = null;
    log('클라이언트 빌드 생략: apps/client/dist 그대로 사용');
    return null;
  }
  // 다른 작업자의 apps/client/dist와 겹치지 않게 임시 디렉터리에 빌드한다 (현재 작업 트리 소스 기준)
  buildDir = mkdtempSync(path.join(tmpdir(), 'de-lan-dist-'));
  builtDist = path.join(buildDir, 'dist');
  log(`클라이언트 빌드 → ${builtDist}`);
  const out = execSync(`npx vite build --outDir ${JSON.stringify(builtDist)} --emptyOutDir`, {
    cwd: path.join(REPO_ROOT, 'apps', 'client'),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const tail = out.trim().split('\n').slice(-4).join(' | ');
  log(`빌드 완료: ${tail}`);
  return tail;
}

async function serverChecks() {
  const base = server.base;
  // 시작 안내(배너)가 다른 기기용 주소로 바로 이 주소를 보여 주는지
  await waitUntil(() => server.logLines.some((l) => l.includes('휴대폰·태블릿에서 열 주소:')), { timeout: 5000, label: '시작 안내 출력' });
  const deviceLine = server.logLines.find((l) => l.includes('휴대폰·태블릿에서 열 주소:'));
  const localLine = server.logLines.find((l) => l.includes('이 컴퓨터에서만:'));
  check('LN1', `시작 안내 맨 위 '휴대폰·태블릿에서 열 주소'가 시험 주소 ${base} · localhost는 '이 컴퓨터에서만'`, deviceLine?.trim().endsWith(base) && localLine?.includes(`http://localhost:${PORT}`), { deviceLine, localLine });

  const hLan = await fetch(`${base}/healthz`).then(async (r) => ({ status: r.status, body: await r.json() }));
  const hLoop = await fetch(`http://127.0.0.1:${PORT}/healthz`).then(async (r) => ({ status: r.status, body: await r.json() }));
  check('LN2', `/healthz: LAN 주소로는 {ok:true}만(서버가 요청을 비루프백으로 봄), 127.0.0.1로는 방 수 포함`, hLan.status === 200 && hLan.body.ok === true && !('rooms' in hLan.body) && 'rooms' in hLoop.body, { lan: hLan, loopback: hLoop });

  const page = await fetch(`${base}/`);
  const html = await page.text();
  const csp = page.headers.get('content-security-policy') ?? '';
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  const assetStatus = [];
  for (const a of assets) {
    const r = await fetch(`${base}${a}`);
    assetStatus.push({ path: a, status: r.status, type: r.headers.get('content-type') });
    await r.arrayBuffer();
  }
  check('LN3', `/ → index.html(200) + 자산 ${assets.length}개 200, CSP connect-src에 ws: 허용`, page.status === 200 && html.includes('id="app"') && assets.length >= 2 && assetStatus.every((a) => a.status === 200) && /connect-src 'self' ws: wss:/.test(csp), { status: page.status, assets: assetStatus, csp });

  const wsUrl = `ws://${lan.ip}:${PORT}/ws`;
  const same = await wsProbe(wsUrl, { origin: base });
  same.ws?.close();
  const evil = await wsProbe(wsUrl, { origin: 'http://evil.example' });
  const localhostOrigin = await wsProbe(wsUrl, { origin: `http://localhost:${PORT}` });
  check('LN4', `/ws Origin 검사: 같은 출처(${base}) → 101, 다른 출처 → 403`, same.status === 101 && evil.status === 403 && localhostOrigin.status === 403, {
    sameOrigin: same.status,
    evilOrigin: evil.status,
    localhostOriginToLanHost: localhostOrigin.status,
  });
}

async function lobbyPhase() {
  for (const p of players) {
    p.hosts = new Set();
    p.wsUrls = [];
    p.page.on('request', (r) => {
      try {
        p.hosts.add(new URL(r.url()).host);
      } catch {
        /* data: 등 */
      }
    });
    p.page.on('websocket', (ws) => p.wsUrls.push(ws.url()));
  }
  await Promise.all(players.map((p) => p.page.goto(server.base, { waitUntil: 'networkidle' })));
  await Promise.all(players.map((p) => p.page.waitForSelector('#nick')));
  for (const p of players) {
    const ctx = await p.page.evaluate(() => ({ origin: location.origin, secure: window.isSecureContext, randomUUID: typeof crypto?.randomUUID }));
    p.secureInfo = ctx;
    check('LB1', `페이지 출처 ${ctx.origin} · 보안 컨텍스트 아님(isSecureContext=${ctx.secure}, crypto.randomUUID ${ctx.randomUUID}) — 실기기 LAN 접속과 같은 조건`, ctx.origin === server.base && ctx.secure === false && ctx.randomUUID === 'undefined', ctx, p.name);
  }
  await shotAll('01-home');

  // 방장(데스크톱, 마우스): 닉네임 → 방 만들기
  await typeInto(desk, '#nick', desk.nick);
  await act(desk, 'button', { hasText: '방 만들기' });
  await waitUntil(() => stageOf(desk) === 'lobby', { label: '방장 로비 진입' });
  const code = desk.view.roomCode;
  check('LL1', `LAN 주소에서 방 만들기 → 로비, 방 코드 ${code}`, /^[A-Z0-9]{4}$/.test(code) && (await textOf(desk, '.room-code')) === code, { code }, desk.name);

  // 나머지(터치): 닉네임·방 코드 → 입장
  for (const p of [pixel, ipad]) {
    await typeInto(p, '#nick', p.nick);
    await typeInto(p, '#code', code.toLowerCase());
    await act(p, 'form.home-form button[type="submit"]');
    await waitUntil(() => stageOf(p) === 'lobby', { label: `${p.name} 로비 진입` });
    check('LL2', `방 코드로 입장 (LAN 주소, 터치)`, p.view.roomCode === code, { code: p.view.roomCode }, p.name);
  }
  await waitUntil(() => players.every((p) => p.view.players.length === 3), { label: '참가자 3명' });

  // 라운드 3 → 1 (이 시험은 한 판만 완주)
  for (let i = 0; i < 2; i++) {
    const want = 2 - i;
    await act(desk, 'button[aria-label="라운드 하나 줄이기"]');
    await waitUntil(() => players.every((p) => p.view.settings.rounds === want), { label: `라운드 ${want}` });
  }
  check('LL3', '참가자 3명 · 라운드 수 1', players.every((p) => p.view.players.length === 3 && p.view.settings.rounds === 1), desk.view.players.map((x) => x.nickname));
  await shotAll('02-lobby');
  await act(desk, 'button', { hasText: '게임 시작' });
  await waitStage(players, 'briefing', { roundIndex: 0 });
  log('브리핑 시작');
}

async function playRound() {
  const r = roundOf(desk);
  const A = findBySeat(r.roles.A);
  const B = findBySeat(r.roles.B);
  const J = r.jurors.map(findBySeat);
  check('LR1', `역할 배정: A=${A?.name} · B=${B?.name} · 배심원=${J.map((x) => x?.name).join(',')} · 튜토리얼 ${r.briefing?.tutorial}`, A && B && J.length === 1 && J[0], null);
  await shotAll('03-briefing');

  for (const p of [A, B]) await act(p, '.ready-panel button.btn-large');
  await waitStage(players, 'debate', { roundIndex: 0, timeout: 15_000 });
  log('공방 시작');
  const F = findBySeat(r.roles[r.firstSpeaker]);
  const S = F === A ? B : A;
  const d0 = debateOf(F);
  check('LR2', `공방 15초/턴 × 12턴 (기준 빌드 그대로), 첫 발언 ${F.name}`, d0.turnMs === 15_000 && !d0.accessible && d0.schedule.length === 12, { turnMs: d0.turnMs, schedule: d0.schedule.join('') });

  // 턴 1 (F): 강제 선서 질문 — 카드 첫 번째
  await waitTurnOpen(F, 0);
  await act(F, 'label[for^="line1-q-"]');
  await submitTurn(F);
  // 턴 2 (S): 밀린 선서 답
  await waitTurnOpen(S, 1);
  await submitTurn(S);
  let lines = await waitLines(S, 2);
  check('LR3', '턴 1 선서 질문 · 턴 2 선서 답 (수동 확정)', lines[0].kind === 'question' && lines[1].kind === 'answer' && !lines[0].auto && !lines[1].auto, lines.map((l) => `${l.seq}${l.speaker}:${l.kind}`));

  // 턴 3 (F): 15자 자유 줄 (브리프 E4 예문)
  await waitTurnOpen(F, 2);
  const c3 = debateOf(F).composer;
  if (!c3.mustAnswerFirst && !c3.mustAskQuestion) {
    await act(F, 'label[for="line1-mode-free"]');
    const t15 = '설거지만 했어. 지갑은 아냐';
    await typeInto(F, '#line1-text', t15);
    const counter = await textOf(F, '#line1-count');
    await submitTurn(F);
    lines = await waitLines(F, 3);
    check('LR4', `15자 자유 줄 입력(${F.input}) → 글자 수 ${counter} → 그대로 커밋`, counter === '15/15' && lines[2].kind === 'free' && lines[2].text === t15 && !lines[2].auto, { counter, line: lines[2] }, F.name);
  } else {
    notes.push(`턴 3에 ${F.name}의 자유 줄을 쓸 수 없는 상태(mustAnswerFirst=${c3.mustAnswerFirst}, mustAskQuestion=${c3.mustAskQuestion}) — LR4 생략`);
  }

  // 턴 4 (S): 아직 질문하지 않은 배역 → 첫 줄 강제 선서 질문 (카드 첫 번째)
  await waitTurnOpen(S, 3);
  const c4 = debateOf(S).composer;
  if (c4.mustAskQuestion) await act(S, 'label[for^="line1-q-"]');
  await submitTurn(S);
  lines = await waitLines(S, 4);
  check('LR5', `턴 4 ${S.name}(${S.input}) ${c4.mustAskQuestion ? '강제 선서 질문' : '기본 선택'} 제출 → 커밋`, lines[3].turn === 3 && !lines[3].auto && lines[3].speaker !== r.firstSpeaker && (!c4.mustAskQuestion || lines[3].kind === 'question'), lines.map((l) => `${l.seq}${l.speaker}${l.auto ? '*' : ''}:${l.kind}`), S.name);
  await sleep(300);
  await shotAll('04-debate');

  // 공방 중 새로고침 → 같은 좌석·단계로 복귀 (LAN 출처의 localStorage)
  const R = pixel;
  const seatBefore = seatOf(R);
  const joinsBefore = R.frames.filter((f) => f.t === 'joined').length;
  const t0 = Date.now();
  await R.page.reload({ waitUntil: 'domcontentloaded' });
  await waitUntil(() => R.frames.filter((f) => f.t === 'joined').length > joinsBefore, { timeout: 15_000, label: '새로고침 후 resume' });
  const resumeMs = Date.now() - t0;
  await R.page.waitForSelector(R === A || R === B ? '.composer' : '#screen-title', { timeout: 5000 });
  check('LR6', `공방 중 새로고침(${R.name}) → 같은 좌석(${seatBefore})·같은 판 공방으로 복귀 (${resumeMs}ms)`, seatOf(R) === seatBefore && stageOf(R) === 'debate' && roundOf(R)?.index === 0, { seatAfter: seatOf(R), stage: stageOf(R), wsUrl: R.wsUrls.slice(-1)[0] }, R.name);

  // 턴 6 (S): 자유 줄 — 새로고침 뒤에도 입력·제출이 되는지 (S가 Pixel이면 터치)
  await waitTurnOpen(S, 5);
  const c6 = debateOf(S).composer;
  if (!c6.mustAnswerFirst && !c6.mustAskQuestion) {
    await act(S, 'label[for="line1-mode-free"]');
    const t = '내가 안 했다니까';
    await typeInto(S, '#line1-text', t);
    const counter = await textOf(S, '#line1-count');
    await submitTurn(S);
    // 턴 5(상대)의 자동 답이 먼저 오므로 줄 수가 아니라 '턴 6(인덱스 5) 줄'이 생길 때까지 기다린다
    await waitUntil(() => debateOf(S)?.lines?.some((l) => l.turn === 5), { timeout: 25_000, label: `${S.name}: 턴 6 줄 커밋` });
    const mine = debateOf(S).lines.filter((l) => l.turn === 5);
    check('LR5b', `턴 6 자유 줄 입력(${S.input}) '${t}' (${counter}) → 커밋`, mine.length === 1 && mine[0].kind === 'free' && mine[0].text === t && !mine[0].auto, { mine, counter }, S.name);
  } else {
    notes.push(`턴 6에 ${S.name}은 mustAnswerFirst=${c6.mustAnswerFirst}, mustAskQuestion=${c6.mustAskQuestion} — 자유 줄 시험 생략(시간 초과 자동)`);
  }

  // 관찰: 주소(출처)가 바뀌면 저장된 자리 정보가 따라오지 않는다 (같은 기기, 다른 주소 = http://127.0.0.1:<포트>)
  {
    const other = await R.ctx.newPage();
    const otherWs = [];
    other.on('websocket', (ws) => otherWs.push(ws.url()));
    await other.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });
    const otherOrigin = await other.evaluate(() => ({ origin: location.origin, saved: localStorage.getItem('de:session') !== null }));
    const resumePanel = await other.locator('#resume').count();
    const lanSaved = await R.page.evaluate(() => localStorage.getItem('de:session') !== null);
    await other.close();
    observations.push({
      id: 'OL1',
      device: R.name,
      title: "같은 기기라도 접속 주소(출처)가 바뀌면 '이어서 하기' 정보(localStorage)가 따라오지 않는다 — 서버 컴퓨터의 IP가 게임 중 바뀌면 시작된 방에 다시 앉을 수 없음",
      lanOrigin: { origin: server.base, saved: lanSaved },
      otherOrigin: { ...otherOrigin, resumePanel, websockets: otherWs },
    });
    log(`관찰 OL1: LAN 출처 저장 ${lanSaved} · 다른 출처(${otherOrigin.origin}) 저장 ${otherOrigin.saved}, 이어서 하기 패널 ${resumePanel}`);
  }

  // 나머지 턴은 시간 초과 자동 확정
  await waitStage(players, 'cut', { roundIndex: 0, timeout: 200_000 });
  const all = A.view.round.cut.lines;
  log(`발췌 시작: ${all.length}줄 (자동 ${all.filter((l) => l.auto).length}줄)`);
  check('LR7', `공방 12턴 종료 → 발췌 (${all.length}줄)`, new Set(all.map((l) => l.turn)).size === 12, all.map((l) => `${l.seq}${l.speaker}${l.auto ? '*' : ''}:${l.kind}`).join(' '));
  await shotAll('05-cut');

  const vs = A.view.round.cut.validStarts;
  for (const [p, start] of [
    [A, vs[0]],
    [B, vs[vs.length - 1]],
  ]) {
    await act(p, `#cut-opt-${start}`);
    await act(p, 'section[aria-labelledby="preview-h"] button.btn-primary');
    await p.page.waitForSelector('dialog[open]', { timeout: 3000 });
    await act(p, 'dialog[open] .dialog-actions .btn-primary');
    await waitUntil(() => p.receipts.some((x) => x.type === 'sealCut' && x.status === 'accepted'), { timeout: 8000, label: `${p.name} 봉인 수락` });
  }
  await waitStage(players, 'jury', { roundIndex: 0, timeout: 15_000 });
  check('LR8', `두 배역 봉인 (A ${vs[0]}번부터, B ${vs[vs.length - 1]}번부터) → 배심`, true, { validStarts: vs });
  await shotAll('06-jury');

  const Jp = J[0];
  for (const sel of ['label[for="issueA-false"]', 'label[for="issueB-true"]', 'label[for="apology-both"]']) await act(Jp, sel);
  await act(Jp, 'section.ballot button.btn-primary');
  await Jp.page.waitForSelector('dialog[open]', { timeout: 3000 });
  await act(Jp, 'dialog[open] .dialog-actions .btn-primary');
  await waitStage(players, 'reveal', { roundIndex: 0, timeout: 15_000 });
  const rv = desk.view.round.reveal;
  const exp = expectedScore(rv.ballots, rv.truth);
  const scoreA = await textOf(desk, '.score-role.score-A .score-num');
  const scoreB = await textOf(desk, '.score-role.score-B .score-num');
  check('LR9', `배심 투표 → 원문 공개, 순위 반영, 점수 = 배심표 계산값 (A ${fmtScore(exp?.roles.A)} · B ${fmtScore(exp?.roles.B)})`, rv.status === 'ranked' && Math.abs(rv.score.roles.A - exp.roles.A) < 1e-9 && Math.abs(rv.score.roles.B - exp.roles.B) < 1e-9 && scoreA === fmtScore(exp.roles.A) && scoreB === fmtScore(exp.roles.B), { status: rv.status, score: rv.score, expected: exp, scoreA, scoreB });
  await shotAll('07-reveal');

  await act(desk, 'button', { hasText: '최종 결과 보기' });
  await waitStage(players, 'ended', { timeout: 10_000 });
  const rows = await desk.page.locator('.standings li').count();
  check('LR10', `종료 화면 순위표 ${rows}명`, rows === 3, { rows });
  await shotAll('08-ended');
}

async function browserPathChecks() {
  for (const p of players) {
    const hosts = [...p.hosts];
    const wsUrls = [...new Set(p.wsUrls)];
    // (OL1 관찰용 127.0.0.1 페이지는 별도 페이지라 여기 기록에 들어오지 않는다)
    const ok = hosts.length > 0 && hosts.every((h) => h === `${lan.ip}:${PORT}`) && wsUrls.length > 0 && wsUrls.every((u) => u === `ws://${lan.ip}:${PORT}/ws`);
    check('LB2', `페이지의 모든 HTTP 요청·WebSocket이 ${lan.ip}:${PORT} (localhost·127.0.0.1 미사용), 소켓 ${p.sockets}개`, ok, { hosts, wsUrls }, p.name);
    const cmds = p.sent;
    const accepted = cmds.filter((s) => p.receipts.find((r) => r.commandId === s.commandId)?.status === 'accepted').length;
    const fallbackIds = cmds.filter((s) => /^c-/.test(s.commandId)).length;
    check('LB3', `비보안 컨텍스트에서 commandId 대체 생성(c-…) ${fallbackIds}/${cmds.length}개, 수락 ${accepted}개, 거절 0`, cmds.length === 0 || (fallbackIds === cmds.length && p.receipts.every((r) => r.status !== 'rejected')), { sent: cmds.map((s) => `${s.type}:${s.commandId.slice(0, 6)}`), receipts: p.receipts.map((r) => `${r.type}:${r.status}`) }, p.name);
    check('LB4', `콘솔 오류 ${p.console.filter((c) => c.type === 'error').length}개 · 페이지 오류 ${p.pageErrors.length}개`, p.console.filter((c) => c.type === 'error').length === 0 && p.pageErrors.length === 0, { console: p.console.slice(0, 5), pageErrors: p.pageErrors.slice(0, 5) }, p.name);
  }
  const overflowBad = shots.filter((s) => s.horizontalOverflow && !s.horizontalOverflow.ok);
  check('LB5', `가로 스크롤 없음 (스크린샷 ${shots.length}장)`, shots.length > 0 && overflowBad.length === 0, overflowBad.map((s) => `${s.stage}-${s.device}`));
}

async function limitChecks() {
  const lanWs = `ws://${lan.ip}:${PORT}/ws`;
  const loopWs = `ws://127.0.0.1:${PORT}/ws`;
  const lanOrigin = server.base;
  const loopOrigin = `http://127.0.0.1:${PORT}`;

  // 같은 IP에서 3명 접속·방 만들기 1회는 한도 안이었다 (위에서 완주). 여기서 한도가 실제로 걸리는지 확인한다.
  const lanCreate = await createBurst(lanWs, lanOrigin, 14);
  const lanOk = lanCreate.results.filter((x) => x === 'joined').length;
  const lanLimited = lanCreate.results.find((x) => x !== 'joined');
  const loopCreate = await createBurst(loopWs, loopOrigin, 12);
  const loopOk = loopCreate.results.filter((x) => x === 'joined').length;
  check('LI1', `방 만들기 한도: LAN IP는 ${lanOk}개 뒤 '${lanLimited}' (버킷 10) · 루프백은 12개 모두 성공(면제)`, lanOk >= 9 && lanOk <= 11 && lanLimited === 'join-error:rate-limited' && loopOk === 12, { lan: lanCreate, loopback: loopCreate });

  // 브라우저 연결을 모두 닫은 뒤 동시 연결 상한
  const lanConn = await connectionCeiling(lanWs, lanOrigin, 70);
  const loopConn = await connectionCeiling(loopWs, loopOrigin, 70);
  check('LI2', `동시 연결 한도: LAN IP는 ${lanConn.accepted}개 뒤 ${lanConn.rejected?.index}번째가 ${lanConn.rejected?.status} · 루프백은 70개 모두 열림(면제)`, lanConn.accepted === 64 && lanConn.rejected?.status === 429 && loopConn.accepted === 70 && loopConn.rejected === null, { lan: lanConn, loopback: loopConn });
}

function serverLogChecks() {
  const errLines = server.logLines.filter((l) => l.startsWith('ERR '));
  const allowed = (l) => /ExperimentalWarning: SQLite is an experimental feature/.test(l) || /--trace-warnings/.test(l);
  const unexpectedErr = errLines.filter((l) => !allowed(l));
  const suspicious = server.logLines.filter((l) => /예외|오류|Error|warn/i.test(l) && !allowed(l) && !l.includes('평문'));
  check('LS1', `서버 로그 경고·오류 없음 (stderr ${errLines.length}줄 중 SQLite ExperimentalWarning 외 ${unexpectedErr.length}줄)`, unexpectedErr.length === 0 && suspicious.length === 0, { unexpectedErr, suspicious });
}

/* ───────────── 실행 ───────────── */

async function main() {
  const started = Date.now();
  let buildTail = null;
  let fatal = null;
  let env = null;
  let banner = null;
  try {
    rmSync(OUT, { recursive: true, force: true }); // 이전 실행의 스크린샷(실패 화면 포함)이 섞이지 않게
    lan = pickLanIp();
    if (!lan) throw new Error('비루프백 IPv4를 찾지 못했어요 (--ip=로 지정)');
    log(`시험 주소: ${lan.ip} (${lan.iface}) — 이 컨테이너 내부 주소이며 사용자 Wi-Fi가 아님`);
    buildTail = await buildIsolated();
    server = await startServer({ port: PORT, rec, label: 'LAN 서버', host: '0.0.0.0', publicHost: lan.ip, clientDist: builtDist ?? undefined });
    await sleep(300);
    banner = server.logLines.filter((l) => !l.startsWith('ERR ')).slice(0, 40);
    await serverChecks();
    // 이 컨테이너에는 https_proxy(에이전트 프록시)가 설정돼 있고, Chromium은 ws:// 연결에도 HTTPS 프록시를 쓴다.
    // 프록시가 컨테이너 내부 주소로의 WebSocket을 403으로 막으므로 시험 주소만 프록시 예외(no_proxy)에 넣는다.
    // (화면은 직접 열리는데 WebSocket만 프록시로 가 '연결 안 됨'이 되는 현상 — 1차 실행에서 관측, docs/real-device-run-log.md)
    browser = await chromium.launch({ env: browserEnv(lan.ip) });
    env = environmentInfo(browser);
    log(`Chromium ${env.chromium} · Playwright ${env.playwright} · Node ${env.node}`);
    desk = await makePlayer(browser, SPECS.desktop);
    pixel = await makePlayer(browser, SPECS.pixel);
    ipad = await makePlayer(browser, SPECS.ipad);
    players = [desk, pixel, ipad];
    await lobbyPhase();
    await playRound();
    await browserPathChecks();
    await browser.close();
    browser = null;
    await sleep(1500);
    await limitChecks();
    serverLogChecks();
  } catch (e) {
    fatal = String(e?.stack ?? e);
    check('FATAL', '시나리오 중단', false, fatal.split('\n').slice(0, 4).join(' | '));
    try {
      if (browser) await shotAll('99-failure');
    } catch {
      /* 무시 */
    }
  } finally {
    const failed = rec.checks.filter((c) => !c.ok);
    let indexHtml = null;
    try {
      indexHtml = readFileSync(path.join(builtDist ?? path.join(REPO_ROOT, 'apps', 'client', 'dist'), 'index.html'), 'utf8').match(/assets\/[^"]+/g);
    } catch {
      /* 무시 */
    }
    const report = {
      generatedAt: new Date().toISOString(),
      command: `cd /home/user/3 && node tests/e2e/lan-path.mjs${process.argv.slice(2).length ? ' ' + process.argv.slice(2).join(' ') : ''}`,
      purpose: '루프백이 아닌 주소(http://<컨테이너 비루프백 IPv4>:<포트>)로 접속해, 실기기와 같은 경로(IP별 한도·Origin 검사·Host 헤더·비보안 컨텍스트)에서 방 만들기→입장→시작→완주가 되는지',
      limitations: [
        '시험 주소는 이 클라우드 컨테이너의 내부 IPv4다. 사용자의 Wi-Fi가 아니며 사용자 망의 기기에서 접근할 수 없다 — 실기기 접속은 미검증.',
        '브라우저와 서버가 같은 컨테이너에 있어 무선 구간·공유기·방화벽·게스트망/단말 격리는 재현하지 않는다.',
        '모바일은 Chromium 기기 에뮬레이션(Pixel 7, iPad gen 7)이다. 실기기·WebKit·실제 한글 IME가 아니다.',
      ],
      lan,
      browserProxyNote: `Chromium은 ws://에도 HTTPS 프록시를 쓴다. 이 컨테이너의 https_proxy(${process.env.https_proxy ?? process.env.HTTPS_PROXY ?? '없음'})가 ${lan?.ip ?? '?'}로의 WebSocket을 403으로 막아, 브라우저만 no_proxy에 ${lan?.ip ?? '?'}를 더해 실행했다(앱 변경 없음).`,
      environment: env,
      build: { tail: buildTail, clientDist: builtDist ?? 'apps/client/dist', assets: indexHtml },
      server: server ? { base: server.base, how: `HOST=0.0.0.0 PORT=${PORT} DB_PATH=<임시 디렉터리> CLIENT_DIST=${builtDist ?? '(기본)'} npx tsx apps/server/src/main.ts`, banner } : null,
      devices: Object.values(SPECS).map((s) => ({ name: s.name, label: s.label, emulation: s.emulation, input: s.input, viewport: s.contextOptions.viewport, isMobile: !!s.contextOptions.isMobile, hasTouch: !!s.contextOptions.hasTouch, secureContext: players.find((p) => p.name === s.name)?.secureInfo ?? null })),
      durationMs: Date.now() - started,
      summary: {
        checks: rec.checks.length,
        passed: rec.checks.length - failed.length,
        failed: failed.length,
        failedIds: failed.map((c) => `${c.id}${c.device ? `@${c.device}` : ''}`),
        screenshots: shots.length,
        fatal: fatal ? fatal.split('\n')[0] : null,
      },
      checks: rec.checks,
      notes,
      observations,
      screenshots: shots,
      commands: Object.fromEntries(players.map((p) => [p.name, p.sent.map((s) => ({ t: ((s.at - rec.t0) / 1000).toFixed(1), type: s.type, commandId: s.commandId.slice(0, 12), status: p.receipts.find((r) => r.commandId === s.commandId)?.status ?? null }))])),
      console: Object.fromEntries(players.map((p) => [p.name, { console: p.console, pageErrors: p.pageErrors, sockets: p.sockets }])),
      serverLog: server?.logLines ?? [],
      timeline: rec.timeline,
    };
    await writeJson(path.join(OUT, 'report.json'), report);
    try {
      await browser?.close();
    } catch {
      /* 무시 */
    }
    await server?.stop();
    if (buildDir) rmSync(buildDir, { recursive: true, force: true });
    log(`검사 ${rec.checks.length}개 중 실패 ${failed.length}개 · 스크린샷 ${shots.length}장 · ${((Date.now() - started) / 1000).toFixed(0)}초 → artifacts/e2e-lan/report.json`);
    if (failed.length) process.exitCode = 1;
  }
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    try {
      await browser?.close();
    } catch {
      /* 무시 */
    }
    await server?.stop();
    if (buildDir) rmSync(buildDir, { recursive: true, force: true });
    process.exit(130);
  });
}

main();
