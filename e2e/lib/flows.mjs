/**
 * UI 조작 흐름 — 사람처럼 화면의 버튼·입력만 쓴다(엔진 직접 호출 없음).
 * 각 조작은 서버 영수증(committed)까지 확인한다. 1인 연습에서는 seat() 로 좌석 막대를 눌러 교대한다.
 */
import { pastAction, pastMove, pick, press, sleep, waitTextIn } from './helpers.mjs';

export const SENTENCE = {
  A: '광부들은 이 새장에 어둠을 잡아두었다',
  B: '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다',
};

/** 드러난 표식 글자 → 발판 칸 */
export const MARK_PLATFORM = { 세모: ['plat_tri', '세모 발판'], 동그라미: ['plat_cir', '동그라미 발판'], 네모: ['plat_sq', '네모 발판'] };

const MINE_NODES = {
  entrance: '갱도 입구',
  furnace: '화로 방',
  tunnel: '좁은 통로',
  crossroads: '어두운 갈림길',
};

// ─────────────────────────────────────────────────────────────
// 로비
// ─────────────────────────────────────────────────────────────

/** 숨은 radio 는 라벨을 누른다(대체: 역할 이름 글자) */
export async function chooseRole(page, role, how = 'click') {
  const radio = await pick(`lobby-role-${role}`, [
    { how: 'testid', loc: page.locator(`[data-testid="lobby-role-${role}"]`) },
    { how: 'role', loc: page.getByRole('radio', { name: role === 'past' ? /과거/ : /미래/ }) },
  ], { visible: false });
  const label = page.locator('label', { has: radio });
  if (how === 'tap') await label.tap();
  else await label.click();
  const checked = await radio.isChecked();
  if (!checked) throw new Error(`역할 ${role} 선택 안 됨`);
}

export async function lobbyButton(page, kind) {
  const map = {
    create: [{ how: 'testid', loc: page.locator('[data-testid="lobby-create"]') }, { how: 'role', loc: page.getByRole('button', { name: /방 만들기/ }) }],
    join: [{ how: 'testid', loc: page.locator('[data-testid="lobby-join"]') }, { how: 'role', loc: page.getByRole('button', { name: /들어가기/ }) }],
    practice: [{ how: 'testid', loc: page.locator('[data-testid="lobby-practice"]') }, { how: 'role', loc: page.getByRole('button', { name: /1인 연습/ }) }],
    resume: [{ how: 'testid', loc: page.locator('[data-testid="lobby-resume"]') }, { how: 'role', loc: page.getByRole('button', { name: /이어하기/ }) }],
    code: [{ how: 'testid', loc: page.locator('[data-testid="lobby-code"]') }, { how: 'role', loc: page.getByLabel(/방 코드/) }],
  };
  return pick(`lobby-${kind}`, map[kind]);
}

export async function pastScreen(page, timeout = 15000) {
  return pick('past-screen', [
    { how: 'testid', loc: page.locator('[data-testid="past-screen"]') },
    { how: 'css', loc: page.locator('main.theme-past') },
  ], { timeout });
}
export async function futureScreen(page, timeout = 15000) {
  return pick('future-screen', [
    { how: 'testid', loc: page.locator('[data-testid="future-screen"]') },
    { how: 'css', loc: page.locator('main.theme-future') },
  ], { timeout });
}

/** 상단의 방 코드 글자 */
export async function readRoomCode(page) {
  const el = await pick('room-code', [
    { how: 'testid', loc: page.locator('[data-testid="room-code"]') },
    { how: 'css', loc: page.locator('.room-code b') },
    { how: 'role', loc: page.getByLabel(/방 코드 [A-Z0-9]{5}/) },
  ]);
  const t = (await el.innerText()).trim();
  const m = /[A-Z0-9]{5}/.exec(t) ?? /[A-Z0-9]{5}/.exec((await el.getAttribute('aria-label')) ?? '');
  if (!m) throw new Error(`방 코드를 읽지 못함: ${t}`);
  return m[0];
}

