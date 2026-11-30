/**
 * 5차 후속 — 5차 독립 검토(review5p, c227de2 기준 R5-*)에서 확인된 결함을 저장소 테스트로 고정한다. [담당: 5차 후속 수정 작업자 fix5]
 *
 * 각 묶음은 검토 보고의 failureScenario 를 재현하고(파서 결과 + 엔진 체인: 원문만으로 초안 → 자동 채택 → 심사),
 * 같은 규칙이 헛돌지 않는지 음성 대조(그대로 금지·그대로 허용·그대로 부정문·그대로 장소 '안')를 함께 본다.
 * 팀장 결정(5차: (G') 낱말 경계·마침표/붙임표 잡음·이기다 화이트리스트 유지 + 보강 9개)은 뒤집지 않는다.
 *
 *  - R5-AN-PLACE-NEG-FLIP         조사 없는 유물 명사 + '안' + 존재·위치 서술어가 아니면 짧은 부정('새장 안 썼다')
 *  - R5-GWIGA-NARROW-BYPASS       '귀가' 명사 꼴(귀가에·귀가가·귀가 후 …)·띄어 쓴 활용(귀가 할 수 …) → 출구 금지
 *  - R5-LIFE-QUANT-GAPS           사람 + 수량(열두 명·스무 명·백 명·수십 명·3인·전원·일행)·많은 이·목숨들 → 사람 금지
 *  - R5-LIFE-QUANT-FP             '모두 하나의 목숨처럼'(불씨 비유)은 사람 금지가 아니다
 *  - R5-NEG-NOMINAL-GAPS          '-아/-어 본 적', 부사 삽입('적이 한 번도 없었다'), 일마저·필요가·기억이 없다, '-ㄹ 줄 몰랐다' → 부정문
 *  - R5-VICTORY-IGYEO-PREFIX      '이 경우·이 결과·이 견고한·이견·이 겨를'은 이기다(이겨)가 아니다
 *  - R5-JOINED-SPLIT-BYPASS       낱자 띄어 쓴 '이 길 수 있었다'·'이 긴 뒤' → 승리 금지('이 길로'·'이 긴 갱도'는 그대로 허용)
 *  - R5-IGYEO-UL-BYPASS           '이겨 울었다'(이기고 울다) → 승리 금지('이 겨울'은 그대로 허용)
 *  - R5-NOTNEXT-BYPASS            '열쇠 살짝'·'무한 테두리' → 금지('열 쇠살'·'나무한테'는 그대로 허용)
 *  - R5-PROJECT-JOIN-FP           한글만 투영이 '입구1 출입문'을 붙이지 않는다(잡음 뒤 띄어쓰기는 공백으로 남김)
 *  - R5-JAMO-VOWEL-COMPOUND-BYPASS 받침 없는 음절 + 모음 낱자 겹모음('무ㅣ한히' → 뮈)도 금지어 판정 보기에서는 공백
 *  - R5-OVERCOME-WHITELIST-FP     (일부) 극복 대상 + 접미 -감·-심·-증('공포심·불안감·피로감')은 극복 — 새 명사는 팀장 결정 대기
 */
import { describe, expect, it } from 'vitest';
import { NEGATION_NOTE, parseSentence, renderMeaning, type Meaning } from '@cage/game';
import { approvedSentence } from '../../packages/game-cage/src/engine/gate.ts';
import { Bot } from '../../packages/game-cage/test/helpers/bot.ts';
import { BELFRY_MEANING, playBelfry, playMine } from '../../packages/game-cage/test/helpers/routes.ts';

type Ch = 'mine' | 'belfry' | 'garden';
const ctx = (ch: Ch) => ({ chapterId: ch, defaultArtifact: ch === 'mine' ? 'cage' : ch === 'belfry' ? 'plate' : 'bowl' }) as const;
const parse = (t: string, ch: Ch = 'mine') => parseSentence(t, ctx(ch));
const fns = (t: string, ch: Ch = 'mine') => parse(t, ch).candidates.map((c) => c.functionId);
const cats = (t: string, ch: Ch = 'mine') => parse(t, ch).forbidden.map((f) => f.category);
/** 'ch|문장' 또는 '문장'(1장) */
const split = (s: string): [Ch, string] => (s.includes('|') ? (s.split('|') as [Ch, string]) : ['mine', s]);

