/**
 * 방 코드·방 id·좌석 id·재접속 키·시드 생성과 키 해시/비교.
 *
 * - 방 코드: 헷갈리는 글자(I, O, 0, 1)를 뺀 32자 알파벳에서 4자.
 * - 좌석/방 id: 서버가 만드는 무작위 문자열('s_' + 10자, 'r_' + 16자).
 * - 재접속 키: randomBytes(24) → base64url(32자). 서버는 sha256 해시(hex)만 저장하고 timingSafeEqual로 비교한다.
 *
 * 두 알파벳 모두 정확히 32자라서 (바이트 & 31)로 뽑아도 치우침이 없다.
 */
import { createHash, randomBytes as nodeRandomBytes, timingSafeEqual } from 'node:crypto';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;
const ROOM_CODE_RE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

/** 좌석/방 id용 32자 알파벳 (소문자 base32) */
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
export const SEAT_ID_PREFIX = 's_';
export const SEAT_ID_LENGTH = 10;
export const ROOM_ID_PREFIX = 'r_';
export const ROOM_ID_LENGTH = 16;
export const RECONNECT_KEY_BYTES = 24;

/** 난수 바이트 공급자. 테스트에서 결정적 값으로 바꿔 끼울 수 있다. */
export type RandomBytes = (size: number) => Uint8Array;

export const defaultRandomBytes: RandomBytes = (size) => nodeRandomBytes(size);

function take(randomBytes: RandomBytes, size: number): Uint8Array {
  const bytes = randomBytes(size);
  if (!bytes || bytes.length < size) throw new Error(`randomBytes(${size})가 바이트를 충분히 돌려주지 않았습니다.`);
  return bytes;
}

function pick32(alphabet: string, length: number, randomBytes: RandomBytes): string {
  const bytes = take(randomBytes, length);
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[bytes[i]! & 31];
  return out;
}

export function generateRoomCode(randomBytes: RandomBytes = defaultRandomBytes): string {
  return pick32(ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, randomBytes);
}

export function generateSeatId(randomBytes: RandomBytes = defaultRandomBytes): string {
  return SEAT_ID_PREFIX + pick32(ID_ALPHABET, SEAT_ID_LENGTH, randomBytes);
}

export function generateRoomId(randomBytes: RandomBytes = defaultRandomBytes): string {
  return ROOM_ID_PREFIX + pick32(ID_ALPHABET, ROOM_ID_LENGTH, randomBytes);
}

export function generateReconnectKey(randomBytes: RandomBytes = defaultRandomBytes): string {
  return Buffer.from(take(randomBytes, RECONNECT_KEY_BYTES)).toString('base64url');
}

export function generateSeed(randomBytes: RandomBytes = defaultRandomBytes): string {
  return Buffer.from(take(randomBytes, 16)).toString('hex');
}

/**
 * 사용자가 입력한 방 코드를 정규화한다. 대소문자·공백(전각 공백 포함)은 무시한다.
 * 형식이 맞지 않으면 null.
 */
export function normalizeRoomCode(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 64) return null;
  const code = input.replace(/\s+/gu, '').toUpperCase();
  return ROOM_CODE_RE.test(code) ? code : null;
}

/** 재접속 키의 sha256 해시(hex). DB에는 이것만 저장한다. */
export function hashKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

/** 상수 시간 비교로 재접속 키를 확인한다. */
export function verifyKey(key: unknown, storedHash: string): boolean {
  if (typeof key !== 'string' || key.length === 0 || key.length > 256) return false;
  const actual = Buffer.from(hashKey(key), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  if (actual.length !== expected.length || expected.length === 0) return false;
  return timingSafeEqual(actual, expected);
}
