/**
 * 4단계 회귀 테스트: 서버 독립 검토(ARCHITECTURE 9.1)의 재현 스크립트를 어댑터 + room-core 수준으로 옮겨 고정한다.
 * (가짜 분석기·가짜 사전. 파일 수준 S1은 apps/server/src/security.test.ts, 실제 엔진은 tests/acceptance/m5)
 *
 *  S2  종료 뒤 core_commands.outcome_json 축소(재현 r2_outcome_json_after_end)
 *  S6  방당 메시지 상한 MESSAGE_LIMIT(재현 r6_free_message_flood)
 *  S7  사전을 못 불러와도 종료가 원문을 지운다(재현 r7_finalize_stuck)
 *  S8  새 판 방이 지워지면 옛 방의 새 판 정보 비움(재현 r8 (4)) + rematch_room_id 멱등 마이그레이션
 *  S9  숨김은 그 판 동안 (요청자, 낱말)에 유지(재현 r8 (5))
 *  S10 종료 뒤 늦은 전송은 STALE이 아니라 ROOM_CLOSED(재현 r8 (3))
 *  S11 같은 commandId·다른 type → COMMAND_ID_REUSED(재현 r8 (2))
 *  S12 거절 detail에 사전 밖 문자열을 담지 않음(재현 r8 (6))
 */
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { RoomError, type CommandOutcome } from '../../../room-core/src/contracts.ts';
import { createRoomCore } from '../../../room-core/src/roomCore.ts';
import { GAME_ID, MAX_MESSAGES_PER_ROOM, SESSION_MS, type WMView } from '../contracts.ts';
import { FakeClock, fakeAnalyze } from './fakeEngine.testutil.ts';
import { WM_TABLES } from './schema.ts';
import {
  activeRoom,
  cmd,
  fakeGetDict,
  lobby,
  makeHarness,
  rowCount,
  send,
  sendPayload,
  version,
  viewOf,
  type Harness,
} from './testHarness.testutil.ts';
import { LOBBY_TTL_MS, createWordMassAdapter } from './wordMassAdapter.ts';

function roomError(fn: () => unknown): RoomError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(RoomError);
    return e as RoomError;
  }
  throw new Error('RoomError가 나지 않음');
}

function storedOutcomes(h: Harness, roomId: string): CommandOutcome[] {
  return h.db
    .prepare('SELECT outcome_json FROM core_commands WHERE room_id = ? ORDER BY created_at, command_id')
    .all(roomId)
    .map((r) => JSON.parse(String(r.outcome_json)) as CommandOutcome);
}

