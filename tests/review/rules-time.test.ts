/**
 * 규칙 적합성 검토 — 시간 경계 (턴 시작 정각·마감 1ms 전·마감 정각, tick 지연, 여러 턴 건너뜀,
 * 발췌/배심 유예 경계, 재접속·presence 변화와 장기 이탈 경계, 끊김 중 자동 처리 계속)
 * 기준: docs/original-brief.md '공방 규칙', '접속과 상태 — 방 서버 계약' / SPEC 3.1, 4, 5, 7절
 */
import { afterEach, describe, expect, it } from 'vitest';
import { devilsEditAdapter } from '../../packages/devils-edit/src/adapter';
import { CUT_MS, GRACE_MS, JURY_MS, LONG_ABSENCE_MS, TURN_COUNT, TURN_MS } from '../../packages/devils-edit/src/config';
import { nextWakeAt } from '../../packages/devils-edit/src/engine/index';
import type { GameState, LineInput } from '../../packages/devils-edit/src/types';
import { RoomManager, type Session, type SessionResult } from '../../packages/room-core/src/manager';
import { RoomStore } from '../../packages/room-core/src/store';
import { CaptureSink, FakeTime, newCommandId, quietLogger } from '../../packages/room-core/test/helpers/harness';
import {
  T0,
  applyCommand,
  ok,
  play,
  politeDebate,
  politeLine,
  rejectCode,
  seatA,
  seatB,
  setPresence,
  startGame,
  submitAt,
  tick,
  tk,
  toDebate,
  turnClose,
  turnOpen,
  wd,
} from './rules-helpers';

const Q = (questionId: string): LineInput => ({ kind: 'question', questionId });
const F = (text: string): LineInput => ({ kind: 'free', text });

function wdDebate(n = 3): GameState {
  return toDebate(startGame(n, wd('wd-v1')), T0 + 1_000);
}

describe('턴 경계: [시작, 마감) — 시작 정각 허용, 마감 1ms 전 허용, 마감 정각 거절', () => {
  it('턴 0: 시작 1ms 전 turn-not-open, 시작 정각 통과', () => {
    const s = wdDebate();
    const open = turnOpen(s);
    expect(rejectCode(s, seatA(s), 'submitTurn', { turnIndex: 0, lines: [Q('wd-q1')] }, open - 1)).toBe('turn-not-open');
    expect(submitAt(s, [Q('wd-q1')], open).round!.debate!.lines[0]!.at).toBe(open);
  });

  it('마감 1ms 전 통과, 마감 정각(tick 없이) turn-closed, 마감 정각(tick 후)도 그 턴에는 낼 수 없다', () => {
    const s = wdDebate();
    const close = turnClose(s);
    expect(submitAt(s, [Q('wd-q1')], close - 1).round!.debate!.lines[0]).toMatchObject({ auto: false, at: close - 1 });
    expect(rejectCode(s, seatA(s), 'submitTurn', { turnIndex: 0, lines: [Q('wd-q1')] }, close)).toBe('turn-closed');
    const after = tk(s, close);
    expect(after.round!.debate!.turnIndex).toBe(1);
    expect(after.round!.debate!.lines[0]).toMatchObject({ auto: true, at: close });
    const r = applyCommand(after, seatA(after), 'submitTurn', { turnIndex: 0, lines: [Q('wd-q1')] }, close);
    expect(r.ok).toBe(false);
  });

  it('다음 턴 시작 정각(= 이전 마감)에 tick 후 바로 제출 가능', () => {
    let s = wdDebate();
    s = submitAt(s, [Q('wd-q1')]);
    const t1 = turnClose(s);
    s = tk(s, t1);
    const x = ok(s, seatB(s), 'submitTurn', { turnIndex: 1, lines: [{ kind: 'answer' }] }, t1);
    expect(x.round!.debate!.lines[1]!.at).toBe(t1);
  });
});

