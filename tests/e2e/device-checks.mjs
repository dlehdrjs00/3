#!/usr/bin/env node
/**
 * 《악마의 편집》 기기 점검 E2E — 실서버 + 실제 빌드 클라이언트, Chromium 기기 에뮬레이션 (실기기 아님)
 *
 *   cd /home/user/3 && node tests/e2e/device-checks.mjs          (약 8분: 실시간 2판, 포트 19140~19142)
 *   옵션: --rounds=1  1판만 (Pixel 배역 + iPad 배심원 항목만, 약 5분)
 *         --dist=<폴더>  이미 빌드한 클라이언트 폴더를 그대로 사용 (기본: 임시 폴더에 새로 vite build)
 *         --port=19140   서버 포트 (기기별 TCP 중계는 +1, +2). 19140~19149 안에서
 *         --out=<폴더>   결과 폴더 (기본 artifacts/e2e-device)
 *
 * 사람이 Android Chrome·iPad Safari 실기기로 확인할 항목(docs/device-matrix.md)을 실기기 전에 Chromium으로 최대한 재현한다.
 * 결과는 모두 "Chromium 에뮬레이션"이다. WebKit(iPad Safari)·실제 화면 키보드·실제 IME 앱·실제 회전 센서는 없다.
 *
 * 기기 (3인)
 *   desktop  1280×800 마우스 — 방장
 *   pixel7   devices['Pixel 7'] 412×839 터치 (Android Chrome 흉내), 서버와의 사이에 TCP 중계(+1)
 *   ipad7    devices['iPad (gen 7)'] 810×1080 터치 (iPad Safari 흉내 — 엔진은 Chromium), TCP 중계(+2)
 *
 * 1판: A=desktop(첫 발언) · B=pixel7 · 배심원=ipad7     2판: 배역 = ipad7(첫 발언)·desktop, 배심원 = pixel7
 *
 * 점검 (결과 artifacts/e2e-device/report.json, 스크린샷 artifacts/e2e-device/*.png)
 *  D1 한글 IME: 조합 중 Enter 미전송 · 조합 중 [제출] 탭 미전송 + 글자 보존 + 보이는 안내 · 확정 후 제출 = 확정 원문
 *  D2 15자 계약(앞뒤 공백 포함): ' '+13자+' ' → 15/15 제출·원문 그대로 커밋 / 15자+공백 → 16/15 불가 / 공백만 → 불가
 *  D3 화면 키보드: 뷰포트 높이 축소(Android resizes-content 방식) + iPad는 visualViewport만 줄이는 iOS 방식 JS 흉내
 *  D4 회전: 공방 초안 유지·제출 / 발췌 선택 유지·봉인 / 배심 선택 유지·투표
 *  D5 화면 잠금·앱 전환·끊김: (a) 숨김+오프라인+동결 20초 — pixel7은 소켓이 닫히는 경우, ipad7은 반쯤 열린(좀비) 소켓
 *     (b) 2초 미만 짧은 끊김은 다른 좌석에 '끊김'이 보이지 않음 (c) 새로고침 복귀
 *  D6 재접속해도 마감·유예가 다시 시작되지 않음: 공방 turnDeadline, 발췌·배심 유예 deadline·graceUsed
 */
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import {
  REPO_ROOT,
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
import {
  buildClientTo,
  createLinkProxy,
  fakeVisualViewport,
  installEventLog,
  readEventLog,
  restoreVisualViewport,
  rotate,
  setLifecycle,
  setPageVisibility,
  verifyServedBuild,
  visibleInViewport,
} from './device-lib.mjs';

const { chromium, devices } = loadPlaywright();

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = 'true'] = a.replace(/^--/, '').split('=');
    return [k, v];
  }),
);
const PORT = Number(args.port ?? 19140);
const ROUNDS = Number(args.rounds ?? 2) >= 2 ? 2 : 1;
const OUT = args.out && args.out !== 'true' ? path.resolve(args.out) : path.join(REPO_ROOT, 'artifacts', 'e2e-device');
const COMMAND = `cd /home/user/3 && node tests/e2e/device-checks.mjs${process.argv.slice(2).length ? ' ' + process.argv.slice(2).join(' ') : ''}`;

const strip = (d) => {
  const { defaultBrowserType, ...rest } = d;
  return rest;
};

const SPECS = {
  desk: {
    name: 'desktop',
    label: '데스크톱 1280×800 (마우스)',
    emulation: 'Chromium 데스크톱',
    input: 'mouse',
    nick: '하린',
    contextOptions: { viewport: { width: 1280, height: 800 } },
  },
  pixel: {
    name: 'pixel7',
    label: "Pixel 7 (devices['Pixel 7'] 412×839, 터치)",
    emulation: 'Android Chrome 에뮬레이션 — Chromium, isMobile·hasTouch, Android UA (실기기 아님)',
    input: 'touch',
    nick: '태오',
    contextOptions: strip(devices['Pixel 7']),
    portrait: devices['Pixel 7'].viewport,
    landscape: devices['Pixel 7 landscape'].viewport,
    kbViewport: { width: devices['Pixel 7'].viewport.width, height: 500 },
  },
  ipad: {
    name: 'ipad7',
    label: "iPad gen 7 (devices['iPad (gen 7)'] 810×1080, 터치)",
    emulation: 'iPad Safari 흉내 — 뷰포트·UA만 iPad, 엔진은 Chromium(WebKit 아님), isMobile·hasTouch (실기기 아님)',
    input: 'touch',
    nick: '나래',
    contextOptions: strip(devices['iPad (gen 7)']),
    portrait: devices['iPad (gen 7)'].viewport,
    landscape: devices['iPad (gen 7) landscape'].viewport,
    kbViewport: { width: devices['iPad (gen 7)'].viewport.width, height: 700 },
    /** iOS 방식 흉내: 레이아웃 뷰포트는 1080 그대로, visualViewport 높이만 680 (화면 키보드 약 400px) */
    iosVisualHeight: 680,
  },
};

const rec = createRecorder();
const { log, check } = rec;
const shots = [];
const measures = {};
const notes = [];

let server = null;
let browser = null;
let players = [];
let desk;
let pixel;
let ipad;
const proxies = {};
let buildDir = null;
let tempBuild = false;

/* ───────────── 작은 도우미 ───────────── */

const seatOf = (p) => p.view?.you?.seatId;
const findBySeat = (seat) => players.find((p) => seatOf(p) === seat);
const roundOf = (p) => p.view?.round ?? null;
const debateOf = (p) => p.view?.round?.debate;
const cutOf = (p) => p.view?.round?.cut;
const juryOf = (p) => p.view?.round?.jury;
const linesN = (p) => debateOf(p)?.lines?.length ?? 0;
const submits = (p) => p.sent.filter((s) => s.type === 'submitTurn').length;
const atMs = async (t) => {
  const w = t - Date.now();
  if (w > 0) await sleep(w);
};
const fmtT = (ms) => `${(ms / 1000).toFixed(1)}초`;
const graphemes = (s) => [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(s.normalize('NFC'))].length;

function dev(p) {
  return p.name;
}

async function shot(p, step) {
  return shoot(p, step, OUT, rec, shots);
}

/** 보이는 화면(뷰포트)만 촬영 — 화면 키보드·회전 상태를 그대로 보여 주기 위해 */
async function viewportShot(p, step) {
  const file = path.join(OUT, `${step}-${p.name}.png`);
  try {
    await p.page.screenshot({ path: file, fullPage: false });
    shots.push({ stage: step, device: p.name, file: path.relative(REPO_ROOT, file), viewportOnly: true });
  } catch (e) {
    notes.push(`스크린샷 실패 ${step}-${p.name}: ${e}`);
  }
}

/** 각 단계를 실행하되, 실패해도 전체를 멈추지 않고 실패 검사로 남긴다 */
async function step(id, title, p, fn) {
  try {
    return await fn();
  } catch (e) {
    check(id, `${title} — 실행 중 오류`, false, { error: String(e?.message ?? e).split('\n').slice(0, 3).join(' | ') }, p ? dev(p) : undefined);
    try {
      if (p) await shot(p, `err-${id}`);
    } catch {
      /* 무시 */
    }
    return null;
  }
}

function framesSince(p, since) {
  const out = [];
  for (const f of p.frames) {
    if (f.at < since) continue;
    let m;
    try {
      m = JSON.parse(f.raw);
    } catch {
      continue;
    }
    const v = m.t === 'state' ? m.view : m.t === 'joined' ? m.result?.view : m.t === 'receipt' ? m.receipt?.view : null;
    out.push({ at: f.at, t: m.t, view: v });
  }
  return out;
}

/** p가 since 이후 받은 뷰 중 seat가 끊김(connected=false)으로 나온 것 */
function offlineSeenBy(p, seat, since, until = Infinity) {
  return framesSince(p, since)
    .filter((f) => f.at <= until && f.view?.players?.some((x) => x.seatId === seat && x.connected === false))
    .map((f) => ({ at: f.at, t: f.t }));
}

