/**
 * 서브포즈 장면 (R-2.6, R-3.2): 그림자 폴리곤 목록. 관객 화면 렌더러와 판정기가 똑같이 쓴다.
 *
 * 캐스터 id 규칙: 'set:<id>' | 'fix:<toolId>' | 'dev:<toolId>' | 'role:<roleId>' | 'body:<actorId>'.
 * depth = 물리 z. 바퀴·큐는 그림자를 드리우지 않는다.
 * 순서: 세트 → 작동기(레벨 도구 순) → 역할 소품(역할 순) → 배우 몸(배우 순).
 */
import type { ActorId, BeatActions, Caster, LevelData, PartId, Polygon, RoleId, Scene, SimState, Subpose } from './types';
import { cellAnchor, placeShape, placeSilhouette } from './geom';
import { partTargetP } from './choreo';
import { levelIndex, resolveBeat, type ResolvedBeat } from './resolve';

function holderOf(level: LevelData, state: SimState, roleId: RoleId): ActorId | undefined {
  for (const a of level.actors) if (state.actors[a.id]?.boundRole === roleId) return a.id;
  return undefined;
}

function setCasters(level: LevelData, out: Caster[]): void {
  for (const sp of level.setPieces) {
    const anchor = cellAnchor(level, sp.cell);
    out.push({
      id: `set:${sp.id}`,
      kind: 'setPiece',
      label: sp.name,
      screen: placeShape(level, sp.shape, anchor, 0),
      depth: anchor.z,
    });
  }
}

function actuatorCasters(level: LevelData, state: SimState, pOf: (id: string) => number, out: Caster[]): void {
  const ix = levelIndex(level);
  const ids: string[] = [];
  for (const t of level.tools) if (state.actuators[t.id]) ids.push(t.id);
  for (const id of Object.keys(state.actuators)) if (!ix.tool.has(id)) ids.push(id);
  for (const id of ids) {
    const a = state.actuators[id]!;
    const tool = ix.tool.get(id);
    if (!tool || tool.type !== 'actuator') continue;
    const anchor = cellAnchor(level, a.cell);
    const fixture = a.fixed && a.preinstalled;
    out.push({
      id: `${fixture ? 'fix' : 'dev'}:${id}`,
      kind: fixture ? 'fixture' : 'device',
      label: tool.name,
      toolId: id,
      screen: placeShape(level, tool.shape, anchor, pOf(id)),
      depth: anchor.z,
    });
  }
}

function roleCasters(level: LevelData, state: SimState, pOf: (id: RoleId) => number, out: Caster[]): void {
  const ix = levelIndex(level);
  for (const role of level.roles) {
    const rp = state.rolePieces[role.id];
    if (!rp || !rp.present) continue;
    const part = ix.part.get(role.partId);
    if (!part) continue;
    const anchor = cellAnchor(level, part.cell);
    const holder = holderOf(level, state, role.id);
    const c: Caster = {
      id: `role:${role.id}`,
      kind: 'rolePiece',
      label: `${role.name} 역할 소품`,
      partId: part.id,
      screen: placeShape(level, part.shape, anchor, pOf(role.id)),
      depth: anchor.z,
    };
    if (holder !== undefined) c.actorId = holder;
    out.push(c);
  }
}

function targets(level: LevelData, pOf: (partId: PartId) => number): { target: Record<PartId, Polygon>; targetP: Record<PartId, number> } {
  const target: Record<PartId, Polygon> = {};
  const tp: Record<PartId, number> = {};
  for (const part of level.parts) {
    const p = pOf(part.id);
    tp[part.id] = p;
    target[part.id] = placeShape(level, part.shape, cellAnchor(level, part.cell), p);
  }
  return { target, targetP: tp };
}

/** 해결된 박의 서브포즈 q 장면 */
export function sceneFromResolved(level: LevelData, rb: ResolvedBeat, q: Subpose): Scene {
  const prev = rb.prev;
  const casters: Caster[] = [];
  setCasters(level, casters);
  actuatorCasters(level, prev, (id) => rb.actuatorP[id]?.[q] ?? prev.actuators[id]!.p, casters);
  roleCasters(level, prev, (id) => rb.rolePieceP[id]?.[q] ?? prev.rolePieces[id]!.p, casters);
  for (const actor of level.actors) {
    const mo = rb.motion[actor.id];
    if (!mo) continue;
    const pos = mo.pos[q];
    if (!pos) continue;
    casters.push({
      id: `body:${actor.id}`,
      kind: 'actorBody',
      label: actor.name,
      actorId: actor.id,
      screen: placeSilhouette(level, actor.silhouettes[mo.sil], pos),
      depth: pos.z,
    });
  }
  const { target, targetP } = targets(level, (pid) => rb.targetP[pid]?.[q] ?? 0);
  return { beat: rb.beat, q, casters, target, targetP };
}

/** prev = (beat-1)박 끝 상태, actions = 이 박 행동(검증 전 원본; 내부에서 검증 결과 사용) */
export function sceneAt(level: LevelData, prev: SimState, actions: BeatActions, beat: number, q: Subpose): Scene {
  return sceneFromResolved(level, resolveBeat(level, prev, actions, beat), q);
}

/**
 * 상태 정지 장면(박 끝 자세, 계획 화면 기본 표시).
 * 상태에 있는 것을 그대로 보인다: 이번 박에 설치한 작동기도 포함(다음 박부터 판정에 들어감).
 * 배우 실루엣은 state.posture(직전 박의 자세).
 */
export function sceneOfState(level: LevelData, state: SimState): Scene {
  const ix = levelIndex(level);
  const casters: Caster[] = [];
  setCasters(level, casters);
  actuatorCasters(level, state, (id) => state.actuators[id]!.p, casters);
  roleCasters(level, state, (id) => state.rolePieces[id]!.p, casters);
  for (const actor of level.actors) {
    const st = state.actors[actor.id];
    if (!st || !st.cell) continue;
    const anchor = cellAnchor(level, st.cell);
    casters.push({
      id: `body:${actor.id}`,
      kind: 'actorBody',
      label: actor.name,
      actorId: actor.id,
      screen: placeSilhouette(level, actor.silhouettes[st.posture] ?? actor.silhouettes.idle, anchor),
      depth: anchor.z,
    });
  }
  const { target, targetP } = targets(level, (pid) => {
    const part = ix.part.get(pid)!;
    return partTargetP(level, part, state.beat, null);
  });
  return { beat: state.beat, q: null, casters, target, targetP };
}
