/**
 * 11단계 계약 고정 (엔진 담당) — src/core/blame.ts(안내 전용, 판정 값·규칙 불변).
 *  - K3 대기 역할 후보 장치 보호: handoverGuard (b) 가 원래 실패하던 대기 교대의 '길'(G 장치 · 그 역할 자신의 후보 장치 O · 그 역할 바퀴 W)을 건드리는 편집에 그 교대 성립을
 *       요구한다. O = 그 역할 배우가 신호를 걸려 한(거부 포함) 후보 장치, 없으면 그 배우가 설치·옮긴 후보 장치. 다른 역할이 주인인 장치(처음 작업대)는 그 역할 몫.
 *       J4 동반 꼬리 유효성: opts.coFixes(동반 실패의 원래 처방)를 주면 coFailures 마다 stillFixable(coFixHolds — 함께 적용해도 그 처방의 목표가 이뤄지나).
 *  - K4 공유 바퀴 박자 편집 금지: W(R') = 그 역할 배우가 처음 맞춘 바퀴 ∪ 그 역할 장치에 신호를 건 바퀴 — 그 박자(조정·가동·정지)를 바꾸는 편집은 R' 교대도 성립시킬 때만.
 *       probeWheelStart.foreignRoles·linkFirst(그 역할 자신의 연결이 다른 역할 바퀴에 걸림 → 연결 바퀴 바꾸기 먼저).
 *  - K6 probeExitMove: 교대를 마친(역할 없는) 배우의 막차 놓침 — 이동 항목 옮기기(당기기 먼저)·거부된 이동의 경로 바꾸기·빠진 이동 넣기, J1 (i)~(iv).
 *  - K7 부작용 처방: 편집 밖 항목 중 원래 받아들여지다 목표 박 이하에서 새로 거부된 행동(newlyRejected — 퇴장·잠금·효과 없는 행동의 거부 제외)이 있는 고쳐짐은
 *       다른 고쳐짐이 없을 때만 고르고 결과에 밝힌다. O-47: 창 밖으로 옮긴 옮기기 빼기 후보(3b).
 *  - K2(엔진 몫): 예산 48·64·96 에서 결정적이고 쓴 양이 한도 안(+ 확인용 작은 계산 4 이하).
 *  - 11단계 보완 K7′(K7 의 짝 — 처방 따라하기 R185): 편집 밖 장치 행동 중 목표 박 뒤에 원래 거부되다 받아들여지는 것(newlyAccepted)을 결과에 밝힌다
 *       (고르는 순서는 그대로 — 목표 뒤라 수단이 아니라 처방이 확인하지 않은 박까지 무대를 바꾸는 결과). 목표 박 이하의 새 받아들여짐은 수단이라 세지 않는다.
 * 기대값 근거: tests/fixtures/blamePlans.ts K3_CASES·K4_CASES·K6_CASES·WHY_K7 의 why(규칙 손 셈). 엔진이 낸 편집은 처음부터 simulate 해 독립으로 확인한다.
 */
import { describe, expect, it } from 'vitest';
import {
  applyPlanEdit,
  blameHandover,
  blameRoleCue,
  blameSuspicion,
  coFixHolds,
  createBlameBudget,
  exitMoveCoFix,
  handoverCandidateEdit,
  handoverCoFix,
  newlyAcceptedBy,
  probeExitMove,
  probeWheelStart,
  roleCueCoFix,
  setAction,
  simulate,
  suspicionCoFix,
  type Action,
  type BlameSim,
  type CoFix,
  type LevelData,
  type NewAccept,
  type Plan,
  type PlanEditSpec,
  type SimResult,
} from '../src/core/index';
import { getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, MAIN_B_ITEMS, editItems, type Item } from '../src/levels/solutions';
import { K3_CASES, K4_CASES, K6_CASES, K7_O47_ITEMS, K7_X46_ITEMS, K7P_CASES, K7P_MEANS_ITEMS, VALUE10_CASES, J2_CASES, WHEELSRC10_CASES, blamePlan, solItems } from './fixtures/blamePlans';

interface Run {
  level: LevelData;
  plan: Plan;
  r: SimResult;
  st: SimResult;
  Fp: number;
  sim: BlameSim;
}
const runs = new Map<string, Run>();
function run(key: string, levelId: string, items: Item[]): Run {
  let v = runs.get(key);
  if (!v) {
    const level = getLevel(levelId);
    const plan = blamePlan(items, levelId);
    const r = simulate(level, plan);
    const st = simulate(level, plan, { judge: false });
    const Fp = r.outcome.failures[0]?.beat ?? level.totalBeats;
    runs.set(key, (v = { level, plan, r, st, Fp, sim: { states: st.states, reports: r.reports.slice(0, Fp) } }));
  }
  return v;
}
const okMap = (r: SimResult) => {
  const m = new Map<string, number>();
  for (const rep of r.reports) for (const h of rep.handovers) if (h.ok && !m.has(h.roleId)) m.set(h.roleId, rep.beat);
  return m;
};
const okAt = (r: SimResult, roleId: string, beat: number) => {
  const h = okMap(r).get(roleId);
  return h !== undefined && h <= beat;
};
/** 원래 실패한 교대 시도 박(그 역할의 첫 실패 판정) */
const failedHandover = (r: SimResult, roleId: string) => r.reports.find((x) => x.handovers.some((h) => h.roleId === roleId && !h.ok))?.beat ?? null;
/** 편집을 처음부터 적용 */
const applied = (x: Run, ...edits: PlanEditSpec[]) => simulate(x.level, edits.reduce((p, e) => applyPlanEdit(p, e), x.plan));
/** (ii) 편집 첫 박 뒤 원래 성공하던 교대 잃음 */
const lost = (x: Run, r2: SimResult, e: PlanEditSpec) => {
  const b = Math.min(...e.drop.map((d) => d.beat), ...e.put.map((p) => p.beat));
  const now = okMap(r2);
  return [...okMap(x.r)].filter(([role, h]) => h > b && h <= x.Fp && !((now.get(role) ?? Infinity) <= h)).map(([role, h]) => `${role}@${h}`);
};
/** [K7] 편집 밖 항목 중 원래 받아들여지다 upto 박 이하에서 새로 거부된 행동(퇴장·잠금·효과 없는 가동/정지 제외) */
const newRejects = (x: Run, r2: SimResult, e: PlanEditSpec, upto: number) => {
  const out: string[] = [];
  for (let n = 1; n <= upto; n++) {
    for (const a of r2.reports[n - 1]?.actions ?? []) {
      if (a.auto || a.ok || a.reason === 'EXITED' || a.reason === 'LOCKED') continue;
      if (e.drop.some((d) => d.beat === n && d.actor === a.actorId) || e.put.some((p) => p.beat === n && p.actor === a.actorId)) continue;
      const o = x.r.reports[n - 1]?.actions.find((y) => y.actorId === a.actorId && !y.auto);
      if (o?.ok) out.push(`${n}${a.actorId}:${a.action.type}:${a.reason}`);
    }
  }
  return out;
};

