/**
 * 좌석별 뷰 투영 (소유: 뷰 작업자). 서명은 고정 계약.
 * 이 좌석에 허용된 정보만 담는다. 숨은 정보를 보내고 화면에서 가리는 방식 금지.
 *
 * SPEC 8절 정보 공개 범위 요약
 *  - 배심원: secret 없음. 공방 중에는 시계만, 발췌 중에는 봉인 개수만, 배심 중에는 두 장의 허용 필드만.
 *  - 배역: 사실표·질문 카드, 공방 중 원문(연결키 없음)·내 대기열(답 미리보기)·입력 제약,
 *          발췌 중 원문·합법 창·내 봉인·상대 봉인 "여부"만, 배심 중 두 창 시작과 제출 수.
 *  - 공개 단계에서만 모두에게 같은 RevealView(연결키·사실표·배심표 포함).
 *  - 변형 id는 어떤 뷰에도 없다. 엔진(engine/index.ts)에 의존하지 않고 상태·rules·content만 쓴다.
 */
import { GAME_ID, TURN_COUNT } from '../config';
import {
  answerFor,
  composerConstraints,
  other,
  questionById,
  scheduleOf,
  speakerOf,
  tallyApology,
  validStarts,
} from '../engine/rules';
import type {
  Apology,
  BriefingView,
  CaseCard,
  ExportData,
  GameState,
  GameView,
  JurorJuryView,
  JurorWaitCutView,
  JurorWaitDebateView,
  MyRole,
  Player,
  PlayerView,
  RevealView,
  Role,
  RoleCutView,
  RoleDebateView,
  RoleJuryView,
  RoundState,
  RoundView,
  SeatId,
} from '../types';
import { buildExport } from './export';
import {
  ballotSeats,
  caseOfRound,
  copyApologyMap,
  copyBallot,
  copyScore,
  copySummary,
  cutLine,
  factViews,
  issueTruth,
  orderedCards,
  questionCards,
  revealLine,
  roleLine,
  truthOfRound,
} from './project';

export { rulesSummary } from './export';

/* ───────────── 공통 ───────────── */

function playerView(state: GameState, p: Player): PlayerView {
  const total = state.totals?.[p.seatId];
  return {
    seatId: p.seatId,
    nickname: p.nickname,
    connected: p.connected === true,
    isHost: p.seatId === state.hostSeatId,
    total: typeof total === 'number' ? total : 0,
  };
}

function myRoleIn(round: RoundState, seatId: SeatId): MyRole {
  if (round.roles.A === seatId) return 'A';
  if (round.roles.B === seatId) return 'B';
  // 배역이 아닌 좌석은 모두 배심원 수준의 공개 범위
  return 'juror';
}

/* ───────────── 단계별 ───────────── */

function briefingView(round: RoundState): BriefingView {
  const b = round.briefing;
  return {
    deadline: b.deadline,
    ready: { A: b.ready.A === true, B: b.ready.B === true },
    accessibility: { A: b.accessibility.A === true, B: b.accessibility.B === true },
    tutorial: b.tutorial === true,
  };
}

function jurorDebateView(round: RoundState): JurorWaitDebateView | null {
  const d = round.debate;
  if (!d) return null;
  return { kind: 'juror', startedAt: d.startedAt, turnMs: d.turnMs, endsAt: d.startedAt + TURN_COUNT * d.turnMs };
}

function roleDebateView(
  round: RoundState,
  me: Role,
  card: CaseCard,
  truth: () => Record<string, boolean>,
): RoleDebateView | null {
  const d = round.debate;
  if (!d) return null;
  const opp = other(me);
  const live = d.turnIndex >= 0 && d.turnIndex < TURN_COUNT;
  const isMyTurn = live && speakerOf(d.turnIndex, d.firstSpeaker) === me;
  const myQueueState = d.queues[me] ?? [];
  const oppQueueState = d.queues[opp] ?? [];
  const myQueue = myQueueState.map((item) => {
    const q = questionById(card, item.questionId);
    return {
      seq: item.seq,
      questionId: item.questionId,
      text: q ? q.text : '',
      answer: q ? answerFor(card, truth(), item.questionId) : '',
    };
  });
  // 기준 턴: 내 턴이고 아직 제출 전이면 현재 턴, 아니면(상대 턴이거나 이미 제출함) 나의 다음 턴(초안 사전 검증용).
  // 남은 내 턴이 없으면 현재 턴.
  let planTurn = d.turnIndex;
  const submittedNow = isMyTurn && d.submitted === true;
  if ((!isMyTurn || submittedNow) && live) {
    for (let t = Math.max(d.turnIndex, 0) + (submittedNow ? 1 : 0); t < TURN_COUNT; t++) {
      if (speakerOf(t, d.firstSpeaker) === me) {
        planTurn = t;
        break;
      }
    }
  }
  const composer = composerConstraints({
    turn: planTurn,
    firstSpeaker: d.firstSpeaker,
    speaker: me,
    tokens: d.tokens[me],
    questionsAsked: d.questionsAsked[me],
    myQueue: myQueueState,
    oppQueue: oppQueueState,
    turnCount: TURN_COUNT,
    isMyTurn,
    submitted: isMyTurn && d.submitted === true,
    neutralQuestionId: card.neutralQuestion[me],
  });
  return {
    kind: 'role',
    startedAt: d.startedAt,
    turnMs: d.turnMs,
    accessible: d.accessible === true,
    turnIndex: d.turnIndex,
    turnDeadline: d.startedAt + Math.min(Math.max(d.turnIndex, 0) + 1, TURN_COUNT) * d.turnMs,
    schedule: scheduleOf(d.firstSpeaker, TURN_COUNT),
    lines: d.lines.map(roleLine),
    myQueue,
    tokens: { A: d.tokens.A, B: d.tokens.B },
    questionsAsked: { A: d.questionsAsked.A, B: d.questionsAsked.B },
    composer,
  };
}

