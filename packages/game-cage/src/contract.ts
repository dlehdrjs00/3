/**
 * 《학계에서는 이것을 새장으로 본다》 — 규칙·상태 계약 (팀장 고정)
 *
 * 이 파일은 엔진·심사·서버·UI·테스트가 공유하는 단일 계약이다.
 * 필드 추가는 통합 책임자(팀장)만 한다. 다른 작업자는 이 파일을 수정하지 말고
 * 필요하면 보고서에 "계약 변경 요청"으로 남긴다.
 *
 * 원칙
 *  - 판정 엔진은 결정론적이다. Date/Math.random 을 쓰지 않는다. 시간은 state.tick(논리 시계).
 *  - 서버가 최종 승인한다. 뷰는 역할별로 서버에서 투영하며, 상대의 비공개 상태를 내려보내지 않는다.
 *  - 자유 문장·제목은 게임 상태를 바꾸지 않는다. 오직 Meaning(열거형 슬롯)과 증거 ID만 심사에 쓰인다.
 */

export const GAME_ID = 'cage-scholars' as const;
export const STATE_SCHEMA = 1 as const;

// ─────────────────────────────────────────────────────────────
// 기본 식별자
// ─────────────────────────────────────────────────────────────

export type Role = 'past' | 'future';
export const ROLES: readonly Role[] = ['past', 'future'];

export type ChapterId = 'mine' | 'belfry' | 'garden';
export const CHAPTER_ORDER: readonly ChapterId[] = ['mine', 'belfry', 'garden'];

/** 관문 ID — 장당 하나. 완료 보상은 관문 ID당 한 번. */
export type GateId = 'gate.mine' | 'gate.belfry' | 'gate.garden';

/**
 * 장 상태 머신: 탐색·흔적 확정 → 발굴·조사 → 가설 초안·심사 → 과거의 현장 시험 → 관문 확정
 *  explore  : 과거가 흔적을 남기고 받침대에 둔다(첫 배치 전).
 *  excavate : 받침대 배치 후. 미래가 조사. (과거는 계속 흔적 추가 가능)
 *  review   : 미래가 첫 논문 초안을 만든 뒤. (과거는 계속 흔적 추가 가능)
 *  trial    : 승인 학설 제출 → 기능 부여 → 과거 현장 시험. 시작 스냅숏 보유.
 *  gate     : 관문 통과 → 지층 기록 고착 완료. advance 로 다음 장.
 *  ended    : 마지막 장(연습은 1장) 확정 후 도록.
 */
export type Phase = 'explore' | 'excavate' | 'review' | 'trial' | 'gate' | 'ended';

export type NodeId = string;
export type ArtifactId = 'cage' | 'plate' | 'bowl' | 'brick';
export type PartId = string; // 예: 'latch' | 'inner' | 'outer' | 'site' ...
export type EvidenceId = string;
export type PaperId = string;

/** 증거 종류: 형태·재질(정적), 흔적(동적; 위치·생성 시점 보유), 출토 맥락 */
export type EvidenceKind = 'form' | 'material' | 'trace' | 'context';

/** 흔적이 남는 위치 */
export type TraceLocation = 'inner' | 'outer' | 'rim' | 'top' | 'face' | 'side';

/** 기능 ID (근거 사전에 명시된 조합만 승인 가능) */
export type FunctionId =
  | 'dark_contain' // 어둠 담기 (새장)
  | 'fire_spirit' // 불의 혼 나르기 (새장)
  | 'resonate' // 공명 (청동판)
  | 'reflect' // 반사 (청동판)
  | 'water_carry' // 물 옮기기 (수로 그릇)
  | 'water_filter'; // 물 거르기 (수로 그릇)

// ─────────────────────────────────────────────────────────────
// 의미 슬롯 (타일) — 사람·출구·승리·무한·순간이동은 어떤 슬롯에도 존재하지 않는다
// ─────────────────────────────────────────────────────────────

export type ActionSlot = 'contain' | 'carry' | 'resonate' | 'reflect' | 'filter' | 'break' | 'burn' | 'hide';
export type TargetSlot =
  | 'darkness'
  | 'fire_spirit'
  | 'sound'
  | 'light'
  | 'water'
  | 'muddy_water'
  | 'bird'
  | 'wind';
