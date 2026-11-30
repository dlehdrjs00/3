/**
 * 엔진 단위 테스트 전용 소형 레벨 (실제 레벨은 콘텐츠 담당 src/levels/*).
 *
 * 종합 무대 구조의 축소판: 배우 3(턱·꼬리·날개), 부위 5(몸통·머리·턱·꼬리·날개),
 * 바퀴 3·기계식 큐 1·인사 래치·머리 경첩(고정물).
 *
 * 기하(스크린 320×180 = 마스크 해상도, 1단위 = 1픽셀):
 *  - 광원 (160,90), 스크린 z=100, 레일 z = 40/50/80 → 배율 2.5 / 2 / 1.25.
 *  - 정본 배치 = 역할 소품이므로 0박 IoU = 1. 웅크린(idle) 배우는 목표 안에 숨는다.
 *  - 장치 도구 모양 = 부위 모양 × 0.8 → 1레일(조명 쪽, ×2.5) 에 두면 2레일(×2) 부위와 같은 크기.
 *    ("집게를 조명 쪽으로 옮기면 턱 그림자가 커진다")
 *  - 닫힌 턱은 머리 안에 숨는다(필수 박 전 설치한 닫힌 집게가 돌출하지 않음).
 *
 * 기준 해법 MINI_PLAN (R-11 축소판):
 *  가(턱): 1 집게 설치, 2 못 고정, 3 위상 조정, 4 자동 하품, 5 가동, 8 교대, 9~12 날개 뒤로 퇴장.
 *  나(꼬리): 2 회전팔 설치, 4 못 고정, 8 가동, 9 교대, 10·13·14 퇴장.
 *  다(날개): 1 우산 설치, 4 쌍못 고정, 5 가동, 8 인사 래치, 10 교대, 15·16 퇴장.
 *  36박 기계식 큐 → 래치 → 머리 경첩 bow2 → 36~37박 인사.
 */
import type { Action, LevelData, Plan, Polygon, RigidShape } from '../../src/core/types';

function scale(poly: Polygon, k: number): Polygon {
  return poly.map((p) => ({ x: p.x * k, y: p.y * k }));
}

const BODY: Polygon = [
  { x: -72, y: 0 },
  { x: -56, y: -24 },
  { x: 56, y: -24 },
  { x: 72, y: 0 },
  { x: 56, y: 24 },
  { x: -56, y: 24 },
];
const HEAD: Polygon = [
  { x: -8, y: -16 },
  { x: 48, y: -16 },
  { x: 56, y: 0 },
  { x: 40, y: 16 },
  { x: -8, y: 16 },
];
const JAW: Polygon = [
  { x: 0, y: 2 },
  { x: 18, y: 2 },
  { x: 17, y: -3 },
  { x: 0, y: -3 },
];
const TAIL: Polygon = [
  { x: 5, y: 4 },
  { x: -20, y: 5 },
  { x: -27.5, y: 0 },
  { x: -20, y: -4 },
  { x: 5, y: -3 },
];
const WING: Polygon = [
  { x: -15, y: -1 },
  { x: 15, y: -1 },
  { x: 7.5, y: 22.5 },
  { x: -10, y: 20 },
];

const bodyShape: RigidShape = { polygon: BODY, angle0: 0, angle1: 0 };
const headShape: RigidShape = { polygon: HEAD, angle0: 0, angle1: -20 };
const jawShape: RigidShape = { polygon: JAW, angle0: 0, angle1: -40 };
const tailShape: RigidShape = { polygon: TAIL, angle0: 0, angle1: -25 };
const wingShape: RigidShape = { polygon: WING, angle0: 0, angle1: 40 };

const SIL = {
  idle: [
    { x: -4, y: -4 },
    { x: 4, y: -4 },
    { x: 4, y: 4 },
    { x: -4, y: 4 },
  ],
  walk: [
    { x: -4, y: -3 },
    { x: 4, y: -3 },
    { x: 4, y: 11 },
    { x: -4, y: 11 },
  ],
  run: [
    { x: -3, y: -3 },
    { x: 3, y: -3 },
    { x: 3, y: 15 },
    { x: -3, y: 15 },
  ],
};