export async function createRoom(page, role, how = 'click') {
  await chooseRole(page, role, how);
  const b = await lobbyButton(page, 'create');
  if (how === 'tap') await b.tap();
  else await b.click();
  if (role === 'past') await pastScreen(page);
  else await futureScreen(page);
  return readRoomCode(page);
}

export async function joinRoom(page, code, role, how = 'click') {
  await chooseRole(page, role, how);
  const input = await lobbyButton(page, 'code');
  await input.fill(code);
  const b = await lobbyButton(page, 'join');
  if (how === 'tap') await b.tap();
  else await b.click();
  if (role === 'past') await pastScreen(page);
  else await futureScreen(page);
}

/**
 * 로비에서 방 코드로 들어가기를 시도하고(실패를 기대) 보이는 오류 글자를 돌려준다.
 * 반환: { field: 입력 칸 오류(형식) | null, lobby: 서버 오류 안내 | null, sentJoin: join 을 보냈는가 }
 */
export async function lobbyJoinAttempt(page, mon, code, role = 'past') {
  await chooseRole(page, role);
  const input = await lobbyButton(page, 'code');
  await input.fill(code);
  const before = mon.sent.filter((f) => f.msg.t === 'join').length;
  const b = await lobbyButton(page, 'join');
  await b.click();
  const t0 = Date.now();
  let field = null;
  let lobby = null;
  while (Date.now() - t0 < 8000) {
    // 없는 요소에 innerText() 를 부르면 기본 30초를 기다리므로 한 번에 DOM 을 읽는다
    const got = await page.evaluate(() => ({
      field: document.querySelector('.lobby-field-error')?.innerText?.trim() || null,
      lobby: document.querySelector('[data-testid="lobby-error"]')?.innerText?.trim() || null,
    }));
    field = got.field;
    lobby = got.lobby;
    if (field || lobby) break;
    await sleep(100);
  }
  const sentJoin = mon.sent.filter((f) => f.msg.t === 'join').length > before;
  return { field, lobby, sentJoin };
}

export async function startPractice(page, how = 'click') {
  const b = await lobbyButton(page, 'practice');
  if (how === 'tap') await b.tap();
  else await b.click();
  await pastScreen(page);
}

/** 1인 연습: 상단 좌석 교대 막대 */
export async function seat(page, role, how = 'click') {
  const b = await pick(`seat-switch-${role}`, [
    { how: 'testid', loc: page.locator(`[data-testid="seat-switch-${role}"]`) },
    { how: 'role', loc: page.getByRole('group', { name: /연습 좌석 교대/ }).getByRole('button', { name: role === 'past' ? /과거/ : /미래/ }) },
  ]);
  if ((await b.getAttribute('aria-pressed')) !== 'true') {
    if (how === 'tap') await b.tap();
    else await b.click();
  }
  if (role === 'past') await pastScreen(page);
  else await futureScreen(page);
}

// ─────────────────────────────────────────────────────────────
// 과거
// ─────────────────────────────────────────────────────────────

export async function pastTrace(page, mon, actionId, labelRe, how) {
  const b = await pastAction(page, 'makeTrace', { actionId }, labelRe);
  return press(b, mon, 'makeTrace', how);
}

export async function pastWalk(page, mon, ids, how) {
  for (const id of ids) {
    const b = await pastMove(page, id, MINE_NODES[id] ?? id);
    await press(b, mon, 'move', how);
  }
}

export async function pastPlace(page, mon, how) {
  const b = await pastAction(page, 'placeOnStand', {}, /받침대에 물건 올려 두기/);
  return press(b, mon, 'placeOnStand', how);
}

export async function pastUse(page, mon, payload, nameRe, how) {
  const b = await pastAction(page, 'useFunction', payload, nameRe, { timeout: 15000 });
  return press(b, mon, 'useFunction', how);
}

