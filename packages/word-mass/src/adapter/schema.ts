/**
 * word-mass 게임 테이블(접두사 wm_). ARCHITECTURE 4.2.
 * wm_balances의 CHECK가 DB 수준 불변식이다: 어떤 버그가 있어도 음수 잔액이나 총량 변화는 커밋될 수 없다.
 * (wm_rooms의 joined_a/joined_b는 좌석 입장 여부를 어댑터 안에서 알기 위한 추가 열이다.)
 * - wm_rooms.rematch_room_id(9.1 S8): 옛 방에 새 판 방 id를 저장한다. 새 판 방이 지워지면 비운다.
 *   옛 개발 DB에는 migrateWordMass가 열을 더한다(멱등).
 * - wm_signal_hides(9.1 S9): 받은 사람이 숨긴 (요청자 좌석, 낱말). 그 판 동안 같은 낱말 손 내밀기는 숨긴 채로 둔다.
 *   종료(원문·원장과 함께)와 삭제 때 지운다.
 */
import type { DatabaseSync } from 'node:sqlite';
import { TOTAL_PER_LEXEME } from '../contracts.ts';

export const WM_TABLES = ['wm_rooms', 'wm_balances', 'wm_messages', 'wm_ledger', 'wm_signals', 'wm_signal_hides'] as const;

export const WM_SCHEMA = `
CREATE TABLE IF NOT EXISTS wm_rooms (
  room_id        TEXT    NOT NULL PRIMARY KEY,
  dict_version   TEXT    NOT NULL,
  rules_version  TEXT    NOT NULL,
  card_id        TEXT    NOT NULL,
  phase          TEXT    NOT NULL CHECK (phase IN ('lobby', 'active', 'ended')),
  ready_a        INTEGER NOT NULL DEFAULT 0 CHECK (ready_a IN (0, 1)),
  ready_b        INTEGER NOT NULL DEFAULT 0 CHECK (ready_b IN (0, 1)),
  joined_a       INTEGER NOT NULL DEFAULT 0 CHECK (joined_a IN (0, 1)),
  joined_b       INTEGER NOT NULL DEFAULT 0 CHECK (joined_b IN (0, 1)),
  created_at     INTEGER NOT NULL,
  started_at     INTEGER,
  ends_at        INTEGER,
  ended_at       INTEGER,
  end_reason     TEXT    CHECK (end_reason IS NULL OR end_reason IN ('manual', 'expired')),
  ended_by       TEXT    CHECK (ended_by IS NULL OR ended_by IN ('A', 'B')),
  purge_at       INTEGER,
  next_seq       INTEGER NOT NULL DEFAULT 1 CHECK (next_seq >= 1),
  aggregate_json TEXT,
  rematch_code   TEXT,
  rematch_room_id TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS wm_rooms_phase_ends ON wm_rooms (phase, ends_at);
CREATE INDEX IF NOT EXISTS wm_rooms_phase_purge ON wm_rooms (phase, purge_at);
CREATE INDEX IF NOT EXISTS wm_rooms_phase_created ON wm_rooms (phase, created_at);

CREATE TABLE IF NOT EXISTS wm_balances (
  room_id   TEXT    NOT NULL,
  lexeme_id TEXT    NOT NULL,
  a         INTEGER NOT NULL,
  b         INTEGER NOT NULL,
  PRIMARY KEY (room_id, lexeme_id),
  CHECK (a >= 0 AND b >= 0 AND a + b = ${TOTAL_PER_LEXEME})
) STRICT;

CREATE TABLE IF NOT EXISTS wm_messages (
  room_id    TEXT    NOT NULL,
  seq        INTEGER NOT NULL,
  sender     TEXT    NOT NULL CHECK (sender IN ('A', 'B')),
  text       TEXT    NOT NULL,
  moves_json TEXT    NOT NULL,
  at         INTEGER NOT NULL,
  command_id TEXT    NOT NULL,
  acked      INTEGER NOT NULL DEFAULT 0 CHECK (acked IN (0, 1)),
  PRIMARY KEY (room_id, seq)
) STRICT;

CREATE TABLE IF NOT EXISTS wm_ledger (
  room_id      TEXT    NOT NULL,
  seq          INTEGER NOT NULL,
  command_id   TEXT    NOT NULL,
  dict_version TEXT    NOT NULL,
  lexeme_id    TEXT    NOT NULL,
  count        INTEGER NOT NULL CHECK (count > 0),
  from_seat    TEXT    NOT NULL CHECK (from_seat IN ('A', 'B')),
  to_seat      TEXT    NOT NULL CHECK (to_seat IN ('A', 'B') AND to_seat <> from_seat),
  PRIMARY KEY (room_id, seq, lexeme_id)
) STRICT;

CREATE TABLE IF NOT EXISTS wm_signals (
  room_id   TEXT    NOT NULL,
  seat      TEXT    NOT NULL CHECK (seat IN ('A', 'B')),
  lexeme_id TEXT    NOT NULL,
  at        INTEGER NOT NULL,
  hidden    INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
  PRIMARY KEY (room_id, seat)
) STRICT;

CREATE TABLE IF NOT EXISTS wm_signal_hides (
  room_id   TEXT    NOT NULL,
  seat      TEXT    NOT NULL CHECK (seat IN ('A', 'B')),
  lexeme_id TEXT    NOT NULL,
  PRIMARY KEY (room_id, seat, lexeme_id)
) STRICT;
`;

export function migrateWordMass(db: DatabaseSync): void {
  db.exec(WM_SCHEMA);
  // 옛 개발 DB(rematch_room_id 열 이전)에도 열을 더한다. 이미 있으면 아무것도 하지 않는다.
  const cols = new Set(db.prepare('PRAGMA table_info(wm_rooms)').all().map((r) => String(r.name)));
  if (!cols.has('rematch_room_id')) db.exec('ALTER TABLE wm_rooms ADD COLUMN rematch_room_id TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS wm_rooms_rematch_room ON wm_rooms (rematch_room_id)');
}
