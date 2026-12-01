/**
 * 《악마의 편집》 타입 계약 (고정됨 — 변경은 통합 책임자만 한다)
 *
 * 구역
 *  1. 콘텐츠(사건 카드)        — 서버 전용. 클라이언트 번들에 절대 포함하지 말 것(사실표가 들어 있음).
 *  2. 서버 상태(GameState)     — 서버 전용. SQLite에 JSON으로 저장.
 *  3. 명령(payload)            — 클라이언트 → 서버
 *  4. 뷰(GameView)             — 서버 → 클라이언트, 좌석별 투영. 클라이언트는 이것만 안다.
 *
 * 용어: 턴 번호(turn)는 0부터, 줄 번호(seq)는 1부터. 화면에는 턴을 1부터 표시한다.
 */

export type Role = 'A' | 'B';
export type SeatId = string;
export type Verdict = 'true' | 'false' | 'hold';
export type Apology = 'A' | 'B' | 'both' | 'hold';

/* ═════════════════════════ 1. 콘텐츠 (서버 전용) ═════════════════════════ */

/** 사실 하나 (참/거짓 문장 쌍). 변형마다 참/거짓 값이 정해진다. */
export interface FactDef {
  id: string;
  /** 값이 참일 때 배역에게 보이는 문장 */
  trueText: string;
  /** 값이 거짓일 때 배역에게 보이는 문장 */
  falseText: string;
}

/** 공개 쟁점. A 쟁점은 A 배역의 행동, B 쟁점은 B 배역의 행동에 대한 진술이다. */
export interface IssueDef {
  role: Role;
  /** 예: '민지가 영수증을 버렸다' */
  text: string;
  /** 이 쟁점의 진위를 정하는 사실 id */
  factId: string;
}

/**
 * 고정 선서 질문. askedBy 배역이 상대 배역에게 묻는다.
 * 서버가 쓰는 답: truth[factId] === yesWhen ? '응' : '아니'
 */
export interface QuestionDef {
  id: string;
  askedBy: Role;
  /** 15자 이내 (콘텐츠 검사) */
  text: string;
  factId: string;
  yesWhen: boolean;
}

/** 사실 사이 제약 — 변형이 어기면 데이터 검증에서 거부 */
export type FactConstraint =
  /** if가 성립하면 then도 성립해야 한다 */
  | { kind: 'implies'; if: FactLit; then: FactLit; reason: string }
  /** 나열한 리터럴 중 많아야 하나만 성립 */
  | { kind: 'atMostOne'; lits: FactLit[]; reason: string }
  /** 나열한 리터럴 중 적어도 하나는 성립 */
  | { kind: 'atLeastOne'; lits: FactLit[]; reason: string };

export interface FactLit {
  fact: string;
  value: boolean;
}

/** 검토된 사실표 변형 */
export interface TruthVariant {
  id: string;
  /** 모든 FactDef.id에 대한 값 */
  values: Record<string, boolean>;
  /** 검토 메모(플레이에는 안 보임) */
  note?: string;
}

export interface CaseCard {
  id: string;
  title: string;
  /** 공개 상황 (모두에게 보임) */
  situation: string;
  /** 배역 이름 */
  characters: { A: string; B: string };
  /** 공개 쟁점 두 개 (A/B에 각각 귀속) */
  issues: { A: IssueDef; B: IssueDef };
  facts: FactDef[];
  /** 정확히 8개. 배역별 4개씩 권장 */
  questions: QuestionDef[];
  /** 강제 질문 시간 초과 시 기본값(배역별 중립 질문 id). 쟁점 사실을 직접 묻지 않아야 한다. */
  neutralQuestion: { A: string; B: string };
  constraints: FactConstraint[];
  /** 적어도 4개, 쟁점 참/거짓 조합 4종(TT,TF,FT,FF)을 각각 1개 이상 포함 */
  variants: TruthVariant[];
}

