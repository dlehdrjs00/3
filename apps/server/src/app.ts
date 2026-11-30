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
import { createTransport, type Transport } from './ws.ts';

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

function openDb(dbPath: string): DatabaseSync {
  const memory = dbPath === ':memory:';
  if (!memory && !dbPath.startsWith('file:')) mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  if (!memory) {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
  }
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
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
  transport = createTransport({ wss, core, clock, log });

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
