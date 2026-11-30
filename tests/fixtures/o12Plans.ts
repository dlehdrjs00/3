/**
 * O-12 지목 기준(6단계 D2) 재현 계획 고정물 — 엔진 테스트(tests/core.rules6.test.ts)·UX(src/ui/diagnose.ts stuckDevicePointers)·
 * 검수(e2e)가 같은 계획과 기대값을 다시 쓰도록 한곳에 둔다. 계획 출처: 검토관 phase5 스크립트(adv.ts·adv12b.ts·mkplans.ts).
 *
 * 공통 상황: 종합 무대 해법 A(MAIN_A_ITEMS)를 고쳐 둘째(꼬리 역할)가 19박 교대에 성공한 뒤 꼬리 장치를 망가뜨림.
 * 꼬리 필수 박 = 홀수 박(R-4.4). 꼬리 바퀴 주기 2·위상 0, 꼬리 못 pins [1] → c = (n + 0) mod 2 = 1, 즉 홀수 박마다 발화(R-6.2·R-6.3).
 * 바퀴 정지·재가동·조정은 다음 박부터 효력(R-5.9), 설치·옮기기는 박 끝에 적용(R-12.1 5단계) → 그 박의 서브포즈 장면엔 안 보임.
 * 모든 계획에서 맏이 43박 퇴장 → 잠금 43박, 44박(꼬리 빈 박)이 잠금 뒤 첫 박이고 첫 실패 = 44박 POST_EXIT_CUE(꼬리, hold, moved=false).
 *
 * 팀장 결정(지목 기준): 그 역할의 교대 박 뒤에서 그 역할 부위 큐(필수 'required' 또는 걸쇠 유지 'hold')가 처음 실패한 박 F 를 찾고,
 * F 이전(박 < F) 그 역할 장치(교대 때 장치 마스크에 든 연결 장치 + 그 동력 바퀴)에 대한 마지막 장치·바퀴 행동을 첫 지목으로
 * (같은 박에 여럿이면 모두), 그 뒤 F 이전의 다른 행동 하나 정도를 둘째로. 해당 행동이 없으면 지금 방식(설치·연결·조정 박)으로.
 *
 * 아래 F·지목 박은 엔진 출력에서 베끼지 않고 계획과 규칙에서 손으로 셈한 값이다(근거는 각 why). core.rules6.test.ts 가 엔진과 대조한다.
 */
import { josa, type Action, type CellRef, type Plan } from '../../src/core/index';
import { MAIN_A_ITEMS, editItems, planOf, type Item } from '../../src/levels/solutions';
import { CELLS } from '../../src/levels/stage';

const walk = (c: CellRef): Action => ({ type: 'move', path: [{ r: c.r, c: c.c }], gait: 'walk' });
const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };

/** 둘째의 26·27박 퇴장을 빼고 34박 통로·35박 트랩으로(마감 35박 정각 탑승) */
const LATE_EXIT_REMOVE: Array<[number, string]> = [
  [26, 'dul'],
  [27, 'dul'],
];
const LATE_EXIT_ADD: Item[] = [
  [34, 'dul', walk(CELLS.pass)],
  [35, 'dul', walkOut],
];

/** O-12 원 재현: A + 둘째 30박 꼬리 바퀴 정지·32박 재가동·34·35박 퇴장 */
export const O12_ITEMS: Item[] = editItems(MAIN_A_ITEMS, LATE_EXIT_REMOVE, [
  [30, 'dul', { type: 'stop', wheel: 'tailWheel' }],
  [32, 'dul', { type: 'start', wheel: 'tailWheel' }],
  ...LATE_EXIT_ADD,
]);

/** M1: A + 둘째 24박 꼬리 바퀴 주기 4·위상 0, 28박 주기 2·위상 0 으로 되돌림, 34·35박 퇴장 */
export const M1_ITEMS: Item[] = editItems(MAIN_A_ITEMS, LATE_EXIT_REMOVE, [
  [24, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 }],
  [28, 'dul', { type: 'tune', wheel: 'tailWheel', period: 2, phase: 0 }],
  ...LATE_EXIT_ADD,
]);

/** M2: M1 + 31박 꼬리 바퀴 정지·32박 재가동(무해 — 32박은 꼬리 빈 박이라 원래 발화 없음) */
export const M2_ITEMS: Item[] = [
  ...M1_ITEMS,
  [31, 'dul', { type: 'stop', wheel: 'tailWheel' }],
  [32, 'dul', { type: 'start', wheel: 'tailWheel' }],
];

