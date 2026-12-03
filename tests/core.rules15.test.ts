/**
 * 15단계 계약 고정 (엔진 담당) — src/core/blame.ts(안내 전용, 판정 값·규칙 불변).
 *  - V1 묶음 비용 회계: 묶음 단계 눈금 PAIR_COST — 가중 박 × 3/2, 진전 편집마다 2단계 후보 만들기·준비 1/2, 2단계 교대 보존 검사마다 1/2(결정적, 입력만의 함수).
 *       본 계산(blameHandover 1단계)의 쓴 양·결과는 그대로이고, 몫이 충분하면 묶음 결과도 그대로다(찾는 데 드는 몫만 늘어남).
 *  - V4 설치 빠뜨림: blameHandover 후보 무리 (7) 'bench' — 그 역할 배우의 처음 작업대 장치(창에 닿을 수 있음)를 설치하지 않고 그 연결을 다른 장치에 건 꼴에서
 *       '설치 넣기'가 진전 편집이 되어 묶음(설치 넣기 + 연결 작동기 바꾸기)이 선다. 계산 사실 windowDevices(창 안에 놓인 장치)·missingBench(빠뜨린 작업대 장치).
 *  - V3 보조: blameLatchPair opts.values — '막는 연결 빼기 + 래치 값 바꾸기' 묶음.
 * 기대값 근거: tests/fixtures/blamePlans.ts V4_CASES·V4_O2_*·V3_PAIR_CASES 의 why(규칙 손 셈). 엔진이 낸 편집은 처음부터 simulate 해 독립으로 확인한다.
 */
import { describe, expect, it } from 'vitest';
import {
  applyPlanEdit,
  blameHandover,
  blameHandoverPair,
  blameLatchPair,
  blameRestorePair,
  createBlameBudget,
  PAIR_COST,
  simulate,
  type Action,
  type BlameSim,
  type LevelData,
  type Plan,
  type SimResult,
} from '../src/core/index';
import { getLevel } from '../src/levels/index';
import { planOf, type Item } from '../src/levels/solutions';
import { N2_CASES, N2_M5_ITEMS, RESTORE_CASES, V3_PAIR_CASES, V4_CASES, V4_O2_11_ITEMS, V4_O2_12_ITEMS } from './fixtures/blamePlans';
import { mechDiffers, mechKey } from '../src/core/blame';
import { SOLUTIONS } from '../src/levels/solutions';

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
  return { level, plan, r, Fp, sim: { states: st.states, reports: r.reports.slice(0, Fp) } };
}
const r2 = (xs: readonly number[]) => xs.map((x) => Math.round(x * 100) / 100);
const hoAt = (r: SimResult, roleId: string, n: number) => r.reports[n - 1]!.handovers.find((h) => h.roleId === roleId)!;
const actAt = (r: SimResult, n: number, actor: string) => r.reports[n - 1]!.actions.find((a) => a.actorId === actor && !a.auto)!;
const same = (a: Action, b: Action) => JSON.stringify(a) === JSON.stringify(b);

