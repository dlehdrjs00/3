#!/usr/bin/env node
/**
 * 검수 E2E — `npm run e2e`
 *
 * 빌드 미리보기 서버(vite preview, 4173)를 스스로 띄우고(이미 떠 있으면 재사용) Playwright Chromium 으로
 * D6(터치 첫 플레이)·D2/D1/D4/D5 화면판·레이아웃(L-*)·세 패널 동시 표시(P-*, 팀장 해석 '한눈에' = 동시에 보임, 세 패널 모두 ≥ 60%)·
 * 3단계 규칙 화면판(N-*: 안내 틀린 칸 R-12.12, 교대 전 퇴장 STILL_BOUND R-5.10, 걸쇠 유지 실패 R-7.4b)·입력(I-*)을 자동 실행·단언한다.
 * 4단계 추가: N-3b(드래그를 다른 배우·제자리에 놓기), N-6(잠금 전 걸쇠 유지 실패 +4 표시, R-7.4b 확장), N-7(리허설 2 소개 카드 진입 방향),
 *   N-8(교대 실패 처방: 연결 안 된 장치·멈춘 바퀴, R-12.6), D3-UI-3(이동 미리보기 노출 예상 = 엔진 판정), D6-9(O-1 리허설 2 [N박 보기]),
 *   L-10(O-7 미리보기 꼬리표가 있으면 겹침 이름표 숨김), L-11(O-8 미리보기 줄의 '◉ +10 노출 예상'이 휴대폰 판정 줄 안에 보이는지 — 밖이면 WARN).
 *   N-3(결함 F4)은 4단계 UX 수정 뒤 PASS 가 기대값. 스크린샷은 CSS 애니메이션을 멈춰(animations:'disabled') 찍어 같은 화면이면 같은 바이트.
 * 5단계 추가: I-3b(키보드만으로 설치 예약·한 박 — 1280×800·iPad Pro 11 가로, Tab 횟수 ≤ 15·초점이 BODY 로 떨어지지 않음),
 *   I-3c(겹침 창 aria-modal·Tab 가두기·Esc 닫기·연 요소로 초점 복원, 안내 말풍선 role=region), N-8 c 항목(가동 중인 장치 → 주기·위상·자리 처방),
 *   N-8b(O-9: 잘못된 위상 + 6박 예비 턱 부채 — 꼬리가 예비 장치를 짚지 않음), N-9(O-12: 바퀴 정지·재가동으로 잠금 뒤 '멈춘 채 틀린 자세'),
 *   N-4 에 CueCheck.moved=true·data-moved="1" 단언. L-11 은 휴대폰에서도 '◉ +10 노출 예상(막내)' 이 판정 줄 안에 보여야 PASS(밖이면 FAIL).
 * 5단계 보완(접근성 검토 B1·B2·B3 회귀): I-3d(초점을 가진 조작 버튼이 비활성·숨김이 돼도 초점이 BODY 로 떨어지지 않음 — P 재생/정지,
 *   0박 되감기, 실패 창 '직전 박', 결과 뒤 되감기), I-3e(타임라인 선택 칸 초점 테두리, 안내 틀린 칸 키보드 재시도 뒤 초점·예약 덮어쓰기 없음).
 * 결과 표를 stdout 에 내고, FAIL 이 하나라도 있으면 종료 코드 1. 띄운 서버는 끝날 때 반드시 종료한다.
 *
 * 옵션
 *   --no-shots    스크린샷(docs/qa/*.png)을 찍지 않는다(일시정지도 하지 않고 순수 연속 재생).
 *   --no-build    서버를 직접 띄울 때 `vite build` 를 건너뛴다(dist/ 를 그대로 씀).
 *   --only=a,b    일부 묶음만: d6, drag, d2, main, fail, judge, bound, hold, reh2, d5, layout, keys, webkit
 *                 (5단계: I-3b·I-3c·I-3d·I-3e 는 keys, N-8b 는 bound, N-9 는 hold 묶음에 든다 — 새 묶음 이름 없음)
 *
 * 스크린샷: 기기 이름 에뮬레이션(Pixel 7·iPad 등)은 그 기기의 배율로 찍고, 장당 500KB 를 넘으면
 *   브라우저 캔버스로 CSS 2배 크기로 다시 표본화하고, 그래도 크면 채널당 색 단계를 64→32 로 줄인 PNG,
 *   마지막으로 1.5배·1배로 내린다(JPEG 는 쓰지 않는다).
 *   기기 이름이 없는 360×740 은 사람용 배율 2 로 찍는다. 결과 JSON 은 docs/qa/tmp/e2e-results.json(gitignore).
 *
 * 조작은 화면과 같은 경로를 쓴다: 버튼은 page.tap(터치), 무대 뒤 캔버스는 window.__game.point(대상)로 얻은
 * 화면 좌표를 터치로 탭, 드래그는 CDP Input.dispatchTouchEvent 로 touchStart→touchMove×N→touchEnd.
 * 상태 확인에는 QA 훅 window.__game(src/ui/debug.ts)을 읽는다.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QA_DIR = path.join(ROOT, 'docs', 'qa');
const TMP_DIR = path.join(QA_DIR, 'tmp');
const PORT = 4173;
const BASE = `http://localhost:${PORT}/`;
const SHOT_LIMIT = 500 * 1000; // 500KB(10진) — 장당 한도

const argv = process.argv.slice(2);
const NO_SHOTS = argv.includes('--no-shots');
const NO_BUILD = argv.includes('--no-build');
const ONLY = (() => {
  const a = argv.find((x) => x.startsWith('--only='));
  return a ? new Set(a.slice(7).split(',').map((s) => s.trim()).filter(Boolean)) : null;
})();
const want = (k) => !ONLY || ONLY.has(k);

// ───────────────────────────── Playwright 불러오기(전역 설치) ─────────────────────────────

const require = createRequire(import.meta.url);
function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    const r = spawnSync('npm', ['root', '-g'], { encoding: 'utf8' });
    const g = (r.stdout || '').trim();
    if (g) return createRequire(path.join(g, 'noop.js'))('playwright');
    throw new Error('playwright 를 찾을 수 없음 (전역 설치 필요, 이 스크립트는 설치하지 않는다)');
  }
}
const pw = loadPlaywright();
const { chromium, devices } = pw;
const PW_VERSION = (() => {
  try {
    return require('playwright/package.json').version;
  } catch {
    return '?';
  }
})();

// ───────────────────────────── 결과 표 ─────────────────────────────

/** @type {Array<{id:string,title:string,env:string,observed:string,verdict:'PASS'|'FAIL'|'WARN'|'INFO',kind:string}>} */
const results = [];
function record(id, title, env, verdict, observed, kind = '에뮬레이션(헤드리스 Chromium)') {
  results.push({ id, title, env, observed, verdict, kind });
  const mark = verdict === 'PASS' ? '✓' : verdict === 'FAIL' ? '✕' : verdict === 'WARN' ? '△' : '·';
  console.log(`  ${mark} ${id} ${title} — ${verdict} · ${observed}`);
}
const shots = [];
const consoleErrors = [];

// ───────────────────────────── 유틸 ─────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  return `{${Object.keys(v)
    .sort()
    .filter((k) => v[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`)
    .join(',')}}`;
}
const hashOf = (v) => createHash('sha256').update(stableStringify(v)).digest('hex').slice(0, 16);

async function alive() {
  try {
    const r = await fetch(BASE, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

// ───────────────────────────── 서버 ─────────────────────────────

let server = null;
let serverNote = '';
async function ensureServer() {
  if (await alive()) {
    serverNote = `이미 떠 있는 ${BASE} 재사용(빌드 생략)`;
    return;
  }
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!NO_BUILD) {
    process.stdout.write('· vite build … ');
    const b = spawnSync(process.execPath, [viteBin, 'build'], { cwd: ROOT, encoding: 'utf8' });
    if (b.status !== 0) {
      console.log('실패');
      console.log(b.stdout, b.stderr);
      throw new Error('vite build 실패');
    }
    console.log('완료');
  }
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('dist/index.html 없음 — npm run build 먼저');
  server = spawn(process.execPath, [viteBin, 'preview', '--host', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    if (await alive()) {
      serverNote = `vite preview --host --port ${PORT} --strictPort 직접 실행(pid ${server.pid})${NO_BUILD ? ', 빌드 생략' : ', 직전 vite build'}`;
      return;
    }
    if (server.exitCode !== null) break;
    await sleep(200);
  }
  stopServer();
  throw new Error(`미리보기 서버가 뜨지 않음\n${log}`);
}
function stopServer() {
  if (!server || server.exitCode !== null) return;
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    try {
      server.kill('SIGTERM');
    } catch {
      /* 이미 종료 */
    }
  }
}
process.on('SIGINT', () => {
  stopServer();
  process.exit(130);
});
process.on('exit', stopServer);

// ───────────────────────────── 브라우저·문맥 ─────────────────────────────

let browser = null;
let helper = null; // 스크린샷 재표본화용 빈 페이지

const LAYOUTS = [
  { id: 'L-1', name: 'Pixel 7 세로', device: 'Pixel 7', shot: null, addressBar: true },
  { id: 'L-2', name: 'Pixel 7 가로', device: 'Pixel 7 landscape', shot: '12-L2-pixel7-가로-종합무대' },
  { id: 'L-3', name: 'Galaxy S9+ 세로', device: 'Galaxy S9+', shot: '13-L3-galaxy-s9plus-세로-종합무대' },
  {
    id: 'L-4',
    name: '360×740 세로(안드로이드 표준 폭)',
    custom: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    shot: '14-L4-360x740-세로-종합무대',
  },
  { id: 'L-5', name: 'iPad (gen 7) 세로', device: 'iPad (gen 7)', shot: '15-L5-ipad7-세로-종합무대' },
  { id: 'L-6', name: 'iPad (gen 7) 가로', device: 'iPad (gen 7) landscape', shot: '16-L6-ipad7-가로-종합무대' },
  { id: 'L-7', name: 'iPad Pro 11 가로', device: 'iPad Pro 11 landscape', shot: '17-L7-ipadpro11-가로-종합무대' },
];

function ctxOptions(spec) {
  if (spec.device) {
    const d = devices[spec.device];
    if (!d) throw new Error(`기기 이름 없음: ${spec.device}`);
    const { defaultBrowserType: _ignored, ...rest } = d;
    return rest;
  }
  // 사용자 지정 크기: 기본은 안드로이드 UA(360×740), spec.custom.userAgent 가 있으면 그것(1280×800 은 데스크톱 Chrome UA)
  const ua = devices['Galaxy S9+'].userAgent;
  return { userAgent: ua, ...spec.custom };
}
function envLabel(spec) {
  const o = ctxOptions(spec);
  const vp = o.viewport;
  return `${spec.device ? `${spec.device}` : '사용자 지정'} ${vp.width}×${vp.height} 배율 ${o.deviceScaleFactor ?? 1}${o.hasTouch ? ' 터치' : ''}${o.isMobile ? ' 모바일' : ''}`;
}

/** 키보드 검사(I-3b·I-3c·I-3d·I-3e) 크기: 데스크톱 1280×800(터치 없음) · iPad Pro 11 가로(키보드 연결 태블릿) */
const KBD_SPECS = [
  {
    name: '1280×800',
    custom: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, userAgent: devices['Desktop Chrome'].userAgent },
    shot: '29-I3b-키보드-건너뛰기링크-1280x800',
    shotTl: '30-I3e-타임라인-선택칸-초점테두리-1280x800',
  },
  { name: 'iPad Pro 11 가로', device: 'iPad Pro 11 landscape' },
];

async function openPage(spec, tag) {
  const ctx = await browser.newContext(ctxOptions(spec));
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  page._errs = errs;
  page._tag = tag;
  page._spec = spec;
  return { ctx, page, errs };
}
async function closePage(ctx, page) {
  for (const e of page._errs) consoleErrors.push({ tag: page._tag, text: e });
  await ctx.close();
}

async function fresh(page) {
  await page.goto(BASE);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('[data-testid=title]');
}

const g = (page, fn, arg) => page.evaluate(fn, arg);

/** 부드러운 스크롤·다시 그리기가 멈출 때까지 */
async function settle(page, ms = 120) {
  // 화면은 선택·예약 뒤 rAF 두 번 뒤에 부드러운 스크롤을 건다 → 먼저 두 프레임 기다린 뒤 멈춤을 잰다
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  let last = await page.evaluate(() => window.scrollY);
  for (let i = 0; i < 25; i++) {
    await sleep(ms);
    const y = await page.evaluate(() => window.scrollY);
    if (y === last) break;
    last = y;
  }
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function waitGame(page, fn, arg, timeout = 6000) {
  await page.waitForFunction(fn, arg, { timeout, polling: 50 });
}

/** 무대 뒤 캔버스 대상 탭(도크에 가리면 사람처럼 스크롤). 반환: 스크롤했는지 */
async function tapTarget(page, t) {
  await settle(page);
  let p = await g(page, (t) => window.__game.point(t), t);
  if (!p) throw new Error(`대상 좌표 없음 ${JSON.stringify(t)}`);
  // 화면에 고정된(position:fixed) 도크만 가린다. 휴대폰 가로(land)의 도크는 흐름 안(display:contents, 크기 0)이라 가리지 않는다
  const dockTop = await g(page, () => {
    const d = document.querySelector('[data-testid=dock]');
    if (!d) return innerHeight;
    const r = d.getBoundingClientRect();
    return getComputedStyle(d).position === 'fixed' && r.height > 0 ? r.top : innerHeight;
  });
  let scrolled = false;
  if (p.y > dockTop - 6 || p.y < 4) {
    scrolled = true;
    await page.evaluate((dy) => window.scrollBy(0, dy), p.y < 4 ? p.y - 60 : p.y - dockTop + 40);
    await settle(page);
    p = await g(page, (t) => window.__game.point(t), t);
  }
  await page.touchscreen.tap(p.x, p.y);
  return scrolled;
}

const planList = (page) =>
  g(page, () =>
    (window.__game.plan()?.entries ?? []).map((e) => ({ beat: e.beat, actor: e.actor, action: e.action })),
  );
const planStr = (page) => g(page, () => JSON.stringify(window.__game.plan()));
const stateHash = async (page) => hashOf(await g(page, () => window.__game.state()));
const shortPlan = (entries) =>
  entries
    .map((e) => {
      const a = e.action;
      const where = a.cell ? `(${a.cell.r},${a.cell.c})` : a.path ? a.path.map((p) => ('exit' in p ? `출구:${p.exit}` : `(${p.r},${p.c})`)).join('→') : a.source ? `${a.tool}@${a.source}→${a.actuator}` : a.wheel ? `${a.wheel}${a.type === 'tune' ? ` 주기${a.period}·위상${a.phase}` : ''}` : '';
      return `${e.beat}:${e.actor}:${a.type}${where ? ' ' + where : ''}`;
    })
    .join(', ');

/** 측정: 가로 스크롤·44px 미만 터치 대상 */
async function measure(page) {
  return g(page, () => {
    const sel = 'button, a[href], input, select, textarea, summary, [role=button], [role=tab], [role=slider], [tabindex]:not([tabindex="-1"])';
    const small = [];
    let total = 0;
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || el.closest('[hidden]')) continue;
      if (el.tagName === 'CANVAS') continue; // 캔버스 안 대상은 도면 칸 크기로 따로 잰다
      total++;
      if (r.width < 44 || r.height < 44)
        small.push(`${el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.className || el.tagName}(${Math.round(r.width)}×${Math.round(r.height)})`);
    }
    const de = document.documentElement;
    const dockEl = document.querySelector('[data-testid=dock]');
    const dock = dockEl?.getBoundingClientRect();
    return {
      dockPos: !dockEl ? 'none' : getComputedStyle(dockEl).display === 'contents' ? 'display:contents' : getComputedStyle(dockEl).position,
      scrollW: Math.max(de.scrollWidth, document.body.scrollWidth),
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      clientW: de.clientWidth,
      total,
      small,
      dockH: dock ? Math.round(dock.height) : 0,
      dockBottom: dock ? Math.round(dock.bottom) : 0,
    };
  });
}

/**
 * 세 패널이 지금 화면(스크롤 없이)에 보이는 비율 0~1 — 두 방법으로 재고 작은 값을 판정에 쓴다.
 *  (1) 훅 window.__game.panelsVisible(): 면적 비율, 고정 도크에 가린 부분 제외, timeline = max(전체, 미니)
 *  (2) 검수 독립 측정: 패널 사각형을 24×24 격자로 나눠 각 점의 document.elementFromPoint 가 그 패널(또는 자손)인 비율
 *      — 말풍선·카드·겹침 이름표 등 무엇이든 위에 덮이면 빠진다. timeline = max(전체, 미니)
 * 훅이 없으면 (2)만 쓴다.
 */
const PANEL_MIN = 0.6;
async function panelsVisible(page) {
  return g(page, (min) => {
    const hook = typeof window.__game?.panelsVisible === 'function' ? window.__game.panelsVisible() : null;
    const hit = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return 0;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return 0;
      const N = 24;
      let ok = 0;
      for (let i = 0; i < N; i++)
        for (let j = 0; j < N; j++) {
          const x = r.left + ((i + 0.5) * r.width) / N;
          const y = r.top + ((j + 0.5) * r.height) / N;
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          const t = document.elementFromPoint(x, y);
          if (t && (t === el || el.contains(t))) ok++;
        }
      return Math.round((ok / (N * N)) * 1000) / 1000;
    };
    const s = {
      screen: hit('[data-testid=screen]'),
      backstage: hit('[data-testid=backstage]'),
      timelineFull: hit('[data-testid=timeline]'),
      timelineMini: hit('[data-testid=mini-timeline]'),
    };
    s.timeline = Math.max(s.timelineFull, s.timelineMini);
    const pick = (k) => (hook ? Math.min(hook[k], s[k]) : s[k]);
    const v = { screen: pick('screen'), backstage: pick('backstage'), timeline: pick('timeline') };
    return {
      ...v,
      ok: v.screen >= min && v.backstage >= min && v.timeline >= min,
      hook,
      hit: s,
      mode: hook?.mode ?? window.__game?.ui?.()?.mode ?? '?',
      which: hook ? (hook.timelineMini >= hook.timelineFull ? '미니' : '전체') : s.timelineMini >= s.timelineFull ? '미니' : '전체',
    };
  }, PANEL_MIN);
}
const pct = (x) => `${Math.round(x * 100)}%`;
const fix2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
/** 가시 비율 한 줄: "스크린 100% · 무대 뒤 89% · 타임라인(미니) 100% [훅 1/0.89/1 · 격자 0.83/0.88/1]" */
const visLine = (v) =>
  `스크린 ${pct(v.screen)} · 무대 뒤 ${pct(v.backstage)} · 타임라인(${v.which}) ${pct(v.timeline)} [훅 ${v.hook ? `${fix2(v.hook.screen)}/${fix2(v.hook.backstage)}/${fix2(v.hook.timeline)}` : '없음'} · 격자 ${fix2(v.hit.screen)}/${fix2(v.hit.backstage)}/${fix2(v.hit.timeline)}, 모드 ${v.mode}]`;

// ───────────────────────────── 스크린샷 ─────────────────────────────

async function getHelper() {
  if (helper) return helper;
  const ctx = await browser.newContext({ viewport: { width: 64, height: 64 }, deviceScaleFactor: 1 });
  helper = await ctx.newPage();
  await helper.goto('about:blank');
  return helper;
}
async function resample(buf, w, h, post) {
  const hp = await getHelper();
  const b64 = await hp.evaluate(
    async ({ src, w, h, post }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const x = c.getContext('2d');
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, w, h);
      if (post > 1) {
        const d = x.getImageData(0, 0, w, h);
        const a = d.data;
        for (let i = 0; i < a.length; i += 4) {
          a[i] = Math.min(255, Math.round(a[i] / post) * post);
          a[i + 1] = Math.min(255, Math.round(a[i + 1] / post) * post);
          a[i + 2] = Math.min(255, Math.round(a[i + 2] / post) * post);
        }
        x.putImageData(d, 0, 0);
      }
      return c.toDataURL('image/png').slice('data:image/png;base64,'.length);
    },
    { src: `data:image/png;base64,${buf.toString('base64')}`, w, h, post },
  );
  return Buffer.from(b64, 'base64');
}

async function shot(page, name, caption) {
  if (NO_SHOTS) return;
  await settle(page, 80);
  // CSS 애니메이션(안내 강조 tutPulse 등 무한 반복)은 Playwright 'disabled' 로 멈춰 찍는다 — 같은 화면이면 실행마다 같은 바이트(4단계: 02·03·19 가 실행마다 달랐음)
  const buf = await page.screenshot({ type: 'png', animations: 'disabled' });
  const dpr = await page.evaluate(() => devicePixelRatio);
  const vp = page.viewportSize();
  let out = buf;
  let how = `배율 ${dpr} 원본`;
  if (out.length > SHOT_LIMIT) {
    // 사람용 배율 2 를 먼저 지키고(색 단계 64→32), 그래도 크면 1.5배·1배로 내린다
    const s2 = Math.min(dpr, 2);
    const ladder = [];
    if (dpr > 2) ladder.push({ s: 2, post: 0 });
    ladder.push({ s: s2, post: 4 }, { s: s2, post: 8 }, { s: Math.min(dpr, 1.5), post: 4 }, { s: 1, post: 8 });
    for (const st of ladder) {
      const w = Math.round(vp.width * st.s);
      const h = Math.round(vp.height * st.s);
      const b = await resample(buf, w, h, st.post);
      out = b;
      how = `배율 ${dpr} → CSS ${st.s}배 재표본화${st.post ? `·색 단계 ${Math.round(256 / st.post)}` : ''}`;
      if (b.length <= SHOT_LIMIT) break;
    }
  }
  const file = path.join(QA_DIR, `${name}.png`);
  fs.writeFileSync(file, out);
  shots.push({ file: path.relative(ROOT, file), bytes: out.length, how, caption, env: envLabel(page._spec) });
}

// ───────────────────────────── 시나리오 ─────────────────────────────

const PIXEL7 = { device: 'Pixel 7' };

