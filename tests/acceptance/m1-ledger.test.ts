/**
 * M1 기준 대화(ARCHITECTURE 6장 표·3.5 표) — 실제 분석기·실제 사전(wm-dict-1.1)·실제 어댑터·실제 room-core.
 *
 * - 여섯 단계와 대안 문장을 각각 독립 초기 상태(모든 이동 표제어 1:1)의 새 방에서 재생한다.
 *   매 단계 뒤 서버 DB 잔액 전체(155개)가 표에서 계산한 기대값과 같고, 모든 표제어 합계 2·음수 없음.
 * - 3.5 표의 입력을 한 줄씩 새 방(1:1)에서 보낸다. 클라이언트와 같은 모듈로 만든 미리보기로 보낸다.
 * - 같은 여섯 단계를 실제 WebSocket 서버(startServer, port 0, ':memory:')로 두 연결이 create/join/ready/send 해 끝까지 재생한다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type SendReceipt, type WMView } from '../../packages/word-mass/src/contracts.ts';
import {
  ALT_5B,
  ALT_AFTER_4,
  BASELINE,
  FakeClock,
  TABLE_3_5,
  activeRoom,
  badBalanceRows,
  clientDraft,
  dbBalances,
  initialMap,
  makeRealHarness,
  realDict,
  roomState,
  sendText,
  settle,
  startRealServer,
  wsLobby,
  wsSend,
  wsStart,
  writeOut,
  type BalanceMap,
  type BaselineStep,
  type RunningServer,
} from './helpers.ts';

const dict = realDict();
const ids = dict.movingIds;
const summary: Record<string, unknown> = { dictVersion: dict.version, movingLexemes: ids.length };

function applyExpected(exp: BalanceMap, step: BaselineStep): void {
  for (const [id, [a, b]] of Object.entries(step.after)) exp[id] = { A: a, B: b };
}

/** 새 방(1:1)에서 단계들을 차례로 재생하고 매 단계 뒤 잔액 전체를 표와 비교한다 */
function replayInProcess(steps: readonly BaselineStep[]): Array<{ label: string; status: string; after: Record<string, string> }> {
  const h = makeH();
  const r = activeRoom(h, { cardId: 'free-talk' });
  const expected = initialMap(ids);
  expect(dbBalances(h.db, r.roomId)).toEqual(expected);
  const log: Array<{ label: string; status: string; after: Record<string, string> }> = [];
  for (const step of steps) {
    const before = roomState(h.db, r.roomId);
    const { draft, res } = sendText(h, r, step.seat, step.text);
    if (step.reject) {
      expect(res.outcome.status, step.label).toBe('rejected');
      expect(res.outcome.code, step.label).toBe(step.reject);
      expect(roomState(h.db, r.roomId), `${step.label}: 거절 뒤 무변경`).toBe(before);
    } else {
      expect(res.outcome.status, `${step.label} ${res.outcome.code ?? ''}`).toBe('accepted');
      const rc = res.outcome.receipt as SendReceipt;
      // 표시한 분석(미리보기) = 서버 영수증
      expect(rc.moves, step.label).toEqual(draft.analysis.moves);
      for (const id of Object.keys(rc.after)) {
        expect(rc.after[id], `${step.label} 영수증 after ${id}`).toEqual({ A: step.after[id]?.[0], B: step.after[id]?.[1] });
      }
    }
    applyExpected(expected, step);
    const db = dbBalances(h.db, r.roomId);
    expect(Object.keys(db).length).toBe(ids.length);
    expect(db, `${step.label}: 잔액 전체 = 표`).toEqual(expected);
    expect(badBalanceRows(h.db, r.roomId), `${step.label}: 합계 2·음수 없음`).toBe(0);
    log.push({
      label: step.label,
      status: res.outcome.status === 'accepted' ? 'accepted' : String(res.outcome.code),
      after: Object.fromEntries(Object.keys(step.after).map((id) => [id, `${db[id].A}:${db[id].B}`])),
    });
  }
  return log;
}

const makeH = () => makeRealHarness();