describe('V4 설치 빠뜨림 — 작업대 장치 설치 넣기가 진전 편집, 묶음(설치 넣기 + 연결 작동기 바꾸기)이 처음부터 성공', () => {
  for (const c of V4_CASES) {
    it(`${c.id}: ${c.title.slice(0, 60)}…`, () => {
      const x = run(c.items);
      const f0 = x.r.outcome.failures[0]!;
      expect([f0.beat, f0.reason, f0.actorId ?? null]).toEqual([c.panel.beat, c.panel.reason, c.panel.actor]);
      const h0 = hoAt(x.r, c.roleId, c.T);
      expect([h0.ok, r2(h0.deviceIoU)]).toEqual([false, [0, 0]]);
      // 계산 사실: T 박 그 부위 창 안에 놓인 장치 없음 · 빠뜨린 작업대 장치
      const hb = blameHandover(x.level, x.plan, x.sim, c.roleId, c.T, { budget: createBlameBudget(64), tails: false })!;
      expect(hb.windowDevices).toEqual([]);
      expect(hb.missingBench![0]).toBe(c.device);
      expect(x.sim.states[c.T - 1]!.actuators[c.device]).toBeUndefined();
      // 단일 편집으로는 안 됨(무제한): 설치만 → 신호 없음(R-5.8), 연결 작동기만 → NO_SUCH_ACTUATOR
      expect(blameHandover(x.level, x.plan, x.sim, c.roleId, c.T, { maxSims: 400, tails: false })!.culprit).toBeNull();
      const a = simulate(x.level, applyPlanEdit(x.plan, { drop: [], put: [c.install] }));
      expect([hoAt(a, c.roleId, c.T).ok, r2(hoAt(a, c.roleId, c.T).deviceIoU)]).toEqual([false, [0, 0]]);
      const b = simulate(x.level, applyPlanEdit(x.plan, { drop: [], put: [c.relink] }));
      expect(actAt(b, c.relink.beat, c.relink.actor).reason).toBe('NO_SUCH_ACTUATOR');
      expect(hoAt(b, c.roleId, c.T).ok).toBe(false);
      // 1단계 후보 (7) 'bench': 그 장치 설치 넣기가 시험되고 다가감(고리) 이 늘어남
      const bench = hb.candidates.filter((k) => k.group === 'bench');
      expect(bench.length).toBeGreaterThan(0);
      for (const k of bench) expect([k.inserted, k.action.type, k.entryIndex]).toEqual([true, 'install', -1]);
      const t = bench.find((k) => k.beat === c.install.beat && k.actor === c.install.actor && same(k.action, c.install.action))!;
      expect([t.tested, t.handoverOk]).toEqual([true, false]);
      expect(t.reach!.links).toBeGreaterThan(hb.reach!.links);
      // 묶음(몫 무제한): 기대 두 편집 — 진전 편집 = 설치 넣기, 둘째 = 그 연결 값 바꾸기
      const pb = blameHandoverPair(x.level, x.plan, x.sim, c.roleId, c.T, { first: hb, tails: false })!;
      const p = pb.pair!;
      expect(p, `${c.id} 묶음 없음`).not.toBeNull();
      expect([p.first.group, p.first.inserted, p.first.beat, p.first.actor, same(p.first.action, c.install.action)]).toEqual(['bench', true, c.install.beat, c.install.actor, true]);
      expect([p.second.beat, p.second.actor, same(p.second.action, c.relink.action), p.second.inserted]).toEqual([c.relink.beat, c.relink.actor, true, false]);
      const e = x.plan.entries[p.second.entryIndex]!;
      expect([e.beat, e.actor]).toEqual([c.relink.beat, c.relink.actor]);
      // 처음부터: 교대 성공·끝까지 성공(인사 1회·이른 0회)
      const y = simulate(x.level, applyPlanEdit(x.plan, p.edit));
      const hy = hoAt(y, c.roleId, c.T);
      expect([hy.ok, r2(hy.deviceIoU)]).toEqual([true, c.iou2]);
      expect([y.outcome.success, y.outcome.bowCount, y.outcome.earlyBows]).toEqual([true, 1, 0]);
    });
  }

  it('찾지 못하는 꼴(O2_11·O2_12 — 그 역할 몫 연결이 인사 래치로 세 칸 바뀜): 사실은 참, 묶음 없음(무제한)', () => {
    for (const items of [V4_O2_11_ITEMS, V4_O2_12_ITEMS]) {
      const x = run(items);
      expect([x.r.outcome.failures[0]!.beat, x.r.outcome.failures[0]!.reason]).toEqual([45, 'MISSED_BUS']);
      const hb = blameHandover(x.level, x.plan, x.sim, 'wing', 39, { tails: false })!;
      expect(hb.culprit).toBeNull();
      expect([hb.windowDevices, hb.missingBench![0]]).toEqual([[], 'wingArm']);
      expect(actAt(x.r, 4, 'mat').action).toMatchObject({ type: 'attach', tool: 'bowLatch' });
      const pb = blameHandoverPair(x.level, x.plan, x.sim, 'wing', 39, { first: hb, tails: false })!;
      expect([pb.pair, pb.exhausted]).toEqual([null, false]);
    }
  });

  it('bench 대상 아님: 그 역할 몫 작업대 장치가 무대에 있으면(빨래집게 설치 + 2박 못 동력원만 날개 바퀴로) missingBench []·bench 후보 없음, windowDevices 에 빨래집게', () => {
    const base = V4_CASES[0]!.items.filter(([b, a]) => !(b === 2 && a === 'maknae'));
    const y = run([...base, [1, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } }], [2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'clamp' }]]);
    expect(hoAt(y.r, 'jaw', 8).ok).toBe(false);
    const hb = blameHandover(y.level, y.plan, y.sim, 'jaw', 8, { tails: false })!;
    expect(hb.missingBench).toEqual([]);
    expect(hb.windowDevices).toContain('clamp');
    expect(hb.candidates.filter((k) => k.group === 'bench')).toEqual([]);
  });

  it('bench 무리는 시험 수 상한(maxSims) 밖 — 상한 0 이어도 시험됨(앞 무리의 다 봄/확인 못 함 판정을 바꾸지 않게), 예산은 지킴', () => {
    const c = V4_CASES[0]!;
    const x = run(c.items);
    const hb = blameHandover(x.level, x.plan, x.sim, c.roleId, c.T, { maxSims: 0, tails: false })!;
    const bench = hb.candidates.filter((k) => k.group === 'bench');
    expect(bench.length).toBeGreaterThan(0);
    expect(bench.every((k) => k.tested)).toBe(true);
    expect(hb.candidates.filter((k) => k.group !== 'bench' && k.tested)).toEqual([]);
    const tight = createBlameBudget(0.25);
    const hb2 = blameHandover(x.level, x.plan, x.sim, c.roleId, c.T, { budget: tight, tails: false })!;
    // 가장 짧은 확인(2 × (판정 없는 1박 + 판정 1박))도 못 하면 후보를 만들지 않음 — 쓴 양 0, 사실(windowDevices·missingBench)은 예산 없이 채움
    expect([tight.used, hb2.exhausted, hb2.candidates.length]).toEqual([0, true, 0]);
    expect([hb2.windowDevices, hb2.missingBench![0]]).toEqual([[], c.device]);
  });

  it('결정성: 새 예산 객체로 두 번 — 같은 결과·같은 쓴 양', () => {
    for (const c of V4_CASES) {
      const x = run(c.items);
      const go = () => {
        const b1 = createBlameBudget(64);
        const hb = blameHandover(x.level, x.plan, x.sim, c.roleId, c.T, { budget: b1, tails: false })!;
        const b2 = createBlameBudget(256);
        const pb = blameHandoverPair(x.level, x.plan, x.sim, c.roleId, c.T, { first: hb, budget: b2, tails: false })!;
        return JSON.stringify([hb, pb, b1.used, b2.used]);
      };
      expect(go()).toBe(go());
    }
  });
});

