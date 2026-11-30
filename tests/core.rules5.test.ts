/**
 * 5단계 계약 고정 (팀장이 넣은 계약 + 엔진 담당 O-9)
 *  - CueCheck.moved (types.ts): kind 'hold' 에만. true = 이 박에 움직인(p(q) ≠ 직전 박 끝 p) 비고정 작동기의 그림자가 부위 창에 닿음,
 *    false = 움직임 없이 직전 자세와 다른 자세로 멈춰 있음(잠금 뒤에만 생김). 판정 값에는 영향 없음.
 *  - O-12 POST_EXIT_CUE(빈 박) 문구: moved 면 '엉뚱한 박에 움직이는 …', 아니면 '… 직전 자세와 다른 자세로 멈춰 있음: …'
 *    (6단계 D2 에서 뒷부분을 '바퀴 정지·재가동·주기 변경이나 장치 옮기기로 필수 박 동작·자세가 어긋났는지 확인하세요'로 바꿈 — core.rules6).
 *  - O-10 오차 이벤트: 필수 큐 실패 '· 부위 큐 실패(꼬리)', 걸쇠 유지 실패 '· 제자리 실패(턱)'.
 *  - O-9 교대 실패 꼬리(engine stuckDeviceHint): ` · {부위} 창 안 장치: {항목 ', '} — {처방 ' / '}`
 *      c) 가동 중인 {도구}({칸}) → 바퀴 주기·위상·장치 자리 확인   (래치 아닌 신호가 박 시작에 running 인 바퀴에 걸림)
 *      b) 바퀴가 멈춘 {도구}({칸}) → 바퀴 가동(다음 박부터 효력)
 *      a) 연결 안 된 {도구}({칸})(장치로 치지 않음) → 못·캠 연결   (c 가 있으면 넣지 않음 — 6단계 D1 예외: 연결 장치 IoU 가
 *         모든 지정 서브포즈에서 0.05 미만이면 c 가 있어도 붙임, core.rules6)
 *    항목 순서 c → b → a, 처방은 그 순서로 중복 없이.
 *  - 밸런스 관찰(사람 플레이테스트 인계): 최소 펄럭임 엄폐가 노출 한 번보다 싸다(16 < 18). 팀장 결정 — 가중치는 원 요구 값이라 그대로.
 *
 * 기대값의 근거: 엔진 출력을 베끼지 않는다. 박 번호는 계획(바퀴 주기·위상·못 자리, R-5.9 '다음 박부터')과 필수 박 잔여류(R-6.1)에서
 * 셈하고, IoU 값은 tests/fixtures/holdOracle.ts 독립 판정기(공개 API sceneAt·rasterizeWindow·iou)로 다시 재며,
 * 문구는 위 계약 문장을 조립한다.
 */
import { describe, expect, it } from 'vitest';
import {
  CUE_IOU_MIN,
  HANDOVER_IOU_MIN,
  SUSPICION_ERROR,
  SUSPICION_EXPOSURE,
  actionsForBeat,
  devicesInWindow,
  isRequiredBeat,
  sceneAt,
  simulate,
  stepBeat,
  type Action,
  type BeatReport,
  type CellRef,
  type CueCheck,
  type LevelData,
  type Plan,
  type SimResult,
  type SimState,
  type Subpose,
} from '../src/core/index';
import { SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, VARIANTS, editItems, planOf, type Item } from '../src/levels/solutions';
import { CELLS } from '../src/levels/stage';
import { deviceIoUOracle, engineHolds, holdOracle, movedDevices, beatScenes, signalTargets } from './fixtures/holdOracle';
import { O12_ITEMS } from './fixtures/o12Plans';

const lv = getLevel('main');
const sol = (id: string) => SOLUTIONS.find((s) => s.id === id)!;
const walk = (c: CellRef): Action => ({ type: 'move', path: [{ r: c.r, c: c.c }], gait: 'walk' });
const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const cache = new Map<string, { plan: Plan; r: SimResult }>();
function run(key: string, plan: Plan): { plan: Plan; r: SimResult } {
  let v = cache.get(key);
  if (!v) cache.set(key, (v = { plan, r: simulate(getLevel(plan.levelId), plan) }));
  return v;
}
const runSol = (id: string) => run(id, sol(id).plan);
const runItems = (key: string, items: Item[]) => run(key, planOf('main', items));

