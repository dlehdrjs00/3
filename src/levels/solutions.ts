/**
 * 저장된 해법·대조군. scripts/verify.ts 가 헤드리스로 재생해 expect 와 비교한다.
 *
 * 칸 표기: 레일 1~3(1 = 조명 쪽) · 열 1~5(턱·어깨·통로·엉덩·꼬리). 자세한 배치는 stage.ts 머리말.
 * 항목 배열(*_ITEMS, VARIANTS)을 export 하므로 인수 테스트에서 editItems 로 고쳐 재사용할 수 있다.
 */
import type { Action, Plan, SolutionSpec } from '../core/types';
import { CELLS } from './stage';

export type Item = [beat: number, actor: string, action: Action];

const walk = (c: { r: number; c: number }): Action => ({ type: 'move', path: [{ r: c.r, c: c.c }], gait: 'walk' });
const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };

export function planOf(levelId: string, items: Item[]): Plan {
  return { levelId, entries: items.map(([beat, actor, action]) => ({ beat, actor, action })) };
}

/** 항목 교체·삭제 도우미 */
export function editItems(items: Item[], remove: Array<[number, string]>, add: Item[] = []): Item[] {
  const keep = items.filter(([b, a]) => !remove.some(([rb, ra]) => rb === b && ra === a));
  return [...keep, ...add];
}

