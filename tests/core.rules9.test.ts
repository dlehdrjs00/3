/**
 * 9단계 계약 고정 (엔진 담당) — src/core/blame.ts(안내 전용, 판정 값·규칙 불변).
 *  - H1 교대 보존 검사의 교대 장치 = 위상 무관(phaseFreeHandoverDevices) — blameSuspicion·blameRoleCue 양쪽(R144·R155·R31).
 *  - H2 패널 공유 예산(BlameBudget·createBlameBudget·BLAME_BUDGET_WEIGHTS·BLAME_PANEL_BUDGET) — 결정성·소진 시 단정 없음·사용량 상한·지연.
 *  - H3 blameHandover(교대 실패를 고치는 편집: 빼기·값 바꾸기·넣기) — wingphase 대표·main-wrong-phase·리허설 1.
 *  - H4 probeRelink.phaseFixAt(위상 처방을 실제 계획 편집으로 확인).
 *  - H5 잠금 뒤 걸쇠 유지 moved=true 실패의 blameRoleCue(값 바꾸기 culpritChange 포함).
 *  - 9단계 보완 R211: blameHandover '고쳐짐' (iv) — 편집이 의심을 늘려 패널 실패 박 이하에서 의심 한도 실패를 만들면(raised) 지목하지 않고 다음 후보로.
 * 기대값의 근거: tests/fixtures/blamePlans.ts B1_PHASE_CASES·HANDOVER9_CASES·PHASEFIXAT_CASES·HOLD_MOVED_CASES 의 why(규칙 손 셈).
 * 처방(편집)은 그 편집을 적용한 계획을 **처음부터** simulate 해 독립으로 확인한다.
 */
import { describe, expect, it } from 'vitest';
import {
  BLAME_BUDGET_WEIGHTS,
  BLAME_PANEL_BUDGET,
  actionsForBeat,
  blameHandover,
  blameRoleCue,
  blameSuspicion,
  createBlameBudget,
  devicesInWindow,
  phaseFreeHandoverDevices,
  probeRelink,
  probeWheelStart,
  sceneAt,
  setAction,
  simulate,
  type Action,
  type BlameBudget,
  type BlameSim,
  type HandoverBlame,
  type HandoverCandidate,
  type LevelData,
  type Plan,
  type RoleId,
  type SimResult,
  type Subpose,
} from '../src/core/index';
import { getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, MAIN_B_ITEMS, SOLUTIONS, editItems, type Item } from '../src/levels/solutions';
import {
  B1_PHASE_CASES,
  B1_PHASE_ITEMS,
  B1_NOTUNE_ITEMS,
  B1_WINGCELL_ITEMS,
  B1_WINGTUNE_ITEMS,
  HANDOVER9_CASES,
  HOLD_MOVED_CASES,
  LATENCY9_CASES,
  PHASEFIXAT_CASES,
  R211_CASE,
  RELINK_PHASE_CASES,
  blamePlan,
} from './fixtures/blamePlans';

interface Run {
  level: LevelData;
  plan: Plan;
  r: SimResult;
  st: SimResult;
  sim: BlameSim;
}
const runs = new Map<string, Run>();
function run(key: string, levelId: string, plan: Plan): Run {
  let v = runs.get(key);
  if (!v) {
    const level = getLevel(levelId);
    const r = simulate(level, plan);
    const st = simulate(level, plan, { judge: false });
    runs.set(key, (v = { level, plan, r, st, sim: { states: st.states, reports: r.reports } }));
  }
  return v;
}
/** 패널이 넘기는 sim: 구조 states(계획 전체) + 판정 보고서(첫 실패 박까지) */
const panelSim = (x: Run, untilBeat: number): BlameSim => ({ states: x.st.states, reports: x.r.reports.slice(0, untilBeat) });

const okAt = (r: SimResult, roleId: string, beat: number) => r.reports.some((x) => x.beat <= beat && x.handovers.some((h) => h.roleId === roleId && h.ok));
const handoverList = (r: SimResult) => r.reports.flatMap((x) => x.handovers.map((h) => ({ roleId: h.roleId, beat: x.beat, ok: h.ok })));

/** 행동이 닿는 대상(바퀴 행동 = 바퀴, 옮기기·설치 = 작동기, 연결 = 작동기·동력원) — 엔진과 독립으로 다시 적음 */
function touches(a: Action, d: { actuators: readonly string[]; wheels: readonly string[] }): boolean {
  const acts = a.type === 'shift' ? [a.actuator] : a.type === 'install' ? [a.tool] : a.type === 'attach' ? [a.actuator] : [];
  const wh = a.type === 'tune' || a.type === 'start' || a.type === 'stop' ? [a.wheel] : a.type === 'attach' ? [a.source] : [];
  return acts.some((x) => d.actuators.includes(x)) || wh.some((x) => d.wheels.includes(x));
}

/** blameHandover 후보 편집을 적용한 계획(처음부터 돌릴 것) */
function applyHandoverEdit(plan: Plan, c: HandoverCandidate): Plan {
  let p = c.removed ? setAction(plan, c.beat, c.actor, null) : setAction(plan, c.beat, c.actor, c.action);
  if (c.alsoStart) p = setAction(p, c.alsoStart.beat, c.alsoStart.actor, { type: 'start', wheel: (c.action as { wheel: string }).wheel });
  return p;
}

function bestMs(f: () => unknown, n = 3): number {
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    f();
    best = Math.min(best, performance.now() - t);
  }
  return best;
}

/** 예산 안의 강제 계산(가정 장면·원래 진행 한 박) 때문에 한도를 넘을 수 있는 최대 양 — 실측 ≤ 2(48·52·56·64·80 한도, 패널 418개) */
const FORCED_OVERSHOOT = 4;

// ─────────────────────────────────────────────────────────────────────────────

describe('9단계 고정물 목록', () => {
  it('H1 R144·R155·R31 · H3 wingphase 대표 7 + main-wrong-phase · H4 위상 실제 편집 3 · H5 걸쇠 유지 moved 4 · H2 지연 최악 4', () => {
    expect(B1_PHASE_CASES.map((c) => c.id)).toEqual(['R144', 'R155', 'R31']);
    expect(HANDOVER9_CASES.map((c) => c.id)).toEqual(['WP_A_JAW3', 'WP_A_WING1', 'WP_A_WING7', 'WP_B_JAW2', 'WP_B_TAIL2', 'WP_B_WING9', 'WP_R1_JAW1', 'WRONG_PHASE']);
    // 역할(턱·꼬리·날개)·해법(A·B·리허설) 섞임
    expect(new Set(HANDOVER9_CASES.map((c) => c.roleId))).toEqual(new Set(['jaw', 'tail', 'wing']));
    expect(new Set(HANDOVER9_CASES.map((c) => c.levelId))).toEqual(new Set(['main', 'rehearsal1']));
    expect(PHASEFIXAT_CASES.map((c) => c.id)).toEqual(['PF_A_WING0', 'PF_A_WING3', 'PF_T1P1']);
    expect(HOLD_MOVED_CASES.map((c) => c.id)).toEqual(['R1b', 'R1d', 'R2b', 'DOUBLE_YAWN']);
    expect(LATENCY9_CASES.map((c) => c.id)).toEqual(['case117', 'case174', 'worst-main-A-7', 'case24']);
    // WRONG_PHASE 는 저장 대조군 main-wrong-phase 와 같은 계획
    const wp = SOLUTIONS.find((s) => s.id === 'main-wrong-phase')!;
    const mine = blamePlan(HANDOVER9_CASES.find((c) => c.id === 'WRONG_PHASE')!.items);
    expect(simulate(getLevel('main'), mine).reports.map((r) => r.suspicionAfter)).toEqual(simulate(getLevel('main'), wp.plan).reports.map((r) => r.suspicionAfter));
  });
});

