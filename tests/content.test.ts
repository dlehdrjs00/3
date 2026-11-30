/**
 * 사전·콘텐츠 검사(2단계): 이동 표제어 예문, 무료 정책 표, 시작 카드·골든 대화(M6), 60초 연습, 사전 버전 고정.
 *
 * 모든 재생은 독립 초기 상태(모든 이동 표제어 A=1, B=1)에서 analyze → checkMoves → applyMoves 로 직접 한다
 * (packages/word-mass/src/dict/golden.ts, 서버 어댑터의 send 판정 순서와 같다).
 * 카드·연습·골든 대화는 wm-dict-1 과 wm-dict-1.1 두 버전에서 똑같이 통과해야 한다.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PRACTICE_MS,
  SEATS,
  TOTAL_PER_LEXEME,
  type Analysis,
  type CompiledDict,
  type FreeCategoryId,
  type MovingLexemeDef,
  type Seat,
  type StartCard,
} from '../packages/word-mass/src/contracts.ts';
import { analyze, choicesFor } from '../packages/word-mass/src/analyzer/index.ts';
import { initialBalances, invariantViolations } from '../packages/word-mass/src/ledger/pure.ts';
import {
  CURRENT_DICT_VERSION,
  getCompiledDict,
  getDictDef,
  listDictVersions,
} from '../packages/word-mass/src/dict/registry.ts';
import { DICT_V1 } from '../packages/word-mass/src/dict/v1/index.ts';
import { ADDED_IN_V1_1, DICT_V1_1 } from '../packages/word-mass/src/dict/v1_1/index.ts';
import {
  analyzeTurn,
  checkGolden,
  judgeTurn,
  practiceTurns,
  replayTurns,
  type GoldenReport,
} from '../packages/word-mass/src/dict/golden.ts';

const VERSIONS = ['wm-dict-1', 'wm-dict-1.1'] as const;
const dictOf = (v: string): CompiledDict => getCompiledDict(v);
const v1 = dictOf('wm-dict-1');
const v11 = dictOf('wm-dict-1.1');

/** 동형어면 그 표제어를 뜻으로 골라 다시 분석한다 */
function runChoosing(dict: CompiledDict, text: string, lexemeId: string): Analysis {
  const a = analyze(text, dict);
  return a.pendingSenses.length ? analyze(text, dict, { choices: choicesFor(a, lexemeId) }) : a;
}

const movesOf = (a: Analysis): Record<string, number> => Object.fromEntries(a.moves.map((m) => [m.lexemeId, m.count]));

/** 공백·문장부호를 빼고 모든 형태가 무료인가 */
function allFree(a: Analysis): boolean {
  return a.ok && a.moves.length === 0 && a.morphs.every((m) => m.kind === 'free' || m.kind === 'punct' || m.kind === 'space');
}

/** 평가 문구(관계·감정 판정, 승패·점수) */
const EVALUATIVE = ['화해', '용서받', '용서했', '승패', '이겼', '승리', '패배', '점수'];

const ALL_FREE_CATS: FreeCategoryId[] = [
  'particle', 'ending', 'aux', 'pronoun', 'demonstrative', 'interrogative', 'functional', 'response',
  'negation', 'conjunction', 'progress', 'chip', 'number', 'name', 'punct',
];

// ===========================================================================
// 1. 등록부·버전 고정
// ===========================================================================

