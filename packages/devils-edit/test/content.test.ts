/**
 * 사건 카드 콘텐츠·데이터 검증 테스트 (소유: 콘텐츠 작업자)
 *  1. 등록·조회: CASES 순서 = DEFAULT_CASE_ORDER, getCase/hasCase
 *  2. 세 사건 모두 validateCase·validateCases 통과, 모든 질문 15자 이내, 엔진 answerFor와 호환
 *  3. 설계 성질(단체 과제 파일·합주실 예약): 연타 덫·해명 질문·중립 질문·곁가지 사실의 성격
 *  4. 일부러 망가뜨린 사본이 각각 거부되는지 (세 사건 모두에 적용)
 *  5. validateCases 사건 간 검사, 보조 함수 단위 검사
 */
import { describe, expect, it } from 'vitest';
import { ANSWER_NO, ANSWER_YES, QUESTION_MAX } from '../src/config';
import { bandRoom } from '../src/content/band-room';
import { groupProject } from '../src/content/group-project';
import { CASES, DEFAULT_CASE_ORDER, getCase, hasCase } from '../src/content/index';
import {
  assertValidCases,
  constraintHolds,
  hasCaseErrors,
  isApologyKey,
  ISSUE_COMBO_KEYS,
  issueComboOf,
  validateCase,
  validateCases,
  type IssueCombo,
} from '../src/content/validate';
import { walletDishes } from '../src/content/wallet-dishes';
import { answerFor } from '../src/engine/rules';
import { checkText, graphemeLength } from '../src/text';
import type { CaseCard, FactConstraint, QuestionDef, Role } from '../src/types';

/* ───────────── 보조 ───────────── */

const clone = (c: CaseCard): CaseCard => structuredClone(c);
const other = (r: Role): Role => (r === 'A' ? 'B' : 'A');
const ROLES: Role[] = ['A', 'B'];

/** 오류 목록에 조각들을 모두 포함한 항목이 있는지 (실패 시 목록을 보여 준다) */
function expectError(errors: string[], ...fragments: string[]): void {
  const hit = errors.some((e) => fragments.every((f) => e.includes(f)));
  expect(hit, `기대한 오류 [${fragments.join(' + ')}] 없음. 실제 오류:\n${errors.join('\n')}`).toBe(true);
}

/** 사본을 망가뜨린 뒤 검증 결과 */
function broken(card: CaseCard, mutate: (c: CaseCard) => void): string[] {
  const c = clone(card);
  mutate(c);
  return validateCase(c);
}

/** 제약을 만족하는 모든 사실 할당 (사실 8개 내외라 전수 열거 가능) */
function satisfyingAssignments(card: CaseCard): Record<string, boolean>[] {
  const ids = card.facts.map((f) => f.id);
  const out: Record<string, boolean>[] = [];
  for (let m = 0; m < 1 << ids.length; m++) {
    const v: Record<string, boolean> = {};
    ids.forEach((id, i) => (v[id] = (m & (1 << i)) !== 0));
    if (card.constraints.every((c) => constraintHolds(c, v))) out.push(v);
  }
  return out;
}

/** 질문 q에 대한 답이 '응'(yes=true)/'아니'(yes=false)일 때 role 쟁점이 반드시 거짓인가 */
function answerProvesInnocence(card: CaseCard, q: QuestionDef, yes: boolean, role: Role): boolean {
  const factValue = yes ? q.yesWhen : !q.yesWhen;
  const issue = card.issues[role].factId;
  const subset = satisfyingAssignments(card).filter((v) => v[q.factId] === factValue);
  return subset.length > 0 && subset.every((v) => v[issue] === false);
}

/** 질문 q의 어떤 답이 어느 쪽이든 쟁점 진위를 확정하는가 */
function answerDeterminesIssue(card: CaseCard, q: QuestionDef): boolean {
  const all = satisfyingAssignments(card);
  for (const fv of [true, false]) {
    const sub = all.filter((v) => v[q.factId] === fv);
    for (const r of ROLES) {
      const f = card.issues[r].factId;
      if (sub.length > 0 && (sub.every((v) => v[f]) || sub.every((v) => !v[f]))) return true;
    }
  }
  return false;
}

