/**
 * 13단계 계약 고정 (엔진 담당) — src/core/blame.ts(안내 전용, 판정 값·규칙 불변).
 *  - M4 계산 처방의 인사 부위 변화(bowChangeOf·tailFacts(opts.bow) — BowChange·BowScan): (a) 끝 박까지 인사 수를 계산할 수 있으면 from·to(인사 수가 다를 때만),
 *       (b) 예산이 모자라면 머리를 움직이는 작동기(headMover — 경첩)의 자세가 처음 달라지는 박(firstBeat, exact = false). 달라지지 않으면 아무것도 내지 않는다.
 *       결과는 (입력, 남은 예산)의 결정적 함수 — 모듈 캐시(시간만)와 무관.
 *  - M6 말뭉치에 나오지 않은 꼴을 실제 레벨에서 일부러 만든 계획: 딸린 거부 3·4개(외 N개(이상)), L2 origOk = false(고칠 길이 막힘), K5 바꿔도 거부·교대 잃음,
 *       잔여 예고 freshFailure 가 역할 큐 다시 어긋남보다 이른 경우.
 * 기대값 근거: tests/fixtures/blamePlans.ts M4_CASES·M6_* 의 why(규칙 손 셈). 엔진이 낸 편집은 처음부터 simulate 해 독립으로 확인한다.
 */
import { describe, expect, it } from 'vitest';
import {
  applyPlanEdit,
  blameHandover,
  blameRoleCue,
  bowChangeOf,
  createBlameBudget,
  probeWheelStart,
  signalLinkOf,
  simulate,
  tailFacts,
  type BlameSim,
  type LevelData,
  type Plan,
  type PlanEditSpec,
  type SimResult,
} from '../src/core/index';
import { getLevel } from '../src/levels/index';
import { SOLUTIONS, planOf, type Item } from '../src/levels/solutions';
import {
  K7P_CASES,
  K7P_MEANS_ITEMS,
  L1_YY42_ITEMS,
  M4_CASES,
  M4_R185_EXPECT,
  M6_DEP3_ITEMS,
  M6_DEP4_ITEMS,
  M6_FRESH_ITEMS,
  M6_K5_LOST_ITEMS,
  M6_K5_REJECT_ITEMS,
  M6_L2_BLOCKED_ITEMS,
  M6_L2_LOST_ITEMS,
  M6_LATCH_ACTION,
} from './fixtures/blamePlans';

interface Run {
  level: LevelData;
  plan: Plan;
  r: SimResult;
  st: SimResult;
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
  return { level, plan, r, st, Fp, sim: { states: st.states, reports: r.reports.slice(0, Fp) } };
}
const tally = (r: SimResult): [number, number] => [r.outcome.bowCount, r.outcome.earlyBows];
const act = (r: SimResult, n: number, actor: string) => r.reports[n - 1]!.actions.find((a) => a.actorId === actor && !a.auto)!;
const okAt = (r: SimResult, roleId: string, n: number) => r.reports[n - 1]!.handovers.some((h) => h.roleId === roleId && h.ok);
/** (박, 배우) 항목을 다른 행동으로 바꾼 편집 */
const replaceAt = (beat: number, actor: string, action: Item[2]): PlanEditSpec => ({ drop: [{ beat, actor }], put: [{ beat, actor, action }] });

// ───────────── M4 ─────────────

