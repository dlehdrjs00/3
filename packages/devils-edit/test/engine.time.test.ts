/**
 * 엔진: tick(여러 마감 한 번에)·nextWakeAt 정확성·순수성(입력 불변)
 */
import { describe, expect, it } from 'vitest';
import { BRIEFING_MS, CUT_MS, GRACE_MS, JURY_MS, LONG_ABSENCE_MS, TURN_COUNT, TURN_MS, TUTORIAL_EXTRA_MS } from '../src/config';
import { addPlayer, applyCommand, createGame, nextWakeAt, setPresence, tick } from '../src/engine/index';
import type { GameState } from '../src/types';
import {
  T0,
  WD,
  deepFreeze,
  makeLobby,
  manualLineFor,
  ok,
  playTurn,
  sealBoth,
  started,
  submitNow,
  tickByWake,
  tk,
  toDebate,
  toJury,
  turnClose,
  turnOpen,
} from './helpers/engine-fixtures';

/** 1초마다 tick */
function tickEverySecond(s: GameState, from: number, to: number): GameState {
  let x = s;
  for (let t = from; t <= to; t += 1_000) x = tk(x, t);
  return tk(x, to);
}

describe('tick: 여러 마감을 한 번에 (오래 잠들어도 같은 결과)', () => {
  it('브리핑부터 아무도 안 움직이면: 공방 12턴 자동 → 발췌 유예 → cut-missing 공개', () => {
    const s = started(3);
    const far = s.round!.briefing.deadline + 3_000 + TURN_COUNT * TURN_MS + CUT_MS + GRACE_MS + 60_000;
    const once = tick(s, far)!;
    const stepped = tickByWake(s, far);
    const fine = tickEverySecond(s, s.round!.briefing.startedAt, far);
    expect(once).toEqual(stepped);
    expect(once).toEqual(fine);
    const r = once.round!;
    expect(r.stage).toBe('reveal');
    expect(r.incompleteReason).toBe('cut-missing');
    expect(r.debate!.lines).toHaveLength(TURN_COUNT);
    expect(r.debate!.lines.map((l) => l.at)).toEqual(Array.from({ length: TURN_COUNT }, (_, t) => r.debate!.startedAt + (t + 1) * TURN_MS));
    expect(r.cut!.graceUsed).toBe(true);
    expect(r.reveal!.at).toBe(r.cut!.deadline);
    expect(nextWakeAt(once)).toBeNull();
    expect(tick(once, far + 1_000_000)).toBeNull();
  });

  it('공방 중간에 제출 후 장기간 잠들기, 장기 이탈 포함 — 결과 동일', () => {
    let s = toDebate(started(3), T0 + 1_000);
    s = playTurn(s, [{ kind: 'question', questionId: 'wd-q1' }, { kind: 'question', questionId: 'wd-q2' }]);
    s = submitNow(s, [{ kind: 'answer' }]);
    s = setPresence(s, 's0', false, turnOpen(s) + 1)!;
    const far = s.round!.debate!.startedAt + 10 * 60_000;
    const once = tick(s, far)!;
    const stepped = tickByWake(s, far);
    expect(once).toEqual(stepped);
    expect(once).toEqual(tickEverySecond(s, turnOpen(s), far));
    expect(once.round!.unrankedReason).toBe('absence');
    expect(once.round!.incompleteReason).toBe('cut-missing');
    // 턴 2(A, 끊김·이미 질문함) → 침묵, B의 두 번째 밀린 질문은 B의 다음 턴(3) 마감에 자동 답
    const l = once.round!.debate!.lines;
    expect(l[3]).toMatchObject({ seq: 4, speaker: 'A', kind: 'silence', auto: true, at: s.round!.debate!.startedAt + 3 * TURN_MS });
    expect(l[4]).toMatchObject({ seq: 5, speaker: 'B', kind: 'answer', auto: true, answersSeq: 2, at: s.round!.debate!.startedAt + 4 * TURN_MS });
  });

  it('배심 유예까지 한 번에', () => {
    let s = toJury(5);
    s = ok(s, 's2', 'submitBallot', { issueA: 'true', issueB: 'hold', apology: 'A' }, s.round!.jury!.startedAt + 1);
    const j = s.round!.jury!;
    const once = tick(s, j.deadline + GRACE_MS + 5_000)!;
    expect(once).toEqual(tickByWake(s, j.deadline + GRACE_MS + 5_000));
    expect(once.round!).toMatchObject({ stage: 'reveal', status: 'ranked' });
    expect(once.round!.reveal!.at).toBe(j.deadline + GRACE_MS);
    expect(once.round!.jury!.graceUsed).toBe(true);
  });

  it('마감 전이면 null (변화 없음)', () => {
    const s = started(3);
    expect(tick(s, s.round!.briefing.deadline - 1)).toBeNull();
    expect(tick(makeLobby(3), T0 + 1e9)).toBeNull();
    const d = toDebate(s, T0 + 1_000);
    expect(tick(d, d.round!.debate!.startedAt)).toBeNull(); // 턴 열림 자체는 상태 변화 아님
  });
});

