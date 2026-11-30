/**
 * 캔버스 라벨 충돌 회피(순수 함수, 테스트 가능).
 * 우선순위가 높은 라벨부터 대상 주변 후보 자리(아래·위·오른쪽·왼쪽…)에 놓아 보고,
 * 이미 놓인 라벨·다른 아이콘(장애물)과 겹치면 다음 자리 → 짧은 글자 → 지시선 붙인 먼 자리 순으로 시도한다.
 * 어디에도 못 놓으면 must 라벨만 겹쳐서라도 놓고, 나머지는 생략(hidden)한다.
 */

export interface Box {
  x: number; // 왼쪽
  y: number; // 위
  w: number;
  h: number;
}

export interface Pt {
  x: number;
  y: number;
}

export type Side = 'below' | 'above' | 'right' | 'left' | 'belowRight' | 'belowLeft' | 'aboveRight' | 'aboveLeft' | 'center';

export interface LabelReq {
  id: string;
  /** 선호 순서(긴 글자 → 짧은 글자). 빈 문자열은 무시 */
  texts: string[];
  /** 이 라벨이 설명하는 대상 상자(자기 아이콘과는 겹쳐도 된다) */
  anchor: Box;
  /** 장애물 중 자기 것(겹침 검사 제외) */
  ownerId?: string;
  priority: number;
  size: number;
  weight?: number;
  color: string;
  bg: string;
  border?: string;
  sides?: Side[];
  /** 끝내 자리가 없으면 겹치더라도 놓는다 */
  must?: boolean;
  /** 가까운 자리가 없으면 더 멀리 놓고 지시선을 긋는다 */
  leader?: boolean;
}

export interface Obstacle extends Box {
  id: string;
}

export interface Placed {
  req: LabelReq;
  text: string;
  box: Box;
  /** 지시선(대상 → 라벨) */
  leader: [Pt, Pt] | null;
  overlapped: boolean;
}

export type Measure = (text: string, size: number, weight: number) => number;

/** 캔버스 없이 쓰는 글자 폭 추정(테스트·대체용): 한글·기호 ≈ 1em, 숫자·라틴 ≈ 0.6em */
export function estimateWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (c < 0x80) w += ch === ' ' ? 0.3 : 0.6;
    else w += 1;
  }
  return w * size;
}

export function boxesOverlap(a: Box, b: Box, margin = 0): boolean {
  return a.x < b.x + b.w + margin && b.x < a.x + a.w + margin && a.y < b.y + b.h + margin && b.y < a.y + a.h + margin;
}

const DEFAULT_SIDES: Side[] = ['below', 'above', 'right', 'left', 'belowRight', 'belowLeft', 'aboveRight', 'aboveLeft'];

function sideBox(a: Box, s: Side, w: number, h: number, gap: number): Box {
  const cx = a.x + a.w / 2;
  const cy = a.y + a.h / 2;
  switch (s) {
    case 'below':
      return { x: cx - w / 2, y: a.y + a.h + gap, w, h };
    case 'above':
      return { x: cx - w / 2, y: a.y - h - gap, w, h };
    case 'right':
      return { x: a.x + a.w + gap, y: cy - h / 2, w, h };
    case 'left':
      return { x: a.x - w - gap, y: cy - h / 2, w, h };
    case 'belowRight':
      return { x: a.x + a.w * 0.5, y: a.y + a.h + gap, w, h };
    case 'belowLeft':
      return { x: a.x + a.w * 0.5 - w, y: a.y + a.h + gap, w, h };
    case 'aboveRight':
      return { x: a.x + a.w * 0.5, y: a.y - h - gap, w, h };
    case 'aboveLeft':
      return { x: a.x + a.w * 0.5 - w, y: a.y - h - gap, w, h };
    case 'center':
      return { x: cx - w / 2, y: cy - h / 2, w, h };
  }
}

