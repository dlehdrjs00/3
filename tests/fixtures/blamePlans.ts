/**
 * 7단계 반사실 지목(E1·E2 — src/core/blame.ts blameRoleCue·probeRelink) 재현 계획 고정물.
 * 8단계(G1 침입 장치·G2 사전 설치 H = 0·G3 residual·G4 위상 가정 시험·G5 의심 반사실)는 파일 끝 BLAME8_CASES·RELINK_PHASE_CASES(tests/core.rules8.test.ts).
 * 엔진 테스트(tests/core.rules7.test.ts·core.rules8.test.ts)·UX(src/ui/diagnose.ts)·검수(e2e)가 같은 계획과 기대값을 다시 쓰도록 한곳에 둔다.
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
import type { Action, CellRef, FailReason, HandoverChange, HandoverGroup, Plan } from '../../src/core/index';
import { MAIN_A_ITEMS, MAIN_B_ITEMS, REH1_A_ITEMS, REH2_A_ITEMS, SOLUTIONS, editItems, planOf, type Item } from '../../src/levels/solutions';
import { CELLS } from '../../src/levels/stage';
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

export function blamePlan(items: Item[], levelId = 'main'): Plan {
  return planOf(levelId, items);
}

// ═════════════════════════════════════════════════════════════════════════════
// 8단계: 지목 후보 확장(G1 침입 장치 X·G2 사전 설치 역할 H = 0)·잔여 원인(G3 residual)·위상 가정 시험(G4 phaseFix)·의심 반사실(G5)
// 계획 출처: 7단계 검토관 스크립트 phase7/critic/adv7.ts(O3·O4·I1·I2·X1·S1·S3·S4·R1a·R2a)·adv7b.ts(U1·U2)·adv7c.ts(U6·U7)·
// adv7d.ts(T1-위상1)·adv7e.ts(I5). I5R 은 침입 후보 몫(시도 한도) 검사용으로 엔진 담당이 더함.
//
// 기대값은 엔진 출력을 베끼지 않고 규칙에서 손으로 셈했다(근거는 why). 위 규칙 목록에 더해:
//  R-4.4 턱 필수 박 n ≡ 0 (mod 4), 못 pins [0], 몸짓 snap(한 박 안에 열었다 닫기, 지정 서브포즈 q1 활짝·q3 닫힘)
//  · R-7.4 부위 큐 = 창 안 IoU(S∩W, T∩W) — S 는 모든 그림자(연결 안 된 장치 포함)라 D 밖 장치가 창에 그림자를 드리우면 큐 실패
//  · R-5.8·R-12.6 교대·걸쇠 유지는 신호가 걸린 비고정 작동기(+ 역할 소품)만 본다 — 연결 안 된 침입 장치가 있어도 교대는 성공
//  · R-7.4b 잠금 전 걸쇠 유지 검사는 창 안 비고정 작동기가 움직인 빈 박에만 · R-7.5 오차 +4(윤곽 IoU < 0.90 또는 부위 큐 실패)·한도 100(리허설 2 는 20)
//  · 리허설 2 턱은 처음부터 집게·못·가동 중인 바퀴가 맡고 아무 배우도 쥐지 않음(사전 설치 역할) → H = 0.
// 패널이 넘기는 untilBeat = 계획 전체의 첫 실패 박(firstFailure.beat). residual 은 그 박까지 본다.
// ═════════════════════════════════════════════════════════════════════════════

export type BlameVia8 = 'device' | 'intruder';

/** 한 역할의 8단계 기대(blameRoleCue(level, plan, sim, roleId, { untilBeat: firstFailure.beat })) */
export interface RoleBlame8 {
  roleId: 'jaw' | 'tail' | 'wing';
  /** 교대한 배우(사전 설치 역할이면 null) */
  actorId: 'maknae' | 'dul' | 'mat' | null;
  handoverBeat: number;
  failBeat: number;
  failKind: 'required' | 'hold';
  devices: { actuators: string[]; signals: string[]; wheels: string[] };
  intruders: { actuators: string[]; signals: string[]; wheels: string[] };
  /** 후보 전부(박 내림차순, 같은 박이면 계획 순서) */
  candidates: Array<BlameStep & { noop: boolean; via: BlameVia8 }>;
  /** 시험 순서대로 [박, 고쳐짐] */
  tests: Array<[beat: number, fixes: boolean]>;
  culprit: (BlameStep & { via: BlameVia8 }) | null;
  group: { lead: number; restatements: number[] } | null;
  residual: { beat: number; kind: 'required' | 'hold' } | null;
}

/** 8단계 의심 반사실 기대(blameSuspicion(level, plan, sim, failBeat)) */
export interface SuspicionExpect {
  failBeat: number;
  limit: number;
  runs: Array<{ from: number; to: number; added: number; roles: string[] }>;
  peak: { from: number; to: number };
  /** 의심 장치 Z */
  focus: { actuators: string[]; signals: string[]; wheels: string[] };
  /** 시험 순서 앞부분(박·배우·종류) — focus 무리에서 S 직전부터 */
  orderHead: BlameStep[];
  tests: Array<[beat: number, fixes: boolean]>;
  culprit: BlameStep;
  /** culprit 을 뺀 계획의 failBeat 의심 */
  after: number;
}

export interface BlameCase8 {
  id: 'I1' | 'I2' | 'I5' | 'I5R' | 'U1' | 'U2' | 'U6' | 'U7' | 'O3' | 'O4' | 'X1' | 'S1' | 'S3' | 'S4' | 'R1a' | 'R2a';
  title: string;
  levelId: 'main' | 'rehearsal1' | 'rehearsal2';
  items: Item[];
  /** 계획 사전 점검 거부(박·배우·사유) */
  issues: Array<[beat: number, actor: string, reason: string]>;
  /** 계획 전체 첫 실패(패널이 여는 실패) */
  firstFailure: { beat: number; reason: FailReason; roleId?: string };
  /** 지목이 있는 역할들(level.roles 순) */
  roles: RoleBlame8[];
  /** blameRoleCue 가 null 인 역할 */
  nullRoles: string[];
  suspicion: SuspicionExpect | null;
  why: string[];
}

const walkOut8: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
const tuneTail = (period: number, phase: number): Action => ({ type: 'tune', wheel: 'tailWheel', period, phase });

/** I1: A + 20박 둘째 꼬리 부채 설치(3레일·5열) */
export const I1_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [[20, 'dul', { type: 'install', tool: 'tailFan', cell: CELLS.tailFan }]]);
/** I2: A + 20박 둘째 꼬리 부채 설치(2레일·5열) */
export const I2_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [[20, 'dul', { type: 'install', tool: 'tailFan', cell: CELLS.tailCanon }]]);
/** I5: A + 10박 둘째 꼬리 부채 설치(3레일·5열, 교대 전 예비 장치) */
export const I5_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [[10, 'dul', { type: 'install', tool: 'tailFan', cell: CELLS.tailFan }]]);
/** I5R: I5 + 둘째 12·16박 꼬리 바퀴 2·1, 14·18박 2·0(교대 전 짝수 박 — 한 박씩 늦췄다 되돌림, 침입 후보보다 최근인 D 후보 4개) */
export const I5R_ITEMS: Item[] = editItems(I5_ITEMS, [], [
  [12, 'dul', tuneTail(2, 1)],
  [14, 'dul', tuneTail(2, 0)],
  [16, 'dul', tuneTail(2, 1)],
  [18, 'dul', tuneTail(2, 0)],
]);
/** U1: A + 40박 맏이 큰 우산 설치(통로 2레일·3열) */
export const U1_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [[40, 'mat', { type: 'install', tool: 'umbrella', cell: CELLS.pass }]]);
/** U2: A + 20박 둘째 꼬리 부채 설치 + 22박 꼬리 캠 연결(꼬리 바퀴 → 부채, 거부됨) */
export const U2_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [
  [20, 'dul', { type: 'install', tool: 'tailFan', cell: CELLS.tailFan }],
  [22, 'dul', { type: 'attach', tool: 'tailCam', source: 'tailWheel', actuator: 'tailFan' }],
]);
/** U6: A − 9박 맏이 인사 래치 연결 + 9박 맏이 큰 우산 설치(통로) + 12박 인사 래치 연결 — SPEC 의 '광원 가리기' 반대 전략 */
export const U6_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [[9, 'mat']], [
  [9, 'mat', { type: 'install', tool: 'umbrella', cell: CELLS.pass }],
  [12, 'mat', { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' }],
]);
/** U7: A + 20박 맏이 큰 우산 설치(통로) */
export const U7_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [[20, 'mat', { type: 'install', tool: 'umbrella', cell: CELLS.pass }]]);
/** O3: A + 20박 둘째 꼬리 바퀴 정지 + 22박 주기 4·위상 1(각각 단독으로도 해로움) */
export const O3_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [
  [20, 'dul', { type: 'stop', wheel: 'tailWheel' }],
  [22, 'dul', tuneTail(4, 1)],
]);
/** O4: A + 20·22·24박 둘째 꼬리 바퀴 주기 4·위상 0(22·24 는 같은 값 다시 걸기) */
export const O4_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [
  [20, 'dul', tuneTail(4, 0)],
  [22, 'dul', tuneTail(4, 0)],
  [24, 'dul', tuneTail(4, 0)],
]);
/** X1: O12 + 40박 맏이 날개 바퀴 정지(두 역할 동시 고장) */
export const X1_ITEMS: Item[] = [...O12_ITEMS, [40, 'mat', { type: 'stop', wheel: 'wingWheel' }]];
/** S1: A + 20박 둘째 꼬리 바퀴 주기 2·위상 1(짝수 박 발화) */
export const S1_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [[20, 'dul', tuneTail(2, 1)]]);
/** S3: A + 12박 둘째 턱 바퀴 정지 + 20박 꼬리 바퀴 2·1 */
export const S3_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [
  [12, 'dul', { type: 'stop', wheel: 'jawWheel' }],
  [20, 'dul', tuneTail(2, 1)],
]);
/** S4: A + 12박 둘째 턱 바퀴 주기 2·위상 0 + 20박 맏이 날개 바퀴 주기 4·위상 0 */
export const S4_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [
  [12, 'dul', { type: 'tune', wheel: 'jawWheel', period: 2, phase: 0 }],
  [20, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 }],
]);
/** R1a: 리허설 1 A − 9박 막내 퇴장 + 9박 턱 바퀴 정지 + 10박 퇴장 */
export const R1A_ITEMS: Item[] = editItems(REH1_A_ITEMS, [[9, 'maknae']], [
  [9, 'maknae', { type: 'stop', wheel: 'jawWheel' }],
  [10, 'maknae', walkOut8],
]);
/** R2a: 리허설 2 A + 2박 막내 턱 바퀴 정지 */
export const R2A_ITEMS: Item[] = [...REH2_A_ITEMS, [2, 'maknae', { type: 'stop', wheel: 'jawWheel' }]];

const jawDevices = () => ({ actuators: ['clamp'], signals: ['jawNail'], wheels: ['jawWheel'] });
const none = () => ({ actuators: [] as string[], signals: [] as string[], wheels: [] as string[] });
const onlyActuator = (id: string) => ({ actuators: [id], signals: [] as string[], wheels: [] as string[] });
const dev = (beat: number, actor: string, type: BlameKind, noop = false) => ({ beat, actor, type, noop, via: 'device' as const });
const intr = (beat: number, actor: string, type: BlameKind) => ({ beat, actor, type, noop: false, via: 'intruder' as const });
/** 해법 A 의 꼬리·날개 조립 후보(via 'device') */
const A_TAIL8 = A_TAIL.map((c) => ({ ...c, via: 'device' as const }));
const A_WING8 = A_WING.map((c) => ({ ...c, via: 'device' as const }));
/** 해법 A 의 막내 턱 조립 후보(1 설치·2 연결·3 조정·5 가동 — 박 내림차순) */
const A_JAW8 = [dev(5, 'maknae', 'start'), dev(3, 'maknae', 'tune'), dev(2, 'maknae', 'attach'), dev(1, 'maknae', 'install')];

/** 꼬리 부채(연결 안 됨) 침입 — I1·I2·U2 공통 꼬리 기대 */
const tailFanIntruder = (installBeat: number): RoleBlame8 => ({
  roleId: 'tail',
  actorId: 'dul',
  handoverBeat: 19,
  failBeat: 21,
  failKind: 'required',
  devices: tailDevices(),
  intruders: onlyActuator('tailFan'),
  candidates: [intr(installBeat, 'dul', 'install'), ...A_TAIL8],
  tests: [[installBeat, true]],
  culprit: { beat: installBeat, actor: 'dul', type: 'install', via: 'intruder' },
  group: null,
  residual: null,
});
const WHY_FAN =
  '꼬리 부채는 연결 안 된 채 정지 — 교대·걸쇠 유지 장치 마스크엔 안 들지만(R-12.6) 부위 큐는 창 안 모든 그림자를 보므로(R-7.4) 그림자가 꼬리 창에 드는 첫 꼬리 필수 박부터 큐 실패';
const WHY_FIRST45 =
  '첫 실패 45박: 맏이 43박 퇴장 → 잠금 43. 44박(꼬리 빈 박) 걸쇠 유지는 연결 장치(회전팔)·역할 소품만 보아(R-7.4b) 통과, 45박(필수) 창에 부채가 남아 POST_EXIT_CUE(required). 잠금 전 의심은 한도 100 미만(테스트가 확인)';

export const BLAME8_CASES: readonly BlameCase8[] = [
  {
    id: 'I1',
    title: 'I1: A + 20박 둘째 꼬리 부채 설치(3레일·5열)',
    levelId: 'main',
    items: I1_ITEMS,
    issues: [],
    firstFailure: { beat: 45, reason: 'POST_EXIT_CUE', roleId: 'tail' },
    roles: [tailFanIntruder(20)],
    nullRoles: ['jaw', 'wing'],
    suspicion: null,
    why: [
      `20박 설치는 박 끝 적용(R-5.9) → 21박부터 장면에 부채. ${WHY_FAN} → F = 21(required). 19박 교대는 A 그대로 성공: H = 19`,
      'D = 19박 교대 장치(꼬리 회전팔·꼬리 못·꼬리 바퀴). X = 21박 꼬리 창의 D 밖 비고정 작동기 = 꼬리 부채(신호 없음 → 신호·바퀴 없음)',
      '후보(박 < 21): 20 설치(X 에만 닿음 → via intruder) + A 조립 8·6·4·2(D). 가장 최근인 20 을 빼면 A 와 같은 진행 → 21박 통과: culprit = 20(시험 1회)',
      'residual: 20 을 뺀 계획 = A → 45박까지 꼬리 큐 실패 없음 → null',
      WHY_FIRST45,
    ],
  },
  {
    id: 'I2',
    title: 'I2: A + 20박 둘째 꼬리 부채 설치(2레일·5열)',
    levelId: 'main',
    items: I2_ITEMS,
    issues: [],
    firstFailure: { beat: 45, reason: 'POST_EXIT_CUE', roleId: 'tail' },
    roles: [tailFanIntruder(20)],
    nullRoles: ['jaw', 'wing'],
    suspicion: null,
    why: [
      `I1 과 같은 구조(2레일은 배율이 커 그림자가 더 큼). ${WHY_FAN} → H = 19, F = 21, X = 꼬리 부채, culprit = 20 설치(intruder), residual null`,
      WHY_FIRST45,
    ],
  },
  {
    id: 'I5',
    title: 'I5: A + 10박 둘째 꼬리 부채 설치(3레일·5열, 교대 전 예비 장치)',
    levelId: 'main',
    items: I5_ITEMS,
    issues: [],
    firstFailure: { beat: 45, reason: 'POST_EXIT_CUE', roleId: 'tail' },
    roles: [tailFanIntruder(10)],
    nullRoles: ['jaw', 'wing'],
    suspicion: null,
    why: [
      `10박 설치 → 11박부터 부채. 11~19박 꼬리 필수 박 큐는 역할 소품 연기 중에도 실패하지만 교대 전이라 지목 대상(H 뒤) 아님. ${WHY_FAN}`,
      '19박 교대: 장치 마스크 = 연결된 회전팔뿐(부채는 연결 안 됨, R-12.6) → 성공: H = 19. 그 뒤 첫 실패 F = 21(required)',
      'D = 꼬리 회전팔·못·바퀴(7단계 지목은 D 만 보아 8박 가동을 짚었다 — 회귀 반례). X = 꼬리 부채',
      '후보: 10 설치(intruder)가 8·6·4·2 보다 최근 → 첫 시험 → 빼면 A → 21 통과: culprit = 10(시험 1회). residual null',
      WHY_FIRST45,
    ],
  },
  {
    id: 'I5R',
    title: 'I5R: I5 + 둘째 12·16박 꼬리 바퀴 2·1, 14·18박 2·0(침입 후보보다 최근 D 후보 4개 — 침입 후보 몫 검사)',
    levelId: 'main',
    items: I5R_ITEMS,
    issues: [],
    firstFailure: { beat: 45, reason: 'POST_EXIT_CUE', roleId: 'tail' },
    roles: [
      {
        ...tailFanIntruder(10),
        candidates: [dev(18, 'dul', 'tune'), dev(16, 'dul', 'tune'), dev(14, 'dul', 'tune'), dev(12, 'dul', 'tune'), intr(10, 'dul', 'install'), ...A_TAIL8],
        tests: [
          [18, false],
          [16, false],
          [14, false],
          [12, false],
          [10, true],
        ],
      },
    ],
    nullRoles: ['jaw', 'wing'],
    suspicion: null,
    why: [
      '12박 2·1 → 13박 c = (13+1) mod 2 = 0 발화 없음, 14박 발화(빈 박) · 14박 2·0 → 15박부터 원래대로: 꼬리 회전팔 토글이 13 대신 14 로 한 박 늦을 뿐 15박부터 같은 자세. 16·18 도 같음 → 19박 교대 성공(H = 19), F = 21(부채)',
      '네 조정은 모두 상태를 바꿈(noop 아님): 18 을 빼면 16박 2·1 이 남아 19박 발화 없음 → 교대 실패 ✗, 16·14·12 를 빼도 부채가 남아 21 실패 ✗',
      '기본 한도 8: 18·16·14·12 ✗ 다음 10 설치 ✓ → culprit 10(시험 5회). maxSims 4 면 침입 후보 몫 1 을 남기려고 12 를 건너뛰고 10 을 시험(4회) — 한도가 1 이어도 10 만 시험해 찾는다',
      WHY_FIRST45,
    ],
  },
  {
    id: 'U1',
    title: 'U1: A + 40박 맏이 큰 우산 설치(통로 2레일·3열)',
    levelId: 'main',
    items: U1_ITEMS,
    issues: [],
    firstFailure: { beat: 44, reason: 'POST_EXIT_CUE', roleId: 'jaw' },
    roles: [
      {
        roleId: 'jaw',
        actorId: 'maknae',
        handoverBeat: 8,
        failBeat: 44,
        failKind: 'required',
        devices: jawDevices(),
        intruders: onlyActuator('umbrella'),
        candidates: [intr(40, 'mat', 'install'), ...A_JAW8],
        tests: [[40, true]],
        culprit: { beat: 40, actor: 'mat', type: 'install', via: 'intruder' },
        group: null,
        residual: null,
      },
      {
        roleId: 'tail',
        actorId: 'dul',
        handoverBeat: 19,
        failBeat: 41,
        failKind: 'required',
        devices: tailDevices(),
        intruders: onlyActuator('umbrella'),
        candidates: [intr(40, 'mat', 'install'), ...A_TAIL8],
        tests: [[40, true]],
        culprit: { beat: 40, actor: 'mat', type: 'install', via: 'intruder' },
        group: null,
        residual: null,
      },
      {
        roleId: 'wing',
        actorId: 'mat',
        handoverBeat: 39,
        failBeat: 42,
        failKind: 'required',
        devices: wingDevices(),
        intruders: onlyActuator('umbrella'),
        candidates: [intr(40, 'mat', 'install'), ...A_WING8],
        tests: [[40, true]],
        culprit: { beat: 40, actor: 'mat', type: 'install', via: 'intruder' },
        group: null,
        residual: null,
      },
    ],
    nullRoles: [],
    suspicion: null,
    why: [
      '40박 설치 → 41박부터 광원 쪽 통로의 큰 우산(연결 안 됨, 정지) 그림자가 턱·꼬리·날개 창에 듦 → 41(꼬리 필수)·42(날개 필수)·43·44(턱 필수, 44 mod 4 = 0) 큐 실패',
      '맏이 42·43 퇴장 → 잠금 43 → 44박이 잠금 뒤 첫 박이고 턱 필수 박 → 첫 실패 44 POST_EXIT_CUE(턱). (꼬리·날개 44 는 빈 박 걸쇠 유지 — 연결 장치·역할 소품만 보아 통과)',
      '턱: H = 8, F = 44, D = 집게·못·턱 바퀴, X = 우산. 후보 40 설치(intruder) + 막내 5·3·2·1 → 40 을 빼면 A → 44 통과: culprit 40(맏이). 7단계 지목은 "5박 막내 턱 바퀴 가동"이었다',
      '꼬리: H = 19, F = 41 · 날개: H = 39, F = 42 — 둘 다 X = 우산, culprit 40(G6 다른 부위 줄). untilBeat 44 까지 residual 없음',
    ],
  },
  {
    id: 'U2',
    title: 'U2: A + 20박 둘째 꼬리 부채 설치 + 22박 꼬리 캠 연결(거부)',
    levelId: 'main',
    items: U2_ITEMS,
    issues: [[22, 'dul', 'CAM_PERIOD_MISMATCH']],
    firstFailure: { beat: 45, reason: 'POST_EXIT_CUE', roleId: 'tail' },
    roles: [tailFanIntruder(20)],
    nullRoles: ['jaw', 'wing'],
    suspicion: null,
    why: [
      '22박 연결 거부: 꼬리 캠 주기 4 ≠ 꼬리 바퀴 주기 2(A 의 2박 조정) → CAM_PERIOD_MISMATCH. 부채는 연결 안 된 채 → I1 과 같음',
      `${WHY_FAN} → H = 19, F = 21, X = 꼬리 부채, culprit = 20 설치(intruder). 거부된 22 연결은 후보 아님(박 ≥ F 이기도 함). residual null`,
      WHY_FIRST45,
    ],
  },
  {
    id: 'U6',
    title: 'U6: A − 9박 래치 + 9박 맏이 큰 우산 설치(통로) + 12박 래치 — 광원 가리기 반대 전략',
    levelId: 'main',
    items: U6_ITEMS,
    issues: [],
    firstFailure: { beat: 32, reason: 'SUSPICION' },
    roles: [
      {
        roleId: 'jaw',
        actorId: 'maknae',
        handoverBeat: 8,
        failBeat: 12,
        failKind: 'required',
        devices: jawDevices(),
        intruders: onlyActuator('umbrella'),
        candidates: [intr(9, 'mat', 'install'), ...A_JAW8],
        tests: [[9, true]],
        culprit: { beat: 9, actor: 'mat', type: 'install', via: 'intruder' },
        group: null,
        residual: null,
      },
      {
        roleId: 'tail',
        actorId: 'dul',
        handoverBeat: 19,
        failBeat: 21,
        failKind: 'required',
        devices: tailDevices(),
        intruders: onlyActuator('umbrella'),
        candidates: [intr(9, 'mat', 'install'), ...A_TAIL8],
        tests: [[9, true]],
        culprit: { beat: 9, actor: 'mat', type: 'install', via: 'intruder' },
        group: null,
        residual: null,
      },
    ],
    nullRoles: ['wing'],
    suspicion: {
      failBeat: 32,
      limit: 100,
      runs: [
        { from: 5, to: 7, added: 8, roles: ['tail'] },
        { from: 10, to: 32, added: 92, roles: ['jaw', 'tail', 'wing'] },
      ],
      peak: { from: 10, to: 32 },
      focus: {
        actuators: ['clamp', 'tailArm', 'wingArm', 'umbrella'],
        signals: ['jawNail', 'tailNail', 'wingNail'],
        wheels: ['jawWheel', 'tailWheel', 'wingWheel'],
      },
      orderHead: [
        { beat: 9, actor: 'mat', type: 'install' },
        { beat: 8, actor: 'dul', type: 'start' },
        { beat: 8, actor: 'mat', type: 'start' },
      ],
      tests: [[9, true]],
      culprit: { beat: 9, actor: 'mat', type: 'install' },
      after: 8,
    },
    why: [
      '9박 설치 → 10박부터 광원 쪽 통로 칸의 큰 우산 그림자가 윤곽·부위 창을 덮음 → 10박부터 매 박 오차 +4(R-7.5). 의심: 5·7박(A 꼬리 조립) +8 → 8 + 4k ≥ 100 → k = 23 → 32박 SUSPICION',
      'runs: 5–7(꼬리, 5→7 은 꼬리 주기 2 이내라 한 구간, +8) · 10–32(매 박, +92 — 턱 12·16…, 꼬리 홀수 박, 날개 n≡2,3 박 실패). 7→10 은 3박 차이이고 10 에 실패한 역할은 날개뿐(꼬리 차이 3 > 2) → 다른 구간. peak = 10–32, S = 10',
      'Z = 각 역할 창에 닿는 작동기(집게·회전팔 둘·우산) + 교대한 턱·꼬리 장치 + 못·바퀴. focus 후보를 S 직전부터: 9 우산 설치 → 빼면 A 와 같은 그림자(12박 래치는 105박 인사 큐 전이라 무관) → 32박 의심 8 < 100, 실패 없음: culprit 9, after 8(시험 1회)',
      'blameRoleCue(untilBeat 32): 턱 H8 F12(12 mod 4 = 0), 꼬리 H19 F21 — 둘 다 X = 우산, 9박 설치가 가장 최근 후보라 culprit 9(intruder). 날개는 교대(39) 전이라 null',
    ],
  },
  {
    id: 'U7',
    title: 'U7: A + 20박 맏이 큰 우산 설치(통로)',
    levelId: 'main',
    items: U7_ITEMS,
    issues: [],
    firstFailure: { beat: 43, reason: 'SUSPICION' },
    roles: [
      {
        roleId: 'jaw',
        actorId: 'maknae',
        handoverBeat: 8,
        failBeat: 24,
        failKind: 'required',
        devices: jawDevices(),
        intruders: onlyActuator('umbrella'),
        candidates: [intr(20, 'mat', 'install'), ...A_JAW8],
        tests: [[20, true]],
        culprit: { beat: 20, actor: 'mat', type: 'install', via: 'intruder' },
        group: null,
        residual: null,
      },
      {
        roleId: 'tail',
        actorId: 'dul',
        handoverBeat: 19,
        failBeat: 21,
        failKind: 'required',
        devices: tailDevices(),
        intruders: onlyActuator('umbrella'),
        candidates: [intr(20, 'mat', 'install'), ...A_TAIL8],
        tests: [[20, true]],
        culprit: { beat: 20, actor: 'mat', type: 'install', via: 'intruder' },
        group: null,
        residual: null,
      },
      {
        roleId: 'wing',
        actorId: 'mat',
        handoverBeat: 39,
        failBeat: 42,
        failKind: 'required',
        devices: wingDevices(),
        intruders: onlyActuator('umbrella'),
        candidates: [intr(20, 'mat', 'install'), ...A_WING8],
        tests: [[20, true]],
        culprit: { beat: 20, actor: 'mat', type: 'install', via: 'intruder' },
        group: null,
        residual: null,
      },
    ],
    nullRoles: [],
    suspicion: {
      failBeat: 43,
      limit: 100,
      runs: [
        { from: 5, to: 7, added: 8, roles: ['tail'] },
        { from: 21, to: 43, added: 92, roles: ['jaw', 'tail', 'wing'] },
      ],
      peak: { from: 21, to: 43 },
      focus: {
        actuators: ['clamp', 'tailArm', 'wingArm', 'umbrella'],
        signals: ['jawNail', 'tailNail', 'wingNail'],
        wheels: ['jawWheel', 'tailWheel', 'wingWheel'],
      },
      orderHead: [
        { beat: 20, actor: 'mat', type: 'install' },
        { beat: 8, actor: 'dul', type: 'start' },
        { beat: 8, actor: 'mat', type: 'start' },
      ],
      tests: [[20, true]],
      culprit: { beat: 20, actor: 'mat', type: 'install' },
      after: 8,
    },
    why: [
      '20박 설치 → 21박부터 매 박 오차 +4 → 8 + 4·23 = 100 → 43박 SUSPICION. runs 5–7(+8) · 21–43(+92), peak S = 21',
      'S 직전 focus 후보 = 20 우산 설치 → 빼면 A → 43박 의심 8: culprit 20, after 8',
      'blameRoleCue(untilBeat 43): 턱 H8 F24(21 뒤 첫 턱 필수 박), 꼬리 H19 F21, 날개 H39 F42(교대는 연결 장치만 보아 성공) — 모두 X = 우산, culprit 20(intruder)',
    ],
  },
  {
    id: 'O3',
    title: 'O3: A + 20박 꼬리 바퀴 정지 + 22박 주기 4·위상 1(각각 단독으로도 해로움)',
    levelId: 'main',
    items: O3_ITEMS,
    issues: [],
    firstFailure: { beat: 45, reason: 'POST_EXIT_CUE', roleId: 'tail' },
    roles: [
      {
        roleId: 'tail',
        actorId: 'dul',
        handoverBeat: 19,
        failBeat: 21,
        failKind: 'required',
        devices: tailDevices(),
        intruders: none(),
        candidates: [dev(20, 'dul', 'stop'), ...A_TAIL8],
        tests: [[20, true]],
        culprit: { beat: 20, actor: 'dul', type: 'stop', via: 'device' },
        group: null,
        residual: { beat: 23, kind: 'required' },
      },
    ],
    nullRoles: ['jaw', 'wing'],
    suspicion: null,
    why: [
      '20박 정지 → 21박 시작에 멈춤(R-6.2) → 21(필수) 발화 없음: F = 21. 22박 조정은 F 뒤라 후보 아님. 20 정지를 빼면 21박 c = 21 mod 2 = 1 발화 → 통과: culprit 20(시험 1회)',
      'residual: 20 을 뺀 계획에선 22박 조정 4·1 이 23박부터 c = (n+1) mod 4 = 1 ⇔ n ≡ 0 (mod 4) → 23(필수) 발화 없음 → residual = 23(required) — "20박 정지만 빼면 23박에 다시 어긋남"',
      '첫 실패 45: 바퀴가 21박부터 멈춰 회전팔은 19박 뒤 자세로 굳음. 목표는 21~43 홀수 박 12번 토글(짝수) → 43박 뒤 같은 자세 → 44(빈 박, 잠금 뒤) 통과, 45(필수) 목표만 토글 → POST_EXIT_CUE(required)',
    ],
  },
  {
    id: 'O4',
    title: 'O4: A + 20·22·24박 꼬리 바퀴 주기 4·위상 0(22·24 는 같은 값 다시 걸기)',
    levelId: 'main',
    items: O4_ITEMS,
    issues: [],
    firstFailure: { beat: 47, reason: 'POST_EXIT_CUE', roleId: 'tail' },
    roles: [
      {
        roleId: 'tail',
        actorId: 'dul',
        handoverBeat: 19,
        failBeat: 23,
        failKind: 'required',
        devices: tailDevices(),
        intruders: none(),
        candidates: [dev(22, 'dul', 'tune', true), dev(20, 'dul', 'tune'), ...A_TAIL8],
        tests: [
          [20, false],
          [8, false],
          [6, false],
          [4, false],
          [2, false],
        ],
        culprit: null,
        group: { lead: 20, restatements: [22, 24] },
        residual: null,
      },
    ],
    nullRoles: ['jaw', 'wing'],
    suspicion: null,
    why: [
      '20박 조정 → 21박부터 c = n mod 4, pins [1] → n ≡ 1 (mod 4) 에만 발화: 21 통과, 23(필수) 발화 없음: F = 23(required)',
      '22박 조정은 22박 시작 상태(4·0)와 같은 값 → noop. 24 도 같은 값이지만 박 ≥ F 라 후보 아님',
      '20 만 빼면 22박 조정이 2·0 → 4·0 으로 바꾸는 진짜 조정이 되어 23 발화 없음 ✗. 8·6·4·2 는 조립 행동 ✗(WHY_SETUP_FAIL) → culprit 없음(시험 5회)',
      '묶음(6회째): 20 + F 전 재진술 22 + F 뒤 재진술 24(24 < untilBeat 47) — 묶음 시험은 F 까지라 20·22 만으로 23 통과, 24 는 residual 이어 가기에서 빠짐 → culpritGroup = 20 + [22, 24]',
      'residual: 20·22·24 를 모두 빼면 A → 47박까지 꼬리 실패 없음 → null. (대조: 24 를 남기면 25박부터 4·0 → 25 발화·27 발화 없음 → residual 27 — 테스트가 처음부터 확인)',
      '첫 실패 47: 21박부터 회전팔은 n ≡ 1 (mod 4) 에만 토글(21·25·…·41 여섯 번), 목표는 21~43 홀수 박 12번 → 43박 뒤 같은 자세 → 44 통과, 45 둘 다 토글 통과, 46 통과, 47 목표만 토글 → POST_EXIT_CUE(required)',
    ],
  },
  {
    id: 'X1',
    title: 'X1: O12 + 40박 맏이 날개 바퀴 정지(두 역할 동시 고장)',
    levelId: 'main',
    items: X1_ITEMS,
    issues: [],
    firstFailure: { beat: 44, reason: 'POST_EXIT_CUE', roleId: 'tail' },
    roles: [
      {
        roleId: 'tail',
        actorId: 'dul',
        handoverBeat: 19,
        failBeat: 31,
        failKind: 'required',
        devices: tailDevices(),
        intruders: none(),
        candidates: [dev(30, 'dul', 'stop'), ...A_TAIL8],
        tests: [[30, true]],
        culprit: { beat: 30, actor: 'dul', type: 'stop', via: 'device' },
        group: null,
        residual: null,
      },
      {
        roleId: 'wing',
        actorId: 'mat',
        handoverBeat: 39,
        failBeat: 42,
        failKind: 'required',
        devices: wingDevices(),
        intruders: none(),
        candidates: [dev(40, 'mat', 'stop'), ...A_WING8],
        tests: [[40, true]],
        culprit: { beat: 40, actor: 'mat', type: 'stop', via: 'device' },
        group: null,
        residual: null,
      },
    ],
    nullRoles: ['jaw'],
    suspicion: null,
    why: [
      '꼬리: O12 그대로 — 30 정지 → 31(필수) 발화 없음: H19 F31, culprit 30. residual: 30 을 빼면 32박 가동이 "이미 가동 중"으로 거부되고 2·0 그대로 → 44박까지 꼬리 실패 없음 → null',
      '날개: M13 과 같음 — 40 정지 → 41박부터 멈춤 → 42(필수) 쌍못 발화 없음: H39 F42, culprit 40(맏이). residual(44 까지): 40 을 빼면 A → null',
      '첫 실패 44: O12 와 같은 꼬리 걸쇠 유지(멈춘 채 틀린 자세, moved=false). 날개 42·43 실패는 잠금 전 오차만 — 패널 실패 박 44 까지 날개도 어긋남(G6 다른 부위 줄)',
    ],
  },
  {
    id: 'S1',
    title: 'S1: A + 20박 둘째 꼬리 바퀴 주기 2·위상 1(짝수 박 발화)',
    levelId: 'main',
    items: S1_ITEMS,
    issues: [],
    firstFailure: { beat: 43, reason: 'SUSPICION' },
    roles: [
      {
        roleId: 'tail',
        actorId: 'dul',
        handoverBeat: 19,
        failBeat: 21,
        failKind: 'required',
        devices: tailDevices(),
        intruders: none(),
        candidates: [dev(20, 'dul', 'tune'), ...A_TAIL8],
        tests: [[20, true]],
        culprit: { beat: 20, actor: 'dul', type: 'tune', via: 'device' },
        group: null,
        residual: null,
      },
    ],
    nullRoles: ['jaw', 'wing'],
    suspicion: {
      failBeat: 43,
      limit: 100,
      runs: [
        { from: 5, to: 7, added: 8, roles: ['tail'] },
        { from: 21, to: 43, added: 92, roles: ['tail'] },
      ],
      peak: { from: 21, to: 43 },
      focus: tailDevices(),
      orderHead: [
        { beat: 20, actor: 'dul', type: 'tune' },
        { beat: 8, actor: 'dul', type: 'start' },
        { beat: 6, actor: 'dul', type: 'attach' },
        { beat: 4, actor: 'dul', type: 'install' },
        { beat: 2, actor: 'dul', type: 'tune' },
        { beat: 9, actor: 'mat', type: 'attach' },
      ],
      tests: [[20, true]],
      culprit: { beat: 20, actor: 'dul', type: 'tune' },
      after: 8,
    },
    why: [
      '20박 조정 → 21박부터 c = (n+1) mod 2 = 1 ⇔ n 짝수 → 홀수 필수 박엔 발화 없음(21 = F), 짝수 빈 박에 발화(움직임 → 잠금 전 걸쇠 유지 검사 실패, R-7.4b)',
      '의심: 5·7 +8, 21~43 매 박 +4(홀수 = 필수 큐, 짝수 = 걸쇠 유지) → 8 + 92 = 100 → 43박 SUSPICION. runs 5–7 · 21–43(꼬리), peak S = 21',
      'Z = 꼬리 장치(회전팔·못·꼬리 바퀴). focus 를 S 직전부터(20·8·6·4·2), 그다음 나머지(9 래치…) → 20 조정을 빼면 A → 43박 의심 8: culprit 20, after 8 — blameRoleCue 꼬리 culprit(20)과 같음(UI (1) 갈래 유지)',
    ],
  },
  {
    id: 'S3',
    title: 'S3: A + 12박 둘째 턱 바퀴 정지 + 20박 꼬리 바퀴 2·1',
    levelId: 'main',
    items: S3_ITEMS,
    issues: [],
    firstFailure: { beat: 41, reason: 'SUSPICION' },
    roles: [
      {
        roleId: 'jaw',
        actorId: 'maknae',
        handoverBeat: 8,
        failBeat: 16,
        failKind: 'required',
        devices: jawDevices(),
        intruders: none(),
        candidates: [dev(12, 'dul', 'stop'), ...A_JAW8],
        tests: [[12, true]],
        culprit: { beat: 12, actor: 'dul', type: 'stop', via: 'device' },
        group: null,
        residual: null,
      },
      {
        roleId: 'tail',
        actorId: 'dul',
        handoverBeat: 19,
        failBeat: 21,
        failKind: 'required',
        devices: tailDevices(),
        intruders: none(),
        candidates: [dev(20, 'dul', 'tune'), ...A_TAIL8],
        tests: [[20, true]],
        culprit: { beat: 20, actor: 'dul', type: 'tune', via: 'device' },
        group: null,
        residual: null,
      },
    ],
    nullRoles: ['wing'],
    suspicion: {
      failBeat: 41,
      limit: 100,
      runs: [
        { from: 5, to: 7, added: 8, roles: ['tail'] },
        { from: 16, to: 41, added: 92, roles: ['jaw', 'tail'] },
      ],
      peak: { from: 16, to: 41 },
      focus: { actuators: ['clamp', 'tailArm'], signals: ['jawNail', 'tailNail'], wheels: ['jawWheel', 'tailWheel'] },
      orderHead: [{ beat: 12, actor: 'dul', type: 'stop' }],
      tests: [[12, true]],
      culprit: { beat: 12, actor: 'dul', type: 'stop' },
      after: 92,
    },
    why: [
      '턱: 12 정지(둘째 — 엉덩 열 자리에서 턱 바퀴(3레일·3열)에 손이 닿음) → 13박부터 멈춤 → 16(턱 필수, 16 mod 4 = 0) 발화 없음: H8 F16, culprit 12(시험 1회), residual(41 까지) null',
      '꼬리: S1 과 같음 → H19 F21 culprit 20, residual null',
      '의심: 5·7 +8 · 16·20(턱) +8 · 21~41 매 박 +4(21박 × 4 = 84) → 100 → 41박 SUSPICION. runs: 5–7 · 16–41(16→20 은 턱 주기 4 이내, 20→21 연속; +92). peak S = 16',
      'focus 를 S 직전부터 → 12 정지를 빼면 턱은 정상, 꼬리만 21~41 +84 → 41박 의심 92 < 100·실패 없음: culprit 12, after 92(한도 바로 아래 — 꼬리 20 조정도 원인. UI 는 (1) 역할 큐 culprit 과 G6 다른 부위 줄을 먼저 씀)',
    ],
  },
  {
    id: 'S4',
    title: 'S4: A + 12박 둘째 턱 바퀴 2·0 + 20박 맏이 날개 바퀴 4·0',
    levelId: 'main',
    items: S4_ITEMS,
    issues: [
      [42, 'mat', 'REQUIRED_BEAT_CONFLICT'],
      [43, 'mat', 'REQUIRED_BEAT_CONFLICT'],
    ],
    firstFailure: { beat: 41, reason: 'SUSPICION' },
    roles: [
      {
        roleId: 'jaw',
        actorId: 'maknae',
        handoverBeat: 8,
        failBeat: 14,
        failKind: 'hold',
        devices: jawDevices(),
        intruders: none(),
        candidates: [dev(12, 'dul', 'tune'), ...A_JAW8],
        tests: [[12, true]],
        culprit: { beat: 12, actor: 'dul', type: 'tune', via: 'device' },
        group: null,
        residual: null,
      },
    ],
    nullRoles: ['tail', 'wing'],
    suspicion: {
      failBeat: 41,
      limit: 100,
      runs: [
        { from: 5, to: 7, added: 8, roles: ['tail'] },
        { from: 14, to: 18, added: 8, roles: ['jaw'] },
        { from: 21, to: 41, added: 84, roles: ['jaw', 'wing'] },
      ],
      peak: { from: 21, to: 41 },
      focus: {
        actuators: ['clamp', 'tailArm', 'wingArm'],
        signals: ['jawNail', 'tailNail', 'wingNail'],
        wheels: ['jawWheel', 'tailWheel', 'wingWheel'],
      },
      orderHead: [
        { beat: 20, actor: 'mat', type: 'tune' },
        { beat: 12, actor: 'dul', type: 'tune' },
      ],
      tests: [[20, true]],
      culprit: { beat: 20, actor: 'mat', type: 'tune' },
      after: 36,
    },
    why: [
      '턱: 12 조정 → 13박부터 c = n mod 2 ∈ {0} ⇔ n 짝수 → 14(턱 빈 박) 발화 → 창 안 집게가 움직여 걸쇠 유지 검사 실패: H8 F14(hold), culprit 12, residual null(이후 14·18·…·38 이 같은 이유)',
      '날개: 20 조정 4·0 → 21박부터 c = n mod 4 ∈ {0,1} ⇔ n ≡ 0,1 (빈 박)에 발화, 필수 박(≡2,3)엔 발화 없음 → 39박 교대 실패 → H 없음 → null. 맏이는 날개를 쥔 채 42·43(날개 필수 박) 퇴장 거부. 꼬리는 실패 없음 → null',
      '의심: 5·7 +8 · 14·18(턱) +8 · 21~41 매 박 +4(+84: 날개 빈 박 움직임·필수 박 미발화, 턱 n≡2 박) → 100 → 41박 SUSPICION. 18→21 은 3박 차이이고 21 에 실패한 역할은 날개뿐 → 다른 구간. peak 21–41, S = 21',
      'focus 를 S 직전부터: 20 날개 조정 → 빼면 날개 정상, 턱만 14·18·22·26·30·34·38 → 8 + 28 = 36 < 100: culprit 20(맏이), after 36',
    ],
  },
  {
    id: 'R1a',
    title: 'R1a: 리허설 1 A − 9박 퇴장 + 9박 막내 턱 바퀴 정지 + 10박 퇴장',
    levelId: 'rehearsal1',
    items: R1A_ITEMS,
    issues: [],
    firstFailure: { beat: 12, reason: 'POST_EXIT_CUE', roleId: 'jaw' },
    roles: [
      {
        roleId: 'jaw',
        actorId: 'maknae',
        handoverBeat: 8,
        failBeat: 12,
        failKind: 'required',
        devices: jawDevices(),
        intruders: none(),
        candidates: [dev(9, 'maknae', 'stop'), dev(5, 'maknae', 'start'), dev(3, 'maknae', 'tune'), dev(2, 'maknae', 'attach'), dev(1, 'maknae', 'shift')],
        tests: [[9, true]],
        culprit: { beat: 9, actor: 'maknae', type: 'stop', via: 'device' },
        group: null,
        residual: null,
      },
    ],
    nullRoles: [],
    suspicion: null,
    why: [
      '리허설 1: 1 집게 옮기기(3레일 → 2레일·1열)·2 못·3 위상 0·5 가동·8 교대. 9 정지 → 10박부터 멈춤 → 12(필수) 발화 없음: H8 F12, culprit 9(시험 1회)',
      '막내 10박 퇴장 → 잠금 10. 11(빈 박) 걸쇠 유지: 집게는 8박 snap 뒤 닫힘, 목표도 닫힘 → 통과. 12 → POST_EXIT_CUE(required). residual(untilBeat 12 = F) null',
    ],
  },
  {
    id: 'R2a',
    title: 'R2a: 리허설 2 A + 2박 막내 턱 바퀴 정지(사전 설치 역할 H = 0)',
    levelId: 'rehearsal2',
    items: R2A_ITEMS,
    issues: [],
    firstFailure: { beat: 8, reason: 'POST_EXIT_CUE', roleId: 'jaw' },
    roles: [
      {
        roleId: 'jaw',
        actorId: null,
        handoverBeat: 0,
        failBeat: 4,
        failKind: 'required',
        devices: jawDevices(),
        intruders: none(),
        candidates: [dev(2, 'maknae', 'stop')],
        tests: [[2, true]],
        culprit: { beat: 2, actor: 'maknae', type: 'stop', via: 'device' },
        group: null,
        residual: null,
      },
    ],
    nullRoles: ['wing'],
    suspicion: null,
    why: [
      '리허설 2 턱은 처음부터 집게(2레일·1열)·못·가동 중인 턱 바퀴(주기 4·위상 0)가 맡고 아무 배우도 쥐지 않음 → H = 0, D = 0박 상태의 연결 장치(집게·못·턱 바퀴)',
      '2 정지(막내 자리 3레일·2열에서 턱 바퀴 3레일·3열에 손이 닿음) → 3박부터 멈춤 → 4(턱 필수) 발화 없음: F = 4(required). 후보는 2 정지 하나 → 빼면 4 발화·통과: culprit 2(막내)',
      '첫 실패 8: 막내 7박 퇴장 → 잠금 7(마감 배우는 막내뿐) → 8(턱 필수) POST_EXIT_CUE. 4박 실패는 잠금 전 오차 +4 뿐(한도 20). 날개는 맏이가 계속 쥠(교대 없음) → null. residual(8 까지) null',
    ],
  },
];

