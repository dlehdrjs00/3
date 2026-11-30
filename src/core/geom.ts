/**
 * 무대 기하 (R-2): 칸 기준점, 투영, 강체 배치, 보간.
 */
import type { CellRef, LevelData, Polygon, RigidShape, Vec2 } from './types';
import { dcos, dsin } from './detMath';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** R-2.3 칸 (r,c) 의 물리 기준점: 광원→열 스크린 기준점 광선 위 깊이 z_r 의 점 */
export function cellAnchor(level: LevelData, cell: CellRef): Vec3 {
  const col = level.columns[cell.c];
  const rail = level.rails[cell.r];
  if (!col || !rail) {
    throw new Error(`cellAnchor: 무대 밖 칸 (r=${cell.r}, c=${cell.c})`);
  }
  const Lx = level.light.x;
  const Ly = level.light.y;
  const Zs = level.screen.z;
  const z = rail.z;
  return {
    x: Lx + ((col.u - Lx) * z) / Zs,
    y: Ly + ((col.v - Ly) * z) / Zs,
    z,
  };
}

/** R-2.2 투영: 스크린 점 = (Lx,Ly) + (점 − 광원)의 횡·종 오프셋 × (Zs / z) */
export function project(level: LevelData, p: Vec3): Vec2 {
  const Lx = level.light.x;
  const Ly = level.light.y;
  const m = level.screen.z / p.z;
  return { x: Lx + (p.x - Lx) * m, y: Ly + (p.y - Ly) * m };
}

/** 자세 p → 각도(도) */
export function shapeAngle(shape: RigidShape, p: number): number {
  return shape.angle0 + (shape.angle1 - shape.angle0) * p;
}

/** R-2.4 피벗 기준 로컬 폴리곤 → θ 회전 → 물리 기준점에 더함 → 투영 (스크린 폴리곤) */
export function placeShape(level: LevelData, shape: RigidShape, anchor: Vec3, p: number): Polygon {
  const th = shapeAngle(shape, p);
  const c = dcos(th);
  const s = dsin(th);
  const Lx = level.light.x;
  const Ly = level.light.y;
  const m = level.screen.z / anchor.z;
  const poly = shape.polygon;
  const out: Polygon = new Array(poly.length);
  for (let k = 0; k < poly.length; k++) {
    const pt = poly[k]!;
    const wx = anchor.x + (pt.x * c - pt.y * s);
    const wy = anchor.y + (pt.x * s + pt.y * c);
    out[k] = { x: Lx + (wx - Lx) * m, y: Ly + (wy - Ly) * m };
  }
  return out;
}

/** R-2.5 실루엣(회전 없음)을 기준점에 두고 투영 */
export function placeSilhouette(level: LevelData, poly: Polygon, anchor: Vec3): Polygon {
  const Lx = level.light.x;
  const Ly = level.light.y;
  const m = level.screen.z / anchor.z;
  const out: Polygon = new Array(poly.length);
  for (let k = 0; k < poly.length; k++) {
    const pt = poly[k]!;
    const wx = anchor.x + pt.x;
    const wy = anchor.y + pt.y;
    out[k] = { x: Lx + (wx - Lx) * m, y: Ly + (wy - Ly) * m };
  }
  return out;
}

export function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

export function chebyshev(a: CellRef, b: CellRef): number {
  const dr = a.r > b.r ? a.r - b.r : b.r - a.r;
  const dc = a.c > b.c ? a.c - b.c : b.c - a.c;
  return dr > dc ? dr : dc;
}

export function inGrid(level: LevelData, c: CellRef): boolean {
  return (
    Number.isInteger(c.r) &&
    Number.isInteger(c.c) &&
    c.r >= 0 &&
    c.r < level.rails.length &&
    c.c >= 0 &&
    c.c < level.columns.length
  );
}

export function sameCell(a: CellRef, b: CellRef): boolean {
  return a.r === b.r && a.c === b.c;
}

/** 칸 목록에 있는가 */
export function cellIn(list: readonly CellRef[], c: CellRef): boolean {
  for (const x of list) if (x.r === c.r && x.c === c.c) return true;
  return false;
}

/** 폴리곤의 스크린 경계 상자 */
export function polygonBounds(poly: Polygon): { u0: number; v0: number; u1: number; v1: number } {
  let u0 = Infinity;
  let v0 = Infinity;
  let u1 = -Infinity;
  let v1 = -Infinity;
  for (const p of poly) {
    if (p.x < u0) u0 = p.x;
    if (p.x > u1) u1 = p.x;
    if (p.y < v0) v0 = p.y;
    if (p.y > v1) v1 = p.y;
  }
  return { u0, v0, u1, v1 };
}
