/**
 * C1 — 같은 새장 + 안쪽 그을음 → 두 기준 문장을 각각 정확히 입력해 제출 → 두 경로 모두 관문 통과.
 *      두 경로의 기능·과거 행동·다음 장 빚·도록 일기가 서로 다르다.
 *      대조: 바깥쪽 흔적(심지를 바깥에 문지름)만 있으면 같은 문장이 승인되지 않고, 심사서가 안쪽 잔여물 부족을 표시한다.
 * 실제 서버(port:0, ':memory:' SQLite) + WebSocket. 행동은 각 좌석이 받은 view.actions 에서만 고른다.
 */
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CatalogView, GrantView } from '@cage/game';
import type { RunningServer } from '../../apps/server/src/server.ts';
import { bootServer, Duo } from '../helpers/wsDuo.ts';
import { MINE_FUNCTION, MINE_MEANING, MINE_SENTENCE, playAll, type MineRoute, type RouteLog } from '../helpers/wsRoutes.ts';

let server: RunningServer;
const dump: Record<string, unknown> = {};
beforeAll(async () => {
  server = await bootServer();
});
afterAll(async () => {
  await server?.close();
  if (process.env.ACC_DUMP_DIR) writeFileSync(`${process.env.ACC_DUMP_DIR}/c1.json`, JSON.stringify(dump, null, 2));
});

interface MineRun {
  route: MineRoute;
  grant: GrantView;
  citedKeys: string[];
  pastFunctionCmds: string[];
  layerDebts: string[];
  layerDiary: string;
  belfryDebtKinds: string[];
  brickInBelfry: boolean;
  catalog: CatalogView;
  log: RouteLog;
}

async function runRoute(route: MineRoute): Promise<MineRun> {
  const d = await Duo.start(server);
  try {
    let grant: GrantView | null = null;
    let citedKeys: string[] = [];
    const log = await playAll(d, [route, 'C', 'E'], {
      releaseAt: 'yard',
      onMineTrial: (dd) => {
        grant = structuredClone(dd.pv().grant);
        const paper = dd.fv().papers.find((p) => p.status === 'approved')!;
        expect(paper.rawText).toBe(MINE_SENTENCE[route]);
        // 미래가 실제로 인용한 증거의 key (미래 뷰에서)
        citedKeys = paper.citedEvidenceIds.map((id) => dd.fv().evidence.find((e) => e.id === id)!.key);
      },
    });
    // 1장 관문 전까지 과거가 실제로 보낸 기능 명령
    const gateAt = d.log.findIndex((x) => x.type === 'pressGate' && x.status === 'committed');
    const pastFunctionCmds = d.log
      .slice(0, gateAt)
      .filter((x) => x.role === 'past' && x.type === 'useFunction' && x.status === 'committed')
      .map((x) => `${String(x.payload.op)}${x.payload.target ? '@' + String(x.payload.target) : ''}`);
    const fv = d.fv();
    return {
      route,
      grant: grant!,
      citedKeys,
      pastFunctionCmds,
      layerDebts: fv.layers[0]!.debts.map((x) => x.kind),
      layerDiary: fv.layers[0]!.diary,
      belfryDebtKinds: fv.layers[1]!.resolvedDebts.map((x) => x.debt.kind),
      brickInBelfry: log.burnFace !== undefined,
      catalog: fv.catalog!,
      log,
    };
  } finally {
    await d.close();
  }
}

