/**
 * 14단계 계약 고정 (엔진 담당) — src/core/blame.ts(안내 전용, 판정 값·규칙 불변).
 *  - N2 두 편집 묶음(blameHandoverPair): 단일 편집 지목이 없는 교대 실패에서 (1) 진전 편집 = 1단계 후보 가운데 교대는 실패했지만 그 교대에 다가감(HandoverReach —
 *       장치 IoU 합·그 역할 자신의 장치 사슬 고리)이 늘어난 것, (2) 그 편집을 넣은 계획에서 같은 규칙으로 만든 둘째 편집 — 두 편집을 합친 편집을 원래 계획 기준
 *       blameHandover 와 같은 확인으로. 결과의 두 편집은 원래 계획 기준(entryIndex·before·rejectedReason).
 *  - N2 인사 래치를 막는 연결 둘(blameLatchPair — M5_PLAN).
 *  - 찾지 못하는 고정물(WW2·WW29)의 까닭이 계산 사실과 맞는지.
 * 기대값 근거: tests/fixtures/blamePlans.ts N2_CASES·N2_* 의 why(규칙 손 셈). 엔진이 낸 편집은 처음부터 simulate 해 독립으로 확인한다.
 */
import { describe, expect, it } from 'vitest';
import {
  applyPlanEdit,
  blameHandover,
  blameHandoverPair,
  blameLatchPair,
  blameSuspicion,
  createBlameBudget,
  PAIR_FIRSTS,
  simulate,
  type Action,
  type BlameSim,
  type HandoverCandidate,
  type LevelData,
  type Plan,
  type PlanEditSpec,
  type SimResult,
} from '../src/core/index';
import { getLevel } from '../src/levels/index';
import { planOf, type Item } from '../src/levels/solutions';
import { L1_YY42_ITEMS, N2_CASES, N2_M5_ITEMS, N2_WW29S2_ITEMS, N2_WW2_ITEMS, type N2Case } from './fixtures/blamePlans';

interface Run {
  level: LevelData;
  plan: Plan;
  r: SimResult;
  Fp: number;
  sim: BlameSim;
}
function run(items: Item[], levelId = 'main'): Run {
  const level = getLevel(levelId);
  const plan = planOf(levelId, items);
  const r = simulate(level, plan);
  const st = simulate(level, plan, { judge: false });
  const Fp = r.outcome.failures[0]?.beat ?? level.totalBeats;
  // UI 패널과 같은 입력: 판정 보고서 1..패널 박, 구조 진행(끝 박까지)
  return { level, plan, r, Fp, sim: { states: st.states, reports: r.reports.slice(0, Fp) } };
}
const r2 = (xs: readonly number[]) => xs.map((x) => Math.round(x * 100) / 100);
const hoAt = (r: SimResult, roleId: string, n: number) => r.reports[n - 1]!.handovers.find((h) => h.roleId === roleId)!;
const one = (s: { beat: number; actor: string; action: Action | null }): PlanEditSpec =>
  s.action ? { drop: [], put: [{ beat: s.beat, actor: s.actor, action: s.action }] } : { drop: [{ beat: s.beat, actor: s.actor }], put: [] };
/** 후보가 기대 편집 하나와 같은가(빼기 = removed, 아니면 그 행동) */
const sameStep = (c: HandoverCandidate, s: N2Case['first']) =>
  c.beat === s.beat && c.actor === s.actor && (s.action ? !c.removed && JSON.stringify(c.action) === JSON.stringify(s.action) : c.removed);
/**
 * 15단계 [V1]: 묶음 몫은 묶음 단계 눈금(PAIR_COST — 가중 박 × 3/2 + 진전 편집마다 1/2 + 2단계 교대 보존 검사마다 1/2)으로 센다. 고정물을 모두 끝까지 확인하는 몫
 * (YY42 3단계 86.13 · WW5 80.08 — 14단계 눈금으로는 57·53). 결과(두 편집·잔여)는 몫이 충분하면 14단계와 같다 — 바뀐 것은 찾는 데 드는 몫뿐.
 */