describe('M4 (a) 정확 계산: 첫 고칠 것이 인사 수를 바꾸면 from·to 로 밝힌다 — 처음부터 simulate 와 같음', () => {
  for (const c of M4_CASES) {
    it(`${c.id}: ${c.title}`, () => {
      const x = run(c.items);
      // 엔진의 첫 고칠 것(턱 8박 교대) = 고정물 편집
      const h = blameHandover(x.level, x.plan, x.sim, 'jaw', 8, { budget: createBlameBudget(64), tails: false });
      expect(h?.edit).toEqual(c.edit);
      const bc = bowChangeOf(x.level, x.plan, x.sim, c.edit);
      expect(bc.exact).toBe(true);
      expect(bc.cut).toBe(false);
      expect(bc.change).toEqual({ firstBeat: c.expect!.firstBeat, exact: true, from: { inWindow: c.expect!.from[0], early: c.expect!.from[1] }, to: { inWindow: c.expect!.to[0], early: c.expect!.to[1] } });
      // 독립 확인: 원래·편집 계획을 처음부터 판정
      expect(tally(x.r)).toEqual(c.expect!.from);
      expect(tally(simulate(x.level, applyPlanEdit(x.plan, c.edit)))).toEqual(c.expect!.to);
    });
  }

  it('R185: 경첩은 그대로(firstBeat null)인데 편집이 새로 받아들인 33박 큰 우산이 머리 창을 가려 인사 1 → 0 — 정확 계산으로 밝힘', () => {
    const k = K7P_CASES.find((c) => c.id === 'R185')!;
    const x = run(k.items);
    const h = blameHandover(x.level, x.plan, x.sim, 'wing', 31, { budget: createBlameBudget(64), tails: false })!;
    expect(h.edit).toEqual({ drop: [{ beat: 24, actor: 'mat' }], put: [] });
    const bc = bowChangeOf(x.level, x.plan, x.sim, h.edit!);
    expect(bc.change).toEqual({ firstBeat: M4_R185_EXPECT.firstBeat, exact: true, from: { inWindow: 1, early: 0 }, to: { inWindow: 0, early: 0 } });
    expect(tally(simulate(x.level, applyPlanEdit(x.plan, h.edit!)))).toEqual(M4_R185_EXPECT.to);
  });

  it('인사 부위를 건드리지 않는 처방은 꼬리 없음: YY42(빨래집게만 바뀜)·Q29(턱 부채 설치) — 정확 계산으로 null', () => {
    for (const items of [L1_YY42_ITEMS, K7P_MEANS_ITEMS]) {
      const x = run(items);
      const h = blameHandover(x.level, x.plan, x.sim, 'jaw', 8, { budget: createBlameBudget(64), tails: false })!;
      const bc = bowChangeOf(x.level, x.plan, x.sim, h.edit!);
      expect(bc).toEqual({ change: null, cut: false, exact: true });
      expect(tally(simulate(x.level, applyPlanEdit(x.plan, h.edit!)))).toEqual(tally(x.r));
    }
  });

  it('인사 레벨이 아니면(리허설) 늘 null·exact', () => {
    const s = SOLUTIONS.find((v) => v.levelId === 'rehearsal1')!;
    const level = getLevel('rehearsal1');
    const st = simulate(level, s.plan, { judge: false });
    const e: PlanEditSpec = { drop: [{ beat: s.plan.entries[0]!.beat, actor: s.plan.entries[0]!.actor }], put: [] };
    expect(bowChangeOf(level, s.plan, { states: st.states, reports: [] }, e)).toEqual({ change: null, cut: false, exact: true });
  });
});

describe('M4 (b) 예산이 모자라면: 머리를 움직이는 작동기의 첫 차이만(exact = false), 없으면 아무것도 단정하지 않음', () => {
  it('Y117: 예산 4 → {firstBeat 10, exact false}(경첩 첫 발화 박) — 정확 계산과 같은 firstBeat', () => {
    const c = M4_CASES.find((v) => v.id === 'Y117')!;
    const x = run(c.items);
    const b = createBlameBudget(4);
    const bc = bowChangeOf(x.level, x.plan, x.sim, c.edit, { budget: b });
    expect(bc).toEqual({ change: { firstBeat: 10, exact: false }, cut: false, exact: false });
    expect(b.used).toBeLessThanOrEqual(4);
    expect(b.exhausted).toBe(true);
  });

  it('YY42·Q29: 어떤 예산에서도 인사 부위 변화를 내지 않음(소음 없음) — 모자라면 cut 또는 쓸 것 없음', () => {
    for (const items of [L1_YY42_ITEMS, K7P_MEANS_ITEMS]) {
      const x = run(items);
      const h = blameHandover(x.level, x.plan, x.sim, 'jaw', 8, { budget: createBlameBudget(64), tails: false })!;
      const full = createBlameBudget(Infinity);
      bowChangeOf(x.level, x.plan, x.sim, h.edit!, { budget: full });
      const seen = new Set<string>();
      for (let lim = 0; lim <= full.used + 0.5; lim += 0.25) {
        const bc = bowChangeOf(x.level, x.plan, x.sim, h.edit!, { budget: createBlameBudget(lim) });
        expect(bc.change).toBeNull();
        seen.add(`${bc.cut}|${bc.exact}`);
      }
      // 짧은 예산 = cut(편집 구간 비교도 못 끝냄), 그 사이 = 구간은 끝냈지만 정확 계산 전(쓸 것 없음), 충분 = 정확
      expect([...seen].sort()).toEqual(['false|false', 'false|true', 'true|false']);
    }
  });

  it('R185: 예산이 모자라면 경첩이 그대로라 (b) 로는 쓸 것이 없음(cut 또는 null) — 정확 계산이 될 때만 밝힘', () => {
    const k = K7P_CASES.find((c) => c.id === 'R185')!;
    const x = run(k.items);
    const e: PlanEditSpec = { drop: [{ beat: 24, actor: 'mat' }], put: [] };
    for (const lim of [0, 1, 2, 4]) expect(bowChangeOf(x.level, x.plan, x.sim, e, { budget: createBlameBudget(lim) }).change).toBeNull();
  });
});