describe('M1 기준 대화 — in-process(실제 엔진)', () => {
  it('여섯 단계: 매 단계 뒤 6장 표의 A:B, 155개 표제어 모두 합계 2·음수 없음(⑥ 앞 1개로 두 번 → 전체 거절)', () => {
    const log = replayInProcess(BASELINE);
    expect(log.map((l) => l.status)).toEqual(['accepted', 'accepted', 'accepted', 'accepted', 'accepted', 'accepted', 'INSUFFICIENT', 'accepted', 'accepted']);
    summary.baseline = log;
  });

  it('대안: ④ 뒤 A "더 기다려"(돌아온 [기다리다]로 다시 말함) — 독립 초기 상태에서', () => {
    const log = replayInProcess([...BASELINE.slice(0, 4), ALT_AFTER_4]);
    expect(log.at(-1)).toEqual({ label: '4-대안', status: 'accepted', after: { 기다리다: '0:2', 조금: '0:2' } });
    summary.altAfter4 = log;
  });

  it('대안: ⑤ B "다 알아. 이리 와" → 미안 0:2 유지 — 독립 초기 상태에서', () => {
    const log = replayInProcess([...BASELINE.slice(0, 5), ALT_5B]);
    expect(log.at(-1)).toEqual({ label: '5b-대안', status: 'accepted', after: { 미안: '0:2', 다: '2:0', 알다: '2:0', 오다: '2:0' } });
    summary.alt5b = log;
  });

  it("'미안해하지 마'도 [미안] 1개를 반환한다(B가 받은 [미안]을 다시 써서 A에게 돌아감)", () => {
    const h = makeH();
    const r = activeRoom(h);
    expect(sendText(h, r, 'A', '미안해').res.outcome.status).toBe('accepted');
    expect(dbBalances(h.db, r.roomId)['미안']).toEqual({ A: 0, B: 2 });
    const { draft, res } = sendText(h, r, 'B', '미안해하지 마');
    expect(draft.analysis.moves).toEqual([{ lexemeId: '미안', count: 1 }]);
    expect(res.outcome.status).toBe('accepted');
    expect((res.outcome.receipt as SendReceipt).moves).toEqual([{ lexemeId: '미안', count: 1 }]);
    expect(dbBalances(h.db, r.roomId)['미안']).toEqual({ A: 1, B: 1 });
    expect(badBalanceRows(h.db, r.roomId)).toBe(0);
  });

  describe('3.5 표 전체 — 한 줄마다 새 방(모든 표제어 1:1)에서 A가 보냄', () => {
    const rows: Array<Record<string, unknown>> = [];
    afterAll(() => {
      summary.table35 = rows;
    });

    it.each(TABLE_3_5.map((row) => [JSON.stringify(row.text), row] as const))('%s', (_label, row) => {
      const h = makeH();
      const r = activeRoom(h);
      const start = roomState(h.db, r.roomId);

      if (row.errors) {
        const { draft, res } = sendText(h, r, 'A', row.text);
        expect(draft.analysis.errors.map((e) => e.code)).toEqual(row.errors);
        expect(res.outcome.status).toBe('rejected');
        expect(res.outcome.code).toBe('ANALYSIS_ERROR');
        expect((res.outcome.detail as { errors: Array<{ code: string; start: number; end: number }> }).errors).toEqual(
          draft.analysis.errors.map((e) => ({ code: e.code, start: e.start, end: e.end })),
        );
        expect(roomState(h.db, r.roomId)).toBe(start);
        rows.push({ text: row.text, outcome: 'ANALYSIS_ERROR', errors: row.errors });
        return;
      }

      if (row.sense) {
        // 뜻을 고르지 않으면 SENSE_REQUIRED(무변경)
        const first = sendText(h, r, 'A', row.text);
        expect(first.res.outcome.code).toBe('SENSE_REQUIRED');
        const pending = (first.res.outcome.detail as { pending: Array<{ candidates: string[] }> }).pending;
        expect(pending.map((p) => [...p.candidates].sort())).toEqual([row.sense.candidates]);
        expect(roomState(h.db, r.roomId)).toBe(start);
      }

      const { draft, res } = sendText(h, r, 'A', row.text, { choices: row.sense?.choose });
      const expectedMoves = Object.entries(row.moves ?? {})
        .map(([lexemeId, count]) => ({ lexemeId, count }))
        .sort((x, y) => (x.lexemeId < y.lexemeId ? -1 : 1));
      expect(draft.analysis.moves).toEqual(expectedMoves);

      const needsTwo = expectedMoves.some((m) => m.count > 1);
      if (needsTwo) {
        // 1:1 초기 상태에서 같은 표제어를 두 번 → 문장 전체 거절
        expect(res.outcome.code).toBe('INSUFFICIENT');
        expect((res.outcome.detail as { shortages: unknown[] }).shortages).toEqual(
          expectedMoves.filter((m) => m.count > 1).map((m) => ({ lexemeId: m.lexemeId, need: m.count, have: 1 })),
        );
        expect(roomState(h.db, r.roomId)).toBe(start);
        rows.push({ text: row.text, outcome: 'INSUFFICIENT', moves: row.moves });
        return;
      }

      expect(res.outcome.status, String(res.outcome.code)).toBe('accepted');
      const rc = res.outcome.receipt as SendReceipt;
      expect(rc.moves).toEqual(expectedMoves);
      const exp = initialMap(ids);
      for (const m of expectedMoves) exp[m.lexemeId] = { A: 1 - m.count, B: 1 + m.count };
      expect(dbBalances(h.db, r.roomId)).toEqual(exp);
      expect(badBalanceRows(h.db, r.roomId)).toBe(0);
      // 저장·표시 본문은 정규화된 canonical(제로폭 제거)
      const v = h.core.view('word-mass', r.roomId, 'B') as WMView;
      expect(v.messages.map((m) => m.text)).toEqual([draft.analysis.canonical]);
      rows.push({
        text: row.text,
        outcome: 'accepted',
        moves: row.moves,
        after: Object.fromEntries(expectedMoves.map((m) => [m.lexemeId, `${exp[m.lexemeId].A}:${exp[m.lexemeId].B}`])),
      });
    });
  });

  it('클라이언트 미리보기와 같은 모듈: clientDraft는 실제 analyze 결과 그대로', () => {
    const d = clientDraft(dict, '조금만 더 기다려');
    expect(d.payload.preview).toEqual({ canonical: '조금만 더 기다려', moves: [{ lexemeId: '기다리다', count: 1 }, { lexemeId: '조금', count: 1 }] });
    expect(d.payload.choices).toEqual([]);
  });
});

