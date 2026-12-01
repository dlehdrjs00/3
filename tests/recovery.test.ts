/**
 * 7단계 좌석 복구 계약 v2 — 서버 수준 시나리오(ARCHITECTURE 10.3, ACCEPTANCE 8.2의 1·2·22).
 *
 * 실제 언어 엔진(main.ts startServer)과 **운영 기본 제한값**(limits를 넘기지 않음)으로 시나리오마다 새 서버를 띄운다.
 * Node ws 클라이언트가 화면 대신 같은 메시지를 보낸다(화면 쪽 재시도·보류 기록은 클라이언트 트랙 시험).
 *
 * 모든 시나리오에서 함께 확인하는 것:
 *  - 방·좌석 중복 생성 없음(core_rooms·core_seats 행 수)
 *  - 상대 좌석 획득 없음(좌석 id와 상대 입장 결과)
 *  - 재접속 키 노출 없음(요청한 연결 밖의 응답·뷰·다른 좌석 연결·로그에 키·해시 없음)
 *  - 삭제된 원문 재전송 없음(복구 응답의 닫힌 방 뷰, purge 뒤 DB 파일·WAL 바이트)
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { JoinResult, ServerMessage } from '../packages/room-core/src/contracts.ts';
import { REQUEST_TOMBSTONE_MS } from '../packages/room-core/src/contracts.ts';
import { hashKey, requestHash } from '../packages/room-core/src/keys.ts';
import { GAME_ID, RETENTION_MS, SESSION_MS, type WMView } from '../packages/word-mass/src/contracts.ts';
import { LOBBY_TTL_MS } from '../packages/word-mass/src/adapter/wordMassAdapter.ts';
import { startServer } from '../apps/server/src/main.ts';
import type { RunningServer } from '../apps/server/src/app.ts';
import { BASELINE, FakeClock, WsClient, cid, envOf, wsSend, type WsRoom } from './acceptance/helpers.ts';

/** 요청 키(32바이트 base64url 43자) */
const newKey = (): string => randomBytes(32).toString('base64url');

interface Booted {
  srv: RunningServer;
  clock: FakeClock;
  logs: string[];
  /** 서버가 받은 모든 연결의 원문 메시지(키 노출 검사용, 연결마다 따로) */
  clients: WsClient[];
}

/** 운영 기본 제한값(limits 없음)으로 새 서버 */
async function boot(o: { dbPath?: string; clock?: FakeClock; allowDictOverride?: boolean } = {}): Promise<Booted> {
  const clock = o.clock ?? new FakeClock();
  const logs: string[] = [];
  const srv = await startServer({
    port: 0,
    host: '127.0.0.1',
    dbPath: o.dbPath ?? ':memory:',
    clock,
    tickMs: 0,
    allowDictOverride: o.allowDictOverride === true,
    staticDir: join(tmpdir(), 'wm-recovery-no-static'),
    log: (l) => logs.push(l),
  });
  return { srv, clock, logs, clients: [] };
}

async function connect(b: Booted): Promise<WsClient> {
  const c = await WsClient.connect(b.srv.port);
  b.clients.push(c);
  return c;
}

function count(srv: RunningServer, table: string, where = '', ...args: Array<string | number>): number {
  return Number(srv.db.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get(...args)?.n);
}

function counts(srv: RunningServer): { rooms: number; seats: number } {
  return { rooms: count(srv, 'core_rooms'), seats: count(srv, 'core_seats') };
}

const createMsg = (requestKey: string, options?: unknown) => ({ t: 'create', gameId: GAME_ID, requestKey, ...(options !== undefined ? { options } : {}) });
const joinMsg = (code: string, requestKey: string) => ({ t: 'join', gameId: GAME_ID, code, requestKey });
const recoverMsg = (requestKey: string, abandon?: boolean) => ({ t: 'recover', gameId: GAME_ID, requestKey, ...(abandon !== undefined ? { abandon } : {}) });

/** 연결이 서버에서 정리될 때까지(close 처리 뒤) */
async function waitConnections(srv: RunningServer, n: number): Promise<void> {
  const t0 = Date.now();
  while (srv.transport.connectionCount() !== n) {
    if (Date.now() - t0 > 3000) throw new Error(`연결 수 ${n} 대기 시간 초과(현재 ${srv.transport.connectionCount()})`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

/**
 * 커밋 뒤 응답만 유실: 보내고, 서버가 처리해 응답(같은 reqId)을 보내면 앱이 읽기 전에 소켓을 끊는다.
 * before: 같은 연결에서 먼저 보낼 메시지(예: 끝난 방 resume — 새 판 요청자 확인용). 그 응답도 읽지 않는다
 */
function sendAndLose(port: number, msg: Record<string, unknown>, before?: Record<string, unknown>): Promise<void> {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    ws.once('open', () => {
      if (before) ws.send(JSON.stringify({ ...before, reqId: 'lose-0' }));
      else ws.send(JSON.stringify({ ...msg, reqId: 'lose-1' }));
    });
    ws.on('message', (d) => {
      // 앱이 읽기 전을 흉내: reqId만 보고 내용(키·뷰)은 쓰지 않는다
      const r = (JSON.parse(String(d)) as { reqId?: string }).reqId;
      if (r === 'lose-0') ws.send(JSON.stringify({ ...msg, reqId: 'lose-1' }));
      else if (r === 'lose-1') {
        ws.terminate();
        res();
      }
    });
    ws.once('error', rej);
  });
}

/** 마스크한 텍스트 프레임(클라이언트 → 서버) */
function maskedTextFrame(text: string): Buffer {
  const data = Buffer.from(text, 'utf8');
  const len = data.length;
  let head: Buffer;
  if (len < 126) head = Buffer.from([0x81, 0x80 | len]);
  else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x81;
    head[1] = 0x80 | 126;
    head.writeUInt16BE(len, 2);
  } else throw new Error('너무 긴 프레임');
  const mask = randomBytes(4);
  const body = Buffer.alloc(len);
  for (let i = 0; i < len; i++) body[i] = data[i] ^ mask[i % 4];
  return Buffer.concat([head, mask, body]);
}

