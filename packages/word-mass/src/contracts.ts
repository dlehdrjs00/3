/**
 * 《말의 질량 보존 메신저》 규칙·상태 계약 v1
 *
 * 소유: 팀장(통합 책임자). 구현자는 이 파일의 타입을 바꾸지 않는다.
 * 바꿔야 한다면 보고서에 "계약 변경 요청"으로 남긴다.
 *
 * 규칙 한 줄: 닫힌 입장 사전의 모든 이동 표제어(뜻 단위)는 A=1, B=1로 시작하고 총량은 2다.
 * 보낸 메시지에 들어 있는 이동어는 쓴 횟수만큼 보낸 사람 주머니에서 받는 사람 주머니로 옮겨 간다.
 * 무료어에는 잔액이 없다. 단어 장부는 이동만 기록하며 감정이나 관계의 질을 판정하지 않는다.
 */

export const GAME_ID = 'word-mass' as const;

export type Seat = 'A' | 'B';
export const SEATS: readonly Seat[] = ['A', 'B'];
export const otherSeat = (s: Seat): Seat => (s === 'A' ? 'B' : 'A');

/** 시간 상수(ms). 모든 시각 판정은 서버 시계 기준이다. */
export const SESSION_MS = 20 * 60 * 1000;
export const LAST_CALL_MS = 60 * 1000;
export const RETENTION_MS = 24 * 60 * 60 * 1000;
export const PRACTICE_MS = 60 * 1000;
/** 한 메시지 최대 글자 수(정규화 후, UTF-16 길이) */
export const MAX_TEXT_LEN = 200;
/** 방당 메시지 상한. 넘으면 send는 MESSAGE_LIMIT로 거절(20분에 300개면 대화에는 충분하고, 뷰 크기를 묶는다) */
export const MAX_MESSAGES_PER_ROOM = 300;
/** 모든 이동 표제어의 초기 지급량(좌석별)과 총량 */
export const INITIAL_PER_SEAT = 1;
export const TOTAL_PER_LEXEME = 2;

// ===========================================================================
// 1. 사전 정의 (버전별 불변 데이터, packages/word-mass/src/dict/<버전>/)
// ===========================================================================

export type MovingPos = 'noun' | 'verb' | 'adj' | 'adv' | 'interj';

/**
 * 불규칙 활용 표시. ㄹ 탈락, 으 탈락, 모음 축약, 하다 활용은 규칙으로 자동 처리하므로 적지 않는다.
 * ㅂ: 고맙다→고마워, ㄷ: 듣다→들어, 르: 모르다→몰라, ㅅ: 낫다→나아, ㅎ: 그렇다→그래, 러: 이르다→이르러
 */
export type Irregular = 'ㅂ' | 'ㄷ' | '르' | 'ㅅ' | 'ㅎ' | '러';

/**
 * 이동 표제어(= 자원 단위). id 하나가 장부의 한 줄이다.
 * 동형어는 뜻마다 별도 id를 갖는다(예: '사과#과일'과 '사과하다'). 같은 표면형이 여러 id로 분석되면 사용자가 뜻을 고른다.
 */
export interface MovingLexemeDef {
  /** 안정 ID. 사전 버전이 바뀌어도 같은 뜻이면 유지. 예: '저녁', '기다리다', '사과#과일', '사과하다', '꺼지다#사람' */
  id: string;
  /** 화면에 보이는 표제어. 예: '사랑', '기다리다', '사과' */
  headword: string;
  /** 뜻 선택 화면에서 쓰는 짧은 뜻 이름. 동형어가 있으면 필수. 예: '과일', '사과 행위', '사람에게', '불·전등이' */
  senseLabel?: string;
  /** 짧은 한국어 풀이 */
  gloss: string;
  pos: MovingPos;

