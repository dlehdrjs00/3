/**
 * 반사실 지목(counterfactual blame) — 안내 전용 (R-12.14, 7단계 결정).
 *
 * 실패 패널이 "어느 박의 어느 행동을 고치면 되는가"를 가리키도록, 계획에서 행동 하나를 뺐다고 치고 다시 계산해 본다.
 * 판정 값·규칙·상수(constants.ts)는 바꾸지 않는다. 엔진 판정 경로(engine.ts stepBeat·judge)를 그대로 불러 쓸 뿐이다.
 * 순수 함수: 입력(level·plan·sim)을 고치지 않으며 Date·Math.random 을 쓰지 않는다. 결과는 결정적이다.
 */
import type {
  Action,
  ActorId,
  BeatActions,
  BeatReport,
  CellRef,
  CueCheck,
  LevelData,
  Plan,
  RoleId,
  SimResult,
  SimState,
  SourceId,
  ToolId,
} from './types';
import { stepBeat } from './engine';
import { actionsForBeat, indexPlan } from './plan';
import { designatedOf, levelIndex } from './resolve';
import { sceneAt } from './scene';
import { devicesInWindow, linkedActuators } from './judge';
import { stableStringify } from './stable';

/** 반사실 지목 후보가 되는 행동 종류 */
export type BlameActionKind = 'stop' | 'start' | 'tune' | 'shift' | 'install' | 'attach';

/** 후보 박 시작 상태(states[박 − 1])에서 그 행동 대상의 값 — 처방 문구('그 전 값 …', '원래 자리(…)')용 */
export type BlameBefore =
  | { kind: 'wheel'; wheel: SourceId; period: number; phase: number; running: boolean }
  | { kind: 'actuator'; actuator: ToolId; cell: CellRef | null };

