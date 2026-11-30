/**
 * 초대 코드 발급.
 * 혼동하기 쉬운 문자(0/O, 1/I/L)를 뺀 대문자·숫자 6자. 게임별 네임스페이스 안에서 유일하다.
 * 균등 분포를 위해 거절 표본추출(rejection sampling)을 쓴다.
 */

/** 기본 알파벳: 0, 1, I, L, O 제외 (31자) */
export const DEFAULT_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export type RandomBytes = (size: number) => Uint8Array;

/** 알파벳 검증: 2자 이상 256자 이하, 중복 없음, 대문자·숫자만 */
export function assertValidAlphabet(alphabet: string): void {
  if (alphabet.length < 2 || alphabet.length > 256) {
    throw new Error('코드 알파벳은 2~256자여야 합니다');
  }
  if (new Set(alphabet).size !== alphabet.length) {
    throw new Error('코드 알파벳에 중복 문자가 있습니다');
  }
  if (!/^[A-Z0-9]+$/.test(alphabet)) {
    throw new Error('코드 알파벳은 대문자와 숫자만 쓸 수 있습니다');
  }
}

/** 무작위 코드 하나 생성(균등 분포) */
export function generateCode(random: RandomBytes, alphabet: string = DEFAULT_CODE_ALPHABET, length = CODE_LENGTH): string {
  const n = alphabet.length;
  // 256을 n으로 나눈 나머지 구간은 버려야 편향이 없다
  const limit = 256 - (256 % n);
  let out = '';
  while (out.length < length) {
    const bytes = random(length * 2);
    for (let i = 0; i < bytes.length && out.length < length; i++) {
      const b = bytes[i];
      if (b < limit) out += alphabet[b % n];
    }
  }
  return out;
}

/**
 * 사용자가 입력한 코드를 정규화한다: 앞뒤 공백·중간 공백·하이픈 제거, 대문자화.
 * 알파벳 밖의 문자가 있거나 길이가 다르면 null.
 */
export function normalizeCode(input: unknown, alphabet: string = DEFAULT_CODE_ALPHABET, length = CODE_LENGTH): string | null {
  if (typeof input !== 'string' || input.length > 64) return null;
  const s = input.replace(/[\s-]+/g, '').toUpperCase();
  if (s.length !== length) return null;
  for (const ch of s) {
    if (!alphabet.includes(ch)) return null;
  }
  return s;
}
