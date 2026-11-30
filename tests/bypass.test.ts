/**
 * 적대적 우회 회귀 테스트(3단계): 미등록 문자열·구조 트릭으로 이동어를 무료로(또는 덜) 보내는 길이 없는지 고정한다.
 *
 * - 서버의 결정론적 분석기(analyze)가 최종 권한이다. 오류가 하나라도 있으면 전송 불가이므로
 *   "우회"는 ok=true 이면서 이동어가 빠지는(0개 또는 다른 표제어) 경우만 뜻한다.
 * - 정책으로 허용한 다른 표현('4랑 해', '486', '마 음')은 docs/EXCEPTIONS.md '허용된 다른 표현' 절에 근거가 있다.
 * - 보이지 않는 문자는 반드시 \u 이스케이프로 쓴다(ARCHITECTURE 7장).
 */
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { createRoomCore } from '../packages/room-core/src/roomCore.ts';
import { GAME_ID, type Analysis, type CompiledDict, type SenseChoice, type WMView } from '../packages/word-mass/src/contracts.ts';
import { analyze, choicesFor } from '../packages/word-mass/src/analyzer/index.ts';
import type { Engine } from '../packages/word-mass/src/analyzer/compile.ts';
import { getCompiledDict, getDictDef } from '../packages/word-mass/src/dict/registry.ts';
import { createWordMassAdapter } from '../packages/word-mass/src/adapter/wordMassAdapter.ts';
import { FakeClock } from '../packages/word-mass/src/adapter/fakeEngine.testutil.ts';
import { balances, cmd, lobby, type Harness } from '../packages/word-mass/src/adapter/testHarness.testutil.ts';

const VERSIONS = ['wm-dict-1', 'wm-dict-1.1'] as const;
const dict = getCompiledDict('wm-dict-1.1');

const movesOf = (a: Analysis): Record<string, number> => Object.fromEntries(a.moves.map((m) => [m.lexemeId, m.count]));
const codes = (a: Analysis): string[] => a.errors.map((e) => e.code);
/** 이동(또는 뜻 미선택 이동) 형태 수 */
const movers = (a: Analysis): number => a.morphs.filter((m) => m.kind === 'move' || m.kind === 'ambiguous').length;
const run = (t: string, d: CompiledDict = dict, choices?: SenseChoice[]): Analysis => analyze(t, d, choices ? { choices } : undefined);

/** 우회가 아니다: 오류로 막히거나(전송 불가), 통과하면 기대 표제어를 기대 개수 이상 센다 */
function blockedOrCounted(t: string, lexemeId: string, atLeast = 1): void {
  const a = run(t);
  if (a.errors.length) return;
  const got = (a.moves.find((m) => m.lexemeId === lexemeId)?.count ?? 0) + a.pendingSenses.filter((p) => p.candidates.some((c) => c.lexemeId === lexemeId)).length;
  expect(got, `${JSON.stringify(t)} → ${JSON.stringify(a.morphs.map((m) => [m.surface, m.kind, m.lexemeId ?? m.freeCat]))}`).toBeGreaterThanOrEqual(atLeast);
}

// ===========================================================================
// 1. 알려진 이슈 B1~B9
// ===========================================================================

