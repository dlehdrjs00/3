/**
 * 4차 규칙·뷰 보강
 *  - R3-Q1-APPROVED-FORBIDDEN-NAME  금지 표현이 든 제목은 유물 표시 이름(FutureArtifactView.displayName)이 되지 않는다(고착 전·후).
 *                                   전시 제목(논문 제목·지층 paper.title·전시품·도록 제목)에는 그대로 보존된다.
 *                                   해석 불가(금지 아님) 원문이 자동 보존된 제목은 지금처럼 표시 이름이 될 수 있다.
 *  - 시제   사건·일기·지층·도록 문장은 과거형으로 맞춘다(3장 마지막 신호 '울렸다'·'던졌다' 등).
 *  - 결정 유지(DESIGN §15)  기능 잔량 공유 · 의문문 자동 채택 · 인물 태그는 표시 전용 · claimAll 은 연습 전용.
 */
import { describe, expect, it } from 'vitest';
import {
  ARTIFACTS,
  CHAPTERS,
  buildCatalog,
  cageAdapter,
  listActions,
  parseSentence,
  projectView,
  type FutureView,
  type GameState,
  type Meaning,
  type PastView,
} from '../src/index.ts';
import {
  BURN_DIARY,
  FINAL_SIGNAL_FALLBACK,
  FINAL_SIGNAL_TEXT,
  FUNCTION_DIARY,
  PERSON_LABELS,
  RELEASE_DIARY,
  TRACE_EVENT_TEXT,
} from '../src/content/chapters.ts';
import { hasFeature } from '../src/engine/util.ts';
import { Bot, meta } from './helpers/bot.ts';
import { MINE_SENTENCE, belfryToTrial, gardenToTrial, mineToTrial, playBelfry, playMine } from './helpers/routes.ts';