/** T1-위상1(T1P1): T1 의 5박 턱 바퀴 위상 0 → 1(집게는 해법 A 와 같은 2레일·1열, 못은 턱 부채에) */
export const T1P1_ITEMS: Item[] = editItems(T1_ITEMS, [[5, 'maknae']], [[5, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 1 }]]);

export interface RelinkPhaseCase {
  id: 'T1P1' | 'T1' | 'T2';
  title: string;
  items: Item[];
  handoverOk: boolean;
  phaseFix: { wheel: 'jawWheel'; period: 4; phase: number } | null;
  anySubposeOk: boolean;
  /** phaseFix 를 실제 계획으로: 이 (박, 배우)에 '조정(주기 그대로·위상 p)'을 넣고 3박 못을 집게로 → 교대 성공 */
  realTune: { beat: number; actor: 'maknae' } | null;
  why: string[];
}

export const RELINK_PHASE_CASES: readonly RelinkPhaseCase[] = [
  {
    id: 'T1P1',
    title: 'T1-위상1: 3박 못을 빨래집게로 다시 걸어도 위상 1 이면 8박 교대 실패 → 위상 0 가정이면 성공',
    items: T1P1_ITEMS,
    handoverOk: false,
    phaseFix: { wheel: 'jawWheel', period: 4, phase: 0 },
    anySubposeOk: true,
    realTune: { beat: 7, actor: 'maknae' },
    why: [
      '6박 가동 → 7박부터, 위상 1: c = (n+1) mod 4 ∈ pins [0] ⇔ n ≡ 3 → 7박 발화(snap), 8박 발화 없음 → 8박 집게가 닫힌 채: q1(활짝이어야 함) IoU 낮음, q3(닫힘) 은 맞음 → handoverOk false, anySubposeOk true',
      '8박 시작 상태에서 위상 p: c = (8+p) mod 4 = 0 ⇔ p = 0 → 위상 0 이 처음 성공(0..3 오름차순) → phaseFix {턱 바퀴, 주기 4, 위상 0}. 8박에 발화하면 T1(해법 A 자리 집게)과 같은 교대',
      '실제 계획: 막내 7박(턱 빈 박, T1 에서 비어 있음)에 "턱 바퀴 주기 4·위상 0" 조정 → 박 끝 적용(R-5.9)이라 8박 시작 위상 0 = 가정과 같은 상태 → 처음부터 시뮬레이션해도 8박 교대 성공',
    ],
  },
  {
    id: 'T1',
    title: 'T1: 다시 걸면 바로 성공 → phaseFix 없음',
    items: T1_ITEMS,
    handoverOk: true,
    phaseFix: null,
    anySubposeOk: true,
    realTune: null,
    why: ['위상 0 이라 8박 발화 → 해법 A 와 같은 교대 성공. 위상 가정 시험은 교대가 실패할 때만'],
  },
  {
    id: 'T2',
    title: 'T2: 3레일 집게(작은 그림자) — 어느 위상도 모자람',
    items: T2_ITEMS,
    handoverOk: false,
    phaseFix: null,
    anySubposeOk: false,
    realTune: null,
    why: [
      '위상 0 에서 이미 8박 발화하지만 3레일 집게 그림자가 작아 q1·q3 모두 < 0.80 → anySubposeOk false',
      '위상 1·2·3 은 c = (8+p) mod 4 ≠ 0 → 8박 발화 없음 → 집게가 닫힌 채라 q1 은 더 나쁨 → phaseFix null(UI: T2 문구 그대로)',
    ],
  },
];

// ═════════════════════════════════════════════════════════════════════════════
// 8단계 보완: 처방 따라하기 검증(phase8/follow)의 막는 결함 B1·B2 와 개선 I-c 재현 계획(같은 변이를 기준 해법 항목으로 다시 적음).
//  B1 = 의심 반사실이 '실패한 교대의 장치 자체'를 빼라고 처방(따르면 교대가 영영 불가) → 교대 보존 검사 + 값 바꾸기·넣기 가정 시험
//  B2 = 멈춘 바퀴 교대 처방 '교대 전 박에 바퀴 가동'을 계산 없이 단정(토글 홀짝·위상이 틀리면 따라도 같은 실패) → probeWheelStart
//  I-c = 의심 (1) 갈래 역할 큐 culprit 이 의심을 내리지 못함 → culpritSuspicion 으로 확인해 아니면 (2) 로
// 손 셈 근거(위 R-6.2·R-6.3 에 더해): 해법 B 꼬리 = 꼬리 부채(toggle 아닌 캠 — 절대 자세 profile[c])·꼬리 캠(주기 4), 2박 꼬리 바퀴 주기 4·위상 0,
//  10박 가동, 15박 교대. 캠은 c = (n + 위상) mod 4 의 자세를 그대로 그리므로 위상이 틀리면 매 박 자세가 목표에서 어긋난다(꼬리 큐·걸쇠 유지 실패).
//  꼬리 바퀴 기본값은 주기 4·위상 1(stage), 날개 바퀴 기본값 주기 4·위상 0.
// ═════════════════════════════════════════════════════════════════════════════

/** B1 (M-main-81068): 해법 B 의 둘째 2박 꼬리 바퀴 조정을 주기 4·위상 3 으로(위상 하나만 틀림) — 32박 SUSPICION */
export const B1_PHASE_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [[2, 'dul']], [[2, 'dul', tuneTail(4, 3)]]);
/** B1 (M-main-81004·81067 꼴): 해법 B 에서 둘째 2박 꼬리 바퀴 조정을 뺌(기본값 4·1 로 돎) */
export const B1_NOTUNE_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [[2, 'dul']]);
/** B1 (M-main-81043): 해법 B 의 맏이 1박 날개 부채를 3레일·2열 대신 2레일·3열에 설치 — 다른 배우(둘째)의 꼬리 부채 설치를 짚던 사례 */
export const B1_WINGCELL_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [[1, 'mat']], [[1, 'mat', { type: 'install', tool: 'wingFan', cell: { r: 1, c: 2 } }]]);
/** B1 (M-main-81003): 해법 A 에서 맏이 5박 날개 바퀴 조정(4·2)을 뺌 — '8박 가동을 빼거나…'를 짚던 사례 */
export const B1_WINGTUNE_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [[5, 'mat']]);
/** B2 (M-main-81037): 해법 A 에서 둘째 8박 꼬리 바퀴 가동을 뺌 — 19박 꼬리 교대 실패(바퀴가 멈춘 꼬리 회전팔) */
export const B2_NOSTART_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [[8, 'dul']]);
/** B2 (M-r1-82014): 리허설 1 해법 A 의 3박 턱 바퀴 조정 4·0 → 4·3 + 6박 막내 턱 바퀴 정지 — 8박 턱 교대 실패 */
export const B2_REH1_ITEMS: Item[] = editItems(REH1_A_ITEMS, [[3, 'maknae']], [
  [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 3 }],
  [6, 'maknae', { type: 'stop', wheel: 'jawWheel' }],
]);
/** B2 (T1-미가동, 7단계 검토관 적대 사례): T1(못을 턱 부채(2레일·2열)에 건 계획)에서 6박 턱 바퀴 가동을 뺌 */
export const B2_T1_NOSTART_ITEMS: Item[] = editItems(T1_ITEMS, [[6, 'maknae']]);
/** I-c (M-main-81012): 해법 B + 둘째 12박 꼬리 부채를 1레일·5열로 옮기기 + 맏이 21박 턱 바퀴 정지 — 34박 SUSPICION */
export const IC_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [], [
  [12, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 0, c: 4 } }],
  [21, 'mat', { type: 'stop', wheel: 'jawWheel' }],
]);

/**
 * B1·B2·I-c 기대값(손 셈 — why). 엔진 출력이 아니라 규칙에서 정한 값이며, 테스트는 처방을 적용한 계획을 처음부터 simulate 해 다시 확인한다.
 */
export const SUPP8_WHY = {
  B1_PHASE: [
    '꼬리 캠 c = (n + 3) mod 4: 해법 B(위상 0)와 다른 자세 → 10박 가동 뒤 매 박 꼬리 큐·걸쇠 유지 실패(오차 +4) → 32박 의심 100',
    '4박 꼬리 부채 설치를 빼면 꼬리 창에 장치가 없어 15박 교대 전까지 둘째가 손으로 맞게 연기 → 32박까지 의심은 한도 미만이지만 15박 교대는 장치가 없어 실패(교대 보존 검사에 걸림)',
    '2박 조정을 위상 0 으로 바꾸면 해법 B 그대로 → 15박 교대 성공·끝까지 성공(위상 0..3 오름차순 중 처음)',
  ],
  B1_NOTUNE: ['조정이 없으면 기본 위상 1 → 위와 같은 꼴. 빈 칸(둘째 2박)에 주기 4·위상 0 조정을 넣으면 해법 B 그대로'],
  B1_WINGCELL: [
    '날개 부채를 2레일·3열에 두면 그림자가 꼬리·날개 창 모두에 어긋나게 듦 → 15박 꼬리·31박 날개 교대 실패, 의심 누적',
    '설치를 빼면 날개 교대 장치가 없어짐(교대 보존 검사에 걸림). 설치 칸을 3레일·2열(해법 B 자리)로 바꾸면 해법 B 그대로 → 두 교대 모두 성공',
  ],
  B1_WINGTUNE: ['날개 바퀴가 기본 위상 0 으로 돌면 c = n mod 4 ∈ {0,1}(쌍못) ⇔ n ≡ 0,1 — 날개 필수 박(n ≡ 2,3)과 어긋남 → 9박부터 날개 큐 실패', '8박 가동 전 빈 칸에 주기 4·위상 2 조정을 넣으면 해법 A 와 같은 발화'],
  B2_NOSTART: [
    '꼬리 회전팔은 toggle(발화마다 반대 자세), 바퀴 주기 2·위상 0 → 가동 뒤 홀수 박마다 발화. 19박 교대 = 19박에 발화해 목표 자세로 가야 함',
    's 박에 가동하면 s+1 박부터 홀수 박 발화: s+1..19 의 홀수 박 수 = (19 − s)/2 올림. 해법 A(8박 가동)는 9..19 의 6번 → 짝수 번',
    '18박 가동: 19 한 번(홀수 번) → 자세가 반대 → 교대 실패. 16박: 17·19 두 번(짝수) → 성공. 가장 늦은 성공 박 = 16(12·8 도 성공, 18·14·10 은 홀수 번이라 실패)',
  ],
  B2_REH1: [
    '위상 3: 턱 못 pins [0] → c = (n+3) mod 4 = 0 ⇔ n ≡ 1 — 6박 정지 전 5박(n ≡ 1) 발화 snap, 8박엔 바퀴가 멈춰 발화 없음',
    '가동만 넣으면(7박 — 6박 정지 뒤 빈 박): 8박 c = (8+3) mod 4 = 3 ≠ 0 → 발화 없음 → 실패. 3박 조정을 위상 0 으로 + 7박 가동 → 8박 c = 0 발화 → 성공',
  ],
  B2_T1_NOSTART: ['못이 걸린 턱 부채(2레일·2열)는 목표와 거의 안 겹침(T1) → 가동만으로는 실패. 3박 못을 빨래집게(2레일·1열)로 옮겨 걸고 7박 가동 → 8박 발화(위상 0) → T1 의 다시 걸기와 같은 교대 성공'],
  IC: [
    '12박 꼬리 부채를 1레일·5열로 옮기면 꼬리 그림자가 어긋나 13박부터 꼬리 큐 실패(오차 대부분), 21박 턱 정지는 24박 턱 큐만 어긋나게 함',
    '21박 정지를 빼도 꼬리 오차가 그대로라 34박 의심 ≥ 100 → (1) 턱 culprit 은 의심을 못 내림 → (2) 12박 옮기기를 빼면 34박까지 의심 < 100',
  ],
} as const;

// ═════════════════════════════════════════════════════════════════════════════
// 9단계: 8단계 완결성 검토관 공백 H1~H5 재현 계획(tests/core.rules9.test.ts — 기대값은 규칙에서 손으로 셈, 근거는 why).
//  H1 = 교대 보존 검사의 교대 장치가 위상에 묶여(교대 박에 창 밖이면 빠짐) 의심 반사실이 교대를 앞둔 장치의 연결을 빼라고 함(R144·R155·R31)
//  H2 = 패널 공유 예산(지연 최악 case117·case174·worst-main-A-7·case24)
//  H3 = 가장 흔한 단일 실수(바퀴 위상 하나) 교대 실패 → blameHandover(wingphase 대표·main-wrong-phase)
//  H4 = 위상 가정 처방을 실제 계획 편집으로 확인(phaseFixAt)
//  H5 = 잠금 뒤 걸쇠 유지 moved=true 패널도 반사실 지목(R1b·R1d·R2b·main-double-yawn — 값 바꾸기 culpritChange)
// 쓰인 규칙(앞 절에 더해): R-12.9 같은 박 같은 작동기 연결은 level.actors 순(막내 → 둘째 → 맏이)으로 앞선 배우가 이기고 뒤는 ACTUATOR_ALREADY_LINKED,
//  R-6.4 캠이 구동하면(바퀴 가동 중) 캠 profile[c] 가 자세를 정하고 못 발화는 무시, 턱 못 pins [0]·snap, 쌍못 pins [0,1]·toggle(날개 회전팔),
//  종합 무대 바퀴 기본값 턱 4·2 · 꼬리 4·1 · 날개 4·0(모두 멈춤), 허용 주기 [2, 4]. 리허설 1 턱 바퀴 기본 4·2, 막내 마감 16.
// ═════════════════════════════════════════════════════════════════════════════

const tuneW = (wheel: string, period: number, phase: number): Action => ({ type: 'tune', wheel, period, phase });
const walkOutA: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };

/** H1 R144(검토관 case144.json): 해법 B + 6 막내 못(턱 바퀴→꼬리 부채) + 7 막내 날개 바퀴 4·3 + 13 맏이 턱 바퀴 4·1 → 30박 SUSPICION */
export const R144_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [], [
  [6, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'tailFan' }],
  [7, 'maknae', tuneW('wingWheel', 4, 3)],
  [13, 'mat', tuneW('jawWheel', 4, 1)],
]);
/** H1 R155(검토관 case155.json): 해법 B + 7 막내 날개 바퀴 4·3 + 29 맏이 턱 바퀴 4·1 → 41박 SUSPICION */
export const R155_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [], [
  [7, 'maknae', tuneW('wingWheel', 4, 3)],
  [29, 'mat', tuneW('jawWheel', 4, 1)],
]);
/** H1 R31(검토관 case31.json): 해법 B + 9 막내 날개 바퀴 4·3 + 14 둘째 꼬리 부채 1레일·5열로 옮기기 + 17 맏이 날개 바퀴 4·0 → 33박 SUSPICION */
export const R31_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [], [
  [9, 'maknae', tuneW('wingWheel', 4, 3)],
  [14, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 0, c: 4 } }],
  [17, 'mat', tuneW('wingWheel', 4, 0)],
]);

export interface B1PhaseCase {
  id: 'R144' | 'R155' | 'R31';
  title: string;
  items: Item[];
  /** 첫 실패(SUSPICION) 박 */
  failBeat: number;
  /** 원래 계획에서 성공·실패한 교대(손 셈) */
  handovers: Array<{ roleId: 'jaw' | 'tail' | 'wing'; beat: number; ok: boolean }>;
  /** 대기 중 날개 교대(31박)의 위상 무관 교대 장치 — 해법 B 날개 조립 그대로(위상만 틀림) */
  wingDevices: { actuators: string[]; signals: string[]; wheels: string[] };
  /** 8단계 의심 culprit(교대를 앞둔 날개 장치의 연결 빼기 — B1 재발) */
  old: { beat: number; actor: string; type: BlameKind };
  /** 의심 culprit 이 될 수 있는 계획 항목(이 계획에 더한 실수들) — 그 밖의 해법 B 항목은 빼면 교대가 깨지므로 아님 */
  mistakes: Array<[beat: number, actor: string]>;
  why: string[];
}

const B_WING_DEVICES = () => ({ actuators: ['wingFan'], signals: ['wingCam'], wheels: ['wingWheel'] });

