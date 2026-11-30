/**
 * 개발용 픽스처 공통 장면 (손으로 만든 데이터 — 서버 콘텐츠를 import하지 않는다).
 * 줄 1~5는 공개된 브리프의 기준 장면. 사실표 문장은 모두 '(예시)'로 시작하는 가짜 문장이다.
 */
import type {
  FactView,
  PlayerView,
  QuestionCardView,
  RevealLineView,
  Role,
  RoleLineView,
  RoundView,
} from '@de/devils-edit/client-safe';

export const SEATS = { jisu: 'seat-jisu', hyunwoo: 'seat-hyunwoo', seoyeon: 'seat-seoyeon', minjae: 'seat-minjae' } as const;

export function players(totals: Partial<Record<string, number>> = {}): PlayerView[] {
  return [
    { seatId: SEATS.jisu, nickname: '지수', connected: true, isHost: true, total: totals[SEATS.jisu] ?? 0 },
    { seatId: SEATS.hyunwoo, nickname: '현우', connected: true, isHost: false, total: totals[SEATS.hyunwoo] ?? 0 },
    { seatId: SEATS.seoyeon, nickname: '서연', connected: true, isHost: false, total: totals[SEATS.seoyeon] ?? 0 },
    { seatId: SEATS.minjae, nickname: '민재', connected: false, isHost: false, total: totals[SEATS.minjae] ?? 0 },
  ];
}

export const CHARACTERS = { A: '민지', B: '준호' };
export const ISSUES = { A: '민지가 영수증을 버렸다', B: '준호가 지갑에 손댔다' };
export const SITUATION =
  '(예시) 함께 사는 민지와 준호. 민지 지갑에서 만 원이 사라졌고, 정산할 영수증도 안 보인다. 싱크대만 유난히 깨끗하다.';

export const A_QUESTIONS: QuestionCardView[] = [
  { id: 'fx-a1', text: '어제 설거지 네가 했어?', neutral: false },
  { id: 'fx-a2', text: '내 지갑에 손댄 것도?', neutral: false },
  { id: 'fx-a3', text: '어젯밤 늦게 들어왔어?', neutral: true },
  { id: 'fx-a4', text: '야식 시켜 먹었어?', neutral: false },
];
export const B_QUESTIONS: QuestionCardView[] = [
  { id: 'fx-b1', text: '마트 들렀다 왔어?', neutral: true },
  { id: 'fx-b2', text: '정산 영수증 봤어?', neutral: false },
  { id: 'fx-b3', text: '지갑 가방에 넣었어?', neutral: false },
  { id: 'fx-b4', text: '분리수거 끝냈어?', neutral: false },
];

export const FACTS: FactView[] = [
  { id: 'fx-f1', text: '(예시) 영수증은 민지 손을 거치지 않았다.', value: false, issue: 'A' },
  { id: 'fx-f2', text: '(예시) 준호는 지갑 근처에도 가지 않았다.', value: false, issue: 'B' },
  { id: 'fx-f3', text: '(예시) 설거지는 준호가 끝냈다.', value: true, issue: null },
  { id: 'fx-f4', text: '(예시) 민지는 저녁에 마트를 다녀왔다.', value: true, issue: null },
  { id: 'fx-f5', text: '(예시) 준호는 자정 전에 귀가했다.', value: true, issue: null },
  { id: 'fx-f6', text: '(예시) 정산 영수증은 아무도 보지 못했다.', value: true, issue: null },
];