const KEYS_A = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];
const MEANING_A: Meaning = { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' };
const FORBIDDEN_RAW = '이 새장은 만능 열쇠였다';
const SPARSE_RAW = '광부들은 정오의 해를 한 조각 잘라 틈에 넣었다';
const PLATFORM = { tri: 'plat_tri', cir: 'plat_cir', sq: 'plat_sq' } as const;

/** 1장: 안쪽 그을음 → 갈림길 받침대 → 새장 전 부위 조사까지 */
function mineExcavated(seed: number): Bot {
  const bot = new Bot(seed);
  bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  bot.walkTo('crossroads');
  bot.act('past', 'placeOnStand');
  bot.investigateAll('cage');
  return bot;
}

const cageView = (bot: Bot) => bot.future().museum.find((m) => m.id === 'cage')!;
const paperOf = (bot: Bot, id: string) => bot.state.chapter.papers.find((p) => p.id === id)!;

/** 시험 중인 1장 어둠 담기 학설로 관문까지 */
function finishMineA(bot: Bot): void {
  bot.useFn('capture', 'crossroads');
  bot.walkTo(PLATFORM[bot.state.secrets.mark]);
  bot.act('past', 'pressGate', {});
  expect(bot.state.phase).toBe('gate');
}

// ─────────────────────────────────────────────────────────────
// R3-Q1-APPROVED-FORBIDDEN-NAME
// ─────────────────────────────────────────────────────────────

describe('R3-Q1-APPROVED-FORBIDDEN-NAME 금지 표현이 든 제목은 유물 표시 이름이 아니다', () => {
  it('금지 원문을 타일로 확정해 승인 → 자동 보존 제목은 전시 제목으로만 남고, 표시 이름은 고착 전·후 모두 기본 이름', () => {
    const bot = mineExcavated(11);
    const unknown = cageView(bot).name;
    expect(unknown).toBe(ARTIFACTS.cage.unknownName);

    const pid = bot.draft({ rawText: FORBIDDEN_RAW, keys: KEYS_A, meaning: MEANING_A });
    // 원문은 전시 제목으로 자동 보존된다(명세: 금지 표현은 전시 제목으로만 보존)
    expect(paperOf(bot, pid).title).toBe(FORBIDDEN_RAW);
    expect(paperOf(bot, pid).parse.forbidden.length).toBeGreaterThan(0);
    bot.review(pid);
    expect(paperOf(bot, pid).review!.verdict).toBe('approved');
    expect(paperOf(bot, pid).status).toBe('reviewed');
    // 고착 전: 승인 논문이지만 제목에 금지 표현 → 기본 이름
    expect(cageView(bot).displayName).toBe(unknown);
    expect(cageView(bot).displayName).not.toContain('만능');
    // 미래 논문 목록에는 제목이 그대로(전시 제목 보존)
    expect(bot.future().papers.find((p) => p.id === pid)!.title).toBe(FORBIDDEN_RAW);

    bot.submit(pid);
    expect(paperOf(bot, pid).status).toBe('approved');
    expect(cageView(bot).displayName).toBe(unknown);

    // 과거에게는 제목이 내려가지 않는다(정보 분리 유지)
    expect(JSON.stringify(bot.past())).not.toContain('만능');

    finishMineA(bot);
    // 고착 뒤: 지층 기록·전시품·도록 제목은 원문 그대로 보존
    expect(bot.state.layers[0]!.paper.title).toBe(FORBIDDEN_RAW);
    const fixedEx = bot.state.exhibits.find((x) => x.paperId === pid && x.status === 'fixed')!;
    expect(fixedEx.title).toBe(FORBIDDEN_RAW);
    expect(buildCatalog(bot.state).entries[0]!.title).toBe(FORBIDDEN_RAW);
    expect(bot.future().layers[0]!.paper.title).toBe(FORBIDDEN_RAW);
    // 표시 이름은 기본 이름(기능 고착 뒤 futureArtifactName = 실명)
    const after = cageView(bot);
    expect(after.name).toBe(ARTIFACTS.cage.name);
    expect(after.displayName).toBe(after.name);

    // 2장으로 이월된 새장도 같은 규칙
    bot.act('future', 'advance');
    expect(bot.state.chapter.id).toBe('belfry');
    const carried = cageView(bot);
    expect(carried.carriedFrom).toBe('mine');
    expect(carried.displayName).toBe(ARTIFACTS.cage.name);
    expect(carried.displayName).not.toContain('만능');
  });

  it('직접 쓴 제목에 금지 표현이 있으면(원문은 정당) 승인돼도 표시 이름으로 쓰지 않는다 — 제목은 보존', () => {
    const bot = mineExcavated(12);
    const unknown = ARTIFACTS.cage.unknownName;
    const pid = bot.draft({ rawText: MINE_SENTENCE.A, title: '만능 열쇠 새장', keys: KEYS_A });
    expect(paperOf(bot, pid).parse.forbidden).toEqual([]);
    bot.review(pid);
    expect(paperOf(bot, pid).review!.verdict).toBe('approved');
    expect(paperOf(bot, pid).title).toBe('만능 열쇠 새장');
    expect(cageView(bot).displayName).toBe(unknown);
    bot.submit(pid);
    finishMineA(bot);
    expect(bot.state.layers[0]!.paper.title).toBe('만능 열쇠 새장');
    expect(cageView(bot).displayName).toBe(ARTIFACTS.cage.name);
  });

  it('여러 금지 범주(무한·순간이동·사람·출구)의 제목 모두 표시 이름에서 빠진다', () => {
    for (const [i, title] of ['언제까지나 어둠을 담던 새장', '순간이동 새장', '사람을 담던 새장', '출구를 여는 새장'].entries()) {
      expect(parseSentence(title, { chapterId: 'mine', defaultArtifact: 'cage' }).forbidden.length, title).toBeGreaterThan(0);
      const bot = mineExcavated(30 + i);
      const pid = bot.draft({ rawText: MINE_SENTENCE.A, title, keys: KEYS_A });
      bot.review(pid);
      expect(paperOf(bot, pid).review!.verdict, title).toBe('approved');
      expect(cageView(bot).displayName, title).toBe(ARTIFACTS.cage.unknownName);
    }
  });

  it('가장 최근 승인 논문의 제목이 금지 표현이면 기본 이름 — 앞선 승인 논문 제목으로 돌아가지 않는다', () => {
    const bot = mineExcavated(13);
    const good = bot.draft({ rawText: MINE_SENTENCE.A, title: '어둠 새장', keys: KEYS_A });
    bot.review(good);
    expect(cageView(bot).displayName).toBe('어둠 새장');
    const bad = bot.draft({ rawText: FORBIDDEN_RAW, keys: KEYS_A, meaning: MEANING_A });
    bot.review(bad);
    expect(paperOf(bot, bad).status).toBe('reviewed');
    expect(cageView(bot).displayName).toBe(ARTIFACTS.cage.unknownName);
    // 가장 최근 승인 논문 하나가 표시 이름을 정한다 — 그 논문 제목을 정당한 제목으로 고쳐 다시 승인하면 그 제목
    bot.draft({ paperId: bad, rawText: MINE_SENTENCE.A, title: '밤을 담던 새장', keys: KEYS_A });
    bot.review(bad);
    expect(cageView(bot).displayName).toBe('밤을 담던 새장');
  });

  it('해석 불가(금지 아님) 원문이 자동 보존된 제목은 승인 뒤 표시 이름이 될 수 있다(팀장 결정 — 바꾸지 않음)', () => {
    const bot = mineExcavated(14);
    const pid = bot.draft({ rawText: SPARSE_RAW, keys: KEYS_A, meaning: MEANING_A });
    expect(paperOf(bot, pid).title).toBe(SPARSE_RAW);
    expect(paperOf(bot, pid).parse.forbidden).toEqual([]);
    bot.review(pid);
    expect(paperOf(bot, pid).review!.verdict).toBe('approved');
    expect(cageView(bot).displayName).toBe(SPARSE_RAW);
    bot.submit(pid);
    finishMineA(bot);
    expect(cageView(bot).displayName).toBe(SPARSE_RAW);
  });

  it('결정론: 같은 명령열 → 같은 표시 이름, 같은 미래 뷰 JSON(되풀이 투영도 같다)', () => {
    const run = () => {
      const bot = mineExcavated(15);
      const pid = bot.draft({ rawText: FORBIDDEN_RAW, keys: KEYS_A, meaning: MEANING_A });
      bot.review(pid);
      return bot;
    };
    const a = run();
    const b = run();
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    const va = JSON.stringify(projectView(a.state, 'future', meta('future')));
    expect(JSON.stringify(projectView(a.state, 'future', meta('future')))).toBe(va);
    expect(JSON.stringify(projectView(b.state, 'future', meta('future')))).toBe(va);
    // 투영은 상태를 바꾸지 않는다
    const before = JSON.stringify(a.state);
    projectView(a.state, 'future', meta('future'));
    expect(JSON.stringify(a.state)).toBe(before);
  });
});

// ─────────────────────────────────────────────────────────────
// 시제: 사건·일기·지층·도록 문장은 과거형
// ─────────────────────────────────────────────────────────────

/** 한 음절의 받침이 ㅆ(과거 '-었/았/였-')인가 */
function hasSsBatchim(ch: string): boolean {
  const c = ch.charCodeAt(0) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 === 20;
}

/**
 * 문장(‘ — ’로 이은 절 포함)의 절마다 끝 서술어가 과거형인지 — 아니면 그 절을 돌려준다.
 * 괄호 덧말('(종루에서 고착된 ◎ 공명)'·'(◬ 세모)')과 끝 마침표는 떼고 본다.
 */
function nonPastClauses(text: string): string[] {
  const bad: string[] = [];
  for (const seg of text.split(/\s—\s/)) {
    const s = seg.replace(/\([^)]*\)/g, '').trim().replace(/[.。]+$/, '').trim();
    if (s.length === 0) continue;
    const chars = Array.from(s);
    const last = chars[chars.length - 1];
    const prev = chars[chars.length - 2] ?? '';
    if (last !== '다' || !hasSsBatchim(prev)) bad.push(seg);
  }
  return bad;
}