/** 바퀴 (주기, 위상)·못 pins 로 박 n 에 못이 발화하는가 (R-6.2·R-6.3: c = (n + phase) mod period, c ∈ pins mod period) */
function nailFires(level: LevelData, nailId: string, period: number, phase: number, n: number): boolean {
  const tool = level.tools.find((t) => t.id === nailId)!;
  const pins = (tool as { pins: number[] }).pins.map((p) => p % period);
  return pins.includes((n + phase) % period);
}

const holdOf = (rep: BeatReport, roleId: string): CueCheck | undefined => rep.cueChecks.find((c) => c.kind === 'hold' && c.roleId === roleId);

// O-12 재현 = tests/fixtures/o12Plans.ts O12_ITEMS(6단계에서 고정물로 옮김): A 에서 둘째의 26·27박 퇴장 대신 30박 꼬리 바퀴 정지,
// 32박 재가동, 34·35박 퇴장. 정지는 31박부터, 재가동은 33박부터 효력(R-5.9) → 꼬리 필수 박 31박(n≡1 mod 2)의 토글 하나가 빠져
// 꼬리 회전팔이 반대 위상이 된다.

/** 정상 날개로 둘째가 날개 쉬는 24·25박에 퇴장 */
const EXIT2425_ITEMS: Item[] = editItems(
  MAIN_A_ITEMS,
  [
    [26, 'dul'],
    [27, 'dul'],
  ],
  [
    [24, 'dul', walk(CELLS.pass)],
    [25, 'dul', walkOut],
  ],
);
/** 최소 펄럭임 엄폐: 위 + 맏이가 21박에 날개 바퀴 주기 2·위상 0, 25박에 주기 4·위상 2 로 되돌림 (검토관 phase4 miniflap.ts) */
const MINIFLAP_ITEMS: Item[] = editItems(EXIT2425_ITEMS, [], [
  [21, 'mat', { type: 'tune', wheel: 'wingWheel', period: 2, phase: 0 }],
  [25, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 }],
]);

// ─────────────────────────────────────────────────────────────────────────────

