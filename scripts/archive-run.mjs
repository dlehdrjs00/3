#!/usr/bin/env node
/**
 * E2E·smoke 실행 기록 감싸개 — e2e/run.mjs·apps/client/smoke.mjs를 고치지 않고 감싸서,
 * 실행이 끝나면(실패·중단 포함) 표준 출력·오류와 산출물을 덮이지 않는 곳에 남긴다.
 *
 *   node scripts/archive-run.mjs e2e [run.mjs 인자…]     # npm run e2e -- --no-build --only=E1,E4
 *   node scripts/archive-run.mjs smoke [smoke.mjs 인자…] # npm run smoke:client -- --no-build
 *   node scripts/archive-run.mjs --kind=이름 --out=산출물경로 -- 명령 [인자…]   # 그 밖의 명령
 *
 * 실행마다 test-results/<종류>/<UTC 시각>_<짧은 커밋>[-dirty]/ 를 새로 만들고(겹치면 -2, -3 …) 다음을 쓴다.
 *  - meta.json   : 명령·인자·커밋·작업 트리 더러움·Node·OS·CPU 수·부하·시작/끝 시각·종료 코드·실패 이름·복사한 산출물.
 *                  시작할 때 status:"running"으로 먼저 쓴다(감싸개가 죽어도 흔적이 남는다).
 *  - output.log  : 표준 출력과 오류를 도착 순서대로(줄마다 [+경과초], 표준 오류 줄은 '!' 표시).
 *  - stderr.log  : 표준 오류만.
 *  - out/        : 끝난 뒤 산출물 디렉터리(e2e/out, apps/client/.smoke-out)를 통째로 복사한 것.
 *                  e2e/out은 다음 실행이 시작할 때 지워지므로 여기 사본이 남는 기록이다.
 * 그리고 test-results/<종류>/index.jsonl에 한 줄을 덧붙인다(덮어쓰지 않음).
 *
 * 화면에는 자식의 출력을 그대로 보이고, 종료 코드도 그대로 돌려준다(신호로 끝나면 128+번호).
 * 로그·사본의 텍스트 파일에서 43자 base64url 토큰(요청 키·재접속 키 형식)은 가린다(스크린샷은 손대지 않는다).
 * 기록 위치: WM_TEST_RESULTS_DIR(기본 <저장소>/test-results). 꼬리표: WM_RUN_LABEL.
 */
import { spawn } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { constants } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { appendIndex, currentLoadavg, envInfo, gitInfo, makeRunDir, redact, redactKeys, resultsBase } from './lib/run-meta.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

const PROFILES = {
  e2e: { script: 'e2e/run.mjs', out: 'e2e/out' },
  smoke: { script: 'apps/client/smoke.mjs', out: 'apps/client/.smoke-out' },
};

function parseArgs(argv) {
  const first = argv[0];
  if (first && PROFILES[first]) {
    const p = PROFILES[first];
    return {
      kind: first,
      cmd: process.execPath,
      args: [resolve(ROOT, p.script), ...argv.slice(1)],
      shown: ['node', p.script, ...argv.slice(1)],
      forwarded: argv.slice(1),
      out: resolve(ROOT, p.out),
    };
  }
  const dd = argv.indexOf('--');
  const own = dd === -1 ? argv : argv.slice(0, dd);
  const rest = dd === -1 ? [] : argv.slice(dd + 1);
  const kind = own.find((a) => a.startsWith('--kind='))?.slice(7);
  const out = own.find((a) => a.startsWith('--out='))?.slice(6);
  if (!kind || !/^[A-Za-z0-9_-]{1,32}$/.test(kind) || !rest.length) {
    console.error('사용법: node scripts/archive-run.mjs <e2e|smoke> [인자…]  또는  --kind=이름 [--out=경로] -- 명령 [인자…]');
    process.exit(2);
  }
  return { kind, cmd: rest[0], args: rest.slice(1), shown: rest, forwarded: rest.slice(1), out: out ? resolve(ROOT, out) : null };
}

