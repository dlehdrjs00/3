/**
 * 서브포즈 판정 (R-3, R-5.8, R-7, R-8).
 *
 * 한 장면에서: 목표 T, 실제 S(픽셀별 그림자 개수 버퍼 C, S = C>0), 배우 몸 A_i.
 *  - 전체 IoU(T,S)
 *  - 노출 e_i = |A_i ∖ O_i| / |A_i|, O_i = C − A_i > 0 (그 배우 몸을 뺀 실제 그림자 합집합)  (R-3.4)
 *    목표 윤곽 T 는 엄폐물이 아니다 — 몸은 실제 그림자(장치·세트·역할 소품·다른 배우)에 가려질 때만 숨는다.
 *    (15단계까지는 T ∪ O_i 로 가렸다 — 독립 검수 RV1 에서 바꿈)
 *  - 부위 창 IoU(S∩W, T∩W)  (R-7.4)
 *  - 인사 분류 N/B/X  (R-8.1)
 *  - 교대 IoU: 장치 마스크·역할 마스크 vs 부위 목표 (창 안, R-5.8)
 * 버퍼는 모듈 안에서 재사용한다(캐스터별 임시 마스크 할당 없음).
 */
import type { ActorId, LevelData, PartId, PartSpec, Polygon, RoleId, Scene, SimState, SubposeJudge, Subpose, ToolId } from './types';
import { MASK_H, MASK_W } from './constants';
import { Mask, SpanBuf, gridWindow, levelGrid, scanPolygon, type PixWin, type PixelGrid } from './mask';
import { cellAnchor, placeShape } from './geom';
import { levelIndex } from './resolve';

export interface SceneMasks {
  T: Mask;
  S: Mask;
  missing: Mask; // T∖S
  protrude: Mask; // S∖T
  exposed: Mask; // 노출 픽셀
}

interface Buffers {
  g: PixelGrid;
  T: Uint8Array;
  C: Uint16Array;
  X: Uint8Array;
  Y: Uint8Array;
  Z: Uint8Array;
  spans: SpanBuf;
  body: SpanBuf;
}

let bufs: Buffers | null = null;

function buffers(level: LevelData): Buffers {
  const g = levelGrid(level, MASK_W, MASK_H);
  if (!bufs || bufs.g !== g) {
    const N = g.W * g.H;
    bufs = {
      g,
      T: new Uint8Array(N),
      C: new Uint16Array(N),
      X: new Uint8Array(N),
      Y: new Uint8Array(N),
      Z: new Uint8Array(N),
      spans: new SpanBuf(4096),
      body: new SpanBuf(2048),
    };
  }
  return bufs;
}

/** 인사 분류용 머리 p=0 / p=1 목표 폴리곤 (R-8.1) */
function bowPolys(level: LevelData): { head: PartSpec; N: Polygon; B: Polygon } | null {
  if (!level.bow) return null;
  const head = levelIndex(level).part.get(level.bow.partId);
  if (!head) return null;
  const anchor = cellAnchor(level, head.cell);
  return { head, N: placeShape(level, head.shape, anchor, 0), B: placeShape(level, head.shape, anchor, 1) };
}

function paint(sp: SpanBuf, d: Uint8Array, W: number, from = 0): void {
  const a = sp.data;
  for (let s = from; s < sp.n; s++) {
    const k = s * 3;
    const row = a[k]! * W;
    d.fill(1, row + a[k + 1]!, row + a[k + 2]!);
  }
}

/** 창 안 IoU: (C>0 또는 a) vs b */
function iouWinCount(a: Uint8Array | Uint16Array, b: Uint8Array, W: number, pw: PixWin): number {
  let inter = 0;
  let uni = 0;
  for (let j = pw.j0; j < pw.j1; j++) {
    const row = j * W;
    for (let k = row + pw.i0, e = row + pw.i1; k < e; k++) {
      const x = a[k]! > 0;
      const y = b[k]! > 0;
      if (x && y) inter++;
      if (x || y) uni++;
    }
  }
  return uni === 0 ? 1 : inter / uni;
}

function clearWin(d: Uint8Array, W: number, pw: PixWin): void {
  for (let j = pw.j0; j < pw.j1; j++) d.fill(0, j * W + pw.i0, j * W + pw.i1);
}