describe('CueCheck.moved — 걸쇠 유지 실패가 "움직임" 인지 "멈춰 있음" 인지 (O-12)', () => {
  it('O-12 재현: 첫 실패 44박 POST_EXIT_CUE(꼬리) — 꼬리 회전팔은 44박에 움직이지 않았고(p 불변) hold moved=false, 문구 "멈춰 있음"', () => {
    const { plan, r } = runItems('O12', O12_ITEMS);
    // 계획에서 셈: 둘째 35박(마감 35) 탑승, 맏이 43박 퇴장 → 잠금 43박. 44박은 잠금 뒤 첫 박이고 꼬리 빈 박(44 mod 2 = 0)
    expect(r.outcome.exitBeats.dul).toBe(35);
    expect(r.outcome.boarded.dul).toBe(true);
    expect(r.outcome.lastExitBeat).toBe(43);
    expect(isRequiredBeat(lv, 'tail', 44)).toBe(false);
    // 꼬리 바퀴: 30박 정지 → 31·32박 시작 상태 멈춤, 32박 재가동 → 33박부터 다시 신호
    expect([30, 31, 32].map((n) => r.states[n]!.wheels.tailWheel!.running)).toEqual([false, false, true]);
    // 빠진 토글은 31박 하나(32박은 못 자리 c=0 이라 원래 발화 없음): 꼬리 바퀴 주기 2·위상 0, 꼬리 못 pins [1]
    expect(range(31, 32).filter((n) => nailFires(lv, 'tailNail', 2, 0, n))).toEqual([31]);
    expect(r.states[31]!.actuators.tailArm!.p).toBe(r.states[30]!.actuators.tailArm!.p); // 31박에 토글하지 못함

    const f = r.outcome.failures[0]!;
    expect(f.beat).toBe(44);
    expect(f.reason).toBe('POST_EXIT_CUE');
    expect(f.roleId).toBe('tail');
    // 44박: 꼬리 못은 c = 44 mod 2 = 0 ∉ pins → 발화 없음 → 걸쇠가 직전 자세 유지(R-6.4)
    expect(nailFires(lv, 'tailNail', 2, 0, 44)).toBe(false);
    expect(r.states[44]!.actuators.tailArm!.p).toBe(r.states[43]!.actuators.tailArm!.p);
    const prev = r.states[43]!;
    expect(movedDevices(lv, prev, beatScenes(lv, plan, prev, 44)).has('tailArm')).toBe(false);
    // 판정기: 잠금 뒤라 검사(R-7.4b), 반대 위상으로 멈춘 회전팔 → IoU < 0.80, moved=false
    const want = holdOracle(lv, plan, r, 44).find((h) => h.roleId === 'tail')!;
    expect(want.ok).toBe(false);
    expect(want.moved).toBe(false);
    expect(Math.max(...want.ious)).toBeLessThan(CUE_IOU_MIN);
    const hold = holdOf(r.reports[43]!, 'tail')!;
    expect(hold).toMatchObject({ ok: false, moved: false });
    expect(hold.ious).toEqual(want.ious);
    // 6단계 D2 문구: 정지·재가동·주기 변경 + 장치 옮기기, '필수 박 동작·자세가 어긋났는지'
    expect(f.message).toBe(
      '마지막 퇴장 뒤 44박(꼬리 빈 박) 꼬리가 제자리를 지키지 못함 — 꼬리 장치가 직전 자세와 다른 자세로 멈춰 있음: ' +
        '바퀴 정지·재가동·주기 변경이나 장치 옮기기로 필수 박 동작·자세가 어긋났는지 확인하세요',
    );
    expect(f.message).not.toContain('엉뚱한 박에 움직이는');
  });

  it('main-double-yawn 46박: 집게가 턱 빈 박에 하품(움직임) → hold moved=true, 문구 "엉뚱한 박에 움직이는"', () => {
    const { plan, r } = runSol('main-double-yawn');
    // 턱 바퀴 주기 2·위상 0, 못 pins [0] → 짝수 박마다 발화. 46 은 짝수이고 턱 빈 박(46 mod 4 = 2)
    expect(nailFires(lv, 'jawNail', 2, 0, 46)).toBe(true);
    expect(isRequiredBeat(lv, 'jaw', 46)).toBe(false);
    expect(r.outcome.lastExitBeat).toBe(43);
    const prev = r.states[45]!;
    expect(movedDevices(lv, prev, beatScenes(lv, plan, prev, 46)).has('clamp')).toBe(true);
    const want = holdOracle(lv, plan, r, 46);
    expect(want.find((h) => h.roleId === 'jaw')).toMatchObject({ ok: false, moved: true });
    expect(holdOf(r.reports[45]!, 'jaw')).toMatchObject({ ok: false, moved: true });
    // 같은 박 꼬리는 움직이지 않는 빈 박(46 mod 2 = 0): 잠금 뒤라 검사는 되지만 moved=false, 정상 자세라 ok
    expect(holdOf(r.reports[45]!, 'tail')).toMatchObject({ ok: true, moved: false });
    const f = r.outcome.failures.find((x) => x.reason === 'POST_EXIT_CUE' && x.beat === 46)!;
    expect(f.roleId).toBe('jaw');
    expect(f.message).toBe('마지막 퇴장 뒤 46박(턱 빈 박) 턱이 제자리를 지키지 못함 — 엉뚱한 박에 움직이는 턱 장치의 주기·위상·못을 확인하세요');
    expect(f.message).not.toContain('멈춰 있음');
  });

  it('moved 는 hold 에만 boolean, 필수 큐에는 없음 · 잠금 전 hold 기록은 정의상 늘 moved=true · 잠금 뒤는 판정기와 박마다 같음', () => {
    const plans: Array<{ plan: Plan; r: SimResult }> = [
      ...SOLUTIONS.map((s) => runSol(s.id)),
      runItems('O12', O12_ITEMS),
      runItems('miniflap', MINIFLAP_ITEMS),
    ];
    let pre = 0;
    let postTrue = 0;
    let postFalse = 0;
    for (const { plan, r } of plans) {
      const level = getLevel(plan.levelId);
      for (const rep of r.reports) {
        const locked = r.states[rep.beat - 1]!.locked;
        for (const c of rep.cueChecks) {
          if (c.kind !== 'hold') {
            expect(c.moved, `${plan.levelId} ${rep.beat}박 ${c.roleId} 필수 큐`).toBeUndefined();
            continue;
          }
          expect(typeof c.moved, `${rep.beat}박 ${c.roleId}`).toBe('boolean');
          if (!locked) {
            pre++;
            expect(c.moved, `잠금 전 ${rep.beat}박 ${c.roleId}`).toBe(true);
          } else if (c.moved) postTrue++;
          else postFalse++;
        }
        if (locked) expect(engineHolds(r, rep.beat), `${rep.beat}박`).toEqual(holdOracle(level, plan, r, rep.beat));
      }
    }
    // 세 갈래가 모두 실제로 나온다(검사가 비어 있지 않음)
    expect(pre).toBeGreaterThan(0);
    expect(postTrue).toBeGreaterThan(0);
    expect(postFalse).toBeGreaterThan(0);
  });

  it('O-12 재현 전 박: hold 기록·오차·POST_EXIT_CUE 가 독립 판정기와 같다(moved 포함)', () => {
    const { plan, r } = runItems('O12', O12_ITEMS);
    for (const rep of r.reports) {
      const n = rep.beat;
      const want = holdOracle(lv, plan, r, n);
      expect(engineHolds(r, n), `${n}박`).toEqual(want);
      const prevLocked = r.states[n - 1]!.locked;
      const pec = rep.failures.filter((x) => x.reason === 'POST_EXIT_CUE').map((x) => x.roleId).sort();
      const wantPec = prevLocked
        ? [...rep.cueChecks.filter((c) => c.kind !== 'hold' && !c.ok).map((c) => c.roleId), ...want.filter((h) => !h.ok).map((h) => h.roleId)].sort()
        : [];
      expect(pec, `${n}박 POST_EXIT_CUE`).toEqual(wantPec);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('오차 이벤트 문구 분리 (O-10): 필수 큐 "부위 큐 실패(…)" / 걸쇠 유지 "제자리 실패(…)"', () => {
  const errEvent = (rep: BeatReport) => rep.events.filter((e) => e.startsWith(`오차 +${SUSPICION_ERROR}:`));

  it('main-early-double-yawn 6박: 턱 빈 박 걸쇠 유지 실패만 → "제자리 실패(턱)", "부위 큐 실패" 없음', () => {
    const rep = runSol('main-early-double-yawn').r.reports[5]!;
    // 6박: 턱 빈 박(6 mod 4 = 2), 꼬리 빈 박(짝수), 날개 필수 박(6 mod 4 = 2)
    expect(isRequiredBeat(lv, 'jaw', 6)).toBe(false);
    expect(rep.cueChecks.filter((c) => !c.ok).map((c) => `${c.kind}:${c.roleId}`)).toEqual(['hold:jaw']);
    const ev = errEvent(rep);
    expect(ev).toEqual([`오차 +4: 최소 IoU ${rep.minIoU.toFixed(2)} · 제자리 실패(턱)`]);
    expect(rep.events.join('\n')).not.toContain('부위 큐 실패');
  });

  it('main-A 5박: 꼬리 필수 큐 실패만 → "부위 큐 실패(꼬리)", "제자리 실패" 없음', () => {
    const rep = runSol('main-A').r.reports[4]!;
    expect(isRequiredBeat(lv, 'tail', 5)).toBe(true);
    expect(rep.cueChecks.filter((c) => !c.ok).map((c) => `${c.kind}:${c.roleId}`)).toEqual(['required:tail']);
    expect(errEvent(rep)).toEqual([`오차 +4: 최소 IoU ${rep.minIoU.toFixed(2)} · 부위 큐 실패(꼬리)`]);
    expect(rep.events.join('\n')).not.toContain('제자리 실패');
  });

  it('main-wrong-phase 7박: 꼬리 필수 큐 + 턱 하품(빈 박) 둘 다 → "· 부위 큐 실패(꼬리) · 제자리 실패(턱)" 순', () => {
    const rep = runSol('main-wrong-phase').r.reports[6]!;
    // 턱 바퀴 주기 4·위상 1, 못 pins [0] → c = (7+1) mod 4 = 0 발화(턱 빈 박 7 mod 4 = 3)
    expect(nailFires(lv, 'jawNail', 4, 1, 7)).toBe(true);
    expect(isRequiredBeat(lv, 'jaw', 7)).toBe(false);
    expect(errEvent(rep)).toEqual([`오차 +4: 최소 IoU ${rep.minIoU.toFixed(2)} · 부위 큐 실패(꼬리) · 제자리 실패(턱)`]);
  });

  it('저장 해법 전부: 오차 박마다 이벤트 한 줄 = 계약 형식(부위 이름은 level.parts, 필수 → 걸쇠 유지 순), 오차 없는 박엔 없음', () => {
    for (const s of SOLUTIONS) {
      const level = getLevel(s.levelId);
      const pname = (c: CueCheck) => level.parts.find((p) => p.id === c.partId)!.name;
      for (const rep of runSol(s.id).r.reports) {
        const ev = errEvent(rep);
        if (!rep.errorAdded) {
          expect(ev, `${s.id} ${rep.beat}박`).toEqual([]);
          continue;
        }
        const req = rep.cueChecks.filter((c) => !c.ok && c.kind !== 'hold').map(pname);
        const hold = rep.cueChecks.filter((c) => !c.ok && c.kind === 'hold').map(pname);
        const want =
          `오차 +4: 최소 IoU ${rep.minIoU.toFixed(2)}` +
          (req.length ? ` · 부위 큐 실패(${req.join('·')})` : '') +
          (hold.length ? ` · 제자리 실패(${hold.join('·')})` : '');
        expect(ev, `${s.id} ${rep.beat}박`).toEqual([want]);
      }
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('O-9 교대 실패 꼬리: 가동 중인 장치(c) → 바퀴가 멈춘 장치(b) → 연결 안 된 장치(a, c 가 있으면 생략)', () => {
  const jaw = lv.roles.find((x) => x.id === 'jaw')!;
  /**
   * 꼬리 앞부분(계약상 기존 형식 그대로)을 독립 판정기로 다시 만든다: 지정 서브포즈마다 장치 마스크 IoU
   * (신호 걸린 비고정 작동기만, R-12.6) < 0.80 인 것을 '장치 그림자 q{q} IoU {x} < 0.80' 으로.
   * 역할 소품 IoU 는 여기 쓰는 경우 모두 ≥ 0.80 임을 따로 단언한다.
   */
  function headOf(prev: SimState, plan: Plan, n: number): string {
    const linked = signalTargets(prev);
    const parts: string[] = [];
    for (const q of jaw.designatedSubposes as Subpose[]) {
      const v = deviceIoUOracle(lv, sceneAt(lv, prev, actionsForBeat(plan, n), n, q), 'jaw', linked);
      if (!(v >= HANDOVER_IOU_MIN)) parts.push(`장치 그림자 q${q} IoU ${v.toFixed(2)} < ${HANDOVER_IOU_MIN.toFixed(2)}`);
    }
    return `턱: ${parts.join(', ')}`;
  }
  const ho8 = (r: SimResult) => r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!;
  const inWin8 = (prev: SimState, plan: Plan) =>
    new Set((jaw.designatedSubposes as Subpose[]).flatMap((q) => devicesInWindow(lv, sceneAt(lv, prev, actionsForBeat(plan, 8), 8, q), 'jaw')));

  it('재현 1 — wrongPhase + 6박 예비 턱 부채: 가동 중인 빨래집게만 짚고 예비 부채(연결 안 됨)는 짚지 않는다', () => {
    const items = editItems(VARIANTS.wrongPhase, [], [[6, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }]]);
    const { plan, r } = runItems('O9-1', items);
    const prev = r.states[7]!;
    // 창 안 장치 둘: 집게(못 → 턱 바퀴, 5박 가동이라 8박 시작에 running) = c, 턱 부채(신호 없음) = a
    expect([...inWin8(prev, plan)]).toEqual(['clamp', 'jawFan']);
    expect(prev.wheels.jawWheel!.running).toBe(true);
    expect(Object.values(prev.signals).filter((s) => s.actuatorId === 'clamp').map((s) => `${s.type}:${s.sourceId}`)).toEqual(['nail:jawWheel']);
    expect(Object.values(prev.signals).some((s) => s.actuatorId === 'jawFan')).toBe(false);
    const ho = ho8(r);
    expect(ho.ok).toBe(false);
    expect(ho.roleIoU.every((x) => x >= HANDOVER_IOU_MIN)).toBe(true);
    const head = headOf(prev, plan, 8);
    expect(head).toBe('턱: 장치 그림자 q1 IoU 0.13 < 0.80'); // 과제 예시와 같은 값(판정기 재계산)
    expect(ho.reason).toBe(`${head} · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열) — 바퀴 주기·위상·장치 자리 확인`);
    // 예비 부채는 장치 마스크 밖(R-12.6)이므로 예비 부채가 없는 wrongPhase 와 사유가 글자까지 같다
    expect(ho8(runItems('wrongPhase', VARIANTS.wrongPhase).r).reason).toBe(ho.reason);
  });

  it('재현 2 — A 에서 못을 뺌 + 6박 예비 턱 부채: 가동 중인 장치가 없으므로 연결 안 된 두 장치를 모두 짚는다(도구 순)', () => {
    const items = editItems(MAIN_A_ITEMS, [[2, 'maknae']], [[6, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }]]);
    const { plan, r } = runItems('O9-2', items);
    const prev = r.states[7]!;
    expect([...inWin8(prev, plan)]).toEqual(['clamp', 'jawFan']);
    expect(Object.values(prev.signals).some((s) => s.actuatorId === 'clamp' || s.actuatorId === 'jawFan')).toBe(false);
    const ho = ho8(r);
    expect(ho.ok).toBe(false);
    // 장치 마스크가 비어 IoU 0 (R-12.6) — 판정기로도 0
    const head = headOf(prev, plan, 8);
    expect(head).toBe('턱: 장치 그림자 q1 IoU 0.00 < 0.80, 장치 그림자 q3 IoU 0.00 < 0.80');
    expect(ho.reason).toBe(
      `${head} · 턱 창 안 장치: 연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음), 연결 안 된 턱 부채(3레일·1열)(장치로 치지 않음) — 못·캠 연결`,
    );
  });

  it('재현 3 — main-frozen-jaw: 캠이 걸린 턱 바퀴가 5박에 멈춤 → "바퀴가 멈춘 빨래집게" + 바퀴 가동', () => {
    const { plan, r } = runSol('main-frozen-jaw');
    const prev = r.states[7]!;
    expect(prev.wheels.jawWheel!.running).toBe(false);
    expect(Object.values(prev.signals).filter((s) => s.actuatorId === 'clamp').map((s) => `${s.type}:${s.sourceId}`)).toEqual(['cam:jawWheel']);
    const ho = ho8(r);
    expect(ho.ok).toBe(false);
    expect(ho.roleIoU.every((x) => x >= HANDOVER_IOU_MIN)).toBe(true);
    const head = headOf(prev, plan, 8);
    expect(head).toBe('턱: 장치 그림자 q3 IoU 0.14 < 0.80');
    expect(ho.reason).toBe(`${head} · 턱 창 안 장치: 바퀴가 멈춘 빨래집게(2레일·1열) — 바퀴 가동(다음 박부터 효력)`);
  });

  it('순서 규칙 b → a: main-frozen-jaw + 6박 예비 턱 부채 — c 가 없으면 연결 안 된 장치도 남고, 처방은 가동 → 연결 순', () => {
    const items = editItems(VARIANTS.frozenJaw, [], [[6, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }]]);
    const { plan, r } = runItems('O9-ba', items);
    const prev = r.states[7]!;
    expect([...inWin8(prev, plan)]).toEqual(['clamp', 'jawFan']);
    const ho = ho8(r);
    expect(ho.reason).toBe(
      `${headOf(prev, plan, 8)} · 턱 창 안 장치: 바퀴가 멈춘 빨래집게(2레일·1열), 연결 안 된 턱 부채(3레일·1열)(장치로 치지 않음)` +
        ' — 바퀴 가동(다음 박부터 효력) / 못·캠 연결',
    );
  });

  it('순서 규칙 c → b (상태 직접 구성): 가동 중인 집게 + 멈춘 바퀴에 캠이 걸린 턱 부채 → 두 항목·두 처방', () => {
    // wrongPhase 8박 시작 상태에 '꼬리 바퀴(정지)에 캠으로 걸린 턱 부채'를 넣는다 — 엔진 박 해결만 시험(계획 검증 없이)
    const plan = planOf('main', VARIANTS.wrongPhase);
    const prev = structuredClone(simulate(lv, plan, { untilBeat: 7 }).states[7]!);
    prev.actuators.jawFan = { toolId: 'jawFan', cell: { ...CELLS.jawCanon }, p: 0, fixed: false, preinstalled: false, bowStage: 0, installedAtBeat: 6, installedBy: 'maknae' };
    prev.signals.jawCam = { toolId: 'jawCam', type: 'cam', sourceId: 'tailWheel', actuatorId: 'jawFan', spent: false, attachedAtBeat: 6 };
    prev.wheels.tailWheel!.running = false;
    expect(prev.wheels.jawWheel!.running).toBe(true);
    expect([...inWin8(prev, plan)]).toEqual(['clamp', 'jawFan']);
    const ho = stepBeat(lv, prev, actionsForBeat(plan, 8)).report.handovers.find((h) => h.roleId === 'jaw')!;
    expect(ho.ok).toBe(false);
    expect(ho.roleIoU.every((x) => x >= HANDOVER_IOU_MIN)).toBe(true);
    expect(ho.reason).toBe(
      `${headOf(prev, plan, 8)} · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열), 바퀴가 멈춘 턱 부채(3레일·1열)` +
        ' — 바퀴 주기·위상·장치 자리 확인 / 바퀴 가동(다음 박부터 효력)',
    );
  });

  it('교대 성공·역할 소품만 모자란 실패에는 꼬리가 없다(장치 IoU 가 충분하면 안내하지 않음)', () => {
    for (const s of SOLUTIONS) {
      for (const rep of runSol(s.id).r.reports) {
        for (const h of rep.handovers) {
          if (h.ok) expect(h.reason, `${s.id} ${rep.beat}박`).toBeUndefined();
          else if (h.deviceIoU.every((x) => x >= HANDOVER_IOU_MIN)) expect(h.reason, `${s.id} ${rep.beat}박`).not.toContain('창 안 장치');
        }
      }
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('밸런스 관찰(사람 플레이테스트 인계): 최소 펄럭임 엄폐 16 < 정상 날개 노출 18', () => {
  // 팀장 결정: 오차 +4·노출 +10 가중은 원 요구(SPEC)가 정한 값이라 바꾸지 않는다. 이 테스트는 관찰을 고정해,
  // 규칙·수치가 바뀌어 대소가 뒤집히면 알린다. '두 박만 펄럭여 가리는 편이 한 번 들키는 것보다 2 싸다'는 사람 플레이테스트로 넘긴다.
  const A = runSol('main-A').r;
  const normal = runItems('exit2425', EXIT2425_ITEMS).r;
  const flap = runItems('miniflap', MINIFLAP_ITEMS);
  const errBeats = (r: SimResult) => r.reports.filter((x) => x.errorAdded > 0).map((x) => x.beat);
  const expBeats = (r: SimResult) => r.reports.filter((x) => x.exposureAdded > 0).map((x) => x.beat);

  it('계획에서 셈: 21박 주기 2 조정은 22박부터, 25박 되돌림은 26박부터 효력 → 정상보다 더 발화하는 박 = 날개 빈 박 24·25', () => {
    // 쌍못 pins [0,1]: 주기 2·위상 0 이면 매 박, 주기 4·위상 2 면 n ≡ 2,3 (mod 4) = 날개 필수 박에만
    const extra = range(22, 25).filter((n) => nailFires(lv, 'wingNail', 2, 0, n) && !nailFires(lv, 'wingNail', 4, 2, n));
    expect(extra).toEqual([24, 25]);
    for (const n of extra) expect(isRequiredBeat(lv, 'wing', n), `${n}박`).toBe(false);
    // 토글 두 번 더 → 26박부터 위상이 정상과 같다(날개 자세가 A 와 같음)
    expect(extra.length % 2).toBe(0);
    for (const n of range(26, 43)) expect(flap.r.states[n]!.actuators.wingArm!.p, `${n}박 끝`).toBe(A.states[n]!.actuators.wingArm!.p);
  });

  it('정상 날개로 24·25박 퇴장: 24박 둘째 노출 +10 한 번 → 의심 18 = A 의 8 + 10', () => {
    expect(normal.outcome.success).toBe(true);
    expect(errBeats(normal)).toEqual(errBeats(A)); // 5·7박(꼬리 조립 중 필수 큐)만
    expect(expBeats(normal)).toEqual([24]);
    expect(normal.reports[23]!.exposedActors).toEqual(['dul']);
    expect(normal.outcome.suspicionFinal).toBe(A.outcome.suspicionFinal + SUSPICION_EXPOSURE);
    expect(normal.outcome.suspicionFinal).toBe(18);
  });

  it('최소 펄럭임: 24·25박 날개 걸쇠 유지 실패(잠금 전, +4 만) × 2, 노출 0 → 의심 16 = 8 + 4 × 2 < 18', () => {
    const { plan, r } = flap;
    expect(r.outcome.success).toBe(true);
    expect(r.outcome.failures).toEqual([]);
    expect(expBeats(r)).toEqual([]);
    expect(r.reports[23]!.maxExposure).toBeLessThanOrEqual(0.1); // 24박: 올라간 날개가 통로의 둘째를 가림
    expect(errBeats(r)).toEqual([...errBeats(A), 24, 25]);
    for (const n of [24, 25]) {
      const want = holdOracle(lv, plan, r, n).find((h) => h.roleId === 'wing')!;
      expect(want, `${n}박`).toMatchObject({ ok: false, moved: true });
      expect(holdOf(r.reports[n - 1]!, 'wing'), `${n}박`).toMatchObject({ ok: false, moved: true, ious: want.ious });
      expect(r.reports[n - 1]!.failures, `${n}박`).toEqual([]); // 잠금(43박) 전 → POST_EXIT_CUE 아님
    }
    expect(r.outcome.suspicionFinal).toBe(A.outcome.suspicionFinal + SUSPICION_ERROR * 2);
    expect(r.outcome.suspicionFinal).toBe(16);
    expect(r.outcome.suspicionFinal).toBeLessThan(normal.outcome.suspicionFinal);
    // 펄럭임을 오래 끄는 저장 대조군(main-flap-wing, 12박)은 56 으로 비싸다 — 차이는 '펄럭인 날개 빈 박 수'
    expect(runSol('main-flap-wing').r.outcome.suspicionFinal).toBe(A.outcome.suspicionFinal + SUSPICION_ERROR * 12);
  });
});