async function composerState(p, line = 1) {
  return p.page.evaluate((line) => {
    const q = (s) => document.querySelector(s);
    const inp = q(`#line${line}-text`);
    const btn = q('.submit-row button');
    return {
      value: inp ? inp.value : null,
      counter: q(`#line${line}-count`)?.textContent?.trim() ?? null,
      over: !!q(`#line${line}-count`)?.classList.contains('over'),
      err: q(`#line${line}-err`)?.textContent?.trim() ?? null,
      disabled: btn ? btn.disabled : null,
      button: btn?.textContent?.trim() ?? null,
      reason: q('#submit-reason')?.textContent?.trim() ?? null,
      active: document.activeElement?.id || document.activeElement?.tagName?.toLowerCase() || null,
    };
  }, line);
}

/** 줄 n을 자유 줄 종류로 (터치) */
async function ensureFree(p, line = 1) {
  const has = await p.page.locator(`#line${line}-text`).count();
  if (has) return true;
  const pill = p.page.locator(`label[for="line${line}-mode-free"]`);
  if ((await pill.count()) && (await p.page.locator(`#line${line}-mode-free`).isEnabled())) {
    await pill.tap();
    await p.page.waitForSelector(`#line${line}-text`, { timeout: 2000 });
    return true;
  }
  return false;
}

async function waitTurnOpen(p, S, turnMs, t, extra = 250) {
  await atMs(S + t * turnMs + extra);
  await waitUntil(() => debateOf(p)?.turnIndex === t, { timeout: 8000, label: `${p.name}: 턴 ${t + 1} 열림` });
}

async function tapSubmit(p) {
  const before = submits(p);
  const n0 = linesN(p);
  await p.page.locator('.submit-row button').tap({ timeout: 4000 });
  await waitUntil(() => submits(p) > before, { timeout: 4000, label: `${p.name} submitTurn 전송` });
  await waitUntil(() => linesN(p) > n0, { timeout: 6000, label: `${p.name} 줄 커밋` });
  return debateOf(p).lines.at(-1);
}

async function clickSubmitDesk(p) {
  const before = submits(p);
  await p.page.locator('.submit-row button').click({ timeout: 4000 });
  await waitUntil(() => submits(p) > before, { timeout: 4000, label: `${p.name} submitTurn 전송` });
}

async function notices(p) {
  return p.page.evaluate(() => ({
    toasts: [...document.querySelectorAll('.toast .toast-text')].map((e) => e.textContent.trim()),
    announcer: document.querySelector('.sr-only[aria-live="polite"][aria-atomic="true"]')?.textContent?.trim() ?? null,
    inline: [...document.querySelectorAll('.composer .field-help, .composer .hint')].map((e) => e.textContent.trim()).filter((t) => t.includes('확정')),
  }));
}

/** 연결이 끊긴 기기를 같은 좌석으로 돌아오게 할 때까지 대기. 돌아온 시각(joined)과 소켓 수 */
async function waitRejoin(p, since, timeout = 12_000) {
  await waitUntil(() => (p.joinedAt ?? 0) > since, { timeout, label: `${p.name} 재입장(joined)` });
  return p.joinedAt - since;
}

/* ───────────── 로비 · D5(b) 로비 ───────────── */

async function lobby() {
  await desk.page.goto(server.base, { waitUntil: 'networkidle' });
  await pixel.page.goto(proxies.pixel.base, { waitUntil: 'networkidle' });
  await ipad.page.goto(proxies.ipad.base, { waitUntil: 'networkidle' });
  for (const p of players) await p.page.waitForSelector('#nick');

  await desk.page.fill('#nick', desk.nick);
  await desk.page.locator('button', { hasText: '방 만들기' }).click();
  await waitUntil(() => stageOf(desk) === 'lobby', { label: '방장 로비' });
  const code = desk.view.roomCode;
  for (const p of [pixel, ipad]) {
    await p.page.locator('#nick').tap();
    await p.page.keyboard.type(p.nick);
    await p.page.locator('#code').tap();
    await p.page.keyboard.type(code);
    await p.page.locator('form.home-form button[type="submit"]').tap();
    await waitUntil(() => stageOf(p) === 'lobby', { label: `${p.name} 로비` });
  }
  await waitUntil(() => players.every((p) => p.view.players.length === 3 && p.view.players.every((x) => x.connected)), { label: '3명 접속' });
  check('L1', `방 ${code}: 데스크톱 방장 + Pixel 7·iPad가 TCP 중계 주소(${proxies.pixel.base}, ${proxies.ipad.base})로 입장`, true, { code, players: desk.view.players.map((x) => x.nickname) });

  // 라운드 수 (기본 3) → ROUNDS
  for (let i = 0; i < 3 - ROUNDS; i++) {
    await desk.page.locator('button[aria-label="라운드 하나 줄이기"]').click();
    await waitUntil(() => desk.view.settings.rounds === 3 - (i + 1), { label: '라운드 수 변경' });
  }

  // D5(b) 로비: Pixel 연결을 순간 끊음 → 자동 재연결(백오프 0.5초) → 다른 좌석 화면에 '끊김'이 한 번도 안 보여야
  await step('D5b-1', '로비 짧은 끊김', pixel, async () => {
    for (const p of [desk, ipad]) {
      await p.page.evaluate(() => {
        window.__offlineSeen = [];
        const scan = () => {
          for (const li of document.querySelectorAll('.player.offline, .presence.off')) window.__offlineSeen.push({ at: Date.now(), text: li.textContent.trim().slice(0, 30) });
        };
        window.__offlineObs?.disconnect();
        window.__offlineObs = new MutationObserver(scan);
        window.__offlineObs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
        scan();
      });
    }
    const pixelSeat = seatOf(pixel);
    const sockets0 = pixel.sockets;
    const t0 = Date.now();
    const cut = proxies.pixel.cut();
    const rejoinMs = await waitRejoin(pixel, t0, 6000);
    await sleep(3500); // 서버 presenceGraceMs(2초)가 지나도 커밋되지 않았는지 볼 수 있게
    const seen = {};
    for (const p of [desk, ipad]) seen[p.name] = await p.page.evaluate(() => window.__offlineSeen);
    const frames = { desktop: offlineSeenBy(desk, pixelSeat, t0), ipad7: offlineSeenBy(ipad, pixelSeat, t0) };
    const domText = await desk.page.textContent('.player-list, ul').catch(() => null);
    measures.D5b_lobby = { cutConnections: cut, rejoinMs, newSockets: pixel.sockets - sockets0, domOfflineSeen: seen, offlineFrames: frames };
    check(
      'D5b-1',
      `로비: Pixel 연결 순간 끊김 → ${rejoinMs}ms 만에 자동 복귀, 3.5초 더 지켜봐도 데스크톱·iPad 화면에 '끊김' 한 번도 안 보임(DOM 관찰) · 끊김 뷰 0건`,
      rejoinMs < 2000 && seen.desktop.length === 0 && seen.ipad7.length === 0 && frames.desktop.length === 0 && frames.ipad7.length === 0,
      { ...measures.D5b_lobby, domSnippet: domText?.slice(0, 60) ?? null },
      pixel.name,
    );
  });
  for (const p of players) await shot(p, '01-lobby');

  await desk.page.locator('button', { hasText: '게임 시작' }).click();
  await waitStage(players, 'briefing', { roundIndex: 0 });
  log('1판 브리핑');
}

/* ───────────── 공통: 브리핑 → 공방 시작 ───────────── */

async function startDebate(ri) {
  const r = roundOf(desk);
  const A = findBySeat(r.roles.A);
  const B = findBySeat(r.roles.B);
  const J = r.jurors.map(findBySeat);
  for (const p of [A, B]) {
    if (p.input === 'mouse') await p.page.locator('.ready-panel button.btn-large').click();
    else await p.page.locator('.ready-panel button.btn-large').tap();
  }
  await waitStage(players, 'debate', { roundIndex: ri, timeout: 15_000 });
  const d = debateOf(A);
  const F = findBySeat(r.roles[r.firstSpeaker]);
  return { r, A, B, J, F, S: d.startedAt, turnMs: d.turnMs, d };
}

/* ───────────── D1: 한글 IME ───────────── */

