/**
 * room-core SQLite 저장소: core_ 테이블과 준비된 문장.
 * 게임 테이블은 각 어댑터가 자기 접두사로 만든다.
 *
 * core_requests(좌석 복구 계약 v2 R3~R5): 요청 키로 실행한 create·join의 결과 기록.
 * - req_hash = sha256('wm-request-v1\n' + requestKey). 키 원문·초대 코드·IP·채팅 원문은 넣지 않는다.
 * - 'done': fp(요청 내용 지문)·room_id·seat_id가 있고 expires_at이 없다(방과 함께 산다).
 * - 'purged'·'abandoned'(묘비): 해시·게임·상태·시각만 남고 expires_at(REQUEST_TOMBSTONE_MS 뒤) 지나면 tick이 지운다.
 * CREATE TABLE IF NOT EXISTS라 기존 파일 DB에도 열 때 생긴다.
 */
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { CommandOutcome, CommandStatus, RoomMeta, SeatId } from './contracts.ts';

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

CREATE TABLE IF NOT EXISTS core_requests (
  req_hash   TEXT    NOT NULL PRIMARY KEY,
  game_id    TEXT    NOT NULL,
  state      TEXT    NOT NULL CHECK (state IN ('done', 'abandoned', 'purged')),
  fp         TEXT,
  room_id    TEXT,
  seat_id    TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  CHECK (
    (state = 'done' AND fp IS NOT NULL AND room_id IS NOT NULL AND seat_id IS NOT NULL AND expires_at IS NULL)
    OR (state <> 'done' AND fp IS NULL AND room_id IS NULL AND seat_id IS NULL AND expires_at IS NOT NULL)
  )
) STRICT;
CREATE INDEX IF NOT EXISTS core_requests_room ON core_requests (room_id) WHERE room_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS core_requests_expiry ON core_requests (expires_at) WHERE expires_at IS NOT NULL;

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

/** core_requests 상태(R3) */
export type RequestState = 'done' | 'abandoned' | 'purged';

