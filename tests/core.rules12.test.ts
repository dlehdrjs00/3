/**
 * 12단계 계약 고정 (엔진 담당) — src/core/blame.ts(안내 전용, 판정 값·규칙 불변).
 *  - L1 (a) 목표 박 이하의 새 받아들여짐: 목표 길(목표 배우의 항목·목표 역할 장치·그 박자 바퀴 — 래치는 늘 밖) 위면 수단, 밖이면 NewAccept.beforeGoal 로 밝힌다.
 *       그 가운데 다른 목표의 제 계획(otherGoal — 그 박에 다른 역할을 쥔 배우 자신의 행동·큐에 건 인사 래치)이 아닌 교란만 K7 처럼 다른 고쳐짐이 없을 때만 고른다.
 *       (b) 목표 박 뒤 편집 밖 장치 행동의 새 거부(laterRejected — 꼬리, 고르는 순서는 그대로).
 *  - L2 (a) 대기 교대 R′ 의 바퀴(W·G 바퀴)에서 다른 배우가 처음 맞춘 바퀴를 뺀다(R-6.2 tempoOwnedBy). (b) breaks.origOk.
 *  - L3 probeExitMove (d) 마감 이하 받아들여진 마지막 이동의 경로 바꾸기(원래 이동보다 출구에 가까운 이동).
 *  - L5 딸린 거부(NewReject.dep — 편집이 놓거나 치우거나 옮긴 장치를 대상으로 한 행동)는 강등하지 않고 밝히기만. blameRoleCue.freshFailure(잔여 예고 범위).
 *  - L6 꼬리 분리: opts.tails = false + tailFacts = 기본(tails 켬)과 같은 결과(예산이 충분할 때), 같은 입력·같은 남은 예산이면 같은 결과.
 * 기대값 근거: tests/fixtures/blamePlans.ts WHY_L1_YY42·L2_CASES·L3_CASES·WHY_L5_X89 의 why(규칙 손 셈). 엔진이 낸 편집은 처음부터 simulate 해 독립으로 확인한다.
 */
import { describe, expect, it } from 'vitest';
import {
  applyPlanEdit,
  blameHandover,
  blameRoleCue,
  blameSuspicion,
  createBlameBudget,
  probeExitMove,
  probeRelink,
  probeWheelStart,
  simulate,
  tailFacts,
  deviceWindowCells,
  handoverCoFix,
  type Action,
  type BlameSim,
  type CoFix,
  type LevelData,
  type NewAccept,
  type NewReject,
  type Plan,
  type PlanEditSpec,
  type SimResult,
  type TailFacts,
} from '../src/core/index';
import { getLevel } from '../src/levels/index';
import { SOLUTIONS, type Item } from '../src/levels/solutions';
import {
  J2_CASES,
  K3_CASES,
  K4_CASES,
  K6_CASES,
  K7P_CASES,
  K7P_MEANS_ITEMS,
  L1_YY42_ITEMS,
  L1_YY42_OLD_EDIT,
  L2_CASES,
  L3_CASES,
  L3_RUN_EXIT,
  L5_X89_ITEMS,
  PHASEFIX10_CASES,
  WHEELSRC10_CASES,
  blamePlan,
} from './fixtures/blamePlans';

interface Run {
  level: LevelData;
  plan: Plan;
  r: SimResult;
  st: SimResult;
  Fp: number;
  sim: BlameSim;
}
const runs = new Map<string, Run>();
function runPlan(key: string, levelId: string, plan: Plan): Run {
  let v = runs.get(key);
  if (!v) {
    const level = getLevel(levelId);
    const r = simulate(level, plan);
    const st = simulate(level, plan, { judge: false });
    const Fp = r.outcome.failures[0]?.beat ?? level.totalBeats;
    runs.set(key, (v = { level, plan, r, st, Fp, sim: { states: st.states, reports: r.reports.slice(0, Fp) } }));
  }
  return v;
}
const run = (key: string, levelId: string, items: Item[]) => runPlan(key, levelId, blamePlan(items, levelId));
const solRun = (id: string) => {
  const s = SOLUTIONS.find((x) => x.id === id)!;
  return runPlan(id, s.levelId, s.plan);
};
const okMap = (r: SimResult) => {
  const m = new Map<string, number>();
  for (const rep of r.reports) for (const h of rep.handovers) if (h.ok && !m.has(h.roleId)) m.set(h.roleId, rep.beat);
  return m;
};
const okAt = (r: SimResult, roleId: string, beat: number) => (okMap(r).get(roleId) ?? Infinity) <= beat;
const applied = (x: Run, ...edits: PlanEditSpec[]) => simulate(x.level, edits.reduce((p, e) => applyPlanEdit(p, e), x.plan));
const editFirst = (e: PlanEditSpec) => Math.min(...e.drop.map((d) => d.beat), ...e.put.map((p) => p.beat));
const edited = (e: PlanEditSpec, n: number, a: string) => e.drop.some((d) => d.beat === n && d.actor === a) || e.put.some((p) => p.beat === n && p.actor === a);
const lost = (x: Run, r2: SimResult, e: PlanEditSpec) => {
  const b = editFirst(e);
  const now = okMap(r2);
  return [...okMap(x.r)].filter(([role, h]) => h > b && h <= x.Fp && !((now.get(role) ?? Infinity) <= h)).map(([role, h]) => `${role}@${h}`);
};
const DEV = new Set(['stop', 'start', 'tune', 'shift', 'install', 'attach']);
/** 그 박 시작 반사실 상태에서 효과 없는 장치 행동(같은 값 조정·가동 중 가동·정지 중 정지) */
const noEff = (a: Action, pre: SimResult['states'][number]) => {
  const w = a.type === 'tune' || a.type === 'start' || a.type === 'stop' ? pre.wheels[a.wheel] : undefined;
  return (a.type === 'tune' && !!w && w.period === a.period && w.phase === a.phase) || (a.type === 'start' && !!w?.running) || (a.type === 'stop' && !!w && !w.running);
};
/** 처음부터 simulate 한 두 결과 비교: 편집 밖 항목의 판정 변화(박 lo..hi) — 새 거부(퇴장·잠금·효과 없는 가동/정지 제외), 새 받아들여짐(장치 행동·효과 있음) */
function judgeDiff(x: Run, r2: SimResult, e: PlanEditSpec, lo: number, hi: number) {
  const rej: string[] = [];
  const acc: Array<{ beat: number; actor: string; action: Action; key: string }> = [];
  for (let n = Math.max(1, lo); n <= Math.min(hi, r2.reports.length, x.r.reports.length); n++) {
    const pre = r2.states[n - 1]!;
    for (const a of r2.reports[n - 1]!.actions) {
      if (a.auto || edited(e, n, a.actorId)) continue;
      const o = x.r.reports[n - 1]!.actions.find((y) => y.actorId === a.actorId && !y.auto);
      if (!o) continue;
      if (!a.ok && o.ok && a.reason !== 'EXITED' && a.reason !== 'LOCKED' && !(a.action.type === 'start' || a.action.type === 'stop' ? noEff(a.action, pre) : false))
        rej.push(`${n}${a.actorId}:${a.action.type}:${a.reason}`);
      if (a.ok && !o.ok && DEV.has(a.action.type) && !noEff(a.action, pre)) acc.push({ beat: n, actor: a.actorId, action: a.action, key: `${n}${a.actorId}:${a.action.type}:${o.reason}` });
    }
  }
  return { rej, acc };
}
const keyR = (x: NewReject) => `${x.beat}${x.actor}:${x.action.type}:${x.reason}`;
const keyA = (x: NewAccept) => `${x.beat}${x.actor}:${x.action.type}:${x.origReason}`;

