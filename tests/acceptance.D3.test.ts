/**
 * 인수 테스트 D3 (SPEC "인수 테스트" 표)
 *   실행: 같은 배우를 곧바로 세우기 / 날개 아래 걷기
 *   합격: 첫 경우 돌출 위치와 의심 증가, 두 번째는 가려짐. 작은 손떨림이 즉사시키지 않음
 * 곧바로 세우기 = main-run-straight: 8박 교대 직후 9박(날개 쉼)에 막내가 서서 통로→트랩으로 달림.
 * 날개 아래 걷기 = main-A 10·11박(날개 올림·내림 박)에 통로→트랩 걷기.
 * 대조(기준): 같은 길을 날개 쉬는 12·13박에 걷기(main-rest-walk).
 */
import { describe, expect, it } from 'vitest';
import {
  EXPOSURE_MAX,
  SUSPICION_ERROR,
  SUSPICION_EXPOSURE,
  actionsForBeat,
  castersMask,
  isRequiredBeat,
  judgeScene,
  maskCount,
  pixelCenter,
  sceneAt,
  simulate,
  type Plan,
  type Scene,
  type Subpose,
} from '../src/core/index';
import { LEVELS, SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, MAIN_B_ITEMS, VARIANTS, editItems, planOf, type Item } from '../src/levels/solutions';
import { CELLS } from '../src/levels/stage';

const level = getLevel('main');
const planRun = planOf('main', VARIANTS.runStraight);
const RUN = simulate(level, planRun);
const A = simulate(level, planOf('main', MAIN_A_ITEMS));
const REST = simulate(level, planOf('main', VARIANTS.restWalk));

/** 9박 서브포즈별 장면 판정(표시용 마스크 포함) */
const run9 = ([0, 1, 2, 3] as Subpose[]).map((q) =>
  judgeScene(level, sceneAt(level, RUN.states[8]!, actionsForBeat(planRun, 9), 9, q)),
);

describe('D3 같은 배우를 곧바로 세우기 — 돌출 위치와 의심 증가', () => {
  it('D3 곧바로 세우기 계획: 8박 교대 직후 9박에 서서 달리기(2걸음: 통로→트랩), 9박은 날개 쉬는 박', () => {
    const a9 = RUN.reports[8]!.actions.find((a) => a.actorId === 'maknae')!;
    expect(a9.ok).toBe(true);
    expect(a9.action).toMatchObject({ type: 'move', gait: 'run' });
    expect(RUN.reports[7]!.handovers[0]!.ok).toBe(true);
    expect(isRequiredBeat(level, 'wing', 9)).toBe(false); // 날개 필수 박(n≡2,3)이 아님
    expect(isRequiredBeat(level, 'wing', 10) && isRequiredBeat(level, 'wing', 11)).toBe(true);
    expect(RUN.outcome.exitBeats.maknae).toBe(9);
  });

  it('D3 그 박 노출 > 0.10 — 막내가 노출 배우로 기록되고 의심 +10', () => {
    const rep = RUN.reports[8]!;
    expect(rep.maxExposure).toBeGreaterThan(EXPOSURE_MAX); // 관측 0.51
    expect(rep.maxExposure).toBeGreaterThan(0.3);
    expect(rep.exposedActors).toEqual(['maknae']);
    expect(rep.exposureAdded).toBe(SUSPICION_EXPOSURE);
    const rise = RUN.states[9]!.suspicion - RUN.states[8]!.suspicion;
    expect(rise).toBeGreaterThanOrEqual(10);
    expect(rep.events.some((e) => e.startsWith('노출 +10') && e.includes('막내'))).toBe(true);
  });

  it('D3 돌출 위치가 마스크로 존재 — 최대 노출 서브포즈 q1(통로 칸에 선 순간)에 노출 픽셀 > 0', () => {
    const exp = run9.map((j) => j.exposure.maknae ?? 0);
    const qMax = exp.indexOf(Math.max(...exp));
    expect(qMax).toBe(1); // 2걸음 달리기의 q1 = 통로 칸 도착
    expect(exp[1]!).toBeGreaterThan(EXPOSURE_MAX);
    // 엔진 보고서의 박 최대 노출 = 서브포즈 판정 최댓값 (같은 폴리곤·같은 마스크)
    expect(Math.max(...exp)).toBeCloseTo(RUN.reports[8]!.maxExposure, 10);
    const m = run9[1]!.masks;
    const px = maskCount(m.exposed);
    expect(px).toBeGreaterThan(50); // 관측 239픽셀
    // 노출 픽셀 ⊂ 돌출(S∖T): 용 목표 밖으로 튀어나온 실제 그림자다
    let outsideProtrude = 0;
    let vSum = 0;
    for (let k = 0; k < m.exposed.data.length; k++) {
      if (!m.exposed.data[k]) continue;
      if (!m.protrude.data[k]) outsideProtrude++;
      vSum += pixelCenter(level, k % m.exposed.w, Math.floor(k / m.exposed.w)).y;
    }
    expect(outsideProtrude).toBe(0);
    // 돌출은 몸통 윗선 위(머리·어깨) — 노출 픽셀 무게중심 v 가 스크린 중앙선(4.5)보다 위. 관측 u 7.7–8.3, v 5.0–6.4
    expect(vSum / px).toBeGreaterThan(4.5);
    // 끝 자세 q3 에는 이미 트랩으로 사라져 노출 0
    expect(exp[3]).toBe(0);
    expect(maskCount(run9[3]!.masks.exposed)).toBe(0);
  });
});