export function makeMiniLevel(): LevelData {
  return {
    id: 'mini',
    title: '테스트 소무대',
    kind: 'main',
    order: 99,
    clock: { startSec: 20 * 3600 + 54 * 60 + 30, beatSec: 3 },
    totalBeats: 40,
    busBeat: 30,
    suspicionLimit: 100,
    light: { x: 160, y: 90 },
    screen: { z: 100, width: 320, height: 180 },
    rails: [
      { id: 'r0', name: '1레일(조명 쪽)', z: 40 },
      { id: 'r1', name: '2레일', z: 50 },
      { id: 'r2', name: '3레일(스크린 쪽)', z: 80 },
    ],
    columns: [
      { id: 'c0', u: 90, v: 75 },
      { id: 'c1', u: 120, v: 80 },
      { id: 'c2', u: 150, v: 80 },
      { id: 'c3', u: 170, v: 100 },
      { id: 'c4', u: 230, v: 95 },
      { id: 'c5', u: 250, v: 85 },
    ],
    blocked: [{ r: 0, c: 2 }],
    exits: [{ id: 'exit', name: '출구', from: [{ r: 2, c: 2 }], pos: { x: 184, y: 82, z: 80 } }],
    setPieces: [{ id: 'body', name: '몸통 판', cell: { r: 2, c: 2 }, shape: bodyShape }],
    parts: [
      { id: 'body', name: '몸통', cell: { r: 2, c: 2 }, shape: bodyShape, restP: 0, window: null, motion: { kind: 'static' } },
      {
        id: 'head',
        name: '머리',
        cell: { r: 2, c: 4 },
        shape: headShape,
        restP: 0,
        window: { u0: 215, v0: 45, u1: 320, v1: 135 },
        motion: { kind: 'bow' },
      },
      {
        id: 'jaw',
        name: '턱',
        cell: { r: 1, c: 5 },
        shape: jawShape,
        restP: 0,
        window: { u0: 240, v0: 40, u1: 300, v1: 80 },
        motion: { kind: 'role', roleId: 'jaw' },
      },
      {
        id: 'tail',
        name: '꼬리',
        cell: { r: 1, c: 0 },
        shape: tailShape,
        restP: 0,
        window: { u0: 20, v0: 50, u1: 100, v1: 120 },
        motion: { kind: 'role', roleId: 'tail' },
      },
      {
        id: 'wing',
        name: '날개',
        cell: { r: 1, c: 3 },
        shape: wingShape,
        restP: 0,
        window: { u0: 125, v0: 100, u1: 215, v1: 165 },
        motion: { kind: 'role', roleId: 'wing' },
      },
    ],
    roles: [
      {
        id: 'jaw',
        name: '턱',
        partId: 'jaw',
        required: { period: 4, residues: [0] },
        gesture: 'snap',
        designatedSubposes: [1],
        post: { r: 1, c: 5 },
      },
      {
        id: 'tail',
        name: '꼬리',
        partId: 'tail',
        required: { period: 2, residues: [1] },
        gesture: 'toggle',
        designatedSubposes: [3],
        post: { r: 1, c: 0 },
      },
      {
        id: 'wing',
        name: '날개',
        partId: 'wing',
        required: { period: 4, residues: [2, 3] },
        gesture: 'toggle',
        designatedSubposes: [3],
        post: { r: 1, c: 3 },
      },
    ],
    actors: [
      {
        id: 'a',
        name: '가',
        roleId: 'jaw',
        start: { r: 1, c: 5 },
        afterExit: { label: '의상 반납', seconds: 48 },
        deadlineBeat: 14,
        workbench: ['clamp', 'nail'],
        silhouettes: SIL,
        color: '#c0392b',
        glyph: '가',
      },
      {
        id: 'b',
        name: '나',
        roleId: 'tail',
        start: { r: 1, c: 0 },
        afterExit: { label: '소품 반납', seconds: 18 },
        deadlineBeat: 24,
        workbench: ['pivot', 'nail2'],
        silhouettes: SIL,
        color: '#2471a3',
        glyph: '나',
      },
      {
        id: 'c',
        name: '다',
        roleId: 'wing',
        start: { r: 1, c: 3 },
        afterExit: { label: '열쇠', seconds: 0 },
        deadlineBeat: 30,
        workbench: ['umbrella', 'dnail', 'latch'],
        silhouettes: SIL,
        color: '#1e8449',
        glyph: '다',
      },
    ],
    tools: [
      {
        id: 'clamp',
        type: 'actuator',
        name: '집게',
        kind: 'clamp',
        shape: { polygon: scale(JAW, 0.8), angle0: 0, angle1: -40 },
        restP: 0,
        nailGesture: 'snap',
      },
      { id: 'nail', type: 'nail', name: '못', pins: [0] },
      {
        id: 'pivot',
        type: 'actuator',
        name: '회전팔',
        kind: 'pivot',
        shape: { polygon: scale(TAIL, 0.8), angle0: 0, angle1: -25 },
        restP: 0,
        nailGesture: 'toggle',
      },
      { id: 'nail2', type: 'nail', name: '꼬리 못', pins: [1] },
      {
        id: 'umbrella',
        type: 'actuator',
        name: '우산',
        kind: 'umbrella',
        shape: { polygon: scale(WING, 0.8), angle0: 0, angle1: 40 },
        restP: 0,
        nailGesture: 'toggle',
      },
      { id: 'dnail', type: 'nail', name: '쌍못', pins: [2, 3] },
      { id: 'latch', type: 'latch', name: '인사 래치' },
      {
        id: 'hinge',
        type: 'actuator',
        name: '머리 경첩',
        kind: 'hinge',
        shape: headShape,
        restP: 0,
        nailGesture: 'bow2',
      },
      {
        id: 'fan',
        type: 'actuator',
        name: '부채',
        kind: 'fan',
        shape: { polygon: scale(JAW, 0.8), angle0: 0, angle1: -40 },
        restP: 0,
        nailGesture: 'snap',
      },
      {
        id: 'cam',
        type: 'cam',
        name: '하품 캠',
        period: 4,
        profile: [
          [0.5, 1, 0.5, 0],
          [0, 0, 0, 0],
          [0, 0, 0, 0],
          [0, 0, 0, 0],
        ],
      },
    ],
    wheels: [
      { id: 'w1', name: '턱 바퀴', cell: { r: 0, c: 4 }, period: 4, phase: 1, allowedPeriods: [2, 4], running: false },
      { id: 'w2', name: '꼬리 바퀴', cell: { r: 0, c: 1 }, period: 2, phase: 0, allowedPeriods: [2, 4], running: false },
      { id: 'w3', name: '날개 바퀴', cell: { r: 0, c: 2 }, period: 4, phase: 0, allowedPeriods: [4], running: false },
    ],
    cues: [{ id: 'cue', name: '기계식 큐', cell: { r: 1, c: 4 }, beats: [36] }],
    preinstalled: [{ toolId: 'hinge', cell: { r: 2, c: 4 }, fixed: true }],
    preinstalledSignals: [],
    bow: { partId: 'head', cueBeat: 36, windowStart: 35, windowEnd: 40, threshold: 0.85 },
    briefing: ['테스트용 소무대'],
  };
}

