/**
 * 개발용 픽스처 모음: URL ?fixture=<이름>이면 서버 없이 이 뷰로 렌더한다.
 * 모든 시각은 로드 시각(now) 기준으로 계산해 타이머가 실제로 움직인다.
 * 타입은 types.ts의 GameView를 그대로 따른다.
 */
import { composerConstraints, scheduleOf, scoreRound, tallyApology, validStarts } from '@de/devils-edit/client-safe';
import type { Apology, Ballot, GameView, RoundSummary, RoundView } from '@de/devils-edit/client-safe';
import type { Draft } from '../lib/composer';
import type { SavedSession } from '../lib/session';
import {
  A_QUESTIONS,
  B_QUESTIONS,
  FACTS,
  FULL_LINES,
  SEATS,
  baseRound,
  cutLines,
  players,
  roleLines,
  secretFor,
  youFor,
} from './scene';

export interface FixtureResult {
  view: GameView | null;
  savedSession?: SavedSession;
  draft?: Draft;
}

export const FIXTURE_NAMES = [
  'home',
  'lobby',
  'briefing-role-tutorial',
  'briefing-juror',
  'debate-role-myturn',
  'debate-role-lead',
  'debate-role-waiting',
  'debate-role-burst',
  'debate-juror',
  'cut-role',
  'cut-juror',
  'jury-juror',
  'jury-juror-overlap',
  'jury-role',
  'reveal',
  'reveal-incomplete',
  'ended',
] as const;
export type FixtureName = (typeof FIXTURE_NAMES)[number];

const ROOM = { gameId: 'devils-edit' as const, roomId: 'room-fixture', roomCode: 'KQ7M' };
const TURN_MS = 15_000;

function game(now: number, seatId: string, over: Partial<GameView>): GameView {
  return {
    ...ROOM,
    serverNow: now,
    you: youFor(seatId),
    phase: 'round',
    players: players(),
    settings: { rounds: 3 },
    roundIndex: 0,
    round: null,
    history: [],
    hostActionsOpen: false,
    ...over,
  };
}

function withRound(now: number, seatId: string, round: RoundView, over: Partial<GameView> = {}): GameView {
  return game(now, seatId, { round, roundIndex: round.index, ...over });
}

/** 턴 t가 지금부터 remainMs 뒤에 마감되도록 startedAt 계산 */
function startedAtFor(now: number, turn: number, remainMs: number): number {
  return now + remainMs - (turn + 1) * TURN_MS;
}

function debateAt(
  now: number,
  me: 'A' | 'B',
  o: { turn: number; remainMs: number; upTo: number; queues: { A: { seq: number; questionId: string }[]; B: { seq: number; questionId: string }[] }; tokens: { A: number; B: number }; asked: { A: number; B: number }; submitted?: boolean },
): RoundView['debate'] {
  const startedAt = startedAtFor(now, o.turn, o.remainMs);
  const schedule = scheduleOf('A');
  const speaker = schedule[o.turn]!;
  const isMyTurn = speaker === me;
  const opp = me === 'A' ? 'B' : 'A';
  // 내 턴이 아니면 "내 다음 턴" 기준으로 제약을 계산해 둔다(초안 미리 작성용)
  const turnForCalc = isMyTurn ? o.turn : o.turn + 1;
  const composer = composerConstraints({
    turn: turnForCalc,
    firstSpeaker: 'A',
    speaker: me,
    tokens: o.tokens[me],
    questionsAsked: o.asked[me],
    myQueue: o.queues[me],
    oppQueue: o.queues[opp],
    isMyTurn,
    submitted: o.submitted ?? false,
    neutralQuestionId: me === 'A' ? 'fx-a3' : 'fx-b1',
  });
  const cards = me === 'A' ? B_QUESTIONS : A_QUESTIONS;
  const answers: Record<string, string> = { 'fx-b1': '응', 'fx-b2': '아니', 'fx-a1': '응', 'fx-a2': '아니', 'fx-a3': '아니', 'fx-a4': '응' };
  return {
    kind: 'role',
    startedAt,
    turnMs: TURN_MS,
    accessible: false,
    turnIndex: o.turn,
    turnDeadline: startedAt + (o.turn + 1) * TURN_MS,
    schedule,
    lines: roleLines(o.upTo),
    myQueue: o.queues[me].map((q) => ({
      seq: q.seq,
      questionId: q.questionId,
      text: cards.find((c) => c.id === q.questionId)?.text ?? '?',
      answer: answers[q.questionId] ?? '응',
    })),
    tokens: o.tokens,
    questionsAsked: o.asked,
    composer,
  };
}