/** 드러난 정보 패널의 값 글자(예: '세모') */
export async function pastRevealedValue(page) {
  const box = await pick('past-revealed', [
    { how: 'testid', loc: page.locator('[data-testid="past-revealed"]') },
    { how: 'role', loc: page.getByRole('heading', { name: '드러난 정보' }).locator('..') },
  ]);
  const t = await waitTextIn(box, /(세모|동그라미|네모)/, 8000);
  return /(세모|동그라미|네모)/.exec(t)[1];
}

export async function pastGoPlatform(page, mon, value, how) {
  const [id, name] = MARK_PLATFORM[value];
  const b = await pastMove(page, id, name);
  await press(b, mon, 'move', how);
  return id;
}

export async function pastGate(page, mon, nameRe = /발판을 밟아 관문 열기/, payload = {}, how) {
  const b = await pastAction(page, 'pressGate', payload, nameRe);
  return press(b, mon, 'pressGate', how);
}

export async function pastAdvance(page, mon, how) {
  const b = await pick('past-advance', [
    { how: 'testid', loc: page.locator('[data-testid="past-action-advance"]') },
    { how: 'role', loc: page.getByRole('button', { name: /다음 장으로/ }) },
  ]);
  return press(b, mon, 'advance', how);
}

// ─────────────────────────────────────────────────────────────
// 미래
// ─────────────────────────────────────────────────────────────

/** 면 이름 → 면 id (data-testid=future-face-<면 id>, 4차). 유물마다 면 이름이 같으면 id 도 같다(앞면=front …) */
export const FACE_ID = {
  앞면: 'front',
  '안쪽 들여다보기': 'inside',
  윗면: 'top',
  밑면: 'bottom',
  '출토 맥락': 'site',
  '안쪽 면': 'back',
  '동쪽 면': 'east',
  '북쪽 면': 'north',
  '서쪽 면': 'west',
};

/** 전시실 탭(유물) 고르기 */
export async function futureTab(page, nameRe) {
  const t = await pick(`future-tab ${nameRe}`, [{ how: 'role', loc: page.getByRole('tab', { name: nameRe }) }]);
  if ((await t.getAttribute('aria-selected')) !== 'true') await t.click();
}

/** 면 바로 가기 → 부위 돋보기 조사 */
export async function futureInvestigate(page, mon, faceName, partName, how = 'click') {
  const faceId = FACE_ID[faceName];
  const face = await pick(`face ${faceName}`, [
    ...(faceId ? [{ how: 'testid', loc: page.locator(`[data-testid="future-face-${faceId}"]`) }] : []),
    { how: 'role', loc: page.getByRole('group', { name: '면 바로 가기' }).getByRole('button', { name: faceName, exact: true }) },
    { how: 'css', loc: page.locator('.fx-face-pills button', { hasText: faceName }) },
  ]);
  if ((await face.getAttribute('aria-pressed')) !== 'true') {
    if (how === 'tap') await face.tap();
    else await face.click();
  }
  const part = await pick(`part ${partName}`, [
    { how: 'testid', loc: page.locator(`[data-testid="future-part-${partName}"]`) },
    { how: 'role', loc: page.getByRole('button', { name: new RegExp(`^${partName} 돋보기로 조사`) }) },
    { how: 'css', loc: page.locator('.fx-part-btn', { hasText: partName }) },
  ]);
  return press(part, mon, 'investigate', how);
}

export async function futureWrite(page, sentence, title) {
  const raw = await pick('fx-raw', [
    { how: 'testid', loc: page.locator('[data-testid="future-raw"]') },
    { how: 'role', loc: page.getByRole('textbox', { name: /과거형 문장/ }) },
    { how: 'css', loc: page.locator('#fx-raw') },
  ]);
  await raw.fill(sentence);
  if (title !== undefined) {
    const t = await pick('fx-title', [
      { how: 'testid', loc: page.locator('[data-testid="future-title"]') },
      { how: 'role', loc: page.getByRole('textbox', { name: /전시 제목/ }) },
      { how: 'css', loc: page.locator('#fx-title') },
    ]);
    await t.fill(title);
  }
}

