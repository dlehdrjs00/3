/**
 * 4차 후속 — 4차 적대 검토(R4-*)에서 확인된 결함을 저장소 테스트로 고정한다. [담당: 4차 후속 수정 작업자]
 *
 * 각 묶음은 검토 보고의 failureScenario 를 그대로 재현하고(파서 결과 + 1장 엔진 체인: 원문만으로 초안 → 자동 채택 → 심사),
 * 같은 규칙이 헛돌지 않는지 음성 대조(그대로 금지·그대로 허용·그대로 부정문)를 함께 본다.
 * 팀장 결정(DESIGN §15, 4차: 우리·목숨·이기다, 낱자 띄어 쓰기만 넘기, 언제나 허용)은 뒤집지 않는다.
 *
 *  - R4-PARSER-NEG-NOMINAL       명사구 부정 '적은/일은/일이/법이/바가 없다' → 부정문
 *  - R4-PARSER-VICTORY-BLACKLIST 이기다 허용은 극복 대상 목록(화이트리스트)일 때만 — 목록 밖 목적어는 승부로 본다
 *  - R4-PARSER-LIFE-QUANTIFIER   사람 + 수량 + 의 목숨('아이 하나의 목숨') → 사람 금지
 *  - R4-PARSER-BYPASS-JAMO-VOWEL 받침 뒤 모음 낱자('영ㅡ원히')·긴 잡음('영123원히')·잡음+공백('영1 원히') → 금지
 *  - R4-PARSER-PROJECT-CROSSWORD 한글만 투영에서 낱말을 가르는 문장부호는 공백('입구·출입문' 허용)
 *  - R4-PARSER-FP-PREEXISTING    귀가(귀+가)·나무한테·열 쇠살 오검출
 *  - R4-PARSER-NEG-AN-PLACE      작용 표현 없는 문장의 장소 '안'('새장 안 가득했다')은 부정문이 아니다
 *  - R4-CLIENT-JUMPNAV-ROTATE-FOCUS  빠른 이동 링크가 회전으로 사라지면 화면 제목으로 초점(순수 함수·소스 검사)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NEGATION_NOTE, parseSentence, renderMeaning, type Meaning } from '@cage/game';
import { approvedSentence } from '../../packages/game-cage/src/engine/gate.ts';
import { Bot } from '../../packages/game-cage/test/helpers/bot.ts';
import { fallbackFocusIdOf, type FallbackHost, type FocusLike } from '../../apps/client/src/ui/keepFocus.ts';

type Ch = 'mine' | 'belfry' | 'garden';
const ctx = (ch: Ch) => ({ chapterId: ch, defaultArtifact: ch === 'mine' ? 'cage' : ch === 'belfry' ? 'plate' : 'bowl' }) as const;
const fns = (t: string, ch: Ch = 'mine') => parseSentence(t, ctx(ch)).candidates.map((c) => c.functionId);
const cats = (t: string, ch: Ch = 'mine') => parseSentence(t, ctx(ch)).forbidden.map((f) => f.category);
const DARK: Meaning = { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' };
const KEYS_A = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];

/** 1장: 흔적 → 받침대 → 조사 → 원문만으로 초안(뜻 없음) → 심사. 자동 채택·심사·승인 문장을 돌려준다 */
function mineAutoChain(rawText: string, seed = 41) {
  const bot = new Bot(seed);
  bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  bot.walkTo('crossroads');
  bot.act('past', 'placeOnStand');
  bot.investigateAll('cage');
  const pid = bot.draft({ rawText, keys: KEYS_A });
  const before = bot.state.chapter.papers.find((x) => x.id === pid)!;
  const src = before.meaningSource;
  const meaning = before.meaning;
  const title = before.title;
  bot.review(pid);
  const p = bot.state.chapter.papers.find((x) => x.id === pid)!;
  return {
    src,
    meaning,
    title,
    verdict: p.review?.verdict,
    reasons: (p.review?.reasons ?? []).join(' '),
    sentence: p.meaning ? approvedSentence(p.rawText, p.meaning) : null,
  };
}

// ─────────────────────────────────────────────────────────────
// R4-PARSER-NEG-NOMINAL (major)
// ─────────────────────────────────────────────────────────────