async function imeCheck(p, idp, { prefix, steps, commit, suffix = '' }) {
  const expected = prefix + commit + suffix;
  const shown = prefix + steps.at(-1);
  if (!(await ensureFree(p, 1))) throw new Error('자유 줄을 고를 수 없음');
  const inp = p.page.locator('#line1-text');
  await inp.tap();
  await inp.fill('');
  await p.page.keyboard.type(prefix);
  const cdp = await p.ctx.newCDPSession(p.page);
  const tStart = Date.now();
  for (const s of steps) await cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length });

  // (1) 조합 중 Enter (소프트 키보드의 [이동/전송] 키도 같은 keydown)
  const sent0 = submits(p);
  const lines0 = linesN(p);
  await p.page.keyboard.press('Enter');
  await sleep(600);
  const afterEnter = await composerState(p);
  const enterNotSent = submits(p) === sent0 && linesN(p) === lines0;
  check(`${idp}-1`, `조합 중('${steps.at(-1)}' 조합 중) Enter → 전송 안 됨, 입력 '${afterEnter.value}' 유지`, enterNotSent && afterEnter.value === shown, { enterNotSent, afterEnter }, p.name);

  // (2) 조합 중 [제출] 탭
  const btnEnabledBefore = await p.page.locator('.submit-row button').isEnabled();
  const tTap = Date.now();
  await p.page.locator('.submit-row button').tap({ timeout: 3000 });
  await sleep(900);
  const tapNotSent = submits(p) === sent0 && linesN(p) === lines0;
  const afterTap = await composerState(p);
  const nt = await notices(p);
  const evlog = await readEventLog(p.page, tStart - 5);
  const comp = evlog.filter((e) => e.type.startsWith('composition'));
  const endedByTap = comp.some((e) => e.type === 'compositionend' && e.at >= tTap - 50);
  const visibleNotice = nt.toasts.some((t) => t.includes('확정')) || nt.inline.length > 0;
  const srNotice = (nt.announcer ?? '').includes('확정');
  measures[`${idp}_tap`] = { btnEnabledBefore, tapNotSent, afterTap, notices: nt, compositionEvents: comp, focusEvents: evlog.filter((e) => e.type.startsWith('focus')), endedByTap };
  check(
    `${idp}-2`,
    `조합 중 [제출] 탭 → 전송 안 됨 + 입력 중이던 '${steps.at(-1)}' 보존 + 보이는 안내`,
    tapNotSent && afterTap.value === shown && visibleNotice,
    { tapNotSent, value: afterTap.value, visibleNotice, srNotice, toasts: nt.toasts, announcer: nt.announcer, compositionEndedByTap: endedByTap, activeAfterTap: afterTap.active },
    p.name,
  );
  await viewportShot(p, `${idp}-after-tap-while-composing`);

  // (3) 확정 → 제출
  let committedLine = null;
  if (tapNotSent) {
    if (!endedByTap) await cdp.send('Input.insertText', { text: commit }); // 아직 조합 중이면 확정
    if (suffix) {
      await inp.focus();
      await p.page.keyboard.press('End');
      await p.page.keyboard.type(suffix);
    }
    await sleep(150);
    const ready = await composerState(p);
    if (ready.value !== expected) notes.push(`${idp}: 확정 후 값 '${ready.value}' ≠ 기대 '${expected}'`);
    committedLine = await tapSubmit(p);
    check(
      `${idp}-3`,
      `확정 후 제출 → 커밋 원문 = 확정 원문 '${expected}' (${graphemes(expected)}/15, 화면 ${ready.counter})`,
      ready.value === expected && ready.counter === `${graphemes(expected)}/15` && committedLine.kind === 'free' && committedLine.text === expected && !committedLine.auto,
      { ready, committedLine },
      p.name,
    );
  } else {
    await waitUntil(() => linesN(p) > lines0, { timeout: 4000, label: '탭으로 나간 줄' }).catch(() => null);
    committedLine = debateOf(p).lines.at(-1);
    check(`${idp}-3`, `조합 중 탭이 그대로 전송됨 → 커밋 원문 '${committedLine?.text}' (화면 표시 '${shown}')`, false, { committedLine, expectedShown: shown }, p.name);
  }
  await cdp.detach().catch(() => null);
  return committedLine;
}

/* ───────────── D2: 15자 계약 (앞뒤 공백 포함) ───────────── */

const BODY15 = '설거지만 했어. 지갑은 아냐';
const EDGE15 = ' 지갑은 내가 안 가져갔어 ';

async function freeLineContract(p, idp, observer) {
  if (!(await ensureFree(p, 1))) throw new Error('자유 줄을 고를 수 없음');
  const inp = p.page.locator('#line1-text');
  await inp.tap();
  await inp.fill('');
  await p.page.keyboard.type(BODY15 + ' ');
  const s16 = await composerState(p);
  check(
    `${idp}-1`,
    `15자 본문 + 뒤 공백 1개 → 글자 수 16/15·빨간 표시·제출 불가·이유 문구`,
    s16.value === BODY15 + ' ' && s16.counter === '16/15' && s16.over && s16.disabled && /15자/.test(`${s16.reason} ${s16.err}`),
    s16,
    p.name,
  );
  await inp.fill('');
  await p.page.keyboard.type('   ');
  const sBlank = await composerState(p);
  check(`${idp}-2`, `공백만(3칸) → 제출 불가·'빈 줄' 안내 (글자 수 ${sBlank.counter})`, sBlank.disabled && /빈 줄/.test(`${sBlank.reason} ${sBlank.err}`), sBlank, p.name);
  await inp.fill('');
  await p.page.keyboard.type(EDGE15);
  const s15 = await composerState(p);
  check(`${idp}-3`, `' ' + 13자 + ' ' (앞뒤 공백 포함 15자) → 15/15·제출 가능`, s15.value === EDGE15 && s15.counter === '15/15' && !s15.over && !s15.disabled, s15, p.name);
  const line = await tapSubmit(p);
  await waitUntil(() => debateOf(observer)?.lines?.some((l) => l.seq === line.seq), { timeout: 5000, label: '상대 뷰에 줄 도착' });
  const oLine = debateOf(observer).lines.find((l) => l.seq === line.seq);
  await observer.page.waitForSelector(`.transcript .line[data-seq="${line.seq}"] .line-text`, { timeout: 5000 });
  const dom = await observer.page.evaluate((seq) => {
    const el = document.querySelector(`.transcript .line[data-seq="${seq}"] .line-text`);
    return { text: el?.textContent ?? null, whiteSpace: el ? getComputedStyle(el).whiteSpace : null };
  }, line.seq);
  const sentPayload = p.sent.filter((s) => s.type === 'submitTurn').at(-1)?.payload;
  measures[`${idp}_commit`] = { seq: line.seq, sentPayload, myView: line.text, observerView: oLine?.text, observerDom: dom };
  check(
    `${idp}-4`,
    `서버 커밋 원문이 앞뒤 공백 포함 그대로 — 보낸 값·내 뷰·상대 뷰(${observer.name})·상대 화면 .line-text 모두 '${EDGE15}'`,
    sentPayload?.lines?.[0]?.text === EDGE15 && line.text === EDGE15 && oLine?.text === EDGE15 && dom.text === EDGE15 && /pre/.test(dom.whiteSpace ?? ''),
    measures[`${idp}_commit`],
    p.name,
  );
  return line;
}

/* ───────────── D3: 화면 키보드 ───────────── */

/** 남은 시간은 폰(하단 고정 막대)에서는 막대의 시간 칩, 넓은 화면(iPad 세로·가로)에서는 위 턴 막대의 큰 시계로 보인다 */
const kbSels = (line) => ({ input: `#line${line}-text`, submit: '.submit-row button', time: '.submit-row .dock-time', clock: '.turnbar .countdown' });
const kbOk = (v) => v.items.input?.visible && v.items.submit?.visible && (v.items.time?.visible || v.items.clock?.visible);

/** 연타를 켜고 줄 2(아래쪽 입력란)에 포커스 — 입력란이 화면 아래에 있을 때도 보이는지 */
async function focusLine2(p) {
  if (!(await p.page.isChecked('#burst-toggle'))) await p.page.locator('label[for="burst-toggle"]').tap();
  await p.page.waitForSelector('fieldset.line-editor >> nth=1', { timeout: 3000 });
  if (!(await ensureFree(p, 2))) throw new Error('줄 2 자유 줄 불가');
  await p.page.locator('#line2-text').focus();
  await p.page.keyboard.type('둘째 줄');
}

async function burstOff(p) {
  await p.page.evaluate(() => document.activeElement?.blur?.());
  if (await p.page.isChecked('#burst-toggle')) await p.page.locator('label[for="burst-toggle"]').tap();
}

