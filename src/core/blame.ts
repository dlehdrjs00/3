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
 * 11단계: [K3] 교대 보존 검사 (b) 가 원래 실패하던 대기 교대의 '길'(G 장치·그 역할 자신의 후보 장치 O·그 역할 바퀴 W)을 건드리는 편집에 그 교대 성립을 요구하고
 * 모든 편집 처방에 쓴다(handoverGuard 머리 주석). 동반 실패마다 그 실패의 원래 처방이 편집 뒤에도 성립하는지 stillFixable(opts.coFixes·coFixHolds).
 * [K4] 다른 역할 바퀴의 박자(조정·가동·정지)를 바꾸는 편집도 같은 (b) — probeWheelStart.foreignRoles·linkFirst(연결 바퀴 바꾸기 먼저).
 * [K6] probeExitMove: 교대를 마친 배우의 퇴장 이동 실수(옮기기·경로 바꾸기·넣기). [K7] 편집 밖 항목을 새로 거부되게 만든 고쳐짐(newlyRejected)은 다른 고쳐짐이
 * 없을 때만 고르고 밝힌다. 모든 처방 결과에 편집 전체(edit — PlanEditSpec, applyPlanEdit 로 처음부터 다시 계산).
 * 11단계 보완 [K7′](K7 의 짝 — R185): 고른 편집이 목표 박 뒤의 편집 밖 장치 행동을 '원래 거부 → 받아들여짐'으로 바꾸면 결과 newlyAccepted 로 밝힌다
 * (tailScanM·newlyAcceptedBy — 고르는 순서는 그대로).
 *
 * 12단계(처방 편집의 부작용은 모두 밝히거나 피한다):
 *  [L1] (a) 목표 박 이하의 새 받아들여짐은 목표 길(GoalPath — 목표 배우의 항목·목표 역할 장치·그 박자 바퀴, 래치는 늘 밖) 위면 수단이라 세지 않고, 길 밖이면
 *       NewAccept.beforeGoal 로 밝힌다. 그중 다른 목표의 제 계획(otherGoal — 그 박에 다른 역할을 쥔 배우 자신의 행동, 큐에 건 인사 래치)이 아닌 교란만 K7 처럼
 *       다른 고쳐짐이 없을 때만 고른다(YY42). (b) 목표 박 뒤 편집 밖 장치 행동의 새 거부를 laterRejected 로 밝힌다(꼬리 — 고르는 순서는 그대로).
 *  [L2] (a) 대기 교대 R′ 의 바퀴 W(R′)·G 바퀴에서 다른 배우가 처음 맞춘 바퀴를 뺀다(tempoOwnedBy — R-6.2 박자는 처음 맞춘 배우의 준비, W6·W24·W26·W55·YY69).
 *       (b) 교대 보존 검사의 breaks 마다 origOk(원래 성공했나 — 잃음 / 길이 막힘 구별, RoleBreak).
 *  [L3] probeExitMove (d) 마감 이하 받아들여진 마지막 이동의 경로 바꾸기(원래 이동보다 출구에 가까운 이동 — main-late-maknae·dul·mat, 옮기기·거부된 이동·넣기 뒤에 시험).
 *  [L5] 딸린 거부(NewReject.dep — 편집이 놓거나 치우거나 옮긴 장치를 대상으로 한 행동의 거부)는 강등하지 않고 밝히기만(X89·X46). blameRoleCue.freshFailure(잔여 예고 범위).
 *  [L6] 꼬리(동반 꼬리·K7′·L1 b)는 opts.tails = false 로 미루고 tailFacts 로 남은 예산에서 따로 셀 수 있다(원인 줄·첫 고칠 것 먼저).
 *
 * 13단계:
 *  [M4] 계산 처방의 인사 부위 변화(bowChangeOf·tailFacts(opts.bow) — BowChange·BowScan): 편집 계획을 판정 없이 진행하며 머리 창 서명을 원래와 비교해
 *       (a) 끝 박까지 인사 수(R-8.2·R-8.3)를 셀 수 있으면 인사 수가 바뀔 때만 from·to, (b) 예산이 모자라면 머리를 움직이는 작동기(headMover — 그 그림자 하나로
 *       머리 목표 자세를 만들 수 있는 작동기)의 자세가 처음 달라지는 박. 고르는 순서는 그대로(밝힘만). Y117·YY65(인사 1·2 → 0)·R185(1 → 0, 경첩 그대로).
 *
 * 14단계:
 *  [N2] 두 편집 묶음(본 계산이 단일 편집 처방을 내지 못한 경우만 — 호출한 쪽이 본 예산과 따로 세는 묶음 몫 Q 로 부른다):
 *       blameHandoverPair — 교대 실패(역할, T): 1단계 후보(blameHandover 결과) 가운데 교대는 실패했지만 그 교대에 다가감(HandoverReach — 지정 서브포즈 장치 IoU 합,
 *       그 역할 자신의 장치 사슬 고리: 창에 닿는 자리·신호·도는 바퀴)이 늘어난 '진전 편집' 위에서 같은 규칙으로 둘째 편집을 찾고, 두 편집을 합친 편집을 원래 계획 기준
 *       blameHandover 와 같은 확인((i)~(iv)·J3·J4·K7·L1)으로 시험한다(WW0·WW5·WW13·WW16·YY42 3단계·T19·Y33·Y250). blameHandover 는 시험한 실패 후보마다 reach 를,
 *       결과에 원래 reach 를 남긴다(고르는 순서·결과는 그대로). blameLatchPair — 인사 래치를 막는 연결 둘(M5_PLAN): 막는 연결을 빼면 다른 연결이 그 작동기를 다시
 *       막을 때 둘을 함께 빼는 편집을 J5 latchProbe 와 같은 확인(래치 받아들여짐·원래 성공하던 교대 지킴)으로.
 *
 * 15단계:
 *  [V1] 묶음 단계 비용 눈금 PAIR_COST: 묶음 몫 Q 는 가중 박 × 3/2 + 진전 편집마다 1/2(2단계 후보 만들기·준비) + 2단계 교대 보존 검사마다 1/2 로 센다(실측 —
 *       눈금보다 무거웠고 후보 만들기·검사 고정 비용은 몫 밖이었음). 본 계산·꼬리·인사 꼬리의 눈금(BLAME_BUDGET_WEIGHTS)은 그대로. 몫이 충분하면 묶음 결과는 그대로.
 *  [V4] blameHandover 후보 무리 (7) 'bench' — 그 역할 몫 작업대 장치를 하나도 놓지 않은 순수 빠뜨림에 설치 넣기(맨 뒤 — 앞 무리 지목 그대로). 진전 편집이 되어 묶음
 *       '설치 넣기 + 연결 작동기 바꾸기'(O2_10·O2_4·O2_16·O2_17)가 선다. 결과 사실 windowDevices(T 박 창에 닿는 칸에 놓인 장치)·missingBench(빠뜨린 작업대 장치).
 *  [V3 보조] blameLatchPair opts.values — '막는 연결 빼기 + 래치 값 바꾸기' 묶음(valuePair·valueTrials — V_4·V_37 꼴).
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
  HandoverCheck,
  LevelData,
  PartSpec,
  Plan,
  PlanEntry,
  Polygon,
  RejectReason,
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
import { cellAnchor, chebyshev, inGrid, placeShape, placeSilhouette } from './geom';
import { SpanBuf, gridWindow, levelGrid, scanPolygon, type PixWin } from './mask';
import { actionsForBeat, indexPlan, setAction } from './plan';
import { designatedOf, isExitRef, levelIndex, resolveBeat, type ResolvedBeat } from './resolve';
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
  breaks?: RoleBreak | null;
  /**
   * 10단계 [J1] (iii): 빼면(바꾸면) 그 역할 큐는 고쳐지지만 편집 박..F 판정 진행에서 새 실패가 난 경우 그 박·사유(fixes = false). 그 밖에는 없음 또는 null.
   */
  failure?: { beat: number; reason: FailReason } | null;
  /**
   * 10단계 [J1] (iv): F 뒤 패널 실패 박 Fp 까지 이어 간 첫 실패 박에 의심 한도 실패가 있고 그 박 의심이 원래 판정보다 높음(fixes = false).
   * suspicion = 반사실 값, orig = 원래 값. 그 밖에는 없음 또는 null.
   */
  raised?: { beat: number; suspicion: number; orig: number } | null;
  /** 11단계 [K7]: 빼면(바꾸면) 고쳐지지만 편집 밖 항목을 새로 거부되게 만든 것(fixes = true 인데 지목이 아니면 다른 지목이 먼저 골라진 것). 없으면 undefined */
  newlyRejected?: NewReject[];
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
  /**
   * 10단계 [J1]: 지목의 (iii)(편집 첫 박..F 판정 진행에 새 실패 없음)을 확인하지 못함 — opts.residual = false(원인 줄용 가벼운 확인)이고 지목이 교대 전 박의 편집이라
   * 교대 전 박을 판정 없이만 진행함. 이때 지목은 (i)(그 역할 큐 통과)·(ii)(교대 보존)만 확인된 것이다(UI 는 원인 행동을 짚되 '그러면 …' 류 단정은 그 역할 큐까지만).
   * residual·trackSuspicion 을 요청한 호출은 늘 (iii) 을 확인한 지목만 낸다(못 하면 그 후보는 fixes = null·exhausted). 지목이 없으면 false.
   */
  failureUnchecked: boolean;
  /** 11단계: 지목(culprit → 묶음 → culpritChange) 편집 전체 — applyPlanEdit 로 처음부터 다시 계산할 수 있다. 지목이 없으면 null(엔진은 늘 채움 — 선택 필드는 손 값 호환) */
  edit?: PlanEditSpec | null;
  /**
   * 11단계 [K7]: 지목이 편집 밖 항목을 새로 거부되게 만든 부작용 처방이면 그 행동들(편집 박..확인한 박 — 가벼운 확인이면 F 까지). 부작용 없는 지목이 하나도 없을 때만
   * 그런 지목을 낸다(빼기·묶음·값 바꾸기 순서는 그대로, 부작용 없는 것이 먼저). 없으면 [](엔진은 늘 채움).
   */
  newlyRejected?: NewReject[];
  /** 11단계 보완 [K7′]: 지목 편집이 목표 박 뒤의 편집 밖 장치 행동을 원래 거부 → 받아들여짐으로 바꾸는 것(EditCheck.newlyAccepted 와 같은 뜻 — 고르는 순서와 무관한 밝힘). 없으면 [](엔진은 늘 채움) */
  newlyAccepted?: NewAccept[];
  /** 12단계 [L1] (b): 목표 박 뒤 새 거부(EditCheck.laterRejected 와 같은 뜻 — 꼬리 계산을 했을 때만). tailCut = 꼬리 스캔이 예산으로 멈춤 */
  laterRejected?: NewReject[];
  tailCut?: boolean;
  /**
   * 12단계 [L5] 잔여 예고 범위(X89 — QA O-56): 지목 반사실에서 F 뒤 패널 실패 박 Fp 까지 처음 난 새 실패 중 이 역할 자신의 퇴장 뒤 큐 실패가 아닌 것
   * ((iv) 진행이 본 것 — 의심을 늘린 의심 한도 실패는 처음부터 지목에서 빠짐, Fp 박 동반 실패는 새 실패가 아님). residual 은 이 역할 부위 큐의 다시 어긋남만 알려
   * 다른 역할·배우의 새 실패(X89: 32박 날개 부채 칸 바꾸기 → 45박 꼬리 퇴장 뒤 큐 실패)는 예고 없이 앞당겨졌다 — 다른 처방 함수의 residual(목표 뒤 Fp 까지 처음 난 실패)과 같은 범위로
   * 맞추려면 UI 는 residual 과 이것 중 이른 것을 예고한다. 없거나 확인하지 못했으면(residual false·이어 가기 중단 — raisedUnchecked) null.
   */
  freshFailure?: { beat: number; reason: FailReason; roleId?: RoleId; actorId?: ActorId } | null;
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
  /**
   * 8단계 보완: false 면 residual 을 찾지 않는다(F 에서 멈춤 — '다른 부위도' 줄처럼 residual 을 쓰지 않는 곳의 지연을 줄임). 기본 true.
   * 10단계 [J1]: false(이고 trackSuspicion 아님)면 원인 줄용 가벼운 확인 — (iv) 는 보지 않고(raisedUnchecked), 교대 전 박의 편집은 (iii) 을 판정 진행으로 다시 하지 않는다
   * (failureUnchecked). (i)·(ii) 와 이미 판정 진행한 박의 (iii) 은 늘 본다.
   */
  residual?: boolean;
  /** 8단계 보완(I-c): true 면 culprit 반사실을 untilBeat 까지 이어 가며 의심·실패를 셈(culpritSuspicion). 기본 false */
  trackSuspicion?: boolean;
  /** 9단계 [H2]: 패널 공유 예산(없으면 제한 없음) — 함수 머리 주석 */
  budget?: BlameBudget;
  /** 9단계 [H5]: false 면 값 바꾸기 가정 시험(culpritChange)을 하지 않는다. 기본 true */
  changes?: boolean;
  /** 11단계 [K3]: 동반 실패의 원래 처방들 — 주면 결과 coFailures 마다 stillFixable 을 계산(coFixHolds, 같은 예산). 없으면 stillFixable 없음 */
  coFixes?: readonly CoFix[];
  /** 12단계 [L6]: false 면 꼬리(동반 꼬리 stillFixable·K7′ 목표 뒤 새 받아들여짐·L1 (b) 목표 뒤 새 거부)를 계산하지 않는다 — 나중에 tailFacts 로 남은 예산에서. 기본 true */
  tails?: boolean;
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
  /** 11단계: phaseFixAt 편집 전체(옮겨 걸기 put + 조정 put — applyPlanEdit 로 처음부터 다시 계산할 수 있음). phaseFixAt 이 없으면 null */
  phaseFixEdit: PlanEditSpec | null;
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
  /**
   * 11단계 [K3]: 이 동반 실패의 원래 처방(호출한 쪽이 opts.coFixes 로 넘긴 그 실패의 편집·목표 — 원래 계획에서 계산한 것)이 이 지목 편집을 함께 적용해도 그대로
   * 목표를 이루는가(coFixHolds). true = 꼬리 '(같은 박 … 실패는 이 패널의 다른 항목 — 따로 고침)'가 참, false = 이 편집이 그 처방을 무너뜨림(꼬리 대신 단서),
   * null = 확인하지 못함(예산). 그 실패의 처방을 넘기지 않았으면 이 필드가 없다(undefined — 확인하지 않음).
   */
  stillFixable?: boolean | null;
}

/**
 * 11단계 [K3]: 처방의 목표(coFixHolds 가 확인하는 것 — 엔진 처방 함수가 단정하는 '그러면 …'과 같은 뜻).
 *  - handover : 그 역할 교대가 beat 이하에서 성공(blameHandover·probeWheelStart·phaseFixAt)
 *  - board    : 그 배우가 beat 이하에서 출구를 지나 탑승(probeExitMove)
 *  - roleCue  : 그 역할 교대(이미 했거나 사전 설치 역할이면 그대로) 뒤 beat 까지 그 역할 부위 큐 실패 없음(blameRoleCue)
 *  - suspicion: beat 박 의심 < 한도이고 그 박까지 의심 한도 실패 없음(blameSuspicion)
 */
export type EditGoal =
  | { kind: 'handover'; roleId: RoleId; beat: number }
  | { kind: 'board'; actorId: ActorId; beat: number }
  | { kind: 'roleCue'; roleId: RoleId; beat: number }
  | { kind: 'suspicion'; beat: number };

/** 11단계 [K3]: 동반 실패 하나의 원래 처방(그 실패를 짚은 엔진 결과의 edit 와 그 목표) — opts.coFixes 로 넘긴다 */
export interface CoFix {
  /** 어느 동반 실패의 처방인가(사유·역할·배우가 같은 CoFailure 에 붙인다) */
  failure: { reason: FailReason; roleId?: RoleId; actorId?: ActorId };
  edit: PlanEditSpec;
  goal: EditGoal;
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
  breaks: RoleBreak | null;
  failure: { beat: number; reason: FailReason } | null;
  raised: { beat: number; suspicion: number; orig: number } | null;
  residual: HandoverResidual | null;
  coFailures: CoFailure[];
  cut: boolean;
  /**
   * 11단계 [K7]: 편집 밖 계획 항목 가운데 원래 판정에서 받아들여졌는데 이 편집의 반사실(편집 첫 박..목표 박 — 교대 박·역할 큐 F·의심 실패 박·마감 박, 그 앞에서
   * 원래 진행과 합류하면 거기까지)에서 새로 거부된 행동(박 순, 최대 REJECT_KEEP 개). 목표 뒤 거부는 목표를 이룬 수단일 수 없어 세지 않고, 퇴장·잠금 거부와
   * 효과 없는 행동의 거부(이미 가동 중인 바퀴 가동·이미 멈춘 바퀴 정지)도 세지 않는다. 비어 있지 않으면 '다른 행동을 거부되게 만들어 목표를 고친' 부작용 처방 —
   * 다른 고쳐짐이 없을 때만 골랐다.
   * UI 문구 '(그러면 {박}박 {배우} {행동}이 거부됨)'. 예산·이어 가기가 끊겼으면 그 박까지만 본 것.
   */
  newlyRejected: NewReject[];
  /**
   * 11단계 보완 [K7′] (K7 의 짝): 편집 밖 장치 행동(설치·옮기기·연결·조정·가동·정지) 가운데 목표 박 뒤에 있고 원래 판정에서 거부됐는데 이 편집의 반사실에서는
   * 받아들여지는 것(박 순, 최대 REJECT_KEEP 개 — newlyAcceptedBy). 목표 뒤라 목표를 이룬 수단일 수 없고, 계획에 적혀 있었지만 원래 무대에서는 일어나지 않던
   * 장치 변화가 처방이 확인한 범위(목표·패널 박) 밖까지 무대를 바꾼다 — 고르는 순서는 바꾸지 않고 UI 꼬리 '(그러면 {박}박 {배우} {행동}이 새로 받아들여짐)'으로
   * 밝힌다. 예산이 모자라 다 보지 못했으면 본 박까지(없다는 단정은 아님). 엔진은 늘 채운다(선택 필드는 손 값 호환).
   */
  newlyAccepted?: NewAccept[];
  /**
   * 12단계 [L1] (b): 편집 밖 장치 행동 가운데 목표 박 뒤에 있고 원래 받아들여졌는데 이 편집의 반사실(판정 없는 진행)에서 거부되는 것(박 순, 최대 REJECT_KEEP 개 —
   * 퇴장·잠금 거부, 이미 가동 중인 바퀴 가동·이미 멈춘 바퀴 정지 거부 제외, 딸린 거부는 dep). 고르는 순서는 그대로(K7′ 과 같은 꼬리) — UI '(그러면 {b}박 {배우} {행동}이 거부됨)'.
   * 꼬리 계산(opts.tails !== false)을 했을 때만 있다(없으면 tailFacts 로 따로 셈). tailCut = 예산이 모자라 다 보지 못함(본 박까지).
   */
  laterRejected?: NewReject[];
  tailCut?: boolean;
}

/** 11단계 [K7]: 편집 밖 항목 중 원래 받아들여지다 반사실에서 새로 거부된 행동 */
export interface NewReject {
  beat: number;
  actor: ActorId;
  /** 그 (박, 배우)의 계획 행동(편집하지 않은 원래 항목) */
  action: Action;
  /** 반사실 그 박의 거부 사유 */
  reason: RejectReason;
  /**
   * 12단계 [L5] 딸린 거부: 이 행동의 대상 작동기를 편집이 놓거나 치우거나 옮겼다(편집 행동 — 뺀 원래 행동·넣은 행동·바꾼 자리의 원래 행동 — 가운데 그 작동기의
   * 설치·옮기기가 있음: depTargets). 그 작동기가 없거나 다른 칸에 있어 거부된 것은 편집의 직접 결과라 K7 강등 사유가 아니다(다른 배우의 독립 행동을 거부되게 만든 것만 강등).
   * UI 꼬리 '(그러면 {b}박 {배우} {행동}도 대상이 없어 거부됨)'. 엔진은 딸린 거부에만 true 를 넣는다(없으면 독립 거부).
   */
  dep?: boolean;
}

/** 11단계 보완 [K7′]: 편집 밖 장치 행동 중 원래 거부되다 반사실에서 받아들여지는 행동(목표 박 뒤 — 12단계 [L1] (a): 목표 박 이하는 목표 길 밖의 것) */
export interface NewAccept {
  beat: number;
  actor: ActorId;
  /** 그 (박, 배우)의 계획 행동(편집하지 않은 원래 항목) */
  action: Action;
  /** 원래 판정에서 그 행동의 거부 사유 */
  origReason: RejectReason;
  /**
   * 12단계 [L1] (a): true = 목표 박 이하의 새 받아들여짐 가운데 목표 길 밖의 것(GoalPath 머리 주석 — 늘 밝힘). 그중 otherGoal 이 없는 것(교란)이 있으면
   * K7 처럼 고르는 순서에서 강등된 부작용 처방(다른 고쳐짐이 없을 때만 고름). 없으면 목표 박 뒤(K7′ — 고르는 순서와 무관한 밝힘).
   * UI 문구는 둘 다 '(그러면 {b}박 {배우} {행동}이 새로 받아들여짐)'. 결과 배열은 목표 이하(beforeGoal)가 먼저, 그 뒤 목표 뒤(꼬리) — 각각 박 순.
   */
  beforeGoal?: boolean;
  /**
   * 12단계 [L1] (a): beforeGoal 인 것 가운데 다른 목표의 제 계획 — 그 박에 다른 역할을 쥔 배우 자신의 (래치 아닌) 행동(그 역할 교대를 위한 그 배우의 준비)이거나
   * 인사 장치(큐에 걸어 인사 부위 창에 닿을 수 있는 작동기에 연결하는 인사 래치 — R-8). 편집이 막힌 것을 풀어 다른 목표의 계획이 제대로 돌아가게 된 것이라
   * 고르는 순서에서 강등하지 않는다(밝히기만 — 다른 교대는 교대 보존 검사가 따로 지킴). 없으면 어느 목표의 길도 아닌 교란(래치를 바퀴에 거는 등) — 강등.
   */
  otherGoal?: { kind: 'handover'; roleId: RoleId } | { kind: 'bow' };
}

/**
 * 12단계 [L6] 꼬리 사실(tailFacts·처방 함수 opts.tails): 고른 편집의 '고르는 순서와 무관한 밝힘'만 — 원인 줄·첫 고칠 것 계산이 다 끝난 뒤 남은 예산으로 셀 수 있게 따로 부른다.
 *  - newlyAccepted : [K7′] 목표 박 뒤 편집 밖 장치 행동의 '원래 거부 → 받아들여짐'(beforeGoal 없음)
 *  - laterRejected : [L1] (b) 목표 박 뒤 편집 밖 장치 행동의 '원래 받아들여짐 → 거부'(퇴장·잠금·효과 없는 가동·정지 거부 제외, 딸린 거부는 dep)
 *  - coFailures    : [K3] 넘긴 동반 실패마다 stillFixable(opts.coFixes 가 있을 때 — coFixHolds)
 *  - scannedTo·cut : 판정 없는 진행으로 본 마지막 박 · 예산이 모자라 그 앞에서 멈췄나(cut 이면 그 뒤는 '없다'는 단정이 아님)
 */
export interface TailFacts {
  newlyAccepted: NewAccept[];
  laterRejected: NewReject[];
  coFailures: CoFailure[];
  scannedTo: number;
  cut: boolean;
  /**
   * 13단계 [M4] 인사 부위 변화(BowChange 머리 주석 — tailFacts 를 opts.bow = true 로 불렀을 때만 있음, 없으면 계산하지 않은 것): null = 밝힐 것 없음 — 머리 창
   * 그림자가 원래와 같음(계산), 또는 달라지지만 끝 박까지 센 인사 수(창 안·이른)가 원래와 같음(계산), 또는 bowCut(확인하지 못함). 인사 레벨이 아니면 null.
   */
  bowChange?: BowChange | null;
  /** 13단계 [M4]: BowScan.cut — 편집 구간 비교가 예산으로 끝나지 않아 bowChange 가 null 인데 '없다'는 단정이 아님(머리 움직임 차이를 찾았으면 bowChange.exact = false 로 남김) */
  bowCut?: boolean;
  /** 13단계 [M4]: BowScan.exact — 인사 수까지 끝 박까지 계산했는가(bowChange 가 null 이고 이것이 true 면 인사 판정 그대로 — 계산) */
  bowExact?: boolean;
}

/** 13단계 [M4]: 인사 판정 수(R-8.2·R-8.3 — engine bowCounts 와 같은 셈) */
export interface BowTally {
  /** 창 안 완주 인사 수 */
  inWindow: number;
  /** 이른 인사 수(창 시작 전 시작 — 완주·진행 중 모두) */
  early: number;
}

/**
 * 13단계 [M4] 인사 부위 변화 계산 결과(bowChangeOf·tailFacts(opts.bow)). 셋 중 하나:
 *  - change 있음: 밝힐 것(BowChange — exact 면 인사 수가 바뀜, 아니면 머리 움직임이 firstBeat 부터 달라짐).
 *  - change = null·exact = true: 밝힐 것 없음(계산 — 머리 창 그림자가 같거나, 달라진 서브포즈의 분류가 같거나, 인사 수가 같음).
 *  - change = null·exact = false·cut = false: 편집 구간 끝까지 머리를 움직이는 작동기(headMover)는 원래와 같음(계산)이지만 인사 수까지는 예산이 모자람 —
 *    (b) 정의대로 쓸 것 없음(인사가 그대로라는 단정도 아님).
 *  - change = null·cut = true: 편집 구간 비교도 예산으로 끝나지 않음 — 확인하지 못함(UI 한도 단서).
 */
export interface BowScan {
  change: BowChange | null;
  /** 편집 구간 비교가 예산(또는 구조 진행 길이)으로 끝나지 않았고 머리 움직임의 차이도 찾지 못함 */
  cut: boolean;
  /** (a) 정확 계산을 끝까지 했는가 */
  exact: boolean;
}

/**
 * 13단계 [M4] 계산 처방의 인사 부위 변화(BowChange — 목표가 인사가 아닌 모든 편집 처방에 공통, 꼬리 자리·남은 예산: tailFacts(opts.bow) 또는 bowChangeOf).
 * 편집 자신의 효과로 인사 판정(R-8.1 — 서브포즈마다 머리 창 W_h 의 그림자 S∩W_h 를 목표(머리만 p = 0 / p = 1)와 비교한 분류 N/B/X)이 보는 것이 달라지는지를
 * 판정 없는 진행으로 편집 첫 박부터(원래 진행과 상태가 같아지면 거기까지, 아니면 끝 박까지) 원래 구조 진행과 박·서브포즈마다 비교한다.
 *  - 머리 창 서명: 그 서브포즈 장면(sceneFromResolved)의 캐스터 중 머리 창의 픽셀 중심을 하나라도 덮는 것(작동기 자리·자세, 역할 소품 자세, 배우 몸 실루엣·
 *    자리 — 세트는 늘 같음)과 목표 자세. 분류(judge evaluateScene 의 인사 분류)는 이것만의 함수라 서명이 같으면 분류가 같다.
 *  - (a) 정확 계산(exact = true): 두 계획의 1..끝 박 분류열을 세어(원래 = 판정 보고서의 분류, 보고서가 없는 박은 서명마다 한 번 분류 — judge 와 같은 계산을
 *    머리 창으로 자른 래스터로; 편집 = 원래 분류열에서 서명이 달라진 서브포즈만 그 서명의 분류로) 인사 수(BowTally — R-8.2·R-8.3, engine bowCounts 와 같은
 *    셈)가 다를 때만 낸다. 같으면 null(인사 판정은 그대로 — 계산). UI '(그러면 인사가 {to.inWindow}회가 됨 — 계산해 봄)' 류.
 *  - (b) 예산이 모자라 (a) 를 끝내지 못했고 머리를 움직이는 작동기(headMover — 그 그림자 하나로 머리 목표 자세(숙이기 전·후)를 인사 기준 이상으로 만들 수 있는
 *    작동기, 종합 무대의 머리 경첩; 그 자리·서브포즈 자세 — 신호·래치·바퀴의 차이는 그 자세로 나타남)가 원래와 달라지는 박을 찾았으면 exact = false 와 그 첫 박
 *    firstBeat. UI '(그러면 {firstBeat}박부터 머리 움직임이 달라짐 — 인사는 끝까지 진행해 확인)' 류. 머리 창을 가리기만 하는 작동기(빨래집게·큰 우산 등)의 차이는
 *    (b) 로 쓰지 않는다(그 영향은 (a) 의 분류로만 — 소음 방지). 편집 구간 비교를 끝냈는데 머리 움직임 차이가 없으면 쓸 것 없음, 끝내지 못했으면 bowCut.
 * 고르는 순서는 바꾸지 않는다(밝힘만). 결과는 (입력, 호출을 시작할 때 남은 예산)의 결정적 함수 — 모듈 캐시(머리 창 덮음·서명 분류·원래 계획 서명)는 시간만
 * 줄이고 예산은 캐시와 상관없이 호출마다 센다(UI 패널 캐시가 호출을 건너뛰어도 같은 결과). 예산 가중: 편집 구간 한 박 structural × 2, 판정 보고서 없는 원래 박
 * structural ÷ 2, 이 호출에서 처음 보는 서명 분류 하나 structural × 2(13단계 실측: 1 가중 박 0.99~1.01ms, 같은 프로세스 판정 1박 1.26~1.36ms — 가중이 실제 비용보다 가볍지 않음).
 */
export interface BowChange {
  /**
   * 머리를 움직이는 작동기(headMover)의 자리·서브포즈 자세가 원래와 처음 달라지는 박(편집 첫 박 이후). exact = true 이고 머리를 움직이는 작동기는 같은데 머리 창을
   * 가리는 것(다른 작동기·역할 소품·배우 몸)만 달라져 인사 수가 바뀌었으면 null(R185). exact = false 면 늘 수.
   */
  firstBeat: number | null;
  /** true = (a) 인사 수를 끝 박까지 계산함(from·to 있음), false = (b) 머리 움직임이 firstBeat 부터 달라짐만 계산함(인사 수는 모름) */
  exact: boolean;
  /** (a) 원래 계획의 인사 수 */
  from?: BowTally;
  /** (a) 편집한 계획의 인사 수(from 과 다름) */
  to?: BowTally;
}

/**
 * 11단계: 계획 편집(처방 하나) — (박, 배우) 항목 빼기(drop: 그 배우는 그 박 대기)와 그 자리에 행동 넣기·바꾸기(put — 같은 키면 put 이 이김).
 * 엔진 처방 결과의 edit 필드·applyPlanEdit·coFixHolds 가 쓴다. 박 옮기기 = 원래 박 drop + 새 박 put.
 */
export interface PlanEditSpec {
  drop: ReadonlyArray<{ beat: number; actor: ActorId }>;
  put: ReadonlyArray<{ beat: number; actor: ActorId; action: Action }>;
}

/** 10단계 [J1]: (i) 은 통과했지만 (ii)~(iv) 중 하나에 걸려 버린 시험의 이유 */
export interface EditReject {
  why: 'breaks' | 'failure' | 'raised';
  breaks: RoleBreak | null;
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
/** 10단계 [J2] blameHandover 후보 수 상한(예산·시험 수 한도 안에서 '하기 쉬운 단일 실수'를 먼저 보도록 항목·칸마다 앞에서부터) */
const ATTACH_VARIANTS = 6; // 연결 항목 하나의 값 바꾸기(1~2칸)
const CELL_VARIANTS = 4; // 설치·옮기기 항목 하나의 칸 바꾸기
const INSERT_CELLS = 3; // 빠진 설치·옮기기 넣기: 빈 칸 하나의 칸 후보
const INSERT_OPTIONS = 4; // 빠진 연결 넣기: 빈 칸 하나의 (못·캠, 바퀴) 후보
const MOVE_SLOTS = 2; // 박 옮기기: 항목 하나의 옮길 박 후보

/** 8단계 보완(B1): 교대 보존 검사 대상 — 그 역할의 교대 박 */
export interface RoleBeat {
  roleId: RoleId;
  beat: number;
}

/**
 * 12단계 [L2] (b): 교대 보존 검사(handoverGuard)가 걸린 교대 — origOk = 원래 판정에서 그 교대(그 박)가 성공했나.
 *  - true : (a) 원래 성공하던 교대를 이 편집이 그 박 이하에서 잃음 — UI '…교대를 잃음(계산해 봄)'
 *  - false: (b) 원래 실패하던 대기 교대의 길(장치·바퀴 박자)을 건드리고도 그 박 이하에서 성립시키지 못함 — 잃은 것이 아니라 '그 교대를 고칠 길이 막힘'(계산한 사실)
 * 엔진은 늘 채운다(선택 필드는 손 값 호환).
 */
export interface RoleBreak extends RoleBeat {
  origOk?: boolean;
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
  /** 8단계 보완(B1): 교대 보존 검사에 걸려 '고쳐짐'이 아닌 경우 그 역할·교대 박(그 반사실에서 그 박까지 교대가 성공하지 않음). 아니면 null. 12단계 [L2]: origOk */
  breaks: RoleBreak | null;
  /** 11단계 [K7]: 고쳐지지만 편집 밖 항목을 새로 거부되게 만든 것. 없으면 undefined */
  newlyRejected?: NewReject[];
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
  /** 11단계: culprit 편집(빼기 = drop, 값 바꾸기·넣기 = put). culprit 이 없으면 null(엔진은 늘 채움 — 선택 필드는 손 값 호환) */
  edit?: PlanEditSpec | null;
  /** 11단계 [K7]: culprit 이 편집 밖 항목을 새로 거부되게 만든 부작용 처방이면 그 행동들 — 부작용 없는 고쳐짐이 없을 때만. 없으면 [] */
  newlyRejected?: NewReject[];
  /** 11단계 보완 [K7′]: 지목 편집이 목표 박 뒤의 편집 밖 장치 행동을 원래 거부 → 받아들여짐으로 바꾸는 것(EditCheck.newlyAccepted 와 같은 뜻 — 고르는 순서와 무관한 밝힘). 없으면 [](엔진은 늘 채움) */
  newlyAccepted?: NewAccept[];
  /** 12단계 [L1] (b): 목표 박 뒤 새 거부(EditCheck.laterRejected 와 같은 뜻 — 꼬리 계산을 했을 때만). tailCut = 꼬리 스캔이 예산으로 멈춤 */
  laterRejected?: NewReject[];
  tailCut?: boolean;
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
  /** 11단계 [K3]: 동반 실패의 원래 처방들(BlameOptions.coFixes 와 같음) */
  coFixes?: readonly CoFix[];
  /** 12단계 [L6]: false 면 꼬리(동반 꼬리 stillFixable·K7′ 목표 뒤 새 받아들여짐·L1 (b) 목표 뒤 새 거부)를 계산하지 않는다 — 나중에 tailFacts 로 남은 예산에서. 기본 true */
  tails?: boolean;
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
 * 지연 계약(첫 열기 < 200ms)을 넉넉히 지키는 48 을 엔진 기본값으로 쓴다.
 * UI 실패 패널 예산은 12단계 L7 (c) 네 조건(Node 최악·실제 흐름·차가운 흐름·결정성)을 재서 64 다(src/ui/diagnose.ts DIAG_PANEL_BUDGET).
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

/**
 * 15단계 [V1] 묶음 단계 비용 눈금(묶음 몫 Q 에만 — 본 예산·P·W 의 눈금 BLAME_BUDGET_WEIGHTS 는 그대로). 실측(15단계 엔진 보고 — Node 22, 열 말뭉치 + 최악 계획 + 언덕 오르기
 * 고유 패널을 단계별 배타 시간으로 나눠 잼, 패널마다 3회 중 최솟값): 묶음 단계의 판정 진행 1박(둘째 편집 확인) ≈ 1.45~1.61ms, 판정 없는 진행 1박(둘째 편집 (i) 시험)
 * ≈ 0.038~0.042ms(= 1.2~1.34 × 1/32) 로 눈금(1 · 1/32)보다 무겁고, 눈금에 들지 않던 계산이 있었다 —
 *  (a) 진전 편집 하나마다 2단계 후보 만들기(진전 계획 위 gen — 후보 장치·연결 값·칸 후보의 합법성 검사, 장면 몫 밖 약 0.32ms)와 2단계 준비(확인기·길·목록, 약 0.18ms),
 *  (b) 둘째 편집 시험의 교대 보존 검사 한 번마다 대기 역할 목록·장치 메모 고정 비용(검사 하나 평균 약 1.6ms 가운데 눈금으로 센 진행 박 몫은 약 0.8).
 * 그래서 묶음 단계는 (1) 모든 가중 박을 scale 배로 세고(판정 1박 = 3/2 · 판정 없는 1박 = 3/64 · 장면 = 3/16), (2) 진전 편집마다 stage, (3) 2단계 교대 보존 검사마다
 * guard 를 따로 센다 — 묶음 몫 1 가중 박 ≈ 1ms 이하('가중은 실제 비용보다 가볍지 않다'). 모두 2의 거듭제곱 분수라 합이 정확하고, 입력만의 함수(박 수·호출 수)라 결정적이다.
 * 본 계산(blameHandover 1단계)·꼬리(tailFacts·bowChangeOf)는 이 눈금을 쓰지 않는다 — 본 계산 줄·쓴 양은 그대로이고, 몫이 충분하면 묶음 결과도 그대로다(찾는 데 드는 몫만 늘어남).
 */
export const PAIR_COST: Readonly<{ scale: number; stage: number; guard: number }> = { scale: 3 / 2, stage: 1 / 2, guard: 1 / 2 };

/** 함수 하나가 쓰는 예산 계량기(budget 이 없으면 제한 없음 — 그래도 쓴 양은 센다). scale = 가중 박 한 단위의 값(15단계 [V1] 묶음 단계는 PAIR_COST.scale, 그 밖은 1) */
class Meter {
  /** 이 호출이 쓴 양 */
  used = 0;
  /** 이 호출이 한도 때문에 무언가를 하지 못했나 */
  hit = false;
  constructor(
    private readonly b?: BlameBudget,
    private readonly scale: number = 1,
  ) {}
  /** cost(가중 박 — 눈금 단위) × scale + fixed(이미 몫 단위인 고정 비용)를 쓸 수 있나 */
  can(cost: number, fixed = 0): boolean {
    return !this.b || this.b.used + cost * this.scale + fixed <= this.b.limit;
  }
  /** cost 를 쓸 수 있으면 쓰고 true, 아니면 아무것도 쓰지 않고 한도 도달을 표시한 뒤 false */
  take(cost: number): boolean {
    if (!this.can(cost)) {
      this.miss();
      return false;
    }
    const c = cost * this.scale;
    this.used += c;
    if (this.b) this.b.used += c;
    blameMeterStats[statOf(cost)]++;
    return true;
  }
  /** 확인에 꼭 필요한 작은 계산(가정 장면·원래 진행 한 박)은 남은 예산과 무관하게 센다 — 한도를 조금 넘을 수 있다(그 뒤 시험은 모두 막힘) */
  spendForced(cost: number, kind: 'structural' | 'scene' = 'structural'): void {
    const c = cost * this.scale;
    this.used += c;
    if (this.b) this.b.used += c;
    blameMeterStats[kind]++;
  }
  /** 15단계 [V1] 눈금에 들지 않던 고정 비용(몫 단위 그대로 — PAIR_COST.stage·guard)을 남은 예산과 무관하게 센다 */
  spendFixed(cost: number): void {
    this.used += cost;
    if (this.b) this.b.used += cost;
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

/** 앞으로의 진행을 정하는 상태 부분(의심·인사 누적 제외 — 둘 다 부위 큐·교대 판정에 쓰이지 않는다). 15단계 보완: 테스트(core.rules15 — mechDiffers 필요조건)용으로 내보냄(index.ts 는 내보내지 않음) */
export function mechKey(s: SimState): string {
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

/**
 * 원래 진행과 합류 검사: 상태 s 가 원래 진행 states[n] 과 mechKey 가 같은가(원래 쪽 mechKey 는 지연 계산 캐시).
 * 15단계 보완: 먼저 mechDiffers(틀림없이 다른가 — 빠른 필요조건)로 거르고, 그렇지 않을 때만 mechKey 를 견준다 — 결과는 mechKey 비교와 같고(mechDiffers 가 참이면
 * mechKey 도 다름) 시간만 줄인다(합류하지 않는 박마다 상태 전체를 키 정렬 직렬화하던 비용 — 15단계 보완 프로파일에서 패널 시간의 약 15%).
 */
function origSame(states: readonly SimState[]): (n: number, s: SimState) => boolean {
  const cache = new Map<number, string>();
  return (n, s) => {
    const o = states[n];
    if (!o || mechDiffers(s, o)) return false;
    let k = cache.get(n);
    if (k === undefined) cache.set(n, (k = mechKey(o)));
    return k === mechKey(s);
  };
}

// ───────────── 8단계 보완: 계획 편집 반사실·교대 보존 검사(B1·B2) ─────────────

/** 반사실 편집: (박, 배우) 항목 빼기(drop)와 그 자리에 행동 넣기·바꾸기(put — 같은 키면 put 이 이김) — 공개 형 PlanEditSpec 과 같음 */
type PlanEdit = PlanEditSpec;

/** 11단계: 편집을 계획에 적용한 새 계획(순수 — 입력 불변, plan.ts setAction 과 같은 정규형). 처방을 '처음부터' 다시 계산해 확인할 때 쓴다 */
export function applyPlanEdit(plan: Plan, e: PlanEditSpec): Plan {
  let out = plan;
  for (const d of e.drop) out = setAction(out, d.beat, d.actor, null);
  for (const p of e.put) out = setAction(out, p.beat, p.actor, p.action);
  return out;
}

/** 편집 복사(결과에 넣을 때 — 호출한 쪽이 고쳐도 엔진 내부 값과 섞이지 않게) */
const copyEdit = (e: PlanEdit): PlanEditSpec => ({ drop: e.drop.map((x) => ({ beat: x.beat, actor: x.actor })), put: e.put.map((x) => ({ beat: x.beat, actor: x.actor, action: x.action })) });

/** 11단계 [K7]: 퇴장·잠금 거부 — 그 배우가 계획대로 떠났거나(퇴장) 마지막 퇴장 뒤 무대가 잠긴 결과라 편집이 노린 부작용이 아니다 */
const LEAVE_REASONS: ReadonlySet<string> = new Set(['EXITED', 'LOCKED']);

/**
 * 12단계 [L5] 딸린 거부의 대상: 편집이 놓거나 치우거나 옮긴 작동기 — 편집 행동(뺀 항목의 원래 행동·넣은/바꾼 행동·바꾼 자리의 원래 행동, editActions) 가운데
 * 설치(그 도구)·옮기기(그 작동기). 그 작동기를 대상으로 하던 뒤 행동(연결 작동기·옮기기·설치)이 거부되면 그 장치가 없거나 다른 칸에 있기 때문 — 편집의 직접 결과다.
 * 바퀴 박자 편집(조정·가동·정지)·연결 값 바꾸기는 장치를 없애거나 옮기지 않으므로 여기 들지 않는다(그 때문에 다른 배우의 연결이 거부되면 독립 거부 — K7 강등).
 */
function depTargets(idx: Map<number, BeatActions>, e: PlanEdit): Set<ToolId> {
  const out = new Set<ToolId>();
  for (const x of editActions(idx, e)) {
    const a = x.action;
    if (a?.type === 'install') out.add(a.tool);
    else if (a?.type === 'shift') out.add(a.actuator);
  }
  return out;
}

/** 12단계 [L5]: 행동 a 가 편집이 놓거나 치우거나 옮긴 작동기(depTargets)를 대상으로 하는가 */
function depOn(a: Action, moved: ReadonlySet<ToolId>): boolean {
  if (!moved.size) return false;
  if (a.type === 'attach' || a.type === 'shift') return moved.has(a.actuator);
  if (a.type === 'install') return moved.has(a.tool);
  return false;
}

const isEditedKey = (e: PlanEdit, n: number, actor: ActorId): boolean => e.drop.some((x) => x.beat === n && x.actor === actor) || e.put.some((x) => x.beat === n && x.actor === actor);

/**
 * 11단계 [K7]: n 박 반사실 보고서 rep 에서 편집 밖 항목 중 원래(orig) 받아들여졌는데 새로 거부된 행동을 out 에 더한다(독립·딸린 거부 각각 최대 REJECT_KEEP).
 * 부작용이 아닌 거부는 세지 않는다: 퇴장·잠금 거부(LEAVE_REASONS), 그 박 시작 반사실 상태 pre 에서 효과가 없는 행동(이미 가동 중인 바퀴 가동·이미 멈춘 바퀴 정지 —
 * 받아들여졌어도 결과가 같음). 호출한 쪽은 목표 박 이하에서만 부른다(목표 뒤 거부는 목표를 이룬 수단일 수 없음 — 12단계 [L1] (b) 꼬리 laterRejected 로 밝힘).
 * 12단계 [L5]: 대상 작동기를 편집이 놓거나 치우거나 옮긴 행동(moved — depTargets)의 거부는 dep = true(딸린 거부 — 강등 사유 아님, 꼬리로만 밝힘).
 */
function newRejectsAt(orig: BeatReport | undefined, rep: BeatReport, e: PlanEdit, n: number, out: NewReject[], pre: SimState, moved: ReadonlySet<ToolId>): void {
  if (!orig) return;
  for (const r of rep.actions) {
    if (r.auto || r.ok || LEAVE_REASONS.has(r.reason ?? '')) continue;
    if (isEditedKey(e, n, r.actorId)) continue;
    const a = r.action;
    if ((a.type === 'start' && pre.wheels[a.wheel]?.running) || (a.type === 'stop' && pre.wheels[a.wheel] && !pre.wheels[a.wheel]!.running)) continue;
    const dep = depOn(a, moved);
    if (out.filter((x) => !!x.dep === dep).length >= REJECT_KEEP) continue;
    const o = orig.actions.find((x) => x.actorId === r.actorId && !x.auto);
    if (o && o.ok) out.push({ beat: n, actor: r.actorId, action: a, reason: r.reason ?? 'BAD_ACTION', ...(dep ? { dep: true } : {}) });
  }
}

/**
 * 12단계 [L1] (a) 목표 길(goal path): 목표 박 이하의 새 받아들여짐 가운데 '목표를 이룬 수단'으로 볼 것 — 그 목표의 판정이 보는 것을 만드는 행동.
 *  - actor·actorUntil: 목표 배우(교대 = T 박 시작에 그 역할을 쥔 배우, 역할 큐 = H 박에 교대한 배우, 탑승 = 그 배우)의 actorUntil 박 이하 항목(그 배우가 목표를 위해 적은 계획)
 *  - devices: 목표 역할의 장치 — 그 역할이 주인인(R-10 처음 작업대 — deviceOwners) 또는 주인 없는(사전 배치 등) 비고정 작동기 중 어떤 칸·자세로 그 부위 창에 닿을 수
 *             있는 것(deviceWindowCells ≠ ∅ — 후보 장치 C 의 조건, K3 (b1) 처럼 다른 역할이 주인인 장치는 뺌) ∪ 역할 큐의 교대 장치 D ∪ 의심 장치 Z(의심 목표) ∪
 *             처방 편집이 넣은 행동의 대상 작동기(그 편집이 목표 장치로 삼은 것)
 *  - wheels : 그 장치들에 T(F) 박 시작 원래 상태에서 못·캠을 건 동력 바퀴 중 박자가 목표 배우의 것(tempoOwnedBy — [L2] 와 같은 원리: 다른 배우가 처음 맞춘 바퀴는 그 배우 역할 것) ∪
 *             목표 배우가 처음 맞춘 바퀴 ∪ D·Z 의 바퀴 ∪ 처방 편집이 넣은 조정·가동·정지의 바퀴·못·캠 연결의 동력원
 *  닿음: 설치·옮기기 = 그 작동기 ∈ devices, 연결 = 못·캠이고 작동기 ∈ devices(래치는 늘 길 밖 — R-6.3 래치는 큐·카운터 0 에 한 번 발화해 역할 박자를 낼 수 없고
 *  C 장치에 걸면 그 신호 자리 R-5.5 를 막는다: blameHandover 도 래치를 C 장치에 거는 값은 시험하지 않음), 조정·가동·정지 = 그 바퀴 ∈ wheels.
 *  길 밖의 새 받아들여짐(다른 배우의 다른 역할 장치·래치·다른 바퀴 박자)은 처방이 확인하는 목표와 무관하게 무대를 바꾸는 부작용 — K7 처럼 다른 고쳐짐이 없을 때만 고르고
 *  NewAccept.beforeGoal 로 밝힌다(YY42: 2박 막내 하품 캠을 날개 회전팔에서 빨래집게로 옮기면 4박 맏이 인사 래치 연결·5박 맏이 날개 조정이 새로 받아들여져
 *  래치를 써 버리고 12박 래치 연결이 NO_TOOL — 인사 잃음). 길 안의 것(Q29: 1박 턱 부채 설치를 넣으면 3박 하품 캠 연결이 살아남)은 수단이라 세지 않는다.
 */
interface GoalPath {
  /** 목표 역할(교대·역할 큐) — 의심·탑승 목표는 null */
  roleId: RoleId | null;
  actor: ActorId | null;
  actorUntil: number;
  devices: ReadonlySet<ToolId>;
  wheels: ReadonlySet<SourceId>;
}
type OnPath = (n: number, actor: ActorId, a: Action) => boolean;
/** [L1] (a) 길 시험 — on: 목표 길 위인가, other: 길 밖이면 다른 목표의 제 계획인가(otherGoalOf) */
interface PathTest {
  on: OnPath;
  other: (n: number, actor: ActorId, a: Action) => NewAccept['otherGoal'];
}

function onPathOf(level: LevelData, sim: BlameSim, gp: GoalPath, e: PlanEdit): PathTest {
  const ix = levelIndex(level);
  const devs = new Set(gp.devices);
  const wheels = new Set(gp.wheels);
  // 처방 편집이 넣은 행동의 대상(그 편집이 목표 장치·박자로 삼은 것)
  for (const p of e.put) {
    const a = p.action;
    if (a.type === 'install') devs.add(a.tool);
    else if (a.type === 'shift') devs.add(a.actuator);
    else if (a.type === 'attach' && ix.tool.get(a.tool)?.type !== 'latch') devs.add(a.actuator);
  }
  for (const p of e.put) {
    const a = p.action;
    if (a.type === 'tune' || a.type === 'start' || a.type === 'stop') wheels.add(a.wheel);
    else if (a.type === 'attach' && ix.tool.get(a.tool)?.type !== 'latch' && devs.has(a.actuator) && ix.wheel.has(a.source)) wheels.add(a.source);
  }
  const on: OnPath = (n, actor, a) => {
    // 래치 연결은 어떤 교대·부위 큐·의심·탑승 목표의 수단도 아니다(R-6.3 — 큐·카운터 0 에 한 번 발화): 목표 배우의 것이어도 길 밖
    if (a.type === 'attach' && ix.tool.get(a.tool)?.type === 'latch') return false;
    if (gp.actor !== null && actor === gp.actor && n <= gp.actorUntil) return true;
    switch (a.type) {
      case 'install':
        return devs.has(a.tool);
      case 'shift':
        return devs.has(a.actuator);
      case 'attach':
        return devs.has(a.actuator);
      case 'tune':
      case 'start':
      case 'stop':
        return wheels.has(a.wheel);
      default:
        return false;
    }
  };
  return { on, other: otherGoalOf(level, sim, gp.roleId) };
}

/** [L1] 그 역할이 주인인(또는 주인 없는) 비고정 작동기 중 그 부위 창에 닿을 수 있는 것(정적 — 예산 없음) */
function roleDevices(level: LevelData, roleId: RoleId): Set<ToolId> {
  const ix = levelIndex(level);
  const role = ix.role.get(roleId);
  const out = new Set<ToolId>();
  if (!role) return out;
  const owners = deviceOwners(level);
  const fixedIds = new Set(level.preinstalled.filter((p) => p.fixed).map((p) => p.toolId));
  for (const t of level.tools) {
    if (t.type !== 'actuator' || fixedIds.has(t.id)) continue;
    if ((owners.get(t.id) ?? roleId) !== roleId) continue;
    if (deviceWindowCells(level, t.id, role.partId).length) out.add(t.id);
  }
  return out;
}

/**
 * [L1] 목표 길 만들기(계획·레벨·원래 states 만 — 예산 없음): 역할 roleId 의 목표(교대 박·역할 큐 박 beat), 목표 배우 actor(actorUntil 박까지), 더할 장치·바퀴(D·Z).
 * 바퀴 = beat 박 시작 원래 상태에서 그 장치들에 못·캠을 건 바퀴 중 박자가 목표 배우의 것(배우가 없으면 — 사전 설치 역할 — 거르지 않음) ∪ 목표 배우가 처음 맞춘 바퀴 ∪ 더한 바퀴.
 */
function goalPathOf(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  roleId: RoleId | null,
  beat: number,
  actor: ActorId | null,
  actorUntil: number,
  extra?: { devices?: readonly ToolId[]; wheels?: readonly SourceId[] },
): GoalPath {
  const ix = levelIndex(level);
  const devices = roleId ? roleDevices(level, roleId) : new Set<ToolId>();
  for (const d of extra?.devices ?? []) devices.add(d);
  const wheels = new Set<SourceId>(extra?.wheels ?? []);
  const prev = sim.states[Math.max(0, beat - 1)];
  if (prev)
    for (const sg of Object.values(prev.signals))
      if (sg.type !== 'latch' && devices.has(sg.actuatorId) && ix.wheel.has(sg.sourceId) && (actor === null || tempoOwnedBy(plan, sim, sg.sourceId, beat, actor))) wheels.add(sg.sourceId);
  if (actor !== null) for (const w of level.wheels) if (firstPreparer(plan, sim, w.id, beat) === actor) wheels.add(w.id);
  return { roleId, actor, actorUntil, devices, wheels };
}

/** [L1] 교대 목표(역할 roleId 의 T 박 교대)의 길 — 목표 배우 = T 박 시작에 그 역할을 쥔 배우(T 박까지) */
function handoverPath(level: LevelData, plan: Plan, sim: BlameSim, roleId: RoleId, T: number): GoalPath {
  const holder = level.actors.find((a) => sim.states[T - 1]?.actors[a.id]?.boundRole === roleId)?.id ?? null;
  return goalPathOf(level, plan, sim, roleId, T, holder, T);
}

/**
 * [L1] (a) 다른 목표의 제 계획(NewAccept.otherGoal): 래치 연결이면 인사 장치(큐 동력원 + 인사 부위 창에 닿을 수 있는 작동기 — level.bow)일 때만 'bow',
 * 그 밖에는 그 박 시작(원래 states)에 그 배우가 쥔 역할이 목표 역할이 아니면 그 역할. 둘 다 아니면 undefined(교란).
 */
function otherGoalOf(level: LevelData, sim: BlameSim, targetRole: RoleId | null): (n: number, actor: ActorId, a: Action) => NewAccept['otherGoal'] {
  const ix = levelIndex(level);
  const cueIds = new Set(level.cues.map((q) => q.id));
  return (n, actor, a) => {
    if (a.type === 'attach' && ix.tool.get(a.tool)?.type === 'latch') {
      const bow = level.bow;
      return bow && cueIds.has(a.source) && deviceWindowCells(level, a.actuator, bow.partId).length ? { kind: 'bow' } : undefined;
    }
    const r = sim.states[n - 1]?.actors[actor]?.boundRole ?? null;
    return r && r !== targetRole ? { kind: 'handover', roleId: r } : undefined;
  };
}

/**
 * 12단계 [L1] (a): n(≤ 목표 박) 박 반사실 보고서 rep 에서 편집 밖 장치 행동 중 원래(orig) 거부됐는데 받아들여지고(그 박 시작 반사실 상태 pre 에서 효과 있음 — noEffect 아님)
 * 목표 길 밖인 것(onPath 아님)을 out 에 더한다(최대 REJECT_KEEP, beforeGoal = true). 목표 박 이하의 판정 진행·판정 없는 진행 어느 쪽이든 보고서의 행동 판정은 같다.
 */
function newAcceptsAt(orig: BeatReport | undefined, rep: BeatReport, e: PlanEdit, n: number, out: NewAccept[], pre: SimState, path: PathTest | undefined): void {
  if (!orig || !path) return;
  for (const r of rep.actions) {
    if (out.length >= REJECT_KEEP) return;
    if (r.auto || !r.ok || !BLAME_KINDS.has(r.action.type) || isEditedKey(e, n, r.actorId)) continue;
    const o = orig.actions.find((x) => x.actorId === r.actorId && !x.auto);
    if (!o || o.ok || noEffect(r.action, pre) || path.on(n, r.actorId, r.action)) continue;
    const og = path.other(n, r.actorId, r.action);
    out.push({ beat: n, actor: r.actorId, action: r.action, origReason: o.reason ?? 'BAD_ACTION', beforeGoal: true, ...(og ? { otherGoal: og } : {}) });
  }
}

/** 11단계 [K7]·12단계 [L1]·[L5]: 고르는 순서에서 강등할 부작용 — 독립 새 거부(딸린 거부 제외) 또는 목표 길 밖의 목표 박 이하 새 받아들여짐 */
const sideEffect = (nr: readonly NewReject[] | undefined, na: readonly NewAccept[] | undefined): boolean => !!nr?.some((x) => !x.dep) || !!na?.some((x) => x.beforeGoal && !x.otherGoal);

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

/** 그 박 시작 상태 pre 에서 효과가 없는 받아들여진 장치 행동(같은 주기·위상 조정, 이미 가동 중인 바퀴 가동, 이미 멈춘 바퀴 정지) */
function noEffect(a: Action, pre: SimState): boolean {
  const w = a.type === 'tune' || a.type === 'start' || a.type === 'stop' ? pre.wheels[a.wheel] : undefined;
  if (a.type === 'tune') return !!w && w.period === a.period && w.phase === a.phase;
  if (a.type === 'start') return !!w?.running;
  if (a.type === 'stop') return !!w && !w.running;
  return false;
}

/**
 * 11단계 보완 [K7′] + 12단계 [L1] (b) 꼬리 스캔(K7′ 의 newAcceptsM 을 넓힘): 편집 e 의 반사실에서 목표 박 goal 뒤의 편집 밖 장치 행동의 판정이 원래와 달라지는 것.
 *  - 대상: 계획의 유효 항목((박, 배우) 키의 마지막) 중 장치 행동(BLAME_KINDS — 무대에 남아 뒤 박의 부위 큐·인사 판정을 바꾸는 행동)이고 박 > goal, 박 ≥ 편집 첫 박,
 *    편집한 키가 아닌 것. 원래 판정은 sim.reports(있으면), 그 뒤 박은 구조 states 에서 그 박만 판정 없이 다시 진행해 본다(박마다 structural).
 *  - acc [K7′]: 원래 거부 → 반사실에서 받아들여지고 그 박 시작 상태에서 효과가 있음(noEffect 아님). 목표 뒤라 수단일 수 없고 처방이 확인한 범위 밖까지 무대를 바꾼다(R185).
 *  - rej [L1] (b): 원래 받아들여짐 → 반사실에서 거부(퇴장·잠금 거부, 이미 가동 중인 바퀴 가동·이미 멈춘 바퀴 정지 거부 제외 — K7 과 같은 잣대). 딸린 거부(depTargets)는 dep.
 *    YY42: 2박 하품 캠 연결 바꾸기로 4박 래치가 먼저 쓰여 12박 맏이 '인사 래치 → 머리 경첩'이 NO_TOOL(원래 받아들여짐) → 인사 잃음.
 *  - 반사실: 편집 첫 박부터 그런 항목의 마지막 박까지 판정 없이 진행(박마다 structural). 마지막 편집 박 뒤 원래 진행과 상태가 같아지면 그 뒤 판정은 원래와 같아 멈춘다.
 *  - 배우 행동(이동·교대·연기·대기)은 세지 않는다: 목표 뒤 그 배우의 이동·퇴장 판정이 바뀌는 것은 교대·탑승 목표 자체의 결과이고, 마지막 퇴장 뒤(부위 큐·인사) 판정은 장치만 본다.
 *  - 예산: 박마다 structural 을 쓰고 모자라면 거기서 멈춘다(cut — 본 박까지, 없다는 단정은 아님). 결정적·순수. 각각 최대 REJECT_KEEP 개.
 */
function tailScanM(level: LevelData, plan: Plan, sim: BlameSim, idx: Map<number, BeatActions>, e: PlanEdit, goal: number, m: Meter): { acc: NewAccept[]; rej: NewReject[]; to: number; cut: boolean } {
  const acc: NewAccept[] = [];
  const rej: NewReject[] = [];
  const states = sim.states;
  const reports = sim.reports;
  const top = Math.min(level.totalBeats, states.length - 1);
  if (!e.drop.length && !e.put.length) return { acc, rej, to: top, cut: false };
  const b = editFirst(e);
  if (!Number.isInteger(b) || b < 1 || !states[b - 1]) return { acc, rej, to: top, cut: false };
  const lo = Math.max(Math.floor(goal) + 1, b);
  const lastI = new Map<string, number>();
  plan.entries.forEach((x, i) => lastI.set(keyOf(x.beat, x.actor), i));
  const ents = plan.entries
    .filter((x, i) => lastI.get(keyOf(x.beat, x.actor)) === i && !!x.action && BLAME_KINDS.has(x.action.type) && Number.isInteger(x.beat) && x.beat >= lo && x.beat <= top && !isEditedKey(e, x.beat, x.actor))
    .sort((x, y) => x.beat - y.beat);
  if (!ents.length) return { acc, rej, to: top, cut: false };
  // 원래 판정(원래 보고서 — 판정 보고서가 없으면 그 박만 판정 없이 다시 진행)
  const origAt = new Map<number, BeatReport | null>();
  type W = { actor: ActorId; action: Action; reason: RejectReason | null };
  const watch = new Map<number, W[]>();
  let cut = false;
  let known = top;
  for (const x of ents) {
    let rep = origAt.get(x.beat);
    if (rep === undefined) {
      if (x.beat <= reports.length) rep = reports[x.beat - 1] ?? null;
      else if (m.take(W_S)) rep = stepBeat(level, states[x.beat - 1]!, idx.get(x.beat) ?? {}, { judge: false }).report;
      else {
        cut = true;
        known = x.beat - 1;
        break;
      }
      origAt.set(x.beat, rep);
    }
    const r = rep?.actions.find((a) => a.actorId === x.actor && !a.auto);
    if (!r) continue;
    const list = watch.get(x.beat) ?? [];
    list.push({ actor: x.actor, action: x.action, reason: r.ok ? null : r.reason ?? 'BAD_ACTION' });
    watch.set(x.beat, list);
  }
  if (!watch.size) return { acc, rej, to: known, cut };
  const hi = Math.max(...watch.keys());
  const last = editLast(e);
  const sameOrigAt = origSame(states);
  const moved = depTargets(idx, e);
  let state = states[b - 1]!;
  let to = known;
  for (let n = b; n <= hi; n++) {
    if (acc.length >= REJECT_KEEP && rej.length >= REJECT_KEEP) break;
    if (!m.take(W_S)) {
      cut = true;
      to = Math.min(known, n - 1);
      break;
    }
    const { state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: false });
    for (const x of watch.get(n) ?? []) {
      const r = report.actions.find((a) => a.actorId === x.actor && !a.auto);
      if (!r) continue;
      if (x.reason !== null) {
        // 원래 거부 → 받아들여짐(K7′)
        if (r.ok && !noEffect(x.action, state) && acc.length < REJECT_KEEP) acc.push({ beat: n, actor: x.actor, action: x.action, origReason: x.reason });
      } else if (!r.ok && !LEAVE_REASONS.has(r.reason ?? '') && rej.length < REJECT_KEEP) {
        // 원래 받아들여짐 → 거부(L1 b) — 효과 없는 가동·정지의 거부는 세지 않음
        const a = x.action;
        if ((a.type === 'start' && state.wheels[a.wheel]?.running) || (a.type === 'stop' && state.wheels[a.wheel] && !state.wheels[a.wheel]!.running)) continue;
        rej.push({ beat: n, actor: x.actor, action: a, reason: r.reason ?? 'BAD_ACTION', ...(depOn(a, moved) ? { dep: true } : {}) });
      }
    }
    if (n >= last) {
      if (sameOrigAt(n, s)) break; // 원래 진행과 합류 — 뒤 항목의 판정은 원래와 같음
    }
    state = s;
  }
  return { acc, rej, to, cut };
}

/** [L6] 꼬리 하나(동반 꼬리 → 꼬리 스캔 순 — 같은 예산 계량기). 13단계 [M4]: bow = true 면 그 뒤 인사 부위 변화(bowScanM — 꼬리 맨 끝) */
function tailOf(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  idx: Map<number, BeatActions>,
  e: PlanEdit,
  goal: number,
  coFailures: readonly CoFailure[],
  coFixes: readonly CoFix[] | undefined,
  m: Meter,
  bow = false,
): TailFacts {
  const co = markCoFixes(level, plan, sim, e, coFailures, coFixes, m);
  const t = tailScanM(level, plan, sim, idx, e, goal, m);
  const out: TailFacts = { newlyAccepted: t.acc, laterRejected: t.rej, coFailures: co, scannedTo: t.to, cut: t.cut };
  if (bow) {
    const bc = bowScanM(level, plan, sim, idx, e, m);
    out.bowChange = bc.change;
    out.bowCut = bc.cut;
    out.bowExact = bc.exact;
  }
  return out;
}

// ───────────── 13단계 [M4]: 계산 처방의 인사 부위 변화(BowChange) ─────────────

type BowClass = 'N' | 'B' | 'X';

/** 머리 창(인사 판정 창) 기하 — 레벨 데이터만의 함수(캐시) */
interface HeadGeom {
  head: PartSpec;
  pw: PixWin;
  /** 목표에서 머리만 p = 0 / p = 1 로 바꾼 머리 폴리곤(R-8.1 T_N·T_B — judge.ts bowPolys 와 같음) */
  N: Polygon;
  B: Polygon;
  thr: number;
  /** 캐스터 서명 → 머리 창 픽셀 중심을 하나라도 덮는가(정확 — 그 창으로 래스터). 시간 캐시: 캐스터 서명의 순수 함수라 결과·예산과 무관 */
  hits: Map<string, boolean>;
  /** 머리 창 서명 → 분류(R-8.1). 시간 캐시: 서명의 순수 함수라 결과·예산과 무관(예산은 캐시와 상관없이 호출마다 센다) */
  cls: Map<string, BowClass>;
  /** (도구, 칸) → 머리를 움직이는 작동기인가(headMover — 정적 기하 캐시) */
  movers: Map<string, boolean>;
}
const headGeomCache = new WeakMap<LevelData, HeadGeom | null>();
function headGeomOf(level: LevelData): HeadGeom | null {
  if (headGeomCache.has(level)) return headGeomCache.get(level)!;
  let hg: HeadGeom | null = null;
  const bow = level.bow;
  const head = bow ? levelIndex(level).part.get(bow.partId) : undefined;
  if (bow && head) {
    const g = levelGrid(level);
    const anchor = cellAnchor(level, head.cell);
    hg = { head, pw: gridWindow(g, head.window), N: placeShape(level, head.shape, anchor, 0), B: placeShape(level, head.shape, anchor, 1), thr: bow.threshold, hits: new Map(), cls: new Map(), movers: new Map() };
  }
  headGeomCache.set(level, hg);
  return hg;
}

/** 시간 캐시 크기 한도(넘으면 비움 — 결과와 무관) */
const HEAD_CACHE_MAX = 50000;
function capSet<V>(m: Map<string, V>, k: string, v: V): void {
  if (m.size >= HEAD_CACHE_MAX) m.clear();
  m.set(k, v);
}

const headSpans = new SpanBuf(1024);
/** 폴리곤이 머리 창의 픽셀 중심을 하나라도 덮는가(R-3.1 래스터 규칙 그대로 — 창으로 자른 래스터) */
function coversWindow(level: LevelData, hg: HeadGeom, key: string, poly: () => Polygon): boolean {
  let v = hg.hits.get(key);
  if (v === undefined) {
    headSpans.reset();
    scanPolygon(poly(), levelGrid(level), hg.pw, headSpans);
    v = headSpans.n > 0;
    capSet(hg.hits, key, v);
  }
  return v;
}

/** 창 래스터 → 창 크기 표시 배열(1 = 픽셀 중심이 폴리곤 안) */
function headMask(level: LevelData, hg: HeadGeom, poly: Polygon): Uint8Array {
  const pw = hg.pw;
  const w = Math.max(0, pw.i1 - pw.i0);
  const out = new Uint8Array(w * Math.max(0, pw.j1 - pw.j0));
  headSpans.reset();
  scanPolygon(poly, levelGrid(level), pw, headSpans);
  const a = headSpans.data;
  for (let k = 0; k < headSpans.n; k++) {
    const row = (a[k * 3]! - pw.j0) * w - pw.i0;
    out.fill(1, row + a[k * 3 + 1]!, row + a[k * 3 + 2]!);
  }
  return out;
}
function maskIoU(x: Uint8Array, y: Uint8Array): number {
  let i = 0;
  let u = 0;
  for (let k = 0; k < x.length; k++) {
    if (x[k] && y[k]) i++;
    if (x[k] || y[k]) u++;
  }
  return u === 0 ? 0 : i / u;
}
const MOVER_POSES: readonly number[] = [0, 0.25, 0.5, 0.75, 1];
/**
 * 13단계 [M4] 머리를 움직이는 작동기(정적 기하 — 레벨 데이터만의 함수, 캐시): 작동기 도구 toolId 를 칸 cell 에 두면 자세 표본(0·¼·½·¾·1) 중 하나에서
 * 그 그림자 하나의 머리 창 부분이 머리 목표 폴리곤(p = 0 숙이기 전 또는 p = 1 숙인 자세)의 머리 창 부분과 IoU ≥ 인사 기준(level.bow.threshold)이 되는가.
 * 곧 그 그림자 하나로 머리의 숙임 전·후 모양을 만들 수 있는 작동기(종합 무대: 머리 경첩). 머리 창을 가리기만 하는 작동기(빨래집게·큰 우산 등)는 아니다 —
 * 그 영향은 정확 계산(a)의 분류로만 센다.
 */
function headMover(level: LevelData, hg: HeadGeom, toolId: ToolId, cell: CellRef): boolean {
  const key = `${toolId}|${cell.r},${cell.c}`;
  let v = hg.movers.get(key);
  if (v === undefined) {
    v = false;
    const tool = levelIndex(level).tool.get(toolId);
    if (tool && tool.type === 'actuator') {
      const mN = headMask(level, hg, hg.N);
      const mB = headMask(level, hg, hg.B);
      const anchor = cellAnchor(level, cell);
      for (const p of MOVER_POSES) {
        const d = headMask(level, hg, placeShape(level, tool.shape, anchor, p));
        if (maskIoU(d, mN) >= hg.thr || maskIoU(d, mB) >= hg.thr) {
          v = true;
          break;
        }
      }
    }
    capSet(hg.movers, key, v);
  }
  return v;
}

/**
 * 해결된 박 rb 의 서브포즈마다 머리 창 서명: full = 머리 창에 닿는 작동기·역할 소품·배우 몸(장면 순)과 목표 자세 — 분류(R-8.1)는 이것만의 함수,
 * mov = 머리를 움직이는 작동기(headMover)의 자리·자세(창에 닿든 아니든 — firstBeat '머리 움직임'). 세트는 늘 같아 넣지 않는다.
 */
function headSigs(level: LevelData, hg: HeadGeom, rb: ResolvedBeat): { full: string[]; mov: string[] } {
  const ix = levelIndex(level);
  const prev = rb.prev;
  const actIds: ToolId[] = [];
  for (const t of level.tools) if (prev.actuators[t.id]) actIds.push(t.id);
  for (const id of Object.keys(prev.actuators)) if (!ix.tool.has(id)) actIds.push(id);
  const full: string[] = [];
  const mov: string[] = [];
  for (let q = 0; q < 4; q++) {
    let a = '';
    let mv = '';
    for (const id of actIds) {
      const st = prev.actuators[id]!;
      const tool = ix.tool.get(id);
      if (!tool || tool.type !== 'actuator') continue;
      const p = rb.actuatorP[id]?.[q] ?? st.p;
      const key = `d|${id}|${st.cell.r},${st.cell.c}|${p}`;
      if (coversWindow(level, hg, key, () => placeShape(level, tool.shape, cellAnchor(level, st.cell), p))) a += key + ';';
      if (headMover(level, hg, id, st.cell)) mv += key + ';';
    }
    let o = '';
    for (const role of level.roles) {
      const rp = prev.rolePieces[role.id];
      const part = ix.part.get(role.partId);
      if (!rp || !rp.present || !part) continue;
      const p = rb.rolePieceP[role.id]?.[q] ?? rp.p;
      const key = `r|${role.id}|${p}`;
      if (coversWindow(level, hg, key, () => placeShape(level, part.shape, cellAnchor(level, part.cell), p))) o += key + ';';
    }
    for (const actor of level.actors) {
      const mo = rb.motion[actor.id];
      const pos = mo?.pos[q];
      if (!mo || !pos) continue;
      const key = `b|${actor.id}|${mo.sil}|${pos.x},${pos.y},${pos.z}`;
      if (coversWindow(level, hg, key, () => placeSilhouette(level, actor.silhouettes[mo.sil], pos))) o += key + ';';
    }
    let t = '';
    for (const part of level.parts) t += `${rb.targetP[part.id]?.[q] ?? 0},`;
    mov.push(mv);
    full.push(`${a}#${o}#${t}`);
  }
  return { full, mov };
}

let headC = new Uint16Array(0);
let headX = new Uint8Array(0);
let headY = new Uint8Array(0);
/** 해결된 박 rb 의 서브포즈 q 머리 창 분류(R-8.1 — judge.ts evaluateScene 의 인사 분류와 같은 계산을 머리 창으로 자른 래스터로) */
function headClassOf(level: LevelData, hg: HeadGeom, rb: ResolvedBeat, q: Subpose): 'N' | 'B' | 'X' {
  const g = levelGrid(level);
  const pw = hg.pw;
  const w = Math.max(0, pw.i1 - pw.i0);
  const N = w * Math.max(0, pw.j1 - pw.j0);
  if (headC.length < N) {
    headC = new Uint16Array(N);
    headX = new Uint8Array(N);
    headY = new Uint8Array(N);
  }
  headC.fill(0, 0, N);
  headX.fill(0, 0, N);
  headY.fill(0, 0, N);
  const sp = headSpans;
  const paint = (d: Uint8Array | Uint16Array, count: boolean): void => {
    const a = sp.data;
    for (let s = 0; s < sp.n; s++) {
      const k = s * 3;
      const row = (a[k]! - pw.j0) * w - pw.i0;
      for (let t = row + a[k + 1]!, e = row + a[k + 2]!; t < e; t++) d[t] = count ? d[t]! + 1 : 1;
    }
  };
  const scene = sceneFromResolved(level, rb, q);
  for (const c of scene.casters) {
    sp.reset();
    scanPolygon(c.screen, g, pw, sp);
    paint(headC, true);
  }
  for (const part of level.parts) {
    const isHead = part.id === hg.head.id;
    const pn = isHead ? hg.N : scene.target[part.id];
    const pb = isHead ? hg.B : scene.target[part.id];
    if (pn) {
      sp.reset();
      scanPolygon(pn, g, pw, sp);
      paint(headX, false);
    }
    if (pb) {
      if (pb !== pn) {
        sp.reset();
        scanPolygon(pb, g, pw, sp);
      }
      paint(headY, false);
    }
  }
  let ia = 0;
  let ua = 0;
  let ib = 0;
  let ub = 0;
  for (let k = 0; k < N; k++) {
    const s = headC[k]! > 0;
    const x = headX[k]! > 0;
    const y = headY[k]! > 0;
    if (s && x) ia++;
    if (s || x) ua++;
    if (s && y) ib++;
    if (s || y) ub++;
  }
  const a = ua === 0 ? 1 : ia / ua;
  const b = ub === 0 ? 1 : ib / ub;
  if (a >= hg.thr && a >= b) return 'N';
  if (b >= hg.thr && b > a) return 'B';
  return 'X';
}

// 13단계 [M4] 예산 가중(가중 진행 박 — 2의 거듭제곱 분수, 실측은 13단계 엔진 보고서):
//  W_BOW_PAIR  편집 구간 한 박: 편집 계획 판정 없는 진행(stepBeat) + 두 계획의 박 해결(resolveBeat)·머리 창 서명 + 합류 검사
//  W_BOW_ORIG  원래 계획만 한 박: 박 해결·머리 창 서명(판정 보고서가 없는 박 — 편집 구간 밖)
//  W_BOW_CLASS 이 호출에서 처음 보는 머리 창 서명 하나의 분류(서브포즈 장면 + 창 래스터 — judge 의 인사 분류와 같은 계산)
const W_BOW_PAIR = W_S * 2;
const W_BOW_ORIG = W_S / 2;
const W_BOW_CLASS = W_S * 2;

/** 해결된 박 하나의 머리 창 서명(서브포즈마다) */
interface HeadSig {
  full: string[];
  mov: string[];
  rb: ResolvedBeat;
}
/**
 * [M4] 원래 계획의 박마다 머리 창 서명 — 시간 캐시(sim.states 배열·계획 객체가 같으면 같은 값). 예산은 캐시와 상관없이 호출마다 센다
 * (UI 패널 캐시가 엔진 호출을 건너뛰어도 같은 입력·같은 남은 예산이면 같은 결과 — 결정성).
 */
const origHeadCache = new WeakMap<readonly SimState[], { plan: Plan; sigs: Map<number, HeadSig> }>();
function origHeadOf(level: LevelData, hg: HeadGeom, plan: Plan, states: readonly SimState[], idx: Map<number, BeatActions>): (n: number) => HeadSig {
  let c = origHeadCache.get(states);
  if (!c || c.plan !== plan) origHeadCache.set(states, (c = { plan, sigs: new Map() }));
  const sigs = c.sigs;
  return (n) => {
    let s = sigs.get(n);
    if (!s) {
      const rb = resolveBeat(level, states[n - 1]!, idx.get(n) ?? {}, n);
      sigs.set(n, (s = { ...headSigs(level, hg, rb), rb }));
    }
    return s;
  };
}

/**
 * [M4] 두 상태의 mechKey 가 틀림없이 다른가(빠른 필요조건 — 시간만 줄임): 장치·신호·바퀴·배우·역할 소품·잠금의 주요 값 중 하나라도 다르면 true.
 * false 면 mechKey 로 확인한다(같다는 단정이 아님). 값 비교는 !== (-0·0 은 같게 봄 — mechKey 직렬화와 어긋나지 않는 쪽). 15단계 보완: 모든 합류 검사(origSame)의 앞 거르개.
 */
export function mechDiffers(a: SimState, b: SimState): boolean {
  // mechKey 는 undefined 속성을 빼고 숫자는 JSON 으로 적는다 — 그와 어긋나지 않게: 정의된 키만 세고, 유한하지 않은 수(NaN·±Infinity — JSON 에서 모두 null)끼리는 같게 봄
  const keys = (o: Record<string, unknown>) => Object.keys(o).filter((k) => o[k] !== undefined);
  const nd = (x: number, y: number) => x !== y && (Number.isFinite(x) || Number.isFinite(y));
  if (a.locked !== b.locked) return true;
  const ka = keys(a.actuators);
  if (ka.length !== keys(b.actuators).length) return true;
  for (const k of ka) {
    const x = a.actuators[k]!;
    const y = b.actuators[k];
    if (!y || nd(x.p, y.p) || nd(x.cell.r, y.cell.r) || nd(x.cell.c, y.cell.c) || x.bowStage !== y.bowStage) return true;
  }
  const sa = keys(a.signals);
  if (sa.length !== keys(b.signals).length) return true;
  for (const k of sa) {
    const x = a.signals[k]!;
    const y = b.signals[k];
    if (!y || x.actuatorId !== y.actuatorId || x.sourceId !== y.sourceId || x.spent !== y.spent || nd(x.attachedAtBeat, y.attachedAtBeat)) return true;
  }
  for (const k of keys(a.wheels)) {
    const x = a.wheels[k]!;
    const y = b.wheels[k];
    if (!y || x.running !== y.running || nd(x.period, y.period) || nd(x.phase, y.phase)) return true;
  }
  for (const k of keys(a.actors)) {
    const x = a.actors[k]!;
    const y = b.actors[k];
    if (!y || x.boundRole !== y.boundRole || (x.cell === null) !== (y.cell === null) || (x.cell && y.cell && (nd(x.cell.r, y.cell.r) || nd(x.cell.c, y.cell.c)))) return true;
  }
  for (const k of keys(a.rolePieces)) {
    const x = a.rolePieces[k]!;
    const y = b.rolePieces[k];
    if (!y || x.present !== y.present || nd(x.p, y.p)) return true;
  }
  return false;
}

/** 분류열(박 순·서브포즈 순, X 건너뜀)로 인사 수 — engine stepBeat 인사 분류열(R-8.2)·bowCounts(R-8.3·R-12.4)와 같은 셈 */
function bowTallyOf(level: LevelData, cls: readonly BowClass[]): BowTally {
  const bw = level.bow!;
  let last: 'N' | 'B' = 'N';
  let pending: number | null = null;
  let inWindow = 0;
  let early = 0;
  for (let k = 0; k < cls.length; k++) {
    const c = cls[k];
    const n = Math.floor(k / 4) + 1;
    if (c === 'B' && last !== 'B') {
      pending = n;
      last = 'B';
    } else if (c === 'N' && last === 'B') {
      const start = pending ?? n;
      if (start < bw.windowStart) early++;
      else if (start <= bw.windowEnd && n >= bw.windowStart && n <= bw.windowEnd) inWindow++;
      pending = null;
      last = 'N';
    }
  }
  if (pending !== null && pending < bw.windowStart) early++;
  return { inWindow, early };
}

/**
 * 13단계 [M4]: 편집 e 의 인사 부위 변화(BowChange·BowScan 머리 주석). 결과는 (입력, 호출을 시작할 때 남은 예산)의 결정적 함수.
 * 1) 편집 구간 비교: 편집 첫 박 b 부터 편집 계획을 판정 없이 진행하며(박마다 W_BOW_PAIR) 두 계획의 박을 해결해 서브포즈마다 머리 창 서명을 비교한다.
 *    마지막 편집 박 뒤 원래 진행과 상태(mechKey)가 같아지면 멈춘다(그 뒤 두 계획의 장면은 같음). 서명이 다른 서브포즈 = D, 머리를 움직이는 작동기(headMover)의
 *    자리·자세가 다른 첫 박 = firstMove. D 가 비면 분류열이 원래와 같다(분류는 서명의 함수) → 밝힐 것 없음(정확).
 * 2a) D 의 분류만 비교: 원래 = 판정 보고서의 분류(있는 박) 또는 그 서명의 분류, 편집 = 그 서명의 분류(이 호출에서 처음 보는 서명마다 W_BOW_CLASS — 판정 보고서가
 *    있는 박의 원래 서명은 그 분류를 공짜로 앎). 모두 같으면 분류열이 같다 → 밝힐 것 없음(정확).
 * 2b) 다른 것이 있으면 원래 분류열 전체(판정 보고서가 없고 편집 구간 밖인 박마다 W_BOW_ORIG + 새 서명 분류)와 편집 분류열(원래에서 D 만 바꿈)로 인사 수를 세어
 *    다르면 {firstBeat: firstMove, exact: true, from, to}.
 * 예산이 모자라면: 1 이 끝났으면 firstMove 로 (b)(없으면 쓸 것 없음), 1 이 끝나지 않았으면 firstMove 로 (b), 없으면 cut. sim.states 가 끝 박까지 없으면 1 을
 * 원래와 합류할 때까지만 하고 합류하지 못하면 cut 과 같다.
 */
function bowScanM(level: LevelData, plan: Plan, sim: BlameSim, idx: Map<number, BeatActions>, e: PlanEdit, m: Meter): BowScan {
  const hg = headGeomOf(level);
  const states = sim.states;
  if (!hg || !level.bow || (!e.drop.length && !e.put.length)) return { change: null, cut: false, exact: true };
  const b = editFirst(e);
  if (!Number.isInteger(b) || b < 1 || !states[b - 1]) return { change: null, cut: false, exact: true };
  const total = level.totalBeats;
  const top = Math.min(total, states.length - 1);
  const last = editLast(e);
  const sameOrigAt = origSame(states);
  const orig = origHeadOf(level, hg, plan, states, idx);
  const reports = sim.reports;
  /** 판정 보고서의 인사 분류(그 박 보고서가 판정 보고서일 때만) */
  const repClass = (n: number, q: number): BowClass | null => {
    const rep = reports[n - 1];
    if (!rep || rep.beat !== n || rep.subposes.length !== 4) return null;
    return rep.subposes[q]?.bowClass ?? null;
  };
  /** 이 호출에서 분류를 아는 서명(판정 보고서에서 공짜로 또는 이 호출에서 센 분류) */
  const known = new Map<string, BowClass>();
  /** 이 호출에서 서명을 센 원래 박 */
  const seenO = new Set<number>();
  // 1) 편집 구간 비교
  const diff: Array<{ k: number; sig: string; rb: ResolvedBeat; q: Subpose }> = [];
  let state = states[b - 1]!;
  let firstMove: number | null = null;
  let merged = false;
  let cut = false;
  let n = b;
  for (; n <= top; n++) {
    if (n - 1 >= last && sameOrigAt(n - 1, state)) {
      merged = true; // 이 박부터 원래와 같음
      break;
    }
    if (!m.take(W_BOW_PAIR)) {
      cut = true;
      break;
    }
    const acts = editedActs(idx, e, n);
    const rbE = resolveBeat(level, state, acts, n);
    const sE = headSigs(level, hg, rbE);
    const sO = orig(n);
    seenO.add(n);
    for (let q = 0 as Subpose; q < 4; q = (q + 1) as Subpose) {
      const rc = repClass(n, q);
      if (rc && !known.has(sO.full[q]!)) known.set(sO.full[q]!, rc);
      if (sE.full[q] !== sO.full[q]) diff.push({ k: (n - 1) * 4 + q, sig: sE.full[q]!, rb: rbE, q });
      if (firstMove === null && sE.mov[q] !== sO.mov[q]) firstMove = n;
    }
    state = stepBeat(level, state, acts, { judge: false }).state;
  }
  // (b) 머리 움직임만: 편집 구간을 끝까지 비교했으면(cut 아님) firstMove 가 없을 때 쓸 것이 없다(밝히지 않음 — 정확 계산이 아님은 exact = false)
  const approx = (): BowScan =>
    firstMove !== null ? { change: { firstBeat: firstMove, exact: false }, cut: false, exact: false } : { change: null, cut: cut, exact: false };
  if (cut || (!merged && top < total)) {
    cut = true;
    return approx();
  }
  if (!diff.length) return { change: null, cut: false, exact: true };
  // 2) 정확 계산
  const classify = (sig: string, rb: ResolvedBeat, q: Subpose): BowClass | null => {
    const kc = known.get(sig);
    if (kc) return kc;
    if (!m.take(W_BOW_CLASS)) return null;
    let c = hg.cls.get(sig);
    if (!c) capSet(hg.cls, sig, (c = headClassOf(level, hg, rb, q)));
    known.set(sig, c);
    return c;
  };
  const clsO: Array<BowClass | undefined> = new Array<BowClass | undefined>(total * 4);
  const origClass = (t: number, q: Subpose): BowClass | null => {
    const k = (t - 1) * 4 + q;
    const have = clsO[k];
    if (have) return have;
    const rc = repClass(t, q);
    if (rc) return (clsO[k] = rc);
    if (!seenO.has(t)) {
      if (!m.take(W_BOW_ORIG)) return null;
      seenO.add(t);
    }
    const sO = orig(t);
    const c = classify(sO.full[q]!, sO.rb, q);
    if (c) clsO[k] = c;
    return c;
  };
  // 2a) 서명이 달라진 서브포즈의 분류만 비교 — 모두 같으면 분류열이 원래와 같다(인사 판정 그대로 — 계산)
  const clsD: BowClass[] = [];
  let anyDiff = false;
  for (const d of diff) {
    const cO = origClass(Math.floor(d.k / 4) + 1, d.q);
    const cE = cO === null ? null : classify(d.sig, d.rb, d.q);
    if (cO === null || cE === null) return approx();
    clsD.push(cE);
    if (cE !== cO) anyDiff = true;
  }
  if (!anyDiff) return { change: null, cut: false, exact: true };
  // 2b) 분류가 달라진 서브포즈가 있으면 두 분류열 전체로 인사 수
  for (let t = 1; t <= total; t++)
    for (let q = 0 as Subpose; q < 4; q = (q + 1) as Subpose) if (origClass(t, q) === null) return approx();
  const full = clsO as BowClass[];
  const clsE = full.slice();
  diff.forEach((d, x) => (clsE[d.k] = clsD[x]!));
  const from = bowTallyOf(level, full);
  const to = bowTallyOf(level, clsE);
  if (from.inWindow === to.inWindow && from.early === to.early) return { change: null, cut: false, exact: true };
  return { change: { firstBeat: firstMove, exact: true, from, to }, cut: false, exact: true };
}

/**
 * 11단계 보완 [K7′]: 처방 편집 edit 가 목표 박 goalBeat 뒤의 편집 밖 장치 행동을 '원래 거부 → 받아들여짐'으로 바꾸는 것(EditCheck.newlyAccepted 의 목표 뒤 부분과 같은 정의 —
 * 엔진 처방 결과는 이미 채워 둔다. UI 가 스스로 계산한 편집(인사 래치 자리 뺏김 등)에 같은 잣대를 쓸 때). sim = 같은 계획의 시뮬레이션(states 는 구조 진행이어도 됨).
 * opts.budget(패널 공유 예산): 박마다 structural — 모자라면 본 박까지. 결정적·순수. 12단계: 목표 뒤 새 거부까지 함께 보려면 tailFacts.
 */
export function newlyAcceptedBy(level: LevelData, plan: Plan, sim: BlameSim, edit: PlanEditSpec, goalBeat: number, opts?: { budget?: BlameBudget }): NewAccept[] {
  return tailScanM(level, plan, sim, indexPlan(plan), edit, goalBeat, new Meter(opts?.budget)).acc;
}

/**
 * 12단계 [L6] 꼬리 사실(TailFacts): 처방 편집 edit(엔진 결과의 edit — 처방 함수를 opts.tails = false 로 부른 뒤)와 그 목표 박 goalBeat 로, 고르는 순서와 무관한 밝힘만 계산한다.
 *  1) opts.coFailures 가 있으면 그 동반 실패마다 opts.coFixes 의 그 실패 처방이 함께 성립하는지(stillFixable — coFixHolds, 처방을 넘기지 않은 실패는 그대로)
 *  2) 목표 박 뒤 새 받아들여짐(K7′)·새 거부(L1 b) — tailScanM(판정 없는 진행, 박마다 structural)
 * 같은 순서·같은 잣대라 처방 함수를 opts.tails = true(기본)로 부른 결과의 꼬리와 같다(예산이 충분할 때). 결과는 (입력, 호출을 시작할 때 남은 예산)의 결정적 함수.
 * 목표 박: blameHandover·probeWheelStart·phaseFixAt = 교대 박, blameRoleCue = failBeat(F), blameSuspicion = failBeat, probeExitMove = 마감 박.
 * 목표 박 이하 길 밖의 새 받아들여짐(beforeGoal)은 처방 함수 결과 newlyAccepted 에 이미 있다(고르는 순서에 쓰므로 꼬리가 아님) — UI 는 둘을 이어 쓴다(박 순).
 *  3) 13단계 [M4]: opts.bow = true 이고 인사 레벨이면 그 뒤 인사 부위 변화(bowChange·bowCut·bowExact — BowChange·BowScan 머리 주석, 같은 계량기의 남은 예산).
 *     기본은 계산하지 않음(세 필드 없음 — 부르는 쪽이 예산 순서를 정함: 패널은 원인 줄·첫 고칠 것·부작용 꼬리를 모두 계산한 뒤 처방마다 패널 순서로 bowChangeOf 를
 *     부르는 것을 권함). 목표가 인사인 편집(인사 래치 지목 J5·래치 자리 뺏김 K5 등 UI 가 계산한 인사 처방)에는 부르지 않는다. 처방 함수의 꼬리(opts.tails = true)에는 들지 않는다.
 */
export function tailFacts(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  edit: PlanEditSpec,
  goalBeat: number,
  opts?: { budget?: BlameBudget; coFailures?: readonly CoFailure[]; coFixes?: readonly CoFix[]; bow?: boolean },
): TailFacts {
  return tailOf(level, plan, sim, indexPlan(plan), edit, goalBeat, opts?.coFailures ?? [], opts?.coFixes, new Meter(opts?.budget), opts?.bow === true);
}

/**
 * 13단계 [M4]: 처방 편집 edit 의 인사 부위 변화만 따로(BowChange·BowScan 머리 주석 — tailFacts(opts.bow = true) 의 3) 과 같은 계산). 패널의 원인 줄·첫 고칠 것·부작용
 * 꼬리를 모두 계산한 뒤 남은 예산으로 처방마다 부를 때 쓴다(밝힘이 다른 꼬리의 예산을 먼저 쓰지 않게). 인사 레벨이 아니면 { change: null, cut: false, exact: true }.
 * 결과는 (입력, 호출을 시작할 때 남은 예산)의 결정적 함수. sim.states 는 끝 박까지 있어야 정확 계산(exact)을 한다(판정 보고서 sim.reports 는 있는 박까지 그 분류를 쓴다).
 * 같은 패널의 처방들은 같은 sim.states 배열·같은 plan 객체로 부르면 원래 계획 쪽 계산(박 해결·서명)을 시간 캐시로 나눠 쓴다(예산은 호출마다 같게 셈).
 */
export function bowChangeOf(level: LevelData, plan: Plan, sim: BlameSim, edit: PlanEditSpec, opts?: { budget?: BlameBudget }): BowScan {
  if (!level.bow) return { change: null, cut: false, exact: true };
  return bowScanM(level, plan, sim, indexPlan(plan), edit, new Meter(opts?.budget));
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
  /** [K7] 편집 밖 항목 중 새로 거부된 행동(진행한 박만 — 합류 뒤 박은 원래와 같음). 12단계 [L5]: 딸린 거부는 dep */
  newlyRejected: NewReject[];
  /** 12단계 [L1] (a): 목표 박 이하 목표 길 밖의 새 받아들여짐(beforeGoal — onPath 를 넘겼을 때만) */
  newlyAccepted: NewAccept[];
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
  run: (e: PlanEdit, target: number, m: Meter, own: OwnFail, path?: PathTest) => VerifyRun | null;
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
  const sameOrigAt = origSame(states);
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
  const run = (e: PlanEdit, target: number, m: Meter, own: OwnFail, path?: PathTest): VerifyRun | null => {
    const b = editFirst(e);
    const base = (): VerifyRun => ({ invalid: false, failure: null, raised: null, residual: null, coFailures: [], cut: false, beats: 0, newlyRejected: [], newlyAccepted: [] });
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
    const moved = depTargets(idx, e);
    for (let n = b; n <= Fp; n++) {
      if (n <= last) m.take(W_J);
      else if (!m.take(W_J)) {
        out.cut = true;
        return out;
      }
      out.beats++;
      const { state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: true });
      if (!putsAccepted(e, n, report)) return { ...base(), invalid: true, beats: out.beats };
      if (n <= target) {
        newRejectsAt(reports[n - 1], report, e, n, out.newlyRejected, state, moved);
        newAcceptsAt(reports[n - 1], report, e, n, out.newlyAccepted, state, path);
      }
      if (judgeAt(n, report.failures, report.suspicionAfter)) return out;
      if (n >= lastEdit && n < Fp && !needBow) {
        if (sameOrigAt(n, s)) {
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
 * 11단계 [K3]: 두 처방을 함께 적용해도 둘째 처방(coFix — 원래 계획에서 계산한 동반 실패의 처방)의 목표가 성립하는가 — J4 동반 꼬리
 * '(같은 박 … 실패는 이 패널의 다른 항목 — 따로 고침)'가 참인지(그 처방이 편집 뒤에도 그대로 성립) 계산으로 확인한다.
 *  - 두 편집이 같은 (박, 배우)를 서로 다르게 고치면(다른 행동을 넣거나 한쪽은 빼고 한쪽은 넣음) false — 그 처방을 그대로 따를 수 없음.
 *  - 아니면 두 편집을 합친 계획을 가장 이른 편집 박 − 1 상태부터 목표 박까지 진행한다: 'handover'·'board' 는 판정 없이(교대·퇴장은 늘 기록됨 — R-12.8),
 *    'roleCue'·'suspicion' 은 판정 진행(시작 의심 = 원래 판정 보고서 값). 목표가 이루어지면 true, 아니면 false.
 *  - 예산(opts.budget): (목표 박 − 첫 편집 박 + 1) × (structural | judged) 를 미리 확인 — 모자라면 null(확인 못 함). 목표 박이 sim 범위 밖이면 null.
 *  - 결정적·순수.
 */
export function coFixHolds(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  edit: PlanEditSpec,
  coFix: { edit: PlanEditSpec; goal: EditGoal },
  opts?: { budget?: BlameBudget },
): boolean | null {
  return coFixHoldsM(level, plan, sim, edit, coFix, new Meter(opts?.budget));
}

function coFixHoldsM(level: LevelData, plan: Plan, sim: BlameSim, edit: PlanEditSpec, coFix: { edit: PlanEditSpec; goal: EditGoal }, m: Meter): boolean | null {
  // 두 편집 합치기 — 키마다 결과(넣은 행동, 없으면 빼기). 같은 키를 서로 다르게 고치면 그 처방을 그대로 따를 수 없음
  const outcome = (x: PlanEditSpec) => {
    const out = new Map<string, { beat: number; actor: ActorId; action: Action | null }>();
    for (const d of x.drop) out.set(keyOf(d.beat, d.actor), { beat: d.beat, actor: d.actor, action: null });
    for (const p of x.put) out.set(keyOf(p.beat, p.actor), { beat: p.beat, actor: p.actor, action: p.action });
    return out;
  };
  const merged = outcome(edit);
  for (const [k, v] of outcome(coFix.edit)) {
    const a = merged.get(k);
    if (a && stableStringify(a.action) !== stableStringify(v.action)) return false;
    merged.set(k, v);
  }
  const vals = [...merged.values()];
  const e: PlanEdit = {
    drop: vals.filter((v) => !v.action).map((v) => ({ beat: v.beat, actor: v.actor })),
    put: vals.filter((v): v is { beat: number; actor: ActorId; action: Action } => !!v.action),
  };
  const g = coFix.goal;
  const b = editFirst(e);
  const reports = sim.reports;
  const states = sim.states;
  if (!Number.isInteger(b) || b < 1 || !states[b - 1] || !Number.isInteger(g.beat) || g.beat > level.totalBeats || !states[g.beat - 1]) return null;
  if (g.beat < b) return null;
  const judged = g.kind === 'roleCue' || g.kind === 'suspicion';
  if (judged && b - 1 > reports.length) return null;
  const w = judged ? W_J : W_S;
  if (!m.can((g.beat - b + 1) * w)) {
    m.miss();
    return null;
  }
  const idx = indexPlan(plan);
  const origSusp = (n: number) => (n >= 1 ? reports[n - 1]?.suspicionAfter ?? 0 : 0);
  let state: SimState = judged ? { ...states[b - 1]!, suspicion: origSusp(b - 1) } : states[b - 1]!;
  if (judged && level.bow && g.beat === level.totalBeats) state = { ...state, bowTrack: replayBowTrack(reports, b - 1) };
  // roleCue: 그 역할이 b 박 시작에 이미 교대했거나 사전 설치 역할이면 처음부터 큐를 본다
  let handed = g.kind === 'roleCue' && (preinstalledRole(level, g.roleId) || !level.actors.some((a) => states[b - 1]!.actors[a.id]?.boundRole === g.roleId));
  for (let n = b; n <= g.beat; n++) {
    m.take(w);
    const { state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: judged });
    if (!putsAccepted(e, n, report)) return false;
    switch (g.kind) {
      case 'handover':
        if (report.handovers.some((h) => h.roleId === g.roleId && h.ok)) return true;
        break;
      case 'board':
        if (report.exits.some((x) => x.actorId === g.actorId && x.boarded)) return true;
        break;
      case 'roleCue':
        if (handed && roleCueFail(report, g.roleId)) return false;
        if (report.handovers.some((h) => h.roleId === g.roleId && h.ok)) handed = true;
        break;
      case 'suspicion':
        if (report.failures.some((f) => f.reason === 'SUSPICION')) return false;
        if (n === g.beat) return s.suspicion < level.suspicionLimit;
        break;
    }
    state = s;
  }
  return g.kind === 'roleCue' ? handed : false;
}

/**
 * 11단계 [K3] CoFix 만들기 — 엔진 처방 결과를 그 실패의 '원래 처방'(편집 + 그 처방이 단정한 목표)으로. 지목이 없으면 null.
 *  - handoverCoFix(hb)     : 교대 실패 지목 — 실패 = 그 역할을 쥔 배우의 MISSED_BUS, 목표 = 그 역할 교대가 교대 박 이하에서 성공
 *  - wheelStartCoFix(p, a) : 멈춘 바퀴 가동·위상·옮겨 걸기 — 실패 = 배우 a 의 MISSED_BUS, 목표 = 그 역할 교대 성공
 *  - exitMoveCoFix(p)      : 퇴장 이동 처방 — 실패 = 그 배우 MISSED_BUS, 목표 = 마감 이하 탑승
 *  - roleCueCoFix(br)      : 역할 큐 지목 — 실패 = 그 역할 POST_EXIT_CUE, 목표 = F(br.failBeat)까지 그 역할 부위 큐 통과
 *  - suspicionCoFix(sb)    : 의심 지목 — 실패 = SUSPICION, 목표 = 실패 박 의심 < 한도
 */
export function handoverCoFix(hb: HandoverBlame | null): CoFix | null {
  if (!hb?.culprit || !hb.actorId) return null;
  return { failure: { reason: 'MISSED_BUS', actorId: hb.actorId }, edit: hb.edit ?? handoverCandidateEdit(hb.culprit), goal: { kind: 'handover', roleId: hb.roleId, beat: hb.handoverBeat } };
}
export function wheelStartCoFix(p: WheelStartProbe | null, actorId: ActorId): CoFix | null {
  if (!p?.edit || !(p.start || p.retune || p.relinked)) return null;
  return { failure: { reason: 'MISSED_BUS', actorId }, edit: p.edit, goal: { kind: 'handover', roleId: p.roleId, beat: p.handoverBeat } };
}
export function exitMoveCoFix(p: ExitMoveProbe | null): CoFix | null {
  if (!p?.fix || !p.edit) return null;
  return { failure: { reason: 'MISSED_BUS', actorId: p.actorId }, edit: p.edit, goal: { kind: 'board', actorId: p.actorId, beat: p.deadline } };
}
export function roleCueCoFix(br: BlameResult | null): CoFix | null {
  if (!br?.edit) return null;
  return { failure: { reason: 'POST_EXIT_CUE', roleId: br.roleId }, edit: br.edit, goal: { kind: 'roleCue', roleId: br.roleId, beat: br.failBeat } };
}
export function suspicionCoFix(sb: SuspicionBlame | null): CoFix | null {
  if (!sb?.culprit || !sb.edit) return null;
  return { failure: { reason: 'SUSPICION' }, edit: sb.edit, goal: { kind: 'suspicion', beat: sb.failBeat } };
}

/** 11단계 [K3]: 지목 편집 edit 의 동반 실패마다 opts.coFixes 의 그 실패 처방이 함께 성립하는지(stillFixable) 표시한 새 목록(넘긴 처방이 없으면 그대로) */
function markCoFixes(level: LevelData, plan: Plan, sim: BlameSim, edit: PlanEditSpec | null, list: readonly CoFailure[], coFixes: readonly CoFix[] | undefined, m: Meter): CoFailure[] {
  if (!coFixes?.length || !edit) return list.map((f) => ({ ...f }));
  const same = (a: CoFix['failure'], f: CoFailure) => a.reason === f.reason && (a.roleId ?? null) === (f.roleId ?? null) && (a.actorId ?? null) === (f.actorId ?? null);
  return list.map((f) => {
    const fx = coFixes.find((x) => same(x.failure, f));
    if (!fx) return { ...f };
    return { ...f, stillFixable: coFixHoldsM(level, plan, sim, edit, fx, m) };
  });
}

/**
 * 교대 보존 검사(8단계 보완 B1 + 9단계 [H1] + 11단계 [K3]·[K4]): 반사실 처방이 '의심만 줄이고(또는 다른 부위만 고치고) 역할 넘기기를 망가뜨리는' 것이 되지 않게 한다.
 *  - 판정된 교대 시도 = 계획의 유효 교대 예약 중 원래 진행에서 교대 판정(HandoverCheck)이 나온 박. 역할 = 그 박 시작에 예약한 배우가 쥔 역할.
 *  - 편집 첫 박 b 에 대해, b 이하에서 이미 교대에 성공한 역할은 보지 않는다(편집은 박 끝에 적용되므로 b 박 교대에도 영향 없음).
 *  - 남은 역할(대기 중 — 아직 교대 안 했거나 원래 실패한 역할)마다 T = b 뒤 첫 성공 시도 박(없으면 b 뒤 첫 판정 시도 박),
 *    그 교대 장치 G = phaseFreeDevices(T) — [H1] 위상 무관(그 장치의 바퀴 위상 0..주기−1 가정 장면까지 보아 부위 창에 닿는 연결 작동기 + 그 못·캠·바퀴).
 *    8단계에는 실제 T 박 장면만 보아, 위상이 틀려 T 박에 창 밖에 있는 장치는 G 에서 빠져 보호가 꺼졌다(R144·R155·R31).
 *  - 요구: (a) 원래 T 에서 성공했으면 반사실도 T 이하에서 성공해야 하고, (b)(opts.touched, 기본 켬) 원래 실패했어도 편집이 그 역할의 교대 길에 닿으면
 *    반사실이 T 이하에서 성공해야 한다 — 교대를 앞둔 장치를 건드려 다른 것만 고치고 교대는 여전히 안 되면 그 역할은 결국 막힌다(MISSED_BUS).
 *    opts.exclude 역할은 보지 않는다(호출한 함수가 그 역할 교대를 따로 확인).
 *    '교대 길에 닿음'(편집의 행동 — 뺀 항목의 원래 행동·넣은/바꾼 행동·바꾼 자리의 원래 행동 — 가운데 하나라도):
 *      (b1) [9단계] G 에 닿음 — 설치·옮기기·연결 작동기 ∈ G, 조정·가동·정지 바퀴 ∈ G 바퀴. 11단계: 다른 장치를 G 바퀴에 걸거나 떼는 연결(동력원만 G 바퀴)은
 *           닿음이 아니다 — 그 바퀴 카운터(R-6.2)도 G 장치의 신호(R-5.5 작동기 하나에 신호 하나)도 바꾸지 않는다(Y220: 막내 못을 날개 바퀴에서 턱 바퀴로 옮겨 걸기는
 *           원래 실패하던 39박 날개 교대의 길을 건드리지 않음 — 9·10단계는 이것까지 닿음으로 보아 날개 교대 성립을 요구했다).
 *           12단계 [L2]: G 바퀴도 (b3) 와 같이 다른 배우가 처음 맞춘 바퀴는 뺀다(R144 — 막내 못이 걸린 꼬리 부채의 턱 바퀴는 막내가 맞춘 턱의 바퀴라, 13박 맏이 턱 조정
 *           빼기는 15박 꼬리 교대의 길을 건드리지 않는다: 꼬리의 처방은 막내 못을 꼬리 부채에서 떼는 것).
 *      (b2) [11단계 K3] 그 역할 자신의 후보 장치 O(R, T) 를 설치·옮기기하거나 연결 작동기로 삼음. O = 그 역할을 쥔 배우(T 박 시작)의 계획이 그 역할 장치로 삼은
 *           후보 장치(J2 C 의 조건 — 비고정이고 어떤 칸·자세로 그 부위 창에 닿을 수 있음, deviceWindowCells ≠ ∅): 그 배우의 T 전 못·캠 연결 항목(받아들여짐 무관 —
 *           거부된 연결도 그 장치에 신호를 걸려 한 증거)의 대상 작동기, 그런 대상이 없으면(연결이 없거나 엉뚱한 작동기에 걸어 대상이 후보가 아니면) 그 배우가
 *           T 전 설치·옮긴 후보 장치. 연결 안 된 장치(G 밖)도 든다 — Q8: 둘째가 설치했지만 11박 연결이 거부돼 신호 없는 꼬리 회전팔(그 설치를 빼면 원래 처방
 *           '연결을 12박으로'가 성립하지 않음), R153: 연결을 머리 경첩에 걸어 대상이 후보가 아니므로 둘째가 설치한 꼬리 회전팔. 다른 배우의 장치·그 배우가
 *           연결하지도 설치하지도 않은 작업대 장치·연결 대상이 따로 있는데 그냥 놓아 둔 장치(Q90: 맏이가 날개 회전팔에 연결하려 했는데 1박에 큰 우산을 설치)는
 *           그 역할의 길로 보지 않는다(넓은 C 를 그대로 쓰면 다른 장치를 치우는 정당한 처방까지 막음).
 *      (b3) [11단계 K4] 그 역할의 바퀴 W(R, T) 의 박자(조정 주기·위상, 가동·정지)를 바꿈. W = G 의 바퀴(b1) ∪ T 박 시작에 O 장치에 신호를 건 동력 바퀴 ∪
 *           그 배우가 T 전 받아들여진 조정·가동·정지로 처음 맞춘 바퀴(firstPreparer). 12단계 [L2]: 앞의 둘(장치에 걸린 동력 바퀴)에서 다른 배우가 처음 맞춘 바퀴는 뺀다
 *           (tempoOwnedBy — 그 바퀴는 처음 맞춘 배우 역할의 바퀴이고, R′ 장치를 거기 건 것은 R′ 쪽 연결 실수라 R′ 의 처방은 그 연결 바퀴 바꾸기다. W6·W24·W26·W55·YY69:
 *           둘째·맏이가 자기 장치를 막내가 처음 맞춘 턱 바퀴에 걸었을 때 '7박 턱 바퀴 가동'·'3박 턱 조정 4·0'이 막혔던 과차단. K4 원래 목표 Q53·Q72·Y220·Y259 는
 *           날개 바퀴를 맏이(날개)가 처음 맞췄으므로 그대로 막힌다). 근거 R-6.2 — 바퀴 하나는 카운터 하나라
 *           그 박자를 바꾸면 그 역할 장치를 고칠 길(그 배우가 맞춘 박자)이 함께 바뀐다(Q53·Q72·Y220·Y259: 막내 못을 날개 바퀴에 → 5박 맏이 날개 조정 4·0 +
 *           7박 날개 바퀴 가동은 8박 턱 교대를 성립시키지만 맏이가 맞춘 날개 박자를 바꿔, 원래 실패하던 39박 날개 교대를 고칠 길이 없어짐).
 *    원리: '원래 실패하던 교대라도 그 교대를 고칠 길(그 역할 장치·그 바퀴 박자)을 건드리는 편집은 그 교대도 성립시킬 때만 고쳐짐'. 성립 여부는 T 이하 판정 없는 진행으로
 *    계산해 확인한다. 길을 건드리지 않는 편집(다른 배우 장치·다른 바퀴)은 그 역할을 요구하지 않는다.
 *  - 판정 없이(judge=false — 교대 판정은 판정 여부와 무관하게 늘 계산됨) 편집 첫 박부터 가장 늦은 T 까지 진행. 모든 요구가 채워지면 일찍 멈추고,
 *    편집 뒤 원래 진행과 상태가 같아지면(의심·인사 누적 제외) 남은 역할은 원래 결과를 따른다.
 *  - 9단계 보완: 대기 역할의 교대 장치 G(위상 가정 장면 — 예산을 씀)는 (b) 를 볼 때만 계산한다(지연). (a) 만 요구되는 역할(원래 성공)·제외 역할·
 *    opts.touched = false 이면 장면을 그리지 않는다. opts.pre(호출한 쪽이 같은 편집을 이미 진행한 박)는 다시 진행하지 않는다 — 결과는 같고 예산만 덜 쓴다.
 *    11단계: O·W 는 계획·레벨 데이터만으로 정한다(예산 없음). (b2)·(b3) 에 닿으면 G 는 계산하지 않고 곧바로 요구한다.
 *  - 11단계: (b) 는 모든 편집 처방(blameRoleCue·blameSuspicion·blameHandover·probeWheelStart·phaseFixAt·probeExitMove)에 똑같이 쓴다(J1 (ii) 공통).
 *  - 12단계 [L2] (b): 걸린 교대(breaks)마다 origOk — true = (a) 원래 성공하던 교대를 잃음, false = (b) 원래 실패하던 교대의 길을 건드리고도 성립시키지 못함(잃은 것이 아님).
 *    (L2 (a) 의 다른 선택지 '그 대기 교대의 원래 패널 처방(handoverCoFix)을 함께 적용해 성립하면 허용'은 쓰지 않는다: R′ 의 처방은 R′ 실패가 같은 패널에 있을 때만
 *    알 수 있고(다른 패널이면 대기 역할마다 blameHandover 를 더 불러야 함 — 예산), 편집의 허용이 아직 보이지 않은 다른 처방에 기대게 된다. 과차단의 원인은 W·G 바퀴
 *    정의(다른 배우가 처음 맞춘 바퀴를 R′ 의 바퀴로 셈)였으므로 정의를 바로잡는다.)
 *  - 예산: 진행 1박 = structural. 최대 진행 길이가 남은 예산을 넘으면 진행하지 않고 null(확인 못 함).
 */
interface GuardResult {
  /** 넣은 행동이 받아들여지지 않아 편집 자체가 성립하지 않음 */
  invalid: boolean;
  breaks: RoleBreak | null;
  /** 원래 실패하던 교대가 반사실에서 성공한 역할(요구된 것만) */
  secured: RoleBeat[];
  beats: number;
}

interface GuardCheckOptions {
  /** 진행 박 수 상한(기본 없음 — blameSuspicion maxProbeBeats 의 남은 양) */
  maxBeats?: number;
  /** 이 역할은 요구하지 않는다(호출한 함수가 그 역할 교대를 따로 확인) */
  exclude?: RoleId;
  /** (b) 원래 실패하던 교대라도 편집이 그 교대 길(G·O·W)에 닿으면 성공을 요구(기본 true) */
  touched?: boolean;
  /**
   * 9단계 보완: 호출한 쪽이 같은 편집을 같은 시작 상태(states[편집 첫 박 − 1])부터 이미 판정 없이 진행한 결과(pre[i] = 편집 첫 박 + i 박의 상태·보고서).
   * 그 박들은 다시 진행하지 않고(예산도 쓰지 않음) 그대로 쓴다 — 결과는 같다(결정적 stepBeat).
   */
  pre?: ReadonlyArray<{ state: SimState; report: BeatReport }>;
}

/** 대기 역할 하나(guard.pending) — dev(G)는 위상 가정 장면이라 쓸 때만 계산(예산), own(O)·wheels(W)는 계획·레벨만으로 정함 */
interface PendingRole {
  roleId: RoleId;
  T: number;
  ok: boolean;
  dev: DeviceSets;
  /** [K3] 그 역할 자신의 후보 장치 O(R, T) */
  own: ReadonlySet<ToolId>;
  /** [K4] 그 역할의 바퀴 W(R, T) 중 G 밖 것(G 바퀴는 dev 로 봄) */
  wheels: ReadonlySet<SourceId>;
}

interface HandoverGuard {
  /** 역할별 판정된 교대 시도 박(오름차순) */
  attempts: Map<RoleId, number[]>;
  origOk: (roleId: RoleId, beat: number) => boolean;
  /** 위상 무관 교대 장치(H1) */
  devices: (roleId: RoleId, beat: number) => DeviceSets;
  /** b 이후 편집에 요구되는 역할(T·원래 성공 여부·교대 장치·자신의 장치·바퀴) */
  pending: (b: number) => PendingRole[];
  /** [K3]·[K4] 편집 e 가 그 대기 역할의 교대 길(G·O·W)에 닿는가 */
  touches: (e: PlanEdit, x: PendingRole) => boolean;
  check: (e: PlanEdit, m: Meter, opts?: GuardCheckOptions) => GuardResult | null;
}

/** 11단계 [K3]: 작동기의 주인 역할 — 그 작동기를 처음 작업대에 가진 배우의 처음 역할(R-10 작업대: 그 역할을 넘기라고 준 장치). 사전 배치 장치는 주인 없음 */
const ownerCache = new WeakMap<LevelData, Map<ToolId, RoleId>>();
function deviceOwners(level: LevelData): Map<ToolId, RoleId> {
  let m = ownerCache.get(level);
  if (m) return m;
  m = new Map();
  for (const a of level.actors) if (a.roleId) for (const t of a.workbench ?? []) if (!m.has(t)) m.set(t, a.roleId);
  ownerCache.set(level, m);
  return m;
}

/**
 * 11단계 [K4]: 바퀴 w 를 beat 전에 처음 맞춘 배우(계획의 유효 항목 중 받아들여진 첫 조정·가동·정지 — 박 오름차순, 같은 박이면 계획 순서). 없으면 null.
 * 원리(R-6.2): 바퀴의 박자는 조정·가동이 정한다 — 처음 맞춘 배우가 그 바퀴를 자기 장치에 쓰려고 준비한 것이고, 뒤에 다른 배우가 건드린 것은 간섭이다.
 */
function firstPreparer(plan: Plan, sim: BlameSim, wheel: SourceId, beat: number): ActorId | null {
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  let best: { beat: number; i: number; actor: ActorId } | null = null;
  plan.entries.forEach((e, i) => {
    const a = e.action;
    if ((a?.type !== 'tune' && a?.type !== 'start' && a?.type !== 'stop') || a.wheel !== wheel) return;
    if (lastIdx.get(keyOf(e.beat, e.actor)) !== i || !Number.isInteger(e.beat) || e.beat < 1 || e.beat >= beat) return;
    if (!accepted(sim.reports[e.beat - 1], e.actor, a.type)) return;
    if (!best || e.beat < best.beat || (e.beat === best.beat && i < best.i)) best = { beat: e.beat, i, actor: e.actor };
  });
  return (best as { actor: ActorId } | null)?.actor ?? null;
}

/**
 * 12단계 [L2] (a): 바퀴 w 의 박자가 배우 actor(역할 R′ 을 쥔 배우)의 것으로 볼 수 있는가 — beat 전에 w 를 처음 맞춘 배우(firstPreparer)가 없거나 actor 자신.
 * 원리(R-6.2 — 바퀴 하나는 카운터 하나, 박자는 처음 맞춘 배우의 준비): 다른 배우가 처음 맞춘 바퀴는 그 배우(그 역할)의 바퀴다. R′ 배우가 자기 장치를 그 바퀴에 건 것은
 * R′ 쪽의 엉뚱한 연결(그 연결 바퀴 바꾸기가 R′ 의 처방)이라, 그 바퀴 박자를 그 바퀴 주인 역할에 맞추는 편집은 R′ 교대를 고칠 길을 빼앗지 않는다(W6·W24·W26·W55·YY69:
 * 둘째·맏이가 자기 장치를 막내가 처음 맞춘 턱 바퀴에 걸었을 때 '7박 턱 바퀴 가동'·'3박 턱 조정 4·0' 은 턱 박자를 턱에 맞추는 정당한 처방). 레벨 데이터에는 바퀴의 역할이
 * 없으므로(WheelSpec 에 역할 필드 없음) 박자 주인은 계획의 처음 맞춘 배우로만 정한다. 아무도 맞추지 않은 바퀴(처음부터 그대로)는 걸린 장치의 역할 것으로 본다.
 */
function tempoOwnedBy(plan: Plan, sim: BlameSim, wheel: SourceId, beat: number, actor: ActorId | null): boolean {
  const fp = firstPreparer(plan, sim, wheel, beat);
  return fp === null || fp === actor;
}

/**
 * [K3]·[K4] 역할 R 의 교대 박 T 에서 그 역할 자신의 후보 장치 O(R, T)와 바퀴 W(R, T)(정의는 handoverGuard 머리 주석 (b2)·(b3)).
 * 계획·레벨 데이터와 states[T − 1] 만 본다(시뮬레이션 없음 — 예산 없음). 그 역할을 쥔 배우가 없으면(사전 설치 역할) 둘 다 빈 집합.
 */
function roleOwnPath(level: LevelData, plan: Plan, sim: BlameSim, roleId: RoleId, T: number): { own: Set<ToolId>; wheels: Set<SourceId> } {
  const ix = levelIndex(level);
  const own = new Set<ToolId>();
  const wheels = new Set<SourceId>();
  const prev = sim.states[T - 1];
  const role = ix.role.get(roleId);
  if (!prev || !role) return { own, wheels };
  const holder = level.actors.find((a) => prev.actors[a.id]?.boundRole === roleId)?.id ?? null;
  if (!holder) return { own, wheels };
  const owners = deviceOwners(level);
  const fixedIds = new Set(level.preinstalled.filter((p) => p.fixed).map((p) => p.toolId));
  const cand = (id: ToolId): boolean =>
    ix.tool.get(id)?.type === 'actuator' &&
    !fixedIds.has(id) &&
    !prev.actuators[id]?.fixed &&
    (owners.get(id) ?? roleId) === roleId &&
    deviceWindowCells(level, id, role.partId).length > 0;
  const targets = new Set<ToolId>();
  const placed = new Set<ToolId>();
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  plan.entries.forEach((e, i) => {
    if (e.actor !== holder || lastIdx.get(keyOf(e.beat, e.actor)) !== i || !Number.isInteger(e.beat) || e.beat < 1 || e.beat >= T) return;
    const a = e.action;
    if (a?.type === 'install' && cand(a.tool)) placed.add(a.tool);
    else if (a?.type === 'shift' && cand(a.actuator)) placed.add(a.actuator);
    else if (a?.type === 'attach' && ix.tool.get(a.tool)?.type !== 'latch' && cand(a.actuator)) targets.add(a.actuator);
  });
  // 그 배우가 신호를 걸려 한 후보 장치가 있으면 그것이 그 역할 장치, 없으면(연결이 없거나 엉뚱한 대상) 그 배우가 설치·옮긴 후보 장치
  for (const t of targets.size ? targets : placed) own.add(t);
  // 바퀴: 그 배우가 처음 맞춘 바퀴 ∪ T 박 시작에 그 역할 장치(O)에 신호를 건 동력 바퀴 — 12단계 [L2]: 단 다른 배우가 처음 맞춘 바퀴는 빼고(tempoOwnedBy)
  for (const w of level.wheels) if (firstPreparer(plan, sim, w.id, T) === holder) wheels.add(w.id);
  for (const sg of Object.values(prev.signals))
    if (sg.type !== 'latch' && own.has(sg.actuatorId) && ix.wheel.has(sg.sourceId) && tempoOwnedBy(plan, sim, sg.sourceId, T, holder)) wheels.add(sg.sourceId);
  return { own, wheels };
}

/**
 * 11단계 [K4]: 역할 R 의 바퀴(박 beat 전 기준, 교대 여부 무관 — probeWheelStart.foreignRoles): 그 역할 배우(level.actors 의 처음 역할 배정)가 처음 맞춘 바퀴(firstPreparer) ∪
 * beat 박 시작에 그 역할이 주인인 작동기(deviceOwners — 그 배우 처음 작업대)에 신호를 건 동력 바퀴. 교대를 마친 역할도 그 장치가 계속 필수 박을 따라야 하므로
 * (R-7·부위 큐) 그 바퀴는 여전히 그 역할의 바퀴다. 계획·레벨·states 만 본다(예산 없음).
 */
function roleWheelsBefore(level: LevelData, plan: Plan, sim: BlameSim, roleId: RoleId, beat: number): Set<SourceId> {
  const ix = levelIndex(level);
  const out = new Set<SourceId>();
  const actor = level.actors.find((a) => a.roleId === roleId);
  if (!actor) return out;
  for (const w of level.wheels) if (firstPreparer(plan, sim, w.id, beat) === actor.id) out.add(w.id);
  const st = sim.states[beat - 1];
  const owners = deviceOwners(level);
  if (st)
    for (const sg of Object.values(st.signals)) {
      if (sg.type === 'latch' || !ix.wheel.has(sg.sourceId) || !st.actuators[sg.actuatorId]) continue;
      // 12단계 [L2]: 다른 배우가 처음 맞춘 바퀴는 그 배우 역할의 바퀴(tempoOwnedBy)
      if (owners.get(sg.actuatorId) === roleId && tempoOwnedBy(plan, sim, sg.sourceId, beat, actor.id)) out.add(sg.sourceId);
    }
  return out;
}

/** 편집이 다루는 행동 하나 — put = 넣은·바꾼 뒤 행동, 아니면 빼거나 바꿔서 없어지는 원래 행동 */
interface EditAct {
  action: Action;
  actor: ActorId;
  put: boolean;
}

/**
 * [K3]·[K4] 편집 행동 x 가 대기 역할의 교대 길(장치 devs·바퀴 wheels, 그 역할을 쥔 배우 holder)에 닿는가:
 *  - 설치·옮기기: 그 장치를 놓거나 치우거나 옮김(넣든 빼든)
 *  - 연결: 그 역할 배우의 연결(넣든 빼든 바꾸든 — 그 장치 신호) 또는 다른 배우가 그 장치에 새로 거는 연결(넣은 것 — R-5.5 작동기 하나에 신호 하나라 자리를 빼앗음).
 *          다른 배우가 그 장치에 건 연결을 떼는 것(원래 행동이 없어짐)은 그 자리를 비워 주는 것이라 요구하지 않고 지켜보기만 한다('watch' — 성립하면 secured 로 알림.
 *          Y32: 막내 캠을 날개 회전팔에서 떼면 맏이 연결이 받아들여짐, R144: 막내 못을 꼬리 부채에서 떼면 15박 꼬리 교대 성립).
 *  - 조정·가동·정지: 그 바퀴의 박자를 바꿈(넣든 빼든)
 * 결과: 'need' = 닿음(그 교대 성립을 요구), 'watch' = 비워 줌(요구 없이 지켜봄), null = 닿지 않음.
 */
function touchesOwnPath(x: EditAct, devs: ReadonlySet<ToolId>, wheels: ReadonlySet<SourceId>, holder: ActorId | null): 'need' | 'watch' | null {
  const a = x.action;
  switch (a?.type) {
    case 'install':
      return devs.has(a.tool) ? 'need' : null;
    case 'shift':
      return devs.has(a.actuator) ? 'need' : null;
    case 'attach':
      return !devs.has(a.actuator) ? null : x.actor === holder || x.put ? 'need' : 'watch';
    case 'tune':
    case 'start':
    case 'stop':
      return wheels.has(a.wheel) ? 'need' : null;
    default:
      return null;
  }
}

/** 편집 e 의 행동들(뺀 항목의 원래 행동, 넣은·바꾼 행동, 바꾼 자리의 원래 행동) */
function editActions(idx: Map<number, BeatActions>, e: PlanEdit): EditAct[] {
  const out: EditAct[] = [];
  for (const d of e.drop) {
    const a = idx.get(d.beat)?.[d.actor];
    if (a) out.push({ action: a, actor: d.actor, put: false });
  }
  for (const p of e.put) {
    out.push({ action: p.action, actor: p.actor, put: true });
    const a = idx.get(p.beat)?.[p.actor];
    if (a) out.push({ action: a, actor: p.actor, put: false });
  }
  return out;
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
  const pathMemo = new Map<string, { own: Set<ToolId>; wheels: Set<SourceId> }>();
  const pathOf = (roleId: RoleId, n: number) => {
    const k = `${roleId}|${n}`;
    let v = pathMemo.get(k);
    if (!v) pathMemo.set(k, (v = roleOwnPath(level, plan, sim, roleId, n)));
    return v;
  };
  const pending = (b: number): PendingRole[] => {
    const out: PendingRole[] = [];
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
        get own() {
          return pathOf(roleId, T).own;
        },
        get wheels() {
          return pathOf(roleId, T).wheels;
        },
      });
    }
    return out;
  };
  const holderAt = (roleId: RoleId, T: number): ActorId | null => level.actors.find((a) => states[T - 1]?.actors[a.id]?.boundRole === roleId)?.id ?? null;
  const owners = deviceOwners(level);
  const gOwnMemo = new Map<string, { acts: Set<ToolId>; wheels: Set<SourceId>; foreign: Set<ToolId> }>();
  /** (b1) G 가운데 다른 역할이 주인인 작동기(그 역할 작업대 장치 — 다른 역할 창에 우연히 닿는 침입 장치)를 뺀 것과 그 장치들의 동력 바퀴 */
  const gOwn = (x: PendingRole) => {
    const k = `${x.roleId}|${x.T}`;
    let v = gOwnMemo.get(k);
    if (!v) {
      const acts = new Set([...x.dev.actuators].filter((id) => (owners.get(id) ?? x.roleId) === x.roleId));
      const foreign = new Set([...x.dev.actuators].filter((id) => !acts.has(id)));
      const wheels = new Set<SourceId>();
      const prev = states[x.T - 1];
      // 12단계 [L2]: 다른 배우가 처음 맞춘 바퀴는 그 역할의 바퀴가 아니다(tempoOwnedBy — (b3) 와 같은 원리)
      const holder = holderAt(x.roleId, x.T);
      if (prev)
        for (const sg of Object.values(prev.signals))
          if (sg.type !== 'latch' && acts.has(sg.actuatorId) && levelIndex(level).wheel.has(sg.sourceId) && tempoOwnedBy(plan, sim, sg.sourceId, x.T, holder)) wheels.add(sg.sourceId);
      gOwnMemo.set(k, (v = { acts, wheels, foreign }));
    }
    return v;
  };
  /** 편집 e 가 대기 역할 x 의 교대 길에 닿는 정도: 'need'(요구) > 'watch'(지켜봄) > null */
  const touchLevel = (e: PlanEdit, x: PendingRole): 'need' | 'watch' | null => {
    const acts = editActions(idx, e);
    const holder = holderAt(x.roleId, x.T);
    // (b2)·(b3) 은 예산 없이 먼저(요구가 나오면 G 를 그리지 않음), 그다음 (b1) G — 같은 잣대(touchesOwnPath)
    let lv: 'need' | 'watch' | null = null;
    for (const a of acts) {
      const t = touchesOwnPath(a, x.own, x.wheels, holder);
      if (t === 'need') return 'need';
      lv ??= t;
    }
    const g = gOwn(x);
    for (const a of acts) {
      const t = touchesOwnPath(a, g.acts, g.wheels, holder);
      if (t === 'need') return 'need';
      lv ??= t;
      // 그 교대 창에 닿는 다른 역할 장치(침입)를 놓거나 옮기거나 연결을 바꾸는 편집 — 요구 없이 지켜봄(성립하면 secured)
      lv ??= touchesOwnPath({ ...a, put: true }, g.foreign, new Set(), holder) ? 'watch' : null;
    }
    return lv;
  };
  const touches = (e: PlanEdit, x: PendingRole): boolean => touchLevel(e, x) === 'need';
  const sameOrigAt = origSame(states);
  const check = (e: PlanEdit, m: Meter, opts?: GuardCheckOptions): GuardResult | null => {
    const b = editFirst(e);
    const last = editLast(e);
    const wantTouched = opts?.touched !== false;
    const need: PendingRole[] = [];
    /** 요구 없이 지켜보는 역할(원래 실패 — 편집이 그 장치 자리를 비워 줌): 성립하면 secured 에 넣는다 */
    const watch: PendingRole[] = [];
    for (const x of pending(b)) {
      if (x.roleId === opts?.exclude) continue;
      if (x.ok) need.push(x);
      else if (wantTouched) {
        const t = touchLevel(e, x);
        if (t === 'need') need.push(x);
        else if (t === 'watch') watch.push(x);
      }
    }
    let beats = 0;
    // 넣은 행동은 받아들여져야 편집이 성립한다 — 요구된 역할이 없어도 넣은 박까지는 진행해 확인
    const until = Math.max(e.put.length ? Math.max(...e.put.map((x) => x.beat)) : b - 1, ...need.map((x) => x.T), ...watch.map((x) => x.T));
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
        } else if (n === x.T) return { invalid: false, breaks: { roleId: x.roleId, beat: x.T, origOk: x.ok }, secured: [], beats };
      }
      for (const x of watch) {
        if (done.has(x.roleId) || n > x.T) continue;
        if (report.handovers.some((h) => h.roleId === x.roleId && h.ok)) {
          done.add(x.roleId);
          secured.push({ roleId: x.roleId, beat: n });
        } else if (n === x.T) done.add(x.roleId); // 지켜보기만 — 성립하지 않아도 걸지 않음
      }
      const putLeft = e.put.some((x) => x.beat > n);
      if (!putLeft && need.every((x) => done.has(x.roleId)) && watch.every((x) => done.has(x.roleId))) break;
      if (n >= last && n < until && !putLeft) {
        if (sameOrigAt(n, s)) {
          // 원래 진행과 합류 — 남은 역할은 원래 결과(T 가 첫 성공 시도이거나, 성공이 없으면 첫 판정 시도)
          const miss = need.find((x) => !done.has(x.roleId) && !x.ok);
          if (miss) return { invalid: false, breaks: { roleId: miss.roleId, beat: miss.T, origOk: false }, secured: [], beats };
          break;
        }
      }
      state = s;
    }
    secured.sort((x, y) => x.beat - y.beat);
    return { invalid: false, breaks: null, secured, beats };
  };
  return { attempts, origOk, devices, pending, touches, check };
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
 *  - [10단계 J1] '고쳐짐'(culprit·culpritGroup·culpritChange 공통) = 다음을 모두 계산으로 확인한 것:
 *    (i) 위 '고쳐짐'(그 역할 교대가 F 이하에 성공하고 새 교대 뒤 F 까지 그 역할 부위 큐 통과),
 *    (ii) 교대 보존 검사(위 [9단계 H1] — handoverGuard, 대상 역할 제외. 걸리면 breaks),
 *    (iii) 편집 첫 박 b..F 판정 진행(judge=true, 시작 의심 = 원래 판정 보고서 suspicionAfter(b − 1))에 새 실패(FailRecord)가 없음. 걸리면 failure.
 *          교대 전 박을 판정 없이 진행한 시험(H ≥ b)은 F 에서 고쳐졌을 때만 b 부터 판정 진행으로 다시 해 확인한다(confirm — 예산 (F − b + 1) × judged 를 미리 확인,
 *          모자라면 fixes = null·exhausted — 단정하지 않음),
 *    (iv) F 뒤 패널 실패 박 Fp(untilBeat 이하 원래 판정의 첫 실패 박)까지 이어 간 첫 새 실패 박에 의심 한도 실패가 있고 그 박 의심이 원래 판정보다 높으면
 *         고쳐짐 아님(raised). 원래 진행과 상태가 같아지면 남은 박은 원래 보고서와 의심 차이로 셈한다.
 *    (iv) 는 opts.residual = false 이면 F 에서 멈춰 확인하지 않고(지연 — '다른 부위도' 줄), 예산이 모자라 Fp 전에 멈춰도 확인하지 못한다 — 그때
 *    raisedUnchecked = true(그 지목은 (i)~(iii) 만 확인된 것 — UI 는 F 뒤 결과를 단정하지 않는다).
 *  - [10단계 J4] '새 실패'에서 Fp 박의 같은 박 동반 실패(원래 판정에도 Fp 박에 있던 같은 사유·역할·배우의 실패 — 이 역할 자신의 퇴장 뒤 큐 실패 제외, 그 패널의 다른 항목)는
 *    빼고 coFailures 로 알린다(trackSuspicion 이면 Fp 박 의심 한도 실패는 목록에서 뺌 — culpritSuspicion 이 따로 알림). Fp 전 박의 실패는 모두 새 실패.
 *    I-c 의심 셈(culpritSuspicion.ok)도 동반 실패 때문에 false 가 되지 않는다(R80: 꼬리 culprit 반사실의 36박 턱 퇴장 뒤 큐 실패는 같은 패널의 다른 항목).
 *  - [10단계 J3] culpritChange 는 후보 순서대로 항목마다 값 후보(조정 주기 순서 = tunePeriodOrder — 그 역할 필수 박 최소 주기의 배수 먼저, 무리마다 지금 주기 먼저,
 *    주기마다 위상 오름차순)를 시험해, 처음으로 고쳐진 값이 나온 항목 안에서 (1) Fp 까지 잔여(그 역할 큐 다시 어긋남·새 실패 중 이른 박) 없음 > Fp 동반 실패뿐 >
 *    (2) 잔여 박이 가장 늦음 > (3) 먼저 시험한 것을 고른다. 잔여를 끝까지 보지 못한 값(예산·residual false)이 나오면 거기서 멈추고 그때까지 확인한 것 중에서 고른다
 *    (확인하지 못한 '잔여 없음'은 단정하지 않음). R149: 3박 조정 2·1 → 4·0(8박 잔여)을 2·0(6박 잔여)보다 먼저·나은 값으로.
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
  const sameOrigAt = origSame(sim.states);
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
  // Fp 박 의심 한도 실패가 원래에도 있었으면 동반 실패로 센다(새 실패가 아님) — 의심 패널(trackSuspicion)에서 그것이 고쳐졌는지는 culpritSuspicion(Fp 의심 < 한도)이
  // 따로 본다. 그래서 trackSuspicion 유무가 지목(culprit·묶음·culpritChange)을 바꾸지 않는다(결과의 coFailures 만 의심 패널에서 의심 한도 실패를 뺌).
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
    breaks: RoleBreak | null;
    /** [J1] 편집 첫 박부터 판정 진행이었나((iii)·(iv) 를 이 진행에서 봄) */
    verified: boolean;
    /** [J1] (iii) 편집 박..F 의 첫 새 실패(있으면 fixed = false) */
    failure: { beat: number; reason: FailReason } | null;
    /** [J1] (iv) F 뒤 Fp 까지 첫 새 실패가 의심을 늘린 의심 한도 실패(있으면 fixed = false) */
    raised: { beat: number; suspicion: number; orig: number } | null;
    /** F 뒤 Fp 까지 처음 난 새 실패(raised 아님 — J3 순위). 12단계 [L5]: 역할·배우도(freshFailure) */
    fresh: { beat: number; reason: FailReason; roleId?: RoleId; actorId?: ActorId } | null;
    /** [J4] Fp 박 동반 실패 */
    co: CoFailure[];
    /** (iv) 를 Fp(또는 첫 새 실패)까지 다 봄 */
    ivDone: boolean;
    /** [K7] 편집 밖 항목 중 새로 거부된 행동(진행한 박만 — 12단계 [L5] 딸린 거부는 dep) */
    newRej: NewReject[];
    /** 12단계 [L1] (a): F 이하 목표 길 밖의 새 받아들여짐 */
    newAcc: NewAccept[];
  };
  const NOT_FIXED: CF = { fixed: false, residual: null, susp: null, cut: false, h: null, gate: null, breaks: null, verified: false, failure: null, raised: null, fresh: null, co: [], ivDone: false, newRej: [], newAcc: [] };
  // 12단계 [L1] (a): 역할 큐 목표의 길 — H 박에 교대한 배우(H 박까지)·그 역할 장치·교대 장치 D 와 그 바퀴
  const cueHolder = H > 0 ? level.actors.find((a) => sim.states[H! - 1]?.actors[a.id]?.boundRole === roleId)?.id ?? null : null;
  const gpath = goalPathOf(level, plan, sim, roleId, F, cueHolder, H, { devices: devices.actuators, wheels: devices.wheels });
  type Gate = () => { ok: boolean; breaks: RoleBreak | null } | null;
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
    const newRej: NewReject[] = [];
    const newAcc: NewAccept[] = [];
    const moved = depTargets(idx, edit);
    const onPath = onPathOf(level, sim, gpath, edit);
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
      newRej,
      newAcc,
    });
    /** [J1] n 박 실패: (iii) n ≤ F 새 실패면 버림, (iv) F < n ≤ Fp 첫 새 실패가 의심을 늘린 의심 한도 실패면 버림 — 버릴 결과면 CF */
    const judgeFails = (n: number, fl: readonly FailLike[], susp: number): CF | null => {
      if (!jB || ivDone || n > Fp || !fl.length) return null;
      const sp = verifier.split(n, fl, own);
      for (const f of sp.co) co.push({ beat: n, reason: f.reason, ...(f.roleId ? { roleId: f.roleId } : {}), ...(f.actorId ? { actorId: f.actorId } : {}) });
      if (n <= F!) return sp.fresh.length ? NOT({ failure: { beat: n, reason: sp.fresh[0]!.reason } }) : null;
      if (sp.fresh.length) {
        if (sp.fresh.some((f) => f.reason === 'SUSPICION') && susp > origSusp(n)) return NOT({ raised: { beat: n, suspicion: susp, orig: origSusp(n) } });
        const f0 = sp.fresh.find((f) => !own(f)) ?? sp.fresh[0]!;
        fresh = { beat: n, reason: f0.reason, ...(f0.roleId ? { roleId: f0.roleId } : {}), ...(f0.actorId ? { actorId: f0.actorId } : {}) };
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
      if (n <= F!) {
        newRejectsAt(reports[n - 1], report, edit, n, newRej, state, moved);
        newAcceptsAt(reports[n - 1], report, edit, n, newAcc, state, onPath);
      }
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
          if (sameOrigAt(n, s)) return NOT_FIXED; // 원래 진행과 합류 → F 에서 원래처럼 실패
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
        if (sameOrigAt(n, s)) {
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
  const guardOk = (removed: readonly BlameStepCandidate[], put: PlanEdit['put'] = []): { ok: boolean; breaks: RoleBreak | null } | null => {
    const g = guardOf().check({ drop: removed.map((c) => ({ beat: c.beat, actor: c.actor })), put }, meter, { exclude: roleId });
    if (!g) return null;
    return { ok: !g.invalid && !g.breaks, breaks: g.breaks };
  };
  /**
   * [J1] (i)·(ii) 를 통과한 반사실 r 의 (iii)·(iv): r 이 편집 첫 박부터 판정 진행이었으면 그대로, 아니면(교대 전 박을 판정 없이 진행) 판정 진행으로
   * 다시(교대·역할 큐 결과는 같고 의심·실패를 더 셈 — 교대 보존 검사는 이미 통과). 다시 할 예산((F − b + 1) × judged)이 없으면 'unknown'.
   */
  const light = !wantResidual && !track;
  const confirm = (r: CF, removed: readonly BlameStepCandidate[], put: PlanEdit['put'] = []): CF | 'unknown' => {
    // 가벼운 확인(residual false — 원인 줄): 교대 전 박 편집의 (iii) 을 다시 하지 않는다(failureUnchecked)
    if (r.verified || light) return r;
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
  /** 11단계 [K7]: 편집 밖 항목을 새로 거부되게 만든 첫 고쳐짐(빼기·묶음·값 바꾸기) — 부작용 없는 지목이 없을 때만 지목 */
  let fallback:
    | { kind: 'culprit'; c: BlameCandidate; r: CF }
    | { kind: 'group'; g: NonNullable<BlameResult['culpritGroup']>; r: CF }
    | { kind: 'change'; c: NonNullable<BlameResult['culpritChange']>; r: CF }
    | null = null;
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
    if (sideEffect(r.newRej, r.newAcc)) {
      // [K7]·12단계 [L1] (a): 다른 행동을 거부되게(딸린 거부 제외) 또는 길 밖 행동을 받아들여지게 만들어 고친 빼기 — 다른 지목을 더 찾는다
      c.newlyRejected = r.newRej;
      fallback ??= { kind: 'culprit', c, r };
      continue;
    }
    if (r.newRej.length) c.newlyRejected = r.newRej;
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
      if (sideEffect(r.newRej, r.newAcc)) {
        fallback ??= { kind: 'group', g: { lead, restatements: rs }, r };
        continue;
      }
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
        if (sideEffect(r.newRej, r.newAcc)) {
          fallback ??= { kind: 'change', c: { ...cand, newlyRejected: r.newRej }, r };
          continue;
        }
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
  // 11단계 [K7]: 부작용 없는 지목이 없으면 부작용 있는 첫 고쳐짐(결과 newlyRejected 로 밝힘)
  if (!culprit && !culpritGroup && !culpritChange && fallback) {
    const fb = fallback as NonNullable<typeof fallback>;
    if (fb.kind === 'culprit') culprit = fb.c;
    else if (fb.kind === 'group') culpritGroup = fb.g;
    else culpritChange = fb.c;
    pointed = fb.r;
    exhausted = false;
  }

  // 지목 반사실의 residual·의심(I-c — blameSuspicion 과 같은 '고쳐짐' 기준, 교대 보존은 위에서 이미 통과)·동반 실패
  let residual: BlameResidual | null = null;
  let residualExhausted = false;
  let culpritSuspicion: BlameResult['culpritSuspicion'] = null;
  let coFailures: CoFailure[] = [];
  let raisedUnchecked = false;
  let failureUnchecked = false;
  /** 11단계: 지목 편집 전체(culprit = drop, 묶음 = lead + 재진술 drop, culpritChange = 그 자리 put) */
  const cc = culpritChange as BlameResult['culpritChange'];
  const pointedEdit: PlanEditSpec | null = culprit
    ? { drop: [{ beat: culprit.beat, actor: culprit.actor }], put: [] }
    : culpritGroup
      ? { drop: [culpritGroup.lead, ...culpritGroup.restatements].map((x) => ({ beat: x.beat, actor: x.actor })), put: [] }
      : cc
        ? { drop: [], put: [{ beat: cc.beat, actor: cc.actor, action: cc.action }] }
        : null;
  if (pointed) {
    failureUnchecked = !pointed.verified;
    residual = wantResidual ? pointed.residual : null;
    residualExhausted = wantResidual && pointed.cut && !pointed.residual;
    // trackSuspicion(의심 패널): Fp 박 의심 한도 실패는 이 지목이 고치려는 항목 자신이라 동반 실패 목록에서 뺀다 — 고쳐졌는지는 culpritSuspicion 이 알린다
    coFailures = track ? pointed.co.filter((f) => f.reason !== 'SUSPICION') : pointed.co;
    raisedUnchecked = !pointed.ivDone;
    const sx = pointed.susp;
    if (track && sx && (sx.after !== null || sx.failed)) {
      // 그 역할 교대가 원래 박(H)보다 늦어지면 blameSuspicion 의 교대 보존 검사((a) — 원래 성공하던 교대는 그 박 이하)에 걸리는 것과 같다
      const hx = pointed.h;
      const ok = !sx.failed && sx.after !== null && sx.after < limitS && (hx === null || hx <= H);
      culpritSuspicion = { beat: limit, after: sx.failed ? null : sx.after, ok };
    }
  }

  // 꼬리(12단계 [L6] — opts.tails = false 면 tailFacts 로 따로): 동반 꼬리 stillFixable → 목표(F) 뒤 새 받아들여짐(K7′)·새 거부(L1 b)
  const tf = pointedEdit && opts?.tails !== false ? tailOf(level, plan, sim, idx, pointedEdit, F!, coFailures, opts?.coFixes, meter) : null;
  const coMarked = tf ? tf.coFailures : coFailures.map((f) => ({ ...f }));
  const newlyAccepted = [...(pointed ? (pointed as CF).newAcc : []), ...(tf?.newlyAccepted ?? [])];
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
    coFailures: coMarked,
    raisedUnchecked,
    failureUnchecked,
    edit: pointedEdit,
    newlyRejected: pointed ? (pointed as CF).newRej : [],
    newlyAccepted,
    freshFailure: pointed && wantResidual && (pointed as CF).fresh && !own((pointed as CF).fresh!) ? { ...(pointed as CF).fresh! } : null,
    ...(tf ? { laterRejected: tf.laterRejected, tailCut: tf.cut } : {}),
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
  opts?: { roleId?: RoleId; handoverBeat?: number; budget?: BlameBudget; untilBeat?: number; coFixes?: readonly CoFix[]; tails?: boolean },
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
      let phaseFixEdit: PlanEditSpec | null = null;
      let phaseFixRejected: Array<PhaseFixAt & EditReject> = [];
      if (h && !handoverOk && attachOk && ix.wheel.has(source) && !exhausted) {
        const untilBeat = Math.max(hb, Math.min(opts?.untilBeat ?? reports.length, reports.length, level.totalBeats));
        const r = phaseFixEdits(level, plan, sim, idx, { beat: b, actor: e.actor, action: newAction }, source, roleId, hb, meter, untilBeat);
        phaseFixAt = r.at;
        phaseFixCheck = r.check;
        // 꼬리(12단계 [L6] — opts.tails = false 면 tailFacts 로 따로): 동반 꼬리 stillFixable → 목표(교대 박) 뒤 새 받아들여짐(K7′)·새 거부(L1 b)
        if (phaseFixCheck && r.edit && opts?.tails !== false) {
          const tf = tailOf(level, plan, sim, idx, r.edit, hb, phaseFixCheck.coFailures, opts?.coFixes, meter);
          phaseFixCheck = { ...phaseFixCheck, coFailures: tf.coFailures, newlyAccepted: [...(phaseFixCheck.newlyAccepted ?? []), ...tf.newlyAccepted], laterRejected: tf.laterRejected, tailCut: tf.cut };
        }
        phaseFixEdit = r.edit;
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
        phaseFixEdit,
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
): { at: PhaseFixAt | null; check: EditCheck | null; edit: PlanEditSpec | null; rejected: Array<PhaseFixAt & EditReject>; exhausted: boolean } {
  const spec = levelIndex(level).wheel.get(wheel);
  const rejected: Array<PhaseFixAt & EditReject> = [];
  if (!spec) return { at: null, check: null, edit: null, rejected, exhausted: false };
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
  // 12단계 [L1] (a): 교대 목표의 길
  const gpath = handoverPath(level, plan, sim, roleId, hb);
  let verifier: Verifier | null = null;
  let guard: HandoverGuard | null = null;
  /** [J3] 같은 항목: 'change' 는 그 조정 항목 하나, 'insert' 는 빈 칸 (박, 배우)마다 */
  const itemOf = (t: PhaseFixAt) => `${t.kind}|${t.beat}|${t.actor}`;
  let best: { at: PhaseFixAt; v: VerifyRun; e: PlanEdit } | null = null;
  /** [K7] 다른 항목을 새로 거부되게 만든 고쳐짐(처음 것) — 부작용 없는 고쳐짐이 없을 때만 고름 */
  let fallback: { at: PhaseFixAt; v: VerifyRun; e: PlanEdit } | null = null;
  const pick = (exhausted: boolean) => {
    const got = best ?? fallback;
    return {
      at: got?.at ?? null,
      check: got
        ? { breaks: null, failure: null, raised: null, residual: got.v.residual, coFailures: got.v.coFailures, cut: got.v.cut, newlyRejected: got.v.newlyRejected, newlyAccepted: got.v.newlyAccepted }
        : null,
      edit: got ? copyEdit(got.e) : null,
      rejected,
      exhausted: got ? false : exhausted,
    };
  };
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
    // 11단계 [K3]·[K4]: (b) 도 — 원래 실패하던 다른 교대의 길(장치·바퀴 박자)을 건드리면 그 교대도 성립해야 함
    const g = guard.check(e, meter, { exclude: roleId, pre: trace });
    if (!g) return pick(true);
    if (g.invalid) continue;
    if (g.breaks) {
      if (rejected.length < REJECT_KEEP) rejected.push({ ...t.at, why: 'breaks', breaks: g.breaks, failure: null, raised: null });
      continue;
    }
    // (iii)·(iv) 판정 진행
    verifier ??= makeVerifier(level, sim, idx, untilBeat);
    const v = verifier.run(e, hb, meter, own, onPathOf(level, sim, gpath, e));
    if (!v) return pick(true);
    if (v.invalid) continue;
    if (v.failure || v.raised) {
      if (rejected.length < REJECT_KEEP) rejected.push({ ...t.at, why: v.failure ? 'failure' : 'raised', breaks: null, failure: v.failure, raised: v.raised });
      continue;
    }
    if (sideEffect(v.newlyRejected, v.newlyAccepted)) {
      // [K7]·12단계 [L1] (a): 다른 행동을 거부되게(딸린 거부 제외) 또는 길 밖 행동을 받아들여지게 만들어 고친 편집 — 다른 고쳐짐을 더 찾는다
      fallback ??= { at: t.at, v, e };
      continue;
    }
    if (!best) best = { at: t.at, v, e };
    else if (!v.cut && residualRank(v.residual) > residualRank(best.v.residual)) best = { at: t.at, v, e };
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
  /** 11단계: 고른 편집 전체(start = 가동 put, retune = 조정 put + 가동 put, relinked = 연결 put + 가동 put). 없으면 null */
  edit: PlanEditSpec | null;
  /**
   * 11단계 [K4]: 이 바퀴를 자기 바퀴로 쓰는 다른 역할(level.roles 순) — 그 역할 배우(레벨의 처음 역할 배정)가 교대 박 전 받아들여진 조정·가동·정지로 맞췄거나
   * 연결 항목의 동력원으로 삼았거나, 교대 박 시작에 그 배우 장치에 신호를 건 바퀴(roleWheelsBefore). 비어 있으면 이 역할만의 바퀴.
   */
  foreignRoles: RoleId[];
  /**
   * 11단계 [K4] 처방 순서: true = 이 역할 자신의 연결(그 역할을 쥔 배우의 연결 또는 그 역할 장치 O 에 건 연결 — 받아들여진 것)이 다른 역할의 바퀴(foreignRoles ≠ ∅)에
   * 걸려 있음. 원리('하기 쉬운 단일 실수를 증거가 강한 것부터' — R-6.2 바퀴 하나는 카운터 하나): 엉뚱한 바퀴에 건 연결이 먼저 의심이므로 멈춘 바퀴 갈래(가동·위상 바꾸기·
   * 옮겨 걸기)보다 교대 실패 지목 blameHandover(무리 device 의 의심스러운 연결 값 바꾸기 → … → wheelStart 에서 이 결과 재사용)를 먼저 써야 한다.
   * start·retune·relinked 는 여전히 계산해 둔다(blameHandover 가 opts.wheelStart 로 재사용).
   */
  linkFirst: boolean;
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
  opts?: {
    actors?: readonly ActorId[];
    maxSimBeats?: number;
    relink?: { entryIndex: number; actuators: readonly ToolId[] };
    budget?: BlameBudget;
    untilBeat?: number;
    /** 11단계 [K3]: 동반 실패의 원래 처방들 — check.coFailures 의 stillFixable */
    coFixes?: readonly CoFix[];
    /** 12단계 [L6]: false 면 꼬리를 계산하지 않음(BlameOptions.tails) */
    tails?: boolean;
  },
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
  // 12단계 [L1] (a): 교대 목표의 길
  const gpath = handoverPath(level, plan, sim, roleId, Ha);
  let tries = 0;
  let simBeats = 0;
  let exhausted = false;
  const rejected: WheelStartReject[] = [];
  /**
   * 편집을 넣은 계획으로 교대 박까지 진행 → (i) 넣은 행동이 모두 받아들여지고 교대 성공? 성공이면 (ii)~(iv) 확인.
   * 'ok' = 고쳐짐(check), 'no' = (i) 실패, reject = (ii)~(iv) 에 걸림, null = 한도·예산으로 시험·확인 못 함.
   */
  type Step = { state: SimState; report: BeatReport };
  /**
   * 10단계: 같은 앞 편집(조정 위상 바꾸기·옮겨 걸기 — 가동 칸만 다른 시험들)의 판정 없는 진행을 한 번만 계산해 나눠 쓴다. 가동 칸 s 가 앞 편집 박보다 뒤면
   * 앞 편집 박..s − 1 박 상태는 가동 칸과 무관하게 같다(결정적 stepBeat) — 결과는 같고 예산만 덜 쓴다(그 박들은 처음 계산할 때 한 번만 structural 로 셈).
   */
  const prefixes = new Map<string, { trace: Step[]; bad: boolean }>();
  const test = (e: PlanEdit, head: { key: string; put: PlanEdit['put'][number] } | null = null): { ok: EditCheck } | { reject: EditReject } | 'no' | null => {
    const b = editFirst(e);
    const sl = e.put[e.put.length - 1]!.beat; // 가동 칸(늘 마지막 put)
    const share = !!head && head.put.beat < sl;
    const pf = share ? prefixes.get(head!.key) ?? { trace: [], bad: false } : null;
    if (pf?.bad) return 'no';
    // 새로 진행할 박: 공유 앞부분 중 아직 없는 박 + 가동 칸..Ha
    const fresh = share ? Math.max(0, sl - b - pf!.trace.length) + (Ha - sl + 1) : Ha - b + 1;
    if (simBeats + fresh > maxSimBeats) return null;
    if (!meter.can(fresh * W_S)) {
      meter.miss();
      return null;
    }
    tries++;
    const trace: Step[] = [];
    let state = sim.states[b - 1]!;
    let n = b;
    if (share) {
      const he: PlanEdit = { drop: [], put: [head!.put] };
      for (let k = b + pf!.trace.length; k < sl; k++) {
        const from = k === b ? sim.states[b - 1]! : pf!.trace[k - b - 1]!.state;
        meter.take(W_S);
        simBeats++;
        const st = stepBeat(level, from, editedActs(idx, he, k), { judge: false });
        pf!.trace.push(st);
        if (!putsAccepted(he, k, st.report)) pf!.bad = true;
      }
      prefixes.set(head!.key, pf!);
      if (pf!.bad) return 'no';
      for (let k = b; k < sl; k++) trace.push(pf!.trace[k - b]!);
      state = trace.length ? trace[trace.length - 1]!.state : state;
      n = sl;
    }
    let ok = false;
    for (; n <= Ha; n++) {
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
    // 11단계 [K3]·[K4]: (b) 도 — 원래 실패하던 다른 교대의 길(장치·바퀴 박자)을 건드리면 그 교대도 성립해야 함
    const g = guard.check(e, meter, { exclude: roleId, pre: trace });
    if (!g) return null;
    if (g.invalid) return 'no';
    if (g.breaks) return { reject: { why: 'breaks', breaks: g.breaks, failure: null, raised: null } };
    // (iii)·(iv) 판정 진행
    verifier ??= makeVerifier(level, sim, idx, untilBeat);
    const v = verifier.run(e, Ha, meter, own, onPathOf(level, sim, gpath, e));
    if (!v) return null;
    if (v.invalid) return 'no';
    if (v.failure) return { reject: { why: 'failure', breaks: null, failure: v.failure, raised: null } };
    if (v.raised) return { reject: { why: 'raised', breaks: null, failure: null, raised: v.raised } };
    return { ok: { breaks: null, failure: null, raised: null, residual: v.residual, coFailures: v.coFailures, cut: v.cut, newlyRejected: v.newlyRejected, newlyAccepted: v.newlyAccepted } };
  };
  const startAct: Action = { type: 'start', wheel };
  // 11단계 [K4]: 이 바퀴가 다른 역할의 바퀴인가(foreignRoles) · 그 역할 자신의 연결이 그 바퀴에 걸렸나(linkFirst)
  const foreignRoles = level.roles.filter((r) => r.id !== roleId && roleWheelsBefore(level, plan, sim, r.id, Ha).has(wheel)).map((r) => r.id);
  const mine = roleOwnPath(level, plan, sim, roleId, Ha);
  const linkFirst =
    foreignRoles.length > 0 &&
    plan.entries.some(
      (e, i) =>
        lastIdx.get(keyOf(e.beat, e.actor)) === i &&
        e.beat < Ha &&
        e.action.type === 'attach' &&
        e.action.source === wheel &&
        (e.actor === bound || mine.own.has(e.action.actuator)) &&
        accepted(sim.reports[e.beat - 1], e.actor, 'attach'),
    );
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
    edit: null,
    foreignRoles,
    linkFirst,
  };
  /** [K7] 다른 항목을 새로 거부되게 만든 고쳐짐(처음 것) — 부작용 없는 고쳐짐이 없을 때만(시험을 다 했거나 예산으로 멈췄을 때) 고름 */
  let fallback: { set: () => void; check: EditCheck; e: PlanEdit } | null = null;
  const done = (): WheelStartProbe => {
    if (!out.start && !out.retune && !out.relinked && fallback) {
      fallback.set();
      out.check = fallback.check;
      out.edit = copyEdit(fallback.e);
    }
    // 꼬리(12단계 [L6] — opts.tails = false 면 tailFacts 로 따로): 동반 꼬리 stillFixable → 목표(교대 박) 뒤 새 받아들여짐(K7′)·새 거부(L1 b)
    if (out.check && out.edit && opts?.tails !== false) {
      const tf = tailOf(level, plan, sim, idx, out.edit, Ha, out.check.coFailures, opts?.coFixes, meter);
      out.check = { ...out.check, coFailures: tf.coFailures, newlyAccepted: [...(out.check.newlyAccepted ?? []), ...tf.newlyAccepted], laterRejected: tf.laterRejected, tailCut: tf.cut };
    }
    return { ...out, tries, simBeats, exhausted: out.start || out.retune || out.relinked ? false : exhausted };
  };
  const keep = (r: WheelStartReject) => {
    if (rejected.length < REJECT_KEEP) rejected.push(r);
  };
  /** 고쳐진 시험 받기: 부작용(newlyRejected)이 없으면 고르고 true, 있으면 fallback 으로 두고 false(다음 시험으로) */
  const take = (set: () => void, ck: EditCheck, e: PlanEdit): boolean => {
    if (sideEffect(ck.newlyRejected, ck.newlyAccepted)) {
      fallback ??= { set, check: ck, e };
      return false;
    }
    set();
    out.check = ck;
    out.edit = copyEdit(e);
    return true;
  };
  for (const sl of slots) {
    const e: PlanEdit = { drop: [], put: [{ beat: sl.beat, actor: sl.actor, action: startAct }] };
    const r = test(e);
    if (r === null) {
      exhausted = true;
      return done();
    }
    if (r === 'no') continue;
    if ('reject' in r) {
      keep({ kind: 'start', start: sl, retune: null, relinked: null, ...r.reject });
      continue;
    }
    if (take(() => (out.start = sl), r.ok, e)) return done();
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
        const tunePut = { beat: tn.beat, actor: tn.actor, action: { ...base, phase: p } };
        const e: PlanEdit = { drop: [], put: [tunePut, { beat: sl.beat, actor: sl.actor, action: startAct }] };
        const r = test(e, { key: `tune|${p}`, put: tunePut });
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
        if (take(() => (out.retune = { ...rt, start: sl }), r.ok, e)) return done();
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
        const linkPut = { beat: le.beat, actor: le.actor, action: { ...la, actuator: act } };
        const e: PlanEdit = { drop: [], put: [linkPut, { beat: sl.beat, actor: sl.actor, action: startAct }] };
        const r = test(e, { key: `relink|${act}`, put: linkPut });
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
        if (take(() => (out.relinked = { ...rk, start: sl }), r.ok, e)) return done();
      }
    }
  }
  return done();
}

// ───────────── 11단계 [K6]: 퇴장 이동 실수의 계산 처방 ─────────────

/** 11단계 [K6]: 퇴장 이동 처방 하나(probeExitMove) */
export interface ExitMoveFix {
  /**
   * 'move'   : 그 배우의 이동 항목을 같은 배우의 다른 빈 박으로 옮기기(앞 빈 박으로 당기기 먼저 — action = 원래 이동 그대로)
   * 'path'   : 거부된 이동 항목을 그 박에 그 배우가 실제로 할 수 있는 다른 이동(칸·경로·걸음)으로 바꾸기.
   *            12단계 [L3 (d)]: 마감 이하 마지막 받아들여진 이동도 바꿀 수 있다(그때 rejectedReason = null)
   * 'insert' : 빠진 이동을 빈 박에 넣기(entryIndex = −1)
   */
  kind: 'move' | 'path' | 'insert';
  /** 'move'·'path' = 원래 이동 항목의 plan.entries 위치, 'insert' = −1 */
  entryIndex: number;
  /** 원래 항목 박('insert' = 넣을 박) */
  beat: number;
  actor: ActorId;
  /** 편집 뒤 그 이동이 놓이는 박('move' = 옮길 박, 'path'·'insert' = beat) */
  toBeat: number;
  /** 편집 뒤 그 박의 이동 */
  action: Action;
  /** 원래 항목 행동('insert' = null) */
  before: Action | null;
  /** 원래 항목이 원래 판정에서 거부됐으면 그 사유(보고서 밖 박이면 구조 진행의 사유), 아니면 null */
  rejectedReason: RejectReason | null;
  /** 반사실에서 그 배우가 출구를 지난 박(≤ 마감 — 탑승) */
  boardBeat: number;
}

/** 11단계 [K6]: probeExitMove 결과 */
export interface ExitMoveProbe {
  actorId: ActorId;
  /** 그 배우 마감 박(ActorSpec.deadlineBeat — 막차 놓침 판정 박) */
  deadline: number;
  /** 그 배우 역할의 성공한 교대 박(역할이 없으면 0) — 교대가 마감 박 시작까지 성공하지 못했으면 함수가 null(교대 처방의 몫) */
  handoverBeat: number;
  /** 고른 처방(아래 계약의 시험 순서에서 (i)~(iv) 를 통과한 첫 것 — K7 부작용 없는 것 먼저). 없으면 null */
  fix: ExitMoveFix | null;
  /** fix 의 확인 결과(잔여·동반 실패·이어 가기 중단·새 거부). fix 가 없으면 null */
  check: EditCheck | null;
  /** fix 편집 전체(applyPlanEdit 로 처음부터 다시 계산할 수 있음). 없으면 null */
  edit: PlanEditSpec | null;
  /** (i) 탑승은 했지만 (ii)~(iv) 에 걸려 버린 시험(시험 순서, 앞 REJECT_KEEP 개) */
  rejected: Array<ExitMoveFix & EditReject>;
  /** 판정 없는 탑승 시험 수·진행 박 합 */
  tries: number;
  simBeats: number;
  /** 예산·시험 수 한도로 시험하지 못한 후보가 남음(찾았으면 false) */
  exhausted: boolean;
}

/** probeExitMove 시험 한도: 항목 하나의 옮길 박(당기기·미루기 각각), 거부된 이동의 대안 이동, 넣을 빈 박·박마다 이동 수, 시험 수 */
const EXIT_SLOTS = 3;
const EXIT_ALTS = 3;
const EXIT_INSERT_SLOTS = 2;
const EXIT_MAX_TRIES = 16;
/** 12단계 [L3]: 경로 바꾸기(b′)를 시험할 받아들여진 마지막 이동 수(마감 이하, 늦은 박부터) */
const EXIT_LAST = 2;

/**
 * 11단계 [K6] 퇴장 이동 실수의 계산 처방(안내 전용 — 판정 값·규칙을 바꾸지 않음): 배우 actorId 가 마감 박 failBeat(= 그 배우 deadlineBeat — 막차 놓침 MISSED_BUS 박)까지
 * 출구에 닿지 못했고 그 배우 역할 교대는 이미 성공했거나(그 박 시작에 역할을 쥐고 있지 않음) 역할이 없을 때, 그 배우의 퇴장 이동 항목 하나를 고쳐 마감까지 탑승하는
 * 편집을 찾는다.
 *
 *  - null: 배우·마감이 없거나, failBeat ≠ 마감 박이거나, 원래 판정 보고서에 그 박 그 배우의 MISSED_BUS 가 없거나, 마감 박 시작에 그 배우가 아직 역할을 쥐고 있으면
 *    (퇴장할 수 없음 — 교대 처방 blameHandover 의 몫).
 *  - H = 그 배우 역할의 성공한 교대 박(역할이 없으면 0). 그 배우의 빈 박 = H < n ≤ 마감, 그 박에 그 배우 계획 항목이 없고 그 박 시작에 무대에 있음.
 *  - 시험 순서(원리 — '하기 쉬운 단일 실수'를 증거가 강한 것부터, R-12.1 거부된 행동은 확실한 어긋남):
 *    항목 순서 = 그 배우의 이동 항목 중 거부된 것(박 오름차순) → 마감 뒤 박의 것(박 오름차순 — 너무 늦음) → 나머지 H 뒤 받아들여진 것(박 내림차순 — 출구에 가까운 걸음 먼저).
 *    (a) 'move' 옮기기: 항목마다 앞 빈 박으로 당기기(원래 박에서 가까운 순, 최대 EXIT_SLOTS) — 모든 항목의 당기기를 먼저, 그다음 뒤 빈 박으로 미루기(같은 규칙).
 *        옮길 박의 합법성은 그 박 시작 원래 상태로 미리 거른다(앞 박이거나 원래 항목이 거부돼 대기였으면 원래 상태 그대로라 정확, 그 밖은 배우 상태로 정해지는
 *        거부 — 잠금·퇴장·필수 박 충돌 — 만 거르고 나머지는 진행으로 확인).
 *    (b) 'path' 거부된 이동 항목: 그 박에 그 배우가 실제로 할 수 있는 이동(legalActions — 거부돼 대기였으므로 그 박 시작 상태가 원래 그대로) 가운데 출구에 가까워지는 것
 *        (도착점의 출구 거리 = 출구면 0, 칸이면 출구로 나갈 수 있는 칸까지 체비셰프 거리 + 1 — 지금 칸보다 가까운 것만), 거리 → 걷기 먼저 → 짧은 경로 순 최대 EXIT_ALTS.
 *    (c) 'insert' 빠진 이동 넣기: 첫 거부된 이동 항목이 있으면 그 박 앞 빈 박(늦은 박부터), 없으면 마지막 받아들여진 이동 박 뒤 빈 박(이른 박부터) 최대
 *        EXIT_INSERT_SLOTS 곳에, (b) 와 같은 잣대로 고른 이동(최대 EXIT_ALTS).
 *    (d) 12단계 [L3] 'path' 마감 이하의 받아들여진 마지막 이동(H 뒤, 늦은 박부터 EXIT_LAST 개)을 그 박에 그 배우가 할 수 있는 이동 가운데 원래 이동의 도착점보다
 *        출구에 더 가까운 것으로 바꾸기((b) 와 같은 잣대, rejectedReason = null). 받아들여진 이동이라 어긋남의 증거가 가장 약해 맨 뒤에 시험한다 — SPEC 반대 전략
 *        main-late-maknae·dul·mat(마감 박에 한 칸만 걸어 다음 박에 나감)의 처방 '20(35·45)박 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기'.
 *  - '고쳐짐'(J1 공통): (i) 탑승 — 편집 첫 박부터 마감 박까지 판정 없는 진행(MISSED_BUS·퇴장은 판정 여부와 무관하게 기록됨 — R-12.8)에서 넣은·바꾼 이동이 받아들여지고
 *    그 배우가 마감 이하에 출구를 지나 탑승(boarded). 마지막 편집 박 뒤 원래 진행과 상태가 같아지면 원래처럼 놓침. (ii) 교대 보존 검사(handoverGuard — (a)·(b), (i) 진행 재사용)
 *    (iii)·(iv) 편집 첫 박..마감 박(= 패널 실패 박) 판정 진행(makeVerifier — 시작 의심 = 원래 보고서 값)에 새 실패 없음·의심 앞당김 없음(이동이 노출을 바꿔 의심을 올릴 수 있음).
 *    J4: 마감 박의 같은 박 동반 실패(다른 배우의 원래 있던 막차 놓침 등)는 새 실패가 아님. [K7] 편집 밖 항목을 새로 거부되게 만든 고쳐짐은 다른 고쳐짐이 없을 때만.
 *  - 예산(opts.budget): (i) 시험마다 (마감 − 편집 첫 박 + 1) × structural 을 미리 확인, (iii) 는 판정 진행 길이 × judged 를 미리 확인(makeVerifier). 모자라면 멈추고 exhausted.
 *    시험 수 상한 opts.maxTries(기본 EXIT_MAX_TRIES).
 *  - 결정적 — 입력을 바꾸지 않으며 Date·Math.random 을 쓰지 않는다.
 * sim: 같은 계획. reports 는 판정한 것(judge=true)이고 마감 박까지 있어야 한다. states 는 구조 시뮬레이션이어도 된다.
 */
export function probeExitMove(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  actorId: ActorId,
  failBeat: number,
  opts?: { budget?: BlameBudget; untilBeat?: number; maxTries?: number; coFixes?: readonly CoFix[]; tails?: boolean },
): ExitMoveProbe | null {
  const ix = levelIndex(level);
  const spec = level.actors.find((a) => a.id === actorId);
  const D = spec?.deadlineBeat;
  const reports = sim.reports;
  const states = sim.states;
  if (!spec || D == null || !Number.isInteger(failBeat) || failBeat !== D || D < 2 || D > reports.length || !states[D - 1]) return null;
  if (!reports[D - 1]!.failures.some((f) => f.reason === 'MISSED_BUS' && f.actorId === actorId)) return null;
  if (states[D - 1]!.actors[actorId]?.boundRole) return null; // 아직 역할을 쥠 — 퇴장 불가(교대 처방의 몫)
  let H = 0;
  if (spec.roleId) for (let n = 1; n <= D; n++) if (reports[n - 1]!.handovers.some((h) => h.roleId === spec.roleId && h.ok && h.actorId === actorId)) H = n;
  const idx = indexPlan(plan);
  const meter = new Meter(opts?.budget);
  const maxTries = Math.max(0, Math.floor(opts?.maxTries ?? EXIT_MAX_TRIES));
  const untilBeat = Math.max(D, Math.min(opts?.untilBeat ?? reports.length, reports.length, level.totalBeats));
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  const busy = (n: number) => lastIdx.has(keyOf(n, actorId));
  const free = (n: number) => n > H && n <= D && !busy(n) && !!states[n - 1]?.actors[actorId]?.cell;
  /** 그 박 판정: 보고서가 있으면 보고서, 없으면(마감 뒤) 구조 진행의 그 박 거부 여부는 모름 → null */
  const verdictAt = (n: number): true | RejectReason | null => {
    const r = reports[n - 1]?.actions.find((x) => x.actorId === actorId && !x.auto);
    if (!r) return null;
    return r.ok ? true : r.reason ?? 'BAD_ACTION';
  };
  /** 도착점의 출구 거리(출구 = 0, 칸 = 출구로 나갈 수 있는 칸까지 체비셰프 + 1) */
  const distOf = (dest: unknown): number => {
    if (isExitRef(dest)) return 0;
    const c = dest as CellRef;
    let best = Infinity;
    for (const ex of level.exits) for (const f of ex.from) best = Math.min(best, chebyshev(c, f) + 1);
    return best;
  };
  const destOf = (a: Action): unknown => (a.type === 'move' ? a.path[a.path.length - 1] : null);
  /**
   * 그 박 시작 상태에서 출구에 가까워지는 합법 이동(거리 → 걷기 먼저 → 짧은 경로 → 메뉴 순), 최대 EXIT_ALTS. 기준 거리 = 지금 칸의 출구 거리(빈 박·거부된 이동 — 그 박엔 대기),
   * 12단계 [L3]: than 이 있으면 그 이동(받아들여진 원래 이동)의 도착점 거리 — 원래 이동보다 출구에 더 가까운 이동만.
   */
  const progressMoves = (n: number, except: Action | null, than?: Action): Action[] => {
    const st = states[n - 1];
    const here = st?.actors[actorId]?.cell;
    if (!st || !here) return [];
    const now = than ? distOf(destOf(than)) : distOf(here);
    const ex = except ? stableStringify(except) : '';
    return legalActions(level, st, actorId, n)
      .filter((a) => a.type === 'move' && distOf(destOf(a)) < now && stableStringify(a) !== ex)
      .map((a, k) => ({ a, k, d: distOf(destOf(a)), run: a.type === 'move' && a.gait === 'run' ? 1 : 0, len: a.type === 'move' ? a.path.length : 0 }))
      .sort((x, y) => x.d - y.d || x.run - y.run || x.len - y.len || x.k - y.k)
      .slice(0, EXIT_ALTS)
      .map((x) => x.a);
  };
  type Cand = Omit<ExitMoveFix, 'boardBeat'> & { e: PlanEdit };
  const cands: Cand[] = [];
  const seen = new Set<string>();
  const push = (c: Omit<Cand, 'e'>, e: PlanEdit): void => {
    const k = stableStringify(e);
    if (seen.has(k)) return;
    seen.add(k);
    cands.push({ ...c, e });
  };
  const moves = plan.entries
    .map((e, i) => ({ e, i }))
    .filter(({ e, i }) => e.actor === actorId && lastIdx.get(keyOf(e.beat, e.actor)) === i && e.action?.type === 'move' && Number.isInteger(e.beat) && e.beat >= 1);
  const rej = moves.filter(({ e }) => e.beat <= D && typeof verdictAt(e.beat) === 'string').sort((x, y) => x.e.beat - y.e.beat);
  const late = moves.filter(({ e }) => e.beat > D).sort((x, y) => x.e.beat - y.e.beat);
  const okMoves = moves.filter(({ e }) => e.beat > H && e.beat <= D && verdictAt(e.beat) === true).sort((x, y) => y.e.beat - x.e.beat);
  const order = [...rej, ...late, ...okMoves];
  /** 옮길 박의 합법성 미리 거르기 — 원래 상태가 그 박에 정확하면 validateAction, 아니면 배우 상태로 정해지는 거부만 */
  const STATIC: ReadonlySet<string> = new Set(['LOCKED', 'EXITED', 'REQUIRED_BEAT_CONFLICT', 'STILL_BOUND']);
  const movable = (e: PlanEntry, n: number): boolean => {
    const v = validateAction(level, states[n - 1]!, actorId, e.action, n);
    const exact = n < e.beat || typeof verdictAt(e.beat) === 'string';
    return v.ok || (!exact && !STATIC.has(v.reason ?? ''));
  };
  // (a) 옮기기: 모든 항목의 앞 빈 박 당기기 → 뒤 빈 박 미루기
  for (const dir of [-1, 1] as const) {
    for (const { e, i } of order) {
      const slots: number[] = [];
      // 마감 뒤 항목은 마감 박부터 거꾸로(당기기만 — 미루면 마감을 더 넘음)
      for (let n = dir < 0 ? Math.min(e.beat - 1, D) : e.beat + 1; n >= 1 && n <= D && slots.length < EXIT_SLOTS; n += dir) if (free(n) && movable(e, n)) slots.push(n);
      const rr = verdictAt(e.beat);
      for (const n of slots)
        push(
          { kind: 'move', entryIndex: i, beat: e.beat, actor: actorId, toBeat: n, action: e.action, before: e.action, rejectedReason: typeof rr === 'string' ? (rr as RejectReason) : null },
          { drop: [{ beat: e.beat, actor: actorId }], put: [{ beat: n, actor: actorId, action: e.action }] },
        );
    }
  }
  // (b) 거부된 이동 항목의 칸·경로 바꾸기
  for (const { e, i } of rej) {
    for (const a of progressMoves(e.beat, e.action))
      push(
        { kind: 'path', entryIndex: i, beat: e.beat, actor: actorId, toBeat: e.beat, action: a, before: e.action, rejectedReason: verdictAt(e.beat) as RejectReason },
        { drop: [], put: [{ beat: e.beat, actor: actorId, action: a }] },
      );
  }
  // (c) 빠진 이동 넣기
  {
    const slots: number[] = [];
    if (rej.length) {
      for (let n = rej[0]!.e.beat - 1; n > H && slots.length < EXIT_INSERT_SLOTS; n--) if (free(n)) slots.push(n);
    } else {
      const last = Math.max(H, ...okMoves.map((x) => x.e.beat));
      for (let n = last + 1; n <= D && slots.length < EXIT_INSERT_SLOTS; n++) if (free(n)) slots.push(n);
    }
    for (const n of slots)
      for (const a of progressMoves(n, null))
        push({ kind: 'insert', entryIndex: -1, beat: n, actor: actorId, toBeat: n, action: a, before: null, rejectedReason: null }, { drop: [], put: [{ beat: n, actor: actorId, action: a }] });
  }

  // (d) 12단계 [L3] 마감 이하의 받아들여진 마지막 이동(늦은 박부터 EXIT_LAST 개) — 엔진이 받아들인 이동이라 어긋남의 증거가 가장 약해 맨 뒤: 그 박에 그 배우가 실제로 할 수 있는 이동(legalActions — 받아들여진 항목이라 그 박 시작 상태가
  // 원래 그대로) 가운데 원래 이동보다 출구에 더 가까운 것으로 바꾸기(같은 잣대 — 거리 → 걷기 먼저 → 짧은 경로). 반대 전략 '첫 배우를 붙들면 막차를 놓친다'(SPEC —
  // main-late-maknae: 16박 교대 뒤 20·21박에 걸어 나감)는 마지막 걸음 하나가 너무 짧은 실수 — 20박 이동을 '달려서 … → 트랩'으로 바꾸면 마감 박에 탑승.
  for (const { e, i } of okMoves.slice(0, EXIT_LAST)) {
    for (const a of progressMoves(e.beat, e.action, e.action))
      push(
        { kind: 'path', entryIndex: i, beat: e.beat, actor: actorId, toBeat: e.beat, action: a, before: e.action, rejectedReason: null },
        { drop: [], put: [{ beat: e.beat, actor: actorId, action: a }] },
      );
  }
  let verifier: Verifier | null = null;
  let guard: HandoverGuard | null = null;
  const own: OwnFail = (f) => f.reason === 'MISSED_BUS' && f.actorId === actorId;
  // 12단계 [L1] (a): 탑승 목표의 길 = 그 배우의 항목(장치·바퀴 없음 — 그 배우의 출구 도달만 판정)
  const gpath: GoalPath = { roleId: null, actor: actorId, actorUntil: Infinity, devices: new Set(), wheels: new Set() };
  const sameOrigAt = origSame(states);
  const rejected: Array<ExitMoveFix & EditReject> = [];
  let tries = 0;
  let simBeats = 0;
  let exhausted = false;
  let chosen: { fix: ExitMoveFix; v: VerifyRun; e: PlanEdit } | null = null;
  let fallback: { fix: ExitMoveFix; v: VerifyRun; e: PlanEdit } | null = null;
  for (const c of cands) {
    if (tries >= maxTries) {
      exhausted = true;
      break;
    }
    const e = c.e;
    const b = editFirst(e);
    if (!states[b - 1] || b > D) continue;
    if (!meter.can((D - b + 1) * W_S)) {
      meter.miss();
      exhausted = true;
      break;
    }
    tries++;
    // (i) 판정 없는 진행으로 마감까지 탑승
    const trace: Array<{ state: SimState; report: BeatReport }> = [];
    let state = states[b - 1]!;
    let board: number | null = null;
    let bad = false;
    const last = editLast(e);
    for (let n = b; n <= D; n++) {
      meter.take(W_S);
      simBeats++;
      const { state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: false });
      trace.push({ state: s, report });
      if (!putsAccepted(e, n, report)) {
        bad = true;
        break;
      }
      if (report.exits.some((x) => x.actorId === actorId && x.boarded)) {
        board = n;
        break;
      }
      if (n >= last && n < D) {
        if (sameOrigAt(n, s)) break; // 원래 진행과 합류 — 원래처럼 놓침
      }
      state = s;
    }
    if (bad || board === null) continue;
    const fix: ExitMoveFix = { kind: c.kind, entryIndex: c.entryIndex, beat: c.beat, actor: c.actor, toBeat: c.toBeat, action: c.action, before: c.before, rejectedReason: c.rejectedReason, boardBeat: board };
    // (ii) 교대 보존 검사
    guard ??= handoverGuard(level, plan, sim, idx, meter);
    const g = guard.check(e, meter, { pre: trace });
    if (!g) {
      exhausted = true;
      break;
    }
    if (g.invalid) continue;
    if (g.breaks) {
      if (rejected.length < REJECT_KEEP) rejected.push({ ...fix, why: 'breaks', breaks: g.breaks, failure: null, raised: null });
      continue;
    }
    // (iii)·(iv) 판정 진행(목표 = 마감 박)
    verifier ??= makeVerifier(level, sim, idx, untilBeat);
    const v = verifier.run(e, D, meter, own, onPathOf(level, sim, gpath, e));
    if (!v) {
      exhausted = true;
      break;
    }
    if (v.invalid) continue;
    if (v.failure || v.raised) {
      if (rejected.length < REJECT_KEEP) rejected.push({ ...fix, why: v.failure ? 'failure' : 'raised', breaks: null, failure: v.failure, raised: v.raised });
      continue;
    }
    if (sideEffect(v.newlyRejected, v.newlyAccepted)) {
      fallback ??= { fix, v, e };
      continue;
    }
    chosen = { fix, v, e };
    break;
  }
  const got = chosen ?? fallback;
  // 꼬리(12단계 [L6] — opts.tails = false 면 tailFacts 로 따로): 동반 꼬리 stillFixable → 목표(마감 박) 뒤 새 받아들여짐(K7′)·새 거부(L1 b)
  const tf = got && opts?.tails !== false ? tailOf(level, plan, sim, idx, got.e, D, got.v.coFailures, opts?.coFixes, meter) : null;
  return {
    actorId,
    deadline: D,
    handoverBeat: H,
    fix: got?.fix ?? null,
    check: got
      ? {
          breaks: null,
          failure: null,
          raised: null,
          residual: got.v.residual,
          coFailures: tf ? tf.coFailures : got.v.coFailures.map((f) => ({ ...f })),
          cut: got.v.cut,
          newlyRejected: got.v.newlyRejected,
          newlyAccepted: [...got.v.newlyAccepted, ...(tf?.newlyAccepted ?? [])],
          ...(tf ? { laterRejected: tf.laterRejected, tailCut: tf.cut } : {}),
        }
      : null,
    edit: got ? copyEdit(got.e) : null,
    rejected,
    tries,
    simBeats,
    exhausted: got ? false : exhausted,
  };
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
 *  - [10단계 J1] 이 함수의 '고쳐짐'은 공통 기준 (i) 목표(failBeat 의심 < 한도) (ii) 교대 보존 검사(위 B1 — (a)·(b)) (iii) 편집 박..failBeat 판정 진행에
 *    새 실패 없음을 모두 본다. 목표 박이 곧 패널 실패 박이라 (iv)(목표 뒤 패널 실패 박까지의 의심 상승)는 따로 볼 박이 없다.
 *  - [10단계 J4] failBeat 박의 같은 박 동반 실패(원래 판정에도 failBeat 에 있던 같은 사유·역할·배우의 실패 — 의심 한도 실패 자신은 제외, 그 패널의 다른 항목)는
 *    '실패 박까지 실패 없음'에서 새 실패로 세지 않고 coFailures 로 알린다. failBeat 전 박의 실패는 모두 새 실패.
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
  const sameOrigAt = origSame(sim.states);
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
  // 12단계 [L1] (a): 의심 목표의 길 = 의심 장치 Z(오차 박에 실패한 역할 창에 닿는 작동기·그 역할 교대 장치)와 그 바퀴(목표 배우 없음)
  const gpath = goalPathOf(level, plan, sim, null, failBeat, null, 0, { devices: focusDevices.actuators, wheels: focusDevices.wheels });
  const counterfactual = (c: SuspicionCandidate): { ok: boolean; after: number | null; co: CoFailure[]; newRej: NewReject[]; newAcc: NewAccept[] } => {
    const b = c.beat;
    const edit = editOf(c);
    const newRej: NewReject[] = [];
    const newAcc: NewAccept[] = [];
    const moved = depTargets(idx, edit);
    const onPath = onPathOf(level, sim, gpath, edit);
    let state: SimState = { ...sim.states[b - 1]!, suspicion: origSusp(b - 1) };
    if (needBow) state = { ...state, bowTrack: replayBowTrack(reports, b - 1) };
    for (let n = b; n <= failBeat; n++) {
      meter.take(W_J);
      const { state: s, report } = stepBeat(level, state, editedActs(idx, edit, n), { judge: true });
      simBeats++;
      newRejectsAt(reports[n - 1], report, edit, n, newRej, state, moved);
      newAcceptsAt(reports[n - 1], report, edit, n, newAcc, state, onPath);
      if (report.failures.some((f) => !isCo(n, f))) return { ok: false, after: null, co: [], newRej, newAcc };
      if (!needBow && n < failBeat) {
        if (sameOrigAt(n, s)) {
          // 합류: 남은 박의 의심 증가·실패는 원래와 같다(SUSPICION 은 다시 셈). failBeat 박의 원래 실패(의심 한도 제외)는 동반 실패
          const after = s.suspicion + (origSusp(failBeat) - origSusp(n));
          let other = false;
          for (let m = n + 1; m <= failBeat && !other; m++) other = reports[m - 1]!.failures.some((f) => f.reason !== 'SUSPICION' && !isCo(m, f));
          return { ok: !other && after < limitS, after, co: other ? [] : coOf(failBeat, fbFails), newRej, newAcc };
        }
      }
      if (n === failBeat) return { ok: s.suspicion < limitS, after: s.suspicion, co: coOf(n, report.failures), newRej, newAcc };
      state = s;
    }
    return { ok: state.suspicion < limitS, after: state.suspicion, co: [], newRej, newAcc };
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
  /** 11단계 [K7]: 편집 밖 항목을 새로 거부되게 만든 첫 고쳐짐 — 부작용 없는 고쳐짐이 없을 때만 culprit */
  let fallback: { c: SuspicionCandidate; after: number | null; secured: RoleBeat[]; co: CoFailure[]; newRej: NewReject[]; newAcc: NewAccept[] } | null = null;
  /** 지목의 새 거부(딸린 거부 포함)·목표 이하 길 밖 새 받아들여짐 */
  let pickedRej: NewReject[] = [];
  let pickedAcc: NewAccept[] = [];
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
    const g = guard.check(editOf(c), meter, { maxBeats: maxProbeBeats - probeBeats });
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
    if (r.ok && sideEffect(r.newRej, r.newAcc)) {
      // [K7]·12단계 [L1] (a): 다른 행동을 거부되게(딸린 거부 제외) 또는 길 밖 행동을 받아들여지게 만들어 의심을 내린 편집 — 다른 고쳐짐을 더 찾는다
      c.newlyRejected = r.newRej;
      fallback ??= { c, after: r.after, secured: g.secured, co: r.co, newRej: r.newRej, newAcc: r.newAcc };
      continue;
    }
    if (r.ok) {
      culprit = c;
      after = r.after;
      secured = g.secured;
      coFailures = r.co;
      pickedRej = r.newRej;
      pickedAcc = r.newAcc;
      if (r.newRej.length) c.newlyRejected = r.newRej;
    }
  }
  if (!culprit && fallback) {
    const fb = fallback as NonNullable<typeof fallback>;
    culprit = fb.c;
    after = fb.after;
    secured = fb.secured;
    coFailures = fb.co;
    pickedRej = fb.newRej;
    pickedAcc = fb.newAcc;
  }
  if (culprit) exhausted = false;
  const sc = culprit as SuspicionCandidate | null;
  // 꼬리(12단계 [L6] — opts.tails = false 면 tailFacts 로 따로): 동반 꼬리 stillFixable → 목표(의심 실패 박) 뒤 새 받아들여짐(K7′)·새 거부(L1 b)
  const tf = sc && opts?.tails !== false ? tailOf(level, plan, sim, idx, editOf(sc), failBeat, coFailures, opts?.coFixes, meter) : null;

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
    coFailures: tf ? tf.coFailures : coFailures.map((f) => ({ ...f })),
    edit: sc ? copyEdit(editOf(sc)) : null,
    newlyRejected: sc ? pickedRej : [],
    newlyAccepted: sc ? [...pickedAcc, ...(tf?.newlyAccepted ?? [])] : [],
    ...(tf ? { laterRejected: tf.laterRejected, tailCut: tf.cut } : {}),
  };
}

// ───────────── 10단계 [J2]: 교대를 맡을 수 있는 후보 장치 · [J5] 연결 도우미 ─────────────

/** 작동기 자세 표본(R-2.4 p ∈ [0, 1]) — 못 발화(snap 0→1→0, toggle 한쪽 끝→다른 끝)·캠 profile 값이 지나는 범위를 고르게 덮는다 */
const POSE_SAMPLES: readonly number[] = [0, 0.25, 0.5, 0.75, 1];

/** deviceWindowCells 캐시(레벨 객체별 — 레벨 데이터만의 함수라 결정적) */
const winCellCache = new WeakMap<LevelData, Map<string, CellRef[]>>();

/**
 * 10단계 [J2] 순수 도우미(정적 기하 — 시뮬레이션이 아니라 예산을 쓰지 않음): 작동기 도구 toolId 를 칸 (r, c)에 두면 자세 p ∈ {0, ¼, ½, ¾, 1} 중
 * 하나에서라도 그 그림자가 부위 partId 의 창(W)에 닿는 칸들(level.rails × level.columns, 레일·열 순).
 * 근거: R-2.3·R-2.4(칸 기준점 + 피벗 회전 → 투영) — 그림자 자리는 칸과 자세만으로 정해진다. R-5.8·R-12.6 — 교대는 장치 마스크 D ∩ W 로 판정하므로
 * 어느 칸·자세로도 창에 닿지 않는 작동기는 그 역할 교대를 맡을 수 없다. 작동기 도구가 아니거나 창이 없는 부위면 [].
 */
export function deviceWindowCells(level: LevelData, toolId: ToolId, partId: string): CellRef[] {
  let m = winCellCache.get(level);
  if (!m) winCellCache.set(level, (m = new Map()));
  const key = `${toolId}|${partId}`;
  const hit = m.get(key);
  if (hit) return hit;
  const ix = levelIndex(level);
  const tool = ix.tool.get(toolId);
  const part = ix.part.get(partId);
  const out: CellRef[] = [];
  if (tool && tool.type === 'actuator' && part?.window) {
    for (let r = 0; r < level.rails.length; r++)
      for (let c = 0; c < level.columns.length; c++) {
        if (!inGrid(level, { r, c })) continue;
        const anchor = cellAnchor(level, { r, c });
        for (const p of POSE_SAMPLES) {
          const scene: Scene = {
            beat: 0,
            q: null,
            casters: [{ id: `dev:${toolId}`, kind: 'device', label: tool.name, toolId, screen: placeShape(level, tool.shape, anchor, p), depth: anchor.z }],
            target: {},
            targetP: {},
          };
          if (devicesInWindow(level, scene, partId).length) {
            out.push({ r, c });
            break;
          }
        }
      }
  }
  m.set(key, out);
  return out;
}

/** 칸 정렬: from 에서 가까운 순(행·열 차 합, 레일·열 순) — nearCells 와 같은 잣대(from 이 없으면 레일·열 순) */
function nearFirst(cells: readonly CellRef[], from: CellRef | null): CellRef[] {
  return from ? nearCells([...cells], from) : cells.map((c) => ({ r: c.r, c: c.c }));
}

/**
 * 10단계 [J2] 창에 닿는 칸 순서(설치·옮기기 칸 후보): 부위 정본 칸(part.cell — 역할 소품이 걸린 칸, R-12.3)과 같은 열 먼저, 그다음 열 거리 순.
 * 근거 R-2.3: 같은 열이면 레일과 무관하게 그림자 기준점이 역할 소품과 같고(크기만 달라짐) 열이 다르면 기준점이 옮겨진다 — 역할 그림자를 대신할 장치는
 * 정본 열에 둘 때 목표와 겹치기 쉽다. 같은 열 안에서는 지금 칸(from — 없으면 정본 칸) 레일에서 가까운 순, 그다음 레일·열 순.
 */
function canonFirst(cells: readonly CellRef[], canon: CellRef, from: CellRef | null): CellRef[] {
  const f = from ?? canon;
  return cells
    .map((c) => ({ r: c.r, c: c.c }))
    .sort((u, v) => Math.abs(u.c - canon.c) - Math.abs(v.c - canon.c) || Math.abs(u.r - f.r) - Math.abs(v.r - f.r) || Math.abs(u.c - f.c) - Math.abs(v.c - f.c) || u.r - v.r || u.c - v.c);
}

/**
 * 10단계 [J2] 교대 박 T 의 '그 교대를 맡을 수 있는 후보 장치' C(R, T) (blameHandover 가 씀 — 정의·근거):
 *  작동기 a 가 후보 ⇔ (가) 비고정 작동기이고 어떤 칸·자세로 그 역할 부위 창에 그림자가 닿을 수 있다(deviceWindowCells ≠ ∅ — R-5.8 장치 마스크 D ∩ W 에
 *  들 수 있는 것만 교대를 맡는다) 그리고 (나) 다음 중 하나:
 *    1) G(위상 무관 교대 장치 — T 박 시작에 연결돼 있고 어떤 위상으로든 창에 닿음),
 *    2) T 전 계획 항목이 설치·옮기기·연결 대상으로 삼은 작동기(받아들여짐 여부 무관 — 거부된 항목도 계획이 그 장치를 쓰려 한 증거),
 *    3) T 박 시작에 그 역할을 쥔 배우의 처음 작업대 작동기(R-10·작업대 — 그 역할을 넘기라고 그 배우에게 준 장치),
 *    4) 사전 배치된 비고정 작동기(level.preinstalled — 처음부터 무대에 있어 옮기고 연결할 수 있음).
 *  창에 닿을 수 없는 작동기는 칸·연결·위상을 어떻게 바꿔도 교대를 맡지 못하고, 계획·그 배우가 대지 않는 작동기(다른 배우 작업대에만 있는 것)는
 *  '계획의 단일 실수'를 고치는 편집의 대상이 아니다(빠뜨린 설치·연결은 그 장치를 쓰는 다른 계획 항목 — 2) — 이나 그 배우 작업대 — 3) — 로 잡힌다).
 *  순서: G 의 작동기(level.tools 순) 먼저, 그다음 level.tools 순. signals·wheels = T 박 시작에 그 작동기들에 걸린 못·캠과 그 동력 바퀴 ∪ G 의 바퀴.
 */
function candidateDevicesOf(level: LevelData, plan: Plan, prev: SimState, roleId: RoleId, T: number, G: BlameDevices, holder: ActorId | null): BlameDevices {
  const ix = levelIndex(level);
  const role = ix.role.get(roleId);
  if (!role) return { ...EMPTY_DEVICES };
  const want = new Set<ToolId>();
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  plan.entries.forEach((e, i) => {
    if (lastIdx.get(keyOf(e.beat, e.actor)) !== i || !Number.isInteger(e.beat) || e.beat < 1 || e.beat >= T) return;
    const a = e.action;
    const id = a?.type === 'install' ? a.tool : a?.type === 'shift' ? a.actuator : a?.type === 'attach' ? a.actuator : null;
    if (id) want.add(id);
  });
  if (holder) for (const t of ix.actor.get(holder)?.workbench ?? []) want.add(t);
  for (const p of level.preinstalled) if (!p.fixed) want.add(p.toolId);
  const fixed = new Set(level.preinstalled.filter((p) => p.fixed).map((p) => p.toolId));
  const acts = [...G.actuators];
  for (const t of level.tools) {
    if (t.type !== 'actuator' || acts.includes(t.id) || !want.has(t.id) || fixed.has(t.id) || prev.actuators[t.id]?.fixed) continue;
    if (!deviceWindowCells(level, t.id, role.partId).length) continue;
    acts.push(t.id);
  }
  const has = new Set(acts);
  const sigs = new Set<ToolId>(G.signals);
  const wheels = new Set<SourceId>(G.wheels);
  for (const sg of Object.values(prev.signals)) {
    if (!has.has(sg.actuatorId) || sg.type === 'latch') continue;
    sigs.add(sg.toolId);
    if (ix.wheel.has(sg.sourceId)) wheels.add(sg.sourceId);
  }
  return { actuators: acts, signals: byTools(level, sigs), wheels: level.wheels.filter((w) => wheels.has(w.id)).map((w) => w.id) };
}

/**
 * 10단계 [J2] 공개 도우미: 교대 박 beat 의 후보 장치 C(R, T)(정의는 candidateDevicesOf — blameHandover 결과의 candidateDevices 와 같다).
 * states = 같은 계획의 진행 상태(구조 시뮬레이션이어도 됨). 역할·박이 범위 밖이면 빈 묶음.
 */
export function handoverCandidateDevices(level: LevelData, plan: Plan, states: readonly SimState[], roleId: RoleId, beat: number): BlameDevices {
  const prev = states[beat - 1];
  if (!prev || !levelIndex(level).role.has(roleId) || !Number.isInteger(beat) || beat < 1) return { ...EMPTY_DEVICES };
  const G = phaseFreeDevices(level, plan, prev, roleId, beat, new Meter());
  const holder = level.actors.find((a) => prev.actors[a.id]?.boundRole === roleId)?.id ?? null;
  return candidateDevicesOf(level, plan, prev, roleId, beat, G, holder);
}

/**
 * 10단계 [J5 도우미] 연결 합법성(엔진 validateAction 재사용 — 순수): 배우 actorId 가 박 beat 에(그 박 시작 상태 state) 신호 도구 tool(못·캠·래치)을
 * 동력원 source 에 고정해 작동기 actuator 에 연결할 수 있는 (동력원, 작동기) 쌍 전부 — 동력원은 level.wheels → level.cues 순, 작동기는 level.tools 순.
 * 거부 사유(손 닿음 R-5.5·캠 주기·이미 연결됨·필수 박 충돌·잠금 등)는 validateAction 이 정한다. opts.source·opts.actuator 로 한쪽을 고정할 수 있다.
 * 같은 박 다른 배우의 행동(R-12.9 같은 박 충돌)은 보지 않는다 — 그 박 시작 상태 기준.
 */
export function attachTargets(
  level: LevelData,
  state: SimState,
  actorId: ActorId,
  beat: number,
  tool: ToolId,
  opts?: { source?: SourceId; actuator?: ToolId },
): Array<{ source: SourceId; actuator: ToolId }> {
  const out: Array<{ source: SourceId; actuator: ToolId }> = [];
  const sources = [...level.wheels.map((w) => w.id), ...level.cues.map((q) => q.id)].filter((s) => !opts?.source || s === opts.source);
  const acts = level.tools.filter((t) => t.type === 'actuator' && state.actuators[t.id] && (!opts?.actuator || t.id === opts.actuator)).map((t) => t.id);
  for (const source of sources)
    for (const actuator of acts) if (validateAction(level, state, actorId, { type: 'attach', tool, source, actuator }, beat).ok) out.push({ source, actuator });
  return out;
}

/** 10단계 [J5 도우미]: 작동기에 걸린 신호를 건 연결(signalLinkOf 결과) */
export interface SignalLink {
  /** 'plan' = 받아들여진 계획 연결 항목이 건 신호, 'preinstalled' = 레벨 사전 연결(level.preinstalledSignals) */
  kind: 'plan' | 'preinstalled';
  tool: ToolId;
  type: 'nail' | 'cam' | 'latch';
  source: SourceId;
  actuator: ToolId;
  /** kind 'plan' 이면 그 연결 항목의 plan.entries 위치(못 찾으면 −1)·박·배우. 'preinstalled' 면 −1·0·null */
  entryIndex: number;
  beat: number;
  actor: ActorId | null;
}

/**
 * 10단계 [J5 도우미]: 박 beat 시작 상태(sim.states[beat − 1])에서 작동기 actuatorId 에 걸린 신호(R-5.5 작동기 하나에 신호 하나)를 건 연결.
 * 예: 인사 래치 연결이 ACTUATOR_ALREADY_LINKED 로 거부된 박 L 에 signalLinkOf(…, 'headHinge', L) → 머리 경첩에 먼저 신호를 건 연결 항목(박·배우·도구).
 * 신호가 없으면 null. 결정적(level.tools 순으로 찾음).
 */
export function signalLinkOf(level: LevelData, plan: Plan, sim: BlameSim, actuatorId: ToolId, beat: number): SignalLink | null {
  const st = sim.states[beat - 1];
  if (!st || !Number.isInteger(beat) || beat < 1) return null;
  const tid = level.tools.map((t) => t.id).find((id) => st.signals[id]?.actuatorId === actuatorId) ?? Object.keys(st.signals).find((id) => st.signals[id]!.actuatorId === actuatorId);
  const sg = tid ? st.signals[tid] : undefined;
  if (!sg) return null;
  const base = { tool: sg.toolId, type: sg.type, source: sg.sourceId, actuator: actuatorId };
  if (!(sg.attachedAtBeat >= 1)) return { kind: 'preinstalled', ...base, entryIndex: -1, beat: 0, actor: null };
  const b = sg.attachedAtBeat;
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  let found = -1;
  plan.entries.forEach((e, i) => {
    const a = e.action;
    if (found >= 0 || e.beat !== b || lastIdx.get(keyOf(e.beat, e.actor)) !== i || a?.type !== 'attach' || a.tool !== sg.toolId || a.actuator !== actuatorId) return;
    if (sim.reports[b - 1] && !accepted(sim.reports[b - 1], e.actor, 'attach')) return;
    found = i;
  });
  return { kind: 'plan', ...base, entryIndex: found, beat: b, actor: found >= 0 ? plan.entries[found]!.actor : null };
}

// ───────────── 9단계 [H3]: 교대 실패 반사실 지목 ─────────────

/**
 * blameHandover 편집의 값: 조정 값(바꾸기·넣기), 설치·옮기기 칸(바꾸기·넣기), 가동 넣기(멈춘 바퀴 — probeWheelStart 재사용),
 * 10단계 [J2] 연결 값(바꾸기·넣기)·박 옮기기.
 *  - tune    : 조정 주기·위상(바꾸기 = 그 항목 값, 넣기 = 넣을 값)
 *  - install : 설치 칸(바꾸기 = 그 설치 항목의 칸, 넣기(inserted) = 빠진 설치를 그 칸에)
 *  - shift   : 옮길 칸(바꾸기 = 그 옮기기 항목의 칸, 넣기(inserted) = 빠진 옮기기를 그 칸으로)
 *  - start   : 가동 넣기
 *  - attach  : 10단계 [J2] 연결(못·캠 고정 + 작동기 연결) 값 — 바꾸기면 바꾼 뒤 값 전부와 바꾼 칸(changed: 'tool' 못·캠 · 'source' 동력 바퀴 ·
 *              'actuator' 연결 작동기, 1~2개), 넣기(inserted)면 넣을 연결 값(changed = []). 지금 값은 원래 계획 항목(entryIndex)의 행동.
 *  - move    : 10단계 [J2] 박 옮기기 — 원래 항목(entryIndex·beat·actor·action)을 같은 배우의 toBeat 박 빈 칸으로(그 박에 그 행동, 원래 박은 대기)
 */
export type HandoverChange =
  | { kind: 'tune'; period: number; phase: number }
  | { kind: 'install'; cell: CellRef }
  | { kind: 'shift'; cell: CellRef }
  | { kind: 'start' }
  | { kind: 'attach'; tool: ToolId; source: SourceId; actuator: ToolId; changed: Array<'tool' | 'source' | 'actuator'> }
  | { kind: 'move'; toBeat: number };

/**
 * 10단계 [J2]: blameHandover 후보 무리(시험 순서 = 아래 순서 — 함수 머리 주석 '후보 순서'):
 *  - 'rejected'  : (0) 엔진이 거부한 계획 항목(대상이 후보 장치)을 그 배우가 그 박에 할 수 있는 값으로 바꾸거나 빈 박으로 옮기기
 *  - 'device'    : (1) 대상 G 에 닿는 받아들여진 항목 빼기·값 바꾸기(9단계) — 의심스러운 연결(공유 바퀴·그 배우가 맞추지 않은 바퀴)은 맨 앞에서 연결 값 바꾸기까지
 *  - 'insertTune': (2) 조정이 없는 G 바퀴에 조정 넣기(9단계)
 *  - 'wheelStart': (5) 멈춘 G 바퀴 가동(probeWheelStart 재사용 — 9단계)
 *  - 'link'      : (3a) 일관된 G 연결(그 배우가 맞춘 바퀴에 혼자 걸린 연결)의 연결 값 바꾸기
 *  - 'outside'   : (3b) G 밖 후보 장치(창 밖에 둔 장치·신호 없는 장치·엉뚱한 연결)의 설치·옮기기 칸·연결 값 바꾸기
 *  - 'insert'    : (4) 빠진 설치·연결·옮기기 넣기
 *  - 'move'      : (6) 후보 장치 항목을 교대 전 빈 박으로 옮기기(예산이 남을 때만)
 *  - 'bench'     : (7) 15단계 [V4] 그 역할 배우의 처음 작업대 장치(창에 닿을 수 있음)가 T 박 시작에 없고 계획이 그 장치를 설치·사용하지 않으면 교대 전 빈 박에 설치 넣기(맨 뒤)
 */
export type HandoverGroup = 'rejected' | 'device' | 'insertTune' | 'wheelStart' | 'link' | 'outside' | 'insert' | 'move' | 'bench';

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
  /** 교대 보존 검사에서 잃은(원래 성공) 또는 길을 건드리고도 성립시키지 못한(원래 실패 — 12단계 [L2] origOk = false) 다른 역할 교대 */
  breaks: RoleBreak | null;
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
  /** 10단계 [J2]: 이 후보의 무리(HandoverGroup — 시험 순서). 엔진은 늘 채운다(선택 필드는 UI 테스트 손 값 호환) */
  group?: HandoverGroup;
  /**
   * 10단계 [J2]: 원래 계획 항목(entryIndex)이 엔진에 거부됐으면 그 사유(그 박 보고서 — R-12.1 거부된 행동은 대기). group 'rejected' 의 그 항목 값 바꾸기·옮기기에만 있다
   * (캠 주기 불일치로 거부된 연결 때문에 시험하는 그 바퀴 조정 값 바꾸기·넣기는 group 'rejected' 지만 그 조정 자체는 거부되지 않았으므로 없음).
   * UI 문구 예: '2박 못 연결의 바퀴를 턱 바퀴로 바꾸기(지금 꼬리 바퀴 — 손이 닿지 않아 거부됨)'.
   */
  rejectedReason?: RejectReason | null;
  /** 11단계 [K7]: '고쳐짐'으로 확인된 후보가 편집 밖 항목을 새로 거부되게 만든 것(EditCheck.newlyRejected 와 같은 뜻). 없거나 시험 안 했으면 undefined·[] */
  newlyRejected?: NewReject[];
  /**
   * 14단계 [N2]: (i) 판정 없는 시험이 원래 진행과 합류하지 않고 교대 박 T 까지 가서 교대가 실패했을 때 그 교대에 얼마나 다가갔나(HandoverReach — 그 진행에서 읽음,
   * 예산을 쓰지 않음). 묶음 처방(blameHandoverPair)의 '진전' 셈에 쓴다. 시험하지 않았거나·성공했거나·합류했거나·편집 불성립이면 없음.
   */
  reach?: HandoverReach;
}

/**
 * 14단계 [N2] 교대에 다가간 정도(R-5.8 교대 장치 = 창에 닿는 자리 · 신호 연결 · 도는 바퀴, R-12.8 교대 판정 = 지정 서브포즈 장치 IoU):
 *  - links: 그 역할 자신의 후보 장치(후보 장치 C 가운데 그 역할을 쥔 배우의 처음 작업대 장치·사전 배치 장치) 하나의 사슬 고리 수 최댓값(0..3) — T 박 시작 상태에서
 *    (1) 그 장치의 칸이 그 부위 창에 그림자가 닿을 수 있는 칸(deviceWindowCells) (2) 래치가 아닌 신호(못·캠)가 걸림 (3) 그 신호의 동력 바퀴가 돎.
 *  - iou: T 박 교대 판정의 지정 서브포즈 장치 IoU 합(장치 마스크에 든 장치가 없으면 0).
 */
export interface HandoverReach {
  links: number;
  iou: number;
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
  /**
   * 10단계 [J2]: 그 교대를 맡을 수 있는 후보 장치(handoverCandidateDevices — G ∪ 창 밖·신호 없는 장치 중 계획·그 배우 작업대·사전 배치가 대는 것).
   * actuators = G 의 작동기 먼저, 그다음 level.tools 순. signals·wheels = T 박 시작에 그 작동기에 걸린 못·캠과 그 동력 바퀴(+ G 의 바퀴).
   * 엔진은 늘 채운다(선택 필드는 UI 테스트 손 값 호환).
   */
  candidateDevices?: BlameDevices;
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
  /** 11단계: culprit 편집 전체(handoverCandidateEdit). culprit 이 없으면 null(엔진은 늘 채운다 — 선택 필드는 손 값 호환) */
  edit?: PlanEditSpec | null;
  /**
   * 11단계 [K7]: culprit 이 편집 밖 항목을 새로 거부되게 만든 부작용 처방이면 그 행동들(박 순) — 부작용 없는 고쳐짐이 하나도 없을 때만 그런 culprit 을 고른다.
   * UI 꼬리 '(그러면 {b}박 {배우} {행동}이 거부됨)'. 없으면 [].
   */
  newlyRejected?: NewReject[];
  /** 11단계 보완 [K7′]: 지목 편집이 목표 박 뒤의 편집 밖 장치 행동을 원래 거부 → 받아들여짐으로 바꾸는 것(EditCheck.newlyAccepted 와 같은 뜻 — 고르는 순서와 무관한 밝힘). 없으면 [](엔진은 늘 채움) */
  newlyAccepted?: NewAccept[];
  /** 12단계 [L1] (b): 목표 박 뒤 새 거부(EditCheck.laterRejected 와 같은 뜻 — 꼬리 계산을 했을 때만). tailCut = 꼬리 스캔이 예산으로 멈춤 */
  laterRejected?: NewReject[];
  tailCut?: boolean;
  /** 14단계 [N2]: 원래 계획의 그 교대 다가감(HandoverReach — 진전 셈의 기준). 엔진은 늘 채운다(선택 필드는 손 값 호환) */
  reach?: HandoverReach;
  /**
   * 15단계 [V4] 계산 사실(예산 없음 — 원래 진행 T 박 시작 상태): 그 부위 창에 그림자가 닿을 수 있는 칸(deviceWindowCells — R-5.8)에 놓인 비고정 작동기(level.tools 순).
   * 비었으면 'T 박에 {부위} 창 안에 설치된 장치 없음'(UI 원인 줄 사실). 엔진은 늘 채운다(선택 필드는 손 값 호환).
   */
  windowDevices?: ToolId[];
  /**
   * 15단계 [V4] 계산 사실: 그 역할을 쥔 배우의 처음 작업대 작동기 가운데 그 부위 창에 닿을 수 있는데 T 박 시작에 무대에 없고 계획에 설치 항목도 T 전 사용 항목도 없는 것
   * (benchGaps — 후보 무리 (7) 'bench' 의 대상, level.tools 순). 엔진은 늘 채운다.
   */
  missingBench?: ToolId[];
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
  /** 11단계 [K3]: 동반 실패의 원래 처방들(BlameOptions.coFixes 와 같음) */
  coFixes?: readonly CoFix[];
  /** 12단계 [L6]: false 면 꼬리(동반 꼬리 stillFixable·K7′ 목표 뒤 새 받아들여짐·L1 (b) 목표 뒤 새 거부)를 계산하지 않는다 — 나중에 tailFacts 로 남은 예산에서. 기본 true */
  tails?: boolean;
}

/**
 * 교대 실패 반사실 지목(9단계 [H3], 안내 전용 — 판정 값·규칙을 바꾸지 않음): 교대 박 handoverBeat(T)에 실패한 그 역할 교대를
 * 성공시키는 계획 편집 하나를 찾는다.
 *
 *  - null: 역할·박이 범위 밖이거나(T > sim.reports.length 포함 — 패널은 실패 박까지의 보고서를 넘기므로 T ≤ 실패 박), 원래 진행에서
 *    T 박에 그 역할 교대 판정(HandoverCheck)이 없거나(거부·예약 없음) 성공했으면.
 *  - 대상 G = phaseFreeHandoverDevices(T)(H1 — 위상 무관 교대 장치: T 박 시작에 연결된 비고정 작동기 중 그 장치 바퀴 위상 0..주기−1 가정 장면까지
 *    보아 부위 창에 닿는 것) + 그 못·캠·동력 바퀴.
 *  - 10단계 [J2] 후보 장치 C = candidateDevices(handoverCandidateDevices — 정의·근거는 candidateDevicesOf 머리 주석): G ∪ {어떤 칸·자세로 그 부위 창에
 *    그림자가 닿을 수 있는(deviceWindowCells, R-2.3·R-2.4·R-5.8) 비고정 작동기 중 T 전 계획 항목이 설치·옮기기·연결 대상으로 삼았거나(거부된 항목 포함)
 *    그 역할을 쥔 배우의 처음 작업대에 있거나 사전 배치된 것}. 창 밖에 잘못 둔 장치·신호 없는 장치·엉뚱한 바퀴에 연결된 장치가 여기서 후보가 된다.
 *  - 후보(= candidates 배열 순서 = 시험 순서, HandoverCandidate.group). 순서의 원리 = '하기 쉬운 단일 실수'를 증거가 강한 것부터 —
 *    (0) 엔진이 거부한 행동(확실한 어긋남) → (1) 교대를 맡은 장치(G)를 건드린 행동(의심스러운 연결 — 공유 바퀴·그 배우가 맞추지 않은 바퀴 — 을 맨 앞에서
 *    연결 값까지) → (2) 빠뜨린 조정 → (5) 멈춘 바퀴 가동 → (3a) 일관된 G 연결 값 → (3b) 창 밖·신호 없는 후보 장치를 건드린 행동 → (4) 빠뜨린 설치·연결·옮기기 →
 *    (6) (예산이 남으면) 박 옮기기. (1)(2)(5) 는 9단계 순서 그대로라 9단계가 찾던 처방은 그대로 먼저 나온다. 각 무리 안은 박 내림차순(교대에 가까운 행동이
 *    교대 자세를 직접 정함), 같은 박이면 계획 순서. 실제 시험은 [(0),(1),(2)] → (5) → [(3a),(3b),(4)] → (6) 의 네 번으로 나눠, 앞에서 고쳐짐이 나오면 뒤는 만들지
 *    않거나 시험하지 않는다(candidates 에는 시험 단계에 이른 것만 들어 있다).
 *    (0) 'rejected' [J2]: T 전 유효 항목 중 그 박 보고서에서 거부된 것(R-12.1 — 대기로 처리됨) 가운데 대상이 C 에 닿는 것(설치·옮기기 = 그 작동기 ∈ C,
 *        연결 = 작동기 ∈ C 또는 그 역할을 쥔 배우의 연결·그 배우 처음 작업대의 못·캠, 바퀴 행동 = G·C 의 바퀴)이면서 G 에 닿거나 그 역할의 항목(own3 — 그 배우의
 *        장치·연결·사전 배치 장치; 다른 배우 작업대 장치의 항목은 그 배우 역할 교대의 몫이라 그 항목으로 따로 짚인다)인 것. 항목마다: 그 배우가 그 박 시작 상태에서
 *        할 수 있는 값으로 바꾸기(연결 = 아래 (a), 설치·옮기기 = (b) — G 장치면 창 밖 칸도, 조정 = 아래 (1) 순서 중 받아들여지는 값) → 같은 배우의
 *        교대 전 빈 박으로 옮기기(원래 박에서 가까운 순 최대 MOVE_SLOTS — 거부된 행동은 대기라 원래 진행 상태에서 합법성을 미리 확인). rejectedReason = 거부 사유.
 *        캠 주기 불일치(CAM_PERIOD_MISMATCH — R-5.5 캠 주기 = 바퀴 주기)로 거부된 연결은 어긋난 것이 바퀴 주기이므로, 연결 값보다 먼저 연결 박 전 그 바퀴의
 *        마지막 받아들여진 조정을 캠 주기로 바꾸는 값(위상 오름차순)을, 그런 조정이 없으면 연결 박 전 가장 늦은 합법 빈 칸에 캠 주기 조정 넣기를 시험한다.
 *    (1) 'device': 계획에서 받아들여진 유효 항목((박, 배우) 키의 마지막) 중 박 < T 이고 stop·start·tune·shift·install·attach 이며 대상이 G 에 닿는 것,
 *        박 내림차순(같은 박이면 계획 순서). 단 [J2] 의심스러운 연결 — G 장치를 건 연결인데 그 동력 바퀴가 T 박 시작에 G 밖 작동기도 돌리거나(공유 바퀴 —
 *        R-6.2 카운터 하나를 두 장치가 나눔: 그 바퀴 조정을 이 역할에 맞추면 다른 장치 박자가 바뀜) 그 역할을 쥔 배우가 T 전에 조정·가동한 바퀴가 아닌 것 — 을
 *        맨 앞에 두고 그 항목은 빼기 → 연결 값 바꾸기((a))까지 여기서 시험한다(그 밖의 G 연결 값 바꾸기는 (3a)). 항목마다: 빼기(noop 이면 시험 안 함) → 값 바꾸기 가정 시험
 *        - 조정: 주기 순서 = tunePeriodOrder(10단계 [J3] — 대상 역할 필수 박 집합의 최소 주기의 배수인 허용 주기 먼저, 무리마다 지금 주기 먼저, 그다음
 *          level.wheels[].allowedPeriods 순), 주기마다 위상 0..주기−1 오름차순(지금 값·그 박 시작 값 제외 — 그 박 시작 값으로 바꾸기는 빼기와 같음).
 *        - 설치·옮기기: 그 배우가 그 박 시작 상태에서 그 도구를 놓을(옮길) 수 있는 다른 칸(legalActions) — 지금 칸에서 가까운 순.
 *        - [J2](a) 연결: 그 배우가 그 박 시작 상태에서 실제로 할 수 있는(validateAction) 값 중 도구·동력원·작동기 1~2칸만 바꾼 것(최대 ATTACH_VARIANTS).
 *          쓸모 있는 값만 — 못·캠이면 작동기 ∈ C, 래치면 작동기 ∉ C(R-6.3 래치는 한 번만 발화해 역할 장치를 돌리지 못하고 C 장치에 걸면 그 신호 자리 R-5.5 를 막음).
 *          값 순서: 작동기 = C(G 먼저) → (래치) C 밖, 동력원 = 동력 바퀴 선호 순(그 역할을 쥔 배우가 T 전에 조정·가동한 바퀴 → G 바퀴 → 레벨 순, 단 T 박 시작에
 *          G 밖 작동기를 돌리는 바퀴는 맨 뒤 — R-6.2 박자는 그 바퀴의 조정·가동이 정하고 바퀴 하나는 카운터 하나), 도구 = 그 배우 그 박 작업대의 못·캠
 *          (그 역할 배우 처음 작업대 것 먼저). 칸 순서(맞는 칸은 두고 어긋난 칸부터): 연결 작동기가 C 이고 못·캠이면 동력원 → 도구 → 작동기, C 장치에 래치를
 *          걸었으면 도구 → 동력원 → 작동기, 작동기가 C 밖이면 작동기 → 동력원 → 도구. 바꾼 칸 수가 적은 것 먼저. change = { kind: 'attach', …, changed }.
 *    (2) 'insertTune' 넣기: G 의 바퀴 중 (1) 에 조정 항목이 없는 바퀴(T 전 조정을 빠뜨림) — T 전 가장 늦은 합법 빈 칸 최대 2곳(박 내림차순: 그 박에 항목이 없고
 *        무대에 있으며 손이 닿고 그 박 시작 상태에서 조정이 받아들여지는 배우 — 그 바퀴를 다룬 배우 먼저, 그다음 레벨 배우 순)에
 *        그 박 시작 상태의 주기·위상 0..주기−1(오름차순, 그 박 위상 제외) 조정 넣기. 10단계: 그 뒤 다른 허용 주기의 위상도(tunePeriodOrder — [J3] 역할 필수 박
 *        최소 주기의 배수 먼저 — 빠뜨린 조정이 주기 조정일 때). 같은 빈 칸의 값들은 J3 묶음.
 *    (3a) 'link' [J2]: (1) 에서 미룬 일관된 G 연결(그 배우가 맞춘 바퀴에 혼자 걸린 연결)의 연결 값 바꾸기((a)) — 한 칸만 바꾼 값만(일관된 연결의 두 칸이
 *         함께 틀린 단일 실수는 드물다).
 *    (3b) 'outside' [J2]: G 에 닿지 않지만 대상이 C 에 닿는 받아들여진 항목 중 그 역할의 항목(own3 — 그 역할을 쥔 배우의 장치·연결과 사전 배치 장치의 것; 다른 배우
 *        작업대 장치는 그 배우 역할의 교대 장치라 그 값이 틀렸으면 그 역할 교대가 따로 실패해 자기 항목으로 짚인다). 순서: 자리가 틀린 장치(T 박 시작 칸이 어느 자세로도
 *        창에 닿지 않는 칸 — R-5.8 D ∩ W 에 들 수 없으니 연결·박자보다 자리가 먼저)의 설치·옮기기 먼저, 그다음 나머지(각각 박 내림차순). 일관된 연결(작동기 ∈ C,
 *        그 배우가 맞춘 바퀴, 공유 아님)은 한 칸만 바꾼 값만. 설치·옮기기 = [J2](b) 칸 바꾸기 — 그 장치 그림자가 창에 닿을 수 있는 칸만(deviceWindowCells ∩
 *        그 배우가 놓을 수 있는 칸, 부위 정본 칸과 같은 열 먼저 — canonFirst, R-2.3 — 최대 CELL_VARIANTS), 연결 = (a). 빼기는 하지 않는다(창에 닿지 않는 장치·
 *        G 밖 연결을 빼서는 그 교대의 장치 마스크가 늘지 않음).
 *    (4) 'insert' [J2](c) 빠진 행동 넣기 — T 전 가장 늦은 합법 빈 칸(박 내림차순, 그 역할을 쥔 배우 먼저 → 레벨 배우 순) 최대 INSERT_SLOTS 곳:
 *        (4a) 빠진 설치: T 전 계획 항목(연결·옮기기)이 쓰는데 T 박 시작에 없는 C 장치 — 그 항목들의 첫 박 전 빈 칸에(그 도구를 가진 배우) 창에 닿는 칸
 *             (부위 정본 칸과 같은 열 먼저 — canonFirst, 최대 INSERT_CELLS)으로 설치. (4b) 빠진 연결: T 박 시작에 신호가 하나도 없는 C 장치 — 빈 칸에 그 배우 작업대의 못·캠
 *             (그 역할 배우 것 먼저)을 동력 바퀴 선호 순 바퀴에 걸어 연결(받아들여지는 것만, 최대 INSERT_OPTIONS). (4c) 빠진 옮기기: 사전 배치된 C 장치인데
 *             T 전 받아들여진 설치·옮기기가 없는 것 — 빈 칸에 창에 닿는 칸(정본 열 먼저 — canonFirst)으로 옮기기.
 *    (5) 'wheelStart' 멈춘 바퀴: T 박 시작에 멈춘 G 의 바퀴는 probeWheelStart(opts.wheelStart 재사용, 없으면 같은 예산으로 계산) 결과 — start → 그 칸에 가동 넣기,
 *        retune → 그 조정 값 바꾸기 + 그 칸에 가동 넣기(alsoStart). relinked(못·캠 옮겨 걸기)는 쓰지 않는다(교대 처방의 옮겨 걸기 갈래가 맡음).
 *    (6) 'move' [J2](d) 박 옮기기 — 앞 무리로 못 찾았을 때만(예산이 남을 때 — 시험마다 최대 비용을 미리 확인): G·C 에 닿는 받아들여진 항목(T 이상으로 밀린 것
 *        먼저 — 이른 박부터, 그다음 T 전 항목 박 내림차순)을 같은 배우의 교대 전 빈 박으로(원래 박에서 가까운 순, 같으면 늦은 박, 최대 MOVE_SLOTS).
 *        옮길 박의 합법성은 그 박 시작 상태로 미리 거른다 — 앞 박이면 원래 진행 상태 그대로라 정확히, 뒤 박이면 옮긴 행동의 효과와 무관한 거부(필수 박 충돌·잠금·퇴장·
 *        손 닿음)만(나머지는 진행으로 확인).
 *        change = { kind: 'move', toBeat } — 원래 박은 대기.
 *    (7) 'bench' 15단계 [V4] 빠진 작업대 장치 설치 — 앞 무리로 못 찾았을 때만(맨 뒤, 부작용 처방 fallback 보다는 앞): 그 역할을 쥔 배우의 처음 작업대 작동기(창에 닿을 수 있음)가
 *        하나도 T 박 시작에 무대에 없고, 계획에 그 장치의 설치 항목도 T 전 사용 항목도 없으면(benchGaps — 순수 빠뜨림) 그 역할 몫 첫 연결 박 앞 빈 칸에 창에 닿는 칸으로 설치 넣기.
 *        설치만으로는 신호가 없어 교대가 서지 않는 일이 많지만 다가감(links)이 늘어 묶음(N2)의 진전 편집이 된다. 결과 사실 windowDevices·missingBench 는 예산 없이 늘 채운다.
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
 *    10단계 [J1]: (iii)·(iv) 는 makeVerifier(probeWheelStart·phaseFixAt 와 같은 확인기)로 본다. 패널 실패 박 Fp = untilBeat 이하 원래 판정의 첫 실패 박.
 *    [J4] Fp 박의 같은 박 동반 실패(원래 판정에도 Fp 에 있던 같은 사유·역할·배우 실패 — 그 역할을 쥔 배우의 막차 놓침 제외, 그 패널의 다른 항목)는 (iii)·(iv) 에서
 *    새 실패로 세지 않는다 — 남으면 residual.coFailure = true 와 coFailures 로 알린다.
 *  - 첫 '고쳐짐' = culprit. 그 반사실을 T 뒤 untilBeat 까지 판정 진행으로 이어 가 처음 난 실패 = residual(예산이 모자라 멈추면 residualExhausted).
 *    10단계 [J3]: 같은 항목의 값 후보(같은 계획 항목의 조정 주기·위상·설치·옮기기 칸, 같은 빈 칸에 넣는 조정 위상)는 묶음 — 그 묶음에서 처음 고쳐진 값이 나오면
 *    묶음의 남은 값도 시험해 (1) 잔여 없음 > Fp 동반 실패뿐 > (2) 잔여 박이 가장 늦음 > (3) 먼저 시험 순으로 고른다. 잔여를 끝까지 보지 못한 값(예산 cut)이나
 *    예산·한도로 시험하지 못한 값이 나오면 거기서 멈추고 그때까지 확인한 것 중에서 고른다. 빼기·가동 넣기·박 옮기기는 묶음 없이 처음 고쳐진 것.
 *    [J2] 새 무리의 값 후보(연결 값·창에 닿는 칸, 같은 빈 칸에 넣는 연결·설치·옮기기)도 같은 묶음 규칙(묶음 열쇠 = 항목·빈 칸 + 행동 종류 + 무리).
 *    [J2] 모든 새 후보도 (i)~(iv)·J4 를 똑같이 거친다(tryCand) — 다른 교대를 잃거나 새 실패·의심 앞당김을 만드는 편집은 처방하지 않는다.
 *    X74(리허설 1, 7박 턱 조정 2·1): 주기 4(턱 최소 주기 4 의 배수)를 먼저 — 4·0 이 잔여 없이 고쳐 곧바로 culprit(2·0 은 10박 퇴장 뒤 큐 실패 잔여).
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
  return handoverImpl(level, plan, sim, roleId, handoverBeat, opts, null);
}

/**
 * 14단계 [N2] 묶음 2단계(blameHandoverPair 가 부름): 진전 편집 base 를 넣은 계획 gPlan·그 판정 없는 진행 gSim 에서 blameHandover 와 같은 규칙으로 후보를 만들고(생성),
 * 시험은 원래 계획·진행 기준으로 base + 후보 편집을 합친 편집에 한다(확인 기준 그대로 — (i)~(iv)·J4·K7·L1). keys = base 가 건드린 (박, 배우) — 그 항목의 후보는 만들지 않는다
 * (단일 편집과 같거나 base 를 되돌리는 편집). 멈춘 바퀴 가동(5)·박 옮기기(6) 무리는 시험하지 않는다(probeWheelStart 확인은 원래 진행 기준·박 옮기기는 마지막 수단 — 몫을 아낌).
 */
interface PairStage {
  base: PlanEdit;
  gPlan: Plan;
  gSim: BlameSim;
  keys: ReadonlySet<string>;
  /** 진전 편집마다 같은 것(원래 계획·진행 기준) — blameHandoverPair 호출 하나에서 나눠 씀 */
  cache: { verifier?: Verifier; sameOrigAt?: (n: number, s: SimState) => boolean; guard?: HandoverGuard; gpath?: GoalPath };
}

function handoverImpl(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  roleId: RoleId,
  handoverBeat: number,
  opts: HandoverBlameOptions | undefined,
  s2: PairStage | null,
): HandoverBlame | null {
  const ix = levelIndex(level);
  const T = handoverBeat;
  const reports = sim.reports;
  const states = sim.states;
  if (!ix.role.has(roleId) || !Number.isInteger(T) || T < 1 || T > level.totalBeats || T > reports.length || !states[T - 1]) return null;
  const idx = indexPlan(plan);
  // 15단계 [V1]: 묶음 2단계(s2)는 묶음 단계 눈금(PAIR_COST.scale) — 1단계(본 계산)는 그대로
  const meter = new Meter(opts?.budget, s2 ? PAIR_COST.scale : 1);
  const prevT = states[T - 1]!;
  // 15단계 보완: 묶음 2단계는 그 교대가 첫 편집(base)을 넣은 진행 gSim 에서 실패해야 한다(진전 편집 — 원래도 실패 · 되살리기 묶음 blameRestorePair — 원래는 성공, base 가 잃게 함)
  const hcT = (s2 ? s2.gSim.reports : reports)[T - 1]?.handovers.find((h) => h.roleId === roleId);
  if (!hcT || hcT.ok) return null;
  const actorId = level.actors.find((a) => prevT.actors[a.id]?.boundRole === roleId)?.id ?? hcT.actorId ?? null;
  const untilBeat = Math.max(T, Math.min(opts?.untilBeat ?? reports.length, reports.length, level.totalBeats));
  const maxSims = Math.max(0, Math.floor(opts?.maxSims ?? 24));
  const role0 = ix.role.get(roleId)!;

  // H2: 남은 예산으로 가장 짧은 판정 확인(교대 박 − 1 ..교대 박)도 못 하면 대상 장치 계산부터 하지 않는다(exhausted)
  if (opts?.budget && !meter.can(2 * (W_S + W_J))) {
    meter.miss();
    return { roleId, handoverBeat: T, actorId, devices: { ...EMPTY_DEVICES }, candidateDevices: { ...EMPTY_DEVICES }, candidates: [], culprit: null, handoverOk: false, residual: null, residualExhausted: false, sims: 0, judgedSims: 0, simBeats: 0, judgedBeats: 0, exhausted: true, coFailures: [], ...windowFacts(level, plan, prevT, roleId, T, actorId) };
  }
  /**
   * 14단계 [N2]: 후보 만들기(생성 — 아래 (0)~(6))는 gen 의 plan·sim 으로 한다 — 1단계(blameHandover)는 원래 계획·진행 그대로, 묶음 2단계는 진전 편집을 넣은 계획·판정 없는 진행.
   * 시험·확인(tryCand 이하)은 늘 원래 계획·진행(바깥 plan·sim·states) 기준이다.
   */
  const gen = (plan: Plan, sim: BlameSim) => {
  const states = sim.states;
  const reports = sim.reports;
  const prevT = states[T - 1]!;
  const devices = phaseFreeDevices(level, plan, prevT, roleId, T, meter);
  const gset = setsOf(devices);
  const role = ix.role.get(roleId)!;
  // [J2] 후보 장치 C(R, T)(candidateDevicesOf — G ∪ 창 밖·신호 없는 장치 중 계획·그 배우 작업대·사전 배치가 대는 것)
  const candDev = candidateDevicesOf(level, plan, prevT, roleId, T, devices, actorId);
  const cAct = new Set(candDev.actuators);
  const cWheels = new Set(candDev.wheels);
  const holderBench = new Set<ToolId>(actorId ? ix.actor.get(actorId)?.workbench ?? [] : []);
  const build = stepBuilder(plan, sim);
  const byBeatDesc = (x: { beat: number; entryIndex: number }, y: { beat: number; entryIndex: number }) => y.beat - x.beat || x.entryIndex - y.entryIndex;
  const base = build(1, T, (a) => touchesDevices(a, gset)).sort(byBeatDesc);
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
  const lastI = new Map<string, number>();
  plan.entries.forEach((e, i) => lastI.set(keyOf(e.beat, e.actor), i));
  const effective = (i: number): boolean => {
    const e = plan.entries[i];
    return !!e && !!e.action && Number.isInteger(e.beat) && e.beat >= 1 && lastI.get(keyOf(e.beat, e.actor)) === i;
  };
  const busy = (n: number, a: ActorId) => lastI.has(keyOf(n, a));
  /** 그 박 보고서에서 계획 항목의 판정: 받아들여짐 true · 거부 사유 · 보고서 없음 null */
  const verdict = (e: PlanEntry): true | RejectReason | null => {
    const r = reports[e.beat - 1]?.actions.find((x) => x.actorId === e.actor && !x.auto);
    if (!r) return null;
    return r.ok ? true : r.reason ?? 'BAD_ACTION';
  };
  /** 항목 박 시작 상태의 대상 값(BlameBefore) */
  const beforeOf = (e: { beat: number; action: Action }): BlameBefore => {
    const st = states[e.beat - 1]!;
    const wid = wheelTarget(e.action);
    if (wid !== null) {
      const w = st.wheels[wid];
      return { kind: 'wheel', wheel: wid, period: w?.period ?? 0, phase: w?.phase ?? 0, running: w?.running ?? false };
    }
    const a = e.action;
    const id = a.type === 'shift' ? a.actuator : a.type === 'install' ? a.tool : a.type === 'attach' ? a.actuator : '';
    const cur = st.actuators[id];
    return { kind: 'actuator', actuator: id, cell: cur ? { r: cur.cell.r, c: cur.cell.c } : null };
  };
  const stepOf = (i: number, action: Action = plan.entries[i]!.action): BlameStepCandidate => {
    const e = plan.entries[i]!;
    return { entryIndex: i, beat: e.beat, actor: e.actor, action, noop: false, tested: false, fixes: null, before: beforeOf(e) };
  };
  /**
   * [J2] 동력 바퀴 선호 순서(원리 — R-6.2: 신호의 박자는 동력 바퀴의 조정·가동이 정한다): 그 역할을 쥔 배우가 T 전에 받아들여진 조정·가동으로 맞춘 바퀴
   * (늦은 박부터 — 그 배우가 그 역할 장치를 돌리려고 준비한 바퀴) → G 의 바퀴 → level.wheels 순. 단 T 박 시작에 G 밖 작동기(다른 역할 장치 등)를 못·캠으로
   * 돌리고 있는 바퀴는 맨 뒤로 — 바퀴 하나는 카운터 하나라 그 바퀴에 이 역할 장치를 더 걸면 두 장치가 한 박자를 나눠 써야 한다(9단계 topGap 1 의 '엉뚱한 바퀴').
   */
  const wheelPref: SourceId[] = [];
  /** T 박 시작에 G 밖 작동기를 못·캠으로 돌리는 바퀴 */
  const busyWheels = new Set(Object.values(prevT.signals).filter((sg) => sg.type !== 'latch' && !gset.actuators.has(sg.actuatorId)).map((sg) => sg.sourceId));
  {
    const add = (w: SourceId) => {
      if (ix.wheel.has(w) && !busyWheels.has(w) && !wheelPref.includes(w)) wheelPref.push(w);
    };
    plan.entries
      .map((e, i) => ({ e, i }))
      .filter(({ e, i }) => effective(i) && e.beat < T && e.actor === actorId && (e.action.type === 'tune' || e.action.type === 'start') && verdict(e) === true)
      .sort((x, y) => y.e.beat - x.e.beat || x.i - y.i)
      .forEach(({ e }) => add((e.action as { wheel: SourceId }).wheel));
    for (const w of devices.wheels) add(w);
    for (const w of level.wheels) add(w.id);
    for (const w of level.wheels) if (!wheelPref.includes(w.id)) wheelPref.push(w.id);
  }
  /**
   * [J2] 항목이 후보 장치에 닿는가: 설치·옮기기 = 그 작동기 ∈ C, 연결 = 작동기 ∈ C 이거나 그 역할을 쥔 배우의 연결·그 배우 처음 작업대의 못·캠,
   * 바퀴 행동(조정·가동·정지) = G 바퀴·후보 장치의 동력 바퀴.
   */
  const related = (e: { actor: ActorId; action: Action }): boolean => {
    const a = e.action;
    switch (a?.type) {
      case 'install':
        return cAct.has(a.tool);
      case 'shift':
        return cAct.has(a.actuator);
      case 'attach':
        return cAct.has(a.actuator) || e.actor === actorId || holderBench.has(a.tool);
      case 'tune':
      case 'start':
      case 'stop':
        return gset.wheels.has(a.wheel) || cWheels.has(a.wheel);
      default:
        return false;
    }
  };
  /**
   * [J2](a) 연결 값 바꾸기 후보(그 배우가 그 박 시작 상태에서 실제로 할 수 있는 것만 — validateAction): 도구·동력원·작동기 중 1~2칸만 바꾼 값(최대 ATTACH_VARIANTS).
   *  - 쓸모 있는 값만: 못·캠이면 작동기 ∈ C(그 역할 교대를 맡을 장치), 래치면 작동기 ∉ C(R-6.3 래치는 한 번만 발화해 역할 장치를 돌리지 못하고, C 장치에 걸면
   *    그 장치의 신호 자리를 막는다 — R-5.5). 그 밖의 조합은 이 교대를 고칠 수 없어 시험하지 않는다.
   *  - 값 순서: 도구 = 지금 도구 → 그 배우 그 박 작업대의 못·캠(그 역할 배우 처음 작업대 것 먼저), 동력원 = 지금 → 동력 바퀴 선호 순(wheelPref),
   *    작동기 = 지금 → C(G 먼저) → (래치일 때) C 밖 작동기(레벨 순).
   *  - 칸 순서(원리 — 이미 맞는 칸은 두고 어긋난 칸을 먼저 바꾼다): 연결 작동기가 C 이고 못·캠이면 동력원 → 도구 → 작동기, C 장치에 래치를 걸었으면
   *    도구 → 동력원 → 작동기, 작동기가 C 밖이면 작동기 → 동력원 → 도구. 정렬: 바꾼 칸 수 → 바꾼 칸 순위 합 → 각 칸 값 순서.
   */
  const attachVariants = (c: { beat: number; actor: ActorId; action: Action }): Array<{ action: Action; change: HandoverChange }> => {
    const a = c.action;
    const st = states[c.beat - 1];
    if (a.type !== 'attach' || !st) return [];
    const isLatch = (t: ToolId) => ix.tool.get(t)?.type === 'latch';
    const wb = st.workbench[c.actor] ?? [];
    const sigTools = level.tools.filter((t) => (t.type === 'nail' || t.type === 'cam') && t.id !== a.tool && wb.includes(t.id)).map((t) => t.id);
    const tools = [a.tool, ...sigTools.filter((t) => holderBench.has(t)), ...sigTools.filter((t) => !holderBench.has(t))];
    const sources = [a.source, ...wheelPref.filter((w) => w !== a.source)];
    const others = level.tools.filter((t) => t.type === 'actuator' && t.id !== a.actuator && !cAct.has(t.id) && st.actuators[t.id]).map((t) => t.id);
    const acts = [a.actuator, ...candDev.actuators.filter((x) => x !== a.actuator && st.actuators[x]), ...others];
    const own = cAct.has(a.actuator);
    const rank = !own ? { actuator: 0, source: 1, tool: 2 } : isLatch(a.tool) ? { tool: 0, source: 1, actuator: 2 } : { source: 0, tool: 1, actuator: 2 };
    const out: Array<{ action: Action; change: HandoverChange; key: number[] }> = [];
    tools.forEach((tool, ti) =>
      sources.forEach((source, si) =>
        acts.forEach((actuator, ai) => {
          if (isLatch(tool) ? cAct.has(actuator) : !cAct.has(actuator)) return;
          const changed = (['tool', 'source', 'actuator'] as const).filter((f) => ({ tool, source, actuator })[f] !== a[f]);
          if (!changed.length || changed.length > 2) return;
          const action: Action = { type: 'attach', tool, source, actuator };
          if (!validateAction(level, st, c.actor, action, c.beat).ok) return;
          const idx = { tool: ti, source: si, actuator: ai };
          const order = (['tool', 'source', 'actuator'] as const).slice().sort((x, y) => rank[x] - rank[y]);
          out.push({
            action,
            change: { kind: 'attach', tool, source, actuator, changed: order.filter((f) => changed.includes(f)) },
            key: [changed.length, changed.reduce((sum, f) => sum + rank[f], 0), ...order.map((f) => idx[f])],
          });
        }),
      ),
    );
    out.sort((x, y) => {
      for (let k = 0; k < x.key.length; k++) if (x.key[k] !== y.key[k]) return x.key[k]! - y.key[k]!;
      return 0;
    });
    return out.slice(0, ATTACH_VARIANTS).map(({ action, change }) => ({ action, change }));
  };
  /** 부위 정본 칸(역할 소품 칸 — canonFirst 기준) */
  const canon: CellRef = ix.part.get(role.partId)?.cell ?? role.post;
  /**
   * [J2](b) 설치·옮기기 칸 바꾸기(그 배우가 그 박 시작 상태에서 놓을·옮길 수 있는 칸 — legalActions): 그 장치 그림자가 그 역할 창에 닿을 수 있는 칸
   * (deviceWindowCells)을 정본 열 먼저(canonFirst — R-2.3) 앞에, windowOnly 가 아니면 나머지 칸을 지금 칸에서 가까운 순으로 뒤에. 최대 CELL_VARIANTS 개.
   */
  const cellVariants = (c: { beat: number; actor: ActorId; action: Action }, windowOnly: boolean): Array<{ action: Action; change: HandoverChange }> => {
    const a = c.action;
    const st = states[c.beat - 1];
    if ((a.type !== 'install' && a.type !== 'shift') || !st) return [];
    const id = a.type === 'install' ? a.tool : a.actuator;
    const legal = legalActions(level, st, c.actor, c.beat)
      .filter((x): x is Extract<Action, { type: 'install' | 'shift' }> => x.type === a.type && (x.type === 'install' ? x.tool : x.actuator) === id)
      .map((x) => x.cell)
      .filter((x) => !(x.r === a.cell.r && x.c === a.cell.c));
    const win = deviceWindowCells(level, id, role.partId);
    const inWin = (x: CellRef) => win.some((w) => w.r === x.r && w.c === x.c);
    const cells = [...canonFirst(legal.filter(inWin), canon, a.cell), ...(windowOnly ? [] : nearFirst(legal.filter((x) => !inWin(x)), a.cell))];
    return cells
      .slice(0, CELL_VARIANTS)
      .map((cell) => ({ action: { ...a, cell }, change: a.type === 'install' ? { kind: 'install' as const, cell } : { kind: 'shift' as const, cell } }));
  };
  /** 같은 배우의 교대 전 빈 박(b' < T, 무대에 있음) — 원래 박에서 가까운 순(같으면 늦은 박 먼저), pre 통과만, 최대 MOVE_SLOTS 개 */
  const moveSlots = (e: PlanEntry, pre: (n: number) => boolean): number[] => {
    const out: number[] = [];
    const ds: number[] = [];
    for (let n = 1; n < T; n++) if (n !== e.beat && !busy(n, e.actor) && states[n - 1]?.actors[e.actor]?.cell) ds.push(n);
    ds.sort((x, y) => Math.abs(x - e.beat) - Math.abs(y - e.beat) || y - x);
    for (const n of ds) {
      if (out.length >= MOVE_SLOTS) break;
      if (pre(n)) out.push(n);
    }
    return out;
  };
  const cands: HandoverCandidate[] = [];
  const head: HandoverCandidate[] = [];
  /**
   * [J2] 그 역할의 항목인가: 그 역할을 쥔 배우의 장치·연결(처음 작업대 작동기 · 그 배우의 연결 · 그 배우 작업대 못·캠 — 그 역할을 넘기라고 준 도구, R-10 작업대)과
   * 사전 배치 장치(주인 없음). 다른 배우 작업대 장치·그 배우의 연결은 그 배우 역할의 교대 장치라, 그 값이 틀렸으면 그 역할 교대가 따로 실패해 자기 항목으로 짚인다 —
   * (0)·(3b) 에서 이 교대의 '단일 실수' 후보로 보지 않는다(G 에 닿는 항목은 (0)·(1) 에서 늘 본다). 그 장치를 빌리는 편집은 그 역할 교대를 깨뜨려 (ii) 에 걸린다.
   */
  const preIds = new Set(level.preinstalled.filter((q) => !q.fixed).map((q) => q.toolId));
  /** 14단계 [N2]: 그 역할 자신의 후보 장치(진전 셈 — HandoverReach.links): 후보 장치 C 가운데 그 역할을 쥔 배우의 처음 작업대 장치·사전 배치 장치 */
  const ownDevs = candDev.actuators.filter((id) => holderBench.has(id) || preIds.has(id));
  const own3 = (x: { actor: ActorId; action: Action }): boolean => {
    const a = x.action;
    if (a.type === 'install') return holderBench.has(a.tool) || preIds.has(a.tool);
    if (a.type === 'shift') return holderBench.has(a.actuator) || preIds.has(a.actuator);
    if (a.type === 'attach') return holderBench.has(a.actuator) || preIds.has(a.actuator) || x.actor === actorId || holderBench.has(a.tool);
    return x.actor === actorId;
  };
  // (0) 거부된 항목: 그 배우가 그 박에 할 수 있는 값으로 바꾸기 · 빈 박으로 옮기기(거부된 행동은 대기라 원래 진행 상태 그대로 — 옮길 박에서 합법성 미리 확인)
  {
    const rej = plan.entries
      .map((e, i) => ({ e, i }))
      .filter(({ e, i }) => effective(i) && e.beat < T && BLAME_KINDS.has(e.action.type) && related(e) && (own3(e) || touchesDevices(e.action, gset)) && states[e.beat - 1] && typeof verdict(e) === 'string')
      .sort((x, y) => y.e.beat - x.e.beat || x.i - y.i);
    for (const { e, i } of rej) {
      const reason = verdict(e) as RejectReason;
      const sc = stepOf(i);
      const st = states[e.beat - 1]!;
      const a = e.action;
      const vs =
        a.type === 'attach'
          ? attachVariants(e)
          : a.type === 'install' || a.type === 'shift'
            ? cellVariants(e, !gset.actuators.has(a.type === 'install' ? a.tool : a.actuator))
            : a.type === 'tune'
              ? valueVariants(level, states, sc, roleId).filter((v) => validateAction(level, st, e.actor, v.action, e.beat).ok)
              : [];
      // 캠 주기 불일치(R-5.5 캠 주기 = 바퀴 주기)로 거부된 연결: 어긋난 것은 그 바퀴 주기이므로 연결 박 전 그 바퀴의 마지막 받아들여진 조정을
      // 캠 주기로 바꾸는 값(위상 오름차순)을 연결 값 바꾸기보다 먼저 — 그런 조정이 없으면 연결 박 전 가장 늦은 합법 빈 칸에 캠 주기 조정을 넣는다
      if (a.type === 'attach' && reason === 'CAM_PERIOD_MISMATCH') {
        const cam = ix.tool.get(a.tool);
        const P = cam?.type === 'cam' ? cam.period : 0;
        const tn = plan.entries
          .map((x, j) => ({ x, j }))
          .filter(({ x, j }) => effective(j) && x.beat < e.beat && x.action.type === 'tune' && x.action.wheel === a.source && verdict(x) === true)
          .sort((u, v) => v.x.beat - u.x.beat || v.j - u.j)[0];
        if (P > 0 && tn) {
          const tsc = stepOf(tn.j);
          for (let p = 0; p < P; p++) {
            const action: Action = { type: 'tune', wheel: a.source, period: P, phase: p };
            if (validateAction(level, states[tn.x.beat - 1]!, tn.x.actor, action, tn.x.beat).ok)
              head.push(blank(tsc, { action, change: { kind: 'tune', period: P, phase: p }, group: 'rejected' }));
          }
        } else if (P > 0) {
          const w = ix.wheel.get(a.source);
          let k = 0;
          for (let n = e.beat - 1; n >= 1 && k < INSERT_SLOTS && w; n--) {
            const stn = states[n - 1];
            if (!stn) continue;
            for (const y of [...(actorId ? [actorId] : []), ...level.actors.map((q) => q.id).filter((q) => q !== actorId)]) {
              if (k >= INSERT_SLOTS) break;
              const cell = stn.actors[y]?.cell;
              if (!cell || busy(n, y) || chebyshev(cell, w.cell) > REACH) continue;
              const ws = stn.wheels[a.source]!;
              const opts = [...Array(P).keys()].map((p): Action => ({ type: 'tune', wheel: a.source, period: P, phase: p })).filter((x) => validateAction(level, stn, y, x, n).ok);
              if (!opts.length) continue;
              k++;
              const before: BlameBefore = { kind: 'wheel', wheel: a.source, period: ws.period, phase: ws.phase, running: ws.running };
              for (const action of opts)
                head.push(
                  blank(
                    { entryIndex: -1, beat: n, actor: y, action, noop: false, tested: false, fixes: null, before },
                    { inserted: true, change: { kind: 'tune', period: P, phase: (action as { phase: number }).phase }, group: 'rejected' },
                  ),
                );
            }
          }
        }
      }
      for (const v of vs) head.push(blank(sc, { action: v.action, change: v.change, group: 'rejected', rejectedReason: reason }));
      for (const n of moveSlots(e, (n) => validateAction(level, states[n - 1]!, e.actor, a, n).ok))
        head.push(blank(sc, { change: { kind: 'move', toBeat: n }, group: 'rejected', rejectedReason: reason }));
    }
  }
  // (1) G 에 닿는 받아들여진 항목: 빼기 → 값 바꾸기(조정·설치·옮기기 — 9단계).
  // [J2] 의심스러운 연결 먼저(1a): G 장치를 건 연결 중 동력 바퀴가 (가) T 박 시작에 G 밖 작동기(다른 역할 장치 등)도 못·캠으로 돌리고 있거나(공유 바퀴)
  // (나) 그 역할을 쥔 배우가 T 전에 조정·가동으로 맞춘 바퀴가 있는데 그 어느 것도 아닌 것 — 빼기 → 연결 값 바꾸기([J2](a))를 맨 앞에서 시험한다.
  // 근거(R-6.2·R-6.3): 바퀴 하나는 카운터 하나 — 공유 바퀴의 조정·가동을 이 역할에 맞추면 다른 장치의 박자가 함께 바뀌고(9단계 검토관 topGap 1: 해법 A 2박 못을
  // 날개 바퀴에 → 날개 바퀴 조정을 바꾸면 8박 턱은 되지만 날개 박자를 잃음), 그 배우가 맞춘 바퀴와 다른 바퀴에 건 연결은 그 배우 자신의 조정과 어긋난다.
  // 그 밖의 G 연결(그 배우가 맞춘 바퀴에 혼자 걸린 연결)의 값 바꾸기는 9단계 후보·멈춘 바퀴 가동 뒤(3)로 미룬다 — 일관된 연결은 마지막에 의심한다.
  const shared = new Set(devices.wheels.filter((w) => busyWheels.has(w)));
  const prepared = new Set(
    plan.entries
      .filter((e, i) => effective(i) && e.beat < T && e.actor === actorId && (e.action.type === 'tune' || e.action.type === 'start') && verdict(e) === true)
      .map((e) => (e.action as { wheel: SourceId }).wheel),
  );
  const suspectLink = (c: BlameStepCandidate) => c.action.type === 'attach' && (shared.has(c.action.source) || (prepared.size > 0 && !prepared.has(c.action.source)));
  const laterLinks: HandoverCandidate[] = [];
  for (const c of [...base.filter(suspectLink), ...base.filter((x) => !suspectLink(x))]) {
    head.push(blank(c, { removed: true, fixes: c.noop ? false : null, group: 'device' }));
    for (const v of valueVariants(level, states, c, roleId)) head.push(blank(c, { noop: false, action: v.action, change: v.change, group: 'device' }));
    // 일관된 연결(3a)은 한 칸만 바꾼 값만 — 그 배우가 맞춘 바퀴에 혼자 걸린 연결의 두 칸이 함께 틀린 '단일 실수'는 드물다
    const av = attachVariants(c)
      .filter((v) => suspectLink(c) || (v.change.kind === 'attach' && v.change.changed.length === 1))
      .map((v) => blank(c, { noop: false, action: v.action, change: v.change, group: suspectLink(c) ? 'device' : 'link' }));
    if (suspectLink(c)) head.push(...av);
    else laterLinks.push(...av);
  }
  // (2) 넣기: T 전 조정이 없는 대상 바퀴
  {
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
          if (!cell || busy(n, ac.id) || chebyshev(cell, w.cell) > REACH) continue;
          if (!validateAction(level, st, ac.id, { type: 'tune', wheel: w.id, period: ws.period, phase: (ws.phase + 1) % ws.period }, n).ok) continue;
          k++;
          const before: BlameBefore = { kind: 'wheel', wheel: w.id, period: ws.period, phase: ws.phase, running: ws.running };
          // 10단계 [J3·J2]: 지금 주기의 다른 위상(9단계) 뒤에 다른 허용 주기의 위상도(tunePeriodOrder — 그 역할 필수 박 최소 주기의 배수 먼저) — 빠뜨린 조정이 주기 조정일 때
          for (const P of tunePeriodOrder(level, w.id, ws.period, roleId))
            for (let p = 0; p < P; p++) {
              if (P === ws.period && p === ws.phase) continue;
              const action: Action = { type: 'tune', wheel: w.id, period: P, phase: p };
              if (P !== ws.period && !validateAction(level, st, ac.id, action, n).ok) continue;
              head.push(
                blank({ entryIndex: -1, beat: n, actor: ac.id, action, noop: false, tested: false, fixes: null, before }, { inserted: true, change: { kind: 'tune', period: P, phase: p }, group: 'insertTune' }),
              );
            }
        }
      }
    }
  }
  // (3) G 밖 후보 장치에 닿는 받아들여진 그 역할 항목(own3): 설치·옮기기 칸을 창에 닿는 칸으로([J2](b)) · 연결 값 바꾸기([J2](a)).
  // 순서: 자리가 틀린 장치(T 박 시작 칸이 어느 자세로도 창에 닿지 않는 칸 — deviceWindowCells 밖: R-5.8 D ∩ W 에 들 수 없으니 연결·박자보다 자리가 먼저)의 설치·옮기기 먼저,
  // 그다음 나머지(각각 박 내림차순). 일관된 연결(작동기 ∈ C, 그 배우가 맞춘 바퀴, 공유 아님)은 한 칸만 바꾼 값만.
  const offWindow = (id: ToolId): boolean => {
    const at = prevT.actuators[id];
    return !!at && !deviceWindowCells(level, id, role.partId).some((w) => w.r === at.cell.r && w.c === at.cell.c);
  };
  const posFirst = (x: BlameStepCandidate): number => ((x.action.type === 'install' && offWindow(x.action.tool)) || (x.action.type === 'shift' && offWindow(x.action.actuator)) ? 0 : 1);
  const tail: HandoverCandidate[] = [...laterLinks];
  for (const c of build(1, T, (a) => !touchesDevices(a, gset))
    .filter((x) => related(x) && own3(x))
    .sort((x, y) => posFirst(x) - posFirst(y) || byBeatDesc(x, y))) {
    const a = c.action;
    const consistent = a.type === 'attach' && cAct.has(a.actuator) && !busyWheels.has(a.source) && (prepared.size === 0 || prepared.has(a.source));
    const vs = a.type === 'attach' ? attachVariants(c).filter((v) => !consistent || (v.change.kind === 'attach' && v.change.changed.length === 1)) : a.type === 'install' || a.type === 'shift' ? cellVariants(c, true) : [];
    // 11단계(O-47): 창에 닿는 칸에 있던 장치를 창 밖 칸으로 옮긴 옮기기는 빼기를 먼저 — 빼면 장치가 창에 닿는 자리에 남아 장치 마스크 D ∩ W 에 다시 들 수 있다
    // (R-5.8). 이것이 없으면 '그 앞 옮기기를 뒤 박으로 밀어 이 옮기기가 거부되게 하기' 같은 우회 처방(K7 부작용)만 남는다(X40·X52·M-r1-82001).
    if (a.type === 'shift') {
      const from = states[c.beat - 1]?.actuators[a.actuator]?.cell;
      const win = deviceWindowCells(level, a.actuator, role.partId);
      const inW = (x: CellRef) => win.some((w) => w.r === x.r && w.c === x.c);
      if (from && inW(from) && !inW(a.cell)) tail.push(blank(c, { removed: true, group: 'outside' }));
    }
    for (const v of vs) tail.push(blank(c, { noop: false, action: v.action, change: v.change, group: 'outside' }));
  }
  /** (7) 15단계 [V4] 빠진 작업대 장치 설치 넣기(맨 뒤 무리 — 아래 (4) 블록 끝에서 만든다) */
  const bench: HandoverCandidate[] = [];
  // (4) 빠진 행동 넣기([J2](c)) — 교대 전 가장 늦은 합법 빈 칸(박 내림차순, 그 역할을 쥔 배우 먼저 → 레벨 배우 순) 최대 INSERT_SLOTS 곳
  {
    const actorOrder = [...(actorId ? [actorId] : []), ...level.actors.map((a) => a.id).filter((a) => a !== actorId)];
    const nearPart = (cells: CellRef[]) => canonFirst(cells, canon, null);
    const slotsFor = (hi: number, each: (n: number, y: ActorId, st: SimState) => HandoverCandidate[], slots = INSERT_SLOTS): HandoverCandidate[] => {
      const out: HandoverCandidate[] = [];
      let k = 0;
      for (let n = hi - 1; n >= 1 && k < slots; n--) {
        const st = states[n - 1];
        if (!st) continue;
        for (const y of actorOrder) {
          if (k >= slots) break;
          if (busy(n, y) || !st.actors[y]?.cell) continue;
          const got = each(n, y, st);
          if (!got.length) continue;
          k++;
          out.push(...got);
        }
      }
      return out;
    };
    // (4a) 빠진 설치: T 전 계획 항목(연결·옮기기)이 쓰는데 T 박 시작에 없는 후보 장치 — 그 항목들 첫 박 전 빈 칸에 창에 닿는 칸(부위 정본 칸 가까운 순)으로 설치
    for (const id of candDev.actuators) {
      if (prevT.actuators[id]) continue;
      const refs = plan.entries.filter((e, i) => effective(i) && e.beat < T && ((e.action.type === 'attach' && e.action.actuator === id) || (e.action.type === 'shift' && e.action.actuator === id)));
      if (!refs.length) continue;
      const f = Math.min(...refs.map((e) => e.beat));
      const win = deviceWindowCells(level, id, role.partId);
      tail.push(
        ...slotsFor(f, (n, y, st) => {
          if (!(st.workbench[y] ?? []).includes(id)) return [];
          const cells = legalActions(level, st, y, n)
            .filter((x): x is Extract<Action, { type: 'install' }> => x.type === 'install' && x.tool === id)
            .map((x) => x.cell)
            .filter((x) => win.some((w) => w.r === x.r && w.c === x.c));
          return nearPart(cells)
            .slice(0, INSERT_CELLS)
            .map((cell) =>
              blank(
                { entryIndex: -1, beat: n, actor: y, action: { type: 'install', tool: id, cell }, noop: false, tested: false, fixes: null, before: { kind: 'actuator', actuator: id, cell: null } },
                { inserted: true, change: { kind: 'install', cell }, group: 'insert' },
              ),
            );
        }),
      );
    }
    // (4b) 빠진 연결: T 박 시작에 신호가 하나도 없는 후보 장치 — 교대 전 빈 칸에 못·캠 연결(도구 = 그 배우 그 박 작업대의 못·캠, 그 역할 배우 것 먼저 · 동력원 wheelPref 순)
    for (const id of candDev.actuators) {
      const cur = prevT.actuators[id];
      if (!cur || cur.fixed || Object.values(prevT.signals).some((s) => s.actuatorId === id)) continue;
      tail.push(
        ...slotsFor(T, (n, y, st) => {
          if (!st.actuators[id]) return [];
          const wb = st.workbench[y] ?? [];
          const sig = level.tools.filter((t) => (t.type === 'nail' || t.type === 'cam') && wb.includes(t.id)).map((t) => t.id);
          const tools = [...sig.filter((t) => holderBench.has(t)), ...sig.filter((t) => !holderBench.has(t))];
          const out: HandoverCandidate[] = [];
          for (const tool of tools)
            for (const source of wheelPref) {
              if (out.length >= INSERT_OPTIONS) break;
              const action: Action = { type: 'attach', tool, source, actuator: id };
              if (!validateAction(level, st, y, action, n).ok) continue;
              out.push(
                blank(
                  { entryIndex: -1, beat: n, actor: y, action, noop: false, tested: false, fixes: null, before: { kind: 'actuator', actuator: id, cell: { r: st.actuators[id]!.cell.r, c: st.actuators[id]!.cell.c } } },
                  { inserted: true, change: { kind: 'attach', tool, source, actuator: id, changed: [] }, group: 'insert' },
                ),
              );
            }
          return out;
        }),
      );
    }
    // (4c) 빠진 옮기기: 사전 배치된 후보 장치인데 T 전 받아들여진 설치·옮기기 항목이 없는 것 — 교대 전 빈 칸에 창에 닿는 칸(지금 칸 가까운 순)으로 옮기기
    for (const id of candDev.actuators) {
      const cur = prevT.actuators[id];
      if (!cur || cur.fixed || !cur.preinstalled) continue;
      if (plan.entries.some((e, i) => effective(i) && e.beat < T && ((e.action.type === 'shift' && e.action.actuator === id) || (e.action.type === 'install' && e.action.tool === id)) && verdict(e) === true)) continue;
      const win = deviceWindowCells(level, id, role.partId);
      tail.push(
        ...slotsFor(T, (n, y, st) => {
          const here = st.actuators[id];
          if (!here) return [];
          const cells = legalActions(level, st, y, n)
            .filter((x): x is Extract<Action, { type: 'shift' }> => x.type === 'shift' && x.actuator === id)
            .map((x) => x.cell)
            .filter((x) => win.some((w) => w.r === x.r && w.c === x.c));
          return canonFirst(cells, canon, here.cell)
            .slice(0, INSERT_CELLS)
            .map((cell) =>
              blank(
                { entryIndex: -1, beat: n, actor: y, action: { type: 'shift', actuator: id, cell }, noop: false, tested: false, fixes: null, before: { kind: 'actuator', actuator: id, cell: { r: here.cell.r, c: here.cell.c } } },
                { inserted: true, change: { kind: 'shift', cell }, group: 'insert' },
              ),
            );
        }),
      );
    }
    /**
     * (7) 15단계 [V4] 'bench' 빠진 작업대 장치 설치 — 앞 무리 (0)~(6) 으로 못 찾았을 때만(맨 뒤 — 앞 무리가 찾던 지목·순서는 그대로): 그 역할을 쥔 배우의 처음 작업대 작동기
     * 가운데 그 부위 창에 그림자가 닿을 수 있는 것(후보 장치 C 의 3) 갈래 — deviceWindowCells)이 T 박 시작에 무대에 없고, 계획 어디에도 그 장치의 설치 항목이 없으며, T 전 계획
     * 항목(연결·옮기기)이 그 장치를 쓰지도 않는 것((4a)·(0)·(6) 이 맡지 않는 순수 빠뜨림 — benchGaps — 그 역할 몫 작업대 장치가 하나라도 무대에 있으면 없음). 그 역할 몫 첫 연결
     * (T 전 own3 못·캠 연결) 박 앞의 가장 늦은 합법 빈 칸(그런 연결이 없거나 그 앞에 빈 칸이 없으면 T 앞 — (4a) 와 같은 slotsFor: 그 배우 먼저 → 레벨 배우 순, 최대 INSERT_SLOTS 곳,
     * 그 박에 그 장치를 작업대에 가진 배우)에 창에 닿는 칸(부위 정본 칸과 같은 열 먼저 — canonFirst, 최대 INSERT_CELLS)으로 설치를 넣는다. 무리 크기가 구성으로 묶여 있어
     * (장치 수 × INSERT_SLOTS × INSERT_CELLS — 종합 무대 ≤ 18) 시험 수 상한 maxSims 밖이다(예산만 본다) — 상한에 걸려 앞 무리의 '다 봄'이 '확인하지 못함'으로 바뀌지 않게.
     * 근거(R-5.8·R-10): 교대 장치는 '창에 닿는 자리 · 신호 · 도는 바퀴'의 사슬이고, 그 역할 몫으로 준 작업대 장치를 놓지 않으면 사슬의 첫 고리가 없다. 그 장치에 걸 연결을 다른 장치에
     * 건 꼴(검토관 O2_*)은 설치만으로는 신호가 없어 교대가 서지 않지만, 다가감(HandoverReach.links 0 → 1)이 늘어 묶음(N2)의 진전 편집이 되고 그 위에서 둘째 편집(그 연결의 작동기
     * 바꾸기)이 찾아진다. 설치만으로 교대가 서면(그 장치에 이미 신호를 걸 연결이 뒤 박에 있는 등) 단일 처방이다.
     */
    // 넣을 박의 위 한계: 그 역할 몫 연결(그 배우의 연결·그 배우 처음 작업대 못·캠 연결 — own3) 가운데 T 전 첫 박 — 그 앞에 놓아야 둘째 편집(그 연결의 작동기를 이 장치로
    // 바꾸기)이 성립한다(연결은 그 박 시작에 무대에 있는 작동기에만 걸림 — R-5.5). 그런 연결이 없거나 그 앞에 빈 칸이 없으면 T 앞.
    const ownLinks = plan.entries.filter((e, i) => effective(i) && e.beat < T && e.action.type === 'attach' && ix.tool.get(e.action.tool)?.type !== 'latch' && own3(e)).map((e) => e.beat);
    const fB = ownLinks.length ? Math.min(...ownLinks) : T;
    for (const id of benchGaps(level, plan, prevT, roleId, T, actorId, candDev.actuators)) {
      const win = deviceWindowCells(level, id, role.partId);
      const each = (n: number, y: ActorId, st: SimState): HandoverCandidate[] => {
        if (!(st.workbench[y] ?? []).includes(id)) return [];
        const cells = legalActions(level, st, y, n)
          .filter((x): x is Extract<Action, { type: 'install' }> => x.type === 'install' && x.tool === id)
          .map((x) => x.cell)
          .filter((x) => win.some((w) => w.r === x.r && w.c === x.c));
        return nearPart(cells)
          .slice(0, INSERT_CELLS)
          .map((cell) =>
            blank(
              { entryIndex: -1, beat: n, actor: y, action: { type: 'install', tool: id, cell }, noop: false, tested: false, fixes: null, before: { kind: 'actuator', actuator: id, cell: null } },
              { inserted: true, change: { kind: 'install', cell }, group: 'bench' },
            ),
          );
      };
      const got = slotsFor(fB, each);
      bench.push(...(got.length || fB >= T ? got : slotsFor(T, each)));
    }
  }
  cands.push(...head);
  // (5) 멈춘 대상 바퀴: probeWheelStart 결과 재사용 — 필요할 때(앞 후보로 못 찾았을 때) 계산
  const stopped = level.wheels.filter((w) => gset.wheels.has(w.id) && prevT.wheels[w.id] && !prevT.wheels[w.id]!.running).map((w) => w.id);
  /**
   * (6) [J2](d) 박 옮기기(예산이 남을 때만 — 앞 무리로 못 찾았을 때): G·후보 장치에 닿는 받아들여진 항목을 같은 배우의 교대 전 빈 박으로.
   * 항목 순서: 교대 박 뒤로 밀린 것(T 이상, 이른 박부터 — 너무 늦어 교대를 돕지 못함) → 교대 전 항목(박 내림차순). 옮길 박은 원래 박에서 가까운 순.
   */
  const moveCands = (): HandoverCandidate[] => {
    const out: HandoverCandidate[] = [];
    const ents = plan.entries
      .map((e, i) => ({ e, i }))
      .filter(({ e, i }) => effective(i) && e.beat <= untilBeat && BLAME_KINDS.has(e.action.type) && (touchesDevices(e.action, gset) || related(e)) && verdict(e) === true)
      .sort((x, y) => (x.e.beat >= T ? 0 : 1) - (y.e.beat >= T ? 0 : 1) || (x.e.beat >= T ? x.e.beat - y.e.beat : y.e.beat - x.e.beat) || x.i - y.i);
    // 원래 박보다 앞 박으로 옮기면 그 박 시작 상태는 원래 진행과 같다 — 합법성을 미리 확인. 뒤 박은 옮긴 행동이 아직 안 된 상태라 정확히 알 수 없어
    // 그 행동의 효과와 무관한 거부(필수 박 충돌·잠금·퇴장 — 배우 상태, 손 닿음 — 장치 행동은 배우 자리를 바꾸지 않음)만 미리 거른다(나머지는 진행으로 확인)
    const MOVE_STATIC: ReadonlySet<string> = new Set(['REQUIRED_BEAT_CONFLICT', 'LOCKED', 'EXITED', 'OUT_OF_REACH']);
    const movable = (e: PlanEntry, n: number): boolean => {
      const v = validateAction(level, states[n - 1]!, e.actor, e.action, n);
      return v.ok || (n > e.beat && !MOVE_STATIC.has(v.reason ?? ''));
    };
    for (const { e, i } of ents) {
      if (!states[e.beat - 1]) continue;
      for (const n of moveSlots(e, (n) => movable(e, n)))
        out.push(blank(stepOf(i), { change: { kind: 'move', toBeat: n }, group: 'move' }));
    }
    return out;
  };
  return { devices, candDev, cands, head, tail, bench, stopped, moveCands, blank, ownDevs };
  };
  const { devices, candDev, cands, head, tail, bench, stopped, moveCands, blank, ownDevs } = gen(s2 ? s2.gPlan : plan, s2 ? s2.gSim : sim);
  if (s2) {
    // 묶음 2단계: base 가 건드린 항목의 후보는 빼고(단일 편집·되돌리기) 시험 목록을 다시 짠다
    const keep = (c: HandoverCandidate) => !s2.keys.has(keyOf(c.beat, c.actor)) && c.change?.kind !== 'move';
    const h2 = head.filter(keep);
    const t2 = tail.filter(keep);
    const b2 = bench.filter(keep);
    head.splice(0, head.length, ...h2);
    tail.splice(0, tail.length, ...t2);
    bench.splice(0, bench.length, ...b2);
    cands.splice(0, cands.length, ...h2);
  }

  // 14단계 [N2] 묶음 2단계: 확인기·원래 진행 열쇠·교대 보존 검사·목표 길은 원래 계획·진행 기준이라 진전 편집마다 같다 — 한 번 만들어 나눠 씀(시간·장면 예산 절약, 결정적)
  const verifier = s2 ? (s2.cache.verifier ??= makeVerifier(level, sim, idx, untilBeat)) : makeVerifier(level, sim, idx, untilBeat);
  /** 이 지목의 대상 실패 = 그 역할을 쥔 배우의 막차 놓침(패널 박에 다시 나면 동반 실패가 아니라 잔여) */
  const own: OwnFail = (f) => f.reason === 'MISSED_BUS' && !!actorId && f.actorId === actorId;
  const sameOrigAt = s2 ? (s2.cache.sameOrigAt ??= origSame(states)) : origSame(states);
  let guard: HandoverGuard | null = null;
  const guardOf = () => (guard ??= s2 ? (s2.cache.guard ??= handoverGuard(level, plan, sim, idx, meter)) : handoverGuard(level, plan, sim, idx, meter));
  // [J2](d) 박 옮기기: 원래 (박, 배우) 항목을 빼고 같은 배우의 toBeat 박에 같은 행동 — handoverCandidateEdit
  // 14단계 [N2] 묶음 2단계: 진전 편집 base 와 합친 편집(키가 겹치지 않음 — 겹치는 후보는 만들지 않았다)
  const editOf = (c: HandoverCandidate): PlanEdit => (s2 ? mergeEdits(s2.base, handoverCandidateEdit(c)) : handoverCandidateEdit(c));
  let sims = 0;
  let judgedSims = 0;
  let simBeats = 0;
  let judgedBeats = 0;
  let exhausted = false;
  let culprit: HandoverCandidate | null = null;
  let residual: HandoverResidual | null = null;
  let residualExhausted = false;
  let coFailures: CoFailure[] = [];
  /** 11단계 보완 [K7′]·12단계 [L6]: probeWheelStart 확인을 그대로 쓴 후보와 그 확인(같은 편집·같은 목표 박 — 꼬리를 이미 셌으면 다시 세지 않음) */
  let reusedStart: HandoverCandidate | null = null;
  let reusedCheck: EditCheck | null = null;
  /** 12단계 [L1] (a): 지목의 목표 박 이하 길 밖 새 받아들여짐(beforeGoal) */
  let pickedAcc: NewAccept[] = [];
  /** 11단계 [K7]·12단계 [L1] (a): 부작용(편집 밖 항목 독립 새 거부 · 길 밖 새 받아들여짐)이 있는 첫 고쳐짐 — 부작용 없는 고쳐짐이 없으면 culprit */
  let fallback: { c: HandoverCandidate; v: Pick<VerifyRun, 'residual' | 'cut' | 'coFailures' | 'newlyRejected' | 'newlyAccepted'> } | null = null;
  // 12단계 [L1] (a): 교대 목표의 길
  const gpath = s2 ? (s2.cache.gpath ??= handoverPath(level, plan, sim, roleId, T)) : handoverPath(level, plan, sim, roleId, T);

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
        if (sameOrigAt(n, s)) return null; // 원래 진행과 합류 → T 에서 원래처럼 실패
      }
      state = s;
    }
    return null;
  };
  /**
   * 후보 하나 시험: (i) → (ii) → (iii)·(iv)(makeVerifier — 편집 첫 박..T 새 실패 없음, T 뒤 Fp 까지 첫 새 실패가 의심을 늘린 의심 한도 실패가 아님).
   * 'fixed' 면 c.fixes = true·c.residual·c.residualCut 을 채운다. 'skip' = 한도·예산으로 시험하지 못함.
   */
  const tryCand = (c: HandoverCandidate, capped = true): { check: VerifyRun } | 'no' | 'skip' => {
    const e = editOf(c);
    const b = editFirst(e);
    // 15단계 [V4]: (7) 'bench' 무리는 크기가 구성으로 묶여 있어(장치 수 × 빈 칸 INSERT_SLOTS × 칸 INSERT_CELLS) 시험 수 상한(maxSims) 밖 — 예산만 본다
    if (capped && sims >= maxSims) {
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
      // 14단계 [N2]: 원래 진행과 합류하지 않고 T 까지 간 실패 — 그 교대에 얼마나 다가갔나(진전 셈, 계산이 이미 한 진행에서 읽음 — 예산 없음)
      if (trace.length === T - b + 1) c.reach = reachOf(level, role0.partId, ownDevs, T - b >= 1 ? trace[T - b - 1]!.state : states[b - 1]!, trace[T - b]!.report.handovers.find((x) => x.roleId === roleId));
      return 'no';
    }
    // 11단계 [K3]·[K4]: (b) 도 — 원래 실패하던 다른 교대의 길(장치·바퀴 박자)을 건드리면 그 교대도 성립해야 함
    // 15단계 [V1]: 묶음 2단계는 교대 보존 검사 한 번의 고정 비용(PAIR_COST.guard)을 센다(그 진행 박은 검사가 눈금으로 셈) — 남은 몫으로 못 하면 시험하지 않음(한도를 넘겨 쓰지 않음)
    if (s2) {
      if (!meter.can(0, PAIR_COST.guard)) {
        meter.miss();
        c.fixes = null;
        exhausted = true;
        return 'skip';
      }
      meter.spendFixed(PAIR_COST.guard);
    }
    const g = guardOf().check(e, meter, { exclude: roleId, pre: trace });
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
    const v = verifier.run(e, T, meter, own, onPathOf(level, sim, gpath, e));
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
    c.newlyRejected = v.newlyRejected;
    return { check: v };
  };
  /**
   * [J3] 같은 항목 묶음 열쇠: 같은 (계획 항목 | 넣는 빈 칸)의 값 후보(조정 주기·위상, 설치·옮기기 칸)는 한 묶음 — 그 가운데 '고쳐짐'인 것을
   * 잔여 없음 > Fp 동반 실패뿐 > 잔여 박이 가장 늦음 > 먼저 시험 순으로 고른다. 빼기·가동 넣기(alsoStart 포함)는 묶음 없이 처음 고쳐진 것.
   */
  const itemKey = (c: HandoverCandidate): string | null =>
    !c.removed && c.change && c.change.kind !== 'start' && c.change.kind !== 'move' && !c.alsoStart
      ? `${c.inserted ? `ins:${c.action.type}` : c.entryIndex}|${c.beat}|${c.actor}|${c.group ?? ''}`
      : null;
  /** 지목을 고르는 시험 루프(시험 순서 = list 순서). 고른 것이 있으면 culprit·residual·동반 실패를 채움 */
  const runList = (list: readonly HandoverCandidate[], capped = true): void => {
    let best: { c: HandoverCandidate; v: VerifyRun } | null = null;
    for (const c of list) {
      if (best && itemKey(c) !== itemKey(best.c)) break; // 그 항목의 값은 다 봄
      if (c.fixes === false && c.noop) continue;
      const r = tryCand(c, capped);
      if (r === 'skip') {
        if (best) break; // 예산·한도 — 지금까지 확인한 것 중에서 고름(확인하지 못한 '잔여 없음'은 단정하지 않음)
        continue;
      }
      if (r === 'no') continue;
      const v = r.check;
      if (sideEffect(v.newlyRejected, v.newlyAccepted)) {
        // 11단계 [K7]·12단계 [L1] (a): 편집 밖 항목을 새로 거부되게(딸린 거부 제외) 또는 길 밖 행동을 받아들여지게 만들어 고친 편집 — 다른 고쳐짐이 없을 때만(모든 무리를 다 본 뒤) 고른다
        fallback ??= { c, v };
        continue;
      }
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
      pickedAcc = best.v.newlyAccepted;
    }
  };
  runList(head);
  if (!culprit && !s2) {
    for (const w of stopped) {
      let p: WheelStartProbe | null | undefined = opts?.wheelStart;
      if (!p || p.wheel !== w || p.handoverBeat !== T || p.roleId !== roleId)
        p = probeWheelStart(level, plan, sim, roleId, T, w, { untilBeat, ...(opts?.budget ? { budget: opts.budget } : {}), ...(opts?.tails === false ? { tails: false } : {}) });
      if (!p) continue;
      if (p.exhausted) exhausted = true;
      const extra: HandoverCandidate[] = [];
      const st = (at: WheelStartAt) => states[at.beat - 1]!.wheels[w]!;
      if (p.start) {
        const ws = st(p.start);
        extra.push(
          blank(
            { entryIndex: -1, beat: p.start.beat, actor: p.start.actor, action: { type: 'start', wheel: w }, noop: false, tested: false, fixes: null, before: { kind: 'wheel', wheel: w, period: ws.period, phase: ws.phase, running: ws.running } },
            { inserted: true, change: { kind: 'start' }, group: 'wheelStart' },
          ),
        );
      } else if (p.retune) {
        const rt = p.retune;
        const orig = plan.entries[rt.entryIndex]!.action as Extract<Action, { type: 'tune' }>;
        const ws = states[rt.beat - 1]!.wheels[w]!;
        extra.push(
          blank(
            { entryIndex: rt.entryIndex, beat: rt.beat, actor: rt.actor, action: { ...orig, period: rt.period, phase: rt.phase }, noop: false, tested: false, fixes: null, before: { kind: 'wheel', wheel: w, period: ws.period, phase: ws.phase, running: ws.running } },
            { change: { kind: 'tune', period: rt.period, phase: rt.phase }, alsoStart: rt.start, group: 'wheelStart' },
          ),
        );
      }
      for (const c of extra) {
        cands.push(c);
        const ck = p.check;
        if (ck && p.untilBeat === untilBeat) {
          // [J1] probeWheelStart 가 같은 기준((i)~(iv), 같은 패널 박)으로 이미 확인한 편집 — 다시 진행하지 않는다
          Object.assign(c, { tested: true, fixes: true, handoverOk: true, handoverAt: T, residual: ck.residual, residualCut: ck.cut, newlyRejected: ck.newlyRejected });
          reusedStart = c;
          reusedCheck = ck;
          const ckAcc = (ck.newlyAccepted ?? []).filter((x) => x.beforeGoal);
          if (sideEffect(ck.newlyRejected, ckAcc)) {
            fallback ??= { c, v: { ...ck, newlyAccepted: ckAcc } };
            break;
          }
          culprit = c;
          residual = ck.residual;
          residualExhausted = ck.cut;
          coFailures = ck.coFailures;
          pickedAcc = ckAcc;
          break;
        }
        runList([c]);
        if (culprit) break;
      }
      if (culprit) break;
    }
  }
  // (3)·(4) [J2] G 밖 후보 장치·일관된 G 연결의 값 바꾸기, 빠진 설치·연결·옮기기 넣기 — 9단계 후보·멈춘 바퀴 가동으로 못 찾았을 때
  if (!culprit) {
    cands.push(...tail);
    runList(tail);
  }
  // (6) [J2](d) 박 옮기기 — 앞 무리로 못 찾았고 예산이 남을 때만(시험마다 tryCand 가 최대 비용을 미리 확인 — 모자라면 건너뛰고 exhausted)
  if (!culprit && !s2) {
    const mv = moveCands();
    cands.push(...mv);
    runList(mv);
  }
  // (7) 15단계 [V4] 빠진 작업대 장치 설치 넣기 — 앞 무리로 못 찾았을 때만(맨 뒤). 부작용 처방(fallback)보다는 앞(K7 — 부작용 처방은 다른 고쳐짐이 없을 때만)
  if (!culprit && bench.length) {
    cands.push(...bench);
    runList(bench, false);
  }
  // 11단계 [K7]: 부작용 없는 고쳐짐이 없으면 부작용 있는 첫 고쳐짐(newlyRejected 로 밝힘)
  if (!culprit && fallback) {
    const fb = fallback as NonNullable<typeof fallback>;
    culprit = fb.c;
    residual = fb.v.residual;
    residualExhausted = fb.v.cut;
    coFailures = fb.v.coFailures;
    pickedAcc = fb.v.newlyAccepted;
  }
  if (culprit) exhausted = false;
  const pointedC = culprit as HandoverCandidate | null;
  // 꼬리(12단계 [L6] — opts.tails = false 면 tailFacts 로 따로): 동반 꼬리 stillFixable → 목표(교대 박) 뒤 새 받아들여짐(K7′)·새 거부(L1 b).
  // probeWheelStart 가 같은 편집으로 꼬리를 이미 셈했으면(reusedCheck.laterRejected 있음) 그대로 쓰고 동반 꼬리만 이 호출의 coFixes 로 다시 표시한다.
  const rc = pointedC && pointedC.group === 'wheelStart' && reusedStart === pointedC ? (reusedCheck as EditCheck | null) : null;
  let tf: TailFacts | null = null;
  if (pointedC && rc && rc.laterRejected) {
    tf = {
      newlyAccepted: (rc.newlyAccepted ?? []).filter((x) => !x.beforeGoal),
      laterRejected: rc.laterRejected,
      coFailures: markCoFixes(level, plan, sim, editOf(pointedC), coFailures, opts?.coFixes, meter),
      scannedTo: 0,
      cut: !!rc.tailCut,
    };
  } else if (pointedC && opts?.tails !== false) tf = tailOf(level, plan, sim, idx, editOf(pointedC), T, coFailures, opts?.coFixes, meter);
  const coMarked = tf ? tf.coFailures : coFailures.map((f) => ({ ...f }));
  const newlyAccepted = pointedC ? [...pickedAcc, ...(tf?.newlyAccepted ?? [])] : [];
  return {
    roleId,
    handoverBeat: T,
    actorId,
    devices,
    candidateDevices: candDev,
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
    coFailures: coMarked,
    edit: pointedC ? copyEdit(editOf(pointedC)) : null,
    newlyRejected: pointedC?.newlyRejected ?? [],
    newlyAccepted,
    ...(tf ? { laterRejected: tf.laterRejected, tailCut: tf.cut } : {}),
    reach: reachOf(level, role0.partId, ownDevs, prevT, hcT),
    ...windowFacts(level, plan, prevT, roleId, T, actorId),
  };
}

/**
 * 15단계 [V4] 빠진 작업대 장치(blameHandover 후보 무리 (7) 'bench' 의 대상 — 계산 사실 HandoverBlame.missingBench): 그 역할을 쥔 배우 holder 의 처음 작업대(R-10) 작동기 가운데
 *  (a) 후보 장치 C 에 든 것(cands 가 주어지면 — 창에 닿을 수 있고 고정이 아님), 없으면 그 부위 창에 그림자가 닿을 수 있는(deviceWindowCells) 비고정 작동기,
 *  (b) T 박 시작(prev)에 무대에 없음 — 단 그 배우의 처음 작업대 작동기(창에 닿을 수 있는 것) 가운데 하나라도 T 박 시작에 무대에 있으면 [] (그 역할 몫 장치가 이미 놓였으면
 *      자리·연결·박자의 문제 — (1)·(3b) 무리가 그 장치의 칸·연결 값을 고친다. 빠뜨림은 그 역할 몫 장치가 하나도 놓이지 않은 꼴만),
 *  (c) 계획 어디에도 그 도구의 설치 항목이 없음(있으면 거부·늦은 설치 — (0)·(6) 무리가 그 항목을 짚음),
 *  (d) T 전 계획 항목(연결·옮기기)이 그 장치를 쓰지 않음(쓰면 (4a) 빠진 설치가 그 항목 앞에 넣음).
 * 순서 = cands 순(없으면 level.tools 순). 결정적·순수(예산 없음).
 */
function benchGaps(level: LevelData, plan: Plan, prev: SimState, roleId: RoleId, T: number, holder: ActorId | null, cands?: readonly ToolId[]): ToolId[] {
  const ix = levelIndex(level);
  const role = ix.role.get(roleId);
  if (!role || !holder) return [];
  const bench = new Set<ToolId>(ix.actor.get(holder)?.workbench ?? []);
  const fixedIds = new Set(level.preinstalled.filter((p) => p.fixed).map((p) => p.toolId));
  const own = level.tools.filter((t) => t.type === 'actuator' && bench.has(t.id) && !fixedIds.has(t.id) && deviceWindowCells(level, t.id, role.partId).length > 0).map((t) => t.id);
  if (own.some((id) => prev.actuators[id])) return [];
  const pool = cands ? cands.filter((id) => own.includes(id)) : own;
  if (!pool.length) return [];
  const lastI = new Map<string, number>();
  plan.entries.forEach((e, i) => lastI.set(keyOf(e.beat, e.actor), i));
  const eff = plan.entries.filter((e, i) => !!e && !!e.action && Number.isInteger(e.beat) && e.beat >= 1 && lastI.get(keyOf(e.beat, e.actor)) === i);
  return pool.filter((id) => {
    if (prev.actuators[id]) return false;
    return !eff.some(
      (e) =>
        (e.action.type === 'install' && e.action.tool === id) ||
        (e.beat < T && ((e.action.type === 'attach' && e.action.actuator === id) || (e.action.type === 'shift' && e.action.actuator === id))),
    );
  });
}

/** 15단계 [V4] 교대 실패의 창 사실(HandoverBlame.windowDevices·missingBench — 예산 없음, 원래 진행 T 박 시작 상태) */
function windowFacts(level: LevelData, plan: Plan, prev: SimState, roleId: RoleId, T: number, holder: ActorId | null): { windowDevices: ToolId[]; missingBench: ToolId[] } {
  const role = levelIndex(level).role.get(roleId);
  if (!role) return { windowDevices: [], missingBench: [] };
  const windowDevices = level.tools
    .filter((t) => {
      const a = t.type === 'actuator' ? prev.actuators[t.id] : undefined;
      return !!a && !a.fixed && deviceWindowCells(level, t.id, role.partId).some((w) => w.r === a.cell.r && w.c === a.cell.c);
    })
    .map((t) => t.id);
  return { windowDevices, missingBench: benchGaps(level, plan, prev, roleId, T, holder) };
}

/**
 * 11단계: blameHandover 후보(HandoverCandidate) 하나의 계획 편집 — 빼기(removed) = 그 (박, 배우) drop, 값 바꾸기 = 그 자리 put, 넣기(inserted) = 빈 칸 put,
 * alsoStart = 가동 put 추가, 박 옮기기(move) = 원래 박 drop + 새 박 put. blameHandover 결과의 edit 와 같다(applyPlanEdit 로 처음부터 다시 계산).
 */
export function handoverCandidateEdit(c: HandoverCandidate): PlanEditSpec {
  if (c.change?.kind === 'move') return { drop: [{ beat: c.beat, actor: c.actor }], put: [{ beat: c.change.toBeat, actor: c.actor, action: c.action }] };
  const put: Array<{ beat: number; actor: ActorId; action: Action }> = [];
  if (!c.removed) put.push({ beat: c.beat, actor: c.actor, action: c.action });
  if (c.alsoStart) put.push({ beat: c.alsoStart.beat, actor: c.alsoStart.actor, action: { type: 'start', wheel: (c.action as { wheel: SourceId }).wheel } });
  return { drop: c.removed ? [{ beat: c.beat, actor: c.actor }] : [], put };
}

// ───────────── 14단계 [N2]: 두 편집 묶음 처방 ─────────────

/** 14단계 [N2]: 두 편집을 합친 편집(키가 겹치지 않을 때만 부른다 — 겹치는 후보는 만들지 않음) */
function mergeEdits(a: PlanEdit, b: PlanEdit): PlanEdit {
  return { drop: [...a.drop, ...b.drop], put: [...a.put, ...b.put] };
}

/** 14단계 [N2]: 교대 다가감(HandoverReach 머리 주석) — st = T 박 시작 상태, hc = T 박 그 역할 교대 판정 */
function reachOf(level: LevelData, partId: string, own: readonly ToolId[], st: SimState, hc: HandoverCheck | undefined): HandoverReach {
  let links = 0;
  for (const id of own) {
    const a = st.actuators[id];
    if (!a) continue;
    let k = deviceWindowCells(level, id, partId).some((w) => w.r === a.cell.r && w.c === a.cell.c) ? 1 : 0;
    const sg = Object.values(st.signals).find((x) => x.actuatorId === id && x.type !== 'latch');
    if (sg) {
      k++;
      if (st.wheels[sg.sourceId]?.running) k++;
    }
    if (k > links) links = k;
  }
  let iou = 0;
  for (const v of hc?.deviceIoU ?? []) iou += v;
  return { links, iou };
}

/** 14단계 [N2]: 원래 계획·진행 기준의 항목 값(BlameBefore — blameHandover beforeOf 와 같은 셈) */
function beforeAt(states: readonly SimState[], beat: number, a: Action): BlameBefore {
  const st = states[beat - 1];
  const wid = wheelTarget(a);
  if (wid !== null) {
    const w = st?.wheels[wid];
    return { kind: 'wheel', wheel: wid, period: w?.period ?? 0, phase: w?.phase ?? 0, running: w?.running ?? false };
  }
  const id = a.type === 'shift' ? a.actuator : a.type === 'install' ? a.tool : a.type === 'attach' ? a.actuator : '';
  const cur = st?.actuators[id];
  return { kind: 'actuator', actuator: id, cell: cur ? { r: cur.cell.r, c: cur.cell.c } : null };
}

/**
 * 14단계 [N2] 진전 편집 하나 위에서 시험하는 둘째 편집 수 상한(묶음 2단계의 (i) 시험 수 — 1단계 blameHandover 의 maxSims 24 와 같은 뜻).
 * 고정물에서 맞는 둘째 편집은 1~13번째 시험이었다(14단계 엔진 보고 — Y250 3단계 13번째). 진전 편집이 여럿이면 앞 것이 헛되이 이만큼 쓰고 다음으로 넘어간다.
 */
export const PAIR_SECOND_SIMS = 16;

/**
 * 14단계 [N2] 둘째 편집을 찾아 보는 진전 편집 수 상한(진전 순서 앞에서부터). 측정(14단계 엔진 보고 — 열 말뭉치 단일 지목 없는 교대 230): 묶음을 찾은 163 개는
 * 모두 앞 네 진전 편집 안에서 찾았고(첫째 136·둘째 18·셋째 5·넷째 4), 찾지 못한 것은 진전 편집을 14 개까지 헛되이 시험했다 — 몫을 아끼는 결정적 상한.
 */
export const PAIR_FIRSTS = 4;

export interface HandoverPairOptions {
  /** 묶음 몫 Q(본 예산과 따로 세는 고정 예산 — 호출한 쪽이 createBlameBudget(Q) 로 만들어 넘김, 15단계 [V1] 묶음 단계 눈금 PAIR_COST 로 셈). 없으면 제한 없음 */
  budget?: BlameBudget;
  /** 잔여·(iv) 를 이 박까지(기본 sim.reports 끝 = 패널 실패 박) */
  untilBeat?: number;
  /**
   * 본 계산의 blameHandover 결과(같은 계획·역할·교대 박 — 1단계 후보의 시험 결과·다가감을 그대로 씀, 다시 시험하지 않음). 없거나 역할·박이 다르면 이 함수가 같은 예산으로
   * blameHandover(tails = false)를 부른다(15단계 [V1]: 그 1단계 호출은 본 계산 눈금 — 묶음 단계 눈금 PAIR_COST 는 진전 계획 진행부터). 그 결과에 지목(culprit)이 있으면
   * 묶음을 찾지 않는다(단일 편집 처방이 먼저).
   */
  first?: HandoverBlame | null;
  /** 동반 실패의 원래 처방들(BlameOptions.coFixes 와 같음) */
  coFixes?: readonly CoFix[];
  /** false 면 꼬리를 계산하지 않는다(tailFacts 로 따로 — 묶음 edit 를 그대로 넘김). 기본 true */
  tails?: boolean;
  /** 진전 편집 하나 위 둘째 편집 시험 수(기본 PAIR_SECOND_SIMS) */
  maxSims?: number;
  /** 둘째 편집을 찾아 볼 진전 편집 수(기본 PAIR_FIRSTS — 진전 순서 앞에서부터) */
  maxFirsts?: number;
}

/**
 * 14단계 [N2] 확인된 두 편집 묶음. first·second·steps 의 후보는 모두 원래 계획 기준이다(entryIndex = 원래 plan.entries 위치 — 넣기는 −1, before = 원래 진행의 그 박
 * 시작 값, rejectedReason = 원래 판정에서 그 항목이 거부됐으면 그 사유 — 2단계 후보는 진전 편집을 넣은 계획에서 만들었으므로 group 은 그 계획 기준의 무리).
 */
export interface HandoverPair {
  roleId: RoleId;
  handoverBeat: number;
  actorId: ActorId | null;
  /** 진전 편집(1단계 후보 — 그것만으로는 교대가 실패하지만 다가감이 늘어난 것) */
  first: HandoverCandidate;
  /** 진전 편집 위에서 찾은 둘째 편집(2단계 후보) */
  second: HandoverCandidate;
  /** 두 편집을 박 순(같은 박이면 first 먼저) — UI 문구·버튼 순서 */
  steps: [HandoverCandidate, HandoverCandidate];
  /** 진전: 원래 다가감 → 진전 편집만 넣었을 때 다가감 */
  progress: { from: HandoverReach; to: HandoverReach };
  /** 합친 편집(applyPlanEdit·tailFacts·bowChangeOf·coFixHolds 에 그대로) */
  edit: PlanEditSpec;
  /** blameHandover 와 같은 뜻(합친 편집의 확인 결과) */
  residual: HandoverResidual | null;
  residualExhausted: boolean;
  coFailures: CoFailure[];
  newlyRejected: NewReject[];
  newlyAccepted: NewAccept[];
  laterRejected?: NewReject[];
  tailCut?: boolean;
}

export interface HandoverPairBlame {
  roleId: RoleId;
  handoverBeat: number;
  actorId: ActorId | null;
  /** 확인된 묶음(없으면 null) */
  pair: HandoverPair | null;
  /** 1단계 후보 가운데 진전을 보인 것(진전 순서 — 기존 항목 고치기 먼저 → IoU 합 큰 것 → 고리 많은 것 → 1단계 시험 순서. 앞 maxFirsts 개만 둘째 편집을 찾아 봄) */
  progressed: HandoverCandidate[];
  /** 둘째 편집을 찾아 본 진전 편집 수 */
  firstsTried: number;
  /** 2단계 (i) 시험 수·판정 확인 수·판정 없는 진행 박(진전 계획 진행 포함)·판정 진행 박 */
  sims: number;
  judgedSims: number;
  simBeats: number;
  judgedBeats: number;
  /** 몫(예산)이 모자라 진전 편집을 다 보지 못함(묶음 없음은 '없다'는 단정이 아님) */
  exhausted: boolean;
  /** 1단계(본 계산) 결과에 단일 편집 지목이 있어 묶음을 찾지 않음 */
  single: boolean;
}

/**
 * 14단계 [N2] 교대 실패 두 편집 묶음(안내 전용 — 판정 값·규칙을 바꾸지 않음): blameHandover 가 단일 편집으로 고치지 못한 교대(roleId, T)에 대해
 *  (1) 진전 편집: 1단계 후보(blameHandover 시험 순서 — opts.first 가 있으면 그 결과를 그대로) 가운데 (i) 판정 없는 시험에서 교대는 실패했지만 그 교대에
 *      다가감(HandoverReach)이 원래보다 늘어난 것 — 장치 IoU 합이 커짐, 또는 같고 그 역할 자신의 장치 사슬 고리(창에 닿는 자리·신호·도는 바퀴)가 늘어남.
 *      순서: 기존 항목 고치기(빼기·값 바꾸기 — 같은 배우가 해 둔 행동의 실수)를 넣기·옮기기·가동보다 먼저, 그 안에서 IoU 합이 큰 것 → 고리가 많은 것 → 1단계 순서.
 *  (2) 진전 편집마다 그 편집을 넣은 계획을 교대 박까지 판정 없이 진행해(가중 structural) blameHandover 와 같은 규칙으로 둘째 편집 후보를 만들고(진전 편집이
 *      건드린 항목·박 옮기기·멈춘 바퀴 가동 무리 제외) 두 편집을 합친 편집을 원래 계획 기준으로 blameHandover 와 같은 확인((i) 교대 성공 (ii) 교대 보존 (iii) 편집 첫 박..T
 *      판정 진행 새 실패 없음 (iv) 패널 박까지 의심 앞당김 없음 · J3·J4·K7·L1 (a))으로 시험한다(진전 편집 하나에 최대 opts.maxSims 번, 진전 편집은 앞에서
 *      opts.maxFirsts 개까지). 처음 확인된 것이 묶음.
 *  - 근거: 같은 배우가 한 교대 사슬(설치 칸·연결·조정)의 두 곳을 틀리면 어느 하나만 고쳐서는 교대가 서지 않는다(WW13: 2박 못 작동기 + 3박 조정 위상). 하나를 고치면 교대 판정이
 *    그 교대에 더 다가가고(장치가 창에 들어오거나 신호를 얻거나 IoU 가 커짐), 그 위에서 단일 편집 탐색이 나머지 하나를 찾는다. 막는 연결 빼기(그러면 막힌 연결이
 *    받아들여져 다가감이 늘어남) + 막힌 연결 값 바꾸기 쌍(YY42 3단계)도 같은 꼴이다.
 *  - 예산: opts.budget(묶음 몫 Q — 본 예산과 따로) 하나를 진전 계획 진행·2단계 후보 만들기·2단계 시험·확인·꼬리가 함께 쓴다(15단계 [V1] 묶음 단계 눈금 PAIR_COST —
 *    가중 박 × 3/2 + 진전 편집마다 stage + 2단계 교대 보존 검사마다 guard). 다음 진전 편집의 '진전 계획 진행 + stage + 가장 짧은 확인'이 남은 몫을 넘으면 멈춘다
 *    (exhausted). 결과는 (입력, opts.first, 호출을 시작할 때 남은 몫)의 결정적 함수.
 *  - null: 역할·박이 범위 밖이거나 원래 T 박에 그 역할 교대 판정이 없거나 성공했으면(blameHandover 와 같음).
 */
export function blameHandoverPair(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  roleId: RoleId,
  handoverBeat: number,
  opts?: HandoverPairOptions,
): HandoverPairBlame | null {
  const ix = levelIndex(level);
  const T = handoverBeat;
  const states = sim.states;
  const reports = sim.reports;
  if (!ix.role.has(roleId) || !Number.isInteger(T) || T < 1 || T > level.totalBeats || T > reports.length || !states[T - 1]) return null;
  const hcT = reports[T - 1]!.handovers.find((h) => h.roleId === roleId);
  if (!hcT || hcT.ok) return null;
  // 15단계 [V1]: 묶음 단계 눈금(PAIR_COST — 진전 계획 진행·2단계 후보 만들기·둘째 편집 시험·확인)
  const meter = new Meter(opts?.budget, PAIR_COST.scale);
  const untilBeat = Math.max(T, Math.min(opts?.untilBeat ?? reports.length, reports.length, level.totalBeats));
  const bud = opts?.budget ? { budget: opts.budget } : {};
  const co = opts?.coFixes ? { coFixes: opts.coFixes } : {};
  let first = opts?.first ?? null;
  if (first && (first.roleId !== roleId || first.handoverBeat !== T)) first = null;
  first ??= blameHandover(level, plan, sim, roleId, T, { ...bud, ...co, untilBeat, tails: false });
  if (!first) return null;
  const out: HandoverPairBlame = {
    roleId,
    handoverBeat: T,
    actorId: first.actorId,
    pair: null,
    progressed: [],
    firstsTried: 0,
    sims: 0,
    judgedSims: 0,
    simBeats: 0,
    judgedBeats: 0,
    exhausted: false,
    single: !!first.culprit,
  };
  if (first.culprit) return out;
  const r0 = first.reach ?? { links: 0, iou: 0 };
  const fix = (c: HandoverCandidate): number => (c.inserted || c.change?.kind === 'move' || !!c.alsoStart || c.group === 'wheelStart' ? 1 : 0);
  const prog = first.candidates
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.tested && c.handoverOk === false && !!c.reach && (c.reach.iou > r0.iou || (c.reach.iou === r0.iou && c.reach.links > r0.links)));
  prog.sort((x, y) => fix(x.c) - fix(y.c) || y.c.reach!.iou - x.c.reach!.iou || y.c.reach!.links - x.c.reach!.links || x.i - y.i);
  out.progressed = prog.map((p) => p.c);
  const idx = indexPlan(plan);
  const lastI = new Map<string, number>();
  plan.entries.forEach((e, i) => lastI.set(keyOf(e.beat, e.actor), i));
  /** 2단계 후보(진전 계획에서 만든 것)를 원래 계획 기준으로 옮겨 적음 */
  const remap = (c: HandoverCandidate): HandoverCandidate => {
    const entryIndex = c.inserted ? -1 : lastI.get(keyOf(c.beat, c.actor)) ?? -1;
    const orig = entryIndex >= 0 ? plan.entries[entryIndex]! : null;
    const r = orig ? reports[orig.beat - 1]?.actions.find((x) => x.actorId === orig.actor && !x.auto) : undefined;
    const out2: HandoverCandidate = { ...c, entryIndex, before: beforeAt(states, c.beat, orig ? orig.action : c.action) };
    if (r && !r.ok) out2.rejectedReason = r.reason ?? 'BAD_ACTION';
    else delete out2.rejectedReason;
    return out2;
  };
  const ex0 = !!opts?.budget?.exhausted;
  const cache: PairStage['cache'] = {};
  for (const { c } of prog.slice(0, Math.max(0, Math.floor(opts?.maxFirsts ?? PAIR_FIRSTS)))) {
    // 몫이 한 번이라도 모자랐으면(2단계 확인을 하지 못함) 뒤 진전 편집도 같은 확인 비용이라 멈춘다
    if (opts?.budget && !ex0 && opts.budget.exhausted) {
      out.exhausted = true;
      break;
    }
    const e1 = handoverCandidateEdit(c);
    const b1 = editFirst(e1);
    // 진전 계획을 b1..T 판정 없이 진행(2단계 후보 만들기용 — 상태·받아들여짐). 남은 몫이 모자라면 멈춤
    if (!Number.isInteger(b1) || b1 < 1 || b1 > T || !states[b1 - 1]) continue;
    // 15단계 [V1]: 진전 계획 진행 + 2단계 후보 만들기·준비(stage) + 가장 짧은 둘째 편집 확인(2 × (W_S + W_J))을 끝까지 할 수 없으면 시작하지 않는다
    if (!meter.can((T - b1 + 1) * W_S + 2 * (W_S + W_J), PAIR_COST.stage)) {
      meter.miss();
      out.exhausted = true;
      break;
    }
    const gStates: SimState[] = states.slice(0, b1);
    const gReports: BeatReport[] = reports.slice(0, b1 - 1);
    let st = states[b1 - 1]!;
    for (let n = b1; n <= T; n++) {
      meter.take(W_S);
      out.simBeats++;
      const { state: s, report } = stepBeat(level, st, editedActs(idx, e1, n), { judge: false });
      gStates.push(s);
      gReports.push(report);
      st = s;
    }
    out.firstsTried++;
    // 15단계 [V1]: 2단계 후보 만들기(진전 계획 위 gen)·준비의 고정 비용
    meter.spendFixed(PAIR_COST.stage);
    const keys = new Set([...e1.drop, ...e1.put].map((x) => keyOf(x.beat, x.actor)));
    const hb = handoverImpl(
      level,
      plan,
      sim,
      roleId,
      T,
      { ...bud, ...co, untilBeat, maxSims: opts?.maxSims ?? PAIR_SECOND_SIMS, ...(opts?.tails === false ? { tails: false } : {}) },
      { base: e1, gPlan: applyPlanEdit(plan, e1), gSim: { states: gStates, reports: gReports }, keys, cache },
    );
    if (!hb) continue;
    out.sims += hb.sims;
    out.judgedSims += hb.judgedSims;
    out.simBeats += hb.simBeats;
    out.judgedBeats += hb.judgedBeats;
    if (!hb.culprit || !hb.edit) continue;
    const second = remap(hb.culprit);
    const steps: [HandoverCandidate, HandoverCandidate] = second.beat < c.beat ? [second, c] : [c, second];
    out.pair = {
      roleId,
      handoverBeat: T,
      actorId: first.actorId,
      first: c,
      second,
      steps,
      progress: { from: { ...r0 }, to: { ...c.reach! } },
      edit: copyEdit(hb.edit),
      residual: hb.residual,
      residualExhausted: hb.residualExhausted,
      coFailures: hb.coFailures ?? [],
      newlyRejected: hb.newlyRejected ?? [],
      newlyAccepted: hb.newlyAccepted ?? [],
      ...(hb.laterRejected ? { laterRejected: hb.laterRejected, tailCut: !!hb.tailCut } : {}),
    };
    break;
  }
  return out;
}

/**
 * 15단계 보완 [되살리기 묶음] blameRestorePair 결과. pair 의 first 는 base(빼기 하나 — 원래 계획 항목), second 는 그 빼기를 넣은 계획에서 잃은 교대를 되살리는 편집(2단계 후보 —
 * 원래 계획 기준으로 옮겨 적음). residual·residualExhausted·coFailures·newly* 는 blameHandoverPair 와 같은 뜻(합친 편집의 확인 결과 — 목표 = 되살린 교대 박).
 */
export interface RestorePairBlame {
  roleId: RoleId;
  handoverBeat: number;
  actorId: ActorId | null;
  /** base 를 넣은 진행에서 그 교대가 실패함(판정 없는 진행 — 원래는 성공). false 면 잃지 않아 묶음을 찾지 않음 */
  lost: boolean;
  pair: HandoverPair | null;
  sims: number;
  judgedSims: number;
  simBeats: number;
  judgedBeats: number;
  /** 몫이 모자라 다 보지 못함(묶음 없음은 '없다'는 단정이 아님) */
  exhausted: boolean;
}

/**
 * 15단계 보완 [되살리기 묶음](안내 전용 — 판정 값·규칙을 바꾸지 않음): 편집 base(계획 항목 하나 빼기 — 예: G7 힌트가 짚은 조정 빼기)가 원래 성공하던 교대(roleId, H)를 잃게 할 때,
 * base 를 넣은 계획에서 그 교대를 되살리는 둘째 편집을 blameHandoverPair 의 2단계와 같은 규칙으로 찾는다 — base 를 넣은 계획을 판정 없이 base 첫 박..H 진행(가중 structural)해
 * 그 교대가 실패함을 확인하고, 그 진행에서 blameHandover 와 같은 규칙으로 후보를 만들어(base 가 건드린 항목·박 옮기기·멈춘 바퀴 가동 무리 제외) 두 편집을 합친 편집을 원래 계획
 * 기준으로 같은 확인((i) H 이하 교대 성공 (ii) 다른 교대 보존 (iii) 편집 첫 박..H 판정 진행 새 실패 없음 (iv) 패널 박까지 의심 앞당김 없음 · J3·J4·K7·L1 (a))으로 시험한다
 * (최대 opts.maxSims 번 — 기본 PAIR_SECOND_SIMS). 처음 확인된 것이 묶음. residual 은 H 뒤 패널 박(untilBeat)까지 처음 난 실패(null 이고 residualExhausted 가 아니면
 * 패널 박까지 실패 없음 — 호출한 쪽은 그때만 패널 처방으로 씀).
 *  - 근거: 같은 바퀴·장치를 두 역할이 나눠 쓰면, 한 역할의 큐를 어긋나게 한 행동(조정)을 빼는 것이 그 행동에 기대던 다른 역할 교대를 잃게 한다(W2_2 2단계 — 33박 날개 바퀴
 *    조정이 날개 장치 교대 박자를 맞추면서 턱 장치 자세를 어긋나게 함). 그 교대가 다른 박자원(바퀴)에 기대게 하는 편집 하나가 남은 하나다 — 빼기만으로는 교대를, 바꾸기만으로는
 *    큐를 고치지 못하고 둘 다 해야 한다.
 *  - 예산: opts.budget(묶음 몫 Q) — 묶음 단계 눈금(PAIR_COST: 가중 박 × scale + 첫 편집 stage + 2단계 보존 검사마다 guard). base 진행 + stage + 가장 짧은 확인을
 *    끝까지 할 수 없으면 시작하지 않는다(exhausted).
 *  - null: 역할·박이 범위 밖이거나, 원래 H 박에 그 역할 교대 판정이 없거나 실패했거나, base 가 빼기 하나가 아니거나 그 박이 H 뒤이거나 계획 항목이 아니면.
 */
export function blameRestorePair(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  base: PlanEditSpec,
  roleId: RoleId,
  handoverBeat: number,
  opts?: Omit<HandoverPairOptions, 'first' | 'maxFirsts'>,
): RestorePairBlame | null {
  const ix = levelIndex(level);
  const T = handoverBeat;
  const states = sim.states;
  const reports = sim.reports;
  if (!ix.role.has(roleId) || !Number.isInteger(T) || T < 1 || T > level.totalBeats || T > reports.length || !states[T - 1]) return null;
  const hc0 = reports[T - 1]!.handovers.find((h) => h.roleId === roleId);
  if (!hc0 || !hc0.ok) return null;
  if (base.drop.length !== 1 || base.put.length) return null;
  const d = base.drop[0]!;
  const lastI = new Map<string, number>();
  plan.entries.forEach((e, i) => lastI.set(keyOf(e.beat, e.actor), i));
  const ei = lastI.get(keyOf(d.beat, d.actor));
  if (ei === undefined || !Number.isInteger(d.beat) || d.beat < 1 || d.beat > T || !states[d.beat - 1]) return null;
  const e1: PlanEdit = { drop: [{ beat: d.beat, actor: d.actor }], put: [] };
  const b1 = d.beat;
  const meter = new Meter(opts?.budget, PAIR_COST.scale);
  const prevT = states[T - 1]!;
  const actorId = level.actors.find((a) => prevT.actors[a.id]?.boundRole === roleId)?.id ?? hc0.actorId ?? null;
  const out: RestorePairBlame = { roleId, handoverBeat: T, actorId, lost: false, pair: null, sims: 0, judgedSims: 0, simBeats: 0, judgedBeats: 0, exhausted: false };
  const untilBeat = Math.max(T, Math.min(opts?.untilBeat ?? reports.length, reports.length, level.totalBeats));
  // base 진행 + 2단계 준비(stage) + 가장 짧은 둘째 편집 확인(2 × (W_S + W_J))을 끝까지 할 수 없으면 시작하지 않는다(blameHandoverPair 와 같은 규칙)
  if (!meter.can((T - b1 + 1) * W_S + 2 * (W_S + W_J), PAIR_COST.stage)) {
    meter.miss();
    out.exhausted = true;
    return out;
  }
  const idx = indexPlan(plan);
  const gStates: SimState[] = states.slice(0, b1);
  const gReports: BeatReport[] = reports.slice(0, b1 - 1);
  let st = states[b1 - 1]!;
  for (let n = b1; n <= T; n++) {
    meter.take(W_S);
    out.simBeats++;
    const { state: s, report } = stepBeat(level, st, editedActs(idx, e1, n), { judge: false });
    gStates.push(s);
    gReports.push(report);
    st = s;
  }
  out.lost = !gReports[T - 1]!.handovers.some((h) => h.roleId === roleId && h.ok);
  if (!out.lost) return out;
  meter.spendFixed(PAIR_COST.stage);
  const bud = opts?.budget ? { budget: opts.budget } : {};
  const co = opts?.coFixes ? { coFixes: opts.coFixes } : {};
  const hb = handoverImpl(
    level,
    plan,
    sim,
    roleId,
    T,
    { ...bud, ...co, untilBeat, maxSims: opts?.maxSims ?? PAIR_SECOND_SIMS, ...(opts?.tails === false ? { tails: false } : {}) },
    { base: e1, gPlan: applyPlanEdit(plan, e1), gSim: { states: gStates, reports: gReports }, keys: new Set([keyOf(d.beat, d.actor)]), cache: {} },
  );
  if (!hb) return out;
  out.sims += hb.sims;
  out.judgedSims += hb.judgedSims;
  out.simBeats += hb.simBeats;
  out.judgedBeats += hb.judgedBeats;
  out.exhausted = hb.exhausted && !hb.culprit;
  if (!hb.culprit || !hb.edit) return out;
  const orig = plan.entries[ei]!;
  const rep = reports[orig.beat - 1]?.actions.find((x) => x.actorId === orig.actor && !x.auto);
  const first: HandoverCandidate = {
    entryIndex: ei,
    beat: orig.beat,
    actor: orig.actor,
    action: orig.action,
    noop: false,
    tested: true,
    fixes: false,
    before: beforeAt(states, orig.beat, orig.action),
    removed: true,
    change: null,
    inserted: false,
    alsoStart: null,
    handoverOk: false,
    handoverAt: null,
    breaks: { roleId, beat: T },
    failure: null,
    raised: null,
    ...(rep && !rep.ok ? { rejectedReason: rep.reason ?? 'BAD_ACTION' } : {}),
  };
  const c = hb.culprit;
  const entryIndex = c.inserted ? -1 : lastI.get(keyOf(c.beat, c.actor)) ?? -1;
  const o2 = entryIndex >= 0 ? plan.entries[entryIndex]! : null;
  const r2 = o2 ? reports[o2.beat - 1]?.actions.find((x) => x.actorId === o2.actor && !x.auto) : undefined;
  const second: HandoverCandidate = { ...c, entryIndex, before: beforeAt(states, c.beat, o2 ? o2.action : c.action) };
  if (r2 && !r2.ok) second.rejectedReason = r2.reason ?? 'BAD_ACTION';
  else delete second.rejectedReason;
  const steps: [HandoverCandidate, HandoverCandidate] = second.beat < first.beat ? [second, first] : [first, second];
  const r0 = { links: 0, iou: 0 };
  out.pair = {
    roleId,
    handoverBeat: T,
    actorId,
    first,
    second,
    steps,
    progress: { from: r0, to: r0 },
    edit: copyEdit(hb.edit),
    residual: hb.residual,
    residualExhausted: hb.residualExhausted,
    coFailures: hb.coFailures ?? [],
    newlyRejected: hb.newlyRejected ?? [],
    newlyAccepted: hb.newlyAccepted ?? [],
    ...(hb.laterRejected ? { laterRejected: hb.laterRejected, tailCut: !!hb.tailCut } : {}),
  };
  return out;
}

/**
 * 14단계 [N2] 인사 래치를 막는 연결 둘(blameLatchPair 결과). 모든 박·항목은 원래 계획 기준.
 *  - blocker : 래치 박 시작에 그 작동기에 신호를 건 계획 연결(signalLinkOf — J5 가 짚는 연결)
 *  - reblock : blocker 를 빼면 래치 박까지 그 작동기에 받아들여지는 마지막 다른 연결(원래 거부였으면 newly = true) — 그것이 래치를 다시 막음.
 *              blocker 만 빼도 래치가 받아들여지거나(단일 처방 — J5) 다른 사유로 거부되면 null
 *  - pair    : 두 연결을 모두 뺀 편집을 판정 없이 끝 박까지 진행해 래치 연결이 받아들여지고 원래 성공하던 교대(역할마다 처음 성공한 박 H0 ≥ 첫 편집 박)를
 *              그 박 이하에 모두 지키면 그 편집(박 순). 아니면 null
 *  - lost    : 래치는 받아들여지지만 잃는 첫 교대(사실 — 처방 아님), stillRejected = 두 연결을 빼도 래치가 거부되면 그 사유
 *  - exhausted: 몫이 모자라 진행을 하지 못함(없다는 단정이 아님)
 */
export interface LatchPairBlame {
  latch: { beat: number; actor: ActorId; actuator: ToolId };
  /** 두 연결 빼기 갈래의 막는 연결(래치 작동기에 신호를 건 계획 연결). 그 갈래가 해당하지 않고 값 갈래만 시험했으면 첫 값 후보의 막는 연결 */
  blocker: SignalLink;
  reblock: { beat: number; actor: ActorId; tool: ToolId; entryIndex: number; newly: boolean } | null;
  pair: { edit: PlanEditSpec } | null;
  lost: RoleBeat | null;
  stillRejected: RejectReason | null;
  exhausted: boolean;
  /**
   * 15단계 [V3 보조] '막는 연결 빼기 + 래치 값 바꾸기' 묶음(opts.values 가 있을 때만 — 두 연결 빼기 묶음(pair)이 없으면 값 후보 순서대로 시험): 래치 값 value 로 바꾸고 그 값의
   * 작동기에 래치 박 시작에 신호를 건 계획 연결 blocker 를 뺀 편집(edit — drop 1 · put 1)을 같은 잣대(판정 없는 진행으로 래치 연결 받아들여짐 · 원래 성공하던 교대를 그 박
   * 이하에 지킴)로 확인한 첫 것. 없으면 null(시험하지 않았으면 undefined).
   */
  valuePair?: { edit: PlanEditSpec; value: Extract<Action, { type: 'attach' }>; blocker: SignalLink } | null;
  /** 15단계 [V3 보조] 값 후보마다 시험 결과(후보 순 — 막는 계획 연결이 없는 값은 blocker = null·ran = false: 그 값은 단일 바꾸기 갈래(UI latchValueFix)의 몫) */
  valueTrials?: Array<{ value: Extract<Action, { type: 'attach' }>; blocker: SignalLink | null; ran: boolean; ok: boolean; reason: RejectReason | null; lost: RoleBeat | null }>;
}

/** 15단계 [V3 보조] blameLatchPair 선택 */
export interface LatchPairOptions {
  /** 묶음 몫(본 예산과 따로) — 없으면 제한 없음 */
  budget?: BlameBudget;
  /**
   * 15단계 [V3 보조] 래치 값 후보(호출한 쪽이 인사 규칙으로 고른 값 — UI latchRuleCandidates: 도구는 래치 그대로, 동력원·작동기만 규칙 값). 주어지면 두 연결 빼기 묶음이 없을 때
   * 값마다 '그 값의 작동기를 막는 계획 연결 빼기 + 래치 값 바꾸기'를 시험한다(원래 거부 사유와 무관 — 필수 박 충돌·없는 작동기·손 닿음·이미 신호 모두).
   */
  values?: ReadonlyArray<Extract<Action, { type: 'attach' }>>;
  /** 값 후보를 앞에서 몇 개까지 시험하나(기본 LATCH_PAIR_VALUES) */
  maxValues?: number;
}

/** 15단계 [V3 보조] blameLatchPair 값 묶음 시험 수 상한(UI LATCH_VALUE_TRIES 와 같은 2 — 한 레벨의 인사 큐·인사 장치는 보통 하나씩, 결정적 상한) */
export const LATCH_PAIR_VALUES = 2;

/**
 * 14단계 [N2] 인사 래치 연결이 '이미 신호'(ACTUATOR_ALREADY_LINKED)로 거부됐는데 그 신호를 건 연결(blocker)을 빼면 다른 연결(reblock)이 받아들여져 같은 작동기를 다시 막는
 * 경우(M5_PLAN) — 막는 연결 둘을 함께 빼는 묶음을 UI J5 latchProbe 와 같은 확인(판정 없는 진행으로 래치 연결 받아들여짐 · 원래 성공하던 교대 지킴)으로 시험한다.
 * 원리: 래치 연결의 거부 사유가 '그 작동기에 이미 신호'이면 막는 것은 그 박까지 그 작동기에 받아들여진 연결이다(R-5.5 작동기 하나에 신호 하나). 하나를 빼서
 * 다른 연결이 그 자리를 차지하면 둘 다 막는 연결이므로 둘을 함께 빼야 래치가 걸린다. '인사 성공'은 단정하지 않는다(J5·K5 와 같음 — 인사 판정은 패널 예산 밖).
 * 예산(opts.budget — 묶음 몫 Q): 진행 두 번 (L − b1 + 1)·structural, (끝 박 − b1 + 1)·structural. 결정적·순수.
 * 15단계 [V3 보조] opts.values(래치 값 후보 — UI latchRuleCandidates)가 있으면, 두 연결 빼기 묶음이 없을 때(해당하지 않거나 확인되지 않음) 값 후보 순서대로(최대 opts.maxValues)
 *  '그 값의 작동기에 래치 박 시작에 신호를 건 계획 연결 빼기 + 래치 연결을 그 값으로 바꾸기'(drop 1 · put 1)를 같은 잣대로 시험한다(원래 거부 사유와 무관 — 래치가 인사 규칙 밖
 *  값이어서 필수 박 충돌·없는 작동기·손 닿음으로 거부됐어도, 이미 신호로 거부됐어도, 받아들여졌지만 엉뚱한 값이어도). 검토관 14단계 새 적대 (v) — 래치 값 변형 + 7박 연결이 머리
 *  경첩을 막음(BB10 + 7박 꼴): 빼기만으로는 래치가 엉뚱한 값으로 받아들여져 인사가 없고, 값만 바꾸면 막는 연결 때문에 거부된다. 진행 한 번 (끝 박 − 막는 연결 박 + 1)·structural.
 *  결과 valuePair·valueTrials. '인사 성공'은 단정하지 않는다(호출한 쪽이 필요하면 bowChangeOf(valuePair.edit)로 인사 수를 센다).
 * null: 그 (박, 배우)가 래치 연결 예약이 아니거나, 막는 계획 연결이 하나도 없으면(원래 'ACTUATOR_ALREADY_LINKED' 거부의 막는 연결 — 또는 opts.values 가 있으면 값 후보 작동기의
 *  막는 연결). opts.values 가 없으면 14단계와 같다(원래 '이미 신호' 거부가 아니면 null).
 */
export function blameLatchPair(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  latch: { beat: number; actor: ActorId },
  opts?: LatchPairOptions,
): LatchPairBlame | null {
  const ix = levelIndex(level);
  const L = latch.beat;
  const states = sim.states;
  const reports = sim.reports;
  if (!Number.isInteger(L) || L < 1 || L > level.totalBeats || !states[L - 1] || !reports[L - 1]) return null;
  const lastI = new Map<string, number>();
  plan.entries.forEach((e, i) => lastI.set(keyOf(e.beat, e.actor), i));
  const li = lastI.get(keyOf(L, latch.actor));
  const la = li !== undefined ? plan.entries[li]!.action : null;
  if (!la || la.type !== 'attach' || ix.tool.get(la.tool)?.type !== 'latch') return null;
  const r0 = reports[L - 1]!.actions.find((x) => x.actorId === latch.actor && !x.auto);
  /** 래치 박 시작에 작동기 act 에 신호를 건 계획 연결(막는 연결) — 계획 연결이 아니면 null */
  const planBlocker = (act: ToolId): SignalLink | null => {
    const b = signalLinkOf(level, plan, sim, act, L);
    return b && b.kind === 'plan' && b.entryIndex >= 0 && b.actor ? b : null;
  };
  const values = (opts?.values ?? []).filter((v) => v.type === 'attach' && !(v.tool === la.tool && v.source === la.source && v.actuator === la.actuator)).slice(0, Math.max(0, Math.floor(opts?.maxValues ?? LATCH_PAIR_VALUES)));
  const linked = !!r0 && !r0.ok && r0.reason === 'ACTUATOR_ALREADY_LINKED';
  const blocker0 = linked ? planBlocker(la.actuator) : null;
  const vBlockers = values.map((v) => planBlocker(v.actuator));
  const blocker = blocker0 ?? vBlockers.find((b) => !!b) ?? null;
  if (!r0 || !blocker) return null;
  // 15단계 [V1]: 묶음 단계 눈금
  const meter = new Meter(opts?.budget, PAIR_COST.scale);
  const out: LatchPairBlame = { latch: { beat: L, actor: latch.actor, actuator: la.actuator }, blocker, reblock: null, pair: null, lost: null, stillRejected: null, exhausted: false };
  const idx = indexPlan(plan);
  const end = Math.min(level.totalBeats, states.length - 1);
  /** 편집 e 를 from 박부터 upto 박까지 판정 없이 진행: 래치 박 판정·그 박까지 그 작동기(act — 기본 원래 래치 작동기)에 받아들여진 마지막 다른 연결·역할마다 처음 성공한 교대 박 */
  const run = (e: PlanEdit, from: number, upto: number, act: ToolId = la.actuator) => {
    let st = states[from - 1]!;
    let held: { beat: number; actor: ActorId; tool: ToolId } | null = null;
    let ok = false;
    let reason: RejectReason | null = null;
    const okAt = new Map<RoleId, number>();
    for (let n = from; n <= upto; n++) {
      meter.take(W_S);
      const { state: s, report } = stepBeat(level, st, editedActs(idx, e, n), { judge: false });
      if (n <= L)
        for (const r of report.actions)
          if (!r.auto && r.ok && r.action.type === 'attach' && r.action.actuator === act && !(n === L && r.actorId === latch.actor)) held = { beat: n, actor: r.actorId, tool: r.action.tool };
      if (n === L) {
        const r = report.actions.find((x) => x.actorId === latch.actor && !x.auto);
        ok = r?.ok === true;
        reason = ok ? null : (r?.reason ?? 'BAD_ACTION');
      }
      for (const h of report.handovers) if (h.ok && !okAt.has(h.roleId)) okAt.set(h.roleId, n);
      st = s;
    }
    return { ok, reason, held, okAt };
  };
  /** 원래 성공하던 교대(역할마다 처음 성공한 박 H0 ≥ from) 가운데 편집 진행에서 H0 이하에 성공하지 못한 첫 것(역할 순) */
  const lostOf = (okAt: Map<RoleId, number>, from: number): RoleBeat | null => {
    for (const role of level.roles) {
      const H0 = reports.find((r) => r && r.handovers.some((x) => x.roleId === role.id && x.ok))?.beat;
      if (H0 === undefined || H0 < from) continue;
      const H1 = okAt.get(role.id);
      if (H1 === undefined || H1 > H0) return { roleId: role.id, beat: H0 };
    }
    return null;
  };
  /** 두 연결 빼기 갈래(14단계 — 원래 '이미 신호' 거부·막는 연결이 계획 연결일 때만) */
  const dropPair = (b0: SignalLink): void => {
    const b1 = b0.beat;
    const e1: PlanEdit = { drop: [{ beat: b1, actor: b0.actor! }], put: [] };
    if (!meter.can((L - b1 + 1) * W_S)) {
      meter.miss();
      out.exhausted = true;
      return;
    }
    const r1 = run(e1, b1, L);
    if (r1.ok || r1.reason !== 'ACTUATOR_ALREADY_LINKED' || !r1.held) return;
    const h = r1.held;
    const hi = lastI.get(keyOf(h.beat, h.actor)) ?? -1;
    const origOk = !!reports[h.beat - 1]?.actions.some((x) => x.actorId === h.actor && !x.auto && x.ok);
    out.reblock = { beat: h.beat, actor: h.actor, tool: h.tool, entryIndex: hi, newly: !origOk };
    if (hi < 0) return;
    const drops = [{ beat: b1, actor: b0.actor! }, { beat: h.beat, actor: h.actor }].sort((x, y) => x.beat - y.beat);
    const e2: PlanEdit = { drop: drops, put: [] };
    const from = drops[0]!.beat;
    if (!meter.can((end - from + 1) * W_S)) {
      meter.miss();
      out.exhausted = true;
      return;
    }
    const r2 = run(e2, from, end);
    if (!r2.ok) {
      out.stillRejected = r2.reason;
      return;
    }
    out.lost = lostOf(r2.okAt, from);
    if (!out.lost) out.pair = { edit: copyEdit(e2) };
  };
  if (blocker0) dropPair(blocker0);
  if (out.pair || !values.length || out.exhausted) return out;
  // 15단계 [V3 보조] '막는 연결 빼기 + 래치 값 바꾸기' — 값 후보 순서대로(그 값의 작동기를 래치 박 시작에 막는 계획 연결이 있는 것만 — 없으면 단일 바꾸기 갈래)
  out.valuePair = null;
  out.valueTrials = [];
  for (let k = 0; k < values.length; k++) {
    const v = values[k]!;
    const bv = vBlockers[k] ?? null;
    const trial = { value: { ...v }, blocker: bv, ran: false, ok: false, reason: null as RejectReason | null, lost: null as RoleBeat | null };
    out.valueTrials.push(trial);
    if (!bv) continue;
    const e: PlanEdit = { drop: [{ beat: bv.beat, actor: bv.actor! }], put: [{ beat: L, actor: latch.actor, action: { ...v } }] };
    const from = Math.min(bv.beat, L);
    if (!meter.can((end - from + 1) * W_S)) {
      meter.miss();
      out.exhausted = true;
      break;
    }
    const r = run(e, from, end, v.actuator);
    trial.ran = true;
    trial.ok = r.ok;
    trial.reason = r.reason;
    if (!r.ok) continue;
    trial.lost = lostOf(r.okAt, from);
    if (trial.lost) continue;
    out.valuePair = { edit: copyEdit(e), value: { ...v }, blocker: bv };
    break;
  }
  return out;
}
