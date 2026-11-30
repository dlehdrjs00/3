/**
 * SQLite 영속 계층 (Node 내장 node:sqlite의 DatabaseSync, 동기 API).
 *
 * 테이블
 *  - rooms(game_id, room_id PK, room_code, version, seed, state_json, created_at, updated_at)
 *  - seats(game_id, room_id, seat_id, nickname, key_hash, created_at, PK(room_id, seat_id))
 *  - receipts(game_id, room_id, seat_id, command_id, receipt_json, created_at, PK(game_id, room_id, seat_id, command_id))
 *
 * 상태 변경과 영수증은 한 트랜잭션으로 저장한다. receipts의 PK가 같은 명령의 이중 커밋을 DB 수준에서도 막는다.
 * rooms 갱신은 이전 version을 조건으로 걸어(낙관적 잠금) 메모리와 DB가 어긋나면 즉시 실패한다.
 * path에 ':memory:'를 주면 메모리 DB를 쓴다.
 */
import { DatabaseSync, type StatementSync } from 'node:sqlite';

export interface RoomRow {
  gameId: string;
  roomId: string;
  roomCode: string;
  version: number;
  seed: string;
  stateJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface SeatRow {
  gameId: string;
  roomId: string;
  seatId: string;
  nickname: string;
  keyHash: string;
  createdAt: number;
}

export interface ReceiptRow {
  gameId: string;
  roomId: string;
  seatId: string;
  commandId: string;
  receiptJson: string;
  createdAt: number;
}

/** 방 상태 갱신(낙관적 잠금: prevVersion이 DB와 같아야 한다) */
export interface RoomUpdate {
  gameId: string;
  roomId: string;
  prevVersion: number;
  version: number;
  stateJson: string;
  updatedAt: number;
}

export interface LoadedRoom {
  room: RoomRow;
  seats: SeatRow[];
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS rooms (
  game_id    TEXT    NOT NULL,
  room_id    TEXT    NOT NULL PRIMARY KEY,
  room_code  TEXT    NOT NULL,
  version    INTEGER NOT NULL,
  seed       TEXT    NOT NULL,
  state_json TEXT    NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS rooms_game_code ON rooms (game_id, room_code);
CREATE INDEX IF NOT EXISTS rooms_updated ON rooms (updated_at);

CREATE TABLE IF NOT EXISTS seats (
  game_id    TEXT    NOT NULL,
  room_id    TEXT    NOT NULL,
  seat_id    TEXT    NOT NULL,
  nickname   TEXT    NOT NULL,
  key_hash   TEXT    NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, seat_id)
);

CREATE TABLE IF NOT EXISTS receipts (
  game_id      TEXT    NOT NULL,
  room_id      TEXT    NOT NULL,
  seat_id      TEXT    NOT NULL,
  command_id   TEXT    NOT NULL,
  receipt_json TEXT    NOT NULL,
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (game_id, room_id, seat_id, command_id)
);
`;

type Row = Record<string, unknown>;

function toRoomRow(r: Row): RoomRow {
  return {
    gameId: String(r.game_id),
    roomId: String(r.room_id),
    roomCode: String(r.room_code),
    version: Number(r.version),
    seed: String(r.seed),
    stateJson: String(r.state_json),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  };
}

function toSeatRow(r: Row): SeatRow {
  return {
    gameId: String(r.game_id),
    roomId: String(r.room_id),
    seatId: String(r.seat_id),
    nickname: String(r.nickname),
    keyHash: String(r.key_hash),
    createdAt: Number(r.created_at),
  };
}

export class RoomStore {
  readonly path: string;
  private readonly db: DatabaseSync;
  private closed = false;
  private readonly st: {
    insertRoom: StatementSync;
    updateRoom: StatementSync;
    touchRoom: StatementSync;
    insertSeat: StatementSync;
    insertReceipt: StatementSync;
    getReceipt: StatementSync;
    listReceipts: StatementSync;
    allRooms: StatementSync;
    allSeats: StatementSync;
    deleteRoom: StatementSync;
    deleteSeats: StatementSync;
    deleteReceipts: StatementSync;
    countRooms: StatementSync;
  };

  constructor(path = ':memory:') {
    this.path = path;
    this.db = new DatabaseSync(path);
    if (path !== ':memory:' && path !== '') {
      this.db.exec('PRAGMA journal_mode = WAL');
      this.db.exec('PRAGMA synchronous = NORMAL');
    }
    this.db.exec('PRAGMA busy_timeout = 5000');
    this.db.exec(SCHEMA);
    const p = (sql: string) => this.db.prepare(sql);
    this.st = {
      insertRoom: p(
        `INSERT INTO rooms (game_id, room_id, room_code, version, seed, state_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ),
      updateRoom: p(
        `UPDATE rooms SET version = ?, state_json = ?, updated_at = ?
         WHERE game_id = ? AND room_id = ? AND version = ?`,
      ),
      touchRoom: p(`UPDATE rooms SET updated_at = MAX(updated_at, ?) WHERE game_id = ? AND room_id = ?`),
      insertSeat: p(
        `INSERT INTO seats (game_id, room_id, seat_id, nickname, key_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      ),
      insertReceipt: p(
        `INSERT INTO receipts (game_id, room_id, seat_id, command_id, receipt_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      ),
      getReceipt: p(
        `SELECT receipt_json FROM receipts WHERE game_id = ? AND room_id = ? AND seat_id = ? AND command_id = ?`,
      ),
      listReceipts: p(
        `SELECT game_id, room_id, seat_id, command_id, receipt_json, created_at FROM receipts
         WHERE game_id = ? AND room_id = ? ORDER BY created_at, rowid`,
      ),
      allRooms: p(`SELECT * FROM rooms ORDER BY created_at, rowid`),
      allSeats: p(`SELECT * FROM seats ORDER BY created_at, rowid`),
      deleteRoom: p(`DELETE FROM rooms WHERE game_id = ? AND room_id = ?`),
      deleteSeats: p(`DELETE FROM seats WHERE game_id = ? AND room_id = ?`),
      deleteReceipts: p(`DELETE FROM receipts WHERE game_id = ? AND room_id = ?`),
      countRooms: p(`SELECT COUNT(*) AS n FROM rooms`),
    };
  }

