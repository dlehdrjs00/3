/**
 * 박 해결의 순수한 앞부분 (R-12.1 의 1~3단계): 행동 검증 → 신호 계산 → 서브포즈 자세.
 * scene.ts(장면)와 engine.ts(상태 진행)가 함께 쓴다. 상태를 바꾸지 않는다.
 */
import type {
  Action,
  ActionResult,
  ActorId,
  ActorSpec,
  BeatActions,
  CellRef,
  CueSpec,
  ExitRef,
  ExitSpec,
  LevelData,
  PartId,
  PartSpec,
  RejectReason,
  RoleId,
  RoleSpec,
  SimState,
  SourceId,
  Subpose,
  ToolId,
  ToolSpec,
  WheelSpec,
} from './types';
import { REACH, RUN_STEPS, SNAP_PROFILE, WALK_STEPS } from './constants';
import { cellAnchor, cellIn, chebyshev, inGrid, lerp3, sameCell, type Vec3 } from './geom';
import { partTargetP, roleRequired } from './choreo';
import { boundExitMessage, cellLabel, describeAction, josa, rejectMessage } from './messages';

// ───────────────────────────── 레벨 색인 ─────────────────────────────

export interface LevelIndex {
  actor: Map<ActorId, ActorSpec>;
  role: Map<RoleId, RoleSpec>;
  part: Map<PartId, PartSpec>;
  tool: Map<ToolId, ToolSpec>;
  wheel: Map<SourceId, WheelSpec>;
  cue: Map<SourceId, CueSpec>;
  exit: Map<string, ExitSpec>;
}

interface IndexEntry {
  ix: LevelIndex;
  arrays: unknown[][];
  lengths: number[];
}

const indexCache = new WeakMap<LevelData, IndexEntry>();

function levelArrays(level: LevelData): unknown[][] {
  return [level.actors, level.roles, level.parts, level.tools, level.wheels, level.cues, level.exits];
}

/**
 * 레벨 색인. 배열이 바뀌었거나(교체·추가·삭제) 처음이면 다시 만든다.
 * 항목 객체는 참조로 담기므로 필드 수정은 그대로 반영된다.
 */
export function levelIndex(level: LevelData): LevelIndex {
  const arrays = levelArrays(level);
  const e = indexCache.get(level);
  if (e && e.arrays.every((a, k) => a === arrays[k] && a.length === e.lengths[k])) return e.ix;
  const ix: LevelIndex = {
    actor: new Map(level.actors.map((a) => [a.id, a])),
    role: new Map(level.roles.map((r) => [r.id, r])),
    part: new Map(level.parts.map((p) => [p.id, p])),
    tool: new Map(level.tools.map((t) => [t.id, t])),
    wheel: new Map(level.wheels.map((w) => [w.id, w])),
    cue: new Map(level.cues.map((c) => [c.id, c])),
    exit: new Map(level.exits.map((x) => [x.id, x])),
  };
  indexCache.set(level, { ix, arrays, lengths: arrays.map((a) => a.length) });
  return ix;
}

/** 마감이 있는 배우 (잠금 조건, R-12.5) */
export function deadlineActors(level: LevelData): ActorId[] {
  return level.actors.filter((a) => a.deadlineBeat != null).map((a) => a.id);
}

/** 지정 서브포즈(비어 있으면 4개 모두) */
export function designatedOf(role: RoleSpec): Subpose[] {
  return role.designatedSubposes.length > 0 ? role.designatedSubposes : [0, 1, 2, 3];
}

export function isExitRef(x: unknown): x is ExitRef {
  return !!x && typeof x === 'object' && typeof (x as ExitRef).exit === 'string';
}

export function isCellRef(x: unknown): x is CellRef {
  return (
    !!x &&
    typeof x === 'object' &&
    typeof (x as CellRef).r === 'number' &&
    typeof (x as CellRef).c === 'number'
  );
}

function mod(a: number, m: number): number {
  const r = a % m;
  return r < 0 ? r + m : r;
}

