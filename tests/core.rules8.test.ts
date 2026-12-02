/**
 * 8단계 계약 고정 (엔진·콘텐츠 담당) — src/core/blame.ts 확장(안내 전용, 판정 값·규칙 불변).
 *  - G1 blameRoleCue 대상 = D ∪ X: 침입 장치 X(F 박 판정 장면에서 부위 창에 닿는 D 밖 비고정 작동기 + 그 신호·바퀴), 후보마다 via,
 *    침입 후보 몫(시도 한도 안에서 최근 침입 후보 2개는 반드시 시험).
 *  - G2 사전 설치 역할(처음부터 아무 배우도 쥐지 않은 역할 — 리허설 2 턱)은 H = 0.
 *  - G3 residual: culprit(또는 묶음)을 뺀 반사실을 untilBeat 까지 이어 간 다음 큐 실패. 묶음 재진술에 F 뒤 같은 값도 넣음(O4).
 *  - G4 probeRelink.phaseFix·anySubposeOk(위상 가정 시험).
 *  - G5 blameSuspicion(의심 한도 도달의 원인 행동).
 * 기대값의 근거: tests/fixtures/blamePlans.ts BLAME8_CASES·RELINK_PHASE_CASES 의 why(규칙 손 셈). 반사실·residual·의심 culprit 은
 * 후보를 뺀 계획으로 simulate 를 **처음부터** 다시 돌려 독립으로 확인하고, D·X 는 공개 API(devicesInWindow·sceneAt)와
 * 독립 판정기(holdOracle.signalTargets)로 다시 잰다.
 */
import { describe, expect, it } from 'vitest';
import {
  actionsForBeat,
  blameRoleCue,
  blameSuspicion,
  devicesInWindow,
  planIssues,
  probeRelink,
  sceneAt,
  sceneOfState,
  serializePlan,
  setAction,
  simulate,
  stateHash,
  type Action,
  type BlameResult,
  type BlameSim,
  type LevelData,
  type Plan,
  type SimResult,
  type Subpose,
  type SuspicionBlame,
} from '../src/core/index';
import { probeWheelStart, replayBowTrack, type SuspicionCandidate } from '../src/core/blame';
import { getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, SOLUTIONS } from '../src/levels/solutions';
import { signalTargets } from './fixtures/holdOracle';
import {
  BLAME8_CASES,
  BLAME_CASES,
  B1_NOTUNE_ITEMS,
  B1_PHASE_ITEMS,
  B1_WINGCELL_ITEMS,
  B1_WINGTUNE_ITEMS,
  B2_NOSTART_ITEMS,
  B2_REH1_ITEMS,
  B2_T1_NOSTART_ITEMS,
  IC_ITEMS,
  I5R_ITEMS,
  O4_ITEMS,
  RELINK_PHASE_CASES,
  blamePlan,
  type BlameCase8,
  type RoleBlame8,
} from './fixtures/blamePlans';

type Run = { level: LevelData; plan: Plan; r: SimResult; st: SimResult; sim: BlameSim };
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
const caseRun = (c: BlameCase8) => run(c.id, c.levelId, blamePlan(c.items, c.levelId));

const preinstalled = (level: LevelData, roleId: string) => !level.actors.some((a) => a.roleId === roleId);

/**
 * 독립 판정(처음부터): 계획에서 (박, 배우) 항목들을 지운 계획을 1박부터 until 까지 simulate.
 * H' = 그 역할의 성공한 교대 박(사전 설치 역할은 0), bad = H' 뒤 그 역할 부위 큐 실패(박·종류).
 */
const scratchCache = new Map<string, SimResult>();
function scratch(level: LevelData, plan: Plan, roleId: string | null, remove: Array<[number, string]>, until: number) {
  let p = plan;
  for (const [b, a] of remove) p = setAction(p, b, a, null);
  const key = `${level.id}|${until}|${serializePlan(p)}`;
  let r = scratchCache.get(key);
  if (!r) scratchCache.set(key, (r = simulate(level, p, { untilBeat: until })));
  let H: number | null = roleId && preinstalled(level, roleId) ? 0 : null;
  if (roleId) for (const rep of r.reports) if (rep.handovers.some((h) => h.roleId === roleId && h.ok)) H = rep.beat;
  const bad =
    H === null || !roleId
      ? []
      : r.reports
          .filter((rep) => rep.beat > H! && rep.cueChecks.some((c) => c.roleId === roleId && !c.ok))
          .map((rep) => ({ beat: rep.beat, kind: rep.cueChecks.find((c) => c.roleId === roleId && !c.ok)!.kind === 'hold' ? 'hold' : 'required' }));
  return { r, H, bad, plan: p };
}
/** 의심 후보의 편집(빼기 / 값 바꾸기·넣기 — B1)을 적용한 계획을 처음부터 until 까지(독립) */
function scratchEdit(level: LevelData, plan: Plan, c: { beat: number; actor: string; action: Action; change: unknown }, until: number) {
  const p = c.change ? setAction(plan, c.beat, c.actor, c.action) : setAction(plan, c.beat, c.actor, null);
  const key = `${level.id}|${until}|${serializePlan(p)}`;
  let r = scratchCache.get(key);
  if (!r) scratchCache.set(key, (r = simulate(level, p, { untilBeat: until })));
  return r;
}
const fixedBy = (s: ReturnType<typeof scratch>, F: number) => s.H !== null && s.H <= F && s.bad.every((b) => b.beat > F);
const residualOf = (s: ReturnType<typeof scratch>, F: number) => s.bad.find((b) => b.beat > F) ?? null;

/** 행동이 닿는 대상(바퀴 행동 = 바퀴, 옮기기·설치 = 작동기, 연결 = 작동기·동력원) */
function targets(a: Action): { acts: string[]; wheels: string[] } {
  switch (a.type) {
    case 'tune':
    case 'start':
    case 'stop':
      return { acts: [], wheels: [a.wheel] };
    case 'shift':
      return { acts: [a.actuator], wheels: [] };
    case 'install':
      return { acts: [a.tool], wheels: [] };
    case 'attach':
      return { acts: [a.actuator], wheels: [a.source] };
    default:
      return { acts: [], wheels: [] };
  }
}
const touches = (a: Action, d: { actuators: string[]; wheels: string[] }) => {
  const t = targets(a);
  return t.acts.some((x) => d.actuators.includes(x)) || t.wheels.some((x) => d.wheels.includes(x));
};

function bestMs(f: () => unknown, n = 3): number {
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    f();
    best = Math.min(best, performance.now() - t);
  }
  return best;
}

const blameOf = (c: BlameCase8, roleId: string, opts: { maxSims?: number; maxSimBeats?: number } = {}): BlameResult | null => {
  const { level, plan, sim } = caseRun(c);
  return blameRoleCue(level, plan, sim, roleId, { ...opts, untilBeat: c.firstFailure.beat });
};

// ─────────────────────────────────────────────────────────────────────────────

