/**
 * 종합 무대 — 《용은 8시 57분 막차를 탄다》 (RULES R-10·R-11)
 *
 * 20:54:30 시작, 박 3초, 110박(21:00:00), 50박(20:57:00) 막차. 의심 한도 100.
 * 막내·턱(마감 20박), 둘째·꼬리(35박), 맏이·날개(45박).
 * 머리는 사전 배치 고정 경첩(bow2)이 맡고, 맏이가 인사 래치를 '커튼콜 큐'(105박)에 걸어야 인사한다.
 */
import type { LevelData } from '../core/types';
import {
  CELLS,
  ROLES,
  SILHOUETTES,
  TOOLS,
  baseLevel,
  bodyPart,
  bodySet,
  headPart,
  jawPart,
  tailPart,
  trapExit,
  wingPart,
} from './stage';

export function makeMainLevel(): LevelData {
  return baseLevel({
    id: 'main',
    title: '종합 무대',
    subtitle: '세 배우, 한 대의 막차',
    kind: 'main',
    order: 3,
    totalBeats: 110,
    busBeat: 50,
    suspicionLimit: 100,
    exits: [trapExit([CELLS.pass])],
    setPieces: [bodySet()],
    parts: [bodyPart(), headPart(true), jawPart(), tailPart(), wingPart()],
    roles: [{ ...ROLES.jaw }, { ...ROLES.tail }, { ...ROLES.wing }],
    actors: [
      {
        id: 'maknae',
        name: '막내',
        roleId: 'jaw',
        start: CELLS.maknaePost,
        afterExit: { label: '의상 반납 후 승강장 이동', seconds: 90 },
        deadlineBeat: 20,
        workbench: ['clamp', 'jawNail', 'jawFan', 'jawCam'],
        silhouettes: SILHOUETTES,
        color: '#e07a5f',
        glyph: '막',
      },
      {
        id: 'dul',
        name: '둘째',
        roleId: 'tail',
        start: CELLS.dulPost,
        afterExit: { label: '소품 반납 후 이동', seconds: 45 },
        deadlineBeat: 35,
        workbench: ['tailArm', 'tailNail', 'tailFan', 'tailCam'],
        silhouettes: SILHOUETTES,
        color: '#5fa8d3',
        glyph: '둘',
      },
      {
        id: 'mat',
        name: '맏이',
        roleId: 'wing',
        start: CELLS.matPost,
        afterExit: { label: '열쇠를 맡기고 이동', seconds: 15 },
        deadlineBeat: 45,
        workbench: ['wingArm', 'wingNail', 'wingFan', 'wingCam', 'bowLatch', 'umbrella'],
        silhouettes: SILHOUETTES,
        color: '#81b29a',
        glyph: '맏',
      },
    ],
    tools: [
      TOOLS.headHinge(),
      TOOLS.clamp(),
      TOOLS.jawNail(),
      TOOLS.jawFan(),
      TOOLS.jawCam(),
      TOOLS.tailArm(),
      TOOLS.tailNail(),
      TOOLS.tailFan(),
      TOOLS.tailCam(),
      TOOLS.wingArm(),
      TOOLS.wingNail(),
      TOOLS.wingFan(),
      TOOLS.wingCam(),
      TOOLS.latch(),
      TOOLS.umbrella(),
    ],
    wheels: [
      { id: 'jawWheel', name: '턱 바퀴', cell: CELLS.jawWheel, period: 4, phase: 2, allowedPeriods: [2, 4], running: false },
      { id: 'tailWheel', name: '꼬리 바퀴', cell: CELLS.tailWheel, period: 4, phase: 1, allowedPeriods: [2, 4], running: false },
      { id: 'wingWheel', name: '날개 바퀴', cell: CELLS.wingWheel, period: 4, phase: 0, allowedPeriods: [2, 4], running: false },
    ],
    cues: [{ id: 'curtainCue', name: '커튼콜 큐', cell: CELLS.cue, beats: [105] }],
    preinstalled: [{ toolId: 'headHinge', cell: CELLS.headHinge, fixed: true }],
    preinstalledSignals: [],
    bow: { partId: 'head', cueBeat: 105, windowStart: 103, windowEnd: 110, threshold: 0.85 },
    briefing: [
      '오늘 밤 막차는 50박(20:57:00) 한 대뿐. 세 배우 모두 자기 마감 박까지 트랩으로 빠져나가야 탄다.',
      '각자 맡은 부위를 장치에 넘기고(필수 박 ●에 ‘교대’ — 역할을 쥔 채로는 트랩으로 못 나간다), 날개가 올라가는 박에 통로를 지나 숨어 나간다.',
      '마지막 배우가 나간 뒤에도 장치만으로 공연이 이어져야 하고, 103~110박에 용이 꼭 한 번 인사해야 한다.',
    ],
  });
}

export const MAIN_LEVEL: LevelData = makeMainLevel();