export type TriggerSlot =
  | 'on_open'
  | 'on_fire_dies'
  | 'on_strike'
  | 'on_sunlight'
  | 'on_lift'
  | 'on_pour'
  | 'on_night';

export interface Meaning {
  artifact: ArtifactId;
  action: ActionSlot;
  target: TargetSlot;
  trigger: TriggerSlot;
}

/** 자유 문장 파서가 잡아내는 금지 범주 (상태에는 절대 들어가지 않음, 심사 사유로만 쓰임) */
export type ForbiddenCategory = 'person' | 'exit' | 'victory' | 'infinite' | 'teleport' | 'key';

// ─────────────────────────────────────────────────────────────
// 정적 콘텐츠 정의 (content/ 에 실제 데이터)
// ─────────────────────────────────────────────────────────────

export type Lighting = 'lamp' | 'dark' | 'dim' | 'sun';

export interface StandDef {
  id: string;
  name: string; // 예: '갈림길 옆 받침대'
  contextKey: string; // 예: 'ctx.mine.crossroads'
  contextLabel: string; // 미래가 조사하면 보이는 출토 맥락 문장
}

export interface NodeDef {
  id: NodeId;
  name: string;
  /** 0~100 좌표(지도 배치용) */
  x: number;
  y: number;
  neighbors: NodeId[];
  lighting: Lighting;
  /** 초기 어둠 단위 */
  darkness?: number;
  stand?: StandDef;
  /** 시설 태그 — 엔진이 의미를 부여 (예: 'furnace','mark','platform:tri','frame','sunbeam','slit','levers','well','buoy','filter_gate','signal_posts') */
  features: string[];
  description: string;
}

export interface PartDef {
  id: PartId;
  name: string;
}

export interface FaceDef {
  id: string;
  name: string; // '앞면','안쪽','윗면','밑면' ...
  parts: PartId[];
}

/** 유물에 처음부터 있는 정적 증거 (형태·재질) */
export interface StaticEvidenceDef {
  id: EvidenceId; // 안정 ID, 예: 'cage.latch.form'
  partId: PartId;
  kind: 'form' | 'material';
  key: string; // 의미 키, 예: 'cage.form.latched_hollow'
  label: string;
}

export interface ArtifactDef {
  id: ArtifactId;
  name: string; // '빗장 있는 속 빈 새장' 등 — 미래 화면에서는 '이름 모를 물건 #1' 로 먼저 노출
  unknownName: string; // 설명 전 이름: '이름 모를 쇠살 물건'
  faces: FaceDef[];
  parts: PartDef[]; // 'site'(출토 맥락) 파트는 모든 유물에 자동 포함
  staticEvidence: StaticEvidenceDef[];
}

/** 흔적 의미 키 — 형식 `${kind}@${location}` */
export type TraceKey =
  | 'soot@inner'
  | 'soot@outer'
  | 'dark_residue@inner'
  | 'ember_scorch@inner'
  | 'rim_strike@rim'
  | 'polish@inner'
  | 'vibration@rim'
  | 'light_mark@inner'
  | 'scale@inner'
  | 'silt@inner'
  | 'burn_arrow@top';

export interface FunctionOpDef {
  op: string; // 'capture' | 'takeEmber' | 'releaseBird' | 'resonate' | 'reflect' | 'scoop' | 'pour' | 'filter'
  label: string; // 과거에게 보이는 동작 이름
  hint: string; // 과거에게 보이는 짧은 동작 힌트(기능 설명, 퍼즐 정답 아님)
}

export interface FunctionDef {
  id: FunctionId;
  name: string; // '어둠 담기'
  icon: string; // 텍스트 아이콘(이모지 아님, 형상 기호) 예: '◐'
  artifact: ArtifactId;
  actions: ActionSlot[]; // 허용 작용
  targets: TargetSlot[]; // 허용 대상
  triggers: TriggerSlot[]; // 허용 발동 조건
  defaultTrigger: TriggerSlot;
  /** 필수: 호환 형태 증거 key 중 하나 이상 */
  requiredForm: string[];
  /** 필수: 호환 동적 흔적 TraceKey 중 하나 이상 (장소만으로 대신할 수 없음) */
  requiredTrace: TraceKey[];
  /** 선택: 관련 맥락 key — 충족 시 정설 표식 + 추가 전시 일화 */
  orthodoxContext: string[];
  orthodoxAnecdote: string;
  /** 거리: 0=현재 칸만, 1=현재 칸 또는 인접 칸, 'linked'=연결된 시설 */
  range: 0 | 1 | 'linked';
  rangeLabel: string;
  /** 충전: 시험 1회(스냅숏)당 사용 가능 횟수 또는 용량 */
  charges: number;
  /** 'vessel' = 용량형(담고 비우기) · 'uses' = 소모형(쓸 때마다 1 감소) */
  chargeKind: 'vessel' | 'uses';
  chargesLabel: string;
  targetsLabel: string; // 대상 설명
  ops: FunctionOpDef[];
  /** 과거에게 보내는 동작 힌트 아이콘 ID들 */
  hintIds: HintId[];
}