const Q_FIX = 96;
/** UI 와 같은 꼴: 본 계산(패널 예산 64, 꼬리 끔)의 blameHandover → 묶음 몫 Q 로 blameHandoverPair */
function pairOf(x: Run, c: N2Case, Q: number, tails = false) {
  const first = blameHandover(x.level, x.plan, x.sim, c.roleId, c.T, { budget: createBlameBudget(64), tails: false });
  const budget = createBlameBudget(Q);
  const pb = blameHandoverPair(x.level, x.plan, x.sim, c.roleId, c.T, { first, budget, tails });
  return { first, pb, budget };
}

describe('N2 교대 두 편집 묶음 — 고정물(같은 배우 두 실수·막는 연결 + 막힌 연결·연쇄 멈춤 T19·관찰 2): 하나만은 실패, 묶음은 처음부터 성공', () => {
  for (const c of N2_CASES) {
    it(`${c.id}: ${c.title.slice(0, 60)}…`, () => {
      const x = run(c.items);
      // 원래: 패널 실패·그 교대 실패(IoU)
      const f0 = x.r.outcome.failures[0]!;
      expect([f0.beat, f0.reason, f0.actorId ?? null]).toEqual([c.panel.beat, c.panel.reason, c.panel.actor]);
      const h0 = hoAt(x.r, c.roleId, c.T);
      expect([h0.ok, r2(h0.deviceIoU)]).toEqual([false, c.iou0]);
      // 단일 편집 지목 없음(무제한 — 후보 공간의 어느 편집 하나로도 안 됨)
      expect(blameHandover(x.level, x.plan, x.sim, c.roleId, c.T, { maxSims: 400, tails: false })!.culprit).toBeNull();
      // 하나만: 둘 다 그 교대가 실패(손 셈)
      const a = simulate(x.level, applyPlanEdit(x.plan, one(c.first)));
      const ha = hoAt(a, c.roleId, c.T);
      expect([ha.ok, r2(ha.deviceIoU)]).toEqual([false, c.iou1]);
      expect(hoAt(simulate(x.level, applyPlanEdit(x.plan, one(c.second))), c.roleId, c.T).ok).toBe(false);
      // 묶음(UI 꼴 — 본 계산 64, 몫 Q_FIX — 15단계 [V1] 눈금): 기대 두 편집
      const { pb } = pairOf(x, c, Q_FIX);
      expect(pb!.single).toBe(false);
      const p = pb!.pair!;
      expect(p, `${c.id} 묶음 없음`).not.toBeNull();
      expect(sameStep(p.first, c.first), `first ${JSON.stringify([p.first.beat, p.first.actor, p.first.action, p.first.removed])}`).toBe(true);
      expect(sameStep(p.second, c.second), `second ${JSON.stringify([p.second.beat, p.second.actor, p.second.action, p.second.removed])}`).toBe(true);
      expect(p.steps.map((s) => s.beat)).toEqual([Math.min(c.first.beat, c.second.beat), Math.max(c.first.beat, c.second.beat)]);
      expect([p.roleId, p.handoverBeat, p.actorId]).toEqual([c.roleId, c.T, x.r.reports[c.T - 1]!.handovers.find((h) => h.roleId === c.roleId)!.actorId]);
      // 진전: 원래 다가감 → 진전 편집 다가감(IoU 합이 늘거나, 같고 고리가 늘어남)
      expect(p.progress.to.iou > p.progress.from.iou || (p.progress.to.iou === p.progress.from.iou && p.progress.to.links > p.progress.from.links)).toBe(true);
      // 처음부터: 그 교대 성공 · 끝까지 성공(패널 실패도 사라짐)
      const b = simulate(x.level, applyPlanEdit(x.plan, p.edit));
      expect(hoAt(b, c.roleId, c.T).ok).toBe(true);
      expect(b.outcome.success).toBe(true);
      expect(p.residual).toBeNull();
      expect(p.residualExhausted).toBe(false);
      // 결과의 두 편집은 원래 계획 기준: 바꾸기·빼기면 원래 계획 그 (박, 배우)의 마지막 항목, 넣기면 −1
      for (const s of p.steps) {
        if (s.inserted) expect(s.entryIndex).toBe(-1);
        else {
          const e = x.plan.entries[s.entryIndex]!;
          expect([e.beat, e.actor]).toEqual([s.beat, s.actor]);
        }
      }
    });
  }

  it('YY42 3단계: 둘째 편집(4박 맏이 연결)은 원래 판정에서 거부된 항목 — rejectedReason 은 원래 판정(ACTUATOR_ALREADY_LINKED)', () => {
    const c = N2_CASES.find((y) => y.id === 'YY42s3')!;
    const x = run(c.items);
    const p = pairOf(x, c, Q_FIX).pb!.pair!;
    expect([p.second.beat, p.second.actor, p.second.rejectedReason]).toEqual([4, 'mat', 'ACTUATOR_ALREADY_LINKED']);
    expect(x.r.reports[3]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.reason).toBe('ACTUATOR_ALREADY_LINKED');
    expect(p.first.removed).toBe(true);
  });

  it('부작용 밝힘은 기존 처방과 같은 필드: WW0 — 9박 인사 래치가 새로 받아들여짐(목표 19 이하·인사 목표의 제 계획 — otherGoal bow), T19 — 40박 큰 우산 설치가 새로 거부(목표 뒤 꼬리)', () => {
    const w = N2_CASES.find((y) => y.id === 'WW0')!;
    const xw = run(w.items);
    const pw = pairOf(xw, w, Infinity, true).pb!.pair!;
    expect(pw.newlyAccepted.map((a) => [a.beat, a.actor, a.origReason, a.beforeGoal, a.otherGoal])).toEqual([[9, 'mat', 'ACTUATOR_ALREADY_LINKED', true, { kind: 'bow' }]]);
    expect(pw.newlyRejected).toEqual([]);
    const t = N2_CASES.find((y) => y.id === 'T19')!;
    const xt = run(t.items);
    const pt = pairOf(xt, t, Infinity, true).pb!.pair!;
    expect(pt.laterRejected!.map((a) => [a.beat, a.actor, a.reason])).toEqual([[40, 'mat', 'CELL_HAS_DEVICE']]);
    expect(simulate(xt.level, applyPlanEdit(xt.plan, pt.edit)).reports[39]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.reason).toBe('CELL_HAS_DEVICE');
  });
});