export interface BlameCandidate {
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

/** H 박 교대 때 그 역할 장치(대상 장치 D) */
export interface BlameDevices {
  /** 장치 마스크에 든 연결 작동기(비고정·신호 ≥ 1·지정 서브포즈에 부위 창에 닿음), level.tools 순 */
  actuators: ToolId[];
  /** 그 작동기에 걸린 신호 도구(못·캠), level.tools 순 */
  signals: ToolId[];
  /** 그 신호의 동력 바퀴, level.wheels 순 */
  wheels: SourceId[];
}

export interface BlameResult {
  roleId: RoleId;
  /** H: 그 역할의 (가장 최근) 성공한 교대 박 */
  handoverBeat: number;
  /** F: H 뒤 그 역할 부위 큐가 처음 실패한 박 */
  failBeat: number;
  failKind: 'required' | 'hold';
  /** F 박의 그 역할 실패 큐 */
  failCue: CueCheck;
  devices: BlameDevices;
  /** 박 내림차순(같은 박이면 계획 순서) */
  candidates: BlameCandidate[];
  /** 처음으로 '고쳐짐'이 나온 후보(최근 것 우선). 없으면 null */
  culprit: BlameCandidate | null;
  /**
   * 보조 정보(계약 밖 추가, culprit 이 null 일 때만): 시험한 후보 lead 와 그 뒤의 '같은 값 다시 하기' noop 들(restatements: 같은 바퀴·같은 종류·
   * 같은 값)을 함께 빼면 고쳐짐. 예: M7 = 24박 조정 + 26박 같은 값 재조정 — 24박만 빼면 26박 조정이 같은 값을 다시 걸어 안 고쳐진다.
   */
  culpritGroup: { lead: BlameCandidate; restatements: BlameCandidate[] } | null;
  /** 돌린 반사실 시뮬레이션 수(noop 제외, culpritGroup 시험 포함) */
  sims: number;
  /** culprit 없이 maxSims·maxSimBeats 를 다 써서 시험하지 못한 후보가 남음 */
  exhausted: boolean;
  /** 반사실 진행에 쓴 박 수 합(성능 참고) */
  simBeats: number;
}

export interface BlameOptions {
  /** 반사실 시뮬레이션 최대 횟수(기본 8) */
  maxSims?: number;
  /** F 를 이 박 이하에서만 찾는다(기본: sim.reports 끝). 실패 패널의 실패 박을 넘기면 된다 */
  untilBeat?: number;
  /**
   * 반사실 진행 박 수 예산(기본 제한 없음 — 결정적인 상한). 다음 시험의 최대 진행 길이(F − 후보 박 + 1)가 남은 예산을 넘으면
   * 그 시험부터 하지 않는다(exhausted). 판정 1박 ≈ 1~2ms 라 UI 는 150 안팎이면 체감 지연 없이 끝난다.
   */
  maxSimBeats?: number;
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
}

/** blameRoleCue·probeRelink 가 읽는 시뮬레이션 결과(같은 계획). states 는 판정 없는(judge=false) 상태여도 된다 — 아래 계약 참고 */
export type BlameSim = Pick<SimResult, 'states' | 'reports'>;

const BLAME_KINDS: ReadonlySet<string> = new Set<BlameActionKind>(['stop', 'start', 'tune', 'shift', 'install', 'attach']);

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

/** H 박 교대 장치 D (R-5.8·R-12.6 장치 마스크: 박 시작 상태 기준) */
function handoverDeviceSet(level: LevelData, plan: Plan, prev: SimState, roleId: RoleId, H: number): BlameDevices {
  const ix = levelIndex(level);
  const role = ix.role.get(roleId)!;
  const linked = linkedActuators(prev);
  const acts = actionsForBeat(plan, H);
  const inMask = new Set<ToolId>();
  for (const q of designatedOf(role)) {
    for (const id of devicesInWindow(level, sceneAt(level, prev, acts, H, q), role.partId)) {
      const a = prev.actuators[id];
      if (a && !a.fixed && linked.has(id)) inMask.add(id);
    }
  }
  const sigs = new Set<ToolId>();
  const wheels = new Set<SourceId>();
  for (const sg of Object.values(prev.signals)) {
    if (!inMask.has(sg.actuatorId) || sg.type === 'latch') continue;
    sigs.add(sg.toolId);
    if (ix.wheel.has(sg.sourceId)) wheels.add(sg.sourceId);
  }
  const byTools = (set: Set<string>) => {
    const out = level.tools.filter((t) => set.has(t.id)).map((t) => t.id);
    for (const id of set) if (!out.includes(id)) out.push(id);
    return out;
  };
  return {
    actuators: byTools(inMask),
    signals: byTools(sigs),
    wheels: level.wheels.filter((w) => wheels.has(w.id)).map((w) => w.id),
  };
}

function touchesDevices(a: Action, d: { actuators: ReadonlySet<string>; wheels: ReadonlySet<string> }): boolean {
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

/**
 * 반사실 지목: 그 역할의 교대 뒤 부위 큐 실패를 일으킨 계획 행동 하나를 찾는다(안내 전용 — 판정 값·규칙을 바꾸지 않음).
 *
 * 정의(7단계 계약, R-12.14):
 *  - H = sim 에서 그 역할의 (가장 최근) 성공한 교대 박(HandoverCheck.ok). 없으면 null.
 *  - F = H 뒤(박 > H, ≤ opts.untilBeat) 그 역할 부위 큐(cueChecks 중 그 역할의 'required'·'hold' 항목)가 처음 실패한 박. 없으면 null.
 *    failKind = 그 큐의 종류('required' | 'hold').
 *  - 대상 장치 D = H 박 시작 상태(states[H − 1])에서 장치 마스크에 든 연결 작동기(비고정, 신호 ≥ 1, 지정 서브포즈 장면에서
 *    부위 창에 그림자가 닿음 — R-5.8·R-12.6) + 그 작동기에 걸린 신호 도구(못·캠) + 그 동력 바퀴.
 *  - 후보 = 계획에서 받아들여진(그 박 보고서에서 거부되지 않은) 유효 항목((박, 배우) 키의 마지막) 중 박 < F 이고 종류가
 *    stop·start·tune·shift·install·attach 이며 대상이 D 에 닿는 것(tune/start/stop = 바퀴, shift = 작동기, install = 설치 도구,
 *    attach = 작동기 또는 동력원). 박 내림차순, 같은 박이면 계획 순서(entryIndex 오름차순).
 *  - noop: 그 박 시작 상태(states[박 − 1])의 주기·위상과 같은 tune, 이미 가동 중인 바퀴의 start, 이미 멈춘 바퀴의 stop
 *    (같은 박에 같은 바퀴를 건드리는 다른 받아들여진 행동이 있으면 noop 으로 보지 않음). 시뮬레이션하지 않고 fixes = false.
 *  - 반사실 검사: 후보의 (박, 배우) 항목을 뺀 계획(그 배우는 그 박 대기)으로 sim.states[후보 박 − 1] 부터 F 박까지 stepBeat 로
 *    다시 진행한다(결정적이므로 그 앞 상태는 같다 — 처음부터 돌리지 않음. 교대 뒤 박은 judge=true).
 *    '고쳐짐' = 그 역할의 교대가 여전히 성공하고(박이 바뀌어도 됨, F 이하) 그 새 교대 박 뒤 F 박까지 그 역할 부위 큐가 모두 통과.
 *    다시 진행한 상태가 원래 상태와 같아지면(의심·인사 누적 제외) 그 뒤는 원래와 같으므로 F 에서 실패 — 일찍 '안 고쳐짐'.
 *  - 최근 후보부터 시험해 첫 '고쳐짐' = culprit(그 뒤 후보는 시험하지 않음 — fixes = null). opts.maxSims(기본 8)까지만 시험하고,
 *    다 써도 없으면 culprit = null·exhausted = true. opts.maxSimBeats(기본 없음)는 진행 박 수 예산(결정적 상한).
 *  - culprit 이 없고 시도 수가 남으면 보조로 culpritGroup(시험한 후보 + 그 뒤 같은 값 noop 재진술을 함께 뺌)을 찾는다 — 계약 밖 추가 정보.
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

  // H: limit 이하에서 그 역할의 성공한 교대(성공은 역할마다 한 번뿐이지만 '가장 최근'으로 찾는다)
  let H: number | null = null;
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
  const failKind: 'required' | 'hold' = failCue.kind === 'hold' ? 'hold' : 'required';

  const prevH = sim.states[H - 1];
  if (!prevH) return null;
  const devices = handoverDeviceSet(level, plan, prevH, roleId, H);
  const dset = { actuators: new Set(devices.actuators), wheels: new Set(devices.wheels) };

  // 유효 항목: (박, 배우) 키의 마지막
  const lastIdx = new Map<string, number>();
  plan.entries.forEach((e, i) => lastIdx.set(keyOf(e.beat, e.actor), i));
  const effective = (i: number) => lastIdx.get(keyOf(plan.entries[i]!.beat, plan.entries[i]!.actor)) === i;

  const cands: BlameCandidate[] = [];
  plan.entries.forEach((e, i) => {
    if (!effective(i) || !Number.isInteger(e.beat) || e.beat < 1 || e.beat >= F!) return;
    const a = e.action;
    if (!a || !BLAME_KINDS.has(a.type) || !touchesDevices(a, dset)) return;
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
    cands.push({ entryIndex: i, beat: e.beat, actor: e.actor, action: a, noop, tested: false, fixes: noop ? false : null, before });
  });
  cands.sort((x, y) => y.beat - x.beat || x.entryIndex - y.entryIndex);

  const idx = indexPlan(plan);
  const origKey = new Map<number, string>();
  const origKeyAt = (n: number): string | null => {
    const s = sim.states[n];
    if (!s) return null;
    let k = origKey.get(n);
    if (k === undefined) origKey.set(n, (k = mechKey(s)));
    return k;
  };
  // 교대는 계획의 'handover' 예약으로만 일어난다 — 마지막 예약 박(≤ F)이 지나도 교대가 없으면 더 볼 것 없음
  let lastAttempt = 0;
  plan.entries.forEach((e, i) => {
    if (effective(i) && e.action?.type === 'handover' && e.beat <= F! && e.beat > lastAttempt) lastAttempt = e.beat;
  });
  let simBeats = 0;

  /**
   * 후보(들)를 뺀 계획으로 (가장 이른 후보 박 − 1) 상태부터 F 까지 다시 진행 → 고쳐졌는가.
   * 교대 전 박은 judge=false 로 진행한다(교대 판정은 판정 여부와 무관하게 늘 계산되고, 부위 큐는 교대 뒤만 보며,
   * judge 가 바꾸는 것은 의심·인사 누적뿐이라 뒤 박의 부위 큐·교대 판정에 영향이 없다) — judge=true 로 끝까지 돌린 것과 같은 답.
   */
  const counterfactual = (removed: readonly BlameCandidate[]): boolean => {
    const b = Math.min(...removed.map((c) => c.beat));
    const drop = new Map<number, ActorId[]>();
    for (const c of removed) drop.set(c.beat, [...(drop.get(c.beat) ?? []), c.actor]);
    let state = sim.states[b - 1]!;
    // b 전에 이미 교대했으면 그 교대는 그대로(같은 상태) — 성공은 역할마다 한 번뿐
    let hNew: number | null = H! < b ? H! : null;
    for (let n = b; n <= F!; n++) {
      let acts: BeatActions = idx.get(n) ?? {};
      const d = drop.get(n);
      if (d) {
        acts = { ...acts };
        for (const a of d) delete acts[a];
      }
      const { state: s, report } = stepBeat(level, state, acts, { judge: hNew !== null });
      simBeats++;
      if (report.handovers.some((h) => h.roleId === roleId && h.ok)) hNew = n;
      else if (hNew !== null && roleCueFail(report, roleId)) return false;
      if (hNew === null && n >= lastAttempt) return false; // 교대 예약이 더 없음 → 교대 실패
      if (n < F!) {
        const ok = origKeyAt(n);
        if (ok !== null && ok === mechKey(s)) return false; // 원래 진행과 합류 → F 에서 원래처럼 실패
      }
      state = s;
    }
    return hNew !== null;
  };

  let culprit: BlameCandidate | null = null;
  let sims = 0;
  let exhausted = false;
  for (const c of cands) {
    if (c.noop || culprit) continue;
    if (sims >= maxSims || simBeats + (F - c.beat + 1) > maxSimBeats) {
      exhausted = true;
      continue;
    }
    sims++;
    c.tested = true;
    c.fixes = counterfactual([c]);
    if (c.fixes) culprit = c;
  }
  if (culprit) exhausted = false;

  // 보조(계약 밖, 추가 정보): 하나만 빼서 안 고쳐졌으면, 시험한 후보와 그 뒤 '같은 값 다시 하기'(noop 재진술: 같은 바퀴·같은 종류·같은 값)를
  // 함께 뺀 계획을 남은 시도 수 안에서 시험한다(M7: 24박 조정 + 26박 같은 값 재조정). culprit 은 그대로 null.
  let culpritGroup: BlameResult['culpritGroup'] = null;
  if (!culprit) {
    const restates = (lead: BlameCandidate, x: BlameCandidate): boolean => {
      if (!x.noop || x.beat <= lead.beat || x.action.type !== lead.action.type) return false;
      const a = lead.action;
      const b = x.action;
      if (a.type === 'tune' && b.type === 'tune') return a.wheel === b.wheel && a.period === b.period && a.phase === b.phase;
      if ((a.type === 'stop' && b.type === 'stop') || (a.type === 'start' && b.type === 'start')) return a.wheel === b.wheel;
      return false;
    };
    for (const lead of cands) {
      if (!lead.tested || lead.fixes !== false) continue;
      const rs = cands.filter((x) => restates(lead, x));
      if (!rs.length) continue;
      if (sims >= maxSims || simBeats + (F - lead.beat + 1) > maxSimBeats) break;
      sims++;
      if (counterfactual([lead, ...rs])) {
        culpritGroup = { lead, restatements: rs };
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
    candidates: cands,
    culprit,
    culpritGroup,
    sims,
    exhausted,
    simBeats,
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
 *    교대 시도가 거부되면(교대 판정 없음) handoverOk=false·빈 IoU.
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
      return {
        roleId,
        handoverBeat: hb,
        attachOk,
        handoverOk: !!h && h.ok,
        deviceIoU: h ? [...h.deviceIoU] : [],
        roleIoU: h ? [...h.roleIoU] : [],
      };
    }
    state = s;
  }
  return null;
}