/* ═════════════════════════ 2. 서버 상태 (서버 전용) ═════════════════════════ */

export interface Player {
  seatId: SeatId;
  nickname: string;
  joinedAt: number;
  connected: boolean;
  /** 마지막으로 끊긴 시각 (접속 중이면 null) */
  disconnectedAt: number | null;
}

export type LineKind = 'question' | 'answer' | 'free' | 'silence';

/** 확정된 한 줄. 서버가 seq를 부여하고 이후 변경 불가. */
export interface Line {
  /** 1부터 시작하는 줄 번호 */
  seq: number;
  /** 0부터 시작하는 턴 번호 */
  turn: number;
  speaker: Role;
  kind: LineKind;
  /** 화면 원문 ('응'/'아니'/'…'/질문 문장/자유 문장) */
  text: string;
  /** 선서 표시: question·answer = true, free·silence = false */
  sworn: boolean;
  /** question 줄: 카드 질문 id */
  questionId?: string;
  /** answer 줄: 답한 질문 줄의 seq — 답변 연결키(비밀, 공개 단계 전에는 어떤 클라이언트에도 안 보냄) */
  answersSeq?: number;
  /** 서버가 마감 시 자동 확정한 줄이면 true */
  auto: boolean;
  at: number;
}

/** 대기열 항목: 그 배역이 받은 미응답 질문 */
export interface QueueItem {
  /** 질문 줄의 seq */
  seq: number;
  questionId: string;
}

export interface TurnRecord {
  turn: number;
  speaker: Role;
  seqs: number[];
  auto: boolean;
  burst: boolean;
  at: number;
}

export interface DebateState {
  firstSpeaker: Role;
  accessible: boolean;
  turnMs: number;
  /** 턴 0이 열리는 시각. 턴 t 창: [startedAt + t*turnMs, startedAt + (t+1)*turnMs) */
  startedAt: number;
  /** 현재 열려 있는(또는 곧 열릴) 턴 번호 0..11. 공방 종료 시 TURN_COUNT */
  turnIndex: number;
  /** 현재 턴에 이미 묶음이 제출되었는지(제출 후 그 턴 입력 잠김) */
  submitted: boolean;
  lines: Line[];
  /** 배역별로 "받은" 미응답 질문 FIFO */
  queues: { A: QueueItem[]; B: QueueItem[] };
  tokens: { A: number; B: number };
  questionsAsked: { A: number; B: number };
  /** 배역이 직접(수동) 확정한 줄 수 */
  manualLines: { A: number; B: number };
  turns: TurnRecord[];
}

export interface CutState {
  startedAt: number;
  deadline: number;
  graceUsed: boolean;
  /** 봉인된 창의 시작 줄 번호(seq). 창 = [start, start+1, start+2] */
  sealed: { A: number | null; B: number | null };
}

export interface Ballot {
  issueA: Verdict;
  issueB: Verdict;
  apology: Apology;
  at: number;
}

export interface JuryState {
  startedAt: number;
  deadline: number;
  graceUsed: boolean;
  /** 배심원에게 왼쪽(㉠)에 보이는 창의 선택자. 시드로 섞는다. */
  leftCut: Role;
  ballots: Record<SeatId, Ballot>;
}

export interface RoundScore {
  /** 배역 판 점수: 유효표 평균 (0~2) */
  roles: { A: number; B: number };
  /** 배심원 점수 (0~2), 유효표를 낸 배심원만 */
  jurors: Record<SeatId, number>;
  validBallots: number;
}

export interface RevealState {
  at: number;
  /** 1차 사과표 (투표 잠금 시점) */
  apologyFirst: Record<SeatId, Apology>;
  /** 공개 후 변경된 사과표 (점수 영향 없음) */
  apologyRevised: Record<SeatId, Apology>;
  /** 점수 (유효표 0이거나 창이 없으면 null) */
  score: RoundScore | null;
}

