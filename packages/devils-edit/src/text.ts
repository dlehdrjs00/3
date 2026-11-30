/**
 * 자유 줄·닉네임 텍스트 검증 (클라이언트와 서버가 같은 함수를 쓴다 → "양 끝에서 같은 길이")
 *
 * 규칙
 *  1. NFC 정규화 (분해형 한글 자모도 조합형과 같은 결과)
 *  2. 앞뒤 공백 제거
 *  3. 줄바꿈(\n, \r, U+2028, U+2029, U+0085) 거절
 *  4. 숨은 제어문자 거절: 일반 범주 Cc, Cf(단, 이모지 ZWJ 결합은 허용), Co(사용자 정의 영역),
 *     그리고 보이지 않는 채움 문자(한글 채움 U+115F, U+1160, U+3164, U+FFA0, 점자 빈칸 U+2800)
 *  5. 길이는 Intl.Segmenter 'grapheme' 기준 사용자 인식 글자 수 (공백·부호 포함)
 *  6. 빈 줄(공백만) 거절
 */

import { FREE_LINE_MAX } from './config';

export type TextError = 'empty' | 'too-long' | 'newline' | 'control-char';

export type TextCheck =
  | { ok: true; text: string; length: number }
  | { ok: false; error: TextError; length: number; text: string };

const segmenter: Intl.Segmenter | null =
  typeof Intl !== 'undefined' && typeof (Intl as any).Segmenter === 'function'
    ? new Intl.Segmenter('ko', { granularity: 'grapheme' })
    : null;

const NEWLINE_RE = /[\n\r\u{2028}\u{2029}\u{85}\u{B}\u{C}]/u;
/** 숨은 제어문자 후보 (ZWJ는 별도 처리) */
const HIDDEN_RE = /[\p{Cc}\p{Co}\u{115F}\u{1160}\u{3164}\u{FFA0}\u{2800}]/u;
const FORMAT_RE = /\p{Cf}/gu;
const PICTO_RE = /\p{Extended_Pictographic}/u;

export function normalizeText(raw: string): string {
  return String(raw ?? '').normalize('NFC');
}

/** 사용자 인식 글자 수 (입력은 NFC로 정규화된 것으로 간주하지 않고 내부에서 정규화한다) */
export function graphemeLength(s: string): number {
  const n = normalizeText(s);
  if (segmenter) {
    let c = 0;
    for (const _ of segmenter.segment(n)) c++;
    return c;
  }
  // Segmenter가 없는 아주 오래된 환경용 근사치 (코드포인트 수)
  return Array.from(n).length;
}

/** 이모지 ZWJ 결합(앞뒤가 그림 문자)만 허용하고 나머지 Cf는 숨은 제어문자로 본다 */
function hasHiddenFormatChar(s: string): boolean {
  const cps = Array.from(s);
  for (let i = 0; i < cps.length; i++) {
    const ch = cps[i]!;
    FORMAT_RE.lastIndex = 0;
    if (!FORMAT_RE.test(ch)) continue;
    if (ch === '\u{200D}') {
      // 앞 글자(변형 선택자 U+FE0F는 건너뜀)와 뒤 글자가 그림 문자면 허용
      let j = i - 1;
      while (j >= 0 && (cps[j] === '\u{FE0F}' || /\p{Emoji_Modifier}/u.test(cps[j]!))) j--;
      const prev = j >= 0 ? cps[j]! : '';
      const next = i + 1 < cps.length ? cps[i + 1]! : '';
      if (PICTO_RE.test(prev) && PICTO_RE.test(next)) continue;
    }
    return true;
  }
  return false;
}

/** 공통 텍스트 검사기 */
export function checkText(raw: string, max: number): TextCheck {
  const nfc = normalizeText(raw);
  if (NEWLINE_RE.test(nfc)) return { ok: false, error: 'newline', length: graphemeLength(nfc), text: nfc };
  if (HIDDEN_RE.test(nfc) || hasHiddenFormatChar(nfc)) {
    return { ok: false, error: 'control-char', length: graphemeLength(nfc), text: nfc };
  }
  const text = nfc.trim();
  const length = graphemeLength(text);
  if (length === 0) return { ok: false, error: 'empty', length, text };
  if (length > max) return { ok: false, error: 'too-long', length, text };
  return { ok: true, text, length };
}

/** 자유 줄 검사 (15자) */
export function checkFreeLine(raw: string): TextCheck {
  return checkText(raw, FREE_LINE_MAX);
}

export const TEXT_ERROR_MESSAGES: Record<TextError, string> = {
  empty: '빈 줄은 보낼 수 없어요.',
  'too-long': `자유 줄은 공백·부호 포함 ${FREE_LINE_MAX}자까지예요.`,
  newline: '줄바꿈은 넣을 수 없어요.',
  'control-char': '보이지 않는 제어문자가 들어 있어요.',
};
