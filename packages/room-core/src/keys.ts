/**
 * 방 ID·재접속 키 발급과 검증.
 * - roomId: 무작위 144비트(18바이트) base64url
 * - reconnectKey: 무작위 256비트(32바이트) base64url. 서버는 sha256 해시(hex)만 저장한다.
 * - 비교는 crypto.timingSafeEqual로 상수 시간에 한다.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { RandomBytes } from './codes.ts';

export const ROOM_ID_BYTES = 18;
export const RECONNECT_KEY_BYTES = 32;

export function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64url');
}

export function newRoomId(random: RandomBytes): string {
  return toBase64Url(takeBytes(random, ROOM_ID_BYTES));
}

export function newReconnectKey(random: RandomBytes): string {
  return toBase64Url(takeBytes(random, RECONNECT_KEY_BYTES));
}

/** sha256(key) → hex 64자 */
export function hashKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

/**
 * 저장된 해시(hex)와 제시된 원문 키를 상수 시간에 비교한다.
 * 길이가 다른 해시(손상된 행)는 false.
 */
export function keyMatches(storedHashHex: string, presentedKey: string): boolean {
  const a = Buffer.from(storedHashHex, 'hex');
  const b = Buffer.from(hashKey(presentedKey), 'hex');
  if (a.length !== 32 || b.length !== 32) return false;
  return timingSafeEqual(a, b);
}

/** 재접속 키 형식(대략 검사): base64url 문자만, 적당한 길이 */
export function looksLikeKey(key: unknown): key is string {
  return typeof key === 'string' && key.length >= 16 && key.length <= 128 && /^[A-Za-z0-9_-]+$/.test(key);
}

export function looksLikeRoomId(roomId: unknown): roomId is string {
  return typeof roomId === 'string' && roomId.length >= 8 && roomId.length <= 128 && /^[A-Za-z0-9_-]+$/.test(roomId);
}

function takeBytes(random: RandomBytes, n: number): Uint8Array {
  const b = random(n);
  if (!(b instanceof Uint8Array) || b.length < n) {
    throw new Error('난수 공급원이 충분한 바이트를 돌려주지 않았습니다');
  }
  return b.length === n ? b : b.subarray(0, n);
}
