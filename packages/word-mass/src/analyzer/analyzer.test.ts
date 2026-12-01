/**
 * 언어 엔진 단위 테스트: ARCHITECTURE 3.5 표 전부 + 추가 기대값 + 결정론·성능·우회 불가 성질.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Analysis, DictDef, MoveLine } from '../contracts.ts';
import { DICT_V1 } from '../dict/v1/index.ts';
import { CURRENT_DICT_VERSION, getCompiledDict, getDictDef, listDictVersions } from '../dict/registry.ts';
import { attachEnding, conjugate, eoForm, hadaTable, pastStem } from './conjugate.ts';
import type { Engine } from './compile.ts';
import { addJong, choseong, compose, decompose, finalClass, hasBatchim, jamoEditDistance, jongOf } from './hangul.ts';
import {
  ANALYZER_RULES_VERSION,
  analyze,
  choicesFor,
  compileDict,
  formOptions,
  freePalette,
  lexemeLabel,
  normalizeText,
} from './index.ts';
import { applyMoves, checkMoves, initialBalances, invariantViolations, type Balances } from '../ledger/pure.ts';
import { getRules } from './rules/index.ts';
import { WM_RULES_1 } from './rules/wm-rules-1.ts';

const dict = getCompiledDict('wm-dict-1');

function movesOf(a: Analysis): Record<string, number> {
  const r: Record<string, number> = {};
  for (const m of a.moves) r[m.lexemeId] = m.count;
  return r;
}

/** 형태가 canonical 전체를 빈틈없이 덮는가 */
function assertCoverage(a: Analysis): void {
  let pos = 0;
  for (const m of a.morphs) {
    expect(m.start).toBe(pos);
    expect(m.end).toBeGreaterThan(m.start);
    expect(m.surface).toBe(a.canonical.slice(m.start, m.end));
    if (m.kind === 'space') expect(m.surface).toBe(' ');
    pos = m.end;
  }
  expect(pos).toBe(a.canonical.length);
  const ids = a.moves.map((m) => m.lexemeId);
  expect(ids).toEqual([...ids].sort());
  expect(a.ok).toBe(a.errors.length === 0 && a.pendingSenses.length === 0 && a.invalidChoices.length === 0);
}

function run(text: string, choices?: Parameters<typeof analyze>[2]): Analysis {
  const a = analyze(text, dict, choices);
  assertCoverage(a);
  return a;
}

/** 뜻 선택이 필요하면 주어진 표제어로 고른 뒤 다시 분석 */
function runChoosing(text: string, lexemeId: string): Analysis {
  const a = run(text);
  if (!a.pendingSenses.length) return a;
  return run(text, { choices: choicesFor(a, lexemeId) });
}