/** 미래→과거 제한 채널: 기능 아이콘·동작 힌트만 (명사·위치 없음) */
export type HintId = 'rub' | 'open' | 'carry' | 'release' | 'strike' | 'polish' | 'hang' | 'scoop' | 'pour' | 'look' | 'wait';
export interface HintDef {
  id: HintId;
  icon: string; // 형상 기호
  label: string; // '문지르기'
}

export interface ChapterDef {
  id: ChapterId;
  index: number; // 0,1,2
  gateId: GateId;
  title: string; // '1장 · 갱도'
  place: string;
  timeOfDay: string;
  intro: { past: string; future: string };
  start: NodeId;
  nodes: NodeDef[];
  /** 이 장에서 새로 등장하는 유물 */
  newArtifacts: ArtifactId[];
  /** 이 장에서 쓸 수 있는 흔적 남기기 동작 */
  traceActions: TraceActionDef[];
  /** 이 장 타일 후보 */
  tiles: TileSet;
}

export interface TraceActionDef {
  id: string; // 'rubWickInner' 등
  label: string; // '등잔 심지를 새장 안쪽에 문지르기'
  artifact: ArtifactId;
  /** 이 동작이 가능한 시설 태그(없으면 어디서나) */
  requiresFeature?: string;
  produces: TraceKey;
  partId: PartId;
  traceLabel: string; // 미래가 조사하면 보이는 흔적 설명
}

export interface TileOption<T extends string> {
  value: T;
  label: string;
}
export interface TileSet {
  artifacts: TileOption<ArtifactId>[];
  actions: TileOption<ActionSlot>[];
  targets: TileOption<TargetSlot>[];
  triggers: TileOption<TriggerSlot>[];
}

// ─────────────────────────────────────────────────────────────
// 동적 상태 (서버 SQLite 에 JSON 으로 저장되는 어댑터 소유 상태)
// ─────────────────────────────────────────────────────────────

export interface Trace {
  id: EvidenceId; // 인스턴스 ID 예: 'tr.7' (재생성 시 새 ID)
  artifactId: ArtifactId;
  key: TraceKey;
  partId: PartId;
  location: TraceLocation;
  label: string;
  chapterId: ChapterId;
  createdTick: number; // 생성 시점(논리 시계)
  layerVersion: number; // 생성 당시 유물 지층 버전
  source: 'past' | 'trial' | 'debt' | 'carryover';
}

export interface ContextItem {
  id: EvidenceId; // 예: 'ctx.3'
  artifactId: ArtifactId;
  key: string; // 'ctx.mine.crossroads'
  partId: PartId; // 보통 'site'
  label: string;
  chapterId: ChapterId;
  createdTick: number;
}

/** Artifact: 형태·부위별 흔적·지층 버전 */
export interface Artifact {
  id: ArtifactId;
  /** 지층 버전(내용 버전). 흔적 추가 시 +1, 시험 되감기 시 스냅숏 값으로 복원 */
  version: number;
  /** 변경 도장(단조 증가). 되감기를 포함한 모든 변화에 +1 — 심사서 낡음 판정에 사용 */
  stamp: number;
  excavated: boolean; // 미래 전시실에 출토되었는가
  placedAt: NodeId | null; // 받침대 위치
  traces: Trace[];
  contexts: ContextItem[];
  /** 엔진 전용 부가 상태(예: hung, contents) */
  state: Record<string, number | string | boolean>;
  /** 이전 장에서 고정되어 넘어온 유물(읽기 전용 증거) */
  carriedFrom?: ChapterId;
}