describe('S2 종료 뒤 명령 기록 축소(핵심 규칙 7)', () => {
  it('즉시 종료: 메시지별 영수증·거절 detail(초안 낱말)·message가 core_commands에서 사라지고, 종료 뒤 재전송은 축소된 결과', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const s1 = send(h, r, 'A', '저녁 먹었어?', { commandId: 'm-a1' });
    expect(s1.outcome.receipt).toBeDefined();
    send(h, r, 'B', '사랑해 기다려', { commandId: 'm-b1' });
    // 보내지 않은(거절된) 초안: A는 사랑이 1개 → 네 번 쓰면 INSUFFICIENT(detail에 표제어·개수)
    expect(send(h, r, 'A', '사랑해 사랑해 사랑해 사랑해', { commandId: 'm-a2' }).outcome.code).toBe('INSUFFICIENT');
    // 미리보기 불일치: 서버 moves가 detail에
    expect(cmd(h, r, 'A', 'send', { text: '미안해 사과할게', choices: [], preview: { canonical: 'x', moves: [] } }).outcome.code).toBe(
      'PREVIEW_MISMATCH',
    );
    cmd(h, r, 'A', 'signal', { lexemeId: '미안' });
    const before = JSON.stringify(storedOutcomes(h, r.roomId));
    for (const w of ['저녁', '먹다', '사랑', '기다리다', '미안', '사과하다']) expect(before).toContain(w);

    const end = cmd(h, r, 'B', 'end', {}, { commandId: 'the-end' });
    expect(end.outcome.status).toBe('accepted');
    const after = storedOutcomes(h, r.roomId);
    const dump = JSON.stringify(after);
    for (const w of ['저녁', '먹다', '사랑', '기다리다', '미안', '사과하다', 'receipt', 'detail', 'message']) {
      // 종료 명령 자신의 영수증({kind:'end', at, reason})만 receipt로 남는다
      if (w === 'receipt') continue;
      expect(dump, w).not.toContain(w);
    }
    for (const o of after) {
      if (o.commandId === 'the-end') {
        expect(o.receipt).toEqual({ kind: 'end', at: h.clock.t, reason: 'manual' });
        continue;
      }
      expect(Object.keys(o).every((k) => ['commandId', 'type', 'status', 'code', 'versionAfter', 'at'].includes(k)), JSON.stringify(o)).toBe(true);
    }
    // 종료 뒤 같은 commandId 재전송: 축소된 결과, duplicate
    const dup = send(h, r, 'A', '저녁 먹었어?', { commandId: 'm-a1' });
    expect(dup.duplicate).toBe(true);
    expect(dup.outcome).toEqual({ commandId: 'm-a1', type: 'send', status: 'accepted', versionAfter: s1.outcome.versionAfter, at: s1.outcome.at });
    const dupRej = send(h, r, 'A', '사랑해 사랑해 사랑해 사랑해', { commandId: 'm-a2' });
    expect(dupRej.outcome).toMatchObject({ status: 'rejected', code: 'INSUFFICIENT' });
    expect(dupRej.outcome.detail).toBeUndefined();
    expect(dupRej.outcome.message).toBeUndefined();
    // 23시간 뒤에도(삭제 전) 축소된 채로
    h.clock.advance(23 * 3600 * 1000);
    h.core.tick();
    expect(JSON.stringify(storedOutcomes(h, r.roomId))).not.toContain('사랑');
  });

  it('20분 만료(tick)도 같은 트랜잭션에서 축소', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    send(h, r, 'A', '저녁 먹었어?');
    send(h, r, 'A', '사랑해 사랑해', { commandId: 'short' }); // INSUFFICIENT
    h.clock.advance(SESSION_MS);
    expect(h.core.tick().changed.length).toBe(2);
    const dump = JSON.stringify(storedOutcomes(h, r.roomId));
    for (const w of ['저녁', '먹다', '사랑', 'receipt', 'detail', 'message']) expect(dump, w).not.toContain(w);
  });
});

describe('S6 방당 메시지 상한', () => {
  it(`메시지 ${MAX_MESSAGES_PER_ROOM}개 뒤 send는 MESSAGE_LIMIT(무변경), 다른 명령·종료는 그대로`, () => {
    const h = makeHarness();
    const r = activeRoom(h);
    for (let i = 0; i < MAX_MESSAGES_PER_ROOM; i++) {
      const res = send(h, r, i % 2 === 0 ? 'A' : 'B', '응 그래');
      if (res.outcome.status !== 'accepted') throw new Error(`${i}번째 거절 ${res.outcome.code}`);
    }
    expect(rowCount(h, 'wm_messages', r.roomId)).toBe(MAX_MESSAGES_PER_ROOM);
    const v = version(h, r.roomId);
    const over = send(h, r, 'A', '응 그래');
    expect(over.outcome).toMatchObject({ status: 'rejected', code: 'MESSAGE_LIMIT', versionAfter: v });
    expect(over.outcome.message).toContain('300');
    expect(send(h, r, 'B', '저녁').outcome.code).toBe('MESSAGE_LIMIT');
    expect(rowCount(h, 'wm_messages', r.roomId)).toBe(MAX_MESSAGES_PER_ROOM);
    expect(version(h, r.roomId)).toBe(v);
    expect(viewOf(h, r, 'A').messages).toHaveLength(MAX_MESSAGES_PER_ROOM);
    // 버전 검사가 먼저(오래된 버전은 STALE)
    expect(send(h, r, 'A', '응', { version: v - 1 }).outcome.code).toBe('STALE_VERSION');
    // 확인·손 내밀기·종료는 막지 않는다
    expect(cmd(h, r, 'B', 'ack', { seq: 1 }).outcome.status).toBe('accepted');
    expect(cmd(h, r, 'A', 'end', {}).outcome.status).toBe('accepted');
  });
});

