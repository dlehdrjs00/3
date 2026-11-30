#!/usr/bin/env node
/**
 * 픽스처 스크린샷·레이아웃 점검 (Playwright, 전역 설치본 사용)
 *
 *  - apps/client/dist 를 내장 정적 서버로 띄우고 (먼저 npm run build -w @de/client)
 *  - 각 픽스처를 Pixel 7 세로/가로, iPad 세로/가로 뷰포트로 열어 artifacts/screens/<픽스처>-<기기>.png 저장
 *  - 콘솔 오류 0, 가로 스크롤 없음(scrollWidth ≤ innerWidth + 1), 터치 대상 ≥ 44px, 원문 줄끼리 겹침 없음 확인
 *  - 키보드만으로 작성기 조작(Tab·Space·Enter) 스모크 + IME 조합 중 Enter 미전송 확인
 *  - 결과: artifacts/screens/report.json (실패가 있으면 종료 코드 1)
 *
 * 옵션: --only=<픽스처,...>  --devices=<기기,...>  --base=<이미 떠 있는 서버 주소>
 */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, stat } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    // NODE_PATH가 없을 때: 전역 npm 루트에서 찾는다
    const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return createRequire(path.join(root, 'noop.js'))('playwright');
  }
}
const { chromium } = loadPlaywright();

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(here, '..');
const repoRoot = path.resolve(clientDir, '..', '..');
const distDir = path.join(clientDir, 'dist');
const outDir = path.join(repoRoot, 'artifacts', 'screens');

const FIXTURES = [
  'home',
  'lobby',
  'briefing-role-tutorial',
  'briefing-juror',
  'debate-role-myturn',
  'debate-role-waiting',
  'debate-role-burst',
  'debate-juror',
  'cut-role',
  'cut-juror',
  'jury-juror',
  'jury-juror-overlap',
  'jury-role',
  'reveal',
  'reveal-incomplete',
  'ended',
];

const DEVICES = [
  { name: 'pixel7-portrait', viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true },
  { name: 'pixel7-landscape', viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true },
  { name: 'ipad-portrait', viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  { name: 'ipad-landscape', viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true },
];

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = 'true'] = a.replace(/^--/, '').split('=');
    return [k, v];
  }),
);
const onlyFx = args.only ? args.only.split(',') : FIXTURES;
const onlyDev = args.devices ? DEVICES.filter((d) => args.devices.split(',').includes(d.name)) : DEVICES;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

async function startServer() {
  try {
    await stat(path.join(distDir, 'index.html'));
  } catch {
    throw new Error(`dist가 없어요. 먼저 'npm run build -w @de/client'를 실행하세요 (${distDir})`);
  }
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
      if (p.includes('..')) p = 'index.html';
      let file = path.join(distDir, p || 'index.html');
      try {
        const s = await stat(file);
        if (s.isDirectory()) file = path.join(file, 'index.html');
      } catch {
        file = path.join(distDir, 'index.html');
      }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch (e) {
      res.writeHead(500);
      res.end(String(e));
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return { server, base: `http://127.0.0.1:${port}` };
}

/** 페이지 안에서: 가로 넘침 + 작은 터치 대상 */
async function inspect(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const overflow = { scrollWidth: doc.scrollWidth, innerWidth: window.innerWidth, ok: doc.scrollWidth <= window.innerWidth + 1 };
    const sel = 'button, .btn, [role="option"], .radio-pill, .mode-pill, .qpick, summary, input[type="text"], .switch, a[href]';
    const small = [];
    let checked = 0;
    for (const el of document.querySelectorAll(sel)) {
      if (el.closest('.sr-only') || el.classList.contains('skip-link')) continue;
      const dlg = el.closest('dialog');
      if (dlg && !dlg.open) continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      checked++;
      if (r.height < 43.5 || r.width < 43.5) {
        const label = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
        small.push({ tag: el.tagName.toLowerCase(), cls: el.className && typeof el.className === 'string' ? el.className.split(' ').slice(0, 3).join('.') : '', label, w: Math.round(r.width), h: Math.round(r.height) });
      }
    }
    // 화면 밖으로 삐져나간 요소 (가로)
    const wide = [];
    for (const el of document.querySelectorAll('main *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > window.innerWidth + 1 && getComputedStyle(el).position !== 'fixed') {
        if (el.closest('.transcript, .sr-only, dialog:not([open])')) continue;
        wide.push({ tag: el.tagName.toLowerCase(), cls: typeof el.className === 'string' ? el.className.slice(0, 40) : '', right: Math.round(r.right) });
        if (wide.length > 5) break;
      }
    }
    // 줄 목록 안에서 이웃 행끼리 겹치는지 (스크롤 영역에서 줄이 눌리는 회귀 방지)
    const overlaps = [];
    for (const list of document.querySelectorAll('.lines')) {
      const kids = [...list.children].filter((k) => k.getBoundingClientRect().height > 0 && getComputedStyle(k).position !== 'absolute');
      for (let i = 0; i + 1 < kids.length; i++) {
        const a = kids[i].getBoundingClientRect();
        const b = kids[i + 1].getBoundingClientRect();
        const content = kids[i].scrollHeight;
        if (a.bottom > b.top + 1 || content > a.height + 2) {
          overlaps.push({ list: list.className, index: i, bottom: Math.round(a.bottom), nextTop: Math.round(b.top), height: Math.round(a.height), contentHeight: content });
        }
      }
    }
    return { overflow, small, checked, wide, overlaps };
  });
}

