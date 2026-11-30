import { describe, expect, it } from 'vitest';
import { actionsForBeat, simulate, validateAction, type Action, type LevelData, type Plan } from '../src/core/index';
import { resolveBeat } from '../src/core/resolve';
import { makeMiniLevel, makeMiniLevelB, miniPlan, MINI_ITEMS } from './fixtures/miniLevel';

type Item = [number, string, Action];

function setup(lv: LevelData, items: Item[], until: number) {
  const plan: Plan = miniPlan(items);
  const res = simulate(lv, plan, { untilBeat: until, judge: false });
  const rb = (n: number) => resolveBeat(lv, res.states[n - 1]!, actionsForBeat(plan, n));
  return { res, rb, plan };
}

const clampBase = (phaseItem: Item | null, startBeat = 5): Item[] => {
  const it: Item[] = [
    [1, 'a', { type: 'install', tool: 'clamp', cell: { r: 0, c: 5 } }],
    [2, 'a', { type: 'attach', tool: 'nail', source: 'w1', actuator: 'clamp' }],
    [startBeat, 'a', { type: 'start', wheel: 'w1' }],
  ];
  if (phaseItem) it.push(phaseItem);
  return it;
};

describe('못 신호 (R-6.2, R-6.3)', () => {
  for (const phase of [0, 1, 2, 3]) {
    it(`주기 4·위상 ${phase}: (n+phase) mod 4 ∈ pins[0] 인 박에만 발화`, () => {
      const lv = makeMiniLevel();
      const { rb } = setup(lv, clampBase([3, 'a', { type: 'tune', wheel: 'w1', period: 4, phase }]), 24);
      const fired: number[] = [];
      for (let n = 2; n <= 24; n++) {
        const r = rb(n);
        if (r.fired.includes('nail')) {
          fired.push(n);
          expect(r.actuatorP.clamp).toEqual([0.5, 1, 0.5, 0]); // snap
        } else if (r.actuatorP.clamp) {
          expect(r.actuatorP.clamp).toEqual([0, 0, 0, 0]); // 걸쇠 유지
        }
      }
      const expected: number[] = [];
      for (let n = 6; n <= 24; n++) if ((n + phase) % 4 === 0) expected.push(n);
      expect(fired).toEqual(expected);
    });
  }

  it('동력 없는 연결선은 움직이지 않는다 (가동하지 않은 바퀴)', () => {
    const lv = makeMiniLevel();
    const items: Item[] = [
      [1, 'a', { type: 'install', tool: 'clamp', cell: { r: 0, c: 5 } }],
      [2, 'a', { type: 'attach', tool: 'nail', source: 'w1', actuator: 'clamp' }],
      [3, 'a', { type: 'tune', wheel: 'w1', period: 4, phase: 0 }],
    ];
    const { rb } = setup(lv, items, 30);
    for (let n = 3; n <= 30; n++) {
      expect(rb(n).fired).toEqual([]);
      expect(rb(n).actuatorP.clamp).toEqual([0, 0, 0, 0]);
    }
  });

  it('start 는 다음 박부터 효력: 가동 박 자체에는 카운터가 맞아도 발화하지 않음', () => {
    const lv = makeMiniLevel();
    // 위상 3 → (5+3) mod 4 = 0 이지만 5박에 가동하므로 5박엔 무동작, 9박에 첫 발화
    const { rb } = setup(lv, clampBase([3, 'a', { type: 'tune', wheel: 'w1', period: 4, phase: 3 }]), 12);
    expect(rb(5).fired).toEqual([]);
    expect(rb(6).fired).toEqual([]);
    expect(rb(9).fired).toEqual(['nail']);
  });

  it('tune 은 다음 박부터 효력', () => {
    const lv = makeMiniLevel(); // w1 초기 위상 1
    const noTune = setup(lv, clampBase(null, 3), 12);
    // 3박 가동 → 4박부터, (n+1) mod 4 = 0 → 7, 11
    expect([6, 7, 8].filter((n) => noTune.rb(n).fired.length > 0)).toEqual([7]);
    const tuned = setup(lv, clampBase([6, 'a', { type: 'tune', wheel: 'w1', period: 4, phase: 0 }], 3), 12);
    // 6박 조정: 6박은 옛 위상, 7박부터 새 위상(0) → 8박 발화
    expect([6, 7, 8].filter((n) => tuned.rb(n).fired.length > 0)).toEqual([8]);
  });

  it('정지: 다음 박부터 신호 없음', () => {
    const lv = makeMiniLevel();
    const items = clampBase([3, 'a', { type: 'tune', wheel: 'w1', period: 4, phase: 0 }]);
    items.push([10, 'a', { type: 'stop', wheel: 'w1' }]);
    const { rb, res } = setup(lv, items, 20);
    expect(rb(8).fired).toEqual(['nail']);
    expect(res.states[10]!.wheels.w1!.running).toBe(false);
    expect(rb(12).fired).toEqual([]);
    expect(rb(16).fired).toEqual([]);
  });
});

