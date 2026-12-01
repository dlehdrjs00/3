/**
 * 7단계 좌석 복구 계약 v2 — 전송 계층(apps/server/src/ws.ts) 회귀 시험. 가짜 분석기로 서버 전체를 띄운다.
 *
 * - recover 메시지(알려진 종류·형식 검사·성공하면 그 좌석에 묶임), create·join의 requestKey 형식(S14 규칙)
 * - R8 계수: 복구(재실행 없음)는 IP 방 생성 수에 세지 않고 창이 차도 되찾는다, REQUEST_* 오류는 join 실패 수에 세지 않는다,
 *   recover{abandon} 묘비는 IP당 10분 20개(넘으면 RATE_LIMITED, 묘비 없음), 토큰 버킷 RATE_LIMITED 뒤 같은 키 재전송
 * - 요청 키·해시가 로그·다른 좌석 연결에 나가지 않는다
 * 제한값은 모두 운영 기본값(DEFAULT_LIMITS)이다. 시간 창만 가짜 제한 시계(now)로 움직인다.
 */
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import {
  ABANDON_WINDOW_MS,
  MAX_ABANDONS_PER_WINDOW,
  type JoinResult,
  type ServerMessage,
} from '../../../packages/room-core/src/contracts.ts';
import { hashKey, requestHash } from '../../../packages/room-core/src/keys.ts';
import { GAME_ID, type WMView } from '../../../packages/word-mass/src/contracts.ts';
import { FakeClock, fakeAnalyze } from '../../../packages/word-mass/src/adapter/fakeEngine.testutil.ts';
import { fakeGetDict } from '../../../packages/word-mass/src/adapter/testHarness.testutil.ts';
import { startAppServer, type RunningServer } from './app.ts';
import { DEFAULT_LIMITS, type TransportLimits } from './ws.ts';

const DEPS = { analyze: fakeAnalyze, getDict: fakeGetDict, currentDictVersion: 'fake-1' };

/** 요청 키(32바이트 base64url 43자). 시험마다 다른 접두 바이트로 서로 다른 키를 만든다 */
const K = (n: number, salt = 0): string => {
  const b = Buffer.alloc(32, n & 0xff);
  b.writeUInt32BE(salt >>> 0, 0);
  b.writeUInt16BE(n & 0xffff, 4);
  return b.toString('base64url');
};

type Joined = Extract<ServerMessage, { t: 'joined' }>;
type Err = Extract<ServerMessage, { t: 'error' }>;

class Client {
  readonly msgs: ServerMessage[] = [];
  readonly raw: string[] = [];
  private consumed = new Set<number>();
  private waiters: Array<() => void> = [];
  private reqSeq = 0;
  readonly closed: Promise<number>;
  constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      this.raw.push(String(data));
      this.msgs.push(JSON.parse(String(data)) as ServerMessage);
      for (const w of [...this.waiters]) w();
    });
    this.closed = new Promise((res) => ws.once('close', (code: number) => res(code)));
  }
  /** ip: 보내는 쪽 루프백 주소(127.0.0.x)로 다른 IP를 흉내 낸다 */
  static connect(port: number, ip?: string): Promise<Client> {
    return new Promise((res, rej) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, ip ? { localAddress: ip } : {});
      const c = new Client(ws);
      ws.once('open', () => res(c));
      ws.once('error', rej);
    });
  }
  waitFor<T extends ServerMessage>(pred: (m: ServerMessage) => boolean, timeoutMs = 3000): Promise<T> {
    return new Promise((res, rej) => {
      const check = () => {
        for (let i = 0; i < this.msgs.length; i++) {
          if (!this.consumed.has(i) && pred(this.msgs[i])) {
            this.consumed.add(i);
            this.waiters = this.waiters.filter((w) => w !== check);
            clearTimeout(timer);
            res(this.msgs[i] as T);
            return true;
          }
        }
        return false;
      };
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== check);
        rej(new Error(`대기 시간 초과: ${JSON.stringify(this.msgs.map((m) => m.t))}`));
      }, timeoutMs);
      if (!check()) this.waiters.push(check);
    });
  }
  request<T extends ServerMessage = ServerMessage>(msg: Record<string, unknown>): Promise<T> {
    const reqId = `q${++this.reqSeq}`;
    this.ws.send(JSON.stringify({ ...msg, reqId }));
    return this.waitFor<T>((m) => 'reqId' in m && m.reqId === reqId);
  }
  async joined(msg: Record<string, unknown>): Promise<JoinResult> {
    const m = await this.request(msg);
    if (m.t !== 'joined') throw new Error(`입장 실패: ${JSON.stringify(m)}`);
    return m.result;
  }
  close(): Promise<void> {
    if (this.ws.readyState === WebSocket.CLOSED) return Promise.resolve();
    this.ws.close();
    return this.closed.then(() => undefined);
  }
}