// ───────────── H1 ─────────────

describe('H1 교대 장치 위상 무관 — 의심 반사실·역할 큐 반사실이 교대를 앞둔 장치의 연결·설치를 빼라고 하지 않는다', () => {
  for (const c of B1_PHASE_CASES) {
    describe(`${c.id} — ${c.title}`, () => {
      const x = () => run(`h1:${c.id}`, 'main', blamePlan(c.items));
      it(`첫 실패 ${c.failBeat}박 SUSPICION · 교대 ${c.handovers.map((h) => `${h.beat}${h.roleId}${h.ok ? '✓' : '✗'}`).join(' ')}`, () => {
        const { r } = x();
        expect(r.outcome.failures[0]).toMatchObject({ beat: c.failBeat, reason: 'SUSPICION' });
        expect(handoverList(r)).toEqual(c.handovers);
        if (c.id === 'R144') {
          // R-12.9: 6박 같은 작동기(꼬리 부채) 연결 — 막내가 이기고 둘째 캠 연결은 거부
          const a6 = r.reports[5]!.actions;
          expect(a6.find((a) => a.actorId === 'maknae' && !a.auto)!.ok).toBe(true);
          expect(a6.find((a) => a.actorId === 'dul' && !a.auto)).toMatchObject({ ok: false, reason: 'ACTUATOR_ALREADY_LINKED' });
        }
      });
      it('31박 날개 교대 장치(위상 무관) = 날개 부채·캠·바퀴 — 실제 31박 장면에선 창 밖, 날개 바퀴 위상 2 가정 장면에선 창 안(독립 측정)', () => {
        const { level, plan, st } = x();
        expect(phaseFreeHandoverDevices(level, plan, st.states, 'wing', 31)).toEqual(c.wingDevices);
        const prev = st.states[30]!;
        const inWin = (s: typeof prev) => {
          const out = new Set<string>();
          for (const q of [0, 1, 2, 3] as Subpose[]) for (const id of devicesInWindow(level, sceneAt(level, s, actionsForBeat(plan, 31), 31, q), 'wing')) out.add(id);
          return out;
        };
        expect(inWin(prev).has('wingFan')).toBe(false);
        const alt = { ...prev, wheels: { ...prev.wheels, wingWheel: { ...prev.wheels.wingWheel!, phase: 2, running: true } } };
        expect(inWin(alt).has('wingFan')).toBe(true);
      });
      it(`의심 반사실: 8단계 culprit(${c.old.beat}박 ${c.old.actor} 날개 캠 연결 빼기)이 아니고, 더한 실수(${c.mistakes.map(([b, a]) => `${b}${a}`).join('·')}) 중 하나 · 처방을 처음부터 적용하면 교대 보존`, () => {
        const { level, plan, r, sim } = x();
        const s = blameSuspicion(level, plan, panelSim(x(), c.failBeat), c.failBeat, { maxSims: 8, maxSimBeats: 100, maxProbeBeats: 900 })!;
        const cu = s.culprit;
        const old = s.candidates.find((y) => !y.change && !y.inserted && y.beat === c.old.beat && y.actor === c.old.actor && y.action.type === c.old.type)!;
        expect(old).toBeDefined();
        if (old.tested) {
          expect(old.fixes).toBe(false);
          expect(old.breaks).toEqual({ roleId: 'wing', beat: 31, origOk: false }); // 12단계 [L2] (b): 31박 날개 교대는 원래 실패
        }
        if (cu) {
          expect(c.mistakes.some(([b, a]) => b === cu.beat && a === cu.actor)).toBe(true);
          const p2 = cu.change || cu.inserted ? setAction(plan, cu.beat, cu.actor, cu.action) : setAction(plan, cu.beat, cu.actor, null);
          const r2 = simulate(level, p2);
          // 원래 성공하던 교대 유지, 날개 장치에 닿으면 31박 날개 교대 성공
          for (const h of c.handovers.filter((y) => y.ok)) expect(okAt(r2, h.roleId, h.beat)).toBe(true);
          if (touches(cu.action, c.wingDevices)) expect(okAt(r2, 'wing', 31)).toBe(true);
          for (const sec of s.secured) expect(okAt(r2, sec.roleId, sec.beat)).toBe(true);
          // 실패 박까지 실패 없음 · 의심 < 한도
          expect(r2.reports.slice(0, c.failBeat).flatMap((y) => y.failures)).toEqual([]);
          expect(r2.reports[c.failBeat - 1]!.suspicionAfter).toBeLessThan(level.suspicionLimit);
        }
        void r;
        void sim;
      });
    });
  }

  it('R144 역할 큐(턱): 12단계 [L2] — 13박 맏이 턱 조정 빼기는 15박 꼬리 교대의 길 밖(턱 바퀴는 막내가 처음 맞춘 턱의 바퀴: 꼬리 부채에 건 막내 못은 막내의 연결 실수) → 원인으로 짚음(9~11단계는 요구했다 — 과차단)', () => {
    const c = B1_PHASE_CASES.find((y) => y.id === 'R144')!;
    const x = run('h1:R144', 'main', blamePlan(c.items));
    const { level, plan, st } = x;
    // 손 셈: 14박 끝(15박 시작) 꼬리 부채에 턱 못이 걸려 있음 → 꼬리 교대 장치(위상 무관)에 턱 바퀴가 든다
    const sg = Object.values(st.states[14]!.signals).find((y) => y.actuatorId === 'tailFan')!;
    expect([sg.toolId, sg.sourceId]).toEqual(['jawNail', 'jawWheel']);
    expect(phaseFreeHandoverDevices(level, plan, st.states, 'tail', 15).wheels).toContain('jawWheel');
    const bl = blameRoleCue(level, plan, panelSim(x, c.failBeat), 'jaw', { untilBeat: c.failBeat })!;
    // 12단계 [L2] (a): 턱 바퀴를 처음 맞춘 배우는 막내(해법 B 2박 조정) — 꼬리 장치에 걸렸어도 꼬리(둘째)의 바퀴가 아님(R-6.2 박자는 처음 맞춘 배우의 준비)
    const tuneJaw = plan.entries.filter((e) => e.action.type !== 'attach' && 'wheel' in e.action && e.action.wheel === 'jawWheel').sort((a, b) => a.beat - b.beat)[0]!;
    expect([tuneJaw.beat, tuneJaw.actor]).toEqual([2, 'maknae']);
    const c13 = bl.candidates.find((y) => y.beat === 13 && y.actor === 'mat')!;
    expect(c13.tested).toBe(true);
    expect(c13.fixes).toBe(true);
    expect(c13.breaks ?? null).toBeNull();
    expect([bl.culprit?.beat, bl.culprit?.actor]).toEqual([13, 'mat']);
    // 독립: 13박을 빼면 F 까지 턱 큐 통과 · 원래 성공하던 8박 턱 교대 유지 · 15박 꼬리 교대는 원래처럼 실패(꼬리의 처방은 막내 못을 꼬리 부채에서 떼기 — 이 편집과 무관)
    const r2 = simulate(level, setAction(plan, 13, 'mat', null), { untilBeat: bl.failBeat });
    expect(r2.reports.slice(bl.handoverBeat, bl.failBeat).some((rep) => rep.cueChecks.some((cc) => cc.roleId === 'jaw' && !cc.ok))).toBe(false);
    expect(okAt(r2, 'jaw', 8)).toBe(true);
    expect(okAt(r2, 'tail', 15)).toBe(false);
    expect(okAt(x.r, 'tail', 15)).toBe(false);
  });

  it('8단계 보완 B1 고정물(81068·81004·81067·81043·81003) 지목 유지', () => {
    const cases: Array<[string, Item[], (s: NonNullable<ReturnType<typeof blameSuspicion>>) => void]> = [
      ['81068', B1_PHASE_ITEMS, (s) => expect([s.culprit!.beat, s.culprit!.actor, s.culprit!.change]).toEqual([2, 'dul', { kind: 'tune', period: 4, phase: 0 }])],
      ['81004·81067', B1_NOTUNE_ITEMS, (s) => expect([s.culprit!.inserted, s.culprit!.action]).toEqual([true, { type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 }])],
      ['81043', B1_WINGCELL_ITEMS, (s) => expect([s.culprit!.beat, s.culprit!.actor, s.culprit!.change]).toEqual([1, 'mat', { kind: 'install', cell: { r: 2, c: 1 } }])],
      ['81003', B1_WINGTUNE_ITEMS, (s) => expect([s.culprit!.inserted, s.culprit!.action]).toEqual([true, { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 }])],
    ];
    for (const [id, items, check] of cases) {
      const x = run(`b1:${id}`, 'main', blamePlan(items));
      const f = x.r.outcome.failures[0]!;
      // 패널 예산(BLAME_PANEL_BUDGET) 안에서도 같은 지목
      for (const budget of [undefined, createBlameBudget()]) {
        const s = blameSuspicion(x.level, x.plan, panelSim(x, f.beat), f.beat, { maxSims: 8, maxSimBeats: 100, maxProbeBeats: 900, budget })!;
        check(s);
      }
    }
  });

  it('저장 해법 22개: 역할 큐 culprit·의심 culprit 을 처음부터 적용해도 그 편집 박 뒤 원래 성공하던 교대는 모두 유지', () => {
    for (const sp of SOLUTIONS) {
      const x = run(`sol:${sp.id}`, sp.levelId, sp.plan);
      const f = x.r.outcome.failures[0];
      if (!f) continue;
      const sim = panelSim(x, f.beat);
      const edits: Array<{ beat: number; plan: Plan }> = [];
      for (const role of x.level.roles) {
        const bl = blameRoleCue(x.level, x.plan, sim, role.id, { untilBeat: f.beat, residual: false });
        if (bl?.culprit) edits.push({ beat: bl.culprit.beat, plan: setAction(x.plan, bl.culprit.beat, bl.culprit.actor, null) });
        if (bl?.culpritChange) edits.push({ beat: bl.culpritChange.beat, plan: setAction(x.plan, bl.culpritChange.beat, bl.culpritChange.actor, bl.culpritChange.action) });
      }
      if (f.reason === 'SUSPICION') {
        const s = blameSuspicion(x.level, x.plan, sim, f.beat)!;
        if (s.culprit) edits.push({ beat: s.culprit.beat, plan: s.culprit.change || s.culprit.inserted ? setAction(x.plan, s.culprit.beat, s.culprit.actor, s.culprit.action) : setAction(x.plan, s.culprit.beat, s.culprit.actor, null) });
      }
      for (const e of edits) {
        const r2 = simulate(x.level, e.plan, { judge: false });
        for (const h of handoverList(x.st).filter((y) => y.ok && y.beat > e.beat)) expect(okAt(r2, h.roleId, h.beat), `${sp.id} ${h.roleId}@${h.beat}`).toBe(true);
      }
    }
  });
});

