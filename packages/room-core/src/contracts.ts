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
 *  8. 생성·입장 멱등 처리와 좌석 복구는 아래 '좌석 복구 계약 v2'(R1~R9)를 따른다.
 *
 * ---------------------------------------------------------------------------
 * 좌석 복구 계약 v2 (7단계, ARCHITECTURE 10장) — create·join 응답을 잃어도 처음 배정된 방·좌석으로 돌아온다.
 *
 * R1 요청 키(requestKey): 클라이언트가 create/join을 **보내기 전에** 만든 무작위 256비트(32바이트) base64url 43자 비밀값.
 *    - 요청 하나에 키 하나. 같은 요청을 다시 보낼 때(응답 유실·재연결)는 같은 키와 같은 내용을 보낸다.
 *    - 이 키가 그 요청으로 얻은 좌석의 reconnectKey가 된다(서버가 따로 만들지 않는다). JoinResult.reconnectKey === requestKey.
 *    - 소유권: 키 원문을 가진 쪽만 그 요청의 방·좌석을 되찾는다. 서버는 원문을 저장하지 않고 도메인을 나눈 해시만 둔다:
 *      좌석 key_hash = hashKey(requestKey)(기존 resume 비교와 같음), 요청 기록 req_hash = sha256('wm-request-v1\n' + requestKey).
 *      초대 코드·roomId·reqId·commandId는 복구 근거가 아니다(그것만으로는 남의 좌석을 되찾을 수 없다).
 *    - 형식 REQUEST_KEY_RE(정확히 43자). 아니면 BAD_REQUEST.
 *    - requestKey가 없는 create/join은 예전대로(서버가 키 발급, 멱등 처리 없음). 시험·구버전 호환용이며 화면은 항상 보낸다.
 * R2 요청 내용 지문 fp = sha256(정렬 JSON [gameId, kind, params]). kind는 'create' | 'join'.
 *    - create: params = 클라이언트가 보낸 options를 키 정렬한 JSON(없으면 {}). 실제 내용은 cardId·dictVersion·rematchOf뿐이고 원문이 없다.
 *    - join: params = 정규화한 초대 코드(정규화할 수 없으면 원래 문자열).
 *    - 같은 키 + 다른 fp(종류나 내용이 다름) → RoomError REQUEST_KEY_REUSED. 아무것도 만들지 않고 기록도 바꾸지 않는다.
 * R3 처리(한 트랜잭션 BEGIN IMMEDIATE 안에서 req_hash로 기록 조회 → 분기):
 *    (a) 'done' 기록: fp가 같으면 그 방·좌석으로 복구한다(재실행 없음, JoinResult.recovered = true, 현재 버전·현재 좌석 뷰).
 *        방이 닫혔어도(종료) 있는 동안은 복구하고 닫힌 방의 뷰를 준다(닫힌 방을 다시 열지 않는다). fp가 다르면 REQUEST_KEY_REUSED.
 *    (b) 'abandoned'·'purged' 기록: REQUEST_EXPIRED. 다시 실행하지 않는다(지워진 방을 되살리거나 포기한 요청을 뒤늦게 실행하지 않는다).
 *    (c) 기록 없음: 원래 처리(create: initRoom → 첫 좌석 / join: 빈 좌석 → canJoin)를 하고, 성공하면 같은 트랜잭션에서
 *        'done' 기록(req_hash, fp, room_id, seat_id)을 남긴다. 거절·오류는 기록하지 않는다(효과 없음, 같은 키로 다시 보내면 다시 실행).
 *    단일 프로세스·단일 SQLite 트랜잭션이라 같은 키의 동시 요청은 직렬화되어 한 번만 실행되고, 나중 것은 (a)로 같은 좌석을 받는다.
 *    새 판 create의 requester 확인(initRoom의 rematchOf 검사)은 (c)에서만 한다. (a)는 키 소유만으로 복구한다.
 *    방 생성 수·join 실패 같은 전송 계층 계수는 실제로 실행한 경우에만 센다(R8).
 * R4 recover(조회 전용, 실행하지 않음): ClientMessage {t:'recover', reqId, gameId, requestKey, abandon?}
 *    - 'done' 기록 → 그 좌석 JoinResult(recovered = true). 연결을 그 좌석에 묶는다(resume과 같다).
 *    - 'abandoned'·'purged' 기록 → REQUEST_EXPIRED.
 *    - 기록 없음 → REQUEST_NOT_FOUND. abandon=true면 같은 트랜잭션에서 'abandoned' 기록(해시와 시각만)을 남겨
 *      늦게 도착한 원래 요청이 나중에 실행되지 않게 한다(그 뒤 같은 키의 create/join은 R3 (b)로 REQUEST_EXPIRED).
 *    - (7단계 보강) abandon인데 IP 묘비 창(R8)이 찼으면 묘비 없이 확인만 한다: 'done'은 돌려주고 기록 없음만 RATE_LIMITED(저장 안 함).
 *      다른 게임의 기록과 키가 겹치면 REQUEST_NOT_FOUND이고 묘비를 남기지 않는다(그 키는 그 게임에서만 쓰인다).
 * R5 보관과 만료:
 *    - 'done' 기록은 방과 함께 산다. 방을 지울 때(purge: 시작 전 방 6시간, 끝난 방 24시간 등 어댑터 보관 정책) 같은 트랜잭션에서
 *      'purged'로 바꾸고 room_id·seat_id·fp를 지운다.
 *    - 'purged'·'abandoned' 기록(req_hash·상태·시각만)은 REQUEST_TOMBSTONE_MS 뒤 tick이 지운다. 지운 뒤 그 키는 '기록 없음'이다.
 *    - 클라이언트는 보류 요청을 PENDING_REQUEST_TTL_MS 넘게 들고 있지 않는다. 방 최소 수명(6시간) + 묘비(24시간) > 24시간이므로,
 *      클라이언트가 들고 있는 동안에는 지워진 방의 요청이 '기록 없음'으로 보여 다시 실행되는 일이 없다.
 *    - 기록에는 원문·초대 코드·IP가 없다. 방 삭제와 같은 트랜잭션에서 바뀌므로 기존 삭제 정책(원문 즉시 삭제·집계 24시간)을 따른다.
 *    - DB 파일에 있으므로 서버 재시작 뒤에도 복구된다(':memory:' 제외).
 * R6 클라이언트(apps/client):
 *    - 보내기 전에 보류 기록 {requestKey, kind, gameId, params, at, 주인 탭}을 저장소에 적는다(원문 없음). 저장소를 못 쓰면 탭 메모리에만 두고,
 *      '이 브라우저에서는 새로 고치거나 탭을 닫으면 좌석으로 돌아오지 못할 수 있어요'라고 안내한다.
 *    - 응답을 기다리는 화면이 살아 있는 동안: 끊겨도 다시 연결되면 같은 키·같은 내용으로 다시 보낸다(기존 백오프·RATE_LIMITED 재시도 규칙).
 *      확정 응답(joined, 또는 RATE_LIMITED가 아닌 거절)을 받으면 기록을 정리한다(joined면 좌석을 먼저 저장).
 *    - 사용자가 화면을 떠나면(의도한 떠남) 자동 재전송을 멈춘다. 기록은 남긴다(이미 실행됐으면 좌석을 되찾을 수 있게).
 *    - 주인 탭이 기다리지 않는 기록(떠남·새로 고침·탭 닫힘)은 다음에 그 기록을 다루는 화면(앱 시작·종료 화면·입장 화면)이 recover로
 *      확인만 한다: 찾으면 좌석 저장, REQUEST_EXPIRED면 기록 삭제, REQUEST_NOT_FOUND면 abandon=true로 다시 실행되지 않게 한 뒤 삭제.
 *      주인 탭이 아직 기다리는 기록은 건드리지 않는다. 기록의 at은 처음 적은 시각(보관 기준)이고, 주인 탭은 따로 touchedAt을 5초마다
 *      갱신한다. 20초 동안 갱신이 없거나 주인 탭이 released(떠남·pagehide)로 표시하면 주인 없음이다.
 *    - (7단계 보강) PENDING_REQUEST_TTL_MS를 넘긴 기록(기기 시계가 크게 바뀐 경우 포함)은 지우지 않고 '확인만' 한다: 다시 보내지 않고
 *      recover로만 확인한다(recover는 실행하지 않으므로 언제나 안전하다). 말없이 지우면 '상대가 열었다'로 잘못 판단할 수 있다.
 *      7일을 넘긴 기록만 지운다.
 *    - 새 판: 이 기기에 확인되지 않은 새 판 요청이 남아 있는 동안 종료 화면은 '확인 중'으로 두고 코드 입장([들어가기])을 보이지 않는다.
 *      확인 결과 이 기기 요청이 그 새 판을 만들었으면 그 좌석으로, 아니면(상대가 엶) 코드 입장을 보인다.
 *      코드 입장 화면도 입장 전에 이 기기의 미확인 기록을 먼저 확인한다(내가 연 방에 일반 입장으로 상대 몫 좌석을 차지하지 않게).
 * R7 동시 요청의 결과:
 *    - 같은 탭 연타·재연결 재전송: 같은 기록·같은 키 → 한 번만 실행.
 *    - 같은 기기 두 탭의 새 판: 끝난 방 하나에 대한 새 판 요청 키를 기기 저장소에서 공유한다(먼저 적힌 키를 다른 탭도 씀) → 한 좌석.
 *      거의 동시에 적어 키가 둘이 되면 진 키는 REMATCH_EXISTS를 받고, 그 탭은 남은 키를 recover로 확인해 같은 좌석으로 간다.
 *    - 두 참가자의 동시 새 판: 서버가 한 번만 만든다(진 쪽 REMATCH_EXISTS). 진 쪽은 자기 기기 기록이 모두 확인된 뒤 그 코드로 일반 입장(B 좌석).
 *    - 같은 기기 두 탭의 같은 코드 입장: 코드별 입장 키를 기기 저장소에서 공유 → 한 좌석. 거의 동시에 적어 키가 둘이 되면 진 키는
 *      ROOM_FULL을 받고, 그 탭은 실패 화면 전에 이 기기의 그 코드 좌석과 남은 키를 recover(실행 없음)로 확인해 같은 좌석으로 간다(최대 1.5초).
 *    - (7단계 보강) 기기 공유 기록은 탭 사이 잠금(Web Locks 'wm:req:<목적>', 기록을 읽고 쓰는 동안만)이 있으면 차례로 연다.
 *      탭 사이 저장소 전파가 비동기라 잠금만으로 키 하나를 보장하지 못하므로 위의 '진 키 → recover 확인'이 보장이다.
 * R8 전송 계층(apps/server/src/ws.ts):
 *    - recovered(재실행 없이 복구)인 create는 IP 방 생성 수에 세지 않는다. 방 생성 창·join 실패 창이 찼어도 같은 키의 'done' 기록
 *      (같은 지문)은 실행 없이 돌려주고, 같은 키 + 다른 내용·묘비도 REQUEST_KEY_REUSED·REQUEST_EXPIRED로 답한다. 기록이 없을 때만 RATE_LIMITED다.
 *    - REQUEST_NOT_FOUND·REQUEST_EXPIRED·REQUEST_KEY_REUSED는 join 실패 수에 세지 않는다(256비트 키라 추측이 의미 없다).
 *    - recover{abandon}이 새 'abandoned' 기록을 남기는 것은 IP당 ABANDON_WINDOW_MS 창에 MAX_ABANDONS_PER_WINDOW개까지(넘으면 RATE_LIMITED, 저장 안 함).
 *    - 모든 메시지는 기존 토큰 버킷·IP 버킷을 쓴다. 로그에는 키·해시를 남기지 않는다.
 * R9 범위 밖: 시작 전 좌석 반납(leave)은 별도 과제다. abandon은 '실행되지 않은 요청을 다시 실행되지 않게' 할 뿐 이미 앉은 좌석을 비우지 않는다.
 */
