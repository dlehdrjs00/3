/**
 * room-core SQLite 저장소: core_ 테이블과 준비된 문장.
 * 게임 테이블은 각 어댑터가 자기 접두사로 만든다.
 */
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { RoomMeta, SeatId } from './contracts.ts';

export const CORE_SCHEMA = `
CREATE TABLE IF NOT EXISTS core_rooms (
  room_id    TEXT    NOT NULL PRIMARY KEY,
  game_id    TEXT    NOT NULL,
  code       TEXT    NOT NULL,
  version    INTEGER NOT NULL CHECK (version >= 0),
  created_at INTEGER NOT NULL,
  UNIQUE (game_id, code)
) STRICT;

CREATE TABLE IF NOT EXISTS core_seats (
  room_id   TEXT    NOT NULL,
  seat_id   TEXT    NOT NULL,
  key_hash  TEXT    NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, seat_id)
) STRICT;

CREATE TABLE IF NOT EXISTS core_commands (
  room_id      TEXT    NOT NULL,
  seat_id      TEXT    NOT NULL,
  command_id   TEXT    NOT NULL,
  type         TEXT    NOT NULL,
  outcome_json TEXT    NOT NULL,
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (room_id, seat_id, command_id)
) STRICT;
`;

export interface SeatRow {
  seatId: SeatId;
  keyHash: string;
  joinedAt: number;
}

/** core_ 테이블 접근 계층 */
export class CoreStore {
  private readonly s: {
    roomById: StatementSync;
    roomByCode: StatementSync;
    codeExists: StatementSync;
    insertRoom: StatementSync;
    bumpVersion: StatementSync;
    seats: StatementSync;
    insertSeat: StatementSync;
    findCommand: StatementSync;
    insertCommand: StatementSync;
    deleteCommands: StatementSync;
    deleteSeats: StatementSync;
    deleteRoom: StatementSync;
  };

  constructor(readonly db: DatabaseSync) {
    db.exec(CORE_SCHEMA);
    this.s = {
      roomById: db.prepare(
        'SELECT room_id, game_id, code, version, created_at FROM core_rooms WHERE room_id = ? AND game_id = ?',
      ),
      roomByCode: db.prepare(
        'SELECT room_id, game_id, code, version, created_at FROM core_rooms WHERE game_id = ? AND code = ?',
      ),
      codeExists: db.prepare('SELECT 1 AS x FROM core_rooms WHERE game_id = ? AND code = ?'),
      insertRoom: db.prepare(
        'INSERT INTO core_rooms (room_id, game_id, code, version, created_at) VALUES (?, ?, ?, ?, ?)',
      ),
      bumpVersion: db.prepare('UPDATE core_rooms SET version = version + 1 WHERE room_id = ?'),
      seats: db.prepare('SELECT seat_id, key_hash, joined_at FROM core_seats WHERE room_id = ? ORDER BY joined_at, seat_id'),
      insertSeat: db.prepare('INSERT INTO core_seats (room_id, seat_id, key_hash, joined_at) VALUES (?, ?, ?, ?)'),
      findCommand: db.prepare(
        'SELECT outcome_json FROM core_commands WHERE room_id = ? AND seat_id = ? AND command_id = ?',
      ),
      insertCommand: db.prepare(
        'INSERT INTO core_commands (room_id, seat_id, command_id, type, outcome_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ),
      deleteCommands: db.prepare('DELETE FROM core_commands WHERE room_id = ?'),
      deleteSeats: db.prepare('DELETE FROM core_seats WHERE room_id = ?'),
      deleteRoom: db.prepare('DELETE FROM core_rooms WHERE room_id = ?'),
    };
  }

  getRoom(gameId: string, roomId: string): RoomMeta | null {
    return toMeta(this.s.roomById.get(roomId, gameId));
  }

  getRoomByCode(gameId: string, code: string): RoomMeta | null {
    return toMeta(this.s.roomByCode.get(gameId, code));
  }

  codeExists(gameId: string, code: string): boolean {
    return this.s.codeExists.get(gameId, code) !== undefined;
  }

  insertRoom(meta: RoomMeta): void {
    this.s.insertRoom.run(meta.roomId, meta.gameId, meta.code, meta.version, meta.createdAt);
  }

  bumpVersion(roomId: string): void {
    const r = this.s.bumpVersion.run(roomId);
    if (Number(r.changes) !== 1) throw new Error('방 버전을 올릴 수 없습니다(방 없음)');
  }

  seats(roomId: string): SeatRow[] {
    return this.s.seats.all(roomId).map((r) => ({
      seatId: String(r.seat_id),
      keyHash: String(r.key_hash),
      joinedAt: Number(r.joined_at),
    }));
  }

  insertSeat(roomId: string, seatId: SeatId, keyHash: string, joinedAt: number): void {
    this.s.insertSeat.run(roomId, seatId, keyHash, joinedAt);
  }

  findCommandOutcome(roomId: string, seatId: SeatId, commandId: string): string | null {
    const r = this.s.findCommand.get(roomId, seatId, commandId);
    return r === undefined ? null : String(r.outcome_json);
  }

  insertCommand(roomId: string, seatId: SeatId, commandId: string, type: string, outcomeJson: string, at: number): void {
    this.s.insertCommand.run(roomId, seatId, commandId, type, outcomeJson, at);
  }

  /** 방의 core 행(명령 기록·좌석·방) 전부 삭제 */
  deleteRoomRows(roomId: string): void {
    this.s.deleteCommands.run(roomId);
    this.s.deleteSeats.run(roomId);
    this.s.deleteRoom.run(roomId);
  }
}

function toMeta(r: Record<string, unknown> | undefined): RoomMeta | null {
  if (r === undefined) return null;
  return {
    roomId: String(r.room_id),
    gameId: String(r.game_id),
    code: String(r.code),
    version: Number(r.version),
    createdAt: Number(r.created_at),
  };
}
