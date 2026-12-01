/**
 * 방 ID·재접속 키 발급과 검증.
 * - roomId: 무작위 144비트(18바이트) base64url
 * - reconnectKey: 무작위 256비트(32바이트) base64url. 서버는 sha256 해시(hex)만 저장한다.
 * - 비교는 crypto.timingSafeEqual로 상수 시간에 한다.
 *
 * 좌석 복구 계약 v2(contracts.ts R1·R2):
 * - requestKey: 클라이언트가 보내기 전에 만든 256비트 비밀값(정확히 43자 base64url). 그 요청으로 얻은 좌석의 reconnectKey가 된다.
 * - 요청 기록은 requestHash(도메인을 나눈 sha256)로만 찾는다. 좌석 key_hash(hashKey)와 값이 겹치지 않는다.
 * - 요청 내용 지문(requestFingerprint)은 [gameId, kind, params]를 키 정렬 JSON으로 바꾼 sha256이다(원문 없음).
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { RandomBytes } from './codes.ts';
import { REQUEST_KEY_RE } from './contracts.ts';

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

/** 요청 기록 해시의 도메인 구분자(R1). 좌석 key_hash = sha256(key)와 다른 값이 되게 한다 */
export const REQUEST_HASH_DOMAIN = 'wm-request-v1\n';

/** 요청 키 형식(R1): 정확히 43자 base64url */
export function looksLikeRequestKey(key: unknown): key is string {
  return typeof key === 'string' && REQUEST_KEY_RE.test(key);
}

/** 요청 기록 해시(R1): sha256('wm-request-v1\n' + requestKey) → hex 64자. 서버는 원문 대신 이것만 저장한다 */
export function requestHash(key: string): string {
  return createHash('sha256').update(REQUEST_HASH_DOMAIN + key, 'utf8').digest('hex');
}

/** 지문 계산에서 받아들이는 최대 중첩 깊이(넘으면 예외. 실제 옵션은 깊이 1이다) */
export const MAX_FINGERPRINT_DEPTH = 32;

/**
 * 키 정렬 JSON(결정적): 객체 키를 코드 단위 순서로 정렬하고 중첩 객체도 같은 규칙을 따른다. 배열은 순서를 지킨다.
 * JSON.stringify처럼 객체의 undefined·함수·심벌 값은 빼고, 배열 안에서는 null로 쓴다. 표현할 수 없는 값(bigint 등)·순환·
 * MAX_FINGERPRINT_DEPTH를 넘는 중첩은 예외를 던진다(room-core가 BAD_REQUEST로 바꾼다)
 */
export function canonicalJson(value: unknown): string {
  return canon(value, 0, new Set());
}

function canon(v: unknown, depth: number, seen: Set<object>): string {
  if (depth > MAX_FINGERPRINT_DEPTH) throw new Error('지문: 중첩이 너무 깊습니다');
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'bigint') throw new Error('지문: 표현할 수 없는 값');
    const s = JSON.stringify(v);
    return s === undefined ? 'null' : s;
  }
  if (seen.has(v)) throw new Error('지문: 순환 참조');
  seen.add(v);
  let out: string;
  if (Array.isArray(v)) {
    out = `[${v.map((x) => canon(x, depth + 1, seen)).join(',')}]`;
  } else {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o)
      .filter((k) => o[k] !== undefined && typeof o[k] !== 'function' && typeof o[k] !== 'symbol')
      .sort();
    out = `{${keys.map((k) => `${JSON.stringify(k)}:${canon(o[k], depth + 1, seen)}`).join(',')}}`;
  }
  seen.delete(v);
  return out;
}

/**
 * 요청 내용 지문(R2): sha256(키 정렬 JSON [gameId, kind, params]) → hex 64자.
 * create의 params는 options(없거나 null이면 {}), join의 params는 정규화한 초대 코드(정규화할 수 없으면 원래 값)다.
 */
export function requestFingerprint(gameId: string, kind: 'create' | 'join', params: unknown): string {
  return createHash('sha256').update(canonicalJson([gameId, kind, params]), 'utf8').digest('hex');
}

function takeBytes(random: RandomBytes, n: number): Uint8Array {
  const b = random(n);
  if (!(b instanceof Uint8Array) || b.length < n) {
    throw new Error('난수 공급원이 충분한 바이트를 돌려주지 않았습니다');
  }
  return b.length === n ? b : b.subarray(0, n);
}
