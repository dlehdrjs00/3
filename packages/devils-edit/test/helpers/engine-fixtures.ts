/**
 * 엔진 테스트 보조 (소유: 엔진 작업자)
 * 게임 생성·진행·명령 실행·시각 계산·깊은 동결을 짧게 쓰기 위한 함수들.
 */
import { expect } from 'vitest';
import { TURN_COUNT } from '../../src/config';
import {
  applyCommand,
  addPlayer,
  createGame,
  nextWakeAt,
  seatOfRole,
  tick,
  type EngineResult,
} from '../../src/engine/index';
import { speakerOf } from '../../src/engine/rules';
import type { GameOptions, GameState, LineInput, Role, SeatId } from '../../src/types';

export const T0 = 1_700_000_000_000;

/** 테스트 기본 옵션: 콘텐츠 작업자가 사건 2·3을 추가 중이므로 사건 1로 고정 */
export const WD: GameOptions = { caseOrder: ['wallet-dishes'] };

export function seatName(i: number): SeatId {
  return `s${i}`;
}

/** n명 로비 (s0이 방장) */
export function makeLobby(n: number, options: GameOptions = WD, seed = 'seed-1', now = T0): GameState {
  let s = createGame({ roomId: 'room-1', roomCode: 'ABCD', seed, hostSeatId: 's0', hostNickname: '방장', now, options });
  for (let i = 1; i < n; i++) s = addPlayer(s, seatName(i), `참가${i}`, now + i);
  return s;
}

export function run(state: GameState, seat: SeatId, type: string, payload: unknown, now: number): EngineResult {
  return applyCommand(state, seat, type, payload, now);
}

/** 성공을 기대하고 새 상태를 돌려준다 */
export function ok(state: GameState, seat: SeatId, type: string, payload: unknown, now: number): GameState {
  const r = applyCommand(state, seat, type, payload, now);
  if (!r.ok) throw new Error(`명령 ${type} 실패 기대 안 함: ${r.code} ${r.message}`);
  return r.state;
}

/** 거절을 기대하고 코드를 돌려준다(상태 불변도 확인) */
export function rejectCode(state: GameState, seat: SeatId, type: string, payload: unknown, now: number): string {
  const before = JSON.stringify(state);
  const r = applyCommand(state, seat, type, payload, now);
  expect(JSON.stringify(state)).toBe(before);
  if (r.ok) throw new Error(`명령 ${type}이(가) 거절될 줄 알았는데 통과함`);
  expect(typeof r.message).toBe('string');
  expect(r.message.length).toBeGreaterThan(0);
  return r.code;
}

/** tick 결과(변화 없으면 같은 상태) */
export function tk(state: GameState, now: number): GameState {
  return tick(state, now) ?? state;
}

/** 로비 → 시작 (방장 s0, now) */
export function started(n: number, options: GameOptions = WD, seed = 'seed-1', now = T0 + 100): GameState {
  return ok(makeLobby(n, options, seed), 's0', 'start', {}, now);
}

/** 브리핑에서 두 배역 준비 → 공방 (startedAt = now + 3초) */
export function toDebate(state: GameState, now: number): GameState {
  let s = ok(state, seatOfRole(state, 'A'), 'ready', { ready: true }, now);
  s = ok(s, seatOfRole(s, 'B'), 'ready', { ready: true }, now);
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

export function currentSpeaker(state: GameState): Role {
  const d = state.round!.debate!;
  return speakerOf(d.turnIndex, d.firstSpeaker);
}

/** 현재 턴의 발언자가 턴이 열리자마자 lines를 제출 */
export function submitNow(state: GameState, lines: LineInput[], at = turnOpen(state)): GameState {
  const d = state.round!.debate!;
  return ok(state, seatOfRole(state, currentSpeaker(state)), 'submitTurn', { turnIndex: d.turnIndex, lines }, at);
}

/** 현재 턴에 lines 제출(null이면 제출 안 함) 후 그 턴 마감 tick → 다음 턴 */
export function playTurn(state: GameState, lines: LineInput[] | null): GameState {
  const close = turnClose(state);
  const s = lines ? submitNow(state, lines) : state;
  return tk(s, close);
}

/** 남은 턴을 모두 제출 없이(자동 확정) 넘겨 발췌 단계까지 */
export function finishDebate(state: GameState): GameState {
  const d = state.round!.debate!;
  const end = d.startedAt + TURN_COUNT * d.turnMs;
  const s = tk(state, end);
  expect(s.round!.stage).toBe('cut');
  return s;
}

/** 모든 배역이 손으로 낸 자유 줄로 12턴을 채운다(밀린 답·강제 질문 규칙을 지키며). 결과: 발췌 단계 */
export function playManualDebate(state: GameState): GameState {
  let s = state;
  for (let t = 0; t < TURN_COUNT; t++) s = playTurn(s, manualLineFor(s));
  expect(s.round!.stage).toBe('cut');
  return s;
}

/** 규칙을 지키는 한 줄 묶음: 밀린 답 → 강제 질문이면 카드 첫 질문 → 아니면 자유 줄 */
export function manualLineFor(state: GameState): LineInput[] {
  const d = state.round!.debate!;
  const sp = currentSpeaker(state);
  if (d.queues[sp].length > 0) return [{ kind: 'answer' }];
  const oppFuture = Array.from({ length: TURN_COUNT }, (_, t) => t)
    .filter((t) => t > d.turnIndex && speakerOf(t, d.firstSpeaker) !== sp).length;
  if (d.questionsAsked[sp] === 0 && oppFuture >= 1) {
    return [{ kind: 'question', questionId: sp === 'A' ? 'wd-q4' : 'wd-q7' }];
  }
  return [{ kind: 'free', text: `${sp}의 말 ${d.turnIndex + 1}` }];
}

/** 발췌 단계에서 양쪽 봉인 → 배심 */
export function sealBoth(state: GameState, a: number, b: number, now: number): GameState {
  let s = ok(state, seatOfRole(state, 'A'), 'sealCut', { start: a }, now);
  s = ok(s, seatOfRole(s, 'B'), 'sealCut', { start: b }, now);
  expect(s.round!.stage).toBe('jury');
  return s;
}

/** 시작부터 배심 단계까지 (수동 줄 있는 정상 판) */
export function toJury(n: number, options: GameOptions = WD, seed = 'seed-1'): GameState {
  let s = started(n, options, seed);
  s = toDebate(s, T0 + 1_000);
  s = playManualDebate(s);
  return sealBoth(s, 1, 2, s.round!.cut!.startedAt + 1_000);
}

/** nextWakeAt이 null이 될 때까지(또는 limit 시각까지) 깨어나며 tick */
export function tickByWake(state: GameState, limit: number): GameState {
  let s = state;
  for (let i = 0; i < 10_000; i++) {
    const w = nextWakeAt(s);
    if (w === null || w > limit) return s;
    const n = tick(s, w);
    if (!n) throw new Error(`nextWakeAt(${w})에 tick했는데 변화가 없음`);
    s = n;
  }
  throw new Error('tickByWake: 끝나지 않음');
}

/** 깊은 동결 (순수성 검사용) */
export function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}