export interface EvalOut {
  judge: SubposeJudge;
  masks?: SceneMasks;
}

/** 장면 하나를 판정한다. wantMasks 면 표시용 마스크도 만든다(새로 할당). */
export function evaluateScene(level: LevelData, scene: Scene, wantMasks: boolean): EvalOut {
  const B = buffers(level);
  const g = B.g;
  const W = g.W;
  const H = g.H;
  const full: PixWin = { i0: 0, i1: W, j0: 0, j1: H };
  const T = B.T;
  const C = B.C;
  T.fill(0);
  C.fill(0);
  let bj0 = H;
  let bj1 = 0;
  let bi0 = W;
  let bi1 = 0;
  const grow = (sp: SpanBuf, from: number): void => {
    const a = sp.data;
    for (let s = from; s < sp.n; s++) {
      const k = s * 3;
      const j = a[k]!;
      if (j < bj0) bj0 = j;
      if (j + 1 > bj1) bj1 = j + 1;
      if (a[k + 1]! < bi0) bi0 = a[k + 1]!;
      if (a[k + 2]! > bi1) bi1 = a[k + 2]!;
    }
  };

  // T
  const sp = B.spans;
  for (const part of level.parts) {
    const poly = scene.target[part.id];
    if (!poly) continue;
    sp.reset();
    scanPolygon(poly, g, full, sp);
    paint(sp, T, W);
    grow(sp, 0);
  }

  // C (그림자 개수), 배우 몸 스팬은 따로 보관
  const body = B.body;
  body.reset();
  const bodies: Array<{ actorId: ActorId; from: number; to: number }> = [];
  for (const c of scene.casters) {
    let buf: SpanBuf;
    let from: number;
    if (c.kind === 'actorBody' && c.actorId !== undefined) {
      buf = body;
      from = body.n;
    } else {
      buf = sp;
      sp.reset();
      from = 0;
    }
    scanPolygon(c.screen, g, full, buf);
    const a = buf.data;
    for (let s = from; s < buf.n; s++) {
      const k = s * 3;
      const row = a[k]! * W;
      for (let t = row + a[k + 1]!, e = row + a[k + 2]!; t < e; t++) C[t]!++;
    }
    grow(buf, from);
    if (buf === body) bodies.push({ actorId: c.actorId!, from, to: body.n });
  }

  // 전체 IoU (경계 상자 안만)
  let inter = 0;
  let uni = 0;
  for (let j = bj0; j < bj1; j++) {
    const row = j * W;
    for (let k = row + bi0, e = row + bi1; k < e; k++) {
      const s = C[k]! > 0;
      const t = T[k]! !== 0;
      if (s && t) inter++;
      if (s || t) uni++;
    }
  }
  const globalIoU = uni === 0 ? 1 : inter / uni;

  // 노출(R-3.4): 몸 픽셀 중 그림자 개수가 1(자기 몸뿐) = 다른 실제 그림자에 가려지지 않은 픽셀. 목표 T 는 보지 않는다.
  const exposure: Record<ActorId, number> = {};
  for (const a of level.actors) exposure[a.id] = 0;
  const exposedMask = wantMasks ? new Mask(W, H) : null;
  for (const b of bodies) {
    let area = 0;
    let exp = 0;
    const a = body.data;
    for (let s = b.from; s < b.to; s++) {
      const k = s * 3;
      const row = a[k]! * W;
      for (let t = row + a[k + 1]!, e = row + a[k + 2]!; t < e; t++) {
        area++;
        if (C[t] === 1) {
          exp++;
          if (exposedMask) exposedMask.data[t] = 1;
        }
      }
    }
    const e = area === 0 ? 0 : exp / area;
    exposure[b.actorId] = Math.max(exposure[b.actorId] ?? 0, e);
  }

  // 부위 창 IoU
  const partIoU: Record<PartId, number> = {};
  for (const part of level.parts) {
    if (!part.window) {
      partIoU[part.id] = globalIoU;
      continue;
    }
    const pw = gridWindow(g, part.window);
    partIoU[part.id] = iouWinCount(C, T, W, pw);
  }

  // 인사 분류
  let bowClass: 'N' | 'B' | 'X' | null = null;
  const bp = level.bow ? bowPolys(level) : null;
  if (level.bow && bp) {
    const pw = bp.head.window ? gridWindow(g, bp.head.window) : full;
    const X = B.X;
    const Y = B.Y;
    clearWin(X, W, pw);
    clearWin(Y, W, pw);
    for (const part of level.parts) {
      const isHead = part.id === bp.head.id;
      const pn = isHead ? bp.N : scene.target[part.id];
      const pb = isHead ? bp.B : scene.target[part.id];
      if (pn) {
        sp.reset();
        scanPolygon(pn, g, pw, sp);
        paint(sp, X, W);
      }
      if (pb) {
        if (pb !== pn) {
          sp.reset();
          scanPolygon(pb, g, pw, sp);
        }
        paint(sp, Y, W);
      }
    }
    const a = iouWinCount(C, X, W, pw);
    const b = iouWinCount(C, Y, W, pw);
    const thr = level.bow.threshold;
    if (a >= thr && a >= b) bowClass = 'N';
    else if (b >= thr && b > a) bowClass = 'B';
    else bowClass = 'X';
  }

  const judge: SubposeJudge = {
    q: (scene.q ?? 3) as Subpose,
    iou: globalIoU,
    exposure,
    partIoU,
    bowClass,
  };
  if (!wantMasks) return { judge };

  const Tm = new Mask(W, H);
  const Sm = new Mask(W, H);
  const missing = new Mask(W, H);
  const protrude = new Mask(W, H);
  for (let k = 0; k < W * H; k++) {
    const s = C[k]! > 0 ? 1 : 0;
    const t = T[k]! ? 1 : 0;
    Tm.data[k] = t;
    Sm.data[k] = s;
    missing.data[k] = t & (s ^ 1);
    protrude.data[k] = s & (t ^ 1);
  }
  return { judge, masks: { T: Tm, S: Sm, missing, protrude, exposed: exposedMask! } };
}

