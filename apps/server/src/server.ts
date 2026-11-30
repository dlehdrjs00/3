/**
 * 방 서버 — Node http + ws. [담당: 방 서버 작업자]
 *
 *  - WS 경로 /ws. 소켓 하나 = 좌석 하나 (join/resume 성공 시 세션 바인딩). create 는 좌석 없이 가능.
 *  - cmd 는 세션 필수(not_joined). 응답은 protocol.ts 의 ServerMessage 그대로.
 *  - 커밋되면 같은 방에 연결된 다른 소켓들에 **각자 좌석의 뷰**를 {t:'view'} 로 발행한다.
 *    (상대 좌석의 뷰를 다른 소켓으로 보내지 않는다 — 뷰는 RoomService 가 좌석별로 투영)
 *  - 접속·끊김으로 presence 가 바뀌면 {t:'presence'} 를 발행한다.
 *  - 정적 파일(클라이언트 빌드) + GET /healthz. 모든 HTTP 응답에 최소 보안 헤더(nosniff·Referrer-Policy·X-Frame-Options).
 *  - 방 코드 추측 막기: 한 주소에서 없는 방 코드로 입장 실패가 창(windowMs) 안에 max 번에 이르면 그 창이 끝날 때까지
 *    입장(join)을 rate_limited 로 거절한다. 재접속 키(256비트)는 추측 대상이 아니라 복귀(resume)는 막지 않는다.
 *    (seat_taken·bad_request 는 세지 않는다 — claimNonce 가 틀린 재시도도 마찬가지)
 *  - 입장·생성 멱등(RR-13): join/create 의 선택 필드 claimNonce 를 RoomService 로 넘긴다. 같은 nonce 재시도면 같은 좌석·방.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import {
  RoomError,
  RoomService,
  SqliteStore,
  type ClientMessage,
  type RoomServiceOptions,
  type GameAdapter,
  type JoinResult,
  type RoomStore,
  type ServerMessage,
  type SessionRef,
} from '@cage/room-core';
import { MESSAGE_LIMIT, parseClientMessage } from './messages.ts';
import { createStaticHandler } from './static.ts';

export interface StartServerOptions {
  /** 기본 8787. 0 이면 임의 포트(테스트) */
  port?: number;
  /** 기본 0.0.0.0 */
  host?: string;
  /** SQLite 파일 경로. 기본 ':memory:' */
  dbPath?: string;
  /** 클라이언트 빌드 디렉터리. 없거나 빌드가 없으면 안내 HTML */
  staticDir?: string;
  /** 등록할 게임 어댑터. 생략하면 @cage/game 의 cageAdapter */
  adapters?: GameAdapter[];
  /** 로그를 끈다 */
  quiet?: boolean;
  /** (추가) 저장소를 직접 넘긴다 — dbPath 보다 우선 */
  store?: RoomStore;
  /** (추가) 하트비트 주기(ms). 기본 30000 */
  heartbeatMs?: number;
  /**
   * (추가) 방 코드 추측 막기. 한 주소(IP)에서 없는 방 코드로 입장 실패가 windowMs 안에 max 번에 이르면
   * 그 창이 끝날 때까지 입장을 막는다. 기본 {max: 30, windowMs: 60000}. false 면 끈다.
   */
  guessLimit?: { max: number; windowMs: number } | false;
  /**
   * (추가) RoomService 에 넘길 옵션 — 시계(now)·난수원(randomBytes, 시드·방 코드 재현용)·claimNonceTtlMs.
   * onInternalError 를 주면 서버 로그와 함께 그것도 부른다. 생략하면 기본값(지금과 같음).
   */
  serviceOptions?: RoomServiceOptions;
}

/** 모든 HTTP 응답에 붙이는 최소 보안 헤더 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
};

export interface RunningServer {
  port: number;
  /** http://호스트:포트 */
  url: string;
  /** ws://호스트:포트/ws */
  wsUrl: string;
  close(): Promise<void>;
  service: RoomService;
}

