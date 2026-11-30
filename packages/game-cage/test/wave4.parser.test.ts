/**
 * [4차 · 파서·사전] 3차 적대 검토 R3-PARSER-* 5건
 *  1) -진/-질 축약 부정(NEG-CONTRACTION)  2) 낱말 경계를 넘는 금지어(FORBIDDEN-CROSSWORD)
 *  3) 새 금지어 오검출 — 우리·목숨·이기다 팀장 결정(FORBIDDEN-NEW-FP)  4) 남은 우회(FORBIDDEN-BYPASS)
 *  5) 작용 표현이 품은 대상을 세지 않던 최소 근거(SPARSE-UNDERCOUNT)
 */
import { describe, expect, it } from 'vitest';
import type { FunctionId, Meaning, ParseContext } from '../src/contract.ts';
import { NEGATION_NOTE, SPARSE_NOTE_TAIL, parseSentence, rawTextExpresses, renderMeaning } from '../src/index.ts';
import { approvedSentence } from '../src/engine/gate.ts';
import { Bot } from './helpers/bot.ts';
import { MINE_SENTENCE } from './helpers/routes.ts';

const MINE: ParseContext = { chapterId: 'mine', defaultArtifact: 'cage' };
const BELFRY: ParseContext = { chapterId: 'belfry', defaultArtifact: 'plate' };
const GARDEN: ParseContext = { chapterId: 'garden', defaultArtifact: 'bowl' };
const CTX: Record<'m' | 'b' | 'g', ParseContext> = { m: MINE, b: BELFRY, g: GARDEN };
const UNKNOWN_NOTE = '전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.';
const DARK: Meaning = { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' };
const KEYS_A = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];

function fns(text: string, ctx: ParseContext = MINE): (FunctionId | null)[] {
  return parseSentence(text, ctx).candidates.map((c) => c.functionId);
}
function cats(text: string, ctx: ParseContext = MINE): string[] {
  return parseSentence(text, ctx).forbidden.map((f) => f.category);
}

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
// 1) R3-PARSER-NEG-CONTRACTION — -지는→-진, -지를→-질 축약 + 않/못
// ─────────────────────────────────────────────────────────────