/** 경계 안으로 밀어 넣는다. 너무 많이 밀리면(대상에서 멀어지면) null */
function clampInto(b: Box, bounds: Box, maxShift: number): Box | null {
  let x = b.x;
  let y = b.y;
  if (x < bounds.x) x = bounds.x;
  if (x + b.w > bounds.x + bounds.w) x = bounds.x + bounds.w - b.w;
  if (y < bounds.y) y = bounds.y;
  if (y + b.h > bounds.y + bounds.h) y = bounds.y + bounds.h - b.h;
  if (Math.abs(x - b.x) > maxShift || Math.abs(y - b.y) > maxShift) return null;
  return { x, y, w: b.w, h: b.h };
}

export function labelBox(text: string, size: number, weight: number, measure: Measure): { w: number; h: number } {
  return { w: Math.ceil(measure(text, size, weight)) + 6, h: Math.ceil(size + 4) };
}

export function placeLabels(
  reqs: LabelReq[],
  obstacles: Obstacle[],
  bounds: Box,
  measure: Measure = (t, s) => estimateWidth(t, s),
): { placed: Placed[]; hidden: LabelReq[] } {
  const order = reqs
    .map((r, i) => ({ r, i }))
    .sort((a, b) => b.r.priority - a.r.priority || a.i - b.i)
    .map((x) => x.r);
  const placed: Placed[] = [];
  const hidden: LabelReq[] = [];
  const free = (b: Box, req: LabelReq, side: Side | null): boolean => {
    // 자기 대상 아이콘을 덮지 않는다('center' 자리는 예외: 선·띠 가운데 글자)
    if (side !== 'center' && req.anchor.w > 6 && req.anchor.h > 6 && boxesOverlap(b, req.anchor, -1)) return false;
    for (const p of placed) if (boxesOverlap(b, p.box, 1)) return false;
    for (const o of obstacles) {
      if (req.ownerId && o.id === req.ownerId) continue;
      if (boxesOverlap(b, o, 0)) return false;
    }
    return true;
  };
  for (const req of order) {
    const texts = req.texts.filter((t) => t && t.length > 0);
    if (!texts.length) continue;
    const weight = req.weight ?? 600;
    const sides = req.sides ?? DEFAULT_SIDES;
    let done: Placed | null = null;
    outer: for (const text of texts) {
      const { w, h } = labelBox(text, req.size, weight, measure);
      for (const s of sides) {
        const raw = sideBox(req.anchor, s, w, h, 2);
        const b = clampInto(raw, bounds, Math.max(8, w * 0.6));
        if (b && free(b, req, s)) {
          done = { req, text, box: b, leader: null, overlapped: false };
          break outer;
        }
      }
    }
    if (!done && req.leader) {
      // 먼 자리(지시선): 대상에서 점점 멀어지며 8방향
      const text = texts[texts.length - 1];
      const { w, h } = labelBox(text, req.size, weight, measure);
      const a = req.anchor;
      const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
      search: for (const dist of [14, 24, 36, 50]) {
        for (const [dx, dy] of [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1],
        ]) {
          const cx = ac.x + dx * (a.w / 2 + dist + w / 2);
          const cy = ac.y + dy * (a.h / 2 + dist + h / 2);
          const b = clampInto({ x: cx - w / 2, y: cy - h / 2, w, h }, bounds, 4);
          if (b && free(b, req, null)) {
            const lc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
            done = { req, text, box: b, leader: [ac, lc], overlapped: false };
            break search;
          }
        }
      }
    }
    if (!done && req.must) {
      const text = texts[texts.length - 1];
      const { w, h } = labelBox(text, req.size, weight, measure);
      const raw = sideBox(req.anchor, sides[0], w, h, 2);
      const b = clampInto(raw, bounds, 1e9) ?? raw;
      done = { req, text, box: b, leader: null, overlapped: true };
    }
    if (done) placed.push(done);
    else hidden.push(req);
  }
  return { placed, hidden };
}