  // --- 체언·부사·감탄사 (활용하지 않는 말) ---
  /** 기본 표면형(변이형 포함). 예: ['조금', '좀'], ['이야기', '얘기'] */
  forms?: string[];
  /** 조사 결합 허용 범위. noun 기본 'all', adv/interj 기본 'none'. 'limited' = 만·도·은/는·요·이나/나·까지·부터 */
  particles?: 'all' | 'limited' | 'none';
  /** 서술격 조사(이다) 결합 허용. noun 기본 true */
  copula?: boolean;
  /** 어근+하다 결합: '사랑'+하다(동사), '미안'+하다(형용사). 결합형은 이 표제어 1개로 센다(하다 자체는 무료). */
  hada?: 'verb' | 'adj';
  /**
   * -어하다 결합 허용. 형용사 어근(hada:'adj': 미안→미안해하다)과 형용사 어간(pos:'adj' + stem: 싫→싫어하다, 좋→좋아하다)에 쓴다.
   * 결합형은 이 표제어 1개로 센다.
   */
  eoHada?: boolean;

  // --- 용언 (동사·형용사) ---
  /** '다'를 뺀 어간. 예: '기다리', '먹', '모르', '알', '고맙', '꺼지' */
  stem?: string;
  irregular?: Irregular;

  // --- 명시한 예외 ---
  /** 생성된 표면형 중 이 표제어로 인정하지 않을 것(다른 말과 겹침 등). 이유는 exceptions 문서에 기록 */
  exclude?: string[];
  /** 규칙으로 생성되지 않지만 이 표제어로 인정할 추가 표면형(완성형 어절) */
  extra?: string[];

  /** 예문(반드시 분석이 통과해야 함). 최소 1개 */
  examples: string[];
}

/** 무료 정책 범주. 공개 표의 한 줄. */
export type FreeCategoryId =
  | 'particle' // 조사
  | 'ending' // 어미
  | 'aux' // 보조용언
  | 'pronoun' // 대명사
  | 'demonstrative' // 지시어
  | 'interrogative' // 의문어
  | 'functional' // 기능적 하다/되다/있다/없다
  | 'response' // 응/아니 등 응답
  | 'negation' // 부정(안, 못, 않다, 말다, 아니다)
  | 'conjunction' // 접속(그리고, 근데, 그래서…)
  | 'progress' // 자주 쓰는 진행 표현(오늘·지금·방금·더·정말·진짜)
  | 'chip' // 정해진 짧은 응답칩(ㅋㅋ/ㅎㅎ/ㅠㅠ)
  | 'number' // 숫자·시각·날짜(정해진 형식)
  | 'name' // 방의 정해진 배역명
  | 'punct'; // 문장부호

/**
 * 무료 어휘 항목(조사·어미·보조용언 문법 표는 분석 규칙 쪽이 소유한다. 여기는 낱말류).
 * 무료 목록에 들었다고 어떤 구조에서나 무료가 되지 않는다:
 *  - auxOnly 항목은 auxAfter 조건을 만족하는 자리에서만 무료로 분석된다.
 *  - 이동어의 일부 문자열과 겹친다고 그 부분을 잘라 무료로 처리하지 않는다(어절 전체가 정확히 분석되어야 함).
 */
export interface FreeLexemeDef {
  id: string;
  cat: FreeCategoryId;
  /** 예: 'pron' | 'det' | 'adv' | 'interj' | 'noun' | 'verb' | 'adj' | 'conj' */
  pos: string;
  /** 완성 표면형 또는 체언 기본형 */
  forms?: string[];
  particles?: 'all' | 'limited' | 'none';
  copula?: boolean;
  /** 활용하는 무료어(하다/되다/있다/없다/않다/말다/아니다/그렇다 등) */
  stem?: string;
  irregular?: Irregular;
  /** 보조용언으로만 무료: 바로 앞 형태의 꼬리(TailTag)가 이 중 하나일 때 */
  auxAfter?: TailTag[];
  auxOnly?: boolean;
  exclude?: string[];
  extra?: string[];
  examples?: string[];
}