describe('S7 사전을 불러오지 못해도 종료는 원문을 지운다', () => {
  function brokenHarness() {
    let broken = false;
    const db = new DatabaseSync(':memory:');
    const clock = new FakeClock();
    const core = createRoomCore({ db, clock });
    core.register(
      createWordMassAdapter({
        getDict: (v) => {
          if (broken && v === 'fake-1') throw new Error('사전 없음');
          return fakeGetDict(v);
        },
        analyze: fakeAnalyze,
        currentDictVersion: 'fake-1',
      }),
    );
    const h: Harness = { db, clock, core, online: new Map(), events: [] };
    return { h, breakDict: () => (broken = true) };
  }

  it('만료(tick): 30일 뒤에도 active로 남던 방이 닫히고 원문·원장·손 내밀기·잔액 행 0, 집계 표제어는 id', () => {
    const { h, breakDict } = brokenHarness();
    const r = activeRoom(h);
    send(h, r, 'A', '저녁 먹었어?');
    cmd(h, r, 'B', 'signal', { lexemeId: '사랑' });
    breakDict(); // 배포로 옛 사전 버전이 빠졌다고 가정
    const origErr = console.error;
    const errs: unknown[] = [];
    console.error = (...a: unknown[]) => errs.push(a);
    try {
      h.clock.advance(SESSION_MS);
      const t = h.core.tick();
      expect([...new Set(t.changed.map((c) => c.roomId))]).toEqual([r.roomId]);
    } finally {
      console.error = origErr;
    }
    expect(errs).toEqual([]);
    for (const t of ['wm_messages', 'wm_ledger', 'wm_signals', 'wm_signal_hides', 'wm_balances']) expect(rowCount(h, t, r.roomId), t).toBe(0);
    const v = viewOf(h, r, 'B') as WMView;
    expect(v.phase).toBe('ended');
    expect(v.ended?.reason).toBe('expired');
    expect(v.ended?.receipt.dictVersion).toBe('fake-1');
    expect(v.ended?.receipt.lines.map((l) => [l.lexemeId, l.headword, l.sentAtoB])).toEqual([
      ['먹다', '먹다', 1],
      ['저녁', '저녁', 1],
    ]);
    expect(v.messages).toEqual([]);
    // 24시간 뒤 삭제도 된다
    h.clock.advance(24 * 3600 * 1000);
    expect(h.core.tick().purged).toEqual([{ gameId: GAME_ID, roomId: r.roomId }]);
  });

  it('즉시 종료(end)도 INTERNAL이 아니라 수락되고 원문이 지워진다', () => {
    const { h, breakDict } = brokenHarness();
    const r = activeRoom(h);
    send(h, r, 'A', '사랑해 저녁');
    breakDict();
    const e = cmd(h, r, 'A', 'end', {});
    expect(e.outcome.status).toBe('accepted');
    expect(rowCount(h, 'wm_messages', r.roomId)).toBe(0);
    expect(rowCount(h, 'wm_balances', r.roomId)).toBe(0);
    expect((e.view as WMView).ended?.receipt.lines.map((l) => l.lexemeId)).toEqual(['사랑', '저녁']);
  });
});

