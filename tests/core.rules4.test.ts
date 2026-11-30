/**
 * 4단계 팀장 결정 고정 (docs/RULES.md)
 *  - R-7.4b 확장(재감사 R1·R2): 잠금 전 빈 박도 "고정물 아닌 작동기가 그 박 안에서 직전 박 끝 자세와 다르게 움직이고
 *    그 그림자가 부위 창에 닿으면" 걸쇠 유지 검사. 실패 = +4 만(POST_EXIT_CUE 아님). 잠금 뒤는 지금처럼 모든 빈 박, +4 + POST_EXIT_CUE.
 *  - R-12.6 대안 B(재감사 R3): 장치 마스크(교대 R-5.8·걸쇠 유지 R-7.4b) = 고정물 아님 ∧ 박 시작 상태에서 신호가 하나라도 연결된 작동기.
 *
 * 기대값의 근거: 엔진 출력을 베끼지 않는다. tests/fixtures/holdOracle.ts 가 RULES 문장을 공개 API(sceneAt·sceneOfState·
 * rasterizeWindow·iou)만으로 다시 계산하고, 박 번호·의심 합계는 계획(바퀴 주기·위상, 필수 박 잔여류)에서 손으로 셈한다.
 */
import { describe, expect, it } from 'vitest';
import {
  IOU_GLOBAL_MIN,
  SUSPICION_ERROR,
  SUSPICION_EXPOSURE,
  actionsForBeat,
  devicesInWindow,
  handoverIoU,
  holdIoU,
  isRequiredBeat,
  linkedActuators,
  sceneAt,
  simulate,
  type Action,
  type CellRef,
  type Plan,
  type SimResult,
  type Subpose,
} from '../src/core/index';
import { SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, MAIN_B_ITEMS, VARIANTS, editItems, planOf, type Item } from '../src/levels/solutions';
import { CELLS } from '../src/levels/stage';
import { beatScenes, deviceIoUOracle, engineHolds, holdIoUOracle, holdOracle, movedDevices, signalTargets } from './fixtures/holdOracle';
import { holdLabel } from '../scripts/render-level';

const lv = getLevel('main');
const sol = (id: string) => SOLUTIONS.find((s) => s.id === id)!;
const walk = (c: CellRef): Action => ({ type: 'move', path: [{ r: c.r, c: c.c }], gait: 'walk' });
const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** 감사 S1: A + 6박 막내가 연결 안 한 턱 부채를 3레일·1열(턱 정본 칸)에 설치 — 머리 그림자 속에 숨는다 */
const S1_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [[6, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }]]);
/** 감사 S2: B + 6박 막내가 연결 안 한 빨래집게를 2레일·1열에 설치 */
const S2_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [], [[6, 'maknae', { type: 'install', tool: 'clamp', cell: CELLS.clampRight }]]);
/** S1 변형: 교대(8박) 뒤 9박에 같은 예비 턱 부채 설치 — 교대와 무관하게 잠금 뒤 걸쇠 유지 마스크만 R-12.6 을 탄다 */
const S1_LATE_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [[9, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }]]);

const cache = new Map<string, { plan: Plan; r: SimResult }>();
function run(key: string, plan: Plan): { plan: Plan; r: SimResult } {
  let v = cache.get(key);
  if (!v) cache.set(key, (v = { plan, r: simulate(getLevel(plan.levelId), plan) }));
  return v;
}
const runSol = (id: string) => run(id, sol(id).plan);
const runItems = (key: string, items: Item[]) => run(key, planOf('main', items));

const errBeats = (r: SimResult) => r.reports.filter((x) => x.errorAdded > 0).map((x) => x.beat);
const holdFailBeats = (r: SimResult, roleId: string) =>
  r.reports.filter((x) => x.cueChecks.some((c) => c.kind === 'hold' && c.roleId === roleId && !c.ok)).map((x) => x.beat);
const preLockHolds = (r: SimResult) =>
  r.reports.filter((x) => !r.states[x.beat - 1]!.locked).flatMap((x) => x.cueChecks.filter((c) => c.kind === 'hold').map((c) => `${x.beat}:${c.roleId}`));

