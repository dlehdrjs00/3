/**
 * M4 동시성·중복·재접속(실제 엔진).
 *
 * - 두 좌석이 같은 expectedVersion으로 보내면 서버 커밋 순서대로 하나만 수락, 다른 하나 STALE_VERSION(무변경).
 *   in-process(순서 고정)와 실제 WebSocket 서버(Promise.all로 거의 동시에)에서 모두 확인.
 * - 같은 좌석 두 연결(resume 두 번) 동시 발송도 같은 규칙.
 * - 응답 유실 뒤 같은 commandId 재전송 → duplicate=true, 처음 outcome과 동일, 영수증 1개, 잔액 한 번만 변함.
 *   중복 확인이 버전 검사보다 먼저다(버전이 바뀐 뒤 재전송해도 STALE이 아니라 처음 영수증).
 * - 종료 직전 재접속(resume) → 같은 좌석·같은 남은 시간.
 * - 실제 분석기로 고정 시드 1만 건 무작위 명령(room-core.command): 매 명령 뒤 불변식, 끝에 원장 재생 = DB 잔액, 수락 영수증 합 = 원장.
 *
 * 4단계(ARCHITECTURE 9.1)로 1만 건 모델이 바뀐 곳:
 *  - S11: 같은 commandId로 다른 type → RoomError COMMAND_ID_REUSED(처음 결과를 돌려주지 않음, 저장·변경 없음).
 *    중복 재전송 분기의 type 뽑기(난수 소비)는 그대로 두고, 처음 type과 다르면 이 오류를 기대한다.
 *  - S9: 받은 사람이 숨긴 (요청자, 낱말)은 그 판 동안 숨김 유지 → 거두고 같은 낱말로 다시 내밀어도 숨김(다시 숨기기는 NO_SIGNAL).
 *  - S6: 방당 메시지 300개에 닿으면 send는 MESSAGE_LIMIT(버전 검사 뒤, 분석 앞).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RoomError, type CommandOutcome, type CommandResponse } from '../../packages/room-core/src/contracts.ts';
import {
  GAME_ID,
  MAX_MESSAGES_PER_ROOM,
  SESSION_MS,
  type AggregateReceipt,
  type Seat,
  type SendPayload,
  type SendReceipt,
  type SenseChoice,
  type WMView,
} from '../../packages/word-mass/src/contracts.ts';
import { analyze } from '../../packages/word-mass/src/analyzer/index.ts';
import { getDictDef } from '../../packages/word-mass/src/dict/registry.ts';
import { resolveChoices } from '../../packages/word-mass/src/dict/golden.ts';
import { applyMoves, checkMoves, initialBalances, sameMoves, type Balances } from '../../packages/word-mass/src/ledger/pure.ts';
import {
  BYPASS_REJECTED,
  FakeClock,
  WsClient,
  activeRoom,
  aggregateFromReceipts,
  badBalanceRows,
  cid,
  clientDraft,
  command,
  countRows,
  dbBalances,
  envOf,
  ledgerRows,
  makeRealHarness,
  mulberry32,
  realDict,
  replayLedger,
  roomState,
  roomVersion,
  sendText,
  settle,
  startRealServer,
  writeOut,
  wsLobby,
  wsSend,
  wsStart,
  type GoldenChoices,
  type RunningServer,
} from './helpers.ts';

const dict = realDict();
const ids = dict.movingIds;
const summary: Record<string, unknown> = { dictVersion: dict.version };
afterAll(() => {
  writeOut('m4-summary.json', summary);
});

// ===========================================================================
// 1. in-process: 같은 버전 두 좌석, 중복 재전송
// ===========================================================================

describe('M4 in-process(커밋 순서 고정)', () => {
  it('두 좌석이 같은 expectedVersion으로 보냄 → 먼저 커밋된 쪽만 수락, 나중은 STALE_VERSION(무변경)', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    const v = roomVersion(h.db, r.roomId);
    const first = sendText(h, r, 'A', '저녁 먹었어?', { version: v });
    expect(first.res.outcome.status).toBe('accepted');
    const before = roomState(h.db, r.roomId);
    const second = sendText(h, r, 'B', '사랑해', { version: v });
    expect(second.res.outcome.code).toBe('STALE_VERSION');
    expect(second.res.outcome.detail).toEqual({ expectedVersion: v, currentVersion: v + 1 });
    expect(roomState(h.db, r.roomId)).toBe(before);
    // 진 쪽은 최신 뷰를 받아 다시 검토할 수 있다
    expect((second.res.view as WMView).version).toBe(v + 1);
    expect((second.res.view as WMView).messages).toHaveLength(1);
    expect(sendText(h, r, 'B', '사랑해', { version: v + 1 }).res.outcome.status).toBe('accepted');
  });

  it('응답 유실 → 같은 commandId 재전송: duplicate, 처음 outcome 그대로, 영수증 1개, 잔액 한 번만(버전이 바뀐 뒤에도 STALE 아님)', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    const v = roomVersion(h.db, r.roomId);
    const id = cid('lost');
    const draft = clientDraft(dict, '조금만 더 기다려');
    const first = command(h, r, 'A', 'send', draft.payload, { version: v, commandId: id });
    expect(first.outcome.status).toBe('accepted');
    // 그 사이 상대가 보내 버전이 바뀜
    expect(sendText(h, r, 'B', '고마워').res.outcome.status).toBe('accepted');
    const after1 = roomState(h.db, r.roomId);
    for (let i = 0; i < 3; i++) {
      const again = command(h, r, 'A', 'send', draft.payload, { version: v, commandId: id });
      expect(again.duplicate).toBe(true);
      expect(again.outcome).toEqual(first.outcome);
      expect(again.version).toBe(v + 2);
      expect(roomState(h.db, r.roomId)).toBe(after1);
    }
    expect(h.db.prepare('SELECT COUNT(*) AS n FROM wm_messages WHERE command_id = ?').get(id)?.n).toBe(1);
    expect(h.db.prepare('SELECT COUNT(*) AS n FROM wm_ledger WHERE command_id = ?').get(id)?.n).toBe(2);
    expect(dbBalances(h.db, r.roomId)['조금']).toEqual({ A: 0, B: 2 });
    expect(dbBalances(h.db, r.roomId)['기다리다']).toEqual({ A: 0, B: 2 });
  });

  it('거절도 최종 결과: INSUFFICIENT였던 commandId는 잔액이 생긴 뒤 재전송해도 처음 거절 그대로(다시 하려면 새 commandId)', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    const id = cid('rej');
    const draft = clientDraft(dict, '사랑해, 진짜 사랑해');
    const first = command(h, r, 'A', 'send', draft.payload, { commandId: id });
    expect(first.outcome.code).toBe('INSUFFICIENT');
    expect(sendText(h, r, 'B', '사랑해').res.outcome.status).toBe('accepted');
    const again = command(h, r, 'A', 'send', draft.payload, { commandId: id });
    expect(again.duplicate).toBe(true);
    expect(again.outcome).toEqual(first.outcome);
    expect(command(h, r, 'A', 'send', draft.payload).outcome.status).toBe('accepted');
  });
});

// ===========================================================================
// 2. 실제 WebSocket 서버
// ===========================================================================

describe('M4 실제 WebSocket 서버', () => {
  const clock = new FakeClock();
  let server: RunningServer;
  beforeAll(async () => {
    server = await startRealServer({ clock, log: () => {} });
  });
  afterAll(async () => {
    await server.close();
  });

  it('두 좌석이 같은 버전으로 거의 동시에 보냄(20회) → 매번 정확히 하나만 수락, 진 쪽은 STALE_VERSION·무변경', async () => {
    const room = await wsLobby(server.port);
    await wsStart(room);
    const outcomes: string[] = [];
    for (let i = 0; i < 20; i++) {
      const v = room.c.A.version;
      expect(room.c.B.version).toBe(v);
      const balBefore = dbBalances(server.db, room.roomId);
      // 홀수 회차는 B가 먼저 보낸다(어느 쪽이든 서버에 먼저 커밋된 쪽이 이긴다)
      const [ra, rb] =
        i % 2 === 0
          ? await Promise.all([wsSend(room, 'A', '고마워', { version: v }), wsSend(room, 'B', '고마워', { version: v })])
          : await Promise.all([wsSend(room, 'B', '고마워', { version: v }), wsSend(room, 'A', '고마워', { version: v })]).then(([b, a]) => [a, b] as const);
      const res = [ra.res, rb.res];
      const win = res.filter((x) => x.outcome.status === 'accepted');
      const lose = res.filter((x) => x.outcome.status === 'rejected');
      expect(win).toHaveLength(1);
      expect(lose).toHaveLength(1);
      expect(lose[0].outcome.code).toBe('STALE_VERSION');
      expect(lose[0].outcome.versionAfter).toBe(v + 1);
      const winner: Seat = ra.res.outcome.status === 'accepted' ? 'A' : 'B';
      outcomes.push(winner);
      // [고맙다]는 이긴 쪽에서 한 번만 움직였다
      const after = dbBalances(server.db, room.roomId);
      const from = winner;
      const to: Seat = winner === 'A' ? 'B' : 'A';
      expect(after['고맙다'][from]).toBe(balBefore['고맙다'][from] - 1);
      expect(after['고맙다'][to]).toBe(balBefore['고맙다'][to] + 1);
      expect(badBalanceRows(server.db, room.roomId)).toBe(0);
      await settle(room, v + 1);
      // [고맙다]가 없는 쪽이 생기면 1:1로 되돌린다(다음 회차도 양쪽 모두 보낼 수 있게)
      const now = dbBalances(server.db, room.roomId)['고맙다'];
      if (now.A === 0 || now.B === 0) {
        const rich: Seat = now.A === 2 ? 'A' : 'B';
        const back = await wsSend(room, rich, '고마워');
        expect(back.res.outcome.status).toBe('accepted');
        await settle(room, back.res.version);
      }
    }
    expect(countRows(server.db, 'wm_messages', room.roomId)).toBe(Number(server.db.prepare("SELECT COUNT(*) AS n FROM core_commands WHERE room_id = ? AND type = 'send' AND outcome_json LIKE '%\"accepted\"%'").get(room.roomId)?.n));
    summary.wsTwoSeats = { rounds: 20, winners: outcomes.join(''), staleRejected: 20 };
    await Promise.all([room.c.A.close(), room.c.B.close()]);
  });

  it('같은 좌석 두 연결(resume 두 번) 동시 발송 → 하나만 수락, 다른 하나 STALE_VERSION', async () => {
    const room = await wsLobby(server.port);
    const v = await wsStart(room);
    const a2 = await WsClient.connect(server.port);
    const a3 = await WsClient.connect(server.port);
    const j2 = await a2.joinLike({ t: 'resume', gameId: GAME_ID, roomId: room.roomId, reconnectKey: room.keys.A });
    const j3 = await a3.joinLike({ t: 'resume', gameId: GAME_ID, roomId: room.roomId, reconnectKey: room.keys.A });
    expect([j2.seatId, j3.seatId]).toEqual(['A', 'A']);
    expect([j2.version, j3.version]).toEqual([v, v]);
    const before = dbBalances(server.db, room.roomId);
    const d2 = clientDraft(dict, '미안해');
    const d3 = clientDraft(dict, '미안해');
    const [r2, r3] = await Promise.all([
      a2.cmd(envOf(room.roomId, cid('tab2'), v, 'send', d2.payload)),
      a3.cmd(envOf(room.roomId, cid('tab3'), v, 'send', d3.payload)),
    ]);
    const st = [r2.outcome.status === 'accepted' ? 'ok' : r2.outcome.code, r3.outcome.status === 'accepted' ? 'ok' : r3.outcome.code].sort();
    expect(st).toEqual(['STALE_VERSION', 'ok']);
    expect(dbBalances(server.db, room.roomId)['미안']).toEqual({ A: before['미안'].A - 1, B: before['미안'].B + 1 });
    expect(countRows(server.db, 'wm_messages', room.roomId)).toBe(1);
    // 세 연결(원래 탭 포함) 모두 같은 최신 버전의 뷰를 받는다
    await Promise.all([room.c.A.waitVersion(v + 1), a2.waitVersion(v + 1), a3.waitVersion(v + 1), room.c.B.waitVersion(v + 1)]);
    summary.wsSameSeatTwoTabs = { results: st, messages: 1 };
    await Promise.all([room.c.A.close(), room.c.B.close(), a2.close(), a3.close()]);
  });

  it('응답 유실(명령 처리 뒤 연결 끊김) → resume 뒤 같은 commandId 재전송: duplicate, 처음 outcome, 영수증 1개, 버전이 바뀐 뒤에도 STALE 아님', async () => {
    const room = await wsLobby(server.port);
    const v = await wsStart(room);
    const id = cid('ws-lost');
    const draft = clientDraft(dict, '저녁 먹었어?');
    const env = envOf(room.roomId, id, v, 'send', draft.payload);
    // 보내고, 서버가 처리(결과 저장)한 것을 확인한 다음 응답을 읽지 않고 끊는다
    room.c.A.sendRaw(JSON.stringify({ t: 'cmd', reqId: 'lost-1', env }));
    const t0 = Date.now();
    while (!server.db.prepare('SELECT 1 AS x FROM core_commands WHERE command_id = ?').get(id)) {
      if (Date.now() - t0 > 3000) throw new Error('서버가 명령을 처리하지 않음');
      await new Promise((res) => setTimeout(res, 5));
    }
    await room.c.A.terminate();
    const stored = JSON.parse(String(server.db.prepare('SELECT outcome_json FROM core_commands WHERE command_id = ?').get(id)?.outcome_json)) as CommandOutcome;
    expect(stored.status).toBe('accepted');
    // 그 사이 상대가 보내 버전이 바뀐다
    await room.c.B.waitVersion(v + 1);
    const other = await wsSend(room, 'B', '응, 방금 먹었어');
    expect(other.res.outcome.status).toBe('accepted');
    const stateAfter = roomState(server.db, room.roomId);
    // 재접속(resume) 뒤 같은 commandId·같은 옛 버전으로 재전송
    const a2 = await WsClient.connect(server.port);
    const j = await a2.joinLike({ t: 'resume', gameId: GAME_ID, roomId: room.roomId, reconnectKey: room.keys.A });
    expect(j.seatId).toBe('A');
    const again = await a2.cmd(env);
    expect(again.duplicate).toBe(true);
    expect(again.outcome).toEqual(stored);
    expect(again.version).toBe(v + 2);
    expect(roomState(server.db, room.roomId)).toBe(stateAfter);
    expect(server.db.prepare('SELECT COUNT(*) AS n FROM wm_messages WHERE command_id = ?').get(id)?.n).toBe(1);
    expect(server.db.prepare('SELECT COUNT(*) AS n FROM wm_ledger WHERE command_id = ?').get(id)?.n).toBe(2);
    expect(dbBalances(server.db, room.roomId)['저녁']).toEqual({ A: 0, B: 2 });
    expect(dbBalances(server.db, room.roomId)['먹다']).toEqual({ A: 1, B: 1 });
    summary.wsLostResponse = { duplicate: true, receipts: 1, ledgerRows: 2, versionAtResend: again.version, originalVersion: v };
    await Promise.all([a2.close(), room.c.B.close()]);
  });
});

describe('M4 종료 직전 재접속(실제 WebSocket 서버, 전용 시계)', () => {
  const clock = new FakeClock();
  let server: RunningServer;
  beforeAll(async () => {
    server = await startRealServer({ clock, log: () => {} });
  });
  afterAll(async () => {
    await server.close();
  });

  it('남은 3초에 끊고 resume → 같은 좌석·같은 endsAt·같은 남은 시간, 그 자리에서 보내기 수락, 20분이 지나면 ROOM_CLOSED', async () => {
    const room = await wsLobby(server.port);
    await wsStart(room);
    const v0 = room.c.A.view as WMView;
    const endsAt = v0.endsAt as number;
    expect(endsAt - (v0.startedAt as number)).toBe(SESSION_MS);
    clock.advance(SESSION_MS - 3000);
    await room.c.A.terminate();
    await room.c.B.waitView((v) => v.seats.A.connected === false);
    const a2 = await WsClient.connect(server.port);
    const j = await a2.joinLike({ t: 'resume', gameId: GAME_ID, roomId: room.roomId, reconnectKey: room.keys.A });
    const view = j.view as WMView;
    expect(j.seatId).toBe('A');
    expect(view.you).toBe('A');
    expect(view.phase).toBe('active');
    expect(view.endsAt).toBe(endsAt);
    expect(view.serverNow).toBe(clock.t);
    expect((view.endsAt as number) - view.serverNow).toBe(3000);
    await room.c.B.waitView((v) => v.seats.A.connected === true);
    const send = await a2.cmd(envOf(room.roomId, cid('late'), j.version, 'send', clientDraft(dict, '고마워').payload));
    expect(send.outcome.status).toBe('accepted');
    clock.advance(3000);
    const closed = await a2.cmd(envOf(room.roomId, cid('late2'), send.version, 'send', clientDraft(dict, '미안해').payload));
    expect(closed.outcome.code).toBe('ROOM_CLOSED');
    summary.resumeNearEnd = { remainingMsAfterResume: (view.endsAt as number) - view.serverNow, sameSeat: j.seatId, sendAtRemaining3s: 'accepted', sendAtEnd: 'ROOM_CLOSED' };
    await Promise.all([a2.close(), room.c.B.close()]);
  });
});

// ===========================================================================
// 3. 고정 시드 1만 건(실제 분석기)
// ===========================================================================

const SEED = 20261130;
// 4단계: 방당 메시지 상한(300, S6)이 생겨 방 5개 × 2000건이면 방마다 뒤쪽 send가 대부분 MESSAGE_LIMIT가 된다.
// 1만 건의 섞임(수락·부족·분석 오류…)을 유지하려고 방 10개 × 1000건으로 나눈다(방마다 수락 send 약 200개).
// 상한 자체는 review.test.ts·m5에서 따로 고정한다.
const ROUNDS = 10;
const STEPS_PER_ROUND = 1000;

interface PoolItem {
  text: string;
  choices?: GoldenChoices;
  hint?: string;
}

function pools() {
  const def = getDictDef(dict.version);
  const examples: PoolItem[] = def.moving.flatMap((lx) => lx.examples.map((text) => ({ text, hint: lx.id })));
  const golden: PoolItem[] = def.cards.flatMap((c) => c.golden.map((g) => ({ text: g.text, choices: g.choices })));
  const free: PoolItem[] = ['응', 'ㅋㅋ', 'ㅎㅎ', 'ㅠㅠ', '그런 거 아니야', '4랑 해', '486', '진짜?', '지금 어디야?', '나도', '그래서?', '응, 그래'].map((text) => ({ text }));
  const reject: PoolItem[] = [...BYPASS_REJECTED, 'ㅅㄹㅎ', 'saranghae', '사랑해\u2661', '사랑햏', 'love you', '사랑해 \u{1F600}'].map((text) => ({ text }));
  const homograph: PoolItem[] = ['사과', '사과 먹자', '사과가 좋아', '사과를 줘', '꺼져', '불이 꺼졌어', '그냥 꺼져', '불이 꺼질까?'].map((text) => ({ text }));
  for (const f of free) {
    const a = analyze(f.text, dict);
    if (!a.ok || a.moves.length) throw new Error(`무료 문장이 아님: ${f.text}`);
  }
  for (const x of reject) if (analyze(x.text, dict).errors.length === 0) throw new Error(`거절 문장이 아님: ${x.text}`);
  for (const x of homograph) if (analyze(x.text, dict).pendingSenses.length === 0) throw new Error(`동형어 문장이 아님: ${x.text}`);
  return { examples, golden, free, reject, homograph };
}

describe('M4 고정 시드 1만 건 무작위 명령(실제 분석기·실제 사전·실제 어댑터·room-core.command)', () => {
  it(`시드 ${SEED}, ${ROUNDS}방 × ${STEPS_PER_ROUND}건: 매 명령 뒤 합계 2·음수 없음·모델 일치, 끝에 원장 재생 = DB 잔액, 영수증 합 = 원장, 집계 = 독립 계산`, () => {
    const t0 = performance.now();
    const rng = mulberry32(SEED);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
    const P = pools();
    const h = makeRealHarness();
    const tally: Record<string, number> = {};
    const mix: Record<string, number> = {};
    const bump = (o: Record<string, number>, k: string) => {
      o[k] = (o[k] ?? 0) + 1;
    };
    const qLight = h.db.prepare(
      `SELECT (SELECT version FROM core_rooms WHERE room_id = ?1) AS v,
              (SELECT group_concat(lexeme_id || ':' || a || ':' || b, ',') FROM (SELECT lexeme_id, a, b FROM wm_balances WHERE room_id = ?1 ORDER BY lexeme_id)) AS bal,
              (SELECT COUNT(*) FROM wm_messages WHERE room_id = ?1) AS msgs,
              (SELECT COUNT(*) FROM wm_ledger WHERE room_id = ?1) AS led,
              (SELECT group_concat(seat || lexeme_id || hidden, ',') FROM wm_signals WHERE room_id = ?1) AS sig`,
    );
    const light = (roomId: string): string => JSON.stringify(qLight.get(roomId));
    const qCount = h.db.prepare('SELECT COUNT(*) AS n FROM wm_balances WHERE room_id = ?');
    let invariantChecks = 0;
    let fullChecks = 0;
    const roundStats: Array<Record<string, number>> = [];

    for (let round = 0; round < ROUNDS; round++) {
      const r = activeRoom(h);
      let modelBal: Balances = initialBalances(ids);
      let modelVersion = roomVersion(h.db, r.roomId);
      const receipts: SendReceipt[] = [];
      const receiptCmd = new Map<number, string>();
      const messages: Array<{ seq: number; from: Seat }> = [];
      const signals: Record<Seat, { lexemeId: string; hidden: boolean } | null> = { A: null, B: null };
      /** S9: 받은 사람이 숨긴 (요청자 좌석 + 낱말) */
      const hiddenPairs = new Set<string>();
      const history: Array<{ seat: Seat; commandId: string; outcome: CommandOutcome }> = [];

      const checkInvariant = (rd: number, st: number): void => {
        if (badBalanceRows(h.db, r.roomId) !== 0) throw new Error(`불변식 위반: 라운드 ${rd} 단계 ${st}`);
        if (Number(qCount.get(r.roomId)?.n) !== ids.length) throw new Error('잔액 행 수 변화');
        invariantChecks += 1;
        // 250건마다 155개 전체 잔액·메시지 수를 모델과 비교
        if (st % 250 === 249) {
          const db = dbBalances(h.db, r.roomId);
          for (const id of ids) expect(db[id], `라운드 ${rd} 단계 ${st} ${id}`).toEqual({ A: modelBal.A[id], B: modelBal.B[id] });
          expect(countRows(h.db, 'wm_messages', r.roomId)).toBe(messages.length);
          fullChecks += 1;
        }
      };

      for (let step = 0; step < STEPS_PER_ROUND; step++) {
        h.clock.advance(20);
        const seat: Seat = rng() < 0.5 ? 'A' : 'B';
        const other: Seat = seat === 'A' ? 'B' : 'A';
        const commandId = `fz${round}-${step}`;
        const stale = rng() < 0.1;
        const ev = stale ? modelVersion - 1 - Math.floor(rng() * 3) : modelVersion;
        const roll = rng();
        let type: string;
        let payload: unknown;
        let expectCode: string; // 'ok' 또는 거절 코드
        let bumps = false;
        let onAccept: (o: CommandOutcome) => void = () => {};

        if (roll < 0.5) {
          // ---------------- send ----------------
          type = 'send';
          const kind = rng();
          let item: PoolItem;
          let src: string;
          if (kind < 0.36) [item, src] = [pick(P.examples), '사전 예문'];
          else if (kind < 0.56) [item, src] = [pick(P.golden), '골든 턴'];
          else if (kind < 0.68) [item, src] = [pick(P.free), '무료 문장'];
          else if (kind < 0.82) [item, src] = [pick(P.reject), '거절 문장'];
          else [item, src] = [pick(P.homograph), '동형어'];
          let text = item.text;
          const deco = rng();
          if (deco < 0.05) text = text.normalize('NFD');
          else if (deco < 0.1 && text.length > 1) text = `${text.slice(0, 1)}\u200B${text.slice(1)}`;
          // 뜻 선택: 골든은 정해진 choices, 그 밖의 동형어는 대개 맞게 고르고 가끔 고르지 않거나 틀리게 고른다
          const base = analyze(text, dict);
          let choices: SenseChoice[] = [];
          let senseMode = 'none';
          if (base.pendingSenses.length > 0) {
            if (item.choices) {
              choices = resolveChoices(base, item.choices);
              senseMode = 'golden';
            } else {
              const m = rng();
              if (m < 0.7) {
                senseMode = 'valid';
                choices = base.pendingSenses.map((p) => {
                  const ids2 = p.candidates.map((c) => c.lexemeId);
                  const id = item.hint && ids2.includes(item.hint) ? item.hint : pick(ids2);
                  return { start: p.start, end: p.end, surface: p.surface, lexemeId: id };
                });
              } else if (m < 0.85) {
                senseMode = 'missing';
              } else {
                senseMode = 'invalid';
                const p = base.pendingSenses[0];
                choices = [{ start: p.start, end: p.end, surface: p.surface, lexemeId: '사랑' }];
              }
            }
          }
          const a = choices.length ? analyze(text, dict, { choices }) : base;
          const preview = { canonical: a.canonical, moves: a.moves.map((m) => ({ ...m })) };
          let tampered = false;
          if (rng() < 0.06) {
            tampered = true;
            preview.moves = preview.moves.length > 0 ? preview.moves.slice(1) : [{ lexemeId: pick(ids), count: 1 }];
          }
          payload = { text, choices, preview } satisfies SendPayload;
          bump(mix, `send:${src}${senseMode !== 'none' ? `:뜻 ${senseMode}` : ''}${tampered ? ':미리보기 조작' : ''}${stale ? ':stale' : ''}`);
          if (ev !== modelVersion) expectCode = 'STALE_VERSION';
          else if (messages.length >= MAX_MESSAGES_PER_ROOM) expectCode = 'MESSAGE_LIMIT';
          else if (a.errors.length > 0) expectCode = a.errors.every((e) => e.code === 'EMPTY') ? 'EMPTY_MESSAGE' : 'ANALYSIS_ERROR';
          else if (a.invalidChoices.length > 0) expectCode = 'SENSE_INVALID';
          else if (a.pendingSenses.length > 0) expectCode = 'SENSE_REQUIRED';
          else if (!sameMoves(a.moves, preview.moves)) expectCode = 'PREVIEW_MISMATCH';
          else if (!checkMoves(modelBal, seat, a.moves).ok) expectCode = 'INSUFFICIENT';
          else {
            expectCode = 'ok';
            bumps = true;
            const moves = a.moves;
            onAccept = (o) => {
              const rc = o.receipt as SendReceipt;
              expect(rc.moves).toEqual(moves);
              expect(rc.seq).toBe(messages.length + 1);
              expect(rc.from).toBe(seat);
              modelBal = applyMoves(modelBal, seat, moves);
              for (const m of moves) expect(rc.after[m.lexemeId]).toEqual({ A: modelBal.A[m.lexemeId], B: modelBal.B[m.lexemeId] });
              receipts.push(rc);
              receiptCmd.set(rc.seq, commandId);
              messages.push({ seq: rc.seq, from: seat });
            };
          }
        } else if (roll < 0.64 && history.length > 0) {
          // ---------------- 중복 commandId 재전송(다른 내용·다른 버전이어도 처음 결과) ----------------
          const prev = history[Math.floor(rng() * history.length)];
          bump(mix, 'duplicate');
          const before = light(r.roomId);
          const dupEnv = {
            gameId: GAME_ID,
            roomId: r.roomId,
            commandId: prev.commandId,
            expectedVersion: modelVersion - Math.floor(rng() * 6),
            type: pick(['send', 'signal', 'end', 'ack', prev.outcome.type]),
            payload: { text: '사랑해, 진짜 사랑해', choices: [], preview: { canonical: '', moves: [] }, seq: 1, lexemeId: '사랑' },
          };
          if (dupEnv.type !== prev.outcome.type) {
            // S11: 다른 type으로 같은 commandId 재사용 → COMMAND_ID_REUSED, 저장·변경 없음
            let code = '';
            try {
              h.core.command(r[prev.seat], dupEnv);
            } catch (e) {
              expect(e).toBeInstanceOf(RoomError);
              code = (e as RoomError).code;
            }
            expect(code).toBe('COMMAND_ID_REUSED');
            expect(light(r.roomId)).toBe(before);
            bump(tally, 'duplicate:COMMAND_ID_REUSED');
            checkInvariant(round, step);
            continue;
          }
          const res = h.core.command(r[prev.seat], dupEnv);
          expect(res.duplicate).toBe(true);
          expect(res.outcome).toEqual(prev.outcome);
          expect(res.version).toBe(modelVersion);
          expect(light(r.roomId)).toBe(before);
          bump(tally, 'duplicate');
          checkInvariant(round, step);
          continue;
        } else if (roll < 0.76) {
          type = 'ack';
          const seq = 1 + Math.floor(rng() * (messages.length + 2));
          payload = { seq };
          bump(mix, 'ack');
          const msg = messages.find((m) => m.seq === seq);
          expectCode = msg && msg.from === other ? 'ok' : 'UNKNOWN_SEQ';
        } else if (roll < 0.86) {
          type = 'signal';
          const known = rng() < 0.92;
          const lexemeId = known ? pick(ids) : '없는말';
          payload = { lexemeId };
          bump(mix, 'signal');
          if (!known) expectCode = 'UNKNOWN_LEXEME';
          else if (signals[seat]) expectCode = 'SIGNAL_ACTIVE';
          else {
            expectCode = 'ok';
            onAccept = () => {
              // S9: 이 판에서 상대가 이미 숨긴 낱말이면 숨긴 채로 내밀어진다
              signals[seat] = { lexemeId, hidden: hiddenPairs.has(seat + lexemeId) };
            };
          }
        } else if (roll < 0.92) {
          type = 'withdrawSignal';
          payload = {};
          bump(mix, 'withdrawSignal');
          if (!signals[seat]) expectCode = 'NO_SIGNAL';
          else {
            expectCode = 'ok';
            onAccept = () => {
              signals[seat] = null;
            };
          }
        } else if (roll < 0.97) {
          type = 'hideSignal';
          payload = {};
          bump(mix, 'hideSignal');
          const theirs = signals[other];
          if (!theirs || theirs.hidden) expectCode = 'NO_SIGNAL';
          else {
            expectCode = 'ok';
            onAccept = () => {
              theirs.hidden = true;
              hiddenPairs.add(other + theirs.lexemeId);
            };
          }
        } else {
          type = rng() < 0.5 ? 'ready' : 'selectCard';
          payload = type === 'ready' ? { ready: true } : { cardId: 'last-train' };
          bump(mix, type);
          expectCode = ev !== modelVersion ? 'STALE_VERSION' : 'NOT_LOBBY';
        }

        const before = expectCode === 'ok' ? '' : light(r.roomId);
        const res: CommandResponse = h.core.command(r[seat], { gameId: GAME_ID, roomId: r.roomId, commandId, expectedVersion: ev, type, payload });
        expect(res.duplicate).toBe(false);
        const got = res.outcome.status === 'accepted' ? 'ok' : String(res.outcome.code);
        if (got !== expectCode) throw new Error(`라운드 ${round} 단계 ${step} ${type}: 기대 ${expectCode}, 실제 ${got} ${JSON.stringify(payload)}`);
        if (res.outcome.status === 'accepted') {
          onAccept(res.outcome);
          if (bumps) modelVersion += 1;
        } else {
          expect(light(r.roomId)).toBe(before);
        }
        expect(res.version).toBe(modelVersion);
        expect(res.outcome.versionAfter).toBe(modelVersion);
        history.push({ seat, commandId, outcome: res.outcome });
        bump(tally, `${type}:${got}`);

        // 매 명령 뒤 불변식(합계 2, 음수 없음, 행 수 그대로)
        checkInvariant(round, step);
      }

      // ---- 끝: 원장 재생 = DB 잔액, 수락 영수증 합 = 원장 ----
      const rows = ledgerRows(h.db, r.roomId);
      const replayed = replayLedger(ids, rows);
      expect(replayed).toEqual(dbBalances(h.db, r.roomId));
      for (const id of ids) expect(replayed[id]).toEqual({ A: modelBal.A[id], B: modelBal.B[id] });
      const bySeq = new Map<number, typeof rows>();
      for (const row of rows) bySeq.set(row.seq, [...(bySeq.get(row.seq) ?? []), row]);
      const movingReceipts = receipts.filter((rc) => rc.moves.length > 0);
      expect([...bySeq.keys()].sort((x, y) => x - y)).toEqual(movingReceipts.map((rc) => rc.seq));
      for (const rc of movingReceipts) {
        const rr = bySeq.get(rc.seq)!;
        expect(rr.map((x) => ({ lexemeId: x.lexemeId, count: x.count }))).toEqual(rc.moves);
        for (const x of rr) {
          expect(x.from).toBe(rc.from);
          expect(x.to).toBe(rc.to);
          expect(x.commandId).toBe(receiptCmd.get(rc.seq));
          expect(x.dictVersion).toBe(dict.version);
        }
      }
      const sumReceipts = receipts.reduce((s, rc) => s + rc.moves.reduce((t, m) => t + m.count, 0), 0);
      const sumLedger = rows.reduce((s, x) => s + x.count, 0);
      expect(sumReceipts).toBe(sumLedger);
      expect(countRows(h.db, 'wm_messages', r.roomId)).toBe(receipts.length);

      // ---- 종료 → 집계 = 독립 계산 ----
      const end = command(h, r, 'A', 'end', {}, { version: 0 });
      expect(end.outcome.status).toBe('accepted');
      const agg = (h.core.view(GAME_ID, r.roomId, 'B') as WMView).ended?.receipt as AggregateReceipt;
      const ind = aggregateFromReceipts(receipts);
      expect(agg.lines.map(({ headword: _h, senseLabel: _s, ...rest }) => rest)).toEqual(ind.lines);
      expect(agg.oneWay).toEqual(ind.oneWay);
      expect(agg.totalMoved).toEqual(ind.totalMoved);
      expect(agg.messageCount).toEqual(ind.messageCount);
      for (const t of ['wm_messages', 'wm_ledger', 'wm_signals', 'wm_balances']) expect(countRows(h.db, t, r.roomId)).toBe(0);
      roundStats.push({
        round,
        acceptedSends: receipts.length,
        ledgerRows: rows.length,
        movedTotal: sumLedger,
        aggregateLines: agg.lines.length,
        finalVersion: modelVersion,
      });
    }

    const total = Object.values(tally).reduce((s, n) => s + n, 0);
    expect(total).toBe(ROUNDS * STEPS_PER_ROUND);
    // 섞임 확인(각 종류가 충분히 나왔는가)
    expect(tally['send:ok']).toBeGreaterThan(1000);
    expect(tally['send:INSUFFICIENT']).toBeGreaterThan(200);
    expect(tally['send:STALE_VERSION']).toBeGreaterThan(200);
    expect(tally['send:ANALYSIS_ERROR']).toBeGreaterThan(300);
    expect(tally['send:SENSE_REQUIRED']).toBeGreaterThan(20);
    expect(tally['send:SENSE_INVALID']).toBeGreaterThan(20);
    expect(tally['send:PREVIEW_MISMATCH']).toBeGreaterThan(50);
    expect(tally.duplicate).toBeGreaterThan(200);
    expect(tally['duplicate:COMMAND_ID_REUSED']).toBeGreaterThan(200);
    expect(tally.duplicate + tally['duplicate:COMMAND_ID_REUSED']).toBeGreaterThan(1000);
    expect(tally['ack:ok']).toBeGreaterThan(100);
    expect(tally['signal:ok']).toBeGreaterThan(100);
    expect(invariantChecks).toBe(ROUNDS * STEPS_PER_ROUND);
    expect(fullChecks).toBe(ROUNDS * (STEPS_PER_ROUND / 250));
    summary.fuzz = {
      seed: SEED,
      rounds: ROUNDS,
      stepsPerRound: STEPS_PER_ROUND,
      total,
      invariantChecks,
      fullChecks,
      outcomes: Object.fromEntries(Object.entries(tally).sort()),
      commandMix: Object.fromEntries(Object.entries(mix).sort()),
      roundStats,
      ms: Math.round(performance.now() - t0),
    };
  });
});
