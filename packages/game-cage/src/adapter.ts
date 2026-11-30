/**
 * room-core 규칙 어댑터 등록. [담당: 엔진 작업자]
 * 서버는 `cageAdapter` 이름으로 가져가 RoomService 에 등록한다.
 * room-core 는 타입만 가져온다(런타임 순환 금지).
 */
import type { AdapterApplyResult, AdapterViewMeta, GameAdapter } from '../../room-core/src/adapter.ts';
import { GAME_ID, ROLES, type GameCommand, type GameState, type GameView, type Role } from './contract.ts';
import { applyCommand, createInitialState } from './engine.ts';
import { projectView } from './views.ts';

/** 방 보관 기한: 14일 */
export const CAGE_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;

function isRole(s: string): s is Role {
  return (ROLES as readonly string[]).includes(s);
}

export const cageAdapter: GameAdapter<GameState, GameView> = {
  gameId: GAME_ID,
  seats: ['past', 'future'],

  createState({ seed, options }) {
    return createInitialState({ seed, practice: options?.practice === true });
  },

  apply(state, seatId, command): AdapterApplyResult<GameState> {
    if (!isRole(seatId)) return { ok: false, code: 'wrong_role', message: '알 수 없는 좌석이다.' };
    if (!command || typeof command.type !== 'string') {
      return { ok: false, code: 'invalid_payload', message: '명령 형식이 잘못되었다.' };
    }
    const r = applyCommand(state, seatId, { type: command.type, payload: command.payload ?? {} } as GameCommand);
    if (r.ok) return { ok: true, state: r.state, events: r.events };
    return r.details === undefined
      ? { ok: false, code: r.code, message: r.message }
      : { ok: false, code: r.code, message: r.message, details: r.details };
  },

  view(state, seatId, meta: AdapterViewMeta) {
    if (!isRole(seatId)) throw new Error(`알 수 없는 좌석: ${seatId}`);
    return projectView(state, seatId, {
      roomId: meta.roomId,
      roomCode: meta.roomCode,
      version: meta.version,
      seatId,
      presence: meta.presence,
    });
  },

  retentionMs: CAGE_RETENTION_MS,

  normalizeOptions(options) {
    const out: Record<string, unknown> = {};
    for (const key of ['practice', 'claimAll'] as const) {
      const v = options?.[key];
      if (v === undefined || v === null) continue;
      if (typeof v !== 'boolean') throw new Error(`옵션 '${key}' 는 참/거짓이어야 한다.`);
      out[key] = v;
    }
    // 한 소켓이 두 좌석 키를 모두 받는 것은 1인 연습에서만 — 본편 2인 정보 분리를 스스로 우회하지 못하게 한다
    if (out.claimAll === true && out.practice !== true) {
      throw new Error("옵션 'claimAll'(두 좌석 한꺼번에 차지)은 1인 연습(practice)에서만 쓸 수 있다.");
    }
    return out;
  },
};