  /** 여러 쓰기를 하나의 트랜잭션으로 묶는다. 예외가 나면 전부 되돌린다. */
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        /* 이미 롤백됨 */
      }
      throw err;
    }
  }

  /** 모든 방과 좌석을 읽는다(서버 시작 시). */
  loadAll(): LoadedRoom[] {
    const byRoom = new Map<string, LoadedRoom>();
    for (const r of this.st.allRooms.all() as Row[]) {
      const room = toRoomRow(r);
      byRoom.set(room.roomId, { room, seats: [] });
    }
    for (const r of this.st.allSeats.all() as Row[]) {
      const seat = toSeatRow(r);
      const entry = byRoom.get(seat.roomId);
      if (entry && entry.room.gameId === seat.gameId) entry.seats.push(seat);
    }
    return [...byRoom.values()];
  }

  /** 새 방 + 방장 좌석 */
  insertRoom(room: RoomRow, hostSeat: SeatRow): void {
    this.transaction(() => {
      this.st.insertRoom.run(
        room.gameId,
        room.roomId,
        room.roomCode,
        room.version,
        room.seed,
        room.stateJson,
        room.createdAt,
        room.updatedAt,
      );
      this.runInsertSeat(hostSeat);
    });
  }

  /** 새 좌석 + 방 상태 갱신 */
  addSeat(seat: SeatRow, update: RoomUpdate): void {
    this.transaction(() => {
      this.runUpdateRoom(update);
      this.runInsertSeat(seat);
    });
  }

  /** 방 상태 갱신(+ 선택적으로 그 변경을 만든 명령의 영수증) — 한 트랜잭션 */
  commit(update: RoomUpdate, receipt?: ReceiptRow): void {
    this.transaction(() => {
      this.runUpdateRoom(update);
      if (receipt) this.runInsertReceipt(receipt);
    });
  }

  /** 상태 변경 없는 영수증(stale/rejected) 저장. 방의 마지막 활동 시각도 갱신한다. */
  saveReceipt(receipt: ReceiptRow): void {
    this.transaction(() => {
      this.runInsertReceipt(receipt);
      this.st.touchRoom.run(receipt.createdAt, receipt.gameId, receipt.roomId);
    });
  }

  getReceipt(gameId: string, roomId: string, seatId: string, commandId: string): string | null {
    const row = this.st.getReceipt.get(gameId, roomId, seatId, commandId) as Row | undefined;
    return row ? String(row.receipt_json) : null;
  }

  listReceipts(gameId: string, roomId: string): ReceiptRow[] {
    return (this.st.listReceipts.all(gameId, roomId) as Row[]).map((r) => ({
      gameId: String(r.game_id),
      roomId: String(r.room_id),
      seatId: String(r.seat_id),
      commandId: String(r.command_id),
      receiptJson: String(r.receipt_json),
      createdAt: Number(r.created_at),
    }));
  }

  /** 방·좌석·영수증을 한 트랜잭션으로 삭제 */
  deleteRoom(gameId: string, roomId: string): void {
    this.transaction(() => {
      this.st.deleteReceipts.run(gameId, roomId);
      this.st.deleteSeats.run(gameId, roomId);
      this.st.deleteRoom.run(gameId, roomId);
    });
  }

  countRooms(): number {
    const row = this.st.countRooms.get() as Row | undefined;
    return row ? Number(row.n) : 0;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  private runUpdateRoom(u: RoomUpdate): void {
    const res = this.st.updateRoom.run(u.version, u.stateJson, u.updatedAt, u.gameId, u.roomId, u.prevVersion);
    if (Number(res.changes) !== 1) {
      throw new Error(`방 상태 저장 실패: ${u.gameId}/${u.roomId} 버전 ${u.prevVersion}이(가) DB와 다릅니다.`);
    }
  }

  private runInsertSeat(s: SeatRow): void {
    this.st.insertSeat.run(s.gameId, s.roomId, s.seatId, s.nickname, s.keyHash, s.createdAt);
  }

  private runInsertReceipt(r: ReceiptRow): void {
    this.st.insertReceipt.run(r.gameId, r.roomId, r.seatId, r.commandId, r.receiptJson, r.createdAt);
  }
}
