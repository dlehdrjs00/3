/**
 * 부하(전송 계층 없이 RoomManager 직접): 방 50개 × 좌석 4개 × 명령 10개를 섞어서 동시에 보낸다.
 * 같은 방의 좌석들이 같은 버전으로 동시에 보내므로 stale이 생기고, 클라이언트는 새 commandId로 재시도한다.
 * 모든 명령은 한 번씩 재전송(중복)도 한다. 검사: 오류 0, 논리 명령마다 정확히 1회 커밋.
 */
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { CommandEnvelope, ServerMessage } from '../src/contract';
import { RoomManager, type Session } from '../src/manager';
import { RoomStore } from '../src/store';
import { createDummyAdapter, type DummyState } from './helpers/dummy-adapter';
import { makeTempDir, quietLogger } from './helpers/harness';

const ROOMS = 50;
const SEATS = 4;
const COMMANDS = 10;

interface Client {
  roomIdx: number;
  seatIdx: number;
  session: Session;
  version: number;
  nextOp: number;
  attempt: number;
  errors: ServerMessage[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('부하: RoomManager 직접', () => {
  const tmp = makeTempDir();
  afterAll(() => tmp.cleanup());

  it(`방 ${ROOMS}개 × 좌석 ${SEATS}개 × 명령 ${COMMANDS}개 동시 전송 → 오류 0, 각 명령 정확히 1회 커밋`, () => {
    const store = new RoomStore(join(tmp.dir, 'load.sqlite'));
    const logger = quietLogger();
    const mgr = new RoomManager({ store, adapters: [createDummyAdapter({ maxSeats: SEATS })], logger });
    const clients: Client[] = [];
    const roomIds: string[] = [];

    const t0 = performance.now();
    for (let r = 0; r < ROOMS; r++) {
      let code = '';
      for (let s = 0; s < SEATS; s++) {
        const client = { roomIdx: r, seatIdx: s, version: 0, nextOp: 0, attempt: 0, errors: [] } as unknown as Client;
        const sink = {
          send(msg: ServerMessage) {
            if (msg.t === 'state') client.version = Math.max(client.version, msg.version);
            if (msg.t === 'error') client.errors.push(msg);
          },
        };
        const res = s === 0 ? mgr.create('dummy', `방${r}`, sink) : mgr.join('dummy', code, `손님${s}`, sink);
        if (!res.ok) throw new Error(res.code);
        client.session = res.session;
        client.version = res.result.version;
        if (s === 0) {
          code = res.result.roomCode;
          roomIds.push(res.result.roomId);
        }
        clients.push(client);
      }
    }
    const tJoin = performance.now();

    const rand = mulberry32(20261130);
    let sends = 0;
    let accepted = 0;
    let stale = 0;
    let duplicates = 0;
    const bad: unknown[] = [];
    let pending = clients.filter((c) => c.nextOp < COMMANDS);
    while (pending.length > 0) {
      // 이번 "동시" 묶음: 모든 대기 좌석이 자기가 아는 버전으로 보낸다(순서는 무작위)
      const batch = pending
        .map((c) => ({ c, env: makeEnv(c) }))
        .sort(() => rand() - 0.5);
      for (const { c, env } of batch) {
        sends++;
        const rc = mgr.command(c.session, env)!;
        if (rc.status === 'accepted') {
          accepted++;
          c.nextOp++;
          c.attempt = 0;
          c.version = Math.max(c.version, rc.version);
        } else if (rc.status === 'stale') {
          stale++;
          c.attempt++;
          c.version = Math.max(c.version, rc.currentVersion ?? rc.version);
        } else {
          bad.push(rc);
        }
        // 재전송(중복): 같은 영수증이어야 하고 아무 것도 커밋하지 않는다
        const dup = mgr.command(c.session, env)!;
        duplicates++;
        if (!dup.duplicate || dup.status !== rc.status || dup.version !== rc.version) bad.push({ rc, dup });
      }
      pending = clients.filter((c) => c.nextOp < COMMANDS);
    }
    const tEnd = performance.now();

    const total = ROOMS * SEATS * COMMANDS;
    console.log(
      `[부하/manager] 입장 ${ROOMS * SEATS}석 ${(tJoin - t0).toFixed(0)}ms, 명령 전송 ${sends}회(+중복 ${duplicates}) ` +
        `accepted ${accepted}, stale→재시도 ${stale}, ${(tEnd - tJoin).toFixed(0)}ms ` +
        `(${((sends + duplicates) / ((tEnd - tJoin) / 1000)).toFixed(0)} 명령/초)`,
    );

    expect(bad).toEqual([]);
    expect(logger.errors).toEqual([]);
    expect(clients.flatMap((c) => c.errors)).toEqual([]);
    expect(accepted).toBe(total);
    for (let r = 0; r < ROOMS; r++) {
      const snap = mgr.snapshot('dummy', roomIds[r]!)!;
      const state = snap.state as DummyState;
      expect(state.counter).toBe(SEATS * COMMANDS);
      const ops = state.ops.map((o) => o.op);
      expect(new Set(ops).size).toBe(ops.length);
      expect(ops.length).toBe(SEATS * COMMANDS);
      // DB: accepted 영수증이 정확히 논리 명령 수만큼
      const acceptedRows = store
        .listReceipts('dummy', roomIds[r]!)
        .filter((row) => (JSON.parse(row.receiptJson) as { status: string }).status === 'accepted');
      expect(acceptedRows).toHaveLength(SEATS * COMMANDS);
      // 발신 좌석이 세션대로 기록되었는지
      for (let s = 0; s < SEATS; s++) {
        const seatId = clients[r * SEATS + s]!.session.seatId;
        expect(state.ops.filter((o) => o.by === seatId)).toHaveLength(COMMANDS);
      }
    }
    mgr.shutdown();
    store.close();

    function makeEnv(c: Client): CommandEnvelope {
      return {
        gameId: 'dummy',
        roomId: c.session.roomId,
        commandId: `r${c.roomIdx}s${c.seatIdx}o${c.nextOp}a${c.attempt}`,
        expectedVersion: c.version,
        type: 'inc',
        payload: { op: `r${c.roomIdx}-s${c.seatIdx}-op${c.nextOp}` },
      };
    }
  });
});
