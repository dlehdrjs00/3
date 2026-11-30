#!/usr/bin/env node
/**
 * 브라우저 E2E·모바일 에뮬레이션 점검 — `npm run e2e` (= node e2e/run.mjs)
 *
 *  0) Playwright 찾기: require('playwright') → 없으면 'playwright-core'. 둘 다 없으면 설치 안내를 한국어로 보이고 종료 코드 2.
 *     (playwright 는 package.json 에 넣지 않았다 — 브라우저 내려받기·설치 크기 때문. docs/E2E.md §1 '준비')
 *  1) 전용 빌드:  vite build --config apps/client/vite.config.ts --outDir e2e/out/dist --emptyOutDir
 *  2) 방 서버:    CAGE_PORT=<8811~8819 중 빈 포트(--ports 로 바꿈)> CAGE_DB=:memory: CAGE_STATIC=e2e/out/dist  tsx apps/server/src/main.ts (자식 프로세스)
 *  3) 시나리오:   S1 두 사람 실플레이 · S2 1인 연습→도록 · S3 재접속·로비 오류 · S4 기기 매트릭스·회전 · S5 키보드 전용 · S6 색 비의존
 *                 · S7 3장(정원) 관문 긴 버튼·도록 마지막 면(WS 봇이 3장 관문 직전까지 진행 → 브라우저가 '이어하기'로 이어받음)
 *  4) 서버 종료 → e2e/out/report.json + e2e/out/screens/*.png → 실패가 있으면 종료 코드 1
 *
 * 선택 인자
 *  --skip-build        이미 만든 e2e/out/dist 를 그대로 쓴다
 *  --dist <폴더>       빌드하지 않고 그 폴더(이미 만든 클라이언트 빌드)를 서버 정적 파일로 쓴다 — 예전 빌드와 비교할 때
 *  --only S1,S4        일부 시나리오만
 *  --ports 8821-8823   방 서버 포트 범위(기본 8811-8819, 환경 변수 E2E_PORTS 도 같음) — 다른 실행과 겹치지 않게
 *  --quiet             단계 로그 줄이기
 *  --help              이 안내
 *
 * 브라우저 실행 파일
 *  - PLAYWRIGHT_BROWSERS_PATH  Playwright 가 브라우저를 찾는 폴더(예: /opt/pw-browsers). Playwright 가 직접 읽는다.
 *  - E2E_CHROMIUM_PATH 또는 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH  chrome 실행 파일 경로를 직접 지정(있으면 launch 의 executablePath).
 *
 * 종료 코드: 0 모두 통과 · 1 시나리오 실패/빌드·서버 실패 · 2 환경 준비 안 됨(playwright·브라우저 없음)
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
const builtDir = join(outDir, 'dist');

/** 이 저장소의 E2E 를 검증한 Playwright 버전(docs/E2E.md §2) — 설치 안내에 쓴다 */
export const PLAYWRIGHT_TESTED_VERSION = '1.63.0';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const optVal = (n) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : undefined;
};
const only = optVal('--only')?.split(',').map((s) => s.trim().toUpperCase());
const distArg = optVal('--dist');
const distDir = distArg ? resolve(process.cwd(), distArg) : builtDir;
const quiet = flag('--quiet');
const portRange = (() => {
  const v = optVal('--ports') ?? process.env.E2E_PORTS;
  const m = v ? /^(\d{2,5})(?:-(\d{2,5}))?$/.exec(v.trim()) : null;
  if (!m) return [8811, 8819];
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  return [Math.min(a, b), Math.max(a, b)];
})();

const SCENARIOS = [
  ['S1', './scenarios/s1-two-player.mjs'],
  ['S2', './scenarios/s2-practice-catalog.mjs'],
  ['S3', './scenarios/s3-resume.mjs'],
  ['S4', './scenarios/s4-devices.mjs'],
  ['S5', './scenarios/s5-keyboard.mjs'],
  ['S6', './scenarios/s6-color.mjs'],
  ['S7', './scenarios/s7-garden.mjs'],
];

