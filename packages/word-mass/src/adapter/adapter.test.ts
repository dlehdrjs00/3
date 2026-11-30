/**
 * word-mass 어댑터 + room-core 통합 단위 테스트(가짜 분석기·가짜 사전).
 */
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { RoomError } from '../../../room-core/src/contracts.ts';
import {
  GAME_ID,
  RETENTION_MS,
  SESSION_MS,
  type AggregateReceipt,
  type SendReceipt,
  type WMView,
} from '../contracts.ts';
import { FakeClock } from './fakeEngine.testutil.ts';
import {
  FAKE_DICTS,
  activeRoom,
  balances,
  cmd,
  lobby,
  makeHarness,
  newCommandId,
  rowCount,
  send,
  sendPayload,
  version,
  viewOf,
} from './testHarness.testutil.ts';
import { LOBBY_TTL_MS } from './wordMassAdapter.ts';
import { WM_TABLES } from './schema.ts';
import { WmStore } from './store.ts';

const ALL_TABLES = [...WM_TABLES, 'core_rooms', 'core_seats', 'core_commands'];

function expectRoomError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(RoomError);
    expect((e as RoomError).code).toBe(code);
    return;
  }
  throw new Error(`RoomError(${code})가 나지 않음`);
}

/** 거절 전후 비교용 방 상태 스냅숏 */
function snapshot(h: ReturnType<typeof makeHarness>, roomId: string) {
  return JSON.stringify({
    v: version(h, roomId),
    bal: balances(h, roomId),
    msgs: h.db.prepare('SELECT * FROM wm_messages WHERE room_id = ? ORDER BY seq').all(roomId),
    ledger: h.db.prepare('SELECT * FROM wm_ledger WHERE room_id = ? ORDER BY seq, lexeme_id').all(roomId),
    sig: h.db.prepare('SELECT * FROM wm_signals WHERE room_id = ? ORDER BY seat').all(roomId),
    room: h.db.prepare('SELECT * FROM wm_rooms WHERE room_id = ?').get(roomId),
  });
}