/** 제한 판정용 가짜 시계(토큰 버킷·창). 서버 시계(FakeClock)와 따로 */
function limitClock(): { now: () => number; advance(ms: number): void } {
  let t = 1_000_000;
  return {
    now: () => t,
    advance(ms: number) {
      t += ms;
    },
  };
}

async function server(limits: Partial<TransportLimits>): Promise<{ srv: RunningServer; clock: FakeClock; logs: string[] }> {
  const clock = new FakeClock();
  const logs: string[] = [];
  const srv = await startAppServer({
    port: 0,
    host: '127.0.0.1',
    dbPath: ':memory:',
    clock,
    tickMs: 0,
    staticDir: join(tmpdir(), 'wm-recovery-no-static'),
    log: (l) => logs.push(l),
    deps: DEPS,
    // 운영 기본값 그대로(시간만 가짜 제한 시계로 움직인다)
    limits: { ...DEFAULT_LIMITS, ...limits },
  });
  return { srv, clock, logs };
}

function rows(srv: RunningServer, table: string, where = '', ...args: Array<string | number>): number {
  return Number(srv.db.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get(...args)?.n);
}

const create = (requestKey?: string, options?: unknown) => ({
  t: 'create',
  gameId: GAME_ID,
  ...(options !== undefined ? { options } : {}),
  ...(requestKey !== undefined ? { requestKey } : {}),
});
const joinMsg = (code: string, requestKey?: string) => ({ t: 'join', gameId: GAME_ID, code, ...(requestKey !== undefined ? { requestKey } : {}) });
const recover = (requestKey: unknown, abandon?: unknown) => ({
  t: 'recover',
  gameId: GAME_ID,
  requestKey,
  ...(abandon !== undefined ? { abandon } : {}),
});

