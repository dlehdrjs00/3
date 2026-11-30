/**
 * 규칙 적합성 검토용 보조 함수 (소유: 규칙 검토자, tests/review/rules-*.test.ts 전용)
 *
 * 엔진 작업자의 픽스처(packages/devils-edit/test/helpers/engine-fixtures.ts)를 그대로 쓰되,
 * 검토에 필요한 몇 가지(사건 순환 기본값, 변형 고정, 좌석 시점 뷰, 자유 줄 제출)를 덧붙인다.
 */
import { expect } from 'vitest';
import { TURN_COUNT } from '../../packages/devils-edit/src/config';
import { applyCommand, caseOf, seatOfRole, setPresence, tick } from '../../packages/devils-edit/src/engine/index';
import { speakerOf } from '../../packages/devils-edit/src/engine/rules';
import { viewFor } from '../../packages/devils-edit/src/views/index';
import type { GameOptions, GameState, GameView, LineInput, Role, SeatId } from '../../packages/devils-edit/src/types';
import {
  T0,
  currentSpeaker,
  makeLobby,
  ok,
  rejectCode,
  tk,
  toDebate,
  turnClose,
  turnOpen,
} from '../../packages/devils-edit/test/helpers/engine-fixtures';

export { T0, currentSpeaker, makeLobby, ok, rejectCode, tk, toDebate, turnClose, turnOpen };

/** 사건 1(지갑과 설거지) + 변형 고정 옵션 */
export function wd(variant?: string, extra: GameOptions = {}): GameOptions {
  return { caseOrder: ['wallet-dishes'], ...(variant ? { variantOverride: { 0: variant } } : {}), ...extra };
}

/** n명 로비 → 시작 (방장 s0) */
export function startGame(n: number, options: GameOptions = wd(), seed = 'review-seed', now = T0 + 100): GameState {
  return ok(makeLobby(n, options, seed), 's0', 'start', {}, now);
}

/** 시작 → 공방(두 배역 준비) */
export function debateOf(n = 3, options: GameOptions = wd(), seed = 'review-seed'): GameState {
  return toDebate(startGame(n, options, seed), T0 + 1_000);
}

export function seatA(s: GameState): SeatId {
  return seatOfRole(s, 'A');
}
export function seatB(s: GameState): SeatId {
  return seatOfRole(s, 'B');
}

/** 현재 턴 발언자가 at에 제출 (성공 기대) */
export function submitAt(s: GameState, lines: LineInput[], at = turnOpen(s)): GameState {
  const d = s.round!.debate!;
  return ok(s, seatOfRole(s, currentSpeaker(s)), 'submitTurn', { turnIndex: d.turnIndex, lines }, at);
}

/** 현재 턴 발언자가 at에 제출 (거절 기대 — 코드 반환, 상태 불변 확인) */
export function submitReject(s: GameState, lines: unknown, at = turnOpen(s)): string {
  const d = s.round!.debate!;
  return rejectCode(s, seatOfRole(s, currentSpeaker(s)), 'submitTurn', { turnIndex: d.turnIndex, lines }, at);
}

/** 현재 턴에 lines 제출(null이면 미제출) → 그 턴 마감까지 tick */
export function play(s: GameState, lines: LineInput[] | null): GameState {
  const close = turnClose(s);
  const s2 = lines ? submitAt(s, lines) : s;
  return tk(s2, close);
}

/** 좌석 시점 뷰 (JSON 왕복 — 실제로 전송되는 모양) */
export function viewOf(s: GameState, seat: SeatId, now = T0): GameView {
  return JSON.parse(JSON.stringify(viewFor(s, seat, now))) as GameView;
}

/** 규칙을 지키는 기본 1줄: 밀린 답 → 강제 질문이면 중립 질문 → 아니면 자유 줄 */
export function politeLine(s: GameState, freeText?: string): LineInput[] {
  const d = s.round!.debate!;
  const sp = currentSpeaker(s);
  if (d.queues[sp].length > 0) return [{ kind: 'answer' }];
  const oppFuture = Array.from({ length: TURN_COUNT }, (_, t) => t).filter(
    (t) => t > d.turnIndex && speakerOf(t, d.firstSpeaker) !== sp,
  ).length;
  if (d.questionsAsked[sp] === 0 && oppFuture >= 1) {
    // 사건 카드의 '중립 질문 아닌' 첫 질문(없으면 중립 질문)
    const card = caseOf(s);
    const mine = card.questions.filter((q) => q.askedBy === sp);
    const pickQ = mine.find((q) => q.id !== card.neutralQuestion[sp]) ?? mine[0]!;
    return [{ kind: 'question', questionId: pickQ.id }];
  }
  return [{ kind: 'free', text: freeText ?? `${sp} ${d.turnIndex + 1}턴` }];
}

/** 12턴을 politeLine으로 채워 발췌 단계로 */
export function politeDebate(s: GameState): GameState {
  let x = s;
  while (x.round!.stage === 'debate' && x.round!.debate!.turnIndex < TURN_COUNT) x = play(x, politeLine(x));
  expect(x.round!.stage).toBe('cut');
  return x;
}

/** 역할 → 좌석 */
export function seatOf(s: GameState, role: Role): SeatId {
  return seatOfRole(s, role);
}

export { applyCommand, setPresence, tick, viewFor };