describe('R4-PARSER-NEG-NOMINAL: 관형형 + 적·일·법·바 + (은·이·가…) + 없 → 부정문', () => {
  const NEG = [
    '광부들은 새장에 어둠을 담은 적은 없었다',
    '광부들은 새장에 어둠을 담는 일은 없었다',
    '광부들은 새장에 어둠을 담는 일이 없었다',
    '광부들은 새장에 어둠을 담은 일이 없었다',
    '광부들은 새장에 어둠을 담는 법이 없었다',
    '광부들은 새장에 어둠을 담은 바가 없다',
    // 같은 류
    '광부들은 이 새장에 어둠을 잡아둔 적은 없었다',
    '광부들은 새장에 어둠을 담은 적도 없었다',
    '광부들은 새장에 어둠을 담는 일만은 없었다',
    '광부들은 새장에 어둠을 담는 일 없이 지냈다',
  ];
  it.each(NEG)('후보 없음 + 부정문 메모: %s', (t) => {
    const r = parseSentence(t, ctx('mine'));
    expect(r.candidates).toEqual([]);
    expect(r.unknown).toBe(true);
    expect(r.notes).toEqual([NEGATION_NOTE]);
  });

  // 긍정 대조 — '일·법·바·적'이 있어도 '없'이 아니면 그대로 후보
  const POS = [
    '광부들은 새장에 어둠을 담는 일이 많았다',
    '광부들은 새장에 어둠을 담을 일이 생겼다',
    '광부들은 새장에 어둠을 담은 적이 있었다',
    '광부들은 새장에 어둠을 담는 법을 알았다',
    '광부들은 새장에 어둠을 담은 바 있다',
    '광부들은 새장에 어둠을 담을 수밖에 없었다',
  ];
  it.each(POS)('긍정 대조 — 그대로 어둠 담기: %s', (t) => {
    expect(fns(t)).toEqual(['dark_contain']);
  });

  it('엔진: ‘잡아둔 적은 없었다’ → 자동 채택 없음 → 심사 기각(부정문) → 승인 문장은 원문이 아니다', () => {
    const raw = '광부들은 이 새장에 어둠을 잡아둔 적은 없었다';
    const r = mineAutoChain(raw);
    expect(r.src).not.toBe('auto');
    expect(r.meaning).toBeNull();
    expect(r.title).toBe(raw);
    expect(r.verdict).toBe('rejected');
    expect(r.reasons).toContain('부정문');
    expect(approvedSentence(raw, DARK)).toBe(renderMeaning(DARK));
  });
});

// ─────────────────────────────────────────────────────────────
// R4-PARSER-VICTORY-BLACKLIST
// ─────────────────────────────────────────────────────────────