/**
 * 앞 형태의 꼬리 표지(보조용언 허가용).
 * EO: -어/-아 연결형(기다려 줘), GO: -고(보고 싶어), JI: -지(하지 마), GE: -게, EOYA: -어야, EODO: -어도, MYEON: -(으)면
 */
export type TailTag = 'EO' | 'GO' | 'JI' | 'GE' | 'EOYA' | 'EODO' | 'MYEON';

export interface FreePolicyCategory {
  id: FreeCategoryId;
  label: string;
  description: string;
  /** 공개 표에 보이는 예시 */
  examples: string[];
}

/** 버전이 있는 공개 무료 정책 표(화면·문서에 그대로 노출) */
export interface FreePolicy {
  version: string;
  categories: FreePolicyCategory[];
  /** 예: "'하다'가 무료여도 '사랑하다'의 [사랑]은 이동한다." */
  notes: string[];
}

export type CardId = 'last-train' | 'apology-night' | 'free-talk';

/** 골든 대화 한 턴(M6). choices: 뜻 선택이 필요한 표면형과 고를 뜻 */
export interface GoldenTurn {
  seat: Seat;
  text: string;
  choices?: Array<{ surface: string; lexemeId: string }>;
  /** 이 턴이 일부러 거절되어야 하는 경우(단어 부족 등) 기대 코드 */
  expectReject?: string;
  /**
   * M6 기록용 순간 표시.
   * rephrase: 플레이어가 실제 의미를 다른 낱말로 바꿔 쓴 순간(합법, 수락됨)
   * giveup: 단어가 부족해서 그 문장을 포기한 순간(expectReject 'INSUFFICIENT'와 함께 쓰거나, 보내지 않은 초안)
   */
  moment?: 'rephrase' | 'giveup';
  note?: string;
}

export interface StartCard {
  id: CardId;
  title: string;
  /** 한두 문장 상황 */
  premise: string;
  roleNotes: { A: string; B: string };
  /** 제안 첫 문장(누르면 초안에 들어감) */
  openers: string[];
  /** 8왕복(16턴) 골든 대화 — 입력에서 끝까지 전송되어야 한다(M6) */
  golden: GoldenTurn[];
}

/** 60초 1인 연습: 미리 쓴 상대 답장으로 왕복을 보여 준다. 상대는 '연습용 미리 쓴 답장'으로 표시한다. */
export interface PracticeScript {
  durationMs: number;
  turns: Array<{ you: string; partner: string; hint?: string }>;
}

export interface DictDef {
  /** 사전 버전. 방은 참가 시점 버전으로 고정된다. 예: 'wm-dict-1' */
  version: string;
  /** 분석 규칙(조사·어미·보조용언 표 + 알고리즘) 버전. 방과 함께 고정된다. 예: 'wm-rules-1' */
  rulesVersion: string;
  /** 방의 정해진 배역명. 이름은 이 두 개(와 호격·조사 결합형)만 무료로 쓸 수 있다. */
  roleNames: { A: string; B: string };
  moving: MovingLexemeDef[];
  free: FreeLexemeDef[];
  freePolicy: FreePolicy;
  cards: StartCard[];
  practice: PracticeScript;
}

// ===========================================================================
// 2. 분석기 계약 (구현: packages/word-mass/src/analyzer/)
//    서버의 결정론적 분석기 하나가 최종 권한을 가진다. 클라이언트는 같은 코드를 미리보기에 쓴다.
// ===========================================================================

/** 분석기가 사용하는 컴파일된 사전(불변). compileDict(def)로 만든다. */
export interface CompiledDict {
  version: string;
  rulesVersion: string;
  def: DictDef;
  /** 이동 표제어 id 목록(정렬·고정 순서). 장부 초기화에 사용 */
  movingIds: readonly string[];
  moving: ReadonlyMap<string, MovingLexemeDef>;
  /** 분석기 내부 색인(불투명) */
  readonly engine: unknown;
}

