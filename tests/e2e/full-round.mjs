#!/usr/bin/env node
/**
 * 《악마의 편집》 브라우저 E2E — 실서버 + 실제 빌드 클라이언트, 사람 3명 완주 재현 (Playwright Chromium)
 *
 *   cd /home/user/3 && node tests/e2e/full-round.mjs        (약 6~7분, 실시간 15초 × 12턴 × 2판)
 *   옵션: --no-build (dist 재사용)  --port=19120
 *
 * 기기 (모두 Chromium 에뮬레이션 — 실기기 아님)
 *   desktop          1280×800, 키보드(Tab/Shift+Tab/Enter/Space/화살표)만으로 조작 — 방장
 *   pixel7-portrait  devices['Pixel 7'] (Android Chrome 에뮬레이션), 터치(tap)
 *   ipad-landscape   devices['iPad (gen 7) landscape'] — iPad Safari 실엔진 아님(Chromium), 터치(tap)
 *   회전 화면        같은 페이지를 setViewportSize로 돌려 pixel7-landscape(863×360) · ipad-portrait(810×1080)도 촬영
 *   WebSocket        context.routeWebSocket으로 중계(보낸 명령·영수증·좌석별 최신 뷰 추적, 필요할 때 수신 지연 주입)
 *
 * 흐름: 방 만들기 → 방 코드 입장 → 라운드 2 → 시작
 *   1판: 브리핑(배역만 사실표 DOM, 튜토리얼 5단계) → 접근성 끈 채 준비 → 공방(턴1 연타 질문 2개, 턴2 선서 답,
 *        턴3 16자 불가·IME 조합 중 Enter 미전송, 턴4 시간 초과 '자동', 턴5 중 상대 새로고침 복귀, 턴8 모바일 IME)
 *        → 발췌(같은 expectedVersion 동시 봉인 → stale 자동 재시도) → 배심(㉠/㉡·겹침, 투표) → 공개(연결선·테두리·점수·사과표 변경)
 *   2판: 역할 교대 확인 → 최소 제출(+ iPad IME) → 시간 초과 활용 → 봉인·투표 → 공개 → 종료 순위표
 *   누출 점검: 배심원·배역 소켓이 공개 전에 받은 모든 프레임 (사실표 문장·answersSeq·variantId·배역 원문)
 *   관찰(합격 조건 아님): 모바일 조작 버튼 위치(metrics), 회전 후 원문 따라가기(observations O1)
 * 결과: artifacts/e2e/<단계>-<기기>.png, artifacts/e2e/report.json (실패 검사가 있으면 종료 코드 1)
 */