describe('3.5 핵심 분석 기대값', () => {
  const okRows: Array<[string, Record<string, number>]> = [
    ['저녁 먹었어?', { 저녁: 1, 먹다: 1 }],
    ['응, 방금 먹었어', { 먹다: 1 }],
    ['조금만 더 기다려', { 조금: 1, 기다리다: 1 }],
    ['내가 얼마나 더 기다려야 해?', { 기다리다: 1 }],
    ['미안해', { 미안: 1 }],
    ['아직도 뭐가 미안한지 몰라?', { 아직: 1, 미안: 1, 모르다: 1 }],
    ['다 알아. 이리 와', { 다: 1, 알다: 1, 오다: 1 }],
    ['사랑해', { 사랑: 1 }],
    ['사랑해, 진짜 사랑해', { 사랑: 2 }],
    ['더 기다려', { 기다리다: 1 }],
    ['기다려', { 기다리다: 1 }],
    ['기다려야', { 기다리다: 1 }],
    ['기다렸어', { 기다리다: 1 }],
    ['미안했어', { 미안: 1 }],
    ['미안해하지 마', { 미안: 1 }],
    ['미안한지', { 미안: 1 }],
    ['사랑하지 마', { 사랑: 1 }],
    ['사랑 안 해', { 사랑: 1 }],
    ["'사랑'이라고 했어", { 사랑: 1 }],
    ['사과할게', { 사과하다: 1 }],
    ['나가', { 나가다: 1 }],
    ['고마워', { 고맙다: 1 }],
    ['싫어', { 싫다: 1 }],
    ['기다려 줘', { 기다리다: 1 }],
    ['그거 줘', { 주다: 1 }],
    ['사\u200B랑해', { 사랑: 1 }],
  ];
  for (const [text, expected] of okRows) {
    it(`${JSON.stringify(text)} → ${JSON.stringify(expected)}`, () => {
      const a = run(text);
      expect(a.errors).toEqual([]);
      expect(a.pendingSenses).toEqual([]);
      expect(a.ok).toBe(true);
      expect(movesOf(a)).toEqual(expected);
    });
  }

  it('응·방금·이리·뭐·진짜·더·만·해는 무료로 표시된다', () => {
    const a = run('응, 방금 먹었어');
    expect(a.morphs.find((m) => m.surface === '응')).toMatchObject({ kind: 'free', freeCat: 'response' });
    expect(a.morphs.find((m) => m.surface === '방금')).toMatchObject({ kind: 'free', freeCat: 'progress' });
    expect(a.morphs.find((m) => m.surface === ',')).toMatchObject({ kind: 'punct', freeCat: 'punct' });
    const b = run('조금만 더 기다려');
    expect(b.morphs.find((m) => m.surface === '만')).toMatchObject({ kind: 'free', freeCat: 'particle' });
    expect(b.morphs.find((m) => m.surface === '더')).toMatchObject({ kind: 'free', freeCat: 'progress' });
  });

  it("'사랑'이라고: 따옴표는 투명하고 punct 형태로 남는다", () => {
    const a = run("'사랑'이라고 했어");
    expect(a.morphs.map((m) => [m.surface, m.kind])).toEqual([
      ["'", 'punct'],
      ['사랑', 'move'],
      ["'", 'punct'],
      ['이라고', 'free'],
      [' ', 'space'],
      ['했어', 'free'],
    ]);
  });

  it('사과 먹자: 사과는 뜻 선택(과일/사과 행위), 먹다×1', () => {
    const a = run('사과 먹자');
    expect(a.ok).toBe(false);
    expect(movesOf(a)).toEqual({ 먹다: 1 });
    expect(a.pendingSenses).toEqual([
      {
        start: 0,
        end: 2,
        surface: '사과',
        candidates: [
          { lexemeId: '사과#과일', label: '과일' },
          { lexemeId: '사과하다', label: '사과 행위' },
        ],
      },
    ]);
    const b = run('사과 먹자', { choices: [{ start: 0, end: 2, surface: '사과', lexemeId: '사과#과일' }] });
    expect(b.ok).toBe(true);
    expect(movesOf(b)).toEqual({ '사과#과일': 1, 먹다: 1 });
    expect(b.morphs[0]).toMatchObject({ kind: 'move', lexemeId: '사과#과일', candidates: ['사과#과일', '사과하다'] });
  });

  it('꺼져: 뜻 선택(사람에게/불·전등이)', () => {
    const a = run('꺼져');
    expect(a.moves).toEqual([]);
    expect(a.pendingSenses[0].candidates.map((c) => c.label)).toEqual(['불·전등이', '사람에게']);
    const b = run('꺼져', { choices: [{ start: 0, end: 2, surface: '꺼져', lexemeId: '꺼지다#사람' }] });
    expect(b.ok).toBe(true);
    expect(movesOf(b)).toEqual({ '꺼지다#사람': 1 });
  });

  it('불이 꺼졌어: 불×1 + 꺼지다(뜻 선택)', () => {
    const a = run('불이 꺼졌어');
    expect(movesOf(a)).toEqual({ 불: 1 });
    expect(a.pendingSenses).toHaveLength(1);
    expect(a.pendingSenses[0].surface).toBe('꺼졌어');
    const b = run('불이 꺼졌어', { choices: choicesFor(a, '꺼지다#불') });
    expect(b.ok).toBe(true);
    expect(movesOf(b)).toEqual({ 불: 1, '꺼지다#불': 1 });
  });

  it('ㅅㄹㅎ → JAMO 오류(우회 불가), 초성 제안', () => {
    const a = run('ㅅㄹㅎ');
    expect(a.ok).toBe(false);
    expect(a.errors.map((e) => e.code)).toEqual(['JAMO']);
    expect(a.moves).toEqual([]);
    expect(a.errors[0].suggestions.length).toBeGreaterThan(0);
    expect(a.errors[0].suggestions.length).toBeLessThanOrEqual(3);
    expect(a.errors[0].suggestions[0].replacement).toBe('사랑해');
  });

  it('saranghae → FOREIGN, 사랑해♡ → EMOJI', () => {
    expect(run('saranghae').errors.map((e) => e.code)).toEqual(['FOREIGN']);
    const b = run('사랑해♡');
    expect(b.errors.map((e) => e.code)).toEqual(['EMOJI']);
    expect(b.ok).toBe(false);
    expect(b.errors[0].surface).toBe('♡');
  });

  it('사랑햏 → UNREGISTERED + 편집거리 제안', () => {
    const a = run('사랑햏');
    expect(a.errors.map((e) => e.code)).toEqual(['UNREGISTERED']);
    expect(a.morphs).toHaveLength(1);
    expect(a.morphs[0].kind).toBe('error');
    expect(a.errors[0].suggestions[0]).toEqual({ label: '사랑해', replacement: '사랑해', lexemeId: '사랑' });
    expect(a.moves).toEqual([]);
  });
});

