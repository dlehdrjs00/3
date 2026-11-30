/**
 * 《용은 8시 57분 막차를 탄다》 — 규칙·상태 계약 (CONTRACT)
 *
 * 이 파일은 엔진·판정·UI·콘텐츠·검수가 공유하는 단일 계약이다.
 * 변경은 통합 책임자(팀장)만 한다. 세부 규칙은 docs/RULES.md 를 따른다.
 *
 * 좌표계
 *  - 월드: 광원은 (light.x, light.y, z=0). 깊이 z 는 광원→스크린 방향 양수. 스크린은 z = screen.z.
 *  - 스크린 좌표 (u, v): u 오른쪽, v 위쪽. 보이는 스크린은 u∈[0,width], v∈[0,height].
 *  - 투영: u = Lx + (x − Lx)·Zs/z,  v = Ly + (y − Ly)·Zs/z   (z > 0)
 *  - 칸(cell) = (레일 r, 열 c). 열 c 는 스크린 기준점 (u_c, v_c) 을 가지며, 칸의 물리 기준점은
 *    광원→(u_c,v_c) 광선 위 깊이 z_r 의 점이다:  x = Lx + (u_c − Lx)·z_r/Zs,  y = Ly + (v_c − Ly)·z_r/Zs.
 *    따라서 같은 열에서 레일만 바꾸면 그림자의 기준점은 그대로이고 크기(배율 Zs/z_r)만 바뀐다.
 *  - 물체의 로컬 폴리곤(월드 단위, 물체 평면은 깊이축에 수직)은 피벗(원점) 기준으로 각도 θ 만큼
 *    회전한 뒤 물리 기준점에 더해지고 위 공식으로 투영된다. 각도는 도(degree), 반시계(+) 방향.
 */

export interface Vec2 {
  x: number;
  y: number;
}
export type Polygon = Vec2[];

/** 스크린 좌표 사각형 (v 위쪽). */
export interface Rect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface CellRef {
  r: number; // 레일 인덱스 0..2 (0 = 광원에 가장 가까움)
  c: number; // 열 인덱스 0..columns.length-1
}

export interface ExitRef {
  exit: string; // ExitSpec.id
}

export type ActorId = string;
export type PartId = string;
export type RoleId = string;
export type ToolId = string;
export type SourceId = string; // WheelSpec.id 또는 CueSpec.id

/** 서브포즈 인덱스: 박 n 안의 고정 4개 세부 자세. q 의 진행률 f = (q+1)/4. q=3 은 박 끝 자세. */
export type Subpose = 0 | 1 | 2 | 3;

/** 피벗 회전 강체 형상. p∈[0,1] 에서 각도 = angle0 + (angle1 − angle0)·p */
export interface RigidShape {
  polygon: Polygon;
  angle0: number;
  angle1: number;
}

/** 박 안 동작 방식 */
export type GestureKind =
  | 'snap' // 한 박 안에 열었다 닫기: p = [0.5, 1, 0.5, 0]
  | 'toggle' // 반대 자세로 이동: p0 → (p0<0.5 ? 1 : 0), p(q) = p0 + (target−p0)·(q+1)/4
  | 'bow2' // 두 박 인사: 1박째 p=(q+1)/4, 2박째 p=1−(q+1)/4 (진행 중 재트리거 무시)
  | 'hold'; // 움직이지 않음

export type ActuatorKind = 'clamp' | 'pivot' | 'fan' | 'umbrella' | 'hinge';

// ───────────────────────────── 레벨 데이터 ─────────────────────────────

export interface RailSpec {
  id: string;
  name: string; // 예: '1레일(조명 쪽)'
  z: number; // 0 < z < screen.z, 인덱스 순으로 증가
}

export interface ColumnSpec {
  id: string;
  name?: string;
  u: number; // 스크린 기준점
  v: number;
}

export interface ExitSpec {
  id: string;
  name: string; // '출구'
  from: CellRef[]; // 이 칸들에서 한 걸음에 출구로 나갈 수 있다
  pos: { x: number; y: number; z: number }; // 퇴장 이동 보간용 물리 위치
}

/** 고정 세트(몸통 등). 항상 그림자를 드리운다. angle0 고정. */
export interface SetPieceSpec {
  id: string;
  name: string;
  cell: CellRef;
  shape: RigidShape;
}

export type PartMotion =
  | { kind: 'static' } // restP 고정
  | { kind: 'role'; roleId: RoleId } // 역할 필수 박마다 gesture
  | { kind: 'bow' }; // level.bow.cueBeat 에서 bow2