describe('8단계 고정물(tests/fixtures/blamePlans.ts BLAME8_CASES·RELINK_PHASE_CASES)', () => {
  it('사례 목록 = 검토관 재현 I1·I2·I5·U1·U2·U6·U7·O3·O4·X1·S1·S3·S4·R1a·R2a + 침입 몫 I5R, 위상 T1P1·T1·T2', () => {
    expect(BLAME8_CASES.map((c) => c.id)).toEqual(['I1', 'I2', 'I5', 'I5R', 'U1', 'U2', 'U6', 'U7', 'O3', 'O4', 'X1', 'S1', 'S3', 'S4', 'R1a', 'R2a']);
    expect(RELINK_PHASE_CASES.map((c) => c.id)).toEqual(['T1P1', 'T1', 'T2']);
    for (const c of BLAME8_CASES) {
      const level = getLevel(c.levelId);
      expect([...c.roles.map((r) => r.roleId), ...c.nullRoles].sort()).toEqual(level.roles.map((r) => r.id).sort());
    }
  });
});

for (const c of BLAME8_CASES) {
  describe(`${c.id} — ${c.title}`, () => {
    it(`계획 거부 ${c.issues.length ? c.issues.map(([b, a, r]) => `${b}${a}:${r}`).join(' ') : '없음'} · 첫 실패 ${c.firstFailure.beat}박 ${c.firstFailure.reason}${c.firstFailure.roleId ? `(${c.firstFailure.roleId})` : ''}`, () => {
      const { level, plan, r } = caseRun(c);
      expect(planIssues(level, plan).map((i) => [i.beat, i.actorId, i.reason])).toEqual(c.issues);
      expect(r.outcome.success).toBe(false);
      const f = r.outcome.failures[0]!;
      expect({ beat: f.beat, reason: f.reason, roleId: f.roleId }).toEqual({ beat: c.firstFailure.beat, reason: c.firstFailure.reason, roleId: c.firstFailure.roleId });
    });

    for (const nr of c.nullRoles) {
      it(`${nr}: blameRoleCue = null(성공한 교대 뒤 ${c.firstFailure.beat}박까지 그 역할 큐 실패 없음 또는 교대 없음)`, () => {
        expect(blameOf(c, nr)).toBeNull();
      });
    }

    for (const e of c.roles) {
      describe(`${e.roleId}: H${e.handoverBeat} F${e.failBeat}(${e.failKind}) → ${e.culprit ? `culprit ${e.culprit.beat}박 ${e.culprit.actor} ${e.culprit.type}(${e.culprit.via})` : `묶음 ${e.group?.lead}+${e.group?.restatements.join('·')}`} · residual ${e.residual ? `${e.residual.beat}(${e.residual.kind})` : '없음'}`, () => {
        const get = () => blameOf(c, e.roleId)!;

        it('H·F·D·X(침입 장치) — D·X 는 장면·신호로 독립 재측정', () => {
          const b = get();
          const { level, plan, r, st } = caseRun(c);
          expect(b).not.toBeNull();
          expect([b.handoverBeat, b.failBeat, b.failKind]).toEqual([e.handoverBeat, e.failBeat, e.failKind]);
          expect(b.devices).toEqual(e.devices);
          expect(b.intruders).toEqual(e.intruders);
          const role = level.roles.find((x) => x.id === e.roleId)!;
          const des = role.designatedSubposes as Subpose[];
          // H: 교대 배우(보고서) — 사전 설치 역할은 아무도 쥐지 않음
          if (e.actorId) {
            const ho = r.reports[e.handoverBeat - 1]!.handovers.find((h) => h.roleId === e.roleId)!;
            expect([ho.actorId, ho.ok]).toEqual([e.actorId, true]);
          } else {
            expect(e.handoverBeat).toBe(0);
            expect(preinstalled(level, e.roleId)).toBe(true);
            expect(r.reports.some((rep) => rep.handovers.some((h) => h.roleId === e.roleId))).toBe(false);
          }
          // D(독립): 교대 박 시작 상태에서 신호가 걸린 비고정 작동기 중 지정 서브포즈(H = 0 이면 0박 정지·1박 지정 서브포즈)에 창에 닿는 것
          const prevH = st.states[Math.max(0, e.handoverBeat - 1)]!;
          const linked = signalTargets(prevH);
          const hb = Math.max(1, e.handoverBeat);
          const scenesH = des.map((q) => sceneAt(level, prevH, actionsForBeat(plan, hb), hb, q));
          if (e.handoverBeat === 0) scenesH.push(sceneOfState(level, prevH));
          const inH = new Set(scenesH.flatMap((sc) => devicesInWindow(level, sc, role.partId)));
          expect([...inH].filter((id) => linked.has(id) && !prevH.actuators[id]!.fixed).sort()).toEqual([...e.devices.actuators].sort());
          // X(독립): F 박 판정 장면(필수 = 지정 서브포즈, 걸쇠 유지 = q0~q3)에서 창에 닿는 비고정 작동기 − D
          const prevF = st.states[e.failBeat - 1]!;
          const qsF: Subpose[] = e.failKind === 'hold' ? [0, 1, 2, 3] : des;
          const inF = new Set(qsF.flatMap((q) => devicesInWindow(level, sceneAt(level, prevF, actionsForBeat(plan, e.failBeat), e.failBeat, q), role.partId)));
          expect([...inF].filter((id) => !prevF.actuators[id]!.fixed && !e.devices.actuators.includes(id)).sort()).toEqual([...e.intruders.actuators].sort());
          expect(b.intruders.actuators.filter((x) => b.devices.actuators.includes(x))).toEqual([]);
          // F 전(H 뒤) 그 역할 큐 통과, F 실패
          for (let n = e.handoverBeat + 1; n < e.failBeat; n++) expect(r.reports[n - 1]!.cueChecks.filter((x) => x.roleId === e.roleId && !x.ok)).toEqual([]);
          expect(r.reports[e.failBeat - 1]!.cueChecks.some((x) => x.roleId === e.roleId && !x.ok && (x.kind ?? 'required') === e.failKind)).toBe(true);
        });

        it(`후보 ${e.candidates.map((x) => `${x.beat}${x.via === 'intruder' ? 'X' : ''}${x.noop ? '(noop)' : ''}`).join('·')} · 시험 ${e.tests.map(([bt, f]) => `${bt}${f ? '✓' : '✗'}`).join(' ')}`, () => {
          const b = get();
          expect(b.candidates.map((x) => ({ beat: x.beat, actor: x.actor, type: x.action.type, noop: x.noop, via: x.via }))).toEqual(e.candidates);
          expect(b.candidates.filter((x) => x.tested).map((x) => [x.beat, x.fixes])).toEqual(e.tests);
          // via 는 대상이 D 에 닿으면 device, 아니면(X 에만 닿음) intruder
          for (const x of b.candidates) {
            expect(x.via).toBe(touches(x.action, b.devices) ? 'device' : 'intruder');
            if (x.via === 'intruder') expect(touches(x.action, b.intruders)).toBe(true);
          }
          if (e.culprit) {
            expect({ beat: b.culprit!.beat, actor: b.culprit!.actor, type: b.culprit!.action.type, via: b.culprit!.via }).toEqual(e.culprit);
            expect(b.culpritGroup).toBeNull();
          } else expect(b.culprit).toBeNull();
          if (e.group) {
            expect(b.culpritGroup).not.toBeNull();
            expect(b.culpritGroup!.lead.beat).toBe(e.group.lead);
            expect(b.culpritGroup!.restatements.map((x) => x.beat)).toEqual(e.group.restatements);
            expect(b.culpritGroup!.restatements.every((x) => x.noop && !x.tested)).toBe(true);
          } else expect(b.culpritGroup).toBeNull();
          expect(b.residual).toEqual(e.residual);
          expect(b.sims).toBe(e.tests.length + (e.group ? 1 : 0));
          expect(b.exhausted).toBe(false);
        });

        it('반사실·residual 독립 검증: 시험한 후보마다·culprit(묶음)을 지운 계획을 처음부터 simulate', () => {
          const b = get();
          const { level, plan } = caseRun(c);
          const until = c.firstFailure.beat;
          for (const x of b.candidates.filter((y) => y.tested)) {
            const s = scratch(level, plan, e.roleId, [[x.beat, x.actor]], e.failBeat);
            expect({ beat: x.beat, fixes: fixedBy(s, e.failBeat) }).toEqual({ beat: x.beat, fixes: x.fixes });
          }
          const removed: Array<[number, string]> = b.culprit
            ? [[b.culprit.beat, b.culprit.actor]]
            : [b.culpritGroup!.lead, ...b.culpritGroup!.restatements].map((x) => [x.beat, x.actor] as [number, string]);
          const s = scratch(level, plan, e.roleId, removed, until);
          expect(fixedBy(s, e.failBeat)).toBe(true);
          expect(residualOf(s, e.failBeat)).toEqual(e.residual);
          // noop 후보는 빼도 F 박 상태가 같다
          const r0 = caseRun(c).st;
          for (const x of b.candidates.filter((y) => y.noop)) {
            const sn = scratch(level, plan, e.roleId, [[x.beat, x.actor]], e.failBeat);
            expect(stateHash({ ...sn.r.states[e.failBeat]!, suspicion: 0, bowTrack: r0.states[0]!.bowTrack })).toBe(
              stateHash({ ...r0.states[e.failBeat]!, suspicion: 0, bowTrack: r0.states[0]!.bowTrack }),
            );
          }
        });
      });
    }

    if (c.suspicion) {
      const sx = c.suspicion;
      describe(`blameSuspicion(${sx.failBeat}박) → culprit ${sx.culprit.beat}박 ${sx.culprit.actor} ${sx.culprit.type} · after ${sx.after} < ${sx.limit}`, () => {
        const get = (): SuspicionBlame => {
          const { level, plan, sim } = caseRun(c);
          return blameSuspicion(level, plan, sim, sx.failBeat)!;
        };

        it(`runs ${sx.runs.map((x) => `${x.from}–${x.to}(+${x.added})`).join(' · ')} · peak ${sx.peak.from}–${sx.peak.to} · Z`, () => {
          const s = get();
          const { r } = caseRun(c);
          expect(s).not.toBeNull();
          expect([s.failBeat, s.limit]).toEqual([sx.failBeat, sx.limit]);
          expect(s.suspicion).toBe(r.reports[sx.failBeat - 1]!.suspicionAfter);
          expect(s.suspicion).toBeGreaterThanOrEqual(sx.limit);
          expect(s.runs).toEqual(sx.runs);
          expect(s.peak && { from: s.peak.from, to: s.peak.to }).toEqual(sx.peak);
          expect(s.focusDevices).toEqual(sx.focus);
          // 구간 합은 보고서의 오차·노출 합과 같고(독립), 구간 밖 박엔 의심이 오르지 않았다
          const add = (n: number) => r.reports[n - 1]!.errorAdded + r.reports[n - 1]!.exposureAdded;
          let total = 0;
          for (const x of s.runs) {
            let sum = 0;
            for (let n = x.from; n <= x.to; n++) sum += add(n);
            expect(sum).toBe(x.added);
            total += sum;
          }
          expect(total).toBe(s.suspicion);
        });

        it(`시험 순서: focus 먼저, S(${sx.peak.from}) 직전부터 — 앞부분 ${sx.orderHead.map((x) => `${x.beat}${x.actor}`).join('·')}`, () => {
          const s = get();
          // 계획 항목 빼기(drop) 후보의 순서 — 값 바꾸기·넣기 가정(B1)은 아래에서 따로
          const drops = s.candidates.filter((x) => !x.change);
          expect(drops.slice(0, sx.orderHead.length).map((x) => ({ beat: x.beat, actor: x.actor, type: x.action.type }))).toEqual(sx.orderHead);
          const S = sx.peak.from;
          // 순서 원칙(독립 재정렬): focus 무리 → 나머지, 각 무리 안에서 박 < S 내림차순 → 박 ≥ S 오름차순 → 계획 순서
          const key = (x: (typeof s.candidates)[number]) => [x.focus ? 0 : 1, x.beat < S ? 0 : 1, x.beat < S ? S - x.beat : x.beat - S, x.entryIndex];
          const sorted = [...drops].sort((a, b) => {
            const ka = key(a);
            const kb = key(b);
            for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! - kb[i]!;
            return 0;
          });
          expect(drops).toEqual(sorted);
          // 값 바꾸기(B1)는 같은 계획 항목의 drop 바로 뒤(사이엔 같은 항목의 다른 값만), 넣기는 focus 무리 끝
          s.candidates.forEach((x, i) => {
            if (!x.change || x.inserted) return;
            let j = i - 1;
            while (j >= 0 && s.candidates[j]!.change && s.candidates[j]!.entryIndex === x.entryIndex) j--;
            expect(s.candidates[j]!.entryIndex).toBe(x.entryIndex);
            expect(s.candidates[j]!.change).toBeNull();
          });
          const firstRest = s.candidates.findIndex((x) => !x.focus);
          for (const [i, x] of s.candidates.entries()) if (x.inserted) expect(firstRest < 0 || i < firstRest).toBe(true);
          for (const x of s.candidates) {
            expect(x.focus).toBe(touches(x.action, s.focusDevices));
            expect(x.beat).toBeLessThan(sx.failBeat);
          }
          expect(s.candidates.filter((x) => x.tested).map((x) => [x.beat, x.fixes])).toEqual(sx.tests);
          expect({ beat: s.culprit!.beat, actor: s.culprit!.actor, type: s.culprit!.action.type }).toEqual(sx.culprit);
          expect(s.after).toBe(sx.after);
          expect(s.culprit!.after).toBe(sx.after);
          expect(s.exhausted).toBe(false);
        });

        it('독립 검증: culprit 을 지운 계획을 처음부터 failBeat 까지 — 실패 없음·의심 = after < 한도', () => {
          const s = get();
          const { level, plan } = caseRun(c);
          const sc = scratch(level, plan, null, [[s.culprit!.beat, s.culprit!.actor]], sx.failBeat);
          expect(sc.r.reports.flatMap((rep) => rep.failures)).toEqual([]);
          expect(sc.r.states[sx.failBeat]!.suspicion).toBe(sx.after);
          expect(sx.after).toBeLessThan(sx.limit);
          for (const x of s.candidates.filter((y) => y.tested && !y.fixes)) {
            if (x.breaks) {
              // B1 교대 보존 검사에 걸림: 그 편집을 한 계획에서 그 역할 교대가 그 박까지 성공하지 않는다(독립)
              const o = scratchEdit(level, plan, x, x.breaks.beat);
              expect(o.reports.some((rep) => rep.handovers.some((h) => h.roleId === x.breaks!.roleId && h.ok))).toBe(false);
              continue;
            }
            const o = scratchEdit(level, plan, x, sx.failBeat);
            expect(o.reports.some((rep) => rep.failures.length > 0) || o.states[sx.failBeat]!.suspicion >= sx.limit).toBe(true);
          }
        });

        it('판정 states 를 넘겨도 같은 답(구조 states + 보고서의 의심으로 시작 상태를 맞춤)', () => {
          const { level, plan, r } = caseRun(c);
          expect(blameSuspicion(level, plan, { states: r.states, reports: r.reports }, sx.failBeat)).toEqual(get());
        });
      });
    }
  });
}

