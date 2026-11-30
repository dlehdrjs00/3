/**
 * 분석기 공개 API(ARCHITECTURE 3.1). 순수 함수만 — 서버와 브라우저에서 같은 결과.
 */
import { LATEST_RULES_VERSION } from './rules/index.ts';

/** 이 분석기가 구현한 최신 규칙 버전 */
export const ANALYZER_RULES_VERSION: string = LATEST_RULES_VERSION;

export { compileDict, DictCompileError } from './compile.ts';
export { analyze } from './analyze.ts';
export { formOptions, freePalette, lexemeLabel, choicesFor } from './builder.ts';
export { normalizeText } from './normalize.ts';
export { listRulesVersions, getRules } from './rules/index.ts';
