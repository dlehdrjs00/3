/**
 * HTTP: 정적 파일(apps/client/dist) 제공 + SPA 폴백 + /healthz.
 * dist가 없으면 한국어 안내 페이지를 보여 준다. 요청 로그에 본문을 남기지 않는다.
 * 모든 응답에 보안 헤더(ARCHITECTURE 9.1 C18): CSP, X-Content-Type-Options, Referrer-Policy.
 * Vite 개발 서버에는 걸지 않는다(개발 중 인라인 스타일 주입).
 *
 * N5(9.3): CSP connect-src는 요청 Host로 만든다 — `connect-src 'self' ws://<Host> wss://<Host>`.
 * 옛 Safari(15.4 미만)는 같은 호스트의 ws:·wss:를 'self'로 보지 않아 막는다. Host가 아래 형식이 아니거나 없으면
 * 'self'만 쓴다(헤더 값에 공백·세미콜론·따옴표·쉼표가 들어가 지시어를 바꾸지 못하게). 나머지 지시어는 9.1 그대로.
 *
 * V1-B3(요청 홍수): IP당 1초 창 요청 수는 app.ts가 전송 계층(admitHttpRequest)에 묻고, 넘으면 rejectTooManyRequests로
 * 429(Connection: close)를 보낸 뒤 연결을 닫는다. 벌점 중인 IP의 새 TCP 연결은 app.ts가 받자마자 끊는다.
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

/** connect-src를 뺀 9.1 C18 지시어(앞·뒤) */
const CSP_HEAD = "default-src 'self'";
const CSP_TAIL = "img-src 'self' data: blob:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

/** Host가 없거나 형식이 맞지 않을 때의 CSP(ARCHITECTURE 9.1 C18의 값 그대로, connect-src 'self'만) */
export const CONTENT_SECURITY_POLICY = `${CSP_HEAD}; connect-src 'self'; ${CSP_TAIL}`;

/** 이름·IPv4(+포트): 영문·숫자·점·하이픈만 */
const HOST_NAME_RE = /^[A-Za-z0-9.-]+(:\d{1,5})?$/;
/** 대괄호 IPv6(+포트): 예 [::1]:8787, [::ffff:192.168.0.2] */
const HOST_IPV6_RE = /^\[[0-9A-Fa-f:.]+\](:\d{1,5})?$/;
/** Host 길이 상한(이름 253자 + 포트) */
const MAX_HOST_LEN = 260;

/** CSP에 넣어도 되는 Host 헤더 값인가(N5) */
export function isCspSafeHost(host: unknown): host is string {
  return typeof host === 'string' && host.length > 0 && host.length <= MAX_HOST_LEN && (HOST_NAME_RE.test(host) || HOST_IPV6_RE.test(host));
}

/**
 * 요청 Host로 만든 CSP(N5): connect-src 'self' ws://<Host> wss://<Host>. Host가 형식에 맞지 않거나 없으면 CONTENT_SECURITY_POLICY.
 * 예: Host 192.168.0.5:8787 → "default-src 'self'; connect-src 'self' ws://192.168.0.5:8787 wss://192.168.0.5:8787; img-src …"
 */
export function contentSecurityPolicy(host: unknown): string {
  if (!isCspSafeHost(host)) return CONTENT_SECURITY_POLICY;
  return `${CSP_HEAD}; connect-src 'self' ws://${host} wss://${host}; ${CSP_TAIL}`;
}

/** CSP를 뺀 공통 보안 헤더 */
const STATIC_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

/** 요청 하나의 보안 헤더(CSP는 그 요청의 Host로) */
export function securityHeaders(req: Pick<IncomingMessage, 'headers'>): Record<string, string> {
  return { 'Content-Security-Policy': contentSecurityPolicy(req.headers.host), ...STATIC_SECURITY_HEADERS };
}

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

function send(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  type: string,
  body: string,
  head = false,
  extra: Record<string, string> = {},
): void {
  const buf = Buffer.from(body, 'utf8');
  res.writeHead(status, { ...securityHeaders(req), 'Content-Type': type, 'Content-Length': String(buf.length), ...extra });
  res.end(head ? undefined : buf);
}

