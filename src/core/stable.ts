/**
 * 안정적 직렬화와 해시 (결정성 검사·저장용).
 */

/** 객체 키를 정렬한 JSON. undefined 속성은 생략(JSON 과 동일). */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(sortKeys);
  if (ArrayBuffer.isView(v)) return Array.from(v as unknown as ArrayLike<number>);
  const o = v as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(o).sort()) {
    const x = o[k];
    if (x === undefined) continue;
    out[k] = sortKeys(x);
  }
  return out;
}

/**
 * FNV-1a 64비트 상당: 서로 다른 오프셋 기저의 32비트 FNV-1a 두 개를 이어 16진수 16자리로 만든다.
 * (Math.imul 은 정확한 32비트 곱이므로 엔진 간 동일)
 */
export class Fnv64 {
  private h1 = 0x811c9dc5 | 0;
  private h2 = 0xcbf29ce4 | 0;
  updateByte(b: number): void {
    this.h1 = Math.imul(this.h1 ^ (b & 0xff), 0x01000193);
    this.h2 = Math.imul(this.h2 ^ (b & 0xff), 0x01000193) ^ (this.h1 >>> 15);
  }
  updateString(s: string): void {
    for (let k = 0; k < s.length; k++) {
      const c = s.charCodeAt(k);
      this.updateByte(c & 0xff);
      this.updateByte(c >>> 8);
    }
  }
  updateBytes(d: ArrayLike<number>): void {
    for (let k = 0; k < d.length; k++) this.updateByte(d[k]!);
  }
  hex(): string {
    return hex32(this.h2) + hex32(this.h1);
  }
}

function hex32(x: number): string {
  return (x >>> 0).toString(16).padStart(8, '0');
}

export function hashString(s: string): string {
  const h = new Fnv64();
  h.updateString(s);
  return h.hex();
}
