/**
 * 《악마의 편집》 방 서버 실행 진입점.
 *
 * 환경 변수
 *  - PORT        기본 8787
 *  - HOST        기본 0.0.0.0 (같은 Wi-Fi의 휴대폰·태블릿에서 접속 가능). 127.0.0.1이면 이 컴퓨터 전용
 *  - DB_PATH     기본 data/devils-edit.sqlite (저장소 루트 기준, 디렉터리 자동 생성)
 *  - CLIENT_DIST 기본 apps/client/dist
 *
 * 실행: npm start (= tsx apps/server/src/main.ts)
 */
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { devilsEditAdapter } from '@de/devils-edit/adapter';
import { createServerApp, DEFAULT_CLIENT_DIST, REPO_ROOT, hasClientBuild } from './app';
import { startupBanner } from './banner';

function envPort(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 65535) {
    console.error(`PORT 값이 올바르지 않아요: ${raw}`);
    process.exit(1);
  }
  return n;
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

  // 시작 안내: 휴대폰·태블릿용 LAN 주소를 맨 위에, localhost는 '이 컴퓨터에서만' (문구는 banner.ts)
  let interfaces: ReturnType<typeof networkInterfaces> = {};
  try {
    interfaces = networkInterfaces();
  } catch (err) {
    console.error('네트워크 인터페이스 목록을 읽지 못했어요.', err);
  }
  console.log(
    startupBanner({
      host,
      port: listening.port,
      interfaces,
      dbPath,
      restoredRooms: app.manager.roomCount(),
      clientBuilt: hasClientBuild(clientDist),
      clientDist,
    }),
  );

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