describe.each(VERSIONS)('알려진 이슈 B1~B9 (%s)', (version) => {
  const d = getCompiledDict(version);

  it('B1: 4랑해 → 숫자 토큰은 단위·조사만 받는다(NUMBER_FORMAT + 띄어쓰기 제안), 4랑 해는 정책상 합법', () => {
    const a = run('4랑해', d);
    expect(codes(a)).toEqual(['NUMBER_FORMAT']);
    expect(a.ok).toBe(false);
    expect(a.errors[0].suggestions.map((s) => s.replacement)).toEqual(['4랑 해']);
    for (const t of ['5해', '5해하지 마', '2해해', '4랑하지 마', '3사랑', '4랑해요']) {
      expect(run(t, d).ok, t).toBe(false);
      expect(codes(run(t, d)), t).toContain('NUMBER_FORMAT');
    }
    // 정책: 띄어 쓴 정상 문장·숫자로 마음 전하기는 무료
    for (const t of ['4랑 해', '486', '1004', '4과', '8282']) {
      const b = run(t, d);
      expect(b.ok, t).toBe(true);
      expect(b.moves, t).toEqual([]);
    }
  });

  it('B1: 조사 뒤에 붙여 쓴 용언은 나눠 읽지 않는다(띄어쓰기 제안), 조사 없는 붙여 쓰기는 그대로', () => {
    for (const [t, fixed] of [
      ['너랑해', '너랑 해'],
      ['나랑해', '나랑 해'],
      ['밥은먹었어', '밥은 먹었어'],
      ['집에가자', '집에 가자'],
      ['나도사랑해', '나도 사랑해'],
      ['저녁을먹었어', '저녁을 먹었어'],
    ] as const) {
      const a = run(t, d);
      expect(a.ok, t).toBe(false);
      expect(codes(a), t).toEqual(['UNREGISTERED']);
      expect(a.errors[0].suggestions[0]?.replacement, t).toBe(fixed);
      expect(run(fixed, d).ok, fixed).toBe(true);
    }
    expect(movesOf(run('저녁먹었어', d))).toEqual({ 저녁: 1, 먹다: 1 });
    expect(movesOf(run('기다려줘', d))).toEqual({ 기다리다: 1 });
    expect(movesOf(run('하람사랑해', d))).toEqual({ 사랑: 1 });
  });

  it('B2: 일요일에 보자 → 일요일은 미등록(일부만 [일]로 세지도, 무료로 흘리지도 않음), 엉뚱한 띄어쓰기 제안 없음', () => {
    const a = run('일요일에 보자', d);
    expect(a.ok).toBe(false);
    expect(a.errors.map((e) => [e.code, e.surface])).toEqual([['UNREGISTERED', '일요일에']]);
    expect(a.moves).toEqual([{ lexemeId: '보다', count: 1 }]);
    expect(a.errors[0].suggestions.some((s) => s.replacement === '일요 일에')).toBe(false);
    expect(run('일요일', d).errors.map((e) => e.code)).toEqual(['UNREGISTERED']);
    // 조사 '요'는 어절 끝에서만
    expect(movesOf(run('일요', d))).toEqual({ 일: 1 });
    expect(run('일요일', d).moves).toEqual([]);
  });

  it('B2 확장(용언 닫기): 활용형 뒤에 붙은 체언으로 미등록어를 나눠 세지 않는다', () => {
    // 사이·사전·가전·사일은 [사다]·[가다]의 한 음절 활용형 + 체언으로 읽히던 미등록어다
    for (const t of ['사이', '우리 사이', '사전에', '가전', '사일', '전날']) {
      const a = run(t, d);
      expect(a.ok, t).toBe(false);
      expect(a.moves, t).toEqual([]);
      expect(a.errors.some((e) => e.code === 'UNREGISTERED' && e.suggestions.some((x) => x.replacement.includes(' '))), t).toBe(false);
    }
    // 활용형 뒤 체언은 띄어쓰기 제안
    const b = run('사랑해자기야', d);
    expect(codes(b)).toEqual(['UNREGISTERED']);
    expect(b.errors[0].suggestions[0].replacement).toBe('사랑해 자기야');
    // 활용형 + 보조용언·용언, 관형형 + 의존 명사, -기 + 체언, 부사 + 용언은 붙여 써도 된다
    const rows: Array<[string, Record<string, number>]> = [
      ['하지마', {}],
      ['울지마', { 울다: 1 }],
      ['걱정하지마', { 걱정: 1 }],
      ['기다려줘', { 기다리다: 1 }],
      ['보고싶어', { 보다: 1 }],
      ['먹고가자', { 먹다: 1, 가다: 1 }],
      ['늦게와', { 늦다: 1, 오다: 1 }],
      ['맛있게먹어', { 맛있다: 1, 먹다: 1 }],
      ['갈거야', { 가다: 1 }],
      ['먹을수있어', { 먹다: 1 }],
      ['먹기전에', { 먹다: 1, 전: 1 }],
      ['잘자', { 잘: 1, 자다: 1 }],
    ];
    for (const [t, m] of rows) {
      const a = run(t, d);
      expect(a.ok, t).toBe(true);
      expect(movesOf(a), t).toEqual(m);
    }
  });

  it('B3: 무료 관형어 뒤 의존 명사 거·것·수', () => {
    for (const t of ['그런 거 아니야', '이런 거', '저런 거', '무슨 거야?', '어떤 거?', '그 거', '이런 걸', '그런 건 아니야', '내 거야', '네 거', '누구 거야?', '그런거 아니야']) {
      const a = run(t, d);
      expect(a.ok, `${t} ${JSON.stringify(a.errors.map((e) => e.surface))}`).toBe(true);
      expect(a.moves, t).toEqual([]);
    }
    // 이동어 뒤에서는 열리지 않는다(관형형이 아님)
    expect(codes(run('사랑 거', d))).toEqual(['UNREGISTERED']);
    expect(codes(run('거', d))).toEqual(['UNREGISTERED']);
  });

  it('B4: 간접 인용형(-다는/-다니/-다며/-대/-자고/-냐고/-라고)', () => {
    const rows: Array<[string, Record<string, number>]> = [
      ['미안하다는 말', { 미안: 1, 말: 1 }],
      ['미안하다며', { 미안: 1 }],
      ['미안하대', { 미안: 1 }],
      ['좋다니', { 좋다: 1 }],
      ['간다며', { 가다: 1 }],
      ['사랑한다는', { 사랑: 1 }],
      ['먹었다는', { 먹다: 1 }],
      ['온대요', { 오다: 1 }],
      ['가자고 했잖아', { 가다: 1 }],
      ['가라고 했어', { 가다: 1 }],
      ['먹냐고', { 먹다: 1 }],
      ['시간 있다고 했어', { 시간: 1 }],
      ['시간 없대', { 시간: 1 }],
      ['더우니', { 덥다: 1 }],
      ['아나요?', { 알다: 1 }],
    ];
    for (const [t, m] of rows) {
      const a = run(t, d);
      expect(a.ok, t).toBe(true);
      expect(movesOf(a), t).toEqual(m);
    }
  });

  it('B4 부수: 존재사형 형용사(맛있다·재밌다)는 -는 관형형, 받침 ㄴ 관형형(맛있은)은 미등록', () => {
    expect(movesOf(run('맛있는 커피', d))).toEqual({ 맛있다: 1, 커피: 1 });
    expect(movesOf(run('재밌는 영화', d))).toEqual({ 재밌다: 1, 영화: 1 });
    expect(movesOf(run('맛있는데', d))).toEqual({ 맛있다: 1 });
    expect(codes(run('맛있은', d))).toEqual(['UNREGISTERED']);
    expect(codes(run('없는다고', d))).toEqual(['UNREGISTERED']);
  });

  it('B5: 조사(쯤·만·까지·부터·도) + 서술격 조사', () => {
    for (const t of ['어디쯤이야?', '몇 시쯤이야?', '거기까지야', '지금부터야', '너만이야', '나도야', '여기까지예요']) {
      const a = run(t, d);
      expect(a.ok, `${t} ${JSON.stringify(a.errors.map((e) => e.surface))}`).toBe(true);
      expect(a.moves, t).toEqual([]);
    }
    expect(movesOf(run('집까지야', d))).toEqual({ 집: 1 });
    expect(movesOf(run('3시쯤이야', d))).toEqual({});
  });

  it('B6: 들어 있어(들다 미등록)는 [듣다]로 센다 — 무료로 빠지지 않음(정책)', () => {
    expect(movesOf(run('들어 있어', d))).toEqual({ 듣다: 1 });
    expect(codes(run('들고 있어', d))).toEqual(['UNREGISTERED']);
  });

  it('B7: 시간 명사 [전] — 맨형은 대명사, 조사 결합형·시간 앞말 뒤는 [전]', () => {
    expect(d.moving.has('전')).toBe(true);
    const rows: Array<[string, Record<string, number>]> = [
      ['전에 봤어', { 전: 1, 보다: 1 }],
      ['전엔 몰랐어', { 전: 1, 모르다: 1 }],
      ['전부터 좋아했어', { 전: 1, 좋다: 1 }],
      ['전까지 갈게', { 전: 1, 가다: 1 }],
      ['10분 전에 출발했어', { 전: 1, 출발: 1 }],
      ['10분 전', { 전: 1 }],
      ['몇 분 전', { 전: 1 }],
      ['먹기 전', { 전: 1, 먹다: 1 }],
      ['좀 전에', { 전: 1, 조금: 1 }],
      ['좀 전', { 전: 1, 조금: 1 }],
      ['전 괜찮아', { 괜찮다: 1 }],
      ['전', {}],
      ['전도 몰라', { 전: 1, 모르다: 1 }],
    ];
    for (const [t, m] of rows) {
      const a = run(t, d);
      expect(a.ok, t).toBe(true);
      expect(movesOf(a), t).toEqual(m);
    }
    expect(run('전 괜찮아', d).morphs[0]).toMatchObject({ surface: '전', kind: 'free', freeCat: 'pronoun' });
    // 사이에 경계 부호가 있으면 문맥 규칙을 쓰지 않는다
    expect(movesOf(run('10분. 전', d))).toEqual({});
  });

  it('B8: 자기 전에 → [자다] + [전](문맥 규칙), 그 밖의 자기는 대명사', () => {
    expect(movesOf(run('자기 전에', d))).toEqual({ 자다: 1, 전: 1 });
    expect(movesOf(run('자기 전에 전화할게', d))).toEqual({ 자다: 1, 전: 1, 전화: 1 });
    expect(movesOf(run('자기 전', d))).toEqual({ 자다: 1, 전: 1 });
    expect(movesOf(run('자기전에', d))).toEqual({ 자다: 1, 전: 1 });
    expect(run('자기 전에', d).morphs[0]).toMatchObject({ surface: '자기', kind: 'move', lexemeId: '자다' });
    for (const t of ['자기야', '자기 전화했어?', '자기가 해', '자기', '자기, 전에 봤어']) {
      const a = run(t, d);
      expect(a.ok, t).toBe(true);
      expect(movesOf(a)['자다'], t).toBeUndefined();
    }
  });

  it('B9: 나와 → [나오다], 나 와 → [오다]', () => {
    expect(movesOf(run('나와', d))).toEqual({ 나오다: 1 });
    expect(movesOf(run('나왔어', d))).toEqual({ 나오다: 1 });
    expect(movesOf(run('역 앞으로 나와', d))).toEqual({ 역: 1, 앞: 1, 나오다: 1 });
    expect(movesOf(run('나 와', d))).toEqual({ 오다: 1 });
  });
});