describe('S8 새 판 방이 지워지면 옛 방의 새 판 정보를 비운다', () => {
  it('새 판 로비가 6시간 만료로 지워짐 → 옛 방 뷰 rematchCode null(버전+1·알림), 새 판 다시 열기 가능. 새 판 방이 있으면 REMATCH_EXISTS', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    cmd(h, r, 'A', 'end', {});
    const y = h.core.create(GAME_ID, { rematchOf: r.roomId }, r.A);
    const code = (y.view as WMView).code;
    expect(viewOf(h, r, 'B').ended?.rematchCode).toBe(code);
    expect(String(h.db.prepare('SELECT rematch_room_id AS x FROM wm_rooms WHERE room_id = ?').get(r.roomId)?.x)).toBe(y.roomId);
    const exists = roomError(() => h.core.create(GAME_ID, { rematchOf: r.roomId }, r.B));
    expect(exists.code).toBe('REMATCH_EXISTS');
    expect(exists.message).toContain(code);

    const v0 = version(h, r.roomId);
    h.clock.advance(LOBBY_TTL_MS + 1000);
    h.events.length = 0;
    const t = h.core.tick();
    expect(t.purged).toEqual([{ gameId: GAME_ID, roomId: y.roomId }]);
    expect(t.changed.map((c) => c.roomId)).toEqual([r.roomId, r.roomId]);
    expect(h.events).toContain(r.roomId);
    expect(version(h, r.roomId)).toBe(v0 + 1);
    expect(viewOf(h, r, 'B').ended?.rematchCode).toBeNull();
    expect(h.db.prepare('SELECT rematch_room_id AS x FROM wm_rooms WHERE room_id = ?').get(r.roomId)?.x).toBeNull();
    // 죽은 코드로 들어가면 ROOM_NOT_FOUND(이제 화면에 보이지 않는다), 새 판은 다시 열 수 있다
    expect(roomError(() => h.core.join(GAME_ID, code)).code).toBe('ROOM_NOT_FOUND');
    const y2 = h.core.create(GAME_ID, { rematchOf: r.roomId }, r.B);
    expect(viewOf(h, r, 'A').ended?.rematchCode).toBe((y2.view as WMView).code);
  });

  it('옛 개발 DB(rematch_room_id 열 없음)에 열을 더하는 마이그레이션은 멱등이고, id 없는 옛 기록이면 새 판을 다시 열 수 있다', () => {
    const db = new DatabaseSync(':memory:');
    // 3단계 스키마의 wm_rooms(rematch_room_id 없음)
    db.exec(`CREATE TABLE wm_rooms (
      room_id TEXT NOT NULL PRIMARY KEY, dict_version TEXT NOT NULL, rules_version TEXT NOT NULL, card_id TEXT NOT NULL,
      phase TEXT NOT NULL CHECK (phase IN ('lobby', 'active', 'ended')),
      ready_a INTEGER NOT NULL DEFAULT 0, ready_b INTEGER NOT NULL DEFAULT 0, joined_a INTEGER NOT NULL DEFAULT 0, joined_b INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, started_at INTEGER, ends_at INTEGER, ended_at INTEGER, end_reason TEXT, ended_by TEXT, purge_at INTEGER,
      next_seq INTEGER NOT NULL DEFAULT 1, aggregate_json TEXT, rematch_code TEXT) STRICT`);
    const h1 = makeHarness({ db });
    const cols = db.prepare('PRAGMA table_info(wm_rooms)').all().map((c) => String(c.name));
    expect(cols).toContain('rematch_room_id');
    h1.core.close();
    const h = makeHarness({ db }); // 두 번째 마이그레이션(멱등)
    const r = activeRoom(h);
    cmd(h, r, 'A', 'end', {});
    // 옛 기록 흉내: 코드만 있고 방 id 없음
    db.prepare("UPDATE wm_rooms SET rematch_code = 'ZZZZZZ' WHERE room_id = ?").run(r.roomId);
    const y = h.core.create(GAME_ID, { rematchOf: r.roomId }, r.A);
    expect(viewOf(h, r, 'B').ended?.rematchCode).toBe((y.view as WMView).code);
  });
});