/** ws 가 끊는 상한 (이보다 크면 소켓을 닫는다). 64KB~이 값 사이는 오류로 답한다 */
const HARD_PAYLOAD_LIMIT = 256 * 1024;
/** 만료된 방 정리 주기와 유예 */
const PURGE_INTERVAL_MS = 60 * 60 * 1000;
const PURGE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

interface Conn {
  id: number;
  ws: WebSocket;
  session: SessionRef | null;
  alive: boolean;
  /** 원격 주소 (방 코드 추측 막기의 키) */
  addr: string;
}

interface PurgeableStore extends RoomStore {
  purgeExpired(before: number): number;
}
function canPurge(s: RoomStore): s is PurgeableStore {
  return typeof (s as Partial<PurgeableStore>).purgeExpired === 'function';
}

const SEP = '\u0000';
const roomKey = (gameId: string, roomId: string) => gameId + SEP + roomId;
const sameSession = (a: SessionRef, b: SessionRef) =>
  a.gameId === b.gameId && a.roomId === b.roomId && a.seatId === b.seatId;

function rawToBuffer(data: RawData): Buffer {
  if (Array.isArray(data)) return Buffer.concat(data);
  if (Buffer.isBuffer(data)) return data;
  return Buffer.from(data as ArrayBuffer);
}

function pathOf(req: IncomingMessage): string | null {
  const raw = req.url ?? '/';
  const p = raw.split('?')[0]!.split('#')[0]!;
  return p.startsWith('/') ? p : null;
}

function publicHost(host: string): string {
  if (host === '0.0.0.0' || host === '' || host === '::' || host === '[::]') return '127.0.0.1';
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
}

