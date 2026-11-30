#!/usr/bin/env node
/**
 * 개발 모드: 방 서버(tsx watch)와 Vite 개발 서버를 함께 띄운다. `npm run dev`
 *  - 서버 : tsx watch apps/server/src/main.ts            (CAGE_PORT, 기본 8787)
 *  - 화면 : vite --config apps/client/vite.config.ts      (CAGE_CLIENT_PORT, 기본 5173 — /ws 는 서버로 프록시)
 *
 * `npx tsx …` / `npx vite …` 와 같은 로컬 실행 파일을 node 로 직접 띄운다.
 * (npx 는 npm → sh → node 로 겹쳐 떠서 신호가 끝까지 전달되지 않는다. 로컬 설치가 없을 때만 npx 로 띄운다)
 * POSIX 에서는 자식마다 프로세스 그룹을 따로 만들고 그룹 전체에 신호를 보내 손자 프로세스까지 끈다.
 * Ctrl+C 한 번이면 둘 다 끈다. 한쪽이 죽으면 다른 쪽도 끄고 0 이 아닌 코드로 나간다.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

const env = { ...process.env };
env.CAGE_PORT ??= '8787';
env.FORCE_COLOR ??= '1';

/** 로컬 실행 파일이 있으면 node 로 직접, 없으면 npx 로 */
function command(pkg, binRel, args) {
  const bin = join(root, 'node_modules', pkg, binRel);
  if (existsSync(bin)) return { file: process.execPath, args: [bin, ...args], shell: false };
  return { file: isWin ? 'npx.cmd' : 'npx', args: [pkg, ...args], shell: isWin };
}

/** @type {{ name: string; child: import('node:child_process').ChildProcess; exited: boolean }[]} */
const procs = [];
let stopping = false;
let exitCode = 0;

function signal(entry, sig) {
  if (entry.exited || entry.child.pid === undefined) return;
  try {
    if (!isWin) process.kill(-entry.child.pid, sig); // 그룹 전체
    else entry.child.kill(sig);
  } catch {
    try {
      entry.child.kill(sig);
    } catch {
      /* 이미 끝남 */
    }
  }
}

function maybeExit() {
  if (procs.every((p) => p.exited)) process.exit(exitCode);
}

function stopAll(sig) {
  if (stopping) return;
  stopping = true;
  for (const p of procs) signal(p, sig);
  // 5초 안에 안 끝나면 강제 종료
  setTimeout(() => {
    for (const p of procs) signal(p, 'SIGKILL');
    process.exit(exitCode || 1);
  }, 5000).unref();
  maybeExit();
}

function start(name, cmd) {
  const child = spawn(cmd.file, cmd.args, {
    cwd: root,
    env,
    // 두 프로세스가 같은 터미널 입력을 다투지 않게 stdin 은 넘기지 않는다 (그래서 별도 그룹이어도 안전)
    stdio: ['ignore', 'inherit', 'inherit'],
    shell: cmd.shell,
    detached: !isWin,
  });
  const entry = { name, child, exited: false };
  procs.push(entry);
  child.on('error', (e) => {
    console.error(`[dev] ${name} 실행 실패: ${e.message}`);
    entry.exited = true;
    exitCode = exitCode || 1;
    stopAll('SIGTERM');
    maybeExit();
  });
  child.on('exit', (code, sig) => {
    entry.exited = true;
    if (!stopping) {
      console.error(`[dev] ${name} 이(가) 끝났다 (${sig ?? code}). 나머지도 끈다.`);
      exitCode = typeof code === 'number' && code !== 0 ? code : 1;
      stopAll('SIGTERM');
    }
    // 그룹에 남은 손자 프로세스 정리
    if (!isWin && child.pid !== undefined) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        /* 그룹이 이미 비었다 */
      }
    }
    maybeExit();
  });
  return entry;
}

process.on('SIGINT', () => {
  console.log('\n[dev] 끄는 중…');
  stopAll('SIGINT');
});
process.on('SIGTERM', () => stopAll('SIGTERM'));
process.on('SIGHUP', () => stopAll('SIGTERM'));
// 어떤 이유로든 이 프로세스가 끝나면 자식 그룹도 끈다
process.on('exit', () => {
  for (const p of procs) signal(p, 'SIGTERM');
});

console.log(`[dev] 방 서버 :${env.CAGE_PORT} + 클라이언트 :${env.CAGE_CLIENT_PORT ?? '5173'} 를 띄운다. 끄려면 Ctrl+C`);
start('방 서버', command('tsx', 'dist/cli.mjs', ['watch', '--clear-screen=false', '--disable-warning=ExperimentalWarning', 'apps/server/src/main.ts']));
start('Vite', command('vite', 'bin/vite.js', ['--config', 'apps/client/vite.config.ts']));