/** 종합 무대 해법 A '집게/회전축' — R-11 기준 진행표 그대로 */
export const MAIN_A_ITEMS: Item[] = [
  // 막내·턱
  [1, 'maknae', { type: 'install', tool: 'clamp', cell: CELLS.clampRight }],
  [2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }],
  [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
  // 4박: 무지시 → 자리에서 자동 수동 하품
  [5, 'maknae', { type: 'start', wheel: 'jawWheel' }],
  [8, 'maknae', { type: 'handover' }],
  [10, 'maknae', walk(CELLS.pass)],
  [11, 'maknae', walkOut],
  // 둘째·꼬리 (빈 짝수 박에 조립)
  [2, 'dul', { type: 'tune', wheel: 'tailWheel', period: 2, phase: 0 }],
  [4, 'dul', { type: 'install', tool: 'tailArm', cell: CELLS.tailArm }],
  [6, 'dul', { type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator: 'tailArm' }],
  [8, 'dul', { type: 'start', wheel: 'tailWheel' }],
  [19, 'dul', { type: 'handover' }],
  [26, 'dul', walk(CELLS.pass)],
  [27, 'dul', walkOut],
  // 맏이·날개 (날개 빈 박 n≡0,1 에 조립)
  [1, 'mat', { type: 'install', tool: 'wingArm', cell: CELLS.wingArm }],
  [4, 'mat', { type: 'attach', tool: 'wingNail', source: 'wingWheel', actuator: 'wingArm' }],
  [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 }],
  [8, 'mat', { type: 'start', wheel: 'wingWheel' }],
  [9, 'mat', { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' }],
  [39, 'mat', { type: 'handover' }],
  [42, 'mat', walk(CELLS.pass)],
  [43, 'mat', walkOut],
];

/** 종합 무대 해법 B '부채/캠' — 턱·꼬리·날개 모두 부채 + 캠, 3레일(스크린 쪽)에 설치. 못·집게·회전팔 미사용. */
export const MAIN_B_ITEMS: Item[] = [
  // 막내·턱: 3레일 턱 정본 자리에 턱 부채, 하품 캠
  [1, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }],
  [2, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
  [3, 'maknae', { type: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'jawFan' }],
  [5, 'maknae', { type: 'start', wheel: 'jawWheel' }],
  [8, 'maknae', { type: 'handover' }],
  [10, 'maknae', walk(CELLS.pass)],
  [11, 'maknae', walkOut],
  // 둘째·꼬리: 3레일 꼬리 부채, 꼬리 캠(주기 4). 캠은 절대 자세라 가동 박이 어긋나도 맞는다.
  [2, 'dul', { type: 'tune', wheel: 'tailWheel', period: 4, phase: 0 }],
  [4, 'dul', { type: 'install', tool: 'tailFan', cell: CELLS.tailFan }],
  [6, 'dul', { type: 'attach', tool: 'tailCam', source: 'tailWheel', actuator: 'tailFan' }],
  [10, 'dul', { type: 'start', wheel: 'tailWheel' }],
  [15, 'dul', { type: 'handover' }],
  [18, 'dul', walk(CELLS.pass)],
  [19, 'dul', walkOut],
  // 맏이·날개: 3레일(막내 자리 칸) 날개 부채, 날개 캠(위상 2), 인사 래치는 공유
  [1, 'mat', { type: 'install', tool: 'wingFan', cell: CELLS.maknaePost }],
  [4, 'mat', { type: 'attach', tool: 'wingCam', source: 'wingWheel', actuator: 'wingFan' }],
  [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 }],
  [8, 'mat', { type: 'start', wheel: 'wingWheel' }],
  [9, 'mat', { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' }],
  [31, 'mat', { type: 'handover' }],
  [34, 'mat', walk(CELLS.pass)],
  [35, 'mat', walkOut],
];

const runOut: Action = { type: 'move', path: [{ r: CELLS.pass.r, c: CELLS.pass.c }, { exit: 'trap' }], gait: 'run' };

/** 대조군·경계 검사용 계획 (QA 인수 테스트에서도 재사용) */
export const VARIANTS = {
  /** 막내를 21박까지 붙듦: 16박 교대 → 20·21박 퇴장(한 박 늦음) */
  lateMaknae: editItems(
    MAIN_A_ITEMS,
    [
      [8, 'maknae'],
      [10, 'maknae'],
      [11, 'maknae'],
    ],
    [
      [16, 'maknae', { type: 'handover' }],
      [20, 'maknae', walk(CELLS.pass)],
      [21, 'maknae', walkOut],
    ],
  ),
  /** 광원 가리기: 맏이가 1박에 큰 우산을 1레일·3열(광원 바로 앞)에 펴고, 세 배우 모두 서서 달려 나감 */
  umbrella: [
    [1, 'mat', { type: 'install', tool: 'umbrella', cell: CELLS.cue }],
    [2, 'maknae', runOut],
    [2, 'dul', runOut],
    [4, 'mat', runOut],
  ] as Item[],
  /** 턱 바퀴 위상을 한 칸 틀리게(0 대신 1) */
  wrongPhase: editItems(MAIN_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 1 }]]),
  /** 인사 래치를 걸지 않음 */
  noLatch: editItems(MAIN_A_ITEMS, [[9, 'mat']]),
  /** 바로 세우기: 8박 교대 직후 9박(날개 쉼)에 서서 달려 곧장 트랩으로 */
  runStraight: editItems(
    MAIN_A_ITEMS,
    [
      [10, 'maknae'],
      [11, 'maknae'],
    ],
    [[9, 'maknae', runOut]],
  ),
  /** 같은 길을 날개 쉬는 박(12·13)에 걷기 */
  restWalk: editItems(
    MAIN_A_ITEMS,
    [
      [10, 'maknae'],
      [11, 'maknae'],
    ],
    [
      [12, 'maknae', walk(CELLS.pass)],
      [13, 'maknae', walkOut],
    ],
  ),
  /** 세 배우 모두 마감 박에 정확히 트랩 통과 (막내 20, 둘째 35, 맏이 45) */
  deadlineExact: editItems(
    MAIN_A_ITEMS,
    [
      [10, 'maknae'],
      [11, 'maknae'],
      [26, 'dul'],
      [27, 'dul'],
      [42, 'mat'],
      [43, 'mat'],
    ],
    [
      [19, 'maknae', walk(CELLS.pass)],
      [20, 'maknae', walkOut],
      [34, 'dul', walk(CELLS.pass)],
      [35, 'dul', walkOut],
      [44, 'mat', walk(CELLS.pass)],
      [45, 'mat', walkOut],
    ],
  ),
  /** 둘째 한 박 늦음 (36박) */
  lateDul: editItems(
    MAIN_A_ITEMS,
    [
      [26, 'dul'],
      [27, 'dul'],
    ],
    [
      [35, 'dul', walk(CELLS.pass)],
      [36, 'dul', walkOut],
    ],
  ),
  /** 맏이 한 박 늦음 (46박) */
  lateMat: editItems(
    MAIN_A_ITEMS,
    [
      [42, 'mat'],
      [43, 'mat'],
    ],
    [
      [45, 'mat', walk(CELLS.pass)],
      [46, 'mat', walkOut],
    ],
  ),
  /** 엉뚱한 박의 하품: 턱 바퀴를 주기 2·위상 0 으로 → 못이 짝수 박마다 발화해 집게가 2박마다 하품(필수 박은 4의 배수뿐) */
  doubleYawn: editItems(MAIN_A_ITEMS, [[3, 'maknae']], [[3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 2, phase: 0 }]]),
  /**
   * 잠금 전 엉뚱한 박의 하품(재감사 X1a): 턱 바퀴를 주기 2 로 돌리다 24박에 둘째가 주기 4·위상 0 으로 고침.
   * 6·10·14·18·22박(턱 빈 박)에 집게가 하품 — 전체 IoU 0.93 이상이라 몸통에 묻히지만 걸쇠 유지 검사(R-7.4b 확장)가 +4.
   */
  earlyDoubleYawn: editItems(
    MAIN_A_ITEMS,
    [[3, 'maknae']],
    [
      [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 2, phase: 0 }],
      [24, 'dul', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
    ],
  ),
  /**
   * 날개 펄럭임 엄폐(재감사 F2): 맏이가 날개 바퀴를 주기 2·위상 0 으로 9박 가동 → 쌍못이 매 박 발화해 날개가 매 박 오르내림.
   * 33박에 주기 4·위상 2 로 고치고, 둘째는 본래 날개 쉬는 24·25박에 통로→트랩(펄럭이는 날개가 가려 노출 0.01).
   * 12~33박 날개 빈 박마다 걸쇠 유지 IoU 0.00 → +4 (정상 날개로 24·25박에 나가면 노출 +10 한 번).
   */
  flapWing: editItems(
    MAIN_A_ITEMS,
    [
      [5, 'mat'],
      [8, 'mat'],
      [9, 'mat'],
      [26, 'dul'],
      [27, 'dul'],
    ],
    [
      [5, 'mat', { type: 'tune', wheel: 'wingWheel', period: 2, phase: 0 }],
      [9, 'mat', { type: 'start', wheel: 'wingWheel' }],
      [12, 'mat', { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' }],
      [33, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 }],
      [24, 'dul', walk(CELLS.pass)],
      [25, 'dul', walkOut],
    ],
  ),
  /** 교대 생략: A 에서 막내의 8박 '교대'만 뺌(8박은 자동 하품) → 턱 역할 소품을 쥔 채라 11박 트랩 거부 */
  noHandover: editItems(MAIN_A_ITEMS, [[8, 'maknae']]),
  /**
   * 벌린 채 얼린 턱(정답 모양만 맞는 장치): 못 대신 둘째가 2박에 꼬리 캠을 턱 바퀴→빨래집게에 걸고,
   * 막내가 2박 위상 1, 3박 가동, 5박 정지 → 4박 c=1 [.25,.5,.75,1]·5박 c=2 [1,1,1,1] 뒤 집게가 p=1(활짝)로 멈춘다.
   * 둘째의 꼬리 바퀴 조정·가동은 10·12박으로 미룸.
   */
  frozenJaw: editItems(
    MAIN_A_ITEMS,
    [
      [2, 'maknae'],
      [3, 'maknae'],
      [5, 'maknae'],
      [2, 'dul'],
      [8, 'dul'],
    ],
    [
      [2, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 1 }],
      [3, 'maknae', { type: 'start', wheel: 'jawWheel' }],
      [5, 'maknae', { type: 'stop', wheel: 'jawWheel' }],
      [2, 'dul', { type: 'attach', tool: 'tailCam', source: 'jawWheel', actuator: 'clamp' }],
      [10, 'dul', { type: 'tune', wheel: 'tailWheel', period: 2, phase: 0 }],
      [12, 'dul', { type: 'start', wheel: 'tailWheel' }],
    ],
  ),
};

