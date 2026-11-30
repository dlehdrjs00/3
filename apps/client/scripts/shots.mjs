#!/usr/bin/env node
/**
 * 픽스처 스크린샷·레이아웃 점검 (Playwright, 전역 설치본 사용)
 *
 *  - apps/client/dist 를 내장 정적 서버로 띄우고 (먼저 npm run build -w @de/client)
 *  - 각 픽스처를 Pixel 7 세로/가로, iPad 세로/가로 뷰포트로 열어 artifacts/screens/<픽스처>-<기기>.png 저장
 *  - 콘솔 오류 0, 가로 스크롤 없음(scrollWidth ≤ innerWidth + 1), 터치 대상 ≥ 44px, 원문 줄끼리 겹침 없음 확인
 *  - 키보드만으로 작성기 조작(Tab·Space·Enter) 스모크 + IME 조합 중 Enter 미전송 확인
 *  - UX 회귀 점검(uxChecks): 하단 조작 막대(제출·봉인·투표 제출)가 첫 화면 안에 있는지, 시작 카운트다운이
 *    터치를 막지 않는지, 회전 뒤 원문 상자가 최신 줄에 붙어 있는지, 포커스 이동(튜토리얼·대화상자),
 *    자유 줄 안내 문구가 입력칸에 다 들어가는지, 화면 키보드(visualViewport 에뮬레이션)가 떠도 입력란·제출 막대가
 *    보이는지. 첫 화면 캡처는 artifacts/screens/fold-*.png
 *  - 결과: artifacts/screens/report.json (실패가 있으면 종료 코드 1)
 *
 * 옵션: --only=<픽스처,...>  --devices=<기기,...>  --base=<이미 떠 있는 서버 주소>
 *       --ux-only (UX 점검만 실행하고 report.json은 쓰지 않음 — 고치는 중 빠른 반복용)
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
  'debate-role-lead',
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

/** UX 회귀 점검 (UX 검토에서 고친 것들이 다시 깨지지 않게) */
async function uxChecks(browser, base) {
  const checks = [];
  const add = (id, name, ok, detail) => {
    checks.push({ id, name, ok: !!ok, detail });
  };
  // E2E가 쓰는 iPad (gen 7) 크기(810×1080, 1080×810)도 함께
  const devs = [
    ...DEVICES,
    { name: 'ipad7-portrait', viewport: { width: 810, height: 1080 }, isMobile: true, hasTouch: true },
    { name: 'ipad7-landscape', viewport: { width: 1080, height: 810 }, isMobile: true, hasTouch: true },
    { name: 'desktop', viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
  ];

  // U1: 핵심 조작 버튼이 스크롤 없이 첫 화면 안에 있고, 맨 아래로 내려도 막대가 내용을 가리지 않는다
  const dockFx = ['debate-role-myturn', 'debate-role-waiting', 'debate-role-burst', 'cut-role', 'jury-juror-overlap'];
  for (const dev of devs) {
    const context = await browser.newContext({ viewport: dev.viewport, deviceScaleFactor: 1, isMobile: dev.isMobile, hasTouch: dev.hasTouch, locale: 'ko-KR' });
    for (const fx of dockFx) {
      const page = await context.newPage();
      await page.goto(`${base}/?fixture=${fx}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('.dock button');
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => {
        const b = document.querySelector('.dock button').getBoundingClientRect();
        return { top: Math.round(b.top), bottom: Math.round(b.bottom), innerHeight: window.innerHeight, position: getComputedStyle(document.querySelector('.dock')).position };
      });
      if (dev.name.startsWith('pixel7')) await page.screenshot({ path: path.join(outDir, `fold-${fx}-${dev.name}.png`) });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(100);
      const end = await page.evaluate(() => {
        const dock = document.querySelector('.dock');
        const fixed = getComputedStyle(dock).position === 'fixed';
        const main = document.getElementById('main');
        // 본문의 마지막 보이는 요소(막대 자신 제외)
        const all = [...main.querySelectorAll('button, p, li, .line, summary')].filter((e) => !dock.contains(e) && e.getBoundingClientRect().height > 0 && (e.checkVisibility ? e.checkVisibility() : true) && !e.closest('.sr-only, dialog, .transcript'));
        const last = all.reduce((acc, e) => (e.getBoundingClientRect().bottom > (acc?.getBoundingClientRect().bottom ?? -1) ? e : acc), null);
        const lb = last ? Math.round(last.getBoundingClientRect().bottom) : null;
        const dt = Math.round(dock.getBoundingClientRect().top);
        return { fixed, lastBottom: lb, dockTop: dt, clear: !fixed || lb === null || lb <= dt + 1 };
      });
      add('U1', `${fx} @ ${dev.name}: 조작 버튼이 첫 화면 안 + 맨 아래 내용이 막대에 안 가림`, m.top >= 0 && m.bottom <= m.innerHeight && end.clear, { ...m, end });
      await page.close();
    }
    await context.close();
  }

  // U2: 공방 시작 카운트다운 중 터치가 막히지 않는다 (연타 토글·질문 카드 tap)
  for (const dev of DEVICES.filter((d) => d.name === 'pixel7-portrait' || d.name === 'ipad-portrait')) {
    const context = await browser.newContext({ viewport: dev.viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' });
    const page = await context.newPage();
    await page.goto(`${base}/?fixture=debate-role-lead`);
    await page.waitForSelector('.lead-overlay', { timeout: 5000 });
    await page.locator('label[for="burst-toggle"]').scrollIntoViewIfNeeded();
    const hit = await page.evaluate(() => {
      const out = {};
      for (const [k, sel] of [['burst', 'label[for="burst-toggle"]'], ['card', 'label[for^="line1-q-"]']]) {
        const r = document.querySelector(sel).getBoundingClientRect();
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        out[k] = { blocked: !!el?.closest('.lead-overlay'), hit: el ? el.tagName.toLowerCase() + '.' + el.className : null };
      }
      out.overlay = !!document.querySelector('.lead-overlay');
      return out;
    });
    await page.locator('label[for="burst-toggle"]').tap();
    await page.locator('label[for^="line1-q-"]').first().tap();
    const after = await page.evaluate(() => ({ burst: document.getElementById('burst-toggle')?.checked, q: document.querySelector('input[name="line1-q"]:checked')?.value ?? null, overlay: !!document.querySelector('.lead-overlay') }));
    add('U2', `카운트다운 중 터치로 초안 작성 @ ${dev.name}`, hit.overlay && !hit.burst.blocked && !hit.card.blocked && after.burst && after.q, { hit, after });
    if (dev.name === 'pixel7-portrait') await page.screenshot({ path: path.join(outDir, `fold-debate-role-lead-${dev.name}.png`) });
    await context.close();
  }

  // U3: 맨 아래(최신 줄)를 보던 원문 상자는 회전해도 최신 줄에 붙어 있고, 위로 올려 둔 상자는 끌어내리지 않는다
  {
    const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' });
    const page = await context.newPage();
    await page.goto(`${base}/?fixture=debate-role-myturn`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.transcript .line');
    const lastVisible = () =>
      page.evaluate(() => {
        const box = document.querySelector('.transcript');
        const rows = box.querySelectorAll('.line');
        const b = box.getBoundingClientRect();
        const l = rows[rows.length - 1].getBoundingClientRect();
        return { visible: l.top >= b.top - 1 && l.bottom <= b.bottom + 1, scrollTop: Math.round(box.scrollTop), max: box.scrollHeight - box.clientHeight, clientHeight: box.clientHeight };
      });
    const s0 = await lastVisible();
    await page.setViewportSize({ width: 915, height: 412 });
    await page.waitForTimeout(300);
    const s1 = await lastVisible();
    await page.setViewportSize({ width: 412, height: 915 });
    await page.waitForTimeout(300);
    const s2 = await lastVisible();
    add('U3a', '원문 상자: 세로 → 가로 → 세로 회전 뒤에도 최신 줄이 보임', s0.visible && s1.visible && s2.visible && s1.max > 0, { s0, s1, s2 });
    await page.evaluate(() => {
      const box = document.querySelector('.transcript');
      box.scrollTop = 0;
      box.dispatchEvent(new Event('scroll'));
    });
    await page.waitForTimeout(100);
    await page.setViewportSize({ width: 915, height: 412 });
    await page.waitForTimeout(300);
    const s3 = await lastVisible();
    add('U3b', '원문 상자: 위로 올려 읽던 중이면 회전해도 끌어내리지 않음', s3.scrollTop === 0, s3);
    await context.close();
  }

  // U4: 포커스 — 튜토리얼 끝 단계에서도 '다음'에 포커스 유지 / 기권 대화상자는 '취소'에 첫 포커스, Esc로 닫으면 연 버튼으로 복귀
  {
    const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, locale: 'ko-KR' });
    const page = await context.newPage();
    await page.goto(`${base}/?fixture=briefing-role-tutorial`, { waitUntil: 'networkidle' });
    await page.locator('.tutorial button', { hasText: '다음' }).focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('Enter');
    const tut = await page.evaluate(() => ({ focus: document.activeElement?.textContent?.trim(), count: document.querySelector('.tut-count')?.textContent?.trim(), ariaDisabled: document.activeElement?.getAttribute('aria-disabled') }));
    add('U4a', "튜토리얼: Enter로 5단계까지 넘긴 뒤에도 포커스가 '다음' 버튼에 남음 (aria-disabled)", tut.focus?.includes('다음') && tut.count?.startsWith('단계 5/5') && tut.ariaDisabled === 'true', tut);

    await page.goto(`${base}/?fixture=debate-role-myturn`, { waitUntil: 'networkidle' });
    await page.locator('.forfeit-bar > button').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('dialog[open]');
    const first = await page.evaluate(() => document.activeElement?.textContent?.trim());
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    const back = await page.evaluate(() => ({ open: !!document.querySelector('dialog[open]'), focus: document.activeElement?.textContent?.trim() }));
    add('U4b', "기권 대화상자: 첫 포커스 '취소' → Esc로 닫으면 '이 판 기권하기'로 포커스 복귀", first === '취소' && !back.open && back.focus === '이 판 기권하기', { first, back });
    await context.close();
  }

  // U5: 자유 줄 안내 문구가 입력칸에 잘리지 않는다 (폰 세로·가로)
  for (const dev of DEVICES.filter((d) => d.name.startsWith('pixel7'))) {
    const context = await browser.newContext({ viewport: dev.viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' });
    const page = await context.newPage();
    await page.goto(`${base}/?fixture=debate-role-burst`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#line1-text');
    await page.fill('#line1-text', '');
    const fit = await page.evaluate(() => {
      const el = document.getElementById('line1-text');
      const cs = getComputedStyle(el);
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const need = Math.ceil(ctx.measureText(el.placeholder).width);
      const room = Math.floor(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
      return { placeholder: el.placeholder, need, room };
    });
    add('U5', `자유 줄 안내 문구가 입력칸 안에 다 보임 @ ${dev.name}`, fit.need <= fit.room, fit);
    await context.close();
  }
  // U6: 화면 키보드 (에뮬레이션: 실제 소프트 키보드는 뜨지 않으므로 visualViewport 변화를 흉내 낸다)
  //  a) iOS Safari식 — 레이아웃 뷰포트는 그대로, visualViewport만 줄어듦 → 막대가 키보드 위로(--kb), 입력란이 막대 위에 보임
  //  b) Android Chrome식 — interactive-widget=resizes-content로 창 높이 자체가 줄어듦 → 입력란이 막대 위에 보임
  {
    const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' });
    await context.addInitScript(() => {
      const fake = new EventTarget();
      let h = null;
      for (const [k, get] of [
        ['height', () => h ?? window.innerHeight],
        ['width', () => window.innerWidth],
        ['offsetTop', () => 0],
        ['offsetLeft', () => 0],
        ['pageTop', () => window.scrollY],
        ['scale', () => 1],
      ])
        Object.defineProperty(fake, k, { get });
      Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
      window.__kb = (px) => {
        h = px == null ? null : window.innerHeight - px;
        fake.dispatchEvent(new Event('resize'));
      };
    });
    const page = await context.newPage();
    await page.goto(`${base}/?fixture=debate-role-burst`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#line1-text');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.focus('#line1-text');
    await page.evaluate(() => window.__kb(330));
    await page.waitForTimeout(200);
    const a = await page.evaluate(() => {
      const i = document.getElementById('line1-text').getBoundingClientRect();
      const d = document.querySelector('.dock').getBoundingClientRect();
      const visBottom = window.visualViewport.height;
      return {
        kbVar: getComputedStyle(document.documentElement).getPropertyValue('--kb').trim(),
        dataKb: document.documentElement.hasAttribute('data-kb'),
        turnbar: getComputedStyle(document.querySelector('.turnbar')).position,
        inputTop: Math.round(i.top),
        inputBottom: Math.round(i.bottom),
        dockTop: Math.round(d.top),
        dockBottom: Math.round(d.bottom),
        visBottom,
      };
    });
    add('U6a', '화면 키보드(iOS식 에뮬레이션): 제출 막대가 키보드 위, 자유 줄 입력란이 막대 위에 보임', a.kbVar === '330px' && a.dataKb && a.turnbar === 'static' && a.dockBottom <= a.visBottom + 1 && a.inputBottom <= a.dockTop && a.inputTop >= 0, a);
    await page.screenshot({ path: path.join(outDir, 'fold-keyboard-ios-emulated-pixel7-portrait.png') });
    await page.evaluate(() => {
      document.activeElement.blur();
      window.__kb(null);
    });
    await page.waitForTimeout(150);
    const closed = await page.evaluate(() => ({ dataKb: document.documentElement.hasAttribute('data-kb'), kbVar: getComputedStyle(document.documentElement).getPropertyValue('--kb').trim() }));
    add('U6a2', '키보드가 닫히면 원래대로 (data-kb 해제, --kb 0)', !closed.dataKb && closed.kbVar === '0px', closed);
    await context.close();
  }
  {
    const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' });
    const page = await context.newPage();
    await page.goto(`${base}/?fixture=debate-role-burst`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#line1-text');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.focus('#line1-text');
    await page.setViewportSize({ width: 412, height: 560 });
    await page.waitForTimeout(300);
    const b = await page.evaluate(() => {
      const i = document.getElementById('line1-text').getBoundingClientRect();
      const d = document.querySelector('.dock').getBoundingClientRect();
      return { dataKb: document.documentElement.hasAttribute('data-kb'), inputTop: Math.round(i.top), inputBottom: Math.round(i.bottom), dockTop: Math.round(d.top), innerHeight: window.innerHeight };
    });
    add('U6b', '화면 키보드(Android식 에뮬레이션, 창 높이 915→560): 자유 줄 입력란이 막대 위에 보임', b.dataKb && b.inputBottom <= b.dockTop && b.inputTop >= 0, b);
    await context.close();
  }
  return { ok: checks.every((c) => c.ok), checks };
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
  let ux = null;
  if (args['ux-only']) {
    try {
      ux = await uxChecks(browser, base);
      for (const c of ux.checks) console.log(`${c.ok ? '\u{2714}' : '\u{2718}'} [${c.id}] ${c.name}${c.ok ? '' : ` — ${JSON.stringify(c.detail)}`}`);
      console.log(`UX 점검 ${ux.checks.filter((c) => c.ok).length}/${ux.checks.length} 통과`);
      if (!ux.ok) process.exitCode = 1;
    } finally {
      await browser.close();
      srv?.server.close();
    }
    return;
  }
  try {
    results = await shootAll(browser, base);
    smoke = await keyboardSmoke(browser, base);
    interactions = await interactionShots(browser, base);
    ux = await uxChecks(browser, base);
    for (const c of ux.checks) console.log(`${c.ok ? '\u{2714}' : '\u{2718}'} [${c.id}] ${c.name}${c.ok ? '' : ` — ${JSON.stringify(c.detail)}`}`);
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
    summary: {
      screenshots: results.length,
      failed: failed.length,
      keyboardSmoke: smoke?.ok ?? false,
      interactionShots: interactions.filter((i) => i.ok).length + '/' + interactions.length,
      uxChecks: ux ? `${ux.checks.filter((c) => c.ok).length}/${ux.checks.length}` : '0/0',
    },
    results,
    keyboardSmoke: smoke,
    interactionShots: interactions,
    uxChecks: ux,
  };
  await writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`\n스크린샷 ${results.length}장, 실패 ${failed.length} · 키보드 스모크 ${smoke?.ok ? '통과' : '실패'} → ${path.relative(repoRoot, path.join(outDir, 'report.json'))}`);
  console.log(`UX 점검 ${ux ? `${ux.checks.filter((c) => c.ok).length}/${ux.checks.length} 통과` : '실행 안 됨'}`);
  if (failed.length || !smoke?.ok || interactions.some((i) => !i.ok) || !ux?.ok) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
