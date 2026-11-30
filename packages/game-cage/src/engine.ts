/**
 * 결정론적 규칙 엔진 (리듀서). [담당: 엔진 작업자]
 *
 *  - createInitialState({seed, practice}) : 시드 하나로 비밀 값을 뽑고 1장을 연다.
 *  - applyCommand(state, role, cmd)       : 순수 함수. 입력 state 불변, 성공 시 tick+1, 실패 시 상태 불변.
 *  - listActions(state, role)             : 지금 보낼 수 있는 명령 목록(버튼·봇용).
 *
 * 세부 규칙은 engine/ 하위 모듈(past·functions·gate·future·init·mutate)에 있다. DESIGN.md §1~§9.
 */
export { createInitialState } from './engine/init.ts';
export { applyCommand } from './engine/apply.ts';
export { listActions } from './engine/actions.ts';
