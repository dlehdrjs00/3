/**
 * 7단계 계약 고정 (엔진·콘텐츠 담당) — 반사실 지목(E1)·교대 다시 걸기 시험(E2), src/core/blame.ts.
 *  - blameRoleCue(level, plan, sim, roleId, opts?): H(성공한 교대 박)·F(H 뒤 그 역할 부위 큐 첫 실패 박)·failKind, 대상 장치 D,
 *    후보(박 < F 의 받아들여진 stop·start·tune·shift·install·attach 중 D 에 닿는 것, 박 내림차순), noop(같은 값 조정 등 — 시험 안 함),
 *    후보 하나를 뺀 계획을 states[박 − 1] 부터 F 까지 다시 진행해 '교대 성공 + 새 교대 뒤 F 까지 그 역할 큐 통과' = 고쳐짐 → 첫 고쳐짐 = culprit.
 *  - probeRelink(level, plan, sim, entryIndex, newActuator): 그 attach 의 작동기만 바꾼 계획으로 교대 시도 박까지 다시 진행.
 *  둘 다 안내 전용 — 판정 값·규칙을 바꾸지 않는다(npm run verify 로 해법 22개 불변 확인).
 *
 * 기대값의 근거: 엔진 출력을 베끼지 않는다. H·F·후보·culprit 은 tests/fixtures/blamePlans.ts 에서 규칙으로 손 셈(why),
 * '고쳐짐'은 후보를 뺀 계획으로 simulate 를 **처음부터** 다시 돌려 독립으로 확인(blame.ts 의 상태 재사용과 같은 답인지),
 * 교대 장치 IoU 는 tests/fixtures/holdOracle.ts 독립 판정기(공개 API)로 다시 잰다.
 */
import { describe, expect, it } from 'vitest';
import {
  actionsForBeat,
  blameRoleCue,
  devicesInWindow,
  isRequiredBeat,
  planIssues,
  probeRelink,
  sceneAt,
  serializePlan,
  setAction,
  simulate,
  stateHash,
  type BlameResult,
  type LevelData,
  type Plan,
  type SimResult,
  type Subpose,
} from '../src/core/index';
import { getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, SOLUTIONS } from '../src/levels/solutions';
import { deviceIoUOracle, signalTargets } from './fixtures/holdOracle';
import {
  BLAME_CASES,
  BLAME_CONTROLS,
  O12_CASES,
  RELINK_CASES,
  T1_ITEMS,
  blamePlan,
  type BlameCase,
} from './fixtures/blamePlans';

const lv = getLevel('main');

const cache = new Map<string, { plan: Plan; r: SimResult }>();
function run(key: string, plan: Plan): { plan: Plan; r: SimResult } {
  let v = cache.get(key);
  if (!v) cache.set(key, (v = { plan, r: simulate(getLevel(plan.levelId), plan) }));
  return v;
}

/**
 * 독립 판정(처음부터): 계획에서 (박, 배우) 항목들을 지운 계획을 1박부터 F 까지 simulate 하고,
 * 그 역할의 성공한 교대 박 H' ≤ F 가 있고 H' 뒤 F 까지 그 역할 부위 큐가 모두 통과하면 고쳐짐.
 */
function fixedFromScratch(level: LevelData, plan: Plan, roleId: string, remove: Array<[number, string]>, F: number) {
  let p = plan;
  for (const [b, a] of remove) p = setAction(p, b, a, null);
  const r = simulate(level, p, { untilBeat: F });
  let H: number | null = null;
  for (const rep of r.reports) if (rep.handovers.some((h) => h.roleId === roleId && h.ok)) H = rep.beat;
  const bad = H === null ? [] : r.reports.filter((rep) => rep.beat > H! && rep.cueChecks.some((c) => c.roleId === roleId && !c.ok)).map((x) => x.beat);
  return { fixed: H !== null && bad.length === 0, handover: H, bad, res: r, plan: p };
}

/** 계획 항목(박·배우)의 행동 종류 */
const typeAt = (plan: Plan, beat: number, actor: string) => plan.entries.filter((e) => e.beat === beat && e.actor === actor).at(-1)?.action.type;

function bestMs(f: () => unknown, n = 3): number {
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    f();
    best = Math.min(best, performance.now() - t);
  }
  return best;
}

