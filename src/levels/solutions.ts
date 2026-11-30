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
};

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
    plan: planOf('main', MAIN_B_ITEMS),
  },
  {
    id: 'reh1-A',
    levelId: 'rehearsal1',
    name: '집게 옮겨 교대',
    description: '1박 집게를 3레일→2레일(조명 쪽)로 옮김, 2박 못, 3박 위상 0, 4박 자동 하품, 5박 가동, 8박 교대, 9박 자리 옆 트랩으로 퇴장.',
    expect: 'pass',
    plan: planOf('rehearsal1', REH1_A_ITEMS),
  },
  {
    id: 'reh1-small-clamp',
    levelId: 'rehearsal1',
    name: '집게를 안 옮김(대조)',
    description: '집게를 3레일에 둔 채 연결·가동 → 그림자가 작아 8박 교대 실패, 막내가 턱을 쥔 채 나가 마지막 퇴장 뒤 턱 큐 실패.',
    expect: 'fail',
    expectFailReasons: ['POST_EXIT_CUE'],
    plan: planOf('rehearsal1', REH1_A_ITEMS.filter(([b]) => b !== 1)),
  },
  {
    id: 'reh2-A',
    levelId: 'rehearsal2',
    name: '날개 아래로 걷기',
    description: '6박(날개 올림)에 통로로, 7박(날개 내림)에 트랩으로 걸어 나감 — 노출 0.',
    expect: 'pass',
    plan: planOf('rehearsal2', REH2_A_ITEMS),
  },
  {
    id: 'reh2-run',
    levelId: 'rehearsal2',
    name: '서서 달리기(대조)',
    description: '6박에 통로를 거쳐 트랩까지 서서 달림 — q1(통로 칸, 날개 반쯤)에서 머리·어깨가 날개 위로 드러나 노출 +10 → 의심 10 = 한도.',
    expect: 'fail',
    expectFailReasons: ['SUSPICION'],
    plan: planOf('rehearsal2', [[6, 'maknae', runOut]]),
  },
  {
    id: 'reh2-rest-walk',
    levelId: 'rehearsal2',
    name: '날개 쉬는 박에 걷기(대조)',
    description: '4·5박(날개 쉼)에 같은 길을 걸음 — 통로 칸에서 머리·어깨 노출 +10 → 실패.',
    expect: 'fail',
    expectFailReasons: ['SUSPICION'],
    plan: planOf('rehearsal2', [
      [4, 'maknae', walk(CELLS.pass)],
      [5, 'maknae', walkOut],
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
      '맏이가 1박에 큰 우산을 1레일·3열(광원 바로 앞)에 펴고, 2박 막내·둘째, 4박 맏이가 서서 달려 나감. 노출은 없지만 스크린 전체가 검어져 ' +
      '매 박 전체 IoU≈0.22 로 +4, 부위 큐 전부 실패 → 4박 잠금 뒤 POST_EXIT_CUE, 26박 의심 100.',
    expect: 'fail',
    expectFailReasons: ['SUSPICION', 'POST_EXIT_CUE'],
    plan: planOf('main', VARIANTS.umbrella),
  },
  {
    id: 'main-wrong-phase',
    levelId: 'main',
    name: '잘못된 위상',
    description:
      'A 와 같되 턱 바퀴 위상을 1 로(한 칸 틀림). 집게가 7·11·15…박에 하품 → 8박 교대 실패(장치 IoU 0.14), 막내는 턱을 쥔 채 나감. ' +
      '12박부터 턱 큐 실패(창 IoU 0.57) +4 누적, 43박 잠금 뒤 POST_EXIT_CUE.',
    expect: 'fail',
    expectFailReasons: ['POST_EXIT_CUE'],
    plan: planOf('main', VARIANTS.wrongPhase),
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
