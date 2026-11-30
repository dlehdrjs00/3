/**
 * 역할별 뷰 투영 (서버 전용 판단: 상대 비공개 상태를 절대 포함하지 않는다). [담당: 엔진 작업자]
 */
import type { CatalogView, GameState, GameView, Role, ViewMeta } from './contract.ts';

export function projectView(_state: GameState, _role: Role, _meta: ViewMeta): GameView {
  throw new Error('projectView: 미구현');
}

export function buildCatalog(_state: GameState): CatalogView {
  throw new Error('buildCatalog: 미구현');
}
