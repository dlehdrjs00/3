/**
 * 《악마의 편집》 방 서버 실행 진입점.
 *
 * 환경 변수
 *  - PORT        기본 8787
 *  - HOST        기본 0.0.0.0 (같은 Wi-Fi의 휴대폰·태블릿에서 접속 가능)
 *  - DB_PATH     기본 data/devils-edit.sqlite (저장소 루트 기준, 디렉터리 자동 생성)
 *  - CLIENT_DIST 기본 apps/client/dist
 *
 * 실행: npm start (= tsx apps/server/src/main.ts)
 */
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { devilsEditAdapter } from '@de/devils-edit/adapter';
import { createServerApp, DEFAULT_CLIENT_DIST, REPO_ROOT, hasClientBuild } from './app';

function envPort(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 65535) {
    console.error(`PORT 값이 올바르지 않아요: ${raw}`);
    process.exit(1);
  }
  return n;
}

/** 외부(LAN)에서 접속 가능한 IPv4 주소 목록 */
function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const addr of list ?? []) {
      const isV4 = addr.family === 'IPv4' || (addr.family as unknown) === 4;
      if (isV4 && !addr.internal) out.push(addr.address);
    }
  }
  return out;
}

async function main(): Promise<void> {
  const port = envPort(process.env.PORT, 8787);
  const host = process.env.HOST?.trim() || '0.0.0.0';
  const dbPath = process.env.DB_PATH?.trim() ? resolve(process.env.DB_PATH.trim()) : resolve(REPO_ROOT, 'data', 'devils-edit.sqlite');
  const clientDist = process.env.CLIENT_DIST?.trim() ? resolve(process.env.CLIENT_DIST.trim()) : DEFAULT_CLIENT_DIST;

  const app = createServerApp({ port, host, dbPath, clientDist, adapters: [devilsEditAdapter] });
  let listening: { port: number };
  try {
    listening = await app.listen();
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EADDRINUSE') console.error(`포트 ${port}이(가) 이미 사용 중이에요. PORT 환경 변수로 다른 포트를 지정해 주세요.`);
    else console.error('서버를 시작하지 못했어요.', err);
    await app.close();
    process.exit(1);
  }

  const lines = [
    '',
    '《악마의 편집》 방 서버가 시작되었어요.',
    `  이 컴퓨터:   http://localhost:${listening.port}`,
  ];
  const wildcard = host === '0.0.0.0' || host === '::' || host === '';
  if (wildcard) {
    const lan = lanAddresses();
    if (lan.length > 0) {
      lines.push('  같은 Wi-Fi: ' + lan.map((ip) => `http://${ip}:${listening.port}`).join('\n               '));
    } else {
      lines.push('  같은 Wi-Fi: (LAN IPv4 주소를 찾지 못했어요)');
    }
  } else if (host !== 'localhost' && host !== '127.0.0.1') {
    lines.push(`  지정 주소:   http://${host}:${listening.port}`);
  }
  lines.push(`  상태 확인:   http://localhost:${listening.port}/healthz`);
  lines.push(`  데이터:      ${dbPath} (복원한 방 ${app.manager.roomCount()}개)`);
  if (!hasClientBuild(clientDist)) {
    lines.push(`  ※ 클라이언트 빌드가 없어요(${clientDist}). 먼저 npm run build 를 실행해 주세요.`);
  }
  lines.push('  종료: Ctrl+C', '');
  console.log(lines.join('\n'));

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) {
      console.log('강제 종료합니다.');
      process.exit(1);
    }
    shuttingDown = true;
    console.log(`\n${signal} 신호를 받아 서버를 정리하고 종료합니다…`);
    const force = setTimeout(() => {
      console.error('정상 종료가 지연되어 강제 종료합니다.');
      process.exit(1);
    }, 5_000);
    force.unref();
    app
      .close()
      .then(() => {
        console.log('DB를 닫고 종료했어요.');
        process.exit(0);
      })
      .catch((err) => {
        console.error('종료 중 오류', err);
        process.exit(1);
      });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('서버 실행 중 치명적 오류', err);
  process.exit(1);
});
