/**
 * E6 시뮬레이션 · 문장 의미와 상식 추론 (소유: 시뮬레이션 작업자)
 *
 * 사람 배심원은 창에 보인 질문 문장을 읽고 "이 질문이 어느 사실을 묻는지", "'응'이면 무엇이 참인지"를 안다.
 * 또 공개 상황에서 상식(예: 장을 안 봤으면 버릴 영수증도 없다)을 끌어낸다. 봇에게는 이 능력을
 * 콘텐츠의 "질문 문장 → 사실 id·yesWhen" 대응표와 사실 사이 제약으로 흉내 낸다.
 *
 * 여기에는 사실값(변형)이 전혀 없다. 사실값은 배역 봇만 자기 사실표(뷰에서 보이는 정보)로 따로 받는다.
 */
import { ANSWER_NO, ANSWER_YES } from '../packages/devils-edit/src/config';
import { other, scoreBallot } from '../packages/devils-edit/src/engine/rules';
import type { CaseCard, FactConstraint, FactLit, Role, Verdict } from '../packages/devils-edit/src/types';

/** 질문 문장의 의미 (사실값 없음) */
export interface QuestionMeaning {
  id: string;
  askedBy: Role;
  text: string;
  factId: string;
  yesWhen: boolean;
}

/** 사건 하나의 공개 의미 정보 (사실값 없음) */
export interface CaseSemantics {
  caseId: string;
  issueFact: { A: string; B: string };
  questions: QuestionMeaning[];
  byId: Map<string, QuestionMeaning>;
  byText: Map<string, QuestionMeaning>;
  constraints: FactConstraint[];
  neutral: { A: string; B: string };
}

const SEM_CACHE = new Map<string, CaseSemantics>();

/** 사건 카드에서 의미 정보만 뽑는다(변형·사실값은 버린다) */
export function semanticsOf(card: CaseCard): CaseSemantics {
  const hit = SEM_CACHE.get(card.id);
  if (hit) return hit;
  const questions = card.questions.map((q) => ({
    id: q.id,
    askedBy: q.askedBy,
    text: q.text,
    factId: q.factId,
    yesWhen: q.yesWhen,
  }));
  const byText = new Map<string, QuestionMeaning>();
  for (const q of questions) {
    if (byText.has(q.text)) throw new Error(`[sim] 사건 ${card.id}: 같은 질문 문장이 둘 — 문장으로 질문을 구별할 수 없어요.`);
    byText.set(q.text, q);
  }
  const sem: CaseSemantics = {
    caseId: card.id,
    issueFact: { A: card.issues.A.factId, B: card.issues.B.factId },
    questions,
    byId: new Map(questions.map((q) => [q.id, q])),
    byText,
    constraints: structuredClone(card.constraints),
    neutral: { A: card.neutralQuestion.A, B: card.neutralQuestion.B },
  };
  SEM_CACHE.set(card.id, sem);
  return sem;
}

/** (질문, 선서 답 글자) → 사실 리터럴. 답이 '응/아니'가 아니면 null */
export function literalOf(q: QuestionMeaning, answerText: string): FactLit | null {
  if (answerText === ANSWER_YES) return { fact: q.factId, value: q.yesWhen };
  if (answerText === ANSWER_NO) return { fact: q.factId, value: !q.yesWhen };
  return null;
}

/**
 * 상식 추론: 주어진 리터럴에서 제약을 따라 고정점까지 사실을 끌어낸다.
 * 서로 어긋나는 값이 나온 사실은 "모름"으로 돌린다(그 사실에서 더 추론하지 않음).
 */
export function deduce(sem: CaseSemantics, lits: readonly FactLit[]): Map<string, boolean> {
  const known = new Map<string, boolean>();
  const conflict = new Set<string>();
  let changed = false;
  const add = (fact: string, value: boolean) => {
    if (conflict.has(fact)) return;
    if (known.has(fact)) {
      if (known.get(fact) !== value) {
        known.delete(fact);
        conflict.add(fact);
        changed = true;
      }
      return;
    }
    known.set(fact, value);
    changed = true;
  };
  const holds = (l: FactLit) => known.get(l.fact) === l.value;
  const fails = (l: FactLit) => known.has(l.fact) && known.get(l.fact) !== l.value;
  for (const l of lits) add(l.fact, l.value);
  for (let guard = 0; guard < 100; guard++) {
    changed = false;
    for (const c of sem.constraints) {
      if (c.kind === 'implies') {
        if (holds(c.if)) add(c.then.fact, c.then.value);
        if (fails(c.then)) add(c.if.fact, !c.if.value);
      } else if (c.kind === 'atMostOne') {
        const on = c.lits.filter(holds);
        if (on.length === 1) for (const l of c.lits) if (l !== on[0]) add(l.fact, !l.value);
      } else if (c.kind === 'atLeastOne') {
        const open = c.lits.filter((l) => !holds(l) && !fails(l));
        const anyOn = c.lits.some(holds);
        if (!anyOn && open.length === 1) add(open[0]!.fact, open[0]!.value);
      }
    }
    if (!changed) break;
  }
  return known;
}

/** 끌어낸 사실로 두 쟁점 판정 (모르면 보류) */
export function issueVerdicts(sem: CaseSemantics, known: Map<string, boolean>): { A: Verdict; B: Verdict } {
  const v = (fact: string): Verdict => (known.has(fact) ? (known.get(fact) ? 'true' : 'false') : 'hold');
  return { A: v(sem.issueFact.A), B: v(sem.issueFact.B) };
}

/** 판정이 me에게 주는 상대 우위 = (scoreBallot의 내 점수) − (상대 점수). 사실값과 무관하다. */
export function advantage(me: Role, v: { A: Verdict; B: Verdict }): number {
  const s = scoreBallot({ issueA: v.A, issueB: v.B }, { A: true, B: true });
  return s[me] - s[other(me)];
}

/** 리터럴 묶음을 읽었을 때 me의 상대 우위 */
export function valueOfLiterals(sem: CaseSemantics, me: Role, lits: readonly FactLit[]): number {
  return advantage(me, issueVerdicts(sem, deduce(sem, lits)));
}
