/**
 * M6 카드 3종 골든 대화(각 16 수락 턴 + giveup·rephrase)를 실제 WebSocket 서버로 입력부터 영수증까지 재생하고,
 * 처음 온 두 사람의 2회차(1회차 종료 → rematchOf 새 판 → 빈 이력·모든 표제어 1:1 → 같은 골든 다시 통과)를 확인한다.
 *
 * - 입력: DictDef.cards[*].golden(사전 데이터 그대로). 뜻 선택이 필요한 턴은 golden의 choices로 고른다(클라이언트와 같은 모듈).
 * - giveup 턴은 INSUFFICIENT로 거절(무변경)되고, 이어진 rephrase 턴이 수락된다.
 * - 의미를 바꿔 쓴 순간·부족해서 포기한 순간을 <os.tmpdir()>/wm-acceptance/golden-moments.json 으로 기록한다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  GAME_ID,
  type CardId,
  type GoldenTurn,
  type SendReceipt,
  type Shortage,
  type WMView,
} from '../../packages/word-mass/src/contracts.ts';
import { getDictDef } from '../../packages/word-mass/src/dict/registry.ts';
import {
  FakeClock,
  WsClient,
  badBalanceRows,
  countRows,
  dbBalances,
  envOf,
  initialMap,
  realDict,
  replayLedger,
  ledgerRows,
  roomState,
  settle,
  startRealServer,
  writeOut,
  wsLobby,
  wsSend,
  wsStart,
  type RunningServer,
  type WsRoom,
} from './helpers.ts';

const dict = realDict();
const ids = dict.movingIds;
const def = getDictDef(dict.version);

interface MomentRecord {
  index: number;
  seat: 'A' | 'B';
  moment: 'giveup' | 'rephrase';
  text: string;
  note?: string;
  status: 'accepted' | 'rejected';
  code?: string;
  shortages?: Shortage[];
  moves?: SendReceipt['moves'];
  after?: SendReceipt['after'];
  serverVersion: number;
}

interface CardRun {
  cardId: CardId;
  round: 1 | 2;
  roomId: string;
  acceptedCount: number;
  acceptedSeats: string;
  rejected: Array<{ index: number; code: string }>;
  moments: MomentRecord[];
  turns: Array<{ index: number; seat: 'A' | 'B'; status: string; moves?: SendReceipt['moves'] }>;
  finalNonInitial: Record<string, string>;
  ms: number;
}

const runs: CardRun[] = [];
let outPath = '';
afterAll(() => {
  outPath = writeOut('golden-moments.json', {
    note: '자동 인수 테스트 M6(tests/acceptance/m6-golden.test.ts)가 실제 WebSocket 서버로 재생한 결과. 원문은 사전에 들어 있는 골든 대화 예문뿐이다.',
    dictVersion: dict.version,
    generatedBy: 'npx vitest run tests/acceptance',
    runs,
  });
  writeOut('m6-summary.json', {
    outPath,
    runs: runs.map((r) => ({
      cardId: r.cardId,
      round: r.round,
      accepted: r.acceptedCount,
      rejected: r.rejected,
      moments: r.moments.map((m) => `${m.index}:${m.moment}:${m.status}${m.code ? `(${m.code})` : ''}`),
      ms: r.ms,
    })),
  });
});

async function playGolden(server: RunningServer, room: WsRoom, cardId: CardId, round: 1 | 2, golden: readonly GoldenTurn[]): Promise<CardRun> {
  const t0 = performance.now();
  const run: CardRun = { cardId, round, roomId: room.roomId, acceptedCount: 0, acceptedSeats: '', rejected: [], moments: [], turns: [], finalNonInitial: {}, ms: 0 };
  const receipts: SendReceipt[] = [];
  for (const [index, turn] of golden.entries()) {
    const before = roomState(server.db, room.roomId);
    const { draft, res } = await wsSend(room, turn.seat, turn.text, { choices: turn.choices });
    // 화면 분석은 보낼 수 있는 상태(오류·뜻 미선택 없음)여야 한다 — 거절 기대 턴도 분석 자체는 통과(잔액만 부족)
    expect(draft.analysis.ok, `${cardId} #${index}`).toBe(true);
    if (turn.choices) expect(draft.payload.choices.length, `${cardId} #${index} 뜻 선택`).toBeGreaterThan(0);
    const status = res.outcome.status;
    if (turn.expectReject) {
      expect(status, `${cardId} #${index}`).toBe('rejected');
      expect(res.outcome.code, `${cardId} #${index}`).toBe(turn.expectReject);
      expect(roomState(server.db, room.roomId), `${cardId} #${index} 무변경`).toBe(before);
      run.rejected.push({ index, code: String(res.outcome.code) });
    } else {
      expect(status, `${cardId} #${index} ${res.outcome.code ?? ''}`).toBe('accepted');
      const rc = res.outcome.receipt as SendReceipt;
      expect(rc.moves, `${cardId} #${index}`).toEqual(draft.payload.preview.moves);
      receipts.push(rc);
      run.acceptedCount += 1;
      run.acceptedSeats += turn.seat;
      await settle(room, res.version);
    }
    expect(badBalanceRows(server.db, room.roomId)).toBe(0);
    run.turns.push({ index, seat: turn.seat, status: status === 'accepted' ? 'accepted' : String(res.outcome.code), moves: status === 'accepted' ? (res.outcome.receipt as SendReceipt).moves : draft.analysis.moves });
    if (turn.moment) {
      const rec: MomentRecord = {
        index,
        seat: turn.seat,
        moment: turn.moment,
        text: turn.text,
        status,
        serverVersion: res.version,
      };
      if (turn.note) rec.note = turn.note;
      if (status === 'accepted') {
        rec.moves = (res.outcome.receipt as SendReceipt).moves;
        rec.after = (res.outcome.receipt as SendReceipt).after;
      } else {
        rec.code = String(res.outcome.code);
        rec.shortages = (res.outcome.detail as { shortages: Shortage[] }).shortages;
      }
      run.moments.push(rec);
    }
  }
  // 서버 잔액 = 원장 재생 = 영수증으로 다시 계산한 잔액
  const db = dbBalances(server.db, room.roomId);
  expect(replayLedger(ids, ledgerRows(server.db, room.roomId))).toEqual(db);
  const fromReceipts = initialMap(ids);
  for (const rc of receipts) {
    for (const m of rc.moves) {
      fromReceipts[m.lexemeId][rc.from] -= m.count;
      fromReceipts[m.lexemeId][rc.to] += m.count;
    }
  }
  expect(db).toEqual(fromReceipts);
  // 양쪽 화면 주머니 = 서버
  const va = room.c.A.view as WMView;
  const vb = room.c.B.view as WMView;
  for (const id of ids) {
    expect(va.pockets.mine[id]).toBe(db[id].A);
    expect(vb.pockets.mine[id]).toBe(db[id].B);
  }
  run.finalNonInitial = Object.fromEntries(Object.entries(db).filter(([, b]) => b.A !== 1).map(([id, b]) => [id, `${b.A}:${b.B}`]));
  run.ms = Math.round(performance.now() - t0);
  return run;
}

describe('M6 카드 3종 골든 대화 + 2회차(실제 WebSocket 서버)', () => {
  const clock = new FakeClock();
  let server: RunningServer;
  beforeAll(async () => {
    server = await startRealServer({ clock, log: () => {} });
  });
  afterAll(async () => {
    await server.close();
  });

  it('카드 데이터: 3종, 각 16 수락 턴(A부터 번갈아) + giveup(INSUFFICIENT)·rephrase 한 쌍', () => {
    expect(def.cards.map((c) => c.id)).toEqual(['last-train', 'apology-night', 'free-talk']);
    for (const c of def.cards) {
      expect(c.golden.filter((t) => !t.expectReject)).toHaveLength(16);
      expect(c.golden.filter((t) => t.moment === 'giveup').map((t) => t.expectReject)).toEqual(['INSUFFICIENT']);
      const gi = c.golden.findIndex((t) => t.moment === 'giveup');
      expect(c.golden[gi + 1].moment).toBe('rephrase');
      expect(c.golden[gi + 1].seat).toBe(c.golden[gi].seat);
    }
  });

  for (const card of def.cards) {
    it(`${card.id}: 1회차 골든 → 끝내기 → rematchOf 새 판(빈 이력·모두 1:1) → 2회차 골든도 통과`, async () => {
      // ---- 1회차 ----
      const room = await wsLobby(server.port, { cardId: card.id });
      expect((room.c.A.view as WMView).cardId).toBe(card.id);
      await wsStart(room);
      const r1 = await playGolden(server, room, card.id, 1, card.golden);
      expect(r1.acceptedCount).toBe(16);
      expect(r1.acceptedSeats).toBe('AB'.repeat(8));
      expect(r1.rejected).toEqual([{ index: card.golden.findIndex((t) => t.expectReject), code: 'INSUFFICIENT' }]);
      const giveup = r1.moments.find((m) => m.moment === 'giveup')!;
      const rephrase = r1.moments.find((m) => m.moment === 'rephrase')!;
      expect(giveup.status).toBe('rejected');
      expect(giveup.shortages?.length).toBeGreaterThan(0);
      expect(rephrase.status).toBe('accepted');
      expect(rephrase.index).toBe(giveup.index + 1);
      runs.push(r1);

      // ---- 끝내기(A) → 상대 뷰 ended ----
      const end = await room.c.A.cmd(envOf(room.roomId, `end-${card.id}`, 0, 'end', {}));
      expect(end.outcome.status).toBe('accepted');
      const bEnded = (await room.c.B.waitView((v) => v.phase === 'ended')).view as WMView;
      expect(bEnded.ended?.receipt.messageCount).toEqual({ A: 8, B: 8 });
      expect(countRows(server.db, 'wm_messages', room.roomId)).toBe(0);

      // ---- 새 판: A가 rematchOf로 만든다 → B 뷰에 코드 → B 입장 ----
      const nr = await room.c.A.joinLike({ t: 'create', gameId: GAME_ID, options: { rematchOf: room.roomId } });
      const newView = nr.view as WMView;
      expect(nr.roomId).not.toBe(room.roomId);
      expect(newView.cardId).toBe(card.id);
      const bSees = (await room.c.B.waitView((v) => v.ended?.rematchCode === newView.code)).view as WMView;
      expect(bSees.ended?.rematchCode).toBe(newView.code);
      const jb = await room.c.B.joinLike({ t: 'join', gameId: GAME_ID, code: bSees.ended?.rematchCode });
      expect(jb.seatId).toBe('B');
      const room2: WsRoom = { roomId: nr.roomId, code: newView.code, keys: { A: nr.reconnectKey, B: jb.reconnectKey }, c: room.c };
      await room2.c.A.waitVersion(jb.version);

      // 빈 이력·새 지급(1:1)
      const v2 = room2.c.B.view as WMView;
      expect(v2.phase).toBe('lobby');
      expect(v2.messages).toEqual([]);
      for (const id of ids) {
        expect(v2.pockets.mine[id]).toBe(1);
        expect(v2.pockets.theirs[id]).toBe(1);
      }
      expect(dbBalances(server.db, room2.roomId)).toEqual(initialMap(ids));
      expect(countRows(server.db, 'wm_ledger', room2.roomId)).toBe(0);
      expect(countRows(server.db, 'wm_messages', room2.roomId)).toBe(0);
      expect(countRows(server.db, 'core_commands', room2.roomId)).toBe(0);

      // ---- 2회차 ----
      await wsStart(room2);
      const r2 = await playGolden(server, room2, card.id, 2, card.golden);
      expect(r2.acceptedCount).toBe(16);
      expect(r2.rejected).toEqual(r1.rejected);
      expect(r2.turns).toEqual(r1.turns);
      expect(r2.finalNonInitial).toEqual(r1.finalNonInitial);
      runs.push(r2);
      await Promise.all([room.c.A.close(), room.c.B.close()]);
    });
  }

  it('같은 끝난 방에서 새 판을 또 열면 REMATCH_EXISTS(코드 안내), 앉아 있지 않은 연결은 REMATCH_FORBIDDEN', async () => {
    const room = await wsLobby(server.port);
    await wsStart(room);
    await room.c.A.cmd(envOf(room.roomId, 'end-x', 0, 'end', {}));
    await room.c.B.waitView((v) => v.phase === 'ended');
    const outsider = await WsClient.connect(server.port);
    expect(await outsider.request({ t: 'create', gameId: GAME_ID, options: { rematchOf: room.roomId } })).toMatchObject({ t: 'error', code: 'REMATCH_FORBIDDEN' });
    const nr = await room.c.A.joinLike({ t: 'create', gameId: GAME_ID, options: { rematchOf: room.roomId } });
    const again = await room.c.B.request({ t: 'create', gameId: GAME_ID, options: { rematchOf: room.roomId } });
    expect(again).toMatchObject({ t: 'error', code: 'REMATCH_EXISTS' });
    expect(JSON.stringify(again)).toContain((nr.view as WMView).code);
    await Promise.all([room.c.A.close(), room.c.B.close(), outsider.close()]);
  });
});
