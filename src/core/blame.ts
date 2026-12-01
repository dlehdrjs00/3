/**
 * 반사실 지목(counterfactual blame) — 안내 전용 (R-12.14, 7·8단계 결정).
 *
 * 실패 패널이 "어느 박의 어느 행동을 고치면 되는가"를 가리키도록, 계획에서 행동 하나를 뺐다고 치고 다시 계산해 본다.
 * 판정 값·규칙·상수(constants.ts)는 바꾸지 않는다. 엔진 판정 경로(engine.ts stepBeat·judge)를 그대로 불러 쓸 뿐이다.
 * 순수 함수: 입력(level·plan·sim)을 고치지 않으며 Date·Math.random 을 쓰지 않는다. 결과는 결정적이다.
 *
 * 함수:
 *  - blameRoleCue  : 교대(또는 사전 설치) 뒤 그 역할 부위 큐가 어긋난 원인 행동 하나(7단계 + 8단계 침입 장치·H=0·residual + 9단계 교대 보존 검사).
 *  - probeRelink   : 못·캠 연결을 다른 작동기에 걸었다고 치고 교대를 시험(7단계 + 8단계 위상 가정 시험 phaseFix·anySubposeOk + 9단계 실제 편집 확인 phaseFixAt).
 *  - blameSuspicion: 의심 한도 도달(SUSPICION)의 원인 행동 하나(8단계 새 함수 + 보완: 교대 보존·값 바꾸기 가정 시험 + 9단계 위상 무관 교대 장치).
 *  - probeWheelStart: 바퀴가 멈춰 교대가 실패할 때 교대 전 빈 박에 '가동'을 넣어(필요하면 기존 조정 위상도 바꿔) 교대를 시험(8단계 보완 B2).
 *  - blameHandover : 교대 실패(그 교대 박)를 고치는 계획 편집 하나 — 빼기·값 바꾸기·넣기(9단계 [H3]; 보완: 의심을 늘려 패널 실패 박 이하에서 의심 한도 실패를 만드는 편집 제외).
 *
 * 10단계 [J1] 편집 처방 공통 '고쳐짐' 기준: 패널이 '그러면 …(다시 계산해 확인)'으로 내는 모든 편집(probeWheelStart 각 시험, probeRelink.phaseFixAt,
 * blameHandover, blameRoleCue culprit·묶음·culpritChange, blameSuspicion)은 (i) 목표 고쳐짐 (ii) 원래 성공하던 다른 교대 유지(handoverGuard)
 * (iii) 편집 박부터 목표 박까지 판정 진행에 새 실패 없음 (iv) 패널 실패 박 Fp 까지 이어 간 첫 실패 박에 의심 한도 실패가 있고 그 박 의심이 원래 판정보다
 * 높으면 고쳐짐 아님 — 을 모두 계산으로 확인할 때만 고쳐짐이다(makeVerifier). [J3] 같은 항목의 값 후보는 고쳐짐 가운데 잔여 없음 > 잔여 박이 가장 늦음 >
 * 먼저 시험 순으로 고르고, 조정 주기는 역할 필수 박 집합의 최소 주기의 배수를 먼저 시험한다(tunePeriodOrder). [J4] '새 실패'에서 Fp 박의 같은 박 동반 실패
 * (원래 판정에도 있던 같은 사유·역할·배우 실패 — 그 패널의 다른 항목)는 빼고 coFailure 로 표시한다.
 *
 * 9단계 [H2] 패널 공유 예산(BlameBudget): 위 함수는 모두 opts.budget(실패 패널 하나가 함께 쓰는 카운터 객체)을 받아, 반사실·가정 시험의
 * 진행 박을 가중치(BLAME_BUDGET_WEIGHTS — 판정 1박 = 1)로 센다. 다음 시험의 최대 비용이 남은 예산을 넘으면 그 시험을 하지 않고
 * exhausted 로 남긴다(확인하지 못한 것은 단정하지 않음). 결과는 (입력, 호출을 시작할 때 남은 예산)의 결정적 함수다.
 */
import type {
  Action,
  ActorId,
  BeatActions,
  BeatReport,
  BowTrack,
  CellRef,
  CueCheck,
  FailReason,
  FailRecord,
  LevelData,
  Plan,
  RoleId,
  RoleSpec,
  Scene,
  SimResult,
  SimState,
  SourceId,
  Subpose,
  ToolId,
} from './types';
import { HANDOVER_IOU_MIN, REACH } from './constants';
import { cloneState, legalActions, stepBeat, validateAction } from './engine';
import { chebyshev } from './geom';
import { actionsForBeat, indexPlan } from './plan';
import { designatedOf, levelIndex, resolveBeat } from './resolve';
import { sceneFromResolved, sceneOfState } from './scene';
import { devicesInWindow, linkedActuators } from './judge';
import { stableStringify } from './stable';

/** 반사실 지목 후보가 되는 행동 종류 */
export type BlameActionKind = 'stop' | 'start' | 'tune' | 'shift' | 'install' | 'attach';

/** 후보 박 시작 상태(states[박 − 1])에서 그 행동 대상의 값 — 처방 문구('그 전 값 …', '원래 자리(…)')용 */
export type BlameBefore =
  | { kind: 'wheel'; wheel: SourceId; period: number; phase: number; running: boolean }
  | { kind: 'actuator'; actuator: ToolId; cell: CellRef | null };

/** 반사실 시험 후보 하나(계획 항목) — blameRoleCue·blameSuspicion 공통 필드 */
export interface BlameStepCandidate {
  /** plan.entries 안의 위치 */
  entryIndex: number;
  beat: number;
  actor: ActorId;
  /** 그 계획 항목의 행동(type ∈ BlameActionKind) */
  action: Action;
  /** 상태를 바꾸지 않는 행동(같은 값 조정·가동 중 가동·정지 중 정지) — 시뮬레이션하지 않음(빼도 결과가 같다) */
  noop: boolean;
  /** 반사실 시뮬레이션을 돌렸는가 */
  tested: boolean;
  /** true = 이 행동을 빼면 고쳐짐, false = 안 고쳐짐(noop 도 false), null = 시험하지 않음(culprit 을 찾은 뒤이거나 maxSims·maxSimBeats 초과) */
  fixes: boolean | null;
  before: BlameBefore;
}

/** 8단계: 후보가 닿는 대상 — 'device' = H 박 교대 장치 D, 'intruder' = D 밖 침입 장치 X(D 에도 닿으면 'device') */
export type BlameVia = 'device' | 'intruder';

export interface BlameCandidate extends BlameStepCandidate {
  via: BlameVia;
  /**
   * 9단계 [H1]: 빼면 그 역할 큐는 고쳐지지만 교대 보존 검사에 걸린 경우 잃는(또는 성립시키지 못하는) 다른 역할 교대 — 그래서 fixes = false.
   * 그 밖에는 없음(undefined)이거나 null.
   */
  breaks?: RoleBeat | null;
  /**
   * 10단계 [J1] (iii): 빼면(바꾸면) 그 역할 큐는 고쳐지지만 편집 박..F 판정 진행에서 새 실패가 난 경우 그 박·사유(fixes = false). 그 밖에는 없음 또는 null.
   */
  failure?: { beat: number; reason: FailReason } | null;
  /**
   * 10단계 [J1] (iv): F 뒤 패널 실패 박 Fp 까지 이어 간 첫 실패 박에 의심 한도 실패가 있고 그 박 의심이 원래 판정보다 높음(fixes = false).
   * suspicion = 반사실 값, orig = 원래 값. 그 밖에는 없음 또는 null.
   */
  raised?: { beat: number; suspicion: number; orig: number } | null;
}

/** 장치 묶음: 작동기 + 그 작동기에 걸린 신호 도구(못·캠) + 그 동력 바퀴 */
export interface BlameDevices {
  /** 작동기(비고정), level.tools 순 */
  actuators: ToolId[];
  /** 그 작동기에 걸린 신호 도구(못·캠 — 인사 래치 제외), level.tools 순 */
  signals: ToolId[];
  /** 그 신호의 동력 바퀴, level.wheels 순 */
  wheels: SourceId[];
}

/** 8단계: culprit(또는 묶음)을 뺀 반사실 진행에서 F 뒤 untilBeat 까지 그 역할 부위 큐가 처음 다시 어긋난 박 */
export interface BlameResidual {
  beat: number;
  kind: 'required' | 'hold';
}

export interface BlameResult {
  roleId: RoleId;
  /** H: 그 역할의 (가장 최근) 성공한 교대 박. 8단계: 사전 설치 역할(처음부터 아무 배우도 쥐지 않은 역할)은 0(레벨 시작) */
  handoverBeat: number;
  /** F: H 뒤 그 역할 부위 큐가 처음 실패한 박 */
  failBeat: number;
  failKind: 'required' | 'hold';
  /** F 박의 그 역할 실패 큐 */
  failCue: CueCheck;
  /** 대상 장치 D(H 박 교대 장치 — H = 0 이면 0박 상태의 그 역할 연결 장치) */
  devices: BlameDevices;
  /** 8단계: 침입 장치 X — F 박 판정 장면에서 부위 창에 그림자가 닿는 D 밖 비고정 작동기와 그 신호·바퀴(D 의 바퀴는 다시 넣지 않음) */
  intruders: BlameDevices;
  /** 박 내림차순(같은 박이면 계획 순서) */
  candidates: BlameCandidate[];
  /** 처음으로 '고쳐짐'이 나온 후보(시험 순서 — 아래 계약). 없으면 null */
  culprit: BlameCandidate | null;
  /**
   * 보조 정보(culprit 이 null 일 때만): 시험한 후보 lead 와 그 뒤의 '같은 값 다시 하기' noop 들(restatements: 같은 바퀴·같은 종류·
   * 같은 값, 박 오름차순)을 함께 빼면 고쳐짐. 예: M7 = 24박 조정 + 26박 같은 값 재조정 — 24박만 빼면 26박 조정이 같은 값을 다시 걸어 안 고쳐진다.
   * 8단계: restatements 에는 F 뒤(F ≤ 박 < untilBeat)의 같은 값 재진술도 든다(O4 = 20 + 22 + 24) — 그 항목은 candidates 에 없다(박 ≥ F).
   */
  culpritGroup: { lead: BlameCandidate; restatements: BlameCandidate[] } | null;
  /**
   * 9단계 [H5]: culprit·culpritGroup 이 없을 때 값 바꾸기 가정 시험(같은 (박, 배우) 항목의 값만 바꿈 — 조정 = 같은 주기 다른 위상 오름차순 → 다른 허용 주기,
   * 설치·옮기기 = 그 배우가 그 박에 놓을 수 있는 다른 칸 가까운 순)에서 처음 '고쳐짐'(blameRoleCue 와 같은 기준 + 교대 보존 검사)이 나온 후보.
   * action = 바꾼 행동, change = 그 값, entryIndex = 원래 항목. 없으면 null(opts.changes false 면 시험 안 함).
   * 예: main-double-yawn(3박 조정 2·0 — 빼면 기본 4·2 로 8박 교대가 깨짐) → 3박 조정을 주기 4·위상 0 으로.
   */
  culpritChange: (BlameCandidate & { change: HandoverChange }) | null;
  /** 8단계: culprit(없으면 culpritGroup, 9단계: 없으면 culpritChange)을 적용한 반사실 진행을 untilBeat 까지 이어 간 그 역할의 다음 큐 실패. 없거나 지목이 없으면 null */
  residual: BlameResidual | null;
  /**
   * 9단계 [H2]: residual 을 찾다가 예산(opts.budget)이 모자라 untilBeat 전에 멈춤 — residual = null 은 '없음'이 아니라 '모름'.
   * residual 을 찾지 않았거나(opts.residual false·culprit 없음) 끝까지 찾았으면 false.
   */
  residualExhausted: boolean;
  /** 돌린 반사실 시뮬레이션 수(noop 제외, culpritGroup 시험 포함 — residual 이어 가기는 새 시뮬레이션이 아님) */
  sims: number;
  /** culprit 없이 maxSims·maxSimBeats 를 다 써서 시험하지 못한 후보가 남음 */
  exhausted: boolean;
  /** 반사실 진행에 쓴 박 수 합(F 까지만 — residual 이어 가기 박은 넣지 않음, 성능 참고) */
  simBeats: number;
  /**
   * 8단계 보완(I-c, opts.trackSuspicion 일 때만): culprit 을 뺀(9단계: culprit 이 없으면 culpritChange 를 적용한) 반사실의 untilBeat 의심·실패 — blameSuspicion 의 '고쳐짐'과 같은 기준
   * (후보 박..untilBeat 에 실패 없음 · untilBeat 의심 < 한도 · 교대 보존 검사 통과)을 ok 로. 반사실이 culprit 박부터 판정 진행이 아니었으면
   * (H ≥ culprit 박 — 교대 전 박을 판정 없이 진행) · culprit 이 없거나 · 마지막 박 인사 판정이 걸리면 null.
   */
  culpritSuspicion: { beat: number; after: number | null; ok: boolean } | null;
  /**
   * 10단계 [J4]: 지목(culprit → 묶음 → culpritChange 순 처음 있는 것)의 반사실을 패널 실패 박 Fp 까지 이어 갔을 때 Fp 박에 남은 '같은 박 동반 실패'
   * (원래 판정에도 Fp 박에 있던 같은 사유·역할·배우 실패 중 이 역할 자신의 부위 큐 실패(와 trackSuspicion 이면 의심 한도)가 아닌 것 — 그 패널의 다른 항목).
   * '새 실패'로 세지 않는다(culpritSuspicion.ok 도 이것 때문에 false 가 되지 않음). UI 꼬리 '(같은 박 … 실패는 이 패널의 다른 항목 — 따로 고침)'. 없으면 [].
   */
  coFailures: CoFailure[];
  /**
   * 10단계 [J1]: 지목의 (iv)(Fp 까지 이어 가 편집이 의심을 늘려 의심 한도 실패를 만들지 않음)를 확인하지 못함 — 예산이 모자라 이어 가기가 멈췄거나
   * opts.residual = false 라 F 에서 멈춤. 이때 지목은 (i)~(iii)(F 까지)으로만 확인된 것이다. 지목이 없거나 끝까지 확인했으면 false.
   */
  raisedUnchecked: boolean;
}

export interface BlameOptions {
  /** 반사실 시뮬레이션 최대 횟수(기본 8) */
  maxSims?: number;
  /**
   * F 를 이 박 이하에서만 찾는다(기본: sim.reports 끝). 실패 패널의 실패 박을 넘기면 된다.
   * 8단계: residual 도 이 박까지 이어 가서 찾고, culpritGroup 의 F 뒤 재진술도 이 박 앞까지만 본다.
   */
  untilBeat?: number;
  /**
   * 반사실 진행 박 수 예산(기본 제한 없음 — 결정적인 상한). 다음 시험의 최대 진행 길이(F − 후보 박 + 1)가 남은 예산을 넘으면
   * 그 시험부터 하지 않는다(exhausted). 판정 1박 ≈ 1~2ms 라 UI 는 150 안팎이면 체감 지연 없이 끝난다.
   * residual 이어 가기(F 뒤 ≤ untilBeat − F 박)는 이 예산에 넣지 않는다.
   */
  maxSimBeats?: number;
  /** 8단계 보완: false 면 residual 을 찾지 않는다(F 에서 멈춤 — '다른 부위도' 줄처럼 residual 을 쓰지 않는 곳의 지연을 줄임). 기본 true */
  residual?: boolean;
  /** 8단계 보완(I-c): true 면 culprit 반사실을 untilBeat 까지 이어 가며 의심·실패를 셈(culpritSuspicion). 기본 false */
  trackSuspicion?: boolean;
  /** 9단계 [H2]: 패널 공유 예산(없으면 제한 없음) — 함수 머리 주석 */
  budget?: BlameBudget;
  /** 9단계 [H5]: false 면 값 바꾸기 가정 시험(culpritChange)을 하지 않는다. 기본 true */
  changes?: boolean;
}

/** 8단계: 위상 가정 시험 결과 — 이 바퀴 위상을 phase 로 바꾸면(주기 그대로, 교대 박 시작 상태에서) 교대가 성공 */
export interface RelinkPhaseFix {
  wheel: SourceId;
  period: number;
  phase: number;
}

export interface RelinkProbe {
  roleId: RoleId;
  /** 다시 진행해 본 교대 시도 박 */
  handoverBeat: number;
  /** 작동기를 바꾼 연결 예약이 받아들여졌는가(거부되면 그 연결 없이 진행한 결과) */
  attachOk: boolean;
  handoverOk: boolean;
  /** 지정 서브포즈별 장치 마스크 IoU(교대 시도가 없으면 빈 배열) */
  deviceIoU: number[];
  /** 지정 서브포즈별 역할 마스크 IoU */
  roleIoU: number[];
  /**
   * 8단계: handoverOk 가 false 이고 연결이 받아들여졌을 때, 그 연결의 동력 바퀴(가동 중) 위상을 0..주기−1 로(원래 위상 제외, 오름차순)
   * 바꾼 가정으로 교대 박을 다시 판정해 처음 성공한 위상. 없거나 시험 대상이 아니면 null. 안내용 가정 시험 — 계획은 바꾸지 않는다.
   */
  phaseFix: RelinkPhaseFix | null;
  /** 8단계: 원래 위상에서 지정 서브포즈 중 장치 IoU ≥ 0.80(HANDOVER_IOU_MIN) 인 것이 하나라도 있었나(handoverOk 면 true) */
  anySubposeOk: boolean;
  /**
   * 9단계 [H4]: 위상 처방을 실제 계획 편집으로 확인한 것 — 옮겨 걸기와 함께 이 조정 편집을 넣으면 교대 박에 교대 성공(다시 계산해 확인).
   * phaseFix(교대 박 시작만 바꾼 가정)와 위상이 다를 수 있다(토글 장치는 조정 박부터 교대 박까지의 발화 홀짝이 바뀜). 없거나 시험 대상이 아니면 null.
   */
  phaseFixAt: PhaseFixAt | null;
  /**
   * 10단계 [J1]: phaseFixAt 편집(옮겨 걸기 + 그 조정 편집)의 '고쳐짐' 확인 — (ii) 원래 성공하던 다른 교대 유지 · (iii) 편집 박..교대 박 판정 진행에 새 실패 없음 ·
   * (iv) 패널 실패 박까지 이어 가 의심을 늘린 의심 한도 실패 없음을 모두 통과한 것만 phaseFixAt 이 된다. 그 잔여·동반 실패·이어 가기 중단(cut). phaseFixAt 이 없으면 null.
   */
  phaseFixCheck: EditCheck | null;
  /** 10단계 [J1]: (i) 교대는 성공했지만 (ii)~(iv) 에 걸려 버린 위상 편집(시험 순서, 최대 REJECT_KEEP 개) — UI 단서('…하면 교대는 되지만 …') */
  phaseFixRejected: Array<PhaseFixAt & EditReject>;
  /** 9단계 [H2]: 예산이 모자라 위상 가정·편집 확인을 끝까지 하지 못함(phaseFix·phaseFixAt = null 은 '모름') */
  exhausted: boolean;
}

/** 9단계 [H4]: 위상 처방의 실제 계획 편집 — 'change' = 그 (박, 배우)의 기존 조정 값을 바꾸기, 'insert' = 빈 칸 (박, 배우)에 조정을 넣기 */
export interface PhaseFixAt {
  beat: number;
  actor: ActorId;
  kind: 'change' | 'insert';
  period: number;
  phase: number;
  /** 'change' 면 바꿀 계획 항목의 plan.entries 위치, 'insert' 면 −1 */
  entryIndex: number;
}

/** 10단계 [J4]: 같은 박 동반 실패 — 패널 실패 박 Fp 에서 원래 판정에도 있던 같은 사유·역할·배우의 실패(그 패널의 다른 항목, 지목 대상 자신의 실패 제외) */
export interface CoFailure {
  beat: number;
  reason: FailReason;
  roleId?: RoleId;
  actorId?: ActorId;
}

/**
 * 10단계 [J1]: 편집 처방 하나의 '고쳐짐' 확인 결과(probeWheelStart·phaseFixAt — blameHandover 는 같은 값을 후보 필드로).
 *  - breaks  : (ii) 교대 보존 검사(handoverGuard (a) — 원래 성공하던 다른 역할 교대를 그 박 이하에 유지)에서 잃은 교대
 *  - failure : (iii) 편집 첫 박..목표(교대) 박 판정 진행(시작 의심 = 원래 판정 보고서 값)에서 처음 난 새 실패
 *  - raised  : (iv) 목표 박 뒤 패널 실패 박 Fp 까지 이어 간 첫 새 실패 박에 의심 한도 실패가 있고 그 박 의심이 원래 판정보다 높음
 *  - residual: 고쳐졌을 때 목표 박 뒤 Fp 까지 처음 난 실패(G3 꼬리 — 단정하지 않는 예고). coFailure = true 면 Fp 박의 동반 실패뿐(J4)
 *  - coFailures: Fp 박 동반 실패 전부(J4)
 *  - cut     : 예산이 모자라 Fp 까지 잇지 못함 — (iv)·residual 은 확인하지 못함(처방은 목표 성공만 단정)
 */
export interface EditCheck {
  breaks: RoleBeat | null;
  failure: { beat: number; reason: FailReason } | null;
  raised: { beat: number; suspicion: number; orig: number } | null;
  residual: HandoverResidual | null;
  coFailures: CoFailure[];
  cut: boolean;
}

/** 10단계 [J1]: (i) 은 통과했지만 (ii)~(iv) 중 하나에 걸려 버린 시험의 이유 */
export interface EditReject {
  why: 'breaks' | 'failure' | 'raised';
  breaks: RoleBeat | null;
  failure: { beat: number; reason: FailReason } | null;
  raised: { beat: number; suspicion: number; orig: number } | null;
}

/** 버린 시험을 결과에 남기는 최대 수(시험 순서 앞에서부터) */
const REJECT_KEEP = 4;

/** blameRoleCue·probeRelink·blameSuspicion 가 읽는 시뮬레이션 결과(같은 계획). states 는 판정 없는(judge=false) 상태여도 된다 — 각 함수 계약 참고 */
export type BlameSim = Pick<SimResult, 'states' | 'reports'>;

/** 8단계: 의심이 오른 박(오차·노출)의 연속 구간 */
export interface SuspicionRun {
  from: number;
  to: number;
  /** 구간 안 오차·노출 합 */
  added: number;
  /** 구간 안에서 부위 큐(필수·걸쇠 유지)가 실패한 역할, level.roles 순 */
  roles: RoleId[];
}

/**
 * 8단계 보완(B1): 값 바꾸기 가정 시험 — 후보 항목을 빼는 대신 같은 (박, 배우) 항목의 값만 바꾼 계획.
 *  - tune: 같은 바퀴·같은 주기, 위상만 phase 로(교대를 앞둔 역할의 교대 장치 바퀴일 때)
 *  - install: 같은 도구, 설치 칸만 cell 로(교대를 앞둔 역할의 교대 장치일 때, 그 배우가 그 박에 설치할 수 있는 칸)
 */
export type SuspicionChange = { kind: 'tune'; period: number; phase: number } | { kind: 'install'; cell: CellRef };

/** 넣기 가정 시험 후보 수: 교대 장치 바퀴마다 빈 칸(박, 배우) 최대 이만큼(가장 늦은 박부터) */
const INSERT_SLOTS = 2;

/** 8단계 보완(B1): 교대 보존 검사 대상 — 그 역할의 교대 박 */
export interface RoleBeat {
  roleId: RoleId;
  beat: number;
}

export interface SuspicionCandidate extends BlameStepCandidate {
  /** 의심 장치 Z(의심 박에 실패한 역할 부위 창에 닿는 작동기·그 역할 교대 장치, 그 신호·바퀴)에 닿는 행동인가 — 먼저 시험 */
  focus: boolean;
  /** 시험했으면 그 반사실의 failBeat 의심(도중에 실패가 나서 멈췄거나 교대 보존 검사에서 걸렸으면 null), 시험하지 않았으면 null */
  after: number | null;
  /** 8단계 보완(B1): null = 이 항목을 뺌(drop), 있으면 이 값으로 바꿈(값 바꾸기 가정 시험 — 바로 앞 같은 항목의 drop 뒤에 놓임) */
  change: SuspicionChange | null;
  /**
   * 8단계 보완(B1): true = 계획에 없던 조정을 빈 칸(그 박에 항목이 없는 배우)에 넣는 가정 시험(entryIndex = −1, action = 넣을 조정,
   * change = 그 값). 교대를 앞둔 역할의 교대 장치 바퀴에 S·교대 박 전 받아들여진 조정이 없을 때만 — 조정을 빠뜨린 계획.
   */
  inserted: boolean;
  /** 8단계 보완(B1): 교대 보존 검사에 걸려 '고쳐짐'이 아닌 경우 그 역할·교대 박(그 반사실에서 그 박까지 교대가 성공하지 않음). 아니면 null */
  breaks: RoleBeat | null;
  // fixes: true = 빼면(바꾸면) failBeat 까지 실패 없음·의심 < 한도·교대 보존, false = 아님(noop, 그리고 원래 계획의 앞선 실패 박 뒤 후보 — 둘 다 시험 안 함), null = 시험 못 함
}

