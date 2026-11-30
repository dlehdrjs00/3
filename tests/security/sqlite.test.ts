/**
 * [보안] SQLite: 재접속 키 원문이 어디에도 저장되지 않는지(해시만), SQL 주입(닉네임·방 코드·roomId·seatId·commandId).
 * 실서버(createServerApp, 포트 0) + 임시 파일 DB. 서버를 닫은 뒤 DB 파일(+WAL)을 직접 읽어 확인한다.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startSecServer, type SecServer } from './helpers/server';
import { GAME_ID, Seat, Table, createRoom, joinRoom, newReqId } from './helpers/table';
import { SecClient } from './helpers/ws-client';

const INJECT_NICKS = ["x' OR '1'='1", "';DROP TABLE", '"); --', "\\'; --", 'a`b`; --', "'||SELECT 1"];

function dumpAll(dbPath: string): { tables: string[]; text: string; seats: Record<string, unknown>[]; counts: Record<string, number> } {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`).all() as { name: string }[]).map((r) => r.name);
    const parts: string[] = [];
    const counts: Record<string, number> = {};
    for (const t of tables) {
      const rows = db.prepare(`SELECT * FROM "${t}"`).all() as Record<string, unknown>[];
      counts[t] = rows.length;
      parts.push(JSON.stringify(rows));
    }
    const seats = db.prepare('SELECT * FROM seats').all() as Record<string, unknown>[];
    return { tables, text: parts.join('\n'), seats, counts };
  } finally {
    db.close();
  }
}

describe('[보안] SQLite 저장 내용·SQL 주입', () => {
  let dir: string;
  let dbPath: string;
  let server: SecServer;
  const keys: { seatId: string; key: string; nickname: string }[] = [];
  let roomCode = '';
  let roomId = '';

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'sec-sqlite-'));
    dbPath = path.join(dir, 'rooms.sqlite');
    server = await startSecServer({ dbPath });
    const t = await Table.open(server, ['방장', ...INJECT_NICKS.slice(0, 5)]);
    for (const s of t.seats) keys.push({ seatId: s.seatId, key: s.key, nickname: s.nickname });
    roomCode = t.host.roomCode;
    roomId = t.roomId;
    // 두 번째 방(주입 닉네임으로 생성)
    const s2 = new Seat('x', INJECT_NICKS[5]!);
    await createRoom(server, s2);
    keys.push({ seatId: s2.seatId, key: s2.key, nickname: s2.nickname });
    // 재접속(복귀)도 한 번씩 — 복귀 시 키를 다시 저장하지 않는지
    for (const s of t.seats.slice(0, 2)) await t.reconnect(s);
    // 명령 몇 개(영수증 저장)
    await t.mustAccept(t.host, 'setRounds', { rounds: 2 });
    await t.cmd(t.seats[1]!, 'setRounds', { rounds: 1 });
    for (const s of [...t.seats, s2]) for (const c of s.clients) await c.close();
  });

  afterAll(async () => {
    await server?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('SQL 주입: 방 코드·roomId·seatId·gameId에 SQL 조각 → 정상 거절(room-not-found 등), 서버 오류 없음', async () => {
    const c = await SecClient.connect(server.url, 'sqli');
    const tries: Array<[Record<string, unknown>, string]> = [
      [{ t: 'join', gameId: GAME_ID, roomCode: "' OR 1=1 --", nickname: '주입' }, 'room-not-found'],
      [{ t: 'join', gameId: GAME_ID, roomCode: `${roomCode}' --`, nickname: '주입' }, 'room-not-found'],
      [{ t: 'join', gameId: GAME_ID, roomCode: "AB'; DROP TABLE rooms; --", nickname: '주입' }, 'room-not-found'],
      [{ t: 'join', gameId: "devils-edit' OR '1'='1", roomCode, nickname: '주입' }, 'unknown-game'],
      [{ t: 'resume', gameId: GAME_ID, roomId: "' OR '1'='1", seatId: "' OR 1=1 --", reconnectKey: "' OR 1=1 --" }, 'room-not-found'],
      [{ t: 'resume', gameId: GAME_ID, roomId, seatId: "' OR 1=1 --", reconnectKey: "x' OR '1'='1" }, 'bad-key'],
      [{ t: 'resume', gameId: GAME_ID, roomId, seatId: keys[0]!.seatId, reconnectKey: "' OR key_hash LIKE '%" }, 'bad-key'],
    ];
    for (const [msg, code] of tries) {
      const reqId = newReqId();
      c.send({ ...msg, reqId });
      expect(await c.waitFor((m) => m.t === 'join-error' && m.reqId === reqId), JSON.stringify(msg)).toMatchObject({ code });
    }
    await c.close();
    expect(server.log.lines.filter((l) => l.startsWith('error'))).toEqual([]);
  });

  it('SQL 주입 닉네임으로도 입장 가능하고 그대로(텍스트로) 저장된다 — 테이블·행 수 온전', async () => {
    await server.close();
    const { tables, seats, counts } = dumpAll(dbPath);
    expect(tables).toEqual(expect.arrayContaining(['rooms', 'seats', 'receipts']));
    expect(counts.rooms).toBe(2);
    expect(counts.seats).toBe(keys.length);
    const stored = seats.map((s) => s.nickname);
    for (const n of INJECT_NICKS) expect(stored).toContain(n);
  });

  it('재접속 키 원문은 DB(모든 테이블·모든 행)에 없고, seats.key_hash = sha256(키) hex만 있다', () => {
    const { text, seats } = dumpAll(dbPath);
    for (const k of keys) {
      expect(text).not.toContain(k.key);
      const row = seats.find((s) => s.seat_id === k.seatId)!;
      expect(row.key_hash).toBe(createHash('sha256').update(k.key, 'utf8').digest('hex'));
      expect(String(row.key_hash)).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(Object.keys(seats[0]!).sort()).toEqual(['created_at', 'game_id', 'key_hash', 'nickname', 'room_id', 'seat_id']);
  });

  it('DB 파일 바이트(본 파일·-wal·-shm)에도 재접속 키 원문이 없다', () => {
    const files = [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].filter((f) => existsSync(f));
    expect(files.length).toBeGreaterThanOrEqual(1);
    for (const f of files) {
      const bytes = readFileSync(f);
      for (const k of keys) expect(bytes.includes(Buffer.from(k.key, 'utf8')), `${path.basename(f)}에 키`).toBe(false);
    }
  });

  it('같은 DB로 서버를 다시 띄워도(복원) 키로만 복귀되고, 주입 닉네임이 그대로 복원된다', async () => {
    const s2 = await startSecServer({ dbPath });
    try {
      expect(s2.app.manager.roomCount()).toBe(2);
      const c = await SecClient.connect(s2.url, 'restored');
      const target = keys[1]!;
      c.send({ t: 'resume', reqId: 'rs1', gameId: GAME_ID, roomId, seatId: target.seatId, reconnectKey: target.key });
      const m = await c.waitFor((x) => x.reqId === 'rs1');
      expect(m.t).toBe('joined');
      expect(m.result.view.players.map((p: { nickname: string }) => p.nickname)).toEqual(expect.arrayContaining(INJECT_NICKS.slice(0, 5)));
      c.send({ t: 'resume', reqId: 'rs2', gameId: GAME_ID, roomId, seatId: keys[2]!.seatId, reconnectKey: createHash('sha256').update(keys[2]!.key).digest('hex') });
      expect(await c.waitFor((x) => x.reqId === 'rs2')).toMatchObject({ t: 'join-error', code: 'bad-key' });
      await c.close();
    } finally {
      await s2.close();
    }
  });
});

describe('[보안] 방 코드 입장은 새 좌석만 — DB 수준 확인', () => {
  it('같은 닉네임으로 여러 번 입장해도 좌석·키가 매번 새로 생긴다', async () => {
    const server = await startSecServer();
    try {
      const host = new Seat('h', '같은이름');
      await createRoom(server, host);
      const a = new Seat('a', '같은이름');
      const b = new Seat('b', '같은이름');
      await joinRoom(server, a, host.roomCode);
      await joinRoom(server, b, host.roomCode.toLowerCase());
      expect(new Set([host.seatId, a.seatId, b.seatId]).size).toBe(3);
      expect(new Set([host.key, a.key, b.key]).size).toBe(3);
      for (const s of [host, a, b]) await s.client.close();
    } finally {
      await server.close();
    }
  });
});
