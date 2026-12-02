/**
 * 10단계 계약 고정 (엔진 담당 1) — src/core/blame.ts(안내 전용, 판정 값·규칙 불변).
 *  - J1 편집 처방 공통 '고쳐짐' 기준: (i) 목표 고쳐짐 (ii) 원래 성공하던 다른 교대 유지 (iii) 편집 박..목표 박 판정 진행에 새 실패 없음
 *    (iv) 패널 실패 박까지 이어 간 첫 실패 박에 의심 한도 실패가 있고 그 박 의심이 원래보다 높으면 고쳐짐 아님 —
 *    probeWheelStart(각 시험)·probeRelink.phaseFixAt·blameHandover·blameRoleCue(culprit·묶음·culpritChange)·blameSuspicion 공통. 걸린 이유는 결과 필드로.
 *  - J3 값 바꾸기 선택: 같은 항목의 고쳐진 값 가운데 잔여 없음 > 잔여 박이 가장 늦음 > 먼저 시험, 조정 주기 순서 tunePeriodOrder(역할 필수 박 최소 주기의 배수 먼저).
 *  - J4 같은 박 동반 실패: 패널 실패 박의 원래 판정에도 있던 같은 사유·역할·배우 실패(그 패널의 다른 항목)는 '새 실패'가 아님 — coFailures·residual.coFailure.
 * 기대값의 근거: tests/fixtures/blamePlans.ts WHEELSRC10_CASES·PHASEFIX10_CASES·VALUE10_CASES·R80_CASE 의 why(규칙 손 셈).
 * 엔진이 낸 편집은 그 편집을 적용한 계획을 **처음부터** simulate 해 독립으로 확인한다.
 *
 * 10단계 계약 고정 (엔진 담당 2) — J2 blameHandover 후보 확장(파일 끝 'J2' 묶음):
 *  - 후보 장치 C = G ∪ {어떤 칸·자세로 그 부위 창에 닿을 수 있는(deviceWindowCells) 비고정 작동기 중 T 전 계획 항목이 대상으로 삼았거나(거부 포함)
 *    그 역할을 쥔 배우의 처음 작업대에 있거나 사전 배치된 것}.
 *  - 후보 무리 순서: rejected → device(의심스러운 연결 먼저) → insertTune → wheelStart → link → outside → insert → move.
 *  - 새 값: 연결 값 바꾸기(attach — 1~2칸)·창 밖 장치 칸 바꾸기·빠진 설치·연결·옮기기 넣기·박 옮기기(move). 모두 J1 고쳐짐·J3 값 고르기·패널 예산.
 *  - 기대값 근거: blamePlans.ts WHEELSRC10_J2·J2_CASES(검토관 새 적대 말뭉치 단일 실수 대표 — 설치·옮길 칸 4, 연결 대상 3, 빠뜨림 4)의 why.
 */
import { describe, expect, it } from 'vitest';
import {
  BLAME_PANEL_BUDGET,
  attachTargets,
  blameHandover,
  blameRoleCue,
  deviceWindowCells,
  handoverCandidateDevices,
  signalLinkOf,
  validateAction,
  type HandoverCandidate,
  type HandoverGroup,
  blameSuspicion,
  createBlameBudget,
  phaseFreeHandoverDevices,
  probeRelink,
  probeWheelStart,
  requiredMinPeriod,
  setAction,
  simulate,
  tunePeriodOrder,
  type Action,
  type BlameSim,
  type LevelData,
  type Plan,
  type RoleId,
  type SimResult,
} from '../src/core/index';
import { getLevel } from '../src/levels/index';
import {
  B1_NOTUNE_ITEMS,
  B1_PHASE_ITEMS,
  B1_WINGCELL_ITEMS,
  B1_WINGTUNE_ITEMS,
  B2_NOSTART_ITEMS,
  B2_REH1_ITEMS,
  BLAME8_CASES,
  BLAME_CASES,
  HANDOVER9_CASES,
  HOLD_MOVED_CASES,
  J2_CASES,
  LATENCY9_CASES,
  PHASEFIX10_CASES,
  PHASEFIXAT_CASES,
  R144_ITEMS,
  R155_ITEMS,
  R211_CASE,
  R31_ITEMS,
  R80_CASE,
  VALUE10_CASES,
  WHEELSRC10_CASES,
  WHEELSRC10_J2,
  blamePlan,
} from './fixtures/blamePlans';
import { MAIN_A_ITEMS, SOLUTIONS, editItems } from '../src/levels/solutions';

interface Run {
  level: LevelData;
  plan: Plan;
  r: SimResult;
  st: SimResult;
  /** 첫 실패 박(패널 박) — 실패가 없으면 null */
  Fp: number | null;
}
const runs = new Map<string, Run>();
function run(key: string, levelId: string, plan: Plan): Run {
  let v = runs.get(key);
  if (!v) {
    const level = getLevel(levelId);
    const r = simulate(level, plan);
    const st = simulate(level, plan, { judge: false });
    runs.set(key, (v = { level, plan, r, st, Fp: r.outcome.failures[0]?.beat ?? null }));
  }
  return v;
}
/** 패널이 넘기는 sim: 구조 states(계획 전체) + 판정 보고서(패널 박까지) */
const panelSim = (x: Run): BlameSim => ({ states: x.st.states, reports: x.r.reports.slice(0, x.Fp!) });

/** 역할별 첫 성공 교대 박 */
const okMap = (r: SimResult) => {
  const m = new Map<string, number>();
  for (const rep of r.reports) for (const h of rep.handovers) if (h.ok && !m.has(h.roleId)) m.set(h.roleId, rep.beat);
  return m;
};
const okAt = (r: SimResult, roleId: string, beat: number) => {
  const h = okMap(r).get(roleId);
  return h !== undefined && h <= beat;
};
const firstFail = (r: SimResult) => {
  const f = r.outcome.failures[0];
  return f ? { beat: f.beat, reasons: r.outcome.failures.filter((x) => x.beat === f.beat).map((x) => x.reason) } : null;
};
/** 그 역할 부위 큐가 h 박 뒤 처음 실패한 박 */
const cueFailAfter = (r: SimResult, roleId: string, h: number) => r.reports.find((x) => x.beat > h && x.cueChecks.some((c) => c.roleId === roleId && !c.ok))?.beat ?? null;

