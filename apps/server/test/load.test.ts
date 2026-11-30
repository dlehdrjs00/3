/**
 * 부하(실제 WebSocket): 방 50개 × 좌석 4개(연결 200개)가 각각 명령 10개를 동시에 보낸다.
 *
 * - 같은 방 좌석들이 같은 버전으로 겹쳐 보내므로 stale이 생기고, 클라이언트는 새 commandId로 재시도한다.
 * - 모든 명령 봉투를 두 번씩 보낸다(재전송) → 두 번째는 duplicate 영수증이어야 한다.
 * - 검사: error 메시지 0, rejected 0, 논리 명령마다 정확히 1회 커밋(상태·DB accepted 영수증).
 * - 좌석당 속도 제한은 별도 테스트(app.test.ts)에서 기본값으로 검증하므로, 여기서는 처리량을 재기 위해 넉넉히 푼다.
 */
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CommandEnvelope, JoinResult, ServerMessage } from '@de/room-core/contract';
import { createServerApp, type ServerApp } from '../src/app';
import { createDummyAdapter, secretFor, type DummyState } from '../../../packages/room-core/test/helpers/dummy-adapter';
import { makeTempDir, quietLogger } from '../../../packages/room-core/test/helpers/harness';
import { TestClient } from './helpers/ws-client';

const ROOMS = 50;
const SEATS = 4;
const COMMANDS = 10;

interface Seat {
  client: TestClient;
  result: JoinResult;
  roomIdx: number;
  seatIdx: number;
  version: number;
  op: number;
  attempt: number;
  inflight: string | null;
  done: Promise<void>;
  bad: unknown[];
  sent: number;
}