describe('7단계 좌석 복구 — 전송 계층 프로토콜', () => {
  it('recover는 알려진 종류: 형식 검사(BAD_REQUEST), 성공하면 그 좌석에 묶여 명령·접속 상태 발행을 받는다, 실패는 묶음을 바꾸지 않는다', async () => {
    const { srv } = await server({});
    try {
      const kA = K(1);
      const a = await Client.connect(srv.port);
      const ja = await a.joined(create(kA));
      expect(ja.reconnectKey).toBe(kA);
      expect(ja.recovered).toBeUndefined();
      const b = await Client.connect(srv.port);
      const jb = await b.joined(joinMsg((ja.view as WMView).code));
      expect(jb.seatId).toBe('B');
      await a.close();
      await b.waitFor((m) => m.t === 'view' && !(m.view as WMView).seats.A.connected);

      const a2 = await Client.connect(srv.port);
      // 형식 검사: 아무것도 만들지 않고 BAD_REQUEST
      const before = rows(srv, 'core_rooms') + rows(srv, 'core_seats') + rows(srv, 'core_requests');
      for (const bad of [
        { t: 'recover', gameId: GAME_ID },
        recover(123),
        recover(null),
        recover(kA.slice(1)),
        recover(`${kA}A`),
        recover(kA, 'yes'),
        recover(kA, 1),
        { t: 'recover', gameId: 7, requestKey: kA },
        create(123 as unknown as string),
        { ...create(), requestKey: null },
        { ...create(), requestKey: { k: kA } },
        create(kA.slice(2)),
        { ...joinMsg('ABCDEF'), requestKey: ['x'] },
        joinMsg('ABCDEF', 'short'),
      ]) {
        expect(await a2.request(bad)).toMatchObject({ t: 'error', code: 'BAD_REQUEST' });
      }
      expect(rows(srv, 'core_rooms') + rows(srv, 'core_seats') + rows(srv, 'core_requests')).toBe(before);

      // 되찾기 → A 좌석에 묶임, 상대에게 접속 알림
      const r = await a2.joined(recover(kA));
      expect(r).toMatchObject({ roomId: ja.roomId, seatId: 'A', reconnectKey: kA, recovered: true });
      await b.waitFor((m) => m.t === 'view' && (m.view as WMView).seats.A.connected);
      const ready = await a2.request({ t: 'cmd', env: { gameId: GAME_ID, roomId: ja.roomId, commandId: 'a-ready', expectedVersion: r.version, type: 'ready', payload: { ready: true } } });
      expect(ready).toMatchObject({ t: 'cmdResult', response: { outcome: { status: 'accepted' } } });
      // 없는 키 확인 실패는 묶음을 바꾸지 않는다(그대로 A 좌석)
      expect(await a2.request(recover(K(2)))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      const unready = await a2.request({ t: 'cmd', env: { gameId: GAME_ID, roomId: ja.roomId, commandId: 'a-unready', expectedVersion: (ready as Extract<ServerMessage, { t: 'cmdResult' }>).response.version, type: 'ready', payload: { ready: false } } });
      expect(unready).toMatchObject({ t: 'cmdResult', response: { outcome: { status: 'accepted' } } });
      // 다른 좌석(B) 연결은 A의 요청 키·해시를 받은 적이 없다
      const bRaw = b.raw.join('\n');
      for (const s of [kA, requestHash(kA), hashKey(kA)]) expect(bRaw).not.toContain(s);
      await Promise.all([a2.close(), b.close()]);
    } finally {
      await srv.close();
    }
  });

  it('예전 create·join(requestKey 없음)은 그대로 동작하고 요청 기록을 남기지 않는다', async () => {
    const { srv } = await server({});
    try {
      const a = await Client.connect(srv.port);
      const b = await Client.connect(srv.port);
      const ja = await a.joined(create(undefined, { cardId: 'last-train' }));
      const jb = await b.joined(joinMsg((ja.view as WMView).code.toLowerCase()));
      expect([ja.seatId, jb.seatId]).toEqual(['A', 'B']);
      expect(ja.reconnectKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(ja.recovered).toBeUndefined();
      expect(rows(srv, 'core_requests')).toBe(0);
      await Promise.all([a.close(), b.close()]);
    } finally {
      await srv.close();
    }
  });
});

describe('7단계 좌석 복구 — R8 전송 계층 계수(운영 기본값)', () => {
  it('복구한 create는 IP 방 생성 수(10분 20개)에 세지 않고, 창이 찼어도 같은 키는 되찾는다(새 키는 RATE_LIMITED, 다른 내용은 REQUEST_KEY_REUSED)', async () => {
    const lc = limitClock();
    const { srv } = await server({ now: lc.now });
    try {
      const c = await Client.connect(srv.port);
      const first: JoinResult[] = [];
      for (let i = 1; i <= 19; i++) {
        first.push(await c.joined(create(K(i, 1), { cardId: 'last-train' })));
        lc.advance(250); // 토큰 버킷(초당 5)이 비지 않게
      }
      // 같은 키 재전송 10번: 모두 같은 방(복구), 세지 않음
      for (let i = 0; i < 10; i++) {
        const again = await c.joined(create(K(1, 1), { cardId: 'last-train' }));
        expect(again).toMatchObject({ roomId: first[0].roomId, seatId: 'A', recovered: true });
        lc.advance(250);
      }
      // 20번째 새 방은 아직 만들 수 있다(복구 10번을 세지 않았다)
      const twentieth = await c.joined(create(K(20, 1)));
      expect(twentieth.recovered).toBeUndefined();
      expect(rows(srv, 'core_rooms')).toBe(20);
      lc.advance(250);
      // 21번째 새 키: RATE_LIMITED, 아무것도 안 생김
      expect(await c.request(create(K(21, 1)))).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      expect(rows(srv, 'core_rooms')).toBe(20);
      expect(rows(srv, 'core_requests')).toBe(20);
      lc.advance(250);
      // 창이 찼어도 이미 만든 방은 같은 키로 되찾는다(새로 만들지 않음)
      expect(await c.joined(create(K(20, 1)))).toMatchObject({ roomId: twentieth.roomId, recovered: true });
      expect(await c.joined(create(K(5, 1), { cardId: 'last-train' }))).toMatchObject({ roomId: first[4].roomId, recovered: true });
      lc.advance(250);
      // 같은 키 + 다른 내용은 창이 찼어도 REQUEST_KEY_REUSED(조회만, 만들지 않음)
      expect(await c.request(create(K(5, 1), { cardId: 'free-talk' }))).toMatchObject({ t: 'error', code: 'REQUEST_KEY_REUSED' });
      // 기록 없는 키는 RATE_LIMITED 뒤에도 기록이 없다 → 창이 지나면 같은 키로 처음 실행
      expect(await c.request(create(K(21, 1)))).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      expect(rows(srv, 'core_rooms')).toBe(20);
      lc.advance(DEFAULT_LIMITS.createWindowMs);
      const late = await c.joined(create(K(21, 1)));
      expect(late.recovered).toBeUndefined();
      expect(rows(srv, 'core_rooms')).toBe(21);
      await c.close();
    } finally {
      await srv.close();
    }
  });

  it('REQUEST_* 오류는 join 실패 수(IP 1분 10회·연결 20회)에 세지 않고, 창이 찼어도 같은 키로 앉은 좌석은 코드 조회 없이 되찾는다', async () => {
    const lc = limitClock();
    const { srv } = await server({ now: lc.now });
    try {
      const host = await Client.connect(srv.port);
      const room = await host.joined(create(K(1, 2)));
      const code = (room.view as WMView).code;
      const other = await host.joined(create(K(2, 2)));
      const otherCode = (other.view as WMView).code;
      const j = await Client.connect(srv.port);
      const kj = K(3, 2);
      expect(await j.joined(joinMsg(code, kj))).toMatchObject({ roomId: room.roomId, seatId: 'B' });
      // 묘비 하나(abandon)
      const gone = K(4, 2);
      expect(await j.request(recover(gone, true))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      // 한 연결에서 REQUEST_KEY_REUSED·REQUEST_EXPIRED 25번(연결 상한 20을 넘는 수): 연결이 닫히지 않고 IP 창도 비어 있다
      for (let i = 0; i < 25; i++) {
        const m = i % 2 === 0 ? joinMsg(otherCode, kj) : joinMsg(otherCode, gone);
        expect(await j.request(m)).toMatchObject({ t: 'error', code: i % 2 === 0 ? 'REQUEST_KEY_REUSED' : 'REQUEST_EXPIRED' });
        lc.advance(250);
      }
      expect(j.ws.readyState).toBe(WebSocket.OPEN);
      // 같은 키 재전송(복구)도 실패로 세지 않는다
      for (let i = 0; i < 5; i++) {
        expect(await j.joined(joinMsg(code, kj))).toMatchObject({ seatId: 'B', recovered: true });
        lc.advance(250);
      }
      const k2 = K(5, 2);
      expect(await j.joined(joinMsg(otherCode, k2))).toMatchObject({ roomId: other.roomId, seatId: 'B' });
      lc.advance(250);
      // 이제 실제 실패 10번(없는 코드)으로 IP 창을 채운다(다른 연결)
      const bad = await Client.connect(srv.port);
      for (let i = 0; i < 10; i++) {
        expect(await bad.request(joinMsg('ZZZZZZ', K(100 + i, 2)))).toMatchObject({ t: 'error', code: 'ROOM_NOT_FOUND' });
        lc.advance(250);
      }
      expect(rows(srv, 'core_requests')).toBe(5); // 거절은 기록하지 않는다(create 2 + join 2 + 묘비 1)
      // 창이 찼다: 새 키·없는 코드는 조회 없이 RATE_LIMITED
      expect(await bad.request(joinMsg(code, K(200, 2)))).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      lc.advance(250);
      // 같은 키로 이미 앉은 좌석은 되찾는다(코드 조회 없음, 세지 않음). 다른 내용·묘비는 그대로 오류
      expect(await j.joined(joinMsg(code, kj))).toMatchObject({ roomId: room.roomId, seatId: 'B', recovered: true });
      expect(await j.joined(joinMsg(code.toLowerCase(), kj))).toMatchObject({ seatId: 'B', recovered: true });
      lc.advance(250);
      expect(await j.request(joinMsg(otherCode, kj))).toMatchObject({ t: 'error', code: 'REQUEST_KEY_REUSED' });
      expect(await j.request(joinMsg(otherCode, gone))).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
      expect(j.ws.readyState).toBe(WebSocket.OPEN);
      // recover는 join 실패 창과 무관하다
      expect(await j.joined(recover(k2))).toMatchObject({ roomId: other.roomId, seatId: 'B', recovered: true });
      await Promise.all([host.close(), j.close(), bad.close()]);
    } finally {
      await srv.close();
    }
  });

  it(`recover{abandon} 묘비는 IP당 10분 ${MAX_ABANDONS_PER_WINDOW}개 — 넘으면 RATE_LIMITED(묘비 없음), done 복구·EXPIRED·abandon 없는 확인은 막지 않는다`, async () => {
    expect(DEFAULT_LIMITS.abandonWindowMs).toBe(ABANDON_WINDOW_MS);
    expect(DEFAULT_LIMITS.maxAbandonsPerWindow).toBe(MAX_ABANDONS_PER_WINDOW);
    const lc = limitClock();
    const { srv } = await server({ now: lc.now });
    try {
      const c = await Client.connect(srv.port);
      const done = await c.joined(create(K(1, 3)));
      for (let i = 0; i < MAX_ABANDONS_PER_WINDOW; i++) {
        expect(await c.request(recover(K(10 + i, 3), true))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
        lc.advance(250);
      }
      expect(rows(srv, 'core_requests', "WHERE state = 'abandoned'")).toBe(MAX_ABANDONS_PER_WINDOW);
      // 넘침: 새 묘비를 남기지 않고 RATE_LIMITED
      const extra = K(99, 3);
      expect(await c.request(recover(extra, true))).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      expect(rows(srv, 'core_requests', "WHERE state = 'abandoned'")).toBe(MAX_ABANDONS_PER_WINDOW);
      lc.advance(250);
      // 막지 않는 것: abandon 없는 확인, done 복구(abandon이어도), 이미 있는 묘비(EXPIRED)
      expect(await c.request(recover(extra))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      expect(await c.joined(recover(K(1, 3), true))).toMatchObject({ roomId: done.roomId, recovered: true });
      expect(await c.request(recover(K(10, 3), true))).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
      // 묘비가 없으므로 그 키의 원래 요청은 아직 실행될 수 있다(창이 찬 동안 확인을 포기한 쪽의 한계, R8)
      lc.advance(250);
      // 다른 IP는 따로 센다
      const other = await Client.connect(srv.port, '127.0.0.2');
      expect(await other.request(recover(K(98, 3), true))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      expect(rows(srv, 'core_requests', "WHERE state = 'abandoned'")).toBe(MAX_ABANDONS_PER_WINDOW + 1);
      // 창이 지나면 다시 남긴다
      lc.advance(ABANDON_WINDOW_MS);
      expect(await c.request(recover(extra, true))).toMatchObject({ t: 'error', code: 'REQUEST_NOT_FOUND' });
      expect(await c.request(create(extra))).toMatchObject({ t: 'error', code: 'REQUEST_EXPIRED' });
      await Promise.all([c.close(), other.close()]);
    } finally {
      await srv.close();
    }
  });

  it('토큰 버킷 RATE_LIMITED(처리 안 함) 뒤 같은 키 재전송 → 한 번만 실행, 몰아 보낸 같은 키 25개도 방 하나', async () => {
    const lc = limitClock();
    const { srv } = await server({ now: lc.now });
    try {
      const c = await Client.connect(srv.port);
      // 버킷(20)을 다른 메시지로 비운다
      for (let i = 0; i < DEFAULT_LIMITS.bucketCapacity; i++) {
        expect(await c.request({ t: 'resume', gameId: GAME_ID, roomId: 'abcdefghijklmnop', reconnectKey: K(7, 4) })).toMatchObject({ code: 'ROOM_NOT_FOUND' });
      }
      const k = K(1, 4);
      expect(await c.request(create(k))).toMatchObject({ t: 'error', code: 'RATE_LIMITED' });
      expect(rows(srv, 'core_rooms')).toBe(0);
      expect(rows(srv, 'core_requests')).toBe(0);
      lc.advance(1000);
      const first = await c.joined(create(k));
      expect(first.recovered).toBeUndefined();
      lc.advance(10_000);
      // 같은 키 25개를 기다리지 않고 몰아 보냄: 버킷 안의 것은 모두 같은 좌석(복구), 넘친 것은 RATE_LIMITED
      const pending = Array.from({ length: 25 }, () => c.request(create(k)));
      const out = await Promise.all(pending);
      const ok = out.filter((m): m is Joined => m.t === 'joined');
      const limited = out.filter((m): m is Err => m.t === 'error' && m.code === 'RATE_LIMITED');
      expect(ok.length + limited.length).toBe(25);
      expect(ok.length).toBe(DEFAULT_LIMITS.bucketCapacity);
      for (const m of ok) expect(m.result).toMatchObject({ roomId: first.roomId, seatId: 'A', recovered: true });
      lc.advance(1000);
      expect(await c.joined(create(k))).toMatchObject({ roomId: first.roomId, recovered: true });
      expect(rows(srv, 'core_rooms')).toBe(1);
      expect(rows(srv, 'core_seats')).toBe(1);
      await c.close();
    } finally {
      await srv.close();
    }
  });

  it('로그에는 요청 키·해시가 없다(오류·제한·복구·묘비 경로 모두)', async () => {
    const lc = limitClock();
    const { srv, logs } = await server({ now: lc.now, maxCreatesPerWindow: 1, maxAbandonsPerWindow: 1 });
    try {
      const keys = [K(1, 5), K(2, 5), K(3, 5), K(4, 5)];
      const c = await Client.connect(srv.port);
      const a = await c.joined(create(keys[0]));
      await c.joined(create(keys[0]));
      await c.request(create(keys[1]));
      await c.request(create(keys[0], { cardId: 'free-talk' }));
      await c.request(recover(keys[2], true));
      await c.request(recover(keys[3], true));
      await c.request(joinMsg((a.view as WMView).code, keys[2]));
      await c.request(joinMsg('ZZZZZZ', keys[3]));
      // INTERNAL 경로도 지나가게 한다(어댑터 표 이름을 잠시 바꿔 실패 유도. 창이 차지 않게 시간을 넘긴다)
      lc.advance(DEFAULT_LIMITS.createWindowMs);
      srv.db.exec('ALTER TABLE wm_rooms RENAME TO wm_rooms_x');
      expect(await c.request(create(K(9, 5)))).toMatchObject({ t: 'error', code: 'INTERNAL' });
      srv.db.exec('ALTER TABLE wm_rooms_x RENAME TO wm_rooms');
      expect(rows(srv, 'core_requests', 'WHERE req_hash = ?', requestHash(K(9, 5)))).toBe(0); // 실패는 기록 없음(롤백)
      const all = logs.join('\n');
      expect(all).toContain('code=INTERNAL');
      for (const k of [...keys, K(9, 5)]) {
        expect(all).not.toContain(k);
        expect(all).not.toContain(requestHash(k));
        expect(all).not.toContain(hashKey(k));
      }
      await c.close();
    } finally {
      await srv.close();
    }
  });
});