/**
 * 검증기 추가 관측 (scripts/verify.ts) — 통과/실패만으로는 안 보이는 것을 고정한다.
 * 지정한 항목만 비교한다: 박별 노출(+10)·오차(+4)와 노출된 배우, 교대 결과, 거부돼야 하는 계획 행동, 최종 의심.
 */
export interface SolutionProbe {
  suspicionFinal?: number;
  beats?: Array<{ beat: number; exposure?: boolean; error?: boolean; exposedActors?: string[] }>;
  handovers?: Array<{ beat: number; roleId: string; ok: boolean }>;
  rejected?: Array<{ beat: number; actor: string; messageIncludes?: string }>;
}

const BOUND_EXIT = '역할 소품을 쥔 채로는 나갈 수 없음';

/** 리허설 1 기준 해법: 1 옮기기 → 2 못 → 3 위상 → 4 자동 하품 → 5 가동 → 8 교대 → 9 자리 옆 트랩 */
export const REH1_A_ITEMS: Item[] = [
  [1, 'maknae', { type: 'shift', actuator: 'clamp', cell: CELLS.clampRight }],
  [2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }],
  [3, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
  [5, 'maknae', { type: 'start', wheel: 'jawWheel' }],
  [8, 'maknae', { type: 'handover' }],
  [9, 'maknae', walkOut],
];

