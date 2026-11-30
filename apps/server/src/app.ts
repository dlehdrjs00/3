/**
 * 서버 조립: SQLite + room-core + word-mass 어댑터 + HTTP + WebSocket + tick.
 * 분석기·사전은 deps로 주입받는다(main.ts가 실제 언어 엔진을 연결, 테스트는 가짜를 연결).
 */
import { mkdirSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { Clock } from '../../../packages/room-core/src/contracts.ts';
import { createRoomCore, type RoomCore } from '../../../packages/room-core/src/roomCore.ts';
import { GAME_ID, type Seat } from '../../../packages/word-mass/src/contracts.ts';
import { createWordMassAdapter, type WordMassDeps } from '../../../packages/word-mass/src/adapter/wordMassAdapter.ts';
import { createHttpHandler, hasRequestBody, rejectRequestBody, rejectTooManyRequests } from './http.ts';
import { DEFAULT_LIMITS, createTransport, type Transport, type TransportLimits } from './ws.ts';

export const DEFAULT_STATIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../client/dist');
/** WebSocket 프레임 최대 크기(바이트) 운영 기본값(V1, ws.ts DEFAULT_LIMITS.maxPayloadBytes). limits로 바꿀 수 있다 */
export const MAX_WS_PAYLOAD = DEFAULT_LIMITS.maxPayloadBytes;

/**
 * HTTP 서버 시간 제한(ms, V1-R2). Node 기본값은 headersTimeout 60초·requestTimeout 300초·검사 주기 30초다.
 * - headersTimeoutMs: 요청 하나의 머리를 다 받기까지. 요청의 첫 바이트부터 잰다(keep-alive로 쉬는 동안은 세지 않는다)
 * - requestTimeoutMs: 요청 하나를 다 받기까지(머리 + 본문). 본문 있는 요청은 413으로 바로 끊으므로 사실상 머리까지다
 * - keepAliveTimeoutMs: 응답 뒤 다음 요청을 기다리는 시간(Node 기본값 그대로). 위 두 시간과 따로 잰다
 * - checkIntervalMs: 위 두 시간을 넘긴 연결을 찾는 주기(Node 기본 30초면 머리 10초 제한이 실제로는 최대 40초까지 늘어난다)
 * 넘으면 Node가 408로 답하고 연결을 닫는다. WebSocket 업그레이드가 끝난 연결은 HTTP 요청 추적에서 빠지므로 영향이 없다
 */
export interface HttpTimeouts {
  headersTimeoutMs: number;
  requestTimeoutMs: number;
  keepAliveTimeoutMs: number;
  checkIntervalMs: number;
}

/** HTTP 서버 시간 제한 운영값(V1-R2) */
export const DEFAULT_HTTP_TIMEOUTS: Readonly<HttpTimeouts> = Object.freeze({
  headersTimeoutMs: 10_000,
  requestTimeoutMs: 15_000,
  keepAliveTimeoutMs: 5_000,
  checkIntervalMs: 1_000,
});

export interface AppServerOptions {
  port: number;
  host?: string;
  /** SQLite 파일 경로 또는 ':memory:' */
  dbPath: string;
  clock?: Clock;
  /** tick 간격(ms, 기본 1000). 0이면 자동 tick 없음(테스트에서 tickNow로 직접 호출) */
  tickMs?: number;
  allowDictOverride?: boolean;
  /** 정적 파일 루트(기본 apps/client/dist) */
  staticDir?: string;
  /** 로그 출력(기본 console.log). 본문은 넘기지 않는다 */
  log?: (line: string) => void;
  /**
   * 전송 계층 제한(ARCHITECTURE 9.1 S4·S5). 빠진 항목은 운영 기본값(ws.ts DEFAULT_LIMITS).
   * 한 IP(127.0.0.1)에서 방을 많이 만드는 테스트·E2E는 ws.ts의 RELAXED_LIMITS를 넘긴다.
   */
  limits?: Partial<TransportLimits>;
  /** HTTP 서버 시간 제한(V1-R2). 빠진 항목은 DEFAULT_HTTP_TIMEOUTS. 시험에서 짧게 줄일 때만 넘긴다 */
  httpTimeouts?: Partial<HttpTimeouts>;
}

export interface AppServerDeps {
  deps: WordMassDeps;
}

export interface RunningServer {
  port: number;
  close(): Promise<void>;
  /** 테스트용: 즉시 tick 한 번 */
  tickNow(): ReturnType<RoomCore['tick']>;
  /** 테스트·진단용 */
  core: RoomCore;
  transport: Transport;
  db: DatabaseSync;
}

/** 서버 수준 표시 테이블(N3: secure_delete 이전 빈 공간을 한 번 정리했는지) */
export const SERVER_META_TABLE = 'srv_meta';
/** srv_meta 키: secure_delete=ON 상태에서 VACUUM으로 옛 빈 공간을 정리했고, 그 결과가 체크포인트로 본 파일까지 반영됐다 */
export const SCRUB_KEY = 'secure_delete_scrubbed';

/** openServerDb 결과: 서버 DB와 기동 정리 상태(V2) */
export interface ServerDb {
  db: DatabaseSync;
  /** 기동 체크포인트가 끝나지 못했다(다른 프로세스의 읽기 등). room-core가 첫 tick부터 다시 시도한다 */
  checkpointPending: boolean;
  /**
   * 이번 기동에서 VACUUM은 했지만 체크포인트가 끝나지 않아(또는 표시를 쓰지 못해) 정리 완료 표시를 아직 남기지 못했다.
   * 체크포인트가 끝나면(room-core onCheckpointed) 그때 남긴다. 그 전에 서버가 멈추면 다음 기동이 다시 VACUUM 한다
   */
  scrubPending: boolean;
}

/**
 * 서버 DB 열기(테스트·S1 파일 잔존 검사도 같은 설정을 쓰도록 export). DB만 필요하면 openDb.
 * - secure_delete=ON(ARCHITECTURE 9.1 S1): 지운 행의 바이트를 0으로 덮는다(빈 페이지·자유 공간에 원문이 남지 않게).
 *   지운 뒤 WAL에 남은 옛 페이지 사본은 room-core가 방을 닫거나 지운 트랜잭션 커밋 뒤 wal_checkpoint(TRUNCATE)로 비운다.
 * - 파일 DB는 WAL + synchronous NORMAL.
 * - N3(4단계 재검증): secure_delete는 앞으로 지우는 행만 덮는다. 수정 전 서버(secure_delete 꺼짐)가 이미 지운 원문이 남은
 *   빈 페이지·페이지 안 빈 칸을 없애려고, 정리 표시가 없는 파일 DB는 열 때 VACUUM 한다. 또 기동 때마다
 *   wal_checkpoint(TRUNCATE)로 비정상 종료가 남긴 WAL을 비운다.
 * - V2(9.3): (1) 표시 확인은 sqlite_master 조회로만 하고(쓰기 없음) VACUUM을 표시 테이블 생성보다 먼저 한다
 *   (전에는 CREATE TABLE이 옛 빈 페이지를 재사용해 그 내용을 -wal에 옮겨 적었다).
 *   (2) 표시는 VACUUM과 그 뒤 체크포인트가 실제로 끝났을 때만 남긴다(다른 프로세스가 읽고 있으면 VACUUM 결과가 WAL에만 있고
 *   본 파일에는 옛 원문이 그대로다). (3) 기동 체크포인트는 기다리지 않고(busy_timeout 0) 결과 행(busy·log)을 본다.
 *   끝나지 못했으면 checkpointPending을 돌려주고, startAppServer가 room-core에 넘겨 첫 tick부터 다시 시도한다.
 *   VACUUM 자체가 실패하면(다른 프로세스의 쓰기 잠금 등) 표시 없이 열고 다음 기동 때 다시 시도한다.
 */
export function openServerDb(dbPath: string): ServerDb {
  const memory = dbPath === ':memory:';
  if (!memory && !dbPath.startsWith('file:')) mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA secure_delete = ON');
  if (memory) return { db, checkpointPending: false, scrubPending: false };
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = NORMAL');
  return { db, ...scrubAtStartup(db) };
}

/** 서버 DB 열기(DB만). 기동 정리 상태가 필요하면 openServerDb */
export function openDb(dbPath: string): DatabaseSync {
  return openServerDb(dbPath).db;
}

/** N3·V2: 정리 표시가 없으면 VACUUM → 체크포인트 → (둘 다 끝났을 때만) 표시 → 체크포인트 */
function scrubAtStartup(db: DatabaseSync): { checkpointPending: boolean; scrubPending: boolean } {
  let marked = false;
  try {
    marked = isScrubMarked(db);
  } catch {
    marked = false;
  }
  let vacuumed = false;
  if (!marked) {
    try {
      // VACUUM은 살아 있는 행만 새로 옮겨 쓰므로 옛 빈 페이지·빈 칸의 바이트가 사라진다(WAL이면 체크포인트 뒤 본 파일에 반영)
      db.exec('VACUUM');
      vacuumed = true;
    } catch {
      // 잠금 등으로 정리하지 못했다: 표시를 남기지 않았으므로 다음 기동 때 다시 시도한다
    }
  }
  let done = checkpointNoWait(db);
  if (vacuumed && done) {
    marked = markScrubbed(db);
    // 표시를 쓴 프레임도 비운다(원문 없음, 실패하면 tick이 다시 시도)
    if (marked) done = checkpointNoWait(db);
  }
  return { checkpointPending: !done, scrubPending: vacuumed && !marked };
}

/** 정리 표시가 있는가(쓰지 않고 sqlite_master로 표 존재부터 확인) */
function isScrubMarked(db: DatabaseSync): boolean {
  const table = db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?").get(SERVER_META_TABLE);
  if (!table) return false;
  return db.prepare(`SELECT value FROM ${SERVER_META_TABLE} WHERE key = ?`).get(SCRUB_KEY)?.value === '1';
}

/** busy_timeout을 잠시 0으로 낮추고 fn을 실행한다(기다리지 않음). 끝나면 되돌린다 */
function withoutWaiting<T>(db: DatabaseSync, fn: () => T): T {
  let restore: number | null = null;
  try {
    const cur = Number(db.prepare('PRAGMA busy_timeout').get()?.timeout);
    if (Number.isSafeInteger(cur) && cur > 0) {
      restore = cur;
      db.exec('PRAGMA busy_timeout = 0');
    }
    return fn();
  } finally {
    if (restore !== null) {
      try {
        db.exec(`PRAGMA busy_timeout = ${restore}`);
      } catch {
        // 되돌리지 못해도 계속한다
      }
    }
  }
}

/** wal_checkpoint(TRUNCATE)를 기다리지 않고 한 번. 끝까지 끝났으면(busy 0, WAL 비었거나 WAL 아님) true */
function checkpointNoWait(db: DatabaseSync): boolean {
  if (db.isTransaction) return false;
  try {
    return withoutWaiting(db, () => {
      const row = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
      return Number(row?.busy ?? 1) === 0 && Number(row?.log ?? 1) <= 0;
    });
  } catch {
    return false;
  }
}

/** 정리 완료 표시를 남긴다(기다리지 않음). 실패하면 false(다음 기회에 다시) */
function markScrubbed(db: DatabaseSync): boolean {
  if (db.isTransaction) return false;
  try {
    return withoutWaiting(db, () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec(`CREATE TABLE IF NOT EXISTS ${SERVER_META_TABLE} (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
        db.prepare(`INSERT OR REPLACE INTO ${SERVER_META_TABLE} (key, value) VALUES (?, '1')`).run(SCRUB_KEY);
        db.exec('COMMIT');
        return true;
      } catch (e) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // 이미 롤백됨
        }
        throw e;
      }
    });
  } catch {
    return false;
  }
}

export async function startAppServer(opts: AppServerOptions & AppServerDeps): Promise<RunningServer> {
  const clock: Clock = opts.clock ?? { now: () => Date.now() };
  const log = opts.log ?? ((line: string) => console.log(line));
  const opened = openServerDb(opts.dbPath);
  const db = opened.db;
  // V2: VACUUM 뒤 체크포인트가 끝나지 못했으면, room-core의 체크포인트가 끝났을 때 정리 표시를 남긴다
  let scrubPending = opened.scrubPending;

  // presence는 전송 계층이 만든 뒤 연결한다(늦은 결합)
  let transport: Transport | null = null;
  const adapter = createWordMassAdapter({
    ...opts.deps,
    allowDictOverride: opts.allowDictOverride === true,
    presence: (roomId) => (transport ? (transport.presence(GAME_ID, roomId) as ReadonlySet<Seat>) : new Set<Seat>()),
  });
  const core = createRoomCore({
    db,
    clock,
    // V2: 기동 체크포인트가 끝나지 못했으면 첫 tick부터 다시 시도한다
    checkpointPending: opened.checkpointPending,
    onCheckpointed: () => {
      if (scrubPending && markScrubbed(db)) scrubPending = false;
    },
  });
  core.register(adapter);

  const limits: TransportLimits = { ...DEFAULT_LIMITS, ...(opts.limits ?? {}) };
  const handleHttp = createHttpHandler({ staticDir: opts.staticDir ?? DEFAULT_STATIC_DIR, now: () => clock.now() });
  const retryAfterSec = Math.max(1, limits.floodPenaltyMs / 1000);
  const timeouts: HttpTimeouts = { ...DEFAULT_HTTP_TIMEOUTS, ...(opts.httpTimeouts ?? {}) };
  const onRequest = (req: IncomingMessage, res: ServerResponse): void => {
    const ip = req.socket.remoteAddress ?? 'unknown';
    // V1-B3: IP당 1초 창 요청 수. 본문 있는 요청도 센다(넘으면 그 IP에 벌점)
    const admitted = !transport || transport.admitHttpRequest(ip);
    // V1-R2: 본문 있는 요청은 본문을 읽지 않고 413 뒤 바로 끊고, 그 IP에 벌점을 준다(청크마다 드는 파싱 비용을 쓰지 않게.
    // 앱은 GET·HEAD만 쓴다). 로그는 벌점을 새로 줄 때만(IP·경로 없음)
    if (hasRequestBody(req)) {
      if (transport?.penalizeHttpBody(ip)) log('[http] 본문 있는 요청을 413으로 답하고 연결을 닫음');
      rejectRequestBody(req, res);
      return;
    }
    // V1-B3: 상한을 넘었거나 벌점 중이면 429(Connection: close) 뒤 연결을 닫는다
    if (!admitted) {
      rejectTooManyRequests(req, res, retryAfterSec);
      return;
    }
    handleHttp(req, res);
  };
  const httpServer: Server = createServer(
    {
      headersTimeout: timeouts.headersTimeoutMs,
      requestTimeout: timeouts.requestTimeoutMs,
      connectionsCheckingInterval: timeouts.checkIntervalMs,
    },
    onRequest,
  );
  httpServer.keepAliveTimeout = timeouts.keepAliveTimeoutMs;
  // V1-R2: 'Expect: 100-continue' 요청도 같은 처리기로 받는다. 처리기가 없으면 Node가 먼저 '100 Continue'로 본문을 청한 뒤
  // 'request'를 부르므로, 본문 있는 요청은 100 없이 바로 413으로 끊는다(본문이 없으면 100 없이 그대로 답한다)
  httpServer.on('checkContinue', onRequest);
  // V1: 홍수 벌점 중인 IP의 새 TCP 연결은 요청을 읽기 전에 끊는다(파이프라인 요청·업그레이드 핸드셰이크 처리 비용도 쓰지 않게).
  // 같은 IP의 다른 사용자(같은 NAT)도 벌점 동안(기본 5초) 새로 연결하지 못한다. 이미 열린 WebSocket 연결은 그대로다.
  // V1-R2-잔여: IP당 업그레이드 전 HTTP 연결 수(maxHttpConnectionsPerIp)를 센다. 상한에 닿은 IP의 새 연결도 요청을 읽기 전에 끊는다
  // (벌점 없음). 요청 없이 미리 열어 둔 연결 수천 개가 한꺼번에 본문·요청을 써도 파싱하는 연결은 상한까지만이다.
  // 센 연결은 닫히거나(close) 업그레이드 요청을 받을 때('upgrade' 처리기 맨 앞) 한 번 뺀다
  const releaseHttpConnection = new WeakMap<object, () => void>();
  httpServer.on('connection', (socket) => {
    if (!transport) return;
    const ip = socket.remoteAddress ?? 'unknown';
    const release = transport.admits(ip) ? transport.openHttpConnection(ip) : null;
    if (!release) {
      socket.destroy();
      return;
    }
    releaseHttpConnection.set(socket, release);
    socket.once('close', release);
  });
  // V1-B1: 제어 ping에는 전송 계층이 ping 버킷 안에서만 답한다(autoPong 끔)
  const wss = new WebSocketServer({ noServer: true, maxPayload: limits.maxPayloadBytes, autoPong: false });
  transport = createTransport({ wss, core, clock, log, ...(opts.limits ? { limits: opts.limits } : {}) });

  httpServer.on('upgrade', (req, socket, head) => {
    // V1-R2-잔여: 업그레이드 요청을 받은 연결은 HTTP 연결 수에서 뺀다(WebSocket이 되면 ws.ts가 IP당 WebSocket 연결 수로 센다,
    // 거절이면 곧 끊긴다)
    releaseHttpConnection.get(socket)?.();
    releaseHttpConnection.delete(socket);
    let pathname = '';
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      pathname = '';
    }
    if (pathname !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    // V1: 프레임 홍수 벌점 중인 IP는 핸드셰이크 전에 거절한다(브라우저 클라이언트는 백오프 뒤 다시 연결)
    if (transport && !transport.admits(req.socket.remoteAddress ?? 'unknown')) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const tickNow = () => core.tick();
  const tickMs = opts.tickMs ?? 1000;
  const timer =
    tickMs > 0
      ? setInterval(() => {
          try {
            tickNow();
          } catch (e) {
            log(`[tick] 오류 code=${(e as { code?: string })?.code ?? 'INTERNAL'}`);
          }
        }, tickMs)
      : null;

  await new Promise<void>((resolveListen, rejectListen) => {
    httpServer.once('error', rejectListen);
    httpServer.listen(opts.port, opts.host ?? '0.0.0.0', () => {
      httpServer.off('error', rejectListen);
      resolveListen();
    });
  });
  const port = (httpServer.address() as AddressInfo).port;

  let closing: Promise<void> | null = null;
  const close = (): Promise<void> => {
    if (closing) return closing;
    closing = (async () => {
      if (timer) clearInterval(timer);
      transport?.close();
      await new Promise<void>((r) => wss.close(() => r()));
      httpServer.closeAllConnections?.();
      await new Promise<void>((r) => httpServer.close(() => r()));
      core.close();
      db.close();
    })();
    return closing;
  };

  return { port, close, tickNow, core, transport, db };
}