describe('G1 침입 후보 몫(I5R): 침입 후보보다 최근인 D 후보가 한도를 다 써도 최근 침입 후보는 시험된다', () => {
  const c = BLAME8_CASES.find((x) => x.id === 'I5R')!;
  it('maxSims 4: 18·16·14 ✗ 뒤 12 를 건너뛰고 10 설치 ✓(시험 4회)', () => {
    const b = blameOf(c, 'tail', { maxSims: 4 })!;
    expect(b.candidates.filter((x) => x.tested).map((x) => [x.beat, x.fixes])).toEqual([
      [18, false],
      [16, false],
      [14, false],
      [10, true],
    ]);
    expect(b.candidates.find((x) => x.beat === 12)!.fixes).toBeNull();
    expect([b.culprit!.beat, b.culprit!.via, b.sims, b.exhausted]).toEqual([10, 'intruder', 4, false]);
  });
  it('maxSims 1: D 후보는 모두 건너뛰고 10 만 시험 ✓ · maxSims 0: 시험 없음(exhausted)', () => {
    const one = blameOf(c, 'tail', { maxSims: 1 })!;
    expect(one.candidates.filter((x) => x.tested).map((x) => x.beat)).toEqual([10]);
    expect(one.culprit!.beat).toBe(10);
    const zero = blameOf(c, 'tail', { maxSims: 0 })!;
    expect([zero.sims, zero.culprit, zero.exhausted]).toEqual([0, null, true]);
  });
  it('maxSimBeats: 침입 후보 진행 길이(21 − 10 + 1 = 12박)를 남겨 두고 D 후보를 시험 — 12 박 예산이면 10 만 시험', () => {
    const b = blameOf(c, 'tail', { maxSimBeats: 12 })!;
    expect(b.candidates.filter((x) => x.tested).map((x) => x.beat)).toEqual([10]);
    expect(b.culprit!.beat).toBe(10);
  });
  it('계획 확인: I5R 은 I5 + 둘째 12·14·16·18박 꼬리 바퀴 조정 넷', () => {
    expect(I5R_ITEMS.length).toBe(MAIN_A_ITEMS.length + 5);
  });
});