export type RoundStage = 'briefing' | 'debate' | 'cut' | 'jury' | 'reveal';
/**
 * live      : 진행 중
 * ranked    : 정상 종료, 순위 점수 반영
 * practice  : 연습 — 어느 배역이든 수동 확정 줄 0 (순위 제외, 흐름은 계속)
 * incomplete: 미완료 — 기권·장기 이탈·창 미봉인·유효표 0 (순위 제외)
 */
export type RoundStatus = 'live' | 'ranked' | 'practice' | 'incomplete';
export type IncompleteReason = 'forfeit' | 'absence' | 'cut-missing' | 'no-ballots';

export interface BriefingState {
  startedAt: number;
  deadline: number;
  ready: { A: boolean; B: boolean };
  /** 접근성 모드 요청. 둘 다 true여야 25초/턴 */
  accessibility: { A: boolean; B: boolean };
  /** 첫 판이면 튜토리얼 표시 */
  tutorial: boolean;
}

export interface RoundState {
  index: number;
  caseId: string;
  /** 비밀 */
  variantId: string;
  roles: { A: SeatId; B: SeatId };
  jurors: SeatId[];
  firstSpeaker: Role;
  stage: RoundStage;
  status: RoundStatus;
  incompleteReason: IncompleteReason | null;
  /** 판 도중 "순위 제외"가 확정되면 기록 (예: 장기 이탈). 흐름은 계속될 수 있다. */
  unrankedReason: IncompleteReason | 'no-manual-line' | null;
  forfeitedBy: Role | null;
  briefing: BriefingState;
  debate: DebateState | null;
  cut: CutState | null;
  jury: JuryState | null;
  reveal: RevealState | null;
}

export interface RoundSummary {
  index: number;
  caseId: string;
  caseTitle: string;
  roles: { A: SeatId; B: SeatId };
  status: Exclude<RoundStatus, 'live'>;
  incompleteReason: IncompleteReason | 'no-manual-line' | null;
  score: RoundScore | null;
  /** 순위 점수에 반영되었는지 */
  ranked: boolean;
  /** 그 판의 첫 발언 배역 (첫 발언자 공정 배정에 사용) */
  firstSpeaker?: Role;
}

export type GamePhase = 'lobby' | 'round' | 'ended';

export interface GameOptions {
  /** 테스트·재현용: 사건 순서 강제 (기본: 3사건 순환) */
  caseOrder?: string[];
  /** 테스트·재현용: 판별 변형 id 강제 */
  variantOverride?: Record<number, string>;
}

/**
 * 서버 전용 보관: 끝난 판(공개 단계에 들어간 판) 전체의 깊은 복사본. 관찰자 기록 도구(tools/playtest-report.ts)용.
 * 원문·답변 연결키·변형 id·개별 배심표·사과표가 모두 들어 있으므로 어떤 뷰·내보내기에도 넣지 않는다
 * (views/는 화이트리스트 투영이라 이 필드를 읽지 않는다). 게임 흐름·판정은 이 필드를 읽지 않는다.
 */
export interface ArchivedRound {
  /** 그 판이 속한 경기 번호(GameState.match, 재경기마다 +1) */
  match: number;
  /** 공개 단계 진입 시점의 판 상태 깊은 복사본. 공개 후 사과표 변경(reviseApology)도 반영된 최종본 */
  round: RoundState;
  /** 공개 단계에 들어간 시각(reveal.at) */
  closedAt: number;
}

export interface GameState {
  schema: 1;
  roomId: string;
  roomCode: string;
  seed: string;
  hostSeatId: SeatId;
  players: Player[];
  settings: { rounds: number };
  phase: GamePhase;
  /** 시작 전 -1 */
  roundIndex: number;
  round: RoundState | null;
  history: RoundSummary[];
  /** 순위 점수 합계 (ranked 판만) */
  totals: Record<SeatId, number>;
  /** 재경기 횟수 (시드 분리용) */
  match: number;
  options: GameOptions;
  /**
   * 서버 전용: 끝난 판 보관(오래된 것부터, 최대 ARCHIVE_MAX판). 재경기 때도 지우지 않는다(match로 구분).
   * 보관 기능 이전에 저장된 방에는 없다(선택 필드).
   */
  archive?: ArchivedRound[];
}

