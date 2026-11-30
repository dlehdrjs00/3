/**
 * 무대 뒤(위에서 본 도면) 배치·렌더·탭 판정.
 * 가로 = 물리 x, 세로 = 깊이 z (광원 위, 스크린 아래). 칸은 cellAnchor 의 (x,z) 에 그린다.
 * 세로축은 광원 → 레일(같은 간격) → 스크린 순의 구간별 선형(단조) 배치다. 깊이 순서는 그대로, 간격만 읽기 좋게 고르게 한다.
 */
import { cellAnchor, chebyshev } from '../core';
import { REACH } from '../core/constants';
import type { ActorId, CellRef, LevelData, SimState, SourceId } from '../core/types';
import { ACTUATOR_KIND_GLYPH, actorShape, actorStatus, type Target } from './labels';
import { drawShape } from './screenRender';

export interface Pt {
  x: number;
  y: number;
}

const FONT = 'system-ui, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

export class BackstageLayout {
  readonly level: LevelData;
  readonly w: number;
  readonly h: number;
  cellSize = 32;
  private sx = 1;
  private x0 = 0;
  private zKeys: number[] = [0];
  private yKeys: number[] = [0];
  readonly yScreen: number;
  readonly yLight: number;
  private anchors = new Map<string, Pt>();

  constructor(level: LevelData, w: number, h: number) {
    this.level = level;
    this.w = w;
    this.h = h;
    const top = 18;
    const bottom = h - 16;
    this.yLight = top;
    this.yScreen = bottom;
    // 세로: 광원(위) → 레일들(같은 간격, 깊이 순서 유지) → 스크린(아래). 구간별 선형이라 단조롭다.
    const zs = level.rails.map((r) => r.z);
    const yR0 = top + (bottom - top) * 0.2;
    const yRN = top + (bottom - top) * 0.78;
    this.zKeys = [0];
    this.yKeys = [top];
    zs.forEach((z, i) => {
      if (i > 0 && z <= this.zKeys[this.zKeys.length - 1]) return;
      this.zKeys.push(z);
      this.yKeys.push(zs.length > 1 ? yR0 + ((yRN - yR0) * i) / (zs.length - 1) : (yR0 + yRN) / 2);
    });
    if (level.screen.z > this.zKeys[this.zKeys.length - 1]) {
      this.zKeys.push(level.screen.z);
      this.yKeys.push(bottom);
    }

    // 가로 범위: 칸·출구·광원
    const xs: number[] = [level.light.x];
    for (let r = 0; r < level.rails.length; r++)
      for (let c = 0; c < level.columns.length; c++) xs.push(cellAnchor(level, { r, c }).x);
    for (const e of level.exits) xs.push(e.pos.x);
    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    if (!(maxX > minX)) {
      minX -= 1;
      maxX += 1;
    }
    let pad = 30;
    for (let it = 0; it < 2; it++) {
      this.sx = (w - 2 * pad) / (maxX - minX);
      this.x0 = pad - minX * this.sx;
      this.cellSize = this.computeCellSize();
      pad = Math.max(24, this.cellSize * 0.62 + 6);
    }
    this.sx = (w - 2 * pad) / (maxX - minX);
    this.x0 = pad - minX * this.sx;
    this.cellSize = this.computeCellSize();
    for (let r = 0; r < level.rails.length; r++)
      for (let c = 0; c < level.columns.length; c++) {
        const a = cellAnchor(level, { r, c });
        this.anchors.set(`${r},${c}`, this.map(a.x, a.z));
      }
  }

  private computeCellSize(): number {
    const L = this.level;
    let best = Infinity;
    for (let r = 0; r < L.rails.length; r++) {
      for (let c = 0; c + 1 < L.columns.length; c++) {
        const a = cellAnchor(L, { r, c });
        const b = cellAnchor(L, { r, c: c + 1 });
        best = Math.min(best, Math.abs(b.x - a.x) * this.sx);
      }
    }
    for (let r = 0; r + 1 < L.rails.length; r++) {
      best = Math.min(best, Math.abs(this.zToY(L.rails[r + 1].z) - this.zToY(L.rails[r].z)));
    }
    if (!isFinite(best)) best = 40;
    return Math.max(16, Math.min(54, best * 0.86));
  }