export interface WorldNodeState {
  darkness: number;
  /** 엔진 전용(물, 막힘, 검은 띠 등) */
  flags: Record<string, number | string | boolean>;
}

export interface WorldState {
  position: NodeId;
  nodes: Record<NodeId, WorldNodeState>;
  /** 고정 자원 예: embers(불씨), well_water(우물물) */
  resources: Record<string, number>;
  /** 손에 든 그릇의 내용물 예: { darkness: 1 } | { ember: 1 } | { water: 1 } */
  vessel: Record<string, number>;
  /** 이번 시험에서 드러난 정보(과거 전용): mark/latch/pattern */
  revealed: Record<string, string>;
  /** 이번 장에서 실제 사용한 시설 ID */
  facilitiesUsed: string[];
}

export interface FutureKnowledge {
  /** 조사한 증거 ID → 조사 시점 tick */
  investigated: Record<EvidenceId, number>;
  /** `${artifactId}:${partId}` → 조사 당시 artifact.stamp (변화 감지용) */
  partSeenStamp: Record<string, number>;
}

/** 심사서 */
export interface ReviewEvidenceLine {
  id: EvidenceId;
  label: string;
  kind: EvidenceKind | 'unknown';
  /** 이 기능에 대해 맡은 역할 */
  role: 'form' | 'trace' | 'context' | 'neutral' | 'invalid';
  note: string; // 예: '바깥 흔적은 안쪽 잔여물 근거가 될 수 없음'
}
export interface ReviewReport {
  verdict: 'approved' | 'rejected';
  functionId: FunctionId | null;
  orthodox: boolean;
  /** 사용한 증거 */
  usedEvidence: ReviewEvidenceLine[];
  /** 지지한 작용(승인 시 부여될 동작들) */
  supportedActions: { op: string; label: string }[];
  /** 부족한 근거 */
  missing: { kind: 'form' | 'trace' | 'context' | 'meaning'; label: string }[];
  reasons: string[];
  nextActions: string[];
  /** 심사 당시 유물 도장 — 현재 stamp 와 다르면 낡은 심사서 */
  artifactStamp: number;
  artifactVersion: number;
  chapterId: ChapterId;
  artifactId: ArtifactId;
  tick: number;
}

export type PaperStatus =
  | 'draft' // 초안
  | 'reviewed' // 심사 완료(승인 가능), 제출 전
  | 'stale' // 표시 전용: 유물 stamp 상승으로 낡은 심사서(상태에는 'reviewed' 로 남고 PaperView 에서만 stale 로 투영)
  | 'ritual' // 기각: '제의용 도구, 재검토 대기' (수정 기회 소모 없음)
  | 'approved' // 제출되어 기능 부여됨(시험 중)
  | 'revising' // 시험 중 가설 수정 요청으로 되돌아옴
  | 'fixed'; // 관문 통과로 지층에 고착

/** 파서 결과 */
export interface ParseCandidate {
  meaning: Meaning;
  functionId: FunctionId | null; // 근거 사전 조합과 일치하면 기능 ID
  /** 추정으로 채운 슬롯(문장에 없던 것) */
  inferred: (keyof Meaning)[];
  matched: { slot: keyof Meaning; text: string }[];
  score: number;
  /** 사용자에게 보여줄 한 줄 해석 */
  gloss: string;
}
export interface ParseResult {
  text: string;
  candidates: ParseCandidate[]; // 점수 내림차순, 최대 4
  forbidden: { category: ForbiddenCategory; text: string; reason: string }[];
  unknown: boolean; // 해석 불가(전시 제목으로 보존, 타일 확정 필요)
  notes: string[];
}

/** Paper: 원문·인용한 증거 ID·구조화한 의미·심사서 */
export interface Paper {
  id: PaperId;
  chapterId: ChapterId;
  artifactId: ArtifactId;
  rawText: string; // 원문(전시용)
  title: string; // 전시 제목(전시용, 상태 조작 불가)
  meaning: Meaning | null; // 확정된 의미(타일 또는 후보 선택)
  meaningSource: 'tiles' | 'candidate' | 'auto' | null;
  citedEvidenceIds: EvidenceId[];
  parse: ParseResult;
  review: ReviewReport | null;
  status: PaperStatus;
  createdTick: number;
  updatedTick: number;
}

