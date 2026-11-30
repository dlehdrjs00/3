import { describe, expect, it } from 'vitest';
import {
  ROOM_CODE_ALPHABET,
  UUID_RE,
  defaultRandomBytes,
  generateRoomCode,
  hashReconnectKey,
  newReconnectKey,
  normalizeRoomCode,
  reconnectKeyMatches,
  seedFromBytes,
  uuidFromBytes,
} from '../src/codes.ts';
import { seqRandom } from './helpers/fakeGame.ts';

describe('codes', () => {
  it('알파벳은 26자이고 헷갈리는 글자가 없다', () => {
    expect(ROOM_CODE_ALPHABET).toHaveLength(26);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(26);
    for (const ch of '0O1I2Z5S8B') expect(ROOM_CODE_ALPHABET.includes(ch)).toBe(false);
  });

  it('방 코드는 5자, 알파벳 안의 글자만, 2000개면 알파벳 전부가 나온다', () => {
    const rand = seqRandom(123);
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const c = generateRoomCode(rand);
      expect(c).toMatch(/^[ACDEFGHJKLMNPQRTUVWXY34679]{5}$/);
      for (const ch of c) seen.add(ch);
    }
    expect(seen.size).toBe(26);
  });

  it('편향 제거: 234 이상 바이트는 버린다', () => {
    let calls = 0;
    const rand = (n: number) => {
      calls += 1;
      return new Uint8Array(n).fill(calls === 1 ? 250 : 0);
    };
    expect(generateRoomCode(rand)).toBe('AAAAA');
    expect(calls).toBe(2);
  });

  it('방 코드 정규화', () => {
    expect(normalizeRoomCode(' ac-de f ')).toBe('ACDEF');
    expect(normalizeRoomCode('ACDE')).toBeNull();
    expect(normalizeRoomCode('ACDE0')).toBeNull();
    expect(normalizeRoomCode(12345)).toBeNull();
  });

  it('UUID·시드·재접속 키 형식', () => {
    const rand = seqRandom(9);
    expect(uuidFromBytes(rand)).toMatch(UUID_RE);
    expect(uuidFromBytes(defaultRandomBytes)).toMatch(UUID_RE);
    expect(seedFromBytes(() => new Uint8Array([0xff, 0xff, 0xff, 0xff]))).toBe(0xffffffff);
    expect(seedFromBytes(() => new Uint8Array([0, 0, 1, 2]))).toBe(258);
    const key = newReconnectKey(defaultRandomBytes);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(hashReconnectKey(key)).toMatch(/^[0-9a-f]{64}$/);
    expect(reconnectKeyMatches(key, hashReconnectKey(key))).toBe(true);
    expect(reconnectKeyMatches(key + 'x', hashReconnectKey(key))).toBe(false);
    expect(reconnectKeyMatches(key, 'zz')).toBe(false);
    expect(reconnectKeyMatches(undefined, hashReconnectKey(key))).toBe(false);
  });

  it('난수원이 바이트를 덜 주면 오류', () => {
    expect(() => seedFromBytes(() => new Uint8Array(2))).toThrow();
  });
});