/** 전체 원문 15줄 (공개 단계에서 쓰는 완성형). 턴 번호는 0부터, 첫 발언자 A. */
export const FULL_LINES: RevealLineView[] = [
  { seq: 1, turn: 0, speaker: 'A', kind: 'question', text: '어제 설거지 네가 했어?', sworn: true, auto: false, questionId: 'fx-a1' },
  { seq: 2, turn: 0, speaker: 'A', kind: 'question', text: '내 지갑에 손댄 것도?', sworn: true, auto: false, questionId: 'fx-a2' },
  { seq: 3, turn: 1, speaker: 'B', kind: 'answer', text: '응', sworn: true, auto: false, answersSeq: 1 },
  { seq: 4, turn: 2, speaker: 'A', kind: 'free', text: '실망이다', sworn: false, auto: false },
  { seq: 5, turn: 3, speaker: 'B', kind: 'answer', text: '아니', sworn: true, auto: false, answersSeq: 2 },
  { seq: 6, turn: 3, speaker: 'B', kind: 'question', text: '마트 들렀다 왔어?', sworn: true, auto: false, questionId: 'fx-b1' },
  { seq: 7, turn: 4, speaker: 'A', kind: 'answer', text: '응', sworn: true, auto: false, answersSeq: 6 },
  { seq: 8, turn: 5, speaker: 'B', kind: 'free', text: '그럼 영수증은?', sworn: false, auto: false },
  { seq: 9, turn: 6, speaker: 'A', kind: 'free', text: '몰라, 없어졌어', sworn: false, auto: false },
  { seq: 10, turn: 7, speaker: 'B', kind: 'question', text: '정산 영수증 봤어?', sworn: true, auto: false, questionId: 'fx-b2' },
  { seq: 11, turn: 8, speaker: 'A', kind: 'answer', text: '아니', sworn: true, auto: false, answersSeq: 10 },
  { seq: 12, turn: 8, speaker: 'A', kind: 'free', text: '진짜 못 봤어', sworn: false, auto: false },
  { seq: 13, turn: 9, speaker: 'B', kind: 'free', text: '설거지는 내가 했다', sworn: false, auto: false },
  { seq: 14, turn: 10, speaker: 'A', kind: 'silence', text: '\u{2026}', sworn: false, auto: true },
  { seq: 15, turn: 11, speaker: 'B', kind: 'free', text: '이상한 사람 만드네', sworn: false, auto: false },
];

/** 배역용 줄 (답변 연결키 없음) */
export function roleLines(upToSeq = FULL_LINES.length): RoleLineView[] {
  return FULL_LINES.filter((l) => l.seq <= upToSeq).map(({ seq, turn, speaker, kind, text, sworn, auto }) => ({
    seq,
    turn,
    speaker,
    kind,
    text,
    sworn,
    auto,
  }));
}

export function cutLines(start: number) {
  return FULL_LINES.filter((l) => l.seq >= start && l.seq < start + 3).map(({ seq, speaker, kind, text, sworn }) => ({
    seq,
    speaker,
    kind,
    text,
    sworn,
  }));
}

export function baseRound(over: Partial<RoundView> & { myRole: RoundView['myRole'] }): RoundView {
  const base: RoundView = {
    index: 0,
    caseId: 'wallet-dishes',
    caseTitle: '지갑과 설거지',
    situation: SITUATION,
    characters: CHARACTERS,
    issues: ISSUES,
    roles: { A: SEATS.jisu, B: SEATS.hyunwoo },
    jurors: [SEATS.seoyeon, SEATS.minjae],
    myRole: over.myRole,
    firstSpeaker: 'A',
    stage: 'briefing',
    status: 'live',
    unrankedReason: null,
    turnCount: 12,
    briefing: null,
    secret: null,
    debate: null,
    cut: null,
    jury: null,
    reveal: null,
  };
  return { ...base, ...over };
}

export function secretFor(role: Role) {
  return {
    facts: FACTS,
    myQuestions: role === 'A' ? A_QUESTIONS : B_QUESTIONS,
    opponentQuestions: role === 'A' ? B_QUESTIONS : A_QUESTIONS,
  };
}

export function youFor(seatId: string) {
  const p = players().find((x) => x.seatId === seatId)!;
  return { seatId, nickname: p.nickname, isHost: p.isHost };
}
