/**
 * M5 손 내밀기·몰아서 반환·즉시 종료·집계·원문 삭제·보관 만료(실제 엔진, 테스트 시계).
 *
 * - 손 내밀기를 무시·숨기기·거두기 해도 잔액은 그대로(강제 양도 없음).
 * - 몰아서 반환: 받은 낱말 여러 개를 한 메시지로 되돌려 쓰기 → 수락.
 * - 한쪽 즉시 종료 → 이후 send는 ROOM_CLOSED, 상대 뷰도 ended. 종료·전송 경합은 서버 커밋 순서로 판정.
 * - 집계 영수증 = 종료 전 수락 영수증들로 독립 계산한 값.
 * - 원문 즉시 삭제: 종료 직후 SQLite 모든 테이블 모든 TEXT 열에 원문·canonical이 없다(core_commands outcome_json 포함).
 * - 테스트 시계: 24시간 뒤 tick → 방·집계·좌석·명령 기록 삭제, 6시간 지난 로비 삭제, 20분 만료 → 'expired' 집계.
 * - 남은 1분은 강제가 아님(그 구간에도 send 수락).
 * - 실제 WebSocket 서버 경로에서 콘솔 출력을 가로채 원문이 없는지 확인. 집계·뷰·종료 화면 문구에 평가 문구가 없는지 확인.
 * - 4단계(ARCHITECTURE 9.1 S1): 파일 DB(서버의 openDb: WAL·secure_delete)로 띄운 실제 서버에서 종료 뒤 .sqlite·-wal·-shm 파일 바이트에
 *   원문 UTF-8이 0건, 24시간 삭제 뒤 집계 JSON도 0건. (행이 지워져도 빈 페이지·WAL에 바이트가 남던 결함)
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RoomError } from '../../packages/room-core/src/contracts.ts';
import {
  GAME_ID,
  LAST_CALL_MS,
  RETENTION_MS,
  SESSION_MS,
  type AggregateReceipt,
  type Seat,
  type SendReceipt,
  type WMView,
} from '../../packages/word-mass/src/contracts.ts';
import { LOBBY_TTL_MS } from '../../packages/word-mass/src/adapter/wordMassAdapter.ts';
import {
  BASELINE,
  FakeClock,
  activeRoom,
  aggregateFromReceipts,
  clientDraft,
  command,
  countRows,
  dbBalances,
  envOf,
  findInTextColumns,
  initialMap,
  lobbyRoom,
  makeRealHarness,
  realDict,
  sendText,
  settle,
  startRealServer,
  textColumns,
  viewOf,
  writeOut,
  wsLobby,
  wsSend,
  wsStart,
  type RealHarness,
  type Room,
  type RunningServer,
} from './helpers.ts';

const dict = realDict();
const ids = dict.movingIds;
const summary: Record<string, unknown> = { dictVersion: dict.version };
afterAll(() => {
  writeOut('m5-summary.json', summary);
});

/** 평가 문구(관계·감정 판정, 승패·점수) */
const EVALUATIVE = ['용서', '화해', '점수', '승패', '승리', '패배', '이겼', '등급', '순위', '우승', 'score', 'winner', 'loser'];

/** 뷰에서 사전 낱말(주머니 키, 집계 줄의 표제어 id·표제어·뜻 이름)을 뺀 나머지 JSON — 서버가 만든 문구·필드만 남는다 */
function systemText(v: WMView): string {
  return JSON.stringify(v, (key, value) => {
    if (key === 'pockets') return undefined;
    if (key === 'lexemeId' || key === 'headword' || key === 'senseLabel') return undefined;
    if (key === 'oneWay' && Array.isArray(value)) return value.length;
    return value;
  });
}

function aggregateOf(h: RealHarness, r: Room, seat: Seat = 'A'): AggregateReceipt {
  const v = viewOf(h, r, seat);
  expect(v.phase).toBe('ended');
  return v.ended?.receipt as AggregateReceipt;
}

/** 서버 집계에서 표시용 이름(headword·senseLabel)을 뺀 줄 */
function strip(agg: AggregateReceipt) {
  return agg.lines.map(({ headword: _h, senseLabel: _s, ...rest }) => rest);
}

