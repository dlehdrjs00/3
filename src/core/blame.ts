/**
 * 반사실 지목(counterfactual blame) — 안내 전용 (R-12.14, 7·8단계 결정).
 *
 * 실패 패널이 "어느 박의 어느 행동을 고치면 되는가"를 가리키도록, 계획에서 행동 하나를 뺐다고 치고 다시 계산해 본다.
 * 판정 값·규칙·상수(constants.ts)는 바꾸지 않는다. 엔진 판정 경로(engine.ts stepBeat·judge)를 그대로 불러 쓸 뿐이다.
 * 순수 함수: 입력(level·plan·sim)을 고치지 않으며 Date·Math.random 을 쓰지 않는다. 결과는 결정적이다.
 *
 * 세 함수:
 *  - blameRoleCue  : 교대(또는 사전 설치) 뒤 그 역할 부위 큐가 어긋난 원인 행동 하나(7단계 + 8단계 침입 장치·H=0·residual).
 *  - probeRelink   : 못·캠 연결을 다른 작동기에 걸었다고 치고 교대를 시험(7단계 + 8단계 위상 가정 시험 phaseFix·anySubposeOk).
 *  - blameSuspicion: 의심 한도 도달(SUSPICION)의 원인 행동 하나(8단계 새 함수 + 보완: 교대 보존·값 바꾸기 가정 시험).
 *  - probeWheelStart: 바퀴가 멈춰 교대가 실패할 때 교대 전 빈 박에 '가동'을 넣어(필요하면 기존 조정 위상도 바꿔) 교대를 시험(8단계 보완 B2).
 */
import type {
  Action,
  ActorId,
  BeatActions,
  BeatReport,
  BowTrack,
  CellRef,
  CueCheck,
  LevelData,
  Plan,
  RoleId,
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
  /** 8단계: culprit(없으면 culpritGroup)을 뺀 반사실 진행을 untilBeat 까지 이어 간 그 역할의 다음 큐 실패. 없거나 culprit·묶음이 없으면 null */
  residual: BlameResidual | null;
  /** 돌린 반사실 시뮬레이션 수(noop 제외, culpritGroup 시험 포함 — residual 이어 가기는 새 시뮬레이션이 아님) */
  sims: number;
  /** culprit 없이 maxSims·maxSimBeats 를 다 써서 시험하지 못한 후보가 남음 */
  exhausted: boolean;
  /** 반사실 진행에 쓴 박 수 합(F 까지만 — residual 이어 가기 박은 넣지 않음, 성능 참고) */
  simBeats: number;
  /**
   * 8단계 보완(I-c, opts.trackSuspicion 일 때만): culprit 을 뺀 반사실의 untilBeat 의심·실패 — blameSuspicion 의 '고쳐짐'과 같은 기준
   * (후보 박..untilBeat 에 실패 없음 · untilBeat 의심 < 한도 · 교대 보존 검사 통과)을 ok 로. 반사실이 culprit 박부터 판정 진행이 아니었으면
   * (H ≥ culprit 박 — 교대 전 박을 판정 없이 진행) · culprit 이 없거나 · 마지막 박 인사 판정이 걸리면 null.
   */
  culpritSuspicion: { beat: number; after: number | null; ok: boolean } | null;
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
}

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

/** 후보(들)의 (박, 배우)를 뺀 행동 — 박별 */
function dropMap(removed: readonly BlameStepCandidate[]): Map<number, ActorId[]> {
  const drop = new Map<number, ActorId[]>();
  for (const c of removed) drop.set(c.beat, [...(drop.get(c.beat) ?? []), c.actor]);
  return drop;
}