function jurorCutView(round: RoundState): JurorWaitCutView | null {
  const c = round.cut;
  if (!c) return null;
  const sealedCount = (typeof c.sealed.A === 'number' ? 1 : 0) + (typeof c.sealed.B === 'number' ? 1 : 0);
  return { kind: 'juror', deadline: c.deadline, graceUsed: c.graceUsed === true, sealedCount };
}

function roleCutView(round: RoundState, me: Role): RoleCutView | null {
  const c = round.cut;
  if (!c) return null;
  const lines = round.debate?.lines ?? [];
  const mine = c.sealed[me];
  return {
    kind: 'role',
    deadline: c.deadline,
    graceUsed: c.graceUsed === true,
    lines: lines.map(roleLine),
    validStarts: validStarts(lines),
    mySeal: typeof mine === 'number' ? mine : null,
    // 상대가 고른 시작 줄은 절대 보내지 않는다 — 봉인 여부만
    opponentSealed: typeof c.sealed[other(me)] === 'number',
  };
}

function submittedCountOf(round: RoundState): number {
  const ballots = round.jury?.ballots ?? {};
  return round.jurors.filter((s) => Object.prototype.hasOwnProperty.call(ballots, s)).length;
}

function jurorJuryView(round: RoundState, seatId: SeatId): JurorJuryView | null {
  const j = round.jury;
  if (!j) return null;
  const cards = orderedCards(round);
  const own = Object.prototype.hasOwnProperty.call(j.ballots, seatId) ? j.ballots[seatId] : undefined;
  return {
    kind: 'juror',
    deadline: j.deadline,
    graceUsed: j.graceUsed === true,
    cards: [
      { label: '㉠', lines: cards ? cards.left.map(cutLine) : [] },
      { label: '㉡', lines: cards ? cards.right.map(cutLine) : [] },
    ],
    overlapSeqs: cards ? cards.overlapSeqs.slice() : [],
    // 본인 표만. 다른 배심원의 표는 공개 전 절대 넣지 않는다.
    myBallot: own ? copyBallot(own) : null,
    submittedCount: submittedCountOf(round),
    jurorCount: round.jurors.length,
  };
}

function roleJuryView(round: RoundState): RoleJuryView | null {
  const j = round.jury;
  if (!j) return null;
  const sealed = round.cut?.sealed;
  return {
    kind: 'role',
    deadline: j.deadline,
    graceUsed: j.graceUsed === true,
    cuts: {
      A: typeof sealed?.A === 'number' ? sealed.A : 0,
      B: typeof sealed?.B === 'number' ? sealed.B : 0,
    },
    lines: (round.debate?.lines ?? []).map(roleLine),
    submittedCount: submittedCountOf(round),
    jurorCount: round.jurors.length,
  };
}

function revealStatus(round: RoundState): RevealView['status'] {
  if (round.status !== 'live') return round.status;
  // 방어적 도출 (엔진이 공개 진입 시 확정하는 것이 정상)
  if (round.incompleteReason) return 'incomplete';
  if (round.unrankedReason === 'no-manual-line') return 'practice';
  if (round.unrankedReason) return 'incomplete';
  return 'ranked';
}

