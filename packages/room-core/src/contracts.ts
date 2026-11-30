/**
 * room-core 계약 v1 — 게임과 무관한 방 생성·입장·복귀·명령 중복 방지.
 *
 * 소유: 팀장(통합 책임자). 구현자는 이 파일의 타입을 바꾸지 않는다.
 * 바꿔야 한다면 구현을 멈추고 보고서에 "계약 변경 요청"으로 남긴다.
 *
 * 핵심 규칙
 *  1. 방 코드(code)는 빈 좌석에 앉을 권리일 뿐 좌석 소유권이 아니다.
 *     좌석으로 돌아오는 유일한 수단은 서버가 발급한 좌석별 reconnectKey다(서버는 해시만 저장).
 *  2. 명령 처리 순서: (봉투 검증) → BEGIN IMMEDIATE → **중복 확인**(같은 commandId인데 저장된 type이 다르면
 *     RoomError COMMAND_ID_REUSED, 저장 안 함) → 방 존재 확인 → 좌석당 저장 명령 상한(MAX_COMMANDS_PER_SEAT, 넘으면
 *     RoomError TOO_MANY_COMMANDS, 저장 안 함) → (필요 시) 닫힌 방 판정(adapter.isClosed → ROOM_CLOSED 거절)
 *     → (필요 시) 버전 검사 → 어댑터 처리(SAVEPOINT) → 버전+1 → 결과 저장 → COMMIT → 좌석별 뷰 발행.
 *     중복 여부는 버전 검사보다 먼저 확인한다. 닫힌 방 판정도 버전 검사보다 먼저다(늦게 온 전송은 STALE이 아니라 ROOM_CLOSED).
 *     상한 예외: 상한에 닿은 좌석이라도 어댑터가 closesRoom으로 커밋한 명령(방을 닫는 명령, 예: end)은 처리·저장한다.
 *     그 밖의 결과(닫힌 방·버전 불일치·어댑터 거절·닫지 않는 커밋)는 전체 롤백 뒤 TOO_MANY_COMMANDS다.
 *     방은 한 번만 닫히므로 좌석당 저장 수는 최대 상한+1이다(상한에 닿아도 [지금 끝내기]로 마칠 수 있게).
 *  3. 같은 좌석·같은 commandId 재전송에는 처음 처리한 CommandOutcome을 그대로(duplicate=true) 돌려준다.
 *     수락·거절 모두 최종 결과로 저장한다. 거절된 명령을 다시 시도하려면 클라이언트가 새 commandId를 쓴다.
 *  4. 발신 좌석은 접속 세션에서 확인한다. 봉투(payload)에 적힌 좌석은 믿지 않는다.
 *  5. 뷰는 좌석(역할)별로 서버에서 만든다. 상대의 숨은 정보를 내려보낸 뒤 화면에서 가리지 않는다.
 *  6. 게임별 비밀 상태·타이머·보관 기한은 어댑터가 소유한다. 게임 테이블은 gameId 기반 접두사로 분리한다.
 *  7. 방이 닫히면(어댑터 commit의 closesRoom, tick의 closed) core는 같은 트랜잭션에서 그 방의 저장된 결과를
 *     {commandId, type, status, code, versionAfter, at}로 줄인다(receipt·detail·message 제거). 닫는 명령 자신의 결과는
 *     그 뒤에 저장한다. 방을 닫거나 지운 트랜잭션을 커밋한 뒤에는 트랜잭션 밖에서 WAL 체크포인트(TRUNCATE)를 실행해
 *     지운 행의 바이트가 WAL에 남지 않게 한다(DB는 secure_delete=ON으로 연다).
 */
import type { DatabaseSync } from 'node:sqlite';

export type SeatId = string;

export interface Clock {
  now(): number;
}

/** 좌석당 저장 명령 상한(같은 방). 넘으면 RoomError TOO_MANY_COMMANDS(저장 안 함). 방을 닫는 명령만 예외(핵심 규칙 2) */
export const MAX_COMMANDS_PER_SEAT = 2000;

/** 공통 명령 봉투 */
export interface CommandEnvelope<P = unknown> {
  gameId: string;
  roomId: string;
  /** 클라이언트가 만든 고유 ID(좌석 안에서 유일). 재전송 시 같은 값을 쓴다. 1~64자 [A-Za-z0-9_-] */
  commandId: string;
  /** 클라이언트가 마지막으로 본 방 버전 */
  expectedVersion: number;
  type: string;
  payload: P;
}