describe('추가 기대값', () => {
  const okRows: Array<[string, Record<string, number>]> = [
    ['나 가', { 가다: 1 }],
    ['나가', { 나가다: 1 }],
    ['너보다', {}],
    ['보고 싶어', { 보다: 1 }],
    ['기다려 봐', { 기다리다: 1 }],
    ['좋아해', { 좋다: 1 }],
    ['싫어하지 마', { 싫다: 1 }],
    ['저녁먹었어', { 저녁: 1, 먹다: 1 }],
    ['사랑사랑', { 사랑: 2 }],
    ['ㅋㅋ', {}],
    ['서진아 고마워', { 고맙다: 1 }],
    ['10시에 역에서 봐', { 역: 1, 보다: 1 }],
    ['11:40', {}],
    ['안 먹어', { 먹다: 1 }],
    ['아니', {}],
    ['기다려줘', { 기다리다: 1 }],
    ['보고싶어', { 보다: 1 }],
    ['와 줘서 고마워', { 오다: 1, 고맙다: 1 }],
    ['친구같이', { 친구: 1 }],
    ['같이 가자', { 같이: 1, 가다: 1 }],
    ['갈 거야', { 가다: 1 }],
    ['먹을 수 있어', { 먹다: 1 }],
    ['5분만', {}],
    ['2번이나', {}],
    ['12월 25일', {}],
    ['몇 시에 봐?', { 보다: 1 }],
    ['하람이랑 서진이가', {}],
    ['잘 자', { 잘: 1, 자다: 1 }],
    ['사랑을 사랑해', { 사랑: 2 }],
    ['사과하고 싶어', { 사과하다: 1 }],
    ['기다리고 있어', { 기다리다: 1 }],
  ];
  for (const [text, expected] of okRows) {
    it(`${JSON.stringify(text)} → ${JSON.stringify(expected)}`, () => {
      const a = run(text);
      expect(a.errors).toEqual([]);
      expect(a.ok).toBe(true);
      expect(movesOf(a)).toEqual(expected);
    });
  }

  it("'보고 싶어'의 싶어는 보조용언(싫다로 읽지 않음)", () => {
    const a = run('보고 싶어');
    expect(a.morphs.find((m) => m.surface === '싶어')).toMatchObject({ kind: 'free', freeCat: 'aux' });
  });

  it("'기다려 봐'의 봐·'기다려 줘'의 줘는 보조용언(무료), 단독 줘·봐는 본동사", () => {
    expect(run('기다려 봐').morphs.find((m) => m.surface === '봐')).toMatchObject({ kind: 'free', freeCat: 'aux' });
    expect(run('기다려 줘').morphs.find((m) => m.surface === '줘')).toMatchObject({ kind: 'free', freeCat: 'aux', note: expect.stringContaining('보조용언 주다') });
    expect(movesOf(run('줘'))).toEqual({ 주다: 1 });
    expect(movesOf(run('봐'))).toEqual({ 보다: 1 });
    // 경계 부호 뒤에서는 허가가 끊긴다
    expect(movesOf(run('기다려, 줘'))).toEqual({ 기다리다: 1, 주다: 1 });
  });

  it('보조 전용 항목은 허가 자리 밖에서 분석되지 않는다', () => {
    const a = run('싶어');
    expect(a.errors.map((e) => e.code)).toEqual(['UNREGISTERED']);
  });

  it('분해형 사랑해(NFD) → 사랑×1 + NFC_COMPOSED', () => {
    const nfd = '사랑해'.normalize('NFD');
    expect(nfd).not.toBe('사랑해');
    const a = run(nfd);
    expect(a.canonical).toBe('사랑해');
    expect(a.notices).toContain('NFC_COMPOSED');
    expect(movesOf(a)).toEqual({ 사랑: 1 });
  });

  it('ㅋㅋ → 무료 칩, ㅋㅋㅋ → JAMO + ㅋㅋ 칩 제안', () => {
    const a = run('ㅋㅋ');
    expect(a.morphs).toEqual([{ start: 0, end: 2, surface: 'ㅋㅋ', kind: 'free', freeCat: 'chip', note: '응답칩' }]);
    const b = run('ㅋㅋㅋ');
    expect(b.errors.map((e) => e.code)).toEqual(['JAMO']);
    expect(b.errors[0].suggestions[0].replacement).toBe('ㅋㅋ');
    expect(run('ㅇㅇ').errors[0].suggestions[0].replacement).toBe('응');
  });

  it('서진아: 배역명 + 호격(무료)', () => {
    const a = run('서진아 고마워');
    expect(a.morphs.slice(0, 2)).toMatchObject([
      { surface: '서진', kind: 'free', freeCat: 'name' },
      { surface: '아', kind: 'free', freeCat: 'particle' },
    ]);
  });

  it('민수야 → UNREGISTERED + 배역명 안내', () => {
    const a = run('민수야');
    expect(a.errors.map((e) => e.code)).toEqual(['UNREGISTERED']);
    expect(a.errors[0].message).toContain('이름은 배역명 서진·하람만 쓸 수 있어요');
  });

  it('R7: 호격 조사는 배역명 뒤에서만(사랑아의 아는 호격 아님, 민수야 → 미등록), 배역명 잘못 결합 → NAME', () => {
    // 사랑 뒤 '아'는 호격 조사가 아니라 별개 낱말(응답 아)로만 읽힌다. [사랑]은 그대로 센다.
    const a = run('사랑아');
    expect(a.morphs.some((m) => m.freeCat === 'particle')).toBe(false);
    expect(movesOf(a)).toEqual({ 사랑: 1 });
    expect(run('민수야').errors.map((e) => e.code)).toEqual(['UNREGISTERED']);
    const b = run('서진야');
    expect(b.errors.map((e) => e.code)).toEqual(['NAME']);
    expect(b.errors[0].suggestions[0].replacement).toBe('서진아');
  });

  it('10시에 역에서 봐: 10시에는 무료 숫자, 봐는 본동사', () => {
    const a = run('10시에 역에서 봐');
    expect(a.morphs[0]).toMatchObject({ surface: '10시', kind: 'free', freeCat: 'number' });
    expect(a.morphs[1]).toMatchObject({ surface: '에', kind: 'free', freeCat: 'particle' });
  });

  it('숫자 형식: 12345·3.14.15·25:00 → NUMBER_FORMAT, 0:00·1234개 → 무료', () => {
    for (const t of ['12345', '3.14.15', '25:00', '3.14', '11:4']) {
      const a = run(t);
      expect(a.errors.map((e) => e.code), t).toEqual(['NUMBER_FORMAT']);
    }
    for (const t of ['0:00', '23:59', '1234개', '3', '10시']) expect(run(t).ok, t).toBe(true);
  });

  it('안 = 부정 부사(무료), 아니 = 응답(무료), 알다의 안·아니는 만들지 않는다(R5 예외)', () => {
    expect(run('안 먹어').morphs[0]).toMatchObject({ kind: 'free', freeCat: 'negation' });
    expect(run('아니').morphs[0]).toMatchObject({ kind: 'free', freeCat: 'response' });
    expect(run('안').moves).toEqual([]);
    expect(movesOf(run('아는 사람'))).toEqual({ 알다: 1, 사람: 1 });
  });

  it('R2: 단어 수가 적은 분해, 같으면 이동어가 많은 분해(띄어쓰기 생략 우회 방지)', () => {
    expect(movesOf(run('나만나'))).toEqual({ 만나다: 1 });
    expect(movesOf(run('그만나'))).toEqual({ 만나다: 1 });
    expect(movesOf(run('이제'))).toEqual({ 이제: 1 });
    expect(movesOf(run('어제도'))).toEqual({ 어제: 1 });
    expect(movesOf(run('마음'))).toEqual({ 마음: 1 });
  });

  it('R1: 일부만 인식되는 어절은 전체가 오류 하나(나머지를 무료로 흘리지 않음)', () => {
    const a = run('사랑햏어');
    expect(a.morphs).toHaveLength(1);
    expect(a.morphs[0].kind).toBe('error');
    expect(a.moves).toEqual([]);
  });

  it('조사만 단독 → PARTICLE_ALONE', () => {
    expect(run('를').errors.map((e) => e.code)).toEqual(['PARTICLE_ALONE']);
    expect(run('에서').errors.map((e) => e.code)).toEqual(['PARTICLE_ALONE']);
  });

  it('잘못된 뜻 선택 → invalidChoices, ok=false', () => {
    const wrongLex = run('사과 먹자', { choices: [{ start: 0, end: 2, surface: '사과', lexemeId: '저녁' }] });
    expect(wrongLex.invalidChoices).toHaveLength(1);
    expect(wrongLex.pendingSenses).toHaveLength(1);
    expect(wrongLex.ok).toBe(false);
    const wrongSpan = run('사과 먹자', {
      choices: [
        { start: 0, end: 2, surface: '사과', lexemeId: '사과#과일' },
        { start: 3, end: 5, surface: '먹자', lexemeId: '먹다' },
      ],
    });
    expect(wrongSpan.invalidChoices).toEqual([{ start: 3, end: 5, surface: '먹자', lexemeId: '먹다' }]);
    expect(wrongSpan.pendingSenses).toEqual([]);
    expect(wrongSpan.ok).toBe(false);
    const wrongSurface = run('사과 먹자', { choices: [{ start: 0, end: 2, surface: '사귀', lexemeId: '사과#과일' }] });
    expect(wrongSurface.invalidChoices).toHaveLength(1);
    const conflicting = run('사과 먹자', {
      choices: [
        { start: 0, end: 2, surface: '사과', lexemeId: '사과#과일' },
        { start: 0, end: 2, surface: '사과', lexemeId: '사과하다' },
      ],
    });
    expect(conflicting.invalidChoices).toHaveLength(1);
    expect(movesOf(conflicting)).toEqual({ '사과#과일': 1, 먹다: 1 });
  });
});