describe('C1 같은 새장·안쪽 그을음에서 두 학설 — 두 기준 문장 모두 관문 통과, 바깥 흔적은 대조', () => {
  it('C1-1 두 기준 문장을 각각 정확히 입력 → 두 방 모두 관문 통과, 기능·과거 행동·빚·일기가 다르다', async () => {
    const [a, b] = [await runRoute('A'), await runRoute('B')];
    dump.routes = { A: a, B: b };

    // 같은 근거: 빗장 있는 속 빈 새장(형태) + 안쪽 그을음(동적 흔적)
    for (const r of [a, b]) {
      expect(r.citedKeys).toContain('cage.form.latched_hollow');
      expect(r.citedKeys).toContain('soot@inner');
      expect(r.catalog.entries[0]!.sentence).toBe(MINE_SENTENCE[r.route]);
      expect(r.catalog.entries[0]!.functionName).toBe(r.grant.name);
    }
    // 기능
    expect(a.grant.functionId).toBe(MINE_FUNCTION.A);
    expect(b.grant.functionId).toBe(MINE_FUNCTION.B);
    expect(a.grant.name).not.toBe(b.grant.name);
    expect(a.grant.icon).not.toBe(b.grant.icon);
    expect(a.grant.ops.map((o) => o.op)).toEqual(['capture']);
    expect(b.grant.ops.map((o) => o.op)).toEqual(['takeEmber', 'releaseBird']);
    // 과거 행동(실제로 보낸 기능 명령)
    expect(a.pastFunctionCmds).toEqual(['capture@crossroads']);
    expect(b.pastFunctionCmds).toEqual(['takeEmber', 'releaseBird']);
    // 다음 장 빚
    expect(a.layerDebts).toEqual(['release_darkness']);
    expect(b.layerDebts).toEqual(['burn_mark']);
    expect(a.belfryDebtKinds).toEqual(['release_darkness']);
    expect(b.belfryDebtKinds).toEqual(['burn_mark']);
    expect(a.brickInBelfry).toBe(false);
    expect(b.brickInBelfry).toBe(true);
    // 일기: 지층 기록 일기와 도록의 유물별 최종 일기 모두 다르다
    expect(a.layerDiary).not.toBe(b.layerDiary);
    expect(a.catalog.entries[0]!.diary).not.toBe(b.catalog.entries[0]!.diary);
    expect(a.catalog.entries[0]!.diary).toBe('정오에 잠깐 밤이 왔다.');
    // 사용 시설도 다르다
    expect(a.catalog.entries[0]!.facilities).not.toEqual(b.catalog.entries[0]!.facilities);
    expect(b.catalog.entries[0]!.facilities).toContain('화로');
    expect(a.catalog.entries[0]!.facilities).not.toContain('화로');
  });

  it('C1-2 바깥쪽 흔적만 있으면 같은 두 문장이 승인되지 않고 심사서가 안쪽 잔여물 부족을 표시한다 → 안쪽 흔적으로 복구', async () => {
    const d = await Duo.start(server);
    try {
      await d.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
      await d.walkTo('crossroads');
      await d.act('past', 'placeOnStand');
      await d.investigateAll('cage');
      const keys = d.fv().evidence.map((e) => e.key);
      expect(keys).toContain('soot@outer');
      expect(keys).not.toContain('soot@inner');

      const results: Record<string, unknown> = {};
      for (const route of ['A', 'B'] as const) {
        const pid = await d.draft({
          rawText: MINE_SENTENCE[route],
          keys: ['cage.form.latched_hollow', 'soot@outer', 'ctx.mine.crossroads'],
        });
        // 문장 해석은 정확히 같은 후보로 뜬다(문장 탓이 아니다)
        expect(d.paper(pid).meaning).toEqual(MINE_MEANING[route]);
        const p = await d.review(pid);
        const rv = p.review!;
        expect(rv.verdict).toBe('rejected');
        expect(p.status).toBe('ritual');
        const [outerId] = d.evidenceIds(['soot@outer']);
        const outer = rv.usedEvidence.find((l) => l.id === outerId)!;
        expect(outer.role).toBe('neutral');
        expect(outer.note).toContain('바깥 흔적은 안쪽 잔여물 근거가 될 수 없다');
        expect(rv.missing.some((m) => m.kind === 'trace')).toBe(true);
        expect(rv.missing.map((m) => m.label).join(' ')).toContain('안쪽');
        expect(rv.reasons.length).toBeGreaterThan(0);
        expect(rv.nextActions.length).toBeGreaterThan(0);
        // 실행 권한 없음
        expect(d.find('future', 'submitPaper', { paperId: pid })).toBeUndefined();
        await d.expectReject('future', 'submitPaper', { paperId: pid }, 'not_approved');
        expect(d.pv().grant).toBeNull();
        expect(d.pv().reviewSignal.state).toBe('ritual');
        expect(d.pv().reviewSignal.label).toBe('제의용 도구, 재검토 대기');
        results[route] = { reasons: rv.reasons, missing: rv.missing, nextActions: rv.nextActions, outerLine: outer };
      }
      expect(d.fv().exhibits.filter((x) => x.status === 'ritual').every((x) => x.label === '제의용 도구, 재검토 대기')).toBe(true);
      dump.outer = results;

      // 복구: 과거가 안쪽에 문지른다 → 미래 화면에는 '먼지가 흐트러짐'만 → 다시 조사 → 같은 문장 승인
      await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
      const inner = d.fv().museum.find((m) => m.id === 'cage')!.faces.flatMap((f) => f.parts).find((p) => p.id === 'inner')!;
      expect(inner.changed).toBe(true);
      expect(d.fv().evidence.some((e) => e.key === 'soot@inner')).toBe(false);
      await d.investigate('cage', 'inner');
      const first = d.fv().papers[0]!.id;
      await d.draft({
        paperId: first,
        rawText: MINE_SENTENCE.A,
        keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'],
      });
      await d.reviewAndSubmit(first);
      expect(d.pv().grant?.functionId).toBe('dark_contain');
    } finally {
      await d.close();
    }
  });
  it('C1-3 한 방·같은 증거 묶음(빗장 형태 + 안쪽 그을음)에서 두 문장이 모두 심사 통과 — 미래가 하나를 골라 제출하면 그 조작만 과거에게 간다', async () => {
    const d = await Duo.start(server);
    try {
      await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
      await d.walkTo('crossroads');
      await d.act('past', 'placeOnStand');
      await d.investigateAll('cage');
      const keys = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];
      const pa = await d.draft({ rawText: MINE_SENTENCE.A, keys });
      const pb = await d.draft({ rawText: MINE_SENTENCE.B, keys });
      const ra = (await d.review(pa)).review!;
      const rb = (await d.review(pb)).review!;
      expect([ra.verdict, rb.verdict]).toEqual(['approved', 'approved']);
      expect([ra.functionId, rb.functionId]).toEqual(['dark_contain', 'fire_spirit']);
      // 관련 맥락까지 3종: 갈림길은 어둠 담기의 정설 맥락, 불의 혼에는 무관한 맥락
      expect(ra.orthodox).toBe(true);
      expect(rb.orthodox).toBe(false);
      expect(rb.usedEvidence.map((l) => l.role)).toEqual(['form', 'trace', 'neutral']);
      expect(ra.supportedActions.map((x) => x.op)).toEqual(['capture']);
      expect(rb.supportedActions.map((x) => x.op)).toEqual(['takeEmber', 'releaseBird']);
      expect(d.paper(pa).canSubmit && d.paper(pb).canSubmit).toBe(true);
      // 미래가 불의 혼을 고른다 → 다른 논문은 제출 불가(시험 중엔 하나만)
      await d.submit(pb);
      expect(d.pv().grant?.functionId).toBe('fire_spirit');
      await d.expectReject('future', 'submitPaper', { paperId: pa }, 'wrong_phase');
      await d.walkTo('entrance');
      await d.walkTo('furnace');
      await d.useFn('takeEmber');
      await d.walkTo('crossroads');
      await d.useFn('releaseBird');
      const rev = d.revealed('mark')!;
      await d.walkTo(d.pv().map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === rev.symbol))!.id);
      await d.act('past', 'pressGate', {});
      expect(d.phase()).toBe('gate');
      // 정설이 아니면 확정 학설 전시, 일화 없음 — 세 번째 증거의 보상은 전시 내용으로 한정
      const ex = d.fv().exhibits.find((x) => x.status === 'fixed')!;
      expect(ex.label).toBe('확정 학설');
      expect(d.fv().layers[0]!.orthodox).toBe(false);
      expect(d.fv().layers[0]!.anecdote).toBeNull();
      dump.sameEvidence = { A: { verdict: ra.verdict, orthodox: ra.orthodox }, B: { verdict: rb.verdict, orthodox: rb.orthodox }, exhibit: ex };
    } finally {
      await d.close();
    }
  });
});