describe('V3 보조 — blameLatchPair opts.values: 막는 연결 빼기 + 래치 값 바꾸기', () => {
  for (const c of V3_PAIR_CASES) {
    it(`${c.id}: ${c.title}`, () => {
      const x = run(c.items);
      expect([x.Fp, x.r.outcome.failures[0]!.reason]).toEqual([110, 'BOW']);
      expect(actAt(x.r, c.latch.beat, c.latch.actor).reason).toBe('ACTUATOR_ALREADY_LINKED');
      // 하나만: 막는 연결만 빼면 래치는 받아들여지지만 인사 없음, 값만 바꾸면 여전히 거부
      const d = simulate(x.level, applyPlanEdit(x.plan, { drop: [c.blocker], put: [] }));
      expect(actAt(d, c.latch.beat, c.latch.actor).ok).toBe(true);
      expect([d.outcome.success, d.outcome.failures[0]!.reason]).toEqual([false, 'BOW']);
      const v = simulate(x.level, applyPlanEdit(x.plan, { drop: [], put: [{ ...c.latch, action: c.value }] }));
      expect(actAt(v, c.latch.beat, c.latch.actor).reason).toBe('ACTUATOR_ALREADY_LINKED');
      // values 없이(14단계 그대로): 막는 연결 하나를 빼면 래치가 받아들여져 두 연결 빼기 묶음 없음
      const lp0 = blameLatchPair(x.level, x.plan, x.sim, c.latch)!;
      expect([lp0.pair, lp0.valuePair]).toEqual([null, undefined]);
      // values: 묶음 = 막는 연결 빼기 + 래치 값 바꾸기 → 처음부터 성공
      const budget = createBlameBudget(8);
      const lp = blameLatchPair(x.level, x.plan, x.sim, c.latch, { budget, values: [c.value as Extract<Action, { type: 'attach' }>] })!;
      const vp = lp.valuePair!;
      expect(vp.edit).toEqual({ drop: [c.blocker], put: [{ beat: c.latch.beat, actor: c.latch.actor, action: c.value }] });
      expect([vp.blocker.beat, vp.blocker.actor]).toEqual([c.blocker.beat, c.blocker.actor]);
      expect(lp.valueTrials!.map((t) => [t.ran, t.ok, t.lost])).toEqual([[true, true, null]]);
      expect(budget.used).toBeLessThanOrEqual(8);
      const y = simulate(x.level, applyPlanEdit(x.plan, vp.edit));
      expect([y.outcome.success, y.outcome.bowCount, y.outcome.earlyBows]).toEqual([true, 1, 0]);
    });
  }

  it('값의 작동기를 막는 계획 연결이 없으면 값 묶음을 시험하지 않음(단일 바꾸기 갈래의 몫), 래치가 아닌 항목은 null, 몫이 모자라면 exhausted', () => {
    const c = V3_PAIR_CASES[0]!;
    const x = run(c.items);
    const wrong = { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'jawFan' } as Extract<Action, { type: 'attach' }>; // 9박 시작에 무대에 없는 장치 — 막는 연결 없음
    const lp = blameLatchPair(x.level, x.plan, x.sim, c.latch, { values: [wrong] })!;
    // 원래 래치 작동기(머리 경첩)의 막는 연결은 있으므로 결과는 있음 — 턱 부채는 막는 연결이 없어 시험하지 않음
    expect(lp.valueTrials!.map((t) => [t.blocker, t.ran])).toEqual([[null, false]]);
    expect(lp.valuePair).toBeNull();
    expect(blameLatchPair(x.level, x.plan, x.sim, c.blocker, { values: [wrong] })).toBeNull();
    const tight = blameLatchPair(x.level, x.plan, x.sim, c.latch, { budget: createBlameBudget(0.5), values: [c.value as Extract<Action, { type: 'attach' }>] })!;
    expect([tight.valuePair ?? null, tight.exhausted]).toEqual([null, true]);
  });
});

