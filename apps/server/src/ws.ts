/**
 * WebSocket 전송 계층(room-core 계약 프로토콜 v1).
 *
 * - 연결마다 좌석 하나에 묶인다(joined/resumed 이후). 다시 create/join/resume 하면 새 좌석으로 다시 묶인다.
 * - 같은 좌석에 여러 연결(두 탭)을 허용하고, 뷰는 모두에게 발행한다.
 * - 좌석의 접속 상태(presence)가 바뀌면 같은 버전으로 뷰를 다시 발행한다.
 * - 방이 완전히 삭제되면 묶인 연결에 gone을 보내고 묶음을 푼다.
 * - 로그에는 메시지 본문·페이로드를 남기지 않는다(코드만).
 *
 * ARCHITECTURE 9.1
 * - S3: 연결마다 마지막으로 발행(push)한 뷰의 지문(serverNow 제외)을 기억하고, 같으면 다시 보내지 않는다.
 *   (상대가 손 내밀기를 숨기는 등 내 뷰가 바뀌지 않는 변경이 '같은 뷰 한 번 더'로 드러나지 않게) cmdResult의 뷰는 그대로 보낸다.
 * - S4·S5: 대입·자원 고갈 제한(limits로 조정, 기본값 DEFAULT_LIMITS). 넘으면 error code RATE_LIMITED(저장 안 함).
 *   IP당 동시 연결 수, 연결당 토큰 버킷(ping 제외), IP당 방 생성 수, IP당 join 실패 수(넘으면 창이 지날 때까지 조회 없이 거절),
 *   연결당 join 실패가 일정 수에 닿으면 연결을 닫는다. 역방향 프록시 뒤에서는 모든 연결이 한 IP로 보인다(한 호스트·LAN 배치 전제).
 * - N1(4단계 재검증): 다시 붙기로 연결당 토큰 버킷을 우회하지 못하게 한다.
 *   (1) 끊긴 연결의 버킷 잔량을 IP 상태에 남기고(같은 IP에서 끊긴 연결 중 가장 적은 잔량, 시간이 지나면 다시 참),
 *       같은 IP의 새 연결은 가득 찬 버킷이 아니라 그 잔량에서 시작한다.
 *   (2) IP 공용 토큰 버킷(ipBucketCapacity·ipRefillPerSecond): ping을 뺀 모든 메시지(create·join·resume·cmd 포함)는
 *       연결 버킷과 IP 버킷에서 토큰을 하나씩 쓴다. 둘 중 하나라도 비면 RATE_LIMITED(어느 쪽에서도 쓰지 않음).
 * - S14: create·join·resume의 문자열 필드가 문자열이 아니면 BAD_REQUEST.
 */
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { WebSocket, WebSocketServer } from 'ws';
import {
  RoomError,
  type ClientMessage,
  type Clock,
  type Requester,
  type ServerMessage,
} from '../../../packages/room-core/src/contracts.ts';
import type { RoomCore } from '../../../packages/room-core/src/roomCore.ts';

const REQ_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const HEARTBEAT_MS = 30_000;

