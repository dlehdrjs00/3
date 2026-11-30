/**
 * 6단계 계약 고정 (엔진·콘텐츠 담당)
 *  - D1(O-9 반례 T1): 교대 실패 꼬리(engine stuckDeviceHint)의 a(연결 안 된 장치) 생략 규칙에 예외 —
 *    교대의 장치 IoU(연결 장치 합집합, R-12.6)가 **모든** 지정 서브포즈에서 0.05 미만이면 c 가 있어도 a 를 c·b 뒤에 붙이고,
 *    처방도 종류 순서대로 중복 없이(… — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결). 하나라도 0.05 이상이면 지금처럼 a 생략.
 *  - D2(O-12 지목 반례): 잠금 뒤 걸쇠 유지 실패·moved=false 문구
 *    '— {부위} 장치가 직전 자세와 다른 자세로 멈춰 있음: 바퀴 정지·재가동·주기 변경이나 장치 옮기기로 필수 박 동작·자세가 어긋났는지 확인하세요'.
 *    지목(UX diagnose)이 쓸 재현 계획·첫 실패·F(교대 뒤 그 역할 부위 큐 첫 실패 박)·기대 지목 박은 tests/fixtures/o12Plans.ts.
 *  - D3(O-13 Space 함정): '한 박' 단축키는 N(Space 는 버튼 밖에서만). 레벨 안내 문구(콘텐츠)는 Space 를 '한 박' 키로 안내하지 않고
 *    리허설 1 r1-beat1 은 「… 아래 ‘▶ 한 박’ 버튼(키보드 N)을 눌러 1박을 진행하고 …」.
 *
 * 기대값의 근거: 엔진 출력을 베끼지 않는다. 장치 IoU 는 tests/fixtures/holdOracle.ts 독립 판정기(공개 API)로 다시 재고,
 * 박 번호는 계획과 규칙(R-4.4 꼬리 홀수 박, R-5.9 다음 박부터 효력, R-6.2·R-6.3 못 발화, R-12.1 옮기기는 박 끝 적용)에서 셈하며,
 * 문구는 계약 문장을 조립한다.
 */
import { describe, expect, it } from 'vitest';
import {
  HANDOVER_IOU_MIN,
  actionsForBeat,
  devicesInWindow,
  isRequiredBeat,
  planIssues,
  sceneAt,
  simulate,
  stepBeat,
  type Action,
  type LevelData,
  type Plan,
  type SimResult,
  type SimState,
  type Subpose,
} from '../src/core/index';
import { LEVELS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, VARIANTS, editItems, planOf, type Item } from '../src/levels/solutions';
import { CELLS } from '../src/levels/stage';
import { deviceIoUOracle, signalTargets } from './fixtures/holdOracle';
import { T1_ITEMS, T1_TAIL, smallClampSpareFanItems } from './fixtures/o9Plans';
import { M3_TARGETS, O12_CASES, o12Plan, stuckHoldMessage, type O12Case, type PointerAction } from './fixtures/o12Plans';

const lv = getLevel('main');
/** 계약 값(팀장 결정 D1) — 엔진 상수를 읽지 않고 문장 그대로 */
const NEAR_ZERO = 0.05;

const cache = new Map<string, { plan: Plan; r: SimResult }>();
function run(key: string, plan: Plan): { plan: Plan; r: SimResult } {
  let v = cache.get(key);
  if (!v) cache.set(key, (v = { plan, r: simulate(getLevel(plan.levelId), plan) }));
  return v;
}
const runItems = (key: string, items: Item[]) => run(key, planOf('main', items));

/** 바퀴 (주기, 위상)·못 pins 로 박 n 에 못이 발화하는가 (R-6.2·R-6.3) */
function nailFires(level: LevelData, nailId: string, period: number, phase: number, n: number): boolean {
  const tool = level.tools.find((t) => t.id === nailId)!;
  const pins = (tool as { pins: number[] }).pins.map((p) => p % period);
  return pins.includes((n + phase) % period);
}

// ─────────────────────────────────────────────────────────────────────────────