/** D6 터치 첫 플레이: '첫 리허설' → 안내 따라 탭으로 옮기기·설치·조정 예약 → 한 박 진행 → 끝까지 */
async function scenarioD6() {
  console.log('\n[D6] 터치 첫 플레이 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'D6');
  const tutCount = () => g(page, () => document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? null);
  const scrolls = [];
  try {
    await fresh(page);
    await shot(page, '01-D6-첫화면-pixel7', "첫 화면: '첫 리허설' / '계속하기' / 무대 선택");
    const t0 = Date.now();
    await page.tap('[data-testid=btn-first]');
    await page.waitForSelector('[data-testid=play]');
    await page.waitForSelector('[data-testid=tutorial]');
    await settle(page);
    const lv = await g(page, () => window.__game.levelId());
    const vis = await panelsVisible(page);
    const c1 = await tutCount();
    const ok0 = lv === 'rehearsal1' && /1\s*\/\s*7/.test(c1 ?? '');
    // 팀장 해석: '시작 1분 안에 세 패널을 한눈에' = 동시에 보임(휴대폰 포함). 세 패널 모두 ≥ 0.6 이어야 PASS
    record(
      'D6-1',
      "첫 화면 '첫 리허설' → 안내 1단계, 세 패널 동시 표시(≥ 60%)",
      env,
      ok0 && vis.ok ? 'PASS' : 'FAIL',
      `레벨 ${lv}, 안내 ${c1}, 스크롤 없이 보이는 비율: ${visLine(vis)}`,
      '에뮬레이션(헤드리스 Chromium)',
    );

    // 2단계: 집게 탭 → 틀린 칸(1레일·1열, 3레일·2열)으로 먼저 옮겨 보기 → 안내가 머묾(R-12.12) → 2레일·1열
    await page.tap('[data-testid=btn-tut-next]');
    await waitGame(page, () => /2\s*\/\s*7/.test(document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? ''));
    const tutAlert = () =>
      g(page, () => {
        const t = document.querySelector('[data-testid=tutorial]');
        const a = t?.querySelector('[role=alert]');
        const r = a?.getBoundingClientRect();
        return {
          count: t?.querySelector('.tut-count')?.textContent ?? null,
          alert: a?.textContent ?? null,
          retry: !!t?.classList.contains('tut-retry'),
          inView: !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight,
          planBeat: window.__game.ui().planBeat,
        };
      });
    const wrongs = [];
    let cands = [];
    let ui1 = null;
    for (const cell of [{ r: 0, c: 0 }, { r: 2, c: 1 }]) {
      scrolls.push(await tapTarget(page, { kind: 'actuator', toolId: 'clamp' }));
      await waitGame(page, () => (window.__game.targets() ?? []).length > 0);
      ui1 = await g(page, () => window.__game.ui());
      cands = await g(page, () => window.__game.targets());
      if (!wrongs.length) await shot(page, '02-D6-집게탭-후보칸-pixel7', '안내 2단계: 집게를 탭하면 옮길 수 있는 칸(파란 칸 3개)과 커질 그림자 미리보기가 뜬다 — 세 패널(스크린·무대 뒤·미니 타임라인)이 한 화면에');
      scrolls.push(await tapTarget(page, { kind: 'cell', cell }));
      await waitGame(page, (c) => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 1 && e.action.type === 'shift' && e.action.cell.r === c.r && e.action.cell.c === c.c), cell);
      await settle(page);
      const t = await tutAlert();
      wrongs.push({ cell, ...t });
      if (wrongs.length === 1) await shot(page, '19-N1-튜토리얼-틀린칸-안내-pixel7', "리허설 1 안내 2단계: 집게를 1레일·1열(틀린 칸)로 옮기면 '✕ 그 칸이 아니에요' — 단계는 그대로, 같은 1박을 다시 고치게 함");
    }
    // 정답 칸
    scrolls.push(await tapTarget(page, { kind: 'actuator', toolId: 'clamp' }));
    await waitGame(page, () => (window.__game.targets() ?? []).length > 0);
    scrolls.push(await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 0 } }));
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 1 && e.action.type === 'shift' && e.action.cell.r === 1 && e.action.cell.c === 0));
    await settle(page);
    const right = await tutAlert();
    const p1 = await planList(page);
    const wrongOk = wrongs.every((w) => /그 칸이 아니에요/.test(w.alert ?? '') && w.retry && w.inView && /2\s*\/\s*7/.test(w.count ?? '') && w.planBeat === 1);
    const rightOk = /3\s*\/\s*7/.test(right.count ?? '') && !right.retry && p1.length === 1 && p1[0].beat === 1;
    record(
      'N-1',
      '안내 틀린 칸(R-12.12): 1레일·1열·3레일·2열 → ✕ 안내·단계 유지, 2레일·1열 → 다음 단계',
      env,
      wrongOk && rightOk ? 'PASS' : 'FAIL',
      wrongs.map((w) => `${w.cell.r + 1}레일·${w.cell.c + 1}열 → 안내 ${w.count}, 「${(w.alert ?? '없음').trim()}」(화면 안 ${w.inView}), 계획 박 ${w.planBeat}`).join(' / ') +
        ` / 2레일·1열 → 안내 ${right.count}, ✕ 표시 ${right.retry ? '남음' : '사라짐'}, 계획 [${shortPlan(p1)}](틀린 예약을 같은 1박에서 덮어씀), 계획 박 ${right.planBeat}`,
    );
    const shiftOk = p1.some((e) => e.beat === 1 && e.action.type === 'shift' && e.action.cell.r === 1 && e.action.cell.c === 0);
    record(
      'D6-2',
      '탭 선택 → 옮기기 예약(집게 → 2레일)',
      env,
      shiftOk && ui1?.selectedActor === 'maknae' ? 'PASS' : 'FAIL',
      `집게 탭 → 배우 자동 선택 ${ui1?.selectedActor}, 후보 칸 ${cands.length}개(${cands.map((c) => (c.cell ? `${c.cell.r + 1}레일·${c.cell.c + 1}열` : c.kind)).join(', ')}); 칸 탭 → 계획 [${shortPlan(p1)}], 안내 ${await tutCount()}`,
    );

    // 3단계: 한 박
    await page.tap('[data-testid=btn-step]');
    await waitGame(page, () => window.__game.beat() === 1);
    const r1 = await g(page, () => window.__game.report(1));
    record(
      'D6-3',
      "'▶ 한 박'으로 1박(빈 박) 진행",
      env,
      r1 && r1.actions.some((a) => a.actorId === 'maknae' && a.ok && a.action.type === 'shift') ? 'PASS' : 'FAIL',
      `커서 1, 1박 행동 ${r1?.actions.map((a) => `${a.actorId}:${a.action.type}:${a.ok ? 'ok' : a.reason}`).join(' ')}, 안내 ${await tutCount()}`,
    );

    // 4단계: 설치(못 고정·연결) → 바퀴 탭
    await page.tap('[data-testid=cat-install]');
    await waitGame(page, () => window.__game.ui().pick.category === 'install');
    scrolls.push(await tapTarget(page, { kind: 'source', id: 'jawWheel' }));
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 2 && e.action.type === 'attach'));
    // 5단계: 바퀴 탭 → '주기 4 · 위상 0'
    scrolls.push(await tapTarget(page, { kind: 'source', id: 'jawWheel' }));
    await waitGame(page, () => window.__game.ui().pick.sub === 'src:jawWheel');
    await settle(page);
    await page.locator('.cand', { hasText: '주기 4 · 위상 0' }).first().tap();
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 3 && e.action.type === 'tune'));
    const p2 = await planList(page);
    const attach = p2.find((e) => e.beat === 2);
    const tune = p2.find((e) => e.beat === 3);
    record(
      'D6-4',
      "탭 선택 → 설치(못 고정·연결) · 조정(위상) 예약",
      env,
      attach?.action.type === 'attach' && tune?.action.period === 4 && tune?.action.phase === 0 ? 'PASS' : 'FAIL',
      `계획 [${shortPlan(p2)}], 안내 ${await tutCount()}`,
    );

    // 6단계: 4박(필수 박)까지 한 박씩 — 예약 없이 두면 자동 하품
    for (let k = 2; k <= 4; k++) {
      await page.tap('[data-testid=btn-step]');
      await waitGame(page, (k) => window.__game.beat() === k, k);
    }
    const r4 = await g(page, () => window.__game.report(4));
    const auto4 = r4?.actions.find((a) => a.actorId === 'maknae');
    const cue4 = r4?.cueChecks?.[0];
    await sleep(400); // 한 박 애니메이션(70ms×4)이 끝난 정지 장면을 찍는다
    await shot(page, '03-D6-4박-필수박-자동연기-pixel7', '4박(● 필수 박): 예약 없이 두면 막내가 자리에서 자동으로 하품 — 안내 마지막 단계');
    record(
      'D6-5',
      '4박 필수 박 진행(손이 연기에 묶임)',
      env,
      auto4?.auto === true && auto4?.ok ? 'PASS' : 'FAIL',
      `4박 막내 ${auto4?.action.type}${auto4?.auto ? '(자동 연기)' : ''}, 턱 큐 ${cue4 ? (cue4.ok ? '충족' : '실패') : '-'}, 의심 ${r4?.suspicionAfter}, 안내 ${await tutCount()}`,
    );

    // 7단계 이후: 남은 예약을 탭으로(5 가동, 8 교대, 9 트랩) → 4× 재생
    await page.tap('[data-testid=btn-tut-next]');
    await settle(page);
    scrolls.push(await tapTarget(page, { kind: 'source', id: 'jawWheel' }));
    await waitGame(page, () => window.__game.ui().pick.sub === 'src:jawWheel');
    await settle(page);
    await page.locator('.cand', { hasText: '가동' }).first().tap();
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 5 && e.action.type === 'start'));
    while ((await g(page, () => window.__game.ui().planBeat)) < 8) {
      await page.tap('[data-testid=btn-planbeat-next]');
      await sleep(60);
    }
    await page.tap('[data-testid=cat-act]');
    await settle(page);
    await page.locator('.cand', { hasText: '교대' }).first().tap();
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 8 && e.action.type === 'handover'));
    scrolls.push(await tapTarget(page, { kind: 'exit', exitId: 'trap' }));
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 9 && e.action.type === 'move'));
    const p3 = await planList(page);
    await page.tap('[data-testid=btn-speed-4]');
    await page.tap('[data-testid=btn-play]');
    await page.waitForSelector('[data-testid=result], [data-testid=fail-panel]', { timeout: 60000 });
    const head = await page.locator('[data-testid=result] h2, [data-testid=fail-panel] h2').first().textContent();
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    await shot(page, '04-D6-리허설1-통과-pixel7', "탭만으로 예약한 계획을 4×로 재생 → '리허설 통과'");
    record(
      'D6-6',
      '남은 예약(가동·교대·트랩)도 탭으로 → 4× 재생 → 결과',
      env,
      /리허설 통과/.test(head ?? '') ? 'PASS' : 'FAIL',
      `계획 [${shortPlan(p3)}] → "${head?.trim()}"; 자동 조작 소요 ${elapsed}초; 도크에 가려 스크롤한 탭 ${scrolls.filter(Boolean).length}/${scrolls.length}회`,
    );
  } catch (e) {
    record('D6-x', '터치 첫 플레이 진행 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** I-2 드래그(CDP 터치): 장치→칸, 배우→칸, 작업대 도구→칸 */
async function scenarioDrag() {
  console.log('\n[I-2] 터치 드래그 — Pixel 7, CDP Input.dispatchTouchEvent');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'drag');
  try {
    await fresh(page);
    const cdp = await ctx.newCDPSession(page);
    const touchDrag = async (a, b, steps = 12, jitter = { x: 0, y: 0 }) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: a.x + (b.x + jitter.x - a.x) * t, y: a.y + (b.y + jitter.y - a.y) * t }],
        });
        await sleep(16);
      }
      await sleep(80);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(250);
    };
    const pt = (t) => g(page, (t) => window.__game.point(t), t);
    const showBs = async () => {
      await page.locator('[data-testid=backstage]').scrollIntoViewIfNeeded();
      await settle(page);
    };

    // (a) 리허설 1: 설치된 장치(집게) → 2레일 칸, 손가락이 칸 아래로 18px 빗나감
    await g(page, () => window.__game.load('rehearsal1'));
    await showBs();
    let a = await pt({ kind: 'actuator', toolId: 'clamp' });
    let b = await pt({ kind: 'cell', cell: { r: 1, c: 0 } });
    await touchDrag(a, b, 12, { x: 6, y: 18 });
    let p = await planList(page);
    record(
      'I-2a',
      '드래그: 무대의 장치 → 칸 (옮기기)',
      env,
      p.length === 1 && p[0].action.type === 'shift' && p[0].action.cell.r === 1 && p[0].action.cell.c === 0 ? 'PASS' : 'FAIL',
      `리허설 1, 집게 → 2레일·1열(+6,+18px 빗나감) → 계획 [${shortPlan(p)}]`,
    );

    // (b) 종합 무대: 배우(막내) → 이웃 칸
    await g(page, () => window.__game.load('main'));
    await showBs();
    a = await pt({ kind: 'actor', actorId: 'maknae' });
    b = await pt({ kind: 'cell', cell: { r: 2, c: 2 } });
    await touchDrag(a, b);
    p = await planList(page);
    record(
      'I-2b',
      '드래그: 배우 → 칸 (이동)',
      env,
      p.length === 1 && p[0].action.type === 'move' && p[0].actor === 'maknae' ? 'PASS' : 'FAIL',
      `종합 무대, 막내 → 3레일·3열 → 계획 [${shortPlan(p)}]`,
    );

    // (c) 종합 무대 1박: 막내 선택 → '설치' → 작업대 집게 칩 → 2레일·1열
    await g(page, () => {
      window.__game.setPlan({ levelId: 'main', entries: [] });
      window.__game.select(null);
    });
    await settle(page);
    await page.tap('[data-testid=portrait-maknae]');
    await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
    await page.tap('[data-testid=cat-install]');
    await waitGame(page, () => window.__game.ui().pick.category === 'install');
    await settle(page);
    const chipBox = await page.locator('[data-testid=tool-clamp]').boundingBox();
    const chip = { x: chipBox.x + chipBox.width / 2, y: chipBox.y + chipBox.height / 2 };
    b = await pt({ kind: 'cell', cell: { r: 1, c: 0 } });
    const dockTop = await g(page, () => document.querySelector('[data-testid=dock]').getBoundingClientRect().top);
    await touchDrag(chip, b, 16);
    p = await planList(page);
    await shot(page, '05-I2-드래그-작업대집게-칸-pixel7', '작업대의 집게 칩을 2레일·1열 칸으로 끌어 놓아 1박 설치를 예약한 직후');
    record(
      'I-2c',
      '드래그: 작업대 도구 → 칸 (설치)',
      env,
      p.length === 1 && p[0].action.type === 'install' && p[0].action.tool === 'clamp' && p[0].action.cell.r === 1 && p[0].action.cell.c === 0 ? 'PASS' : 'FAIL',
      `작업대 집게 칩(y ${Math.round(chip.y)}) → 칸(y ${Math.round(b.y)}, 도크 위 ${Math.round(dockTop)}) → 계획 [${shortPlan(p)}]`,
    );
  } catch (e) {
    record('I-2x', '드래그 진행 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** D2 화면판: 필수 박(4박)에 작업을 예약하려 하면 미리 표시 */
async function scenarioD2() {
  console.log('\n[D2] 필수 박 충돌 사전 표시 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'D2');
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await page.tap('[data-testid=portrait-maknae]');
    await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
    while ((await g(page, () => window.__game.ui().planBeat)) < 4) {
      await page.tap('[data-testid=btn-planbeat-next]');
      await sleep(60);
    }
    await settle(page);
    const ui = await g(page, () => {
      const q = (s) => document.querySelector(s);
      const cat = (c) => ({ disabled: q(`[data-testid=cat-${c}]`)?.getAttribute('aria-disabled'), text: q(`[data-testid=cat-${c}]`)?.textContent });
      const rc = q('[data-testid=req-conflict]');
      const r = rc?.getBoundingClientRect();
      return {
        planBeat: q('[data-testid=plan-beat]')?.textContent,
        req: rc?.textContent ?? null,
        reqVisible: !!r && r.height > 0 && r.bottom > 0 && r.top < innerHeight,
        install: cat('install'),
        move: cat('move'),
        adjust: cat('adjust'),
        act: cat('act'),
        tl4: q('[data-testid=tl-maknae-4]')?.textContent,
        tl3: q('[data-testid=tl-maknae-3]')?.textContent,
        computedUntil: window.__game.ui().computedUntil,
      };
    });
    const pre = !!ui.req && /4박은 턱 필수 박/.test(ui.req) && ui.reqVisible && ui.install.disabled === 'true' && ui.move.disabled === 'true' && ui.adjust.disabled === 'true';
    record(
      'D2-UI-1',
      '필수 박(4박) 계획 화면에 충돌 사전 표시',
      env,
      pre ? 'PASS' : 'FAIL',
      `계획 박 "${ui.planBeat}", 표시 "${ui.req}" (화면 안 ${ui.reqVisible}), 분류 설치/이동/조정 비활성 ${ui.install.disabled}/${ui.move.disabled}/${ui.adjust.disabled}, 수동 연기 ${ui.act.disabled}; 타임라인 4박 "${ui.tl4}" 3박 "${ui.tl3}"; 진행 전(계산 ${ui.computedUntil}박)`,
    );
    // 훅으로 같은 설치를 4박·3박에 예약(화면은 막으므로 계획 데이터로 주입) → 타임라인 ⚠ / 없음
    const iss4 = await g(page, () => window.__game.schedule(4, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } }));
    await settle(page);
    const tl4 = await g(page, () => document.querySelector('[data-testid=tl-maknae-4]')?.textContent);
    const line4 = await g(page, () => document.querySelector('[data-testid=entry-line]')?.textContent ?? '');
    await shot(page, '06-D2-4박-필수박-충돌표시-pixel7', '4박(턱 필수 박)에는 설치·이동·조정 분류가 ⛔, 같은 설치를 넣으면 타임라인 4박에 ⚠');
    await g(page, () => window.__game.schedule(4, 'maknae', null));
    const iss3 = await g(page, () => window.__game.schedule(3, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } }));
    await settle(page);
    const tl3 = await g(page, () => document.querySelector('[data-testid=tl-maknae-3]')?.textContent);
    const cu = await g(page, () => window.__game.ui().computedUntil);
    record(
      'D2-UI-2',
      '같은 설치: 4박(필수)은 ⚠ 거부 예고, 3박(빈 박)은 통과',
      env,
      iss4.some((i) => i.reason === 'REQUIRED_BEAT_CONFLICT') && /⚠/.test(tl4 ?? '') && iss3.length === 0 && !/⚠/.test(tl3 ?? '') ? 'PASS' : 'FAIL',
      `4박: ${iss4.map((i) => `${i.reason} "${i.message}"`).join('; ')} · 타임라인 "${tl4}" · 예약 줄 "${line4.trim()}"; 3박: 문제 ${iss3.length}건 · 타임라인 "${tl3}"; 진행 없이(계산 ${cu}박) 표시`,
    );
  } catch (e) {
    record('D2-UI-x', '필수 박 충돌 화면 확인 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

let mainAFinalHash = null;

/** D1/D4 화면판: 메뉴에서 기준 해법 A 불러와 4× 재생 → 승강장·차창 → 결과 */
async function scenarioMainA() {
  console.log('\n[D1·D4] 기준 해법 main-A 4× 재생 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'mainA');
  try {
    await fresh(page);
    await page.tap('[data-testid=stage-main]');
    await page.waitForSelector('[data-testid=briefing]');
    await page.tap('[data-testid=btn-briefing-start]');
    await page.tap('[data-testid=btn-menu]');
    await page.waitForSelector('[data-testid=menu-sol-main-A]');
    await page.tap('[data-testid=menu-sol-main-A]');
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).length > 0);
    const nEntries = await g(page, () => window.__game.plan().entries.length);
    await page.tap('[data-testid=btn-speed-4]');
    await page.tap('[data-testid=btn-play]');
    const seen = { platformMin: null, platformMax: null, busMin: null, stageMax: 0, fail: false, labels: {} };
    let shotPlat = false;
    let shotBow = false;
    let bowB = null;
    const t0 = Date.now();
    let paused = 0;
    while (Date.now() - t0 < 150000) {
      const s = await g(page, () => ({
        shown: parseInt(document.querySelector('[data-testid=beat]')?.textContent ?? '0', 10),
        label: document.querySelector('.frame-label')?.textContent ?? '',
        fail: !!document.querySelector('[data-testid=fail-panel]'),
        result: !!document.querySelector('[data-testid=result]'),
      }));
      if (/승강장/.test(s.label)) {
        seen.platformMin = seen.platformMin === null ? s.shown : Math.min(seen.platformMin, s.shown);
        seen.platformMax = Math.max(seen.platformMax ?? 0, s.shown);
      } else if (/차창/.test(s.label)) seen.busMin = seen.busMin === null ? s.shown : Math.min(seen.busMin, s.shown);
      else seen.stageMax = Math.max(seen.stageMax, s.shown);
      if (s.fail) seen.fail = true;
      if (s.result || s.fail) break;
      if (!NO_SHOTS && !shotPlat && s.shown >= 46 && /승강장/.test(s.label)) {
        shotPlat = true;
        paused++;
        await g(page, () => window.__game.pause());
        await shot(page, '07-D1-승강장-46박-pixel7', '43박 맏이 퇴장 → 무대 입력 잠김, 50박 전에는 승강장 틀(탑승 3명, 막차까지 남은 박)');
        await g(page, () => window.__game.play());
      }
      if (!NO_SHOTS && !shotBow && s.shown >= 104) {
        shotBow = true;
        paused++;
        await g(page, () => window.__game.pause());
        await g(page, () => window.__game.goto(105));
        bowB = await g(page, () => window.__game.report(105)?.subposes.map((x) => x.bowClass).join(''));
        await shot(page, '08-D1-차창-105박-인사-pixel7', '105박: 차창 틀 안에서 장치만으로 용이 인사(머리 숙임), 창가에 탑승한 세 배우');
        await g(page, () => window.__game.play());
      }
      await sleep(60);
    }
    const playSec = ((Date.now() - t0) / 1000).toFixed(1);
    const res = await g(page, () => {
      const card = document.querySelector('[data-testid=result]');
      return card
        ? {
            h2: card.querySelector('h2')?.textContent ?? '',
            stats: card.querySelector('.result-stats')?.textContent ?? '',
            rows: [...card.querySelectorAll('tbody tr')].map((tr) => tr.textContent),
            cards: document.querySelectorAll('[data-testid=result]').length,
          }
        : null;
    });
    if (bowB === null) bowB = await g(page, () => window.__game.report(105)?.subposes.map((x) => x.bowClass).join(''));
    const st = await g(page, () => window.__game.state());
    mainAFinalHash = hashOf(st);
    await shot(page, '09-D1-D4-main-A-결과-성공-pixel7', "기준 해법 A 4× 재생 결과: '성공 — 용은 막차를 탔다', 의심 8, 인사 1회");
    const boardedOk = res ? res.rows.filter((r) => /탑승/.test(r) && /✓/.test(r)).length : 0;
    record(
      'D1-UI-1',
      '메뉴 → 참조 해법 A 불러오기 → 4× 연속 재생',
      env,
      nEntries === 22 && !seen.fail && res ? 'PASS' : 'FAIL',
      `계획 ${nEntries}개 예약, 재생 ${playSec}초${paused ? `(스크린샷용 일시정지 ${paused}회)` : ''}, 실패 패널 ${seen.fail ? '뜸' : '없음'}, 커서 ${st.beat}박`,
    );
    record(
      'D1-UI-2',
      '승강장 → 차창 틀 전환',
      env,
      seen.platformMin !== null && seen.platformMin >= 43 && seen.platformMin <= 49 && seen.busMin !== null && seen.busMin >= 50 && seen.busMin <= 52 && seen.stageMax <= 44 ? 'PASS' : 'FAIL',
      `무대 틀 마지막 ${seen.stageMax}박, 승강장 ${seen.platformMin}~${seen.platformMax}박, 차창 처음 ${seen.busMin}박 (잠금 43박, 막차 50박)`,
    );
    record(
      'D1-UI-3',
      "결과 화면: 성공 · 전원 탑승 · 인사 1회",
      env,
      res && /성공/.test(res.h2) && /인사 1회/.test(res.stats) && boardedOk === 3 && res.cards === 1 ? 'PASS' : 'FAIL',
      res ? `"${res.h2.trim()}" · ${res.stats.trim()} · 탑승 ✓ ${boardedOk}/3 · 결과 카드 ${res.cards}개 · 105박 머리 분류 ${bowB}` : '결과 카드 없음',
    );
  } catch (e) {
    record('D1-UI-x', 'main-A 재생 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** D6 실패 설명: 대조군 main-late-maknae → 실패 원인 패널에 배우·박 */
async function scenarioFail() {
  console.log('\n[D6] 대조군 실패 원인 패널 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'fail');
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await g(page, () => {
      const sol = window.__game.solutions().find((s) => s.id === 'main-late-maknae');
      window.__game.setPlan(sol.plan);
    });
    await page.tap('[data-testid=btn-speed-4]');
    await page.tap('[data-testid=btn-play]');
    await page.waitForSelector('[data-testid=fail-panel], [data-testid=result]', { timeout: 60000 });
    await settle(page);
    const info = await g(page, () => {
      const p = document.querySelector('[data-testid=fail-panel]');
      return {
        panel: !!p,
        h2: p?.querySelector('h2')?.textContent ?? '',
        head: p?.querySelector('.fail-head')?.textContent ?? '',
        diag: [...(p?.querySelectorAll('.diag') ?? [])].map((li) => li.textContent),
        gos: [...(p?.querySelectorAll('[data-testid^=diag-go-]') ?? [])].map((b) => b.getAttribute('data-testid')),
        beat: window.__game.beat(),
        tlFail: document.querySelector('[data-testid=tl-head-20]')?.className ?? '',
      };
    });
    await shot(page, '10-D6-대조군-막내21박-실패원인-pixel7', '대조군 main-late-maknae: 20박에서 멈추고 누가(막내)·몇 박(21박 예약, 마감 20박)·무엇을 고칠지 표시');
    const okPanel = info.panel && /막내/.test(info.head) && /20박/.test(info.head) && info.diag.some((d) => /21박/.test(d) && /마감 20박/.test(d)) && info.diag.some((d) => /고칠 것/.test(d));
    record(
      'D6-7',
      '실패 원인 패널: 배우·박·고칠 것 표시',
      env,
      okPanel ? 'PASS' : 'FAIL',
      `멈춘 박 ${info.beat}, 제목 "${info.h2}", 머리 "${info.head.trim()}", 원인/고칠 것 ${info.diag.length}줄: ${info.diag.map((d) => `「${d.trim()}」`).join(' ')}`,
    );
    // 'N박 보기' → 그 배우·그 박 계획이 바로 열림
    const go = info.gos.find((x) => x === 'diag-go-21') ?? info.gos[0];
    if (go) {
      await page.tap(`[data-testid=${go}]`);
      await settle(page);
      const ui = await g(page, () => ({ ...window.__game.ui(), entry: document.querySelector('[data-testid=entry-line]')?.textContent ?? '' }));
      record(
        'D6-8',
        "'N박 보기' → 그 배우의 그 박 계획 열기",
        env,
        ui.selectedActor === 'maknae' && ui.planBeat === Number(go.split('-').pop()) ? 'PASS' : 'FAIL',
        `${go} 탭 → 선택 ${ui.selectedActor}, 계획 박 ${ui.planBeat}, 예약 줄 "${ui.entry.trim()}"`,
      );
    } else record('D6-8', "'N박 보기' 버튼", env, 'FAIL', '버튼 없음');
  } catch (e) {
    record('D6-x2', '실패 패널 확인 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** 실패 패널 읽기(제목·머리·메시지·원인/고칠 것·N박 보기 버튼·세부 자세·판정 막대) */
const readFailPanel = (page) =>
  g(page, () => {
    const p = document.querySelector('[data-testid=fail-panel]');
    const r = p?.getBoundingClientRect();
    return {
      panel: !!p,
      h2: p?.querySelector('h2')?.textContent ?? '',
      heads: [...(p?.querySelectorAll('.fail-head') ?? [])].map((x) => x.textContent.trim()),
      msgs: [...(p?.querySelectorAll('.msg') ?? [])].map((x) => x.textContent.trim()),
      diag: [...(p?.querySelectorAll('.diag') ?? [])].map((li) => ({
        kind: li.classList.contains('cause') ? '원인' : '고칠 것',
        text: li.querySelector('.dtext')?.textContent?.trim() ?? li.textContent.trim(),
        go: li.querySelector('[data-testid^=diag-go-]')?.getAttribute('data-testid') ?? null,
      })),
      inView: !!r && r.top >= 0 && r.bottom <= innerHeight + 1,
      pressedQ: [...document.querySelectorAll('.inspect-bar [aria-pressed=true]')].map((x) => x.textContent.trim()),
      judge: [...document.querySelectorAll('[data-testid=judge-line] [data-cue]')].map((x) => `${x.getAttribute('data-cue')}:${x.textContent.trim()}`),
      // 5단계(O-12): 판정 막대 hold 항목의 data-moved("1" = 빈 박에 움직임, "0" = 멈춘 채 틀린 자세)
      holdItems: [...document.querySelectorAll('[data-testid=judge-line] [data-cue=hold]')].map((x) => ({ moved: x.getAttribute('data-moved'), text: x.textContent.trim() })),
      beat: window.__game.beat(),
    };
  });
const diagStr = (info) => info.diag.map((d) => `${d.kind}「${d.text}」${d.go ? `[${d.go.replace('diag-go-', '')}박 보기]` : ''}`).join(' ');

/** R-5.10 STILL_BOUND: 역할 소품을 쥔 배우는 출구로 못 나감 — 거부 사유가 화면에 보이는가 */
async function scenarioBound() {
  console.log('\n[R-5.10] 교대 전 퇴장(STILL_BOUND) — Pixel 7');
  const env = envLabel(PIXEL7);
  let { ctx, page } = await openPage(PIXEL7, 'bound');
  // 알림(#toast)과 예약 줄의 확인 문구(.flash)를 따로 읽는다 — 새 예약이 생기면 .flash 가 '✓ N박 …'으로 바뀐다
  const toastOnly = () => g(page, () => document.getElementById('toast')?.textContent?.trim() ?? '');
  const flashOnly = () => g(page, () => document.querySelector('.flash')?.textContent?.trim() ?? '');
  const clearToast = () =>
    g(page, () => {
      const t = document.getElementById('toast');
      if (t) {
        t.textContent = '';
        t.classList.remove('show'); // 글자만 비우고 'show' 를 남기면 빈 알림 상자가 스크린샷에 찍힌다
      }
    });
  let stage = 'N-2';
  try {
    // (N-2) 계획에 든 교대 전 퇴장 예약(main-no-handover = A 에서 8박 교대만 뺌, 11박 트랩) → 행동 바·타임라인 표시 → 'N박 교대로'로 해소
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-no-handover').plan));
    await settle(page);
    const iss = await g(page, () => window.__game.schedule(11, 'maknae', window.__game.plan().entries.find((e) => e.beat === 11 && e.actor === 'maknae').action));
    if ((await g(page, () => window.__game.ui().selectedActor)) !== 'maknae') await page.tap('[data-testid=portrait-maknae]');
    await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
    while ((await g(page, () => window.__game.ui().planBeat)) < 11) {
      await page.tap('[data-testid=btn-planbeat-next]');
      await sleep(50);
    }
    await settle(page);
    const sb = await g(page, () => {
      const e = document.querySelector('[data-testid=still-bound]');
      const r = e?.getBoundingClientRect();
      const tl = document.querySelector('[data-testid=tl-maknae-11]');
      return {
        text: e?.textContent?.trim() ?? null,
        inView: !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight,
        go: e?.querySelector('[data-testid^=still-bound-go-]')?.getAttribute('data-testid') ?? null,
        tl: tl?.textContent ?? null,
        tlLabel: tl?.getAttribute('aria-label') ?? null,
        mini: document.querySelector('[data-testid=mini-grid]')?.getAttribute('aria-label') ?? null,
      };
    });
    await shot(page, '20-N2-교대전퇴장-거부표시-pixel7', "교대 없이 11박 트랩 예약(main-no-handover): 행동 바 '🔒 턱 역할을 쥔 채 퇴장 불가 — 먼저 8박(●)에 교대' + [8박 교대로], 타임라인 11박 🔒⚠");
    let fixed = null;
    if (sb.go) {
      await page.tap(`[data-testid=${sb.go}]`);
      await waitGame(page, () => window.__game.ui().planBeat === 8);
      await settle(page);
      const cands = await g(page, () => [...document.querySelectorAll('.cand')].map((c) => c.textContent.trim()));
      await page.locator('.cand', { hasText: '교대' }).first().tap();
      await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 8 && e.actor === 'maknae' && e.action.type === 'handover'));
      await settle(page);
      const after = await g(page, () => ({
        tl: document.querySelector('[data-testid=tl-maknae-11]')?.textContent ?? null,
        sb: !!document.querySelector('[data-testid=still-bound]'),
      }));
      const iss2 = await g(page, () => window.__game.schedule(11, 'maknae', window.__game.plan().entries.find((e) => e.beat === 11 && e.actor === 'maknae').action));
      const o = await g(page, () => {
        const x = window.__game.outcome();
        return { success: x.success, reasons: [...new Set(x.failures.map((f) => f.reason))].join(','), susp: x.suspicionFinal, exits: x.exitBeats };
      });
      fixed = { cands, after, iss2, o };
    }
    const n2ok =
      iss.some((i) => i.reason === 'STILL_BOUND') &&
      /턱 역할을 쥔 채 퇴장 불가/.test(sb.text ?? '') &&
      /8박/.test(sb.text ?? '') &&
      sb.inView &&
      sb.go === 'still-bound-go-8' &&
      /🔒/.test(sb.tl ?? '') &&
      /⚠/.test(sb.tl ?? '') &&
      fixed &&
      fixed.iss2.length === 0 &&
      !/⚠/.test(fixed.after.tl ?? '') &&
      fixed.o.success;
    record(
      'N-2',
      '교대 전 퇴장 예약(R-5.10) → 행동 바·타임라인에 거부 사유, [N박 교대로]로 고침',
      env,
      n2ok ? 'PASS' : 'FAIL',
      `11박 예약 점검 ${iss.map((i) => `${i.reason} "${i.message}"`).join('; ') || '없음'}; 행동 바 「${sb.text}」(화면 안 ${sb.inView}, 버튼 ${sb.go}); 타임라인 11박 "${sb.tl}"` +
        (fixed
          ? `; [8박 교대로] → 계획 박 8, 후보 [${fixed.cands.join(' | ')}] → '교대' → 11박 "${fixed.after.tl}", 점검 ${fixed.iss2.length}건, 결과 ${fixed.o.success ? '성공' : '실패'}(의심 ${fixed.o.susp}, 퇴장 ${Object.values(fixed.o.exits).join('/')})`
          : ''),
    );

    // (N-5) 교대 없이 재생 → 실패 패널에 '11박 막내 퇴장 거부' 원인과 8박 교대 처방
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-no-handover').plan));
    await g(page, () => window.__game.select(null));
    await settle(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.tap('[data-testid=btn-speed-4]');
    await page.tap('[data-testid=btn-play]');
    await page.waitForSelector('[data-testid=fail-panel], [data-testid=result]', { timeout: 60000 });
    await settle(page);
    const fp = await readFailPanel(page);
    const n5ok =
      fp.panel &&
      fp.heads.some((h) => /막내/.test(h) && /20박/.test(h)) &&
      fp.diag.some((d) => d.kind === '원인' && /11박/.test(d.text) && /막내/.test(d.text) && /역할을 쥔 채 퇴장 불가/.test(d.text) && d.go === 'diag-go-11') &&
      fp.diag.some((d) => d.go === 'diag-go-8');
    record(
      'N-5',
      '교대 없이 나가기(main-no-handover) 실패 패널: 퇴장 거부 원인·교대할 박',
      env,
      n5ok ? 'PASS' : 'FAIL',
      `멈춘 박 ${fp.beat}, 머리 「${fp.heads.join(' / ')}」; ${diagStr(fp)}`,
    );

    // (N-3) 화면 조작으로 교대 전에 트랩 예약 시도: 1박 통로 칸 탭(이동) → 2박 트랩 탭 / 막내를 트랩으로 드래그
    //  새 문맥에서 시작(앞 페이지가 떠날 때 남긴 저장이 섞이지 않게)
    await closePage(ctx, page);
    ({ ctx, page } = await openPage(PIXEL7, 'bound2'));
    await fresh(page);
    await page.tap('[data-testid=stage-main]');
    await page.waitForSelector('[data-testid=briefing]');
    await page.tap('[data-testid=btn-briefing-start]');
    await settle(page);
    stage = 'N-3 막내 선택';
    await page.tap('[data-testid=portrait-maknae]');
    await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
    stage = 'N-3 1박 통로 칸 탭';
    await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 2 } });
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 1 && e.actor === 'maknae' && e.action.type === 'move'));
    stage = 'N-3 계획 박 2';
    await waitGame(page, () => window.__game.ui().planBeat === 2);
    await settle(page);
    const isTarget = await g(page, () => (window.__game.targets() ?? []).some((t) => t.kind === 'exit'));
    const flashBefore = await flashOnly();
    await clearToast();
    await tapTarget(page, { kind: 'exit', exitId: 'trap' });
    await sleep(250);
    const tapMsg = await toastOnly();
    const flashTap = await flashOnly();
    const pTap = await planList(page);
    await shot(page, '21-N3-교대전-트랩탭-pixel7', "교대 전(턱 역할을 쥔 채) 2박에 트랩을 탭한 직후 — 예약 없이 「갈 수 없음: 🔒 턱 역할을 쥔 채 퇴장 불가 — 4박(●)에 교대한 뒤 퇴장」 알림(결함 F4 수정 확인)");
    const tapBad = pTap.filter((e) => e.beat === 2 && e.actor === 'maknae');
    // 드래그: 2박 예약을 지우고 막내 아이콘을 트랩 문으로 끌어 놓기
    await g(page, () => {
      window.__game.schedule(2, 'maknae', null);
      window.__game.select('maknae');
      window.__game.planBeat(2);
    });
    await settle(page);
    const cdp = await ctx.newCDPSession(page);
    const touchDrag = async (a, b, path = null) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
      const pts = path ?? Array.from({ length: 12 }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / 12, y: a.y + ((b.y - a.y) * (i + 1)) / 12 }));
      for (const p of pts) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y }] });
        await sleep(16);
      }
      await sleep(80);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(300);
    };
    const a = await g(page, () => window.__game.point({ kind: 'actor', actorId: 'maknae' }));
    const b = await g(page, () => window.__game.point({ kind: 'exit', exitId: 'trap' }));
    const c23 = await g(page, () => window.__game.point({ kind: 'cell', cell: { r: 2, c: 3 } }));
    await clearToast();
    await touchDrag(a, b);
    const dragMsg = await toastOnly();
    const flashDrag = await flashOnly();
    const pDrag = await planList(page);
    const dragBad = pDrag.filter((e) => e.beat === 2 && e.actor === 'maknae');
    const n3ok =
      !isTarget &&
      !tapBad.length &&
      /역할을 쥔 채 퇴장 불가/.test(tapMsg) &&
      /교대한 뒤 퇴장|먼저 \d+박/.test(tapMsg) &&
      !dragBad.length &&
      /역할을 쥔 채 퇴장 불가/.test(dragMsg) &&
      !/✓ 2박/.test(flashTap) &&
      !/✓ 2박/.test(flashDrag);
    record(
      'N-3',
      '교대 전에 트랩을 탭·드래그 → 거부 사유 문구, 엉뚱한 예약 없음(결함 F4 회귀)',
      env,
      n3ok ? 'PASS' : 'FAIL',
      `1박 통로 이동 예약 뒤 2박: 트랩 후보 ${isTarget ? '있음' : '없음'}; 트랩 탭 → 알림 「${tapMsg || '없음'}」, 2박 계획 [${shortPlan(tapBad) || '없음'}], 예약 줄 「${flashTap || flashBefore || '-'}」; ` +
        `막내→트랩 드래그 → 알림 「${dragMsg || '없음'}」, 2박 계획 [${shortPlan(dragBad) || '없음'}], 예약 줄 「${flashDrag || '(확인 문구 사라짐 — 새 예약 없음)'}」` +
        (tapBad.length || dragBad.length
          ? ` — 트랩 문(${Math.round(b.x)},${Math.round(b.y)})이 후보 칸 3레일·4열 중심(${Math.round(c23.x)},${Math.round(c23.y)})에서 ${Math.round(Math.hypot(b.x - c23.x, b.y - c23.y))}px, 출구가 후보가 아닌데 가장 가까운 후보 칸으로 스냅·드롭됨(F4 재발, src/ui/play.ts·backstage.ts resolvePointer)`
          : ''),
    );

    // (N-3b) 드래그 일반화: 막내를 다른 배우(둘째) 아이콘·제자리에 놓으면 예약 없음(앞의 것은 사유 알림, 뒤의 것은 조용히 취소)
    stage = 'N-3b';
    const resetBeat1 = async () => {
      await g(page, () => {
        window.__game.setPlan({ levelId: 'main', entries: [] });
        window.__game.select('maknae');
        window.__game.planBeat(1);
      });
      await settle(page);
      await clearToast();
    };
    await resetBeat1();
    const pm = await g(page, () => window.__game.point({ kind: 'actor', actorId: 'maknae' }));
    const pd = await g(page, () => window.__game.point({ kind: 'actor', actorId: 'dul' }));
    await touchDrag(pm, pd);
    const onDul = { msg: await toastOnly(), plan: await planList(page) };
    await resetBeat1();
    const pm2 = await g(page, () => window.__game.point({ kind: 'actor', actorId: 'maknae' }));
    // 손가락이 조금 움직였다가(드래그로 인식) 제자리로 돌아와 놓음
    await touchDrag(pm2, pm2, [[6, 0], [14, 0], [22, 4], [12, 2], [2, 1], [0, 0]].map(([dx, dy]) => ({ x: pm2.x + dx, y: pm2.y + dy })));
    const onSelf = { msg: await toastOnly(), plan: await planList(page) };
    record(
      'N-3b',
      '드래그 일반화: 막내를 둘째 아이콘에 놓기 → 사유 알림·예약 없음 / 제자리에 놓기 → 취소·예약 없음',
      env,
      onDul.plan.length === 0 && /놓을 수 없음/.test(onDul.msg) && onSelf.plan.length === 0 ? 'PASS' : 'FAIL',
      `1박, 막내→둘째 아이콘: 알림 「${onDul.msg || '없음'}」, 계획 ${onDul.plan.length}건${onDul.plan.length ? ` [${shortPlan(onDul.plan)}]` : ''}; 막내 끌었다 제자리: 알림 「${onSelf.msg || '없음'}」, 계획 ${onSelf.plan.length}건${onSelf.plan.length ? ` [${shortPlan(onSelf.plan)}]` : ''}`,
    );

    // (N-8) 교대 실패 처방(R-12.6 연결 장치 마스크, 5단계 O-9 꼬리 세 갈래):
    //   a 못 없는 집게(A 에서 2박 못 고정만 뺌) → '연결 안 된 …' / b 바퀴가 멈춘 집게(main-frozen-jaw) → '바퀴가 멈춘 …'
    //   c 가동 중인 집게(main-wrong-phase, 턱 바퀴 위상만 틀림) → '가동 중인 …' — 바퀴 주기·위상·장치 자리 확인
    // (N-8b, O-9 회귀) c + 6박 막내 예비 턱 부채(연결 안 함, 3레일·1열): 꼬리가 예비 부채를 짚지 않고 처방에 '못·캠' 이 없어야 함
    stage = 'N-8';
    await g(page, () => window.__game.load('main'));
    const fixRows = [];
    for (const which of ['nonail', 'frozen', 'wrong', 'wrongfan']) {
      stage = `N-8 ${which}`;
      await g(
        page,
        (which) => {
          const sol = (id) => window.__game.solutions().find((s) => s.id === id).plan;
          if (which === 'nonail') {
            const p = sol('main-A');
            p.entries = p.entries.filter((e) => !(e.beat === 2 && e.actor === 'maknae'));
            window.__game.setPlan(p);
          } else if (which === 'frozen') window.__game.setPlan(sol('main-frozen-jaw'));
          else if (which === 'wrong') window.__game.setPlan(sol('main-wrong-phase'));
          else {
            const p = sol('main-wrong-phase');
            p.entries.push({ beat: 6, actor: 'maknae', action: { type: 'install', tool: 'jawFan', cell: { r: 2, c: 0 } } });
            window.__game.setPlan(p);
          }
          window.__game.select(null);
          window.__game.goto(19);
        },
        which,
      );
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      await page.tap('[data-testid=btn-step]');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
      await settle(page);
      const fp2 = await readFailPanel(page);
      const h8 = await g(page, () => window.__game.report(8)?.handovers?.[0] ?? null);
      const fan6 = await g(page, () => window.__game.report(6)?.actions.find((a) => a.actorId === 'maknae' && a.action.type === 'install' && a.action.tool === 'jawFan') ?? null);
      if (which === 'nonail') await shot(page, '25-N8-교대실패-못없는집게-처방-pixel7', "못을 걸지 않은 집게: 8박 교대 실패 원인 '연결 안 된 빨래집게(장치로 치지 않음)', 고칠 것 '교대 전 빈 박에 못·캠으로 바퀴에 연결' [7박 보기]");
      if (which === 'wrongfan') await shot(page, '28-N8b-교대실패-가동중집게-위상처방-pixel7', "(O-9) 잘못된 위상 + 6박 예비 턱 부채: 8박 교대 실패 원인 꼬리 '가동 중인 빨래집게(2레일·1열) — 바퀴 주기·위상·장치 자리 확인'(예비 부채는 짚지 않음), 고칠 것 '바퀴 주기·위상(조정)이나 장치 자리를 확인' [7박 보기]");
      let go7 = null;
      if (fp2.diag.some((d) => d.go === 'diag-go-7')) {
        await page.locator('[data-testid=diag-go-7]').first().tap();
        await settle(page);
        go7 = await g(page, () => window.__game.ui());
      }
      fixRows.push({ which, fp: fp2, h8, go7, fan6 });
    }
    const [nn, fz, wp, wf] = fixRows;
    const cause8 = (r) => r.fp.diag.find((d) => d.kind === '원인' && /8박 막내 교대 실패/.test(d.text) && d.go === 'diag-go-8') ?? null;
    const fix7 = (r) => r.fp.diag.find((d) => d.kind === '고칠 것' && d.go === 'diag-go-7') ?? null;
    const go7ok = (r) => r.go7?.selectedActor === 'maknae' && r.go7?.planBeat === 7;
    const nnOk =
      nn.h8 && !nn.h8.ok && Math.max(...nn.h8.deviceIoU) === 0 &&
      /연결 안 된 빨래집게\(2레일·1열\)\(장치로 치지 않음\) — 못·캠 연결/.test(cause8(nn)?.text ?? '') &&
      /신호가 없어 장치로 치지 않음/.test(fix7(nn)?.text ?? '') && /못·캠으로 바퀴에 연결/.test(fix7(nn)?.text ?? '') &&
      go7ok(nn);
    const fzOk =
      fz.h8 && !fz.h8.ok &&
      /바퀴가 멈춘 빨래집게\(2레일·1열\) — 바퀴 가동\(다음 박부터 효력\)/.test(cause8(fz)?.text ?? '') &&
      /바퀴가 멈춰 있음/.test(fix7(fz)?.text ?? '') && /가동/.test(fix7(fz)?.text ?? '') && /다음 박부터 효력/.test(fix7(fz)?.text ?? '') &&
      go7ok(fz);
    // c: 계약 문자열 그대로(엔진 stuckDeviceHint) — 꼬리 앞부분은 현재 엔진 출력 형식 'q1 IoU 0.13 < 0.80'
    const C_TAIL = '턱: 장치 그림자 q1 IoU 0.13 < 0.80 · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열) — 바퀴 주기·위상·장치 자리 확인';
    const cOk = (r) =>
      r.h8 && !r.h8.ok && r.h8.reason === C_TAIL &&
      (cause8(r)?.text ?? '').includes(C_TAIL) &&
      !/연결 안 된|턱 부채|못·캠/.test(cause8(r)?.text ?? '') &&
      /교대 전 박에 빨래집게\(2레일·1열\)의 바퀴 주기·위상\(조정\)이나 장치 자리를 확인 — 목표 윤곽과 겹치게/.test(fix7(r)?.text ?? '') &&
      !r.fp.diag.some((d) => /못·캠/.test(d.text)) &&
      go7ok(r);
    const wpOk = cOk(wp) && !wp.fan6;
    const wfOk = cOk(wf) && wf.fan6?.ok === true;
    const fixStr = (r, name) =>
      `${name}: ${r.fp.beat}박 멈춤, 8박 교대 장치 IoU ${r.h8 ? r.h8.deviceIoU.map(fix2).join('/') : '-'}${r.fan6 ? `(6박 예비 턱 부채 설치 ${r.fan6.ok ? 'ok' : r.fan6.reason})` : ''}; ${diagStr({ diag: r.fp.diag.filter((d) => /교대/.test(d.text)) })}; [7박 보기] → ${r.go7 ? `${r.go7.selectedActor}·계획 박 ${r.go7.planBeat}` : '버튼 없음'}`;
    record(
      'N-8',
      '교대 실패 처방(R-12.6·O-9 세 갈래): a 못 없는 집게 → 연결 안 됨·못·캠 연결 / b 멈춘 바퀴 → 바퀴 가동 / c 가동 중(잘못된 위상) → 주기·위상·장치 자리, 모두 [7박 보기]',
      env,
      nnOk && fzOk && wpOk ? 'PASS' : 'FAIL',
      `a ${fixStr(nn, 'A − 2박 못')} / b ${fixStr(fz, 'main-frozen-jaw')} / c ${fixStr(wp, 'main-wrong-phase')}`,
    );
    record(
      'N-8b',
      "(O-9 회귀) 잘못된 위상 + 6박 예비 턱 부채 → 사유 꼬리 '가동 중인 빨래집게(2레일·1열)', 예비 '턱 부채'·'못·캠' 처방 없음",
      env,
      wfOk ? 'PASS' : 'FAIL',
      `${fixStr(wf, 'main-wrong-phase + 6박 막내 턱 부채 3레일·1열(연결 안 함)')}; 엔진 사유 「${wf.h8?.reason ?? '-'}」(예비 부채가 없는 c 와 ${wf.h8?.reason === wp.h8?.reason ? '글자까지 같음' : '다름'})`,
    );
  } catch (e) {
    record('N-x', '교대 전 퇴장 확인 중 예외', env, 'FAIL', `[${stage}] ${String(e.message).split('\n')[0]}`);
  } finally {
    await closePage(ctx, page);
  }
}

