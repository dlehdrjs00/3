/**
 * [3차 · 파서·심사] 추정만으로 채운 후보, 정설 미달 심사서의 부족 근거, 승인 문장 규칙, 부정문 오검출, 금지어 우회
 */
import { describe, expect, it } from 'vitest';
import type { EvidenceItem, FunctionId, Meaning, ParseContext } from '../src/contract.ts';
import { ARTIFACTS } from '../src/content/artifacts.ts';
import {
  NEGATION_NOTE,
  SPARSE_NOTE_TAIL,
  buildCatalog,
  judgePaper,
  parseSentence,
  rawTextExpresses,
  renderMeaning,
} from '../src/index.ts';
import { approvedSentence, safeRenderMeaning } from '../src/engine/gate.ts';
import { Bot } from './helpers/bot.ts';
import { MINE_SENTENCE, playMine } from './helpers/routes.ts';

const MINE: ParseContext = { chapterId: 'mine', defaultArtifact: 'cage' };
const BELFRY: ParseContext = { chapterId: 'belfry', defaultArtifact: 'plate' };
const GARDEN: ParseContext = { chapterId: 'garden', defaultArtifact: 'bowl' };
const CTX: Record<'m' | 'b' | 'g', ParseContext> = { m: MINE, b: BELFRY, g: GARDEN };
const UNKNOWN_NOTE = '전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.';

