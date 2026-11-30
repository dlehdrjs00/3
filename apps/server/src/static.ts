/**
 * 정적 파일 제공 — 클라이언트 빌드(apps/client/dist).
 *  - SPA fallback: 확장자 없는 경로는 index.html
 *  - 경로 탈출 방지(.., 인코딩된 /, NUL), 숨김 파일 차단, 심볼릭 링크를 풀어 실제 경로가 빌드 폴더 밖이면 차단
 *  - Content-Type, 해시 자산(/assets/*) 장기 캐시, index.html 은 no-cache
 *  - 빌드가 없으면 안내 HTML
 */
import { createReadStream, promises as fsp, type Stats } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wasm': 'application/wasm',
};

export function contentTypeFor(file: string): string {
  return MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** 클라이언트 빌드가 없을 때 보여 줄 안내 페이지 */
export function missingBuildHtml(staticDir: string | null): string {
  const where = staticDir ? `<p>찾아본 위치: <code>${escapeHtml(staticDir)}</code></p>` : '';
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>학계에서는 이것을 새장으로 본다 — 서버</title>
<style>body{font-family:system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;line-height:1.6;color:#222;background:#faf7f0}
code{background:#eee6d6;padding:.1em .3em;border-radius:3px}@media (prefers-color-scheme:dark){body{background:#1d1b18;color:#eee}code{background:#38332b}}</style>
</head><body>
<h1>방 서버는 켜져 있습니다</h1>
<p>그런데 클라이언트 빌드가 아직 없습니다.</p>
${where}
<ol>
<li><code>npm run build</code> 로 클라이언트를 빌드한 뒤 이 주소를 새로 고치거나,</li>
<li><code>npm run dev</code> 로 개발 서버(http://localhost:5173)를 함께 띄우세요.</li>
</ol>
<p>WebSocket 주소: <code>/ws</code> · 상태 확인: <code>/healthz</code></p>
</body></html>`;
}

function send(res: ServerResponse, status: number, body: string, type = 'text/plain; charset=utf-8', head = false) {
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(head ? undefined : body);
}

async function statFile(p: string): Promise<Stats | null> {
  try {
    const st = await fsp.stat(p);
    return st;
  } catch {
    return null;
  }
}

/**
 * 요청 경로를 staticDir 안의 실제 파일 경로로. 탈출·이상한 경로면 null.
 */
export function resolveStaticPath(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.split('/').filter((s) => s.length > 0);
  for (const s of segments) {
    if (s === '..' || s === '.') return null;
    if (s.startsWith('.') && s !== '.well-known') return null; // 숨김 파일
  }
  const target = resolve(root, ...segments);
  const rel = relative(root, target);
  if (rel.startsWith('..') || isAbsolute(rel)) return null;
  if (target !== root && !target.startsWith(root.endsWith(sep) ? root : root + sep)) return null;
  return target;
}

/** 심볼릭 링크를 끝까지 풀어 실제 경로가 realRoot 안인지 (빌드 폴더에 바깥을 가리키는 링크가 섞여도 새지 않게) */
async function realInside(realRoot: string, file: string): Promise<boolean> {
  try {
    const real = await fsp.realpath(file);
    return real === realRoot || real.startsWith(realRoot.endsWith(sep) ? realRoot : realRoot + sep);
  } catch {
    return false;
  }
}

export interface StaticHandler {
  (req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void>;
}

export function createStaticHandler(staticDir: string | null | undefined): StaticHandler {
  const root = staticDir ? resolve(staticDir) : null;

  async function serveFile(req: IncomingMessage, res: ServerResponse, file: string, st: Stats, cache: string) {
    const head = req.method === 'HEAD';
    const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const headers: Record<string, string | number> = {
      'Content-Type': contentTypeFor(file),
      'Cache-Control': cache,
      'X-Content-Type-Options': 'nosniff',
      ETag: etag,
      'Last-Modified': st.mtime.toUTCString(),
    };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    headers['Content-Length'] = st.size;
    res.writeHead(200, headers);
    if (head) {
      res.end();
      return;
    }
    await new Promise<void>((done) => {
      const stream = createReadStream(file);
      stream.on('error', () => {
        res.destroy();
        done();
      });
      stream.on('end', () => done());
      res.on('close', () => {
        stream.destroy();
        done();
      });
      stream.pipe(res);
    });
  }

  return async function handle(req, res, pathname) {
    const head = req.method === 'HEAD';
    const indexFile = root ? resolve(root, 'index.html') : null;
    const indexStat = indexFile ? await statFile(indexFile) : null;
    const realRoot = root ? await fsp.realpath(root).catch(() => null) : null;
    const hasBuild = !!indexStat?.isFile() && !!realRoot && (await realInside(realRoot, indexFile!));

    const target = root ? resolveStaticPath(root, pathname) : null;
    if (root && target === null) {
      send(res, 404, '찾을 수 없습니다.', undefined, head);
      return;
    }

    if (target && hasBuild) {
      let st = await statFile(target);
      let file = target;
      if (st?.isDirectory()) {
        file = resolve(target, 'index.html');
        st = await statFile(file);
      }
      if (st?.isFile() && (await realInside(realRoot!, file))) {
        const isIndex = file === indexFile || extname(file).toLowerCase() === '.html';
        const cache = isIndex
          ? 'no-cache'
          : pathname.startsWith('/assets/')
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=3600';
        await serveFile(req, res, file, st, cache);
        return;
      }
    }

    // 확장자가 있는 경로(자산)는 404, 나머지는 SPA fallback
    const ext = extname(pathname);
    if (ext && ext !== '.html') {
      send(res, 404, '찾을 수 없습니다.', undefined, head);
      return;
    }
    if (hasBuild && indexFile && indexStat) {
      await serveFile(req, res, indexFile, indexStat, 'no-cache');
      return;
    }
    send(res, 200, missingBuildHtml(root), 'text/html; charset=utf-8', head);
  };
}
