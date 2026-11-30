/**
 * 결정적 삼각함수 (R-1.4).
 *
 * Math.sin/Math.cos 는 JS 엔진마다 마지막 비트가 다를 수 있으므로 쓰지 않는다.
 * 범위 축소(도 단위, % 와 floor 는 IEEE 정확 연산) 뒤 |x| ≤ π/4 에서 테일러 다항식을
 * 호너 형태의 사칙연산으로만 계산한다. 오차 ≤ 1e-15 수준(계약 요구 ≤ 1e-12).
 */

const DEG2RAD = Math.PI / 180;

// 테일러 계수 (나눗셈은 IEEE 정확 반올림이므로 엔진 간 동일)
const S3 = -1 / 6;
const S5 = 1 / 120;
const S7 = -1 / 5040;
const S9 = 1 / 362880;
const S11 = -1 / 39916800;
const S13 = 1 / 6227020800;
const S15 = -1 / 1307674368000;
const S17 = 1 / 355687428096000;

const C2 = -1 / 2;
const C4 = 1 / 24;
const C6 = -1 / 720;
const C8 = 1 / 40320;
const C10 = -1 / 3628800;
const C12 = 1 / 479001600;
const C14 = -1 / 87178291200;
const C16 = 1 / 20922789888000;

/** |x| ≤ π/4 (라디안) */
function sinPoly(x: number): number {
  const x2 = x * x;
  return (
    x *
    (1 +
      x2 *
        (S3 +
          x2 *
            (S5 +
              x2 *
                (S7 + x2 * (S9 + x2 * (S11 + x2 * (S13 + x2 * (S15 + x2 * S17))))))))
  );
}

/** |x| ≤ π/4 (라디안) */
function cosPoly(x: number): number {
  const x2 = x * x;
  return (
    1 +
    x2 *
      (C2 +
        x2 * (C4 + x2 * (C6 + x2 * (C8 + x2 * (C10 + x2 * (C12 + x2 * (C14 + x2 * C16)))))))
  );
}

/** 도 → (사분면 k∈0..3, 축소 라디안 x∈[-π/4, π/4)) */
function reduce(deg: number): { k: number; x: number } {
  let d = deg % 360; // (-360, 360), 정확
  if (d < 0) d += 360; // [0, 360]
  const k = Math.floor((d + 45) / 90); // 0..4
  const r = d - k * 90; // [-45, 45)
  return { k: k & 3, x: r * DEG2RAD };
}

/** sin(deg°) — 사칙연산만 사용 */
export function dsin(deg: number): number {
  if (!Number.isFinite(deg)) return NaN;
  const { k, x } = reduce(deg);
  let v: number;
  switch (k) {
    case 0:
      v = sinPoly(x);
      break;
    case 1:
      v = cosPoly(x);
      break;
    case 2:
      v = -sinPoly(x);
      break;
    default:
      v = -cosPoly(x);
      break;
  }
  return v + 0; // -0 → 0
}

/** cos(deg°) — 사칙연산만 사용 */
export function dcos(deg: number): number {
  if (!Number.isFinite(deg)) return NaN;
  const { k, x } = reduce(deg);
  let v: number;
  switch (k) {
    case 0:
      v = cosPoly(x);
      break;
    case 1:
      v = -sinPoly(x);
      break;
    case 2:
      v = -cosPoly(x);
      break;
    default:
      v = sinPoly(x);
      break;
  }
  return v + 0;
}