describe('M4 결정성·꼬리 자리', () => {
  it('같은 입력·같은 남은 예산이면 같은 결과·같은 쓴 양(첫 호출 = 캐시가 찬 뒤 호출, 다른 계획을 사이에 둬도)', () => {
    const c = M4_CASES[0]!;
    const x = run(c.items);
    const y = run(M4_CASES[1]!.items);
    const once = (lim: number, used = 0) => {
      const b = { limit: lim, used, exhausted: false };
      return { r: bowChangeOf(x.level, x.plan, x.sim, c.edit, { budget: b }), used: b.used, ex: b.exhausted };
    };
    for (const [lim, used] of [[64, 0], [64, 58], [12, 3], [7, 0]] as const) {
      const a = once(lim, used);
      bowChangeOf(y.level, y.plan, y.sim, M4_CASES[1]!.edit); // 다른 계획 — 캐시를 바꿈
      const b = once(lim, used);
      expect(b).toEqual(a);
      // 새 구조 진행 객체(같은 값 — 캐시 열쇠가 다름)도 같음
      const st2 = simulate(x.level, x.plan, { judge: false });
      const bb = { limit: lim, used, exhausted: false };
      expect(bowChangeOf(x.level, x.plan, { states: st2.states, reports: x.sim.reports }, c.edit, { budget: bb })).toEqual(a.r);
      expect(bb.used).toBe(a.used);
    }
  });

  it('tailFacts(opts.bow = true) 는 꼬리 뒤 같은 계산(bowChange·bowCut·bowExact), 기본(opts.bow 없음)은 계산하지 않음', () => {
    const c = M4_CASES[0]!;
    const x = run(c.items);
    const tf = tailFacts(x.level, x.plan, x.sim, c.edit, 8, { bow: true });
    const bc = bowChangeOf(x.level, x.plan, x.sim, c.edit);
    expect(tf.bowChange).toEqual(bc.change);
    expect(tf.bowCut).toBe(bc.cut);
    expect(tf.bowExact).toBe(bc.exact);
    expect('bowChange' in tailFacts(x.level, x.plan, x.sim, c.edit, 8)).toBe(false);
  });

  it('판정 보고서가 없는(구조 진행만) 입력도 같은 결과 — 분류를 직접 계산(머리 창 래스터 = judge 인사 분류)', () => {
    for (const c of M4_CASES) {
      const x = run(c.items);
      const a = bowChangeOf(x.level, x.plan, x.sim, c.edit);
      const b = bowChangeOf(x.level, x.plan, { states: x.sim.states, reports: [] }, c.edit);
      const full = bowChangeOf(x.level, x.plan, { states: x.sim.states, reports: x.r.reports }, c.edit);
      expect(b.change).toEqual(a.change);
      expect(full.change).toEqual(a.change);
    }
  });
});

// ───────────── M6 ─────────────