describe('M5 손 내밀기: 무시·숨기기·거두기는 잔액을 바꾸지 않는다(강제 양도 없음)', () => {
  it('A가 [미안]에 손 내밂 → B 무시(다른 말만 보냄) → B 숨김 → A 거둠: [미안] 끝까지 1:1, 버전은 보내기에서만 오름', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    const bal0 = dbBalances(h.db, r.roomId);
    const v0 = Number(h.db.prepare('SELECT version FROM core_rooms WHERE room_id = ?').get(r.roomId)?.version);
    const steps: Array<Record<string, unknown>> = [];

    const sig = command(h, r, 'A', 'signal', { lexemeId: '미안' });
    expect(sig.outcome.status).toBe('accepted');
    expect(sig.outcome.versionAfter).toBe(v0);
    expect(dbBalances(h.db, r.roomId)).toEqual(bal0);
    expect(viewOf(h, r, 'B').signals.theirs?.lexemeId).toBe('미안');
    expect(viewOf(h, r, 'A').signals.mine?.lexemeId).toBe('미안');
    steps.push({ step: '손 내밀기', version: sig.outcome.versionAfter, 미안: '1:1' });

    // 무시: B는 다른 말만 보낸다
    const ignore = sendText(h, r, 'B', '고마워');
    expect(ignore.res.outcome.status).toBe('accepted');
    expect((ignore.res.outcome.receipt as SendReceipt).moves).toEqual([{ lexemeId: '고맙다', count: 1 }]);
    expect(dbBalances(h.db, r.roomId)['미안']).toEqual({ A: 1, B: 1 });
    steps.push({ step: 'B 무시(고마워)', version: ignore.res.outcome.versionAfter, 미안: '1:1', 고맙다: '2:0' });

    // 숨기기: B 화면에서만 사라짐, A는 계속 자기 요청을 본다
    const hide = command(h, r, 'B', 'hideSignal', {});
    expect(hide.outcome.status).toBe('accepted');
    expect(hide.outcome.versionAfter).toBe(v0 + 1);
    expect(viewOf(h, r, 'B').signals.theirs).toBeNull();
    expect(viewOf(h, r, 'A').signals.mine?.lexemeId).toBe('미안');
    expect(JSON.stringify(viewOf(h, r, 'A'))).not.toContain('hidden');
    expect(command(h, r, 'B', 'hideSignal', {}).outcome.code).toBe('NO_SIGNAL');
    expect(command(h, r, 'A', 'signal', { lexemeId: '사랑' }).outcome.code).toBe('SIGNAL_ACTIVE');
    steps.push({ step: 'B 숨김', version: hide.outcome.versionAfter, 미안: '1:1' });

    // 거두기
    const wd = command(h, r, 'A', 'withdrawSignal', {});
    expect(wd.outcome.status).toBe('accepted');
    expect(viewOf(h, r, 'A').signals.mine).toBeNull();
    expect(viewOf(h, r, 'B').signals.theirs).toBeNull();
    steps.push({ step: 'A 거둠', version: wd.outcome.versionAfter, 미안: '1:1' });

    const bal = dbBalances(h.db, r.roomId);
    expect(bal['미안']).toEqual({ A: 1, B: 1 });
    const changed = ids.filter((id) => bal[id].A !== bal0[id].A);
    expect(changed).toEqual(['고맙다']);
    expect(countRows(h.db, 'wm_ledger', r.roomId)).toBe(1);

    // 손 내민 채 20분이 지나도 양도는 없다(만료 집계에 [미안] 줄 없음)
    command(h, r, 'A', 'signal', { lexemeId: '미안' });
    h.clock.advance(SESSION_MS);
    h.core.tick();
    const agg = aggregateOf(h, r, 'B');
    expect(agg.reason).toBe('expired');
    expect(agg.lines.map((l) => l.lexemeId)).toEqual(['고맙다']);
    summary.signals = { steps, changedLexemes: changed, expiredWithSignal: agg.lines.map((l) => l.lexemeId) };
  });
});

describe('M5 몰아서 반환', () => {
  it('B가 받은 낱말 다섯 개를 한 메시지로 되돌려 씀 → 수락, 모두 1:1로 돌아옴, 집계는 반대 방향 반환 1·한 방향 아님', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    const receipts: SendReceipt[] = [];
    for (const t of ['저녁 먹었어?', '조금만 더 기다려', '미안해']) {
      const { res } = sendText(h, r, 'A', t);
      expect(res.outcome.status).toBe('accepted');
      receipts.push(res.outcome.receipt as SendReceipt);
    }
    const five = ['기다리다', '먹다', '미안', '저녁', '조금'];
    for (const id of five) expect(dbBalances(h.db, r.roomId)[id]).toEqual({ A: 0, B: 2 });
    const back = sendText(h, r, 'B', '미안해, 저녁 먹고 조금만 기다려');
    expect(back.res.outcome.status).toBe('accepted');
    const rc = back.res.outcome.receipt as SendReceipt;
    receipts.push(rc);
    expect(rc.moves).toEqual(five.map((lexemeId) => ({ lexemeId, count: 1 })));
    expect(dbBalances(h.db, r.roomId)).toEqual(initialMap(ids));
    expect(command(h, r, 'A', 'end', {}).outcome.status).toBe('accepted');
    const agg = aggregateOf(h, r);
    expect(strip(agg)).toEqual(aggregateFromReceipts(receipts).lines);
    for (const l of agg.lines) {
      expect(l).toMatchObject({ sentAtoB: 1, sentBtoA: 1, returned: 1, firstDirection: 'AtoB', oneWay: false, final: { A: 1, B: 1 } });
    }
    expect(agg.oneWay).toEqual([]);
    summary.bulkReturn = { returnedInOneMessage: rc.moves.length, lines: agg.lines.length, oneWay: agg.oneWay };
  });
});

