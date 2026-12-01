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

/**
 * 요청 키(좌석 복구 계약 v2 R1): create/join을 **보내기 전에** 만드는 256비트(32바이트) 무작위 비밀값 → base64url 43자(REQUEST_KEY_RE).
 * 이 키가 그 요청으로 얻은 좌석의 reconnectKey가 된다. 응답을 잃어도 같은 키로 다시 보내거나(recover) 처음 배정된 좌석을 되찾는다.
 * 원문은 이 기기의 보류 기록(pending.ts)과 좌석 기록(storage.ts)에만 둔다(로그·화면에 내지 않는다).
 */
export function newRequestKey(): string {
  return base64url(randomBytes(32));
}

/** 보류 요청 기록 하나의 저장 이름(pending.ts 'wm:req:<기록 ID>'). 비밀이 아니다. 96비트 무작위 → base64url 16자 */
export function newRecordId(): string {
  return base64url(randomBytes(12));
}

/** 이 탭(페이지 한 번 열림)의 ID. 보류 기록의 주인 표시용(새로 고치면 새 ID). 비밀이 아니다 */
export function newTabId(): string {
  return base64url(randomBytes(9));
}
