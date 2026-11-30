/**
 * 배심원 두 장(㉠/㉡)의 겹침·가려진 구간 계산 (순수 함수).
 * 배심원은 총 줄 수를 모르므로, 마지막으로 보이는 줄 이후는 "알 수 없음"으로만 다룬다.
 */

export type AxisKind = 'hidden' | 'left' | 'right' | 'both';

export interface AxisSegment {
  from: number;
  to: number;
  kind: AxisKind;
  /** hidden일 때: 첫 장 앞인지(줄 1부터), 두 장 사이인지 */
  where?: 'before' | 'between';
}

export function uniqSorted(xs: readonly number[]): number[] {
  return [...new Set(xs.filter((x) => Number.isInteger(x) && x >= 1))].sort((a, b) => a - b);
}

/** 두 장에 모두 있는 줄 번호 */
export function overlapOf(left: readonly number[], right: readonly number[]): number[] {
  const r = new Set(right);
  return uniqSorted(left.filter((s) => r.has(s)));
}

/**
 * 줄 번호 축 구간: 1부터 두 장 중 가장 큰 줄 번호까지.
 * 연속한 같은 종류는 하나로 합친다. 첫 장 앞의 가려진 구간은 where='before', 사이는 'between'.
 */
export function axisSegments(left: readonly number[], right: readonly number[]): AxisSegment[] {
  const L = new Set(uniqSorted(left));
  const R = new Set(uniqSorted(right));
  const all = uniqSorted([...L, ...R]);
  if (all.length === 0) return [];
  const max = all[all.length - 1]!;
  const out: AxisSegment[] = [];
  let seenVisible = false;
  for (let s = 1; s <= max; s++) {
    const kind: AxisKind = L.has(s) && R.has(s) ? 'both' : L.has(s) ? 'left' : R.has(s) ? 'right' : 'hidden';
    const where = kind === 'hidden' ? (seenVisible ? 'between' : 'before') : undefined;
    if (kind !== 'hidden') seenVisible = true;
    const last = out[out.length - 1];
    if (last && last.kind === kind && last.where === where && last.to === s - 1) {
      last.to = s;
    } else {
      out.push(where ? { from: s, to: s, kind, where } : { from: s, to: s, kind });
    }
  }
  return out;
}

/** 두 장 "사이"의 가려진 구간만 (줄 n–m 가려짐 띠) */
export function hiddenGaps(left: readonly number[], right: readonly number[]): { from: number; to: number }[] {
  return axisSegments(left, right)
    .filter((s) => s.kind === 'hidden' && s.where === 'between')
    .map(({ from, to }) => ({ from, to }));
}

export type GridRow = { type: 'line'; seq: number } | { type: 'gap'; from: number; to: number };

/**
 * 나란히 보기용 공통 행 목록: 보이는 줄은 줄마다 한 행, 두 장 사이 가려진 구간은 한 행(띠)으로 접는다.
 * 첫 장 앞 구간은 띠 행을 만들지 않는다(축 요약에만 표시).
 */
export function gridRows(left: readonly number[], right: readonly number[]): GridRow[] {
  const rows: GridRow[] = [];
  for (const seg of axisSegments(left, right)) {
    if (seg.kind === 'hidden') {
      if (seg.where === 'between') rows.push({ type: 'gap', from: seg.from, to: seg.to });
      continue;
    }
    for (let s = seg.from; s <= seg.to; s++) rows.push({ type: 'line', seq: s });
  }
  return rows;
}

/** 줄 범위 표기: 5 또는 5–7 */
export function rangeText(from: number, to: number): string {
  return from === to ? `${from}` : `${from}\u{2013}${to}`;
}

/** 창 [start, start+size-1]에 seq가 들어가는지 */
export function inWindow(seq: number, start: number | null | undefined, size = 3): boolean {
  return typeof start === 'number' && seq >= start && seq < start + size;
}