describe('S9 숨김은 그 판 동안 (요청자, 낱말)에 유지', () => {
  it('B가 숨긴 A의 [사랑]은 A가 거두고 다시 내밀어도 B에게 숨김, 다른 낱말은 보임, 종료 때 숨김 기록도 지움', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    cmd(h, r, 'A', 'signal', { lexemeId: '사랑' });
    expect(cmd(h, r, 'B', 'hideSignal', {}).outcome.status).toBe('accepted');
    expect(viewOf(h, r, 'B').signals.theirs).toBeNull();
    expect(cmd(h, r, 'A', 'withdrawSignal', {}).outcome.status).toBe('accepted');
    expect(cmd(h, r, 'A', 'signal', { lexemeId: '사랑' }).outcome.status).toBe('accepted');
    // 재현 r8 (5): 전에는 여기서 B 뷰에 다시 나타났다
    expect(viewOf(h, r, 'B').signals.theirs).toBeNull();
    // 요청자 쪽에는 그대로 보이고, 숨김 여부는 드러나지 않는다
    const va = viewOf(h, r, 'A');
    expect(va.signals.mine?.lexemeId).toBe('사랑');
    expect(JSON.stringify(va)).not.toContain('hidden');
    // 이미 숨긴 손을 다시 숨기기: 숨길 것이 없음
    expect(cmd(h, r, 'B', 'hideSignal', {}).outcome.code).toBe('NO_SIGNAL');
    // 다른 낱말로 내밀면 보인다
    cmd(h, r, 'A', 'withdrawSignal', {});
    cmd(h, r, 'A', 'signal', { lexemeId: '저녁' });
    expect(viewOf(h, r, 'B').signals.theirs?.lexemeId).toBe('저녁');
    // 숨김은 받은 사람 기준: B가 [사랑]을 내밀면 A에게 보인다
    cmd(h, r, 'B', 'signal', { lexemeId: '사랑' });
    expect(viewOf(h, r, 'A').signals.theirs?.lexemeId).toBe('사랑');
    expect(rowCount(h, 'wm_signal_hides', r.roomId)).toBe(1);
    cmd(h, r, 'A', 'end', {});
    expect(rowCount(h, 'wm_signal_hides', r.roomId)).toBe(0);
  });

  it('새 판(새 방)에서는 숨김 기록이 없다', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    cmd(h, r, 'A', 'signal', { lexemeId: '사랑' });
    cmd(h, r, 'B', 'hideSignal', {});
    const r2 = activeRoom(h);
    cmd(h, r2, 'A', 'signal', { lexemeId: '사랑' });
    expect(viewOf(h, r2, 'B').signals.theirs?.lexemeId).toBe('사랑');
  });
});

describe('S10 닫힌 방 판정은 버전 검사보다 먼저', () => {
  it('end가 먼저 커밋되면 종료 전 버전으로 온 send·ready·selectCard도 ROOM_CLOSED(STALE 아님), 그 결과가 저장된다', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const v = version(h, r.roomId);
    cmd(h, r, 'B', 'end', {});
    const s = send(h, r, 'A', '저녁 먹었어?', { version: v, commandId: 'late-send' });
    expect(s.outcome.code).toBe('ROOM_CLOSED');
    expect(s.outcome.detail).toBeUndefined();
    expect(cmd(h, r, 'A', 'ready', { ready: true }, { version: v }).outcome.code).toBe('ROOM_CLOSED');
    expect(cmd(h, r, 'A', 'selectCard', { cardId: 'free-talk' }, { version: 1 }).outcome.code).toBe('ROOM_CLOSED');
    const again = send(h, r, 'A', '저녁 먹었어?', { version: v + 1, commandId: 'late-send' });
    expect(again.duplicate).toBe(true);
    expect(again.outcome.code).toBe('ROOM_CLOSED');
  });

  it('서버 시각으로 20분이 지난 뒤(tick 전) 옛 버전 send도 ROOM_CLOSED. 로비 방은 닫히지 않았으므로 버전 검사', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const v = version(h, r.roomId);
    h.clock.advance(SESSION_MS);
    expect(send(h, r, 'A', '저녁', { version: v - 1 }).outcome.code).toBe('ROOM_CLOSED');
    const l = lobby(h);
    expect(cmd(h, l, 'A', 'ready', { ready: true }, { version: 0 }).outcome.code).toBe('STALE_VERSION');
  });
});

