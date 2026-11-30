/**
 * 명령 ID·요청 ID.
 * crypto.randomUUID 는 보안 컨텍스트(https·localhost)에서만 있으므로 쓰지 않는다.
 * 같은 와이파이의 http://192.168.x.x 로 들어와도 동작하도록 crypto.getRandomValues 만 쓴다.
 */

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  crypto.getRandomValues(out);
  return out;
}

function base64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 128비트 무작위 → base64url 22자(room-core 계약: 1~64자 [A-Za-z0-9_-]) */
export function newCommandId(): string {
  return base64url(randomBytes(16));
}

let reqCounter = 0;
const reqPrefix = base64url(randomBytes(6));

/** 요청 ID(연결 안에서 응답을 짝짓는 용도). 서버 허용 형식 [A-Za-z0-9_.:-]{1,64} */
export function newReqId(): string {
  reqCounter += 1;
  return `${reqPrefix}.${reqCounter.toString(36)}`;
}

/** 새 판 요청 하나를 가리키는 토큰(storage.ts 'wm:rematchAsk:<방 ID>:<토큰>'). 72비트 무작위 → base64url 12자 */
export function newRematchToken(): string {
  return base64url(randomBytes(9));
}
