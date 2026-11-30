/**
 * 뷰 투영 보조 함수 (소유: 뷰 작업자, 서버 전용)
 *
 * 원칙
 *  - 상태 객체를 통째로 펼치지(...spread) 않는다. 허용 필드만 하나씩 복사한다(화이트리스트).
 *  - 반환하는 배열·객체는 상태와 참조를 공유하지 않는다.
 *  - 입력 state를 바꾸지 않는다.
 *  - 사실표(변형)는 꼭 필요한 좌석·단계에서만 조회한다. 변형 id는 어떤 반환값에도 넣지 않는다.
 */
import { CUT_SIZE } from '../config';
import { getCase } from '../content/index';
import { windowSeqs } from '../engine/rules';
import type {
  Apology,
  Ballot,
  CaseCard,
  CutLineView,
  FactView,
  Line,
  QuestionCardView,
  RevealLineView,
  Role,
  RoleLineView,
  RoundScore,
  RoundState,
  RoundSummary,
  SeatId,
} from '../types';

/* ───────────── 사건·사실표 ───────────── */

export function caseOfRound(round: Pick<RoundState, 'caseId'>): CaseCard {
  return getCase(round.caseId);
}

/**
 * 판의 사실값 (사실 id → 참/거짓). 서버 내부 계산용 — 이 객체 자체를 뷰에 넣지 말 것.
 * 오류 메시지에도 변형 id를 넣지 않는다.
 */
export function truthOfRound(card: CaseCard, round: Pick<RoundState, 'variantId'>): Record<string, boolean> {
  const variant = card.variants.find((v) => v.id === round.variantId);
  if (!variant) throw new Error('뷰: 이 판의 사실표 변형을 찾을 수 없어요.');
  const out: Record<string, boolean> = {};
  for (const f of card.facts) {
    const v = variant.values[f.id];
    if (typeof v !== 'boolean') throw new Error(`뷰: 사실값이 비어 있어요 (${f.id}).`);
    out[f.id] = v;
  }
  return out;
}

/** 두 쟁점의 진위 */
export function issueTruth(card: CaseCard, truth: Record<string, boolean>): { A: boolean; B: boolean } {
  return { A: truth[card.issues.A.factId] === true, B: truth[card.issues.B.factId] === true };
}

/** 사실표 전체 (변형 값에 맞는 문장만, issue로 쟁점 사실 표시) */
export function factViews(card: CaseCard, truth: Record<string, boolean>): FactView[] {
  return card.facts.map((f) => {
    const value = truth[f.id] === true;
    const issue: Role | null = card.issues.A.factId === f.id ? 'A' : card.issues.B.factId === f.id ? 'B' : null;
    return { id: f.id, text: value ? f.trueText : f.falseText, value, issue };
  });
}

/** askedBy 배역의 질문 카드 (중립 질문 표시) */
export function questionCards(card: CaseCard, askedBy: Role): QuestionCardView[] {
  const neutralId = card.neutralQuestion[askedBy];
  return card.questions
    .filter((q) => q.askedBy === askedBy)
    .map((q) => ({ id: q.id, text: q.text, neutral: q.id === neutralId }));
}

/* ───────────── 줄 투영 ───────────── */

/** 배역용 줄: 답변 연결키(answersSeq)·질문 id 없음 */
export function roleLine(l: Line): RoleLineView {
  return {
    seq: l.seq,
    turn: l.turn,
    speaker: l.speaker,
    kind: l.kind,
    text: l.text,
    sworn: l.sworn === true,
    auto: l.auto === true,
  };
}

/** 배심원·내보내기용 줄: 줄 번호·화자·종류·원문·선서 여부만 */
/**
 * 배심원·내보내기용 줄: 허용 필드(줄 번호·화자·선서 여부·종류·원문)만.
 * 자동 침묵('silence')은 손으로 쓴 '…'(자유 줄)과 구별되지 않도록 'free'로 보낸다
 * — 자동 확정 여부(auto)는 공개 전에는 숨기는 정보다.
 */
export function cutLine(l: Line): CutLineView {
  return { seq: l.seq, speaker: l.speaker, kind: l.kind === 'silence' ? 'free' : l.kind, text: l.text, sworn: l.sworn === true };
}