/** 입장/복귀 결과 */
export interface JoinResult<V = unknown> {
  gameId: string;
  roomId: string;
  seatId: SeatId;
  /** 원문 키. 서버는 sha256 해시만 저장한다. 복귀(resume)에서는 같은 키를 그대로 돌려준다. */
  reconnectKey: string;
  version: number;
  view: V;
}

export type CommandStatus = 'accepted' | 'rejected';

/**
 * 한 명령의 최종 결과. 저장되어 중복 재전송 때 그대로 반환된다.
 * 원문(메시지 본문)을 절대 담지 않는다 — 종료 뒤 삭제된 본문이 중복 응답으로 새지 않게 하기 위함.
 */
export interface CommandOutcome<R = unknown> {
  commandId: string;
  type: string;
  status: CommandStatus;
  /** 거절 사유 코드. 예: 'STALE_VERSION', 'ROOM_CLOSED', 'INSUFFICIENT' */
  code?: string;
  /** 사람이 읽는 한국어 설명 */
  message?: string;
  /** 수락 시 게임별 영수증(원문 없음) */
  receipt?: R;
  /** 거절 시 게임별 상세(원문 없음) */
  detail?: unknown;
  /** 처리 직후의 방 버전 (거절이면 처리 시점 버전 그대로) */
  versionAfter: number;
  /** 처리 시각(서버 시계) */
  at: number;
}

export interface CommandResponse<V = unknown, R = unknown> {
  outcome: CommandOutcome<R>;
  duplicate: boolean;
  /** 응답 시점 방 버전 */
  version: number;
  /** 발신 좌석 기준 최신 뷰. 방이 완전히 삭제되었으면 null */
  view: V | null;
}

/** 어댑터가 받는 트랜잭션 핸들. 이미 BEGIN IMMEDIATE 안이다. 어댑터는 BEGIN/COMMIT을 직접 호출하지 않는다. */
export interface Tx {
  db: DatabaseSync;
}

export interface RoomMeta {
  roomId: string;
  gameId: string;
  code: string;
  version: number;
  createdAt: number;
}

export interface Requester {
  gameId: string;
  roomId: string;
  seatId: SeatId;
}

export interface CommandContext {
  meta: RoomMeta;
  seatId: SeatId;
  now: number;
  commandId: string;
}

export type AdapterResult<R = unknown> =
  | {
      kind: 'commit';
      receipt: R;
      /**
       * 기본 true. false면 커밋·결과 저장·뷰 발행은 하되 방 버전을 올리지 않는다.
       * 상대가 다시 검토할 필요가 없는 변경(영수증 확인, 손 내밀기 표시·숨김)에 쓴다.
       * 그래야 그런 변경 때문에 상대의 유효한 전송이 STALE_VERSION으로 튕기지 않는다.
       */
      bumpVersion?: boolean;
      /** true면 이 명령으로 방이 닫혔다(종료). core가 그 방의 저장된 결과를 줄인다(핵심 규칙 7). */
      closesRoom?: boolean;
    }
  | { kind: 'reject'; code: string; message: string; detail?: unknown };

export type JoinCheck = { ok: true } | { ok: false; code: string; message: string };