/* ═════════════════════════ 3. 명령 payload (클라이언트 → 서버) ═════════════════════════ */

/** 한 줄 입력. 선서 답은 내용 없이 'answer'만 보낸다(서버가 가장 오래된 미응답 질문에 사실표대로 답함). */
export type LineInput =
  | { kind: 'answer' }
  | { kind: 'question'; questionId: string }
  | { kind: 'free'; text: string };

export type CommandMap = {
  /** 로비: 라운드 수 설정 (방장) */
  setRounds: { rounds: number };
  /** 로비: 게임 시작 (방장, 3~8명) */
  start: Record<string, never>;
  /** 브리핑: 접근성 모드 요청/철회 (배역) — 바꾸면 양쪽 준비가 풀린다 */
  setAccessibility: { want: boolean };
  /** 브리핑: 준비 (배역) — 둘 다 준비하면 공방 시작 */
  ready: { ready: boolean };
  /** 공방: 턴 묶음 제출 (현재 발언자). lines 길이 1 또는 2(연타) */
  submitTurn: { turnIndex: number; lines: LineInput[] };
  /** 발췌: 창 봉인 (배역). start = 창의 첫 줄 seq */
  sealCut: { start: number };
  /** 배심: 비밀 투표 (배심원). 세 항목 모두 필수, 제출 후 변경 불가 */
  submitBallot: { issueA: Verdict; issueB: Verdict; apology: Apology };
  /** 공개 후: 사과표 변경 (배심원, 점수 영향 없음) */
  reviseApology: { apology: Apology };
  /** 공개 후: 다음 사건 (방장, 방장이 끊겼으면 누구나) */
  nextRound: Record<string, never>;
  /** 배역 기권 (브리핑·공방·발췌 중) → 그 판 미완료 */
  forfeit: Record<string, never>;
  /** 종료 후: 같은 인원으로 다시 (방장) */
  rematch: Record<string, never>;
};
export type CommandType = keyof CommandMap;

/** 거절 코드 (메시지는 한국어로 ERROR_MESSAGES에) */
export type ErrorCode =
  | 'bad-payload'
  | 'unknown-command'
  | 'wrong-phase'
  | 'not-host'
  | 'not-enough-players'
  | 'not-a-role'
  | 'not-a-juror'
  | 'not-your-turn'
  | 'wrong-turn'
  | 'turn-not-open'
  | 'turn-closed'
  | 'already-submitted'
  | 'bad-line-count'
  | 'no-token'
  | 'must-answer-first'
  | 'must-ask-question'
  | 'no-pending-question'
  | 'question-budget'
  | 'queue-capacity'
  | 'unknown-question'
  | 'not-your-question'
  | 'text-empty'
  | 'text-too-long'
  | 'text-newline'
  | 'text-control-char'
  | 'text-malformed'
  | 'bad-window'
  | 'already-sealed'
  | 'already-voted'
  | 'not-voted'
  | 'bad-rounds';

/* ═════════════════════════ 4. 뷰 (서버 → 클라이언트, 좌석별) ═════════════════════════ */

export type MyRole = Role | 'juror';

export interface PlayerView {
  seatId: SeatId;
  nickname: string;
  connected: boolean;
  isHost: boolean;
  total: number;
}

/** 배역이 공방·발췌 중 보는 줄 (답변 연결키 없음) */
export interface RoleLineView {
  seq: number;
  turn: number;
  speaker: Role;
  kind: LineKind;
  text: string;
  sworn: boolean;
  auto: boolean;
}

/** 배심원이 두 장에서 보는 줄: 허용 필드만 (줄 번호·화자·선서 여부·원문·종류) */
export interface CutLineView {
  seq: number;
  speaker: Role;
  kind: LineKind;
  text: string;
  sworn: boolean;
}