export const B1_PHASE_CASES: readonly B1PhaseCase[] = [
  {
    id: 'R144',
    title: 'R144: 해법 B + 6 막내 못→꼬리 부채 + 7 막내 날개 4·3 + 13 맏이 턱 4·1',
    items: R144_ITEMS,
    failBeat: 30,
    handovers: [
      { roleId: 'jaw', beat: 8, ok: true },
      { roleId: 'tail', beat: 15, ok: false },
      { roleId: 'wing', beat: 31, ok: false },
    ],
    wingDevices: B_WING_DEVICES(),
    old: { beat: 4, actor: 'mat', type: 'attach' },
    mistakes: [
      [6, 'maknae'],
      [7, 'maknae'],
      [13, 'mat'],
    ],
    why: [
      '6박: 막내(못→꼬리 부채)와 둘째(꼬리 캠→꼬리 부채)가 같은 작동기에 연결 → 배우 순(막내 먼저)으로 막내가 이기고 둘째 캠 연결은 거부(R-12.9) → 꼬리 부채가 턱 바퀴 못으로 snap → 15박 꼬리 교대 실패',
      '7박 막내 날개 바퀴 4·3(5박 맏이 4·2 를 덮음) → 날개 캠 c = (n+3) mod 4 가 해법 B 와 한 칸 어긋남 → 31박에 날개 부채가 창 밖 자세 → 31박 날개 교대 실패. 13박 맏이 턱 4·1 → 턱 캠 어긋남(턱 큐 오차)',
      '위상 무관 날개 장치(31박): 날개 부채(3레일·2열)는 날개 캠으로 날개 바퀴에 연결된 채 — 날개 바퀴 위상 2 가정이면 해법 B 와 같은 자세로 창에 닿음 → {날개 부채, 날개 캠, 날개 바퀴}',
      '8단계는 실제 31박 장면만 보아 장치 집합이 비어 보호가 꺼짐 → 4박 맏이 날개 캠 연결 빼기를 culprit 으로 짚음(따르면 날개 부채가 연결 안 된 채라 31박 교대 영영 불가)',
      '9단계: 그 빼기는 날개 장치에 닿고 31박 교대를 성립시키지 못함 → 교대 보존 검사에 걸림. culprit 은 더한 실수(6·7·13) 중 하나여야 함(해법 B 항목을 빼면 그 부위 교대가 깨짐)',
    ],
  },
  {
    id: 'R155',
    title: 'R155: 해법 B + 7 막내 날개 4·3 + 29 맏이 턱 4·1',
    items: R155_ITEMS,
    failBeat: 41,
    handovers: [
      { roleId: 'jaw', beat: 8, ok: true },
      { roleId: 'tail', beat: 15, ok: true },
      { roleId: 'wing', beat: 31, ok: false },
    ],
    wingDevices: B_WING_DEVICES(),
    old: { beat: 4, actor: 'mat', type: 'attach' },
    mistakes: [
      [7, 'maknae'],
      [29, 'mat'],
    ],
    why: [
      '7박 막내 날개 4·3 → 31박 날개 교대 실패(R144 와 같은 까닭), 날개 빈 박·필수 박 오차. 29박 맏이 턱 4·1 → 30박부터 턱 캠이 어긋나 턱 오차 → 41박 의심 100',
      '위상 무관 날개 장치(31박) = {날개 부채, 날개 캠, 날개 바퀴}(R144 와 같음). 4박 날개 캠 연결 빼기는 교대 보존 검사에 걸림',
    ],
  },
  {
    id: 'R31',
    title: 'R31: 해법 B + 9 막내 날개 4·3 + 14 둘째 꼬리 부채 옮기기(1레일·5열) + 17 맏이 날개 4·0',
    items: R31_ITEMS,
    failBeat: 33,
    handovers: [
      { roleId: 'jaw', beat: 8, ok: true },
      { roleId: 'tail', beat: 15, ok: false },
      { roleId: 'wing', beat: 31, ok: false },
    ],
    wingDevices: B_WING_DEVICES(),
    old: { beat: 4, actor: 'mat', type: 'attach' },
    mistakes: [
      [9, 'maknae'],
      [14, 'dul'],
      [17, 'mat'],
    ],
    why: [
      '14박 둘째가 꼬리 부채를 1레일·5열로 옮김(박 끝 적용) → 15박 꼬리 교대 때 부채 그림자가 목표와 어긋남 → 실패',
      '9박 4·3 뒤 17박 4·0 → 날개 캠이 해법 B(4·2)와 어긋난 채 → 31박 날개 교대 실패. 위상 무관 날개 장치는 R144 와 같음',
    ],
  },
];

/** H3 blameHandover 기대(손 셈). edit: 'drop' = 빼기, 'change' = 같은 (박, 배우) 값 바꾸기, 'insert' = 빈 칸 넣기 */
export interface HandoverCase9 {
  id: 'WP_A_JAW3' | 'WP_A_WING1' | 'WP_A_WING7' | 'WP_B_JAW2' | 'WP_B_TAIL2' | 'WP_B_WING9' | 'WP_R1_JAW1' | 'WRONG_PHASE';
  title: string;
  levelId: 'main' | 'rehearsal1';
  items: Item[];
  /** 첫 실패(패널) — 교대하지 못한 배우의 막차 놓침 */
  firstFailure: { beat: number; reason: 'MISSED_BUS'; actorId: string };
  roleId: 'jaw' | 'tail' | 'wing';
  /** 실패한 교대 박 T */
  handoverBeat: number;
  /** 대상 G(위상 무관 교대 장치) */
  devices: { actuators: string[]; signals: string[]; wheels: string[] };
  /** culprit 앞에 시험해 '안 됨'인 빼기(박 내림차순) — 값 바꾸기 시험은 culprit 앞이면 모두 '안 됨'(독립 검증) */
  failedDrops: Array<[beat: number, actor: string]>;
  /** 빼기를 시험하지 않는 noop 항목(그 박 시작 값과 같은 조정) */
  noop: Array<[beat: number, actor: string]>;
  culprit: { beat: number; actor: string; edit: 'drop' | 'change'; change: { kind: 'tune'; period: number; phase: number } | null };
  why: string[];
}

export const HANDOVER9_CASES: readonly HandoverCase9[] = [
  {
    id: 'WP_A_JAW3',
    title: '해법 A 의 3박 턱 바퀴 조정 4·0 → 4·3',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', tuneW('jawWheel', 4, 3)]]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    devices: { actuators: ['clamp'], signals: ['jawNail'], wheels: ['jawWheel'] },
    failedDrops: [
      [5, 'maknae'],
      [3, 'maknae'],
    ],
    noop: [],
    culprit: { beat: 3, actor: 'maknae', edit: 'change', change: { kind: 'tune', period: 4, phase: 0 } },
    why: [
      '턱 못 pins [0]·snap: 8박(턱 필수)에 발화해야 교대 — c = (8 + p) mod 4 = 0 ⇔ p = 0. 위상 3 이면 발화 박 n ≡ 1 → 8박 불발 → 실패 → 막내가 못 나가 20박 MISSED_BUS',
      'G = {빨래집게, 못, 턱 바퀴}. 후보(박 내림차순): 5 가동 빼기 → 바퀴가 안 돌아 불발 ✗, 3 조정 빼기 → 기본 4·2 → n ≡ 2 발화 ✗,',
      '3 조정 값: 같은 주기 위상 오름차순(지금 3·그 박 시작 값 2 제외) → 0 이 처음 → 해법 A 그대로 → 8박 교대 성공·끝까지 실패 없음 → culprit',
    ],
  },
  {
    id: 'WP_A_WING1',
    title: '해법 A 의 5박 날개 바퀴 조정 4·2 → 4·1',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[5, 'mat']], [[5, 'mat', tuneW('wingWheel', 4, 1)]]),
    firstFailure: { beat: 45, reason: 'MISSED_BUS', actorId: 'mat' },
    roleId: 'wing',
    handoverBeat: 39,
    devices: { actuators: ['wingArm'], signals: ['wingNail'], wheels: ['wingWheel'] },
    failedDrops: [
      [8, 'mat'],
      [5, 'mat'],
    ],
    noop: [],
    culprit: { beat: 5, actor: 'mat', edit: 'change', change: { kind: 'tune', period: 4, phase: 2 } },
    why: [
      '쌍못 pins [0,1]·toggle: 날개 필수 박(n ≡ 2,3)에 발화해야 함 → c = (n + p) mod 4 ∈ {0,1} ⇔ p = 2(해법 A). 위상 1 이면 n ≡ 3,0 발화 → 39박 교대 실패 → 맏이 45박 MISSED_BUS',
      '후보: 9 래치 연결은 머리 경첩·커튼콜 큐라 G 밖. 8 가동 빼기 ✗(정지), 5 조정 빼기 → 기본 4·0 → n ≡ 0,1 발화 ✗',
      '5 조정 값: 위상 오름차순(지금 1·그 박 시작 값 0 제외) → 2 → 해법 A → culprit',
    ],
  },
  {
    id: 'WP_A_WING7',
    title: '해법 A + 7박 막내 날개 바퀴 4·3(엉뚱한 배우의 덧조정)',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [], [[7, 'maknae', tuneW('wingWheel', 4, 3)]]),
    firstFailure: { beat: 45, reason: 'MISSED_BUS', actorId: 'mat' },
    roleId: 'wing',
    handoverBeat: 39,
    devices: { actuators: ['wingArm'], signals: ['wingNail'], wheels: ['wingWheel'] },
    failedDrops: [[8, 'mat']],
    noop: [],
    culprit: { beat: 7, actor: 'maknae', edit: 'drop', change: null },
    why: ['7박 4·3 이 5박 4·2 를 덮어 날개 발화가 어긋남 → 39박 교대 실패. 후보 박 내림차순: 8 가동 빼기 ✗ → 7 조정 빼기 → 5박 4·2 가 남아 해법 A → culprit(빼기)'],
  },
  {
    id: 'WP_B_JAW2',
    title: '해법 B 의 2박 턱 바퀴 조정 4·0 → 4·2(= 기본값 — 조정이 noop)',
    levelId: 'main',
    items: editItems(MAIN_B_ITEMS, [[2, 'maknae']], [[2, 'maknae', tuneW('jawWheel', 4, 2)]]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    devices: { actuators: ['jawFan'], signals: ['jawCam'], wheels: ['jawWheel'] },
    failedDrops: [
      [5, 'maknae'],
      [3, 'maknae'],
    ],
    noop: [[2, 'maknae']],
    culprit: { beat: 2, actor: 'maknae', edit: 'change', change: { kind: 'tune', period: 4, phase: 0 } },
    why: [
      '턱 캠(절대 자세 profile[c])은 해법 B 위상 0 이어야 8박 교대 자세. 2박 조정 4·2 는 기본값과 같아 noop(빼기 시험 안 함)',
      '후보: 5 가동 빼기 ✗, 3 캠 연결 빼기 ✗(장치 마스크에서 빠짐), 2 조정 값: 위상 오름차순(2 제외) → 0 → 해법 B → culprit',
    ],
  },
  {
    id: 'WP_B_TAIL2',
    title: '해법 B 의 2박 꼬리 바퀴 조정 4·0 → 4·2',
    levelId: 'main',
    items: editItems(MAIN_B_ITEMS, [[2, 'dul']], [[2, 'dul', tuneTail(4, 2)]]),
    firstFailure: { beat: 35, reason: 'MISSED_BUS', actorId: 'dul' },
    roleId: 'tail',
    handoverBeat: 15,
    devices: { actuators: ['tailFan'], signals: ['tailCam'], wheels: ['tailWheel'] },
    failedDrops: [
      [10, 'dul'],
      [6, 'dul'],
      [4, 'dul'],
      [2, 'dul'],
    ],
    noop: [],
    culprit: { beat: 2, actor: 'dul', edit: 'change', change: { kind: 'tune', period: 4, phase: 0 } },
    why: [
      '꼬리 캠 c = (n + 2) mod 4 → 해법 B(위상 0)와 반 주기 어긋남 → 15박 꼬리 교대 실패 → 둘째 35박 MISSED_BUS',
      '후보 박 내림차순: 10 가동 ✗, 6 캠 연결 ✗, 4 부채 설치 빼기 ✗ 와 설치 칸 바꾸기(위상이 틀린 채라 어느 칸도 ✗), 2 조정 빼기 → 기본 4·1 ✗,',
      '2 조정 값: 위상 오름차순(지금 2·그 박 시작 값 1 제외) → 0 → 해법 B → culprit',
    ],
  },
  {
    id: 'WP_B_WING9',
    title: '해법 B + 9박 막내 날개 바퀴 4·1',
    levelId: 'main',
    items: editItems(MAIN_B_ITEMS, [], [[9, 'maknae', tuneW('wingWheel', 4, 1)]]),
    firstFailure: { beat: 45, reason: 'MISSED_BUS', actorId: 'mat' },
    roleId: 'wing',
    handoverBeat: 31,
    devices: { actuators: ['wingFan'], signals: ['wingCam'], wheels: ['wingWheel'] },
    failedDrops: [],
    noop: [],
    culprit: { beat: 9, actor: 'maknae', edit: 'drop', change: null },
    why: ['9박 막내 4·1 이 5박 4·2 를 덮음 → 31박 날개 교대 실패. 가장 늦은 후보 9박 조정을 빼면 해법 B → culprit(시험 1회)'],
  },
  {
    id: 'WP_R1_JAW1',
    title: '리허설 1 해법 A 의 3박 턱 바퀴 조정 4·0 → 4·1',
    levelId: 'rehearsal1',
    items: editItems(REH1_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', tuneW('jawWheel', 4, 1)]]),
    firstFailure: { beat: 16, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    devices: { actuators: ['clamp'], signals: ['jawNail'], wheels: ['jawWheel'] },
    failedDrops: [
      [5, 'maknae'],
      [3, 'maknae'],
    ],
    noop: [],
    culprit: { beat: 3, actor: 'maknae', edit: 'change', change: { kind: 'tune', period: 4, phase: 0 } },
    why: [
      '위상 1: 못 발화 n ≡ 3 → 7박 snap, 8박 불발 → 8박 교대 실패 → 막내가 손을 못 떼 16박(마감) MISSED_BUS',
      '5 가동 빼기 ✗, 3 조정 빼기 → 기본 4·2(n ≡ 2 발화) ✗, 3 조정 값 위상 0(1·2 제외 오름차순 첫째) → 리허설 1 해법 A → culprit',
    ],
  },
  {
    id: 'WRONG_PHASE',
    title: '저장 대조군 main-wrong-phase(해법 A 의 3박 턱 바퀴 위상 1)',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', tuneW('jawWheel', 4, 1)]]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    devices: { actuators: ['clamp'], signals: ['jawNail'], wheels: ['jawWheel'] },
    failedDrops: [
      [5, 'maknae'],
      [3, 'maknae'],
    ],
    noop: [],
    culprit: { beat: 3, actor: 'maknae', edit: 'change', change: { kind: 'tune', period: 4, phase: 0 } },
    why: [
      'main-wrong-phase 설명: 집게가 7·11·15…박에 하품 → 8박 교대 실패(장치 q1 IoU 0.13) → 막내가 못 나가 20박 MISSED_BUS(55박 의심 100 보다 먼저)',
      'WP_A_JAW3 과 같은 순서: 5 가동 ✗ · 3 빼기(기본 4·2) ✗ · 3 값 위상 0 → 해법 A → culprit "3박 조정을 주기 4·위상 0으로 바꾸기(지금 4·1)"',
    ],
  },
];

/**
 * 9단계 보완 R211(처방 따라하기 막는 결함 — 검토관 regress 4242 i=211): 해법 A + 6박 막내 날개 바퀴 2·0 + 33박 맏이 날개 바퀴 4·2.
 * blameHandover '고쳐짐' (iv): 교대를 고치는 편집이 의심을 늘려 패널 실패 박 이하에서 의심 한도 실패를 만들면 고친 것이 아니다.
 */
export const R211_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [
  [6, 'maknae', tuneW('wingWheel', 2, 0)],
  [33, 'mat', tuneW('wingWheel', 4, 2)],
]);

export const R211_CASE = {
  id: 'R211',
  title: '해법 A + 6박 막내 날개 바퀴 2·0 + 33박 맏이 날개 바퀴 4·2',
  levelId: 'main' as const,
  items: R211_ITEMS,
  firstFailure: { beat: 45, reason: 'MISSED_BUS' as const, actorId: 'mat' },
  roleId: 'wing' as const,
  handoverBeat: 39,
  /** 교대는 고치지만 의심을 늘려 패널 실패 박(45) 전에 의심 한도 실패를 만드는 편집(9단계 culprit — 따르면 40박 SUSPICION 으로 5박 앞당겨짐) */
  raised: { beat: 33, actor: 'mat', change: { kind: 'tune' as const, period: 4, phase: 1 }, at: 40, suspicion: 100, orig: 92 },
  /** 앞선 시험(모두 '안 됨' — 교대 실패): 33 빼기 · 33 → 4·0 · (33 → 4·1 = raised) · 33 → 4·3 · 33 → 2·1 · 8 가동 빼기 */
  culprit: { beat: 6, actor: 'maknae', edit: 'drop' as const },
  why: [
    '쌍못 pins [0,1]·toggle: 6박 2·0 이면 c = n mod 2 ∈ {0,1} — 매 박 발화(토글) → 빈 박마다 오차. 33박 4·2 로 발화 박(n ≡ 2,3)은 해법 A 로 돌아오지만',
    '토글 홀짝이 뒤집혀 39박(날개 ●) 교대 자세가 반대 → 교대 실패 → 맏이 45박 MISSED_BUS(원래 판정 의심 39박 92·40박 92·45박 96)',
    '33박 4·1: 발화 n ≡ 3,0 → 39박 홀짝은 맞아 교대 성공, 그러나 빈 박 36·40·44 에 날개가 움직여 오차 +4 → 40박 의심 100(원래 92) → 40박 SUSPICION(편집이 만든 실패)',
    '6박 조정 빼기: 5박 4·2 가 남아 해법 A 그대로 → 39박 교대 성공·끝까지 성공',
  ],
};

/** H4 probeRelink phaseFixAt 기대(손 셈) — attach = 다시 걸어 볼 연결 예약(박, 배우), actuator = 같은 작동기(위상만 틀린 계획) 또는 옮겨 걸 장치 */
export interface PhaseFixAtCase {
  id: 'PF_A_WING0' | 'PF_A_WING3' | 'PF_T1P1';
  title: string;
  items: Item[];
  attach: [beat: number, actor: string];
  actuator: string;
  roleId: 'jaw' | 'wing';
  handoverBeat: number;
  /** 8단계 가정(교대 박 시작에서만 위상을 바꿈) */
  phaseFix: { wheel: string; period: number; phase: number } | null;
  phaseFixAt: { beat: number; actor: string; kind: 'change' | 'insert'; period: number; phase: number };
  why: string[];
}

export const PHASEFIXAT_CASES: readonly PhaseFixAtCase[] = [
  {
    id: 'PF_A_WING0',
    title: '해법 A 의 5박 날개 바퀴 4·2 → 4·0: 가정은 위상 1, 실제 편집은 5박 조정을 위상 2 로',
    items: editItems(MAIN_A_ITEMS, [[5, 'mat']], [[5, 'mat', tuneW('wingWheel', 4, 0)]]),
    attach: [4, 'mat'],
    actuator: 'wingArm',
    roleId: 'wing',
    handoverBeat: 39,
    phaseFix: { wheel: 'wingWheel', period: 4, phase: 1 },
    phaseFixAt: { beat: 5, actor: 'mat', kind: 'change', period: 4, phase: 2 },
    why: [
      '가정(39박 시작에서 위상만 1): 39박 c = 40 mod 4 = 0 ∈ pins → 발화, 토글 직전 자세는 위상 0 으로 지나온 홀짝 그대로 → 성공(8단계 G4, 검토관 phasefix.log)',
      '실제 편집 (a) 5박 조정 값 위상 오름차순(지금 0 제외): 1 → 9..38 박 발화 홀짝이 바뀌어 39박 토글 방향이 반대 → 실패(검토관 phasefix.log "원래 5박 조정 값을 위상 1로 → 교대 실패"),',
      '2 → 해법 A 그대로 → 성공. 그래서 phaseFixAt = 5박 맏이 조정 4·2(change) — 가정의 위상(1)과 다름',
    ],
  },
  {
    id: 'PF_A_WING3',
    title: '해법 A 의 5박 날개 바퀴 4·2 → 4·3: 가정은 없음(어느 위상도 39박만 바꿔서는 실패), 실제 편집은 5박 조정을 위상 2 로',
    items: editItems(MAIN_A_ITEMS, [[5, 'mat']], [[5, 'mat', tuneW('wingWheel', 4, 3)]]),
    attach: [4, 'mat'],
    actuator: 'wingArm',
    roleId: 'wing',
    handoverBeat: 39,
    phaseFix: null,
    phaseFixAt: { beat: 5, actor: 'mat', kind: 'change', period: 4, phase: 2 },
    why: [
      '검토관 phasefix.log "위상 3: phaseFix 없음" — 39박만 바꾸는 가정은 토글 홀짝이 반대라 어느 위상도 실패',
      '실제 편집 5박 조정 위상 0(= WP_A_WING1 의 빼기와 같은 기본 4·0 → 실패) · 1(= WP_A_WING1 계획 → 실패) · 2(해법 A → 성공) → phaseFixAt 위상 2',
      '8단계였다면 phaseFix 가 없어 UI 가 "지금 자리로는 맞지 않음" 쪽으로 갈 수 있었다(검토관 topGaps 5) — 실제 편집 확인이 그 오단정을 막음',
    ],
  },
  {
    id: 'PF_T1P1',
    title: 'T1-위상1: 3박 못을 빨래집게로 옮겨 걸고 5박 조정을 위상 0 으로(가정 위상과 같음)',
    items: T1P1_ITEMS,
    attach: [3, 'maknae'],
    actuator: 'clamp',
    roleId: 'jaw',
    handoverBeat: 8,
    phaseFix: { wheel: 'jawWheel', period: 4, phase: 0 },
    phaseFixAt: { beat: 5, actor: 'maknae', kind: 'change', period: 4, phase: 0 },
    why: [
      'T1P1 = T1 의 5박 턱 바퀴 조정 4·0 을 4·1 로. 3박 못을 빨래집게로 옮겨 걸고 5박 조정을 위상 0(1 제외 오름차순 첫째)으로 되돌리면 T1 의 다시 걸기와 같음 → 8박 교대 성공(RELINK_PHASE_CASES T1 handoverOk true)',
      '턱 못은 snap(절대 박 발화)이라 가정(8박 시작 위상 0)과 실제 편집(5박 위상 0)의 위상이 같다',
    ],
  },
];

/** H5 잠금 뒤 걸쇠 유지 moved=true 실패의 blameRoleCue 기대(손 셈) */
export interface HoldMovedCase {
  id: 'R1b' | 'R1d' | 'R2b' | 'DOUBLE_YAWN';
  title: string;
  levelId: 'rehearsal1' | 'rehearsal2' | 'main';
  items: Item[];
  firstFailure: { beat: number; reason: 'POST_EXIT_CUE'; roleId: 'jaw' };
  handoverBeat: number;
  failBeat: number;
  /** 빼기 culprit(없으면 null) */
  culprit: { beat: number; actor: string; type: BlameKind } | null;
  /** 값 바꾸기 culprit(culprit 이 없을 때) */
  culpritChange: { beat: number; actor: string; change: { kind: 'tune'; period: number; phase: number } } | null;
  why: string[];
}

export const HOLD_MOVED_CASES: readonly HoldMovedCase[] = [
  {
    id: 'R1b',
    title: 'R1b: 리허설 1 해법 A − 9 퇴장 + 9 막내 턱 바퀴 2·0 + 10 퇴장',
    levelId: 'rehearsal1',
    items: editItems(REH1_A_ITEMS, [[9, 'maknae']], [
      [9, 'maknae', tuneW('jawWheel', 2, 0)],
      [10, 'maknae', walkOutA],
    ]),
    firstFailure: { beat: 14, reason: 'POST_EXIT_CUE', roleId: 'jaw' },
    handoverBeat: 8,
    failBeat: 10,
    culprit: { beat: 9, actor: 'maknae', type: 'tune' },
    culpritChange: null,
    why: [
      '9박 2·0 → 10박부터 c = n mod 2 = 0 ⇔ 짝수 박마다 snap. 10(턱 빈 박) 발화 → 걸쇠 유지 실패(잠금 10박 끝 전이라 +4 만) = F(hold, moved)',
      '잠금 뒤 11 ok · 12(필수) ok · 14(빈 박) 발화 → 첫 실패 14 POST_EXIT_CUE(hold, moved=true)',
      '후보 박 내림차순 첫째 9 조정을 빼면 4·0 그대로(해법 A) → F 통과 → culprit 9박 막내 조정(빼기)',
    ],
  },
  {
    id: 'R1d',
    title: 'R1d: 리허설 1 해법 A − 9 퇴장 + 9 막내 턱 바퀴 4·1 + 10 퇴장',
    levelId: 'rehearsal1',
    items: editItems(REH1_A_ITEMS, [[9, 'maknae']], [
      [9, 'maknae', tuneW('jawWheel', 4, 1)],
      [10, 'maknae', walkOutA],
    ]),
    firstFailure: { beat: 11, reason: 'POST_EXIT_CUE', roleId: 'jaw' },
    handoverBeat: 8,
    failBeat: 11,
    culprit: { beat: 9, actor: 'maknae', type: 'tune' },
    culpritChange: null,
    why: ['4·1 → c = (n+1) mod 4 = 0 ⇔ n ≡ 3 → 11박(잠금 뒤 빈 박) 발화 → 첫 실패 11 = F. 9 조정을 빼면 해법 A → culprit 9박 막내 조정(빼기)'],
  },
  {
    id: 'R2b',
    title: 'R2b: 리허설 2 해법 A + 2박 막내 턱 바퀴 2·0',
    levelId: 'rehearsal2',
    items: [...REH2_A_ITEMS, [2, 'maknae', tuneW('jawWheel', 2, 0)]],
    firstFailure: { beat: 10, reason: 'POST_EXIT_CUE', roleId: 'jaw' },
    handoverBeat: 0,
    failBeat: 6,
    culprit: { beat: 2, actor: 'maknae', type: 'tune' },
    culpritChange: null,
    why: [
      '리허설 2 턱은 사전 설치(H = 0, 가동 중 4·0). 2박 2·0 → 3박부터 짝수 박 발화 → 4(필수) ok, 6(빈 박) 발화 → F = 6(hold)',
      '막내 7박 퇴장 → 잠금 → 8(필수) ok, 10(빈 박) 발화 → 첫 실패 10 POST_EXIT_CUE(hold, moved=true). 2 조정을 빼면 4·0 → culprit 2박 막내 조정(빼기 — 그 전 값 4·0)',
    ],
  },
  {
    id: 'DOUBLE_YAWN',
    title: '저장 대조군 main-double-yawn(해법 A 의 3박 턱 바퀴 2·0)',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', tuneW('jawWheel', 2, 0)]]),
    firstFailure: { beat: 46, reason: 'POST_EXIT_CUE', roleId: 'jaw' },
    handoverBeat: 8,
    failBeat: 10,
    culprit: null,
    culpritChange: { beat: 3, actor: 'maknae', change: { kind: 'tune', period: 4, phase: 0 } },
    why: [
      '2·0 → 짝수 박마다 발화: 8박 교대 성공(필수 박 발화), 10박(빈 박) 발화 → F = 10(hold). 잠금 43 뒤 46박 첫 실패(해법 설명)',
      '빼기 후보(박 내림차순) 5 가동·3 조정·2 연결·1 설치: 5·2·1 을 빼면 8박에 발화할 장치가 없고, 3 조정을 빼면 기본 4·2(n ≡ 2 발화) → 8박 불발 → 모두 교대 실패',
      '값 바꾸기(H5): 3 조정 같은 주기 2 의 위상 1(0 제외) → 홀수 박 발화 → 8박 불발 ✗, 다음 주기 4 위상 0(그 박 시작 값 4·2 제외 오름차순 첫째) → 해법 A → culpritChange "3박 조정을 주기 4·위상 0으로"',
    ],
  },
];

/** H2 패널 지연 최악(검토관 pw8lat: 첫 열기 243~390ms) — 예산 회귀용 */
export const LATENCY9_CASES: ReadonlyArray<{ id: 'case117' | 'case174' | 'worst-main-A-7' | 'case24'; items: Item[]; failBeat: number }> = [
  {
    id: 'case117',
    items: editItems(MAIN_A_ITEMS, [], [
      [21, 'dul', { type: 'install', tool: 'tailFan', cell: { r: 0, c: 3 } }],
      [40, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 1, c: 1 } }],
    ]),
    failBeat: 44,
  },
  {
    id: 'case174',
    items: editItems(MAIN_B_ITEMS, [], [
      [8, 'dul', tuneW('jawWheel', 4, 0)],
      [12, 'dul', tuneW('jawWheel', 4, 2)],
      [21, 'mat', tuneW('wingWheel', 4, 0)],
    ]),
    failBeat: 45,
  },
  {
    id: 'worst-main-A-7',
    items: editItems(MAIN_A_ITEMS, [[9, 'mat'], [39, 'mat']], [
      [6, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 2, c: 0 } }],
      [10, 'dul', tuneW('jawWheel', 4, 0)],
      [12, 'dul', tuneW('jawWheel', 4, 1)],
      [13, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 2, c: 0 } }],
      [17, 'mat', tuneW('wingWheel', 2, 0)],
      [20, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 2, c: 4 } }],
      [23, 'dul', { type: 'install', tool: 'tailFan', cell: { r: 2, c: 4 } }],
      [24, 'mat', tuneW('jawWheel', 4, 3)],
      [25, 'mat', { type: 'stop', wheel: 'jawWheel' }],
      [29, 'mat', tuneW('jawWheel', 4, 0)],
      [33, 'mat', { type: 'stop', wheel: 'wingWheel' }],
      [36, 'mat', { type: 'install', tool: 'wingFan', cell: { r: 1, c: 1 } }],
      [37, 'mat', { type: 'install', tool: 'wingFan', cell: { r: 1, c: 2 } }],
      [40, 'mat', tuneW('wingWheel', 4, 2)],
    ]),
    failBeat: 45,
  },
  {
    id: 'case24',
    items: editItems(MAIN_B_ITEMS, [], [
      [12, 'mat', tuneW('wingWheel', 4, 1)],
      [17, 'dul', { type: 'install', tool: 'tailArm', cell: { r: 0, c: 3 } }],
    ]),
    failBeat: 45,
  },
];

// ───────────── 10단계 [J1]·[J3]·[J4] 고정물(tests/core.rules10.test.ts) ─────────────

/** J1 멈춘 바퀴 처방 사례: 연결 바퀴를 잘못 고른 실수 — 멈춘 바퀴 시험(probeWheelStart)이 원래 성공하던 날개 교대를 잃는 편집을 고쳐짐으로 내지 않아야 함 */
export interface WheelSrc10Case {
  id: 'WHEEL_A' | 'WHEEL_B' | 'Y210' | 'Y219' | 'Y236' | 'Y261';
  title: string;
  /** 계획 출처(검토관 9단계 wheelsrc.ts·wheelsrcB.ts, 새 적대 말뭉치 corpus9.json — 해법 A·B 를 바꾼 꼴로 옮김) */
  source: string;
  items: Item[];
  firstFailure: { beat: number; reason: 'MISSED_BUS'; actorId: 'maknae' };
  /** 원래 진행에서 성공하던 교대(역할@박) */
  okHandovers: Array<[role: string, beat: number]>;
  roleId: 'jaw';
  handoverBeat: 8;
  /** 턱 장치의 동력 바퀴(8박 시작에 멈춤) */
  wheel: 'wingWheel';
  /** 9단계 첫 고칠 것(멈춘 바퀴 retune): 5박 맏이 날개 바퀴 조정 → 4·0 + 7박 막내 날개 바퀴 가동 — 따르면 8박 턱 교대는 성공하지만 lost 를 잃음 */
  oldFix: { tune: [beat: number, actor: string, period: number, phase: number]; start: [beat: number, actor: string] };
  lost: [role: string, beat: number];
  why: string[];
}

const attachW = (tool: string, source: string, actuator: string): Action => ({ type: 'attach', tool, source, actuator });

const WHY_WHEELSRC_A =
  '턱 장치의 못(pins [0], snap)을 날개 바퀴에 걸었다(R-6.3: 그 바퀴가 가동 중이고 c = (n + 위상) mod 4 = 0 일 때만 발화). 날개 바퀴는 5박 맏이 4·2·8박 가동(R-5.9 → 9박부터) — ' +
  '8박(턱 필수) 시작에 멈춰 있어 발화 없음(걸쇠 유지) → 8박 턱 교대 실패 → 막내가 역할을 쥔 채 11박 퇴장 거부(STILL_BOUND) → 20박 MISSED_BUS';