/** 승인된 기능 부여 */
export interface FunctionGrant {
  functionId: FunctionId;
  paperId: PaperId;
  chapterId: ChapterId;
  chargesLeft: number;
  grantedTick: number;
}

export interface TrialSnapshot {
  tick: number;
  world: WorldState;
  artifacts: Record<ArtifactId, Artifact>;
  debts: DebtState[];
}

/** Trial: 위치·효과 잔량·자원량·미확정 사건 */
export interface Trial {
  startedTick: number;
  snapshot: TrialSnapshot;
  /** 이번 시험의 사건 기록(되감기 시 초기화) */
  events: LayerEvent[];
  /** 예약 필드(현재 엔진은 항상 []). 미확정 사건은 events 로 관리하고 관문 통과 시 LayerRecord 로 확정한다. */
  pending: string[];
  resets: number;
}

export type DebtKind = 'release_darkness' | 'burn_mark';
export interface Debt {
  kind: DebtKind;
  fromChapter: ChapterId;
  /** release_darkness: amount, burn_mark: symbol/face */
  data: Record<string, string | number>;
  label: string;
}
export interface DebtState {
  debt: Debt;
  status: 'open' | 'resolved';
  /** 회수 결과 예: { node:'yard', lighting:'sun' } 또는 { face:'east' } */
  resolution: Record<string, string | number> | null;
}

export interface LayerEvent {
  tick: number;
  kind: string; // 'capture','markRevealed','birdFlew','resonated','reflected','leverPulled','debtResolved', ...
  text: string; // 사람이 읽는 문장(과거 시점)
  data?: Record<string, string | number | boolean>;
}

export interface EvidenceSnapshot {
  id: EvidenceId;
  kind: EvidenceKind;
  key: string;
  label: string;
  artifactId: ArtifactId;
}

/** LayerRecord: 고착된 학설·사건·후속 빚 */
export interface LayerRecord {
  gateId: GateId;
  chapterId: ChapterId;
  functionId: FunctionId;
  functionName: string;
  artifactId: ArtifactId;
  paper: {
    id: PaperId;
    rawText: string;
    title: string;
    meaning: Meaning;
    citedEvidence: EvidenceSnapshot[];
  };
  orthodox: boolean;
  anecdote: string | null;
  events: LayerEvent[];
  facilitiesUsed: string[];
  /** 다음 장으로 넘기는 빚 */
  debts: Debt[];
  /** 이 장에서 회수한 이전 빚 */
  resolvedDebts: DebtState[];
  diary: string;
  resourcesAfter: Record<string, number>;
  tick: number;
}

export interface Hint {
  id: string;
  hintId: HintId;
  tick: number;
  chapterId: ChapterId;
}

export interface FeedEntry {
  tick: number;
  text: string;
  tone: 'info' | 'good' | 'warn' | 'bad';
}

/** 전시품 — 기각은 '제의용 도구, 재검토 대기' 로 남는다 */
export interface Exhibit {
  id: string;
  chapterId: ChapterId;
  artifactId: ArtifactId;
  paperId: PaperId;
  title: string;
  text: string;
  status: 'ritual' | 'fixed';
  label: string; // '제의용 도구, 재검토 대기' | '확정 학설' | '정설'
  tick: number;
}

export interface ChapterState {
  id: ChapterId;
  world: WorldState;
  artifacts: Partial<Record<ArtifactId, Artifact>>;
  knowledge: FutureKnowledge;
  papers: Paper[];
  grant: FunctionGrant | null;
  trial: Trial | null;
  debts: DebtState[];
  hints: Hint[];
  feedPast: FeedEntry[];
  feedFuture: FeedEntry[];
}

export interface Secrets {
  /** 1장 갈림길 표식 */
  mark: 'tri' | 'cir' | 'sq';
  /** 2장 걸쇠 번호 */
  latch: '1' | '2' | '3';
  /** 3장 신호 문양 */
  pattern: 'star' | 'diamond' | 'cross';
  /** 3장 신호대 방향별 문양 배치 */
  posts: Record<'east' | 'west' | 'north', 'star' | 'diamond' | 'cross'>;
}