import path from 'node:path';
import {
  REPO_ROOT,
  buildClient,
  createRecorder,
  environmentInfo,
  expectedScore,
  fmtScore,
  focusInfo,
  jurorLeakCheck,
  loadPlaywright,
  makePlayer,
  roleLeakCheck,
  roundOf,
  shoot,
  sleep,
  stageOf,
  startServer,
  tabTo,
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
const PORT = Number(args.port ?? 19120);
const OUT = path.join(REPO_ROOT, 'artifacts', 'e2e');

const strip = (d) => {
  const { defaultBrowserType, ...rest } = d;
  return rest;
};

const SPECS = {
  desktop: {
    name: 'desktop',
    label: '데스크톱 1280×800',
    emulation: 'Chromium 데스크톱',
    input: 'keyboard',
    nick: '하린',
    routeWs: true,
    contextOptions: { viewport: { width: 1280, height: 800 } },
    rotate: null,
  },
  pixel: {
    name: 'pixel7-portrait',
    label: "Pixel 7 세로 (devices['Pixel 7'])",
    emulation: 'Android Chrome 에뮬레이션 (Chromium, isMobile·hasTouch)',
    input: 'touch',
    nick: '태오',
    routeWs: true,
    contextOptions: strip(devices['Pixel 7']),
    rotate: { name: 'pixel7-landscape', viewport: devices['Pixel 7 landscape'].viewport },
  },
  ipad: {
    name: 'ipad-landscape',
    label: "iPad (gen 7) 가로 (devices['iPad (gen 7) landscape'])",
    emulation: 'iPad 뷰포트·UA 에뮬레이션 — Chromium 엔진, iPad Safari(WebKit) 실엔진 아님',
    input: 'touch',
    nick: '나래',
    routeWs: true,
    contextOptions: strip(devices['iPad (gen 7) landscape']),
    rotate: { name: 'ipad-portrait', viewport: devices['iPad (gen 7)'].viewport },
  },
};

const rec = createRecorder();
const { log, check } = rec;
const shots = [];
const notes = [];
const metrics = [];
const observations = [];

let server = null;
let browser = null;
let players = [];
let desk;
let pixel;
let ipad;

/* ───────────── 공통 동작 (키보드 / 터치) ───────────── */

const seatOf = (p) => p.view?.you?.seatId;
const findBySeat = (seat) => players.find((p) => seatOf(p) === seat);
const debateOf = (p) => p.view?.round?.debate;

async function shotAll(stage, { rotate = false, only } = {}) {
  const list = only ?? players;
  await Promise.all(list.map((p) => shoot(p, stage, OUT, rec, shots)));
  if (rotate) await rotatedShots(stage, list);
}

/** 같은 페이지를 회전(뷰포트 교체)해 다른 방향 레이아웃도 촬영하고 원래대로 돌린다 */
async function rotatedShots(stage, list = players) {
  await Promise.all(
    list
      .filter((p) => p.rotate)
      .map(async (p) => {
        const orig = p.page.viewportSize();
        await p.page.setViewportSize(p.rotate.viewport);
        await p.page.waitForTimeout(300);
        await shoot(p, stage, OUT, rec, shots, { device: p.rotate.name });
        await p.page.setViewportSize(orig);
        await p.page.waitForTimeout(100);
      }),
  );
}

async function press(p, key) {
  await p.page.keyboard.press(key);
}

async function tap(p, selector) {
  await p.page.locator(selector).first().tap();
}

async function toggleBurst(p) {
  if (p.input === 'keyboard') {
    await tabTo(p.page, { sel: '#burst-toggle' });
    await press(p, 'Space');
  } else {
    await tap(p, 'label[for="burst-toggle"]');
  }
  await p.page.waitForSelector('fieldset.line-editor >> nth=1', { timeout: 3000 });
}

/** 줄 n(1|2)의 질문 카드 index번째 선택 */
async function pickQuestion(p, line, index) {
  const name = `line${line}-q`;
  if (p.input === 'keyboard') {
    await tabTo(p.page, { sel: `input[name="${name}"]` });
    if (index === 0) await press(p, 'Space');
    else for (let i = 0; i < index; i++) await press(p, 'ArrowDown');
  } else {
    await p.page.locator(`label[for^="${name}-"]`).nth(index).tap();
  }
  return p.page.evaluate((n) => document.querySelector(`input[name="${n}"]:checked`)?.value ?? null, name);
}

/** 줄 n의 종류(answer|question|free) 선택 */
async function setMode(p, line, mode) {
  const name = `line${line}-mode`;
  if (p.input === 'keyboard') {
    await tabTo(p.page, { sel: `input[name="${name}"]` });
    const order = ['answer', 'question', 'free'];
    for (let i = 0; i < 4; i++) {
      const cur = await p.page.evaluate((n) => document.querySelector(`input[name="${n}"]:checked`)?.value ?? null, name);
      if (cur === mode) break;
      await press(p, order.indexOf(mode) < order.indexOf(cur) ? 'ArrowLeft' : 'ArrowRight');
    }
  } else {
    await tap(p, `label[for="${name}-${mode}"]`);
  }
  return p.page.evaluate((n) => document.querySelector(`input[name="${n}"]:checked`)?.value ?? null, name);
}

async function focusFree(p, line) {
  const sel = `#line${line}-text`;
  if (p.input === 'keyboard') await tabTo(p.page, { sel });
  else await tap(p, sel);
}

async function waitSubmitEnabled(p, timeout = 12_000) {
  await p.page.waitForSelector('.submit-row button:not([disabled])', { timeout });
}

/** 제출: 키보드는 (지금 포커스에서 Enter가 제출하면 그대로, 아니면 제출 버튼까지 Tab 후) Enter, 터치는 버튼 tap */
async function submitNow(p, { enterInPlace = false } = {}) {
  await waitSubmitEnabled(p);
  const before = p.sent.filter((s) => s.type === 'submitTurn').length;
  if (p.input === 'keyboard') {
    if (enterInPlace) {
      await press(p, 'Enter');
      try {
        await waitUntil(() => p.sent.filter((s) => s.type === 'submitTurn').length > before, { timeout: 1500, label: 'Enter 제출' });
        return 'enter-in-place';
      } catch {
        notes.push('제자리 Enter로 제출되지 않아 제출 버튼으로 Tab 이동 후 Enter');
      }
    }
    await tabTo(p.page, { sel: '.submit-row button' });
    await press(p, 'Enter');
  } else {
    await tap(p, '.submit-row button');
  }
  await waitUntil(() => p.sent.filter((s) => s.type === 'submitTurn').length > before, { timeout: 4000, label: `${p.name} submitTurn 전송` });
  return 'button';
}

/** 턴 t가 서버에서 열릴 때까지 (배역 뷰 기준). 제한 시간 = 그 턴이 열릴 예정 시각 + 20초 */
async function waitTurnOpen(p, t) {
  const d0 = debateOf(p);
  const opensIn = d0 && d0.kind === 'role' ? d0.startedAt + t * d0.turnMs - Date.now() : 0;
  await waitUntil(
    () => {
      const d = debateOf(p);
      return d && d.kind === 'role' && d.turnIndex === t && Date.now() >= d.startedAt + t * d.turnMs;
    },
    { timeout: Math.max(0, opensIn) + 20_000, label: `${p.name}: 턴 ${t + 1} 열림 (대기 시작 시점 턴 ${(d0?.turnIndex ?? -1) + 1})` },
  );
}

async function waitLines(p, n, timeout = 20_000) {
  await waitUntil(() => (debateOf(p)?.lines?.length ?? 0) >= n, { timeout, label: `${p.name}: 원문 ${n}줄` });
  return debateOf(p).lines;
}

async function pressReady(p) {
  if (p.input === 'keyboard') {
    await tabTo(p.page, { sel: '.ready-panel button', text: '준비 완료' });
    await press(p, 'Enter');
  } else {
    await tap(p, '.ready-panel button.btn-large');
  }
}

async function chooseCut(p, start) {
  if (p.input === 'keyboard') {
    await tabTo(p.page, { sel: '.cut-list' });
    for (let i = 0; i < 20; i++) {
      const act = await p.page.getAttribute('.cut-list', 'aria-activedescendant');
      if (act === `cut-opt-${start}`) break;
      await press(p, 'ArrowDown');
    }
    await press(p, 'Enter');
  } else {
    await tap(p, `#cut-opt-${start}`);
  }
  return p.page.getAttribute(`#cut-opt-${start}`, 'aria-selected');
}

async function openSealDialog(p) {
  if (p.input === 'keyboard') {
    await tabTo(p.page, { sel: 'button.btn-primary', text: '봉인' });
    await press(p, 'Enter');
  } else {
    await tap(p, 'section[aria-labelledby="preview-h"] button.btn-primary');
  }
  await p.page.waitForSelector('dialog[open]', { timeout: 3000 });
}

async function confirmDialog(p) {
  if (p.input === 'keyboard') await press(p, 'Enter');
  else await tap(p, 'dialog[open] .dialog-actions .btn-primary');
}

async function hostButton(p, text) {
  if (p.input === 'keyboard') {
    await tabTo(p.page, { sel: 'button', text, max: 150 });
    const fi = await focusInfo(p.page);
    await press(p, 'Enter');
    return fi;
  }
  await p.page.locator('button', { hasText: text }).first().tap();
  return null;
}

async function vote(p, a, b, apology) {
  for (const sel of [`label[for="issueA-${a}"]`, `label[for="issueB-${b}"]`, `label[for="apology-${apology}"]`]) {
    if (p.input === 'keyboard') throw new Error('배심원 키보드 투표는 이 시나리오에 없음');
    await tap(p, sel);
  }
  const label = await p.page.textContent('section.ballot button.btn-primary');
  await tap(p, 'section.ballot button.btn-primary');
  await p.page.waitForSelector('dialog[open]', { timeout: 3000 });
  await confirmDialog(p);
  return label?.trim();
}

const textOf = (p, sel) => p.page.locator(sel).first().textContent({ timeout: 3000 }).then((t) => (t ?? '').trim()).catch(() => null);
const countOf = (p, sel) => p.page.locator(sel).count();

/**
 * 한글 IME 조합 시험 (CDP Input.imeSetComposition → Enter → 미전송 확인 → Input.insertText로 확정 → 제출)
 * prefix는 keyboard.type(글자마다 insertText), steps는 조합 중 표시되는 글자 순서, commit은 확정 글자, suffix는 확정 뒤 추가 입력
 */
async function imeFreeLine(p, { id, prefix, steps, commit, suffix = '' }) {
  await focusFree(p, 1);
  await p.page.keyboard.type(prefix);
  const cdp = await p.ctx.newCDPSession(p.page);
  for (const t of steps) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
  const sentBefore = p.sent.filter((s) => s.type === 'submitTurn').length;
  const linesBefore = debateOf(p).lines.length;
  await press(p, 'Enter'); // 소프트 키보드의 Enter(이동) 키도 같은 keydown
  await sleep(600);
  const sentAfter = p.sent.filter((s) => s.type === 'submitTurn').length;
  const notSent = sentAfter === sentBefore && debateOf(p).lines.length === linesBefore;
  await cdp.send('Input.insertText', { text: commit });
  if (suffix) await p.page.keyboard.type(suffix);
  await sleep(150);
  const expected = prefix + commit + suffix;
  const val = await p.page.inputValue('#line1-text');
  const counter = await textOf(p, '#line1-count');
  await cdp.detach().catch(() => null);
  check(id, `한글 IME 조합 중 Enter 미전송 → 확정 후 '${expected}' (${counter})`, notSent && val === expected && counter === `${[...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(expected)].length}/15`, { notSent, val, counter }, p.name);
  await submitNow(p);
  const lines = await waitLines(p, linesBefore + 1);
  const last = lines[lines.length - 1];
  check(`${id}-commit`, '확정한 자유 줄이 그대로 커밋', last.kind === 'free' && last.text === expected && !last.auto, { last }, p.name);
}

/** 모바일에서 제출 버튼 등 주요 조작 요소가 첫 화면(스크롤 0) 안에 있는지 측정 — 관찰 기록용 */
async function foldMetric(p, stage, sel) {
  const m = await p.page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top + window.scrollY), bottom: Math.round(r.bottom + window.scrollY), innerHeight: window.innerHeight, docHeight: document.documentElement.scrollHeight };
  }, sel);
  const entry = { stage, device: p.name, selector: sel, ...m, aboveFold: m ? m.bottom <= m.innerHeight : null };
  metrics.push(entry);
  return entry;
}

/** 원문 상자(.transcript) 안에서 마지막 줄이 보이는지 */
function lastLineVisible(p) {
  return p.page.evaluate(() => {
    const box = document.querySelector('.transcript');
    const rows = box ? box.querySelectorAll('.line') : [];
    const last = rows[rows.length - 1];
    if (!box || !last) return null;
    const b = box.getBoundingClientRect();
    const l = last.getBoundingClientRect();
    return { lines: rows.length, lastSeq: Number(last.dataset.seq), visible: l.top >= b.top - 1 && l.bottom <= b.bottom + 1, scrollTop: Math.round(box.scrollTop), scrollHeight: box.scrollHeight, clientHeight: box.clientHeight };
  });
}

/** 어느 연속 3줄도 한 사람이 독점하지 않는지 */
function noMonopoly(lines) {
  for (let i = 0; i + 2 < lines.length; i++) {
    const s = new Set(lines.slice(i, i + 3).map((l) => l.speaker));
    if (s.size < 2) return { ok: false, at: lines[i].seq };
  }
  return { ok: true };
}