/** 공개 후 전체 원문 줄 (연결키 포함) */
export interface RevealLineView extends RoleLineView {
  answersSeq?: number;
  questionId?: string;
}

export interface QuestionCardView {
  id: string;
  text: string;
  neutral: boolean;
}

export interface FactView {
  id: string;
  /** 이 변형에서 성립하는 문장: value가 참이면 trueText, 거짓이면 falseText */
  text: string;
  /** 그 사실의 참/거짓 (쟁점 진위는 issue가 있는 사실의 value) */
  value: boolean;
  /** 이 사실이 어느 쟁점의 진위인지 */
  issue: Role | null;
}

/**
 * 공방 입력 제약 (서버가 계산해 배역에게만 보냄; 클라이언트 사전 검증용, 최종 판정은 서버)
 * 기준 턴: 내 턴이면 현재 턴, 아니면 "나의 다음 턴"(초안 사전 검증용, isMyTurn=false·submitted=false).
 * 상대 턴 동안 내 대기열이 늘어날 수 있으므로 매 뷰마다 다시 계산된다.
 */
export interface ComposerConstraints {
  isMyTurn: boolean;
  /** 이번 턴에 이미 제출함 */
  submitted: boolean;
  /** 내 대기열이 비어 있지 않음 → 첫 줄은 반드시 'answer' */
  mustAnswerFirst: boolean;
  /** 강제 질문: 첫 줄은 반드시 'question' */
  mustAskQuestion: boolean;
  /** 연타 가능(토큰 ≥ 1) */
  canBurst: boolean;
  tokensLeft: number;
  questionsLeft: number;
  myQueueLength: number;
  opponentQueueLength: number;
  /** 상대의 남은 미래 턴 수(현재 턴 이후) */
  opponentFutureTurns: number;
  /** 이번 턴에 낼 수 있는 새 질문 최대 개수 (예산·대기열 용량 기준, 연타 가정 없음) */
  maxNewQuestions: number;
  neutralQuestionId: string;
}

export interface BriefingView {
  deadline: number;
  ready: { A: boolean; B: boolean };
  accessibility: { A: boolean; B: boolean };
  tutorial: boolean;
}

export interface RoleDebateView {
  kind: 'role';
  startedAt: number;
  turnMs: number;
  accessible: boolean;
  turnIndex: number;
  turnDeadline: number;
  /** 턴별 발언자 (길이 12) */
  schedule: Role[];
  lines: RoleLineView[];
  /** 내가 답해야 할 질문들 (FIFO, 맨 앞이 다음 답). 답 미리보기는 서버가 사실표로 계산 */
  myQueue: { seq: number; questionId: string; text: string; answer: string }[];
  tokens: { A: number; B: number };
  questionsAsked: { A: number; B: number };
  composer: ComposerConstraints;
}

/** 배심원은 공방 내용을 보지 않는다. 시계만 본다. */
export interface JurorWaitDebateView {
  kind: 'juror';
  startedAt: number;
  turnMs: number;
  endsAt: number;
}

export interface RoleCutView {
  kind: 'role';
  deadline: number;
  graceUsed: boolean;
  lines: RoleLineView[];
  /** 합법 창 시작 seq 목록 (두 화자가 모두 포함된 연속 3줄) */
  validStarts: number[];
  mySeal: number | null;
  opponentSealed: boolean;
}

export interface JurorWaitCutView {
  kind: 'juror';
  deadline: number;
  graceUsed: boolean;
  sealedCount: number;
}

export interface CutCardView {
  /** 화면 표시용 라벨. 선택자 정보 없음 */
  label: '㉠' | '㉡';
  lines: CutLineView[];
}