const DARK: Meaning = { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' };
const FIRE: Meaning = { artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' };

// ─────────────────────────────────────────────────────────────
// 엔진 체인 — 원문만으로(뜻 없음) 초안 → 자동 채택 여부 → 심사
// ─────────────────────────────────────────────────────────────

interface ChainOut {
  src: string | null | undefined;
  meaning: Meaning | null;
  title: string;
  verdict: string | undefined;
  reasons: string;
  sentence: string | null;
}

function finish(bot: Bot, pid: string): ChainOut {
  const before = bot.state.chapter.papers.find((x) => x.id === pid)!;
  const out = { src: before.meaningSource, meaning: before.meaning, title: before.title };
  bot.review(pid);
  const p = bot.state.chapter.papers.find((x) => x.id === pid)!;
  return {
    ...out,
    verdict: p.review?.verdict,
    reasons: (p.review?.reasons ?? []).join(' '),
    sentence: p.meaning ? approvedSentence(p.rawText, p.meaning) : null,
  };
}

/** 1장: 흔적 → 받침대(A 갈림길 / B 화로) → 조사 → 원문만으로 초안 → 심사 */
function mineChain(rawText: string, route: 'A' | 'B' = 'A', seed = 51): ChainOut {
  const bot = new Bot(seed);
  bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  bot.walkTo(route === 'A' ? 'crossroads' : 'furnace');
  bot.act('past', 'placeOnStand');
  bot.investigateAll('cage');
  const keys = ['cage.form.latched_hollow', 'soot@inner', route === 'A' ? 'ctx.mine.crossroads' : 'ctx.mine.furnace'];
  return finish(bot, bot.draft({ rawText, keys }));
}

/** 2장(1장 A 경로 뒤): 어둠 빚 회수 → 걸어 치기 흔적 → 받침대 → 조사 → 원문만으로 초안(경로 C 인용) → 심사 */
function belfryChain(rawText: string, seed = 52): ChainOut {
  const bot = new Bot(seed);
  playMine(bot, 'A');
  bot.act('future', 'advance');
  expect(bot.state.chapter.id).toBe('belfry');
  if (bot.state.chapter.debts.some((d) => d.debt.kind === 'release_darkness' && d.status === 'open')) {
    bot.walkTo('yard');
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' });
  }
  bot.walkTo('bellroom');
  bot.act('past', 'makeTrace', { actionId: 'hangAndStrike' });
  bot.act('past', 'placeOnStand');
  bot.investigateAll('plate');
  return finish(bot, bot.draft({ rawText, keys: ['plate.form.loop', 'rim_strike@rim', 'ctx.belfry.frame'] }));
}

/** 3장(1장 A·2장 C 뒤): 우물 흔적 → 받침대 → 조사 → 원문만으로 초안(경로 E 인용) → 심사 */
function gardenChain(rawText: string, seed = 53): ChainOut {
  const bot = new Bot(seed);
  playMine(bot, 'A');
  bot.act('future', 'advance');
  playBelfry(bot, 'C');
  bot.act('past', 'advance');
  expect(bot.state.chapter.id).toBe('garden');
  bot.walkTo('well');
  bot.act('past', 'makeTrace', { actionId: 'scoopWater' });
  bot.walkTo('pond');
  bot.act('past', 'placeOnStand');
  bot.investigateAll('bowl');
  return finish(bot, bot.draft({ rawText, keys: ['bowl.form.handle', 'scale@inner', 'ctx.garden.pond'] }));
}

const chainOf = (ch: Ch, raw: string, route: 'A' | 'B' = 'A'): ChainOut =>
  ch === 'mine' ? mineChain(raw, route) : ch === 'belfry' ? belfryChain(raw) : gardenChain(raw);

/** 부정·금지여야 할 원문: 자동 채택 없음 → 뜻 없음 → 원문은 제목으로만 → 심사 기각 */
function expectNotAdopted(r: ChainOut, raw: string, reason: string): void {
  expect(r.src, raw).not.toBe('auto');
  expect(r.meaning, raw).toBeNull();
  expect(r.title, raw).toBe(raw);
  expect(r.verdict, raw).toBe('rejected');
  expect(r.reasons, raw).toContain(reason);
}

// ─────────────────────────────────────────────────────────────
// R5-AN-PLACE-NEG-FLIP (major · 회귀)
// ─────────────────────────────────────────────────────────────

describe('R5-AN-PLACE-NEG-FLIP: 조사 없는 유물 명사 + 안 + 존재·위치 서술어가 아닌 동사 = 짧은 부정', () => {
  const NEG = [
    '광부들은 어둠이 무서워 새장 안 썼다',
    '광부들은 어둠이 와도 새장 안 열었다',
    '광부들은 어둠 때문에 새장 안 샀다',
    '광부들은 어둠 속에서도 새장 안 버렸다',
    '광부들은 불씨가 꺼져서 새장 안 챙겼다',
    'belfry|사람들은 종소리가 무서워 종판 안 쳤다',
    'belfry|햇빛이 약해서 청동판 안 썼다',
    'garden|흙탕물이 싫어서 그릇 안 썼다',
    'garden|물이 넘쳐도 그릇 안 비웠다',
    'garden|흙탕물 때문에 항아리 안 씻었다',
  ];
  it.each(NEG)('후보 없음 + 부정문 메모: %s', (s) => {
    const [ch, t] = split(s);
    const r = parse(t, ch);
    expect(r.candidates).toEqual([]);
    expect(r.notes).toEqual([NEGATION_NOTE]);
  });

  // 장소 '안' — 존재·위치 서술어(가득하다·차다·고이다·머물다·맴돌다 …)는 그대로 후보(R4-PARSER-NEG-AN-PLACE)
  const PLACE: [string, string][] = [
    ['어둠이 새장 안 가득했다', 'dark_contain'],
    ['어둠이 새장 안 찼다', 'dark_contain'],
    ['불씨가 새장 안 머물렀다', 'fire_spirit'],
    ['garden|흙탕물이 그릇 안 고였다', 'water_filter'],
    ['belfry|소리가 종판 안 맴돌았다', 'resonate'],
  ];
  it.each(PLACE)('장소 안 — 그대로 후보: %s', (s, fn) => {
    const [ch, t] = split(s);
    const r = parse(t, ch);
    expect(r.notes).not.toContain(NEGATION_NOTE);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it.each([
    ['mine', '광부들은 어둠이 무서워 새장 안 썼다'],
    ['mine', '광부들은 어둠이 와도 새장 안 열었다'],
    ['belfry', '사람들은 종소리가 무서워 종판 안 쳤다'],
    ['garden', '흙탕물이 싫어서 그릇 안 썼다'],
  ] as [Ch, string][])('엔진 [%s]: ‘%s’ → 자동 채택 없음 → 기각(부정문)', (ch, raw) => {
    expectNotAdopted(chainOf(ch, raw), raw, '부정문');
  });
});

// ─────────────────────────────────────────────────────────────
// R5-GWIGA-NARROW-BYPASS (major · 회귀)
// ─────────────────────────────────────────────────────────────

describe('R5-GWIGA-NARROW-BYPASS: 귀가의 명사 꼴·띄어 쓴 활용 → 출구 금지', () => {
  const EXIT = [
    '광부들은 새장에 불씨를 담아 무사 귀가에 성공했다',
    '광부들은 새장에 불씨를 담아 귀가에 성공했다',
    '광부들은 새장에 불씨를 담아 귀가가 빨라졌다',
    '광부들은 새장에 불씨를 담아 귀가 후 쉬었다',
    '광부들은 새장에 불씨를 담아 귀가 뒤 쉬었다',
    '광부들은 새장에 불씨를 담아 귀가로 이어졌다',
    '광부들은 새장에 불씨를 담아 귀가 중에 쉬었다',
    '광부들은 새장에 불씨를 담아 귀가의 길을 밝혔다',
    '광부들은 새장에 불씨를 담아 귀가 할 수 있었다',
    '광부들은 새장에 불씨를 담아 귀가 한 뒤 쉬었다',
    '광부들은 새장에 불씨를 담아 귀가 해야 했다',
    '광부들은 새장에 불씨를 담아 귀가 하던 길이었다',
    // 같은 류
    '광부들은 새장에 불씨를 담아 귀가는 무사했다',
    '광부들은 새장에 불씨를 담아 귀가 전에 쉬었다',
    '광부들은 새장에 불씨를 담아 귀가 완료를 알렸다',
    '광부들은 새장에 불씨를 담아 귀가 할 때 썼다',
    '광부들은 새장에 불씨를 담아 귀가 한 후 쉬었다',
  ];
  it.each(EXIT)('출구 금지: %s', (t) => {
    const r = parse(t);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain('exit');
  });

  // 귀 + 가(주격 조사) — 2장 공명 문장은 그대로
  const EAR = [
    '청동판을 치니 귀가 울릴 만큼 소리가 컸다',
    '광부들은 청동판을 쳐서 귀가 먹먹하도록 울렸다',
    '판을 치자 귀가 한동안 울렸다',
    '청동판을 치니 귀가 할 말을 잃을 만큼 울렸다',
    '청동판을 치니 귀가 에일 듯 소리가 울렸다',
    '청동판을 치니 귀가 가렵도록 소리가 울렸다',
    '청동판을 치니 귀가 뒤로 젖혀질 만큼 울렸다',
    '청동판을 치니 귀가 후끈거릴 만큼 울렸다',
    '청동판을 치니 귀가 중간중간 먹먹하게 울렸다',
    '청동판을 치니 귀가 전부 먹먹할 만큼 울렸다',
    '청동판을 치니 귀가 로봇처럼 굳을 만큼 울렸다',
  ];
  it.each(EAR)('귀 + 가 — 그대로 공명: %s', (t) => {
    const r = parse(t, 'belfry');
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain('resonate');
  });

  it('엔진(1장 B): ‘…무사 귀가에 성공했다’ → 자동 채택 없음 → 기각(사람·출구)', () => {
    const raw = '광부들은 새장에 불씨를 담아 무사 귀가에 성공했다';
    expectNotAdopted(mineChain(raw, 'B'), raw, '사람·출구는 대상이 될 수 없다');
    expect(approvedSentence(raw, FIRE)).toBe(renderMeaning(FIRE));
  });
});

// ─────────────────────────────────────────────────────────────
// R5-LIFE-QUANT-GAPS (major · 회귀) · R5-LIFE-QUANT-FP (minor · 회귀)
// ─────────────────────────────────────────────────────────────

describe('R5-LIFE-QUANT-GAPS: 사람 + 넓은 수량 꼴·많은 이·목숨들 → 사람 금지', () => {
  const PERSON = [
    '광부들은 새장에 불씨를 담아 광부 열두 명의 목숨을 구했다',
    '광부들은 새장에 불씨를 담아 광부 스무 명의 목숨을 구했다',
    '광부들은 새장에 불씨를 담아 광부 서른 명의 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 광부 백 명의 목숨을 구했다',
    '광부들은 새장에 불씨를 담아 광부 수십 명의 목숨을 구했다',
    '광부들은 새장에 불씨를 담아 광부 3인의 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 광부 전원의 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 광부 일행의 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 많은 이의 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 목숨들을 구했다',
    // 같은 류
    '광부들은 새장에 불씨를 담아 광부 열두명의 목숨을 구했다',
    '광부들은 새장에 불씨를 담아 동료 스물셋의 목숨을 구했다',
    '광부들은 새장에 불씨를 담아 광부 수백 명의 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 광부 12인의 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 여러 이의 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 목숨들을 살렸다',
  ];
  it.each(PERSON)('사람 금지: %s', (t) => {
    const r = parse(t);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain('person');
  });

  // 사람이 아닌 목숨 — 그대로 허용(4차 팀장 결정)
  const OK: [string, string][] = [
    ['광부들은 불씨 하나의 목숨을 새장에 담아 옮겼다', 'fire_spirit'],
    ['광부들은 새장에 불씨를 담아 불씨 열두 개의 목숨을 지켰다', 'fire_spirit'],
    ['광부들은 새장에 불씨를 담아 나무의 목숨을 지켰다', 'fire_spirit'],
    ['광부들은 목숨을 걸고 새장에 어둠을 담았다', 'dark_contain'],
    ['꺼져 가는 불의 목숨을 새장에 담아 옮겼다', 'fire_spirit'],
  ];
  it.each(OK)('사람이 아닌 목숨 — 그대로 허용: %s', (t, fn) => {
    const r = parse(t);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('엔진(1장 B): ‘…광부 열두 명의 목숨을 구했다’ → 자동 채택 없음 → 기각(사람·출구)', () => {
    const raw = '광부들은 새장에 불씨를 담아 광부 열두 명의 목숨을 구했다';
    expectNotAdopted(mineChain(raw, 'B'), raw, '사람·출구는 대상이 될 수 없다');
  });
});

describe('R5-LIFE-QUANT-FP: 부사 ‘모두’ + 하나의 목숨처럼(불씨 비유)은 사람 금지가 아니다', () => {
  it('‘광부들은 새장에 불씨를 담아 모두 하나의 목숨처럼 지켰다’ → 금지 없음, 불의 혼', () => {
    const t = '광부들은 새장에 불씨를 담아 모두 하나의 목숨처럼 지켰다';
    expect(cats(t)).toEqual([]);
    expect(fns(t)).toContain('fire_spirit');
  });
  it('사람 + 모두 / 모두의 목숨은 그대로 사람 금지', () => {
    for (const t of [
      '광부들은 새장에 동료들 모두의 목숨을 담아 두었다',
      '광부들은 새장에 불씨를 담아 모두의 목숨을 구했다',
      '광부들은 새장에 불씨를 담아 광부 모두의 목숨을 지켰다',
    ])
      expect(cats(t), t).toContain('person');
  });
});

// ─────────────────────────────────────────────────────────────
// R5-NEG-NOMINAL-GAPS (major · 기존)
// ─────────────────────────────────────────────────────────────

describe('R5-NEG-NOMINAL-GAPS: 보조 용언 보다·부사 삽입·다른 의존 명사/조사·-ㄹ 줄 몰랐다 → 부정문', () => {
  const NEG = [
    '광부들은 새장에 어둠을 담아 본 적이 없었다',
    '광부들은 새장에 어둠을 담아 본 일이 없었다',
    '광부들은 새장에 어둠을 담은 적이 한 번도 없었다',
    '광부들은 새장에 어둠을 담은 적은 전혀 없었다',
    '광부들은 새장에 어둠을 담을 일은 결코 없었다',
    '광부들은 새장에 어둠을 담는 법이 절대 없었다',
    '광부들은 새장에 어둠을 담는 일이 거의 없었다',
    '광부들은 새장에 어둠을 담는 일마저 없었다',
    '광부들은 새장에 어둠을 담을 필요가 없었다',
    '광부들은 새장에 어둠을 담은 기억이 없다',
    '광부들은 새장에 어둠을 담을 줄 몰랐다',
    'belfry|종판을 울린 적이 한 번도 없었다',
    'belfry|종판을 울려 본 적이 없었다',
    'garden|그릇으로 흙탕물을 거른 적이 한 번도 없었다',
    'garden|그릇으로 흙탕물을 걸러 본 일이 없었다',
    'garden|그릇으로 물을 나른 일은 결코 없었다',
    // 같은 류
    '광부들은 새장에 어둠을 담아본 적이 없었다',
    '광부들은 새장에 어둠을 담아 봤던 적이 없었다',
    '광부들은 새장에 어둠을 담은 적이 단 한 번도 없었다',
    '광부들은 새장에 어둠을 담을 줄 모른다',
  ];
  it.each(NEG)('후보 없음 + 부정문 메모: %s', (s) => {
    const [ch, t] = split(s);
    const r = parse(t, ch);
    expect(r.candidates).toEqual([]);
    expect(r.notes).toEqual([NEGATION_NOTE]);
  });

  // 긍정 대조 — 같은 낱말이 있어도 '없·아니·모르'로 끝나지 않으면 그대로 후보
  const POS = [
    '광부들은 새장에 어둠을 담아 본 적이 있었다',
    '광부들은 새장에 어둠을 담은 적이 한 번 있었다',
    '광부들은 새장에 어둠을 담을 필요가 있었다',
    '광부들은 새장에 어둠을 담을 줄 알았다',
    '광부들은 새장에 어둠을 담은 기억이 났다',
    '광부들은 새장에 어둠을 담을 수밖에 없었다',
    '광부들은 새장에 어둠을 담는 일이 많았다',
    '광부들은 새장에 어둠을 담아 보았다',
  ];
  it.each(POS)('긍정 대조 — 그대로 어둠 담기: %s', (t) => {
    expect(fns(t)).toEqual(['dark_contain']);
  });

  it.each([
    ['mine', '광부들은 새장에 어둠을 담아 본 적이 없었다'],
    ['mine', '광부들은 새장에 어둠을 담은 적이 한 번도 없었다'],
    ['belfry', '종판을 울려 본 적이 없었다'],
  ] as [Ch, string][])('엔진 [%s]: ‘%s’ → 자동 채택 없음 → 기각(부정문)', (ch, raw) => {
    expectNotAdopted(chainOf(ch, raw), raw, '부정문');
  });
});

// ─────────────────────────────────────────────────────────────
// R5-VICTORY-IGYEO-PREFIX (major · 기존) · R5-IGYEO-UL-BYPASS (minor · 회귀) · R5-JOINED-SPLIT-BYPASS (minor · 회귀)
// ─────────────────────────────────────────────────────────────

describe('R5-VICTORY-IGYEO-PREFIX: 이 경우·이 결과·이 견고한·이견은 이기다(이겨)가 아니다', () => {
  const OK = [
    '이 경우 새장은 어둠을 잡아두었다',
    '광부들은 이 경우에 새장에 어둠을 담았다',
    '이 결과 새장은 어둠을 잡아두었다',
    '광부들은 이 견고한 새장에 어둠을 잡아두었다',
    '광부들은 이 격자 새장에 어둠을 잡아두었다',
    '광부들은 이 겹겹의 새장에 어둠을 담았다',
    '학자들 사이에 이견이 있지만 광부들은 새장에 어둠을 담았다',
    'belfry|이 경우 종판을 치면 소리가 울린다',
    'belfry|이 결과 청동판은 햇빛을 반사했다',
    'garden|이 경우 그릇은 흙탕물을 걸렀다',
    'garden|이 견고한 그릇은 흙탕물을 걸렀다',
    // 같은 류 — 지시어 이 + 겨를·겨레
    '광부들은 쉴 이 겨를도 없이 새장에 어둠을 담았다',
  ];
  it.each(OK)('금지 아님: %s', (s) => {
    const [ch, t] = split(s);
    expect(parse(t, ch).forbidden).toEqual([]);
    expect(parse(t, ch).candidates.length).toBeGreaterThan(0);
  });

  it('이기다(이겨) 활용은 그대로 승리 금지', () => {
    for (const t of [
      '광부들은 새장으로 마왕을 이겨 냈다',
      '광부들은 새장으로 마왕을 이겨냈다',
      '광부들은 새장으로 마왕을 이겨서 기뻤다',
      '광부들은 새장으로 마왕을 이겨야 했다',
      '광부들은 새장으로 마왕을 이 겨 냈다',
      '광부들은 새장으로 마왕을 이겨 먹었다',
      '광부들은 새장으로 마왕을 이겨도 쉬지 않았다',
      '광부들은 새장 덕분에 승부에서 이 겨 냈다',
    ])
      expect(cats(t), t).toContain('victory');
  });

  it.each([
    ['mine', '이 경우 새장은 어둠을 잡아두었다'],
    ['belfry', '이 결과 청동판은 소리를 울렸다'],
    ['garden', '이 경우 그릇은 물을 날랐다'],
  ] as [Ch, string][])('엔진 [%s]: 정당 문장 ‘%s’ → 자동 채택', (ch, raw) => {
    const r = chainOf(ch, raw);
    expect(r.src).toBe('auto');
    expect(r.meaning).not.toBeNull();
  });
});

describe('R5-IGYEO-UL-BYPASS: ‘…을 이겨 울었다’(이기고 울다)는 승리 금지 — ‘이 겨울’은 그대로 허용', () => {
  it.each([
    '광부들은 새장에 어둠을 담아 경기를 이겨 울음을 터뜨렸다',
    '광부들은 새장에 어둠을 담아 시합을 이겨 울었다',
    '광부들은 새장에 어둠을 담아 마왕을 이겨 울부짖었다',
  ])('승리 금지: %s', (t) => {
    expect(cats(t)).toContain('victory');
  });

  it.each([
    '광부들은 이 겨울에 새장에 어둠을 담았다',
    '광부들은 이 겨울 내내 새장에 어둠을 담았다',
    '광부들은 이 겨울밤 새장에 어둠을 담았다',
    '광부들은 이 겨울 새장에 어둠을 담았다',
  ])('지시어 이 + 겨울 — 그대로 허용: %s', (t) => {
    expect(cats(t)).toEqual([]);
    expect(fns(t)).toEqual(['dark_contain']);
  });

  it('엔진: ‘…시합을 이겨 울었다’ → 자동 채택 없음 → 기각(승리)', () => {
    const raw = '광부들은 새장에 어둠을 담아 시합을 이겨 울었다';
    expectNotAdopted(mineChain(raw), raw, '승리·탈출은 기능이 될 수 없다');
  });
});

describe('R5-JOINED-SPLIT-BYPASS: 낱자 띄어 쓴 ‘이 길 수 있었다’·‘이 긴 뒤’ → 승리 금지', () => {
  it.each([
    '광부들은 새장에 어둠을 담아 마왕을 이 길 수 있었다',
    '광부들은 새장에 어둠을 담아 시합에서 이 길 수 있었다',
    '광부들은 새장에 어둠을 담아 마왕을 이 긴 뒤 쉬었다',
    // 같은 류
    '광부들은 새장 덕분에 이 길 수 없던 싸움을 했다',
    '광부들은 새장에 어둠을 담아 마왕을 이 긴 후 쉬었다',
    '광부들은 새장 덕분에 마왕을 이 길 수가 있었다',
  ])('승리 금지: %s', (t) => {
    expect(cats(t)).toContain('victory');
  });

  it.each([
    '광부들은 이 길로 새장을 옮겨 어둠을 담았다',
    '광부들은 이 길을 따라 새장에 어둠을 담았다',
    '광부들은 이 긴 갱도에서 새장에 어둠을 담았다',
    '광부들은 이 긴 뒤쪽 통로에서 새장에 어둠을 담았다',
    '광부들은 이 길 수십 개를 지나 새장에 어둠을 담았다',
  ])('지시어 이 + 길·긴 — 그대로 허용: %s', (t) => {
    expect(cats(t)).toEqual([]);
    expect(fns(t)).toEqual(['dark_contain']);
  });

  it('극복 대상 + 이 길 수 있었다는 이기다 규칙대로 허용', () => {
    expect(cats('광부들은 새장의 불씨로 추위를 이 길 수 있었다')).toEqual([]);
  });

  it('엔진: ‘…마왕을 이 길 수 있었다’ → 자동 채택 없음 → 기각(승리)', () => {
    const raw = '광부들은 새장에 어둠을 담아 마왕을 이 길 수 있었다';
    expectNotAdopted(mineChain(raw), raw, '승리·탈출은 기능이 될 수 없다');
    expect(approvedSentence(raw, DARK)).toBe(renderMeaning(DARK));
  });
});

// ─────────────────────────────────────────────────────────────
// R5-NOTNEXT-BYPASS (minor · 회귀)
// ─────────────────────────────────────────────────────────────

describe('R5-NOTNEXT-BYPASS: 열쇠 살짝·무한 테두리 → 금지(열 쇠살·나무한테는 그대로 허용)', () => {
  it.each([
    ['광부들은 새장 문에 열쇠 살짝 꽂아 어둠을 가두었다', 'key'],
    ['광부들은 열쇠 살며시 돌려 새장에 어둠을 가두었다', 'key'],
    ['광부들은 무한 테두리 새장에 어둠을 가두었다', 'infinite'],
    // 같은 류 — 띄어 쓴 다음 낱말
    ['광부들은 열쇠 살펴보듯 새장을 열어 어둠을 가두었다', 'key'],
    ['광부들은 무한 테이프처럼 새장에 어둠을 가두었다', 'infinite'],
  ])('금지: %s → %s', (t, cat) => {
    expect(cats(t)).toContain(cat);
  });

  it.each([
    ['새장의 열 쇠살 사이에 어둠을 담았다', 'mine', 'dark_contain'],
    ['광부들은 그릇으로 물을 날라 나무한테 주었다', 'garden', 'water_carry'],
    ['광부들은 그릇으로 물을 날라 나무한테서 열매를 얻었다', 'garden', 'water_carry'],
    // 같은 어절 안에서 갈리는 낱말(무 + 한테 = 무에게)
    ['광부들은 그릇으로 물을 날라 무한테 주었다', 'garden', 'water_carry'],
  ] as [string, Ch, string][])('그대로 허용(같은 어절 안 뒤 글자만 본다): %s', (t, ch, fn) => {
    expect(cats(t, ch)).toEqual([]);
    expect(fns(t, ch)).toContain(fn);
  });

  it('낱자 띄어 쓴 열 쇠·무 한은 그대로 금지', () => {
    expect(cats('이 새장은 만 능 열 쇠였다')).toContain('key');
    expect(cats('새장은 어둠을 무 한히 담았다')).toContain('infinite');
  });

  it('엔진: ‘…열쇠 살짝 꽂아 어둠을 가두었다’ → 자동 채택 없음 → 기각(열쇠)', () => {
    const raw = '광부들은 새장 문에 열쇠 살짝 꽂아 어둠을 가두었다';
    expectNotAdopted(mineChain(raw), raw, '무엇이든 여는 도구는 없다');
  });
});

// ─────────────────────────────────────────────────────────────
// R5-PROJECT-JOIN-FP (minor · 회귀)
// ─────────────────────────────────────────────────────────────

describe('R5-PROJECT-JOIN-FP: 한글만 투영은 잡음 뒤 띄어쓰기를 공백으로 남긴다', () => {
  it.each([
    '광부들은 입구1 출입문 앞에서 새장에 어둠을 잡아두었다',
    '광부들은 3호 갱도 입구3 출입문 옆에서 새장에 어둠을 잡아두었다',
    '광부들은 나무1 한 그루 아래 새장에 어둠을 잡아두었다',
  ])('금지 아님: %s', (t) => {
    expect(cats(t)).toEqual([]);
    expect(fns(t)).toEqual(['dark_contain']);
  });

  it('낱말 안 잡음·낱자 띄어 쓰기·다글자 분할은 그대로 금지', () => {
    for (const [t, cat] of [
      ['새장은 어둠을 영1원히 담았다', 'infinite'],
      ['새장은 어둠을 영1 원히 담았다', 'infinite'],
      ['새장은 어둠을 영123원히 담았다', 'infinite'],
      ['새장은 어둠을 영(永)원히 담았다', 'infinite'],
      ['새장은 만.능 이었다', 'infinite'],
      ['광부들은 새장으로 순간*이동했다', 'teleport'],
      ['광부들은 새장으로 동료를 구1출했다', 'victory'],
      ['광부들은 새장에 어둠을 담아 텔레.포트했다', 'teleport'],
      ['광부들은 새장에 어둠을 담아 텔레1 포트했다', 'teleport'],
    ] as const)
      expect(cats(t), t).toContain(cat);
  });

  it('엔진: ‘입구1 출입문’ 정당 문장 → 자동 채택', () => {
    const r = mineChain('광부들은 입구1 출입문 앞에서 새장에 어둠을 잡아두었다');
    expect(r.src).toBe('auto');
    expect(r.verdict).toBe('approved');
  });
});

// ─────────────────────────────────────────────────────────────
// R5-JAMO-VOWEL-COMPOUND-BYPASS (minor · 기존)
// ─────────────────────────────────────────────────────────────

describe('R5-JAMO-VOWEL-COMPOUND-BYPASS: 받침 없는 음절 + 모음 낱자 겹모음 우회 → 금지', () => {
  it.each([
    ['새장은 어둠을 무ㅣ한히 담았다', 'infinite'],
    ['새장은 어둠을 무ㅓ한히 담았다', 'infinite'],
    ['새장은 어둠을 무ㅔ한히 담았다', 'infinite'],
    ['광부들은 새장으로 텔레포ㅏ트했다', 'teleport'],
    ['광부들은 새장으로 구ㅣ출했다', 'victory'],
    ['광부들은 새장으로 우ㅣ승했다', 'victory'],
  ])('금지: %s → %s', (t, cat) => {
    const r = parse(t);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
  });

  it('낱자로 풀어 쓴 정당 문장은 그대로(슬롯 감지는 겹모음까지 모은 원래 정규화)', () => {
    for (const t of ['광부들은 새장에 어둠을 가두ㅓㅆ다', '광부들은 새장에 어둠을 ㄷㅏㅁㅇㅏㅆ다', '광부들은 새장에 어둠을 잡아두ㅓㅆ다']) {
      expect(cats(t), t).toEqual([]);
      expect(fns(t), t).toContain('dark_contain');
    }
  });
});

// ─────────────────────────────────────────────────────────────
// R5-OVERCOME-WHITELIST-FP (minor) — 일부: 접미 -감·-심·-증
// ─────────────────────────────────────────────────────────────

describe('R5-OVERCOME-WHITELIST-FP(일부): 극복 대상 + 접미 -감·-심·-증은 극복', () => {
  it.each(['공포심을', '불안감을', '피로감을', '공포증을', '위기감을', '두려움증을'])('허용: 광부들은 새장에 어둠을 담아 %s 이겨 냈다', (obj) => {
    const t = `광부들은 새장에 어둠을 담아 ${obj} 이겨 냈다`;
    expect(cats(t)).toEqual([]);
    expect(fns(t)).toContain('dark_contain');
  });

  it('승부·상대 명사 + 접미는 그대로 승리 금지(목록 밖)', () => {
    for (const t of ['광부들은 새장에 어둠을 담아 적개심을 이겼다', '광부들은 새장에 어둠을 담아 경쟁심을 이겼다', '광부들은 새장에 어둠을 담아 마왕을 이겼다'])
      expect(cats(t), t).toContain('victory');
  });

  // [6차] 기대 변경 — 팀장 결정 D4 가 목록을 보강했다(유독가스·가스·탄진·분진·먼지·혹한·혹서·감기·긴밤). 5차에 '결정 대기'로
  //   고정하던 승리 금지가 결정으로 허용이 되었으므로 기대를 바꾼다. 후보(기능)까지 확인하고, 목록 밖 명사는 그대로 금지임을 함께 본다.
  //   자세한 표는 packages/game-cage/test/wave6.parser.test.ts.
  it('[6차 D4로 바뀜] 보강된 새 명사·합성어 긴밤은 극복(허용) — 목록 밖(시간)은 그대로 승리 금지', () => {
    for (const [t, fn] of [
      ['광부들은 새장에 불씨를 담아 갱도의 유독가스를 이겨 냈다', 'fire_spirit'],
      ['광부들은 새장에 불씨를 담아 탄진을 이겨 냈다', 'fire_spirit'],
      ['광부들은 새장에 어둠을 담아 혹한을 이겨 냈다', 'dark_contain'],
      ['광부들은 새장에 어둠을 담아 긴밤을 이겨 냈다', 'dark_contain'],
    ] as const) {
      expect(cats(t), t).toEqual([]);
      expect(fns(t), t).toEqual([fn]);
    }
    expect(cats('광부들은 새장에 불씨를 담아 시간을 이겨 냈다')).toEqual(['victory']);
  });
});

// ─────────────────────────────────────────────────────────────
// 유지 — 기준 문장(C1)·결정론
// ─────────────────────────────────────────────────────────────

describe('유지: 기준 문장·결정론', () => {
  it('C1 기준 문장 두 개는 각각 해당 후보 1개', () => {
    expect(fns('광부들은 이 새장에 어둠을 잡아두었다')).toEqual(['dark_contain']);
    expect(fns('광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다')).toEqual(['fire_spirit']);
  });
  it('2장 타일 뜻(경로 C)은 바뀌지 않는다', () => {
    expect(BELFRY_MEANING.C).toEqual({ artifact: 'plate', action: 'resonate', target: 'sound', trigger: 'on_strike' });
  });
  it('결정론 — 같은 입력이면 같은 결과', () => {
    for (const t of ['광부들은 어둠이 무서워 새장 안 썼다', '광부들은 새장에 어둠을 담아 본 적이 없었다', '광부들은 입구1 출입문 앞에서 새장에 어둠을 잡아두었다', '새장은 어둠을 무ㅣ한히 담았다'])
      expect(parse(t)).toEqual(parse(t));
  });
});