/* ───────────── 시나리오 ───────────── */

async function lobbyPhase() {
  await Promise.all(players.map((p) => p.page.goto(server.base, { waitUntil: 'networkidle' })));
  await Promise.all(players.map((p) => p.page.waitForSelector('#nick')));
  await shotAll('01-home', { rotate: true });

  // 방장: 키보드만으로 닉네임 → 방 만들기
  await tabTo(desk.page, { sel: '#nick' });
  await desk.page.keyboard.type(desk.nick);
  await tabTo(desk.page, { sel: 'button', text: '방 만들기' });
  const fi = await focusInfo(desk.page);
  check('K1', '데스크톱: Tab으로 [방 만들기] 포커스, 포커스 표시(:focus-visible 테두리) 보임', fi?.visibleRing, fi, desk.name);
  await press(desk, 'Enter');
  await waitUntil(() => stageOf(desk) === 'lobby', { label: '방장 로비 진입' });
  const code = desk.view.roomCode;
  const shown = await textOf(desk, '.room-code');
  check('L1', `방 만들기 → 로비, 방 코드 표시 (${code})`, /^[A-Z0-9]{4}$/.test(code) && shown === code, { code, shown }, desk.name);

  // 나머지: 터치로 닉네임·방 코드(소문자로 입력 → 자동 대문자) 입력 후 [입장]
  for (const p of [pixel, ipad]) {
    await tap(p, '#nick');
    await p.page.keyboard.type(p.nick);
    await tap(p, '#code');
    await p.page.keyboard.type(code.toLowerCase());
    const val = await p.page.inputValue('#code');
    await tap(p, 'form.home-form button[type="submit"]');
    await waitUntil(() => stageOf(p) === 'lobby', { label: `${p.name} 로비 진입` });
    check('L2', `방 코드로 입장 (소문자 입력 → '${val}')`, val === code && p.view.roomCode === code, { val, code }, p.name);
  }
  await waitUntil(() => players.every((p) => p.view.players.length === 3), { label: '참가자 3명' });
  const names = desk.view.players.map((p) => p.nickname);
  check('L3', `참가자 3명, 입장 순서 = ${players.map((p) => p.nick).join('·')}`, JSON.stringify(names) === JSON.stringify(players.map((p) => p.nick)), names);

  // 라운드 수 3 → 2 (키보드)
  await tabTo(desk.page, { sel: 'button[aria-label="라운드 하나 줄이기"]' });
  await press(desk, 'Enter');
  await waitUntil(() => players.every((p) => p.view.settings.rounds === 2), { label: '라운드 2' });
  const stepper = await textOf(desk, '.stepper-value');
  const guestText = await textOf(pixel, 'section[aria-labelledby="settings-h"]');
  check('L4', '라운드 수 2 설정 (방장 표시 · 참가자 화면 반영)', stepper === '2' && guestText.includes('라운드 수: 2'), { stepper, guest: guestText.slice(0, 40) });
  await shotAll('02-lobby', { rotate: true });

  await tabTo(desk.page, { sel: 'button', text: '게임 시작' });
  await press(desk, 'Enter');
  await waitStage(players, 'briefing', { roundIndex: 0 });
  log('1판 브리핑 시작');
}

/** 판 r의 배역·배심원 플레이어 */
function castOf(p0) {
  const r = roundOf(p0);
  return { A: findBySeat(r.roles.A), B: findBySeat(r.roles.B), J: r.jurors.map(findBySeat), r };
}

async function briefingChecks(cast, ri) {
  const { A, B, J } = cast;
  for (const p of [A, B]) {
    const facts = await countOf(p, '.secret .fact-list li');
    const panel = await countOf(p, '#secret-h');
    check(`B${ri + 1}-1`, '배역: 비공개 사실표 보임 (DOM)', facts > 0 && panel === 1 && (p.view.round.secret?.facts?.length ?? 0) === facts, { facts, panel }, p.name);
    const cards = await countOf(p, '#cards-h');
    check(`B${ri + 1}-2`, '배역: 질문 카드 패널 보임', cards === 1, { cards }, p.name);
  }
  for (const p of J) {
    const secretDom = await countOf(p, '.secret, .fact-list, #secret-h, #cards-h, .qcard');
    const note = await countOf(p, '#juror-note-h');
    check(`B${ri + 1}-3`, '배심원: 사실표·질문 카드 DOM 없음 + 배심원 안내만', secretDom === 0 && note === 1 && p.view.round.secret === null, { secretDom, note, viewSecret: p.view.round.secret }, p.name);
  }
}

async function tutorialSteps(p, times, first) {
  for (let i = 0; i < times; i++) {
    if (p.input === 'keyboard') {
      if (i === 0 && first) await tabTo(p.page, { sel: '.tutorial button', text: '다음' });
      await press(p, 'Enter');
    } else {
      await p.page.locator('.tutorial button', { hasText: '다음' }).tap();
    }
  }
}

