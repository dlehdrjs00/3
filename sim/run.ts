/**
 * E6 시뮬레이션 실행기 (소유: 시뮬레이션 작업자) — `npm run sim` (= `tsx sim/run.ts`)
 *
 * 고정 시드 e6-0000 ~ e6-0999로 정확히 1,000판을 돌리고
 *  - docs/sim-report.md      (한국어 보고서)
 *  - artifacts/sim/results.json (집계 + 판별 기록)
 * 를 쓴다. 합격 항목이 하나라도 0이 아니면 종료 코드 1.
 *
 * 시뮬레이션 결과는 시드만으로 결정된다. 실제 시계는 소요 시간 측정(performance.now)에만 쓴다.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform, release, type } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aggregate } from './aggregate';
import { CHECK_LABELS, CHECKS } from './checks';
import { planFor, playRound, seedFor, type RoundRecord } from './driver';
import { renderReport, type RunMeta } from './report';

const SIM_ROUNDS = 1000;
const SIM_SEED_PREFIX = 'e6';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function main(): void {
  const started = performance.now();
  const records: RoundRecord[] = [];
  for (let i = 0; i < SIM_ROUNDS; i++) records.push(playRound(planFor(i, SIM_SEED_PREFIX)));
  const durationMs = performance.now() - started;
  const agg = aggregate(records);
  const meta: RunMeta = {
    rounds: SIM_ROUNDS,
    seedFirst: seedFor(SIM_SEED_PREFIX, 0),
    seedLast: seedFor(SIM_SEED_PREFIX, SIM_ROUNDS - 1),
    seedPrefix: SIM_SEED_PREFIX,
    command: 'npm run sim (= tsx sim/run.ts)',
    node: process.version,
    os: `${type()} ${release()} (${platform()}/${arch()})`,
    cpu: `${cpus()[0]?.model ?? '알 수 없음'} × ${cpus().length}`,
    durationMs,
  };

  const reportPath = join(ROOT, 'docs', 'sim-report.md');
  const jsonPath = join(ROOT, 'artifacts', 'sim', 'results.json');
  mkdirSync(dirname(jsonPath), { recursive: true });
  writeFileSync(reportPath, renderReport(agg, meta) + '\n', 'utf8');
  // 머리(메타·검사·집계)는 들여 쓰고, 판별 기록은 한 판 = 한 줄로 쓴다(파일 크기·diff 가독성)
  const head = {
    meta,
    passed: agg.passed,
    checks: Object.fromEntries(CHECKS.map((c) => [c, { label: CHECK_LABELS[c], count: agg.checks[c], examples: agg.examples[c] }])),
    aggregate: agg,
  };
  const headJson = JSON.stringify(head, null, 2);
  const roundsJson = records.map((r) => '    ' + JSON.stringify(r)).join(',\n');
  writeFileSync(jsonPath, `${headJson.slice(0, -2)},\n  "rounds": [\n${roundsJson}\n  ]\n}\n`, 'utf8');

  const lines = [
    `E6 시뮬레이션: ${SIM_ROUNDS}판 (${meta.seedFirst} ~ ${meta.seedLast}), ${(durationMs / 1000).toFixed(2)}초`,
    ...CHECKS.map((c) => `  ${agg.checks[c] === 0 ? '0 ✔' : `${agg.checks[c]} ✘`}  ${CHECK_LABELS[c]}`),
    `  거절된 명령 ${agg.commands.rejected} / ${agg.commands.total}`,
    `판정: ${agg.passed ? '합격 (모든 검사 0)' : '불합격'}`,
    `보고서: docs/sim-report.md · 원자료: artifacts/sim/results.json`,
  ];
  console.log(lines.join('\n'));
  if (!agg.passed) process.exitCode = 1;
}

main();