function expectPast(texts: string[], where: string): void {
  const bad = texts.flatMap((t) => nonPastClauses(t).map((c) => `${t}  ⟵  「${c}」`));
  expect(bad, `${where}: 과거형이 아닌 절`).toEqual([]);
}

const CLOSING_FRAME = ' 학계에서는 이것을 새장으로 본다.';

/** 1장 B(불의 혼) — 엉뚱한 곳 방출(낭비) 한 번 + 시험 중 흔적 + 바른 방출 */
function mineBWithWaste(bot: Bot): void {
  mineToTrial(bot, 'B');
  bot.useFn('takeEmber');
  bot.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
  bot.walkTo('entrance');
  bot.useFn('releaseBird'); // 엉뚱한 곳 — 사건 '빛새를 놓아주었다' + 낭비
  bot.walkTo('furnace');
  bot.useFn('takeEmber');
  bot.walkTo('crossroads');
  bot.useFn('releaseBird');
  bot.walkTo(PLATFORM[bot.state.secrets.mark]);
  bot.act('past', 'pressGate', {});
}

/** 3장 E(물 옮기기) — 낭비 붓기 한 번 + 시험 중 흔적 + 부표 */
function gardenEWithWaste(bot: Bot): void {
  gardenToTrial(bot, 'E');
  bot.walkTo('well');
  bot.act('past', 'makeTrace', { actionId: 'scoopWater' });
  bot.useFn('scoop');
  bot.walkTo('channel');
  bot.useFn('pour'); // 낭비
  for (let i = 0; i < 2; i++) {
    bot.walkTo('well');
    bot.useFn('scoop');
    bot.walkTo('pond');
    bot.useFn('pour');
  }
  bot.walkTo('tower');
  const ok = listActions(bot.state, 'past').filter((a) => a.type === 'pressGate' && a.enabled);
  expect(ok).toHaveLength(1);
  bot.act('past', 'pressGate', ok[0]!.payload);
  expect(bot.state.phase).toBe('ended');
}