describe('정규화(3.2)·문자 부류(3.3)', () => {
  const invisible = [
    0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060, 0x2061, 0x2062, 0x2063,
    0x2064, 0x2066, 0x2067, 0x2068, 0x2069, 0xfeff, 0x00ad, 0x034f, 0x180e, 0xfe00, 0xfe0f, 0xe0000, 0xe0041, 0xe007f,
    0x115f, 0x1160, 0x3164, 0xffa0,
  ];
  it('보이지 않는 문자는 모두 제거되고 이어 붙은 글자는 그대로 분석된다(우회 불가)', () => {
    for (const cp of invisible) {
      const a = run(`사${String.fromCodePoint(cp)}랑해`);
      expect(a.canonical, cp.toString(16)).toBe('사랑해');
      expect(a.notices).toContain('INVISIBLE_REMOVED');
      expect(movesOf(a)).toEqual({ 사랑: 1 });
    }
  });

  it('공백류 연속 → 공백 하나, 앞뒤 제거 → WHITESPACE_COLLAPSED', () => {
    const a = run(' \t저녁\u00A0\u00A0먹었어?\n');
    expect(a.canonical).toBe('저녁 먹었어?');
    expect(a.notices).toEqual(['WHITESPACE_COLLAPSED']);
    expect(movesOf(a)).toEqual({ 저녁: 1, 먹다: 1 });
  });

  it('제어문자 → CONTROL, 빈 결과 → EMPTY, 길이 초과 → TOO_LONG', () => {
    expect(run('사랑\u0007해').errors.map((e) => e.code)).toContain('CONTROL');
    const e = run(' \u200B ');
    expect(e.canonical).toBe('');
    expect(e.errors.map((x) => x.code)).toEqual(['EMPTY']);
    expect(e.morphs).toEqual([]);
    const long = run('사랑해 '.repeat(60));
    expect(long.errors.map((x) => x.code)).toEqual(['TOO_LONG']);
    expect(long.ok).toBe(false);
    const huge = run('가'.repeat(5000));
    expect(huge.errors.map((x) => x.code)).toEqual(['TOO_LONG']);
    expect(huge.morphs).toHaveLength(1);
  });

  it('정규화는 멱등이다', () => {
    for (const t of ['사랑해'.normalize('NFD'), '\u1109\u200B\u1161랑', ' 저녁   먹었어 ', '사\uFEFF랑']) {
      const once = normalizeText(t).canonical;
      expect(normalizeText(once).canonical).toBe(once);
    }
  });

  it('호환 자모·반각 자모·남은 조합용 자모 → JAMO, 전각 영문·한자·가나 → FOREIGN', () => {
    expect(run('ㅅㅏㄹㅏㅇ').errors.map((e) => e.code)).toEqual(['JAMO']);
    expect(run('\uFFA1\uFFC2').errors.map((e) => e.code)).toEqual(['JAMO']);
    expect(run('\u1109\u1161\u11AF\u1105').errors.map((e) => e.code)).toContain('JAMO');
    for (const t of ['ｓａｒａｎｇ', '愛', 'あい', 'любовь']) expect(run(t).errors.map((e) => e.code), t).toEqual(['FOREIGN']);
    for (const t of ['^^', '❤\uFE0F', '-', ':']) expect(run(t).errors.map((e) => e.code), t).toEqual(['EMOJI']);
  });

  it('허용 문장부호는 무료 punct', () => {
    const a = run('. , ? ! ~ … \' " ‘ ’ “ ” ( )');
    expect(a.ok).toBe(true);
    expect(a.morphs.filter((m) => m.kind !== 'space').every((m) => m.kind === 'punct')).toBe(true);
  });
});