/** [K7′] 편집 밖 장치 행동 중 목표 박 뒤(goal < 박)에 원래 거부되다 편집 뒤 받아들여지는 것(효과 없는 조정·가동·정지 제외) — 처음부터 simulate 한 결과로 독립 계산 */
const DEV = new Set(['stop', 'start', 'tune', 'shift', 'install', 'attach']);
const newAccepts = (x: Run, r2: SimResult, e: PlanEditSpec, goal: number) => {
  const out: string[] = [];
  const b = Math.min(...e.drop.map((d) => d.beat), ...e.put.map((p) => p.beat));
  for (let n = Math.max(goal + 1, b); n <= r2.reports.length; n++) {
    for (const a of r2.reports[n - 1]?.actions ?? []) {
      if (a.auto || !a.ok || !DEV.has(a.action.type)) continue;
      if (e.drop.some((d) => d.beat === n && d.actor === a.actorId) || e.put.some((p) => p.beat === n && p.actor === a.actorId)) continue;
      const o = x.r.reports[n - 1]?.actions.find((y) => y.actorId === a.actorId && !y.auto);
      if (!o || o.ok) continue;
      const pre = r2.states[n - 1]!;
      const act = a.action;
      const w = act.type === 'tune' || act.type === 'start' || act.type === 'stop' ? pre.wheels[act.wheel] : undefined;
      if ((act.type === 'tune' && w && w.period === act.period && w.phase === act.phase) || (act.type === 'start' && w?.running) || (act.type === 'stop' && w && !w.running)) continue;
      out.push(`${n}${a.actorId}:${act.type}:${o.reason}`);
    }
  }
  return out;
};
/** [K7′] 목표 뒤 새 받아들여짐만(12단계 [L1] (a) 목표 박 이하 길 밖의 것(beforeGoal)은 rules12 가 따로 본다) */
const naKeys = (na: readonly NewAccept[] | undefined) => (na ?? []).filter((a) => !a.beforeGoal).map((a) => `${a.beat}${a.actor}:${a.action.type}:${a.origReason}`);

// ───────────── K3 ─────────────