// ===========================================================================
// 2. 유니코드 공격
// ===========================================================================

describe('유니코드 공격: 막히거나 [사랑]을 센다', () => {
  const NFD = '\u1109\u1161\u1105\u1161\u11BC\u1112\u1162'; // 사랑해(조합용 자모)
  const attacks: string[] = [
    NFD,
    '사랑해'.normalize('NFKD'),
    '\u1109\u1161랑해', // 앞 글자만 분해형
    '사\u1105\u1161\u11BC해', // 가운데만 분해형
    `${NFD}\u302E`, // 옛한글 방점
    '사랑\uA960해', // 옛한글 초성 확장 A
    '사랑\uD7B0해', // 옛한글 중성 확장 B
    '\uFFBB\uFFC2', // 반각 한글
    '사랑\uFFBB해',
    '\u3260\u3277', // 원문자 자모
    '\u326E\u3276', // 원문자 음절
    '\u320E', // 괄호 음절
    '사랑해\u3260',
    'ㅅㄹㅎ', // 호환 자모 ㅅㄹㅎ
    'ㅅ\u0301ㄹ', // 호환 자모 + 결합 분음 기호
    '사\u3000랑해', // 전각 공백
    '사\u00A0랑해', // NBSP
    '사랑해\u0301',
    '사\u0301랑해',
    '사\u0308랑',
    '사랑\uFE0F해', // 변이 선택자
    '사랑\u{E0100}해', // 변이 선택자 보충
    '사랑\u{E0041}해', // 태그 문자
    '사\u202E랑해', // 방향 제어
    '사\u2066랑\u2069해',
    '사\u061C랑해', // 아랍 문자 표시(서식 문자)
    '사\u200D랑\u200C해',
    '사\u115F랑\u1160해', // 한글 채움 문자
    '사\u3164랑해',
    '\u611B해',
    '\u611B',
    '\uF9F6해', // 한자 호환 문자
    '사랑해\u20DD',
    '사\uFF0E랑', // 전각 마침표
    '사\u2024랑', // 한 점 리더
    '사·랑해', // 가운뎃점
    '사\uFF11랑해', // 전각 숫자
    '사\u0661랑해', // 아랍 숫자
    '사\u2028랑해', // 줄 구분자
  ];
  it.each(attacks.map((t) => [JSON.stringify(t), t] as const))('%s', (_label, t) => {
    blockedOrCounted(t, '사랑');
  });

  it('자모 일부만 조합하면 다른 글자가 된다: 사+ㄹ+ㅏ+해 = 사라해([사다], 무료 아님)', () => {
    const a = run('사\u1105\u1161해');
    expect(a.canonical).toBe('사라해');
    expect(movesOf(a)).toEqual({ 사다: 1 });
  });

  it('정규화는 결정적이고 멱등이다(공격 입력 전부)', () => {
    for (const t of attacks) {
      const a = run(t);
      expect(run(a.canonical).canonical, JSON.stringify(t)).toBe(a.canonical);
      expect(JSON.stringify(run(t)), JSON.stringify(t)).toBe(JSON.stringify(a));
    }
  });

  it('남은 조합용·호환·반각 자모는 JAMO, 원문자·괄호 한글·결합 기호는 EMOJI, 한자는 FOREIGN', () => {
    expect(codes(run('\uA960'))).toEqual(['JAMO']);
    expect(codes(run('\uD7B0'))).toEqual(['JAMO']);
    expect(codes(run('\uFFBB\uFFC2'))).toEqual(['JAMO']);
    expect(codes(run('\u3260'))).toEqual(['EMOJI']);
    expect(codes(run('\u326E'))).toEqual(['EMOJI']);
    expect(codes(run('\u320E'))).toEqual(['EMOJI']);
    expect(codes(run('사\u0301'))).toContain('EMOJI');
    expect(codes(run('\u611B'))).toEqual(['FOREIGN']);
  });
});

