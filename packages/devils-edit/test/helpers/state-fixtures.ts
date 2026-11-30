/**
 * 뷰 테스트용 GameState 픽스처 빌더 (엔진에 의존하지 않고 상태를 직접 구성한다)
 *
 * - 사건: 지갑과 설거지(wallet-dishes), 변형 wd-v1 (설거지 = 참, 지갑 = 거짓, 영수증 = 거짓)
 * - 플레이어 4명: A = 민지 좌석, B = 준호 좌석, 배심원 2명
 * - 첫 판(roundIndex 0) → 첫 발언자 A, 튜토리얼 판
 * - 기준 장면 5줄 + 12턴을 채운 원문(REFERENCE_SCRIPT)
 *
 *   seq 턴 화자 종류      원문                 연결
 *    1   0  A   question  어제 설거지 네가 했어?  wd-q1
 *    2   0  A   question  내 지갑에 손댄 것도?    wd-q2 (연타)
 *    3   1  B   answer    응                    → 1
 *    4   2  A   free      실망이다
 *    5   3  B   answer    아니                  → 2
 *    6   4  A   free      거짓말하지 마
 *    7   5  B   question  영수증도 네가 버렸어?    wd-q5 (B의 강제 질문 턴)
 *    8   6  A   answer    아니                  → 7
 *    9   7  B   free      나도 억울해
 *   10   8  A   question  어젯밤 집에 있었어?    wd-q3
 *   11   9  B   answer    응                    → 10
 *   12  10  A   free      그럼 누가 했어
 *   13  11  B   silence   …                     (자동 확정)
 */
import {
  BRIEFING_MS,
  BURST_TOKENS,
  CUT_MS,
  DEBATE_LEAD_MS,
  JURY_MS,
  SILENCE_TEXT,
  TURN_COUNT,
  TURN_MS,
  TUTORIAL_EXTRA_MS,
} from '../../src/config';
import { walletDishes } from '../../src/content/wallet-dishes';
import { answerFor, other, questionById, scoreRound, speakerOf } from '../../src/engine/rules';
import type {
  Apology,
  Ballot,
  DebateState,
  GameState,
  Line,
  Player,
  QueueItem,
  Role,
  RoundStage,
  RoundState,
  RoundStatus,
  SeatId,
  TurnRecord,
  Verdict,
} from '../../src/types';

export const CASE = walletDishes;
export const VARIANT_ID = 'wd-v1';
const variant = walletDishes.variants.find((v) => v.id === VARIANT_ID)!;
export const TRUTH: Record<string, boolean> = { ...variant.values };
/** wd-v1의 두 쟁점 진위: 영수증(A) 거짓, 지갑(B) 거짓 */
export const ISSUE_TRUTH = { A: TRUTH.receipt_A!, B: TRUTH.wallet_B! };

export const SEATS = {
  A: 'seat-minji',
  B: 'seat-junho',
  J1: 'seat-juror-1',
  J2: 'seat-juror-2',
} as const;
export const JURORS: SeatId[] = [SEATS.J1, SEATS.J2];

/** 게임 시작 시각 */
export const T0 = 1_800_000_000_000;
export const BRIEFING_DEADLINE = T0 + BRIEFING_MS + TUTORIAL_EXTRA_MS;
/** 공방 턴 0이 열리는 시각 */
export const DEBATE_START = T0 + 20_000 + DEBATE_LEAD_MS;
export const DEBATE_END = DEBATE_START + TURN_COUNT * TURN_MS;
export const CUT_START = DEBATE_END;
export const JURY_START = CUT_START + 12_000;
export const REVEAL_AT = JURY_START + 20_000;

/* ───────────── 원문 스크립트 ───────────── */

export type ScriptLine =
  | { kind: 'question'; questionId: string }
  | { kind: 'answer' }
  | { kind: 'free'; text: string }
  | { kind: 'silence' };

export interface ScriptTurn {
  lines: ScriptLine[];
  /** 서버 자동 확정 턴이면 true (1줄만) */
  auto?: boolean;
}