/** 칸에 있는 작동기 id (level.tools 순) */
export function actuatorAt(level: LevelData, state: SimState, cell: CellRef, except?: ToolId): ToolId | null {
  for (const t of level.tools) {
    if (t.type !== 'actuator' || t.id === except) continue;
    const a = state.actuators[t.id];
    if (a && sameCell(a.cell, cell)) return t.id;
  }
  // 레벨 도구 목록에 없는 작동기(비정상 데이터)도 확인
  for (const id of Object.keys(state.actuators)) {
    if (id === except || levelIndex(level).tool.has(id)) continue;
    const a = state.actuators[id]!;
    if (sameCell(a.cell, cell)) return id;
  }
  return null;
}

export function signalOnActuator(state: SimState, actuatorId: ToolId): ToolId | null {
  for (const id of Object.keys(state.signals)) if (state.signals[id]!.actuatorId === actuatorId) return id;
  return null;
}

// ───────────────────────────── 행동 검증 ─────────────────────────────

/** 같은 박 안에서 앞선 배우가 이미 차지한 것 (R-12.1 1단계, 배열 순) */
export interface BeatOverlay {
  arrivals: CellRef[];
  deviceCells: CellRef[];
  linked: Set<ToolId>;
  shifted: Set<ToolId>;
  tunedPeriod: Map<SourceId, number>;
  camAttach: Map<SourceId, number[]>;
}

export function emptyOverlay(): BeatOverlay {
  return {
    arrivals: [],
    deviceCells: [],
    linked: new Set(),
    shifted: new Set(),
    tunedPeriod: new Map(),
    camAttach: new Map(),
  };
}

/** 검증 통과한 행동을 overlay 에 반영 */
export function claimOverlay(level: LevelData, ov: BeatOverlay, action: Action): void {
  switch (action.type) {
    case 'move': {
      const last = action.path[action.path.length - 1];
      if (isCellRef(last)) ov.arrivals.push({ r: last.r, c: last.c });
      break;
    }
    case 'install':
      ov.deviceCells.push({ r: action.cell.r, c: action.cell.c });
      break;
    case 'shift':
      ov.deviceCells.push({ r: action.cell.r, c: action.cell.c });
      ov.shifted.add(action.actuator);
      break;
    case 'attach': {
      ov.linked.add(action.actuator);
      const tool = levelIndex(level).tool.get(action.tool);
      if (tool && tool.type === 'cam') {
        const list = ov.camAttach.get(action.source) ?? [];
        list.push(tool.period);
        ov.camAttach.set(action.source, list);
      }
      break;
    }
    case 'tune':
      ov.tunedPeriod.set(action.wheel, action.period);
      break;
    default:
      break;
  }
}

/**
 * 행동 검증. ov 가 있으면 같은 박 앞선 배우의 차지와도 충돌 검사한다.
 * 'wait' 는 항상 유효(입력이 아니므로 잠긴 무대에서도).
 */
