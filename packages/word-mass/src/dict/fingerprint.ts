/**
 * 사전 내용 지문. 같은 버전 이름인데 화면 번들과 서버의 사전 내용이 다르면(배포 중 남은 옛 번들, 개발 중 옛 dist)
 * 클라이언트가 알아채고 새로 고침을 안내할 수 있게 한다.
 *
 * - 입력: 사전 정의 전체(DictDef, rulesVersion 포함)를 키 정렬한 JSON.
 * - 해시: FNV-1a 32비트 두 줄(서로 다른 시작값) → 16자 16진수. 보안 용도가 아니며,
 *   비보안 http LAN 주소의 브라우저에서도 동작해야 하므로 crypto.subtle을 쓰지 않는다.
 * - 분석기 코드 자체의 변경은 담지 않는다(그것은 rulesVersion으로 구분한다).
 */
import type { DictDef } from '../contracts.ts';

function stable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stable(obj[k])).join(',') + '}';
}

function fnv1a(text: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const cache = new WeakMap<object, string>();

/** 사전 정의의 내용 지문(16자 16진수). 같은 정의 객체는 한 번만 계산한다. */
export function dictFingerprint(def: DictDef): string {
  const hit = cache.get(def);
  if (hit) return hit;
  const text = stable(def);
  const out =
    fnv1a(text, 0x811c9dc5).toString(16).padStart(8, '0') + fnv1a(text, 0x9747b28c).toString(16).padStart(8, '0');
  cache.set(def, out);
  return out;
}
