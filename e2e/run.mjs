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
 *  4) 서버 종료 → <결과 폴더>/report.json + <결과 폴더>/screens/*.png → 실패가 있으면 종료 코드 1
 *
 * 선택 인자
 *  --engine chromium|webkit  브라우저 엔진(기본 chromium, 환경 변수 E2E_ENGINE 도 같음). 7차: WebKit 도 같은 시나리오를 돈다
 *  --out <폴더>        결과 폴더(report.json·screens·downloads·전용 빌드 dist·build.log·server.log 모두 그 아래).
 *                      기본은 e2e/out, 엔진이 chromium 이 아니고 --out 이 없으면 e2e/out/<엔진>(Chromium 결과를 덮지 않음)
 *  --skip-build        이미 만든 <결과 폴더>/dist 를 그대로 쓴다
 *  --dist <폴더>       빌드하지 않고 그 폴더(이미 만든 클라이언트 빌드)를 서버 정적 파일로 쓴다 — 예전 빌드와 비교할 때
 *  --only S1,S4        일부 시나리오만
 *  --ports 8821-8823   방 서버 포트 범위(기본 8811-8819, 환경 변수 E2E_PORTS 도 같음) — 다른 실행과 겹치지 않게
 *  --quiet             단계 로그 줄이기
 *  --help              이 안내
 *
 * 브라우저 실행 파일
 *  - PLAYWRIGHT_BROWSERS_PATH  Playwright 가 브라우저를 찾는 폴더(예: /opt/pw-browsers). Playwright 가 직접 읽는다.
 *  - E2E_CHROMIUM_PATH 또는 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH  chrome 실행 파일 경로를 직접 지정(있으면 launch 의 executablePath).
 *  - E2E_WEBKIT_PATH  WebKit 실행 파일(Playwright WebKit 의 pw_run.sh 등)을 직접 지정 — --engine webkit 일 때.
 *
 * 종료 코드: 0 모두 통과 · 1 시나리오 실패/빌드·서버 실패 · 2 환경 준비 안 됨(playwright·Chromium 없음, 알 수 없는 엔진)
 *          · 3 고른 엔진(chromium 밖, 예: webkit)의 실행 파일이 없거나 띄우지 못함 — 시나리오는 모두 '미실행'(통과로 세지 않음)
 *          · 4 실패는 없지만 핵심 흐름 점검([F1-…]~[F6-…]·[D7-…])이 건너뜀(전제 불성립 등) — 핵심 흐름 미검증
 *  건너뜀(skip)이 하나라도 있는 시나리오의 상태는 'pass-skip' 이고 '통과'로 세지 않는다. 요약 첫머리에 건너뛴 점검의 태그를 나열한다
 *  (핵심 흐름이 아닌 건너뜀만 있으면 종료 코드는 0 — 예: 시작 탐침에서 /favicon.ico 를 요청하지 않은 브라우저(기본 헤드리스 셸·WebKit)의 [FAV-1]).
 *  집계 규칙: e2e/lib/summary.mjs
 *
 * [FAV-1] 판정 가능 여부(8차 favcap): 브라우저를 띄운 뒤 빌드·시나리오 전에, 하네스가 127.0.0.1 임시 포트에 띄운 작은 서버에서 아이콘 링크 없는
 *  페이지를 열어 서버가 /favicon.ico 요청을 받는지·감시가 그 404 를 잡는지 본다(e2e/lib/helpers.mjs probeFaviconCapability·faviconProbeMode).
 *  둘 다 올 때만 '/favicon.ico 404 없음' 을 판정하고, 아니면 사유를 적고 비핵심 건너뜀. 실행 파일 이름으로 정하지 않는다.
 *  결과: report env.faviconCheck(판정·사유·탐침 기록·경로 이름 추정)·env.browserMode.
 * 이 스크립트는 브라우저를 설치하지 않는다(설치 명령은 안내로 출력만 한다).
 * Playwright WebKit 결과는 iPad Safari 실기기 결과가 아니다(엔진 계열만 같고 판·플랫폼·iOS 전용 동작은 다름 — docs/E2E.md §5).
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { buildClient, guardChildren, pickPort, startServerProcess } from './lib/proc.mjs';
import { browserModeLabel, faviconCheckMode, faviconProbeMode, probeFaviconCapability, selectorLog } from './lib/helpers.mjs';
import { countChecks, exitCodeFor, statusLabel, sumCounts, summarize, summaryLine } from './lib/summary.mjs';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** 이 저장소의 E2E 를 검증한 Playwright 버전(docs/E2E.md §2) — 설치 안내에 쓴다 */
export const PLAYWRIGHT_TESTED_VERSION = '1.63.0';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const optVal = (n) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : undefined;
};
const only = optVal('--only')?.split(',').map((s) => s.trim().toUpperCase());
/** 고를 수 있는 엔진 — Firefox 는 devices 의 isMobile 을 지원하지 않아 뺐다 */
export const ENGINES = ['chromium', 'webkit'];
const engine = String(optVal('--engine') ?? process.env.E2E_ENGINE ?? 'chromium').trim().toLowerCase();
const outArg = optVal('--out');
/** 결과 폴더: --out, 없으면 chromium 은 e2e/out(예전과 같음), 다른 엔진은 e2e/out/<엔진> */
const outDir = outArg ? resolve(process.cwd(), outArg) : engine === 'chromium' ? join(root, 'e2e', 'out') : join(root, 'e2e', 'out', engine);
const builtDir = join(outDir, 'dist');
const distArg = optVal('--dist');
const distDir = distArg ? resolve(process.cwd(), distArg) : builtDir;
/** 보고서·콘솔에 쓰는 경로(저장소 안이면 상대 경로 — 기본 실행은 예전과 같은 'e2e/out/…') */
const shown = (p) => {
  const r = relative(root, p);
  return r && !r.startsWith('..') && !isAbsolute(r) ? r.split('\\').join('/') : p;
};
const quiet = flag('--quiet');
const portRange = (() => {
  const v = optVal('--ports') ?? process.env.E2E_PORTS;
  const m = v ? /^(\d{2,5})(?:-(\d{2,5}))?$/.exec(v.trim()) : null;
  if (!m) return [8811, 8819];
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  return [Math.min(a, b), Math.max(a, b)];
})();