export interface MoveLine {
  lexemeId: string;
  count: number;
}

/** 뜻 선택: 정규화된 본문(canonical)의 [start,end) 구간 + 그 구간 표면형 + 고른 뜻 */
export interface SenseChoice {
  start: number;
  end: number;
  surface: string;
  lexemeId: string;
}

export type MorphKind = 'move' | 'free' | 'ambiguous' | 'error' | 'punct' | 'space';

export interface Morph {
  /** canonical 기준 [start, end) UTF-16 오프셋 */
  start: number;
  end: number;
  surface: string;
  kind: MorphKind;
  /** move: 확정된 이동 표제어 */
  lexemeId?: string;
  /** ambiguous(또는 선택으로 확정된 move): 가능한 뜻들 */
  candidates?: string[];
  /** free/punct: 무료 범주 */
  freeCat?: FreeCategoryId;
  /** 화면용 문법 설명. 예: '어미 -었어', '조사 -만', '보조용언 주다' */
  note?: string;
}

export type AnalysisErrorCode =
  | 'EMPTY' // 빈 메시지
  | 'TOO_LONG' // MAX_TEXT_LEN 초과
  | 'UNREGISTERED' // 미등록 한글(오타·신조어·등록되지 않은 활용)
  | 'JAMO' // 초성·낱자모 문자열(ㅋㅋ/ㅎㅎ/ㅠㅠ 칩 제외)
  | 'FOREIGN' // 로마자·외국 문자
  | 'EMOJI' // 자유 이모지·기호
  | 'NUMBER_FORMAT' // 정해진 숫자·시각·날짜 형식 위반
  | 'NAME' // 배역명 아닌 이름 시도 또는 배역명 잘못 결합
  | 'PARTICLE_ALONE' // 기댈 말 없이 조사·어미만 단독
  | 'CONTROL'; // 제어문자 등 허용되지 않는 문자

export interface Suggestion {
  /** 버튼 글자 */
  label: string;
  /** 해당 구간을 바꿀 문자열 */
  replacement: string;
  lexemeId?: string;
}

export interface AnalysisError {
  code: AnalysisErrorCode;
  start: number;
  end: number;
  surface: string;
  /** 한국어 안내(수정 방법 포함) */
  message: string;
  suggestions: Suggestion[];
}

export interface PendingSense {
  start: number;
  end: number;
  surface: string;
  candidates: Array<{ lexemeId: string; label: string }>;
}

export interface Analysis {
  dictVersion: string;
  rulesVersion: string;
  /** 입력 그대로 */
  input: string;
  /** 정규화된 본문(NFC, 제로폭·보이지 않는 문자 제거, 공백 정리). 저장·표시·오프셋 기준 */
  canonical: string;
  notices: Array<'NFC_COMPOSED' | 'INVISIBLE_REMOVED' | 'WHITESPACE_COLLAPSED'>;
  /** canonical 전체를 빈틈없이 덮는 형태 목록(공백 포함). 덮이지 않는 문자는 없다. */
  morphs: Morph[];
  errors: AnalysisError[];
  /** 아직 뜻을 고르지 않은 동형어 구간 */
  pendingSenses: PendingSense[];
  /** 잘못된 뜻 선택(구간·표면형 불일치 또는 후보 아님) */
  invalidChoices: SenseChoice[];
  /** 확정된 이동 내역(lexemeId 오름차순, count>0). errors/pendingSenses가 있어도 확정분은 채운다. */
  moves: MoveLine[];
  /** errors·pendingSenses·invalidChoices가 모두 비었을 때만 true */
  ok: boolean;
}

export interface AnalyzeOptions {
  choices?: SenseChoice[];
}

/** 빌더(자유 타이핑이 막혀도 문장 완성) 선택지 */
export interface FormOption {
  surface: string;
  /** 예: '반말', '존댓말', '과거', '물음', '권유', '-지 마', '조사 -를' */
  label: string;
}

