/**
 * 규칙 핵심 순수 함수 (고정 계약 — 통합 책임자 소유)
 *
 * 엔진(상태 기계), 뷰(입력 제약 계산), 시뮬레이션 봇, 테스트가 모두 이 함수를 공유한다.
 * 상태를 직접 바꾸지 않고, 입력 → 결과만 계산한다.
 */

import {
  ANSWER_NO,
  ANSWER_YES,
  CUT_SIZE,
  MAX_LINES_PER_TURN,
  MAX_QUESTIONS,
  SILENCE_TEXT,
  TURN_COUNT,
} from '../config';
import { checkFreeLine, TEXT_ERROR_MESSAGES } from '../text';
import type {
  Apology,
  Ballot,
  CaseCard,
  ComposerConstraints,
  ErrorCode,
  Line,
  LineInput,
  QueueItem,
  Role,
  RoundScore,
  SeatId,
  Verdict,
} from '../types';

/* ───────────── 턴·발언자 ───────────── */

export function other(r: Role): Role {
  return r === 'A' ? 'B' : 'A';
}

/** 턴 t(0부터)의 발언자: 짝수 턴 = 첫 발언자 */
export function speakerOf(turn: number, firstSpeaker: Role): Role {
  return turn % 2 === 0 ? firstSpeaker : other(firstSpeaker);
}

export function scheduleOf(firstSpeaker: Role, turnCount = TURN_COUNT): Role[] {
  return Array.from({ length: turnCount }, (_, t) => speakerOf(t, firstSpeaker));
}

/** turn "이후"(현재 턴 제외)에 role이 발언하는 턴 수 */
export function futureTurnsOf(role: Role, turn: number, firstSpeaker: Role, turnCount = TURN_COUNT): number {
  let n = 0;
  for (let t = turn + 1; t < turnCount; t++) if (speakerOf(t, firstSpeaker) === role) n++;
  return n;
}

/** 판 번호로 첫 발언자 결정: 판마다 교대 */
export function firstSpeakerForRound(roundIndex: number): Role {
  return roundIndex % 2 === 0 ? 'A' : 'B';
}

/* ───────────── 선서 답 ───────────── */

export function questionById(card: CaseCard, questionId: string) {
  return card.questions.find((q) => q.id === questionId) ?? null;
}

/** 서버가 사실표대로 작성하는 선서 답 */
export function answerFor(card: CaseCard, truth: Record<string, boolean>, questionId: string): string {
  const q = questionById(card, questionId);
  if (!q) throw new Error(`unknown question ${questionId}`);
  const v = truth[q.factId];
  if (typeof v !== 'boolean') throw new Error(`truth missing fact ${q.factId}`);
  return v === q.yesWhen ? ANSWER_YES : ANSWER_NO;
}

/* ───────────── 턴 묶음 검증 ───────────── */

export interface BundleContext {
  card: CaseCard;
  truth: Record<string, boolean>;
  turn: number;
  firstSpeaker: Role;
  speaker: Role;
  /** 발언자의 남은 연타 토큰 */
  tokens: number;
  /** 발언자가 지금까지 한 질문 수 */
  questionsAsked: number;
  /** 발언자가 받은 미응답 질문 (FIFO) */
  myQueue: readonly QueueItem[];
  /** 상대가 받은 미응답 질문 (= 발언자가 한 질문 중 미응답) */
  oppQueue: readonly QueueItem[];
  /** 다음에 부여할 줄 번호 */
  nextSeq: number;
  now: number;
  turnCount?: number;
}

/** 커밋 대기 줄 (turn·at·auto 포함 완성형) */
export type PendingLine = Line;

export type BundleResult =
  | {
      ok: true;
      lines: PendingLine[];
      myQueue: QueueItem[];
      oppQueue: QueueItem[];
      /** 청구할 토큰 (처리된 두 줄일 때만 1) */
      tokensUsed: 0 | 1;
      questionsAdded: number;
    }
  | { ok: false; code: ErrorCode; message: string; index: number };

function fail(code: ErrorCode, index: number, message?: string): BundleResult {
  return { ok: false, code, index, message: message ?? ERROR_MESSAGES[code] };
}

/** 이번 턴이 "강제 질문" 턴인가: 아직 질문 안 함 + 밀린 답 없음 + 상대에게 답할 차례가 남음 */
export function isForcedQuestionTurn(ctx: Pick<BundleContext, 'questionsAsked' | 'myQueue' | 'speaker' | 'turn' | 'firstSpeaker' | 'turnCount'>): boolean {
  const oppFuture = futureTurnsOf(other(ctx.speaker), ctx.turn, ctx.firstSpeaker, ctx.turnCount ?? TURN_COUNT);
  return ctx.questionsAsked === 0 && ctx.myQueue.length === 0 && oppFuture >= 1;
}