describe('tick 지연·여러 턴 건너뜀: 늦게 깨어나도 마감마다 깨어난 것과 같은 결과', () => {
  it('턴 2에서 잠들어 턴 5 중간에 깨면: 턴 2·3·4는 각 마감 시각으로 자동 확정, 턴 5는 아직 열려 있다', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q1')]);
    s = play(s, [{ kind: 'answer' }]);
    const start = s.round!.debate!.startedAt;
    const mid5 = start + 5 * TURN_MS + 7_000;
    const late = tick(s, mid5)!;
    let stepped = s;
    for (let t = 2; t < 5; t++) stepped = tk(stepped, start + (t + 1) * TURN_MS);
    expect(late).toEqual(stepped);
    expect(late.round!.debate!.turnIndex).toBe(5);
    expect(late.round!.debate!.lines.slice(2).map((l) => l.at)).toEqual([3, 4, 5].map((k) => start + k * TURN_MS));
    // 턴 5(B)는 아직 열려 있어 낼 수 있다
    const x = ok(late, seatB(late), 'submitTurn', { turnIndex: 5, lines: politeLine(late) }, mid5);
    expect(x.round!.debate!.turns.at(-1)).toMatchObject({ turn: 5, auto: false });
  });

  it('공방 전체를 한 번에 건너뛰어도 발췌 시작 = 공방 종료 시각(늦게 깬 시각이 아님)', () => {
    const s = wdDebate();
    const start = s.round!.debate!.startedAt;
    const x = tick(s, start + TURN_COUNT * TURN_MS + 12_345)!;
    expect(x.round!.stage).toBe('cut');
    expect(x.round!.cut!.startedAt).toBe(start + TURN_COUNT * TURN_MS);
    expect(x.round!.cut!.deadline).toBe(start + TURN_COUNT * TURN_MS + CUT_MS);
  });
});

function cutStage(n = 3): GameState {
  return politeDebate(wdDebate(n));
}

describe('발췌 30초 + 미제출 시 1회 30초 유예 (경계)', () => {
  it('마감 1ms 전 봉인 OK, 마감 정각 tick → 유예(1회), 유예 중 봉인 OK, 유예 마감 정각 → 미완료', () => {
    const s = cutStage();
    const dl = s.round!.cut!.deadline;
    const a = ok(s, seatA(s), 'sealCut', { start: 1 }, dl - 1);
    const g = tk(a, dl);
    expect(g.round!.cut).toMatchObject({ graceUsed: true, deadline: dl + GRACE_MS });
    expect(g.round!.stage).toBe('cut');
    // 유예 마감 1ms 전에 B 봉인 → 배심
    const j = ok(g, seatB(g), 'sealCut', { start: 4 }, dl + GRACE_MS - 1);
    expect(j.round!.stage).toBe('jury');
    expect(j.round!.jury!.startedAt).toBe(dl + GRACE_MS - 1);
    // 유예 마감 정각 → 미완료(cut-missing), 그 뒤 봉인 불가
    const end = tk(g, dl + GRACE_MS);
    expect(end.round!.stage).toBe('reveal');
    expect(end.round!.incompleteReason).toBe('cut-missing');
    expect(rejectCode(end, seatB(end), 'sealCut', { start: 4 }, dl + GRACE_MS)).toBe('wrong-phase');
    // tick 없이 유예 마감 정각 봉인도 방어적으로 거절
    expect(rejectCode(g, seatB(g), 'sealCut', { start: 4 }, dl + GRACE_MS)).toBe('wrong-phase');
  });

  it('유예 중 끊김·재접속을 반복해도 유예가 재시작되지 않는다', () => {
    const s = cutStage();
    const dl = s.round!.cut!.deadline;
    let g = tk(s, dl);
    const final = g.round!.cut!.deadline;
    g = setPresence(g, seatB(g), false, dl + 1_000)!;
    g = setPresence(g, seatB(g), true, dl + 2_000)!;
    g = setPresence(g, seatB(g), false, dl + 3_000)!;
    g = setPresence(g, seatB(g), true, dl + 4_000)!;
    expect(g.round!.cut!.deadline).toBe(final);
    expect(nextWakeAt(g)).toBe(final);
    const end = tk(g, final);
    expect(end.round!.stage).toBe('reveal');
  });
});