export interface SuspicionBlame {
  failBeat: number;
  /** 의심 한도(level.suspicionLimit) */
  limit: number;
  /** 원래 계획의 failBeat 의심 */
  suspicion: number;
  culprit: SuspicionCandidate | null;
  /** 시험 순서(아래 계약). noop 도 들어 있다(시험 안 함) */
  candidates: SuspicionCandidate[];
  /** culprit 반사실의 failBeat 의심(culprit 없으면 null) */
  after: number | null;
  /** 1..failBeat 의 의심 연속 구간(박 순) */
  runs: SuspicionRun[];
  /** runs 중 added 가 가장 큰 구간(같으면 이른 것). 없으면 null */
  peak: SuspicionRun | null;
  /** 의심 장치 Z */
  focusDevices: BlameDevices;
  /** 8단계 보완(B1): culprit 반사실에서 새로 성공한 교대(원래 계획에선 실패하던 교대 — 교대 보존 검사로 확인). culprit 없으면 [] */
  secured: RoleBeat[];
  /** 판정 진행(judge=true) 반사실 수 — 교대 보존 검사만 하고 걸린 후보는 세지 않음 */
  sims: number;
  exhausted: boolean;
  /** 판정 진행 박 수 합 */
  simBeats: number;
  /** 8단계 보완(B1): 교대 보존 검사(판정 없는 진행, judge=false — 판정 진행보다 약 30배 가벼움) 박 수 합 */
  probeBeats: number;
  /**
   * 10단계 [J4]: culprit 반사실의 failBeat 박에 남은 같은 박 동반 실패(원래 판정에도 failBeat 에 있던 같은 사유·역할·배우의 실패 — 의심 한도 실패 제외,
   * 그 패널의 다른 항목). '실패 박까지 실패 없음'에서 새 실패로 세지 않았다. culprit 이 없으면 [].
   */
  coFailures: CoFailure[];
}

export interface SuspicionOptions {
  /** 반사실 시뮬레이션(판정 진행) 최대 횟수(기본 8) */
  maxSims?: number;
  /** 반사실 진행 박 수 예산(기본 제한 없음) — 다음 시험의 최대 진행 길이(failBeat − 후보 박 + 1)가 남은 예산을 넘으면 그 시험부터 하지 않음 */
  maxSimBeats?: number;
  /** 8단계 보완(B1): 교대 보존 검사(판정 없는 진행) 박 수 예산(기본 제한 없음) — 넘으면 그 후보부터 시험하지 않음(exhausted) */
  maxProbeBeats?: number;
  /** 8단계 보완(I-c): 이 (박, 배우) 항목의 drop 후보를 맨 앞에서 시험(실패 패널이 교대 뒤 역할 큐 culprit 이 의심도 내리는지 확인할 때) */
  prefer?: ReadonlyArray<{ beat: number; actor: ActorId }>;
  /** 9단계 [H2]: 패널 공유 예산(없으면 제한 없음) — 판정 진행 1박 = judged, 교대 보존 검사 1박 = structural */
  budget?: BlameBudget;
}

// ───────────── 9단계 [H2]: 패널 공유 예산 ─────────────

/**
 * 실패 패널 하나(diagnoseFailure 한 번)의 모든 반사실·가정 시험(blameRoleCue·그 의심 이어 가기·residual, blameSuspicion, probeRelink,
 * probeWheelStart, blameHandover, 다른 부위 줄)이 함께 쓰는 예산 카운터. 호출한 쪽이 createBlameBudget 으로 만들어 같은 객체를 넘긴다.
 * 단위 = 가중 진행 박(BLAME_BUDGET_WEIGHTS — 판정 1박 = 1). 엔진 함수는 used 를 늘리고, 한도 때문에 시험·이어 가기를 건너뛰거나
 * 멈추면 exhausted = true 로 둔다(호출 하나가 쓴 양 = 호출 뒤 used − 호출 앞 used).
 */
export interface BlameBudget {
  /** 한도(가중 진행 박) */
  limit: number;
  /** 지금까지 쓴 양(가중 진행 박) */
  used: number;
  /** 한도 때문에 시험·계산을 하나라도 하지 못했는가 */
  exhausted: boolean;
}

/**
 * 예산 가중치(판정 1박 = 1). 9단계 실측(Node 22, 실패 패널 418개 — 8단계 처방 따라하기 말뭉치·검토관 사례·무작위 적대 226·wingphase):
 * 패널마다 diagnoseFailure 시간을 (판정 박 J, 판정 없는 박 S, 가정 장면 SC) 로 최소제곱 회귀하면 ms ≈ 1.387·J + 0.0462·S + 0.144·SC − 1.3 (R² 0.98).
 *  - judged    : stepBeat(judge=true) 1박 ≈ 1.39ms(서브포즈 4개 래스터·IoU·노출) = 1
 *  - structural: stepBeat(judge=false) 1박 + 원래 진행과 합류 검사(mechKey) ≈ 0.046ms → 1/30 ≈ 1/32
 *  - scene     : 위상 무관 교대 장치용 가정 장면(resolveBeat + 서브포즈 장면 4개 + 창 검사, 장치 집합 정리 포함) 하나 ≈ 0.14ms → 1/10 ≈ 1/8
 * 2의 거듭제곱 분수라 합이 부동소수 오차 없이 정확하다(결정성).
 */
export const BLAME_BUDGET_WEIGHTS: Readonly<{ judged: number; structural: number; scene: number }> = { judged: 1, structural: 1 / 32, scene: 1 / 8 };

/**
 * 권장 패널 예산(가중 진행 박). 9단계 실측(예산을 넣은 diagnoseFailure 사본, 위 말뭉치 418 패널, Node 는 3회 중 최솟값):
 *  - 48: Node 최악 88ms(평균 30ms) · 헤드리스 Chromium(1280×800·Pixel 7, 새 페이지 첫 호출 = 차가운 JIT) 엔진 76~123ms → 패널 그리기 ≈ 25ms 를 더해도 < 200ms
 *  - 56: Node 최악 103ms · Chromium 첫 호출 98~183ms(드물게 그리기를 더하면 200ms 근처) / 64: Node 최악 125ms(120 초과 1)
 * 한도 때문에 첫 고칠 것이 일반 문구로 바뀐 패널: 48 → 12/418, 52 → 11, 56 → 8, 64 → 6(8단계 B1 고정물·wingphase 교대 지목 23건은 48 에서도 그대로).
 * 지연 계약(첫 열기 < 200ms)을 넉넉히 지키는 48 을 쓴다.
 */
export const BLAME_PANEL_BUDGET = 48;

/** 새 예산 카운터(limit 기본 BLAME_PANEL_BUDGET) */
export function createBlameBudget(limit: number = BLAME_PANEL_BUDGET): BlameBudget {
  return { limit, used: 0, exhausted: false };
}

const W_J = BLAME_BUDGET_WEIGHTS.judged;
const W_S = BLAME_BUDGET_WEIGHTS.structural;
const W_SC = BLAME_BUDGET_WEIGHTS.scene;

/**
 * 측정용 누계(판정 진행 박·판정 없는 진행 박·가정 장면 수) — 예산 가중치 실측(tests/core.rules9.test.ts·보고서)에만 쓴다.
 * 결과에는 영향이 없다. index.ts 로 내보내지 않는다.
 */
export const blameMeterStats = { judged: 0, structural: 0, scene: 0 };

const statOf = (cost: number): 'judged' | 'structural' => (cost === W_J ? 'judged' : 'structural');

/** 함수 하나가 쓰는 예산 계량기(budget 이 없으면 제한 없음 — 그래도 쓴 양은 센다) */
class Meter {
  /** 이 호출이 쓴 양 */
  used = 0;
  /** 이 호출이 한도 때문에 무언가를 하지 못했나 */
  hit = false;
  constructor(private readonly b?: BlameBudget) {}
  can(cost: number): boolean {
    return !this.b || this.b.used + cost <= this.b.limit;
  }
  /** cost 를 쓸 수 있으면 쓰고 true, 아니면 아무것도 쓰지 않고 한도 도달을 표시한 뒤 false */
  take(cost: number): boolean {
    if (!this.can(cost)) {
      this.miss();
      return false;
    }
    this.used += cost;
    if (this.b) this.b.used += cost;
    blameMeterStats[statOf(cost)]++;
    return true;
  }
  /** 확인에 꼭 필요한 작은 계산(가정 장면·원래 진행 한 박)은 남은 예산과 무관하게 센다 — 한도를 조금 넘을 수 있다(그 뒤 시험은 모두 막힘) */
  spendForced(cost: number, kind: 'structural' | 'scene' = 'structural'): void {
    this.used += cost;
    if (this.b) this.b.used += cost;
    blameMeterStats[kind]++;
  }
  miss(): void {
    this.hit = true;
    if (this.b) this.b.exhausted = true;
  }
}

const BLAME_KINDS: ReadonlySet<string> = new Set<BlameActionKind>(['stop', 'start', 'tune', 'shift', 'install', 'attach']);

/**
 * 8단계: 침입(X) 후보 몫 — 장치(D) 후보를 시험하다 시도 한도·진행 박 예산을 다 써서, 아직 시험하지 않은 최근 침입 후보
 * (최대 이 수만큼)를 시험하지 못하게 되면 그 D 후보는 건너뛴다(exhausted).
 */
const INTRUDER_RESERVE = 2;

const ALL_Q: readonly Subpose[] = [0, 1, 2, 3];

const keyOf = (beat: number, actor: ActorId) => `${beat}\u0000${actor}`;

/** 그 박 그 배우의 계획 행동이 받아들여졌는가(자동 수동 연기 줄은 보지 않음) */
function accepted(rep: BeatReport | undefined, actor: ActorId, type: Action['type']): boolean {
  const res = rep?.actions.find((r) => r.actorId === actor && !r.auto);
  return !!res && res.ok && res.action.type === type;
}

/** 앞으로의 진행을 정하는 상태 부분(의심·인사 누적 제외 — 둘 다 부위 큐·교대 판정에 쓰이지 않는다) */
function mechKey(s: SimState): string {
  return stableStringify({ ...s, suspicion: 0, bowTrack: null });
}

function roleCueFail(rep: BeatReport, roleId: RoleId): CueCheck | undefined {
  return rep.cueChecks.find((c) => c.roleId === roleId && !c.ok);
}

const cueKind = (c: CueCheck): 'required' | 'hold' => (c.kind === 'hold' ? 'hold' : 'required');

/** 사전 설치 역할: 처음부터 아무 배우도 쥐지 않은 역할(교대 없이 장치가 맡음 — 리허설 2 턱) */
function preinstalledRole(level: LevelData, roleId: RoleId): boolean {
  return !level.actors.some((a) => a.roleId === roleId);
}

function byTools(level: LevelData, set: ReadonlySet<string>): ToolId[] {
  const out = level.tools.filter((t) => set.has(t.id)).map((t) => t.id);
  for (const id of set) if (!out.includes(id)) out.push(id);
  return out;
}

/** 작동기 묶음 → 장치 묶음(그 작동기에 걸린 못·캠과 그 동력 바퀴를 state 에서 찾음) */
function devicesOf(level: LevelData, state: SimState, acts: ReadonlySet<ToolId>): BlameDevices {
  const ix = levelIndex(level);
  const sigs = new Set<ToolId>();
  const wheels = new Set<SourceId>();
  for (const sg of Object.values(state.signals)) {
    if (!acts.has(sg.actuatorId) || sg.type === 'latch') continue;
    sigs.add(sg.toolId);
    if (ix.wheel.has(sg.sourceId)) wheels.add(sg.sourceId);
  }
  return {
    actuators: byTools(level, acts),
    signals: byTools(level, sigs),
    wheels: level.wheels.filter((w) => wheels.has(w.id)).map((w) => w.id),
  };
}

/** 장면들에서 부위 창에 그림자가 닿는 비고정 작동기(state 기준) */
function inWindow(level: LevelData, scenes: readonly Scene[], partId: string, state: SimState, out: Set<ToolId>, keep?: (id: ToolId) => boolean): void {
  for (const sc of scenes) {
    for (const id of devicesInWindow(level, sc, partId)) {
      const a = state.actuators[id];
      if (a && !a.fixed && (!keep || keep(id))) out.add(id);
    }
  }
}

/**
 * 대상 장치 D (R-5.8·R-12.6 장치 마스크: 박 시작 상태 기준).
 *  - H ≥ 1: states[H − 1] 에서 신호가 걸린 비고정 작동기 중 H 박 지정 서브포즈 장면에서 부위 창에 닿는 것.
 *  - H = 0(사전 설치 역할): states[0] 에서 신호가 걸린 비고정 작동기 중 0박 정지 장면 또는 1박 지정 서브포즈 장면에서 부위 창에 닿는 것.
 */
function handoverDeviceSet(level: LevelData, plan: Plan, states: readonly SimState[], roleId: RoleId, H: number): BlameDevices | null {
  const role = levelIndex(level).role.get(roleId);
  const prev = states[Math.max(0, H - 1)];
  if (!role || !prev) return null;
  const linked = linkedActuators(prev);
  const beat = Math.max(1, H);
  const rb = resolveBeat(level, prev, actionsForBeat(plan, beat), beat);
  const scenes: Scene[] = designatedOf(role).map((q) => sceneFromResolved(level, rb, q));
  if (H === 0) scenes.unshift(sceneOfState(level, prev));
  const inMask = new Set<ToolId>();
  inWindow(level, scenes, role.partId, prev, inMask, (id) => linked.has(id));
  return devicesOf(level, prev, inMask);
}

/** 판정한 서브포즈: 필수 박 큐 = 지정 서브포즈, 걸쇠 유지 = q0~q3 */
function judgedSubposes(level: LevelData, roleId: RoleId, kind: 'required' | 'hold'): readonly Subpose[] {
  const role = levelIndex(level).role.get(roleId);
  return kind === 'hold' || !role ? ALL_Q : designatedOf(role);
}

/** 침입 장치 X: F 박 판정 장면에서 그 역할 부위 창에 닿는 비고정 작동기 중 D 밖(연결 여부 무관) + 그 신호·바퀴(D 의 바퀴 제외) */
function intruderSet(level: LevelData, plan: Plan, prevF: SimState, roleId: RoleId, F: number, kind: 'required' | 'hold', D: BlameDevices): BlameDevices {
  const role = levelIndex(level).role.get(roleId)!;
  const rb = resolveBeat(level, prevF, actionsForBeat(plan, F), F);
  const scenes = judgedSubposes(level, roleId, kind).map((q) => sceneFromResolved(level, rb, q));
  const dActs = new Set(D.actuators);
  const xs = new Set<ToolId>();
  inWindow(level, scenes, role.partId, prevF, xs, (id) => !dActs.has(id));
  const X = devicesOf(level, prevF, xs);
  const dWheels = new Set(D.wheels);
  return { ...X, wheels: X.wheels.filter((w) => !dWheels.has(w)) };
}

interface DeviceSets {
  actuators: ReadonlySet<string>;
  wheels: ReadonlySet<string>;
}
const setsOf = (d: BlameDevices): DeviceSets => ({ actuators: new Set(d.actuators), wheels: new Set(d.wheels) });

function touchesDevices(a: Action, d: DeviceSets): boolean {
  switch (a.type) {
    case 'tune':
    case 'start':
    case 'stop':
      return d.wheels.has(a.wheel);
    case 'shift':
      return d.actuators.has(a.actuator);
    case 'install':
      return d.actuators.has(a.tool);
    case 'attach':
      return d.actuators.has(a.actuator) || d.wheels.has(a.source);
    default:
      return false;
  }
}

function wheelTarget(a: Action): string | null {
  return a.type === 'tune' || a.type === 'start' || a.type === 'stop' ? a.wheel : null;
}

/** 계획 항목 → 후보 기본 필드 빌더(유효 항목·받아들여짐·noop·before). 계획 항목마다 한 번만 쓴다 */
function stepBuilder(plan: Plan, sim: BlameSim) {
  const reports = sim.reports;
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  const effective = (i: number) => lastIdx.get(keyOf(plan.entries[i]!.beat, plan.entries[i]!.actor)) === i;
  /** 박 범위 [lo, hi) 의 받아들여진 유효 후보 종류 항목(pred 통과)을 계획 순서로 */
  return (lo: number, hi: number, pred: (a: Action) => boolean): BlameStepCandidate[] => {
    const out: BlameStepCandidate[] = [];
    plan.entries.forEach((e, i) => {
      if (!effective(i) || !Number.isInteger(e.beat) || e.beat < Math.max(1, lo) || e.beat >= hi) return;
      const a = e.action;
      if (!a || !BLAME_KINDS.has(a.type) || !pred(a)) return;
      if (!accepted(reports[e.beat - 1], e.actor, a.type)) return;
      const st = sim.states[e.beat - 1];
      if (!st) return;
      let noop = false;
      let before: BlameBefore;
      const wid = wheelTarget(a);
      if (wid !== null) {
        const w = st.wheels[wid];
        before = { kind: 'wheel', wheel: wid, period: w?.period ?? 0, phase: w?.phase ?? 0, running: w?.running ?? false };
        if (w) {
          if (a.type === 'tune') noop = w.period === a.period && w.phase === a.phase;
          else if (a.type === 'start') noop = w.running;
          else if (a.type === 'stop') noop = !w.running;
        }
        if (noop) {
          // 같은 박에 같은 바퀴를 건드리는 다른 받아들여진 행동이 있으면(박 끝 적용 순서가 결과를 바꿀 수 있음) 시험한다
          const clash = plan.entries.some(
            (x, j) => j !== i && effective(j) && x.beat === e.beat && wheelTarget(x.action) === wid && accepted(reports[x.beat - 1], x.actor, x.action.type),
          );
          if (clash) noop = false;
        }
      } else {
        const id = a.type === 'shift' ? a.actuator : a.type === 'install' ? a.tool : a.type === 'attach' ? a.actuator : '';
        const cur = st.actuators[id];
        before = { kind: 'actuator', actuator: id, cell: cur ? { r: cur.cell.r, c: cur.cell.c } : null };
      }
      out.push({ entryIndex: i, beat: e.beat, actor: e.actor, action: a, noop, tested: false, fixes: noop ? false : null, before });
    });
    return out;
  };
}

/**
 * 10단계 [J3]: 역할 필수 박 집합(R-6.1 — n mod period ∈ residues)의 최소 주기 d: 그 집합이 d 박마다 되풀이되는 가장 작은 d(period 의 약수).
 * 종합 무대: 턱 4(n ≡ 0) · 꼬리 2(홀수 박 — period 2, residues [1]) · 날개 4(n ≡ 2,3).
 */
export function requiredMinPeriod(role: Pick<RoleSpec, 'required'>): number {
  const P = Math.max(1, Math.floor(role.required.period));
  const res = new Set(role.required.residues.map((r) => ((r % P) + P) % P));
  for (let d = 1; d <= P; d++) {
    if (P % d) continue;
    let ok = true;
    for (let r = 0; r < P && ok; r++) ok = res.has(r) === res.has((r + d) % P);
    if (ok) return d;
  }
  return P;
}

/**
 * 10단계 [J3]: 조정 값 바꾸기의 주기 시험 순서(원리).
 *  1) 대상 역할 필수 박 집합의 최소 주기 d 의 배수인 허용 주기 — 바퀴 카운터 c = (n + 위상) mod P(R-6.2)로 되풀이되는 못 발화·캠 자세(R-6.3)가
 *     '필수 박에만 움직이고 빈 박엔 멈춤'(R-4.4·R-7.4b)과 같아질 수 있는 것은 d | P 일 때뿐이다(P 박 주기 집합이 d 박 주기 집합과 같으려면 d 가 P 를 나눠야 함).
 *     d 의 배수가 아닌 주기는 어떤 위상으로도 어느 필수 박을 놓치거나 빈 박에 움직여, 그 박의 교대·큐가 맞아도 뒤에 큐·걸쇠 유지 실패가 남는다(X74: 턱 주기 2).
 *  2) 나머지 허용 주기.
 *  각 무리 안에서는 지금 주기 먼저(같은 주기에서 위상만 틀리는 실수가 가장 흔함 — 9단계 순서), 그다음 level.wheels[].allowedPeriods 순.
 * roleId 가 없거나 역할을 모르면 9단계 순서(지금 주기 → allowedPeriods 순).
 */
export function tunePeriodOrder(level: LevelData, wheelId: SourceId, current: number, roleId: RoleId | null): number[] {
  const ix = levelIndex(level);
  const allowed = ix.wheel.get(wheelId)?.allowedPeriods ?? [];
  const all = [current, ...allowed.filter((P) => P !== current)];
  const role = roleId ? ix.role.get(roleId) : undefined;
  if (!role) return all;
  const d = requiredMinPeriod(role);
  return [...all.filter((P) => P % d === 0), ...all.filter((P) => P % d !== 0)];
}

/**
 * 9단계: 계획 항목 하나의 값 바꾸기 가정 시험 값(blameRoleCue culpritChange·blameHandover 공통, 시험 순서대로).
 *  - 조정: 주기는 tunePeriodOrder(10단계 [J3] — 대상 역할 필수 박 최소 주기의 배수 먼저, 각 무리에서 지금 주기 먼저), 주기마다 위상 0..주기−1 오름차순.
 *    지금 값과, 그 박 시작 상태의 값(= 빼기와 같은 결과)은 뺀다.
 *  - 설치·옮기기: 그 배우가 그 박 시작 상태에서 그 도구를 놓을(옮길) 수 있는 다른 칸(legalActions) — 지금 칸에서 가까운 순(행·열 차 합, 레일·열 순).
 *  - 그 밖(정지·가동·연결): 없음.
 */
function valueVariants(level: LevelData, states: readonly SimState[], c: BlameStepCandidate, roleId: RoleId | null = null): Array<{ action: Action; change: HandoverChange }> {
  const a = c.action;
  const out: Array<{ action: Action; change: HandoverChange }> = [];
  if (a.type === 'tune') {
    const bf = c.before.kind === 'wheel' ? c.before : null;
    const same = (P: number, p: number) => (P === a.period && p === a.phase) || (!!bf && P === bf.period && p === bf.phase);
    const periods = tunePeriodOrder(level, a.wheel, a.period, roleId);
    for (const P of periods)
      for (let p = 0; p < P; p++) if (!same(P, p)) out.push({ action: { ...a, period: P, phase: p }, change: { kind: 'tune', period: P, phase: p } });
  } else if (a.type === 'install' || a.type === 'shift') {
    const st = states[c.beat - 1];
    if (!st) return out;
    const legal = legalActions(level, st, c.actor, c.beat);
    const cells =
      a.type === 'install'
        ? legal.filter((x): x is Extract<Action, { type: 'install' }> => x.type === 'install' && x.tool === a.tool).map((x) => x.cell)
        : legal.filter((x): x is Extract<Action, { type: 'shift' }> => x.type === 'shift' && x.actuator === a.actuator).map((x) => x.cell);
    for (const cell of nearCells(cells.filter((x) => !(x.r === a.cell.r && x.c === a.cell.c)), a.cell))
      out.push({ action: { ...a, cell }, change: a.type === 'install' ? { kind: 'install', cell } : { kind: 'shift', cell } });
  }
  return out;
}

/** 값 바꾸기 칸 정렬: 지금 칸에서 가까운 순(행·열 차 합, 레일·열 순) */
function nearCells(cells: CellRef[], from: CellRef): CellRef[] {
  return cells
    .map((c) => ({ r: c.r, c: c.c }))
    .sort((u, v) => Math.abs(u.r - from.r) + Math.abs(u.c - from.c) - (Math.abs(v.r - from.r) + Math.abs(v.c - from.c)) || u.r - v.r || u.c - v.c);
}