// ===========================================================================
// 3. 명령 (봉투 type/payload) — 발신 좌석은 접속 세션에서 결정
// ===========================================================================

export interface SendPayload {
  /** 사용자가 입력한 원문(서버가 다시 정규화·분석) */
  text: string;
  choices: SenseChoice[];
  /** 발송 버튼 앞에 보여 준 정확한 이동 내역. 서버 분석 결과와 다르면 거절(PREVIEW_MISMATCH) */
  preview: { canonical: string; moves: MoveLine[] };
}

export type WMCommand =
  | { type: 'selectCard'; payload: { cardId: CardId } } // 로비에서만. 양쪽 준비 해제
  | { type: 'ready'; payload: { ready: boolean } } // 로비에서만. 둘 다 준비되면 서버 기준 20분 시작
  | { type: 'send'; payload: SendPayload }
  | { type: 'signal'; payload: { lexemeId: string } } // 손 내밀기: 한 번에 낱말 한 개만
  | { type: 'withdrawSignal'; payload: Record<string, never> } // 요청자가 거둠
  | { type: 'hideSignal'; payload: Record<string, never> } // 수신자가 숨김(수신자 뷰에서만 사라짐)
  | { type: 'ack'; payload: { seq: number } } // 받은 메시지 영수증 확인
  | { type: 'end'; payload: Record<string, never> }; // 누구나 즉시 종료

/** expectedVersion 일치가 필요한 명령 */
export const FRESH_VERSION_TYPES: readonly WMCommand['type'][] = ['selectCard', 'ready', 'send'];

export type WMRejectCode =
  | 'STALE_VERSION' // (core) 새 버전을 보지 못함 → 최신 상태에서 다시 검토
  | 'INVALID_PAYLOAD'
  | 'NOT_ACTIVE' // 아직 시작 전
  | 'ROOM_CLOSED' // 종료·만료됨
  | 'NOT_LOBBY' // 시작 후에는 카드·준비 변경 불가
  | 'PARTNER_MISSING' // 상대가 아직 입장하지 않음
  | 'EMPTY_MESSAGE'
  | 'ANALYSIS_ERROR' // 미등록·형식 오류 등
  | 'SENSE_REQUIRED' // 뜻을 고르지 않음
  | 'SENSE_INVALID' // 잘못된 뜻 선택
  | 'PREVIEW_MISMATCH' // 보여 준 이동 내역과 서버 분석이 다름
  | 'INSUFFICIENT' // 잔액 부족(문장 전체 거절)
  | 'UNKNOWN_LEXEME'
  | 'SIGNAL_ACTIVE' // 이미 손 내밀기 중
  | 'NO_SIGNAL'
  | 'UNKNOWN_SEQ'
  | 'MESSAGE_LIMIT'; // 방당 메시지 상한(MAX_MESSAGES_PER_ROOM)에 닿음

export interface Shortage {
  lexemeId: string;
  need: number;
  have: number;
}

// ===========================================================================
// 4. 영수증 (원문 없음)
// ===========================================================================

export interface SendReceipt {
  kind: 'send';
  seq: number;
  from: Seat;
  to: Seat;
  moves: MoveLine[];
  /** 이번에 움직인 표제어의 거래 뒤 잔액 */
  after: Record<string, { A: number; B: number }>;
  dictVersion: string;
  at: number;
}

export type WMReceipt =
  | SendReceipt
  | { kind: 'selectCard'; cardId: CardId }
  | { kind: 'ready'; seat: Seat; ready: boolean; started: boolean; startedAt?: number; endsAt?: number }
  | { kind: 'signal'; lexemeId: string }
  | { kind: 'withdrawSignal' }
  | { kind: 'hideSignal' }
  | { kind: 'ack'; seq: number }
  | { kind: 'end'; at: number; reason: EndReason };