let server = null;
guardChildren(() => (server?.child ? [server.child] : []));

function installGuide(lines) {
  console.error(
    [
      ...lines,
      '',
      '  준비 방법(하나를 고른다):',
      `   1) 저장소에 설치:  npm i -D playwright@${PLAYWRIGHT_TESTED_VERSION} && npx playwright install chromium`,
      '   2) 이미 전역에 설치되어 있으면 그 node_modules 를 알려 준다:  NODE_PATH="$(npm root -g)" npm run e2e',
      '   3) 브라우저가 이미 다른 폴더에 있으면(설치 금지 환경 등) 내려받지 말고 위치만 알려 준다:',
      '        PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm run e2e',
      '        또는 E2E_CHROMIUM_PATH=/경로/chrome npm run e2e',
      '  자세한 내용: docs/E2E.md §1 준비',
    ].join('\n'),
  );
}

/** playwright → playwright-core 순서로 찾는다. 반환: { mod, name, version, path } | { error } */
function loadPlaywright() {
  const errors = [];
  for (const name of ['playwright', 'playwright-core']) {
    try {
      const mod = require(name);
      if (!mod?.chromium || !mod?.devices) throw new Error(`${name} 에 chromium/devices 가 없다`);
      let version = null;
      try {
        version = require(`${name}/package.json`).version;
      } catch {
        /* exports 가 package.json 을 막는 판 */
      }
      return { mod, name, version, path: require.resolve(name) };
    } catch (e) {
      errors.push(`${name}: ${String(e?.message ?? e).split('\n')[0]}`);
    }
  }
  return { error: errors };
}

function chromiumExecutableOverride() {
  const v = process.env.E2E_CHROMIUM_PATH || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  return v && v.trim() ? v.trim() : null;
}