/** 목표 용(T)의 부위. 목표 마스크 T = 모든 부위 목표 폴리곤의 합집합. */
export interface PartSpec {
  id: PartId; // 'body' | 'head' | 'jaw' | 'tail' | 'wing'
  name: string; // '몸통' | '머리' | '턱' | '꼬리' | '날개'
  cell: CellRef; // 정본 배치(역할 소품도 이 위치)
  shape: RigidShape;
  restP: number; // 0박 자세
  window: Rect | null; // 부위 큐/인사 판정 창 (스크린 좌표)
  motion: PartMotion;
}

export interface RoleSpec {
  id: RoleId; // 'jaw' | 'tail' | 'wing'
  name: string; // '턱'
  partId: PartId;
  /** 필수 박: n ≥ 1 이고 (n mod period) ∈ residues */
  required: { period: number; residues: number[] };
  gesture: 'snap' | 'toggle';
  /** 부위 큐·교대 판정에 쓰는 지정 필수 자세(서브포즈) */
  designatedSubposes: Subpose[];
  post: CellRef; // 수동 연기 자리
}

export interface ActorSilhouettes {
  idle: Polygon; // 제자리(수그림)
  walk: Polygon; // 걷기(한 칸)
  run: Polygon; // 곧게 서서 달리기(두 칸)
}

export interface ActorSpec {
  id: ActorId; // 'maknae' | 'dul' | 'mat'
  name: string; // '막내'
  roleId: RoleId | null; // 시작 시 맡은 역할(역할 소품을 쥔 상태)
  start: CellRef;
  /** 출구 뒤 해야 할 일 (표시용) */
  afterExit: { label: string; seconds: number } | null;
  /** 마지막 허용 박(출구 도달 박 ≤ 이 값이면 탑승). null = 퇴장 의무 없음 */
  deadlineBeat: number | null;
  workbench: ToolId[]; // 작업대 도구
  silhouettes: ActorSilhouettes;
  color: string; // 표시색(색 외에 글자·형상도 함께 쓴다)
  glyph: string; // 초상·무대 뒤 표시 글자 예: '막'
}

export interface ActuatorToolSpec {
  id: ToolId;
  type: 'actuator';
  name: string; // '집게'
  kind: ActuatorKind;
  shape: RigidShape;
  restP: number;
  nailGesture: GestureKind; // 못/래치 신호를 받았을 때의 동작
}
export interface NailToolSpec {
  id: ToolId;
  type: 'nail';
  name: string; // '못' | '쌍못'
  pins: number[]; // 바퀴 위치(위상 반영 후 카운터 c 가 pins 에 있으면 발화)
}
export interface CamToolSpec {
  id: ToolId;
  type: 'cam';
  name: string;
  period: number; // 바퀴 주기와 같아야 한다
  profile: number[][]; // profile[c][q] = 그 박 서브포즈 q 의 p
}
export interface LatchToolSpec {
  id: ToolId;
  type: 'latch';
  name: string; // '인사 래치'
}
export type ToolSpec = ActuatorToolSpec | NailToolSpec | CamToolSpec | LatchToolSpec;
export type SignalToolSpec = NailToolSpec | CamToolSpec | LatchToolSpec;

/** 동력원(태엽 바퀴). 가동 중이면 박 n 의 카운터 c = ((n + phase) mod period). */
export interface WheelSpec {
  id: SourceId;
  name: string;
  cell: CellRef; // 손이 닿는지 판정용 위치(그림자 없음)
  period: number;
  phase: number;
  allowedPeriods: number[];
  running: boolean;
}

/** 기계식 큐(무대 큐 트랙). 항상 동력이 있으며 beats 에서 발화한다. 래치만 연결할 수 있다. */
export interface CueSpec {
  id: SourceId;
  name: string;
  cell: CellRef;
  beats: number[];
}

export interface PreinstalledActuator {
  toolId: ToolId; // tools 에 있고 어느 작업대에도 없는 actuator
  cell: CellRef;
  fixed: boolean; // true = 무대 고정물(옮길 수 없고 '장치 마스크'에 포함되지 않음)
  p?: number; // 시작 자세(기본 restP)
}
export interface PreinstalledSignal {
  toolId: ToolId; // tools 의 nail/cam/latch
  sourceId: SourceId;
  actuatorId: ToolId;
}

