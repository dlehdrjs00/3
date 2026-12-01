/**
 * 시험 실행 기록 공통 도구(Vitest 리포터·E2E/smoke 감싸개가 함께 쓴다).
 *
 * - 실행 디렉터리는 test-results/<종류>/<UTC 시각>_<짧은 커밋>[-dirty]/ 이다.
 *   이름이 겹치면 -2, -3 … 접미사를 붙여 새로 만든다. mkdirSync(recursive 없이)로 만들어
 *   이미 있는 디렉터리를 절대 다시 쓰지 않는다(동시에 두 실행이 같은 이름을 골라도 한쪽만 이긴다).
 * - 기록 위치는 WM_TEST_RESULTS_DIR(절대 경로 또는 저장소 기준 상대 경로)로 바꿀 수 있다. 기본은 <저장소>/test-results.
 * - 실패 메시지·로그에 요청 키·재접속 키처럼 보이는 43자 base64url 토큰이 있으면 가린다(redactKeys).
 *   같은 토큰은 같은 꼬리표가 되므로 '같은 키인지'는 비교할 수 있다. 원문은 남지 않는다.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { arch, availableParallelism, cpus, loadavg, platform, release, totalmem } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

/** 2026-12-01T09:30:12.345Z → 20261201T093012Z */
export function utcStamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function git(root, args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

/** 커밋·작업 트리 상태. git이 없거나 저장소가 아니면 commit: null */
export function gitInfo(root) {
  const commit = git(root, ['rev-parse', 'HEAD']);
  const short = git(root, ['rev-parse', '--short=7', 'HEAD']);
  const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const status = git(root, ['status', '--porcelain', '--untracked-files=normal']);
  const dirtyFiles = status ? status.split('\n').filter(Boolean) : [];
  return {
    commit,
    short: short ?? 'nogit',
    branch,
    dirty: status === null ? null : dirtyFiles.length > 0,
    // 경로만 남긴다(내용 없음). 너무 길면 앞 50개만
    dirtyFiles: dirtyFiles.slice(0, 50),
    dirtyFileCount: dirtyFiles.length,
  };
}

/** 실행 환경(시간 의존 실패를 가려내려고 부하·CPU 수를 함께 남긴다) */
export function envInfo() {
  const c = cpus();
  return {
    node: process.version,
    os: `${platform()} ${release()} ${arch()}`,
    cpuCount: c.length,
    availableParallelism: typeof availableParallelism === 'function' ? availableParallelism() : c.length,
    cpuModel: c[0]?.model ?? null,
    totalMemMB: Math.round(totalmem() / 1024 / 1024),
    loadavgAtStart: loadavg().map((x) => Math.round(x * 100) / 100),
    ci: Boolean(process.env.CI),
    // 반복 실행·부하 실행을 구분하는 꼬리표(예: WM_RUN_LABEL='부하4-12회차')
    label: process.env.WM_RUN_LABEL || null,
  };
}

export function currentLoadavg() {
  return loadavg().map((x) => Math.round(x * 100) / 100);
}

/** 기록 최상위 디렉터리 */
export function resultsBase(root) {
  const env = process.env.WM_TEST_RESULTS_DIR;
  if (env) return isAbsolute(env) ? env : resolve(root, env);
  return resolve(root, 'test-results');
}

/**
 * 덮어쓰지 않는 실행 디렉터리를 만든다.
 * @returns {{ dir: string, name: string }}
 */
export function makeRunDir(base, kind, gi, date = new Date()) {
  const parent = join(base, kind);
  mkdirSync(parent, { recursive: true });
  const stem = `${utcStamp(date)}_${gi.short}${gi.dirty ? '-dirty' : ''}`;
  for (let i = 1; i < 10_000; i += 1) {
    const name = i === 1 ? stem : `${stem}-${i}`;
    const dir = join(parent, name);
    try {
      mkdirSync(dir); // recursive 없이: 이미 있으면 EEXIST
      return { dir, name };
    } catch (e) {
      if (e && e.code === 'EEXIST') continue;
      throw e;
    }
  }
  throw new Error(`실행 디렉터리를 만들 수 없어요: ${parent}/${stem}-*`);
}

/** 종류별 index.jsonl에 한 줄 덧붙이기(덮어쓰지 않음) */
export function appendIndex(base, kind, entry) {
  mkdirSync(join(base, kind), { recursive: true });
  appendFileSync(join(base, kind, 'index.jsonl'), JSON.stringify(entry) + '\n');
}

// 요청 키·재접속 키 형식(contracts.ts REQUEST_KEY_RE와 같은 43자 base64url). 앞뒤가 같은 문자 집합이면 다른 토큰의 일부로 본다.
const KEY_LIKE = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g;

// 단언 메시지가 긴 문자열을 잘라 '…'를 붙인 경우(예: Vitest의 expected 'AbCd…') 남은 앞부분도 가린다
const KEY_PREFIX_TRUNCATED = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{20,42}(?=…)/g;

/** 43자 base64url 토큰을 [키43 가림 #xxxxxxxx]로 바꾼다. 꼬리표는 도메인을 나눈 sha256 앞 8자 */
export function redactKeys(text) {
  if (typeof text !== 'string' || text.length < 20) return { text, count: 0 };
  let count = 0;
  const out = text
    .replace(KEY_LIKE, (tok) => {
      count += 1;
      const tag = createHash('sha256').update('wm-test-log-redact\n' + tok).digest('hex').slice(0, 8);
      return `[키43 가림 #${tag}]`;
    })
    .replace(KEY_PREFIX_TRUNCATED, () => {
      count += 1;
      return '[키 앞부분 가림]';
    });
  return { text: out, count };
}

export function redact(text) {
  return redactKeys(text).text;
}
