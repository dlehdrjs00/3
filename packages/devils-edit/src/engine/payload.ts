/**
 * 명령 payload 형식 검사 (엔진 내부 보조 — 소유: 엔진 작업자)
 *
 * 원칙: 형식은 엄격하게 본다.
 *  - payload는 일반 객체여야 하고, 명령마다 정해진 키만 허용한다(모르는 키가 섞이면 bad-payload).
 *  - 내용이 없는 명령(start·nextRound·forfeit·rematch)은 `{}`(또는 payload 생략 = undefined/null)만 허용한다.
 */
import type { LineInput } from '../types';

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function hasOwn(o: object, k: string): boolean {
  return Object.prototype.hasOwnProperty.call(o, k);
}

/** 허용 키 외의 키가 없는가 */
export function onlyKeys(o: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(o).every((k) => allowed.includes(k));
}

/** 내용 없는 명령의 payload: undefined·null·{} 만 허용 */
export function isEmptyPayload(p: unknown): boolean {
  return p === undefined || p === null || (isPlainObject(p) && Object.keys(p).length === 0);
}

/** 정확히 keys만 가진 일반 객체면 그대로 돌려주고, 아니면 null */
export function readObject<K extends string>(p: unknown, keys: readonly K[]): Record<K, unknown> | null {
  if (!isPlainObject(p) || !onlyKeys(p, keys)) return null;
  for (const k of keys) if (!hasOwn(p, k)) return null;
  return p as Record<K, unknown>;
}

/** 한 줄 입력의 겉모양 검사 (내용 검증 — 길이·질문 소유·순서 — 은 rules.evaluateBundle이 한다) */
export function isLineInputShape(v: unknown): v is LineInput {
  if (!isPlainObject(v)) return false;
  switch (v.kind) {
    case 'answer':
      return onlyKeys(v, ['kind']);
    case 'question':
      return onlyKeys(v, ['kind', 'questionId']) && typeof v.questionId === 'string';
    case 'free':
      return onlyKeys(v, ['kind', 'text']) && typeof v.text === 'string';
    default:
      return false;
  }
}