/** 원래 진행 상태의 mechKey(지연 계산 캐시) */
function origKeys(states: readonly SimState[]): (n: number) => string | null {
  const cache = new Map<number, string>();
  return (n) => {
    const s = states[n];
    if (!s) return null;
    let k = cache.get(n);
    if (k === undefined) cache.set(n, (k = mechKey(s)));
    return k;
  };
}

// ───────────── 8단계 보완: 계획 편집 반사실·교대 보존 검사(B1·B2) ─────────────

/** 반사실 편집: (박, 배우) 항목 빼기(drop)와 그 자리에 행동 넣기·바꾸기(put — 같은 키면 put 이 이김) */
interface PlanEdit {
  drop: ReadonlyArray<{ beat: number; actor: ActorId }>;
  put: ReadonlyArray<{ beat: number; actor: ActorId; action: Action }>;
}

const editFirst = (e: PlanEdit): number => Math.min(...e.drop.map((x) => x.beat), ...e.put.map((x) => x.beat));
const editLast = (e: PlanEdit): number => Math.max(...e.drop.map((x) => x.beat), ...e.put.map((x) => x.beat));

function editedActs(idx: Map<number, BeatActions>, e: PlanEdit, n: number): BeatActions {
  let acts: BeatActions = idx.get(n) ?? {};
  const d = e.drop.filter((x) => x.beat === n);
  const p = e.put.filter((x) => x.beat === n);
  if (!d.length && !p.length) return acts;
  acts = { ...acts };
  for (const x of d) delete acts[x.actor];
  for (const x of p) acts[x.actor] = x.action;
  return acts;
}

/** 편집의 넣은 행동이 모두 받아들여졌는가(그 박 보고서) */
function putsAccepted(e: PlanEdit, n: number, rep: BeatReport): boolean {
  return e.put.every((x) => x.beat !== n || accepted(rep, x.actor, x.action.type));
}

// ───────────── 10단계 [J1]·[J4]: 편집 처방 판정 진행 확인기 ─────────────

/** 지목 대상 자신의 실패(그 실패가 Fp 박에 다시 나면 동반 실패가 아니라 잔여 — 예: 교대 실패 지목이면 그 배우의 막차 놓침) */
type OwnFail = (f: Pick<FailRecord, 'reason' | 'roleId' | 'actorId'>) => boolean;
type FailLike = Pick<FailRecord, 'reason' | 'roleId' | 'actorId'>;

/** 판정 진행 확인 한 번의 결과 */
interface VerifyRun {
  /** 넣은·바꾼 행동이 받아들여지지 않음(편집 불성립) */
  invalid: boolean;
  /** (iii) 편집 첫 박..목표 박(≤ Fp)의 첫 새 실패 */
  failure: { beat: number; reason: FailReason } | null;
  /** (iv) 목표 박 뒤 Fp 까지 첫 새 실패 박에 의심 한도 실패 + 원래보다 높은 의심 */
  raised: { beat: number; suspicion: number; orig: number } | null;
  /** 목표 박 뒤 Fp 까지 처음 난 실패(raised 아님). 새 실패가 없고 Fp 동반 실패만 있으면 coFailure = true */
  residual: HandoverResidual | null;
  coFailures: CoFailure[];
  /** 예산 때문에 Fp 까지 잇지 못함((iv)·residual 미확인) */
  cut: boolean;
  /** 판정 진행 박 수 */
  beats: number;
}

interface Verifier {
  /**
   * 패널 실패 박 Fp = untilBeat 이하에서 원래 판정의 첫 실패 박(없으면 untilBeat). 실패 패널은 첫 실패 박까지의 보고서를 넘기므로 Fp = 패널 박이고,
   * 끝까지 시뮬레이션한 결과를 넘긴 호출(테스트)에서도 '원래 처음 실패한 박'이 패널 박이다. 그 앞 박의 실패는 모두 새 실패(원래는 실패가 없던 박).
   */
  Fp: number;
  /** n 박 실패 목록을 새 실패(fresh)와 동반 실패(co — n = Fp 이고 원래 Fp 박에 같은 사유·역할·배우가 있으며 own 이 아님)로 나눔 */
  split: (n: number, fl: readonly FailLike[], own: OwnFail) => { fresh: FailLike[]; co: FailLike[] };
  /**
   * 편집 e 를 넣은 계획을 편집 첫 박 b 부터 Fp 까지 판정 진행(judge=true, 시작 의심 = 원래 판정 보고서 suspicionAfter(b − 1), Fp 가 인사 판정 박이면
   * 인사 누적도 보고서에서 다시 쌓음)해 (iii)·(iv)·잔여·동반 실패를 본다. 목표 박 target 까지(≤ Fp)는 실패에서 멈추고, 그 뒤는 첫 실패(새 실패 또는
   * Fp 동반 실패)에서 멈춘다. 마지막 편집 박 뒤 원래 진행과 상태가 같아지면(의심·인사 누적 제외) 남은 박은 원래 보고서와 의심 차이로 계산한다.
   * 예산: 목표 박까지((min(target, Fp) − b + 1) × judged)는 미리 확인해 모자라면 null(확인 못 함). 그 뒤는 박마다 쓰고 모자라면 cut.
   */
  run: (e: PlanEdit, target: number, m: Meter, own: OwnFail) => VerifyRun | null;
}

/** 10단계 [J1]·[J4]: 편집 처방의 (iii)·(iv) 판정 진행 확인기(같은 계획·원래 판정 sim, 패널 상한 untilBeat) */
function makeVerifier(level: LevelData, sim: BlameSim, idx: Map<number, BeatActions>, untilBeat: number): Verifier {
  const reports = sim.reports;
  const states = sim.states;
  const until = Math.max(0, Math.min(untilBeat, reports.length, states.length - 1, level.totalBeats));
  let Fp = until;
  for (let n = 1; n <= until; n++) {
    if (reports[n - 1]!.failures.length) {
      Fp = n;
      break;
    }
  }
  const limitS = level.suspicionLimit;
  const origSusp = (n: number) => (n >= 1 ? reports[n - 1]?.suspicionAfter ?? 0 : 0);
  const origKeyAt = origKeys(states);
  const needBow = !!level.bow && Fp === level.totalBeats;
  const sameFail = (a: FailLike, b: FailLike) => a.reason === b.reason && (a.roleId ?? null) === (b.roleId ?? null) && (a.actorId ?? null) === (b.actorId ?? null);
  const origAtFp = Fp >= 1 ? reports[Fp - 1]?.failures ?? [] : [];
  const split = (n: number, fl: readonly FailLike[], own: OwnFail) => {
    const fresh: FailLike[] = [];
    const co: FailLike[] = [];
    for (const f of fl) {
      if (n === Fp && !own(f) && origAtFp.some((o) => sameFail(o, f))) co.push(f);
      else fresh.push(f);
    }
    return { fresh, co };
  };
  const coOf = (n: number, fl: readonly FailLike[]): CoFailure[] =>
    fl.map((f) => ({ beat: n, reason: f.reason, ...(f.roleId ? { roleId: f.roleId } : {}), ...(f.actorId ? { actorId: f.actorId } : {}) }));
  const residualOf = (n: number, f: FailLike, coFailure: boolean): HandoverResidual => ({
    beat: n,
    reason: f.reason,
    ...(f.roleId ? { roleId: f.roleId } : {}),
    ...(f.actorId ? { actorId: f.actorId } : {}),
    ...(coFailure ? { coFailure: true } : {}),
  });
  const run = (e: PlanEdit, target: number, m: Meter, own: OwnFail): VerifyRun | null => {
    const b = editFirst(e);
    const base = (): VerifyRun => ({ invalid: false, failure: null, raised: null, residual: null, coFailures: [], cut: false, beats: 0 });
    if (!Number.isInteger(b) || b < 1 || !states[b - 1]) return null;
    if (b > Fp) return base();
    const last = Math.min(Math.max(target, b), Fp);
    if (!m.can((last - b + 1) * W_J)) {
      m.miss();
      return null;
    }
    const out = base();
    /** n 박 실패 처리: 멈출 결과면 out 을 채워 true */
    const judgeAt = (n: number, fl: readonly FailLike[], susp: number): boolean => {
      if (!fl.length) return false;
      const { fresh, co } = split(n, fl, own);
      out.coFailures.push(...coOf(n, co));
      if (n <= target) {
        if (fresh.length) {
          out.failure = { beat: n, reason: fresh[0]!.reason };
          return true;
        }
        return false; // 목표 박이 Fp 이고 동반 실패뿐 — 목표는 따로 본다
      }
      if (fresh.length) {
        if (fresh.some((f) => f.reason === 'SUSPICION') && susp > origSusp(n)) out.raised = { beat: n, suspicion: susp, orig: origSusp(n) };
        else out.residual = residualOf(n, fresh[0]!, false);
        return true;
      }
      out.residual = residualOf(n, co[0]!, true);
      return true;
    };
    let state: SimState = { ...states[b - 1]!, suspicion: origSusp(b - 1) };
    if (needBow) state = { ...state, bowTrack: replayBowTrack(reports, b - 1) };
    const lastEdit = editLast(e);
    for (let n = b; n <= Fp; n++) {
      if (n <= last) m.take(W_J);
      else if (!m.take(W_J)) {
        out.cut = true;
        return out;
      }
      out.beats++;
      const { state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: true });
      if (!putsAccepted(e, n, report)) return { ...base(), invalid: true, beats: out.beats };
      if (judgeAt(n, report.failures, report.suspicionAfter)) return out;
      if (n >= lastEdit && n < Fp && !needBow) {
        const ok = origKeyAt(n);
        if (ok !== null && ok === mechKey(s)) {
          // 원래 진행과 합류: 남은 박의 부위 큐·교대·퇴장 결과는 원래와 같고 의심만 (반사실 − 원래) 만큼 다르다 — 의심 한도 실패는 다시 셈
          let prev = s.suspicion;
          for (let k = n + 1; k <= Fp; k++) {
            const cfS = s.suspicion + origSusp(k) - origSusp(n);
            const fl: FailLike[] = reports[k - 1]!.failures.filter((f) => f.reason !== 'SUSPICION');
            if (prev < limitS && cfS >= limitS) fl.push({ reason: 'SUSPICION' });
            prev = cfS;
            if (judgeAt(k, fl, cfS)) return out;
          }
          return out;
        }
      }
      state = s;
    }
    return out;
  };
  return { Fp, split, run };
}

/** 10단계 [J3]: 고쳐진 값 후보의 잔여 순위 — 클수록 좋음(잔여 없음 > Fp 동반 실패뿐 > 잔여 박이 늦음). 같으면 먼저 시험한 것 */
const residualRank = (r: { beat: number; coFailure?: boolean } | null): number => (r === null ? Infinity : r.coFailure ? Number.MAX_SAFE_INTEGER : r.beat);

/**
 * 9단계 [H1]: 위상 무관 교대 장치 — 교대 박 T 의 '교대를 맡을 장치'를 바퀴 위상과 무관하게 정한다(순수 도우미, 안내 전용).
 *
 *  - 후보 작동기 = T 박 시작 상태(prev = states[T − 1])에서 신호(못·캠·래치)가 하나라도 걸린 비고정 작동기(R-12.6 장치 마스크와 같은 집합).
 *  - 그중 다음 장면들 중 하나에서라도 그 역할 부위 창에 그림자가 닿는 것(+ 그 작동기에 걸린 못·캠 + 그 동력 바퀴):
 *    (1) 실제 T 박 서브포즈 장면 q0~q3(prev + T 박 계획 행동),
 *    (2) 그 작동기의 동력 바퀴(못·캠이 걸린 바퀴) w 하나만 '가동 중·위상 p'(p = 0..주기−1, 주기는 prev 의 값 — 실제 위상과 같은 p 는 (1)과 같아 건너뜀)로
 *        바꾼 가정 상태의 T 박 서브포즈 장면 q0~q3. 바퀴는 level.wheels 순, 바퀴마다 그 바퀴가 움직이는 후보만 본다.
 *  - 근거: R-6.2 카운터 c = (T + 위상) mod 주기 이므로 위상 0..주기−1 은 T 박에 그 바퀴가 낼 수 있는 카운터 값 전부다. 캠은 profile[c] 의 모든 행,
 *    못은 발화·불발 두 경우(snap 은 0→1→0, toggle 은 직전 자세 p0 에서 반대 끝까지 휩쓸고, 불발은 p0 유지)를 모두 그린다 — 그 장치가 그 자리·그 연결로
 *    맡을 수 있는 자세 전부(상태 주기 전체)다. '교대 전 한 주기 동안의 실제 장면 합집합'은 쓰지 않는다: 그 주기 안에 바퀴가 멈췄거나 방금 가동·설치·옮겼으면
 *    주기를 다 보지 못하고, 교대 판정이 쓰는 T 박 시작 상태(자리·연결·토글 홀짝)가 아닌 과거 자리를 섞기 때문이다.
 *  - 멈춘 바퀴도 '가동 중' 가정으로 본다(R-12.6: 연결됐지만 바퀴가 멈춘 장치도 장치 마스크에 든다 — 가동하면 교대를 맡을 장치).
 *  - 래치만 걸린 작동기는 (1) 로만 본다(래치는 바퀴 위상이 아니라 큐·카운터 0 에 한 번 발화).
 */
export function phaseFreeHandoverDevices(level: LevelData, plan: Plan, states: readonly SimState[], roleId: RoleId, beat: number): BlameDevices {
  return phaseFreeDevices(level, plan, states[beat - 1], roleId, beat, new Meter());
}

const EMPTY_DEVICES: BlameDevices = { actuators: [], signals: [], wheels: [] };

function phaseFreeDevices(level: LevelData, plan: Plan, prev: SimState | undefined, roleId: RoleId, T: number, m: Meter): BlameDevices {
  const ix = levelIndex(level);
  const role = ix.role.get(roleId);
  if (!role || !prev || !Number.isInteger(T) || T < 1) return { ...EMPTY_DEVICES };
  const cand = new Set<ToolId>();
  for (const id of linkedActuators(prev)) {
    const a = prev.actuators[id];
    if (a && !a.fixed) cand.add(id);
  }
  const found = new Set<ToolId>();
  const acts = actionsForBeat(plan, T);
  const look = (st: SimState, keep: (id: ToolId) => boolean): void => {
    // 확인에 꼭 필요한 계산이라 남은 예산과 무관하게 센다(역할 하나에 장면 최대 1 + 바퀴 주기 합 — 종합 무대 ≤ 13개 ≈ 0.4)
    m.spendForced(W_SC, 'scene');
    const rb = resolveBeat(level, st, acts, T);
    inWindow(level, ALL_Q.map((q) => sceneFromResolved(level, rb, q)), role.partId, st, found, (id) => cand.has(id) && !found.has(id) && keep(id));
  };
  look(prev, () => true);
  const powered = new Map<SourceId, Set<ToolId>>();
  for (const sg of Object.values(prev.signals)) {
    if (sg.type === 'latch' || !cand.has(sg.actuatorId) || !ix.wheel.has(sg.sourceId) || !prev.wheels[sg.sourceId]) continue;
    const set = powered.get(sg.sourceId) ?? new Set<ToolId>();
    set.add(sg.actuatorId);
    powered.set(sg.sourceId, set);
  }
  for (const w of level.wheels) {
    const ids = powered.get(w.id);
    const ws = prev.wheels[w.id];
    if (!ids || !ws || ws.period < 1) continue;
    const left = () => [...ids].some((id) => !found.has(id));
    for (let p = 0; p < ws.period && left(); p++) {
      if (ws.running && p === ws.phase) continue;
      const alt: SimState = { ...prev, wheels: { ...prev.wheels, [w.id]: { ...ws, phase: p, running: true } } };
      look(alt, (id) => ids.has(id));
    }
  }
  return devicesOf(level, prev, found);
}

/**
 * 교대 보존 검사(8단계 보완 B1 + 9단계 [H1]): 반사실 처방이 '의심만 줄이고(또는 다른 부위만 고치고) 역할 넘기기를 망가뜨리는' 것이 되지 않게 한다.
 *  - 판정된 교대 시도 = 계획의 유효 교대 예약 중 원래 진행에서 교대 판정(HandoverCheck)이 나온 박. 역할 = 그 박 시작에 예약한 배우가 쥔 역할.
 *  - 편집 첫 박 b 에 대해, b 이하에서 이미 교대에 성공한 역할은 보지 않는다(편집은 박 끝에 적용되므로 b 박 교대에도 영향 없음).
 *  - 남은 역할(대기 중 — 아직 교대 안 했거나 원래 실패한 역할)마다 T = b 뒤 첫 성공 시도 박(없으면 b 뒤 첫 판정 시도 박),
 *    그 교대 장치 G = phaseFreeDevices(T) — [H1] 위상 무관(그 장치의 바퀴 위상 0..주기−1 가정 장면까지 보아 부위 창에 닿는 연결 작동기 + 그 못·캠·바퀴).
 *    8단계에는 실제 T 박 장면만 보아, 위상이 틀려 T 박에 창 밖에 있는 장치는 G 에서 빠져 보호가 꺼졌다(R144·R155·R31).
 *  - 요구: (a) 원래 T 에서 성공했으면 반사실도 T 이하에서 성공해야 하고, (b)(opts.touched, 기본 켬) 원래 실패했어도 편집이 G 에 닿으면
 *    (설치·옮기기·연결·조정·가동·정지 대상) 반사실이 T 이하에서 성공해야 한다 — 교대를 앞둔 장치를 건드려 다른 것만 고치고 교대는 여전히 안 되면
 *    그 역할은 결국 막힌다(MISSED_BUS). opts.exclude 역할은 보지 않는다(호출한 함수가 그 역할 교대를 따로 확인).
 *  - 판정 없이(judge=false — 교대 판정은 판정 여부와 무관하게 늘 계산됨) 편집 첫 박부터 가장 늦은 T 까지 진행. 모든 요구가 채워지면 일찍 멈추고,
 *    편집 뒤 원래 진행과 상태가 같아지면(의심·인사 누적 제외) 남은 역할은 원래 결과를 따른다.
 *  - 9단계 보완: 대기 역할의 교대 장치 G(위상 가정 장면 — 예산을 씀)는 (b) 를 볼 때만 계산한다(지연). (a) 만 요구되는 역할(원래 성공)·제외 역할·
 *    opts.touched = false 이면 장면을 그리지 않는다. opts.pre(호출한 쪽이 같은 편집을 이미 진행한 박)는 다시 진행하지 않는다 — 결과는 같고 예산만 덜 쓴다.
 *  - 예산: 진행 1박 = structural. 최대 진행 길이가 남은 예산을 넘으면 진행하지 않고 null(확인 못 함).
 */
interface GuardResult {
  /** 넣은 행동이 받아들여지지 않아 편집 자체가 성립하지 않음 */
  invalid: boolean;
  breaks: RoleBeat | null;
  /** 원래 실패하던 교대가 반사실에서 성공한 역할(요구된 것만) */
  secured: RoleBeat[];
  beats: number;
}

interface GuardCheckOptions {
  /** 진행 박 수 상한(기본 없음 — blameSuspicion maxProbeBeats 의 남은 양) */
  maxBeats?: number;
  /** 이 역할은 요구하지 않는다(호출한 함수가 그 역할 교대를 따로 확인) */
  exclude?: RoleId;
  /** (b) 원래 실패하던 교대라도 편집이 그 교대 장치에 닿으면 성공을 요구(기본 true) */
  touched?: boolean;
  /**
   * 9단계 보완: 호출한 쪽이 같은 편집을 같은 시작 상태(states[편집 첫 박 − 1])부터 이미 판정 없이 진행한 결과(pre[i] = 편집 첫 박 + i 박의 상태·보고서).
   * 그 박들은 다시 진행하지 않고(예산도 쓰지 않음) 그대로 쓴다 — 결과는 같다(결정적 stepBeat).
   */
  pre?: ReadonlyArray<{ state: SimState; report: BeatReport }>;
}

interface HandoverGuard {
  /** 역할별 판정된 교대 시도 박(오름차순) */
  attempts: Map<RoleId, number[]>;
  origOk: (roleId: RoleId, beat: number) => boolean;
  /** 위상 무관 교대 장치(H1) */
  devices: (roleId: RoleId, beat: number) => DeviceSets;
  /** b 이후 편집에 요구되는 역할(T·원래 성공 여부·교대 장치) */
  pending: (b: number) => Array<{ roleId: RoleId; T: number; ok: boolean; dev: DeviceSets }>;
  check: (e: PlanEdit, touches: (d: DeviceSets) => boolean, m: Meter, opts?: GuardCheckOptions) => GuardResult | null;
}

function handoverGuard(level: LevelData, plan: Plan, sim: BlameSim, idx: Map<number, BeatActions>, meter: Meter): HandoverGuard {
  const reports = sim.reports;
  const states = sim.states;
  const origAt = new Map<number, BeatReport | null>();
  /** 원래 진행의 n 박 보고서(판정 보고서가 없으면 구조 states 에서 그 박만 다시 진행 — 교대 판정만 쓴다) */
  const origReport = (n: number): BeatReport | null => {
    if (n >= 1 && n <= reports.length) return reports[n - 1]!;
    if (origAt.has(n)) return origAt.get(n)!;
    const prev = states[n - 1];
    let r: BeatReport | null = null;
    if (prev && n >= 1 && n <= level.totalBeats) {
      meter.spendForced(W_S);
      r = stepBeat(level, prev, idx.get(n) ?? {}, { judge: false }).report;
    }
    origAt.set(n, r);
    return r;
  };
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  const attempts = new Map<RoleId, number[]>();
  plan.entries.forEach((e, i) => {
    if (lastIdx.get(keyOf(e.beat, e.actor)) !== i || e.action?.type !== 'handover' || !Number.isInteger(e.beat) || e.beat < 1) return;
    const roleId = states[e.beat - 1]?.actors[e.actor]?.boundRole ?? null;
    if (!roleId) return;
    const rep = origReport(e.beat);
    if (!rep || !rep.handovers.some((h) => h.roleId === roleId)) return; // 판정되지 않은(거부된) 시도
    const list = attempts.get(roleId) ?? [];
    if (!list.includes(e.beat)) list.push(e.beat);
    attempts.set(roleId, list.sort((a, b) => a - b));
  });
  const okMemo = new Map<string, boolean>();
  const origOk = (roleId: RoleId, n: number): boolean => {
    const k = `${roleId}|${n}`;
    let v = okMemo.get(k);
    if (v === undefined) okMemo.set(k, (v = !!origReport(n)?.handovers.some((h) => h.roleId === roleId && h.ok)));
    return v;
  };
  const devMemo = new Map<string, DeviceSets>();
  const devices = (roleId: RoleId, n: number): DeviceSets => {
    const k = `${roleId}|${n}`;
    let d = devMemo.get(k);
    if (!d) devMemo.set(k, (d = setsOf(phaseFreeDevices(level, plan, states[n - 1], roleId, n, meter))));
    return d;
  };
  const pending = (b: number) => {
    const out: Array<{ roleId: RoleId; T: number; ok: boolean; dev: DeviceSets }> = [];
    for (const role of level.roles) {
      const at = attempts.get(role.id);
      if (!at || at.some((n) => n <= b && origOk(role.id, n))) continue;
      const later = at.filter((n) => n > b);
      if (!later.length) continue;
      const T = later.find((n) => origOk(role.id, n)) ?? later[0]!;
      const roleId = role.id;
      // 9단계 보완: 교대 장치(위상 가정 장면 — 예산을 씀)는 쓸 때만 계산한다(지연 — check 의 (a) 만 요구되는 역할은 장치를 보지 않음)
      out.push({
        roleId,
        T,
        ok: origOk(roleId, T),
        get dev() {
          return devices(roleId, T);
        },
      });
    }
    return out;
  };
  const origKeyAt = origKeys(states);
  const check = (e: PlanEdit, touches: (d: DeviceSets) => boolean, m: Meter, opts?: GuardCheckOptions): GuardResult | null => {
    const b = editFirst(e);
    const last = editLast(e);
    const wantTouched = opts?.touched !== false;
    const need = pending(b).filter((x) => x.roleId !== opts?.exclude && (x.ok || (wantTouched && touches(x.dev))));
    let beats = 0;
    // 넣은 행동은 받아들여져야 편집이 성립한다 — 요구된 역할이 없어도 넣은 박까지는 진행해 확인
    const until = Math.max(e.put.length ? Math.max(...e.put.map((x) => x.beat)) : b - 1, ...need.map((x) => x.T));
    if (until < b) return { invalid: false, breaks: null, secured: [], beats: 0 };
    const pre = opts?.pre ?? [];
    const fresh = Math.max(0, until - b + 1 - pre.length);
    if (fresh > (opts?.maxBeats ?? Infinity)) return null;
    if (!m.can(fresh * W_S)) {
      m.miss();
      return null;
    }
    const done = new Set<RoleId>();
    const secured: RoleBeat[] = [];
    let state = states[b - 1]!;
    for (let n = b; n <= until; n++) {
      const got = pre[n - b];
      let s: SimState;
      let report: BeatReport;
      if (got) ({ state: s, report } = got);
      else {
        m.take(W_S);
        ({ state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: false }));
        beats++;
      }
      if (!putsAccepted(e, n, report)) return { invalid: true, breaks: null, secured: [], beats };
      for (const x of need) {
        if (done.has(x.roleId) || n > x.T) continue;
        if (report.handovers.some((h) => h.roleId === x.roleId && h.ok)) {
          done.add(x.roleId);
          if (!x.ok) secured.push({ roleId: x.roleId, beat: n });
        } else if (n === x.T) return { invalid: false, breaks: { roleId: x.roleId, beat: x.T }, secured: [], beats };
      }
      const putLeft = e.put.some((x) => x.beat > n);
      if (!putLeft && need.every((x) => done.has(x.roleId))) break;
      if (n >= last && n < until && !putLeft) {
        const ok = origKeyAt(n);
        if (ok !== null && ok === mechKey(s)) {
          // 원래 진행과 합류 — 남은 역할은 원래 결과(T 가 첫 성공 시도이거나, 성공이 없으면 첫 판정 시도)
          const miss = need.find((x) => !done.has(x.roleId) && !x.ok);
          if (miss) return { invalid: false, breaks: { roleId: miss.roleId, beat: miss.T }, secured: [], beats };
          break;
        }
      }
      state = s;
    }
    secured.sort((x, y) => x.beat - y.beat);
    return { invalid: false, breaks: null, secured, beats };
  };
  return { attempts, origOk, devices, pending, check };
}

