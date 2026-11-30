/**
 * 목표 안무 (R-4, R-6.1): 필수 박과 목표 자세.
 */
import type { ActorId, LevelData, PartId, PartSpec, RoleId, RoleSpec, Subpose } from './types';
import { SNAP_PROFILE } from './constants';

function mod(a: number, m: number): number {
  const r = a % m;
  return r < 0 ? r + m : r;
}

export function findRole(level: LevelData, roleId: RoleId): RoleSpec | undefined {
  for (const r of level.roles) if (r.id === roleId) return r;
  return undefined;
}

export function findPart(level: LevelData, partId: PartId): PartSpec | undefined {
  for (const p of level.parts) if (p.id === partId) return p;
  return undefined;
}

/** R-6.1 역할 필수 박: n ≥ 1 이고 (n mod period) ∈ residues */
export function isRequiredBeat(level: LevelData, roleId: RoleId, beat: number): boolean {
  const role = findRole(level, roleId);
  if (!role) return false;
  return roleRequired(role, beat);
}

export function roleRequired(role: RoleSpec, beat: number): boolean {
  if (!(beat >= 1) || !Number.isInteger(beat)) return false;
  const per = role.required.period;
  if (!(per >= 1)) return false;
  const c = mod(beat, per);
  for (const r of role.required.residues) if (mod(r, per) === c) return true;
  return false;
}

/** [from, to] 범위의 필수 박 (기본 1..totalBeats) */
export function requiredBeats(level: LevelData, roleId: RoleId, from = 1, to = level.totalBeats): number[] {
  const role = findRole(level, roleId);
  const out: number[] = [];
  if (!role) return out;
  for (let n = Math.max(1, from); n <= to; n++) if (roleRequired(role, n)) out.push(n);
  return out;
}

/** [1, n] 안의 필수 박 수 */
function requiredCount(role: RoleSpec, n: number): number {
  if (n < 1) return 0;
  const per = role.required.period;
  if (!(per >= 1)) return 0;
  const seen = new Set<number>();
  let k = 0;
  for (const r0 of role.required.residues) {
    const r = mod(r0, per);
    if (seen.has(r)) continue;
    seen.add(r);
    if (r === 0) k += Math.floor(n / per);
    else if (n >= r) k += Math.floor((n - r) / per) + 1;
  }
  return k;
}

/** role 부위의 n 박 끝 자세 (n=0 → restP) */
function roleEndP(part: PartSpec, role: RoleSpec, n: number): number {
  const k = requiredCount(role, n);
  if (k === 0) return part.restP;
  if (role.gesture === 'snap') return SNAP_PROFILE[3]!;
  const t1 = part.restP < 0.5 ? 1 : 0;
  return k % 2 === 1 ? t1 : 1 - t1;
}

/**
 * 목표 자세 targetP(part, n, q). q=null → 박 끝(=q3). beat 0 → restP.
 * R-4.2 role: 필수 박에 gesture, 아니면 직전 박 끝 자세 유지.
 * R-4.3 bow: cueBeat 에 p=(q+1)/4, 다음 박에 p=1−(q+1)/4, 그 외 restP.
 */
export function targetP(level: LevelData, partId: PartId, beat: number, q: Subpose | null): number {
  const part = findPart(level, partId);
  if (!part) return 0;
  return partTargetP(level, part, beat, q);
}

export function partTargetP(level: LevelData, part: PartSpec, beat: number, q: Subpose | null): number {
  const qq: number = q === null ? 3 : q;
  if (beat <= 0) return part.restP;
  const mo = part.motion;
  if (mo.kind === 'static') return part.restP;
  if (mo.kind === 'bow') {
    const bow = level.bow;
    if (!bow) return part.restP;
    if (beat === bow.cueBeat) return (qq + 1) / 4;
    if (beat === bow.cueBeat + 1) return 1 - (qq + 1) / 4;
    return part.restP;
  }
  const role = findRole(level, mo.roleId);
  if (!role) return part.restP;
  const p0 = roleEndP(part, role, beat - 1);
  if (!roleRequired(role, beat)) return p0;
  return gestureP(role.gesture, p0, qq);
}

/** 역할 gesture 의 서브포즈 자세 */
export function gestureP(g: 'snap' | 'toggle', p0: number, q: number): number {
  if (g === 'snap') return SNAP_PROFILE[q]!;
  const t = p0 < 0.5 ? 1 : 0;
  return p0 + ((t - p0) * (q + 1)) / 4;
}

/** 배우가 시작 시 맡은 역할 */
export function roleOfActor(level: LevelData, actorId: ActorId): RoleSpec | null {
  const actor = level.actors.find((a) => a.id === actorId);
  if (!actor || actor.roleId == null) return null;
  return findRole(level, actor.roleId) ?? null;
}