/** R-7.4b 걸쇠 유지 실패 대조군(main-double-yawn) 재생 → 실패 패널에 박·배우·'제자리' 원인 */
async function scenarioHold() {
  console.log('\n[R-7.4b] 걸쇠 유지 실패 대조군 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'hold');
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-double-yawn').plan));
    await settle(page);
    const t0 = Date.now();
    await page.tap('[data-testid=btn-speed-4]');
    await page.tap('[data-testid=btn-play]');
    await page.waitForSelector('[data-testid=fail-panel], [data-testid=result]', { timeout: 90000 });
    await settle(page);
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    const fp = await readFailPanel(page);
    const rep = await g(page, () => window.__game.report(46));
    const hold = rep?.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'jaw');
    // 4단계(R-7.4b 잠금 전 확장): 잠금 전 42박도 턱 걸쇠 유지 실패 +4(실패 기록 없음), 끝까지 판정하면 의심 116(POST_EXIT_CUE + SUSPICION)
    const rep42 = await g(page, () => window.__game.report(42));
    const out = await g(page, () => {
      const o = window.__game.outcome();
      return { susp: o.suspicionFinal, reasons: [...new Set(o.failures.map((f) => f.reason))].sort().join(','), first: o.failures[0] ? `${o.failures[0].beat}박 ${o.failures[0].reason}` : '-' };
    });
    const pre42ok = rep42 && rep42.errorAdded === 4 && rep42.failures.length === 0 && rep42.cueChecks.some((c) => c.kind === 'hold' && c.roleId === 'jaw' && !c.ok);
    await shot(page, '22-N4-걸쇠유지실패-46박-pixel7', "대조군 main-double-yawn(턱 바퀴 주기 2): 잠금 뒤 46박(턱 빈 박) 턱이 '제자리'를 못 지킴 — 원인 3박 막내 바퀴 주기, 세부 자세 2/4(q1)");
    // '3박 보기' → 막내·3박 계획(조정)이 열림
    let go3 = null;
    if (fp.diag.some((d) => d.go === 'diag-go-3')) {
      await page.locator('[data-testid=diag-go-3]').first().tap();
      await settle(page);
      go3 = await g(page, () => ({ ...window.__game.ui(), entry: document.querySelector('[data-testid=entry-line]')?.textContent?.trim() ?? '' }));
    }
    const ok =
      fp.panel &&
      fp.beat === 46 &&
      /46박/.test(fp.h2) &&
      fp.msgs.some((m) => /46박\(턱 빈 박\)/.test(m) && /제자리/.test(m)) &&
      fp.diag.some((d) => d.kind === '원인' && /46박/.test(d.text) && /제자리/.test(d.text) && d.go === 'diag-go-46') &&
      fp.diag.some((d) => /3박 막내/.test(d.text) && /주기 2/.test(d.text)) &&
      fp.pressedQ.includes('2/4') &&
      fp.judge.some((j) => /^hold:✕/.test(j) && /턱 제자리/.test(j)) &&
      // 5단계(O-12): 46박은 집게가 그 박에 움직였다(moved=true) → 예전 문구 '엉뚱한 박에 움직임'·'빈 박(○)엔 멈춰 있어야 함', data-moved="1"
      fp.holdItems.some((h) => h.moved === '1' && /턱 제자리/.test(h.text) && /빈 박\(○\)엔 멈춰 있어야 함/.test(h.text)) &&
      !fp.holdItems.some((h) => h.moved === '0') &&
      fp.diag.some((d) => d.go === 'diag-go-46' && /엉뚱한 박에 움직임/.test(d.text)) &&
      fp.msgs.some((m) => /엉뚱한 박에 움직이는 턱 장치의 주기·위상·못을 확인하세요/.test(m)) &&
      hold && !hold.ok && hold.ious.length === 4 && hold.moved === true &&
      go3?.selectedActor === 'maknae' && go3?.planBeat === 3 &&
      pre42ok && out.susp === 116 && out.reasons === 'POST_EXIT_CUE,SUSPICION' && out.first === '46박 POST_EXIT_CUE';
    record(
      'N-4',
      '걸쇠 유지 실패 대조군(main-double-yawn) → 실패 패널에 배우·박·제자리 원인',
      env,
      ok ? 'PASS' : 'FAIL',
      `4× 재생 ${sec}초 → ${fp.beat}박 멈춤 「${fp.h2}」 머리 「${fp.heads.join(' / ')}」 메시지 「${fp.msgs.join(' / ')}」; ${diagStr(fp)}; 세부 자세 ${fp.pressedQ.join(',')} 자동 선택; 판정 막대 ${fp.judge.join(' · ')}; ` +
        `46박 hold 큐 ious(q0~q3) ${hold ? hold.ious.map(fix2).join('/') : '-'}·moved ${hold?.moved}, 판정 막대 data-moved ${fp.holdItems.map((h) => h.moved).join(',') || '-'}; [3박 보기] → 선택 ${go3?.selectedActor} · 계획 박 ${go3?.planBeat} · 예약 줄 "${go3?.entry ?? ''}"; ` +
        `잠금 전 42박 오차 +${rep42?.errorAdded ?? '-'}·실패 기록 ${rep42?.failures.length ?? '-'}건(hold 턱 ${rep42?.cueChecks.find((c) => c.kind === 'hold')?.ious.map(fix2).join('/') ?? '-'}); 끝까지 판정 의심 ${out.susp}, 사유 ${out.reasons}, 첫 실패 ${out.first}`,
    );
  } catch (e) {
    record('N-4', '걸쇠 유지 실패 패널 확인 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * N-6 (R-7.4b 4단계 확장): 잠금 전 빈 박에 창 안 장치가 움직이면 걸쇠 유지 검사 — 실패는 +4 만(POST_EXIT_CUE 아님).
 * main-early-double-yawn 6박(턱), main-flap-wing 12박(날개)을 '한 박'으로 진행해 판정 막대·타임라인 머리 칸·미니 타임라인을 읽는다.
 */
async function scenarioPreLockHold() {
  console.log('\n[R-7.4b 확장] 잠금 전 걸쇠 유지 실패 +4 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'prelock');
  const rows = [];
  try {
    await fresh(page);
    const CASES = [
      { sol: 'main-early-double-yawn', beat: 6, role: '턱', roleId: 'jaw', susp: 28 },
      { sol: 'main-flap-wing', beat: 12, role: '날개', roleId: 'wing', susp: 56 },
    ];
    for (const c of CASES) {
      await g(page, () => window.__game.load('main'));
      await g(page, (id) => window.__game.setPlan(window.__game.solutions().find((s) => s.id === id).plan), c.sol);
      await g(page, (n) => window.__game.goto(n), c.beat - 1);
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      await page.tap('[data-testid=btn-step]');
      await waitGame(page, (n) => window.__game.beat() === n, c.beat);
      await sleep(400); // 한 박 애니메이션 뒤 정지 장면
      const ui = await g(page, (n) => {
        const hd = document.querySelector(`[data-testid=tl-head-${n}]`);
        const mini = document.querySelector('[data-testid=mini-grid]');
        const miniCell = [...(mini?.querySelectorAll('[title]') ?? [])].find((x) => x.getAttribute('title').startsWith(`${n}박 `));
        return {
          judge: [...document.querySelectorAll('[data-testid=judge-line] .j-item')].map((x) => ({ cue: x.getAttribute('data-cue'), moved: x.getAttribute('data-moved'), text: x.textContent.trim(), title: x.getAttribute('title') ?? '' })),
          judgeAll: document.querySelector('[data-testid=judge-line]')?.textContent ?? '',
          headLabel: hd?.getAttribute('aria-label') ?? '',
          headTitle: hd?.getAttribute('title') ?? '',
          headText: hd?.textContent ?? '',
          miniLabel: mini?.getAttribute('aria-label') ?? '',
          miniTitle: miniCell?.getAttribute('title') ?? '',
          failPanel: !!document.querySelector('[data-testid=fail-panel]'),
          gauge: document.querySelector('[data-testid=gauge]')?.textContent?.trim() ?? '',
        };
      }, c.beat);
      const rep = await g(page, (n) => window.__game.report(n), c.beat);
      const locked = await g(page, () => window.__game.state().locked);
      const hold = rep.cueChecks.find((x) => x.kind === 'hold' && x.roleId === c.roleId);
      // 타임라인 머리 칸 탭 → 그 박 보기(가장 나쁜 세부 자세 자동 선택)
      await page.locator(`[data-testid=tl-head-${c.beat}]`).scrollIntoViewIfNeeded();
      await settle(page);
      await page.tap(`[data-testid=tl-head-${c.beat}]`).catch(() => {});
      await settle(page);
      const pressed = await g(page, () => [...document.querySelectorAll('.inspect-bar [aria-pressed=true]')].map((x) => x.textContent.trim()));
      await page.evaluate(() => window.scrollTo(0, 0));
      if (c.sol === 'main-early-double-yawn') await shot(page, '23-N6-잠금전-제자리실패-6박-pixel7', "잠금 전 6박(턱 빈 박)에 집게가 하품(main-early-double-yawn): 판정 막대 '✕ 턱 제자리 0.49 — 빈 박(○)엔 멈춰 있어야 함', 의심 +4, 실패 패널 없음");
      const o = await g(page, () => {
        const x = window.__game.outcome();
        return { success: x.success, susp: x.suspicionFinal, post: x.postExitCueFailures.length, fails: x.failures.length };
      });
      const holdItem = ui.judge.find((j) => j.cue === 'hold' && /^✕/.test(j.text));
      const noPost = (t) => !/퇴장 뒤|POST_EXIT_CUE|마지막 퇴장/.test(t);
      const ok =
        !locked &&
        rep.errorAdded === 4 &&
        rep.failures.length === 0 &&
        hold && !hold.ok && hold.ious.length === 4 &&
        holdItem && new RegExp(`${c.role} 제자리 ${fix2(Math.min(...hold.ious))} — 빈 박\\(○\\)엔 멈춰 있어야 함`).test(holdItem.text) &&
        ui.judge.some((j) => /^의심 \+4 →/.test(j.text)) &&
        new RegExp(`오차 \\+4\\(${c.role} 제자리 [0-9.]+: 빈 박에 움직임\\)`).test(ui.headLabel) &&
        /\+4/.test(ui.headText) &&
        new RegExp(`${c.beat}박 오차 \\+4: ${c.role} 제자리`).test(ui.miniLabel) &&
        !ui.failPanel &&
        noPost(ui.judgeAll) && noPost(ui.headLabel) && noPost(ui.miniLabel) &&
        pressed.includes('2/4') &&
        o.success && o.susp === c.susp && o.post === 0 && o.fails === 0 &&
        // 5단계(O-10): 오차 사건 문구는 걸쇠 유지 실패를 '제자리 실패(부위)' 로 적는다(필수 큐 실패 '부위 큐 실패' 와 구별) — 판정 막대 끝 사건 줄에도
        rep.events.some((e) => e.includes(`제자리 실패(${c.role})`)) && !rep.events.some((e) => /부위 큐 실패/.test(e)) &&
        ui.judgeAll.includes(`제자리 실패(${c.role})`) &&
        hold.moved === true && ui.judge.some((j) => j.cue === 'hold' && j.moved === '1');
      rows.push({ c, ok, ui, rep, hold, holdItem, pressed, o, locked });
    }
    record(
      'N-6',
      "잠금 전 걸쇠 유지 실패(R-7.4b 확장): 판정 막대 ✕ 제자리(data-moved=1)·의심 +4·타임라인 까닭, 오차 사건 '제자리 실패(부위)'(O-10), POST_EXIT_CUE 문구 없음",
      env,
      rows.length === 2 && rows.every((r) => r.ok) ? 'PASS' : 'FAIL',
      rows
        .map(
          (r) =>
            `${r.c.sol} ${r.c.beat}박(잠금 ${r.locked ? '뒤' : '전'}): 판정 막대 「${r.holdItem?.text ?? '없음'}」(title ${r.holdItem?.title ?? '-'}), 「${r.ui.judge.find((j) => /^의심/.test(j.text))?.text ?? '-'}」, 실패 패널 ${r.ui.failPanel ? '뜸' : '없음'}; ` +
            `타임라인 머리 "${r.ui.headText}" aria「${r.ui.headLabel}」; 미니 칸 title「${r.ui.miniTitle}」; 엔진 오차 +${r.rep.errorAdded}·실패 ${r.rep.failures.length}·hold ${r.hold ? r.hold.ious.map(fix2).join('/') : '-'}·moved ${r.hold?.moved}, 사건 「${r.rep.events.join(' / ')}」; 머리 칸 탭 → 세부 자세 ${r.pressed.join(',') || '없음'}; 끝까지 ${r.o.success ? '성공' : '실패'} 의심 ${r.o.susp}(기대 ${r.c.susp}), POST_EXIT_CUE ${r.o.post}`,
        )
        .join(' / '),
    );
  } catch (e) {
    record('N-6', '잠금 전 걸쇠 유지 표시 확인 중 예외', env, 'FAIL', `${String(e.message).split('\n')[0]} (완료 ${rows.length}/2)`);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * N-9 (O-12, 5단계): 잠금 뒤 빈 박에 '움직이지 않았는데' 제자리를 못 지킴(CueCheck.moved=false).
 * 검토관 재현 계획 = 해법 A 에서 둘째 26·27박 퇴장을 빼고 30박 꼬리 바퀴 정지·32박 재가동·34박 통로·35박 트랩.
 *   (계획에서 셈: 30박 정지는 31박부터, 32박 재가동은 33박부터 효력 → 꼬리 못(주기 2·위상 0) 31박 발화 하나가 빠져 위상이 어긋남.
 *    맏이 43박 퇴장 → 잠금, 44박은 꼬리 빈 박이고 c=0 이라 발화 없음 → 직전 자세 유지인데 그 자세가 목표와 다름)
 * 계획은 훅(__game.solutions·setPlan)으로 넣고 43박에서 '한 박' 버튼을 터치로 눌러 44박 실패 패널을 읽는다.
 */
async function scenarioStuck() {
  console.log('\n[O-12] 잠금 뒤 멈춘 채 틀린 자세(moved=false) — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'stuck');
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    const planInfo = await g(page, () => {
      const p = window.__game.solutions().find((s) => s.id === 'main-A').plan;
      p.entries = p.entries.filter((e) => !(e.actor === 'dul' && (e.beat === 26 || e.beat === 27)));
      p.entries.push(
        { beat: 30, actor: 'dul', action: { type: 'stop', wheel: 'tailWheel' } },
        { beat: 32, actor: 'dul', action: { type: 'start', wheel: 'tailWheel' } },
        { beat: 34, actor: 'dul', action: { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' } },
        { beat: 35, actor: 'dul', action: { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' } },
      );
      const ok = window.__game.setPlan(p);
      window.__game.select(null);
      window.__game.goto(43);
      return { ok, n: p.entries.length };
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page);
    await page.tap('[data-testid=btn-step]');
    await page.waitForSelector('[data-testid=fail-panel]', { timeout: 10000 });
    await settle(page);
    const fp = await readFailPanel(page);
    const eng = await g(page, () => {
      const r = window.__game.report(44);
      const o = window.__game.outcome();
      const st43 = window.__game.state();
      return {
        hold: r?.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'tail') ?? null,
        fails: r?.failures.map((f) => `${f.reason}:${f.roleId ?? ''}`) ?? [],
        events: r?.events ?? [],
        first: o.failures[0] ? `${o.failures[0].beat}박 ${o.failures[0].reason}` : '-',
        exits: o.exitBeats,
        lastExit: o.lastExitBeat,
        locked: st43?.locked,
      };
    });
    const tl44 = await g(page, () => document.querySelector('[data-testid=tl-head-44]')?.getAttribute('aria-label') ?? '');
    await shot(page, '27-N9-잠금뒤-멈춘자세-44박-pixel7', "(O-12) A + 둘째 30박 꼬리 바퀴 정지·32박 재가동·35박 퇴장: 잠금 뒤 44박(꼬리 빈 박) '움직임 없이 직전 자세와 다른 자세로 멈춰 있음' — 원인 30·32박 둘째, 고칠 것 [30박 보기]");
    const firstFix = fp.diag.find((d) => d.kind === '고칠 것') ?? null;
    let go30 = null;
    if (fp.diag.some((d) => d.go === 'diag-go-30')) {
      await page.locator('[data-testid=diag-go-30]').first().tap();
      await settle(page);
      go30 = await g(page, () => ({ ...window.__game.ui(), overlay: !!document.querySelector('[data-testid=fail-panel]') }));
    }
    const c44 = fp.diag.find((d) => d.kind === '원인' && d.go === 'diag-go-44') ?? null;
    const ok =
      planInfo.ok &&
      fp.panel && fp.beat === 44 &&
      eng.first === '44박 POST_EXIT_CUE' && eng.lastExit === 43 && eng.exits.dul === 35 &&
      eng.hold && !eng.hold.ok && eng.hold.moved === false && eng.hold.ious.length === 4 &&
      eng.events.some((e) => /제자리 실패\(꼬리\)/.test(e)) &&
      fp.msgs.some((m) => /44박\(꼬리 빈 박\)/.test(m) && /꼬리 장치가 직전 자세와 다른 자세로 멈춰 있음/.test(m) && /바퀴 정지·재가동이나 주기 변경/.test(m)) &&
      !fp.msgs.some((m) => /엉뚱한 박에 움직/.test(m)) &&
      /44박\(꼬리 빈 박\)에 꼬리 장치가 움직임 없이 직전 자세와 다른 자세로 멈춰 있음/.test(c44?.text ?? '') && /필수 박 동작이 빠짐/.test(c44?.text ?? '') &&
      fp.diag.some((d) => d.kind === '원인' && d.go === 'diag-go-30' && /30박 둘째: 꼬리 바퀴 정지/.test(d.text)) &&
      fp.diag.some((d) => d.kind === '원인' && d.go === 'diag-go-32' && /32박 둘째: 꼬리 바퀴 재가동/.test(d.text)) &&
      firstFix?.go === 'diag-go-30' && /30박 정지·32박 재가동을 빼거나 바퀴 위상을 다시 맞추기/.test(firstFix?.text ?? '') &&
      fp.holdItems.some((h) => h.moved === '0' && /꼬리 제자리/.test(h.text) && /멈춘 채 틀린 자세/.test(h.text)) &&
      /꼬리 제자리 [0-9.]+: 멈춘 채 틀린 자세/.test(tl44) &&
      go30?.selectedActor === 'dul' && go30?.planBeat === 30 && go30?.overlay === false;
    record(
      'N-9',
      "(O-12) 잠금 뒤 빈 박에 '멈춘 채 틀린 자세'(CueCheck.moved=false) → 원인 '멈춰 있음'·30·32박 둘째, 고칠 것 첫 줄 [30박 보기] → 둘째·계획 박 30",
      env,
      ok ? 'PASS' : 'FAIL',
      `계획 ${planInfo.n}개(setPlan ${planInfo.ok}) 43박 → '한 박' → ${fp.beat}박 멈춤 「${fp.h2}」 메시지 「${fp.msgs.join(' / ')}」; ${diagStr(fp)}; ` +
        `판정 막대 hold ${fp.holdItems.map((h) => `[data-moved=${h.moved}]「${h.text}」`).join(' ') || '없음'}; 타임라인 44박 머리 aria「${tl44}」; ` +
        `엔진 44박 꼬리 hold ok ${eng.hold?.ok}·moved ${eng.hold?.moved}·ious ${eng.hold ? eng.hold.ious.map(fix2).join('/') : '-'}, 사건 「${eng.events.join(' / ')}」, 첫 실패 ${eng.first}, 둘째 퇴장 ${eng.exits.dul}박·잠금 ${eng.lastExit}박; ` +
        `[30박 보기] → ${go30 ? `선택 ${go30.selectedActor}·계획 박 ${go30.planBeat}·패널 ${go30.overlay ? '남음' : '닫힘'}` : '버튼 없음'}`,
    );
  } catch (e) {
    record('N-9', '잠금 뒤 멈춘 채 틀린 자세 확인 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * 리허설 2 화면판(4단계):
 *  N-7  소개 카드 둘째 문장에 진입 방향(막내 자리 3레일·2열 → 대각선 → 통로 2레일·3열) — Pixel 7·Galaxy S9+ 에서 스크롤 없이 보이는가
 *  D3-UI-3 이동 예약 미리보기의 노출 예상 = 그 박을 실제 진행한 엔진 판정(재감사 R6: 박 끝 자세가 아니라 네 서브포즈 최대값)
 *  L-10 (O-7) 미리보기 꼬리표가 있는 동안 겹침 이름표 '관객 스크린' 숨김(세로·휴대폰 가로)
 *  D6-9 (O-1) reh2-twice 실패 패널 원인 줄 [4박 보기] → 막내 선택
 */
async function scenarioReh2() {
  console.log('\n[리허설 2] 소개 카드 진입 방향·미리보기 노출 예상·O-1·O-7');
  // N-7
  const briefRows = [];
  for (const spec of [PIXEL7, { device: 'Galaxy S9+' }]) {
    const { ctx, page } = await openPage(spec, `brief-${spec.device}`);
    try {
      await fresh(page);
      await page.tap('[data-testid=stage-rehearsal2]');
      await page.waitForSelector('[data-testid=briefing]');
      await settle(page);
      const b = await g(page, () => {
        const card = document.querySelector('[data-testid=briefing]');
        const lis = [...card.querySelectorAll('.briefing-list li')];
        const li = lis[1];
        const r = li?.getBoundingClientRect();
        const de = document.documentElement;
        return {
          h2: card.querySelector('h2')?.textContent ?? '',
          n: lis.length,
          text: li?.textContent ?? '',
          inView: !!r && r.top >= 0 && r.bottom <= innerHeight,
          rect: r ? [Math.round(r.top), Math.round(r.bottom)] : null,
          innerH: innerHeight,
          hscroll: Math.max(de.scrollWidth, document.body.scrollWidth) > innerWidth,
          level: window.__game.levelId(),
        };
      });
      if (spec === PIXEL7) await shot(page, '24-N7-리허설2-소개-진입방향-pixel7', "리허설 2 소개 카드: 둘째 문장 '막내 자리(3레일·2열)에서 곧장 대각선으로 통로(2레일·3열)에 들어가라'");
      const ok = b.level === 'rehearsal2' && /대각선/.test(b.text) && /3레일·2열/.test(b.text) && /2레일·3열/.test(b.text) && b.inView && !b.hscroll;
      briefRows.push({ spec, ok, b });
    } catch (e) {
      briefRows.push({ spec, ok: false, b: null, err: String(e.message).split('\n')[0] });
    } finally {
      await closePage(ctx, page);
    }
  }
  record(
    'N-7',
    "리허설 2 소개 카드에 진입 방향 안내('대각선', '3레일·2열' → '2레일·3열')",
    briefRows.map((r) => envLabel(r.spec)).join(' / '),
    briefRows.every((r) => r.ok) ? 'PASS' : 'FAIL',
    briefRows
      .map((r) =>
        r.b
          ? `${r.spec.device}: 「${r.b.h2}」 ${r.b.n}문장 중 둘째 「${r.b.text}」 — 화면 안 ${r.b.inView}(${r.b.rect?.join('~')}/${r.b.innerH}px, 스크롤 없이), 가로 스크롤 ${r.b.hscroll ? '있음' : '없음'}`
          : `${r.spec.device}: 예외 ${r.err}`,
      )
      .join(' / '),
  );

  // D3-UI-3 · L-10 · D6-9
  const env = envLabel(PIXEL7);
  const ghostRows = [];
  for (const spec of [PIXEL7, { device: 'Pixel 7 landscape' }]) {
    const { ctx, page } = await openPage(spec, `reh2-${spec.device}`);
    try {
      await fresh(page);
      await g(page, () => window.__game.load('rehearsal2'));
      await settle(page);
      const prevRows = [];
      for (const beat of spec === PIXEL7 ? [4, 6] : [4]) {
        await g(
          page,
          (b) => {
            window.__game.setPlan({ levelId: 'rehearsal2', entries: [] });
            window.__game.select('maknae');
            window.__game.planBeat(b);
          },
          beat,
        );
        await settle(page);
        const titleVis = () =>
          g(page, () => {
            const sp = document.querySelector('.screen-panel');
            const t = sp?.querySelector(':scope > .panel-title');
            return { ghost: sp?.getAttribute('data-ghost') ?? null, title: t ? getComputedStyle(t).display !== 'none' : null, mode: window.__game.ui().mode };
          });
        const before = await titleVis();
        await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 2 } });
        await waitGame(page, (b) => (window.__game.plan()?.entries ?? []).some((e) => e.beat === b && e.actor === 'maknae' && e.action.type === 'move'), beat);
        await settle(page);
        const line = await g(page, () => document.querySelector('[data-testid=preview-line]')?.textContent?.trim() ?? '');
        const after = await titleVis();
        if (spec === PIXEL7 && beat === 4) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await shot(page, '26-D3-리허설2-미리보기-노출예상-4박-pixel7', "리허설 2: 4박(날개 쉬는 박)에 막내를 통로로 예약하면 판정 줄 맨 앞 '미리보기 4박 끝: ◉ +10 노출 예상(막내) · … · 노출 최대 37%' — 진행 결과와 같은 값, 경고가 휴대폰 폭 안에 보임(O-8 해결)");
        }
        const eng = await g(page, (b) => {
          window.__game.goto(b);
          const r = window.__game.report(b);
          window.__game.goto(0);
          return { maxExp: r.maxExposure, exp: r.exposureAdded, err: r.errorAdded };
        }, beat);
        const m = line.match(/노출 최대 (\d+)%/);
        const shownPct = m ? Number(m[1]) : null;
        const ok =
          shownPct === Math.round(eng.maxExp * 100) &&
          (eng.exp > 0 ? new RegExp(`◉ \\+${eng.exp} 노출 예상\\(막내\\)`).test(line) : !/◉/.test(line)) &&
          (eng.err > 0 ? /△ \+4 오차 예상/.test(line) : !/오차 예상/.test(line));
        prevRows.push({ beat, line, eng, ok, before, after });
      }
      ghostRows.push({ spec, prevRows });
      if (spec === PIXEL7) {
        record(
          'D3-UI-3',
          '이동 예약 미리보기의 노출 예상 = 그 박을 진행한 엔진 판정(리허설 2 통로 진입 4박·6박)',
          env,
          prevRows.length === 2 && prevRows.every((r) => r.ok) && prevRows[0].eng.exp === 10 && prevRows[1].eng.exp === 0 ? 'PASS' : 'FAIL',
          prevRows.map((r) => `${r.beat}박 막내 → 2레일·3열: 미리보기 「${r.line}」 / 진행 결과 노출 ${r.eng.maxExp.toFixed(3)}·+${r.eng.exp}·오차 +${r.eng.err}`).join(' / '),
        );
        // D6-9 (O-1): reh2-twice 실패 패널 → 원인 줄 [4박 보기] → 막내 선택
        await g(page, () => {
          window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'reh2-twice').plan);
          window.__game.select(null);
        });
        await page.evaluate(() => window.scrollTo(0, 0));
        await settle(page);
        await page.tap('[data-testid=btn-play]');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 30000 });
        await settle(page);
        const fp = await readFailPanel(page);
        const cause4 = fp.diag.find((d) => d.kind === '원인' && d.go === 'diag-go-4');
        let ui = null;
        if (cause4) {
          await page.locator('[data-testid=diag-go-4]').first().tap();
          await settle(page);
          ui = await g(page, () => window.__game.ui());
        }
        record(
          'D6-9',
          '(O-1) 리허설 2 실패 패널 노출 원인 줄 [4박 보기] → 드러난 배우(막내) 선택',
          env,
          cause4 && /막내/.test(cause4.text) && ui?.selectedActor === 'maknae' && ui?.planBeat === 4 ? 'PASS' : 'FAIL',
          `reh2-twice ${fp.beat}박 멈춤; ${diagStr(fp)}; [4박 보기] → 선택 ${ui?.selectedActor ?? '-'} · 계획 박 ${ui?.planBeat ?? '-'}`,
        );
      }
    } catch (e) {
      record(spec === PIXEL7 ? 'D3-UI-3' : 'L-10', `리허설 2 화면판 예외(${spec.device})`, envLabel(spec), 'FAIL', String(e.message).split('\n')[0]);
    } finally {
      await closePage(ctx, page);
    }
  }
  // L-11 (O-8): 미리보기 줄의 핵심 경고('노출 최대 N%'·'◉ +10 노출 예상')가 스크롤 없이 판정 줄의 보이는 칸 안에 있는가.
  //   판정 줄은 가로로 넘치면 스크롤된다(overflow auto) — 글자는 있지만 화면 밖이면 WARN(판정·조작과 무관, 스크린 그림자로는 보임)
  const visRows = [];
  for (const spec of [PIXEL7, { device: 'Galaxy S9+' }, LAYOUTS.find((l) => l.id === 'L-4'), { device: 'Pixel 7 landscape' }, { device: 'iPad (gen 7)' }]) {
    const { ctx, page } = await openPage(spec, `prevvis-${spec.device ?? 'custom'}`);
    try {
      await fresh(page);
      await g(page, () => window.__game.load('rehearsal2'));
      await g(page, () => {
        window.__game.setPlan({ levelId: 'rehearsal2', entries: [] });
        window.__game.select('maknae');
        window.__game.planBeat(4);
      });
      await settle(page);
      await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 2 } });
      await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 4 && e.action.type === 'move'));
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      const m = await g(page, () => {
        const host = document.querySelector('[data-testid=judge-line]');
        const hb = host.getBoundingClientRect();
        const find = (needle) => {
          const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
          let n;
          while ((n = w.nextNode())) {
            const i = n.textContent.indexOf(needle);
            if (i < 0) continue;
            const r = document.createRange();
            r.setStart(n, i);
            r.setEnd(n, i + needle.length);
            const b = r.getBoundingClientRect();
            return { l: Math.round(b.left), r: Math.round(b.right), vis: b.left >= hb.left - 1 && b.right <= Math.min(hb.right, innerWidth) + 1 };
          }
          return null;
        };
        const pv = host.querySelector('[data-testid=judge-preview]');
        return {
          exp: find('노출 최대'),
          warn: find('◉ +10 노출 예상(막내)'),
          box: [Math.round(hb.left), Math.round(hb.right)],
          sw: host.scrollWidth,
          cw: host.clientWidth,
          mode: window.__game.ui().mode,
          preview: pv ? pv.textContent.trim().replace(/\s+/g, ' ') : null,
          previewBold: pv ? [...pv.querySelectorAll('.j-warn, strong, b')].map((x) => x.textContent.trim()).join(' | ') : '',
        };
      });
      visRows.push({ spec, m });
    } catch (e) {
      visRows.push({ spec, m: null, err: String(e.message).split('\n')[0] });
    } finally {
      await closePage(ctx, page);
    }
  }
  // 5단계(UX 수정): 경고를 미리보기 항목 맨 앞에 둠 → 휴대폰 4기종에서도 '◉ +10 노출 예상(막내)' 전체가 판정 줄 보이는 칸 안이어야 PASS(밖이면 FAIL).
  //   '노출 최대 37%' 는 좁은 폭에서 밖일 수 있음(UX 가 받아들인 절충 — 관측만 적음)
  const PREVIEW_WANT = /미리보기 4박 끝: ◉ \+10 노출 예상\(막내\) · 윤곽 IoU 최소 0\.99 · 노출 최대 37%/;
  const bad = visRows.filter((r) => !r.m || !r.m.warn?.vis || !r.m.preview || !PREVIEW_WANT.test(r.m.preview));
  record(
    'L-11',
    "(O-8) 미리보기 항목 맨 앞 '◉ +10 노출 예상(막내)' 이 스크롤 없이 판정 줄 안에 보이는가(리허설 2, 4박 통로 예약 직후) — 휴대폰 4기종 + iPad 세로",
    visRows.map((r) => envLabel(r.spec)).join(' / '),
    bad.length ? 'FAIL' : 'PASS',
    visRows
      .map((r) =>
        r.m
          ? `${r.spec.device ?? '360×740'}(${r.m.mode}): 판정 줄 보이는 칸 x ${r.m.box[0]}~${r.m.box[1]}(내용 ${r.m.sw}/${r.m.cw}px), '◉ +10 노출 예상(막내)' x ${r.m.warn?.l}~${r.m.warn?.r} ${r.m.warn?.vis ? '보임' : '밖(가로 스크롤해야 보임)'}, '노출 최대' x ${r.m.exp?.l}~${r.m.exp?.r} ${r.m.exp?.vis ? '보임' : '밖'}`
          : `${r.spec.device ?? '360×740'}: 예외 ${r.err}`,
      )
      .join(' / ') + (visRows[0]?.m ? `; judge-preview 「${visRows[0].m.preview}」(강조 「${visRows[0].m.previewBold}」)` : ''),
  );

  const gAll = ghostRows.flatMap((r) => r.prevRows.map((p) => ({ dev: r.spec.device, ...p })));
  record(
    'L-10',
    "(O-7) 미리보기 꼬리표가 있는 동안 겹침 이름표 '관객 스크린' 숨김 — 세로(narrow)·휴대폰 가로(land)",
    ghostRows.map((r) => envLabel(r.spec)).join(' / '),
    gAll.length >= 2 && gAll.every((p) => p.before.ghost === '0' && p.before.title === true && p.after.ghost === '1' && p.after.title === false) ? 'PASS' : 'FAIL',
    gAll.map((p) => `${p.dev} ${p.beat}박(${p.after.mode}): 예약 전 data-ghost=${p.before.ghost}·이름표 ${p.before.title ? '보임' : '숨김'} → 예약 뒤 data-ghost=${p.after.ghost}·이름표 ${p.after.title ? '보임' : '숨김'}`).join(' / '),
  );
}

