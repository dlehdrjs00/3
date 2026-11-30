import { describe, expect, it } from 'vitest';
import { isRequiredBeat, requiredBeats, roleOfActor, targetP, type Subpose } from '../src/core/index';
import { makeMiniLevel } from './fixtures/miniLevel';

const lv = makeMiniLevel(); // 턱 n≡0(mod4), 꼬리 홀수, 날개 n≡2,3(mod4) — 종합 무대와 같은 필수 박 규칙

const Q: Subpose[] = [0, 1, 2, 3];
const seq = (part: string, n: number): number[] => Q.map((q) => targetP(lv, part, n, q));

describe('필수 박 (R-4.4, R-6.1)', () => {
  it('턱: n ≡ 0 (mod 4)', () => {
    expect(requiredBeats(lv, 'jaw', 1, 20)).toEqual([4, 8, 12, 16, 20]);
    expect(isRequiredBeat(lv, 'jaw', 0)).toBe(false); // n ≥ 1
  });
  it('꼬리: 홀수 박', () => {
    expect(requiredBeats(lv, 'tail', 1, 9)).toEqual([1, 3, 5, 7, 9]);
  });
  it('날개: 8박 중 2·3·6·7박', () => {
    expect(requiredBeats(lv, 'wing', 1, 16)).toEqual([2, 3, 6, 7, 10, 11, 14, 15]);
  });
  it('기본 범위 1..totalBeats, 없는 역할은 빈 배열', () => {
    expect(requiredBeats(lv, 'jaw').length).toBe(10);
    expect(requiredBeats(lv, 'nope')).toEqual([]);
    expect(isRequiredBeat(lv, 'nope', 4)).toBe(false);
  });
});

describe('목표 자세열 (R-4.2, R-4.3)', () => {
  it('snap(턱): 필수 박에 [0.5, 1, 0.5, 0], 빈 박은 직전 자세', () => {
    expect(seq('jaw', 4)).toEqual([0.5, 1, 0.5, 0]);
    expect(seq('jaw', 3)).toEqual([0, 0, 0, 0]);
    expect(seq('jaw', 5)).toEqual([0, 0, 0, 0]);
    expect(seq('jaw', 8)).toEqual([0.5, 1, 0.5, 0]);
  });

  it('toggle(꼬리): p0 → (p0<0.5 ? 1 : 0), 선형', () => {
    expect(seq('tail', 1)).toEqual([0.25, 0.5, 0.75, 1]);
    expect(seq('tail', 2)).toEqual([1, 1, 1, 1]);
    expect(seq('tail', 3)).toEqual([0.75, 0.5, 0.25, 0]);
    expect(seq('tail', 5)).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it('toggle(날개): 2박 올리고 3박 내림, 4·5박 유지', () => {
    expect(seq('wing', 2)).toEqual([0.25, 0.5, 0.75, 1]);
    expect(seq('wing', 3)).toEqual([0.75, 0.5, 0.25, 0]);
    expect(seq('wing', 4)).toEqual([0, 0, 0, 0]);
    expect(seq('wing', 6)).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it('bow2(머리): cueBeat 에 숙이고 다음 박에 돌아옴, 그 외 restP', () => {
    expect(seq('head', 36)).toEqual([0.25, 0.5, 0.75, 1]);
    expect(seq('head', 37)).toEqual([0.75, 0.5, 0.25, 0]);
    expect(seq('head', 35)).toEqual([0, 0, 0, 0]);
    expect(seq('head', 38)).toEqual([0, 0, 0, 0]);
  });

  it('beat 0 → restP, q=null → 박 끝(q3)', () => {
    const lv2 = makeMiniLevel();
    lv2.parts.find((p) => p.id === 'tail')!.restP = 1;
    expect(targetP(lv2, 'tail', 0, null)).toBe(1);
    expect(targetP(lv2, 'tail', 1, 0)).toBe(0.75); // 1 → 0
    expect(targetP(lv2, 'tail', 3, null)).toBe(1);
    expect(targetP(lv, 'jaw', 4, null)).toBe(0);
    expect(targetP(lv, 'body', 50, 2)).toBe(0);
  });

  it('roleOfActor', () => {
    expect(roleOfActor(lv, 'a')?.id).toBe('jaw');
    expect(roleOfActor(lv, 'zz')).toBeNull();
  });
});