describe('D1 교대 실패 꼬리: 연결 장치 IoU 가 모든 지정 서브포즈에서 0.05 미만이면 c 가 있어도 a(연결 안 된 장치)를 붙인다', () => {
  const jaw = lv.roles.find((x) => x.id === 'jaw')!;
  const Q = jaw.designatedSubposes as Subpose[];
  /** 지정 서브포즈별 장치 마스크 IoU — 독립 판정기(신호 걸린 비고정 작동기만, R-12.6) */
  const devOracle = (prev: SimState, plan: Plan, n: number) =>
    Q.map((q) => deviceIoUOracle(lv, sceneAt(lv, prev, actionsForBeat(plan, n), n, q), 'jaw', signalTargets(prev)));
  /** 꼬리 앞부분(기존 형식): IoU < 0.80 인 지정 서브포즈마다 '장치 그림자 q{q} IoU {x} < 0.80' */
  const headOf = (dev: number[]) =>
    `턱: ${dev
      .map((v, i) => (v >= HANDOVER_IOU_MIN ? '' : `장치 그림자 q${Q[i]} IoU ${v.toFixed(2)} < ${HANDOVER_IOU_MIN.toFixed(2)}`))
      .filter(Boolean)
      .join(', ')}`;
  const inWin = (prev: SimState, plan: Plan, n: number) =>
    new Set(Q.flatMap((q) => devicesInWindow(lv, sceneAt(lv, prev, actionsForBeat(plan, n), n, q), 'jaw')));
  const jawHo = (rep: { handovers: Array<{ roleId: string }> }) => rep.handovers.find((h) => h.roleId === 'jaw') as SimResult['reports'][number]['handovers'][number];
  const sigsOf = (prev: SimState, id: string) =>
    Object.values(prev.signals)
      .filter((s) => s.actuatorId === id)
      .map((s) => `${s.type}:${s.sourceId}`);

  it('T1 재현: 못을 엉뚱한 자리의 턱 부채에 — 장치 IoU 0.00/0.00 → "가동 중인 턱 부채, 연결 안 된 빨래집게" + 두 처방', () => {
    const { plan, r } = runItems('T1', T1_ITEMS);
    // 8박까지 거부되는 행동 없음(그 뒤 거부 — 11박 STILL_BOUND 등 — 는 교대 실패의 결과)
    expect(planIssues(lv, plan).filter((i) => i.beat <= 8)).toEqual([]);
    const prev = r.states[7]!;
    // 창 안 장치 둘: 턱 부채(못 → 턱 바퀴, 6박 가동 → 7박부터 running) = c, 빨래집게(신호 없음) = a
    expect(inWin(prev, plan, 8)).toEqual(new Set(['clamp', 'jawFan']));
    expect(prev.wheels.jawWheel!.running).toBe(true);
    expect(sigsOf(prev, 'jawFan')).toEqual(['nail:jawWheel']);
    expect(sigsOf(prev, 'clamp')).toEqual([]);
    // 판정기: 장치 마스크 = 2레일·2열 턱 부채뿐 → 턱 창 목표와 겹치지 않음(두 지정 서브포즈 모두 0.05 미만)
    const dev = devOracle(prev, plan, 8);
    expect(dev.every((x) => x < NEAR_ZERO)).toBe(true);
    const ho = jawHo(r.reports[7]!);
    expect(ho.ok).toBe(false);
    expect(ho.deviceIoU).toEqual(dev);
    expect(ho.roleIoU.every((x) => x >= HANDOVER_IOU_MIN)).toBe(true);
    const head = headOf(dev);
    expect(head).toBe('턱: 장치 그림자 q1 IoU 0.00 < 0.80, 장치 그림자 q3 IoU 0.00 < 0.80');
    // 사유 전문 = 앞부분 + 계약 꼬리(항목 c → a, 처방 c → a 중복 없이)
    expect(ho.reason).toBe(
      '턱: 장치 그림자 q1 IoU 0.00 < 0.80, 장치 그림자 q3 IoU 0.00 < 0.80 · 턱 창 안 장치: 가동 중인 턱 부채(2레일·2열), ' +
        '연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결',
    );
    expect(ho.reason).toBe(`${head}${T1_TAIL}`);
  });

  it('O-9 원 사례 불변: wrongPhase + 6박 예비 턱 부채 — 장치 IoU q1 0.13(≥ 0.05) → a 생략, 가동 중인 빨래집게만', () => {
    const items = editItems(VARIANTS.wrongPhase, [], [[6, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }]]);
    const { plan, r } = runItems('O9-1', items);
    const prev = r.states[7]!;
    expect(inWin(prev, plan, 8)).toEqual(new Set(['clamp', 'jawFan']));
    expect(sigsOf(prev, 'jawFan')).toEqual([]); // 예비 부채는 연결 안 됨(a 후보)
    const dev = devOracle(prev, plan, 8);
    expect(dev.map((x) => x.toFixed(2))).toEqual(['0.13', '0.94']);
    expect(dev.some((x) => x >= NEAR_ZERO)).toBe(true);
    const ho = jawHo(r.reports[7]!);
    expect(ho.reason).toBe('턱: 장치 그림자 q1 IoU 0.13 < 0.80 · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열) — 바퀴 주기·위상·장치 자리 확인');
    expect(ho.reason).not.toContain('연결 안 된');
  });

  it('경계(계획): 두 지정 서브포즈 모두 0.80 미만이어도 최솟값이 0.05 이상이면 a 생략 — 3레일·1열 집게(위상 1) + 예비 턱 부채', () => {
    const { plan, r } = runItems('O9-small', smallClampSpareFanItems(1));
    expect(planIssues(lv, plan).filter((i) => i.beat <= 8)).toEqual([]);
    const prev = r.states[7]!;
    expect(inWin(prev, plan, 8)).toEqual(new Set(['clamp', 'jawFan']));
    expect(sigsOf(prev, 'clamp')).toEqual(['nail:jawWheel']);
    expect(sigsOf(prev, 'jawFan')).toEqual([]);
    // 위상 1: c = (8 + 1) mod 4 = 1 ∉ pins {0} → 8박에 집게가 하품하지 않음
    expect(nailFires(lv, 'jawNail', 4, 1, 8)).toBe(false);
    const dev = devOracle(prev, plan, 8);
    expect(dev.every((x) => x < HANDOVER_IOU_MIN)).toBe(true); // 둘 다 교대 기준 미달
    expect(Math.min(...dev)).toBeGreaterThanOrEqual(NEAR_ZERO); // 그러나 '거의 안 겹침'은 아님
    const ho = jawHo(r.reports[7]!);
    expect(ho.reason).toBe(`${headOf(dev)} · 턱 창 안 장치: 가동 중인 빨래집게(3레일·1열) — 바퀴 주기·위상·장치 자리 확인`);
  });

  it('경계(상태 직접 구성): 같은 자리 턱 부채가 위상 1 이면 q1 0.20·q3 0.00(하나라도 0.05 이상) → a 생략, 위상 0 이면 0.00·0.00 → a 붙임', () => {
    // A 의 8박 시작 상태에서 못을 1레일·3열 턱 부채로 옮겨 건다 — 엔진 박 해결만 시험(계획 검증 없이). 빨래집게(2레일·1열)는 신호 없음.
    const plan = planOf('main', MAIN_A_ITEMS);
    const base = simulate(lv, plan, { untilBeat: 7 }).states[7]!;
    const build = (phase: number): SimState => {
      const prev = structuredClone(base);
      prev.actuators.jawFan = { toolId: 'jawFan', cell: { r: 0, c: 2 }, p: 0, fixed: false, preinstalled: false, bowStage: 0, installedAtBeat: 6, installedBy: 'maknae' };
      prev.signals.jawNail!.actuatorId = 'jawFan';
      prev.wheels.jawWheel!.phase = phase;
      return prev;
    };
    const tail = ' · 턱 창 안 장치: 가동 중인 턱 부채(1레일·3열)';
    const cases: Array<{ phase: number; dev: string[]; reasonTail: string }> = [
      // 위상 1: 8박 못 발화 없음(c = 1) → 부채가 닫힌 채 — q1(입 벌림 목표)과는 일부 겹치고 q3(닫힘 목표)와는 안 겹침
      { phase: 1, dev: ['0.20', '0.00'], reasonTail: `${tail} — 바퀴 주기·위상·장치 자리 확인` },
      // 위상 0: 8박 못 발화(c = 0) → 부채가 하품 — 1레일·3열 그림자는 두 서브포즈 모두 목표와 안 겹침
      { phase: 0, dev: ['0.00', '0.00'], reasonTail: `${tail}, 연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결` },
    ];
    for (const c of cases) {
      const prev = build(c.phase);
      expect(nailFires(lv, 'jawNail', 4, c.phase, 8), `위상 ${c.phase}`).toBe(c.phase === 0);
      expect(inWin(prev, plan, 8), `위상 ${c.phase}`).toEqual(new Set(['clamp', 'jawFan']));
      const dev = devOracle(prev, plan, 8);
      expect(dev.map((x) => x.toFixed(2)), `위상 ${c.phase}`).toEqual(c.dev);
      const ho = jawHo(stepBeat(lv, prev, actionsForBeat(plan, 8)).report);
      expect(ho.ok).toBe(false);
      expect(ho.roleIoU.every((x) => x >= HANDOVER_IOU_MIN)).toBe(true);
      expect(ho.reason, `위상 ${c.phase}`).toBe(`${headOf(dev)}${c.reasonTail}`);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────

/** 그 역할 장치(교대 때 장치 마스크에 든 연결 장치·그 신호·동력 바퀴)를 건드리는 계획 항목인가 */
function touchesRoleDevice(a: Action, d: O12Case['roleDevices']): boolean {
  switch (a.type) {
    case 'tune':
    case 'start':
    case 'stop':
      return d.wheels.includes(a.wheel);
    case 'shift':
      return d.actuators.includes(a.actuator);
    case 'install':
      return d.actuators.includes(a.tool);
    case 'attach':
      return d.actuators.includes(a.actuator) || d.signals.includes(a.tool);
    default:
      return false;
  }
}

describe('D2 잠금 뒤 "멈춘 채 틀린 자세" 재현 고정물(tests/fixtures/o12Plans.ts): 첫 실패·F·지목 근거', () => {
  const tailRole = lv.roles.find((x) => x.id === 'tail')!;
  const tailName = lv.parts.find((p) => p.id === tailRole.partId)!.name;

  it('고정물 목록: O-12 원 재현·M1·M2·M3(세 칸) 여섯 계획, 모두 꼬리·둘째·교대 19박', () => {
    expect(O12_CASES.map((c) => c.id)).toEqual(['O12', 'M1', 'M2', 'M3a', 'M3b', 'M3c']);
    expect(tailName).toBe('꼬리');
    // 19박은 꼬리 필수 박(홀수)이라 교대가 가능하다(R-4.4)
    expect(isRequiredBeat(lv, 'tail', 19)).toBe(true);
    expect(Object.values(M3_TARGETS)).not.toContainEqual(CELLS.tailArm);
  });

  for (const c of O12_CASES) {
    describe(`${c.id} — ${c.title}`, () => {
      const plan = o12Plan(c);
      const get = () => run(`o12-${c.id}`, plan).r;

      it('계획에 거부되는 행동이 없고, 19박 꼬리 교대 성공·장치 마스크에 든 연결 장치 = 꼬리 회전팔(꼬리 못 ← 꼬리 바퀴)', () => {
        expect(planIssues(lv, plan)).toEqual([]);
        const r = get();
        const hos = r.reports.flatMap((rep) => rep.handovers.filter((h) => h.roleId === c.roleId).map((h) => ({ beat: rep.beat, ok: h.ok, actorId: h.actorId })));
        expect(hos).toEqual([{ beat: c.handoverBeat, ok: true, actorId: c.actorId }]);
        // 교대 박 시작 상태: 꼬리 창에 닿은 장치 중 신호가 걸린 것 = 장치 마스크에 든 연결 장치(R-12.6)
        const prev = r.states[c.handoverBeat - 1]!;
        const Q = tailRole.designatedSubposes as Subpose[];
        const win = new Set(Q.flatMap((q) => devicesInWindow(lv, sceneAt(lv, prev, actionsForBeat(plan, c.handoverBeat), c.handoverBeat, q), 'tail')));
        const linked = signalTargets(prev);
        expect([...win].filter((id) => linked.has(id))).toEqual(c.roleDevices.actuators);
        const sigs = Object.entries(prev.signals).filter(([, s]) => c.roleDevices.actuators.includes(s.actuatorId));
        expect(sigs.map(([id]) => id)).toEqual(c.roleDevices.signals);
        expect([...new Set(sigs.map(([, s]) => s.sourceId))]).toEqual(c.roleDevices.wheels);
      });

      it(`첫 실패 = ${c.firstFailure.beat}박 POST_EXIT_CUE(꼬리 걸쇠 유지, moved=false), 문구 = 새 계약 문장`, () => {
        const r = get();
        // 맏이 43박 퇴장 → 잠금 43박, 44박은 꼬리 빈 박(짝수)
        expect(r.outcome.lastExitBeat).toBe(43);
        expect(isRequiredBeat(lv, 'tail', c.firstFailure.beat)).toBe(false);
        const f = r.outcome.failures[0]!;
        expect({ beat: f.beat, reason: f.reason, roleId: f.roleId }).toEqual({ beat: c.firstFailure.beat, reason: c.firstFailure.reason, roleId: c.firstFailure.roleId });
        const hold = r.reports[f.beat - 1]!.cueChecks.find((x) => x.roleId === c.roleId && x.kind === 'hold')!;
        expect({ kind: hold.kind, ok: hold.ok, moved: hold.moved }).toEqual({ kind: c.firstFailure.kind, ok: false, moved: c.firstFailure.moved });
        expect(f.message).toBe(stuckHoldMessage(f.beat, tailName));
        expect(f.message).toContain('장치 옮기기');
      });

      it(`F(교대 뒤 꼬리 부위 큐 첫 실패) = ${c.firstRoleCueFail.beat}박 ${c.firstRoleCueFail.kind} — 그 전 박은 모두 통과`, () => {
        const r = get();
        const failsAfter = r.reports
          .filter((rep) => rep.beat > c.handoverBeat)
          .flatMap((rep) => rep.cueChecks.filter((x) => x.roleId === c.roleId && !x.ok).map((x) => ({ beat: rep.beat, kind: x.kind })));
        expect(failsAfter[0]).toEqual(c.firstRoleCueFail);
        // 교대 박 다음부터 F 직전까지 꼬리 필수 박은 기록이 있고 모두 통과
        for (let n = c.handoverBeat + 1; n < c.firstRoleCueFail.beat; n++) {
          const tc = r.reports[n - 1]!.cueChecks.filter((x) => x.roleId === c.roleId);
          if (isRequiredBeat(lv, 'tail', n)) expect(tc.map((x) => x.kind), `${n}박`).toEqual(['required']);
          expect(tc.every((x) => x.ok), `${n}박`).toBe(true);
        }
        expect(isRequiredBeat(lv, 'tail', c.firstRoleCueFail.beat)).toBe(c.firstRoleCueFail.kind === 'required');
      });

      it('F 의 손 셈 근거(규칙)와 엔진 상태가 맞다', () => {
        const r = get();
        const F = c.firstRoleCueFail.beat;
        const st = (n: number) => r.states[n]!; // n 박 끝 = n+1 박 시작
        if (c.id === 'O12') {
          // 30박 정지 → 31박 시작에 멈춤(R-5.9). 주기 2·위상 0 이면 31박에 꼬리 못이 발화했어야 함
          expect(F).toBe(31);
          expect(st(29).wheels.tailWheel!.running).toBe(true);
          expect(st(30).wheels.tailWheel!.running).toBe(false);
          expect(nailFires(lv, 'tailNail', 2, 0, 31)).toBe(true);
          expect(st(31).actuators.tailArm!.p).toBe(st(30).actuators.tailArm!.p); // 31박에 토글하지 못함
        } else if (c.id === 'M1' || c.id === 'M2') {
          // 24박 조정 → 25박부터 주기 4·위상 0: 25박 발화, 27박(필수 박) 발화 없음
          expect(F).toBe(27);
          expect([st(23).wheels.tailWheel!.period, st(24).wheels.tailWheel!.period]).toEqual([2, 4]);
          expect(st(24).wheels.tailWheel!.phase).toBe(0);
          expect(nailFires(lv, 'tailNail', 4, 0, 25)).toBe(true);
          expect(nailFires(lv, 'tailNail', 4, 0, 27)).toBe(false);
          expect(st(27).actuators.tailArm!.p).toBe(st(26).actuators.tailArm!.p);
        } else {
          // 22박 옮기기는 박 끝 적용 → 23박(필수 박)부터 다른 칸에서 토글
          expect(F).toBe(23);
          const to = M3_TARGETS[c.id.slice(2) as 'a' | 'b' | 'c'];
          expect(st(21).actuators.tailArm!.cell).toEqual(CELLS.tailArm);
          expect(st(22).actuators.tailArm!.cell).toEqual(to);
          expect(r.reports[21]!.cueChecks.some((x) => x.roleId === 'tail')).toBe(false); // 22박: 빈 박, 움직임 없음 → 검사 없음
        }
      });

      it(`지목 근거: F 이전 꼬리 장치 행동 = 고정물 목록, 그 마지막 박 = 기대 첫 지목 ${c.expected.first.join('·')}박`, () => {
        const F = c.firstRoleCueFail.beat;
        const acts: PointerAction[] = plan.entries
          .filter((e) => e.beat < F && touchesRoleDevice(e.action, c.roleDevices))
          .map((e) => ({ beat: e.beat, actor: e.actor, type: e.action.type }))
          .sort((a, b) => a.beat - b.beat);
        expect(acts).toEqual(c.deviceActionsBeforeF);
        const last = Math.max(...acts.map((a) => a.beat));
        expect(acts.filter((a) => a.beat === last).map((a) => a.beat)).toEqual(c.expected.first);
        for (const b of c.expected.notFirst) expect(c.expected.first, `${b}박`).not.toContain(b);
        // 어디에도 지목되면 안 되는 박은 F 이후의 행동(지목 기준 밖)
        for (const b of c.expected.notPointed) {
          expect(b, `${b}박`).toBeGreaterThanOrEqual(F);
          expect(plan.entries.some((e) => e.beat === b && touchesRoleDevice(e.action, c.roleDevices)), `${b}박`).toBe(true);
        }
        // 함께 기대하는 박(O-12 의 32박 재가동)은 첫 지목 행동과 짝인 계획 항목
        for (const b of c.expected.companion) {
          expect(plan.entries.some((e) => e.beat === b && touchesRoleDevice(e.action, c.roleDevices)), `${b}박`).toBe(true);
        }
      });
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────────

describe('D3 안내 문구: "한 박" 키는 N — 레벨 안내·브리핑에 Space 안내 없음', () => {
  it('리허설 1 r1-beat1 = 팀장 결정 문장 그대로', () => {
    const step = (getLevel('rehearsal1').tutorial ?? []).find((s) => s.id === 'r1-beat1')!;
    expect(step.text).toBe(
      '1박은 빈 박(○) — 손이 자유로운 박이에요. 아래 ‘▶ 한 박’ 버튼(키보드 N)을 눌러 1박을 진행하고, 스크린에서 커진 집게 그림자를 보세요.',
    );
    expect(step.focus).toBe('controls');
    expect(step.until).toEqual({ kind: 'beat', beat: 1 });
  });

  it('모든 레벨의 튜토리얼·브리핑 문장에 Space(스페이스) 안내가 없다', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(3);
    for (const level of LEVELS) {
      const texts = [...(level.briefing ?? []), ...(level.tutorial ?? []).map((s) => s.text)];
      for (const t of texts) expect(t, `${level.id}: ${t}`).not.toMatch(/space|스페이스/i);
    }
  });
});