const WHY_WHEELSRC_RETUNE =
  '멈춘 바퀴 시험(B2): 가동만 넣으면(어느 빈 박이든) 8박 c = (8 + 2) mod 4 = 2 ≠ 0 → 불발 → (i) 실패. 5박 조정 위상 p + 가동이면 8박 발화 ⇔ (8 + p) mod 4 = 0 ⇔ p = 0 뿐 →' +
  ' (i) 8박 턱 교대 성공. 그러나 같은 날개 바퀴의 쌍못(pins [0,1], toggle)도 c = n mod 4 ∈ {0,1} ⇔ n ≡ 0,1(날개 빈 박)에 발화로 바뀌어 날개 필수 박(n ≡ 2,3)에 움직이지 않음 →' +
  ' 원래 성공하던 날개 교대를 잃음 → J1 (ii) 교대 보존에 걸림(breaks). 위상 1·3 은 8박 불발 — 그래서 고쳐짐인 멈춘 바퀴 편집이 없음(start·retune = null)';

export const WHEELSRC10_CASES: readonly WheelSrc10Case[] = [
  {
    id: 'WHEEL_A',
    title: '해법 A 의 2박 막내 못 연결 동력원을 날개 바퀴로(엉뚱한 바퀴 연결 단일 실수)',
    source: '검토관 9단계 wheelsrc.ts(main-A 2maknae → wingWheel)',
    items: editItems(MAIN_A_ITEMS, [[2, 'maknae']], [[2, 'maknae', attachW('jawNail', 'wingWheel', 'clamp')]]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    okHandovers: [
      ['tail', 19],
      ['wing', 39],
    ],
    roleId: 'jaw',
    handoverBeat: 8,
    wheel: 'wingWheel',
    oldFix: { tune: [5, 'mat', 4, 0], start: [7, 'maknae'] },
    lost: ['wing', 39],
    why: [WHY_WHEELSRC_A, WHY_WHEELSRC_RETUNE, '진짜 고침: 2박 연결 동력원을 턱 바퀴로(= 해법 A) → 끝까지 성공(J2 후보 (a) 몫 — 이 단계에서는 다른 교대를 잃는 처방만 없으면 됨)'],
  },
  {
    id: 'WHEEL_B',
    title: '해법 B 의 3박 막내 하품 캠 연결 동력원을 날개 바퀴로',
    source: '검토관 9단계 wheelsrcB.ts(main-B 3maknae → wingWheel)',
    items: editItems(MAIN_B_ITEMS, [[3, 'maknae']], [[3, 'maknae', attachW('jawCam', 'wingWheel', 'jawFan')]]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    okHandovers: [
      ['tail', 15],
      ['wing', 31],
    ],
    roleId: 'jaw',
    handoverBeat: 8,
    wheel: 'wingWheel',
    oldFix: { tune: [5, 'mat', 4, 0], start: [7, 'maknae'] },
    lost: ['wing', 31],
    why: [
      '하품 캠(절대 자세 profile[c], R-6.3)을 날개 바퀴에 걸었다. 날개 바퀴는 8박 시작에 멈춤(8박 가동 → 9박부터) → 턱 부채가 쉬는 자세 → 8박 턱 교대 실패 → 20박 MISSED_BUS',
      '해법 B 의 8박 하품 자세는 c(8) = (8 + 0) mod 4 = 0(턱 바퀴 4·0)의 profile[0]. 날개 바퀴 위상 2 그대로 가동하면 c(8) = 2 → 다른 자세 → (i) 실패. 5박 위상 0 + 가동이면 c(8) = 0 → 성공,' +
        ' 그러나 날개 캠도 c = n mod 4 로 해법 B 의 (n + 2) mod 4 에서 반 주기 어긋남 → 31박 날개 교대를 잃음 → (ii) breaks',
    ],
  },
  {
    id: 'Y210',
    title: 'Y210: 해법 B + 2박 막내 턱 바퀴 4·3 + 3박 막내 못을 날개 바퀴로 턱 부채에 + 6박 둘째 꼬리 캠을 턱 바퀴로 머리 경첩에',
    source: '검토관 9단계 새 적대 말뭉치 corpus9.json Y210((y) 값 실수 3개)',
    items: editItems(MAIN_B_ITEMS, [[2, 'maknae'], [3, 'maknae'], [6, 'dul']], [
      [2, 'maknae', tuneW('jawWheel', 4, 3)],
      [3, 'maknae', attachW('jawNail', 'wingWheel', 'jawFan')],
      [6, 'dul', attachW('tailCam', 'jawWheel', 'headHinge')],
    ]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    okHandovers: [['wing', 31]],
    roleId: 'jaw',
    handoverBeat: 8,
    wheel: 'wingWheel',
    oldFix: { tune: [5, 'mat', 4, 0], start: [7, 'maknae'] },
    lost: ['wing', 31],
    why: [
      '3박 막내 못(pins [0])을 날개 바퀴에 걸어 턱 부채에 연결 → 날개 바퀴는 8박 시작에 멈춤 → 8박 턱 교대 실패 → 20박 MISSED_BUS. 6박 꼬리 캠은 머리 경첩에 걸려 꼬리 부채에 신호가 없음 → 15박 꼬리 교대도 실패',
      WHY_WHEELSRC_RETUNE.replace('원래 성공하던 날개 교대를 잃음', '원래 성공하던 31박 날개 교대를 잃음(날개 캠 c = n mod 4 — 반 주기 어긋남)'),
    ],
  },
  {
    id: 'Y219',
    title: 'Y219: 해법 A + 2박 막내 하품 캠을 날개 바퀴로 빨래집게에 + 4박 둘째 꼬리 회전팔 2레일·5열 + 6박 둘째 꼬리 캠을 턱 바퀴로',
    source: '검토관 9단계 새 적대 말뭉치 corpus9.json Y219',
    items: editItems(MAIN_A_ITEMS, [[2, 'maknae'], [4, 'dul'], [6, 'dul']], [
      [2, 'maknae', attachW('jawCam', 'wingWheel', 'clamp')],
      [4, 'dul', { type: 'install', tool: 'tailArm', cell: { r: 2, c: 4 } }],
      [6, 'dul', attachW('tailCam', 'jawWheel', 'tailArm')],
    ]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    okHandovers: [['wing', 39]],
    roleId: 'jaw',
    handoverBeat: 8,
    wheel: 'wingWheel',
    oldFix: { tune: [5, 'mat', 4, 0], start: [7, 'maknae'] },
    lost: ['wing', 39],
    why: [
      '2박 막내 하품 캠을 날개 바퀴에 걸어 빨래집게에 연결 → 8박 시작에 날개 바퀴가 멈춰 턱 교대 실패 → 20박 MISSED_BUS. 꼬리는 회전팔 칸·캠 동력원이 틀려 19박 교대 실패',
      '9단계 처방(5박 날개 4·0 + 7박 가동)은 8박 턱은 살리지만 쌍못 발화를 날개 빈 박(n ≡ 0,1)으로 옮겨 39박 날개 교대를 잃음 → (ii) breaks',
    ],
  },
  {
    id: 'Y236',
    title: 'Y236: 해법 B + 3박 막내 못을 날개 바퀴로 턱 부채에 + 6박 둘째 꼬리 못을 턱 바퀴로 꼬리 부채에',
    source: '검토관 9단계 새 적대 말뭉치 corpus9.json Y236',
    items: editItems(MAIN_B_ITEMS, [[3, 'maknae'], [6, 'dul']], [
      [3, 'maknae', attachW('jawNail', 'wingWheel', 'jawFan')],
      [6, 'dul', attachW('tailNail', 'jawWheel', 'tailFan')],
    ]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    okHandovers: [['wing', 31]],
    roleId: 'jaw',
    handoverBeat: 8,
    wheel: 'wingWheel',
    oldFix: { tune: [5, 'mat', 4, 0], start: [7, 'maknae'] },
    lost: ['wing', 31],
    why: ['Y210 과 같은 턱 실수(3박 못 → 날개 바퀴) — 멈춘 날개 바퀴 위상 0 + 가동은 8박 턱만 살리고 31박 날개 교대(캠 c = (n + 2) mod 4 → n mod 4)를 잃음 → (ii) breaks'],
  },
  {
    id: 'Y261',
    title: 'Y261: 해법 A + 2박 둘째 꼬리 바퀴 2·1 + 2박 막내 못을 날개 바퀴로 빨래집게에 + 6박 둘째 꼬리 캠을 턱 바퀴로 머리 경첩에',
    source: '검토관 9단계 새 적대 말뭉치 corpus9.json Y261',
    items: editItems(MAIN_A_ITEMS, [[2, 'maknae'], [2, 'dul'], [6, 'dul']], [
      [2, 'dul', tuneTail(2, 1)],
      [2, 'maknae', attachW('jawNail', 'wingWheel', 'clamp')],
      [6, 'dul', attachW('tailCam', 'jawWheel', 'headHinge')],
    ]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    okHandovers: [['wing', 39]],
    roleId: 'jaw',
    handoverBeat: 8,
    wheel: 'wingWheel',
    oldFix: { tune: [5, 'mat', 4, 0], start: [7, 'maknae'] },
    lost: ['wing', 39],
    why: [WHY_WHEELSRC_A, '9단계 처방(5박 날개 4·0 + 7박 가동)은 39박 날개 교대를 잃음(쌍못이 날개 빈 박에 발화) → (ii) breaks'],
  },
];

/** J3 값 바꾸기 선택 사례 — 같은 항목의 고쳐진 값 가운데 잔여 없음 > 잔여 박이 가장 늦음 > 먼저 시험 */
export interface Value10Case {
  id: 'X74' | 'X105' | 'R149';
  title: string;
  source: string;
  levelId: 'rehearsal1' | 'rehearsal2';
  items: Item[];
  firstFailure: { beat: number; reason: 'MISSED_BUS' | 'POST_EXIT_CUE'; actorId?: string; roleId?: string };
  /** 지목 함수 — X74·X105 는 교대 실패(blameHandover 8박 턱), R149 는 역할 큐(blameRoleCue 턱 culpritChange) */
  via: 'handover' | 'roleCue';
  /** 기대 값 바꾸기: 그 (박, 배우) 조정을 주기·위상으로 */
  expect: { beat: number; actor: string; period: number; phase: number };
  /** 기대 잔여 박(없으면 null) — roleCue 는 그 역할 큐가 다시 어긋나는 박 */
  residualBeat: number | null;
  /** 9단계가 고르던 값(지금 주기 먼저 → 첫 고쳐짐) — 따르면 잔여가 더 이른 값 */
  oldPick: { period: number; phase: number; residualBeat: number };
  why: string[];
}

export const VALUE10_CASES: readonly Value10Case[] = [
  {
    id: 'X74',
    title: 'X74: 리허설 1 해법 A + 6박 막내 턱 바퀴 4·1 + 7박 막내 턱 바퀴 2·1',
    source: '검토관 9단계 새 적대 말뭉치 corpus9.json X74(x74.ts)',
    levelId: 'rehearsal1',
    items: editItems(REH1_A_ITEMS, [], [
      [6, 'maknae', tuneW('jawWheel', 4, 1)],
      [7, 'maknae', tuneW('jawWheel', 2, 1)],
    ]),
    firstFailure: { beat: 16, reason: 'MISSED_BUS', actorId: 'maknae' },
    via: 'handover',
    expect: { beat: 7, actor: 'maknae', period: 4, phase: 0 },
    residualBeat: null,
    oldPick: { period: 2, phase: 0, residualBeat: 10 },
    why: [
      '7박 2·1 → 8박부터 c = (n + 1) mod 2 → 못(pins [0]) 발화 ⇔ n 홀수 → 8박(턱 필수) 불발 → 8박 턱 교대 실패 → 9박 퇴장 거부 → 16박 MISSED_BUS',
      '후보(박 내림차순) 7박 조정: 빼기 → 6박 4·1 → c(8) = 9 mod 4 = 1 불발 ✗. 값(J3 주기 순서: 턱 필수 박 {n ≡ 0 mod 4} 의 최소 주기 4 → 4 의 배수인 주기 4 먼저, 지금 주기 2 는 뒤):',
      '4·0 → c(8) = 0 발화 → 교대 성공, 그 뒤 발화 박 n ≡ 0 mod 4 = 턱 필수 박뿐 → 잠금(9박) 뒤에도 걸쇠 유지 → 끝까지 성공(잔여 없음) → 묶음의 첫 값이 잔여 없음 → culprit 7박 4·0',
      '(4·1 = 그 박 시작 값 = 빼기와 같음 → 시험 안 함. 4·2·4·3 → c(8) = 2·3 불발.) 9단계 순서(지금 주기 2 먼저)였다면 2·0 → c(8) = 0 발화로 교대는 성공하지만 짝수 박마다 발화 → 10박(턱 빈 박, 잠금 뒤) 움직임 → 10박 POST_EXIT_CUE(잔여) — J3 순위로도 4·0(잔여 없음) > 2·0',
    ],
  },
  {
    id: 'X105',
    title: 'X105: 리허설 1 해법 A + 6박 막내 4·2 + 7박 막내 2·1 + 13박 막내 4·1 + 15박 막내 빨래집게 옮기기(1레일·1열)',
    source: '검토관 9단계 새 적대 말뭉치 corpus9.json X105(x74.ts)',
    levelId: 'rehearsal1',
    items: editItems(REH1_A_ITEMS, [], [
      [6, 'maknae', tuneW('jawWheel', 4, 2)],
      [7, 'maknae', tuneW('jawWheel', 2, 1)],
      [13, 'maknae', tuneW('jawWheel', 4, 1)],
      [15, 'maknae', { type: 'shift', actuator: 'clamp', cell: { r: 1, c: 1 } }],
    ]),
    firstFailure: { beat: 16, reason: 'MISSED_BUS', actorId: 'maknae' },
    via: 'handover',
    expect: { beat: 7, actor: 'maknae', period: 4, phase: 0 },
    residualBeat: null,
    oldPick: { period: 2, phase: 0, residualBeat: 10 },
    why: [
      'X74 와 같은 7박 2·1(8박 불발 → 교대 실패 → 막내가 무대에 남아 13·15박 행동도 받아들여짐 → 16박 MISSED_BUS). 7박 빼기 → 6박 4·2 → c(8) = 2 불발 ✗',
      '7박 4·0 → 8박 교대 성공 → 9박 퇴장 → 13·15박 막내 행동은 퇴장 뒤라 효력 없음 → 끝까지 성공(잔여 없음) → culprit 7박 4·0. 2·0 이면 10박 POST_EXIT_CUE(잔여)',
    ],
  },
  {
    id: 'R149',
    title: 'R149: 리허설 2 해법 A + 2박 막내 턱 바퀴 4·2 + 3박 막내 턱 바퀴 2·1 + 4박 막내 빨래집게 옮기기(1레일·1열 → 0레일·0열)',
    source: '9단계 처방 따라하기 말뭉치 phase9/follow corpus9.json R149(r149.ts)',
    levelId: 'rehearsal2',
    items: [
      ...REH2_A_ITEMS,
      [2, 'maknae', tuneW('jawWheel', 4, 2)],
      [3, 'maknae', tuneW('jawWheel', 2, 1)],
      [4, 'maknae', { type: 'shift', actuator: 'clamp', cell: { r: 0, c: 0 } }],
    ],
    firstFailure: { beat: 8, reason: 'POST_EXIT_CUE', roleId: 'jaw' },
    via: 'roleCue',
    expect: { beat: 3, actor: 'maknae', period: 4, phase: 0 },
    residualBeat: 8,
    oldPick: { period: 2, phase: 0, residualBeat: 6 },
    why: [
      '리허설 2 턱은 사전 설치(H = 0, 턱 바퀴 4·0 가동 중). 2박 4·2 → 3박부터 c = (n + 2) mod 4, 3박 2·1 → 4박부터 c = (n + 1) mod 2 → 4박(턱 필수) 불발 → F = 4(required)',
      '4박 옮기기는 5박부터 빨래집게를 0레일·0열로 → 막내 7박 퇴장 → 잠금 → 8박 턱 큐 실패(POST_EXIT_CUE) = 패널 실패 박',
      '후보(박 < 4, 턱 장치에 닿음): 3 조정 빼기 → 4·2 → c(4) = 2 ✗, 2 조정 빼기 → 3박 2·1 그대로 ✗, 묶음 없음 → 값 바꾸기(3박 항목, J3 주기 순서 4 → 2):',
      '4·0 → c(4) = 0 발화 → F 통과, 그 뒤 n ≡ 0 mod 4 발화지만 5박부터 옮긴 빨래집게 자리 때문에 8박 턱 큐 실패(잔여 8). 4·1·4·3 → c(4) 불발 ✗(4·2 = 그 박 시작 값 → 시험 안 함).',
      '2·0 → c(4) = 0 발화 → F 통과, 짝수 박마다 발화 → 6박(턱 빈 박)에 움직여 걸쇠 유지 실패(잔여 6). J3 (2) 잔여 박이 가장 늦은 값 → 4·0(8) > 2·0(6) → culpritChange 3박 4·0, 잔여 8박 — 9단계는 2·0(지금 주기 먼저)',
      '진짜 고침은 4박 옮기기 빼기(F 뒤 박이라 후보 밖) — 잔여 꼬리 "8박 턱 큐에서 다시 어긋남"이 그것을 예고',
    ],
  },
];

/** J4 같은 박 동반 실패 사례 */
export const R80_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [], [
  [12, 'dul', { type: 'install', tool: 'tailArm', cell: { r: 0, c: 3 } }],
  [16, 'mat', tuneW('jawWheel', 4, 2)],
]);

export const R80_CASE = {
  id: 'R80' as const,
  title: 'R80: 해법 B + 12박 둘째 꼬리 회전팔 설치(0레일·3열 — 신호 없는 예비 장치) + 16박 맏이 턱 바퀴 4·2',
  source: '9단계 처방 따라하기 말뭉치 phase9/follow corpus9.json R80(p9_fix.txt §2)',
  levelId: 'main' as const,
  items: R80_ITEMS,
  /** 패널 = 36박 실패 둘: 의심 한도 + 턱 퇴장 뒤 큐 */
  panel: { beat: 36, reasons: ['SUSPICION', 'POST_EXIT_CUE'] as FailReason[] },
  /** 의심 항목(I-c): 꼬리 역할 큐 culprit — 빼면 36박 의심 < 한도, 36박 턱 POST_EXIT_CUE 는 같은 박 동반 실패(그 패널의 다른 항목) */
  tail: { handoverBeat: 15, failBeat: 17, culprit: { beat: 12, actor: 'dul', type: 'install' as BlameKind }, coFailure: { beat: 36, reason: 'POST_EXIT_CUE' as FailReason, roleId: 'jaw' } },
  /** 턱 항목: 16박 맏이 조정 빼기 */
  jaw: { handoverBeat: 8, failBeat: 18, culprit: { beat: 16, actor: 'mat', type: 'tune' as BlameKind } },
  why: [
    '12박 회전팔(연결 안 됨)은 13박부터 꼬리 창에 그림자 → 15박 꼬리 교대 뒤 17박(꼬리 필수)부터 꼬리 큐 실패(침입 장치 X) → 의심 +4 가 쌓임',
    '16박 턱 바퀴 4·2 → 17박부터 하품 캠 c = (n + 2) mod 4 — 해법 B(위상 0)와 반 주기 어긋남: 하품 행(profile[0])이 n ≡ 2 로 옮겨 18박(턱 빈 박)에 하품 → 걸쇠 유지 실패(F = 18, hold), n ≡ 0(턱 필수)엔 쉬는 행',
    '맏이 35박 퇴장 → 잠금 → 36박(턱 필수)에 틀린 자세 → POST_EXIT_CUE(턱), 같은 박 의심 100 → SUSPICION. 패널 = 두 항목',
    '꼬리 지목: 12박 설치 빼기 → 꼬리 큐 통과·교대 보존, 36박 첫 실패는 턱 POST_EXIT_CUE(원래도 36박에 있던 같은 사유·역할 → J4 동반 실패, 새 실패 아님), 36박 의심 52 < 100 → I-c 고쳐짐',
    '9단계는 동반 실패를 새 실패로 세어 꼬리 지목을 버리고 일반 문구로 떨어졌다(p9_fix.txt §2). 턱 지목: 16박 조정 빼기 → 4·0(해법 B) → 턱 큐 통과',
  ],
};

/**
 * J1 위상 처방(phaseFixAt) 사례: WHEEL_A·WHEEL_B 에 7박 막내 날개 바퀴 가동을 더한 꼴 — 8박 시작에 날개 바퀴가 돌고 있어 '바퀴가 멈춘' 갈래가 아니라
 * 연결 다시 걸기(probeRelink, 같은 작동기)의 위상 처방 갈래로 간다. 가정(phaseFix)은 위상 0 으로 교대 성공이지만, 실제 편집(5박 조정 위상 0 · 빈 칸 조정 넣기)은
 * 모두 원래 성공하던 날개 교대를 잃어 J1 (ii) 에 걸린다 → phaseFixAt = null, phaseFixRejected 에 이유(breaks).
 */
export interface PhaseFix10Case {
  id: 'A_RUN' | 'B_RUN';
  title: string;
  items: Item[];
  firstFailure: { beat: number; reason: 'MISSED_BUS'; actorId: 'maknae' };
  okHandovers: Array<[role: string, beat: number]>;
  /** 다시 걸어 볼 연결 예약(박, 배우) — 같은 작동기 */
  attach: [beat: number, actor: string];
  actuator: 'clamp' | 'jawFan';
  /** 가정 위상(8박 시작에서만 위상을 바꿈) */
  phaseFix: { wheel: 'wingWheel'; period: 4; phase: 0 };
  /** (i) 은 통과했지만 (ii) 에 걸린 실제 편집(시험 순서) */
  rejected: Array<{ beat: number; actor: string; kind: 'change' | 'insert'; phase: number }>;
  lost: [role: string, beat: number];
  why: string[];
}

export const PHASEFIX10_CASES: readonly PhaseFix10Case[] = [
  {
    id: 'A_RUN',
    title: 'WHEEL_A + 7박 막내 날개 바퀴 가동(8박 시작에 날개 바퀴가 위상 2 로 돎)',
    items: editItems(MAIN_A_ITEMS, [[2, 'maknae']], [
      [2, 'maknae', attachW('jawNail', 'wingWheel', 'clamp')],
      [7, 'maknae', { type: 'start', wheel: 'wingWheel' }],
    ]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    okHandovers: [
      ['tail', 19],
      ['wing', 39],
    ],
    attach: [2, 'maknae'],
    actuator: 'clamp',
    phaseFix: { wheel: 'wingWheel', period: 4, phase: 0 },
    rejected: [
      { beat: 5, actor: 'mat', kind: 'change', phase: 0 },
      { beat: 6, actor: 'maknae', kind: 'insert', phase: 0 },
    ],
    lost: ['wing', 39],
    why: [
      '7박 가동 → 8박부터 날개 바퀴 가동(8박 맏이 가동은 이미 가동 중이라 거부). 8박 c = (8 + 2) mod 4 = 2 → 턱 못(pins [0]) 불발 → 8박 턱 교대 실패 → 20박 MISSED_BUS.' +
        ' 쌍못은 8박 c = 2 ∉ {0,1} 불발이라 토글 홀짝은 해법 A 와 같음 → 39박 날개 교대 성공',
      '가정 위상: 8박 시작에서 위상만 p 로 → c(8) = (8 + p) mod 4 = 0 ⇔ p = 0 → 교대 성공(phaseFix 0)',
      '실제 편집 (a) 5박 맏이 조정 위상 0(1·3 은 c(8) = 1·3 불발) → 8박 턱 성공, 그러나 쌍못이 n ≡ 0,1(날개 빈 박)에 발화 → 39박 날개 교대를 잃음 → (ii) breaks.' +
        ' (b) 교대 전 빈 칸 조정 넣기 위상 0 도 같은 이유로 breaks → 고쳐진 위상 편집 없음 → phaseFixAt = null(9단계는 5박 4·0 을 처방했을 것 — 따르면 날개 교대를 잃음)',
    ],
  },
  {
    id: 'B_RUN',
    title: 'WHEEL_B + 7박 막내 날개 바퀴 가동(8박 시작에 날개 바퀴가 위상 2 로 돎)',
    items: editItems(MAIN_B_ITEMS, [[3, 'maknae']], [
      [3, 'maknae', attachW('jawCam', 'wingWheel', 'jawFan')],
      [7, 'maknae', { type: 'start', wheel: 'wingWheel' }],
    ]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    okHandovers: [
      ['tail', 15],
      ['wing', 31],
    ],
    attach: [3, 'maknae'],
    actuator: 'jawFan',
    phaseFix: { wheel: 'wingWheel', period: 4, phase: 0 },
    rejected: [
      { beat: 5, actor: 'mat', kind: 'change', phase: 0 },
      { beat: 6, actor: 'maknae', kind: 'insert', phase: 0 },
    ],
    lost: ['wing', 31],
    why: [
      '하품 캠 c(8) = (8 + 2) mod 4 = 2 → 쉬는 행(profile[2]) → 8박 턱 교대 실패. 가정 위상 0 → c(8) = 0 → 하품 행 → 성공(phaseFix 0)',
      '실제 편집(5박 조정 위상 0 · 빈 칸 조정 넣기 위상 0)은 날개 캠도 c = n mod 4 로 반 주기 옮겨 31박 날개 교대를 잃음 → (ii) breaks → phaseFixAt = null',
    ],
  },
];

// ───────────── 10단계 [J2] 고정물(tests/core.rules10.test.ts — 엔진 담당 2: blameHandover 후보 확장) ─────────────
//
// 기대값은 엔진 출력을 베끼지 않고 규칙에서 손으로 셈했다(근거 why). 쓰인 규칙(위 목록에 더해):
//  R-2.3 같은 열이면 레일과 무관하게 그림자 기준점이 같고 크기만 바뀜(배율 Zs/z — 조명 쪽 1레일이 가장 큼) · R-5.4 설치는 손 닿는 칸(체비셰프 ≤ 1)
//  · R-5.5 연결: 못·캠은 손 닿는 바퀴에만, 작동기 하나에 신호 하나(ACTUATOR_ALREADY_LINKED), 캠 주기 = 바퀴 주기 · R-12.9 같은 박 같은 칸 설치는 배열 앞 배우가 이김
//  · R-12.6 교대 장치 마스크 = 신호가 걸린 비고정 작동기(연결 안 된 장치는 교대를 맡지 못함) · R-12.1 거부된 행동은 대기.
// 칸 표기: {r, c} = (r+1)레일·(c+1)열. 열: 1 턱(JAW)·2 어깨(SHOULDER)·3 통로(PASS)·4 엉덩이(HIP)·5 꼬리(TAIL). 부위 정본 칸(역할 소품 칸): 턱 3레일·1열, 꼬리 2레일·5열, 날개 2레일·2열.
// 해법 A 장치 자리: 집게 2레일·1열 · 꼬리 회전팔 1레일·5열 · 날개 회전팔 1레일·2열. 해법 B: 턱 부채 3레일·1열 · 꼬리 부채 3레일·5열 · 날개 부채 3레일·2열(막내 자리).
// 리허설 1: 집게가 3레일·1열에 사전 배치(작아서 그대로는 교대 실패) — 1박에 2레일·1열로 옮김.
// 공통 근거: 기대 편집은 실수 하나를 저장 해법(main-A·main-B·reh1-A — npm run verify 로 통과 확인)으로 되돌리거나(바꾸기), 빠진 항목을 같은 효과로 채운다(넣기).
// 처음부터 적용한 결과(교대 성공·교대 잃음 0·새 실패 0)는 테스트가 simulate 로 독립 확인한다.

/** J2: WHEELSRC10(엉뚱한 바퀴 연결) 사례의 blameHandover 기대 — (1) 의심스러운 연결(공유 바퀴)의 동력원을 그 배우가 맞춘 턱 바퀴로. null = 단정 없음(실수 여럿) */
export const WHEELSRC10_J2: Readonly<Record<WheelSrc10Case['id'], { beat: number; tool: string; actuator: string } | null>> = {
  WHEEL_A: { beat: 2, tool: 'jawNail', actuator: 'clamp' },
  WHEEL_B: { beat: 3, tool: 'jawCam', actuator: 'jawFan' },
  Y210: null,
  Y219: { beat: 2, tool: 'jawCam', actuator: 'clamp' },
  Y236: { beat: 3, tool: 'jawNail', actuator: 'jawFan' },
  Y261: { beat: 2, tool: 'jawNail', actuator: 'clamp' },
};

export const WHY_WHEELSRC10_J2 = [
  '8박 시작 상태: 턱 장치(집게·턱 부채)는 날개 바퀴에 걸려 있고, 날개 바퀴는 날개 장치(쌍못→날개 회전팔 / 날개 캠→날개 부채)도 돌린다 — 공유 바퀴(G 바퀴가 G 밖 작동기를 돌림).' +
    ' 막내는 T 전에 턱 바퀴를 조정(해법 A 3박·B 2박)·가동(5박)했다(그 배우가 맞춘 바퀴 = 턱 바퀴). 그래서 그 연결은 (1) 의심스러운 연결 — 맨 앞에서 빼기 → 연결 값 바꾸기.',
  '연결 값 바꾸기: 연결 작동기가 이미 후보 장치(G)라 동력원 → 도구 → 작동기 순, 동력원 값은 그 배우가 맞춘 턱 바퀴 먼저 → 한 칸(동력원)만 바꾼 첫 값 = 턱 바퀴.' +
    ' 막내는 그 박에 턱 바퀴(3레일·3열)에 손이 닿는다(해법 그대로). WHEEL_A·B 는 그 편집이 해법 A·B 그 자체 → 끝까지 성공. Y219·Y236·Y261 은 다른 실수가 남아 다른 박에서 멈춤(교대 잃음 0).',
  'Y210 은 2박 턱 바퀴 조정(4·3)도 틀려 턱 바퀴로 옮겨도 8박 발화가 없다(c(8) = (8+3) mod 4 = 3 ≠ 0) — 편집 하나로는 고쳐지지 않음 → 시험 한도까지 단정 없음.',
];

/** J2: 검토관 새 적대 말뭉치(corpus9.json, gen.ts 같은 씨앗) 단일 실수 대표 — 9단계에는 일반 문구였던 것 */
export interface J2Case {
  /** 말뭉치 id */
  id: string;
  kind: '설치 칸' | '옮길 칸' | '연결 대상' | '빠뜨림';
  title: string;
  levelId: 'main' | 'rehearsal1';
  items: Item[];
  firstFailure: { beat: number; reason: 'MISSED_BUS'; actorId: string };
  roleId: string;
  handoverBeat: number;
  /** 9단계 대상 G(위상 무관 교대 장치)의 작동기 */
  G: string[];
  /** 실수와 닿은 장치 — 후보 장치 C 에 들어야 함 */
  device: string;
  /** 처음 칸이 어느 자세로도 창에 닿지 않는가(설치·옮길 칸 실수 — deviceWindowCells 밖). 해당 없으면 undefined */
  offWindowCell?: CellRef;
  /** 9단계(검토관 results9-critic.json) 첫 고칠 것 규칙 */
  phase9: 'NA 장치 일반' | 'NA 못·캠 연결(신호 없음)';
  expect: { group: HandoverGroup; beat: number; actor: string; inserted: boolean; change: HandoverChange; action: Action };
  why: string[];
}

const installW = (tool: string, cell: CellRef): Action => ({ type: 'install', tool, cell });
const shiftW = (actuator: string, cell: CellRef): Action => ({ type: 'shift', actuator, cell });

export const J2_CASES: readonly J2Case[] = [
  {
    id: 'Y127',
    kind: '설치 칸',
    title: '해법 A 4박 둘째 꼬리 회전팔 설치 칸 1레일·5열 → 2레일·3열',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[4, 'dul']], [[4, 'dul', installW('tailArm', { r: 1, c: 2 })]]),
    firstFailure: { beat: 35, reason: 'MISSED_BUS', actorId: 'dul' },
    roleId: 'tail',
    handoverBeat: 19,
    G: [],
    device: 'tailArm',
    offWindowCell: { r: 1, c: 2 },
    phase9: 'NA 장치 일반',
    expect: { group: 'outside', beat: 4, actor: 'dul', inserted: false, change: { kind: 'install', cell: { r: 0, c: 4 } }, action: installW('tailArm', { r: 0, c: 4 }) },
    why: [
      '2레일·3열(꼬리 정본 열 5열에서 두 열 왼쪽)에 둔 회전팔은 어느 자세로도 꼬리 창(스크린 오른쪽)에 그림자가 닿지 않는다(R-2.3) → 19박 장치 마스크 D∩W 가 비어 교대 실패 → 둘째가 꼬리를 쥔 채 27박 퇴장 거부 → 35박 MISSED_BUS.',
      '9단계 G = 창에 닿는 연결 장치 = 없음 → 후보가 없어 "…바퀴 위상을 바꿔도 없음 — 계산해 봄" 일반 문구.',
      'J2: 꼬리 회전팔은 둘째 처음 작업대·4박 설치 대상이고 창에 닿을 수 있는 칸이 있어 후보 장치 C. (3b) 그 역할 항목 중 자리가 틀린 장치(지금 칸이 창 밖)의 설치 칸을 먼저,' +
        ' 정본 열(5열) 칸부터 지금 레일(2레일)에 가까운 순: 2레일·5열 → 1레일·5열(둘째 자리 2레일·4열에서 손 닿음). 1레일·5열 = 해법 A 그대로 → 끝까지 성공.',
    ],
  },
  {
    id: 'Y54',
    kind: '설치 칸',
    title: '해법 B 1박 막내 턱 부채 설치 칸 3레일·1열 → 3레일·2열(막내 자리 = 날개 부채 자리)',
    levelId: 'main',
    items: editItems(MAIN_B_ITEMS, [[1, 'maknae']], [[1, 'maknae', installW('jawFan', { r: 2, c: 1 })]]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    G: [],
    device: 'jawFan',
    offWindowCell: { r: 2, c: 1 },
    phase9: 'NA 장치 일반',
    expect: { group: 'outside', beat: 1, actor: 'maknae', inserted: false, change: { kind: 'install', cell: { r: 2, c: 0 } }, action: installW('jawFan', { r: 2, c: 0 }) },
    why: [
      '턱 부채가 2열(어깨)에 있어 턱 창에 닿지 않음 → 8박 턱 교대 실패 → 20박 MISSED_BUS. 같은 1박 맏이의 날개 부채 설치(3레일·2열)는 막내가 배열 앞이라 CELL_HAS_DEVICE 로 거부(R-12.9).',
      '9단계 G 없음 → 일반 문구. J2: 맏이의 거부된 설치는 맏이 작업대 장치(날개 역할 몫, own3 아님)라 (0) 에서 보지 않는다.' +
        ' (3b) 턱 부채(막내 작업대·1박 설치)는 창 밖 칸 → 설치 칸 바꾸기, 정본 열(1열) 먼저 지금 레일(3레일)부터 → 3레일·1열 = 해법 B → 맏이 설치도 받아들여져 끝까지 성공.',
    ],
  },
  {
    id: 'Y115',
    kind: '설치 칸',
    title: '해법 A 1박 막내 집게 설치 칸 2레일·1열 → 3레일·3열',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[1, 'maknae']], [[1, 'maknae', installW('clamp', { r: 2, c: 2 })]]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    G: [],
    device: 'clamp',
    offWindowCell: { r: 2, c: 2 },
    phase9: 'NA 장치 일반',
    expect: { group: 'outside', beat: 1, actor: 'maknae', inserted: false, change: { kind: 'install', cell: { r: 1, c: 0 } }, action: installW('clamp', { r: 1, c: 0 }) },
    why: [
      '3레일·3열의 집게는 턱 창에 닿지 않음 → 8박 턱 교대 실패 → 20박 MISSED_BUS. 9단계 G 없음 → 일반 문구.',
      'J2 (3b): 집게(막내 작업대)는 창 밖 칸 → 설치 칸 바꾸기, 정본 열(1열)에서 지금 레일(3레일) 가까운 순: 3레일·1열 → 2레일·1열. 3레일·1열은 배율이 작아(R-2.3 — 리허설 1 의' +
        ' "작은 집게"와 같은 자리) 교대 IoU 미달, 2레일·1열 = 해법 A → 끝까지 성공.',
    ],
  },
  {
    id: 'Y51',
    kind: '옮길 칸',
    title: '리허설 1 1박 막내 집게 옮길 칸 2레일·1열 → 3레일·2열',
    levelId: 'rehearsal1',
    items: editItems(REH1_A_ITEMS, [[1, 'maknae']], [[1, 'maknae', shiftW('clamp', { r: 2, c: 1 })]]),
    firstFailure: { beat: 16, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    G: [],
    device: 'clamp',
    offWindowCell: { r: 2, c: 1 },
    phase9: 'NA 장치 일반',
    expect: { group: 'outside', beat: 1, actor: 'maknae', inserted: false, change: { kind: 'shift', cell: { r: 1, c: 0 } }, action: shiftW('clamp', { r: 1, c: 0 }) },
    why: [
      '사전 배치 집게(3레일·1열)를 같은 레일 이웃 열(3레일·2열)로 옮김(R-5.6 옮기기) → 창 밖 → 8박 턱 교대 실패 → 16박 MISSED_BUS.',
      'J2 (3b): 집게는 사전 배치 장치(own3)·1박 옮기기 대상·창 밖 칸 → 옮길 칸 바꾸기: 그 박 합법 목적지(같은 열 다른 레일 · 같은 레일 이웃 열) 중 창에 닿는 칸, 정본 열(1열) 먼저 →' +
        ' 2레일·1열 = 리허설 1 정답(R-12.12 튜토리얼 "조명 쪽으로") → 끝까지 성공.',
    ],
  },
  {
    id: 'Y27',
    kind: '연결 대상',
    title: '해법 B 3박 막내 하품 캠 연결 대상 턱 부채 → 날개 부채',
    levelId: 'main',
    items: editItems(MAIN_B_ITEMS, [[3, 'maknae']], [[3, 'maknae', attachW('jawCam', 'jawWheel', 'wingFan')]]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    G: [],
    device: 'jawFan',
    phase9: 'NA 못·캠 연결(신호 없음)',
    expect: {
      group: 'outside',
      beat: 3,
      actor: 'maknae',
      inserted: false,
      change: { kind: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'jawFan', changed: ['actuator'] },
      action: attachW('jawCam', 'jawWheel', 'jawFan'),
    },
    why: [
      '턱 부채에 신호가 없어 장치 마스크 밖(R-12.6) → 8박 턱 교대 실패. 날개 부채에 하품 캠이 먼저 걸려 4박 맏이 날개 캠 연결은 ACTUATOR_ALREADY_LINKED 로 거부(R-5.5).',
      '9단계: G 없음 → I-g "신호가 없어 … 못·캠으로 바퀴에 연결" 일반 문구. J2: 맏이의 거부된 연결은 맏이 몫(own3 아님) → (0) 에서 보지 않음.' +
        ' (3b) 막내의 연결은 그 역할 항목, 작동기(날개 부채)도 C(창에 닿을 수 있는 칸·계획 설치)·턱 바퀴는 막내가 맞춘 바퀴 → 일관된 연결이라 한 칸만: 동력원 → 도구 → 작동기 순 →' +
        ' 작동기를 턱 부채로 = 해법 B → 4박 맏이 연결도 받아들여져 끝까지 성공.',
    ],
  },
  {
    id: 'Y184',
    kind: '연결 대상',
    title: '해법 B 3박 막내 하품 캠 연결 대상 턱 부채 → 머리 경첩(고정물)',
    levelId: 'main',
    items: editItems(MAIN_B_ITEMS, [[3, 'maknae']], [[3, 'maknae', attachW('jawCam', 'jawWheel', 'headHinge')]]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    G: [],
    device: 'jawFan',
    phase9: 'NA 못·캠 연결(신호 없음)',
    expect: {
      group: 'outside',
      beat: 3,
      actor: 'maknae',
      inserted: false,
      change: { kind: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'jawFan', changed: ['actuator'] },
      action: attachW('jawCam', 'jawWheel', 'jawFan'),
    },
    why: [
      '고정물(머리 경첩)에도 신호를 걸 수 있지만(R-12.10) 장치 마스크에는 들지 않음 → 턱 부채는 신호 없음 → 8박 턱 교대 실패. 9단계 I-g 일반 문구.',
      'J2 (3b): 막내의 연결, 작동기(머리 경첩)가 C 밖 → 작동기 먼저 → C 의 턱 부채 = 해법 B → 끝까지 성공(9박 맏이 래치는 머리 경첩에 그대로 연결됨).',
    ],
  },
  {
    id: 'Y43',
    kind: '연결 대상',
    title: '해법 A 6박 둘째 꼬리 못 동력원 꼬리 바퀴 → 턱 바퀴',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[6, 'dul']], [[6, 'dul', attachW('tailNail', 'jawWheel', 'tailArm')]]),
    firstFailure: { beat: 35, reason: 'MISSED_BUS', actorId: 'dul' },
    roleId: 'tail',
    handoverBeat: 19,
    G: ['tailArm'],
    device: 'tailArm',
    phase9: 'NA 장치 일반',
    expect: {
      group: 'device',
      beat: 6,
      actor: 'dul',
      inserted: false,
      change: { kind: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'tailArm', changed: ['source'] },
      action: attachW('tailNail', 'tailWheel', 'tailArm'),
    },
    why: [
      '꼬리 못(pins [1])을 턱 바퀴(4·0)에 걸면 c = n mod 4 = 1 ⇔ n ≡ 1(mod 4)에만 발화 — 꼬리 필수 박(홀수 박) 절반을 놓쳐 19박(c = 3) 불발 → 19박 꼬리 교대 실패 → 35박 MISSED_BUS.',
      '9단계: 꼬리 회전팔은 G(위상 무관 — 턱 바퀴 위상을 바꾸면 창에 닿음)지만 후보는 6박 연결 빼기·턱 바퀴 조정(공유 — 막내 몫)뿐이라 못 찾음 → 일반 문구.',
      'J2 (1): 턱 바퀴는 G 밖 집게도 돌리는 공유 바퀴이고 둘째가 맞춘 바퀴(2박 조정·8박 가동 = 꼬리 바퀴)도 아님 → 의심스러운 연결을 맨 앞에서: 빼기(신호 없음 → 실패) →' +
        ' 동력원을 둘째가 맞춘 꼬리 바퀴로 = 해법 A → 끝까지 성공.',
    ],
  },
  {
    id: 'Z50',
    kind: '빠뜨림',
    title: '해법 A 2박 막내 못 연결 빠뜨림',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[2, 'maknae']]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    G: [],
    device: 'clamp',
    phase9: 'NA 못·캠 연결(신호 없음)',
    expect: {
      group: 'insert',
      beat: 7,
      actor: 'maknae',
      inserted: true,
      change: { kind: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp', changed: [] },
      action: attachW('jawNail', 'jawWheel', 'clamp'),
    },
    why: [
      '집게(2레일·1열)에 신호가 없어 장치 마스크 밖 → 8박 교대 실패. 9단계 I-g 일반 문구(G 없음).',
      'J2 (4b) 빠진 연결: 8박 시작에 신호가 없는 후보 장치 = 집게 → 교대 전 가장 늦은 합법 빈 칸 = 7박 막내(6·7박 비어 있음) → 도구 = 막내 작업대의 못(먼저)·하품 캠,' +
        ' 동력원 = 막내가 맞춘 턱 바퀴 먼저 → 7박 못 → 턱 바퀴 → 집게. 턱 바퀴 4·0 은 5박 가동 → 6박부터 돎, 7박 연결 → 8박부터 신호(R-5.9): c(8) = 0 ∈ pins → snap 발화 = 해법 A 의 8박과 같은 집게 →' +
        ' 교대 성공. 못·snap 은 발화 박(c ≡ 0)만 정하고 홀짝 기억이 없어 8박 뒤는 해법 A 와 같음 → 끝까지 성공.',
    ],
  },
  {
    id: 'Z150',
    kind: '빠뜨림',
    title: '해법 A 1박 막내 집게 설치 빠뜨림',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[1, 'maknae']]),
    firstFailure: { beat: 20, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    G: [],
    device: 'clamp',
    phase9: 'NA 장치 일반',
    expect: { group: 'insert', beat: 1, actor: 'maknae', inserted: true, change: { kind: 'install', cell: { r: 1, c: 0 } }, action: installW('clamp', { r: 1, c: 0 }) },
    why: [
      '집게가 없어 2박 못 연결이 거부(NO_SUCH_ACTUATOR) → 턱 창에 장치 없음 → 8박 교대 실패. 9단계 G 없음 → 일반 문구.',
      'J2: (0) 거부된 2박 연결의 값 바꾸기(그 박에 있는 다른 C 장치 날개 회전팔로)는 턱 창에 맞지 않아 실패. (4a) 빠진 설치: 2박 연결이 쓰는데 8박 시작에 없는 C 장치 = 집게 →' +
        ' 그 연결 박(2) 전 빈 칸 = 1박 막내 → 창에 닿는 칸, 정본 열(1열)·정본 레일(3레일)부터: 3레일·1열(작음 — 실패) → 2레일·1열 = 해법 A → 2박 연결도 받아들여져 끝까지 성공.',
    ],
  },
  {
    id: 'Z241',
    kind: '빠뜨림',
    title: '해법 A 4박 둘째 꼬리 회전팔 설치 빠뜨림',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[4, 'dul']]),
    firstFailure: { beat: 35, reason: 'MISSED_BUS', actorId: 'dul' },
    roleId: 'tail',
    handoverBeat: 19,
    G: [],
    device: 'tailArm',
    phase9: 'NA 장치 일반',
    expect: { group: 'insert', beat: 4, actor: 'dul', inserted: true, change: { kind: 'install', cell: { r: 0, c: 4 } }, action: installW('tailArm', { r: 0, c: 4 }) },
    why: [
      '꼬리 회전팔이 없어 6박 꼬리 못 연결 거부(NO_SUCH_ACTUATOR) → 19박 교대 실패 → 35박 MISSED_BUS. 9단계 G 없음 → 일반 문구.',
      'J2 (4a): 6박 연결이 쓰는데 없는 C 장치 = 꼬리 회전팔 → 6박 전 둘째 빈 칸: 5박은 꼬리 필수 박(홀수 — REQUIRED_BEAT_CONFLICT)이라 4박 → 정본 열(5열)·정본 레일(2레일)부터:' +
        ' 2레일·5열 → 1레일·5열 = 해법 A → 끝까지 성공.',
    ],
  },
  {
    id: 'Z66',
    kind: '빠뜨림',
    title: '리허설 1 1박 막내 집게 옮기기 빠뜨림(집게가 3레일·1열에 그대로)',
    levelId: 'rehearsal1',
    items: editItems(REH1_A_ITEMS, [[1, 'maknae']]),
    firstFailure: { beat: 16, reason: 'MISSED_BUS', actorId: 'maknae' },
    roleId: 'jaw',
    handoverBeat: 8,
    G: ['clamp'],
    device: 'clamp',
    phase9: 'NA 장치 일반',
    expect: { group: 'insert', beat: 7, actor: 'maknae', inserted: true, change: { kind: 'shift', cell: { r: 1, c: 0 } }, action: shiftW('clamp', { r: 1, c: 0 }) },
    why: [
      '사전 배치 집게가 3레일·1열(배율이 작음)에 남아 8박 장치 IoU 미달 → 교대 실패 → 16박 MISSED_BUS(= reh1-small-clamp 대조군). 집게는 연결돼 창에 닿아 G 에 든다.',
      '9단계: G 를 건드린 2박 연결·3박 조정·5박 가동의 빼기·값 바꾸기는 모두 그림자 크기를 못 바꿔 실패 → 일반 문구.',
      'J2 (4c) 빠진 옮기기: 사전 배치 C 장치인데 T 전 받아들여진 옮기기가 없음 → 교대 전 가장 늦은 빈 칸 = 7박 막내 → 창에 닿는 목적지, 정본 열(1열) 먼저 지금 레일(3레일)에 가까운 순:' +
        ' 2레일·1열 → 8박 시작에 2레일(R-5.9) = 리허설 1 정답 자리 → 8박 교대 성공, 9박 퇴장 → 끝까지 성공.',
    ],
  },
];

// ───────────── 11단계 (엔진) K3·K4·K6·K7 고정물 — 검토관 새 적대 말뭉치(phase10 critic corpus10c.json)·9단계 검토관 corpus9.json·10단계 처방 따라하기 말뭉치 ─────────────

/** 저장 해법 하나의 항목(바탕 해법 + 실수 편집으로 사례를 적는다) */
export const solItems = (id: string): Item[] => {
  const sol = SOLUTIONS.find((x) => x.id === id);
  if (!sol) throw new Error(`해법 없음: ${id}`);
  return sol.plan.entries.map((e) => [e.beat, e.actor, e.action] as Item);
};
const walkTo = (r: number, c: number): Action => ({ type: 'move', path: [{ r, c }], gait: 'walk' });
const walkExit: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };

/**
 * K3: 대기 역할 후보 장치 보호·동반 꼬리 유효성. 패널(첫 실패 박)에 의심 한도 실패와 동반 실패가 함께 있다.
 *  - forbiddenDrop: 10단계 의심 반사실이 첫 고칠 것으로 낸 편집(동반 실패 역할의 장치를 지움) — 11단계는 이것을 고르면 안 된다. 없으면 null.
 *  - co: 의심 패널의 동반 실패, coFix: 그 실패의 원래 처방이 무엇으로 정해지는가(교대 지목 / 역할 큐 지목)
 *  - stillFixable: 의심 지목과 그 원래 처방을 함께 적용해도 원래 처방의 목표가 이뤄지는가(손 셈)
 */
export interface K3Case {
  id: string;
  title: string;
  levelId: 'main' | 'rehearsal2';
  items: Item[];
  panel: { beat: number; reasons: FailReason[] };
  forbiddenDrop: [number, string] | null;
  co: { reason: FailReason; actorId?: string; roleId?: string };
  coFix: 'handover' | 'roleCue';
  stillFixable: boolean;
  why: string[];
}

export const K3_CASES: readonly K3Case[] = [
  {
    id: 'Q8',
    title: '정각 탑승 해법 + 1박 맏이 날개 회전팔 2레일·3열 + 6박 둘째 꼬리 못 연결을 11박으로 밂',
    levelId: 'main',
    items: editItems(solItems('main-deadline-exact'), [[6, 'dul'], [1, 'mat']], [[1, 'mat', { type: 'install', tool: 'wingArm', cell: { r: 1, c: 2 } }], [11, 'dul', { type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'tailArm' }]]),
    panel: { beat: 35, reasons: ['SUSPICION', 'MISSED_BUS'] },
    forbiddenDrop: [4, 'dul'],
    co: { reason: 'MISSED_BUS', actorId: 'dul' },
    coFix: 'handover',
    stillFixable: true,
    why: [
      '11박은 꼬리 필수 박(홀수, R-4.4)이라 둘째의 연결이 REQUIRED_BEAT_CONFLICT 로 거부 → 꼬리 회전팔(4박 1레일·5열 설치, 둘째 작업대)에 신호 없음 → 19박 꼬리 교대 실패 → 35박 MISSED_BUS.',
      '날개 회전팔이 2레일·3열(통로 열)에 있어 날개 그림자가 틀려 오차가 쌓이고, 신호 없는 꼬리 장치도 꼬리 큐를 맞추지 못해 35박 의심 ≥ 100.',
      '10단계 의심 지목 "4박 꼬리 회전팔 설치를 빼기"는 꼬리 오차는 없애지만 꼬리 교대를 고칠 원래 길(11박 연결을 12박으로)의 장치를 없앤다 — 꼬리 회전팔은 둘째가 연결하려 한(11박 거부된 연결의 대상) 후보 장치 O(꼬리, 19).' +
        ' K3: 원래 실패하던 대기 교대의 자기 장치를 치우는 편집은 그 교대도 성립시킬 때만 고쳐짐 → 4박 빼기는 19박 꼬리 교대를 성립시키지 못해 버림.',
      '동반 실패(둘째 막차 놓침)의 원래 처방 = 11박 연결을 12박(꼬리 빈 박 — 짝수라 R-4.4 충돌 없음)으로 옮기기. 11단계 의심 지목은 1박 맏이 날개 회전팔 칸 바꾸기(날개 장치 — 꼬리 장치·꼬리 바퀴·둘째 항목 밖)라' +
        ' 그 처방과 같은 (박, 배우)를 고치지 않고 꼬리 길을 건드리지 않음 → 함께 적용해도 12박 연결이 받아들여져 19박 꼬리 교대 성립 → stillFixable = true.',
    ],
  },
  {
    id: 'R153',
    title: '정각 탑승 해법 + 6박 둘째 꼬리 못을 턱 바퀴·머리 경첩에 연결',
    levelId: 'main',
    items: editItems(solItems('main-deadline-exact'), [[6, 'dul']], [[6, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'headHinge' }]]),
    panel: { beat: 35, reasons: ['SUSPICION', 'MISSED_BUS'] },
    forbiddenDrop: [4, 'dul'],
    co: { reason: 'MISSED_BUS', actorId: 'dul' },
    coFix: 'handover',
    stillFixable: false,
    why: [
      '꼬리 못이 머리 경첩(고정물)에 걸려 꼬리 회전팔에 신호 없음 → 19박 꼬리 교대 실패 → 35박 MISSED_BUS. 턱 바퀴 박자로 머리 경첩이 움직여 오차가 쌓여 35박 의심 ≥ 100.',
      '10단계 의심 지목 "4박 꼬리 회전팔 설치를 빼기"는 연결 대상이 후보가 아닌(고정물) 둘째가 설치한 꼬리 장치를 치운다 — O(꼬리, 19) = 둘째가 설치한 꼬리 회전팔 → K3 로 버림.',
      '동반 실패의 원래 처방 = 6박 연결의 작동기·바퀴를 꼬리 회전팔·꼬리 바퀴로 바꾸기(같은 6박 둘째 항목). 의심을 내리는 편집이 그 6박 연결을 빼는 것이면 두 처방이 같은 (박, 배우)를 다르게 고쳐 원래 처방을 그대로 따를 수 없다 → stillFixable = false(꼬리 대신 단서).',
    ],
  },
  {
    id: 'Q44',
    title: '정각 탑승 해법 + 4박 맏이 날개 캠을 머리 경첩에 + 8박 둘째 꼬리 바퀴 가동을 5박으로 밂',
    levelId: 'main',
    items: editItems(solItems('main-deadline-exact'), [[8, 'dul'], [4, 'mat']], [[4, 'mat', { type: 'attach', tool: 'wingCam', source: 'wingWheel', actuator: 'headHinge' }], [5, 'dul', { type: 'start', wheel: 'tailWheel' }]]),
    panel: { beat: 35, reasons: ['SUSPICION', 'MISSED_BUS'] },
    forbiddenDrop: null,
    co: { reason: 'MISSED_BUS', actorId: 'dul' },
    coFix: 'handover',
    stillFixable: true,
    why: [
      '5박은 꼬리 필수 박(홀수)이라 둘째의 가동이 거부 → 꼬리 바퀴 멈춤 → 19박 꼬리 교대 실패 → 35박 MISSED_BUS. 날개 캠이 머리 경첩을 날개 박자로 움직여 오차가 쌓임 → 35박 의심 ≥ 100.',
      '의심 지목(4박 맏이 연결 빼기)은 맏이 항목·날개 바퀴 박자 밖의 머리 경첩만 건드린다 — 꼬리 장치·꼬리 바퀴·둘째 항목과 무관.',
      '동반 실패의 원래 처방(꼬리 바퀴 가동을 빈 짝수 박으로)은 그 편집과 함께 적용해도 19박 꼬리 교대를 성립 → stillFixable = true(꼬리가 참). 10단계 검토관 "거짓"은 의심 원인 줄에 동반 꼬리가 없던 것(UI 몫).',
    ],
  },
  {
    id: 'T47@2',
    title: '리허설 2 쉬며 걷기 + 1박 막내 턱 바퀴 4·1 + 4박 맏이 턱 바퀴 4·1(처방 따라하기 2단계 계획)',
    levelId: 'rehearsal2',
    items: editItems(solItems('reh2-rest-walk'), [], [[1, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 1 }], [4, 'mat', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 1 }]]),
    panel: { beat: 7, reasons: ['SUSPICION', 'POST_EXIT_CUE'] },
    forbiddenDrop: null,
    co: { reason: 'POST_EXIT_CUE', roleId: 'jaw' },
    coFix: 'roleCue',
    stillFixable: true,
    why: [
      '사전 설치 턱 장치(집게, 리허설 2)의 바퀴 위상이 1박·4박에 두 번 4·1 로 바뀌어 필수 박 발화·빈 박 정지가 어긋남 → 오차 누적 → 7박 의심 한도(20, 리허설 2) + 마지막 퇴장 뒤 턱 큐 실패.',
      '역할 큐 지목(F = 첫 턱 큐 실패 박)의 원래 처방과 의심 지목이 같은 1박 조정 빼기 — 함께 적용하면 F 까지 턱 큐 통과(원래 처방의 목표). 7박 턱 퇴장 뒤 실패는 4박 맏이 조정이 남긴 다른 원인 → 꼬리 "따로 고침"이 참.',
    ],
  },
  {
    id: 'T72@2',
    title: '리허설 2 달리기 + 4박 맏이 턱 바퀴 4·3 + 5박 맏이 집게 1레일·1열로 옮기기(처방 따라하기 2단계 계획)',
    levelId: 'rehearsal2',
    items: editItems(solItems('reh2-run'), [], [[4, 'mat', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 3 }], [5, 'mat', { type: 'shift', actuator: 'clamp', cell: { r: 0, c: 0 } }]]),
    panel: { beat: 7, reasons: ['SUSPICION', 'POST_EXIT_CUE'] },
    forbiddenDrop: null,
    co: { reason: 'POST_EXIT_CUE', roleId: 'jaw' },
    coFix: 'roleCue',
    stillFixable: true,
    why: [
      '4박 턱 바퀴 위상 4·3 으로 필수 박 발화·빈 박 정지가 어긋나고 5박 집게를 1레일·1열(조명 쪽 — 그림자가 커짐, R-2.3)로 옮겨 윤곽이 틀림 → 오차 누적 → 7박 의심 한도 + 턱 퇴장 뒤 큐 실패.',
      '역할 큐 지목과 의심 지목이 같은 4박 조정 빼기 — 함께 적용하면 그 처방의 목표(F 까지 턱 큐 통과)가 이뤄짐. 7박 실패는 5박 옮기기가 남긴 다른 원인.',
    ],
  },
];