const run = parseArgs(process.argv.slice(2));
const started = new Date();
const gi = gitInfo(ROOT);
const base = resultsBase(ROOT);
const { dir, name } = makeRunDir(base, run.kind, gi, started);
const meta = {
  kind: run.kind,
  status: 'running',
  runDir: dir,
  command: run.shown.join(' '),
  npmScript: process.env.npm_lifecycle_event ?? null,
  // 감싸개가 자식에게 그대로 넘긴 인자(npm run e2e -- 뒤에 쓴 것)
  args: run.forwarded,
  cwd: ROOT,
  git: gi,
  env: { ...envInfo(), playwrightPath: process.env.PLAYWRIGHT_PATH || null, smokePort: process.env.SMOKE_PORT || null },
  startedAt: started.toISOString(),
  outSource: run.out ? (relative(ROOT, run.out).startsWith('..') ? run.out : relative(ROOT, run.out)) : null,
};
const writeMeta = () => writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
writeMeta();

const all = createWriteStream(join(dir, 'output.log'));
const errOnly = createWriteStream(join(dir, 'stderr.log'));
let redactedInLogs = 0;
const elapsed = () => `[+${((Date.now() - started.getTime()) / 1000).toFixed(3).padStart(8)}s]`;
const smokeFails = [];
function lineSink(isErr) {
  let buf = '';
  // 덩어리 경계에서 한글(여러 바이트) 글자가 잘려도 깨지지 않게
  const dec = new StringDecoder('utf8');
  const emit = (line) => {
    const r = redactKeys(line);
    redactedInLogs += r.count;
    all.write(`${elapsed()}${isErr ? '!' : ' '} ${r.text}\n`);
    if (isErr) errOnly.write(r.text + '\n');
    // smoke는 결과 파일이 없으므로 '  ✗ 항목' 줄을 실패 이름으로 모은다
    const m = /^\s+✗ (.+)$/.exec(r.text);
    if (m && !isErr) smokeFails.push(m[1]);
  };
  return {
    push(chunk) {
      buf += dec.write(chunk);
      let i;
      while ((i = buf.indexOf('\n')) !== -1) {
        emit(buf.slice(0, i).replace(/\r$/, ''));
        buf = buf.slice(i + 1);
      }
    },
    end() {
      buf += dec.end();
      if (buf) emit(buf);
      buf = '';
    },
  };
}
const outSink = lineSink(false);
const errSink = lineSink(true);

const child = spawn(run.cmd, run.args, { cwd: ROOT, env: process.env, stdio: ['inherit', 'pipe', 'pipe'] });
child.stdout.on('data', (d) => {
  process.stdout.write(d);
  outSink.push(d);
});
child.stderr.on('data', (d) => {
  process.stderr.write(d);
  errSink.push(d);
});

// 터미널의 Ctrl-C는 같은 프로세스 묶음의 자식에게도 간다. 감싸개는 바로 죽지 않고 자식이 정리하고 끝나기를 기다린 뒤 기록한다.
// 감싸개에게만 온 신호는 자식에게 SIGINT로 넘긴다(run.mjs·smoke.mjs는 SIGINT에서 하니스·서버를 정리한다).
let signalled = null;
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    signalled = signalled ?? sig;
    try {
      child.kill('SIGINT');
    } catch {
      // 이미 끝남
    }
  });
}

function countFiles(p) {
  let files = 0;
  let bytes = 0;
  let newestMs = 0;
  const walk = (d) => {
    for (const ent of readdirSync(d, { withFileTypes: true })) {
      const q = join(d, ent.name);
      if (ent.isDirectory()) walk(q);
      else {
        const st = statSync(q);
        files += 1;
        bytes += st.size;
        newestMs = Math.max(newestMs, st.mtimeMs);
      }
    }
  };
  walk(p);
  return { files, bytes, newestMs };
}

function redactTextFiles(p) {
  let n = 0;
  const walk = (d) => {
    for (const ent of readdirSync(d, { withFileTypes: true })) {
      const q = join(d, ent.name);
      if (ent.isDirectory()) walk(q);
      else if (/\.(json|txt|log|md|html)$/i.test(ent.name)) {
        const r = redactKeys(readFileSync(q, 'utf8'));
        if (r.count) {
          writeFileSync(q, r.text);
          n += r.count;
        }
      }
    }
  };
  walk(p);
  return n;
}

function e2eFailures(outDir) {
  const f = join(outDir, 'results.json');
  if (!existsSync(f)) return { resultsJson: false, failed: null };
  try {
    const j = JSON.parse(readFileSync(f, 'utf8'));
    const scen = Array.isArray(j.scenarios) ? j.scenarios : [];
    return {
      resultsJson: true,
      ranAt: j.ranAt ?? null,
      browser: j.environment?.browser ?? null,
      scenarios: scen.map((s) => `${s.id}:${s.result}`),
      failed: scen
        .filter((s) => s.result !== 'PASS')
        .map((s) => ({
          id: s.id,
          title: s.title,
          result: s.result,
          error: s.error ? redact(String(s.error)) : null,
          failedChecks: (s.checks ?? []).filter((c) => !c.ok).map((c) => redact(String(c.label))),
          ms: s.ms ?? null,
        })),
    };
  } catch (e) {
    return { resultsJson: true, failed: null, parseError: String(e?.message ?? e) };
  }
}