describe('M5 즉시 종료·경합·집계·원문 삭제', () => {
  it('한쪽 즉시 종료 → 이후 send·ack·signal·end 모두 ROOM_CLOSED, 상대 뷰도 ended(메시지 없음)', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    expect(sendText(h, r, 'A', '저녁 먹었어?').res.outcome.status).toBe('accepted');
    const end = command(h, r, 'B', 'end', {});
    expect(end.outcome.receipt).toEqual({ kind: 'end', at: h.clock.t, reason: 'manual' });
    expect(sendText(h, r, 'B', '응, 방금 먹었어').res.outcome.code).toBe('ROOM_CLOSED');
    expect(sendText(h, r, 'A', '고마워').res.outcome.code).toBe('ROOM_CLOSED');
    expect(command(h, r, 'A', 'ack', { seq: 1 }).outcome.code).toBe('ROOM_CLOSED');
    expect(command(h, r, 'A', 'signal', { lexemeId: '사랑' }).outcome.code).toBe('ROOM_CLOSED');
    expect(command(h, r, 'A', 'end', {}).outcome.code).toBe('ROOM_CLOSED');
    for (const s of ['A', 'B'] as const) {
      const v = viewOf(h, r, s);
      expect(v.phase).toBe('ended');
      expect(v.messages).toEqual([]);
      expect(v.ended).toMatchObject({ reason: 'manual', by: 'B', at: h.clock.t, purgeAt: h.clock.t + RETENTION_MS });
    }
  });

  it('경합은 커밋 순서: end 먼저 → send ROOM_CLOSED(집계 제외) / send 먼저 → 집계에 포함', () => {
    // end 먼저
    const h1 = makeRealHarness();
    const r1 = activeRoom(h1);
    const v1 = Number(h1.db.prepare('SELECT version FROM core_rooms WHERE room_id = ?').get(r1.roomId)?.version);
    expect(command(h1, r1, 'A', 'end', {}, { version: v1 }).outcome.status).toBe('accepted');
    const late = sendText(h1, r1, 'B', '사랑해', { version: v1 });
    // 4단계(9.1 S10): 닫힌 방 판정이 버전 검사보다 먼저 → 종료 전 버전으로 온 send도 STALE_VERSION이 아니라 ROOM_CLOSED
    expect(late.res.outcome.code).toBe('ROOM_CLOSED');
    const late2 = sendText(h1, r1, 'B', '사랑해');
    expect(late2.res.outcome.code).toBe('ROOM_CLOSED');
    expect(aggregateOf(h1, r1).lines).toEqual([]);
    expect(aggregateOf(h1, r1).messageCount).toEqual({ A: 0, B: 0 });
    // send 먼저
    const h2 = makeRealHarness();
    const r2 = activeRoom(h2);
    const first = sendText(h2, r2, 'B', '사랑해');
    expect(first.res.outcome.status).toBe('accepted');
    expect(command(h2, r2, 'A', 'end', {}).outcome.status).toBe('accepted');
    const agg2 = aggregateOf(h2, r2);
    expect(agg2.lines).toHaveLength(1);
    expect(agg2.lines[0]).toMatchObject({ lexemeId: '사랑', sentBtoA: 1, sentAtoB: 0, final: { A: 2, B: 0 } });
    summary.raceInProcess = { endFirst: late2.res.outcome.code, sendFirst: 'included' };
  });

  it('집계 영수증 = 종료 전 수락 영수증들로 독립 계산(송신 A→B·B→A·반대 방향 반환·한 방향만·끝 잔액·메시지 수)', () => {
    const h = makeRealHarness();
    const r = activeRoom(h, { cardId: 'apology-night' });
    const script: Array<[Seat, string]> = [
      ['A', '저녁 먹었어?'],
      ['B', '응, 방금 먹었어'],
      ['A', '조금만 더 기다려'],
      ['B', '내가 얼마나 더 기다려야 해?'],
      ['A', '미안해'],
      ['B', '아직도 뭐가 미안한지 몰라?'],
      ['A', '사랑해, 진짜 사랑해'], // 거절(INSUFFICIENT) — 집계 제외
      ['B', '사랑해'],
      ['A', '사랑해, 진짜 사랑해'],
      ['B', 'ㅋㅋ'],
      ['A', '먼저 사과할게'],
    ];
    const receipts: SendReceipt[] = [];
    let rejected = 0;
    for (const [seat, text] of script) {
      h.clock.advance(15_000);
      const { res } = sendText(h, r, seat, text);
      if (res.outcome.status === 'accepted') receipts.push(res.outcome.receipt as SendReceipt);
      else rejected += 1;
    }
    expect(rejected).toBe(1);
    const balBefore = dbBalances(h.db, r.roomId);
    const startedAt = viewOf(h, r, 'A').startedAt;
    h.clock.advance(1000);
    const end = command(h, r, 'A', 'end', {});
    expect(end.outcome.status).toBe('accepted');
    const agg = aggregateOf(h, r, 'B');
    const ind = aggregateFromReceipts(receipts);
    expect(strip(agg)).toEqual(ind.lines);
    expect(agg.oneWay).toEqual(ind.oneWay);
    expect(agg.totalMoved).toEqual(ind.totalMoved);
    expect(agg.messageCount).toEqual(ind.messageCount);
    for (const l of agg.lines) expect(l.final).toEqual(balBefore[l.lexemeId]);
    expect(agg).toMatchObject({
      dictVersion: 'wm-dict-1.1',
      rulesVersion: 'wm-rules-1',
      cardId: 'apology-night',
      startedAt,
      endedAt: h.clock.t,
      reason: 'manual',
      endedBy: 'A',
    });
    // 표시 이름은 사전 표제어·뜻 이름
    for (const l of agg.lines) {
      const lx = dict.moving.get(l.lexemeId)!;
      expect(l.headword).toBe(lx.headword);
      expect(l.senseLabel).toBe(lx.senseLabel);
    }
    // 계약 키만 있다(평가 항목 없음)
    expect(Object.keys(agg).sort()).toEqual(
      ['cardId', 'dictVersion', 'endedAt', 'endedBy', 'lines', 'messageCount', 'oneWay', 'reason', 'rulesVersion', 'startedAt', 'totalMoved'].sort(),
    );
    for (const l of agg.lines) {
      for (const k of Object.keys(l)) {
        expect(['lexemeId', 'headword', 'senseLabel', 'sentAtoB', 'sentBtoA', 'returned', 'firstDirection', 'oneWay', 'final']).toContain(k);
      }
    }
    summary.aggregate = {
      acceptedReceipts: receipts.length,
      rejected,
      lines: agg.lines.map((l) => `${l.lexemeId} A→B ${l.sentAtoB} B→A ${l.sentBtoA} 반환 ${l.returned} ${l.oneWay ? '한 방향' : '왕복'} 끝 ${l.final.A}:${l.final.B}`),
      oneWay: agg.oneWay,
      totalMoved: agg.totalMoved,
      messageCount: agg.messageCount,
    };
  });

  it('원문 즉시 삭제: 종료 직후 모든 테이블 모든 TEXT 열에 원문·canonical이 없다(core_commands.outcome_json 포함)', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    const texts = [
      '저녁 먹었어?',
      '응, 방금 먹었어',
      '조금만 더 기다려',
      '사\u200B랑해 정말로',
      '\u1109\u1161\u1105\u1161\u11BC\u1112\u1162, 진짜 사랑해',
      '불이 꺼졌어',
      '내일 영화 볼래?',
    ];
    const needles = new Set<string>();
    let accepted = 0;
    for (const [i, t] of texts.entries()) {
      const seat: Seat = i % 2 === 0 ? 'A' : 'B';
      const { draft, res } = sendText(h, r, seat, t, { choices: [{ surface: '꺼졌어', lexemeId: '꺼지다#불' }] });
      needles.add(t);
      needles.add(draft.analysis.canonical);
      if (res.outcome.status === 'accepted') accepted += 1;
    }
    expect(accepted).toBeGreaterThanOrEqual(5);
    // 종료 전에는 wm_messages.text에 있다(검색이 실제로 작동함을 확인)
    const pre = findInTextColumns(h.db, [...needles]);
    expect(pre.length).toBeGreaterThan(0);
    expect(new Set(pre.map((x) => `${x.table}.${x.column}`))).toEqual(new Set(['wm_messages.text']));
    expect(command(h, r, 'A', 'end', {}).outcome.status).toBe('accepted');
    const cols = textColumns(h.db);
    const post = findInTextColumns(h.db, [...needles]);
    expect(post).toEqual([]);
    for (const t of ['wm_messages', 'wm_ledger', 'wm_signals', 'wm_balances']) expect(countRows(h.db, t, r.roomId)).toBe(0);
    // 남는 것: 방 행(집계), core 좌석·명령 기록(원문 없음)
    expect(countRows(h.db, 'wm_rooms', r.roomId)).toBe(1);
    expect(countRows(h.db, 'core_commands', r.roomId)).toBeGreaterThan(0);
    summary.textDeletion = {
      needles: needles.size,
      textColumns: cols.map((c) => `${c.table}.${c.column}`),
      hitsBeforeEnd: pre.length,
      hitsAfterEnd: post.length,
      remainingCoreCommands: countRows(h.db, 'core_commands', r.roomId),
    };
  });
});