async function round1() {
  const cast = castOf(desk);
  const { A, B, J, r } = cast;
  check('R1-1', '1판 역할 배정 (SPEC 1.1: A=입장 1번, B=2번, 배심원=3번)', A === desk && B === pixel && J.length === 1 && J[0] === ipad, {
    A: A?.name,
    B: B?.name,
    J: J.map((x) => x?.name),
  });
  check('R1-2', '1판 첫 발언자 A, 튜토리얼 켜짐', r.firstSpeaker === 'A' && r.briefing?.tutorial === true, { firstSpeaker: r.firstSpeaker, tutorial: r.briefing?.tutorial });
  await briefingChecks(cast, 0);
  const factTexts0 = A.view.round.secret.facts.map((f) => f.text);
  await shotAll('03-briefing', { rotate: true });

  // 튜토리얼: 3단계까지 넘겨 연결선 확인 → 5단계까지
  await Promise.all(players.map((p) => tutorialSteps(p, 2, true)));
  for (const p of players) {
    const cnt = await textOf(p, '.tutorial .tut-count');
    const link = await textOf(p, '.tutorial .link-label');
    const svg = await countOf(p, '.tutorial .link-svg .link-path');
    check('T1', "튜토리얼 3단계: 연타 질문 두 개 뒤 첫 '응' → '↳ 1번 질문에 대한 답' + 연결선", cnt?.startsWith('단계 3/5') && link?.includes('1번 질문에 대한 답') && svg === 1, { cnt, link, svg }, p.name);
  }
  await Promise.all(players.map((p) => p.page.locator('.tutorial').screenshot({ path: path.join(OUT, `03b-tutorial-step3-${p.name}.png`) }).catch(() => null)));
  await Promise.all(players.map((p) => tutorialSteps(p, 2, false)));
  for (const p of players) {
    const cnt = await textOf(p, '.tutorial .tut-count');
    const link = await textOf(p, '.tutorial .link-label');
    const nextDisabled = await p.page.locator('.tutorial button', { hasText: '다음' }).isDisabled();
    check('T2', '튜토리얼 5단계 끝까지 넘김 (둘째 답 → 2번 질문)', cnt?.startsWith('단계 5/5') && link?.includes('2번 질문에 대한 답') && nextDisabled, { cnt, link, nextDisabled }, p.name);
  }

  // 접근성 모드 끈 채로 두 배역 준비
  for (const p of [A, B]) {
    const acc = await p.page.isChecked('#acc-toggle');
    const status = await textOf(p, '.acc-status');
    check('A1', '접근성 모드 꺼짐 (요청 안 함, 15초/턴 표시)', acc === false && status.includes('15초/턴') && !p.view.round.briefing.accessibility.A && !p.view.round.briefing.accessibility.B, { acc, status: status.slice(0, 60) }, p.name);
  }
  await pressReady(A);
  await waitUntil(() => A.view.round?.briefing?.ready?.A === true, { label: 'A 준비' });
  const readyFocus = await focusInfo(A.page);
  check('K2', '데스크톱: [준비 완료]를 Enter로 누름, 포커스 표시 유지', readyFocus?.visibleRing, readyFocus, A.name);
  await pressReady(B);
  await waitStage(players, 'debate', { roundIndex: 0, timeout: 10_000 });
  log('1판 공방 시작');

  const F = findBySeat(r.roles[r.firstSpeaker]);
  const S = F === A ? B : A;
  const d0 = debateOf(F);
  check('D1', '공방 15초/턴 × 12턴, 접근성 아님, 1턴 발언자 = 첫 발언자', d0.turnMs === 15_000 && !d0.accessible && d0.schedule.length === 12 && d0.schedule[0] === r.firstSpeaker, {
    turnMs: d0.turnMs,
    accessible: d0.accessible,
    schedule: d0.schedule.join(''),
  });
  check('D2', '배심원: 공방 대기 화면 (원문 없음)', debateOf(ipad)?.kind === 'juror' && (await countOf(ipad, '.transcript')) === 0 && (await textOf(ipad, '#screen-title')) === '공방 진행 중', null, ipad.name);

  for (const p of [A, B]) await foldMetric(p, '1판 공방 시작', '.submit-row button');

  /* 턴 1 (F): 연타로 질문 두 개 — 카운트다운 동안 초안 작성 */
  const hint = await textOf(F, '.composer .hint-strong');
  check('D3', '첫 턴 강제 질문 안내 (아직 질문 안 함 → 첫 줄 선서 질문)', hint?.includes('아직 질문을 하지 않았어요'), { hint }, F.name);
  await toggleBurst(F);
  const q1 = await pickQuestion(F, 1, 0);
  const m2 = await setMode(F, 2, 'question');
  const q2 = await pickQuestion(F, 2, 1);
  const preReason = await textOf(F, '#submit-reason');
  check('D4', '연타 켜고 줄 1·2 질문 카드 선택 (공방 시작 전 초안 작성)', (await F.page.isChecked('#burst-toggle')) && q1 && m2 === 'question' && q2 && q1 !== q2, { q1, m2, q2, preReason }, F.name);
  await waitTurnOpen(F, 0);
  const label0 = await (async () => {
    await waitSubmitEnabled(F);
    return textOf(F, '.submit-row button');
  })();
  const how0 = await submitNow(F, { enterInPlace: true });
  let lines = await waitLines(F, 2);
  const sent0 = F.sent.filter((s) => s.type === 'submitTurn').at(-1);
  check(
    'D5',
    `턴 1 연타 제출 (${how0 === 'enter-in-place' ? '질문 카드에서 Enter' : '제출 버튼 Enter'}) → 1·2번 선서 질문, 토큰 2/3`,
    label0.includes('연타 제출') &&
      sent0?.payload?.lines?.length === 2 &&
      lines[0].kind === 'question' &&
      lines[1].kind === 'question' &&
      lines[0].sworn &&
      lines[1].sworn &&
      debateOf(F).tokens[r.firstSpeaker] === 2,
    { label0, payload: sent0?.payload, lines: lines.map((l) => `${l.seq}${l.speaker}:${l.kind}:${l.text}`) },
    F.name,
  );
  await waitUntil(() => (debateOf(S)?.lines?.length ?? 0) >= 2, { label: 'S 원문 2줄' });
  const swornDom = await countOf(S, '.transcript .line.kind-question .tag-sworn');
  check('D6', '상대 화면에도 ⚖ 선서 질문 2줄 표시', swornDom === 2, { swornDom }, S.name);
  await shotAll('04-debate-turn1-burst');

  /* 턴 2 (S): 선서 답 — 가장 오래된 질문(1번)에 답 */
  await waitTurnOpen(S, 1);
  const qS = debateOf(S).myQueue;
  const preview = await textOf(S, '.answer-preview');
  const hintS = await textOf(S, '.composer .hint-strong');
  check('D7', '상대: 밀린 질문 2개, 첫 줄 선서 답 고정, 미리보기 = 1번 질문(FIFO)', qS.length === 2 && qS[0].seq === 1 && preview?.includes(qS[0].text) && hintS?.includes('밀린 질문이 2개'), {
    queue: qS.map((q) => `${q.seq}:${q.text}→${q.answer}`),
    preview,
    hintS,
  }, S.name);
  await submitNow(S);
  lines = await waitLines(S, 3);
  check('D8', `턴 2 선서 답 '${lines[2]?.text}' (1번 질문의 사실대로)`, lines[2].kind === 'answer' && lines[2].sworn && lines[2].speaker !== r.firstSpeaker && lines[2].text === qS[0].answer, { line3: lines[2] }, S.name);

  /* 턴 3 (F): 한국어 자유 줄 — 글자 수, 16자 불가, IME 조합 중 Enter 미전송 */
  await waitTurnOpen(F, 2);
  await focusFree(F, 1);
  await F.page.keyboard.type('설거지만 했어. 지갑은 아냐!');
  const c16 = await textOf(F, '#line1-count');
  const over = await F.page.locator('#line1-count').evaluate((el) => el.classList.contains('over'));
  const dis16 = await F.page.locator('.submit-row button').isDisabled();
  const err16 = await textOf(F, '#line1-err');
  const reason16 = await textOf(F, '#submit-reason');
  check('E4-1', "16자 '설거지만 했어. 지갑은 아냐!' → 16/15 빨간 표시 + 제출 버튼 비활성 + 오류 문구", c16 === '16/15' && over && dis16 && err16.includes('15자') && reason16.includes('15자'), { c16, over, dis16, err16, reason16 }, F.name);
  await press(F, 'Control+A');
  await press(F, 'Backspace');
  const c0 = await textOf(F, '#line1-count');
  await F.page.keyboard.type('설거지만 했어. 지갑은 아');
  const c14 = await textOf(F, '#line1-count');
  const cdp = await F.ctx.newCDPSession(F.page);
  await cdp.send('Input.imeSetComposition', { text: '\u{3134}', selectionStart: 1, selectionEnd: 1 }); // ㄴ
  await cdp.send('Input.imeSetComposition', { text: '냐', selectionStart: 1, selectionEnd: 1 });
  const sentBefore = F.sent.filter((s) => s.type === 'submitTurn').length;
  const linesBefore = debateOf(F).lines.length;
  await press(F, 'Enter');
  await sleep(600);
  const sentAfterIme = F.sent.filter((s) => s.type === 'submitTurn').length;
  const valDuring = await F.page.inputValue('#line1-text');
  check('E4-2', 'IME 조합 중(imeSetComposition) Enter → submitTurn 전송 안 됨, 줄 그대로', sentAfterIme === sentBefore && debateOf(F).lines.length === linesBefore, { c0, c14, valDuring, sentBefore, sentAfterIme }, F.name);
  await cdp.send('Input.insertText', { text: '냐' });
  await sleep(150);
  const val15 = await F.page.inputValue('#line1-text');
  const c15 = await textOf(F, '#line1-count');
  const en15 = await F.page.locator('.submit-row button').isEnabled();
  check('E4-3', "insertText로 조합 확정 → '설거지만 했어. 지갑은 아냐' 15/15, 제출 가능", val15 === '설거지만 했어. 지갑은 아냐' && c15 === '15/15' && en15, { val15, c15, en15 }, F.name);
  await press(F, 'Enter');
  lines = await waitLines(F, 4);
  check('E4-4', '확정 후 Enter → 4번 줄 자유 줄 15자 커밋 (선서 표시 없음)', lines[3].kind === 'free' && lines[3].text === '설거지만 했어. 지갑은 아냐' && !lines[3].sworn && !lines[3].auto, { line4: lines[3] }, F.name);
  await cdp.detach().catch(() => null);

  /* 턴 4 (S): 일부러 시간 초과 → 밀린 2번 질문의 선서 답 자동 확정 */
  await waitTurnOpen(S, 3);
  const pending = debateOf(S).myQueue[0];
  await waitUntil(() => (debateOf(S)?.turnIndex ?? 0) >= 4, { timeout: 20_000, label: '턴 4 마감' });
  lines = await waitLines(S, 5);
  const autoS = await textOf(S, '.transcript .line[data-seq="5"] .tag-auto');
  const autoF = await textOf(F, '.transcript .line[data-seq="5"] .tag-auto');
  check('D9', "턴 4 시간 초과 → 5번 줄 자동 선서 답(2번 질문), '자동' 표시", lines[4].auto && lines[4].kind === 'answer' && lines[4].text === pending?.answer && autoS === '자동' && autoF === '자동', { line5: lines[4], pending, autoS, autoF });
  await shotAll('05-debate-auto');

  /* 턴 5 (F 차례) 중 S 페이지 새로고침 → 같은 자리·같은 역할로 복귀 */
  const sessBefore = JSON.parse(await S.page.evaluate(() => localStorage.getItem('de:session')));
  const roleBefore = S.view.round.myRole;
  const reloadAt = Date.now();
  const sockets0 = S.sockets;
  await S.page.reload({ waitUntil: 'domcontentloaded' });
  await waitTurnOpen(F, 4);
  await focusFree(F, 1);
  await F.page.keyboard.type('그럼 지갑은 누가?');
  await press(F, 'Enter');
  await waitUntil(() => S.sockets > sockets0 && (S.joinedAt ?? 0) > reloadAt && stageOf(S) === 'debate', { timeout: 15_000, label: '새로고침 후 복귀' });
  await S.page.waitForSelector('.composer', { timeout: 10_000 });
  const composerAt = Date.now();
  const sessAfter = JSON.parse(await S.page.evaluate(() => localStorage.getItem('de:session')));
  const connText = await textOf(S, '.statusbar .conn');
  const lineDom = await countOf(S, '.transcript .line');
  check('C1', `공방 중 새로고침 → ${S.joinedAt - reloadAt}ms 만에 resume(joined), ${composerAt - reloadAt}ms 안에 작성기 표시 — 같은 좌석·같은 역할, 원문 유지`, sessAfter.seatId === sessBefore.seatId && seatOf(S) === sessBefore.seatId && S.view.round.myRole === roleBefore && lineDom >= 5 && connText.includes('연결됨'), {
    seatBefore: sessBefore.seatId,
    seatAfter: seatOf(S),
    roleBefore,
    roleAfter: S.view.round.myRole,
    lineDom,
    connText,
    reloadToJoinedMs: S.joinedAt - reloadAt,
    reloadToComposerMs: composerAt - reloadAt,
  }, S.name);
  lines = await waitLines(F, 6);
  check('D10', '새로고침 중에도 상대 턴 제출 정상 (6번 자유 줄)', lines[5].kind === 'free' && lines[5].text === '그럼 지갑은 누가?', { line6: lines[5] }, F.name);

  /* 턴 6 (S, 복귀 직후): 강제 질문 → 질문 카드 tap 제출 (공방 계속) */
  await waitTurnOpen(S, 5);
  const hintQ = await textOf(S, '.composer .hint-strong');
  const qS1 = await pickQuestion(S, 1, 0);
  await submitNow(S);
  lines = await waitLines(S, 7);
  check('D11', '복귀 후 다음 내 턴: 강제 질문 안내 → 카드 tap 제출 (7번 선서 질문)', hintQ?.includes('아직 질문을 하지 않았어요') && lines[6].kind === 'question' && lines[6].speaker !== r.firstSpeaker && !!qS1, { hintQ, qS1, line7: lines[6] }, S.name);

  /* 턴 7 (F): 자동 확정 (밀린 답) — 그동안 회전 화면 촬영 */
  await waitTurnOpen(F, 6);
  await sleep(800);
  await shotAll('06-debate-mid', { rotate: true });

  // 관찰: 공방 중 휴대폰을 가로로 돌린 뒤 새 줄이 올라오면 원문 상자가 최신 줄을 따라가는지
  {
    const before = await lastLineVisible(S);
    const orig = S.page.viewportSize();
    await S.page.setViewportSize(S.rotate.viewport);
    await sleep(300);
    const afterRotate = await lastLineVisible(S);
    const n0 = debateOf(S).lines.length;
    await waitUntil(() => debateOf(S).lines.length > n0, { timeout: 16_000, label: '회전 후 새 줄' });
    await sleep(400);
    const afterNewLine = await lastLineVisible(S);
    await shoot(S, '06b-debate-rotated-newline', OUT, rec, shots, { device: S.rotate.name });
    await S.page.setViewportSize(orig);
    await sleep(300);
    const backPortrait = await lastLineVisible(S);
    observations.push({
      id: 'O1',
      device: S.name,
      title: '공방 중 세로→가로 회전 후 새 줄 도착 시 원문 상자가 최신 줄을 보여 주는지',
      ok: !!(before?.visible && afterRotate?.visible && afterNewLine?.visible),
      before,
      afterRotate,
      afterNewLine,
      backPortrait,
    });
    log(`관찰 O1 회전 후 최신 줄 보임: 회전 전 ${before?.visible} · 회전 직후 ${afterRotate?.visible} · 새 줄 뒤 ${afterNewLine?.visible} · 세로 복귀 ${backPortrait?.visible}`);
  }

  /* 턴 8 (S, 터치): 모바일에서도 한글 조합 중 Enter 미전송 → 확정 후 tap 제출 */
  await waitTurnOpen(S, 7);
  await imeFreeLine(S, { id: 'E4-5', prefix: '내가 안 했다니', steps: ['\u{3132}', '까'], commit: '까' });

  /* 턴 9~12: 자동 확정 */
  await waitStage(players, 'cut', { roundIndex: 0, timeout: 110_000 });
  log('1판 발췌 시작');
  const all = A.view.round.cut.lines;
  const mono = noMonopoly(all);
  check('D12', `공방 종료: 12턴 → ${all.length}줄, 자동 ${all.filter((l) => l.auto).length}줄, 어느 연속 3줄도 한 사람 독점 없음`, all.length === 13 && mono.ok && new Set(all.map((l) => l.turn)).size === 12, {
    lines: all.map((l) => `${l.seq}${l.speaker}${l.auto ? '*' : ''}:${l.kind}`).join(' '),
    mono,
  });

  /* 발췌: 두 배역 선택 → 봉인 대화상자를 연 뒤 동시에 확인 (stale 재시도로 둘 다 성공해야) */
  await shotAll('07-cut', { rotate: true });
  for (const p of [A, B]) await foldMetric(p, '1판 발췌', 'section[aria-labelledby="preview-h"] button.btn-primary');
  const vs = A.view.round.cut.validStarts;
  const startA = vs.includes(2) ? 2 : vs[0];
  const startB = vs.includes(1) ? 1 : vs[1] ?? vs[0];
  const selA = await chooseCut(A, startA);
  const selB = await chooseCut(B, startB);
  check('X1', `발췌 시작 줄 선택: A(키보드 ↓·Enter) ${startA}, B(tap) ${startB}`, selA === 'true' && selB === 'true', { validStarts: vs, selA, selB });
  await openSealDialog(A);
  const dlgFocus = await focusInfo(A.page);
  await openSealDialog(B);
  check('K3', '데스크톱: 봉인 확인 대화상자가 열리면 [봉인] 버튼에 포커스', dlgFocus?.text === '봉인', dlgFocus, A.name);
  const recBefore = { A: A.receipts.length, B: B.receipts.length };
  // 터치 쪽 수신에 0.5초 지연(모바일 망 지연 흉내)을 넣어 두 명령이 같은 expectedVersion으로 나가게 한다
  B.inDelay = 500;
  await Promise.all([confirmDialog(A), confirmDialog(B)]);
  await waitStage(players, 'jury', { roundIndex: 0, timeout: 15_000 });
  B.inDelay = 0;
  const sealInfo = {};
  for (const [k, p] of [['A', A], ['B', B]]) {
    const sentSeal = p.sent.filter((s) => s.type === 'sealCut');
    const rcpt = p.receipts.slice(recBefore[k]).filter((x) => x.type === 'sealCut');
    sealInfo[k] = { sent: sentSeal.map((s) => ({ commandId: s.commandId.slice(0, 8), expectedVersion: s.expectedVersion })), receipts: rcpt.map((x) => `${x.status}${x.code ? `:${x.code}` : ''}`) };
  }
  const staleSeen = [...sealInfo.A.receipts, ...sealInfo.B.receipts].some((s) => s.startsWith('stale'));
  const bothAccepted = sealInfo.A.receipts.includes('accepted') && sealInfo.B.receipts.includes('accepted');
  const retried = Object.values(sealInfo).some((x) => x.receipts[0]?.startsWith('stale') && x.sent.length === 2 && x.sent[0].commandId !== x.sent[1].commandId);
  sealInfo.sameExpectedVersion = sealInfo.A.sent[0]?.expectedVersion === sealInfo.B.sent[0]?.expectedVersion;
  check('X2', '두 배역 동시 봉인(같은 expectedVersion, 터치 쪽 수신 0.5초 지연) → 한쪽 stale → 새 commandId로 자동 재시도 → 둘 다 accepted → 배심 단계', bothAccepted && staleSeen && retried, sealInfo);

  /* 배심 (배심원 tap): 두 장 ㉠/㉡ · 겹침 표시 확인 → 투표 */
  const Jp = J[0];
  await shotAll('08-jury', { rotate: true });
  await foldMetric(J[0], '1판 배심', 'section.ballot button.btn-primary');
  const jv = Jp.view.round.jury;
  const labels = await Jp.page.$$eval('.jury-cards .card-label', (els) => els.map((e) => e.textContent.trim()));
  const winA = [startA, startA + 1, startA + 2];
  const winB = [startB, startB + 1, startB + 2];
  const expOverlap = winA.filter((s) => winB.includes(s));
  const overlapTags = await countOf(Jp, '.jury-cards .tag-overlap');
  const axisBoth = await textOf(Jp, '.axis .axis-both');
  const gapBand = await countOf(Jp, '.jury-cards .gap-band');
  check('J1', `배심원: 두 장 ㉠/㉡, 겹침 줄 ${expOverlap.join('·')} 연결 표시(⇄ 겹침 꼬리표·축)`, JSON.stringify(labels) === JSON.stringify(['\u{3260}', '\u{3261}']) && JSON.stringify(jv.overlapSeqs) === JSON.stringify(expOverlap) && overlapTags === expOverlap.length * 2 && (expOverlap.length === 0 || axisBoth?.includes('겹침')), {
    labels,
    overlapSeqs: jv.overlapSeqs,
    overlapTags,
    axisBoth,
    gapBand,
    cards: jv.cards.map((c) => `${c.label}:${c.lines.map((l) => l.seq).join(',')}`),
  }, Jp.name);
  const leak0 = jurorLeakCheck(Jp, 0, factTexts0);
  check('S1', `배심원 소켓 프레임(공개 전 ${leak0.inspected}개)에 사실표·답변 연결키·변형 id·배역 원문 없음`, leak0.problems.length === 0, leak0.problems, Jp.name);
  for (const p of [A, B]) {
    const lk = roleLeakCheck(p, 0);
    check('S2', `배역 소켓 프레임(공개 전 ${lk.inspected}개)에 answersSeq·variantId 없음`, lk.problems.length === 0, lk.problems, p.name);
  }
  const ballot0 = { issueA: 'false', issueB: 'hold', apology: 'B' };
  const voteLabel = await vote(Jp, ballot0.issueA, ballot0.issueB, ballot0.apology);
  check('J2', '배심원 tap 투표: 쟁점 A 거짓 · 쟁점 B 판단 보류 · 사과 B → 제출 확인', voteLabel === '투표 제출', { voteLabel }, Jp.name);
  await waitStage(players, 'reveal', { roundIndex: 0, timeout: 15_000 });
  log('1판 원문 공개');

  await revealChecks(cast, 0, ballot0, { tapLinkOn: B });
  await shotAll('09-reveal', { rotate: true });

  // 사과표 변경 (배심원) → 집계 변화, 점수 고정
  const scoreBefore = JSON.stringify(Jp.view.round.reveal.score);
  await tap(Jp, 'label[for="revise-A"]');
  await waitUntil(() => players.every((p) => p.view.round.reveal.apologyRevised.A === 1 && p.view.round.reveal.apologyRevised.B === 0), { label: '사과표 변경 반영' });
  const tally = await desk.page.$$eval('.apology-panel .tally-row:not(.tally-head)', (rows) => rows.map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  const scoreAfter = JSON.stringify(desk.view.round.reveal.score);
  const rv = desk.view.round.reveal;
  check('V6', '공개 후 사과표 B→A 변경: 1차/공개 후 집계에 ▲▼ 표시, 점수 고정', rv.apologyFirst.B === 1 && rv.apologyRevised.A === 1 && tally.some((t) => t.includes('\u{25B2}')) && tally.some((t) => t.includes('\u{25BC}')) && scoreBefore === scoreAfter, { tally, first: rv.apologyFirst, revised: rv.apologyRevised, scoreBefore, scoreAfter });
  await shotAll('10-reveal-apology-revised');

  const fiNext = await hostButton(desk, '다음 사건');
  check('K4', '데스크톱: Tab으로 [다음 사건] 도달 후 Enter', fiNext?.text?.includes('다음 사건') && fiNext.visibleRing, fiNext, desk.name);
  await waitStage(players, 'briefing', { roundIndex: 1, timeout: 10_000 });
  log('2판 브리핑 시작');
  return { cast, ballot0 };
}

async function revealChecks(cast, ri, ballot, { tapLinkOn } = {}) {
  const { A, B, J } = cast;
  const rv = A.view.round.reveal;
  const tag = `V${ri + 1}`;
  const exp = expectedScore(rv.ballots, rv.truth);
  check(`${tag}-1`, `판 상태 순위 반영, 점수 = 배심표 계산값 (A ${fmtScore(exp?.roles.A)} · B ${fmtScore(exp?.roles.B)})`, rv.status === 'ranked' && rv.ranked && rv.score && Math.abs(rv.score.roles.A - exp.roles.A) < 1e-9 && Math.abs(rv.score.roles.B - exp.roles.B) < 1e-9 && Object.entries(exp.jurors).every(([s, n]) => rv.score.jurors[s] === n), {
    status: rv.status,
    score: rv.score,
    expected: exp,
    truth: rv.truth,
    ballots: rv.ballots,
  });
  const qs = rv.lines.filter((l) => l.kind === 'question').map((l) => l.seq);
  const ans = rv.lines.filter((l) => typeof l.answersSeq === 'number');
  const fifo = ans.every((l, i) => i === 0 || l.answersSeq > ans[i - 1].answersSeq) && ans.every((l) => qs.includes(l.answersSeq));
  check(`${tag}-2`, `공개 원문 ${rv.lines.length}줄, 답 ${ans.length}개의 연결키(answersSeq) FIFO 순서로 질문에 연결`, fifo && (ri !== 0 || (ans[0]?.seq === 3 && ans[0]?.answersSeq === 1 && ans[1]?.seq === 5 && ans[1]?.answersSeq === 2)), ans.map((l) => `${l.seq}→${l.answersSeq}`));

  const labelOf = (role) => (rv.leftCut === role ? '\u{3260}' : '\u{3261}');
  for (const p of [A, B, ...J]) {
    const firstAns = ans[0];
    const linkBtn = firstAns ? await textOf(p, `.reveal-lines .line[data-seq="${firstAns.seq}"] .link-btn`) : null;
    const svg = await countOf(p, '.reveal-lines .link-svg .link-path');
    const capA = await countOf(p, '.reveal-lines .line.cap-A');
    const capB = await countOf(p, '.reveal-lines .line.cap-B');
    const tagA = await textOf(p, '.reveal-lines .tag-cap-A');
    const tagB = await textOf(p, '.reveal-lines .tag-cap-B');
    const styles = await p.page.evaluate(() => {
      const st = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { border: cs.borderTopStyle, outline: cs.outlineStyle };
      };
      return { onlyA: st('.reveal-lines .line.cap-A:not(.cap-B)'), onlyB: st('.reveal-lines .line.cap-B:not(.cap-A)'), both: st('.reveal-lines .line.cap-A.cap-B') };
    });
    const truth = await p.page.$$eval('.truth-panel .truth', (els) => els.map((e) => e.textContent.trim()));
    const scoreA = await textOf(p, '.score-role.score-A .score-num');
    const scoreB = await textOf(p, '.score-role.score-B .score-num');
    const banner = await textOf(p, '.status-banner');
    const expTruth = [rv.truth.A ? '참 \u{2714}' : '거짓 \u{2718}', rv.truth.B ? '참 \u{2714}' : '거짓 \u{2718}'];
    check(
      `${tag}-3`,
      `공개 화면: '↳ ${firstAns?.answersSeq}번 질문에 대한 답' + 연결선, 두 창 테두리(A 실선·B 점선)·꼬리표(배심원에게 ㉠/㉡), 진위, 점수, 순위 반영`,
      linkBtn === `\u{21B3} ${firstAns?.answersSeq}번 질문에 대한 답` &&
        svg === 1 &&
        capA === 3 &&
        capB === 3 &&
        tagA?.includes('A의 캡처') &&
        tagA?.includes(`배심원에게 ${labelOf('A')}`) &&
        tagB?.includes('B의 캡처') &&
        tagB?.includes(`배심원에게 ${labelOf('B')}`) &&
        (styles.onlyA === null || styles.onlyA.border === 'solid') &&
        (styles.onlyB === null || styles.onlyB.border === 'dashed') &&
        (styles.both === null || styles.both.outline === 'dashed') &&
        JSON.stringify(truth) === JSON.stringify(expTruth) &&
        scoreA === fmtScore(exp.roles.A) &&
        scoreB === fmtScore(exp.roles.B) &&
        banner?.includes('순위 반영'),
      { linkBtn, svg, capA, capB, tagA, tagB, styles, truth, scoreA, scoreB, banner: banner?.slice(0, 30) },
      p.name,
    );
  }
  const jurorScoreText = await textOf(J[0], '.ballot-list .ballot-score');
  check(`${tag}-4`, `배심원 점수 표시 '배심 점수 ${fmtScore(exp.jurors[seatOf(J[0])])}/2'`, jurorScoreText === `배심 점수 ${fmtScore(exp.jurors[seatOf(J[0])])}/2`, { jurorScoreText }, J[0].name);

  if (tapLinkOn && ans[1]) {
    const target = ans[1];
    await tap(tapLinkOn, `.reveal-lines .line[data-seq="${target.seq}"] .link-btn`);
    await sleep(200);
    const pressed = await tapLinkOn.page.getAttribute(`.reveal-lines .line[data-seq="${target.seq}"] .link-btn`, 'aria-pressed');
    const isTarget = await countOf(tapLinkOn, `.reveal-lines .line[data-seq="${target.answersSeq}"].link-target`);
    check(`${tag}-5`, `'↳' 버튼 tap → ${target.seq}번 답이 실제로 답한 ${target.answersSeq}번 질문 강조`, pressed === 'true' && isTarget === 1, { pressed, isTarget }, tapLinkOn.name);
  }
}