// ───────────── H3 ─────────────

describe('H3 blameHandover — 교대 실패를 고치는 편집(빼기·값 바꾸기·넣기)', () => {
  for (const c of HANDOVER9_CASES) {
    describe(`${c.id} — ${c.title}`, () => {
      const x = () => run(`h3:${c.id}`, c.levelId, blamePlan(c.items, c.levelId));
      const hbOf = (budget?: BlameBudget) => {
        const v = x();
        return blameHandover(v.level, v.plan, panelSim(v, c.firstFailure.beat), c.roleId, c.handoverBeat, { untilBeat: c.firstFailure.beat, budget })!;
      };
      it(`첫 실패 ${c.firstFailure.beat}박 MISSED_BUS(${c.firstFailure.actorId}) · ${c.handoverBeat}박 ${c.roleId} 교대 실패 · G = ${c.devices.actuators.join('·')}`, () => {
        const { r } = x();
        expect(r.outcome.failures[0]).toMatchObject(c.firstFailure);
        expect(r.reports[c.handoverBeat - 1]!.handovers.find((h) => h.roleId === c.roleId)!.ok).toBe(false);
        const hb = hbOf();
        expect(hb.devices).toEqual(c.devices);
        expect(hb.actorId).toBe(c.firstFailure.actorId);
      });
      it(`culprit ${c.culprit.beat}박 ${c.culprit.actor} ${c.culprit.edit}${c.culprit.change ? ` → 주기 ${c.culprit.change.period}·위상 ${c.culprit.change.phase}` : ''} · 앞선 빼기 ${c.failedDrops.map(([b, a]) => `${b}${a}`).join('·') || '없음'} ✗`, () => {
        const hb = hbOf();
        const cu = hb.culprit!;
        expect(hb.handoverOk).toBe(true);
        expect([cu.beat, cu.actor, cu.removed ? 'drop' : 'change', cu.inserted]).toEqual([c.culprit.beat, c.culprit.actor, c.culprit.edit, false]);
        expect(cu.change).toEqual(c.culprit.change);
        expect(cu.handoverOk).toBe(true);
        expect(cu.handoverAt).toBe(c.handoverBeat);
        expect([cu.breaks, cu.failure]).toEqual([null, null]);
        // 시험 순서: culprit 앞의 시험한 빼기 = failedDrops(박 내림차순), noop 빼기는 시험 안 함
        const k = hb.candidates.indexOf(cu);
        const before = hb.candidates.slice(0, k);
        expect(before.filter((y) => y.removed && y.tested).map((y) => [y.beat, y.actor])).toEqual(c.failedDrops);
        for (const [b, a] of c.noop) {
          const d = hb.candidates.find((y) => y.removed && y.beat === b && y.actor === a)!;
          expect([d.noop, d.tested, d.fixes]).toEqual([true, false, false]);
        }
        for (const y of before) if (y.tested) expect(y.fixes).toBe(false);
      });
      it('독립 검증(처음부터 simulate): culprit 편집 → 그 교대 성공·원래 성공 교대 유지·끝까지 성공(손 셈: 저장 해법 그대로) · 앞선 시험 편집은 모두 그 교대 실패', () => {
        const hb = hbOf();
        const { level, plan, st } = x();
        const p2 = applyHandoverEdit(plan, hb.culprit!);
        const r2 = simulate(level, p2);
        expect(okAt(r2, c.roleId, c.handoverBeat)).toBe(true);
        for (const h of handoverList(st).filter((y) => y.ok)) expect(okAt(r2, h.roleId, h.beat)).toBe(true);
        expect(r2.outcome.success).toBe(true);
        expect(hb.residual).toBeNull();
        for (const y of hb.candidates.slice(0, hb.candidates.indexOf(hb.culprit!)).filter((z) => z.tested)) {
          const r3 = simulate(level, applyHandoverEdit(plan, y), { judge: false, untilBeat: c.handoverBeat });
          expect(okAt(r3, c.roleId, c.handoverBeat), `${y.beat}${y.actor} ${JSON.stringify(y.change)}`).toBe(false);
        }
      });
      it(`패널 예산(${BLAME_PANEL_BUDGET}) 안에서 같은 culprit · 쓴 양 ≤ 한도 · 결정적`, () => {
        const b1 = createBlameBudget();
        const a = hbOf(b1);
        const b2 = createBlameBudget();
        const b = hbOf(b2);
        expect(b).toEqual(a);
        expect(b2.used).toBe(b1.used);
        expect(b1.used).toBeLessThanOrEqual(BLAME_PANEL_BUDGET);
        expect([a.culprit!.beat, a.culprit!.actor]).toEqual([c.culprit.beat, c.culprit.actor]);
      });
    });
  }

  it('wingphase 말뭉치(검토관 wingphase.ts — 해법 A·B 의 조정 위상 하나 바꾸기·엉뚱한 배우 덧조정): MISSED_BUS 교대 실패의 culprit ≥ 16건(패널 예산 안), 따르면 모두 그 교대 성공', () => {
    const level = getLevel('main');
    const cases: Plan[] = [];
    for (const sid of ['main-A', 'main-B']) {
      const S = SOLUTIONS.find((s) => s.id === sid)!.plan;
      for (const e of S.entries) {
        const a = e.action;
        if (a.type !== 'tune') continue;
        for (let ph = 0; ph < a.period; ph++) if (ph !== a.phase) cases.push(setAction(S, e.beat, e.actor, { ...a, phase: ph }));
      }
      for (const [b, act, w] of [[7, 'maknae', 'wingWheel'], [9, 'maknae', 'wingWheel'], [6, 'maknae', 'tailWheel']] as const) {
        if (S.entries.some((x) => x.beat === b && x.actor === act)) continue;
        for (let ph = 0; ph < 4; ph++) cases.push(setAction(S, b, act, { type: 'tune', wheel: w, period: 4, phase: ph }));
      }
    }
    let n = 0;
    let found = 0;
    const lines: string[] = [];
    for (const plan of cases) {
      const r = simulate(level, plan);
      const f = r.outcome.failures[0];
      if (!f || f.reason !== 'MISSED_BUS') continue;
      const roleId = level.actors.find((a) => a.id === f.actorId)!.roleId!;
      const T = r.reports.find((x) => x.handovers.some((h) => h.roleId === roleId && !h.ok))?.beat;
      if (!T) continue;
      n++;
      const st = simulate(level, plan, { judge: false });
      const hb = blameHandover(level, plan, { states: st.states, reports: r.reports.slice(0, f.beat) }, roleId, T, { untilBeat: f.beat, budget: createBlameBudget() });
      if (!hb?.culprit) continue;
      found++;
      const r2 = simulate(level, applyHandoverEdit(plan, hb.culprit), { judge: false, untilBeat: T });
      expect(okAt(r2, roleId, T)).toBe(true);
      lines.push(`${T}${roleId}:${hb.culprit.beat}${hb.culprit.actor}${hb.culprit.removed ? '-' : '='}`);
    }
    console.log(`[wingphase] MISSED_BUS 교대 실패 ${n}건 중 culprit ${found}건 — ${lines.join(' ')}`);
    expect(n).toBeGreaterThanOrEqual(22);
    expect(found).toBeGreaterThanOrEqual(16);
  });

  it('null: 성공한 교대·교대 시도가 없는 박·범위 밖 · 입력 불변', () => {
    const x = run('sol:main-A', 'main', SOLUTIONS.find((s) => s.id === 'main-A')!.plan);
    expect(blameHandover(x.level, x.plan, x.sim, 'jaw', 8)).toBeNull(); // 성공한 교대
    expect(blameHandover(x.level, x.plan, x.sim, 'jaw', 9)).toBeNull(); // 시도 없음
    expect(blameHandover(x.level, x.plan, x.sim, 'nope', 8)).toBeNull();
    expect(blameHandover(x.level, x.plan, x.sim, 'jaw', 0)).toBeNull();
    const c = HANDOVER9_CASES[0]!;
    const v = run(`h3:${c.id}`, c.levelId, blamePlan(c.items, c.levelId));
    const before = JSON.stringify([v.plan, v.st.states.length, v.r.reports.length]);
    blameHandover(v.level, v.plan, panelSim(v, c.firstFailure.beat), c.roleId, c.handoverBeat);
    expect(JSON.stringify([v.plan, v.st.states.length, v.r.reports.length])).toBe(before);
  });

  it('멈춘 바퀴(probeWheelStart 재사용): B2_NOSTART 꼬리(8박 가동을 뺌) → 가동 넣기 culprit 과 opts.wheelStart 재사용이 같은 답', () => {
    const plan = blamePlan(editItems(MAIN_A_ITEMS, [[8, 'dul']]));
    const x = run('h3:nostart', 'main', plan);
    const f = x.r.outcome.failures[0]!;
    const sim = panelSim(x, f.beat);
    const hb = blameHandover(x.level, plan, sim, 'tail', 19, { untilBeat: f.beat })!;
    expect(hb.culprit).not.toBeNull();
    const cu = hb.culprit!;
    expect([cu.inserted, cu.change, cu.action]).toEqual([true, { kind: 'start' }, { type: 'start', wheel: 'tailWheel' }]);
    // 손 셈(SUPP8_WHY.B2_NOSTART): 가장 늦은 성공 가동 박 16(둘째)
    expect([cu.beat, cu.actor]).toEqual([16, 'dul']);
    const ws = probeWheelStart(x.level, plan, sim, 'tail', 19, 'tailWheel')!;
    const hb2 = blameHandover(x.level, plan, sim, 'tail', 19, { untilBeat: f.beat, wheelStart: ws })!;
    expect(hb2.culprit).toEqual(cu);
    expect(okAt(simulate(x.level, applyHandoverEdit(plan, cu), { judge: false, untilBeat: 19 }), 'tail', 19)).toBe(true);
  });
});