export function validateActionCore(
  level: LevelData,
  state: SimState,
  actorId: ActorId,
  action: Action,
  beat: number,
  ov: BeatOverlay | null,
): ActionResult {
  const rej = (reason: RejectReason, detail?: string): ActionResult => ({
    actorId,
    action,
    ok: false,
    reason,
    message: detail ?? rejectMessage(reason),
  });
  if (!action || typeof action !== 'object' || typeof (action as { type?: unknown }).type !== 'string') {
    return rej('BAD_ACTION');
  }
  const ix = levelIndex(level);
  const spec = ix.actor.get(actorId);
  const st = state.actors[actorId];
  if (!spec || !st) return rej('UNKNOWN_ACTOR');
  const ok = (): ActionResult => ({ actorId, action, ok: true, message: describeAction(level, action) });
  if (action.type === 'wait') return ok();
  if (state.locked) return rej('LOCKED');
  const cell = st.cell;
  if (cell === null) return rej('EXITED');
  const bound = st.boundRole != null ? ix.role.get(st.boundRole) : undefined;
  const required = bound ? roleRequired(bound, beat) : false;
  if (bound && required && action.type !== 'perform' && action.type !== 'handover') {
    return rej('REQUIRED_BEAT_CONFLICT', `${beat}박은 ${bound.name} 필수 박 — 작업과 연기를 동시에 예약할 수 없음`);
  }

  switch (action.type) {
    case 'perform':
    case 'handover': {
      if (!bound) return rej('NOT_BOUND');
      if (!required) return rej('NOT_REQUIRED_BEAT', `${beat}박은 ${bound.name} 필수 박이 아님`);
      if (!sameCell(cell, bound.post)) {
        return rej('NOT_AT_POST', `${bound.name} 자리(${cellLabel(level, bound.post)})에 있지 않음`);
      }
      return ok();
    }

    case 'move': {
      const gait = action.gait;
      if (gait !== 'walk' && gait !== 'run') return rej('BAD_PATH', '걸음 방식이 잘못됨');
      const path = action.path;
      if (!Array.isArray(path) || path.length === 0) return rej('BAD_PATH', '경로가 비어 있음');
      if (gait === 'walk' && path.length !== WALK_STEPS) return rej('BAD_PATH', '걷기는 정확히 한 칸');
      if (path.length > RUN_STEPS) return rej('BAD_PATH', `달리기는 ${RUN_STEPS}칸까지`);
      // R-5.8·R-5.10: 손은 교대(원자적)로만 뗀다 — 역할 소품을 쥔 채로는 출구로 나갈 수 없다.
      if (st.boundRole != null && isExitRef(path[path.length - 1])) {
        return rej('STILL_BOUND', boundExitMessage(bound?.name ?? st.boundRole));
      }
      let cur: CellRef = cell;
      for (let k = 0; k < path.length; k++) {
        const s = path[k];
        if (isExitRef(s)) {
          const ex = ix.exit.get(s.exit);
          if (!ex) return rej('BAD_PATH', '그런 출구가 없음');
          if (k !== path.length - 1) return rej('BAD_PATH', '출구는 경로의 마지막이어야 함');
          if (!cellIn(ex.from, cur)) {
            return rej('NOT_ADJACENT', `${cellLabel(level, cur)}에서는 ${josa(ex.name, '(으)로')} 나갈 수 없음`);
          }
        } else if (isCellRef(s)) {
          if (!inGrid(level, s)) return rej('OUT_OF_GRID');
          if (chebyshev(cur, s) !== 1) {
            return rej('NOT_ADJACENT', `${cellLabel(level, cur)}에서 ${josa(cellLabel(level, s), '은/는')} 이웃 칸이 아님`);
          }
          if (cellIn(level.blocked, s)) return rej('BLOCKED', `${josa(cellLabel(level, s), '은/는')} 막힌 칸`);
          cur = s;
        } else {
          return rej('BAD_PATH');
        }
      }
      const last = path[path.length - 1];
      if (isCellRef(last)) {
        for (const other of level.actors) {
          if (other.id === actorId) continue;
          const os = state.actors[other.id];
          if (os && os.cell && sameCell(os.cell, last)) {
            return rej('CELL_OCCUPIED', `${cellLabel(level, last)}에 ${josa(other.name, '이/가')} 있음`);
          }
        }
        if (ov && cellIn(ov.arrivals, last)) {
          return rej('CELL_OCCUPIED', `${cellLabel(level, last)}에는 이번 박에 다른 배우가 먼저 들어감`);
        }
      }
      return ok();
    }

    case 'install': {
      const tool = ix.tool.get(action.tool);
      const wb = state.workbench[actorId] ?? [];
      if (!tool || !wb.includes(action.tool)) return rej('NO_TOOL');
      if (tool.type !== 'actuator') return rej('WRONG_TOOL_TYPE', `${josa(tool.name, '은/는')} 칸에 설치하는 도구가 아님`);
      if (!isCellRef(action.cell) || !inGrid(level, action.cell)) return rej('OUT_OF_GRID');
      if (chebyshev(cell, action.cell) > REACH) {
        return rej('OUT_OF_REACH', `${josa(cellLabel(level, action.cell), '은/는')} 손이 닿지 않음(한 칸 이내만)`);
      }
      if (actuatorAt(level, state, action.cell) !== null || (ov && cellIn(ov.deviceCells, action.cell))) {
        return rej('CELL_HAS_DEVICE', `${cellLabel(level, action.cell)}에 이미 장치가 있음`);
      }
      return ok();
    }

    case 'attach': {
      const tool = ix.tool.get(action.tool);
      const wb = state.workbench[actorId] ?? [];
      if (!tool || !wb.includes(action.tool)) return rej('NO_TOOL');
      if (tool.type === 'actuator') return rej('WRONG_TOOL_TYPE', `${josa(tool.name, '은/는')} 신호 도구(못·캠·래치)가 아님`);
      const wheelSpec = ix.wheel.get(action.source);
      const wheelSt = state.wheels[action.source];
      const cue = ix.cue.get(action.source);
      if ((!wheelSpec || !wheelSt) && !cue) return rej('NO_SUCH_SOURCE');
      const srcCell = wheelSpec && wheelSt ? wheelSpec.cell : cue!.cell;
      if (chebyshev(cell, srcCell) > REACH) {
        return rej('OUT_OF_REACH', `동력원(${cellLabel(level, srcCell)})에 손이 닿지 않음`);
      }
      if (!(wheelSpec && wheelSt) && tool.type !== 'latch') return rej('CUE_NEEDS_LATCH');
      const act = state.actuators[action.actuator];
      if (!act) return rej('NO_SUCH_ACTUATOR');
      if (signalOnActuator(state, action.actuator) !== null || (ov && ov.linked.has(action.actuator))) {
        return rej('ACTUATOR_ALREADY_LINKED');
      }
      if (tool.type === 'cam' && wheelSt) {
        const per = ov?.tunedPeriod.get(action.source) ?? wheelSt.period;
        if (tool.period !== per) {
          return rej('CAM_PERIOD_MISMATCH', `캠 주기 ${tool.period} ≠ 바퀴 주기 ${per}`);
        }
      }
      return ok();
    }

    case 'tune': {
      const spec2 = ix.wheel.get(action.wheel);
      const ws = state.wheels[action.wheel];
      if (!spec2 || !ws) return rej('NO_SUCH_SOURCE', ix.cue.has(action.wheel) ? '기계식 큐는 조정할 수 없음' : undefined);
      if (chebyshev(cell, spec2.cell) > REACH) return rej('OUT_OF_REACH', `${spec2.name}에 손이 닿지 않음`);
      if (!spec2.allowedPeriods.includes(action.period)) {
        return rej('BAD_PERIOD', `허용 주기: ${spec2.allowedPeriods.join('·')}`);
      }
      if (!Number.isInteger(action.phase) || action.phase < 0 || action.phase >= action.period) {
        return rej('BAD_PHASE', `위상은 0~${action.period - 1}`);
      }
      for (const sid of Object.keys(state.signals)) {
        const sg = state.signals[sid]!;
        if (sg.type !== 'cam' || sg.sourceId !== action.wheel) continue;
        const cam = ix.tool.get(sg.toolId);
        if (cam && cam.type === 'cam' && cam.period !== action.period) {
          return rej('CAM_PERIOD_MISMATCH', `연결된 ${cam.name}의 주기 ${cam.period} ≠ ${action.period}`);
        }
      }
      for (const per of ov?.camAttach.get(action.wheel) ?? []) {
        if (per !== action.period) return rej('CAM_PERIOD_MISMATCH', `이번 박에 연결되는 캠의 주기 ${per} ≠ ${action.period}`);
      }
      return ok();
    }

    case 'start':
    case 'stop': {
      const spec2 = ix.wheel.get(action.wheel);
      const ws = state.wheels[action.wheel];
      if (!spec2 || !ws) return rej('NO_SUCH_SOURCE', ix.cue.has(action.wheel) ? '기계식 큐는 항상 동력이 있음' : undefined);
      if (chebyshev(cell, spec2.cell) > REACH) return rej('OUT_OF_REACH', `${spec2.name}에 손이 닿지 않음`);
      if (action.type === 'start' && ws.running) return rej('BAD_ACTION', `${josa(spec2.name, '은/는')} 이미 가동 중`);
      if (action.type === 'stop' && !ws.running) return rej('BAD_ACTION', `${josa(spec2.name, '은/는')} 이미 멈춰 있음`);
      return ok();
    }

    case 'shift': {
      const act = state.actuators[action.actuator];
      if (!act) return rej('NO_SUCH_ACTUATOR');
      const name = ix.tool.get(action.actuator)?.name ?? action.actuator;
      if (act.fixed) return rej('FIXED_DEVICE', `${josa(name, '은/는')} 무대 고정물`);
      if (chebyshev(cell, act.cell) > REACH) return rej('OUT_OF_REACH', `${name}에 손이 닿지 않음`);
      if (!isCellRef(action.cell) || !inGrid(level, action.cell)) return rej('OUT_OF_GRID');
      const d = action.cell;
      const sameCol = d.c === act.cell.c && d.r !== act.cell.r;
      const nbr = d.r === act.cell.r && Math.abs(d.c - act.cell.c) === 1;
      if (!sameCol && !nbr) return rej('BAD_SHIFT');
      if (ov && ov.shifted.has(action.actuator)) return rej('BAD_SHIFT', `${josa(name, '은/는')} 이번 박에 이미 옮겨짐`);
      if (actuatorAt(level, state, d, action.actuator) !== null || (ov && cellIn(ov.deviceCells, d))) {
        return rej('CELL_HAS_DEVICE', `${cellLabel(level, d)}에 이미 장치가 있음`);
      }
      return ok();
    }

    default:
      return rej('BAD_ACTION');
  }
}