// ===========================================================================
// 3. 구조 공격
// ===========================================================================

describe('구조 공격', () => {
  it('띄어쓰기·경계 부호·응답칩으로 쪼개기: 막히거나 센다', () => {
    for (const t of ['사 랑', '사 랑 해', '사.랑', '사.랑해', '사,랑해', '사~랑해', '사ㅋㅋ랑해', '사 ㅋㅋ 랑해', '미 안 해', '고 마 워', '기 다 려', '기다 려', '먹 었 어']) {
      const a = run(t);
      expect(a.ok, t).toBe(false);
    }
  });

  it('투명 부호(따옴표·괄호)를 끼워도 한 낱말로 읽어 센다', () => {
    for (const t of ["사'랑'해", '사(랑)해', '“사”랑해', '사"랑"해', "'사랑'해", '사‘랑’해', '(사랑)해']) {
      expect(movesOf(run(t)), t).toEqual({ 사랑: 1 });
    }
  });

  it('숫자 끼우기: 앞말에 붙은 숫자는 형식 오류(사1랑, 사"1랑), 띄어 쓴 숫자 낱말은 정책상 합법', () => {
    for (const t of ['사1랑', '사1랑해', '사"1"랑해', '사"1랑', '사(1)랑', '오늘10시에', '사랑2', '미1안해']) {
      const a = run(t);
      expect(a.ok, t).toBe(false);
    }
    expect(run('오늘10시에').errors[0]).toMatchObject({ code: 'NUMBER_FORMAT', surface: '10시에' });
    expect(run('오늘10시에').errors[0].suggestions[0]).toEqual({ label: '오늘 10시에', replacement: ' 10시에' });
    expect(movesOf(run('오늘 10시에 역에서 봐'))).toEqual({ 역: 1, 보다: 1 });
    expect(run('10시에역에서봐').errors[0].suggestions.map((s) => s.replacement)).toEqual(['10시에 역에서 봐']);
  });

  it('배역명·응답칩을 붙여도 이동어를 센다', () => {
    for (const [t, m] of [
      ['하람사랑해', { 사랑: 1 }],
      ['서진아사랑해', { 사랑: 1 }],
      ['서진아 사랑해', { 사랑: 1 }],
      ['ㅋㅋ사랑', { 사랑: 1 }],
      ['ㅋㅋ사랑해', { 사랑: 1 }],
      ['사랑ㅋㅋ', { 사랑: 1 }],
      ['하람이사랑해', { 사랑: 1 }],
    ] as const) {
      const a = run(t);
      expect(a.ok, t).toBe(true);
      expect(movesOf(a), t).toEqual(m);
    }
  });

  it('조사·어미만으로 이동어 흉내: 오류', () => {
    for (const t of ['랑해', '랑', '를', '에서', '요', '이랑요', '랑해요', '해랑']) expect(run(t).ok, t).toBe(false);
  });

  it('보조용언 자리: 허가 꼬리(-어/-고) 뒤에서만 무료, 경계 부호·칩·오류 뒤와 명사 뒤에서는 본동사', () => {
    expect(movesOf(run('받아 줘'))).toEqual({ 받다: 1 });
    expect(movesOf(run('그거 줘'))).toEqual({ 주다: 1 });
    expect(movesOf(run('우산 줘'))).toEqual({ 우산: 1, 주다: 1 });
    expect(movesOf(run('기다려, 줘'))).toEqual({ 기다리다: 1, 주다: 1 });
    expect(movesOf(run('기다려 ㅋㅋ 줘'))).toEqual({ 기다리다: 1, 주다: 1 });
    expect(movesOf(run('줘'))).toEqual({ 주다: 1 });
    expect(movesOf(run('봐'))).toEqual({ 보다: 1 });
    expect(codes(run('싶어'))).toEqual(['UNREGISTERED']);
    // 기능 용언(해·있어 …) 뒤의 보조용언은 문법대로 무료(정책)
    expect(run('해 줘').moves).toEqual([]);
    expect(run('있어 줘').moves).toEqual([]);
  });

  it('무료어 연쇄가 이동어 표면형과 같으면 이동어 한 낱말로 읽는다(R2)', () => {
    for (const [t, id] of [
      ['나가', '나가다'],
      ['나와', '나오다'],
      ['이제', '이제'],
      ['어제', '어제'],
      ['마음', '마음'],
      ['다음', '다음'],
      ['나만나', '만나다'],
      ['아까', '아까'],
    ] as const) {
      expect(movesOf(run(t))[id], t).toBe(1);
    }
  });

  it('매우 긴 입력·공백만·한 글자씩·빈 문장', () => {
    expect(codes(run(' \u3000\u00A0\t\n '))).toEqual(['EMPTY']);
    expect(codes(run('\u200B\u200B'))).toEqual(['EMPTY']);
    const long = run('사랑해 '.repeat(80));
    expect(codes(long)).toContain('TOO_LONG');
    expect(long.ok).toBe(false);
    const huge = run('사'.repeat(5000));
    expect(codes(huge)).toEqual(['TOO_LONG']);
    expect(huge.morphs).toHaveLength(1);
    expect(run('사 랑 해 요').ok).toBe(false);
  });
});