// ───────────── H4 ─────────────

describe('9단계 보완 R211: 교대를 고치는 편집이 의심을 늘려 패널 실패 박 이하에서 의심 한도 실패를 만들면 고친 것이 아니다(blameHandover (iv))', () => {
  const c = R211_CASE;
  const x = () => run(`h3:${c.id}`, c.levelId, blamePlan(c.items, c.levelId));
  const hbOf = (budget?: BlameBudget) => {
    const v = x();
    return blameHandover(v.level, v.plan, panelSim(v, c.firstFailure.beat), c.roleId, c.handoverBeat, { untilBeat: c.firstFailure.beat, budget })!;
  };
  const sameEdit = (y: HandoverCandidate, beat: number, actor: string, change: unknown) => y.beat === beat && y.actor === actor && !y.removed && JSON.stringify(y.change) === JSON.stringify(change);

  it(`원래: 첫 실패 ${c.firstFailure.beat}박 MISSED_BUS(맏이) · ${c.handoverBeat}박 날개 교대 실패 · 40박 의심 ${c.raised.orig}`, () => {
    const { r } = x();
    expect(r.outcome.failures[0]).toMatchObject(c.firstFailure);
    expect(r.reports[c.handoverBeat - 1]!.handovers.find((h) => h.roleId === c.roleId)!.ok).toBe(false);
    expect(r.reports[c.raised.at - 1]!.suspicionAfter).toBe(c.raised.orig);
    expect(r.reports.slice(0, c.firstFailure.beat - 1).every((y) => y.failures.length === 0)).toBe(true);
  });

  it('독립 검증(처음부터 simulate): 33박 조정 4·1 → 39박 교대는 성공하지만 40박 의심 100(원래 92) SUSPICION 으로 패널 실패 박보다 5박 앞당겨짐 · 6박 조정 빼기 → 끝까지 성공', () => {
    const { level, plan, r } = x();
    const e33 = plan.entries.find((e) => e.beat === c.raised.beat && e.actor === c.raised.actor)!.action as Extract<Action, { type: 'tune' }>;
    const p1 = setAction(plan, c.raised.beat, c.raised.actor, { ...e33, period: c.raised.change.period, phase: c.raised.change.phase });
    const r1 = simulate(level, p1);
    expect(okAt(r1, c.roleId, c.handoverBeat)).toBe(true);
    expect(r1.outcome.failures[0]).toMatchObject({ beat: c.raised.at, reason: 'SUSPICION' });
    expect(r1.reports[c.raised.at - 1]!.suspicionAfter).toBe(c.raised.suspicion);
    expect(r1.reports[c.raised.at - 1]!.suspicionAfter).toBeGreaterThan(r.reports[c.raised.at - 1]!.suspicionAfter);
    expect(r1.outcome.failures[0]!.beat).toBeLessThan(c.firstFailure.beat);
    const p2 = setAction(plan, c.culprit.beat, c.culprit.actor, null);
    expect(simulate(level, p2).outcome.success).toBe(true);
  });

  for (const [name, mk] of [
    ['예산 없음', () => undefined],
    [`패널 예산 ${BLAME_PANEL_BUDGET}`, () => createBlameBudget()],
  ] as const) {
    it(`${name}: 33박 4·1 은 raised(40박 100 > 92)로 '고쳐짐' 아님 → 다음 후보로 · culprit = 6박 막내 조정 빼기`, () => {
      const budget = mk();
      const hb = hbOf(budget);
      const r = hb.candidates.find((y) => sameEdit(y, c.raised.beat, c.raised.actor, c.raised.change))!;
      expect([r.handoverOk, r.fixes, r.failure, r.breaks]).toEqual([true, false, null, null]);
      expect(r.raised).toEqual({ beat: c.raised.at, suspicion: c.raised.suspicion, orig: c.raised.orig });
      const cu = hb.culprit!;
      expect([cu.beat, cu.actor, cu.removed, cu.inserted, cu.change, cu.raised]).toEqual([c.culprit.beat, c.culprit.actor, true, false, null, null]);
      expect(hb.handoverOk).toBe(true);
      // culprit 앞의 시험한 후보는 모두 '안 됨' — raised 는 33박 4·1 하나
      const before = hb.candidates.slice(0, hb.candidates.indexOf(cu)).filter((y) => y.tested);
      expect(before.every((y) => y.fixes === false)).toBe(true);
      expect(before.filter((y) => y.raised).length).toBe(1);
      if (budget) expect(budget.used).toBeLessThanOrEqual(BLAME_PANEL_BUDGET + FORCED_OVERSHOOT);
    });
  }

  it('결정적: 같은 입력·같은 예산 두 번 → 같은 결과·같은 쓴 양', () => {
    const b1 = createBlameBudget();
    const a = hbOf(b1);
    const b2 = createBlameBudget();
    expect(hbOf(b2)).toEqual(a);
    expect(b2.used).toBe(b1.used);
  });

  it('불변식(HANDOVER9_CASES·R211·wingphase): culprit 편집을 처음부터 적용한 계획은 패널 실패 박 이하에서 원래보다 높은 의심으로 의심 한도 실패를 내지 않는다', () => {
    const level = getLevel('main');
    const plans: Array<{ id: string; levelId: string; plan: Plan }> = [
      ...HANDOVER9_CASES.map((h) => ({ id: h.id, levelId: h.levelId, plan: blamePlan(h.items, h.levelId) })),
      { id: c.id, levelId: c.levelId, plan: blamePlan(c.items, c.levelId) },
    ];
    for (const sid of ['main-A', 'main-B']) {
      const S = SOLUTIONS.find((s) => s.id === sid)!.plan;
      for (const e of S.entries) {
        const a = e.action;
        if (a.type !== 'tune') continue;
        for (let ph = 0; ph < a.period; ph++) if (ph !== a.phase) plans.push({ id: `${sid} ${e.beat}${e.actor}→${ph}`, levelId: 'main', plan: setAction(S, e.beat, e.actor, { ...a, phase: ph }) });
      }
    }
    let checked = 0;
    for (const p of plans) {
      const lv = p.levelId === 'main' ? level : getLevel(p.levelId);
      const r = simulate(lv, p.plan);
      const f = r.outcome.failures[0];
      if (!f || f.reason !== 'MISSED_BUS') continue;
      const roleId = lv.actors.find((a) => a.id === f.actorId)!.roleId!;
      const T = r.reports.find((y) => y.handovers.some((h) => h.roleId === roleId && !h.ok))?.beat;
      if (!T) continue;
      const st = simulate(lv, p.plan, { judge: false });
      const hb = blameHandover(lv, p.plan, { states: st.states, reports: r.reports.slice(0, f.beat) }, roleId, T, { untilBeat: f.beat, budget: createBlameBudget() });
      if (!hb?.culprit) continue;
      checked++;
      const r2 = simulate(lv, applyHandoverEdit(p.plan, hb.culprit));
      for (const y of r2.reports.slice(0, f.beat)) {
        if (!y.failures.some((g) => g.reason === 'SUSPICION')) continue;
        expect(y.suspicionAfter, `${p.id}: ${y.beat}박 의심`).toBeLessThanOrEqual(r.reports[y.beat - 1]!.suspicionAfter);
      }
    }
    expect(checked).toBeGreaterThanOrEqual(20);
  });
});