describe('R-7.4b·R-12.6 독립 판정기 — 엔진 hold 기록·오차·POST_EXIT_CUE 가 규칙 문장 재계산과 박마다 같다', () => {
  const cases: Array<[string, () => { plan: Plan; r: SimResult }]> = [
    ['main-A', () => runSol('main-A')],
    ['main-B', () => runSol('main-B')],
    ['main-double-yawn', () => runSol('main-double-yawn')],
    ['main-early-double-yawn', () => runSol('main-early-double-yawn')],
    ['main-flap-wing', () => runSol('main-flap-wing')],
    ['main-wrong-phase', () => runSol('main-wrong-phase')],
    ['main-frozen-jaw', () => runSol('main-frozen-jaw')],
    ['reh1-A', () => runSol('reh1-A')],
    ['reh2-A', () => runSol('reh2-A')],
    ['감사 S1(A + 연결 안 된 턱 부채)', () => runItems('S1', S1_ITEMS)],
    ['감사 S2(B + 연결 안 된 집게)', () => runItems('S2', S2_ITEMS)],
    ['S1 변형(9박 예비 턱 부채)', () => runItems('S1-late', S1_LATE_ITEMS)],
  ];
  for (const [name, get] of cases) {
    it(`${name}: 모든 박의 hold 기록(역할·ok·q0~q3 IoU)·오차 +4·POST_EXIT_CUE = 판정기`, () => {
      const { plan, r } = get();
      const level = getLevel(plan.levelId);
      for (const rep of r.reports) {
        const n = rep.beat;
        const want = holdOracle(level, plan, r, n);
        expect(engineHolds(r, n), `${n}박 hold`).toEqual(want);
        // R-7.2 오차: 전체 IoU < 0.90 이거나 필수 큐·걸쇠 유지 중 하나라도 실패
        const reqFail = rep.cueChecks.some((c) => c.kind !== 'hold' && !c.ok);
        const holdFail = want.some((h) => !h.ok);
        expect(rep.errorAdded, `${n}박 오차`).toBe(rep.minIoU < IOU_GLOBAL_MIN || reqFail || holdFail ? SUSPICION_ERROR : 0);
        // POST_EXIT_CUE: 직전 박 끝에 잠긴 박만, 실패한 큐(필수·걸쇠 유지)마다 한 건
        const prevLocked = r.states[n - 1]!.locked;
        const pec = rep.failures.filter((f) => f.reason === 'POST_EXIT_CUE').map((f) => f.roleId).sort();
        const wantPec = prevLocked
          ? [...rep.cueChecks.filter((c) => c.kind !== 'hold' && !c.ok).map((c) => c.roleId), ...want.filter((h) => !h.ok).map((h) => h.roleId)].sort()
          : [];
        expect(pec, `${n}박 POST_EXIT_CUE`).toEqual(wantPec);
      }
    });
  }
});

