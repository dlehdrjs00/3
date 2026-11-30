/**
 * 서버 조립: SQLite + room-core + word-mass 어댑터 + HTTP + WebSocket + tick.
 * 분석기·사전은 deps로 주입받는다(main.ts가 실제 언어 엔진을 연결, 테스트는 가짜를 연결).
 */
import { mkdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { Clock } from '../../../packages/room-core/src/contracts.ts';
import { createRoomCore, type RoomCore } from '../../../packages/room-core/src/roomCore.ts';
import { GAME_ID, type Seat } from '../../../packages/word-mass/src/contracts.ts';
import { createWordMassAdapter, type WordMassDeps } from '../../../packages/word-mass/src/adapter/wordMassAdapter.ts';
import { createHttpHandler } from './http.ts';
import { createTransport, type Transport, type TransportLimits } from './ws.ts';

export const DEFAULT_STATIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../client/dist');
/** WebSocket 프레임 최대 크기(바이트) */
export const MAX_WS_PAYLOAD = 64 * 1024;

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
/** srv_meta 키: secure_delete=ON 상태에서 VACUUM으로 옛 빈 공간을 정리했다 */
export const SCRUB_KEY = 'secure_delete_scrubbed';

/**
 * 서버 DB 열기. 테스트(S1 파일 잔존 검사)도 같은 설정을 쓰도록 export 한다.
 * - secure_delete=ON(ARCHITECTURE 9.1 S1): 지운 행의 바이트를 0으로 덮는다(빈 페이지·자유 공간에 원문이 남지 않게).
 *   지운 뒤 WAL에 남은 옛 페이지 사본은 room-core가 방을 닫거나 지운 트랜잭션 커밋 뒤 wal_checkpoint(TRUNCATE)로 비운다.
 * - 파일 DB는 WAL + synchronous NORMAL.
 * - N3(4단계 재검증): secure_delete는 앞으로 지우는 행만 덮는다. 수정 전 서버(secure_delete 꺼짐)가 이미 지운 원문이 남은
 *   빈 페이지·페이지 안 빈 칸을 없애려고, 파일 DB를 처음 열 때 한 번 VACUUM 한다(srv_meta에 표시, 다음부터는 하지 않음).
 *   또 기동 때마다 wal_checkpoint(TRUNCATE)로 비정상 종료가 남긴 WAL을 비운다. 실패하면(다른 프로세스가 잠금 등)
 *   서버는 그대로 열리고 다음 기동 때 다시 시도한다.
 */
export function openDb(dbPath: string): DatabaseSync {
  const memory = dbPath === ':memory:';
  if (!memory && !dbPath.startsWith('file:')) mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA secure_delete = ON');
  if (!memory) {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
    scrubFreeSpaceOnce(db);
  }
  return db;
}

/** N3: secure_delete 이전에 지운 바이트를 한 번 정리하고(VACUUM), WAL을 비운다 */
function scrubFreeSpaceOnce(db: DatabaseSync): void {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS ${SERVER_META_TABLE} (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    const done = db.prepare(`SELECT value FROM ${SERVER_META_TABLE} WHERE key = ?`).get(SCRUB_KEY);
    if (!done) {
      // VACUUM은 살아 있는 행만 새 파일로 옮겨 쓰므로 옛 빈 페이지·빈 칸의 바이트가 사라진다
      db.exec('VACUUM');
      db.prepare(`INSERT OR REPLACE INTO ${SERVER_META_TABLE} (key, value) VALUES (?, '1')`).run(SCRUB_KEY);
    }
  } catch {
    // 잠금 등으로 정리하지 못했다: 표시를 남기지 않았으므로 다음 기동 때 다시 시도한다
  }
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch {
    // 다음 종료·삭제·tick에서 room-core가 다시 시도한다
  }
}

export async function startAppServer(opts: AppServerOptions & AppServerDeps): Promise<RunningServer> {
  const clock: Clock = opts.clock ?? { now: () => Date.now() };
  const log = opts.log ?? ((line: string) => console.log(line));
  const db = openDb(opts.dbPath);

  // presence는 전송 계층이 만든 뒤 연결한다(늦은 결합)
  let transport: Transport | null = null;
  const adapter = createWordMassAdapter({
    ...opts.deps,
    allowDictOverride: opts.allowDictOverride === true,
    presence: (roomId) => (transport ? (transport.presence(GAME_ID, roomId) as ReadonlySet<Seat>) : new Set<Seat>()),
  });
  const core = createRoomCore({ db, clock });
  core.register(adapter);

  const httpServer: Server = createServer(createHttpHandler({ staticDir: opts.staticDir ?? DEFAULT_STATIC_DIR, now: () => clock.now() }));
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD });
  transport = createTransport({ wss, core, clock, log, ...(opts.limits ? { limits: opts.limits } : {}) });

  httpServer.on('upgrade', (req, socket, head) => {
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