/** 전송 계층 제한(ARCHITECTURE 9.1 S4·S5) */
export interface TransportLimits {
  /** IP당 동시 WebSocket 연결 수. 넘으면 error RATE_LIMITED를 보내고 연결을 닫는다(1013) */
  maxConnectionsPerIp: number;
  /** 연결당 토큰 버킷 용량. ping을 뺀 메시지 하나에 토큰 1개 */
  bucketCapacity: number;
  /** 연결당 토큰 버킷이 초당 채워지는 양 */
  refillPerSecond: number;
  /**
   * IP 공용 토큰 버킷 용량(N1). 같은 IP의 모든 연결이 나눠 쓴다(ping 제외, 메시지 하나에 토큰 1개).
   * 연결을 여럿 열거나 다시 붙어도 IP 전체 빈도가 이 버킷을 넘지 못한다.
   */
  ipBucketCapacity: number;
  /** IP 공용 토큰 버킷이 초당 채워지는 양(N1) */
  ipRefillPerSecond: number;
  /** IP당 방 생성 제한 창(ms) */
  createWindowMs: number;
  /** 창 안에서 IP당 만들 수 있는 방 수 */
  maxCreatesPerWindow: number;
  /** IP당 join 실패 제한 창(ms) */
  joinFailWindowMs: number;
  /** 창 안에서 IP당 허용하는 join 실패(ROOM_NOT_FOUND·ROOM_FULL·ROOM_CLOSED) 수. 닿으면 창이 지날 때까지 조회 없이 RATE_LIMITED */
  maxJoinFailsPerWindow: number;
  /** 연결당 join 실패(제한으로 거절된 join 포함)가 이 수에 닿으면 연결을 닫는다(1008) */
  maxJoinFailsPerConnection: number;
  /** 제한 판정용 시계(ms). 기본 Date.now. 서버 시계(clock)와 따로 둔다(테스트의 가짜 서버 시계는 멈춰 있으므로) */
  now?: () => number;
}

/** 운영 기본값(ARCHITECTURE 9.1) */
export const DEFAULT_LIMITS: Readonly<TransportLimits> = Object.freeze({
  maxConnectionsPerIp: 50,
  bucketCapacity: 20,
  refillPerSecond: 5,
  // N1: 한 사람(탭 두세 개)의 정상 사용은 넉넉히 넘고, 연결 수십 개로 나눠 보내는 폭주는 막는 값
  ipBucketCapacity: 60,
  ipRefillPerSecond: 20,
  createWindowMs: 10 * 60 * 1000,
  maxCreatesPerWindow: 20,
  joinFailWindowMs: 60 * 1000,
  maxJoinFailsPerWindow: 10,
  maxJoinFailsPerConnection: 20,
});

/**
 * 테스트·E2E 전용: 한 IP(127.0.0.1)에서 방을 많이 만들고 명령을 몰아 보내는 시험용 넉넉한 값.
 * 운영 서버(main.ts 직접 실행)는 쓰지 않는다.
 */
export const RELAXED_LIMITS: Readonly<TransportLimits> = Object.freeze({
  maxConnectionsPerIp: 100_000,
  bucketCapacity: 1_000_000,
  refillPerSecond: 1_000_000,
  ipBucketCapacity: 1_000_000,
  ipRefillPerSecond: 1_000_000,
  createWindowMs: 10 * 60 * 1000,
  maxCreatesPerWindow: 1_000_000,
  joinFailWindowMs: 60 * 1000,
  maxJoinFailsPerWindow: 1_000_000,
  maxJoinFailsPerConnection: 1_000_000,
});

/** join 실패로 세는 코드 */
const JOIN_FAIL_CODES = new Set(['ROOM_NOT_FOUND', 'ROOM_FULL', 'ROOM_CLOSED']);

const LIMIT_MSG = {
  connections: '이 주소에서 연결이 너무 많아요. 다른 탭을 닫고 잠시 뒤 다시 시도해 주세요.',
  rate: '요청이 너무 잦아요. 잠시 뒤 다시 시도해 주세요.',
  creates: '방을 너무 많이 만들었어요. 잠시 뒤 다시 만들어 주세요.',
  joins: '입장 시도가 너무 많아요. 1분쯤 뒤에 다시 시도해 주세요.',
} as const;

interface Conn {
  id: number;
  ws: WebSocket;
  binding: Requester | null;
  alive: boolean;
  /** 연결한 IP(제한 판정용, 로그에 남기지 않는다) */
  ip: string;
  /** 토큰 버킷 */
  tokens: number;
  refilledAt: number;
  /** 이 연결의 join 실패 수 */
  joinFails: number;
  /** 제한으로 닫는 중: 이후 메시지는 처리하지 않는다 */
  closing: boolean;
  /** 마지막으로 발행(push)한 뷰의 지문(S3). 다른 방·좌석으로 다시 묶이면 비운다 */
  lastPush: { key: string; seatId: string; fp: string } | null;
}