describe('한글 유틸', () => {
  it('분해·조합·받침', () => {
    expect(decompose('한')).toEqual({ cho: 18, jung: 0, jong: 4 });
    expect(compose(18, 0, 4)).toBe('한');
    expect(hasBatchim('밥')).toBe(true);
    expect(hasBatchim('사')).toBe(false);
    expect(jongOf('알')).toBe('ㄹ');
    expect(addJong('가', 'ㅆ')).toBe('갔');
    expect(addJong('하', 'ㄴ')).toBe('한');
    expect(addJong('하', 'ㄹ')).toBe('할');
    expect(addJong('하', 'ㅂ')).toBe('합');
    expect(() => addJong('밥', 'ㄴ')).toThrow();
    expect(finalClass('사과')).toBe('vowel');
    expect(finalClass('말')).toBe('rieul');
    expect(finalClass('밥')).toBe('cons');
  });
  it('초성·자모 편집거리', () => {
    expect(choseong('사랑해')).toBe('ㅅㄹㅎ');
    expect(jamoEditDistance('사랑햏', '사랑해')).toBe(1);
    expect(jamoEditDistance('사랑해', '사랑해')).toBe(0);
    expect(jamoEditDistance('고마워', '고마와')).toBe(1);
  });
});

describe('활용 생성', () => {
  const R = WM_RULES_1;
  const forms = (stem: string, irr: Parameters<typeof conjugate>[1], pos: 'v' | 'a'): string[] =>
    conjugate(stem, irr, pos, R).map((f) => f.surface);
  const by = (stem: string, irr: Parameters<typeof conjugate>[1], id: string): string | null =>
    attachEnding(stem, irr, R.endings.find((e) => e.id === id) as (typeof R.endings)[number]);

  it('ㄹ 탈락: 알다 → 아는/아세요/압니다/알게/안다', () => {
    const f = forms('알', undefined, 'v');
    for (const s of ['아는', '아세요', '압니다', '알게', '안다', '알면', '알아', '알았어']) expect(f).toContain(s);
    expect(by('알', undefined, 'jong-ㄴ')).toBe('안');
  });
  it('으 탈락·모음 축약', () => {
    expect(eoForm('아프')).toBe('아파');
    expect(eoForm('배고프')).toBe('배고파');
    expect(eoForm('기다리')).toBe('기다려');
    expect(eoForm('오')).toBe('와');
    expect(eoForm('보')).toBe('봐');
    expect(eoForm('주')).toBe('줘');
    expect(eoForm('되')).toBe('돼');
    expect(eoForm('하')).toBe('해');
    expect(eoForm('가')).toBe('가');
    expect(eoForm('쉬')).toBe('쉬어');
    expect(pastStem('가')).toBe('갔');
    expect(pastStem('기다리')).toBe('기다렸');
  });
  it('ㅂ·ㄷ·르 불규칙', () => {
    expect(eoForm('고맙', 'ㅂ')).toBe('고마워');
    expect(by('고맙', 'ㅂ', 'jong-ㄴ')).toBe('고마운');
    expect(by('고맙', 'ㅂ', 'jong-ㄹ게')).toBe('고마울게');
    expect(by('고맙', 'ㅂ', 'formal-da')).toBe('고맙습니다');
    expect(eoForm('듣', 'ㄷ')).toBe('들어');
    expect(by('듣', 'ㄷ', 'eu-면')).toBe('들으면');
    expect(by('듣', 'ㄷ', 'base-고')).toBe('듣고');
    expect(eoForm('모르', '르')).toBe('몰라');
    expect(pastStem('모르', '르')).toBe('몰랐');
  });
  it('하다 자체 표', () => {
    const v = hadaTable('v', R).map((f) => f.surface);
    for (const s of ['해', '해요', '했어', '할게', '하자', '하지', '한', '하는', '해야', '하면', '하니까', '합니다', '한다']) expect(v).toContain(s);
    const a = hadaTable('a', R).map((f) => f.surface);
    expect(a).toContain('한지');
    expect(a).toContain('한데');
    expect(a).not.toContain('하자');
  });
});

