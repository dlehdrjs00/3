/**
 * room-core 공통 프로토콜 (팀장 고정) — 게임 무관.
 *
 * 계약
 *  - 방 코드로 입장, 서버가 발급한 좌석별 재접속 키로 복귀한다. 방 코드는 좌석 소유권이 아니다.
 *  - 입장 결과: {gameId, roomId, seatId, reconnectKey, version, view}. 복귀 시 동일 좌석의 최신 역할별 뷰.
 *  - 명령 봉투: {gameId, roomId, commandId, expectedVersion, type, payload}. 발신 좌석은 접속 세션에서 확인.
 *  - 처리 순서: ① 세션 확인 → ② 같은 좌석·같은 commandId 영수증이 있으면 그대로 반환(버전 검사보다 먼저)
 *              → ③ expectedVersion ≠ 현재 버전이면 'stale' + 그 좌석의 최신 뷰 → ④ 어댑터 적용
 *              → ⑤ 승인 변경은 한 번만 커밋(상태+버전+영수증 원자적) → ⑥ 좌석별 뷰 발행.
 *  - 게임별 네임스페이스(gameId)를 분리한다. 게임별 비밀 상태·타이머·보관 기한은 어댑터가 소유.
 *  - 타 기기의 숨은 정보를 내려보낸 뒤 화면에서 가리지 않는다 — 뷰는 서버에서 좌석별로 투영한다.
 *  - 입장·생성 멱등 (RR-13, 팀장 결정): join/create 에 선택 필드 claimNonce(클라이언트가 만든 비밀 난수,
 *    소문자 16진수 32~128자 — 클라이언트는 32바이트 = 64자)를 싣는다. 서버는 sha256 해시만 저장하고 어떤 응답에도 되돌려 주지 않는다.
 *      · join: 그 좌석을 같은 nonce 로 점유했었다면(처음 점유부터 10분 안) 새 재접속 키를 발급(이전 키 무효)해
 *        같은 {t:'joined'} 로 답한다. nonce 가 없거나 다르거나 시간이 지났으면 지금처럼 seat_taken(같은 문장).
 *      · create: 같은 게임에서 같은 nonce 로 만든 방이 있으면(생성부터 10분 안) 새 방 없이 그 방으로 {t:'created'} —
 *        claimAll 이면 그 좌석들의 새 키를 claimed 로. 같은 nonce 로 다른 요청(옵션 다름)·시간 지남은 bad_request.
 *      · 형식이 틀린 claimNonce 는 bad_request (방이 있는지 보기 전에 거절). null 은 없는 것으로 친다.
 *    클라이언트는 응답 전에 연결이 끊기면('disconnected') 재연결 뒤 같은 nonce 로 한 번 자동 재시도한다.
 */

export interface Presence {
  [seatId: string]: { claimed: boolean; connected: boolean };
}

export interface JoinResult<V = unknown> {
  gameId: string;
  roomId: string;
  roomCode: string;
  seatId: string;
  reconnectKey: string;
  version: number;
  view: V;
}

export interface CommandEnvelope<P = unknown> {
  gameId: string;
  roomId: string;
  commandId: string;
  expectedVersion: number;
  type: string;
  payload: P;
}

export type ReceiptStatus = 'committed' | 'rejected' | 'stale';

export interface Receipt {
  commandId: string;
  seatId: string;
  type: string;
  status: ReceiptStatus;
  /** committed: 커밋 후 버전 / rejected·stale: 처리 시점의 현재 버전 */
  version: number;
  error?: { code: string; message: string; details?: unknown };
  /** 어댑터가 돌려준 사건(사람이 읽는 문장 등) */
  events?: unknown[];
  /** 같은 명령 재전송에 대해 처음 영수증을 돌려준 경우 true (전송 시 덧붙임, 저장 안 함) */
  duplicate?: boolean;
}

// ── 클라이언트 → 서버 ─────────────────────────────────────────
export type ClientMessage =
  | { t: 'create'; reqId: string; gameId: string; options?: Record<string, unknown>; claimNonce?: string }
  | { t: 'join'; reqId: string; gameId: string; roomCode: string; seatId: string; claimNonce?: string }
  | { t: 'resume'; reqId: string; gameId: string; roomId: string; seatId: string; reconnectKey: string }
  | ({ t: 'cmd'; reqId?: string } & CommandEnvelope)
  | { t: 'ping'; reqId?: string };

// ── 서버 → 클라이언트 ─────────────────────────────────────────
export type ServerMessage<V = unknown> =
  | {
      t: 'created';
      reqId: string;
      gameId: string;
      roomId: string;
      roomCode: string;
      /** options.claimAll (1인 연습) 일 때 모든 좌석을 즉시 점유해 돌려준다 */
      claimed?: JoinResult<V>[];
    }
  | { t: 'joined'; reqId: string; result: JoinResult<V> }
  | { t: 'receipt'; reqId?: string; receipt: Receipt; version: number; view: V }
  | { t: 'view'; version: number; view: V; presence: Presence }
  | { t: 'presence'; presence: Presence }
  | { t: 'error'; reqId?: string; code: RoomErrorCode | string; message: string }
  | { t: 'pong'; reqId?: string };

export type RoomErrorCode =
  | 'bad_request'
  | 'unknown_game'
  | 'room_not_found'
  | 'seat_unknown'
  | 'seat_taken'
  | 'bad_reconnect_key'
  | 'not_joined'
  | 'wrong_room'
  | 'room_expired'
  /** 전송 계층: 한 주소에서 없는 방 코드로 입장을 너무 많이 시도했다(방 코드 추측 막기) */
  | 'rate_limited'
  | 'internal';

export class RoomError extends Error {
  constructor(
    public code: RoomErrorCode,
    message: string,
  ) {
    super(message);
  }
}