function juryStage(n: number): GameState {
  const s = cutStage(n);
  const c = s.round!.cut!;
  let x = ok(s, seatA(s), 'sealCut', { start: 1 }, c.startedAt + 1);
  x = ok(x, seatB(x), 'sealCut', { start: 3 }, c.startedAt + 2);
  expect(x.round!.stage).toBe('jury');
  return x;
}

describe('배심 45초 + 미제출 시 1회 30초 유예 (경계)', () => {
  const ballot = { issueA: 'false', issueB: 'true', apology: 'both' };

  it('배심원 2명 중 1명만 투표: 45초 정각 → 유예, 유예 마감 1ms 전 투표 반영, 정각 → 제출된 유효표로 계산', () => {
    const s = juryStage(4);
    const [j1, j2] = s.round!.jurors as [string, string];
    const dl = s.round!.jury!.deadline;
    expect(dl - s.round!.jury!.startedAt).toBe(JURY_MS);
    let x = ok(s, j1, 'submitBallot', ballot, dl - 1);
    x = tk(x, dl);
    expect(x.round!.jury).toMatchObject({ graceUsed: true, deadline: dl + GRACE_MS });
    // 유예 중 재접속해도 마감 불변
    x = setPresence(x, j2, false, dl + 10)!;
    x = setPresence(x, j2, true, dl + 20)!;
    expect(x.round!.jury!.deadline).toBe(dl + GRACE_MS);
    const end = tk(x, dl + GRACE_MS);
    expect(end.round!.stage).toBe('reveal');
    expect(end.round!.status).toBe('ranked');
    expect(end.round!.reveal!.score!.validBallots).toBe(1);
    expect(rejectCode(end, j2, 'submitBallot', ballot, dl + GRACE_MS)).toBe('wrong-phase');
    // 유예 마감 1ms 전에 둘째 표가 들어오면 즉시 공개(2표)
    const both = ok(x, j2, 'submitBallot', { issueA: 'hold', issueB: 'hold', apology: 'hold' }, dl + GRACE_MS - 1);
    expect(both.round!.stage).toBe('reveal');
    expect(both.round!.reveal!.score!.validBallots).toBe(2);
  });

  it('유예까지 0표면 미완료(no-ballots), 점수 없음', () => {
    const s = juryStage(3);
    const dl = s.round!.jury!.deadline;
    const end = tk(s, dl + GRACE_MS);
    expect(end.round!.stage).toBe('reveal');
    expect(end.round!.status).toBe('incomplete');
    expect(end.round!.incompleteReason).toBe('no-ballots');
    expect(end.round!.reveal!.score).toBeNull();
    expect(end.totals).toEqual({});
  });
});