/** D3·D4 화면판: 서서 달리기 노출 표시 / 날개 아래 걷기, 브라우저 엔진으로 저장 해법 전부 재판정 */
async function scenarioJudge() {
  console.log('\n[D3·D4] 노출 표시·브라우저 재판정 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'judge');
  try {
    await fresh(page);
    // D4: 각 레벨의 저장 해법(통과·대조군)을 브라우저(V8/Chromium)의 같은 엔진으로 끝까지 판정
    const rows = [];
    for (const lv of ['rehearsal1', 'rehearsal2', 'main']) {
      await g(page, (lv) => window.__game.load(lv), lv);
      const r = await g(page, () =>
        window.__game.solutions().map((s) => {
          window.__game.setPlan(s.plan);
          const o = window.__game.outcome();
          return { id: s.id, expect: s.expect, success: o.success, reasons: [...new Set(o.failures.map((f) => f.reason))].join(','), susp: o.suspicionFinal, bow: o.bowCount, exits: o.exitBeats };
        }),
      );
      rows.push(...r);
    }
    const mism = rows.filter((r) => (r.expect === 'pass') !== r.success);
    const a = rows.find((r) => r.id === 'main-A');
    const b = rows.find((r) => r.id === 'main-B');
    const wp = rows.find((r) => r.id === 'main-wrong-phase');
    const nl = rows.find((r) => r.id === 'main-no-latch');
    // 4단계 규칙(R-7.4b 잠금 전 확장·R-12.6 연결 장치 마스크)이 정한 의심 값 — Node(vitest D4·verify)와 같아야 함
    const SUSP_WANT = { 'main-A': 8, 'main-B': 12, 'main-double-yawn': 116, 'main-wrong-phase': 208, 'main-early-double-yawn': 28, 'main-flap-wing': 56 };
    const suspBad = Object.entries(SUSP_WANT).filter(([id, v]) => rows.find((r) => r.id === id)?.susp !== v);
    const suspStr = Object.keys(SUSP_WANT)
      .map((id) => {
        const r = rows.find((x) => x.id === id);
        return `${id.replace('main-', '')} ${r ? `${r.success ? '성공' : `실패(${r.reasons})`} 의심 ${r.susp}` : '없음'}`;
      })
      .join(' · ');
    record(
      'D4-UI-1',
      '브라우저 엔진으로 저장 해법 전부 재판정(통과/실패 기대, 4단계 의심 값)',
      env,
      mism.length === 0 && rows.length === 22 && suspBad.length === 0 ? 'PASS' : 'FAIL',
      `해법 ${rows.length}개(기대 22) 중 기대 불일치 ${mism.length}${mism.length ? ` [${mism.map((m) => m.id).join(', ')}]` : ''}; 의심 ${suspStr}${suspBad.length ? ` — 기대와 다름: ${suspBad.map(([id, v]) => `${id} 기대 ${v}`).join(', ')}` : ''}; ` +
        `main-A 인사 ${a?.bow} 퇴장 ${Object.values(a?.exits ?? {}).join('/')}; main-B 성공 ${b?.success} 인사 ${b?.bow} 퇴장 ${Object.values(b?.exits ?? {}).join('/')}; 잘못된 위상 ${wp?.success ? '성공' : '실패'}(${wp?.reasons}); 래치 미설치 ${nl?.success ? '성공' : '실패'}(${nl?.reasons}, 인사 ${nl?.bow})`,
    );

    // D3: 같은 배우를 곧바로 세우기(main-run-straight 9박) — 노출 표시
    await g(page, () => window.__game.load('main'));
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-run-straight').plan));
    await g(page, () => window.__game.goto(8));
    if ((await page.getAttribute('[data-testid=btn-guides]', 'aria-pressed')) !== 'true') await page.tap('[data-testid=btn-guides]');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.tap('[data-testid=btn-step]');
    await waitGame(page, () => window.__game.beat() === 9);
    await sleep(400); // 한 박 애니메이션(70ms×4) 뒤 정지 장면
    const r9 = await g(page, () => window.__game.report(9));
    const j9 = await g(page, () => document.querySelector('[data-testid=judge-line]')?.textContent ?? '');
    const gauge9 = await g(page, () => document.querySelector('[data-testid=gauge]')?.textContent ?? '');
    const tl9 = await g(page, () => document.querySelector('[data-testid=tl-head-9]')?.textContent ?? '');
    // 노출이 가장 큰 서브포즈를 세부 자세로 보기(타임라인 머리 칸 탭 = 그 박 보기)
    await page.tap('[data-testid=tl-head-9]').catch(() => {});
    await settle(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, '18-D3-곧바로세우기-9박-노출-pixel7', '곧바로 세우기(main-run-straight) 9박: 막내 머리·어깨가 용 밖으로 돌출(노출 51%), 의심 +10 → 18, 실패는 아님');
    const qExp = r9.subposes.map((s) => Math.max(0, ...Object.values(s.exposure ?? {}).map(Number).filter((x) => !Number.isNaN(x))));
    const o9 = await g(page, () => window.__game.outcome());
    record(
      'D3-UI-1',
      '곧바로 세우기: 돌출 표시·의심 증가, 즉사 아님',
      env,
      r9.exposureAdded === 10 && r9.maxExposure > 0.1 && /노출 최대/.test(j9) && /\+10/.test(j9) && o9.success ? 'PASS' : 'FAIL',
      `9박 최대 노출 ${r9.maxExposure.toFixed(3)} (서브포즈별 ${qExp.map((x) => x.toFixed(3)).join('/')}), 의심 +${r9.exposureAdded} → ${r9.suspicionAfter}; 판정 줄 「${j9.replace(/\s+/g, ' ').trim().slice(0, 90)}」; 게이지 "${gauge9.trim()}"; 타임라인 머리 "${tl9.trim()}"; 끝까지 성공 ${o9.success}(의심 ${o9.suspicionFinal})`,
    );
    // 대조: main-A 날개 아래 걷기 10·11박
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan));
    const w = await g(page, () => [10, 11, 26, 27, 42, 43].map((n) => ({ n, e: window.__game.report(n).maxExposure, add: window.__game.report(n).exposureAdded })));
    record(
      'D3-UI-2',
      '날개 아래 걷기(main-A 퇴장 박): 가려짐',
      env,
      w.every((x) => x.e <= 0.1 && x.add === 0) ? 'PASS' : 'FAIL',
      w.map((x) => `${x.n}박 ${x.e.toFixed(3)}`).join(' · ') + ' (기준 0.10 이하, 의심 증가 0)',
    );
  } catch (e) {
    record('D3-UI-x', 'D3·D4 화면판 진행 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** D5 화면판: 되감기·새로고침 계속하기·배속·잠금 */
async function scenarioD5() {
  console.log('\n[D5] 되감기·저장·배속·잠금 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'D5');
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan));
    await settle(page);
    const H = [await stateHash(page)];
    for (let k = 1; k <= 8; k++) {
      await page.tap('[data-testid=btn-step]');
      await waitGame(page, (k) => window.__game.beat() === k, k);
      H.push(await stateHash(page));
    }
    const rep8 = await g(page, () => window.__game.report(8));
    // (1) 직전 박 되감기 → 다시 8박
    await page.tap('[data-testid=btn-rewind]');
    await waitGame(page, () => window.__game.beat() === 7);
    const h7 = await stateHash(page);
    await page.tap('[data-testid=btn-step]');
    await waitGame(page, () => window.__game.beat() === 8);
    const h8 = await stateHash(page);
    const rep8b = await g(page, () => window.__game.report(8));
    record(
      'D5-UI-1',
      "8박 진행 → '되감기' 1박 → 다시 8박",
      env,
      h7 === H[7] && h8 === H[8] && hashOf(rep8) === hashOf(rep8b) ? 'PASS' : 'FAIL',
      `8박 해시 ${H[8]} → 되감은 7박 ${h7 === H[7] ? '같음' : '다름'} → 다시 8박 ${h8} (${h8 === H[8] ? '같음' : '다름'}); 8박 보고서(교대·의심 ${rep8.suspicionAfter}) ${hashOf(rep8) === hashOf(rep8b) ? '같음' : '다름'}`,
    );
    // (2) 0박까지 되감고 다시 8박
    let mism = 0;
    for (let k = 7; k >= 0; k--) {
      await page.tap('[data-testid=btn-rewind]');
      await waitGame(page, (k) => window.__game.beat() === k, k);
      if ((await stateHash(page)) !== H[k]) mism++;
    }
    for (let k = 1; k <= 8; k++) {
      await page.tap('[data-testid=btn-step]');
      await waitGame(page, (k) => window.__game.beat() === k, k);
      if ((await stateHash(page)) !== H[k]) mism++;
    }
    record('D5-UI-2', '0박까지 되감고 다시 8박(상태 해시 17개 비교)', env, mism === 0 ? 'PASS' : 'FAIL', `불일치 ${mism}/17 (0~8박 해시 ${H.slice(0, 3).join(', ')}…)`);

    // (3) 배속 4 저장 → 새로고침 → '계속하기'
    await page.tap('[data-testid=btn-speed-4]');
    await waitGame(page, () => window.__game.ui().speed === 4);
    const planBefore = await planStr(page);
    await sleep(400);
    await page.reload();
    await page.waitForSelector('[data-testid=title]');
    const contText = (await page.locator('[data-testid=btn-continue]').textContent()) ?? '';
    await page.tap('[data-testid=btn-continue]');
    await waitGame(page, () => window.__game.beat() === 8, null, 15000);
    // 훅 load 로 들어온 무대는 소개 카드를 아직 안 본 상태 → 첫 '계속하기'에서 한 번 뜬다(앱 규칙). 닫고 진행.
    const briefing = (await page.locator('[data-testid=briefing]').count()) > 0;
    if (briefing) await page.tap('[data-testid=btn-briefing-start]');
    const hr = await stateHash(page);
    const planAfter = await planStr(page);
    const spAfter = await g(page, () => window.__game.ui().speed);
    record(
      'D5-UI-3',
      "새로고침 → '계속하기' → 같은 상태",
      env,
      hr === H[8] && planAfter === planBefore && spAfter === 4 && /8박/.test(contText) ? 'PASS' : 'FAIL',
      `버튼 "${contText.replace(/\s+/g, ' ').trim()}" → 레벨 ${await g(page, () => window.__game.levelId())} ${await g(page, () => window.__game.beat())}박, 해시 ${hr === H[8] ? '같음' : '다름'}, 계획 ${planAfter === planBefore ? '같음' : '다름'}, 배속 ${spAfter}×${briefing ? ' (첫 정식 진입이라 소개 카드 1회 표시 → 닫음)' : ''}`,
    );

    // (4) 배속 재생과 한 번에 계산한 결과 비교(다른 페이지·다른 세션)
    await g(page, () => window.__game.goto(110));
    const hGoto = await stateHash(page);
    record(
      'D5-UI-4',
      '배속: 4× 연속 재생 최종 상태 = 한 번에 계산한 최종 상태',
      env,
      mainAFinalHash !== null && hGoto === mainAFinalHash ? 'PASS' : mainAFinalHash === null ? 'WARN' : 'FAIL',
      mainAFinalHash === null ? `비교 대상(D1-UI 4× 재생) 없음, goto(110) 해시 ${hGoto}` : `4× 재생(별도 페이지) ${mainAFinalHash} / goto(110) ${hGoto}`,
    );

    // (5) 마지막 퇴장(43박) 뒤 잠금
    await g(page, () => window.__game.goto(42));
    const l42 = await g(page, () => window.__game.state().locked);
    await g(page, () => window.__game.goto(46));
    await settle(page);
    const st = await g(page, () => window.__game.state());
    const p0 = await planStr(page);
    const hintIdle = await g(page, () => document.querySelector('[data-testid=action-panel]')?.textContent ?? '');
    await page.tap('[data-testid=portrait-mat]');
    await settle(page);
    const panelTxt = await g(page, () => document.querySelector('[data-testid=action-panel]')?.textContent ?? '');
    await shot(page, '11-D5-잠금-46박-pixel7', '43박 마지막 퇴장 뒤: 맏이를 골라도 "🔒 무대 입력 잠김", 관람 속도만 바꿀 수 있음');
    await page.tap('[data-testid=btn-ap-close]').catch(() => {});
    await settle(page);
    // 무대 뒤 칸 탭 → 잠김 알림, 계획 그대로
    await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 1 } }).catch(() => {});
    await sleep(150);
    const toastTxt = await g(page, () => document.getElementById('toast')?.textContent ?? '');
    const p1 = await planStr(page);
    // 계획 데이터로 직접 넣어도 엔진이 LOCKED 로 거부(예고)
    const iss = await g(page, () => window.__game.schedule(60, 'mat', { type: 'move', path: [{ r: 1, c: 1 }], gait: 'walk' }));
    await g(page, () => window.__game.schedule(60, 'mat', null));
    const p2 = await planStr(page);
    const lockOk =
      l42 === false && st.locked === true && st.lastExitBeat === 43 && /잠김/.test(hintIdle) && /잠김/.test(panelTxt) && p1 === p0 && p2 === p0 && iss.some((i) => i.reason === 'LOCKED');
    record(
      'D5-UI-5',
      '마지막 퇴장 뒤 계획 조작 불가(잠금 표시)',
      env,
      lockOk ? 'PASS' : 'FAIL',
      `42박 잠김 ${l42} / 46박 잠김 ${st.locked}(lastExitBeat ${st.lastExitBeat}); 행동 칸 "${hintIdle.trim().slice(0, 40)}"; 맏이 선택 시 "${panelTxt.match(/🔒[^]*?잠김[^—]*/)?.[0]?.trim() ?? panelTxt.trim().slice(0, 40)}"; 칸 탭 알림 "${toastTxt}"; 계획 변화 ${p1 === p0 ? '없음' : '있음'}; 훅 예약 60박 → ${iss.map((i) => i.reason).join(',') || '문제 없음'}`,
    );
  } catch (e) {
    record('D5-UI-x', 'D5 화면판 진행 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** L-*: 세로/가로 레이아웃 — 가로 스크롤·44px 미만·도면 칸 크기·첫 화면 패널 */
async function scenarioLayouts() {
  console.log('\n[L] 레이아웃');
  for (const spec of LAYOUTS) {
    const env = envLabel(spec);
    const { ctx, page, errs } = await openPage(spec, spec.id);
    const screens = [];
    try {
      await fresh(page);
      screens.push({ name: '첫 화면', m: await measure(page) });
      await page.tap('[data-testid=btn-first]');
      await page.waitForSelector('[data-testid=tutorial]');
      await settle(page);
      const vis = await panelsVisible(page);
      const bs1 = await g(page, () => window.__game.backstage());
      screens.push({ name: '리허설 1 안내', m: await measure(page) });
      // 종합 무대 진입 직후(사용자 경로: 첫 화면 → 무대 선택 '종합 무대' → 소개 카드 '시작')
      await fresh(page);
      await page.tap('[data-testid=stage-main]');
      await page.waitForSelector('[data-testid=briefing]');
      await page.tap('[data-testid=btn-briefing-start]');
      await waitGame(page, () => window.__game.levelId() === 'main' && !document.querySelector('[data-testid=briefing]'));
      await settle(page);
      const visMain = await panelsVisible(page);
      const bsMain = await g(page, () => window.__game.backstage());
      screens.push({ name: '종합 무대 진입', m: await measure(page) });
      record(
        spec.id.replace('L-', 'P-'),
        `세 패널 동시 표시 ${spec.name}(리허설 1 안내 1단계 · 종합 무대 진입 직후, 기준 ≥ ${pct(PANEL_MIN)})`,
        env,
        vis.ok && visMain.ok && !errs.length ? 'PASS' : 'FAIL',
        `안내 1단계: ${visLine(vis)} / 종합 무대 진입: ${visLine(visMain)}`,
      );
      // 종합 무대: 해법 A 12박, 둘째 선택 → 14박 '설치' 분류
      await g(page, () => window.__game.load('main'));
      await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan));
      await g(page, () => window.__game.goto(12));
      await page.tap('[data-testid=portrait-dul]');
      await waitGame(page, () => window.__game.ui().selectedActor === 'dul');
      while ((await g(page, () => window.__game.ui().planBeat)) < 14) {
        await page.tap('[data-testid=btn-planbeat-next]');
        await sleep(60);
      }
      await page.tap('[data-testid=cat-install]').catch(() => {});
      await settle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      const bs2 = await g(page, () => window.__game.backstage());
      const mSel = await measure(page);
      const visSel = await panelsVisible(page);
      screens.push({ name: '종합 무대 둘째 선택', m: mSel });
      if (spec.shot) await shot(page, spec.shot, `${spec.name}: 종합 무대 해법 A 12박, 둘째 선택 · 14박 계획`);
      if (spec.addressBar) {
        // 주소창이 나타났다 사라지는 높이 변화(−56px)를 뷰포트 크기 변경으로 모사: 도크가 화면 바닥에 붙어 있고 가로 스크롤이 없는지
        const vp = page.viewportSize();
        const rows = [];
        for (const h of [vp.height - 56, vp.height]) {
          await page.setViewportSize({ width: vp.width, height: h });
          await settle(page);
          const m = await measure(page);
          rows.push({ h, ok: Math.abs(m.dockBottom - m.innerH) <= 1 && m.scrollW <= m.innerW, m });
        }
        record(
          'I-4',
          '주소창 높이 변화 모사(뷰포트 높이 −56px → 원래대로)',
          env,
          rows.every((r) => r.ok) && !errs.length ? 'PASS' : 'FAIL',
          rows.map((r) => `높이 ${r.h}: 도크 바닥 ${r.m.dockBottom}/${r.m.innerH}, 도크 ${r.m.dockH}px, 가로 스크롤 ${r.m.scrollW > r.m.innerW ? '있음' : '없음'}`).join(' → ') + ' (실기기 주소창 동작은 미검증)',
        );
      }
      // 실패 패널(대조군 막내 21박) — 20박 직전에서 한 박
      await page.tap('[data-testid=btn-ap-close]').catch(() => {});
      await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-late-maknae').plan));
      await g(page, () => window.__game.goto(19));
      await page.tap('[data-testid=btn-step]');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
      await settle(page);
      screens.push({ name: '실패 패널', m: await measure(page) });
      // 결과 카드 — 해법 A 109 → 110
      await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan));
      await g(page, () => window.__game.goto(109));
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.tap('[data-testid=btn-step]');
      await page.waitForSelector('[data-testid=result]', { timeout: 8000 });
      await settle(page);
      screens.push({ name: '결과 카드', m: await measure(page) });

      const hscroll = screens.filter((s) => s.m.scrollW > s.m.innerW);
      const smallAll = [...new Set(screens.flatMap((s) => s.m.small))];
      const smallCount = screens.reduce((a, s) => a + s.m.small.length, 0);
      const totalCount = screens.reduce((a, s) => a + s.m.total, 0);
      const cells = [bs1, bsMain, bs2].filter(Boolean);
      const cellMin = cells.length ? Math.min(...cells.map((c) => Math.min(c.cellW, c.cellH))) : 0;
      const cellStr = (c) => (c ? `${c.cellW}×${c.cellH}` : '-');
      // FAIL: 가로 스크롤·콘솔 오류. WARN: 44px 미만 DOM 대상, 도면 칸 44px 미만(탭 스냅으로 보정). 세 패널 동시 표시는 P-* 로 따로 판정
      const verdict = hscroll.length || errs.length ? 'FAIL' : smallCount > 0 || cellMin < 44 ? 'WARN' : 'PASS';
      const dockFixed = mSel.dockPos === 'fixed' && mSel.dockH > 0;
      record(
        spec.id,
        `레이아웃 ${spec.name}`,
        env,
        verdict,
        `화면 ${screens.length}개(${screens.map((s) => s.name).join('·')}) 가로 스크롤 ${hscroll.length ? hscroll.map((s) => `${s.name} ${s.m.scrollW}>${s.m.innerW}`).join(', ') : '없음'}; ` +
          `44px 미만 DOM 터치 대상 ${smallCount}/${totalCount}${smallAll.length ? ` [${smallAll.slice(0, 6).join(', ')}${smallAll.length > 6 ? ' …' : ''}]` : ''}; ` +
          `무대 뒤 칸(안내/종합 진입/배우 선택) ${cellStr(bs1)} / ${cellStr(bsMain)} / ${cellStr(bs2)}px; ` +
          `배우 선택 시 도크 ${dockFixed ? `고정 ${mSel.dockH}/${mSel.innerH}px(${pct(mSel.dockH / mSel.innerH)})` : `흐름 안(${mSel.dockPos}, 다른 패널 위에 겹치지 않음)`}, 무대 뒤 가림 ${pct(1 - visSel.backstage)} — 보이는 비율 ${visLine(visSel)}; 콘솔 오류 ${errs.length}`,
      );
    } catch (e) {
      record(spec.id, `레이아웃 ${spec.name}`, env, 'FAIL', `예외: ${String(e.message).split('\n')[0]}`);
    } finally {
      await closePage(ctx, page);
    }
  }
}