/**
 * 반사실 지목: 그 역할의 교대 뒤 부위 큐 실패를 일으킨 계획 행동 하나를 찾는다(안내 전용 — 판정 값·규칙을 바꾸지 않음).
 *
 * 정의(7단계 계약 + 8단계 확장, R-12.14):
 *  - H = sim 에서 그 역할의 (가장 최근) 성공한 교대 박(HandoverCheck.ok, ≤ untilBeat).
 *    [8단계 G2] 사전 설치 역할(처음부터 아무 배우도 쥐지 않은 역할 — 리허설 2 턱)은 H = 0(레벨 시작)으로 본다. 그 밖에 교대가 없으면 null.
 *  - F = H 뒤(박 > H, ≤ untilBeat) 그 역할 부위 큐(cueChecks 중 그 역할의 'required'·'hold' 항목)가 처음 실패한 박. 없으면 null.
 *    failKind = 그 큐의 종류('required' | 'hold').
 *  - 대상 장치 D = H 박 시작 상태(states[H − 1])에서 장치 마스크에 든 연결 작동기(비고정, 신호 ≥ 1, H 박 지정 서브포즈 장면에서
 *    부위 창에 그림자가 닿음 — R-5.8·R-12.6) + 그 작동기에 걸린 신호 도구(못·캠) + 그 동력 바퀴.
 *    H = 0 이면 states[0] 의 연결 작동기 중 0박 정지 장면 또는 1박 지정 서브포즈 장면에서 부위 창에 닿는 것(+ 신호·바퀴).
 *  - [8단계 G1] 침입 장치 X = F 박 판정 장면(states[F − 1] + F 박 행동, 필수 큐면 지정 서브포즈, 걸쇠 유지면 q0~q3)에서 그 역할 부위 창에
 *    그림자가 닿는 비고정 작동기 중 D 에 없는 것(연결 여부·설치한 배우 무관, 큰 우산 포함) + 그 작동기에 걸린 신호 도구 + 그 동력 바퀴
 *    (D 의 바퀴는 X 에 다시 넣지 않음).
 *  - 후보 = 계획에서 받아들여진(그 박 보고서에서 거부되지 않은) 유효 항목((박, 배우) 키의 마지막) 중 박 < F 이고 종류가
 *    stop·start·tune·shift·install·attach 이며 대상이 D ∪ X 에 닿는 것(tune/start/stop = 바퀴, shift = 작동기, install = 설치 도구,
 *    attach = 작동기 또는 동력원). via = D 에 닿으면 'device', X 에만 닿으면 'intruder'.
 *    배열 순서: 박 내림차순, 같은 박이면 계획 순서(entryIndex 오름차순).
 *  - noop: 그 박 시작 상태(states[박 − 1])의 주기·위상과 같은 tune, 이미 가동 중인 바퀴의 start, 이미 멈춘 바퀴의 stop
 *    (같은 박에 같은 바퀴를 건드리는 다른 받아들여진 행동이 있으면 noop 으로 보지 않음). 시뮬레이션하지 않고 fixes = false.
 *  - 반사실 검사: 후보의 (박, 배우) 항목을 뺀 계획(그 배우는 그 박 대기)으로 sim.states[후보 박 − 1] 부터 F 박까지 stepBeat 로
 *    다시 진행한다(결정적이므로 그 앞 상태는 같다 — 처음부터 돌리지 않음. 교대 뒤 박은 judge=true).
 *    '고쳐짐' = 그 역할의 교대가 여전히 성공하고(박이 바뀌어도 됨, F 이하. H = 0 이면 교대 불필요) 그 새 교대 박 뒤 F 박까지 그 역할 부위 큐가 모두 통과.
 *    다시 진행한 상태가 원래 상태와 같아지면(의심·인사 누적 제외) 그 뒤는 원래와 같으므로 F 에서 실패 — 일찍 '안 고쳐짐'.
 *  - 시험 순서·한도: 배열 순서대로(최근 후보부터) 시험해 첫 '고쳐짐' = culprit(그 뒤 후보는 시험하지 않음 — fixes = null).
 *    opts.maxSims(기본 8)까지, opts.maxSimBeats(기본 없음, 진행 박 수 예산 — 시험마다 최대 길이 F − 박 + 1)까지만 시험한다.
 *    [8단계 G1] 침입 후보 몫: D 후보를 시험하면 아직 시험하지 않은 비 noop 침입 후보(그 D 후보 뒤, 최근 것부터 최대 2개)를 위한 시도 수·
 *    진행 박이 남지 않게 되는 경우 그 D 후보는 건너뛴다 — 한도 안에서 최근 침입 후보 2개는 반드시 시험된다. 다 써도 없으면 culprit = null·exhausted = true.
 *  - culprit 이 없고 시도 수가 남으면 보조로 culpritGroup(시험한 후보 + 그 뒤 같은 값 noop 재진술을 함께 뺌)을 찾는다.
 *    [8단계 G3] 재진술에는 F 뒤(F ≤ 박 < untilBeat)의 같은 값 noop 재진술도 넣는다(묶음 시험 자체는 F 까지).
 *  - [8단계 G3] residual: culprit(없으면 culpritGroup)을 뺀 반사실 진행을 F 에서 멈추지 않고 untilBeat(기본 sim 끝)까지 이어 가
 *    그 역할 부위 큐가 처음 다시 실패한 박·종류. 원래 진행과 상태가 같아지면 그 뒤 원래 보고서에서 찾는다. 없으면 null.
 *  - 성능: 교대 전 박은 judge=false 로 진행, 교대 예약이 더 없는데 교대가 안 됐거나 원래 상태와 합류하면 일찍 멈춘다(답은 같음).
 *  - [9단계 H1] 교대 보존 검사: '고쳐짐'이 나온 후보(묶음 포함)는 교대 보존 검사(handoverGuard — blameSuspicion 과 같은 검사, 대상 역할 제외)를
 *    통과해야 culprit 이다. 그 후보를 뺀 반사실이 (a) 원래 성공하던 다른 역할 교대를 잃거나 (b) 원래 실패하던 다른 역할의 (위상 무관) 교대 장치에
 *    닿고도 그 교대를 성립시키지 못하면 fixes = false·breaks = {역할, 교대 박}(원인으로 가리키지 않음 — 다음 후보로).
 *  - [9단계 H5] 값 바꾸기 가정 시험(culpritChange): culprit 도 culpritGroup 도 없으면(opts.changes !== false) 후보 순서대로 같은 (박, 배우) 항목의 값만 바꾼
 *    반사실(조정 = 같은 주기 다른 위상 오름차순 → 다른 허용 주기, 설치·옮기기 = 그 배우가 놓을 수 있는 다른 칸 가까운 순 — 그 박 시작 값으로 바꾸기는 빼기와 같아 뺌)을
 *    같은 '고쳐짐' 기준 + 교대 보존 검사로 시험해 처음 고쳐진 것. 빼면 교대까지 깨지는 조정(main-double-yawn 3박 2·0 → 빼면 기본 4·2)도 값으로 짚는다.
 *    시도 수·진행 박·예산은 빼기 시험과 함께 센다. residual·culpritSuspicion 은 culprit(없으면 culpritGroup, 없으면 culpritChange)의 반사실로 셈.
 *  - [9단계 H2] opts.budget(패널 공유 예산): 시험마다 최대 비용(후보 박..F, 교대 전 박 structural·뒤 박 judged)이 남은 예산을 넘으면 그 시험을 하지 않고
 *    exhausted. 교대 보존 검사도 예산 안에서(못 하면 그 후보 fixes = null·exhausted — 단정하지 않음). residual·의심 이어 가기(F 뒤)는 박마다 예산을 쓰고,
 *    모자라면 멈춘다 — residual 을 끝까지 찾지 못했으면 residualExhausted = true(residual = null 은 '없음'이 아니라 '모름'), 의심 셈은 culpritSuspicion = null.
 *
 * sim: 같은 계획의 시뮬레이션. reports 는 판정한 것(judge=true — cueChecks 가 있어야 F 를 찾는다)이어야 하고,
 * states 는 판정 없는 구조 시뮬레이션(judge=false)의 states 여도 된다(의심·인사 누적만 다르고 부위 큐·교대 판정에는 쓰이지 않음).
 */
export function blameRoleCue(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  roleId: RoleId,
  opts?: BlameOptions,
): BlameResult | null {
  const ix = levelIndex(level);
  if (!ix.role.has(roleId)) return null;
  const reports = sim.reports;
  const limit = Math.min(opts?.untilBeat ?? reports.length, reports.length, sim.states.length - 1);
  const maxSims = Math.max(0, Math.floor(opts?.maxSims ?? 8));
  const maxSimBeats = opts?.maxSimBeats ?? Infinity;

  // H: limit 이하에서 그 역할의 성공한 교대(성공은 역할마다 한 번뿐이지만 '가장 최근'으로 찾는다). 사전 설치 역할은 0.
  let H: number | null = preinstalledRole(level, roleId) ? 0 : null;
  for (let n = 1; n <= limit; n++) {
    const rep = reports[n - 1];
    if (rep && rep.handovers.some((h) => h.roleId === roleId && h.ok)) H = n;
  }
  if (H === null) return null;

  // F: H 뒤 그 역할 부위 큐 첫 실패
  let F: number | null = null;
  let failCue: CueCheck | undefined;
  for (let n = H + 1; n <= limit; n++) {
    const rep = reports[n - 1];
    const cc = rep ? roleCueFail(rep, roleId) : undefined;
    if (cc) {
      F = n;
      failCue = cc;
      break;
    }
  }
  if (F === null || !failCue) return null;
  const failKind = cueKind(failCue);

  const devices = handoverDeviceSet(level, plan, sim.states, roleId, H);
  const prevF = sim.states[F - 1];
  if (!devices || !prevF) return null;
  const intruders = intruderSet(level, plan, prevF, roleId, F, failKind, devices);
  const dset = setsOf(devices);
  const xset = setsOf(intruders);

  const build = stepBuilder(plan, sim);
  const cands: BlameCandidate[] = build(1, F, (a) => touchesDevices(a, dset) || touchesDevices(a, xset)).map((c) => ({
    ...c,
    via: touchesDevices(c.action, dset) ? 'device' : 'intruder',
  }));
  cands.sort((x, y) => y.beat - x.beat || x.entryIndex - y.entryIndex);

  const idx = indexPlan(plan);
  const origKeyAt = origKeys(sim.states);
  const meter = new Meter(opts?.budget);
  // 교대는 계획의 'handover' 예약으로만 일어난다 — 마지막 예약 박(≤ F)이 지나도 교대가 없으면 더 볼 것 없음
  let lastAttempt = 0;
  const myAttempts: number[] = [];
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  plan.entries.forEach((e, i) => {
    if (lastIdx.get(keyOf(e.beat, e.actor)) !== i || e.action?.type !== 'handover' || e.beat > F!) return;
    if (e.beat > lastAttempt) lastAttempt = e.beat;
    if (sim.states[e.beat - 1]?.actors[e.actor]?.boundRole === roleId) myAttempts.push(e.beat);
  });
  myAttempts.sort((a, b) => a - b);
  let simBeats = 0;
  let guard: HandoverGuard | null = null;
  const guardOf = () => (guard ??= handoverGuard(level, plan, sim, idx, meter));

  /** 원래 보고서에서 [from, to] 의 그 역할 첫 부위 큐 실패 */
  const origResidual = (from: number, to: number): BlameResidual | null => {
    for (let n = from; n <= to; n++) {
      const rep = reports[n - 1];
      const cc = rep ? roleCueFail(rep, roleId) : undefined;
      if (cc) return { beat: n, kind: cueKind(cc) };
    }
    return null;
  };

  /**
   * 후보(들)를 뺀 계획으로 (가장 이른 후보 박 − 1) 상태부터 F 까지 다시 진행 → 고쳐졌는가. 고쳐졌으면 limit 까지 이어 가 residual 을 찾는다.
   * 교대 전 박은 judge=false 로 진행한다(교대 판정은 판정 여부와 무관하게 늘 계산되고, 부위 큐는 교대 뒤만 보며,
   * judge 가 바꾸는 것은 의심·인사 누적뿐이라 뒤 박의 부위 큐·교대 판정에 영향이 없다) — judge=true 로 끝까지 돌린 것과 같은 답.
   * 원래 진행과 상태가 같아지면 그 뒤도 원래와 같다(빼는 항목 중 그 박 뒤의 것은 원래 계획에서 noop 재진술뿐이라 같은 상태에선 빼도 같음).
   * 예산: F 까지는 호출 전에 최대 비용을 확인했으므로 박마다 쓰기만 하고, F 뒤 이어 가기는 박마다 남은 예산을 확인해 모자라면 멈춘다(cut).
   * 10단계 [J1]: 편집 첫 박부터 판정 진행이면(forceJudge 또는 H < 편집 첫 박 — verified) 같은 진행에서 (iii) 편집 박..F 새 실패 없음과
   * (iv) F 뒤 패널 실패 박 Fp 까지 첫 새 실패가 '의심을 늘린 의심 한도 실패'가 아님을 본다(Fp 박의 같은 박 동반 실패는 새 실패가 아님 — J4).
   * 판정 진행이 아니었으면(교대 전 박을 판정 없이) 호출한 쪽이 고쳐졌을 때 판정 진행으로 다시 확인한다(confirm).
   */
  const wantResidual = opts?.residual !== false;
  const track = !!opts?.trackSuspicion;
  const limitS = level.suspicionLimit;
  const needBow = !!level.bow && limit === level.totalBeats;
  const origSusp = (n: number) => (n >= 1 ? reports[n - 1]?.suspicionAfter ?? 0 : 0);
  // 10단계 [J1]·[J4]: 패널 실패 박 Fp(limit 이하 원래 판정의 첫 실패 박)와 새 실패·동반 실패 가르기. 대상 자신의 실패 = 이 역할 부위 큐 실패(퇴장 뒤 큐).
  // Fp 박 의심 한도 실패가 원래에도 있었으면 동반 실패다 — 의심 패널(trackSuspicion)에서 그것이 고쳐졌는지는 culpritSuspicion(Fp 의심 < 한도)이 따로 본다
  // (그래서 trackSuspicion 유무가 지목·동반 실패를 바꾸지 않는다).
  const verifier = makeVerifier(level, sim, idx, limit);
  const Fp = verifier.Fp;
  const own: OwnFail = (f) => f.reason === 'POST_EXIT_CUE' && f.roleId === roleId;
  const bowAtFp = !!level.bow && Fp === level.totalBeats;
  /** gate: F 에서 고쳐졌을 때 이어 가기 전에 부른 교대 보존 검사 결과 — 'breaks'·'unknown'(예산 부족)이면 fixed = false */
  type CF = {
    fixed: boolean;
    residual: BlameResidual | null;
    susp: { after: number | null; failed: boolean } | null;
    cut: boolean;
    h: number | null;
    gate: 'ok' | 'breaks' | 'unknown' | null;
    breaks: RoleBeat | null;
    /** [J1] 편집 첫 박부터 판정 진행이었나((iii)·(iv) 를 이 진행에서 봄) */
    verified: boolean;
    /** [J1] (iii) 편집 박..F 의 첫 새 실패(있으면 fixed = false) */
    failure: { beat: number; reason: FailReason } | null;
    /** [J1] (iv) F 뒤 Fp 까지 첫 새 실패가 의심을 늘린 의심 한도 실패(있으면 fixed = false) */
    raised: { beat: number; suspicion: number; orig: number } | null;
    /** F 뒤 Fp 까지 처음 난 새 실패(raised 아님 — J3 순위) */
    fresh: { beat: number; reason: FailReason } | null;
    /** [J4] Fp 박 동반 실패 */
    co: CoFailure[];
    /** (iv) 를 Fp(또는 첫 새 실패)까지 다 봄 */
    ivDone: boolean;
  };
  const NOT_FIXED: CF = { fixed: false, residual: null, susp: null, cut: false, h: null, gate: null, breaks: null, verified: false, failure: null, raised: null, fresh: null, co: [], ivDone: false };
  type Gate = () => { ok: boolean; breaks: RoleBeat | null } | null;
  /** 시험 하나의 F 까지 최대 비용: 그 역할의 b 이상 첫 교대 예약(사전 설치·이미 교대면 b) 뒤 박은 판정, 그 앞은 판정 없음 */
  const worstToF = (b: number, forceJudge = false): number => {
    if (forceJudge) return (F! - b + 1) * W_J;
    const j0 = H! < b ? b : Math.max(b, myAttempts.find((x) => x >= b) ?? b);
    return (j0 - b) * W_S + (F! - j0 + 1) * W_J;
  };
  const counterfactual = (removed: readonly BlameStepCandidate[], trackS = false, forceJudge = false, put: PlanEdit['put'] = [], gate?: Gate): CF => {
    const edit: PlanEdit = { drop: removed.map((c) => ({ beat: c.beat, actor: c.actor })), put };
    const b = editFirst(edit);
    // b 부터 판정 진행(H < b, 또는 forceJudge — 교대 전 박도 판정. 교대·역할 큐 결과는 같다) — 시작 상태의 의심은 판정 보고서로 맞춘다
    const jB = forceJudge || H! < b;
    // I-c: 의심을 세려면 b 부터 판정 진행이어야 한다
    const tS = trackS && jB && !needBow;
    let state: SimState = jB ? { ...sim.states[b - 1]!, suspicion: origSusp(b - 1) } : sim.states[b - 1]!;
    if (jB && bowAtFp) state = { ...state, bowTrack: replayBowTrack(reports, b - 1) };
    // b 전에 이미 교대했으면(또는 사전 설치 역할이면) 그 교대는 그대로(같은 상태) — 성공은 역할마다 한 번뿐
    let hNew: number | null = H! < b ? H! : null;
    let residual: BlameResidual | null = null;
    let failed = false;
    let gated: CF['gate'] = null;
    let fresh: CF['fresh'] = null;
    const co: CoFailure[] = [];
    let ivDone = false;
    const NOT = (over: Partial<CF> = {}): CF => ({ ...NOT_FIXED, verified: jB, ...over });
    const done = (fixed: boolean, after: number | null, cut = false): CF => ({
      fixed,
      residual,
      susp: tS ? { after: cut ? null : after, failed } : null,
      cut,
      h: hNew,
      gate: gated,
      breaks: null,
      verified: jB,
      failure: null,
      raised: null,
      fresh,
      co,
      ivDone,
    });
    /** [J1] n 박 실패: (iii) n ≤ F 새 실패면 버림, (iv) F < n ≤ Fp 첫 새 실패가 의심을 늘린 의심 한도 실패면 버림 — 버릴 결과면 CF */
    const judgeFails = (n: number, fl: readonly FailLike[], susp: number): CF | null => {
      if (!jB || ivDone || n > Fp || !fl.length) return null;
      const sp = verifier.split(n, fl, own);
      for (const f of sp.co) co.push({ beat: n, reason: f.reason, ...(f.roleId ? { roleId: f.roleId } : {}), ...(f.actorId ? { actorId: f.actorId } : {}) });
      if (n <= F!) return sp.fresh.length ? NOT({ failure: { beat: n, reason: sp.fresh[0]!.reason } }) : null;
      if (sp.fresh.length) {
        if (sp.fresh.some((f) => f.reason === 'SUSPICION') && susp > origSusp(n)) return NOT({ raised: { beat: n, suspicion: susp, orig: origSusp(n) } });
        fresh = { beat: n, reason: sp.fresh[0]!.reason };
      }
      ivDone = true;
      return null;
    };
    for (let n = b; n <= limit; n++) {
      const judged = forceJudge || hNew !== null;
      if (n <= F!) meter.take(judged ? W_J : W_S);
      else if (!meter.take(judged ? W_J : W_S)) return done(true, null, true);
      const { state: s, report } = stepBeat(level, state, editedActs(idx, edit, n), { judge: judged });
      if (n <= F! && !forceJudge) simBeats++;
      if (!putsAccepted(edit, n, report)) return NOT_FIXED; // 바꾼 값이 받아들여지지 않음 — 편집이 성립하지 않음
      // I-c 의심 셈의 실패(J4 — Fp 박의 동반 실패는 새 실패가 아님)
      if (tS && (n === Fp ? verifier.split(n, report.failures, own).fresh : report.failures).length) failed = true;
      if (report.handovers.some((h) => h.roleId === roleId && h.ok)) hNew = n;
      else if (hNew !== null && !residual) {
        const cc = roleCueFail(report, roleId);
        if (cc) {
          if (n <= F!) return NOT_FIXED;
          residual = { beat: n, kind: cueKind(cc) };
        }
      }
      const jf = judgeFails(n, report.failures, report.suspicionAfter);
      if (jf) return jf;
      if (n >= Fp) ivDone = true;
      if (n <= F!) {
        if (hNew === null && n >= lastAttempt) return NOT_FIXED; // 교대 예약이 더 없음 → 교대 실패
        if (n < F!) {
          const ok = origKeyAt(n);
          if (ok !== null && ok === mechKey(s)) return NOT_FIXED; // 원래 진행과 합류 → F 에서 원래처럼 실패
        }
      }
      if (n === F! && gate) {
        // F 까지 고쳐짐 — residual·의심 이어 가기(예산을 많이 씀)보다 먼저 교대 보존 검사(H1)
        const g = gate();
        if (!g) return { ...NOT_FIXED, gate: 'unknown' };
        if (!g.ok) return { ...NOT_FIXED, gate: 'breaks', breaks: g.breaks };
        gated = 'ok';
      }
      if (n >= F! && !wantResidual && !tS) return done(true, null); // residual 을 찾지 않음 — (iv) 는 F 박까지만(raisedUnchecked)
      // [J1] 편집 첫 박부터 판정 진행이 아니면 F 에서 멈춘다 — 고쳐졌으면 confirm 이 판정 진행으로 다시 하며 residual·의심·(iv) 를 그 진행에서 센다(같은 박을 두 번 잇지 않음)
      if (n >= F! && !jB) return done(true, null);
      const ivPending = jB && !ivDone;
      if (n >= F! && residual && (!tS || failed) && !ivPending) return done(true, null);
      if (n >= F! && n < limit && !(ivPending && bowAtFp)) {
        const ok = origKeyAt(n);
        if (ok !== null && ok === mechKey(s)) {
          if (!residual) residual = origResidual(n + 1, limit);
          if (ivPending) {
            // [J1] (iv): 남은 박은 원래 보고서와 같고 의심만 (반사실 − 원래) 만큼 다르다 — 의심 한도 실패는 다시 셈
            let prev = s.suspicion;
            for (let k = n + 1; k <= Fp && !ivDone; k++) {
              const cfS = s.suspicion + origSusp(k) - origSusp(n);
              const fl: FailLike[] = reports[k - 1]!.failures.filter((f) => f.reason !== 'SUSPICION');
              if (prev < limitS && cfS >= limitS) fl.push({ reason: 'SUSPICION' });
              prev = cfS;
              const jf2 = judgeFails(k, fl, cfS);
              if (jf2) return jf2;
            }
            ivDone = true;
          }
          if (!tS) return done(true, null);
          // 합류: 남은 박의 의심 증가·실패는 원래와 같다(SUSPICION 은 다시 셈, Fp 박 동반 실패는 새 실패가 아님 — J4)
          for (let m = n + 1; m <= limit && !failed; m++)
            failed = reports[m - 1]!.failures.some((f) => f.reason !== 'SUSPICION' && !(m === Fp && verifier.split(m, [f], own).co.length));
          const after = s.suspicion + (origSusp(limit) - origSusp(n));
          if (after >= limitS) failed = true;
          return done(true, after);
        }
      }
      state = s;
    }
    if (hNew === null) return NOT_FIXED;
    return done(true, tS ? state.suspicion : null);
  };
  /** 교대 보존 검사(H1): 대상 역할 제외. null = 예산이 모자라 확인 못 함 */
  const guardOk = (removed: readonly BlameStepCandidate[], put: PlanEdit['put'] = []): { ok: boolean; breaks: RoleBeat | null } | null => {
    const g = guardOf().check(
      { drop: removed.map((c) => ({ beat: c.beat, actor: c.actor })), put },
      (d) => removed.some((c) => touchesDevices(c.action, d)) || put.some((x) => touchesDevices(x.action, d)),
      meter,
      { exclude: roleId },
    );
    if (!g) return null;
    return { ok: !g.invalid && !g.breaks, breaks: g.breaks };
  };
  /**
   * [J1] (i)·(ii) 를 통과한 반사실 r 의 (iii)·(iv): r 이 편집 첫 박부터 판정 진행이었으면 그대로, 아니면(교대 전 박을 판정 없이 진행) 판정 진행으로
   * 다시(교대·역할 큐 결과는 같고 의심·실패를 더 셈 — 교대 보존 검사는 이미 통과). 다시 할 예산((F − b + 1) × judged)이 없으면 'unknown'.
   */
  const confirm = (r: CF, removed: readonly BlameStepCandidate[], put: PlanEdit['put'] = []): CF | 'unknown' => {
    if (r.verified) return r;
    const b = editFirst({ drop: removed.map((c) => ({ beat: c.beat, actor: c.actor })), put });
    if (!meter.can(worstToF(b, true))) {
      meter.miss();
      return 'unknown';
    }
    const r2 = counterfactual(removed, track, true, put);
    return r2.fixed ? { ...r2, gate: r.gate } : r2;
  };
  const mark = (c: BlameCandidate, r: CF): void => {
    if (r.failure) c.failure = r.failure;
    if (r.raised) c.raised = r.raised;
  };

  const len = (c: BlameStepCandidate) => F! - c.beat + 1;
  let culprit: BlameCandidate | null = null;
  /** 지목(culprit → 묶음 → culpritChange)의 확인된 반사실 */
  let pointed: CF | null = null;
  let sims = 0;
  let exhausted = false;
  for (let k = 0; k < cands.length; k++) {
    const c = cands[k]!;
    if (c.noop || culprit) continue;
    // 침입 후보 몫(이 D 후보 뒤의 아직 시험 안 한 비 noop 침입 후보, 최근 것부터 INTRUDER_RESERVE 개)
    let resSims = 0;
    let resBeats = 0;
    let resCost = 0;
    if (c.via === 'device') {
      for (let j = k + 1; j < cands.length && resSims < INTRUDER_RESERVE; j++) {
        const x = cands[j]!;
        if (x.noop || x.via !== 'intruder') continue;
        resSims++;
        resBeats += len(x);
        resCost += worstToF(x.beat);
      }
    }
    if (sims + 1 + resSims > maxSims || simBeats + len(c) + resBeats > maxSimBeats || !meter.can(worstToF(c.beat) + resCost)) {
      if (!meter.can(worstToF(c.beat) + resCost)) meter.miss();
      exhausted = true;
      continue;
    }
    sims++;
    c.tested = true;
    // H1: 다른 역할 교대를 잃게 하는 후보는 원인으로 가리키지 않는다(F 에서 고쳐지면 이어 가기 전에 교대 보존 검사)
    let r = counterfactual([c], track, false, [], () => guardOk([c]));
    if (r.gate === 'unknown') {
      c.fixes = null;
      exhausted = true;
      continue;
    }
    if (r.gate === 'breaks') {
      c.fixes = false;
      c.breaks = r.breaks;
      continue;
    }
    if (r.fixed) {
      const r2 = confirm(r, [c]);
      if (r2 === 'unknown') {
        c.fixes = null;
        exhausted = true;
        continue;
      }
      r = r2;
    }
    c.fixes = r.fixed;
    if (!r.fixed) {
      mark(c, r);
      continue;
    }
    culprit = c;
    pointed = r;
  }
  if (culprit) exhausted = false;

  // 보조: 하나만 빼서 안 고쳐졌으면, 시험한 후보와 그 뒤 '같은 값 다시 하기'(noop 재진술: 같은 바퀴·같은 종류·같은 값)를
  // 함께 뺀 계획을 남은 시도 수 안에서 시험한다(M7: 24박 조정 + 26박 같은 값 재조정). culprit 은 그대로 null.
  let culpritGroup: BlameResult['culpritGroup'] = null;
  if (!culprit) {
    const restates = (lead: BlameStepCandidate, x: BlameStepCandidate): boolean => {
      if (!x.noop || x.beat <= lead.beat || x.action.type !== lead.action.type) return false;
      const a = lead.action;
      const b = x.action;
      if (a.type === 'tune' && b.type === 'tune') return a.wheel === b.wheel && a.period === b.period && a.phase === b.phase;
      if ((a.type === 'stop' && b.type === 'stop') || (a.type === 'start' && b.type === 'start')) return a.wheel === b.wheel;
      return false;
    };
    // F 뒤(F ≤ 박 < limit)의 같은 값 noop 재진술(바퀴 행동만) — candidates 에는 없다
    const later = build(F, limit, (a) => wheelTarget(a) !== null);
    for (const lead of cands) {
      if (!lead.tested || lead.fixes !== false || lead.breaks || lead.failure || lead.raised) continue;
      const pre = cands.filter((x) => restates(lead, x));
      if (!pre.length) continue;
      const post: BlameCandidate[] = later.filter((x) => restates(lead, x)).map((x) => ({ ...x, via: lead.via }));
      const rs = [...pre, ...post].sort((x, y) => x.beat - y.beat || x.entryIndex - y.entryIndex);
      if (sims >= maxSims || simBeats + len(lead) > maxSimBeats) break;
      if (!meter.can(worstToF(lead.beat))) {
        meter.miss();
        break;
      }
      sims++;
      let r = counterfactual([lead, ...rs], track, false, [], () => guardOk([lead, ...rs]));
      if (r.gate === 'unknown') {
        exhausted = true;
        break;
      }
      if (!r.fixed) continue;
      const r2 = confirm(r, [lead, ...rs]);
      if (r2 === 'unknown') {
        exhausted = true;
        break;
      }
      r = r2;
      if (!r.fixed) continue;
      culpritGroup = { lead, restatements: rs };
      pointed = r;
      break;
    }
  }

  // 9단계 [H5]: 값 바꾸기 가정 시험 — 빼기(culprit)·묶음(culpritGroup)으로 못 찾았을 때만(7·8단계 지목·시험 순서는 그대로)
  // 10단계 [J3]: 같은 항목의 값 가운데 고쳐진 것은 잔여(F 뒤 그 역할 큐 다시 어긋남·Fp 까지 새 실패 중 이른 박) 없음 > Fp 동반 실패뿐 > 잔여 박이 늦음 > 먼저 시험.
  //  조정 주기 순서는 tunePeriodOrder(그 역할 필수 박 최소 주기의 배수 먼저). 잔여를 끝까지 확인하지 못했으면(예산·residual false) 더 견주지 않는다.
  let culpritChange: BlameResult['culpritChange'] = null;
  if (!culprit && !culpritGroup && opts?.changes !== false) {
    const rankOf = (r: CF): number | null => {
      if (!wantResidual || r.cut || !r.ivDone) return null; // 견줄 수 없음
      const beats = [r.residual?.beat, r.fresh?.beat].filter((x): x is number => x !== undefined);
      if (beats.length) return Math.min(...beats);
      return r.co.length ? Number.MAX_SAFE_INTEGER : Infinity;
    };
    let stop = false;
    for (const c of cands) {
      if (stop) break;
      let best: { cand: NonNullable<BlameResult['culpritChange']>; r: CF; rank: number | null } | null = null;
      for (const v of valueVariants(level, sim.states, c, roleId)) {
        if (sims >= maxSims || simBeats + len(c) > maxSimBeats) {
          exhausted = true;
          stop = true;
          break;
        }
        if (!meter.can(worstToF(c.beat))) {
          meter.miss();
          exhausted = true;
          stop = true;
          break;
        }
        sims++;
        const put = [{ beat: c.beat, actor: c.actor, action: v.action }];
        let r = counterfactual([], track, false, put, () => guardOk([], put));
        if (r.gate === 'unknown') {
          exhausted = true;
          stop = true;
          break;
        }
        if (!r.fixed) continue;
        const r2 = confirm(r, [], put);
        if (r2 === 'unknown') {
          exhausted = true;
          stop = true;
          break;
        }
        r = r2;
        if (!r.fixed) continue;
        const cand = { ...c, action: v.action, change: v.change, noop: false, tested: true, fixes: true };
        const rank = rankOf(r);
        if (!best || (rank !== null && best.rank !== null && rank > best.rank)) best = { cand, r, rank };
        if (rank === null || rank >= Number.MAX_SAFE_INTEGER) break; // 잔여 없음(또는 동반 실패뿐) · 견줄 수 없음
      }
      if (best) {
        culpritChange = best.cand;
        pointed = best.r;
        break;
      }
    }
    if (culpritChange) exhausted = false;
  }

  // 지목 반사실의 residual·의심(I-c — blameSuspicion 과 같은 '고쳐짐' 기준, 교대 보존은 위에서 이미 통과)·동반 실패
  let residual: BlameResidual | null = null;
  let residualExhausted = false;
  let culpritSuspicion: BlameResult['culpritSuspicion'] = null;
  let coFailures: CoFailure[] = [];
  let raisedUnchecked = false;
  if (pointed) {
    residual = wantResidual ? pointed.residual : null;
    residualExhausted = wantResidual && pointed.cut && !pointed.residual;
    coFailures = pointed.co;
    raisedUnchecked = !pointed.ivDone;
    const sx = pointed.susp;
    if (track && sx && (sx.after !== null || sx.failed)) {
      // 그 역할 교대가 원래 박(H)보다 늦어지면 blameSuspicion 의 교대 보존 검사((a) — 원래 성공하던 교대는 그 박 이하)에 걸리는 것과 같다
      const hx = pointed.h;
      const ok = !sx.failed && sx.after !== null && sx.after < limitS && (hx === null || hx <= H);
      culpritSuspicion = { beat: limit, after: sx.failed ? null : sx.after, ok };
    }
  }

  return {
    roleId,
    handoverBeat: H,
    failBeat: F,
    failKind,
    failCue,
    devices,
    intruders,
    candidates: cands,
    culprit,
    culpritGroup,
    culpritChange,
    residual,
    residualExhausted,
    sims,
    exhausted,
    simBeats,
    culpritSuspicion,
    coFailures,
    raisedUnchecked,
  };
}

