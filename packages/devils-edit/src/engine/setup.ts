/**
 * 판 준비: 역할 배정(SPEC 1.1)·사실표 변형 선택(SPEC 1.2)·브리핑 상태 생성 (엔진 내부 — 소유: 엔진 작업자)
 */
import { BRIEFING_MS, TUTORIAL_EXTRA_MS } from '../config';
import { DEFAULT_CASE_ORDER, getCase } from '../content/index';
import { pick, rngFor } from '../rng';
import type { CaseCard, GameState, Player, Role, RoundSummary, SeatId, TruthVariant } from '../types';
import { firstSpeakerForRound } from './rules';

/**
 * SPEC 1.1 역할 배정.
 * 후보 순서 p[(2r)%N], p[(2r+1)%N], … 에서 접속 중인 사람을 우선해 앞의 두 명(x, y)이 배역.
 * 접속자가 2명 미만이면 접속 여부를 무시하고 후보 순서대로. 나머지는 모두 배심원(입장 순서 유지, 끊겨 있어도 배심원).
 *
 * A/B 라벨(= 누가 먼저 말하는가): 첫 발언 "배역"은 판마다 교대(firstSpeakerForRound)하고,
 * 그 배역은 두 사람 중 지금까지 첫 발언 횟수가 적은 사람에게 준다. 동률이면 직전 판에 먼저 말하지 않은 사람,
 * 그래도 같으면 x가 A. → 배역 기준 교대와 사람 기준 교대를 함께 만족한다(N=3, 3판이면 세 사람이 한 번씩 먼저 말함).
 */
export function assignRoles(
  players: readonly Player[],
  roundIndex: number,
  history: readonly Pick<RoundSummary, 'roles' | 'firstSpeaker'>[] = [],
): { A: SeatId; B: SeatId; jurors: SeatId[] } {
  const n = players.length;
  if (n < 2) throw new Error('역할 배정에는 최소 2명이 필요해요.');
  const order = Array.from({ length: n }, (_, i) => players[(2 * roundIndex + i) % n]!);
  const online = order.filter((p) => p.connected);
  const pool = online.length >= 2 ? online : order;
  const x = pool[0]!.seatId;
  const y = pool[1]!.seatId;

  const counts = new Map<SeatId, number>();
  let prevFirst: SeatId | null = null;
  for (const h of history) {
    if (!h.firstSpeaker) continue;
    const seat = h.roles[h.firstSpeaker];
    counts.set(seat, (counts.get(seat) ?? 0) + 1);
    prevFirst = seat;
  }
  const firstRole: Role = firstSpeakerForRound(roundIndex);
  const cx = counts.get(x) ?? 0;
  const cy = counts.get(y) ?? 0;
  let firstSeat: SeatId;
  if (cx !== cy) firstSeat = cx < cy ? x : y;
  else if (prevFirst === x) firstSeat = y;
  else if (prevFirst === y) firstSeat = x;
  else firstSeat = firstRole === 'A' ? x : y; // 기본: x가 A
  const secondSeat = firstSeat === x ? y : x;
  const A = firstRole === 'A' ? firstSeat : secondSeat;
  const B = firstRole === 'A' ? secondSeat : firstSeat;
  const jurors = players.filter((p) => p.seatId !== A && p.seatId !== B).map((p) => p.seatId);
  return { A, B, jurors };
}

/** 쟁점 조합 4종 (A 쟁점 진위, B 쟁점 진위): TT, TF, FT, FF */
export const ISSUE_COMBOS: readonly (readonly [boolean, boolean])[] = [
  [true, true],
  [true, false],
  [false, true],
  [false, false],
];

/** 사건 순서: options.caseOrder(비어 있지 않을 때) 또는 DEFAULT_CASE_ORDER 를 순환 */
export function caseIdForRound(s: Pick<GameState, 'options'>, roundIndex: number): string {
  const order = s.options.caseOrder && s.options.caseOrder.length > 0 ? s.options.caseOrder : DEFAULT_CASE_ORDER;
  return order[roundIndex % order.length]!;
}

/**
 * SPEC 1.2 변형 선택.
 * rngFor(seed, `m${match}:r${r}:variant`)로 먼저 쟁점 조합 4종 중 하나를 균등 선택 → 그 조합의 변형 중 하나를 균등 선택.
 * (콘텐츠 검증이 4조합 모두를 보장하지만, 혹시 빠진 조합이 있으면 존재하는 조합끼리 균등하게 고른다.)
 * override가 있으면 그 변형을 쓴다(없는 id면 프로그래머 오류로 throw).
 */
export function chooseVariant(card: CaseCard, seed: string, match: number, roundIndex: number, override?: string): TruthVariant {
  if (override !== undefined) {
    const v = card.variants.find((x) => x.id === override);
    if (!v) throw new Error(`variantOverride: 사건 ${card.id}에 변형 ${override}이(가) 없어요.`);
    return v;
  }
  const rand = rngFor(seed, `m${match}:r${roundIndex}:variant`);
  const fa = card.issues.A.factId;
  const fb = card.issues.B.factId;
  const groups = ISSUE_COMBOS.map(([a, b]) => card.variants.filter((v) => v.values[fa] === a && v.values[fb] === b)).filter(
    (g) => g.length > 0,
  );
  if (groups.length === 0) throw new Error(`사건 ${card.id}: 고를 수 있는 변형이 없어요.`);
  const group = pick(rand, groups);
  return pick(rand, group);
}

/**
 * 판 r을 시작한다(입력 s를 직접 수정 — 호출자가 복제본을 넘긴다).
 * phase 'round', roundIndex r, 역할·변형·첫 발언자·브리핑 설정. status 'live', stage 'briefing'.
 */
export function beginRound(s: GameState, roundIndex: number, now: number): void {
  const card = getCase(caseIdForRound(s, roundIndex));
  const override = s.options.variantOverride ? s.options.variantOverride[roundIndex] : undefined;
  const variant = chooseVariant(card, s.seed, s.match, roundIndex, override);
  const { A, B, jurors } = assignRoles(s.players, roundIndex, s.history);
  const tutorial = roundIndex === 0;
  s.phase = 'round';
  s.roundIndex = roundIndex;
  s.round = {
    index: roundIndex,
    caseId: card.id,
    variantId: variant.id,
    roles: { A, B },
    jurors,
    firstSpeaker: firstSpeakerForRound(roundIndex),
    stage: 'briefing',
    status: 'live',
    incompleteReason: null,
    unrankedReason: null,
    forfeitedBy: null,
    briefing: {
      startedAt: now,
      deadline: now + BRIEFING_MS + (tutorial ? TUTORIAL_EXTRA_MS : 0),
      ready: { A: false, B: false },
      accessibility: { A: false, B: false },
      tutorial,
    },
    debate: null,
    cut: null,
    jury: null,
    reveal: null,
  };
}
