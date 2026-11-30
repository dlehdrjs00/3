/**
 * 관객 스크린 렌더러 — Scene 의 캐스터 폴리곤을 그대로 그린다(판정과 같은 폴리곤, R-3.2).
 * 오차 표시는 judgeScene 의 고정 논리 마스크 픽셀 블록을 무늬+글자로 겹친다(R-3.1: 렌더 결과는 판정에 쓰지 않는다).
 */
import type { SceneMasks } from '../core';
import type { ActorId, LevelData, Polygon, Scene } from '../core/types';
import { actorShape, type ActorShape } from './labels';

export type FrameKind = 'stage' | 'platform' | 'bus';

export interface ScreenFrame {
  kind: FrameKind;
  /** 박·서브포즈 진행 눈금(가로등 위치). 실시간이 아니라 박에 묶인 결정적 값 */
  tick: number;
  caption?: string;
  riders?: Array<{ glyph: string; color: string; shape: ActorShape; label: string }>;
}

export interface ScreenView {
  scene: Scene;
  ghost?: Scene | null;
  ghostLabel?: string;
  ghostBad?: boolean;
  guides: boolean;
  masks?: SceneMasks | null;
  frame: ScreenFrame;
  reduceMotion: boolean;
  failed?: boolean;
  caption?: string;
}

interface Inner {
  ox: number;
  oy: number;
  iw: number;
  ih: number;
}

const SHADOW = '#1d1410';
const C_MISSING = '#3fb6ff';
const C_PROTRUDE = '#ff9a3c';
const C_EXPOSED = '#ff3d71';
const C_TARGET = '#0e6f8a';

const patternCache = new WeakMap<CanvasRenderingContext2D, Record<string, CanvasPattern | null>>();

function makePattern(ctx: CanvasRenderingContext2D, kind: 'missing' | 'protrude' | 'exposed'): CanvasPattern | null {
  const c = document.createElement('canvas');
  const s = 8;
  c.width = s;
  c.height = s;
  const g = c.getContext('2d');
  if (!g) return null;
  if (kind === 'missing') {
    g.fillStyle = 'rgba(63,182,255,0.28)';
    g.fillRect(0, 0, s, s);
    g.strokeStyle = C_MISSING;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(0, s);
    g.lineTo(s, 0);
    g.moveTo(-2, 2);
    g.lineTo(2, -2);
    g.moveTo(s - 2, s + 2);
    g.lineTo(s + 2, s - 2);
    g.stroke();
  } else if (kind === 'protrude') {
    g.fillStyle = 'rgba(255,154,60,0.30)';
    g.fillRect(0, 0, s, s);
    g.fillStyle = C_PROTRUDE;
    g.beginPath();
    g.arc(2, 2, 1.5, 0, Math.PI * 2);
    g.arc(6, 6, 1.5, 0, Math.PI * 2);
    g.fill();
  } else {
    g.fillStyle = 'rgba(255,61,113,0.38)';
    g.fillRect(0, 0, s, s);
    g.strokeStyle = C_EXPOSED;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(s, s);
    g.moveTo(s, 0);
    g.lineTo(0, s);
    g.stroke();
  }
  return ctx.createPattern(c, 'repeat');
}

function pattern(ctx: CanvasRenderingContext2D, kind: 'missing' | 'protrude' | 'exposed'): CanvasPattern | string {
  let rec = patternCache.get(ctx);
  if (!rec) {
    rec = {};
    patternCache.set(ctx, rec);
  }
  if (!(kind in rec)) rec[kind] = makePattern(ctx, kind);
  return rec[kind] ?? (kind === 'missing' ? C_MISSING : kind === 'protrude' ? C_PROTRUDE : C_EXPOSED);
}

function frameInsets(kind: FrameKind, w: number, h: number): { t: number; r: number; b: number; l: number } {
  if (kind === 'platform') return { t: Math.max(20, h * 0.11), r: 6, b: Math.max(22, h * 0.13), l: 6 };
  if (kind === 'bus') {
    const s = Math.max(10, Math.min(w, h) * 0.06);
    // 아래 창턱: 창가에 앉은 배우들의 뒷모습이 들어갈 자리
    return { t: Math.max(22, h * 0.12), r: s, b: Math.max(30, h * 0.17), l: s };
  }
  return { t: 0, r: 0, b: 0, l: 0 };
}