export interface JurorJuryView {
  kind: 'juror';
  deadline: number;
  graceUsed: boolean;
  /** 좌우 섞인 두 장 */
  cards: [CutCardView, CutCardView];
  /** 두 장에 모두 있는 줄 번호 */
  overlapSeqs: number[];
  myBallot: Ballot | null;
  submittedCount: number;
  jurorCount: number;
}

export interface RoleJuryView {
  kind: 'role';
  deadline: number;
  graceUsed: boolean;
  /** 배역은 원문을 이미 알므로 자기·상대 창 시작을 본다 */
  cuts: { A: number; B: number };
  lines: RoleLineView[];
  submittedCount: number;
  jurorCount: number;
}

export interface RevealView {
  status: Exclude<RoundStatus, 'live'>;
  reason: IncompleteReason | 'no-manual-line' | null;
  lines: RevealLineView[];
  cuts: { A: number | null; B: number | null };
  /** 배심원에게 ㉠으로 보였던 창의 선택자 (배심 단계가 있었을 때) */
  leftCut: Role | null;
  /** 두 쟁점의 진위 */
  truth: { A: boolean; B: boolean };
  /** 전체 사실표 */
  facts: FactView[];
  /** 개별 배심표: 쟁점 판정(점수 근거)만. 사과표는 자율 변경 보호를 위해 개인별로 공개하지 않는다(집계만). */
  ballots: { seatId: SeatId; issueA: Verdict; issueB: Verdict }[];
  apologyFirst: Record<Apology, number>;
  apologyRevised: Record<Apology, number>;
  /** 본인(배심원)의 1차 사과표 */
  myFirstApology: Apology | null;
  myRevisedApology: Apology | null;
  score: RoundScore | null;
  ranked: boolean;
  /** 공개 후 두 배역의 질문 카드 */
  questions: { A: QuestionCardView[]; B: QuestionCardView[] };
  /** 공개 후 자원 사용 (공방이 시작되지 않았으면 null) */
  resources: { tokensLeft: { A: number; B: number }; questionsAsked: { A: number; B: number } } | null;
}

export interface RoundView {
  index: number;
  caseId: string;
  caseTitle: string;
  situation: string;
  characters: { A: string; B: string };
  issues: { A: string; B: string };
  roles: { A: SeatId; B: SeatId };
  jurors: SeatId[];
  myRole: MyRole;
  firstSpeaker: Role;
  stage: RoundStage;
  status: RoundStatus;
  unrankedReason: IncompleteReason | 'no-manual-line' | null;
  turnCount: number;
  briefing: BriefingView | null;
  /** 배역에게만: 비밀 사실표와 내 질문 카드 */
  secret: { facts: FactView[]; myQuestions: QuestionCardView[]; opponentQuestions: QuestionCardView[] } | null;
  debate: RoleDebateView | JurorWaitDebateView | null;
  cut: RoleCutView | JurorWaitCutView | null;
  jury: JurorJuryView | RoleJuryView | null;
  reveal: RevealView | null;
}

export interface GameView {
  gameId: 'devils-edit';
  roomId: string;
  roomCode: string;
  serverNow: number;
  you: { seatId: SeatId; nickname: string; isHost: boolean };
  phase: GamePhase;
  players: PlayerView[];
  settings: { rounds: number };
  roundIndex: number;
  round: RoundView | null;
  history: RoundSummary[];
  /** 방장이 끊겼으면 누구나 방장 동작 가능 */
  hostActionsOpen: boolean;
}

/** 외부 내보내기 */
export interface ExportData {
  game: '악마의 편집';
  caseTitle: string;
  situation: string;
  issues: { A: string; B: string };
  characters: { A: string; B: string };
  rules: string[];
  /** 두 장 (봉인 완료 후에만) */
  cuts: { label: string; lines: CutLineView[] }[];
  /** 원문 공개 이후에만 포함 */
  full?: {
    lines: RevealLineView[];
    truth: { A: boolean; B: boolean };
    cuts: { A: number | null; B: number | null };
    score: RoundScore | null;
  };
}