export interface BowSpec {
  partId: PartId; // 'head'
  cueBeat: number; // 목표 안무에서 인사가 시작되는 박(105)
  windowStart: number; // 103
  windowEnd: number; // 110
  threshold: number; // 자세 분류 IoU 기준(0.85)
}

export interface TutorialStep {
  id: string;
  text: string; // 한국어 안내
  focus?: 'screen' | 'backstage' | 'timeline' | 'portraits' | 'controls' | 'workbench';
  until:
    | { kind: 'tap' }
    | { kind: 'planned'; actionType: Action['type']; cell?: CellRef } // cell: 이 칸을 대상으로 한 예약만 인정(install·shift·move 도착)
    | { kind: 'beat'; beat: number };
}

export interface LevelData {
  id: string;
  title: string;
  subtitle?: string;
  kind: 'rehearsal' | 'main';
  order: number;
  clock: { startSec: number; beatSec: number }; // 종합 무대: 20:54:30 → 75270, 3
  totalBeats: number; // 종합 무대 110
  busBeat: number | null; // 종합 무대 50
  suspicionLimit: number; // 이 값 이상이면 실패 (종합 무대 100)
  light: { x: number; y: number };
  screen: { z: number; width: number; height: number };
  rails: RailSpec[];
  columns: ColumnSpec[];
  blocked: CellRef[];
  exits: ExitSpec[];
  setPieces: SetPieceSpec[];
  parts: PartSpec[];
  roles: RoleSpec[];
  actors: ActorSpec[];
  tools: ToolSpec[];
  wheels: WheelSpec[];
  cues: CueSpec[];
  preinstalled: PreinstalledActuator[];
  preinstalledSignals: PreinstalledSignal[];
  bow: BowSpec | null;
  /** 레벨 소개·목표 문구 */
  briefing: string[];
  tutorial?: TutorialStep[];
}

// ───────────────────────────── 입력(계획) ─────────────────────────────

export type Gait = 'walk' | 'run';

export type Action =
  | { type: 'wait' } // 대기 (역할 자리에서 필수 박이면 자동 수동 연기)
  | { type: 'perform' } // 수동 연기
  | { type: 'handover' } // 교대: 필수 박에 연기 + 장치 동시 동작 → 박 끝에 손 떼기
  | { type: 'move'; path: Array<CellRef | ExitRef>; gait: Gait } // walk: 1걸음, run: 1~2걸음
  | { type: 'install'; tool: ToolId; cell: CellRef } // 작동기 설치
  | { type: 'attach'; tool: ToolId; source: SourceId; actuator: ToolId } // 못/캠/래치 고정+연결
  | { type: 'tune'; wheel: SourceId; period: number; phase: number } // 주기·위상 조정
  | { type: 'start'; wheel: SourceId } // 가동
  | { type: 'stop'; wheel: SourceId } // 정지
  | { type: 'shift'; actuator: ToolId; cell: CellRef }; // 설치된 작동기 옮기기

export type ActionType = Action['type'];

/** 행동 분류(규칙의 4행동): 이동·설치·조정·수동 연기 (+대기) */
export type ActionCategory = 'move' | 'install' | 'adjust' | 'act' | 'wait';

export interface PlanEntry {
  beat: number; // 1..totalBeats
  actor: ActorId;
  action: Action;
}

export interface Plan {
  levelId: string;
  entries: PlanEntry[]; // (beat, actor) 당 최대 1개. 같은 키가 여러 개면 마지막 것이 유효.
}

/** 한 박의 배우별 행동. 없으면 wait. */
export type BeatActions = Record<ActorId, Action | undefined>;

// ───────────────────────────── 시뮬레이션 상태 ─────────────────────────────

export interface ActorState {
  id: ActorId;
  cell: CellRef | null; // 퇴장하면 null
  exitedAtBeat: number | null;
  exitId: string | null;
  boarded: boolean | null; // 퇴장 시 결정: exitedAtBeat ≤ deadlineBeat
  /** 역할 소품을 쥐고 있는 역할(교대 전). 교대 성공 시 null */
  boundRole: RoleId | null;
  posture: 'idle' | 'walk' | 'run'; // 직전 박의 자세(표시용)
}

export interface RolePieceState {
  roleId: RoleId;
  present: boolean; // 교대 성공 시 박 끝에 제거
  p: number; // 걸쇠가 유지하는 현재 자세
}

export interface ActuatorState {
  toolId: ToolId;
  cell: CellRef;
  p: number;
  fixed: boolean;
  preinstalled: boolean;
  /** bow2 진행 상태: 1 이면 다음 박에 되돌아오는 2단계 */
  bowStage: 0 | 1;
  installedAtBeat: number; // 0 = 처음부터
  installedBy: ActorId | null;
}