export function screenInner(level: LevelData, w: number, h: number, kind: FrameKind): Inner {
  const ins = frameInsets(kind, w, h);
  const aw = w - ins.l - ins.r;
  const ah = h - ins.t - ins.b;
  const aspect = level.screen.width / level.screen.height;
  let iw = aw;
  let ih = iw / aspect;
  if (ih > ah) {
    ih = ah;
    iw = ih * aspect;
  }
  return { ox: ins.l + (aw - iw) / 2, oy: ins.t + (ah - ih) / 2, iw, ih };
}

function toPx(level: LevelData, inn: Inner, u: number, v: number): [number, number] {
  return [inn.ox + (u / level.screen.width) * inn.iw, inn.oy + inn.ih - (v / level.screen.height) * inn.ih];
}

function polyPath(level: LevelData, inn: Inner, poly: Polygon, path?: Path2D): Path2D {
  const p = path ?? new Path2D();
  if (poly.length < 3) return p;
  for (let k = 0; k < poly.length; k++) {
    const [x, y] = toPx(level, inn, poly[k].x, poly[k].y);
    if (k === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  p.closePath();
  return p;
}

function samePoly(a: Polygon, b: Polygon): boolean {
  if (a.length !== b.length) return false;
  for (let k = 0; k < a.length; k++) if (Math.abs(a[k].x - b[k].x) > 1e-6 || Math.abs(a[k].y - b[k].y) > 1e-6) return false;
  return true;
}

function centroid(poly: Polygon): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  const n = Math.max(1, poly.length);
  return { x: x / n, y: y / n };
}

/** 마스크 → 픽셀 블록 경로(가로 런 병합). 반환: 경로, 개수, 라벨 위치 */
function maskBlocks(
  level: LevelData,
  inn: Inner,
  m: { w: number; h: number; data: Uint8Array },
): { path: Path2D; count: number; label: [number, number] | null } {
  const path = new Path2D();
  const pw = inn.iw / m.w;
  const ph = inn.ih / m.h;
  let count = 0;
  // 라벨 위치: 16×9 거친 칸 중 가장 많이 찬 칸
  const GX = 16;
  const GY = 9;
  const bins = new Uint32Array(GX * GY);
  for (let j = 0; j < m.h; j++) {
    const row = j * m.w;
    let i = 0;
    while (i < m.w) {
      if (!m.data[row + i]) {
        i++;
        continue;
      }
      const i0 = i;
      while (i < m.w && m.data[row + i]) i++;
      const run = i - i0;
      count += run;
      const x = inn.ox + i0 * pw;
      const y = inn.oy + inn.ih - (j + 1) * ph;
      path.rect(x, y, run * pw, ph);
      const by = Math.min(GY - 1, Math.floor((j / m.h) * GY));
      for (let k = i0; k < i; k++) bins[by * GX + Math.min(GX - 1, Math.floor((k / m.w) * GX))]++;
    }
  }
  let best = -1;
  let bi = 0;
  for (let k = 0; k < bins.length; k++)
    if (bins[k] > best) {
      best = bins[k];
      bi = k;
    }
  const label: [number, number] | null =
    count > 0
      ? [inn.ox + ((bi % GX) + 0.5) * (inn.iw / GX), inn.oy + inn.ih - (Math.floor(bi / GX) + 0.5) * (inn.ih / GY)]
      : null;
  return { path, count, label };
}

function tag(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string, w: number, h: number): void {
  ctx.save();
  ctx.font = '700 12px system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  const tw = ctx.measureText(text).width + 10;
  const th = 18;
  const bx = Math.max(2, Math.min(w - tw - 2, x - tw / 2));
  const by = Math.max(2, Math.min(h - th - 2, y - th / 2));
  ctx.fillStyle = 'rgba(16,12,10,0.86)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect?.(bx, by, tw, th, 4);
  if (!ctx.roundRect) ctx.rect(bx, by, tw, th);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + 5, by + th / 2 + 0.5);
  ctx.restore();
}

/** 최대 폭에 맞춰 말줄임 */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

/** 오른쪽 위 '목표 윤곽' 버튼 자리 */
const GUIDE_BTN_W = 124;