describe('M6 (1) 딸린 거부 3·4개 — 부작용 꼬리 "외 N개(이상)"·"(그러면 …도 대상이 없어 거부됨)"', () => {
  for (const [name, items, beats] of [
    ['DEP3', M6_DEP3_ITEMS, [32, 33, 36]],
    ['DEP4', M6_DEP4_ITEMS, [32, 33, 36, 37]],
  ] as const) {
    it(`${name}: 날개 큐 지목 = 28박 설치 빼기 → ${beats.join('·')}박 날개 부채 옮기기 NO_SUCH_ACTUATOR(dep)`, () => {
      const x = run(items as Item[]);
      expect(x.r.outcome.failures[0]).toMatchObject({ beat: 46, reason: 'POST_EXIT_CUE', roleId: 'wing' });
      const b = blameRoleCue(x.level, x.plan, x.sim, 'wing', { budget: createBlameBudget(64), untilBeat: x.Fp })!;
      expect(b.failBeat).toBe(42);
      expect(b.edit).toEqual({ drop: [{ beat: 28, actor: 'mat' }], put: [] });
      expect(b.newlyRejected!.map((y) => [y.beat, y.actor, y.action.type, y.reason, y.dep])).toEqual(beats.map((n) => [n, 'mat', 'shift', 'NO_SUCH_ACTUATOR', true]));
      // 엔진 목록 한도(4): DEP4 는 한도에 닿음(UI '외 N개 이상')
      expect(b.newlyRejected!.length).toBe(beats.length);
      // 독립 확인: 편집을 처음부터
      const r2 = simulate(x.level, applyPlanEdit(x.plan, b.edit!));
      for (const n of beats) expect(act(r2, n, 'mat')).toMatchObject({ ok: false, reason: 'NO_SUCH_ACTUATOR' });
      for (const n of beats) expect(act(x.r, n, 'mat').ok).toBe(true);
      expect(r2.outcome.success).toBe(true);
    });
  }
});

describe('M6 (2) L2 breaks.origOk — "…교대를 잃음" 과 "…교대를 고칠 길이 막힘"', () => {
  for (const [name, items, origOk] of [
    ['LOST', M6_L2_LOST_ITEMS, true],
    ['BLOCKED', M6_L2_BLOCKED_ITEMS, false],
  ] as const) {
    it(`${name}: 멈춘 날개 바퀴 처방의 retune(5박 4·0 + 7박 막내 가동)이 39박 날개 교대의 길을 건드려 버려짐 — origOk ${origOk}`, () => {
      const x = run(items as Item[]);
      expect(okAt(x.r, 'jaw', 8)).toBe(false);
      const p = probeWheelStart(x.level, x.plan, x.sim, 'jaw', 8, 'wingWheel', { budget: createBlameBudget(64), tails: false })!;
      expect(p.start).toBeNull();
      const rj = p.rejected!.find((y) => y.kind === 'retune')!;
      expect(rj).toMatchObject({ start: { beat: 7, actor: 'maknae' }, retune: { beat: 5, actor: 'mat', period: 4, phase: 0 }, why: 'breaks', breaks: { roleId: 'wing', beat: 39, origOk } });
      // 독립 확인: 그 편집을 처음부터 — 8박 턱 교대는 되지만 39박 날개 교대는 실패, 원래 39박은 origOk
      const e: PlanEditSpec = {
        drop: [{ beat: 5, actor: 'mat' }],
        put: [
          { beat: 5, actor: 'mat', action: { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 } },
          { beat: 7, actor: 'maknae', action: { type: 'start', wheel: 'wingWheel' } },
        ],
      };
      const r2 = simulate(x.level, applyPlanEdit(x.plan, e));
      expect(okAt(r2, 'jaw', 8)).toBe(true);
      expect(okAt(r2, 'wing', 39)).toBe(false);
      expect(okAt(x.r, 'wing', 39)).toBe(origOk);
    });
  }
});

