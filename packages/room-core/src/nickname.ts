/**
 * 닉네임 공통 규칙: NFC 정규화 → 앞뒤 공백 제거 → 1~NICKNAME_MAX_GRAPHEMES 글자(사용자 인식 글자 = grapheme).
 * 줄바꿈·제어문자(Cc), 서식 문자(Cf: 너비 없는 공백·방향 제어 등), 줄/문단 구분자(Zl, Zp),
 * 짝 없는 서로게이트(Cs)는 거절한다. 한글 채움 문자만으로 된 "보이지 않는 닉네임"도 거절한다.
 */
import { NICKNAME_MAX_GRAPHEMES } from './contract';

const FORBIDDEN_RE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}\p{Cn}]/u;
/** 기본 무시 문자(변형 선택자·CGJ 등). 그림 문자 바로 뒤의 VS16(U+FE0F)만 허용 */
const IGNORABLE_RE = /\p{Default_Ignorable_Code_Point}/u;
const PICTO_RE = /\p{Extended_Pictographic}/u;
const VS16 = '\u{FE0F}';
/** 한 글자(grapheme)에 허용하는 코드 포인트 상한: 일반 8, 이모지 12 */
const MAX_CPS_PLAIN = 8;
const MAX_CPS_EMOJI = 12;
/** 눈에 보이지 않는 글자(공백 + 한글 채움 문자) */
const INVISIBLE_RE = /[\s\u{115F}\u{1160}\u{3164}\u{FFA0}]/gu;
/** 한 글자에 결합 문자를 수백 개 붙이는 공격을 막기 위한 UTF-16 길이 상한 */
const MAX_CODE_UNITS = NICKNAME_MAX_GRAPHEMES * 8;

const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });

export function countGraphemes(text: string): number {
  let n = 0;
  for (const _ of segmenter.segment(text)) n++;
  return n;
}

export type NicknameCheck = { ok: true; nickname: string } | { ok: false; message: string };

export function normalizeNickname(raw: unknown): NicknameCheck {
  if (typeof raw !== 'string') return { ok: false, message: '닉네임을 입력해 주세요.' };
  if (raw.length > MAX_CODE_UNITS * 4) return { ok: false, message: `닉네임은 ${NICKNAME_MAX_GRAPHEMES}글자까지예요.` };
  const nickname = raw.normalize('NFC').trim();
  if (FORBIDDEN_RE.test(nickname)) {
    return { ok: false, message: '닉네임에 줄바꿈이나 보이지 않는 제어 문자를 쓸 수 없어요.' };
  }
  const cps = Array.from(nickname);
  for (let i = 0; i < cps.length; i++) {
    const ch = cps[i]!;
    if (!IGNORABLE_RE.test(ch)) continue;
    if (ch === VS16 && i > 0 && PICTO_RE.test(cps[i - 1]!)) continue;
    if (/[\s\u{115F}\u{1160}\u{3164}\u{FFA0}]/u.test(ch)) continue; // 한글 채움 문자는 아래 "보이지 않는 닉네임" 검사에서 처리
    return { ok: false, message: '닉네임에 줄바꿈이나 보이지 않는 제어 문자를 쓸 수 없어요.' };
  }
  for (const seg of segmenter.segment(nickname)) {
    const n = Array.from(seg.segment);
    if (n.length > (n.some((c) => PICTO_RE.test(c)) ? MAX_CPS_EMOJI : MAX_CPS_PLAIN)) {
      return { ok: false, message: '닉네임에 글자를 비정상적으로 겹쳐 쓸 수 없어요.' };
    }
  }
  if (nickname.replace(INVISIBLE_RE, '').length === 0) return { ok: false, message: '닉네임을 입력해 주세요.' };
  if (nickname.length > MAX_CODE_UNITS || countGraphemes(nickname) > NICKNAME_MAX_GRAPHEMES) {
    return { ok: false, message: `닉네임은 ${NICKNAME_MAX_GRAPHEMES}글자까지예요.` };
  }
  return { ok: true, nickname };
}
