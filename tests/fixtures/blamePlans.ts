/**
 * 7단계 반사실 지목(E1·E2 — src/core/blame.ts blameRoleCue·probeRelink) 재현 계획 고정물.
 * 엔진 테스트(tests/core.rules7.test.ts)·UX(src/ui/diagnose.ts)·검수(e2e)가 같은 계획과 기대값을 다시 쓰도록 한곳에 둔다.
 * 계획 출처: 6단계 검토관 스크립트(phase6/critic/adv6.ts M6·M7·M11·M13·대조, adv6d1.ts T2), 6단계 고정물 o12Plans.ts(O12·M1·M2·M3)·o9Plans.ts(T1).
 *
 * 계약(팀장 7단계 결정, 요약): H = 그 역할의 성공한 교대 박, F = H 뒤 그 역할 부위 큐(필수 'required'·걸쇠 유지 'hold')가 처음 실패한 박.
 * 대상 장치 D = H 박 장치 마스크에 든 연결 작동기 + 그 신호 도구(못·캠) + 동력 바퀴. 후보 = 박 < F 의 받아들여진 stop·start·tune·shift·install·attach
 * 중 D 에 닿는 것, 박 내림차순(같은 박이면 계획 순서). 같은 값 조정·가동 중 가동·정지 중 정지 = noop(시험 안 함).
 * 후보 하나를 뺀 계획이 '교대 성공 + 새 교대 뒤 F 까지 그 역할 큐 모두 통과'면 고쳐짐 → 최근 후보부터 첫 고쳐짐 = culprit.
 *
 * 아래 기대값은 엔진 출력을 베끼지 않고 계획과 규칙에서 손으로 셈했다(근거는 why). 쓰인 규칙:
 *  R-4.4 필수 박(꼬리 홀수 박, 날개 n≡2,3 mod 4) · R-4.2 toggle(필수 박마다 반대 자세로) · R-5.9 설치·연결·조정·옮기기는 다음 박부터 효력
 *  · R-6.2 바퀴 카운터 c = (n + 위상) mod 주기(박 시작에 가동 중일 때만) · R-6.3 못은 c ∈ pins(mod 주기)이면 발화 · R-6.4 발화 없으면 걸쇠가 직전 자세 유지
 *  · R-5.8·R-12.6 교대 장치 마스크 = 신호가 걸린 비고정 작동기 · R-7.4·R-7.4b 부위 큐·걸쇠 유지 · R-5.10 마감 배우가 모두 퇴장하면 잠금.
 * 종합 무대 해법 A: 꼬리 = 둘째 2박 꼬리 바퀴 주기 2·위상 0 → 4박 꼬리 회전팔 설치(1레일·5열) → 6박 꼬리 못(pins [1]) 연결 → 8박 가동 → 19박 교대
 * (c = n mod 2 = 1 ⇔ 홀수 박 발화 = 꼬리 필수 박과 같음). 날개 = 맏이 1박 날개 회전팔 설치 → 4박 쌍못(pins [0,1]) 연결 → 5박 날개 바퀴 주기 4·위상 2
 * → 8박 가동 → 39박 교대(c = (n+2) mod 4 ∈ {0,1} ⇔ n ≡ 2,3 mod 4 = 날개 필수 박). 막내 11박·둘째 27박(아래 34·35박 변형)·맏이 43박 퇴장 → 잠금 43박.
 */
import type { CellRef, FailReason, Plan } from '../../src/core/index';
import { MAIN_A_ITEMS, editItems, planOf, type Item } from '../../src/levels/solutions';
import { M1_ITEMS, M2_ITEMS, M3_TARGETS, O12_ITEMS, m3Items } from './o12Plans';
import { T1_ITEMS } from './o9Plans';

// 6단계 고정물도 이 파일 하나로 쓸 수 있게 다시 내보낸다
export { M1_ITEMS, M2_ITEMS, M3_TARGETS, O12_CASES, O12_ITEMS, m3Items, o12Plan, stuckHoldMessage, type O12Case, type PointerAction } from './o12Plans';
export { T1_ITEMS, T1_TAIL, smallClampSpareFanItems } from './o9Plans';

export type BlameKind = 'stop' | 'start' | 'tune' | 'shift' | 'install' | 'attach';

