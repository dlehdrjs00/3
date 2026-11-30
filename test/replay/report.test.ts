/**
 * 리플레이 결과 문구 — 실제로 돈 경로 수를 말해야 한다(--routes 로 일부만 돌려도 '8/8' 이라 쓰지 않는다).
 * [담당: 하네스·회귀 작업자]
 *
 * 서버를 띄우지 않고 가짜 ReplayReport 로 consoleReport·markdownReport 의 결과 줄만 본다.
 */
import { describe, expect, it } from 'vitest';
import { consoleReport, markdownReport, resultLine } from '../../scripts/lib/report.ts';
import { ROUTES } from '../../scripts/lib/routes.ts';
import type { ReplayReport, RouteResult } from '../../scripts/lib/runner.ts';

function fakeRoute(id: string, ok: boolean): RouteResult {
  return {
    id,
    seed: 1,
    ok,
    error: null,
    failures: ok ? [] : [{ name: '가짜 실패', ok: false, detail: '' }],
    checks: 10,
    chapters: [],
    commands: { past: 1, future: 1, total: 2 },
    staleRetries: 0,
    ms: 1,
    catalogHash: `${id.toLowerCase()}`.padEnd(64, '0'),
    routeString: null,
    cageDiary: null,
    noonNight: false,
    audit: { past: null, future: null },
    workarounds: [],
    catalog: null,
  };
}

function fakeReport(ids: string[], failIds: string[] = []): ReplayReport {
  const routes = ids.map((id) => fakeRoute(id, !failIds.includes(id)));
  const ok = routes.every((r) => r.ok);
  return {
    ok,
    runs: [{ ok, routes, ms: 1, server: { wsUrl: 'ws://127.0.0.1:0' } }],
    determinism: { checked: false, ok: true, pairs: [], distinct: true },
    env: { node: 'v0', platform: 'linux', arch: 'x64' },
    seedBase: 1,
  };
}

const lastLine = (s: string) => s.trimEnd().split('\n').at(-1)!;

describe('리플레이 결과 줄 — 실제 돈 경로 수', () => {
  it('8경로 전부: 결과: 통과 (8/8 경로)', () => {
    const rep = fakeReport(ROUTES.map((r) => r.id));
    expect(lastLine(consoleReport(rep))).toBe('결과: 통과 (8/8 경로)');
    expect(resultLine(rep)).toBe('결과: 통과 (8/8 경로)');
    expect(markdownReport(rep, { command: 'x', generatedAt: 'y' })).toContain('**통과** — 8/8 경로, 실패 0');
  });

  it('--routes ACE: 결과: 통과 (1/1 경로) — 8/8 이라 쓰지 않는다', () => {
    const rep = fakeReport(['ACE']);
    const out = consoleReport(rep);
    expect(lastLine(out)).toMatch(/^결과: 통과 \(1\/1 경로\)/);
    expect(lastLine(out)).toContain('ACE');
    expect(out).not.toContain('8/8');
    const md = markdownReport(rep, { command: 'x', generatedAt: 'y' });
    expect(md).toContain('**통과** — 1/1 경로, 실패 0');
    expect(md).not.toContain('8/8 경로');
  });

  it('--routes ACE,BDF 중 하나 실패: 결과: 실패 (1/2 경로 통과)', () => {
    const rep = fakeReport(['ACE', 'BDF'], ['BDF']);
    expect(lastLine(consoleReport(rep))).toMatch(/^결과: 실패 \(1\/2 경로 통과\)/);
  });

  it('모든 경로가 통과해도 보고가 실패(예: 결정론 불일치)면 실패로 쓴다', () => {
    const rep = fakeReport(ROUTES.map((r) => r.id));
    rep.ok = false;
    rep.determinism = { checked: true, ok: false, pairs: [{ id: 'ACE', first: 'a', second: 'b', same: false }], distinct: true };
    expect(lastLine(consoleReport(rep))).toBe('결과: 실패 (8/8 경로 통과)');
  });
});
