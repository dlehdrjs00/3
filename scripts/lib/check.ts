/**
 * 단언 기록 — 실패해도 경로를 끝까지 밟아 보고, 실패 목록을 모은다. [담당: 리플레이 작업자]
 */
export interface CheckRecord {
  name: string;
  ok: boolean;
  detail?: string;
}

export class Checker {
  readonly records: CheckRecord[] = [];

  check(name: string, ok: boolean, detail?: string): boolean {
    const r: CheckRecord = { name, ok };
    if (detail !== undefined) r.detail = detail;
    this.records.push(r);
    return ok;
  }

  /** 키 순서와 무관하게 값이 같은가 */
  equal<T>(name: string, actual: T, expected: T): boolean {
    const a = canonicalJson(actual);
    const e = canonicalJson(expected);
    return this.check(name, a === e, a === e ? undefined : `실제 ${a} / 기대 ${e}`);
  }

  get failures(): CheckRecord[] {
    return this.records.filter((r) => !r.ok);
  }
}

/** 키를 정렬한 JSON (해시용 정규형) */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) out[k] = sortKeys((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}

/**
 * 문장이 과거형(-았다/-었다/-였다 … 받침 ㅆ + '다')으로 끝나는가. 지층·도록 사건 문장 시제 검사용.
 * 끝의 괄호 덧말(' (◆ 마름모)')과 마침표는 떼고 본다. '울린다'·'어둡다'·'…기'·'본다' 는 거짓.
 */
export function endsInPastTense(text: string): boolean {
  const s = text
    .trim()
    .replace(/\s*\([^()]*\)\s*$/u, '')
    .replace(/[.。]+$/u, '')
    .trim();
  const chars = [...s];
  if (chars.length < 2 || chars[chars.length - 1] !== '다') return false;
  const code = chars[chars.length - 2]!.codePointAt(0)! - 0xac00;
  if (code < 0 || code > 11171) return false;
  return code % 28 === 20; // 받침 ㅆ
}