/**
 * 못·캠 연결 예약을 다른 작동기에 걸었다고 치고 교대를 시험한다(안내 전용 — 교대 처방의 '맞는 자리의 장치' 문구 판단, E2).
 *
 *  - plan.entries[entryIndex] 가 attach 가 아니거나 그 박 시작 상태가 sim 에 없으면 null.
 *  - 역할 = opts.roleId ?? 그 박 시작에 예약한 배우가 쥔 역할 ?? 그 박 뒤 첫 교대 시도의 역할.
 *  - 교대 박 = opts.handoverBeat ?? sim 에서 그 박 뒤(박 > 예약 박) 그 역할의 첫 교대 시도(HandoverCheck, 성공·실패 무관) 박. 없으면 null.
 *  - 그 (박, 배우) 항목을 actuator 만 newActuator 로 바꾼 attach 로 바꿔, sim.states[예약 박 − 1] 부터 교대 박까지 stepBeat(judge=false —
 *    교대 판정은 판정 여부와 무관하게 늘 계산된다) 로 다시 진행하고 그 박의 교대 판정을 돌려준다.
 *    교대 시도가 거부되면(교대 판정 없음) handoverOk=false·빈 IoU·phaseFix=null·phaseFixAt=null·anySubposeOk=false.
 *  - [8단계 G4] anySubposeOk = 그 교대 판정의 지정 서브포즈 장치 IoU 중 0.80(HANDOVER_IOU_MIN) 이상이 하나라도 있었나.
 *  - [8단계 G4] 위상 가정 시험: 연결이 받아들여졌고 교대가 실패했으며 그 연결의 동력원이 교대 박 시작에 가동 중인 바퀴면,
 *    교대 박 시작 상태(다시 진행한 states[교대 박 − 1])에서 그 바퀴의 위상만 p(0..주기−1 오름차순, 원래 위상 제외)로 바꾼 가정으로
 *    교대 박을 다시 판정(judge=false)해 처음 성공한 p 를 phaseFix 로 돌려준다(없으면 null). 계획·입력은 바꾸지 않는다 — 안내용 가정.
 *  - [9단계 H4] 실제 편집 확인 phaseFixAt: 연결이 받아들여졌고 교대가 실패했으며 연결의 동력원이 바퀴면(phaseFix 유무와 무관 — 토글 장치는
 *    교대 박만 바꾼 가정과 실제 편집의 결과가 다르다), 옮겨 걸기 편집과 함께 다음 조정 편집을 차례로 넣어 처음부터와 같은 진행
 *    (가장 이른 편집 박 − 1 상태부터, judge=false)으로 교대 박까지 다시 계산해, 넣은 행동이 모두 받아들여지고 교대가 성공하는 첫 편집:
 *    (a) 'change' — 교대 박 전 그 바퀴의 마지막 받아들여진 조정 항목(유효 항목) 값을 같은 주기·위상 p(0..주기−1 오름차순, 지금 위상 제외)로,
 *    (b) 'insert' — 교대 박 전 가장 늦은 합법 빈 칸 두 곳(박 내림차순: 그 박에 계획 항목이 없고 무대에 있으며 그 바퀴에 손이 닿고
 *        그 박 시작 상태에서 그 조정이 받아들여지는 배우 — 필수 박 연기 중이면 거부되므로 빠짐; 배우는 연결한 배우 → 레벨 배우 순)에
 *        그 박 시작 상태의 주기·위상 p(오름차순, 그 박 위상 제외) 조정을 넣기.
 *    찾지 못하면 null — UI 는 phaseFix 갈래(조정 처방)를 쓰지 않는다.
 *  - [10단계 J1] phaseFixAt 의 '고쳐짐': 위 (i)(교대 박 교대 성공)을 통과한 편집(옮겨 걸기 + 조정)마다 (ii) 교대 보존 검사(handoverGuard (a) — 원래 성공하던
 *    다른 역할 교대 유지, 대상 역할 제외) · (iii) 편집 첫 박..교대 박 판정 진행(시작 의심 = 원래 판정 보고서 값)에 새 실패 없음 · (iv) 패널 실패 박 Fp
 *    (opts.untilBeat — 기본 sim.reports 끝 — 이하 원래 판정의 첫 실패 박)까지 이어 간 첫 새 실패 박에 의심 한도 실패가 있고 그 박 의심이 원래보다 높지 않음
 *    (Fp 박의 같은 박 동반 실패는 새 실패가 아님 — J4)을 모두 통과해야 한다. 걸리면 phaseFixRejected 에 남기고 다음 편집으로.
 *  - [10단계 J3] 같은 항목의 값(같은 조정 항목의 위상들, 같은 빈 칸에 넣는 조정의 위상들) 가운데 고쳐진 것은 잔여(교대 박 뒤 Fp 까지 첫 실패) 없음 >
 *    Fp 동반 실패뿐 > 잔여 박이 가장 늦음 > 먼저 시험 순으로 고른다(예산이 모자라면 그때까지 확인한 것 중에서 — 처음 고쳐진 값이 기본). 그 확인 = phaseFixCheck.
 *  - [9단계 H2] opts.budget: 다시 진행·가정 판정·편집 확인 모두 예산 안에서. 연결 시험 자체(예약 박..교대 박)를 못 하면 null,
 *    phaseFix·phaseFixAt 시험을 다 못 하면 그 값은 null 이고 exhausted = true(확인 못 함 — '없음'이 아님). [J1] (ii) 진행 1박 = structural,
 *    (iii) 최대 (교대 박 − 편집 박 + 1) × judged 를 미리 확인, (iv) 이어 가기는 박마다(모자라면 cut).
 */
export function probeRelink(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  entryIndex: number,
  newActuator: ToolId,
  opts?: { roleId?: RoleId; handoverBeat?: number; budget?: BlameBudget; untilBeat?: number },
): RelinkProbe | null {
  const e = plan.entries[entryIndex];
  if (!e || e.action.type !== 'attach' || !Number.isInteger(e.beat) || e.beat < 1) return null;
  const b = e.beat;
  const start = sim.states[b - 1];
  if (!start) return null;
  const ix = levelIndex(level);
  const reports = sim.reports;
  const firstAttempt = (pred: (roleId: RoleId) => boolean): { beat: number; roleId: RoleId } | null => {
    for (let n = b + 1; n <= reports.length; n++) {
      const h = reports[n - 1]?.handovers.find((x) => pred(x.roleId));
      if (h) return { beat: n, roleId: h.roleId };
    }
    return null;
  };
  const roleId = opts?.roleId ?? start.actors[e.actor]?.boundRole ?? firstAttempt(() => true)?.roleId ?? null;
  if (!roleId || !ix.role.has(roleId)) return null;
  const hb = opts?.handoverBeat ?? firstAttempt((r) => r === roleId)?.beat ?? null;
  if (hb === null || hb <= b || hb > level.totalBeats) return null;
  const meter = new Meter(opts?.budget);
  if (!meter.can((hb - b + 1) * W_S)) {
    meter.miss();
    return null;
  }

  const newAction: Action = { ...e.action, actuator: newActuator };
  const source = e.action.source;
  const idx = indexPlan(plan);
  let state = start;
  let attachOk = false;
  for (let n = b; n <= hb; n++) {
    let acts: BeatActions = idx.get(n) ?? {};
    if (n === b) acts = { ...acts, [e.actor]: newAction };
    meter.take(W_S);
    const { state: s, report } = stepBeat(level, state, acts, { judge: false });
    if (n === b) attachOk = accepted(report, e.actor, 'attach');
    if (n === hb) {
      const h = report.handovers.find((x) => x.roleId === roleId);
      const handoverOk = !!h && h.ok;
      const deviceIoU = h ? [...h.deviceIoU] : [];
      let phaseFix: RelinkPhaseFix | null = null;
      let exhausted = false;
      const w = state.wheels[source];
      if (h && !handoverOk && attachOk && ix.wheel.has(source) && w && w.running && w.period > 0) {
        for (let p = 0; p < w.period; p++) {
          if (p === w.phase) continue;
          if (!meter.take(W_S)) {
            exhausted = true;
            break;
          }
          const alt = cloneState(state);
          alt.wheels[source]!.phase = p;
          const h2 = stepBeat(level, alt, acts, { judge: false }).report.handovers.find((x) => x.roleId === roleId);
          if (h2 && h2.ok) {
            phaseFix = { wheel: source, period: w.period, phase: p };
            break;
          }
        }
      }
      let phaseFixAt: PhaseFixAt | null = null;
      let phaseFixCheck: EditCheck | null = null;
      let phaseFixRejected: Array<PhaseFixAt & EditReject> = [];
      if (h && !handoverOk && attachOk && ix.wheel.has(source) && !exhausted) {
        const untilBeat = Math.max(hb, Math.min(opts?.untilBeat ?? reports.length, reports.length, level.totalBeats));
        const r = phaseFixEdits(level, plan, sim, idx, { beat: b, actor: e.actor, action: newAction }, source, roleId, hb, meter, untilBeat);
        phaseFixAt = r.at;
        phaseFixCheck = r.check;
        phaseFixRejected = r.rejected;
        exhausted = r.exhausted;
      }
      return {
        roleId,
        handoverBeat: hb,
        attachOk,
        handoverOk,
        deviceIoU,
        roleIoU: h ? [...h.roleIoU] : [],
        phaseFix,
        phaseFixAt,
        anySubposeOk: deviceIoU.some((v) => v >= HANDOVER_IOU_MIN),
        exhausted,
        phaseFixCheck,
        phaseFixRejected,
      };
    }
    state = s;
  }
  return null;
}

