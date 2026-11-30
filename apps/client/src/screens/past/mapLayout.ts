/**
 * 과거 지도 배치 계산 (순수 함수 — 단위 테스트 대상). [담당: 과거·로비 UI 작업자]
 * 칸 좌표(0~100)를 실제 픽셀 크기의 SVG 좌표로 옮기고, 이름표가 서로·칸과 겹치지 않게 자리를 고른다.
 * SVG 의 viewBox 를 실제 픽셀 크기와 같게 두므로 글자가 화면 폭에 따라 작아지지 않는다.
 */
import type { NodeId, PastNodeView } from '@cage/game';
import { darknessGlyph } from './labels.ts';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LaidNode {
  id: NodeId;
  node: PastNodeView;
  px: number;
  py: number;
  r: number;
  /** 현재 칸에서의 그래프 거리(도달 불가면 99) */
  dist: number;
  /** 원 안의 대표 기호 */
  glyph: string;
  /** 이름 아래 상태 줄(글자+형상) */
  status: string;
  label: { cx: number; top: number; w: number; h: number; side: 'below' | 'above' | 'right' | 'left' };
}

export interface MapLayout {
  width: number;
  height: number;
  nodes: LaidNode[];
  byId: Record<NodeId, LaidNode>;
  nameSize: number;
  statusSize: number;
}

/** 현재 칸에서 각 칸까지의 최단 거리(간선 수) */
export function graphDistances(nodes: { id: NodeId; neighbors: NodeId[] }[], edges: [NodeId, NodeId][], from: NodeId): Record<NodeId, number> {
  const adj = new Map<NodeId, Set<NodeId>>();
  const link = (a: NodeId, b: NodeId) => {
    if (!adj.has(a)) adj.set(a, new Set());
    adj.get(a)!.add(b);
  };
  for (const n of nodes) for (const m of n.neighbors) {
    link(n.id, m);
    link(m, n.id);
  }
  for (const [a, b] of edges) {
    link(a, b);
    link(b, a);
  }
  const dist: Record<NodeId, number> = {};
  for (const n of nodes) dist[n.id] = 99;
  if (!(from in dist)) return dist;
  dist[from] = 0;
  const q: NodeId[] = [from];
  while (q.length) {
    const cur = q.shift()!;
    for (const nb of adj.get(cur) ?? []) {
      if ((dist[nb] ?? 99) <= dist[cur]! + 1) continue;
      dist[nb] = dist[cur]! + 1;
      q.push(nb);
    }
  }
  return dist;
}

/** 글자 폭 추정(px): 한글·기호는 글자 크기만큼, 영숫자·공백은 0.6배 */
export function textWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) w += ch === ' ' ? size * 0.32 : size * 0.6;
    else w += size;
  }
  return w;
}

export function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** 칸 대표 기호: 현재 위치 ⌂ > 시설 기호 > 어둠 ◼ > 받침대 ⊓ */
export function nodeGlyph(n: PastNodeView): string {
  if (n.here) return '⌂';
  const sym = n.features.find((f) => f.symbol)?.symbol;
  if (sym) return sym;
  if (n.darkness > 0) return '◼';
  if (n.stand) return '⊓';
  return '';
}

/** 칸 상태 줄: ⌂ 여기 · ◼ · ⊓ · 시설 기호들 */
export function nodeStatus(n: PastNodeView): string {
  const parts: string[] = [];
  if (n.here) parts.push('⌂ 여기');
  const dk = darknessGlyph(n.darkness);
  if (dk) parts.push(dk);
  if (n.stand) parts.push('⊓');
  const syms: string[] = [];
  for (const f of n.features) if (f.symbol && !syms.includes(f.symbol)) syms.push(f.symbol);
  if (syms.length) parts.push(syms.slice(0, 4).join(''));
  return parts.join(' · ');
}

/** 칸 상태를 문장으로(스크린리더·목록용) */
export function nodeStatusText(n: PastNodeView): string {
  const parts: string[] = [];
  if (n.here) parts.push('지금 위치');
  if (n.darkness > 0) parts.push(`어둠 ${n.darkness}단위`);
  if (n.stand) parts.push(`받침대(${n.stand.name})`);
  for (const f of n.features) parts.push(f.label);
  return parts.join(', ');
}

/** 지도 높이: 폭과 화면 높이에 맞춘다 */
export function mapHeight(width: number, viewportHeight: number): number {
  const byWidth = width * (width < 480 ? 0.95 : 0.8);
  const byViewport = viewportHeight * 0.62;
  return Math.round(Math.max(220, Math.min(byWidth, byViewport, 420)));
}