describe('G3 O4 대조: 24박 재진술을 남기면 residual 이 생긴다(처음부터 계산)', () => {
  it('20·22 만 지우면 25박부터 4·0 → 25 발화·27 발화 없음 → 27(required)에서 다시 어긋남, 24 까지 지우면 47박까지 없음', () => {
    const level = getLevel('main');
    const plan = blamePlan(O4_ITEMS);
    const two = scratch(level, plan, 'tail', [
      [20, 'dul'],
      [22, 'dul'],
    ], 47);
    expect(fixedBy(two, 23)).toBe(true);
    expect(residualOf(two, 23)).toEqual({ beat: 27, kind: 'required' });
    const three = scratch(level, plan, 'tail', [
      [20, 'dul'],
      [22, 'dul'],
      [24, 'dul'],
    ], 47);
    expect(residualOf(three, 23)).toBeNull();
  });
});

describe('G4 probeRelink 위상 가정 시험(phaseFix·anySubposeOk)', () => {
  for (const t of RELINK_PHASE_CASES) {
    it(`${t.id}: ${t.title}`, () => {
      const { level, plan, sim, r } = run(`relink:${t.id}`, 'main', blamePlan(t.items));
      const ei = plan.entries.findIndex((e) => e.beat === 3 && e.actor === 'maknae');
      expect(plan.entries[ei]!.action.type).toBe('attach');
      // 원래 계획: 못이 턱 부채에 → 8박 교대 실패
      expect(r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!.ok).toBe(false);
      const p = probeRelink(level, plan, sim, ei, 'clamp')!;
      expect({ handoverOk: p.handoverOk, phaseFix: p.phaseFix, anySubposeOk: p.anySubposeOk, attachOk: p.attachOk }).toEqual({
        handoverOk: t.handoverOk,
        phaseFix: t.phaseFix,
        anySubposeOk: t.anySubposeOk,
        attachOk: true,
      });
      expect(p.anySubposeOk).toBe(p.deviceIoU.some((v) => v >= 0.8));
      const relinked = setAction(plan, 3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' });
      if (t.realTune && t.phaseFix) {
        // 실제 계획: 교대 전 빈 박에 '조정(주기 그대로·위상 p)'을 넣고 처음부터 → 8박 교대 성공, 장치 IoU 는 해법 A 의 8박 교대와 같다
        const fixedPlan = setAction(relinked, t.realTune.beat, t.realTune.actor, { type: 'tune', wheel: t.phaseFix.wheel, period: t.phaseFix.period, phase: t.phaseFix.phase });
        expect(actionsForBeat(plan, t.realTune.beat)[t.realTune.actor]).toBeUndefined(); // 원래 비어 있던 박
        const rr = simulate(level, fixedPlan, { untilBeat: 8 });
        expect(planIssues(level, fixedPlan).filter((i) => i.beat <= 8)).toEqual([]);
        const h = rr.reports[7]!.handovers.find((x) => x.roleId === 'jaw')!;
        expect(h.ok).toBe(true);
        const a = run('A', 'main', blamePlan(MAIN_A_ITEMS)).r.reports[7]!.handovers.find((x) => x.roleId === 'jaw')!;
        h.deviceIoU.forEach((v, i) => expect(v).toBeCloseTo(a.deviceIoU[i]!, 9));
      }
      if (t.id === 'T2') {
        // 독립: 7박에 위상 1·2·3 조정을 실제로 넣어도 교대 실패(위상 0 은 원래 값)
        for (const ph of [1, 2, 3]) {
          const pp = setAction(relinked, 7, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: ph });
          expect(simulate(level, pp, { untilBeat: 8 }).reports[7]!.handovers.find((x) => x.roleId === 'jaw')!.ok).toBe(false);
        }
      }
    });
  }

  it('교대 시도가 없거나 연결이 거부되면 phaseFix null · anySubposeOk false', () => {
    const t1 = RELINK_PHASE_CASES.find((x) => x.id === 'T1P1')!;
    const { level, plan, sim } = run('relink:T1P1', 'main', blamePlan(t1.items));
    const ei = plan.entries.findIndex((e) => e.beat === 3 && e.actor === 'maknae');
    const bad = probeRelink(level, plan, sim, ei, 'tailArm')!; // 없는 작동기 → 연결 거부
    expect([bad.attachOk, bad.handoverOk, bad.phaseFix]).toEqual([false, false, null]);
  });
});