/**
 * 뜻 확정을 '타일로 직접 조립'으로 바꾸고 네 칸(유물·작용·대상·발동 조건)의 타일을 하나씩 누른다(7차, F2 타일 선택).
 * tiles: { artifact, action, target, trigger } — 타일 글자(공개 규칙표 라벨, 예: 새장 · 나르다·데리고 다니다 · 불의 혼 · 불이 죽으면).
 * 반환: { pressed: 슬롯별 aria-pressed, preview: 미리보기 글자 }
 */
export const TILE_SLOTS = [
  ['artifact', '유물'],
  ['action', '작용'],
  ['target', '대상'],
  ['trigger', '발동 조건'],
];
export async function futurePickTiles(page, tiles, how = 'click') {
  const radio = await pick('meaning-tiles-radio', [
    { how: 'role', loc: page.getByRole('radio', { name: /타일로 직접 조립/ }) },
    { how: 'css', loc: page.locator('.fx-meaning input[type=radio]').last() },
  ], { visible: false });
  const label = page.locator('label', { has: radio });
  if (how === 'tap') await label.tap();
  else await label.click();
  if (!(await radio.isChecked())) throw new Error("'타일로 직접 조립' 이 선택되지 않았다");
  const pressed = {};
  for (const [slot, name] of TILE_SLOTS) {
    const want = tiles[slot];
    const b = await pick(`tile ${name}=${want}`, [
      { how: 'role', loc: page.getByRole('group', { name, exact: true }).getByRole('button', { name: want, exact: true }) },
      { how: 'css', loc: page.locator('.fx-tile-group', { has: page.locator('.fx-tile-k', { hasText: name }) }).locator('.fx-tile', { hasText: want }) },
    ]);
    if (how === 'tap') await b.tap();
    else await b.click();
    const t0 = Date.now();
    while (Date.now() - t0 < 3000 && (await b.getAttribute('aria-pressed')) !== 'true') await sleep(60);
    pressed[slot] = (await b.getAttribute('aria-pressed')) === 'true';
  }
  const preview = ((await page.locator('.fx-preview-text').first().innerText({ timeout: 3000 }).catch(() => '')) || '').trim();
  return { pressed, preview };
}

/** 실시간 해석 영역 글자 */
export async function futureParseText(page) {
  const box = await pick('fx-parse', [
    { how: 'role', loc: page.getByRole('region', { name: '실시간 해석' }) },
    { how: 'css', loc: page.locator('.fx-parse') },
  ]);
  return box.innerText();
}

/** 증거 보드의 인용 체크박스 — labelRes 가 있으면 그 글자를 담은 줄만 */
export async function futureCite(page, labelRes = null, how = 'click') {
  const board = await pick('evidence-board', [
    { how: 'role', loc: page.getByRole('region', { name: /증거 보드/ }) },
    { how: 'css', loc: page.locator('.fx-evidence') },
  ]);
  const boxes = board.getByRole('checkbox');
  const n = await boxes.count();
  let cited = 0;
  for (let i = 0; i < n; i++) {
    const cb = boxes.nth(i);
    if (await cb.isDisabled()) continue;
    if (labelRes) {
      const row = cb.locator('xpath=ancestor::label[1]');
      const txt = await row.innerText();
      if (!labelRes.some((re) => re.test(txt))) continue;
    }
    if (!(await cb.isChecked())) {
      if (how === 'tap') await cb.locator('xpath=ancestor::label[1]').tap();
      else await cb.check();
    }
    cited++;
  }
  return cited;
}