/** 계획 항목 하나(박·배우·행동 종류) */
export interface BlameStep {
  beat: number;
  actor: string;
  type: BlameKind;
}

export interface BlameCase {
  id: 'O12' | 'M1' | 'M2' | 'M3a' | 'M3b' | 'M3c' | 'M6' | 'M7' | 'M11' | 'M13';
  title: string;
  items: Item[];
  /** 망가진 역할과 그 역할을 넘긴 배우 */
  roleId: 'tail' | 'wing';
  actorId: 'dul' | 'mat';
  /** H */
  handoverBeat: number;
  /** F 와 그 큐 종류 */
  failBeat: number;
  failKind: 'required' | 'hold';
  /** 계획 전체의 첫 실패(실패 패널이 여는 실패) */
  firstFailure: { beat: number; reason: FailReason; kind: 'required' | 'hold'; moved?: boolean };
  /** 대상 장치 D */
  devices: { actuators: string[]; signals: string[]; wheels: string[] };
  /** 후보 전부(박 내림차순, 같은 박이면 계획 순서)와 noop 여부 */
  candidates: Array<BlameStep & { noop: boolean }>;
  /** 시험 순서(noop 제외, culprit 에서 멈춤)대로 [박, 고쳐짐] */
  tests: Array<[beat: number, fixes: boolean]>;
  /** 기대 culprit(없으면 null) */
  culprit: BlameStep | null;
  /** culprit 이 없을 때 보조 묶음(blame.ts culpritGroup): 이끄는 후보 박 + 같은 값 noop 재진술 박들 */
  group: { lead: number; restatements: number[] } | null;
  /** UI 첫 지목 기대 박: culprit, 없으면 F 직전 마지막 장치·바퀴 행동(noop 제외) */
  firstPointer: number;
  why: string[];
}

const tailDevices = () => ({ actuators: ['tailArm'], signals: ['tailNail'], wheels: ['tailWheel'] });
const wingDevices = () => ({ actuators: ['wingArm'], signals: ['wingNail'], wheels: ['wingWheel'] });

/** 해법 A 의 꼬리 장치 조립 후보(모두 F 전) — 박 내림차순 */
const A_TAIL: Array<BlameStep & { noop: boolean }> = [
  { beat: 8, actor: 'dul', type: 'start', noop: false },
  { beat: 6, actor: 'dul', type: 'attach', noop: false },
  { beat: 4, actor: 'dul', type: 'install', noop: false },
  { beat: 2, actor: 'dul', type: 'tune', noop: false },
];
/** 해법 A 의 날개 장치 조립 후보 — 박 내림차순 */
const A_WING: Array<BlameStep & { noop: boolean }> = [
  { beat: 8, actor: 'mat', type: 'start', noop: false },
  { beat: 5, actor: 'mat', type: 'tune', noop: false },
  { beat: 4, actor: 'mat', type: 'attach', noop: false },
  { beat: 1, actor: 'mat', type: 'install', noop: false },
];
const step = (beat: number, actor: string, type: BlameKind, noop = false) => ({ beat, actor, type, noop });

/** 잠금 뒤 첫 박 44 에서 꼬리 걸쇠 유지 실패(멈춘 채 틀린 자세) — O12·M1·M2·M3·M6·M7 공통 */
const HOLD44 = { beat: 44, reason: 'POST_EXIT_CUE', kind: 'hold', moved: false } as const;

const WHY_HOLD44 =
  '첫 실패 44박: 빠진 토글 하나로 회전팔이 목표와 반대 위상 → 43박(맏이 퇴장) 잠금 뒤 첫 박 44(꼬리 빈 박, 짝수)에 움직임 없이 다른 자세 → POST_EXIT_CUE(hold, moved=false)';
const WHY_SETUP_FAIL =
  '조립 행동(2 조정·4 설치·6 연결·8 가동)을 하나 빼면 19박 교대가 실패: 4 설치 없음 → 6 연결 거부·장치 없음(IoU 0), 6 연결 없음 → 회전팔이 장치 마스크에서 빠짐(R-12.6),' +
  ' 8 가동 없음 → 회전팔이 쉬는 자세 그대로, 2 조정 없음 → 기본 주기 4·위상 1 이라 c = (n+1) mod 4 = 1 ⇔ n ≡ 0 (mod 4) 4의 배수 박에만 발화 → 19박 발화 없음';