/** UI·검증용: 장면 판정 + 표시 마스크 */
export function judgeScene(level: LevelData, scene: Scene): SubposeJudge & { masks: SceneMasks } {
  const r = evaluateScene(level, scene, true);
  return { ...r.judge, masks: r.masks! };
}

/**
 * R-12.6 장치 마스크에 드는 작동기: 박 시작 상태(state)에서 신호(못·캠·래치)가 하나라도 연결된 작동기 id.
 * 연결 안 된 예비 작동기는 기계 신호로 움직일 수 없으므로 교대·걸쇠 유지 판정에서 뺀다(관객 판정에는 그대로 쓰인다).
 */
export function linkedActuators(state: SimState): Set<ToolId> {
  return new Set(Object.values(state.signals).map((sg) => sg.actuatorId));
}

/** 장치 캐스터가 마스크에 드는가: kind 'device' 이고(고정물 아님), linked 가 주어지면 그 안에 있어야 한다 */
function inDeviceMask(c: Scene['casters'][number], linked?: ReadonlySet<ToolId>): boolean {
  return c.kind === 'device' && (!linked || (c.toolId !== undefined && linked.has(c.toolId)));
}

/**
 * R-5.8 교대 IoU (창 안): 장치 마스크 D(R-12.6: 고정물 아닌 작동기 중 linked 에 든 것 — linked 생략 시 전부) 와 역할 소품 R 을
 * 그 부위 목표 폴리곤 Tp 와 비교. 엔진은 linked = linkedActuators(박 시작 상태)를 넘긴다.
 */
export function handoverIoU(
  level: LevelData,
  scene: Scene,
  roleId: RoleId,
  linked?: ReadonlySet<ToolId>,
): { device: number; role: number } {
  const ix = levelIndex(level);
  const role = ix.role.get(roleId);
  const part = role ? ix.part.get(role.partId) : undefined;
  if (!role || !part) return { device: 0, role: 0 };
  const B = buffers(level);
  const g = B.g;
  const W = g.W;
  const pw = gridWindow(g, part.window);
  const D = B.X;
  const R = B.Y;
  const Tp = B.Z;
  clearWin(D, W, pw);
  clearWin(R, W, pw);
  clearWin(Tp, W, pw);
  const sp = B.spans;
  for (const c of scene.casters) {
    if (inDeviceMask(c, linked)) {
      sp.reset();
      scanPolygon(c.screen, g, pw, sp);
      paint(sp, D, W);
    } else if (c.kind === 'rolePiece' && c.id === `role:${roleId}`) {
      sp.reset();
      scanPolygon(c.screen, g, pw, sp);
      paint(sp, R, W);
    }
  }
  const tpoly = scene.target[part.id];
  if (tpoly) {
    sp.reset();
    scanPolygon(tpoly, g, pw, sp);
    paint(sp, Tp, W);
  }
  return { device: iouWinCount(D, Tp, W, pw), role: iouWinCount(R, Tp, W, pw) };
}

