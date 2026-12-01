#!/usr/bin/env node
/**
 * 전체 Vitest를 여러 번 돌려 간헐 실패의 이름을 잡는다(실행마다 기록은 vitest-archive-reporter가 남긴다).
 *
 *   npm run test:repeat -- --runs=20
 *   npm run test:repeat -- --runs=10 --load=4 --nice=10 --label=부하4
 *   node scripts/repeat-vitest.mjs --runs=5 -- apps/server/src/security.test.ts   # -- 뒤는 vitest 인자
 *
 * 옵션
 *   --runs=N         반복 횟수(기본 10). 실패해도 멈추지 않고 끝까지 돈다(처음 실패도 그대로 남는다).
 *   --load=K         실행하는 동안 바쁜 루프 node 프로세스 K개를 띄워 CPU 부하를 준다(끝나면 끈다).
 *   --nice=N         vitest와 바쁜 루프를 nice N으로 실행한다. 같은 기계에서 다른 사람이 일할 때 그쪽 프로세스를 덜 방해하면서도
 *                    이쪽 vitest는 같은 우선순위의 바쁜 루프와 CPU를 나눠 부하를 그대로 받는다.
 *   --label=이름     WM_RUN_LABEL 앞부분(실행마다 '<이름>-<회차>'). 기본 'repeat'.
 *   --cwd=경로       다른 작업 사본(git worktree)에서 돌린다. 그 사본의 node_modules/vitest를 쓴다.
 *   --with-reporter  그 사본의 설정에 기록 리포터가 없을 때 --reporter=default --reporter=<이 리포터>를 붙인다.
 * 기록 위치는 WM_TEST_RESULTS_DIR(기본 <cwd>/test-results). 끝에 이번 반복의 실패 이름별 횟수를 보인다.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resultsBase } from './lib/run-meta.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const dd = argv.indexOf('--');
const own = dd === -1 ? argv : argv.slice(0, dd);
const passThrough = dd === -1 ? [] : argv.slice(dd + 1);
const opt = (name, def) => {
  const a = own.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : def;
};
const RUNS = Number(opt('runs', '10'));
const LOAD = Number(opt('load', '0'));
const NICE = opt('nice', null);
const LABEL = opt('label', 'repeat');
const CWD = resolve(opt('cwd', process.cwd()));
const WITH_REPORTER = own.includes('--with-reporter');
const unknown = own.filter((x) => !/^--(runs|load|nice|label|cwd)=/.test(x) && x !== '--with-reporter');
if (unknown.length || !Number.isInteger(RUNS) || RUNS < 1 || !Number.isInteger(LOAD) || LOAD < 0) {
  console.error(`알 수 없는 인자 또는 잘못된 값: ${unknown.join(' ') || own.join(' ')}`);
  process.exit(2);
}
const VITEST = resolve(CWD, 'node_modules/vitest/vitest.mjs');
if (!existsSync(VITEST)) {
  console.error(`${VITEST} 가 없어요. 그 사본에서 npm ci를 먼저 해 주세요.`);
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withNice = (cmd, args) => (NICE !== null ? ['nice', ['-n', String(NICE), cmd, ...args]] : [cmd, args]);

const loaders = [];
function startLoad() {
  for (let i = 0; i < LOAD; i += 1) {
    const [c, a] = withNice(process.execPath, ['-e', 'for(;;){}']);
    loaders.push(spawn(c, a, { stdio: 'ignore' }));
  }
}
function stopLoad() {
  for (const p of loaders.splice(0)) {
    try {
      p.kill('SIGKILL');
    } catch {
      // 이미 끝남
    }
  }
}
process.on('exit', stopLoad);
let interrupted = false;
process.on('SIGINT', () => {
  interrupted = true;
});
process.on('SIGTERM', () => {
  interrupted = true;
});

function runOnce(i) {
  const label = `${LABEL}-${String(i).padStart(2, '0')}`;
  const args = [VITEST, 'run', ...(WITH_REPORTER ? ['--reporter=default', `--reporter=${resolve(HERE, 'vitest-archive-reporter.mjs')}`] : []), ...passThrough];
  const [c, a] = withNice(process.execPath, args);
  return new Promise((res) => {
    const child = spawn(c, a, {
      cwd: CWD,
      env: { ...process.env, WM_RUN_LABEL: label, FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let tail = '';
    const keep = (d) => {
      tail = (tail + d).slice(-4000);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('close', (code, signal) => res({ label, code, signal, tail }));
  });
}

const base = resultsBase(CWD);
function readIndex() {
  const idx = resolve(base, 'vitest/index.jsonl');
  if (!existsSync(idx)) return [];
  return readFileSync(idx, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l)];
      } catch {
        return [];
      }
    });
}

const t0 = Date.now();
const startedAt = new Date().toISOString();
console.log(`- 반복 ${RUNS}번, 부하 ${LOAD}개${NICE !== null ? `, nice ${NICE}` : ''}, 꼬리표 ${LABEL}-NN, 사본 ${CWD}`);
startLoad();
if (LOAD) await sleep(500);
const outcomes = [];
for (let i = 1; i <= RUNS && !interrupted; i += 1) {
  const r = await runOnce(i);
  outcomes.push(r);
  const e = readIndex().find((x) => x.label === r.label && x.startedAt >= startedAt);
  const line = e
    ? `${e.passed}/${e.tests} 통과, 실패 ${e.failed}, ${(e.durationMs / 1000).toFixed(1)}초, 부하 ${e.loadavg.join('→')}, ${e.dir}${e.failedNames.length ? `\n    실패: ${e.failedNames.join('\n    실패: ')}` : ''}`
    : '(기록 없음)';
  console.log(`  ${r.label}: 종료 ${r.code ?? r.signal} · ${line}`);
}
stopLoad();

// 이번 반복의 기록만 모아 실패 이름별로 센다
const mine = readIndex().filter((e) => e.startedAt >= startedAt && typeof e.label === 'string' && e.label.startsWith(`${LABEL}-`));
const tally = new Map();
for (const e of mine) for (const n of [...e.failedNames, ...(e.flakyNames ?? []).map((x) => `(재시도 통과) ${x}`)]) tally.set(n, (tally.get(n) ?? 0) + 1);
const failedRuns = outcomes.filter((o) => o.code !== 0).length;
console.log(`\n반복 ${outcomes.length}번(기록 ${mine.length}개) 중 실패 ${failedRuns}번 · ${((Date.now() - t0) / 1000).toFixed(0)}초 · 기록 ${resolve(base, 'vitest')}`);
if (mine.length !== outcomes.length) console.log(`  주의: 기록 수가 실행 수와 달라요(리포터가 설정에 없으면 --with-reporter).`);
for (const [n, c] of [...tally].sort((a, b) => b[1] - a[1])) console.log(`  ${c}회  ${n}`);
for (const o of outcomes.filter((x) => x.code !== 0 && !mine.some((e) => e.label === x.label && e.failedNames.length))) {
  console.log(`  ${o.label}: 실패 이름 없이 종료 ${o.code ?? o.signal}. 마지막 출력:\n${o.tail.split('\n').slice(-15).join('\n')}`);
}
process.exit(interrupted ? 130 : failedRuns ? 1 : 0);
