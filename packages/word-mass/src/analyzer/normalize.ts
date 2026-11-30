/**
 * 3.2 정규화(→ canonical)와 3.3 문자 부류 판정.
 * NFKC는 쓰지 않는다(호환 자모가 반쯤 조합되는 우회 경로가 생김).
 */
import { MAX_TEXT_LEN } from '../contracts.ts';

export type Notice = 'NFC_COMPOSED' | 'INVISIBLE_REMOVED' | 'WHITESPACE_COLLAPSED';

/**
 * 제거하는 보이지 않는 문자(명세 목록 그대로):
 * U+200B–200F, U+202A–202E, U+2060–2064, U+2066–2069, U+FEFF, U+00AD, U+034F, U+180E,
 * U+FE00–FE0F, U+E0000–E007F, 한글 채움 문자 U+115F, U+1160, U+3164, U+FFA0
 */
export const INVISIBLE_RE =
  /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u00AD\u034F\u180E\uFE00-\uFE0F\u{E0000}-\u{E007F}\u115F\u1160\u3164\uFFA0]/gu;

const WHITESPACE_RUN_RE = /\s+/gu;

export interface NormalizeResult {
  canonical: string;
  notices: Notice[];
}

/**
 * 정규화 순서: NFC → 보이지 않는 문자 제거 → (제거로 이어 붙은 분해형 자모를 위해) NFC 한 번 더 → 공백 정리.
 * 두 번째 NFC는 결과가 다시 정규화해도 바뀌지 않게(멱등) 하기 위함이다.
 */
export function normalizeText(input: string): NormalizeResult {
  const notices: Notice[] = [];
  const nfc1 = input.normalize('NFC');
  let nfcChanged = nfc1 !== input;
  const removed = nfc1.replace(INVISIBLE_RE, '');
  const invisibleChanged = removed !== nfc1;
  const nfc2 = removed.normalize('NFC');
  if (nfc2 !== removed) nfcChanged = true;
  const collapsed = nfc2.replace(WHITESPACE_RUN_RE, ' ').trim();
  const wsChanged = collapsed !== nfc2;
  if (nfcChanged) notices.push('NFC_COMPOSED');
  if (invisibleChanged) notices.push('INVISIBLE_REMOVED');
  if (wsChanged) notices.push('WHITESPACE_COLLAPSED');
  return { canonical: collapsed, notices };
}

export function isTooLong(canonical: string): boolean {
  return canonical.length > MAX_TEXT_LEN;
}

// ---------------------------------------------------------------------------
// 3.3 문자 부류
// ---------------------------------------------------------------------------

export type CharClass =
  | 'hangul' // 완성형 음절 U+AC00–D7A3
  | 'space' // 정규화 뒤 공백(U+0020)
  | 'digit' // 0-9
  | 'punct' // 경계 문장부호 . , ? ! ~ …
  | 'quote' // 어절 안에서 투명한 부호 ' " ‘ ’ “ ” ( )
  | 'colon' // ':' (숫자 사이에서만 시각의 일부, 그 밖에는 기호)
  | 'jamo' // 낱자모(조합용·호환·반각)
  | 'foreign' // 로마자·키릴·한자·가나·전각 영문 등 다른 문자
  | 'emoji' // 이모지·그 밖의 기호
  | 'control'; // 제어·서식 문자 등 허용되지 않는 문자

/** 경계 문장부호(무료 punct) */
export const BOUNDARY_PUNCT = new Set(['.', ',', '?', '!', '~', '…']);
/** 투명 부호(무료 punct, 어절 안에서 건너뜀) */
export const TRANSPARENT_PUNCT = new Set(["'", '"', '‘', '’', '“', '”', '(', ')']);

const LETTER_RE = /\p{L}/u;
const NUMBER_RE = /\p{N}/u;
const CONTROL_RE = /[\p{Cc}\p{Cf}\p{Cs}]/u;

export function isJamoCodePoint(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x11ff) ||
    (cp >= 0xa960 && cp <= 0xa97f) ||
    (cp >= 0xd7b0 && cp <= 0xd7ff) ||
    (cp >= 0x3131 && cp <= 0x318e) ||
    (cp >= 0xffa0 && cp <= 0xffdc)
  );
}

/** 코드 포인트 한 개(문자열)의 부류 */
export function charClass(ch: string): CharClass {
  const cp = ch.codePointAt(0) as number;
  if (cp >= 0xac00 && cp <= 0xd7a3) return 'hangul';
  if (ch === ' ') return 'space';
  if (cp >= 0x30 && cp <= 0x39) return 'digit';
  if (BOUNDARY_PUNCT.has(ch)) return 'punct';
  if (TRANSPARENT_PUNCT.has(ch)) return 'quote';
  if (ch === ':') return 'colon';
  if (isJamoCodePoint(cp)) return 'jamo';
  if (CONTROL_RE.test(ch)) return 'control';
  if (LETTER_RE.test(ch) || NUMBER_RE.test(ch)) return 'foreign';
  return 'emoji';
}