describe('H4 probeRelink.phaseFixAt — 위상 처방을 실제 계획 편집으로 확인', () => {
  for (const c of PHASEFIXAT_CASES) {
    it(`${c.id}: ${c.title}`, () => {
      const plan = blamePlan(c.items);
      const x = run(`h4:${c.id}`, 'main', plan);
      const ei = plan.entries.findIndex((e) => e.beat === c.attach[0] && e.actor === c.attach[1]);
      expect(plan.entries[ei]!.action.type).toBe('attach');
      const pr = probeRelink(x.level, plan, x.st, ei, c.actuator, { roleId: c.roleId })!;
      expect(pr.handoverBeat).toBe(c.handoverBeat);
      expect(pr.handoverOk).toBe(false);
      expect(pr.phaseFix).toEqual(c.phaseFix);
      const at = pr.phaseFixAt!;
      expect([at.beat, at.actor, at.kind, at.period, at.phase]).toEqual([c.phaseFixAt.beat, c.phaseFixAt.actor, c.phaseFixAt.kind, c.phaseFixAt.period, c.phaseFixAt.phase]);
      expect(plan.entries[at.entryIndex]).toMatchObject({ beat: at.beat, actor: at.actor, action: { type: 'tune' } });
      expect(pr.exhausted).toBe(false);
      // 독립: 옮겨 걸기 + 그 조정 편집을 적용한 계획을 처음부터 → 그 교대 성공
      const att = plan.entries[ei]!.action as Extract<Action, { type: 'attach' }>;
      let p2 = setAction(plan, c.attach[0], c.attach[1], { ...att, actuator: c.actuator });
      p2 = setAction(p2, at.beat, at.actor, { type: 'tune', wheel: att.source, period: at.period, phase: at.phase });
      expect(okAt(simulate(x.level, p2, { judge: false, untilBeat: c.handoverBeat }), c.roleId, c.handoverBeat)).toBe(true);
      // 가정 위상이 실제 편집에서는 실패하는 사례(PF_A_WING0: 5박 조정을 위상 1 로 바꾸면 39박 실패)
      if (c.phaseFix && c.phaseFix.phase !== at.phase) {
        const p3 = setAction(plan, at.beat, at.actor, { type: 'tune', wheel: att.source, period: at.period, phase: c.phaseFix.phase });
        expect(okAt(simulate(x.level, p3, { judge: false, untilBeat: c.handoverBeat }), c.roleId, c.handoverBeat)).toBe(false);
      }
    });
  }

  it('T1(다시 걸면 바로 성공)·T2(어느 위상·조정으로도 모자람) → phaseFixAt null', () => {
    for (const t of RELINK_PHASE_CASES.filter((y) => y.id !== 'T1P1')) {
      const plan = blamePlan(t.items);
      const x = run(`relink:${t.id}`, 'main', plan);
      const ei = plan.entries.findIndex((e) => e.beat === 3 && e.actor === 'maknae');
      const pr = probeRelink(x.level, plan, x.st, ei, 'clamp')!;
      expect([pr.handoverOk, pr.phaseFixAt]).toEqual([t.handoverOk, null]);
    }
  });
});