const BALLOTS: Record<string, Ballot> = {
  [SEATS.seoyeon]: { issueA: 'false', issueB: 'true', apology: 'B', at: 0 },
  [SEATS.minjae]: { issueA: 'hold', issueB: 'false', apology: 'both', at: 0 },
};

function history(): RoundSummary[] {
  return [
    {
      index: 0,
      caseId: 'wallet-dishes',
      caseTitle: '지갑과 설거지',
      roles: { A: SEATS.jisu, B: SEATS.hyunwoo },
      status: 'ranked',
      incompleteReason: null,
      score: { roles: { A: 1, B: 0.5 }, jurors: { [SEATS.seoyeon]: 1, [SEATS.minjae]: 1 }, validBallots: 2 },
      ranked: true,
    },
    {
      index: 1,
      caseId: 'group-project',
      caseTitle: '단체 과제 파일',
      roles: { A: SEATS.seoyeon, B: SEATS.jisu },
      status: 'practice',
      incompleteReason: 'no-manual-line',
      score: { roles: { A: 1.5, B: 0.5 }, jurors: { [SEATS.hyunwoo]: 2, [SEATS.minjae]: 0 }, validBallots: 2 },
      ranked: false,
    },
    {
      index: 2,
      caseId: 'band-room',
      caseTitle: '합주실 예약',
      roles: { A: SEATS.hyunwoo, B: SEATS.seoyeon },
      status: 'ranked',
      incompleteReason: null,
      score: { roles: { A: 2 / 3, B: 4 / 3 }, jurors: { [SEATS.jisu]: 2, [SEATS.minjae]: 1 }, validBallots: 2 },
      ranked: true,
    },
  ];
}

type Factory = (now: number) => FixtureResult;