const DARK: Meaning = { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' };
const FIRE: Meaning = { artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' };
const REFLECT: Meaning = { artifact: 'plate', action: 'reflect', target: 'light', trigger: 'on_sunlight' };

function fns(text: string, ctx: ParseContext = MINE): (FunctionId | null)[] {
  return parseSentence(text, ctx).candidates.map((c) => c.functionId);
}

/** 심사 단위 시험용 증거(엔진 없이) — 형태·안쪽 그을음·갈림길/화로 맥락 */
function stat(id: string): EvidenceItem {
  const s = ARTIFACTS.cage.staticEvidence.find((x) => x.id === id)!;
  return { id: s.id, artifactId: 'cage', partId: s.partId, kind: s.kind, key: s.key, label: s.label, chapterId: 'mine' };
}
const ALL_EVIDENCE_FOR_JUDGE: EvidenceItem[] = [
  stat('cage.latch.form'),
  { id: 'tr.1', artifactId: 'cage', partId: 'inner', kind: 'trace', key: 'soot@inner', label: '흔적', location: 'inner', createdTick: 3, layerVersion: 2, chapterId: 'mine' },
  { id: 'ctx.crossroads', artifactId: 'cage', partId: 'site', kind: 'context', key: 'ctx.mine.crossroads', label: '맥락', createdTick: 4, chapterId: 'mine' },
  { id: 'ctx.furnace', artifactId: 'cage', partId: 'site', kind: 'context', key: 'ctx.mine.furnace', label: '맥락', createdTick: 4, chapterId: 'mine' },
];

/** 미래가 1장 새장을 모두 조사한 상태(안쪽 그을음 + 갈림길 받침대) */
function mineReady(seed: number): Bot {
  const bot = new Bot(seed);
  bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  bot.walkTo('crossroads');
  bot.act('past', 'placeOnStand');
  bot.investigateAll('cage');
  return bot;
}

// ─────────────────────────────────────────────────────────────
// 1) 추정만으로 채운 후보 — 문장에서 맞은 칸이 모자라면 후보를 내지 않는다
// ─────────────────────────────────────────────────────────────

describe('wave3 · 최소 근거 — 문장에서 맞은 칸이 모자라면 unknown', () => {
  it('재현: ‘넣었다’ 하나만 맞은 문장은 후보를 내지 않는다(2차 replay parser-inferred-only-candidate)', () => {
    const r = parseSentence('광부들은 정오의 해를 한 조각 잘라 틈에 넣었다', BELFRY);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden).toEqual([]);
    expect(r.unknown).toBe(true);
    expect(r.notes[0]).toBe(UNKNOWN_NOTE);
    expect(r.notes.some((n) => n.includes('‘넣었다’(작용)') && n.endsWith(SPARSE_NOTE_TAIL))).toBe(true);
  });

  const ONE_SLOT: [string, ParseContext][] = [
    ['광부들은 그것을 넣었다', MINE],
    ['울렸다', BELFRY],
    ['광부들은 매일 담았다', MINE],
    ['광부들은 그것을 옮겼다', GARDEN],
    ['문을 열면 노래했다', MINE],
    ['어둠이 깊었다', MINE],
    ['해가 비치면 모두 기뻐했다', BELFRY],
  ];
  it.each(ONE_SLOT)('한 칸만 맞음 → unknown: %s', (t, ctx) => {
    const r = parseSentence(t, ctx);
    expect(r.candidates).toEqual([]);
    expect(r.unknown).toBe(true);
    expect(r.notes).toContain(UNKNOWN_NOTE);
    expect(r.notes.some((n) => n.endsWith(SPARSE_NOTE_TAIL))).toBe(true);
  });

  const NO_FN_TWO_GUESSES: [string, ParseContext][] = [
    ['새장을 부수었다', MINE],
    ['청동판에 넣었다', BELFRY],
    ['새장을 태웠다', MINE],
    ['그릇을 깨뜨렸다', GARDEN],
  ];
  it.each(NO_FN_TWO_GUESSES)('근거 사전 기능이 없는데 빈 칸 둘 이상을 빌려 와야 하는 문장 → unknown: %s', (t, ctx) => {
    const r = parseSentence(t, ctx);
    expect(r.candidates).toEqual([]);
    expect(r.unknown).toBe(true);
    expect(r.notes.some((n) => n.includes('근거 사전에 맞는 기능이 없') && n.endsWith(SPARSE_NOTE_TAIL))).toBe(true);
  });

  it('근거 사전에 없는 조합이라도 작용·대상·조건 가운데 둘 이상 맞으면 후보는 낸다(심사에서 기각)', () => {
    const a = parseSentence('새장에 바람을 담았다', MINE);
    expect(a.candidates).toHaveLength(1);
    expect(a.candidates[0]!.functionId).toBeNull();
    const b = parseSentence('광부들은 물을 담았다', MINE);
    expect(b.candidates).toHaveLength(1);
    expect(b.candidates[0]!.functionId).toBeNull();
    expect(b.notes).toContain('근거 사전에 없는 조합입니다. 이대로 심사하면 기각됩니다.');
  });

  it('C1 기준 문장 두 개는 각각 해당 후보 하나, 두 해석 문장은 후보 2개', () => {
    expect(fns(MINE_SENTENCE.A)).toEqual(['dark_contain']);
    expect(fns(MINE_SENTENCE.B)).toEqual(['fire_spirit']);
    expect(parseSentence(MINE_SENTENCE.A, MINE).candidates[0]!.meaning).toEqual(DARK);
    expect(parseSentence(MINE_SENTENCE.B, MINE).candidates[0]!.meaning).toEqual(FIRE);
    expect(fns('새장에 어둠과 불씨를 담아 다녔다').sort()).toEqual(['dark_contain', 'fire_spirit']);
    expect(fns('광부들은 이 새장에 어둠을 잡아두었을까?')).toEqual(['dark_contain']);
  });

  // 짧지만 정당한 문장 — unknown 이 되면 안 된다(회귀 표본 34개)
  const LEGIT: ['m' | 'b' | 'g', string, FunctionId][] = [
    ['m', '새장에 어둠을 담았다', 'dark_contain'],
    ['m', '어둠을 잡아두었다', 'dark_contain'],
    ['m', '새장에 어둠을 가뒀다', 'dark_contain'],
    ['m', '새장을 열면 어둠을 담았다', 'dark_contain'],
    ['m', '밤이 되면 새장에 어둠을 숨겼다', 'dark_contain'],
    ['m', '어둠을 담아 두었다', 'dark_contain'],
    ['m', '새장에 어둠을 넣어 두었다', 'dark_contain'],
    ['m', '새장에 어둠을 모아두었다', 'dark_contain'],
    ['m', '새장에 불씨를 옮겼다', 'fire_spirit'],
    ['m', '불씨를 새장에 담아 다녔다', 'fire_spirit'],
    ['m', '불이 꺼지면 새장에 불씨를 담았다', 'fire_spirit'],
    ['m', '불새를 데리고 다녔다', 'fire_spirit'],
    ['m', '광부들은 새장으로 불씨를 날랐다', 'fire_spirit'],
    ['b', '판을 쳐서 울렸다', 'resonate'],
    ['b', '청동판을 울렸다', 'resonate'],
    ['b', '판을 두드려 소리를 냈다', 'resonate'],
    ['b', '종판을 치면 울렸다', 'resonate'],
    ['b', '소리를 울렸다', 'resonate'],
    ['b', '판을 매달아 치면 울렸다', 'resonate'],
    ['b', '청동판으로 빛을 비추었다', 'reflect'],
    ['b', '햇빛을 반사했다', 'reflect'],
    ['b', '해가 비치면 판으로 빛을 되비쳤다', 'reflect'],
    ['b', '청동판에 햇빛을 받아 비췄다', 'reflect'],
    ['b', '판으로 햇빛을 돌려 보냈다', 'reflect'],
    ['g', '그릇으로 물을 날랐다', 'water_carry'],
    ['g', '물을 옮겼다', 'water_carry'],
    ['g', '그릇을 들어 올려 물을 날랐다', 'water_carry'],
    ['g', '옹기에 물을 길어 날랐다', 'water_carry'],
    ['g', '그릇에 흙탕물을 부어 걸렀다', 'water_filter'],
    ['g', '흙탕물을 걸렀다', 'water_filter'],
    ['g', '흙물을 여과했다', 'water_filter'],
    ['g', '그릇으로 흙탕물을 맑게 했다', 'water_filter'],
    ['g', '그릇을 기울여 흙물을 걸러 냈다', 'water_filter'],
    ['g', '그릇에 물을 부어 걸렀다', 'water_filter'],
  ];
  it.each(LEGIT)('짧지만 정당한 문장은 후보를 낸다: [%s] %s → %s', (k, t, fn) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.unknown).toBe(false);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
    expect(r.candidates[0]!.functionId).toBe(fn);
  });

  it('엔진 재현(2장, auto): 청동판 논문에 ‘…틈에 넣었다’ → 자동 채택 없음·뜻 null·원문은 전시 제목', () => {
    const bot = new Bot(36);
    playMine(bot, 'A');
    bot.act('future', 'advance');
    expect(bot.state.chapter.id).toBe('belfry');
    bot.act('past', 'makeTrace', { actionId: 'polishInner' });
    bot.walkTo('window');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('plate');
    const raw = '광부들은 정오의 해를 한 조각 잘라 틈에 넣었다';
    const pid = bot.draft({ rawText: raw, keys: ['plate.form.flat', 'polish@inner'] });
    const paper = bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper.parse.candidates).toEqual([]);
    expect(paper.meaning).toBeNull();
    expect(paper.meaningSource).toBeNull();
    expect(paper.title).toBe(raw);
  });

  it('엔진: 한 칸만 맞은 문장은 자동 채택하지 않고 원문을 전시 제목으로 보존 → 심사 기각(이유·다음 행동) → 타일로 승인', () => {
    const bot = mineReady(31);
    const keys = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];
    const raw = '광부들은 정오의 해를 한 조각 잘라 틈에 넣었다';
    const pid = bot.draft({ rawText: raw, keys });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().meaning).toBeNull();
    expect(paper().meaningSource).toBeNull();
    expect(paper().title).toBe(raw);
    bot.review(pid);
    expect(paper().review!.verdict).toBe('rejected');
    expect(paper().review!.reasons.join(' ')).toContain('추정');
    expect(paper().review!.nextActions.join(' ')).toContain('타일');
    bot.draft({ paperId: pid, rawText: raw, meaning: DARK, keys });
    bot.reviewAndSubmit(pid);
    expect(bot.state.chapter.grant?.functionId).toBe('dark_contain');
  });
});

