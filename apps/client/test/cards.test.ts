import { describe, expect, it } from 'vitest';
import { axisSegments, gridRows, hiddenGaps, inWindow, overlapOf, rangeText } from '../src/lib/cards';

const win = (s: number) => [s, s + 1, s + 2];

describe('두 장 겹침·가려진 구간', () => {
  it('겹치지 않는 두 장: 앞 가려짐 + 사이 가려짐 띠', () => {
    expect(overlapOf(win(2), win(11))).toEqual([]);
    expect(axisSegments(win(2), win(11))).toEqual([
      { from: 1, to: 1, kind: 'hidden', where: 'before' },
      { from: 2, to: 4, kind: 'left' },
      { from: 5, to: 10, kind: 'hidden', where: 'between' },
      { from: 11, to: 13, kind: 'right' },
    ]);
    expect(hiddenGaps(win(2), win(11))).toEqual([{ from: 5, to: 10 }]);
  });

  it('기준 장면: ㉠ 1–3, ㉡ 2–4 → 2·3 겹침, 가려진 구간 없음', () => {
    expect(overlapOf(win(1), win(2))).toEqual([2, 3]);
    expect(axisSegments(win(1), win(2))).toEqual([
      { from: 1, to: 1, kind: 'left' },
      { from: 2, to: 3, kind: 'both' },
      { from: 4, to: 4, kind: 'right' },
    ]);
    expect(hiddenGaps(win(1), win(2))).toEqual([]);
  });

  it('오른쪽 장이 더 앞에 있어도 줄 번호 순서로 계산', () => {
    expect(axisSegments(win(9), win(3)).map((s) => s.kind)).toEqual(['hidden', 'right', 'hidden', 'left']);
    expect(hiddenGaps(win(9), win(3))).toEqual([{ from: 6, to: 8 }]);
  });

  it('같은 창 두 장 → 전부 겹침', () => {
    expect(overlapOf(win(4), win(4))).toEqual([4, 5, 6]);
    expect(axisSegments(win(4), win(4))).toEqual([
      { from: 1, to: 3, kind: 'hidden', where: 'before' },
      { from: 4, to: 6, kind: 'both' },
    ]);
  });

  it('맞닿은 두 장 → 사이 띠 없음', () => {
    expect(hiddenGaps(win(1), win(4))).toEqual([]);
  });

  it('마지막 보이는 줄 이후는 만들지 않는다 (총 줄 수 모름)', () => {
    const segs = axisSegments(win(2), win(11));
    expect(Math.max(...segs.map((s) => s.to))).toBe(13);
  });

  it('나란히 보기 행: 보이는 줄마다 한 행, 사이 가려진 구간은 한 행(띠)', () => {
    expect(gridRows(win(2), win(11))).toEqual([
      { type: 'line', seq: 2 },
      { type: 'line', seq: 3 },
      { type: 'line', seq: 4 },
      { type: 'gap', from: 5, to: 10 },
      { type: 'line', seq: 11 },
      { type: 'line', seq: 12 },
      { type: 'line', seq: 13 },
    ]);
    expect(gridRows(win(1), win(2)).map((r) => (r.type === 'line' ? r.seq : 'gap'))).toEqual([1, 2, 3, 4]);
  });

  it('빈 입력·이상한 값 방어', () => {
    expect(axisSegments([], [])).toEqual([]);
    expect(overlapOf([0, -1, 2.5], [0, -1, 2.5])).toEqual([]);
  });

  it('표기 도우미', () => {
    expect(rangeText(5, 5)).toBe('5');
    expect(rangeText(5, 7)).toBe('5\u{2013}7');
    expect(inWindow(3, 1)).toBe(true);
    expect(inWindow(4, 1)).toBe(false);
    expect(inWindow(1, null)).toBe(false);
  });
});
