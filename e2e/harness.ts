/**
 * E2E 전용 서버 하니스(tsx로 실행). 운영 서버 코드에는 아무것도 더하지 않는다.
 *
 *   node_modules/.bin/tsx e2e/harness.ts
 *
 * - 실제 서버(apps/server/src/main.ts의 startServer)를 127.0.0.1, ':memory:' DB, tickMs 200, allowDictOverride true로 띄운다.
 * - 시계는 "실제 시각 + 앞당긴 양"이다(조작 가능한 시계). 서버마다 따로 갖는다(시간 시나리오가 다른 방을 만료시키지 않게).
 * - 제어 통로: 127.0.0.1의 별도 HTTP 포트(JSON). 준비되면 표준출력에 한 줄 JSON {"ready":true,"control":포트}를 쓴다.
 * - 표준입력이 닫히면(부모 프로세스가 끝나면) 모든 서버를 닫고 끝난다.
 *
 * 제어 API (모두 JSON 응답)
 *   GET  /healthz
 *   POST /servers                      → { id, port }            새 서버
 *   POST /servers/:id/advance {ms}     → { now, offset }          시계 앞당기기
 *   POST /servers/:id/tick             → { changed, purged }      tickNow 한 번
 *   GET  /servers/:id/now              → { now, offset }
 *   GET  /servers/:id/rooms/:roomId    → 방 상태 요약(원문 없음: 개수·원장 행·잔액·명령 결과 코드)
 *   GET  /servers/:id/log              → { lines }                서버 로그(본문이 새지 않는지 확인용)
 *   POST /servers/:id/close
 *   GET  /dict/:version                → { version, cards, practice, moving:[{id, headword, senseLabel}] }
 *   POST /shutdown
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { RunningServer } from '../apps/server/src/app.ts';
import { startServer } from '../apps/server/src/main.ts';
import { RELAXED_LIMITS } from '../apps/server/src/ws.ts';
import { CURRENT_DICT_VERSION, getDictDef, listDictVersions } from '../packages/word-mass/src/dict/registry.ts';

class ShiftClock {
  offset = 0;
  now(): number {
    return Date.now() + this.offset;
  }
}

interface Entry {
  id: string;
  server: RunningServer;
  clock: ShiftClock;
  log: string[];
}

const servers = new Map<string, Entry>();
let nextId = 1;

async function newServer(): Promise<Entry> {
  const clock = new ShiftClock();
  const log: string[] = [];
  const server = await startServer({
    port: 0,
    host: '127.0.0.1',
    dbPath: ':memory:',
    clock,
    tickMs: 200,
    allowDictOverride: true,
    // E2E는 한 IP(127.0.0.1)에서 방·연결을 많이 만든다 → 넉넉한 시험용 제한(ARCHITECTURE 9.1 S4·S5, 운영 기본값은 그대로)
    limits: RELAXED_LIMITS,
    log: (line: string) => {
      log.push(line);
      if (log.length > 2000) log.shift();
    },
  });
  const id = String(nextId++);
  const e: Entry = { id, server, clock, log };
  servers.set(id, e);
  return e;
}

type Row = Record<string, unknown>;

function roomStats(e: Entry, roomId: string): Row {
  const db = e.server.db;
  const core = db.prepare('SELECT version, code, created_at FROM core_rooms WHERE room_id = ?').get(roomId) as Row | undefined;
  const wm = db
    .prepare(
      'SELECT phase, dict_version, rules_version, card_id, ready_a, ready_b, joined_a, joined_b, started_at, ends_at, ended_at, end_reason, ended_by, purge_at, rematch_code FROM wm_rooms WHERE room_id = ?',
    )
    .get(roomId) as Row | undefined;
  if (!core && !wm) return { exists: false, roomId };
  const n = (sql: string): number => Number((db.prepare(sql).get(roomId) as Row | undefined)?.n ?? 0);
  // 원문(text)은 꺼내지 않는다: 순번·보낸 좌석·확인 여부만
  const messages = db.prepare('SELECT seq, sender, acked, command_id FROM wm_messages WHERE room_id = ? ORDER BY seq').all(roomId);
  const ledger = db
    .prepare('SELECT seq, command_id, dict_version, lexeme_id, count, from_seat, to_seat FROM wm_ledger WHERE room_id = ? ORDER BY seq, lexeme_id')
    .all(roomId);
  const moved = db.prepare('SELECT lexeme_id, a, b FROM wm_balances WHERE room_id = ? AND NOT (a = 1 AND b = 1) ORDER BY lexeme_id').all(roomId);
  const commands = db.prepare('SELECT seat_id, command_id, type, outcome_json, created_at FROM core_commands WHERE room_id = ? ORDER BY created_at').all(roomId) as Row[];
  const signals = db.prepare('SELECT seat, lexeme_id, hidden FROM wm_signals WHERE room_id = ? ORDER BY seat').all(roomId);
  return {
    exists: true,
    roomId,
    version: core?.version ?? null,
    code: core?.code ?? null,
    room: wm ?? null,
    seats: n('SELECT COUNT(*) AS n FROM core_seats WHERE room_id = ?'),
    messageCount: messages.length,
    messages,
    ledger,
    balanceRows: n('SELECT COUNT(*) AS n FROM wm_balances WHERE room_id = ?'),
    moved: Object.fromEntries((moved as Row[]).map((r) => [String(r.lexeme_id), { A: Number(r.a), B: Number(r.b) }])),
    commands: commands.map((c) => {
      const o = JSON.parse(String(c.outcome_json)) as { status?: string; code?: string };
      return { seat: c.seat_id, commandId: c.command_id, type: c.type, status: o.status ?? null, code: o.code ?? null };
    }),
    signals,
  };
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const buf = Buffer.from(JSON.stringify(body), 'utf8');
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': String(buf.length) });
  res.end(buf);
}

async function readJson(req: IncomingMessage): Promise<Row> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  const v = JSON.parse(raw) as unknown;
  return typeof v === 'object' && v !== null ? (v as Row) : {};
}

async function closeAll(): Promise<void> {
  const all = [...servers.values()];
  servers.clear();
  await Promise.allSettled(all.map((e) => e.server.close()));
}

let shuttingDown = false;
async function shutdown(code = 0): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  const force = setTimeout(() => process.exit(code), 3000);
  force.unref();
  await closeAll();
  control.close();
  process.exit(code);
}

const control = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const method = req.method ?? 'GET';
    try {
      if (parts.length === 1 && parts[0] === 'healthz') return send(res, 200, { ok: true, servers: servers.size });
      if (parts.length === 1 && parts[0] === 'shutdown' && method === 'POST') {
        send(res, 200, { ok: true });
        setTimeout(() => void shutdown(0), 10);
        return;
      }
      if (parts[0] === 'dict' && parts.length === 2) {
        const version = parts[1] === 'current' ? CURRENT_DICT_VERSION : parts[1];
        const def = getDictDef(version);
        return send(res, 200, {
          version: def.version,
          current: CURRENT_DICT_VERSION,
          versions: listDictVersions(),
          cards: def.cards,
          practice: def.practice,
          roleNames: def.roleNames,
          moving: def.moving.map((m) => ({ id: m.id, headword: m.headword, senseLabel: m.senseLabel ?? null })),
        });
      }
      if (parts[0] === 'servers') {
        if (parts.length === 1 && method === 'POST') {
          const e = await newServer();
          return send(res, 200, { id: e.id, port: e.server.port });
        }
        const e = servers.get(parts[1] ?? '');
        if (!e) return send(res, 404, { error: 'NO_SERVER' });
        const op = parts[2];
        if (op === 'advance' && method === 'POST') {
          const body = await readJson(req);
          const ms = Number(body.ms);
          if (!Number.isFinite(ms) || ms < 0) return send(res, 400, { error: 'BAD_MS' });
          e.clock.offset += ms;
          return send(res, 200, { now: e.clock.now(), offset: e.clock.offset });
        }
        if (op === 'tick' && method === 'POST') {
          const r = e.server.tickNow();
          return send(res, 200, { changed: r.changed.length, purged: r.purged.length, now: e.clock.now() });
        }
        if (op === 'now') return send(res, 200, { now: e.clock.now(), offset: e.clock.offset });
        if (op === 'log') return send(res, 200, { lines: e.log });
        if (op === 'rooms' && parts[3]) return send(res, 200, roomStats(e, parts[3]));
        if (op === 'close' && method === 'POST') {
          servers.delete(e.id);
          await e.server.close();
          return send(res, 200, { ok: true });
        }
      }
      return send(res, 404, { error: 'NOT_FOUND' });
    } catch (err) {
      return send(res, 500, { error: (err as Error)?.message ?? String(err) });
    }
  })();
});

control.listen(0, '127.0.0.1', () => {
  const port = (control.address() as AddressInfo).port;
  process.stdout.write(`${JSON.stringify({ ready: true, control: port })}\n`);
});

// 부모가 끝나면(표준입력 닫힘) 함께 끝난다
process.stdin.on('end', () => void shutdown(0));
process.stdin.on('error', () => void shutdown(0));
process.stdin.resume();
process.once('SIGTERM', () => void shutdown(0));
process.once('SIGINT', () => void shutdown(0));