export interface GameState {
  schema: typeof STATE_SCHEMA;
  gameId: typeof GAME_ID;
  seed: number;
  practice: boolean;
  tick: number;
  chapterIndex: number;
  phase: Phase;
  chapter: ChapterState;
  layers: LayerRecord[];
  /** 관문 ID당 보상 1회 */
  rewards: Partial<Record<GateId, number>>;
  exhibits: Exhibit[];
  secrets: Secrets;
  counters: { trace: number; ctx: number; paper: number; hint: number; exhibit: number };
}

// ─────────────────────────────────────────────────────────────
// 명령 (공통 봉투의 type/payload). 발신 역할은 접속 세션에서 확인한다.
// ─────────────────────────────────────────────────────────────

export type PastCommand =
  | { type: 'move'; payload: { to: NodeId } }
  | { type: 'makeTrace'; payload: { actionId: string } }
  | { type: 'placeOnStand'; payload: Record<string, never> }
  | { type: 'useFunction'; payload: { op: string; target?: NodeId } }
  | { type: 'resolveDebt'; payload: { op: 'releaseDarkness' } }
  | { type: 'resetTrial'; payload: Record<string, never> }
  | { type: 'pressGate'; payload: { choice?: string } };

export type FutureCommand =
  | { type: 'investigate'; payload: { artifactId: ArtifactId; partId: PartId } }
  | {
      type: 'draftPaper';
      payload: {
        paperId?: PaperId;
        artifactId: ArtifactId;
        rawText: string;
        title: string;
        meaning: Meaning | null;
        meaningSource?: 'tiles' | 'candidate' | null;
        citedEvidenceIds: EvidenceId[];
      };
    }
  | { type: 'reviewPaper'; payload: { paperId: PaperId } }
  | { type: 'submitPaper'; payload: { paperId: PaperId } }
  | { type: 'requestRevision'; payload: Record<string, never> }
  | { type: 'sendHint'; payload: { hintId: HintId } };

export type SharedCommand = { type: 'advance'; payload: Record<string, never> };

export type GameCommand = PastCommand | FutureCommand | SharedCommand;
export type CommandType = GameCommand['type'];

export const PAST_COMMANDS: readonly CommandType[] = [
  'move',
  'makeTrace',
  'placeOnStand',
  'useFunction',
  'resolveDebt',
  'resetTrial',
  'pressGate',
];
export const FUTURE_COMMANDS: readonly CommandType[] = [
  'investigate',
  'draftPaper',
  'reviewPaper',
  'submitPaper',
  'requestRevision',
  'sendHint',
];
export const SHARED_COMMANDS: readonly CommandType[] = ['advance'];

/** 규칙 위반 코드 (영수증 error.code) */
export type RuleErrorCode =
  | 'wrong_role'
  | 'wrong_phase'
  | 'invalid_payload'
  | 'not_adjacent'
  | 'not_here'
  | 'no_function'
  | 'no_charge'
  | 'out_of_range'
  | 'vessel_full'
  | 'vessel_empty'
  | 'no_resource'
  | 'not_investigated'
  | 'unknown_paper'
  | 'paper_locked'
  | 'stale_review'
  | 'not_approved'
  | 'gate_locked'
  | 'already_fixed'
  | 'debt_open'
  | 'forbidden_slot';

export type ApplyResult =
  | { ok: true; state: GameState; events: LayerEvent[] }
  | { ok: false; code: RuleErrorCode; message: string; details?: unknown };

// ─────────────────────────────────────────────────────────────
// 역할별 뷰 (서버 투영). UI 는 이것만 보고 그린다.
// ─────────────────────────────────────────────────────────────

/** UI·리플레이 봇이 그대로 보낼 수 있는 허용 명령 목록 */
export interface ActionView {
  type: CommandType;
  payload: Record<string, unknown>;
  label: string;
  /** 'move' | 'trace' | 'stand' | 'function' | 'debt' | 'trial' | 'gate' | 'investigate' | 'paper' | 'hint' | 'advance' */
  group: string;
  enabled: boolean;
  reason?: string;
}

export interface ViewMeta {
  roomId: string;
  roomCode: string;
  version: number;
  seatId: Role;
  presence: Record<string, { claimed: boolean; connected: boolean }>;
}

export interface CommonView {
  gameId: typeof GAME_ID;
  roomId: string;
  roomCode: string;
  seatId: Role;
  version: number;
  practice: boolean;
  presence: ViewMeta['presence'];
  chapter: {
    id: ChapterId;
    index: number;
    total: number;
    title: string;
    place: string;
    timeOfDay: string;
    phase: Phase;
    phaseLabel: string;
    intro: string; // 역할별 소개
  };
  ended: boolean;
}

