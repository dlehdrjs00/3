/**
 * M2 부족 → 문장 전체 거절(실제 엔진, in-process room-core + 어댑터).
 *
 * - [사랑] 1개로 '사랑해, 진짜 사랑해'(두 번) → INSUFFICIENT. 잔액·원장 행·메시지·버전 모두 그대로.
 *   초안은 클라이언트 책임이므로 서버는 거절된 원문을 어느 테이블에도 저장하지 않는다(모든 TEXT 열 검색).
 * - [사랑] 두 개를 받은 뒤 두 번 쓰면 정확히 2개가 옮겨 간다.
 * - 여러 이동어 중 하나만 부족한 문장 → 전체 거절(나머지 낱말도 움직이지 않음).
 * - DB CHECK 제약(a>=0, b>=0, a+b=2)을 직접 어기는 UPDATE·INSERT가 막힌다.
 */
import { afterAll, describe, expect, it } from 'vitest';
import type { SendReceipt, Shortage } from '../../packages/word-mass/src/contracts.ts';
import {
  activeRoom,
  badBalanceRows,
  countRows,
  dbBalances,
  findInTextColumns,
  ledgerRows,
  makeRealHarness,
  roomState,
  roomVersion,
  sendText,
  textColumns,
  writeOut,
} from './helpers.ts';

const summary: Record<string, unknown> = {};
const partialLog: unknown[] = [];
summary.partial = partialLog;
afterAll(() => {
  writeOut('m2-summary.json', summary);
});

describe('M2 [사랑] 하나로 두 번', () => {
  const h = makeRealHarness();
  const r = activeRoom(h);
  const LOVE2 = '사랑해, 진짜 사랑해';

  it('A가 [사랑] 1개로 두 번 → INSUFFICIENT(필요 2 · 있음 1), 잔액·원장·메시지·버전 무변경', () => {
    const before = roomState(h.db, r.roomId);
    const v0 = roomVersion(h.db, r.roomId);
    const { draft, res } = sendText(h, r, 'A', LOVE2);
    expect(draft.analysis.moves).toEqual([{ lexemeId: '사랑', count: 2 }]);
    expect(res.outcome.status).toBe('rejected');
    expect(res.outcome.code).toBe('INSUFFICIENT');
    expect((res.outcome.detail as { shortages: Shortage[] }).shortages).toEqual([{ lexemeId: '사랑', need: 2, have: 1 }]);
    expect(res.outcome.versionAfter).toBe(v0);
    expect(roomState(h.db, r.roomId)).toBe(before);
    expect(dbBalances(h.db, r.roomId)['사랑']).toEqual({ A: 1, B: 1 });
    expect(countRows(h.db, 'wm_ledger', r.roomId)).toBe(0);
    expect(countRows(h.db, 'wm_messages', r.roomId)).toBe(0);
    summary.rejectLove2 = { code: res.outcome.code, detail: res.outcome.detail, version: v0 };
  });

  it('서버는 거절된 원문(입력·canonical)을 어떤 테이블의 TEXT 열에도 저장하지 않는다(초안은 클라이언트 책임)', () => {
    const cols = textColumns(h.db);
    expect(cols.length).toBeGreaterThan(10);
    expect(findInTextColumns(h.db, [LOVE2, '진짜 사랑해', '사랑해,'])).toEqual([]);
    // 거절 결과는 중복 처리용으로 저장되지만 원문 없이 코드·부족 목록만 담는다
    const stored = h.db.prepare("SELECT outcome_json FROM core_commands WHERE room_id = ? AND type = 'send'").all(r.roomId);
    expect(stored).toHaveLength(1);
    expect(String(stored[0].outcome_json)).not.toContain('사랑해');
    summary.textColumnsScanned = cols.map((c) => `${c.table}.${c.column}`);
  });

  it('B가 "사랑해"로 [사랑]을 건네면 A는 2개 → 같은 문장이 정확히 2개를 옮긴다', () => {
    expect(sendText(h, r, 'B', '사랑해').res.outcome.status).toBe('accepted');
    expect(dbBalances(h.db, r.roomId)['사랑']).toEqual({ A: 2, B: 0 });
    const ledgerBefore = ledgerRows(h.db, r.roomId).length;
    const { res } = sendText(h, r, 'A', LOVE2);
    expect(res.outcome.status).toBe('accepted');
    const rc = res.outcome.receipt as SendReceipt;
    expect(rc.moves).toEqual([{ lexemeId: '사랑', count: 2 }]);
    expect(rc.after).toEqual({ 사랑: { A: 0, B: 2 } });
    expect(dbBalances(h.db, r.roomId)['사랑']).toEqual({ A: 0, B: 2 });
    const rows = ledgerRows(h.db, r.roomId);
    expect(rows.length).toBe(ledgerBefore + 1);
    expect(rows.at(-1)).toMatchObject({ lexemeId: '사랑', count: 2, from: 'A', to: 'B', seq: rc.seq });
    expect(badBalanceRows(h.db, r.roomId)).toBe(0);
    summary.acceptLove2 = { moves: rc.moves, after: rc.after, ledgerRows: rows.length };
  });

  it('이제 A는 0개 → 한 번만 써도 거절, 음수 없음', () => {
    const before = roomState(h.db, r.roomId);
    const { res } = sendText(h, r, 'A', '사랑해');
    expect(res.outcome.code).toBe('INSUFFICIENT');
    expect((res.outcome.detail as { shortages: Shortage[] }).shortages).toEqual([{ lexemeId: '사랑', need: 1, have: 0 }]);
    expect(roomState(h.db, r.roomId)).toBe(before);
    expect(badBalanceRows(h.db, r.roomId)).toBe(0);
  });
});