describe('nextWakeAt', () => {
  it('단계별 다음 마감', () => {
    expect(nextWakeAt(makeLobby(3))).toBeNull();
    let s = started(3, WD, 'seed-1', T0);
    expect(nextWakeAt(s)).toBe(T0 + BRIEFING_MS + TUTORIAL_EXTRA_MS);
    s = toDebate(s, T0 + 1_000);
    const d = s.round!.debate!;
    expect(nextWakeAt(s)).toBe(d.startedAt + TURN_MS); // 카운트다운 중에도 턴 0 마감
    s = submitNow(s, manualLineFor(s));
    expect(nextWakeAt(s)).toBe(d.startedAt + TURN_MS); // 제출해도 앞당기지 않음
    s = tk(s, d.startedAt + TURN_MS);
    expect(nextWakeAt(s)).toBe(d.startedAt + 2 * TURN_MS);
    for (let t = 1; t < TURN_COUNT; t++) s = playTurn(s, manualLineFor(s));
    const c = s.round!.cut!;
    expect(c.startedAt).toBe(d.startedAt + TURN_COUNT * TURN_MS);
    expect(nextWakeAt(s)).toBe(c.startedAt + CUT_MS);
    s = tk(s, c.deadline);
    expect(nextWakeAt(s)).toBe(c.startedAt + CUT_MS + GRACE_MS);
    s = sealBoth(s, 1, 2, c.deadline + 5);
    expect(nextWakeAt(s)).toBe(c.deadline + 5 + JURY_MS);
    s = ok(s, 's2', 'submitBallot', { issueA: 'hold', issueB: 'hold', apology: 'hold' }, c.deadline + 6);
    expect(s.round!.stage).toBe('reveal');
    expect(nextWakeAt(s)).toBeNull();
  });

  it('끊긴 배역의 장기 이탈 시각이 더 이르면 그것', () => {
    let s = started(3, WD, 'seed-1', T0);
    s = setPresence(s, 's1', false, T0 + 5)!;
    expect(nextWakeAt(s)).toBe(T0 + 5 + LONG_ABSENCE_MS);
    s = setPresence(s, 's2', false, T0 + 1)!; // 배심원은 무관
    expect(nextWakeAt(s)).toBe(T0 + 5 + LONG_ABSENCE_MS);
    s = tk(s, T0 + 5 + LONG_ABSENCE_MS);
    expect(s.round!.unrankedReason).toBe('absence');
    expect(nextWakeAt(s)).toBe(s.round!.briefing.deadline);
  });

  it('성질: 모든 시점에서 nextWakeAt 직전 tick은 null, 그 시각 tick은 변화', () => {
    let s = started(4, WD, 'wake');
    s = setPresence(s, 's1', false, T0 + 30_000)!;
    let guard = 0;
    for (;;) {
      const w = nextWakeAt(s);
      if (w === null) break;
      expect(tick(s, w - 1)).toBeNull();
      const n = tick(s, w);
      expect(n).not.toBeNull();
      s = n!;
      if (++guard > 100) throw new Error('끝나지 않음');
    }
    expect(s.round!.stage).toBe('reveal');
  });
});

