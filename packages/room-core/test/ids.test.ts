import { describe, expect, it } from 'vitest';
import {
  ROOM_CODE_ALPHABET,
  generateReconnectKey,
  generateRoomCode,
  generateRoomId,
  generateSeatId,
  hashKey,
  normalizeRoomCode,
  verifyKey,
} from '../src/ids';
import { countGraphemes, normalizeNickname } from '../src/nickname';

describe('ids', () => {
  it('방 코드는 헷갈리는 글자 없는 32자 알파벳에서 4자', () => {
    expect(ROOM_CODE_ALPHABET).toHaveLength(32);
    for (const ch of 'IO01') expect(ROOM_CODE_ALPHABET).not.toContain(ch);
    for (let i = 0; i < 500; i++) {
      const code = generateRoomCode();
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
    }
  });

  it('방 코드 입력은 대소문자·공백을 무시하고, 형식이 틀리면 null', () => {
    expect(normalizeRoomCode(' ab cd ')).toBe('ABCD');
    expect(normalizeRoomCode('a\u{3000}b\tc\nd')).toBe('ABCD');
    expect(normalizeRoomCode('abc')).toBeNull();
    expect(normalizeRoomCode('ABCDE')).toBeNull();
    expect(normalizeRoomCode('AB0D')).toBeNull(); // 0은 알파벳에 없음
    expect(normalizeRoomCode(1234)).toBeNull();
    expect(normalizeRoomCode(null)).toBeNull();
  });

  it('좌석 id는 s_ + 10자, 방 id는 r_ + 16자, 재접속 키는 base64url 32자', () => {
    expect(generateSeatId()).toMatch(/^s_[a-z2-7]{10}$/);
    expect(generateRoomId()).toMatch(/^r_[a-z2-7]{16}$/);
    const key = generateReconnectKey();
    expect(key).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(new Set(Array.from({ length: 200 }, () => generateReconnectKey())).size).toBe(200);
  });

  it('키는 sha256 해시로만 저장하고 상수 시간 비교로 확인', () => {
    const key = generateReconnectKey();
    const h = hashKey(key);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain(key);
    expect(verifyKey(key, h)).toBe(true);
    expect(verifyKey(key + 'x', h)).toBe(false);
    expect(verifyKey('', h)).toBe(false);
    expect(verifyKey(123, h)).toBe(false);
    expect(verifyKey(key, 'abcd')).toBe(false);
    expect(verifyKey(key, '')).toBe(false);
  });

  it('주입한 randomBytes를 쓴다(결정적)', () => {
    const zeros = (n: number) => new Uint8Array(n);
    expect(generateRoomCode(zeros)).toBe('AAAA');
    expect(generateSeatId(zeros)).toBe('s_aaaaaaaaaa');
    expect(() => generateRoomCode(() => new Uint8Array(1))).toThrow();
  });
});

describe('닉네임', () => {
  it('NFC 정규화·앞뒤 공백 제거', () => {
    const decomposed = '\u{1112}\u{1161}\u{11AB}\u{1100}\u{1173}\u{11AF}'; // 조합형 '한글'
    const r = normalizeNickname(`  ${decomposed}  `);
    expect(r).toEqual({ ok: true, nickname: '한글' });
  });

  it('1~12 글자(grapheme): 이모지·국기·피부색도 한 글자', () => {
    expect(normalizeNickname('가나다라마바사아자차카타').ok).toBe(true); // 12
    expect(normalizeNickname('가나다라마바사아자차카타파').ok).toBe(false); // 13
    const emoji12 = '👍🏽'.repeat(6) + '🇰🇷'.repeat(6);
    expect(countGraphemes(emoji12)).toBe(12);
    expect(normalizeNickname(emoji12).ok).toBe(true);
    expect(normalizeNickname('a').ok).toBe(true);
  });

  it('빈 값·공백만·보이지 않는 글자만은 거절', () => {
    for (const bad of ['', '   ', '\u{3000}', '\u{3164}\u{3164}', undefined, null, 42]) {
      expect(normalizeNickname(bad).ok, String(bad)).toBe(false);
    }
  });

  it('줄바꿈·제어문자(Cc)·서식문자(Cf)·줄 구분자 거절', () => {
    for (const bad of ['가\n나', '가\r나', '가\t나', '가\u{0}나', '가\u{7F}나', '가\u{200B}나', '가\u{200D}나', '\u{202E}가나', '가\u{2028}나', '가\u{FEFF}나']) {
      expect(normalizeNickname(bad).ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it('결합 문자 폭탄(한 글자에 수백 개)은 거절', () => {
    expect(normalizeNickname('a' + '\u{0301}'.repeat(300)).ok).toBe(false);
  });
});
