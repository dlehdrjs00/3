/**
 * 게임 규칙 어댑터 인터페이스 (팀장 고정).
 * room-core 는 이 인터페이스로만 게임과 대화한다. 같은 모노레포의 다른 게임도 이것으로 등록한다.
 */
import type { Presence } from './protocol.ts';

export interface AdapterViewMeta {
  roomId: string;
  roomCode: string;
  version: number;
  seatId: string;
  presence: Presence;
}

export type AdapterApplyResult<S> =
  | { ok: true; state: S; events?: unknown[] }
  | { ok: false; code: string; message: string; details?: unknown };

export interface GameAdapter<S = unknown, V = unknown> {
  gameId: string;
  /** 좌석 ID 목록 (예: ['past','future']) */
  seats: readonly string[];
  /** 결정론적 초기 상태. seed 는 room-core 가 방 생성 시 한 번 뽑아 넘긴다. */
  createState(input: { seed: number; options: Record<string, unknown> }): S;
  /** 순수 함수. 같은 (state, seatId, type, payload) → 같은 결과. 상태를 제자리 변경하지 말 것. */
  apply(state: S, seatId: string, command: { type: string; payload: unknown }): AdapterApplyResult<S>;
  /** 좌석별 투영. 다른 좌석의 비공개 상태를 포함하면 안 된다. */
  view(state: S, seatId: string, meta: AdapterViewMeta): V;
  /** 방 보관 기한(ms). 지나면 room_expired. 어댑터 소유. */
  retentionMs?: number;
  /** 생성 옵션 검증·정규화 (예: practice). 잘못되면 throw */
  normalizeOptions?(options: Record<string, unknown>): Record<string, unknown>;
}