/**
 * 서버 처리 전 연결 끊김: 프레임의 앞부분만 소켓에 쓰고 끊는다(서버는 메시지를 끝까지 받지 못해 처리하지 않는다)
 */
async function sendPartialThenDrop(b: Booted, msg: Record<string, unknown>): Promise<void> {
  const n0 = b.srv.transport.connectionCount();
  const ws = new WebSocket(`ws://127.0.0.1:${b.srv.port}/ws`);
  await new Promise<void>((res, rej) => {
    ws.once('open', () => res());
    ws.once('error', rej);
  });
  await waitConnections(b.srv, n0 + 1);
  const frame = maskedTextFrame(JSON.stringify({ ...msg, reqId: 'partial-1' }));
  const sock = (ws as unknown as { _socket: Socket })._socket;
  await new Promise<void>((res) => sock.write(frame.subarray(0, frame.length - 7), () => res()));
  await new Promise((r) => setTimeout(r, 30));
  sock.destroy();
  await waitConnections(b.srv, n0);
}

/** A가 만들고(요청 키), B가 들어와(요청 키) 둘 다 준비 → 시작 */
async function activeRoom(b: Booted, o: { kA?: string; kB?: string; options?: unknown } = {}): Promise<WsRoom & { kA: string; kB: string; startVersion: number }> {
  const kA = o.kA ?? newKey();
  const kB = o.kB ?? newKey();
  const a = await connect(b);
  const bb = await connect(b);
  const ja = await a.joinLike(createMsg(kA, o.options));
  const code = (ja.view as WMView).code;
  const jb = await bb.joinLike(joinMsg(code, kB));
  await a.waitVersion(jb.version);
  const room: WsRoom = { roomId: ja.roomId, code, keys: { A: kA, B: kB }, c: { A: a, B: bb } };
  const ra = await a.cmd(envOf(room.roomId, cid('ready'), a.version, 'ready', { ready: true }));
  await bb.waitVersion(ra.version);
  const rb = await bb.cmd(envOf(room.roomId, cid('ready'), bb.version, 'ready', { ready: true }));
  await Promise.all([a.waitVersion(rb.version), bb.waitVersion(rb.version)]);
  return { ...room, kA, kB, startVersion: rb.version };
}

/** 기준 대화 앞 두 단계를 보내고 B가 끝낸다. 보낸 원문을 돌려준다 */
async function playAndEnd(room: WsRoom): Promise<string[]> {
  const texts: string[] = [];
  for (const step of BASELINE.slice(0, 2)) {
    const { res } = await wsSend(room, step.seat, step.text);
    expect(res.outcome.status).toBe('accepted');
    await Promise.all([room.c.A.waitVersion(res.version), room.c.B.waitVersion(res.version)]);
    texts.push(step.text);
  }
  const end = await room.c.B.cmd(envOf(room.roomId, cid('end'), 0, 'end', {}));
  expect(end.outcome.status).toBe('accepted');
  await room.c.A.waitView((v) => v.phase === 'ended');
  return texts;
}

/** 요청한 연결 밖(다른 연결 전부·로그)에 키·해시가 나가지 않았다 */
function expectKeyNotLeaked(b: Booted, key: string, owners: WsClient[]): void {
  const needles = [key, requestHash(key), hashKey(key)];
  const logText = b.logs.join('\n');
  for (const n of needles) expect(logText).not.toContain(n);
  for (const c of b.clients) {
    const text = JSON.stringify(c.msgs);
    // 키를 쓴 연결도 해시는 받지 않는다. 원문 키는 그 요청의 joined.result.reconnectKey로만 받는다
    expect(text).not.toContain(requestHash(key));
    expect(text).not.toContain(hashKey(key));
    if (!owners.includes(c)) expect(text).not.toContain(key);
    else {
      for (const m of c.msgs) {
        if (m.t === 'joined' && m.result.reconnectKey === key) continue;
        expect(JSON.stringify(m)).not.toContain(key);
      }
    }
  }
}

async function shutdown(b: Booted): Promise<void> {
  await Promise.all(b.clients.map((c) => c.close().catch(() => undefined)));
  await b.srv.close();
}