describe('N2 묶음 몫·결정성·적용 범위', () => {
  it('결정성: 같은 입력·같은 몫이면 같은 결과·같은 쓴 양(새 예산 객체마다), 몫이 모자라면 exhausted 이고 단정하지 않음', () => {
    for (const id of ['WW5', 'YY42s3', 'Y250s2']) {
      const c = N2_CASES.find((y) => y.id === id)!;
      const x = run(c.items);
      const a = pairOf(x, c, Q_FIX);
      const b = pairOf(x, c, Q_FIX);
      expect(JSON.stringify(a.pb)).toBe(JSON.stringify(b.pb));
      expect(a.budget.used).toBe(b.budget.used);
      expect(a.budget.used).toBeLessThanOrEqual(Q_FIX);
      const small = pairOf(x, c, 16);
      expect(small.pb!.pair).toBeNull();
      expect(small.pb!.exhausted).toBe(true);
      expect(small.budget.used).toBeLessThanOrEqual(16);
    }
  });

  it('필요한 몫(본 계산 64, 15단계 [V1] 묶음 눈금): 끝까지 확인(잔여·의심 앞당김 (iv) 까지)에 YY42 3단계 87 · WW5 81 — 몫 82 이면 YY42 3단계는 패널 박까지 확인하지 못하고(residualExhausted) 찾음, 72 이면 못 찾음(14단계 눈금 57·56·48·53)', () => {
    const c = N2_CASES.find((y) => y.id === 'YY42s3')!;
    const x = run(c.items);
    expect(pairOf(x, c, 87).pb!.pair!.residualExhausted).toBe(false);
    expect(pairOf(x, c, 82).pb!.pair!.residualExhausted).toBe(true);
    expect(pairOf(x, c, 72).pb!.pair).toBeNull();
    const w = N2_CASES.find((y) => y.id === 'WW5')!;
    const xw = run(w.items);
    expect(pairOf(xw, w, 81).pb!.pair!.residualExhausted).toBe(false);
  });

  it('단일 편집 지목이 있으면 묶음을 찾지 않음(single — 단일 처방이 먼저): YY42 1단계(L1_YY42 — 7박 못 연결 넣기)', () => {
    const x = run(L1_YY42_ITEMS);
    const first = blameHandover(x.level, x.plan, x.sim, 'jaw', 8, { tails: false })!;
    expect(first.culprit).not.toBeNull();
    const pb = blameHandoverPair(x.level, x.plan, x.sim, 'jaw', 8, { first })!;
    expect([pb.single, pb.pair, pb.firstsTried]).toEqual([true, null, 0]);
  });

  it('1단계 다가감 기록: 원래 다가감(HandoverBlame.reach)·시험한 실패 후보의 reach — 지목·시험 순서는 그대로(core.rules7~13 이 고정)', () => {
    const c = N2_CASES.find((y) => y.id === 'WW0')!;
    const x = run(c.items);
    const hb = blameHandover(x.level, x.plan, x.sim, 'tail', 19, { tails: false })!;
    expect(hb.reach).toEqual({ links: 0, iou: 0 });
    const t = hb.candidates.find((k) => k.beat === 6 && k.actor === 'dul' && k.change?.kind === 'attach' && JSON.stringify(k.action) === JSON.stringify(c.first.action))!;
    expect([t.tested, t.handoverOk, t.reach]).toEqual([true, false, { links: 2, iou: 0 }]);
    for (const k of hb.candidates) if (!k.tested || k.handoverOk !== false) expect(k.reach).toBeUndefined();
  });

  it('범위 밖·성공한 교대는 null(blameHandover 와 같음)', () => {
    const c = N2_CASES[0]!;
    const x = run(c.items);
    expect(blameHandoverPair(x.level, x.plan, x.sim, 'jaw', 8)).toBeNull(); // 8박 턱 교대 성공
    expect(blameHandoverPair(x.level, x.plan, x.sim, 'tail', 99)).toBeNull();
  });
});