/** core_requests 행. 'done'만 fp·roomId·seatId가 있다 */
export type RequestRow =
  | { state: 'done'; gameId: string; fp: string; roomId: string; seatId: SeatId; createdAt: number }
  | { state: 'abandoned' | 'purged'; gameId: string; createdAt: number; expiresAt: number };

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
    countSeatCommands: StatementSync;
    roomCommands: StatementSync;
    updateOutcome: StatementSync;
    insertCommand: StatementSync;
    deleteCommands: StatementSync;
    deleteSeats: StatementSync;
    deleteRoom: StatementSync;
    findRequest: StatementSync;
    insertRequestDone: StatementSync;
    insertRequestAbandoned: StatementSync;
    retireRoomRequests: StatementSync;
    deleteExpiredRequests: StatementSync;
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
        'SELECT type, outcome_json FROM core_commands WHERE room_id = ? AND seat_id = ? AND command_id = ?',
      ),
      countSeatCommands: db.prepare('SELECT COUNT(*) AS n FROM core_commands WHERE room_id = ? AND seat_id = ?'),
      roomCommands: db.prepare('SELECT seat_id, command_id, type, outcome_json FROM core_commands WHERE room_id = ?'),
      updateOutcome: db.prepare(
        'UPDATE core_commands SET outcome_json = ? WHERE room_id = ? AND seat_id = ? AND command_id = ?',
      ),
      insertCommand: db.prepare(
        'INSERT INTO core_commands (room_id, seat_id, command_id, type, outcome_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ),
      deleteCommands: db.prepare('DELETE FROM core_commands WHERE room_id = ?'),
      deleteSeats: db.prepare('DELETE FROM core_seats WHERE room_id = ?'),
      deleteRoom: db.prepare('DELETE FROM core_rooms WHERE room_id = ?'),
      findRequest: db.prepare(
        'SELECT game_id, state, fp, room_id, seat_id, created_at, expires_at FROM core_requests WHERE req_hash = ?',
      ),
      insertRequestDone: db.prepare(
        "INSERT INTO core_requests (req_hash, game_id, state, fp, room_id, seat_id, created_at, expires_at) VALUES (?, ?, 'done', ?, ?, ?, ?, NULL)",
      ),
      insertRequestAbandoned: db.prepare(
        "INSERT INTO core_requests (req_hash, game_id, state, fp, room_id, seat_id, created_at, expires_at) VALUES (?, ?, 'abandoned', NULL, NULL, NULL, ?, ?)",
      ),
      retireRoomRequests: db.prepare(
        "UPDATE core_requests SET state = 'purged', fp = NULL, room_id = NULL, seat_id = NULL, expires_at = ? WHERE room_id = ? AND state = 'done'",
      ),
      deleteExpiredRequests: db.prepare(
        "DELETE FROM core_requests WHERE expires_at IS NOT NULL AND expires_at <= ? AND state IN ('abandoned', 'purged')",
      ),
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

  /** 저장된 명령 결과(같은 좌석·같은 commandId). 없으면 null */
  findCommand(roomId: string, seatId: SeatId, commandId: string): { type: string; outcomeJson: string } | null {
    const r = this.s.findCommand.get(roomId, seatId, commandId);
    return r === undefined ? null : { type: String(r.type), outcomeJson: String(r.outcome_json) };
  }

  /** 좌석이 이 방에 저장한 명령 결과 수(MAX_COMMANDS_PER_SEAT 판정용) */
  countSeatCommands(roomId: string, seatId: SeatId): number {
    return Number(this.s.countSeatCommands.get(roomId, seatId)?.n ?? 0);
  }

  /**
   * 핵심 규칙 7: 방이 닫힐 때 그 방의 저장된 결과를 {commandId, type, status, code, versionAfter, at}로 줄인다
   * (receipt·detail·message 제거). 이미 줄인 행은 그대로 둔다. 줄인 행 수를 돌려준다.
   */
  reduceRoomOutcomes(roomId: string): number {
    let n = 0;
    for (const r of this.s.roomCommands.all(roomId)) {
      const json = String(r.outcome_json);
      let reduced: string;
      try {
        reduced = JSON.stringify(reduceOutcome(JSON.parse(json) as CommandOutcome));
      } catch {
        // 손상된 행: 원문이 섞였을 가능성을 남기지 않도록 최소 형태로 덮어쓴다
        reduced = JSON.stringify({ commandId: String(r.command_id), type: String(r.type), status: 'rejected', code: 'INTERNAL', versionAfter: 0, at: 0 });
      }
      if (reduced === json) continue;
      this.s.updateOutcome.run(reduced, roomId, String(r.seat_id), String(r.command_id));
      n += 1;
    }
    return n;
  }

  insertCommand(roomId: string, seatId: SeatId, commandId: string, type: string, outcomeJson: string, at: number): void {
    this.s.insertCommand.run(roomId, seatId, commandId, type, outcomeJson, at);
  }

  /** 요청 기록(R3). 없으면 null */
  findRequest(reqHash: string): RequestRow | null {
    const r = this.s.findRequest.get(reqHash);
    if (r === undefined) return null;
    const state = String(r.state) as RequestState;
    if (state === 'done') {
      return {
        state,
        gameId: String(r.game_id),
        fp: String(r.fp),
        roomId: String(r.room_id),
        seatId: String(r.seat_id),
        createdAt: Number(r.created_at),
      };
    }
    return { state, gameId: String(r.game_id), createdAt: Number(r.created_at), expiresAt: Number(r.expires_at) };
  }

  /** 실행에 성공한 요청의 'done' 기록(R3 (c), 같은 트랜잭션) */
  insertRequestDone(reqHash: string, gameId: string, fp: string, roomId: string, seatId: SeatId, at: number): void {
    this.s.insertRequestDone.run(reqHash, gameId, fp, roomId, seatId, at);
  }

  /** recover{abandon}의 'abandoned' 묘비(R4): 해시·게임·시각만 */
  insertRequestAbandoned(reqHash: string, gameId: string, at: number, expiresAt: number): void {
    this.s.insertRequestAbandoned.run(reqHash, gameId, at, expiresAt);
  }

  /** 방을 지울 때(같은 트랜잭션) 그 방의 'done' 기록을 'purged' 묘비로 바꾼다(R5). 바꾼 행 수 */
  retireRoomRequests(roomId: string, expiresAt: number): number {
    return Number(this.s.retireRoomRequests.run(expiresAt, roomId).changes);
  }

  /** 보관 기한(expires_at)이 지난 묘비를 지운다(R5). 지운 행 수 */
  deleteExpiredRequests(now: number): number {
    return Number(this.s.deleteExpiredRequests.run(now).changes);
  }

  /** 방의 core 행(명령 기록·좌석·방) 전부 삭제 */
  deleteRoomRows(roomId: string): void {
    this.s.deleteCommands.run(roomId);
    this.s.deleteSeats.run(roomId);
    this.s.deleteRoom.run(roomId);
  }
}

/** 닫힌 방의 결과 형태(핵심 규칙 7). 키 순서도 고정한다: commandId, type, status, code, versionAfter, at */
export function reduceOutcome(o: CommandOutcome): CommandOutcome {
  const base = {
    commandId: String(o.commandId),
    type: String(o.type),
    status: (o.status === 'accepted' ? 'accepted' : 'rejected') as CommandStatus,
  };
  const tail = { versionAfter: Number(o.versionAfter), at: Number(o.at) };
  return typeof o.code === 'string' ? { ...base, code: o.code, ...tail } : { ...base, ...tail };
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