/** 3장 F(물 거르기) — 낭비 거르기 한 번 + 시험 중 흔적 */
function gardenFWithWaste(bot: Bot): void {
  gardenToTrial(bot, 'F');
  bot.useFn('filter', 'well'); // 낭비
  bot.useFn('filter', 'channel');
  bot.act('past', 'makeTrace', { actionId: 'pourSilt' });
  bot.walkTo('tower');
  const ok = listActions(bot.state, 'past').filter((a) => a.type === 'pressGate' && a.enabled);
  expect(ok).toHaveLength(1);
  bot.act('past', 'pressGate', ok[0]!.payload);
  expect(bot.state.phase).toBe('ended');
}

interface Collected {
  state: GameState;
  debtResolutions: string[];
}

/** A·C(시험 중 그늘 칸 방출)·F 와 B·D(벽돌 빚)·E — 낭비·시험 중 흔적·빚 사건이 지층에 남게 */
function playVariant(variant: 'ACF' | 'BDE'): Collected {
  const debtResolutions: string[] = [];
  if (variant === 'ACF') {
    const bot = new Bot(41);
    mineToTrial(bot, 'A');
    bot.act('past', 'makeTrace', { actionId: 'rubWickOuter' }); // 시험 중 흔적
    finishMineA(bot);
    bot.act('future', 'advance');
    // 2장 C: 다른 칸에서 한 번 울려 낭비 → 종실에서 울림 → 시험 중 흔적 → 그늘 칸(계단)에서 어둠 방출
    belfryToTrial(bot, 'C', { releaseInTrial: true });
    bot.walkTo('stair');
    bot.useFn('resonate'); // 낭비
    bot.walkTo('bellroom');
    bot.useFn('resonate');
    bot.act('past', 'makeTrace', { actionId: 'hangAndStrike' });
    bot.walkTo('stair');
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' });
    for (const d of bot.past().debts) if (d.resolutionText) debtResolutions.push(d.resolutionText);
    bot.walkTo('levers');
    bot.act('past', 'pressGate', { choice: bot.state.secrets.latch });
    bot.act('past', 'advance');
    gardenFWithWaste(bot);
    return { state: bot.state, debtResolutions };
  }
  const bot = new Bot(42);
  mineBWithWaste(bot);
  bot.act('future', 'advance');
  belfryToTrial(bot, 'D');
  for (const d of bot.past().debts) if (d.resolutionText) debtResolutions.push(d.resolutionText);
  for (const d of bot.future().debts) if (d.resolutionText) debtResolutions.push(d.resolutionText);
  bot.useFn('reflect', 'stair'); // 낭비
  bot.useFn('reflect', 'slit');
  bot.act('past', 'makeTrace', { actionId: 'polishInner' });
  bot.walkTo('levers');
  bot.act('past', 'pressGate', { choice: bot.state.secrets.latch });
  bot.act('past', 'advance');
  gardenEWithWaste(bot);
  return { state: bot.state, debtResolutions };
}