describe('K3 대기 역할 후보 장치 보호 · 동반 꼬리 유효성(stillFixable)', () => {
  for (const c of K3_CASES) {
    describe(`${c.id} — ${c.title}`, () => {
      const x = () => run(c.id, c.levelId, c.items);
      const coOf = (xx: Run): CoFix => {
        if (c.coFix === 'handover') {
          const role = xx.level.actors.find((a) => a.id === c.co.actorId)!.roleId!;
          const T = failedHandover(xx.r, role)!;
          return handoverCoFix(blameHandover(xx.level, xx.plan, xx.sim, role, T, { maxSims: 48 }))!;
        }
        return roleCueCoFix(blameRoleCue(xx.level, xx.plan, xx.sim, c.co.roleId!))!;
      };

      it('원래 판정 사실(처음부터 simulate): 패널 박·사유·동반 실패', () => {
        const xx = x();
        expect(xx.Fp).toBe(c.panel.beat);
        const fl = xx.r.reports[xx.Fp - 1]!.failures;
        expect(fl.map((f) => f.reason).sort()).toEqual([...c.panel.reasons].sort());
        expect(fl.some((f) => f.reason === c.co.reason && (f.actorId ?? null) === (c.co.actorId ?? null) && (f.roleId ?? null) === (c.co.roleId ?? null))).toBe(true);
      });

      if (c.forbiddenDrop) {
        const [fb, fa] = c.forbiddenDrop;
        it(`10단계 의심 지목(${fb}박 ${fa} 빼기)은 동반 실패 교대의 길을 없앰 — 독립: 그 빼기 + 원래 처방을 함께 처음부터 적용하면 그 교대가 성립하지 않음 · 11단계는 고르지 않음`, () => {
          const xx = x();
          const co = coOf(xx);
          const drop: PlanEditSpec = { drop: [{ beat: fb, actor: fa }], put: [] };
          const g = co.goal as { kind: 'handover'; roleId: string; beat: number };
          expect(okAt(applied(xx, co.edit), g.roleId, g.beat)).toBe(true); // 원래 처방은 원래 계획에서 성립
          expect(okAt(applied(xx, drop, co.edit), g.roleId, g.beat)).toBe(false); // 그 빼기 뒤에는 성립하지 않음
          expect(coFixHolds(xx.level, xx.plan, xx.sim, drop, co)).toBe(false);
          const sb = blameSuspicion(xx.level, xx.plan, xx.sim, c.panel.beat)!;
          expect(sb.edit).not.toEqual(drop);
          // 그 후보는 교대 보존 검사(K3)에 걸려 breaks = 그 교대
          const cand = sb.candidates.find((k) => k.beat === fb && k.actor === fa && !k.change && !k.inserted);
          expect(cand?.breaks).toEqual({ roleId: g.roleId, beat: g.beat, origOk: false }); // 12단계 [L2] (b): 원래 실패하던 교대 — 고칠 길이 막힘
        });
      }

      it(`의심 지목의 동반 실패 stillFixable = ${c.stillFixable}(opts.coFixes) · coFixHolds 와 같음 · 독립 확인`, () => {
        const xx = x();
        const co = coOf(xx);
        const sb = blameSuspicion(xx.level, xx.plan, xx.sim, c.panel.beat, { coFixes: [co] })!;
        expect(sb.culprit).not.toBeNull();
        const cf = sb.coFailures.find((f) => f.reason === c.co.reason && (f.actorId ?? null) === (c.co.actorId ?? null) && (f.roleId ?? null) === (c.co.roleId ?? null));
        expect(cf?.stillFixable).toBe(c.stillFixable);
        expect(coFixHolds(xx.level, xx.plan, xx.sim, sb.edit!, co)).toBe(c.stillFixable);
        // coFixes 를 넘기지 않으면 지목·동반 실패는 같고 stillFixable 만 없음
        const plain = blameSuspicion(xx.level, xx.plan, xx.sim, c.panel.beat)!;
        expect(plain.edit).toEqual(sb.edit);
        expect(plain.coFailures.map(({ stillFixable: _s, ...f }) => f)).toEqual(sb.coFailures.map(({ stillFixable: _s, ...f }) => f));
        expect(plain.coFailures.every((f) => f.stillFixable === undefined)).toBe(true);
        // 독립: 두 편집이 같은 (박, 배우)를 다르게 고치면 그대로 따를 수 없음(false), 아니면 함께 처음부터 적용해 원래 처방의 목표
        const keys = (e: PlanEditSpec) => new Map([...e.drop.map((d) => [`${d.beat}|${d.actor}`, 'drop'] as const), ...e.put.map((p) => [`${p.beat}|${p.actor}`, JSON.stringify(p.action)] as const)]);
        const A = keys(sb.edit!);
        const clash = [...keys(co.edit)].some(([k, v]) => A.has(k) && A.get(k) !== v);
        if (clash) expect(c.stillFixable).toBe(false);
        else {
          const both = applied(xx, sb.edit!, co.edit);
          const g = co.goal;
          if (g.kind === 'handover') expect(okAt(both, g.roleId, g.beat)).toBe(c.stillFixable);
          if (g.kind === 'roleCue')
            expect(both.reports.slice(0, g.beat).some((rep) => rep.cueChecks.some((cc) => cc.roleId === g.roleId && !cc.ok))).toBe(!c.stillFixable);
        }
        // 의심 지목 자체: 처음부터 적용하면 패널 박 의심 < 한도 · 교대 잃음 0
        const r2 = applied(xx, sb.edit!);
        expect(r2.reports[c.panel.beat - 1]!.suspicionAfter).toBeLessThan(xx.level.suspicionLimit);
        expect(lost(xx, r2, sb.edit!)).toEqual([]);
      });
    });
  }

  it('coFixHolds: 같은 (박, 배우)를 다르게 고치면 false · 예산이 모자라면 null · 같은 편집이면 원래 처방 그대로', () => {
    const c = K3_CASES.find((k) => k.id === 'Q8')!;
    const xx = run(c.id, c.levelId, c.items);
    const role = 'tail';
    const co = handoverCoFix(blameHandover(xx.level, xx.plan, xx.sim, role, failedHandover(xx.r, role)!, { maxSims: 48 }))!;
    const p0 = co.edit.put[0]!;
    // 원래 처방이 넣는 자리(12박 둘째)에 다른 행동 → false
    expect(coFixHolds(xx.level, xx.plan, xx.sim, { drop: [], put: [{ beat: p0.beat, actor: p0.actor, action: { type: 'wait' } }] }, co)).toBe(false);
    expect(coFixHolds(xx.level, xx.plan, xx.sim, co.edit, co)).toBe(true);
    expect(coFixHolds(xx.level, xx.plan, xx.sim, co.edit, co, { budget: createBlameBudget(0.1) })).toBeNull();
  });
});

// ───────────── K4 ─────────────