// ─────────────────────────────────────────────────────────────────────────────

describe('E1 반사실 지목 고정물(tests/fixtures/blamePlans.ts)', () => {
  it('사례 목록: O12·M1·M2·M3a·M3b·M3c(6단계 o12Plans 와 같은 계획)·M6·M7·M11·M13, 대조 M6-ctl·M13-ctl, 다시 걸기 T1·T2', () => {
    expect(BLAME_CASES.map((c) => c.id)).toEqual(['O12', 'M1', 'M2', 'M3a', 'M3b', 'M3c', 'M6', 'M7', 'M11', 'M13']);
    expect(BLAME_CONTROLS.map((c) => c.id)).toEqual(['M6-ctl', 'M13-ctl']);
    expect(RELINK_CASES.map((c) => c.id)).toEqual(['T1', 'T2']);
    for (const o of O12_CASES) {
      const b = BLAME_CASES.find((c) => c.id === o.id)!;
      expect(serializePlan(blamePlan(b.items))).toBe(serializePlan(blamePlan(o.items)));
      // 6단계 F·첫 지목 고정값과 7단계 기대가 어긋나지 않는다(O12·M1·M2·M3 는 D2 기준과 반사실 기준이 같은 박을 가리킴)
      expect(b.failBeat).toBe(o.firstRoleCueFail.beat);
      expect(b.failKind).toBe(o.firstRoleCueFail.kind);
      expect([b.firstPointer]).toEqual(o.expected.first);
    }
    expect(RELINK_CASES[0]!.items).toBe(T1_ITEMS);
  });
});