/** 제약 c를 어기도록 값을 바꾼다 */
function violate(c: FactConstraint, values: Record<string, boolean>): void {
  if (c.kind === 'implies') {
    values[c.if.fact] = c.if.value;
    values[c.then.fact] = !c.then.value;
  } else if (c.kind === 'atMostOne') {
    values[c.lits[0]!.fact] = c.lits[0]!.value;
    values[c.lits[1]!.fact] = c.lits[1]!.value;
  } else {
    for (const l of c.lits) values[l.fact] = !l.value;
  }
}

const yesNo = (card: CaseCard, values: Record<string, boolean>, q: QuestionDef) => answerFor(card, values, q.id);

/* ───────────── 1. 등록·조회 ───────────── */

describe('사건 등록', () => {
  it('CASES 순서 = DEFAULT_CASE_ORDER = 지갑과 설거지, 단체 과제 파일, 합주실 예약', () => {
    expect(DEFAULT_CASE_ORDER).toEqual(['wallet-dishes', 'group-project', 'band-room']);
    expect(CASES.map((c) => c.id)).toEqual(DEFAULT_CASE_ORDER);
    expect(CASES.map((c) => c.title)).toEqual(['지갑과 설거지', '단체 과제 파일', '합주실 예약']);
    expect(CASES[1]).toBe(groupProject);
    expect(CASES[2]).toBe(bandRoom);
  });

  it('getCase/hasCase', () => {
    for (const id of DEFAULT_CASE_ORDER) {
      expect(hasCase(id)).toBe(true);
      expect(getCase(id).id).toBe(id);
    }
    expect(hasCase('no-such-case')).toBe(false);
    expect(() => getCase('no-such-case')).toThrow();
  });
});

/* ───────────── 2. 세 사건 통과 ───────────── */

describe('세 사건 모두 검증 통과', () => {
  it.each(CASES.map((c) => [c.id, c] as const))('%s: validateCase 오류 없음', (_id, card) => {
    expect(validateCase(card)).toEqual([]);
  });

  it('validateCases(CASES): 사건마다 결과 1개, 모두 오류 없음', () => {
    const results = validateCases(CASES);
    expect(results.map((r) => r.caseId)).toEqual(DEFAULT_CASE_ORDER);
    expect(results.every((r) => r.errors.length === 0)).toBe(true);
    expect(hasCaseErrors(results)).toBe(false);
    expect(() => assertValidCases(CASES)).not.toThrow();
  });

  it('모든 고정 질문은 graphemeLength ≤ 15, checkText 통과, 물음표로 끝남', () => {
    for (const card of CASES) {
      for (const q of card.questions) {
        expect(graphemeLength(q.text), `${q.id} '${q.text}'`).toBeLessThanOrEqual(QUESTION_MAX);
        expect(checkText(q.text, QUESTION_MAX).ok, q.id).toBe(true);
        expect(q.text.endsWith('?'), q.id).toBe(true);
      }
    }
  });

  it('모든 변형 × 질문에서 엔진 answerFor가 사실표대로 응/아니를 낸다', () => {
    for (const card of CASES) {
      for (const v of card.variants) {
        for (const q of card.questions) {
          const expected = v.values[q.factId] === q.yesWhen ? ANSWER_YES : ANSWER_NO;
          expect(answerFor(card, v.values, q.id)).toBe(expected);
        }
      }
    }
  });

  it('쟁점 문장에는 그 배역의 이름이 들어 있다 (A 쟁점 = A의 행동, B 쟁점 = B의 행동)', () => {
    for (const card of CASES) {
      expect(card.issues.A.text.includes(card.characters.A), card.id).toBe(true);
      expect(card.issues.B.text.includes(card.characters.B), card.id).toBe(true);
    }
  });
});

/* ───────────── 3. 설계 성질 (이 작업자가 만든 두 사건) ───────────── */