export const M6_ITEMS: Item[] = [
  ...M1_ITEMS,
  [25, 'dul', { type: 'stop', wheel: 'tailWheel' }],
  [26, 'dul', { type: 'start', wheel: 'tailWheel' }],
];
export const M7_ITEMS: Item[] = [...M1_ITEMS, [26, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 }]];
export const M11_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [[18, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 2 }]]);
export const M13_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [[40, 'mat', { type: 'stop', wheel: 'wingWheel' }]]);

/** M6-ctl: M6 에서 24·28박 조정만 뺌(25 정지·26 재가동은 그대로) → 성공 */
export const M6_CTL_ITEMS: Item[] = M6_ITEMS.filter(([b, a]) => !(a === 'dul' && (b === 24 || b === 28)));
/** M13-ctl: A + 40 맏이 날개 바퀴 정지 + 41 재가동 → 성공 */
export const M13_CTL_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [
  [40, 'mat', { type: 'stop', wheel: 'wingWheel' }],
  [41, 'mat', { type: 'start', wheel: 'wingWheel' }],
]);

const m3 = (id: 'M3a' | 'M3b' | 'M3c', to: CellRef, label: string): BlameCase => ({
  id,
  title: `M3: A + 22박 둘째 꼬리 회전팔 옮기기 → ${label}`,
  items: m3Items(to),
  roleId: 'tail',
  actorId: 'dul',
  handoverBeat: 19,
  failBeat: 23,
  failKind: 'required',
  firstFailure: HOLD44,
  devices: tailDevices(),
  candidates: [step(22, 'dul', 'shift'), ...A_TAIL],
  tests: [[22, true]],
  culprit: { beat: 22, actor: 'dul', type: 'shift' },
  group: null,
  firstPointer: 22,
  why: [
    '옮기기는 22박 끝에 적용(R-5.9) → 23박(꼬리 필수 박)부터 회전팔 그림자가 다른 칸에서 토글해 목표 윤곽에서 벗어남: F = 23(required)',
    '22박 옮기기를 빼면 A 와 같은 진행 → 23박 통과: culprit = 22(첫 후보, 시험 1회)',
    WHY_HOLD44,
  ],
});

