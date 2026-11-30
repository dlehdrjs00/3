/**
 * E6 시뮬레이션 · 좌석별 관찰 (소유: 시뮬레이션 작업자)
 *
 * 봇은 GameState를 직접 받지 않는다. 드라이버가 이 파일의 함수로 "그 좌석에게 보이는 정보"(SPEC 8절)만 뽑아
 * 넘긴다. views/index.ts(다른 작업자 소유)에 의존하지 않도록 rules 헬퍼로 같은 정보를 계산한다.
 *
 *  - 배역: 비공개 사실표(사실값), 자기·상대 질문 카드, 원문(연결키·질문 id 없음), 내 대기열(답 미리보기),
 *          토큰·질문 수, 입력 제약, 발췌 때 합법 창 목록.
 *  - 배심원: 두 장(줄 번호·화자·선서 여부·종류·원문만), 겹친 줄 번호, 공개된 첫 발언자. 사실값 없음.
 */
import { TURN_COUNT } from '../packages/devils-edit/src/config';
import { caseOf, truthOf } from '../packages/devils-edit/src/engine/index';
import { answerFor, composerConstraints, other, questionById, speakerOf, validStarts } from '../packages/devils-edit/src/engine/rules';
import type { ComposerConstraints, GameState, LineKind, Role, SeatId } from '../packages/devils-edit/src/types';
import { semanticsOf, type CaseSemantics } from './knowledge';

/** 배역이 보는 원문 한 줄 (RoleLineView와 같은 필드) */
export interface RoleSeenLine {
  seq: number;
  turn: number;
  speaker: Role;
  kind: LineKind;
  text: string;
  sworn: boolean;
  auto: boolean;
}

/** 배역의 비공개 지식: 사건의 의미 정보 + 자기 사실표(배역 둘에게 보이는 사실값) */
export interface RoleKnowledge {
  me: Role;
  sem: CaseSemantics;
  /** 배역 뷰의 비공개 사실표 (FactView.value) */
  truth: Record<string, boolean>;
  firstSpeaker: Role;
}

export interface RoleDebateObs {
  k: RoleKnowledge;
  turn: number;
  turnMs: number;
  open: number;
  close: number;
  lines: RoleSeenLine[];
  myQueue: { seq: number; questionId: string; text: string; answer: string }[];
  tokens: { A: number; B: number };
  questionsAsked: { A: number; B: number };
  composer: ComposerConstraints;
}

export interface RoleCutObs {
  k: RoleKnowledge;
  startedAt: number;
  deadline: number;
  lines: RoleSeenLine[];
  validStarts: number[];
}

/** 배심원이 보는 줄 (CutLineView와 같은 필드) */
export interface JurorSeenLine {
  seq: number;
  speaker: Role;
  kind: LineKind;
  text: string;
  sworn: boolean;
}

export interface JurorObs {
  sem: CaseSemantics;
  firstSpeaker: Role;
  startedAt: number;
  deadline: number;
  /** 좌우 섞인 두 장 (선택자 정보 없음) */
  cards: [JurorSeenLine[], JurorSeenLine[]];
  overlapSeqs: number[];
}

function roleOfSeat(state: GameState, seat: SeatId): Role {
  const r = state.round!;
  if (r.roles.A === seat) return 'A';
  if (r.roles.B === seat) return 'B';
  throw new Error(`[sim] ${seat}은(는) 배역이 아니에요.`);
}

function roleKnowledge(state: GameState, seat: SeatId): RoleKnowledge {
  return {
    me: roleOfSeat(state, seat),
    sem: semanticsOf(caseOf(state)),
    truth: truthOf(state),
    firstSpeaker: state.round!.firstSpeaker,
  };
}

function seenLines(state: GameState): RoleSeenLine[] {
  return (state.round!.debate?.lines ?? []).map((l) => ({
    seq: l.seq,
    turn: l.turn,
    speaker: l.speaker,
    kind: l.kind,
    text: l.text,
    sworn: l.sworn,
    auto: l.auto,
  }));
}

export function observeRoleDebate(state: GameState, seat: SeatId): RoleDebateObs {
  const k = roleKnowledge(state, seat);
  const d = state.round!.debate!;
  const card = caseOf(state);
  const me = k.me;
  const isMyTurn = d.turnIndex < TURN_COUNT && speakerOf(d.turnIndex, d.firstSpeaker) === me;
  const open = d.startedAt + d.turnIndex * d.turnMs;
  return {
    k,
    turn: d.turnIndex,
    turnMs: d.turnMs,
    open,
    close: open + d.turnMs,
    lines: seenLines(state),
    myQueue: d.queues[me].map((it) => ({
      seq: it.seq,
      questionId: it.questionId,
      text: questionById(card, it.questionId)?.text ?? '',
      answer: answerFor(card, k.truth, it.questionId),
    })),
    tokens: { ...d.tokens },
    questionsAsked: { ...d.questionsAsked },
    composer: composerConstraints({
      turn: d.turnIndex,
      firstSpeaker: d.firstSpeaker,
      speaker: me,
      tokens: d.tokens[me],
      questionsAsked: d.questionsAsked[me],
      myQueue: d.queues[me],
      oppQueue: d.queues[other(me)],
      turnCount: TURN_COUNT,
      isMyTurn,
      submitted: isMyTurn && d.submitted,
      neutralQuestionId: card.neutralQuestion[me],
    }),
  };
}

export function observeRoleCut(state: GameState, seat: SeatId): RoleCutObs {
  const r = state.round!;
  const c = r.cut!;
  return {
    k: roleKnowledge(state, seat),
    startedAt: c.startedAt,
    deadline: c.deadline,
    lines: seenLines(state),
    validStarts: validStarts(r.debate?.lines ?? []),
  };
}

export function observeJuror(state: GameState): JurorObs {
  const r = state.round!;
  const j = r.jury!;
  const c = r.cut!;
  const lines = r.debate?.lines ?? [];
  const cardOf = (start: number | null): JurorSeenLine[] =>
    start === null
      ? []
      : lines
          .filter((l) => l.seq >= start && l.seq < start + 3)
          .map((l) => ({ seq: l.seq, speaker: l.speaker, kind: l.kind, text: l.text, sworn: l.sworn }));
  const left = cardOf(c.sealed[j.leftCut]);
  const right = cardOf(c.sealed[other(j.leftCut)]);
  const rightSeqs = new Set(right.map((l) => l.seq));
  return {
    sem: semanticsOf(caseOf(state)),
    firstSpeaker: r.firstSpeaker,
    startedAt: j.startedAt,
    deadline: j.deadline,
    cards: [left, right],
    overlapSeqs: left.map((l) => l.seq).filter((s) => rightSeqs.has(s)),
  };
}
