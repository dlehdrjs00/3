/**
 * 엔진: 무작위 진행 수백 판 (E2 — 연속 3줄 독점 0, 모든 합법 창에 두 화자, 토큰·질문·대기열 불변식)
 */
import { describe, expect, it } from 'vitest';
import { BURST_TOKENS, MAX_QUESTIONS, TURN_COUNT } from '../src/config';
import { applyCommand, seatOfRole, tick } from '../src/engine/index';
import { assertDebateInvariants, debateInvariantViolations, InvariantError } from '../src/engine/invariants';
import { validStarts, windowSeqs } from '../src/engine/rules';
import { pick, rngFor } from '../src/rng';
import type { GameState, Verdict } from '../src/types';
import { T0, WD, ok, started, toDebate } from './helpers/engine-fixtures';
import { randomDebate, type RandomStats } from './helpers/engine-random';

const GAMES = 300;

function checkFinishedDebate(s: GameState) {
  const r = s.round!;
  expect(r.stage).toBe('cut');
  const d = r.debate!;
  expect(debateInvariantViolations(d)).toEqual([]);
  expect(d.turnIndex).toBe(TURN_COUNT);
  expect(d.turns.map((t) => t.turn)).toEqual(Array.from({ length: TURN_COUNT }, (_, i) => i));
  expect(d.lines.length).toBeGreaterThanOrEqual(TURN_COUNT);
  expect(d.lines.length).toBeLessThanOrEqual(TURN_COUNT + 2 * BURST_TOKENS);
  // 줄 번호 1..n 연속, 연속 3줄 독점 0
  d.lines.forEach((l, i) => expect(l.seq).toBe(i + 1));
  for (let i = 2; i < d.lines.length; i++) {
    const same = d.lines[i]!.speaker === d.lines[i - 1]!.speaker && d.lines[i]!.speaker === d.lines[i - 2]!.speaker;
    expect(same).toBe(false);
  }
  // 모든 연속 3줄 창에 두 화자 → 합법 창 = 모든 창
  const starts = validStarts(d.lines);
  expect(starts).toEqual(Array.from({ length: d.lines.length - 2 }, (_, i) => i + 1));
  for (const st of starts) expect(new Set(windowSeqs(st).map((q) => d.lines[q - 1]!.speaker)).size).toBe(2);
  // 자원
  for (const role of ['A', 'B'] as const) {
    expect(d.tokens[role]).toBeGreaterThanOrEqual(0);
    expect(d.tokens[role]).toBeLessThanOrEqual(BURST_TOKENS);
    expect(d.questionsAsked[role]).toBeLessThanOrEqual(MAX_QUESTIONS);
    expect(d.queues[role]).toEqual([]);
    const bursts = d.turns.filter((t) => t.speaker === role && t.burst).length;
    expect(d.tokens[role]).toBe(BURST_TOKENS - bursts);
  }
  // 모든 질문은 답을 받았다(미답 0)
  const asked = d.lines.filter((l) => l.kind === 'question').map((l) => l.seq).sort((a, b) => a - b);
  const answered = d.lines.filter((l) => l.kind === 'answer').map((l) => l.answersSeq!).sort((a, b) => a - b);
  expect(answered).toEqual(asked);
  // 자동 줄은 토큰을 쓰지 않고 수동 줄 수에 포함되지 않는다
  for (const role of ['A', 'B'] as const) {
    const manual = d.lines.filter((l) => l.speaker === role && !l.auto).length;
    expect(d.manualLines[role]).toBe(manual);
  }
  if (d.manualLines.A === 0 || d.manualLines.B === 0) expect(r.unrankedReason).toBe('no-manual-line');
  else expect(r.unrankedReason).toBeNull();
}