async function keyboardCheck(p, idp) {
  if (!(await ensureFree(p, 1))) throw new Error('자유 줄을 고를 수 없음');
  const inp = p.page.locator('#line1-text');
  await inp.tap();
  await inp.fill('');
  await p.page.keyboard.type('키보드 확인');
  const orig = p.page.viewportSize();
  const before = await visibleInViewport(p.page, kbSels(1));
  // (i) Android Chrome 방식: index.html의 interactive-widget=resizes-content → 레이아웃 뷰포트 자체가 줄어든다
  await p.page.setViewportSize(p.kbViewport);
  await sleep(500);
  const resized = await visibleInViewport(p.page, kbSels(1));
  await viewportShot(p, `${idp}-keyboard-resize`);
  await focusLine2(p);
  await sleep(500);
  const resized2 = await visibleInViewport(p.page, kbSels(2));
  await viewportShot(p, `${idp}-keyboard-resize-line2`);
  check(
    `${idp}-1`,
    `화면 키보드(뷰포트 ${orig.width}×${orig.height} → ${p.kbViewport.width}×${p.kbViewport.height}): 줄 1·줄 2(연타) 입력란 각각 포커스했을 때 입력란·[제출]·남은 시간이 보이는 영역 안, 가려짐 없음`,
    kbOk(resized) && kbOk(resized2),
    { before: summarizeVis(before), line1: summarizeVis(resized), line2: summarizeVis(resized2) },
    p.name,
  );
  await burstOff(p);
  await p.page.setViewportSize(orig);
  await sleep(300);
  await p.page.evaluate(() => window.scrollTo(0, 0));
  // (ii) iOS Safari 방식(JS 흉내): 레이아웃 뷰포트는 그대로, visualViewport만 줄어든다
  if (p.iosVisualHeight) {
    await inp.focus();
    await fakeVisualViewport(p.page, { height: p.iosVisualHeight, offsetTop: 0 });
    await sleep(500);
    const ios = await visibleInViewport(p.page, kbSels(1));
    await viewportShot(p, `${idp}-keyboard-ios-sim`);
    await focusLine2(p);
    await fakeVisualViewport(p.page, { height: p.iosVisualHeight, offsetTop: 0 });
    await sleep(500);
    const ios2 = await visibleInViewport(p.page, kbSels(2));
    await viewportShot(p, `${idp}-keyboard-ios-sim-line2`);
    check(
      `${idp}-2`,
      `iOS 방식 JS 흉내(레이아웃 ${orig.height}px 유지, visualViewport ${p.iosVisualHeight}px): 줄 1·줄 2(연타) 입력란 각각에서 입력란·[제출]·남은 시간이 보이는 영역(위 ${p.iosVisualHeight}px) 안`,
      kbOk(ios) && kbOk(ios2),
      { line1: summarizeVis(ios), line2: summarizeVis(ios2) },
      p.name,
    );
    await burstOff(p);
    await restoreVisualViewport(p.page);
    await sleep(200);
    await p.page.evaluate(() => window.scrollTo(0, 0));
  }
  await inp.fill('');
  await p.page.evaluate(() => document.activeElement?.blur?.());
}

function summarizeVis(v) {
  const items = Object.fromEntries(Object.entries(v.items).map(([k, x]) => [k, x.found ? `${x.visible ? '보임' : '안 보임'} top ${x.top} bottom ${x.bottom}${x.occludedBy ? ` 가림:${x.occludedBy}` : ''}` : '없음']));
  return { viewport: v.viewport, kbAttr: v.kbAttr, kbVar: v.kbVar, dockH: v.dockH, active: v.active, items };
}

/* ───────────── D5(a): 화면 잠금·앱 전환 + 끊김 20초 ───────────── */

/**
 * kind: 'closed' — 소켓이 양쪽에서 닫힘(와이파이 끊김·OS가 소켓 정리)
 *       'zombie' — 소켓이 열린 채 데이터만 사라짐(반쯤 열린 연결: iOS 백그라운드 복귀·망 전환)
 */
async function awayAndBack(p, { awayMs, kind }) {
  const proxy = proxies[p === pixel ? 'pixel' : 'ipad'];
  const cdp = await p.ctx.newCDPSession(p.page);
  const t0 = Date.now();
  await setPageVisibility(p.page, 'hidden');
  await p.ctx.setOffline(true);
  proxy.setMode('refuse');
  const n = kind === 'zombie' ? proxy.blackhole() : proxy.cut();
  const freezeErr = await setLifecycle(cdp, 'frozen');
  await atMs(t0 + awayMs);
  const activeErr = await setLifecycle(cdp, 'active');
  proxy.setMode('pass');
  await p.ctx.setOffline(false);
  const tBack = Date.now();
  await setPageVisibility(p.page, 'visible');
  await cdp.detach().catch(() => null);
  return { t0, tBack, connections: n, freezeErr, activeErr };
}

/* ───────────── 1판 ───────────── */

