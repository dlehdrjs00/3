// 개발 모드: 방 서버(tsx watch, :8787) + Vite 개발 서버(:5173, /ws 프록시)를 함께 띄운다.
import { spawn } from 'node:child_process';

const procs = [];
function run(name, cmd, args) {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  const tag = (s) => s.toString().split('\n').filter(Boolean).map((l) => `[${name}] ${l}`).join('\n');
  p.stdout.on('data', (d) => console.log(tag(d)));
  p.stderr.on('data', (d) => console.error(tag(d)));
  p.on('exit', (code) => {
    console.log(`[${name}] 종료 (code ${code})`);
    for (const q of procs) if (q !== p && !q.killed) q.kill();
    process.exit(code ?? 0);
  });
  procs.push(p);
}

run('server', 'npx', ['tsx', 'watch', 'apps/server/src/main.ts']);
run('client', 'npm', ['run', 'dev', '-w', '@de/client']);
console.log('개발 모드: 브라우저에서 http://localhost:5173 을 여세요 (서버 :8787).');

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => procs.forEach((p) => p.kill(sig)));