describe('순수성: 입력 state를 바꾸지 않는다', () => {
  it('깊이 동결한 상태로 한 판 전체를 진행(성공·거절·tick·presence)', () => {
    const F = <T,>(x: T) => deepFreeze(structuredClone(x));
    let s = F(createGame({ roomId: 'r', roomCode: 'C', seed: 'pure', hostSeatId: 's0', hostNickname: 'h', now: T0, options: WD }));
    for (let i = 1; i < 4; i++) s = F(addPlayer(s, `s${i}`, `p${i}`, T0));
    const snap = (x: GameState) => JSON.stringify(x);
    const step = (x: GameState, seat: string, type: string, payload: unknown, now: number): GameState => {
      const before = snap(x);
      const r = applyCommand(x, seat, type, payload, now);
      expect(snap(x)).toBe(before);
      return r.ok ? F(r.state) : x;
    };
    s = step(s, 's1', 'start', {}, T0); // 거절
    s = step(s, 's0', 'setRounds', { rounds: 1 }, T0);
    s = step(s, 's0', 'start', {}, T0 + 1);
    s = step(s, 's0', 'setAccessibility', { want: true }, T0 + 2);
    s = step(s, 's0', 'ready', { ready: true }, T0 + 3);
    s = step(s, 's1', 'ready', { ready: true }, T0 + 4);
    expect(s.round!.stage).toBe('debate');
    for (let t = 0; t < TURN_COUNT; t++) {
      const open = turnOpen(s);
      const seat = s.round!.roles[t % 2 === 0 ? 'A' : 'B'];
      s = step(s, seat, 'submitTurn', { turnIndex: t + 1, lines: manualLineFor(s) }, open); // 거절(wrong-turn)
      s = step(s, seat, 'submitTurn', { turnIndex: t, lines: manualLineFor(s) }, open);
      s = step(s, seat, 'submitTurn', { turnIndex: t, lines: manualLineFor(s) }, open); // 거절(already-submitted)
      const before = snap(s);
      const n = tick(s, turnClose(s));
      expect(snap(s)).toBe(before);
      s = F(n!);
    }
    expect(s.round!.stage).toBe('cut');
    const p = setPresence(s, 's1', false, s.round!.cut!.startedAt);
    expect(p).not.toBeNull();
    s = F(p!);
    s = step(s, 's0', 'sealCut', { start: 99 }, s.round!.cut!.startedAt + 1); // 거절
    s = step(s, 's0', 'sealCut', { start: 1 }, s.round!.cut!.startedAt + 1);
    s = F(tick(s, s.round!.cut!.deadline)!);
    s = step(s, 's1', 'sealCut', { start: 2 }, s.round!.cut!.deadline - 1);
    expect(s.round!.stage).toBe('jury');
    s = step(s, 's2', 'submitBallot', { issueA: 'true', issueB: 'false', apology: 'A' }, s.round!.jury!.startedAt + 1);
    s = step(s, 's2', 'submitBallot', { issueA: 'true', issueB: 'false', apology: 'A' }, s.round!.jury!.startedAt + 1); // 거절
    s = F(tick(s, s.round!.jury!.deadline + GRACE_MS)!);
    expect(s.round!.stage).toBe('reveal');
    s = step(s, 's2', 'reviseApology', { apology: 'both' }, s.round!.reveal!.at + 1);
    s = step(s, 's0', 'nextRound', {}, s.round!.reveal!.at + 2);
    expect(s.phase).toBe('ended');
    s = step(s, 's0', 'rematch', {}, s.round!.reveal!.at + 3);
    expect(s.phase).toBe('lobby');
    // forfeit 경로
    s = step(s, 's0', 'start', {}, T0 + 10_000_000);
    expect(s.round!.roles).toEqual({ A: 's0', B: 's2' }); // s1은 끊겨 있어 배심원
    s = step(s, 's1', 'forfeit', {}, T0 + 10_000_001); // 거절(not-a-role)
    s = step(s, 's2', 'forfeit', {}, T0 + 10_000_001);
    expect(s.round!.incompleteReason).toBe('forfeit');
  });
});