/** 토큰 버킷 상태(잔량, 마지막으로 채운 시각) */
interface Bucket {
  tokens: number;
  at: number;
}

interface IpState {
  conns: number;
  /** 성공한 방 생성 시각들(창 안) */
  creates: number[];
  /** join 실패 시각들(창 안) */
  joinFails: number[];
  /** IP 공용 토큰 버킷(N1) */
  bucket: Bucket;
  /**
   * 끊긴 연결이 남긴 연결 버킷 잔량(N1). 같은 IP의 새 연결은 이 잔량(시간만큼 다시 찬 값)에서 시작한다.
   * 여러 연결이 끊기면 가장 적은 잔량을 남긴다. null이면 새 연결은 가득 찬 버킷으로 시작한다.
   */
  spare: Bucket | null;
}

/** 버킷을 지금 시각까지 채운 잔량(용량 상한) */
function refilled(b: Bucket, now: number, capacity: number, perSecond: number): number {
  const elapsed = Math.max(0, now - b.at);
  return Math.min(capacity, b.tokens + (elapsed * perSecond) / 1000);
}

/** 발행 뷰 지문: 방 버전 + serverNow를 뺀 뷰 */
function viewFingerprint(version: number, view: unknown): string {
  const body =
    view !== null && typeof view === 'object' && !Array.isArray(view) ? { ...(view as Record<string, unknown>), serverNow: 0 } : view;
  return createHash('sha256').update(JSON.stringify([version, body])).digest('base64');
}

function prune(times: number[], since: number): void {
  let i = 0;
  while (i < times.length && times[i] <= since) i++;
  if (i > 0) times.splice(0, i);
}

export interface Transport {
  /** 방에 접속 중인 좌석 집합(어댑터 presence 주입용) */
  presence(gameId: string, roomId: string): ReadonlySet<string>;
  /** 현재 연결 수(테스트·상태 확인용) */
  connectionCount(): number;
  close(): void;
}

export interface TransportOptions {
  wss: WebSocketServer;
  core: RoomCore;
  clock: Clock;
  log?: (line: string) => void;
  /** 제한값(빠진 항목은 DEFAULT_LIMITS) */
  limits?: Partial<TransportLimits>;
}

const roomKey = (gameId: string, roomId: string) => `${gameId}\u0000${roomId}`;