async function main() {
  if (flag('--help') || flag('-h')) {
    const src = (await import('node:fs')).readFileSync(fileURLToPath(import.meta.url), 'utf8');
    console.log(/\/\*\*([\s\S]*?)\*\//.exec(src)[1].replace(/^ \* ?/gm, ''));
    return;
  }
  mkdirSync(outDir, { recursive: true });

  const report = {
    tool: 'e2e/run.mjs',
    startedAt: new Date().toISOString(),
    env: {
      os: `${os.type()} ${os.release()} (${process.platform}/${process.arch})`,
      node: process.version,
      playwright: null,
      playwrightModule: null,
      browsersPath: process.env.PLAYWRIGHT_BROWSERS_PATH || '(Playwright 기본 위치)',
      chromiumExecutable: null,
      chromium: null,
      webkit: '미설치 — iPad Safari 엔진 미검증',
    },
    build: null,
    server: null,
    scenarios: [],
    selectors: null,
    summary: null,
  };

  // 0) Playwright — 빌드보다 먼저 확인한다(없으면 빌드할 필요 없음)
  const pw = loadPlaywright();
  if (pw.error) {
    installGuide([
      '[e2e] playwright 를 찾지 못했다 — 브라우저 E2E 를 돌릴 수 없다.',
      ...pw.error.map((e) => `       ${e}`),
      `       (NODE_PATH=${process.env.NODE_PATH || '(없음)'})`,
      '  이 저장소는 playwright 를 package.json 에 넣지 않는다(브라우저 내려받기·설치 크기 때문).',
    ]);
    report.setupError = { kind: 'playwright-missing', detail: pw.error };
    finish(report, 2);
    return;
  }
  const playwright = pw.mod;
  report.env.playwright = pw.version;
  report.env.playwrightModule = `${pw.name} (${pw.path})`;
  if (pw.version && pw.version !== PLAYWRIGHT_TESTED_VERSION)
    console.log(`[e2e] 참고: Playwright ${pw.version} — 검증한 판은 ${PLAYWRIGHT_TESTED_VERSION}`);

  const exe = chromiumExecutableOverride();
  if (exe && !existsSync(exe)) {
    installGuide([`[e2e] E2E_CHROMIUM_PATH/PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH 가 가리키는 파일이 없다: ${exe}`]);
    report.setupError = { kind: 'chromium-path-missing', detail: exe };
    finish(report, 2);
    return;
  }

  // 브라우저를 먼저 띄워 본다(실행 파일이 없으면 빌드·서버 전에 멈춘다)
  let browser;
  try {
    browser = await playwright.chromium.launch(exe ? { executablePath: exe } : {});
  } catch (e) {
    const msg = String(e?.message ?? e);
    installGuide([
      '[e2e] Chromium 을 띄우지 못했다.',
      `       ${msg.split('\n').find((l) => l.trim()) ?? msg}`,
      `       PLAYWRIGHT_BROWSERS_PATH=${process.env.PLAYWRIGHT_BROWSERS_PATH || '(없음 — Playwright 기본 위치)'}`,
      `       기대한 실행 파일: ${exe ?? safeExecutablePath(playwright)}`,
      "  'npx playwright install chromium' 은 브라우저를 PLAYWRIGHT_BROWSERS_PATH(없으면 ~/.cache/ms-playwright)에 내려받는다.",
      '  브라우저가 이미 깔린 환경이라면 내려받기 전에 그 폴더를 PLAYWRIGHT_BROWSERS_PATH 로 맞춘다.',
    ]);
    report.setupError = { kind: 'chromium-launch-failed', detail: msg.slice(0, 1500) };
    finish(report, 2);
    return;
  }
  report.env.chromium = browser.version();
  report.env.chromiumExecutable = exe ?? `${safeExecutablePath(playwright)} (headless 는 같은 폴더의 headless shell 을 쓸 수 있음)`;
  // 어떤 판으로 돌렸는가 — 전체 Chrome 은 /favicon.ico 를 요청하고(FAV-1 점검이 뜻을 가짐), 헤드리스 셸은 요청하지 않는다
  report.env.browserMode = exe ? `전체 Chrome 실행 파일(E2E_CHROMIUM_PATH, 헤드리스) ${exe}` : 'Playwright 기본 헤드리스 셸(chromium_headless_shell)';
  report.env.ports = `${portRange[0]}-${portRange[1]}`;

  // 지난 실행의 스크린숏·다운로드는 지운다(빌드 산출물은 빌드가 비운다)
  for (const d of ['screens', 'downloads']) rmSync(join(outDir, d), { recursive: true, force: true });

  try {
    // 1) 빌드
    if (distArg) {
      if (!existsSync(join(distDir, 'index.html'))) {
        console.error(`[e2e] --dist 폴더에 index.html 이 없다: ${distDir}`);
        finish(report, 1);
        return;
      }
      report.build = { skipped: true, external: true, outDir: distDir };
      console.log(`[e2e] 빌드 건너뜀 — 주어진 빌드 사용: ${distDir}`);
    } else if (flag('--skip-build') && existsSync(join(distDir, 'index.html'))) {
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
    const port = await pickPort(portRange[0], portRange[1]);
    if (!port) {
      console.error(`[e2e] ${portRange[0]}~${portRange[1]} 에 빈 포트가 없다`);
      report.server = { ok: false, error: `no free port ${portRange[0]}-${portRange[1]}` };
      finish(report, 1);
      return;
    }
    console.log(`[e2e] 방 서버 시작 :${port} (CAGE_DB=:memory:)`);
    server = await startServerProcess(root, { port, staticDir: distDir, logFile: join(outDir, 'server.log') });
    report.server = { ok: server.ok, port, url: server.url, db: ':memory:', static: distArg ? distDir : 'e2e/out/dist', log: 'e2e/out/server.log' };
    if (!server.ok) {
      console.error('[e2e] 서버가 뜨지 않았다:\n' + server.tail());
      finish(report, 1);
      return;
    }

    // 3) 시나리오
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
        res.counts = countChecks(res);
        report.scenarios.push(res);
        const c = res.counts;
        console.log(
          `[e2e] ${id} ${res.status === 'pass' ? '통과' : '실패'} (${Math.round(res.ms / 1000)}s) — 단계 ${c.steps.ok}/${c.steps.total}, 점검 ${c.error.pass}/${c.error.total}` +
            `, 경고 ${c.warn.fail}건(관찰 ${c.warn.total}), 알려진 문제 ${c.known.fail}건(통과 ${c.known.pass})${res.error ? ` — ${res.error.split('\n')[0]}` : ''}`,
        );
      }
    } finally {
      console.log('\n[e2e] 방 서버 종료');
      await server.stop();
      server = null;
    }
  } finally {
    await browser.close().catch(() => {});
  }

  const fallbacks = selectorLog.filter((s) => s.fallback);
  const byWhat = {};
  for (const s of selectorLog) {
    const k = `${s.what.split(' ')[0]}|${s.how}`;
    byWhat[k] = (byWhat[k] ?? 0) + 1;
  }
  report.selectors = { lookups: selectorLog.length, fallbackCount: fallbacks.length, byStrategy: byWhat };
  const failed = report.scenarios.filter((s) => s.status !== 'pass');
  const totals = { steps: { ok: 0, total: 0 }, error: { pass: 0, total: 0 }, warn: { pass: 0, fail: 0, total: 0 }, known: { pass: 0, fail: 0, total: 0 } };
  for (const s of report.scenarios) {
    totals.steps.ok += s.counts.steps.ok;
    totals.steps.total += s.counts.steps.total;
    totals.error.pass += s.counts.error.pass;
    totals.error.total += s.counts.error.total;
    for (const k of ['warn', 'known']) {
      totals[k].pass += s.counts[k].pass;
      totals[k].fail += s.counts[k].fail;
      totals[k].total += s.counts[k].total;
    }
  }
  report.summary = {
    total: report.scenarios.length,
    passed: report.scenarios.length - failed.length,
    failed: failed.map((s) => s.id),
    counts: totals,
  };
  finish(report, failed.length ? 1 : 0);
}