  zToY(z: number): number {
    const zk = this.zKeys;
    const yk = this.yKeys;
    if (z <= zk[0]) return yk[0];
    for (let k = 0; k + 1 < zk.length; k++) {
      if (z <= zk[k + 1]) {
        const t = (z - zk[k]) / Math.max(1e-9, zk[k + 1] - zk[k]);
        return yk[k] + (yk[k + 1] - yk[k]) * t;
      }
    }
    return yk[yk.length - 1];
  }

  xToX(x: number): number {
    return this.x0 + x * this.sx;
  }

  map(x: number, z: number): Pt {
    return { x: this.xToX(x), y: this.zToY(z) };
  }

  cell(c: CellRef): Pt {
    return this.anchors.get(`${c.r},${c.c}`) ?? this.map(cellAnchor(this.level, c).x, cellAnchor(this.level, c).z);
  }

  exit(id: string): Pt | null {
    const e = this.level.exits.find((x) => x.id === id);
    return e ? this.map(e.pos.x, e.pos.z) : null;
  }

  source(id: SourceId): Pt | null {
    const w = this.level.wheels.find((x) => x.id === id) ?? this.level.cues.find((x) => x.id === id);
    if (!w) return null;
    const p = this.cell(w.cell);
    const s = this.cellSize;
    return { x: p.x - s * 0.3, y: p.y - s * 0.32 };
  }

  actuatorAt(c: CellRef): Pt {
    const p = this.cell(c);
    const s = this.cellSize;
    return { x: p.x + s * 0.3, y: p.y - s * 0.3 };
  }

  actorAt(c: CellRef): Pt {
    const p = this.cell(c);
    const s = this.cellSize;
    return { x: p.x - s * 0.04, y: p.y + s * 0.08 };
  }

  rolePieceAt(c: CellRef): Pt {
    const p = this.cell(c);
    const s = this.cellSize;
    return { x: p.x - s * 0.32, y: p.y + s * 0.3 };
  }

  light(): Pt {
    return { x: this.xToX(this.level.light.x), y: this.yLight };
  }
}

export interface BackstageView {
  state: SimState;
  /** 애니메이션 중 배우 위치(물리 x,z). null = 무대 밖 */
  actorPos?: Record<ActorId, { x: number; z: number } | null>;
  selectedActor: ActorId | null;
  candidates: Target[];
  pending: Target | null;
  focus: Target | null;
  dragOver: Target | null;
  dragOverOk?: boolean;
  /** 배우 상태 문구 덮어쓰기('턱 연기 중' 등) */
  actorNotes: Record<ActorId, string>;
  banner?: string | null;
  locked: boolean;
  showReach: boolean;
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

function targetPoint(L: BackstageLayout, st: SimState, t: Target): Pt | null {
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
      const a = st.actors[t.actorId];
      return a?.cell ? L.actorAt(a.cell) : null;
    }
  }
}

function targetRadius(L: BackstageLayout, t: Target): number {
  const s = L.cellSize;
  switch (t.kind) {
    case 'cell':
      return s * 0.5;
    case 'exit':
      return 18;
    case 'actuator':
      return Math.max(10, s * 0.3);
    case 'source':
      return Math.max(10, s * 0.3);
    case 'actor':
      return Math.max(11, s * 0.32);
  }
}