describe('사전·컴파일', () => {
  it('등록부', () => {
    // 2단계: v1.1(v1의 상위집합)이 새 방의 기본이고 v1은 기존 방 고정용으로 남는다
    expect(CURRENT_DICT_VERSION).toBe('wm-dict-1.1');
    expect(listDictVersions()).toEqual(['wm-dict-1', 'wm-dict-1.1']);
    expect(getDictDef('wm-dict-1')).toBe(DICT_V1);
    expect(() => getDictDef('nope')).toThrow();
    expect(getCompiledDict('wm-dict-1')).toBe(dict);
    expect(dict.version).toBe('wm-dict-1');
    expect(dict.rulesVersion).toBe('wm-rules-1');
    expect(ANALYZER_RULES_VERSION).toBe('wm-rules-1');
    expect(DICT_V1.roleNames).toEqual({ A: '서진', B: '하람' });
  });

  it('이동 표제어 70개 이상, id 정렬, 필수 표제어 포함', () => {
    expect(dict.movingIds.length).toBeGreaterThanOrEqual(70);
    expect([...dict.movingIds]).toEqual([...dict.movingIds].sort());
    for (const id of ['저녁', '먹다', '기다리다', '조금', '미안', '사랑', '고맙다', '싫다', '나가다', '모르다', '알다', '오다', '아직', '다', '사과#과일', '사과하다', '꺼지다#사람', '꺼지다#불', '불', '보다', '주다']) {
      expect(dict.moving.has(id), id).toBe(true);
    }
  });

  it('무료/이동 동형 충돌은 예외 표에 없으면 compileDict가 throw', () => {
    const bad: DictDef = {
      ...DICT_V1,
      free: [...DICT_V1.free, { id: '저녁(무료)', cat: 'progress', pos: 'noun', forms: ['저녁'] }],
    };
    expect(() => compileDict(bad)).toThrow(/무료\/이동 충돌 '저녁'/);
    const badHomograph: DictDef = {
      ...DICT_V1,
      moving: [...DICT_V1.moving, { id: '저녁#2', headword: '저녁', gloss: '시험', pos: 'noun', forms: ['저녁'], examples: ['저녁'] }],
    };
    expect(() => compileDict(badHomograph)).toThrow(/뜻 이름 없는 이동 동형/);
  });

  it('예외 표는 docs/EXCEPTIONS.md 에 모두 기록되어 있다', () => {
    const doc = readFileSync(new URL('../../../../docs/EXCEPTIONS.md', import.meta.url), 'utf8');
    for (const ex of getRules('wm-rules-1').exceptions) {
      expect(doc, ex.surface).toContain(`\`${ex.surface}\``);
      expect(ex.reason.length).toBeGreaterThan(10);
    }
  });

  it('모든 이동 표제어의 모든 예문이 ok이고 그 표제어를 포함한다', () => {
    for (const id of dict.movingIds) {
      const lx = dict.moving.get(id)!;
      expect(lx.examples.length, id).toBeGreaterThanOrEqual(1);
      expect(lx.gloss.length, id).toBeGreaterThan(0);
      for (const ex of lx.examples) {
        const a = runChoosing(ex, id);
        expect(a.ok, `${id}: ${ex} ${JSON.stringify(a.errors)}`).toBe(true);
        expect(a.moves.some((m) => m.lexemeId === id), `${id}: ${ex}`).toBe(true);
      }
    }
  });

  it('모든 formOptions 가 정확히 그 표제어 ×1 + 무료로 분석된다', () => {
    for (const id of dict.movingIds) {
      const opts = formOptions(dict, id);
      expect(opts.length, id).toBeGreaterThanOrEqual(1);
      expect(opts.length, id).toBeLessThanOrEqual(12);
      const lx = dict.moving.get(id)!;
      if (lx.pos === 'noun' || lx.pos === 'verb' || (lx.pos === 'adj' && !lx.forms)) expect(opts.length, id).toBeGreaterThanOrEqual(8);
      for (const o of opts) {
        const a = runChoosing(o.surface, id);
        expect(a.ok, `${id}: ${o.surface}`).toBe(true);
        expect(a.moves, `${id}: ${o.surface}`).toEqual([{ lexemeId: id, count: 1 }] satisfies MoveLine[]);
        expect(o.label.length).toBeGreaterThan(0);
      }
    }
    expect(formOptions(dict, '없는표제어')).toEqual([]);
  });

  it('formOptions 대표형: 동사·명사·하다 어근', () => {
    const v = formOptions(dict, '기다리다').map((o) => o.surface);
    for (const s of ['기다려', '기다려요', '기다렸어', '기다릴게', '기다리자', '기다리지 마', '기다려야 해', '기다려 줘', '기다리고 싶어']) expect(v).toContain(s);
    const n = formOptions(dict, '저녁').map((o) => o.surface);
    for (const s of ['저녁', '저녁을', '저녁이야']) expect(n).toContain(s);
    const h = formOptions(dict, '사랑').map((o) => o.surface);
    for (const s of ['사랑', '사랑해', '사랑했어', '사랑해요', '사랑할게', '사랑하지 마']) expect(h).toContain(s);
  });

  it('freePalette 항목은 모두 무료로 분석되고, lexemeLabel 형식', () => {
    const pal = freePalette(dict);
    expect(pal.length).toBeGreaterThanOrEqual(8);
    for (const g of pal) {
      expect(g.items.length).toBeGreaterThan(0);
      for (const it of g.items) {
        const a = run(it);
        expect(a.ok, it).toBe(true);
        expect(a.moves, it).toEqual([]);
      }
    }
    expect(lexemeLabel(dict, '사랑')).toBe('[사랑]');
    expect(lexemeLabel(dict, '사과#과일')).toBe('사과(과일)');
    expect(lexemeLabel(dict, '꺼지다#불')).toBe('꺼지다(불·전등이)');
  });

  it('카드 openers·연습 대본이 분석을 통과한다', () => {
    expect(DICT_V1.cards.map((c) => c.id)).toEqual(['last-train', 'apology-night', 'free-talk']);
    for (const c of DICT_V1.cards) {
      expect(c.openers.length).toBe(3);
      for (const o of c.openers) expect(run(o).ok, o).toBe(true);
    }
    expect(DICT_V1.practice.turns.length).toBeGreaterThanOrEqual(3);
    for (const t of DICT_V1.practice.turns) {
      expect(run(t.you).ok, t.you).toBe(true);
      expect(run(t.partner).ok, t.partner).toBe(true);
    }
  });

  it('우회 불가: 생성된 모든 이동 표면형은 단독 분석에서 이동어로 센다(구조가 가장 앞선 표제어 전부)', () => {
    const engine = dict.engine as Engine;
    let checked = 0;
    for (const [key, list] of engine.index) {
      const plainMovers = list.filter((c) => c.move && c.gateKind === null);
      if (!plainMovers.length) continue;
      const top = Math.min(...plainMovers.map((c) => c.prio));
      const movers = [...new Set(plainMovers.filter((c) => c.prio === top).map((c) => c.lexemeId as string))];
      const allMovers = new Set(plainMovers.map((c) => c.lexemeId as string));
      const a = analyze(key, dict);
      checked++;
      const counted = new Set<string>();
      for (const m of a.morphs) {
        if (m.kind === 'move' && m.lexemeId) counted.add(m.lexemeId);
        if (m.kind === 'ambiguous') for (const c of m.candidates ?? []) counted.add(c);
      }
      for (const id of movers) expect(counted.has(id), `${key} → ${id}`).toBe(true);
      for (const id of counted) expect(allMovers.has(id), `${key} ↛ ${id}`).toBe(true);
      expect(a.morphs.filter((m) => m.kind === 'move' || m.kind === 'ambiguous'), key).toHaveLength(1);
    }
    expect(checked).toBeGreaterThan(5000);
  });
});