describe('D3 날개 아래 걷기 — 가려짐', () => {
  it('D3 main-A 10·11박(날개 올림·내림) 통로→트랩 걷기: 노출 ≤ 0.10, 의심 증가 없음', () => {
    for (const n of [10, 11]) {
      const rep = A.reports[n - 1]!;
      expect(rep.maxExposure).toBeLessThanOrEqual(EXPOSURE_MAX); // 관측 0.005 / 0.000
      expect(rep.maxExposure).toBeLessThan(0.05);
      expect(rep.exposedActors).toEqual([]);
      expect(rep.exposureAdded).toBe(0);
      expect(rep.errorAdded).toBe(0);
    }
    expect(A.states[11]!.suspicion).toBe(A.states[9]!.suspicion);
    expect(A.reports[10]!.exits).toEqual([{ actorId: 'maknae', exitId: 'trap', boarded: true }]);
  });

  it('D3 둘째 26·27박, 맏이 42·43박 날개 아래 퇴장도 가려짐 (맏이는 자기가 만든 장치 날개 아래)', () => {
    for (const n of [26, 27, 42, 43]) {
      const rep = A.reports[n - 1]!;
      expect(rep.maxExposure).toBeLessThanOrEqual(EXPOSURE_MAX);
      expect(rep.exposureAdded).toBe(0);
    }
    expect(A.states[42]!.rolePieces.wing!.present).toBe(false); // 39박 교대 뒤라 손 날개 없음
  });

  it('D3 기준 대비: 같은 길을 날개 쉬는 12·13박에 걸으면 드러남(노출 > 0.10, +10) — 가린 것은 날개', () => {
    const rep = REST.reports[11]!;
    expect(rep.maxExposure).toBeGreaterThan(EXPOSURE_MAX); // 관측 0.37
    expect(rep.exposedActors).toEqual(['maknae']);
    expect(REST.states[12]!.suspicion - REST.states[11]!.suspicion).toBeGreaterThanOrEqual(10);
    // 날개 아래(10박) 노출보다 확실히 크다
    expect(rep.maxExposure - A.reports[9]!.maxExposure).toBeGreaterThan(0.2);
  });
});

describe('D3 작은 손떨림이 즉사시키지 않음', () => {
  it('D3 곧바로 세우기(노출 1회 +10)는 실패하지 않고 끝까지 통과 — 의심 < 한도, 실패 기록 0', () => {
    expect(RUN.outcome.failures).toEqual([]);
    expect(RUN.outcome.success).toBe(true);
    expect(RUN.outcome.suspicionFinal).toBeLessThan(level.suspicionLimit); // 관측 18
    expect(RUN.outcome.suspicionFinal - A.outcome.suspicionFinal).toBeGreaterThanOrEqual(10);
    for (const id of ['maknae', 'dul', 'mat']) expect(RUN.outcome.boarded[id]).toBe(true);
  });

  it('D3 날개 쉬는 박 걷기(노출 1회)도 통과 — main-rest-walk', () => {
    expect(REST.outcome.success).toBe(true);
    expect(REST.outcome.suspicionFinal).toBeLessThan(level.suspicionLimit);
  });

  it('D3 리허설 2(한도 20)에서도 서서 달리기 한 번(+10 노출 +4 오차)은 통과 — reh2-run', () => {
    const sol = SOLUTIONS.find((s) => s.id === 'reh2-run')!;
    const lv2 = getLevel('rehearsal2');
    const r = simulate(lv2, sol.plan);
    const rep = r.reports[5]!;
    expect(rep.maxExposure).toBeGreaterThan(EXPOSURE_MAX); // 관측 0.48
    expect(rep.exposureAdded).toBe(SUSPICION_EXPOSURE);
    expect(r.outcome.suspicionFinal).toBeLessThan(lv2.suspicionLimit); // 관측 14 < 20
    expect(r.outcome.success).toBe(true);
  });
});