const FACTORIES: Record<FixtureName, Factory> = {
  home: () => ({
    view: null,
    savedSession: { gameId: 'devils-edit', roomId: ROOM.roomId, seatId: SEATS.jisu, reconnectKey: 'fixture-key', roomCode: ROOM.roomCode },
  }),

  lobby: (now) => ({
    view: game(now, SEATS.jisu, { phase: 'lobby', roundIndex: -1, round: null }),
  }),

  'briefing-role-tutorial': (now) => ({
    view: withRound(
      now,
      SEATS.jisu,
      baseRound({
        myRole: 'A',
        stage: 'briefing',
        briefing: { deadline: now + 142_000, ready: { A: false, B: true }, accessibility: { A: true, B: false }, tutorial: true },
        secret: secretFor('A'),
      }),
    ),
  }),

  'briefing-juror': (now) => ({
    view: withRound(
      now,
      SEATS.seoyeon,
      baseRound({
        myRole: 'juror',
        stage: 'briefing',
        briefing: { deadline: now + 128_000, ready: { A: true, B: false }, accessibility: { A: false, B: false }, tutorial: true },
      }),
    ),
  }),

  'debate-role-myturn': (now) => ({
    view: withRound(
      now,
      SEATS.jisu,
      baseRound({
        myRole: 'A',
        stage: 'debate',
        secret: secretFor('A'),
        debate: debateAt(now, 'A', {
          turn: 4,
          remainMs: 12_000,
          upTo: 6,
          queues: { A: [{ seq: 6, questionId: 'fx-b1' }], B: [] },
          tokens: { A: 2, B: 2 },
          asked: { A: 2, B: 1 },
        }),
      }),
    ),
  }),

  /** 공방 시작 3초 카운트다운 중 (첫 발언자, 아직 질문 0회 → 첫 줄은 선서 질문) */
  'debate-role-lead': (now) => ({
    view: withRound(
      now,
      SEATS.jisu,
      baseRound({
        myRole: 'A',
        stage: 'debate',
        secret: secretFor('A'),
        debate: debateAt(now, 'A', {
          turn: 0,
          remainMs: 18_000, // startedAt = now + 3초
          upTo: 0,
          queues: { A: [], B: [] },
          tokens: { A: 3, B: 3 },
          asked: { A: 0, B: 0 },
        }),
      }),
    ),
  }),

  'debate-role-waiting': (now) => ({
    view: withRound(
      now,
      SEATS.hyunwoo,
      baseRound({
        myRole: 'B',
        stage: 'debate',
        secret: secretFor('B'),
        debate: debateAt(now, 'B', {
          turn: 4,
          remainMs: 12_000,
          upTo: 6,
          queues: { A: [{ seq: 6, questionId: 'fx-b1' }], B: [] },
          tokens: { A: 2, B: 2 },
          asked: { A: 2, B: 1 },
        }),
      }),
    ),
    draft: {
      burst: false,
      lines: [
        { mode: 'free', questionId: null, text: '설거지는 내가 했어' },
        { mode: 'free', questionId: null, text: '' },
      ],
    },
  }),

  'debate-role-burst': (now) => ({
    view: withRound(
      now,
      SEATS.jisu,
      baseRound({
        myRole: 'A',
        stage: 'debate',
        secret: secretFor('A'),
        debate: debateAt(now, 'A', {
          turn: 2,
          remainMs: 11_000,
          upTo: 3,
          queues: { A: [], B: [{ seq: 2, questionId: 'fx-a2' }] },
          tokens: { A: 2, B: 3 },
          asked: { A: 2, B: 0 },
        }),
      }),
    ),
    draft: {
      burst: true,
      lines: [
        { mode: 'free', questionId: null, text: '고마워, 근데 내 지갑은 왜 비었지?' },
        { mode: 'question', questionId: 'fx-a3', text: '' },
      ],
    },
  }),

  'debate-juror': (now) => {
    const startedAt = startedAtFor(now, 4, 12_000);
    return {
      view: withRound(
        now,
        SEATS.seoyeon,
        baseRound({
          myRole: 'juror',
          stage: 'debate',
          debate: { kind: 'juror', startedAt, turnMs: TURN_MS, endsAt: startedAt + 12 * TURN_MS },
        }),
      ),
    };
  },

  'cut-role': (now) => {
    const lines = roleLines(15);
    return {
      view: withRound(
        now,
        SEATS.jisu,
        baseRound({
          myRole: 'A',
          stage: 'cut',
          secret: secretFor('A'),
          cut: { kind: 'role', deadline: now + 24_000, graceUsed: false, lines, validStarts: validStarts(lines), mySeal: null, opponentSealed: true },
        }),
      ),
    };
  },

  'cut-juror': (now) => ({
    view: withRound(
      now,
      SEATS.seoyeon,
      baseRound({
        myRole: 'juror',
        stage: 'cut',
        cut: { kind: 'juror', deadline: now + 24_000, graceUsed: false, sealedCount: 1 },
      }),
    ),
  }),

  'jury-juror': (now) => ({
    view: withRound(
      now,
      SEATS.seoyeon,
      baseRound({
        myRole: 'juror',
        stage: 'jury',
        jury: {
          kind: 'juror',
          deadline: now + 40_000,
          graceUsed: false,
          cards: [
            { label: '\u{3260}', lines: cutLines(2) },
            { label: '\u{3261}', lines: cutLines(11) },
          ],
          overlapSeqs: [],
          myBallot: null,
          submittedCount: 0,
          jurorCount: 2,
        },
      }),
    ),
  }),

  'jury-juror-overlap': (now) => ({
    view: withRound(
      now,
      SEATS.seoyeon,
      baseRound({
        myRole: 'juror',
        stage: 'jury',
        jury: {
          kind: 'juror',
          deadline: now + 40_000,
          graceUsed: false,
          cards: [
            { label: '\u{3260}', lines: cutLines(1) },
            { label: '\u{3261}', lines: cutLines(2) },
          ],
          overlapSeqs: [2, 3],
          myBallot: null,
          submittedCount: 1,
          jurorCount: 2,
        },
      }),
    ),
  }),

  'jury-role': (now) => ({
    view: withRound(
      now,
      SEATS.jisu,
      baseRound({
        myRole: 'A',
        stage: 'jury',
        secret: secretFor('A'),
        jury: { kind: 'role', deadline: now + 26_000, graceUsed: true, cuts: { A: 2, B: 1 }, lines: roleLines(15), submittedCount: 1, jurorCount: 2 },
      }),
    ),
  }),

  reveal: (now) => {
    const truth = { A: false, B: false };
    const first: Record<string, Apology> = { [SEATS.seoyeon]: 'B', [SEATS.minjae]: 'both' };
    const revised: Record<string, Apology> = { [SEATS.seoyeon]: 'both', [SEATS.minjae]: 'both' };
    return {
      view: withRound(
        now,
        SEATS.seoyeon,
        baseRound({
          myRole: 'juror',
          stage: 'reveal',
          status: 'ranked',
          reveal: {
            status: 'ranked',
            reason: null,
            lines: FULL_LINES,
            cuts: { A: 2, B: 1 },
            leftCut: 'B',
            truth,
            facts: FACTS,
            ballots: Object.entries(BALLOTS).map(([seatId, b]) => ({ seatId, issueA: b.issueA, issueB: b.issueB })),
            myFirstApology: first[SEATS.seoyeon] ?? null,
            apologyFirst: tallyApology(first),
            apologyRevised: tallyApology(revised),
            myRevisedApology: 'both',
            score: scoreRound(BALLOTS, truth),
            ranked: true,
            questions: { A: A_QUESTIONS, B: B_QUESTIONS },
            resources: { tokensLeft: { A: 2, B: 3 }, questionsAsked: { A: 3, B: 1 } },
          },
        }),
      ),
    };
  },

  'reveal-incomplete': (now) => ({
    view: withRound(
      now,
      SEATS.jisu,
      baseRound({
        myRole: 'A',
        stage: 'reveal',
        status: 'incomplete',
        unrankedReason: null,
        reveal: {
          status: 'incomplete',
          reason: 'cut-missing',
          lines: FULL_LINES,
          cuts: { A: 2, B: null },
          leftCut: null,
          truth: { A: false, B: false },
          facts: FACTS,
          ballots: [],
          apologyFirst: tallyApology({}),
          apologyRevised: tallyApology({}),
          myFirstApology: null,
          myRevisedApology: null,
          score: null,
          ranked: false,
          questions: { A: A_QUESTIONS, B: B_QUESTIONS },
          resources: { tokensLeft: { A: 3, B: 3 }, questionsAsked: { A: 2, B: 1 } },
        },
      }),
    ),
  }),

  ended: (now) => ({
    view: game(now, SEATS.jisu, {
      phase: 'ended',
      roundIndex: 2,
      round: null,
      history: history(),
      players: players({ [SEATS.jisu]: 3, [SEATS.hyunwoo]: 0.5 + 2 / 3, [SEATS.seoyeon]: 1 + 4 / 3, [SEATS.minjae]: 2 }),
    }),
  }),
};

export function isFixtureName(x: string): x is FixtureName {
  return (FIXTURE_NAMES as readonly string[]).includes(x);
}

export function buildFixture(name: FixtureName, now: number): FixtureResult {
  return FACTORIES[name](now);
}