/**
 * 수동 제출 묶음을 임시 상태에서 순서대로 검증한다. 하나라도 실패하면 묶음 전체 거절(부분 커밋 없음).
 * 같은 턴에 낸 질문 둘의 상대방은 구조상 항상 동일(상대 배역 한 명).
 */
export function evaluateBundle(ctx: BundleContext, inputs: unknown): BundleResult {
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > MAX_LINES_PER_TURN) {
    return fail('bad-line-count', -1);
  }
  if (inputs.length === 2 && ctx.tokens < 1) return fail('no-token', 1);
  const turnCount = ctx.turnCount ?? TURN_COUNT;
  const opp = other(ctx.speaker);
  const oppFuture = futureTurnsOf(opp, ctx.turn, ctx.firstSpeaker, turnCount);
  const forced = isForcedQuestionTurn(ctx);

  const myQ = ctx.myQueue.map((x) => ({ ...x }));
  const oppQ = ctx.oppQueue.map((x) => ({ ...x }));
  let asked = ctx.questionsAsked;
  let seq = ctx.nextSeq;
  const out: PendingLine[] = [];

  for (let i = 0; i < inputs.length; i++) {
    const inp = inputs[i] as LineInput | null;
    if (!inp || typeof inp !== 'object' || typeof (inp as any).kind !== 'string') return fail('bad-payload', i);
    // 이미 받은 선서 답의 처리가 항상 먼저
    if (i === 0 && myQ.length > 0 && inp.kind !== 'answer') return fail('must-answer-first', i);
    if (i === 0 && forced && inp.kind !== 'question') return fail('must-ask-question', i);

    if (inp.kind === 'answer') {
      const item = myQ.shift();
      if (!item) return fail('no-pending-question', i);
      out.push({
        seq,
        turn: ctx.turn,
        speaker: ctx.speaker,
        kind: 'answer',
        text: answerFor(ctx.card, ctx.truth, item.questionId),
        sworn: true,
        answersSeq: item.seq,
        auto: false,
        at: ctx.now,
      });
    } else if (inp.kind === 'question') {
      if (typeof (inp as any).questionId !== 'string') return fail('bad-payload', i);
      const q = questionById(ctx.card, inp.questionId);
      if (!q) return fail('unknown-question', i);
      if (q.askedBy !== ctx.speaker) return fail('not-your-question', i);
      if (asked >= MAX_QUESTIONS) return fail('question-budget', i);
      // 새 질문 추가 직후 상대 대기열 길이가 상대의 남은 미래 턴 수를 넘으면 불가 (연타 가정 없음)
      if (oppQ.length + 1 > oppFuture) return fail('queue-capacity', i);
      oppQ.push({ seq, questionId: q.id });
      asked++;
      out.push({
        seq,
        turn: ctx.turn,
        speaker: ctx.speaker,
        kind: 'question',
        text: q.text,
        sworn: true,
        questionId: q.id,
        auto: false,
        at: ctx.now,
      });
    } else if (inp.kind === 'free') {
      if (typeof (inp as any).text !== 'string') return fail('bad-payload', i);
      const chk = checkFreeLine(inp.text);
      if (!chk.ok) {
        const code: ErrorCode =
          chk.error === 'empty'
            ? 'text-empty'
            : chk.error === 'too-long'
              ? 'text-too-long'
              : chk.error === 'newline'
                ? 'text-newline'
                : chk.error === 'malformed'
                  ? 'text-malformed'
                  : 'text-control-char';
        return fail(code, i, TEXT_ERROR_MESSAGES[chk.error]);
      }
      out.push({
        seq,
        turn: ctx.turn,
        speaker: ctx.speaker,
        kind: 'free',
        text: chk.text,
        sworn: false,
        auto: false,
        at: ctx.now,
      });
    } else {
      return fail('bad-payload', i);
    }
    seq++;
  }

  return {
    ok: true,
    lines: out,
    myQueue: myQ,
    oppQueue: oppQ,
    tokensUsed: out.length === 2 ? 1 : 0,
    questionsAdded: asked - ctx.questionsAsked,
  };
}