// ───────────── H5 ─────────────

describe('H5 잠금 뒤 걸쇠 유지 moved=true 실패의 반사실 지목', () => {
  for (const c of HOLD_MOVED_CASES) {
    it(`${c.id}: ${c.title} → ${c.culprit ? `${c.culprit.beat}박 ${c.culprit.actor} ${c.culprit.type} 빼기` : `${c.culpritChange!.beat}박 ${c.culpritChange!.actor} 조정을 ${c.culpritChange!.change.period}·${c.culpritChange!.change.phase} 로`}`, () => {
      const plan = blamePlan(c.items, c.levelId);
      const x = run(`h5:${c.id}`, c.levelId, plan);
      const f = x.r.outcome.failures[0]!;
      expect(f).toMatchObject(c.firstFailure);
      const cc = x.r.reports[f.beat - 1]!.cueChecks.find((y) => y.roleId === 'jaw' && !y.ok)!;
      expect([cc.kind, cc.moved]).toEqual(['hold', true]);
      for (const budget of [undefined, createBlameBudget()]) {
        const bl = blameRoleCue(x.level, plan, panelSim(x, f.beat), 'jaw', { untilBeat: f.beat, budget })!;
        expect([bl.handoverBeat, bl.failBeat, bl.failKind]).toEqual([c.handoverBeat, c.failBeat, 'hold']);
        if (c.culprit) {
          expect([bl.culprit!.beat, bl.culprit!.actor, bl.culprit!.action.type]).toEqual([c.culprit.beat, c.culprit.actor, c.culprit.type]);
          expect(bl.culpritChange).toBeNull();
          // 독립: 빼면 첫 실패 박까지 그 역할 큐 실패 없음
          const r2 = simulate(x.level, setAction(plan, c.culprit.beat, c.culprit.actor, null), { untilBeat: f.beat });
          expect(r2.reports.filter((y) => y.beat > c.handoverBeat).flatMap((y) => y.cueChecks.filter((z) => z.roleId === 'jaw' && !z.ok))).toEqual([]);
        } else {
          expect(bl.culprit).toBeNull();
          expect(bl.culpritGroup).toBeNull();
          const ch = bl.culpritChange!;
          expect([ch.beat, ch.actor, ch.change]).toEqual([c.culpritChange!.beat, c.culpritChange!.actor, c.culpritChange!.change]);
          expect(ch.entryIndex).toBe(plan.entries.findIndex((e) => e.beat === ch.beat && e.actor === ch.actor));
          // 독립: 빼기 후보는 모두 8박 교대를 깸, 값을 바꾸면 해법 A 그대로 → 끝까지 성공
          for (const d of bl.candidates.filter((y) => y.tested)) expect(okAt(simulate(x.level, setAction(plan, d.beat, d.actor, null), { judge: false, untilBeat: 8 }), 'jaw', 8)).toBe(false);
          expect(simulate(x.level, setAction(plan, ch.beat, ch.actor, ch.action)).outcome.success).toBe(true);
        }
      }
    });
  }

  it('opts.changes false → culpritChange 시험 안 함(main-double-yawn culprit·묶음·값 바꾸기 모두 null)', () => {
    const c = HOLD_MOVED_CASES.find((y) => y.id === 'DOUBLE_YAWN')!;
    const x = run(`h5:${c.id}`, c.levelId, blamePlan(c.items, c.levelId));
    const bl = blameRoleCue(x.level, x.plan, panelSim(x, 46), 'jaw', { untilBeat: 46, changes: false })!;
    expect([bl.culprit, bl.culpritGroup, bl.culpritChange]).toEqual([null, null, null]);
  });
});