/** 작성 칸을 새 논문으로 비우고 인용을 모두 해제한다(있을 때만) */
export async function futureNewPaper(page) {
  const fresh = page.getByRole('button', { name: '새 논문으로 시작' });
  if (await fresh.count()) await fresh.first().click();
  const clear = page.getByRole('button', { name: /인용 모두 해제/ });
  if (await clear.count()) await clear.first().click().catch(() => {});
}

/** 저장하고 심사 받기 → draftPaper + reviewPaper 영수증 */
export async function futureSaveAndReview(page, mon, how = 'click') {
  const b = await pick('save+review', [
    { how: 'testid', loc: page.locator('[data-testid="future-save-review"]') },
    { how: 'role', loc: page.getByRole('button', { name: /저장하고 심사 받기/ }) },
  ]);
  const since = mon.received.length;
  await press(b, mon, 'draftPaper', how);
  // 같은 버튼이 이어서 reviewPaper 를 보낸다
  const t0 = Date.now();
  while (Date.now() - t0 < 10000) {
    const r = mon.received.slice(since).find((f) => f.msg.t === 'receipt' && f.msg.receipt?.type === 'reviewPaper');
    if (r) {
      if (r.msg.receipt.status !== 'committed') throw new Error(`reviewPaper ${r.msg.receipt.status}`);
      return r.msg.receipt;
    }
    await sleep(60);
  }
  throw new Error('reviewPaper 영수증이 오지 않았다');
}

/** 심사서 판정 글자('승인' / '기각 — …') — future-verdict(data-verdict) 안의 본문 글자 */
export async function futureVerdict(page) {
  const v = await pick('verdict', [
    { how: 'testid', loc: page.locator('[data-testid="future-verdict"]') },
    { how: 'css', loc: page.locator('.fx-verdict-main') },
    { how: 'role', loc: page.getByRole('region', { name: /심사서/ }) },
  ]);
  const main = v.locator('.fx-verdict-main');
  if (await main.count()) return (await main.first().innerText()).trim();
  // 기호(✓/✕, 낭독 제외)를 떼고 글자만
  return (await v.innerText()).trim().replace(/^[✓✕]\s*/, '');
}

export async function futureSubmit(page, mon, how = 'click') {
  const b = await pick('submit', [
    { how: 'testid', loc: page.locator('[data-testid="future-submit"]') },
    { how: 'role', loc: page.getByRole('button', { name: /제출 — 과거에게 기능 부여/ }) },
  ]);
  return press(b, mon, 'submitPaper', how);
}

export async function futureAdvance(page, mon, how = 'click') {
  const b = await pick('future-advance', [
    { how: 'testid', loc: page.locator('[data-testid="future-advance"]') },
    { how: 'role', loc: page.getByRole('button', { name: /다음 장으로/ }) },
  ]);
  return press(b, mon, 'advance', how);
}

// ─────────────────────────────────────────────────────────────
// 1장 묶음 흐름 (두 사람 / 연습 공용)
//  pp/pm: 과거 페이지·감시, fp/fm: 미래 페이지·감시, sw(role): 연습이면 좌석 교대
// ─────────────────────────────────────────────────────────────