export interface SignalState {
  toolId: ToolId;
  type: 'nail' | 'cam' | 'latch';
  sourceId: SourceId;
  actuatorId: ToolId;
  spent: boolean; // 래치 1회 사용 여부
  attachedAtBeat: number;
}

export interface WheelState {
  id: SourceId;
  period: number;
  phase: number;
  running: boolean;
}

export interface SimState {
  beat: number; // 마지막으로 끝난 박 (0 = 초기 자세)
  actors: Record<ActorId, ActorState>;
  rolePieces: Record<RoleId, RolePieceState>;
  actuators: Record<ToolId, ActuatorState>;
  signals: Record<ToolId, SignalState>;
  wheels: Record<SourceId, WheelState>;
  workbench: Record<ActorId, ToolId[]>;
  suspicion: number;
  locked: boolean; // 마감이 있는 배우가 모두 퇴장하면 true (이후 무대 입력 거부)
  lastExitBeat: number | null; // locked 가 된 박
  /** 인사 자세 분류 누적(판정용) */
  bowTrack: BowTrack;
}

export interface BowTrack {
  /** 직전 분류(X 제외) */
  last: 'N' | 'B' | null;
  /** 진행 중 인사: N 이후 B 를 본 경우 시작 박 */
  pendingStartBeat: number | null;
  completed: Array<{ startBeat: number; endBeat: number }>;
}

// ───────────────────────────── 장면·판정 ─────────────────────────────

export type CasterKind = 'setPiece' | 'fixture' | 'device' | 'rolePiece' | 'actorBody';

/** 투영된 그림자 하나. 렌더러와 판정기가 똑같이 쓴다. */
export interface Caster {
  id: string; // 'set:body' | 'act:clampA' | 'role:jaw' | 'body:maknae'
  kind: CasterKind;
  label: string; // 한국어 이름
  actorId?: ActorId; // actorBody / rolePiece 의 배우
  partId?: PartId; // rolePiece 의 부위
  toolId?: ToolId; // device/fixture
  screen: Polygon; // 스크린 좌표 폴리곤
  depth: number; // 물리 z (그리기 순서·무대 뒤 표시)
}

export interface Scene {
  beat: number; // 박 번호(서브포즈 장면) 또는 상태의 beat
  q: Subpose | null; // null = 정지(박 끝) 장면
  casters: Caster[];
  target: Record<PartId, Polygon>; // 부위별 목표 폴리곤(스크린)
  targetP: Record<PartId, number>;
}

export interface SubposeJudge {
  q: Subpose;
  iou: number; // 전체 IoU(T, S)
  exposure: Record<ActorId, number>; // 배우 노출 비율
  partIoU: Record<PartId, number>; // 창 안 IoU(S∩W, T∩W)
  bowClass: 'N' | 'B' | 'X' | null;
}

export interface CueCheck {
  roleId: RoleId;
  partId: PartId;
  ok: boolean;
  ious: number[]; // 지정 서브포즈별 (kind 'hold' 면 q0~q3)
  /** 'required' = 필수 박 부위 큐(R-7.4), 'hold' = 빈 박 걸쇠 유지 검사(R-7.4b: 잠금 뒤 모든 빈 박, 잠금 전엔 창 안 비고정 작동기가 움직인 빈 박). 생략 = 'required' */
  kind?: 'required' | 'hold';
  /**
   * kind 'hold' 에만: 이 박 안에서 움직인(p(q) ≠ 직전 박 끝 p) 비고정 작동기의 그림자가 부위 창에 닿았는가.
   * true = '엉뚱한 박에 움직임', false = 움직임 없이 직전 자세와 다른 자세로 멈춰 있음(잠금 뒤에만 생김). 판정 값에는 영향 없음 — 안내용.
   */
  moved?: boolean;
}

export interface HandoverCheck {
  actorId: ActorId;
  roleId: RoleId;
  ok: boolean;
  deviceIoU: number[]; // 지정 서브포즈별 장치 마스크 IoU
  roleIoU: number[]; // 지정 서브포즈별 역할 마스크 IoU
  reason?: string;
}