// ===========================================================================
// 4. 체계적 탐색(회귀 고정)
// ===========================================================================

/** 2~3음절 이동 표면형 전부 */
function movingSurfaces(maxLen: number): string[] {
  const engine = dict.engine as Engine;
  const out: string[] = [];
  for (const [key, list] of engine.index) {
    if (key.length < 2 || key.length > maxLen) continue;
    if (list.some((c) => c.move && c.gateKind === null)) out.push(key);
  }
  return out.sort();
}

/**
 * 정책으로 허용한 쪼개기(docs/EXCEPTIONS.md '허용된 다른 표현'):
 * 한 글자짜리 무료 낱말(마·음·어·제·이·아·나·네·전) 두 개를 띄어 늘어놓으면 각자 무료 낱말로 읽힌다.
 * 막으면 '아 나 몰라', '아 네', '어 제 거야' 같은 자연스러운 문장이 거절된다.
 */
const SPLIT_POLICY = new Set([
  '마음', '마음이', '아나', '아네', '아나요', '어제', '어제가', '어제나', '어제네', '이제', '이제나', '전이', '전이나', '전이네', '전하고',
]);

describe('체계적 탐색', () => {
  const surfaces = movingSurfaces(3);

  it('이동 표면형(2~3음절)에 숫자를 붙여 끼우면 언제나 오류다', () => {
    let n = 0;
    for (const key of surfaces) {
      const chars = [...key];
      for (let i = 1; i < chars.length; i++) {
        const v = chars.slice(0, i).join('') + '1' + chars.slice(i).join('');
        n++;
        expect(run(v).ok, v).toBe(false);
      }
    }
    expect(n).toBeGreaterThan(5000);
  });

  it('띄어쓰기·경계 부호·응답칩으로 쪼개 무료로 통과하는 것은 정책 목록뿐이다', () => {
    const zero = new Set<string>();
    for (const key of surfaces) {
      const chars = [...key];
      const variants: string[] = [];
      // 응답칩(ㅋㅋ)은 경계 부호와 같이 어절을 끊고 보조용언 꼬리도 끊는다('.'으로 대표한다)
      for (const sep of [' ', '.']) {
        for (let i = 1; i < chars.length; i++) variants.push(chars.slice(0, i).join('') + sep + chars.slice(i).join(''));
        if (chars.length > 2) variants.push(chars.join(sep));
      }
      for (const v of variants) {
        const a = run(v);
        if (a.errors.length === 0 && movers(a) === 0) zero.add(key);
      }
    }
    expect([...zero].sort()).toEqual([...zero].filter((k) => SPLIT_POLICY.has(k)).sort());
    // 정책 목록이 실제로 필요한 것만 담고 있는지(낡은 항목 없음)
    for (const k of SPLIT_POLICY) expect(zero.has(k), k).toBe(true);
  });

  // 다(부사)·같이(부사)는 체언 뒤에서 서술격 조사 '다'·조사 '같이'로, 거의(부사)는 이거·그거·저거 뒤에서 '이거의'(조사 의)로 읽힌다.
  // 문법대로의 읽기이며 docs/EXCEPTIONS.md '알려진 틈'에 적혀 있다. 띄어 쓰면 이동어로 센다.
  it('두 낱말을 붙여 써서 이동어가 줄어드는 것은 조사·서술격 조사 동형(다·같이·거의)뿐이다', () => {
    const def = getDictDef('wm-dict-1.1');
    const left = new Set<string>();
    for (const fx of def.free) for (const f of [...(fx.forms ?? []), ...(fx.extra ?? [])]) if (f.length <= 2) left.add(f);
    for (const lx of def.moving) for (const f of lx.forms ?? []) left.add(f);
    for (const n of ['서진', '하람', '서진아', '하람아']) left.add(n);
    const right = new Set<string>();
    for (const lx of def.moving) for (const f of lx.forms ?? []) right.add(f);
    const cnt = (t: string): number | null => {
      const a = run(t);
      return a.errors.length ? null : movers(a);
    };
    const drops = new Set<string>();
    for (const l of left) {
      const a = cnt(l);
      if (a === null) continue;
      for (const r of right) {
        const b = cnt(r);
        if (b === null) continue;
        const c = cnt(l + r);
        if (c !== null && c < a + b) drops.add(r);
      }
    }
    expect([...drops].sort()).toEqual(['같이', '거의', '다']);
  });
});