export const BLAME_CASES: readonly BlameCase[] = [
  {
    id: 'O12',
    title: 'O-12 원 재현: A + 둘째 30박 꼬리 바퀴 정지·32박 재가동·34·35박 퇴장',
    items: O12_ITEMS,
    roleId: 'tail',
    actorId: 'dul',
    handoverBeat: 19,
    failBeat: 31,
    failKind: 'required',
    firstFailure: HOLD44,
    devices: tailDevices(),
    candidates: [step(30, 'dul', 'stop'), ...A_TAIL],
    tests: [[30, true]],
    culprit: { beat: 30, actor: 'dul', type: 'stop' },
    group: null,
    firstPointer: 30,
    why: [
      '30박 정지 → 31박 시작에 바퀴가 멈춤(R-6.2) → 31박(필수) 꼬리 못 발화 없음 → 회전팔 그대로: F = 31(required). 32박 재가동은 F 뒤라 후보 아님',
      '30박 정지를 빼면 바퀴 주기 2·위상 0 그대로 → 31박 c = 1 발화: culprit = 30(첫 후보, 시험 1회)',
      WHY_HOLD44,
    ],
  },
  {
    id: 'M1',
    title: 'M1: A + 둘째 24박 꼬리 바퀴 주기 4·위상 0, 28박 주기 2·위상 0 되돌림, 34·35박 퇴장',
    items: M1_ITEMS,
    roleId: 'tail',
    actorId: 'dul',
    handoverBeat: 19,
    failBeat: 27,
    failKind: 'required',
    firstFailure: HOLD44,
    devices: tailDevices(),
    candidates: [step(24, 'dul', 'tune'), ...A_TAIL],
    tests: [[24, true]],
    culprit: { beat: 24, actor: 'dul', type: 'tune' },
    group: null,
    firstPointer: 24,
    why: [
      '24박 조정 → 25박부터 주기 4·위상 0: pins [1] → n ≡ 1 (mod 4) 에만 발화. 25박 통과, 27박(27 mod 4 = 3) 필수 박인데 발화 없음: F = 27(required)',
      '28박 되돌림은 F 뒤라 후보 아님. 24박 조정을 빼면 주기 2·위상 0 그대로 → 25·27박 발화: culprit = 24(시험 1회)',
      WHY_HOLD44,
    ],
  },
  {
    id: 'M2',
    title: 'M2: M1 + 31박 꼬리 바퀴 정지·32박 재가동(무해)',
    items: M2_ITEMS,
    roleId: 'tail',
    actorId: 'dul',
    handoverBeat: 19,
    failBeat: 27,
    failKind: 'required',
    firstFailure: HOLD44,
    devices: tailDevices(),
    candidates: [step(24, 'dul', 'tune'), ...A_TAIL],
    tests: [[24, true]],
    culprit: { beat: 24, actor: 'dul', type: 'tune' },
    group: null,
    firstPointer: 24,
    why: ['F 는 M1 과 같은 27박, 31·32박 행동은 F 뒤라 후보 아님 → M1 과 같은 후보·culprit', WHY_HOLD44],
  },
  m3('M3a', M3_TARGETS.a, '2레일·5열'),
  m3('M3b', M3_TARGETS.b, '3레일·5열'),
  m3('M3c', M3_TARGETS.c, '1레일·4열'),
  {
    id: 'M6',
    title: 'M6: M1 + 둘째 25박 꼬리 바퀴 정지·26박 재가동(무해)',
    items: M6_ITEMS,
    roleId: 'tail',
    actorId: 'dul',
    handoverBeat: 19,
    failBeat: 27,
    failKind: 'required',
    firstFailure: HOLD44,
    devices: tailDevices(),
    candidates: [step(26, 'dul', 'start'), step(25, 'dul', 'stop'), step(24, 'dul', 'tune'), ...A_TAIL],
    tests: [
      [26, false],
      [25, false],
      [24, true],
    ],
    culprit: { beat: 24, actor: 'dul', type: 'tune' },
    group: null,
    firstPointer: 24,
    why: [
      '24박 조정(주기 4·위상 0) → 25박 c = 1 발화·통과, 25박 정지 → 26박 멈춤(26 은 빈 박), 26박 재가동 → 27박 가동이나 c = 27 mod 4 = 3 → 발화 없음: F = 27(required)',
      '26박 재가동은 26박 시작에 바퀴가 멈춰 있어(25박 정지) noop 아님. 빼면 27박에 바퀴가 멈춰 발화 없음 → 안 고쳐짐',
      '25박 정지는 25박 시작에 가동 중이라 noop 아님. 빼면 26박 재가동이 "이미 가동 중"으로 거부되고 27박 c = 3 → 발화 없음 → 안 고쳐짐',
      '24박 조정을 빼면 주기 2·위상 0 → 25박 발화, 26박 정지(빈 박), 27박 재가동 효력 c = 27 mod 2 = 1 → 발화·통과 → 고쳐짐: culprit = 24(시험 3회)',
      WHY_HOLD44,
    ],
  },
  {
    id: 'M7',
    title: 'M7: M1 + 둘째 26박 꼬리 바퀴 같은 값(주기 4·위상 0) 재조정',
    items: M7_ITEMS,
    roleId: 'tail',
    actorId: 'dul',
    handoverBeat: 19,
    failBeat: 27,
    failKind: 'required',
    firstFailure: HOLD44,
    devices: tailDevices(),
    candidates: [step(26, 'dul', 'tune', true), step(24, 'dul', 'tune'), ...A_TAIL],
    tests: [
      [24, false],
      [8, false],
      [6, false],
      [4, false],
      [2, false],
    ],
    culprit: null,
    group: { lead: 24, restatements: [26] },
    firstPointer: 24,
    why: [
      'F = 27(required): M1 과 같다(26박 조정은 같은 값이라 상태가 그대로)',
      '26박 조정은 26박 시작 상태(24박 조정 뒤 주기 4·위상 0)와 같은 값 → noop(시험 안 함, 지목 안 함)',
      '24박 조정만 빼면 26박 조정이 이번엔 주기 2·위상 0 → 4·0 으로 바꾸는 진짜 조정이 되어 27박 c = 3 → 발화 없음 → 안 고쳐짐(같은 값을 두 번 건 것 — 어느 하나만 빼서는 안 됨)',
      WHY_SETUP_FAIL,
      '→ culprit 없음(시험 5회, 한도 8 안). 보조 묶음: 24박 조정 + 그 값을 다시 건 26박 noop 을 함께 빼면 27박 통과(시험 6회째)',
      'UI 첫 지목(culprit 없음 → F 직전 마지막 장치·바퀴 행동, noop 제외) = 24박 조정 + "이 행동 하나만 빼서는 고쳐지지 않음"',
      WHY_HOLD44,
    ],
  },
  {
    id: 'M11',
    title: 'M11: A + 둘째 18박 꼬리 바퀴 주기 4·위상 2(19박 교대는 성공)',
    items: M11_ITEMS,
    roleId: 'tail',
    actorId: 'dul',
    handoverBeat: 19,
    failBeat: 21,
    failKind: 'required',
    firstFailure: { beat: 45, reason: 'POST_EXIT_CUE', kind: 'required' },
    devices: tailDevices(),
    candidates: [step(18, 'dul', 'tune'), ...A_TAIL],
    tests: [[18, true]],
    culprit: { beat: 18, actor: 'dul', type: 'tune' },
    group: null,
    firstPointer: 18,
    why: [
      '18박 조정 → 19박부터 주기 4·위상 2: c = (n+2) mod 4 = 1 ⇔ n ≡ 3 (mod 4) 발화 → 19박 발화(교대 성공), 21박(21 mod 4 = 1) 발화 없음: F = 21(required)',
      '18박 조정을 빼면 주기 2·위상 0 그대로 → 19박 교대 성공·21박 발화: culprit = 18(교대 박보다 앞선 후보라 교대부터 다시 계산 — 19박 교대 여전히 성공)',
      '첫 실패 45박: 회전팔은 n ≡ 3 (mod 4) 에만, 목표는 홀수 박마다 토글 → 8박 주기로 같음(25·27·33·35·41·43박 뒤)/다름. 43박 뒤 같은 자세라 44박(빈 박) 통과,' +
        ' 45박(45 mod 4 = 1) 목표만 토글 → 잠금 뒤 필수 박 큐 실패 POST_EXIT_CUE(required)',
    ],
  },
  {
    id: 'M13',
    title: 'M13: A + 맏이 40박 날개 바퀴 정지(퇴장 전 바퀴를 꺼 버림)',
    items: M13_ITEMS,
    roleId: 'wing',
    actorId: 'mat',
    handoverBeat: 39,
    failBeat: 42,
    failKind: 'required',
    firstFailure: { beat: 46, reason: 'POST_EXIT_CUE', kind: 'required' },
    devices: wingDevices(),
    candidates: [step(40, 'mat', 'stop'), ...A_WING],
    tests: [[40, true]],
    culprit: { beat: 40, actor: 'mat', type: 'stop' },
    group: null,
    firstPointer: 40,
    why: [
      '39박(39 mod 4 = 3, 날개 필수 박) 교대 성공. 40박 정지 → 41박부터 멈춤 → 42박(42 mod 4 = 2, 필수) 쌍못 발화 없음: F = 42(required). 9박 인사 래치 연결은 고정 머리 경첩·커튼콜 큐라 D 밖',
      '40박 정지를 빼면 42박 c = (42+2) mod 4 = 0 발화·통과: culprit = 40(시험 1회)',
      '첫 실패 46박: 42·43박 목표만 두 번 토글해 43박 뒤 다시 회전팔과 같은 자세 → 44·45박(빈 박, 잠금 뒤 걸쇠 유지) 통과, 46박(필수) 목표만 토글 → POST_EXIT_CUE(required)',
    ],
  },
];

