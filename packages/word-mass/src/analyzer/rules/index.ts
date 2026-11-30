/**
 * 분석 규칙 버전 등록부. 방은 참가 시점의 규칙 버전으로 고정되므로 옛 버전도 지우지 않는다.
 */
import type { RulesDef } from './types.ts';
import { WM_RULES_1 } from './wm-rules-1.ts';

export type { RulesDef } from './types.ts';

const RULES: Record<string, RulesDef> = {
  [WM_RULES_1.version]: WM_RULES_1,
};

export const LATEST_RULES_VERSION = WM_RULES_1.version;

export function listRulesVersions(): string[] {
  return Object.keys(RULES).sort();
}

/** 없는 버전이면 throw */
export function getRules(version: string): RulesDef {
  const r = RULES[version];
  if (!r) throw new Error(`알 수 없는 분석 규칙 버전: ${version}`);
  return r;
}