/** 리허설 2 기준 해법: 날개가 올라가는 6박(≡2)에 통로로, 7박(≡3)에 트랩으로 */
export const REH2_A_ITEMS: Item[] = [
  [6, 'maknae', walk(CELLS.pass)],
  [7, 'maknae', walkOut],
];

export const SOLUTIONS: SolutionSpec[] = [
  {
    id: 'main-A',
    levelId: 'main',
    name: '집게/회전축',
    description:
      '기준 진행표(R-11). 막내: 1 집게(2레일·1열) 2 못 3 위상 0 4 자동 하품 5 가동 8 교대 10·11 날개 아래 통로→트랩(20:55:03). ' +
      '둘째: 2 위상(주기 2) 4 꼬리 회전팔(1레일·5열) 6 꼬리 못 8 가동 19 교대 26·27 퇴장. ' +
      '맏이: 1 날개 회전팔(1레일·2열) 4 쌍못 5 위상 2 8 가동 9 인사 래치(커튼콜 큐→머리 경첩) 39 교대 42·43 퇴장(20:56:39). ' +
      '의심 8(꼬리 조립 중 5·7박 +4).',
    expect: 'pass',
    reference: true,
    plan: planOf('main', MAIN_A_ITEMS),
  },
  {
    id: 'main-B',
    levelId: 'main',
    name: '부채/캠',
    description:
      '못·집게·회전팔 없이 세 부위 모두 부채 + 캠, 전부 3레일(스크린 쪽)에 설치(A 는 2레일·1레일). ' +
      '막내 1 턱 부채 2 위상 3 하품 캠 5 가동 8 교대 10·11 퇴장 / 둘째 2 위상 4 꼬리 부채 6 꼬리 캠 10 가동(캠은 절대 자세라 아무 박에 켜도 맞음) 15 교대 18·19 퇴장 / ' +
      '맏이 1 날개 부채 4 날개 캠 5 위상 2 8 가동 9 인사 래치 31 교대 34·35 퇴장. 의심 12.',
    expect: 'pass',
    reference: true,
    plan: planOf('main', MAIN_B_ITEMS),
  },
  {
    id: 'reh1-A',
    levelId: 'rehearsal1',
    name: '집게 옮겨 교대',
    description: '1박 집게를 3레일→2레일(조명 쪽)로 옮김, 2박 못, 3박 위상 0, 4박 자동 하품, 5박 가동, 8박 교대, 9박 자리 옆 트랩으로 퇴장.',
    expect: 'pass',
    reference: true,
    plan: planOf('rehearsal1', REH1_A_ITEMS),
  },
  {
    id: 'reh1-small-clamp',
    levelId: 'rehearsal1',
    name: '집게를 안 옮김(대조)',
    description:
      '집게를 3레일에 둔 채 연결·가동 → 그림자가 작아 8박 교대 실패(장치 IoU q1 0.52·q3 0.51 < 0.80, 안내 꼬리 ' +
      '"가동 중인 빨래집게(3레일·1열) — 바퀴 주기·위상·장치 자리 확인"). 막내는 턱 역할 소품을 놓지 못해 ' +
      '9박 트랩 거부(쥔 채로는 나갈 수 없음) → 자리에서 계속 손으로 하품하다 16박 마감을 넘겨 MISSED_BUS.',
    expect: 'fail',
    expectFailReasons: ['MISSED_BUS'],
    plan: planOf('rehearsal1', REH1_A_ITEMS.filter(([b]) => b !== 1)),
  },
  {
    id: 'reh2-A',
    levelId: 'rehearsal2',
    name: '날개 아래로 걷기',
    description: '6박(날개 올림)에 통로로, 7박(날개 내림)에 트랩으로 걸어 나감 — 노출 0.',
    expect: 'pass',
    reference: true,
    plan: planOf('rehearsal2', REH2_A_ITEMS),
  },
  {
    id: 'reh2-run',
    levelId: 'rehearsal2',
    name: '서서 달리기(손떨림 1회)',
    description:
      '6박에 통로를 거쳐 트랩까지 서서 달림 — q1(통로 칸, 날개 반쯤)에서 머리·어깨가 날개 위로 드러나 노출 +10, 선 몸이 윤곽을 벗어나 오차 +4. ' +
      '의심 14 < 한도 20 이라 통과하지만 돌출 위치와 의심 증가가 기록된다(D3, R-7.5 실수 한 번은 허용).',
    expect: 'pass',
    plan: planOf('rehearsal2', [[6, 'maknae', runOut]]),
  },
  {
    id: 'reh2-rest-walk',
    levelId: 'rehearsal2',
    name: '날개 쉬는 박에 걷기(손떨림 1회)',
    description: '4·5박(날개 쉼)에 같은 길을 걸음 — 4박 통로 칸(q2·q3)에서 머리·어깨 노출 +10 → 의심 10, 한 번이라 통과(6·7박에 걸으면 0).',
    expect: 'pass',
    plan: planOf('rehearsal2', [
      [4, 'maknae', walk(CELLS.pass)],
      [5, 'maknae', walkOut],
    ]),
  },
  {
    id: 'reh2-twice',
    levelId: 'rehearsal2',
    name: '두 번 들킴(대조)',
    description:
      '4박(날개 쉼)에 통로로 걸어 들어가 노출 +10, 5박(날개 쉼)에 통로에서 서서 트랩으로 뛰어내려 노출 +10 → 의심 20 = 한도 → 5박 SUSPICION.',
    expect: 'fail',
    expectFailReasons: ['SUSPICION'],
    plan: planOf('rehearsal2', [
      [4, 'maknae', walk(CELLS.pass)],
      [5, 'maknae', { type: 'move', path: [{ exit: 'trap' }], gait: 'run' }],
    ]),
  },
  {
    id: 'main-late-maknae',
    levelId: 'main',
    name: '막내 21박까지 붙듦',
    description: '장치는 A 와 같이 완벽하지만 막내가 16박에 교대하고 20·21박에 나감 → 마감 20박을 한 박 넘겨 막차를 놓침.',
    expect: 'fail',
    expectFailReasons: ['MISSED_BUS'],
    plan: planOf('main', VARIANTS.lateMaknae),
  },
  {
    id: 'main-umbrella',
    levelId: 'main',
    name: '광원 가리기',
    description:
      '맏이가 1박에 큰 우산을 1레일·3열(광원 바로 앞)에 펴고, 2박 막내·둘째, 4박 맏이가 서서 달려 나가려 함 — 셋 다 역할 소품을 쥔 채라 트랩 거부. ' +
      '스크린 전체가 검어져 매 박 전체 IoU≈0.22 로 +4, 부위 큐 전부 실패 → 26박 의심 100(SUSPICION). 우산도 장치 마스크에 들어가 ' +
      '어느 교대도 성립하지 않으므로 아무도 손을 떼지 못하고 막차를 놓침(MISSED_BUS).',
    expect: 'fail',
    expectFailReasons: ['SUSPICION', 'MISSED_BUS'],
    plan: planOf('main', VARIANTS.umbrella),
  },
  {
    id: 'main-wrong-phase',
    levelId: 'main',
    name: '잘못된 위상',
    description:
      'A 와 같되 턱 바퀴 위상을 1 로(한 칸 틀림). 집게가 7·11·15…박(턱 빈 박)에 하품 → 8박 교대 실패(장치 그림자 q1 IoU 0.13, ' +
      '안내 꼬리 "가동 중인 빨래집게(2레일·1열) — 바퀴 주기·위상·장치 자리 확인"). 7·11·15…107박 하품마다 잠금 전 걸쇠 유지 실패 ' +
      '(턱 제자리 q1 0.49 — 교대 실패로 역할 소품이 남아 섞임) +4, 12박부터 턱 필수 큐(q1 0.56) 실패 +4 누적 → 55박 의심 100(SUSPICION), 최종 의심 208. ' +
      '막내는 턱 역할 소품을 놓지 못해 11박 트랩 거부 → 통로에 남아 20박 막차를 놓치고, 통로가 막혀 둘째·맏이도 못 나감(MISSED_BUS). ' +
      '무대가 잠기지 않으므로 POST_EXIT_CUE 는 없다.',
    expect: 'fail',
    expectFailReasons: ['MISSED_BUS', 'SUSPICION'],
    plan: planOf('main', VARIANTS.wrongPhase),
  },
  {
    id: 'main-no-handover',
    levelId: 'main',
    name: '교대 없이 나가기',
    description:
      'A 에서 막내의 8박 교대만 뺌. 집게가 완벽히 하품해도 손을 떼는 순간(교대)이 없으면 막내는 턱 역할 소품을 쥔 채라 11박 트랩 거부 ' +
      '→ 통로에 남아 20박 막차를 놓침(R-5.8 원자적 교대). 둘째·맏이도 통로가 막혀 못 나감.',
    expect: 'fail',
    expectFailReasons: ['MISSED_BUS'],
    plan: planOf('main', VARIANTS.noHandover),
  },
  {
    id: 'main-frozen-jaw',
    levelId: 'main',
    name: '벌린 채 얼린 턱',
    description:
      '집게를 캠으로 한 번 벌린 뒤 바퀴를 세워 p=1(활짝)로 고정 — 활짝(q1)만 보면 맞는 "정답 모양만 맞는 장치". 턱 지정 자세 닫힘(q3) 창 IoU 0.58 로 ' +
      '4·8·12…박 턱 큐 실패 +4, 8박 교대 실패(장치 q3 IoU 0.14) → 막내가 손을 떼지 못해 트랩 거부, 막차를 놓치고 의심 100 넘김.',
    expect: 'fail',
    expectFailReasons: ['MISSED_BUS', 'SUSPICION'],
    plan: planOf('main', VARIANTS.frozenJaw),
  },
  {
    id: 'main-double-yawn',
    levelId: 'main',
    name: '엉뚱한 박의 하품',
    description:
      'A 와 같되 턱 바퀴를 주기 2·위상 0 으로 → 집게가 4의 배수 박(필수)뿐 아니라 짝수 박마다 하품. 필수 박 큐·교대는 모두 맞고 전체 IoU 도 0.93 이상(≥ 0.90)이지만, ' +
      '턱 빈 박마다 걸쇠 유지 실패 +4 — 6박은 q1 0.49(교대 전이라 역할 소품이 섞임), 10~42박은 0.14(잠금 전, +4 만). ' +
      '잠금(43박) 뒤 46·50·54…110박은 0.14 로 +4 와 POST_EXIT_CUE(R-7.4b), 94박 의심 100(SUSPICION). 최종 의심 116 = A 의 8 + 4 × 27박.',
    expect: 'fail',
    expectFailReasons: ['POST_EXIT_CUE', 'SUSPICION'],
    plan: planOf('main', VARIANTS.doubleYawn),
  },
  {
    id: 'main-early-double-yawn',
    levelId: 'main',
    name: '잠금 전 엉뚱한 하품(고침)',
    description:
      '턱 바퀴 주기 2 로 6·10·14·18·22박(턱 빈 박)에 하품하다 24박에 둘째가 주기 4 로 고침. 전체 IoU 0.93 이상(몸통에 묻힘)이지만 ' +
      '창 안 집게가 빈 박에 움직여 걸쇠 유지 검사(R-7.4b 확장) +4 × 5박 → 의심 28. 잠금 전이라 POST_EXIT_CUE 는 아님(통과).',
    expect: 'pass',
    plan: planOf('main', VARIANTS.earlyDoubleYawn),
  },
  {
    id: 'main-flap-wing',
    levelId: 'main',
    name: '날개 펄럭임 엄폐',
    description:
      '날개 바퀴 주기 2 로 매 박 펄럭이며 둘째가 날개 쉬는 24·25박에 나감 — 노출은 0.01 로 가려지지만 12~33박 날개 빈 박 12박마다 ' +
      '걸쇠 유지 IoU 0.00 → +4 × 12 = 의심 56(정상 날개로 같은 박에 나가면 노출 +10 한 번, 의심 18). 엄폐를 공짜로 얻지 못한다.',
    expect: 'pass',
    plan: planOf('main', VARIANTS.flapWing),
  },
  {
    id: 'main-no-latch',
    levelId: 'main',
    name: '인사 래치 미설치',
    description: 'A 에서 9박 인사 래치만 뺌. 모양·박자는 모두 맞지만 105박 커튼콜에 머리가 숙여지지 않아 인사 0회 → BOW.',
    expect: 'fail',
    expectFailReasons: ['BOW'],
    plan: planOf('main', VARIANTS.noLatch),
  },
  {
    id: 'main-run-straight',
    levelId: 'main',
    name: '바로 세우기(손떨림 1회)',
    description:
      '8박 교대 직후 9박(날개 쉼)에 막내가 서서 통로를 거쳐 트랩까지 달림. 돌출 위치: q1 통로 칸에서 머리·어깨가 ' +
      '목 가시와 등 가시 사이 몸통 윗선 위로 드러남(스크린 u 7.7–8.3, v 5.0–6.4, 노출 51%), q0 는 어깨 뒤(u 6.9–7.3) 14%. ' +
      '+10 한 번뿐이라 의심 18 로 통과.',
    expect: 'pass',
    plan: planOf('main', VARIANTS.runStraight),
  },
  {
    id: 'main-rest-walk',
    levelId: 'main',
    name: '날개 쉬는 박에 걷기',
    description:
      'A 와 같은 길을 12·13박(날개 쉼)에 걸음. 12박 q2·q3 통로 칸에서 머리·어깨 노출(u 7.65–8.35, v 5.0–5.85, 37%) +10, ' +
      '같은 길을 10·11박에 걸으면 노출 0.01 이하. 한 번이라 통과(의심 18).',
    expect: 'pass',
    plan: planOf('main', VARIANTS.restWalk),
  },
  {
    id: 'main-deadline-exact',
    levelId: 'main',
    name: '마감 박 정각 탑승',
    description: '막내 20박(20:55:30)·둘째 35박(20:56:15)·맏이 45박(20:56:45)에 정확히 트랩 통과 → 모두 탑승. 19·44박 쉬는 박 걷기 노출 +10 두 번(의심 28).',
    expect: 'pass',
    plan: planOf('main', VARIANTS.deadlineExact),
  },
  {
    id: 'main-late-dul',
    levelId: 'main',
    name: '둘째 한 박 늦음(36박)',
    description: '둘째가 35·36박에 나가 마감 35박을 한 박 넘김 → MISSED_BUS(35박에 기록).',
    expect: 'fail',
    expectFailReasons: ['MISSED_BUS'],
    plan: planOf('main', VARIANTS.lateDul),
  },
  {
    id: 'main-late-mat',
    levelId: 'main',
    name: '맏이 한 박 늦음(46박)',
    description: '맏이가 45·46박에 나가 마감 45박을 한 박 넘김 → MISSED_BUS(45박에 기록).',
    expect: 'fail',
    expectFailReasons: ['MISSED_BUS'],
    plan: planOf('main', VARIANTS.lateMat),
  },
];

