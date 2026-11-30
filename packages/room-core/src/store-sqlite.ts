/**
 * SqliteStore — node:sqlite(DatabaseSync) 저장소. [담당: 방 서버 작업자]
 *  - WAL 저널, 테이블 rooms / seats / receipts. 기본키에 game_id 를 넣어 게임별 네임스페이스를 나눈다.
 *  - commit 은 BEGIN IMMEDIATE … COMMIT 안에서 version CAS 로 상태·버전·영수증을 한 번에 저장한다.
 *  - ':memory:' 지원. 재접속 키는 해시만 저장한다.
 *  - 스키마 v2 (RR-13): rooms·seats 에 claim_nonce_hash 열(입장·생성 멱등 토큰의 해시, 없으면 NULL)과
 *    rooms_by_claim_nonce 부분 고유 색인. v1 DB 를 열면 같은 트랜잭션 안에서 열을 붙이고 user_version 을 2 로 올린다.
 *
 * node:sqlite 는 정적 import 하지 않고 생성자에서 `process.getBuiltinModule` 로 꺼낸다
 * (클라이언트 번들에 끌려 들어가지 않게, 실험 기능 경고도 실제로 열 때만 나게).
 */
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { Receipt } from './protocol.ts';
import type { RoomRecord, RoomStore, SeatRecord } from './store.ts';

const SCHEMA_VERSION = 2;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS rooms (
  game_id      TEXT    NOT NULL,
  room_id      TEXT    NOT NULL,
  room_code    TEXT    NOT NULL,
  seed         INTEGER NOT NULL,
  options_json TEXT    NOT NULL,
  state_json   TEXT    NOT NULL,
  version      INTEGER NOT NULL,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  expires_at   INTEGER,
  claim_nonce_hash TEXT,
  PRIMARY KEY (game_id, room_id)
) WITHOUT ROWID;
CREATE UNIQUE INDEX IF NOT EXISTS rooms_by_code ON rooms (game_id, room_code);
CREATE INDEX IF NOT EXISTS rooms_by_expiry ON rooms (expires_at);