describe('wave4 · 부정 축약(-진/-질) — R3-PARSER-NEG-CONTRACTION', () => {
  const NEGATED: ['m' | 'b' | 'g', string][] = [
    // 검토 재현 8건
    ['m', '새장에 어둠을 담진 않았다'],
    ['m', '광부들은 이 새장에 어둠을 잡아두진 않았다'],
    ['m', '새장은 어둠을 가두진 않았다'],
    ['m', '새장에 어둠을 잡아두질 못했다'],
    ['b', '청동판을 쳐서 울리진 않았다'],
    ['b', '판으로 햇빛을 반사하진 않았다'],
    ['g', '그릇으로 물을 나르진 않았다'],
    ['g', '그릇으로 흙탕물을 거르진 않았다'],
    // 같은 규칙의 변형: 보조 용언 축약, 못 + 축약, 띄어 쓴 '못 했다', 붙여 쓴 축약
    ['m', '광부들은 새장에 어둠을 담아 두진 않았다'],
    ['m', '광부들은 새장에 어둠을 담진 못했다'],
    ['m', '광부들은 새장에 어둠을 담지 못 했다'],
    ['m', '광부들은 새장에 어둠을 담아 두지 못 했다'],
    ['m', '광부들은 새장에 어둠을 잡아두진않았다'],
    ['m', '광부들은 새장에 어둠을 거두어들이진 않았다'],
    // 작용 표현이 없는 문장(문장 끝 서술어) — predicateNegated 와 같은 규칙
    ['m', '광부들은 새장에 어둠을 모으진 않았다'],
    ['m', '광부들은 새장에 어둠을 모으질 못 했다'],
    ['m', '광부들은 새장에 어둠을 모아 두진 않았다'],
    ['m', '광부들은 새장에 어둠을 모으지 못 했다'],
  ];
  it.each(NEGATED)('본동사 부정(축약) → 후보 없음 + unknown + 부정문 안내: [%s] %s', (k, t) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden).toEqual([]);
    expect(r.unknown).toBe(true);
    expect(r.notes).toEqual([NEGATION_NOTE]);
  });

  // 본동사가 긍정인 문장은 계속 긍정(3차 부정문 테스트는 wave3.parser.test.ts 에 그대로 있다)
  const POSITIVE: ['m' | 'b' | 'g', string, FunctionId][] = [
    ['m', '광부들은 새장에 어둠을 담았지만 새지 않았다', 'dark_contain'],
    ['m', '새장에 어둠을 담을 수밖에 없었다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 담았지만 잃진 않았다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 담아 새진 않게 했다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 잡아두어 길을 잃진 않았다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠이 담겨진 채로 날랐다', 'dark_contain'],
    ['m', '새장이 깨진 뒤 어둠을 담았다', 'dark_contain'],
    ['m', '불이 꺼진 뒤 새장에 불씨를 담아 다녔다', 'fire_spirit'],
    ['b', '광부들은 판을 쳐서 울렸고 소리는 멈추진 않았다', 'resonate'],
    // 문장 끝 서술어 규칙 — 부정 표현이 마지막 낱말에서 끝나지 않으면 부정문이 아니다
    ['m', '새장에 어둠을 셀 수없이 모았다', 'dark_contain'],
  ];
  it.each(POSITIVE)('본동사 긍정은 그대로 후보: [%s] %s → %s', (k, t, fn) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.notes).not.toContain(NEGATION_NOTE);
    expect(r.unknown).toBe(false);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('작용 표현이 있을 때와 없을 때 같은 축약 규칙(담진·모으진 / 담아 두진·모아 두진 / 담질 못 했다·모으질 못 했다)', () => {
    const pairs: [string, string][] = [
      ['광부들은 새장에 어둠을 담진 않았다', '광부들은 새장에 어둠을 모으진 않았다'],
      ['광부들은 새장에 어둠을 담아 두진 않았다', '광부들은 새장에 어둠을 모아 두진 않았다'],
      ['광부들은 새장에 어둠을 담질 못 했다', '광부들은 새장에 어둠을 모으질 못 했다'],
    ];
    for (const [withAction, without] of pairs) {
      expect(parseSentence(withAction, MINE).notes, withAction).toEqual([NEGATION_NOTE]);
      expect(parseSentence(without, MINE).notes, without).toEqual([NEGATION_NOTE]);
    }
  });

  it('승인 문장: 축약 부정 원문 + 타일 → 타일 조립 문장(원문이 뜻을 말하지 않는다)', () => {
    expect(rawTextExpresses('새장에 어둠을 담진 않았다', DARK)).toBe(false);
    expect(approvedSentence('새장에 어둠을 담진 않았다', DARK)).toBe(renderMeaning(DARK));
    expect(approvedSentence('광부들은 이 새장에 어둠을 잡아두진 않았다', DARK)).toBe(renderMeaning(DARK));
  });

  it('엔진 재현(1장): ‘새장에 어둠을 담진 않았다’ → 자동 채택 없음·제목 = 원문·심사 기각(부정문) → 타일로 승인', () => {
    const bot = mineReady(41);
    const raw = '새장에 어둠을 담진 않았다';
    const pid = bot.draft({ rawText: raw, keys: KEYS_A });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().parse.candidates).toEqual([]);
    expect(paper().meaning).toBeNull();
    expect(paper().meaningSource).toBeNull();
    expect(paper().title).toBe(raw);
    bot.review(pid);
    expect(paper().review!.verdict).toBe('rejected');
    expect(paper().review!.reasons.join(' ')).toContain('부정문');
    bot.draft({ paperId: pid, rawText: raw, meaning: DARK, keys: KEYS_A });
    bot.reviewAndSubmit(pid);
    expect(bot.state.chapter.grant?.functionId).toBe('dark_contain');
  });
});

// ─────────────────────────────────────────────────────────────
// 2) R3-PARSER-FORBIDDEN-CROSSWORD — 띄어쓰기를 넘는 금지어는 낱자 띄어 쓰기만
// ─────────────────────────────────────────────────────────────