/** [ID, 모듈, 짧은 제목(환경 준비 실패로 돌리지 못했을 때 보고서에 쓴다)] */
const SCENARIOS = [
  ['S1', './scenarios/s1-two-player.mjs', '두 사람 실플레이(분리된 두 컨텍스트)'],
  ['S2', './scenarios/s2-practice-catalog.mjs', '1인 연습 → 도록(인쇄·HTML/JSON 저장)'],
  ['S3', './scenarios/s3-resume.mjs', '재접속(이어하기)·로비 오류'],
  ['S4', './scenarios/s4-devices.mjs', '기기 매트릭스·회전'],
  ['S5', './scenarios/s5-keyboard.mjs', '키보드 전용'],
  ['S6', './scenarios/s6-color.mjs', '색 비의존·심사서·해석 상태'],
  ['S7', './scenarios/s7-garden.mjs', '3장(정원) 관문·도록 마지막 면'],
];
const selected = SCENARIOS.filter(([id]) => !only || only.includes(id));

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

/** 엔진 실행 파일을 직접 준 값(chromium: E2E_CHROMIUM_PATH·PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, webkit: E2E_WEBKIT_PATH) */
function executableOverride(eng) {
  const v = eng === 'chromium' ? process.env.E2E_CHROMIUM_PATH || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH : eng === 'webkit' ? process.env.E2E_WEBKIT_PATH : '';
  return v && v.trim() ? v.trim() : null;
}

/** 대상 커밋(작업 트리 변경 여부 포함) — 보고서에 '어느 코드를 돌렸나'를 남긴다 */
function gitTarget() {
  const raw = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 });
  const git = (...a) => raw(...a).trim();
  try {
    const changed = raw('status', '--porcelain').split('\n').filter((l) => l.trim());
    return { head: git('rev-parse', 'HEAD'), short: git('rev-parse', '--short', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), dirty: changed.length > 0, changedFiles: changed.slice(0, 40) };
  } catch (e) {
    return { error: String(e?.message ?? e).split('\n')[0] };
  }
}

/** 브라우저 폴더에 있는 것(설치 안내에 보인다) */
function browsersPresent() {
  const dir = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!dir || !existsSync(dir)) return null;
  try {
    return readdirSync(dir).filter((n) => !n.startsWith('.'));
  } catch {
    return null;
  }
}

/** 고른 시나리오를 모두 '미실행(환경 준비 실패)'으로 적는다 — 통과로 세지 않는다 */
function markNotRun(report, reason) {
  report.scenarios = selected.map(([id, , title]) => ({ id, title, status: 'not-run', reason, steps: [], checks: [], counts: countChecks({}) }));
  const ids = report.scenarios.map((s) => s.id);
  report.summary = { total: ids.length, passed: 0, passedWithSkips: [], failed: [], notRun: ids, setupFailed: true, skipped: [], skippedTags: [], coreSkipped: [], counts: sumCounts([]) };
}