type Put = [beat: number, actor: string, action: Action | null];
const edit = (plan: Plan, puts: readonly Put[]): Plan => puts.reduce((p, [b, a, x]) => setAction(p, b, a, x), plan);
const tune = (wheel: string, period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
const start = (wheel: string): Action => ({ type: 'start', wheel });
/** blameHandover 후보 편집 → 계획 편집(빼기·바꾸기·넣기·가동 함께 넣기 · 10단계 J2 박 옮기기 = 원래 박 빼고 toBeat 에 같은 행동) */
const handoverPuts = (k: HandoverCandidate): Put[] => {
  if (k.change?.kind === 'move') return [[k.beat, k.actor, null], [k.change.toBeat, k.actor, k.action]];
  const puts: Put[] = k.removed ? [[k.beat, k.actor, null]] : [[k.beat, k.actor, k.action]];
  if (k.alsoStart) puts.push([k.alsoStart.beat, k.alsoStart.actor, start((k.action as { wheel: string }).wheel)]);
  return puts;
};

/**
 * J1 독립 확인: 편집을 처음부터 적용한 계획에서 (ii) 편집 박 뒤 원래 성공하던 교대가 그 박 이하에 모두 성공, (iii)·(iv) 편집 박..패널 박의 첫 실패가
 * '원래보다 높은 의심의 SUSPICION'이 아니고 목표 박 이하에 새 실패가 없음(패널 박의 같은 박 동반 실패 제외 — J4). 위반 목록을 돌려준다.
 */
function j1Violations(x: Run, puts: readonly Put[], targetBeat: number, ivChecked = true): string[] {
  const b = Math.min(...puts.map((p) => p[0]));
  const r2 = simulate(x.level, edit(x.plan, puts));
  const out: string[] = [];
  const now = okMap(r2);
  for (const [role, h] of okMap(x.r)) {
    if (h <= b) continue;
    const h2 = now.get(role);
    if (h2 === undefined || h2 > h) out.push(`교대 잃음 ${role}@${h}`);
  }
  const Fp = x.Fp!;
  const f = r2.outcome.failures.find((y) => y.beat >= b && y.beat <= Fp);
  if (f) {
    const n = f.beat;
    const origAt = n === Fp ? x.r.reports[Fp - 1]!.failures : [];
    const co = (y: { reason: string; roleId?: string; actorId?: string }) =>
      origAt.some((o) => o.reason === y.reason && (o.roleId ?? null) === (y.roleId ?? null) && (o.actorId ?? null) === (y.actorId ?? null));
    const fresh = r2.reports[n - 1]!.failures.filter((y) => !co(y));
    if (n <= targetBeat && fresh.length) out.push(`(iii) ${n} ${fresh[0]!.reason}`);
    else if (ivChecked && fresh.some((y) => y.reason === 'SUSPICION') && r2.reports[n - 1]!.suspicionAfter > x.r.reports[n - 1]!.suspicionAfter)
      out.push(`(iv) ${n} 의심 ${r2.reports[n - 1]!.suspicionAfter} > ${x.r.reports[n - 1]!.suspicionAfter}`);
  }
  return out;
}

describe('10단계 고정물 — 원래 판정 사실(처음부터 simulate)', () => {
  it.each(WHEELSRC10_CASES.map((c) => [c.id, c] as const))('%s: 첫 실패·원래 성공 교대·8박 턱 교대 실패 · 9단계 처방(5박 날개 4·0 + 7박 가동)을 따르면 턱은 살고 날개 교대를 잃음', (_id, c) => {
    const x = run(c.id, 'main', blamePlan(c.items));
    expect(firstFail(x.r)).toMatchObject({ beat: c.firstFailure.beat });
    expect(x.r.outcome.failures[0]).toMatchObject({ reason: 'MISSED_BUS', actorId: 'maknae' });
    expect([...okMap(x.r)].sort()).toEqual([...c.okHandovers].sort());
    expect(x.r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')?.ok).toBe(false);
    expect(x.st.states[7]!.wheels.wingWheel!.running).toBe(false); // 8박 시작에 날개 바퀴 멈춤
    const [tb, ta, tp, tq] = c.oldFix.tune;
    const old = simulate(x.level, edit(x.plan, [[tb, ta, tune('wingWheel', tp, tq)], [c.oldFix.start[0], c.oldFix.start[1], start('wingWheel')]]));
    expect(okAt(old, 'jaw', 8)).toBe(true);
    expect(okAt(old, c.lost[0], c.lost[1])).toBe(false);
  });

  it.each(PHASEFIX10_CASES.map((c) => [c.id, c] as const))('%s: 8박 시작에 날개 바퀴가 위상 2 로 돎 · 8박 턱 교대 실패 · 원래 성공 교대', (_id, c) => {
    const x = run(c.id, 'main', blamePlan(c.items));
    expect(x.r.outcome.failures[0]).toMatchObject({ beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' });
    expect([...okMap(x.r)].sort()).toEqual([...c.okHandovers].sort());
    expect(x.st.states[7]!.wheels.wingWheel).toMatchObject({ running: true, period: 4, phase: 2 });
  });

  it.each(VALUE10_CASES.map((c) => [c.id, c] as const))('%s: 첫 실패 · 기대 값과 9단계 값을 처음부터 적용한 결과(잔여 박)', (_id, c) => {
    const x = run(c.id, c.levelId, blamePlan(c.items, c.levelId));
    expect(x.r.outcome.failures[0]).toMatchObject(c.firstFailure);
    const e = x.plan.entries.find((y) => y.beat === c.expect.beat && y.actor === c.expect.actor)!;
    const w = (e.action as Extract<Action, { type: 'tune' }>).wheel;
    const good = simulate(x.level, edit(x.plan, [[c.expect.beat, c.expect.actor, tune(w, c.expect.period, c.expect.phase)]]));
    const old = simulate(x.level, edit(x.plan, [[c.expect.beat, c.expect.actor, tune(w, c.oldPick.period, c.oldPick.phase)]]));
    if (c.via === 'handover') {
      // 기대 값: 8박 교대 성공 · 끝까지 성공(잔여 없음) / 9단계 값: 교대는 성공하지만 잔여(10박 퇴장 뒤 큐 실패)로 멈춤
      expect(okAt(good, 'jaw', 8)).toBe(true);
      expect(good.outcome.success).toBe(true);
      expect(okAt(old, 'jaw', 8)).toBe(true);
      expect(firstFail(old)).toEqual({ beat: c.oldPick.residualBeat, reasons: ['POST_EXIT_CUE'] });
    } else {
      // 역할 큐(사전 설치 H = 0): 기대 값은 그 역할 큐가 8박에 다시 어긋남, 9단계 값은 6박에 — 기대 값의 잔여가 더 늦다
      expect(cueFailAfter(good, 'jaw', 0)).toBe(c.residualBeat);
      expect(cueFailAfter(old, 'jaw', 0)).toBe(c.oldPick.residualBeat);
      expect(c.residualBeat!).toBeGreaterThan(c.oldPick.residualBeat);
    }
  });

  it('R80: 36박 SUSPICION + POST_EXIT_CUE(턱) · 12박 설치를 빼면 36박엔 같은 턱 POST_EXIT_CUE 만 남고 의심 < 한도 · 둘 다 빼면 성공', () => {
    const x = run('R80', 'main', blamePlan(R80_CASE.items));
    expect(firstFail(x.r)).toEqual({ beat: 36, reasons: ['SUSPICION', 'POST_EXIT_CUE'] });
    expect(x.r.outcome.failures.find((f) => f.reason === 'POST_EXIT_CUE')).toMatchObject({ beat: 36, roleId: 'jaw' });
    const noTail = simulate(x.level, edit(x.plan, [[12, 'dul', null]]));
    expect(noTail.reports[35]!.failures.map((f) => [f.reason, f.roleId])).toEqual([['POST_EXIT_CUE', 'jaw']]);
    expect(noTail.reports[35]!.suspicionAfter).toBeLessThan(x.level.suspicionLimit);
    expect(cueFailAfter(noTail, 'tail', 15) ?? 99).toBeGreaterThan(36); // 꼬리 큐는 36박까지 통과
    expect(simulate(x.level, edit(x.plan, [[12, 'dul', null], [16, 'mat', null]])).outcome.success).toBe(true);
  });
});

describe('J1 probeWheelStart — 멈춘 바퀴 시험도 교대 보존·판정 진행 기준을 통과해야 고쳐짐', () => {
  for (const c of WHEELSRC10_CASES) {
    it(`${c.id}: 가동·위상 바꾸기 시험 중 고쳐짐 없음(start·retune null) · 9단계 처방은 rejected(breaks ${c.lost.join('@')}) · 독립 확인`, () => {
      const x = run(c.id, 'main', blamePlan(c.items));
      for (const budget of [undefined, createBlameBudget()]) {
        const p = probeWheelStart(x.level, x.plan, panelSim(x), 'jaw', 8, 'wingWheel', { untilBeat: x.Fp!, ...(budget ? { budget } : {}) })!;
        expect([p.start, p.retune, p.relinked, p.check]).toEqual([null, null, null, null]);
        expect(p.exhausted).toBe(false);
        // 첫 rejected = 9단계 처방(5박 맏이 4·0 + 7박 막내 가동) — 이유 breaks = 잃는 교대
        expect(p.rejected[0]).toMatchObject({
          kind: 'retune',
          retune: { beat: c.oldFix.tune[0], actor: c.oldFix.tune[1], period: c.oldFix.tune[2], phase: c.oldFix.tune[3] },
          start: { beat: c.oldFix.start[0], actor: c.oldFix.start[1] },
          why: 'breaks',
          breaks: { roleId: c.lost[0], beat: c.lost[1] },
        });
        // 독립: 버린 시험마다 처음부터 적용 → 8박 턱 교대는 성공(i)하지만 J1 위반(교대 잃음)
        for (const rj of p.rejected) {
          const puts: Put[] = [[rj.start.beat, rj.start.actor, start('wingWheel')]];
          if (rj.retune) puts.unshift([rj.retune.beat, rj.retune.actor, tune('wingWheel', rj.retune.period, rj.retune.phase)]);
          const r2 = simulate(x.level, edit(x.plan, puts));
          expect(okAt(r2, 'jaw', 8)).toBe(true);
          expect(j1Violations(x, puts, 8)).toContain(`교대 잃음 ${rj.breaks!.roleId}@${rj.breaks!.beat}`);
        }
      }
    });
  }

  it('WHEELSRC10 전부: blameHandover 가 고쳐짐으로 내는 편집이 있으면 처음부터 적용해 8박 턱 교대 성공·교대 잃음 0(J2 후보 확장과 무관한 불변식)', () => {
    for (const c of WHEELSRC10_CASES) {
      const x = run(c.id, 'main', blamePlan(c.items));
      const hb = blameHandover(x.level, x.plan, panelSim(x), 'jaw', 8, { untilBeat: x.Fp!, budget: createBlameBudget() })!;
      // 멈춘 바퀴 갈래(3)는 probeWheelStart 의 고쳐짐만 재사용 — 버린 retune(9단계 처방)을 culprit 으로 되살리지 않는다
      expect(hb.candidates.some((k) => k.alsoStart && k.fixes === true && k.change?.kind === 'tune' && k.change.phase === 0 && k.beat === 5)).toBe(false);
      if (!hb.culprit) continue;
      const puts = handoverPuts(hb.culprit);
      expect(okAt(simulate(x.level, edit(x.plan, puts)), 'jaw', 8), c.id).toBe(true);
      expect(j1Violations(x, puts, 8), c.id).toEqual([]);
    }
  });

  it('고쳐진 멈춘 바퀴 처방(8단계 B2_NOSTART·B2_REH1)은 그대로 · check(잔여·동반 실패·중단) · 처음부터 적용해 교대 성공·교대 잃음 0·의심 앞당김 0', () => {
    const cases = [
      { id: 'B2_NOSTART', levelId: 'main', items: B2_NOSTART_ITEMS, role: 'tail' as RoleId, T: 19, wheel: 'tailWheel' },
      { id: 'B2_REH1', levelId: 'rehearsal1', items: B2_REH1_ITEMS, role: 'jaw' as RoleId, T: 8, wheel: 'jawWheel' },
    ];
    for (const c of cases) {
      const x = run(c.id, c.levelId, blamePlan(c.items, c.levelId));
      const p = probeWheelStart(x.level, x.plan, panelSim(x), c.role, c.T, c.wheel, { untilBeat: x.Fp!, budget: createBlameBudget() })!;
      expect(p.start ?? p.retune, c.id).not.toBeNull();
      expect(p.check, c.id).toMatchObject({ breaks: null, failure: null, raised: null });
      const puts: Put[] = [];
      if (p.start) puts.push([p.start.beat, p.start.actor, start(c.wheel)]);
      if (p.retune) puts.push([p.retune.beat, p.retune.actor, tune(c.wheel, p.retune.period, p.retune.phase)], [p.retune.start.beat, p.retune.start.actor, start(c.wheel)]);
      const r2 = simulate(x.level, edit(x.plan, puts));
      expect(okAt(r2, c.role, c.T), c.id).toBe(true);
      expect(j1Violations(x, puts, c.T, !p.check!.cut), c.id).toEqual([]);
    }
  });
});

describe('J1 probeRelink.phaseFixAt — 위상 편집도 교대 보존·판정 진행 기준', () => {
  for (const c of PHASEFIX10_CASES) {
    it(`${c.id}: 가정 위상 0 은 있지만 실제 편집(5박 조정·빈 칸 넣기 위상 0)은 모두 ${c.lost.join('@')} 를 잃어 phaseFixAt = null · rejected 이유 breaks`, () => {
      const x = run(c.id, 'main', blamePlan(c.items));
      const ei = x.plan.entries.findIndex((e) => e.beat === c.attach[0] && e.actor === c.attach[1] && e.action.type === 'attach');
      for (const budget of [undefined, createBlameBudget()]) {
        const pr = probeRelink(x.level, x.plan, panelSim(x), ei, c.actuator, { roleId: 'jaw', handoverBeat: 8, untilBeat: x.Fp!, ...(budget ? { budget } : {}) })!;
        expect(pr.attachOk).toBe(true);
        expect(pr.handoverOk).toBe(false);
        expect(pr.phaseFix).toEqual(c.phaseFix);
        expect([pr.phaseFixAt, pr.phaseFixCheck, pr.exhausted]).toEqual([null, null, false]);
        expect(pr.phaseFixRejected.map((r) => ({ beat: r.beat, actor: r.actor, kind: r.kind, phase: r.phase, why: r.why, breaks: r.breaks }))).toEqual(
          c.rejected.map((r) => ({ ...r, why: 'breaks', breaks: { roleId: c.lost[0], beat: c.lost[1], origOk: true } })), // 12단계 [L2] (b): 원래 성공하던 날개 교대를 잃음
        );
        // 독립: 버린 편집(옮겨 걸기 = 같은 작동기 + 조정)을 처음부터 → 8박 턱 성공, 날개 교대 잃음
        const a = x.plan.entries[ei]!.action;
        for (const rj of pr.phaseFixRejected) {
          const puts: Put[] = [
            [c.attach[0], c.attach[1], a],
            [rj.beat, rj.actor, tune('wingWheel', rj.period, rj.phase)],
          ];
          expect(okAt(simulate(x.level, edit(x.plan, puts)), 'jaw', 8)).toBe(true);
          expect(j1Violations(x, puts, 8)).toContain(`교대 잃음 ${c.lost[0]}@${c.lost[1]}`);
        }
      }
    });
  }

  it('9단계 PHASEFIXAT_CASES: phaseFixAt 그대로 · phaseFixCheck 통과(breaks·failure·raised 없음) · 처음부터 적용해 교대 성공·교대 잃음 0·의심 앞당김 0', () => {
    for (const c of PHASEFIXAT_CASES) {
      const x = run(`pf9:${c.id}`, 'main', blamePlan(c.items));
      const ei = x.plan.entries.findIndex((e) => e.beat === c.attach[0] && e.actor === c.attach[1] && e.action.type === 'attach');
      const pr = probeRelink(x.level, x.plan, panelSim(x), ei, c.actuator, { roleId: c.roleId, handoverBeat: c.handoverBeat, untilBeat: x.Fp!, budget: createBlameBudget() })!;
      expect(pr.phaseFixAt, c.id).toMatchObject(c.phaseFixAt);
      expect(pr.phaseFixCheck, c.id).toMatchObject({ breaks: null, failure: null, raised: null });
      const a = x.plan.entries[ei]!.action as Extract<Action, { type: 'attach' }>;
      const puts: Put[] = [
        [c.attach[0], c.attach[1], { ...a, actuator: c.actuator }],
        [pr.phaseFixAt!.beat, pr.phaseFixAt!.actor, tune(a.source, pr.phaseFixAt!.period, pr.phaseFixAt!.phase)],
      ];
      expect(okAt(simulate(x.level, edit(x.plan, puts)), c.roleId, c.handoverBeat), c.id).toBe(true);
      expect(j1Violations(x, puts, c.handoverBeat, !pr.phaseFixCheck!.cut), c.id).toEqual([]);
    }
  });
});

describe('J1 blameRoleCue — (iii) 교대 전 편집도 판정 진행으로 확인 · 가벼운 확인(residual false)의 미확인 표시', () => {
  it('DOUBLE_YAWN(교대 8박 전 3박 조정의 값 바꾸기): 기본 = (iii)·(iv) 확인(failureUnchecked·raisedUnchecked false) · residual false = 같은 지목, 미확인 둘 다 true', () => {
    const c = HOLD_MOVED_CASES.find((y) => y.id === 'DOUBLE_YAWN')!;
    const x = run('DOUBLE_YAWN', 'main', blamePlan(c.items));
    const full = blameRoleCue(x.level, x.plan, panelSim(x), 'jaw', { untilBeat: x.Fp! })!;
    expect(full.culpritChange).toMatchObject({ beat: 3, actor: 'maknae', change: c.culpritChange!.change });
    expect([full.failureUnchecked, full.raisedUnchecked]).toEqual([false, false]);
    const light = blameRoleCue(x.level, x.plan, panelSim(x), 'jaw', { untilBeat: x.Fp!, residual: false })!;
    expect(light.culpritChange).toMatchObject({ beat: 3, actor: 'maknae', change: c.culpritChange!.change });
    expect([light.failureUnchecked, light.raisedUnchecked, light.residual]).toEqual([true, true, null]);
    // 독립: 값 바꾸기를 처음부터 → 끝까지 성공(해법 A)
    expect(simulate(x.level, edit(x.plan, [[3, 'maknae', tune('jawWheel', 4, 0)]])).outcome.success).toBe(true);
  });

  it('R80 꼬리·턱: 지목이 교대 뒤 편집이라 (iii) 은 같은 진행에서 확인(failureUnchecked false) · Fp 까지 이어 가 (iv) 확인(raisedUnchecked false)', () => {
    const x = run('R80', 'main', blamePlan(R80_CASE.items));
    for (const role of ['tail', 'jaw'] as const) {
      const bl = blameRoleCue(x.level, x.plan, panelSim(x), role, { untilBeat: 36 })!;
      expect([bl.failureUnchecked, bl.raisedUnchecked], role).toEqual([false, false]);
    }
  });
});

describe('J3 값 바꾸기 선택 — 잔여 없음 > 잔여 박이 늦음 > 먼저 시험 · 조정 주기 순서', () => {
  it('requiredMinPeriod·tunePeriodOrder: 턱 4·꼬리 2·날개 4 — 역할 필수 박 최소 주기의 배수인 허용 주기 먼저(무리마다 지금 주기 먼저)', () => {
    const lv = getLevel('main');
    const role = (id: string) => lv.roles.find((r) => r.id === id)!;
    expect(['jaw', 'tail', 'wing'].map((id) => requiredMinPeriod(role(id)))).toEqual([4, 2, 4]);
    expect(requiredMinPeriod({ required: { period: 4, residues: [0, 2] } })).toBe(2);
    expect(requiredMinPeriod({ required: { period: 6, residues: [1] } })).toBe(6);
    expect(tunePeriodOrder(lv, 'jawWheel', 2, 'jaw')).toEqual([4, 2]); // 2 는 4 의 배수가 아님 → 뒤로
    expect(tunePeriodOrder(lv, 'jawWheel', 4, 'jaw')).toEqual([4, 2]);
    expect(tunePeriodOrder(lv, 'tailWheel', 2, 'tail')).toEqual([2, 4]); // 둘 다 2 의 배수 → 지금 주기 먼저
    expect(tunePeriodOrder(lv, 'tailWheel', 4, 'tail')).toEqual([4, 2]);
    expect(tunePeriodOrder(lv, 'wingWheel', 2, null)).toEqual([2, 4]); // 역할 모름 → 9단계 순서
  });

  for (const c of VALUE10_CASES.filter((y) => y.via === 'handover')) {
    it(`${c.id}: blameHandover culprit = ${c.expect.beat}박 조정을 ${c.expect.period}·${c.expect.phase} 로(잔여 없음) — 9단계의 ${c.oldPick.period}·${c.oldPick.phase}(잔여 ${c.oldPick.residualBeat}박)가 아님`, () => {
      const x = run(c.id, c.levelId, blamePlan(c.items, c.levelId));
      for (const budget of [undefined, createBlameBudget()]) {
        const hb = blameHandover(x.level, x.plan, panelSim(x), 'jaw', 8, { untilBeat: x.Fp!, ...(budget ? { budget } : {}) })!;
        expect(hb.culprit).toMatchObject({ beat: c.expect.beat, actor: c.expect.actor, removed: false, inserted: false, change: { kind: 'tune', period: c.expect.period, phase: c.expect.phase } });
        expect(hb.residual).toBeNull();
        expect(hb.residualExhausted).toBe(false);
        // 시험 순서: 7박 빼기(✗) → 주기 4 먼저(4·0 이 첫 값 — 그 박 시작 값 4·x 는 빼기와 같아 뺌) → 잔여 없음이라 그 묶음 남은 값(2·0 포함)은 시험하지 않음
        const tested = hb.candidates.filter((k) => k.tested).map((k) => (k.removed ? `${k.beat}-` : `${k.beat}:${k.change?.kind === 'tune' ? `${k.change.period}·${k.change.phase}` : '?'}`));
        expect(tested).toEqual([`${c.expect.beat}-`, `${c.expect.beat}:${c.expect.period}·${c.expect.phase}`]);
        expect(hb.candidates.find((k) => k.change?.kind === 'tune' && k.change.period === c.oldPick.period && k.change.phase === c.oldPick.phase)?.tested).toBe(false);
      }
    });
  }

  it('R149: blameRoleCue 턱 culpritChange = 3박 조정을 4·0 으로(잔여 8박) — 2·0(잔여 6박)보다 잔여가 늦은 값 · 예산 48 에서도 같음', () => {
    const c = VALUE10_CASES.find((y) => y.id === 'R149')!;
    const x = run('R149', 'rehearsal2', blamePlan(c.items, 'rehearsal2'));
    for (const budget of [undefined, createBlameBudget()]) {
      const bl = blameRoleCue(x.level, x.plan, panelSim(x), 'jaw', { untilBeat: x.Fp!, ...(budget ? { budget } : {}) })!;
      expect([bl.handoverBeat, bl.failBeat, bl.failKind]).toEqual([0, 4, 'required']);
      expect([bl.culprit, bl.culpritGroup]).toEqual([null, null]);
      expect(bl.culpritChange).toMatchObject({ beat: 3, actor: 'maknae', change: { kind: 'tune', period: 4, phase: 0 } });
      expect(bl.residual).toEqual({ beat: c.residualBeat, kind: 'required' });
      expect(bl.raisedUnchecked).toBe(false);
    }
  });
});

describe('J4 같은 박 동반 실패 — 패널 실패 박의 원래에도 있던 같은 사유·역할·배우 실패는 새 실패가 아님', () => {
  it('R80 의심 항목(I-c): 꼬리 culprit = 12박 설치 빼기 · culpritSuspicion.ok(36박 의심 < 한도) · coFailures = 36박 턱 POST_EXIT_CUE — trackSuspicion 유무가 지목을 바꾸지 않음', () => {
    const x = run('R80', 'main', blamePlan(R80_CASE.items));
    const t = R80_CASE.tail;
    for (const budget of [undefined, createBlameBudget()]) {
      const bl = blameRoleCue(x.level, x.plan, panelSim(x), 'tail', { untilBeat: 36, trackSuspicion: true, ...(budget ? { budget } : {}) })!;
      expect([bl.handoverBeat, bl.failBeat]).toEqual([t.handoverBeat, t.failBeat]);
      expect(bl.culprit).toMatchObject({ beat: t.culprit.beat, actor: t.culprit.actor, action: { type: t.culprit.type } });
      expect(bl.culpritSuspicion).toMatchObject({ beat: 36, ok: true });
      expect(bl.culpritSuspicion!.after!).toBeLessThan(x.level.suspicionLimit);
      expect(bl.coFailures).toEqual([t.coFailure]);
    }
    const plain = blameRoleCue(x.level, x.plan, panelSim(x), 'tail', { untilBeat: 36 })!;
    expect(plain.culprit).toMatchObject({ beat: t.culprit.beat, actor: t.culprit.actor });
    expect(plain.coFailures).toEqual([t.coFailure]);
  });

  it('R80 턱 항목: culprit = 16박 조정 빼기 · blameSuspicion(prefer 12박 둘째) culprit 12박 빼기와 동반 실패 36박 턱 POST_EXIT_CUE', () => {
    const x = run('R80', 'main', blamePlan(R80_CASE.items));
    const j = blameRoleCue(x.level, x.plan, panelSim(x), 'jaw', { untilBeat: 36 })!;
    expect([j.handoverBeat, j.failBeat, j.failKind]).toEqual([R80_CASE.jaw.handoverBeat, R80_CASE.jaw.failBeat, 'hold']);
    expect(j.culprit).toMatchObject({ beat: 16, actor: 'mat', action: { type: 'tune' } });
    const sb = blameSuspicion(x.level, x.plan, panelSim(x), 36, { prefer: [{ beat: 12, actor: 'dul' }] })!;
    expect(sb.culprit).toMatchObject({ beat: 12, actor: 'dul', change: null, inserted: false });
    expect(sb.coFailures).toEqual([{ beat: 36, reason: 'POST_EXIT_CUE', roleId: 'jaw' }]);
  });

  it('동반 실패는 패널 실패 박에서만: 패널 박 앞 박(36 < 37)의 실패는 새 실패 — R80 을 untilBeat 37 로 부르면 Fp 는 여전히 원래 첫 실패 박 36', () => {
    const x = run('R80', 'main', blamePlan(R80_CASE.items));
    const sim: BlameSim = { states: x.st.states, reports: x.r.reports.slice(0, 37) };
    const bl = blameRoleCue(x.level, x.plan, sim, 'tail', { untilBeat: 37, trackSuspicion: true })!;
    expect(bl.coFailures.every((f) => f.beat === 36)).toBe(true);
  });
});

/** 고정물 전체 — 패널 하나(첫 실패 박)마다 엔진이 '고쳐짐'으로 낸 모든 편집 */
function fixtureRuns(): Array<{ id: string; x: Run }> {
  const list: Array<{ id: string; levelId: string; plan: Plan }> = [
    ...BLAME_CASES.map((c) => ({ id: `B7:${c.id}`, levelId: 'main', plan: blamePlan(c.items) })),
    ...BLAME8_CASES.map((c) => ({ id: `B8:${c.id}`, levelId: c.levelId ?? 'main', plan: blamePlan(c.items, c.levelId ?? 'main') })),
    ...HANDOVER9_CASES.map((c) => ({ id: `H9:${c.id}`, levelId: c.levelId, plan: blamePlan(c.items, c.levelId) })),
    ...HOLD_MOVED_CASES.map((c) => ({ id: `HM:${c.id}`, levelId: c.levelId, plan: blamePlan(c.items, c.levelId) })),
    ...PHASEFIXAT_CASES.map((c) => ({ id: `PF9:${c.id}`, levelId: 'main', plan: blamePlan(c.items) })),
    ...LATENCY9_CASES.map((c) => ({ id: `L9:${c.id}`, levelId: 'main', plan: blamePlan(c.items) })),
    ...[
      ['B1_PHASE', B1_PHASE_ITEMS],
      ['B1_NOTUNE', B1_NOTUNE_ITEMS],
      ['B1_WINGCELL', B1_WINGCELL_ITEMS],
      ['B1_WINGTUNE', B1_WINGTUNE_ITEMS],
      ['R144', R144_ITEMS],
      ['R155', R155_ITEMS],
      ['R31', R31_ITEMS],
    ].map(([id, items]) => ({ id: `B1:${id as string}`, levelId: 'main', plan: blamePlan(items as never) })),
    { id: 'R211', levelId: 'main', plan: blamePlan(R211_CASE.items) },
    ...WHEELSRC10_CASES.map((c) => ({ id: c.id, levelId: 'main', plan: blamePlan(c.items) })),
    ...PHASEFIX10_CASES.map((c) => ({ id: c.id, levelId: 'main', plan: blamePlan(c.items) })),
    ...VALUE10_CASES.map((c) => ({ id: c.id, levelId: c.levelId, plan: blamePlan(c.items, c.levelId) })),
    { id: 'R80', levelId: 'main', plan: blamePlan(R80_CASE.items) },
    ...J2_CASES.map((c) => ({ id: `J2:${c.id}`, levelId: c.levelId, plan: blamePlan(c.items, c.levelId) })),
  ];
  return list.map((y) => ({ id: y.id, x: run(y.id, y.levelId, y.plan) })).filter((y) => y.x.Fp !== null);
}

interface Claim {
  src: string;
  puts: Put[];
  target: number;
  /** (iv) 를 엔진이 확인했나(예산 cut·미확인이면 (iv) 는 보지 않음) */
  iv: boolean;
  goal: { kind: 'handover'; role: string; beat: number } | { kind: 'cue'; role: string; beat: number; H: number } | { kind: 'susp'; beat: number };
}

/** 패널 하나에서 엔진 지목 함수(패널과 같은 쓰임: untilBeat = 패널 박, 예산 48)가 '고쳐짐'으로 낸 편집 */
function claimsOf(x: Run): Claim[] {
  const out: Claim[] = [];
  const Fp = x.Fp!;
  const sim = panelSim(x);
  const susp = x.r.reports[Fp - 1]!.failures.some((f) => f.reason === 'SUSPICION');
  for (const role of x.level.roles.map((r) => r.id)) {
    const bl = blameRoleCue(x.level, x.plan, sim, role, { untilBeat: Fp, maxSims: 8, maxSimBeats: 160, budget: createBlameBudget(), ...(susp ? { trackSuspicion: true } : {}) });
    if (bl) {
      const goal = { kind: 'cue' as const, role, beat: bl.failBeat, H: bl.handoverBeat };
      const iv = !bl.raisedUnchecked;
      if (bl.culprit) out.push({ src: `roleCue ${role}`, puts: [[bl.culprit.beat, bl.culprit.actor, null]], target: bl.failBeat, iv, goal });
      else if (bl.culpritGroup)
        out.push({ src: `roleGroup ${role}`, puts: [bl.culpritGroup.lead, ...bl.culpritGroup.restatements].map((k) => [k.beat, k.actor, null] as Put), target: bl.failBeat, iv, goal });
      else if (bl.culpritChange) out.push({ src: `roleChange ${role}`, puts: [[bl.culpritChange.beat, bl.culpritChange.actor, bl.culpritChange.action]], target: bl.failBeat, iv, goal });
    }
    for (let T = 1; T <= Fp; T++) {
      const hc = x.r.reports[T - 1]!.handovers.find((h) => h.roleId === role);
      if (!hc) continue;
      if (hc.ok) break;
      const goal = { kind: 'handover' as const, role, beat: T };
      const hb = blameHandover(x.level, x.plan, sim, role, T, { untilBeat: Fp, budget: createBlameBudget() });
      if (hb?.culprit) out.push({ src: `handover ${role}@${T} ${hb.culprit.group ?? ''}`, puts: handoverPuts(hb.culprit), target: T, iv: !hb.residualExhausted, goal });
      const dev = phaseFreeHandoverDevices(x.level, x.plan, x.st.states, role, T);
      for (const w of dev.wheels) {
        if (x.st.states[T - 1]!.wheels[w]?.running) continue;
        const p = probeWheelStart(x.level, x.plan, sim, role, T, w, { untilBeat: Fp, budget: createBlameBudget() });
        if (p?.start) out.push({ src: `wheelStart ${role}@${T}`, puts: [[p.start.beat, p.start.actor, start(w)]], target: T, iv: !p.check!.cut, goal });
        if (p?.retune)
          out.push({
            src: `wheelRetune ${role}@${T}`,
            puts: [
              [p.retune.beat, p.retune.actor, tune(w, p.retune.period, p.retune.phase)],
              [p.retune.start.beat, p.retune.start.actor, start(w)],
            ],
            target: T,
            iv: !p.check!.cut,
            goal,
          });
      }
      x.plan.entries.forEach((e, i) => {
        if (e.action.type !== 'attach' || e.beat >= T || !dev.actuators.includes(e.action.actuator)) return;
        const pr = probeRelink(x.level, x.plan, sim, i, e.action.actuator, { roleId: role, handoverBeat: T, untilBeat: Fp, budget: createBlameBudget() });
        if (!pr?.phaseFixAt) return;
        const at = pr.phaseFixAt;
        out.push({ src: `phaseFixAt ${role}@${T}`, puts: [[e.beat, e.actor, e.action], [at.beat, at.actor, tune(e.action.source, at.period, at.phase)]], target: T, iv: !pr.phaseFixCheck!.cut, goal });
      });
      break;
    }
  }
  if (susp) {
    const sb = blameSuspicion(x.level, x.plan, sim, Fp, { budget: createBlameBudget() });
    if (sb?.culprit) {
      const k = sb.culprit;
      out.push({ src: 'suspicion', puts: k.change || k.inserted ? [[k.beat, k.actor, k.action]] : [[k.beat, k.actor, null]], target: Fp, iv: true, goal: { kind: 'susp', beat: Fp } });
    }
  }
  return out;
}

describe('불변식(고정물 전체): 엔진이 고쳐짐으로 낸 모든 편집을 처음부터 적용 → 목표 달성 · 교대 잃음 0 · 목표 박 이하 새 실패 0 · 의심 앞당김 0', () => {
  it('BLAME_CASES·BLAME8·HANDOVER9·HOLD_MOVED·PHASEFIXAT·LATENCY9·B1·R144/R155/R31·R211 + 10단계 새 고정물(J2_CASES 포함)', () => {
    const bad: string[] = [];
    let n = 0;
    for (const { id, x } of fixtureRuns()) {
      for (const c of claimsOf(x)) {
        n++;
        const r2 = simulate(x.level, edit(x.plan, c.puts));
        if (c.goal.kind === 'handover' && !okAt(r2, c.goal.role, c.goal.beat)) bad.push(`${id} ${c.src}: 목표 교대 실패`);
        if (c.goal.kind === 'cue') {
          const g = c.goal;
          const h = g.H === 0 ? 0 : okMap(r2).get(g.role);
          const f2 = h === undefined ? null : cueFailAfter(r2, g.role, h);
          if (h === undefined || (f2 !== null && f2 <= g.beat)) bad.push(`${id} ${c.src}: 역할 큐가 ${g.beat}박까지 통과하지 않음`);
        }
        if (c.goal.kind === 'susp' && r2.reports[c.goal.beat - 1]!.suspicionAfter >= x.level.suspicionLimit) bad.push(`${id} ${c.src}: 의심 한도`);
        for (const v of j1Violations(x, c.puts, c.target, c.iv)) bad.push(`${id} ${c.src}: ${v}`);
      }
    }
    expect(n).toBeGreaterThan(60);
    expect(bad).toEqual([]);
  }, 240_000);
});

describe('결정성 — 같은 입력·같은 남은 예산이면 같은 결과와 같은 사용량', () => {
  it('WHEEL_A probeWheelStart · X74 blameHandover · R149·R80 blameRoleCue · A_RUN probeRelink 두 번', () => {
    const a = run('WHEEL_A', 'main', blamePlan(WHEELSRC10_CASES[0]!.items));
    const v = VALUE10_CASES[0]!;
    const xv = run(v.id, v.levelId, blamePlan(v.items, v.levelId));
    const r149 = VALUE10_CASES[2]!;
    const xr = run('R149', 'rehearsal2', blamePlan(r149.items, 'rehearsal2'));
    const x80 = run('R80', 'main', blamePlan(R80_CASE.items));
    const pf = PHASEFIX10_CASES[0]!;
    const xp = run(pf.id, 'main', blamePlan(pf.items));
    const ei = xp.plan.entries.findIndex((e) => e.beat === pf.attach[0] && e.actor === pf.attach[1] && e.action.type === 'attach');
    const once = () => {
      const b = createBlameBudget();
      return JSON.stringify([
        probeWheelStart(a.level, a.plan, panelSim(a), 'jaw', 8, 'wingWheel', { untilBeat: a.Fp!, budget: b }),
        blameHandover(xv.level, xv.plan, panelSim(xv), 'jaw', 8, { untilBeat: xv.Fp!, budget: b }),
        blameRoleCue(xr.level, xr.plan, panelSim(xr), 'jaw', { untilBeat: xr.Fp!, budget: b }),
        blameRoleCue(x80.level, x80.plan, panelSim(x80), 'tail', { untilBeat: 36, trackSuspicion: true, budget: b }),
        probeRelink(xp.level, xp.plan, panelSim(xp), ei, pf.actuator, { roleId: 'jaw', handoverBeat: 8, untilBeat: xp.Fp!, budget: b }),
        b,
      ]);
    };
    expect(once()).toBe(once());
  });
});

// ═════════════════════════ 10단계 [J2] blameHandover 후보 확장 (엔진 담당 2) ═════════════════════════

/** 후보 무리 시험 순서(HandoverGroup 계약) */
const GROUP_ORDER: readonly HandoverGroup[] = ['rejected', 'device', 'insertTune', 'wheelStart', 'link', 'outside', 'insert', 'move'];
const sameCell = (a: { r: number; c: number }, b: { r: number; c: number }) => a.r === b.r && a.c === b.c;

describe('J2 blameHandover — 엉뚱한 바퀴 연결(WHEELSRC10): 다른 교대를 잃는 처방 대신 연결 바퀴 바꾸기', () => {
  for (const c of WHEELSRC10_CASES) {
    const ex = WHEELSRC10_J2[c.id];
    it(`${c.id}: ${ex ? `culprit = ${ex.beat}박 막내 연결 동력원 → 턱 바퀴(한 칸 — 무리 device, 의심스러운 연결)` : '단정 없음(실수 여럿 — culprit 없음)'} · 처음부터 적용해 8박 턱 교대 성공·교대 잃음 0`, () => {
      const x = run(c.id, 'main', blamePlan(c.items));
      const b = createBlameBudget();
      const hb = blameHandover(x.level, x.plan, panelSim(x), 'jaw', 8, { untilBeat: x.Fp!, budget: b })!;
      expect(hb.devices.actuators).toEqual([ex?.actuator ?? 'jawFan']); // G = 날개 바퀴에 걸린 턱 장치(Y210 은 해법 B 의 턱 부채)
      if (!ex) {
        expect(hb.culprit).toBeNull();
        return;
      }
      const k = hb.culprit!;
      expect([k.group, k.beat, k.actor, k.removed, k.inserted]).toEqual(['device', ex.beat, 'maknae', false, false]);
      expect(k.change).toEqual({ kind: 'attach', tool: ex.tool, source: 'jawWheel', actuator: ex.actuator, changed: ['source'] });
      expect(k.action).toEqual({ type: 'attach', tool: ex.tool, source: 'jawWheel', actuator: ex.actuator });
      // 9단계 처방(5박 날개 바퀴 위상 + 7박 가동)은 culprit 이 아니다 — 다른 교대를 잃는 편집은 어느 무리에서도 고쳐짐이 아님
      expect(hb.candidates.filter((y) => y.fixes === true)).toEqual([k]);
      const r2 = simulate(x.level, edit(x.plan, handoverPuts(k)));
      expect(okAt(r2, 'jaw', 8)).toBe(true);
      expect(j1Violations(x, handoverPuts(k), 8, !hb.residualExhausted)).toEqual([]);
      for (const [role, h] of c.okHandovers) expect(okAt(r2, role, h), `${role}@${h}`).toBe(true);
      if (c.id === 'WHEEL_A' || c.id === 'WHEEL_B') expect(r2.outcome.success).toBe(true); // 해법 A·B 그 자체
      expect(b.used).toBeLessThanOrEqual(BLAME_PANEL_BUDGET + 4);
    });
  }
});

describe('J2 blameHandover — 검토관 새 적대 말뭉치 단일 실수 대표(설치·옮길 칸 · 연결 대상 · 빠뜨림)', () => {
  it('대표 수: 설치·옮길 칸 ≥ 3 · 연결 대상 ≥ 3 · 빠뜨림 ≥ 3', () => {
    const n = (k: string[]) => J2_CASES.filter((c) => k.includes(c.kind)).length;
    expect(n(['설치 칸', '옮길 칸'])).toBeGreaterThanOrEqual(3);
    expect(n(['연결 대상'])).toBeGreaterThanOrEqual(3);
    expect(n(['빠뜨림'])).toBeGreaterThanOrEqual(3);
  });
  for (const c of J2_CASES) {
    describe(`${c.id}(${c.kind}) — ${c.title}`, () => {
      const x = () => run(`J2:${c.id}`, c.levelId, blamePlan(c.items, c.levelId));
      const hbOf = (budget = createBlameBudget()) => {
        const v = x();
        return blameHandover(v.level, v.plan, panelSim(v), c.roleId, c.handoverBeat, { untilBeat: v.Fp!, budget })!;
      };
      it(`원래: 첫 실패 ${c.firstFailure.beat}박 MISSED_BUS(${c.firstFailure.actorId}) · ${c.handoverBeat}박 ${c.roleId} 교대 실패 · G = [${c.G.join(',')}] · ${c.device} ∈ 후보 장치 C`, () => {
        const v = x();
        expect(v.r.outcome.failures[0]).toMatchObject(c.firstFailure);
        expect(v.r.reports[c.handoverBeat - 1]!.handovers.find((h) => h.roleId === c.roleId)!.ok).toBe(false);
        const hb = hbOf();
        expect(hb.devices.actuators).toEqual(c.G);
        expect(hb.candidateDevices!.actuators).toContain(c.device);
        // 공개 도우미와 결과 필드가 같은 정의
        expect(handoverCandidateDevices(v.level, v.plan, v.st.states, c.roleId, c.handoverBeat)).toEqual(hb.candidateDevices);
        const part = v.level.roles.find((r) => r.id === c.roleId)!.partId;
        const win = deviceWindowCells(v.level, c.device, part);
        if (c.offWindowCell) expect(win.some((w) => sameCell(w, c.offWindowCell!)), '실수 칸은 창 밖').toBe(false);
        const cell = (c.expect.action as { cell?: { r: number; c: number } }).cell;
        if (cell) expect(win.some((w) => sameCell(w, cell)), '처방 칸은 창에 닿음').toBe(true);
      });
      it(`culprit = ${c.expect.group} ${c.expect.beat}박 ${c.expect.actor} ${c.expect.inserted ? '넣기' : '바꾸기'} ${JSON.stringify(c.expect.change)} · 앞선 시험은 모두 고쳐짐 아님 · 무리 순서`, () => {
        const hb = hbOf();
        const k = hb.culprit!;
        expect(k).not.toBeNull();
        expect([k.group, k.beat, k.actor, k.inserted, k.removed]).toEqual([c.expect.group, c.expect.beat, c.expect.actor, c.expect.inserted, false]);
        expect(k.change).toEqual(c.expect.change);
        expect(k.action).toEqual(c.expect.action);
        expect([k.handoverOk, k.handoverAt, k.breaks, k.failure, k.raised]).toEqual([true, c.handoverBeat, null, null, null]);
        for (const y of hb.candidates.slice(0, hb.candidates.indexOf(k))) if (y.tested) expect(y.fixes, `${y.group} ${y.beat}${y.actor} ${JSON.stringify(y.change)}`).toBe(false);
        // 시험 순서 = 무리 순서(계약): candidates 의 무리 번호가 줄지 않는다
        const idx = hb.candidates.map((y) => GROUP_ORDER.indexOf(y.group!));
        expect(idx.every((g, i) => g >= 0 && (i === 0 || g >= idx[i - 1]!))).toBe(true);
      });
      it('독립 검증(처음부터 simulate): 그 교대 성공 · 원래 성공 교대 유지 · 새 실패 0 · 의심 앞당김 0 · 끝까지 성공(해법 그대로 또는 같은 효과)', () => {
        const v = x();
        const hb = hbOf();
        const puts = handoverPuts(hb.culprit!);
        const r2 = simulate(v.level, edit(v.plan, puts));
        expect(okAt(r2, c.roleId, c.handoverBeat)).toBe(true);
        expect(j1Violations(v, puts, c.handoverBeat, !hb.residualExhausted)).toEqual([]);
        expect(r2.outcome.success).toBe(true);
        expect(hb.residual).toBeNull();
        // 엔진이 시험해 안 됐다고 한 후보는 처음부터 적용해도 그 교대가 성공하지 않거나 J1 위반(교대 잃음·새 실패·의심 앞당김)
        for (const y of hb.candidates.slice(0, hb.candidates.indexOf(hb.culprit!)).filter((z) => z.tested && z.fixes === false)) {
          const py = handoverPuts(y);
          const ry = simulate(v.level, edit(v.plan, py), { judge: false, untilBeat: c.handoverBeat });
          if (!okAt(ry, c.roleId, c.handoverBeat)) continue;
          expect(y.breaks || y.failure || y.raised, `${y.group} ${y.beat}${y.actor}`).toBeTruthy();
        }
      });
      it(`패널 예산(${BLAME_PANEL_BUDGET}) 안 · 결정적(두 번 같은 결과·같은 사용량) · 예산 없이도 같은 culprit`, () => {
        const b1 = createBlameBudget();
        const b2 = createBlameBudget();
        const a = hbOf(b1);
        expect(JSON.stringify(hbOf(b2))).toBe(JSON.stringify(a));
        expect(b2.used).toBe(b1.used);
        expect(b1.used).toBeLessThanOrEqual(BLAME_PANEL_BUDGET + 4);
        const v = x();
        const inf = blameHandover(v.level, v.plan, panelSim(v), c.roleId, c.handoverBeat, { untilBeat: v.Fp! })!;
        expect(inf.culprit?.change).toEqual(a.culprit!.change);
      });
    });
  }
});

describe('J2 공개 도우미 — deviceWindowCells · handoverCandidateDevices · attachTargets · signalLinkOf(J5 UI 진단용)', () => {
  const lv = getLevel('main');
  it('deviceWindowCells: 해법 자리(집게 2레일·1열·꼬리 회전팔 1레일·5열·날개 부채 3레일·2열)는 창에 닿고, 반대편 열은 닿지 않음 · 작동기가 아니면 [] · 캐시 같은 값', () => {
    const has = (tool: string, part: string, r: number, c: number) => deviceWindowCells(lv, tool, part).some((w) => w.r === r && w.c === c);
    expect(has('clamp', 'jaw', 1, 0)).toBe(true);
    expect(has('tailArm', 'tail', 0, 4)).toBe(true);
    expect(has('wingFan', 'wing', 2, 1)).toBe(true);
    expect(has('clamp', 'tail', 1, 0)).toBe(false);
    expect(has('tailArm', 'jaw', 0, 4)).toBe(false);
    expect(deviceWindowCells(lv, 'jawNail', 'jaw')).toEqual([]);
    expect(deviceWindowCells(lv, 'clamp', 'jaw')).toBe(deviceWindowCells(lv, 'clamp', 'jaw'));
  });
  it('handoverCandidateDevices: 해법 A 2박 못 연결 빠뜨림(Z50) — G 는 비었지만 C 에 집게(막내 작업대·1박 설치) · 범위 밖은 빈 묶음', () => {
    const c = J2_CASES.find((y) => y.id === 'Z50')!;
    const v = run(`J2:${c.id}`, c.levelId, blamePlan(c.items, c.levelId));
    const cd = handoverCandidateDevices(v.level, v.plan, v.st.states, 'jaw', 8);
    expect(cd.actuators[0]).toBe('clamp');
    expect(cd.signals).not.toContain('jawNail'); // 8박 시작에 집게에 신호 없음(못 연결 빠뜨림) — C 의 다른 장치(꼬리·날개 회전팔)의 신호만
    expect(Object.values(v.st.states[7]!.signals).some((sg) => sg.actuatorId === 'clamp')).toBe(false);
    expect(handoverCandidateDevices(v.level, v.plan, v.st.states, 'nope', 8)).toEqual({ actuators: [], signals: [], wheels: [] });
    expect(handoverCandidateDevices(v.level, v.plan, v.st.states, 'jaw', 0)).toEqual({ actuators: [], signals: [], wheels: [] });
  });
  it('attachTargets: 해법 A 2박 막내(3레일·2열)의 못 — 손 닿는 턱·날개 바퀴만(꼬리 바퀴는 OUT_OF_REACH) · 모두 validateAction 통과 · source/actuator 고정', () => {
    const plan = SOLUTIONS.find((sp) => sp.id === 'main-A')!.plan;
    const st = simulate(lv, plan, { judge: false }).states[1]!;
    const t = attachTargets(lv, st, 'maknae', 2, 'jawNail');
    expect(t).toContainEqual({ source: 'jawWheel', actuator: 'clamp' });
    expect(new Set(t.map((x) => x.source))).toEqual(new Set(['jawWheel', 'wingWheel']));
    for (const x of t) expect(validateAction(lv, st, 'maknae', { type: 'attach', tool: 'jawNail', ...x }, 2).ok).toBe(true);
    expect(validateAction(lv, st, 'maknae', { type: 'attach', tool: 'jawNail', source: 'tailWheel', actuator: 'clamp' }, 2).reason).toBe('OUT_OF_REACH');
    expect(attachTargets(lv, st, 'maknae', 2, 'jawNail', { actuator: 'clamp' })).toEqual([
      { source: 'jawWheel', actuator: 'clamp' },
      { source: 'wingWheel', actuator: 'clamp' },
    ]);
    expect(attachTargets(lv, st, 'maknae', 2, 'tailNail')).toEqual([]); // 작업대에 없음
  });
  it('signalLinkOf: 해법 A — 10박 머리 경첩 ← 9박 맏이 인사 래치, 집게 ← 2박 막내 못 · 2박 시작엔 신호 없음 · 리허설 2 집게는 사전 연결 · 래치가 이미 연결로 거부되면 앞선 연결을 짚음', () => {
    const plan = SOLUTIONS.find((sp) => sp.id === 'main-A')!.plan;
    const r = simulate(lv, plan);
    const sim = { states: simulate(lv, plan, { judge: false }).states, reports: r.reports };
    expect(signalLinkOf(lv, plan, sim, 'headHinge', 10)).toMatchObject({ kind: 'plan', tool: 'bowLatch', type: 'latch', source: 'curtainCue', beat: 9, actor: 'mat' });
    const ln = signalLinkOf(lv, plan, sim, 'clamp', 10)!;
    expect(ln).toMatchObject({ kind: 'plan', tool: 'jawNail', type: 'nail', source: 'jawWheel', beat: 2, actor: 'maknae' });
    expect(plan.entries[ln.entryIndex]).toMatchObject({ beat: 2, actor: 'maknae', action: { type: 'attach', tool: 'jawNail' } });
    expect(signalLinkOf(lv, plan, sim, 'clamp', 2)).toBeNull();
    const l2 = getLevel('rehearsal2');
    const p2 = SOLUTIONS.find((sp) => sp.id === 'reh2-A')!.plan;
    const s2 = simulate(l2, p2);
    expect(signalLinkOf(l2, p2, { states: s2.states, reports: s2.reports }, 'clamp', 1)).toMatchObject({ kind: 'preinstalled', tool: 'jawNail', entryIndex: -1, beat: 0, actor: null });
    // R109·R177 꼴: 7박 막내 하품 캠을 머리 경첩에 → 9박 맏이 인사 래치 연결 거부(ACTUATOR_ALREADY_LINKED) → 앞선 연결 = 7박 막내
    const p3 = blamePlan(editItems(MAIN_A_ITEMS, [], [[7, 'maknae', { type: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'headHinge' }]]));
    const r3 = simulate(lv, p3);
    expect(r3.reports[8]!.actions.find((y) => y.actorId === 'mat')).toMatchObject({ ok: false, reason: 'ACTUATOR_ALREADY_LINKED' });
    expect(signalLinkOf(lv, p3, { states: r3.states, reports: r3.reports }, 'headHinge', 9)).toMatchObject({ kind: 'plan', tool: 'jawCam', beat: 7, actor: 'maknae' });
  });
});