describe.each([
  ['group-project', groupProject],
  ['band-room', bandRoom],
] as const)('설계 성질: %s', (_id, card) => {
  it('쟁점 조합 TT/TF/FT/FF 각 2개, 변형 8개', () => {
    expect(card.variants).toHaveLength(8);
    const count: Record<IssueCombo, number> = { TT: 0, TF: 0, FT: 0, FF: 0 };
    for (const v of card.variants) count[issueComboOf(card, v.values)!] += 1;
    expect(count).toEqual({ TT: 2, TF: 2, FT: 2, FF: 2 });
  });

  it('질문은 받는 사람(상대)의 행동을 묻는다: A의 질문은 _B 사실, B의 질문은 _A 사실', () => {
    for (const q of card.questions) expect(q.factId.endsWith(`_${other(q.askedBy)}`), q.id).toBe(true);
    for (const f of card.facts) expect(/_(A|B)$/.test(f.id), f.id).toBe(true);
  });

  it.each(ROLES)('배역 %s의 연타 덫: 곁가지(대개 응) → 상대 쟁점 "…것도" 질문, 첫 응이 뒤 질문의 답처럼 보이는 변형이 있다', (role) => {
    const mine = card.questions.filter((q) => q.askedBy === role);
    const oppIssue = card.issues[other(role)].factId;
    const issueFacts = new Set([card.issues.A.factId, card.issues.B.factId]);
    const backs = mine.filter((q) => q.factId === oppIssue && /것도/.test(q.text));
    expect(backs.length, '상대 쟁점을 "…것도"로 묻는 질문').toBeGreaterThan(0);
    const traps = mine
      .filter((front) => !issueFacts.has(front.factId))
      .flatMap((front) => backs.map((back) => ({ front, back })))
      .filter(({ front, back }) => {
        const yesCount = card.variants.filter((v) => yesNo(card, v.values, front) === ANSWER_YES).length;
        const works = card.variants.some(
          (v) => yesNo(card, v.values, front) === ANSWER_YES && yesNo(card, v.values, back) === ANSWER_NO,
        );
        return yesCount * 2 > card.variants.length && works;
      });
    expect(traps.length, '덫 쌍').toBeGreaterThan(0);
  });

  it.each(ROLES)('배역 %s: 상대 쟁점이 거짓인 모든 변형에서 덫 앞에 둘 "응" 질문(곁가지)이 하나 이상 있다', (role) => {
    const oppIssue = card.issues[other(role)].factId;
    const issueFacts = new Set([card.issues.A.factId, card.issues.B.factId]);
    const fronts = card.questions.filter((q) => q.askedBy === role && !issueFacts.has(q.factId));
    for (const v of card.variants) {
      if (v.values[oppIssue] !== false) continue;
      expect(fronts.some((q) => yesNo(card, v.values, q) === ANSWER_YES), v.id).toBe(true);
    }
  });

  it.each(ROLES)('배역 %s의 해명 질문: 내가 묻는 질문 중 그 답이 내 쟁점 거짓을 뒷받침하는 것이 있고, 그 답이 나오는 변형이 있다', (role) => {
    const mine = card.questions.filter((q) => q.askedBy === role);
    const found = mine.some((q) =>
      [true, false].some(
        (yes) =>
          answerProvesInnocence(card, q, yes, role) &&
          card.variants.some((v) => (yesNo(card, v.values, q) === ANSWER_YES) === yes),
      ),
    );
    expect(found).toBe(true);
  });

  it('중립 질문은 어떤 답이 나와도 두 쟁점 진위를 확정하지 않는다', () => {
    for (const r of ROLES) {
      const q = card.questions.find((x) => x.id === card.neutralQuestion[r])!;
      expect(q.askedBy).toBe(r);
      expect(answerDeterminesIssue(card, q), q.id).toBe(false);
    }
  });

  it('곁가지 사실은 어떤 값이어도 쟁점을 "참"으로 확정하지 않는다 (유죄는 쟁점 질문으로만 드러남)', () => {
    const all = satisfyingAssignments(card);
    const issueFacts = [card.issues.A.factId, card.issues.B.factId];
    for (const f of card.facts) {
      if (issueFacts.includes(f.id)) continue;
      for (const fv of [true, false]) {
        const sub = all.filter((v) => v[f.id] === fv);
        for (const iss of issueFacts) {
          expect(sub.length > 0 && sub.every((v) => v[iss] === true), `${f.id}=${fv} → ${iss}=참`).toBe(false);
        }
      }
    }
  });

  it('제약을 만족하는 할당이 쟁점 조합 4종 모두에 존재한다 (제약이 쟁점을 고정하지 않음)', () => {
    const combos = new Set(satisfyingAssignments(card).map((v) => issueComboOf(card, v)));
    expect([...combos].sort()).toEqual([...ISSUE_COMBO_KEYS].sort());
  });

  it('공개 상황에 비공개 사실 문장이 그대로 들어 있지 않다', () => {
    for (const f of card.facts) {
      for (const t of [f.trueText, f.falseText]) expect(card.situation.includes(t.replace(/\.$/, '')), t).toBe(false);
    }
  });
});