/** M3 옮길 칸 세 가지(꼬리 회전팔 정자리 = 1레일·5열 CELLS.tailArm) */
export const M3_TARGETS = {
  a: { r: 1, c: 4 }, // 2레일·5열
  b: { r: 2, c: 4 }, // 3레일·5열
  c: { r: 0, c: 3 }, // 1레일·4열
} as const satisfies Record<string, CellRef>;

/** M3: A + 22박 둘째 '꼬리 회전팔 옮기기'(퇴장은 A 그대로 26·27박) */
export function m3Items(to: CellRef): Item[] {
  return editItems(MAIN_A_ITEMS, [], [[22, 'dul', { type: 'shift', actuator: 'tailArm', cell: { r: to.r, c: to.c } }]]);
}

/** 계획 항목 하나를 박·배우·행동 종류로 적은 것 */
export interface PointerAction {
  beat: number;
  actor: string;
  type: Action['type'];
}

export interface O12Case {
  id: 'O12' | 'M1' | 'M2' | 'M3a' | 'M3b' | 'M3c';
  title: string;
  items: Item[];
  /** 망가진 역할·그 역할을 넘긴 배우·교대 박 */
  roleId: 'tail';
  actorId: 'dul';
  handoverBeat: 19;
  /** 교대 때 장치 마스크에 든 연결 장치(꼬리 창 안)와 그 동력 바퀴, 그 사이 신호 */
  roleDevices: { actuators: string[]; wheels: string[]; signals: string[] };
  /** 계획 전체의 첫 실패 */
  firstFailure: { beat: number; reason: 'POST_EXIT_CUE'; roleId: 'tail'; kind: 'hold'; moved: false };
  /** 교대 뒤 그 역할 부위 큐가 처음 실패한 박 F 와 그 큐 종류 */
  firstRoleCueFail: { beat: number; kind: 'required' | 'hold' };
  /** F 이전(박 < F) 그 역할 장치에 대한 계획 항목 전부(박 순) */
  deviceActionsBeforeF: PointerAction[];
  /** 기대 지목 */
  expected: {
    /** 첫 지목 박(정확히 이 집합) */
    first: number[];
    /** 함께 보이길 기대하는 박(팀장 결정에 적힌 것만; 없으면 빈 배열) */
    companion: number[];
    /** 첫 지목이 되면 안 되는 박(검토관이 지적한 오지목) */
    notFirst: number[];
    /** 어디에도 지목되면 안 되는 박 */
    notPointed: number[];
  };
  /** 손으로 셈한 근거 */
  why: string[];
}

/** 해법 A 의 꼬리 장치 조립(교대 전, 모두 F 이전) */
const A_TAIL_SETUP: PointerAction[] = [
  { beat: 2, actor: 'dul', type: 'tune' },
  { beat: 4, actor: 'dul', type: 'install' },
  { beat: 6, actor: 'dul', type: 'attach' },
  { beat: 8, actor: 'dul', type: 'start' },
];

/** 여섯 계획 모두 같은 부분(새 객체로 — 고정물을 고쳐 써도 서로 섞이지 않게) */
function common(): Pick<O12Case, 'roleId' | 'actorId' | 'handoverBeat' | 'roleDevices' | 'firstFailure'> {
  return {
    roleId: 'tail',
    actorId: 'dul',
    handoverBeat: 19,
    roleDevices: { actuators: ['tailArm'], wheels: ['tailWheel'], signals: ['tailNail'] },
    firstFailure: { beat: 44, reason: 'POST_EXIT_CUE', roleId: 'tail', kind: 'hold', moved: false },
  };
}

const m3Case = (id: 'M3a' | 'M3b' | 'M3c', to: CellRef, label: string): O12Case => ({
  ...common(),
  id,
  title: `M3: A + 22박 둘째 꼬리 회전팔 옮기기 → ${label}`,
  items: m3Items(to),
  firstRoleCueFail: { beat: 23, kind: 'required' },
  deviceActionsBeforeF: [...A_TAIL_SETUP, { beat: 22, actor: 'dul', type: 'shift' }],
  expected: { first: [22], companion: [], notFirst: [2, 8], notPointed: [] },
  why: [
    '옮기기는 22박 끝에 적용(R-12.1) → 22박 서브포즈는 정자리 그대로, 22박은 꼬리 빈 박이고 회전팔이 움직이지 않아 잠금 전 걸쇠 유지 검사도 없음(R-7.4b)',
    `23박(꼬리 필수 박, 홀수)부터 회전팔이 ${label} 에서 토글 → 그림자가 목표 윤곽에서 벗어나 필수 큐 실패: F = 23`,
    '21박까지는 A 와 같다(교대 19박 성공, 21박 필수 큐 통과)',
    'F 이전 꼬리 장치 행동: 2 조정·4 설치·6 연결·8 가동·22 옮기기 → 마지막 = 22박 옮기기',
  ],
});

