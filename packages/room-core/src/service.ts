/**
 * RoomService — 방 생성·입장·복귀·명령 중복 방지. [담당: 방 서버 작업자]
 * 공개 API 시그니처는 팀장 고정. 구현만 채운다.
 */
import type { GameAdapter } from './adapter.ts';
import type { CommandEnvelope, JoinResult, Presence, Receipt } from './protocol.ts';
import type { RoomStore } from './store.ts';

export interface RoomServiceOptions {
  /** 테스트용 결정론 주입 */
  now?: () => number;
  randomBytes?: (n: number) => Uint8Array;
}

export interface SessionRef {
  gameId: string;
  roomId: string;
  seatId: string;
}

export interface CommandOutcome<V = unknown> {
  receipt: Receipt;
  /** 발신 좌석의 최신 뷰 */
  view: V;
  version: number;
  /** 새로 커밋되었는가 (true 면 다른 좌석에도 뷰 발행) */
  committed: boolean;
}

export declare class RoomService {
  constructor(store: RoomStore, adapters: GameAdapter[], options?: RoomServiceOptions);
  createRoom(
    gameId: string,
    options?: Record<string, unknown>,
  ): { roomId: string; roomCode: string; claimed?: JoinResult[] };
  join(gameId: string, roomCode: string, seatId: string): JoinResult;
  resume(gameId: string, roomId: string, seatId: string, reconnectKey: string): JoinResult;
  handleCommand(session: SessionRef, envelope: CommandEnvelope): CommandOutcome;
  viewFor(session: SessionRef): { version: number; view: unknown };
  /** 연결 상태는 서버(전송 계층)가 알려준다 */
  setConnected(session: SessionRef, connected: boolean): void;
  presence(gameId: string, roomId: string): Presence;
}