export function drawBackstage(ctx: CanvasRenderingContext2D, L: BackstageLayout, view: BackstageView): void {
  const level = L.level;
  const st = view.state;
  const s = L.cellSize;
  ctx.save();
  ctx.clearRect(0, 0, L.w, L.h);
  ctx.fillStyle = '#1a1512';
  ctx.fillRect(0, 0, L.w, L.h);

  const light = L.light();
  // 광선 부채꼴: 광원 → 각 열 기준점 → 스크린
  ctx.save();
  ctx.strokeStyle = 'rgba(242,181,68,0.16)';
  ctx.lineWidth = 1;
  for (let c = 0; c < level.columns.length; c++) {
    ctx.beginPath();
    ctx.moveTo(light.x, light.y);
    for (let r = 0; r < level.rails.length; r++) {
      const p = L.cell({ r, c });
      ctx.lineTo(p.x, p.y);
    }
    const col = level.columns[c];
    const sp = L.map(col.u, level.screen.z);
    ctx.lineTo(sp.x, sp.y);
    ctx.stroke();
  }
  ctx.restore();

  // 스크린 선
  ctx.save();
  ctx.strokeStyle = '#f6cf86';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(L.xToX(0), L.yScreen);
  ctx.lineTo(L.xToX(level.screen.width), L.yScreen);
  ctx.stroke();
  ctx.restore();
  text(ctx, '스크린(관객 쪽) ▼', L.w - 6, L.yScreen - 8, { align: 'right', size: 10, color: '#f6cf86' });

  // 레일 선 + 이름
  for (let r = 0; r < level.rails.length; r++) {
    const a = L.cell({ r, c: 0 });
    const b = L.cell({ r, c: level.columns.length - 1 });
    ctx.save();
    ctx.strokeStyle = 'rgba(244,234,216,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x - s * 0.6, a.y);
    ctx.lineTo(b.x + s * 0.6, b.y);
    ctx.stroke();
    ctx.restore();
    text(ctx, level.rails[r].name, 4, a.y - s * 0.5 - 2, { align: 'left', size: 10, color: '#b9a993', bg: 'rgba(26,21,18,0.75)' });
  }

  // 광원
  ctx.save();
  const lg = ctx.createRadialGradient(light.x, light.y, 1, light.x, light.y, 16);
  lg.addColorStop(0, 'rgba(255,236,170,1)');
  lg.addColorStop(1, 'rgba(255,236,170,0)');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.arc(light.x, light.y, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(light.x, light.y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  text(ctx, '광원 ✺', light.x + 12, light.y, { align: 'left', size: 10, color: '#ffe9a8' });

  const blocked = new Set(level.blocked.map((c) => `${c.r},${c.c}`));
  const sel = view.selectedActor ? st.actors[view.selectedActor] : null;
  const selCell = sel?.cell ?? null;

  // 칸
  for (let r = 0; r < level.rails.length; r++) {
    for (let c = 0; c < level.columns.length; c++) {
      const p = L.cell({ r, c });
      const isBlocked = blocked.has(`${r},${c}`);
      const inReach = view.showReach && selCell && !isBlocked && chebyshev(selCell, { r, c }) <= REACH;
      roundRect(ctx, p.x - s / 2, p.y - s / 2, s, s, Math.min(6, s * 0.18));
      ctx.fillStyle = isBlocked ? '#2a201b' : inReach ? 'rgba(242,181,68,0.20)' : 'rgba(244,234,216,0.06)';
      ctx.fill();
      ctx.strokeStyle = inReach ? 'rgba(242,181,68,0.7)' : 'rgba(244,234,216,0.18)';
      ctx.lineWidth = inReach ? 1.5 : 1;
      ctx.stroke();
      if (isBlocked) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,107,91,0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x - s * 0.32, p.y - s * 0.32);
        ctx.lineTo(p.x + s * 0.32, p.y + s * 0.32);
        ctx.moveTo(p.x + s * 0.32, p.y - s * 0.32);
        ctx.lineTo(p.x - s * 0.32, p.y + s * 0.32);
        ctx.stroke();
        ctx.restore();
        if (s >= 28) text(ctx, '막힘', p.x, p.y + s * 0.36, { size: 9, color: '#ff9b8f' });
      }
    }
  }

  // 세트(몸통 등)
  for (const sp of level.setPieces) {
    const p = L.cell(sp.cell);
    roundRect(ctx, p.x - s * 0.46, p.y - s * 0.2, s * 0.92, s * 0.4, 4);
    ctx.fillStyle = '#4a3b31';
    ctx.fill();
    text(ctx, sp.name, p.x, p.y, { size: 10, weight: 700, color: '#e9dcc6' });
  }

  // 역할 자리
  for (const role of level.roles) {
    const p = L.cell(role.post);
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(123,216,143,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, s * 0.47, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const selRole = sel?.boundRole === role.id;
    if (selRole || s >= 40) text(ctx, `${role.name} 자리`, p.x, p.y - s * 0.5 - 6, { size: 9, color: '#9fe3ae', bg: 'rgba(26,21,18,0.75)' });
  }

  // 역할 소품(걸쇠 받침에 걸린)
  for (const role of level.roles) {
    const rp = st.rolePieces[role.id];
    if (!rp || !rp.present) continue;
    const part = level.parts.find((p) => p.id === role.partId);
    if (!part) continue;
    const p = L.rolePieceAt(part.cell);
    ctx.save();
    ctx.fillStyle = '#7bd88f';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 7);
    ctx.lineTo(p.x + 7, p.y);
    ctx.lineTo(p.x, p.y + 7);
    ctx.lineTo(p.x - 7, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    text(ctx, role.name, p.x, p.y + 0.5, { size: 8, weight: 800, color: '#10220f' });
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
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(ap.x, ap.y);
    ctx.stroke();
    ctx.restore();
    const mx = (sp.x + ap.x) / 2;
    const my = (sp.y + ap.y) / 2;
    const tool = level.tools.find((t) => t.id === sig.toolId);
    const lab = `${tool?.name ?? sig.type}${sig.spent ? '(사용됨)' : ''}${!powered ? ' · 동력 없음' : ''}`;
    text(ctx, lab, mx, my, { size: 9, color: powered && !sig.spent ? '#ffd98a' : '#d6c7b0', bg: 'rgba(26,21,18,0.8)' });
  }

  // 동력원: 바퀴
  for (const wspec of level.wheels) {
    const p = L.source(wspec.id);
    if (!p) continue;
    const ws = st.wheels[wspec.id];
    const running = ws?.running ?? wspec.running;
    const r = Math.max(8, s * 0.24);
    ctx.save();
    ctx.strokeStyle = running ? '#f2b544' : '#9b8b76';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    const period = ws?.period ?? wspec.period;
    const phase = ws?.phase ?? wspec.phase;
    const c = ((st.beat + phase) % period + period) % period;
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
    if (s >= 34) text(ctx, wspec.name, p.x, p.y - r - 7, { size: 9, color: '#e9dcc6', bg: 'rgba(26,21,18,0.75)' });
    text(ctx, `${period}·${phase}${running ? '▶' : '■'}`, p.x, p.y + r + 6, {
      size: 9,
      weight: 700,
      color: running ? '#ffd98a' : '#b9a993',
      bg: 'rgba(26,21,18,0.8)',
    });
  }
  // 큐 트랙
  for (const cue of level.cues) {
    const p = L.source(cue.id);
    if (!p) continue;
    roundRect(ctx, p.x - 12, p.y - 6, 24, 12, 3);
    ctx.fillStyle = '#3b3020';
    ctx.fill();
    ctx.strokeStyle = '#f2b544';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (let k = -8; k <= 8; k += 4) {
      ctx.fillStyle = '#f2b544';
      ctx.fillRect(p.x + k - 0.5, p.y - 3, 1, 6);
    }
    text(ctx, `큐 ${cue.beats.join('·')}박`, p.x, p.y + 13, { size: 9, color: '#ffd98a', bg: 'rgba(26,21,18,0.75)' });
  }

  // 작동기
  for (const act of Object.values(st.actuators)) {
    const tool = level.tools.find((t) => t.id === act.toolId);
    const kind = tool && tool.type === 'actuator' ? tool.kind : 'clamp';
    const p = L.actuatorAt(act.cell);
    const r = Math.max(9, s * 0.26);
    roundRect(ctx, p.x - r, p.y - r, r * 2, r * 2, 4);
    ctx.fillStyle = act.fixed ? '#5a5048' : '#8a6a3c';
    ctx.fill();
    ctx.strokeStyle = act.fixed ? '#9b8b76' : '#f2b544';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 자세 막대
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(p.x - r + 2, p.y + r - 4, Math.max(1, (r * 2 - 4) * Math.max(0, Math.min(1, act.p))), 2.5);
    text(ctx, ACTUATOR_KIND_GLYPH[kind], p.x, p.y - 1, { size: Math.max(9, r * 0.95), weight: 800, color: '#1b1410' });
    const nm = tool?.name ?? act.toolId;
    text(ctx, `${nm} ${Math.round(act.p * 100)}%${act.fixed ? '·고정' : ''}`, p.x, p.y + r + 6, {
      size: 9,
      color: act.fixed ? '#d6c7b0' : '#ffd98a',
      bg: 'rgba(26,21,18,0.75)',
    });
  }

  // 출구
  for (const e of level.exits) {
    const p = L.map(e.pos.x, e.pos.z);
    roundRect(ctx, p.x - 11, p.y - 15, 22, 30, 3);
    ctx.fillStyle = '#2f5a3a';
    ctx.fill();
    ctx.strokeStyle = '#7bd88f';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#7bd88f';
    ctx.beginPath();
    ctx.arc(p.x + 5, p.y + 1, 1.8, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, `🚪${e.name}`, p.x, p.y + 23, { size: 10, weight: 700, color: '#9fe3ae', bg: 'rgba(26,21,18,0.8)' });
    // 출구로 나갈 수 있는 칸 표시(작은 화살표)
    for (const c of e.from) {
      const cp = L.cell(c);
      ctx.save();
      ctx.strokeStyle = 'rgba(123,216,143,0.35)';
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(cp.x, cp.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 후보·대상 강조
  const drawTargetRing = (t: Target, mode: 'cand' | 'pending' | 'focus' | 'drag', ok = true) => {
    const p = targetPoint(L, st, t);
    if (!p) return;
    const r = targetRadius(L, t) + (mode === 'cand' ? 2 : 4);
    ctx.save();
    if (mode === 'cand') {
      ctx.strokeStyle = '#6ec8ff';
      ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(110,200,255,0.16)';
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
    if (t.kind === 'cell') roundRect(ctx, p.x - r, p.y - r, r * 2, r * 2, 6);
    else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    if (mode === 'cand' && t.kind === 'cell') {
      ctx.fillStyle = '#6ec8ff';
      ctx.font = `800 ${Math.max(10, s * 0.3)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+', p.x + r * 0.55, p.y + r * 0.55);
    }
    ctx.restore();
  };
  for (const t of view.candidates) drawTargetRing(t, 'cand');
  if (view.pending) drawTargetRing(view.pending, 'pending');
  if (view.dragOver) drawTargetRing(view.dragOver, 'drag', view.dragOverOk !== false);

  // 배우
  level.actors.forEach((spec) => {
    const a = st.actors[spec.id];
    if (!a) return;
    let p: Pt | null = null;
    if (view.actorPos && spec.id in view.actorPos) {
      const ov = view.actorPos[spec.id];
      p = ov ? L.map(ov.x, ov.z) : null;
      if (p) p = { x: p.x - s * 0.04, y: p.y + s * 0.08 };
    } else if (a.cell) p = L.actorAt(a.cell);
    if (!p) return;
    const r = Math.max(10, s * 0.3);
    const selected = view.selectedActor === spec.id;
    if (selected) {
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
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
    text(ctx, spec.glyph, p.x, p.y + 1, { size: Math.max(10, r * 0.95), weight: 800, color: '#111' });
    const status = actorStatus(level, st, spec.id);
    const note = view.actorNotes[spec.id] ?? (selected ? status.text : null);
    text(ctx, note ? `${spec.name} · ${note}` : spec.name, p.x, p.y + r + 8, {
      size: 10,
      weight: 700,
      color: '#fff',
      bg: selected ? 'rgba(80,60,30,0.95)' : 'rgba(26,21,18,0.85)',
    });
  });

  if (view.focus) drawTargetRing(view.focus, 'focus');

  if (view.banner) {
    text(ctx, view.banner, L.w - 6, 10, { align: 'right', size: 10, weight: 700, color: '#6ec8ff', bg: 'rgba(26,21,18,0.85)' });
  }
  if (view.locked) {
    ctx.save();
    ctx.fillStyle = 'rgba(10,8,7,0.45)';
    ctx.fillRect(0, 0, L.w, L.h);
    ctx.restore();
    text(ctx, '🔒 무대 입력 잠김 — 장치가 공연을 이어갑니다', L.w / 2, L.h / 2, {
      size: 13,
      weight: 800,
      color: '#fff',
      bg: 'rgba(26,21,18,0.92)',
    });
  }
  ctx.restore();
}

/** 탭 판정: 가까운 대상들을 거리순으로 */
export function hitTest(L: BackstageLayout, st: SimState, x: number, y: number): Target[] {
  const level = L.level;
  const hits: Array<{ t: Target; d: number; pri: number }> = [];
  const consider = (t: Target, pri: number, extra = 0) => {
    const p = targetPoint(L, st, t);
    if (!p) return;
    const d = Math.hypot(p.x - x, p.y - y);
    const r = Math.max(targetRadius(L, t) + extra, 16);
    if (d <= r) hits.push({ t, d, pri });
  };
  for (const a of level.actors) consider({ kind: 'actor', actorId: a.id }, 0, 4);
  for (const id of Object.keys(st.actuators)) consider({ kind: 'actuator', toolId: id }, 1, 2);
  for (const w of level.wheels) consider({ kind: 'source', id: w.id }, 1, 2);
  for (const c of level.cues) consider({ kind: 'source', id: c.id }, 1, 2);
  for (const e of level.exits) consider({ kind: 'exit', exitId: e.id }, 1, 6);
  // 칸: 가장 가까운 칸(칸 크기의 0.75 안)
  let best: { c: CellRef; d: number } | null = null;
  for (let r = 0; r < level.rails.length; r++)
    for (let c = 0; c < level.columns.length; c++) {
      const p = L.cell({ r, c });
      const d = Math.hypot(p.x - x, p.y - y);
      if (!best || d < best.d) best = { c: { r, c }, d };
    }
  if (best && best.d <= Math.max(L.cellSize * 0.75, 22)) hits.push({ t: { kind: 'cell', cell: best.c }, d: best.d, pri: 2 });
  hits.sort((a, b) => a.d - b.d || a.pri - b.pri);
  return hits.map((h) => h.t);
}

/** 드래그 놓기 대상: 칸 또는 출구(가장 가까운 것) */
export function dropTarget(L: BackstageLayout, x: number, y: number): Target | null {
  const level = L.level;
  let best: { t: Target; d: number } | null = null;
  for (let r = 0; r < level.rails.length; r++)
    for (let c = 0; c < level.columns.length; c++) {
      const p = L.cell({ r, c });
      const d = Math.hypot(p.x - x, p.y - y);
      if (!best || d < best.d) best = { t: { kind: 'cell', cell: { r, c } }, d };
    }
  for (const e of level.exits) {
    const p = L.exit(e.id);
    if (!p) continue;
    const d = Math.hypot(p.x - x, p.y - y) - 6;
    if (!best || d < best.d) best = { t: { kind: 'exit', exitId: e.id }, d };
  }
  if (best && best.d <= Math.max(L.cellSize, 30)) return best.t;
  return null;
}

export function targetCenter(L: BackstageLayout, st: SimState, t: Target): Pt | null {
  return targetPoint(L, st, t);
}