describe('장기 이탈 경계 (연속 60초, 브리핑~발췌)', () => {
  it('끊긴 뒤 59,999ms에는 아니고 60,000ms 정각에 장기 이탈', () => {
    let s = wdDebate();
    s = submitAt(s, [Q('wd-q1')]);
    const t = turnOpen(s) + 100;
    s = setPresence(s, seatB(s), false, t)!;
    expect(tk(s, t + LONG_ABSENCE_MS - 1).round!.unrankedReason).toBeNull();
    expect(tk(s, t + LONG_ABSENCE_MS).round!.unrankedReason).toBe('absence');
  });

  it('59,999ms에 돌아오면 이탈 아님, 다시 끊기면 처음부터 센다', () => {
    let s = wdDebate();
    const t = turnOpen(s);
    s = setPresence(s, seatB(s), false, t)!;
    s = tk(s, t + LONG_ABSENCE_MS - 1);
    s = setPresence(s, seatB(s), true, t + LONG_ABSENCE_MS - 1)!;
    s = setPresence(s, seatB(s), false, t + LONG_ABSENCE_MS)!;
    expect(tk(s, t + 2 * LONG_ABSENCE_MS - 1).round!.unrankedReason).toBeNull();
    expect(tk(s, t + 2 * LONG_ABSENCE_MS).round!.unrankedReason).toBe('absence');
  });

  it('이탈 판정은 판이 끝나면(공개 진입 후) 더 이상 하지 않는다 — 배심 중 배역 끊김은 무관', () => {
    const s = juryStage(3);
    let x = setPresence(s, seatA(s), false, s.round!.jury!.startedAt + 1)!;
    x = ok(x, x.round!.jurors[0]!, 'submitBallot', { issueA: 'true', issueB: 'true', apology: 'A' }, s.round!.jury!.startedAt + 2);
    const late = tk(x, s.round!.jury!.startedAt + 10 * LONG_ABSENCE_MS);
    expect(late.round!.status).toBe('ranked');
  });
});

/* ───────────── room-core 경유 (실제 어댑터 + 가짜 시계) ───────────── */