describe('E1 blameRoleCue — 사례별 H·F·후보·noop·culprit', () => {
  for (const c of BLAME_CASES) {
    describe(`${c.id} — ${c.title}`, () => {
      const get = () => run(c.id, blamePlan(c.items));
      const blame = (): BlameResult => {
        const { plan, r } = get();
        return blameRoleCue(lv, plan, r, c.roleId)!;
      };

      it(`계획에 거부 없음 · 첫 실패 = ${c.firstFailure.beat}박 ${c.firstFailure.reason}(${c.firstFailure.kind}${c.firstFailure.moved === false ? ', moved=false' : ''})`, () => {
        const { plan, r } = get();
        expect(planIssues(lv, plan)).toEqual([]);
        expect(r.outcome.success).toBe(false);
        const f = r.outcome.failures[0]!;
        expect({ beat: f.beat, reason: f.reason, roleId: f.roleId }).toEqual({ beat: c.firstFailure.beat, reason: c.firstFailure.reason, roleId: c.roleId });
        const cc = r.reports[f.beat - 1]!.cueChecks.find((x) => x.roleId === c.roleId && !x.ok)!;
        expect(cc.kind ?? 'required').toBe(c.firstFailure.kind);
        if (c.firstFailure.moved !== undefined) expect(cc.moved).toBe(c.firstFailure.moved);
        // 필수 박 여부는 규칙(R-4.4)에서
        expect(isRequiredBeat(lv, c.roleId, f.beat)).toBe(c.firstFailure.kind === 'required');
      });

      it(`H = ${c.handoverBeat}(${c.actorId} 교대), F = ${c.failBeat} ${c.failKind}, D = ${c.devices.actuators.join('·')}·${c.devices.signals.join('·')}·${c.devices.wheels.join('·')}`, () => {
        const b = blame();
        expect(b).not.toBeNull();
        expect(b.roleId).toBe(c.roleId);
        expect(b.handoverBeat).toBe(c.handoverBeat);
        expect(b.failBeat).toBe(c.failBeat);
        expect(b.failKind).toBe(c.failKind);
        expect(b.failCue.roleId).toBe(c.roleId);
        expect(b.failCue.ok).toBe(false);
        expect(isRequiredBeat(lv, c.roleId, c.failBeat)).toBe(c.failKind === 'required');
        expect(b.devices).toEqual(c.devices);
        // 교대 배우·성공은 보고서에서, D 의 작동기는 독립 판정(장면·신호)으로 다시: H 박 시작 상태에서 신호가 걸린 비고정 작동기 중 지정 서브포즈에 창에 닿는 것
        const { plan, r } = get();
        const ho = r.reports[c.handoverBeat - 1]!.handovers.find((h) => h.roleId === c.roleId)!;
        expect(ho.actorId).toBe(c.actorId);
        expect(ho.ok).toBe(true);
        const role = lv.roles.find((x) => x.id === c.roleId)!;
        const prev = r.states[c.handoverBeat - 1]!;
        const linked = signalTargets(prev);
        const inWin = new Set(
          (role.designatedSubposes as Subpose[]).flatMap((q) =>
            devicesInWindow(lv, sceneAt(lv, prev, actionsForBeat(plan, c.handoverBeat), c.handoverBeat, q), role.partId),
          ),
        );
        expect([...inWin].filter((id) => linked.has(id) && !prev.actuators[id]!.fixed).sort()).toEqual([...c.devices.actuators].sort());
        // F 전(H 뒤) 박은 모두 그 역할 큐 통과
        for (let n = c.handoverBeat + 1; n < c.failBeat; n++) expect(r.reports[n - 1]!.cueChecks.filter((x) => x.roleId === c.roleId && !x.ok)).toEqual([]);
      });

      it(`후보(박 내림차순) = ${c.candidates.map((x) => `${x.beat}${x.noop ? '(noop)' : ''}`).join('·')} — 손 셈 목록·받아들여진 행동·박 < F`, () => {
        const b = blame();
        const { plan, r } = get();
        expect(b.candidates.map((x) => ({ beat: x.beat, actor: x.actor, type: x.action.type, noop: x.noop }))).toEqual(c.candidates);
        for (const x of b.candidates) {
          expect(x.beat).toBeLessThan(c.failBeat);
          expect(plan.entries[x.entryIndex]!.beat).toBe(x.beat);
          expect(plan.entries[x.entryIndex]!.actor).toBe(x.actor);
          expect(typeAt(plan, x.beat, x.actor)).toBe(x.action.type);
          expect(r.reports[x.beat - 1]!.actions.find((a) => a.actorId === x.actor && !a.auto)!.ok).toBe(true);
          if (x.noop) {
            expect(x.tested).toBe(false);
            expect(x.fixes).toBe(false);
          }
        }
      });

      it(`시험 순서 ${c.tests.map(([bt, f]) => `${bt}${f ? '✓' : '✗'}`).join(' ')} → culprit ${c.culprit ? `${c.culprit.beat}박 ${c.culprit.type}` : '없음'}${c.group ? ` · 보조 묶음 ${c.group.lead}+${c.group.restatements.join('·')}` : ''}`, () => {
        const b = blame();
        const tested = b.candidates.filter((x) => x.tested).map((x) => [x.beat, x.fixes] as [number, boolean]);
        expect(tested).toEqual(c.tests);
        if (c.culprit) {
          expect(b.culprit).not.toBeNull();
          expect({ beat: b.culprit!.beat, actor: b.culprit!.actor, type: b.culprit!.action.type }).toEqual(c.culprit);
          expect(b.culprit!.fixes).toBe(true);
          // culprit 뒤 후보는 시험하지 않는다
          for (const x of b.candidates.slice(b.candidates.indexOf(b.culprit!) + 1)) if (!x.noop) expect([x.tested, x.fixes]).toEqual([false, null]);
          expect(b.culpritGroup).toBeNull();
        } else {
          expect(b.culprit).toBeNull();
        }
        expect(b.exhausted).toBe(false);
        expect(b.sims).toBe(c.tests.length + (c.group ? 1 : 0));
        if (c.group) {
          expect(b.culpritGroup).not.toBeNull();
          expect(b.culpritGroup!.lead.beat).toBe(c.group.lead);
          expect(b.culpritGroup!.restatements.map((x) => x.beat)).toEqual(c.group.restatements);
          expect(b.culpritGroup!.restatements.every((x) => x.noop)).toBe(true);
        } else {
          expect(b.culpritGroup).toBeNull();
        }
      });

      it('반사실 독립 검증: 시험한 후보마다 그 항목을 지운 계획을 처음부터 simulate — blame 의 상태 재사용과 같은 답', () => {
        const { plan } = get();
        const b = blame();
        for (const x of b.candidates.filter((y) => y.tested)) {
          const ind = fixedFromScratch(lv, plan, c.roleId, [[x.beat, x.actor]], c.failBeat);
          expect({ beat: x.beat, fixes: ind.fixed }).toEqual({ beat: x.beat, fixes: x.fixes });
        }
        if (c.culprit) {
          // culprit 을 빼면 F 박 그 역할 큐가 통과하고 교대가 F 이하에서 성공
          const ind = fixedFromScratch(lv, plan, c.roleId, [[c.culprit.beat, c.culprit.actor]], c.failBeat);
          expect(ind.handover).not.toBeNull();
          expect(ind.handover!).toBeLessThanOrEqual(c.failBeat);
          const atF = ind.res.reports[c.failBeat - 1]!.cueChecks.filter((x) => x.roleId === c.roleId);
          expect(atF.every((x) => x.ok)).toBe(true);
        }
        if (c.group) {
          const g = b.culpritGroup!;
          const ind = fixedFromScratch(lv, plan, c.roleId, [g.lead, ...g.restatements].map((x) => [x.beat, x.actor] as [number, string]), c.failBeat);
          expect(ind.fixed).toBe(true);
        }
      });

      it('noop 후보는 빼도 결과가 같다(처음부터 다시 돌린 F 박 상태 해시·그 역할 큐가 원래와 같음)', () => {
        const { plan, r } = get();
        const noops = blame().candidates.filter((x) => x.noop);
        expect(noops.map((x) => x.beat)).toEqual(c.candidates.filter((x) => x.noop).map((x) => x.beat));
        for (const x of noops) {
          const ind = fixedFromScratch(lv, plan, c.roleId, [[x.beat, x.actor]], c.failBeat);
          expect(stateHash(ind.res.states[c.failBeat]!)).toBe(stateHash(r.states[c.failBeat]!));
          expect(ind.res.reports.map((rep) => rep.cueChecks)).toEqual(r.reports.slice(0, c.failBeat).map((rep) => rep.cueChecks));
        }
      });

      it(`UI 첫 지목 기대 = ${c.firstPointer}박(culprit, 없으면 noop 을 뺀 F 직전 마지막 장치·바퀴 행동)`, () => {
        const b = blame();
        const fallback = Math.max(...b.candidates.filter((x) => !x.noop).map((x) => x.beat));
        expect(b.culprit?.beat ?? fallback).toBe(c.firstPointer);
      });
    });
  }

  it('검토관 지적 반례 요약: M6 은 25·26 이 아닌 24, M7 은 noop 26 을 지목하지 않음, M13 은 40박 맏이 정지, M11 은 18박 둘째 조정', () => {
    const pick = (id: BlameCase['id']) => {
      const c = BLAME_CASES.find((x) => x.id === id)!;
      const { plan, r } = run(id, blamePlan(c.items));
      return blameRoleCue(lv, plan, r, c.roleId)!;
    };
    expect(pick('M6').culprit!.beat).toBe(24);
    const m7 = pick('M7');
    expect(m7.culprit).toBeNull();
    expect(m7.candidates.find((x) => x.beat === 26)!.noop).toBe(true);
    expect(m7.culpritGroup!.lead.beat).toBe(24);
    expect([pick('M13').culprit!.beat, pick('M13').culprit!.actor]).toEqual([40, 'mat']);
    expect([pick('M11').culprit!.beat, pick('M11').culprit!.actor]).toEqual([18, 'dul']);
  });
});

