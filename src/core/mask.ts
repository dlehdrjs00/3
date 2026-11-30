/**
 * 고정 논리 마스크 (R-3.1, R-3.3).
 *
 * Uint8Array, 인덱스 j*W+i, j=0 이 맨 아래 행(스크린 v 위쪽 좌표계).
 * 픽셀 (i,j) 중심 (u,v) = ((i+0.5)·width/W, (j+0.5)·height/H).
 * 래스터: 행 중심 수평선 v_j 와 폴리곤 변의 교차를 반열린 규칙 ((a.y<=v)!==(b.y<=v)) 으로 구해
 * 정렬 후 짝-홀 구간 [x0,x1) 안에 중심 u_i 가 든 픽셀을 칠한다. 폴리곤끼리는 합집합.
 * 안티앨리어싱 없음. 브라우저 렌더 결과는 판정에 쓰지 않는다.
 */
import type { LevelData, Polygon, Rect, Vec2 } from './types';
import { MASK_H, MASK_W } from './constants';

export class Mask {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8Array;
  constructor(w: number = MASK_W, h: number = MASK_H) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h);
  }
  clear(): this {
    this.data.fill(0);
    return this;
  }
  get(i: number, j: number): number {
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return 0;
    return this.data[j * this.w + i]!;
  }
  clone(): Mask {
    const m = new Mask(this.w, this.h);
    m.data.set(this.data);
    return m;
  }
}

// ───────────────────────────── 픽셀 격자 ─────────────────────────────

/** 픽셀 중심 표 (스크린 크기 × 마스크 해상도별 캐시) */
export interface PixelGrid {
  W: number;
  H: number;
  width: number;
  height: number;
  uC: Float64Array; // uC[i] = (i+0.5)·width/W
  vC: Float64Array; // vC[j] = (j+0.5)·height/H
}

const gridCache = new Map<string, PixelGrid>();

export function pixelGrid(width: number, height: number, W: number = MASK_W, H: number = MASK_H): PixelGrid {
  const key = `${width}|${height}|${W}|${H}`;
  let g = gridCache.get(key);
  if (!g) {
    const uC = new Float64Array(W);
    const vC = new Float64Array(H);
    for (let i = 0; i < W; i++) uC[i] = ((i + 0.5) * width) / W;
    for (let j = 0; j < H; j++) vC[j] = ((j + 0.5) * height) / H;
    g = { W, H, width, height, uC, vC };
    gridCache.set(key, g);
  }
  return g;
}

export function levelGrid(level: LevelData, W: number = MASK_W, H: number = MASK_H): PixelGrid {
  return pixelGrid(level.screen.width, level.screen.height, W, H);
}

export function pixelCenter(level: LevelData, i: number, j: number): Vec2 {
  const W = MASK_W;
  const H = MASK_H;
  return {
    x: ((i + 0.5) * level.screen.width) / W,
    y: ((j + 0.5) * level.screen.height) / H,
  };
}

/** 정렬된 중심 배열 c[lo..hi) 에서 c[k] >= x 인 첫 k (없으면 hi) */
function firstAtLeast(c: Float64Array, x: number, lo: number, hi: number, approx: number): number {
  let k = approx;
  if (!(k >= lo)) k = lo; // NaN 포함
  if (k > hi) k = hi;
  while (k > lo && c[k - 1]! >= x) k--;
  while (k < hi && c[k]! < x) k++;
  return k;
}

/** 픽셀 창 [i0,i1) × [j0,j1) */
export interface PixWin {
  i0: number;
  i1: number;
  j0: number;
  j1: number;
}

export function gridWindow(g: PixelGrid, win: Rect | null | undefined): PixWin {
  if (!win) return { i0: 0, i1: g.W, j0: 0, j1: g.H };
  const u0 = Math.min(win.u0, win.u1);
  const u1 = Math.max(win.u0, win.u1);
  const v0 = Math.min(win.v0, win.v1);
  const v1 = Math.max(win.v0, win.v1);
  const sx = g.width / g.W;
  const sy = g.height / g.H;
  const i0 = firstAtLeast(g.uC, u0, 0, g.W, Math.ceil(u0 / sx - 0.5));
  const i1 = firstAtLeast(g.uC, u1, 0, g.W, Math.ceil(u1 / sx - 0.5));
  const j0 = firstAtLeast(g.vC, v0, 0, g.H, Math.ceil(v0 / sy - 0.5));
  const j1 = firstAtLeast(g.vC, v1, 0, g.H, Math.ceil(v1 / sy - 0.5));
  return { i0, i1, j0, j1 };
}