describe('M5 시간: 20분 만료·남은 1분·24시간 삭제·6시간 로비 삭제(테스트 시계)', () => {
  it('남은 1분은 강제가 아니다: 19:00·19:59.999에 보내기 수락, 20:00 tick 전에도 send ROOM_CLOSED·메시지 숨김, tick → expired 집계', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    const startedAt = viewOf(h, r, 'A').startedAt as number;
    const endsAt = viewOf(h, r, 'A').endsAt as number;
    expect(endsAt - startedAt).toBe(SESSION_MS);
    const receipts: SendReceipt[] = [];
    h.clock.t = endsAt - LAST_CALL_MS;
    const r1 = sendText(h, r, 'A', '저녁 먹었어?');
    expect(r1.res.outcome.status).toBe('accepted');
    receipts.push(r1.res.outcome.receipt as SendReceipt);
    h.clock.t = endsAt - 1;
    const r2 = sendText(h, r, 'B', '응, 방금 먹었어');
    expect(r2.res.outcome.status).toBe('accepted');
    receipts.push(r2.res.outcome.receipt as SendReceipt);
    expect(viewOf(h, r, 'A').phase).toBe('active');
    // 20분 정각: tick 전이라도 닫힘
    h.clock.t = endsAt;
    expect(sendText(h, r, 'A', '고마워').res.outcome.code).toBe('ROOM_CLOSED');
    expect(viewOf(h, r, 'B').messages).toEqual([]);
    const t = h.core.tick();
    expect(t.changed.map((c) => c.roomId)).toContain(r.roomId);
    const v = viewOf(h, r, 'B');
    expect(v.phase).toBe('ended');
    expect(v.ended).toMatchObject({ reason: 'expired', by: null, at: endsAt, purgeAt: endsAt + RETENTION_MS });
    const agg = v.ended?.receipt as AggregateReceipt;
    expect(agg.reason).toBe('expired');
    expect(agg.endedBy).toBeNull();
    expect(strip(agg)).toEqual(aggregateFromReceipts(receipts).lines);
    expect(findInTextColumns(h.db, ['저녁 먹었어?', '응, 방금 먹었어'])).toEqual([]);
    summary.expiry = {
      sessionMs: SESSION_MS,
      acceptedAt: ['19:00', '19:59.999'],
      at2000BeforeTick: 'ROOM_CLOSED',
      reason: agg.reason,
      lines: agg.lines.length,
      purgeAfterMs: (v.ended?.purgeAt as number) - (v.ended?.at as number),
    };
  });

  it('20분이 지난 뒤 tick 전에 누가 end를 보내도 만료(expired)로 닫힌다(누가 끝냈는지 기록하지 않음)', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    const endsAt = viewOf(h, r, 'A').endsAt as number;
    h.clock.t = endsAt + 500;
    const end = command(h, r, 'B', 'end', {});
    expect(end.outcome.receipt).toEqual({ kind: 'end', at: endsAt + 500, reason: 'expired' });
    expect(viewOf(h, r, 'A').ended).toMatchObject({ reason: 'expired', by: null });
    expect(h.core.tick().changed).toEqual([]);
  });

  it('종료 뒤 24시간: 직전까지는 집계가 남고, 24시간 tick → 방·집계·좌석·명령 기록 삭제(resume·명령도 ROOM_NOT_FOUND)', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    expect(sendText(h, r, 'A', '사랑해').res.outcome.status).toBe('accepted');
    expect(command(h, r, 'A', 'end', {}).outcome.status).toBe('accepted');
    const endedAt = h.clock.t;
    const counts = () => ({
      core_rooms: countRows(h.db, 'core_rooms', r.roomId),
      core_seats: countRows(h.db, 'core_seats', r.roomId),
      core_commands: countRows(h.db, 'core_commands', r.roomId),
      wm_rooms: countRows(h.db, 'wm_rooms', r.roomId),
    });
    const before = counts();
    expect(before).toEqual({ core_rooms: 1, core_seats: 2, core_commands: 4, wm_rooms: 1 });
    h.clock.t = endedAt + RETENTION_MS - 1;
    expect(h.core.tick().purged).toEqual([]);
    expect(viewOf(h, r, 'A').ended?.receipt.lines).toHaveLength(1);
    h.clock.t = endedAt + RETENTION_MS;
    expect(h.core.tick().purged).toEqual([{ gameId: GAME_ID, roomId: r.roomId }]);
    expect(counts()).toEqual({ core_rooms: 0, core_seats: 0, core_commands: 0, wm_rooms: 0 });
    expect(h.core.view(GAME_ID, r.roomId, 'A')).toBeNull();
    let code = '';
    try {
      h.core.resume(GAME_ID, r.roomId, r.keys.A);
    } catch (e) {
      code = e instanceof RoomError ? e.code : 'other';
    }
    expect(code).toBe('ROOM_NOT_FOUND');
    expect(command(h, r, 'A', 'end', {}).outcome.code).toBe('ROOM_NOT_FOUND');
    // 전체 DB에 이 방 흔적 없음
    expect(findInTextColumns(h.db, [r.roomId, r.code])).toEqual([]);
    summary.retention24h = { before, at24hMinus1ms: 'kept', at24h: counts() };
  });

  it('시작하지 않은 로비는 생성 6시간 뒤 tick에서 삭제(직전까지는 남음, 6시간이 지나면 입장도 막힘)', () => {
    const h = makeRealHarness();
    const created = h.clock.t;
    const lone = h.core.create(GAME_ID, {}, null); // 상대가 오지 않은 로비
    const pair = lobbyRoom(h); // 둘 다 들어왔지만 시작하지 않은 로비
    h.clock.t = created + LOBBY_TTL_MS - 1;
    expect(h.core.tick().purged).toEqual([]);
    expect(countRows(h.db, 'wm_rooms')).toBe(2);
    h.clock.t = created + LOBBY_TTL_MS;
    let joinCode = '';
    try {
      h.core.join(GAME_ID, (lone.view as WMView).code);
    } catch (e) {
      joinCode = e instanceof RoomError ? e.code : 'other';
    }
    expect(joinCode).toBe('ROOM_CLOSED');
    const purged = h.core.tick().purged.map((p) => p.roomId).sort();
    expect(purged).toEqual([lone.roomId, pair.roomId].sort());
    for (const t of ['core_rooms', 'core_seats', 'core_commands', 'wm_rooms', 'wm_balances']) expect(countRows(h.db, t)).toBe(0);
    summary.lobby6h = { lobbyTtlMs: LOBBY_TTL_MS, purged: purged.length, joinAt6h: joinCode };
  });
});