describe('E1 대조·null·옵션', () => {
  for (const k of BLAME_CONTROLS) {
    it(`${k.title} — 모든 역할 blameRoleCue = null`, () => {
      const { plan, r } = run(k.id, blamePlan(k.items));
      expect(planIssues(lv, plan)).toEqual([]);
      expect(r.outcome.success).toBe(true);
      for (const role of lv.roles) expect(blameRoleCue(lv, plan, r, role.id)).toBeNull();
    });
  }

  it('해법 A(성공): 모든 역할 null(교대 뒤 큐 실패 없음)', () => {
    const { plan, r } = run('A', blamePlan(MAIN_A_ITEMS));
    expect(r.outcome.success).toBe(true);
    for (const role of lv.roles) expect(blameRoleCue(lv, plan, r, role.id)).toBeNull();
  });

  it('교대 없음: T2 의 턱(8박 교대 실패) → null, 모르는 역할 → null', () => {
    const t2 = RELINK_CASES.find((x) => x.id === 'T2')!;
    const { plan, r } = run('T2', blamePlan(t2.items));
    expect(r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!.ok).toBe(false);
    expect(r.reports.some((rep) => rep.handovers.some((h) => h.roleId === 'jaw' && h.ok))).toBe(false);
    expect(blameRoleCue(lv, plan, r, 'jaw')).toBeNull();
    expect(blameRoleCue(lv, plan, r, 'nope')).toBeNull();
  });

  it('untilBeat: F 앞에서 자르면 null, F 에서 자르면 같은 결과 · 짧은 sim(부분 시뮬레이션)도 그 범위에서 같은 답', () => {
    const c = BLAME_CASES.find((x) => x.id === 'M1')!;
    const { plan, r } = run('M1', blamePlan(c.items));
    expect(blameRoleCue(lv, plan, r, 'tail', { untilBeat: c.failBeat - 1 })).toBeNull();
    const full = blameRoleCue(lv, plan, r, 'tail')!;
    expect(blameRoleCue(lv, plan, r, 'tail', { untilBeat: c.failBeat })).toEqual(full);
    const part = simulate(lv, plan, { untilBeat: c.failBeat });
    expect(blameRoleCue(lv, plan, part, 'tail')).toEqual(full);
  });

  it('maxSims: M6 에서 1 이면 26 만 시험(✗)하고 culprit 없음·exhausted, 0 이면 시험 없이 exhausted', () => {
    const c = BLAME_CASES.find((x) => x.id === 'M6')!;
    const { plan, r } = run('M6', blamePlan(c.items));
    const one = blameRoleCue(lv, plan, r, 'tail', { maxSims: 1 })!;
    expect(one.sims).toBe(1);
    expect(one.culprit).toBeNull();
    expect(one.culpritGroup).toBeNull();
    expect(one.exhausted).toBe(true);
    expect(one.candidates.map((x) => [x.beat, x.tested, x.fixes])).toEqual([
      [26, true, false],
      [25, false, null],
      [24, false, null],
      [8, false, null],
      [6, false, null],
      [4, false, null],
      [2, false, null],
    ]);
    const zero = blameRoleCue(lv, plan, r, 'tail', { maxSims: 0 })!;
    expect([zero.sims, zero.exhausted, zero.culprit]).toEqual([0, true, null]);
  });

  it('maxSimBeats(진행 박 수 예산): M6 에서 1 이면 첫 시험(26→27, 2박)부터 못 함, 기본은 26·25·24 진행 길이 합(2+3+4) 이하로 끝남', () => {
    const c = BLAME_CASES.find((x) => x.id === 'M6')!;
    const { plan, r } = run('M6', blamePlan(c.items));
    const tiny = blameRoleCue(lv, plan, r, 'tail', { maxSimBeats: 1 })!;
    expect([tiny.sims, tiny.exhausted, tiny.culprit, tiny.simBeats]).toEqual([0, true, null, 0]);
    const full = blameRoleCue(lv, plan, r, 'tail')!;
    expect(full.culprit!.beat).toBe(24);
    expect(full.simBeats).toBeLessThanOrEqual(2 + 3 + 4);
    expect(blameRoleCue(lv, plan, r, 'tail', { maxSimBeats: 9 })!.culprit!.beat).toBe(24);
  });

  it('입력 불변 · 구조 시뮬레이션(judge=false) states + 판정 reports 를 넘겨도 같은 답', () => {
    const c = BLAME_CASES.find((x) => x.id === 'M6')!;
    const { plan, r } = run('M6', blamePlan(c.items));
    const planBefore = JSON.stringify(plan);
    const hashesBefore = r.states.map(stateHash);
    const a = blameRoleCue(lv, plan, r, 'tail');
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(r.states.map(stateHash)).toEqual(hashesBefore);
    const struct = simulate(lv, plan, { judge: false });
    expect(blameRoleCue(lv, plan, { states: struct.states, reports: r.reports }, 'tail')).toEqual(a);
  });

  it('같은 (박, 배우) 키가 여럿이면 마지막 항목만 후보(앞 항목은 계획에서 무효)', () => {
    const c = BLAME_CASES.find((x) => x.id === 'M1')!;
    const base = blamePlan(c.items);
    // 24박 둘째 앞에 같은 키의 '다른 값 조정'을 하나 더 넣음 — 유효한 것은 뒤(주기 4·위상 0)
    const plan: Plan = { levelId: 'main', entries: [{ beat: 24, actor: 'dul', action: { type: 'tune', wheel: 'tailWheel', period: 2, phase: 1 } }, ...base.entries] };
    const r = simulate(lv, plan);
    const b = blameRoleCue(lv, plan, r, 'tail')!;
    expect(b.candidates.filter((x) => x.beat === 24)).toHaveLength(1);
    expect(b.culprit!.entryIndex).toBeGreaterThan(0);
    expect(b.culprit!.action).toEqual({ type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 });
  });
});