/** 창(스크린 사각형) → 중심이 [u0,u1)×[v0,v1) 안에 드는 픽셀 범위 [i0,i1) [j0,j1) */
export function windowToPixels(
  level: LevelData,
  win: Rect,
  W: number = MASK_W,
  H: number = MASK_H,
): { i0: number; i1: number; j0: number; j1: number } {
  return gridWindow(levelGrid(level, W, H), win);
}

// ───────────────────────────── 스팬 래스터 ─────────────────────────────

/** 스팬 버퍼: (j, i0, i1) 세 개씩 */
export class SpanBuf {
  data: Int32Array;
  n = 0; // 스팬 수
  constructor(cap = 1024) {
    this.data = new Int32Array(cap * 3);
  }
  reset(): void {
    this.n = 0;
  }
  push(j: number, i0: number, i1: number): void {
    const k = this.n * 3;
    if (k + 3 > this.data.length) {
      const nd = new Int32Array(this.data.length * 2);
      nd.set(this.data);
      this.data = nd;
    }
    this.data[k] = j;
    this.data[k + 1] = i0;
    this.data[k + 2] = i1;
    this.n++;
  }
}

let xsBuf = new Float64Array(64);

/**
 * 폴리곤 하나를 픽셀 창 안에서 스팬으로 래스터한다(짝-홀). 결과를 out 에 덧붙인다.
 * 한 폴리곤의 스팬들은 서로 겹치지 않는다.
 */
export function scanPolygon(poly: Polygon, g: PixelGrid, pw: PixWin, out: SpanBuf): void {
  const n = poly.length;
  if (n < 3) return;
  if (pw.i0 >= pw.i1 || pw.j0 >= pw.j1) return;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let k = 0; k < n; k++) {
    const p = poly[k]!;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (xsBuf.length < n) xsBuf = new Float64Array(n * 2);
  const xs = xsBuf;
  const vC = g.vC;
  const uC = g.uC;
  const sx = g.width / g.W;
  const sy = g.height / g.H;
  // 교차가 생길 수 있는 행: minY ≤ v < maxY
  const ja = firstAtLeast(vC, minY, pw.j0, pw.j1, Math.ceil(minY / sy - 0.5));
  for (let j = ja; j < pw.j1; j++) {
    const v = vC[j]!;
    if (v >= maxY) break;
    let m = 0;
    let a = poly[n - 1]!;
    for (let k = 0; k < n; k++) {
      const b = poly[k]!;
      if (a.y <= v !== b.y <= v) {
        const x = a.x + ((v - a.y) * (b.x - a.x)) / (b.y - a.y);
        // 삽입 정렬
        let t = m;
        while (t > 0 && xs[t - 1]! > x) {
          xs[t] = xs[t - 1]!;
          t--;
        }
        xs[t] = x;
        m++;
      }
      a = b;
    }
    for (let t = 0; t + 1 < m; t += 2) {
      const x0 = xs[t]!;
      const x1 = xs[t + 1]!;
      if (!(x1 > x0)) continue;
      const i0 = firstAtLeast(uC, x0, pw.i0, pw.i1, Math.ceil(x0 / sx - 0.5));
      if (i0 >= pw.i1) continue;
      const i1 = firstAtLeast(uC, x1, i0, pw.i1, Math.ceil(x1 / sx - 0.5));
      if (i1 > i0) out.push(j, i0, i1);
    }
  }
}

const tmpSpans = new SpanBuf(2048);

/** 스팬들을 1 로 칠한다 */
export function paintSpans(spans: SpanBuf, data: Uint8Array | Uint16Array, W: number, from = 0, to = spans.n): void {
  const d = spans.data;
  for (let s = from; s < to; s++) {
    const k = s * 3;
    const row = d[k]! * W;
    data.fill(1, row + d[k + 1]!, row + d[k + 2]!);
  }
}