describe('M5 실제 WebSocket 서버: 즉시 종료·상대 뷰·경합·서버 로그(콘솔)에 원문 없음·평가 문구 없음', () => {
  const clock = new FakeClock();
  let server: RunningServer;
  const captured: string[] = [];
  const spies: Array<{ mockRestore(): void }> = [];

  beforeAll(async () => {
    for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      spies.push(
        vi.spyOn(console, m).mockImplementation((...args: unknown[]) => {
          captured.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
        }),
      );
    }
    // log 옵션 없이 띄운다 → 서버 기본 로그(console.log)를 그대로 쓴다
    server = await startRealServer({ clock });
  });
  afterAll(async () => {
    await server.close();
    for (const s of spies) s.mockRestore();
  });

  const sentTexts: string[] = [];

  it('A 즉시 종료 → B 뷰가 ended로 바뀌고 B의 send는 ROOM_CLOSED, 원문 없음', async () => {
    const room = await wsLobby(server.port, { cardId: 'last-train' });
    await wsStart(room);
    for (const [seat, text] of [
      ['A', '하람아, 나 아직 버스야'],
      ['B', '지금 어디야? 막차 11:40이야'],
      ['A', '조금만 더 기다려'],
    ] as const) {
      const { res } = await wsSend(room, seat, text);
      expect(res.outcome.status).toBe('accepted');
      sentTexts.push(text);
      await settle(room, res.version);
    }
    // 거절되는 원문도 로그에 남지 않아야 한다
    for (const t of ['사랑해, 진짜 사랑해, 정말 사랑해', '비밀번호는 saranghae']) {
      const { res } = await wsSend(room, 'A', t);
      expect(res.outcome.status).toBe('rejected');
      sentTexts.push(t);
    }
    room.c.A.sendRaw('{"t":"cmd","text":"막차 놓치면 어떡해');
    await room.c.A.waitFor((m) => m.t === 'error');
    sentTexts.push('막차 놓치면 어떡해');
    const end = await room.c.A.cmd(envOf(room.roomId, 'ws-end-1', 0, 'end', {}));
    expect(end.outcome.status).toBe('accepted');
    const bv = await room.c.B.waitView((v) => v.phase === 'ended');
    const view = bv.view as WMView;
    expect(view.messages).toEqual([]);
    expect(view.ended).toMatchObject({ reason: 'manual', by: 'A' });
    const after = await wsSend(room, 'B', '거의 다 왔어');
    expect(after.res.outcome.code).toBe('ROOM_CLOSED');
    sentTexts.push('거의 다 왔어');
    expect(findInTextColumns(server.db, sentTexts)).toEqual([]);
    // 평가 문구 없음: 종료 뷰(양쪽)·집계. 사전 낱말(주머니 키·표제어 — 예: 이동어 [용서])은 사용자가 쓰는 말이라 빼고 본다
    for (const v of [view, room.c.A.view as WMView]) {
      const json = systemText(v);
      expect(json).toContain('"reason":"manual"');
      for (const w of EVALUATIVE) expect(json, w).not.toContain(w);
    }
    await Promise.all([room.c.A.close(), room.c.B.close()]);
  });

  it('end와 send를 거의 동시에(8판, 시작 순서 번갈아): 커밋 순서대로 판정 — send가 먼저면 집계 포함, end가 먼저면 ROOM_CLOSED·집계 제외', async () => {
    const results: string[] = [];
    for (let i = 0; i < 8; i++) {
      const room = await wsLobby(server.port);
      const v = await wsStart(room);
      const text = '사랑해';
      const draft = clientDraft(dict, text);
      const sendP = () => room.c.B.cmd(envOf(room.roomId, `race-s-${i}`, v, 'send', draft.payload));
      const endP = () => room.c.A.cmd(envOf(room.roomId, `race-e-${i}`, 0, 'end', {}));
      const [s, e] = i % 2 === 0 ? await Promise.all([sendP(), endP()]) : await Promise.all([endP(), sendP()]).then(([e2, s2]) => [s2, e2] as const);
      sentTexts.push(text);
      expect(e.outcome.status).toBe('accepted');
      const agg = (await room.c.B.waitView((vv) => vv.phase === 'ended')).view as WMView;
      const lines = agg.ended?.receipt.lines ?? [];
      if (s.outcome.status === 'accepted') {
        // send가 먼저 커밋: 버전 v+1, end는 그 뒤
        expect(s.outcome.versionAfter).toBe(v + 1);
        expect(e.outcome.versionAfter).toBe(v + 2);
        expect(lines.map((l) => [l.lexemeId, l.sentBtoA])).toEqual([['사랑', 1]]);
        results.push('send→end');
      } else {
        // end가 먼저 커밋되어 버전이 v+1 → 같은 v로 온 send는 (4단계 9.1 S10) 버전 검사 전에 닫힌 방 판정으로 ROOM_CLOSED(무변경).
        // 전에는 STALE_VERSION("다시 보내 주세요")이었다. 클라이언트가 최신 버전으로 다시 보내도 ROOM_CLOSED.
        expect(s.outcome.status).toBe('rejected');
        expect(s.outcome.code).toBe('ROOM_CLOSED');
        expect(e.outcome.versionAfter).toBe(v + 1);
        expect(lines).toEqual([]);
        const retry = await room.c.B.cmd(envOf(room.roomId, `race-r-${i}`, room.c.B.version, 'send', draft.payload));
        expect(retry.outcome.code).toBe('ROOM_CLOSED');
        results.push(`end→send(${s.outcome.code}, 재시도 ROOM_CLOSED)`);
      }
      expect(findInTextColumns(server.db, [text]).filter((x) => x.table === 'wm_messages')).toEqual([]);
      await Promise.all([room.c.A.close(), room.c.B.close()]);
    }
    summary.raceWebSocket = results;
  });

  it('20분 만료(tick)와 24시간 삭제(gone)도 WebSocket으로: 상대 뷰 ended(expired) → gone', async () => {
    const room = await wsLobby(server.port);
    await wsStart(room);
    const { res } = await wsSend(room, 'A', '내일 연락할게');
    expect(res.outcome.status).toBe('accepted');
    sentTexts.push('내일 연락할게');
    clock.advance(SESSION_MS);
    server.tickNow();
    const ended = (await room.c.B.waitView((v) => v.phase === 'ended')).view as WMView;
    expect(ended.ended?.reason).toBe('expired');
    expect(ended.ended?.receipt.lines.map((l) => l.lexemeId).sort()).toEqual(['내일', '연락']);
    clock.advance(RETENTION_MS);
    server.tickNow();
    expect(await room.c.A.waitFor((m) => m.t === 'gone')).toEqual({ t: 'gone', gameId: GAME_ID, roomId: room.roomId });
    expect(await room.c.B.waitFor((m) => m.t === 'gone')).toEqual({ t: 'gone', gameId: GAME_ID, roomId: room.roomId });
    await Promise.all([room.c.A.close(), room.c.B.close()]);
  });

  it('로그를 남기는 서버 오류 경로(방 사전을 불러올 수 없음 → INTERNAL)에서도 원문은 로그에 없고, 그래도 만료는 원문을 지우고 닫힌다', async () => {
    // 4단계(ARCHITECTURE 9.1 S7)로 기대가 바뀜: 전에는 사전을 불러올 수 없으면 만료 처리가 실패('만료 처리 실패' 로그)하고
    // 원문이 남았다. 이제 종료 처리는 사전 없이도 원문·원장·손 내밀기·잔액 행을 지우고 닫는다(집계 표제어는 id로 대신).
    const room = await wsLobby(server.port);
    const v = await wsStart(room);
    const ok = await wsSend(room, 'A', '내일 연락할게');
    expect(ok.res.outcome.status).toBe('accepted');
    sentTexts.push('내일 연락할게');
    // 시험용 조작: 방의 사전 버전을 없는 값으로 바꿔 어댑터가 예외를 내게 한다(서버의 오류 로그 경로를 실제로 지나가게)
    server.db.prepare("UPDATE wm_rooms SET dict_version = 'wm-dict-none' WHERE room_id = ?").run(room.roomId);
    const secret = '비밀 이야기 사랑해';
    sentTexts.push(secret);
    const before = captured.length;
    const res = await room.c.A.request({ t: 'cmd', env: envOf(room.roomId, 'ws-broken-1', ok.res.version, 'send', clientDraft(dict, secret).payload) });
    expect(res).toMatchObject({ t: 'error', code: 'INTERNAL' });
    expect(v).toBeLessThan(ok.res.version);
    clock.advance(SESSION_MS);
    server.tickNow();
    const lines = captured.slice(before);
    expect(lines.some((l) => l.includes('code=INTERNAL'))).toBe(true);
    expect(lines.some((l) => l.includes('만료 처리 실패'))).toBe(false);
    for (const l of lines) expect(l).not.toContain(secret);
    // 사전 없이도 닫혔다: 원문·원장·잔액 행 0, 상대 뷰 ended(집계 표제어는 id)
    for (const t of ['wm_messages', 'wm_ledger', 'wm_signals', 'wm_balances']) expect(countRows(server.db, t, room.roomId)).toBe(0);
    const ended = (await room.c.B.waitView((vv) => vv.phase === 'ended')).view as WMView;
    expect(ended.ended?.reason).toBe('expired');
    expect(ended.ended?.receipt.lines.map((l) => [l.lexemeId, l.headword]).sort()).toEqual([
      ['내일', '내일'],
      ['연락', '연락'],
    ]);
    expect(findInTextColumns(server.db, ['내일 연락할게', secret])).toEqual([]);
    await Promise.all([room.c.A.close(), room.c.B.close()]);
  });

  it('서버 콘솔 출력(가로챈 console.*)에 보낸 원문이 하나도 없다', () => {
    const all = captured.join('\n');
    for (const t of sentTexts) expect(all, t).not.toContain(t);
    for (const t of ['사랑해', '막차', '기다려', 'saranghae', '비밀']) expect(all).not.toContain(t);
    expect(captured.length).toBeGreaterThan(0);
    summary.serverLog = { capturedLines: captured.length, lines: captured.slice(0, 20), checkedTexts: sentTexts.length };
  });

  it('종료 화면 문구(apps/client/src/ended.ts, 주석 제외)에 평가 문구가 없다', () => {
    const path = fileURLToPath(new URL('../../apps/client/src/ended.ts', import.meta.url));
    const src = readFileSync(path, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .filter((l) => !l.trim().startsWith('//'))
      .join('\n');
    for (const w of EVALUATIVE) expect(src, w).not.toContain(w);
  });
});

