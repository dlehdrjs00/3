/**
 * 방 서버 실행 진입점. `npm start` / `npm run dev:server`
 *
 * 환경 변수
 *  - CAGE_PORT   (기본 8787)
 *  - CAGE_HOST   (기본 0.0.0.0)
 *  - CAGE_DB     (기본 data/cage.sqlite — 디렉터리는 만들어 준다. ':memory:' 가능)
 *  - CAGE_STATIC (기본 apps/client/dist)
 * 상대 경로 환경 변수는 현재 디렉터리 기준, 기본값은 저장소 루트 기준이다.
 */
import { mkdirSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cageAdapter } from '@cage/game';
import type { GameAdapter } from '@cage/room-core';
import { startServer } from './server.ts';

// node:sqlite 실험 기능 경고 한 줄은 숨긴다 (다른 경고는 그대로 보인다)
process.removeAllListeners('warning');
process.on('warning', (w) => {
  if (w.name === 'ExperimentalWarning' && /SQLite/i.test(w.message)) return;
  console.warn(`${w.name}: ${w.message}`);
});

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

function envPath(name: string, fallbackFromRoot: string): string {
  const v = process.env[name];
  if (v === undefined || v.trim() === '') return resolve(repoRoot, fallbackFromRoot);
  if (v === ':memory:') return v;
  return resolve(process.cwd(), v);
}

function envPort(): number {
  const raw = process.env.CAGE_PORT;
  if (raw === undefined || raw.trim() === '') return 8787;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 65535) {
    console.error(`CAGE_PORT 값이 올바르지 않다: ${raw}`);
    process.exit(1);
  }
  return n;
}

function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
  }
  return out;
}

async function main() {
  const port = envPort();
  const host = process.env.CAGE_HOST?.trim() || '0.0.0.0';
  const dbPath = envPath('CAGE_DB', 'data/cage.sqlite');
  const staticDir = envPath('CAGE_STATIC', 'apps/client/dist');
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });

  const server = await startServer({
    port,
    host,
    dbPath,
    staticDir,
    adapters: [cageAdapter as unknown as GameAdapter],
    quiet: false,
  });

  const lines = ['', '  《학계에서는 이것을 새장으로 본다》 방 서버', ''];
  if (host === '0.0.0.0' || host === '::') {
    lines.push(`  이 컴퓨터:      http://localhost:${server.port}`);
    for (const ip of lanAddresses()) lines.push(`  같은 와이파이:  http://${ip}:${server.port}`);
  } else {
    lines.push(`  접속 주소:      ${server.url}`);
  }
  lines.push(`  WebSocket:      /ws   상태 확인: /healthz`);
  lines.push(`  저장소:         ${dbPath}`);
  lines.push(`  클라이언트:     ${staticDir}`);
  lines.push('', '  끄려면 Ctrl+C', '');
  console.log(lines.join('\n'));

  let stopping = false;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`\n[방 서버] ${signal} — 닫는 중…`);
    const force = setTimeout(() => process.exit(1), 5000);
    force.unref();
    server
      .close()
      .then(() => process.exit(0))
      .catch((e) => {
        console.error('[방 서버] 닫기 실패:', e);
        process.exit(1);
      });
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

main().catch((e) => {
  const err = e as NodeJS.ErrnoException;
  if (err?.code === 'EADDRINUSE') {
    console.error(`[방 서버] 포트가 이미 쓰이고 있다. CAGE_PORT 로 다른 포트를 지정하라. (${err.message})`);
  } else {
    console.error('[방 서버] 시작 실패:', e);
  }
  process.exit(1);
});
