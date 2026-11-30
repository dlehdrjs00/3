/**
 * 결정론적 규칙 엔진 (리듀서). [담당: 엔진 작업자]
 */
import type { ActionView, ApplyResult, GameCommand, GameState, Role } from './contract.ts';

export function createInitialState(_opts: { seed: number; practice: boolean }): GameState {
  throw new Error('createInitialState: 미구현');
}

export function applyCommand(_state: GameState, _role: Role, _cmd: GameCommand): ApplyResult {
  throw new Error('applyCommand: 미구현');
}

export function listActions(_state: GameState, _role: Role): ActionView[] {
  throw new Error('listActions: 미구현');
}
