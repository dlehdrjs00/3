/**
 * 방 서버 앱: node:http + 정적 파일(클라이언트 빌드) + WebSocket(/ws) + SQLite.
 *
 * - GET /healthz → {"ok":true} (루프백 요청이면 "rooms":N 포함)
 * - 모든 응답에 CSP·X-Frame-Options·nosniff·Referrer-Policy
 * - 정적 파일: clientDist(기본 apps/client/dist). 빌드가 없으면 한국어 안내 페이지('npm run build 먼저').
 * - SPA fallback: 확장자 없는 경로는 index.html.
 * - 캐시: /assets/ 아래 해시 파일은 1년 immutable, index.html은 no-cache.
 * - 경로 탈출 방지: '..' 세그먼트(퍼센트 인코딩·역슬래시 포함), NUL, 숨김 파일 거절 + 최종 경로가 루트 안인지 확인.
 */
import { createReadStream, existsSync, mkdirSync, realpathSync, statSync, type Stats } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RoomManager,
  RoomStore,
  attachWebSocket,
  type AnyGameAdapter,
  type AttachOptions,
  type Logger,
  type Scheduler,
  type WebSocketAttachment,
} from '@de/room-core';

export interface ServerAppOptions {
  port: number;
  host?: string;
  /** SQLite 파일 경로 또는 ':memory:' */
  dbPath: string;
  adapters: ReadonlyArray<AnyGameAdapter>;
  /** 클라이언트 빌드 디렉터리 (기본 apps/client/dist) */
  clientDist?: string;
  clock?: () => number;
  scheduler?: Scheduler;
  logger?: Logger;
  /** WebSocket 계층 옵션(속도 제한 등). path는 항상 '/ws'. */
  ws?: Omit<AttachOptions, 'path'>;
  /** 서버 전체 활성 방 수 상한 (기본 2,000) */
  maxRooms?: number;
  /** 끊김 커밋 지연(ms, 기본 2,000). 0이면 즉시 커밋 */
  presenceGraceMs?: number;
  /** 보관 기한 정리 주기(ms, 기본 60초) */
  sweepIntervalMs?: number;
}

export interface ServerApp {
  listen(): Promise<{ port: number }>;
  close(): Promise<void>;
  readonly manager: RoomManager;
  readonly server: Server;
  readonly store: RoomStore;
}

const HERE = dirname(fileURLToPath(import.meta.url));
/** 저장소 루트 (apps/server/src → ../../..) */
export const REPO_ROOT = resolve(HERE, '..', '..', '..');
export const DEFAULT_CLIENT_DIST = resolve(REPO_ROOT, 'apps', 'client', 'dist');

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

/** Vite 기본 출력: assets/이름-해시.확장자 */
const HASHED_ASSET_RE = /^\/assets\/.+-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/;