async function round2(prev) {
  const cast = castOf(desk);
  const { A, B, J, r } = cast;
  const p1 = prev.cast;
  // SPEC 1.1: 후보 순서 p[2], p[0] → 두 배역, p[1] 배심원. A/B 라벨은 사람 기준 첫 발언 공정성(첫 발언 횟수가 적은 사람이 첫 발언 배역)
  const firstPerson0 = findBySeat(p1.r.roles[p1.r.firstSpeaker]);
  const firstPerson1 = findBySeat(r.roles[r.firstSpeaker]);
  check('R2-1', '2판 역할 교대 (SPEC 1.1: 배역 = 입장 3번·1번, 배심원 = 입장 2번) — 이전 배심원이 배역이 됨', new Set([A, B]).size === 2 && [A, B].includes(ipad) && [A, B].includes(desk) && J.length === 1 && J[0] === pixel && [A, B].includes(p1.J[0]), {
    prev: { A: p1.A.name, B: p1.B.name, J: p1.J.map((x) => x.name), first: firstPerson0?.name },
    now: { A: A?.name, B: B?.name, J: J.map((x) => x?.name), first: firstPerson1?.name },
  });
  check('R2-2', `2판 첫 발언 배역 ${r.firstSpeaker}(배역 기준 교대) · 첫 발언자는 1판과 다른 사람(${firstPerson1?.name}, 사람 기준 공정) · 튜토리얼 없음`, r.firstSpeaker === 'B' && firstPerson1 !== firstPerson0 && firstPerson1 === ipad && r.briefing?.tutorial === false && (await countOf(desk, '.tutorial')) === 0, {
    firstSpeaker: r.firstSpeaker,
    firstPerson0: firstPerson0?.name,
    firstPerson1: firstPerson1?.name,
    tutorial: r.briefing?.tutorial,
  });
  await briefingChecks(cast, 1);
  const factTexts1 = A.view.round.secret.facts.map((f) => f.text);
  await shotAll('11-r2-briefing', { rotate: true });

  await pressReady(A);
  await pressReady(B);
  await waitStage(players, 'debate', { roundIndex: 1, timeout: 10_000 });
  const F = findBySeat(r.roles[r.firstSpeaker]);
  const S = F === A ? B : A;
  // 턴 1 (F): 강제 질문 1개 (최소 제출). 키보드는 카운트다운 중 초안, 터치는 카운트다운 오버레이(F3) 때문에 턴이 열린 뒤 선택
  if (F.input === 'keyboard') await pickQuestion(F, 1, 0);
  await waitTurnOpen(F, 0);
  if (F.input !== 'keyboard') await pickQuestion(F, 1, 0);
  await submitNow(F, { enterInPlace: true });
  await waitLines(F, 1);
  // 턴 2 (S): 선서 답
  await waitTurnOpen(S, 1);
  await submitNow(S);
  const lines = await waitLines(S, 2);
  check('R2-3', `2판 최소 제출: 턴 1 질문(${F.name}) · 턴 2 선서 답(${S.name}) (터치 배역의 한글 IME 시험 1줄 외 나머지는 시간 초과 자동 확정)`, lines[0].kind === 'question' && lines[1].kind === 'answer' && !lines[0].auto && !lines[1].auto, lines.map((l) => `${l.seq}${l.speaker}:${l.kind}:${l.text}`));
  await sleep(500);
  await shotAll('12-r2-debate', { rotate: true });
  // 터치 배역(iPad)의 첫 '자유 줄 가능' 턴에 한글 조합 시험 (밀린 답·강제 질문 턴은 건너뜀 → 시간 초과 자동)
  const T = [A, B].find((p) => p.input === 'touch');
  const myRole = T === A ? 'A' : 'B';
  let imeDone = false;
  for (let t = 2; t < 11 && !imeDone; t++) {
    if (debateOf(T).schedule[t] !== myRole) continue;
    await waitTurnOpen(T, t);
    const c = debateOf(T).composer;
    if (c.mustAnswerFirst || c.mustAskQuestion) continue;
    await imeFreeLine(T, { id: 'E4-6', prefix: '난 영수증 안 버', steps: ['\u{3139}', '렬', '렸'], commit: '렸', suffix: '어' });
    imeDone = true;
  }
  if (!imeDone) check('E4-6', '터치 배역의 자유 줄 턴을 찾지 못함', false, null, T.name);
  await waitStage(players, 'cut', { roundIndex: 1, timeout: 170_000 });
  const all = A.view.round.cut.lines;
  check('R2-4', `2판 공방 종료 ${all.length}줄 (자동 ${all.filter((l) => l.auto).length}줄, 턴 4 강제 질문 시간 초과 → 중립 질문 자동), 독점 창 없음`, all.length === 12 && noMonopoly(all).ok && all.filter((l) => l.auto).length === 12 - 3 && all[3].auto && all[3].kind === 'question', all.map((l) => `${l.seq}${l.speaker}${l.auto ? '*' : ''}:${l.kind}`).join(' '));

  const vs = A.view.round.cut.validStarts;
  const kb = F.input === 'keyboard' ? F : S;
  const tp = kb === F ? S : F;
  await chooseCut(kb, vs[0]);
  await openSealDialog(kb);
  await confirmDialog(kb);
  await chooseCut(tp, vs[vs.length - 1]);
  await openSealDialog(tp);
  await confirmDialog(tp);
  await waitStage(players, 'jury', { roundIndex: 1, timeout: 15_000 });
  check('R2-5', `2판 봉인: ${kb.name} ${vs[0]}번부터(키보드), ${tp.name} ${vs[vs.length - 1]}번부터(tap)`, true, { validStarts: vs });
  await shotAll('13-r2-jury', { rotate: true });
  const leak1 = jurorLeakCheck(J[0], 1, factTexts1);
  check('S3', `2판 배심원(이전 배역) 소켓 프레임(공개 전 ${leak1.inspected}개)에 사실표·연결키 없음`, leak1.problems.length === 0, leak1.problems, J[0].name);
  const ballot1 = { issueA: 'true', issueB: 'false', apology: 'both' };
  await vote(J[0], ballot1.issueA, ballot1.issueB, ballot1.apology);
  await waitStage(players, 'reveal', { roundIndex: 1, timeout: 15_000 });
  await revealChecks(cast, 1, ballot1);
  await shotAll('14-r2-reveal', { rotate: true });
  const fiEnd = await hostButton(desk, '최종 결과 보기');
  check('K5', '데스크톱: [최종 결과 보기]를 키보드로', fiEnd?.text?.includes('최종 결과'), fiEnd, desk.name);
  await waitStage(players, 'ended', { timeout: 10_000 });
}