describe('잠금 전 걸쇠 유지 — main-early-double-yawn (재감사 X1a: 턱 주기 2 로 돌리다 24박에 고침)', () => {
  const { r } = runSol('main-early-double-yawn');
  const A = runSol('main-A').r;

  it('통과, 의심 28 = A 의 8 + 4 × 5(6·10·14·18·22박 턱 빈 박), POST_EXIT_CUE 없음', () => {
    expect(r.outcome.success).toBe(true);
    expect(r.outcome.failures).toEqual([]);
    expect(r.outcome.postExitCueFailures).toEqual([]);
    expect(A.outcome.suspicionFinal).toBe(8);
    expect(r.outcome.suspicionFinal).toBe(A.outcome.suspicionFinal + SUSPICION_ERROR * 5);
    expect(r.outcome.suspicionFinal).toBe(28);
  });

  it('+4 박 = A 와 같은 5·7박(꼬리 필수 큐) + 턱 걸쇠 유지 실패 6·10·14·18·22박', () => {
    // 근거: 턱 바퀴 5박 가동(6박부터 효력)·주기 2 위상 0 → 짝수 박마다 하품. 턱 필수 박은 n≡0(mod 4)이므로
    // 빈 박인 짝수 박은 n≡2: 6·10·14·18·22. 24박 둘째의 주기 4 조정은 25박부터 효력 → 26박부터는 하품하지 않는다.
    expect(errBeats(A)).toEqual([5, 7]);
    const hold = holdFailBeats(r, 'jaw');
    expect(hold).toEqual([6, 10, 14, 18, 22]);
    for (const n of hold) {
      expect(isRequiredBeat(lv, 'jaw', n), `${n}박`).toBe(false);
      expect(r.states[n - 1]!.locked, `${n}박`).toBe(false);
      expect(r.reports[n - 1]!.failures, `${n}박`).toEqual([]); // 잠금 전 → +4 만
      expect(r.reports[n - 1]!.minIoU, `${n}박 전체 IoU`).toBeGreaterThanOrEqual(IOU_GLOBAL_MIN); // 전체 IoU 로는 못 잡음(몸통에 묻힘)
    }
    expect(errBeats(r)).toEqual([5, 6, 7, 10, 14, 18, 22]);
  });

  it('26박 이후 잠금(43박)까지 +4 도 hold 기록도 없다 — 집게가 빈 박에 움직이지 않으므로 검사 대상이 아님', () => {
    const lock = r.outcome.lastExitBeat!;
    expect(lock).toBe(43);
    for (const n of range(26, lock)) {
      expect(r.reports[n - 1]!.errorAdded, `${n}박`).toBe(0);
      expect(engineHolds(r, n), `${n}박`).toEqual([]);
    }
    // 같은 집게가 26박에도 턱 창 안에 있다(정지) — '창 안에 있음'만으로는 검사하지 않는다
    const sc = beatScenes(lv, sol('main-early-double-yawn').plan, r.states[25]!, 26);
    expect(devicesInWindow(lv, sc[1]!, 'jaw')).toContain('clamp');
    expect(movedDevices(lv, r.states[25]!, sc).has('clamp')).toBe(false);
  });

  it('6박(교대 전) 값은 역할 소품이 H 에 섞여 0.49, 10박 이후(교대 뒤)는 0.14 — 둘 다 q1 이 최악', () => {
    const h6 = r.reports[5]!.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'jaw')!;
    const h10 = r.reports[9]!.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'jaw')!;
    expect(r.states[5]!.rolePieces.jaw!.present).toBe(true);
    expect(r.states[9]!.rolePieces.jaw!.present).toBe(false);
    expect(h6.ious.indexOf(Math.min(...h6.ious))).toBe(1);
    expect(h10.ious.indexOf(Math.min(...h10.ious))).toBe(1);
    expect(h6.ious[1]!).toBeCloseTo(0.49, 2);
    expect(h10.ious[1]!).toBeCloseTo(0.14, 2);
  });
});