async function round1() {
  const g = await startDebate(0);
  const { r, A, B, J, S, turnMs } = g;
  const ok = A === desk && B === pixel && J[0] === ipad && r.firstSpeaker === 'A';
  check('R1', `1판 배정: A=데스크톱(첫 발언) · B=Pixel 7 · 배심원=iPad`, ok, { A: A?.name, B: B?.name, J: J.map((x) => x?.name), firstSpeaker: r.firstSpeaker });
  if (!ok) throw new Error('예상한 1판 배정이 아님');
  const d0 = g.d;
  check('B0', `기준 빌드 고정값: 턴 ${d0.turnMs / 1000}초 × ${d0.schedule.length}턴, 연타 토큰 ${d0.tokens.A}/${d0.tokens.B}, 남은 질문 ${d0.composer.questionsLeft}`, d0.turnMs === 15_000 && !d0.accessible && d0.schedule.length === 12 && d0.tokens.A === 3 && d0.tokens.B === 3 && d0.composer.questionsLeft === 5, {
    turnMs: d0.turnMs,
    schedule: d0.schedule.join(''),
    tokens: d0.tokens,
    questionsLeft: d0.composer.questionsLeft,
  });
  log(`1판 공방 시작 S=${new Date(S).toISOString()}`);

  // t0 데스크톱: 강제 질문 → 질문 카드 클릭 후 제출
  await desk.page.locator('label[for^="line1-q-"]').first().click();
  await waitTurnOpen(desk, S, turnMs, 0);
  await clickSubmitDesk(desk);
  await waitUntil(() => linesN(pixel) >= 1, { label: '1번 줄' });

  // t1 Pixel: 밀린 질문 → 선서 답 제출(탭)
  await waitTurnOpen(pixel, S, turnMs, 1);
  await step('T1', 'Pixel 선서 답 제출', pixel, async () => {
    const l = await tapSubmit(pixel);
    check('T1', `Pixel 턴 2 선서 답 탭 제출 → ${l.seq}번 '${l.text}'`, l.kind === 'answer' && !l.auto, { l }, pixel.name);
  });

  // t2 (데스크톱 턴, 자동 '…'): Pixel 짧은 끊김(D5b-2) → 새로고침 복귀(D5c-1)
  await atMs(S + 2 * turnMs + 800);
  await step('D5b-2', '공방 중 짧은 끊김', pixel, async () => {
    const seat = seatOf(pixel);
    const juryFrames0 = ipad.frames.length;
    const t0 = Date.now();
    const cut = proxies.pixel.cut();
    const rejoinMs = await waitRejoin(pixel, t0, 6000);
    await sleep(3000);
    const deskOff = offlineSeenBy(desk, seat, t0);
    const jurorNew = ipad.frames.slice(juryFrames0).map((f) => f.t);
    const conn = await pixel.page.textContent('.statusbar .conn');
    check(
      'D5b-2',
      `공방 중 Pixel 연결 순간 끊김 → ${rejoinMs}ms 만에 복귀, 데스크톱 뷰에 끊김 0건, 배심원(iPad)에게 간 메시지 0건(공방 중 무발행 유지)`,
      rejoinMs < 2000 && deskOff.length === 0 && jurorNew.length === 0 && conn.includes('연결됨'),
      { cut, rejoinMs, deskOfflineFrames: deskOff, jurorFramesDuringWindow: jurorNew, pixelConn: conn },
      pixel.name,
    );
  });
  await step('D5c-1', '공방 중 새로고침', pixel, async () => {
    const before = { seat: seatOf(pixel), role: roundOf(pixel).myRole, lines: linesN(pixel) };
    const t0 = Date.now();
    await pixel.page.reload({ waitUntil: 'domcontentloaded' });
    const rejoinMs = await waitRejoin(pixel, t0, 10_000);
    await pixel.page.waitForSelector('.composer', { timeout: 8000 });
    const composerMs = Date.now() - t0;
    const sess = JSON.parse(await pixel.page.evaluate(() => localStorage.getItem('de:session')));
    const after = { seat: seatOf(pixel), role: roundOf(pixel).myRole, stage: stageOf(pixel), lines: linesN(pixel), turnIndex: debateOf(pixel).turnIndex };
    check('D5c-1', `공방 중 새로고침 → ${rejoinMs}ms 만에 resume, ${composerMs}ms 안에 작성기 — 같은 좌석·역할·단계·원문`, after.seat === before.seat && sess.seatId === before.seat && after.role === before.role && after.stage === 'debate' && after.lines >= before.lines, { before, after, rejoinMs, composerMs }, pixel.name);
  });

  // t3 Pixel: 강제 질문(아직 질문 안 함) → 카드 탭 → 제출
  await waitTurnOpen(pixel, S, turnMs, 3, 200);
  await step('T3', 'Pixel 강제 질문', pixel, async () => {
    await pixel.page.locator('label[for^="line1-q-"]').first().tap();
    const l = await tapSubmit(pixel);
    check('T3', `Pixel 턴 4 강제 질문 탭 제출 → ${l.seq}번 선서 질문`, l.kind === 'question' && !l.auto, { l }, pixel.name);
  });

  // t4 (데스크톱 턴, 자동 답): Pixel 화면 키보드(D3)
  await atMs(S + 4 * turnMs + 500);
  await step('D3-P', '화면 키보드', pixel, () => keyboardCheck(pixel, 'D3-P'));

  // t5 Pixel: 한글 IME (D1)
  await waitTurnOpen(pixel, S, turnMs, 5, 200);
  await step('D1-P', '한글 IME', pixel, () => imeCheck(pixel, 'D1-P', { prefix: '내가 안 했다니', steps: ['\u{3132}', '까'], commit: '까' }));

  // t6 (데스크톱 턴) 끝 2.5초 전 ~ t8: Pixel 화면 잠금 + 오프라인 20초 (소켓 닫힘) → 자기 턴(t7) 자동 확정 → 복귀 (D5a-P, D6-P)
  await atMs(S + 7 * turnMs - 2500);
  await step('D5a-P', '화면 잠금·앱 전환 + 끊김 20초', pixel, async () => {
    const before = {
      seat: seatOf(pixel),
      role: roundOf(pixel).myRole,
      stage: stageOf(pixel),
      turnIndex: debateOf(pixel).turnIndex,
      turnDeadline: debateOf(pixel).turnDeadline,
      startedAt: debateOf(pixel).startedAt,
      lines: linesN(pixel),
    };
    const a = await awayAndBack(pixel, { awayMs: 20_000, kind: 'closed' });
    const rejoinMs = await waitRejoin(pixel, a.tBack, 12_000);
    await pixel.page.waitForSelector('.composer', { timeout: 6000 });
    await sleep(400);
    const dv = debateOf(pixel);
    const after = { seat: seatOf(pixel), role: roundOf(pixel).myRole, stage: stageOf(pixel), turnIndex: dv.turnIndex, turnDeadline: dv.turnDeadline, startedAt: dv.startedAt, lines: dv.lines.length };
    const missed = dv.lines.filter((l) => l.turn >= before.turnIndex && l.turn < after.turnIndex);
    const myMissed = missed.filter((l) => l.speaker === 'B');
    const deskSawOffline = offlineSeenBy(desk, before.seat, a.t0, a.tBack + 5000).length > 0;
    const sess = JSON.parse(await pixel.page.evaluate(() => localStorage.getItem('de:session')));
    const evlog = await readEventLog(pixel.page, a.t0 - 10);
    const screen = await pixel.page.getAttribute('main', 'data-screen');
    const conn = await pixel.page.textContent('.statusbar .conn');
    measures.D5a_pixel = { ...a, rejoinMs, before, after, missed, deskSawOffline, events: evlog.filter((e) => ['visibilitychange', 'online', 'offline'].includes(e.type)) };
    check(
      'D5a-P',
      `화면 잠금·앱 전환 흉내(숨김+동결) + 오프라인 20초(소켓 닫힘) → 복귀 ${rejoinMs}ms: 같은 좌석·역할(B)·단계(공방), 그 사이 턴 ${before.turnIndex + 1}~${after.turnIndex}의 줄 ${missed.length}개 자동 확정(내 턴 ${myMissed.length}개)`,
      after.seat === before.seat && sess.seatId === before.seat && after.role === before.role && after.stage === 'debate' && screen === 'r0-debate' && missed.length >= 2 && missed.every((l) => l.auto) && myMissed.length >= 1 && conn.includes('연결됨'),
      { rejoinMs, before, after, missed: missed.map((l) => `${l.seq}${l.speaker}:${l.kind}${l.auto ? '(자동)' : ''}`), deskSawOffline, screen, conn, freezeErr: a.freezeErr },
      pixel.name,
    );
    const expDeadline = after.startedAt + (after.turnIndex + 1) * turnMs;
    const deskD = debateOf(desk);
    const domSecs = await pixel.page.evaluate(() => document.querySelector('.turnbar .countdown-value')?.textContent?.trim() ?? null);
    check(
      'D6-P',
      `복귀 후 공방 마감이 다시 시작되지 않음: turnDeadline = startedAt + (턴 ${after.turnIndex + 1}) × 15초, 데스크톱과 같은 절대 시각, startedAt 불변`,
      after.turnDeadline === expDeadline && deskD.turnDeadline === after.turnDeadline && after.startedAt === before.startedAt && before.turnDeadline === before.startedAt + (before.turnIndex + 1) * turnMs,
      { before: { turnIndex: before.turnIndex, turnDeadline: before.turnDeadline }, after: { turnIndex: after.turnIndex, turnDeadline: after.turnDeadline, expected: expDeadline }, desk: deskD.turnDeadline, domCountdown: domSecs, remainingMs: after.turnDeadline - Date.now() },
      pixel.name,
    );
    await viewportShot(pixel, 'D5a-P-after-return');
  });

  // t9 Pixel: 15자 계약 (D2)
  await waitTurnOpen(pixel, S, turnMs, 9, 200);
  const d2 = await step('D2-P', '15자 계약', pixel, () => freeLineContract(pixel, 'D2-P', desk));

  // t10 (데스크톱 턴): Pixel 초안 → 가로 회전 → t11에 가로에서 제출 (D4-P1)
  await atMs(S + 10 * turnMs + 1500);
  await step('D4-P1', '공방 회전', pixel, async () => {
    if (!(await ensureFree(pixel, 1))) throw new Error('자유 줄 불가');
    const draft = '돌려도 그대로야';
    const inp = pixel.page.locator('#line1-text');
    await inp.tap();
    await inp.fill('');
    await pixel.page.keyboard.type(draft);
    const before = await composerState(pixel);
    await rotate(pixel.page, pixel.landscape);
    const after = await composerState(pixel);
    await viewportShot(pixel, 'D4-P1-debate-landscape');
    await waitTurnOpen(pixel, S, turnMs, 11, 200);
    const l = await tapSubmit(pixel);
    await rotate(pixel.page, pixel.portrait);
    check(
      'D4-P1',
      `공방 중 세로→가로 회전: 초안 '${draft}' 유지(${after.counter}) → 가로 상태로 다음 내 턴에 제출 성공`,
      before.value === draft && after.value === draft && after.counter === `${graphemes(draft)}/15` && l.text === draft && !l.auto,
      { before, after, committed: l },
      pixel.name,
    );
  });

  // 발췌 (D4-P2 회전 + D6-cut 유예)
  await waitStage(players, 'cut', { roundIndex: 0, timeout: 30_000 });
  const C = cutOf(desk);
  const cutStart = Date.now();
  log(`1판 발췌 시작 deadline=${new Date(C.deadline).toISOString()}`);
  const vs = C.validStarts;
  const deskStart = vs[0];
  const pixStart = vs[Math.max(0, vs.length - 2)];
  await desk.page.locator(`#cut-opt-${deskStart}`).click();
  await desk.page.locator('section[aria-labelledby="preview-h"] button.btn-primary').click();
  await desk.page.locator('dialog[open] .dialog-actions .btn-primary').click();
  await waitUntil(() => cutOf(desk)?.mySeal === deskStart, { label: '데스크톱 봉인' });

  await step('D4-P2', '발췌 회전', pixel, async () => {
    await pixel.page.locator(`#cut-opt-${pixStart}`).tap();
    const before = await cutSel(pixel, pixStart);
    await rotate(pixel.page, pixel.landscape);
    const after = await cutSel(pixel, pixStart);
    await viewportShot(pixel, 'D4-P2-cut-landscape');
    measures.D4_P2 = { before, after };
    check('D4-P2', `발췌 중 시작 줄 ${pixStart} 선택 후 세로→가로 회전 → 선택 유지(aria-selected·봉인 버튼 문구)`, before.selected === 'true' && after.selected === 'true' && after.button?.includes(`${pixStart}`), { before, after }, pixel.name);
  });

  await step('D6-cut', '발췌 유예 비재시작', pixel, async () => {
    const origDeadline = cutOf(desk).deadline;
    await atMs(cutStart + 4000);
    const t0 = Date.now();
    await pixel.ctx.setOffline(true);
    proxies.pixel.setMode('refuse');
    proxies.pixel.cut();
    await waitUntil(() => cutOf(desk)?.graceUsed === true, { timeout: 40_000, label: '발췌 유예 시작' });
    const graceDeadline = cutOf(desk).deadline;
    const graceSeenAt = Date.now();
    await sleep(1200);
    proxies.pixel.setMode('pass');
    const tBack = Date.now();
    await pixel.ctx.setOffline(false);
    const rejoinMs = await waitRejoin(pixel, tBack, 12_000);
    await sleep(300);
    const v1 = { deadline: cutOf(pixel).deadline, graceUsed: cutOf(pixel).graceUsed, mySeal: cutOf(pixel).mySeal };
    await sleep(2500);
    const v2 = { deadline: cutOf(pixel).deadline, graceUsed: cutOf(pixel).graceUsed, desk: cutOf(desk).deadline };
    const sel = await cutSel(pixel, pixStart);
    const label = await pixel.page.textContent('.cut-status .countdown-label');
    if (sel.selected !== 'true') await pixel.page.locator(`#cut-opt-${pixStart}`).tap();
    await pixel.page.locator('section[aria-labelledby="preview-h"] button.btn-primary').tap();
    await pixel.page.locator('dialog[open] .dialog-actions .btn-primary').tap();
    await waitStage(players, 'jury', { roundIndex: 0, timeout: 15_000 });
    const sealed = juryOf(pixel)?.cuts?.B;
    measures.D6_cut = { origDeadline, graceDeadline, graceSeenAfterCutStartMs: graceSeenAt - cutStart, offlineMs: tBack - t0, rejoinMs, v1, v2, selectionKeptAfterReconnect: sel.selected === 'true', countdownLabel: label, sealedStart: sealed };
    check(
      'D6-cut',
      `발췌: Pixel이 끊긴 채 30초 마감 → 유예(+30초) 시작 후 복귀(${fmtT(tBack - t0)} 끊김) → deadline이 유예 시작 값 그대로·graceUsed 유지·2.5초 뒤에도 안 늘어남`,
      graceDeadline === origDeadline + 30_000 && v1.deadline === graceDeadline && v1.graceUsed === true && v2.deadline === graceDeadline && v2.desk === graceDeadline && v1.mySeal === null,
      measures.D6_cut,
      pixel.name,
    );
    check('D4-P2b', `복귀 후 그대로 봉인 성공 (시작 줄 ${sealed}, 선택 ${sel.selected === 'true' ? '재접속 뒤에도 유지' : '다시 고름'})`, sealed === pixStart, { sealed, pixStart, selectionKeptAfterReconnect: sel.selected === 'true' }, pixel.name);
    await rotate(pixel.page, pixel.portrait);
  });
  if (stageOf(desk) === 'cut') await waitStage(players, 'jury', { roundIndex: 0, timeout: 70_000 }).catch(() => null);

  // 배심 (iPad 배심원: D4-I3 회전 + D6-jury 유예)
  const juryStart = Date.now();
  await step('D4-I3', '배심 회전', ipad, async () => {
    await waitUntil(() => juryOf(ipad)?.kind === 'juror', { label: 'iPad 배심 뷰' });
    await ipad.page.locator('label[for="issueA-true"]').tap();
    await ipad.page.locator('label[for="issueB-hold"]').tap();
    const before = await ballotSel(ipad);
    await rotate(ipad.page, ipad.landscape);
    const after = await ballotSel(ipad);
    await viewportShot(ipad, 'D4-I3-jury-landscape');
    check('D4-I3', '배심 중 쟁점 A 참·쟁점 B 보류 선택 후 세로→가로 회전 → 선택 유지', before.a === 'true' && before.b === 'hold' && after.a === 'true' && after.b === 'hold', { before, after }, ipad.name);
  });
  await step('D6-jury', '배심 유예 비재시작', ipad, async () => {
    const origDeadline = juryOf(desk).deadline;
    await atMs(juryStart + 3000);
    const t0 = Date.now();
    await ipad.ctx.setOffline(true);
    proxies.ipad.setMode('refuse');
    proxies.ipad.cut();
    await waitUntil(() => juryOf(desk)?.graceUsed === true, { timeout: 55_000, label: '배심 유예 시작' });
    const graceDeadline = juryOf(desk).deadline;
    await sleep(1200);
    proxies.ipad.setMode('pass');
    const tBack = Date.now();
    await ipad.ctx.setOffline(false);
    const rejoinMs = await waitRejoin(ipad, tBack, 12_000);
    await sleep(300);
    const v1 = { deadline: juryOf(ipad).deadline, graceUsed: juryOf(ipad).graceUsed, myBallot: juryOf(ipad).myBallot };
    await sleep(2500);
    const v2 = { deadline: juryOf(ipad).deadline, graceUsed: juryOf(ipad).graceUsed, desk: juryOf(desk).deadline };
    const sel = await ballotSel(ipad);
    measures.D6_jury = { origDeadline, graceDeadline, offlineMs: tBack - t0, rejoinMs, v1, v2, selectionKeptAfterReconnect: sel };
    check(
      'D6-jury',
      `배심: iPad 배심원이 끊긴 채 45초 마감 → 유예(+30초) 시작 후 복귀(${fmtT(tBack - t0)} 끊김) → deadline 그대로·graceUsed 유지·안 늘어남`,
      graceDeadline === origDeadline + 30_000 && v1.deadline === graceDeadline && v1.graceUsed === true && v2.deadline === graceDeadline && v2.desk === graceDeadline && v1.myBallot === null,
      measures.D6_jury,
      ipad.name,
    );
    if (sel.a !== 'true') await ipad.page.locator('label[for="issueA-true"]').tap();
    if (sel.b !== 'hold') await ipad.page.locator('label[for="issueB-hold"]').tap();
    await ipad.page.locator('label[for="apology-B"]').tap();
    await ipad.page.locator('section.ballot .dock-main button').tap();
    await ipad.page.locator('dialog[open] .dialog-actions .btn-primary').tap();
    await waitStage(players, 'reveal', { roundIndex: 0, timeout: 15_000 });
    const b = roundOf(desk).reveal.ballots.find((x) => x.seatId === seatOf(ipad));
    check('D4-I3b', `복귀 후 회전된(가로) 화면에서 투표 성공 — 선택 ${sel.a === 'true' && sel.b === 'hold' ? '재접속 뒤에도 유지' : '다시 고름'}`, b?.issueA === 'true' && b?.issueB === 'hold', { ballot: b, selectionKeptAfterReconnect: sel }, ipad.name);
    await rotate(ipad.page, ipad.portrait);
  });
  if (stageOf(desk) !== 'reveal') await waitStage(players, 'reveal', { roundIndex: 0, timeout: 60_000 }).catch(() => null);

  // 공개: 배심원 화면에도 앞뒤 공백 줄이 그대로
  await step('D2-P5', '공개 화면 원문', ipad, async () => {
    if (!d2) throw new Error('D2 줄 없음');
    await ipad.page.waitForSelector('.reveal-lines', { timeout: 8000 });
    const dom = await ipad.page.evaluate((seq) => document.querySelector(`.reveal-lines .line[data-seq="${seq}"] .line-text`)?.textContent ?? null, d2.seq);
    const rv = roundOf(ipad).reveal.lines.find((l) => l.seq === d2.seq);
    check('D2-P5', `원문 공개 후 배심원(iPad) 화면에도 ${d2.seq}번 줄이 앞뒤 공백 포함 '${EDGE15}' 그대로`, dom === EDGE15 && rv?.text === EDGE15, { dom, view: rv?.text, status: roundOf(ipad).reveal.status }, ipad.name);
  });
  for (const p of players) await shot(p, '09-r1-reveal');
}