describe('로비', () => {
  it('처음 뷰: 로비, 모든 이동 표제어 1:1, 메시지 없음, 좌석 상태', () => {
    const h = makeHarness();
    const a = h.core.create(GAME_ID, {}, null);
    const v = a.view as WMView;
    expect(v.phase).toBe('lobby');
    expect(v.you).toBe('A');
    expect(v.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(v.dictVersion).toBe('fake-1');
    expect(v.rulesVersion).toBe('fake-rules-1');
    expect(v.roleNames).toEqual({ A: '서진', B: '하람' });
    expect(v.cardId).toBe('free-talk');
    expect(Object.keys(v.pockets.mine)).toEqual([...FAKE_DICTS['fake-1'].movingIds]);
    expect(Object.keys(v.pockets.theirs)).toEqual([...FAKE_DICTS['fake-1'].movingIds]);
    expect(Object.values(v.pockets.mine).every((n) => n === 1)).toBe(true);
    expect(v.messages).toEqual([]);
    expect(v.seats.A).toEqual({ joined: true, connected: false, ready: false });
    expect(v.seats.B).toEqual({ joined: false, connected: false, ready: false });
    expect(v.ended).toBeNull();
    expect(v.startedAt).toBeNull();
  });

  it('상대 입장 전 준비는 PARTNER_MISSING, 둘 다 준비하면 서버 기준 20분 시작', () => {
    const h = makeHarness();
    const a = h.core.create(GAME_ID, { cardId: 'last-train' }, null);
    const A = { gameId: GAME_ID, roomId: a.roomId, seatId: 'A' };
    const early = h.core.command(A, {
      gameId: GAME_ID,
      roomId: a.roomId,
      commandId: 'r0',
      expectedVersion: 1,
      type: 'ready',
      payload: { ready: true },
    });
    expect(early.outcome.code).toBe('PARTNER_MISSING');
    h.core.join(GAME_ID, (a.view as WMView).code);
    const r = { roomId: a.roomId, code: '', A, B: { ...A, seatId: 'B' }, keys: { A: '', B: '' } };
    const ra = cmd(h, r, 'A', 'ready', { ready: true });
    expect(ra.outcome.receipt).toEqual({ kind: 'ready', seat: 'A', ready: true, started: false });
    h.clock.advance(1234);
    const rb = cmd(h, r, 'B', 'ready', { ready: true });
    expect(rb.outcome.receipt).toEqual({
      kind: 'ready',
      seat: 'B',
      ready: true,
      started: true,
      startedAt: h.clock.t,
      endsAt: h.clock.t + SESSION_MS,
    });
    const v = viewOf(h, r, 'A');
    expect(v.phase).toBe('active');
    expect(v.cardId).toBe('last-train');
    expect(v.endsAt).toBe(h.clock.t + SESSION_MS);
    expect(cmd(h, r, 'A', 'ready', { ready: false }).outcome.code).toBe('NOT_LOBBY');
    expect(cmd(h, r, 'A', 'selectCard', { cardId: 'free-talk' }).outcome.code).toBe('NOT_LOBBY');
  });

  it('카드 고르기는 양쪽 준비를 해제, 잘못된 카드·준비 값은 INVALID_PAYLOAD', () => {
    const h = makeHarness();
    const r = lobby(h);
    cmd(h, r, 'A', 'ready', { ready: true });
    const sc = cmd(h, r, 'B', 'selectCard', { cardId: 'apology-night' });
    expect(sc.outcome.receipt).toEqual({ kind: 'selectCard', cardId: 'apology-night' });
    const v = viewOf(h, r, 'A');
    expect(v.cardId).toBe('apology-night');
    expect(v.seats.A.ready).toBe(false);
    expect(cmd(h, r, 'A', 'selectCard', { cardId: 'nope' }).outcome.code).toBe('INVALID_PAYLOAD');
    expect(cmd(h, r, 'A', 'ready', { ready: 'yes' }).outcome.code).toBe('INVALID_PAYLOAD');
    expect(cmd(h, r, 'A', 'send', sendPayload('저녁')).outcome.code).toBe('NOT_ACTIVE');
    expect(cmd(h, r, 'A', 'whatever', {}).outcome.code).toBe('INVALID_PAYLOAD');
    expectRoomError(() => h.core.create(GAME_ID, { cardId: 'nope' }, null), 'INVALID_OPTIONS');
    expectRoomError(() => h.core.create(GAME_ID, 'abc', null), 'INVALID_OPTIONS');
  });
});

describe('보내기와 원장', () => {
  it('기준 대화 1~2단계: 잔액·원장·메시지·영수증(after는 움직인 표제어만)', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const s1 = send(h, r, 'A', '저녁 먹었어?');
    expect(s1.outcome.status).toBe('accepted');
    const rc = s1.outcome.receipt as SendReceipt;
    expect(rc).toEqual({
      kind: 'send',
      seq: 1,
      from: 'A',
      to: 'B',
      moves: [
        { lexemeId: '먹다', count: 1 },
        { lexemeId: '저녁', count: 1 },
      ],
      after: { 먹다: { A: 0, B: 2 }, 저녁: { A: 0, B: 2 } },
      dictVersion: 'fake-1',
      at: h.clock.t,
    });
    const s2 = send(h, r, 'B', '응,   방금 먹었어');
    expect((s2.outcome.receipt as SendReceipt).after).toEqual({ 먹다: { A: 1, B: 1 } });
    const bal = balances(h, r.roomId);
    expect(bal['저녁']).toEqual({ A: 0, B: 2 });
    expect(bal['먹다']).toEqual({ A: 1, B: 1 });
    expect(bal['사랑']).toEqual({ A: 1, B: 1 });
    expect(rowCount(h, 'wm_ledger', r.roomId)).toBe(3);
    const vb = viewOf(h, r, 'B');
    expect(vb.messages.map((m) => [m.seq, m.from, m.text])).toEqual([
      [1, 'A', '저녁 먹었어?'],
      [2, 'B', '응, 방금 먹었어'], // canonical(공백 정리) 저장
    ]);
    expect(vb.pockets.mine['저녁']).toBe(2);
    expect(vb.pockets.theirs['저녁']).toBe(0);
    // 영수증에는 원문이 없다
    expect(JSON.stringify(s1.outcome)).not.toContain('먹었어');
    expect(JSON.stringify(s2.outcome)).not.toContain('방금');
    // 무료만 있는 문장도 보낼 수 있다(이동 없음)
    const s3 = send(h, r, 'A', '응 방금');
    expect((s3.outcome.receipt as SendReceipt).moves).toEqual([]);
    expect(rowCount(h, 'wm_ledger', r.roomId)).toBe(3);
    expect(rowCount(h, 'wm_messages', r.roomId)).toBe(3);
  });

  it('부족하면 문장 전체 거절(일부만 부족해도), 음수 없음, 아무것도 바뀌지 않음', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const before = snapshot(h, r.roomId);
    const twice = send(h, r, 'A', '사랑해, 사랑해');
    expect(twice.outcome.status).toBe('rejected');
    expect(twice.outcome.code).toBe('INSUFFICIENT');
    expect(twice.outcome.detail).toEqual({ shortages: [{ lexemeId: '사랑', need: 2, have: 1 }] });
    expect(twice.view).not.toBeNull();
    expect(snapshot(h, r.roomId)).toBe(before);

    expect(send(h, r, 'A', '저녁').outcome.status).toBe('accepted'); // 저녁 A=0
    const before2 = snapshot(h, r.roomId);
    const partial = send(h, r, 'A', '사랑해 저녁');
    expect(partial.outcome.code).toBe('INSUFFICIENT');
    expect(partial.outcome.detail).toEqual({ shortages: [{ lexemeId: '저녁', need: 1, have: 0 }] });
    expect(snapshot(h, r.roomId)).toBe(before2);
    expect(balances(h, r.roomId)['사랑']).toEqual({ A: 1, B: 1 });

    // 두 개를 받은 뒤에는 두 번 쓸 수 있다
    expect(send(h, r, 'B', '사랑해').outcome.status).toBe('accepted');
    expect(send(h, r, 'A', '사랑해, 진짜 사랑해').outcome.status).toBe('accepted');
    expect(balances(h, r.roomId)['사랑']).toEqual({ A: 0, B: 2 });
    for (const row of Object.values(balances(h, r.roomId))) {
      expect(row.A).toBeGreaterThanOrEqual(0);
      expect(row.B).toBeGreaterThanOrEqual(0);
      expect(row.A + row.B).toBe(2);
    }
  });

  it('DB CHECK 제약: 음수·총량 변화는 커밋 불가', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const upd = (sql: string) => () => h.db.prepare(sql).run(r.roomId);
    expect(upd("UPDATE wm_balances SET a = a - 2 WHERE room_id = ? AND lexeme_id = '사랑'")).toThrow(/CHECK/);
    expect(upd("UPDATE wm_balances SET a = -1, b = 3 WHERE room_id = ? AND lexeme_id = '사랑'")).toThrow(/CHECK/);
    expect(upd("UPDATE wm_balances SET a = 2 WHERE room_id = ? AND lexeme_id = '사랑'")).toThrow(/CHECK/);
    expect(() =>
      h.db.prepare("INSERT INTO wm_balances (room_id, lexeme_id, a, b) VALUES (?, 'x', 1, 0)").run(r.roomId),
    ).toThrow(/CHECK/);
    expect(balances(h, r.roomId)['사랑']).toEqual({ A: 1, B: 1 });
  });

  it('중복 재전송: 같은 outcome, 두 번 차감하지 않음, 오래된 expectedVersion이어도 처음 영수증', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const v0 = version(h, r.roomId);
    const first = send(h, r, 'A', '저녁 먹었어?', { commandId: 'same-1', version: v0 });
    expect(first.outcome.status).toBe('accepted');
    send(h, r, 'B', '먹었어'); // 버전 한 번 더 오름
    const snap = snapshot(h, r.roomId);
    h.clock.advance(3000);
    const dup = send(h, r, 'A', '저녁 먹었어?', { commandId: 'same-1', version: v0 });
    expect(dup.duplicate).toBe(true);
    expect(dup.outcome).toEqual(first.outcome);
    expect(dup.version).toBe(v0 + 2);
    expect((dup.view as WMView).version).toBe(v0 + 2);
    expect(snapshot(h, r.roomId)).toBe(snap);
    expect(rowCount(h, 'wm_messages', r.roomId)).toBe(2);
    // 내용이 달라도 같은 commandId면 처음 결과(재전송 의미)
    const dup2 = send(h, r, 'A', '사랑해', { commandId: 'same-1' });
    expect(dup2.duplicate).toBe(true);
    expect(dup2.outcome).toEqual(first.outcome);
    expect(snapshot(h, r.roomId)).toBe(snap);
  });

  it('STALE_VERSION 거절 + 최신 뷰, 거절 시 잔액·메시지·버전 무변경', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const old = version(h, r.roomId);
    send(h, r, 'B', '저녁');
    const snap = snapshot(h, r.roomId);
    const st = send(h, r, 'A', '사랑해', { version: old });
    expect(st.outcome.code).toBe('STALE_VERSION');
    expect(st.version).toBe(old + 1);
    const v = st.view as WMView;
    expect(v.version).toBe(old + 1);
    expect(v.messages.map((m) => m.seq)).toEqual([1]);
    expect(v.pockets.mine['저녁']).toBe(2);
    expect(snapshot(h, r.roomId)).toBe(snap);
  });

  it('동시성: 두 좌석이 같은 버전으로 보내면 하나만 수락, 다른 하나 STALE', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const v = version(h, r.roomId);
    const a = send(h, r, 'A', '사랑해', { version: v });
    const b = send(h, r, 'B', '사랑해', { version: v });
    expect(a.outcome.status).toBe('accepted');
    expect(b.outcome.code).toBe('STALE_VERSION');
    expect(balances(h, r.roomId)['사랑']).toEqual({ A: 0, B: 2 });
    expect(rowCount(h, 'wm_messages', r.roomId)).toBe(1);
  });

  it('미리보기 불일치·뜻 선택·분석 오류·빈 문장 거절(상세에 원문 없음)', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const snap = snapshot(h, r.roomId);

    const mm = cmd(h, r, 'A', 'send', { text: '저녁 먹자', choices: [], preview: { canonical: '저녁 먹자', moves: [{ lexemeId: '저녁', count: 1 }] } });
    expect(mm.outcome.code).toBe('PREVIEW_MISMATCH');
    expect(mm.outcome.detail).toEqual({
      moves: [
        { lexemeId: '먹다', count: 1 },
        { lexemeId: '저녁', count: 1 },
      ],
    });

    const pending = send(h, r, 'A', '사과 먹자');
    expect(pending.outcome.code).toBe('SENSE_REQUIRED');
    expect(pending.outcome.detail).toEqual({ pending: [{ start: 0, end: 2, candidates: ['사과#과일', '사과하다'] }] });

    const invalid = send(h, r, 'A', '사과 먹자', { choices: [{ start: 0, end: 2, surface: '사과', lexemeId: '저녁' }] });
    expect(invalid.outcome.code).toBe('SENSE_INVALID');
    expect(invalid.outcome.detail).toEqual({ invalid: [{ start: 0, end: 2, lexemeId: '저녁' }] });

    const foreign = send(h, r, 'A', 'saranghae 사랑해');
    expect(foreign.outcome.code).toBe('ANALYSIS_ERROR');
    expect(foreign.outcome.detail).toEqual({ errors: [{ code: 'FOREIGN', start: 0, end: 9 }] });
    expect(JSON.stringify(foreign)).not.toContain('saranghae');

    expect(send(h, r, 'A', '   ').outcome.code).toBe('EMPTY_MESSAGE');
    expect(send(h, r, 'A', '\u200b\u200b').outcome.code).toBe('EMPTY_MESSAGE');
    expect(cmd(h, r, 'A', 'send', { text: '저녁' }).outcome.code).toBe('INVALID_PAYLOAD');
    expect(cmd(h, r, 'A', 'send', { text: 3, choices: [], preview: { canonical: '', moves: [] } }).outcome.code).toBe('INVALID_PAYLOAD');
    expect(cmd(h, r, 'A', 'send', sendPayload('가'.repeat(5000))).outcome.code).toBe('ANALYSIS_ERROR');
    expect(cmd(h, r, 'A', 'send', sendPayload('가'.repeat(300))).outcome.code).toBe('ANALYSIS_ERROR');
    expect(snapshot(h, r.roomId)).toBe(snap);

    const ok = send(h, r, 'A', '사과 먹자', { choices: [{ start: 0, end: 2, surface: '사과', lexemeId: '사과#과일' }] });
    expect(ok.outcome.status).toBe('accepted');
    expect((ok.outcome.receipt as SendReceipt).moves).toEqual([
      { lexemeId: '먹다', count: 1 },
      { lexemeId: '사과#과일', count: 1 },
    ]);
    // 거절 결과도 원문 없이 저장되었다
    const stored = h.db.prepare('SELECT outcome_json FROM core_commands').all().map((x) => String(x.outcome_json)).join('\n');
    expect(stored).not.toContain('saranghae');
    expect(stored).not.toContain('먹자');
  });
});