describe('무작위 진행', () => {
  it(`${GAMES}판: 규칙 위반 시도를 섞어도 불변식 유지, 판이 끝까지 닫힌다`, () => {
    const stats: RandomStats = { accepted: 0, rejected: {}, autoTurns: 0, bursts: 0 };
    const statuses: Record<string, number> = {};
    for (let g = 0; g < GAMES; g++) {
      const seed = `rand-${g}`;
      const rand = rngFor(seed, 'outer');
      const n = 3 + (g % 6);
      let s = started(n, WD, seed);
      // 절반은 판 1(B 선공)에서 검사
      if (g % 2 === 1) {
        s = ok(s, s.round!.roles.A, 'forfeit', {}, s.round!.briefing.startedAt + 1);
        s = ok(s, s.hostSeatId, 'nextRound', {}, s.round!.reveal!.at + 1);
        expect(s.round!.firstSpeaker).toBe('B');
      }
      s = toDebate(s, s.round!.briefing.startedAt + 1);
      s = randomDebate(s, seed, stats);
      checkFinishedDebate(s);
      // 발췌: 무작위 창(가끔 미봉인)
      const c = s.round!.cut!;
      const lines = s.round!.debate!.lines;
      for (const role of ['A', 'B'] as const) {
        if (rand() < 0.9) {
          const start = 1 + Math.floor(rand() * (lines.length - 2));
          const r = applyCommand(s, seatOfRole(s, role), 'sealCut', { start }, c.startedAt + 100);
          expect(r.ok).toBe(true);
          if (r.ok) s = r.state;
        }
      }
      // 배심: 무작위 표(가끔 기권)
      if (s.round!.stage === 'jury') {
        const verdicts: Verdict[] = ['true', 'false', 'hold'];
        for (const j of s.round!.jurors) {
          if (rand() < 0.8) {
            s = ok(s, j, 'submitBallot', { issueA: pick(rand, verdicts), issueB: pick(rand, verdicts), apology: pick(rand, ['A', 'B', 'both', 'hold'] as const) }, s.round!.jury!.startedAt + 10);
          }
        }
      }
      s = tick(s, T0 + 1e9) ?? s;
      const r = s.round!;
      expect(r.stage).toBe('reveal');
      expect(r.status).not.toBe('live');
      statuses[r.status] = (statuses[r.status] ?? 0) + 1;
      if (r.status === 'ranked') {
        expect(r.reveal!.score).not.toBeNull();
        const sc = r.reveal!.score!;
        expect(s.totals[r.roles.A]).toBe(sc.roles.A);
        expect(s.totals[r.roles.B]).toBe(sc.roles.B);
        for (const [seat, v] of Object.entries(sc.jurors)) expect(s.totals[seat]).toBe(v);
      } else {
        expect(s.totals).toEqual({});
      }
      expect(s.history).toHaveLength(g % 2 === 1 ? 2 : 1);
    }
    // 무작위 정책이 실제로 다양한 경로를 탔는지
    expect(stats.accepted).toBeGreaterThan(GAMES * 5);
    expect(stats.bursts).toBeGreaterThan(GAMES);
    expect(stats.autoTurns).toBeGreaterThan(GAMES);
    for (const code of ['not-your-turn', 'wrong-turn', 'turn-not-open', 'already-submitted', 'must-answer-first', 'queue-capacity', 'no-token', 'text-too-long', 'must-ask-question']) {
      expect(stats.rejected[code] ?? 0).toBeGreaterThan(0);
    }
    expect(statuses.ranked ?? 0).toBeGreaterThan(0);
    expect(statuses.incomplete ?? 0).toBeGreaterThan(0);
  });
});

describe('불변식 검사기 자체', () => {
  function finished(): GameState {
    let s = toDebate(started(3), T0 + 1_000);
    s = randomDebate(s, 'inv', { accepted: 0, rejected: {}, autoTurns: 0, bursts: 0 });
    return s;
  }
  it('정상 상태는 통과, 망가뜨린 상태는 위반으로 잡는다(커밋 직후 throw = 버그 탐지)', () => {
    const d = finished().round!.debate!;
    expect(() => assertDebateInvariants(d)).not.toThrow();
    const three = structuredClone(d);
    three.lines[0]!.speaker = three.lines[1]!.speaker;
    three.lines[2]!.speaker = three.lines[1]!.speaker;
    expect(debateInvariantViolations(three).some((v) => v.includes('연속 3줄'))).toBe(true);
    expect(() => assertDebateInvariants(three)).toThrow(InvariantError);
    const tok = structuredClone(d);
    tok.tokens.A = -1;
    expect(() => assertDebateInvariants(tok)).toThrow(/토큰/);
    const seq = structuredClone(d);
    seq.lines[4]!.seq = 99;
    expect(() => assertDebateInvariants(seq)).toThrow(/줄 번호/);
    const q = structuredClone(d);
    q.questionsAsked.B = 6;
    expect(() => assertDebateInvariants(q)).toThrow(/질문 수/);
    const queue = structuredClone(d);
    const someQuestion = queue.lines.find((l) => l.kind === 'question');
    if (someQuestion) {
      const target = someQuestion.speaker === 'A' ? 'B' : 'A';
      queue.queues[target].push({ seq: someQuestion.seq, questionId: someQuestion.questionId! });
      expect(() => assertDebateInvariants(queue)).toThrow(/대기열/);
    }
  });
});