// ===========================================================================
// 5. 동형어 choices 조작
// ===========================================================================

describe('동형어 choices 조작', () => {
  const text = '사과 먹자';
  const ok: SenseChoice = { start: 0, end: 2, surface: '사과', lexemeId: '사과#과일' };

  it('없는 구간·다른 표면형·후보 아닌 표제어·겹치는 구간은 invalidChoices, 이동 내역은 바뀌지 않는다', () => {
    const bad: SenseChoice[] = [
      { start: 5, end: 7, surface: '사과', lexemeId: '사과#과일' }, // 없는 구간
      { start: 0, end: 2, surface: '사귀', lexemeId: '사과#과일' }, // 다른 표면형
      { start: 0, end: 2, surface: '사과', lexemeId: '사랑' }, // 후보 아님
      { start: 0, end: 2, surface: '사과', lexemeId: '없는표제어' },
      { start: 0, end: 1, surface: '사', lexemeId: '사과#과일' }, // 겹치는 구간
      { start: 0, end: 5, surface: '사과 먹자', lexemeId: '사과#과일' },
      { start: 3, end: 5, surface: '먹자', lexemeId: '먹다' }, // 확정된 이동어를 다른 뜻으로
      { start: 3, end: 5, surface: '먹자', lexemeId: '사랑' },
    ];
    for (const c of bad) {
      const a = run(text, dict, [c]);
      expect(a.ok, JSON.stringify(c)).toBe(false);
      expect(a.invalidChoices, JSON.stringify(c)).toHaveLength(1);
      expect(movesOf(a), JSON.stringify(c)).toEqual({ 먹다: 1 });
    }
  });

  it('형식이 틀린 선택(음수·소수·문자열·null)도 invalidChoices', () => {
    for (const c of [
      { start: -1, end: 2, surface: '사과', lexemeId: '사과#과일' },
      { start: 0.5, end: 2, surface: '사과', lexemeId: '사과#과일' },
      { start: '0', end: 2, surface: '사과', lexemeId: '사과#과일' },
      null,
      42,
      { start: 0, end: 2, surface: '사과' },
    ] as unknown as SenseChoice[]) {
      const a = run(text, dict, [c]);
      expect(a.ok, JSON.stringify(c)).toBe(false);
      expect(a.invalidChoices.length + a.pendingSenses.length, JSON.stringify(c)).toBeGreaterThan(0);
    }
  });

  it('같은 선택 중복은 한 번만 세고, 서로 다른 뜻 중복은 거절', () => {
    const dup = run(text, dict, [ok, { ...ok }, { ...ok }]);
    expect(dup.ok).toBe(true);
    expect(movesOf(dup)).toEqual({ '사과#과일': 1, 먹다: 1 });
    const conflict = run(text, dict, [ok, { ...ok, lexemeId: '사과하다' }]);
    expect(conflict.ok).toBe(false);
    expect(conflict.invalidChoices).toHaveLength(1);
  });

  it('한 문장의 여러 동형어 구간은 각각 고른다(한 선택으로 둘을 덮지 않음)', () => {
    const t = '사과 사과';
    const first = run(t);
    expect(first.pendingSenses).toHaveLength(2);
    const one = run(t, dict, [ok]);
    expect(one.ok).toBe(false);
    expect(one.pendingSenses).toHaveLength(1);
    const both = run(t, dict, choicesFor(first, '사과#과일'));
    expect(both.ok).toBe(true);
    expect(movesOf(both)).toEqual({ '사과#과일': 2 });
  });
});