describe('손 내밀기·영수증 확인', () => {
  it('signal/hide/withdraw: 버전 유지, 숨김은 수신자 뷰에서만, 상대의 숨김 여부는 안 보임', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const v = version(h, r.roomId);
    const sg = cmd(h, r, 'A', 'signal', { lexemeId: '사랑' });
    expect(sg.outcome.receipt).toEqual({ kind: 'signal', lexemeId: '사랑' });
    expect(version(h, r.roomId)).toBe(v);
    expect(h.events.at(-1)).toBe(r.roomId); // 같은 버전으로 뷰 재발행
    expect(viewOf(h, r, 'A').signals).toEqual({ mine: { lexemeId: '사랑', at: h.clock.t }, theirs: null });
    expect(viewOf(h, r, 'B').signals).toEqual({ mine: null, theirs: { lexemeId: '사랑', at: h.clock.t } });
    expect(cmd(h, r, 'A', 'signal', { lexemeId: '저녁' }).outcome.code).toBe('SIGNAL_ACTIVE');
    expect(cmd(h, r, 'B', 'signal', { lexemeId: '없는말' }).outcome.code).toBe('UNKNOWN_LEXEME');
    expect(cmd(h, r, 'A', 'hideSignal', {}).outcome.code).toBe('NO_SIGNAL'); // B는 내민 손이 없음

    // 손 내밀기 뒤에도 B가 전에 본 버전으로 보낸 전송은 유효하다
    expect(send(h, r, 'B', '저녁', { version: v }).outcome.status).toBe('accepted');

    expect(cmd(h, r, 'B', 'hideSignal', {}).outcome.receipt).toEqual({ kind: 'hideSignal' });
    expect(viewOf(h, r, 'B').signals.theirs).toBeNull();
    const va = viewOf(h, r, 'A');
    expect(va.signals.mine).toEqual({ lexemeId: '사랑', at: h.clock.t });
    expect(JSON.stringify(va)).not.toContain('hidden');
    expect(cmd(h, r, 'B', 'hideSignal', {}).outcome.code).toBe('NO_SIGNAL');

    expect(cmd(h, r, 'A', 'withdrawSignal', {}).outcome.receipt).toEqual({ kind: 'withdrawSignal' });
    expect(viewOf(h, r, 'A').signals).toEqual({ mine: null, theirs: null });
    expect(cmd(h, r, 'A', 'withdrawSignal', {}).outcome.code).toBe('NO_SIGNAL');
    // 다시 내밀면 숨김이 풀린 새 요청
    cmd(h, r, 'A', 'signal', { lexemeId: '저녁' });
    expect(viewOf(h, r, 'B').signals.theirs?.lexemeId).toBe('저녁');
    // 손 내밀기는 잔액을 옮기지 않는다
    expect(balances(h, r.roomId)['사랑']).toEqual({ A: 1, B: 1 });
  });

  it('ack: 받은 메시지만, 버전 유지', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    send(h, r, 'A', '저녁');
    const v = version(h, r.roomId);
    expect(cmd(h, r, 'A', 'ack', { seq: 1 }).outcome.code).toBe('UNKNOWN_SEQ');
    expect(cmd(h, r, 'B', 'ack', { seq: 9 }).outcome.code).toBe('UNKNOWN_SEQ');
    expect(cmd(h, r, 'B', 'ack', { seq: -1 }).outcome.code).toBe('INVALID_PAYLOAD');
    expect(cmd(h, r, 'B', 'ack', { seq: 1 }).outcome.receipt).toEqual({ kind: 'ack', seq: 1 });
    expect(version(h, r.roomId)).toBe(v);
    expect(viewOf(h, r, 'A').messages[0].acked).toBe(true);
    expect(cmd(h, r, 'B', 'ack', { seq: 1 }).outcome.status).toBe('accepted'); // 멱등
  });
});

