/**
 * E2E 프로세스 도우미 — 전용 빌드, 방 서버 자식 프로세스(빈 포트 선택·상태 확인·종료).
 * 로컬 실행 파일(node_modules/…)을 node 로 직접 띄운다(npx 를 거치면 신호가 손자까지 전달되지 않는다).
 * POSIX 에서는 자식을 별도 프로세스 그룹으로 띄우고 그룹 전체에 신호를 보낸다.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, createWriteStream } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

const isWin = process.platform === 'win32';

/** 로컬 실행 파일이 있으면 node 로 직접, 없으면 npx 로 */
function command(root, pkg, binRel, args) {
  const bin = join(root, 'node_modules', pkg, binRel);
  if (existsSync(bin)) return { file: process.execPath, args: [bin, ...args], shell: false };
  return { file: isWin ? 'npx.cmd' : 'npx', args: [pkg, ...args], shell: isWin };
}

/** 자식 프로세스를 끝까지 기다린다. 출력은 로그 파일로. */
function runToEnd(root, cmd, env, logFile, timeoutMs) {
  return new Promise((resolve) => {
    const log = createWriteStream(logFile);
    const child = spawn(cmd.file, cmd.args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], shell: cmd.shell, detached: !isWin });
    let tail = '';
    const onData = (d) => {
      log.write(d);
      tail = (tail + d.toString()).slice(-4000);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    const timer = setTimeout(() => {
      killGroup(child, 'SIGKILL');
    }, timeoutMs);
    child.on('error', (e) => {
      clearTimeout(timer);
      log.end();
      resolve({ code: -1, tail: `${tail}\n${e.message}` });
    });
    child.on('exit', (code, sig) => {
      clearTimeout(timer);
      log.end();
      resolve({ code: code ?? (sig ? 128 : -1), tail });
    });
  });
}

/**
 * 전용 빌드: vite build --config apps/client/vite.config.ts --outDir <절대 경로> --emptyOutDir
 * (vite.config 의 root 가 apps/client 라서 상대 outDir 은 apps/client 기준이 된다 → 반드시 절대 경로)
 */
export async function buildClient(root, outDir, logFile) {
  mkdirSync(outDir, { recursive: true });
  const cmd = command(root, 'vite', 'bin/vite.js', ['build', '--config', 'apps/client/vite.config.ts', '--outDir', outDir, '--emptyOutDir']);
  const t0 = Date.now();
  const r = await runToEnd(root, cmd, { ...process.env, FORCE_COLOR: '0' }, logFile, 180000);
  return { ...r, ms: Date.now() - t0, ok: r.code === 0 && existsSync(join(outDir, 'index.html')) };
}

function portFree(port, host = '0.0.0.0') {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, host);
  });
}

/** 8811~8819 중 빈 포트 */
export async function pickPort(from = 8811, to = 8819) {
  for (let p = from; p <= to; p++) {
    if (await portFree(p)) return p;
  }
  return null;
}

function killGroup(child, sig) {
  if (!child || child.pid === undefined || child.exitCode !== null) return;
  try {
    if (!isWin) process.kill(-child.pid, sig);
    else child.kill(sig);
  } catch {
    try {
      child.kill(sig);
    } catch {
      /* 이미 끝남 */
    }
  }
}

async function waitHealthy(url, child, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (child.exitCode !== null) return false;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (res.ok) return true;
    } catch {
      /* 아직 안 뜸 */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

/**
 * 방 서버를 자식 프로세스로 띄운다: CAGE_PORT=<port> CAGE_DB=:memory: CAGE_STATIC=<dist> tsx apps/server/src/main.ts
 * 반환: { port, url, stop(), log }
 */
export async function startServerProcess(root, { port, staticDir, logFile }) {
  const env = { ...process.env, CAGE_PORT: String(port), CAGE_HOST: '127.0.0.1', CAGE_DB: ':memory:', CAGE_STATIC: staticDir, FORCE_COLOR: '0' };
  const cmd = command(root, 'tsx', 'dist/cli.mjs', ['apps/server/src/main.ts']);
  const log = createWriteStream(logFile);
  const child = spawn(cmd.file, cmd.args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], shell: cmd.shell, detached: !isWin });
  let tail = '';
  const onData = (d) => {
    log.write(d);
    tail = (tail + d.toString()).slice(-4000);
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  const exited = new Promise((r) => child.on('exit', (code, sig) => r({ code, sig })));
  const url = `http://127.0.0.1:${port}`;
  const ok = await waitHealthy(`${url}/healthz`, child, 30000);
  const stop = async () => {
    if (child.exitCode === null) {
      killGroup(child, 'SIGTERM');
      const t = setTimeout(() => killGroup(child, 'SIGKILL'), 5000);
      await exited;
      clearTimeout(t);
    }
    // 그룹에 남은 손자 프로세스 정리
    killGroup(child, 'SIGKILL');
    log.end();
  };
  if (!ok) {
    await stop();
    return { ok: false, port, url, tail: () => tail, stop: async () => {} };
  }
  return { ok: true, port, url, pid: child.pid, child, stop, tail: () => tail };
}

/** 이 프로세스가 어떤 이유로 끝나도 자식 그룹은 끈다 */
export function guardChildren(getChildren) {
  const kill = () => {
    for (const c of getChildren()) killGroup(c, 'SIGTERM');
  };
  process.on('exit', kill);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(sig, () => {
      kill();
      process.exit(130);
    });
  }
}

export function ensureDir(p) {
  mkdirSync(p, { recursive: true });
  return p;
}