export type EndReason = 'manual' | 'expired';

/** 종료 영수증 한 줄(표제어별). 원문 없음, 평가 문구 없음 */
export interface AggregateLine {
  lexemeId: string;
  headword: string;
  senseLabel?: string;
  /** A→B 송신 개수 */
  sentAtoB: number;
  /** B→A 송신 개수 */
  sentBtoA: number;
  /** 처음 움직인 방향의 반대 방향으로 건너간 개수(반대 방향 반환 횟수) */
  returned: number;
  /** 처음 움직인 방향 */
  firstDirection: 'AtoB' | 'BtoA';
  /** 한 방향으로만 이동했는가(returned === 0) */
  oneWay: boolean;
  final: { A: number; B: number };
}

export interface AggregateReceipt {
  dictVersion: string;
  rulesVersion: string;
  cardId: CardId;
  startedAt: number | null;
  endedAt: number;
  reason: EndReason;
  endedBy: Seat | null;
  messageCount: { A: number; B: number };
  /** 한 번 이상 움직인 표제어만, lexemeId 오름차순 */
  lines: AggregateLine[];
  /** 한 방향으로만 이동한 표제어 id */
  oneWay: string[];
  /** 총 이동 개수 */
  totalMoved: { AtoB: number; BtoA: number };
}

// ===========================================================================
// 5. 좌석별 뷰 (서버가 좌석마다 만든다)
// ===========================================================================

export type Phase = 'lobby' | 'active' | 'ended';

export interface ChatMessageView {
  seq: number;
  from: Seat;
  /** 정규화된 본문. 종료 즉시 서버에서 삭제되며 뷰에도 더 이상 실리지 않는다. */
  text: string;
  moves: MoveLine[];
  at: number;
  /** 수신자가 영수증을 확인했는가 */
  acked: boolean;
}

export interface SignalView {
  lexemeId: string;
  at: number;
}

export interface WMView {
  gameId: typeof GAME_ID;
  roomId: string;
  code: string;
  you: Seat;
  version: number;
  phase: Phase;
  dictVersion: string;
  rulesVersion: string;
  /** 사전 내용 지문(dict/fingerprint.ts). 화면 번들의 지문과 다르면 클라이언트가 새로 고침을 안내한다 */
  dictHash: string;
  roleNames: { A: string; B: string };
  cardId: CardId;
  seats: Record<Seat, { joined: boolean; connected: boolean; ready: boolean }>;
  /** 서버 시각(클라이언트 시계 보정용) */
  serverNow: number;
  startedAt: number | null;
  endsAt: number | null;
  /** 내 주머니(전체 표제어 잔액)와 상대 주머니(수량만). 둘 다 모든 이동 표제어 키를 가진다 */
  pockets: { mine: Record<string, number>; theirs: Record<string, number> };
  /** active일 때만 채움. lobby·ended에서는 빈 배열 */
  messages: ChatMessageView[];
  signals: {
    /** 내가 내민 손(요청 중인 낱말) */
    mine: SignalView | null;
    /** 상대가 내민 손. 내가 숨겼으면 null */
    theirs: SignalView | null;
  };
  /** ended일 때만 */
  ended: null | {
    reason: EndReason;
    by: Seat | null;
    at: number;
    /** 이 시각 이후 방·영수증·잔여 메타데이터 삭제 */
    purgeAt: number;
    receipt: AggregateReceipt;
    /** 상대(또는 내)가 새 판을 열었으면 그 초대 코드 */
    rematchCode: string | null;
  };
}

/** create 옵션 */
export interface WMCreateOptions {
  cardId?: CardId;
  /** 끝난 방에서 새 판을 열 때: 요청 연결이 그 방 좌석이어야 한다 */
  rematchOf?: string;
  /** 테스트·관리용: 특정 사전 버전으로 방 생성(서버 설정으로 허용될 때만) */
  dictVersion?: string;
}
