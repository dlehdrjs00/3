/**
 * 해법 회귀 (SPEC "무대 검증기는 저장된 해법을 헤드리스로 재생한다", D1·D4 보조)
 * SOLUTIONS 전부를 판정 시뮬레이션으로 끝까지 돌려 expect(pass/fail) 와 expectFailReasons 포함 여부를 확인한다.
 * scripts/verify.ts 와 같은 기준을 vitest 안에서도 지킨다.
 */
import { describe, expect, it } from 'vitest';
import { checkLevel, simulate } from '../src/core/index';
import { LEVELS, SOLUTIONS, getLevel } from '../src/levels/index';

describe('해법 회귀 — 저장된 해법·대조군의 기대(통과/실패)와 실패 사유', () => {
  it('해법 목록: 종합 무대 독립 해법 2개(main-A·main-B)와 레벨마다 통과 해법 1개 이상, id 중복 없음', () => {
    const ids = SOLUTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    // 4단계: 잠금 전 걸쇠 유지 대조군(main-early-double-yawn·main-flap-wing, 둘 다 통과·+4 누적) 추가로 22개 = 통과 11 · 실패 11 (npm run verify 와 같은 수)
    expect(SOLUTIONS.length).toBe(22);
    expect(SOLUTIONS.filter((s) => s.expect === 'pass').length).toBe(11);
    expect(ids).toEqual(expect.arrayContaining(['main-early-double-yawn', 'main-flap-wing']));
    expect(SOLUTIONS.find((s) => s.id === 'main-A')?.expect).toBe('pass');
    expect(SOLUTIONS.find((s) => s.id === 'main-B')?.expect).toBe('pass');
    for (const lv of LEVELS) {
      expect(SOLUTIONS.some((s) => s.levelId === lv.id && s.expect === 'pass'), lv.id).toBe(true);
      expect(checkLevel(lv), lv.id).toEqual([]);
    }
    for (const s of SOLUTIONS) {
      expect(s.plan.levelId).toBe(s.levelId);
      if (s.expect === 'fail') expect(s.expectFailReasons?.length ?? 0, s.id).toBeGreaterThan(0);
    }
  });

  for (const sol of SOLUTIONS) {
    const label =
      sol.expect === 'pass' ? '통과' : `실패(${(sol.expectFailReasons ?? []).join('·')} 포함)`;
    it(`해법 ${sol.id} '${sol.name}' → ${label}`, () => {
      const level = getLevel(sol.levelId);
      const r = simulate(level, sol.plan);
      const reasons = [...new Set(r.outcome.failures.map((f) => f.reason))];
      const seen = `관측 success=${r.outcome.success} 사유=[${reasons.join(',')}] 의심=${r.outcome.suspicionFinal}`;
      expect(r.states.length, seen).toBe(level.totalBeats + 1);
      if (sol.expect === 'pass') {
        expect(r.outcome.success, seen).toBe(true);
        expect(r.outcome.failures, seen).toEqual([]);
        expect(r.outcome.suspicionFinal, seen).toBeLessThan(level.suspicionLimit);
        for (const a of level.actors) if (a.deadlineBeat != null) expect(r.outcome.boarded[a.id], `${seen} ${a.id}`).toBe(true);
        if (level.bow) expect(r.outcome.bowCount, seen).toBe(1);
      } else {
        expect(r.outcome.success, seen).toBe(false);
        for (const want of sol.expectFailReasons ?? []) expect(reasons, seen).toContain(want);
      }
    });
  }
});
