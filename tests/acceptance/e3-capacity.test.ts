/**
 * E3 · 대기열 용량 (브리프 인수 표 E3)
 *
 * 검수: 턴 11에 상대 미래 턴 1, 대기열 0일 때 2문항 묶음 / 마지막 턴 새 질문
 * 합격 기준: 둘 다 거절. 턴 11에 1문항만 내면 12턴에 자동 답변 가능. 종료 시 미답 0.
 * (브리프의 "턴 11"은 화면 표기 1부터 = 엔진 turnIndex 10, "12턴" = turnIndex 11)
 * 첫 발언자 A(판 0)와 첫 발언자 B(판 1, 판 0은 기권으로 넘김) 두 경우 모두 확인한다.
 */
import { describe, expect, it } from 'vitest';
import { TURN_COUNT } from '../../packages/devils-edit/src/config';
import { caseOf, seatOfRole, truthOf } from '../../packages/devils-edit/src/engine/index';
import { answerFor, evaluateBundle, futureTurnsOf, other } from '../../packages/devils-edit/src/engine/rules';
import { mulberry32 } from '../../packages/devils-edit/src/rng';
import type { GameState, LineInput, Role, RoleDebateView } from '../../packages/devils-edit/src/types';
import { emptyDraft, evaluateDraft } from '../../apps/client/src/lib/composer';
import { T0, closeTurn, okCmd, play, rejCmd, seat, speakerNow, startGame, toDebate, turnOpen, view } from './helpers/engine';

const NICKS = ['가람', '나래', '다솜'];
const CARD_Q: Record<Role, string[]> = { A: ['wd-q1', 'wd-q2', 'wd-q3', 'wd-q4'], B: ['wd-q5', 'wd-q6', 'wd-q7', 'wd-q8'] };
const q = (id: string): LineInput => ({ kind: 'question', questionId: id });
const ans: LineInput = { kind: 'answer' };
const free = (text: string): LineInput => ({ kind: 'free', text });

/** 첫 발언자가 F인 판의 공방 시작 상태 */
function debateWithFirst(F: Role, seed = 'e3'): GameState {
  let s = startGame(NICKS, { caseOrder: ['wallet-dishes'] }, seed);
  if (F === 'B') {
    // 판 0을 A의 기권으로 넘기고 판 1(B 선공)로
    s = okCmd(s, seatOfRole(s, 'A'), 'forfeit', {}, T0 + 500);
    s = okCmd(s, seat(0), 'nextRound', {}, T0 + 600);
    expect(s.roundIndex).toBe(1);
  }
  s = toDebate(s, T0 + 1_000);
  expect(s.round!.firstSpeaker).toBe(F);
  return s;
}

/** 턴 0~9: F가 질문 1개, S가 질문 1개, 나머지 자유 줄 → 턴 10 직전 두 대기열 0 */
function toTurn10(F: Role, seed?: string): GameState {
  const S = other(F);
  let s = debateWithFirst(F, seed);
  s = play(s, [q(CARD_Q[F][0]!)]); // t0 F (강제 질문)
  s = play(s, [ans]); // t1 S
  s = play(s, [free('F 자유 2')]); // t2 F
  s = play(s, [q(CARD_Q[S][0]!)]); // t3 S (강제 질문)
  s = play(s, [ans]); // t4 F
  for (let t = 5; t <= 9; t++) s = play(s, [free(`자유 ${t}`)]);
  const d = s.round!.debate!;
  expect(d.turnIndex).toBe(10);
  expect(speakerNow(s)).toBe(F);
  expect(d.queues).toEqual({ A: [], B: [] });
  expect(d.tokens[F]).toBe(3);
  expect(d.questionsAsked[F]).toBe(1);
  return s;
}

