/**
 * 리허설 2 '엄폐 퇴장' — 날개 그림자에 숨어 나가기.
 *
 * 턱은 이미 집게·못·가동 중인 바퀴가 맡고 있다. 막내는 역할 없이 자유롭고, 맏이는 날개를 손으로 연기한다(마감 없음).
 * 트랩은 날개 뒤 통로 칸에서만 내려갈 수 있다. 통로에서는 걷는 실루엣의 머리·어깨가 몸통 위로 튀어나오는데,
 * 날개가 올라가는 박(n≡2: 올림, n≡3: 내림)에만 날개 그림자가 덮어 준다.
 * 의심 한도 20 — 실수 한 번(노출 +10, 서서 달리기 +14)은 견디지만 두 번 들키면 실패(R-7.5: 실수 한 번으로는 실패하지 않는다).
 * 서서 달리면 날개 아래서도 머리가 드러나고, 날개 쉬는 박에 걸으면 통로 칸에서 머리·어깨가 드러난다 — 둘 다 돌출 위치와 의심이 기록된다.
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
  headSet,
  jawPart,
  tailFixedPart,
  tailSet,
  trapExit,
  wingPart,
} from './stage';

export function makeRehearsal2(): LevelData {
  return baseLevel({
    id: 'rehearsal2',
    title: '엄폐 퇴장',
    subtitle: '날개 그림자에 숨어 나가기',
    kind: 'rehearsal',
    order: 2,
    totalBeats: 16,
    busBeat: null,
    suspicionLimit: 20, // R-7.5: 실수 한 번(+4·+10, 서서 달리기 한 번 +14)은 허용, 두 번 들키면(20) 실패
    exits: [trapExit([CELLS.pass])],
    setPieces: [bodySet(), headSet(), tailSet()],
    parts: [bodyPart(), tailFixedPart(), headPart(false), jawPart(), wingPart()],
    roles: [{ ...ROLES.jaw }, { ...ROLES.wing }],
    actors: [
      {
        id: 'maknae',
        name: '막내',
        roleId: null,
        start: CELLS.maknaePost,
        afterExit: { label: '분장실로 돌아가기', seconds: 12 },
        deadlineBeat: 12,
        workbench: [],
        silhouettes: SILHOUETTES,
        color: '#e07a5f',
        glyph: '막',
      },
      {
        id: 'mat',
        name: '맏이',
        roleId: 'wing',
        start: CELLS.matPost,
        afterExit: null,
        deadlineBeat: null,
        workbench: [],
        silhouettes: SILHOUETTES,
        color: '#81b29a',
        glyph: '맏',
      },
    ],
    tools: [TOOLS.clamp(), TOOLS.jawNail()],
    wheels: [{ id: 'jawWheel', name: '턱 바퀴', cell: CELLS.jawWheel, period: 4, phase: 0, allowedPeriods: [2, 4], running: true }],
    cues: [],
    preinstalled: [{ toolId: 'clamp', cell: CELLS.clampRight, fixed: false }],
    preinstalledSignals: [{ toolId: 'jawNail', sourceId: 'jawWheel', actuatorId: 'clamp' }],
    bow: null,
    briefing: [
      '턱은 집게가 맡았다. 막내는 12박까지 트랩으로 나가야 한다 — 트랩은 날개 뒤 통로 칸에서만 내려간다.',
      '통로에 서면 머리·어깨가 몸통 위로 드러난다. 맏이의 날개가 올라가는 박(●, 4박 중 2·3번째)에 걸으면 날개 그림자가 가려 준다. 들어가는 길도 중요하다: 막내 자리(3레일·2열)에서 곧장 대각선으로 통로(2레일·3열)에 들어가라 — 1레일 쪽이나 통로 바로 뒤(3레일·3열)를 거쳐 들어가면 날개 아래서도 드러난다.',
      '실수 한 번(노출 +10)은 넘어가지만 두 번 들키면 의심 20으로 실패. 서서 달리면 날개 아래서도 머리가 드러난다 — 타임라인에서 맏이 줄의 ● 박을 보고 걸어라.',
    ],
  });
}

export const REHEARSAL2: LevelData = makeRehearsal2();