export function createTransport(opts: TransportOptions): Transport {
  const { wss, core, clock } = opts;
  const log = opts.log ?? ((line: string) => console.log(line));
  const limits: TransportLimits = { ...DEFAULT_LIMITS, ...(opts.limits ?? {}) };
  const limitNow = limits.now ?? (() => Date.now());
  const ips = new Map<string, IpState>();
  const conns = new Set<Conn>();
  /** roomKey → seatId → 연결들 */
  const rooms = new Map<string, Map<string, Set<Conn>>>();
  const pending = new Set<string>();
  let flushScheduled = false;
  let nextId = 1;
  let closed = false;

  function sendTo(conn: Conn, msg: ServerMessage): void {
    if (conn.ws.readyState !== conn.ws.OPEN) return;
    try {
      conn.ws.send(JSON.stringify(msg));
    } catch {
      // 끊어지는 중인 연결은 무시
    }
  }

  function seatConns(gameId: string, roomId: string): Map<string, Set<Conn>> | undefined {
    return rooms.get(roomKey(gameId, roomId));
  }

  /** 좌석에서 연결을 떼어 낸다. 그 좌석의 마지막 연결이었으면 true(접속 상태 변화) */
  function unbind(conn: Conn): Requester | null {
    const b = conn.binding;
    if (!b) return null;
    conn.binding = null;
    conn.lastPush = null;
    const key = roomKey(b.gameId, b.roomId);
    const seats = rooms.get(key);
    const set = seats?.get(b.seatId);
    if (!seats || !set) return null;
    set.delete(conn);
    if (set.size > 0) return null;
    seats.delete(b.seatId);
    if (seats.size === 0) rooms.delete(key);
    return b;
  }

  /** 연결을 좌석에 묶는다. 그 좌석의 첫 연결이면 true(접속 상태 변화) */
  function bind(conn: Conn, r: Requester): boolean {
    const prev = unbind(conn);
    if (prev) schedule(prev.gameId, prev.roomId);
    conn.binding = { gameId: r.gameId, roomId: r.roomId, seatId: r.seatId };
    conn.lastPush = null;
    const key = roomKey(r.gameId, r.roomId);
    let seats = rooms.get(key);
    if (!seats) {
      seats = new Map();
      rooms.set(key, seats);
    }
    let set = seats.get(r.seatId);
    if (!set) {
      set = new Set();
      seats.set(r.seatId, set);
    }
    const first = set.size === 0;
    set.add(conn);
    return first;
  }

  /** 방 뷰 재발행 예약(같은 동기 구간의 여러 변경을 한 번에, 명령 응답 뒤에 보낸다) */
  function schedule(gameId: string, roomId: string): void {
    pending.add(roomKey(gameId, roomId));
    if (flushScheduled) return;
    flushScheduled = true;
    queueMicrotask(flush);
  }

  function flush(): void {
    flushScheduled = false;
    const keys = [...pending];
    pending.clear();
    for (const key of keys) {
      const [gameId, roomId] = key.split('\u0000');
      publishRoom(gameId, roomId);
    }
  }

  function publishRoom(gameId: string, roomId: string): void {
    const seats = seatConns(gameId, roomId);
    if (!seats) return;
    const key = roomKey(gameId, roomId);
    for (const [seatId, set] of [...seats]) {
      let snap: ReturnType<RoomCore['snapshot']>;
      try {
        snap = core.snapshot(gameId, roomId, seatId);
      } catch (e) {
        log(`[ws] 뷰 생성 오류 code=${e instanceof RoomError ? e.code : 'INTERNAL'}`);
        continue;
      }
      const fp = snap === null ? '' : viewFingerprint(snap.version, snap.view);
      for (const conn of [...set]) {
        if (snap === null) {
          sendTo(conn, { t: 'gone', gameId, roomId });
          unbind(conn);
        } else {
          // S3: 이 연결에 마지막으로 발행한 뷰와 같으면(serverNow만 다르면) 다시 보내지 않는다
          const last = conn.lastPush;
          if (last && last.key === key && last.seatId === seatId && last.fp === fp) continue;
          sendTo(conn, { t: 'view', gameId, roomId, version: snap.version, view: snap.view });
          conn.lastPush = { key, seatId, fp };
        }
      }
    }
  }

  // ---- 제한(S4·S5) ----

  function ipState(ip: string): IpState {
    let st = ips.get(ip);
    if (!st) {
      st = { conns: 0, creates: [], joinFails: [], bucket: { tokens: limits.ipBucketCapacity, at: limitNow() }, spare: null };
      ips.set(ip, st);
    }
    return st;
  }

  /**
   * 연결이 없고 창 기록이 비었으며 두 버킷이 다시 가득 찬 IP 상태는 지운다
   * (지운 뒤 새로 만들어도 같은 상태: 가득 찬 버킷, 잔량 없음).
   */
  function dropIpIfIdle(ip: string): void {
    const st = ips.get(ip);
    if (!st) return;
    const t = limitNow();
    prune(st.creates, t - limits.createWindowMs);
    prune(st.joinFails, t - limits.joinFailWindowMs);
    if (st.spare && refilled(st.spare, t, limits.bucketCapacity, limits.refillPerSecond) >= limits.bucketCapacity) st.spare = null;
    const ipFull = refilled(st.bucket, t, limits.ipBucketCapacity, limits.ipRefillPerSecond) >= limits.ipBucketCapacity;
    if (st.conns <= 0 && st.creates.length === 0 && st.joinFails.length === 0 && st.spare === null && ipFull) ips.delete(ip);
  }

  /** 연결 버킷과 IP 공용 버킷에서 토큰을 하나씩 쓴다. 어느 하나라도 모자라면 쓰지 않고 false */
  function takeToken(conn: Conn): boolean {
    const t = limitNow();
    conn.tokens = refilled({ tokens: conn.tokens, at: conn.refilledAt }, t, limits.bucketCapacity, limits.refillPerSecond);
    conn.refilledAt = t;
    const st = ipState(conn.ip);
    st.bucket = { tokens: refilled(st.bucket, t, limits.ipBucketCapacity, limits.ipRefillPerSecond), at: t };
    if (conn.tokens >= 1 && st.bucket.tokens >= 1) {
      conn.tokens -= 1;
      st.bucket.tokens -= 1;
      return true;
    }
    return false;
  }

  /** 새 연결의 시작 잔량: 같은 IP에서 끊긴 연결이 남긴 잔량(시간만큼 다시 찬 값), 없으면 가득 */
  function startTokens(st: IpState, t: number): number {
    return st.spare ? refilled(st.spare, t, limits.bucketCapacity, limits.refillPerSecond) : limits.bucketCapacity;
  }

  /** 끊긴 연결의 잔량을 IP 상태에 남긴다(이미 남은 것보다 적을 때만) */
  function keepSpare(conn: Conn): void {
    const st = ips.get(conn.ip);
    if (!st) return;
    const t = limitNow();
    const mine = refilled({ tokens: conn.tokens, at: conn.refilledAt }, t, limits.bucketCapacity, limits.refillPerSecond);
    const kept = st.spare ? refilled(st.spare, t, limits.bucketCapacity, limits.refillPerSecond) : limits.bucketCapacity;
    st.spare = { tokens: Math.min(mine, kept), at: t };
  }

  /** join 실패 하나를 센다(IP 창 + 연결). 연결 상한에 닿으면 true */
  function countJoinFail(conn: Conn, recordForIp: boolean): boolean {
    if (recordForIp) ipState(conn.ip).joinFails.push(limitNow());
    conn.joinFails += 1;
    return conn.joinFails >= limits.maxJoinFailsPerConnection;
  }

  function closeForLimit(conn: Conn, code: number, reason: string): void {
    conn.closing = true;
    try {
      conn.ws.close(code, reason);
    } catch {
      conn.ws.terminate();
    }
  }

  const unsubscribe = core.onRoomChanged((gameId, roomId) => schedule(gameId, roomId));

  function errorReply(conn: Conn, reqId: string | undefined, code: string, message: string): void {
    sendTo(conn, reqId === undefined ? { t: 'error', code, message } : { t: 'error', reqId, code, message });
  }

  function handleJoinLike(conn: Conn, reqId: string, run: () => ReturnType<RoomCore['create']>): void {
    const result = run();
    const r: Requester = { gameId: result.gameId, roomId: result.roomId, seatId: result.seatId };
    const first = bind(conn, r);
    // 접속 상태를 반영한 뷰로 바꿔 보낸다
    const snap = core.snapshot(r.gameId, r.roomId, r.seatId);
    if (snap) {
      result.version = snap.version;
      result.view = snap.view;
    }
    sendTo(conn, { t: 'joined', reqId, result });
    if (first) schedule(r.gameId, r.roomId);
  }

  function onMessage(conn: Conn, data: unknown, isBinary: boolean): void {
    if (conn.closing) return;
    if (isBinary) {
      if (!takeToken(conn)) return errorReply(conn, undefined, 'RATE_LIMITED', LIMIT_MSG.rate);
      errorReply(conn, undefined, 'BAD_REQUEST', '텍스트(JSON) 메시지만 받을 수 있어요.');
      return;
    }
    let msg: unknown;
    try {
      msg = JSON.parse(String(data));
    } catch {
      if (!takeToken(conn)) return errorReply(conn, undefined, 'RATE_LIMITED', LIMIT_MSG.rate);
      errorReply(conn, undefined, 'BAD_JSON', 'JSON 형식이 아니에요.');
      return;
    }
    const obj = typeof msg === 'object' && msg !== null && !Array.isArray(msg) ? (msg as Record<string, unknown>) : null;
    const reqId = obj && typeof obj.reqId === 'string' && REQ_ID_RE.test(obj.reqId) ? obj.reqId : undefined;
    // 토큰 버킷: ping을 뺀 모든 메시지(형식이 틀린 것 포함)에 토큰 1개
    if (!(obj && obj.t === 'ping') && !takeToken(conn)) {
      errorReply(conn, reqId, 'RATE_LIMITED', LIMIT_MSG.rate);
      return;
    }
    if (!obj) {
      errorReply(conn, undefined, 'BAD_REQUEST', '요청 형식이 올바르지 않아요.');
      return;
    }
    const m = obj;
    const t = m.t;
    const known = t === 'create' || t === 'join' || t === 'resume' || t === 'cmd' || t === 'ping';
    if (!known) {
      errorReply(conn, reqId, 'UNKNOWN_TYPE', '알 수 없는 메시지 종류예요.');
      return;
    }
    if (reqId === undefined) {
      errorReply(conn, undefined, 'BAD_REQUEST', 'reqId(1~64자)가 필요해요.');
      return;
    }
    const cm = m as ClientMessage;
    try {
      switch (cm.t) {
        case 'ping':
          sendTo(conn, { t: 'pong', reqId, serverNow: clock.now() });
          return;
        case 'create': {
          if (typeof cm.gameId !== 'string') throw new RoomError('BAD_REQUEST', '게임 ID가 필요해요.');
          const st = ipState(conn.ip);
          const t0 = limitNow();
          prune(st.creates, t0 - limits.createWindowMs);
          if (st.creates.length >= limits.maxCreatesPerWindow) throw new RoomError('RATE_LIMITED', LIMIT_MSG.creates);
          const gameId = cm.gameId;
          handleJoinLike(conn, reqId, () => core.create(gameId, cm.options, conn.binding));
          // 만들어진 방만 센다(실패한 요청은 위 토큰 버킷이 막는다)
          st.creates.push(t0);
          return;
        }
        case 'join': {
          if (typeof cm.gameId !== 'string' || typeof cm.code !== 'string') {
            throw new RoomError('BAD_REQUEST', '게임 ID와 초대 코드가 필요해요.');
          }
          const st = ipState(conn.ip);
          prune(st.joinFails, limitNow() - limits.joinFailWindowMs);
          if (st.joinFails.length >= limits.maxJoinFailsPerWindow) {
            // 창이 지날 때까지 코드를 조회하지 않는다(대입 차단). 이 거절도 연결의 실패로 센다
            const tooMany = countJoinFail(conn, false);
            errorReply(conn, reqId, 'RATE_LIMITED', LIMIT_MSG.joins);
            if (tooMany) closeForLimit(conn, 1008, 'too many failed joins');
            return;
          }
          const gameId = cm.gameId;
          const code = cm.code;
          try {
            handleJoinLike(conn, reqId, () => core.join(gameId, code));
          } catch (e) {
            if (e instanceof RoomError && JOIN_FAIL_CODES.has(e.code)) {
              const tooMany = countJoinFail(conn, true);
              errorReply(conn, reqId, e.code, e.message);
              if (tooMany) closeForLimit(conn, 1008, 'too many failed joins');
              return;
            }
            throw e;
          }
          return;
        }
        case 'resume': {
          if (typeof cm.gameId !== 'string' || typeof cm.roomId !== 'string' || typeof cm.reconnectKey !== 'string') {
            throw new RoomError('BAD_REQUEST', '게임 ID, 방 ID와 재접속 키가 필요해요.');
          }
          const { gameId, roomId, reconnectKey } = cm;
          handleJoinLike(conn, reqId, () => core.resume(gameId, roomId, reconnectKey));
          return;
        }
        case 'cmd': {
          if (!conn.binding) throw new RoomError('NOT_BOUND', '먼저 방에 들어가야 해요.');
          const response = core.command(conn.binding, cm.env);
          sendTo(conn, { t: 'cmdResult', reqId, response });
          if (response.view === null) {
            // 방이 이미 삭제됨
            const b = conn.binding;
            if (b) {
              sendTo(conn, { t: 'gone', gameId: b.gameId, roomId: b.roomId });
              unbind(conn);
            }
          }
          return;
        }
      }
    } catch (e) {
      if (e instanceof RoomError) {
        if (e.code === 'INTERNAL') log(`[ws] 처리 오류 t=${cm.t} code=INTERNAL`);
        errorReply(conn, reqId, e.code, e.message);
      } else {
        log(`[ws] 예기치 못한 오류 t=${cm.t}`);
        errorReply(conn, reqId, 'INTERNAL', '서버 내부 오류예요. 잠시 뒤 다시 시도해 주세요.');
      }
    }
  }

  wss.on('connection', (ws: WebSocket, req?: IncomingMessage) => {
    if (closed) {
      ws.close(1001, 'server closing');
      return;
    }
    const ip = req?.socket?.remoteAddress ?? 'unknown';
    const st = ipState(ip);
    if (st.conns >= limits.maxConnectionsPerIp) {
      // IP당 동시 연결 상한: 알리고 닫는다(이 연결은 세지 않는다)
      ws.on('error', () => {});
      try {
        ws.send(JSON.stringify({ t: 'error', code: 'RATE_LIMITED', message: LIMIT_MSG.connections } satisfies ServerMessage));
      } catch {
        // 무시
      }
      ws.close(1013, 'too many connections');
      return;
    }
    st.conns += 1;
    const t0 = limitNow();
    const conn: Conn = {
      id: nextId++,
      ws,
      binding: null,
      alive: true,
      ip,
      // N1: 다시 붙어도 가득 찬 버킷으로 시작하지 않는다(같은 IP에서 끊긴 연결의 잔량을 이어받음)
      tokens: startTokens(st, t0),
      refilledAt: t0,
      joinFails: 0,
      closing: false,
      lastPush: null,
    };
    conns.add(conn);
    ws.on('pong', () => {
      conn.alive = true;
    });
    ws.on('message', (data, isBinary) => onMessage(conn, data, isBinary));
    ws.on('close', () => {
      conns.delete(conn);
      const ipst = ips.get(conn.ip);
      if (ipst) ipst.conns -= 1;
      keepSpare(conn);
      dropIpIfIdle(conn.ip);
      const left = unbind(conn);
      if (left && !closed) schedule(left.gameId, left.roomId);
    });
    ws.on('error', () => {
      // close 이벤트에서 정리한다
    });
  });

  const heartbeat = setInterval(() => {
    // 창이 지난 IP 기록 정리(연결이 없는 IP)
    for (const ip of [...ips.keys()]) dropIpIfIdle(ip);
    for (const conn of conns) {
      if (!conn.alive) {
        conn.ws.terminate();
        continue;
      }
      conn.alive = false;
      try {
        conn.ws.ping();
      } catch {
        // 무시
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  return {
    presence(gameId, roomId) {
      const seats = seatConns(gameId, roomId);
      return new Set(seats ? [...seats.keys()] : []);
    },
    connectionCount() {
      return conns.size;
    },
    close() {
      closed = true;
      clearInterval(heartbeat);
      unsubscribe();
      ips.clear();
      for (const conn of conns) {
        try {
          conn.ws.close(1001, 'server closing');
        } catch {
          conn.ws.terminate();
        }
      }
    },
  };
}