export interface GameAdapter<V = unknown, R = unknown> {
  readonly gameId: string;
  /** 입장 순서대로 배정되는 좌석 */
  readonly seatIds: readonly SeatId[];
  /** 게임 전용 테이블 생성(멱등). 테이블명은 게임 접두사로 시작한다(예: wm_). */
  migrate(db: DatabaseSync): void;
  /**
   * 방 생성 직후(같은 트랜잭션) 호출. options는 클라이언트가 보낸 값이므로 검증한다.
   * requester: 생성 요청을 보낸 연결이 이미 다른 방 좌석에 앉아 있으면 그 정보(예: 새 판 연결용).
   * 반환한 changedRooms의 뷰는 커밋 뒤 다시 발행된다.
   */
  initRoom(
    tx: Tx,
    meta: RoomMeta,
    options: unknown,
    now: number,
    requester: Requester | null,
  ): { ok: true; changedRooms?: string[] } | { ok: false; code: string; message: string };
  canJoin(tx: Tx, meta: RoomMeta, now: number): JoinCheck;
  onSeatJoined(tx: Tx, meta: RoomMeta, seatId: SeatId, now: number): void;
  /** true면 expectedVersion이 현재 방 버전과 같아야 처리한다 */
  requiresFreshVersion(type: string): boolean;
  /**
   * 선택. true면 방이 닫혔다(종료·서버 시각 만료). core는 새 버전이 필요한 명령을 버전 검사 전에
   * ROOM_CLOSED로 거절한다(결과 저장). 없으면 버전 검사 뒤 어댑터가 판단한다.
   */
  isClosed?(tx: Tx, meta: RoomMeta, now: number): boolean;
  /** 결정만 하고 쓰기는 commit일 때만 하는 것이 원칙이다. 그래도 core는 reject 시 SAVEPOINT로 되돌린다. */
  handle(tx: Tx, ctx: CommandContext, type: string, payload: unknown): AdapterResult<R>;
  /** 좌석별 뷰. 그 좌석에 허용된 정보만 담는다. */
  view(db: DatabaseSync, meta: RoomMeta, seatId: SeatId, now: number): V;
  /**
   * 주기 호출(트랜잭션 안). 만료 등으로 상태가 바뀐 방(changed: core가 버전+1 후 뷰 발행)과
   * 완전 삭제할 방(purge: core가 purgeRoom 호출 후 core 행 삭제), 이번에 닫힌 방(closed: core가 저장된 결과를 줄임,
   * 핵심 규칙 7)을 돌려준다.
   */
  tick(tx: Tx, now: number): { changed: string[]; purge: string[]; closed?: string[] };
  /** 게임 테이블에서 방의 모든 행 삭제 */
  purgeRoom(tx: Tx, roomId: string): void;
}

/** room-core 공개 API (구현: packages/room-core/src/roomCore.ts) */
export interface RoomCoreApi {
  register(adapter: GameAdapter<any, any>): void;
  create(gameId: string, options: unknown, requester: Requester | null): JoinResult;
  join(gameId: string, code: string): JoinResult;
  resume(gameId: string, roomId: string, reconnectKey: string): JoinResult;
  /** 인증된 좌석에서 온 명령 처리 */
  command(seat: Requester, env: CommandEnvelope): CommandResponse;
  view(gameId: string, roomId: string, seatId: SeatId): unknown | null;
  /** 만료·삭제 처리. 테스트는 가짜 시계를 움직인 뒤 직접 호출한다. */
  tick(): { changed: Requester[]; purged: Array<{ gameId: string; roomId: string }> };
  /** 뷰가 바뀐 방 알림(전송 계층이 좌석별 뷰를 다시 보낸다) */
  onRoomChanged(listener: (gameId: string, roomId: string) => void): () => void;
  close(): void;
}

/**
 * room-core 오류(입장·복귀 등 명령 외 요청, 저장하지 않는 명령 오류).
 * code 예: ROOM_NOT_FOUND, ROOM_FULL, ROOM_CLOSED, BAD_KEY, BAD_REQUEST, UNKNOWN_GAME, COMMAND_ID_REUSED, TOO_MANY_COMMANDS.
 * 전송 계층은 여기에 RATE_LIMITED(빈도·연결 수 제한)를 더한다.
 */
export class RoomError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'RoomError';
  }
}

