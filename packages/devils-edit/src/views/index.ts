/**
 * 좌석별 뷰 투영 (소유: 뷰 작업자). 서명은 고정 계약.
 * 이 좌석에 허용된 정보만 담는다. 숨은 정보를 보내고 화면에서 가리는 방식 금지.
 */
import type { ExportData, GameState, GameView, SeatId } from '../types';

export function viewFor(_state: GameState, _seatId: SeatId, _now: number): GameView {
  throw new Error('not implemented');
}
/** 외부 내보내기: 원문 공개 전에는 공개 상황·쟁점·규칙·두 장만 */
export function exportFor(_state: GameState, _seatId: SeatId, _now: number): ExportData {
  throw new Error('not implemented');
}