/** 'fan'·'cam' 은 작업대에 없는 예비 도구(해법 B 대조용 레벨 변형에서 작업대에 넣는다) */
export function makeMiniLevelB(): LevelData {
  const lv = makeMiniLevel();
  lv.id = 'mini';
  lv.actors[0]!.workbench = ['fan', 'cam'];
  return lv;
}

type Item = [number, string, Action];

export const MINI_ITEMS: Item[] = [
  // 가(턱)
  [1, 'a', { type: 'install', tool: 'clamp', cell: { r: 0, c: 5 } }],
  [2, 'a', { type: 'attach', tool: 'nail', source: 'w1', actuator: 'clamp' }],
  [3, 'a', { type: 'tune', wheel: 'w1', period: 4, phase: 0 }],
  [5, 'a', { type: 'start', wheel: 'w1' }],
  [8, 'a', { type: 'handover' }],
  [9, 'a', { type: 'move', path: [{ r: 2, c: 4 }], gait: 'walk' }],
  [10, 'a', { type: 'move', path: [{ r: 2, c: 3 }], gait: 'walk' }],
  [11, 'a', { type: 'move', path: [{ r: 2, c: 2 }], gait: 'walk' }],
  [12, 'a', { type: 'move', path: [{ exit: 'exit' }], gait: 'walk' }],
  // 나(꼬리)
  [2, 'b', { type: 'install', tool: 'pivot', cell: { r: 0, c: 0 } }],
  [4, 'b', { type: 'attach', tool: 'nail2', source: 'w2', actuator: 'pivot' }],
  [8, 'b', { type: 'start', wheel: 'w2' }],
  [9, 'b', { type: 'handover' }],
  [10, 'b', { type: 'move', path: [{ r: 2, c: 1 }], gait: 'walk' }],
  [13, 'b', { type: 'move', path: [{ r: 2, c: 2 }], gait: 'walk' }],
  [14, 'b', { type: 'move', path: [{ exit: 'exit' }], gait: 'walk' }],
  // 다(날개)
  [1, 'c', { type: 'install', tool: 'umbrella', cell: { r: 0, c: 3 } }],
  [4, 'c', { type: 'attach', tool: 'dnail', source: 'w3', actuator: 'umbrella' }],
  [5, 'c', { type: 'start', wheel: 'w3' }],
  [8, 'c', { type: 'attach', tool: 'latch', source: 'cue', actuator: 'hinge' }],
  [10, 'c', { type: 'handover' }],
  [15, 'c', { type: 'move', path: [{ r: 2, c: 2 }], gait: 'walk' }],
  [16, 'c', { type: 'move', path: [{ exit: 'exit' }], gait: 'walk' }],
];

export function miniPlan(items: Item[] = MINI_ITEMS): Plan {
  return {
    levelId: 'mini',
    entries: items.map(([beat, actor, action]) => ({ beat, actor, action })),
  };
}

/** 항목 교체·삭제 도우미 */
export function editItems(
  items: Item[],
  remove: Array<[number, string]>,
  add: Item[] = [],
): Item[] {
  const keep = items.filter(([b, a]) => !remove.some(([rb, ra]) => rb === b && ra === a));
  return [...keep, ...add];
}
