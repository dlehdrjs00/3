/**
 * R-7.4b 걸쇠 유지 검사·R-12.6 장치 마스크의 독립 판정기 (테스트 전용).
 *
 * 엔진(engine.ts stepBeat)의 holdMoved·linkedActuators·holdIoU 를 부르지 않고, docs/RULES.md 문장을
 * 공개 API(sceneAt·sceneOfState·rasterizeWindow·iou)만으로 다시 계산한다. 기대값을 엔진 출력에서 베끼지 않기 위함.
 *
 *  - 빈 박 = 그 역할의 필수 박이 아닌 박(R-6.1).
 *  - 잠금 뒤(직전 박 끝 상태 locked): 모든 빈 박 검사.
 *  - 잠금 전: 고정물 아닌 작동기(캐스터 kind 'device') 중 이 박 서브포즈 q0~q3 어느 하나에서 그림자 폴리곤이
 *    직전 박 끝 정지 장면(sceneOfState)과 다른 것("움직인 장치")이, 어느 서브포즈에서든 부위 창 W 에 한 픽셀이라도
 *    닿을 때만 검사. ("p(q) ≠ p_prev" 를 p 대신 그림자 모양으로 판정 — 같은 성질을 다른 경로로 잰다)
 *  - 값: q 마다 IoU(H∩W, T∩W), H = 역할 소품 그림자 ∪ (kind 'device' 이고 직전 박 끝 상태에서 신호의 actuatorId 로
 *    한 번이라도 나오는 작동기) 그림자. 4개 모두 ≥ CUE_IOU_MIN 이면 ok.
 *  - moved(CueCheck.moved, 5단계 계약): 위 "움직인 장치가 부위 창에 닿음" 조건 그 자체 — 잠금 전 검사는 정의상 늘 true,
 *    잠금 뒤에는 false 일 수 있다(움직임 없이 직전 자세와 다른 자세로 멈춰 있음). 엔진 holdMoved 를 쓰지 않고 같은 경로로 다시 잰다.
 */
import {
  CUE_IOU_MIN,
  actionsForBeat,
  iou,
  isRequiredBeat,
  rasterizeWindow,
  sceneAt,
  sceneOfState,
  type Caster,
  type LevelData,
  type Plan,
  type Polygon,
  type Scene,
  type SimResult,
  type SimState,
  type Subpose,
} from '../../src/core/index';

export interface OracleHold {
  roleId: string;
  ok: boolean;
  ious: number[];
  /** 이 박에 움직인 비고정 작동기의 그림자가 부위 창에 닿았는가 (CueCheck.moved) */
  moved: boolean;
}

const Q: Subpose[] = [0, 1, 2, 3];

function samePoly(a: Polygon, b: Polygon | undefined): boolean {
  if (!b || a.length !== b.length) return false;
  return a.every((p, i) => Math.abs(p.x - b[i]!.x) < 1e-9 && Math.abs(p.y - b[i]!.y) < 1e-9);
}

/** 박 n(1부터)의 서브포즈 장면 4개 */
export function beatScenes(level: LevelData, plan: Plan, prev: SimState, n: number): Scene[] {
  const acts = actionsForBeat(plan, n);
  return Q.map((q) => sceneAt(level, prev, acts, n, q));
}

/** 이 박 안에서 직전 박 끝 자세와 다르게 움직인 비고정 작동기(toolId) */
export function movedDevices(level: LevelData, prev: SimState, scenes: Scene[]): Set<string> {
  const rest = new Map<string, Polygon>();
  for (const c of sceneOfState(level, prev).casters) if (c.kind === 'device' && c.toolId) rest.set(c.toolId, c.screen);
  const out = new Set<string>();
  for (const sc of scenes) for (const c of sc.casters) if (c.kind === 'device' && c.toolId && !samePoly(c.screen, rest.get(c.toolId))) out.add(c.toolId);
  return out;
}

/** 직전 박 끝 상태에서 신호(못·캠·래치)가 하나라도 걸린 작동기 — judge.linkedActuators 를 쓰지 않고 다시 셈 */
export function signalTargets(prev: SimState): Set<string> {
  const s = new Set<string>();
  for (const sg of Object.values(prev.signals)) s.add(sg.actuatorId);
  return s;
}

function touches(level: LevelData, c: Caster, win: NonNullable<LevelData['parts'][number]['window']>): boolean {
  return rasterizeWindow(level, [c.screen], win).data.some((x) => x !== 0);
}

/** 창 안 IoU: H = 역할 소품 ∪ 신호가 걸린 비고정 작동기 (linked 가 null 이면 비고정 작동기 전부 — 옛 R-12.6) */
export function holdIoUOracle(level: LevelData, scene: Scene, partId: string, linked: ReadonlySet<string> | null): number {
  const part = level.parts.find((p) => p.id === partId)!;
  const win = part.window!;
  const polys = scene.casters
    .filter((c) => c.kind === 'rolePiece' || (c.kind === 'device' && (!linked || linked.has(c.toolId ?? ''))))
    .map((c) => c.screen);
  const H = rasterizeWindow(level, polys, win);
  const T = rasterizeWindow(level, [scene.target[partId]!], win);
  return iou(H, T, win, level);
}

/** 교대 장치 마스크 IoU(R-5.8 D): 신호가 걸린 비고정 작동기만(linked null 이면 전부) */
export function deviceIoUOracle(level: LevelData, scene: Scene, partId: string, linked: ReadonlySet<string> | null): number {
  const part = level.parts.find((p) => p.id === partId)!;
  const win = part.window!;
  const polys = scene.casters.filter((c) => c.kind === 'device' && (!linked || linked.has(c.toolId ?? ''))).map((c) => c.screen);
  const D = rasterizeWindow(level, polys, win);
  const T = rasterizeWindow(level, [scene.target[partId]!], win);
  return iou(D, T, win, level);
}

/** 박 n 에 규칙상 있어야 할 hold 기록(level.roles 순) */
export function holdOracle(level: LevelData, plan: Plan, res: SimResult, n: number): OracleHold[] {
  const prev = res.states[n - 1]!;
  const scenes = beatScenes(level, plan, prev, n);
  const moved = movedDevices(level, prev, scenes);
  const linked = signalTargets(prev);
  const out: OracleHold[] = [];
  for (const role of level.roles) {
    if (isRequiredBeat(level, role.id, n)) continue;
    const win = level.parts.find((p) => p.id === role.partId)!.window!;
    const movedInWin =
      moved.size > 0 && scenes.some((sc) => sc.casters.some((c) => c.kind === 'device' && moved.has(c.toolId ?? '') && touches(level, c, win)));
    const checked = prev.locked || movedInWin;
    if (!checked) continue;
    const ious = scenes.map((sc) => holdIoUOracle(level, sc, role.partId, linked));
    out.push({ roleId: role.id, ok: ious.every((x) => x >= CUE_IOU_MIN), ious, moved: movedInWin });
  }
  return out;
}

/** 엔진 보고서의 hold 기록을 같은 모양으로 */
export function engineHolds(res: SimResult, n: number): OracleHold[] {
  // moved 가 빠진(undefined) 기록은 계약 위반 — 그대로 옮겨 판정기의 boolean 과 어긋나게 둔다
  return res.reports[n - 1]!.cueChecks
    .filter((c) => c.kind === 'hold')
    .map((c) => ({ roleId: c.roleId, ok: c.ok, ious: c.ious, moved: c.moved as boolean }));
}