describe('room-core 경유: 끊김 중에도 공방 시간·자동 처리 계속, tick 지연 시 이탈 판정 선행', () => {
  let mgr: RoomManager | null = null;
  let store: RoomStore | null = null;
  afterEach(() => {
    mgr?.shutdown();
    store?.close();
    mgr = null;
    store = null;
  });

  type P = { session: Session; seatId: string; reconnectKey: string; sink: CaptureSink };
  function okJoin(r: SessionResult, sink: CaptureSink): P {
    if (!r.ok) throw new Error(r.code);
    return { session: r.session, seatId: r.result.seatId, reconnectKey: r.result.reconnectKey, sink };
  }

  function setup() {
    const time = new FakeTime(T0);
    store = new RoomStore(':memory:');
    mgr = new RoomManager({ store, adapters: [devilsEditAdapter], clock: time.clock, scheduler: time.scheduler, logger: quietLogger() });
    const hs = new CaptureSink('host');
    const host = okJoin(mgr.create('devils-edit', '방장', hs), hs);
    const roomId = host.session.roomId;
    const code = mgr.snapshot('devils-edit', roomId)!.roomCode;
    const ps = [host];
    for (const nick of ['둘', '셋']) {
      const sk = new CaptureSink(nick);
      ps.push(okJoin(mgr.join('devils-edit', code, nick, sk), sk));
    }
    const state = () => mgr!.snapshot('devils-edit', roomId)!.state as GameState;
    const send = (p: P, type: string, payload: unknown) => {
      const version = mgr!.snapshot('devils-edit', roomId)!.version;
      return mgr!.command(p.session, { gameId: 'devils-edit', roomId, commandId: newCommandId(), expectedVersion: version, type, payload })!;
    };
    const bySeat = (seat: string) => ps.find((p) => p.seatId === seat)!;
    return { time, roomId, ps, state, send, bySeat };
  }

  it('모든 좌석이 끊겨도 타이머가 공방 12턴 자동 확정 → 발췌 유예 → 미완료 공개까지 진행', () => {
    const { time, ps, state, send } = setup();
    expect(send(ps[0]!, 'start', {}).status).toBe('accepted');
    for (const p of ps) mgr!.disconnect(p.session);
    time.advance(10 * 60_000);
    const s = state();
    expect(s.round!.stage).toBe('reveal');
    expect(s.round!.debate!.lines).toHaveLength(TURN_COUNT);
    expect(s.round!.debate!.lines.every((l) => l.auto)).toBe(true);
    expect(s.round!.incompleteReason).toBe('cut-missing');
  });

  it('배역이 공방 중 끊긴 동안에도 상대 턴 제출·자동 확정이 계속되고, 복귀하면 같은 자리(역할) 뷰를 받는다', () => {
    const { time, state, send, bySeat } = setup();
    send(bySeat(state().hostSeatId), 'start', {});
    const A = bySeat(state().round!.roles.A);
    const B = bySeat(state().round!.roles.B);
    send(A, 'ready', { ready: true });
    send(B, 'ready', { ready: true });
    const start = state().round!.debate!.startedAt;
    time.advanceTo(start);
    expect(send(A, 'submitTurn', { turnIndex: 0, lines: [Q('wd-q1')] }).status).toBe('accepted');
    mgr!.disconnect(B.session);
    time.advanceTo(start + 3 * TURN_MS + 1);
    const s = state();
    expect(s.round!.debate!.turnIndex).toBe(3);
    expect(s.round!.debate!.lines.map((l) => [l.speaker, l.auto])).toEqual([
      ['A', false],
      ['B', true],
      ['A', true],
    ]);
    const sk = new CaptureSink('B2');
    const r = mgr!.resume('devils-edit', B.session.roomId, B.seatId, B.reconnectKey, sk);
    expect(r.ok).toBe(true);
    const v = (r as Extract<SessionResult, { ok: true }>).result.view as { round: { myRole: string; debate: { kind: string; turnIndex: number } } };
    expect(v.round.myRole).toBe('B');
    expect(v.round.debate).toMatchObject({ kind: 'role', turnIndex: 3 });
  });

  it('타이머가 늦어 장기 이탈 시각을 지나친 뒤 복귀해도, 복귀 처리 전에 이탈이 먼저 판정된다', () => {
    const { time, state, send, bySeat } = setup();
    send(bySeat(state().hostSeatId), 'start', {});
    const A = bySeat(state().round!.roles.A);
    const B = bySeat(state().round!.roles.B);
    send(A, 'ready', { ready: true });
    send(B, 'ready', { ready: true });
    time.advanceTo(state().round!.debate!.startedAt + 1);
    mgr!.disconnect(B.session);
    const t = time.now;
    // 타이머를 실행하지 않고 시계만 70초 앞으로 (이벤트 루프 지연 흉내)
    time.now = t + LONG_ABSENCE_MS + 10_000;
    const r = mgr!.resume('devils-edit', B.session.roomId, B.seatId, B.reconnectKey, new CaptureSink('B2'));
    expect(r.ok).toBe(true);
    expect(state().round!.unrankedReason).toBe('absence');
  });

  it('발췌 유예 중 끊김/복귀가 유예를 재시작하지 않는다 (room-core 경유)', () => {
    const { time, state, send, bySeat } = setup();
    send(bySeat(state().hostSeatId), 'start', {});
    const A = bySeat(state().round!.roles.A);
    const B = bySeat(state().round!.roles.B);
    send(A, 'ready', { ready: true });
    send(B, 'ready', { ready: true });
    const start = state().round!.debate!.startedAt;
    time.advanceTo(start + TURN_COUNT * TURN_MS);
    expect(state().round!.stage).toBe('cut');
    expect(send(A, 'sealCut', { start: 1 }).status).toBe('accepted');
    time.advanceTo(state().round!.cut!.deadline);
    const final = state().round!.cut!.deadline;
    expect(state().round!.cut!.graceUsed).toBe(true);
    mgr!.disconnect(B.session);
    time.advance(5_000);
    const r = mgr!.resume('devils-edit', B.session.roomId, B.seatId, B.reconnectKey, new CaptureSink('B3'));
    expect(r.ok).toBe(true);
    expect(state().round!.cut!.deadline).toBe(final);
    time.advanceTo(final);
    expect(state().round!.stage).toBe('reveal');
    expect(state().round!.incompleteReason).toBe('cut-missing');
  });
});