/** 해법 id → 검증기 추가 관측 (verify.ts 가 SOLUTIONS 재생 뒤 함께 비교) */
export const SOLUTION_PROBES: Record<string, SolutionProbe> = {
  'main-A': {
    suspicionFinal: 8,
    handovers: [
      { beat: 8, roleId: 'jaw', ok: true },
      { beat: 19, roleId: 'tail', ok: true },
      { beat: 39, roleId: 'wing', ok: true },
    ],
    beats: [
      { beat: 10, exposure: false },
      { beat: 11, exposure: false },
      { beat: 42, exposure: false },
      { beat: 43, exposure: false },
    ],
  },
  'main-B': {
    suspicionFinal: 12,
    handovers: [
      { beat: 8, roleId: 'jaw', ok: true },
      { beat: 15, roleId: 'tail', ok: true },
      { beat: 31, roleId: 'wing', ok: true },
    ],
  },
  'reh1-A': { suspicionFinal: 0, handovers: [{ beat: 8, roleId: 'jaw', ok: true }] },
  'reh1-small-clamp': {
    handovers: [{ beat: 8, roleId: 'jaw', ok: false }],
    rejected: [{ beat: 9, actor: 'maknae', messageIncludes: BOUND_EXIT }],
  },
  'reh2-A': { suspicionFinal: 0, beats: [{ beat: 6, exposure: false }, { beat: 7, exposure: false }] },
  // D3: 곧바로 세우면 돌출(노출)과 의심 증가, 날개 아래 걷기는 가려짐. 한 번은 즉사하지 않음.
  'reh2-run': { suspicionFinal: 14, beats: [{ beat: 6, exposure: true, error: true, exposedActors: ['maknae'] }] },
  'reh2-rest-walk': { suspicionFinal: 10, beats: [{ beat: 4, exposure: true, error: false, exposedActors: ['maknae'] }] },
  'reh2-twice': {
    suspicionFinal: 20,
    beats: [
      { beat: 4, exposure: true, exposedActors: ['maknae'] },
      { beat: 5, exposure: true, exposedActors: ['maknae'] },
    ],
  },
  'main-umbrella': {
    rejected: [
      { beat: 2, actor: 'maknae', messageIncludes: BOUND_EXIT },
      { beat: 2, actor: 'dul', messageIncludes: BOUND_EXIT },
      { beat: 4, actor: 'mat', messageIncludes: BOUND_EXIT },
    ],
    beats: [
      { beat: 2, error: true, exposure: false },
      { beat: 60, error: true, exposure: false },
    ],
  },
  'main-wrong-phase': {
    suspicionFinal: 208,
    handovers: [{ beat: 8, roleId: 'jaw', ok: false }],
    rejected: [{ beat: 11, actor: 'maknae', messageIncludes: BOUND_EXIT }],
    beats: [
      { beat: 10, error: false },
      { beat: 11, error: true }, // 잠금 전 턱 걸쇠 유지(하품)만으로 +4
      { beat: 12, error: true }, // 턱 필수 큐
    ],
  },
  'main-no-handover': {
    suspicionFinal: 8,
    rejected: [{ beat: 11, actor: 'maknae', messageIncludes: BOUND_EXIT }],
  },
  'main-frozen-jaw': {
    handovers: [{ beat: 8, roleId: 'jaw', ok: false }],
    rejected: [{ beat: 11, actor: 'maknae', messageIncludes: BOUND_EXIT }],
    beats: [
      { beat: 4, error: true },
      { beat: 12, error: true },
    ],
  },
  'main-double-yawn': {
    suspicionFinal: 116,
    handovers: [{ beat: 8, roleId: 'jaw', ok: true }],
    beats: [
      { beat: 6, error: true },
      { beat: 9, error: false },
      { beat: 10, error: true },
      { beat: 46, error: true },
    ],
  },
  'main-early-double-yawn': {
    suspicionFinal: 28,
    beats: [
      { beat: 6, error: true },
      { beat: 22, error: true },
      { beat: 26, error: false },
    ],
  },
  'main-flap-wing': {
    suspicionFinal: 56,
    beats: [
      { beat: 12, error: true },
      { beat: 14, error: false },
      { beat: 24, error: true, exposure: false },
      { beat: 36, error: false },
    ],
  },
  'main-run-straight': { suspicionFinal: 18, beats: [{ beat: 9, exposure: true, exposedActors: ['maknae'] }] },
  'main-rest-walk': { suspicionFinal: 18, beats: [{ beat: 12, exposure: true, exposedActors: ['maknae'] }] },
  'main-deadline-exact': {
    suspicionFinal: 28,
    beats: [
      { beat: 19, exposure: true, exposedActors: ['maknae'] },
      { beat: 44, exposure: true, exposedActors: ['mat'] },
    ],
  },
};
