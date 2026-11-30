/**
 * @de/room-core 공개 API.
 * 게임과 무관한 방 생성·입장·복귀·명령 중복 방지. 게임 규칙은 GameAdapter로 등록한다.
 *
 * 클라이언트(브라우저)는 이 파일이 아니라 '@de/room-core/contract'만 import 한다
 * (이 파일은 node:sqlite·ws 등 서버 전용 모듈을 끌어온다).
 */
export * from './contract';
export {
  RoomManager,
  type AnyGameAdapter,
  type Logger,
  type MessageSink,
  type RoomManagerOptions,
  type RoomSnapshot,
  type Scheduler,
  type Session,
  type SessionResult,
} from './manager';
export {
  RoomStore,
  type LoadedRoom,
  type ReceiptRow,
  type RoomRow,
  type RoomUpdate,
  type SeatRow,
} from './store';
export {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  SEAT_ID_PREFIX,
  defaultRandomBytes,
  generateReconnectKey,
  generateRoomCode,
  generateRoomId,
  generateSeatId,
  generateSeed,
  hashKey,
  normalizeRoomCode,
  verifyKey,
  type RandomBytes,
} from './ids';
export { countGraphemes, normalizeNickname, type NicknameCheck } from './nickname';
export {
  attachWebSocket,
  type AttachOptions,
  type RateLimitOptions,
  type WebSocketAttachment,
} from './ws';