describe('7단계 사례 회귀(패널 untilBeat = 첫 실패 박): 지목 그대로 · 모두 via device · X 없음 · residual 없음', () => {
  for (const c of BLAME_CASES) {
    it(`${c.id}: culprit ${c.culprit ? `${c.culprit.beat}박 ${c.culprit.type}` : `묶음 ${c.group!.lead}+${c.group!.restatements.join('·')}`} (untilBeat ${c.firstFailure.beat})`, () => {
      const { level, plan, sim } = run(`7:${c.id}`, 'main', blamePlan(c.items));
      const b = blameRoleCue(level, plan, sim, c.roleId, { untilBeat: c.firstFailure.beat })!;
      expect([b.handoverBeat, b.failBeat]).toEqual([c.handoverBeat, c.failBeat]);
      expect(b.intruders).toEqual({ actuators: [], signals: [], wheels: [] });
      expect(b.candidates.every((x) => x.via === 'device')).toBe(true);
      expect(b.candidates.map((x) => ({ beat: x.beat, actor: x.actor, type: x.action.type, noop: x.noop }))).toEqual(c.candidates);
      expect(b.candidates.filter((x) => x.tested).map((x) => [x.beat, x.fixes])).toEqual(c.tests);
      if (c.culprit) expect({ beat: b.culprit!.beat, actor: b.culprit!.actor, type: b.culprit!.action.type }).toEqual(c.culprit);
      else expect(b.culprit).toBeNull();
      if (c.group) expect([b.culpritGroup!.lead.beat, b.culpritGroup!.restatements.map((x) => x.beat)]).toEqual([c.group.lead, c.group.restatements]);
      // 손 셈(blamePlans why): culprit(묶음)을 빼면 원래 계획(또는 무해한 정지·재가동만 남은 계획)이라 첫 실패 박까지 그 역할 실패 없음
      expect(b.residual).toBeNull();
      const removed: Array<[number, string]> = b.culprit
        ? [[b.culprit.beat, b.culprit.actor]]
        : [b.culpritGroup!.lead, ...b.culpritGroup!.restatements].map((x) => [x.beat, x.actor] as [number, string]);
      expect(residualOf(scratch(level, plan, c.roleId, removed, c.firstFailure.beat), c.failBeat)).toBeNull();
    });
  }
});

describe('결정성·입력 불변·null', () => {
  it('같은 입력 두 번 → 같은 결과, 계획·상태를 고치지 않음(blameRoleCue·blameSuspicion·probeRelink)', () => {
    const c = BLAME8_CASES.find((x) => x.id === 'U6')!;
    const { level, plan, sim } = caseRun(c);
    const planBefore = JSON.stringify(plan);
    const hashes = sim.states.map(stateHash);
    const a1 = blameRoleCue(level, plan, sim, 'tail', { untilBeat: 32 });
    const s1 = blameSuspicion(level, plan, sim, 32);
    expect(blameRoleCue(level, plan, sim, 'tail', { untilBeat: 32 })).toEqual(a1);
    expect(blameSuspicion(level, plan, sim, 32)).toEqual(s1);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(sim.states.map(stateHash)).toEqual(hashes);
    const t = RELINK_PHASE_CASES[0]!;
    const rr = run('relink:T1P1', 'main', blamePlan(t.items));
    const ei = rr.plan.entries.findIndex((e) => e.beat === 3 && e.actor === 'maknae');
    expect(probeRelink(rr.level, rr.plan, rr.sim, ei, 'clamp')).toEqual(probeRelink(rr.level, rr.plan, rr.sim, ei, 'clamp'));
  });

  it('blameSuspicion: 의심이 한도 미만인 박·범위 밖 박 → null', () => {
    const c = BLAME8_CASES.find((x) => x.id === 'U6')!;
    const { level, plan, sim } = caseRun(c);
    expect(blameSuspicion(level, plan, sim, 31)).toBeNull();
    expect(blameSuspicion(level, plan, sim, 0)).toBeNull();
    expect(blameSuspicion(level, plan, sim, 999)).toBeNull();
    expect(blameSuspicion(level, plan, sim, 1.5)).toBeNull();
    const a = run('A', 'main', blamePlan(MAIN_A_ITEMS));
    for (let n = 1; n <= 110; n += 7) expect(blameSuspicion(a.level, a.plan, a.sim, n)).toBeNull();
  });

  it('blameSuspicion maxSims 0 → 시험 없음·exhausted · maxSimBeats 가 한 시험 길이보다 작으면 시험 없음', () => {
    const c = BLAME8_CASES.find((x) => x.id === 'U6')!;
    const { level, plan, sim } = caseRun(c);
    const z = blameSuspicion(level, plan, sim, 32, { maxSims: 0 })!;
    expect([z.sims, z.culprit, z.exhausted, z.after]).toEqual([0, null, true, null]);
    const tiny = blameSuspicion(level, plan, sim, 32, { maxSimBeats: 5 })!;
    expect([tiny.sims, tiny.culprit, tiny.exhausted]).toEqual([0, null, true]);
  });

  it('replayBowTrack(내부 도우미): 판정 보고서로 다시 쌓은 인사 누적 = 판정 시뮬레이션 states 의 인사 누적(해법 A 의 105박 인사 포함)', () => {
    const a = run('A', 'main', blamePlan(MAIN_A_ITEMS));
    for (const n of [0, 1, 50, 104, 105, 106, 107, 108, 110]) expect(replayBowTrack(a.r.reports, n)).toEqual(a.r.states[n]!.bowTrack);
    expect(a.r.states[110]!.bowTrack.completed.length).toBe(1);
  });
});