describe('부하: 실제 WebSocket', () => {
  const tmp = makeTempDir('server-load-');
  let app: ServerApp;
  let url: string;
  const logger = quietLogger();

  beforeAll(async () => {
    app = createServerApp({
      port: 0,
      host: '127.0.0.1',
      dbPath: join(tmp.dir, 'load.sqlite'),
      adapters: [createDummyAdapter({ maxSeats: SEATS })],
      clientDist: join(tmp.dir, 'none'),
      logger,
      ws: { rateLimit: { perSecond: 100_000, burst: 100_000 }, connectionRateLimit: { perSecond: 100_000, burst: 100_000 } },
    });
    url = `ws://127.0.0.1:${(await app.listen()).port}/ws`;
  });
  afterAll(async () => {
    await app.close();
    tmp.cleanup();
  });

  it(`방 ${ROOMS}개 × 좌석 ${SEATS}개 × 명령 ${COMMANDS}개 동시 전송 → 오류 0, 각 명령 정확히 1회 커밋`, async () => {
    const t0 = performance.now();
    // 방 만들기(방장 50명 동시)
    const hosts = await Promise.all(
      Array.from({ length: ROOMS }, async (_, r) => {
        const client = await TestClient.connect(url);
        client.send({ t: 'create', reqId: `c${r}`, gameId: 'dummy', nickname: `방${r}` });
        const joined = await client.waitType('joined');
        return { client, result: joined.result, roomIdx: r, seatIdx: 0 };
      }),
    );
    // 손님 150명 동시 입장
    const guests = await Promise.all(
      hosts.flatMap((h) =>
        Array.from({ length: SEATS - 1 }, async (_, i) => {
          const client = await TestClient.connect(url);
          client.send({ t: 'join', reqId: `j${h.roomIdx}-${i}`, gameId: 'dummy', roomCode: h.result.roomCode, nickname: `손님${i + 1}` });
          const m = await client.waitFor((x) => x.t === 'joined' || x.t === 'join-error');
          if (m.t !== 'joined') throw new Error(JSON.stringify(m));
          return { client, result: m.result, roomIdx: h.roomIdx, seatIdx: i + 1 };
        }),
      ),
    );
    const tJoin = performance.now();

    const seats: Seat[] = [...hosts, ...guests].map((s) => ({
      ...s,
      version: s.result.version,
      op: 0,
      attempt: 0,
      inflight: null,
      done: Promise.resolve(),
      bad: [],
      sent: 0,
    }));
    let accepted = 0;
    let stale = 0;
    let duplicates = 0;

    const envFor = (s: Seat): CommandEnvelope => ({
      gameId: 'dummy',
      roomId: s.result.roomId,
      commandId: `r${s.roomIdx}s${s.seatIdx}o${s.op}a${s.attempt}`,
      expectedVersion: s.version,
      type: 'inc',
      payload: { op: `r${s.roomIdx}-s${s.seatIdx}-op${s.op}` },
    });

    for (const s of seats) {
      s.done = new Promise<void>((resolve) => {
        const sendNext = () => {
          if (s.op >= COMMANDS) return resolve();
          const env = envFor(s);
          s.inflight = env.commandId;
          // 같은 봉투를 두 번(재전송)
          s.client.send({ t: 'command', envelope: env });
          s.client.send({ t: 'command', envelope: env });
          s.sent += 2;
        };
        const firstReceipt = new Map<string, ServerMessage>();
        s.client.ws.on('message', (data) => {
          const msg = JSON.parse(data.toString()) as ServerMessage;
          if (msg.t === 'state') s.version = Math.max(s.version, msg.version);
          else if (msg.t === 'error' || msg.t === 'replaced') s.bad.push(msg);
          else if (msg.t === 'receipt') {
            const rc = msg.receipt;
            const prev = firstReceipt.get(rc.commandId);
            if (prev) {
              duplicates++;
              const p = (prev as Extract<ServerMessage, { t: 'receipt' }>).receipt;
              if (!rc.duplicate || rc.status !== p.status || rc.version !== p.version) s.bad.push({ prev: p, rc });
              return;
            }
            firstReceipt.set(rc.commandId, msg);
            if (rc.duplicate) s.bad.push({ unexpectedDuplicate: rc });
            if (rc.commandId !== s.inflight) return void s.bad.push({ unexpected: rc });
            if (rc.status === 'accepted') {
              accepted++;
              s.version = Math.max(s.version, rc.version);
              s.op++;
              s.attempt = 0;
            } else if (rc.status === 'stale') {
              stale++;
              s.version = Math.max(s.version, rc.currentVersion ?? rc.version);
              s.attempt++;
            } else {
              s.bad.push(rc);
              s.op = COMMANDS; // 더 진행하지 않음
            }
            sendNext();
          }
        });
        sendNext();
      });
    }
    await Promise.all(seats.map((s) => s.done));
    // 마지막 중복 영수증까지 도착하도록 잠깐 기다린다
    await new Promise((r) => setTimeout(r, 50));
    const tEnd = performance.now();

    const totalSent = seats.reduce((n, s) => n + s.sent, 0);
    console.log(
      `[부하/ws] 연결 ${seats.length}개 입장 ${(tJoin - t0).toFixed(0)}ms, 명령 프레임 ${totalSent}개(재전송 포함) ` +
        `accepted ${accepted}, stale→재시도 ${stale}, duplicate ${duplicates}, ${(tEnd - tJoin).toFixed(0)}ms ` +
        `(${(totalSent / ((tEnd - tJoin) / 1000)).toFixed(0)} 프레임/초)`,
    );

    expect(seats.flatMap((s) => s.bad)).toEqual([]);
    expect(logger.errors).toEqual([]);
    expect(accepted).toBe(ROOMS * SEATS * COMMANDS);
    expect(duplicates).toBe(totalSent / 2);

    for (const h of hosts) {
      const snap = app.manager.snapshot('dummy', h.result.roomId)!;
      const state = snap.state as DummyState;
      expect(state.counter).toBe(SEATS * COMMANDS);
      const ops = state.ops.map((o) => o.op);
      expect(new Set(ops).size).toBe(SEATS * COMMANDS);
      const acceptedRows = app.store
        .listReceipts('dummy', h.result.roomId)
        .filter((row) => (JSON.parse(row.receiptJson) as { status: string }).status === 'accepted');
      expect(acceptedRows).toHaveLength(SEATS * COMMANDS);
    }
    // 좌석별 뷰만 전송(표본 검사: 각 연결이 받은 모든 메시지에 같은 방 다른 좌석의 비밀이 없다)
    for (const s of seats) {
      const text = s.client.text();
      for (const o of seats) if (o.result.roomId === s.result.roomId && o !== s) expect(text).not.toContain(secretFor(o.result.seatId));
    }
    await Promise.all(seats.map((s) => s.client.close()));
  });
});
