/**
 * 저장소 인터페이스 (팀장 고정). 구현: MemoryStore(테스트), SqliteStore(node:sqlite).
 * 모든 키는 (gameId, roomId) 네임스페이스. 재접속 키는 해시만 저장한다.
 * (RR-13, 팀장 결정) 입장·생성 멱등을 위해 claimNonce 해시(좌석·방)와 getRoomByClaimNonce·rekeySeat 를 더했다.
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
  /**
   * (스키마 v2) 이 방을 만든 create 요청의 claimNonce 해시. 없으면 null(또는 생략).
   * 같은 게임 안에서 겹치지 않는다(생성 응답 유실 뒤 같은 nonce 재시도로 같은 방을 돌려준다).
   */
  claimNonceHash?: string | null;
}

export interface SeatRecord {
  gameId: string;
  roomId: string;
  seatId: string;
  keyHash: string;
  claimedAt: number;
  /** (스키마 v2) 이 좌석을 점유한 join/create 요청의 claimNonce 해시. 없으면 null(또는 생략) */
  claimNonceHash?: string | null;
}

export interface RoomStore {
  insertRoom(room: RoomRecord): void;
  getRoom(gameId: string, roomId: string): RoomRecord | null;
  getRoomByCode(gameId: string, roomCode: string): RoomRecord | null;
  /** (v2) create 의 claimNonce 해시로 그 게임의 방을 찾는다 */
  getRoomByClaimNonce(gameId: string, claimNonceHash: string): RoomRecord | null;
  /** 이미 점유된 좌석이면 false */
  claimSeat(seat: SeatRecord): boolean;
  /**
   * (v2) 점유된 좌석의 재접속 키 해시를 바꾼다 — 저장된 claimNonceHash 가 주어진 값과 같을 때만.
   * 바꿨으면 true. 점유 시각·nonce 해시는 그대로 둔다.
   */
  rekeySeat(args: { gameId: string; roomId: string; seatId: string; claimNonceHash: string; keyHash: string }): boolean;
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