describe('S11 같은 commandId·다른 type', () => {
  it("send에 쓴 commandId로 end → COMMAND_ID_REUSED(방은 진행 중 그대로, 저장 안 함)", () => {
    const h = makeHarness();
    const r = activeRoom(h);
    expect(send(h, r, 'A', '저녁 먹었어?', { commandId: 'dup' }).outcome.status).toBe('accepted');
    const n = rowCount(h, 'core_commands', r.roomId);
    expect(roomError(() => cmd(h, r, 'A', 'end', {}, { commandId: 'dup' })).code).toBe('COMMAND_ID_REUSED');
    expect(viewOf(h, r, 'A').phase).toBe('active');
    expect(rowCount(h, 'core_commands', r.roomId)).toBe(n);
    // 같은 type 재전송은 여전히 처음 결과(다른 본문이어도)
    const dup = send(h, r, 'A', '사랑해 사랑해', { commandId: 'dup' });
    expect(dup.duplicate).toBe(true);
    expect(dup.outcome.status).toBe('accepted');
  });
});

describe('S12 거절 detail에는 사전에 있는 표제어 id만', () => {
  const SENTENCE = '오늘 밤 열한 시에 역 앞에서 기다릴게';

  it('signal의 사전 밖 lexemeId는 detail에 담지 않는다(core_commands에도 없음)', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const s = cmd(h, r, 'A', 'signal', { lexemeId: SENTENCE });
    expect(s.outcome.code).toBe('UNKNOWN_LEXEME');
    expect(s.outcome.detail).toBeUndefined();
    const dump = JSON.stringify(h.db.prepare('SELECT outcome_json FROM core_commands WHERE room_id = ?').all(r.roomId));
    expect(dump).not.toContain('역 앞에서');
  });

  it('SENSE_INVALID: 사전 밖 id는 구간만, 사전에 있는 id는 그대로', () => {
    const h = makeHarness();
    const r = activeRoom(h);
    const bogus = cmd(h, r, 'A', 'send', sendPayload('저녁', [{ start: 0, end: 2, surface: '저녁', lexemeId: SENTENCE }]));
    expect(bogus.outcome.code).toBe('SENSE_INVALID');
    expect(bogus.outcome.detail).toEqual({ invalid: [{ start: 0, end: 2 }] });
    const known = cmd(h, r, 'A', 'send', sendPayload('사과', [{ start: 0, end: 2, surface: '사과', lexemeId: '저녁' }]));
    expect(known.outcome.code).toBe('SENSE_INVALID');
    expect(known.outcome.detail).toEqual({ invalid: [{ start: 0, end: 2, lexemeId: '저녁' }] });
    const dump = JSON.stringify(h.db.prepare('SELECT outcome_json FROM core_commands WHERE room_id = ?').all(r.roomId));
    expect(dump).not.toContain('역 앞에서');
  });
});

describe('어댑터 isClosed(9.1 S10)', () => {
  it('로비·진행 중 false, 종료·서버 시각 만료 true', () => {
    const h = makeHarness();
    const adapter = createWordMassAdapter({ getDict: fakeGetDict, analyze: fakeAnalyze, currentDictVersion: 'fake-1' });
    const l = lobby(h);
    const r = activeRoom(h);
    const meta = (roomId: string) => ({ roomId, gameId: GAME_ID, code: '', version: 1, createdAt: 0 });
    const tx = { db: h.db };
    expect(adapter.isClosed?.(tx, meta(l.roomId), h.clock.t)).toBe(false);
    expect(adapter.isClosed?.(tx, meta(r.roomId), h.clock.t)).toBe(false);
    expect(adapter.isClosed?.(tx, meta(r.roomId), h.clock.t + SESSION_MS)).toBe(true);
    cmd(h, l, 'A', 'end', {});
    expect(adapter.isClosed?.(tx, meta(l.roomId), h.clock.t)).toBe(true);
    expect(WM_TABLES).toContain('wm_signal_hides');
  });
});
