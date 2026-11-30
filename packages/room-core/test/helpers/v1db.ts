/**
 * 스키마 v1(891a5cb 까지) SQLite 파일 DB 를 만드는 테스트 도우미 — v2 이전(RR-13 claim_nonce_hash) 확인용.
 * room-core 와 apps/server 테스트가 함께 쓴다.
 */
import { hashReconnectKey } from '../../src/codes.ts';
import { makeSecretGame } from './fakeGame.ts';

// node:sqlite 는 Vite 가 정적 import 를 풀지 못한다 — 저장소처럼 실행 시에 꺼낸다
const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');

/** 891a5cb 까지의 스키마(v1) 원문 */
export const V1_SCHEMA = `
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

/** v1 DB 에 넣는 방 하나: 게임 test-secret, red 만 앉음(nonce 없음), 버전 1(red 가 3 올림) */
export const V1_FIXTURE = {
  gameId: 'test-secret',
  roomId: '11111111-2222-4333-8444-555555555555',
  roomCode: 'ACDEF',
  redKey: 'c3'.repeat(32),
  seed: 77,
} as const;

/** v1 서버가 남긴 것과 같은 파일 DB 를 만든다. 넣은 커밋 영수증을 돌려준다 */
export function writeV1Db(file: string) {
  const f = V1_FIXTURE;
  const game = makeSecretGame(f.gameId);
  const state0 = game.createState({ seed: f.seed, options: {} });
  const r = game.apply(state0, 'red', { type: 'inc', payload: { by: 3 } });
  if (!r.ok) throw new Error('준비 실패');
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec(V1_SCHEMA);
    db.exec('PRAGMA user_version = 1');
    db.prepare('INSERT INTO rooms VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      f.gameId, f.roomId, f.roomCode, f.seed, '{}', JSON.stringify(r.state), 1, 1_700_000_000_000, 1_700_000_000_500, null,
    );
    db.prepare('INSERT INTO seats VALUES (?, ?, ?, ?, ?)').run(f.gameId, f.roomId, 'red', hashReconnectKey(f.redKey), 1_700_000_000_100);
    const receipt = { commandId: 'old-1', seatId: 'red', type: 'inc', status: 'committed', version: 1, events: ['red 가 3 올렸다'] };
    db.prepare('INSERT INTO receipts VALUES (?, ?, ?, ?, ?, ?, ?)').run(f.gameId, f.roomId, 'red', 'old-1', 'committed', 1, JSON.stringify(receipt));
    return receipt;
  } finally {
    db.close();
  }
}