export async function mineChapter(sc, { pp, pm, fp, fm, sw = async () => {}, route = 'A', how = 'click', shots = true, onReview, afterPlace, afterWrite, afterReveal, beforeGate }) {
  const pages = [['past', pp], ['future', fp]];
  await sc.step(`1장(${route}) 과거: 심지를 새장 안쪽에 문지르기`, async () => {
    await sw('past');
    await pastTrace(pp, pm, 'rubWickInner', /등잔 심지를 새장 안쪽에 문지르기/, how);
  }, { pages });
  const walk = route === 'A' ? ['tunnel', 'crossroads'] : ['furnace'];
  await sc.step(`1장(${route}) 과거: ${walk.join('→')} 이동 후 받침대에 올려 두기`, async () => {
    await pastWalk(pp, pm, walk, how);
    await pastPlace(pp, pm, how);
  }, { pages });
  if (shots) await sc.shot(pp, `ch1${route}-past-placed`);
  if (afterPlace) await afterPlace();

  await sc.step(`1장(${route}) 미래: 빗장·안쪽 바닥·출토 맥락 조사`, async () => {
    await sw('future');
    await futureInvestigate(fp, fm, '앞면', '빗장', how);
    await futureInvestigate(fp, fm, '안쪽 들여다보기', '안쪽 바닥', how);
    await futureInvestigate(fp, fm, '출토 맥락', '출토 맥락', how);
  }, { pages });

  let parseText = '';
  await sc.step(`1장(${route}) 미래: 기준 문장 입력 → 해석 후보`, async () => {
    await futureWrite(fp, SENTENCE[route], route === 'A' ? '어둠을 가두던 새장' : '불의 혼을 나르던 새장');
    parseText = await futureParseText(fp);
    const want = route === 'A' ? /어둠 담기/ : /불의 혼 나르기/;
    const box = fp.locator('.fx-meaning, fieldset:has(legend:text("뜻 확정"))').first();
    const meaningText = await box.innerText({ timeout: 3000 }).catch(() => '');
    if (!want.test(meaningText)) throw new Error(`후보에 ${want} 없음: ${meaningText.slice(0, 200)}`);
    return `해석: ${parseText.replace(/\s+/g, ' ').slice(0, 80)}`;
  }, { pages });
  if (afterWrite) await afterWrite();

  await sc.step(`1장(${route}) 미래: 증거 3개 인용 → 저장·심사 → 승인`, async () => {
    const n = await futureCite(fp, null, how);
    if (n < 3) throw new Error(`인용 ${n}개`);
    await futureSaveAndReview(fp, fm, how);
    const v = await futureVerdict(fp);
    if (!/^승인/.test(v)) throw new Error(`판정: ${v}`);
    return `판정 ${v}`;
  }, { pages });
  if (onReview) await onReview();
  if (shots) await sc.shot(fp, `ch1${route}-future-approved`);

  await sc.step(`1장(${route}) 미래: 제출 — 과거에게 기능 부여`, async () => {
    await futureSubmit(fp, fm, how);
  }, { pages });

  let mark = null;
  await sc.step(`1장(${route}) 과거: 기능 사용 → 표식 읽기`, async () => {
    await sw('past');
    if (route === 'A') {
      await pastUse(pp, pm, { op: 'capture', target: 'crossroads' }, /어둠 담기 → 지금 칸/, how);
    } else {
      await pastUse(pp, pm, { op: 'takeEmber' }, /불씨/, how);
      await pastWalk(pp, pm, ['entrance', 'tunnel', 'crossroads'], how);
      await pastUse(pp, pm, { op: 'releaseBird' }, /빛새/, how);
    }
    mark = await pastRevealedValue(pp);
    return `드러난 표식: ${mark}`;
  }, { pages });
  if (shots) await sc.shot(pp, `ch1${route}-past-revealed`);
  if (afterReveal) await afterReveal();

  await sc.step(`1장(${route}) 과거: 같은 무늬 발판으로 이동 → 관문 통과`, async () => {
    await pastGoPlatform(pp, pm, mark, how);
    if (beforeGate) await beforeGate();
    await pastGate(pp, pm, undefined, undefined, how);
    // 본편은 관문 배너, 연습(1장에서 끝)은 바로 도록 화면
    await pick('past-gate|catalog', [
      { how: 'testid', loc: pp.locator('[data-testid="past-gate"], [data-testid="catalog"]') },
      { how: 'role', loc: pp.getByRole('heading', { name: /관문이 열렸다|모든 지층이 고착/ }) },
      { how: 'css', loc: pp.locator('main.catalog') },
    ]);
  }, { pages });
  return { mark };
}