// ───────────── L1 ─────────────

describe('L1 (a)·(b) 처방 편집의 부작용은 밝히거나 피한다 — YY42(밝히지 않은 인사 잃음)', () => {
  const x = () => run('YY42', 'main', L1_YY42_ITEMS);
  it('원래: 8박 턱 교대 실패 · 4박 맏이 래치 연결 ACTUATOR_ALREADY_LINKED · 5박 맏이 날개 조정 CAM_PERIOD_MISMATCH · 12박 인사 래치 받아들여짐 · 인사 1회', () => {
    const xx = x();
    expect(xx.r.outcome.failures[0]).toMatchObject({ beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' });
    expect(okAt(xx.r, 'jaw', 8)).toBe(false);
    const act = (n: number, a: string) => xx.r.reports[n - 1]!.actions.find((y) => y.actorId === a && !y.auto)!;
    expect(act(4, 'mat')).toMatchObject({ ok: false, reason: 'ACTUATOR_ALREADY_LINKED' });
    expect(act(5, 'mat')).toMatchObject({ ok: false, reason: 'CAM_PERIOD_MISMATCH' });
    expect(act(12, 'mat')).toMatchObject({ ok: true, action: { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' } });
    expect(xx.r.outcome.bowCount).toBe(1);
  });
  it('11단계 처방(2박 연결 동력원·작동기 바꾸기)을 처음부터: 8박 턱 교대는 되지만 4박 래치 연결이 새로 받아들여지고(목표 이하·길 밖) 12박 인사 래치 연결이 NO_TOOL(목표 뒤) → 인사 0회', () => {
    const xx = x();
    const r2 = applied(xx, L1_YY42_OLD_EDIT);
    expect(okAt(r2, 'jaw', 8)).toBe(true);
    const d = judgeDiff(xx, r2, L1_YY42_OLD_EDIT, 1, 30);
    expect(d.acc.map((a) => a.key)).toContain('4mat:attach:ACTUATOR_ALREADY_LINKED');
    expect(d.rej).toContain('12mat:attach:NO_TOOL');
    expect(r2.outcome.bowCount).toBe(0);
  });
  it('엔진(blameHandover 턱 8): 그 편집은 시험해 고쳐지지만 길 밖 교란(바퀴에 건 래치 — otherGoal 없음)을 밝힌 채 강등 · 지목 = 부작용 없는 다른 고쳐짐 · 처음부터 적용해 인사 1회 유지', () => {
    const xx = x();
    for (const B of [48, 64, Infinity]) {
      const hb = blameHandover(xx.level, xx.plan, xx.sim, 'jaw', 8, B === Infinity ? {} : { budget: createBlameBudget(B) })!;
      const old = hb.candidates.find((k) => k.beat === 2 && k.actor === 'maknae' && k.change?.kind === 'attach' && (k.action as { actuator?: string }).actuator === 'clamp' && (k.action as { source?: string }).source === 'jawWheel');
      expect(old?.fixes, `${B}`).toBe(true);
      expect(hb.edit, `${B}`).not.toEqual(L1_YY42_OLD_EDIT);
      expect(hb.culprit).toMatchObject({ group: 'insert', beat: 7, actor: 'maknae', inserted: true, action: { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' } });
      expect(hb.newlyAccepted).toEqual([]);
      expect(hb.newlyRejected).toEqual([]);
      const r2 = applied(xx, hb.edit!);
      expect(okAt(r2, 'jaw', 8)).toBe(true);
      expect(r2.outcome.bowCount).toBe(1);
      expect(lost(xx, r2, hb.edit!)).toEqual([]);
      const d = judgeDiff(xx, r2, hb.edit!, 1, xx.level.totalBeats);
      expect(d.rej).toEqual([]);
      expect(d.acc).toEqual([]);
    }
  });
  it('강등된 편집의 사실은 계산으로 밝힐 수 있음: 그 시험의 beforeGoal = [4박 맏이 래치 연결](otherGoal 없음) · tailFacts(목표 8) laterRejected = [12박 맏이 인사 래치 NO_TOOL](독립 거부)', () => {
    const xx = x();
    // 강등된 편집 하나만 시험하는 길: 같은 계획에서 그 편집을 지목하도록 다른 후보를 없앤 상황 대신, 공개 꼬리 함수로 목표 뒤를, 처음부터 계산으로 목표 이하를 확인
    const tf = tailFacts(xx.level, xx.plan, xx.sim, L1_YY42_OLD_EDIT, 8);
    expect(tf.laterRejected.map(keyR)).toContain('12mat:attach:NO_TOOL');
    expect(tf.laterRejected.find((y) => y.beat === 12)!.dep).toBeUndefined();
    expect(tf.cut).toBe(false);
    // 독립: 목표 뒤 새 거부는 처음부터 simulate 한 판정 차이와 같다(장치 행동만, 최대 4)
    const r2 = applied(xx, L1_YY42_OLD_EDIT);
    const after = judgeDiff(xx, r2, L1_YY42_OLD_EDIT, 9, xx.level.totalBeats).rej.filter((k) => DEV.has(k.split(':')[1]!));
    expect(tf.laterRejected.map(keyR)).toEqual(after.slice(0, 4));
  });
});

describe('L1 (a) 목표 길 — 수단(밝히지 않음)·다른 목표의 제 계획(밝히되 강등하지 않음)·K7′ 꼬리 유지', () => {
  it('Q29(대조 — 목표 이하 수단): 1박 턱 부채 설치 넣기 → 3박 하품 캠 연결이 살아남(턱 장치 — 길 위) → newlyAccepted 없음', () => {
    const xx = run('Q29', 'main', K7P_MEANS_ITEMS);
    const hb = blameHandover(xx.level, xx.plan, xx.sim, 'jaw', 8, { maxSims: 48 })!;
    expect(hb.culprit).toMatchObject({ beat: 1, actor: 'maknae', inserted: true, action: { type: 'install', tool: 'jawFan' } });
    expect(hb.newlyAccepted).toEqual([]);
    const r2 = applied(xx, hb.edit!);
    const d = judgeDiff(xx, r2, hb.edit!, 1, 8);
    expect(d.acc.map((a) => a.key)).toEqual(['3maknae:attach:NO_SUCH_ACTUATOR']); // 수단(턱 부채는 턱 역할 장치)
  });
  for (const c of K7P_CASES) {
    it(`${c.id}(K7′ 유지): 목표 뒤 새로 받아들여짐 = ${c.accepted.map((a) => `${a.beat}${a.actor}`).join(',')} · 목표 이하 길 밖 없음`, () => {
      const xx = run(c.id, c.levelId, c.items);
      const res = c.kind === 'handover' ? blameHandover(xx.level, xx.plan, xx.sim, c.roleId, c.goalBeat, { maxSims: 48 })! : blameRoleCue(xx.level, xx.plan, xx.sim, c.roleId)!;
      expect(res.edit).toEqual({ drop: [{ beat: c.culprit.beat, actor: c.culprit.actor }], put: [] });
      expect((res.newlyAccepted ?? []).filter((a) => !a.beforeGoal).map(keyA)).toEqual(c.accepted.map((a) => `${a.beat}${a.actor}:${a.type}:${a.origReason}`));
      expect((res.newlyAccepted ?? []).filter((a) => a.beforeGoal)).toEqual([]);
    });
  }
  it('Y27(10단계 J2 — 다른 목표의 제 계획): 3박 하품 캠 연결 작동기를 턱 부채로 — 4박 맏이(날개를 쥔 배우) 날개 캠 연결이 새로 받아들여짐 → 밝히되(otherGoal 날개) 강등하지 않음 · 31박 날개 교대도 성립', () => {
    const c = J2_CASES.find((k) => k.id === 'Y27')!;
    const xx = run('Y27', c.levelId, c.items);
    const hb = blameHandover(xx.level, xx.plan, xx.sim, c.roleId, c.handoverBeat, { untilBeat: xx.Fp })!;
    expect(hb.culprit).toMatchObject({ group: c.expect.group, beat: c.expect.beat, actor: c.expect.actor });
    expect(hb.newlyAccepted).toEqual([{ beat: 4, actor: 'mat', action: { type: 'attach', tool: 'wingCam', source: 'wingWheel', actuator: 'wingFan' }, origReason: 'ACTUATOR_ALREADY_LINKED', beforeGoal: true, otherGoal: { kind: 'handover', roleId: 'wing' } }]);
    const r2 = applied(xx, hb.edit!);
    expect(okAt(r2, 'wing', 31)).toBe(true);
    expect(okAt(xx.r, 'wing', 31)).toBe(false);
    expect(xx.st.states[3]!.actors.mat!.boundRole).toBe('wing');
  });
  it('R153(11단계 K3 — 인사 장치): 6박 꼬리 못 연결 바꾸기 — 머리 경첩이 비어 9박 인사 래치(커튼콜 큐 → 머리 경첩)가 새로 받아들여짐 → otherGoal 인사, 강등하지 않음', () => {
    const c = K3_CASES.find((k) => k.id === 'R153')!;
    const xx = run('R153', c.levelId, c.items);
    const hb = blameHandover(xx.level, xx.plan, xx.sim, 'tail', 19, { maxSims: 48 })!;
    expect(hb.culprit).toMatchObject({ beat: 6, actor: 'dul' });
    expect(hb.newlyAccepted).toEqual([{ beat: 9, actor: 'mat', action: { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' }, origReason: 'ACTUATOR_ALREADY_LINKED', beforeGoal: true, otherGoal: { kind: 'bow' } }]);
    expect(deviceWindowCells(xx.level, 'headHinge', xx.level.bow!.partId).length).toBeGreaterThan(0);
    const r2 = applied(xx, hb.edit!);
    expect(okAt(r2, 'tail', 19)).toBe(true);
  });
});

// ───────────── L2 ─────────────

describe('L2 (a) 대기 교대의 바퀴 — 다른 배우가 처음 맞춘 바퀴는 그 역할의 바퀴가 아니다(K4 과차단 바로잡기)', () => {
  for (const c of L2_CASES) {
    describe(`${c.id} — ${c.title}`, () => {
      const x = () => run(c.id, 'main', c.items);
      it(`원래: 8박 턱 교대 실패 · ${c.pending.beat}박 ${c.pending.roleId} 교대 실패`, () => {
        const xx = x();
        expect(okAt(xx.r, 'jaw', 8)).toBe(false);
        expect(xx.r.reports.some((rep) => rep.handovers.some((h) => h.roleId === c.pending.roleId && h.ok))).toBe(false);
      });
      it(`blameHandover(턱, 8) culprit = ${c.expect.group} ${c.expect.beat}박 ${c.expect.actor} · 처음부터: 턱 성공·교대 잃음 0·${c.pending.roleId} 는 원래처럼 실패(요구하지 않음)`, () => {
        const xx = x();
        for (const B of [48, 64]) {
          const hb = blameHandover(xx.level, xx.plan, xx.sim, 'jaw', 8, { budget: createBlameBudget(B) })!;
          expect(hb.culprit, `${B}`).toMatchObject({ group: c.expect.group, beat: c.expect.beat, actor: c.expect.actor, action: c.expect.action });
          expect(hb.culprit!.change).toEqual(c.expect.change);
          const r2 = applied(xx, hb.edit!);
          expect(okAt(r2, 'jaw', 8)).toBe(true);
          expect(lost(xx, r2, hb.edit!)).toEqual([]);
          expect(okAt(r2, c.pending.roleId, c.pending.beat)).toBe(false);
          expect(judgeDiff(xx, r2, hb.edit!, 1, 8).rej).toEqual([]);
        }
      });
      it('턱 바퀴를 처음 맞춘(받아들여진 조정·가동) 배우는 막내 — 대기 역할 배우가 아님', () => {
        const xx = x();
        const first = xx.plan.entries
          .filter((e) => (e.action.type === 'tune' || e.action.type === 'start' || e.action.type === 'stop') && e.action.wheel === 'jawWheel' && e.beat < c.pending.beat)
          .filter((e) => xx.r.reports[e.beat - 1]!.actions.some((a) => a.actorId === e.actor && !a.auto && a.ok))
          .sort((a, b) => a.beat - b.beat)[0]!;
        expect(first.actor).toBe('maknae');
        const holder = xx.level.actors.find((a) => xx.st.states[c.pending.beat - 1]!.actors[a.id]?.boundRole === c.pending.roleId)!.id;
        expect(holder).not.toBe('maknae');
      });
      it('연쇄(엔진 첫 처방 → 다음 패널 처방 …)로 끝까지 성공(예산 48, 최대 4번)', () => {
        const xx = x();
        let plan = xx.plan;
        let ok = false;
        for (let k = 0; k < 4 && !ok; k++) {
          const r = simulate(xx.level, plan);
          const f = r.outcome.failures[0];
          if (!f) {
            ok = true;
            break;
          }
          const st = simulate(xx.level, plan, { judge: false });
          const sim = { states: st.states, reports: r.reports.slice(0, f.beat) };
          expect(f.reason).toBe('MISSED_BUS');
          const role = xx.level.actors.find((a) => a.id === f.actorId)!.roleId!;
          const T = r.reports.find((rep) => rep.handovers.some((h) => h.roleId === role && !h.ok))!.beat;
          const hb = blameHandover(xx.level, plan, sim, role, T, { budget: createBlameBudget(48) })!;
          expect(hb.edit, `${k}`).not.toBeNull();
          plan = applyPlanEdit(plan, hb.edit!);
        }
        expect(ok || simulate(xx.level, plan).outcome.success).toBe(true);
      });
    });
  }
  it('W6·W24·W55: probeWheelStart(턱 바퀴) foreignRoles = [] · linkFirst false · start = 7박 막내(10단계 처방 그대로)', () => {
    for (const id of ['W6', 'W24', 'W55']) {
      const c = L2_CASES.find((k) => k.id === id)!;
      const xx = run(c.id, 'main', c.items);
      const p = probeWheelStart(xx.level, xx.plan, xx.sim, 'jaw', 8, 'jawWheel', { untilBeat: xx.Fp })!;
      expect([p.foreignRoles, p.linkFirst, p.start], id).toEqual([[], false, { beat: 7, actor: 'maknae' }]);
      expect(p.rejected, id).toEqual([]);
    }
  });
  for (const c of K4_CASES) {
    it(`K4 원래 목표 ${c.id} 그대로: 날개 바퀴는 맏이가 처음 맞춘 바퀴 → retune·가동은 날개 길 → rejected breaks {wing, ${c.wing}, origOk false} · foreignRoles [wing]·linkFirst · culprit = 연결 바퀴 바꾸기`, () => {
      const xx = run(c.id, 'main', c.items);
      const p = probeWheelStart(xx.level, xx.plan, xx.sim, 'jaw', 8, 'wingWheel', { untilBeat: xx.Fp })!;
      expect([p.start, p.retune]).toEqual([null, null]);
      expect(p.rejected.length).toBeGreaterThan(0);
      for (const r of p.rejected) expect(r.breaks).toEqual({ roleId: 'wing', beat: c.wing, origOk: false });
      expect([p.foreignRoles, p.linkFirst]).toEqual([['wing'], true]);
      expect(okAt(xx.r, 'wing', c.wing)).toBe(false); // origOk 의 독립 근거
      const hb = blameHandover(xx.level, xx.plan, xx.sim, 'jaw', 8, { untilBeat: xx.Fp, wheelStart: p })!;
      expect(hb.culprit).toMatchObject({ beat: c.link.beat, actor: 'maknae', change: { kind: 'attach', source: 'jawWheel' } });
    });
  }
});

describe('L2 (b) breaks.origOk — 원래 성공하던 교대(잃음)와 원래 실패하던 교대(길이 막힘)를 가른다', () => {
  it('PHASEFIX10(A_RUN·B_RUN): 날개 교대는 원래 성공 → origOk true · K4: 원래 실패 → origOk false (원래 판정과 같음)', () => {
    for (const c of PHASEFIX10_CASES) {
      const xx = run(c.id, 'main', c.items);
      const ei = xx.plan.entries.findIndex((e) => e.beat === c.attach[0] && e.actor === c.attach[1] && e.action.type === 'attach');
      const pr = probeRelink(xx.level, xx.plan, xx.sim, ei, c.actuator, { roleId: 'jaw', handoverBeat: 8, untilBeat: xx.Fp })!;
      expect(pr.phaseFixRejected.length).toBeGreaterThan(0);
      for (const r of pr.phaseFixRejected) expect(r.breaks!.origOk).toBe(okAt(xx.r, r.breaks!.roleId, r.breaks!.beat));
      expect(pr.phaseFixRejected[0]!.breaks!.origOk).toBe(true);
    }
  });
});

// ───────────── L3 ─────────────

describe('L3 probeExitMove (d) 마감 이하 받아들여진 마지막 이동의 경로 바꾸기 — SPEC 반대 전략(main-late-*)', () => {
  for (const c of L3_CASES) {
    it(`${c.id}: 첫 실패 ${c.deadline}박 MISSED_BUS(${c.actorId}) · fix = ${c.deadline}박 이동을 '달려서 통로 → 트랩'으로(path, 원래 받아들여짐) · ${c.deadline}박 탑승 · 처음부터 끝까지 성공`, () => {
      const xx = solRun(c.id);
      expect(xx.r.outcome.failures[0]).toMatchObject({ beat: c.deadline, reason: 'MISSED_BUS', actorId: c.actorId });
      expect(xx.st.states[c.deadline - 1]!.actors[c.actorId]!.cell).toEqual(c.from);
      for (const B of [48, 64]) {
        const p = probeExitMove(xx.level, xx.plan, xx.sim, c.actorId, c.deadline, { budget: createBlameBudget(B) })!;
        expect(p.fix, `${B}`).toMatchObject({ kind: 'path', beat: c.deadline, toBeat: c.deadline, action: L3_RUN_EXIT, rejectedReason: null, boardBeat: c.deadline });
        expect(p.edit).toEqual({ drop: [], put: [{ beat: c.deadline, actor: c.actorId, action: L3_RUN_EXIT }] });
        const r2 = applied(xx, p.edit!);
        expect(r2.outcome.success).toBe(true);
        expect(r2.outcome.exitBeats[c.actorId]).toBe(c.deadline);
        expect(lost(xx, r2, p.edit!)).toEqual([]);
        expect(p.check!.newlyRejected).toEqual([]);
      }
    });
  }
  it('(s) K6 대표 7건: 11단계 처방 그대로(경로 바꾸기 (d) 는 옮기기·거부된 이동 경로·넣기 뒤에 시험)', () => {
    for (const c of K6_CASES) {
      const xx = run(c.id, c.levelId, c.items);
      const p = probeExitMove(xx.level, xx.plan, xx.sim, c.actorId, c.deadline)!;
      expect(p.fix, c.id).toMatchObject({ kind: c.expect.kind, beat: c.expect.beat, toBeat: c.expect.toBeat, action: c.expect.action, boardBeat: c.expect.boardBeat });
    }
  });
});

// ───────────── L5 ─────────────

describe('L5 딸린 거부 — X89(3단계 계획): 편집이 치운 장치를 대상으로 하던 뒤 행동의 거부는 강등 사유가 아니다', () => {
  const x = () => run('X89', 'main', L5_X89_ITEMS);
  it('원래: 46박 날개 퇴장 뒤 큐 실패(POST_EXIT_CUE) · 28박 날개 부채 설치·32박 옮기기 받아들여짐', () => {
    const xx = x();
    expect(xx.r.outcome.failures[0]).toMatchObject({ beat: 46, reason: 'POST_EXIT_CUE', roleId: 'wing' });
    for (const n of [28, 32]) expect(xx.r.reports[n - 1]!.actions.find((a) => a.actorId === 'mat' && !a.auto)!.ok).toBe(true);
  });
  it('blameRoleCue(날개): 지목 = 28박 날개 부채 설치 빼기 · newlyRejected = [32박 맏이 옮기기 NO_SUCH_ACTUATOR, dep] · 처음부터 끝까지 성공', () => {
    const xx = x();
    for (const B of [48, 64]) {
      const br = blameRoleCue(xx.level, xx.plan, xx.sim, 'wing', { untilBeat: xx.Fp, budget: createBlameBudget(B) })!;
      expect(br.edit, `${B}`).toEqual({ drop: [{ beat: 28, actor: 'mat' }], put: [] });
      expect(br.newlyRejected).toEqual([{ beat: 32, actor: 'mat', action: { type: 'shift', actuator: 'wingFan', cell: { r: 2, c: 2 } }, reason: 'NO_SUCH_ACTUATOR', dep: true }]);
      const r2 = applied(xx, br.edit!);
      expect(r2.outcome.success).toBe(true);
      expect(judgeDiff(xx, r2, br.edit!, 1, br.failBeat).rej).toEqual(['32mat:shift:NO_SUCH_ACTUATOR']);
      expect(r2.states[31]!.actuators.wingFan).toBeUndefined(); // 32박 시작에 대상이 없음(편집이 치움)
    }
  });
  it('11단계가 고른 값 바꾸기(32박 옮길 칸 1레일·4열)는 F 뒤 패널 박 전에 새 실패(45박 꼬리 퇴장 뒤 큐) — 잔여 예고 범위: freshFailure 로 알릴 사실', () => {
    const xx = x();
    const old: PlanEditSpec = { drop: [], put: [{ beat: 32, actor: 'mat', action: { type: 'shift', actuator: 'wingFan', cell: { r: 0, c: 3 } } }] };
    const r2 = applied(xx, old);
    expect(r2.outcome.failures[0]).toMatchObject({ beat: 45, reason: 'POST_EXIT_CUE', roleId: 'tail' });
    expect(r2.outcome.failures[0]!.beat).toBeLessThan(xx.Fp);
  });
});

describe('L5 freshFailure — blameRoleCue 의 잔여 예고 범위를 다른 처방 함수(목표 뒤 패널 박까지 처음 난 실패)와 맞춤', () => {
  it('지목이 있는 고정물마다: freshFailure 는 처음부터 적용했을 때 F 뒤 패널 박까지 처음 난 새 실패(이 역할 자신의 퇴장 뒤 큐·동반 실패 제외)와 같다', () => {
    const cases: Array<[string, string, Item[], string]> = [
      ['X89', 'main', L5_X89_ITEMS, 'wing'],
      ...K7P_CASES.filter((c) => c.kind === 'roleCue').map((c) => [c.id, c.levelId, c.items, c.roleId] as [string, string, Item[], string]),
    ];
    for (const [id, lv, items, role] of cases) {
      const xx = run(id, lv, items);
      const br = blameRoleCue(xx.level, xx.plan, xx.sim, role, { untilBeat: xx.Fp })!;
      if (!br.edit || br.raisedUnchecked) continue;
      const r2 = applied(xx, br.edit);
      const origFp = xx.r.reports[xx.Fp - 1]!.failures;
      const co = (f: { reason: string; roleId?: string; actorId?: string }) =>
        origFp.some((o) => o.reason === f.reason && (o.roleId ?? null) === (f.roleId ?? null) && (o.actorId ?? null) === (f.actorId ?? null));
      let want: unknown = null;
      for (let n = br.failBeat + 1; n <= xx.Fp && want === null; n++) {
        const fl = r2.reports[n - 1]!.failures.filter((f) => !(n === xx.Fp && co(f)));
        if (fl.length) {
          const f = fl.find((y) => !(y.reason === 'POST_EXIT_CUE' && y.roleId === role));
          want = f ? { beat: n, reason: f.reason, ...(f.roleId ? { roleId: f.roleId } : {}), ...(f.actorId ? { actorId: f.actorId } : {}) } : null;
          break;
        }
      }
      expect(br.freshFailure ?? null, id).toEqual(want);
    }
  });
});

// ───────────── L6 ─────────────

type RxOut = { edit: PlanEditSpec | null; goal: number; nr: NewReject[]; na: NewAccept[]; lr: NewReject[] | undefined; co: unknown; cut?: boolean };
/** 패널 실패 하나의 엔진 처방(kind — 의심·역할 큐·교대 지목·멈춘 바퀴·퇴장 이동, role = 목표 역할) */
type Rx = { kind: string; role: string | null; run: (o: { budget?: ReturnType<typeof createBlameBudget>; tails?: boolean; coFixes?: readonly CoFix[]; maxSims?: number }) => RxOut | null };
function rxOf(x: Run): Rx[] {
  const out: Rx[] = [];
  for (const f of x.r.reports[x.Fp - 1]!.failures) {
    if (f.reason === 'SUSPICION')
      out.push({
        kind: 'susp',
        role: null,
        run: (o) => {
          const s = blameSuspicion(x.level, x.plan, x.sim, f.beat, o);
          return s && { edit: s.edit ?? null, goal: s.failBeat, nr: s.newlyRejected ?? [], na: s.newlyAccepted ?? [], lr: s.laterRejected, co: s.coFailures, cut: s.tailCut };
        },
      });
    if (f.reason === 'POST_EXIT_CUE' && f.roleId)
      out.push({
        kind: `cue:${f.roleId}`,
        role: f.roleId,
        run: (o) => {
          const b = blameRoleCue(x.level, x.plan, x.sim, f.roleId!, { ...o, untilBeat: x.Fp });
          return b && { edit: b.edit ?? null, goal: b.failBeat, nr: b.newlyRejected ?? [], na: b.newlyAccepted ?? [], lr: b.laterRejected, co: b.coFailures, cut: b.tailCut };
        },
      });
    if (f.reason === 'MISSED_BUS' && f.actorId) {
      const role = x.level.actors.find((a) => a.id === f.actorId)?.roleId;
      if (role && !okMap(x.r).has(role)) {
        const T = x.r.reports.find((rep) => rep.handovers.some((h) => h.roleId === role && !h.ok))?.beat;
        if (T && T <= x.Fp) {
          out.push({
            kind: `ho:${role}`,
            role,
            run: (o) => {
              const h = blameHandover(x.level, x.plan, x.sim, role, T, o);
              return h && { edit: h.edit ?? null, goal: h.handoverBeat, nr: h.newlyRejected ?? [], na: h.newlyAccepted ?? [], lr: h.laterRejected, co: h.coFailures, cut: h.tailCut };
            },
          });
          for (const w of x.level.wheels)
            if (x.st.states[T - 1]!.wheels[w.id]?.running === false)
              out.push({
                kind: `wheel:${w.id}`,
                role,
                run: (o) => {
                  const p = probeWheelStart(x.level, x.plan, x.sim, role, T, w.id, { ...o, untilBeat: x.Fp });
                  return p && p.check && { edit: p.edit, goal: p.handoverBeat, nr: p.check.newlyRejected, na: p.check.newlyAccepted ?? [], lr: p.check.laterRejected, co: p.check.coFailures, cut: p.check.tailCut };
                },
              });
        }
      } else
        out.push({
          kind: `exit:${f.actorId}`,
          role: null,
          run: (o) => {
            const p = probeExitMove(x.level, x.plan, x.sim, f.actorId!, f.beat, o);
            return p && p.check && { edit: p.edit, goal: p.deadline, nr: p.check.newlyRejected, na: p.check.newlyAccepted ?? [], lr: p.check.laterRejected, co: p.check.coFailures, cut: p.check.tailCut };
          },
        });
    }
  }
  return out;
}
const L6_SET = (): Array<[string, Run]> => [
  ['YY42', run('YY42', 'main', L1_YY42_ITEMS)],
  ['X89', run('X89', 'main', L5_X89_ITEMS)],
  ...K7P_CASES.map((c) => [c.id, run(c.id, c.levelId, c.items)] as [string, Run]),
  ...K3_CASES.map((c) => [c.id, run(c.id, c.levelId, c.items)] as [string, Run]),
  ...L2_CASES.slice(0, 2).map((c) => [c.id, run(c.id, 'main', c.items)] as [string, Run]),
  ['main-late-maknae', solRun('main-late-maknae')],
];

describe('L6 꼬리 분리 — opts.tails = false + tailFacts = 기본 결과(예산 충분) · 결정성 · 꼬리를 미루면 처방 계산은 같은 예산을 덜 씀', () => {
  it('고정물의 모든 엔진 처방: 지목 편집 같음 · 목표 이하(beforeGoal) 같음 · 꼬리(목표 뒤 받아들여짐·새 거부·stillFixable) = tailFacts', () => {
    for (const [id, x] of L6_SET()) {
      for (const rx of rxOf(x)) {
        // 동반 실패 처방(K3 — 같은 패널의 교대 지목)을 coFixes 로
        const coFixes: CoFix[] = [];
        for (const f of x.r.reports[x.Fp - 1]!.failures) {
          if (f.reason !== 'MISSED_BUS' || !f.actorId) continue;
          const role = x.level.actors.find((a) => a.id === f.actorId)?.roleId;
          const T = role ? x.r.reports.find((rep) => rep.handovers.some((h) => h.roleId === role && !h.ok))?.beat : undefined;
          const cf = role && T && T <= x.Fp ? handoverCoFix(blameHandover(x.level, x.plan, x.sim, role, T, { maxSims: 48 })) : null;
          if (cf) coFixes.push(cf);
        }
        const full = rx.run({ coFixes });
        const main = rx.run({ coFixes, tails: false });
        if (!full || !full.edit) continue;
        expect(main!.edit, `${id} ${rx.kind}`).toEqual(full.edit);
        expect(main!.lr, `${id} ${rx.kind}`).toBeUndefined();
        expect(main!.na.every((a) => a.beforeGoal), `${id} ${rx.kind}`).toBe(true);
        const tf: TailFacts = tailFacts(x.level, x.plan, x.sim, full.edit, full.goal, { coFailures: main!.co as never, coFixes });
        expect([...main!.na, ...tf.newlyAccepted], `${id} ${rx.kind}`).toEqual(full.na);
        expect(tf.laterRejected, `${id} ${rx.kind}`).toEqual(full.lr);
        expect(tf.coFailures, `${id} ${rx.kind}`).toEqual(full.co);
        expect(tf.cut).toBe(false);
      }
    }
  });
  it.each([48, 64])('예산 %i: 같은 입력·같은 남은 예산이면 같은 결과(JSON)·같은 사용량 · tails false 가 쓴 양 ≤ tails 켬', (B) => {
    for (const [id, x] of L6_SET()) {
      for (const rx of rxOf(x)) {
        const b1 = createBlameBudget(B);
        const b2 = createBlameBudget(B);
        const a = rx.run({ budget: b1, tails: false });
        const b = rx.run({ budget: b2, tails: false });
        expect(JSON.stringify(a), `${id} ${rx.kind}`).toBe(JSON.stringify(b));
        expect(b1.used).toBe(b2.used);
        const b3 = createBlameBudget(B);
        rx.run({ budget: b3 });
        expect(b1.used, `${id} ${rx.kind}`).toBeLessThanOrEqual(b3.used);
        if (!a?.edit) continue;
        // 남은 예산으로 꼬리: 같은 남은 예산이면 같은 결과
        const t1 = tailFacts(x.level, x.plan, x.sim, a.edit, a.goal, { budget: { ...b1 } });
        const t2 = tailFacts(x.level, x.plan, x.sim, a.edit, a.goal, { budget: { ...b2 } });
        expect(JSON.stringify(t1)).toBe(JSON.stringify(t2));
      }
    }
  });
  it('예산이 모자라면 꼬리 스캔은 본 박까지만(cut) — 없다는 단정이 아님', () => {
    const x = run('YY42', 'main', L1_YY42_ITEMS);
    const tf = tailFacts(x.level, x.plan, x.sim, L1_YY42_OLD_EDIT, 8, { budget: { limit: 0.25, used: 0, exhausted: false } });
    expect(tf.cut).toBe(true);
    expect(tf.scannedTo).toBeLessThan(12);
    expect(tf.laterRejected).toEqual([]);
  });
});

// ───────────── 불변식 ─────────────

const INV = (): Array<[string, Run]> => [
  ...L6_SET(),
  ...L2_CASES.slice(2).map((c) => [c.id, run(c.id, 'main', c.items)] as [string, Run]),
  ...K4_CASES.map((c) => [c.id, run(c.id, 'main', c.items)] as [string, Run]),
  ...J2_CASES.map((c) => [c.id, run(`J2:${c.id}`, c.levelId, c.items)] as [string, Run]),
  ...WHEELSRC10_CASES.map((c) => [c.id, run(`WS:${c.id}`, 'main', c.items)] as [string, Run]),
  ['main-late-dul', solRun('main-late-dul')],
  ['main-late-mat', solRun('main-late-mat')],
];

/** 독립 길 판정(L1 a 정의를 규칙에서 다시 적음): 목표 배우의 래치 아닌 항목 · 목표 역할(주인 = 처음 작업대 배우의 역할, 없으면 주인 없음) 장치의 설치·옮기기·못·캠 연결 · 편집이 넣은 대상 */
function onGoalPath(x: Run, rx: Rx, goal: number, e: PlanEditSpec, a: { beat: number; actor: string; action: Action }): boolean {
  const lv = x.level;
  const latch = a.action.type === 'attach' && lv.tools.find((t) => t.id === (a.action as { tool: string }).tool)?.type === 'latch';
  if (latch) return false;
  const role = rx.role;
  // 목표 배우: 교대 = 그 박 시작에 그 역할을 쥔 배우, 역할 큐 = 교대한 배우(교대 박까지 — 여기서는 보수적으로 목표 박 시작에 쥔 배우가 없으면 길 장치만), 탑승 = 그 배우
  const goalActor = rx.kind.startsWith('exit:') ? rx.kind.slice(5) : role ? lv.actors.find((y) => x.st.states[Math.max(0, goal - 1)]!.actors[y.id]?.boundRole === role)?.id ?? null : null;
  if (goalActor && a.actor === goalActor) return true;
  const ownerOf = (t: string) => lv.actors.find((y) => y.roleId && y.workbench.includes(t))?.roleId ?? null;
  const target = a.action.type === 'install' ? a.action.tool : a.action.type === 'shift' || a.action.type === 'attach' ? a.action.actuator : null;
  if (target && e.put.some((p) => (p.action.type === 'install' ? p.action.tool : p.action.type === 'shift' || p.action.type === 'attach' ? p.action.actuator : null) === target)) return true;
  if (target && role && (ownerOf(target) ?? role) === role) return true;
  return false;
}

describe('불변식(12단계 고정물 + 11단계 K·10단계 J2·WHEELSRC): 엔진이 낸 모든 편집을 처음부터 적용', () => {
  it.each(INV().map(([id, x]) => [id, x] as const))('%s: 목표 달성 · 교대 잃음 0 · 목표 앞 새 실패 0 · 밝히지 않은 새 거부 0(목표 이하 newlyRejected·목표 뒤 laterRejected) · 길 밖 새 받아들여짐은 밝힘 · 밝힌 사실은 참', (_id, x) => {
    for (const rx of rxOf(x)) {
      const res = rx.run({ maxSims: 48 });
      if (!res?.edit) continue;
      const e = res.edit;
      const r2 = applied(x, e);
      const b = editFirst(e);
      // 목표
      if (rx.kind.startsWith('ho:') || rx.kind.startsWith('wheel:')) expect(okAt(r2, rx.role!, res.goal), rx.kind).toBe(true);
      if (rx.kind.startsWith('exit:')) expect(r2.outcome.boarded[rx.kind.slice(5)], rx.kind).toBe(true);
      if (rx.kind === 'susp') expect(r2.reports[res.goal - 1]!.suspicionAfter, rx.kind).toBeLessThan(x.level.suspicionLimit);
      expect(lost(x, r2, e), rx.kind).toEqual([]);
      expect(r2.outcome.failures.filter((f) => f.beat >= b && f.beat < res.goal), rx.kind).toEqual([]);
      const d = judgeDiff(x, r2, e, b, x.level.totalBeats);
      // 새 거부: 목표 이하 = newlyRejected(독립·딸린 모두 — 밝히지 않은 것 0, 각 최대 4), 목표 뒤 장치 행동 = laterRejected(최대 4)
      const upto = d.rej.filter((k) => Number(k.match(/^\d+/)![0]) <= res.goal);
      for (const k of upto.slice(0, 4)) expect(res.nr.map(keyR), `${rx.kind} 목표 이하 새 거부 ${k}`).toContain(k);
      for (const k of res.nr.map(keyR)) expect(upto, `${rx.kind} 밝힌 거부 ${k}`).toContain(k);
      const lr = (res.lr ?? []).map(keyR);
      const afterRej = d.rej.filter((k) => Number(k.match(/^\d+/)![0]) > res.goal && DEV.has(k.split(':')[1]!));
      expect(lr, `${rx.kind} 목표 뒤 새 거부`).toEqual(afterRej.slice(0, 4));
      // 새 받아들여짐: 목표 뒤 = 밝힌 것과 같음(최대 4), 목표 이하 길 밖 = 모두 밝힘, 밝힌 것은 참
      const accAfter = d.acc.filter((a) => a.beat > res.goal).map((a) => a.key);
      expect(res.na.filter((a) => !a.beforeGoal).map(keyA), `${rx.kind} 목표 뒤 새 받아들여짐`).toEqual(accAfter.slice(0, 4));
      const offPath = d.acc.filter((a) => a.beat <= res.goal && !onGoalPath(x, rx, res.goal, e, a)).map((a) => a.key);
      const told = res.na.filter((a) => a.beforeGoal).map(keyA);
      for (const k of offPath.slice(0, 4)) expect(told, `${rx.kind} 길 밖 ${k}`).toContain(k);
      for (const k of told) expect(d.acc.map((a) => a.key), `${rx.kind} 밝힌 ${k}`).toContain(k);
    }
  });
});

