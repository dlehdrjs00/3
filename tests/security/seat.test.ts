/**
 * [보안] 좌석 탈취·권한 우회 — 실서버(createServerApp, 포트 0) WebSocket
 *
 * 핵심 요구: "방 코드는 좌석 소유권이 아니다", "발신 역할은 접속 세션에서 확인".
 *  - 방 코드로 기존 좌석을 얻을 수 없다(새 좌석만, 시작 후에는 입장 불가).
 *  - 다른 좌석 seatId + 틀린/남의 키 → bad-key, 피해 좌석 연결은 그대로.
 *  - 다른 방 roomId·위조 gameId 봉투 → wrong-room, 대상 방 상태 불변.
 *  - payload/봉투에 seatId·role을 끼워 넣어도 세션 좌석으로만 판단.
 *  - 배심원의 submitTurn/sealCut, 배역의 submitBallot, 방장 아닌 사람의 start/nextRound(방장 접속 중) 거절.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startSecServer, type SecServer } from './helpers/server';
import { GAME_ID, Seat, Table, createRoom, newCommandId, newReqId } from './helpers/table';
import { SecClient, type Msg } from './helpers/ws-client';

async function resumeAttempt(server: SecServer, body: Record<string, unknown>): Promise<{ c: SecClient; m: Msg }> {
  const c = await SecClient.connect(server.url, 'attacker');
  const reqId = newReqId();
  c.send({ t: 'resume', reqId, gameId: GAME_ID, ...body });
  const m = await c.waitFor((x) => (x.t === 'joined' || x.t === 'join-error') && x.reqId === reqId);
  return { c, m };
}

async function joinAttempt(server: SecServer, roomCode: unknown, nickname: unknown): Promise<{ c: SecClient; m: Msg }> {
  const c = await SecClient.connect(server.url, 'joiner');
  const reqId = newReqId();
  c.send({ t: 'join', reqId, gameId: GAME_ID, roomCode, nickname });
  const m = await c.waitFor((x) => (x.t === 'joined' || x.t === 'join-error') && x.reqId === reqId);
  return { c, m };
}

describe('[보안] 좌석 탈취·권한 우회', () => {
  let server: SecServer;
  let table: Table;
  let other: Table;
  const extra: SecClient[] = [];

  beforeAll(async () => {
    server = await startSecServer();
    table = await Table.open(server, ['방장', '둘', '셋', '넷']);
    other = await Table.open(server, ['딴방장', '딴둘', '딴셋']);
  });
  afterAll(async () => {
    for (const c of extra) await c.close();
    for (const t of [table, other]) for (const s of t?.seats ?? []) for (const c of s.clients) await c.close();
    await server?.close();
  });

  /* ───────── 방 코드 ───────── */

  it('방 코드(대소문자·공백 변형 포함)로 입장하면 언제나 새 좌석·새 키만 받는다 — 방장 닉네임을 써도', async () => {
    const existing = new Set(table.seats.map((s) => s.seatId));
    const keys = new Set(table.seats.map((s) => s.key));
    const code = table.host.roomCode;
    for (const variant of [code, code.toLowerCase(), ` ${code.slice(0, 2)} ${code.slice(2)} `]) {
      const { c, m } = await joinAttempt(server, variant, '방장');
      extra.push(c);
      expect(m.t).toBe('joined');
      expect(existing.has(m.result.seatId)).toBe(false);
      expect(keys.has(m.result.reconnectKey)).toBe(false);
      expect(m.result.view.you.isHost).toBe(false);
      existing.add(m.result.seatId);
      await c.close(); // 로비 좌석은 남지만(끊김) 소유권은 키에만 있다
    }
  });

  it('방 코드를 아는 사람은 시작 후 입장할 수 없다(join-closed) — 기존 좌석 획득 경로 없음', async () => {
    // 위 시험으로 7명(끊긴 3명 포함)이 된 상태에서 시작
    const t = table;
    await t.startGame();
    const { c, m } = await joinAttempt(server, t.host.roomCode, '늦은사람');
    extra.push(c);
    expect(m).toMatchObject({ t: 'join-error', code: 'join-closed' });
  });

  /* ───────── resume ───────── */

  it('다른 좌석 seatId + 틀린 키 / 내 키 / 빈 키 / 아주 긴 키 / 형식이 다른 키 → 모두 거절, 피해 좌석은 끊기지 않는다', async () => {
    const victim = table.seatOfRole('A');
    const me = table.seatOfRole('J1');
    const attempts: Array<[string, Record<string, unknown>, string]> = [
      ['틀린 키', { roomId: table.roomId, seatId: victim.seatId, reconnectKey: 'A'.repeat(32) }, 'bad-key'],
      ['내 키로 남의 좌석', { roomId: table.roomId, seatId: victim.seatId, reconnectKey: me.key }, 'bad-key'],
      ['키 한 글자 다름', { roomId: table.roomId, seatId: victim.seatId, reconnectKey: victim.key.slice(0, -1) + (victim.key.endsWith('A') ? 'B' : 'A') }, 'bad-key'],
      ['키 앞부분만', { roomId: table.roomId, seatId: victim.seatId, reconnectKey: victim.key.slice(0, 16) }, 'bad-key'],
      ['빈 키', { roomId: table.roomId, seatId: victim.seatId, reconnectKey: '' }, 'bad-key'],
      ['10KB 키', { roomId: table.roomId, seatId: victim.seatId, reconnectKey: 'x'.repeat(10_000) }, 'bad-key'],
      ['키가 배열', { roomId: table.roomId, seatId: victim.seatId, reconnectKey: [victim.key.slice(0, 3)] }, 'bad-request'],
      ['키가 객체', { roomId: table.roomId, seatId: victim.seatId, reconnectKey: { toString: 'x' } }, 'bad-request'],
      ['키 해시(hex)를 키로', { roomId: table.roomId, seatId: victim.seatId, reconnectKey: 'a'.repeat(64) }, 'bad-key'],
      ['없는 좌석', { roomId: table.roomId, seatId: 's_aaaaaaaaaa', reconnectKey: victim.key }, 'bad-key'],
      ['다른 방 roomId + 이 방 좌석·키', { roomId: other.roomId, seatId: victim.seatId, reconnectKey: victim.key }, 'bad-key'],
      ['방 코드를 roomId로', { roomId: table.host.roomCode, seatId: victim.seatId, reconnectKey: victim.key }, 'room-not-found'],
    ];
    for (const [name, body, code] of attempts) {
      const { c, m } = await resumeAttempt(server, body);
      extra.push(c);
      expect(m, name).toMatchObject({ t: 'join-error', code });
    }
    await victim.client.settle();
    expect(victim.client.messages.some((x) => x.t === 'replaced')).toBe(false);
    expect(victim.client.isClosed).toBe(false);
  });

  it('대조: 올바른 키로 복귀하면 같은 좌석이고 이전 연결은 replaced로 끊긴다(키만이 소유권)', async () => {
    const s = table.seatOfRole('J2');
    const old = s.client;
    const { c, m } = await resumeAttempt(server, { roomId: s.roomId, seatId: s.seatId, reconnectKey: s.key });
    s.clients.push(c);
    expect(m.t).toBe('joined');
    expect(m.result.seatId).toBe(s.seatId);
    await old.closed;
    expect(old.messages.some((x) => x.t === 'replaced')).toBe(true);
  });

  /* ───────── 봉투 ───────── */

  it('다른 방 roomId·위조 gameId 봉투 → wrong-room, 대상 방 버전·상태 불변', async () => {
    const atk = table.seatOfRole('J1');
    const before = other.version();
    const otherBefore = JSON.stringify(other.state());
    const r1 = await table.cmd(atk, 'start', {}, { envelope: { roomId: other.roomId }, expectedVersion: before });
    expect(r1).toMatchObject({ status: 'rejected', code: 'wrong-room' });
    const r2 = await table.cmd(atk, 'start', {}, { envelope: { gameId: 'other-game' } });
    expect(r2).toMatchObject({ status: 'rejected', code: 'wrong-room' });
    const r3 = await table.cmd(atk, 'start', {}, { envelope: { gameId: undefined } });
    expect(r3).toMatchObject({ status: 'rejected', code: 'wrong-room' });
    const r4 = await table.cmd(atk, 'start', {}, { envelope: { roomId: [other.roomId] } });
    expect(r4).toMatchObject({ status: 'rejected', code: 'wrong-room' });
    expect(other.version()).toBe(before);
    expect(JSON.stringify(other.state())).toBe(otherBefore);
  });

  it('봉투에 seatId·role·senderSeatId를 끼워 넣어도 세션 좌석으로 판단한다 (배심원 → A 사칭)', async () => {
    const J1 = table.seatOfRole('J1');
    const A = table.seatOfRole('A');
    const forged = { seatId: A.seatId, role: 'A', senderSeatId: A.seatId, sender: A.seatId, from: A.seatId };
    for (const [type, payload] of [
      ['ready', { ready: true }],
      ['setAccessibility', { want: true }],
      ['forfeit', {}],
    ] as const) {
      const r = await table.cmd(J1, type, payload, { envelope: forged });
      expect(r, type).toMatchObject({ status: 'rejected', code: 'not-a-role' });
    }
    expect(table.state().round!.briefing.ready).toEqual({ A: false, B: false });
    expect(table.state().round!.incompleteReason).toBeNull();
  });

  it('payload에 seatId·role을 끼워 넣으면 bad-payload (허용 키 외 거절), 상태 불변', async () => {
    const A = table.seatOfRole('A');
    const v = table.version();
    for (const payload of [
      { ready: true, seatId: table.seatOfRole('B').seatId },
      { ready: true, role: 'B' },
      { ready: true, as: 'B' },
    ]) {
      const r = await table.cmd(A, 'ready', payload);
      expect(r).toMatchObject({ status: 'rejected', code: 'bad-payload' });
    }
    expect(table.version()).toBe(v);
    expect(table.state().round!.briefing.ready).toEqual({ A: false, B: false });
  });

  /* ───────── 역할별 명령 ───────── */

  it('배심원이 submitTurn·sealCut·ready·forfeit → not-a-role / 배역이 submitBallot·reviseApology → not-a-juror / B가 A 차례에 submitTurn → not-your-turn', async () => {
    await table.readyBoth();
    await table.openTurn(0);
    const J1 = table.seatOfRole('J1');
    const A = table.seatOfRole('A');
    const B = table.seatOfRole('B');
    const lines = table.linesFor(0, ['question']);
    const linesBefore = table.state().round!.debate!.lines.length;

    expect(await table.cmd(J1, 'submitTurn', { turnIndex: 0, lines })).toMatchObject({ code: 'not-a-role' });
    expect(await table.cmd(J1, 'submitTurn', { turnIndex: 0, lines, seatId: A.seatId, role: 'A' })).toMatchObject({ status: 'rejected' });
    expect(await table.cmd(J1, 'sealCut', { start: 1 })).toMatchObject({ code: 'not-a-role' });
    expect(await table.cmd(J1, 'forfeit', {})).toMatchObject({ code: 'not-a-role' });
    expect(await table.cmd(A, 'submitBallot', { issueA: 'true', issueB: 'true', apology: 'B' })).toMatchObject({ code: 'not-a-juror' });
    expect(await table.cmd(B, 'submitBallot', { issueA: 'false', issueB: 'false', apology: 'A' })).toMatchObject({ code: 'not-a-juror' });
    expect(await table.cmd(A, 'reviseApology', { apology: 'A' })).toMatchObject({ code: 'not-a-juror' });
    expect(await table.cmd(B, 'submitTurn', { turnIndex: 0, lines: [{ kind: 'free', text: '내가 A다' }] })).toMatchObject({ code: 'not-your-turn' });
    expect(await table.cmd(J1, 'submitBallot', { issueA: 'true', issueB: 'true', apology: 'B' })).toMatchObject({ code: 'wrong-phase' });
    expect(table.state().round!.debate!.lines.length).toBe(linesBefore);
    expect(table.state().round!.status).toBe('live');
  });

  it('방장 아닌 사람(방장 접속 중)의 start·setRounds·nextRound·rematch → not-host', async () => {
    // 시계를 크게 돌리므로 별도 서버(다른 방의 시계에 영향 없게)
    const srv = await startSecServer();
    const t = await Table.open(srv, ['진짜방장', '참가1', '참가2']);
    const [, p1] = t.seats as [Seat, Seat, Seat];
    expect(await t.cmd(p1, 'start', {})).toMatchObject({ code: 'not-host' });
    expect(await t.cmd(p1, 'setRounds', { rounds: 1 })).toMatchObject({ code: 'not-host' });
    expect(await t.cmd(p1, 'start', {}, { envelope: { seatId: t.host.seatId, isHost: true } })).toMatchObject({ code: 'not-host' });
    expect(t.state().phase).toBe('lobby');
    // 판 1개로 끝까지: nextRound / rematch
    await t.mustAccept(t.host, 'setRounds', { rounds: 1 });
    await t.startGame();
    await t.readyBoth();
    await t.finishDebate(); // 전부 자동 확정
    const st = t.state().round!;
    expect(st.stage).toBe('cut');
    await t.advanceTo(st.cut!.deadline + 30_000); // 미봉인 → 유예 → 미완료 공개
    expect(t.state().round!.stage).toBe('reveal');
    const nonHost = t.seats.find((s) => s !== t.host)!;
    expect(await t.cmd(nonHost, 'nextRound', {})).toMatchObject({ code: 'not-host' });
    expect(t.state().round!.stage).toBe('reveal');
    await t.mustAccept(t.host, 'nextRound');
    expect(t.state().phase).toBe('ended');
    expect(await t.cmd(nonHost, 'rematch', {})).toMatchObject({ code: 'not-host' });
    expect(t.state().phase).toBe('ended');
    for (const s of t.seats) for (const c of s.clients) await c.close();
    await srv.close();
  });

  it('참고(SPEC 1 설계): 방장이 끊기면 누구나 방장 동작 가능 — 단 끊김 커밋 지연(2초) 뒤부터', async () => {
    const t = await Table.open(server, ['끊길방장', '참가1', '참가2']);
    await t.host.client.close();
    await t.settle();
    const p1 = t.seats[1]!;
    // presenceGraceMs(2초) 동안은 방장이 아직 접속 중으로 커밋되어 있다 → 참가자는 시작할 수 없다
    const early = await t.cmd(p1, 'start', {});
    expect(early).toMatchObject({ status: 'rejected', code: 'not-host' });
    await t.advanceTo(server.ft!.clock() + 2_001);
    await t.settle();
    const r = await t.cmd(p1, 'start', {});
    expect(r.status).toBe('accepted');
    for (const s of t.seats) for (const c of s.clients) await c.close();
  });

  it('세션 없이 command·export → no-session, 다른 연결의 세션을 쓸 수 없다', async () => {
    const c = await SecClient.connect(server.url, 'nosession');
    extra.push(c);
    const s = table.seatOfRole('A');
    c.send({ t: 'command', envelope: { gameId: GAME_ID, roomId: s.roomId, commandId: newCommandId(), expectedVersion: table.version(), type: 'forfeit', payload: {}, seatId: s.seatId, reconnectKey: s.key } });
    expect(await c.waitFor((m) => m.t === 'error')).toMatchObject({ code: 'no-session' });
    c.send({ t: 'export', reqId: 'x1', seatId: s.seatId });
    expect(await c.waitFor((m) => m.t === 'error')).toMatchObject({ code: 'no-session' });
    expect(table.state().round!.status).toBe('live');
  });

  it('입장 실패 후 남은 연결로 명령해도 no-session (실패한 resume가 세션을 남기지 않음)', async () => {
    const victim = table.seatOfRole('B');
    const { c, m } = await resumeAttempt(server, { roomId: table.roomId, seatId: victim.seatId, reconnectKey: 'nope' });
    extra.push(c);
    expect(m.code).toBe('bad-key');
    c.send({ t: 'command', envelope: { gameId: GAME_ID, roomId: table.roomId, commandId: newCommandId(), expectedVersion: table.version(), type: 'forfeit', payload: {} } });
    expect(await c.waitFor((x) => x.t === 'error')).toMatchObject({ code: 'no-session' });
    expect(table.state().round!.status).toBe('live');
  });

  it('다른 게임 id로 create/join/resume → unknown-game (게임별 네임스페이스)', async () => {
    const c = await SecClient.connect(server.url, 'ns');
    extra.push(c);
    for (const msg of [
      { t: 'create', reqId: 'n1', gameId: 'other-game', nickname: '누구' },
      { t: 'join', reqId: 'n2', gameId: 'Devils-Edit', roomCode: table.host.roomCode, nickname: '누구' },
      { t: 'resume', reqId: 'n3', gameId: 'devils-edit ', roomId: table.roomId, seatId: table.host.seatId, reconnectKey: table.host.key },
    ]) {
      c.send(msg);
      expect(await c.waitFor((m) => m.t === 'join-error' && m.reqId === msg.reqId)).toMatchObject({ code: 'unknown-game' });
    }
  });

  it('참고: 새 방 생성 직후 방장 seatId만으로는 아무 것도 할 수 없다(create 응답의 키만 소유권)', async () => {
    const s = new Seat('fresh', '새방장');
    await createRoom(server, s);
    const { c, m } = await resumeAttempt(server, { roomId: s.roomId, seatId: s.seatId, reconnectKey: s.roomCode });
    extra.push(c);
    expect(m.code).toBe('bad-key');
    await s.client.close();
  });
});
