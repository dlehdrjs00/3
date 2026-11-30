/**
 * 닉네임 공통 규칙: NFC 정규화 → 앞뒤 공백 제거 → 1~NICKNAME_MAX_GRAPHEMES 글자(사용자 인식 글자 = grapheme).
 * 줄바꿈·제어문자(Cc), 서식 문자(Cf: 너비 없는 공백·방향 제어 등), 줄/문단 구분자(Zl, Zp),
 * 짝 없는 서로게이트(Cs)는 거절한다. 한글 채움 문자만으로 된 "보이지 않는 닉네임"도 거절한다.
 */
import { NICKNAME_MAX_GRAPHEMES } from './contract';

const FORBIDDEN_RE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u;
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
  if (nickname.replace(INVISIBLE_RE, '').length === 0) return { ok: false, message: '닉네임을 입력해 주세요.' };
  if (nickname.length > MAX_CODE_UNITS || countGraphemes(nickname) > NICKNAME_MAX_GRAPHEMES) {
    return { ok: false, message: `닉네임은 ${NICKNAME_MAX_GRAPHEMES}글자까지예요.` };
  }
  return { ok: true, nickname };
}
