/**
 * Vitest 실행 기록 리포터 — 실패 기록이 다음 실행에 덮이지 않게 한다.
 *
 * vitest.config.ts에서 기본 리포터와 함께 건다: reporters: ['default', new ArchiveReporter()].
 * CLI에서 --reporter를 주면 설정의 reporters를 대신하므로, 기록을 남기려면 함께 준다:
 *   npx vitest run --reporter=default --reporter=./scripts/vitest-archive-reporter.mjs
 *
 * 실행마다 test-results/vitest/<UTC 시각>_<짧은 커밋>[-dirty]/ 를 새로 만들고(겹치면 -2, -3 …) 다음을 쓴다.
 *  - summary.json  : 명령·커밋·작업 트리 더러움·Node·OS·CPU 수·부하·Vitest 버전·설정(retry·시간 제한·풀·seed)·
 *                    시작/끝 시각·파일/테스트 수·통과/실패/건너뜀·실패 이름·가장 느린 테스트·파일별 상태.
 *                    시작할 때 status:"running"으로 먼저 쓰고 끝날 때 채운다(중간에 죽어도 흔적이 남는다).
 *  - failures.json : 실패마다 파일·전체 이름·오류 메시지·스택·소요 시간·재시도 횟수. 실패가 없으면 [].
 *                    재시도 끝에 통과한 테스트(flaky)도 finalState:"passed"로 남긴다(재시도로 처음 실패를 가리지 않음).
 *                    수집 오류(파일을 못 읽음)·훅 오류·처리되지 않은 오류도 kind로 구분해 남긴다.
 *  - durations.jsonl : 모든 테스트의 [파일, 전체 이름, 소요 ms, 상태] 한 줄씩(시간 의존 테스트의 여유를 실행끼리 비교).
 * 그리고 test-results/vitest/index.jsonl에 실행 한 줄을 덧붙인다(덮어쓰지 않음, 반복 실행 집계용).
 *
 * 감시 모드(vitest, test:watch)에서는 기록하지 않는다(재실행마다 디렉터리가 쌓이므로). WM_ARCHIVE_WATCH=1이면 기록.
 * 기록 위치: WM_TEST_RESULTS_DIR(기본 <저장소>/test-results). 반복 실행 꼬리표: WM_RUN_LABEL.
 * 오류 메시지·스택·로그의 43자 base64url 토큰(요청 키·재접속 키 형식)은 가린다.
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { appendIndex, currentLoadavg, envInfo, gitInfo, makeRunDir, redact, resultsBase } from './lib/run-meta.mjs';

const KIND = 'vitest';
const MAX_LOGS_PER_FAILURE = 40;
const MAX_LOG_CHARS = 4000;

function vitestVersion(vitest) {
  if (vitest && typeof vitest.version === 'string') return vitest.version;
  try {
    return createRequire(import.meta.url)('vitest/package.json').version;
  } catch {
    return null;
  }
}

function iso(ms) {
  return typeof ms === 'number' && ms > 1e12 ? new Date(ms).toISOString() : null;
}

function serializeError(e) {
  if (!e || typeof e !== 'object') return { message: redact(String(e)) };
  const out = {
    name: e.name ?? null,
    message: redact(String(e.message ?? '')),
    stack: e.stack ? redact(String(e.stack)) : null,
  };
  if (typeof e.diff === 'string' && e.diff) out.diff = redact(e.diff);
  if (e.cause) out.cause = serializeError(e.cause);
  return out;
}

function shuffleOn(seq) {
  const s = seq?.shuffle;
  if (!s) return false;
  if (s === true) return true;
  return Boolean(s.files || s.tests);
}

export default class ArchiveReporter {
  constructor(options = {}) {
    this.options = options;
    this.vitest = null;
    this.run = null;
  }

  onInit(vitest) {
    this.vitest = vitest;
  }

  enabled() {
    const cfg = this.vitest?.config;
    if (!cfg) return false;
    if (cfg.watch && !process.env.WM_ARCHIVE_WATCH) return false;
    return true;
  }

  // 기록이 실패해도 시험 실행 자체를 깨뜨리지 않는다. 대신 표준 오류에 크게 알린다(기록 없이 지나가지 않게)
  onTestRunStart(specifications) {
    try {
      this.start(specifications);
    } catch (e) {
      this.run = null;
      process.stderr.write(`\n[실행 기록 실패] 시작 기록을 쓰지 못했어요: ${e?.message ?? e}\n`);
    }
  }

  onTestRunEnd(testModules, unhandledErrors, reason) {
    if (!this.run) return;
    try {
      this.finish(testModules, unhandledErrors, reason);
    } catch (e) {
      process.stderr.write(`\n[실행 기록 실패] ${this.run?.dir ?? ''} 에 결과를 쓰지 못했어요: ${e?.message ?? e}\n`);
    } finally {
      this.run = null;
    }
  }

  start(specifications) {
    this.run = null;
    if (!this.enabled()) return;
    const cfg = this.vitest.config;
    const root = cfg.root ?? process.cwd();
    const started = new Date();
    const gi = gitInfo(root);
    const base = resultsBase(root);
    const { dir, name } = makeRunDir(base, KIND, gi, started);
    const seq = cfg.sequence ?? {};
    const shuffled = shuffleOn(seq);
    this.run = {
      root,
      base,
      dir,
      name,
      started,
      summary: {
        kind: KIND,
        status: 'running',
        runDir: dir,
        command: ['vitest', ...process.argv.slice(2)].join(' '),
        npmScript: process.env.npm_lifecycle_event ?? null,
        argv: process.argv.slice(1),
        cwd: process.cwd(),
        git: gi,
        env: envInfo(),
        vitestVersion: vitestVersion(this.vitest),
        config: {
          retry: cfg.retry ?? 0,
          testTimeout: cfg.testTimeout ?? null,
          hookTimeout: cfg.hookTimeout ?? null,
          pool: cfg.pool ?? null,
          maxWorkers: cfg.maxWorkers ?? null,
          fileParallelism: cfg.fileParallelism ?? null,
          isolate: cfg.isolate ?? null,
          include: cfg.include ?? null,
          sequence: { shuffle: seq.shuffle ?? false, concurrent: seq.concurrent ?? false },
        },
        seed: shuffled ? seq.seed : '섞지 않음(sequence.shuffle 꺼짐 — 파일 순서는 기본 sequencer, 테스트 순서는 정의 순서)',
        startedAt: started.toISOString(),
        plannedFiles: Array.isArray(specifications) ? specifications.length : null,
      },
    };
    this.write('summary.json', this.run.summary);
  }

  write(file, data) {
    writeFileSync(join(this.run.dir, file), JSON.stringify(data, null, 2) + '\n');
  }

  rel(moduleId) {
    return relative(this.run.root, moduleId) || moduleId;
  }

  finish(testModules, unhandledErrors, reason) {
    const { summary } = this.run;
    const ended = new Date();
    const failures = [];
    const counts = { total: 0, passed: 0, failed: 0, skipped: 0, pending: 0 };
    const all = [];
    const modules = [];
    let failedFiles = 0;

    for (const mod of testModules) {
      const file = this.rel(mod.moduleId);
      let modTests = 0;
      let modFailed = 0;
      for (const t of mod.children.allTests()) {
        modTests += 1;
        counts.total += 1;
        const r = t.result();
        const d = t.diagnostic?.() ?? {};
        if (r.state === 'passed') counts.passed += 1;
        else if (r.state === 'failed') counts.failed += 1;
        else if (r.state === 'skipped') counts.skipped += 1;
        else counts.pending += 1;
        if (typeof d.duration === 'number') all.push({ file, fullName: t.fullName, durationMs: Math.round(d.duration), state: r.state });
        const errors = r.errors ?? [];
        // 실패, 또는 재시도 끝에 통과했지만 오류를 남긴 테스트(flaky)
        if (r.state === 'failed' || (r.state === 'passed' && errors.length > 0)) {
          if (r.state === 'failed') modFailed += 1;
          let logs = [];
          try {
            logs = (t.logs?.() ?? []).slice(-MAX_LOGS_PER_FAILURE).map((l) => ({
              type: l.type,
              content: redact(String(l.content ?? '').slice(0, MAX_LOG_CHARS)),
            }));
          } catch {
            logs = [];
          }
          failures.push({
            kind: 'test',
            finalState: r.state,
            file,
            fullName: t.fullName,
            name: t.name,
            location: t.location ?? null,
            durationMs: typeof d.duration === 'number' ? Math.round(d.duration) : null,
            startedAt: iso(d.startTime),
            retryCount: d.retryCount ?? 0,
            repeatCount: d.repeatCount ?? 0,
            flaky: Boolean(d.flaky),
            attempts: (() => {
              try {
                return t.attempts?.().length ?? null;
              } catch {
                return null;
              }
            })(),
            timeout: t.options?.timeout ?? null,
            errors: errors.map(serializeError),
            logs,
          });
        }
      }
      // 수집 오류(문법 오류·import 실패 등): 테스트가 하나도 실행되지 않았을 수 있다
      for (const e of mod.errors?.() ?? []) {
        failures.push({ kind: 'module', file, fullName: `${file} (수집·파일 오류)`, errors: [serializeError(e)] });
      }
      // beforeAll/afterAll 등 스위트 훅 오류
      for (const s of mod.children.allSuites?.() ?? []) {
        for (const e of s.errors?.() ?? []) {
          failures.push({ kind: 'suite', file, fullName: s.fullName, errors: [serializeError(e)] });
        }
      }
      const state = mod.state();
      if (state === 'failed') failedFiles += 1;
      const md = mod.diagnostic?.() ?? {};
      modules.push({
        file,
        state,
        tests: modTests,
        failed: modFailed,
        durationMs: typeof md.duration === 'number' ? Math.round(md.duration) : null,
        collectMs: typeof md.collectDuration === 'number' ? Math.round(md.collectDuration) : null,
        workerId: md.workerId ?? null,
        concurrencyId: md.concurrencyId ?? null,
      });
    }
    for (const e of unhandledErrors ?? []) {
      failures.push({ kind: 'unhandled', file: null, fullName: '(처리되지 않은 오류)', errors: [serializeError(e)] });
    }

    all.sort((a, b) => b.durationMs - a.durationMs);
    const failedNames = failures.filter((f) => f.kind !== 'test' || f.finalState === 'failed').map((f) => `${f.file ?? '-'} > ${f.fullName}`);
    const flakyNames = failures.filter((f) => f.kind === 'test' && f.finalState === 'passed').map((f) => `${f.file} > ${f.fullName}`);

    Object.assign(summary, {
      status: 'finished',
      reason,
      result: failedNames.length || reason === 'failed' ? 'failed' : reason === 'interrupted' ? 'interrupted' : 'passed',
      endedAt: ended.toISOString(),
      durationMs: ended - this.run.started,
      loadavgAtEnd: currentLoadavg(),
      files: { total: testModules.length, failed: failedFiles, passed: testModules.length - failedFiles },
      tests: counts,
      failedNames,
      flakyNames,
      unhandledErrors: (unhandledErrors ?? []).length,
      note:
        reason === 'failed' && !failedNames.length
          ? testModules.length === 0
            ? '실행한 테스트 파일이 없음(필터·include 확인)'
            : 'Vitest가 실패로 끝났으나 실패한 테스트 이름이 없음(설정·전역 오류 확인, 표준 출력 참고)'
          : null,
      slowest: all.slice(0, 10).map(({ state, ...x }) => x),
      modules,
    });
    this.write('failures.json', failures);
    // 모든 테스트의 소요 시간(한 줄에 하나). 시간 제한이 있는 테스트의 여유를 실행끼리 비교할 때 쓴다
    writeFileSync(
      join(this.run.dir, 'durations.jsonl'),
      all
        .slice()
        .sort((a, b) => (a.file === b.file ? a.fullName.localeCompare(b.fullName) : a.file.localeCompare(b.file)))
        .map((x) => JSON.stringify([x.file, x.fullName, x.durationMs, x.state]))
        .join('\n') + (all.length ? '\n' : ''),
    );
    this.write('summary.json', summary);
    appendIndex(this.run.base, KIND, {
      dir: this.run.name,
      startedAt: summary.startedAt,
      durationMs: summary.durationMs,
      commit: summary.git.short,
      dirty: summary.git.dirty,
      label: summary.env.label,
      loadavg: [summary.env.loadavgAtStart[0], summary.loadavgAtEnd[0]],
      result: summary.result,
      files: summary.files.total,
      tests: counts.total,
      passed: counts.passed,
      failed: counts.failed,
      skipped: counts.skipped,
      failedNames,
      flakyNames,
    });
    const relWhere = relative(process.cwd(), this.run.dir);
    const where = relWhere && !relWhere.startsWith('..') ? relWhere : this.run.dir;
    const tail = failedNames.length ? ` — 실패 ${failedNames.length}건: failures.json` : '';
    process.stdout.write(`\n[실행 기록] ${where}/ (summary.json${tail})\n`);
  }
}