describe('날개 펄럭임 엄폐 — main-flap-wing (재감사 F2): 매 박 펄럭여 얻은 엄폐는 공짜가 아니다', () => {
  const { r } = runSol('main-flap-wing');
  // 근거: 날개 바퀴 9박 가동(10박부터)·주기 2 → 매 박 펄럭임. 33박 주기 4·위상 2 조정은 34박부터 효력.
  // 날개 필수 박은 n≡2,3(mod 4) → 10~33박의 날개 빈 박(n≡0,1) = 12·13·16·17·…·32·33 (12개)
  const wingEmpty = range(10, 33).filter((n) => !isRequiredBeat(lv, 'wing', n));

  it('날개 빈 박 목록 = 12·13·16·17·20·21·24·25·28·29·32·33 (12개)', () => {
    expect(wingEmpty).toEqual([12, 13, 16, 17, 20, 21, 24, 25, 28, 29, 32, 33]);
  });

  it('통과, 의심 56 = A 의 8 + 4 × 12, 걸쇠 유지 실패 박 = 그 12개 박, POST_EXIT_CUE 없음', () => {
    expect(r.outcome.success).toBe(true);
    expect(r.outcome.failures).toEqual([]);
    expect(holdFailBeats(r, 'wing')).toEqual(wingEmpty);
    expect(errBeats(r)).toEqual([5, 7, ...wingEmpty]);
    expect(r.outcome.suspicionFinal).toBe(8 + SUSPICION_ERROR * wingEmpty.length);
    expect(r.outcome.suspicionFinal).toBe(56);
    // 34박부터 잠금(43박)까지 날개는 필수 박에만 움직임 → 검사 없음
    for (const n of range(34, r.outcome.lastExitBeat!)) expect(engineHolds(r, n), `${n}박`).toEqual([]);
  });

  it('12박: 날개 hold 실패(q1 0.00), 24박: 둘째가 통로에 서도 노출 ≤ 0.10(+10 없음) — 대신 +4', () => {
    const h12 = r.reports[11]!.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'wing')!;
    expect(h12.ok).toBe(false);
    expect(h12.ious[1]!).toBeLessThan(0.8);
    const rep24 = r.reports[23]!;
    expect(rep24.maxExposure).toBeLessThanOrEqual(0.1);
    expect(rep24.exposureAdded).toBe(0);
    expect(rep24.errorAdded).toBe(SUSPICION_ERROR);
    expect(r.outcome.exitBeats.dul).toBe(25);
  });

  it('대조: 정상 날개(A)로 같은 24·25박에 나가면 24박 노출 +10 한 번 → 의심 18 (main-rest-walk 의 막내 12·13박과 같은 값)', () => {
    const normal = runItems(
      'normal-wing-dul-24',
      editItems(MAIN_A_ITEMS, [[26, 'dul'], [27, 'dul']], [[24, 'dul', walk(CELLS.pass)], [25, 'dul', walkOut]]),
    ).r;
    expect(normal.outcome.success).toBe(true);
    expect(normal.reports[23]!.exposureAdded).toBe(SUSPICION_EXPOSURE);
    expect(normal.reports[23]!.exposedActors).toEqual(['dul']);
    expect(preLockHolds(normal)).toEqual([]);
    expect(normal.outcome.suspicionFinal).toBe(8 + SUSPICION_EXPOSURE);
    expect(runSol('main-rest-walk').r.outcome.suspicionFinal).toBe(normal.outcome.suspicionFinal);
    // 펄럭임 엄폐가 더 비싸다: 56 > 18
    expect(r.outcome.suspicionFinal).toBeGreaterThan(normal.outcome.suspicionFinal);
  });
});

describe('조립 중 정지 장치는 걸쇠 유지 검사 대상이 아님 (R-7.4b 잠금 전 "움직임" 조건)', () => {
  for (const id of ['main-A', 'main-B']) {
    it(`${id}: 1~8박에 창 안 정지 장치가 있는 빈 박이 여럿이지만 잠금 전 hold 기록은 0개`, () => {
      const { plan, r } = runSol(id);
      const stillInWin: string[] = [];
      for (const n of range(1, 8)) {
        const prev = r.states[n - 1]!;
        const sc = beatScenes(lv, plan, prev, n);
        const moved = movedDevices(lv, prev, sc);
        for (const role of lv.roles) {
          if (isRequiredBeat(lv, role.id, n)) continue;
          const inWin = new Set(sc.flatMap((s) => devicesInWindow(lv, s, role.partId)));
          if ([...inWin].some((d) => !moved.has(d))) stillInWin.push(`${n}:${role.id}`);
        }
      }
      // 관측(A·B 같은 박): 턱 2·3·5·6·7박(집게/턱 부채), 꼬리 6·8박(회전팔/꼬리 부채)
      expect(stillInWin).toEqual(['2:jaw', '3:jaw', '5:jaw', '6:jaw', '6:tail', '7:jaw', '8:tail']);
      expect(preLockHolds(r)).toEqual([]);
      expect(r.reports.slice(0, 8).every((x) => x.cueChecks.every((c) => c.kind !== 'hold'))).toBe(true);
    });
  }

  it('main-frozen-jaw: 벌린 채(p=1) 얼린 집게가 턱 창 안에 내내 있어도 움직이지 않으므로 hold 기록 0 — 필수 큐(q3)가 잡는다', () => {
    const { r } = runSol('main-frozen-jaw');
    expect(r.states[20]!.actuators.clamp!.p).toBe(1);
    expect(r.reports.every((x) => x.cueChecks.every((c) => c.kind !== 'hold'))).toBe(true);
    expect(r.reports[11]!.cueChecks.find((c) => c.roleId === 'jaw' && c.kind === 'required')!.ok).toBe(false);
  });
});