describe('캠 (R-6.3, R-6.4)', () => {
  function camLevel(): LevelData {
    const lv = makeMiniLevelB();
    const cam = lv.tools.find((t) => t.id === 'cam')!;
    if (cam.type === 'cam') {
      cam.profile = [
        [0.5, 1, 0.5, 0],
        [0.1, 0.1, 0.1, 0.1],
        [0.2, 0.2, 0.2, 0.2],
        [0.3, 0.3, 0.3, 0.4],
      ];
    }
    return lv;
  }
  const items: Item[] = [
    [1, 'a', { type: 'install', tool: 'fan', cell: { r: 0, c: 5 } }],
    [2, 'a', { type: 'attach', tool: 'cam', source: 'w1', actuator: 'fan' }],
    [3, 'a', { type: 'tune', wheel: 'w1', period: 4, phase: 0 }],
    [5, 'a', { type: 'start', wheel: 'w1' }],
    [10, 'a', { type: 'stop', wheel: 'w1' }],
  ];

  it('가동 중이면 p(q) = profile[c][q], c = (n+phase) mod period', () => {
    const lv = camLevel();
    const { rb } = setup(lv, items, 14);
    expect(rb(5).actuatorP.fan).toEqual([0, 0, 0, 0]); // 아직 정지
    expect(rb(6).actuatorP.fan).toEqual([0.2, 0.2, 0.2, 0.2]);
    expect(rb(7).actuatorP.fan).toEqual([0.3, 0.3, 0.3, 0.4]);
    expect(rb(8).actuatorP.fan).toEqual([0.5, 1, 0.5, 0]);
    expect(rb(9).actuatorP.fan).toEqual([0.1, 0.1, 0.1, 0.1]);
    expect(rb(8).camDriven).toEqual(['cam']);
  });

  it('바퀴가 멈추면 캠 구동 작동기는 직전 자세 유지', () => {
    const lv = camLevel();
    const { rb, res } = setup(lv, items, 14);
    expect(res.states[10]!.actuators.fan!.p).toBe(0.2); // 10박: c=2
    for (const n of [11, 12, 13, 14]) expect(rb(n).actuatorP.fan).toEqual([0.2, 0.2, 0.2, 0.2]);
  });

  it('캠 주기 ≠ 바퀴 주기 → CAM_PERIOD_MISMATCH (연결·조정 모두)', () => {
    const lv = camLevel();
    const { res } = setup(lv, items.slice(0, 2), 2);
    // 캠이 연결된 w1 을 주기 2 로 조정 → 거부
    const r1 = validateAction(lv, res.states[2]!, 'a', { type: 'tune', wheel: 'w1', period: 2, phase: 0 }, 3);
    expect(r1.reason).toBe('CAM_PERIOD_MISMATCH');
    // 주기 2 바퀴(w2)에 주기 4 캠 연결 → 거부
    const s = structuredClone(res.states[1]!);
    s.actors.a!.cell = { r: 1, c: 1 };
    const r2 = validateAction(lv, s, 'a', { type: 'attach', tool: 'cam', source: 'w2', actuator: 'fan' }, 2);
    expect(r2.reason).toBe('CAM_PERIOD_MISMATCH');
  });
});