export interface BlameControl {
  id: 'M6-ctl' | 'M13-ctl';
  title: string;
  items: Item[];
  why: string[];
}

export const BLAME_CONTROLS: readonly BlameControl[] = [
  {
    id: 'M6-ctl',
    title: 'M6-ctl: M6 에서 24·28박 조정만 뺌(25 정지·26 재가동 그대로) → 성공',
    items: M6_CTL_ITEMS,
    why: [
      '주기 2·위상 0 그대로: 25박 발화, 25박 정지 → 26박(빈 박) 멈춤(움직임 없음 → 잠금 전 걸쇠 유지 검사 없음), 26박 재가동 → 27박 c = 1 발화 — 필수 박 동작이 빠지지 않음',
      '둘째 34·35박 퇴장(마감 35박) → 성공. 25·26박 정지·재가동은 무해했다는 대조',
    ],
  },
  {
    id: 'M13-ctl',
    title: 'M13-ctl: A + 40 맏이 날개 바퀴 정지 + 41 재가동 → 성공',
    items: M13_CTL_ITEMS,
    why: ['41박 멈춤(41 mod 4 = 1 빈 박, 원래도 c = 3 발화 없음), 41박 재가동 → 42박 c = 0 발화 — 필수 박 동작이 빠지지 않음 → 성공'],
  },
];