/**
 * R-7.5(팀장 결정): 리허설 2 의심 한도 20. "실수 한 번은 허용, 두 번 들키면 실패".
 * 실수 한 번의 최대 증가 = 오차 +4 와 노출 +10 이 같은 박에 겹친 +14(서서 달리기).
 */
describe('D3 리허설 2 한도 20 — 한 번 노출은 통과, 두 번 들키면 실패 (R-7.5)', () => {
  const lv2 = getLevel('rehearsal2');
  const runSol = (id: string) => simulate(getLevel(SOLUTIONS.find((s) => s.id === id)!.levelId), SOLUTIONS.find((s) => s.id === id)!.plan);

  it('D3 한도 값: 리허설 2 = 20, 종합 무대 = 100, 모든 레벨에서 한 박 최대 증가(+4 +10 = 14) < 한도', () => {
    expect(lv2.suspicionLimit).toBe(20);
    expect(getLevel('main').suspicionLimit).toBe(100);
    for (const lv of LEVELS) expect(lv.suspicionLimit, lv.id).toBeGreaterThan(SUSPICION_ERROR + SUSPICION_EXPOSURE);
  });

  it('D3 한 번 노출(쉬는 박 걷기 reh2-rest-walk) → 의심 10, 통과 / 한 번 서서 달리기(reh2-run) → 14, 통과 / 날개 아래 걷기(reh2-A) → 0', () => {
    const rest = runSol('reh2-rest-walk');
    expect(rest.outcome.suspicionFinal).toBe(10);
    expect(rest.reports.filter((r) => r.exposureAdded > 0).length).toBe(1);
    expect(rest.outcome.success).toBe(true);
    const run1 = runSol('reh2-run');
    expect(run1.outcome.suspicionFinal).toBe(14);
    expect(run1.outcome.success).toBe(true);
    const a = runSol('reh2-A');
    expect(a.outcome.suspicionFinal).toBe(0);
    expect(a.outcome.success).toBe(true);
  });

  it('D3 두 번 들킴(reh2-twice: 4박 +10, 5박 +10) → 의심 20 = 한도 → 5박 SUSPICION 실패(첫 번째에는 멀쩡)', () => {
    const r = runSol('reh2-twice');
    const added = r.reports.filter((x) => x.exposureAdded > 0).map((x) => x.beat);
    expect(added).toEqual([4, 5]);
    expect(r.states[4]!.suspicion).toBe(10);
    expect(r.reports[3]!.failures).toEqual([]); // 첫 번째로는 실패하지 않음
    expect(r.outcome.suspicionFinal).toBe(20);
    const sus = r.outcome.failures.filter((f) => f.reason === 'SUSPICION');
    expect(sus.length).toBe(1);
    expect(sus[0]!.beat).toBe(5);
    expect(sus[0]!.message).toContain('20');
    expect(r.outcome.success).toBe(false);
    // 같은 두 번이라도 종합 무대 한도(100)였다면 통과했을 값 — 리허설 2 만 엄격하다
    expect(r.outcome.suspicionFinal).toBeLessThan(getLevel('main').suspicionLimit);
  });
});

/**
 * 독립 검수 RV1(15단계 75cbe48 기준): R-3.4 노출은 '실제 그림자'의 엄폐만 센다 — 목표 윤곽 T 는 엄폐물이 아니다.
 * 원 요구: SPEC 29행 '배우 노출 면적(용 밖으로 튀어나온 보이는 몸)', 37행 '마지막 퇴장 때는 플레이어가 만든 날개가 자기 제작자를 가려줘야 한다'.
 * 대조 둘(모두 선택 가능한 행동만):
 *  - 날개 정지: 해법 A + 40박 맏이 날개 바퀴 정지 → 42박(날개 필수 박) 맏이가 통로로 걸을 때 실제 날개가 올라오지 않는다.
 *  - 가동 지연: 맏이가 8·9박 자리를 비우고 날개 가동을 13박으로 늦춤 → 10박 막내가 통로로 걸을 때 실제 날개가 없다.
 * 독립 계산: castersMask 로 배우 몸 A 와 '그 배우 몸을 뺀 나머지 실제 캐스터'의 합집합 O 를 따로 래스터해 |A∖O|/|A| 를 센다
 * (엔진의 그림자 개수 버퍼 C 를 쓰지 않는다). 15단계까지 엔진은 T ∪ O 로 가려 두 대조 모두 노출 0.52%·+0 이었다.
 */