async function cutSel(p, start) {
  return p.page.evaluate((start) => ({
    selected: document.getElementById(`cut-opt-${start}`)?.getAttribute('aria-selected') ?? null,
    button: document.querySelector('section[aria-labelledby="preview-h"] button.btn-primary')?.textContent?.trim() ?? null,
    preview: document.querySelector('.cut-card.preview .cut-card-head')?.textContent?.trim() ?? null,
  }), start);
}

async function ballotSel(p) {
  return p.page.evaluate(() => ({
    a: document.querySelector('input[name="issueA"]:checked')?.value ?? null,
    b: document.querySelector('input[name="issueB"]:checked')?.value ?? null,
    apology: document.querySelector('input[name="apology"]:checked')?.value ?? null,
  }));
}

/* ───────────── 2판 ───────────── */

async function round2() {
  await desk.page.locator('button', { hasText: '다음 사건' }).click();
  await waitStage(players, 'briefing', { roundIndex: 1, timeout: 15_000 });
  log('2판 브리핑');
  const g = await startDebate(1);
  const { r, A, B, J, F, S, turnMs } = g;
  const ok = F === ipad && [A, B].includes(desk) && J[0] === pixel;
  check('R2', `2판 배정: 배역 = iPad(첫 발언)·데스크톱, 배심원 = Pixel 7 (역할 교대)`, ok, { A: A?.name, B: B?.name, J: J.map((x) => x?.name), first: F?.name });
  if (!ok) throw new Error('예상한 2판 배정이 아님');
  const D = desk;
  const myRole = r.firstSpeaker; // iPad 배역
  log(`2판 공방 시작 S=${new Date(S).toISOString()}`);

  // t0 iPad: 강제 질문
  await ipad.page.locator('label[for^="line1-q-"]').first().tap();
  await waitTurnOpen(ipad, S, turnMs, 0, 300);
  await step('T2-0', 'iPad 강제 질문', ipad, async () => {
    const l = await tapSubmit(ipad);
    check('T2-0', `iPad 턴 1 강제 질문 탭 제출 → ${l.seq}번`, l.kind === 'question' && !l.auto, { l }, ipad.name);
  });
  // t1 데스크톱: 선서 답 제출 (순위 반영용 수동 줄)
  await waitTurnOpen(D, S, turnMs, 1, 300);
  await step('T2-1', '데스크톱 선서 답', D, async () => {
    await clickSubmitDesk(D);
  });

  // t2 iPad: 한글 IME (D1-I)
  await waitTurnOpen(ipad, S, turnMs, 2, 200);
  await step('D1-I', '한글 IME', ipad, () => imeCheck(ipad, 'D1-I', { prefix: '난 영수증 안 버', steps: ['\u{3139}', '렬', '렸'], commit: '렸', suffix: '어' }));

  // t3 데스크톱: 자동(중립 질문) → t4 iPad: 선서 답
  await waitTurnOpen(ipad, S, turnMs, 4, 300);
  await step('T2-4', 'iPad 선서 답', ipad, async () => {
    const st = debateOf(ipad).composer;
    if (st.mustAnswerFirst) {
      const l = await tapSubmit(ipad);
      check('T2-4', `iPad 턴 5 선서 답 탭 제출 → ${l.seq}번 '${l.text}'`, l.kind === 'answer', { l }, ipad.name);
    } else notes.push('2판 턴 5: iPad 밀린 질문 없음 — 건너뜀');
  });

  // t6 iPad: 15자 계약 (D2-I)
  await waitTurnOpen(ipad, S, turnMs, 6, 200);
  await step('D2-I', '15자 계약', ipad, () => freeLineContract(ipad, 'D2-I', D));

  // t7 (데스크톱 턴): iPad 화면 키보드 (D3-I) → 초안 작성 후 가로 회전 → t8 가로에서 제출 (D4-I1)
  await atMs(S + 7 * turnMs + 400);
  await step('D3-I', '화면 키보드', ipad, () => keyboardCheck(ipad, 'D3-I'));
  await step('D4-I1', '공방 회전', ipad, async () => {
    if (!(await ensureFree(ipad, 1))) throw new Error('자유 줄 불가');
    const draft = '가로로 봐도 같아';
    const inp = ipad.page.locator('#line1-text');
    await inp.tap();
    await inp.fill('');
    await ipad.page.keyboard.type(draft);
    const before = await composerState(ipad);
    await rotate(ipad.page, ipad.landscape);
    const after = await composerState(ipad);
    await viewportShot(ipad, 'D4-I1-debate-landscape');
    await waitTurnOpen(ipad, S, turnMs, 8, 200);
    const l = await tapSubmit(ipad);
    await rotate(ipad.page, ipad.portrait);
    check('D4-I1', `공방 중 세로→가로 회전: 초안 '${draft}' 유지 → 가로 상태로 다음 내 턴에 제출 성공`, before.value === draft && after.value === draft && l.text === draft && !l.auto, { before, after, committed: l }, ipad.name);
  });

  // t9 끝 3초 전 ~ t11: iPad 화면 잠금 + 반쯤 열린(좀비) 소켓 20초 → 복귀 (D5a-I, D6-I)
  await atMs(S + 10 * turnMs - 3000);
  await step('D5a-I', '화면 잠금 + 좀비 소켓', ipad, async () => {
    const before = { seat: seatOf(ipad), role: roundOf(ipad).myRole, stage: stageOf(ipad), turnIndex: debateOf(ipad).turnIndex, startedAt: debateOf(ipad).startedAt, lines: linesN(ipad) };
    const sockets0 = ipad.sockets;
    const a = await awayAndBack(ipad, { awayMs: 20_000, kind: 'zombie' });
    let rejoinMs = null;
    try {
      rejoinMs = await waitRejoin(ipad, a.tBack, Math.max(2000, S + 12 * turnMs - 2500 - Date.now()));
    } catch {
      rejoinMs = null;
    }
    const conn = await ipad.page.textContent('.statusbar .conn');
    const dv = debateOf(ipad);
    const after = { seat: seatOf(ipad), role: roundOf(ipad)?.myRole, stage: stageOf(ipad), turnIndex: dv?.turnIndex, turnDeadline: dv?.turnDeadline, startedAt: dv?.startedAt, lines: dv?.lines?.length };
    const missed = (dv?.lines ?? []).filter((l) => l.turn >= before.turnIndex && l.turn < after.turnIndex);
    const domTurn = await ipad.page.textContent('#screen-title').catch(() => null);
    measures.D5a_ipad = { ...a, rejoinMs, newSockets: ipad.sockets - sockets0, before, after, connText: conn, domTitle: domTurn };
    check(
      'D5a-I',
      `화면 잠금 흉내 + 반쯤 열린(좀비) 소켓 20초 → 복귀 후 ${rejoinMs == null ? '재연결 안 됨' : `${rejoinMs}ms 만에 새 연결로 resume`}: 같은 좌석·역할·단계, 놓친 턴 자동 확정`,
      rejoinMs != null && after.seat === before.seat && after.role === before.role && after.stage === 'debate' && missed.length >= 1 && missed.every((l) => l.auto),
      { rejoinMs, newSockets: ipad.sockets - sockets0, before, after, missed: missed.map((l) => `${l.seq}${l.speaker}:${l.kind}${l.auto ? '(자동)' : ''}`), connText: conn, domTitle: domTurn },
      ipad.name,
    );
    if (rejoinMs != null) {
      const exp = after.startedAt + (after.turnIndex + 1) * turnMs;
      check('D6-I', `복귀 후 공방 마감 비재시작: turnDeadline = startedAt + (턴 ${after.turnIndex + 1}) × 15초, 데스크톱과 같음`, after.turnDeadline === exp && debateOf(D).turnDeadline === after.turnDeadline && after.startedAt === before.startedAt, { after, expected: exp, desk: debateOf(D).turnDeadline }, ipad.name);
    } else {
      check('D6-I', '복귀 후 공방 마감 비교 — 재연결되지 않아 비교 불가', false, { connText: conn }, ipad.name);
      // 이후 단계를 진행하려고 새로고침으로 복구
      await ipad.page.reload({ waitUntil: 'domcontentloaded' });
      await waitRejoin(ipad, Date.now() - 100, 10_000).catch(() => null);
    }
    await viewportShot(ipad, 'D5a-I-after-return');
  });

  // 발췌: 데스크톱 즉시 봉인, iPad 선택 → 가로 회전 → 선택 유지 → 봉인 (D4-I2)
  await waitStage(players, 'cut', { roundIndex: 1, timeout: 40_000 });
  const vs = cutOf(D).validStarts;
  await D.page.locator(`#cut-opt-${vs[0]}`).click();
  await D.page.locator('section[aria-labelledby="preview-h"] button.btn-primary').click();
  await D.page.locator('dialog[open] .dialog-actions .btn-primary').click();
  await step('D4-I2', '발췌 회전', ipad, async () => {
    const s = vs[vs.length - 1];
    await ipad.page.locator(`#cut-opt-${s}`).tap();
    const before = await cutSel(ipad, s);
    await rotate(ipad.page, ipad.landscape);
    const after = await cutSel(ipad, s);
    await viewportShot(ipad, 'D4-I2-cut-landscape');
    await ipad.page.locator('section[aria-labelledby="preview-h"] button.btn-primary').tap();
    await ipad.page.locator('dialog[open] .dialog-actions .btn-primary').tap();
    await waitStage(players, 'jury', { roundIndex: 1, timeout: 15_000 });
    const sealed = juryOf(ipad)?.cuts?.[myRole];
    await rotate(ipad.page, ipad.portrait);
    check('D4-I2', `발췌 중 시작 줄 ${s} 선택 후 세로→가로 회전 → 선택 유지 → 가로에서 봉인 성공`, before.selected === 'true' && after.selected === 'true' && sealed === s, { before, after, sealed }, ipad.name);
  });

  // 배심: Pixel 배심원 선택 → 가로 회전 → 유지 → 투표 (D4-P3)
  await step('D4-P3', '배심 회전', pixel, async () => {
    await waitUntil(() => juryOf(pixel)?.kind === 'juror', { label: 'Pixel 배심 뷰' });
    await pixel.page.locator('label[for="issueA-false"]').tap();
    await pixel.page.locator('label[for="issueB-true"]').tap();
    const before = await ballotSel(pixel);
    await rotate(pixel.page, pixel.landscape);
    const after = await ballotSel(pixel);
    await viewportShot(pixel, 'D4-P3-jury-landscape');
    await pixel.page.locator('label[for="apology-both"]').tap();
    await pixel.page.locator('section.ballot .dock-main button').tap();
    await pixel.page.locator('dialog[open] .dialog-actions .btn-primary').tap();
    await waitStage(players, 'reveal', { roundIndex: 1, timeout: 15_000 });
    const b = roundOf(D).reveal.ballots.find((x) => x.seatId === seatOf(pixel));
    await rotate(pixel.page, pixel.portrait);
    check('D4-P3', '배심 중 쟁점 A 거짓·쟁점 B 참 선택 후 세로→가로 회전 → 선택 유지 → 가로에서 투표 성공', before.a === 'false' && before.b === 'true' && after.a === 'false' && after.b === 'true' && b?.issueA === 'false' && b?.issueB === 'true', { before, after, ballot: b }, pixel.name);
  });
  if (stageOf(D) !== 'reveal') await waitStage(players, 'reveal', { roundIndex: 1, timeout: 90_000 }).catch(() => null);
  for (const p of players) await shot(p, '14-r2-reveal');
}

