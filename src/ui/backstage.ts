/**
 * 무대 뒤(위에서 본 도면) 배치·렌더·탭 판정.
 *
 * 도식 배치: 가로 = 열(같은 간격), 세로 = 레일(광원 위 → 스크린 아래). 열은 광원 쪽으로 갈수록 조금씩 모이는
 * 완만한 원근(레일마다 PERSP 만큼)으로 그려 "같은 열 = 같은 광선"이 곧은 선으로 보이게 하되, 실제 기하(1레일이 0.5배로
 * 모임)보다 덜 모아 휴대폰 세로에서도 칸이 40px 안팎이 되게 한다. 깊이 순서·열 순서는 실제와 같다.
 * 출구(트랩)는 마지막 레일과 스크린 사이 '출구 띠'에 실제 가로 위치(열 사이 비율)대로 놓고, 나갈 수 있는 칸에서 점선을 잇는다.
 *
 * 라벨은 labelPlacer 로 충돌을 피한다: 배우 이름(반드시) > 출구 > 바퀴 > 큐 > 장치 > 연결선 > 자리 > 세트 순.
 * 자리가 없으면 짧은 글자로 줄이고, 그래도 없으면 생략한다(생략된 내용은 아래 상세 줄·탭 설명에서 읽을 수 있다).
 */
import { chebyshev, josa, project } from '../core';
import { REACH } from '../core/constants';
import type { ActorId, CellRef, LevelData, SimState, SourceId } from '../core/types';
import { ACTUATOR_KIND_GLYPH, actorShape, sameTarget, targetKey, type Target } from './labels';
import { estimateWidth, placeLabels, type Box, type LabelReq, type Measure, type Obstacle, type Placed } from './labelPlacer';
import { drawShape } from './screenRender';

export interface Pt {
  x: number;
  y: number;
}

const FONT = 'system-ui, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
/** 레일 하나 차이의 원근 축소율(도식) */
const PERSP = 0.12;

function splitRailName(name: string): [string, string] {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(name);
  return m ? [m[1], m[2]] : [name, ''];
}

export class BackstageLayout {
  readonly level: LevelData;
  readonly w: number;
  readonly h: number;
  readonly compact: boolean;
  readonly gutterL: number;
  readonly padR = 8;
  /** 칸 크기(가로·세로)와 작은 쪽 */
  readonly cellW: number;
  readonly cellH: number;
  readonly cellSize: number;
  readonly yLight: number;
  readonly yScreen: number;
  readonly yExit: number;
  private readonly railY: number[];
  private readonly d: number;
  private readonly cx: number;
  private readonly k: number;
  private readonly mid: number;
  private readonly anchors = new Map<string, Pt>();

  constructor(level: LevelData, w: number, h: number) {
    this.level = level;
    this.w = w;
    this.h = h;
    const N = Math.max(1, level.rails.length);
    const C = Math.max(1, level.columns.length);
    this.compact = w < 460;
    // 레일 이름 칸(40px)은 줄이지 않는다: 칸 폭은 원근(조명 쪽 레일이 좁음)과 다섯 열이 정하므로 10px 줄여도 칸은 1px 남짓 넓어질 뿐이고
    // 가장 넓은 3레일 첫 칸이 '3레일' 글자를 덮는다(4단계 측정, 320폭)
    this.gutterL = this.compact ? 40 : 66;
    // 낮은 도면(휴대폰 세로, 높이 < 216): 위(광원)·아래(출구·스크린) 띠를 조금 줄여 칸 높이에 준다
    const short = this.compact && h < 216;
    const topPad = this.compact ? (short ? 22 : 26) : 30;
    const exitZone = level.exits.length ? (this.compact ? (short ? 26 : 30) : 36) : 6;
    const screenZone = short ? 20 : 22;
    this.d = Math.max(16, (h - topPad - exitZone - screenZone) / N);
    this.railY = [];
    for (let r = 0; r < N; r++) this.railY.push(topPad + this.d * (r + 0.5));
    this.mid = (C - 1) / 2;
    const s0 = this.railS(0);
    const halfW = Math.max(20, (w - this.padR - this.gutterL) / 2);
    this.cx = this.gutterL + halfW;
    this.k = C > 1 ? (halfW + 3) / (this.mid + s0 / 2) : halfW;
    let cw = C > 1 ? this.k * s0 - 6 : halfW * 2 - 6;
    let ch = this.d - 6;
    cw = Math.min(cw, 66, ch * 1.5);
    ch = Math.min(ch, 66, cw * 1.25);
    this.cellW = Math.max(14, cw);
    this.cellH = Math.max(14, ch);
    this.cellSize = Math.min(this.cellW, this.cellH);
    this.yLight = 12;
    this.yScreen = h - 15;
    this.yExit = this.railY[N - 1] + this.cellH / 2 + Math.max(10, (this.yScreen - 6 - (this.railY[N - 1] + this.cellH / 2)) / 2);
    for (let r = 0; r < N; r++) for (let c = 0; c < C; c++) this.anchors.set(`${r},${c}`, this.pointAt(r, c));
  }

  /** 레일(분수 가능)의 원근 배율 */
  railS(rf: number): number {
    const N = Math.max(1, this.level.rails.length);
    return 1 - PERSP * (N - 1 - rf);
  }

  railYAt(rf: number): number {
    return this.railY[0] + this.d * rf;
  }

  /** 분수 레일·열 → 캔버스 좌표 (같은 열이면 곧은 선) */
  pointAt(rf: number, cf: number): Pt {
    return { x: this.cx + (cf - this.mid) * this.k * this.railS(rf), y: this.railYAt(rf) };
  }

  /** 캔버스 y 에서의 분수 레일 */
  railAtY(y: number): number {
    return (y - this.railY[0]) / this.d;
  }

  /** 스크린 u 좌표 → 분수 열 (열 기준점 사이 선형, 바깥은 연장) */
  colFrac(u: number): number {
    const cols = this.level.columns;
    if (cols.length < 2) return 0;
    let i = 0;
    while (i < cols.length - 2 && u > cols[i + 1].u) i++;
    const a = cols[i];
    const b = cols[i + 1];
    return i + (u - a.u) / Math.max(1e-9, b.u - a.u);
  }

  cell(c: CellRef): Pt {
    return this.anchors.get(`${c.r},${c.c}`) ?? this.pointAt(c.r, c.c);
  }