CREATE TABLE IF NOT EXISTS seats (
  game_id    TEXT    NOT NULL,
  room_id    TEXT    NOT NULL,
  seat_id    TEXT    NOT NULL,
  key_hash   TEXT    NOT NULL,
  claimed_at INTEGER NOT NULL,
  claim_nonce_hash TEXT,
  PRIMARY KEY (game_id, room_id, seat_id),
  FOREIGN KEY (game_id, room_id) REFERENCES rooms (game_id, room_id) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS receipts (
  game_id      TEXT    NOT NULL,
  room_id      TEXT    NOT NULL,
  seat_id      TEXT    NOT NULL,
  command_id   TEXT    NOT NULL,
  status       TEXT    NOT NULL,
  version      INTEGER NOT NULL,
  receipt_json TEXT    NOT NULL,
  PRIMARY KEY (game_id, room_id, seat_id, command_id),
  FOREIGN KEY (game_id, room_id) REFERENCES rooms (game_id, room_id) ON DELETE CASCADE
) WITHOUT ROWID;
`;

/** v1 → v2: 이미 있는 표에 붙일 열 (CREATE TABLE IF NOT EXISTS 는 있는 표를 바꾸지 않는다) */
const V2_COLUMNS: readonly { table: 'rooms' | 'seats'; column: string; ddl: string }[] = [
  { table: 'rooms', column: 'claim_nonce_hash', ddl: 'ALTER TABLE rooms ADD COLUMN claim_nonce_hash TEXT' },
  { table: 'seats', column: 'claim_nonce_hash', ddl: 'ALTER TABLE seats ADD COLUMN claim_nonce_hash TEXT' },
];
/** 열이 생긴 뒤에 만든다 */
const V2_INDEXES = `
CREATE UNIQUE INDEX IF NOT EXISTS rooms_by_claim_nonce ON rooms (game_id, claim_nonce_hash) WHERE claim_nonce_hash IS NOT NULL;
`;

interface RoomRow {
  game_id: string;
  room_id: string;
  room_code: string;
  seed: number;
  options_json: string;
  state_json: string;
  version: number;
  created_at: number;
  updated_at: number;
  expires_at: number | null;
  claim_nonce_hash?: string | null;
}
interface SeatRow {
  game_id: string;
  room_id: string;
  seat_id: string;
  key_hash: string;
  claimed_at: number;
  claim_nonce_hash?: string | null;
}

function toRoom(row: RoomRow): RoomRecord {
  return {
    gameId: row.game_id,
    roomId: row.room_id,
    roomCode: row.room_code,
    seed: Number(row.seed),
    options: JSON.parse(row.options_json) as Record<string, unknown>,
    stateJson: row.state_json,
    version: Number(row.version),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    expiresAt: row.expires_at === null ? null : Number(row.expires_at),
    claimNonceHash: row.claim_nonce_hash ?? null,
  };
}
function toSeat(row: SeatRow): SeatRecord {
  return {
    gameId: row.game_id,
    roomId: row.room_id,
    seatId: row.seat_id,
    keyHash: row.key_hash,
    claimedAt: Number(row.claimed_at),
    claimNonceHash: row.claim_nonce_hash ?? null,
  };
}
function receiptJson(r: Receipt): string {
  const { duplicate: _dup, ...rest } = r; // 전송 시 덧붙이는 표시 — 저장하지 않는다
  return JSON.stringify(rest);
}

/** Node 내장 모듈을 쓸 때만 꺼낸다 */
function builtin<T>(id: 'node:sqlite' | 'node:fs' | 'node:path'): T {
  const proc = (globalThis as { process?: NodeJS.Process }).process;
  const mod = proc?.getBuiltinModule?.(id as string) as T | undefined;
  if (!mod) throw new Error(`${id} 를 쓸 수 없다 — Node.js 22.13 이상이 필요하다.`);
  return mod;
}

export interface SqliteStoreOptions {
  /** 잠금 대기 시간(ms). 기본 5000 */
  busyTimeoutMs?: number;
}

export class SqliteStore implements RoomStore {
  readonly path: string;
  private db: DatabaseSync;
  private st: Record<
    | 'insertRoom'
    | 'getRoom'
    | 'getRoomByCode'
    | 'getRoomByClaimNonce'
    | 'claimSeat'
    | 'rekeySeat'
    | 'getSeat'
    | 'listSeats'
    | 'getReceipt'
    | 'putReceipt'
    | 'casRoom'
    | 'hasReceipt'
    | 'insertReceipt'
    | 'purge',
    StatementSync
  >;
  private closed = false;

  constructor(path: string = ':memory:', options: SqliteStoreOptions = {}) {
    this.path = path;
    const memory = path === ':memory:' || path === '';
    if (!memory && !path.startsWith('file:')) {
      const { dirname, resolve } = builtin<typeof import('node:path')>('node:path');
      builtin<typeof import('node:fs')>('node:fs').mkdirSync(dirname(resolve(path)), { recursive: true });
    }
    const { DatabaseSync } = builtin<typeof import('node:sqlite')>('node:sqlite');
    this.db = new DatabaseSync(memory ? ':memory:' : path);
    const busy = Math.max(0, Math.floor(options.busyTimeoutMs ?? 5000));
    this.db.exec(`PRAGMA busy_timeout = ${busy};`);
    if (!memory) this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    this.migrate();

    const p = (sql: string) => this.db.prepare(sql);
    this.st = {
      insertRoom: p(
        `INSERT INTO rooms (game_id, room_id, room_code, seed, options_json, state_json, version, created_at, updated_at, expires_at, claim_nonce_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ),
      getRoom: p('SELECT * FROM rooms WHERE game_id = ? AND room_id = ?'),
      getRoomByCode: p('SELECT * FROM rooms WHERE game_id = ? AND room_code = ?'),
      getRoomByClaimNonce: p('SELECT * FROM rooms WHERE game_id = ? AND claim_nonce_hash = ?'),
      claimSeat: p(
        `INSERT INTO seats (game_id, room_id, seat_id, key_hash, claimed_at, claim_nonce_hash)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM rooms WHERE game_id = ?1 AND room_id = ?2)
         ON CONFLICT (game_id, room_id, seat_id) DO NOTHING`,
      ),
      rekeySeat: p(
        `UPDATE seats SET key_hash = ?
         WHERE game_id = ? AND room_id = ? AND seat_id = ? AND claim_nonce_hash IS NOT NULL AND claim_nonce_hash = ?`,
      ),
      getSeat: p('SELECT * FROM seats WHERE game_id = ? AND room_id = ? AND seat_id = ?'),
      listSeats: p('SELECT * FROM seats WHERE game_id = ? AND room_id = ? ORDER BY claimed_at, seat_id'),
      getReceipt: p(
        'SELECT receipt_json FROM receipts WHERE game_id = ? AND room_id = ? AND seat_id = ? AND command_id = ?',
      ),
      putReceipt: p(
        `INSERT INTO receipts (game_id, room_id, seat_id, command_id, status, version, receipt_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (game_id, room_id, seat_id, command_id) DO NOTHING`,
      ),
      casRoom: p(
        `UPDATE rooms SET state_json = ?, version = ?, updated_at = ?
         WHERE game_id = ? AND room_id = ? AND version = ?`,
      ),
      hasReceipt: p(
        'SELECT 1 AS x FROM receipts WHERE game_id = ? AND room_id = ? AND seat_id = ? AND command_id = ?',
      ),
      insertReceipt: p(
        `INSERT INTO receipts (game_id, room_id, seat_id, command_id, status, version, receipt_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ),
      purge: p('DELETE FROM rooms WHERE expires_at IS NOT NULL AND expires_at < ?'),
    };
  }

  private migrate() {
    const row = this.db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;
    const current = Number(row?.user_version ?? 0);
    if (current > SCHEMA_VERSION) {
      throw new Error(`저장소 스키마(${current})가 이 서버(${SCHEMA_VERSION})보다 새롭다.`);
    }
    this.db.exec('BEGIN IMMEDIATE');
    try {
      // 새 DB 면 v2 표를 그대로 만들고, v1 DB 면 표는 두고 빠진 열·색인만 붙인다 (여러 번 열어도 같다)
      this.db.exec(SCHEMA);
      for (const c of V2_COLUMNS) {
        const cols = this.db.prepare(`PRAGMA table_info(${c.table})`).all() as { name: string }[];
        if (!cols.some((x) => x.name === c.column)) this.db.exec(c.ddl);
      }
      this.db.exec(V2_INDEXES);
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
      this.db.exec('COMMIT');
    } catch (e) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        /* 이미 롤백됨 */
      }
      throw e;
    }
  }

  insertRoom(room: RoomRecord): void {
    this.st.insertRoom.run(
      room.gameId,
      room.roomId,
      room.roomCode,
      room.seed,
      JSON.stringify(room.options ?? {}),
      room.stateJson,
      room.version,
      room.createdAt,
      room.updatedAt,
      room.expiresAt,
      room.claimNonceHash ?? null,
    );
  }

  getRoom(gameId: string, roomId: string): RoomRecord | null {
    const row = this.st.getRoom.get(gameId, roomId) as RoomRow | undefined;
    return row ? toRoom(row) : null;
  }

  getRoomByCode(gameId: string, roomCode: string): RoomRecord | null {
    const row = this.st.getRoomByCode.get(gameId, roomCode) as RoomRow | undefined;
    return row ? toRoom(row) : null;
  }

  getRoomByClaimNonce(gameId: string, claimNonceHash: string): RoomRecord | null {
    const row = this.st.getRoomByClaimNonce.get(gameId, claimNonceHash) as RoomRow | undefined;
    return row ? toRoom(row) : null;
  }

  claimSeat(seat: SeatRecord): boolean {
    const r = this.st.claimSeat.run(
      seat.gameId,
      seat.roomId,
      seat.seatId,
      seat.keyHash,
      seat.claimedAt,
      seat.claimNonceHash ?? null,
    );
    return Number(r.changes) === 1;
  }

  rekeySeat(args: { gameId: string; roomId: string; seatId: string; claimNonceHash: string; keyHash: string }): boolean {
    const r = this.st.rekeySeat.run(args.keyHash, args.gameId, args.roomId, args.seatId, args.claimNonceHash);
    return Number(r.changes) === 1;
  }

  getSeat(gameId: string, roomId: string, seatId: string): SeatRecord | null {
    const row = this.st.getSeat.get(gameId, roomId, seatId) as SeatRow | undefined;
    return row ? toSeat(row) : null;
  }

  listSeats(gameId: string, roomId: string): SeatRecord[] {
    return (this.st.listSeats.all(gameId, roomId) as unknown as SeatRow[]).map(toSeat);
  }

  getReceipt(gameId: string, roomId: string, seatId: string, commandId: string): Receipt | null {
    const row = this.st.getReceipt.get(gameId, roomId, seatId, commandId) as { receipt_json: string } | undefined;
    return row ? (JSON.parse(row.receipt_json) as Receipt) : null;
  }

  putReceipt(gameId: string, roomId: string, receipt: Receipt): void {
    // 처음 영수증이 이긴다 (ON CONFLICT DO NOTHING)
    this.st.putReceipt.run(
      gameId,
      roomId,
      receipt.seatId,
      receipt.commandId,
      receipt.status,
      receipt.version,
      receiptJson(receipt),
    );
  }

  commit(args: {
    gameId: string;
    roomId: string;
    expectedVersion: number;
    nextVersion: number;
    stateJson: string;
    receipt: Receipt;
    now: number;
  }): boolean {
    const { gameId, roomId, receipt } = args;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      // 같은 명령이 이미 처리됐으면(다른 프로세스 등) 커밋하지 않는다 — 호출자가 영수증을 다시 읽는다
      if (this.st.hasReceipt.get(gameId, roomId, receipt.seatId, receipt.commandId)) {
        this.db.exec('ROLLBACK');
        return false;
      }
      const r = this.st.casRoom.run(args.stateJson, args.nextVersion, args.now, gameId, roomId, args.expectedVersion);
      if (Number(r.changes) !== 1) {
        this.db.exec('ROLLBACK');
        return false;
      }
      this.st.insertReceipt.run(
        gameId,
        roomId,
        receipt.seatId,
        receipt.commandId,
        receipt.status,
        receipt.version,
        receiptJson(receipt),
      );
      this.db.exec('COMMIT');
      return true;
    } catch (e) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        /* 이미 롤백됨 */
      }
      throw e;
    }
  }

  /** 보관 기한이 `before` 보다 이전에 끝난 방을 지운다 (좌석·영수증은 외래키로 함께). 지운 방 수 */
  purgeExpired(before: number): number {
    return Number(this.st.purge.run(before).changes);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}
