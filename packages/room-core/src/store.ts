/**
 * 저장소 인터페이스 (팀장 고정). 구현: MemoryStore(테스트), SqliteStore(node:sqlite).
 * 모든 키는 (gameId, roomId) 네임스페이스. 재접속 키는 해시만 저장한다.
 */
import type { Receipt } from './protocol.ts';

export interface RoomRecord {
  gameId: string;
  roomId: string;
  roomCode: string;
  seed: number;
  options: Record<string, unknown>;
  stateJson: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  expiresAt: number | null;
}

export interface SeatRecord {
  gameId: string;
  roomId: string;
  seatId: string;
  keyHash: string;
  claimedAt: number;
}

export interface RoomStore {
  insertRoom(room: RoomRecord): void;
  getRoom(gameId: string, roomId: string): RoomRecord | null;
  getRoomByCode(gameId: string, roomCode: string): RoomRecord | null;
  /** 이미 점유된 좌석이면 false */
  claimSeat(seat: SeatRecord): boolean;
  getSeat(gameId: string, roomId: string, seatId: string): SeatRecord | null;
  listSeats(gameId: string, roomId: string): SeatRecord[];
  getReceipt(gameId: string, roomId: string, seatId: string, commandId: string): Receipt | null;
  /** 거부/낡음 영수증 저장(상태 변경 없음) */
  putReceipt(gameId: string, roomId: string, receipt: Receipt): void;
  /**
   * 원자적 커밋: version === expectedVersion 일 때만 상태·버전·영수증을 한 트랜잭션으로 저장.
   * 성공 시 true. (단일 프로세스라도 CAS 를 지킨다)
   */
  commit(args: {
    gameId: string;
    roomId: string;
    expectedVersion: number;
    nextVersion: number;
    stateJson: string;
    receipt: Receipt;
    now: number;
  }): boolean;
  /** (선택) before 이전에 만료된 방과 그 좌석·영수증을 지운다. 지운 방 수를 돌려준다. 서버는 있으면 주기적으로 부른다. */
  purgeExpired?(before: number): number;
  close?(): void;
}