/**
 * K4: 공유 바퀴 박자 편집 금지·연결 바퀴 우선. 막내(턱)의 못·캠이 날개 바퀴에 걸렸고(날개 바퀴 = 맏이가 5박에 처음 맞춘 바퀴), 날개 교대는 다른 실수로 원래 실패.
 *  - retune 은 (i) 8박 턱 교대를 성립시켜도 날개 바퀴 박자를 바꿔 원래 실패하던 날개 교대의 길을 없앰 → rejected(breaks 날개)
 *  - foreignRoles = ['wing'], linkFirst = true, blameHandover culprit = 그 연결의 동력원만 턱 바퀴로(무리 device)
 */
export interface K4Case {
  id: string;
  title: string;
  items: Item[];
  wing: number;
  link: { beat: number; tool: string; actuator: string };
  why: string[];
}
export const K4_CASES: readonly K4Case[] = [
  {
    id: 'Q53',
    title: '해법 A + 2박 막내 하품 캠을 날개 바퀴에(빨래집게) + 1박 맏이 날개 회전팔 설치 빠뜨림',
    items: editItems(MAIN_A_ITEMS, [[2, 'maknae'], [1, 'mat']], [[2, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'clamp' }]]),
    wing: 39,
    link: { beat: 2, tool: 'jawCam', actuator: 'clamp' },
    why: [
      '집게 신호가 날개 바퀴(8박 시작엔 아직 멈춤 — 맏이 가동은 8박)에 걸려 8박 턱 교대 실패. 날개 회전팔이 없어 4박 맏이 연결 거부 → 39박 날개 교대 실패(원래 실패).',
      '10단계 retune "5박 조정 4·0 + 7박 날개 바퀴 가동"은 맏이가 5박에 처음 맞춘 날개 바퀴의 위상·가동을 바꾼다 → W(날개, 39) 박자 편집, 날개 교대를 성립시키지 못하므로 K4 로 버림(breaks 날개 39).',
      '처방 순서: 막내 자신의 연결이 다른 역할 바퀴에 걸림(linkFirst) → 연결 바퀴 바꾸기가 먼저. 동력원만 턱 바퀴(막내가 3박 조정·5박 가동으로 맞춘 바퀴)로 바꾸면 해법 A 의 박자(4·0, 5박 가동) → 8박 턱 교대 성공.',
    ],
  },
  {
    id: 'Q72',
    title: '해법 B + 3박 막내 하품 캠을 날개 바퀴에(턱 부채) + 4박 맏이 날개 캠 연결 빠뜨림',
    items: editItems(MAIN_B_ITEMS, [[3, 'maknae'], [4, 'mat']], [[3, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'jawFan' }]]),
    wing: 31,
    link: { beat: 3, tool: 'jawCam', actuator: 'jawFan' },
    why: [
      '턱 부채 캠이 날개 바퀴에 걸려 8박 턱 교대 실패. 날개 부채에 신호가 없어 31박 날개 교대 실패(원래 실패) — 날개 바퀴는 맏이가 5박에 처음 맞춘(4·2) 바퀴.',
      'retune(5박 맏이 조정 위상 + 7박 날개 바퀴 가동)은 W(날개, 31) 박자 편집 → 날개 교대 미성립 → 버림. 연결 바퀴 바꾸기(3박 동력원 → 턱 바퀴, 막내가 2박에 맞춘 4·0) = 해법 B → 8박 턱 교대 성공.',
    ],
  },
  {
    id: 'Y220',
    title: '해법 A + 2박 막내 못을 날개 바퀴에 + 1박 맏이 날개 회전팔 2레일·2열',
    items: editItems(MAIN_A_ITEMS, [[2, 'maknae'], [1, 'mat']], [[2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'clamp' }], [1, 'mat', { type: 'install', tool: 'wingArm', cell: { r: 1, c: 1 } }]]),
    wing: 39,
    link: { beat: 2, tool: 'jawNail', actuator: 'clamp' },
    why: [
      '9단계 검토관 Y220(QA O-45). 날개 회전팔이 2레일·2열이라 날개 그림자가 목표와 어긋나 39박 날개 교대 실패(원래 실패).',
      'retune 은 맏이가 맞춘 날개 바퀴 박자를 바꿈 → 버림. 막내 연결을 날개 바퀴에서 턱 바퀴로 옮겨 거는 것은 날개 바퀴 박자도 날개 장치도 바꾸지 않음(다른 장치를 그 바퀴에서 떼는 연결 — 11단계 (b1) 정의) → 요구 없음 → 8박 턱 교대 성공(해법 A 박자).',
    ],
  },
  {
    id: 'Y259',
    title: '해법 B + 3박 막내 못을 날개 바퀴에 + 4박 맏이 래치를 날개 부채에 + 5박 맏이 날개 바퀴 4·1',
    items: editItems(MAIN_B_ITEMS, [[3, 'maknae'], [4, 'mat'], [5, 'mat']], [[3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'jawFan' }], [4, 'mat', { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'wingFan' }], [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 1 }]]),
    wing: 31,
    link: { beat: 3, tool: 'jawNail', actuator: 'jawFan' },
    why: [
      '9단계 검토관 Y259. 날개 부채에 래치(한 번만 발화)라 31박 날개 교대 실패(원래 실패). 날개 바퀴는 맏이가 5박에 처음 맞춘 바퀴.',
      'retune 은 그 박자를 바꿈 → 버림. 3박 막내 못의 동력원만 턱 바퀴로(막내가 2박에 4·0, 5박 가동) → 8박 턱 교대 성공.',
    ],
  },
];

/**
 * K6: 퇴장 이동 실수의 계산 처방(probeExitMove) — 검토관 (s) 퇴장·이동 묶음 대표. 모두 그 배우 교대는 이미 성공(또는 역할 없음)이고 마감 박에 MISSED_BUS.
 * expect: 고를 편집(종류·원래 박·새 박·이동)과 탑승 박.
 */