describe('M6 (3) K5 인사 래치 자리 뺏김 — "바꿔도 거부됨"·"바꾸면 … 교대를 잃음"의 근거 사실', () => {
  it('REJECT: 머리 경첩 신호 = 7박 막내 하품 캠 연결, 그 항목을 래치로 바꾸면 NO_TOOL(막내 작업대에 래치 없음)', () => {
    const x = run(M6_K5_REJECT_ITEMS);
    expect(x.r.outcome.failures.map((f) => `${f.beat}${f.reason}`)).toEqual(['110BOW']);
    const sl = signalLinkOf(x.level, x.plan, { states: x.st.states, reports: x.st.reports }, 'headHinge', 105)!;
    expect(sl).toMatchObject({ kind: 'plan', beat: 7, actor: 'maknae', tool: 'jawCam' });
    const r2 = simulate(x.level, applyPlanEdit(x.plan, replaceAt(7, 'maknae', M6_LATCH_ACTION)), { judge: false });
    expect(act(r2, 7, 'maknae')).toMatchObject({ ok: false, reason: 'NO_TOOL' });
  });

  it('LOST: 머리 경첩 신호 = 9박 맏이 쌍못 연결, 래치로 바꾸면 래치는 받아들여지지만 12박 쌍못 → 꼬리 부채가 새로 받아들여져 17박 꼬리 교대를 잃음', () => {
    const x = run(M6_K5_LOST_ITEMS);
    expect(x.r.outcome.failures.map((f) => `${f.beat}${f.reason}`)).toEqual(['110BOW']);
    expect(okAt(x.r, 'tail', 17)).toBe(true);
    expect(act(x.r, 12, 'mat')).toMatchObject({ ok: false, reason: 'NO_TOOL' });
    const sl = signalLinkOf(x.level, x.plan, { states: x.st.states, reports: x.st.reports }, 'headHinge', 105)!;
    expect(sl).toMatchObject({ kind: 'plan', beat: 9, actor: 'mat', tool: 'wingNail' });
    const r2 = simulate(x.level, applyPlanEdit(x.plan, replaceAt(9, 'mat', M6_LATCH_ACTION)));
    expect(act(r2, 9, 'mat').ok).toBe(true);
    expect(act(r2, 12, 'mat').ok).toBe(true);
    expect(act(r2, 14, 'dul')).toMatchObject({ ok: false, reason: 'ACTUATOR_ALREADY_LINKED' });
    expect(okAt(r2, 'tail', 17)).toBe(false);
  });

  it("'확인하지 못함' 도달 불가의 근거: 인사 실패(BOW)는 마지막 박의 단독 실패 — K5 진행(≤ 110 × 1/32)이 패널 예산 64 를 넘지 못함", () => {
    for (const items of [M6_K5_REJECT_ITEMS, M6_K5_LOST_ITEMS, SOLUTIONS.find((s) => s.id === 'main-no-latch')!.plan.entries.map((e) => [e.beat, e.actor, e.action] as Item)]) {
      const x = run(items);
      const last = x.r.reports[x.level.totalBeats - 1]!;
      expect(last.failures.map((f) => f.reason)).toEqual(['BOW']);
      expect(x.r.outcome.failures[0]!.beat).toBe(x.level.totalBeats);
    }
  });
});

describe('M6 (4) 잔여 예고 freshFailure — 지목 반사실이 다른 역할의 새 실패를 패널 박 앞으로 당김', () => {
  it('FRESH: 날개 큐 지목 = 32박 옮길 칸을 1레일·4열로(28박 빼기는 29박 큰 우산을 새로 받아들여 강등) → freshFailure 45박 꼬리 POST_EXIT_CUE, residual 없음', () => {
    const x = run(M6_FRESH_ITEMS);
    expect(x.r.outcome.failures[0]).toMatchObject({ beat: 46, reason: 'POST_EXIT_CUE', roleId: 'wing' });
    expect(act(x.r, 29, 'mat')).toMatchObject({ ok: false, reason: 'CELL_HAS_DEVICE' });
    const b = blameRoleCue(x.level, x.plan, x.sim, 'wing', { budget: createBlameBudget(64), untilBeat: x.Fp })!;
    expect(b.failBeat).toBe(42);
    expect(b.edit).toEqual({ drop: [], put: [{ beat: 32, actor: 'mat', action: { type: 'shift', actuator: 'wingFan', cell: { r: 0, c: 3 } } }] });
    expect(b.freshFailure).toEqual({ beat: 45, reason: 'POST_EXIT_CUE', roleId: 'tail' });
    expect(b.residual).toBeNull();
    // 독립 확인
    const r2 = simulate(x.level, applyPlanEdit(x.plan, b.edit!));
    expect(r2.outcome.failures[0]).toMatchObject({ beat: 45, reason: 'POST_EXIT_CUE', roleId: 'tail' });
    for (const n of [42, 46]) expect(r2.reports[n - 1]!.cueChecks.filter((c) => c.roleId === 'wing').every((c) => c.ok)).toBe(true);
    // 빼기(28)는 29박 큰 우산을 새로 받아들임(목표 42 이하) — 강등된 까닭
    const r3 = simulate(x.level, applyPlanEdit(x.plan, { drop: [{ beat: 28, actor: 'mat' }], put: [] }));
    expect(act(r3, 29, 'mat').ok).toBe(true);
  });
});
