/**
 * room-core 공통 계약 (고정됨 — 변경은 통합 책임자만 한다)
 *
 * room-core는 "방 생성·입장·복귀·명령 중복 방지"만 책임진다.
 * 게임별 비밀 상태·타이머·보관 기한·역할별 뷰는 GameAdapter가 소유한다.
 *
 * 핵심 불변식
 *  - 발신 좌석(seatId)은 언제나 접속 세션에서 확인한다. 봉투(payload)에 적힌 좌석/역할은 믿지 않는다.
 *  - 같은 좌석의 같은 commandId 재전송 → 처음 처리한 영수증을 그대로 돌려준다 (duplicate: true).
 *  - 중복 확인은 버전 검사보다 먼저 한다.
 *  - expectedVersion !== 현재 version → status 'stale' 영수증 + 그 좌석에 허용된 최신 뷰.
 *    (stale 영수증도 저장되므로 같은 commandId 재전송은 같은 stale 영수증을 받는다. 재시도는 새 commandId로.)
 *  - 승인된 변경은 한 번만 커밋(version += 1, SQLite 저장)하고, 연결된 모든 좌석에 "그 좌석의" 뷰를 발행한다.
 *    단, 그 좌석의 뷰가 직전에 보낸 것과 같으면(최상위 serverNow 제외) 보내지 않는다 — 다른 좌석의 행동이
 *    메시지 수·시각으로 새어 나가는 부수 채널을 막는다. 그래서 클라이언트의 version은 뒤처질 수 있고,
 *    그때 보낸 명령은 stale 영수증(최신 뷰·currentVersion 포함)을 받아 새 commandId로 재시도한다.
 *  - 다른 좌석의 숨은 정보를 내려보낸 뒤 화면에서 가리는 방식은 금지. view(state, seatId)가 반환한 것만 보낸다.
 *  - 방 코드는 좌석 소유권이 아니다. 코드로는 "새 좌석"만 만들 수 있고, 기존 좌석 복귀는 reconnectKey로만 한다.
 *  - 게임별 네임스페이스: 모든 키는 (gameId, roomId)로 분리된다. 방 코드는 gameId 안에서만 유일하다.
 */

export type GameId = string;
export type RoomId = string;
export type SeatId = string;

/** 공통 명령 봉투 */
export interface CommandEnvelope {
  gameId: GameId;
  roomId: RoomId;
  /** 클라이언트가 생성하는 고유 ID (UUID 권장, 1~64자 [A-Za-z0-9_-]) */
  commandId: string;
  /** 클라이언트가 마지막으로 본 상태 버전 */
  expectedVersion: number;
  type: string;
  payload: unknown;
}

/** 입장/복귀 결과 */
export interface JoinResult<V = unknown> {
  gameId: GameId;
  roomId: RoomId;
  roomCode: string;
  seatId: SeatId;
  /** 좌석별 재접속 키. 서버는 해시만 저장한다. 복귀(resume) 때는 같은 키를 그대로 반환한다(클라이언트가 이미 가짐). */
  reconnectKey: string;
  version: number;
  view: V;
}

export type ReceiptStatus = 'accepted' | 'rejected' | 'stale';

export interface CommandReceipt<V = unknown> {
  commandId: string;
  status: ReceiptStatus;
  /** rejected/stale일 때의 기계용 코드 (예: 'stale-version', 'not-your-turn') */
  code?: string;
  /** 사람에게 보여 줄 한국어 메시지 */
  message?: string;
  /** 이 영수증이 만들어진 시점의 버전(accepted면 커밋 후 버전) */
  version: number;
  /** 어댑터가 돌려준 부가 결과 (선택) */
  result?: unknown;
  /** 재전송에 대한 응답이면 true */
  duplicate?: boolean;
  /** stale/duplicate일 때 그 좌석의 최신 뷰 (accepted/rejected일 때는 별도 'state' 메시지로 온다) */
  view?: V;
  /** view와 함께 오는 현재 버전 */
  currentVersion?: number;
}

/* ───────────────────────── WebSocket 메시지 (JSON 텍스트 프레임) ───────────────────────── */

/** 클라이언트 → 서버 */
export type ClientMessage =
  | { t: 'create'; reqId: string; gameId: GameId; nickname: string }
  | { t: 'join'; reqId: string; gameId: GameId; roomCode: string; nickname: string }
  | { t: 'resume'; reqId: string; gameId: GameId; roomId: RoomId; seatId: SeatId; reconnectKey: string }
  | { t: 'command'; envelope: CommandEnvelope }
  | { t: 'export'; reqId: string }
  | { t: 'ping'; clientTime: number };