/** R-3.1 폴리곤들의 합집합을 out 에 래스터(먼저 비움) */
export function rasterize(level: LevelData, polys: Polygon[], out?: Mask): Mask {
  const m = out ?? new Mask();
  m.data.fill(0);
  const g = levelGrid(level, m.w, m.h);
  const pw: PixWin = { i0: 0, i1: m.w, j0: 0, j1: m.h };
  for (const poly of polys) {
    tmpSpans.reset();
    scanPolygon(poly, g, pw, tmpSpans);
    paintSpans(tmpSpans, m.data, m.w);
  }
  return m;
}

/** 창 안에서만 래스터(창 밖은 0) */
export function rasterizeWindow(level: LevelData, polys: Polygon[], win: Rect | null, out?: Mask): Mask {
  const m = out ?? new Mask();
  m.data.fill(0);
  const g = levelGrid(level, m.w, m.h);
  const pw = gridWindow(g, win);
  for (const poly of polys) {
    tmpSpans.reset();
    scanPolygon(poly, g, pw, tmpSpans);
    paintSpans(tmpSpans, m.data, m.w);
  }
  return m;
}

// ───────────────────────────── 마스크 연산 ─────────────────────────────

function sameSize(a: Mask, b: Mask): void {
  if (a.w !== b.w || a.h !== b.h) throw new Error('마스크 크기가 다름');
}

export function maskOr(a: Mask, b: Mask, out?: Mask): Mask {
  sameSize(a, b);
  const m = out ?? new Mask(a.w, a.h);
  const ad = a.data;
  const bd = b.data;
  const od = m.data;
  for (let k = 0; k < od.length; k++) od[k] = ad[k]! | bd[k]!;
  return m;
}

export function maskAnd(a: Mask, b: Mask, out?: Mask): Mask {
  sameSize(a, b);
  const m = out ?? new Mask(a.w, a.h);
  const ad = a.data;
  const bd = b.data;
  const od = m.data;
  for (let k = 0; k < od.length; k++) od[k] = ad[k]! & bd[k]!;
  return m;
}

/** a ∖ b */
export function maskSub(a: Mask, b: Mask, out?: Mask): Mask {
  sameSize(a, b);
  const m = out ?? new Mask(a.w, a.h);
  const ad = a.data;
  const bd = b.data;
  const od = m.data;
  for (let k = 0; k < od.length; k++) od[k] = ad[k]! & (bd[k]! ^ 1) & 1;
  return m;
}

function pixWinFor(m: Mask, win: Rect | null | undefined, level: LevelData | undefined): PixWin {
  if (!win) return { i0: 0, i1: m.w, j0: 0, j1: m.h };
  if (!level) throw new Error('창을 쓰려면 level 이 필요함');
  return gridWindow(levelGrid(level, m.w, m.h), win);
}

export function maskCount(m: Mask, win?: Rect, level?: LevelData): number {
  const pw = pixWinFor(m, win, level);
  const d = m.data;
  let c = 0;
  for (let j = pw.j0; j < pw.j1; j++) {
    const row = j * m.w;
    for (let i = pw.i0; i < pw.i1; i++) if (d[row + i]) c++;
  }
  return c;
}

/** R-3.3 IoU(A,B) = |A∩B|/|A∪B|, 합집합 0 이면 1. 창이 있으면 창 안 픽셀만. */
export function iou(a: Mask, b: Mask, win?: Rect | null, level?: LevelData): number {
  sameSize(a, b);
  const pw = pixWinFor(a, win, level);
  const ad = a.data;
  const bd = b.data;
  let inter = 0;
  let uni = 0;
  for (let j = pw.j0; j < pw.j1; j++) {
    const row = j * a.w;
    for (let i = pw.i0; i < pw.i1; i++) {
      const x = ad[row + i]!;
      const y = bd[row + i]!;
      if (x && y) inter++;
      if (x || y) uni++;
    }
  }
  return uni === 0 ? 1 : inter / uni;
}