/**
 * 마감 시 유효 묶음이 없을 때 서버 자동 확정 (항상 1줄, 토큰 청구 없음)
 *  1) 밀린 질문이 있으면 → 가장 오래된 질문에 사실표대로 답 1개
 *  2) 강제 질문 턴이면 → 카드가 지정한 중립 질문
 *  3) 그 외 → '…' (침묵: 선서 아님, 새 쟁점·선서 답을 만들지 않음)
 */
export function evaluateAuto(ctx: BundleContext): Extract<BundleResult, { ok: true }> {
  let r: BundleResult;
  if (ctx.myQueue.length > 0) {
    r = evaluateBundle(ctx, [{ kind: 'answer' }]);
  } else if (isForcedQuestionTurn(ctx)) {
    r = evaluateBundle(ctx, [{ kind: 'question', questionId: ctx.card.neutralQuestion[ctx.speaker] }]);
  } else {
    r = {
      ok: true,
      lines: [
        {
          seq: ctx.nextSeq,
          turn: ctx.turn,
          speaker: ctx.speaker,
          kind: 'silence',
          text: SILENCE_TEXT,
          sworn: false,
          auto: true,
          at: ctx.now,
        },
      ],
      myQueue: ctx.myQueue.map((x) => ({ ...x })),
      oppQueue: ctx.oppQueue.map((x) => ({ ...x })),
      tokensUsed: 0,
      questionsAdded: 0,
    };
  }
  if (!r.ok) throw new Error(`auto line invariant broken: ${r.code}`);
  for (const l of r.lines) l.auto = true;
  return r;
}

/** 입력 제약 (뷰에서 배역에게 보냄) */
export function composerConstraints(
  ctx: Omit<BundleContext, 'nextSeq' | 'now' | 'card' | 'truth'> & {
    isMyTurn: boolean;
    submitted: boolean;
    neutralQuestionId: string;
  },
): ComposerConstraints {
  const turnCount = ctx.turnCount ?? TURN_COUNT;
  const oppFuture = futureTurnsOf(other(ctx.speaker), ctx.turn, ctx.firstSpeaker, turnCount);
  const mustAnswerFirst = ctx.myQueue.length > 0;
  const mustAskQuestion = !mustAnswerFirst && isForcedQuestionTurn(ctx);
  const slots = (ctx.tokens > 0 ? 2 : 1) - (mustAnswerFirst ? 1 : 0);
  const budget = MAX_QUESTIONS - ctx.questionsAsked;
  const capacity = oppFuture - ctx.oppQueue.length;
  return {
    isMyTurn: ctx.isMyTurn,
    submitted: ctx.submitted,
    mustAnswerFirst,
    mustAskQuestion,
    canBurst: ctx.tokens > 0,
    tokensLeft: ctx.tokens,
    questionsLeft: budget,
    myQueueLength: ctx.myQueue.length,
    opponentQueueLength: ctx.oppQueue.length,
    opponentFutureTurns: oppFuture,
    maxNewQuestions: Math.max(0, Math.min(slots, budget, capacity)),
    neutralQuestionId: ctx.neutralQuestionId,
  };
}

/* ───────────── 발췌 창 ───────────── */

export function windowSeqs(start: number, size = CUT_SIZE): number[] {
  return Array.from({ length: size }, (_, i) => start + i);
}

/** 연속 3개의 확정된 줄이며 양쪽 화자가 모두 포함되어야 한다 */
export function isValidWindow(lines: readonly Pick<Line, 'seq' | 'speaker'>[], start: unknown, size = CUT_SIZE): boolean {
  if (typeof start !== 'number' || !Number.isInteger(start)) return false;
  if (start < 1 || start + size - 1 > lines.length) return false;
  const speakers = new Set<Role>();
  for (const s of windowSeqs(start, size)) {
    const l = lines[s - 1];
    if (!l || l.seq !== s) return false;
    speakers.add(l.speaker);
  }
  return speakers.size === 2;
}

export function validStarts(lines: readonly Pick<Line, 'seq' | 'speaker'>[], size = CUT_SIZE): number[] {
  const out: number[] = [];
  for (let s = 1; s + size - 1 <= lines.length; s++) if (isValidWindow(lines, s, size)) out.push(s);
  return out;
}

/* ───────────── 점수 ───────────── */

const VERDICTS: readonly Verdict[] = ['true', 'false', 'hold'];
const APOLOGIES: readonly Apology[] = ['A', 'B', 'both', 'hold'];

export function isVerdict(v: unknown): v is Verdict {
  return typeof v === 'string' && (VERDICTS as readonly string[]).includes(v);
}
export function isApology(v: unknown): v is Apology {
  return typeof v === 'string' && (APOLOGIES as readonly string[]).includes(v);
}

