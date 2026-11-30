/**
 * [review-room] 방 서버 적대적 검토 — 실제 HTTP + WebSocket, 원문 프레임을 가로채 검사한다.
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { hashReconnectKey, type JoinResult, type ServerMessage } from '@cage/room-core';
import { startServer, type RunningServer } from '../src/server.ts';
import { makeSecretGame, secretFor, type SecretView } from '../../../packages/room-core/test/helpers/fakeGame.ts';
import { connect, sleep, waitFor, type TestClient } from './helpers/wsClient.ts';

const GAME = 'test-secret';

type Created = Extract<ServerMessage, { t: 'created' }>;
type Joined = Extract<ServerMessage<SecretView>, { t: 'joined' }>;
type ReceiptMsg = Extract<ServerMessage<SecretView>, { t: 'receipt' }>;
type ViewMsg = Extract<ServerMessage<SecretView>, { t: 'view' }>;
type PresenceMsg = Extract<ServerMessage, { t: 'presence' }>;
type ErrorMsg = Extract<ServerMessage, { t: 'error' }>;

let seq = 0;
const rid = (p = 'r') => `${p}-${++seq}`;

function httpGet(port: number, path: string, method = 'GET'): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

function secretSeed(secret: string): number {
  return parseInt(secret.split('-').pop()!, 16);
}

describe('[review-room] 방 서버 · 원문 프레임', () => {
  let srv: RunningServer;
  const clients: TestClient[] = [];
  const open = async () => {
    const c = await connect(srv.wsUrl);
    clients.push(c);
    return c;
  };

  beforeAll(async () => {
    srv = await startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', adapters: [makeSecretGame(GAME), makeSecretGame('other-game')], quiet: true });
  });
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((c) => c.close()));
  });
  afterAll(async () => {
    await srv.close();
  });

  async function createRoom(c: TestClient, options?: Record<string, unknown>, gameId = GAME) {
    const m = await c.request<Created>({ t: 'create', reqId: rid('create'), gameId, options });
    expect(m.t, JSON.stringify(m)).toBe('created');
    return m;
  }
  async function join(c: TestClient, roomCode: string, seatId: string, gameId = GAME) {
    const m = await c.request<Joined>({ t: 'join', reqId: rid('join'), gameId, roomCode, seatId });
    expect(m.t, JSON.stringify(m)).toBe('joined');
    return m.result as JoinResult<SecretView>;
  }
  async function resume(c: TestClient, r: JoinResult<SecretView>) {
    const m = await c.request<Joined>({ t: 'resume', reqId: rid('resume'), gameId: r.gameId, roomId: r.roomId, seatId: r.seatId, reconnectKey: r.reconnectKey });
    expect(m.t, JSON.stringify(m)).toBe('joined');
    return m.result as JoinResult<SecretView>;
  }
  function sendCmd(c: TestClient, r: { roomId: string; gameId?: string }, commandId: string, expectedVersion: number, type: string, payload: unknown = {}) {
    const reqId = rid('cmd');
    c.send({ t: 'cmd', reqId, gameId: r.gameId ?? GAME, roomId: r.roomId, commandId, expectedVersion, type, payload });
    return c.reply<ReceiptMsg | ErrorMsg>(reqId);
  }

  it('ROOM-per-seat-projection: 영수증·사건은 보낸 소켓에만, 같은 좌석 다른 탭엔 그 좌석 뷰만, 상대 좌석엔 상대 투영만 — 키·해시·비밀이 다른 소켓 원문에 없다', async () => {
    const red1 = await open();
    const red2 = await open();
    const blue = await open();
    const created = await createRoom(red1);
    // 좌석 없는 create 응답엔 키가 없다
    expect(JSON.stringify(created)).not.toMatch(/reconnectKey|claimed/);
    const r = await join(red1, created.roomCode, 'red');
    const b = await join(blue, created.roomCode, 'blue');
    const r2 = await resume(red2, r);
    expect(r2.reconnectKey).toBe(r.reconnectKey);
    const seed = secretSeed(r.view.mySecret);
    await blue.next<PresenceMsg>((m) => m.t === 'presence' && m.presence.red?.connected === true && m.presence.blue?.connected === true);

    for (const c of [red1, red2, blue]) c.mark();
    // blue 가 자기 쪽지, red1 이 명령
    const bw = (await sendCmd(blue, b, 'b-note', 0, 'whisper', { text: '파랑-전용-쪽지' })) as ReceiptMsg;
    expect(bw.receipt.status).toBe('committed');
    const rr = (await sendCmd(red1, r, 'r-inc', 1, 'inc', { by: 3 })) as ReceiptMsg;
    expect(rr.receipt).toMatchObject({ status: 'committed', events: ['red 가 3 올렸다'] });
    await red2.next<ViewMsg>((m) => m.t === 'view' && m.version === 2);
    await blue.next<ViewMsg>((m) => m.t === 'view' && m.version === 2);
    await sleep(60);

    // red2(같은 좌석 다른 탭): receipt 없음, 사건 문장 없음, red 뷰만
    expect(red2.count((m) => m.t === 'receipt')).toBe(0);
    const red2Views = red2.messages.filter((m): m is ViewMsg => m.t === 'view');
    for (const v of red2Views) expect(v.view.seatId).toBe('red');
    // blue: 자기 receipt 하나(b-note)뿐, red 의 영수증·사건 없음, 뷰는 blue 투영
    expect(blue.count((m) => m.t === 'receipt')).toBe(1);
    for (const v of blue.messages.filter((m): m is ViewMsg => m.t === 'view')) expect(v.view.seatId).toBe('blue');
    // red1: 자기 영수증을 받았으니 v2 view 는 따로 오지 않는다
    expect(red1.count((m) => m.t === 'view' && m.version === 2)).toBe(0);

    const raw = { red1: red1.raw.join('\n'), red2: red2.raw.join('\n'), blue: blue.raw.join('\n') };
    const after = { red2: red2.raw.slice(-red2.messages.length).join('\n') };
    expect(after.red2).toBeTruthy();
    // 사건 문장은 발신 소켓에만
    expect(raw.red2).not.toContain('올렸다');
    expect(raw.blue).not.toContain('올렸다');
    // 좌석 비밀·쪽지
    expect(raw.red1 + raw.red2).not.toContain(secretFor(seed, 'blue'));
    expect(raw.red1 + raw.red2).not.toContain('파랑-전용-쪽지');
    expect(raw.blue).not.toContain(secretFor(seed, 'red'));
    // 재접속 키: 자기 소켓 외에는 없다. 키 해시는 어디에도 없다.
    expect(raw.blue).not.toContain(r.reconnectKey);
    expect(raw.red1 + raw.red2).not.toContain(b.reconnectKey);
    for (const text of Object.values(raw)) {
      expect(text).not.toContain(hashReconnectKey(r.reconnectKey));
      expect(text).not.toContain(hashReconnectKey(b.reconnectKey));
      expect(text).not.toContain('keyHash');
    }
    // presence 는 좌석별 {claimed, connected} 만
    for (const c of [red1, red2, blue]) {
      for (const m of c.messages) {
        if (m.t !== 'presence' && m.t !== 'view') continue;
        expect(Object.keys(m.presence).sort()).toEqual(['blue', 'red']);
        for (const p of Object.values(m.presence)) expect(Object.keys(p).sort()).toEqual(['claimed', 'connected']);
      }
    }
  });

  it('ROOM-dedup-before-version (WS): 같은 좌석 다른 탭이 같은 commandId 를 재전송해도 처음 영수증, 상대에게 재발행 없음 / 다른 좌석의 같은 commandId 는 별개', async () => {
    const red1 = await open();
    const red2 = await open();
    const blue = await open();
    const created = await createRoom(red1);
    const r = await join(red1, created.roomCode, 'red');
    const b = await join(blue, created.roomCode, 'blue');
    await resume(red2, r);
    const first = (await sendCmd(red1, r, 'shared-id', 0, 'inc', { by: 2 })) as ReceiptMsg;
    expect(first.receipt.status).toBe('committed');
    await blue.next<ViewMsg>((m) => m.t === 'view' && m.version === 1);
    blue.mark();
    const dup = (await sendCmd(red2, r, 'shared-id', 0, 'inc', { by: 2 })) as ReceiptMsg;
    expect(dup.receipt).toEqual({ ...first.receipt, duplicate: true });
    await sleep(60);
    expect(blue.count((m) => m.t === 'view')).toBe(0);
    // 다른 좌석이 같은 commandId → 별개 명령으로 커밋
    const other = (await sendCmd(blue, b, 'shared-id', 1, 'inc', { by: 5 })) as ReceiptMsg;
    expect(other.receipt).toMatchObject({ status: 'committed', seatId: 'blue', version: 2 });
    expect(other.receipt.duplicate).toBeUndefined();
    expect(other.view.counter).toBe(7);
  });

  it('ROOM-commit-once (WS): 두 좌석이 같은 expectedVersion 으로 동시에 보내면 하나만 커밋, 진 쪽은 stale + 최신 뷰, 각자 상대 커밋 뷰는 한 번만', async () => {
    const red = await open();
    const blue = await open();
    const created = await createRoom(red);
    const r = await join(red, created.roomCode, 'red');
    const b = await join(blue, created.roomCode, 'blue');
    red.mark();
    blue.mark();
    const [ra, ba] = await Promise.all([sendCmd(red, r, 'race-r', 0, 'inc', { by: 5 }), sendCmd(blue, b, 'race-b', 0, 'inc', { by: 7 })]);
    const recs = [ra as ReceiptMsg, ba as ReceiptMsg];
    const statuses = recs.map((x) => x.receipt.status).sort();
    expect(statuses).toEqual(['committed', 'stale']);
    const won = recs.find((x) => x.receipt.status === 'committed')!;
    const lost = recs.find((x) => x.receipt.status === 'stale')!;
    expect(lost.version).toBe(1);
    expect(lost.view.counter).toBe(won.view.counter);
    await sleep(80);
    const loser = lost === ra ? red : blue;
    const winner = lost === ra ? blue : red;
    expect(loser.count((m) => m.t === 'view' && m.version === 1)).toBe(1);
    expect(winner.count((m) => m.t === 'view')).toBe(0);
  });

  it('ROOM-namespace (WS): 다른 방·다른 게임 roomId 위조는 wrong_room, 그 방 상태는 그대로 / 미입장 소켓의 cmd 는 not_joined', async () => {
    const a = await open();
    const x = await open();
    const roomA = await createRoom(a);
    const roomB = await createRoom(a);
    const roomO = await createRoom(a, undefined, 'other-game');
    const ra = await join(a, roomA.roomCode, 'red');
    // B 에 앉은 소켓에서 B 의 버전을 확인할 수단
    const watcher = await open();
    const wb = await join(watcher, roomB.roomCode, 'red');
    expect(await sendCmd(a, { roomId: roomB.roomId }, 'f1', 0, 'inc', { by: 1 })).toMatchObject({ t: 'error', code: 'wrong_room' });
    expect(await sendCmd(a, { roomId: roomO.roomId, gameId: 'other-game' }, 'f2', 0, 'inc', { by: 1 })).toMatchObject({ t: 'error', code: 'wrong_room' });
    expect(await sendCmd(a, { roomId: ra.roomId, gameId: 'other-game' }, 'f3', 0, 'inc', { by: 1 })).toMatchObject({ t: 'error', code: 'wrong_room' });
    // 입장 안 한 소켓은 진짜 roomId 를 알아도 명령 불가
    expect(await sendCmd(x, { roomId: roomB.roomId }, 'f4', 0, 'inc', { by: 1 })).toMatchObject({ t: 'error', code: 'not_joined' });
    // 다른 게임 코드로 이 방 코드 입장 불가 (두 게임의 방 코드가 우연히 같으면 건너뜀 — 1/26^5)
    if (roomA.roomCode !== roomO.roomCode) {
      expect(await x.request<ErrorMsg>({ t: 'join', reqId: rid('j'), gameId: 'other-game', roomCode: roomA.roomCode, seatId: 'blue' })).toMatchObject({ code: 'room_not_found' });
    }
    const ok = (await sendCmd(watcher, wb, 'w1', 0, 'inc', { by: 1 })) as ReceiptMsg;
    expect(ok.receipt).toMatchObject({ status: 'committed', version: 1 }); // B 는 그동안 버전 0 그대로였다
  });

  it('입력 검증 퍼징: 깨진·이상한 프레임마다 오류로 답하고 소켓·서버는 멀쩡, 프로토타입 오염 없음', async () => {
    const a = await open();
    const created = await createRoom(a);
    const ra = await join(a, created.roomCode, 'red');
    const frames: (string | Buffer)[] = [
      '',
      'null',
      '42',
      '"문자열"',
      '[]',
      '{}',
      '{"t":null}',
      '{"t":7}',
      '{"t":"__proto__"}',
      '{"t":"constructor","reqId":"c"}',
      '{"t":"toString"}',
      '{"t":"hasOwnProperty"}',
      '{"t":"ping","reqId":7}',
      '{"t":"ping","reqId":"' + 'r'.repeat(201) + '"}',
      '{"t":"join","reqId":"j","gameId":"test-secret","roomCode":12345,"seatId":"red"}',
      '{"t":"join","reqId":"j","gameId":{"x":1},"roomCode":"AAAAA","seatId":"red"}',
      '{"t":"resume","reqId":"rs","gameId":"test-secret","roomId":"x","seatId":"red","reconnectKey":["k"]}',
      '{"t":"create","reqId":"cr","gameId":"test-secret","options":[1,2]}',
      '{"t":"create","reqId":"cr","gameId":"test-secret","options":"claimAll"}',
      '{"t":"create","reqId":"cr","gameId":"test-secret","options":{"__proto__":{"claimAll":true}}}',
      '{"t":"create","reqId":"cr","gameId":"test-secret","options":{"claimAll":"yes"}}',
      `{"t":"cmd","gameId":"test-secret","roomId":"${ra.roomId}","commandId":"","expectedVersion":0,"type":"inc"}`,
      `{"t":"cmd","gameId":"test-secret","roomId":"${ra.roomId}","commandId":"${'c'.repeat(201)}","expectedVersion":0,"type":"inc"}`,
      `{"t":"cmd","gameId":"test-secret","roomId":"${ra.roomId}","commandId":"x","expectedVersion":"0","type":"inc"}`,
      `{"t":"cmd","gameId":"test-secret","roomId":"${ra.roomId}","commandId":"x","expectedVersion":1.5,"type":"inc"}`,
      `{"t":"cmd","gameId":"test-secret","roomId":"${ra.roomId}","commandId":"x","expectedVersion":1e300,"type":"inc"}`,
      `{"t":"cmd","gameId":"test-secret","roomId":"${ra.roomId}","commandId":"x","expectedVersion":-1,"type":"inc"}`,
      `{"t":"cmd","gameId":"test-secret","roomId":"${ra.roomId}","commandId":"x","expectedVersion":0,"type":""}`,
      `{"t":"cmd","gameId":"test-secret","roomId":"${ra.roomId}","commandId":"x","expectedVersion":0,"type":["inc"]}`,
      `{"t":"cmd","gameId":"test-secret","roomId":"${ra.roomId}","commandId":{"__proto__":1},"expectedVersion":0,"type":"inc"}`,
      `{"t":"cmd","__proto__":{"gameId":"test-secret","roomId":"${ra.roomId}","commandId":"pp","expectedVersion":0,"type":"inc"}}`,
      // 아주 깊은 중첩 (JSON.parse 스택)
      '['.repeat(30000) + ']'.repeat(30000),
      // 깨진 UTF-8 바이트
      Buffer.from([0x7b, 0x22, 0x74, 0x22, 0x3a, 0x22, 0xff, 0xfe, 0x22, 0x7d]),
    ];
    for (const f of frames) {
      a.mark();
      a.ws.send(f);
      const e = await a.next<ErrorMsg>((m) => m.t === 'error', 2000);
      expect(['bad_request', 'unknown_game', 'room_not_found', 'bad_reconnect_key'], `${String(f).slice(0, 80)} → ${e.code}`).toContain(e.code);
    }
    // 바이너리 프레임에 담긴 올바른 JSON 은 처리된다
    a.mark();
    a.ws.send(Buffer.from(JSON.stringify({ t: 'ping', reqId: 'bin' })));
    expect(await a.reply('bin')).toEqual({ t: 'pong', reqId: 'bin' });
    // __proto__ 가 든 payload 는 그냥 데이터 (가짜 게임은 by 가 없어 거부)
    a.mark();
    a.sendRaw(`{"t":"cmd","reqId":"pp2","gameId":"test-secret","roomId":"${ra.roomId}","commandId":"pp2","expectedVersion":0,"type":"inc","payload":{"__proto__":{"by":3}}}`);
    expect(await a.reply<ReceiptMsg>('pp2')).toMatchObject({ t: 'receipt', receipt: { status: 'rejected', error: { code: 'invalid_payload' } } });
    expect(({} as Record<string, unknown>).by).toBeUndefined();
    expect(({} as Record<string, unknown>).claimAll).toBeUndefined();
    expect(({} as Record<string, unknown>).gameId).toBeUndefined();
    // 상태는 그대로, 소켓은 열려 있고 정상 명령이 된다
    expect(a.ws.readyState).toBe(WebSocket.OPEN);
    const ok = (await sendCmd(a, ra, 'after-fuzz', 0, 'inc', { by: 1 })) as ReceiptMsg;
    expect(ok.receipt).toMatchObject({ status: 'committed', version: 1 });
  });

  it('거대 프레임: 64KB~256KB 는 오류 응답 후 계속, 256KB 초과는 1009 로 끊고 서버는 다른 연결을 계속 받는다', async () => {
    const a = await open();
    a.send({ t: 'ping', reqId: 'mid', pad: 'x'.repeat(200 * 1024) });
    expect((await a.next<ErrorMsg>((m) => m.t === 'error')).code).toBe('bad_request');
    expect(await a.request({ t: 'ping', reqId: 'still' })).toEqual({ t: 'pong', reqId: 'still' });
    const huge = await open();
    const closed = new Promise<number>((resolve) => huge.ws.once('close', (code) => resolve(code)));
    huge.ws.send(Buffer.alloc(1024 * 1024, 0x20));
    expect(await closed).toBe(1009);
    const c = await open();
    expect(await c.request({ t: 'ping', reqId: 'alive' })).toEqual({ t: 'pong', reqId: 'alive' });
  });
});

describe('[review-room] 방 코드 추측 공격', () => {
  let srv: RunningServer;
  const clients: TestClient[] = [];
  beforeAll(async () => {
    srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      dbPath: ':memory:',
      adapters: [makeSecretGame(GAME)],
      quiet: true,
      guessLimit: { max: 8, windowMs: 600 },
    });
  });
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((c) => c.close()));
  });
  afterAll(async () => {
    await srv.close();
  });

  it('ROOM-reconnect-key: 틀린 방 코드·틀린 키를 계속 시도하면 잠시 막힌다(rate_limited) — 점유 좌석은 끝까지 안 넘어가고, 창이 지나면 다시 된다', async () => {
    const owner = await connect(srv.wsUrl);
    const attacker = await connect(srv.wsUrl);
    clients.push(owner, attacker);
    const created = await owner.request<Created>({ t: 'create', reqId: rid('c'), gameId: GAME });
    const red = await owner.request<Joined>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: created.roomCode, seatId: 'red' });
    // 점유된 좌석은 방 코드를 알아도 못 가져간다
    expect(await attacker.request<ErrorMsg>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: created.roomCode, seatId: 'red' })).toMatchObject({ code: 'seat_taken' });

    // 무차별 대입: 없는 코드로 입장 — 한도(8)까지는 room_not_found, 그 뒤는 rate_limited
    const codes: string[] = [];
    for (let i = 0; codes.length < 12; i++) {
      const c = 'ACDEFGHJKLMNPQRTUVWXY34679'[i % 26]!.repeat(4) + '34679'[i % 5]!;
      if (c !== created.roomCode) codes.push(c);
    }
    const seen: string[] = [];
    for (const code of codes) {
      seen.push((await attacker.request<ErrorMsg>({ t: 'join', reqId: rid('g'), gameId: GAME, roomCode: code, seatId: 'blue' })).code);
    }
    expect(seen.slice(0, 8)).toEqual(Array(8).fill('room_not_found'));
    expect(seen.slice(8)).toEqual(Array(4).fill('rate_limited'));
    // 막힌 동안에는 맞는 방 코드여도 빈 좌석을 가져가지 못한다 (추측이 맞았는지도 알 수 없다)
    const blocked = await attacker.request<ErrorMsg>({ t: 'join', reqId: rid('g'), gameId: GAME, roomCode: created.roomCode, seatId: 'blue' });
    expect(blocked.code).toBe('rate_limited');
    // 새 소켓을 열어도 같은 주소면 막힌다
    const attacker2 = await connect(srv.wsUrl);
    clients.push(attacker2);
    expect((await attacker2.request<ErrorMsg>({ t: 'join', reqId: rid('g'), gameId: GAME, roomCode: created.roomCode, seatId: 'blue' })).code).toBe('rate_limited');
    // 재접속 키(256비트)는 추측 대상이 아니다 — 틀린 키는 늘 같은 오류, 좌석 주인은 같은 주소여도 복귀·명령 가능
    for (let i = 0; i < 3; i++) {
      const bad = await attacker.request<ErrorMsg>({ t: 'resume', reqId: rid('k'), gameId: GAME, roomId: created.roomId, seatId: 'red', reconnectKey: i.toString(16).repeat(64) });
      expect(bad.code).toBe('bad_reconnect_key');
    }
    const ownerBack = await connect(srv.wsUrl);
    clients.push(ownerBack);
    const back = await ownerBack.request<Joined>({ t: 'resume', reqId: rid('o'), gameId: GAME, roomId: created.roomId, seatId: 'red', reconnectKey: red.result.reconnectKey });
    expect(back.t).toBe('joined');
    const okCmd = await ownerBack.request<ReceiptMsg>({ t: 'cmd', reqId: rid('oc'), gameId: GAME, roomId: created.roomId, commandId: 'owner-1', expectedVersion: 0, type: 'inc', payload: { by: 1 } });
    expect(okCmd.receipt.status).toBe('committed');
    // 창이 지나면 정상 입장
    await sleep(700);
    const friend = await attacker.request<Joined>({ t: 'join', reqId: rid('f'), gameId: GAME, roomCode: created.roomCode, seatId: 'blue' });
    expect(friend.t).toBe('joined');
  });
});

describe('[review-room] HTTP 보안 헤더·정적 파일 경로 탈출', () => {
  let dir: string;
  let outside: string;
  let srv: RunningServer;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'review-static-'));
    outside = mkdtempSync(join(tmpdir(), 'review-outside-'));
    writeFileSync(join(outside, 'secret.txt'), 'BAKKAT-BIMIL');
    writeFileSync(join(outside, 'page.html'), '<p>BAKKAT-PAGE</p>');
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>앱</title>');
    writeFileSync(join(dir, 'assets', 'app.js'), 'console.log(1)');
    writeFileSync(join(dir, '.env'), 'SECRET=1');
    // 빌드 폴더 안에 바깥을 가리키는 심볼릭 링크가 섞여 들어온 경우
    symlinkSync(join(outside, 'secret.txt'), join(dir, 'assets', 'leak.txt'));
    symlinkSync(outside, join(dir, 'linked'));
    srv = await startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', staticDir: dir, adapters: [makeSecretGame(GAME)], quiet: true });
  });
  afterAll(async () => {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  it('모든 HTTP 응답에 X-Content-Type-Options: nosniff · Referrer-Policy · 프레임 제한이 붙는다', async () => {
    const cases: [string, string, number][] = [
      ['/', 'GET', 200],
      ['/index.html', 'GET', 200],
      ['/assets/app.js', 'GET', 200],
      ['/some/spa/route', 'GET', 200],
      ['/missing.js', 'GET', 404],
      ['/healthz', 'GET', 200],
      ['/healthz', 'HEAD', 200],
      ['/ws', 'GET', 426],
      ['/healthz', 'POST', 405],
      ['/../etc/passwd', 'GET', 404],
    ];
    for (const [path, method, status] of cases) {
      const res = await httpGet(srv.port, path, method);
      expect(res.status, `${method} ${path}`).toBe(status);
      expect(res.headers['x-content-type-options'], `${method} ${path}`).toBe('nosniff');
      expect(res.headers['referrer-policy'], `${method} ${path}`).toBe('no-referrer');
      expect(res.headers['x-frame-options'], `${method} ${path}`).toBe('SAMEORIGIN');
    }
  });

  it('경로 탈출 변형(인코딩·이중 인코딩·역슬래시·NUL·숨김·심볼릭 링크)으로 빌드 폴더 밖이나 숨김 파일을 읽을 수 없다', async () => {
    const paths = [
      '/../' + outside.split('/').pop() + '/secret.txt',
      '/%2e%2e/%2e%2e/%2e%2e/etc/passwd',
      '/..%2f..%2f..%2fetc%2fpasswd',
      '/%252e%252e/%252e%252e/etc/passwd',
      '/assets/..%5c..%5c..%5cetc%5cpasswd',
      '/assets/%2e%2e/%2e%2e/etc/passwd',
      '/index.html%00.js',
      '/.env',
      '/%2eenv',
      '/assets/../.env',
      '/assets/leak.txt',
      '/linked/secret.txt',
      '/linked/page.html',
      '/linked/',
    ];
    for (const p of paths) {
      const res = await httpGet(srv.port, p);
      expect(res.body, p).not.toContain('BAKKAT');
      expect(res.body, p).not.toContain('SECRET=1');
      expect(res.body, p).not.toContain('root:');
      // 확장자 없는·.html 경로는 SPA fallback(index.html) 일 수 있다 — 그 밖엔 400/404
      if (res.status === 200) expect(res.body, p).toBe('<!doctype html><title>앱</title>');
      else expect([400, 404], `${p} → ${res.status}`).toContain(res.status);
    }
  });
});

describe('[review-room] presence·입장 응답에 다른 좌석 정보 없음 (claimAll 제외)', () => {
  it('ROOM-reconnect-key: join·resume·presence·view 어디에도 다른 좌석의 키가 실리지 않고, claimAll 은 만든 소켓에만 모든 키를 준다', async () => {
    const srv = await startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', adapters: [makeSecretGame(GAME)], quiet: true });
    const cs: TestClient[] = [];
    try {
      const maker = await connect(srv.wsUrl);
      const bystander = await connect(srv.wsUrl);
      cs.push(maker, bystander);
      const practice = await maker.request<Created>({ t: 'create', reqId: rid('c'), gameId: GAME, options: { claimAll: true } });
      const keys = practice.claimed!.map((c) => c.reconnectKey);
      expect(keys).toHaveLength(2);
      const normal = await bystander.request<Created>({ t: 'create', reqId: rid('c'), gameId: GAME });
      const j = await bystander.request<Joined>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: normal.roomCode, seatId: 'red' });
      const blue = await connect(srv.wsUrl);
      cs.push(blue);
      const jb = await blue.request<Joined>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: normal.roomCode, seatId: 'blue' });
      await waitFor(() => bystander.messages.some((m) => m.t === 'presence' && m.presence.blue?.connected === true));
      const all = bystander.raw.join('\n');
      for (const k of keys) expect(all).not.toContain(k);
      expect(all).not.toContain(jb.result.reconnectKey);
      expect(blue.raw.join('\n')).not.toContain(j.result.reconnectKey);
    } finally {
      await Promise.all(cs.map((c) => c.close()));
      await srv.close();
    }
  });
});

describe('[review-room] JSON 으로 못 옮기는 입장 뷰', () => {
  it('어댑터 뷰에 BigInt 가 섞여도 입장 응답이 사라지지 않는다 — internal 오류로 답하고 좌석은 잠기지 않는다(다시 시도해도 seat_taken 이 아님)', async () => {
    const base = makeSecretGame(GAME);
    const broken = { ...base, view: (s: Parameters<typeof base.view>[0], seat: string, meta: Parameters<typeof base.view>[2]) => ({ ...base.view(s, seat, meta), big: 1n }) as unknown as SecretView };
    const srv = await startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', adapters: [broken], quiet: true });
    const c = await connect(srv.wsUrl);
    try {
      const created = await c.request<Created>({ t: 'create', reqId: rid('c'), gameId: GAME });
      const first = await c.request<ErrorMsg>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: created.roomCode, seatId: 'red' });
      expect(first).toMatchObject({ t: 'error', code: 'internal' });
      const second = await c.request<ErrorMsg>({ t: 'join', reqId: rid('j'), gameId: GAME, roomCode: created.roomCode, seatId: 'red' });
      expect(second).toMatchObject({ t: 'error', code: 'internal' });
      expect(srv.service.presence(GAME, created.roomId).red).toEqual({ claimed: false, connected: false });
    } finally {
      await c.close();
      await srv.close();
    }
  });
});