export const O12_CASES: readonly O12Case[] = [
  {
    ...common(),
    id: 'O12',
    title: 'O-12 원 재현: A + 둘째 30박 꼬리 바퀴 정지·32박 재가동·34·35박 퇴장',
    items: O12_ITEMS,
    firstRoleCueFail: { beat: 31, kind: 'required' },
    deviceActionsBeforeF: [...A_TAIL_SETUP, { beat: 30, actor: 'dul', type: 'stop' }],
    expected: { first: [30], companion: [32], notFirst: [32], notPointed: [] },
    why: [
      '30박 정지 → 31박부터 효력(R-5.9): 31박 시작에 꼬리 바퀴가 멈춰 있어 꼬리 못이 발화하지 못함',
      '31박은 꼬리 필수 박(홀수) → 회전팔이 토글하지 못해 필수 큐 실패: F = 31 (21·23·…·29박은 A 와 같이 통과)',
      '32박 재가동은 33박부터 효력, 빠진 토글 하나 때문에 이후 회전팔이 반대 위상',
      'F 이전 꼬리 장치 행동: 2 조정·4 설치·6 연결·8 가동·30 정지 → 마지막 = 30박 정지. 32박 재가동은 정지와 짝(팀장: 30박 정지 그리고 32박 재가동)',
    ],
  },
  {
    ...common(),
    id: 'M1',
    title: 'M1: A + 둘째 24박 꼬리 바퀴 주기 4·위상 0, 28박 주기 2·위상 0 되돌림, 34·35박 퇴장',
    items: M1_ITEMS,
    firstRoleCueFail: { beat: 27, kind: 'required' },
    deviceActionsBeforeF: [...A_TAIL_SETUP, { beat: 24, actor: 'dul', type: 'tune' }],
    expected: { first: [24], companion: [], notFirst: [28], notPointed: [] },
    why: [
      '24박 조정 → 25박부터 주기 4·위상 0: 꼬리 못 pins [1] mod 4 = {1} → n ≡ 1 (mod 4) 에만 발화',
      '25박(25 mod 4 = 1) 발화·통과, 26박 빈 박, 27박(27 mod 4 = 3) 필수 박인데 발화 없음 → 필수 큐 실패: F = 27',
      '28박 되돌림은 29박부터 효력 — F 뒤라 원인이 아님(빠진 27박 토글로 이후 반대 위상)',
      'F 이전 꼬리 장치 행동: 2 조정·4 설치·6 연결·8 가동·24 조정 → 마지막 = 24박 조정',
    ],
  },
  {
    ...common(),
    id: 'M2',
    title: 'M2: M1 + 31박 꼬리 바퀴 정지·32박 재가동(무해)',
    items: M2_ITEMS,
    firstRoleCueFail: { beat: 27, kind: 'required' },
    deviceActionsBeforeF: [...A_TAIL_SETUP, { beat: 24, actor: 'dul', type: 'tune' }],
    expected: { first: [24], companion: [], notFirst: [28, 31, 32], notPointed: [31, 32] },
    why: [
      'F 는 M1 과 같은 27박(31·32박 행동은 그 뒤)',
      '31박 정지는 32박부터, 32박 재가동은 33박부터 효력 — 그 사이 32박은 꼬리 빈 박이라 원래 발화 없음(무해)',
      'F 이전 꼬리 장치 행동은 M1 과 같다 → 첫 지목 = 24박 조정, 31·32박은 지목하지 않음(팀장 결정)',
    ],
  },
  m3Case('M3a', M3_TARGETS.a, '2레일·5열'),
  m3Case('M3b', M3_TARGETS.b, '3레일·5열'),
  m3Case('M3c', M3_TARGETS.c, '1레일·4열'),
];

export function o12Plan(c: O12Case): Plan {
  return planOf('main', c.items);
}

/**
 * 잠금 뒤 걸쇠 유지 실패·moved=false 의 POST_EXIT_CUE 문구(6단계 D2 계약 — engine.ts 와 같은 문장을 계약에서 조립).
 * 예: stuckHoldMessage(44, '꼬리') = '마지막 퇴장 뒤 44박(꼬리 빈 박) 꼬리가 제자리를 지키지 못함 — 꼬리 장치가 … 확인하세요'
 */
export function stuckHoldMessage(beat: number, roleName: string): string {
  return (
    `마지막 퇴장 뒤 ${beat}박(${roleName} 빈 박) ${josa(roleName, '이/가')} 제자리를 지키지 못함 — ` +
    `${roleName} 장치가 직전 자세와 다른 자세로 멈춰 있음: 바퀴 정지·재가동·주기 변경이나 장치 옮기기로 필수 박 동작·자세가 어긋났는지 확인하세요`
  );
}
