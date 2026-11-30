import { describe, expect, it } from 'vitest';
import {
  cellAnchor,
  chebyshev,
  dcos,
  dsin,
  inGrid,
  lerp3,
  placeShape,
  placeSilhouette,
  polygonBounds,
  project,
  sameCell,
} from '../src/core/index';
import { makeMiniLevel } from './fixtures/miniLevel';

describe('detMath (R-1.4)', () => {
  it('dsin/dcos 오차 ≤ 1e-12 (−1000°~1000°, 0.37° 간격 + 특수각)', () => {
    let worst = 0;
    const angles: number[] = [];
    for (let d = -1000; d <= 1000; d += 0.37) angles.push(d);
    angles.push(0, 30, 45, 60, 90, 180, 270, 360, -90, 89.999999, 1e-9, -1e-9, 720.5, 12345.678);
    for (const d of angles) {
      const r = (d * Math.PI) / 180;
      worst = Math.max(worst, Math.abs(dsin(d) - Math.sin(r)), Math.abs(dcos(d) - Math.cos(r)));
    }
    expect(worst).toBeLessThanOrEqual(1e-12);
  });

  it('직각에서 정확한 값, -0 없음', () => {
    expect(dsin(0)).toBe(0);
    expect(dcos(0)).toBe(1);
    expect(dsin(90)).toBe(1);
    expect(dcos(180)).toBe(-1);
    expect(dsin(-90)).toBe(-1);
    expect(Object.is(dcos(90), -0)).toBe(false);
    expect(Object.is(dsin(180), -0)).toBe(false);
    expect(Number.isNaN(dsin(Infinity))).toBe(true);
  });

  it('주기성·대칭성이 비트 단위로 성립', () => {
    for (const d of [12.5, 33, 71.25, 101]) {
      expect(dsin(d + 360)).toBe(dsin(d));
      expect(dcos(d - 720)).toBe(dcos(d));
    }
  });
});

describe('투영과 칸 기준점 (R-2.2, R-2.3)', () => {
  const lv = makeMiniLevel(); // 광원 (160,90), Zs = 100, 레일 z = 40/50/80

  it('투영 공식 손계산', () => {
    // u = 160 + (170−160)·100/50 = 180, v = 90 + (100−90)·2 = 110
    expect(project(lv, { x: 170, y: 100, z: 50 })).toEqual({ x: 180, y: 110 });
    // z = 80: 배율 1.25 → u = 160 + (−40)·1.25 = 110, v = 90 + 8·1.25 = 100
    expect(project(lv, { x: 120, y: 98, z: 80 })).toEqual({ x: 110, y: 100 });
    // 광원 위의 점은 깊이와 상관없이 투영 중심
    expect(project(lv, { x: 160, y: 90, z: 13 })).toEqual({ x: 160, y: 90 });
  });

  it('칸 기준점: 광원→열 기준점 광선 위 깊이 z_r', () => {
    // c3 = (170,100), r1 z=50 → x = 160 + 10·0.5 = 165, y = 90 + 10·0.5 = 95
    expect(cellAnchor(lv, { r: 1, c: 3 })).toEqual({ x: 165, y: 95, z: 50 });
  });

  it('같은 열·다른 레일: 그림자 기준점 동일, 배율 Zs/z', () => {
    const sq = { polygon: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }], angle0: 0, angle1: 0 };
    for (let c = 0; c < lv.columns.length; c++) {
      const sizes: number[] = [];
      for (let r = 0; r < lv.rails.length; r++) {
        const a = cellAnchor(lv, { r, c });
        const pr = project(lv, a);
        expect(pr.x).toBeCloseTo(lv.columns[c]!.u, 9);
        expect(pr.y).toBeCloseTo(lv.columns[c]!.v, 9);
        const poly = placeShape(lv, sq, a, 0);
        expect(poly[0]!.x).toBeCloseTo(lv.columns[c]!.u, 9);
        const b = polygonBounds(poly);
        sizes.push(b.u1 - b.u0);
        expect(b.u1 - b.u0).toBeCloseTo((4 * lv.screen.z) / lv.rails[r]!.z, 9);
      }
      // 조명 쪽(레일 0)으로 옮기면 그림자가 커진다
      expect(sizes[0]!).toBeGreaterThan(sizes[1]!);
      expect(sizes[1]!).toBeGreaterThan(sizes[2]!);
    }
  });

  it('강체 회전: 자세 p 에 따라 angle0→angle1 로 피벗 회전', () => {
    const bar = { polygon: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 1 }], angle0: 0, angle1: 90 };
    const a = { x: 160, y: 90, z: 50 }; // 광원 축 위, 배율 2
    const p0 = placeShape(lv, bar, a, 0);
    const p1 = placeShape(lv, bar, a, 1);
    expect(p0[1]).toEqual({ x: 180, y: 90 });
    expect(p1[1]!.x).toBeCloseTo(160, 12);
    expect(p1[1]!.y).toBeCloseTo(110, 12);
    const half = placeShape(lv, bar, a, 0.5);
    expect(half[1]!.x).toBeCloseTo(160 + 20 * Math.SQRT1_2, 12);
  });

  it('실루엣은 회전 없이 기준점에 놓인다', () => {
    const poly = placeSilhouette(lv, [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 2 }], { x: 160, y: 90, z: 80 });
    expect(poly).toEqual([{ x: 158.75, y: 90 }, { x: 161.25, y: 90 }, { x: 160, y: 92.5 }]);
  });

  it('보조 함수', () => {
    expect(lerp3({ x: 0, y: 0, z: 10 }, { x: 10, y: 20, z: 30 }, 0.25)).toEqual({ x: 2.5, y: 5, z: 15 });
    expect(chebyshev({ r: 0, c: 0 }, { r: 2, c: 1 })).toBe(2);
    expect(chebyshev({ r: 1, c: 4 }, { r: 0, c: 5 })).toBe(1);
    expect(inGrid(lv, { r: 2, c: 5 })).toBe(true);
    expect(inGrid(lv, { r: 3, c: 0 })).toBe(false);
    expect(inGrid(lv, { r: 0, c: -1 })).toBe(false);
    expect(inGrid(lv, { r: 0.5, c: 1 })).toBe(false);
    expect(sameCell({ r: 1, c: 2 }, { r: 1, c: 2 })).toBe(true);
  });
});