describe('종료·만료·삭제', () => {
  it('즉시 종료: 집계 영수증, 원문·원장·잔액·손 내밀기 삭제, 24시간 보관, 종료 뒤 전송 거절', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const startedAt = viewOf(h, r, 'A').startedAt;
    send(h, r, 'A', '사랑해 저녁'); // 사랑 0:2, 저녁 0:2
    send(h, r, 'B', '사랑해'); // 사랑 1:1
    send(h, r, 'B', '사랑해'); // 사랑 2:0
    const keep = send(h, r, 'B', '먹었어', { commandId: 'keep-me' }); // 먹다 2:0
    cmd(h, r, 'A', 'signal', { lexemeId: '먹다' });
    h.clock.advance(60_000);
    const end = cmd(h, r, 'A', 'end', {}, { version: 0 }); // 버전 검사 없음
    expect(end.outcome.receipt).toEqual({ kind: 'end', at: h.clock.t, reason: 'manual' });
    for (const t of ['wm_messages', 'wm_ledger', 'wm_signals', 'wm_balances']) expect(rowCount(h, t, r.roomId)).toBe(0);

    const v = viewOf(h, r, 'B');
    expect(v.phase).toBe('ended');
    expect(v.messages).toEqual([]);
    expect(v.signals).toEqual({ mine: null, theirs: null });
    const ended = v.ended!;
    expect(ended.reason).toBe('manual');
    expect(ended.by).toBe('A');
    expect(ended.at).toBe(h.clock.t);
    expect(ended.purgeAt).toBe(h.clock.t + RETENTION_MS);
    expect(ended.rematchCode).toBeNull();
    const rc: AggregateReceipt = ended.receipt;
    expect(rc).toEqual({
      dictVersion: 'fake-1',
      rulesVersion: 'fake-rules-1',
      cardId: 'free-talk',
      startedAt,
      endedAt: h.clock.t,
      reason: 'manual',
      endedBy: 'A',
      messageCount: { A: 1, B: 3 },
      lines: [
        { lexemeId: '먹다', headword: '먹다', sentAtoB: 0, sentBtoA: 1, returned: 0, firstDirection: 'BtoA', oneWay: true, final: { A: 2, B: 0 } },
        { lexemeId: '사랑', headword: '사랑', sentAtoB: 1, sentBtoA: 2, returned: 2, firstDirection: 'AtoB', oneWay: false, final: { A: 2, B: 0 } },
        { lexemeId: '저녁', headword: '저녁', sentAtoB: 1, sentBtoA: 0, returned: 0, firstDirection: 'AtoB', oneWay: true, final: { A: 0, B: 2 } },
      ],
      oneWay: ['먹다', '저녁'],
      totalMoved: { AtoB: 2, BtoA: 3 },
    });
    // 종료 뒤 주머니는 집계의 최종 잔액, 움직이지 않은 표제어는 1:1
    expect(v.pockets.mine).toMatchObject({ 사랑: 0, 저녁: 2, 먹다: 0, 기다리다: 1 });
    expect(v.pockets.theirs).toMatchObject({ 사랑: 2, 저녁: 0, 먹다: 2, 기다리다: 1 });

    // 종료 뒤: 최신 버전으로 보내도 ROOM_CLOSED, 다시 종료도 ROOM_CLOSED
    expect(send(h, r, 'A', '사랑해').outcome.code).toBe('ROOM_CLOSED');
    expect(cmd(h, r, 'B', 'end', {}).outcome.code).toBe('ROOM_CLOSED');
    expect(cmd(h, r, 'B', 'signal', { lexemeId: '사랑' }).outcome.code).toBe('ROOM_CLOSED');
    expect(cmd(h, r, 'B', 'ack', { seq: 1 }).outcome.code).toBe('ROOM_CLOSED');
    // 종료 뒤 중복 재전송: 원문 없음.
    // 4단계(ARCHITECTURE 9.1 S2, 핵심 규칙 7)로 기대가 바뀜: 종료 때 그 방의 저장된 결과를
    // {commandId, type, status, code, versionAfter, at}로 줄이므로, 종료 뒤 재전송은 처음 영수증(receipt)이 아니라 축소된 결과다.
    const dup = send(h, r, 'B', '먹었어', { commandId: 'keep-me' });
    expect(dup.duplicate).toBe(true);
    expect(dup.outcome).toEqual({
      commandId: 'keep-me',
      type: 'send',
      status: 'accepted',
      versionAfter: keep.outcome.versionAfter,
      at: keep.outcome.at,
    });
    expect(dup.outcome.receipt).toBeUndefined();
    expect(JSON.stringify(dup)).not.toContain('먹었어');
    expect(JSON.stringify(dup)).not.toContain('사랑해');
    const stored = h.db.prepare('SELECT outcome_json FROM core_commands').all().map((x) => String(x.outcome_json)).join('\n');
    expect(stored).not.toContain('먹었어');
    expect(stored).not.toContain('사랑해');
    const roomRow = JSON.stringify(h.db.prepare('SELECT * FROM wm_rooms').all());
    expect(roomRow).not.toContain('먹었어');
  });

  it('end와 send 경합: 커밋 순서대로 처리', () => {
    // 1) send가 먼저 커밋 → end(옛 버전이어도)가 그 뒤 → 집계에 포함
    const h = makeHarness();
    const r = activeRoom(h);
    const v = version(h, r.roomId);
    expect(send(h, r, 'B', '사랑해', { version: v }).outcome.status).toBe('accepted');
    const e = cmd(h, r, 'A', 'end', {}, { version: v });
    expect(e.outcome.status).toBe('accepted');
    expect(viewOf(h, r, 'A').ended?.receipt.lines.map((l) => l.lexemeId)).toEqual(['사랑']);

    // 2) end가 먼저 커밋 → 같은 버전의 send도 ROOM_CLOSED, 최신 버전으로 다시 보내도 ROOM_CLOSED
    //    4단계(ARCHITECTURE 9.1 S10)로 기대가 바뀜: 닫힌 방 판정(adapter.isClosed)이 버전 검사보다 먼저라
    //    늦게 온 전송은 STALE_VERSION("다시 보내 주세요")이 아니라 ROOM_CLOSED다.
    const h2 = makeHarness();
    const r2 = activeRoom(h2);
    const v2 = version(h2, r2.roomId);
    expect(cmd(h2, r2, 'A', 'end', {}, { version: v2 }).outcome.status).toBe('accepted');
    const late = send(h2, r2, 'B', '사랑해', { version: v2 });
    expect(late.outcome.code).toBe('ROOM_CLOSED');
    expect((late.view as WMView).phase).toBe('ended');
    expect(send(h2, r2, 'B', '사랑해').outcome.code).toBe('ROOM_CLOSED');
    expect(viewOf(h2, r2, 'A').ended?.receipt.lines).toEqual([]);
  });

  it('로비에서도 종료 가능(시작 시각 없음, 빈 집계)', () => {
    const h = makeHarness();
    const r = lobby(h);
    const e = cmd(h, r, 'B', 'end', {});
    expect(e.outcome.status).toBe('accepted');
    const v = viewOf(h, r, 'A');
    expect(v.phase).toBe('ended');
    expect(v.ended?.receipt.startedAt).toBeNull();
    expect(v.ended?.receipt.lines).toEqual([]);
    expect(v.ended?.by).toBe('B');
  });

  it('가짜 시계: 20분 만료 → expired, 24시간 뒤 purge → 모든 wm_/core_ 행 삭제', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    send(h, r, 'A', '저녁 먹었어?', { commandId: 'm1' });
    h.clock.advance(SESSION_MS - 1);
    expect(h.core.tick()).toEqual({ changed: [], purged: [] });
    expect(viewOf(h, r, 'A').phase).toBe('active');
    h.clock.advance(1);
    // tick 전이라도 서버 시각으로 20분이 지나면 전송 거절·읽기 닫힘
    expect(send(h, r, 'B', '먹었어').outcome.code).toBe('ROOM_CLOSED');
    expect(viewOf(h, r, 'A').messages).toEqual([]);
    const v0 = version(h, r.roomId);
    const t = h.core.tick();
    expect(t.changed.map((c) => c.seatId).sort()).toEqual(['A', 'B']);
    expect(version(h, r.roomId)).toBe(v0 + 1);
    const v = viewOf(h, r, 'B');
    expect(v.phase).toBe('ended');
    expect(v.ended?.reason).toBe('expired');
    expect(v.ended?.by).toBeNull();
    expect(v.ended?.purgeAt).toBe(h.clock.t + RETENTION_MS);
    expect(v.ended?.receipt.lines.map((l) => l.lexemeId)).toEqual(['먹다', '저녁']);
    expect(rowCount(h, 'wm_messages')).toBe(0);
    expect(rowCount(h, 'wm_ledger')).toBe(0);
    expect(rowCount(h, 'wm_balances')).toBe(0);

    h.clock.advance(RETENTION_MS - 1);
    expect(h.core.tick().purged).toEqual([]);
    h.clock.advance(1);
    const p = h.core.tick();
    expect(p.purged).toEqual([{ gameId: GAME_ID, roomId: r.roomId }]);
    for (const tb of ALL_TABLES) expect(rowCount(h, tb)).toBe(0);
    expect(h.core.view(GAME_ID, r.roomId, 'A')).toBeNull();
    expectRoomError(() => h.core.resume(GAME_ID, r.roomId, r.keys.A), 'ROOM_NOT_FOUND');
    expectRoomError(() => h.core.join(GAME_ID, r.code), 'ROOM_NOT_FOUND');
    const after = send(h, r, 'A', '저녁 먹었어?', { commandId: 'm1', version: v0 + 1 });
    expect(after.view).toBeNull();
    expect(after.outcome.code).toBe('ROOM_NOT_FOUND');
    for (const tb of ALL_TABLES) expect(rowCount(h, tb)).toBe(0);
  });

  it('만료 시각이 지난 뒤 tick 전에 누른 종료는 expired로 닫힌다', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    h.clock.advance(SESSION_MS + 5);
    const e = cmd(h, r, 'A', 'end', {});
    expect(e.outcome.receipt).toEqual({ kind: 'end', at: h.clock.t, reason: 'expired' });
    expect(viewOf(h, r, 'A').ended?.by).toBeNull();
    expect(h.core.tick().changed).toEqual([]);
  });

  it('방 하나의 만료 처리 실패가 다른 방의 만료를 막지 않는다', () => {
    // 4단계(ARCHITECTURE 9.1 S7)로 바뀜: 전에는 '사전을 불러올 수 없음'으로 실패를 만들었지만 이제 그 경우에도
    // 종료가 성공해야 한다(review.test.ts S7). 여기서는 종료 기록(st.finish)이 한 방에서만 실패하게 만들어 격리를 확인한다.
    const h = makeHarness();
    const good = activeRoom(h);
    const bad = activeRoom(h);
    send(h, good, 'A', '저녁');
    const orig = WmStore.prototype.finish;
    WmStore.prototype.finish = function (this: WmStore, roomId: string, ...rest: Parameters<WmStore['finish']> extends [string, ...infer R] ? R : never) {
      if (roomId === bad.roomId) throw new Error('쓰기 실패 흉내');
      return orig.call(this, roomId, ...rest);
    };
    h.clock.advance(SESSION_MS);
    const origErr = console.error;
    const errs: string[] = [];
    console.error = (m: string) => errs.push(m);
    try {
      const t = h.core.tick();
      expect([...new Set(t.changed.map((c) => c.roomId))]).toEqual([good.roomId]);
    } finally {
      console.error = origErr;
      WmStore.prototype.finish = orig;
    }
    expect(errs.length).toBe(1);
    expect(viewOf(h, good, 'A').phase).toBe('ended');
    expect(String(h.db.prepare('SELECT phase FROM wm_rooms WHERE room_id = ?').get(bad.roomId)?.phase)).toBe('active');
    // 고쳐지면 다음 tick에 닫힌다
    expect(h.core.tick().changed.map((c) => c.roomId)).toContain(bad.roomId);
  });

  it('시작하지 않은 로비는 생성 6시간 뒤 삭제, 그 전에도 기한이 지나면 입장 불가', () => {
    const h = makeHarness();
    const a = h.core.create(GAME_ID, {}, null);
    const code = (a.view as WMView).code;
    h.clock.advance(LOBBY_TTL_MS - 1);
    expect(h.core.tick().purged).toEqual([]);
    h.clock.advance(1);
    expectRoomError(() => h.core.join(GAME_ID, code), 'ROOM_CLOSED');
    expect(h.core.tick().purged).toEqual([{ gameId: GAME_ID, roomId: a.roomId }]);
    for (const tb of ALL_TABLES) expect(rowCount(h, tb)).toBe(0);
    // 진행 중인 방은 6시간 규칙과 무관
    const h2 = makeHarness();
    const r2 = activeRoom(h2);
    h2.clock.advance(SESSION_MS - 10);
    expect(h2.core.tick().purged).toEqual([]);
    expect(viewOf(h2, r2, 'A').phase).toBe('active');
  });
});