describe('R-12.6 대안 B: linkedActuators 와 장치 마스크', () => {
  const A = runSol('main-A');
  const S1 = runItems('S1', S1_ITEMS);
  const sc8 = (v: { plan: Plan; r: SimResult }, q: Subpose) => sceneAt(lv, v.r.states[7]!, actionsForBeat(v.plan, 8), 8, q);

  it('main-A 8박 시작 상태: {빨래집게, 회전팔, 날개팔} — 신호(못)가 걸린 작동기, 판정기 재계산과 같음', () => {
    const st = A.r.states[7]!;
    const linked = linkedActuators(st);
    expect(linked.has('clamp')).toBe(true);
    expect([...linked].sort()).toEqual(['clamp', 'tailArm', 'wingArm']);
    expect([...linked].sort()).toEqual([...signalTargets(st)].sort());
  });

  it('S1 8박 시작 상태: 연결 안 된 예비 턱 부채는 무대에 있고 턱 창에 닿지만 linked 에 없다', () => {
    const st = S1.r.states[7]!;
    expect(st.actuators.jawFan).toBeDefined();
    expect(devicesInWindow(lv, sc8(S1, 1), 'jaw')).toEqual(['clamp', 'jawFan']);
    expect(linkedActuators(st).has('jawFan')).toBe(false);
    expect([...linkedActuators(st)].sort()).toEqual(['clamp', 'tailArm', 'wingArm']);
  });

  it('래치가 걸린 고정물(머리 경첩)도 linked 에는 들지만 장치 마스크는 kind device 만 쓰므로 영향 없음', () => {
    const st = A.r.states[9]!; // 9박에 인사 래치 → 머리 경첩
    expect(linkedActuators(st).has('headHinge')).toBe(true);
    expect(st.actuators.headHinge!.fixed).toBe(true);
  });

  it('handoverIoU: S1 은 linked 생략(옛 R-12.6) q1 ≈ 0.58 < 0.80 → linked 지정 ≈ 0.87, A 는 두 값이 같다', () => {
    for (const q of [1, 3] as Subpose[]) {
      const a = sc8(A, q);
      const la = linkedActuators(A.r.states[7]!);
      expect(handoverIoU(lv, a, 'jaw', la), `A q${q}`).toEqual(handoverIoU(lv, a, 'jaw'));
      const s = sc8(S1, q);
      const ls = linkedActuators(S1.r.states[7]!);
      const all = handoverIoU(lv, s, 'jaw').device;
      const lk = handoverIoU(lv, s, 'jaw', ls).device;
      expect(lk, `S1 q${q}`).toBe(handoverIoU(lv, a, 'jaw').device); // 예비 장치를 빼면 A 와 같은 장치 마스크
      expect(lk).toBe(deviceIoUOracle(lv, s, 'jaw', signalTargets(S1.r.states[7]!)));
      expect(all).toBe(deviceIoUOracle(lv, s, 'jaw', null));
      if (q === 1) {
        expect(all).toBeCloseTo(0.58, 2);
        expect(lk).toBeCloseTo(0.87, 2);
        expect(all).toBeLessThan(0.8);
      }
      expect(lk).toBeGreaterThan(all);
    }
  });

  it('holdIoU 도 같은 마스크: S1 잠금 뒤 46박 턱 0.90(생략) → 0.94(linked) = A 값, 판정기와 같음', () => {
    const st = S1.r.states[45]!;
    expect(st.locked).toBe(true);
    for (const q of [0, 1, 2, 3] as Subpose[]) {
      const s = sceneAt(lv, st, actionsForBeat(S1.plan, 46), 46, q);
      const a = sceneAt(lv, A.r.states[45]!, actionsForBeat(A.plan, 46), 46, q);
      const lk = holdIoU(lv, s, 'jaw', linkedActuators(st));
      expect(lk).toBe(holdIoU(lv, a, 'jaw'));
      expect(lk).toBe(holdIoUOracle(lv, s, 'jaw', signalTargets(st)));
      expect(holdIoU(lv, s, 'jaw')).toBe(holdIoUOracle(lv, s, 'jaw', null));
      expect(holdIoU(lv, s, 'jaw')).toBeLessThan(lk);
    }
    const aHold = A.r.reports[45]!.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'jaw')!.ious;
    for (const v of [S1, runItems('S1-late', S1_LATE_ITEMS)]) {
      const rep = v.r.reports[45]!.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'jaw')!;
      expect(rep.ok).toBe(true);
      // 엔진 보고서 값도 예비 장치를 뺀 A 값(0.94) — 예비 장치를 넣으면 0.90 이 됐을 것
      expect(rep.ious).toEqual(aHold);
      expect(rep.ious[0]!).toBeCloseTo(0.94, 2);
    }
  });
});