/**
 * 유효 배심표 하나의 점수
 *  배역 A: 'A 쟁점 거짓'이면 +1, 'B 쟁점 참'이면 +1
 *  배역 B: 'B 쟁점 거짓'이면 +1, 'A 쟁점 참'이면 +1
 *  보류: 그 쟁점에서 양쪽 0
 *  배심원: 사실표와 일치하면 쟁점당 +1 (오답·보류 0)
 *  사과표는 점수에 쓰지 않는다.
 */
export function scoreBallot(b: Pick<Ballot, 'issueA' | 'issueB'>, truth: { A: boolean; B: boolean }) {
  const A = (b.issueA === 'false' ? 1 : 0) + (b.issueB === 'true' ? 1 : 0);
  const B = (b.issueB === 'false' ? 1 : 0) + (b.issueA === 'true' ? 1 : 0);
  const hit = (v: Verdict, t: boolean) => (v === 'hold' ? 0 : (v === 'true') === t ? 1 : 0);
  const juror = hit(b.issueA, truth.A) + hit(b.issueB, truth.B);
  return { A, B, juror };
}

/** 유효표 평균. 유효표 0이면 null (→ 미완료) */
export function scoreRound(ballots: Record<SeatId, Pick<Ballot, 'issueA' | 'issueB'>>, truth: { A: boolean; B: boolean }): RoundScore | null {
  const seats = Object.keys(ballots);
  if (seats.length === 0) return null;
  let sumA = 0,
    sumB = 0;
  const jurors: Record<SeatId, number> = {};
  for (const s of seats) {
    const r = scoreBallot(ballots[s]!, truth);
    sumA += r.A;
    sumB += r.B;
    jurors[s] = r.juror;
  }
  return { roles: { A: sumA / seats.length, B: sumB / seats.length }, jurors, validBallots: seats.length };
}

export function tallyApology(map: Record<SeatId, Apology>): Record<Apology, number> {
  const t: Record<Apology, number> = { A: 0, B: 0, both: 0, hold: 0 };
  for (const v of Object.values(map)) t[v]++;
  return t;
}

/* ───────────── 메시지 ───────────── */

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  'bad-payload': '요청 형식이 올바르지 않아요.',
  'unknown-command': '알 수 없는 명령이에요.',
  'wrong-phase': '지금 단계에서는 할 수 없는 동작이에요.',
  'not-host': '방장만 할 수 있어요.',
  'not-enough-players': '3~8명이 모여야 시작할 수 있어요.',
  'not-a-role': '배역만 할 수 있어요.',
  'not-a-juror': '배심원만 할 수 있어요.',
  'not-your-turn': '지금은 내 턴이 아니에요.',
  'wrong-turn': '이미 지난 턴(또는 아직 안 열린 턴)의 제출이에요.',
  'turn-not-open': '공방이 아직 시작되지 않았어요.',
  'turn-closed': '이 턴은 마감되었어요.',
  'already-submitted': '이번 턴은 이미 제출했어요.',
  'bad-line-count': '한 턴에는 1줄(연타 시 2줄)만 낼 수 있어요.',
  'no-token': '연타 토큰이 없어요.',
  'must-answer-first': '밀린 선서 질문이 있어요. 첫 줄은 그 답이어야 해요.',
  'must-ask-question': '아직 질문을 하지 않았어요. 이번 첫 줄은 선서 질문이어야 해요.',
  'no-pending-question': '답할 질문이 없어요.',
  'question-budget': '선서 질문은 1인당 5회까지예요.',
  'queue-capacity': '상대가 남은 턴 안에 답할 수 없어서 이 질문은 낼 수 없어요.',
  'unknown-question': '카드에 없는 질문이에요.',
  'not-your-question': '내 질문 카드에 있는 질문만 할 수 있어요.',
  'text-empty': TEXT_ERROR_MESSAGES.empty,
  'text-too-long': TEXT_ERROR_MESSAGES['too-long'],
  'text-newline': TEXT_ERROR_MESSAGES.newline,
  'text-control-char': TEXT_ERROR_MESSAGES['control-char'],
  'text-malformed': TEXT_ERROR_MESSAGES.malformed,
  'bad-window': '연속 3줄이고 두 사람의 말이 모두 들어간 창만 고를 수 있어요.',
  'already-sealed': '이미 봉인했어요.',
  'already-voted': '이미 투표했어요.',
  'not-voted': '먼저 비밀 투표를 해야 해요.',
  'bad-rounds': '라운드 수는 1~8 사이여야 해요.',
};
