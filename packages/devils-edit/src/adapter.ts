/**
 * room-core용 《악마의 편집》 규칙 어댑터 (통합 책임자 소유)
 * 엔진(engine/)과 뷰(views/)를 room-core의 GameAdapter 계약에 연결한다.
 */
import type { GameAdapter } from '@de/room-core/contract';
import { GAME_ID, MAX_PLAYERS, MIN_PLAYERS, RETENTION_MS } from './config';
import * as engine from './engine/index';
import { exportFor, viewFor } from './views/index';
import type { ExportData, GameState, GameView } from './types';

export const devilsEditAdapter: GameAdapter<GameState, GameView> = {
  gameId: GAME_ID,
  minSeats: MIN_PLAYERS,
  maxSeats: MAX_PLAYERS,
  retentionMs: RETENTION_MS,

  createState(ctx) {
    return engine.createGame({
      roomId: ctx.roomId,
      roomCode: ctx.roomCode,
      seed: ctx.seed,
      hostSeatId: ctx.hostSeatId,
      hostNickname: ctx.hostNickname,
      now: ctx.now,
    });
  },

  canJoin(state) {
    if (engine.canAddPlayer(state)) return { ok: true };
    if (state.phase !== 'lobby') return { ok: false, code: 'join-closed', message: '이미 게임이 시작된 방이에요.' };
    return { ok: false, code: 'room-full', message: `방이 가득 찼어요(최대 ${MAX_PLAYERS}명).` };
  },

  join(state, seat, now) {
    return engine.addPlayer(state, seat.seatId, seat.nickname, now);
  },

  presence(state, seatId, connected, now) {
    return engine.setPresence(state, seatId, connected, now);
  },

  command(state, seatId, type, payload, now) {
    return engine.applyCommand(state, seatId, type, payload, now);
  },

  tick(state, now) {
    return engine.tick(state, now);
  },

  nextWakeAt(state) {
    return engine.nextWakeAt(state);
  },

  view(state, seatId, now) {
    return viewFor(state, seatId, now);
  },

  exportFor(state, seatId, now): ExportData {
    return exportFor(state, seatId, now);
  },
};

export default devilsEditAdapter;