// ---------------------------------------------------------------------------
// WebSocket 전송 프로토콜 v1 (JSON 텍스트 프레임)
// 한 연결은 joined/resumed 이후 정확히 하나의 (gameId, roomId, seatId)에 묶인다.
// 다시 create/join/resume 하면 새 좌석으로 다시 묶인다(예: 새 판).
//
// 전송 계층 제한(apps/server/src/ws.ts DEFAULT_LIMITS와 app.ts, startServer 옵션 limits로 조정, ARCHITECTURE 9.1·9.3·9.4,
// 값과 뜻은 README '배치 전제와 제한'). 모두 연결의 원격 IP 기준이다(X-Forwarded-For는 처리하지 않는다). 괄호 안은 운영 기본값.
//  - IP당 동시 WebSocket 연결 상한(50)을 넘으면 reqId 없는 {t:'error', code:'RATE_LIMITED'} 뒤 close 1013.
//  - 연결당 토큰 버킷(20, 초당 5)과 IP 공용 토큰 버킷(60, 초당 20): ping을 뺀 메시지 하나에 토큰 1개씩.
//    어느 쪽이든 모자라면 error RATE_LIMITED(reqId 포함, 저장 안 함). 끊긴 연결의 버킷 잔량은 같은 IP의 새 연결이 이어받는다.
//    IP당 방 생성(10분 20개)·join 실패(1분 10회)를 넘어도 error RATE_LIMITED. join 실패가 연결당 20회에 닿으면 마지막 error 뒤 close 1008.
//  - ping 버킷(연결당 10, 초당 1): {t:'ping'}이 넘으면 error RATE_LIMITED(reqId 포함, 연결 유지).
//    WebSocket 제어 ping(opcode 9)도 같은 버킷을 쓴다(autoPong 끔: 버킷 안에서만 pong, 넘치면 답하지 않음).
//  - 프레임 계량: JSON 해석 전, 소켓 'data' 단계(ws 수신기보다 먼저)에서 앱 메시지·제어 ping·pong·close·이어짐 프레임(길이 0 포함)을
//    모두 세어 연결(2000프레임·1MiB)과 IP 전체(4000프레임·2MiB)의 1초 창을 넘으면 오류 응답 없이 close 1008('flood') + 그 IP에 벌점(5초).
//    IP 창은 같은 IP의 연결이 모두 닫혀도 그 창이 끝날 때까지 이어진다(다시 붙어도 새로 시작하지 않음).
//  - 메시지 하나가 maxPayload(32KiB)를 넘으면 close 1009.
//  - 쓰기 버퍼: 상대가 읽지 않아 서버에 쌓인 보낼 데이터가 연결당 8MiB 또는 그 IP 합 16MiB를 넘으면 그 연결을 바로 끊는다(close 프레임 없음).
//  - 생존 확인: 30초마다 연결마다 무작위 8바이트(nonce)를 실은 제어 ping을 보내고, 같은 값의 pong이 다음 확인 전에 오지 않으면 끊는다.
//  - 벌점 중인 IP의 새 TCP 연결은 요청을 읽기 전에 끊는다(클라이언트에는 close 1006). 열린 HTTP 연결의 업그레이드는 429. 이미 열린 WebSocket은 그대로.
//  - 업그레이드 전 HTTP: IP당 1초 창 요청 200개(업그레이드 제외)를 넘으면 429(Connection: close) + 벌점.
//    본문 있는 요청(Transfer-Encoding 헤더가 있거나 Content-Length ≠ 0)은 본문을 읽지 않고 413(Connection: close) 뒤 끊고 벌점.
//    IP당 동시에 열린 업그레이드 전 HTTP 연결이 32개면 새 TCP 연결을 요청 전에 끊는다(벌점 없음).
//    시간 제한: 머리 10초·요청 15초(넘으면 408)·keep-alive 5초. /ws 밖 경로의 업그레이드는 404.
//  - 'view' push는 연결마다 직전 push와 serverNow만 다르면 보내지 않는다. 시계 보정은 pong.serverNow를 쓴다.
//  - core가 내는 ROOM_CLOSED(isClosed) 결과에는 detail이 없다.
// ---------------------------------------------------------------------------

export type ClientMessage =
  | { t: 'create'; reqId: string; gameId: string; options?: unknown }
  | { t: 'join'; reqId: string; gameId: string; code: string }
  | { t: 'resume'; reqId: string; gameId: string; roomId: string; reconnectKey: string }
  | { t: 'cmd'; reqId: string; env: CommandEnvelope }
  | { t: 'ping'; reqId: string };

export type ServerMessage =
  | { t: 'joined'; reqId: string; result: JoinResult }
  | { t: 'cmdResult'; reqId: string; response: CommandResponse }
  /** 서버 발행: 묶인 좌석 기준 최신 뷰 */
  | { t: 'view'; gameId: string; roomId: string; version: number; view: unknown }
  /** 클라이언트는 version이 지금 가진 것 이상이면 뷰를 교체한다(같은 버전의 갱신도 있다: bumpVersion=false 커밋, 접속 상태 변화) */
  /** 방이 완전히 삭제됨(보관 기한 만료) */
  | { t: 'gone'; gameId: string; roomId: string }
  | { t: 'error'; reqId?: string; code: string; message: string }
  | { t: 'pong'; reqId: string; serverNow: number };