/** 9단계 [H4]: probeRelink 위상 처방의 실제 계획 편집(옮겨 걸기 relink 와 함께 넣음). 10단계 [J1] (ii)~(iv) 확인 · [J3] 같은 항목 값 고르기 */
function phaseFixEdits(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  idx: Map<number, BeatActions>,
  relink: { beat: number; actor: ActorId; action: Action },
  wheel: SourceId,
  roleId: RoleId,
  hb: number,
  meter: Meter,
  untilBeat: number,
): { at: PhaseFixAt | null; check: EditCheck | null; rejected: Array<PhaseFixAt & EditReject>; exhausted: boolean } {
  const spec = levelIndex(level).wheel.get(wheel);
  const rejected: Array<PhaseFixAt & EditReject> = [];
  if (!spec) return { at: null, check: null, rejected, exhausted: false };
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((x, i) => lastIdx.set(keyOf(x.beat, x.actor), i));
  type Try = { at: PhaseFixAt; action: Action };
  const tries: Try[] = [];
  // (a) 교대 박 전 그 바퀴의 마지막 받아들여진 조정(유효 항목)
  let tune: { i: number; beat: number; actor: ActorId; a: Extract<Action, { type: 'tune' }> } | null = null;
  plan.entries.forEach((x, i) => {
    const a = x.action;
    if (a.type !== 'tune' || a.wheel !== wheel || lastIdx.get(keyOf(x.beat, x.actor)) !== i || !Number.isInteger(x.beat) || x.beat < 1 || x.beat >= hb) return;
    if (x.beat === relink.beat && x.actor === relink.actor) return;
    if (!accepted(sim.reports[x.beat - 1], x.actor, 'tune')) return;
    if (!tune || x.beat >= tune.beat) tune = { i, beat: x.beat, actor: x.actor, a };
  });
  const tn = tune as { i: number; beat: number; actor: ActorId; a: Extract<Action, { type: 'tune' }> } | null;
  if (tn) {
    for (let p = 0; p < tn.a.period; p++) {
      if (p === tn.a.phase) continue;
      tries.push({ at: { beat: tn.beat, actor: tn.actor, kind: 'change', period: tn.a.period, phase: p, entryIndex: tn.i }, action: { ...tn.a, phase: p } });
    }
  }
  // (b) 교대 박 전 가장 늦은 합법 빈 칸(최대 INSERT_SLOTS 곳)
  const order = [relink.actor, ...level.actors.map((a) => a.id).filter((a) => a !== relink.actor)];
  let k = 0;
  for (let n = hb - 1; n >= 1 && k < INSERT_SLOTS; n--) {
    const st = sim.states[n - 1];
    const ws = st?.wheels[wheel];
    if (!st || !ws || ws.period < 1) continue;
    for (const ac of order) {
      if (k >= INSERT_SLOTS) break;
      const cell = st.actors[ac]?.cell;
      if (!cell || lastIdx.has(keyOf(n, ac)) || (n === relink.beat && ac === relink.actor) || chebyshev(cell, spec.cell) > REACH) continue;
      if (!validateAction(level, st, ac, { type: 'tune', wheel, period: ws.period, phase: (ws.phase + 1) % ws.period }, n).ok) continue;
      k++;
      for (let p = 0; p < ws.period; p++) {
        if (p === ws.phase) continue;
        tries.push({ at: { beat: n, actor: ac, kind: 'insert', period: ws.period, phase: p, entryIndex: -1 }, action: { type: 'tune', wheel, period: ws.period, phase: p } });
      }
    }
  }
  const bound = level.actors.find((a) => sim.states[hb - 1]?.actors[a.id]?.boundRole === roleId)?.id ?? null;
  const own: OwnFail = (f) => f.reason === 'MISSED_BUS' && !!bound && f.actorId === bound;
  let verifier: Verifier | null = null;
  let guard: HandoverGuard | null = null;
  /** [J3] 같은 항목: 'change' 는 그 조정 항목 하나, 'insert' 는 빈 칸 (박, 배우)마다 */
  const itemOf = (t: PhaseFixAt) => `${t.kind}|${t.beat}|${t.actor}`;
  let best: { at: PhaseFixAt; v: VerifyRun } | null = null;
  const pick = (exhausted: boolean) => ({
    at: best?.at ?? null,
    check: best ? { breaks: null, failure: null, raised: null, residual: best.v.residual, coFailures: best.v.coFailures, cut: best.v.cut } : null,
    rejected,
    exhausted: best ? false : exhausted,
  });
  for (const t of tries) {
    if (best && itemOf(t.at) !== itemOf(best.at)) break;
    const e: PlanEdit = { drop: [], put: [{ beat: relink.beat, actor: relink.actor, action: relink.action }, { beat: t.at.beat, actor: t.at.actor, action: t.action }] };
    const b = editFirst(e);
    if (!meter.can((hb - b + 1) * W_S)) {
      meter.miss();
      return pick(true);
    }
    // (i) 판정 없는 진행으로 교대 박 교대 성공
    let state = sim.states[b - 1]!;
    let ok = false;
    const trace: Array<{ state: SimState; report: BeatReport }> = [];
    for (let n = b; n <= hb; n++) {
      meter.take(W_S);
      const { state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: false });
      trace.push({ state: s, report });
      if (!putsAccepted(e, n, report)) break;
      if (n === hb) ok = report.handovers.some((h) => h.roleId === roleId && h.ok);
      state = s;
    }
    if (!ok) continue;
    // (ii) 원래 성공하던 다른 교대 유지
    guard ??= handoverGuard(level, plan, sim, idx, meter);
    const g = guard.check(e, () => false, meter, { exclude: roleId, touched: false, pre: trace });
    if (!g) return pick(true);
    if (g.invalid) continue;
    if (g.breaks) {
      if (rejected.length < REJECT_KEEP) rejected.push({ ...t.at, why: 'breaks', breaks: g.breaks, failure: null, raised: null });
      continue;
    }
    // (iii)·(iv) 판정 진행
    verifier ??= makeVerifier(level, sim, idx, untilBeat);
    const v = verifier.run(e, hb, meter, own);
    if (!v) return pick(true);
    if (v.invalid) continue;
    if (v.failure || v.raised) {
      if (rejected.length < REJECT_KEEP) rejected.push({ ...t.at, why: v.failure ? 'failure' : 'raised', breaks: null, failure: v.failure, raised: v.raised });
      continue;
    }
    if (!best) best = { at: t.at, v };
    else if (!v.cut && residualRank(v.residual) > residualRank(best.v.residual)) best = { at: t.at, v };
    if (v.cut || v.residual === null || !!v.residual.coFailure) break;
  }
  return pick(false);
}

/** 8단계 보완(B2): 넣을 '가동' 한 칸 */
export interface WheelStartAt {
  beat: number;
  actor: ActorId;
}

/** 8단계 보완(B2): probeWheelStart 결과 */
export interface WheelStartProbe {
  roleId: RoleId;
  handoverBeat: number;
  wheel: SourceId;
  /** 교대 전 빈 박에 '가동'을 넣어 교대가 성공하는 가장 늦은 박·배우(없으면 null) */
  start: WheelStartAt | null;
  /**
   * start 가 없을 때: 그 바퀴의 마지막 받아들여진 조정(교대 박 전, 계획 항목)을 위상만 바꾸고 '가동'을 넣으면 교대가 성공 — 그 조정 항목·바꿀 위상·가동 칸.
   * 위상 오름차순, 가동 박 내림차순으로 처음 찾은 것. 없으면 null.
   */
  retune: { entryIndex: number; beat: number; actor: ActorId; period: number; phase: number; start: WheelStartAt } | null;
  /**
   * start·retune 이 없을 때(opts.relink 가 주어지면): 그 연결 예약(못·캠)을 다른 작동기로 옮겨 걸고 '가동'을 넣으면 교대가 성공 —
   * 그 연결 항목·새 작동기·가동 칸(작동기는 opts.relink.actuators 순, 가동 박 내림차순으로 처음 찾은 것). 없으면 null.
   */
  relinked: { entryIndex: number; beat: number; actor: ActorId; actuator: ToolId; start: WheelStartAt } | null;
  /** 시험한 편집 수·판정 없는 진행 박 수 합 */
  tries: number;
  simBeats: number;
  /** 예산(maxSimBeats)을 다 써서 시험하지 못한 편집이 남음(찾았으면 false) */
  exhausted: boolean;
  /**
   * 10단계 [J1]: start·retune·relinked 로 고른 편집의 '고쳐짐' 확인 — (ii) 원래 성공하던 다른 교대 유지 · (iii) 편집 박..교대 박 판정 진행에 새 실패 없음 ·
   * (iv) 패널 실패 박까지 이어 가 의심을 늘린 의심 한도 실패 없음을 통과한 것만 고른다. 그 잔여·동반 실패·이어 가기 중단(cut). 고른 것이 없으면 null.
   */
  check: EditCheck | null;
  /**
   * 10단계 [J1]: (i) 교대는 성공했지만 (ii)~(iv) 에 걸려 버린 시험(시험 순서, 앞에서 최대 REJECT_KEEP 개). 비어 있지 않은데 고른 것이 없으면
   * '가동하면 교대는 되지만 다른 교대를 잃음/새 실패' 꼴 — UI 는 '어느 빈 박에 가동해도 성립하지 않음'을 단정하면 안 된다(가동만 넣은 시험이 걸렸을 때).
   */
  rejected: WheelStartReject[];
  /** 10단계: (iii)·(iv)·잔여를 본 패널 실패 박 상한(opts.untilBeat, 기본 sim.reports 끝 — blameHandover 가 재사용 여부를 맞춰 봄) */
  untilBeat: number;
}

/** 10단계 [J1]: probeWheelStart 가 버린 시험 — kind 별로 start(가동 칸)·retune(바꾼 조정)·relinked(옮겨 건 연결) */
export interface WheelStartReject extends EditReject {
  kind: 'start' | 'retune' | 'relink';
  start: WheelStartAt;
  retune: { entryIndex: number; beat: number; actor: ActorId; period: number; phase: number } | null;
  relinked: { entryIndex: number; beat: number; actor: ActorId; actuator: ToolId } | null;
}

/**
 * 멈춘 바퀴 교대 처방 확인(8단계 보완 B2, 안내 전용 — 판정 값·규칙을 바꾸지 않음): 교대 박 handoverBeat 에 그 역할 교대가 실패하고
 * 그 장치의 동력 바퀴 wheel 이 멈춰 있을 때, 계획에 '가동' 하나를 넣어(필요하면 기존 조정의 위상도 바꿔) 교대가 성공하는지 계산한다.
 *
 *  - 가동 칸: 박 s = handoverBeat − 1 부터 1 까지 내림차순 중 원래 진행에서 s 박 시작에 그 바퀴가 멈춰 있는 박(그래야 '가동'이 받아들여짐),
 *    배우 = opts.actors(기본: 그 박 시작에 그 역할을 쥔 배우 → 레벨 배우 순) 중 그 박에 계획 항목이 없고 무대에 있으며 그 바퀴에 손이 닿는(REACH) 배우.
 *  - 시험: 그 칸에 '가동'을 넣은 계획을 sim.states[s − 1] 부터 handoverBeat 까지 판정 없이(judge=false — 교대 판정은 늘 계산됨) 진행해
 *    넣은 가동이 받아들여지고 handoverBeat 에 그 역할 교대가 성공하면 그 칸(가장 늦은 박 = 교대에 가장 가까운 빈 박)을 start 로 돌려준다.
 *    토글 장치는 가동 박에 따라 발화 횟수의 홀짝이 달라 어느 박에 가동하느냐가 결과를 바꾼다(R-6.4).
 *  - start 가 없으면: 계획에서 그 바퀴의 마지막 받아들여진 조정 항목(박 < handoverBeat)의 위상만 p(0..주기−1, 지금 위상 제외, 오름차순)로 바꾸고
 *    같은 가동 칸들을 다시 시험해 처음 성공한 것을 retune 으로 돌려준다(그 조정과 같은 (박, 배우)의 가동 칸은 건너뜀).
 *  - 그래도 없고 opts.relink(멈춘 장치에 건 연결 예약 entryIndex 와 옮겨 걸 후보 작동기)가 있으면: 그 연결의 작동기만 바꾸고 같은 가동 칸들을
 *    다시 시험해 처음 성공한 것을 relinked 로 돌려준다(연결된 장치 자체가 목표와 안 맞고 창 안에 연결 안 된 장치가 있을 때 — T1 + 미가동).
 *  - 예산: opts.maxSimBeats(기본 제한 없음) — 다음 시험의 진행 길이가 남은 예산을 넘으면 멈추고 exhausted.
 *    [9단계 H2] opts.budget(패널 공유 예산): 시험 하나 = (교대 박 − 편집 박 + 1) × structural. 남은 예산을 넘으면 멈추고 exhausted.
 *  - [10단계 J1] '고쳐짐' 확인: 위 시험((i) 교대 성공)을 통과한 편집마다 차례로
 *    (ii) 교대 보존 검사(handoverGuard (a) — 원래 성공하던 다른 역할 교대를 그 박 이하에 유지, 대상 역할 제외 — 판정 없는 진행, (i) 이 진행한 박은 다시 하지 않음),
 *    (iii) 편집 첫 박..교대 박 판정 진행(시작 의심 = 원래 판정 보고서 값)에 새 실패 없음,
 *    (iv) 패널 실패 박 Fp(opts.untilBeat — 기본 sim.reports 끝 — 이하 원래 판정의 첫 실패 박)까지 이어 간 첫 새 실패 박에 의심 한도 실패가 있고
 *         그 박 의심이 원래 판정보다 높으면 고쳐짐 아님(Fp 박의 같은 박 동반 실패 — 원래 판정에도 있던 같은 사유·역할·배우 실패 중 그 배우의 막차 놓침이 아닌 것 — 는 새 실패가 아님, J4)
 *    을 모두 통과해야 start·retune·relinked 로 고른다. 걸리면 그 시험을 rejected(이유: breaks·failure·raised)에 남기고 다음 시험으로.
 *    모든 시험이 걸리면 셋 다 null(고쳐짐 없음) — UI 는 교대 실패 지목(blameHandover)으로 넘어간다. 고른 편집의 잔여·동반 실패·이어 가기 중단은 check.
 *    예: 해법 A 2박 막내 못을 날개 바퀴에(엉뚱한 바퀴) — 5박 날개 바퀴 조정 4·2 → 4·0 + 7박 가동은 8박 턱 교대를 성공시키지만 39박 날개 교대를 잃어 버림(rejected breaks).
 *    예산: (ii) 진행 1박 = structural, (iii) 최대 (교대 박 − 편집 박 + 1) × judged 를 미리 확인(모자라면 멈추고 exhausted), (iv) 이어 가기는 박마다(모자라면 cut — 교대 성공만 단정).
 *  - 그 박 시작 상태나 교대 판정이 없으면 null. 입력은 바꾸지 않는다.
 */
export function probeWheelStart(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  roleId: RoleId,
  handoverBeat: number,
  wheel: SourceId,
  opts?: { actors?: readonly ActorId[]; maxSimBeats?: number; relink?: { entryIndex: number; actuators: readonly ToolId[] }; budget?: BlameBudget; untilBeat?: number },
): WheelStartProbe | null {
  const ix = levelIndex(level);
  const spec = ix.wheel.get(wheel);
  const Ha = handoverBeat;
  if (!spec || !ix.role.has(roleId) || !Number.isInteger(Ha) || Ha < 2 || !sim.states[Ha - 1]) return null;
  const idx = indexPlan(plan);
  const maxSimBeats = opts?.maxSimBeats ?? Infinity;
  const meter = new Meter(opts?.budget);
  const holder = sim.states[Ha - 1]!.actors;
  const bound = level.actors.find((a) => holder[a.id]?.boundRole === roleId)?.id ?? null;
  const actors = opts?.actors ?? [...(bound ? [bound] : []), ...level.actors.map((a) => a.id).filter((a) => a !== bound)];
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  const busy = (n: number, a: ActorId) => lastIdx.has(keyOf(n, a));
  /** 가동을 넣을 수 있는 칸(박 내림차순, 같은 박이면 actors 순) */
  const slots: WheelStartAt[] = [];
  for (let n = Ha - 1; n >= 1; n--) {
    const st = sim.states[n - 1];
    const w = st?.wheels[wheel];
    if (!st || !w || w.running) continue;
    for (const a of actors) {
      const cell = st.actors[a]?.cell;
      if (!cell || busy(n, a) || chebyshev(cell, spec.cell) > REACH) continue;
      slots.push({ beat: n, actor: a });
    }
  }
  const untilBeat = Math.max(Ha, Math.min(opts?.untilBeat ?? sim.reports.length, sim.reports.length, level.totalBeats));
  // [J1] (iii)·(iv) 판정 진행 확인기와 (ii) 교대 보존 검사 — (i) 을 통과한 시험에만(지연 생성)
  let verifier: Verifier | null = null;
  let guard: HandoverGuard | null = null;
  const own: OwnFail = (f) => f.reason === 'MISSED_BUS' && !!bound && f.actorId === bound;
  let tries = 0;
  let simBeats = 0;
  let exhausted = false;
  const rejected: WheelStartReject[] = [];
  /**
   * 편집을 넣은 계획으로 교대 박까지 진행 → (i) 넣은 행동이 모두 받아들여지고 교대 성공? 성공이면 (ii)~(iv) 확인.
   * 'ok' = 고쳐짐(check), 'no' = (i) 실패, reject = (ii)~(iv) 에 걸림, null = 한도·예산으로 시험·확인 못 함.
   */
  const test = (e: PlanEdit): { ok: EditCheck } | { reject: EditReject } | 'no' | null => {
    const b = editFirst(e);
    if (simBeats + (Ha - b + 1) > maxSimBeats) return null;
    if (!meter.can((Ha - b + 1) * W_S)) {
      meter.miss();
      return null;
    }
    tries++;
    let state = sim.states[b - 1]!;
    const trace: Array<{ state: SimState; report: BeatReport }> = [];
    let ok = false;
    for (let n = b; n <= Ha; n++) {
      meter.take(W_S);
      const { state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: false });
      simBeats++;
      trace.push({ state: s, report });
      if (!putsAccepted(e, n, report)) return 'no';
      if (n === Ha) ok = report.handovers.some((h) => h.roleId === roleId && h.ok);
      state = s;
    }
    if (!ok) return 'no';
    // (ii) 원래 성공하던 다른 교대 유지
    guard ??= handoverGuard(level, plan, sim, idx, meter);
    const g = guard.check(e, () => false, meter, { exclude: roleId, touched: false, pre: trace });
    if (!g) return null;
    if (g.invalid) return 'no';
    if (g.breaks) return { reject: { why: 'breaks', breaks: g.breaks, failure: null, raised: null } };
    // (iii)·(iv) 판정 진행
    verifier ??= makeVerifier(level, sim, idx, untilBeat);
    const v = verifier.run(e, Ha, meter, own);
    if (!v) return null;
    if (v.invalid) return 'no';
    if (v.failure) return { reject: { why: 'failure', breaks: null, failure: v.failure, raised: null } };
    if (v.raised) return { reject: { why: 'raised', breaks: null, failure: null, raised: v.raised } };
    return { ok: { breaks: null, failure: null, raised: null, residual: v.residual, coFailures: v.coFailures, cut: v.cut } };
  };
  const startAct: Action = { type: 'start', wheel };
  const out: WheelStartProbe = {
    roleId,
    handoverBeat: Ha,
    wheel,
    start: null,
    retune: null,
    relinked: null,
    tries: 0,
    simBeats: 0,
    exhausted: false,
    check: null,
    rejected,
    untilBeat,
  };
  const done = (): WheelStartProbe => ({ ...out, tries, simBeats, exhausted: out.start || out.retune || out.relinked ? false : exhausted });
  const keep = (r: WheelStartReject) => {
    if (rejected.length < REJECT_KEEP) rejected.push(r);
  };
  for (const sl of slots) {
    const r = test({ drop: [], put: [{ beat: sl.beat, actor: sl.actor, action: startAct }] });
    if (r === null) {
      exhausted = true;
      return done();
    }
    if (r === 'no') continue;
    if ('reject' in r) {
      keep({ kind: 'start', start: sl, retune: null, relinked: null, ...r.reject });
      continue;
    }
    out.start = sl;
    out.check = r.ok;
    return done();
  }
  // 가동만으로 안 되면: 그 바퀴의 마지막 받아들여진 조정(박 < Ha)의 위상을 바꾸고 다시
  let tune: { i: number; beat: number; actor: ActorId; period: number; phase: number } | null = null;
  plan.entries.forEach((e, i) => {
    const a = e.action;
    if (a.type !== 'tune' || a.wheel !== wheel || lastIdx.get(keyOf(e.beat, e.actor)) !== i || e.beat >= Ha || e.beat < 1) return;
    if (!accepted(sim.reports[e.beat - 1], e.actor, 'tune')) return;
    if (!tune || e.beat >= tune.beat) tune = { i, beat: e.beat, actor: e.actor, period: a.period, phase: a.phase };
  });
  const tn = tune as { i: number; beat: number; actor: ActorId; period: number; phase: number } | null;
  if (tn) {
    const base = plan.entries[tn.i]!.action as Extract<Action, { type: 'tune' }>;
    for (let p = 0; p < tn.period; p++) {
      if (p === tn.phase) continue;
      for (const sl of slots) {
        if (sl.beat === tn.beat && sl.actor === tn.actor) continue;
        const r = test({
          drop: [],
          put: [
            { beat: tn.beat, actor: tn.actor, action: { ...base, phase: p } },
            { beat: sl.beat, actor: sl.actor, action: startAct },
          ],
        });
        if (r === null) {
          exhausted = true;
          return done();
        }
        if (r === 'no') continue;
        const rt = { entryIndex: tn.i, beat: tn.beat, actor: tn.actor, period: tn.period, phase: p };
        if ('reject' in r) {
          keep({ kind: 'retune', start: sl, retune: rt, relinked: null, ...r.reject });
          continue;
        }
        out.retune = { ...rt, start: sl };
        out.check = r.ok;
        return done();
      }
    }
  }
  // 그래도 안 되면(연결된 장치 자체가 목표와 안 맞음): 그 연결 예약을 다른 작동기로 옮겨 걸고 가동
  const rl = opts?.relink;
  const le = rl ? plan.entries[rl.entryIndex] : undefined;
  if (rl && le && le.action.type === 'attach' && le.beat < Ha && lastIdx.get(keyOf(le.beat, le.actor)) === rl.entryIndex) {
    const la = le.action;
    for (const act of rl.actuators) {
      if (act === la.actuator) continue;
      for (const sl of slots) {
        if (sl.beat === le.beat && sl.actor === le.actor) continue;
        const r = test({
          drop: [],
          put: [
            { beat: le.beat, actor: le.actor, action: { ...la, actuator: act } },
            { beat: sl.beat, actor: sl.actor, action: startAct },
          ],
        });
        if (r === null) {
          exhausted = true;
          return done();
        }
        if (r === 'no') continue;
        const rk = { entryIndex: rl.entryIndex, beat: le.beat, actor: le.actor, actuator: act };
        if ('reject' in r) {
          keep({ kind: 'relink', start: sl, retune: null, relinked: rk, ...r.reject });
          continue;
        }
        out.relinked = { ...rk, start: sl };
        out.check = r.ok;
        return done();
      }
    }
  }
  return done();
}

/**
 * 판정 보고서의 서브포즈 인사 분류로 인사 누적(bowTrack)을 upto 박 끝까지 다시 쌓는다 — engine stepBeat 의 인사 분류열 갱신과 같은 규칙(R-8.2).
 * blameSuspicion 이 구조 시뮬레이션 states(인사 누적 없음)로 마지막 박 반사실을 돌릴 때 쓴다. index.ts 로 내보내지 않는 내부 도우미(테스트가 엔진과 대조).
 */
export function replayBowTrack(reports: readonly BeatReport[], upto: number): BowTrack {
  const bt: BowTrack = { last: 'N', pendingStartBeat: null, completed: [] };
  for (let n = 1; n <= upto; n++) {
    const rep = reports[n - 1];
    if (!rep) break;
    for (const sj of rep.subposes) {
      const c = sj.bowClass;
      if (c === 'B' && bt.last !== 'B') {
        bt.pendingStartBeat = n;
        bt.last = 'B';
      } else if (c === 'N' && bt.last === 'B') {
        bt.completed.push({ startBeat: bt.pendingStartBeat ?? n, endBeat: n });
        bt.pendingStartBeat = null;
        bt.last = 'N';
      }
    }
  }
  return bt;
}