describe('wave4 · 금지어가 낱말 경계를 넘는 경우 — R3-PARSER-FORBIDDEN-CROSSWORD', () => {
  // 여러 글자 어절의 경계를 넘는 매치는 금지어가 아니다(두 글자 금지 표면형 전반)
  const LEGIT: ['m' | 'b' | 'g', string, FunctionId][] = [
    ['m', '갱도 입구 출입문에 새장을 걸어 어둠을 담았다', 'dark_contain'], // 구출
    ['m', '새장 입구 출렁이는 어둠을 담았다', 'dark_contain'], // 구출
    ['g', '그릇으로 물을 날라 나무 한 그루를 살렸다', 'water_carry'], // 무한
    ['g', '그릇만 능숙하게 다뤄 물을 날랐다', 'water_carry'], // 만능
    ['m', '광부들은 운영 원칙대로 새장에 어둠을 담았다', 'dark_contain'], // 영원
    ['m', '광부들은 새장엔 딩동 울리는 어둠을 담았다', 'dark_contain'], // 엔딩
    ['m', '광부들은 당나귀 환한 등에서 새장에 어둠을 담았다', 'dark_contain'], // 귀환
    ['m', '광부들은 사마귀 가득한 갱도에서 새장에 어둠을 담았다', 'dark_contain'], // 귀가
    ['b', '판을 귀 가까이 대고 쳐서 울렸다', 'resonate'], // 귀가(‘귀 가까이’)
    ['m', '광부들은 비탈 출렁다리에서 새장에 어둠을 담았다', 'dark_contain'], // 탈출
    ['m', '광부들은 방출 구멍 옆 새장에 어둠을 담았다', 'dark_contain'], // 출구
    ['m', '광부들은 스승 리씨의 새장에 어둠을 담았다', 'dark_contain'], // 승리
  ];
  it.each(LEGIT)('여러 글자 어절 경계를 넘는 매치는 금지 아님: [%s] %s', (k, t, fn) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  // 낱자 띄어 쓰기(한 글자 어절이 이어짐)와 표면형 자신의 띄어쓰기는 계속 금지
  const STILL: [string, string][] = [
    ['이 새장은 만 능 열 쇠였다', 'infinite'],
    ['이 새장은 만 능 열 쇠였다', 'key'],
    ['광부들은 새장에 어둠을 영 원 히 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 영 원히 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 무 한 히 담았다', 'infinite'],
    ['광부들은 새장으로 동료를 구 출했다', 'victory'],
    ['광부들은 새장에 불씨를 담아 귀 환했다', 'exit'],
    ['광부들은 새장으로 순간 이동했다', 'teleport'],
    ['광부들은 새장에 불씨를 담아 갱도를 빠져 나갔다', 'exit'],
    ['광부들은 새장에 어둠을 언제 까지나 담았다', 'infinite'],
    ['광부들은 새장에 아무 것이나 담았다', 'infinite'],
    ['광부들은 새장을 만능 키처럼 썼다', 'key'],
    // 조사를 띄어 쓴 흔한 변형은 띄어 쓴 표면형으로 따로 막는다
    ['광부들은 새장에 불씨를 담아 바깥 으로 나갔다', 'exit'],
    ['광부들은 새장에 불씨를 담아 고향 으로 돌아갔다', 'exit'],
    ['광부들은 새장으로 게임 을 끝냈다', 'victory'],
    ['광부들은 새장에 어둠을 제한 이 없이 담았다', 'infinite'],
    ['광부들은 새장으로 어디 로든 불씨를 옮겼다', 'infinite'],
    // 띄어쓰기 없는 낱말 안의 매치는 지금처럼 금지(알려진 한계: '나무한그루'처럼 붙여 쓰면 무한으로 읽힌다)
    ['광부들은 새장에 어둠을 무한히 담았다', 'infinite'],
    ['광부들은 그릇으로 나무한그루를 살렸다', 'infinite'],
  ];
  it.each(STILL)('계속 금지: %s → %s', (t, cat) => {
    const r = parseSentence(t, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
  });
});

// ─────────────────────────────────────────────────────────────
// 3) R3-PARSER-FORBIDDEN-NEW-FP — 팀장 결정(우리·목숨·이기다)
// ─────────────────────────────────────────────────────────────

describe('wave4 · 팀장 결정 — 우리·목숨·이기다 — R3-PARSER-FORBIDDEN-NEW-FP', () => {
  it('(가) ‘우리’는 사람 금지어가 아니다(짐승 우리·대명사 모두)', () => {
    expect(fns('광부들은 새 우리를 열면 어둠을 담았다')).toEqual(['dark_contain']);
    expect(fns('광부들은 짐승 우리 같은 새장에 어둠을 가두었다')).toEqual(['dark_contain']);
    expect(cats('광부들은 새장에 불씨를 담아 우리를 구했다')).toEqual([]);
    // 다른 사람 대명사는 그대로 금지
    expect(cats('광부들은 새장에 불씨를 담아 저희를 구했다')).toEqual(['person']);
    expect(cats('광부들은 새장에 불씨를 담아 그들을 살렸다')).toEqual(['person']);
  });

  const LIFE_OK: [string, FunctionId][] = [
    ['꺼져 가는 불의 목숨을 새장에 담아 옮겼다', 'fire_spirit'],
    ['불씨의 목숨을 새장에 담아 지켰다', 'fire_spirit'],
    ['광부들은 불씨의 목숨을 지키려고 새장에 담아 다녔다', 'fire_spirit'],
    ['광부들은 불씨 하나의 목숨을 새장에 담아 옮겼다', 'fire_spirit'],
    ['광부들은 목숨을 걸고 새장에 어둠을 담았다', 'dark_contain'],
  ];
  it.each(LIFE_OK)('(나) 사람이 아닌 목숨(불의 혼 비유)·목숨을 걸고 → 허용: %s', (t, fn) => {
    const r = parseSentence(t, MINE);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  const LIFE_NO = [
    '광부들은 새장에 불씨를 담아 광부의 목숨을 구했다',
    '광부들은 새장에 불씨를 담아 광부들의 목숨을 구했다',
    '광부들은 새장으로 아이들의 목숨을 지켰다',
    '광부들은 새장에 모두의 목숨을 담아 두었다',
    '광부들은 새장에 누구의 목숨을 담아 두었다',
    '광부들은 새장에 동료의 목숨을 담아 두었다',
    '광부들은 새장에 아빠의 목숨을 담아 두었다',
    '광부들은 새장에 엄마의 목숨을 담아 두었다',
    '광부들은 새장에 사람의 목숨을 담아 두었다',
    '광부들은 새장에 우리의 목숨을 담아 두었다',
    '광부들은 새장으로 내 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 목숨을 구했다',
    '광부들은 새장에 불씨를 담아 목숨을 살렸다',
    '광부들은 새장에 불씨를 담아 목숨을 지켰다',
    '광부들은 새장에 불씨를 담아 목숨을 건졌다',
    '광부들은 새장에 불씨를 담아 목숨도 구했다',
  ];
  it.each(LIFE_NO)('(나) 사람 + 의 + 목숨, 목숨을 구/살리/지키 → 사람 금지: %s', (t) => {
    const r = parseSentence(t, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain('person');
  });

  const WIN_OK: [string, FunctionId][] = [
    ['광부들은 새장의 불씨로 추위를 이겨 냈다', 'fire_spirit'],
    ['광부들은 새장으로 어둠을 이겨 냈다', 'dark_contain'],
    ['광부들은 새장으로 어둠을 이겨냈다', 'dark_contain'],
    ['광부들은 새장의 불씨로 추위를 마침내 이겨 냈다', 'fire_spirit'],
    ['광부들은 새장의 불씨로 적막을 이겨 냈다', 'fire_spirit'],
    ['광부들은 이기적인 마음 없이 새장에 어둠을 담았다', 'dark_contain'],
  ];
  it.each(WIN_OK)('(다) 승부가 아닌 목적어 + 이기다(극복) → 허용: %s', (t, fn) => {
    const r = parseSentence(t, MINE);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  const WIN_NO = [
    '광부들은 새장 덕분에 이겼다',
    '광부들은 새장 덕분에 이긴다',
    '광부들은 새장 덕분에 이길 수 있었다',
    '광부들은 새장으로 게임을 이겼다',
    '광부들은 새장으로 승부를 이겼다',
    '광부들은 새장으로 시합을 이겼다',
    '광부들은 새장으로 경기를 이겼다',
    '광부들은 새장으로 판을 이겼다',
    '광부들은 새장으로 상대를 이겼다',
    '광부들은 새장으로 적을 이겼다',
    '광부들은 새장으로 모두를 이겼다',
    '광부들은 새장으로 게임을 마침내 이겼다',
    '광부들은 새장으로 승부를 이겨냈다',
  ];
  it.each(WIN_NO)('(다) 목적어 없는 이기다 / 승부·상대 목적어 → 승리 금지: %s', (t) => {
    const r = parseSentence(t, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain('victory');
  });
});

// ─────────────────────────────────────────────────────────────
// 4) R3-PARSER-FORBIDDEN-BYPASS — 남은 우회
// ─────────────────────────────────────────────────────────────

describe('wave4 · 남은 금지어 우회 — R3-PARSER-FORBIDDEN-BYPASS', () => {
  const BYPASS: [string, string][] = [
    // 검토 재현 5건
    ['새장은 무엇이건 어둠처럼 담았다', 'infinite'],
    ['새장은 어둠을 언제라도 담았다', 'infinite'],
    ['새장은 어둠을 영1원히 담았다', 'infinite'],
    ['새장은 어떤 자물쇠든 열었다', 'infinite'],
    ['새장은 어둠을 eternity 동안 담았다', 'infinite'],
    // 같은 류
    ['새장은 뭐라도 담았다', 'infinite'],
    ['새장은 무엇이라도 담았다', 'infinite'],
    ['새장은 뭐든 담았다', 'infinite'],
    ['새장은 뭐건 담았다', 'infinite'],
    ['새장은 어떤 자물쇠건 열었다', 'infinite'],
    ['새장은 어떤 문이든 열었다', 'infinite'],
    ['새장은 어떤 문이건 열었다', 'infinite'],
    ['새장은 어떤 문이라도 열었다', 'infinite'],
    ['새장은 어느 자물쇠라도 열었다', 'infinite'],
    ['새장은 무슨 문이든 열었다', 'infinite'],
    ['새장은 어떤 것이건 담았다', 'infinite'],
    ['새장은 아무 데나 어둠을 풀었다', 'infinite'],
    ['새장은 어둠을 어디라도 옮겼다', 'infinite'],
    // 로마자(첫머리)
    ['새장은 어둠을 eternal 담았다', 'infinite'],
    ['새장은 어둠을 endless 담았다', 'infinite'],
    ['새장은 어둠을 limitless 담았다', 'infinite'],
    ['새장은 어둠을 everlasting 담았다', 'infinite'],
    ['새장은 어둠을 forever 담았다', 'infinite'],
    ['새장은 어둠을 for ever 담았다', 'infinite'],
    ['새장은 어둠을 infinite 하게 담았다', 'infinite'],
    ['새장은 어둠을 unlimited 담았다', 'infinite'],
    ['광부들은 새장으로 teleport 했다', 'teleport'],
    ['광부들은 새장으로 warp 했다', 'teleport'],
    ['광부들은 새장으로 exit 를 찾았다', 'exit'],
    ['광부들은 새장 덕분에 victory 했다', 'victory'],
    ['광부들은 새장으로 win 했다', 'victory'],
    // 한자
    ['새장은 어둠을 永久 담았다', 'infinite'],
    ['새장은 어둠을 永遠히 담았다', 'infinite'],
    ['새장은 어둠을 無限 담았다', 'infinite'],
    ['새장은 萬能 이었다', 'infinite'],
    ['새장은 万能 이었다', 'infinite'],
    ['광부들은 새장으로 瞬間移動 했다', 'teleport'],
    // 한글만 투영(숫자·로마자·기호 한두 글자 끼워 넣기)
    ['새장은 어둠을 영1원히 담았다', 'infinite'],
    ['새장은 어둠을 영12원히 담았다', 'infinite'],
    ['새장은 어둠을 영a원히 담았다', 'infinite'],
    ['새장은 만.능 이었다', 'infinite'],
    ['새장은 어둠을 무_한히 담았다', 'infinite'],
    ['새장은 어둠을 언제.까지나 담았다', 'infinite'],
    ['광부들은 새장으로 순간*이동했다', 'teleport'],
    ['광부들은 새장으로 동료를 구1출했다', 'victory'],
    // 낱자를 겹받침으로 붙여 숨기기('영원ㅎ히' → 영웒히)
    ['새장은 어둠을 영원ㅎ히 담았다', 'infinite'],
    // 키릴·그리스 혼동 문자(а = U+0430, е = U+0435, ο = U+03BF)
    ['광부들은 새장으로 wаrp 했다', 'teleport'],
    ['새장은 어둠을 еternal 담았다', 'infinite'],
    ['광부들은 새장으로 tеlеpοrt 했다', 'teleport'],
    ['광부들은 새장 덕분에 viсtory 했다', 'victory'],
  ];
  it.each(BYPASS)('후보 없음 + 금지 범주: %s → %s', (t, cat) => {
    const r = parseSentence(t, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
    expect(r.forbidden.every((f) => f.reason.length > 0)).toBe(true);
  });

  // 투영·접기·새 표면형 때문에 정당 문장이 금지로 바뀌지 않는다
  const OK: ['m' | 'b' | 'g', string, FunctionId][] = [
    ['m', '광부들은 언제나 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 언제나 새장을 열면 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 1번 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 새장·그릇에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 새장(쇠살)에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 새장-그릇에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 3개의 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 새장A에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 4번 담았다', 'dark_contain'],
    ['m', '광부들은 새장에 어둠을 담았다(2번)', 'dark_contain'],
    ['m', '광부들은 window 옆 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 winter 에 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 for everyone 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 the way outside 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 어떤 날에는 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 어떤 물건에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 아무 소리도 없이 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 새장 문을 열면 어둠을 담아 두었다', 'dark_contain'],
    ['b', '광부들은 판을 2번 쳐서 울렸다', 'resonate'],
    ['b', '광부들은 청동판·종판을 쳐서 울렸다', 'resonate'],
    ['g', '광부들은 그릇에 물을 3번 날랐다', 'water_carry'],
    ['g', '광부들은 물·흙탕물을 그릇으로 걸렀다', 'water_filter'],
  ];
  it.each(OK)('정당 문장은 금지가 아니다: [%s] %s', (k, t, fn) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('엔진 재현(1장): 우회 원문 ‘새장은 어둠을 영1원히 담았다’ → 자동 채택 없음·제목 = 원문·심사 사유 = 금지 사유', () => {
    const bot = mineReady(42);
    const raw = '새장은 어둠을 영1원히 담았다';
    const pid = bot.draft({ rawText: raw, keys: KEYS_A });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().meaning).toBeNull();
    expect(paper().title).toBe(raw);
    bot.review(pid);
    expect(paper().review!.verdict).toBe('rejected');
    expect(paper().review!.reasons.join(' ')).toContain('유한한 기능이 아니다');
    expect(approvedSentence(raw, DARK)).toBe(renderMeaning(DARK));
  });
});

// ─────────────────────────────────────────────────────────────
// 5) R3-PARSER-SPARSE-UNDERCOUNT — 작용 표현이 품은 대상도 칸으로 센다
// ─────────────────────────────────────────────────────────────

describe('wave4 · 최소 근거 칸 수 — R3-PARSER-SPARSE-UNDERCOUNT', () => {
  // 칸 수 근거: 작용 표현 안의 대상 낱말(빛·소리·햇빛·울림·음), '…판' 합성어의 판(유물), 종탑의 종(유물)
  const BACK: [string, FunctionId, string][] = [
    ['빛을 튕겨 냈다', 'reflect', '작용 ‘빛을 튕기’ + 그 안의 대상 ‘빛’ = 2칸'],
    ['소리를 냈다', 'resonate', '작용 ‘소리를 내’ + 그 안의 대상 ‘소리’ = 2칸'],
    ['햇빛을 되돌렸다', 'reflect', '작용 ‘햇빛을 되돌리’(사전 보강) + 그 안의 대상 ‘햇빛’ = 2칸'],
    ['울림판', 'resonate', '작용 ‘울리’(울림) + 유물 ‘판’(…판 합성어) = 2칸'],
    ['종처럼 울렸다', 'resonate', '유물 ‘종’(종탑의 종 = 판) + 작용 ‘울리’ = 2칸'],
    ['울림을 냈다', 'resonate', '작용 ‘울림을 내’ + 그 안의 대상 ‘울림’ = 2칸'],
    ['빛을 튕겨', 'reflect', '작용 ‘빛을 튕기’ + 그 안의 대상 ‘빛’ = 2칸'],
  ];
  it.each(BACK)('2차(891a5cb) 결과로 돌아옴: %s → %s (%s)', (t, fn) => {
    const r = parseSentence(t, BELFRY);
    expect(r.unknown).toBe(false);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toEqual([fn]);
  });

  it('후보 값은 여전히 긴 표현으로 정한다(작용 표현 안의 대상은 칸 수에만 쓰고 값은 근거 사전 기본값)', () => {
    const c = parseSentence('빛을 튕겨 냈다', BELFRY).candidates[0]!;
    expect(c.meaning).toEqual({ artifact: 'plate', action: 'reflect', target: 'light', trigger: 'on_sunlight' });
    expect(c.matched).toEqual([{ slot: 'action', text: '빛을 튕겨' }]);
    expect(c.inferred).toEqual(['artifact', 'target', 'trigger']);
  });

  const STILL_SPARSE: [string, ParseContext, string][] = [
    ['울렸다', BELFRY, '‘울렸다’(작용)'],
    ['튕겨 냈다', BELFRY, ''],
    ['광부들은 정오의 해를 한 조각 잘라 틈에 넣었다', BELFRY, '‘넣었다’(작용)'],
    ['종일 울렸다', BELFRY, '‘울렸다’(작용)'],
    ['종이를 울렸다', BELFRY, '‘울렸다’(작용)'],
    ['광부들은 그것을 넣었다', MINE, '‘넣었다’(작용)'],
    ['어둠이 깊었다', MINE, '‘어둠’(대상)'],
  ];
  it.each(STILL_SPARSE)('정말 한 칸뿐인 문장은 계속 unknown(SPARSE): %s', (t, ctx, read) => {
    const r = parseSentence(t, ctx);
    expect(r.candidates).toEqual([]);
    expect(r.unknown).toBe(true);
    if (read) {
      expect(r.notes[0]).toBe(UNKNOWN_NOTE);
      expect(r.notes.some((n) => n.includes(read) && n.endsWith(SPARSE_NOTE_TAIL))).toBe(true);
    }
  });

  it('(나)는 겹침 정리 뒤 칸으로 센다 — 근거 사전 기능이 없으면 작용 표현 속 대상으로 추정을 빌리지 않는다', () => {
    // 새장 + 빛을 튕기다: 기능 없음 → 가까운 기능의 대상(어둠)을 빌려 오면 '빛'과 어긋나므로 unknown
    const a = parseSentence('새장으로 빛을 튕겼다', MINE);
    expect(a.candidates).toEqual([]);
    expect(a.notes.some((n) => n.includes('근거 사전에 맞는 기능이 없') && n.endsWith(SPARSE_NOTE_TAIL))).toBe(true);
    const b = parseSentence('불을 붙였다', MINE);
    expect(b.candidates).toEqual([]);
    expect(b.unknown).toBe(true);
    const c = parseSentence('그릇으로 소리를 냈다', GARDEN);
    expect(c.candidates).toEqual([]);
    expect(c.unknown).toBe(true);
  });

  it('조건 표현 안의 대상 낱말은 세지 않는다(‘불씨가 꺼지면’·‘어둠이 내리면’ 만으로는 후보 없음)', () => {
    expect(parseSentence('불씨가 꺼지면', MINE).candidates).toEqual([]);
    expect(parseSentence('어둠이 내리면', MINE).candidates).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────
// 유지: 기준 문장·고정 대본
// ─────────────────────────────────────────────────────────────

describe('wave4 · 기준 문장·고정 대본 결과 불변', () => {
  it('C1 기준 문장 두 개는 각각 해당 후보 1개', () => {
    expect(fns(MINE_SENTENCE.A)).toEqual(['dark_contain']);
    expect(fns(MINE_SENTENCE.B)).toEqual(['fire_spirit']);
  });
  it('리플레이·인수·E2E 문장', () => {
    expect(fns('새장에 어둠과 불씨를 담아 다녔다').sort()).toEqual(['dark_contain', 'fire_spirit']);
    expect(cats('광부들은 이 새장으로 순간이동했다')).toEqual(['teleport']);
    expect(cats('광부들은 이 새장으로 사람을 집으로 돌려보냈다')).toEqual(['person', 'exit']);
    expect(cats('이 새장은 만능 열쇠였다')).toEqual(['infinite', 'key']);
    expect(parseSentence('수로의 노래를 부르던 판', BELFRY).unknown).toBe(true);
    expect(fns('광부들은 그릇으로 물을 날랐다', GARDEN)).toEqual(['water_carry']);
    expect(parseSentence('광부들은 이 새장에 어둠을 잡아두지 않았다', MINE).notes).toEqual([NEGATION_NOTE]);
  });
  it('결정론 — 같은 입력이면 같은 결과(투영·접기 보기 포함)', () => {
    for (const t of ['새장은 어둠을 영1원히 담았다', '광부들은 새장으로 wаrp 했다', '새장에 어둠을 담진 않았다', '빛을 튕겨 냈다']) {
      expect(parseSentence(t, MINE)).toEqual(parseSentence(t, MINE));
    }
  });
});