describe('M2 일부 낱말만 부족 → 문장 전체 거절', () => {
  it.each([
    // [미리 보낼 문장(A), 일부만 부족한 문장(A), 부족한 표제어]
    ['저녁 먹었어?', '저녁에 사랑해', ['저녁']],
    ['미안해', '미안해, 저녁 먹고 조금만 기다려', ['미안']],
    ['고마워', '기다려 줘서 고마워', ['고맙다']],
    ['조금만 더 기다려', '조금만 더 기다려 줘. 미안해', ['기다리다', '조금']],
  ] as const)('%s → %s', (first, partial, shortIds) => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    expect(sendText(h, r, 'A', first).res.outcome.status).toBe('accepted');
    const before = roomState(h.db, r.roomId);
    const balBefore = dbBalances(h.db, r.roomId);
    const { draft, res } = sendText(h, r, 'A', partial);
    expect(draft.analysis.ok).toBe(true);
    expect(draft.analysis.moves.length).toBeGreaterThan(shortIds.length - 1);
    expect(res.outcome.code).toBe('INSUFFICIENT');
    const shortages = (res.outcome.detail as { shortages: Shortage[] }).shortages;
    expect(shortages.map((s) => s.lexemeId).sort()).toEqual([...shortIds].sort());
    // 충분했던 낱말도 움직이지 않는다
    const sufficient = draft.analysis.moves.filter((m) => !shortIds.includes(m.lexemeId as never));
    expect(sufficient.length).toBeGreaterThan(0);
    for (const m of sufficient) expect(dbBalances(h.db, r.roomId)[m.lexemeId]).toEqual(balBefore[m.lexemeId]);
    expect(roomState(h.db, r.roomId)).toBe(before);
    partialLog.push({ first, partial, shortages, untouched: sufficient.map((m) => m.lexemeId) });
  });
});

describe('M2 DB CHECK 제약(a>=0 AND b>=0 AND a+b=2)', () => {
  const h = makeRealHarness();
  const r = activeRoom(h);

  it.each([
    ['음수 A', "UPDATE wm_balances SET a = -1, b = 3 WHERE room_id = ? AND lexeme_id = '사랑'"],
    ['음수 B', "UPDATE wm_balances SET a = 3, b = -1 WHERE room_id = ? AND lexeme_id = '사랑'"],
    ['총량 1', "UPDATE wm_balances SET a = 0 WHERE room_id = ? AND lexeme_id = '사랑'"],
    ['총량 3', "UPDATE wm_balances SET b = 2 WHERE room_id = ? AND lexeme_id = '사랑'"],
    ['한쪽만 빼기', "UPDATE wm_balances SET a = a - 1 WHERE room_id = ? AND lexeme_id = '사랑'"],
    ['0에서 빼기', "UPDATE wm_balances SET a = a - 2, b = b + 2 WHERE room_id = ? AND lexeme_id = '사랑'"],
    ['전체 갱신', 'UPDATE wm_balances SET a = a + 1 WHERE room_id = ?'],
  ])('%s → CHECK 실패, 행 그대로', (_label, sql) => {
    const before = roomState(h.db, r.roomId);
    expect(() => h.db.prepare(sql).run(r.roomId)).toThrow(/CHECK constraint failed/);
    expect(roomState(h.db, r.roomId)).toBe(before);
    expect(badBalanceRows(h.db, r.roomId)).toBe(0);
  });

  it('CHECK를 어기는 INSERT도 막힌다(새 표제어 2:1, -1:3)', () => {
    expect(() => h.db.prepare("INSERT INTO wm_balances (room_id, lexeme_id, a, b) VALUES (?, '가짜', 2, 1)").run(r.roomId)).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => h.db.prepare("INSERT INTO wm_balances (room_id, lexeme_id, a, b) VALUES (?, '가짜', -1, 3)").run(r.roomId)).toThrow(
      /CHECK constraint failed/,
    );
    expect(countRows(h.db, 'wm_balances', r.roomId)).toBe(155);
  });

  it('CHECK를 지키는 이동(0:2)은 허용된다 — 제약은 불변식만 막는다', () => {
    h.db.prepare("UPDATE wm_balances SET a = 0, b = 2 WHERE room_id = ? AND lexeme_id = '사랑'").run(r.roomId);
    expect(dbBalances(h.db, r.roomId)['사랑']).toEqual({ A: 0, B: 2 });
    h.db.prepare("UPDATE wm_balances SET a = 1, b = 1 WHERE room_id = ? AND lexeme_id = '사랑'").run(r.roomId);
    summary.checkConstraint = 'UPDATE 7종·INSERT 2종 모두 CHECK constraint failed, 행 무변경';
  });
});