for (const F of ['A', 'B'] as const) {
  const S = other(F);
  describe(`E3 · 첫 발언자 ${F}: 턴 11(turnIndex 10) 2문항 묶음 / 마지막 턴 새 질문`, () => {
    it('턴 11: 상대 미래 턴 1·대기열 0 → 2문항 묶음 queue-capacity, 서버 입력 제약·클라이언트 사전 검증도 1문항까지', () => {
      const s = toTurn10(F);
      const fSeat = seatOfRole(s, F);
      expect(futureTurnsOf(S, 10, F)).toBe(1);
      const at = turnOpen(s) + 10;
      const two = [q(CARD_Q[F][1]!), q(CARD_Q[F][2]!)];
      expect(rejCmd(s, fSeat, 'submitTurn', { turnIndex: 10, lines: two }, at)).toBe('queue-capacity');
      // 같은 질문 두 번도 마찬가지
      expect(rejCmd(s, fSeat, 'submitTurn', { turnIndex: 10, lines: [q(CARD_Q[F][1]!), q(CARD_Q[F][1]!)] }, at)).toBe(
        'queue-capacity',
      );
      // 거절된 묶음은 토큰·질문 수를 청구하지 않는다 (rejCmd가 상태 불변 확인)
      const v = view(s, fSeat);
      const dv = v.round!.debate as RoleDebateView;
      expect(dv.composer).toMatchObject({
        isMyTurn: true,
        opponentFutureTurns: 1,
        opponentQueueLength: 0,
        maxNewQuestions: 1,
        canBurst: true,
      });
      const draft = emptyDraft();
      draft.burst = true;
      draft.lines[0] = { mode: 'question', questionId: CARD_Q[F][1]!, text: '' };
      draft.lines[1] = { mode: 'question', questionId: CARD_Q[F][2]!, text: '' };
      const ev = evaluateDraft(draft, { c: dv.composer, myQuestions: v.round!.secret!.myQuestions, myQueue: dv.myQueue });
      expect(ev.ok).toBe(false);
      expect(ev.inputs).toBeNull();
    });

    it('턴 11에 1문항만 내면 12턴(마지막 턴)에 자동 답변이 확정되고 종료 시 미답 0', () => {
      let s = toTurn10(F);
      s = play(s, [q(CARD_Q[F][1]!)]); // t10 F: 1문항
      const qLine = s.round!.debate!.lines.at(-1)!;
      expect(qLine).toMatchObject({ kind: 'question', speaker: F, turn: 10 });
      expect(s.round!.debate!.queues[S]).toEqual([{ seq: qLine.seq, questionId: CARD_Q[F][1] }]);

      // t11 S: 마지막 턴 새 질문은 불가(상대 미래 턴 0), 첫 줄은 밀린 답이어야 한다
      const sSeat = seatOfRole(s, S);
      const at = turnOpen(s) + 10;
      expect(futureTurnsOf(F, 11, F)).toBe(0);
      expect(rejCmd(s, sSeat, 'submitTurn', { turnIndex: 11, lines: [ans, q(CARD_Q[S][1]!)] }, at)).toBe('queue-capacity');
      expect(rejCmd(s, sSeat, 'submitTurn', { turnIndex: 11, lines: [q(CARD_Q[S][1]!)] }, at)).toBe('must-answer-first');
      expect(rejCmd(s, sSeat, 'submitTurn', { turnIndex: 11, lines: [free('답 안 함')] }, at)).toBe('must-answer-first');
      const dv = view(s, sSeat).round!.debate as RoleDebateView;
      expect(dv.composer).toMatchObject({ isMyTurn: true, mustAnswerFirst: true, opponentFutureTurns: 0, maxNewQuestions: 0 });

      // 시간 초과 → 서버 자동 답 (사실표대로)
      s = closeTurn(s);
      expect(s.round!.stage).toBe('cut');
      const d = s.round!.debate!;
      const last = d.lines.at(-1)!;
      expect(last).toMatchObject({ turn: 11, speaker: S, kind: 'answer', sworn: true, auto: true, answersSeq: qLine.seq });
      expect(last.text).toBe(answerFor(caseOf(s), truthOf(s), CARD_Q[F][1]!));
      expect(d.queues).toEqual({ A: [], B: [] });
      // 미답 0: 모든 질문 줄에 정확히 한 번 답이 있다
      const answered = d.lines.filter((l) => l.kind === 'answer').map((l) => l.answersSeq);
      const questions = d.lines.filter((l) => l.kind === 'question').map((l) => l.seq);
      expect([...answered].sort((a, b) => a! - b!)).toEqual(questions);
    });

    it('마지막 턴(대기열 0)에서도 새 질문 거절: [질문] / [자유, 질문] 모두 queue-capacity, 자유 줄은 가능', () => {
      let s = toTurn10(F);
      s = play(s, [free('턴 11 자유')]);
      const sSeat = seatOfRole(s, S);
      const at = turnOpen(s) + 10;
      expect(s.round!.debate!.queues[S]).toEqual([]);
      expect(rejCmd(s, sSeat, 'submitTurn', { turnIndex: 11, lines: [q(CARD_Q[S][1]!)] }, at)).toBe('queue-capacity');
      expect(rejCmd(s, sSeat, 'submitTurn', { turnIndex: 11, lines: [free('먼저'), q(CARD_Q[S][2]!)] }, at)).toBe(
        'queue-capacity',
      );
      const dv = view(s, sSeat).round!.debate as RoleDebateView;
      expect(dv.composer.maxNewQuestions).toBe(0);
      expect(dv.composer.mustAskQuestion).toBe(false);
      s = play(s, [free('마지막 말')]);
      expect(s.round!.stage).toBe('cut');
      expect(s.round!.debate!.queues).toEqual({ A: [], B: [] });
    });
  });
}

