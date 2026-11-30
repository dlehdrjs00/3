/**
 * WebSocket 전송 계층 (ws 패키지). RoomManager의 세션 API에 JSON 텍스트 프레임을 연결한다.
 *
 * - 경로(path, 기본 '/ws') 외의 업그레이드 요청은 404로 끊는다.
 * - JSON 파싱 실패·형식 오류 → {t:'error'}. MAX_MESSAGE_BYTES 초과 메시지는 처리하지 않고 {t:'error', code:'too-large'}.
 *   (그보다 훨씬 큰 프레임은 ws가 1009로 연결을 끊는다.)
 * - 세션 없이 command/export → {t:'error', code:'no-session'}.
 * - 속도 제한: 좌석당 command·export 초당 20개(토큰 버킷), 연결당 그 밖의 메시지 초당 20개. 초과 → 'rate-limited'.
 * - 30초 간격 ws ping, 응답 없는 연결은 정리(terminate → manager.disconnect).
 * - close(): 모든 연결을 1001(going away)로 닫고, 응답이 없으면 closeGraceMs 뒤 강제 종료.
 */
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { MAX_MESSAGE_BYTES, type ClientMessage, type ServerMessage } from './contract';
import type { MessageSink, RoomManager, Session, SessionResult } from './manager';

export interface RateLimitOptions {
  /** 초당 보충되는 토큰 수 */
  perSecond: number;
  /** 버킷 크기(순간 최대) */
  burst: number;
}

export interface AttachOptions {
  path?: string;
  /** 좌석당 명령 속도 제한 (기본 초당 20개) */
  rateLimit?: RateLimitOptions;
  /** 연결당 명령 외 메시지 속도 제한 (기본 초당 20개) */
  connectionRateLimit?: RateLimitOptions;
  /** ws ping 간격(ms, 기본 30초) */
  heartbeatMs?: number;
  /** 보내지 못하고 쌓인 바이트가 이보다 많으면 느린 연결로 보고 끊는다 (기본 4MB) */
  maxBufferedBytes?: number;
  /** 종료 시 1001로 닫은 뒤 강제 종료까지 기다리는 시간(ms, 기본 500) */
  closeGraceMs?: number;
  /** IP당 방 만들기 속도 제한 (기본 버스트 10, 6초에 1개 = 분당 10개) */
  createRateLimit?: RateLimitOptions;
  /** IP당 동시 연결 상한 (기본 64) */
  maxConnectionsPerIp?: number;
  /**
   * 루프백(127.0.0.1, ::1)에도 IP 한도(연결 수·방 만들기)를 적용할지 (기본 false: 같은 컴퓨터의 개발·테스트는 면제).
   * LAN 파티에서는 기기마다 IP가 달라 기기 단위로 제한된다.
   */
  limitLoopback?: boolean;
  /**
   * 허용할 Origin 판정. 기본: Origin 헤더가 없거나(브라우저 외 클라이언트), Origin의 host가 요청 Host 헤더와 같을 때만.
   * 개발 서버(Vite 프록시)는 Host를 바꿔 전달하므로 그대로 통과한다.
   */
  allowOrigin?: (origin: string | undefined, host: string | undefined) => boolean;
}

function defaultAllowOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  try {
    return new URL(origin).host === (host ?? '');
  } catch {
    return false;
  }
}

export interface WebSocketAttachment {
  readonly wss: WebSocketServer;
  /** 현재 열린 연결 수 */
  connectionCount(): number;
  close(): Promise<void>;
}

const DEFAULT_RATE: RateLimitOptions = { perSecond: 20, burst: 20 };
const DEFAULT_CREATE_RATE: RateLimitOptions = { perSecond: 1 / 6, burst: 10 };
/** 실제 프레임 상한. 이보다 작은 초과분은 error 응답, 더 큰 것은 ws가 연결을 끊는다. */
const HARD_MAX_PAYLOAD = MAX_MESSAGE_BYTES * 4;
const REQ_ID_MAX = 128;

const ERR = {
  badJson: 'JSON 형식이 아니에요.',
  badMessage: '메시지 형식이 올바르지 않아요.',
  binary: '텍스트(JSON) 메시지만 받아요.',
  tooLarge: `메시지가 너무 커요(최대 ${MAX_MESSAGE_BYTES}바이트).`,
  noSession: '방에 접속되어 있지 않아요. 먼저 입장하거나 복귀해 주세요.',
  rateLimited: '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.',
  badRequest: '요청 형식이 올바르지 않아요.',
} as const;