export const REFERENCE_SCRIPT: ScriptTurn[] = [
  { lines: [{ kind: 'question', questionId: 'wd-q1' }, { kind: 'question', questionId: 'wd-q2' }] },
  { lines: [{ kind: 'answer' }] },
  { lines: [{ kind: 'free', text: '실망이다' }] },
  { lines: [{ kind: 'answer' }] },
  { lines: [{ kind: 'free', text: '거짓말하지 마' }] },
  { lines: [{ kind: 'question', questionId: 'wd-q5' }] },
  { lines: [{ kind: 'answer' }] },
  { lines: [{ kind: 'free', text: '나도 억울해' }] },
  { lines: [{ kind: 'question', questionId: 'wd-q3' }] },
  { lines: [{ kind: 'answer' }] },
  { lines: [{ kind: 'free', text: '그럼 누가 했어' }] },
  { lines: [{ kind: 'silence' }], auto: true },
];

/** 두 배역 모두 대기열이 남는 장면 (턴 2 시작 시점에 A 대기열 [4], B 대기열 [2]) */
export const BOTH_QUEUES_SCRIPT: ScriptTurn[] = [
  { lines: [{ kind: 'question', questionId: 'wd-q1' }, { kind: 'question', questionId: 'wd-q2' }] },
  { lines: [{ kind: 'answer' }, { kind: 'question', questionId: 'wd-q5' }] },
];

/** 각 줄의 고유 문구(‘응’·‘아니’처럼 여러 번 나오는 문구는 제외) */
export const UNIQUE_TEXT_BY_SEQ: Record<number, string> = {
  1: '어제 설거지 네가 했어?',
  2: '내 지갑에 손댄 것도?',
  4: '실망이다',
  6: '거짓말하지 마',
  7: '영수증도 네가 버렸어?',
  9: '나도 억울해',
  10: '어젯밤 집에 있었어?',
  12: '그럼 누가 했어',
  13: SILENCE_TEXT,
};

export type DebateReplay = Pick<DebateState, 'lines' | 'queues' | 'tokens' | 'questionsAsked' | 'manualLines' | 'turns'>;

/** 스크립트의 앞 turnsDone턴을 확정한 원문·대기열·자원 상태를 계산한다 (엔진과 무관한 픽스처 재생기) */
export function replayScript(
  script: ScriptTurn[],
  turnsDone: number,
  firstSpeaker: Role = 'A',
  startedAt = DEBATE_START,
  turnMs = TURN_MS,
): DebateReplay {
  const lines: Line[] = [];
  const queues: { A: QueueItem[]; B: QueueItem[] } = { A: [], B: [] };
  const tokens = { A: BURST_TOKENS, B: BURST_TOKENS };
  const questionsAsked = { A: 0, B: 0 };
  const manualLines = { A: 0, B: 0 };
  const turns: TurnRecord[] = [];
  let seq = 1;
  for (let t = 0; t < turnsDone && t < script.length; t++) {
    const turn = script[t]!;
    const speaker = speakerOf(t, firstSpeaker);
    const opp = other(speaker);
    const at = startedAt + t * turnMs + (turn.auto ? turnMs : 5_000);
    const auto = turn.auto === true;
    const seqs: number[] = [];
    for (const sl of turn.lines) {
      let line: Line;
      if (sl.kind === 'question') {
        const q = questionById(CASE, sl.questionId);
        if (!q || q.askedBy !== speaker) throw new Error(`픽스처: ${speaker}가 물을 수 없는 질문 ${sl.questionId}`);
        line = { seq, turn: t, speaker, kind: 'question', text: q.text, sworn: true, questionId: q.id, auto, at };
        queues[opp].push({ seq, questionId: q.id });
        questionsAsked[speaker]++;
      } else if (sl.kind === 'answer') {
        const item = queues[speaker].shift();
        if (!item) throw new Error(`픽스처: 턴 ${t}에 ${speaker}가 답할 질문이 없음`);
        line = {
          seq,
          turn: t,
          speaker,
          kind: 'answer',
          text: answerFor(CASE, TRUTH, item.questionId),
          sworn: true,
          answersSeq: item.seq,
          auto,
          at,
        };
      } else if (sl.kind === 'free') {
        line = { seq, turn: t, speaker, kind: 'free', text: sl.text, sworn: false, auto, at };
      } else {
        line = { seq, turn: t, speaker, kind: 'silence', text: SILENCE_TEXT, sworn: false, auto: true, at };
      }
      lines.push(line);
      seqs.push(seq);
      if (!line.auto) manualLines[speaker]++;
      seq++;
    }
    if (turn.lines.length === 2) tokens[speaker]--;
    turns.push({ turn: t, speaker, seqs, auto, burst: turn.lines.length === 2, at });
  }
  return { lines, queues, tokens, questionsAsked, manualLines, turns };
}