function finish(code, signal, spawnError) {
  outSink.end();
  errSink.end();
  const ended = new Date();
  const exitCode = spawnError ? 1 : code ?? 128 + (constants.signals[signal] ?? 0);
  meta.status = 'finished';
  meta.endedAt = ended.toISOString();
  meta.durationMs = ended - started;
  meta.loadavgAtEnd = currentLoadavg();
  meta.exitCode = exitCode;
  meta.childSignal = signal ?? null;
  meta.wrapperSignal = signalled;
  if (spawnError) meta.spawnError = String(spawnError.message ?? spawnError);

  // 산출물 복사(실패해도 남긴다)
  if (run.out) {
    if (existsSync(run.out)) {
      try {
        // 이번 실행보다 오래된 산출물뿐이면(자식이 산출물을 지우기 전에 끝남) 지난 실행의 것이므로 stale로 표시한다
        const src = countFiles(run.out);
        const stale = src.files > 0 && src.newestMs < started.getTime();
        const dest = join(dir, 'out');
        cpSync(run.out, dest, { recursive: true, preserveTimestamps: true });
        const red = redactTextFiles(dest);
        meta.out = { copied: true, files: src.files, bytes: src.bytes, newestAt: src.newestMs ? new Date(src.newestMs).toISOString() : null, stale, redactedTokens: red };
      } catch (e) {
        meta.out = { copied: false, error: String(e?.message ?? e) };
      }
    } else {
      meta.out = { copied: false, error: `${meta.outSource} 없음(자식이 만들기 전에 끝났을 수 있음)` };
    }
  }
  let failedNames = [];
  if (run.kind === 'e2e') {
    meta.e2e = meta.out?.stale ? { resultsJson: false, failed: null, note: '지난 실행의 results.json뿐이라 쓰지 않음' } : e2eFailures(join(dir, 'out'));
    if (meta.e2e.failed) failedNames = meta.e2e.failed.map((f) => `${f.id} ${f.title}`);
    else if (exitCode !== 0)
      failedNames = [signalled || signal ? '(중단됨 — results.json 없음, output.log 참고)' : '(results.json 없음 — 결과를 쓰기 전에 끝남, output.log 참고)'];
  } else if (run.kind === 'smoke') {
    meta.smoke = { failedChecks: smokeFails.slice(0, 200) };
    failedNames = smokeFails.slice(0, 200);
    if (exitCode !== 0 && !failedNames.length) failedNames = ['(✗ 항목 없이 실패 — 서버 기동·빌드 등, output.log 참고)'];
  } else if (exitCode !== 0) {
    failedNames = [`(종료 코드 ${exitCode})`];
  }
  meta.failedNames = failedNames;
  meta.result = exitCode === 0 ? 'passed' : signalled || signal ? 'interrupted' : 'failed';
  meta.redactedTokensInLogs = redactedInLogs;
  writeMeta();
  appendIndex(base, run.kind, {
    dir: name,
    startedAt: meta.startedAt,
    durationMs: meta.durationMs,
    commit: gi.short,
    dirty: gi.dirty,
    label: meta.env.label,
    args: meta.args,
    exitCode,
    result: meta.result,
    failedNames,
  });
  const done = () => {
    const relDir = relative(process.cwd(), dir);
    const where = relDir && !relDir.startsWith('..') ? relDir : dir;
    process.stderr.write(`\n[실행 기록] ${where}/ (종료 코드 ${exitCode}${failedNames.length ? `, 실패 ${failedNames.length}건` : ''}; meta.json·output.log${meta.out?.copied ? '·out/' : ''})\n`);
    process.exit(exitCode);
  };
  let pending = 2;
  const one = () => {
    pending -= 1;
    if (pending === 0) done();
  };
  all.end(one);
  errOnly.end(one);
}

let finished = false;
child.on('error', (e) => {
  if (finished) return;
  finished = true;
  finish(null, null, e);
});
child.on('close', (code, signal) => {
  if (finished) return;
  finished = true;
  finish(code, signal, null);
});