describe('정당 해법 회귀 (4단계 규칙 아래)', () => {
  it("expect:'pass' 해법 전부 success, 실패 기록 0", () => {
    const pass = SOLUTIONS.filter((s) => s.expect === 'pass');
    expect(pass.map((s) => s.id)).toEqual(expect.arrayContaining(['main-A', 'main-B', 'main-early-double-yawn', 'main-flap-wing']));
    for (const s of pass) {
      const { r } = runSol(s.id);
      expect(r.outcome.success, s.id).toBe(true);
      expect(r.outcome.failures, s.id).toEqual([]);
    }
  });

  it('main-A 의심 8(5·7박 꼬리 필수 큐), main-B 의심 12(5·7·9박) — 잠금 전 hold 가 더하는 값 0', () => {
    const A = runSol('main-A').r;
    const B = runSol('main-B').r;
    expect(A.outcome.suspicionFinal).toBe(8);
    expect(B.outcome.suspicionFinal).toBe(12);
    expect(errBeats(A)).toEqual([5, 7]);
    expect(errBeats(B)).toEqual([5, 7, 9]);
    for (const r of [A, B]) {
      expect(preLockHolds(r)).toEqual([]);
      for (const n of errBeats(r)) expect(r.reports[n - 1]!.cueChecks.filter((c) => !c.ok).map((c) => `${c.kind}:${c.roleId}`)).toEqual(['required:tail']);
    }
  });

  it('감사 S1·S2: 연결 안 된 예비 장치를 두어도 교대 성공·결과 success, 의심은 A·B 그대로(8·12)', () => {
    const s1 = runItems('S1', S1_ITEMS).r;
    const s2 = runItems('S2', S2_ITEMS).r;
    expect(s1.outcome.success).toBe(true);
    expect(s2.outcome.success).toBe(true);
    expect(s1.outcome.suspicionFinal).toBe(8);
    expect(s2.outcome.suspicionFinal).toBe(12);
  });
});

describe('scripts/render-level 머리글 2줄(재감사 R5): 서브포즈별 HOLD 값 = 판정 보고서 hold 값', () => {
  it('main-double-yawn 46박: q1 "HOLD ja0.14X ta0.91"(빨강), q3 "HOLD ja0.94 ta0.91" — 보고서 ious[q] 와 같은 수치', () => {
    const { r } = runSol('main-double-yawn');
    const rep = r.reports[45]!;
    expect(holdLabel(rep, 1)).toEqual({ text: 'HOLD ja0.14X ta0.91', bad: true });
    expect(holdLabel(rep, 3)).toEqual({ text: 'HOLD ja0.94 ta0.91', bad: false });
    for (const q of [0, 1, 2, 3] as Subpose[]) {
      const t = holdLabel(rep, q).text;
      for (const c of rep.cueChecks.filter((x) => x.kind === 'hold')) expect(t).toContain(`${c.roleId.slice(0, 2)}${c.ious[q]!.toFixed(2)}`);
    }
    // 잠금 전 hold(6박)도 같은 방식, 기록 없는 박(9박)은 'HOLD -'
    expect(holdLabel(r.reports[5]!, 1)).toEqual({ text: 'HOLD ja0.49X', bad: true });
    expect(holdLabel(r.reports[8]!, 1)).toEqual({ text: 'HOLD -', bad: false });
  });
});