describe('기준 대화 잔액(ARCHITECTURE 6장)', () => {
  const send = (bal: Balances, from: 'A' | 'B', text: string): Balances => {
    const a = run(text);
    expect(a.ok, text).toBe(true);
    return applyMoves(bal, from, a.moves);
  };
  const ab = (bal: Balances, id: string): string => `${bal.A[id]}:${bal.B[id]}`;

  it('여섯 단계와 대안 문장이 표 잔액과 같고 합계는 늘 2', () => {
    let bal = initialBalances(dict.movingIds);
    bal = send(bal, 'A', '저녁 먹었어?');
    expect([ab(bal, '저녁'), ab(bal, '먹다')]).toEqual(['0:2', '0:2']);
    bal = send(bal, 'B', '응, 방금 먹었어');
    expect([ab(bal, '저녁'), ab(bal, '먹다')]).toEqual(['0:2', '1:1']);
    bal = send(bal, 'A', '조금만 더 기다려');
    expect([ab(bal, '조금'), ab(bal, '기다리다')]).toEqual(['0:2', '0:2']);
    bal = send(bal, 'B', '내가 얼마나 더 기다려야 해?');
    expect([ab(bal, '기다리다'), ab(bal, '조금')]).toEqual(['1:1', '0:2']);
    expect(checkMoves(bal, 'A', run('더 기다려').moves).ok).toBe(true);
    bal = send(bal, 'A', '미안해');
    expect(ab(bal, '미안')).toBe('0:2');
    const alt = send(bal, 'B', '다 알아. 이리 와');
    expect(ab(alt, '미안')).toBe('0:2');
    bal = send(bal, 'B', '아직도 뭐가 미안한지 몰라?');
    expect(ab(bal, '미안')).toBe('1:1');
    bal = send(bal, 'B', '사랑해');
    expect(ab(bal, '사랑')).toBe('2:0');
    // A가 1개일 때 두 번 쓰면 문장 전체 거절
    const reject = checkMoves(initialBalances(dict.movingIds), 'A', run('사랑해, 진짜 사랑해').moves);
    expect(reject).toEqual({ ok: false, shortages: [{ lexemeId: '사랑', need: 2, have: 1 }] });
    bal = send(bal, 'A', '사랑해, 진짜 사랑해');
    expect(ab(bal, '사랑')).toBe('0:2');
    expect(invariantViolations(bal, dict.movingIds)).toEqual([]);
    expect(run('미안해하지 마').moves).toEqual([{ lexemeId: '미안', count: 1 }]);
  });
});