/**
 * 의심 반사실 지목(8단계 G5, 안내 전용): 의심 한도 도달(SUSPICION, failBeat)을 일으킨 계획 행동 하나를 찾는다.
 *
 * 정의:
 *  - failBeat 박 보고서의 의심(suspicionAfter)이 한도(level.suspicionLimit) 미만이거나 범위 밖이면 null.
 *  - runs(의심 연속 구간): 1..failBeat 중 의심이 오른 박(오차 errorAdded·노출 exposureAdded > 0)을 박 순으로 묶는다. 다음 의심 박 n 은
 *    직전 의심 박의 바로 다음 박이거나(n − 직전 = 1), n 에 부위 큐가 실패한 역할 r 이 이 구간에서 마지막으로 실패한 박과의 차가
 *    r 의 필수 박 주기 이하이면 같은 구간(예: 꼬리 홀수 박마다·턱 4박마다 실패는 한 구간). added = 구간 안 오차·노출 합.
 *    peak = added 가 가장 큰 구간(같으면 이른 것), S = peak.from.
 *  - 의심 장치 Z: 오차 박마다 부위 큐가 실패한 역할의 판정 장면(필수 큐 = 지정 서브포즈, 걸쇠 유지 = q0~q3)에서 그 부위 창에 그림자가 닿는
 *    비고정 작동기 + 그 역할이 그 박 전에 교대했으면(사전 설치 역할은 0박) 그 교대 장치 D + 그 작동기에 걸린 못·캠 + 그 동력 바퀴.
 *  - 후보 = 계획에서 받아들여진 유효 항목((박, 배우) 키의 마지막) 중 박 < failBeat 이고 종류가 install·shift·attach·tune·start·stop 인 것.
 *    focus = 대상이 Z 에 닿음(blameRoleCue 와 같은 닿음 규칙). noop 은 blameRoleCue 와 같다(시험 안 함, fixes = false).
 *  - 시험 순서(= candidates 배열 순서): focus 후보 먼저, 그다음 나머지. 각 무리 안에서 S 직전부터 — 박 < S 는 박 내림차순, 그다음 박 ≥ S 는
 *    박 오름차순(S 에 가까운 것부터), 같은 박이면 계획 순서.
 *  - 반사실: 후보 하나를 뺀 계획을 (그 박 − 1) 상태부터 failBeat 까지 judge=true 로 진행한다. 시작 상태의 의심은 판정 보고서의
 *    suspicionAfter(박 − 1)로 맞춘다(states 가 구조 시뮬레이션이어도 같은 답). failBeat 가 마지막 박이고 인사 판정이 있으면 인사 누적도
 *    보고서에서 다시 쌓는다. '고쳐짐' = 다시 진행한 박(후보 박..failBeat)에 실패(FailRecord)가 하나도 없고 failBeat 의심 < 한도.
 *    원래 진행과 상태가 같아지면(의심·인사 누적 제외) 그 뒤 의심 증가·실패는 원래와 같다 — 원래 보고서로 마저 셈한다(인사 판정 박이면 하지 않음).
 *    실패가 나면 그 자리에서 멈춘다(after = null). 원래 계획에 failBeat 전 실패(MISSED_BUS 등)가 이미 있으면 그 실패 박 뒤의 후보는
 *    빼도 그 실패가 남으므로 시험하지 않고 fixes = false(tested = false, noop 아님)로 둔다.
 *  - 첫 '고쳐짐' = culprit(그 뒤 후보는 시험하지 않음 — fixes = null). opts.maxSims(기본 8)·opts.maxSimBeats(기본 없음, 시험마다
 *    최대 길이 failBeat − 박 + 1)까지만 시험하고, 다 써도 없으면 culprit = null·exhausted = true.
 *
 * 8단계 보완(처방 따라하기 막는 결함 B1 — 의심 반사실이 실패한 교대의 장치 자체를 빼라고 처방해, 따르면 그 교대가 영영 불가):
 *  - 교대 보존 검사(handoverGuard): 판정 진행 전에 판정 없이(judge=false) 편집 박부터 그 역할 교대 박까지 진행해,
 *    (a) 원래 성공하던 교대(편집 박 뒤)는 반사실에서도 그 박 이하에 성공해야 하고, (b) 원래 실패하던 교대라도 편집이 그 역할 교대 장치
 *    (교대 박 시작에 연결된 작동기 중 그 박 장면 q0~q3 에서 부위 창에 그림자가 닿는 것 + 그 못·캠·동력 바퀴)에 닿으면 반사실에서 그 교대가
 *    성공해야 '고쳐짐'이다. 걸리면 tested = true·fixes = false·breaks = {역할, 교대 박}(판정 진행 없음 — sims 에 넣지 않음).
 *    [9단계 H1] 교대 장치는 위상 무관(phaseFreeHandoverDevices — 그 장치의 바퀴 위상 0..주기−1 가정 장면까지)으로 정한다. 8단계에는 실제 장면만 보아
 *    위상이 틀려 교대 박에 창 밖에 있는 장치가 빠졌고, 그 장치의 연결·설치를 빼라는 처방이 나왔다(R144·R155·R31).
 *  - [9단계 H2] opts.budget(패널 공유 예산): 판정 진행 1박 = judged, 교대 보존 검사 1박 = structural. 후보마다 판정 진행 최대 비용
 *    ((failBeat − 박 + 1) × judged)이 남은 예산을 넘으면 교대 보존 검사도 하지 않고 건너뛴다(exhausted — 더 늦은 박의 후보는 시험될 수 있음).
 *    성공한 (b) 교대는 secured(culprit 의 것만 결과에).
 *  - 값 바꾸기 가정 시험: 교대를 앞둔 역할(그 후보 박 기준)의 교대 장치에 닿는 조정·설치 후보 바로 뒤에, 같은 (박, 배우) 항목의 값만 바꾼 후보를 둔다
 *    (조정 = 같은 주기·다른 위상 오름차순, 설치 = 그 배우가 그 박에 설치할 수 있는 다른 칸, 지금 칸에서 가까운 순). change 에 그 값.
 *  - 넣기 가정 시험: 교대를 앞둔 역할의 교대 장치 바퀴가 의심 장치 Z 에도 들고 min(S, 교대 박) 전 받아들여진 조정이 없으면(조정을 빠뜨림)
 *    그 전 빈 칸(그 박에 항목이 없고 손이 닿고 그 조정이 받아들여지는 배우 — 그 바퀴를 다룬 배우 먼저, 박 내림차순, 바퀴마다 최대 2칸)에
 *    같은 주기·다른 위상 조정을 넣은 후보(inserted = true, entryIndex = −1)를 focus 무리 끝에 둔다.
 *  - 바꾼·넣은 행동이 받아들여지지 않으면 시험하지 않음(fixes = false). opts.maxProbeBeats = 교대 보존 검사 진행 박 예산(기본 없음).
 *  - opts.prefer: 그 (박, 배우) drop 후보를 맨 앞에서 시험(I-c — 실패 패널이 역할 큐 culprit 이 의심도 내리는지 확인할 때).
 *
 * sim: 같은 계획. reports 는 판정한 것(judge=true)이어야 하고 failBeat 까지 있어야 한다. states 는 구조 시뮬레이션(judge=false)이어도 된다
 * (failBeat 뒤 교대 박의 원래 교대 판정은 states 에서 그 박만 다시 진행해 얻는다 — states 는 계획 끝까지 있어야 한다).
 */
export function blameSuspicion(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  failBeat: number,
  opts?: SuspicionOptions,
): SuspicionBlame | null {
  const reports = sim.reports;
  if (!Number.isInteger(failBeat) || failBeat < 1 || failBeat > reports.length || failBeat > sim.states.length - 1) return null;
  const limitS = level.suspicionLimit;
  const suspicion = reports[failBeat - 1]!.suspicionAfter;
  if (!(suspicion >= limitS)) return null;
  const maxSims = Math.max(0, Math.floor(opts?.maxSims ?? 8));
  const maxSimBeats = opts?.maxSimBeats ?? Infinity;
  const ix = levelIndex(level);
  const idx = indexPlan(plan);
  const meter = new Meter(opts?.budget);

  // 1. 의심 연속 구간
  const runs: SuspicionRun[] = [];
  let cur: { run: SuspicionRun; roles: Set<RoleId>; last: Map<RoleId, number> } | null = null;
  const closeRun = () => {
    if (!cur) return;
    cur.run.roles = level.roles.filter((r) => cur!.roles.has(r.id)).map((r) => r.id);
    runs.push(cur.run);
  };
  for (let n = 1; n <= failBeat; n++) {
    const rep = reports[n - 1]!;
    const added = rep.errorAdded + rep.exposureAdded;
    if (!added) continue;
    const failing = level.roles.filter((r) => rep.cueChecks.some((c) => c.roleId === r.id && !c.ok)).map((r) => r.id);
    const join =
      !!cur &&
      (n - cur.run.to === 1 ||
        failing.some((id) => {
          const lb = cur!.last.get(id);
          return lb !== undefined && n - lb <= ix.role.get(id)!.required.period;
        }));
    if (!join) {
      closeRun();
      cur = { run: { from: n, to: n, added: 0, roles: [] }, roles: new Set(), last: new Map() };
    }
    cur!.run.to = n;
    cur!.run.added += added;
    for (const id of failing) {
      cur!.roles.add(id);
      cur!.last.set(id, n);
    }
  }
  closeRun();
  let peak: SuspicionRun | null = null;
  for (const r of runs) if (!peak || r.added > peak.added) peak = r;
  const S = peak?.from ?? failBeat;

  // 2. 의심 장치 Z
  const roleH = new Map<RoleId, number | null>();
  for (const role of level.roles) {
    let h: number | null = preinstalledRole(level, role.id) ? 0 : null;
    for (let n = 1; n <= failBeat && h === null; n++) if (reports[n - 1]!.handovers.some((x) => x.roleId === role.id && x.ok)) h = n;
    roleH.set(role.id, h);
  }
  const dOf = new Map<RoleId, BlameDevices | null>();
  const zActs = new Set<ToolId>();
  const zSigs = new Set<ToolId>();
  const zWheels = new Set<SourceId>();
  const addDevices = (d: BlameDevices) => {
    for (const a of d.actuators) zActs.add(a);
    for (const s of d.signals) zSigs.add(s);
    for (const w of d.wheels) zWheels.add(w);
  };
  for (let n = 1; n <= failBeat; n++) {
    const rep = reports[n - 1]!;
    if (!rep.errorAdded) continue;
    const bad = rep.cueChecks.filter((c) => !c.ok);
    const prev = sim.states[n - 1];
    if (!bad.length || !prev) continue;
    const rb = resolveBeat(level, prev, idx.get(n) ?? {}, n);
    const scenes = new Map<Subpose, Scene>();
    const found = new Set<ToolId>();
    for (const cc of bad) {
      const role = ix.role.get(cc.roleId);
      if (!role) continue;
      const qs = judgedSubposes(level, cc.roleId, cueKind(cc)).map((q) => {
        let sc = scenes.get(q);
        if (!sc) scenes.set(q, (sc = sceneFromResolved(level, rb, q)));
        return sc;
      });
      inWindow(level, qs, role.partId, prev, found);
      const h = roleH.get(cc.roleId);
      if (h !== null && h !== undefined && h < n) {
        if (!dOf.has(cc.roleId)) dOf.set(cc.roleId, handoverDeviceSet(level, plan, sim.states, cc.roleId, h));
        const d = dOf.get(cc.roleId);
        if (d) addDevices(d);
      }
    }
    addDevices(devicesOf(level, prev, found));
  }
  const focusDevices: BlameDevices = {
    actuators: byTools(level, zActs),
    signals: byTools(level, zSigs),
    wheels: level.wheels.filter((w) => zWheels.has(w.id)).map((w) => w.id),
  };
  const zset = setsOf(focusDevices);

  // 3. 후보·시험 순서
  const stepCands = stepBuilder(plan, sim)(1, failBeat, () => true);
  // H2: 남은 예산으로 가장 짧은 시험(가장 늦은 후보 박..failBeat 판정 진행)도 못 하면 교대 보존 검사 준비(위상 무관 장치 계산)도 하지 않는다
  const latest = stepCands.reduce((m, c) => Math.max(m, c.beat), 0);
  if (opts?.budget && stepCands.length && !meter.can((failBeat - latest + 1) * W_J)) {
    meter.miss();
    const rest: SuspicionCandidate[] = stepCands.map((c) => ({ ...c, focus: touchesDevices(c.action, zset), after: null, change: null, inserted: false, breaks: null }));
    return { failBeat, limit: limitS, suspicion, culprit: null, candidates: rest, after: null, runs, peak, focusDevices, secured: [], sims: 0, exhausted: true, simBeats: 0, probeBeats: 0, coFailures: [] };
  }
  const guard = handoverGuard(level, plan, sim, idx, meter);
  const base: SuspicionCandidate[] = stepCands.map((c) => ({
    ...c,
    focus: touchesDevices(c.action, zset),
    after: null,
    change: null,
    inserted: false,
    breaks: null,
  }));
  const rank = (c: SuspicionCandidate): [number, number, number] => [c.focus ? 0 : 1, c.beat < S ? 0 : 1, c.beat < S ? S - c.beat : c.beat - S];
  base.sort((x, y) => {
    const a = rank(x);
    const b = rank(y);
    return a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || x.entryIndex - y.entryIndex;
  });
  // I-c: 먼저 시험할 drop 후보(실패 패널의 교대 뒤 역할 큐 culprit)를 맨 앞으로
  const prefer = opts?.prefer ?? [];
  if (prefer.length) {
    const isPref = (c: SuspicionCandidate) => prefer.some((p) => p.beat === c.beat && p.actor === c.actor);
    const head = base.filter(isPref);
    if (head.length) base.splice(0, base.length, ...head, ...base.filter((c) => !isPref(c)));
  }
  // B1 값 바꾸기 가정 시험: 교대를 앞둔 역할의 교대 장치(G)에 닿는 조정·설치는 drop 바로 뒤에 값만 바꾼 후보를 둔다
  //  - 조정: 같은 바퀴·같은 주기, 위상 0..주기−1(지금 위상 제외, 오름차순)
  //  - 설치: 그 배우가 그 박 시작 상태에서 설치할 수 있는 칸(legalActions) 중 지금 칸 제외, 지금 칸에서 가까운 순(행·열 차 합, 레일·열 순)
  const cands: SuspicionCandidate[] = [];
  for (const c of base) {
    cands.push(c);
    const a = c.action;
    if (a.type !== 'tune' && a.type !== 'install') continue;
    const pend = guard.pending(c.beat).filter((x) => touchesDevices(a, x.dev));
    if (!pend.length) continue;
    const mk = (change: SuspicionChange, action: Action): void => {
      cands.push({ ...c, action, noop: false, tested: false, fixes: null, after: null, change, inserted: false, breaks: null });
    };
    if (a.type === 'tune') {
      for (let p = 0; p < a.period; p++) if (p !== a.phase) mk({ kind: 'tune', period: a.period, phase: p }, { ...a, phase: p });
    } else {
      const st = sim.states[c.beat - 1]!;
      const cells = legalActions(level, st, c.actor, c.beat)
        .filter((x): x is Extract<Action, { type: 'install' }> => x.type === 'install' && x.tool === a.tool && !(x.cell.r === a.cell.r && x.cell.c === a.cell.c))
        .map((x) => x.cell)
        .sort((u, v) => Math.abs(u.r - a.cell.r) + Math.abs(u.c - a.cell.c) - (Math.abs(v.r - a.cell.r) + Math.abs(v.c - a.cell.c)) || u.r - v.r || u.c - v.c);
      for (const cell of cells) mk({ kind: 'install', cell: { r: cell.r, c: cell.c } }, { ...a, cell: { r: cell.r, c: cell.c } });
    }
  }
  // B1 넣기 가정 시험: 교대를 앞둔 역할(1박 기준)의 교대 장치 바퀴 중 의심 장치(Z)인 것에 min(S, T) 전 받아들여진 조정이 없으면
  // (조정을 빠뜨림) 그 전 빈 칸(박 내림차순, 바퀴마다 최대 INSERT_SLOTS 칸 — 그 바퀴를 다룬 배우 먼저, 손이 닿는 배우만)에
  // 같은 주기·다른 위상(오름차순) 조정을 넣어 본다 — focus 무리 끝(나머지 후보 앞)에 둔다.
  {
    const ins: SuspicionCandidate[] = [];
    const lastI = new Map<string, number>();
    plan.entries.forEach((e, i) => lastI.set(keyOf(e.beat, e.actor), i));
    const seen = new Set<string>();
    for (const pr of guard.pending(0)) {
      const lim = Math.min(S, pr.T);
      for (const w of level.wheels) {
        if (!pr.dev.wheels.has(w.id) || !zset.wheels.has(w.id) || seen.has(w.id)) continue;
        const tuned = base.some((c) => c.action.type === 'tune' && c.action.wheel === w.id && c.beat < lim);
        if (tuned) continue;
        seen.add(w.id);
        // 넣을 배우: 그 바퀴를 다룬(연결·가동·정지·조정) 배우 먼저, 그다음 레벨 배우 순
        const owners = new Set(base.filter((c) => (c.action.type === 'attach' ? c.action.source : wheelTarget(c.action)) === w.id).map((c) => c.actor));
        const order = [...level.actors.filter((a) => owners.has(a.id)), ...level.actors.filter((a) => !owners.has(a.id))];
        let k = 0;
        for (let n = Math.min(lim, failBeat) - 1; n >= 1 && k < INSERT_SLOTS; n--) {
          const st = sim.states[n - 1];
          const ws = st?.wheels[w.id];
          if (!st || !ws) continue;
          for (const ac of order) {
            if (k >= INSERT_SLOTS) break;
            const cell = st.actors[ac.id]?.cell;
            if (!cell || lastI.has(keyOf(n, ac.id)) || chebyshev(cell, w.cell) > REACH) continue;
            // 그 박 시작 상태에서 받아들여질 조정만(필수 박 연기 중·손 닿지 않음 등은 칸으로 세지 않음)
            if (!validateAction(level, st, ac.id, { type: 'tune', wheel: w.id, period: ws.period, phase: (ws.phase + 1) % ws.period }, n).ok) continue;
            k++;
            const before: BlameBefore = { kind: 'wheel', wheel: w.id, period: ws.period, phase: ws.phase, running: ws.running };
            for (let p = 0; p < ws.period; p++) {
              if (p === ws.phase) continue;
              const action: Action = { type: 'tune', wheel: w.id, period: ws.period, phase: p };
              ins.push({ entryIndex: -1, beat: n, actor: ac.id, action, noop: false, tested: false, fixes: null, before, focus: true, after: null, change: { kind: 'tune', period: ws.period, phase: p }, inserted: true, breaks: null });
            }
          }
        }
      }
    }
    if (ins.length) {
      const at = cands.findIndex((c) => !c.focus);
      cands.splice(at < 0 ? cands.length : at, 0, ...ins);
    }
  }

  // 4. 반사실
  const needBow = !!level.bow && failBeat === level.totalBeats;
  const origKeyAt = origKeys(sim.states);
  const origSusp = (n: number) => (n >= 1 ? reports[n - 1]!.suspicionAfter : 0);
  let simBeats = 0;
  let probeBeats = 0;
  const editOf = (c: SuspicionCandidate): PlanEdit =>
    c.change ? { drop: [], put: [{ beat: c.beat, actor: c.actor, action: c.action }] } : { drop: [{ beat: c.beat, actor: c.actor }], put: [] };
  // 10단계 [J4]: failBeat 박의 같은 박 동반 실패(원래 판정에도 failBeat 에 있던 같은 사유·역할·배우의 실패 — 의심 한도 실패 자신은 제외)는 새 실패로 세지 않는다
  const fbFails = reports[failBeat - 1]!.failures;
  const sameF = (a: FailLike, b: FailLike) => a.reason === b.reason && (a.roleId ?? null) === (b.roleId ?? null) && (a.actorId ?? null) === (b.actorId ?? null);
  const isCo = (n: number, f: FailLike) => n === failBeat && f.reason !== 'SUSPICION' && fbFails.some((o) => sameF(o, f));
  const coOf = (n: number, fl: readonly FailLike[]): CoFailure[] =>
    fl.filter((f) => isCo(n, f)).map((f) => ({ beat: n, reason: f.reason, ...(f.roleId ? { roleId: f.roleId } : {}), ...(f.actorId ? { actorId: f.actorId } : {}) }));
  const counterfactual = (c: SuspicionCandidate): { ok: boolean; after: number | null; co: CoFailure[] } => {
    const b = c.beat;
    const edit = editOf(c);
    let state: SimState = { ...sim.states[b - 1]!, suspicion: origSusp(b - 1) };
    if (needBow) state = { ...state, bowTrack: replayBowTrack(reports, b - 1) };
    for (let n = b; n <= failBeat; n++) {
      meter.take(W_J);
      const { state: s, report } = stepBeat(level, state, editedActs(idx, edit, n), { judge: true });
      simBeats++;
      if (report.failures.some((f) => !isCo(n, f))) return { ok: false, after: null, co: [] };
      if (!needBow && n < failBeat) {
        const ok = origKeyAt(n);
        if (ok !== null && ok === mechKey(s)) {
          // 합류: 남은 박의 의심 증가·실패는 원래와 같다(SUSPICION 은 다시 셈). failBeat 박의 원래 실패(의심 한도 제외)는 동반 실패
          const after = s.suspicion + (origSusp(failBeat) - origSusp(n));
          let other = false;
          for (let m = n + 1; m <= failBeat && !other; m++) other = reports[m - 1]!.failures.some((f) => f.reason !== 'SUSPICION' && !isCo(m, f));
          return { ok: !other && after < limitS, after, co: other ? [] : coOf(failBeat, fbFails) };
        }
      }
      if (n === failBeat) return { ok: s.suspicion < limitS, after: s.suspicion, co: coOf(n, report.failures) };
      state = s;
    }
    return { ok: state.suspicion < limitS, after: state.suspicion, co: [] };
  };

  // 원래 계획에서 failBeat 전에 이미 난 실패(MISSED_BUS 등)의 첫 박 — 그 뒤 박의 후보는 빼도 그 실패가 그대로라 고쳐질 수 없다
  let preFail = Infinity;
  for (let n = 1; n < failBeat && preFail === Infinity; n++) if (reports[n - 1]!.failures.length) preFail = n;

  const maxProbeBeats = opts?.maxProbeBeats ?? Infinity;
  let culprit: SuspicionCandidate | null = null;
  let after: number | null = null;
  let secured: RoleBeat[] = [];
  let coFailures: CoFailure[] = [];
  let sims = 0;
  let exhausted = false;
  for (const c of cands) {
    if (c.noop || culprit) continue;
    if (c.beat > preFail) {
      c.fixes = false; // 시험 안 함(앞선 실패가 남음)
      continue;
    }
    if (sims >= maxSims || simBeats + (failBeat - c.beat + 1) > maxSimBeats) {
      exhausted = true;
      continue;
    }
    // H2: 판정 진행 최대 비용이 남은 예산을 넘으면 교대 보존 검사도 하지 않는다(뒤 후보 중 더 짧은 것은 시험될 수 있음)
    if (!meter.can((failBeat - c.beat + 1) * W_J)) {
      meter.miss();
      exhausted = true;
      continue;
    }
    // B1 교대 보존 검사(판정 없는 진행 — 싸다). 걸리면 판정 진행 없이 '안 고쳐짐'
    const g = guard.check(editOf(c), (d) => touchesDevices(c.action, d), meter, { maxBeats: maxProbeBeats - probeBeats });
    if (!g) {
      exhausted = true;
      continue;
    }
    probeBeats += g.beats;
    if (g.invalid) {
      c.fixes = false; // 바꾼 값이 받아들여지지 않음(시험 안 함)
      continue;
    }
    c.tested = true;
    if (g.breaks) {
      c.fixes = false;
      c.breaks = g.breaks;
      continue;
    }
    if (!meter.can((failBeat - c.beat + 1) * W_J)) {
      // 교대 보존 검사가 예산을 써서 판정 진행이 남지 않음 — 확인 못 함
      meter.miss();
      c.tested = false;
      exhausted = true;
      continue;
    }
    sims++;
    const r = counterfactual(c);
    c.fixes = r.ok;
    c.after = r.after;
    if (r.ok) {
      culprit = c;
      after = r.after;
      secured = g.secured;
      coFailures = r.co;
    }
  }
  if (culprit) exhausted = false;

  return {
    failBeat,
    limit: limitS,
    suspicion,
    culprit,
    candidates: cands,
    after,
    runs,
    peak,
    focusDevices,
    secured,
    sims,
    exhausted,
    simBeats,
    probeBeats,
    coFailures,
  };
}

// ───────────── 9단계 [H3]: 교대 실패 반사실 지목 ─────────────

/** blameHandover 편집의 값: 조정 값(바꾸기·넣기), 설치·옮기기 칸 바꾸기, 가동 넣기(멈춘 바퀴 — probeWheelStart 재사용) */
export type HandoverChange =
  | { kind: 'tune'; period: number; phase: number }
  | { kind: 'install'; cell: CellRef }
  | { kind: 'shift'; cell: CellRef }
  | { kind: 'start' };

/**
 * blameHandover 후보(시험 순서대로) — 계획 항목 하나의 편집.
 *  - removed = true: 그 (박, 배우) 항목 빼기(action = 원래 행동)
 *  - change ≠ null·inserted = false: 그 항목 값만 바꾸기(action = 바꾼 행동, entryIndex = 원래 항목)
 *  - inserted = true: 그 박에 항목이 없던 배우에게 행동 넣기(entryIndex = −1, action = 넣은 행동)
 */
export interface HandoverCandidate extends BlameStepCandidate {
  removed: boolean;
  change: HandoverChange | null;
  inserted: boolean;
  /** 함께 넣는 '가동'(멈춘 바퀴의 probeWheelStart retune 재사용 — 조정 값 바꾸기 + 가동 넣기). 없으면 null */
  alsoStart: WheelStartAt | null;
  /** 판정 없는 반사실에서 그 역할 교대가 (교대 박 이하에) 성공했나. 시험 안 했으면 null */
  handoverOk: boolean | null;
  /** 성공한 교대 박(handoverOk 일 때) */
  handoverAt: number | null;
  /** 교대 보존 검사에서 잃은 다른 역할 교대(원래 성공하던 것) */
  breaks: RoleBeat | null;
  /** 판정 확인(편집 박..교대 박)에서 처음 난 실패 — 있으면 '고쳐짐' 아님 */
  failure: { beat: number; reason: FailReason } | null;
  /**
   * 9단계 보완(R211): 교대 박 뒤 untilBeat 까지 이어 간 첫 실패 박에 의심 한도 실패가 있고 그 박 의심이 원래 판정(sim.reports)보다 높음 —
   * 편집이 의심을 늘려 패널 실패 박 이하에서 의심 한도 실패를 만듦(또는 키움) → '고쳐짐' 아님. suspicion = 편집 반사실 값, orig = 원래 값. 없으면 null.
   */
  raised: { beat: number; suspicion: number; orig: number } | null;
  /**
   * 10단계 [J3]: '고쳐짐'으로 확인된 후보의 잔여(교대 박 뒤 untilBeat 까지 처음 난 실패 — coFailure 는 J4 동반 실패뿐)·이어 가기 중단(예산).
   * 같은 항목의 값 후보끼리 고를 때 쓴다(잔여 없음 > 잔여 박이 가장 늦음 > 먼저 시험). 시험하지 않았거나 고쳐지지 않았으면 undefined.
   */
  residual?: HandoverResidual | null;
  residualCut?: boolean;
}