/** 요청 홍수로 429를 보낸 소켓(V1-B3). 같은 소켓에 이미 파싱된 다음 요청(파이프라인)은 답하지 않고 소켓을 끊는다 */
const limitedSockets = new WeakSet<object>();

/**
 * 요청 빈도 상한(V1-B3): 429(Connection: close)로 답하고 그 연결을 닫는다. 앞선 응답이 아직 나가는 중인 파이프라인 요청이면
 * (응답을 지금 쓸 수 없으므로) 곧바로 소켓을 끊는다. 이미 429를 보낸 소켓의 다음 요청도 바로 끊는다
 */
export function rejectTooManyRequests(req: IncomingMessage, res: ServerResponse, retryAfterSec: number): void {
  const sock = req.socket;
  if (limitedSockets.has(sock) || !res.socket) {
    sock.destroy();
    return;
  }
  limitedSockets.add(sock);
  res.shouldKeepAlive = false;
  send(req, res, 429, 'text/plain; charset=utf-8', '요청이 너무 잦아요. 잠시 뒤 다시 시도해 주세요.', req.method === 'HEAD', {
    Connection: 'close',
    'Retry-After': String(Math.max(1, Math.ceil(retryAfterSec))),
    'Cache-Control': 'no-store',
  });
}

export function createHttpHandler(opts: HttpHandlerOptions): (req: IncomingMessage, res: ServerResponse) => void {
  const root = resolve(opts.staticDir);
  const rootPrefix = root.endsWith(sep) ? root : root + sep;

  function serveFile(req: IncomingMessage, res: ServerResponse, file: string, head: boolean, isIndex: boolean): void {
    let size: number;
    try {
      size = statSync(file).size;
    } catch {
      send(req, res, 404, 'text/plain; charset=utf-8', '찾을 수 없어요.', head);
      return;
    }
    const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
    // 해시가 붙은 빌드 자산은 오래 캐시, index.html은 매번 확인
    const cache = isIndex ? 'no-cache' : file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'public, max-age=300';
    res.writeHead(200, { ...securityHeaders(req), 'Content-Type': type, 'Content-Length': String(size), 'Cache-Control': cache });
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
      send(req, res, 400, 'text/plain; charset=utf-8', '잘못된 주소예요.', head);
      return;
    }

    if (pathname === '/healthz') {
      if (method !== 'GET' && !head) {
        send(req, res, 405, 'text/plain; charset=utf-8', '허용되지 않는 요청이에요.', head, { Allow: 'GET, HEAD' });
        return;
      }
      send(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, serverNow: opts.now() }), head, {
        'Cache-Control': 'no-store',
      });
      return;
    }
    if (pathname === '/ws') {
      send(req, res, 426, 'text/plain; charset=utf-8', 'WebSocket 연결이 필요해요.', head, { Upgrade: 'websocket' });
      return;
    }
    if (method !== 'GET' && !head) {
      send(req, res, 405, 'text/plain; charset=utf-8', '허용되지 않는 요청이에요.', head, { Allow: 'GET, HEAD' });
      return;
    }
    if (pathname.includes('\0')) {
      send(req, res, 400, 'text/plain; charset=utf-8', '잘못된 주소예요.', head);
      return;
    }

    // 경로 탈출 방지: 정규화 후 root 아래인지 확인
    const target = resolve(join(root, normalize(pathname)));
    const inside = target === root || target.startsWith(rootPrefix);
    if (inside && target !== root && isFile(target)) {
      serveFile(req, res, target, head, target === join(root, 'index.html'));
      return;
    }
    const last = pathname.split('/').pop() ?? '';
    if (!inside || last.includes('.')) {
      // 확장자가 있는 파일 요청은 폴백하지 않는다
      send(req, res, 404, 'text/plain; charset=utf-8', '찾을 수 없어요.', head);
      return;
    }
    // SPA 폴백
    const index = join(root, 'index.html');
    if (isFile(index)) {
      serveFile(req, res, index, head, true);
      return;
    }
    send(req, res, 200, 'text/html; charset=utf-8', NOT_BUILT_HTML, head, { 'Cache-Control': 'no-cache' });
  };
}
