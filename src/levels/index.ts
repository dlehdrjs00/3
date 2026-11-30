/**
 * 레벨·해법 목록 (ARCHITECTURE.md): LEVELS 는 order 순 — 리허설 1, 리허설 2, 종합 무대.
 */
import type { LevelData, SolutionSpec } from '../core/types';
import { REHEARSAL1 } from './rehearsal1';
import { REHEARSAL2 } from './rehearsal2';
import { MAIN_LEVEL } from './main';
import { SOLUTIONS as ALL_SOLUTIONS } from './solutions';

export const LEVELS: LevelData[] = [REHEARSAL1, REHEARSAL2, MAIN_LEVEL].sort((a, b) => a.order - b.order);

export function getLevel(id: string): LevelData {
  const lv = LEVELS.find((l) => l.id === id);
  if (!lv) throw new Error(`알 수 없는 레벨: ${id}`);
  return lv;
}

export const SOLUTIONS: SolutionSpec[] = ALL_SOLUTIONS;
export { SOLUTION_PROBES, type SolutionProbe } from './solutions';