describe('RV1 실제 날개 엄폐 — 목표 윤곽은 몸을 가려 주지 않는다 (R-3.4)', () => {
  const walkTo = (c: { r: number; c: number }) => ({ type: 'move' as const, path: [{ r: c.r, c: c.c }], gait: 'walk' as const });
  const WING_STOPPED: Item[] = [...MAIN_A_ITEMS, [40, 'mat', { type: 'stop', wheel: 'wingWheel' }]];
  const WING_DELAYED: Item[] = editItems(
    MAIN_A_ITEMS,
    [
      [8, 'mat'],
      [9, 'mat'],
    ],
    [
      [9, 'mat', walkTo(CELLS.wingArm)],
      [12, 'mat', walkTo(CELLS.matPost)],
      [13, 'mat', { type: 'start', wheel: 'wingWheel' }],
      [16, 'mat', { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' }],
    ],
  );

  const run = (items: Item[]) => {
    const plan = planOf('main', items);
    return { plan, ...simulate(level, plan) };
  };
  const STOPPED = run(WING_STOPPED);
  const DELAYED = run(WING_DELAYED);
  const BASE = { plan: planOf('main', MAIN_A_ITEMS), ...A };
  const B = simulate(level, planOf('main', MAIN_B_ITEMS));

  /** 배우 몸 픽셀 중 '그 배우를 뺀 실제 캐스터 합집합' 밖 픽셀 — 목표 윤곽 T 는 쓰지 않는다 */
  function bare(scene: Scene, actor: string): { area: number; bare: number; ratio: number } {
    const id = `body:${actor}`;
    const body = castersMask(level, scene, (_, cid) => cid === id).data;
    const others = castersMask(level, scene, (_, cid) => cid !== id).data;
    let area = 0;
    let n = 0;
    for (let k = 0; k < body.length; k++) {
      if (!body[k]) continue;
      area++;
      if (!others[k]) n++;
    }
    return { area, bare: n, ratio: area === 0 ? 0 : n / area };
  }

  /** 그 박 4개 서브포즈 × 배우의 독립 노출 */
  function truth(r: { plan: Plan; states: typeof A.states }, beat: number) {
    return ([0, 1, 2, 3] as Subpose[]).map((q) => {
      const scene = sceneAt(level, r.states[beat - 1]!, actionsForBeat(r.plan, beat), beat, q);
      return Object.fromEntries(level.actors.map((a) => [a.id, bare(scene, a.id)]));
    });
  }

  /** 엔진 보고서의 서브포즈별 노출이 독립 계산과 같고, 노출 의심 가산이 '독립 최댓값 > 0.10 이면 +10' 과 같은가 */
  function expectEngineMatches(r: { plan: Plan; states: typeof A.states; reports: typeof A.reports }, beat: number) {
    const t = truth(r, beat);
    const rep = r.reports[beat - 1]!;
    let max = 0;
    for (let q = 0; q < 4; q++) {
      for (const a of level.actors) {
        const want = t[q]![a.id]!.ratio;
        max = Math.max(max, want);
        expect(rep.subposes[q]!.exposure[a.id] ?? 0, `${beat}박 q${q} ${a.id}`).toBeCloseTo(want, 12);
      }
    }
    expect(rep.maxExposure, `${beat}박 최대 노출`).toBeCloseTo(max, 12);
    expect(rep.exposureAdded, `${beat}박 노출 의심`).toBe(max > EXPOSURE_MAX ? SUSPICION_EXPOSURE : 0);
    return { t, rep, max };
  }

  it('RV1 대조 계획은 거부 없이 받아들여진다 — 날개 정지 40박, 가동 지연 9·12·13·16박', () => {
    for (const r of [STOPPED, DELAYED]) {
      for (const rep of r.reports) for (const act of rep.actions) expect(act.ok, `${rep.beat}박 ${act.message}`).toBe(true);
    }
    expect(STOPPED.reports[39]!.actions.some((x) => x.actorId === 'mat' && x.action.type === 'stop')).toBe(true);
  });

  it('RV1 40박 날개 정지 → 42박 맏이 q3: 몸 383픽셀 중 141픽셀(36.8%)이 실제 그림자 밖 — 엔진 노출도 141/383, 노출 의심 +10', () => {
    const t = truth(STOPPED, 42);
    const rep = STOPPED.reports[41]!;
    expect(t[3]!.mat).toEqual({ area: 383, bare: 141, ratio: 141 / 383 });
    expect(rep.subposes[3]!.exposure.mat, '42박 q3 맏이 엔진 노출').toBeCloseTo(141 / 383, 12); // 15단계: 2/383(0.52%)
    expect(rep.exposureAdded, '42박 노출 의심').toBe(SUSPICION_EXPOSURE); // 15단계: +0
    expect(rep.exposedActors).toContain('mat');
    expect(rep.events.some((e) => e.startsWith('노출 +10') && e.includes('맏이'))).toBe(true);
    expectEngineMatches(STOPPED, 42);
  });

  it('RV1 날개 가동 지연 → 10박 막내 q3: 141/383(36.8%) 실제 그림자 밖 — 엔진 노출도 같고, 노출 의심 +10', () => {
    const t = truth(DELAYED, 10);
    const rep = DELAYED.reports[9]!;
    expect(t[3]!.maknae).toEqual({ area: 383, bare: 141, ratio: 141 / 383 });
    expect(rep.subposes[3]!.exposure.maknae, '10박 q3 막내 엔진 노출').toBeCloseTo(141 / 383, 12); // 15단계: 2/383(0.52%)
    expect(rep.exposureAdded, '10박 노출 의심').toBe(SUSPICION_EXPOSURE); // 15단계: +0
    expect(rep.exposedActors).toContain('maknae');
    expectEngineMatches(DELAYED, 10);
  });

  it('RV1 정상 해법 A 의 같은 박(10박 막내·42박 맏이): 실제 날개가 덮어 노출 ≤ 0.10, 노출 의심 +0 — 엔진 = 독립 계산', () => {
    for (const [beat, actor] of [
      [10, 'maknae'],
      [42, 'mat'],
    ] as const) {
      const t = truth(BASE, beat);
      const rep = BASE.reports[beat - 1]!;
      expect(t[3]![actor]).toEqual({ area: 383, bare: 2, ratio: 2 / 383 });
      expect(rep.subposes[3]!.exposure[actor], `${beat}박 q3 엔진 노출`).toBeCloseTo(2 / 383, 12);
      expect(rep.exposureAdded, `${beat}박 노출 의심`).toBe(0);
      const { max } = expectEngineMatches(BASE, beat);
      expect(max).toBeLessThanOrEqual(EXPOSURE_MAX); // 관측: 10박 0.52%, 42박 2.34%(q1)
    }
  });

  it('RV1 해법 A·B 전 박: 엔진 노출 = 실제 그림자 밖 비율(목표 윤곽 무관), 노출 의심 가산도 같은 기준', () => {
    for (const r of [BASE, { plan: planOf('main', MAIN_B_ITEMS), ...B }]) {
      const last = r.reports.length;
      for (let n = 1; n <= last; n++) expectEngineMatches(r, n);
    }
  });

  it('RV1 바뀐 계산으로도 두 참조 해법은 전원 탑승·인사 1회로 통과(A 의심 8, B 의심 12)', () => {
    for (const [r, sus] of [
      [A, 8],
      [B, 12],
    ] as const) {
      expect(r.outcome.success).toBe(true);
      expect(r.outcome.failures).toEqual([]);
      for (const id of ['maknae', 'dul', 'mat']) expect(r.outcome.boarded[id], id).toBe(true);
      expect(r.outcome.bowCount).toBe(1);
      expect(r.outcome.suspicionFinal).toBe(sus);
      expect(r.reports.filter((x) => x.exposureAdded > 0)).toEqual([]);
    }
  });

  it('RV1 대조군은 여전히 실패 — 마감 초과(막내·둘째·맏이)·잘못된 위상·래치 누락', () => {
    const cases: Array<[string, string[]]> = [
      ['main-late-maknae', ['MISSED_BUS']],
      ['main-late-dul', ['MISSED_BUS']],
      ['main-late-mat', ['MISSED_BUS']],
      ['main-wrong-phase', ['MISSED_BUS', 'SUSPICION']],
      ['main-no-latch', ['BOW']],
    ];
    for (const [id, reasons] of cases) {
      const sol = SOLUTIONS.find((s) => s.id === id)!;
      const r = simulate(getLevel(sol.levelId), sol.plan);
      expect(r.outcome.success, id).toBe(false);
      expect([...new Set(r.outcome.failures.map((f) => f.reason))].sort(), id).toEqual([...reasons].sort());
    }
  });
});
