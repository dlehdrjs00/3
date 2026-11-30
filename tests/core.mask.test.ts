import { describe, expect, it } from 'vitest';
import {
  MASK_H,
  MASK_W,
  Mask,
  iou,
  maskAnd,
  maskCount,
  maskHash,
  maskOr,
  maskSub,
  pixelCenter,
  rasterize,
  windowToPixels,
  type LevelData,
  type Polygon,
} from '../src/core/index';
import { makeMiniLevel } from './fixtures/miniLevel';

const lv = makeMiniLevel(); // 스크린 320×180 = 마스크 320×180 → 1단위 = 1픽셀, 픽셀 중심 (i+0.5, j+0.5)

function rect(u0: number, v0: number, u1: number, v1: number): Polygon {
  return [
    { x: u0, y: v0 },
    { x: u1, y: v0 },
    { x: u1, y: v1 },
    { x: u0, y: v1 },
  ];
}

describe('래스터 (R-3.1)', () => {
  it('직사각형 픽셀 수가 정확하다', () => {
    expect(maskCount(rasterize(lv, [rect(10, 30, 20, 40)]))).toBe(100);
    expect(maskCount(rasterize(lv, [rect(0, 0, 320, 180)]))).toBe(MASK_W * MASK_H);
    expect(maskCount(rasterize(lv, [rect(100.2, 50.2, 140.7, 60.9)]))).toBe(41 * 11);
  });

  it('픽셀 중심 규칙: [x0,x1) 안에 중심이 든 픽셀만, 행은 v_j ∈ [minY, maxY)', () => {
    // 중심 10.5 는 포함(x0 ≤ u), 20.5 는 제외(u < x1) → i = 10..19
    const m = rasterize(lv, [rect(10.5, 30.5, 20.5, 40.5)]);
    expect(maskCount(m)).toBe(100);
    expect(m.get(10, 30)).toBe(1);
    expect(m.get(20, 30)).toBe(0);
    expect(m.get(19, 39)).toBe(1);
    expect(m.get(19, 40)).toBe(0);
    // 중심을 하나도 품지 않는 얇은 폴리곤 → 0
    expect(maskCount(rasterize(lv, [rect(10.6, 30.6, 11.4, 80)]))).toBe(0);
    // 9 열: 중심 11.5..19.5
    expect(maskCount(rasterize(lv, [rect(10.6, 30, 20.4, 31)]))).toBe(9);
  });

  it('j=0 은 맨 아래 행(v 위쪽 좌표계)', () => {
    const m = rasterize(lv, [rect(0, 0, 1, 1)]);
    expect(m.data[0]).toBe(1);
    expect(m.get(0, 0)).toBe(1);
    const top = rasterize(lv, [rect(0, 179, 1, 180)]);
    expect(top.data[179 * MASK_W]).toBe(1);
    expect(pixelCenter(lv, 0, 0)).toEqual({ x: 0.5, y: 0.5 });
    expect(pixelCenter(lv, 319, 179)).toEqual({ x: 319.5, y: 179.5 });
  });

  it('짝-홀 규칙: 같은 폴리곤 안 이중으로 감싼 영역은 구멍', () => {
    // 바깥 100×100 사각형과 안쪽 50×50 을 폭 0 다리로 이은 한 폴리곤
    const ring: Polygon = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
      { x: 0, y: 50 },
      { x: 25, y: 50 },
      { x: 25, y: 75 },
      { x: 75, y: 75 },
      { x: 75, y: 25 },
      { x: 25, y: 25 },
      { x: 25, y: 50 },
      { x: 0, y: 50 },
    ];
    const m = rasterize(lv, [ring]);
    expect(maskCount(m)).toBe(100 * 100 - 50 * 50);
    expect(m.get(50, 50)).toBe(0);
    expect(m.get(10, 50)).toBe(1);
    // 오각별: 가운데 오각형은 감김수 2 → 짝-홀에서 비어 있다
    const star: Polygon = [];
    for (let k = 0; k < 5; k++) {
      const a = (Math.PI / 2) + (k * 4 * Math.PI) / 5;
      star.push({ x: 160 + 60 * Math.cos(a), y: 90 + 60 * Math.sin(a) });
    }
    const s = rasterize(lv, [star]);
    expect(s.get(160, 90)).toBe(0);
    expect(s.get(160, 140)).toBe(1);
  });

  it('폴리곤끼리는 합집합(XOR 아님)', () => {
    const a = rect(10, 10, 30, 30);
    const b = rect(20, 20, 40, 40);
    expect(maskCount(rasterize(lv, [a, b]))).toBe(400 + 400 - 100);
  });

  it('out 버퍼는 비운 뒤 다시 쓴다', () => {
    const m = new Mask();
    rasterize(lv, [rect(0, 0, 50, 50)], m);
    rasterize(lv, [rect(100, 100, 110, 110)], m);
    expect(maskCount(m)).toBe(100);
  });

  it('스크린 크기 ≠ 마스크 해상도: 픽셀 중심 = (i+0.5)·width/W', () => {
    const big: LevelData = { ...lv, screen: { ...lv.screen, width: 640, height: 360 } };
    expect(maskCount(rasterize(big, [rect(20, 60, 40, 80)]))).toBe(100);
    expect(pixelCenter(big, 0, 0)).toEqual({ x: 1, y: 1 });
  });

  it('스크린 밖은 잘린다, 비정상 좌표는 무시', () => {
    expect(maskCount(rasterize(lv, [rect(-50, -50, 5, 5)]))).toBe(25);
    expect(maskCount(rasterize(lv, [[{ x: NaN, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]]))).toBe(0);
    expect(maskCount(rasterize(lv, [[{ x: 0, y: 0 }, { x: 10, y: 10 }]]))).toBe(0);
  });
});