export interface K6Case {
  id: string;
  title: string;
  levelId: 'main' | 'rehearsal1';
  items: Item[];
  actorId: string;
  deadline: number;
  expect: { kind: 'move' | 'path' | 'insert'; beat: number; toBeat: number; action: Action; boardBeat: number; rejectedReason: string | null };
  why: string[];
}
export const K6_CASES: readonly K6Case[] = [
  {
    id: 'S0',
    title: '리허설 1 + 9박 막내 퇴장 이동을 6박으로 당김(교대 8박 전)',
    levelId: 'rehearsal1',
    items: editItems(REH1_A_ITEMS, [[9, 'maknae']], [[6, 'maknae', walkExit]]),
    actorId: 'maknae',
    deadline: 16,
    expect: { kind: 'move', beat: 6, toBeat: 9, action: walkExit, boardBeat: 9, rejectedReason: 'STILL_BOUND' },
    why: [
      '6박엔 막내가 아직 턱을 쥠(8박 교대) → 퇴장 거부 STILL_BOUND(역할을 쥔 채 퇴장 불가) → 다른 퇴장 예약 없음 → 16박 MISSED_BUS. 8박 교대는 성공.',
      '앞 빈 박(5·4·3박)은 모두 교대 전이라 같은 거부 → 당기기 없음. 뒤 빈 박: 7박(교대 전, 거부) → 9박(교대 뒤, 막내 자리에서 트랩으로 한 걸음 — 리허설 1 출구는 막내 자리·통로에서) → 9박 탑승 = 리허설 1 해법.',
    ],
  },
  {
    id: 'S7',
    title: '해법 B + 34박 맏이 통로 이동을 36박으로 밂',
    levelId: 'main',
    items: editItems(MAIN_B_ITEMS, [[34, 'mat']], [[36, 'mat', walkTo(1, 2)]]),
    actorId: 'mat',
    deadline: 45,
    expect: { kind: 'move', beat: 36, toBeat: 34, action: walkTo(1, 2), boardBeat: 35, rejectedReason: null },
    why: [
      '35박 퇴장 이동은 맏이가 아직 통로(2레일·3열)에 없어 거부(NOT_ADJACENT — 종합 무대 트랩은 통로에서만) → 36박에 통로로 가도 퇴장 예약이 없음 → 45박 MISSED_BUS. 31박 교대는 성공.',
      '항목 순서: 거부된 35박 퇴장 먼저 — 앞 빈 박(34·33·32)엔 통로에 없어 합법 아님. 다음 받아들여진 36박 통로 이동을 앞 빈 박 34박으로 당기면 35박 퇴장이 받아들여져 35박 탑승(해법 B 그대로).',
    ],
  },
  {
    id: 'S9',
    title: '해법 B + 35박 맏이 퇴장 이동 빠뜨림',
    levelId: 'main',
    items: editItems(MAIN_B_ITEMS, [[35, 'mat']]),
    actorId: 'mat',
    deadline: 45,
    expect: { kind: 'insert', beat: 35, toBeat: 35, action: walkExit, boardBeat: 35, rejectedReason: null },
    why: [
      '34박에 통로에 섰지만 퇴장 예약이 없음 → 45박 MISSED_BUS. 거부된 이동이 없으므로 (c) 마지막 받아들여진 이동(34박) 뒤 첫 빈 박 35박에 출구로 가는 합법 이동(통로 → 트랩 걷기, 출구 거리 0) 넣기 → 35박 탑승.',
    ],
  },
  {
    id: 'S2',
    title: '쉬며 걷기 해법 + 12박 막내 통로 이동 빠뜨림 + 2박 둘째 꼬리 바퀴 2·1',
    levelId: 'main',
    items: editItems(solItems('main-rest-walk'), [[2, 'dul'], [12, 'maknae']], [[2, 'dul', { type: 'tune', wheel: 'tailWheel', period: 2, phase: 1 }]]),
    actorId: 'maknae',
    deadline: 20,
    expect: { kind: 'path', beat: 13, toBeat: 13, action: { type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }], gait: 'run' }, boardBeat: 13, rejectedReason: 'NOT_ADJACENT' },
    why: [
      '막내가 통로로 가지 않아 13박 퇴장 거부(NOT_ADJACENT) → 20박 MISSED_BUS. 8박 교대는 성공(꼬리 조정 실수는 19박 꼬리 교대의 몫 — 다른 항목).',
      '(a) 13박 퇴장을 다른 빈 박으로 옮겨도 통로에 없어 모두 거부. (b) 거부된 13박 항목을 그 박에 할 수 있는 이동 중 출구 거리가 가장 짧은 것으로: 달려서 통로 → 트랩(두 걸음, 출구 거리 0) → 13박 탑승.' +
        ' (c) 12박에 통로 이동 넣기도 같은 효과지만 (b) 가 먼저.',
    ],
  },
  {
    id: 'S17',
    title: '쉬며 걷기 해법 + 42박 맏이 통로 이동을 44박으로 밂',
    levelId: 'main',
    items: editItems(solItems('main-rest-walk'), [[42, 'mat']], [[44, 'mat', walkTo(1, 2)]]),
    actorId: 'mat',
    deadline: 45,
    expect: { kind: 'move', beat: 44, toBeat: 42, action: walkTo(1, 2), boardBeat: 43, rejectedReason: null },
    why: ['43박 퇴장 거부(통로에 없음) → 45박 MISSED_BUS. 44박 통로 이동을 앞 빈 박 42박으로 당기면 43박 퇴장 → 43박 탑승.'],
  },
  {
    id: 'S114',
    title: '정각 탑승 해법 + 35박 둘째 퇴장을 36박으로 밂(마감 뒤)',
    levelId: 'main',
    items: editItems(solItems('main-deadline-exact'), [[35, 'dul']], [[36, 'dul', walkExit]]),
    actorId: 'dul',
    deadline: 35,
    expect: { kind: 'move', beat: 36, toBeat: 35, action: walkExit, boardBeat: 35, rejectedReason: null },
    why: ['둘째 마감 35박(정각 탑승)인데 퇴장이 36박 → 35박 MISSED_BUS. 마감 뒤 항목(너무 늦음)을 앞 빈 박 35박으로 당기면 35박 정각 탑승(SPEC: 마감 박 정각 탑승 허용).'],
  },
  {
    id: 'S119',
    title: '해법 B + 35박 맏이 퇴장을 32박으로 당김(통로 이동 34박 전)',
    levelId: 'main',
    items: editItems(MAIN_B_ITEMS, [[35, 'mat']], [[32, 'mat', walkExit]]),
    actorId: 'mat',
    deadline: 45,
    expect: { kind: 'move', beat: 32, toBeat: 35, action: walkExit, boardBeat: 35, rejectedReason: 'NOT_ADJACENT' },
    why: [
      '32박엔 아직 통로에 없어 퇴장 거부 → 34박 통로 이동 뒤 퇴장 예약 없음 → 45박 MISSED_BUS.',
      '당기기: 32박 퇴장의 앞 빈 박은 통로 전이라 합법 아님, 34박 통로 이동을 33박으로 당겨도 32박 퇴장은 여전히 그 앞이라 탑승 못 함. 미루기: 32박 퇴장 → 33박(통로 전, 거부) → 35박(34박 통로 도착 뒤) → 35박 탑승.',
    ],
  },
];

/**
 * K7: 부작용 처방 금지. newlyRejected = 편집 밖 항목 중 원래 받아들여지다 목표 박 이하에서 새로 거부된 행동.
 *  - O47(QA O-47, M-r1-82001): 리허설 1 + 6박 막내 집게를 2레일·2열로 옮기기. 10단계 처방 '1박 빨래집게 옮기기를 7박으로 옮기기'는 6박 옮기기를 거부되게 만들어 피한 우회
 *    (부작용) — 11단계는 창에 닿던 장치를 창 밖으로 옮긴 6박 옮기기 빼기(부작용 없음)를 고른다.
 *  - X46: 해법 B + 16박 맏이 큰 우산 3레일·3열 설치 + 33박 맏이 쌍못을 턱 바퀴·큰 우산에 연결. 날개 큐를 고치는 지목은 큰 우산 설치 빼기뿐이고 그러면 33박 연결이 새로 거부(NO_SUCH_ACTUATOR)
 *    — 다른 고쳐짐이 없을 때만 고르고 newlyRejected 로 밝힌다.
 */
export const K7_O47_ITEMS: Item[] = editItems(REH1_A_ITEMS, [], [[6, 'maknae', { type: 'shift', actuator: 'clamp', cell: { r: 1, c: 1 } }]]);
export const K7_X46_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [], [
  [16, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 2, c: 2 } }],
  [33, 'mat', { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'umbrella' }],
]);
export const WHY_K7 = [
  'O47: 리허설 1 집게는 1박에 2레일·1열(턱 창 칸)로 옮겨지고 6박에 2레일·2열(창 밖)로 다시 옮겨져 8박 교대 실패 → 16박 MISSED_BUS.' +
    ' 1박 옮기기를 7박으로 미루면 6박 시점 집게가 아직 3레일·1열이라 2레일·2열로의 옮기기가 대각선(BAD_SHIFT — R-5.6 옮기기는 같은 열 다른 레일·옆 열만)으로 거부되고 7박에 2레일·1열로 → 교대 성공.' +
    ' 목표(8박) 이하에서 원래 받아들여진 6박 옮기기가 거부되는 부작용 처방. 부작용 없는 고쳐짐 = 6박 옮기기 빼기(집게가 2레일·1열에 남음 = 리허설 1 해법).',
  'X46: 큰 우산(맏이 작업대)이 16박 3레일·3열에 서서 날개 창을 가리고 33박 연결로 턱 박자에 움직여 34박 날개 큐 실패 → 36박 퇴장 뒤 큐 실패.' +
    ' 33박 연결만 빼면 우산 그림자가 남아 34박 실패 그대로, 우산 설치를 빼면 34박까지 날개 큐 통과 — 그때 33박 연결은 대상이 없어 NO_SUCH_ACTUATOR 로 새로 거부(목표 박 34 이하).',
];

/**
 * 11단계 보완 [K7′] (K7 의 짝 — 처방 따라하기 막는 결함 R185): newlyAccepted = 편집 밖 장치 행동 중 목표 박 뒤에 있고 원래 거부됐는데 편집 뒤 받아들여지는 것.
 * 목표 뒤라 목표를 이룬 수단일 수 없고, 계획에 적혀 있었지만 원래 무대에서는 일어나지 않던 장치 변화가 처방이 확인한 범위(목표·패널 박) 밖까지 무대를 바꾼다 —
 * 고르는 순서는 그대로 두고 '(그러면 {b}박 {배우} {행동}이 새로 받아들여짐)'으로 밝힌다. 목표 박 이하의 새 받아들여짐(넣은 설치로 연결이 살아남 등)은 수단이라 세지 않는다.
 */
export interface K7pCase {
  id: string;
  title: string;
  levelId: string;
  items: Item[];
  /** 지목 함수: 교대 지목(blameHandover) · 역할 큐 지목(blameRoleCue) */
  kind: 'handover' | 'roleCue';
  roleId: string;
  /** 목표 박(교대 박 T · 역할 큐 실패 박 F) */
  goalBeat: number;
  /** 지목(10단계·11단계와 같음 — 고르는 순서는 바뀌지 않음) */
  culprit: { beat: number; actor: string; removed: boolean };
  /** 기대 newlyAccepted(박 순) */
  accepted: Array<{ beat: number; actor: string; type: Action['type']; origReason: string }>;
  why: string[];
}
export const K7P_CASES: readonly K7pCase[] = [
  {
    id: 'R185',
    title: '해법 B + 24박 맏이 날개 부채를 3레일·3열로 옮기기 + 33박 맏이 큰 우산을 3레일·3열에 설치',
    levelId: 'main',
    items: editItems(MAIN_B_ITEMS, [], [
      [24, 'mat', { type: 'shift', actuator: 'wingFan', cell: { r: 2, c: 2 } }],
      [33, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 2, c: 2 } }],
    ]),
    kind: 'handover',
    roleId: 'wing',
    goalBeat: 31,
    culprit: { beat: 24, actor: 'mat', removed: true },
    accepted: [{ beat: 33, actor: 'mat', type: 'install', origReason: 'CELL_HAS_DEVICE' }],
    why: [
      '원래: 24박에 날개 부채가 3레일·3열로 옮겨져 31박 날개 교대 실패(장치 그림자 IoU 0.27) → 맏이가 역할을 쥔 채라 34·35박 이동이 REQUIRED_BEAT_CONFLICT 로 거부 → 45박 MISSED_BUS.' +
        ' 33박 큰 우산 설치는 3레일·3열에 이미 날개 부채가 있어 CELL_HAS_DEVICE 로 거부 — 원래 무대에 큰 우산은 없고 인사는 105→106박 완주(bowCount 1).',
      '지목 = 24박 옮기기 빼기(부채가 제자리에 남아 31박 교대 성공). 그러면 3레일·3열이 비어 33박 큰 우산 설치가 받아들여짐(목표 31 뒤 — 새로 받아들여짐).' +
        ' 큰 우산 그림자가 턱 창(36박 퇴장 뒤 큐 실패 — 잔여로 예고)과 머리 창(103~110박 인사 분류 모두 X — 105박 래치는 발화하지만 인사 미완주, 110박 BOW)을 가린다.',
      '34·35박 맏이 이동이 받아들여지는 것은 교대 목표 자체의 결과(배우 행동)라 세지 않음. 33박 설치까지 빼면 처음부터 성공(연쇄 2번 — 다음 패널 처방).',
    ],
  },
  {
    id: 'T14',
    title: '해법 A − 10·11박 막내 + 7박 막내 날개 바퀴 2·1 + 9박 막내 달려서 퇴장 + 33박 맏이 큰 우산 2레일·3열 + 41박 맏이 큰 우산 3레일·1열',
    levelId: 'main',
    items: editItems(MAIN_A_ITEMS, [[10, 'maknae'], [11, 'maknae']], [
      [7, 'maknae', { type: 'tune', wheel: 'wingWheel', period: 2, phase: 1 }],
      [9, 'maknae', { type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }], gait: 'run' }],
      [33, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 1, c: 2 } }],
      [41, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 2, c: 0 } }],
    ]),
    kind: 'roleCue',
    roleId: 'tail',
    goalBeat: 35,
    culprit: { beat: 33, actor: 'mat', removed: true },
    accepted: [{ beat: 41, actor: 'mat', type: 'install', origReason: 'NO_TOOL' }],
    why: [
      '원래: 33박 큰 우산(2레일·3열)이 꼬리 창에 그림자를 드리워 35박 꼬리 큐 어긋남(의심 패널). 41박 두 번째 큰 우산 설치는 우산이 이미 무대에 있어(작업대에 없음) NO_TOOL 로 거부.',
      '지목 = 33박 우산 설치 빼기(침입). 그러면 41박 우산 설치가 받아들여져 3레일·1열에 큰 우산이 선다(목표 F = 35 뒤 — 새로 받아들여짐, 처방이 확인하지 않은 박의 무대 변화).',
    ],
  },
];
/**
 * K7′ 대조(목표 박 이하의 새 받아들여짐은 세지 않음 — 수단): 해법 B − 1박 막내 턱 부채 설치 + 5박 맏이 날개 바퀴 4·0(Q29).
 * 8박 턱 교대 지목 = 1박 턱 부채 설치 넣기 — 그러면 3박 막내 하품 캠 연결(원래 NO_SUCH_ACTUATOR)이 받아들여져 교대를 이룬다(3 ≤ 목표 8).
 */
export const K7P_MEANS_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [[1, 'maknae']], [[5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 }]]);

// ───────────── 12단계 (엔진) L1·L2·L3·L5 고정물 — 11단계 검토관 새 적대 말뭉치(phase11 critic corpus11c.json)·처방 따라하기 850(phase10 follow corpus10.json) ─────────────

/**
 * L1 (a)·(b) 처방 편집의 부작용 밝힘·피함 — YY42(검토관 topGap 1, 밝히지 않은 인사 잃음).
 * 날개 펄럭임 해법(main-flap-wing) + 2박 막내 연결을 하품 캠·날개 바퀴·날개 회전팔로 + 4박 둘째 꼬리 회전팔을 1레일·3열 + 4박 맏이 연결을 인사 래치·날개 바퀴·날개 회전팔로.
 */
export const L1_YY42_ITEMS: Item[] = editItems(solItems('main-flap-wing'), [], [
  [2, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'wingArm' }],
  [4, 'dul', { type: 'install', tool: 'tailArm', cell: { r: 0, c: 2 } }],
  [4, 'mat', { type: 'attach', tool: 'bowLatch', source: 'wingWheel', actuator: 'wingArm' }],
]);
/** 11단계 첫 고칠 것(2박 연결의 동력원·작동기만 바꾸기 — 도구는 하품 캠 그대로) */
export const L1_YY42_OLD_EDIT = { drop: [] as Array<{ beat: number; actor: string }>, put: [{ beat: 2, actor: 'maknae', action: { type: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'clamp' } as Action }] };
export const WHY_L1_YY42 = [
  '원래: 날개 회전팔에 막내 하품 캠이 먼저 걸려(2박) 4박 맏이 래치 연결은 ACTUATOR_ALREADY_LINKED(R-5.5 작동기 하나에 신호 하나)로 거부, 5박 맏이 날개 바퀴 주기 2 조정은 그 바퀴에 걸린 하품 캠(주기 4)과 어긋나 CAM_PERIOD_MISMATCH(R-5.5)로 거부.' +
    ' 빨래집게에 신호가 없어 8박 턱 교대 실패 → 20박 막내 MISSED_BUS. 12박 맏이 인사 래치(커튼콜 큐 → 머리 경첩)는 받아들여져 105박 인사 1회(bowCount 1).',
  '11단계 처방(2박 연결을 턱 바퀴·빨래집게로)은 8박 턱 교대를 이루지만 날개 회전팔이 비어 4박 래치 연결이 새로 받아들여진다(목표 8 이하). 래치는 바퀴에 걸려(큐가 아님) 인사를 낼 수 없고(R-6.3),' +
    ' 래치 도구가 작업대를 떠나 12박 인사 래치 연결이 NO_TOOL 로 새로 거부(목표 뒤) → 인사 0회. 4박 래치는 턱 목표의 길(막내 항목·턱 장치·턱 박자 바퀴) 밖이고 래치라 어느 목표의 제 계획도 아님(교란) → L1 (a) 강등.',
  '12단계: 부작용 없는 다른 고쳐짐 = 7박(교대 전 빈 박)에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(빠진 연결 넣기 — 해법의 2박 연결과 같은 값). 날개 회전팔은 그대로 막혀 4박 래치는 여전히 거부 → 12박 래치·인사 1회 유지.',
];

/**
 * L2 (a) K4 과차단 바로잡기 — 대기 역할 배우가 자기 장치를 목표 역할 배우가 처음 맞춘 바퀴(턱 바퀴)에 건 실수. 11단계는 그 바퀴 박자 편집(턱 바퀴 가동·조정)이
 * 대기 교대의 길(W)을 건드린다고 보아 막았다. 12단계: 다른 배우가 처음 맞춘 바퀴는 그 대기 역할의 바퀴가 아니다(R-6.2 — tempoOwnedBy).
 *  - expect: blameHandover(턱, 8) culprit(무리·박·배우·값). next: 그 처방을 따른 뒤 다음 패널 실패와 그 처방(연쇄로 끝까지 성공)
 */
export interface L2Case {
  id: string;
  title: string;
  items: Item[];
  /** 대기 역할(자기 장치를 턱 바퀴에 건 배우의 역할)과 그 교대 박 */
  pending: { roleId: string; beat: number };
  expect: { group: HandoverGroup; beat: number; actor: string; change: HandoverChange | null; action: Action };
  why: string[];
}
export const L2_CASES: readonly L2Case[] = [
  {
    id: 'W6',
    title: '날개 펄럭임 해법 − 5박 막내 턱 바퀴 가동 + 6박 둘째 꼬리 못을 턱 바퀴에',
    items: editItems(solItems('main-flap-wing'), [[5, 'maknae']], [[6, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'tailArm' }]]),
    pending: { roleId: 'tail', beat: 19 },
    expect: { group: 'wheelStart', beat: 7, actor: 'maknae', change: { kind: 'start' }, action: { type: 'start', wheel: 'jawWheel' } },
    why: [
      '턱 바퀴는 막내가 3박에 처음 맞춘(4·0) 바퀴인데 가동(5박)이 빠져 8박 턱 교대 실패. 둘째는 6박에 꼬리 못을 그 턱 바퀴에 걸어 19박 꼬리 교대도 원래 실패.',
      '11단계 W(꼬리, 19) 는 "꼬리 회전팔에 신호를 건 동력 바퀴" = 턱 바퀴를 넣어, 7박 턱 바퀴 가동이 꼬리 길을 건드린다며 꼬리 교대 성립을 요구 → 버림(과차단).' +
        ' 12단계: 턱 바퀴의 박자는 처음 맞춘 막내(턱)의 것 → 꼬리의 바퀴가 아님. 7박(교대 전 가장 늦은 빈 박, 턱 바퀴는 멈춤)에 막내 가동 → 8박 턱 교대 성공.',
      '다음 패널: 35박 둘째 막차 놓침 — 꼬리의 처방은 6박 꼬리 못의 동력원을 꼬리 바퀴로(둘째가 2박에 맞춘 바퀴) → 끝까지 성공.',
    ],
  },
  {
    id: 'W24',
    title: '해법 B − 5박 막내 턱 바퀴 가동 + 4박 맏이 날개 캠을 턱 바퀴에',
    items: editItems(MAIN_B_ITEMS, [[5, 'maknae']], [[4, 'mat', { type: 'attach', tool: 'wingCam', source: 'jawWheel', actuator: 'wingFan' }]]),
    pending: { roleId: 'wing', beat: 31 },
    expect: { group: 'wheelStart', beat: 7, actor: 'maknae', change: { kind: 'start' }, action: { type: 'start', wheel: 'jawWheel' } },
    why: [
      '턱 바퀴는 막내가 2박에 처음 맞춘(4·0) 바퀴, 가동 빠짐 → 8박 턱 교대 실패. 맏이는 날개 캠을 그 턱 바퀴에 걸어 31박 날개 교대 원래 실패.',
      '12단계: 턱 바퀴 박자는 막내(턱)의 것 → 7박 막내 가동은 날개 길 밖 → 8박 턱 교대 성공. 다음 패널의 날개 처방 = 4박 날개 캠 동력원을 날개 바퀴로.',
    ],
  },
  {
    id: 'W26',
    title: '잠금 전 엉뚱한 하품 해법 + 3박 막내 턱 바퀴 2·1 + 6박 둘째 꼬리 못을 턱 바퀴에',
    items: editItems(solItems('main-early-double-yawn'), [], [
      [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 2, phase: 1 }],
      [6, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'tailArm' }],
    ]),
    pending: { roleId: 'tail', beat: 19 },
    expect: { group: 'device', beat: 3, actor: 'maknae', change: { kind: 'tune', period: 4, phase: 0 }, action: { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 } },
    why: [
      '3박 턱 바퀴 2·1 이면 8박(턱 필수 박 n ≡ 0 mod 4)에 하품 못이 발화하지 않아 턱 교대 실패. 턱 바퀴는 막내가 3박에 처음 맞춘 바퀴.',
      '12단계: 3박 조정 값 바꾸기(주기 4 — 턱 최소 주기의 배수 먼저, 위상 0: c = (8 + 0) mod 4 = 0 ∈ pins)는 턱 바퀴 박자를 턱에 맞추는 것 — 둘째가 그 바퀴에 꼬리 못을 건 것은 꼬리 쪽 실수라 꼬리 길 밖.',
    ],
  },
  {
    id: 'W55',
    title: '바로 세우기 해법 − 5박 막내 턱 바퀴 가동 + 4박 맏이 쌍못을 턱 바퀴에',
    items: editItems(solItems('main-run-straight'), [[5, 'maknae']], [[4, 'mat', { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'wingArm' }]]),
    pending: { roleId: 'wing', beat: 39 },
    expect: { group: 'wheelStart', beat: 7, actor: 'maknae', change: { kind: 'start' }, action: { type: 'start', wheel: 'jawWheel' } },
    why: ['W24 와 같은 꼴(해법 A 계열 — 쌍못·날개 회전팔): 턱 바퀴는 막내가 3박에 처음 맞춘 바퀴 → 7박 막내 가동은 날개 길 밖 → 8박 턱 교대 성공.'],
  },
  {
    id: 'YY69',
    title: '해법 B + 2박 막내 턱 바퀴 주기 1(거부) + 5박 맏이 날개 바퀴 4·1 + 6박 둘째 꼬리 못을 턱 바퀴·꼬리 부채에',
    items: editItems(MAIN_B_ITEMS, [], [
      [2, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 1, phase: 0 }],
      [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 1 }],
      [6, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'tailFan' }],
    ]),
    pending: { roleId: 'tail', beat: 15 },
    expect: { group: 'rejected', beat: 2, actor: 'maknae', change: { kind: 'tune', period: 4, phase: 0 }, action: { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 } },
    why: [
      '2박 턱 바퀴 주기 1 은 허용 주기(2·4) 밖이라 BAD_PERIOD 거부 → 턱 바퀴 기본 4·2 → 8박 하품 캠 자세가 어긋나 턱 교대 실패. 턱 바퀴를 처음 맞춘(받아들여진) 배우는 5박에 가동한 막내.',
      '12단계: 거부된 2박 조정을 그 배우가 할 수 있는 값으로(0 거부된 항목 무리 — 주기 4 먼저, 위상 0) → 8박 턱 교대 성공. 둘째 꼬리 못이 턱 바퀴에 걸린 것은 꼬리 쪽 실수(꼬리 길 밖).',
    ],
  },
];

/**
 * L3 probeExitMove (d): 마감 이하 받아들여진 마지막 이동의 경로 바꾸기 — SPEC 반대 전략(첫 배우를 21박까지 붙들면 막차를 놓친다)과 둘째·맏이의 같은 꼴.
 * 해법 저장의 main-late-maknae·dul·mat: 마감 박 D 에 '걸어서 2레일·3열(통로)'로 한 칸만 가고 D + 1 박에 퇴장 → D 박 MISSED_BUS.
 */
export const L3_CASES: ReadonlyArray<{ id: string; actorId: string; deadline: number; from: CellRef; why: string }> = [
  {
    id: 'main-late-maknae',
    actorId: 'maknae',
    deadline: 20,
    from: { r: 2, c: 1 },
    why: '16박 교대 뒤 20박에 3레일·2열(막내 자리)에서 통로(2레일·3열)로 한 칸 걷고 21박 퇴장 → 20박 놓침. 거부된 이동이 없고(a 옮기기: 21박 퇴장을 앞 빈 박으로 당겨도 통로 전이라 퇴장 불가), 마지막 이동(20박) 뒤 마감 이하 빈 박이 없어(c 넣기 없음) 11단계는 일반 문구. (d) 20박 그 자리에서 할 수 있는 이동 중 출구 거리 0 = "달려서 통로 → 트랩"(R-9 달리기 두 걸음) → 20박 탑승.',
  },
  { id: 'main-late-dul', actorId: 'dul', deadline: 35, from: { r: 1, c: 3 }, why: '19박 교대 뒤 35박 2레일·4열 → 통로 걷기·36박 퇴장 → 35박 놓침. (d) 35박 "달려서 통로 → 트랩" → 35박 정각 탑승(마감 박 탑승 허용).' },
  { id: 'main-late-mat', actorId: 'mat', deadline: 45, from: { r: 1, c: 1 }, why: '39박 교대 뒤 45박 2레일·2열 → 통로 걷기·46박 퇴장 → 45박 놓침. (d) 45박 "달려서 통로 → 트랩" → 45박 탑승.' },
];
export const L3_RUN_EXIT: Action = { type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }], gait: 'run' };

/**
 * L5 딸린 거부 — X89(처방 따라하기 850, QA O-56)의 3단계 계획: 해법 A + 28박 맏이 날개 부채 1레일·3열 설치 + 32박 맏이 날개 부채를 3레일·3열로 옮기기.
 * (원 계획의 25박 둘째 꼬리 바퀴 정지·40박 맏이 날개 바퀴 2·1 은 1·2단계 처방으로 빠짐.)
 */
export const L5_X89_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [], [
  [28, 'mat', { type: 'install', tool: 'wingFan', cell: { r: 0, c: 2 } }],
  [32, 'mat', { type: 'shift', actuator: 'wingFan', cell: { r: 2, c: 2 } }],
]);
export const WHY_L5_X89 = [
  '날개 부채(맏이 작업대)가 28박 1레일·3열에 서고 32박 3레일·3열로 옮겨져 날개 창을 가림 → 43박 잠금 뒤 42박(●)·46박 날개 큐 실패 → 46박 POST_EXIT_CUE(날개).',
  '28박 설치를 빼면 날개 창에 침입 장치가 없어 42박까지 날개 큐 통과 — 그때 32박 옮기기는 대상(날개 부채)이 무대에 없어 NO_SUCH_ACTUATOR. 그 대상은 편집이 치운 장치 → 딸린 거부(편집의 직접 결과, 다른 배우의 독립 행동이 아님) → 강등하지 않음.',
  '11단계는 이것을 부작용으로 강등해 "32박 옮길 칸을 1레일·4열로" 를 골랐고, 그 편집은 F = 42 뒤 45박 꼬리 퇴장 뒤 큐 실패를 예고 없이 앞당겼다(잔여 예고 범위 — blameRoleCue.residual 은 그 역할 큐만).',
];

// ───────────── 13단계 (엔진) M4·M6 고정물 — 처방 따라하기 850(phase10 follow corpus10.json)·검토관 (y)(phase11 critic corpus11c.json)·손으로 만든 계획 ─────────────

/**
 * M4 계산 처방의 인사 부위 변화(BowChange). 종합 무대의 머리는 사전 배치 고정 경첩(인사 동작 bow2, 머리와 같은 모양·같은 칸)이 맡는다 — 경첩에 신호가 걸리면
 * 발화한 박에 숙이고(1단계) 다음 박에 들어 올려(2단계) 인사 하나를 완주한다(R-8.2: 분류열 N→B 시작, B→N 완주). 창 103~110박, 창 앞 시작은 이른 인사(R-8.3).
 *  - firstBeat = 머리를 움직이는 작동기(그 그림자 하나로 머리 목표 자세를 만들 수 있는 것 = 경첩)의 자리·자세가 원래와 처음 달라지는 박.
 */
