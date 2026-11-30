/**
 * npm run replay — 8개 전체 경로(1장 A·B × 2장 C·D × 3장 E·F)를 실제 방 서버 + 실제 WebSocket 두 좌석으로
 * 무모델 재생한다. [담당: 리플레이 작업자]
 *
 *   npm run replay                  콘솔 표 + 종료 코드(실패 시 1)
 *   npm run -s replay -- --json     같은 결과를 JSON 으로 stdout 에(진행 기록은 stderr, -s 로 npm 머리말 제거)
 *   npm run replay -- --write-doc   docs/REPLAY.md 를 다시 쓴다
 *   --seed <n>      시드 기준값(경로 i → n+i, 기본 1)
 *   --server-seed   서버가 방마다 시드를 뽑게 둔다(결정론 비교 생략)
 *   --once          한 번만 재생(결정론 비교 생략)
 *   --routes A,B    일부 경로만(예: ACE,BDF)
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { consoleReport, jsonReport, markdownReport } from './lib/report.ts';
import { ROUTES } from './lib/routes.ts';
import { runReplay } from './lib/runner.ts';

interface Cli {
  json: boolean;
  writeDoc: boolean;
  seedBase: number | null;
  once: boolean;
  routes: string[] | null;
}

function parseArgs(argv: string[]): Cli {
  const cli: Cli = { json: false, writeDoc: false, seedBase: 1, once: false, routes: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    switch (a) {
      case '--json':
        cli.json = true;
        break;
      case '--write-doc':
        cli.writeDoc = true;
        break;
      case '--once':
        cli.once = true;
        break;
      case '--server-seed':
        cli.seedBase = null;
        break;
      case '--seed': {
        const n = Number(argv[++i]);
        if (!Number.isSafeInteger(n) || n < 0) throw new Error('--seed 뒤에는 0 이상의 정수가 와야 한다.');
        cli.seedBase = n;
        break;
      }
      case '--routes': {
        const list = String(argv[++i] ?? '')
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean);
        const bad = list.filter((id) => !ROUTES.some((r) => r.id === id));
        if (list.length === 0 || bad.length) throw new Error(`--routes 에 모르는 경로: ${bad.join(',') || '(비어 있음)'} — 가능: ${ROUTES.map((r) => r.id).join(',')}`);
        cli.routes = list;
        break;
      }
      case '-h':
      case '--help':
        console.log('사용: npm run replay -- [--json] [--write-doc] [--seed n] [--server-seed] [--once] [--routes ACE,BDF]');
        process.exit(0);
        break;
      default:
        throw new Error(`모르는 옵션: ${a}`);
    }
  }
  return cli;
}

async function main(): Promise<number> {
  const cli = parseArgs(process.argv.slice(2));
  const log = (s: string) => (cli.json ? process.stderr : process.stdout).write(`${s}\n`);
  const opts: Parameters<typeof runReplay>[0] = { seedBase: cli.seedBase, determinism: !cli.once, log };
  if (cli.routes) opts.routes = ROUTES.filter((r) => cli.routes!.includes(r.id));
  const report = await runReplay(opts);

  if (cli.json) process.stdout.write(`${jsonReport(report)}\n`);
  else {
    log('');
    log(consoleReport(report));
  }

  if (cli.writeDoc) {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const file = resolve(root, 'docs/REPLAY.md');
    const command = ['npm run replay --', ...process.argv.slice(2)].join(' ');
    writeFileSync(file, markdownReport(report, { command, generatedAt: new Date().toISOString() }), 'utf8');
    log(`docs/REPLAY.md 를 썼다.`);
  }
  return report.ok ? 0 : 1;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    console.error('리플레이 실패:', e instanceof Error ? e.message : e);
    process.exitCode = 1;
  },
);
