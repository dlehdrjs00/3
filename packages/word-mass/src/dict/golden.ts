/**
 * 골든 대화·연습 대본 재생기(순수 함수, 브라우저에서도 동작).
 *
 * 콘텐츠 검사(tests/content.test.ts)와 클라이언트·검수 도구가 함께 쓴다.
 * 서버 어댑터의 send 판정 순서를 그대로 따른다:
 *   분석 오류 → 잘못된 뜻 선택 → 뜻 미선택 → 잔액 확인(checkMoves) → 전부 충분할 때만 applyMoves.
 * 거절된 턴은 잔액을 바꾸지 않는다(문장 전체 거절, 초안은 남는다).
 */
import type {
  Analysis,
  CompiledDict,
  GoldenTurn,
  MoveLine,
  PracticeScript,
  Seat,
  SenseChoice,
  Shortage,
} from '../contracts.ts';
import { analyze } from '../analyzer/index.ts';
import { applyMoves, checkMoves, initialBalances, invariantViolations, type Balances } from '../ledger/pure.ts';

/** 재생에 필요한 턴 정보(GoldenTurn의 일부) */
export interface ReplayTurn {
  seat: Seat;
  text: string;
  choices?: GoldenTurn['choices'];
}

/**
 * {표면형, 뜻} 선택을 분석 구간(SenseChoice)으로 바꾼다.
 * 같은 표면형이 한 문장에 여러 번 나오면 그 표면형의 모든 미선택 구간에 같은 뜻을 고른다.
 * 맞는 구간이 없는 선택은 버린다(그러면 분석이 SENSE_REQUIRED로 남아 재생이 거절을 보고한다).
 */
export function resolveChoices(first: Analysis, choices: GoldenTurn['choices']): SenseChoice[] {
  const out: SenseChoice[] = [];
  for (const c of choices ?? []) {
    for (const p of first.pendingSenses) {
      if (p.surface !== c.surface) continue;
      if (!p.candidates.some((k) => k.lexemeId === c.lexemeId)) continue;
      out.push({ start: p.start, end: p.end, surface: p.surface, lexemeId: c.lexemeId });
    }
  }
  return out;
}

/** 원문을 분석하고, 뜻 선택이 있으면 그 선택으로 다시 분석한다. */
export function analyzeTurn(dict: CompiledDict, text: string, choices?: GoldenTurn['choices']): Analysis {
  const first = analyze(text, dict);
  if (!choices || choices.length === 0 || first.pendingSenses.length === 0) return first;
  return analyze(text, dict, { choices: resolveChoices(first, choices) });
}

export type ReplayCode = 'EMPTY_MESSAGE' | 'ANALYSIS_ERROR' | 'SENSE_INVALID' | 'SENSE_REQUIRED' | 'INSUFFICIENT';

export interface ReplayStep {
  index: number;
  seat: Seat;
  text: string;
  analysis: Analysis;
  status: 'accepted' | 'rejected';
  /** 거절 사유(서버 거절 코드와 같은 이름) */
  code?: ReplayCode;
  shortages?: Shortage[];
  /** 확정된 이동 내역(수락·거절 모두 분석 결과 그대로) */
  moves: MoveLine[];
  /** 이 턴 처리 뒤 잔액(거절이면 직전과 같다) */
  after: Balances;
}

/** 한 턴을 판정한다. 수락이면 새 잔액, 거절이면 같은 잔액을 돌려준다. */
export function judgeTurn(dict: CompiledDict, bal: Balances, turn: ReplayTurn): Omit<ReplayStep, 'index'> {
  const a = analyzeTurn(dict, turn.text, turn.choices);
  const base = { seat: turn.seat, text: turn.text, analysis: a, moves: a.moves };
  if (a.errors.length > 0) {
    const code: ReplayCode = a.errors.every((e) => e.code === 'EMPTY') ? 'EMPTY_MESSAGE' : 'ANALYSIS_ERROR';
    return { ...base, status: 'rejected', code, after: bal };
  }
  if (a.invalidChoices.length > 0) return { ...base, status: 'rejected', code: 'SENSE_INVALID', after: bal };
  if (a.pendingSenses.length > 0) return { ...base, status: 'rejected', code: 'SENSE_REQUIRED', after: bal };
  if (!a.ok) return { ...base, status: 'rejected', code: 'ANALYSIS_ERROR', after: bal };
  const check = checkMoves(bal, turn.seat, a.moves);
  if (!check.ok) return { ...base, status: 'rejected', code: 'INSUFFICIENT', shortages: check.shortages, after: bal };
  return { ...base, status: 'accepted', after: applyMoves(bal, turn.seat, a.moves) };
}

/** 독립 초기 상태(모든 이동 표제어 1:1, 또는 주어진 잔액)에서 턴들을 차례로 재생한다. */
export function replayTurns(dict: CompiledDict, turns: readonly ReplayTurn[], start?: Balances): ReplayStep[] {
  let bal = start ?? initialBalances(dict.movingIds);
  const steps: ReplayStep[] = [];
  turns.forEach((turn, index) => {
    const step = judgeTurn(dict, bal, turn);
    steps.push({ index, ...step });
    bal = step.after;
  });
  return steps;
}

/** 연습 대본을 턴 목록으로 편다: 나(A) → 연습 상대(B) 순서. */
export function practiceTurns(script: PracticeScript): ReplayTurn[] {
  const out: ReplayTurn[] = [];
  for (const t of script.turns) {
    out.push({ seat: 'A', text: t.you });
    out.push({ seat: 'B', text: t.partner });
  }
  return out;
}

export interface GoldenReport {
  steps: ReplayStep[];
  /** 기대와 다른 턴(원문 없이 위치·사유만) */
  mismatches: Array<{ index: number; expected: string; actual: string }>;
  acceptedCount: number;
  /** 수락된 턴의 좌석 순서 */
  acceptedSeats: Seat[];
  /** 매 턴 뒤 불변식(합계 2·음수 없음) 위반 */
  invariantProblems: Array<{ index: number; problems: string[] }>;
  /** 순간 기록(M6): 의미를 바꿔 쓴 순간·부족해서 포기한 순간 */
  moments: Array<{ index: number; seat: Seat; moment: 'rephrase' | 'giveup'; status: 'accepted' | 'rejected' }>;
}

/** 골든 대화를 재생하고 기대(수락 / expectReject)와 비교한다. */
export function checkGolden(dict: CompiledDict, golden: readonly GoldenTurn[]): GoldenReport {
  const steps = replayTurns(dict, golden);
  const mismatches: GoldenReport['mismatches'] = [];
  const invariantProblems: GoldenReport['invariantProblems'] = [];
  const moments: GoldenReport['moments'] = [];
  const acceptedSeats: Seat[] = [];
  steps.forEach((s, i) => {
    const t = golden[i];
    const expected = t.expectReject ?? 'accepted';
    const actual = s.status === 'accepted' ? 'accepted' : (s.code as string);
    if (expected !== actual) mismatches.push({ index: i, expected, actual });
    if (s.status === 'accepted') acceptedSeats.push(s.seat);
    const problems = invariantViolations(s.after, dict.movingIds);
    if (problems.length) invariantProblems.push({ index: i, problems });
    if (t.moment) moments.push({ index: i, seat: t.seat, moment: t.moment, status: s.status });
  });
  return { steps, mismatches, acceptedCount: acceptedSeats.length, acceptedSeats, invariantProblems, moments };
}