describe('결정론·성능', () => {
  function corpus(): string[] {
    const base: string[] = [];
    for (const id of dict.movingIds) base.push(...dict.moving.get(id)!.examples);
    base.push('사과 먹자', '꺼져', 'ㅅㄹㅎ', '사랑햏', 'saranghae', '사랑해♡', '12345', '민수야', '10시에 역에서 봐', 'ㅋㅋㅋ');
    let seed = 12345;
    const rnd = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const out: string[] = [];
    while (out.length < 1000) {
      const k = 1 + Math.floor(rnd() * 3);
      const parts: string[] = [];
      for (let i = 0; i < k; i++) parts.push(base[Math.floor(rnd() * base.length)]);
      out.push(parts.join(rnd() < 0.2 ? '' : ' '));
    }
    return out;
  }

  it('같은 입력 1000개를 두 번 compile/analyze 해도 결과 JSON이 같다', () => {
    const inputs = corpus();
    const d1 = compileDict(DICT_V1);
    const d2 = compileDict(DICT_V1);
    const r1 = JSON.stringify(inputs.map((t) => analyze(t, d1)));
    const r2 = JSON.stringify(inputs.map((t) => analyze(t, d2)));
    expect(r1).toBe(r2);
    expect(JSON.stringify(inputs.map((t) => analyze(t, d1)))).toBe(r1);
  });

  // 7단계: 벽시계 한 번 재기는 같은 기계의 다른 시험·프로세스와 CPU를 나눌 때 502~1954ms까지 흔들려 전체 Vitest가 가끔 1개 실패했다
  // (docs/acceptance/test-records.md 5장, 51번 중 4번, 모두 CPU 경합 조건). 상한은 그대로 두고 세 번 잰 최솟값으로 비교한다.
  it('compileDict < 500ms, 기준 문장 분석 평균 < 3ms(세 번 잰 최솟값)', () => {
    const ROUNDS = 3;
    let compileMs = Infinity;
    let d = compileDict(DICT_V1);
    for (let r = 0; r < ROUNDS; r++) {
      const t0 = performance.now();
      d = compileDict(DICT_V1);
      compileMs = Math.min(compileMs, performance.now() - t0);
    }
    expect(compileMs).toBeLessThan(500);
    const sentences = ['저녁 먹었어?', '응, 방금 먹었어', '조금만 더 기다려', '내가 얼마나 더 기다려야 해?', '미안해', '아직도 뭐가 미안한지 몰라?', '다 알아. 이리 와', '사랑해', '사랑해, 진짜 사랑해'];
    for (const s of sentences) analyze(s, d); // 준비
    const N = 50;
    let avg = Infinity;
    for (let r = 0; r < ROUNDS; r++) {
      const t1 = performance.now();
      for (let i = 0; i < N; i++) for (const s of sentences) analyze(s, d);
      avg = Math.min(avg, (performance.now() - t1) / (N * sentences.length));
    }
    expect(avg).toBeLessThan(3);
  });
});
