/**
 * 결정론적 심사 — 근거 사전(content/functions.ts)에 명시한 조합만 승인. [담당: 문장사전·심사 작업자]
 */
import type { JudgeInput, ReviewReport } from './contract.ts';

export function judgePaper(_input: JudgeInput): ReviewReport {
  throw new Error('judgePaper: 미구현 (문장사전·심사 작업자 담당)');
}