describe('시제: 사건·일기·지층·도록 문장은 과거형', () => {
  it('3장 마지막 신호 사건 앞부분(FINAL_SIGNAL_TEXT.action)은 과거형', () => {
    expect(FINAL_SIGNAL_TEXT.resonate.action).toBe('청동판을 신호대에 매달아 울렸다');
    expect(FINAL_SIGNAL_TEXT.reflect.action).toBe('청동판으로 노을빛을 던졌다');
    // 관문 행동 라벨(choice)은 버튼용 연결형 그대로
    expect(FINAL_SIGNAL_TEXT.resonate.choice).toBe('청동판을 울려');
    expect(FINAL_SIGNAL_TEXT.reflect.choice).toBe('청동판으로 빛을 던져');
  });

  it('문장 템플릿(일기·마지막 신호·흔적 사건)이 모두 과거형', () => {
    expectPast(Object.values(FUNCTION_DIARY), 'FUNCTION_DIARY');
    expectPast(Object.values(RELEASE_DIARY), 'RELEASE_DIARY');
    expectPast([BURN_DIARY], 'BURN_DIARY');
    expectPast([FINAL_SIGNAL_FALLBACK], 'FINAL_SIGNAL_FALLBACK');
    for (const fn of ['resonate', 'reflect'] as const) {
      expectPast([FINAL_SIGNAL_TEXT[fn].action, FINAL_SIGNAL_TEXT[fn].diary], `FINAL_SIGNAL_TEXT.${fn}`);
    }
    // 흔적 동작마다 사건 문장(과거형)이 있다 — 버튼 라벨('…문지르기')과 따로
    for (const ch of Object.values(CHAPTERS)) {
      for (const t of ch.traceActions) {
        expect(TRACE_EVENT_TEXT[t.id], `${ch.id} ${t.id}`).toBeTruthy();
        expectPast([TRACE_EVENT_TEXT[t.id]!], `TRACE_EVENT_TEXT.${t.id}`);
        expect(t.label.endsWith('기'), `버튼 라벨은 그대로: ${t.label}`).toBe(true);
      }
    }
  });

  for (const variant of ['ACF', 'BDE'] as const) {
    it(`${variant}: 지층 사건·과거/미래 지층 뷰·도록 사건·일기·맺음말·빚 해결 문장이 모두 과거형`, () => {
      const { state, debtResolutions } = playVariant(variant);
      expect(state.phase).toBe('ended');
      const kinds = new Set(state.layers.flatMap((l) => l.events.map((e) => e.kind)));
      // 낭비·시험 중 흔적·마지막 신호 사건이 실제로 지층에 남았다
      for (const k of ['wasted', 'traceMade', 'finalSignal']) expect(kinds.has(k), k).toBe(true);
      if (variant === 'ACF') expect(kinds.has('debtResolved')).toBe(true);

      expectPast(
        state.layers.flatMap((l) => l.events.map((e) => e.text)),
        '지층 기록 사건',
      );
      const pv = projectView(state, 'past', meta('past')) as PastView;
      const fv = projectView(state, 'future', meta('future')) as FutureView;
      expectPast(pv.layers.flatMap((l) => l.events), '과거 지층 뷰');
      expectPast(fv.layers.flatMap((l) => l.events.map((e) => e.text)), '미래 지층 뷰');
      expectPast(fv.layers.map((l) => l.diary), '미래 지층 뷰 일기');

      const cat = buildCatalog(state);
      expectPast(cat.entries.flatMap((e) => e.events), '도록 사건');
      expectPast(cat.entries.map((e) => e.diary), '도록 일기');
      // 맺음말: 마지막 신호 일기(과거형) + 게임 제목 문장(학계의 현재 견해 — 제목 그대로)
      expect(cat.closing.endsWith(CLOSING_FRAME)).toBe(true);
      expectPast([cat.closing.slice(0, -CLOSING_FRAME.length)], '도록 맺음말 일기');

      // 마지막 신호 사건
      const fin = state.layers[2]!.events.find((e) => e.kind === 'finalSignal')!;
      const fn = variant === 'ACF' ? 'resonate' : 'reflect';
      expect(fin.text.startsWith(`${FINAL_SIGNAL_TEXT[fn].action}(종루에서 고착된 `)).toBe(true);

      // 흔적 사건은 버튼 라벨이 아니라 과거형 사건 문장
      for (const l of state.layers) {
        for (const e of l.events.filter((x) => x.kind === 'traceMade')) {
          expect(e.text).not.toMatch(/기 — /);
        }
      }
      // 과거 쪽 빚 해결 문장(사건 기록)
      expect(debtResolutions.length).toBeGreaterThan(0);
      expectPast(debtResolutions.filter((t) => !t.includes('남았을지')), '빚 해결 문장');
    });
  }
});

