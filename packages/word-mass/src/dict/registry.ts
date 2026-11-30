/**
 * 사전 버전 등록부. 방은 참가 시점의 사전 버전으로 고정되므로 옛 버전도 지우지 않는다.
 *
 * - wm-dict-1: 1단계 핵심 어휘 + 2단계 확장, 카드·연습·무료 정책
 * - wm-dict-1.1: wm-dict-1 + 이동 표제어 4개(버전 고정 시연, dict/v1_1)
 *
 * 새 방은 CURRENT_DICT_VERSION 으로 만든다. 이미 만든 방은 자기 버전을 계속 쓴다(getCompiledDict(room.dictVersion)).
 */
import type { CompiledDict, DictDef } from '../contracts.ts';
import { compileDict } from '../analyzer/compile.ts';
import { DICT_V1 } from './v1/index.ts';
import { DICT_V1_1 } from './v1_1/index.ts';

const DEFS: Record<string, DictDef> = {
  [DICT_V1.version]: DICT_V1,
  [DICT_V1_1.version]: DICT_V1_1,
};

/** 새 방에 쓰는 버전 */
export const CURRENT_DICT_VERSION: string = DICT_V1_1.version;

export function listDictVersions(): string[] {
  return Object.keys(DEFS).sort();
}

/** 없으면 throw */
export function getDictDef(version: string): DictDef {
  const d = DEFS[version];
  if (!d) throw new Error(`알 수 없는 사전 버전: ${version}`);
  return d;
}

const cache = new Map<string, CompiledDict>();

/** 컴파일 결과 캐시(같은 버전은 한 번만 컴파일) */
export function getCompiledDict(version: string): CompiledDict {
  const hit = cache.get(version);
  if (hit) return hit;
  const compiled = compileDict(getDictDef(version));
  cache.set(version, compiled);
  return compiled;
}
