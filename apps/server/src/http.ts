/**
 * HTTP: 정적 파일(apps/client/dist) 제공 + SPA 폴백 + /healthz.
 * dist가 없으면 한국어 안내 페이지를 보여 준다. 요청 로그에 본문을 남기지 않는다.
 * 모든 응답에 보안 헤더(ARCHITECTURE 9.1 C18): CSP(아래 정확한 값), X-Content-Type-Options, Referrer-Policy.
 * Vite 개발 서버에는 걸지 않는다(개발 중 인라인 스타일 주입).
 */
import { createReadStream, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

/** ARCHITECTURE 9.1 C18의 정확한 값 */
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

const COMMON_HEADERS = SECURITY_HEADERS;

export const NOT_BUILT_HTML = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>말의 질량 보존 메신저</title>
</head>
<body>
<h1>말의 질량 보존 메신저</h1>
<p>서버는 동작 중이지만 화면(클라이언트)이 아직 빌드되지 않았어요.</p>
<p>저장소 루트에서 <code>npm run build</code>를 실행한 뒤 새로 고침해 주세요.
개발 중이라면 <code>npm run dev</code>로 화면 개발 서버를 함께 띄울 수 있어요.</p>
</body>
</html>
`;

export interface HttpHandlerOptions {
  /** 정적 파일 루트(보통 apps/client/dist) */
  staticDir: string;
  /** /healthz 응답에 넣을 서버 시각 */
  now: () => number;
}

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function send(res: ServerResponse, status: number, type: string, body: string, head = false, extra: Record<string, string> = {}): void {
  const buf = Buffer.from(body, 'utf8');
  res.writeHead(status, { ...COMMON_HEADERS, 'Content-Type': type, 'Content-Length': String(buf.length), ...extra });
  res.end(head ? undefined : buf);
}

export function createHttpHandler(opts: HttpHandlerOptions): (req: IncomingMessage, res: ServerResponse) => void {
  const root = resolve(opts.staticDir);
  const rootPrefix = root.endsWith(sep) ? root : root + sep;

  function serveFile(res: ServerResponse, file: string, head: boolean, isIndex: boolean): void {
    let size: number;
    try {
      size = statSync(file).size;
    } catch {
      send(res, 404, 'text/plain; charset=utf-8', '찾을 수 없어요.', head);
      return;
    }
    const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
    // 해시가 붙은 빌드 자산은 오래 캐시, index.html은 매번 확인
    const cache = isIndex ? 'no-cache' : file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'public, max-age=300';
    res.writeHead(200, { ...COMMON_HEADERS, 'Content-Type': type, 'Content-Length': String(size), 'Cache-Control': cache });
    if (head) {
      res.end();
      return;
    }
    const stream = createReadStream(file);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  return (req, res) => {
    const method = req.method ?? 'GET';
    const head = method === 'HEAD';
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    } catch {
      send(res, 400, 'text/plain; charset=utf-8', '잘못된 주소예요.', head);
      return;
    }

    if (pathname === '/healthz') {
      if (method !== 'GET' && !head) {
        send(res, 405, 'text/plain; charset=utf-8', '허용되지 않는 요청이에요.', head, { Allow: 'GET, HEAD' });
        return;
      }
      send(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, serverNow: opts.now() }), head, {
        'Cache-Control': 'no-store',
      });
      return;
    }
    if (pathname === '/ws') {
      send(res, 426, 'text/plain; charset=utf-8', 'WebSocket 연결이 필요해요.', head, { Upgrade: 'websocket' });
      return;
    }
    if (method !== 'GET' && !head) {
      send(res, 405, 'text/plain; charset=utf-8', '허용되지 않는 요청이에요.', head, { Allow: 'GET, HEAD' });
      return;
    }
    if (pathname.includes('\0')) {
      send(res, 400, 'text/plain; charset=utf-8', '잘못된 주소예요.', head);
      return;
    }

    // 경로 탈출 방지: 정규화 후 root 아래인지 확인
    const target = resolve(join(root, normalize(pathname)));
    const inside = target === root || target.startsWith(rootPrefix);
    if (inside && target !== root && isFile(target)) {
      serveFile(res, target, head, target === join(root, 'index.html'));
      return;
    }
    const last = pathname.split('/').pop() ?? '';
    if (!inside || last.includes('.')) {
      // 확장자가 있는 파일 요청은 폴백하지 않는다
      send(res, 404, 'text/plain; charset=utf-8', '찾을 수 없어요.', head);
      return;
    }
    // SPA 폴백
    const index = join(root, 'index.html');
    if (isFile(index)) {
      serveFile(res, index, head, true);
      return;
    }
    send(res, 200, 'text/html; charset=utf-8', NOT_BUILT_HTML, head, { 'Cache-Control': 'no-cache' });
  };
}