// ─────────────────────────────────────────────────────────────
// 결정 유지 확인(DESIGN §15)
// ─────────────────────────────────────────────────────────────

describe('결정 유지: 잔량 공유 · 의문문 자동 채택 · 인물 표시 전용 · claimAll 연습 전용', () => {
  it('기능 잔량(grant.chargesLeft)은 두 좌석 공유 — 미래 뷰에도 같은 값, 사용 위치는 미래 뷰에 없다', () => {
    const bot = new Bot(43);
    playMine(bot, 'A');
    bot.act('future', 'advance');
    belfryToTrial(bot, 'C');
    bot.walkTo('stair');
    bot.useFn('resonate');
    const pv = bot.past();
    const fv = bot.future();
    expect(pv.grant!.chargesLeft).toBe(1);
    expect(fv.grant!.chargesLeft).toBe(pv.grant!.chargesLeft);
    expect(JSON.stringify(fv)).not.toContain('나선 계단');
    expect(JSON.stringify(fv)).not.toContain('"stair"');
  });

  it('의문문(…었을까?)도 후보 1개면 자동 채택', () => {
    const bot = mineExcavated(44);
    const pid = bot.draft({ rawText: '광부들은 이 새장에 어둠을 잡아두었을까?', keys: KEYS_A });
    expect(paperOf(bot, pid).meaningSource).toBe('auto');
    expect(paperOf(bot, pid).meaning).toEqual(MEANING_A);
  });

  it('인물 태그는 표시 전용 — 판정에 쓰이지 않고 미래 뷰에 없다', () => {
    const bot = new Bot(45);
    for (const ch of Object.values(CHAPTERS)) {
      for (const n of ch.nodes) {
        for (const tag of n.features.filter((t) => t.startsWith('person:'))) {
          expect(hasFeature(n, tag), `${ch.id} ${n.id} ${tag}`).toBe(false);
        }
      }
    }
    const fjson = JSON.stringify(bot.future());
    expect(fjson).not.toContain('person:');
    for (const labels of Object.values(PERSON_LABELS)) for (const l of Object.values(labels)) expect(fjson).not.toContain(l);
    expect(JSON.stringify(bot.past())).toContain('person:partner');
  });

  it('claimAll 은 1인 연습에서만', () => {
    const n = cageAdapter.normalizeOptions!;
    expect(() => n({ claimAll: true })).toThrow(/연습/);
    expect(n({ claimAll: true, practice: true })).toEqual({ claimAll: true, practice: true });
  });

  it('8경로 플레이 봇이 쓰는 승인 논문 제목(타일 경로 제목 포함)은 표시 이름으로 그대로 쓰인다(회귀 없음)', () => {
    const bot = new Bot(46);
    playMine(bot, 'A');
    bot.act('future', 'advance');
    belfryToTrial(bot, 'C');
    expect(bot.future().museum.find((m) => m.id === 'plate')!.displayName).toBe('울리는 판');
    const b2 = new Bot(47);
    playMine(b2, 'B');
    b2.act('future', 'advance');
    playBelfry(b2, 'D');
    expect(b2.future().museum.find((m) => m.id === 'plate')!.displayName).toBe('해를 자르는 판');
  });
});