describe('사전 버전 고정(wm-dict-1 / wm-dict-1.1)', () => {
  it('등록부: 두 버전이 모두 있고 새 방은 wm-dict-1.1', () => {
    expect(listDictVersions()).toEqual(['wm-dict-1', 'wm-dict-1.1']);
    expect(CURRENT_DICT_VERSION).toBe('wm-dict-1.1');
    expect(getDictDef('wm-dict-1')).toBe(DICT_V1);
    expect(getDictDef('wm-dict-1.1')).toBe(DICT_V1_1);
    expect(getCompiledDict('wm-dict-1.1')).toBe(v11); // 캐시
    expect(v1.version).toBe('wm-dict-1');
    expect(v11.version).toBe('wm-dict-1.1');
    expect(() => getDictDef('wm-dict-0')).toThrow();
  });

  it('1.1은 1의 객체를 재사용한 상위집합이고 이동 표제어 3~5개만 더한다', () => {
    expect(ADDED_IN_V1_1.length).toBeGreaterThanOrEqual(3);
    expect(ADDED_IN_V1_1.length).toBeLessThanOrEqual(5);
    expect(DICT_V1_1.rulesVersion).toBe(DICT_V1.rulesVersion);
    expect(DICT_V1_1.roleNames).toBe(DICT_V1.roleNames);
    expect(DICT_V1_1.free).toBe(DICT_V1.free);
    expect(DICT_V1_1.freePolicy).toBe(DICT_V1.freePolicy);
    expect(DICT_V1_1.cards).toBe(DICT_V1.cards);
    expect(DICT_V1_1.practice).toBe(DICT_V1.practice);
    // 기존 표제어는 같은 객체(같은 id·같은 뜻) 그대로
    DICT_V1.moving.forEach((lx, i) => expect(DICT_V1_1.moving[i]).toBe(lx));
    for (const lx of ADDED_IN_V1_1) expect(v1.moving.has(lx.id), lx.id).toBe(false);
    const expected = [...v1.movingIds, ...ADDED_IN_V1_1.map((l) => l.id)].sort();
    expect([...v11.movingIds]).toEqual(expected);
  });

  it('새 낱말은 v1 방에서 미등록(UNREGISTERED), v1.1 방에서 이동어(처음 1:1)', () => {
    const b1 = initialBalances(v1.movingIds);
    const b11 = initialBalances(v11.movingIds);
    for (const lx of ADDED_IN_V1_1) {
      expect(b1.A[lx.id], lx.id).toBeUndefined();
      expect([b11.A[lx.id], b11.B[lx.id]], lx.id).toEqual([1, 1]);
      const bare1 = analyze(lx.headword, v1);
      expect(bare1.ok, lx.id).toBe(false);
      expect(bare1.errors.map((e) => e.code), lx.id).toEqual(['UNREGISTERED']);
      expect(movesOf(analyze(lx.headword, v11)), lx.id).toEqual({ [lx.id]: 1 });
      for (const ex of lx.examples) {
        const a1 = analyze(ex, v1);
        expect(a1.ok, `${lx.id} v1: ${ex}`).toBe(false);
        expect(a1.errors.some((e) => e.code === 'UNREGISTERED' && e.surface.includes(lx.headword)), ex).toBe(true);
        expect(judgeTurn(v1, b1, { seat: 'A', text: ex }).code, ex).toBe('ANALYSIS_ERROR');
        const a11 = analyze(ex, v11);
        expect(a11.ok, `${lx.id} v1.1: ${ex}`).toBe(true);
        expect(movesOf(a11)[lx.id], ex).toBe(1);
        expect(judgeTurn(v11, b11, { seat: 'A', text: ex }).status, ex).toBe('accepted');
      }
    }
  });

  it('v1 낱말로 쓴 모든 콘텐츠는 두 버전에서 이동 내역이 같다', () => {
    const texts: string[] = [];
    for (const lx of DICT_V1.moving) texts.push(...lx.examples);
    for (const c of DICT_V1.cards) texts.push(...c.openers, ...c.golden.map((t) => t.text));
    for (const t of DICT_V1.practice.turns) texts.push(t.you, t.partner);
    for (const c of DICT_V1.freePolicy.categories) texts.push(...c.examples);
    for (const t of texts) {
      const a = analyze(t, v1);
      const b = analyze(t, v11);
      expect(b.moves, t).toEqual(a.moves);
      expect(b.ok, t).toBe(a.ok);
      expect(b.pendingSenses.map((p) => [p.start, p.end, p.candidates.map((c) => c.lexemeId)]), t).toEqual(
        a.pendingSenses.map((p) => [p.start, p.end, p.candidates.map((c) => c.lexemeId)]),
      );
    }
  });
});

// ===========================================================================
// 2. 이동 표제어
// ===========================================================================