class TokenBucket {
  private tokens: number;
  private last: number;
  constructor(
    private readonly opts: RateLimitOptions,
    now: number,
  ) {
    this.tokens = opts.burst;
    this.last = now;
  }
  take(now: number): boolean {
    const elapsed = Math.max(0, now - this.last);
    this.last = now;
    this.tokens = Math.min(this.opts.burst, this.tokens + (elapsed / 1000) * this.opts.perSecond);
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
  idleSince(now: number): number {
    return now - this.last;
  }
}

interface Conn {
  ws: WebSocket;
  ip: string;
  session: Session | null;
  alive: boolean;
  bucket: TokenBucket;
  sink: MessageSink;
}

export function attachWebSocket(server: HttpServer, manager: RoomManager, options: AttachOptions = {}): WebSocketAttachment {
  const path = options.path ?? '/ws';
  const seatRate = options.rateLimit ?? DEFAULT_RATE;
  const connRate = options.connectionRateLimit ?? DEFAULT_RATE;
  const heartbeatMs = options.heartbeatMs ?? 30_000;
  const maxBuffered = options.maxBufferedBytes ?? 4 * 1024 * 1024;
  /** 좌석별 버킷: 재접속해도 초기화되지 않게 좌석 기준으로 둔다 */
  const seatBuckets = new Map<string, TokenBucket>();
  const createRate = options.createRateLimit ?? DEFAULT_CREATE_RATE;
  const maxPerIp = options.maxConnectionsPerIp ?? 64;
  const limitLoopback = options.limitLoopback ?? false;
  const allowOrigin = options.allowOrigin ?? defaultAllowOrigin;
  const isLimitedIp = (ip: string) => limitLoopback || !/^(127\.|::1$|::ffff:127\.)/.test(ip);
  /** IP별 방 만들기 버킷, IP별 연결 수 */
  const createBuckets = new Map<string, TokenBucket>();
  const ipConns = new Map<string, number>();
  const conns = new Set<Conn>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: HARD_MAX_PAYLOAD, clientTracking: false });
  const realNow = () => Date.now();
  const closeGraceMs = options.closeGraceMs ?? 500;
  let onAllClosed: (() => void) | null = null;

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const pathname = (req.url ?? '').split('?')[0];
    if (pathname !== path) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (!allowOrigin(origin, req.headers.host)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    const ip = req.socket.remoteAddress ?? '?';
    if (isLimitedIp(ip) && (ipConns.get(ip) ?? 0) >= maxPerIp) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  };

  function keyedBucket(map: Map<string, TokenBucket>, key: string, rate: RateLimitOptions): TokenBucket {
    let b = map.get(key);
    if (!b) {
      b = new TokenBucket(rate, realNow());
      map.set(key, b);
    }
    return b;
  }
  server.on('upgrade', onUpgrade);

  function send(conn: Conn, msg: ServerMessage): void {
    const { ws } = conn;
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > maxBuffered) {
      ws.terminate();
      return;
    }
    ws.send(JSON.stringify(msg));
  }

  function seatBucket(session: Session): TokenBucket {
    const key = `${session.gameId}\n${session.roomId}\n${session.seatId}`;
    let b = seatBuckets.get(key);
    if (!b) {
      b = new TokenBucket(seatRate, realNow());
      seatBuckets.set(key, b);
    }
    return b;
  }

  function activeSession(conn: Conn): Session | null {
    if (conn.session && manager.isActive(conn.session)) return conn.session;
    conn.session = null;
    return null;
  }

  function finishJoin(conn: Conn, reqId: string, res: SessionResult): void {
    if (res.ok) {
      conn.session = res.session;
      send(conn, { t: 'joined', reqId, result: res.result, serverNow: manager.now() });
    } else {
      send(conn, { t: 'join-error', reqId, code: res.code, message: res.message });
    }
  }

  function handle(conn: Conn, data: RawData, isBinary: boolean): void {
    if (isBinary) return send(conn, { t: 'error', code: 'bad-message', message: ERR.binary });
    const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (buf.length > MAX_MESSAGE_BYTES) return send(conn, { t: 'error', code: 'too-large', message: ERR.tooLarge });
    let msg: unknown;
    try {
      msg = JSON.parse(buf.toString('utf8'));
    } catch {
      return send(conn, { t: 'error', code: 'bad-json', message: ERR.badJson });
    }
    if (typeof msg !== 'object' || msg === null || Array.isArray(msg) || typeof (msg as { t?: unknown }).t !== 'string') {
      return send(conn, { t: 'error', code: 'bad-message', message: ERR.badMessage });
    }
    const m = msg as ClientMessage & Record<string, unknown>;
    const now = realNow();

    if (m.t === 'command' || m.t === 'export') {
      const session = activeSession(conn);
      if (!session) return send(conn, { t: 'error', code: 'no-session', message: ERR.noSession });
      if (!seatBucket(session).take(now)) {
        return send(conn, { t: 'error', code: 'rate-limited', message: ERR.rateLimited });
      }
      if (m.t === 'command') {
        manager.command(session, m.envelope);
        return;
      }
      if (!isReqId(m.reqId)) return send(conn, { t: 'error', code: 'bad-message', message: ERR.badMessage });
      return send(conn, { t: 'export', reqId: m.reqId, data: manager.exportFor(session) });
    }

    const limited = !conn.bucket.take(now);
    switch (m.t) {
      case 'ping': {
        if (limited) return send(conn, { t: 'error', code: 'rate-limited', message: ERR.rateLimited });
        const clientTime = typeof m.clientTime === 'number' && Number.isFinite(m.clientTime) ? m.clientTime : 0;
        return send(conn, { t: 'pong', clientTime, serverNow: manager.now() });
      }
      case 'create':
      case 'join':
      case 'resume': {
        if (!isReqId(m.reqId)) return send(conn, { t: 'error', code: 'bad-message', message: ERR.badMessage });
        const reqId = m.reqId;
        if (limited) return send(conn, { t: 'join-error', reqId, code: 'rate-limited', message: ERR.rateLimited });
        if (typeof m.gameId !== 'string') {
          return send(conn, { t: 'join-error', reqId, code: 'bad-request', message: ERR.badRequest });
        }
        if (m.t === 'create' && isLimitedIp(conn.ip) && !keyedBucket(createBuckets, conn.ip, createRate).take(now)) {
          return send(conn, { t: 'join-error', reqId, code: 'rate-limited', message: ERR.rateLimited });
        }
        // 복귀 반복에 따른 커밋 증폭은 RoomManager의 presenceGraceMs(끊김 커밋 지연)가 막는다.
        // 좌석 기준 복귀 제한은 두지 않는다: 좌석 id는 모두에게 보이므로, 틀린 키 연타로 남의 정상 복귀를 막는 수단이 된다.
        // 한 연결에는 세션이 하나뿐: 새 입장이 "성공했을 때만" 기존 세션을 정리한다(잘못된 요청으로 내 좌석이 끊기지 않게).
        const previous = activeSession(conn);
        const res =
          m.t === 'create'
            ? manager.create(m.gameId, m.nickname, conn.sink)
            : m.t === 'join'
              ? manager.join(m.gameId, m.roomCode, m.nickname, conn.sink)
              : manager.resume(m.gameId, m.roomId, m.seatId, m.reconnectKey, conn.sink);
        if (res.ok && previous && previous !== res.session) manager.disconnect(previous);
        return finishJoin(conn, reqId, res);
      }
      default:
        return send(conn, { t: 'error', code: 'bad-message', message: ERR.badMessage });
    }
  }

  wss.on('connection', (ws: WebSocket, req?: IncomingMessage) => {
    const ip = req?.socket.remoteAddress ?? '?';
    ipConns.set(ip, (ipConns.get(ip) ?? 0) + 1);
    const conn: Conn = {
      ws,
      ip,
      session: null,
      alive: true,
      bucket: new TokenBucket(connRate, realNow()),
      sink: {
        send: (msg) => send(conn, msg),
        close: () => {
          conn.session = null;
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close(4000, 'session-ended');
        },
      },
    };
    conns.add(conn);
    ws.on('pong', () => {
      conn.alive = true;
    });
    ws.on('message', (data, isBinary) => {
      conn.alive = true;
      try {
        handle(conn, data, isBinary);
      } catch (err) {
        console.error('[room-core/ws] 메시지 처리 중 예외', err);
        send(conn, { t: 'error', code: 'internal', message: '서버 내부 오류가 발생했어요.' });
      }
    });
    ws.on('error', () => {
      /* close 이벤트에서 정리 */
    });
    ws.on('close', () => {
      conns.delete(conn);
      const left = (ipConns.get(conn.ip) ?? 1) - 1;
      if (left <= 0) ipConns.delete(conn.ip);
      else ipConns.set(conn.ip, left);
      const session = conn.session;
      conn.session = null;
      if (session) manager.disconnect(session);
      if (conns.size === 0) onAllClosed?.();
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
        conn.ws.terminate();
      }
    }
    const now = realNow();
    for (const [key, bucket] of seatBuckets) if (bucket.idleSince(now) > 60_000) seatBuckets.delete(key);
  }, heartbeatMs);
  heartbeat.unref?.();

  return {
    wss,
    connectionCount: () => conns.size,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(heartbeat);
        server.off('upgrade', onUpgrade);
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          onAllClosed = null;
          clearTimeout(force);
          wss.close(() => resolve());
        };
        // 1001(going away)로 정상 종료를 알리고, 응답 없는 연결은 잠시 뒤 강제로 끊는다.
        const force = setTimeout(() => {
          for (const conn of conns) conn.ws.terminate();
          finish();
        }, closeGraceMs);
        onAllClosed = finish;
        if (conns.size === 0) return finish();
        for (const conn of conns) {
          try {
            conn.ws.close(1001, 'server-shutdown');
          } catch {
            conn.ws.terminate();
          }
        }
      }),
  };
}

function isReqId(v: unknown): v is string {
  return typeof v === 'string' && v.length <= REQ_ID_MAX;
}