export function layoutMap(nodes: PastNodeView[], edges: [NodeId, NodeId][], position: NodeId, width: number, height: number): MapLayout {
  const W = Math.max(200, Math.round(width));
  const H = Math.max(180, Math.round(height));
  const r = Math.round(Math.max(14, Math.min(18, W * 0.04)));
  const nameSize = W < 420 ? 12.5 : 13.5;
  const statusSize = W < 420 ? 11.5 : 12.5;
  const lineName = Math.round(nameSize * 1.25);
  const lineStatus = Math.round(statusSize * 1.25);
  const padX = r + 8;
  const padTop = r + 10;
  const padBottom = r + 12 + lineName + lineStatus;
  const dist = graphDistances(nodes, edges, position);

  const laid: LaidNode[] = nodes.map((n) => {
    const px = padX + (Math.min(100, Math.max(0, n.x)) / 100) * (W - padX * 2);
    const py = padTop + (Math.min(100, Math.max(0, n.y)) / 100) * (H - padTop - padBottom);
    const status = nodeStatus(n);
    const w = Math.ceil(Math.max(textWidth(n.name, nameSize), textWidth(status, statusSize))) + 8;
    const h = lineName + (status ? lineStatus : 0) + 2;
    return {
      id: n.id,
      node: n,
      px,
      py,
      r,
      dist: dist[n.id] ?? 99,
      glyph: nodeGlyph(n),
      status,
      label: { cx: px, top: py + r + 4, w, h, side: 'below' as const },
    };
  });

  // 이름표 자리 고르기: 현재 칸 → 가까운 칸 순으로, 겹침이 가장 적은 자리
  const circles: Box[] = laid.map((l) => ({ x: l.px - l.r - 2, y: l.py - l.r - 2, w: l.r * 2 + 4, h: l.r * 2 + 4 }));
  // 길(간선) 위의 점 — 이름표가 길을 덮지 않게 벌점
  const edgePts: { x: number; y: number }[] = [];
  const pos = new Map(laid.map((l) => [l.id, l]));
  for (const [a, b] of edges) {
    const la = pos.get(a);
    const lb = pos.get(b);
    if (!la || !lb) continue;
    const len = Math.hypot(lb.px - la.px, lb.py - la.py);
    const steps = Math.max(1, Math.floor(len / 6));
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      const x = la.px + (lb.px - la.px) * t;
      const y = la.py + (lb.py - la.py) * t;
      // 칸 원 안쪽 점은 원 벌점이 이미 맡는다
      if (Math.hypot(x - la.px, y - la.py) <= la.r + 2 || Math.hypot(x - lb.px, y - lb.py) <= lb.r + 2) continue;
      edgePts.push({ x, y });
    }
  }
  const placed: Box[] = [];
  const order = [...laid].sort((a, b) => a.dist - b.dist || a.px - b.px);
  for (const l of order) {
    const { w, h } = l.label;
    const gap = 4;
    const shift = w / 3;
    const cands: { side: LaidNode['label']['side']; cx: number; top: number }[] = [
      { side: 'below', cx: l.px, top: l.py + l.r + gap },
      { side: 'above', cx: l.px, top: l.py - l.r - gap - h },
      { side: 'below', cx: l.px - shift, top: l.py + l.r + gap },
      { side: 'below', cx: l.px + shift, top: l.py + l.r + gap },
      { side: 'above', cx: l.px - shift, top: l.py - l.r - gap - h },
      { side: 'above', cx: l.px + shift, top: l.py - l.r - gap - h },
      { side: 'right', cx: l.px + l.r + gap + 2 + w / 2, top: l.py - h / 2 },
      { side: 'left', cx: l.px - l.r - gap - 2 - w / 2, top: l.py - h / 2 },
    ];
    let best: { side: LaidNode['label']['side']; cx: number; top: number; score: number } | null = null;
    for (const [i, c] of cands.entries()) {
      const cx = Math.min(W - 2 - w / 2, Math.max(2 + w / 2, c.cx));
      const top = Math.min(H - 2 - h, Math.max(2, c.top));
      const box: Box = { x: cx - w / 2, y: top, w, h };
      let score = i * 0.5; // 같은 조건이면 아래 → 위 → (비켜서) → 오른쪽 → 왼쪽
      for (const p of placed) score += overlapArea(box, p) * 3;
      for (const [j, cb] of circles.entries()) score += overlapArea(box, cb) * (laid[j]!.id === l.id ? 6 : 4);
      for (const pt of edgePts) {
        if (pt.x > box.x && pt.x < box.x + box.w && pt.y > box.y && pt.y < box.y + box.h) score += 60;
      }
      if (!best || score < best.score) best = { side: c.side, cx, top, score };
      if (score < 1) break;
    }
    l.label = { cx: best!.cx, top: best!.top, w, h, side: best!.side };
    placed.push({ x: best!.cx - w / 2, y: best!.top, w, h });
  }

  const byId: Record<NodeId, LaidNode> = {};
  for (const l of laid) byId[l.id] = l;
  return { width: W, height: H, nodes: laid, byId, nameSize, statusSize };
}