describe('마스크 연산·IoU (R-3.3)', () => {
  const A = rasterize(lv, [rect(10, 10, 30, 30)]);
  const B = rasterize(lv, [rect(20, 20, 40, 40)]);
  const Far = rasterize(lv, [rect(200, 100, 220, 120)]);

  it('동일 = 1, 서로소 = 0, 둘 다 비면 1', () => {
    expect(iou(A, A)).toBe(1);
    expect(iou(A, Far)).toBe(0);
    expect(iou(new Mask(), new Mask())).toBe(1);
    expect(iou(A, B)).toBeCloseTo(100 / 700, 12);
  });

  it('창: 창 안 픽셀만 센다', () => {
    const AF = maskOr(A, Far);
    expect(iou(A, AF)).toBeCloseTo(400 / 800, 12);
    expect(iou(A, AF, { u0: 0, v0: 0, u1: 100, v1: 100 }, lv)).toBe(1);
    expect(iou(Far, A, { u0: 0, v0: 0, u1: 15, v1: 15 }, lv)).toBe(0);
    expect(maskCount(A, { u0: 0, v0: 0, u1: 15, v1: 15 }, lv)).toBe(25);
    expect(windowToPixels(lv, { u0: 10, v0: 20, u1: 30.2, v1: 40 })).toEqual({ i0: 10, i1: 30, j0: 20, j1: 40 });
    // 거꾸로 준 창도 정규화
    expect(windowToPixels(lv, { u0: 30, v0: 40, u1: 10, v1: 20 })).toEqual({ i0: 10, i1: 30, j0: 20, j1: 40 });
  });

  it('and / or / sub', () => {
    expect(maskCount(maskAnd(A, B))).toBe(100);
    expect(maskCount(maskOr(A, B))).toBe(700);
    expect(maskCount(maskSub(A, B))).toBe(300);
  });

  it('maskHash: 같은 내용 = 같은 해시, 다르면 다름', () => {
    const A2 = rasterize(lv, [rect(10, 10, 30, 30)]);
    expect(maskHash(A2)).toBe(maskHash(A));
    expect(maskHash(B)).not.toBe(maskHash(A));
    expect(maskHash(A)).toMatch(/^[0-9a-f]{16}$/);
  });
});