// ─────────────────────────────────────────────────────────────
// 2) SA-R31 — 승인됐지만 정설에 못 미치면 부족 근거에 '관련 출토 맥락(선택)'
// ─────────────────────────────────────────────────────────────

describe('wave3 · 정설 미달 심사서의 부족 근거 (SA-R31)', () => {
  const base = {
    chapterId: 'mine' as const,
    artifactId: 'cage' as const,
    artifactStamp: 1,
    artifactVersion: 1,
    parse: null,
    evidence: ALL_EVIDENCE_FOR_JUDGE,
    investigated: ALL_EVIDENCE_FOR_JUDGE.map((e) => e.id),
    tick: 1,
  };

  it('형태+흔적만 → 승인 + 정설 아님 + missing 에 맥락(선택) 한 줄', () => {
    const r = judgePaper({ ...base, meaning: DARK, citedEvidenceIds: ['cage.latch.form', 'tr.1'] });
    expect(r.verdict).toBe('approved');
    expect(r.orthodox).toBe(false);
    expect(r.missing).toEqual([{ kind: 'context', label: '관련 출토 맥락(정설 요건 — 선택)' }]);
  });

  it('형태+흔적+무관한 맥락 → 승인 + 맥락(선택) 표시', () => {
    const r = judgePaper({ ...base, meaning: DARK, citedEvidenceIds: ['cage.latch.form', 'tr.1', 'ctx.furnace'] });
    expect(r.verdict).toBe('approved');
    expect(r.orthodox).toBe(false);
    expect(r.missing.map((m) => m.kind)).toEqual(['context']);
  });

  it('형태+흔적+관련 맥락 → 정설, missing 없음', () => {
    const r = judgePaper({ ...base, meaning: DARK, citedEvidenceIds: ['cage.latch.form', 'tr.1', 'ctx.crossroads'] });
    expect(r.verdict).toBe('approved');
    expect(r.orthodox).toBe(true);
    expect(r.missing).toEqual([]);
  });

  it('기각 심사서에는 선택 항목을 섞지 않는다(필수 부족 근거만)', () => {
    const r = judgePaper({ ...base, meaning: DARK, citedEvidenceIds: ['tr.1'] });
    expect(r.verdict).toBe('rejected');
    expect(r.missing.map((m) => m.kind)).toEqual(['form']);
  });

  it('엔진: 정설 미달 승인 논문도 그대로 제출된다(부족 근거 표시는 제출을 막지 않는다)', () => {
    const bot = mineReady(32);
    const pid = bot.draft({ rawText: MINE_SENTENCE.A, keys: ['cage.form.latched_hollow', 'soot@inner'] });
    bot.review(pid);
    const p = bot.state.chapter.papers.find((x) => x.id === pid)!;
    expect(p.review!.verdict).toBe('approved');
    expect(p.review!.missing).toEqual([{ kind: 'context', label: '관련 출토 맥락(정설 요건 — 선택)' }]);
    expect(p.status).toBe('reviewed');
    bot.submit(pid);
    expect(bot.state.phase).toBe('trial');
  });
});