describe.each(VERSIONS)('이동 표제어 (%s)', (version) => {
  const dict = dictOf(version);
  const def = getDictDef(version);

  it('이동 표제어 60개 이상, id 유일', () => {
    expect(dict.movingIds.length).toBeGreaterThanOrEqual(60);
    expect(new Set(def.moving.map((l) => l.id)).size).toBe(def.moving.length);
  });

  it('모든 표제어: 뜻풀이와 예문 2개 이상, 예문은 ok 이고 그 표제어를 포함한다', () => {
    for (const id of dict.movingIds) {
      const lx = dict.moving.get(id) as MovingLexemeDef;
      expect(lx.gloss.trim().length, id).toBeGreaterThan(0);
      expect(lx.examples.length, id).toBeGreaterThanOrEqual(2);
      expect(new Set(lx.examples).size, id).toBe(lx.examples.length);
      for (const ex of lx.examples) {
        const a = runChoosing(dict, ex, id);
        expect(a.ok, `${id}: ${ex} ${JSON.stringify(a.errors.map((e) => [e.code, e.surface]))}`).toBe(true);
        expect(movesOf(a)[id], `${id}: ${ex}`).toBeGreaterThanOrEqual(1);
        // 예문 하나는 초기 1:1에서 그대로 보낼 수 있다
        const step = judgeTurn(dict, initialBalances(dict.movingIds), {
          seat: 'A',
          text: ex,
          choices: [{ surface: a.morphs.find((m) => m.lexemeId === id)?.surface ?? '', lexemeId: id }],
        });
        if (a.moves.every((m) => m.count <= 1)) expect(step.status, `${id}: ${ex}`).toBe('accepted');
      }
    }
  });

  it('동형어(같은 표면형·어간을 나눠 가진 표제어)는 모두 뜻 이름(senseLabel)이 있다', () => {
    const owners = new Map<string, string[]>();
    const add = (key: string, id: string): void => {
      const list = owners.get(key) ?? [];
      if (!list.includes(id)) list.push(id);
      owners.set(key, list);
    };
    for (const lx of def.moving) {
      for (const f of lx.forms ?? []) add(`form:${f}`, lx.id);
      if (lx.stem) add(`stem:${lx.stem}`, lx.id);
      if (lx.id.includes('#')) expect(lx.senseLabel, lx.id).toBeTruthy();
    }
    let shared = 0;
    for (const [key, ids] of owners) {
      if (ids.length < 2) continue;
      shared++;
      for (const id of ids) expect(dict.moving.get(id)?.senseLabel, `${key} ${id}`).toBeTruthy();
    }
    expect(shared).toBeGreaterThanOrEqual(2); // 사과(과일/사과 행위), 꺼지다(사람에게/불·전등이)
  });

  it('2단계에서 더한 카드 대화 낱말이 등록되어 있다', () => {
    for (const id of ['정류장', '앞', '다음', '내리다', '뛰다', '거의', '아까', '일', '서운', '탓', '잘못', '연락', '사다', '들어오다']) {
      expect(dict.moving.has(id), id).toBe(true);
    }
  });
});

// ===========================================================================
// 3. 무료 정책 표
// ===========================================================================