describe('V1 묶음 비용 회계 — 묶음 단계 눈금 PAIR_COST(결정적), 몫이 충분하면 결과 그대로', () => {
  it('눈금 값: 가중 박 × 3/2, 진전 편집마다 1/2, 2단계 교대 보존 검사마다 1/2 (2의 거듭제곱 분수 — 합이 정확)', () => {
    expect(PAIR_COST).toEqual({ scale: 1.5, stage: 0.5, guard: 0.5 });
  });

  it('인사 래치 묶음(M5_PLAN): 판정 없는 진행 109박 × 3/64 = 5.109375 (14단계 눈금 109/32 = 3.40625 의 3/2배), 몫 5 면 끝까지 못 해 exhausted', () => {
    const x = run(N2_M5_ITEMS);
    const b = createBlameBudget(6);
    const lp = blameLatchPair(x.level, x.plan, x.sim, { beat: 9, actor: 'mat' }, { budget: b })!;
    expect(lp.pair).not.toBeNull();
    expect(b.used).toBe(5.109375);
    const t = createBlameBudget(5);
    const lt = blameLatchPair(x.level, x.plan, x.sim, { beat: 9, actor: 'mat' }, { budget: t })!;
    expect([lt.pair, lt.exhausted]).toEqual([null, true]);
  });

  it('교대 묶음 고정물: 몫 제한 없음과 넉넉한 몫(256)의 묶음이 같고(두 편집·잔여), 같은 몫이면 새 예산 객체로 두 번 같은 결과·같은 쓴 양, 몫이 모자라면 exhausted(단정 없음)', () => {
    for (const c of N2_CASES) {
      const x = run(c.items);
      const first = blameHandover(x.level, x.plan, x.sim, c.roleId, c.T, { budget: createBlameBudget(64), tails: false })!;
      const free = blameHandoverPair(x.level, x.plan, x.sim, c.roleId, c.T, { first, tails: false })!;
      const go = (q: number) => {
        const b = createBlameBudget(q);
        const pb = blameHandoverPair(x.level, x.plan, x.sim, c.roleId, c.T, { first, budget: b, tails: false })!;
        return { pb, used: b.used };
      };
      const big = go(256);
      expect(JSON.stringify(big.pb.pair?.edit), c.id).toBe(JSON.stringify(free.pair?.edit));
      expect(JSON.stringify(big.pb.pair?.residual ?? null)).toBe(JSON.stringify(free.pair?.residual ?? null));
      for (const q of [16, 48, 96]) {
        const a = go(q);
        const b = go(q);
        expect(JSON.stringify(a.pb)).toBe(JSON.stringify(b.pb));
        expect(a.used).toBe(b.used);
        if (!a.pb.pair) expect(a.pb.exhausted, `${c.id} Q${q}`).toBe(true);
        else expect(JSON.stringify(a.pb.pair.edit)).toBe(JSON.stringify(free.pair!.edit));
      }
    }
  });
});