/* ───────────── 4. 망가뜨린 사본 거부 (세 사건 모두) ───────────── */

describe.each(CASES.map((c) => [c.id, c] as const))('망가뜨린 사본 거부: %s', (_id, card) => {
  const firstOf = (c: CaseCard, role: Role, pred: (q: QuestionDef) => boolean = () => true) =>
    c.questions.find((q) => q.askedBy === role && pred(q))!;
  const isIssueFact = (c: CaseCard, f: string) => f === c.issues.A.factId || f === c.issues.B.factId;

  it('원본은 사본을 고쳐도 그대로 통과한다', () => {
    broken(card, (c) => (c.questions[0]!.text = 'x'.repeat(30)));
    expect(validateCase(card)).toEqual([]);
  });

  it('16자 질문', () => {
    const text16 = '어제 설거지 정말 네가 했어?';
    expect(graphemeLength(text16)).toBe(16);
    const errors = broken(card, (c) => (c.questions[0]!.text = text16));
    expectError(errors, card.questions[0]!.id, '15자', '16자');
  });

  it('숨은 제어문자(\\u{200B}) 질문', () => {
    const errors = broken(card, (c) => (c.questions[1]!.text = '어제\u{200B} 장 봤어?'));
    expectError(errors, card.questions[1]!.id, '숨은 제어문자');
  });

  it('줄바꿈 질문', () => {
    const errors = broken(card, (c) => (c.questions[2]!.text = '어제\n장 봤어?'));
    expectError(errors, card.questions[2]!.id, '줄바꿈');
  });

  it('앞뒤 공백·분해형(NFD) 문구', () => {
    expectError(broken(card, (c) => (c.questions[0]!.text = ` ${c.questions[0]!.text}`)), card.questions[0]!.id, 'NFC');
    const nfd = card.questions[0]!.text.normalize('NFD');
    expect(nfd).not.toBe(card.questions[0]!.text);
    expectError(broken(card, (c) => (c.questions[0]!.text = nfd)), card.questions[0]!.id, 'NFC');
  });

  it('질문 7개', () => {
    const errors = broken(card, (c) => c.questions.splice(c.questions.indexOf(c.questions.find((q) => q.id !== c.neutralQuestion.A && q.id !== c.neutralQuestion.B && !isIssueFact(c, q.factId))!), 1));
    expectError(errors, '정확히 8개', '7개');
    expectError(errors, '4개여야', '3개');
  });

  it('질문 9개 / 한쪽 5개', () => {
    const errors = broken(card, (c) => c.questions.push({ ...c.questions[0]!, id: 'extra-q', text: '정말 그랬어?' }));
    expectError(errors, '정확히 8개', '9개');
    expectError(errors, `배역 ${card.questions[0]!.askedBy}`, '5개');
  });

  it('질문 id 중복·문구 중복·없는 사실·yesWhen 비boolean·askedBy 잘못', () => {
    expectError(broken(card, (c) => (c.questions[1]!.id = c.questions[0]!.id)), '질문 id', '중복');
    expectError(broken(card, (c) => (c.questions[1]!.text = c.questions[0]!.text)), '문구', '중복');
    expectError(broken(card, (c) => (c.questions[3]!.factId = 'ghost_X')), card.questions[3]!.id, 'ghost_X');
    expectError(broken(card, (c) => ((c.questions[3] as any).yesWhen = 'yes')), card.questions[3]!.id, 'yesWhen');
    expectError(broken(card, (c) => ((c.questions[3] as any).askedBy = 'C')), card.questions[3]!.id, 'askedBy');
  });

  it.each(ROLES)('자기 쟁점 묻기 (배역 %s)', (role) => {
    const target = firstOf(card, role, (q) => !isIssueFact(card, q.factId));
    const errors = broken(card, (c) => (c.questions.find((q) => q.id === target.id)!.factId = c.issues[role].factId));
    expectError(errors, target.id, '자기 쟁점');
  });

  it.each(ROLES)('배역 %s가 상대 쟁점을 묻는 질문이 하나도 없음', (role) => {
    const opp = card.issues[other(role)].factId;
    const errors = broken(card, (c) => {
      const filler = c.questions.find((q) => q.askedBy === role && !isIssueFact(c, q.factId))!.factId;
      for (const q of c.questions) if (q.askedBy === role && q.factId === opp) q.factId = filler;
    });
    expectError(errors, `배역 ${role}`, '상대 쟁점');
  });

  it.each(ROLES)('중립 질문(%s)이 쟁점을 묻기', (role) => {
    const nid = card.neutralQuestion[role];
    const errors = broken(card, (c) => (c.questions.find((q) => q.id === nid)!.factId = c.issues[other(role)].factId));
    expectError(errors, `중립 질문 ${role}`, '쟁점 사실');
  });

  it('중립 질문이 없음·남의 질문', () => {
    expectError(broken(card, (c) => (c.neutralQuestion.B = 'no-such-q')), '중립 질문 B', 'no-such-q');
    expectError(broken(card, (c) => (c.neutralQuestion.A = c.neutralQuestion.B)), '중립 질문 A', '배역 B의 질문');
  });

  it('쟁점 형식: role 불일치·같은 사실·없는 사실·빈 문장', () => {
    expectError(broken(card, (c) => ((c.issues.A as any).role = 'B')), '쟁점 A', 'role');
    expectError(broken(card, (c) => (c.issues.B.factId = c.issues.A.factId)), '같은 사실');
    expectError(broken(card, (c) => (c.issues.B.factId = 'ghost_B')), '쟁점 B', 'ghost_B');
    expectError(broken(card, (c) => (c.issues.A.text = '  ')), '쟁점 A', '비어');
  });

  it('기본 정보: 빈 제목·빈 상황·빈 배역 이름·같은 배역 이름·상황 줄바꿈', () => {
    expectError(broken(card, (c) => (c.title = '')), '제목');
    expectError(broken(card, (c) => (c.situation = '   ')), '공개 상황');
    expectError(broken(card, (c) => (c.characters.B = '')), '배역 B');
    expectError(broken(card, (c) => (c.characters.B = c.characters.A)), '이름이 같습니다');
    expectError(broken(card, (c) => (c.situation = `${c.situation}\n추가 줄`)), '공개 상황', '줄바꿈');
    expectError(broken(card, (c) => (c.id = '')), '사건 id');
  });

  it('사실: id 중복·참/거짓 문장 같음·빈 문장·제어문자', () => {
    expectError(broken(card, (c) => c.facts.push({ ...c.facts[0]! })), '사실 id', '중복');
    expectError(broken(card, (c) => (c.facts[2]!.falseText = c.facts[2]!.trueText)), card.facts[2]!.id, '같습니다');
    expectError(broken(card, (c) => (c.facts[3]!.trueText = '')), card.facts[3]!.id, '참 문장');
    expectError(broken(card, (c) => (c.facts[3]!.falseText = '숨은\u{200B}문자.')), card.facts[3]!.id, '숨은 제어문자');
  });

  it('제약: 없는 사실 참조·알 수 없는 종류·빈 이유·리터럴 부족·개수 부족', () => {
    expectError(
      broken(card, (c) => c.constraints.push({ kind: 'implies', if: { fact: 'ghost_A', value: true }, then: { fact: c.facts[0]!.id, value: true }, reason: '테스트' })),
      '없는 사실',
      'ghost_A',
    );
    expectError(broken(card, (c) => ((c.constraints[0] as any).kind = 'xor')), '제약 #1', 'xor');
    expectError(broken(card, (c) => (c.constraints[0]!.reason = '')), '제약 #1', 'reason');
    expectError(
      broken(card, (c) => c.constraints.push({ kind: 'atMostOne', lits: [{ fact: c.facts[0]!.id, value: true }], reason: '한 개' })),
      'lits',
      '2개 이상',
    );
    expectError(broken(card, (c) => c.constraints.splice(2)), '제약은 최소 3개', '2개');
  });

  it.each(card.constraints.map((c, i) => [i + 1, c] as const))('제약 #%i 위반 변형', (_n, constraint) => {
    const vid = card.variants[0]!.id;
    const errors = broken(card, (c) => violate(constraint, c.variants[0]!.values));
    expect(errors).toContain(`변형 ${vid}: 제약 위반 — ${constraint.reason}`);
  });

  it('atLeastOne 제약 위반도 잡는다', () => {
    const [f0, f1] = [card.facts[0]!.id, card.facts[1]!.id];
    const errors = broken(card, (c) => {
      c.constraints.push({ kind: 'atLeastOne', lits: [{ fact: f0, value: true }, { fact: f1, value: true }], reason: '둘 중 하나는 참' });
      c.variants[0]!.values[f0] = false;
      c.variants[0]!.values[f1] = false;
    });
    expectError(errors, `변형 ${card.variants[0]!.id}: 제약 위반 — 둘 중 하나는 참`);
  });

  it.each(ISSUE_COMBO_KEYS.map((k) => [k] as const))('쟁점 조합 %s 누락', (combo) => {
    const errors = broken(card, (c) => (c.variants = c.variants.filter((v) => issueComboOf(c, v.values) !== combo)));
    expectError(errors, `쟁점 조합 ${combo}`, '없습니다');
  });

  it('값이 완전히 같은 변형 중복', () => {
    const errors = broken(card, (c) => c.variants.push({ id: 'dup-v', values: { ...c.variants[0]!.values } }));
    expectError(errors, '변형 dup-v', card.variants[0]!.id, '완전히 같습니다');
  });

  it('변형 id 중복', () => {
    const errors = broken(card, (c) => (c.variants[1]!.id = c.variants[0]!.id));
    expectError(errors, '변형 id', '중복');
  });

  it('사실 값 누락·비boolean·여분 키', () => {
    const f = card.facts[2]!.id;
    expectError(broken(card, (c) => delete c.variants[0]!.values[f]), `변형 ${card.variants[0]!.id}`, f, '누락');
    expectError(broken(card, (c) => ((c.variants[0]!.values as any)[f] = 'yes')), f, 'true/false');
    expectError(broken(card, (c) => (c.variants[0]!.values.extra_A = true)), 'extra_A', '여분');
  });

  it('변형 4개 미만', () => {
    const errors = broken(card, (c) => (c.variants = c.variants.slice(0, 3)));
    expectError(errors, '변형은 최소 4개', '3개');
  });

  it('사과 판정 키 (카드·쟁점·변형·변형 값)', () => {
    expectError(broken(card, (c) => ((c as any).apology = 'A')), 'card.apology', '사과 판정 키');
    expectError(broken(card, (c) => ((c as any).whoShouldApologize = { A: true })), 'whoShouldApologize');
    expectError(broken(card, (c) => ((c.issues.B as any).blame = true)), 'card.issues.B.blame');
    expectError(broken(card, (c) => ((c.variants[0] as any).sorry = 'B')), 'card.variants[0].sorry');
    expectError(broken(card, (c) => ((c.variants[1] as any).atFault = 'A')), 'atFault');
    const errors = broken(card, (c) => (c.variants[0]!.values.guilty_B = true));
    expectError(errors, 'guilty_B', '사과 판정 키');
    expectError(errors, 'guilty_B', '여분');
  });

  it('변형 메모에 사과 판정 문구', () => {
    const errors = broken(card, (c) => (c.variants[0]!.note = `${c.characters.B}가 사과해야 한다`));
    expectError(errors, 'card.variants[0].note', '사과 판정 문구');
  });

  it('객체가 아닌 입력·빈 객체도 예외 없이 오류 목록을 돌려준다', () => {
    expect(validateCase(null as unknown as CaseCard)).toEqual(['사건 카드가 객체가 아닙니다.']);
    const errors = validateCase({} as CaseCard);
    expect(errors.length).toBeGreaterThan(5);
    const partial = broken(card, (c) => {
      (c as any).questions = [null, 42];
      (c as any).variants = [null, { id: 'x' }];
      (c as any).constraints = [null];
    });
    expect(partial.length).toBeGreaterThan(0);
  });
});