export interface M4Case {
  id: string;
  title: string;
  items: Item[];
  /** 엔진이 고르는 첫 고칠 것(blameHandover — 턱 8박)의 편집 */
  edit: { drop: Array<{ beat: number; actor: string }>; put: Array<{ beat: number; actor: string; action: Action }> };
  /** 기대 BowChange(손 셈): null = 밝힐 것 없음 */
  expect: { firstBeat: number | null; from: [number, number]; to: [number, number] } | null;
  why: string[];
}
export const M4_CASES: readonly M4Case[] = [
  {
    id: 'Y117',
    title: '인사 래치 미설치 해법 − 2박 막내·둘째 + 2박 둘째 꼬리 바퀴 4·1 + 2박 막내 못을 날개 바퀴·머리 경첩에 + 9박 맏이 날개 캠을 턱 바퀴·빨래집게에',
    items: editItems(solItems('main-no-latch'), [[2, 'maknae'], [2, 'dul']], [
      [2, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 1 }],
      [2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'headHinge' }],
      [9, 'mat', { type: 'attach', tool: 'wingCam', source: 'jawWheel', actuator: 'clamp' }],
    ]),
    edit: { drop: [], put: [{ beat: 2, actor: 'maknae', action: { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' } }] },
    expect: { firstBeat: 10, from: [1, 24], to: [0, 0] },
    why: [
      '원래: 2박 못(핀 [0])이 날개 바퀴(맏이 5박 주기 4·위상 2, 8박 가동 → 9박부터 돎)로 머리 경첩에 걸림 → c = (n + 2) mod 4 = 0 ⇔ n ≡ 2 (mod 4) 인 박마다 발화.' +
        ' 첫 발화 10박, 그 뒤 4박마다 경첩이 숙였다 듦 → 10~102박 시작 인사 24회(이른 인사 — 창 103 앞), 106박 시작 인사 1회(창 안). 래치는 없음(해법 자체가 래치 미설치).',
      '첫 고칠 것(8박 턱 교대 — 빨래집게에 신호가 없음) = 2박 연결의 바퀴를 턱 바퀴·작동기를 빨래집게로(지금 날개 바퀴·머리 경첩). 그러면 경첩에 신호가 없어 한 번도 숙이지 않음 → 인사 0회·이른 인사 0회.' +
        ' 경첩 자세가 처음 달라지는 박 = 원래 첫 발화 10박. 9박 맏이 날개 캠 연결은 빨래집게에 이미 신호가 있어 거부(K7 꼬리 — 다른 사실).',
    ],
  },
  {
    id: 'YY65',
    title: '마감 박 정각 해법 − 2박 막내·둘째·9박 맏이 + 2박 둘째 꼬리 바퀴 2·1 + 2박 막내 하품 캠을 날개 바퀴·머리 경첩에 + 9박 맏이 날개 캠을 날개 바퀴·빨래집게에',
    items: editItems(solItems('main-deadline-exact'), [[2, 'maknae'], [2, 'dul'], [9, 'mat']], [
      [2, 'dul', { type: 'tune', wheel: 'tailWheel', period: 2, phase: 1 }],
      [2, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'headHinge' }],
      [9, 'mat', { type: 'attach', tool: 'wingCam', source: 'wingWheel', actuator: 'clamp' }],
    ]),
    edit: { drop: [], put: [{ beat: 2, actor: 'maknae', action: { type: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'clamp' } }] },
    expect: { firstBeat: 10, from: [2, 24], to: [0, 0] },
    why: [
      '원래: 하품 캠(주기 4 자세표)이 날개 바퀴로 머리 경첩을 움직여 10박부터 4박마다 경첩이 숙였다 듦 → 이른 인사 24회, 창 안 2회(래치 없음 — 9박 맏이 연결은 빨래집게로 감).',
      '첫 고칠 것 = 2박 연결을 턱 바퀴·빨래집게로 → 경첩에 신호 없음 → 인사 0·이른 0. 원래 인사 판정도 실패(창 안 2회)라 "잃음"은 아니지만 인사 수 변화는 밝힘.',
    ],
  },
];
/**
 * M4 대조: R185(K7P_CASES) — 첫 고칠 것 '24박 날개 부채 옮기기 빼기'는 경첩을 건드리지 않음(firstBeat null)이지만 그 편집으로 33박 큰 우산 설치가 새로
 * 받아들여져(K7′ 꼬리) 머리 창을 가려 103~110박 분류가 모두 X → 인사 1 → 0(정확 계산, firstBeat null). YY42(L1_YY42_ITEMS) — 첫 고칠 것 '7박 못 연결 넣기'는
 * 빨래집게(머리 창에 그림자가 닿지만 머리를 움직이는 작동기는 아님)만 바꿈 → 분류가 바뀌는 서브포즈 없음 → 밝힐 것 없음(소음 없음).
 */
export const M4_R185_EXPECT = { firstBeat: null, from: [1, 0] as [number, number], to: [0, 0] as [number, number] };

/**
 * M6 말뭉치에 나오지 않은 꼴 — (1) 부작용 꼬리 '외 N개(이상)'(같은 묶음 3개 이상)·'(그러면 …도 대상이 없어 거부됨)'.
 * X89(L5_X89_ITEMS) + 33박 날개 부채를 2레일·3열로 + 36박 다시 3레일·3열로(+ 37박 2레일·3열로). 맏이는 39박 교대 전이지만 33·36·37박은 날개 빈 박(n ≡ 0,1 mod 4)이라
 * 작업 가능, 같은 열의 다른 레일로 옮기기라 받아들여짐(R-5.6). 날개 큐 지목(46박 패널, F = 42) = 28박 날개 부채 설치 빼기 → 부채가 무대에 한 번도 서지 않아 32·33·36(·37)박
 * 옮기기가 모두 NO_SUCH_ACTUATOR — 편집이 치운 장치를 대상으로 한 딸린 거부(dep) 3개(4개). 목표 F = 42 앞이라 newlyRejected(목표 이하) 묶음.
 */
export const M6_DEP3_ITEMS: Item[] = editItems(L5_X89_ITEMS, [], [
  [33, 'mat', { type: 'shift', actuator: 'wingFan', cell: { r: 1, c: 2 } }],
  [36, 'mat', { type: 'shift', actuator: 'wingFan', cell: { r: 2, c: 2 } }],
]);
export const M6_DEP4_ITEMS: Item[] = editItems(M6_DEP3_ITEMS, [], [[37, 'mat', { type: 'shift', actuator: 'wingFan', cell: { r: 1, c: 2 } }]]);

/**
 * M6 (2) L2 '…교대를 고칠 길이 막힘(계산해 봄)' — 멈춘 바퀴 처방(probeWheelStart)의 retune 이 대기 교대의 길(그 교대의 박자 바퀴)을 건드려 버려지는데,
 * 그 대기 교대가 원래도 실패(breaks.origOk = false). 해법 A − 2·3·5박 막내 + 2박 막내 못을 날개 바퀴·빨래집게에(+ 1박 맏이 날개 회전팔을 2레일·2열에).
 */
export const M6_L2_LOST_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [[2, 'maknae'], [3, 'maknae'], [5, 'maknae']], [
  [2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'clamp' }],
]);
export const M6_L2_BLOCKED_ITEMS: Item[] = editItems(M6_L2_LOST_ITEMS, [[1, 'mat']], [[1, 'mat', { type: 'install', tool: 'wingArm', cell: { r: 1, c: 1 } }]]);
export const WHY_M6_L2 = [
  '빨래집게 못이 맏이의 날개 바퀴(5박 주기 4·위상 2, 8박 가동 → 9박부터)에 걸림 → 8박에 바퀴가 아직 멈춰 있어 빨래집게가 움직이지 않음 → 8박 턱 교대 실패.',
  '멈춘 바퀴 처방(probeWheelStart, 턱 8 · 날개 바퀴): 교대 전 빈 박 가동만으로는 발화가 8박에 맞지 않음(c(8) = (8 + 2) mod 4 = 2 ∉ 핀 [0]) → 5박 조정을 주기 4·위상 0으로(c(8) = 0) + 7박 막내 가동을 시험.' +
    ' 그 조정은 날개 바퀴(맏이가 처음 맞춘 날개의 박자 바퀴 — R-6.2)를 바꿔 39박 날개 교대의 길을 건드림 → 버림(breaks 날개 39).',
  'LOST: 해법 A 의 날개 회전팔(1레일·2열)이라 39박 날개 교대가 원래 성공 → origOk = true(UI "…39박 날개 교대를 잃음(계산해 봄)").' +
    ' BLOCKED: 1박 날개 회전팔을 2레일·2열에 두어 39박 날개 교대가 원래도 실패 → origOk = false(UI "…39박 날개 교대를 고칠 길이 막힘(계산해 봄)").',
];

/**
 * M6 (3) K5 인사 래치 자리 뺏김의 '바꿔도 거부됨'·'바꾸면 … 교대를 잃음'. 래치 연결 예약이 없고(9박 맏이 래치 뺌) 머리 경첩에 계획의 다른 연결이 신호를 건 계획.
 *  - REJECT: 해법 A − 9박 맏이 + 7박 막내 하품 캠을 날개 바퀴·머리 경첩에. 그 (7박, 막내) 항목을 래치 연결로 바꾸면 막내 작업대에 인사 래치가 없어 NO_TOOL(R-5.5).
 *  - LOST: 해법 B − 9박 맏이·6·15박 둘째 + 9박 맏이 쌍못을 날개 바퀴·머리 경첩에 + 12박 맏이 쌍못을 날개 바퀴·꼬리 부채에 + 14박 둘째 꼬리 캠을 꼬리 바퀴·꼬리 부채에
 *    + 17박 둘째 교대. 원래 12박 쌍못 연결은 쌍못이 9박에 이미 쓰여 NO_TOOL, 꼬리 부채는 14박 꼬리 캠으로 움직여 17박 꼬리 교대 성공.
 *    (9박, 맏이)를 래치 연결로 바꾸면 래치는 받아들여지지만 쌍못이 작업대에 남아 12박 쌍못 → 꼬리 부채가 새로 받아들여지고, 14박 꼬리 캠 연결은 그 작동기에
 *    이미 신호가 있어 ACTUATOR_ALREADY_LINKED → 꼬리 부채가 날개 바퀴 박자로 움직여 17박 꼬리 교대 실패(원래 성공 → 잃음).
 *  - '확인하지 못함'(예산·계산 오류)은 실제 레벨에서 도달 불가 — 보고서 M6 증명(BOW 패널은 110박 단독, K5 진행 비용 ≤ 110 × structural = 3.44 < 패널 예산 64).
 */
export const M6_K5_REJECT_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [[9, 'mat']], [[7, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'headHinge' }]]);
export const M6_K5_LOST_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [[9, 'mat'], [6, 'dul'], [15, 'dul']], [
  [9, 'mat', { type: 'attach', tool: 'wingNail', source: 'wingWheel', actuator: 'headHinge' }],
  [12, 'mat', { type: 'attach', tool: 'wingNail', source: 'wingWheel', actuator: 'tailFan' }],
  [14, 'dul', { type: 'attach', tool: 'tailCam', source: 'tailWheel', actuator: 'tailFan' }],
  [17, 'dul', { type: 'handover' }],
]);
export const M6_LATCH_ACTION: Action = { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' };

/**
 * M6 (4) 잔여 예고 freshFailure(L5 — 지목 반사실에서 F 뒤 패널 박까지 처음 난 다른 역할·배우의 새 실패). 말뭉치에서 한 번도 나오지 않았다(지목이 대개 빼기라).
 * X89(L5_X89_ITEMS) + 29박 맏이 큰 우산을 1레일·3열에 설치(원래 그 칸에 28박 날개 부채가 있어 CELL_HAS_DEVICE — 날개 빈 박 29 ≡ 1 mod 4 라 작업 가능).
 *  - 날개 큐 지목(46박 패널, F = 42): 28박 설치 빼기는 1레일·3열을 비워 29박 큰 우산 설치를 새로 받아들임(목표 42 이하·목표 길 밖 — L1 (a) 교란) → 강등.
 *    32박 옮기기 빼기는 부채가 1레일·3열에 남아 42박 날개 큐 실패 그대로. 값 바꾸기: 32박 옮길 칸을 1레일·4열로 → 42박 날개 큐 통과(부작용 없음) = 지목.
 *  - 그 반사실: 1레일·4열 부채 그림자가 꼬리 창을 가려 43박 잠금 뒤 첫 꼬리 필수 박 45박 POST_EXIT_CUE(꼬리) — 날개(대상 역할) 자신의 실패가 아님 → freshFailure 45,
 *    날개는 42·46박 모두 통과 → residual 없음. 패널 박 46 앞이라 UI 잔여 예고 '(이것만 고치면 45박 퇴장 뒤 부위 큐 실패(꼬리)로 다시 멈춤 …)'.
 *  - freshFailure 가 역할 큐 다시 어긋남(residual)보다 '이른' 꼴(둘 다 있음)은 만들지 못함 — 보고서 M6 (4).
 */
export const M6_FRESH_ITEMS: Item[] = editItems(L5_X89_ITEMS, [], [[29, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 0, c: 2 } }]]);

// ───────────── 14단계 (엔진) N2 두 편집 묶음 고정물 — 13단계 검토관 새 적대 말뭉치(phase13 critic corpus13c.json (w) 같은 배우 두 실수)·처방 따라하기 연쇄 멈춤 ─────────────

/**
 * N2 교대 실패 두 편집 묶음(blameHandoverPair). 계획마다 blameHandover(역할, T)가 단일 편집 지목을 찾지 못한다(무제한에서도 — 후보 공간의 어느 편집 하나로도
 * 교대가 서지 않음). 묶음 = 진전 편집(first — 1단계 후보 가운데 그것만으로는 교대가 실패하지만 그 교대에 다가감 HandoverReach 가 늘어난 것) + 그 위에서 찾은
 * 둘째 편집(second). 두 편집을 처음부터 함께 적용하면 T 박 교대가 성공하고 끝까지 성공한다(손 셈 — why, 테스트가 처음부터 simulate 해 확인).
 * first·second 의 action 이 null 이면 그 (박, 배우) 항목 빼기. 칸 표기는 (레일 r, 열 c) 0부터 — 문서의 'r+1레일·c+1열'.
 * 쓰인 규칙: R-5.5 작동기 하나에 신호 하나(ACTUATOR_ALREADY_LINKED)·캠 주기 = 바퀴 주기 · R-5.8 교대 장치 마스크 = 신호가 걸린 비고정 작동기(연결 안 된 장치는
 * 장치로 치지 않음) · R-12.8 교대 = 지정 서브포즈 장치·역할 IoU 모두 ≥ 0.80 · R-6.2 바퀴 카운터 c = (n + 위상) mod 주기 · R-6.3 못은 c ∈ pins 이면 발화.
 */
export interface N2Case {
  id: string;
  title: string;
  items: Item[];
  roleId: 'jaw' | 'tail' | 'wing';
  /** 고칠 교대 박(원래 그 역할 교대 판정이 실패한 박) */
  T: number;
  /** 원래 첫 실패(패널) 박·사유·배우(MISSED_BUS)·없음(SUSPICION) */
  panel: { beat: number; reason: FailReason; actor: string | null };
  first: { beat: number; actor: string; action: Action | null };
  second: { beat: number; actor: string; action: Action | null };
  /** 원래 그 교대 판정의 지정 서브포즈 장치 IoU(소수 둘째 자리 반올림) — 진전 셈의 기준 */
  iou0: number[];
  /** 진전 편집만 넣었을 때 T 박 장치 IoU(같은 반올림) — 교대는 여전히 실패 */
  iou1: number[];
  why: string[];
}
const n2Edit = (items: Item[], remove: Array<[number, string]>, add: Item[]) => editItems(items, remove, add);
export const N2_CASES: readonly N2Case[] = [
  {
    id: 'WW0',
    title: '마감 박 정각 해법 − 4·6박 둘째 + 4박 꼬리 부채를 3레일·3열에 + 6박 꼬리 못을 턱 바퀴·머리 경첩에',
    items: n2Edit(solItems('main-deadline-exact'), [[4, 'dul'], [6, 'dul']], [
      [4, 'dul', { type: 'install', tool: 'tailFan', cell: { r: 2, c: 2 } }],
      [6, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'headHinge' }],
    ]),
    roleId: 'tail',
    T: 19,
    panel: { beat: 35, reason: 'MISSED_BUS', actor: 'dul' },
    first: { beat: 6, actor: 'dul', action: { type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'tailFan' } },
    second: { beat: 4, actor: 'dul', action: { type: 'install', tool: 'tailFan', cell: { r: 2, c: 4 } } },
    iou0: [0, 0],
    iou1: [0, 0],
    why: [
      '원래: 꼬리 부채가 3레일·3열(통로 열 — 어느 자세로도 꼬리 창에 그림자가 닿지 않는 칸)에 있고 신호도 없다. 꼬리 못은 턱 바퀴로 머리 경첩에 걸려 9박 맏이 인사 래치가' +
        ' ACTUATOR_ALREADY_LINKED(R-5.5). 19박 꼬리 교대 장치 마스크에 든 장치가 없어 IoU 0·0 → 35박 둘째 MISSED_BUS.',
      '하나만: 6박 연결을 꼬리 바퀴·꼬리 부채로 → 부채에 신호가 걸리고 꼬리 바퀴(8박 가동)가 돌지만(다가감 고리 0 → 2) 부채가 창 밖 칸이라 IoU 0·0.' +
        ' 4박 칸만 3레일·5열(꼬리 부채 정본)로 → 부채는 창 안이지만 신호가 없어 장치로 치지 않음(R-5.8) → IoU 0·0. 어느 하나로도 19박 교대가 서지 않는다.',
      '둘 다: 3레일·5열 부채가 꼬리 못(pins [1], 꼬리 바퀴 주기 2·위상 0 → 홀수 박 발화)으로 움직여 19박 IoU 0.89·0.88 → 교대 성공. 머리 경첩이 비어 9박 인사 래치가' +
        ' 받아들여짐(새로 받아들여짐 — 인사 목표의 제 계획) → 끝까지 성공(인사 1회·이른 0회).',
    ],
  },
  {
    id: 'WW5',
    title: '마감 박 정각 해법 − 1·4박 맏이 + 1박 날개 회전팔을 2레일·2열에 + 4박 날개 캠을 턱 바퀴·머리 경첩에',
    items: n2Edit(solItems('main-deadline-exact'), [[1, 'mat'], [4, 'mat']], [
      [1, 'mat', { type: 'install', tool: 'wingArm', cell: { r: 1, c: 1 } }],
      [4, 'mat', { type: 'attach', tool: 'wingCam', source: 'jawWheel', actuator: 'headHinge' }],
    ]),
    roleId: 'wing',
    T: 39,
    panel: { beat: 45, reason: 'MISSED_BUS', actor: 'mat' },
    first: { beat: 4, actor: 'mat', action: { type: 'attach', tool: 'wingCam', source: 'wingWheel', actuator: 'wingArm' } },
    second: { beat: 1, actor: 'mat', action: { type: 'install', tool: 'wingArm', cell: { r: 0, c: 1 } } },
    iou0: [0, 0],
    iou1: [0.13, 0],
    why: [
      '원래: 날개 회전팔(2레일·2열)에 신호가 없고 날개 캠은 턱 바퀴로 머리 경첩에 걸려 9박 인사 래치가 ACTUATOR_ALREADY_LINKED. 39박 날개 교대 IoU 0·0 → 45박 맏이 MISSED_BUS.',
      '하나만: 4박 연결을 날개 바퀴·날개 회전팔로 → 회전팔이 날개 바퀴(5박 4·2, 8박 가동)로 움직여 다가감(고리 1 → 3, IoU 0.13·0)이 늘지만 2레일 자리라 그림자가 날개 정본과' +
        ' 맞지 않음 → 실패. 1박 설치 칸만 1레일·2열(해법 자리)로 → 회전팔에 신호가 없어 IoU 0·0.',
      '둘 다(1레일·2열 회전팔 + 날개 캠·날개 바퀴): 39박 IoU 0.95·0.94 → 교대 성공, 9박 래치 받아들여짐 → 끝까지 성공(인사 1회·이른 0회).',
    ],
  },
  {
    id: 'WW13',
    title: '이른 겹하품 해법 − 2·3박 막내 + 2박 못을 턱 바퀴·날개 회전팔에 + 3박 턱 바퀴 주기 2·위상 1',
    items: n2Edit(solItems('main-early-double-yawn'), [[2, 'maknae'], [3, 'maknae']], [
      [2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'wingArm' }],
      [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 2, phase: 1 }],
    ]),
    roleId: 'jaw',
    T: 8,
    panel: { beat: 20, reason: 'MISSED_BUS', actor: 'maknae' },
    first: { beat: 2, actor: 'maknae', action: { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' } },
    second: { beat: 3, actor: 'maknae', action: { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 } },
    iou0: [0, 0],
    iou1: [0.13, 0.94],
    why: [
      '원래: 못이 날개 회전팔에 걸려 빨래집게(2레일·1열 — 턱 창 안)에 신호가 없음(장치로 치지 않음), 4박 맏이 쌍못 → 날개 회전팔은 ACTUATOR_ALREADY_LINKED. 8박 턱 IoU 0·0 → 20박 막내 MISSED_BUS.',
      '하나만: 2박 작동기만 빨래집게로 → 집게가 턱 바퀴로 움직이지만 주기 2·위상 1(c = (n + 1) mod 2, 못 pins [0] → 홀수 박 발화)이라 8박 자세가 어긋남 — IoU 0.13·0.94 → 실패.' +
        ' 3박 조정만 바꾸면 집게에 신호가 없어 IoU 0·0.',
      '둘 다(집게 + 턱 바퀴 주기 4·위상 0 — 턱 필수 박 n ≡ 0 mod 4 에만 발화, 조정 주기 순서 J3 가 턱 최소 주기 4 의 배수를 먼저): 8박 IoU 0.87·0.94 → 교대 성공,' +
        ' 4박 쌍못 연결도 받아들여져(날개 목표의 제 계획) 끝까지 성공.',
    ],
  },
  {
    id: 'WW16',
    title: '이른 겹하품 해법 − 2·3박 막내 + 2박 못을 턱 바퀴·머리 경첩에 + 3박 턱 바퀴 주기 2·위상 1',
    items: n2Edit(solItems('main-early-double-yawn'), [[2, 'maknae'], [3, 'maknae']], [
      [2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'headHinge' }],
      [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 2, phase: 1 }],
    ]),
    roleId: 'jaw',
    T: 8,
    panel: { beat: 20, reason: 'MISSED_BUS', actor: 'maknae' },
    first: { beat: 2, actor: 'maknae', action: { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' } },
    second: { beat: 3, actor: 'maknae', action: { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 } },
    iou0: [0, 0],
    iou1: [0.13, 0.94],
    why: [
      'WW13 과 같은 꼴(못이 머리 경첩에 걸림 — 9박 인사 래치 ACTUATOR_ALREADY_LINKED, 경첩이 홀수 박마다 숙여 이른 인사). 하나만 고치면 IoU 0.13·0.94 또는 0·0 → 실패.',
      '둘 다: 8박 교대 성공, 9박 래치가 새로 받아들여짐(목표 8 뒤 — K7′ 꼬리) → 끝까지 성공(인사 1회·이른 0회).',
    ],
  },
  {
    id: 'YY42s3',
    title: 'YY42 3단계(L1_YY42 + 12단계 첫 고칠 것 7박 못 연결 넣기 + 13단계 둘째 고칠 것 4박 꼬리 회전팔 칸 되돌리기): 날개 펄럭임 해법 + 2박 막내 하품 캠을 날개 바퀴·날개 회전팔에 + 4박 맏이 인사 래치를 날개 바퀴·날개 회전팔에 + 7박 막내 못을 턱 바퀴·빨래집게에',
    items: n2Edit(solItems('main-flap-wing'), [[2, 'maknae'], [4, 'mat']], [
      [2, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'wingArm' }],
      [4, 'mat', { type: 'attach', tool: 'bowLatch', source: 'wingWheel', actuator: 'wingArm' }],
      [7, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }],
    ]),
    roleId: 'wing',
    T: 39,
    panel: { beat: 45, reason: 'MISSED_BUS', actor: 'mat' },
    first: { beat: 2, actor: 'maknae', action: null },
    second: { beat: 4, actor: 'mat', action: { type: 'attach', tool: 'wingNail', source: 'wingWheel', actuator: 'wingArm' } },
    iou0: [0, 0],
    iou1: [0.37, 0.08],
    why: [
      '원래: 날개 회전팔에 막내 하품 캠(주기 4 자세표)이 먼저 걸려(2박) 4박 맏이 래치 연결은 ACTUATOR_ALREADY_LINKED, 5박 날개 바퀴 주기 2 조정은 그 캠과 어긋나 CAM_PERIOD_MISMATCH.' +
        ' 회전팔이 하품 캠 자세표로 움직여 39박 날개 교대 IoU 0·0 → 45박 맏이 MISSED_BUS.',
      '하나만: 2박 연결 빼기 → 4박 래치·5박 조정(날개 바퀴 주기 2 — 펄럭임 해법)이 받아들여지지만 회전팔에 걸린 것은 래치라 한 번만 발화(R-6.3)해 날개 박자로 움직이지 않음 — IoU 0.37·0.08 → 실패' +
        '(그리고 12박 인사 래치가 NO_TOOL — 래치가 4박에 쓰임). 4박 연결만 쌍못으로 → 여전히 회전팔에 하품 캠이 있어 ACTUATOR_ALREADY_LINKED → IoU 0·0.',
      '둘 다(2박 연결 빼기 + 4박 연결 도구를 쌍못으로): 회전팔이 쌍못(pins [0,1])·날개 바퀴로 움직여 39박 IoU 0.95·0.94 → 교대 성공, 12박 인사 래치 유지 → 끝까지 성공(인사 1회).' +
        ' 12단계 엔진 보고(M7)가 찾은 "막는 연결 빼기 + 막힌 연결 바꾸기" 쌍과 같다.',
    ],
  },
  {
    id: 'T19',
    title: '9단계 검토관 T19(corpus10c — 쉬는 걸음 해법 + 13박 날개 회전팔을 1레일·3열로 옮기기 + 20박 날개 바퀴 주기 4·위상 1 + 40박 큰 우산 1레일·2열)',
    items: n2Edit(solItems('main-rest-walk'), [], [
      [13, 'mat', { type: 'shift', actuator: 'wingArm', cell: { r: 0, c: 2 } }],
      [20, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 1 }],
      [40, 'mat', { type: 'install', tool: 'umbrella', cell: { r: 0, c: 1 } }],
    ]),
    roleId: 'wing',
    T: 39,
    panel: { beat: 42, reason: 'SUSPICION', actor: null },
    first: { beat: 13, actor: 'mat', action: null },
    second: { beat: 20, actor: 'mat', action: null },
    iou0: [0.13, 0.25],
    iou1: [0, 0.94],
    why: [
      '원래: 날개 회전팔이 13박에 1레일·3열로 옮겨지고(정본 1레일·2열에서 벗어남) 20박 조정이 날개 바퀴 위상을 2 → 1 로 바꿔 39박 날개 교대 IoU 0.13·0.25 → 실패,' +
        ' 맏이가 날개를 쥔 채 오차가 쌓여 42박 의심 한도(첫 실패). 엔진 단일 편집은 무제한에서도 없음(13단계 보고 M7 — 44/45 시험, 모두 날개 39·꼬리 19 길 보호).',
      '하나만: 13박 옮기기 빼기 → 자리는 맞지만 위상 1 이라 q0 자세가 어긋남(IoU 0·0.94). 20박 조정 빼기 → 위상은 맞지만 1레일·3열이라 IoU 0.27·0.25. 둘 다 실패.',
      '둘 다 빼기: 39박 IoU 0.95·0.94 → 교대 성공, 의심도 한도 아래 → 끝까지 성공. 40박 큰 우산 설치는 회전팔이 1레일·2열에 남아 CELL_HAS_DEVICE 로 새로 거부(목표 뒤 — L1 (b) 꼬리).' +
        ' 의심 패널(42)의 묶음은 그 의심을 낸 날개의 실패한 교대(39)를 목표로 찾는다 — 확인 진행이 패널 박까지 실패 없이 가므로(잔여 없음) 패널 실패도 사라짐이 계산된다.',
    ],
  },
  {
    id: 'Y33s2',
    title: '13단계 따라하기 관찰 2 — Y33 2단계(승격 제자리 뒤): 해법 A − 1·2박 막내 + 1박 빨래집게를 3레일·3열에 + 2박 하품 캠을 턱 바퀴·날개 회전팔에',
    items: n2Edit(MAIN_A_ITEMS, [[1, 'maknae'], [2, 'maknae']], [
      [1, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 2, c: 2 } }],
      [2, 'maknae', { type: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'wingArm' }],
    ]),
    roleId: 'jaw',
    T: 8,
    panel: { beat: 20, reason: 'MISSED_BUS', actor: 'maknae' },
    first: { beat: 2, actor: 'maknae', action: { type: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'clamp' } },
    second: { beat: 1, actor: 'maknae', action: { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } } },
    iou0: [0, 0],
    iou1: [0, 0],
    why: [
      '원래: 빨래집게가 3레일·3열(턱 창 밖)에 있고 하품 캠은 날개 회전팔에 걸려 4박 맏이 쌍못 연결이 ACTUATOR_ALREADY_LINKED. 8박 턱 IoU 0·0 → 20박 막내 MISSED_BUS.' +
        ' 13단계: 승격된 날개 처방을 따른 뒤 남는 실패(관찰 2) — 같은 배우(막내)의 설치 칸 + 연결 두 실수.',
      '하나만: 2박 작동기만 빨래집게로 → 집게에 신호·도는 턱 바퀴(고리 0 → 2)지만 창 밖 칸이라 IoU 0·0. 1박 칸만 2레일·1열로 → 집게에 신호가 없어 IoU 0·0.',
      '둘 다: 8박 IoU 0.87·0.94 → 교대 성공, 4박 쌍못 연결이 받아들여져(날개 목표의 제 계획) 끝까지 성공.',
    ],
  },
  {
    id: 'Y250s2',
    title: '13단계 따라하기 관찰 2 — Y250 2단계: 해법 B − 2·4박 둘째 + 2박 꼬리 바퀴 주기 4·위상 2 + 4박 꼬리 부채를 3레일·4열에',
    items: n2Edit(MAIN_B_ITEMS, [[2, 'dul'], [4, 'dul']], [
      [2, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 2 }],
      [4, 'dul', { type: 'install', tool: 'tailFan', cell: { r: 2, c: 3 } }],
    ]),
    roleId: 'tail',
    T: 15,
    panel: { beat: 35, reason: 'MISSED_BUS', actor: 'dul' },
    first: { beat: 4, actor: 'dul', action: { type: 'install', tool: 'tailFan', cell: { r: 2, c: 4 } } },
    second: { beat: 2, actor: 'dul', action: { type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 } },
    iou0: [0.08, 0.17],
    iou1: [0.89, 0.22],
    why: [
      '원래: 꼬리 부채가 3레일·4열(정본 3레일·5열 옆)이고 꼬리 바퀴 위상이 2(해법 0)라 꼬리 캠 자세가 반 주기 어긋남 → 15박 IoU 0.08·0.17 → 35박 둘째 MISSED_BUS.',
      '하나만: 칸만 3레일·5열로 → IoU 0.89·0.22(q3 자세 어긋남). 위상만 0 으로 → IoU 0.08·0(자리 어긋남). 둘 다 실패.',
      '둘 다: 15박 IoU 0.89·0.88 → 교대 성공 → 끝까지 성공.',
    ],
  },
];

/**
 * N2 묶음을 찾지 못하는 고정물(이유 — 엔진 보고). 묶음은 단일 편집 후보 공간(blameHandover·blameSuspicion 의 후보 생성) 안의 두 편집만 본다.
 *  - WW2: 막내가 빨래집게 대신 턱 부채를 3레일·3열에 설치(설치 '도구' 자체가 틀림) + 3박 턱 바퀴 위상 2. 2박 못 → 빨래집게는 NO_SUCH_ACTUATOR.
 *    두 편집 해법은 설치 도구를 빨래집게로 바꾸는 것뿐(전수 504쌍 — 1박 빨래집게 2레일·1열 + 3박 4·0 또는 2·0)인데 설치 값 바꾸기는 칸만 바꾼다(도구 바꾸기는 후보 공간 밖).
 *    턱 부채를 쓰는 두 편집으로는 8박 교대가 서지 않는다(진전 14개 모두 둘째 편집 없음 — 무제한).
 *  - WW29(2단계 — 3박 턱 조정 4·0 을 따른 뒤 38박 의심): 5박 날개 바퀴 주기 2·위상 1(해법 4·2) + 9박 맏이 날개 캠을 날개 바퀴·머리 경첩에(해법 인사 래치 → 커튼콜 큐).
 *    38박 의심은 5박 조정 하나(4·2)로 풀리지만(의심 8) 그 값은 주기 바꾸기라 blameSuspicion 의 값 바꾸기(같은 주기 위상만) 밖이고, 그 편집은 9박 날개 캠 연결을 새로
 *    받아들여(캠 주기 = 바퀴 주기) 머리 경첩이 날개 박자로 숙여 이른 인사 24회(110박 BOW) — 둘째 편집(9박 연결을 인사 래치로)이 있어야 끝까지 성공. 교대 실패가 패널 박 앞에 없어
 *    교대 묶음 대상도 아니다.
 */