/** culprit 편집을 넣은 반사실을 교대 박 뒤 untilBeat 까지 판정 진행해 처음 난 실패 */
export interface HandoverResidual {
  beat: number;
  reason: FailReason;
  roleId?: RoleId;
  actorId?: ActorId;
  /**
   * 10단계 [J4]: true = 그 박(패널 실패 박 Fp)에 남은 실패가 모두 같은 박 동반 실패(원래 판정에도 Fp 에 있던 같은 사유·역할·배우의 실패 — 그 패널의 다른 항목)뿐.
   * 이 편집이 만든 실패가 아니므로 '이것만 고치면 … 다시 멈춤' 대신 '(같은 박 … 실패는 이 패널의 다른 항목 — 따로 고침)'. 없거나 false 면 이 편집 뒤 처음 난 실패.
   */
  coFailure?: boolean;
}

export interface HandoverBlame {
  roleId: RoleId;
  /** 고치려는 교대 시도 박(원래 계획에서 실패) */
  handoverBeat: number;
  /** 그 박 시작에 그 역할을 쥔 배우 */
  actorId: ActorId | null;
  /** 대상 = 그 교대의 위상 무관 교대 장치(phaseFreeHandoverDevices) + 신호·바퀴 */
  devices: BlameDevices;
  /** 시험 순서(아래 계약). noop 빼기도 들어 있다(시험 안 함, fixes = false) */
  candidates: HandoverCandidate[];
  /** 처음으로 '고쳐짐'이 확인된 후보(없으면 null) */
  culprit: HandoverCandidate | null;
  /** culprit 반사실에서 그 교대가 성공함(= culprit ≠ null) */
  handoverOk: boolean;
  /** culprit 반사실을 교대 박 뒤 untilBeat 까지 판정 진행해 처음 난 실패. 없거나 culprit 이 없으면 null */
  residual: HandoverResidual | null;
  /** residual 을 찾다가 예산이 모자라 멈춤(residual = null 은 '모름') */
  residualExhausted: boolean;
  /** 판정 없는 반사실 시험 수 · 판정 확인 수 */
  sims: number;
  judgedSims: number;
  /** 판정 없는 진행 박 합 · 판정 진행 박 합(residual 포함) */
  simBeats: number;
  judgedBeats: number;
  /** culprit 없이 maxSims·예산 때문에 시험하지 못한 후보가 남음 */
  exhausted: boolean;
  /** 10단계 [J4]: culprit 반사실의 패널 실패 박(Fp) 동반 실패 — 없거나 culprit 이 없으면 [](엔진은 늘 채운다 — 선택 필드는 UI 테스트의 손 만든 값 호환용) */
  coFailures?: CoFailure[];
}

export interface HandoverBlameOptions {
  /** 패널 공유 예산(없으면 제한 없음) */
  budget?: BlameBudget;
  /** 판정 없는 반사실 시험 최대 수(기본 24) */
  maxSims?: number;
  /** residual 을 이 박까지 찾는다(기본 sim.reports 끝 = 패널 실패 박) */
  untilBeat?: number;
  /** 멈춘 대상 바퀴: 이미 계산한 probeWheelStart 결과(같은 역할·교대 박·바퀴면 다시 계산하지 않음). undefined 면 필요할 때 계산 */
  wheelStart?: WheelStartProbe | null;
}

/**
 * 교대 실패 반사실 지목(9단계 [H3], 안내 전용 — 판정 값·규칙을 바꾸지 않음): 교대 박 handoverBeat(T)에 실패한 그 역할 교대를
 * 성공시키는 계획 편집 하나를 찾는다.
 *
 *  - null: 역할·박이 범위 밖이거나(T > sim.reports.length 포함 — 패널은 실패 박까지의 보고서를 넘기므로 T ≤ 실패 박), 원래 진행에서
 *    T 박에 그 역할 교대 판정(HandoverCheck)이 없거나(거부·예약 없음) 성공했으면.
 *  - 대상 G = phaseFreeHandoverDevices(T)(H1 — 위상 무관 교대 장치: T 박 시작에 연결된 비고정 작동기 중 그 장치 바퀴 위상 0..주기−1 가정 장면까지
 *    보아 부위 창에 닿는 것) + 그 못·캠·동력 바퀴.
 *  - 후보(= candidates 배열 순서 = 시험 순서):
 *    (1) 계획에서 받아들여진 유효 항목((박, 배우) 키의 마지막) 중 박 < T 이고 stop·start·tune·shift·install·attach 이며 대상이 G 에 닿는 것,
 *        박 내림차순(같은 박이면 계획 순서). 항목마다: 빼기(noop 이면 시험 안 함) → 값 바꾸기 가정 시험
 *        - 조정: 같은 주기·위상 0..주기−1 오름차순(지금 값·그 박 시작 값 제외 — 그 박 시작 값으로 바꾸기는 빼기와 같음), 그다음 다른 허용 주기
 *          (level.wheels[].allowedPeriods 순)·위상 오름차순(같은 제외) — '필요하면 주기도'.
 *        - 설치·옮기기: 그 배우가 그 박 시작 상태에서 그 도구를 놓을(옮길) 수 있는 다른 칸(legalActions) — 지금 칸에서 가까운 순.
 *    (2) 넣기: G 의 바퀴 중 (1) 에 조정 항목이 없는 바퀴(T 전 조정을 빠뜨림) — T 전 가장 늦은 합법 빈 칸 최대 2곳(박 내림차순: 그 박에 항목이 없고
 *        무대에 있으며 손이 닿고 그 박 시작 상태에서 조정이 받아들여지는 배우 — 그 바퀴를 다룬 배우 먼저, 그다음 레벨 배우 순)에
 *        그 박 시작 상태의 주기·위상 0..주기−1(오름차순, 그 박 위상 제외) 조정 넣기.
 *    (3) 멈춘 바퀴: T 박 시작에 멈춘 G 의 바퀴는 probeWheelStart(opts.wheelStart 재사용, 없으면 같은 예산으로 계산) 결과 — start → 그 칸에 가동 넣기,
 *        retune → 그 조정 값 바꾸기 + 그 칸에 가동 넣기(alsoStart). relinked(못·캠 옮겨 걸기)는 쓰지 않는다(교대 처방의 옮겨 걸기 갈래가 맡음).
 *  - '고쳐짐'(셋 다 계산으로 확인):
 *    (i) 판정 없는 반사실(편집 첫 박 − 1 상태부터 T 까지, judge=false — 교대 판정은 늘 계산됨)에서 넣은·바꾼 행동이 모두 받아들여지고
 *        그 역할 교대가 T 이하에서 성공(handoverOk). 마지막 편집 박 뒤 원래 진행과 상태가 같아지면 T 에서 원래처럼 실패 — 일찍 '안 됨'.
 *    (ii) 교대 보존 검사(handoverGuard (a) — 원래 성공하던 다른 역할 교대 유지, 대상 역할 제외). 걸리면 breaks.
 *    (iii) 판정 확인: 편집 첫 박부터 T 까지 판정 진행(시작 의심 = 판정 보고서 값)에서 실패(FailRecord)가 하나도 없음. 있으면 failure.
 *    (iv) 9단계 보완(R211 — 처방 따라하기 막는 결함): (iii) 을 T 뒤 untilBeat(패널 실패 박)까지 이어 가 처음 난 실패 박에 의심 한도 실패(SUSPICION)가 있고
 *        그 박 의심이 원래 판정(sim.reports)의 그 박 의심보다 높으면 '고쳐짐' 아님(raised = {박, 편집 반사실 의심, 원래 의심}) — 교대는 고쳐도 편집이 의심을 늘려
 *        원래 실패 박 이하에서 의심 한도 실패를 만든(또는 키운) 것이라, 따르면 첫 실패가 앞당겨진다(R211: 33박 4·2 → 4·1 이면 39박 교대 성공, 40박 의심 92 → 100).
 *        원리: 의심은 두 진행 모두에 있는 누적 값이라 '편집이 만든 실패'인지 같은 박 값 비교로 계산해 가린다. 부위 큐·퇴장 뒤 큐 실패는 원래 진행에선 교대 실패에
 *        가려 판정되지 않은(교대 전이라 검사하지 않은) 것일 수 있어 가리지 않는다 — residual(G3 꼬리)로 예고만 한다.
 *        예산이 모자라 이어 가기를 끝까지 못 하면(residualExhausted) (iv) 는 확인하지 못한 채 (i)~(iii) 로 culprit — 처방 문구는 교대 성공만 단정한다.
 *  - 첫 '고쳐짐' = culprit. 그 반사실을 T 뒤 untilBeat 까지 판정 진행으로 이어 가 처음 난 실패 = residual(예산이 모자라 멈추면 residualExhausted).
 *  - 한도: opts.maxSims(기본 24 — (i) 시험 수), opts.budget(패널 공유 예산 — (i)·(ii) 박 = structural, (iii)·residual 박 = judged). 단계마다
 *    그 단계의 최대 비용((i) (T − b + 1)·structural, (iii) (T − b + 1)·judged)이 남은 예산을 넘으면 그 후보를 건너뛴다(뒤 후보는 더 짧을 수 있어 계속 봄).
 *    culprit 없이 건너뛴 후보가 있으면 exhausted. (ii) 는 (i) 이 이미 진행한 박(같은 편집·같은 시작 상태)을 다시 진행하지 않는다(그 박은 예산도 쓰지 않음).
 *
 * sim: 같은 계획. reports 는 판정한 것(judge=true)이고 T 까지 있어야 한다(받아들여짐·시작 의심을 읽음). states 는 구조 시뮬레이션이어도 된다.
 * 입력은 바꾸지 않는다. Date·Math.random 을 쓰지 않는다 — 결과는 (입력, 호출을 시작할 때 남은 예산)의 결정적 함수.
 */
export function blameHandover(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  roleId: RoleId,
  handoverBeat: number,
  opts?: HandoverBlameOptions,
): HandoverBlame | null {
  const ix = levelIndex(level);
  const T = handoverBeat;
  const reports = sim.reports;
  const states = sim.states;
  if (!ix.role.has(roleId) || !Number.isInteger(T) || T < 1 || T > level.totalBeats || T > reports.length || !states[T - 1]) return null;
  const idx = indexPlan(plan);
  const meter = new Meter(opts?.budget);
  const prevT = states[T - 1]!;
  const hcT = reports[T - 1]!.handovers.find((h) => h.roleId === roleId);
  if (!hcT || hcT.ok) return null;
  const actorId = level.actors.find((a) => prevT.actors[a.id]?.boundRole === roleId)?.id ?? hcT.actorId ?? null;
  const untilBeat = Math.max(T, Math.min(opts?.untilBeat ?? reports.length, reports.length, level.totalBeats));
  const maxSims = Math.max(0, Math.floor(opts?.maxSims ?? 24));

  // H2: 남은 예산으로 가장 짧은 판정 확인(교대 박 − 1 ..교대 박)도 못 하면 대상 장치 계산부터 하지 않는다(exhausted)
  if (opts?.budget && !meter.can(2 * (W_S + W_J))) {
    meter.miss();
    return { roleId, handoverBeat: T, actorId, devices: { ...EMPTY_DEVICES }, candidates: [], culprit: null, handoverOk: false, residual: null, residualExhausted: false, sims: 0, judgedSims: 0, simBeats: 0, judgedBeats: 0, exhausted: true, coFailures: [] };
  }
  const devices = phaseFreeDevices(level, plan, prevT, roleId, T, meter);
  const gset = setsOf(devices);
  const build = stepBuilder(plan, sim);
  const base = build(1, T, (a) => touchesDevices(a, gset)).sort((x, y) => y.beat - x.beat || x.entryIndex - y.entryIndex);
  const blank = (c: BlameStepCandidate, over: Partial<HandoverCandidate>): HandoverCandidate => ({
    ...c,
    tested: false,
    fixes: null,
    removed: false,
    change: null,
    inserted: false,
    alsoStart: null,
    handoverOk: null,
    handoverAt: null,
    breaks: null,
    failure: null,
    raised: null,
    ...over,
  });
  const cands: HandoverCandidate[] = [];
  for (const c of base) {
    cands.push(blank(c, { removed: true, fixes: c.noop ? false : null }));
    for (const v of valueVariants(level, states, c, roleId)) cands.push(blank(c, { noop: false, action: v.action, change: v.change }));
  }
  // (2) 넣기: T 전 조정이 없는 대상 바퀴
  {
    const lastI = new Map<string, number>();
    plan.entries.forEach((e, i) => lastI.set(keyOf(e.beat, e.actor), i));
    for (const w of level.wheels) {
      if (!gset.wheels.has(w.id)) continue;
      if (base.some((c) => c.action.type === 'tune' && c.action.wheel === w.id)) continue;
      const owners = new Set(base.filter((c) => (c.action.type === 'attach' ? c.action.source : wheelTarget(c.action)) === w.id).map((c) => c.actor));
      const order = [...level.actors.filter((a) => owners.has(a.id)), ...level.actors.filter((a) => !owners.has(a.id))];
      let k = 0;
      for (let n = T - 1; n >= 1 && k < INSERT_SLOTS; n--) {
        const st = states[n - 1];
        const ws = st?.wheels[w.id];
        if (!st || !ws || ws.period < 1) continue;
        for (const ac of order) {
          if (k >= INSERT_SLOTS) break;
          const cell = st.actors[ac.id]?.cell;
          if (!cell || lastI.has(keyOf(n, ac.id)) || chebyshev(cell, w.cell) > REACH) continue;
          if (!validateAction(level, st, ac.id, { type: 'tune', wheel: w.id, period: ws.period, phase: (ws.phase + 1) % ws.period }, n).ok) continue;
          k++;
          const before: BlameBefore = { kind: 'wheel', wheel: w.id, period: ws.period, phase: ws.phase, running: ws.running };
          for (let p = 0; p < ws.period; p++) {
            if (p === ws.phase) continue;
            const action: Action = { type: 'tune', wheel: w.id, period: ws.period, phase: p };
            cands.push(blank({ entryIndex: -1, beat: n, actor: ac.id, action, noop: false, tested: false, fixes: null, before }, { inserted: true, change: { kind: 'tune', period: ws.period, phase: p } }));
          }
        }
      }
    }
  }
  // (3) 멈춘 대상 바퀴: probeWheelStart 결과 재사용 — 필요할 때(앞 후보로 못 찾았을 때) 계산
  const stopped = level.wheels.filter((w) => gset.wheels.has(w.id) && prevT.wheels[w.id] && !prevT.wheels[w.id]!.running).map((w) => w.id);

  const verifier = makeVerifier(level, sim, idx, untilBeat);
  /** 이 지목의 대상 실패 = 그 역할을 쥔 배우의 막차 놓침(패널 박에 다시 나면 동반 실패가 아니라 잔여) */
  const own: OwnFail = (f) => f.reason === 'MISSED_BUS' && !!actorId && f.actorId === actorId;
  const origKeyAt = origKeys(states);
  let guard: HandoverGuard | null = null;
  const guardOf = () => (guard ??= handoverGuard(level, plan, sim, idx, meter));
  const editOf = (c: HandoverCandidate): PlanEdit => {
    const put: Array<{ beat: number; actor: ActorId; action: Action }> = [];
    if (!c.removed) put.push({ beat: c.beat, actor: c.actor, action: c.action });
    if (c.alsoStart) put.push({ beat: c.alsoStart.beat, actor: c.alsoStart.actor, action: { type: 'start', wheel: (c.action as { wheel: SourceId }).wheel } });
    return { drop: c.removed ? [{ beat: c.beat, actor: c.actor }] : [], put };
  };
  let sims = 0;
  let judgedSims = 0;
  let simBeats = 0;
  let judgedBeats = 0;
  let exhausted = false;
  let culprit: HandoverCandidate | null = null;
  let residual: HandoverResidual | null = null;
  let residualExhausted = false;
  let coFailures: CoFailure[] = [];

  /** (i) 판정 없는 반사실: 교대 성공 박(없으면 null), 넣은 행동 거부면 'invalid'. 진행한 박(상태·보고서)은 trace 에 — (ii) 교대 보존 검사가 다시 진행하지 않고 씀 */
  const structural = (e: PlanEdit, trace: Array<{ state: SimState; report: BeatReport }>): number | null | 'invalid' => {
    const b = editFirst(e);
    const last = editLast(e);
    let state = states[b - 1]!;
    for (let n = b; n <= T; n++) {
      meter.take(W_S);
      simBeats++;
      const { state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: false });
      trace.push({ state: s, report });
      if (!putsAccepted(e, n, report)) return 'invalid';
      if (report.handovers.some((h) => h.roleId === roleId && h.ok)) return n;
      if (n >= last && n < T) {
        const ok = origKeyAt(n);
        if (ok !== null && ok === mechKey(s)) return null; // 원래 진행과 합류 → T 에서 원래처럼 실패
      }
      state = s;
    }
    return null;
  };
  /**
   * 후보 하나 시험: (i) → (ii) → (iii)·(iv)(makeVerifier — 편집 첫 박..T 새 실패 없음, T 뒤 Fp 까지 첫 새 실패가 의심을 늘린 의심 한도 실패가 아님).
   * 'fixed' 면 c.fixes = true·c.residual·c.residualCut 을 채운다. 'skip' = 한도·예산으로 시험하지 못함.
   */
  const tryCand = (c: HandoverCandidate): { check: VerifyRun } | 'no' | 'skip' => {
    const e = editOf(c);
    const b = editFirst(e);
    if (sims >= maxSims) {
      exhausted = true;
      return 'skip';
    }
    // 최대 비용을 단계마다 확인: (i) T − b + 1 박 structural → (ii) 교대 보존 검사(따로 확인) → (iii) T − b + 1 박 judged(확인기가 미리 확인)
    if (!meter.can((T - b + 1) * W_S)) {
      meter.miss();
      exhausted = true;
      return 'skip';
    }
    sims++;
    c.tested = true;
    const trace: Array<{ state: SimState; report: BeatReport }> = [];
    const h = structural(e, trace);
    if (h === 'invalid') {
      c.fixes = false;
      c.tested = false;
      return 'no';
    }
    c.handoverOk = h !== null;
    c.handoverAt = h;
    if (h === null) {
      c.fixes = false;
      return 'no';
    }
    const g = guardOf().check(e, () => false, meter, { exclude: roleId, touched: false, pre: trace });
    if (!g) {
      c.fixes = null;
      exhausted = true;
      return 'skip';
    }
    if (g.invalid || g.breaks) {
      c.fixes = false;
      c.breaks = g.breaks;
      return 'no';
    }
    const v = verifier.run(e, T, meter, own);
    if (!v) {
      c.fixes = null;
      exhausted = true;
      return 'skip';
    }
    judgedSims++;
    judgedBeats += v.beats;
    if (v.invalid) {
      c.fixes = false;
      c.tested = false;
      return 'no';
    }
    if (v.failure) {
      c.fixes = false;
      c.failure = v.failure;
      return 'no';
    }
    if (v.raised) {
      // (iv) 편집이 원래보다 의심을 늘려 패널 실패 박 이하에서 의심 한도 실패를 냄 — 교대는 고쳐도 새 실패를 만든 편집이라 지목하지 않고 다음 후보로
      c.fixes = false;
      c.raised = v.raised;
      return 'no';
    }
    c.fixes = true;
    c.residual = v.residual;
    c.residualCut = v.cut;
    return { check: v };
  };
  /**
   * [J3] 같은 항목 묶음 열쇠: 같은 (계획 항목 | 넣는 빈 칸)의 값 후보(조정 주기·위상, 설치·옮기기 칸)는 한 묶음 — 그 가운데 '고쳐짐'인 것을
   * 잔여 없음 > Fp 동반 실패뿐 > 잔여 박이 가장 늦음 > 먼저 시험 순으로 고른다. 빼기·가동 넣기(alsoStart 포함)는 묶음 없이 처음 고쳐진 것.
   */
  const itemKey = (c: HandoverCandidate): string | null =>
    !c.removed && c.change && c.change.kind !== 'start' && !c.alsoStart ? `${c.inserted ? 'ins' : c.entryIndex}|${c.beat}|${c.actor}` : null;
  /** 지목을 고르는 시험 루프(시험 순서 = list 순서). 고른 것이 있으면 culprit·residual·동반 실패를 채움 */
  const runList = (list: readonly HandoverCandidate[]): void => {
    let best: { c: HandoverCandidate; v: VerifyRun } | null = null;
    for (const c of list) {
      if (best && itemKey(c) !== itemKey(best.c)) break; // 그 항목의 값은 다 봄
      if (c.fixes === false && c.noop) continue;
      const r = tryCand(c);
      if (r === 'skip') {
        if (best) break; // 예산·한도 — 지금까지 확인한 것 중에서 고름(확인하지 못한 '잔여 없음'은 단정하지 않음)
        continue;
      }
      if (r === 'no') continue;
      const v = r.check;
      if (!best) best = { c, v };
      else if (!v.cut && residualRank(v.residual) > residualRank(best.v.residual)) best = { c, v };
      // 더 볼 필요 없음: 묶음이 없는 후보 · 잔여 없음(또는 동반 실패뿐) · 이어 가기가 예산에 막힘(뒤 값과 견줄 수 없음)
      if (itemKey(c) === null || v.cut || v.residual === null || !!v.residual.coFailure) break;
    }
    if (best) {
      culprit = best.c;
      residual = best.v.residual;
      residualExhausted = best.v.cut;
      coFailures = best.v.coFailures;
    }
  };
  runList(cands);
  if (!culprit) {
    for (const w of stopped) {
      let p: WheelStartProbe | null | undefined = opts?.wheelStart;
      if (!p || p.wheel !== w || p.handoverBeat !== T || p.roleId !== roleId)
        p = probeWheelStart(level, plan, sim, roleId, T, w, { untilBeat, ...(opts?.budget ? { budget: opts.budget } : {}) });
      if (!p) continue;
      if (p.exhausted) exhausted = true;
      const extra: HandoverCandidate[] = [];
      const st = (at: WheelStartAt) => states[at.beat - 1]!.wheels[w]!;
      if (p.start) {
        const ws = st(p.start);
        extra.push(
          blank(
            { entryIndex: -1, beat: p.start.beat, actor: p.start.actor, action: { type: 'start', wheel: w }, noop: false, tested: false, fixes: null, before: { kind: 'wheel', wheel: w, period: ws.period, phase: ws.phase, running: ws.running } },
            { inserted: true, change: { kind: 'start' } },
          ),
        );
      } else if (p.retune) {
        const rt = p.retune;
        const orig = plan.entries[rt.entryIndex]!.action as Extract<Action, { type: 'tune' }>;
        const ws = states[rt.beat - 1]!.wheels[w]!;
        extra.push(
          blank(
            { entryIndex: rt.entryIndex, beat: rt.beat, actor: rt.actor, action: { ...orig, period: rt.period, phase: rt.phase }, noop: false, tested: false, fixes: null, before: { kind: 'wheel', wheel: w, period: ws.period, phase: ws.phase, running: ws.running } },
            { change: { kind: 'tune', period: rt.period, phase: rt.phase }, alsoStart: rt.start },
          ),
        );
      }
      for (const c of extra) {
        cands.push(c);
        const ck = p.check;
        if (ck && p.untilBeat === untilBeat) {
          // [J1] probeWheelStart 가 같은 기준((i)~(iv), 같은 패널 박)으로 이미 확인한 편집 — 다시 진행하지 않는다
          Object.assign(c, { tested: true, fixes: true, handoverOk: true, handoverAt: T, residual: ck.residual, residualCut: ck.cut });
          culprit = c;
          residual = ck.residual;
          residualExhausted = ck.cut;
          coFailures = ck.coFailures;
          break;
        }
        runList([c]);
        if (culprit) break;
      }
      if (culprit) break;
    }
  }
  if (culprit) exhausted = false;
  return {
    roleId,
    handoverBeat: T,
    actorId,
    devices,
    candidates: cands,
    culprit,
    handoverOk: !!culprit,
    residual,
    residualExhausted,
    sims,
    judgedSims,
    simBeats,
    judgedBeats,
    exhausted,
    coFailures,
  };
}