async function endedChecks() {
  const v = desk.view;
  const totals = {};
  for (const h of v.history) {
    if (!h.ranked || !h.score) continue;
    totals[h.roles.A] = (totals[h.roles.A] ?? 0) + h.score.roles.A;
    totals[h.roles.B] = (totals[h.roles.B] ?? 0) + h.score.roles.B;
    for (const [s, n] of Object.entries(h.score.jurors)) totals[s] = (totals[s] ?? 0) + n;
  }
  const viewTotals = Object.fromEntries(v.players.map((p) => [p.seatId, p.total]));
  for (const p of players) {
    const rows = await p.page.$$eval('.standings li', (els) =>
      els.map((e) => ({
        rank: e.querySelector('.standing-rank')?.textContent.replace(/\s+/g, ' ').trim(),
        name: e.querySelector('.standing-name')?.childNodes[0]?.textContent.trim(),
        total: e.querySelector('.standing-total')?.textContent.trim(),
      })),
    );
    const sorted = rows.every((row, i) => i === 0 || parseFloat(rows[i - 1].total) >= parseFloat(row.total));
    const match = rows.every((row) => {
      const pl = v.players.find((x) => x.nickname === row.name);
      return pl && row.total === `${fmtScore(totals[pl.seatId] ?? 0)}점`;
    });
    const hist = await countOf(p, '.history .history-item');
    check('E1', `종료 화면 순위표 3명 (내림차순, 판 점수 합계와 일치), 판별 기록 ${hist}판`, rows.length === 3 && sorted && match && hist === 2 && v.history.every((h) => h.ranked), { rows, totals, viewTotals }, p.name);
  }
  await shotAll('15-ended', { rotate: true });
}