describe('N2 찾지 못하는 고정물 — 까닭이 계산 사실과 맞음', () => {
  it('WW2: 설치 도구 자체가 틀림(턱 부채) — 묶음 없음(무제한), 설치 값 후보는 칸만 바꿈, 두 편집 해법은 빨래집게 설치 + 턱 바퀴 위상 0', () => {
    const x = run(N2_WW2_ITEMS);
    expect([x.Fp, x.r.outcome.failures[0]!.reason]).toEqual([20, 'MISSED_BUS']);
    const first = blameHandover(x.level, x.plan, x.sim, 'jaw', 8, { maxSims: 400, tails: false })!;
    expect(first.culprit).toBeNull();
    for (const k of first.candidates) if (k.action.type === 'install') expect(k.action.tool).toBe('jawFan');
    const pb = blameHandoverPair(x.level, x.plan, x.sim, 'jaw', 8, { first })!;
    expect(pb.pair).toBeNull();
    expect(pb.exhausted).toBe(false);
    expect(pb.firstsTried).toBe(Math.min(PAIR_FIRSTS, pb.progressed.length));
    // 진전 편집을 모두 봐도(상한 없음) 묶음 없음
    const all = blameHandoverPair(x.level, x.plan, x.sim, 'jaw', 8, { first, maxFirsts: Infinity })!;
    expect([all.pair, all.firstsTried]).toEqual([null, all.progressed.length]);
    expect(all.progressed.length).toBe(14);
    const fix: PlanEditSpec = {
      drop: [],
      put: [
        { beat: 1, actor: 'maknae', action: { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } } },
        { beat: 3, actor: 'maknae', action: { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 } },
      ],
    };
    expect(simulate(x.level, applyPlanEdit(x.plan, fix)).outcome.success).toBe(true);
  });

  it('WW29 2단계(38박 의심): 5박 날개 조정 하나(주기 4·위상 2)로 의심은 풀리지만 9박 날개 캠이 새로 받아들여져 이른 인사(110 BOW) — 그 값은 의심 지목의 값 공간(같은 주기 위상만) 밖', () => {
    const x = run(N2_WW29S2_ITEMS);
    expect([x.Fp, x.r.outcome.failures[0]!.reason]).toEqual([38, 'SUSPICION']);
    expect(x.r.reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.reason).toBe('CAM_PERIOD_MISMATCH');
    const T5: PlanEditSpec = { drop: [], put: [{ beat: 5, actor: 'mat', action: { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 } }] };
    const a = simulate(x.level, applyPlanEdit(x.plan, T5));
    expect(a.reports[37]!.suspicionAfter).toBeLessThan(x.level.suspicionLimit);
    expect(a.reports[8]!.actions.find((y) => y.actorId === 'mat' && !y.auto)!.ok).toBe(true);
    expect([a.outcome.failures[0]!.beat, a.outcome.failures[0]!.reason, a.outcome.bowCount, a.outcome.earlyBows]).toEqual([110, 'BOW', 1, 24]);
    const sb = blameSuspicion(x.level, x.plan, x.sim, 38, { maxSims: 400 })!;
    expect(sb.culprit).toBeNull();
    for (const k of sb.candidates)
      if (k.change?.kind === 'tune' && k.entryIndex >= 0) expect(k.change.period).toBe((x.plan.entries[k.entryIndex]!.action as { period: number }).period);
    expect(sb.candidates.some((k) => k.beat === 5 && k.actor === 'mat' && k.change?.kind === 'tune' && k.change.period === 4)).toBe(false);
    const both: PlanEditSpec = { drop: [], put: [...T5.put, { beat: 9, actor: 'mat', action: { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' } }] };
    expect(simulate(x.level, applyPlanEdit(x.plan, both)).outcome.success).toBe(true);
  });
});

describe('N2 인사 래치를 막는 연결 둘 — blameLatchPair(M5_PLAN)', () => {
  it('6박 막내 연결을 빼면 8박 둘째 연결이 새로 받아들여져 머리 경첩을 다시 막음 → 둘 다 빼면 9박 래치 받아들여짐·교대 그대로 → 처음부터 성공(인사 1회)', () => {
    const x = run(N2_M5_ITEMS);
    expect([x.Fp, x.r.outcome.failures[0]!.reason]).toEqual([110, 'BOW']);
    const budget = createBlameBudget(6); // 15단계 [V1]: 판정 없는 109박 × 3/64 = 5.109375(14단계 눈금 3.40625)
    const lp = blameLatchPair(x.level, x.plan, x.sim, { beat: 9, actor: 'mat' }, { budget })!;
    expect([lp.blocker.beat, lp.blocker.actor, lp.blocker.tool]).toEqual([6, 'maknae', 'jawNail']);
    expect(lp.reblock).toMatchObject({ beat: 8, actor: 'dul', tool: 'tailNail', newly: true });
    expect(x.plan.entries[lp.reblock!.entryIndex]!).toMatchObject({ beat: 8, actor: 'dul' });
    expect(lp.pair!.edit).toEqual({ drop: [{ beat: 6, actor: 'maknae' }, { beat: 8, actor: 'dul' }], put: [] });
    expect([lp.lost, lp.stillRejected, lp.exhausted]).toEqual([null, null, false]);
    expect(budget.used).toBe(5.109375);
    const b = simulate(x.level, applyPlanEdit(x.plan, lp.pair!.edit));
    expect([b.outcome.success, b.outcome.bowCount, b.outcome.earlyBows]).toEqual([true, 1, 0]);
    // 하나만: 6박만 빼면 래치 거부(8박이 다시 막음), 8박만 빼면 6박이 그대로 막음
    const only6 = simulate(x.level, applyPlanEdit(x.plan, { drop: [{ beat: 6, actor: 'maknae' }], put: [] }));
    expect(only6.reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.reason).toBe('ACTUATOR_ALREADY_LINKED');
    const only8 = simulate(x.level, applyPlanEdit(x.plan, { drop: [{ beat: 8, actor: 'dul' }], put: [] }));
    expect(only8.reports[8]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.reason).toBe('ACTUATOR_ALREADY_LINKED');
  });

  it('막는 연결이 하나뿐(R177 — 6박만 빼면 래치 받아들여짐)이면 묶음 없음(reblock null — J5 단일 처방), 몫이 모자라면 exhausted', () => {
    const x = run(N2_M5_ITEMS.filter(([b, a]) => !(b === 8 && a === 'dul')));
    const lp = blameLatchPair(x.level, x.plan, x.sim, { beat: 9, actor: 'mat' })!;
    expect([lp.reblock, lp.pair]).toEqual([null, null]);
    const y = run(N2_M5_ITEMS);
    const tight = blameLatchPair(y.level, y.plan, y.sim, { beat: 9, actor: 'mat' }, { budget: createBlameBudget(2) })!;
    expect([tight.pair, tight.exhausted]).toEqual([null, true]);
    // 래치 연결이 아닌 항목·거부되지 않은 래치는 null
    expect(blameLatchPair(y.level, y.plan, y.sim, { beat: 6, actor: 'maknae' })).toBeNull();
  });
});