// ───────────── H2 ─────────────

/**
 * 실패 패널의 엔진 호출을 흉내 낸다(diagnoseFailure 의 계산 순서 — 주 실패 원인 → 첫 고칠 것 → 다른 부위 줄): 의심이면 오차 박에 큐가 실패한
 * 역할(첫 실패 순, 둘까지) blameRoleCue(trackSuspicion) → 그 culprit 이 의심도 내리지 않으면 blameSuspicion → 다른 역할: 교대 뒤 큐 실패면
 * blameRoleCue(residual false), 교대만 실패했으면 blameHandover. 모두 같은 예산 하나를 쓴다.
 */
function panelEngine(level: LevelData, plan: Plan, x: Run, failBeat: number, budget?: BlameBudget): unknown[] {
  const sim = panelSim(x, failBeat);
  const out: unknown[] = [];
  const cueRoles: RoleId[] = [];
  for (const rep of x.r.reports.slice(0, failBeat)) if (rep.errorAdded) for (const cc of rep.cueChecks) if (!cc.ok && !cueRoles.includes(cc.roleId)) cueRoles.push(cc.roleId);
  let keep = false;
  for (const rid of cueRoles.slice(0, 2)) {
    const bl = blameRoleCue(level, plan, sim, rid, { maxSims: 8, maxSimBeats: 160, untilBeat: failBeat, trackSuspicion: true, budget });
    out.push(bl);
    if (bl?.culprit) {
      keep = !!bl.culpritSuspicion?.ok;
      break;
    }
  }
  if (!keep) out.push(blameSuspicion(level, plan, sim, failBeat, { maxSims: 8, maxSimBeats: 100, maxProbeBeats: 900, budget }));
  for (const role of level.roles) {
    const hos = x.r.reports.slice(0, failBeat).flatMap((r) => r.handovers.filter((h) => h.roleId === role.id).map((h) => ({ beat: r.beat, ok: h.ok })));
    if (hos.some((h) => h.ok)) out.push(blameRoleCue(level, plan, sim, role.id, { maxSims: 8, maxSimBeats: 160, untilBeat: failBeat, residual: false, budget }));
    else if (hos.length) out.push(blameHandover(level, plan, sim, role.id, hos[0]!.beat, { untilBeat: failBeat, budget }));
  }
  return out;
}

describe('H2 패널 공유 예산', () => {
  it(`가중치(실측 회귀) 판정 1 · 판정 없는 1/32 · 가정 장면 1/8 · 권장 한도 ${BLAME_PANEL_BUDGET}`, () => {
    expect(BLAME_BUDGET_WEIGHTS).toEqual({ judged: 1, structural: 1 / 32, scene: 1 / 8 });
    expect(BLAME_PANEL_BUDGET).toBe(48);
    expect(createBlameBudget()).toEqual({ limit: 48, used: 0, exhausted: false });
    expect(createBlameBudget(10)).toEqual({ limit: 10, used: 0, exhausted: false });
  });

  for (const c of LATENCY9_CASES) {
    it(`${c.id}(${c.failBeat}박 SUSPICION): 패널 엔진 계산이 예산 안(쓴 양 ≤ 한도 + ${FORCED_OVERSHOOT}) · 결정적 · < 300ms`, () => {
      const plan = blamePlan(c.items);
      const x = run(`lat:${c.id}`, 'main', plan);
      const f = x.r.outcome.failures[0]!;
      expect([f.beat, f.reason]).toEqual([c.failBeat, 'SUSPICION']);
      const b1 = createBlameBudget();
      const a = panelEngine(x.level, plan, x, f.beat, b1);
      const b2 = createBlameBudget();
      const b = panelEngine(x.level, plan, x, f.beat, b2);
      expect(b).toEqual(a);
      expect(b2).toEqual(b1);
      expect(b1.used).toBeLessThanOrEqual(BLAME_PANEL_BUDGET + FORCED_OVERSHOOT);
      const ms = bestMs(() => panelEngine(x.level, plan, x, f.beat, createBlameBudget()));
      const unl = bestMs(() => panelEngine(x.level, plan, x, f.beat), 1);
      console.log(`[budget] ${c.id} 쓴 ${b1.used.toFixed(2)} 소진 ${b1.exhausted} · 예산 ${ms.toFixed(1)}ms · 예산 없음 ${unl.toFixed(1)}ms`);
      expect(ms).toBeLessThan(300);
    });
  }

  it('예산 소진: 한도가 모자라면 시험하지 않고 exhausted — culprit·처방을 단정하지 않음(결과 null 또는 culprit null)', () => {
    const c = HANDOVER9_CASES.find((y) => y.id === 'WP_A_WING1')!;
    const x = run(`h3:${c.id}`, 'main', blamePlan(c.items));
    const sim = panelSim(x, c.firstFailure.beat);
    for (const limit of [0, 1, 5]) {
      const b = createBlameBudget(limit);
      const hb = blameHandover(x.level, x.plan, sim, 'wing', 39, { untilBeat: 45, budget: b })!;
      expect([hb.culprit, hb.handoverOk, hb.exhausted]).toEqual([null, false, true]);
      expect(b.exhausted).toBe(true);
      expect(b.used).toBeLessThanOrEqual(limit + FORCED_OVERSHOOT);
    }
    const s1 = B1_PHASE_CASES[0]!;
    const y = run(`h1:${s1.id}`, 'main', blamePlan(s1.items));
    const b = createBlameBudget(3);
    const s = blameSuspicion(y.level, y.plan, panelSim(y, 30), 30, { budget: b })!;
    expect([s.culprit, s.exhausted, b.exhausted]).toEqual([null, true, true]);
    const d = HOLD_MOVED_CASES.find((z) => z.id === 'DOUBLE_YAWN')!;
    const z = run(`h5:${d.id}`, 'main', blamePlan(d.items));
    const b3 = createBlameBudget(2);
    const bl = blameRoleCue(z.level, z.plan, panelSim(z, 46), 'jaw', { untilBeat: 46, budget: b3 })!;
    expect([bl.culprit, bl.culpritChange, bl.exhausted]).toEqual([null, null, true]);
    const pw = probeWheelStart(z.level, z.plan, panelSim(z, 46), 'jaw', 8, 'jawWheel', { budget: createBlameBudget(0) });
    expect(pw === null || pw.exhausted || (!pw.start && !pw.retune)).toBe(true);
    const t = PHASEFIXAT_CASES[0]!;
    const w = run(`h4:${t.id}`, 'main', blamePlan(t.items));
    const ei = w.plan.entries.findIndex((e) => e.beat === 4 && e.actor === 'mat');
    expect(probeRelink(w.level, w.plan, w.st, ei, 'wingArm', { roleId: 'wing', budget: createBlameBudget(0) })).toBeNull();
    const pr = probeRelink(w.level, w.plan, w.st, ei, 'wingArm', { roleId: 'wing', budget: createBlameBudget(1.25) })!;
    expect([pr.phaseFixAt, pr.exhausted]).toEqual([null, true]);
  });

  it('residual 이어 가기가 예산에 막히면 residualExhausted(모름) — 끝까지 찾으면 false', () => {
    const c = HOLD_MOVED_CASES.find((y) => y.id === 'DOUBLE_YAWN')!;
    const x = run(`h5:${c.id}`, 'main', blamePlan(c.items));
    const full = blameRoleCue(x.level, x.plan, panelSim(x, 46), 'jaw', { untilBeat: 46 })!;
    expect([full.residualExhausted, full.residual]).toEqual([false, null]);
    // 값 바꾸기 시험(3..10)은 하되 46 까지 이어 갈 예산은 없음
    const b = createBlameBudget(20);
    const cut = blameRoleCue(x.level, x.plan, panelSim(x, 46), 'jaw', { untilBeat: 46, budget: b })!;
    expect(cut.culpritChange).toEqual(full.culpritChange);
    expect([cut.residual, cut.residualExhausted]).toEqual([null, true]);
  });

  it('예산 없음 = 한도 무한 예산(같은 결과) · 같은 입력 두 번 → 같은 결과(blameRoleCue·blameSuspicion·blameHandover·probeRelink)', () => {
    const c = B1_PHASE_CASES[0]!;
    const x = run(`h1:${c.id}`, 'main', blamePlan(c.items));
    const sim = panelSim(x, c.failBeat);
    const inf = () => createBlameBudget(Infinity);
    expect(blameSuspicion(x.level, x.plan, sim, 30, { budget: inf() })).toEqual(blameSuspicion(x.level, x.plan, sim, 30));
    expect(blameRoleCue(x.level, x.plan, sim, 'jaw', { untilBeat: 30, budget: inf() })).toEqual(blameRoleCue(x.level, x.plan, sim, 'jaw', { untilBeat: 30 }));
    expect(blameHandover(x.level, x.plan, sim, 'wing', 31, { budget: inf() })).toEqual(blameHandover(x.level, x.plan, sim, 'wing', 31));
    expect(blameHandover(x.level, x.plan, sim, 'tail', 15)).toEqual(blameHandover(x.level, x.plan, sim, 'tail', 15));
    const t = PHASEFIXAT_CASES[0]!;
    const w = run(`h4:${t.id}`, 'main', blamePlan(t.items));
    const ei = w.plan.entries.findIndex((e) => e.beat === 4 && e.actor === 'mat');
    expect(probeRelink(w.level, w.plan, w.st, ei, 'wingArm', { roleId: 'wing', budget: inf() })).toEqual(probeRelink(w.level, w.plan, w.st, ei, 'wingArm', { roleId: 'wing' }));
  });
});