export interface PastNodeView {
  id: NodeId;
  name: string;
  x: number;
  y: number;
  neighbors: NodeId[];
  lighting: Lighting;
  darkness: number;
  here: boolean;
  adjacent: boolean;
  stand: { id: string; name: string } | null;
  /** 과거가 눈으로 보는 시설·표식 설명(드러난 표식 값 포함 가능 — 과거 전용) */
  features: { tag: string; label: string; symbol?: string }[];
  description: string;
}

export interface PastTraceView {
  id: EvidenceId;
  key: TraceKey;
  partId: PartId;
  location: TraceLocation;
  label: string;
  createdTick: number;
}
/** 그릇형 기능에 담기는 것의 종류 */
export type ContentKind = 'darkness' | 'ember' | 'water';

export interface PastArtifactView {
  id: ArtifactId;
  name: string;
  placedAt: NodeId | null;
  /** 받침대 이름 문장(예: '2장 · 종루 · 남쪽 창턱 받침대'). 받침대에 없으면 null */
  placedLabel: string | null;
  traces: PastTraceView[];
  /** 담긴 것 — kind 로 그림을 고르고 label 로 글을 쓴다 */
  contents: { kind: ContentKind; label: string; amount: number }[];
  fixedFunction: { functionId: FunctionId; name: string; icon: string } | null;
}

export interface ResourceView {
  id: string;
  label: string;
  amount: number;
  max: number;
  icon: string;
}

export interface GrantView {
  functionId: FunctionId;
  name: string;
  icon: string;
  artifactId: ArtifactId;
  rangeLabel: string;
  /** 'vessel' = 용량형(담고 비우기, chargesLeft 는 줄지 않음) · 'uses' = 소모형(쓸 때마다 chargesLeft 감소) */
  chargeKind: 'vessel' | 'uses';
  chargesLeft: number;
  charges: number;
  chargesLabel: string;
  targetsLabel: string;
  ops: FunctionOpDef[];
  /** 이 기능에 관련된 동작 힌트(미래 힌트 팔레트 강조용) */
  hintIds: HintId[];
}

export interface FixedFunctionView {
  chapterId: ChapterId;
  functionId: FunctionId;
  name: string;
  icon: string;
  artifactId: ArtifactId;
}

export interface RevealView {
  kind: 'mark' | 'latch' | 'pattern';
  label: string; // '갈림길 표식'
  valueLabel: string; // '세모'
  symbol: string; // '▲'
}

export interface DebtView {
  kind: DebtKind;
  fromChapter: ChapterId;
  status: 'open' | 'resolved';
  label: string;
  /** 해당 역할에게 보이는 할 일 문장 */
  prompt: string;
  resolutionText: string | null;
}

export interface HintView {
  id: string;
  hintId: HintId;
  icon: string;
  label: string;
  tick: number;
}

export interface PastLayerSummary {
  chapterId: ChapterId;
  gateId: GateId;
  functionName: string;
  icon: string;
  orthodox: boolean;
  events: string[];
  debts: string[];
}

export interface PastView {
  role: 'past';
  common: CommonView;
  map: { nodes: PastNodeView[]; edges: [NodeId, NodeId][]; position: NodeId };
  hand: PastArtifactView[];
  resources: ResourceView[];
  grant: GrantView | null;
  fixedFunctions: FixedFunctionView[];
  revealed: RevealView[];
  debts: DebtView[];
  hints: HintView[];
  /** 미래 심사 상태 — 자유 문장·제목 없이 상태만 */
  reviewSignal: { state: 'none' | 'pending' | 'ritual' | 'approved'; label: string };
  trial: { active: boolean; resets: number; events: string[] };
  actions: ActionView[];
  feed: FeedEntry[];
  layers: PastLayerSummary[];
  /** 끝난 뒤에만 채워짐(전시 공개) */
  catalog: CatalogView | null;
}

export interface FutureEvidenceView {
  id: EvidenceId;
  artifactId: ArtifactId;
  partId: PartId;
  kind: EvidenceKind;
  key: string;
  label: string;
  location?: TraceLocation;
  createdTick?: number;
  layerVersion?: number;
  chapterId: ChapterId;
  /** 현재도 존재하는가(되감기로 사라지면 false — 인용 불가) */
  present: boolean;
  investigatedTick: number;
}