describe('15단계 보완 — 합류 검사 앞 거르개(origSame): mechDiffers 가 참이면 mechKey 도 다르다(필요조건 — 결과 불변, 시간만 줄임)', () => {
  it('해법·고정물 계획의 판정 없는 진행 상태를 같은 박끼리 모두 짝지어: mechDiffers ⇒ mechKey 다름 · 같은 상태는 mechDiffers 거짓 · 유한하지 않은 수는 JSON 처럼 같게 봄', () => {
    const level = getLevel('main');
    const plans: Plan[] = [
      ...SOLUTIONS.filter((x) => x.plan.levelId === 'main').map((x) => x.plan),
      ...N2_CASES.map((c) => planOf('main', c.items)),
      ...V4_CASES.map((c) => planOf('main', c.items)),
      ...RESTORE_CASES.map((c) => planOf('main', c.items)),
    ];
    const runs = plans.map((p) => simulate(level, p, { judge: false }).states);
    let pairs = 0;
    let differs = 0;
    for (let n = 0; n <= 45; n += 3) {
      const at = runs.map((st) => st[n]).filter((x): x is NonNullable<typeof x> => !!x);
      for (let i = 0; i < at.length; i++) {
        expect(mechDiffers(at[i]!, at[i]!)).toBe(false);
        for (let j = i + 1; j < at.length; j++) {
          pairs++;
          if (mechDiffers(at[i]!, at[j]!)) {
            differs++;
            expect(mechKey(at[i]!)).not.toBe(mechKey(at[j]!));
          }
        }
      }
    }
    expect(pairs).toBeGreaterThan(1000);
    expect(differs).toBeGreaterThan(pairs / 2);
    // JSON 의미: -0 과 0, NaN·±Infinity(모두 null)는 같게 봄 — mechDiffers 가 '다름'이라 하지 않는다(그때는 mechKey 로 견줌)
    const s0 = runs[0]![10]!;
    const id = Object.keys(s0.actuators)[0]!;
    const withP = (p: number) => ({ ...s0, actuators: { ...s0.actuators, [id]: { ...s0.actuators[id]!, p } } });
    expect(mechDiffers(withP(0), withP(-0))).toBe(false);
    expect(mechDiffers(withP(NaN), withP(Infinity))).toBe(false);
    expect(mechKey(withP(NaN))).toBe(mechKey(withP(Infinity)));
    expect(mechDiffers(withP(0.25), withP(0.5))).toBe(true);
  });
});