/** I-3 키보드(태블릿 가로): 1 선택 · Space 한 박 · P 재생/정지 · Backspace 되감기 · Esc 취소 */
async function scenarioKeys() {
  console.log('\n[I-3] 키보드 — iPad Pro 11 가로');
  const spec = { device: 'iPad Pro 11 landscape' };
  const env = envLabel(spec);
  const { ctx, page } = await openPage(spec, 'keys');
  try {
    await fresh(page);
    await page.keyboard.press('Tab');
    const f0 = await g(page, () => document.activeElement?.getAttribute('data-testid'));
    await g(page, () => window.__game.load('main'));
    await settle(page);
    const ui = () => g(page, () => window.__game.ui());
    const log = [];
    await page.keyboard.press('1');
    let u = await ui();
    log.push(`1→${u.selectedActor}`);
    const sel1 = u.selectedActor === 'maknae';
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    u = await ui();
    log.push(`Esc→${u.selectedActor}`);
    const esc = u.selectedActor === null;
    await page.keyboard.press(' ');
    await waitGame(page, () => window.__game.beat() === 1);
    log.push(`Space→${await g(page, () => window.__game.beat())}박`);
    await page.keyboard.press('p');
    await waitGame(page, () => window.__game.playing() === true);
    await sleep(700);
    await page.keyboard.press('p');
    await waitGame(page, () => window.__game.playing() === false);
    const bp = await g(page, () => window.__game.beat());
    log.push(`P·P→${bp}박 정지`);
    await page.keyboard.press('Backspace');
    await waitGame(page, (bp) => window.__game.beat() === bp - 1, bp);
    log.push(`Backspace→${await g(page, () => window.__game.beat())}박`);
    record(
      'I-3',
      '키보드: Tab·1·Esc·Space·P·Backspace',
      env,
      f0 === 'btn-first' && sel1 && esc && bp >= 1 ? 'PASS' : 'FAIL',
      `첫 화면 Tab → ${f0}; ${log.join(', ')}`,
    );
  } catch (e) {
    record('I-3', '키보드', env, 'FAIL', `예외: ${String(e.message).split('\n')[0]}`);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * I-3b·I-3c 키보드(5단계) — 1280×800(데스크톱, 터치 없음)·iPad Pro 11 가로.
 *  I-3b 키보드만으로(마우스·터치·훅 조작 없이 — 훅은 계획·박·선택을 읽기만): 첫 화면 Tab → '종합 무대' Enter → 소개 카드 Esc →
 *       '1'(막내) → 문서 맨 앞에서 Tab 으로 행동 바 첫 분류 버튼까지 횟수(≤ 15) → 건너뛰기 링크(Tab 1 → Enter → 분류 버튼) →
 *       '설치' Enter → 빨래집게 Enter → 2레일·1열 후보 Enter(계획 1박 설치) → '한 박' 버튼까지 Tab → Space(1박 진행).
 *       단계마다 document.activeElement 가 BODY 가 아니어야 하고, Enter 뒤 다음 단계 버튼에 초점이 가 있어야 함(Tab 을 누르지 않고 단언).
 *       '문서 맨 앞' = body 맨 앞에 넣은 보이지 않는 측정용 버튼(검수 도구, 게임 상태와 무관)에서 Tab 을 시작.
 *  I-3c 겹침 창: 소개(자동)·메뉴·메뉴→목표 카드·내보내기·복원·실패 패널(alertdialog)·결과 — role=dialog/alertdialog·aria-modal="true",
 *       Tab 20회·Shift+Tab 4회 동안 초점이 창 안, 창이 떠 있는 동안 '1' 무시(실패 패널), Esc 로 닫힘 → 초점이 연 요소로
 *       (자동으로 뜬 소개 → 건너뛰기 링크, 메뉴 계열 → 메뉴 버튼, 한 박으로 띄운 실패 → 한 박 버튼, 마지막 박 결과 → 되감기).
 *       실패·결과 창을 띄울 계획과 박은 훅(setPlan·goto)으로 준비하고, 창은 '한 박' 버튼을 키보드(Enter)로 눌러 띄운다.
 *       안내 말풍선은 모달이 아님(role=region), 타임라인 Tab 정지는 한 칸뿐([data-testid^=tl-][tabindex="0"] 1개).
 */
async function scenarioKeyboard() {
  console.log('\n[I-3b·I-3c] 키보드 경로·겹침 창 — 1280×800 · iPad Pro 11 가로');
  const rowsB = [];
  const rowsC = [];
  for (const spec of KBD_SPECS) {
    const { ctx, page } = await openPage(spec, `kbd-${spec.name}`);
    const steps = []; // [단계, 초점 testid]
    let stage = '시작';
    try {
      const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const focusInfo = () =>
        g(page, () => {
          const a = document.activeElement;
          if (!a || a === document.body || a === document.documentElement) return { id: 'BODY', body: true, text: '', title: '' };
          const id = a.getAttribute('data-testid') || (a.id ? `#${a.id}` : `${a.tagName.toLowerCase()}${a.classList[0] ? '.' + a.classList[0] : ''}`);
          return { id, body: false, text: (a.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40), title: a.getAttribute('title') ?? '' };
        });
      const press = async (key) => {
        await page.keyboard.press(key);
        await frames();
        await sleep(40);
      };
      const tabUntil = async (pred, max, key = 'Tab') => {
        const seen = [];
        for (let i = 1; i <= max; i++) {
          await press(key);
          const f = await focusInfo();
          seen.push(f.id);
          if (pred(f)) return { n: i, f, seen };
        }
        return { n: null, f: await focusInfo(), seen };
      };
      /** 이미 그 버튼에 초점이 있으면 0회, 아니면 Tab 으로 찾아감 */
      const focusTo = async (testid, max) => {
        const f = await focusInfo();
        if (f.id === testid) return { n: 0, f, seen: [] };
        return tabUntil((x) => x.id === testid, max);
      };
      const note = async (label) => {
        const f = await focusInfo();
        steps.push([label, f.id]);
        return f;
      };
      const ui = () => g(page, () => window.__game.ui());
      const allModal = () => g(page, () => [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].map((d) => `${d.getAttribute('data-testid')}:${d.getAttribute('role')}:${d.getAttribute('aria-modal')}`));
      /** 창 하나: 역할·aria-modal·여는 순간 초점이 창 안 → Tab 20·Shift+Tab 4 가두기 → (옵션) '1' 무시 → Esc 닫기·초점 복원 */
      const dialogCheck = async (testid, wantReturn, extra = null) => {
        await page.waitForSelector(`[data-testid=${testid}]`, { timeout: 8000 });
        await frames();
        const d0 = await g(
          page,
          (t) => {
            const c = document.querySelector(`[data-testid=${t}]`);
            return { role: c.getAttribute('role'), modal: c.getAttribute('aria-modal'), focusIn: c.contains(document.activeElement) };
          },
          testid,
        );
        const inside = async () => g(page, (t) => !!document.querySelector(`[data-testid=${t}]`)?.contains(document.activeElement), testid);
        let tIn = 0;
        let sIn = 0;
        for (let i = 0; i < 20; i++) {
          await page.keyboard.press('Tab');
          if (await inside()) tIn++;
        }
        for (let i = 0; i < 4; i++) {
          await page.keyboard.press('Shift+Tab');
          if (await inside()) sIn++;
        }
        const modals = await allModal();
        const ex = extra ? await extra() : null;
        await press('Escape');
        await sleep(60);
        const after = await g(page, () => ({ overlay: document.querySelectorAll('.overlay').length }));
        const gone = !(await g(page, (t) => !!document.querySelector(`[data-testid=${t}]`), testid));
        const f = await focusInfo();
        const ok =
          d0.modal === 'true' && /^(dialog|alertdialog)$/.test(d0.role ?? '') && d0.focusIn && tIn === 20 && sIn === 4 &&
          modals.every((m) => m.endsWith(':true')) && gone && after.overlay === 0 && f.id === wantReturn && (ex === null || ex.ok);
        rowsC.push({ spec, testid, ok, d0, tIn, sIn, gone, back: f.id, wantReturn, ex });
        return ok;
      };

      // ── I-3b ──
      stage = '첫 화면';
      await fresh(page);
      const first = await tabUntil(() => true, 1);
      const toMain = await tabUntil((f) => f.id === 'stage-main', 30);
      stage = "'종합 무대' Enter";
      await press('Enter');
      await note("'종합 무대' Enter(소개 카드)");
      stage = '소개 카드(자동)';
      await dialogCheck('briefing', 'skip-action');
      await note('소개 카드 Esc');
      const tlStops = await g(page, () => document.querySelectorAll('[data-testid^=tl-][tabindex="0"]').length);
      const mode = (await ui())?.mode;
      stage = "'1' 막내";
      await press('1');
      await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
      await note("'1'(막내 선택)");
      const tlStopsSel = await g(page, () => document.querySelectorAll('[data-testid^=tl-][tabindex="0"]').length);
      // 문서 맨 앞(측정용 버튼)에서 Tab → 행동 바 첫 분류 버튼
      stage = 'Tab 횟수';
      await g(page, () => {
        const b = document.createElement('button');
        b.id = '__qa_start';
        b.type = 'button';
        b.textContent = 'qa';
        b.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
        document.body.prepend(b);
        b.focus();
      });
      const toCat = await tabUntil((f) => /^cat-/.test(f.id), 40);
      const firstTab = toCat.seen[0];
      // 건너뛰기 링크: 맨 앞에서 Tab 1 → Enter
      stage = '건너뛰기 링크';
      await g(page, () => document.getElementById('__qa_start').focus());
      await press('Tab');
      const fSkip = await focusInfo();
      const skipBox = await g(page, () => {
        const s = document.querySelector('[data-testid=skip-action]');
        const r = s?.getBoundingClientRect();
        return s ? { opacity: getComputedStyle(s).opacity, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), text: s.textContent.trim() } : null;
      });
      if (spec.shot) await shot(page, spec.shot, `${spec.name} 키보드: 종합 무대에서 '1'(막내) 뒤 문서 맨 앞 Tab 한 번 — 왼쪽 위 '행동 바로 건너뛰기' 링크(키보드 초점일 때만 보임)`);
      await press('Enter');
      const fSkipEnter = await note('건너뛰기 Enter');
      await g(page, () => document.getElementById('__qa_start')?.remove());
      // 설치 → 빨래집게 → 2레일·1열 (Enter 뒤에는 Tab 을 누르지 않고 초점을 단언)
      stage = "'설치'";
      const toInstall = await tabUntil((f) => f.id === 'cat-install', 12);
      await press('Enter');
      const fAfterCat = await note("'설치' Enter");
      stage = '빨래집게';
      let toTool = null;
      if (fAfterCat.id !== 'tool-clamp') toTool = await tabUntil((f) => f.id === 'tool-clamp', 15);
      await press('Enter');
      const fAfterTool = await note("'빨래집게' Enter");
      stage = '2레일·1열 후보';
      let fc = fAfterTool;
      let arrows = 0;
      while (!(/^cand-/.test(fc.id) && /2레일·1열/.test(`${fc.title} ${fc.text}`)) && arrows < 10) {
        await press('ArrowDown');
        arrows++;
        fc = await focusInfo();
      }
      let candTabs = 0;
      if (!(/^cand-/.test(fc.id) && /2레일·1열/.test(`${fc.title} ${fc.text}`))) {
        const r = await tabUntil((f) => /^cand-/.test(f.id) && /2레일·1열/.test(`${f.title} ${f.text}`), 20);
        candTabs = r.n ?? 20;
        fc = r.f;
      }
      const candId = fc.id;
      await press('Enter');
      const fAfterCand = await note('2레일·1열 후보 Enter');
      const planAfter = await planList(page);
      const uiAfter = await ui();
      // Space 로 1박: Space 는 초점이 다른 버튼이면 그 버튼을 누른다(UX 규칙) → '한 박' 버튼까지 Tab 후 Space
      stage = "'한 박'까지 Tab";
      const toStep = await tabUntil((f) => f.id === 'btn-step', 60);
      stage = 'Space';
      await press(' ');
      await waitGame(page, () => window.__game.beat() >= 1);
      await sleep(300);
      const beatAfter = await g(page, () => window.__game.beat());
      await note('Space(한 박)');
      const rep1 = await g(page, () => window.__game.report(1));
      const inst = rep1?.actions.find((a) => a.actorId === 'maknae' && a.action.type === 'install');
      const installs = planAfter.filter((e) => e.action.type === 'install' && e.action.tool === 'clamp');
      const bodyHits = steps.filter(([, id]) => id === 'BODY');
      const okB =
        first.f.id === 'btn-first' &&
        toCat.n !== null && toCat.n <= 15 && firstTab === 'skip-action' &&
        fSkip.id === 'skip-action' && /^cat-/.test(fSkipEnter.id) &&
        fAfterCat.id === 'tool-clamp' && /^cand-/.test(fAfterTool.id) && /^cat-/.test(fAfterCand.id) &&
        installs.length === 1 && installs[0].beat === 1 && installs[0].actor === 'maknae' && installs[0].action.cell.r === 1 && installs[0].action.cell.c === 0 &&
        planAfter.length === 1 && uiAfter.planBeat === 2 &&
        toStep.n !== null && beatAfter === 1 && inst?.ok === true &&
        bodyHits.length === 0 &&
        tlStops === 1 && tlStopsSel === 1;
      rowsB.push({
        spec, okB, first, toMain, toCat, firstTab, fSkip, skipBox, fSkipEnter, toInstall, toTool, arrows, candTabs, candId, planAfter, uiAfter, toStep, beatAfter, inst, steps: [...steps], tlStops, tlStopsSel, mode,
      });

      // ── I-3c (같은 페이지에 이어서) ──
      // 메뉴: '한 박' 버튼에서 메뉴 버튼까지 Tab → Enter
      stage = '메뉴';
      const toMenu = await focusTo('btn-menu', 60);
      if (toMenu.n === null) throw new Error('메뉴 버튼까지 Tab 으로 못 감');
      await press('Enter');
      await dialogCheck('menu', 'btn-menu');
      for (const [item, testid] of [
        ['menu-briefing', 'briefing'],
        ['menu-export', 'export-panel'],
        ['menu-restore', 'restore-panel'],
      ]) {
        stage = `메뉴 → ${item}`;
        await press('Enter'); // 초점이 메뉴 버튼에 돌아와 있어야 Enter 로 다시 열림
        await page.waitForSelector('[data-testid=menu]', { timeout: 4000 });
        const r = await tabUntil((f) => f.id === item, 20);
        if (r.n === null) throw new Error(`${item} 까지 Tab 으로 못 감`);
        await press('Enter');
        await dialogCheck(testid, 'btn-menu');
      }
      // 실패 패널(alertdialog): 대조군 main-late-maknae 19박 → 키보드로 '한 박'
      stage = '실패 패널';
      await g(page, () => {
        window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-late-maknae').plan);
        window.__game.goto(19);
      });
      await frames();
      const selBefore = (await ui()).selectedActor;
      const toStep2 = await focusTo('btn-step', 60);
      if (toStep2.n === null) throw new Error("'한 박' 버튼까지 Tab 으로 못 감(실패 패널)");
      await press('Enter');
      await dialogCheck('fail-panel', 'btn-step', async () => {
        await page.keyboard.press('1');
        await frames();
        const u = await ui();
        return { ok: u.selectedActor === selBefore, sel: `${selBefore} → ${u.selectedActor}` };
      });
      // 결과: 해법 A 109박 → 키보드로 '한 박' → 110박 결과(한 박·재생 비활성 → 되감기로 복원)
      stage = '결과';
      await g(page, () => {
        window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan);
        window.__game.goto(109);
      });
      await frames();
      const toStep3 = await focusTo('btn-step', 60);
      if (toStep3.n === null) throw new Error("'한 박' 버튼까지 Tab 으로 못 감(결과)");
      await press('Enter');
      await dialogCheck('result', 'btn-rewind');
      // 안내 말풍선: 모달 아님(role=region), 겹침 창 없음
      stage = '안내 말풍선';
      await fresh(page);
      await press('Tab');
      await press('Enter'); // 첫 Tab = '첫 리허설'
      await page.waitForSelector('[data-testid=tutorial]', { timeout: 6000 });
      const tut = await g(page, () => {
        const t = document.querySelector('[data-testid=tutorial]');
        return { role: t.getAttribute('role'), modal: t.getAttribute('aria-modal'), overlay: document.querySelectorAll('.overlay').length, level: window.__game.levelId() };
      });
      rowsC.push({ spec, testid: 'tutorial', ok: tut.role === 'region' && tut.modal === null && tut.overlay === 0 && tut.level === 'rehearsal1', tut });
    } catch (e) {
      rowsC.push({ spec, testid: `예외(${stage})`, ok: false, err: String(e.message).split('\n')[0] });
      if (!rowsB.some((r) => r.spec === spec)) rowsB.push({ spec, okB: false, err: `[${stage}] ${String(e.message).split('\n')[0]}`, steps: [...steps] });
    } finally {
      await closePage(ctx, page);
    }
  }
  const strB = (r) =>
    r.err
      ? `${r.spec.name}: 예외 ${r.err}; 단계 ${r.steps.map(([a, b]) => `${a}→${b}`).join(', ')}`
      : `${r.spec.name}(${r.mode}): 첫 화면 Tab 1 → ${r.first.f.id}, '종합 무대'까지 Tab ${r.toMain.n ? r.toMain.n + 1 : '실패'}; ` +
        `'1' 뒤 문서 맨 앞에서 첫 분류 버튼(${r.toCat.f?.id})까지 **Tab ${r.toCat.n ?? '>40'}회**(첫 Tab → ${r.firstTab}; 경로 ${r.toCat.seen.join(' › ')}); ` +
        `건너뛰기: Tab 1 → ${r.fSkip.id}(보임 opacity ${r.skipBox?.opacity}, ${r.skipBox?.x},${r.skipBox?.y} ${r.skipBox?.w}×${r.skipBox?.h} 「${r.skipBox?.text}」) → Enter → ${r.fSkipEnter.id}; ` +
        `'설치'까지 Tab ${r.toInstall.n} → Enter → ${r.steps.find(([a]) => a === "'설치' Enter")?.[1]}${r.toTool ? `(→ Tab ${r.toTool.n})` : ''} → Enter → ${r.steps.find(([a]) => a === "'빨래집게' Enter")?.[1]}` +
        `${r.arrows ? ` → ↓×${r.arrows}` : ''}${r.candTabs ? ` → Tab×${r.candTabs}` : ''} → ${r.candId}(2레일·1열) Enter → ${r.steps.find(([a]) => a === '2레일·1열 후보 Enter')?.[1]}; ` +
        `계획 [${shortPlan(r.planAfter)}], 계획 박 ${r.uiAfter.planBeat}; '한 박'까지 Tab ${r.toStep.n ?? '실패'} → Space → ${r.beatAfter}박(1박 막내 설치 ${r.inst ? (r.inst.ok ? 'ok' : r.inst.reason) : '없음'}); ` +
        `초점 BODY ${r.steps.filter(([, id]) => id === 'BODY').length}회(단계 ${r.steps.length}개); 타임라인 Tab 정지 ${r.tlStops}칸(배우 선택 뒤 ${r.tlStopsSel}칸)`;
  record(
    'I-3b',
    "키보드만으로 '설치 → 빨래집게 → 2레일·1열' 예약 → Space 1박(행동 바 첫 버튼까지 Tab ≤ 15, 초점이 BODY 로 떨어지지 않음)",
    KBD_SPECS.map(envLabel).join(' / '),
    rowsB.length === KBD_SPECS.length && rowsB.every((r) => r.okB) ? 'PASS' : 'FAIL',
    rowsB.map(strB).join(' / '),
  );
  const strC = (r) =>
    r.err
      ? `${r.spec.name} ${r.testid}: ${r.err}`
      : r.testid === 'tutorial'
        ? `${r.spec.name} 안내 말풍선: role=${r.tut.role}, aria-modal ${r.tut.modal ?? '없음'}, 겹침 창 ${r.tut.overlay}${r.ok ? '' : ' ✕'}`
        : `${r.spec.name} ${r.testid}(${r.d0.role}, aria-modal=${r.d0.modal}, 열 때 초점 안 ${r.d0.focusIn}): Tab ${r.tIn}/20·Shift+Tab ${r.sIn}/4 창 안${r.ex ? `, 창 위 '1' ${r.ex.sel}` : ''}, Esc → ${r.gone ? '닫힘' : '안 닫힘'}, 초점 ${r.back}(기대 ${r.wantReturn})${r.ok ? '' : ' ✕'}`;
  record(
    'I-3c',
    "겹침 창(소개·메뉴·목표 카드·내보내기·복원·실패·결과): aria-modal, Tab 20회 창 안, Esc 닫기·연 요소로 초점 복원 / 안내 말풍선은 role=region",
    KBD_SPECS.map(envLabel).join(' / '),
    rowsC.length >= KBD_SPECS.length * 8 && rowsC.every((r) => r.ok) ? 'PASS' : 'FAIL',
    rowsC.map(strC).join(' / '),
  );
}

