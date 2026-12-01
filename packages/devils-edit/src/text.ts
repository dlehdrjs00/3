/**
 * 자유 줄·닉네임 텍스트 검증 (클라이언트와 서버가 같은 함수를 쓴다 → "양 끝에서 같은 길이")
 *
 * 규칙
 *  1. NFC 정규화 (분해형 한글 자모도 조합형과 같은 결과)
 *  2. 앞뒤 공백: 자유 줄(checkFreeLine)은 **보존하고 길이에 포함**한다(브리프: 공백과 부호 포함 15자).
 *     닉네임 등 다른 입력(checkText 기본)은 지금처럼 앞뒤 공백을 잘라 낸 뒤 센다(서버 닉네임 규칙과 일치).
 *  3. 줄바꿈(\n, \r, U+2028, U+2029, U+0085) 거절
 *  4. 숨은 제어문자 거절: Cc·Co·Cs·Cn, Cf와 기본 무시 문자(변형 선택자·CGJ·한글 채움·제로폭 등 —
 *     이모지 ZWJ 결합과 그림 문자 뒤 VS16만 예외), 점자 빈칸 U+2800
 *  4-1. 한 글자 안 비정상 겹쳐 쓰기 거절(코드 포인트 상한, 한글 첫가끝 자모 중복)
 *  5. 길이는 Intl.Segmenter 'grapheme' 기준 사용자 인식 글자 수 (공백·부호 포함)
 *  6. 빈 줄(공백만) 거절 — 두 방식 모두 같은 판정
 */

import { FREE_LINE_MAX } from './config';

export type TextError = 'empty' | 'too-long' | 'newline' | 'control-char' | 'malformed';

export type TextCheck =
  | { ok: true; text: string; length: number }
  | { ok: false; error: TextError; length: number; text: string };

const segmenter: Intl.Segmenter | null =
  typeof Intl !== 'undefined' && typeof (Intl as any).Segmenter === 'function'
    ? new Intl.Segmenter('ko', { granularity: 'grapheme' })
    : null;

