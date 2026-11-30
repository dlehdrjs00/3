#!/usr/bin/env node
/**
 * 브라우저 E2E·모바일 에뮬레이션 점검 — `npm run e2e` (= node e2e/run.mjs)
 *
 *  1) 전용 빌드:  vite build --config apps/client/vite.config.ts --outDir e2e/out/dist --emptyOutDir
 *  2) 방 서버:    CAGE_PORT=<8811~8819 중 빈 포트> CAGE_DB=:memory: CAGE_STATIC=e2e/out/dist  tsx apps/server/src/main.ts (자식 프로세스)
 *  3) 시나리오:   S1 두 사람 실플레이 · S2 1인 연습→도록 · S3 재접속 · S4 기기 매트릭스 · S5 키보드 전용 · S6 색 비의존
 *  4) 서버 종료 → e2e/out/report.json + e2e/out/screens/*.png → 실패가 있으면 종료 코드 1
 *
 * 선택 인자
 *  --skip-build        이미 만든 e2e/out/dist 를 그대로 쓴다
 *  --only S1,S4        일부 시나리오만
 *  --quiet             단계 로그 줄이기
 *
 * Playwright 는 Chromium 만 쓴다(WebKit 미설치 — iPad Safari 엔진은 '미검증'으로 따로 표기).
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { buildClient, guardChildren, pickPort, startServerProcess } from './lib/proc.mjs';
import { selectorLog } from './lib/helpers.mjs';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'e2e', 'out');
const distDir = join(outDir, 'dist');

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const optVal = (n) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : undefined;
};
const only = optVal('--only')?.split(',').map((s) => s.trim().toUpperCase());
const quiet = flag('--quiet');

const SCENARIOS = [
  ['S1', './scenarios/s1-two-player.mjs'],
  ['S2', './scenarios/s2-practice-catalog.mjs'],
  ['S3', './scenarios/s3-resume.mjs'],
  ['S4', './scenarios/s4-devices.mjs'],
  ['S5', './scenarios/s5-keyboard.mjs'],
  ['S6', './scenarios/s6-color.mjs'],
];

let server = null;
guardChildren(() => (server?.child ? [server.child] : []));

async function main() {
  mkdirSync(outDir, { recursive: true });
  // 지난 실행의 스크린숏·다운로드는 지운다(빌드 산출물은 빌드가 비운다)
  for (const d of ['screens', 'downloads']) rmSync(join(outDir, d), { recursive: true, force: true });

  const report = {
    tool: 'e2e/run.mjs',
    startedAt: new Date().toISOString(),
    env: {
      os: `${os.type()} ${os.release()} (${process.platform}/${process.arch})`,
      node: process.version,
      playwright: null,
      chromium: null,
      webkit: '미설치 — iPad Safari 엔진 미검증',
    },
    build: null,
    server: null,
    scenarios: [],
    selectors: null,
    summary: null,
  };

  let playwright;
  try {
    playwright = require('playwright');
    report.env.playwright = require('playwright/package.json').version;
  } catch (e) {
    console.error('[e2e] playwright 를 불러오지 못했다:', e.message);
    process.exit(1);
  }

  // 1) 빌드
  if (flag('--skip-build') && existsSync(join(distDir, 'index.html'))) {
    report.build = { skipped: true, outDir: 'e2e/out/dist' };
    console.log('[e2e] 빌드 건너뜀 (e2e/out/dist 재사용)');
  } else {
    console.log('[e2e] 전용 빌드 → e2e/out/dist');
    const b = await buildClient(root, distDir, join(outDir, 'build.log'));
    report.build = { ok: b.ok, ms: b.ms, outDir: 'e2e/out/dist', log: 'e2e/out/build.log' };
    if (!b.ok) {
      console.error('[e2e] 빌드 실패:\n' + b.tail);
      report.build.tail = b.tail;
      finish(report, 1);
      return;
    }
  }

  // 2) 서버
  const port = await pickPort(8811, 8819);
  if (!port) {
    console.error('[e2e] 8811~8819 에 빈 포트가 없다');
    report.server = { ok: false, error: 'no free port 8811-8819' };
    finish(report, 1);
    return;
  }
  console.log(`[e2e] 방 서버 시작 :${port} (CAGE_DB=:memory:)`);
  server = await startServerProcess(root, { port, staticDir: distDir, logFile: join(outDir, 'server.log') });
  report.server = { ok: server.ok, port, url: server.url, db: ':memory:', static: 'e2e/out/dist', log: 'e2e/out/server.log' };
  if (!server.ok) {
    console.error('[e2e] 서버가 뜨지 않았다:\n' + server.tail());
    finish(report, 1);
    return;
  }

  // 3) 시나리오
  const browser = await playwright.chromium.launch();
  report.env.chromium = browser.version();
  const env = {
    root,
    outDir,
    baseUrl: server.url,
    browser,
    devices: playwright.devices,
    quiet,
    shared: {},
  };
  try {
    for (const [id, mod] of SCENARIOS) {
      if (only && !only.includes(id)) continue;
      console.log(`\n[e2e] ── ${id} ──`);
      const t0 = Date.now();
      let res;
      try {
        const m = await import(mod);
        res = await m.run(env);
      } catch (e) {
        res = { id, title: id, status: 'fail', error: String(e?.stack ?? e).slice(0, 2000), steps: [], checks: [], screenshots: [] };
      }
      res.ms ??= Date.now() - t0;
      report.scenarios.push(res);
      console.log(`[e2e] ${id} ${res.status === 'pass' ? '통과' : '실패'} (${Math.round(res.ms / 1000)}s)${res.error ? ` — ${res.error.split('\n')[0]}` : ''}`);
    }
  } finally {
    await browser.close().catch(() => {});
    console.log('\n[e2e] 방 서버 종료');
    await server.stop();
    server = null;
  }

  const fallbacks = selectorLog.filter((s) => s.fallback);
  const byWhat = {};
  for (const s of selectorLog) {
    const k = `${s.what.split(' ')[0]}|${s.how}`;
    byWhat[k] = (byWhat[k] ?? 0) + 1;
  }
  report.selectors = { lookups: selectorLog.length, fallbackCount: fallbacks.length, byStrategy: byWhat };
  const failed = report.scenarios.filter((s) => s.status !== 'pass');
  report.summary = {
    total: report.scenarios.length,
    passed: report.scenarios.length - failed.length,
    failed: failed.map((s) => s.id),
  };
  finish(report, failed.length ? 1 : 0);
}

function finish(report, code) {
  report.finishedAt = new Date().toISOString();
  writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\n[e2e] 보고서: e2e/out/report.json — ${report.summary ? `${report.summary.passed}/${report.summary.total} 통과` : '중단'}`);
  process.exitCode = code;
}

main().catch(async (e) => {
  console.error('[e2e] 예기치 못한 오류:', e);
  if (server) await server.stop().catch(() => {});
  process.exit(1);
});