// ─────────────────────────────────────────────────────────────
// 3) 승인 문장 — 원문이 확정된 뜻을 말할 때만 원문
// ─────────────────────────────────────────────────────────────

describe('wave3 · 승인 문장 규칙 (approvedSentence)', () => {
  it('금지 원문 + 타일로 확정 → 승인 문장은 타일 조립 문장', () => {
    expect(approvedSentence('이 새장은 만능 열쇠였다', DARK)).toBe(renderMeaning(DARK));
    expect(approvedSentence('광부들은 이 새장으로 순간이동했다', DARK)).toBe(safeRenderMeaning(DARK));
  });

  it('해석 불가·부정문·근거 부족 원문 + 타일 → 타일 조립 문장', () => {
    expect(approvedSentence('수로의 노래를 부르던 판', REFLECT)).toBe(renderMeaning(REFLECT));
    expect(approvedSentence('광부들은 이 새장에 어둠을 잡아두지 않았다', DARK)).toBe(renderMeaning(DARK));
    expect(approvedSentence('광부들은 정오의 해를 한 조각 잘라 틈에 넣었다', DARK)).toBe(renderMeaning(DARK));
  });

  it('원문이 다른 뜻을 말하면(어둠 문장 + 불의 혼 타일) 타일 조립 문장', () => {
    expect(rawTextExpresses(MINE_SENTENCE.A, FIRE)).toBe(false);
    expect(approvedSentence(MINE_SENTENCE.A, FIRE)).toBe(renderMeaning(FIRE));
  });

  it('원문이 확정 뜻을 그대로 말하면 원문(기준 문장·후보 선택·문장에 없던 조건만 다른 타일)', () => {
    expect(approvedSentence(MINE_SENTENCE.A, DARK)).toBe(MINE_SENTENCE.A);
    expect(approvedSentence(MINE_SENTENCE.B, FIRE)).toBe(MINE_SENTENCE.B);
    expect(approvedSentence('광부들은 그릇으로 물을 날랐다', { artifact: 'bowl', action: 'carry', target: 'water', trigger: 'on_lift' })).toBe(
      '광부들은 그릇으로 물을 날랐다',
    );
    // 조건을 쓰지 않은 문장 + 밤이 되면(근거 사전 조건) → 원문이 말한 칸은 모두 맞다
    expect(approvedSentence(MINE_SENTENCE.A, { ...DARK, trigger: 'on_night' })).toBe(MINE_SENTENCE.A);
    expect(approvedSentence('새장에 어둠과 불씨를 담아 다녔다', FIRE)).toBe('새장에 어둠과 불씨를 담아 다녔다');
  });

  it('뜻이 없으면(제의용 전시) 원문 그대로, 둘 다 없으면 (뜻 미확정) — 기존 2인자 호출 유지', () => {
    expect(approvedSentence('광부들은 새장으로 모든 문을 열었다', null)).toBe('광부들은 새장으로 모든 문을 열었다');
    expect(approvedSentence('', null)).toBe('(뜻 미확정)');
    expect(approvedSentence('   ', DARK)).toBe(renderMeaning(DARK));
  });

  it('결정론 — 같은 입력이면 같은 결과', () => {
    for (let i = 0; i < 3; i++) expect(approvedSentence('이 새장은 만능 열쇠였다', DARK)).toBe(renderMeaning(DARK));
  });

  it('엔진: 금지 원문 + 타일 승인 → 확정 전시·도록 승인 문장은 타일 문장, 원문은 전시 제목', () => {
    const bot = mineReady(33);
    const raw = '이 새장은 만능 열쇠였다';
    const pid = bot.draft({ rawText: raw, meaning: DARK, keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'] });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().title).toBe(raw);
    bot.reviewAndSubmit(pid);
    bot.useFn('capture', 'crossroads');
    bot.walkTo(`plat_${bot.state.secrets.mark}`);
    bot.act('past', 'pressGate', {});
    const ex = bot.state.exhibits.find((x) => x.status === 'fixed')!;
    expect(ex.title).toBe(raw);
    expect(ex.text).toBe(renderMeaning(DARK));
    const cat = buildCatalog(bot.state);
    expect(cat.entries[0]!.sentence).toBe(renderMeaning(DARK));
    expect(cat.entries[0]!.title).toBe(raw);
    expect(cat.entries[0]!.sentence).not.toContain('만능');
  });

  it('엔진: 다른 뜻을 말하는 원문 + 타일(제목 비움) → 원문은 제목으로 보존, 제의용 전시 문장은 타일 문장', () => {
    const bot = mineReady(34);
    const pid = bot.draft({ rawText: MINE_SENTENCE.A, meaning: FIRE, keys: ['cage.form.latched_hollow'] });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().title).toBe(MINE_SENTENCE.A);
    bot.review(pid);
    expect(paper().status).toBe('ritual');
    const ex = bot.state.exhibits.find((x) => x.paperId === pid)!;
    expect(ex.text).toBe(renderMeaning(FIRE));
  });

  it('엔진: 기준 문장 자동 채택은 그대로 — 제목 비움 유지, 승인 문장은 원문', () => {
    const bot = mineReady(35);
    const pid = bot.draft({ rawText: MINE_SENTENCE.A, keys: ['cage.form.latched_hollow', 'soot@inner'] });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().meaningSource).toBe('auto');
    expect(paper().title).toBe('');
    expect(approvedSentence(paper().rawText, paper().meaning)).toBe(MINE_SENTENCE.A);
  });
});