/**
 * R-7.4b 걸쇠 유지 IoU (창 안): 역할을 맡는 그림자 H = (장치 마스크의 작동기 ∪ 역할 소품) 을
 * 그 부위 목표 폴리곤 Tp 와 비교. 몸통 세트·머리 경첩(고정물)·배우 몸은 빼므로 인사 같은 다른 부위의 움직임이
 * 섞이지 않는다. 둘 다 창 안에 없으면 1. linked 는 handoverIoU 와 같다(생략 시 고정물 아닌 작동기 전부).
 */
export function holdIoU(level: LevelData, scene: Scene, roleId: RoleId, linked?: ReadonlySet<ToolId>): number {
  const ix = levelIndex(level);
  const role = ix.role.get(roleId);
  const part = role ? ix.part.get(role.partId) : undefined;
  if (!role || !part) return 0;
  const B = buffers(level);
  const g = B.g;
  const W = g.W;
  const pw = gridWindow(g, part.window);
  const Hm = B.X;
  const Tp = B.Z;
  clearWin(Hm, W, pw);
  clearWin(Tp, W, pw);
  const sp = B.spans;
  for (const c of scene.casters) {
    if (c.kind !== 'rolePiece' && !inDeviceMask(c, linked)) continue;
    sp.reset();
    scanPolygon(c.screen, g, pw, sp);
    paint(sp, Hm, W);
  }
  const tpoly = scene.target[part.id];
  if (tpoly) {
    sp.reset();
    scanPolygon(tpoly, g, pw, sp);
    paint(sp, Tp, W);
  }
  return iouWinCount(Hm, Tp, W, pw);
}

/**
 * 부위 창 W 안에 그림자가 한 픽셀이라도 닿는 비고정 작동기(kind 'device')의 toolId — 캐스터 순(레벨 도구 순).
 * 두 곳에 쓴다: (1) 교대 실패 안내(engine stuckDeviceHint — R-5.8 장치 그림자가 모자랄 때 창 안 장치를 짚음, 안내만),
 * (2) R-7.4b 잠금 전 걸쇠 유지 검사의 발동 조건 — 이 박에 움직인 비고정 작동기가 부위 창에 닿는가(engine holdMoved).
 * (2) 는 잠금 전 hold 검사 여부를 정하므로 판정(오차 +4)에 영향을 준다. 잠금 뒤에는 CueCheck.moved(실패 문구)만 가른다.
 * 이 함수 자체는 마스크·IoU 값을 바꾸지 않는다.
 */
export function devicesInWindow(level: LevelData, scene: Scene, partId: PartId): ToolId[] {
  const part = levelIndex(level).part.get(partId);
  if (!part) return [];
  const B = buffers(level);
  const pw = gridWindow(B.g, part.window);
  const sp = B.spans;
  const out: ToolId[] = [];
  for (const c of scene.casters) {
    if (c.kind !== 'device' || c.toolId === undefined) continue;
    sp.reset();
    scanPolygon(c.screen, B.g, pw, sp);
    if (sp.n > 0) out.push(c.toolId);
  }
  return out;
}

/** 장면의 캐스터 일부만 래스터한 마스크 (UI 표시·디버그용) */
export function castersMask(level: LevelData, scene: Scene, pick: (kind: string, id: string) => boolean): Mask {
  const g = levelGrid(level);
  const m = new Mask(g.W, g.H);
  const sp = new SpanBuf(256);
  const full: PixWin = { i0: 0, i1: g.W, j0: 0, j1: g.H };
  for (const c of scene.casters) {
    if (!pick(c.kind, c.id)) continue;
    sp.reset();
    scanPolygon(c.screen, g, full, sp);
    paint(sp, m.data, g.W);
  }
  return m;
}