describe('E2 probeRelink — 못을 다른 장치에 다시 걸었을 때 교대', () => {
  for (const t of RELINK_CASES) {
    it(`${t.title}`, () => {
      const { plan, r } = run(t.id, blamePlan(t.items));
      // 교대 박까지 거부 없음(교대 실패 뒤 막내가 역할을 쥔 채라 11박 퇴장 등은 거부됨 — 그건 교대 실패의 결과)
      expect(planIssues(lv, plan).filter((i) => i.beat <= t.handoverBeat)).toEqual([]);
      // 원래: 못이 턱 부채에 → 8박 교대 실패
      expect(r.reports[t.handoverBeat - 1]!.handovers.find((h) => h.roleId === 'jaw')!.ok).toBe(false);
      expect(r.states[t.handoverBeat - 1]!.actuators.clamp!.cell).toEqual(t.clampCell);
      const ei = plan.entries.findIndex((e) => e.beat === t.entry.beat && e.actor === t.entry.actor);
      expect(plan.entries[ei]!.action.type).toBe('attach');
      const p = probeRelink(lv, plan, r, ei, t.newActuator)!;
      expect(p).not.toBeNull();
      expect({ roleId: p.roleId, handoverBeat: p.handoverBeat, attachOk: p.attachOk, handoverOk: p.handoverOk }).toEqual({
        roleId: t.roleId,
        handoverBeat: t.handoverBeat,
        attachOk: true,
        handoverOk: t.handoverOk,
      });
      // 독립: 바꾼 계획을 처음부터 돌리고, 장치 IoU 를 독립 판정기(신호 걸린 비고정 작동기, R-12.6)로 다시 잰다
      const relinked = setAction(plan, t.entry.beat, t.entry.actor, { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: t.newActuator });
      const rr = simulate(lv, relinked, { untilBeat: t.handoverBeat });
      const prev = rr.states[t.handoverBeat - 1]!;
      // 못은 새 작동기에 걸리고 턱 부채엔 신호가 없다(장치 마스크에서 빠짐, R-12.6)
      expect(prev.signals.jawNail!.actuatorId).toBe(t.newActuator);
      expect(signalTargets(prev).has('jawFan')).toBe(false);
      const jaw = lv.roles.find((x) => x.id === 'jaw')!;
      const oracle = (jaw.designatedSubposes as Subpose[]).map((q) =>
        deviceIoUOracle(lv, sceneAt(lv, prev, actionsForBeat(relinked, t.handoverBeat), t.handoverBeat, q), jaw.partId, signalTargets(prev)),
      );
      p.deviceIoU.forEach((v, i) => expect(v).toBeCloseTo(oracle[i]!, 9));
      expect(oracle.every((v) => v >= 0.8)).toBe(t.handoverOk);
      expect(rr.reports[t.handoverBeat - 1]!.handovers.find((h) => h.roleId === 'jaw')!.ok).toBe(t.handoverOk);
      if (t.id === 'T1') {
        // 해법 A 의 8박 교대(같은 자리 집게·같은 발화)와 같은 장치 IoU
        const a = run('A', blamePlan(MAIN_A_ITEMS)).r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!;
        p.deviceIoU.forEach((v, i) => expect(v).toBeCloseTo(a.deviceIoU[i]!, 9));
      } else {
        // 3레일 작은 집게: 열려도 모자람 — q1 ≈ 0.52, q3 ≈ 0.51 (검토관 메모 0.09/0.51 은 발화하지 않은 위상 1 경우)
        expect(p.deviceIoU[0]!).toBeGreaterThan(0.4);
        expect(p.deviceIoU[0]!).toBeLessThan(0.8);
        expect(Math.abs(p.deviceIoU[1]! - 0.51)).toBeLessThan(0.02);
      }
    });
  }

  it('연결 예약이 아니거나 범위 밖이면 null · 교대 박을 opts 로 줄 수 있음 · 거부되는 연결이면 attachOk=false', () => {
    const t1 = RELINK_CASES.find((x) => x.id === 'T1')!;
    const { plan, r } = run('T1', blamePlan(t1.items));
    const notAttach = plan.entries.findIndex((e) => e.action.type !== 'attach');
    expect(probeRelink(lv, plan, r, notAttach, 'clamp')).toBeNull();
    expect(probeRelink(lv, plan, r, plan.entries.length + 3, 'clamp')).toBeNull();
    const ei = plan.entries.findIndex((e) => e.beat === 3 && e.actor === 'maknae');
    expect(probeRelink(lv, plan, r, ei, 'clamp', { roleId: 'jaw', handoverBeat: 8 })!.handoverOk).toBe(true);
    // 없는 작동기 → 연결 거부 → 장치 없음 → 교대 실패
    const bad = probeRelink(lv, plan, r, ei, 'tailArm')!;
    expect([bad.attachOk, bad.handoverOk]).toEqual([false, false]);
  });
});