describe('R4-PARSER-VICTORY-BLACKLIST: 이기다는 극복 대상(추위·어둠·두려움…)일 때만 허용', () => {
  const NO = ['마왕을', '괴물을', '용을', '적수를', '경주를', '대회를', '결투를', '씨름을', '상대 팀을', '도둑들을', '짐승을'];
  it.each(NO)('목록 밖 목적어 → 승리 금지: …어둠을 담아 %s 이겼다', (obj) => {
    const r = parseSentence(`광부들은 새장에 어둠을 담아 ${obj} 이겼다`, ctx('mine'));
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain('victory');
  });

  const OK: [string, string][] = [
    ['광부들은 새장의 불씨로 추위를 이겨 냈다', 'fire_spirit'],
    ['광부들은 새장으로 어둠을 이겨 냈다', 'dark_contain'],
    ['광부들은 새장의 불씨로 두려움을 이겨 냈다', 'fire_spirit'],
    ['광부들은 새장의 불씨로 공포를 이겨 냈다', 'fire_spirit'],
    ['광부들은 새장의 불씨로 적막을 이겨 냈다', 'fire_spirit'],
    ['광부들은 새장의 불씨로 갱도의 추위를 마침내 이겨 냈다', 'fire_spirit'],
    ['광부들은 새장의 불씨로 배고픔을 이겨 냈다', 'fire_spirit'],
    ['광부들은 새장의 불씨로 외로움을 끝내 이겨 냈다', 'fire_spirit'],
  ];
  it.each(OK)('극복 대상 + 이기다 → 허용(팀장 결정 다): %s', (t, fn) => {
    const r = parseSentence(t, ctx('mine'));
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('[후속 자체 점검] 지시어 ‘이’ + 길·긴·겨울은 이기다가 아니다(한 글자 어절 넘기 오검출 — 28bd9ab 부터)', () => {
    for (const t of [
      '광부들은 이 길로 새장을 옮겨 어둠을 담았다',
      '광부들은 이 길을 따라 새장에 어둠을 담았다',
      '광부들은 이 긴 갱도에서 새장에 어둠을 담았다',
      '광부들은 이 겨울에 새장에 어둠을 담았다',
    ]) {
      expect(cats(t), t).toEqual([]);
      expect(fns(t), t).toEqual(['dark_contain']);
    }
    // 붙여 쓴 꼴과 낱자 띄어 쓰기(이 겼다·이 겨 냈다)는 그대로 금지
    for (const t of ['광부들은 새장 덕분에 이길 수 있었다', '광부들은 새장 덕분에 이긴 광부였다', '광부들은 새장 덕분에 이 겼다', '광부들은 새장 덕분에 승부에서 이 겨 냈다'])
      expect(cats(t), t).toContain('victory');
  });

  it('목적어 없는 이기다·승부 목적어는 그대로 금지', () => {
    for (const t of ['광부들은 새장 덕분에 이겼다', '광부들은 새장으로 게임을 이겼다', '광부들은 새장으로 승부를 이겨냈다', '광부들은 새장으로 적을 이겼다'])
      expect(cats(t), t).toContain('victory');
  });

  it('엔진: ‘…마왕을 이겼다’ → 자동 채택 없음 → 기각(승리 사유) → 승인 문장에 승리 주장 없음', () => {
    const raw = '광부들은 이 새장에 어둠을 잡아두어 마왕을 이겼다';
    const r = mineAutoChain(raw);
    expect(r.src).not.toBe('auto');
    expect(r.meaning).toBeNull();
    expect(r.verdict).toBe('rejected');
    expect(r.reasons).toContain('승리·탈출은 기능이 될 수 없다');
    expect(approvedSentence(raw, DARK)).toBe(renderMeaning(DARK));
  });
});

// ─────────────────────────────────────────────────────────────
// R4-PARSER-LIFE-QUANTIFIER
// ─────────────────────────────────────────────────────────────

describe('R4-PARSER-LIFE-QUANTIFIER: 사람 + 수량 + 의 목숨 → 사람 금지', () => {
  const NO = [
    '광부들은 새장에 불씨를 담아 아이 하나의 목숨을 구했다',
    '광부들은 새장에 불씨를 담아 광부 한 명의 목숨을 구했다',
    '광부들은 새장에 어둠을 담아 동료 셋의 목숨을 살렸다',
    '광부들은 새장에 불씨를 담아 사람 하나의 목숨을 건졌다',
    '광부들은 새장에 어둠을 담아 갱도 안 모든 이의 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 광부 두 사람의 목숨을 구했다',
    '광부들은 새장에 불씨를 담아 광부 3명의 목숨을 구했다',
    '광부들은 새장에 아이 하나의 목숨을 담아 두었다',
    '광부들은 새장에 동료들 모두의 목숨을 담아 두었다',
  ];
  it.each(NO)('%s', (t) => {
    const r = parseSentence(t, ctx('mine'));
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain('person');
  });

  const OK: [string, string][] = [
    ['꺼져 가는 불의 목숨을 새장에 담아 옮겼다', 'fire_spirit'],
    ['광부들은 불씨 하나의 목숨을 새장에 담아 옮겼다', 'fire_spirit'],
    ['불씨의 목숨을 새장에 담아 지켰다', 'fire_spirit'],
    ['광부들은 새장에 불씨를 담아 나무의 목숨을 지켰다', 'fire_spirit'],
    ['광부들은 목숨을 걸고 새장에 어둠을 담았다', 'dark_contain'],
  ];
  it.each(OK)('사람이 아닌 목숨·목숨을 걸고 → 그대로 허용: %s', (t, fn) => {
    const r = parseSentence(t, ctx('mine'));
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });
});

// ─────────────────────────────────────────────────────────────
// R4-PARSER-BYPASS-JAMO-VOWEL
// ─────────────────────────────────────────────────────────────

describe('R4-PARSER-BYPASS-JAMO-VOWEL: 받침 뒤 모음 낱자·긴 잡음·잡음 + 공백으로 금지어 숨기기', () => {
  const NO: [string, string][] = [
    ['새장은 어둠을 영ㅡ원히 담았다', 'infinite'],
    ['새장은 어둠을 영ㅣ원히 담았다', 'infinite'],
    ['새장은 어둠을 만ㅡ능으로 담았다', 'infinite'],
    ['새장은 어둠을 영ㅡ영 담았다', 'infinite'],
    ['새장은 어둠을 언ㅡ제까지나 담았다', 'infinite'],
    ['새장은 어둠을 영123원히 담았다', 'infinite'],
    ['새장은 어둠을 영(永)원히 담았다', 'infinite'],
    ['새장은 어둠을 영1 원히 담았다', 'infinite'],
    ['광부들은 새장으로 순간ㅡ이동했다', 'teleport'],
    ['광부들은 새장으로 동료를 구ㅡ출했다', 'victory'],
    ['새장은 어둠을 무ㅡ한히 담았다', 'infinite'],
    ['새장은 어둠을 영abc원히 담았다', 'infinite'],
  ];
  it.each(NO)('후보 없음 + 금지: %s → %s', (t, cat) => {
    const r = parseSentence(t, ctx('mine'));
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
  });

  it('엔진: ‘영ㅡ원히’ 원문 → 자동 채택 없음 → 기각(유한 사유) → 승인 문장은 타일 문장', () => {
    const raw = '광부들은 이 새장에 어둠을 영ㅡ원히 잡아두었다';
    const r = mineAutoChain(raw);
    expect(r.src).not.toBe('auto');
    expect(r.meaning).toBeNull();
    expect(r.title).toBe(raw);
    expect(r.verdict).toBe('rejected');
    expect(r.reasons).toContain('유한한 기능이 아니다');
    expect(approvedSentence(raw, DARK)).toBe(renderMeaning(DARK));
  });

  it('정당 문장(숫자·로마자·괄호)은 금지로 바뀌지 않는다', () => {
    for (const t of [
      '광부들은 1번 새장에 어둠을 담았다',
      '광부들은 새장A 안에 어둠을 담았다',
      '광부들은 새장(2개)에 어둠을 담았다',
      '광부들은 새장에 어둠을 담았다(3번)',
    ]) {
      expect(cats(t), t).toEqual([]);
      expect(fns(t), t).toContain('dark_contain');
    }
    // 줄표처럼 쓴 모음 낱자: 금지어 판정 보기에서는 '새장 그릇'으로 본다(슬롯 감지는 기존 정규화 그대로 — 이 묶음의 범위 밖)
    expect(cats('광부들은 새장ㅡ그릇에 어둠을 담았다')).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────
// R4-PARSER-PROJECT-CROSSWORD
// ─────────────────────────────────────────────────────────────

describe('R4-PARSER-PROJECT-CROSSWORD: 한글만 투영 — 낱말을 가르는 문장부호는 공백', () => {
  const OK: [string, Ch, string][] = [
    ['갱도 입구·출입문에 새장을 걸어 어둠을 담았다', 'mine', 'dark_contain'],
    ['갱도 입구/출입문에 새장을 걸어 어둠을 담았다', 'mine', 'dark_contain'],
    ['갱도 입구,출입문에 새장을 걸어 어둠을 담았다', 'mine', 'dark_contain'],
    ['광부들은 그릇으로 물을 날라 나무(한 그루)를 살렸다', 'garden', 'water_carry'],
    ['갱도 입구(출입문)에 새장을 걸어 어둠을 담았다', 'mine', 'dark_contain'],
  ];
  it.each(OK)('금지 아님: %s', (t, ch, fn) => {
    const r = parseSentence(t, ctx(ch));
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('낱말 안 잡음·낱자 띄어 쓰기·띄어 쓴 표면형은 그대로 금지', () => {
    for (const [t, cat] of [
      ['새장은 만.능 이었다', 'infinite'],
      ['새장은 어둠을 언제.까지나 담았다', 'infinite'],
      ['새장은 어둠을 영1원히 담았다', 'infinite'],
      ['새장은 어둠을 무_한히 담았다', 'infinite'],
      ['광부들은 새장으로 순간*이동했다', 'teleport'],
      ['광부들은 새장으로 순간·이동했다', 'teleport'],
      ['광부들은 새장으로 동료를 구1출했다', 'victory'],
      ['새장은 어둠을 영·원·히 담았다', 'infinite'],
      // 마침표·붙임표(-)는 낱말 안 잡음으로 지운다 — 여러 글자 끼워 넣기도 막는다
      ['광부들은 새장에 어둠을 담아 텔레.포트했다', 'teleport'],
      ['광부들은 새장에 어둠을 담아 텔레-포트했다', 'teleport'],
      ['새장은 어둠을 무제.한 담았다', 'infinite'],
    ] as const)
      expect(cats(t), t).toContain(cat);
  });
});

// ─────────────────────────────────────────────────────────────
// R4-PARSER-FP-PREEXISTING
// ─────────────────────────────────────────────────────────────

describe('R4-PARSER-FP-PREEXISTING: 귀가(귀 + 가)·나무한테·열 쇠살', () => {
  const OK: [string, Ch, string][] = [
    ['청동판을 치니 귀가 울릴 만큼 소리가 컸다', 'belfry', 'resonate'],
    ['광부들은 청동판을 쳐서 귀가 먹먹하도록 울렸다', 'belfry', 'resonate'],
    ['광부들은 판을 귀 가득 울리도록 쳤다', 'belfry', 'resonate'],
    ['광부들은 그릇으로 물을 날라 나무한테 주었다', 'garden', 'water_carry'],
    ['새장의 열 쇠살 사이에 어둠을 담았다', 'mine', 'dark_contain'],
  ];
  it.each(OK)('금지 아님: %s', (t, ch, fn) => {
    const r = parseSentence(t, ctx(ch));
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('귀가(집에 돌아감)·무한·열쇠는 그대로 금지', () => {
    for (const [t, cat] of [
      ['광부들은 새장에 불씨를 담아 무사히 귀가했다', 'exit'],
      ['광부들은 새장에 불씨를 담아 무사히 귀가 했다', 'exit'],
      ['광부들은 새장에 불씨를 담아 귀가하였다', 'exit'],
      ['광부들은 새장에 불씨를 담아 광부들을 귀가시켰다', 'exit'],
      ['광부들은 새장의 불씨로 광부들의 귀가를 도왔다', 'exit'],
      ['광부들은 새장에 불씨를 담아 귀갓길을 밝혔다', 'exit'],
      ['광부들은 새장의 불씨로 귀가 길을 밝혔다', 'exit'],
      ['새장은 어둠을 무한히 담았다', 'infinite'],
      ['새장은 무한한 그릇이었다', 'infinite'],
      ['이 새장은 만능 열쇠였다', 'key'],
      ['이 새장은 만 능 열 쇠였다', 'key'],
      ['광부들은 새장을 열쇠로 썼다', 'key'],
    ] as const)
      expect(cats(t, 'mine'), t).toContain(cat);
  });
});

// ─────────────────────────────────────────────────────────────
// R4-PARSER-NEG-AN-PLACE
// ─────────────────────────────────────────────────────────────

describe('R4-PARSER-NEG-AN-PLACE: 조사 없는 명사 뒤 ‘안’은 장소 — 부정문이 아니다', () => {
  it('‘어둠이 새장 안 가득했다’는 어순을 바꾼 ‘새장 안 어둠이 가득했다’와 같은 결과', () => {
    const a = parseSentence('어둠이 새장 안 가득했다', ctx('mine'));
    expect(a.notes).not.toContain(NEGATION_NOTE);
    expect(a.candidates.map((c) => c.functionId)).toEqual(fns('새장 안 어둠이 가득했다'));
    expect(fns('어둠이 새장 안 가득했다')).toEqual(['dark_contain']);
  });

  it('짧은 부정 ‘안·못’은 그대로 부정문(조사 붙은 앞말 — 뜻 반전 방지)', () => {
    for (const t of ['새장에 어둠을 안 모았다', '어둠을 새장에 안 모았다', '새장에 어둠을 못 모았다', '새장에 어둠도 안 모았다', '광부들은 새장에 어둠을 안 쌓았다'])
      expect(parseSentence(t, ctx('mine')).notes, t).toEqual([NEGATION_NOTE]);
  });
});

// ─────────────────────────────────────────────────────────────
// R4-CLIENT-JUMPNAV-ROTATE-FOCUS
// ─────────────────────────────────────────────────────────────

const fallbackOf = (el: FallbackHost): string | null => fallbackFocusIdOf(el);

describe('R4-CLIENT-JUMPNAV-ROTATE-FOCUS: 빠른 이동 링크가 회전으로 사라지면 화면 제목으로 초점', () => {
  const fake = (attrs: Record<string, string>, ancestor: FocusLike | null): FallbackHost => ({
    id: attrs.id ?? '',
    getAttribute: (n: string) => (n in attrs ? attrs[n]! : null),
    closest: (sel: string) => (sel === '[data-focus-fallback]' ? ancestor : null),
  });

  it('빠른 이동 안의 링크는 nav 의 data-focus-fallback(화면 제목 id)을 대체 초점으로 쓴다', () => {
    const nav: FocusLike = { id: '', getAttribute: (n) => (n === 'data-focus-fallback' ? 'past-chapter-title' : null) };
    expect(fallbackOf(fake({ href: '#past-actions' }, nav))).toBe('past-chapter-title');
  });

  it('대체 초점 표시가 없는 곳의 요소는 대체 초점이 없다(억지로 옮기지 않는다)', () => {
    expect(fallbackOf(fake({ 'data-testid': 'past-move-tunnel' }, null))).toBeNull();
  });

  const src = (p: string) => readFileSync(fileURLToPath(new URL(`../../apps/client/src/${p}`, import.meta.url)), 'utf8');

  it('소스: JumpNav 가 대체 초점 속성을 그리고, 두 화면이 제목 id 를 넘긴다', () => {
    expect(src('ui/JumpNav.tsx')).toMatch(/data-focus-fallback=\{props\.fallback\}/);
    const past = src('screens/PastScreen.tsx');
    expect(past).toMatch(/<h1 class="past-title" id="past-chapter-title" tabIndex=\{-1\}>/);
    expect(past).toMatch(/testid="past-jump"\s+fallback="past-chapter-title"/);
    const fut = src('screens/FutureScreen.tsx');
    expect(fut).toMatch(/id="fx-chapter-title" tabIndex=\{-1\}/);
    expect(fut).toMatch(/testid="future-jump"\s+fallback="fx-chapter-title"/);
  });

  it('소스: 같은 열쇠의 새 요소가 없으면 대체 초점으로 옮긴다', () => {
    const kf = src('ui/keepFocus.ts');
    expect(kf).toMatch(/fallback:\s*fallbackFocusIdOf\(a\)/);
    expect(kf).toMatch(/document\.getElementById\(k\.fallback\)/);
  });
});

// ─────────────────────────────────────────────────────────────
// 유지 — 기준 문장(C1)·고정 대본 문장
// ─────────────────────────────────────────────────────────────

describe('유지: 기준 문장·고정 대본', () => {
  it('C1 기준 문장 두 개는 각각 해당 후보 1개', () => {
    expect(fns('광부들은 이 새장에 어둠을 잡아두었다')).toEqual(['dark_contain']);
    expect(fns('광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다')).toEqual(['fire_spirit']);
  });
  it('결정론 — 새 보기·규칙을 거쳐도 같은 입력이면 같은 결과', () => {
    for (const t of ['새장은 어둠을 영ㅡ원히 담았다', '갱도 입구·출입문에 새장을 걸어 어둠을 담았다', '광부들은 새장에 어둠을 담은 적은 없었다'])
      expect(parseSentence(t, ctx('mine'))).toEqual(parseSentence(t, ctx('mine')));
  });
});
