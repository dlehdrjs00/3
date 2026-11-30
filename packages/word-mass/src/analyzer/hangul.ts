/**
 * 한글 유틸: 음절 분해·조합, 받침, 초성, 자모 단위 편집거리.
 * 순수 함수만 둔다(브라우저·서버 공용, Node 모듈 사용 금지).
 */

/** 초성 19자(호환 자모로 표기) */
export const CHO = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
] as const;

/** 중성 21자 */
export const JUNG = [
  'ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ',
  'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ',
] as const;

/** 종성 28자(0 = 받침 없음) */
export const JONG = [
  '', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ',
  'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
] as const;

const SBASE = 0xac00;
const SLAST = 0xd7a3;

export interface Syllable {
  cho: number;
  jung: number;
  jong: number;
}

/** 완성형 한글 음절 한 글자인가 */
export function isSyllable(ch: string): boolean {
  if (ch.length !== 1) return false;
  const c = ch.charCodeAt(0);
  return c >= SBASE && c <= SLAST;
}

/** 문자열 전체가 완성형 음절로만 되어 있는가(빈 문자열은 false) */
export function isAllSyllables(s: string): boolean {
  if (s.length === 0) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < SBASE || c > SLAST) return false;
  }
  return true;
}

export function decompose(ch: string): Syllable {
  if (!isSyllable(ch)) throw new Error(`한글 음절이 아님: ${ch}`);
  const o = ch.charCodeAt(0) - SBASE;
  return { cho: Math.floor(o / 588), jung: Math.floor((o % 588) / 28), jong: o % 28 };
}

export function compose(cho: number, jung: number, jong = 0): string {
  return String.fromCharCode(SBASE + cho * 588 + jung * 28 + jong);
}

export function choIndex(jamo: string): number {
  const i = (CHO as readonly string[]).indexOf(jamo);
  if (i < 0) throw new Error(`초성이 아님: ${jamo}`);
  return i;
}

export function jungIndex(jamo: string): number {
  const i = (JUNG as readonly string[]).indexOf(jamo);
  if (i < 0) throw new Error(`중성이 아님: ${jamo}`);
  return i;
}

export function jongIndex(jamo: string): number {
  const i = (JONG as readonly string[]).indexOf(jamo);
  if (i < 0) throw new Error(`종성이 아님: ${jamo}`);
  return i;
}

/** 음절의 받침(없으면 '') */
export function jongOf(ch: string): string {
  return JONG[decompose(ch).jong];
}

export function jungOf(ch: string): string {
  return JUNG[decompose(ch).jung];
}

export function choOf(ch: string): string {
  return CHO[decompose(ch).cho];
}

/** 받침이 있는가 */
export function hasBatchim(ch: string): boolean {
  return decompose(ch).jong !== 0;
}

/** 받침을 바꾼 음절('' 이면 받침 제거) */
export function withJong(ch: string, jamo: string): string {
  const s = decompose(ch);
  return compose(s.cho, s.jung, jongIndex(jamo));
}

/** 받침 없는 음절에 받침을 더한다(ㅆ, ㄴ, ㄹ, ㅂ 등). 이미 받침이 있으면 오류. */
export function addJong(ch: string, jamo: string): string {
  const s = decompose(ch);
  if (s.jong !== 0) throw new Error(`이미 받침이 있음: ${ch}+${jamo}`);
  return compose(s.cho, s.jung, jongIndex(jamo));
}

/** 중성을 바꾼 음절(받침 유지) */
export function withJung(ch: string, jamo: string): string {
  const s = decompose(ch);
  return compose(s.cho, jungIndex(jamo), s.jong);
}

/** 받침 제거 */
export function removeJong(ch: string): string {
  return withJong(ch, '');
}

export function lastChar(s: string): string {
  return s.slice(-1);
}

/** 마지막 글자를 바꾼 문자열 */
export function replaceLast(s: string, ch: string): string {
  return s.slice(0, -1) + ch;
}

/** 초성·중성만으로 음절 만들기(예: syl('ㅇ','ㅓ') = '어') */
export function syl(cho: string, jung: string, jong = ''): string {
  return compose(choIndex(cho), jungIndex(jung), jongIndex(jong));
}

/**
 * 조사·어미 음운 조건용 앞말 끝 분류.
 * 'vowel' = 받침 없음, 'rieul' = ㄹ 받침, 'cons' = 그 밖의 받침
 */
export type FinalClass = 'vowel' | 'rieul' | 'cons';

export function finalClass(s: string): FinalClass {
  const ch = lastChar(s);
  const j = jongOf(ch);
  if (j === '') return 'vowel';
  if (j === 'ㄹ') return 'rieul';
  return 'cons';
}

/** 초성 문자열(음절이 아닌 글자는 그대로 둔다). 예: '사랑해' → 'ㅅㄹㅎ' */
export function choseong(s: string): string {
  let out = '';
  for (const ch of s) out += isSyllable(ch) ? CHO[decompose(ch).cho] : ch;
  return out;
}

/** 자모 나열(음절은 초·중·(종)으로 펼침, 그 밖의 글자는 그대로) */
export function toJamo(s: string): string[] {
  const out: string[] = [];
  for (const ch of s) {
    if (isSyllable(ch)) {
      const d = decompose(ch);
      out.push(CHO[d.cho], JUNG[d.jung]);
      if (d.jong) out.push(JONG[d.jong]);
    } else {
      out.push(ch);
    }
  }
  return out;
}

/** 자모 단위 편집거리(레벤슈타인). limit를 넘으면 limit+1을 돌려 일찍 멈춘다. */
export function jamoEditDistance(a: string | string[], b: string | string[], limit = Infinity): number {
  const x = typeof a === 'string' ? toJamo(a) : a;
  const y = typeof b === 'string' ? toJamo(b) : b;
  if (Math.abs(x.length - y.length) > limit) return limit + 1;
  let prev = new Array<number>(y.length + 1);
  let cur = new Array<number>(y.length + 1);
  for (let j = 0; j <= y.length; j++) prev[j] = j;
  for (let i = 1; i <= x.length; i++) {
    cur[0] = i;
    let rowMin = cur[0];
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > limit) return limit + 1;
    const t = prev;
    prev = cur;
    cur = t;
  }
  return prev[y.length];
}

/** 양성 모음(ㅏ, ㅗ 계열)인가 — 어/아 선택용 */
export function isBrightVowel(jung: string): boolean {
  return jung === 'ㅏ' || jung === 'ㅗ' || jung === 'ㅑ' || jung === 'ㅘ';
}