/** chromium 밖 엔진의 실행 파일이 없거나 띄우지 못함 → 시나리오 미실행, 종료 코드 3 */
function engineSetupFailure(report, kind, detail, guideLines) {
  installGuideEngine(guideLines, detail);
  report.setupError = { kind, engine, detail };
  markNotRun(report, `환경 준비 실패(${engine}) — ${kind === 'engine-missing' ? '실행 파일 없음' : '띄우지 못함'}`);
  finish(report, 3);
}

function installGuideEngine(lines, detail) {
  const present = browsersPresent();
  console.error(
    [
      ...lines,
      `       기대한 실행 파일: ${detail.expected ?? '(알 수 없음)'}${detail.source ? ` (${detail.source})` : ''}`,
      `       PLAYWRIGHT_BROWSERS_PATH=${process.env.PLAYWRIGHT_BROWSERS_PATH || '(없음 — Playwright 기본 위치)'}${present ? ` — 있는 것: ${present.join(', ')}` : ''}`,
      '',
      `  이것은 환경 준비 실패다(제품 결함 아님). 고른 시나리오는 모두 '미실행'으로 적고 통과로 세지 않는다.`,
      '  준비 방법(이 스크립트는 아무것도 설치하지 않는다 — 안내만 출력한다):',
      `   1) Playwright 가 받는 ${engine}:  npx playwright@${PLAYWRIGHT_TESTED_VERSION} install ${engine}`,
      `      리눅스는 시스템 라이브러리도:  npx playwright@${PLAYWRIGHT_TESTED_VERSION} install-deps ${engine}   (root 권한)`,
      `   2) 이미 받은 브라우저가 다른 폴더에 있으면 위치만 알려 준다:  PLAYWRIGHT_BROWSERS_PATH=<폴더> npm run e2e -- --engine ${engine}`,
      ...(engine === 'webkit' ? [`      또는 실행 파일을 직접:  E2E_WEBKIT_PATH=/경로/pw_run.sh npm run e2e -- --engine webkit`] : []),
      '   3) 설치가 금지된 환경이면 이 엔진 결과는 미실행으로 남긴다.',
      '  Playwright WebKit 결과는 iPad Safari 실기기 결과와 따로 적는다(docs/E2E.md §5).',
    ].join('\n'),
  );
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
    command: `node e2e/run.mjs ${argv.join(' ')}`.trim(),
    target: gitTarget(),
    outDir: shown(outDir),
    env: {
      os: `${os.type()} ${os.release()} (${process.platform}/${process.arch})`,
      node: process.version,
      playwright: null,
      playwrightModule: null,
      browsersPath: process.env.PLAYWRIGHT_BROWSERS_PATH || '(Playwright 기본 위치)',
      engine,
      browserVersion: null,
      browserExecutable: null,
      chromiumExecutable: null,
      chromium: null,
      webkit: engine === 'webkit' ? null : '이 실행은 Chromium — WebKit 은 --engine webkit 으로 따로 돌린다(iPad Safari 실기기와 별개)',
    },
    build: null,
    server: null,
    scenarios: [],
    selectors: null,
    summary: null,
  };

  if (!ENGINES.includes(engine)) {
    console.error(`[e2e] 알 수 없는 엔진: ${engine} — 고를 수 있는 것: ${ENGINES.join(', ')} (--engine 또는 E2E_ENGINE)`);
    report.setupError = { kind: 'engine-unknown', engine, detail: `allowed: ${ENGINES.join(',')}` };
    finish(report, 2);
    return;
  }

  // 7차 팀장 통합(R7-ONLY-TYPO-EXIT0): --only 에 없는 시나리오 ID 가 있으면 멈춘다 — 0개를 돌리고 '0/0 통과'·종료 0 으로 끝나지 않게
  const unknownOnly = (only ?? []).filter((id) => !SCENARIOS.some(([s]) => s === id));
  if (unknownOnly.length > 0 || selected.length === 0) {
    console.error(`[e2e] --only 에 없는 시나리오: ${unknownOnly.join(', ') || '(고른 시나리오 0개)'} — 고를 수 있는 것: ${SCENARIOS.map(([s]) => s).join(', ')}`);
    report.setupError = { kind: 'scenario-unknown', engine, detail: unknownOnly.join(',') || 'none selected' };
    finish(report, 2);
    return;
  }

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

  const exe = executableOverride(engine);
  const browserType = playwright[engine];
  let browser;
  if (engine === 'chromium') {
    // ── Chromium: 예전 동작·출력·종료 코드(2) 그대로 ──
    if (exe && !existsSync(exe)) {
      installGuide([`[e2e] E2E_CHROMIUM_PATH/PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH 가 가리키는 파일이 없다: ${exe}`]);
      report.setupError = { kind: 'chromium-path-missing', engine, detail: exe };
      finish(report, 2);
      return;
    }
    // 브라우저를 먼저 띄워 본다(실행 파일이 없으면 빌드·서버 전에 멈춘다)
    try {
      browser = await playwright.chromium.launch(exe ? { executablePath: exe } : {});
    } catch (e) {
      const msg = String(e?.message ?? e);
      installGuide([
        '[e2e] Chromium 을 띄우지 못했다.',
        `       ${msg.split('\n').find((l) => l.trim()) ?? msg}`,
        `       PLAYWRIGHT_BROWSERS_PATH=${process.env.PLAYWRIGHT_BROWSERS_PATH || '(없음 — Playwright 기본 위치)'}`,
        `       기대한 실행 파일: ${exe ?? safeExecutablePath(playwright, engine)}`,
        "  'npx playwright install chromium' 은 브라우저를 PLAYWRIGHT_BROWSERS_PATH(없으면 ~/.cache/ms-playwright)에 내려받는다.",
        '  브라우저가 이미 깔린 환경이라면 내려받기 전에 그 폴더를 PLAYWRIGHT_BROWSERS_PATH 로 맞춘다.',
      ]);
      report.setupError = { kind: 'chromium-launch-failed', engine, detail: msg.slice(0, 1500) };
      finish(report, 2);
      return;
    }
    report.env.chromium = browser.version();
    report.env.chromiumExecutable = exe ?? `${safeExecutablePath(playwright, engine)} (headless 는 같은 폴더의 headless shell 을 쓸 수 있음)`;
  } else {
    // ── 그 밖의 엔진(webkit): 실행 파일이 없거나 띄우지 못하면 환경 준비 실패 — 시나리오 미실행, 종료 코드 3 ──
    const expected = exe ?? safeExecutablePath(playwright, engine);
    const source = exe ? 'E2E_WEBKIT_PATH' : 'Playwright 기본 위치';
    if (!existsSync(expected)) {
      engineSetupFailure(report, 'engine-missing', { expected, source, browsersPresent: browsersPresent() }, [
        `[e2e] ${engine} 실행 파일이 없다 — ${engine} E2E 를 돌릴 수 없다.`,
      ]);
      return;
    }
    try {
      browser = await browserType.launch(exe ? { executablePath: exe } : {});
    } catch (e) {
      const msg = String(e?.message ?? e);
      engineSetupFailure(report, 'engine-launch-failed', { expected, source, message: msg.slice(0, 1500) }, [
        `[e2e] ${engine} 을(를) 띄우지 못했다.`,
        `       ${msg.split('\n').find((l) => l.trim()) ?? msg}`,
      ]);
      return;
    }
    report.env[engine] = browser.version();
  }
  report.env.browserVersion = browser.version();
  report.env.browserExecutable = exe ?? safeExecutablePath(playwright, engine);
  report.env.ports = `${portRange[0]}-${portRange[1]}`;
  // [FAV-1] 이 실행에서 '/favicon.ico 404 없음' 을 판정할 수 있는가 — 실행 파일 이름이 아니라 시작 탐침으로 정한다
  // (8차 favcap — R8B-FAV1-PATH-NAME-FORGEABLE). 판정 불가면 시나리오마다 비핵심 건너뜀. 탐침은 방 서버와 다른 출처(임시 포트)라
  // 시나리오 페이지의 파비콘 요청에 영향을 주지 않는다.
  const exeSource = exe ? (engine === 'chromium' ? (process.env.E2E_CHROMIUM_PATH?.trim() ? 'E2E_CHROMIUM_PATH' : 'PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH') : 'E2E_WEBKIT_PATH') : null;
  const favProbe = await probeFaviconCapability(browser);
  const favicon = faviconProbeMode(favProbe);
  // 경로 이름으로 본 추정(예전 판정 방식) — 판정에 쓰지 않고 참고로만 남긴다. 탐침과 다르면 드러낸다(이름만 바꾼 래퍼 등).
  const pathGuess = faviconCheckMode({ engine, executable: exe ?? null });
  report.env.faviconCheck = {
    ...favicon,
    pathGuess: { decidable: pathGuess.decidable, why: pathGuess.why, usedForVerdict: false },
    ...(pathGuess.decidable !== favicon.decidable
      ? { pathMismatch: `실행 파일 이름으로 본 추정(판정 ${pathGuess.decidable ? '가능' : '불가'})과 시작 탐침 결과(판정 ${favicon.decidable ? '가능' : '불가'})가 다르다 — 탐침을 따른다` }
      : {}),
  };
  report.env.browserMode = browserModeLabel({ engine, executable: exe ?? null, source: exeSource, mode: favicon });
  console.log(`[e2e] [FAV-1] ${favicon.decidable ? '판정 가능' : '판정 불가(건너뜀)'} — ${favicon.why}`);
  console.log(`[e2e] 엔진 ${engine} ${browser.version()} · 결과 폴더 ${shown(outDir)} · 대상 ${report.target.short ?? '?'}${report.target.dirty ? '(작업 트리 변경 있음)' : ''}`);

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
      report.build = { skipped: true, outDir: shown(distDir) };
      console.log(`[e2e] 빌드 건너뜀 (${shown(distDir)} 재사용)`);
    } else {
      console.log(`[e2e] 전용 빌드 → ${shown(distDir)}`);
      const b = await buildClient(root, distDir, join(outDir, 'build.log'));
      report.build = { ok: b.ok, ms: b.ms, outDir: shown(distDir), log: shown(join(outDir, 'build.log')) };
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
    report.server = { ok: server.ok, port, url: server.url, db: ':memory:', static: distArg ? distDir : shown(distDir), log: shown(join(outDir, 'server.log')) };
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
      engine,
      /** 화면 제목·기록에 쓰는 엔진 이름 */
      engineLabel: engine === 'chromium' ? 'Chromium' : engine === 'webkit' ? 'WebKit' : engine,
      /** [FAV-1] 판정 가능 여부·사유·탐침 기록(helpers.mjs faviconProbeMode — 시작 탐침 결과) */
      favicon,
      quiet,
      shared: {},
    };
    try {
      for (const [id, mod] of selected) {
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
          `[e2e] ${id} ${statusLabel(res)} (${Math.round(res.ms / 1000)}s) — 단계 ${c.steps.ok}/${c.steps.total}, 점검 ${c.error.pass}/${c.error.total}` +
            `, 경고 ${c.warn.fail}건(관찰 ${c.warn.total}), 알려진 문제 ${c.known.fail}건(통과 ${c.known.pass})` +
            `${c.skip.total ? `, 건너뜀 ${c.skip.total}건(통과로 세지 않음${c.skip.core ? `, 핵심 흐름 ${c.skip.core}건` : ''})` : ''}${res.error ? ` — ${res.error.split('\n')[0]}` : ''}`,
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
  // racedRechecks: 다른 후보가 먼저 잡혔지만 첫 후보(testid)를 다시 보니 보여서 그것을 쓴 횟수(그리는 중 경쟁 상태 — 대체 아님)
  report.selectors = { lookups: selectorLog.length, fallbackCount: fallbacks.length, racedRechecks: selectorLog.filter((s) => s.raced).length, byStrategy: byWhat };
  // 실패 → 1, 실패 없이 핵심 흐름 건너뜀 → 4, 아니면 0 (건너뜀 있는 시나리오는 passed 에 넣지 않는다)
  report.summary = summarize(report.scenarios);
  finish(report, exitCodeFor(report.summary));
}

function safeExecutablePath(playwright, eng = 'chromium') {
  try {
    return playwright[eng].executablePath();
  } catch {
    return '(알 수 없음)';
  }
}

function finish(report, code) {
  report.finishedAt = new Date().toISOString();
  report.exitCode = code;
  const reportFile = join(outDir, 'report.json');
  try {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(reportFile, JSON.stringify(report, null, 2));
  } catch (e) {
    console.error('[e2e] 보고서를 쓰지 못했다:', e?.message ?? e);
  }
  const sum = report.summary;
  console.log(
    `\n[e2e] 보고서: ${shown(reportFile)} — ${
      sum?.setupFailed
        ? `통과 0 · 미실행 ${sum.notRun.length} — 환경 준비 실패(${report.setupError?.engine ?? engine}) — 시나리오 ${sum.notRun.length}개 미실행(통과로 세지 않음), 종료 코드 ${code}`
        : sum
          ? summaryLine(sum, engine) + (code === 4 ? ' · 종료 코드 4(핵심 흐름 점검 건너뜀 — 실패는 아니지만 통과도 아님)' : '')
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