describe('저장 해법 22개: 모든 역할 blameRoleCue(untilBeat = 첫 실패 박)·SUSPICION 실패 blameSuspicion 이 예외 없이 계약 불변식을 지킨다', () => {
  for (const s of SOLUTIONS) {
    it(`${s.id}(${s.expect})`, () => {
      const { level, plan, r, sim } = run(`sol:${s.id}`, s.levelId, s.plan);
      const until = r.outcome.failures[0]?.beat;
      for (const role of level.roles) {
        let b: BlameResult | null = null;
        expect(() => (b = blameRoleCue(level, plan, sim, role.id, { untilBeat: until }))).not.toThrow();
        const res = b as BlameResult | null;
        if (!res) continue;
        expect(res.failBeat).toBeGreaterThan(res.handoverBeat);
        expect(res.sims).toBeLessThanOrEqual(8);
        expect(res.intruders.actuators.filter((x) => res.devices.actuators.includes(x))).toEqual([]);
        expect(res.intruders.wheels.filter((x) => res.devices.wheels.includes(x))).toEqual([]);
        for (const x of res.candidates) {
          expect(x.via).toBe(touches(x.action, res.devices) ? 'device' : 'intruder');
          expect(x.beat).toBeLessThan(res.failBeat);
        }
        if (res.residual) {
          expect(res.culprit !== null || res.culpritGroup !== null).toBe(true);
          expect(res.residual.beat).toBeGreaterThan(res.failBeat);
          if (until !== undefined) expect(res.residual.beat).toBeLessThanOrEqual(until);
        }
        for (const x of res.candidates.filter((y) => y.tested)) expect(fixedBy(scratch(level, plan, role.id, [[x.beat, x.actor]], res.failBeat), res.failBeat)).toBe(x.fixes);
        if (res.culprit) {
          const sc = scratch(level, plan, role.id, [[res.culprit.beat, res.culprit.actor]], until ?? level.totalBeats);
          expect(residualOf(sc, res.failBeat)).toEqual(res.residual);
        }
      }
      for (const f of r.outcome.failures.filter((x) => x.reason === 'SUSPICION')) {
        let sb: SuspicionBlame | null = null;
        expect(() => (sb = blameSuspicion(level, plan, sim, f.beat))).not.toThrow();
        const res = sb as SuspicionBlame | null;
        expect(res).not.toBeNull();
        expect(res!.sims).toBeLessThanOrEqual(8);
        if (res!.culprit) {
          // culprit 의 편집(빼기 / 값 바꾸기·넣기 — B1)을 한 계획을 처음부터
          const sc = scratchEdit(level, plan, res!.culprit, f.beat);
          expect(sc.reports.flatMap((rep) => rep.failures)).toEqual([]);
          expect(sc.states[f.beat]!.suspicion).toBe(res!.after);
          expect(res!.after!).toBeLessThan(level.suspicionLimit);
          // 새로 성공한 교대(secured)는 그 계획에서 그 박까지 성공
          const full = scratchEdit(level, plan, res!.culprit, level.totalBeats);
          for (const x of res!.secured) expect(full.reports.some((rep) => rep.beat <= x.beat && rep.handovers.some((h) => h.roleId === x.roleId && h.ok))).toBe(true);
        }
      }
    });
  }
});

