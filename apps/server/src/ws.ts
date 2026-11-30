/**
 * WebSocket 전송 계층(room-core 계약 프로토콜 v1).
 *
 * - 연결마다 좌석 하나에 묶인다(joined/resumed 이후). 다시 create/join/resume 하면 새 좌석으로 다시 묶인다.
 * - 같은 좌석에 여러 연결(두 탭)을 허용하고, 뷰는 모두에게 발행한다.
 * - 좌석의 접속 상태(presence)가 바뀌면 같은 버전으로 뷰를 다시 발행한다.
 * - 방이 완전히 삭제되면 묶인 연결에 gone을 보내고 묶음을 푼다.
 * - 로그에는 메시지 본문·페이로드를 남기지 않는다(코드만).
 */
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

interface Conn {
  id: number;
  ws: WebSocket;
  binding: Requester | null;
  alive: boolean;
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
}

const roomKey = (gameId: string, roomId: string) => `${gameId}\u0000${roomId}`;

export function createTransport(opts: TransportOptions): Transport {
  const { wss, core, clock } = opts;
  const log = opts.log ?? ((line: string) => console.log(line));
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
    for (const [seatId, set] of [...seats]) {
      let snap: ReturnType<RoomCore['snapshot']>;
      try {
        snap = core.snapshot(gameId, roomId, seatId);
      } catch (e) {
        log(`[ws] 뷰 생성 오류 code=${e instanceof RoomError ? e.code : 'INTERNAL'}`);
        continue;
      }
      for (const conn of [...set]) {
        if (snap === null) {
          sendTo(conn, { t: 'gone', gameId, roomId });
          unbind(conn);
        } else {
          sendTo(conn, { t: 'view', gameId, roomId, version: snap.version, view: snap.view });
        }
      }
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
    if (isBinary) {
      errorReply(conn, undefined, 'BAD_REQUEST', '텍스트(JSON) 메시지만 받을 수 있어요.');
      return;
    }
    let msg: unknown;
    try {
      msg = JSON.parse(String(data));
    } catch {
      errorReply(conn, undefined, 'BAD_JSON', 'JSON 형식이 아니에요.');
      return;
    }
    if (typeof msg !== 'object' || msg === null || Array.isArray(msg)) {
      errorReply(conn, undefined, 'BAD_REQUEST', '요청 형식이 올바르지 않아요.');
      return;
    }
    const m = msg as Record<string, unknown>;
    const reqId = typeof m.reqId === 'string' && REQ_ID_RE.test(m.reqId) ? m.reqId : undefined;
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
        case 'create':
          handleJoinLike(conn, reqId, () => core.create(String(cm.gameId), cm.options, conn.binding));
          return;
        case 'join':
          if (typeof cm.code !== 'string') throw new RoomError('BAD_REQUEST', '초대 코드가 필요해요.');
          handleJoinLike(conn, reqId, () => core.join(String(cm.gameId), cm.code));
          return;
        case 'resume':
          if (typeof cm.roomId !== 'string' || typeof cm.reconnectKey !== 'string') {
            throw new RoomError('BAD_REQUEST', '방 ID와 재접속 키가 필요해요.');
          }
          handleJoinLike(conn, reqId, () => core.resume(String(cm.gameId), cm.roomId, cm.reconnectKey));
          return;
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

  wss.on('connection', (ws: WebSocket) => {
    if (closed) {
      ws.close(1001, 'server closing');
      return;
    }
    const conn: Conn = { id: nextId++, ws, binding: null, alive: true };
    conns.add(conn);
    ws.on('pong', () => {
      conn.alive = true;
    });
    ws.on('message', (data, isBinary) => onMessage(conn, data, isBinary));
    ws.on('close', () => {
      conns.delete(conn);
      const left = unbind(conn);
      if (left && !closed) schedule(left.gameId, left.roomId);
    });
    ws.on('error', () => {
      // close 이벤트에서 정리한다
    });
  });

  const heartbeat = setInterval(() => {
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