describe('래치 (R-6.3): 한 번만 발화', () => {
  it('기계식 큐: 큐 박에 한 번 발화 후 spent', () => {
    const lv = makeMiniLevel();
    const { rb, res } = setup(lv, MINI_ITEMS, 40);
    const fired: number[] = [];
    for (let n = 9; n <= 40; n++) if (rb(n).fired.includes('latch')) fired.push(n);
    expect(fired).toEqual([36]);
    expect(res.states[35]!.signals.latch!.spent).toBe(false);
    expect(res.states[36]!.signals.latch!.spent).toBe(true);
    // bow2: 36박 숙임, 37박 자동 복귀
    expect(rb(36).actuatorP.hinge).toEqual([0.25, 0.5, 0.75, 1]);
    expect(rb(37).actuatorP.hinge).toEqual([0.75, 0.5, 0.25, 0]);
    expect(rb(38).actuatorP.hinge).toEqual([0, 0, 0, 0]);
  });

  it('큐 박이 둘이어도 래치는 첫 박에만', () => {
    const lv = makeMiniLevel();
    lv.cues[0]!.beats = [20, 36];
    const { rb } = setup(lv, MINI_ITEMS, 40);
    const fired: number[] = [];
    for (let n = 9; n <= 40; n++) if (rb(n).fired.includes('latch')) fired.push(n);
    expect(fired).toEqual([20]);
  });

  it('바퀴에 건 래치: 가동 중이고 c == 0 인 첫 박에 한 번', () => {
    const lv = makeMiniLevel();
    const items = MINI_ITEMS.filter(([b, a]) => !(b === 8 && a === 'c'));
    items.push([8, 'c', { type: 'attach', tool: 'latch', source: 'w3', actuator: 'hinge' }]);
    const { rb } = setup(lv, items, 30);
    const fired: number[] = [];
    for (let n = 9; n <= 30; n++) if (rb(n).fired.includes('latch')) fired.push(n);
    expect(fired).toEqual([12]); // w3: 주기 4, 위상 0 → c=0 은 4의 배수 박, 연결은 9박부터 효력
  });

  it('bow2 진행 중 재발화는 무시', () => {
    const lv = makeMiniLevel();
    lv.tools.push({ id: 'nailH', type: 'nail', name: '머리 못', pins: [0, 1] });
    lv.wheels.push({ id: 'w4', name: '머리 바퀴', cell: { r: 2, c: 3 }, period: 4, phase: 0, allowedPeriods: [4], running: true });
    lv.preinstalledSignals.push({ toolId: 'nailH', sourceId: 'w4', actuatorId: 'hinge' });
    const { rb } = setup(lv, [], 10);
    // 4박(c=0) 발화 → bow2 1단계, 5박(c=1)도 발화하지만 2단계 진행 중이라 무시하고 복귀
    expect(rb(4).actuatorP.hinge).toEqual([0.25, 0.5, 0.75, 1]);
    expect(rb(5).actuatorP.hinge).toEqual([0.75, 0.5, 0.25, 0]);
    expect(rb(6).actuatorP.hinge).toEqual([0, 0, 0, 0]);
    expect(rb(8).actuatorP.hinge).toEqual([0.25, 0.5, 0.75, 1]);
  });
});