/** 키보드 검사 공통 도구(I-3d·I-3e): 키를 누를 때마다 두 프레임 + 40ms 기다린 뒤 document.activeElement 를 읽는다 */
function kbdTools(page) {
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const focusInfo = () =>
    g(page, () => {
      const beat = window.__game?.beat?.() ?? null;
      const a = document.activeElement;
      if (!a || a === document.body || a === document.documentElement) return { id: 'BODY', body: true, fv: false, disabled: false, vis: false, text: '', cls: '', beat };
      let fv = false;
      try {
        fv = a.matches(':focus-visible');
      } catch {
        /* 옛 브라우저 */
      }
      const r = a.getBoundingClientRect();
      const vis = r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== 'hidden' && !a.closest('[hidden]');
      const id = a.getAttribute('data-testid') || (a.id ? `#${a.id}` : a.tagName.toLowerCase());
      return { id, body: false, fv, disabled: !!a.disabled, vis, text: (a.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40), cls: String(a.className || ''), beat };
    });
  const press = async (key, n = 1) => {
    for (let i = 0; i < n; i++) {
      await page.keyboard.press(key);
      await frames();
      await sleep(40);
    }
    return focusInfo();
  };
  const tabUntil = async (pred, max, key = 'Tab') => {
    const seen = [];
    for (let i = 1; i <= max; i++) {
      const f = await press(key);
      seen.push(f.id);
      if (pred(f)) return { n: i, f, seen };
    }
    return { n: null, f: await focusInfo(), seen };
  };
  const focusTo = async (testid, max, key = 'Tab') => {
    const f = await focusInfo();
    if (f.id === testid) return { n: 0, f, seen: [] };
    return tabUntil((x) => x.id === testid, max, key);
  };
  /** 초점이 쓸 수 있는 요소에 있고 테두리가 보임 */
  const good = (f) => !f.body && !f.disabled && f.vis && f.fv;
  const fstr = (f) => `${f.id}${f.body ? '' : f.fv ? '' : '(테두리 없음)'}${f.disabled ? '(비활성)' : ''}${!f.body && !f.vis ? '(숨김)' : ''}`;
  return { frames, focusInfo, press, tabUntil, focusTo, good, fstr };
}