/** 서버 → 클라이언트 */
export type ServerMessage<V = unknown> =
  | { t: 'joined'; reqId: string; result: JoinResult<V>; serverNow: number }
  | { t: 'join-error'; reqId: string; code: JoinErrorCode; message: string }
  | { t: 'receipt'; receipt: CommandReceipt<V>; serverNow: number }
  /** 상태가 커밋될 때마다(또는 접속 직후) 그 좌석의 뷰를 발행 */
  | { t: 'state'; version: number; view: V; serverNow: number }
  /** data가 null이면 내보내기 실패(게임이 지원하지 않거나 오류) */
  | { t: 'export'; reqId: string; data: unknown | null }
  | { t: 'pong'; clientTime: number; serverNow: number }
  /** 같은 좌석이 다른 연결에서 복귀하면 이전 연결은 이 메시지를 받고 닫힌다 */
  | { t: 'replaced'; message: string }
  | { t: 'error'; code: ServerErrorCode; message: string };

/** {t:'error'} 코드 (연결 수준 오류) */
export type ServerErrorCode =
  | 'bad-json'
  | 'bad-message'
  | 'too-large'
  | 'no-session'
  | 'rate-limited'
  | 'internal'
  | 'room-expired';

export type JoinErrorCode =
  | 'unknown-game'
  | 'room-not-found'
  | 'room-full'
  | 'join-closed'
  | 'bad-nickname'
  | 'bad-key'
  | 'bad-request'
  | 'rate-limited'
  | 'internal';

/* ───────────────────────── 게임 어댑터 ───────────────────────── */

export interface CreateContext {
  roomId: RoomId;
  roomCode: string;
  hostSeatId: SeatId;
  hostNickname: string;
  /** 방마다 서버가 생성하는 난수 시드 (재현을 위해 저장됨) */
  seed: string;
  now: number;
}

export type AdapterCommandResult<S> =
  | { ok: true; state: S; result?: unknown }
  | { ok: false; code: string; message: string };

/**
 * 게임 규칙 어댑터. 모든 메서드는 순수 함수여야 한다(입력 state를 변경하지 말 것).
 * now는 서버 시계(ms, epoch). 어댑터는 Date.now()를 직접 부르지 않는다.
 */
export interface GameAdapter<S = unknown, V = unknown> {
  readonly gameId: GameId;
  readonly minSeats: number;
  readonly maxSeats: number;
  /** 마지막 활동 이후 방을 보관하는 기간(ms). 지나면 room-core가 방·좌석·영수증을 삭제한다. */
  readonly retentionMs: number;

  createState(ctx: CreateContext): S;
  /** 새 좌석 입장 가능 여부 (예: 로비가 아니면 거절) */
  canJoin(state: S): { ok: true } | { ok: false; code: JoinErrorCode; message: string };
  /** 새 좌석을 게임 상태에 등록 */
  join(state: S, seat: { seatId: SeatId; nickname: string }, now: number): S;
  /** 접속 상태 변화. 변화가 없으면 null. */
  presence(state: S, seatId: SeatId, connected: boolean, now: number): S | null;
  /** 명령 처리. 호출 전 room-core가 tick(now)를 먼저 적용해 둔다. */
  command(state: S, seatId: SeatId, type: string, payload: unknown, now: number): AdapterCommandResult<S>;
  /** 시간 경과 처리. 변화가 없으면 null. */
  tick(state: S, now: number): S | null;
  /** 다음에 tick이 필요한 시각(ms). 없으면 null. */
  nextWakeAt(state: S): number | null;
  /** 좌석별 뷰. 이 좌석에 허용된 정보만 담아야 한다. */
  view(state: S, seatId: SeatId, now: number): V;
  /** 외부 내보내기용 데이터 (원문 공개 전에는 공개 상황·쟁점·규칙·두 장만) */
  exportFor?(state: S, seatId: SeatId, now: number): unknown;
}

/** 닉네임 규칙(공통): NFC 정규화 후 1~12 글자, 제어문자 금지 */
export const NICKNAME_MAX_GRAPHEMES = 12;
/** WebSocket 메시지 최대 크기(바이트) */
export const MAX_MESSAGE_BYTES = 16 * 1024;