describe('연결 규칙 (R-5.5)', () => {
  const lv = makeMiniLevel();
  const { res } = setup(lv, [[1, 'a', { type: 'install', tool: 'clamp', cell: { r: 0, c: 5 } }]], 2);
  const s1 = res.states[1]!;

  it('설치 전 작동기에 연결 → NO_SUCH_ACTUATOR, 설치 박 다음엔 가능', () => {
    expect(validateAction(lv, res.states[0]!, 'a', { type: 'attach', tool: 'nail', source: 'w1', actuator: 'clamp' }, 1).reason).toBe(
      'NO_SUCH_ACTUATOR',
    );
    expect(validateAction(lv, s1, 'a', { type: 'attach', tool: 'nail', source: 'w1', actuator: 'clamp' }, 2).ok).toBe(true);
  });

  it('큐 트랙에는 래치만, 손 닿지 않는 동력원, 작업대에 없는 도구', () => {
    expect(validateAction(lv, s1, 'a', { type: 'attach', tool: 'nail', source: 'cue', actuator: 'clamp' }, 2).reason).toBe(
      'CUE_NEEDS_LATCH',
    );
    expect(validateAction(lv, s1, 'a', { type: 'attach', tool: 'nail', source: 'w2', actuator: 'clamp' }, 2).reason).toBe('OUT_OF_REACH');
    expect(validateAction(lv, s1, 'a', { type: 'attach', tool: 'dnail', source: 'w1', actuator: 'clamp' }, 2).reason).toBe('NO_TOOL');
    expect(validateAction(lv, s1, 'a', { type: 'attach', tool: 'clamp', source: 'w1', actuator: 'clamp' }, 2).reason).toBe('NO_TOOL');
    expect(validateAction(lv, s1, 'a', { type: 'attach', tool: 'nail', source: 'zz', actuator: 'clamp' }, 2).reason).toBe('NO_SUCH_SOURCE');
  });

  it('작동기 하나에 신호 하나 (같은 박 두 배우 연결도 뒤 배우 거부)', () => {
    const items: Item[] = [
      [1, 'a', { type: 'install', tool: 'clamp', cell: { r: 0, c: 4 } }],
      [4, 'c', { type: 'attach', tool: 'dnail', source: 'w3', actuator: 'clamp' }],
      [5, 'a', { type: 'attach', tool: 'nail', source: 'w1', actuator: 'clamp' }],
    ];
    const r = simulate(lv, miniPlan(items), { judge: false, untilBeat: 6 });
    expect(r.reports[4]!.actions.find((x) => x.actorId === 'a')!.reason).toBe('ACTUATOR_ALREADY_LINKED');
    const same: Item[] = [
      [1, 'a', { type: 'install', tool: 'clamp', cell: { r: 0, c: 4 } }],
      [5, 'a', { type: 'attach', tool: 'nail', source: 'w1', actuator: 'clamp' }],
      [5, 'c', { type: 'attach', tool: 'dnail', source: 'w3', actuator: 'clamp' }],
    ];
    const r2 = simulate(lv, miniPlan(same), { judge: false, untilBeat: 6 });
    expect(r2.reports[4]!.actions.find((x) => x.actorId === 'a')!.ok).toBe(true);
    expect(r2.reports[4]!.actions.find((x) => x.actorId === 'c')!.reason).toBe('ACTUATOR_ALREADY_LINKED');
  });

  it('조정 규칙: 허용 주기·위상 범위·이미 가동 중', () => {
    expect(validateAction(lv, s1, 'a', { type: 'tune', wheel: 'w1', period: 3, phase: 0 }, 2).reason).toBe('BAD_PERIOD');
    expect(validateAction(lv, s1, 'a', { type: 'tune', wheel: 'w1', period: 4, phase: 4 }, 2).reason).toBe('BAD_PHASE');
    expect(validateAction(lv, s1, 'a', { type: 'tune', wheel: 'w1', period: 4, phase: 1.5 }, 2).reason).toBe('BAD_PHASE');
    expect(validateAction(lv, s1, 'a', { type: 'tune', wheel: 'cue', period: 4, phase: 0 }, 2).reason).toBe('NO_SUCH_SOURCE');
    expect(validateAction(lv, s1, 'a', { type: 'stop', wheel: 'w1' }, 2).reason).toBe('BAD_ACTION');
    const s = structuredClone(s1);
    s.wheels.w1!.running = true;
    expect(validateAction(lv, s, 'a', { type: 'start', wheel: 'w1' }, 2).reason).toBe('BAD_ACTION');
    expect(validateAction(lv, s, 'b', { type: 'start', wheel: 'w1' }, 2).reason).toBe('OUT_OF_REACH');
  });
});