describe('7단계 좌석 복구 — 서버 수준 시나리오(실제 엔진, 운영 제한값)', () => {
  it('서버 처리 전 연결 끊김: 프레임이 다 오기 전에 끊기면 아무것도 생기지 않고, 같은 키 재전송이 처음 실행이다', async () => {
    const b = await boot();
    try {
      const kA = newKey();
      await sendPartialThenDrop(b, createMsg(kA, { cardId: 'last-train' }));
      expect(counts(b.srv)).toEqual({ rooms: 0, seats: 0 });
      expect(count(b.srv, 'core_requests')).toBe(0);
      const a = await connect(b);
      // 화면이 다시 붙어 확인하면 기록 없음 → 같은 키·같은 내용으로 다시 보내면 처음 실행
      expect(await a.request(recoverMsg(kA))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      const ja = await a.joinLike(createMsg(kA, { cardId: 'last-train' }));
      expect(ja.recovered).toBeUndefined();
      expect(ja.reconnectKey).toBe(kA);
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 1 });
      // join도 같다
      const kB = newKey();
      await sendPartialThenDrop(b, joinMsg((ja.view as WMView).code, kB));
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 1 });
      const bb = await connect(b);
      const jb = await bb.joinLike(joinMsg((ja.view as WMView).code, kB));
      expect(jb).toMatchObject({ seatId: 'B', reconnectKey: kB });
      expect(jb.recovered).toBeUndefined();
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 2 });
      expectKeyNotLeaked(b, kA, [a]);
      expectKeyNotLeaked(b, kB, [bb]);
    } finally {
      await shutdown(b);
    }
  });

  it('커밋 뒤 응답만 유실 — create: 같은 키 재전송·recover → 같은 방 A 좌석(recovered), 방·좌석 수 그대로, 상대는 B로 입장', async () => {
    const b = await boot();
    try {
      const kA = newKey();
      await sendAndLose(b.srv.port, createMsg(kA, { cardId: 'apology-night' }));
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 1 });
      const a = await connect(b);
      const r1 = await a.joinLike(createMsg(kA, { cardId: 'apology-night' }));
      expect(r1).toMatchObject({ seatId: 'A', reconnectKey: kA, recovered: true });
      expect((r1.view as WMView).cardId).toBe('apology-night');
      const a2 = await connect(b);
      expect(await a2.joinLike(recoverMsg(kA))).toMatchObject({ roomId: r1.roomId, seatId: 'A', recovered: true });
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 1 });
      const bb = await connect(b);
      const kB = newKey();
      const jb = await bb.joinLike(joinMsg((r1.view as WMView).code, kB));
      expect(jb).toMatchObject({ roomId: r1.roomId, seatId: 'B' });
      await a.waitView((v) => v.seats.B.joined && v.seats.B.connected);
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 2 });
      expectKeyNotLeaked(b, kA, [a, a2]);
      expectKeyNotLeaked(b, kB, [bb]);
    } finally {
      await shutdown(b);
    }
  });

  it('커밋 뒤 응답만 유실 — 새 판 create(8.2-1): A는 같은 키로 새 판 A 좌석을 되찾고, 상대 B는 코드 입장으로 B 좌석(ROOM_FULL 없음), 원문 재전송 없음', async () => {
    const b = await boot();
    try {
      const room = await activeRoom(b);
      const texts = await playAndEnd(room);
      // 종료 뒤에 받은 메시지만 본다(진행 중에는 원문이 정상으로 오갔다)
      const mark = new Map(b.clients.map((c) => [c, c.msgs.length] as const));
      const rooms0 = count(b.srv, 'core_rooms');
      // A의 새 탭이 끝난 방에 resume 한 뒤 새 판을 연다. 서버는 커밋했지만 응답을 잃는다
      const kR = newKey();
      await sendAndLose(b.srv.port, createMsg(kR, { rematchOf: room.roomId }), {
        t: 'resume',
        gameId: GAME_ID,
        roomId: room.roomId,
        reconnectKey: room.kA,
      });
      expect(count(b.srv, 'core_rooms')).toBe(rooms0 + 1);
      const bEnded = await room.c.B.waitView((v) => v.ended?.rematchCode != null);
      const rematchCode = (bEnded.view as WMView).ended!.rematchCode!;
      // A: 새 연결(끝난 방에 앉지 않은 상태)에서 같은 키로 다시 보내도 A 좌석(새 판 요청자 확인은 처음 실행 때만)
      const a2 = await connect(b);
      const ra = await a2.joinLike(createMsg(kR, { rematchOf: room.roomId }));
      expect(ra).toMatchObject({ seatId: 'A', reconnectKey: kR, recovered: true });
      expect((ra.view as WMView).code).toBe(rematchCode);
      expect((ra.view as WMView).phase).toBe('lobby');
      // 실제 상대 B: 코드 입장 → B 좌석
      const kB2 = newKey();
      const jb = await room.c.B.joinLike(joinMsg(rematchCode, kB2));
      expect(jb).toMatchObject({ roomId: ra.roomId, seatId: 'B' });
      await a2.waitView((v) => v.seats.B.joined);
      expect(count(b.srv, 'core_rooms')).toBe(rooms0 + 1);
      expect(count(b.srv, 'core_seats', 'WHERE room_id = ?', ra.roomId)).toBe(2);
      // 종료 뒤의 복구 응답·발행 어디에도 끝난 방의 원문이 없다
      for (const c of b.clients) {
        const after = JSON.stringify(c.msgs.slice(mark.get(c) ?? 0));
        for (const t of texts) expect(after).not.toContain(t);
      }
      for (const t of texts) expect(JSON.stringify(ra)).not.toContain(t);
      expectKeyNotLeaked(b, kR, [a2]);
      expectKeyNotLeaked(b, kB2, [room.c.B]);
    } finally {
      await shutdown(b);
    }
  });

  it('커밋 뒤 응답만 유실 — join(8.2-2와 겹침): 같은 키로 B 좌석을 되찾고(버려진 좌석 없음), 제3자는 ROOM_FULL, 원장·잔액은 다시 지급되지 않는다', async () => {
    const b = await boot();
    try {
      const a = await connect(b);
      const kA = newKey();
      const ja = await a.joinLike(createMsg(kA));
      const code = (ja.view as WMView).code;
      const kB = newKey();
      const balances0 = count(b.srv, 'wm_balances');
      await sendAndLose(b.srv.port, joinMsg(code.toLowerCase(), kB));
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 2 });
      await a.waitView((v) => v.seats.B.joined);
      const bb = await connect(b);
      const rb = await bb.joinLike(joinMsg(code, kB));
      expect(rb).toMatchObject({ roomId: ja.roomId, seatId: 'B', reconnectKey: kB, recovered: true });
      await a.waitView((v) => v.seats.B.connected);
      const c3 = await connect(b);
      expect(await c3.request(joinMsg(code, newKey()))).toMatchObject({ t: 'error', code: 'ROOM_FULL' });
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 2 });
      expect(count(b.srv, 'wm_balances')).toBe(balances0);
      // 되찾은 좌석으로 정상 진행
      const ra = await a.cmd(envOf(ja.roomId, cid('ready'), a.version, 'ready', { ready: true }));
      await bb.waitVersion(ra.version);
      const rr = await bb.cmd(envOf(ja.roomId, cid('ready'), bb.version, 'ready', { ready: true }));
      expect(rr.outcome.status).toBe('accepted');
      expectKeyNotLeaked(b, kB, [bb]);
    } finally {
      await shutdown(b);
    }
  });

  it('같은 요청 반복: 한 연결에서 같은 create 10번을 몰아 보냄 + 두 연결이 같은 join을 동시에 → 방 하나·좌석 하나씩', async () => {
    const b = await boot();
    try {
      const a = await connect(b);
      const kA = newKey();
      const out = await Promise.all(Array.from({ length: 10 }, () => a.request(createMsg(kA, { cardId: 'free-talk' }))));
      const results = out.map((m) => (m.t === 'joined' ? m.result : null));
      expect(results.every((r) => r !== null)).toBe(true);
      const rs = results as JoinResult[];
      expect(new Set(rs.map((r) => r.roomId)).size).toBe(1);
      expect(rs.filter((r) => r.recovered !== true)).toHaveLength(1);
      expect(rs.every((r) => r.seatId === 'A' && r.reconnectKey === kA)).toBe(true);
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 1 });
      const code = (rs[0].view as WMView).code;
      const t1 = await connect(b);
      const t2 = await connect(b);
      const kB = newKey();
      const [m1, m2] = await Promise.all([t1.request(joinMsg(code, kB)), t2.request(joinMsg(code, kB))]);
      expect(m1.t).toBe('joined');
      expect(m2.t).toBe('joined');
      const j1 = (m1 as Extract<ServerMessage, { t: 'joined' }>).result;
      const j2 = (m2 as Extract<ServerMessage, { t: 'joined' }>).result;
      expect([j1.seatId, j2.seatId]).toEqual(['B', 'B']);
      expect([j1.recovered === true, j2.recovered === true].sort()).toEqual([false, true]);
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 2 });
      expectKeyNotLeaked(b, kA, [a]);
      expectKeyNotLeaked(b, kB, [t1, t2]);
    } finally {
      await shutdown(b);
    }
  });

  it('응답 전 끊고 다른 연결로 recover: 실행됐으면 같은 좌석(abandon이어도), 실행 안 됐으면 abandon 묘비 → 늦게 온 원래 요청은 REQUEST_EXPIRED', async () => {
    const b = await boot();
    try {
      // (1) 실행됨 → 새로 고친 탭이 recover로 확인만
      const k1 = newKey();
      await sendAndLose(b.srv.port, createMsg(k1));
      const tab = await connect(b);
      const r1 = await tab.joinLike(recoverMsg(k1));
      expect(r1).toMatchObject({ seatId: 'A', recovered: true });
      expect(await tab.joinLike(recoverMsg(k1, true))).toMatchObject({ roomId: r1.roomId, recovered: true });
      expect(count(b.srv, 'core_requests', "WHERE state = 'done'")).toBe(1);
      // (2) 실행 안 됨 → abandon → 늦게 도착한 원래 요청(create·join)은 실행되지 않는다
      const k2 = newKey();
      await sendPartialThenDrop(b, createMsg(k2));
      expect(await tab.request(recoverMsg(k2))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      expect(count(b.srv, 'core_requests', 'WHERE req_hash = ?', requestHash(k2))).toBe(0);
      expect(await tab.request(recoverMsg(k2, true))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      const before = counts(b.srv);
      const late = await connect(b);
      expect(await late.request(createMsg(k2))).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
      expect(counts(b.srv)).toEqual(before);
      const k3 = newKey();
      const code = (r1.view as WMView).code;
      await sendPartialThenDrop(b, joinMsg(code, k3));
      expect(await tab.request(recoverMsg(k3, true))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      expect(await late.request(joinMsg(code, k3))).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
      // 그 좌석은 실제 상대 몫으로 남아 있다
      const real = await connect(b);
      expect(await real.joinLike(joinMsg(code, newKey()))).toMatchObject({ roomId: r1.roomId, seatId: 'B' });
      expect(count(b.srv, 'core_seats', 'WHERE room_id = ?', r1.roomId)).toBe(2);
    } finally {
      await shutdown(b);
    }
  });

  it('응답 전 탭 닫기(시점 무작위) 9번: 처리 여부와 무관하게 recover{abandon} 뒤 늦은 재전송이 방을 둘 만들지 않는다', async () => {
    const b = await boot();
    try {
      // 확인 연결 하나가 한 번에 2개씩 보낸다(운영 연결 버킷 20 안)
      const checker = await connect(b);
      for (let i = 0; i < 9; i++) {
        const k = newKey();
        const ws = new WebSocket(`ws://127.0.0.1:${b.srv.port}/ws`);
        await new Promise<void>((res, rej) => {
          ws.once('open', () => res());
          ws.once('error', rej);
        });
        ws.send(JSON.stringify({ ...createMsg(k), reqId: 'x' }));
        if (i % 3 === 1) await new Promise((r) => setImmediate(r));
        ws.terminate();
        await waitConnections(b.srv, 1);
        const rooms0 = count(b.srv, 'core_rooms');
        const r = await checker.request(recoverMsg(k, true));
        const lateAns = await checker.request(createMsg(k));
        if (r.t === 'joined') {
          // 처리됐다: 늦은 재전송도 같은 방
          expect(lateAns).toMatchObject({ t: 'joined', result: { roomId: r.result.roomId, recovered: true } });
        } else {
          expect(r).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
          expect(lateAns).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
        }
        expect(count(b.srv, 'core_rooms')).toBe(rooms0);
        expect(count(b.srv, 'core_requests', "WHERE req_hash = ? AND state IN ('done', 'abandoned')", requestHash(k))).toBe(1);
      }
    } finally {
      await shutdown(b);
    }
  });

  it('같은 기기 두 탭이 같은 새 판 키로 동시에 → 새 방 하나·A 좌석 하나(하나는 recovered), 상대는 B', async () => {
    const b = await boot();
    try {
      const room = await activeRoom(b);
      await playAndEnd(room);
      const tab2 = await connect(b);
      await tab2.joinLike({ t: 'resume', gameId: GAME_ID, roomId: room.roomId, reconnectKey: room.kA });
      const rooms0 = count(b.srv, 'core_rooms');
      const kR = newKey();
      const [m1, m2] = await Promise.all([
        room.c.A.request(createMsg(kR, { rematchOf: room.roomId })),
        tab2.request(createMsg(kR, { rematchOf: room.roomId })),
      ]);
      expect(m1.t).toBe('joined');
      expect(m2.t).toBe('joined');
      const r1 = (m1 as Extract<ServerMessage, { t: 'joined' }>).result;
      const r2 = (m2 as Extract<ServerMessage, { t: 'joined' }>).result;
      expect(r1.roomId).toBe(r2.roomId);
      expect([r1.seatId, r2.seatId]).toEqual(['A', 'A']);
      expect([r1.recovered === true, r2.recovered === true].sort()).toEqual([false, true]);
      expect(count(b.srv, 'core_rooms')).toBe(rooms0 + 1);
      const code = (r1.view as WMView).code;
      expect(await room.c.B.joinLike(joinMsg(code, newKey()))).toMatchObject({ roomId: r1.roomId, seatId: 'B' });
      expect(count(b.srv, 'core_seats', 'WHERE room_id = ?', r1.roomId)).toBe(2);
    } finally {
      await shutdown(b);
    }
  });

  it('두 참가자가 동시에 새 판 → 새 방 하나, 진 쪽 REMATCH_EXISTS(기록 없음), 진 쪽 코드 입장은 B, 이긴 쪽 같은 키 복구는 A', async () => {
    const b = await boot();
    try {
      const room = await activeRoom(b);
      await playAndEnd(room);
      const rooms0 = count(b.srv, 'core_rooms');
      const kA = newKey();
      const kB = newKey();
      const [ma, mb] = await Promise.all([
        room.c.A.request(createMsg(kA, { rematchOf: room.roomId })),
        room.c.B.request(createMsg(kB, { rematchOf: room.roomId })),
      ]);
      const winnerSeat = ma.t === 'joined' ? 'A' : 'B';
      const [win, lose] = winnerSeat === 'A' ? [ma, mb] : [mb, ma];
      const [winKey, loseKey] = winnerSeat === 'A' ? [kA, kB] : [kB, kA];
      const [winC, loseC] = winnerSeat === 'A' ? [room.c.A, room.c.B] : [room.c.B, room.c.A];
      expect(win.t).toBe('joined');
      expect(lose).toMatchObject({ t: 'error', code: 'REMATCH_EXISTS' });
      const nr = (win as Extract<ServerMessage, { t: 'joined' }>).result;
      expect(count(b.srv, 'core_rooms')).toBe(rooms0 + 1);
      // 진 쪽 키는 기록이 없다(거절은 기록하지 않음) → 확인하면 REQUEST_NOT_FOUND
      expect(count(b.srv, 'core_requests', 'WHERE req_hash = ?', requestHash(loseKey))).toBe(0);
      expect(await loseC.request(recoverMsg(loseKey, true))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      const code = (nr.view as WMView).code;
      expect((lose as { message: string }).message).toContain(code);
      const jl = await loseC.joinLike(joinMsg(code, newKey()));
      expect(jl).toMatchObject({ roomId: nr.roomId, seatId: 'B' });
      const again = await winC.joinLike(createMsg(winKey, { rematchOf: room.roomId }));
      expect(again).toMatchObject({ roomId: nr.roomId, seatId: 'A', recovered: true });
      expect(count(b.srv, 'core_rooms')).toBe(rooms0 + 1);
      expect(count(b.srv, 'core_seats', 'WHERE room_id = ?', nr.roomId)).toBe(2);
    } finally {
      await shutdown(b);
    }
  });

  it('새 판 결과 확인(8.2-22 서버 대체 수단): 종료 화면 연결(옛 방 A에 묶임)의 recover가 결과를 확정 — 실행된 키는 새 판 A로 옮겨 묶고 B는 비워 둔다, 실행 안 된 키는 묘비로 늦은 원래 요청을 막는다', async () => {
    const b = await boot();
    try {
      // (1) 실행됨: A의 새 판은 서버가 커밋했지만 응답을 잃었다
      const r1 = await activeRoom(b);
      await playAndEnd(r1);
      const rooms0 = count(b.srv, 'core_rooms');
      const kR = newKey();
      await sendAndLose(b.srv.port, createMsg(kR, { rematchOf: r1.roomId }), {
        t: 'resume',
        gameId: GAME_ID,
        roomId: r1.roomId,
        reconnectKey: r1.kA,
      });
      expect(count(b.srv, 'core_rooms')).toBe(rooms0 + 1);
      // 새로 고친 종료 화면: 옛 방 A에 다시 묶인 뒤(새 판 코드는 보이지만 누가 열었는지는 없다) 남은 기록을 recover로 확인(R6)
      const ended = await connect(b);
      const back = await ended.joinLike({ t: 'resume', gameId: GAME_ID, roomId: r1.roomId, reconnectKey: r1.kA });
      const rematchCode = (back.view as WMView).ended?.rematchCode ?? '';
      expect(rematchCode).toMatch(/^[A-Z0-9]{4,}$/);
      const got = await ended.joinLike(recoverMsg(kR, true));
      expect(got).toMatchObject({ seatId: 'A', reconnectKey: kR, recovered: true });
      expect(got.roomId).not.toBe(r1.roomId);
      expect((got.view as WMView).code).toBe(rematchCode);
      // 실행된 키에는 abandon이 묘비를 남기지 않는다. 확인은 실행하지 않으므로 새 판의 B 좌석은 비어 있다
      expect(count(b.srv, 'core_requests', "WHERE state = 'abandoned'")).toBe(0);
      expect(count(b.srv, 'core_seats', 'WHERE room_id = ?', got.roomId)).toBe(1);
      expect(count(b.srv, 'core_rooms')).toBe(rooms0 + 1);
      // 연결은 새 판 A로 옮겨 묶였다: 실제 상대(옛 방 B 연결)가 코드로 들어와 B에 앉고, 그 알림을 받는다
      const jb = await r1.c.B.joinLike(joinMsg(rematchCode, newKey()));
      expect(jb).toMatchObject({ roomId: got.roomId, seatId: 'B' });
      await ended.waitView((v) => v.roomId === got.roomId && v.seats.B.joined);
      expect(count(b.srv, 'core_seats', 'WHERE room_id = ?', got.roomId)).toBe(2);
      // 옛 방 A 좌석은 그대로다(옛 키로 resume, 새 판 코드가 보인다)
      const old = await connect(b);
      const oldBack = await old.joinLike({ t: 'resume', gameId: GAME_ID, roomId: r1.roomId, reconnectKey: r1.kA });
      expect((oldBack.view as WMView).ended?.rematchCode).toBe(rematchCode);

      // (2) 실행 안 됨: 새 판 프레임이 서버에 다 닿기 전에 끊겼다
      const r2 = await activeRoom(b);
      await playAndEnd(r2);
      const rooms1 = count(b.srv, 'core_rooms');
      const kX = newKey();
      await sendPartialThenDrop(b, createMsg(kX, { rematchOf: r2.roomId }));
      const ended2 = await connect(b);
      await ended2.joinLike({ t: 'resume', gameId: GAME_ID, roomId: r2.roomId, reconnectKey: r2.kA });
      expect(await ended2.request(recoverMsg(kX, true))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      expect(count(b.srv, 'core_requests', "WHERE req_hash = ? AND state = 'abandoned'", requestHash(kX))).toBe(1);
      // 실패한 확인은 묶음을 바꾸지 않는다. 늦게 도착한 원래 새 판 요청(옛 방 A에 묶인 연결)은 실행되지 않는다
      expect(await ended2.request(createMsg(kX, { rematchOf: r2.roomId }))).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
      expect(count(b.srv, 'core_rooms')).toBe(rooms1);
      expect(b.srv.db.prepare('SELECT rematch_code AS c FROM wm_rooms WHERE room_id = ?').get(r2.roomId)?.c ?? null).toBeNull();
      // 그 뒤 상대가 새 판을 열면(상대가 연 판) A는 그 코드로 일반 입장해 B에 앉는다
      const nb = await r2.c.B.joinLike(createMsg(newKey(), { rematchOf: r2.roomId }));
      expect(nb.seatId).toBe('A');
      const seen = await ended2.waitView((v) => v.roomId === r2.roomId && v.ended?.rematchCode != null);
      const code2 = (seen.view as WMView).ended?.rematchCode ?? '';
      expect(await ended2.joinLike(joinMsg(code2, newKey()))).toMatchObject({ roomId: nb.roomId, seatId: 'B' });
      expect(count(b.srv, 'core_rooms')).toBe(rooms1 + 1);
      expect(count(b.srv, 'core_seats', 'WHERE room_id = ?', nb.roomId)).toBe(2);
      expectKeyNotLeaked(b, kR, [ended]);
      expectKeyNotLeaked(b, kX, []);
    } finally {
      await shutdown(b);
    }
  });

  it('같은 키에 다른 요청 내용(다른 cardId·다른 code·create↔join·다른 사전) → REQUEST_KEY_REUSED, 아무것도 생기지 않는다', async () => {
    const b = await boot({ allowDictOverride: true });
    try {
      const a = await connect(b);
      const kA = newKey();
      const ja = await a.joinLike(createMsg(kA, { cardId: 'last-train', dictVersion: 'wm-dict-1' }));
      expect((ja.view as WMView).dictVersion).toBe('wm-dict-1');
      const other = await a.joinLike(createMsg(newKey()));
      const bb = await connect(b);
      const kB = newKey();
      await bb.joinLike(joinMsg((ja.view as WMView).code, kB));
      const before = { ...counts(b.srv), reqs: count(b.srv, 'core_requests'), balances: count(b.srv, 'wm_balances') };
      const c = await connect(b);
      for (const m of [
        createMsg(kA, { cardId: 'free-talk', dictVersion: 'wm-dict-1' }),
        createMsg(kA, { cardId: 'last-train' }), // 사전 버전이 빠짐: 다른 사전으로 조용히 바꾸지 않는다
        createMsg(kA),
        joinMsg((other.view as WMView).code, kA),
        joinMsg((other.view as WMView).code, kB),
        createMsg(kB),
      ]) {
        expect(await c.request(m)).toMatchObject({ t: 'error', code: 'REQUEST_KEY_REUSED' });
      }
      expect({ ...counts(b.srv), reqs: count(b.srv, 'core_requests'), balances: count(b.srv, 'wm_balances') }).toEqual(before);
      // 키 정렬만 다른 같은 옵션은 같은 요청 → 사전 고정 그대로 복구
      const same = await c.joinLike(createMsg(kA, { dictVersion: 'wm-dict-1', cardId: 'last-train' }));
      expect(same).toMatchObject({ roomId: ja.roomId, seatId: 'A', recovered: true });
      expect((same.view as WMView).dictVersion).toBe('wm-dict-1');
      // 소문자·하이픈 코드도 같은 join
      const code = (ja.view as WMView).code;
      expect(await c.joinLike(joinMsg(`${code.slice(0, 3).toLowerCase()}-${code.slice(3)}`, kB))).toMatchObject({ seatId: 'B', recovered: true });
    } finally {
      await shutdown(b);
    }
  });

  it('다른 참가자의 복구 시도: 초대 코드·roomId·reqId·commandId만 아는 B는 A의 좌석·키를 얻지 못한다', async () => {
    const b = await boot();
    try {
      const a = await connect(b);
      const kA = newKey();
      const ja = await a.joinLike(createMsg(kA));
      // A가 보낸 명령 하나(결과와 무관하게 commandId가 알려졌다고 본다)
      const sel = await a.cmd(envOf(ja.roomId, 'a-ready-1', a.version, 'ready', { ready: true }));
      expect(sel.outcome.commandId).toBe('a-ready-1');
      const code = (ja.view as WMView).code;
      const attacker = await connect(b);
      // B가 아는 것: 코드, roomId, A의 reqId('q1'), commandId('a-ready-1'). 이것들로 만든 '키'는 형식부터 틀리거나 기록이 없다
      const guesses = [
        code,
        ja.roomId,
        'q1',
        'a-ready-1',
        Buffer.from(`${ja.roomId}${code}`).toString('base64url').slice(0, 43).padEnd(43, 'A'),
        requestHash(kA), // DB가 새어 해시를 알아도
        hashKey(kA),
      ];
      for (const g of guesses) {
        // 추측마다 새 연결(운영 연결 버킷 20 안에서)
        const t = await connect(b);
        const m = await t.request(recoverMsg(g, true));
        expect(m.t).toBe('error');
        expect(['BAD_REQUEST', 'REQUEST_NOT_FOUND']).toContain((m as { code: string }).code);
        // 형식이 맞는 추측은 위 abandon으로 묘비가 됐다 → 실행되지 않는다. 형식이 틀리면 BAD_REQUEST
        const c2 = await t.request(createMsg(g));
        expect(['BAD_REQUEST', 'REQUEST_EXPIRED']).toContain((c2 as { code: string }).code);
        const j2 = await t.request(joinMsg(code, g));
        expect(['BAD_REQUEST', 'REQUEST_EXPIRED']).toContain((j2 as { code: string }).code);
        expect(t.msgs.some((x) => x.t === 'joined')).toBe(false);
      }
      // 형식이 맞는 새 키로 코드 입장하면 빈 B 좌석에 앉을 뿐 A 좌석은 얻지 못한다
      const jB = await attacker.joinLike(joinMsg(code, newKey()));
      expect(jB).toMatchObject({ roomId: ja.roomId, seatId: 'B' });
      expect(await attacker.request(joinMsg(code, newKey()))).toMatchObject({ t: 'error', code: 'ROOM_FULL' });
      expect(await attacker.request({ t: 'resume', gameId: GAME_ID, roomId: ja.roomId, reconnectKey: newKey() })).toMatchObject({
        t: 'error',
        code: 'BAD_KEY',
      });
      // 새 판도 그 방 좌석이 아니면 못 연다(앉지 않은 연결)
      const outsider = await connect(b);
      expect(await outsider.request(createMsg(newKey(), { rematchOf: ja.roomId }))).toMatchObject({ t: 'error', code: 'REMATCH_FORBIDDEN' });
      // A 좌석은 여전히 A 것(키 하나로만 돌아온다), 공격자는 A 좌석에 묶인 적이 없다
      for (const c of b.clients) {
        if (c === a) continue;
        expect(c.msgs.some((m) => m.t === 'joined' && m.result.roomId === ja.roomId && m.result.seatId === 'A')).toBe(false);
      }
      const back = await connect(b);
      expect(await back.joinLike({ t: 'resume', gameId: GAME_ID, roomId: ja.roomId, reconnectKey: kA })).toMatchObject({ seatId: 'A' });
      expect(await back.joinLike(recoverMsg(kA))).toMatchObject({ seatId: 'A', recovered: true });
      expectKeyNotLeaked(b, kA, [a, back]);
    } finally {
      await shutdown(b);
    }
  });

  it('서버 재시작(파일 DB): 응답을 잃은 create·join을 재시작 뒤 같은 키 재전송·recover로 되찾는다(같은 방·좌석)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wm-recovery-restart-'));
    const dbPath = join(dir, 'wm.sqlite');
    const clock = new FakeClock();
    let b = await boot({ dbPath, clock });
    try {
      const kA = newKey();
      const kB = newKey();
      await sendAndLose(b.srv.port, createMsg(kA, { cardId: 'last-train' }));
      const roomId = String(b.srv.db.prepare('SELECT room_id FROM core_rooms').get()?.room_id);
      const code = String(b.srv.db.prepare('SELECT code FROM core_rooms').get()?.code);
      await sendAndLose(b.srv.port, joinMsg(code, kB));
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 2 });
      await shutdown(b);
      b = await boot({ dbPath, clock });
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 2 });
      const a = await connect(b);
      expect(await a.joinLike(createMsg(kA, { cardId: 'last-train' }))).toMatchObject({ roomId, seatId: 'A', reconnectKey: kA, recovered: true });
      const bb = await connect(b);
      expect(await bb.joinLike(recoverMsg(kB))).toMatchObject({ roomId, seatId: 'B', reconnectKey: kB, recovered: true });
      expect(await bb.joinLike(joinMsg(code, kB))).toMatchObject({ roomId, seatId: 'B', recovered: true });
      expect(counts(b.srv)).toEqual({ rooms: 1, seats: 2 });
      // 재시작 뒤에도 키 하나로 resume
      const a2 = await connect(b);
      expect(await a2.joinLike({ t: 'resume', gameId: GAME_ID, roomId, reconnectKey: kA })).toMatchObject({ seatId: 'A' });
      // 파일 어디에도 요청 키 원문이 없다
      await shutdown(b);
      const bytes = Buffer.concat([readFileSync(dbPath), existsSync(`${dbPath}-wal`) ? readFileSync(`${dbPath}-wal`) : Buffer.alloc(0)]);
      for (const k of [kA, kB]) expect(bytes.includes(Buffer.from(k))).toBe(false);
    } finally {
      await shutdown(b).catch(() => undefined);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('복구 기간 만료: 로비 6시간·끝난 방 24시간 삭제 → 같은 키 REQUEST_EXPIRED(되살리지 않음), 묘비 24시간 뒤 REQUEST_NOT_FOUND, abandon 묘비도 만료', async () => {
    const b = await boot();
    try {
      const { srv, clock } = b;
      const c = await connect(b);
      // 로비 방(시작 전): 6시간 뒤 삭제
      const kL = newKey();
      const lobby = await c.joinLike(createMsg(kL));
      // 끝난 방: 24시간 뒤 삭제
      const room = await activeRoom(b);
      await playAndEnd(room);
      // abandon 묘비
      const kZ = newKey();
      expect(await c.request(recoverMsg(kZ, true))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      clock.advance(LOBBY_TTL_MS + 1);
      expect(srv.tickNow().purged.map((p) => p.roomId)).toContain(lobby.roomId);
      const purgedAt = clock.now();
      expect(await c.request(createMsg(kL))).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
      expect(await c.request(recoverMsg(kL, true))).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
      expect(count(srv, 'core_rooms', 'WHERE room_id = ?', lobby.roomId)).toBe(0);
      // 끝난 방은 아직 있음 → 복구됨(닫힌 방 뷰)
      const c2 = await connect(b);
      expect(await c2.joinLike(recoverMsg(room.kB))).toMatchObject({ roomId: room.roomId, seatId: 'B', recovered: true });
      clock.advance(RETENTION_MS);
      expect(srv.tickNow().purged.map((p) => p.roomId)).toContain(room.roomId);
      const roomsAfter = count(srv, 'core_rooms');
      expect(await c2.request(createMsg(room.kA))).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
      expect(await c2.request(joinMsg(room.code, room.kB))).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
      expect(count(srv, 'core_rooms')).toBe(roomsAfter);
      // abandon 묘비(처음 시각 + 24시간)는 이미 지났다 → 지워짐 → 기록 없음
      expect(count(srv, 'core_requests', 'WHERE req_hash = ?', requestHash(kZ))).toBe(0);
      expect(await c2.request(recoverMsg(kZ))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      // 로비 묘비: 삭제 시각 + 24시간에 tick이 지운다
      clock.t = purgedAt + REQUEST_TOMBSTONE_MS;
      srv.tickNow();
      expect(count(srv, 'core_requests', 'WHERE req_hash = ?', requestHash(kL))).toBe(0);
      expect(await c2.request(recoverMsg(kL))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
    } finally {
      await shutdown(b);
    }
  });

  it('종료된 방: 종료 뒤 같은 키 재전송·recover → 닫힌 방 뷰(원문 0, 새 방 없음), 20분 타이머 그대로, purge 뒤 DB 파일·WAL에 요청 키·원문 없음', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wm-recovery-ended-'));
    const dbPath = join(dir, 'wm.sqlite');
    const b = await boot({ dbPath });
    try {
      const { srv, clock } = b;
      const room = await activeRoom(b);
      // 진행 중 복구: 시작 시각·마감(서버 기준 20분)이 바뀌지 않는다
      const live = await connect(b);
      const rl = await live.joinLike(recoverMsg(room.kA));
      const v0 = rl.view as WMView;
      expect(v0.phase).toBe('active');
      expect(v0.endsAt! - v0.startedAt!).toBe(SESSION_MS);
      expect(rl.version).toBe(room.startVersion);
      await live.close();
      const texts = await playAndEnd(room);
      const roomsBefore = count(srv, 'core_rooms');
      const late = await connect(b);
      const ra = await late.joinLike(createMsg(room.kA));
      const rb = await late.joinLike(recoverMsg(room.kB));
      for (const r of [ra, rb]) {
        expect(r).toMatchObject({ roomId: room.roomId, recovered: true });
        const v = r.view as WMView;
        expect(v.phase).toBe('ended');
        expect(v.messages).toEqual([]);
        expect(v.startedAt).toBe(v0.startedAt);
        for (const t of texts) expect(JSON.stringify(r)).not.toContain(t);
      }
      expect(count(srv, 'core_rooms')).toBe(roomsBefore);
      // 끝난 방에 같은 키 join도 닫힌 방 뷰(새 입장으로 다시 열지 않음)
      expect(await late.joinLike(joinMsg(room.code, room.kB))).toMatchObject({ roomId: room.roomId, seatId: 'B', recovered: true });
      clock.advance(RETENTION_MS + 1);
      srv.tickNow();
      expect(count(srv, 'core_rooms', 'WHERE room_id = ?', room.roomId)).toBe(0);
      expect(count(srv, 'core_requests', "WHERE state = 'purged'")).toBe(2);
      expect(count(srv, 'core_requests', "WHERE state = 'purged' AND (fp IS NOT NULL OR room_id IS NOT NULL OR seat_id IS NOT NULL)")).toBe(0);
      const bytes = (): Buffer =>
        Buffer.concat([readFileSync(dbPath), existsSync(`${dbPath}-wal`) ? readFileSync(`${dbPath}-wal`) : Buffer.alloc(0)]);
      let all = bytes();
      for (const k of [room.kA, room.kB]) expect(all.includes(Buffer.from(k))).toBe(false);
      for (const t of texts) expect(all.includes(Buffer.from(t, 'utf8'))).toBe(false);
      expect(all.includes(Buffer.from(room.roomId))).toBe(false);
      // 묘비 만료 뒤에는 해시도 파일에 없다
      clock.advance(REQUEST_TOMBSTONE_MS);
      srv.tickNow();
      expect(count(srv, 'core_requests')).toBe(0);
      all = bytes();
      for (const k of [room.kA, room.kB]) {
        expect(all.includes(Buffer.from(requestHash(k)))).toBe(false);
        expect(all.includes(Buffer.from(hashKey(k)))).toBe(false);
      }
      expectKeyNotLeaked(b, room.kA, [room.c.A, late, live]);
      expectKeyNotLeaked(b, room.kB, [room.c.B, late]);
    } finally {
      await shutdown(b);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