  cellRect(c: CellRef): Box {
    const p = this.cell(c);
    return { x: p.x - this.cellW / 2, y: p.y - this.cellH / 2, w: this.cellW, h: this.cellH };
  }

  exit(id: string): Pt | null {
    const e = this.level.exits.find((x) => x.id === id);
    if (!e) return null;
    const N = Math.max(1, this.level.rails.length);
    const u = e.pos.z > 0 ? project(this.level, e.pos).x : e.pos.x;
    const cf = this.colFrac(u);
    const x = this.cx + (cf - this.mid) * this.k * this.railS(N - 1);
    return { x: Math.max(this.gutterL + 14, Math.min(this.w - this.padR - 14, x)), y: this.yExit };
  }

  get iconR(): number {
    return Math.max(6, this.cellSize * 0.17);
  }

  get devSize(): number {
    return Math.max(12, this.cellSize * 0.34);
  }

  get actorR(): number {
    return Math.max(8, this.cellSize * 0.23);
  }

  source(id: SourceId): Pt | null {
    const w = this.level.wheels.find((x) => x.id === id) ?? this.level.cues.find((x) => x.id === id);
    if (!w) return null;
    const p = this.cell(w.cell);
    const r = this.iconR;
    return { x: p.x - this.cellW / 2 + r + 2, y: p.y - this.cellH / 2 + r + 2 };
  }

  actuatorAt(c: CellRef): Pt {
    const p = this.cell(c);
    const s = this.devSize;
    return { x: p.x + this.cellW / 2 - s / 2 - 2, y: p.y - this.cellH / 2 + s / 2 + 2 };
  }

  actorAt(c: CellRef): Pt {
    const p = this.cell(c);
    return { x: p.x, y: p.y + this.cellH * 0.12 };
  }

  rolePieceAt(c: CellRef): Pt {
    const p = this.cell(c);
    return { x: p.x - this.cellW / 2 + 7, y: p.y + this.cellH / 2 - 7 };
  }

  /** 연결선(동력원 → 작동기)의 곡선 제어점: 같은 줄의 아이콘을 지나가지 않게 위로 휘게 */
  linkCurve(a: Pt, b: Pt): { c: Pt; mid: Pt } {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len;
    let ny = dx / len;
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const bend = Math.min(30, len * 0.3);
    const c = { x: (a.x + b.x) / 2 + nx * bend, y: (a.y + b.y) / 2 + ny * bend };
    return { c, mid: { x: (a.x + b.x) / 4 + c.x / 2, y: (a.y + b.y) / 4 + c.y / 2 } };
  }

  light(): Pt {
    const u = this.level.light.x;
    const cf = this.colFrac(u);
    const rf = this.railAtY(this.yLight);
    return { x: this.cx + (cf - this.mid) * this.k * Math.max(0.2, this.railS(rf)), y: this.yLight };
  }

  /** 하위 호환: 물리 (x,z) → 캔버스 (깊이로 분수 레일, 투영 u 로 분수 열) */
  map(x: number, z: number): Pt {
    const L = this.level;
    const rails = L.rails;
    let rf = 0;
    if (rails.length > 1) {
      let i = 0;
      while (i < rails.length - 2 && z > rails[i + 1].z) i++;
      rf = i + (z - rails[i].z) / Math.max(1e-9, rails[i + 1].z - rails[i].z);
    }
    const u = z > 0 ? L.light.x + ((x - L.light.x) * L.screen.z) / z : x;
    return this.pointAt(rf, this.colFrac(u));
  }

  /** 점이 속한 칸(칸 사이 틈 절반까지 포함) */
  cellAtPoint(x: number, y: number, slack = 3): CellRef | null {
    const L = this.level;
    for (let r = 0; r < L.rails.length; r++)
      for (let c = 0; c < L.columns.length; c++) {
        const b = this.cellRect({ r, c });
        if (x >= b.x - slack && x <= b.x + b.w + slack && y >= b.y - slack && y <= b.y + b.h + slack) return { r, c };
      }
    return null;
  }

  /** 가장 가까운 칸과 칸 상자까지의 거리(안이면 0) */
  nearestCell(x: number, y: number): { cell: CellRef; d: number } | null {
    const L = this.level;
    let best: { cell: CellRef; d: number } | null = null;
    for (let r = 0; r < L.rails.length; r++)
      for (let c = 0; c < L.columns.length; c++) {
        const d = distToBox(this.cellRect({ r, c }), x, y);
        if (!best || d < best.d) best = { cell: { r, c }, d };
      }
    return best;
  }
}