/**
 * I-3d·I-3e 키보드 초점 되살리기(5단계 보완 — 접근성 검토 B1·B2·B3 회귀) — 1280×800·iPad Pro 11 가로.
 *  키보드만 쓴다(훅은 박·재생·계획·선택을 읽기만, 결과 창 준비에만 setPlan·goto).
 *  I-3d  빈 계획 종합 무대(막내가 20박에 막차를 놓침):
 *        B1  '한 박' 초점 + P → 재생 중 초점 '재생/정지'(btn-play), 2박 넘게 지나도 그대로 → P 정지 → 초점 '한 박' → Space = 1박 진행
 *        B1′ Tab 으로 직접 '재생/정지' → Enter 재생 → Enter 정지: 초점이 그 버튼에 남음
 *        B2  '되감기' 초점 + Enter 를 0박까지 → 초점 '한 박'(되감기는 비활성) / Space 2번 → '되감기' 초점 + Backspace 2번 → 0박, 초점 '한 박'
 *        B1″ 4× 로 바꾸고 '한 박' 초점 + P → 재생 중 20박 실패 창(초점 창 안) → Esc → 초점이 조작 버튼(재생/정지 또는 한 박)
 *        B3  판정 막대 '실패 원인 다시 보기'(btn-fail-reopen) Enter → 창 '⏮ 직전 박'(btn-fail-rewind) Enter → 19박, 창 닫힘, 초점 '한 박'
 *        B3′ '한 박' Space → 20박 실패 창(자동) → '직전 박' Enter → 19박, 초점 '한 박'
 *        끝 해법 A 109박 → '한 박' Enter → 결과 창 Esc → 초점 '되감기' → Enter → 109박, 초점 '되감기' 유지
 *        모든 단계: activeElement ≠ BODY, 비활성·숨김 아님, :focus-visible(초점 테두리 보임)
 *  I-3e  (a) 종합 무대 '1'(막내) → Tab 으로 타임라인 선택 칸(로빙 tabindex 칸, class sel) → outline 3px solid,
 *            칸 둘레(±8px) 화면이 초점 있을 때와 blur 뒤 다름(선택 표시가 초점 테두리를 덮지 않음). 1280×800 은 스크린샷 30
 *        (b) 리허설 1 안내 2단계를 키보드로: '다음' → '1' → '조정' → '빨래집게 옮기기' → 틀린 칸(1레일·1열) Enter →
 *            안내 2/7 유지·초점이 방금 쓴 분류 '조정'(후보 cand-0 이 아님) → 그 자리에서 Enter 한 번 더 → 계획 그대로(덮어쓰기 없음) →
 *            '빨래집게 옮기기' → 2레일·1열 Enter → 안내 3/7, 계획 [1: 옮기기 (1,0)]
 */