import type { DatabaseSync } from 'node:sqlite';

export type SeatId = string;

export interface Clock {
  now(): number;
}

/** 좌석당 저장 명령 상한(같은 방). 넘으면 RoomError TOO_MANY_COMMANDS(저장 안 함). 방을 닫는 명령만 예외(핵심 규칙 2) */
export const MAX_COMMANDS_PER_SEAT = 2000;

/** 요청 키 형식(R1): 32바이트 base64url, 정확히 43자 */
export const REQUEST_KEY_RE = /^[A-Za-z0-9_-]{43}$/;
/** 'purged'·'abandoned' 요청 기록(묘비) 보관 시간(R5) */
export const REQUEST_TOMBSTONE_MS = 24 * 60 * 60 * 1000;
/** 클라이언트가 보류 요청 기록을 들고 있는 최대 시간(R5·R6) */
export const PENDING_REQUEST_TTL_MS = 24 * 60 * 60 * 1000;
/** recover{abandon}으로 새 묘비를 남기는 IP당 창과 상한(R8) */
export const ABANDON_WINDOW_MS = 10 * 60 * 1000;
export const MAX_ABANDONS_PER_WINDOW = 20;

/** 좌석 복구 계약 v2의 오류 코드(RoomError.code, 전송 계층 error.code) */
export const REQUEST_ERROR_CODES = ['REQUEST_KEY_REUSED', 'REQUEST_EXPIRED', 'REQUEST_NOT_FOUND'] as const;
export type RequestErrorCode = (typeof REQUEST_ERROR_CODES)[number];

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
  /**
   * 좌석 복구 계약 v2: true면 이 결과는 새로 실행한 것이 아니라 같은 requestKey의 이전 실행(R3 (a))이나 recover(R4)로
   * 되찾은 좌석이다. 새 실행·resume에서는 빠진다(undefined).
   */
  recovered?: boolean;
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
  /** requestKey가 있으면 좌석 복구 계약 v2(R1~R3)로 멱등 처리한다 */
  create(gameId: string, options: unknown, requester: Requester | null, requestKey?: string): JoinResult;
  /** requestKey가 있으면 좌석 복구 계약 v2(R1~R3)로 멱등 처리한다 */
  join(gameId: string, code: string, requestKey?: string): JoinResult;
  resume(gameId: string, roomId: string, reconnectKey: string): JoinResult;
  /** 좌석 복구 계약 v2 R4: 실행하지 않고 요청 키의 결과만 되찾는다. 없으면 REQUEST_NOT_FOUND(abandon이면 묘비를 남김) */
  recover(gameId: string, requestKey: string, abandon: boolean): JoinResult;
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
 * code 예: ROOM_NOT_FOUND, ROOM_FULL, ROOM_CLOSED, BAD_KEY, BAD_REQUEST, UNKNOWN_GAME, COMMAND_ID_REUSED, TOO_MANY_COMMANDS,
 * 그리고 좌석 복구 계약 v2의 REQUEST_KEY_REUSED·REQUEST_EXPIRED·REQUEST_NOT_FOUND.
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
// 다시 create/join/resume/recover 하면 새 좌석으로 다시 묶인다(예: 새 판, 되찾은 좌석).
// create·join의 requestKey와 recover는 파일 머리의 '좌석 복구 계약 v2'(R1~R9)를 따른다.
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
  /** requestKey: 좌석 복구 계약 v2 R1(화면은 항상 보낸다). 같은 요청을 다시 보낼 때는 같은 키·같은 options */
  | { t: 'create'; reqId: string; gameId: string; options?: unknown; requestKey?: string }
  /** requestKey: 좌석 복구 계약 v2 R1(화면은 항상 보낸다). 같은 요청을 다시 보낼 때는 같은 키·같은 code */
  | { t: 'join'; reqId: string; gameId: string; code: string; requestKey?: string }
  | { t: 'resume'; reqId: string; gameId: string; roomId: string; reconnectKey: string }
  /** 좌석 복구 계약 v2 R4: 실행하지 않고 결과만 되찾는다. 성공하면 joined(result.recovered = true), 아니면 error */
  | { t: 'recover'; reqId: string; gameId: string; requestKey: string; abandon?: boolean }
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
