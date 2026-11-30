/**
 * 상태 기계 (소유: 엔진 작업자). 서명은 고정 계약 — 바꾸지 말 것.
 * 모든 함수는 순수: 입력 state를 변경하지 않는다(structuredClone 후 수정해 반환).
 * 시간은 항상 인자로 받은 now(ms)만 쓴다.
 */
import type { CaseCard, ErrorCode, GameOptions, GameState, MyRole, Role, SeatId } from '../types';

export interface CreateGameInit {
  roomId: string;
  roomCode: string;
  seed: string;
  hostSeatId: SeatId;
  hostNickname: string;
  now: number;
  options?: GameOptions;
}

export type EngineResult =
  | { ok: true; state: GameState; result?: unknown }
  | { ok: false; code: ErrorCode; message: string };

export function createGame(_init: CreateGameInit): GameState {
  throw new Error('not implemented');
}
/** 로비에서 새 좌석 등록 */
export function addPlayer(_state: GameState, _seatId: SeatId, _nickname: string, _now: number): GameState {
  throw new Error('not implemented');
}
/** 로비가 아니거나 8명이면 false */
export function canAddPlayer(_state: GameState): boolean {
  throw new Error('not implemented');
}
/** 접속 상태 변경. 변화 없으면 null */
export function setPresence(_state: GameState, _seatId: SeatId, _connected: boolean, _now: number): GameState | null {
  throw new Error('not implemented');
}
/** 명령 처리. 호출자는 먼저 tick(state, now)를 적용해 둔다(엔진도 마감 시각을 방어적으로 검사). */
export function applyCommand(_state: GameState, _seatId: SeatId, _type: string, _payload: unknown, _now: number): EngineResult {
  throw new Error('not implemented');
}
/** 시간 경과 처리(턴 마감·자동 확정·단계 전환·유예). 변화 없으면 null. 여러 마감이 지났으면 한 번에 모두 처리. */
export function tick(_state: GameState, _now: number): GameState | null {
  throw new Error('not implemented');
}
/** 다음 마감 시각 */
export function nextWakeAt(_state: GameState): number | null {
  throw new Error('not implemented');
}
/* ── 조회 헬퍼 ── */
export function caseOf(_state: GameState): CaseCard {
  throw new Error('not implemented');
}
export function truthOf(_state: GameState): Record<string, boolean> {
  throw new Error('not implemented');
}
export function issueTruthOf(_state: GameState): { A: boolean; B: boolean } {
  throw new Error('not implemented');
}
export function roleOf(_state: GameState, _seatId: SeatId): MyRole | null {
  throw new Error('not implemented');
}
export function seatOfRole(_state: GameState, _role: Role): SeatId {
  throw new Error('not implemented');
}