describe('M1 기준 대화 — 실제 WebSocket 서버(두 연결, create/join/ready/send)', () => {
  const clock = new FakeClock();
  let server: RunningServer;
  beforeAll(async () => {
    server = await startRealServer({ clock, log: () => {} });
  });
  afterAll(async () => {
    await server.close();
  });

  it('여섯 단계 끝까지: 영수증 after·양쪽 뷰 주머니·서버 DB 잔액이 매 단계 6장 표와 같다', async () => {
    const t0 = performance.now();
    const room = await wsLobby(server.port, { cardId: 'free-talk' });
    const v0 = await wsStart(room);
    expect(v0).toBe(4);
    const expected = initialMap(ids);
    const log: Array<{ label: string; status: string; version: number }> = [];
    let accepted = 0;
    for (const step of BASELINE) {
      const before = roomState(server.db, room.roomId);
      const { draft, res } = await wsSend(room, step.seat, step.text);
      if (step.reject) {
        expect(res.outcome.code, step.label).toBe(step.reject);
        expect(roomState(server.db, room.roomId)).toBe(before);
      } else {
        expect(res.outcome.status, `${step.label} ${res.outcome.code ?? ''}`).toBe('accepted');
        accepted += 1;
        const rc = res.outcome.receipt as SendReceipt;
        expect(rc.moves).toEqual(draft.analysis.moves);
        for (const id of Object.keys(rc.after)) expect(rc.after[id]).toEqual({ A: step.after[id][0], B: step.after[id][1] });
        await settle(room, res.version);
      }
      applyExpected(expected, step);
      expect(dbBalances(server.db, room.roomId)).toEqual(expected);
      expect(badBalanceRows(server.db, room.roomId)).toBe(0);
      const va = room.c.A.view as WMView;
      const vb = room.c.B.view as WMView;
      for (const id of ids) {
        expect(va.pockets.mine[id], `A 뷰 ${id}`).toBe(expected[id].A);
        expect(va.pockets.theirs[id]).toBe(expected[id].B);
        expect(vb.pockets.mine[id], `B 뷰 ${id}`).toBe(expected[id].B);
        expect(vb.pockets.theirs[id]).toBe(expected[id].A);
      }
      log.push({ label: step.label, status: res.outcome.status === 'accepted' ? 'accepted' : String(res.outcome.code), version: res.version });
    }
    expect(accepted).toBe(8);
    const vb = room.c.B.view as WMView;
    expect(vb.messages.map((m) => m.text)).toEqual(BASELINE.filter((s) => !s.reject).map((s) => s.text));
    expect(vb.version).toBe(4 + 8);
    summary.websocket = { steps: log, accepted, finalVersion: vb.version, ms: Math.round(performance.now() - t0) };
    await Promise.all([room.c.A.close(), room.c.B.close()]);
    writeOut('m1-summary.json', summary);
  });
});