const NOT_BUILT_HTML = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>악마의 편집 — 클라이언트 빌드 필요</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 36rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.6; color: #222; background: #fafafa; }
  code { background: #eee; padding: 0.1em 0.35em; border-radius: 4px; }
  @media (prefers-color-scheme: dark) { body { color: #eee; background: #161616; } code { background: #333; } }
</style>
</head>
<body>
<h1>클라이언트가 아직 빌드되지 않았어요</h1>
<p>방 서버는 실행 중이지만 화면 파일이 없습니다. 저장소 루트에서 <code>npm run build</code> 먼저 실행한 뒤 이 페이지를 새로 고침해 주세요.</p>
<p>개발 중이라면 <code>npm run dev</code> 로 개발 서버(http://localhost:5173)를 쓸 수 있어요.</p>
<p>상태 확인: <a href="/healthz">/healthz</a></p>
</body>
</html>
`;

export function createServerApp(opts: ServerAppOptions): ServerApp {
  const host = opts.host ?? '0.0.0.0';
  const clientDist = resolve(opts.clientDist ?? DEFAULT_CLIENT_DIST);
  if (opts.dbPath !== ':memory:' && opts.dbPath !== '') mkdirSync(dirname(resolve(opts.dbPath)), { recursive: true });

  const store = new RoomStore(opts.dbPath);
  let manager: RoomManager;
  try {
    manager = new RoomManager({
      store,
      adapters: opts.adapters,
      clock: opts.clock,
      scheduler: opts.scheduler,
      logger: opts.logger,
      maxRooms: opts.maxRooms,
      // 실서버 기본: 끊긴 뒤 2초 안에 돌아오면 끊김을 커밋하지 않는다(깜빡임·복귀 반복 증폭 방지)
      presenceGraceMs: opts.presenceGraceMs ?? 2_000,
    });
  } catch (err) {
    store.close();
    throw err;
  }

  const server = createServer((req, res) => {
    try {
      handleHttp(req, res, manager, clientDist);
    } catch (err) {
      (opts.logger ?? console).error('[server] HTTP 처리 중 예외', err);
      if (!res.headersSent) sendText(res, 500, '서버 오류가 발생했어요.');
      else res.destroy();
    }
  });
  server.on('clientError', (_err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    else socket.destroy();
  });

  const ws: WebSocketAttachment = attachWebSocket(server, manager, { ...opts.ws, path: '/ws' });
  const sweepTimer = setInterval(() => {
    try {
      const removed = manager.sweep();
      if (removed > 0) (opts.logger?.info ?? console.log)(`[server] 보관 기한이 지난 방 ${removed}개를 정리했습니다.`);
    } catch (err) {
      (opts.logger ?? console).error('[server] 방 정리 중 예외', err);
    }
  }, opts.sweepIntervalMs ?? 60_000);
  sweepTimer.unref?.();

  let closing: Promise<void> | null = null;

  return {
    manager,
    server,
    store,
    listen: () =>
      new Promise<{ port: number }>((resolveListen, reject) => {
        const onError = (err: Error) => reject(err);
        server.once('error', onError);
        server.listen(opts.port, host, () => {
          server.off('error', onError);
          resolveListen({ port: (server.address() as AddressInfo).port });
        });
      }),
    close: () => {
      if (closing) return closing;
      closing = (async () => {
        clearInterval(sweepTimer);
        await ws.close();
        manager.shutdown();
        await new Promise<void>((done) => {
          if (!server.listening) return done();
          server.close(() => done());
          server.closeAllConnections?.();
        });
        store.close();
      })();
      return closing;
    },
  };
}

/* ───────────────────────── HTTP ───────────────────────── */

function handleHttp(req: IncomingMessage, res: ServerResponse, manager: RoomManager, root: string): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  // 심층 방어: 스크립트·스타일은 같은 출처만(Preact의 style 속성 때문에 style-src에 'unsafe-inline'), 다른 사이트의 iframe 삽입 금지
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  res.setHeader('X-Frame-Options', 'DENY');
  const method = req.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendText(res, 405, '허용되지 않은 메서드예요.');
  }
  const rawPath = (req.url ?? '/').split('?')[0]!.split('#')[0]!;
  if (rawPath === '/healthz') {
    // 활성 방 수는 같은 컴퓨터(루프백)에서 물을 때만 알려 준다
    const ip = req.socket.remoteAddress ?? '';
    const local = /^(127\.|::1$|::ffff:127\.)/.test(ip);
    return sendJson(res, 200, local ? { ok: true, rooms: manager.roomCount() } : { ok: true }, method);
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(rawPath);
  } catch {
    return sendText(res, 400, '잘못된 경로예요.');
  }
  if (!isSafePath(rawPath, pathname)) return sendText(res, 403, '접근할 수 없는 경로예요.');

  const indexFile = resolve(root, 'index.html');
  if (!isFile(indexFile)) {
    res.setHeader('Cache-Control', 'no-store');
    return sendBody(res, 503, 'text/html; charset=utf-8', NOT_BUILT_HTML, method);
  }

  if (pathname !== '/' && !pathname.endsWith('/')) {
    const file = resolve(root, '.' + pathname);
    if (isInside(root, file)) {
      const st = statOrNull(file);
      if (st?.isFile() && isInside(realOrSelf(root), realOrSelf(file))) {
        return serveFile(res, file, st, pathname, method);
      }
    } else {
      return sendText(res, 403, '접근할 수 없는 경로예요.');
    }
    // 확장자가 있는 경로(자산)는 404, 그 밖은 SPA 라우트로 보고 index.html
    if (extname(pathname) !== '') return sendText(res, 404, '파일을 찾을 수 없어요.');
  }
  const st = statOrNull(indexFile);
  if (!st) return sendText(res, 404, '파일을 찾을 수 없어요.');
  return serveFile(res, indexFile, st, '/index.html', method);
}

/** '..' 세그먼트(원문/디코딩 후, '/'·'\\' 구분 모두), NUL, 숨김 파일(.으로 시작) 거절 */
function isSafePath(rawPath: string, decoded: string): boolean {
  if (!decoded.startsWith('/')) return false;
  if (decoded.includes('\0')) return false;
  for (const p of [rawPath, decoded]) {
    for (const seg of p.split(/[/\\]+/)) {
      if (seg === '..' || seg === '.') return false;
      if (seg.startsWith('.') && seg !== '.well-known') return false;
    }
  }
  if (/%2e%2e|%5c/i.test(rawPath)) return false;
  return true;
}

function isInside(root: string, file: string): boolean {
  const rel = relative(root, file);
  return rel !== '' && !rel.startsWith('..' + sep) && rel !== '..' && !isAbsolute(rel);
}

function realOrSelf(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

function isFile(p: string): boolean {
  return statOrNull(p)?.isFile() ?? false;
}

function statOrNull(p: string): Stats | null {
  try {
    return statSync(p);
  } catch {
    return null;
  }
}

function serveFile(res: ServerResponse, file: string, st: Stats, pathname: string, method: string): void {
  const type = CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
  let cache: string;
  if (pathname === '/index.html' || extname(file).toLowerCase() === '.html') cache = 'no-cache';
  else if (HASHED_ASSET_RE.test(pathname)) cache = 'public, max-age=31536000, immutable';
  else cache = 'public, max-age=300';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': st.size,
    'Cache-Control': cache,
    'Last-Modified': st.mtime.toUTCString(),
  });
  if (method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

function sendText(res: ServerResponse, status: number, text: string): void {
  sendBody(res, status, 'text/plain; charset=utf-8', text + '\n', 'GET');
}

function sendJson(res: ServerResponse, status: number, body: unknown, method: string): void {
  res.setHeader('Cache-Control', 'no-store');
  sendBody(res, status, 'application/json; charset=utf-8', JSON.stringify(body), method);
}

function sendBody(res: ServerResponse, status: number, type: string, body: string, method: string): void {
  const buf = Buffer.from(body, 'utf8');
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': buf.length });
  res.end(method === 'HEAD' ? undefined : buf);
}

/** 클라이언트 빌드가 있는지 (main.ts 안내 문구용) */
export function hasClientBuild(clientDist: string = DEFAULT_CLIENT_DIST): boolean {
  return existsSync(resolve(clientDist, 'index.html'));
}