function revealView(round: RoundState, seatId: SeatId, card: CaseCard, truth: () => Record<string, boolean>): RevealView {
  const r = round.reveal;
  const status = revealStatus(round);
  const first = copyApologyMap(r?.apologyFirst);
  const revised = copyApologyMap(r?.apologyRevised);
  // 변경 후 집계: 1차 표 위에 바꾼 표를 덮어쓴 현재 분포 (엔진이 전체 사본을 두든 변경분만 두든 같은 결과)
  const current: Record<SeatId, Apology> = {};
  for (const k of Object.keys(first)) current[k] = first[k]!;
  for (const k of Object.keys(revised)) current[k] = revised[k]!;
  const ballots = round.jury?.ballots ?? {};
  const t = truth();
  return {
    status,
    reason: round.incompleteReason ?? round.unrankedReason ?? null,
    lines: (round.debate?.lines ?? []).map(revealLine),
    cuts: {
      A: typeof round.cut?.sealed.A === 'number' ? round.cut.sealed.A : null,
      B: typeof round.cut?.sealed.B === 'number' ? round.cut.sealed.B : null,
    },
    leftCut: round.jury ? (round.jury.leftCut === 'B' ? 'B' : 'A') : null,
    truth: issueTruth(card, t),
    facts: factViews(card, t),
    ballots: ballotSeats(round.jurors, ballots).map((s) => {
      const b = ballots[s]!;
      return { seatId: s, issueA: b.issueA, issueB: b.issueB };
    }),
    apologyFirst: tallyApology(first),
    apologyRevised: tallyApology(current),
    myFirstApology: Object.prototype.hasOwnProperty.call(first, seatId) ? first[seatId]! : null,
    myRevisedApology: Object.prototype.hasOwnProperty.call(revised, seatId) ? revised[seatId]! : null,
    score: copyScore(r?.score),
    ranked: status === 'ranked',
    questions: { A: questionCards(card, 'A'), B: questionCards(card, 'B') },
    resources: round.debate
      ? {
          tokensLeft: { A: round.debate.tokens.A, B: round.debate.tokens.B },
          questionsAsked: { A: round.debate.questionsAsked.A, B: round.debate.questionsAsked.B },
        }
      : null,
  };
}

function roundView(round: RoundState, seatId: SeatId): RoundView {
  const card = caseOfRound(round);
  const myRole = myRoleIn(round, seatId);
  // 사실표는 필요한 좌석·단계에서만 지연 조회
  let truthCache: Record<string, boolean> | null = null;
  const truth = () => (truthCache ??= truthOfRound(card, round));
  const stage = round.stage;
  const role: Role | null = myRole === 'juror' ? null : myRole;

  let debate: RoundView['debate'] = null;
  let cut: RoundView['cut'] = null;
  let jury: RoundView['jury'] = null;
  let reveal: RoundView['reveal'] = null;
  if (stage === 'debate') debate = role ? roleDebateView(round, role, card, truth) : jurorDebateView(round);
  else if (stage === 'cut') cut = role ? roleCutView(round, role) : jurorCutView(round);
  else if (stage === 'jury') jury = role ? roleJuryView(round) : jurorJuryView(round, seatId);
  else if (stage === 'reveal') reveal = revealView(round, seatId, card, truth);

  return {
    index: round.index,
    caseId: card.id,
    caseTitle: card.title,
    situation: card.situation,
    characters: { A: card.characters.A, B: card.characters.B },
    issues: { A: card.issues.A.text, B: card.issues.B.text },
    roles: { A: round.roles.A, B: round.roles.B },
    jurors: round.jurors.slice(),
    myRole,
    firstSpeaker: round.firstSpeaker,
    stage,
    status: round.status,
    // '수동 줄 없음'은 공방 내용(자동 확정 여부)에서 나온 정보라 공개 전 배심원에게는 숨긴다.
    // ('absence'는 접속 상태에서 나온 공개 정보라 그대로 둔다.)
    unrankedReason:
      round.unrankedReason === 'no-manual-line' && myRole === 'juror' && round.stage !== 'reveal' ? null : (round.unrankedReason ?? null),
    turnCount: TURN_COUNT,
    briefing: stage === 'briefing' ? briefingView(round) : null,
    // 배역에게만: 비밀 사실표와 질문 카드 (배심원은 항상 null)
    secret: role
      ? { facts: factViews(card, truth()), myQuestions: questionCards(card, role), opponentQuestions: questionCards(card, other(role)) }
      : null,
    debate,
    cut,
    jury,
    reveal,
  };
}

/* ───────────── 진입점 ───────────── */

export function viewFor(state: GameState, seatId: SeatId, now: number): GameView {
  const me = state.players.find((p) => p.seatId === seatId);
  const host = state.players.find((p) => p.seatId === state.hostSeatId);
  const players = state.players.map((p) => playerView(state, p));
  const base = {
    gameId: GAME_ID,
    roomId: state.roomId,
    roomCode: state.roomCode,
    serverNow: now,
    phase: state.phase,
    players,
    settings: { rounds: state.settings.rounds },
    roundIndex: state.roundIndex,
    hostActionsOpen: !host || host.connected !== true,
  };
  if (!me) {
    // 방에 없는 좌석: 판 정보·기록 없이 안전한 최소 뷰
    return { ...base, you: { seatId: String(seatId ?? ''), nickname: '', isHost: false }, round: null, history: [] };
  }
  const round = state.phase !== 'lobby' && state.round ? roundView(state.round, seatId) : null;
  return {
    ...base,
    you: { seatId: me.seatId, nickname: me.nickname, isHost: me.seatId === state.hostSeatId },
    round,
    history: (state.history ?? []).map(copySummary),
  };
}

/** 외부 내보내기: 원문 공개 전에는 공개 상황·쟁점·규칙·두 장만 */
export function exportFor(state: GameState, seatId: SeatId, _now: number): ExportData {
  return buildExport(state, seatId);
}