function distToBox(b: Box, x: number, y: number): number {
  const dx = Math.max(b.x - x, 0, x - (b.x + b.w));
  const dy = Math.max(b.y - y, 0, y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

export interface BackstageView {
  state: SimState;
  /** 애니메이션 중 배우 위치(캔버스 좌표). null = 무대 밖 */
  actorPos?: Record<ActorId, Pt | null>;
  selectedActor: ActorId | null;
  candidates: Target[];
  pending: Target | null;
  focus: Target | null;
  dragOver: Target | null;
  dragOverOk?: boolean;
  /** 강조할 대상(설치 도구를 고른 경우의 작동기 등) — 라벨을 우선 표시 */
  related?: Target[];
  /** 대상 옆 말풍선(지시선) */
  callout?: { target: Target; text: string; bad?: boolean } | null;
  /** 배우 상태 문구 덮어쓰기('턱 연기 중' 등) */
  actorNotes: Record<ActorId, string>;
  banner?: string | null;
  locked: boolean;
  showReach: boolean;
  /** 출구 옆 잠김 표시(R-5.10: 역할 소품을 쥔 배우는 교대 전까지 못 나감). null/생략 = 표시 안 함 */
  exitLock?: string | null;
}

export interface BackstageDrawInfo {
  hidden: number;
  placed: number;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function text(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  opts: { size?: number; weight?: number; color?: string; align?: CanvasTextAlign; bg?: string; base?: CanvasTextBaseline } = {},
): void {
  ctx.save();
  ctx.font = `${opts.weight ?? 600} ${opts.size ?? 11}px ${FONT}`;
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = opts.base ?? 'middle';
  if (opts.bg) {
    const m = ctx.measureText(s).width;
    const hh = (opts.size ?? 11) + 4;
    const bx = opts.align === 'left' ? x - 2 : opts.align === 'right' ? x - m - 2 : x - m / 2 - 2;
    ctx.fillStyle = opts.bg;
    ctx.fillRect(bx, y - hh / 2, m + 4, hh);
  }
  ctx.fillStyle = opts.color ?? '#f4ead8';
  ctx.fillText(s, x, y);
  ctx.restore();
}

/** 대상의 캔버스 중심 */
function targetPoint(L: BackstageLayout, st: SimState, t: Target, actorPos?: Record<ActorId, Pt | null>): Pt | null {
  switch (t.kind) {
    case 'cell':
      return L.cell(t.cell);
    case 'exit':
      return L.exit(t.exitId);
    case 'actuator': {
      const a = st.actuators[t.toolId];
      return a ? L.actuatorAt(a.cell) : null;
    }
    case 'source':
      return L.source(t.id);
    case 'actor': {
      if (actorPos && t.actorId in actorPos) return actorPos[t.actorId] ?? null;
      const a = st.actors[t.actorId];
      return a?.cell ? L.actorAt(a.cell) : null;
    }
  }
}

/** 대상의 아이콘 상자(라벨 기준·강조 고리) */
export function targetBox(L: BackstageLayout, st: SimState, t: Target): Box | null {
  if (t.kind === 'cell') return L.cellRect(t.cell);
  const p = targetPoint(L, st, t);
  if (!p) return null;
  const r = targetRadius(L, t);
  return { x: p.x - r, y: p.y - r, w: r * 2, h: r * 2 };
}

function targetRadius(L: BackstageLayout, t: Target): number {
  switch (t.kind) {
    case 'cell':
      return L.cellSize * 0.5;
    case 'exit':
      return 12;
    case 'actuator':
      return L.devSize / 2 + 1;
    case 'source':
      return L.iconR + 1;
    case 'actor':
      return L.actorR + 1;
  }
}

function makeMeasure(ctx: CanvasRenderingContext2D | null): Measure {
  if (!ctx || typeof ctx.measureText !== 'function') return (t, s) => estimateWidth(t, s);
  const cache = new Map<string, number>();
  return (t, s, w) => {
    const key = `${w}|${s}|${t}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    ctx.font = `${w} ${s}px ${FONT}`;
    const v = ctx.measureText(t).width;
    cache.set(key, v);
    return v;
  };
}

/** 라벨 요청 목록(그리기와 테스트가 공유) */
export function backstageLabels(
  L: BackstageLayout,
  view: BackstageView,
): { reqs: LabelReq[]; obstacles: Obstacle[] } {
  const level = L.level;
  const st = view.state;
  const fs = L.compact ? 10 : 11;
  const fs2 = L.compact ? 9.5 : 10.5;
  const reqs: LabelReq[] = [];
  const obstacles: Obstacle[] = [];
  const relatedKeys = new Set<string>();
  for (const t of [...(view.related ?? []), ...view.candidates]) relatedKeys.add(targetKey(t));
  if (view.pending) relatedKeys.add(targetKey(view.pending));
  if (view.focus) relatedKeys.add(targetKey(view.focus));
  if (view.dragOver) relatedKeys.add(targetKey(view.dragOver));
  const boost = (t: Target) => (relatedKeys.has(targetKey(t)) ? 40 : 0);
  const sel = view.selectedActor ? st.actors[view.selectedActor] : null;

  // 고정 장식(레일 이름·광원·스크린 글자)은 장애물
  for (let r = 0; r < level.rails.length; r++) {
    const y = L.railYAt(r);
    obstacles.push({ id: `rail:${r}`, x: 0, y: y - 12, w: L.gutterL - 2, h: 24 });
  }
  const lp = L.light();
  obstacles.push({ id: 'light', x: lp.x - 10, y: lp.y - 10, w: 56, h: 20 });
  obstacles.push({ id: 'screen', x: L.w - 104, y: L.yScreen - 14, w: 104, h: 12 });
  if (view.banner) obstacles.push({ id: 'banner', x: 0, y: 2, w: Math.min(L.w * 0.42, estimateWidth(view.banner, 10) + 8), h: 16 });

  // 아이콘 장애물 + 라벨
  for (const spec of level.actors) {
    const t: Target = { kind: 'actor', actorId: spec.id };
    const p = targetPoint(L, st, t, view.actorPos);
    if (!p) continue;
    const r = L.actorR;
    const box = { x: p.x - r, y: p.y - r, w: r * 2, h: r * 2 };
    obstacles.push({ id: `actor:${spec.id}`, ...box });
    const note = view.actorNotes[spec.id];
    const selected = view.selectedActor === spec.id;
    reqs.push({
      id: `actor:${spec.id}`,
      ownerId: `actor:${spec.id}`,
      texts: note ? [`${spec.name} · ${note}`, spec.name] : [spec.name],
      anchor: box,
      priority: selected ? 130 : 110,
      size: fs,
      weight: 700,
      color: '#fff',
      bg: selected ? 'rgba(80,60,30,0.95)' : 'rgba(26,21,18,0.88)',
      border: selected ? '#ffffff' : undefined,
      sides: ['below', 'belowRight', 'belowLeft', 'right', 'left', 'above'],
      must: true,
    });
  }
  for (const act of Object.values(st.actuators)) {
    const t: Target = { kind: 'actuator', toolId: act.toolId };
    const box = targetBox(L, st, t);
    if (!box) continue;
    obstacles.push({ id: `act:${act.toolId}`, ...box });
    const tool = level.tools.find((x) => x.id === act.toolId);
    const nm = tool?.name ?? act.toolId;
    const pc = `${Math.round(act.p * 100)}%`;
    reqs.push({
      id: `act:${act.toolId}`,
      ownerId: `act:${act.toolId}`,
      texts: [`${nm} ${pc}${act.fixed ? '·고정' : ''}`, `${nm} ${pc}`],
      anchor: box,
      priority: 50 + boost(t),
      size: fs2,
      color: act.fixed ? '#d6c7b0' : '#ffd98a',
      bg: 'rgba(26,21,18,0.86)',
      sides: ['right', 'above', 'below', 'aboveRight', 'aboveLeft', 'left', 'belowRight'],
    });
  }
  for (const w of level.wheels) {
    const t: Target = { kind: 'source', id: w.id };
    const box = targetBox(L, st, t);
    if (!box) continue;
    obstacles.push({ id: `src:${w.id}`, ...box });
    const ws = st.wheels[w.id];
    const running = ws?.running ?? w.running;
    const code = `${ws?.period ?? w.period}·${ws?.phase ?? w.phase}${running ? '▶' : '■'}`;
    reqs.push({
      id: `src:${w.id}`,
      ownerId: `src:${w.id}`,
      texts: [`${w.name} ${code}`, code],
      anchor: box,
      priority: 70 + boost(t),
      size: fs2,
      weight: 700,
      color: running ? '#ffd98a' : '#d6c7b0',
      bg: 'rgba(26,21,18,0.86)',
      sides: ['left', 'above', 'below', 'aboveLeft', 'aboveRight', 'belowLeft', 'right'],
    });
  }
  for (const c of level.cues) {
    const t: Target = { kind: 'source', id: c.id };
    const box = targetBox(L, st, t);
    if (!box) continue;
    obstacles.push({ id: `src:${c.id}`, ...box });
    reqs.push({
      id: `src:${c.id}`,
      ownerId: `src:${c.id}`,
      texts: [`${c.name} ${c.beats.join('·')}박`, `큐 ${c.beats.join('·')}박`],
      anchor: box,
      priority: 60 + boost(t),
      size: fs2,
      color: '#ffd98a',
      bg: 'rgba(26,21,18,0.86)',
      sides: ['above', 'left', 'below', 'aboveLeft', 'aboveRight', 'right'],
    });
  }
  for (const e of level.exits) {
    const t: Target = { kind: 'exit', exitId: e.id };
    const box = targetBox(L, st, t);
    if (!box) continue;
    obstacles.push({ id: `exit:${e.id}`, ...box });
    const lock = view.exitLock ?? null;
    reqs.push({
      id: `exit:${e.id}`,
      ownerId: `exit:${e.id}`,
      texts: lock ? [`${e.name}(출구) 🔒${lock}`, `🔒${lock}`, `🔒교대 전`] : [`${e.name}(출구)`, e.name],
      anchor: box,
      priority: 90 + boost(t),
      size: fs,
      weight: 700,
      color: lock ? '#ffc857' : '#9fe3ae',
      bg: 'rgba(26,21,18,0.88)',
      border: lock ? 'rgba(255,200,87,0.7)' : undefined,
      sides: ['right', 'left', 'below', 'above'],
      must: true,
    });
  }
  for (const role of level.roles) {
    const rp = st.rolePieces[role.id];
    const part = level.parts.find((p) => p.id === role.partId);
    if (rp?.present && part) {
      const p = L.rolePieceAt(part.cell);
      obstacles.push({ id: `role:${role.id}`, x: p.x - 7, y: p.y - 7, w: 14, h: 14 });
    }
    const mine = sel?.boundRole === role.id;
    reqs.push({
      id: `post:${role.id}`,
      texts: [`${role.name} 자리`],
      anchor: L.cellRect(role.post),
      priority: mine ? 75 : 20,
      size: fs2 - 0.5,
      color: '#9fe3ae',
      bg: 'rgba(26,21,18,0.8)',
      sides: ['above', 'aboveLeft', 'aboveRight', 'below'],
    });
  }
  // 연결선 라벨(선 가운데)
  for (const sig of Object.values(st.signals)) {
    const sp = L.source(sig.sourceId);
    const act = st.actuators[sig.actuatorId];
    if (!sp || !act) continue;
    const ap = L.actuatorAt(act.cell);
    const wheel = st.wheels[sig.sourceId];
    const powered = wheel ? wheel.running : true;
    const tool = level.tools.find((t) => t.id === sig.toolId);
    const nm = tool?.name ?? sig.type;
    const { mid } = L.linkCurve(sp, ap);
    const mx = mid.x;
    const my = mid.y;
    const t: Target = { kind: 'actuator', toolId: sig.actuatorId };
    reqs.push({
      id: `sig:${sig.toolId}`,
      texts: [`${nm}${sig.spent ? '(사용됨)' : ''}${!powered ? ' · 동력 없음' : ''}`, `${nm}${!powered ? '·멈춤' : ''}`, nm],
      anchor: { x: mx - 2, y: my - 2, w: 4, h: 4 },
      priority: (powered ? 30 : 45) + boost(t),
      size: fs2 - 0.5,
      color: powered && !sig.spent ? '#ffd98a' : '#d6c7b0',
      bg: 'rgba(26,21,18,0.85)',
      sides: ['center', 'above', 'below', 'right', 'left'],
    });
  }
  for (const sp of level.setPieces) {
    const b = L.cellRect(sp.cell);
    reqs.push({
      id: `set:${sp.id}`,
      texts: [sp.name],
      anchor: { x: b.x, y: b.y + b.h - 6, w: b.w, h: 6 },
      priority: 10,
      size: fs2 - 1,
      color: '#e9dcc6',
      bg: 'rgba(74,59,49,0.9)',
      sides: ['center', 'below'],
    });
  }
  if (view.callout) {
    const box = targetBox(L, st, view.callout.target);
    if (box)
      reqs.push({
        id: 'callout',
        texts: [view.callout.text],
        anchor: box,
        priority: 300,
        size: fs,
        weight: 700,
        color: '#fff',
        bg: view.callout.bad ? 'rgba(120,20,40,0.95)' : 'rgba(18,52,74,0.96)',
        border: view.callout.bad ? '#ff3d71' : '#6ec8ff',
        sides: ['above', 'aboveRight', 'aboveLeft', 'right', 'left', 'below'],
        leader: true,
        must: true,
      });
  }
  return { reqs, obstacles };
}

export function drawBackstage(ctx: CanvasRenderingContext2D, L: BackstageLayout, view: BackstageView): BackstageDrawInfo {
  const level = L.level;
  const st = view.state;
  const s = L.cellSize;
  const N = level.rails.length;
  const C = level.columns.length;
  ctx.save();
  ctx.clearRect(0, 0, L.w, L.h);
  ctx.fillStyle = '#1a1512';
  ctx.fillRect(0, 0, L.w, L.h);

  // 광원 원뿔(부드러운 빛)
  const light = L.light();
  ctx.save();
  const yTop = L.railYAt(0) - L.cellH / 2 - 4;
  const left = L.pointAt(L.railAtY(L.yScreen), -0.6);
  const right = L.pointAt(L.railAtY(L.yScreen), C - 0.4);
  const cone = ctx.createLinearGradient(0, light.y, 0, L.yScreen);
  cone.addColorStop(0, 'rgba(255,236,170,0.16)');
  cone.addColorStop(1, 'rgba(255,236,170,0.03)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(light.x, light.y);
  ctx.lineTo(Math.max(L.gutterL, left.x), L.yScreen);
  ctx.lineTo(Math.min(L.w - 2, right.x), L.yScreen);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 열 = 광선(곧은 선): 1레일 위에서 스크린까지
  ctx.save();
  ctx.strokeStyle = 'rgba(242,181,68,0.18)';
  ctx.lineWidth = 1;
  const rfTop = L.railAtY(yTop);
  const rfScr = L.railAtY(L.yScreen);
  for (let c = 0; c < C; c++) {
    const a = L.pointAt(rfTop, c);
    const b = L.pointAt(rfScr, c);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();

  // 스크린 선 + 열 이름(그 열의 그림자가 생기는 스크린 부분)
  ctx.save();
  ctx.strokeStyle = '#f6cf86';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(L.gutterL - 4, L.yScreen);
  ctx.lineTo(L.w - 4, L.yScreen);
  ctx.stroke();
  ctx.restore();
  {
    // 출구 아이콘이 이 글자와 겹치면(좁은 폭) 짧게 쓴다
    const full = '스크린(관객 쪽) ▼';
    const fw = estimateWidth(full, 9.5);
    const clash = level.exits.some((e) => {
      const p = L.exit(e.id);
      return !!p && p.x + 16 > L.w - 4 - fw && p.y + 16 > L.yScreen - 15;
    });
    text(ctx, clash ? '스크린 ▼' : full, L.w - 4, L.yScreen - 8, { align: 'right', size: 9.5, color: '#f6cf86' });
  }
  for (let c = 0; c < C; c++) {
    const col = level.columns[c];
    if (!col.name) continue;
    const p = L.pointAt(rfScr, c);
    const nm = col.name.replace(/\s*열$/, '');
    text(ctx, nm, p.x, L.yScreen + 8, { size: 8.5, color: '#b9a993' });
  }
  if (C > 0) text(ctx, '열', L.gutterL - 6, L.yScreen + 8, { size: 8.5, color: '#8f806c', align: 'right' });

  // 레일 선 + 이름(왼쪽 여백)
  for (let r = 0; r < N; r++) {
    const a = L.cell({ r, c: 0 });
    const b = L.cell({ r, c: C - 1 });
    ctx.save();
    ctx.strokeStyle = 'rgba(244,234,216,0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x - L.cellW / 2 - 4, a.y);
    ctx.lineTo(b.x + L.cellW / 2 + 4, b.y);
    ctx.stroke();
    ctx.restore();
    const [main, sub] = splitRailName(level.rails[r].name);
    text(ctx, main, 3, a.y - (sub ? 5 : 0), { align: 'left', size: L.compact ? 10.5 : 11.5, weight: 800, color: '#d8c8ae' });
    if (sub) text(ctx, L.compact ? sub.replace(/\s+/g, '') : sub, 3, a.y + 7, { align: 'left', size: L.compact ? 8 : 9.5, color: '#a8987f' });
  }

  // 광원
  ctx.save();
  const lg = ctx.createRadialGradient(light.x, light.y, 1, light.x, light.y, 14);
  lg.addColorStop(0, 'rgba(255,236,170,1)');
  lg.addColorStop(1, 'rgba(255,236,170,0)');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.arc(light.x, light.y, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(light.x, light.y, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  text(ctx, '✺ 광원', light.x + 9, light.y, { align: 'left', size: 9.5, weight: 700, color: '#ffe9a8' });

  const blocked = new Set(level.blocked.map((c) => `${c.r},${c.c}`));
  const sel = view.selectedActor ? st.actors[view.selectedActor] : null;
  const selCell = sel?.cell ?? null;

  // 칸
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < C; c++) {
      const b = L.cellRect({ r, c });
      const isBlocked = blocked.has(`${r},${c}`);
      const inReach = view.showReach && selCell && !isBlocked && chebyshev(selCell, { r, c }) <= REACH;
      roundRect(ctx, b.x, b.y, b.w, b.h, Math.min(6, s * 0.16));
      ctx.fillStyle = isBlocked ? '#2a201b' : inReach ? 'rgba(242,181,68,0.16)' : 'rgba(244,234,216,0.055)';
      ctx.fill();
      ctx.strokeStyle = inReach ? 'rgba(242,181,68,0.65)' : 'rgba(244,234,216,0.16)';
      ctx.lineWidth = inReach ? 1.5 : 1;
      ctx.stroke();
      if (isBlocked) {
        const p = L.cell({ r, c });
        ctx.save();
        ctx.strokeStyle = 'rgba(255,107,91,0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x - s * 0.3, p.y - s * 0.3);
        ctx.lineTo(p.x + s * 0.3, p.y + s * 0.3);
        ctx.moveTo(p.x + s * 0.3, p.y - s * 0.3);
        ctx.lineTo(p.x - s * 0.3, p.y + s * 0.3);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 세트(몸통 판 등): 칸 아래쪽 띠
  for (const sp of level.setPieces) {
    const b = L.cellRect(sp.cell);
    roundRect(ctx, b.x + 3, b.y + b.h - 7, b.w - 6, 5, 2);
    ctx.fillStyle = '#6a5442';
    ctx.fill();
  }

  // 역할 자리(초록 점선 테두리)
  for (const role of level.roles) {
    const b = L.cellRect(role.post);
    const mine = sel?.boundRole === role.id;
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = mine ? 'rgba(123,216,143,0.95)' : 'rgba(123,216,143,0.6)';
    ctx.lineWidth = mine ? 2 : 1.5;
    roundRect(ctx, b.x + 2.5, b.y + 2.5, b.w - 5, b.h - 5, 4);
    ctx.stroke();
    ctx.restore();
  }

  // 출구 경로(나갈 수 있는 칸 → 출구, 점선)
  for (const e of level.exits) {
    const p = L.exit(e.id);
    if (!p) continue;
    for (const c of e.from) {
      const cp = L.cell(c);
      ctx.save();
      ctx.strokeStyle = 'rgba(123,216,143,0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cp.x, cp.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 연결선(동력원 → 작동기)
  for (const sig of Object.values(st.signals)) {
    const sp = L.source(sig.sourceId);
    const act = st.actuators[sig.actuatorId];
    if (!sp || !act) continue;
    const ap = L.actuatorAt(act.cell);
    const wheel = st.wheels[sig.sourceId];
    const powered = wheel ? wheel.running : true; // 큐 트랙은 항상 동력
    ctx.save();
    ctx.strokeStyle = sig.spent ? 'rgba(185,169,147,0.6)' : powered ? '#f2b544' : 'rgba(185,169,147,0.85)';
    ctx.lineWidth = powered ? 2.5 : 2;
    if (!powered || sig.spent) ctx.setLineDash([5, 4]);
    const cv = L.linkCurve(sp, ap);
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.quadraticCurveTo(cv.c.x, cv.c.y, ap.x, ap.y);
    ctx.stroke();
    ctx.restore();
  }

  // 동력원: 바퀴(바퀴살 = 주기, 굵은 살 = 이번 카운터)
  for (const wspec of level.wheels) {
    const p = L.source(wspec.id);
    if (!p) continue;
    const ws = st.wheels[wspec.id];
    const running = ws?.running ?? wspec.running;
    const r = L.iconR;
    ctx.save();
    ctx.fillStyle = '#241c16';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = running ? '#f2b544' : '#9b8b76';
    ctx.lineWidth = 2;
    ctx.stroke();
    const period = ws?.period ?? wspec.period;
    const phase = ws?.phase ?? wspec.phase;
    const c = (((st.beat + phase) % period) + period) % period;
    for (let k = 0; k < period; k++) {
      const a = (Math.PI * 2 * k) / period - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
      ctx.lineWidth = k === c && running ? 2.5 : 1;
      ctx.strokeStyle = k === c && running ? '#ffd98a' : running ? 'rgba(242,181,68,0.6)' : 'rgba(155,139,118,0.6)';
      ctx.stroke();
    }
    ctx.restore();
  }
  // 큐 트랙
  for (const cue of level.cues) {
    const p = L.source(cue.id);
    if (!p) continue;
    const r = L.iconR;
    roundRect(ctx, p.x - r, p.y - r * 0.7, r * 2, r * 1.4, 2);
    ctx.fillStyle = '#3b3020';
    ctx.fill();
    ctx.strokeStyle = '#f2b544';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (let k = -2; k <= 2; k++) {
      ctx.fillStyle = '#f2b544';
      ctx.fillRect(p.x + (k * r) / 2.6 - 0.5, p.y - r * 0.4, 1, r * 0.8);
    }
  }

  // 작동기(글자 = 종류, 아래 막대 = 자세)
  for (const act of Object.values(st.actuators)) {
    const tool = level.tools.find((t) => t.id === act.toolId);
    const kind = tool && tool.type === 'actuator' ? tool.kind : 'clamp';
    const p = L.actuatorAt(act.cell);
    const half = L.devSize / 2;
    roundRect(ctx, p.x - half, p.y - half, half * 2, half * 2, 3);
    ctx.fillStyle = act.fixed ? '#5a5048' : '#8a6a3c';
    ctx.fill();
    ctx.strokeStyle = act.fixed ? '#9b8b76' : '#f2b544';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(p.x - half + 1.5, p.y + half - 3, Math.max(1, (half * 2 - 3) * Math.max(0, Math.min(1, act.p))), 2);
    text(ctx, ACTUATOR_KIND_GLYPH[kind], p.x, p.y - 0.5, { size: Math.max(8.5, half * 1.15), weight: 800, color: '#1b1410' });
  }

  // 역할 소품(걸쇠 받침에 걸린 ◆)
  for (const role of level.roles) {
    const rp = st.rolePieces[role.id];
    if (!rp || !rp.present) continue;
    const part = level.parts.find((p) => p.id === role.partId);
    if (!part) continue;
    const p = L.rolePieceAt(part.cell);
    ctx.save();
    ctx.fillStyle = '#7bd88f';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 6.5);
    ctx.lineTo(p.x + 6.5, p.y);
    ctx.lineTo(p.x, p.y + 6.5);
    ctx.lineTo(p.x - 6.5, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    text(ctx, role.name.slice(0, 1), p.x, p.y + 0.5, { size: 8, weight: 800, color: '#10220f' });
  }

  // 출구(문)
  for (const e of level.exits) {
    const p = L.exit(e.id);
    if (!p) continue;
    roundRect(ctx, p.x - 9, p.y - 11, 18, 22, 3);
    ctx.fillStyle = '#2f5a3a';
    ctx.fill();
    ctx.strokeStyle = '#7bd88f';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#7bd88f';
    ctx.beginPath();
    ctx.arc(p.x + 4, p.y + 1, 1.6, 0, Math.PI * 2);
    ctx.fill();
    if (view.exitLock) {
      // 자물쇠(형상으로도 구별): 고리 + 몸통
      ctx.save();
      ctx.strokeStyle = '#ffc857';
      ctx.fillStyle = '#ffc857';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x + 9, p.y - 10, 3, Math.PI, 0);
      ctx.stroke();
      ctx.fillRect(p.x + 5, p.y - 10, 8, 6);
      ctx.restore();
    }
  }

  // 후보·대상 강조
  const drawTargetRing = (t: Target, mode: 'cand' | 'pending' | 'focus' | 'drag', ok = true) => {
    const b = targetBox(L, st, t);
    if (!b) return;
    const pad = mode === 'cand' ? 2 : 4;
    ctx.save();
    if (mode === 'cand') {
      ctx.strokeStyle = '#6ec8ff';
      ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(110,200,255,0.14)';
    } else if (mode === 'pending') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.fillStyle = 'rgba(110,200,255,0.3)';
    } else if (mode === 'drag') {
      ctx.strokeStyle = ok ? '#7bd88f' : '#ff3d71';
      ctx.lineWidth = 3;
      ctx.fillStyle = ok ? 'rgba(123,216,143,0.3)' : 'rgba(255,61,113,0.25)';
    } else {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.fillStyle = 'rgba(0,0,0,0)';
    }
    if (t.kind === 'cell') roundRect(ctx, b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, 6);
    else {
      ctx.beginPath();
      ctx.arc(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + pad + 1, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    if (mode === 'cand' && t.kind === 'cell') {
      // ＋ 표시(색 외 형상): 칸 오른쪽 아래
      const px = b.x + b.w - 6;
      const py = b.y + b.h - 6;
      ctx.fillStyle = '#6ec8ff';
      ctx.fillRect(px - 4, py - 1, 8, 2);
      ctx.fillRect(px - 1, py - 4, 2, 8);
    }
    ctx.restore();
  };
  for (const t of view.candidates) drawTargetRing(t, 'cand');
  if (view.pending) drawTargetRing(view.pending, 'pending');
  if (view.dragOver) drawTargetRing(view.dragOver, 'drag', view.dragOverOk !== false);

  // 배우
  for (const spec of level.actors) {
    const p = targetPoint(L, st, { kind: 'actor', actorId: spec.id }, view.actorPos);
    if (!p) continue;
    const r = L.actorR;
    const selected = view.selectedActor === spec.id;
    if (selected) {
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.fillStyle = spec.color;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.5;
    drawShape(ctx, actorShape(level, spec.id), p.x, p.y, r);
    ctx.stroke();
    ctx.restore();
    text(ctx, spec.glyph, p.x, p.y + 1, { size: Math.max(9, r * 0.95), weight: 800, color: '#111' });
  }

  if (view.focus) drawTargetRing(view.focus, 'focus');

  // 라벨(충돌 회피)
  const measure = makeMeasure(ctx);
  const { reqs, obstacles } = backstageLabels(L, view);
  const { placed, hidden } = placeLabels(reqs, obstacles, { x: 0, y: 0, w: L.w, h: L.h }, measure);
  for (const pl of placed) drawPlaced(ctx, pl);

  if (view.banner) {
    text(ctx, view.banner, 4, 10, { align: 'left', size: 10, weight: 700, color: '#6ec8ff', bg: 'rgba(26,21,18,0.9)' });
  }
  if (view.locked) {
    ctx.save();
    ctx.fillStyle = 'rgba(10,8,7,0.45)';
    ctx.fillRect(0, 0, L.w, L.h);
    ctx.restore();
    text(ctx, '🔒 무대 입력 잠김 — 장치가 공연을 이어갑니다', L.w / 2, L.h / 2, {
      size: L.compact ? 11.5 : 13,
      weight: 800,
      color: '#fff',
      bg: 'rgba(26,21,18,0.92)',
    });
  }
  ctx.restore();
  return { hidden: hidden.length, placed: placed.length };
}

function drawPlaced(ctx: CanvasRenderingContext2D, pl: Placed): void {
  const { req, box } = pl;
  ctx.save();
  if (pl.leader) {
    ctx.strokeStyle = req.border ?? req.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pl.leader[0].x, pl.leader[0].y);
    ctx.lineTo(pl.leader[1].x, pl.leader[1].y);
    ctx.stroke();
  }
  roundRect(ctx, box.x, box.y, box.w, box.h, 3);
  ctx.fillStyle = req.bg;
  ctx.fill();
  if (req.border) {
    ctx.strokeStyle = req.border;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.font = `${req.weight ?? 600} ${req.size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = req.color;
  ctx.fillText(pl.text, box.x + box.w / 2, box.y + box.h / 2 + 0.5);
  ctx.restore();
}

/** 탭 판정: 아이콘(배우·장치·바퀴·출구)을 먼저, 그다음 칸. 거리순 */
export function hitTest(L: BackstageLayout, st: SimState, x: number, y: number): Target[] {
  const level = L.level;
  const hits: Array<{ t: Target; d: number; pri: number }> = [];
  const consider = (t: Target, pri: number, extra: number) => {
    const p = targetPoint(L, st, t);
    if (!p) return;
    const d = Math.hypot(p.x - x, p.y - y);
    const r = targetRadius(L, t) + extra;
    if (d <= r) hits.push({ t, d: Math.max(0, d - targetRadius(L, t)), pri });
  };
  for (const a of level.actors) consider({ kind: 'actor', actorId: a.id }, 0, 6);
  for (const id of Object.keys(st.actuators)) consider({ kind: 'actuator', toolId: id }, 1, 5);
  for (const w of level.wheels) consider({ kind: 'source', id: w.id }, 1, 5);
  for (const c of level.cues) consider({ kind: 'source', id: c.id }, 1, 5);
  for (const e of level.exits) consider({ kind: 'exit', exitId: e.id }, 1, 12);
  const inCell = L.cellAtPoint(x, y);
  if (inCell) hits.push({ t: { kind: 'cell', cell: inCell }, d: 4, pri: 3 });
  else {
    const nc = L.nearestCell(x, y);
    if (nc && nc.d <= Math.max(10, L.cellSize * 0.3)) hits.push({ t: { kind: 'cell', cell: nc.cell }, d: 4 + nc.d, pri: 3 });
  }
  hits.sort((a, b) => a.d - b.d || a.pri - b.pri);
  return hits.map((h) => h.t);
}

/**
 * 후보 스냅: 탭·놓기 지점에서 가장 가까운 후보(칸은 상자까지 거리, 아이콘은 테두리까지 거리).
 * radius 안에 없으면 null. 두 후보가 거의 같은 거리(±6px)면 ambiguous.
 */
export function snapCandidate(
  L: BackstageLayout,
  st: SimState,
  x: number,
  y: number,
  cands: Target[],
  radius = Math.max(26, L.cellSize * 0.75),
): { target: Target; d: number; ambiguous: Target[] } | null {
  const scored: Array<{ t: Target; d: number }> = [];
  for (const t of cands) {
    let d: number;
    if (t.kind === 'cell') d = distToBox(L.cellRect(t.cell), x, y);
    else {
      const p = targetPoint(L, st, t);
      if (!p) continue;
      d = Math.max(0, Math.hypot(p.x - x, p.y - y) - targetRadius(L, t) - (t.kind === 'exit' ? 6 : 2));
    }
    if (d <= radius) scored.push({ t, d });
  }
  if (!scored.length) return null;
  scored.sort((a, b) => a.d - b.d);
  const best = scored[0];
  const amb = scored.filter((s) => s !== best && s.d - best.d <= 6 && !(best.d === 0 && s.d > 0)).map((s) => s.t);
  return { target: best.t, d: best.d, ambiguous: amb };
}

/** 손가락 아래 아이콘(배우·장치·바퀴·큐·출구, hitTest 와 같은 히트 영역)과 아이콘 테두리까지 거리. 가까운 순 */
export function iconHits(L: BackstageLayout, st: SimState, x: number, y: number): Array<{ t: Target; edge: number }> {
  const out: Array<{ t: Target; edge: number }> = [];
  for (const t of hitTest(L, st, x, y)) {
    if (t.kind === 'cell') continue;
    const p = targetPoint(L, st, t);
    if (!p) continue;
    out.push({ t, edge: Math.max(0, Math.hypot(p.x - x, p.y - y) - targetRadius(L, t)) });
  }
  return out.sort((a, b) => a.edge - b.edge);
}

/** 탭·놓기 해석 결과. ok=false 면 손가락 아래의 명시적 대상(아이콘·칸 안쪽)이 후보가 아니다 — 다른 후보로 스냅하지 말고 그 대상의 불가 사유를 알린다 */
export interface PointerPick {
  target: Target;
  ok: boolean;
  d: number;
  ambiguous: Target[];
}

/**
 * 탭·놓기 지점 해석(결함 F4 수정): 후보 스냅은 '빗나간 손가락'을 돕기 위한 것이지, 손가락이 분명히 가리킨
 * 다른 대상을 엉뚱한 후보로 바꾸면 안 된다.
 *  1) 손가락 바로 아래 칸이 후보 → 그 칸
 *  2) 후보가 아닌 아이콘(출구·배우·장치·바퀴·큐)의 히트 영역 안이고, 그 아이콘 테두리가 가장 가까운 후보보다 가깝거나 같음 → 그 아이콘(ok=false)
 *  3) 후보가 아닌 칸의 안쪽 절반 → 그 칸(ok=false)
 *  4) 반경 안 가장 가까운 후보로 스냅(snapCandidate)
 * 후보 아이콘은 4)의 스냅이 그대로 고른다(아이콘 테두리까지 거리).
 */
export function resolvePointer(
  L: BackstageLayout,
  st: SimState,
  x: number,
  y: number,
  cands: Target[],
  radius = Math.max(26, L.cellSize * 0.75),
): PointerPick | null {
  const under = L.cellAtPoint(x, y, 0);
  if (under && hasTarget(cands, { kind: 'cell', cell: under })) return { target: { kind: 'cell', cell: under }, ok: true, d: 0, ambiguous: [] };
  const snap = snapCandidate(L, st, x, y, cands, radius);
  const bad = iconHits(L, st, x, y).find((i) => !hasTarget(cands, i.t));
  if (bad && (!snap || bad.edge <= snap.d)) return { target: bad.t, ok: false, d: bad.edge, ambiguous: [] };
  if (under) {
    const b = L.cellRect(under);
    const core = x >= b.x + b.w * 0.25 && x <= b.x + b.w * 0.75 && y >= b.y + b.h * 0.25 && y <= b.y + b.h * 0.75;
    if (core) return { target: { kind: 'cell', cell: under }, ok: false, d: 0, ambiguous: [] };
  }
  return snap ? { target: snap.target, ok: true, d: snap.d, ambiguous: snap.ambiguous } : null;
}

/** 드래그 놓기 대상: 칸 또는 출구(가장 가까운 것) */
export function dropTarget(L: BackstageLayout, x: number, y: number): Target | null {
  const level = L.level;
  let best: { t: Target; d: number } | null = null;
  const nc = L.nearestCell(x, y);
  if (nc) best = { t: { kind: 'cell', cell: nc.cell }, d: nc.d };
  for (const e of level.exits) {
    const p = L.exit(e.id);
    if (!p) continue;
    const d = Math.max(0, Math.hypot(p.x - x, p.y - y) - 14);
    if (!best || d < best.d) best = { t: { kind: 'exit', exitId: e.id }, d };
  }
  if (best && best.d <= Math.max(L.cellSize * 0.6, 20)) return best.t;
  return null;
}

export function targetCenter(L: BackstageLayout, st: SimState, t: Target): Pt | null {
  return targetPoint(L, st, t);
}

/** 대상이 목록 안에 있는지 */
export function hasTarget(list: Target[], t: Target): boolean {
  return list.some((x) => sameTarget(x, t));
}

/** 칸 설명(상세 줄·스크린리더): 칸 이름 + 그 칸의 배우·장치·바퀴·큐·자리·세트 */
export function describeCell(level: LevelData, st: SimState, c: CellRef): string {
  const parts: string[] = [];
  const col = level.columns[c.c];
  const rail = level.rails[c.r];
  const head = `${c.r + 1}레일·${c.c + 1}열${col?.name ? `(${col.name})` : ''}`;
  for (const a of level.actors) {
    const s = st.actors[a.id];
    if (s?.cell && s.cell.r === c.r && s.cell.c === c.c) parts.push(`배우 ${a.name}`);
  }
  for (const act of Object.values(st.actuators)) {
    if (act.cell.r !== c.r || act.cell.c !== c.c) continue;
    const tool = level.tools.find((t) => t.id === act.toolId);
    const sig = Object.values(st.signals).find((g) => g.actuatorId === act.toolId);
    const sigTool = sig ? level.tools.find((t) => t.id === sig.toolId) : null;
    parts.push(
      `${tool?.name ?? act.toolId} ${Math.round(act.p * 100)}%${act.fixed ? '(고정물)' : ''}${sigTool ? ` ← ${sigTool.name}` : ' (신호 없음)'}`,
    );
  }
  for (const w of level.wheels) {
    if (w.cell.r !== c.r || w.cell.c !== c.c) continue;
    const ws = st.wheels[w.id];
    parts.push(`${w.name} 주기 ${ws?.period ?? w.period}·위상 ${ws?.phase ?? w.phase} ${ws?.running ?? w.running ? '▶가동' : '■정지'}`);
  }
  for (const q of level.cues) if (q.cell.r === c.r && q.cell.c === c.c) parts.push(`${q.name} ${q.beats.join('·')}박`);
  for (const role of level.roles) if (role.post.r === c.r && role.post.c === c.c) parts.push(`${role.name} 자리`);
  for (const sp of level.setPieces) if (sp.cell.r === c.r && sp.cell.c === c.c) parts.push(sp.name);
  for (const e of level.exits) if (e.from.some((f) => f.r === c.r && f.c === c.c)) parts.push(`${josa(e.name, '(으)로')} 나갈 수 있음`);
  if (level.blocked.some((b) => b.r === c.r && b.c === c.c)) parts.push('막힘');
  void rail;
  return parts.length ? `${head} — ${parts.join(' · ')}` : `${head} — 빈 칸`;
}