function drawFrame(ctx: CanvasRenderingContext2D, w: number, h: number, inn: Inner, view: ScreenView): void {
  const f = view.frame;
  if (f.kind === 'stage') return;
  ctx.save();
  // 바깥 틀
  const outer = new Path2D();
  outer.rect(0, 0, w, h);
  const hole = new Path2D();
  const r = f.kind === 'bus' ? Math.min(18, inn.ih * 0.08) : 3;
  if (hole.roundRect) hole.roundRect(inn.ox, inn.oy, inn.iw, inn.ih, r);
  else hole.rect(inn.ox, inn.oy, inn.iw, inn.ih);
  const frame = new Path2D();
  frame.addPath(outer);
  frame.addPath(hole);
  ctx.fillStyle = f.kind === 'bus' ? '#26303d' : '#2c2a25';
  ctx.fill(frame, 'evenodd');

  ctx.font = '700 12px system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  ctx.textBaseline = 'middle';
  if (f.kind === 'bus') {
    // 지나가는 가로등(박에 묶인 위치)
    const spacing = Math.max(90, w * 0.28);
    const off = view.reduceMotion ? 0 : (f.tick * spacing * 0.17) % spacing;
    for (let x = w + spacing - off; x > -spacing; x -= spacing) {
      const lx = x;
      const ly = inn.oy * 0.45;
      const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, 16);
      g.addColorStop(0, 'rgba(255,224,150,0.95)');
      g.addColorStop(1, 'rgba(255,224,150,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe9b0';
      ctx.beginPath();
      ctx.arc(lx, ly, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // 창틀 테두리
    ctx.strokeStyle = '#8aa0b8';
    ctx.lineWidth = 3;
    ctx.stroke(hole);
    ctx.fillStyle = '#dfe8f2';
    ctx.fillText(fitText(ctx, f.caption ?? '🚌 차창 밖 공연', w - 10 - GUIDE_BTN_W), 10, inn.oy * 0.5 + 0.5);
    // 창가에 나란히 앉은 탑승 배우(뒷모습: 머리·어깨 + 글자·형상). 놓친 배우는 그리지 않는다.
    const riders = f.riders ?? [];
    const sill = inn.oy + inn.ih;
    const bh = h - sill;
    const headR = Math.max(7, Math.min(16, bh * 0.36, inn.iw / Math.max(6, riders.length * 4.2)));
    const gap = headR * 3.4;
    let x = inn.ox + inn.iw * 0.5 - ((riders.length - 1) * gap) / 2;
    for (const rd of riders) {
      const cy = sill + bh * 0.05;
      // 어깨
      ctx.fillStyle = '#1b2430';
      ctx.beginPath();
      ctx.ellipse(x, sill + bh * 0.78, headR * 1.55, headR * 1.05, 0, Math.PI, 0);
      ctx.lineTo(x + headR * 1.55, h);
      ctx.lineTo(x - headR * 1.55, h);
      ctx.closePath();
      ctx.fill();
      // 머리(배우색 + 형상)
      ctx.fillStyle = rd.color;
      drawShape(ctx, rd.shape, x, cy + headR * 0.2, headR);
      ctx.strokeStyle = '#0d1117';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#111';
      ctx.font = `800 ${Math.round(headR * 0.95)}px system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(rd.glyph, x, cy + headR * 0.25);
      ctx.fillStyle = '#dfe8f2';
      ctx.font = '700 10.5px system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
      ctx.fillText(rd.label, x, Math.min(h - 6, sill + bh * 0.8));
      ctx.textAlign = 'left';
      x += gap;
    }
    if (!riders.length) {
      ctx.fillStyle = '#9fb0c4';
      ctx.font = '600 11px system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
      ctx.fillText('창가에 아무도 없음', inn.ox + 8, sill + bh / 2);
    }
  } else {
    // 승강장: 표지판 + 탑승한 배우
    ctx.fillStyle = '#f2b544';
    ctx.fillRect(8, 3, 26, inn.oy - 6);
    ctx.fillStyle = '#1b1410';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillText('정류', 9, inn.oy / 2);
    ctx.font = '700 12px system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
    ctx.fillStyle = '#f4ead8';
    ctx.fillText(fitText(ctx, f.caption ?? '승강장 — 막차 대기', w - 40 - GUIDE_BTN_W), 40, inn.oy / 2 + 0.5);
    const riders = f.riders ?? [];
    let x = 12;
    const y = inn.oy + inn.ih + (h - inn.oy - inn.ih) / 2;
    for (const rd of riders) {
      ctx.fillStyle = rd.color;
      drawShape(ctx, rd.shape, x + 8, y, 8);
      ctx.fillStyle = '#111';
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(rd.glyph, x + 8, y + 0.5);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f4ead8';
      ctx.font = '600 11px system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
      ctx.fillText(rd.label, x + 20, y + 0.5);
      x += 22 + ctx.measureText(rd.label).width + 10;
    }
  }
  ctx.restore();
}

export function drawShape(ctx: CanvasRenderingContext2D, shape: ActorShape, x: number, y: number, r: number): void {
  ctx.beginPath();
  switch (shape) {
    case 'circle':
      ctx.arc(x, y, r, 0, Math.PI * 2);
      break;
    case 'square':
      ctx.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
      break;
    case 'triangle':
      ctx.moveTo(x, y - r * 1.1);
      ctx.lineTo(x + r * 1.05, y + r * 0.8);
      ctx.lineTo(x - r * 1.05, y + r * 0.8);
      ctx.closePath();
      break;
    case 'diamond':
      ctx.moveTo(x, y - r * 1.15);
      ctx.lineTo(x + r * 1.05, y);
      ctx.lineTo(x, y + r * 1.15);
      ctx.lineTo(x - r * 1.05, y);
      ctx.closePath();
      break;
    case 'hex':
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        const px = x + r * Math.cos(a);
        const py = y + r * Math.sin(a);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
  }
  ctx.fill();
}

export function drawScreen(ctx: CanvasRenderingContext2D, w: number, h: number, level: LevelData, view: ScreenView): void {
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  const inn = screenInner(level, w, h, view.frame.kind);

  // 따뜻한 조명 바탕
  const [lx, ly] = toPx(level, inn, level.light.x, level.light.y);
  const grad = ctx.createRadialGradient(lx, ly, 4, lx, ly, Math.max(inn.iw, inn.ih) * 0.9);
  grad.addColorStop(0, '#fff3cf');
  grad.addColorStop(0.55, '#f6cf86');
  grad.addColorStop(1, '#d9964a');
  ctx.fillStyle = grad;
  ctx.fillRect(inn.ox, inn.oy, inn.iw, inn.ih);

  ctx.save();
  ctx.beginPath();
  ctx.rect(inn.ox, inn.oy, inn.iw, inn.ih);
  ctx.clip();

  // 그림자: 모든 캐스터를 같은 색으로(관객이 보는 합집합). 각 폴리곤은 짝-홀 규칙.
  ctx.fillStyle = SHADOW;
  const casters = [...view.scene.casters].sort((a, b) => b.depth - a.depth);
  for (const c of casters) {
    const p = polyPath(level, inn, c.screen);
    ctx.fill(p, 'evenodd');
  }

  if (view.guides) {
    // 목표 윤곽(점선)
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = C_TARGET;
    for (const [partId, poly] of Object.entries(view.scene.target)) {
      if (!poly || poly.length < 3) continue;
      ctx.stroke(polyPath(level, inn, poly));
      const part = level.parts.find((p) => p.id === partId);
      if (part && part.id !== 'body') {
        const c = centroid(poly);
        const [x, y] = toPx(level, inn, c.x, c.y);
        ctx.save();
        ctx.setLineDash([]);
        ctx.font = '600 10px system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
        ctx.fillStyle = 'rgba(14,111,138,0.95)';
        ctx.fillText(part.name, x + 3, y);
        ctx.restore();
      }
    }
    ctx.restore();

    // 부위 창
    ctx.save();
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(14,111,138,0.55)';
    for (const part of level.parts) {
      if (!part.window) continue;
      const [x0, y0] = toPx(level, inn, part.window.u0, part.window.v1);
      const [x1, y1] = toPx(level, inn, part.window.u1, part.window.v0);
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    }
    ctx.restore();

    // 배우 몸 윤곽(배우색)
    ctx.save();
    ctx.lineWidth = 1.5;
    for (const c of view.scene.casters) {
      if (c.kind !== 'actorBody' || !c.actorId) continue;
      const spec = level.actors.find((a) => a.id === c.actorId);
      ctx.strokeStyle = spec?.color ?? '#fff';
      ctx.stroke(polyPath(level, inn, c.screen));
    }
    ctx.restore();
  }

  // 오차 마스크(논리 마스크 픽셀 블록 + 무늬 + 글자)
  const labels: Array<[number, number, string, string]> = [];
  if (view.guides && view.masks) {
    const items: Array<['missing' | 'protrude' | 'exposed', string, string]> = [
      ['missing', '누락', C_MISSING],
      ['protrude', '돌출', C_PROTRUDE],
      ['exposed', '노출', C_EXPOSED],
    ];
    for (const [key, text, color] of items) {
      const m = view.masks[key];
      if (!m) continue;
      const blk = maskBlocks(level, inn, m);
      if (blk.count === 0) continue;
      ctx.fillStyle = pattern(ctx, key);
      ctx.fill(blk.path);
      if (key === 'exposed') {
        ctx.strokeStyle = C_EXPOSED;
        ctx.lineWidth = 1;
        ctx.stroke(blk.path);
      }
      if (blk.label) labels.push([blk.label[0], blk.label[1], text, color]);
    }
  }

  // 유령 윤곽(미리보기): 지금 장면과 달라지는 그림자만, 사라지는 그림자는 점선 X 표시
  let ghostChanges = 0;
  if (view.ghost) {
    const cur = new Map(view.scene.casters.map((c) => [c.id, c]));
    const nxt = new Set(view.ghost.casters.map((c) => c.id));
    ctx.save();
    ctx.setLineDash([5, 3]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = view.ghostBad ? '#ff3d71' : '#ffffff';
    ctx.fillStyle = view.ghostBad ? 'rgba(255,61,113,0.22)' : 'rgba(110,200,255,0.42)';
    for (const c of view.ghost.casters) {
      const old = cur.get(c.id);
      if (old && samePoly(old.screen, c.screen)) continue;
      ghostChanges++;
      const p = polyPath(level, inn, c.screen);
      ctx.fill(p, 'evenodd');
      ctx.stroke(p);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.setLineDash([2, 3]);
    for (const c of view.scene.casters) {
      if (nxt.has(c.id)) continue;
      ghostChanges++;
      ctx.stroke(polyPath(level, inn, c.screen));
    }
    ctx.restore();
  }
  ctx.restore(); // clip

  for (const [x, y, text, color] of labels) tag(ctx, x, y, text, color, w, h);
  if (view.ghost)
    tag(
      ctx,
      inn.ox + 70,
      inn.oy + 14,
      `${view.ghostLabel ?? '미리보기'}${ghostChanges ? '' : ' · 그림자 변화 없음'}`,
      view.ghostBad ? C_EXPOSED : '#6ec8ff',
      w,
      h,
    );

  // 범례
  if (view.guides) {
    ctx.save();
    ctx.font = '600 11px system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
    const entries: Array<[string, 'missing' | 'protrude' | 'exposed' | 'target']> = [
      ['목표', 'target'],
      ['누락', 'missing'],
      ['돌출', 'protrude'],
      ['노출', 'exposed'],
    ];
    let x = inn.ox + 6;
    const y = inn.oy + inn.ih - 14;
    ctx.fillStyle = 'rgba(16,12,10,0.72)';
    ctx.fillRect(inn.ox + 2, y - 9, Math.min(inn.iw - 4, 220), 18);
    for (const [text, key] of entries) {
      if (key === 'target') {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#6fd3ee';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y - 5, 12, 10);
        ctx.restore();
      } else {
        ctx.fillStyle = pattern(ctx, key);
        ctx.fillRect(x, y - 5, 12, 10);
      }
      ctx.fillStyle = '#fff';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + 15, y + 0.5);
      x += 15 + ctx.measureText(text).width + 10;
    }
    ctx.restore();
  }

  if (view.failed) {
    ctx.save();
    ctx.strokeStyle = C_EXPOSED;
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 6]);
    ctx.strokeRect(inn.ox + 2, inn.oy + 2, inn.iw - 4, inn.ih - 4);
    ctx.restore();
  }

  drawFrame(ctx, w, h, inn, view);
  ctx.restore();
}

/** 캔버스 접근성 설명용 요약 */
export function describeScene(level: LevelData, scene: Scene): string {
  const bodies = scene.casters.filter((c) => c.kind === 'actorBody').map((c) => c.label);
  const devs = scene.casters.filter((c) => c.kind === 'device').length;
  return `관객 스크린: 그림자 ${scene.casters.length}개(장치 ${devs}개)${bodies.length ? `, 배우 몸 ${bodies.join('·')}` : ''}`;
}

export function shapeOf(level: LevelData, id: ActorId): ActorShape {
  return actorShape(level, id);
}