describe.each(VERSIONS)('무료 정책 wm-free-1 (%s)', (version) => {
  const dict = dictOf(version);
  const policy = getDictDef(version).freePolicy;

  it('버전과 범주: 모든 무료 범주가 한 줄씩, label·description·examples', () => {
    expect(policy.version).toBe('wm-free-1');
    expect(policy.categories.map((c) => c.id).sort()).toEqual([...ALL_FREE_CATS].sort());
    for (const c of policy.categories) {
      expect(c.label.length, c.id).toBeGreaterThan(0);
      expect(c.description.length, c.id).toBeGreaterThan(5);
      expect(c.examples.length, c.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('범주 예시는 analyze 하면 전부 무료다', () => {
    for (const c of policy.categories) {
      for (const ex of c.examples) {
        const a = analyze(ex, dict);
        expect(allFree(a), `${c.id}: ${ex} ${JSON.stringify(a.morphs.map((m) => [m.surface, m.kind]))}`).toBe(true);
      }
    }
    // 진행 표현은 정확히 여섯 개이고 각각 progress 범주다
    const progress = policy.categories.find((c) => c.id === 'progress');
    expect(progress?.examples).toEqual(['오늘', '지금', '방금', '더', '정말', '진짜']);
    for (const w of progress?.examples ?? []) expect(analyze(w, dict).morphs[0].freeCat, w).toBe('progress');
  });

  it('notes: 필수 문장이 모두 있다', () => {
    for (const n of [
      "'하다'가 무료여도 '사랑하다'의 [사랑]은 이동한다.",
      "무료어와 겹치는 글자가 있다고 이동어의 일부를 잘라 무료로 처리하지 않는다(예: '나가'는 [나가다]).",
      "부정하거나 인용해도 쓴 횟수만큼 센다('사랑 안 해'도 [사랑] 1개).",
      '진행 표현은 오늘·지금·방금·더·정말·진짜 여섯 개만 무료다.',
      '동형어는 뜻을 고른다(과일 사과 / 사과 행위, 사람에게 꺼져 / 불이 꺼져).',
      '다른 표현으로 같은 마음을 전하는 것은 규칙 위반이 아니다.',
      '이름은 방의 배역명(서진·하람)만 쓴다. 숫자·시각·날짜는 정해진 형식으로 쓴다.',
    ]) {
      expect(policy.notes, n).toContain(n);
    }
  });

  it('notes가 말하는 분석 결과가 실제와 같다', () => {
    expect(movesOf(analyze('사랑해', dict))).toEqual({ 사랑: 1 });
    expect(movesOf(analyze('사랑하다', dict))).toEqual({ 사랑: 1 });
    expect(movesOf(analyze('나가', dict))).toEqual({ 나가다: 1 });
    expect(movesOf(analyze('사랑 안 해', dict))).toEqual({ 사랑: 1 });
    expect(movesOf(analyze("'사랑'이라고 했어", dict))).toEqual({ 사랑: 1 });
    expect(movesOf(analyze('저녁먹었어', dict))).toEqual({ 저녁: 1, 먹다: 1 });
    for (const w of ['아직', '다', '내일', '빨리', '잠깐']) expect(movesOf(analyze(w, dict))[w], w).toBe(1);
    const apple = analyze('사과', dict).pendingSenses[0].candidates.map((c) => c.lexemeId);
    expect(apple.sort()).toEqual(['사과#과일', '사과하다']);
    for (const t of ['꺼져', '불이 꺼져']) {
      const p = analyze(t, dict).pendingSenses.flatMap((s) => s.candidates.map((c) => c.lexemeId));
      expect(p.sort(), t).toEqual(['꺼지다#불', '꺼지다#사람']);
    }
    expect(allFree(analyze('서진아', dict))).toBe(true);
    expect(allFree(analyze('하람이랑', dict))).toBe(true);
    expect(analyze('민수야', dict).ok).toBe(false);
    expect(analyze('12345', dict).errors.map((e) => e.code)).toEqual(['NUMBER_FORMAT']);
    expect(allFree(analyze('11:40', dict))).toBe(true);
  });
});

// ===========================================================================
// 4. 시작 카드
// ===========================================================================

const cardTexts = (c: StartCard): string[] => [
  c.title,
  c.premise,
  c.roleNotes.A,
  c.roleNotes.B,
  ...c.openers,
  ...c.golden.flatMap((t) => [t.text, t.note ?? '']),
];

describe('시작 카드 3종(문구)', () => {
  it('id·제목·상황·배역 설명', () => {
    expect(DICT_V1.cards.map((c) => [c.id, c.title])).toEqual([
      ['last-train', '막차를 기다리며'],
      ['apology-night', '사과해야 하는 밤'],
      ['free-talk', '자유 대화'],
    ]);
    for (const c of DICT_V1.cards) {
      const sentences = c.premise.split(/[.!?](?:\s|$)/).filter((s) => s.trim().length > 0);
      expect(sentences.length, c.id).toBeGreaterThanOrEqual(1);
      expect(sentences.length, c.id).toBeLessThanOrEqual(2);
      for (const seat of SEATS) {
        const note = c.roleNotes[seat];
        expect(note.length, `${c.id} ${seat}`).toBeGreaterThan(3);
        expect(note.includes('\n'), `${c.id} ${seat}`).toBe(false);
        expect(note.startsWith(DICT_V1.roleNames[seat]), `${c.id} ${seat}`).toBe(true);
      }
    }
  });

  it('평가 문구(화해·용서·승패·점수)가 없다', () => {
    const all = [...DICT_V1.cards.flatMap(cardTexts), ...DICT_V1.practice.turns.flatMap((t) => [t.you, t.partner, t.hint ?? ''])];
    for (const s of all) for (const w of EVALUATIVE) expect(s.includes(w), `${w} in ${s}`).toBe(false);
  });
});

describe.each(VERSIONS)('시작 카드·골든 대화 재생 (%s)', (version) => {
  const dict = dictOf(version);
  const reports = new Map<string, GoldenReport>();
  for (const c of getDictDef(version).cards) reports.set(c.id, checkGolden(dict, c.golden));

  it('openers 3개: 각각 초기 1:1에서 어느 좌석이든 보낼 수 있다', () => {
    for (const c of DICT_V1.cards) {
      expect(c.openers.length, c.id).toBe(3);
      for (const o of c.openers) {
        for (const seat of SEATS) {
          const step = judgeTurn(dict, initialBalances(dict.movingIds), { seat, text: o });
          expect(step.status, `${c.id} ${seat}: ${o} ${step.code}`).toBe('accepted');
        }
      }
    }
  });

  it.each(DICT_V1.cards.map((c) => [c.id, c] as const))('%s: 기대대로 수락/거절, 수락 16턴(A부터 번갈아)', (_id, card) => {
    const r = reports.get(card.id) as GoldenReport;
    expect(r.mismatches).toEqual([]);
    expect(r.acceptedCount).toBe(16);
    expect(r.acceptedSeats).toEqual(Array.from({ length: 16 }, (_, i): Seat => (i % 2 === 0 ? 'A' : 'B')));
    // 일부러 거절되는 턴은 단어 부족뿐이고, 모두 giveup 순간이다
    for (const s of r.steps) {
      const t = card.golden[s.index];
      if (s.status === 'rejected') {
        expect(s.code, s.text).toBe('INSUFFICIENT');
        expect(t.moment, s.text).toBe('giveup');
        expect(s.shortages?.length, s.text).toBeGreaterThan(0);
      }
    }
  });

  it.each(DICT_V1.cards.map((c) => [c.id, c] as const))('%s: 매 턴 뒤 표제어별 합계 2, 음수 없음', (_id, card) => {
    const r = reports.get(card.id) as GoldenReport;
    expect(r.invariantProblems).toEqual([]);
    for (const s of r.steps) {
      for (const id of dict.movingIds) {
        expect(s.after.A[id] + s.after.B[id], `${s.index} ${id}`).toBe(TOTAL_PER_LEXEME);
        expect(Math.min(s.after.A[id], s.after.B[id]), `${s.index} ${id}`).toBeGreaterThanOrEqual(0);
      }
      // 거절된 턴은 잔액을 바꾸지 않는다
      if (s.status === 'rejected') {
        const prev = s.index === 0 ? initialBalances(dict.movingIds) : r.steps[s.index - 1].after;
        expect(s.after).toEqual(prev);
      }
    }
  });

  it.each(DICT_V1.cards.map((c) => [c.id, c] as const))('%s: 동형어 턴은 choices 로 뜻을 정하고, 필요 없는 턴엔 choices 가 없다', (_id, card) => {
    for (const t of card.golden) {
      const first = analyze(t.text, dict);
      if (first.pendingSenses.length) {
        expect(t.choices?.length, t.text).toBeGreaterThan(0);
        const a = analyzeTurn(dict, t.text, t.choices);
        expect(a.pendingSenses, t.text).toEqual([]);
        expect(a.invalidChoices, t.text).toEqual([]);
        for (const c of t.choices ?? []) expect(movesOf(a)[c.lexemeId], t.text).toBeGreaterThanOrEqual(1);
      } else {
        expect(t.choices, t.text).toBeUndefined();
      }
    }
  });

  it.each(DICT_V1.cards.map((c) => [c.id, c] as const))('%s: giveup 바로 뒤에 같은 사람이 다른 낱말로 바꿔 보낸다(rephrase)', (_id, card) => {
    const r = reports.get(card.id) as GoldenReport;
    const giveups = r.moments.filter((m) => m.moment === 'giveup');
    const rephrases = r.moments.filter((m) => m.moment === 'rephrase');
    expect(giveups.length).toBeGreaterThanOrEqual(1);
    expect(rephrases.length).toBeGreaterThanOrEqual(1);
    for (const g of giveups) {
      expect(g.status).toBe('rejected');
      const next = r.moments.find((m) => m.index === g.index + 1);
      expect(next?.moment, card.golden[g.index].text).toBe('rephrase');
      expect(next?.seat).toBe(g.seat);
      expect(next?.status).toBe('accepted');
      const short = new Set(r.steps[g.index].shortages?.map((s) => s.lexemeId));
      const used = r.steps[g.index + 1].moves.map((m) => m.lexemeId);
      for (const id of used) expect(short.has(id), `${card.id}: 부족했던 ${id}를 다시 썼다`).toBe(false);
    }
    for (const m of rephrases) expect(m.status).toBe('accepted');
  });

  it('순간 기록(M6) 수집: 카드마다 부족해서 포기한 순간과 바꿔 쓴 순간', () => {
    const log = DICT_V1.cards.map((c) => {
      const r = reports.get(c.id) as GoldenReport;
      return {
        card: c.id,
        moments: r.moments.map((m) => ({
          moment: m.moment,
          seat: m.seat,
          status: m.status,
          short: r.steps[m.index].shortages?.map((s) => s.lexemeId) ?? [],
          moved: r.steps[m.index].status === 'accepted' ? r.steps[m.index].moves.map((x) => x.lexemeId) : [],
        })),
      };
    });
    expect(log).toEqual([
      {
        card: 'last-train',
        moments: [
          { moment: 'giveup', seat: 'A', status: 'rejected', short: ['조금'], moved: [] },
          { moment: 'rephrase', seat: 'A', status: 'accepted', short: [], moved: ['거의', '기다리다', '다', '오다', '잠깐'] },
        ],
      },
      {
        card: 'apology-night',
        moments: [
          { moment: 'giveup', seat: 'A', status: 'rejected', short: ['미안'], moved: [] },
          { moment: 'rephrase', seat: 'A', status: 'accepted', short: [], moved: ['연락', '잘못', '탓'] },
        ],
      },
      {
        card: 'free-talk',
        moments: [
          { moment: 'giveup', seat: 'A', status: 'rejected', short: ['피곤'], moved: [] },
          { moment: 'rephrase', seat: 'A', status: 'accepted', short: [], moved: ['그냥', '자다', '힘들다'] },
        ],
      },
    ]);
  });

  it('last-train: 기준 대화의 기다리다 장면 — 항의가 [기다리다]를 돌려준다', () => {
    const card = DICT_V1.cards.find((c) => c.id === 'last-train') as StartCard;
    const r = reports.get('last-train') as GoldenReport;
    const i = card.golden.findIndex((t) => t.text === '내가 얼마나 더 기다려야 해?');
    expect(i).toBeGreaterThan(0);
    expect(card.golden[i - 1]).toMatchObject({ seat: 'A', text: '조금만 더 기다려' });
    const before = r.steps[i - 1].after;
    const after = r.steps[i].after;
    expect([before.A['기다리다'], before.B['기다리다']]).toEqual([0, 2]);
    expect([after.A['기다리다'], after.B['기다리다']]).toEqual([1, 1]);
    expect([after.A['조금'], after.B['조금']]).toEqual([0, 2]);
    // 돌아온 [기다리다]로 서진이 다시 부탁한다(조금 대신 잠깐)
    const nextA = r.steps.slice(i + 1).find((s) => s.seat === 'A' && s.status === 'accepted');
    expect(nextA?.moves.map((m) => m.lexemeId)).toContain('기다리다');
  });

  it('apology-night: [미안]·[사과하다]가 따로 움직이고, [미안]이 없어도 다른 낱말로 책임을 말한다', () => {
    const r = reports.get('apology-night') as GoldenReport;
    const g = r.steps.find((s) => s.status === 'rejected') as GoldenReport['steps'][number];
    expect(g.shortages).toEqual([{ lexemeId: '미안', need: 2, have: 0 }]);
    expect(g.after.B['미안']).toBe(2); // 상대(하람)가 [미안]을 둘 다 쥐고 있다
    const re = r.steps[g.index + 1];
    expect(re.status).toBe('accepted');
    const reIds = re.moves.map((m) => m.lexemeId);
    expect(reIds).not.toContain('미안');
    expect(reIds.some((id) => id === '잘못' || id === '탓')).toBe(true);
    // [미안]이 하람에게 다 가 있는 동안에도 [사과하다]는 따로 오간다
    const apologyMoves = r.steps.filter(
      (s) => s.status === 'accepted' && s.moves.some((m) => m.lexemeId === '사과하다') && !s.moves.some((m) => m.lexemeId === '미안'),
    );
    expect(apologyMoves.length).toBeGreaterThanOrEqual(2);
    for (const s of apologyMoves) expect(s.after.B['미안']).toBe(2);
    expect(new Set(apologyMoves.map((s) => s.seat))).toEqual(new Set(['A', 'B']));
  });

  it('free-talk: 받은 말을 되돌려 쓰고, 과일 사과는 뜻을 골라 보낸다', () => {
    const r = reports.get('free-talk') as GoldenReport;
    const ask = r.steps.find((s) => s.text === '오늘 많이 바빴어?');
    const back = r.steps.find((s) => s.text === '응, 많이 바빴어. 너무 피곤해');
    expect(ask?.seat).toBe('B');
    expect(back?.seat).toBe('A');
    expect([back?.after.A['많이'], back?.after.B['많이']]).toEqual([1, 1]);
    expect([back?.after.A['바쁘다'], back?.after.B['바쁘다']]).toEqual([1, 1]);
    const apple = r.steps.filter((s) => s.moves.some((m) => m.lexemeId === '사과#과일'));
    expect(apple.map((s) => s.seat)).toEqual(['B', 'A']);
  });
});

// ===========================================================================
// 5. 60초 연습
// ===========================================================================

describe.each(VERSIONS)('60초 연습 (%s)', (version) => {
  const dict = dictOf(version);
  const practice = getDictDef(version).practice;

  it('60초, 3~4 왕복, 첫 왕복은 "저녁 먹었어?" → "응, 방금 먹었어", 모든 턴에 hint', () => {
    expect(practice.durationMs).toBe(60000);
    expect(practice.durationMs).toBe(PRACTICE_MS);
    expect(practice.turns.length).toBeGreaterThanOrEqual(3);
    expect(practice.turns.length).toBeLessThanOrEqual(4);
    expect(practice.turns[0].you).toBe('저녁 먹었어?');
    expect(practice.turns[0].partner).toBe('응, 방금 먹었어');
    for (const t of practice.turns) expect((t.hint ?? '').length, t.you).toBeGreaterThan(5);
    expect(practice.turns[0].hint).toContain('상대 주머니로 건너가요');
  });

  it('초기 1:1에서 나(A) → 연습 상대(B) 순서로 모두 수락되고 합계는 늘 2', () => {
    const steps = replayTurns(dict, practiceTurns(practice));
    expect(steps.length).toBe(practice.turns.length * 2);
    for (const s of steps) {
      expect(s.analysis.ok, s.text).toBe(true);
      expect(s.status, `${s.seat}: ${s.text} ${s.code}`).toBe('accepted');
      expect(invariantViolations(s.after, dict.movingIds)).toEqual([]);
    }
    // 첫 왕복: [저녁]·[먹다]가 상대에게 건너가고 [먹다]만 돌아온다
    expect([steps[1].after.A['저녁'], steps[1].after.B['저녁']]).toEqual([0, 2]);
    expect([steps[1].after.A['먹다'], steps[1].after.B['먹다']]).toEqual([1, 1]);
  });
});

// ===========================================================================
// 6. 문서(docs/DICTIONARY.md)
// ===========================================================================

describe('docs/DICTIONARY.md 가 사전과 맞는다', () => {
  it('버전, 이동 표제어 전체 표, 무료 정책 표, 예외 문서 링크', () => {
    const doc = readFileSync(new URL('../docs/DICTIONARY.md', import.meta.url), 'utf8');
    for (const v of ['wm-dict-1', 'wm-dict-1.1', 'wm-rules-1', 'wm-free-1']) expect(doc, v).toContain(v);
    for (const id of v11.movingIds) {
      const lx = v11.moving.get(id) as MovingLexemeDef;
      expect(doc, id).toContain(`| \`${id}\` | ${lx.headword} |`);
      for (const ex of lx.examples) expect(doc, `${id}: ${ex}`).toContain(ex);
    }
    for (const c of DICT_V1.freePolicy.categories) expect(doc, c.id).toContain(`| \`${c.id}\` | ${c.label} |`);
    for (const n of DICT_V1.freePolicy.notes) expect(doc, n).toContain(n);
    expect(doc).toContain('(EXCEPTIONS.md)');
    expect(doc).toContain(`이동 표제어 ${v1.movingIds.length}개`);
    expect(doc).toContain(`이동 표제어 ${v11.movingIds.length}개`);
  });
});
