/**
 * 결정적 난수 (시드 → 같은 결과). 서버와 시뮬레이션이 같은 함수를 쓴다.
 * Math.random()을 규칙 엔진 안에서 쓰지 않는다.
 */

/** 문자열 → 32비트 해시 (cyrb53 축약) */
export function hashString(str: string): number {
  let h1 = 0xdeadbeef ^ 0,
    h2 = 0x41c6ce57 ^ 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0) ^ (h1 >>> 0);
}

/** mulberry32 PRNG */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** (시드, 목적 라벨) → 독립 난수열. 예: rngFor(seed, `round:${i}:variant`) */
export function rngFor(seed: string, label: string): () => number {
  return mulberry32(hashString(`${seed}|${label}`));
}

export function pickIndex(rand: () => number, n: number): number {
  if (n <= 0) throw new Error('pickIndex: empty');
  return Math.min(n - 1, Math.floor(rand() * n));
}

export function pick<T>(rand: () => number, arr: readonly T[]): T {
  return arr[pickIndex(rand, arr.length)]!;
}

export function shuffle<T>(rand: () => number, arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = pickIndex(rand, i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