describe('성능(실패 패널 지연): 사례마다 blameRoleCue·blameSuspicion < 300ms(3회 중 최솟값, untilBeat = 첫 실패 박)', () => {
  it('BLAME8_CASES 전부 + 위상 시험 < 100ms', () => {
    const lines: string[] = [];
    for (const c of BLAME8_CASES) {
      const { level, plan, sim } = caseRun(c);
      for (const e of c.roles) {
        const ms = bestMs(() => blameRoleCue(level, plan, sim, e.roleId, { untilBeat: c.firstFailure.beat }));
        lines.push(`${c.id}/${e.roleId} ${ms.toFixed(1)}ms`);
        expect(ms).toBeLessThan(300);
      }
      if (c.suspicion) {
        const ms = bestMs(() => blameSuspicion(level, plan, sim, c.suspicion!.failBeat));
        lines.push(`${c.id}/의심 ${ms.toFixed(1)}ms`);
        expect(ms).toBeLessThan(300);
      }
    }
    for (const t of RELINK_PHASE_CASES) {
      const { level, plan, sim } = run(`relink:${t.id}`, 'main', blamePlan(t.items));
      const ei = plan.entries.findIndex((e) => e.beat === 3 && e.actor === 'maknae');
      const ms = bestMs(() => probeRelink(level, plan, sim, ei, 'clamp'));
      lines.push(`${t.id}/probe ${ms.toFixed(1)}ms`);
      expect(ms).toBeLessThan(100);
    }
    console.log(`[perf8] ${lines.join(' · ')}`);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 8단계 보완: 처방 따라하기 막는 결함 B1·B2 와 I-c(tests/fixtures/blamePlans.ts SUPP8_WHY 손 셈). 처방을 적용한 계획을 처음부터 simulate 해 확인한다.
// ─────────────────────────────────────────────────────────────────────────────

/** 계획에 (박, 배우) 항목을 넣거나 바꾼 계획 → 처음부터 끝까지 */
const withItems = (plan: Plan, items: Array<[number, string, Action | null]>): Plan => items.reduce((p, [b, a, act]) => setAction(p, b, a, act), plan);
const outcomeOf = (levelId: string, plan: Plan) => simulate(getLevel(levelId), plan).outcome;
const suspOf = (key: string, levelId: string, plan: Plan) => {
  const { level, r, sim } = run(key, levelId, plan);
  const f = r.outcome.failures[0]!;
  expect(f.reason).toBe('SUSPICION');
  return { s: blameSuspicion(level, plan, { states: sim.states, reports: r.reports.slice(0, f.beat) }, f.beat)!, level, r, f };
};
const solPlan = (id: string): Plan => SOLUTIONS.find((x) => x.id === id)!.plan;
const isDrop = (x: SuspicionCandidate, beat: number, actor: string, type: Action['type']) => !x.change && x.beat === beat && x.actor === actor && x.action.type === type;

describe('8단계 보완 B1: 의심 반사실은 교대를 앞둔 장치를 빼라고 처방하지 않는다(교대 보존 검사) — 값 바꾸기·넣기 가정 시험', () => {
  it('B1_PHASE(M-main-81068): 4박 꼬리 부채 설치 빼기는 15박 꼬리 교대를 깨서 걸림 → culprit = 2박 조정을 위상 0 으로(15박 꼬리 교대도 성공)', () => {
    const plan = blamePlan(B1_PHASE_ITEMS);
    const { s } = suspOf('supp:B1_PHASE', 'main', plan);
    expect(s.failBeat).toBe(32);
    const inst = s.candidates.find((x) => isDrop(x, 4, 'dul', 'install'))!;
    expect(inst.tested).toBe(true);
    expect(inst.fixes).toBe(false);
    // 12단계 [L2] (b): breaks.origOk — 15박 꼬리 교대는 원래 실패(꼬리 부채 위상이 어긋남)라 '잃음'이 아니라 '고칠 길이 막힘'
    expect(inst.breaks).toEqual({ roleId: 'tail', beat: 15, origOk: false });
    // 독립: 설치를 빼면 32박까지 실패 없음·의심 < 100 이지만 15박 꼬리 교대는 실패(장치가 없음) — 의심만 줄이는 '가짜 고침'
    const dropped = simulate(getLevel('main'), setAction(plan, 4, 'dul', null));
    expect(dropped.reports.slice(0, 32).flatMap((x) => x.failures)).toEqual([]);
    expect(dropped.reports[14]!.handovers.find((h) => h.roleId === 'tail')!.ok).toBe(false);
    expect(dropped.outcome.failures[0]).toMatchObject({ beat: 35, reason: 'MISSED_BUS', actorId: 'dul' });
    // culprit: 같은 항목의 값만 바꿈(위상 0..3 오름차순 중 처음 고쳐지는 0)
    const c = s.culprit!;
    expect([c.beat, c.actor, c.inserted, c.change]).toEqual([2, 'dul', false, { kind: 'tune', period: 4, phase: 0 }]);
    expect(s.secured).toEqual([{ roleId: 'tail', beat: 15 }]);
    // 독립: 처방대로 고친 계획 = 해법 B → 끝까지 성공
    expect(outcomeOf('main', withItems(plan, [[2, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 }]])).success).toBe(true);
    expect(s.after).toBeLessThan(100);
  });

  it('B1_NOTUNE(81004·81067 꼴): 조정을 빠뜨린 계획 → 빈 칸에 꼬리 바퀴 4·0 조정 넣기(inserted) · 처방대로 넣으면 성공', () => {
    const plan = blamePlan(B1_NOTUNE_ITEMS);
    const { s } = suspOf('supp:B1_NOTUNE', 'main', plan);
    for (const x of s.candidates.filter((y) => !y.change && y.action.type !== 'tune' && y.actor === 'dul' && y.tested)) expect(x.breaks).toEqual({ roleId: 'tail', beat: 15, origOk: false });
    const c = s.culprit!;
    expect(c.inserted).toBe(true);
    expect(c.entryIndex).toBe(-1);
    expect(c.action).toEqual({ type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 });
    expect(plan.entries.some((e) => e.beat === c.beat && e.actor === c.actor)).toBe(false); // 빈 칸
    expect(outcomeOf('main', withItems(plan, [[c.beat, c.actor, c.action]])).success).toBe(true);
  });

  it('B1_WINGCELL(M-main-81043): 날개 부채를 엉뚱한 칸에 둠 → 꼬리 부채(다른 배우) 설치를 짚지 않고 1박 날개 부채 설치 칸을 3레일·2열로', () => {
    const plan = blamePlan(B1_WINGCELL_ITEMS);
    const { s } = suspOf('supp:B1_WINGCELL', 'main', plan);
    expect(s.candidates.find((x) => isDrop(x, 4, 'dul', 'install'))!.breaks).toEqual({ roleId: 'tail', beat: 15, origOk: false });
    const c = s.culprit!;
    expect([c.beat, c.actor, c.change]).toEqual([1, 'mat', { kind: 'install', cell: { r: 2, c: 1 } }]);
    expect(s.secured).toEqual([
      { roleId: 'tail', beat: 15 },
      { roleId: 'wing', beat: 31 },
    ]);
    expect(outcomeOf('main', withItems(plan, [[1, 'mat', c.action]])).success).toBe(true);
  });

  it('B1_WINGTUNE(M-main-81003): 8박 날개 가동 빼기는 39박 날개 교대를 깨서 걸림 → 빈 칸에 날개 바퀴 4·2 조정 넣기 · 처방대로 넣으면 성공', () => {
    const plan = blamePlan(B1_WINGTUNE_ITEMS);
    const { s } = suspOf('supp:B1_WINGTUNE', 'main', plan);
    expect(s.candidates.find((x) => isDrop(x, 8, 'mat', 'start'))!.breaks).toEqual({ roleId: 'wing', beat: 39, origOk: false });
    const c = s.culprit!;
    expect(c.inserted).toBe(true);
    expect(c.action).toEqual({ type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 });
    expect(c.beat).toBeLessThan(9); // 날개 오차가 시작되는 9박(S) 전
    expect(s.secured).toEqual([{ roleId: 'wing', beat: 39 }]);
    expect(outcomeOf('main', withItems(plan, [[c.beat, c.actor, c.action]])).success).toBe(true);
  });

  it('교대 보존 검사는 이미 성공하던 교대도 지킨다 · 저장 해법 SUSPICION 의 culprit 은 모두 (적용한 계획에서) 원래 성공하던 교대를 유지', () => {
    for (const sp of SOLUTIONS) {
      const { level, plan, r, sim } = run(`sol:${sp.id}`, sp.levelId, sp.plan);
      const f = r.outcome.failures.find((x) => x.reason === 'SUSPICION');
      if (!f) continue;
      const s = blameSuspicion(level, plan, sim, f.beat)!;
      if (!s.culprit) continue;
      const after = scratchEdit(level, plan, s.culprit, level.totalBeats);
      for (const rep of r.reports) for (const h of rep.handovers.filter((x) => x.ok && rep.beat > s.culprit!.beat)) {
        expect(after.reports.some((x) => x.beat <= rep.beat && x.handovers.some((y) => y.roleId === h.roleId && y.ok))).toBe(true);
      }
    }
  });
});

describe('8단계 보완 B2: 멈춘 바퀴 교대 — probeWheelStart 가 교대를 성립시키는 가동 박(·위상·옮겨 걸기)을 계산', () => {
  it('B2_NOSTART(M-main-81037): 가장 늦은 성공 박 16(둘째) — 18 은 토글 홀짝이 반대라 실패(독립: 18·16·12·8 를 넣어 처음부터)', () => {
    const plan = blamePlan(B2_NOSTART_ITEMS);
    const { level, sim } = run('supp:B2_NOSTART', 'main', plan);
    const p = probeWheelStart(level, plan, sim, 'tail', 19, 'tailWheel')!;
    expect(p.start).toEqual({ beat: 16, actor: 'dul' });
    expect([p.retune, p.relinked, p.exhausted]).toEqual([null, null, false]);
    const ok = (b: number) => simulate(level, withItems(plan, [[b, 'dul', { type: 'start', wheel: 'tailWheel' }]]), { untilBeat: 19 }).reports[18]!.handovers[0]!.ok;
    expect([18, 17, 16, 14, 12, 10, 8].map(ok)).toEqual([false, false, true, false, true, false, true]);
    expect(outcomeOf('main', withItems(plan, [[16, 'dul', { type: 'start', wheel: 'tailWheel' }]])).success).toBe(true);
  });

  it('B2_REH1(M-r1-82014): 가동만으로는 안 됨 → 3박 조정 위상 0 + 7박 막내 가동 · 처방대로면 리허설 통과', () => {
    const plan = blamePlan(B2_REH1_ITEMS, 'rehearsal1');
    const { level, sim } = run('supp:B2_REH1', 'rehearsal1', plan);
    const p = probeWheelStart(level, plan, sim, 'jaw', 8, 'jawWheel')!;
    expect(p.start).toBeNull();
    expect(p.retune).toMatchObject({ beat: 3, actor: 'maknae', period: 4, phase: 0, start: { beat: 7, actor: 'maknae' } });
    // 독립: 7박 가동만 넣으면 8박 교대 실패, 위상 0 까지 바꾸면 통과
    expect(simulate(level, withItems(plan, [[7, 'maknae', { type: 'start', wheel: 'jawWheel' }]])).outcome.success).toBe(false);
    const fixed = withItems(plan, [
      [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
      [7, 'maknae', { type: 'start', wheel: 'jawWheel' }],
    ]);
    expect(outcomeOf('rehearsal1', fixed).success).toBe(true);
  });

  it('main-frozen-jaw(저장 대조군): 어느 가동 박·위상으로도 성립하지 않음 → start·retune 모두 null(UI 는 "가동만으로는 … 성립하지 않음")', () => {
    const plan = solPlan('main-frozen-jaw');
    const { level, sim } = run('sol:main-frozen-jaw', 'main', plan);
    const p = probeWheelStart(level, plan, sim, 'jaw', 8, 'jawWheel')!;
    expect([p.start, p.retune, p.relinked, p.exhausted]).toEqual([null, null, null, false]);
    expect(p.tries).toBeGreaterThan(0);
  });

  it('B2_T1_NOSTART(T1-미가동): 가동·위상만으로는 안 됨 → opts.relink 로 3박 못을 빨래집게로 옮겨 걸고 가동하면 성공', () => {
    const plan = blamePlan(B2_T1_NOSTART_ITEMS);
    const { level, sim } = run('supp:B2_T1_NOSTART', 'main', plan);
    const ei = plan.entries.findIndex((e) => e.beat === 3 && e.actor === 'maknae' && e.action.type === 'attach');
    expect(probeWheelStart(level, plan, sim, 'jaw', 8, 'jawWheel')!.relinked).toBeNull(); // relink 후보가 없으면 시험 안 함
    const p = probeWheelStart(level, plan, sim, 'jaw', 8, 'jawWheel', { relink: { entryIndex: ei, actuators: ['clamp'] } })!;
    expect([p.start, p.retune]).toEqual([null, null]);
    expect(p.relinked).toMatchObject({ entryIndex: ei, beat: 3, actor: 'maknae', actuator: 'clamp' });
    const a = plan.entries[ei]!.action as Extract<Action, { type: 'attach' }>;
    const fixed = withItems(plan, [
      [3, 'maknae', { ...a, actuator: 'clamp' }],
      [p.relinked!.start.beat, p.relinked!.start.actor, { type: 'start', wheel: 'jawWheel' }],
    ]);
    expect(simulate(level, fixed, { untilBeat: 8 }).reports[7]!.handovers.find((h) => h.roleId === 'jaw')!.ok).toBe(true);
  });

  it('입력 불변·결정성·null(역할·바퀴 없음, 교대 박 < 2)', () => {
    const plan = blamePlan(B2_NOSTART_ITEMS);
    const { level, sim } = run('supp:B2_NOSTART', 'main', plan);
    const before = serializePlan(plan);
    const h0 = stateHash(sim.states[10]!);
    expect(probeWheelStart(level, plan, sim, 'tail', 19, 'tailWheel')).toEqual(probeWheelStart(level, plan, sim, 'tail', 19, 'tailWheel'));
    expect(serializePlan(plan)).toBe(before);
    expect(stateHash(sim.states[10]!)).toBe(h0);
    expect(probeWheelStart(level, plan, sim, 'nope', 19, 'tailWheel')).toBeNull();
    expect(probeWheelStart(level, plan, sim, 'tail', 19, 'nope')).toBeNull();
    expect(probeWheelStart(level, plan, sim, 'tail', 1, 'tailWheel')).toBeNull();
    expect(probeWheelStart(level, plan, sim, 'tail', 19, 'tailWheel', { maxSimBeats: 1 })!.exhausted).toBe(true);
  });
});

describe('8단계 보완 I-c: blameRoleCue trackSuspicion — culprit 반사실의 실패 박 의심(blameSuspicion 과 같은 고쳐짐 기준)', () => {
  it('IC(M-main-81012): 턱 culprit 21박 정지는 턱 큐를 고치지만 34박 의심은 한도 이상 → ok false · 의심 반사실 culprit = 12박 옮기기', () => {
    const plan = blamePlan(IC_ITEMS);
    const { level, r, sim } = run('supp:IC', 'main', plan);
    const f = r.outcome.failures[0]!;
    expect([f.beat, f.reason]).toEqual([34, 'SUSPICION']);
    const bl = blameRoleCue(level, plan, sim, 'jaw', { untilBeat: 34, trackSuspicion: true })!;
    expect([bl.culprit!.beat, bl.culprit!.actor, bl.culprit!.action.type]).toEqual([21, 'mat', 'stop']);
    expect(bl.culpritSuspicion!.ok).toBe(false);
    const sc = scratch(level, plan, null, [[21, 'mat']], 34);
    expect(sc.r.reports.some((x) => x.failures.length > 0) || sc.r.states[34]!.suspicion >= 100).toBe(true);
    const s = blameSuspicion(level, plan, sim, 34)!;
    expect([s.culprit!.beat, s.culprit!.actor, s.culprit!.action.type, s.culprit!.change]).toEqual([12, 'dul', 'shift', null]);
    // trackSuspicion 이 없으면 계산하지 않음, 있어도 culprit·시험은 같음
    const plain = blameRoleCue(level, plan, sim, 'jaw', { untilBeat: 34 })!;
    expect(plain.culpritSuspicion).toBeNull();
    // 10단계 [J4]: culprit 반사실의 34박 의심 한도 실패는 원래에도 있던 같은 사유 → 동반 실패(새 실패 아님). 의심 패널(trackSuspicion)에서는 그것이 고치려는 항목
    // 자신이라 coFailures 에서 빼고 culpritSuspicion(ok false)이 알린다 — coFailures 만 다르다
    expect(plain.coFailures).toEqual([{ beat: 34, reason: 'SUSPICION' }]);
    expect(bl.coFailures).toEqual([]);
    expect({ ...bl, culpritSuspicion: null, coFailures: plain.coFailures }).toEqual(plain);
  });

  it('U6: 꼬리 culprit 9박 우산(교대 전 박) — 판정 진행으로 다시 세어 32박 의심 8 < 100 ok(독립: 9박을 빼고 처음부터)', () => {
    const c = BLAME8_CASES.find((x) => x.id === 'U6')!;
    const { level, plan, sim } = caseRun(c);
    const bl = blameRoleCue(level, plan, sim, 'tail', { untilBeat: 32, trackSuspicion: true })!;
    expect(bl.culpritSuspicion).toEqual({ beat: 32, after: 8, ok: true });
    const sc = scratch(level, plan, null, [[9, 'mat']], 32);
    expect(sc.r.states[32]!.suspicion).toBe(8);
  });

  it('residual: false 면 residual 을 찾지 않음(culprit·시험은 같음) — O3', () => {
    const c = BLAME8_CASES.find((x) => x.id === 'O3')!;
    const a = blameOf(c, 'tail')!;
    const { level, plan, sim } = caseRun(c);
    const b = blameRoleCue(level, plan, sim, 'tail', { untilBeat: c.firstFailure.beat, residual: false })!;
    expect(a.residual).not.toBeNull();
    expect(b.residual).toBeNull();
    // 10단계 [J1]: residual false 면 F 에서 멈춰 (iv)(F 뒤 패널 실패 박까지 의심을 늘린 의심 한도 실패 없음)를 확인하지 못함 — raisedUnchecked 만 다르다
    expect([a.raisedUnchecked, b.raisedUnchecked]).toEqual([false, true]);
    expect({ ...b, residual: a.residual, raisedUnchecked: a.raisedUnchecked }).toEqual(a);
  });
});