async function shootAll(browser, base) {
  const results = [];
  for (const dev of onlyDev) {
    const context = await browser.newContext({
      viewport: dev.viewport,
      deviceScaleFactor: 1,
      isMobile: dev.isMobile,
      hasTouch: dev.hasTouch,
      locale: 'ko-KR',
      timezoneId: 'Asia/Seoul',
    });
    for (const fx of onlyFx) {
      const page = await context.newPage();
      const consoleErrors = [];
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text());
      });
      page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
      await page.goto(`${base}/?fixture=${fx}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('#screen-title', { timeout: 10_000 });
      await page.waitForTimeout(350);
      const file = path.join(outDir, `${fx}-${dev.name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      const ins = await inspect(page);
      const ok = consoleErrors.length === 0 && ins.overflow.ok && ins.small.length === 0 && ins.overlaps.length === 0;
      results.push({ fixture: fx, device: dev.name, file: path.relative(repoRoot, file), ok, consoleErrors, horizontalOverflow: ins.overflow, overflowingElements: ins.wide, touchTargetsChecked: ins.checked, smallTargets: ins.small, overlappingLines: ins.overlaps });
      process.stdout.write(`${ok ? '\u{2714}' : '\u{2718}'} ${fx} @ ${dev.name}${ok ? '' : `  (콘솔 ${consoleErrors.length}, 넘침 ${ins.overflow.ok ? '없음' : `${ins.overflow.scrollWidth}>${ins.overflow.innerWidth}`}, 작은 대상 ${ins.small.length}, 줄 겹침 ${ins.overlaps.length})`}\n`);
      await page.close();
    }
    await context.close();
  }
  return results;
}

/** 키보드만으로 작성기 조작: Tab으로 연타 토글 → Space → Tab으로 줄 2 입력 → 입력 → Enter 제출 */
async function keyboardSmoke(browser, base) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, locale: 'ko-KR' });
  const page = await context.newPage();
  const logs = [];
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    else logs.push(m.text());
  });
  const steps = [];
  const tabTo = async (pred, max = 80) => {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(pred)) return true;
    }
    return false;
  };
  try {
    await page.goto(`${base}/?fixture=debate-role-myturn`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#burst-toggle');
    steps.push({ step: 'Tab → 연타 토글', ok: await tabTo(() => document.activeElement?.id === 'burst-toggle') });
    await page.keyboard.press('Space');
    steps.push({ step: 'Space → 연타 켬', ok: await page.evaluate(() => document.getElementById('burst-toggle')?.checked === true) });
    steps.push({ step: 'Tab → 줄 2 자유 입력', ok: await tabTo(() => document.activeElement?.id === 'line2-text', 20) });
    await page.keyboard.type('설거지는 내가 함');
    const counter = await page.textContent('#line2-count');
    steps.push({ step: '글자 수 표시', ok: counter?.trim() === '9/15', detail: counter });

    // IME 조합 중 Enter는 보내지 않아야 한다
    const before = logs.filter((l) => l.includes('command submitTurn')).length;
    await page.evaluate(() => {
      const el = document.getElementById('line2-text');
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true }));
      el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' }));
    });
    await page.waitForTimeout(150);
    const afterIme = logs.filter((l) => l.includes('command submitTurn')).length;
    steps.push({ step: 'IME 조합 중 Enter → 전송 안 함', ok: afterIme === before });

    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const sent = logs.filter((l) => l.includes('command submitTurn'));
    const last = sent[sent.length - 1] ?? '';
    const payloadOk = last.includes('"kind":"answer"') && last.includes('"kind":"free"') && last.includes('설거지는 내가 함') && last.includes('"turnIndex":4');
    steps.push({ step: 'Enter → submitTurn 전송 (답 + 자유 줄)', ok: sent.length === before + 1 && payloadOk, detail: last });
    const toast = await page.textContent('.toast-region');
    steps.push({ step: '토스트 표시', ok: !!toast && toast.includes('submitTurn'), detail: toast?.trim() });

    // 발췌 목록: ↓ + Enter로 시작 줄 선택
    await page.goto(`${base}/?fixture=cut-role`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.cut-list');
    steps.push({ step: 'Tab → 발췌 목록', ok: await tabTo(() => document.activeElement?.classList.contains('cut-list')) });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const selected = await page.evaluate(() => document.querySelector('.cut-opt[aria-selected="true"]')?.id ?? null);
    steps.push({ step: '↓ + Enter → 시작 줄 선택', ok: !!selected, detail: selected });
  } catch (e) {
    steps.push({ step: '예외', ok: false, detail: String(e) });
  }
  await context.close();
  return { ok: steps.every((s) => s.ok) && errors.length === 0, steps, consoleErrors: errors };
}

