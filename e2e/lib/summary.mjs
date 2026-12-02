/**
 * E2E 집계 — 시나리오 상태, 점검 수, 실행 요약, 종료 코드. [7차 R7-SKIP-HIDDEN-IN-SCENARIO-PASS]
 * run.mjs(진입점)는 가져오는 순간 실행되므로 집계 규칙은 여기에 두고 단위 테스트(test/regression/wave7.e2e-harness.test.ts)로 고정한다.
 *
 * 규칙
 *  - 시나리오 상태: 실패(error 점검 실패·단계 예외)가 있으면 'fail', 아니고 건너뜀(skip)이 하나라도 있으면 'pass-skip', 아니면 'pass'.
 *    건너뛴 점검은 통과로 세지 않으므로 'pass-skip' 은 '통과'가 아니다 — 요약의 passed 에 넣지 않고 passedWithSkips 로 따로 센다.
 *  - 핵심 흐름 점검: 이름에 [F1-…]~[F6-…] 또는 [D7-…] 태그가 있거나 skip(…, { core: true }) 로 밝힌 점검.
 *    핵심 흐름 점검이 건너뜀이면 실패가 없어도 종료 코드 4(핵심 흐름 미검증). 실패가 있으면 1 이 앞선다.
 *    핵심 흐름이 아닌 건너뜀(예: 시작 탐침에서 /favicon.ico 를 요청하지 않은 브라우저 — 기본 헤드리스 셸·WebKit 26.6 — 의 [FAV-1], 8차 favcap)만 있으면 종료 코드 0 이지만 상태·요약 첫머리에 드러난다.
 */

