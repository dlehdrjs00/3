#!/usr/bin/env node
/**
 * 《악마의 편집》 추가 레이아웃 점검 — Pixel 7 가로 · iPad 세로를 "새 컨텍스트"(Playwright 기기 프리셋)로 열어 짧은 1판 완주
 *
 *   cd /home/user/3 && node tests/e2e/layouts.mjs          (약 4분)
 *   옵션: --no-build (dist 재사용, full-round.mjs와 동시에 돌릴 때)  --port=19121
 *
 * 기기 (모두 Chromium 에뮬레이션 — 실기기 아님)
 *   desktop           1280×800 (방장, 마우스 click)
 *   ipad-portrait     devices['iPad (gen 7)'] 810×1080 — iPad Safari 실엔진 아님 (배역 B), tap
 *   pixel7-landscape  devices['Pixel 7 landscape'] 863×360 — Android Chrome 에뮬레이션 (배심원), tap
 *
 * 추가: 공방 중 배심원 좌석을 localStorage 세션 복사로 새 컨텍스트(Pixel 7 세로)에서 resume
 *       → 같은 좌석·역할 복귀, 원래 기기는 '다른 곳에서 접속' 안내 → [이 기기에서 다시 이어서 하기]로 되찾기
 *       iPad 세로(배역) 공방 중 새로고침 복귀, 데스크톱(방장) 공개 단계 새로고침 후 방장 권한 유지
 * 결과: artifacts/e2e/layout-<단계>-<기기>.png, artifacts/e2e/layouts-report.json
 */
import path from 'node:path';
import {
  REPO_ROOT,
  attachTracking,
  buildClient,
  createRecorder,
  environmentInfo,
  loadPlaywright,
  makePlayer,
  shoot,
  sleep,
  stageOf,
  startServer,
  waitStage,
  waitUntil,
  writeJson,
} from './lib.mjs';

const { chromium, devices } = loadPlaywright();
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = 'true'] = a.replace(/^--/, '').split('=');
    return [k, v];
  }),
);
const PORT = Number(args.port ?? 19121);
const OUT = path.join(REPO_ROOT, 'artifacts', 'e2e');
const strip = (d) => {
  const { defaultBrowserType, ...rest } = d;
  return rest;
};

const SPECS = [
  { name: 'desktop', label: '데스크톱 1280×800', emulation: 'Chromium 데스크톱', input: 'mouse', nick: '하준', contextOptions: { viewport: { width: 1280, height: 800 } } },
  { name: 'ipad-portrait', label: "iPad (gen 7) 세로 (devices['iPad (gen 7)'])", emulation: 'iPad 뷰포트·UA 에뮬레이션 — Chromium 엔진, iPad Safari 실엔진 아님', input: 'touch', nick: '지우', contextOptions: strip(devices['iPad (gen 7)']) },
  { name: 'pixel7-landscape', label: "Pixel 7 가로 (devices['Pixel 7 landscape'])", emulation: 'Android Chrome 에뮬레이션 (Chromium)', input: 'touch', nick: '유나', contextOptions: strip(devices['Pixel 7 landscape']) },
];

const rec = createRecorder();
const { log, check } = rec;
const shots = [];
const observations = [];
let server;
let browser;
let players = [];

const act = (p, sel) => (p.input === 'touch' ? p.page.locator(sel).first().tap() : p.page.locator(sel).first().click());
const actText = (p, sel, text) => (p.input === 'touch' ? p.page.locator(sel, { hasText: text }).first().tap() : p.page.locator(sel, { hasText: text }).first().click());
const seatOf = (p) => p.view?.you?.seatId;
const textOf = (p, sel) => p.page.locator(sel).first().textContent({ timeout: 3000 }).then((t) => (t ?? '').trim()).catch(() => null);

async function shotAll(stage, list = players) {
  await Promise.all(list.map((p) => shoot(p, `layout-${stage}`, OUT, rec, shots)));
}

async function waitTurnOpen(p, t, timeout = 40_000) {
  await waitUntil(
    () => {
      const d = p.view?.round?.debate;
      return d && d.kind === 'role' && d.turnIndex === t && Date.now() >= d.startedAt + t * d.turnMs;
    },
    { timeout, label: `${p.name} 턴 ${t + 1}` },
  );
}

const waitSubmitEnabled = (p) => p.page.waitForSelector('.submit-row button:not([disabled])', { timeout: 10_000 });

