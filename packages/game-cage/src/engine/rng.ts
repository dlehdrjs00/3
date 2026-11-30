/**
 * 결정론 난수 — state.seed 로 만든 mulberry32 하나로 비밀 값을 한 번에 뽑는다.
 * (엔진 안에서 Math.random / Date 금지)
 */
import type { Secrets } from '../contract.ts';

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

function pick<T>(rnd: () => number, list: readonly T[]): T {
  const i = Math.floor(rnd() * list.length);
  return list[Math.min(i, list.length - 1)] as T;
}

/** 피셔–예이츠 섞기 (복사본) */
function shuffle<T>(rnd: () => number, list: readonly T[]): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(Math.floor(rnd() * (i + 1)), i);
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

const MARKS = ['tri', 'cir', 'sq'] as const;
const LATCHES = ['1', '2', '3'] as const;
const PATTERNS = ['star', 'diamond', 'cross'] as const;

/** 시드 하나로 모든 비밀을 한 번에 뽑는다 */
export function drawSecrets(seed: number): Secrets {
  const rnd = mulberry32(seed);
  const mark = pick(rnd, MARKS);
  const latch = pick(rnd, LATCHES);
  const pattern = pick(rnd, PATTERNS);
  const perm = shuffle(rnd, PATTERNS);
  return {
    mark,
    latch,
    pattern,
    posts: { east: perm[0]!, west: perm[1]!, north: perm[2]! },
  };
}