export interface FuturePartView {
  id: PartId;
  name: string;
  investigated: boolean;
  /** 마지막 조사 이후 유물 도장이 바뀌었는가(먼지가 흐트러짐) — 내용은 다시 조사해야 보임 */
  changed: boolean;
}
export interface FutureArtifactView {
  id: ArtifactId;
  /** 기능 확정 전에는 unknownName */
  name: string;
  displayName: string;
  version: number;
  stamp: number;
  excavated: boolean;
  carriedFrom: ChapterId | null;
  faces: { id: string; name: string; parts: FuturePartView[] }[];
  fixedFunction: { functionId: FunctionId; name: string; icon: string } | null;
}

export interface PaperView extends Paper {
  /** 심사서가 현재 유물 도장과 맞지 않음 */
  reviewStale: boolean;
  canSubmit: boolean;
  statusLabel: string;
}

export interface ExhibitView extends Exhibit {}

export interface LayerRecordView extends LayerRecord {}

export interface FutureView {
  role: 'future';
  common: CommonView;
  museum: FutureArtifactView[];
  evidence: FutureEvidenceView[];
  papers: PaperView[];
  tiles: TileSet;
  grant: GrantView | null;
  fixedFunctions: FixedFunctionView[];
  debts: DebtView[];
  /** 과거 상태 — 위치·지도·드러난 정보 없음 */
  pastStatus: { label: string; trialActive: boolean; trialResets: number };
  hintPalette: HintDef[];
  hintsSent: HintView[];
  exhibits: ExhibitView[];
  layers: LayerRecordView[];
  actions: ActionView[];
  feed: FeedEntry[];
  catalog: CatalogView | null;
}

export type GameView = PastView | FutureView;

/** 도록 — 결말. 모든 문구는 텍스트로 렌더링한다. */
export interface CatalogEntry {
  chapterId: ChapterId;
  gateId: GateId;
  artifactId: ArtifactId;
  artifactName: string;
  title: string;
  sentence: string; // 승인 문장(원문 또는 타일 조립 문장)
  functionName: string;
  icon: string;
  orthodox: boolean;
  anecdote: string | null;
  evidence: EvidenceSnapshot[]; // 고정된 실제 증거
  facilities: string[]; // 사용 시설
  diary: string; // 사건에서 파생한 아이의 일기 한 줄
  events: string[];
}
export interface CatalogView {
  title: string;
  practice: boolean;
  entries: CatalogEntry[];
  /** 도록 마지막 면: 실제 사용한 경로와 유물 */
  route: { chapterId: ChapterId; functionName: string; artifactName: string; facilities: string[] }[];
  rituals: { title: string; text: string; chapterId: ChapterId }[]; // 기각되어 남은 제의용 도구들
  closing: string;
}

// ─────────────────────────────────────────────────────────────
// 모듈 간 함수 시그니처 (구현은 각 파일)
// ─────────────────────────────────────────────────────────────

export interface ParseContext {
  chapterId: ChapterId;
  /** 문장에 유물이 명시되지 않으면 이 유물로 추정 */
  defaultArtifact: ArtifactId;
}

/** 심사 입력. evidence 는 evidence.ts 의 collectEvidence 결과 */
export interface JudgeInput {
  chapterId: ChapterId;
  artifactId: ArtifactId;
  artifactStamp: number;
  artifactVersion: number;
  meaning: Meaning | null;
  parse: ParseResult | null;
  citedEvidenceIds: EvidenceId[];
  /** 현재 존재하는 전체 증거(모든 유물) */
  evidence: EvidenceItem[];
  /** 미래가 조사한 증거 ID */
  investigated: EvidenceId[];
  tick: number;
}

/** 현재 존재하는 증거 항목 (정적+동적+맥락) */
export interface EvidenceItem {
  id: EvidenceId;
  artifactId: ArtifactId;
  partId: PartId;
  kind: EvidenceKind;
  key: string; // form/material: StaticEvidenceDef.key, trace: TraceKey, context: ctx key
  label: string;
  location?: TraceLocation;
  createdTick?: number;
  layerVersion?: number;
  chapterId: ChapterId;
}