/* ───────────── 실행 ───────────── */

async function main() {
  const started = Date.now();
  let buildTail = null;
  let fatal = null;
  let env = null;
  try {
    if (args['no-build'] !== 'true') buildTail = buildClient(rec);
    server = await startServer({ port: PORT, rec });
    browser = await chromium.launch();
    env = environmentInfo(browser);
    log(`Chromium ${env.chromium} · Playwright ${env.playwright} · Node ${env.node}`);
    desk = await makePlayer(browser, SPECS.desktop);
    pixel = await makePlayer(browser, SPECS.pixel);
    ipad = await makePlayer(browser, SPECS.ipad);
    players = [desk, pixel, ipad];
    await lobbyPhase();
    const prev = await round1();
    await round2(prev);
    await endedChecks();
  } catch (e) {
    fatal = String(e?.stack ?? e);
    rec.check('FATAL', '시나리오 중단', false, fatal.split('\n').slice(0, 4).join(' | '));
    try {
      await shotAll('99-failure');
    } catch {
      /* 무시 */
    }
  } finally {
    // 콘솔·페이지 오류, 가로 스크롤 요약
    for (const p of players) {
      check('Q1', `콘솔 오류 ${p.console.filter((c) => c.type === 'error').length}개 · 페이지 오류 ${p.pageErrors.length}개`, p.console.filter((c) => c.type === 'error').length === 0 && p.pageErrors.length === 0, { console: p.console.slice(0, 10), pageErrors: p.pageErrors.slice(0, 10) }, p.name);
    }
    const overflowBad = shots.filter((s) => s.horizontalOverflow && !s.horizontalOverflow.ok);
    check('Q2', `가로 스크롤 없음 (스크린샷 ${shots.length}장 전부 scrollWidth ≤ innerWidth+1)`, shots.length > 0 && overflowBad.length === 0, overflowBad.map((s) => `${s.stage}-${s.device} ${s.horizontalOverflow.scrollWidth}>${s.horizontalOverflow.innerWidth}`));
    const mobileSmall = shots.filter((s) => s.device !== 'desktop' && s.smallTargets?.length);
    check('Q3', `모바일 터치 대상 ≥ 44px (모바일 스크린샷 ${shots.filter((s) => s.device !== 'desktop').length}장)`, mobileSmall.length === 0, mobileSmall.map((s) => ({ shot: `${s.stage}-${s.device}`, small: s.smallTargets.slice(0, 4) })));
    const overlapBad = shots.filter((s) => s.overlappingLines?.length);
    check('Q4', '원문 줄끼리 겹침 없음', overlapBad.length === 0, overlapBad.map((s) => ({ shot: `${s.stage}-${s.device}`, overlaps: s.overlappingLines.slice(0, 3) })));

    const failed = rec.checks.filter((c) => !c.ok);
    const report = {
      generatedAt: new Date().toISOString(),
      command: 'cd /home/user/3 && node tests/e2e/full-round.mjs',
      environment: env,
      build: buildTail,
      server: server ? { base: server.base, note: 'PORT=19120 HOST=127.0.0.1 DB_PATH=<임시 디렉터리> npx tsx apps/server/src/main.ts (자식 프로세스 그룹, 종료 시 정리)' } : null,
      devices: Object.values(SPECS).map((s) => ({
        name: s.name,
        label: s.label,
        emulation: s.emulation,
        input: s.input === 'keyboard' ? '키보드 전용 (Tab/Shift+Tab/Enter/Space/화살표, 마우스·터치 없음)' : '터치 (locator.tap, 글자는 keyboard.type)',
        viewport: s.contextOptions.viewport,
        isMobile: !!s.contextOptions.isMobile,
        hasTouch: !!s.contextOptions.hasTouch,
        userAgent: s.contextOptions.userAgent ?? null,
        rotatedShots: s.rotate ? { name: s.rotate.name, viewport: s.rotate.viewport, how: '같은 페이지 setViewportSize (회전 에뮬레이션)' } : null,
        deviceScaleFactor: 1,
      })),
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
      metrics: { note: '조작 요소의 문서 내 위치(top/bottom, px)와 첫 화면 높이(innerHeight). aboveFold=false면 스크롤해야 보임 — 관찰 기록, 합격 조건 아님', items: metrics },
      screenshots: shots,
      console: Object.fromEntries(players.map((p) => [p.name, { console: p.console, pageErrors: p.pageErrors, sockets: p.sockets }])),
      commands: Object.fromEntries(
        players.map((p) => [
          p.name,
          p.sent.map((s) => ({ t: ((s.at - rec.t0) / 1000).toFixed(1), type: s.type, expectedVersion: s.expectedVersion, status: p.receipts.find((r) => r.commandId === s.commandId)?.status ?? null })),
        ]),
      ),
      serverLogTail: server?.logLines.slice(-20) ?? [],
      timeline: rec.timeline,
    };
    await writeJson(path.join(OUT, 'report.json'), report);
    try {
      await browser?.close();
    } catch {
      /* 무시 */
    }
    await server?.stop();
    log(`검사 ${rec.checks.length}개 중 실패 ${failed.length}개 · 스크린샷 ${shots.length}장 · ${((Date.now() - started) / 1000).toFixed(0)}초 → artifacts/e2e/report.json`);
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