/* ───────────── 5. validateCases 사건 간 검사·보조 함수 ───────────── */

describe('validateCases 사건 간 검사', () => {
  it('사건 id 중복 (같은 사건 두 번 → 질문 id도 사건 간 중복)', () => {
    const results = validateCases([walletDishes, clone(walletDishes)]);
    expect(results).toHaveLength(2);
    expect(results[0]!.errors).toEqual([]);
    expectError(results[1]!.errors, "사건 id 'wallet-dishes'", '중복');
    expectError(results[1]!.errors, "질문 id 'wd-q1'", '사건 간 중복');
    expect(hasCaseErrors(results)).toBe(true);
    expect(() => assertValidCases([walletDishes, clone(walletDishes)])).toThrow(/사건 카드 검증 실패/);
  });

  it('다른 사건과 질문 id가 겹치면 거부 (사건 안에서는 유일해도)', () => {
    const gp = clone(groupProject);
    gp.questions[0]!.id = 'wd-q1';
    gp.neutralQuestion = { ...gp.neutralQuestion };
    expect(validateCase(gp)).toEqual([]);
    const results = validateCases([walletDishes, gp, bandRoom]);
    expect(results.map((r) => r.caseId)).toEqual(DEFAULT_CASE_ORDER);
    expect(results[0]!.errors).toEqual([]);
    expectError(results[1]!.errors, "질문 id 'wd-q1'", 'wallet-dishes', '사건 간 중복');
    expect(results[2]!.errors).toEqual([]);
  });

  it('망가진 사건 하나만 오류를 갖는다', () => {
    const br = clone(bandRoom);
    br.questions.pop();
    const results = validateCases([walletDishes, groupProject, br]);
    expect(results[0]!.errors).toEqual([]);
    expect(results[1]!.errors).toEqual([]);
    expectError(results[2]!.errors, '정확히 8개');
  });
});