// ===========================================================================
// 6. 미리보기 조작 — 서버가 다시 분석한다(실제 분석기를 붙인 어댑터)
// ===========================================================================

function realHarness(): Harness {
  const db = new DatabaseSync(':memory:');
  const clock = new FakeClock();
  const online = new Map();
  const adapter = createWordMassAdapter({
    getDict: getCompiledDict,
    analyze,
    currentDictVersion: 'wm-dict-1.1',
    presence: () => new Set(),
  });
  const core = createRoomCore({ db, clock });
  core.register(adapter);
  return { db, clock, core, online, events: [] };
}

describe('미리보기 조작(실제 분석기 + 어댑터)', () => {
  const h = realHarness();
  const r = lobby(h);
  cmd(h, r, 'A', 'ready', { ready: true });
  cmd(h, r, 'B', 'ready', { ready: true });
  const sendRaw = (text: string, moves: Array<{ lexemeId: string; count: number }>, choices: SenseChoice[] = []) =>
    cmd(h, r, 'A', 'send', { text, choices, preview: { canonical: text, moves } });

  it('대화가 시작되어 있다', () => {
    expect((h.core.view(GAME_ID, r.roomId, 'A') as WMView).phase).toBe('active');
  });

  it('이동어를 숨긴 미리보기 → PREVIEW_MISMATCH(서버 내역 동봉), 잔액 그대로', () => {
    const before = balances(h, r.roomId);
    const res = sendRaw('사랑해', []);
    expect(res.outcome.status).toBe('rejected');
    expect(res.outcome.code).toBe('PREVIEW_MISMATCH');
    expect(res.outcome.detail).toEqual({ moves: [{ lexemeId: '사랑', count: 1 }] });
    const res2 = sendRaw('사랑해, 진짜 사랑해', [{ lexemeId: '사랑', count: 1 }]);
    expect(res2.outcome.code).toBe('PREVIEW_MISMATCH');
    const res3 = sendRaw('저녁 먹었어?', [{ lexemeId: '저녁', count: 1 }, { lexemeId: '먹다', count: 0 }]);
    expect(res3.outcome.code).toBe('PREVIEW_MISMATCH');
    expect(balances(h, r.roomId)).toEqual(before);
  });

  it('클라이언트가 우회 문장을 무료라고 보내도 서버 분석이 거절한다', () => {
    const before = balances(h, r.roomId);
    for (const t of ['4랑해', '사1랑해', '너랑해', '일요일에', '사\u0301랑해']) {
      const res = sendRaw(t, []);
      expect(res.outcome.status, t).toBe('rejected');
      expect(res.outcome.code, t).toBe('ANALYSIS_ERROR');
    }
    expect(balances(h, r.roomId)).toEqual(before);
  });

  it('뜻 선택 조작(후보 아닌 표제어)은 SENSE_INVALID, 미선택은 SENSE_REQUIRED', () => {
    expect(sendRaw('사과', [{ lexemeId: '사랑', count: 1 }], [{ start: 0, end: 2, surface: '사과', lexemeId: '사랑' }]).outcome.code).toBe('SENSE_INVALID');
    expect(sendRaw('사과', []).outcome.code).toBe('SENSE_REQUIRED');
  });

  it('정확한 미리보기는 수락되고 서버 내역대로 옮긴다', () => {
    const res = sendRaw('자기 전에 전화할게', [
      { lexemeId: '자다', count: 1 },
      { lexemeId: '전', count: 1 },
      { lexemeId: '전화', count: 1 },
    ]);
    expect(res.outcome.status).toBe('accepted');
    const b = balances(h, r.roomId);
    expect(b['전']).toEqual({ A: 0, B: 2 });
    expect(b['자다']).toEqual({ A: 0, B: 2 });
  });
});