describe('M5 파일 수준 원문 잔존(4단계 S1): 실제 서버 + 파일 DB(WAL·secure_delete)', () => {
  function scanFiles(path: string, needles: readonly string[]): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const f of [path, `${path}-wal`, `${path}-shm`]) {
      if (!existsSync(f)) continue;
      const buf = readFileSync(f);
      const hits = needles.filter((n) => buf.indexOf(Buffer.from(n, 'utf8')) >= 0);
      if (hits.length) out[f.slice(path.length) || '.sqlite'] = hits;
    }
    return out;
  }

  it('기준 대화 → 즉시 종료 뒤 .sqlite·-wal·-shm에 원문·canonical 0건, 24시간 삭제 뒤 집계 JSON 0건', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wm-m5-file-'));
    const path = join(dir, 'word-mass.sqlite');
    const clock = new FakeClock();
    const server = await startRealServer({ clock, dbPath: path, log: () => {} });
    try {
      expect(Number(server.db.prepare('PRAGMA secure_delete').get()?.secure_delete)).toBe(1);
      expect(String(server.db.prepare('PRAGMA journal_mode').get()?.journal_mode)).toBe('wal');
      const room = await wsLobby(server.port);
      await wsStart(room);
      const needles = new Set<string>();
      let accepted = 0;
      for (const step of BASELINE) {
        const { draft, res } = await wsSend(room, step.seat, step.text);
        // 짧은 원문(예: '미안해')은 다른 바이트와 우연히 겹칠 수 있어 5자 이상만 바늘로 쓴다
        if (step.text.length >= 5) needles.add(step.text);
        if (draft.analysis.canonical.length >= 5) needles.add(draft.analysis.canonical);
        if (res.outcome.status === 'accepted') accepted += 1;
        await settle(room, res.version);
      }
      expect(accepted).toBe(8);
      // 검사가 실제로 작동함: 종료 전에는 파일(WAL 또는 본 DB)에 원문이 있다
      expect(Object.keys(scanFiles(path, [...needles])).length).toBeGreaterThan(0);
      const end = await room.c.A.cmd(envOf(room.roomId, 'file-end', 0, 'end', {}));
      expect(end.outcome.status).toBe('accepted');
      expect(scanFiles(path, [...needles])).toEqual({});
      const agg = String(server.db.prepare('SELECT aggregate_json AS x FROM wm_rooms WHERE room_id = ?').get(room.roomId)?.x);
      expect(Object.keys(scanFiles(path, [agg])).length).toBeGreaterThan(0); // 집계는 24시간 남는다
      clock.advance(RETENTION_MS);
      expect(server.tickNow().purged.map((p) => p.roomId)).toContain(room.roomId);
      expect(scanFiles(path, [agg, ...needles])).toEqual({});
      await Promise.all([room.c.A.close(), room.c.B.close()]);
      // 서버를 닫은 뒤에도 없다
      await server.close();
      expect(scanFiles(path, [agg, ...needles])).toEqual({});
      summary.fileRemnant = { needles: needles.size, acceptedSends: accepted, afterEnd: 0, afterPurgeAggregate: 0, afterClose: 0 };
    } finally {
      await server.close(); // 두 번 불러도 된다(같은 Promise)
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