// ───────────────────────────── 박 해결 ─────────────────────────────

export type Quad = [number, number, number, number];

export interface ActorMotion {
  /** 서브포즈별 물리 기준점 (null = 무대에 없음) */
  pos: Array<Vec3 | null>;
  sil: 'idle' | 'walk' | 'run';
}

export interface ResolvedBeat {
  beat: number;
  prev: SimState;
  /** 배우 순서대로의 검증 결과(자동 연기 항목 포함) */
  results: ActionResult[];
  /** 배우별 실제 수행 행동(거부 → wait, 자동 연기 → perform) */
  effective: Record<ActorId, Action>;
  autoPerform: Record<ActorId, boolean>;
  /** 역할 → 이번 박에 수동 연기하는 배우 */
  performers: Record<RoleId, ActorId>;
  /** 교대 시도 (검증 통과분) */
  handovers: Array<{ actorId: ActorId; roleId: RoleId }>;
  /** 필수 박인데 자리에 없어 연기되지 않은 역할 */
  absent: Array<{ actorId: ActorId; roleId: RoleId }>;
  /** 이번 박에 발화한 못·래치 신호 도구 id */
  fired: ToolId[];
  /** 캠이 구동한 신호 도구 id */
  camDriven: ToolId[];
  /** 이번 박에 발화해 다음 상태에서 spent 가 되는 래치 */
  latchSpent: ToolId[];
  actuatorP: Record<ToolId, Quad>;
  actuatorStage: Record<ToolId, 0 | 1>;
  rolePieceP: Record<RoleId, Quad>;
  motion: Record<ActorId, ActorMotion>;
  targetP: Record<PartId, Quad>;
}