describe('15단계 보완 — blameRestorePair(되살리기 묶음): 힌트가 짚은 빼기가 잃게 한 교대를 되살리는 편집 하나, 합친 편집이 패널 박까지 실패 없음', () => {
  for (const c of RESTORE_CASES) {
    it(`${c.id}: ${c.title.slice(0, 50)}…`, () => {
      const x = run(c.items);
      const f0 = x.r.outcome.failures[0]!;
      expect([f0.beat, f0.reason]).toEqual([44, 'POST_EXIT_CUE']);
      // 원래 그 교대는 성공, 빼기를 넣으면 실패(판정 없는 진행 — V5 사실)
      const dropped = applyPlanEdit(x.plan, { drop: [c.drop], put: [] });
      expect([hoAt(x.r, c.lost.roleId, c.lost.beat).ok, hoAt(simulate(x.level, dropped), c.lost.roleId, c.lost.beat).ok]).toEqual([true, false]);
      const q = createBlameBudget(96);
      const rp = blameRestorePair(x.level, x.plan, x.sim, { drop: [c.drop], put: [] }, c.lost.roleId, c.lost.beat, { budget: q, untilBeat: x.Fp, tails: false })!;
      expect(rp.lost).toBe(true);
      if (!c.restore) {
        expect(rp.pair).toBeNull();
        return;
      }
      const p = rp.pair!;
      expect(p, `${c.id} 묶음 없음`).not.toBeNull();
      // 첫 편집 = 그 빼기(원래 계획 항목), 둘째 = 되살리는 편집(원래 계획 항목의 값 바꾸기), 박 순
      expect([p.first.removed, p.first.beat, p.first.actor, p.first.entryIndex >= 0]).toEqual([true, c.drop.beat, c.drop.actor, true]);
      expect([p.second.beat, p.second.actor, same(p.second.action, c.restore.action)]).toEqual([c.restore.beat, c.restore.actor, true]);
      expect(p.steps.map((s) => s.beat)).toEqual([Math.min(c.drop.beat, c.restore.beat), Math.max(c.drop.beat, c.restore.beat)]);
      expect(JSON.stringify(p.edit)).toBe(JSON.stringify({ drop: [c.drop], put: [c.restore] }));
      // 확인: 패널 박까지 실패 없음(잔여 없음·끝까지 확인)
      expect([p.residual, p.residualExhausted, p.coFailures]).toEqual([null, false, []]);
      expect(q.used).toBeLessThanOrEqual(96);
      // 처음부터: 둘 다 → 끝까지 성공(인사 1회·이른 0회), 빼기만 → 45박 막차 놓침, 바꾸기만 → 44박 턱 퇴장 뒤 큐 실패
      const y = simulate(x.level, applyPlanEdit(x.plan, p.edit)).outcome;
      expect([y.success, y.bowCount, y.earlyBows]).toEqual([true, 1, 0]);
      const d = simulate(x.level, dropped).outcome.failures[0]!;
      expect([d.beat, d.reason]).toEqual([45, 'MISSED_BUS']);
      const ch = simulate(x.level, applyPlanEdit(x.plan, { drop: [], put: [c.restore] })).outcome.failures[0]!;
      expect([ch.beat, ch.reason]).toEqual([44, 'POST_EXIT_CUE']);
      // 몫 경계(결정적 — 묶음 눈금): 쓴 양 u(= 73.0625) 이면 패널 박까지 확인이 끝나고, u − 1/8 이면 묶음은 서도 잔여 확인이 끊김(residualExhausted — UI 는 처방하지 않음),
      // 65.5 면 묶음을 확인하지 못함(exhausted — 단정 없음). 새 예산 객체로 두 번 같은 결과·같은 쓴 양
      const u = q.used;
      expect(u).toBe(73.0625);
      const at = (lim: number) => {
        const b = createBlameBudget(lim);
        const z = blameRestorePair(x.level, x.plan, x.sim, { drop: [c.drop], put: [] }, c.lost.roleId, c.lost.beat, { budget: b, untilBeat: x.Fp, tails: false })!;
        return { edit: z.pair ? JSON.stringify(z.pair.edit) : null, resEx: z.pair?.residualExhausted ?? null, ex: z.exhausted, used: b.used };
      };
      expect(at(u)).toEqual({ edit: JSON.stringify(p.edit), resEx: false, ex: false, used: u });
      expect(at(96)).toEqual(at(96));
      expect(at(u - 0.125)).toMatchObject({ edit: JSON.stringify(p.edit), resEx: true });
      expect(at(65.5)).toMatchObject({ edit: null, ex: true });
    });
  }

  it('null·잃지 않음: 원래 실패하던 교대 · 빼기 둘 · 넣기 · 계획 항목이 아닌 빼기 · 교대 박 뒤 빼기는 null, 교대를 잃지 않는 빼기는 lost = false(묶음을 찾지 않음)', () => {
    const c = RESTORE_CASES[0]!;
    const x = run(c.items);
    const call = (base: { drop: Array<{ beat: number; actor: string }>; put: Array<{ beat: number; actor: string; action: Action }> }, role = 'wing', H = 39) =>
      blameRestorePair(x.level, x.plan, x.sim, base, role, H, { budget: createBlameBudget(96), untilBeat: x.Fp, tails: false });
    expect(call({ drop: [c.drop], put: [] }, 'wing', 38)).toBeNull(); // 38박엔 날개 교대 판정이 없음
    expect(call({ drop: [c.drop, { beat: 7, actor: 'maknae' }], put: [] })).toBeNull();
    expect(call({ drop: [], put: [{ beat: 6, actor: 'mat', action: { type: 'start', wheel: 'wingWheel' } }] })).toBeNull();
    expect(call({ drop: [{ beat: 6, actor: 'mat' }], put: [] })).toBeNull(); // 6박 맏이 항목 없음
    expect(call({ drop: [{ beat: 40, actor: 'mat' }], put: [] })).toBeNull();
    // 꼬리 교대를 잃지 않는 빼기(7박 막내 날개 바퀴 가동 — 꼬리 장치와 무관): 19박 꼬리 교대는 그대로 → lost false
    const nl = call({ drop: [{ beat: 7, actor: 'maknae' }], put: [] }, 'tail', 19)!;
    expect(hoAt(simulate(x.level, applyPlanEdit(x.plan, { drop: [{ beat: 7, actor: 'maknae' }], put: [] })), 'tail', 19).ok).toBe(true);
    expect([nl.lost, nl.pair]).toEqual([false, null]);
  });
});