async function scenarioFocusRescue() {
  console.log('\n[I-3d·I-3e] 키보드 초점 되살리기(B1·B2·B3)·타임라인 초점 표시·안내 재시도 — 1280×800 · iPad Pro 11 가로');
  const rowsD = [];
  const rowsE = [];
  for (const spec of KBD_SPECS) {
    // ── I-3d ──
    {
      const { ctx, page, errs } = await openPage(spec, `focus-${spec.name}`);
      const K = kbdTools(page);
      const chk = []; // [이름, ok, 관측]
      const add = (name, ok, obs) => chk.push([name, !!ok, obs]);
      let stage = '시작';
      try {
        const playing = () => g(page, () => window.__game.playing());
        stage = '종합 무대 진입';
        await fresh(page);
        const toMain = await K.tabUntil((f) => f.id === 'stage-main', 30);
        if (toMain.n === null) throw new Error("'종합 무대'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=briefing]', { timeout: 8000 });
        await K.frames();
        const fBrief = await K.press('Escape');
        stage = "'한 박'까지 Tab";
        const toStep = await K.focusTo('btn-step', 40);
        if (toStep.n === null) throw new Error("'한 박'까지 Tab 으로 못 감");
        // B1
        stage = 'B1';
        await page.keyboard.press('p');
        await sleep(400);
        const b1a = await K.focusInfo();
        const b1aPlay = await playing();
        await waitGame(page, () => window.__game.beat() >= 2, undefined, 10000);
        const b1b = await K.focusInfo();
        await page.keyboard.press('p');
        await waitGame(page, () => window.__game.playing() === false);
        await K.frames();
        await sleep(250);
        const b1c = await K.focusInfo();
        const beatStop = await g(page, () => window.__game.beat());
        await page.keyboard.press(' ');
        await waitGame(page, (b) => window.__game.beat() === b + 1, beatStop);
        await K.frames();
        await sleep(150);
        const b1d = await K.focusInfo();
        add('B1 P(재생 중)', K.good(b1a) && b1a.id === 'btn-play' && b1aPlay && K.good(b1b) && b1b.id === 'btn-play', `P → ${K.fstr(b1a)}(재생 ${b1aPlay}), ${b1b.beat}박에도 ${K.fstr(b1b)}`);
        add('B1 P(정지)', K.good(b1c) && b1c.id === 'btn-step', `P 정지 → ${K.fstr(b1c)}(${beatStop}박)`);
        add('B1 정지 뒤 Space', K.good(b1d) && b1d.id === 'btn-step' && b1d.beat === beatStop + 1, `Space → ${b1d.beat}박, ${K.fstr(b1d)}`);
        // B1′ 직접 고른 재생/정지 버튼
        stage = "B1′ '재생/정지' 직접";
        const toPlay = await K.focusTo('btn-play', 3);
        await page.keyboard.press('Enter');
        await waitGame(page, () => window.__game.playing() === true);
        await sleep(300);
        const b1e = await K.focusInfo();
        await page.keyboard.press('Enter');
        await waitGame(page, () => window.__game.playing() === false);
        await K.frames();
        await sleep(250);
        const b1f = await K.focusInfo();
        add("B1′ '재생/정지' 직접", toPlay.n !== null && K.good(b1e) && b1e.id === 'btn-play' && K.good(b1f) && b1f.id === 'btn-play', `Tab → btn-play, Enter 재생 → ${K.fstr(b1e)}, Enter 정지 → ${K.fstr(b1f)}(${b1f.beat}박)`);
        // B2 되감기 Enter 로 0박
        stage = 'B2 Enter';
        const toRw = await K.focusTo('btn-rewind', 4, 'Shift+Tab');
        if (toRw.n === null) throw new Error("'되감기'까지 Shift+Tab 으로 못 감");
        const beatB2 = (await K.focusInfo()).beat;
        let b2a = await K.focusInfo();
        for (let i = 0; i < beatB2 && b2a.beat > 0; i++) {
          b2a = await K.press('Enter');
          await sleep(60);
          b2a = await K.focusInfo();
        }
        add('B2 되감기 Enter → 0박', K.good(b2a) && b2a.id === 'btn-step' && b2a.beat === 0, `${beatB2}박에서 Enter ×${beatB2} → ${b2a.beat}박, ${K.fstr(b2a)}`);
        // B2 Backspace
        stage = 'B2 Backspace';
        await K.press(' ', 2);
        await waitGame(page, () => window.__game.beat() === 2);
        const toRw2 = await K.focusTo('btn-rewind', 4, 'Shift+Tab');
        await K.press('Backspace', 2);
        await waitGame(page, () => window.__game.beat() === 0);
        await K.frames();
        await sleep(100);
        const b2b = await K.focusInfo();
        add('B2 되감기 초점 + Backspace → 0박', toRw2.n !== null && K.good(b2b) && b2b.id === 'btn-step' && b2b.beat === 0, `Space ×2 → 2박, '되감기' 초점 + Backspace ×2 → ${b2b.beat}박, ${K.fstr(b2b)}`);
        // B1″ 4× 재생 중 실패 창
        stage = 'B1″ 4×';
        const toSp = await K.focusTo('btn-speed-4', 6);
        if (toSp.n === null) throw new Error("'4×'까지 Tab 으로 못 감");
        await K.press('Enter');
        const speed = (await g(page, () => window.__game.ui())).speed;
        const backStep = await K.focusTo('btn-step', 6, 'Shift+Tab');
        if (backStep.n === null) throw new Error("'한 박'으로 Shift+Tab 못 감");
        await page.keyboard.press('p');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 20000 });
        await K.frames();
        await sleep(150);
        const b1g = await K.focusInfo();
        const inPanel = await g(page, () => !!document.querySelector('[data-testid=fail-panel]')?.contains(document.activeElement));
        const b1h = await K.press('Escape');
        await sleep(60);
        const b1h2 = await K.focusInfo();
        add('B1″ 재생 중 실패 창 Esc', inPanel && K.good(b1h2) && /^btn-(play|step)$/.test(b1h2.id) && b1h2.beat === 20 && speed === 4, `4×(배속 ${speed}) '한 박' + P → ${b1g.beat}박 실패 창(초점 ${b1g.id}, 창 안 ${inPanel}) → Esc → ${K.fstr(b1h2)}`);
        // B3 실패 다시 보기 → 직전 박
        stage = 'B3';
        const toReopen = await K.tabUntil((f) => f.id === 'btn-fail-reopen', 40, 'Shift+Tab');
        if (toReopen.n === null) throw new Error("'실패 원인 다시 보기'까지 Shift+Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 6000 });
        const toRwF = await K.tabUntil((f) => f.id === 'btn-fail-rewind', 20);
        if (toRwF.n === null) throw new Error("'직전 박'까지 Tab 으로 못 감");
        await page.keyboard.press('Enter');
        await waitGame(page, () => window.__game.beat() === 19);
        await K.frames();
        await sleep(200);
        const b3a = await K.focusInfo();
        const panel3a = await g(page, () => !!document.querySelector('[data-testid=fail-panel]'));
        add('B3 실패 다시 보기 → 직전 박', K.good(b3a) && b3a.id === 'btn-step' && b3a.beat === 19 && !panel3a, `Shift+Tab ${toReopen.n} → btn-fail-reopen Enter → 창 → Tab ${toRwF.n} → btn-fail-rewind Enter → ${b3a.beat}박, 창 ${panel3a ? '남음' : '닫힘'}, ${K.fstr(b3a)}`);
        // B3′ 자동으로 뜬 실패 창 → 직전 박
        stage = 'B3′';
        await page.keyboard.press(' ');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
        await K.frames();
        const toRwF2 = await K.tabUntil((f) => f.id === 'btn-fail-rewind', 20);
        if (toRwF2.n === null) throw new Error("'직전 박'까지 Tab 으로 못 감(B3′)");
        await page.keyboard.press('Enter');
        await waitGame(page, () => window.__game.beat() === 19);
        await K.frames();
        await sleep(200);
        const b3b = await K.focusInfo();
        add('B3′ 자동 실패 창 → 직전 박', K.good(b3b) && b3b.id === 'btn-step' && b3b.beat === 19, `Space → 20박 실패 창(자동) → Tab ${toRwF2.n} → btn-fail-rewind Enter → ${b3b.beat}박, ${K.fstr(b3b)}`);
        // 끝 박 결과 → 되감기
        stage = '결과 → 되감기';
        await g(page, () => {
          window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan);
          window.__game.goto(109);
        });
        await K.frames();
        const toStep4 = await K.focusTo('btn-step', 40);
        if (toStep4.n === null) throw new Error("'한 박'까지 Tab 으로 못 감(결과)");
        await page.keyboard.press('Enter');
        await page.waitForSelector('[data-testid=result]', { timeout: 8000 });
        await K.frames();
        const r1 = await K.press('Escape');
        await sleep(60);
        const r1b = await K.focusInfo();
        await page.keyboard.press('Enter');
        await waitGame(page, () => window.__game.beat() === 109);
        await K.frames();
        await sleep(150);
        const r2 = await K.focusInfo();
        add('결과 Esc → 되감기 Enter', K.good(r1b) && r1b.id === 'btn-rewind' && K.good(r2) && r2.id === 'btn-rewind' && r2.beat === 109, `110박 결과 Esc → ${K.fstr(r1b)} → Enter → ${r2.beat}박, ${K.fstr(r2)}`);
        rowsD.push({ spec, chk, toStep: toStep.n, brief: fBrief.id, errs: errs.length });
      } catch (e) {
        rowsD.push({ spec, chk, err: `[${stage}] ${String(e.message).split('\n')[0]}`, errs: errs.length });
      } finally {
        await closePage(ctx, page);
      }
    }
    // ── I-3e (a) 타임라인 선택 칸 초점 표시 ──
    {
      const { ctx, page, errs } = await openPage(spec, `tlfocus-${spec.name}`);
      const K = kbdTools(page);
      let stage = '시작';
      try {
        await fresh(page);
        const toMain = await K.tabUntil((f) => f.id === 'stage-main', 30);
        if (toMain.n === null) throw new Error("'종합 무대'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=briefing]', { timeout: 8000 });
        await K.frames();
        await K.press('Escape');
        stage = "'1'";
        await K.press('1');
        await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
        stage = '타임라인 칸';
        const toTl = await K.tabUntil((f) => /^tl-/.test(f.id), 40);
        if (toTl.n === null) throw new Error('타임라인 칸까지 Tab 으로 못 감');
        await settle(page, 80);
        const st = await g(page, () => {
          const a = document.activeElement;
          const cs = getComputedStyle(a);
          const r = a.getBoundingClientRect();
          return {
            sel: a.classList.contains('sel'),
            outline: `${cs.outlineStyle} ${cs.outlineWidth}`,
            color: cs.outlineColor,
            box: { x: Math.max(0, Math.floor(r.left - 8)), y: Math.max(0, Math.floor(r.top - 8)), width: Math.ceil(r.width + 16), height: Math.ceil(r.height + 16) },
            stops: document.querySelectorAll('[data-testid^=tl-][tabindex="0"]').length,
          };
        });
        const a = await page.screenshot({ clip: st.box, animations: 'disabled' });
        if (spec.shotTl) await shot(page, spec.shotTl, `${spec.name} 키보드: 종합 무대 '1'(막내) 뒤 Tab 으로 타임라인 선택 칸(${toTl.f.id})에 초점 — 바깥 3px 파란 초점 테두리, 선택 표시는 안쪽 그림자(5단계 보완)`);
        await g(page, () => document.activeElement.blur());
        await K.frames();
        await sleep(80);
        const b = await page.screenshot({ clip: st.box, animations: 'disabled' });
        let diff = 0;
        for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) diff++;
        diff += Math.abs(a.length - b.length);
        const ok = st.sel && /^solid 3px$/.test(st.outline) && !a.equals(b) && toTl.f.fv && st.stops === 1;
        rowsE.push({ spec, part: 'tl', ok, toTl, st, diff, errs: errs.length });
      } catch (e) {
        rowsE.push({ spec, part: 'tl', ok: false, err: `[${stage}] ${String(e.message).split('\n')[0]}`, errs: errs.length });
      } finally {
        await closePage(ctx, page);
      }
    }
    // ── I-3e (b) 리허설 1 안내 틀린 칸 키보드 재시도 ──
    {
      const { ctx, page, errs } = await openPage(spec, `tutkbd-${spec.name}`);
      const K = kbdTools(page);
      let stage = '시작';
      try {
        const st = () =>
          g(page, () => ({
            pb: window.__game.ui().planBeat,
            tut: (document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? '').replace(/\s+/g, ''),
            plan: (window.__game.plan()?.entries ?? []).map((e) => `${e.beat}:${e.action.type}${e.action.cell ? `(${e.action.cell.r},${e.action.cell.c})` : ''}`).join(','),
          }));
        await fresh(page);
        stage = "'첫 리허설'";
        const t0 = await K.tabUntil((f) => f.id === 'btn-first', 5);
        if (t0.n === null) throw new Error("'첫 리허설'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=tutorial]', { timeout: 6000 });
        stage = "안내 '다음'";
        const tn = await K.tabUntil((f) => f.id === 'btn-tut-next', 25);
        if (tn.n === null) throw new Error("안내 '다음'까지 Tab 으로 못 감");
        await K.press('Enter');
        await K.press('1');
        await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
        stage = "'조정'";
        const ta = await K.focusTo('cat-adjust', 25);
        if (ta.n === null) throw new Error("'조정'까지 Tab 으로 못 감");
        await K.press('Enter');
        stage = "'빨래집게 옮기기'";
        const tc = await K.focusTo('sub-act-clamp', 8);
        if (tc.n === null) throw new Error("'빨래집게 옮기기'까지 Tab 으로 못 감");
        const fc0 = await K.press('Enter');
        stage = '틀린 칸 Enter';
        // 첫 후보는 1레일·1열(틀린 칸)이어야 함 — 아니면 화살표로 찾음
        let fw = fc0;
        for (let i = 0; i < 6 && !(/^cand-/.test(fw.id) && /1레일·1열/.test(fw.text)); i++) fw = await K.press('ArrowRight');
        const wrongId = `${fw.id}「${fw.text}」`;
        await K.press('Enter');
        await sleep(200);
        const fAfterWrong = await K.focusInfo();
        const s1 = await st();
        stage = '그 자리에서 Enter';
        await K.press('Enter');
        await sleep(200);
        const fAgain = await K.focusInfo();
        const s2 = await st();
        stage = '바른 칸';
        let fr = fAgain;
        if (fr.id !== 'sub-act-clamp') fr = (await K.tabUntil((f) => f.id === 'sub-act-clamp', 10)).f;
        fr = await K.press('Enter');
        for (let i = 0; i < 6 && !(/^cand-/.test(fr.id) && /2레일·1열/.test(fr.text)); i++) fr = await K.press('ArrowRight');
        const rightId = `${fr.id}「${fr.text}」`;
        await K.press('Enter');
        await sleep(200);
        const fAfterRight = await K.focusInfo();
        const s3 = await st();
        const ok =
          /1레일·1열/.test(wrongId) && fAfterWrong.id === 'cat-adjust' && K.good(fAfterWrong) && s1.tut === '2/7' && s1.pb === 1 &&
          s2.plan === s1.plan && s2.pb === 1 && s2.tut === '2/7' && !fAgain.body &&
          /2레일·1열/.test(rightId) && s3.tut === '3/7' && s3.plan === '1:shift(1,0)' && !fAfterRight.body;
        rowsE.push({ spec, part: 'tut', ok, wrongId, fAfterWrong, s1, fAgain, s2, rightId, fAfterRight, s3, errs: errs.length });
      } catch (e) {
        rowsE.push({ spec, part: 'tut', ok: false, err: `[${stage}] ${String(e.message).split('\n')[0]}`, errs: errs.length });
      } finally {
        await closePage(ctx, page);
      }
    }
  }
  const strD = (r) =>
    r.err
      ? `${r.spec.name}: 예외 ${r.err}${r.chk.length ? `; 완료 ${r.chk.map(([n, ok, o]) => (ok ? `${n} ✓` : `${n} ✕(${o})`)).join(', ')}` : ''}`
      : `${r.spec.name}: 소개 Esc → ${r.brief}, '한 박'까지 Tab ${r.toStep}; ` + r.chk.map(([n, ok, o]) => `${n}: ${o}${ok ? '' : ' ✕'}`).join('; ') + `; 콘솔 오류 ${r.errs}`;
  record(
    'I-3d',
    '키보드 초점 되살리기(B1 재생/정지·B2 0박 되감기·B3 실패 창 직전 박·결과 뒤 되감기): 초점이 BODY 로 떨어지지 않고 테두리가 보임',
    KBD_SPECS.map(envLabel).join(' / '),
    rowsD.length === KBD_SPECS.length && rowsD.every((r) => !r.err && r.chk.length === 10 && r.chk.every(([, ok]) => ok) && r.errs === 0) ? 'PASS' : 'FAIL',
    rowsD.map(strD).join(' / '),
  );
  const strE = (r) =>
    r.err
      ? `${r.spec.name} ${r.part === 'tl' ? '타임라인' : '안내 재시도'}: 예외 ${r.err}`
      : r.part === 'tl'
        ? `${r.spec.name} 타임라인: Tab ${r.toTl.n} → ${r.toTl.f.id}(class ${r.toTl.f.cls}, 테두리 ${r.toTl.f.fv ? '보임' : '없음'}), outline ${r.st.outline} ${r.st.color}, 칸 둘레 ${r.st.box.width}×${r.st.box.height} 화면 초점 있음/없음 ${r.diff}바이트 다름, Tab 정지 ${r.st.stops}칸${r.ok ? '' : ' ✕'}`
        : `${r.spec.name} 안내 재시도: 틀린 칸 ${r.wrongId} Enter → 안내 ${r.s1.tut}, 초점 ${r.fAfterWrong.id}${r.fAfterWrong.fv ? '' : '(테두리 없음)'}, 계획 [${r.s1.plan}]·계획 박 ${r.s1.pb} → 그 자리에서 Enter → 초점 ${r.fAgain.id}, 계획 [${r.s2.plan}](${r.s2.plan === r.s1.plan ? '그대로' : '바뀜'}) → 바른 칸 ${r.rightId} Enter → 안내 ${r.s3.tut}, 계획 [${r.s3.plan}], 초점 ${r.fAfterRight.id}${r.ok ? '' : ' ✕'}`;
  record(
    'I-3e',
    "타임라인 선택 칸 초점 테두리 보임 / 안내 틀린 칸을 키보드로 고른 뒤 초점이 분류 버튼으로(다시 Enter 해도 예약 덮어쓰기 없음)",
    KBD_SPECS.map(envLabel).join(' / '),
    rowsE.length === KBD_SPECS.length * 2 && rowsE.every((r) => r.ok && r.errs === 0) ? 'PASS' : 'FAIL',
    rowsE.map(strE).join(' / '),
  );
}

/** WebKit(사파리 엔진) 실행 가능 여부 — 설치하지 않는다 */
async function scenarioWebkit() {
  console.log('\n[W] WebKit 실행 시도');
  try {
    const wk = await pw.webkit.launch();
    const v = wk.version();
    const ctx = await wk.newContext({ ...devices['iPad (gen 7)'] });
    const page = await ctx.newPage();
    await page.goto(BASE);
    const ok = await page.locator('[data-testid=title]').count();
    await wk.close();
    record('W-1', 'WebKit(iPad gen 7) 첫 화면', `WebKit ${v}`, ok ? 'PASS' : 'FAIL', `첫 화면 ${ok ? '표시' : '없음'}`, '에뮬레이션(헤드리스 WebKit)');
  } catch (e) {
    record(
      'W-1',
      'WebKit 실행 불가 → iPad Safari 는 Chromium 에뮬레이션만',
      `Playwright ${PW_VERSION}`,
      'INFO',
      `webkit.launch() 실패: ${String(e.message).split('\n')[0].slice(0, 120)} — 실제 Safari 엔진 미검증`,
      '미검증',
    );
  }
}

// ───────────────────────────── 실행 ─────────────────────────────

async function main() {
  const started = Date.now();
  fs.mkdirSync(TMP_DIR, { recursive: true });
  await ensureServer();
  browser = await chromium.launch();
  const meta = {
    when: new Date().toISOString(),
    node: process.version,
    playwright: PW_VERSION,
    chromium: browser.version(),
    os: `${os.type()} ${os.release()} ${os.arch()}`,
    server: serverNote,
    base: BASE,
    shots: !NO_SHOTS,
  };
  console.log(`검수 E2E — Node ${meta.node} · Playwright ${meta.playwright} · Chromium ${meta.chromium} (헤드리스) · ${meta.os}`);
  console.log(`서버: ${serverNote}`);
  try {
    if (want('d6')) await scenarioD6();
    if (want('drag')) await scenarioDrag();
    if (want('d2')) await scenarioD2();
    if (want('main')) await scenarioMainA();
    if (want('fail')) await scenarioFail();
    if (want('judge')) await scenarioJudge();
    if (want('bound')) await scenarioBound();
    if (want('hold')) {
      await scenarioHold();
      await scenarioPreLockHold();
      await scenarioStuck();
    }
    if (want('reh2')) await scenarioReh2();
    if (want('d5')) await scenarioD5();
    if (want('layout')) await scenarioLayouts();
    if (want('keys')) {
      await scenarioKeys();
      await scenarioKeyboard();
      await scenarioFocusRescue();
    }
    if (want('webkit')) await scenarioWebkit();
    record(
      'E-1',
      '콘솔 오류·페이지 예외 합계',
      'Chromium 전 문맥',
      consoleErrors.length ? 'FAIL' : 'PASS',
      consoleErrors.length ? consoleErrors.slice(0, 5).map((e) => `[${e.tag}] ${e.text.slice(0, 100)}`).join(' | ') : '0건',
    );
  } finally {
    await browser.close().catch(() => {});
    stopServer();
  }

  const sec = ((Date.now() - started) / 1000).toFixed(1);
  const fails = results.filter((r) => r.verdict === 'FAIL');
  const warns = results.filter((r) => r.verdict === 'WARN');
  console.log('\n## 결과 표\n');
  console.log('| ID | 항목 | 실행 환경 | 관측 | 판정 |');
  console.log('|---|---|---|---|---|');
  for (const r of results) console.log(`| ${r.id} | ${r.title} | ${r.env} | ${r.observed.replace(/\|/g, '/')} | ${r.verdict} |`);
  if (shots.length) {
    console.log('\n## 스크린샷\n');
    for (const s of shots) console.log(`- ${s.file} (${Math.round(s.bytes / 1024)}KB, ${s.how}) — ${s.caption}`);
  }
  console.log(`\n합계: ${results.length}항목 · PASS ${results.filter((r) => r.verdict === 'PASS').length} · WARN ${warns.length} · FAIL ${fails.length} · INFO ${results.filter((r) => r.verdict === 'INFO').length} · ${sec}초`);
  fs.writeFileSync(path.join(TMP_DIR, 'e2e-results.json'), JSON.stringify({ meta, results, shots, consoleErrors, seconds: Number(sec) }, null, 2));
  console.log(`결과 JSON: ${path.relative(ROOT, path.join(TMP_DIR, 'e2e-results.json'))}`);
  process.exitCode = fails.length ? 1 : 0;
}

main().catch((e) => {
  console.error('E2E 중단:', e?.stack ?? e);
  stopServer();
  process.exitCode = 1;
});