/** 공개 후 줄: 연결키 포함 */
export function revealLine(l: Line): RevealLineView {
  const out: RevealLineView = roleLine(l);
  if (typeof l.answersSeq === 'number') out.answersSeq = l.answersSeq;
  if (typeof l.questionId === 'string') out.questionId = l.questionId;
  return out;
}

/** start부터 연속 CUT_SIZE줄 (존재하는 줄만, seq 순) */
export function windowLines(lines: readonly Line[], start: number | null | undefined): Line[] {
  if (typeof start !== 'number') return [];
  const out: Line[] = [];
  for (const s of windowSeqs(start, CUT_SIZE)) {
    const l = lines.find((x) => x.seq === s);
    if (l) out.push(l);
  }
  return out;
}

/* ───────────── 두 장(㉠/㉡) ───────────── */

export interface OrderedCards {
  /** ㉠ 창의 줄 */
  left: Line[];
  /** ㉡ 창의 줄 */
  right: Line[];
  /** 두 장에 모두 있는 줄 번호 (오름차순) */
  overlapSeqs: number[];
}

/**
 * 두 창이 모두 봉인되었을 때만 두 장을 만든다(아니면 null).
 * 왼쪽(㉠)은 배심 단계의 leftCut 선택자의 창. 배심 상태가 없으면(내보내기 등 예외 경로)
 * 선택자와 무관한 기준(시작 줄 번호 오름차순)으로 정렬한다.
 */
export function orderedCards(round: Pick<RoundState, 'cut' | 'jury' | 'debate'>): OrderedCards | null {
  const sealed = round.cut?.sealed;
  if (!sealed || typeof sealed.A !== 'number' || typeof sealed.B !== 'number') return null;
  const lines = round.debate?.lines ?? [];
  let leftRole: Role;
  if (round.jury) leftRole = round.jury.leftCut === 'B' ? 'B' : 'A';
  else leftRole = sealed.B < sealed.A ? 'B' : 'A';
  const rightRole: Role = leftRole === 'A' ? 'B' : 'A';
  const left = windowLines(lines, sealed[leftRole]);
  const right = windowLines(lines, sealed[rightRole]);
  const rightSeqs = new Set(right.map((l) => l.seq));
  const overlapSeqs = left
    .map((l) => l.seq)
    .filter((s) => rightSeqs.has(s))
    .sort((a, b) => a - b);
  return { left, right, overlapSeqs };
}

/* ───────────── 기타 복사 ───────────── */

export function copyBallot(b: Ballot): Ballot {
  return { issueA: b.issueA, issueB: b.issueB, apology: b.apology, at: b.at };
}

export function copyScore(s: RoundScore | null | undefined): RoundScore | null {
  if (!s) return null;
  const jurors: Record<SeatId, number> = {};
  for (const k of Object.keys(s.jurors ?? {})) {
    const v = s.jurors[k];
    if (typeof v === 'number') jurors[k] = v;
  }
  return { roles: { A: s.roles.A, B: s.roles.B }, jurors, validBallots: s.validBallots };
}

export function copyApologyMap(m: Record<SeatId, Apology> | null | undefined): Record<SeatId, Apology> {
  const out: Record<SeatId, Apology> = {};
  if (!m) return out;
  for (const k of Object.keys(m)) {
    const v = m[k];
    if (v === 'A' || v === 'B' || v === 'both' || v === 'hold') out[k] = v;
  }
  return out;
}

export function copySummary(h: RoundSummary): RoundSummary {
  return {
    index: h.index,
    caseId: h.caseId,
    caseTitle: h.caseTitle,
    roles: { A: h.roles.A, B: h.roles.B },
    status: h.status,
    incompleteReason: h.incompleteReason,
    score: copyScore(h.score),
    ranked: h.ranked === true,
  };
}

/** 배심원 목록 순서대로, 그 다음 목록 밖 좌석(있으면) 순서로 표 좌석을 나열 */
export function ballotSeats(jurors: readonly SeatId[], ballots: Record<SeatId, Ballot>): SeatId[] {
  const keys = Object.keys(ballots);
  const inOrder = jurors.filter((s) => keys.includes(s));
  const extra = keys.filter((s) => !jurors.includes(s));
  return [...inOrder, ...extra];
}