describe('성능(안내 전용 계산이 실패 패널을 늦추지 않게)', () => {
  it('종합 무대 사례마다 blameRoleCue < 300ms(3회 중 최솟값), probeRelink < 100ms', () => {
    const lines: string[] = [];
    for (const c of BLAME_CASES) {
      const { plan, r } = run(c.id, blamePlan(c.items));
      const ms = bestMs(() => blameRoleCue(lv, plan, r, c.roleId));
      lines.push(`${c.id} ${ms.toFixed(1)}ms`);
      expect(ms).toBeLessThan(300);
    }
    for (const t of RELINK_CASES) {
      const { plan, r } = run(t.id, blamePlan(t.items));
      const ei = plan.entries.findIndex((e) => e.beat === t.entry.beat && e.actor === t.entry.actor);
      const ms = bestMs(() => probeRelink(lv, plan, r, ei, t.newActuator));
      lines.push(`${t.id} probe ${ms.toFixed(1)}ms`);
      expect(ms).toBeLessThan(100);
    }
    console.log(`[perf] blame ${lines.join(' · ')}`);
  });
});

describe('저장 해법 22개: 모든 역할에서 blameRoleCue 가 예외 없이 끝나고 계약 불변식을 지킨다', () => {
  it('해법 수 = 22', () => {
    expect(SOLUTIONS).toHaveLength(22);
  });
  for (const s of SOLUTIONS) {
    it(`${s.id}(${s.expect})`, () => {
      const level = getLevel(s.levelId);
      const { plan, r } = run(`sol:${s.id}`, s.plan);
      for (const role of level.roles) {
        let b: BlameResult | null = null;
        expect(() => (b = blameRoleCue(level, plan, r, role.id))).not.toThrow();
        const res = b as BlameResult | null;
        if (!res) continue;
        expect(res.failBeat).toBeGreaterThan(res.handoverBeat);
        expect(res.sims).toBeLessThanOrEqual(8);
        const cs = res.candidates;
        for (let i = 1; i < cs.length; i++) {
          const ok = cs[i - 1]!.beat > cs[i]!.beat || (cs[i - 1]!.beat === cs[i]!.beat && cs[i - 1]!.entryIndex < cs[i]!.entryIndex);
          expect(ok).toBe(true);
        }
        for (const x of cs) expect(x.beat).toBeLessThan(res.failBeat);
        if (res.culprit) expect([res.culprit.tested, res.culprit.fixes]).toEqual([true, true]);
        // 독립 확인: 시험한 후보의 답이 처음부터 돌린 것과 같다
        for (const x of cs.filter((y) => y.tested)) expect(fixedFromScratch(level, plan, role.id, [[x.beat, x.actor]], res.failBeat).fixed).toBe(x.fixes);
      }
    });
  }
});