describe('E3 · 무작위 합법 묶음 600판: 종료 시 미답 0, 질문·답 연결 1:1', () => {
  it('모든 합법 묶음 후보 중 무작위(질문 편향) 선택 + 시간 초과 혼합', () => {
    const rnd = mulberry32(4242);
    let rejectedCapacity = 0;
    for (let g = 0; g < 600; g++) {
      const F: Role = g % 2 === 0 ? 'A' : 'B';
      let s = debateWithFirst(F, `e3-rand-${g}`);
      const card = caseOf(s);
      const truth = truthOf(s);
      for (let t = 0; t < TURN_COUNT; t++) {
        const d = s.round!.debate!;
        const sp = speakerNow(s);
        const singles: LineInput[] = [ans, free('말'), ...CARD_Q[sp].map(q)];
        const cands: LineInput[][] = [...singles.map((x) => [x]), ...singles.flatMap((x) => singles.map((y) => [x, y]))];
        const ctx = {
          card,
          truth,
          turn: d.turnIndex,
          firstSpeaker: d.firstSpeaker,
          speaker: sp,
          tokens: d.tokens[sp],
          questionsAsked: d.questionsAsked[sp],
          myQueue: d.queues[sp],
          oppQueue: d.queues[other(sp)],
          nextSeq: d.lines.length + 1,
          now: turnOpen(s) + 10,
        };
        const legal = cands.filter((c) => evaluateBundle(ctx, c).ok);
        rejectedCapacity += cands.filter((c) => {
          const r = evaluateBundle(ctx, c);
          return !r.ok && r.code === 'queue-capacity';
        }).length;
        expect(legal.length).toBeGreaterThan(0);
        const withQ = legal.filter((c) => c.some((x) => x.kind === 'question'));
        const r = rnd();
        if (r < 0.15) s = play(s, null);
        else if (r < 0.75 && withQ.length > 0) s = play(s, withQ[Math.floor(rnd() * withQ.length)]!);
        else s = play(s, legal[Math.floor(rnd() * legal.length)]!);
      }
      expect(s.round!.stage).toBe('cut');
      const d = s.round!.debate!;
      expect(d.queues).toEqual({ A: [], B: [] });
      const bySeq = new Map(d.lines.map((l) => [l.seq, l]));
      const answeredSeqs = new Set<number>();
      for (const l of d.lines.filter((x) => x.kind === 'answer')) {
        const qq = bySeq.get(l.answersSeq!)!;
        expect(qq.kind).toBe('question');
        expect(qq.speaker).toBe(other(l.speaker));
        expect(qq.seq).toBeLessThan(l.seq);
        expect(answeredSeqs.has(qq.seq)).toBe(false);
        answeredSeqs.add(qq.seq);
        expect(l.text).toBe(answerFor(card, truth, qq.questionId!));
      }
      expect(answeredSeqs.size).toBe(d.lines.filter((x) => x.kind === 'question').length);
      expect(d.questionsAsked.A).toBeLessThanOrEqual(5);
      expect(d.questionsAsked.B).toBeLessThanOrEqual(5);
    }
    // 용량 규칙이 실제로 작동했는지(후보 거절이 있었는지)
    expect(rejectedCapacity).toBeGreaterThan(0);
  });
});