/** 점검 이름 속 태그('[F3-RESET]', '[D7-NO-DRAG]', '[FAV-1]' …) — 대문자·숫자·하이픈으로 된 대괄호 묶음 */
const TAG_RE = /\[[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*\]/g;

/** 핵심 흐름 태그: 7차 지시의 핵심 흐름 F1~F6 과 6차 결정 D7(회전 화면 복귀·끌려가지 않음) */
export const CORE_TAG_RE = /^\[(?:F[1-6](?:-[A-Z0-9]+)+|D7-[A-Z0-9]+(?:-[A-Z0-9]+)*)\]$/;

/** 종료 코드 — 0 모두 통과(핵심 흐름 건너뜀 없음) · 1 실패 · 2 환경 준비 안 됨 · 3 고른 엔진 없음(미실행) · 4 실패는 없지만 핵심 흐름 점검 건너뜀 */
export const EXIT = { ok: 0, failed: 1, setup: 2, engineMissing: 3, coreSkipped: 4 };

export function tagsOf(name) {
  return String(name ?? '').match(TAG_RE) ?? [];
}

export function isCoreCheck(name) {
  return tagsOf(name).some((t) => CORE_TAG_RE.test(t));
}

/** 시나리오 상태 — Scenario.finish 와 run.mjs 가 같은 규칙을 쓴다 */
export function scenarioStatus({ failed, error, checks }) {
  if (failed || error) return 'fail';
  return (checks ?? []).some((c) => c.level === 'skip') ? 'pass-skip' : 'pass';
}

/** 시나리오의 단계·점검 수를 등급별로 센다. skip(엔진 전용 점검·전제 불성립)은 따로 세고 통과로 치지 않는다 */
export function countChecks(res) {
  const by = (lvl) => (res.checks ?? []).filter((c) => (c.level ?? 'error') === lvl);
  const n = (lvl) => {
    const list = by(lvl);
    const pass = list.filter((c) => c.ok).length;
    return { pass, fail: list.length - pass, total: list.length };
  };
  const steps = res.steps ?? [];
  const skips = by('skip');
  return {
    steps: { ok: steps.filter((s) => s.ok).length, total: steps.length },
    error: n('error'),
    warn: n('warn'),
    known: n('known'),
    skip: { total: skips.length, core: skips.filter((c) => c.core ?? isCoreCheck(c.name)).length },
  };
}

/** 시나리오들의 등급별 합계 */
export function sumCounts(scenarios) {
  const totals = { steps: { ok: 0, total: 0 }, error: { pass: 0, total: 0 }, warn: { pass: 0, fail: 0, total: 0 }, known: { pass: 0, fail: 0, total: 0 }, skip: { total: 0, core: 0 } };
  for (const s of scenarios) {
    const c = s.counts ?? countChecks(s);
    totals.steps.ok += c.steps.ok;
    totals.steps.total += c.steps.total;
    totals.error.pass += c.error.pass;
    totals.error.total += c.error.total;
    for (const k of ['warn', 'known']) {
      totals[k].pass += c[k].pass;
      totals[k].fail += c[k].fail;
      totals[k].total += c[k].total;
    }
    totals.skip.total += c.skip?.total ?? 0;
    totals.skip.core += c.skip?.core ?? 0;
  }
  return totals;
}

/** 실행 요약. passed = 건너뜀 없이 통과한 시나리오 수 */
export function summarize(scenarios) {
  const skipped = [];
  for (const s of scenarios)
    for (const c of s.checks ?? [])
      if (c.level === 'skip') {
        const tags = tagsOf(c.name);
        skipped.push({ scenario: s.id, check: c.name, reason: c.reason, tags, core: c.core ?? isCoreCheck(c.name) });
      }
  const coreSkipped = skipped.filter((k) => k.core).map(({ core: _c, ...rest }) => rest);
  const skippedTags = [...new Set(skipped.flatMap((k) => (k.tags.length ? k.tags : ['(태그 없음)'])))];
  return {
    total: scenarios.length,
    passed: scenarios.filter((s) => s.status === 'pass').length,
    passedWithSkips: scenarios.filter((s) => s.status === 'pass-skip').map((s) => s.id),
    failed: scenarios.filter((s) => s.status !== 'pass' && s.status !== 'pass-skip').map((s) => s.id),
    notRun: [],
    skipped,
    skippedTags,
    coreSkipped,
    counts: sumCounts(scenarios),
  };
}

export function exitCodeFor(summary) {
  if (summary.failed.length) return EXIT.failed;
  if (summary.coreSkipped.length) return EXIT.coreSkipped;
  return EXIT.ok;
}

/** 시나리오 한 줄 상태 글자 */
export function statusLabel(res) {
  if (res.status === 'pass') return '통과';
  if (res.status === 'pass-skip') {
    const sk = (res.checks ?? []).filter((c) => c.level === 'skip');
    const core = sk.filter((c) => c.core ?? isCoreCheck(c.name)).length;
    const tags = [...new Set(sk.flatMap((c) => tagsOf(c.name)))];
    return `통과 아님(건너뜀 ${sk.length}건${core ? `, 핵심 흐름 ${core}건` : ''}${tags.length ? ` ${tags.join(' ')}` : ''} — 나머지 점검은 통과)`;
  }
  if (res.status === 'not-run') return '미실행';
  return '실패';
}

/**
 * 요약 한 줄. 건너뜀이 있으면 첫머리(첫 ' · ' 앞)에 건너뛴 태그를 나열하고, 'n/n 통과' 대신 건너뜀 없는 통과 수를 쓴다.
 */
export function summaryLine(sum, engine = 'chromium') {
  const c = sum.counts;
  const parts = [];
  if (sum.skipped?.length) {
    const core = sum.coreSkipped.length;
    const where = [...new Set(sum.skipped.map((k) => k.scenario))].join(',');
    parts.push(
      `건너뜀 ${sum.skipped.length}건(통과로 세지 않음: ${sum.skippedTags.join(' ')} — ${where})${core ? `, 그중 핵심 흐름 ${core}건(${[...new Set(sum.coreSkipped.flatMap((k) => k.tags))].join(' ') || '태그 없음'}) → 핵심 흐름 미검증` : ''}`,
    );
  }
  parts.push(`${sum.passed}/${sum.total} 통과${sum.passedWithSkips.length ? `(건너뜀 있는 시나리오 ${sum.passedWithSkips.join(',')} — 통과로 세지 않음)` : ''}${sum.failed.length ? ` · 실패 ${sum.failed.join(',')}` : ''}`);
  parts.push(`단계 ${c.steps.ok}/${c.steps.total}`);
  parts.push(`점검 ${c.error.pass}/${c.error.total}`);
  parts.push(`경고 ${c.warn.fail}건`);
  parts.push(`알려진 문제 ${c.known.fail}건`);
  if (engine !== 'chromium') parts.push(`엔진 ${engine}`);
  return parts.join(' · ');
}
