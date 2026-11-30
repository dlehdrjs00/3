import { describe, expect, it } from 'vitest';
import { planIssues, simulate, type LevelData } from '../src/core/index';
import { makeMiniLevel, miniPlan } from './fixtures/miniLevel';

/** 종합 무대 크기로 늘린 소무대: 110박, 캐스터 ~11, 부위 5 */
function bigLevel(): LevelData {
  const lv = makeMiniLevel();
  lv.totalBeats = 110;
  lv.busBeat = 50;
  lv.bow = { partId: 'head', cueBeat: 105, windowStart: 103, windowEnd: 110, threshold: 0.85 };
  lv.cues[0]!.beats = [105];
  return lv;
}

function best(fn: () => void, n: number): number {
  let b = Infinity;
  for (let k = 0; k < n; k++) {
    const t = performance.now();
    fn();
    b = Math.min(b, performance.now() - t);
  }
  return b;
}

describe('성능 (느슨한 한도; 목표: 판정 1.5초, 구조 50ms)', () => {
  it('110박 판정 시뮬레이션 / 구조 시뮬레이션 / planIssues', () => {
    const lv = bigLevel();
    const plan = miniPlan();
    const ok = simulate(lv, plan);
    expect(ok.outcome.success).toBe(true);
    const judged = best(() => simulate(lv, plan), 3);
    const struct = best(() => simulate(lv, plan, { judge: false }), 5);
    const issues = best(() => planIssues(lv, plan), 5);
    console.log(
      `[perf] 110박 판정 ${judged.toFixed(1)}ms · 구조 ${struct.toFixed(1)}ms · planIssues ${issues.toFixed(1)}ms`,
    );
    expect(judged).toBeLessThan(4000);
    expect(struct).toBeLessThan(250);
    expect(issues).toBeLessThan(250);
  });
});
