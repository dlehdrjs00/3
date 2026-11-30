/**
 * C5 전수 리플레이 — scripts/replay.ts 와 같은 핵심 함수(runReplay)로 8경로를 실제 서버 + WebSocket 으로 재생한다.
 * [담당: 리플레이 작업자]
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ROUTES } from '../../scripts/lib/routes.ts';
import { runReplay, type ReplayReport, type RouteResult } from '../../scripts/lib/runner.ts';

let report: ReplayReport;
const route = (id: string): RouteResult => {
  const r = report.runs[0]!.routes.find((x) => x.id === id);
  if (!r) throw new Error(`경로 ${id} 결과 없음`);
  return r;
};

describe('C5 8경로 전수 무모델 리플레이 (실제 방 서버 + WebSocket 두 좌석)', () => {
  beforeAll(async () => {
    report = await runReplay({ seedBase: 1, determinism: true });
  }, 30_000);

  it.each(ROUTES.map((r) => r.id))('%s: 첫 방부터 도록까지 — 단언 전부 통과', (id) => {
    const r = route(id);
    const why = [r.error ? `중단: ${r.error}` : null, ...r.failures.map((f) => `${f.name}${f.detail ? ` — ${f.detail}` : ''}`)].filter(Boolean);
    expect(why).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.catalog?.entries.map((e) => e.chapterId)).toEqual(['mine', 'belfry', 'garden']);
    // 각 장에서 엉뚱한 곳 → 막힘 → 되감기 1회 → 회복
    expect(r.chapters.map((c) => c.resets)).toEqual([1, 1, 1]);
    expect(r.chapters.every((c) => c.gateLocked.length > 0)).toBe(true);
  });

  it('도록 마지막 면 경로 문자열이 대본의 기능 조합과 같다', () => {
    const want: Record<string, string> = {
      ACE: '어둠 담기 → 공명 → 물 옮기기',
      ACF: '어둠 담기 → 공명 → 물 거르기',
      ADE: '어둠 담기 → 반사 → 물 옮기기',
      ADF: '어둠 담기 → 반사 → 물 거르기',
      BCE: '불의 혼 나르기 → 공명 → 물 옮기기',
      BCF: '불의 혼 나르기 → 공명 → 물 거르기',
      BDE: '불의 혼 나르기 → 반사 → 물 옮기기',
      BDF: '불의 혼 나르기 → 반사 → 물 거르기',
    };
    for (const [id, s] of Object.entries(want)) expect(route(id).routeString, id).toBe(s);
  });

  it("'정오에 잠깐 밤이 왔다' 는 낮 칸에 최종 방출한 어둠 경로(ACE·ADE) 도록에만", () => {
    const withNoon = report.runs[0]!.routes.filter((r) => r.noonNight).map((r) => r.id);
    expect(withNoon).toEqual(['ACE', 'ADE']);
  });

  it('같은 두 증거(빗장 형태+안쪽 그을음)에서 갈라진 1장 두 경로는 기능·빚·새장 일기가 다르다', () => {
    const a = route('ACE');
    const b = route('BCE');
    expect(a.chapters[0]!.functionId).toBe('dark_contain');
    expect(b.chapters[0]!.functionId).toBe('fire_spirit');
    expect(a.chapters[0]!.debt).not.toBe(b.chapters[0]!.debt);
    expect(a.cageDiary).not.toBe(b.cageDiary);
  });

  it('정보 분리: 어느 좌석의 수신 원문에도 상대 비공개 정보가 없다', () => {
    for (const r of report.runs[0]!.routes) {
      expect(r.audit.past?.issues ?? ['감사 없음'], `${r.id} 과거`).toEqual([]);
      expect(r.audit.future?.issues ?? ['감사 없음'], `${r.id} 미래`).toEqual([]);
      expect(r.audit.past!.scanned).toBeGreaterThan(20);
      expect(r.audit.future!.scanned).toBeGreaterThan(20);
    }
  });

  it('결정론: 같은 시드로 2회 재생하면 도록 JSON 해시가 같고, 경로마다 해시가 다르다', () => {
    expect(report.determinism.checked).toBe(true);
    for (const p of report.determinism.pairs) {
      expect(p.first, p.id).toMatch(/^[0-9a-f]{64}$/);
      expect(p.second, p.id).toBe(p.first);
    }
    expect(report.determinism.distinct).toBe(true);
    expect(report.ok).toBe(true);
  });

  it('음성 대조: 대본이 틀리면(없는 칸에서 방출) 그 경로는 실패로 보고된다', async () => {
    const broken = { ...ROUTES[0]!, release: { at: 'nowhere' } };
    const bad = await runReplay({ seedBase: 1, determinism: false, routes: [broken] });
    expect(bad.ok).toBe(false);
    expect(bad.runs[0]!.routes[0]!.ok).toBe(false);
    expect(bad.runs[0]!.routes[0]!.error ?? '').toContain('nowhere');
  }, 15_000);
});
