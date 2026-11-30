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
  isRequiredBeat,
  judgeScene,
  maskCount,
  pixelCenter,
  sceneAt,
  simulate,
  type Subpose,
} from '../src/core/index';
import { LEVELS, SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, VARIANTS, planOf } from '../src/levels/solutions';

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