async function main() {
  const started = Date.now();
  let env = null;
  let fatal = null;
  const takeover = {};
  try {
    if (args['no-build'] !== 'true') buildClient(rec);
    server = await startServer({ port: PORT, rec, label: 'layout-server' });
    browser = await chromium.launch();
    env = environmentInfo(browser);
    for (const s of SPECS) players.push(await makePlayer(browser, s));
    const [host, ipadP, pixelL] = players;

    await Promise.all(players.map((p) => p.page.goto(server.base, { waitUntil: 'networkidle' })));
    await shotAll('01-home');
    await act(host, '#nick');
    await host.page.keyboard.type(host.nick);
    await actText(host, 'button', '방 만들기');
    await waitUntil(() => stageOf(host) === 'lobby', { label: '방장 로비' });
    const code = host.view.roomCode;
    for (const p of [ipadP, pixelL]) {
      await act(p, '#nick');
      await p.page.keyboard.type(p.nick);
      await act(p, '#code');
      await p.page.keyboard.type(code);
      await act(p, 'form.home-form button[type="submit"]');
      await waitUntil(() => stageOf(p) === 'lobby', { label: `${p.name} 로비` });
    }
    await waitUntil(() => players.every((p) => p.view.players.length === 3), { label: '3명' });
    for (let i = 0; i < 2; i++) {
      await act(host, 'button[aria-label="라운드 하나 줄이기"]');
      await waitUntil(() => host.view.settings.rounds === 2 - i, { label: `라운드 ${2 - i}` });
    }
    await shotAll('02-lobby');
    await actText(host, 'button', '게임 시작');
    await waitStage(players, 'briefing', { roundIndex: 0 });
    const r = host.view.round;
    const A = players.find((p) => seatOf(p) === r.roles.A);
    const B = players.find((p) => seatOf(p) === r.roles.B);
    const J = players.find((p) => r.jurors.includes(seatOf(p)));
    check('LY1', '역할: A=데스크톱, B=iPad 세로, 배심원=Pixel 7 가로', A === host && B === ipadP && J === pixelL, { A: A?.name, B: B?.name, J: J?.name });
    await shotAll('03-briefing');
    for (const p of [ipadP, pixelL]) {
      for (let i = 0; i < 2; i++) await p.page.locator('.tutorial button', { hasText: '다음' }).tap();
    }
    await Promise.all([ipadP, pixelL].map((p) => p.page.locator('.tutorial').screenshot({ path: path.join(OUT, `layout-03b-tutorial-step3-${p.name}.png`) }).catch(() => null)));
    await act(A, '.ready-panel button.btn-large');
    await act(B, '.ready-panel button.btn-large');
    await waitStage(players, 'debate', { roundIndex: 0, timeout: 10_000 });
    // 관찰 O2: 공방 시작 3초 카운트다운 동안 터치 기기(배역 B)에서 작성기를 누를 수 있는지 (중앙 지점의 최상위 요소)
    {
      const o = await B.page.evaluate(() => {
        const el = document.querySelector('label[for="burst-toggle"]');
        const ov = document.querySelector('.lead-overlay');
        if (!el) return { target: false, overlay: !!ov };
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { target: true, overlay: !!ov, blocked: !!hit?.closest('.lead-overlay'), hit: hit ? `${hit.tagName.toLowerCase()}.${hit.className}` : null };
      });
      observations.push({ id: 'O2', device: B.name, title: '공방 시작 3초 카운트다운 동안 작성기 터치가 오버레이에 막히는지', ...o });
      log(`관찰 O2 카운트다운 중 작성기 터치: 오버레이 ${o.overlay} · 막힘 ${o.blocked} (${o.hit})`);
    }

    // 턴 1 A: 강제 질문 (첫 카드) / 턴 2 B: 선서 답
    await waitTurnOpen(A, 0);
    await A.page.locator('label[for^="line1-q-"]').first().click();
    await waitSubmitEnabled(A);
    await act(A, '.submit-row button');
    await waitTurnOpen(B, 1);
    await waitSubmitEnabled(B);
    await shotAll('04-debate-role-draft', [B]);
    await act(B, '.submit-row button');
    await waitUntil(() => (B.view.round.debate.lines?.length ?? 0) >= 2, { label: '2줄' });
    await sleep(400);
    await shotAll('04-debate');

    // 좌석 넘겨받기: 배심원 세션을 새 컨텍스트(Pixel 7 세로)로 복사해 resume
    const saved = await J.page.evaluate(() => localStorage.getItem('de:session'));
    const ctx2 = await browser.newContext({ ...strip(devices['Pixel 7']), deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    await ctx2.addInitScript((s) => {
      try {
        if (!sessionStorage.getItem('e2e-seeded')) {
          localStorage.setItem('de:session', s);
          sessionStorage.setItem('e2e-seeded', '1');
        }
      } catch {
        /* 무시 */
      }
    }, saved);
    const page2 = await ctx2.newPage();
    const P2 = { name: 'pixel7-portrait-takeover', input: 'touch', page: page2, ctx: ctx2, view: null, version: 0, frames: [], sent: [], receipts: [], cmdTypes: new Map(), console: [], pageErrors: [], sockets: 0 };
    attachTracking(P2, page2);
    const t0 = Date.now();
    await page2.goto(server.base, { waitUntil: 'domcontentloaded' });
    await waitUntil(() => P2.view?.round?.stage === 'debate' && J.replacedAt, { timeout: 15_000, label: '새 기기 resume + 원래 기기 replaced' });
    await page2.waitForSelector('#screen-title');
    await J.page.waitForSelector('.banner-warn', { timeout: 5000 });
    takeover.resumeMs = Date.now() - t0;
    takeover.seat = { original: seatOf(J), newDevice: P2.view.you.seatId };
    takeover.role = P2.view.round.myRole;
    takeover.newTitle = await textOf(P2, '#screen-title');
    takeover.banner = await textOf(J, '.banner-warn');
    check('LY2', '세션 복사로 새 기기(Pixel 7 세로) resume → 같은 좌석·배심원 대기 화면, 원래 기기에 "다른 곳에서 접속" 안내', takeover.seat.original === takeover.seat.newDevice && takeover.role === 'juror' && takeover.newTitle === '공방 진행 중' && (takeover.banner ?? '').includes('다시 이어서 하기'), takeover);
    await shoot(P2, 'layout-05-takeover', OUT, rec, shots);
    await shoot(J, 'layout-05-replaced', OUT, rec, shots);
    // 원래 기기에서 되찾기
    const back0 = Date.now();
    await J.page.locator('.banner-warn button').tap();
    await waitUntil(() => (J.joinedAt ?? 0) > back0 && P2.replacedAt, { timeout: 15_000, label: '원래 기기 되찾기' });
    await J.page.waitForSelector('.banner-warn', { state: 'detached', timeout: 5000 }).catch(() => null);
    takeover.reclaimMs = Date.now() - back0;
    takeover.reclaimedConn = await textOf(J, '.statusbar .conn');
    check('LY3', '원래 기기에서 [이 기기에서 다시 이어서 하기] → 같은 좌석 복귀, 새 기기는 replaced', seatOf(J) === takeover.seat.original && (takeover.reclaimedConn ?? '').includes('연결됨') && !!P2.replacedAt, { reclaimMs: takeover.reclaimMs, conn: takeover.reclaimedConn });
    takeover.takeoverConsole = P2.console;
    await ctx2.close();

    // iPad 세로(배역 B) 공방 중 새로고침 → 같은 좌석·역할로 복귀
    {
      const before = JSON.parse(await B.page.evaluate(() => localStorage.getItem('de:session')));
      const t0r = Date.now();
      await B.page.reload({ waitUntil: 'domcontentloaded' });
      await waitUntil(() => (B.joinedAt ?? 0) > t0r && B.view?.round?.stage === 'debate', { timeout: 15_000, label: 'iPad 새로고침 복귀' });
      await B.page.waitForSelector('.composer', { timeout: 10_000 });
      const ms = Date.now() - t0r;
      const lines = await B.page.locator('.transcript .line').count();
      check('LY5', `iPad 세로(배역 B) 공방 중 새로고침 → ${ms}ms 안에 같은 좌석·같은 역할·원문 ${lines}줄로 복귀`, seatOf(B) === before.seatId && B.view.round.myRole === 'B' && lines >= 2, { seat: seatOf(B), before: before.seatId, role: B.view.round.myRole, ms, lines }, B.name);
    }

    await waitStage(players, 'cut', { roundIndex: 0, timeout: 190_000 });
    await shotAll('06-cut');
    const vs = A.view.round.cut.validStarts;
    await A.page.locator(`#cut-opt-${vs[0]}`).click();
    await act(A, 'section[aria-labelledby="preview-h"] button.btn-primary');
    await A.page.waitForSelector('dialog[open]');
    await shoot(A, 'layout-06b-cut-dialog', OUT, rec, shots);
    await act(A, 'dialog[open] .dialog-actions .btn-primary');
    await B.page.locator(`#cut-opt-${vs[vs.length - 1]}`).tap();
    await shoot(B, 'layout-06b-cut-selected', OUT, rec, shots);
    await act(B, 'section[aria-labelledby="preview-h"] button.btn-primary');
    await B.page.waitForSelector('dialog[open]');
    await act(B, 'dialog[open] .dialog-actions .btn-primary');
    await waitStage(players, 'jury', { roundIndex: 0, timeout: 15_000 });
    await shotAll('07-jury');
    for (const sel of ['label[for="issueA-true"]', 'label[for="issueB-hold"]', 'label[for="apology-hold"]']) await J.page.locator(sel).tap();
    await shoot(J, 'layout-07b-ballot-filled', OUT, rec, shots);
    await act(J, 'section.ballot button.btn-primary');
    await J.page.waitForSelector('dialog[open]');
    await act(J, 'dialog[open] .dialog-actions .btn-primary');
    await waitStage(players, 'reveal', { roundIndex: 0, timeout: 15_000 });
    await sleep(300);
    await shotAll('08-reveal');
    const rv = host.view.round.reveal;
    check('LY4', `1판 공개: ${rv.status} (배심원 1명, 두 쟁점 중 하나 보류)`, rv.status === 'ranked' && rv.score?.validBallots === 1, { status: rv.status, score: rv.score });
    // 데스크톱(방장) 공개 단계에서 새로고침 → 방장 권한 그대로 복귀
    {
      const t0r = Date.now();
      await host.page.reload({ waitUntil: 'domcontentloaded' });
      await waitUntil(() => (host.joinedAt ?? 0) > t0r && host.view?.round?.stage === 'reveal', { timeout: 15_000, label: '방장 새로고침 복귀' });
      await host.page.waitForSelector('.next-panel button.btn-primary', { timeout: 10_000 });
      const label = await textOf(host, '.next-panel button.btn-primary');
      check('LY6', `데스크톱(방장) 공개 화면에서 새로고침 → ${Date.now() - t0r}ms 안에 방장으로 복귀, [${label}] 버튼 유지`, host.view.you.isHost && label === '최종 결과 보기', { isHost: host.view.you.isHost, label }, host.name);
    }
    await actText(host, 'button', '최종 결과 보기');
    await waitStage(players, 'ended', { timeout: 10_000 });
    await shotAll('09-ended');
  } catch (e) {
    fatal = String(e?.stack ?? e);
    check('FATAL', '레이아웃 시나리오 중단', false, fatal.split('\n').slice(0, 4).join(' | '));
    try {
      await shotAll('99-failure');
    } catch {
      /* 무시 */
    }
  } finally {
    for (const p of players) {
      const errs = p.console.filter((c) => c.type === 'error');
      check('LQ1', `콘솔 오류 ${errs.length}개 · 페이지 오류 ${p.pageErrors.length}개`, errs.length === 0 && p.pageErrors.length === 0, { console: p.console.slice(0, 10), pageErrors: p.pageErrors }, p.name);
    }
    const bad = shots.filter((s) => s.horizontalOverflow && !s.horizontalOverflow.ok);
    check('LQ2', `가로 스크롤 없음 (${shots.length}장)`, shots.length > 0 && bad.length === 0, bad.map((s) => `${s.stage}-${s.device} ${s.horizontalOverflow.scrollWidth}>${s.horizontalOverflow.innerWidth}`));
    const small = shots.filter((s) => s.device !== 'desktop' && s.smallTargets?.length);
    check('LQ3', '모바일 터치 대상 ≥ 44px', small.length === 0, small.map((s) => ({ shot: `${s.stage}-${s.device}`, small: s.smallTargets.slice(0, 4) })));
    const ov = shots.filter((s) => s.overlappingLines?.length);
    check('LQ4', '원문 줄끼리 겹침 없음', ov.length === 0, ov.map((s) => ({ shot: `${s.stage}-${s.device}`, overlaps: s.overlappingLines.slice(0, 3) })));
    const failed = rec.checks.filter((c) => !c.ok);
    await writeJson(path.join(OUT, 'layouts-report.json'), {
      generatedAt: new Date().toISOString(),
      command: 'cd /home/user/3 && node tests/e2e/layouts.mjs',
      environment: env,
      devices: SPECS.map((s) => ({ name: s.name, label: s.label, emulation: s.emulation, input: s.input, viewport: s.contextOptions.viewport, isMobile: !!s.contextOptions.isMobile, hasTouch: !!s.contextOptions.hasTouch, userAgent: s.contextOptions.userAgent ?? null, deviceScaleFactor: 1 })),
      durationMs: Date.now() - started,
      summary: { checks: rec.checks.length, failed: failed.length, failedIds: failed.map((c) => `${c.id}${c.device ? `@${c.device}` : ''}`), screenshots: shots.length, fatal: fatal ? fatal.split('\n')[0] : null },
      checks: rec.checks,
      takeover,
      observations,
      screenshots: shots,
      timeline: rec.timeline,
    });
    try {
      await browser?.close();
    } catch {
      /* 무시 */
    }
    await server?.stop();
    log(`검사 ${rec.checks.length}개 중 실패 ${failed.length}개 · 스크린샷 ${shots.length}장 → artifacts/e2e/layouts-report.json`);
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
    process.exit(130);
  });
}

main();
