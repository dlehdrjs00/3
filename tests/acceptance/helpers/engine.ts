/**
 * 인수 테스트 공용 도구 — 엔진 직접 구동 (검수자 작성, 구현자의 test/helpers와 독립)
 *
 * 공개 API만 쓴다: createGame · addPlayer · applyCommand · tick · nextWakeAt · seatOfRole · viewFor
 * 시간은 모두 가짜 시각(ms)으로 넘긴다. 제출은 그 턴이 열린 직후(open + 10ms)에 한다.
 */
import { expect } from 'vitest';
import { TURN_COUNT } from '../../../packages/devils-edit/src/config';
import {
  addPlayer,
  applyCommand,
  createGame,
  seatOfRole,
  tick,
  type EngineResult,
} from '../../../packages/devils-edit/src/engine/index';
import { isForcedQuestionTurn, speakerOf } from '../../../packages/devils-edit/src/engine/rules';
import { viewFor } from '../../../packages/devils-edit/src/views/index';
import type {
  GameOptions,
  GameState,
  GameView,
  LineInput,
  Role,
  SeatId,
} from '../../../packages/devils-edit/src/types';

export const T0 = 1_750_000_000_000;

/** 좌석 id: p0(방장), p1, … */
export const seat = (i: number): SeatId => `p${i}`;

/** 로비 (p0 = 방장) */
export function lobby(nicks: string[], options: GameOptions = {}, seed = 'acceptance-seed'): GameState {
  let s = createGame({
    roomId: 'room-acc',
    roomCode: 'ACPT',
    seed,
    hostSeatId: seat(0),
    hostNickname: nicks[0]!,
    now: T0,
    options,
  });
  for (let i = 1; i < nicks.length; i++) s = addPlayer(s, seat(i), nicks[i]!, T0 + i);
  return s;
}

/** 성공을 기대 */
export function okCmd(state: GameState, seatId: SeatId, type: string, payload: unknown, now: number): GameState {
  const r: EngineResult = applyCommand(state, seatId, type, payload, now);
  if (!r.ok) throw new Error(`명령 ${type} 이(가) 거절됨: ${r.code} ${r.message}`);
  return r.state;
}

/** 거절을 기대: 코드를 돌려주고, 입력 상태가 그대로인지 확인 */
export function rejCmd(state: GameState, seatId: SeatId, type: string, payload: unknown, now: number): string {
  const before = JSON.stringify(state);
  const r = applyCommand(state, seatId, type, payload, now);
  expect(JSON.stringify(state)).toBe(before);
  if (r.ok) throw new Error(`명령 ${type} 이(가) 통과함(거절 기대)`);
  return r.code;
}

export function tk(state: GameState, now: number): GameState {
  return tick(state, now) ?? state;
}

/** 로비 → 시작(T0 + 100) */
export function startGame(nicks: string[], options: GameOptions = {}, seed?: string): GameState {
  return okCmd(lobby(nicks, options, seed), seat(0), 'start', {}, T0 + 100);
}

/** 브리핑 → 두 배역 준비 → 공방 */
export function toDebate(state: GameState, now: number): GameState {
  let s = okCmd(state, seatOfRole(state, 'A'), 'ready', { ready: true }, now);
  s = okCmd(s, seatOfRole(s, 'B'), 'ready', { ready: true }, now);
  expect(s.round!.stage).toBe('debate');
  return s;
}

export function turnOpen(state: GameState, t = state.round!.debate!.turnIndex): number {
  const d = state.round!.debate!;
  return d.startedAt + t * d.turnMs;
}
export function turnClose(state: GameState, t = state.round!.debate!.turnIndex): number {
  return turnOpen(state, t) + state.round!.debate!.turnMs;
}
export function speakerNow(state: GameState): Role {
  const d = state.round!.debate!;
  return speakerOf(d.turnIndex, d.firstSpeaker);
}