function quad(f: (q: number) => number): Quad {
  return [f(0), f(1), f(2), f(3)];
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** R-12.1 1~3단계. beat 기본값 = prev.beat + 1 */
export function resolveBeat(level: LevelData, prev: SimState, actions: BeatActions, beat?: number): ResolvedBeat {
  const n = beat ?? prev.beat + 1;
  const ix = levelIndex(level);
  const results: ActionResult[] = [];
  const effective: Record<ActorId, Action> = {};
  const autoPerform: Record<ActorId, boolean> = {};
  const performers: Record<RoleId, ActorId> = {};
  const handovers: Array<{ actorId: ActorId; roleId: RoleId }> = [];
  const absent: Array<{ actorId: ActorId; roleId: RoleId }> = [];
  const ov = emptyOverlay();

  // 1. 행동 검증 (배우 배열 순, prev 기준 + 앞선 배우 차지)
  for (const actor of level.actors) {
    const st = prev.actors[actor.id];
    if (!st) continue;
    const planned: Action = actions[actor.id] ?? { type: 'wait' };
    let res = validateActionCore(level, prev, actor.id, planned, n, ov);
    let eff: Action = res.ok ? planned : { type: 'wait' };
    if (res.ok) claimOverlay(level, ov, planned);

    const bound = st.boundRole != null ? ix.role.get(st.boundRole) : undefined;
    const required = !!bound && roleRequired(bound, n);
    let auto = false;
    if (eff.type === 'wait' && bound && required && st.cell) {
      if (sameCell(st.cell, bound.post)) {
        // R-5.2 무지시 자동 연기
        auto = true;
        eff = { type: 'perform' };
      } else {
        absent.push({ actorId: actor.id, roleId: bound.id });
      }
    }
    if (!res.ok) {
      results.push(res);
      if (auto) {
        results.push({ actorId: actor.id, action: eff, ok: true, auto: true, message: '자동 수동 연기' });
      }
    } else if (auto) {
      res = { actorId: actor.id, action: eff, ok: true, auto: true, message: '자동 수동 연기' };
      results.push(res);
    } else {
      results.push(res);
    }
    effective[actor.id] = eff;
    autoPerform[actor.id] = auto;
    if ((eff.type === 'perform' || eff.type === 'handover') && bound) {
      performers[bound.id] = actor.id;
      if (eff.type === 'handover') handovers.push({ actorId: actor.id, roleId: bound.id });
    }
  }

  // 2. 신호 (prev 의 바퀴·큐·신호 기준, R-6.2~6.3)
  const fireSet = new Set<ToolId>(); // 발화를 받은 작동기
  const camRow = new Map<ToolId, number[]>(); // 캠 구동 작동기 → profile[c]
  const fired: ToolId[] = [];
  const camDriven: ToolId[] = [];
  const latchSpent: ToolId[] = [];
  const signalIds: ToolId[] = [];
  for (const t of level.tools) if (prev.signals[t.id]) signalIds.push(t.id);
  for (const id of Object.keys(prev.signals)) if (!ix.tool.has(id)) signalIds.push(id);
  for (const sid of signalIds) {
    const sg = prev.signals[sid]!;
    const tool = ix.tool.get(sg.toolId);
    const wheel = prev.wheels[sg.sourceId];
    const cue = ix.cue.get(sg.sourceId);
    const running = !!wheel && wheel.running && wheel.period >= 1;
    const c = running ? mod(n + wheel!.phase, wheel!.period) : -1;
    if (sg.type === 'nail') {
      if (!running || !tool || tool.type !== 'nail') continue;
      if (tool.pins.some((p) => mod(p, wheel!.period) === c)) {
        fireSet.add(sg.actuatorId);
        fired.push(sid);
      }
    } else if (sg.type === 'cam') {
      if (!running || !tool || tool.type !== 'cam') continue;
      const row = tool.profile[c];
      if (row) {
        camRow.set(sg.actuatorId, row);
        camDriven.push(sid);
      }
    } else if (sg.type === 'latch') {
      if (sg.spent) continue;
      let fire = false;
      if (wheel) fire = running && c === 0;
      else if (cue) fire = cue.beats.includes(n);
      if (fire) {
        fireSet.add(sg.actuatorId);
        fired.push(sid);
        latchSpent.push(sid);
      }
    }
  }

  // 3a. 작동기 자세 (R-6.4)
  const actuatorP: Record<ToolId, Quad> = {};
  const actuatorStage: Record<ToolId, 0 | 1> = {};
  const actIds: ToolId[] = [];
  for (const t of level.tools) if (prev.actuators[t.id]) actIds.push(t.id);
  for (const id of Object.keys(prev.actuators)) if (!ix.tool.has(id)) actIds.push(id);
  for (const id of actIds) {
    const a = prev.actuators[id]!;
    const tool = ix.tool.get(id);
    const p0 = a.p;
    const row = camRow.get(id);
    let P: Quad;
    let stage: 0 | 1 = 0;
    if (row) {
      P = quad((q) => clamp01(row[q] ?? p0));
    } else if (a.bowStage === 1) {
      // bow2 2단계: 신호와 무관하게 되돌아옴 (진행 중 재발화 무시)
      P = quad((q) => 1 - (q + 1) / 4);
      stage = 0;
    } else if (fireSet.has(id) && tool && tool.type === 'actuator') {
      switch (tool.nailGesture) {
        case 'snap':
          P = quad((q) => SNAP_PROFILE[q]!);
          break;
        case 'toggle': {
          const tgt = p0 < 0.5 ? 1 : 0;
          P = quad((q) => p0 + ((tgt - p0) * (q + 1)) / 4);
          break;
        }
        case 'bow2':
          P = quad((q) => (q + 1) / 4);
          stage = 1;
          break;
        default:
          P = [p0, p0, p0, p0];
          break;
      }
    } else {
      // 걸쇠가 직전 자세 유지
      P = [p0, p0, p0, p0];
    }
    actuatorP[id] = P;
    actuatorStage[id] = stage;
  }

  // 3b. 역할 소품 자세 (R-6.5)
  const rolePieceP: Record<RoleId, Quad> = {};
  for (const role of level.roles) {
    const rp = prev.rolePieces[role.id];
    if (!rp) continue;
    const part = ix.part.get(role.partId);
    if (performers[role.id] !== undefined && rp.present && part) {
      rolePieceP[role.id] = quad((q) => partTargetP(level, part, n, q as Subpose));
    } else {
      rolePieceP[role.id] = [rp.p, rp.p, rp.p, rp.p];
    }
  }

  // 3c. 배우 서브포즈 위치·실루엣 (R-5.3)
  const motion: Record<ActorId, ActorMotion> = {};
  for (const actor of level.actors) {
    const st = prev.actors[actor.id];
    if (!st) continue;
    if (!st.cell) {
      motion[actor.id] = { pos: [null, null, null, null], sil: 'idle' };
      continue;
    }
    const eff = effective[actor.id]!;
    if (eff.type === 'move') {
      const pts: Vec3[] = [cellAnchor(level, st.cell)];
      let exits = false;
      for (const s of eff.path) {
        if (isExitRef(s)) {
          const ex = ix.exit.get(s.exit)!;
          pts.push({ x: ex.pos.x, y: ex.pos.y, z: ex.pos.z });
          exits = true;
        } else {
          pts.push(cellAnchor(level, s));
        }
      }
      const k = eff.path.length;
      const pos: Array<Vec3 | null> = [];
      for (let q = 0; q < 4; q++) {
        if (exits && q === 3) {
          pos.push(null);
          continue;
        }
        const sPar = ((q + 1) * k) / 4;
        const i = Math.floor(sPar);
        if (i >= k) pos.push(pts[k]!);
        else pos.push(lerp3(pts[i]!, pts[i + 1]!, sPar - i));
      }
      motion[actor.id] = { pos, sil: eff.gait === 'run' ? 'run' : 'walk' };
    } else {
      const a = cellAnchor(level, st.cell);
      motion[actor.id] = { pos: [a, a, a, a], sil: 'idle' };
    }
  }

  // 목표 자세
  const targetPRec: Record<PartId, Quad> = {};
  for (const part of level.parts) targetPRec[part.id] = quad((q) => partTargetP(level, part, n, q as Subpose));

  return {
    beat: n,
    prev,
    results,
    effective,
    autoPerform,
    performers,
    handovers,
    absent,
    fired,
    camDriven,
    latchSpent,
    actuatorP,
    actuatorStage,
    rolePieceP,
    motion,
    targetP: targetPRec,
  };
}