/** 조작 후 상태 스크린샷 (선택된 발췌 창, 튜토리얼 연결선, 채운 배심표) */
async function interactionShots(browser, base) {
  const out = [];
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' });
  const shots = [
    {
      name: 'cut-role-selected-pixel7-portrait',
      fixture: 'cut-role',
      act: async (page) => {
        await page.tap('#cut-opt-2');
      },
    },
    {
      name: 'tutorial-step3-pixel7-portrait',
      fixture: 'briefing-role-tutorial',
      act: async (page) => {
        const next = page.locator('.tutorial button', { hasText: '다음' });
        await next.tap();
        await next.tap();
      },
      element: '.tutorial',
    },
    {
      name: 'jury-ballot-filled-pixel7-portrait',
      fixture: 'jury-juror-overlap',
      act: async (page) => {
        await page.tap('label[for="issueA-false"]');
        await page.tap('label[for="issueB-hold"]');
        await page.tap('label[for="apology-both"]');
      },
      element: '.ballot',
    },
  ];
  for (const sh of shots) {
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    try {
      await page.goto(`${base}/?fixture=${sh.fixture}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('#screen-title');
      await sh.act(page);
      await page.waitForTimeout(250);
      const file = path.join(outDir, `${sh.name}.png`);
      if (sh.element) await page.locator(sh.element).screenshot({ path: file });
      else await page.screenshot({ path: file, fullPage: true });
      const ins = await inspect(page);
      const ok = errors.length === 0 && ins.overflow.ok;
      out.push({ name: sh.name, file: path.relative(repoRoot, file), ok, consoleErrors: errors, horizontalOverflow: ins.overflow });
    } catch (e) {
      out.push({ name: sh.name, ok: false, error: String(e) });
    }
    await page.close();
  }
  await context.close();
  return out;
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const ext = args.base;
  const srv = ext ? null : await startServer();
  const base = ext ?? srv.base;
  const browser = await chromium.launch();
  const started = Date.now();
  let results = [];
  let smoke = null;
  let interactions = [];
  try {
    results = await shootAll(browser, base);
    smoke = await keyboardSmoke(browser, base);
    interactions = await interactionShots(browser, base);
    for (const i of interactions) console.log(`${i.ok ? '\u{2714}' : '\u{2718}'} 조작 후 화면: ${i.name}${i.ok ? '' : ` — ${i.error ?? JSON.stringify(i.consoleErrors)}`}`);
    console.log(`${smoke.ok ? '\u{2714}' : '\u{2718}'} 키보드 스모크`);
    for (const s of smoke.steps) console.log(`   ${s.ok ? '\u{2714}' : '\u{2718}'} ${s.step}${s.ok ? '' : ` — ${s.detail ?? ''}`}`);
  } finally {
    await browser.close();
    srv?.server.close();
  }
  const failed = results.filter((r) => !r.ok);
  const report = {
    generatedAt: new Date().toISOString(),
    environment: { tool: 'Playwright (Chromium 에뮬레이션)', note: '실기기 아님 — 뷰포트·터치·모바일 플래그 에뮬레이션', deviceScaleFactor: 1 },
    base,
    devices: onlyDev,
    fixtures: onlyFx,
    durationMs: Date.now() - started,
    summary: { screenshots: results.length, failed: failed.length, keyboardSmoke: smoke?.ok ?? false, interactionShots: interactions.filter((i) => i.ok).length + '/' + interactions.length },
    results,
    keyboardSmoke: smoke,
    interactionShots: interactions,
  };
  await writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`\n스크린샷 ${results.length}장, 실패 ${failed.length} · 키보드 스모크 ${smoke?.ok ? '통과' : '실패'} → ${path.relative(repoRoot, path.join(outDir, 'report.json'))}`);
  if (failed.length || !smoke?.ok || interactions.some((i) => !i.ok)) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
