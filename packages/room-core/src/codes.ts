/**
 * 방 코드·방 ID·시드·재접속 키 생성과 키 해시 비교. [담당: 방 서버 작업자]
 *
 * node:crypto 는 정적 import 하지 않고 `process.getBuiltinModule` 로 **쓸 때만** 꺼낸다.
 * (클라이언트가 `@cage/room-core` 에서 타입이나 RoomError 같은 값을 가져가도 브라우저 번들이 깨지지 않게)
 */
import type * as NodeCrypto from 'node:crypto';

/** 방 코드 알파벳 — 헷갈리는 글자(0/O, 1/I, 2/Z, 5/S, 8/B 등)를 뺀 26자 */
export const ROOM_CODE_ALPHABET = 'ACDEFGHJKLMNPQRTUVWXY34679';
export const ROOM_CODE_LENGTH = 5;

/** 바이트 수를 받아 난수 바이트를 돌려주는 함수 (테스트에서 결정론 주입) */
export type RandomBytesFn = (n: number) => Uint8Array;

let cachedCrypto: typeof NodeCrypto | null = null;

/** node:crypto 를 늦게 가져온다. Node 밖에서 호출되면 분명한 오류를 낸다. */
export function nodeCrypto(): typeof NodeCrypto {
  if (cachedCrypto) return cachedCrypto;
  const proc = (globalThis as { process?: NodeJS.Process }).process;
  const mod = proc?.getBuiltinModule?.('node:crypto');
  if (!mod) throw new Error('node:crypto 를 쓸 수 없는 환경이다 (방 서버는 Node 22.13 이상에서 실행한다).');
  cachedCrypto = mod;
  return mod;
}

/** 기본 난수원: node:crypto.randomBytes */
export const defaultRandomBytes: RandomBytesFn = (n) => new Uint8Array(nodeCrypto().randomBytes(n));

function take(rand: RandomBytesFn, n: number): Uint8Array {
  const b = rand(n);
  if (!(b instanceof Uint8Array) || b.length < n) {
    throw new Error(`난수원이 ${n}바이트를 돌려주지 않았다.`);
  }
  return b;
}

/** 4바이트 → uint32 시드 (빅엔디언) */
export function seedFromBytes(rand: RandomBytesFn): number {
  const b = take(rand, 4);
  return ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0;
}

/**
 * 방 코드 하나 생성. 26 으로 나눈 나머지 편향을 없애려고 234(=26×9) 이상인 바이트는 버린다.
 */
export function generateRoomCode(rand: RandomBytesFn): string {
  const n = ROOM_CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = '';
  let guard = 0;
  while (out.length < ROOM_CODE_LENGTH) {
    const bytes = take(rand, ROOM_CODE_LENGTH * 2);
    for (const byte of bytes) {
      if (byte >= limit) continue;
      out += ROOM_CODE_ALPHABET[byte % n];
      if (out.length === ROOM_CODE_LENGTH) break;
    }
    guard += 1;
    if (guard > 64) throw new Error('방 코드 난수를 얻지 못했다.');
  }
  return out;
}

/** 사용자가 입력한 방 코드를 정규화 (공백·하이픈 제거, 대문자). 형식이 틀리면 null */
export function normalizeRoomCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = input.replace(/[\s-]+/g, '').toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of code) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

function hex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

/** 16바이트 → UUID v4 형식 문자열 */
export function uuidFromBytes(rand: RandomBytesFn): string {
  const b = take(rand, 16).slice(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = hex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** 좌석 재접속 키: 32바이트 hex (64자) */
export function newReconnectKey(rand: RandomBytesFn): string {
  return hex(take(rand, 32).slice(0, 32));
}

/** 재접속 키 해시 (sha256 hex). 저장소에는 이 값만 남긴다. */
export function hashReconnectKey(key: string): string {
  return nodeCrypto().createHash('sha256').update(key, 'utf8').digest('hex');
}

/** 제시된 키가 저장된 해시와 맞는지 상수 시간 비교 */
export function reconnectKeyMatches(key: unknown, storedHash: string): boolean {
  if (typeof key !== 'string' || key.length === 0 || key.length > 512) return false;
  return hashesEqual(hashReconnectKey(key), storedHash);
}

/** 두 sha256 hex 해시를 상수 시간으로 비교한다 (형식이 다르거나 비었으면 false) */
export function hashesEqual(aHex: unknown, bHex: unknown): boolean {
  if (typeof aHex !== 'string' || typeof bHex !== 'string') return false;
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return nodeCrypto().timingSafeEqual(a, b);
}

// ── 입장·생성 멱등 토큰 (claimNonce, RR-13) ──────────────────────
//
// 클라이언트가 join/create 마다 만들어 보내는 비밀 난수. 서버는 해시만 저장한다.
// 'joined'/'created' 응답이 망에서 사라져도 같은 nonce 로 다시 보내면 같은 좌석(방)의 새 재접속 키를 받는다.
// 방 코드는 좌석 소유권이 아니다 — nonce 를 아는 쪽(처음 보낸 클라이언트)만 되찾을 수 있다.

/** claimNonce 형식: 소문자 16진수 32~128자 (128~512비트). 클라이언트는 32바이트(64자)를 만든다 */
export const CLAIM_NONCE_RE = /^[0-9a-f]{32,128}$/;
/** claimNonce 로 다시 받을 수 있는 시간 — 좌석은 처음 점유 시각, 방은 생성 시각부터 */
export const CLAIM_NONCE_TTL_MS = 10 * 60 * 1000;

export function isClaimNonce(v: unknown): v is string {
  return typeof v === 'string' && CLAIM_NONCE_RE.test(v);
}

/** claimNonce 해시 (sha256 hex, 재접속 키 해시와 도메인을 가른다). 저장소에는 이 값만 남긴다. */
export function hashClaimNonce(nonce: string): string {
  return nodeCrypto().createHash('sha256').update('cage-room-claim-nonce\u0000', 'utf8').update(nonce, 'utf8').digest('hex');
}