export type RejectReason =
  | 'LOCKED'
  | 'EXITED'
  | 'REQUIRED_BEAT_CONFLICT'
  | 'NOT_AT_POST'
  | 'NOT_BOUND'
  | 'NOT_REQUIRED_BEAT'
  | 'OUT_OF_REACH'
  | 'NOT_ADJACENT'
  | 'BLOCKED'
  | 'CELL_OCCUPIED'
  | 'OUT_OF_GRID'
  | 'NO_TOOL'
  | 'WRONG_TOOL_TYPE'
  | 'CELL_HAS_DEVICE'
  | 'NO_SUCH_SOURCE'
  | 'NO_SUCH_ACTUATOR'
  | 'ACTUATOR_ALREADY_LINKED'
  | 'CAM_PERIOD_MISMATCH'
  | 'CUE_NEEDS_LATCH'
  | 'BAD_PERIOD'
  | 'BAD_PHASE'
  | 'FIXED_DEVICE'
  | 'BAD_SHIFT'
  | 'BAD_PATH'
  | 'STILL_BOUND'
  | 'UNKNOWN_ACTOR'
  | 'BAD_ACTION';

export interface ActionResult {
  actorId: ActorId;
  action: Action;
  ok: boolean;
  reason?: RejectReason;
  message?: string; // 한국어 설명
  auto?: boolean; // 무지시 자동 수동 연기
}

export type FailReason =
  | 'SUSPICION' // 의심 ≥ 한도
  | 'MISSED_BUS' // 마감 박까지 출구 미도달
  | 'POST_EXIT_CUE' // 마지막 퇴장 뒤 필수 부위 큐 실패
  | 'BOW'; // 103~110박 인사 정확히 1회 실패(0회, 2회 이상, 이른 인사)

export interface FailRecord {
  beat: number;
  reason: FailReason;
  actorId?: ActorId;
  roleId?: RoleId;
  message: string; // 한국어 — 어느 배우·어느 박을 고칠지 알 수 있게
}

export interface BeatReport {
  beat: number;
  clockSec: number; // 박 끝 시각(초)
  actions: ActionResult[];
  subposes: SubposeJudge[]; // 길이 4 (judge=false 면 빈 배열)
  minIoU: number;
  maxExposure: number;
  exposedActors: ActorId[];
  cueChecks: CueCheck[];
  handovers: HandoverCheck[];
  errorAdded: 0 | 4;
  exposureAdded: 0 | 10;
  suspicionAfter: number;
  exits: Array<{ actorId: ActorId; exitId: string; boarded: boolean }>;
  failures: FailRecord[];
  events: string[]; // 한국어 이벤트 로그
}

export interface Outcome {
  success: boolean;
  failures: FailRecord[]; // 박 순 정렬
  boarded: Record<ActorId, boolean | null>;
  exitBeats: Record<ActorId, number | null>;
  lastExitBeat: number | null;
  suspicionFinal: number;
  suspicionPeak: number;
  bowCount: number; // 창 안 완주 인사 수
  earlyBows: number; // 창 이전 완주/시작 인사 수
  postExitCueFailures: number[]; // 박 번호
}

export interface SimResult {
  levelId: string;
  /** states[n] = n박 끝 상태. states[0] = 초기. */
  states: SimState[];
  /** reports[n-1] = n박 보고서 */
  reports: BeatReport[];
  outcome: Outcome;
}

export interface SimOptions {
  untilBeat?: number; // 기본 totalBeats
  judge?: boolean; // 기본 true. false 면 구조(행동 유효성·상태)만 계산
}

/** 계획 사전 점검 결과(타임라인에 미리 표시) */
export interface PlanIssue {
  beat: number;
  actorId: ActorId;
  reason: RejectReason;
  message: string;
}

// ───────────────────────────── 해법·저장 ─────────────────────────────

export interface SolutionSpec {
  id: string; // 'main-A'
  levelId: string;
  name: string; // '집게/회전축'
  description: string;
  expect: 'pass' | 'fail';
  /** 참조 해법(메뉴 '📜 참조 해법 불러오기'에 보임). 대조군·변형은 비움 */
  reference?: boolean;
  /** expect='fail' 일 때 반드시 포함돼야 하는 실패 사유 */
  expectFailReasons?: FailReason[];
  plan: Plan;
}

export interface SaveSlot {
  plan: Plan;
  cursorBeat: number;
  cleared: boolean;
  updatedAt: number;
}

export interface SaveData {
  version: 1;
  lastLevelId: string | null;
  levels: Record<string, SaveSlot>;
  settings: {
    speed: number; // 재생 배속(1, 2, 4)
    showGuides: boolean; // 목표 윤곽·오차 표시
    reduceMotion: boolean;
  };
  tutorialDone: Record<string, boolean>;
}