describe('새 판·사전 버전·접속 상태', () => {
  it('rematchOf: 끝난 방 좌석만, 옛 방에 코드 기록·알림, 새 방은 빈 이력·1:1', () => {
    const h = makeHarness();
    const r = activeRoom(h, { cardId: 'apology-night' });
    send(h, r, 'A', '사랑해');
    expectRoomError(() => h.core.create(GAME_ID, { rematchOf: r.roomId }, r.B), 'REMATCH_NOT_ENDED');
    cmd(h, r, 'A', 'end', {});
    expectRoomError(() => h.core.create(GAME_ID, { rematchOf: r.roomId }, null), 'REMATCH_FORBIDDEN');
    const other = activeRoom(h);
    expectRoomError(() => h.core.create(GAME_ID, { rematchOf: r.roomId }, other.A), 'REMATCH_FORBIDDEN');
    expectRoomError(() => h.core.create(GAME_ID, { rematchOf: 42 }, r.B), 'INVALID_OPTIONS');
    h.events.length = 0;
    const nr = h.core.create(GAME_ID, { rematchOf: r.roomId }, r.B);
    const nv = nr.view as WMView;
    expect(nr.seatId).toBe('A'); // 새 방을 연 사람이 첫 좌석
    expect(nv.phase).toBe('lobby');
    expect(nv.cardId).toBe('apology-night'); // 카드 이어받기
    expect(Object.values(nv.pockets.mine).every((n) => n === 1)).toBe(true);
    expect(nv.messages).toEqual([]);
    expect(h.events).toEqual([r.roomId]);
    expect(viewOf(h, r, 'A').ended?.rematchCode).toBe(nv.code);
    expectRoomError(() => h.core.create(GAME_ID, { rematchOf: r.roomId }, r.A), 'REMATCH_EXISTS');
    // 옛 방 사람이 그 코드로 들어간다
    const j = h.core.join(GAME_ID, nv.code);
    expect(j.seatId).toBe('B');
  });

  it('사전 버전 고정: 방 생성 시 버전으로 계속 분석(서버가 새 버전으로 바뀌어도)', () => {
    const db = new DatabaseSync(':memory:');
    const clock = new FakeClock();
    const h1 = makeHarness({ db, clock, currentDictVersion: 'fake-1' });
    const r = activeRoom(h1);
    h1.core.close();
    // 같은 DB로 서버 재시작, 새 방에는 fake-2 사용
    const h2 = makeHarness({ db, clock, currentDictVersion: 'fake-2' });
    expect(viewOf(h2, r, 'A').dictVersion).toBe('fake-1');
    const old = send(h2, r, 'A', '진짜 저녁', { dictVersion: 'fake-1' });
    expect((old.outcome.receipt as SendReceipt).moves).toEqual([{ lexemeId: '저녁', count: 1 }]);
    expect((old.outcome.receipt as SendReceipt).dictVersion).toBe('fake-1');
    // fake-2로 만든 미리보기는 그 방에서는 불일치
    expect(send(h2, r, 'A', '진짜', { dictVersion: 'fake-2' }).outcome.code).toBe('PREVIEW_MISMATCH');
    const r2 = activeRoom(h2);
    const v2 = viewOf(h2, r2, 'A');
    expect(v2.dictVersion).toBe('fake-2');
    expect(v2.rulesVersion).toBe('fake-rules-2');
    expect(Object.keys(v2.pockets.mine)).toContain('진짜');
    const nw = send(h2, r2, 'A', '진짜 저녁', { dictVersion: 'fake-2' });
    expect((nw.outcome.receipt as SendReceipt).moves).toEqual([
      { lexemeId: '저녁', count: 1 },
      { lexemeId: '진짜', count: 1 },
    ]);
  });

  it('dictVersion 옵션은 allowDictOverride일 때만', () => {
    const h = makeHarness();
    expectRoomError(() => h.core.create(GAME_ID, { dictVersion: 'fake-2' }, null), 'INVALID_OPTIONS');
    const h2 = makeHarness({ allowDictOverride: true });
    const a = h2.core.create(GAME_ID, { dictVersion: 'fake-2' }, null);
    expect((a.view as WMView).dictVersion).toBe('fake-2');
    expectRoomError(() => h2.core.create(GAME_ID, { dictVersion: 'nope' }, null), 'UNKNOWN_DICT');
    expect(rowCount(h2, 'core_rooms')).toBe(1);
  });

  it('seats.connected는 presence 주입값', () => {
    const h = makeHarness();
    const r = lobby(h);
    h.online.set(r.roomId, new Set(['B']));
    const v = viewOf(h, r, 'A');
    expect(v.seats.A.connected).toBe(false);
    expect(v.seats.B.connected).toBe(true);
    expect(v.seats.B.joined).toBe(true);
  });

  it('명령 ID는 좌석별 네임스페이스(같은 ID라도 좌석이 다르면 별개)', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const id = newCommandId('shared');
    expect(send(h, r, 'A', '저녁', { commandId: id }).outcome.status).toBe('accepted');
    const b = send(h, r, 'B', '사랑해', { commandId: id });
    expect(b.duplicate).toBe(false);
    expect(b.outcome.status).toBe('accepted');
  });
});