/** 현재 발언자가 lines 제출 (기본: 턴이 열린 뒤 10ms) */
export function submit(state: GameState, lines: LineInput[], at = turnOpen(state) + 10): GameState {
  const d = state.round!.debate!;
  return okCmd(state, seatOfRole(state, speakerNow(state)), 'submitTurn', { turnIndex: d.turnIndex, lines }, at);
}

/** 현재 턴 마감 시각으로 tick (미제출이면 자동 확정) */
export function closeTurn(state: GameState): GameState {
  return tk(state, turnClose(state));
}

/** 제출(또는 null = 시간 초과) 후 마감 */
export function play(state: GameState, lines: LineInput[] | null): GameState {
  return closeTurn(lines ? submit(state, lines) : state);
}

/** 남은 턴을 모두 시간 초과로 넘겨 발췌 단계까지 */
export function timeoutRest(state: GameState): GameState {
  const d = state.round!.debate!;
  const s = tk(state, d.startedAt + TURN_COUNT * d.turnMs);
  expect(s.round!.stage).toBe('cut');
  return s;
}

/**
 * 규칙을 지키는 묶음 생성: 밀린 답 → (강제 질문 턴이면) 내 카드 질문 → 자유 줄.
 * burst면 둘째 줄은 자유 줄. 자유 줄 원문은 (화자, 턴, 줄)로 유일하다.
 */
export function legalBundle(state: GameState, burst: boolean, questionId: (sp: Role) => string): LineInput[] {
  const d = state.round!.debate!;
  const sp = speakerNow(state);
  const first: LineInput =
    d.queues[sp].length > 0
      ? { kind: 'answer' }
      : isForcedQuestionTurn({
            questionsAsked: d.questionsAsked[sp],
            myQueue: d.queues[sp],
            speaker: sp,
            turn: d.turnIndex,
            firstSpeaker: d.firstSpeaker,
          })
        ? { kind: 'question', questionId: questionId(sp) }
        : { kind: 'free', text: `${sp}말${d.turnIndex + 1}a` };
  if (!burst) return [first];
  return [first, { kind: 'free', text: `${sp}말${d.turnIndex + 1}b` }];
}

export function view(state: GameState, seatId: SeatId, now = T0 + 999_999): GameView {
  // 실제 전송처럼 JSON 왕복
  return JSON.parse(JSON.stringify(viewFor(state, seatId, now))) as GameView;
}

/** 객체 트리의 모든 키 */
export function allKeys(o: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(o)) for (const v of o) allKeys(v, out);
  else if (o && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) {
      out.add(k);
      allKeys(v, out);
    }
  }
  return out;
}

/** 객체 트리에서 조건에 맞는 객체를 모두 모은다 */
export function collectObjects(o: unknown, pred: (x: Record<string, unknown>) => boolean, out: Record<string, unknown>[] = []) {
  if (Array.isArray(o)) for (const v of o) collectObjects(v, pred, out);
  else if (o && typeof o === 'object') {
    const rec = o as Record<string, unknown>;
    if (pred(rec)) out.push(rec);
    for (const v of Object.values(rec)) collectObjects(v, pred, out);
  }
  return out;
}

/** 브리프 점수 규칙의 독립 구현(엔진 scoreRound와 비교용) */
export function expectedBallotScore(
  b: { issueA: 'true' | 'false' | 'hold'; issueB: 'true' | 'false' | 'hold' },
  truth: { A: boolean; B: boolean },
): { A: number; B: number; juror: number } {
  let A = 0;
  let B = 0;
  let juror = 0;
  // A 쟁점
  if (b.issueA === 'false') A += 1;
  if (b.issueA === 'true') B += 1;
  if (b.issueA !== 'hold' && (b.issueA === 'true') === truth.A) juror += 1;
  // B 쟁점
  if (b.issueB === 'true') A += 1;
  if (b.issueB === 'false') B += 1;
  if (b.issueB !== 'hold' && (b.issueB === 'true') === truth.B) juror += 1;
  return { A, B, juror };
}