/* ───────────── 상태 빌더 ───────────── */

export interface BallotInput {
  issueA: Verdict;
  issueB: Verdict;
  apology: Apology;
  at?: number;
}

export interface FixtureOptions {
  stage?: 'lobby' | RoundStage;
  /** 원문 스크립트 (기본: REFERENCE_SCRIPT) */
  script?: ScriptTurn[];
  /** debate 단계: 현재 턴 번호(= 이미 확정된 턴 수). 기본 0 */
  turnIndex?: number;
  /** debate 단계: 현재 턴 제출 여부 */
  submitted?: boolean;
  /** cut/jury/reveal 단계: 봉인된 창 시작 seq */
  sealed?: { A: number | null; B: number | null };
  /** jury/reveal 단계: 배심원에게 ㉠으로 보이는 창의 선택자 */
  leftCut?: Role;
  /** jury/reveal 단계: 배심표 */
  ballots?: Record<SeatId, BallotInput>;
  /** reveal 단계: 공개 후 바꾼 사과표 */
  apologyRevised?: Record<SeatId, Apology>;
  /** reveal 단계 판 상태 (기본 ranked) */
  status?: Exclude<RoundStatus, 'live'>;
  hostConnected?: boolean;
  /** 배심 단계가 없었던 공개(기권 등)를 만들 때 true */
  noJury?: boolean;
}

export function makePlayers(hostConnected = true): Player[] {
  return [
    { seatId: SEATS.A, nickname: '하늘', joinedAt: T0 - 4000, connected: hostConnected, disconnectedAt: hostConnected ? null : T0 - 100 },
    { seatId: SEATS.B, nickname: '바다', joinedAt: T0 - 3000, connected: true, disconnectedAt: null },
    { seatId: SEATS.J1, nickname: '구름', joinedAt: T0 - 2000, connected: true, disconnectedAt: null },
    { seatId: SEATS.J2, nickname: '별빛', joinedAt: T0 - 1000, connected: true, disconnectedAt: null },
  ];
}

function baseState(opts: FixtureOptions): GameState {
  return {
    schema: 1,
    roomId: 'room-test-1',
    roomCode: 'QWER',
    seed: 'seed-test',
    hostSeatId: SEATS.A,
    players: makePlayers(opts.hostConnected ?? true),
    settings: { rounds: 3 },
    phase: 'lobby',
    roundIndex: -1,
    round: null,
    history: [],
    totals: {},
    match: 0,
    options: {},
  };
}

const DEFAULT_SEALED = { A: 2, B: 3 };