export async function startServer(opts: StartServerOptions = {}): Promise<RunningServer> {
  const quiet = opts.quiet === true;
  const log = quiet ? () => {} : (...a: unknown[]) => console.log('[방 서버]', ...a);
  const logError = quiet ? () => {} : (...a: unknown[]) => console.error('[방 서버]', ...a);

  let adapters = opts.adapters;
  if (!adapters) {
    const game = await import('@cage/game');
    adapters = [game.cageAdapter as unknown as GameAdapter];
  }

  const store: RoomStore = opts.store ?? new SqliteStore(opts.dbPath ?? ':memory:');
  const userOnInternal = opts.serviceOptions?.onInternalError;
  const service = new RoomService(store, adapters, {
    ...opts.serviceOptions,
    onInternalError: (e, ctx) => {
      logError(`내부 오류(${ctx.where}, ${ctx.gameId}${ctx.roomId ? '/' + ctx.roomId : ''}):`, e);
      userOnInternal?.(e, ctx);
    },
  });
  const serveStatic = createStaticHandler(opts.staticDir ?? null);

  const conns = new Set<Conn>();
  const rooms = new Map<string, Set<Conn>>();
  let nextConnId = 1;
  let closing = false;

  // ── 방 코드 추측 막기 ───────────────────────────────────
  const guess =
    opts.guessLimit === false
      ? null
      : {
          max: Math.max(1, Math.floor(opts.guessLimit?.max ?? 30)),
          windowMs: Math.max(1, Math.floor(opts.guessLimit?.windowMs ?? 60_000)),
        };
  /** 주소 → 창 안의 입장 실패 수 (첫 실패부터 windowMs 고정 창) */
  const guessFailures = new Map<string, { count: number; resetAt: number }>();
  function guessBlocked(addr: string): boolean {
    if (!guess) return false;
    const e = guessFailures.get(addr);
    if (!e) return false;
    if (Date.now() >= e.resetAt) {
      guessFailures.delete(addr);
      return false;
    }
    return e.count >= guess.max;
  }
  function noteGuessFailure(addr: string) {
    if (!guess) return;
    const now = Date.now();
    let e = guessFailures.get(addr);
    if (!e || now >= e.resetAt) {
      e = { count: 0, resetAt: now + guess.windowMs };
      guessFailures.set(addr, e);
    }
    e.count += 1;
  }
  function pruneGuesses() {
    const now = Date.now();
    for (const [addr, e] of guessFailures) if (now >= e.resetAt) guessFailures.delete(addr);
  }

  // ── 전송 ───────────────────────────────────────────────

  function send(conn: Conn, msg: ServerMessage) {
    if (conn.ws.readyState !== WebSocket.OPEN) return;
    try {
      conn.ws.send(JSON.stringify(msg));
    } catch (e) {
      logError('전송 실패:', e);
    }
  }
  function sendError(conn: Conn, reqId: string | undefined, code: string, message: string) {
    const msg: ServerMessage = { t: 'error', code, message };
    if (reqId !== undefined) msg.reqId = reqId;
    send(conn, msg);
  }

  function broadcastPresence(gameId: string, roomId: string) {
    const set = rooms.get(roomKey(gameId, roomId));
    if (!set || set.size === 0) return;
    let presence;
    try {
      presence = service.presence(gameId, roomId);
    } catch (e) {
      logError('presence 계산 실패:', e);
      return;
    }
    for (const c of set) send(c, { t: 'presence', presence });
  }

  /** 커밋 뒤: 같은 방의 다른 소켓마다 그 소켓 좌석의 뷰를 보낸다 */
  function broadcastViews(sender: Conn) {
    const s = sender.session;
    if (!s) return;
    const set = rooms.get(roomKey(s.gameId, s.roomId));
    if (!set) return;
    let presence;
    try {
      presence = service.presence(s.gameId, s.roomId);
    } catch (e) {
      logError('presence 계산 실패:', e);
      return;
    }
    const perSeat = new Map<string, { version: number; view: unknown }>();
    for (const c of set) {
      if (c === sender || !c.session) continue;
      try {
        let v = perSeat.get(c.session.seatId);
        if (!v) {
          v = service.viewFor(c.session);
          perSeat.set(c.session.seatId, v);
        }
        send(c, { t: 'view', version: v.version, view: v.view, presence });
      } catch (e) {
        logError('뷰 발행 실패:', e);
      }
    }
  }

  // ── 세션 바인딩 ─────────────────────────────────────────

  function unbind(conn: Conn) {
    const s = conn.session;
    if (!s) return;
    conn.session = null;
    const k = roomKey(s.gameId, s.roomId);
    const set = rooms.get(k);
    if (set) {
      set.delete(conn);
      if (set.size === 0) rooms.delete(k);
    }
    service.setConnected(s, false);
    broadcastPresence(s.gameId, s.roomId);
  }

  function bind(conn: Conn, session: SessionRef) {
    const prev = conn.session;
    if (prev && sameSession(prev, session)) return;
    if (prev) unbind(conn);
    conn.session = { gameId: session.gameId, roomId: session.roomId, seatId: session.seatId };
    const k = roomKey(session.gameId, session.roomId);
    let set = rooms.get(k);
    if (!set) {
      set = new Set();
      rooms.set(k, set);
    }
    set.add(conn);
    service.setConnected(conn.session, true);
  }

  // ── 메시지 처리 ─────────────────────────────────────────

  function dispatch(conn: Conn, msg: ClientMessage) {
    switch (msg.t) {
      case 'ping': {
        const pong: ServerMessage = { t: 'pong' };
        if (msg.reqId !== undefined) pong.reqId = msg.reqId;
        send(conn, pong);
        return;
      }
      case 'create': {
        const r = service.createRoom(msg.gameId, msg.options ?? {}, msg.claimNonce);
        const out: ServerMessage = { t: 'created', reqId: msg.reqId, gameId: msg.gameId, roomId: r.roomId, roomCode: r.roomCode };
        if (r.claimed) out.claimed = r.claimed;
        send(conn, out);
        return;
      }
      case 'join':
      case 'resume': {
        let result: JoinResult;
        if (msg.t === 'join') {
          if (guessBlocked(conn.addr)) {
            sendError(conn, msg.reqId, 'rate_limited', '없는 방 코드로 입장을 너무 많이 시도했다. 잠시 뒤 다시 시도하라.');
            return;
          }
          try {
            result = service.join(msg.gameId, msg.roomCode, msg.seatId, msg.claimNonce);
          } catch (e) {
            if (e instanceof RoomError && e.code === 'room_not_found') noteGuessFailure(conn.addr);
            throw e;
          }
        } else {
          result = service.resume(msg.gameId, msg.roomId, msg.seatId, msg.reconnectKey);
        }
        bind(conn, { gameId: result.gameId, roomId: result.roomId, seatId: result.seatId });
        // presence 가 이 바인딩(connected)을 반영하도록 뷰를 다시 투영한다.
        // 실패해도 좌석 키는 반드시 돌려준다(못 받으면 좌석이 잠긴다) — 그때는 처음 뷰 그대로.
        let joined = result;
        try {
          const fresh = service.viewFor(conn.session!);
          joined = { ...result, version: fresh.version, view: fresh.view };
        } catch (e) {
          logError('입장 뷰 재투영 실패:', e);
        }
        send(conn, { t: 'joined', reqId: msg.reqId, result: joined });
        broadcastPresence(result.gameId, result.roomId);
        return;
      }
      case 'cmd': {
        if (!conn.session) {
          sendError(conn, msg.reqId ?? msg.commandId, 'not_joined', '좌석에 먼저 앉아야 명령을 보낼 수 있다.');
          return;
        }
        const out = service.handleCommand(conn.session, {
          gameId: msg.gameId,
          roomId: msg.roomId,
          commandId: msg.commandId,
          expectedVersion: msg.expectedVersion,
          type: msg.type,
          payload: msg.payload,
        });
        const receipt: ServerMessage = { t: 'receipt', receipt: out.receipt, version: out.version, view: out.view };
        if (msg.reqId !== undefined) receipt.reqId = msg.reqId;
        send(conn, receipt);
        if (out.committed) broadcastViews(conn);
        return;
      }
    }
  }

  function onMessage(conn: Conn, data: RawData) {
    conn.alive = true;
    const buf = rawToBuffer(data);
    if (buf.length > MESSAGE_LIMIT) {
      sendError(conn, undefined, 'bad_request', `메시지가 너무 크다(최대 ${MESSAGE_LIMIT / 1024}KB).`);
      return;
    }
    const parsed = parseClientMessage(buf.toString('utf8'));
    if (!parsed.ok) {
      sendError(conn, parsed.reqId, 'bad_request', parsed.message);
      return;
    }
    const msg = parsed.msg;
    try {
      dispatch(conn, msg);
    } catch (e) {
      const reqId = msg.t === 'cmd' ? (msg.reqId ?? msg.commandId) : msg.reqId;
      if (e instanceof RoomError) {
        sendError(conn, reqId, e.code, e.message);
      } else {
        logError('처리 중 오류:', e);
        sendError(conn, reqId, 'internal', '서버 내부 오류가 났다.');
      }
    }
  }

  // ── HTTP ───────────────────────────────────────────────

  async function onRequest(req: IncomingMessage, res: ServerResponse) {
    // 보안 헤더를 먼저 걸어 둔다 — 뒤의 writeHead 헤더와 합쳐진다(정적 파일·오류 응답 모두)
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    const pathname = pathOf(req);
    const head = req.method === 'HEAD';
    const plain = (status: number, body: string, extra: Record<string, string> = {}) => {
      res.writeHead(status, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
        ...extra,
      });
      res.end(head ? undefined : body);
    };
    if (pathname === null) return plain(400, '잘못된 요청 경로');
    if (req.method !== 'GET' && !head) return plain(405, '허용되지 않는 메서드', { Allow: 'GET, HEAD' });
    if (pathname === '/healthz') return plain(200, 'ok');
    if (pathname === '/ws') return plain(426, 'WebSocket 으로 연결하세요.', { Upgrade: 'websocket' });
    try {
      await serveStatic(req, res, pathname);
    } catch (e) {
      logError('정적 파일 오류:', e);
      if (!res.headersSent) plain(500, '서버 오류');
      else res.destroy();
    }
  }

  const server = createServer((req, res) => {
    void onRequest(req, res);
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: HARD_PAYLOAD_LIMIT, perMessageDeflate: false });

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (closing || pathOf(req) !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const conn: Conn = { id: nextConnId++, ws, session: null, alive: true, addr: req?.socket?.remoteAddress ?? 'unknown' };
    conns.add(conn);
    ws.on('message', (data) => onMessage(conn, data));
    ws.on('pong', () => {
      conn.alive = true;
    });
    ws.on('error', (e) => logError(`소켓 #${conn.id} 오류:`, e.message));
    ws.on('close', () => {
      conns.delete(conn);
      try {
        unbind(conn);
      } catch (e) {
        logError('연결 정리 실패:', e);
      }
    });
  });

  // 하트비트: 응답 없는 소켓 정리 (끊김 presence 가 늦지 않게)
  const heartbeatMs = Math.max(1000, opts.heartbeatMs ?? 30_000);
  const heartbeat = setInterval(() => {
    pruneGuesses();
    for (const c of conns) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      try {
        c.ws.ping();
      } catch {
        /* 닫히는 중 */
      }
    }
  }, heartbeatMs);
  heartbeat.unref();

  const purge = setInterval(() => {
    if (!canPurge(store)) return;
    try {
      const n = store.purgeExpired(Date.now() - PURGE_GRACE_MS);
      if (n > 0) log(`보관 기한이 지난 방 ${n}개를 정리했다.`);
    } catch (e) {
      logError('만료 방 정리 실패:', e);
    }
  }, PURGE_INTERVAL_MS);
  purge.unref();

  const host = opts.host ?? '0.0.0.0';
  await new Promise<void>((resolveListen, reject) => {
    const onError = (e: Error) => {
      server.off('listening', onListening);
      reject(e);
    };
    const onListening = () => {
      server.off('error', onError);
      resolveListen();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(opts.port ?? 8787, host);
  }).catch((e) => {
    clearInterval(heartbeat);
    clearInterval(purge);
    if (!opts.store) store.close?.();
    throw e;
  });
  server.on('error', (e) => logError('HTTP 서버 오류:', e));

  const port = (server.address() as AddressInfo).port;
  const base = `${publicHost(host)}:${port}`;

  let closePromise: Promise<void> | null = null;
  async function close(): Promise<void> {
    if (closePromise) return closePromise;
    closing = true;
    closePromise = (async () => {
      clearInterval(heartbeat);
      clearInterval(purge);
      const waits: Promise<void>[] = [];
      for (const c of conns) {
        waits.push(
          new Promise<void>((done) => {
            if (c.ws.readyState === WebSocket.CLOSED) return done();
            c.ws.once('close', () => done());
            try {
              c.ws.close(1001, 'server shutdown');
            } catch {
              c.ws.terminate();
            }
          }),
        );
      }
      await Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 1000))]);
      for (const c of conns) c.ws.terminate();
      await new Promise<void>((done) => wss.close(() => done()));
      await new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections?.();
      });
      if (!opts.store) store.close?.();
    })();
    return closePromise;
  }

  log(`열림: http://${base}  (WebSocket ws://${base}/ws)`);
  return { port, url: `http://${base}`, wsUrl: `ws://${base}/ws`, close, service };
}