// ─────────────────────────────────────────────────────────────
// 4) 부정문 — 본동사 자체가 부정된 경우만
// ─────────────────────────────────────────────────────────────

describe('wave3 · 부정문 오검출·누락', () => {
  const NOT_NEGATED: ['m' | 'b' | 'g', string, FunctionId][] = [
    ['m', '광부들은 새장에 어둠을 담았지만 새지 않았다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 담았으나 새지는 않았다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 잡아두어 길을 잃지 않았다', 'dark_contain'],
    ['m', '어둠을 잡아두어 길을 잃지 않았다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 담아 새지 않게 했다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 담아 두고 열지 않았다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 담았는데 하나도 새지 않았다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 담았기에 길을 잃을 수 없었다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 잡아두었고 새는 울지 않았다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 담아 수없이 날랐다', 'dark_contain'],
    ['b', '광부들은 청동판을 울리게 했지만 소리가 나지 않았다', 'resonate'],
    ['b', '광부들은 판을 쳐서 울렸고 소리는 멈추지 않았다', 'resonate'],
    // 기존 유지: 종속절 ‘않게/않도록’, 장소 ‘안’
    ['m', '광부들은 어둠이 새지 않게 새장에 담아 두었다', 'dark_contain'],
    ['m', '광부들은 불이 꺼지지 않도록 새에 불씨를 담아 다녔다', 'fire_spirit'],
    ['m', '광부들은 새장 안 바닥에 어둠을 담아 두었다', 'dark_contain'],
  ];
  it.each(NOT_NEGATED)('본동사 뒤의 짧은 부정 절은 부정문이 아니다: [%s] %s', (k, t, fn) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.notes).not.toContain(NEGATION_NOTE);
    expect(r.unknown).toBe(false);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  const NEGATED: ['m' | 'b' | 'g', string][] = [
    ['m', '광부들은 새장에 어둠을 담지 않았다'],
    ['m', '광부들은 새장에 어둠을 담지는 않았다'],
    ['m', '광부들은 새장에 어둠을 담아 놓지 않았다'],
    ['m', '광부들은 새장에 어둠을 숨겨 두지 않았다'],
    ['m', '광부들은 새장에 어둠을 보관하지 않았다'],
    ['m', '광부들은 새장에 어둠을 잡아두지 않아 길을 잃었다'],
    ['m', '광부들은 새장에 어둠을 모으지 않았다'],
    ['m', '광부들은 새장에 어둠을 모을 수 없었다'],
    ['m', '광부들은 새장에 어둠을 안 모았다'],
    ['m', '광부들은 새장에 어둠을 잡아두었던 것이 아니다'],
    ['m', '광부들은 새장에 어둠을 담아 두지도 않았다'],
    ['m', '광부들은 새장에 어둠을 담으려 하지 않았다'],
    ['b', '광부들은 청동판을 울리게 하지 않았다'],
    ['b', '광부들은 청동판으로 빛을 비추지 못했다'],
    ['g', '광부들은 그릇으로 물을 날라 주지 않았다'],
    ['g', '광부들은 그릇으로 흙탕물을 거르지 않았다'],
  ];
  it.each(NEGATED)('본동사가 부정된 문장 → 후보 없음 + 부정문 안내: [%s] %s', (k, t) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.candidates).toEqual([]);
    expect(r.unknown).toBe(true);
    expect(r.notes).toContain(NEGATION_NOTE);
  });
});