export function buildState(opts: FixtureOptions = {}): GameState {
  const state = baseState(opts);
  const stage = opts.stage ?? 'briefing';
  if (stage === 'lobby') return state;

  const script = opts.script ?? REFERENCE_SCRIPT;
  const stageOrder: RoundStage[] = ['briefing', 'debate', 'cut', 'jury', 'reveal'];
  const si = stageOrder.indexOf(stage);

  const round: RoundState = {
    index: 0,
    caseId: CASE.id,
    variantId: VARIANT_ID,
    roles: { A: SEATS.A, B: SEATS.B },
    jurors: JURORS.slice(),
    firstSpeaker: 'A',
    stage,
    status: 'live',
    incompleteReason: null,
    unrankedReason: null,
    forfeitedBy: null,
    briefing: {
      startedAt: T0,
      deadline: BRIEFING_DEADLINE,
      ready: { A: si >= 1, B: si >= 1 },
      accessibility: { A: false, B: false },
      tutorial: true,
    },
    debate: null,
    cut: null,
    jury: null,
    reveal: null,
  };

  if (si >= 1) {
    const turnIndex = stage === 'debate' ? (opts.turnIndex ?? 0) : TURN_COUNT;
    const r = replayScript(script, turnIndex);
    round.debate = {
      firstSpeaker: 'A',
      accessible: false,
      turnMs: TURN_MS,
      startedAt: DEBATE_START,
      turnIndex,
      submitted: stage === 'debate' ? opts.submitted === true : false,
      ...r,
    };
  }
  if (si >= 2) {
    const sealed = opts.sealed ?? (stage === 'cut' ? { A: null, B: null } : DEFAULT_SEALED);
    round.cut = { startedAt: CUT_START, deadline: CUT_START + CUT_MS, graceUsed: false, sealed: { A: sealed.A, B: sealed.B } };
  }
  const ballots: Record<SeatId, Ballot> = {};
  for (const [s, b] of Object.entries(opts.ballots ?? {})) {
    ballots[s] = { issueA: b.issueA, issueB: b.issueB, apology: b.apology, at: b.at ?? JURY_START + 5_000 };
  }
  if (si >= 3 && !opts.noJury) {
    round.jury = { startedAt: JURY_START, deadline: JURY_START + JURY_MS, graceUsed: false, leftCut: opts.leftCut ?? 'A', ballots };
  }
  if (si >= 4) {
    const status = opts.status ?? 'ranked';
    round.status = status;
    const apologyFirst: Record<SeatId, Apology> = {};
    for (const [s, b] of Object.entries(ballots)) apologyFirst[s] = b.apology;
    const score = opts.noJury ? null : scoreRound(ballots, ISSUE_TRUTH);
    round.reveal = { at: REVEAL_AT, apologyFirst, apologyRevised: { ...(opts.apologyRevised ?? {}) }, score };
    if (status === 'ranked' && score) {
      state.totals = { [SEATS.A]: score.roles.A, [SEATS.B]: score.roles.B, ...score.jurors };
      state.history = [
        {
          index: 0,
          caseId: CASE.id,
          caseTitle: CASE.title,
          roles: { A: SEATS.A, B: SEATS.B },
          status: 'ranked',
          incompleteReason: null,
          score: { roles: { ...score.roles }, jurors: { ...score.jurors }, validBallots: score.validBallots },
          ranked: true,
        },
      ];
    }
  }

  state.phase = 'round';
  state.roundIndex = 0;
  state.round = round;
  return state;
}

/** 각 단계 대표 시각 (뷰의 now 인자용) */
export function nowFor(state: GameState): number {
  const r = state.round;
  if (!r) return T0;
  switch (r.stage) {
    case 'briefing':
      return T0 + 1_000;
    case 'debate':
      return DEBATE_START + Math.min(r.debate!.turnIndex, TURN_COUNT - 1) * TURN_MS + 1_000;
    case 'cut':
      return CUT_START + 1_000;
    case 'jury':
      return JURY_START + 1_000;
    default:
      return REVEAL_AT + 1_000;
  }
}

/* ───────────── 단계별 단축 빌더 ───────────── */

export const lobbyState = (o: FixtureOptions = {}) => buildState({ ...o, stage: 'lobby' });
export const briefingState = (o: FixtureOptions = {}) => buildState({ ...o, stage: 'briefing' });
export const debateState = (turnIndex = 0, o: FixtureOptions = {}) => buildState({ ...o, stage: 'debate', turnIndex });
export const cutState = (sealed: { A: number | null; B: number | null } = { A: null, B: null }, o: FixtureOptions = {}) =>
  buildState({ ...o, stage: 'cut', sealed });
export const juryState = (o: FixtureOptions = {}) => buildState({ ...o, stage: 'jury' });
export const revealState = (o: FixtureOptions = {}) => buildState({ ...o, stage: 'reveal' });

/** 객체를 재귀적으로 얼린다 (뷰가 입력 state를 바꾸지 않는지 확인용) */
export function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}

/** 값 안의 모든 객체·배열 참조 */
export function collectRefs(o: unknown, out = new Set<object>()): Set<object> {
  if (o && typeof o === 'object') {
    if (out.has(o)) return out;
    out.add(o);
    for (const v of Object.values(o as Record<string, unknown>)) collectRefs(v, out);
  }
  return out;
}

/** 값 안의 모든 키 이름 */
export function collectKeys(o: unknown, out = new Set<string>()): Set<string> {
  if (o && typeof o === 'object') {
    if (!Array.isArray(o)) for (const k of Object.keys(o)) out.add(k);
    for (const v of Object.values(o as Record<string, unknown>)) collectKeys(v, out);
  }
  return out;
}