/* ───────────── 실행 ───────────── */

function gitInfo() {
  try {
    const head = execSync('git rev-parse --short HEAD', { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
    const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
    const dirty = execSync('git status --porcelain', { cwd: REPO_ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
    return { head, branch, uncommitted: dirty };
  } catch (e) {
    return { error: String(e?.message ?? e) };
  }
}

async function main() {
  const started = Date.now();
  let fatal = null;
  let env = null;
  let buildTail = null;
  let served = null;
  try {
    if (args.dist && args.dist !== 'true') {
      buildDir = path.resolve(args.dist);
    } else {
      buildDir = mkdtempSync(path.join(tmpdir(), 'de-device-dist-'));
      tempBuild = true;
      log(`클라이언트 별도 빌드 → ${buildDir}`);
      buildTail = buildClientTo(buildDir);
      log(`빌드 완료: ${buildTail}`);
    }
    server = await startServer({ port: PORT, rec, clientDist: buildDir });
    served = await verifyServedBuild(server.base, buildDir);
    check('ENV-1', '서버가 이번 빌드(별도 폴더)를 내려 줌 (index.html 자산 해시 일치)', served.ok, served);
    proxies.pixel = await createLinkProxy({ listenPort: PORT + 1, targetPort: PORT, label: 'pixel7' });
    proxies.ipad = await createLinkProxy({ listenPort: PORT + 2, targetPort: PORT, label: 'ipad7' });
    browser = await chromium.launch();
    env = environmentInfo(browser);
    log(`Chromium ${env.chromium} · Playwright ${env.playwright} · Node ${env.node}`);
    desk = await makePlayer(browser, SPECS.desk);
    pixel = await makePlayer(browser, SPECS.pixel);
    ipad = await makePlayer(browser, SPECS.ipad);
    players = [desk, pixel, ipad];
    for (const p of players) await installEventLog(p.ctx);
    await lobby();
    await round1();
    if (ROUNDS >= 2) await round2();
  } catch (e) {
    fatal = String(e?.stack ?? e);
    check('FATAL', '시나리오 중단', false, fatal.split('\n').slice(0, 4).join(' | '));
    for (const p of players) await shot(p, '99-failure').catch(() => null);
  } finally {
    for (const p of players) {
      const errs = p.console.filter((c) => c.type === 'error');
      // 의도적으로 끊은 연결·오프라인에서 생기는 네트워크 오류는 따로 센다
      const netErr = errs.filter((c) => /WebSocket|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION|net::/i.test(c.text));
      const other = errs.filter((c) => !netErr.includes(c));
      check('Q1', `콘솔 오류(망 끊김 흉내로 생긴 연결 오류 ${netErr.length}개 제외) ${other.length}개 · 페이지 오류 ${p.pageErrors.length}개`, other.length === 0 && p.pageErrors.length === 0, { other: other.slice(0, 8), pageErrors: p.pageErrors.slice(0, 8), networkErrors: netErr.length }, p.name);
    }
    const overflowBad = shots.filter((s) => s.horizontalOverflow && !s.horizontalOverflow.ok);
    check('Q2', `가로 스크롤 없음 (전체 페이지 스크린샷 ${shots.filter((s) => s.horizontalOverflow).length}장)`, overflowBad.length === 0, overflowBad.map((s) => `${s.stage}-${s.device}`));

    const failed = rec.checks.filter((c) => !c.ok);
    const labelOf = (name) => Object.values(SPECS).find((s) => s.name === name)?.label ?? name ?? '전체';
    const report = {
      generatedAt: new Date().toISOString(),
      title: '《악마의 편집》 기기 점검 — Chromium 기기 에뮬레이션 결과 (실기기 결과 아님)',
      environment: {
        ...(env ?? {}),
        command: COMMAND,
        date: new Date().toISOString(),
        git: gitInfo(),
        server: server ? `PORT=${PORT} HOST=127.0.0.1 DB_PATH=<임시> CLIENT_DIST=<별도 빌드 폴더> npx tsx apps/server/src/main.ts (startServer, 자식 프로세스 그룹)` : null,
        clientBuild: { dir: tempBuild ? '<임시 폴더, 끝나면 삭제>' : buildDir, how: tempBuild ? 'npx vite build apps/client --outDir <임시> --emptyOutDir' : '--dist 지정', tail: buildTail, servedMatches: served?.ok ?? null },
        network: `기기별 TCP 중계: pixel7 127.0.0.1:${PORT + 1}, ipad7 127.0.0.1:${PORT + 2} → 서버 ${PORT} (끊김·좀비 소켓 흉내). context.setOffline은 열린 WebSocket을 끊지 않아(탐색 실험) 중계에서 끊는다`,
        limits: [
          '모든 기기는 Chromium 엔진이다. iPad 결과는 iPad 뷰포트·UA만 흉내 낸 것으로 WebKit(Safari) 동작이 아니다.',
          '화면 키보드는 뜨지 않는다: (i) 뷰포트 높이를 줄여 Android resizes-content 방식을, (ii) iPad는 visualViewport 높이만 덮어써 iOS 방식을 JS로 흉내 냈다.',
          '한글 IME는 CDP Input.imeSetComposition/insertText로 조합 이벤트만 만든다. Gboard·삼성 키보드·iOS 키보드의 실제 이벤트 순서와 다를 수 있다.',
          "회전은 setViewportSize + orientationchange 디스패치다. 실제 방향 센서·주소창 접힘·safe-area 변화는 없다.",
          '화면 잠금·앱 전환은 visibilityState 덮어쓰기 + CDP Page.setWebLifecycleState(frozen/active)로 흉내 냈다. OS가 소켓을 닫는 시점은 실기기마다 다르다.',
        ],
      },
      devices: Object.values(SPECS).map((s) => ({ name: s.name, label: s.label, emulation: s.emulation, input: s.input, viewport: s.contextOptions.viewport, isMobile: !!s.contextOptions.isMobile, hasTouch: !!s.contextOptions.hasTouch, userAgent: s.contextOptions.userAgent ?? null })),
      durationMs: Date.now() - started,
      summary: { checks: rec.checks.length, passed: rec.checks.length - failed.length, failed: failed.length, failedIds: failed.map((c) => `${c.id}${c.device ? `@${c.device}` : ''}`), fatal: fatal ? fatal.split('\n')[0] : null, rounds: ROUNDS },
      checks: rec.checks.map((c) => ({ id: c.id, 기기: labelOf(c.device), 항목: c.step, 결과: c.ok ? '통과 (Chromium 에뮬레이션)' : '실패 (Chromium 에뮬레이션)', 측정값: c.detail })),
      measures,
      notes,
      proxies: Object.fromEntries(Object.entries(proxies).map(([k, x]) => [k, { stats: x.stats, events: x.events.map((e) => ({ t: ((e.at - rec.t0) / 1000).toFixed(1), what: e.what })) }])),
      screenshots: shots,
      console: Object.fromEntries(players.map((p) => [p.name, { console: p.console.slice(0, 30), pageErrors: p.pageErrors, sockets: p.sockets }])),
      commands: Object.fromEntries(players.map((p) => [p.name, p.sent.map((s) => ({ t: ((s.at - rec.t0) / 1000).toFixed(1), type: s.type, status: p.receipts.find((r) => r.commandId === s.commandId)?.status ?? null }))])),
      serverLogTail: server?.logLines.slice(-15) ?? [],
      timeline: rec.timeline,
    };
    await writeJson(path.join(OUT, 'report.json'), report);
    try {
      await browser?.close();
    } catch {
      /* 무시 */
    }
    for (const x of Object.values(proxies)) await x.close().catch(() => null);
    await server?.stop();
    if (tempBuild && buildDir) rmSync(buildDir, { recursive: true, force: true });
    log(`검사 ${rec.checks.length}개 중 실패 ${failed.length}개 · 스크린샷 ${shots.length}장 · ${((Date.now() - started) / 1000).toFixed(0)}초 → ${path.relative(REPO_ROOT, path.join(OUT, 'report.json'))}`);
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
    for (const x of Object.values(proxies)) await x.close().catch(() => null);
    await server?.stop();
    if (tempBuild && buildDir) rmSync(buildDir, { recursive: true, force: true });
    process.exit(130);
  });
}

main();