function actsWithout(idx: Map<number, BeatActions>, drop: Map<number, ActorId[]>, n: number): BeatActions {
  let acts: BeatActions = idx.get(n) ?? {};
  const d = drop.get(n);
  if (d) {
    acts = { ...acts };
    for (const a of d) delete acts[a];
  }
  return acts;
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

/**
 * 교대 보존 검사(B1): 의심 반사실이 '의심만 줄이고 역할 넘기기를 망가뜨리는' 처방이 되지 않게 한다.
 *  - 판정된 교대 시도 = 계획의 유효 교대 예약 중 원래 진행에서 교대 판정(HandoverCheck)이 나온 박. 역할 = 그 박 시작에 예약한 배우가 쥔 역할.
 *  - 편집 첫 박 b 에 대해, b 이하에서 이미 교대에 성공한 역할은 보지 않는다(편집은 박 끝에 적용되므로 b 박 교대에도 영향 없음).
 *  - 남은 역할마다 T = b 뒤 첫 성공 시도 박(없으면 b 뒤 첫 판정 시도 박), 그 교대 장치 G = T 박 시작 상태의 연결 작동기 중
 *    T 박 장면(q0~q3)에서 부위 창에 그림자가 닿는 것 + 그 못·캠 + 그 동력 바퀴.
 *  - 요구: 원래 T 에서 성공했으면 반사실도 T 이하에서 성공해야 하고, 원래 실패했어도 편집이 G 에 닿으면(설치·옮기기·연결·조정·가동·정지 대상)
 *    반사실이 T 이하에서 성공해야 한다 — 교대를 앞둔 장치를 건드려 의심만 줄이고 교대는 여전히 안 되면 그 역할은 결국 막힌다(MISSED_BUS).
 *  - 판정 없이(judge=false — 교대 판정은 판정 여부와 무관하게 늘 계산됨) 편집 첫 박부터 가장 늦은 T 까지 진행. 모든 요구가 채워지면 일찍 멈추고,
 *    편집 뒤 원래 진행과 상태가 같아지면(의심·인사 누적 제외) 남은 역할은 원래 결과를 따른다.
 */
interface GuardResult {
  /** 넣은 행동이 받아들여지지 않아 편집 자체가 성립하지 않음 */
  invalid: boolean;
  breaks: RoleBeat | null;
  /** 원래 실패하던 교대가 반사실에서 성공한 역할(요구된 것만) */
  secured: RoleBeat[];
  beats: number;
}

interface HandoverGuard {
  /** 역할별 판정된 교대 시도 박(오름차순) */
  attempts: Map<RoleId, number[]>;
  origOk: (roleId: RoleId, beat: number) => boolean;
  devices: (roleId: RoleId, beat: number) => DeviceSets;
  /** b 이후 편집에 요구되는 역할(T·원래 성공 여부·교대 장치) */
  pending: (b: number) => Array<{ roleId: RoleId; T: number; ok: boolean; dev: DeviceSets }>;
  check: (e: PlanEdit, touches: (d: DeviceSets) => boolean, budget: number) => GuardResult | null;
}

function handoverGuard(level: LevelData, plan: Plan, sim: BlameSim, idx: Map<number, BeatActions>): HandoverGuard {
  const reports = sim.reports;
  const states = sim.states;
  const origAt = new Map<number, BeatReport | null>();
  /** 원래 진행의 n 박 보고서(판정 보고서가 없으면 구조 states 에서 그 박만 다시 진행 — 교대 판정만 쓴다) */
  const origReport = (n: number): BeatReport | null => {
    if (n >= 1 && n <= reports.length) return reports[n - 1]!;
    if (origAt.has(n)) return origAt.get(n)!;
    const prev = states[n - 1];
    const r = prev && n >= 1 && n <= level.totalBeats ? stepBeat(level, prev, idx.get(n) ?? {}, { judge: false }).report : null;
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
    if (!d) {
      const role = levelIndex(level).role.get(roleId);
      const prev = states[n - 1];
      let bd: BlameDevices = { actuators: [], signals: [], wheels: [] };
      if (role && prev) {
        const linked = linkedActuators(prev);
        const rb = resolveBeat(level, prev, actionsForBeat(plan, n), n);
        const found = new Set<ToolId>();
        inWindow(level, ALL_Q.map((q) => sceneFromResolved(level, rb, q)), role.partId, prev, found, (id) => linked.has(id));
        bd = devicesOf(level, prev, found);
      }
      devMemo.set(k, (d = setsOf(bd)));
    }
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
      out.push({ roleId: role.id, T, ok: origOk(role.id, T), dev: devices(role.id, T) });
    }
    return out;
  };
  const origKeyAt = origKeys(states);
  const check = (e: PlanEdit, touches: (d: DeviceSets) => boolean, budget: number): GuardResult | null => {
    const b = editFirst(e);
    const last = editLast(e);
    const need = pending(b).filter((x) => x.ok || touches(x.dev));
    let beats = 0;
    // 넣은 행동은 받아들여져야 편집이 성립한다 — 요구된 역할이 없어도 넣은 박까지는 진행해 확인
    const until = Math.max(e.put.length ? Math.max(...e.put.map((x) => x.beat)) : b - 1, ...need.map((x) => x.T));
    if (until < b) return { invalid: false, breaks: null, secured: [], beats: 0 };
    if (until - b + 1 > budget) return null;
    const done = new Set<RoleId>();
    const secured: RoleBeat[] = [];
    let state = states[b - 1]!;
    for (let n = b; n <= until; n++) {
      const { state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: false });
      beats++;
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
  // 교대는 계획의 'handover' 예약으로만 일어난다 — 마지막 예약 박(≤ F)이 지나도 교대가 없으면 더 볼 것 없음
  let lastAttempt = 0;
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  plan.entries.forEach((e, i) => {
    if (lastIdx.get(keyOf(e.beat, e.actor)) === i && e.action?.type === 'handover' && e.beat <= F! && e.beat > lastAttempt) lastAttempt = e.beat;
  });
  let simBeats = 0;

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
   */
  const wantResidual = opts?.residual !== false;
  const track = !!opts?.trackSuspicion;
  const limitS = level.suspicionLimit;
  const needBow = !!level.bow && limit === level.totalBeats;
  const origSusp = (n: number) => (n >= 1 ? reports[n - 1]?.suspicionAfter ?? 0 : 0);
  type CF = { fixed: boolean; residual: BlameResidual | null; susp: { after: number | null; failed: boolean } | null };
  const NOT_FIXED: CF = { fixed: false, residual: null, susp: null };
  const counterfactual = (removed: readonly BlameStepCandidate[], trackS = false, forceJudge = false): CF => {
    const b = Math.min(...removed.map((c) => c.beat));
    const drop = dropMap(removed);
    // I-c: 의심을 세려면 b 부터 판정 진행이어야 한다(H < b, 또는 forceJudge — 교대 전 박도 판정. 교대·역할 큐 결과는 같다)
    // — 시작 상태의 의심은 판정 보고서로 맞춘다
    const tS = trackS && (forceJudge || H! < b) && !needBow;
    let state: SimState = tS ? { ...sim.states[b - 1]!, suspicion: origSusp(b - 1) } : sim.states[b - 1]!;
    // b 전에 이미 교대했으면(또는 사전 설치 역할이면) 그 교대는 그대로(같은 상태) — 성공은 역할마다 한 번뿐
    let hNew: number | null = H! < b ? H! : null;
    let residual: BlameResidual | null = null;
    let failed = false;
    const done = (fixed: boolean, after: number | null): CF => ({ fixed, residual, susp: tS ? { after, failed } : null });
    for (let n = b; n <= limit; n++) {
      const { state: s, report } = stepBeat(level, state, actsWithout(idx, drop, n), { judge: forceJudge || hNew !== null });
      if (n <= F! && !forceJudge) simBeats++;
      if (tS && report.failures.length) failed = true;
      if (report.handovers.some((h) => h.roleId === roleId && h.ok)) hNew = n;
      else if (hNew !== null && !residual) {
        const cc = roleCueFail(report, roleId);
        if (cc) {
          if (n <= F!) return NOT_FIXED;
          residual = { beat: n, kind: cueKind(cc) };
          if (!tS || failed) return done(true, null);
        }
      }
      if (n <= F!) {
        if (hNew === null && n >= lastAttempt) return NOT_FIXED; // 교대 예약이 더 없음 → 교대 실패
        if (n < F!) {
          const ok = origKeyAt(n);
          if (ok !== null && ok === mechKey(s)) return NOT_FIXED; // 원래 진행과 합류 → F 에서 원래처럼 실패
        }
      }
      if (n >= F! && !wantResidual && !tS) return done(true, null);
      if (n >= F! && n < limit) {
        const ok = origKeyAt(n);
        if (ok !== null && ok === mechKey(s)) {
          if (!residual) residual = origResidual(n + 1, limit);
          if (!tS) return done(true, null);
          // 합류: 남은 박의 의심 증가·실패는 원래와 같다(SUSPICION 은 다시 셈)
          for (let m = n + 1; m <= limit && !failed; m++) failed = reports[m - 1]!.failures.some((f) => f.reason !== 'SUSPICION');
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

  const len = (c: BlameStepCandidate) => F! - c.beat + 1;
  let culprit: BlameCandidate | null = null;
  let residual: BlameResidual | null = null;
  let cfSusp: CF['susp'] = null;
  let sims = 0;
  let exhausted = false;
  for (let k = 0; k < cands.length; k++) {
    const c = cands[k]!;
    if (c.noop || culprit) continue;
    // 침입 후보 몫(이 D 후보 뒤의 아직 시험 안 한 비 noop 침입 후보, 최근 것부터 INTRUDER_RESERVE 개)
    let resSims = 0;
    let resBeats = 0;
    if (c.via === 'device') {
      for (let j = k + 1; j < cands.length && resSims < INTRUDER_RESERVE; j++) {
        const x = cands[j]!;
        if (x.noop || x.via !== 'intruder') continue;
        resSims++;
        resBeats += len(x);
      }
    }
    if (sims + 1 + resSims > maxSims || simBeats + len(c) + resBeats > maxSimBeats) {
      exhausted = true;
      continue;
    }
    sims++;
    c.tested = true;
    const r = counterfactual([c], track);
    c.fixes = r.fixed;
    if (r.fixed) {
      culprit = c;
      residual = wantResidual ? r.residual : null;
      cfSusp = r.susp;
    }
  }
  if (culprit) exhausted = false;
  // I-c: culprit 반사실의 의심·실패 + 교대 보존 검사(blameSuspicion 과 같은 '고쳐짐' 기준)
  let culpritSuspicion: BlameResult['culpritSuspicion'] = null;
  // culprit 이 교대 전이라(H ≥ culprit 박) 판정 없이 진행했으면 culprit 하나만 판정 진행으로 다시(시험 결과는 같고 의심만 더 셈 — simBeats 에 넣지 않음)
  if (culprit && track && !cfSusp && !needBow) cfSusp = counterfactual([culprit], true, true).susp;
  if (culprit && cfSusp) {
    const cu: BlameCandidate = culprit;
    let ok = !cfSusp.failed && cfSusp.after !== null && cfSusp.after < limitS;
    if (ok) {
      const g = handoverGuard(level, plan, sim, idx).check({ drop: [{ beat: cu.beat, actor: cu.actor }], put: [] }, (d) => touchesDevices(cu.action, d), Infinity);
      ok = !!g && !g.invalid && !g.breaks;
    }
    culpritSuspicion = { beat: limit, after: cfSusp.failed ? null : cfSusp.after, ok };
  }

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
      if (!lead.tested || lead.fixes !== false) continue;
      const pre = cands.filter((x) => restates(lead, x));
      if (!pre.length) continue;
      const post: BlameCandidate[] = later.filter((x) => restates(lead, x)).map((x) => ({ ...x, via: lead.via }));
      const rs = [...pre, ...post].sort((x, y) => x.beat - y.beat || x.entryIndex - y.entryIndex);
      if (sims >= maxSims || simBeats + len(lead) > maxSimBeats) break;
      sims++;
      const r = counterfactual([lead, ...rs]);
      if (r.fixed) {
        culpritGroup = { lead, restatements: rs };
        residual = wantResidual ? r.residual : null;
        break;
      }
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
    residual,
    sims,
    exhausted,
    simBeats,
    culpritSuspicion,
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
 *    교대 시도가 거부되면(교대 판정 없음) handoverOk=false·빈 IoU·phaseFix=null·anySubposeOk=false.
 *  - [8단계 G4] anySubposeOk = 그 교대 판정의 지정 서브포즈 장치 IoU 중 0.80(HANDOVER_IOU_MIN) 이상이 하나라도 있었나.
 *  - [8단계 G4] 위상 가정 시험: 연결이 받아들여졌고 교대가 실패했으며 그 연결의 동력원이 교대 박 시작에 가동 중인 바퀴면,
 *    교대 박 시작 상태(다시 진행한 states[교대 박 − 1])에서 그 바퀴의 위상만 p(0..주기−1 오름차순, 원래 위상 제외)로 바꾼 가정으로
 *    교대 박을 다시 판정(judge=false)해 처음 성공한 p 를 phaseFix 로 돌려준다(없으면 null). 계획·입력은 바꾸지 않는다 — 안내용 가정.
 *    같은 효과의 실제 계획: 교대 전 빈 박(교대 박 − 1 등, 그 바퀴에 손이 닿는 배우)에 '조정(주기 그대로·위상 p)'을 넣으면 그 박 끝에 적용되어
 *    교대 박 시작 상태의 위상이 p 가 된다(R-5.9).
 */
export function probeRelink(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  entryIndex: number,
  newActuator: ToolId,
  opts?: { roleId?: RoleId; handoverBeat?: number },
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

  const newAction: Action = { ...e.action, actuator: newActuator };
  const source = e.action.source;
  const idx = indexPlan(plan);
  let state = start;
  let attachOk = false;
  for (let n = b; n <= hb; n++) {
    let acts: BeatActions = idx.get(n) ?? {};
    if (n === b) acts = { ...acts, [e.actor]: newAction };
    const { state: s, report } = stepBeat(level, state, acts, { judge: false });
    if (n === b) attachOk = accepted(report, e.actor, 'attach');
    if (n === hb) {
      const h = report.handovers.find((x) => x.roleId === roleId);
      const handoverOk = !!h && h.ok;
      const deviceIoU = h ? [...h.deviceIoU] : [];
      let phaseFix: RelinkPhaseFix | null = null;
      const w = state.wheels[source];
      if (h && !handoverOk && attachOk && ix.wheel.has(source) && w && w.running && w.period > 0) {
        for (let p = 0; p < w.period; p++) {
          if (p === w.phase) continue;
          const alt = cloneState(state);
          alt.wheels[source]!.phase = p;
          const h2 = stepBeat(level, alt, acts, { judge: false }).report.handovers.find((x) => x.roleId === roleId);
          if (h2 && h2.ok) {
            phaseFix = { wheel: source, period: w.period, phase: p };
            break;
          }
        }
      }
      return {
        roleId,
        handoverBeat: hb,
        attachOk,
        handoverOk,
        deviceIoU,
        roleIoU: h ? [...h.roleIoU] : [],
        phaseFix,
        anySubposeOk: deviceIoU.some((v) => v >= HANDOVER_IOU_MIN),
      };
    }
    state = s;
  }
  return null;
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
 *  - 그 박 시작 상태나 교대 판정이 없으면 null. 입력은 바꾸지 않는다.
 */
export function probeWheelStart(
  level: LevelData,
  plan: Plan,
  sim: BlameSim,
  roleId: RoleId,
  handoverBeat: number,
  wheel: SourceId,
  opts?: { actors?: readonly ActorId[]; maxSimBeats?: number; relink?: { entryIndex: number; actuators: readonly ToolId[] } },
): WheelStartProbe | null {
  const ix = levelIndex(level);
  const spec = ix.wheel.get(wheel);
  const Ha = handoverBeat;
  if (!spec || !ix.role.has(roleId) || !Number.isInteger(Ha) || Ha < 2 || !sim.states[Ha - 1]) return null;
  const idx = indexPlan(plan);
  const maxSimBeats = opts?.maxSimBeats ?? Infinity;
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
  let tries = 0;
  let simBeats = 0;
  let exhausted = false;
  /** 편집을 넣은 계획으로 교대 박까지 진행 → 넣은 행동이 모두 받아들여지고 교대 성공? (예산 넘으면 null) */
  const test = (e: PlanEdit): boolean | null => {
    const b = editFirst(e);
    if (simBeats + (Ha - b + 1) > maxSimBeats) return null;
    tries++;
    let state = sim.states[b - 1]!;
    for (let n = b; n <= Ha; n++) {
      const { state: s, report } = stepBeat(level, state, editedActs(idx, e, n), { judge: false });
      simBeats++;
      if (!putsAccepted(e, n, report)) return false;
      if (n === Ha) return report.handovers.some((h) => h.roleId === roleId && h.ok);
      state = s;
    }
    return false;
  };
  const startAct: Action = { type: 'start', wheel };
  const out: WheelStartProbe = { roleId, handoverBeat: Ha, wheel, start: null, retune: null, relinked: null, tries: 0, simBeats: 0, exhausted: false };
  const done = (): WheelStartProbe => ({ ...out, tries, simBeats, exhausted: out.start || out.retune || out.relinked ? false : exhausted });
  for (const sl of slots) {
    const r = test({ drop: [], put: [{ beat: sl.beat, actor: sl.actor, action: startAct }] });
    if (r === null) {
      exhausted = true;
      return done();
    }
    if (r) {
      out.start = sl;
      return done();
    }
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
        if (r) {
          out.retune = { entryIndex: tn.i, beat: tn.beat, actor: tn.actor, period: tn.period, phase: p, start: sl };
          return done();
        }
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
        if (r) {
          out.relinked = { entryIndex: rl.entryIndex, beat: le.beat, actor: le.actor, actuator: act, start: sl };
          return done();
        }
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
  const guard = handoverGuard(level, plan, sim, idx);
  const base: SuspicionCandidate[] = stepBuilder(plan, sim)(1, failBeat, () => true).map((c) => ({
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
  const counterfactual = (c: SuspicionCandidate): { ok: boolean; after: number | null } => {
    const b = c.beat;
    const edit = editOf(c);
    let state: SimState = { ...sim.states[b - 1]!, suspicion: origSusp(b - 1) };
    if (needBow) state = { ...state, bowTrack: replayBowTrack(reports, b - 1) };
    for (let n = b; n <= failBeat; n++) {
      const { state: s, report } = stepBeat(level, state, editedActs(idx, edit, n), { judge: true });
      simBeats++;
      if (report.failures.length) return { ok: false, after: null };
      if (!needBow && n < failBeat) {
        const ok = origKeyAt(n);
        if (ok !== null && ok === mechKey(s)) {
          // 합류: 남은 박의 의심 증가·실패는 원래와 같다(SUSPICION 은 다시 셈)
          const after = s.suspicion + (origSusp(failBeat) - origSusp(n));
          let other = false;
          for (let m = n + 1; m <= failBeat && !other; m++) other = reports[m - 1]!.failures.some((f) => f.reason !== 'SUSPICION');
          return { ok: !other && after < limitS, after };
        }
      }
      state = s;
    }
    return { ok: state.suspicion < limitS, after: state.suspicion };
  };

  // 원래 계획에서 failBeat 전에 이미 난 실패(MISSED_BUS 등)의 첫 박 — 그 뒤 박의 후보는 빼도 그 실패가 그대로라 고쳐질 수 없다
  let preFail = Infinity;
  for (let n = 1; n < failBeat && preFail === Infinity; n++) if (reports[n - 1]!.failures.length) preFail = n;

  const maxProbeBeats = opts?.maxProbeBeats ?? Infinity;
  let culprit: SuspicionCandidate | null = null;
  let after: number | null = null;
  let secured: RoleBeat[] = [];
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
    // B1 교대 보존 검사(판정 없는 진행 — 싸다). 걸리면 판정 진행 없이 '안 고쳐짐'
    const g = guard.check(editOf(c), (d) => touchesDevices(c.action, d), maxProbeBeats - probeBeats);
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
    sims++;
    const r = counterfactual(c);
    c.fixes = r.ok;
    c.after = r.after;
    if (r.ok) {
      culprit = c;
      after = r.after;
      secured = g.secured;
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
  };
}