function safeExecutablePath(playwright) {
  try {
    return playwright.chromium.executablePath();
  } catch {
    return '(알 수 없음)';
  }
}

/** 시나리오의 단계·점검 수를 등급별로 센다 */
function countChecks(res) {
  const by = (lvl) => (res.checks ?? []).filter((c) => (c.level ?? 'error') === lvl);
  const n = (lvl) => {
    const list = by(lvl);
    const pass = list.filter((c) => c.ok).length;
    return { pass, fail: list.length - pass, total: list.length };
  };
  const steps = res.steps ?? [];
  return { steps: { ok: steps.filter((s) => s.ok).length, total: steps.length }, error: n('error'), warn: n('warn'), known: n('known') };
}

function finish(report, code) {
  report.finishedAt = new Date().toISOString();
  report.exitCode = code;
  try {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  } catch (e) {
    console.error('[e2e] 보고서를 쓰지 못했다:', e?.message ?? e);
  }
  const sum = report.summary;
  console.log(
    `\n[e2e] 보고서: e2e/out/report.json — ${
      sum
        ? `${sum.passed}/${sum.total} 통과 · 단계 ${sum.counts.steps.ok}/${sum.counts.steps.total} · 점검 ${sum.counts.error.pass}/${sum.counts.error.total} · 경고 ${sum.counts.warn.fail}건 · 알려진 문제 ${sum.counts.known.fail}건`
        : code === 2
          ? '환경 준비 안 됨(종료 코드 2)'
          : '중단'
    }`,
  );
  process.exitCode = code;
}

main().catch(async (e) => {
  console.error('[e2e] 예기치 못한 오류:', e);
  if (server) await server.stop().catch(() => {});
  process.exit(1);
});