// ───────────── 저장 해법·성능 ─────────────

describe('저장 해법 22개: blameHandover·phaseFixAt 이 예외 없이 계약 불변식을 지킨다', () => {
  for (const sp of SOLUTIONS) {
    it(`${sp.id}(${sp.expect})`, () => {
      const x = run(`sol:${sp.id}`, sp.levelId, sp.plan);
      const f = x.r.outcome.failures[0];
      const until = f?.beat ?? x.level.totalBeats;
      const sim = panelSim(x, until);
      for (const rep of x.r.reports.slice(0, until))
        for (const h of rep.handovers) {
          const hb: HandoverBlame | null = blameHandover(x.level, sp.plan, sim, h.roleId, rep.beat, { untilBeat: until, budget: createBlameBudget() });
          if (h.ok) {
            expect(hb).toBeNull();
            continue;
          }
          expect(hb).not.toBeNull();
          if (hb!.culprit) {
            const r2 = simulate(x.level, applyHandoverEdit(sp.plan, hb!.culprit), { untilBeat: rep.beat });
            expect(okAt(r2, h.roleId, rep.beat)).toBe(true);
            expect(r2.reports.flatMap((y) => y.failures)).toEqual([]);
          }
          // 연결 예약을 같은 작동기로 다시 걸어 위상 처방 확인 — phaseFixAt 이 있으면 처음부터 교대 성공
          const ei = sp.plan.entries.findIndex((e) => e.action.type === 'attach' && e.beat < rep.beat && hb!.devices.actuators.includes((e.action as { actuator: string }).actuator));
          if (ei >= 0) {
            const att = sp.plan.entries[ei]!.action as Extract<Action, { type: 'attach' }>;
            const pr = probeRelink(x.level, sp.plan, x.st, ei, att.actuator, { roleId: h.roleId, handoverBeat: rep.beat });
            if (pr?.phaseFixAt) {
              const p2 = setAction(sp.plan, pr.phaseFixAt.beat, pr.phaseFixAt.actor, { type: 'tune', wheel: att.source, period: pr.phaseFixAt.period, phase: pr.phaseFixAt.phase });
              expect(okAt(simulate(x.level, p2, { judge: false, untilBeat: rep.beat }), h.roleId, rep.beat)).toBe(true);
            }
          }
        }
    });
  }
});

describe('성능: blameHandover·phaseFixAt 사례마다 < 300ms(3회 중 최솟값, 예산 없음)', () => {
  it('HANDOVER9_CASES·PHASEFIXAT_CASES', () => {
    const lines: string[] = [];
    for (const c of HANDOVER9_CASES) {
      const x = run(`h3:${c.id}`, c.levelId, blamePlan(c.items, c.levelId));
      const sim = panelSim(x, c.firstFailure.beat);
      const ms = bestMs(() => blameHandover(x.level, x.plan, sim, c.roleId, c.handoverBeat, { untilBeat: c.firstFailure.beat }));
      lines.push(`${c.id} ${ms.toFixed(1)}ms`);
      expect(ms).toBeLessThan(300);
    }
    for (const c of PHASEFIXAT_CASES) {
      const x = run(`h4:${c.id}`, 'main', blamePlan(c.items));
      const ei = x.plan.entries.findIndex((e) => e.beat === c.attach[0] && e.actor === c.attach[1]);
      const ms = bestMs(() => probeRelink(x.level, x.plan, x.st, ei, c.actuator, { roleId: c.roleId }));
      lines.push(`${c.id} ${ms.toFixed(1)}ms`);
      expect(ms).toBeLessThan(300);
    }
    console.log(`[perf9] ${lines.join(' · ')}`);
  });
});

void MAIN_B_ITEMS;