export const N2_WW2_ITEMS: Item[] = n2Edit(solItems('main-run-straight'), [[1, 'maknae'], [3, 'maknae']], [
  [1, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 2, c: 2 } }],
  [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }],
]);
export const N2_WW29_ITEMS: Item[] = n2Edit(solItems('main-early-double-yawn'), [[5, 'mat'], [9, 'mat']], [
  [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 2, phase: 1 }],
  [9, 'mat', { type: 'attach', tool: 'wingCam', source: 'wingWheel', actuator: 'headHinge' }],
]);
/** WW29 2단계: 37박 패널의 첫 고칠 것(3박 턱 조정을 주기 4·위상 0 으로)을 따른 계획 — 38박 SUSPICION(첫 고칠 것 '오차 박 보기') */
export const N2_WW29S2_ITEMS: Item[] = n2Edit(N2_WW29_ITEMS, [[3, 'maknae']], [[3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }]]);

/**
 * N2 인사 래치를 막는 연결 둘(blameLatchPair) — M5_PLAN(13단계 M5·src/ui/diagnose.test.ts): 해법 B + 6박 막내 못을 날개 바퀴·머리 경첩에(R177) + 8박 둘째 꼬리 못을 턱 바퀴·머리 경첩에.
 *  - 원래: 6박 못이 머리 경첩에 먼저 걸려 8박 둘째 연결은 ACTUATOR_ALREADY_LINKED(거부), 9박 맏이 인사 래치도 ACTUATOR_ALREADY_LINKED → 인사 없음(110박 BOW).
 *  - 6박만 빼면: 8박 둘째 연결이 새로 받아들여져 머리 경첩을 다시 막음 → 9박 래치 여전히 거부(13단계 M5 '빼도 거부됨'). 8박만 빼면: 6박 연결이 그대로 막음.
 *  - 둘 다 빼기: 해법 B 그대로 → 9박 래치 받아들여짐, 원래 성공하던 교대(턱 8·꼬리 15·날개 31) 모두 그대로 → 끝까지 성공(인사 1회).
 */
export const N2_M5_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [], [
  [6, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'headHinge' }],
  [8, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'headHinge' }],
]);

// ───────────── 15단계 (엔진) V4 설치 빠뜨림·V3 보조 래치 값 묶음 고정물 — 14단계 검토관 새 적대 말뭉치(phase14 critic corpus14c.json (o)·(v))를 손으로 옮겨 적음 ─────────────

/**
 * V4 설치 빠뜨림 + 연결 값 실수(검토관 (o) — 같은 배우의 '빠뜨림 하나 + 값 실수 하나'): 그 역할 배우가 처음 작업대의 장치(그 부위 창에 그림자가 닿을 수 있음 — R-5.8·R-10)를
 * 설치하지 않고, 그 장치에 걸 연결을 다른 장치에 걸었다. blameHandover(역할, T)의 단일 편집으로는 교대가 서지 않는다 — 설치만 넣으면 그 장치에 신호가 없어 장치로 치지 않고(R-5.8),
 * 연결 작동기만 그 장치로 바꾸면 그 박에 무대에 없는 장치라 NO_SUCH_ACTUATOR(R-5.5). 14단계까지는 후보에 '설치 넣기'가 없어(그 장치를 쓰는 계획 항목이 없으므로 (4a) 빠진 설치가
 * 아님) 진전 편집도 없었다. 15단계 [V4] 후보 무리 (7) 'bench'(교대 전 그 역할 몫 첫 연결 박 앞 빈 칸에 설치 넣기)가 진전 편집(다가감 고리 0 → 1)이 되고, 그 위 둘째 편집(연결 작동기
 * 바꾸기)으로 묶음이 선다. install = 진전 편집(빠진 설치 — 넣기), relink = 둘째 편집(그 연결 항목의 새 값). 둘 다 처음부터 적용하면 T 박 교대 성공·끝까지 성공(인사 1회·이른 0회).
 * 칸 표기는 (레일 r, 열 c) 0부터.
 */
export interface V4Case {
  id: string;
  title: string;
  items: Item[];
  roleId: 'jaw' | 'tail' | 'wing';
  T: number;
  panel: { beat: number; reason: FailReason; actor: string | null };
  /** 빠뜨린 작업대 장치(엔진 사실 missingBench 의 첫 장치) */
  device: string;
  install: { beat: number; actor: string; action: Action };
  relink: { beat: number; actor: string; action: Action };
  /** 둘 다 적용했을 때 T 박 교대 장치 IoU(소수 둘째 자리) */
  iou2: number[];
  why: string[];
}
export const V4_CASES: readonly V4Case[] = [
  {
    id: 'O2_10',
    title: '마감 박 정각 해법 − 1박 막내 빨래집게 설치 + 2박 막내 연결을 턱 캠·턱 바퀴·날개 회전팔에(해법 턱 못·빨래집게)',
    items: editItems(solItems('main-deadline-exact'), [[1, 'maknae'], [2, 'maknae']], [[2, 'maknae', { type: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'wingArm' }]]),
    roleId: 'jaw',
    T: 8,
    panel: { beat: 20, reason: 'MISSED_BUS', actor: 'maknae' },
    device: 'clamp',
    install: { beat: 1, actor: 'maknae', action: { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } } },
    relink: { beat: 2, actor: 'maknae', action: { type: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'clamp' } },
    iou2: [0.87, 0.94],
    why: [
      '원래: 막내 작업대의 빨래집게(턱 창에 닿을 수 있는 장치)가 무대에 없다. 2박 턱 캠은 날개 회전팔(1박 맏이 설치)에 받아들여져 4박 맏이 날개 못 연결이 ACTUATOR_ALREADY_LINKED(R-5.5).' +
        ' 8박 턱 창 안에 설치된 장치가 없어 장치 IoU 0·0 → 20박 막내 MISSED_BUS.',
      '하나만: 1박 빨래집게 2레일·1열 설치만 → 집게는 창 안이지만 신호가 없어 장치로 치지 않음(R-5.8) → IoU 0·0. 2박 연결 작동기만 빨래집게로 → 그 박에 집게가 무대에 없어' +
        ' NO_SUCH_ACTUATOR → IoU 0·0. 어느 하나로도 8박 교대가 서지 않는다.',
      '둘 다: 집게가 턱 캠(턱 바퀴 — 3박 조정 4·0, 5박 가동)으로 움직여 8박 IoU 0.87·0.94 → 교대 성공, 날개 회전팔이 비어 4박 날개 못도 받아들여짐 → 끝까지 성공(인사 1회·이른 0회).',
    ],
  },
  {
    id: 'O2_4',
    title: '마감 박 정각 해법 − 1박 맏이 날개 회전팔 설치 + 4박 맏이 날개 못을 턱 바퀴·머리 경첩에(해법 날개 바퀴·날개 회전팔)',
    items: editItems(solItems('main-deadline-exact'), [[1, 'mat'], [4, 'mat']], [[4, 'mat', { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'headHinge' }]]),
    roleId: 'wing',
    T: 39,
    panel: { beat: 45, reason: 'MISSED_BUS', actor: 'mat' },
    device: 'wingArm',
    install: { beat: 1, actor: 'mat', action: { type: 'install', tool: 'wingArm', cell: { r: 0, c: 1 } } },
    relink: { beat: 4, actor: 'mat', action: { type: 'attach', tool: 'wingNail', source: 'wingWheel', actuator: 'wingArm' } },
    iou2: [0.95, 0.94],
    why: [
      '원래: 맏이 작업대의 날개 회전팔이 무대에 없고, 날개 못은 턱 바퀴로 머리 경첩에 걸려 9박 인사 래치가 ACTUATOR_ALREADY_LINKED. 39박 날개 창 안에 설치된 장치가 없어 IoU 0·0 → 45박 맏이 MISSED_BUS.',
      '하나만: 1박 회전팔 1레일·2열 설치만 → 신호 없음(R-5.8) → IoU 0·0. 4박 연결을 날개 바퀴·회전팔로만 → 회전팔이 무대에 없어 NO_SUCH_ACTUATOR → IoU 0·0.',
      '둘 다(연결은 동력원·작동기 두 칸 바꾸기): 회전팔이 날개 바퀴(5박 4·2, 8박 가동)로 움직여 39박 IoU 0.95·0.94 → 교대 성공, 머리 경첩이 비어 9박 래치 받아들여짐 → 끝까지 성공.',
    ],
  },
  {
    id: 'O2_16',
    title: '쉬며 걷기 해법 − 4박 둘째 꼬리 팔 설치 + 6박 둘째 꼬리 못을 머리 경첩에(해법 꼬리 팔)',
    items: editItems(solItems('main-rest-walk'), [[4, 'dul'], [6, 'dul']], [[6, 'dul', { type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'headHinge' }]]),
    roleId: 'tail',
    T: 19,
    panel: { beat: 35, reason: 'MISSED_BUS', actor: 'dul' },
    device: 'tailArm',
    install: { beat: 4, actor: 'dul', action: { type: 'install', tool: 'tailArm', cell: { r: 0, c: 4 } } },
    relink: { beat: 6, actor: 'dul', action: { type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'tailArm' } },
    iou2: [0.91, 0.9],
    why: [
      '원래: 둘째 작업대의 꼬리 팔이 무대에 없고 꼬리 못이 머리 경첩에 걸려 9박 인사 래치가 막힘. 19박 꼬리 창 안에 설치된 장치가 없어 IoU 0·0 → 35박 둘째 MISSED_BUS.',
      '하나만: 4박 꼬리 팔 1레일·5열 설치만 → 신호 없음 → IoU 0·0. 6박 작동기만 꼬리 팔로 → NO_SUCH_ACTUATOR → IoU 0·0. 설치는 그 역할 몫 첫 연결(6박) 앞 빈 칸(4박)에 넣는다.',
      '둘 다: 꼬리 팔이 꼬리 바퀴로 움직여 19박 IoU 0.91·0.90 → 교대 성공, 머리 경첩이 비어 9박 래치 받아들여짐 → 끝까지 성공.',
    ],
  },
  {
    id: 'O2_17',
    title: '해법 B − 1박 막내 턱 부채 설치 + 3박 막내 연결을 턱 못·턱 바퀴·머리 경첩에(해법 턱 캠·턱 부채)',
    items: editItems(MAIN_B_ITEMS, [[1, 'maknae'], [3, 'maknae']], [[3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'headHinge' }]]),
    roleId: 'jaw',
    T: 8,
    panel: { beat: 20, reason: 'MISSED_BUS', actor: 'maknae' },
    device: 'clamp',
    install: { beat: 1, actor: 'maknae', action: { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } } },
    relink: { beat: 3, actor: 'maknae', action: { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' } },
    iou2: [0.87, 0.94],
    why: [
      '원래: 막내 작업대의 빨래집게·턱 부채가 모두 무대에 없고 턱 못이 머리 경첩에 걸려 인사 래치가 막힘. 8박 턱 창 안에 설치된 장치가 없어 IoU 0·0 → 20박 막내 MISSED_BUS.',
      '빠뜨린 장치는 둘(빨래집게·턱 부채 — 엔진 사실 missingBench 는 level.tools 순). 해법은 턱 부채 + 턱 캠이지만, 설치 넣기 후보는 빨래집게(턱 정본 장치)부터이고 연결 값 바꾸기는 한 칸(작동기)만으로' +
        ' 턱 못을 빨래집게에 거는 편집이 먼저 확인된다 — 해법과 다른 합법 묶음.',
      '하나만: 빨래집게 설치만 → 신호 없음 → IoU 0·0. 3박 작동기만 빨래집게로 → NO_SUCH_ACTUATOR. 둘 다: 집게가 턱 못(턱 바퀴 2박 조정 4·0 — 턱 필수 박 n ≡ 0 mod 4 에 발화)으로' +
        ' 8박 IoU 0.87·0.94 → 교대 성공, 머리 경첩이 비어 9박 래치 받아들여짐 → 끝까지 성공.',
    ],
  },
];
/**
 * V4 묶음을 찾지 못하는 설치 빠뜨림(이유): 그 역할 몫 연결 항목 자체가 인사 래치로 바뀌어(도구·동력원·작동기 세 칸 — 연결 값 바꾸기 후보는 1~2칸만) 둘째 편집으로 되돌릴 수 없다.
 *  - O2_11: 이른 겹하품 해법 − 1박 맏이 날개 회전팔 설치 + 4박 맏이 연결을 인사 래치·커튼콜 큐·머리 경첩에(해법 날개 못·날개 바퀴·회전팔).
 *  - O2_12: 해법 A − 같은 꼴(4박 인사 래치·턱 바퀴·머리 경첩).
 *  둘 다 엔진 사실은 참이다(39박 날개 창 안에 설치된 장치 없음 · 빠뜨린 작업대 장치 회전팔).
 */
export const V4_O2_11_ITEMS: Item[] = editItems(solItems('main-early-double-yawn'), [[1, 'mat'], [4, 'mat']], [[4, 'mat', { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' }]]);
export const V4_O2_12_ITEMS: Item[] = editItems(MAIN_A_ITEMS, [[1, 'mat'], [4, 'mat']], [[4, 'mat', { type: 'attach', tool: 'bowLatch', source: 'jawWheel', actuator: 'headHinge' }]]);

/**
 * V3 보조 인사 래치 값 묶음(blameLatchPair opts.values — '막는 연결 빼기 + 래치 값 바꾸기', 검토관 (v) 래치 값 변형 + 둘째 실수):
 *  해법의 인사 래치 동력원을 바퀴로 바꾸고(R-6.3 — 래치는 바퀴면 카운터 0 박에 발화해 커튼콜 박이 아님) 다른 배우의 연결 하나를 머리 경첩에 더 건 계획.
 *  - 원래: 더한 연결이 머리 경첩을 먼저 막아 래치 연결이 ACTUATOR_ALREADY_LINKED → 인사 없음(110박 BOW).
 *  - 더한 연결만 빼면(J5): 래치가 받아들여지지만 동력원이 바퀴라 인사가 커튼콜 박에 나지 않음 → 여전히 110박 BOW.
 *  - 래치 값만 커튼콜 큐로(N1 a): 더한 연결이 그대로 막아 거부(계산해 봄 — 반증).
 *  - 둘 다: 해법 그대로 → 끝까지 성공(인사 1회·이른 0회).
 */
export interface V3PairCase {
  id: string;
  title: string;
  items: Item[];
  latch: { beat: number; actor: string };
  blocker: { beat: number; actor: string };
  value: Action;
  why: string;
}
export const V3_PAIR_CASES: readonly V3PairCase[] = [
  {
    id: 'V_4',
    title: '이른 겹하품 해법 + 7박 막내 턱 캠을 날개 바퀴·머리 경첩에 + 9박 래치 동력원 날개 바퀴',
    items: editItems(solItems('main-early-double-yawn'), [[9, 'mat']], [
      [7, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'headHinge' }],
      [9, 'mat', { type: 'attach', tool: 'bowLatch', source: 'wingWheel', actuator: 'headHinge' }],
    ]),
    latch: { beat: 9, actor: 'mat' },
    blocker: { beat: 7, actor: 'maknae' },
    value: { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' },
    why: '7박 턱 캠이 머리 경첩을 막아 9박 래치 거부. 7박만 빼면 래치는 날개 바퀴로 받아들여져 인사가 커튼콜 박에 없음, 값만 바꾸면 여전히 막힘 — 둘 다면 해법 그대로.',
  },
  {
    id: 'V_37',
    title: '날개 퍼덕 해법 + 10박 둘째 꼬리 캠을 턱 바퀴·머리 경첩에 + 12박 래치 동력원 날개 바퀴',
    items: editItems(solItems('main-flap-wing'), [[12, 'mat']], [
      [10, 'dul', { type: 'attach', tool: 'tailCam', source: 'jawWheel', actuator: 'headHinge' }],
      [12, 'mat', { type: 'attach', tool: 'bowLatch', source: 'wingWheel', actuator: 'headHinge' }],
    ]),
    latch: { beat: 12, actor: 'mat' },
    blocker: { beat: 10, actor: 'dul' },
    value: { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' },
    why: '10박 꼬리 캠이 머리 경첩을 막아 12박 래치 거부(인사 래치가 앞선 연결 뒤 박). 둘 다 고치면 해법 그대로.',
  },
];

/**
 * 15단계 보완 [결함 1 — 연쇄 성공 감소] 14단계(묶음 몫 Q 64 옛 눈금 — 새 눈금으로 약 96)에 첫 고칠 것이 두 편집 묶음이던 계획 가운데 15단계 Q 80(새 눈금)에서 묶음을 잃은 다섯
 * (처방 따라하기 검증 — 첫 고칠 것이 일반 문구로 바뀌어 적용 불가로 멈춤). 15단계 보완 Q 96 이면 다시 같은 묶음이 첫 고칠 것이다. 모두 같은 배우(맏이)의 날개 교대 사슬에서
 * 두 곳을 틀린 꼴 — 하나만 고쳐서는 교대가 서지 않는다. first·second = 묶음의 두 편집(박 순), need = 묶음 줄이 나오는 가장 작은 Q(1/8 단위 — 15단계 보완 보고, 반올림),
 * next = 두 편집을 처음부터 적용한 결과('성공' 또는 남은 첫 실패 — 연쇄가 한 단계 더). 근거는 why(해법·규칙에서 손으로 셈).
 * 날개 사슬 규칙: R-4.4 날개 필수 박 n ≡ 2,3 (mod 4) · R-6.2 c = (n + 위상) mod 주기 · R-6.3 쌍못 pins [0,1] — 주기 4·위상 2 면 c ∈ {0,1} ⇔ n ≡ 2,3 · R-6.1 날개 바퀴 허용 주기 2·4
 * · R-5.8 신호가 걸린 장치만 교대 장치 · R-5.5 무대에 없는 작동기·이미 신호가 걸린 작동기에는 연결 거부.
 */
export interface Q15LostCase {
  id: string;
  title: string;
  items: Item[];
  /** 그 교대(역할·박)와 패널 실패 */
  roleId: 'wing';
  T: number;
  panel: { beat: number; reason: FailReason; actor: string };
  first: { beat: number; actor: string; action: Action | null };
  second: { beat: number; actor: string; action: Action | null };
  need: number;
  next: string;
  why: string;
}
export const Q15_LOST_CASES: readonly Q15LostCase[] = [
  {
    id: 'OO37',
    title: '해법 A + 4박 맏이 쌍못 동력원을 턱 바퀴로 + 5박 날개 바퀴 조정 주기 8·위상 5(허용 밖)',
    items: editItems(solItems('main-A'), [[4, 'mat'], [5, 'mat']], [
      [4, 'mat', { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'wingArm' }],
      [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 8, phase: 5 }],
    ]),
    roleId: 'wing',
    T: 39,
    panel: { beat: 45, reason: 'MISSED_BUS', actor: 'mat' },
    first: { beat: 4, actor: 'mat', action: { type: 'attach', tool: 'wingNail', source: 'wingWheel', actuator: 'wingArm' } },
    second: { beat: 5, actor: 'mat', action: { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 } },
    need: 91,
    next: '성공',
    why:
      '날개 회전팔이 턱 바퀴(턱 박자 주기 4·위상 0 — c ∈ {0,1} ⇔ n ≡ 0,1)로 움직여 날개 필수 박과 어긋나고, 5박 조정은 주기 8 이 허용 밖이라 거부(날개 바퀴는 기본값 그대로).' +
      ' 동력원만 날개 바퀴로 → 날개 바퀴가 조정되지 않아 위상이 어긋남, 조정만 4·2 로 → 회전팔은 여전히 턱 바퀴. 둘 다 → 해법 A 그대로(39박 교대·끝까지 성공).',
  },
  {
    id: 'W2_30',
    title: '곧장 달리기 해법 + 1박 맏이 날개 회전팔을 2레일·1열(이미 장치 있음)에 + 4박 쌍못을 턱 바퀴·머리 경첩에',
    items: editItems(solItems('main-run-straight'), [[1, 'mat'], [4, 'mat']], [
      [1, 'mat', { type: 'install', tool: 'wingArm', cell: { r: 1, c: 0 } }],
      [4, 'mat', { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'headHinge' }],
    ]),
    roleId: 'wing',
    T: 39,
    panel: { beat: 45, reason: 'MISSED_BUS', actor: 'mat' },
    first: { beat: 1, actor: 'mat', action: { type: 'install', tool: 'wingArm', cell: { r: 0, c: 1 } } },
    second: { beat: 4, actor: 'mat', action: { type: 'attach', tool: 'wingNail', source: 'wingWheel', actuator: 'wingArm' } },
    need: 82,
    next: '성공',
    why:
      '1박 설치 칸에 이미 장치가 있어 거부 → 회전팔이 무대에 없고, 쌍못은 머리 경첩에(9박 래치를 막음). 칸만 고치면 회전팔에 신호가 없어 장치로 치지 않음(R-5.8), 연결만 회전팔로 고치면' +
      ' 무대에 없는 작동기라 거부(R-5.5). 둘 다 → 해법 그대로(39박 교대 성공, 머리 경첩이 비어 래치 받아들여짐 → 끝까지 성공).',
  },
  {
    id: 'O2_48',
    title: '해법 B − 1박 맏이 날개 부채 설치 + 5박 날개 바퀴 조정 위상 0(해법 2)',
    items: editItems(solItems('main-B'), [[1, 'mat'], [5, 'mat']], [[5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 }]]),
    roleId: 'wing',
    T: 31,
    panel: { beat: 45, reason: 'MISSED_BUS', actor: 'mat' },
    first: { beat: 1, actor: 'mat', action: { type: 'install', tool: 'wingFan', cell: { r: 2, c: 1 } } },
    second: { beat: 5, actor: 'mat', action: { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 } },
    need: 88.7,
    next: '성공',
    why:
      '날개 부채가 무대에 없어 4박 날개 캠 연결이 거부(R-5.5), 날개 바퀴 위상 0 은 c = n mod 4 라 캠 자세가 날개 필수 박과 두 박 어긋남. 설치만 넣으면 위상이 어긋나고, 위상만 고치면' +
      ' 장치가 없다. 둘 다 → 해법 B 그대로(31박 교대·끝까지 성공).',
  },
  {
    id: 'T3_40',
    title: '해법 A − 4박 맏이 쌍못 + 5박 조정 주기 8·위상 6(허용 밖) + 9박 인사 래치 자리에 날개 캠을 턱 바퀴·머리 경첩에',
    items: editItems(solItems('main-A'), [[4, 'mat'], [5, 'mat'], [9, 'mat']], [
      [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 8, phase: 6 }],
      [9, 'mat', { type: 'attach', tool: 'wingCam', source: 'jawWheel', actuator: 'headHinge' }],
    ]),
    roleId: 'wing',
    T: 39,
    panel: { beat: 45, reason: 'MISSED_BUS', actor: 'mat' },
    first: { beat: 5, actor: 'mat', action: { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 } },
    second: { beat: 9, actor: 'mat', action: { type: 'attach', tool: 'wingCam', source: 'wingWheel', actuator: 'wingArm' } },
    need: 81,
    next: '110 BOW',
    why:
      '회전팔에 신호가 없고(4박 쌍못 빠짐, 9박 캠은 머리 경첩에) 5박 조정은 허용 밖이라 거부. 9박 캠을 회전팔·날개 바퀴로 + 조정 4·2 → 날개 캠(절대 자세)이 날개 필수 박에 맞아' +
      ' 39박 교대 성공. 9박 인사 래치 자리를 날개 캠이 차지해 인사 래치가 없으므로 110박 인사 실패가 남는다(연쇄 다음 단계 — 래치 넣기).',
  },
  {
    id: 'D_2s2',
    title: '쉬며 걷기 해법 − 1박 맏이 설치(14단계 첫 단계 처방을 따른 2단계 계획) + 5박 날개 바퀴 조정 위상 3',
    items: editItems(solItems('main-rest-walk'), [[1, 'mat'], [5, 'mat']], [[5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 3 }]]),
    roleId: 'wing',
    T: 39,
    panel: { beat: 45, reason: 'MISSED_BUS', actor: 'mat' },
    first: { beat: 1, actor: 'mat', action: { type: 'install', tool: 'wingArm', cell: { r: 0, c: 1 } } },
    second: { beat: 5, actor: 'mat', action: { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 } },
    need: 93.75,
    next: '성공',
    why:
      '회전팔 설치가 없어 4박 쌍못 연결이 거부되고(R-5.5), 위상 3 은 c = (n+3) mod 4 ∈ {0,1} ⇔ n ≡ 1,2 로 날개 필수 박과 한 박 어긋남. 설치만 넣으면 위상이, 위상만 고치면 장치가 없다.' +
      ' 둘 다 → 해법 그대로(39박 교대·끝까지 성공).',
  },
];

/**
 * 15단계 보완 [결함 2 — 되살리기 묶음] G7 힌트가 짚은 빼기 하나가 원래 성공하던 교대를 잃게 하는 계획(V5 — '…을 빼면 {H}박 {부위} 교대를 잃음(계산해 봄)'). 그 빼기를 넣은 계획에서
 * 잃은 교대를 되살리는 편집 하나를 묶음 몫으로 찾는다(blameRestorePair). drop = 힌트가 짚은 빼기, lost = 잃는 교대, restore = 되살리는 편집(없으면 null — 2단계 후보 16번 안에 없음).
 */
export interface RestoreCase {
  id: string;
  title: string;
  items: Item[];
  drop: { beat: number; actor: string };
  lost: { roleId: 'wing'; beat: number };
  restore: { beat: number; actor: string; action: Action } | null;
  why: string;
}
export const RESTORE_CASES: readonly RestoreCase[] = [
  {
    id: 'W2_2s2',
    title: '날개 퍼덕 해법 + 2박 막내 하품 캠을 날개 바퀴·빨래집게에 + 3박 턱 바퀴 조정 4·2 + 7박 막내 날개 바퀴 가동(검토관 W2_2 의 14단계 2단계 계획)',
    items: editItems(solItems('main-flap-wing'), [[2, 'maknae'], [3, 'maknae'], [7, 'maknae']], [
      [2, 'maknae', { type: 'attach', tool: 'jawCam', source: 'wingWheel', actuator: 'clamp' }],
      [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }],
      [7, 'maknae', { type: 'start', wheel: 'wingWheel' }],
    ]),
    drop: { beat: 33, actor: 'mat' },
    lost: { roleId: 'wing', beat: 39 },
    restore: { beat: 4, actor: 'mat', action: { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'wingArm' } },
    why:
      '턱 장치(빨래집게)가 날개 바퀴로 움직이므로 33박 맏이의 날개 바퀴 조정 4·2 가 턱 자세를 34박(○)부터 어긋나게 해 44박 턱 퇴장 뒤 큐 실패. 그 조정을 빼면 턱은 지켜지지만' +
      ' 날개 회전팔(4박 쌍못 — 날개 바퀴)의 박자가 바뀌어 39박 날개 교대를 잃는다. 쌍못의 동력원을 턱 바퀴(턱 박자와 같은 주기 4 — 3박 4·2)로 옮기면 날개 장치가 날개 바퀴 조정에' +
      ' 기대지 않아 33박 조정을 빼도 39박 교대가 선다. 빼기만·바꾸기만은 각각 45박 막차 놓침·44박 턱 큐 실패, 둘 다 → 끝까지 성공(인사 1회·이른 0회).',
  },
  {
    id: 'OO44s3',
    title: '해법 A + 4박 날개 캠을 턱 바퀴·회전팔에 + 5박 날개 바퀴 조정 4·0 + 24박 둘째 턱 바퀴 조정 4·2(D:OO44 의 14단계 3단계 계획)',
    items: editItems(solItems('main-A'), [[4, 'mat'], [5, 'mat'], [24, 'dul']], [
      [4, 'mat', { type: 'attach', tool: 'wingCam', source: 'jawWheel', actuator: 'wingArm' }],
      [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 0 }],
      [24, 'dul', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 2 }],
    ]),
    drop: { beat: 24, actor: 'dul' },
    lost: { roleId: 'wing', beat: 39 },
    restore: null,
    why: '24박 턱 바퀴 조정을 빼면 턱은 지켜지지만 날개 캠(턱 바퀴)의 박자가 바뀌어 39박 날개 교대를 잃는다. 2단계 후보(16번) 안에 그 교대를 되살리는 단일 편집이 없다(음성 대조).',
  },
];

// ═════════════════════════════════════════════════════════════════════════════
// 독립 검수 RV3(15단계 75cbe48 외부 검수 'D6 인사 원인 오진'): 인사 실패(BOW) 설명은 인사 래치의 유무(계획 사실)와 판정된 인사 수(엔진 기록 —
// outcome.bowCount·earlyBows·states[끝].bowTrack·커튼콜 박 subposes bowClass)를 서로 독립된 사실로 말한다(src/ui/diagnose.ts BOW 항목 — 'RV3 인사 관측 일치').
// 출처: 검수 자료 bow.mjs. 해법 B 의 9박 맏이 인사 래치 연결을 쌍못 연결(턱 바퀴 → 머리 경첩)로 바꾸고 12박 맏이 턱 바퀴 조정 주기 4·위상 3 을 넣는다
// (둘 다 그 박 맏이 행동 메뉴에 있음 — legalActions, 계획 점검 거부 없음). 머리 경첩이 턱 바퀴의 못 신호로 네 박마다 두 박 인사(bow2)를 하므로
// 첫 실패는 36박 턱 큐(턱 바퀴 위상이 바뀜)이고, 끝까지 계산하면 창(103~110박) 안 완주 인사 2회(105~106·109~110박)·이른 인사 24회, 105박 커튼콜 네 세부 자세의
// 머리 분류는 X·X·B·B 다(엔진 기록 — 테스트가 다시 확인). 15단계 패널은 '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리가 숙여지지 않음'이라고 단정했다.
// ═════════════════════════════════════════════════════════════════════════════
export const RV3_NAIL_BOW_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [[9, 'mat']], [
  [9, 'mat', { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'headHinge' }],
  [12, 'mat', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 3 }],
]);

// ═════════════════════════════════════════════════════════════════════════════
// 재검수 RV8(1864b0b 외부 재검수 '진단에서 연결과 신호 수신을 혼동'): 인사 래치 연결 예약이 없을 때 래치 줄은 머리 경첩에 걸린 연결(계획 사실)과
// 커튼콜 박(105박)에 그 연결이 실제로 신호를 주는지(엔진이 그 박에 발화·구동했나)를 가른다(src/ui/diagnose.ts bowSignalFlow·bowDeviceSignalText).
// 출처: 검수 자료 stopped-signal.mjs. 해법 B 의 9박 맏이 인사 래치 연결을 쌍못 연결(턱 바퀴 → 머리 경첩)로 바꾸고 12박 맏이가 턱 바퀴를 정지한다
// (둘 다 계획 점검 거부 없음 — RV3_NAIL_BOW_ITEMS 의 12박 조정 자리에 정지). 정지는 12박 끝에 효력이라(R-6.2 다음 박부터) 12박엔 쌍못이 발화해
// 이른 인사 1회(12박 시작), 13박부터 턱 바퀴가 멈춰 105박엔 바퀴 정지·이벤트 0·머리 네 자세 N(엔진 기록 — 테스트가 다시 확인).
// 1864b0b 패널은 '…105박 커튼콜에 머리 경첩은 9박 맏이의 쌍못 연결로 턱 바퀴 신호를 받음'이라고 썼다.
// ═════════════════════════════════════════════════════════════════════════════
export const RV8_STOPPED_SIGNAL_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [[9, 'mat']], [
  [9, 'mat', { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'headHinge' }],
  [12, 'mat', { type: 'stop', wheel: 'jawWheel' }],
]);
// RV8 대조 — 한 번도 가동되지 않은 바퀴(말뭉치 B:Q113 꼴): 해법 B 에서 5박 막내 턱 바퀴 가동을 빼고 9박 맏이 쌍못 연결(턱 바퀴 → 머리 경첩).
// 턱 바퀴는 레벨 시작부터 멈춰 있어(running: false) 105박까지 한 번도 돌지 않는다.
export const RV8_IDLE_SIGNAL_ITEMS: Item[] = editItems(MAIN_B_ITEMS, [[5, 'maknae'], [9, 'mat']], [
  [9, 'mat', { type: 'attach', tool: 'wingNail', source: 'jawWheel', actuator: 'headHinge' }],
]);