/** T2: 막내 1박 빨래집게를 3레일·1열(맞지 않는 자리)에, 2박 턱 부채를 2레일·2열에, 3박 못을 턱 부채에, 5박 턱 바퀴 주기 4·위상 0, 6박 가동, 8박 교대 */
export const T2_ITEMS: Item[] = editItems(
  MAIN_A_ITEMS,
  [
    [1, 'maknae'],
    [2, 'maknae'],
    [3, 'maknae'],
    [5, 'maknae'],
  ],
  [
    [1, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 2, c: 0 } }],
    [2, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 1, c: 1 } }],
    [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'jawFan' }],
    [5, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
    [6, 'maknae', { type: 'start', wheel: 'jawWheel' }],
  ],
);

export interface RelinkCase {
  id: 'T1' | 'T2';
  title: string;
  items: Item[];
  /** 바꿔 볼 연결 예약(박·배우) */
  entry: { beat: 3; actor: 'maknae' };
  newActuator: 'clamp';
  roleId: 'jaw';
  handoverBeat: 8;
  handoverOk: boolean;
  /** 빨래집게의 자리 */
  clampCell: CellRef;
  why: string[];
}

export const RELINK_CASES: readonly RelinkCase[] = [
  {
    id: 'T1',
    title: 'T1: 못을 턱 부채(2레일·2열)에, 빨래집게는 2레일·1열(해법 A 자리) 연결 안 함 → 집게로 다시 걸면 교대 성공',
    items: T1_ITEMS,
    entry: { beat: 3, actor: 'maknae' },
    newActuator: 'clamp',
    roleId: 'jaw',
    handoverBeat: 8,
    handoverOk: true,
    clampCell: { r: 1, c: 0 },
    why: [
      '3박 못을 빨래집게에 걸면 장치 마스크 = 빨래집게(2레일·1열 = 해법 A 의 CELLS.clampRight)뿐, 턱 부채는 연결 안 돼 빠짐(R-12.6)',
      '턱 바퀴 주기 4·위상 0, 6박 가동 → 7박부터, 8박 c = 0 ∈ pins [0] 발화 → 해법 A 의 8박 교대와 같은 집게 그림자 → 성공(IoU 는 A 의 8박 장치 IoU 와 같음)',
    ],
  },
  {
    id: 'T2',
    title: 'T2: 못을 턱 부채(2레일·2열)에, 빨래집게는 3레일·1열(연결 안 함) → 집게로 다시 걸어도 교대 실패',
    items: T2_ITEMS,
    entry: { beat: 3, actor: 'maknae' },
    newActuator: 'clamp',
    roleId: 'jaw',
    handoverBeat: 8,
    handoverOk: false,
    clampCell: { r: 2, c: 0 },
    why: [
      '3레일(스크린 쪽)은 배율 Zs/z 가 가장 작아 집게 그림자가 턱 목표보다 작다 → 8박에 발화해 열려도(q1) 장치 IoU 가 0.80 에 못 미침 → 실패',
      '검토관 메모의 0.09/0.51 은 같은 자리 집게가 8박에 발화하지 않은(위상 1, smallClampSpareFanItems(1)) 경우의 값. T2 그대로 다시 걸면 위상 0 이라 8박에 발화 —' +
        ' 기대 IoU 는 테스트가 독립 판정기(holdOracle.deviceIoUOracle)로 다시 잰다',
    ],
  },
];

export function blamePlan(items: Item[]): Plan {
  return planOf('main', items);
}