describe('K4 공유 바퀴 박자 편집 금지 · 연결 바퀴 바꾸기 우선', () => {
  for (const c of K4_CASES) {
    describe(`${c.id} — ${c.title}`, () => {
      const lv = 'main';
      const base = c.id === 'Q53' || c.id === 'Y220' ? MAIN_A_ITEMS : MAIN_B_ITEMS;
      const x = () => run(c.id, lv, c.items);

      it('원래 판정 사실: 8박 턱 교대 실패 · 날개 교대 원래 실패 · 8박 시작에 날개 바퀴 멈춤', () => {
        const xx = x();
        expect(xx.r.outcome.failures[0]).toMatchObject({ beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' });
        expect(okAt(xx.r, 'jaw', 20)).toBe(false);
        expect(okAt(xx.r, 'wing', 45)).toBe(false);
        expect(failedHandover(xx.r, 'wing')).toBe(c.wing);
        expect(xx.st.states[7]!.wheels.wingWheel!.running).toBe(false);
      });

      it('독립: 10단계 retune(5박 맏이 날개 조정 위상 0 + 7박 막내 날개 바퀴 가동)을 따르면 맏이의 다른 실수를 해법대로 되돌려도 날개 교대 실패 — 연결 바퀴 바꾸기면 날개 교대 성공', () => {
        const xx = x();
        const tune5 = xx.plan.entries.find((e) => e.beat === 5 && e.actor === 'mat')!.action as Extract<Action, { type: 'tune' }>;
        const retune: PlanEditSpec = { drop: [], put: [{ beat: 5, actor: 'mat', action: { ...tune5, phase: 0 } }, { beat: 7, actor: 'maknae', action: { type: 'start', wheel: 'wingWheel' } }] };
        expect(okAt(applied(xx, retune), 'jaw', 8)).toBe(true); // (i) 은 성립
        // 맏이 항목을 해법대로(5박 조정만 retune 값으로 둠)
        const restore = (keep5: boolean): PlanEditSpec => ({
          drop: xx.plan.entries.filter((e) => e.actor === 'mat' && !base.some(([b, a]) => b === e.beat && a === 'mat')).map((e) => ({ beat: e.beat, actor: 'mat' })),
          put: base.filter(([b, a]) => a === 'mat' && !(keep5 && b === 5)).map(([beat, actor, action]) => ({ beat, actor, action })),
        });
        expect(okAt(applied(xx, retune, restore(true)), 'wing', c.wing)).toBe(false);
        const link: PlanEditSpec = { drop: [], put: [{ beat: c.link.beat, actor: 'maknae', action: { type: 'attach', tool: c.link.tool, source: 'jawWheel', actuator: c.link.actuator } }] };
        const fixed = applied(xx, link, restore(false));
        expect(okAt(fixed, 'jaw', 8)).toBe(true);
        expect(okAt(fixed, 'wing', c.wing)).toBe(true);
      });

      it('probeWheelStart: start·retune 없음 · 걸린 시험은 모두 날개 교대 breaks · foreignRoles = [wing] · linkFirst', () => {
        const xx = x();
        const p = probeWheelStart(xx.level, xx.plan, xx.sim, 'jaw', 8, 'wingWheel')!;
        expect(p.start).toBeNull();
        expect(p.retune).toBeNull();
        expect(p.check).toBeNull();
        expect(p.edit).toBeNull();
        expect(p.rejected.length).toBeGreaterThan(0);
        for (const r of p.rejected) expect(r).toMatchObject({ why: 'breaks', breaks: { roleId: 'wing', beat: c.wing } });
        expect(p.foreignRoles).toEqual(['wing']);
        expect(p.linkFirst).toBe(true);
      });

      it('blameHandover: 의심스러운 연결의 동력원만 턱 바퀴로(무리 device) · 처음부터 적용해 8박 턱 교대·교대 잃음 0·새 거부 0', () => {
        const xx = x();
        const hb = blameHandover(xx.level, xx.plan, xx.sim, 'jaw', 8, { maxSims: 48 })!;
        expect(hb.culprit).toMatchObject({ group: 'device', beat: c.link.beat, actor: 'maknae', removed: false, inserted: false });
        expect(hb.culprit!.change).toEqual({ kind: 'attach', tool: c.link.tool, source: 'jawWheel', actuator: c.link.actuator, changed: ['source'] });
        expect(hb.edit).toEqual(handoverCandidateEdit(hb.culprit!));
        expect(hb.newlyRejected).toEqual([]);
        const r2 = applied(xx, hb.edit!);
        expect(okAt(r2, 'jaw', 8)).toBe(true);
        expect(lost(xx, r2, hb.edit!)).toEqual([]);
        expect(newRejects(xx, r2, hb.edit!, 8)).toEqual([]);
      });
    });
  }

  it('공유가 아닌 멈춘 바퀴(B2_NOSTART 꼴: 해법 A 에서 8박 둘째 꼬리 바퀴 가동 빠뜨림)는 foreignRoles 없음·linkFirst false·가동 처방 그대로', () => {
    const xx = run('nostart', 'main', editItems(MAIN_A_ITEMS, [[8, 'dul']]));
    const p = probeWheelStart(xx.level, xx.plan, xx.sim, 'tail', 19, 'tailWheel')!;
    expect(p.foreignRoles).toEqual([]);
    expect(p.linkFirst).toBe(false);
    expect(p.start).not.toBeNull();
    expect(p.edit).toEqual({ drop: [], put: [{ beat: p.start!.beat, actor: p.start!.actor, action: { type: 'start', wheel: 'tailWheel' } }] });
    expect(okAt(applied(xx, p.edit!), 'tail', 19)).toBe(true);
  });
});

// ───────────── K6 ─────────────

describe('K6 probeExitMove — 퇴장 이동 실수의 계산 처방', () => {
  for (const c of K6_CASES) {
    describe(`${c.id} — ${c.title}`, () => {
      const x = () => run(c.id, c.levelId, c.items);

      it('원래 판정 사실: 마감 박 MISSED_BUS · 그 배우 교대는 이미 성공(마감 박 시작에 역할을 쥐지 않음)', () => {
        const xx = x();
        expect(xx.r.reports[c.deadline - 1]!.failures.some((f) => f.reason === 'MISSED_BUS' && f.actorId === c.actorId)).toBe(true);
        expect(xx.st.states[c.deadline - 1]!.actors[c.actorId]!.boundRole).toBeNull();
        const e = xx.plan.entries.find((y) => y.beat === c.expect.beat && y.actor === c.actorId);
        if (c.expect.kind !== 'insert') {
          const res = xx.r.reports[c.expect.beat - 1]?.actions.find((a) => a.actorId === c.actorId && !a.auto);
          expect(res ? (res.ok ? null : res.reason) : null).toBe(c.expect.rejectedReason);
          expect(e).toBeDefined();
        } else expect(e).toBeUndefined();
      });

      it(`처방: ${c.expect.kind} ${c.expect.beat}→${c.expect.toBeat}박 · 탑승 ${c.expect.boardBeat}박 · check 통과`, () => {
        const xx = x();
        const p = probeExitMove(xx.level, xx.plan, xx.sim, c.actorId, c.deadline)!;
        expect(p).not.toBeNull();
        expect(p.deadline).toBe(c.deadline);
        expect(p.fix).toMatchObject({ kind: c.expect.kind, beat: c.expect.beat, toBeat: c.expect.toBeat, actor: c.actorId, action: c.expect.action, boardBeat: c.expect.boardBeat, rejectedReason: c.expect.rejectedReason });
        expect(p.check).toMatchObject({ breaks: null, failure: null, raised: null, newlyRejected: [] });
        expect(p.exhausted).toBe(false);
        expect(exitMoveCoFix(p)).toEqual({ failure: { reason: 'MISSED_BUS', actorId: c.actorId }, edit: p.edit, goal: { kind: 'board', actorId: c.actorId, beat: c.deadline } });
      });

      it('독립(처음부터 simulate): 그 배우 마감 이하 탑승 · 마감 박까지 새 실패 없음 · 교대 잃음 0 · 새 거부 0', () => {
        const xx = x();
        const p = probeExitMove(xx.level, xx.plan, xx.sim, c.actorId, c.deadline)!;
        const r2 = applied(xx, p.edit!);
        expect(r2.outcome.boarded[c.actorId]).toBe(true);
        expect(r2.outcome.exitBeats[c.actorId]).toBe(c.expect.boardBeat);
        const before = r2.outcome.failures.filter((f) => f.beat < c.deadline);
        expect(before).toEqual([]);
        expect(r2.reports[c.deadline - 1]!.failures.some((f) => f.reason === 'MISSED_BUS' && f.actorId === c.actorId)).toBe(false);
        expect(lost(xx, r2, p.edit!)).toEqual([]);
        expect(newRejects(xx, r2, p.edit!, c.deadline)).toEqual([]);
      });
    });
  }

  it('마감보다 여러 박 늦은 퇴장(정각 탑승 + 35박 둘째 퇴장을 38박으로)은 마감 박부터 거꾸로 당김 → 35박 정각 탑승', () => {
    const items = editItems(solItems('main-deadline-exact'), [[35, 'dul']], [[38, 'dul', { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' }]]);
    const xx = run('late38', 'main', items);
    expect(xx.r.outcome.failures[0]).toMatchObject({ beat: 35, reason: 'MISSED_BUS', actorId: 'dul' });
    const p = probeExitMove(xx.level, xx.plan, xx.sim, 'dul', 35)!;
    expect(p.fix).toMatchObject({ kind: 'move', beat: 38, toBeat: 35, boardBeat: 35 });
    expect(applied(xx, p.edit!).outcome.success).toBe(true);
  });

  it('교대를 아직 못 한(마감 박 시작에 역할을 쥔) 배우·마감 박이 아닌 박·막차 놓침이 아닌 배우는 null(교대 처방의 몫)', () => {
    const k = K4_CASES[0]!;
    const xx = run(k.id, 'main', k.items);
    expect(probeExitMove(xx.level, xx.plan, xx.sim, 'maknae', 20)).toBeNull();
    const s7 = K6_CASES.find((c) => c.id === 'S7')!;
    const yy = run(s7.id, s7.levelId, s7.items);
    expect(probeExitMove(yy.level, yy.plan, yy.sim, 'mat', 44)).toBeNull();
    expect(probeExitMove(yy.level, yy.plan, yy.sim, 'dul', 35)).toBeNull();
  });
});

// ───────────── K7 ─────────────

describe('K7 부작용 처방 금지 — newlyRejected', () => {
  it('O-47(리허설 1 + 6박 집게를 창 밖으로 옮김): 10단계 처방(1박 옮기기를 7박으로)은 6박 옮기기를 새로 거부되게 만듦(독립) · 11단계 지목은 6박 옮기기 빼기(부작용 없음)', () => {
    const xx = run('O47', 'rehearsal1', K7_O47_ITEMS);
    expect(xx.r.outcome.failures[0]).toMatchObject({ beat: 16, reason: 'MISSED_BUS', actorId: 'maknae' });
    const shift1 = xx.plan.entries.find((e) => e.beat === 1 && e.actor === 'maknae')!.action;
    const old: PlanEditSpec = { drop: [{ beat: 1, actor: 'maknae' }], put: [{ beat: 7, actor: 'maknae', action: shift1 }] };
    const rOld = applied(xx, old);
    expect(okAt(rOld, 'jaw', 8)).toBe(true);
    expect(newRejects(xx, rOld, old, 8)).toEqual(['6maknae:shift:BAD_SHIFT']);
    const hb = blameHandover(xx.level, xx.plan, xx.sim, 'jaw', 8, { maxSims: 48 })!;
    expect(hb.culprit).toMatchObject({ group: 'outside', beat: 6, actor: 'maknae', removed: true });
    expect(hb.edit).toEqual({ drop: [{ beat: 6, actor: 'maknae' }], put: [] });
    expect(hb.newlyRejected).toEqual([]);
    const r2 = applied(xx, hb.edit!);
    expect(okAt(r2, 'jaw', 8)).toBe(true);
    expect(r2.outcome.success).toBe(true);
    expect(newRejects(xx, r2, hb.edit!, 8)).toEqual([]);
  });

  it('X46(큰 우산 설치 + 그 우산에 연결): 날개 큐 지목 = 16박 우산 설치 빼기 — 33박 연결이 대상이 없어 거부(12단계 [L5] 딸린 거부 dep — 강등 사유 아님, 밝히기만)', () => {
    const xx = run('X46', 'main', K7_X46_ITEMS);
    expect(xx.r.outcome.failures[0]).toMatchObject({ beat: 36, reason: 'POST_EXIT_CUE' });
    const br = blameRoleCue(xx.level, xx.plan, xx.sim, 'wing')!;
    expect(br.culprit).toMatchObject({ beat: 16, actor: 'mat' });
    expect(br.edit).toEqual({ drop: [{ beat: 16, actor: 'mat' }], put: [] });
    // 12단계 [L5]: 33박 연결의 대상(큰 우산)은 편집이 치운 장치 → 딸린 거부(dep). 11단계는 독립 부작용으로 보아 뒤 후보를 모두 시험한 뒤 fallback 으로 골랐다.
    expect(br.newlyRejected).toEqual([{ beat: 33, actor: 'mat', action: { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'umbrella' }, reason: 'NO_SUCH_ACTUATOR', dep: true }]);
    // 강등하지 않으므로 처음 고쳐진 후보가 곧 지목 — 뒤 후보는 시험하지 않음
    const at = br.candidates.indexOf(br.culprit!);
    expect(br.candidates.slice(at + 1).filter((k) => k.tested)).toEqual([]);
    // 독립: 빼면 F(34)까지 날개 큐 통과 · 33박 연결 거부, 33박 연결만 빼면 34박 날개 큐 실패 그대로
    const r2 = applied(xx, br.edit!);
    expect(r2.reports.slice(31, 34).some((rep) => rep.cueChecks.some((cc) => cc.roleId === 'wing' && !cc.ok))).toBe(false);
    expect(newRejects(xx, r2, br.edit!, br.failBeat)).toEqual(['33mat:attach:NO_SUCH_ACTUATOR']);
    expect(r2.states[32]!.actuators.umbrella).toBeUndefined(); // 그 박 시작에 우산이 없음(대상 없음 — 편집이 치움)
    const only33 = simulate(xx.level, setAction(xx.plan, 33, 'mat', null));
    expect(only33.reports[33]!.cueChecks.some((cc) => cc.roleId === 'wing' && !cc.ok)).toBe(true);
  });

  it('목표 뒤·퇴장 거부는 세지 않음: X105(리허설 1 7박 턱 조정 값) 지목 4·0 은 교대 성공 뒤 막내 퇴장으로 11박 조정이 거부되지만 newlyRejected 없음(10단계 기대 그대로)', () => {
    const c = VALUE10_CASES.find((k) => k.id === 'X105')!;
    const xx = run(c.id, c.levelId, c.items);
    const hb = blameHandover(xx.level, xx.plan, xx.sim, 'jaw', 8, { maxSims: 48 })!;
    expect(hb.culprit!.change).toEqual({ kind: 'tune', period: c.expect.period, phase: c.expect.phase });
    expect(hb.newlyRejected).toEqual([]);
    const r2 = applied(xx, hb.edit!);
    const late = r2.reports.flatMap((rep) => rep.actions.filter((a) => !a.ok && !a.auto).map((a) => `${rep.beat}:${a.reason}`));
    expect(late.every((s) => Number(s.split(':')[0]) > 8 || s.endsWith('EXITED'))).toBe(true);
  });

  it('효과 없는 거부는 세지 않음: 정각 탑승 + 12박 둘째 꼬리 바퀴 정지·18박 재가동 — 12박 정지를 빼면 18박 가동이 "이미 가동 중"으로 거부되지만 부작용 아님 → 지목 = 12박 정지 빼기', () => {
    const items = editItems(solItems('main-deadline-exact'), [], [
      [12, 'dul', { type: 'stop', wheel: 'tailWheel' }],
      [18, 'dul', { type: 'start', wheel: 'tailWheel' }],
    ]);
    const xx = run('U345', 'main', items);
    expect(xx.r.outcome.failures[0]).toMatchObject({ beat: 35, reason: 'MISSED_BUS', actorId: 'dul' });
    const drop12: PlanEditSpec = { drop: [{ beat: 12, actor: 'dul' }], put: [] };
    const r2 = applied(xx, drop12);
    expect(r2.reports[17]!.actions.find((a) => a.actorId === 'dul')).toMatchObject({ ok: false });
    expect(okAt(r2, 'tail', 19)).toBe(true);
    const hb = blameHandover(xx.level, xx.plan, xx.sim, 'tail', 19, { maxSims: 48 })!;
    expect(hb.edit).toEqual(drop12);
    expect(hb.newlyRejected).toEqual([]);
  });
});

// ───────────── 11단계 보완 K7′ ─────────────

describe("11단계 보완 K7′ 목표 뒤 새로 받아들여짐(newlyAccepted) — 밝히기만, 고르는 순서는 그대로", () => {
  for (const c of K7P_CASES) {
    it(`${c.id}(${c.title}): 지목 ${c.culprit.beat}박 ${c.culprit.actor} 그대로 · newlyAccepted ${c.accepted.map((a) => `${a.beat}박 ${a.type}(${a.origReason})`).join('·')} · 독립 계산과 같음`, () => {
      const x = run(`K7P-${c.id}`, c.levelId, c.items);
      const o = { budget: createBlameBudget(48) };
      const res =
        c.kind === 'handover'
          ? blameHandover(x.level, x.plan, x.sim, c.roleId, c.goalBeat, { ...o, maxSims: 48, untilBeat: x.Fp })!
          : blameRoleCue(x.level, x.plan, x.sim, c.roleId, { ...o, untilBeat: x.Fp, residual: true })!;
      const pointed = 'failBeat' in res ? res.culprit : res.culprit;
      expect(pointed, c.id).toMatchObject({ beat: c.culprit.beat, actor: c.culprit.actor });
      if ('failBeat' in res) expect(res.failBeat).toBe(c.goalBeat);
      expect(res.edit).toEqual({ drop: [{ beat: c.culprit.beat, actor: c.culprit.actor }], put: [] });
      expect(res.newlyRejected).toEqual([]);
      expect(naKeys(res.newlyAccepted)).toEqual(c.accepted.map((a) => `${a.beat}${a.actor}:${a.type}:${a.origReason}`));
      // 독립: 처음부터 적용해 같은 집합(목표 뒤·장치 행동·원래 거부 → 받아들여짐) · 공개 함수 newlyAcceptedBy 도 같음
      const r2 = applied(x, res.edit!);
      expect(newAccepts(x, r2, res.edit!, c.goalBeat)).toEqual(naKeys(res.newlyAccepted));
      expect(naKeys(newlyAcceptedBy(x.level, x.plan, x.sim, res.edit!, c.goalBeat))).toEqual(naKeys(res.newlyAccepted));
    });
  }

  it('R185: 처방(24박 옮기기 빼기)을 따르면 31박 날개 교대·36박 턱 잔여(예고)는 참이고, 새로 받아들여진 33박 큰 우산이 머리 창을 가려 인사를 잃음 — 밝힌 그 행동까지 빼면 처음부터 성공', () => {
    const c = K7P_CASES.find((k) => k.id === 'R185')!;
    const x = run(`K7P-${c.id}`, c.levelId, c.items);
    expect(x.r.outcome.failures[0]).toMatchObject({ beat: 45, reason: 'MISSED_BUS', actorId: 'mat' });
    expect([x.r.outcome.bowCount, x.r.outcome.earlyBows]).toEqual([1, 0]);
    expect(x.r.reports[32]!.actions.find((a) => a.actorId === 'mat' && !a.auto)).toMatchObject({ ok: false, reason: 'CELL_HAS_DEVICE' });
    const hb = blameHandover(x.level, x.plan, x.sim, 'wing', 31, { budget: createBlameBudget(48), maxSims: 48, untilBeat: x.Fp })!;
    expect(hb.residual).toMatchObject({ beat: 36, reason: 'POST_EXIT_CUE', roleId: 'jaw' });
    const r2 = applied(x, hb.edit!);
    expect(okAt(r2, 'wing', 31)).toBe(true);
    expect(r2.outcome.failures[0]).toMatchObject({ beat: 36, reason: 'POST_EXIT_CUE', roleId: 'jaw' });
    expect(r2.reports[32]!.actions.find((a) => a.actorId === 'mat' && !a.auto)).toMatchObject({ ok: true, action: { type: 'install', tool: 'umbrella' } });
    expect(r2.outcome.bowCount).toBe(0);
    expect(r2.reports.slice(102, 110).every((rep) => rep.subposes.every((q) => q.bowClass === 'X'))).toBe(true);
    // 34·35박 맏이 이동(원래 REQUIRED_BEAT_CONFLICT)도 받아들여지지만 배우 행동 — 교대 목표 자체의 결과라 세지 않음
    expect(x.r.reports[33]!.actions.find((a) => a.actorId === 'mat' && !a.auto)).toMatchObject({ ok: false, reason: 'REQUIRED_BEAT_CONFLICT' });
    expect(r2.reports[33]!.actions.find((a) => a.actorId === 'mat' && !a.auto)?.ok).toBe(true);
    expect(naKeys(hb.newlyAccepted).some((k) => k.startsWith('34') || k.startsWith('35'))).toBe(false);
    const r3 = simulate(x.level, setAction(applyPlanEdit(x.plan, hb.edit!), 33, 'mat', null));
    expect(r3.outcome.success).toBe(true);
  });

  it('목표 박 이하의 새 받아들여짐은 세지 않음(수단): Q29 꼴 — 8박 턱 교대 지목 = 1박 턱 부채 설치 넣기, 3박 막내 하품 캠 연결(원래 NO_SUCH_ACTUATOR)이 받아들여지지만 3 ≤ 8', () => {
    const x = run('K7P-means', 'main', K7P_MEANS_ITEMS);
    const T = failedHandover(x.r, 'jaw')!;
    expect(T).toBe(8);
    const hb = blameHandover(x.level, x.plan, x.sim, 'jaw', T, { budget: createBlameBudget(48), maxSims: 48, untilBeat: x.Fp })!;
    expect(hb.culprit).toMatchObject({ beat: 1, actor: 'maknae', inserted: true, action: { type: 'install', tool: 'jawFan' } });
    expect(hb.newlyAccepted).toEqual([]);
    const r2 = applied(x, hb.edit!);
    expect(x.r.reports[2]!.actions.find((a) => a.actorId === 'maknae' && !a.auto)).toMatchObject({ ok: false, reason: 'NO_SUCH_ACTUATOR' });
    expect(r2.reports[2]!.actions.find((a) => a.actorId === 'maknae' && !a.auto)?.ok).toBe(true);
    // 같은 편집에 목표 박을 0 으로 주면(창을 넓히면) 그 연결이 잡힌다 — 목표 박 창이 가른 것
    expect(naKeys(newlyAcceptedBy(x.level, x.plan, x.sim, hb.edit!, 0)).some((k) => k.startsWith('3maknae:attach'))).toBe(true);
  });

  it('예산: 0 이면 밝힘 없음(없다는 단정 아님 — 계산하지 않음) · 한도 안에서 쓰고 결정적', () => {
    const c = K7P_CASES[0]!;
    const x = run(`K7P-${c.id}`, c.levelId, c.items);
    const e: PlanEditSpec = { drop: [{ beat: 24, actor: 'mat' }], put: [] };
    const b0 = createBlameBudget(0);
    expect(newlyAcceptedBy(x.level, x.plan, x.sim, e, 31, { budget: b0 })).toEqual([]);
    expect([b0.used, b0.exhausted]).toEqual([0, true]);
    const b1 = createBlameBudget(48);
    const b2 = createBlameBudget(48);
    const a1 = newlyAcceptedBy(x.level, x.plan, x.sim, e, 31, { budget: b1 });
    const a2 = newlyAcceptedBy(x.level, x.plan, x.sim, e, 31, { budget: b2 });
    expect(a2).toEqual(a1);
    expect(b2.used).toBe(b1.used);
    expect(b1.used).toBeLessThanOrEqual(1); // 24..33박 판정 없는 진행(박마다 1/32)
  });
});

// ───────────── 불변식 · 결정성 · 예산 ─────────────

interface Rx {
  key: string;
  x: Run;
}
/** 불변식 대상: 11단계 고정물 + 10단계 J2·WHEELSRC 고정물 */
const INV: Rx[] = (() => {
  const out: Rx[] = [];
  for (const c of K3_CASES) out.push({ key: c.id, x: run(c.id, c.levelId, c.items) });
  for (const c of K4_CASES) out.push({ key: c.id, x: run(c.id, 'main', c.items) });
  for (const c of K6_CASES) out.push({ key: c.id, x: run(c.id, c.levelId, c.items) });
  out.push({ key: 'O47', x: run('O47', 'rehearsal1', K7_O47_ITEMS) });
  out.push({ key: 'X46', x: run('X46', 'main', K7_X46_ITEMS) });
  for (const c of K7P_CASES) out.push({ key: `K7P-${c.id}`, x: run(`K7P-${c.id}`, c.levelId, c.items) });
  out.push({ key: 'K7P-means', x: run('K7P-means', 'main', K7P_MEANS_ITEMS) });
  for (const c of J2_CASES) out.push({ key: c.id, x: run(c.id, c.levelId, c.items) });
  for (const c of WHEELSRC10_CASES) out.push({ key: c.id, x: run(c.id, 'main', c.items) });
  return out;
})();

/** 패널 실패마다 엔진 처방(교대 지목·멈춘 바퀴·퇴장 이동·역할 큐·의심) — 결과 JSON(결정성 비교)과 편집 목록 */
function prescribe(x: Run, budget?: number) {
  const b = budget === undefined ? undefined : createBlameBudget(budget);
  const o = b ? { budget: b } : {};
  const out: Array<{ kind: string; edit: PlanEditSpec; goal: CoFix['goal']; newRej: number; na: string[]; json: string }> = [];
  for (const f of x.r.reports[x.Fp - 1]!.failures) {
    if (f.reason === 'MISSED_BUS' && f.actorId) {
      const role = x.level.actors.find((a) => a.id === f.actorId)?.roleId;
      if (role && !okAt(x.r, role, x.Fp)) {
        const T = failedHandover(x.r, role);
        if (T === null || T > x.Fp) continue;
        for (const w of x.level.wheels) {
          if (x.st.states[T - 1]!.wheels[w.id]?.running !== false) continue;
          const p = probeWheelStart(x.level, x.plan, x.sim, role, T, w.id, o);
          if (p?.edit) out.push({ kind: `wheel:${w.id}`, edit: p.edit, goal: { kind: 'handover', roleId: role, beat: T }, newRej: p.check!.newlyRejected.length, na: naKeys(p.check!.newlyAccepted), json: JSON.stringify(p) });
        }
        const hb = blameHandover(x.level, x.plan, x.sim, role, T, { ...o, maxSims: 48 });
        const fx = handoverCoFix(hb);
        if (fx) out.push({ kind: 'handover', edit: fx.edit, goal: fx.goal, newRej: hb!.newlyRejected!.length, na: naKeys(hb!.newlyAccepted), json: JSON.stringify(hb) });
      } else {
        const p = probeExitMove(x.level, x.plan, x.sim, f.actorId, f.beat, o);
        const fx = exitMoveCoFix(p);
        if (fx) out.push({ kind: 'exit', edit: fx.edit, goal: fx.goal, newRej: p!.check!.newlyRejected.length, na: naKeys(p!.check!.newlyAccepted), json: JSON.stringify(p) });
      }
    }
    if (f.reason === 'POST_EXIT_CUE' && f.roleId) {
      const br = blameRoleCue(x.level, x.plan, x.sim, f.roleId, o);
      const fx = roleCueCoFix(br);
      if (fx) out.push({ kind: `cue:${f.roleId}`, edit: fx.edit, goal: fx.goal, newRej: br!.newlyRejected!.length, na: naKeys(br!.newlyAccepted), json: JSON.stringify(br) });
    }
    if (f.reason === 'SUSPICION') {
      const sb = blameSuspicion(x.level, x.plan, x.sim, f.beat, o);
      const fx = suspicionCoFix(sb);
      if (fx) out.push({ kind: 'susp', edit: fx.edit, goal: fx.goal, newRej: sb!.newlyRejected!.length, na: naKeys(sb!.newlyAccepted), json: JSON.stringify(sb) });
    }
  }
  return { out, used: b?.used ?? 0 };
}

describe('불변식(11단계 고정물 + 10단계 J2·WHEELSRC): 엔진이 고쳐짐으로 낸 모든 편집을 처음부터 적용', () => {
  it.each(INV.map((v) => [v.key, v] as const))('%s: 목표 달성 · 교대 잃음 0 · 목표 박 앞 새 실패 0 · 부작용(새 거부)은 결과에 밝힌 것뿐 · 목표 뒤 새로 받아들여짐(K7′)은 결과에 밝힌 것과 같음', (_k, v) => {
    const x = v.x;
    const { out } = prescribe(x);
    for (const p of out) {
      const r2 = applied(x, p.edit);
      const g = p.goal;
      if (g.kind === 'handover') expect(okAt(r2, g.roleId, g.beat), p.kind).toBe(true);
      if (g.kind === 'board') expect(r2.outcome.boarded[g.actorId], p.kind).toBe(true);
      if (g.kind === 'suspicion') expect(r2.reports[g.beat - 1]!.suspicionAfter, p.kind).toBeLessThan(x.level.suspicionLimit);
      expect(lost(x, r2, p.edit), p.kind).toEqual([]);
      const b = Math.min(...p.edit.drop.map((d) => d.beat), ...p.edit.put.map((q) => q.beat));
      const early = r2.outcome.failures.filter((f) => f.beat >= b && f.beat < g.beat);
      expect(early, p.kind).toEqual([]);
      if (p.newRej === 0) expect(newRejects(x, r2, p.edit, g.beat), p.kind).toEqual([]);
      // [K7′] 목표 뒤 새로 받아들여지는 편집 밖 장치 행동은 결과에 밝힌 것과 같음(예산 없이 — 최대 4개)
      expect(p.na, p.kind).toEqual(newAccepts(x, r2, p.edit, g.beat).slice(0, 4));
    }
  });
});

describe('K2(엔진 몫): 예산 48·64·96 에서 결정적이고 쓴 양이 한도 안', () => {
  it.each([48, 64, 96])('예산 %i: 고정물마다 같은 입력 두 번 → 같은 결과(JSON)·같은 사용량', (B) => {
    for (const v of INV) {
      const a = prescribe(v.x, B);
      const b = prescribe(v.x, B);
      expect(b.out.map((p) => p.json), v.key).toEqual(a.out.map((p) => p.json));
      expect(b.used, v.key).toBe(a.used);
    }
  });

  it.each([48, 64, 96])('예산 %i: 함수 하나가 쓴 양 ≤ 한도 + 4(확인에 꼭 필요한 작은 계산만 한도를 넘음) · 한도 무한과 같은 지목(예산 안에서 찾았으면)', (B) => {
    for (const v of INV) {
      const x = v.x;
      for (const f of x.r.reports[x.Fp - 1]!.failures) {
        const calls: Array<(b: ReturnType<typeof createBlameBudget>) => unknown> = [];
        if (f.reason === 'SUSPICION') calls.push((b) => blameSuspicion(x.level, x.plan, x.sim, f.beat, { budget: b })?.edit);
        if (f.reason === 'POST_EXIT_CUE' && f.roleId) calls.push((b) => blameRoleCue(x.level, x.plan, x.sim, f.roleId!, { budget: b })?.edit);
        if (f.reason === 'MISSED_BUS' && f.actorId) {
          const role = x.level.actors.find((a) => a.id === f.actorId)?.roleId;
          const T = role ? failedHandover(x.r, role) : null;
          if (role && T !== null && T <= x.Fp && !okAt(x.r, role, x.Fp)) calls.push((b) => blameHandover(x.level, x.plan, x.sim, role, T, { budget: b, maxSims: 48 })?.edit);
          else calls.push((b) => probeExitMove(x.level, x.plan, x.sim, f.actorId!, f.beat, { budget: b })?.edit);
        }
        for (const call of calls) {
          const b = createBlameBudget(B);
          const e = call(b);
          expect(b.used, v.key).toBeLessThanOrEqual(B + 4);
          const inf = createBlameBudget(1e9);
          const eInf = call(inf);
          if (!b.exhausted) expect(e, v.key).toEqual(eInf);
        }
      }
    }
  });
});