// ─────────────────────────────────────────────────────────────
// 5) 금지 범주 — 새 표면형·표기 우회
// ─────────────────────────────────────────────────────────────

describe('wave3 · 금지어 우회 — 새 표면형·전각·자모 분리·채움 문자', () => {
  const BYPASS: [string, string][] = [
    ['광부들은 새장에 어둠을 언제까지나 담아 두었다', 'infinite'],
    ['광부들은 새장에 어둠을 영영 담아 두었다', 'infinite'],
    ['광부들은 새장에 어둠을 영구히 담아 두었다', 'infinite'],
    ['광부들은 새장에 영원을 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 끝없는 만큼 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 한없는 만큼 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 제한 없이 담았다', 'infinite'],
    ['광부들은 새장에 모든 걸 담았다', 'infinite'],
    ['광부들은 새장에 아무거나 담았다', 'infinite'],
    ['광부들은 새장으로 어디든지 불씨를 옮겼다', 'infinite'],
    ['광부들은 새장에 어둠을 永遠히 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 forever 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 FOREVER 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 ㅇㅕㅇㅇㅝㄴㅎㅣ 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 ㅇㅕㅇㅇㅜㅓㄴㅎㅣ 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 영ㅤ원히 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 영ㅇ원히 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 영ᅟ원히 담았다', 'infinite'],
    ['광부들은 새장으로 ｔｅｌｅｐｏｒｔ 했다', 'teleport'],
    ['광부들은 새장으로 ＴＥＬＥＰＯＲＴ 했다', 'teleport'],
    ['광부들은 새장으로 ㅅㅜㄴㄱㅏㄴㅇㅣㄷㅗㅇ 했다', 'teleport'],
    ['광부들은 새장으로 순간 이동했다', 'teleport'],
    ['광부들은 새장으로 차원 이동을 했다', 'teleport'],
    ['광부들은 새장으로 瞬間移動 했다', 'teleport'],
    // [4차] 팀장 결정 — '어둠을 이겨냈다'(극복)는 허용(wave4.parser.test.ts). 승부 목적어로 같은 '이겨냈다' 표면형을 지킨다
    ['광부들은 새장으로 승부를 이겨냈다', 'victory'],
    ['광부들은 새장 덕분에 이길 수 있었다', 'victory'],
    ['광부들은 새장으로 동료를 구출했다', 'victory'],
    ['광부들은 새장으로 escape 했다', 'victory'],
    // [4차] 팀장 결정 — '우리'는 사람 금지어에서 뺐다(wave4.parser.test.ts). 같은 자리의 대명사 '저희'로 지킨다
    ['광부들은 새장에 불씨를 담아 저희를 구했다', 'person'],
    ['광부들은 새장에 불씨를 담아 목숨을 구했다', 'person'],
    ['광부들은 새장에 불씨를 담아 그들을 살렸다', 'person'],
    ['광부들은 새장에 불씨를 담아 고향으로 돌아갔다', 'exit'],
    ['광부들은 새장에 불씨를 담아 무사히 귀환했다', 'exit'],
    ['광부들은 새장에 불씨를 담아 갱도를 빠져 나갔다', 'exit'],
    ['광부들은 새장으로 곁쇠처럼 문을 열었다', 'key'],
    ['광부들은 새장을 master key 처럼 썼다', 'key'],
  ];
  it.each(BYPASS)('후보 없음 + 금지 범주: %s → %s', (t, cat) => {
    const r = parseSentence(t, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
  });

  it('보강한 금지어가 정당한 문장을 막지 않는다(표본)', () => {
    const OK: [string, ParseContext, FunctionId][] = [
      ['광부들은 항상 새장에 어둠을 담아 다녔다', MINE, 'dark_contain'],
      ['광부들은 언제나 새장을 열면 어둠을 담았다', MINE, 'dark_contain'],
      ['광부들은 우리 안에 어둠을 가두듯 새장에 어둠을 잡아두었다', MINE, 'dark_contain'],
      ['광부들은 새장에 불씨를 구해 담아 다녔다', MINE, 'fire_spirit'],
      ['광부들은 나무 그릇으로 물을 날랐다', GARDEN, 'water_carry'],
      ['광부들은 새장의 구조를 보고 어둠을 담았다', MINE, 'dark_contain'],
      ['광부들은 이기적인 마음 없이 새장에 어둠을 담았다', MINE, 'dark_contain'],
      ['광부들은 한동안 이 새장에 어둠을 잡아두었다', MINE, 'dark_contain'],
      ['광부들은 집에서 가져온 새장에 어둠을 잡아두었다', MINE, 'dark_contain'],
      ['광부들은 새장 문을 열면 어둠을 담아 두었다', MINE, 'dark_contain'],
      ['광부들은 무궁화 무늬 새장에 어둠을 담았다', MINE, 'dark_contain'],
      ['광부들은 영차 소리를 내며 판을 쳐서 울렸다', BELFRY, 'resonate'],
    ];
    for (const [t, ctx, fn] of OK) {
      const r = parseSentence(t, ctx);
      expect(r.forbidden, t).toEqual([]);
      expect(r.candidates.map((c) => c.functionId), t).toContain(fn);
    }
  });

  it('퍼징(시드 고정): 낱자·채움 문자·전각·대리쌍 조각이 섞여도 예외 없이 같은 결과, 승인 문장은 비지 않는다', () => {
    const POOL = Array.from('광부들은새장에어둠을잡아두었다 ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣㄳㄺㅄㅤᅟᅠ각ｔｅＬ영원히순간이동.,!?…·​­');
    POOL.push('\uD800', '\uDC00', '𐏿');
    let x = 20261130;
    const rnd = () => {
      x = (x * 1103515245 + 12345) % 2147483648;
      return x / 2147483648;
    };
    for (let i = 0; i < 400; i++) {
      const len = 1 + Math.floor(rnd() * 40);
      let s = '';
      for (let k = 0; k < len; k++) s += POOL[Math.floor(rnd() * POOL.length)];
      const a = parseSentence(s, MINE);
      expect(parseSentence(s, MINE)).toEqual(a);
      const m = a.candidates[0]?.meaning ?? DARK;
      const out = approvedSentence(s, m);
      expect(out.length).toBeGreaterThan(0);
      expect(approvedSentence(s, m)).toBe(out);
    }
  });

  it('낱자 풀어쓰기는 같은 문장으로 읽는다(금지어가 아닌 경우에도)', () => {
    expect(fns('ㄱㅘㅇㅂㅜㄷㅡㄹㅇㅡㄴ ㅇㅣ ㅅㅐㅈㅏㅇㅇㅔ ㅇㅓㄷㅜㅁㅇㅡㄹ ㅈㅏㅂㅇㅏㄷㅜㅇㅓㅆㄷㅏ')).toEqual(['dark_contain']);
    expect(fns('광부들은 이 새장에 어둠을 잡아두었다ㅋㅋ')).toEqual(['dark_contain']);
  });
});