describe('보조 함수', () => {
  it('constraintHolds', () => {
    const imp: FactConstraint = { kind: 'implies', if: { fact: 'x', value: true }, then: { fact: 'y', value: false }, reason: 'r' };
    expect(constraintHolds(imp, { x: true, y: false })).toBe(true);
    expect(constraintHolds(imp, { x: true, y: true })).toBe(false);
    expect(constraintHolds(imp, { x: false, y: true })).toBe(true);
    const amo: FactConstraint = { kind: 'atMostOne', lits: [{ fact: 'x', value: true }, { fact: 'y', value: true }, { fact: 'z', value: false }], reason: 'r' };
    expect(constraintHolds(amo, { x: true, y: false, z: true })).toBe(true);
    expect(constraintHolds(amo, { x: true, y: false, z: false })).toBe(false);
    expect(constraintHolds(amo, { x: false, y: false, z: true })).toBe(true);
    const alo: FactConstraint = { kind: 'atLeastOne', lits: [{ fact: 'x', value: true }, { fact: 'y', value: false }], reason: 'r' };
    expect(constraintHolds(alo, { x: false, y: true })).toBe(false);
    expect(constraintHolds(alo, { x: false, y: false })).toBe(true);
  });

  it('isApologyKey: 낱말 단위로 판단 (default·overwrite_A 등은 통과)', () => {
    for (const k of ['apology', 'apologyFirst', 'whoApologizes', 'sorry', 'blame', 'guilty_B', 'atFault', 'fault', 'culprit', 'is-guilty', '사과대상']) {
      expect(isApologyKey(k), k).toBe(true);
    }
    for (const k of ['default', 'overwrite_A', 'backup_B', 'values', 'note', 'id', 'trueText', 'askedBy', 'yesWhen', 'neutralQuestion']) {
      expect(isApologyKey(k), k).toBe(false);
    }
  });

  it('issueComboOf', () => {
    const v = groupProject.variants;
    expect(v.map((x) => issueComboOf(groupProject, x.values))).toEqual(['TT', 'TT', 'TF', 'TF', 'FT', 'FT', 'FF', 'FF']);
    expect(issueComboOf(groupProject, {})).toBeNull();
  });
});