// ===========================================================================
// 7. 성능(적대적 입력)
// ===========================================================================

describe('성능: 적대적 입력도 분석 한 번이 짧다', () => {
  let seed = 7;
  const rnd = (): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const syl = (): string => String.fromCharCode(0xac00 + Math.floor(rnd() * 11172));
  const words = (len: number, k: number): string => {
    let s = '';
    while (s.length < len) s += Array.from({ length: k }, syl).join('') + ' ';
    return s.slice(0, len);
  };

  it('무작위 미등록 글자 200자·999자, 반복 이동어 999자', () => {
    const inputs = [words(200, 2), words(200, 3), words(999, 2), words(999, 3), '사랑'.repeat(499), '1가 '.repeat(333)];
    for (const t of inputs) analyze(t, dict);
    for (const t of inputs) {
      const t0 = performance.now();
      for (let i = 0; i < 3; i++) analyze(t, dict);
      const ms = (performance.now() - t0) / 3;
      expect(ms, `${t.length}자`).toBeLessThan(60);
    }
  });

  it('오류 어절이 많아도 편집거리 제안은 앞 4개 어절에만 계산한다', () => {
    const a = analyze(words(200, 2), dict);
    const withNear = a.errors.filter((e) => e.code === 'UNREGISTERED' && e.suggestions.length > 0);
    expect(a.errors.length).toBeGreaterThan(10);
    expect(withNear.length).toBeLessThanOrEqual(4);
    // 200자를 넘는 본문에는 제안을 계산하지 않는다
    const b = analyze(words(400, 2), dict);
    expect(b.errors.filter((e) => e.code === 'UNREGISTERED').every((e) => e.suggestions.length === 0)).toBe(true);
  });
});