const NEWLINE_RE = /[\n\r\u{2028}\u{2029}\u{85}\u{B}\u{C}]/u;
/** 언제나 거절: 제어(Cc)·사용자 정의(Co)·짝 없는 대리 문자(Cs)·미할당(Cn)·점자 빈칸 */
const ALWAYS_BAD_RE = /[\p{Cc}\p{Co}\p{Cs}\p{Cn}\u{2800}]/u;
/** 보이지 않는 문자: 서식(Cf)과 기본 무시 문자(변형 선택자, CGJ, 한글 채움, 제로폭 등) — 이모지 결합만 예외 */
const IGNORABLE_RE = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
const PICTO_RE = /\p{Extended_Pictographic}/u;
const MODIFIER_RE = /\p{Emoji_Modifier}/u;
const KEYCAP_BASE_RE = /^[0-9#*]$/;
const ZWJ = '\u{200D}';
const VS16 = '\u{FE0F}';
const KEYCAP = '\u{20E3}';

/** 한글 첫가끝 자모 분류 (조합형 자모 겹쳐 쓰기 탐지용) */
function jamoKind(cp: number): 'L' | 'V' | 'T' | null {
  if ((cp >= 0x1100 && cp <= 0x115e) || (cp >= 0xa960 && cp <= 0xa97c)) return 'L';
  if ((cp >= 0x1161 && cp <= 0x11a7) || (cp >= 0xd7b0 && cp <= 0xd7c6)) return 'V';
  if ((cp >= 0x11a8 && cp <= 0x11ff) || (cp >= 0xd7cb && cp <= 0xd7fb)) return 'T';
  return null;
}

/** 한 글자(grapheme)에 허용하는 코드 포인트 상한: 일반 글자 8, 이모지 결합 12 */
const MAX_CPS_PLAIN = 8;
const MAX_CPS_EMOJI = 12;

export function normalizeText(raw: string): string {
  return String(raw ?? '').normalize('NFC');
}

function segments(n: string): string[] {
  if (segmenter) return Array.from(segmenter.segment(n), (x) => x.segment);
  // Segmenter가 없는 아주 오래된 환경용 근사치 (코드포인트 단위)
  return Array.from(n);
}

/** 사용자 인식 글자 수 (내부에서 NFC 정규화) */
export function graphemeLength(s: string): number {
  return segments(normalizeText(s)).length;
}

/**
 * 보이지 않는 문자 검사. 허용 예외:
 *  - ZWJ: 앞(변형 선택자·피부색 건너뜀)과 뒤가 그림 문자인 이모지 결합
 *  - VS16(U+FE0F): 그림 문자 또는 키캡 기호(0-9 # *) 바로 뒤
 */
function hasHiddenChar(s: string): boolean {
  const cps = Array.from(s);
  for (let i = 0; i < cps.length; i++) {
    const ch = cps[i]!;
    if (ALWAYS_BAD_RE.test(ch)) return true;
    if (!IGNORABLE_RE.test(ch)) continue;
    if (ch === ZWJ) {
      let j = i - 1;
      while (j >= 0 && (cps[j] === VS16 || MODIFIER_RE.test(cps[j]!))) j--;
      const prev = j >= 0 ? cps[j]! : '';
      const next = i + 1 < cps.length ? cps[i + 1]! : '';
      if (PICTO_RE.test(prev) && PICTO_RE.test(next)) continue;
    } else if (ch === VS16) {
      const prev = i > 0 ? cps[i - 1]! : '';
      if (PICTO_RE.test(prev) || (KEYCAP_BASE_RE.test(prev) && cps[i + 1] === KEYCAP)) continue;
    }
    return true;
  }
  return false;
}

/** 한 글자 안에 자모·결합 부호를 비정상적으로 겹쳐 쓴 경우 (예: 초성 30개 + 중성 1개가 1글자로 세어지는 우회) */
function hasMalformedCluster(n: string): boolean {
  for (const seg of segments(n)) {
    const cps = Array.from(seg);
    const max = cps.some((c) => PICTO_RE.test(c)) ? MAX_CPS_EMOJI : MAX_CPS_PLAIN;
    if (cps.length > max) return true;
    let L = 0,
      V = 0,
      T = 0;
    for (const c of cps) {
      const k = jamoKind(c.codePointAt(0)!);
      if (k === 'L') L++;
      else if (k === 'V') V++;
      else if (k === 'T') T++;
    }
    if (L > 1 || V > 2 || T > 2) return true;
  }
  return false;
}

export interface CheckTextOptions {
  /**
   * true: 앞뒤 공백을 잘라 내지 않고 그대로 보존하며 길이에 포함한다(자유 줄).
   * false(기본): 앞뒤 공백을 잘라 낸 뒤 센다(닉네임·고정 질문 검사).
   */
  preserveEdges?: boolean;
}

/** 공통 텍스트 검사기 */
export function checkText(raw: string, max: number, opts: CheckTextOptions = {}): TextCheck {
  const nfc = normalizeText(raw);
  if (NEWLINE_RE.test(nfc)) return { ok: false, error: 'newline', length: graphemeLength(nfc), text: nfc };
  if (hasHiddenChar(nfc)) return { ok: false, error: 'control-char', length: graphemeLength(nfc), text: nfc };
  if (hasMalformedCluster(nfc)) return { ok: false, error: 'malformed', length: graphemeLength(nfc), text: nfc };
  const text = opts.preserveEdges ? nfc : nfc.trim();
  const length = graphemeLength(text);
  // 공백만 있는 입력은 어느 방식이든 빈 줄
  if (nfc.trim().length === 0) return { ok: false, error: 'empty', length, text };
  if (length > max) return { ok: false, error: 'too-long', length, text };
  return { ok: true, text, length };
}

/**
 * 자유 줄 검사 (15자): NFC 정규화한 입력을 앞뒤 공백·부호까지 포함해 세고, 허용되면 앞뒤 공백을 포함해 그대로 보존한다.
 * 클라이언트 작성기(글자 수·전송 가능 여부)와 서버 엔진(submitTurn)이 이 함수 하나를 함께 쓴다.
 */
export function checkFreeLine(raw: string): TextCheck {
  return checkText(raw, FREE_LINE_MAX, { preserveEdges: true });
}

export const TEXT_ERROR_MESSAGES: Record<TextError, string> = {
  empty: '빈 줄은 보낼 수 없어요.',
  'too-long': `자유 줄은 공백·부호 포함 ${FREE_LINE_MAX}자까지예요.`,
  newline: '줄바꿈은 넣을 수 없어요.',
  'control-char': '보이지 않는 제어문자가 들어 있어요.',
  malformed: '한 글자에 자모나 기호를 비정상적으로 겹쳐 쓸 수 없어요.',
};
