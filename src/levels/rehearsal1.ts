/**
 * 리허설 1 '턱 리허설' — 막내 혼자 턱(하품)을 빨래집게에 넘기고 나간다.
 *
 * 배울 것: (1) 같은 열에서 레일을 조명 쪽으로 옮기면 그림자가 커진다(집게: 3레일 → 2레일),
 * (2) 빈 박에 못 고정·위상 조정, (3) 필수 박에는 손이 연기에 묶인다(4박 자동 하품),
 * (4) 가동 → 필수 박에 겹쳐 교대 → 손 떼고 퇴장.
 * 리허설 무대는 트랩이 막내 자리 바로 옆에도 열려 있어 엄폐 걱정 없이 나갈 수 있다(엄폐는 리허설 2).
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
} from './stage';

export function makeRehearsal1(): LevelData {
  return baseLevel({
    id: 'rehearsal1',
    title: '턱 리허설',
    subtitle: '하품을 빨래집게에 넘기기',
    kind: 'rehearsal',
    order: 1,
    totalBeats: 22,
    busBeat: null,
    suspicionLimit: 100,
    exits: [trapExit([CELLS.maknaePost, CELLS.pass])],
    setPieces: [bodySet(), headSet(), tailSet()],
    parts: [bodyPart(), tailFixedPart(), headPart(false), jawPart()],
    roles: [{ ...ROLES.jaw }],
    actors: [
      {
        id: 'maknae',
        name: '막내',
        roleId: 'jaw',
        start: CELLS.maknaePost,
        afterExit: { label: '분장실로 돌아가 다음 리허설 준비', seconds: 12 },
        deadlineBeat: 16,
        workbench: ['jawNail'],
        silhouettes: SILHOUETTES,
        color: '#e07a5f',
        glyph: '막',
      },
    ],
    tools: [TOOLS.clamp(), TOOLS.jawNail()],
    wheels: [{ id: 'jawWheel', name: '턱 바퀴', cell: CELLS.jawWheel, period: 4, phase: 2, allowedPeriods: [2, 4], running: false }],
    cues: [],
    // 빨래집게는 3레일(스크린 쪽)에 걸려 있어 그림자가 턱보다 작다 → 조명 쪽 2레일로 옮겨야 맞는다
    preinstalled: [{ toolId: 'clamp', cell: CELLS.jawCanon, fixed: false }],
    preinstalledSignals: [],
    bow: null,
    briefing: [
      '막내는 용의 아래턱을 손으로 들고 4박마다 하품(●)을 한다. 손을 빼려면 빨래집게가 대신 하품해야 한다.',
      '집게를 조명 쪽으로 옮겨 턱만큼 키우고, 빈 박(○)에 못·위상을 맞춘 뒤 바퀴를 돌려라.',
      '필수 박에 "교대"를 걸면 막내와 집게가 함께 하품하고 박 끝에 손을 뗀다(턱을 쥔 채로는 못 나간다). 16박까지 트랩으로 나가면 성공.',
    ],
    tutorial: [
      {
        id: 'r1-panels',
        text: '위는 관객 스크린(그림자), 가운데는 무대 뒤 도면(위에서 본 무대), 아래는 박자 타임라인이에요. 계획하는 동안 시간은 멈춰 있어요.',
        focus: 'screen',
        until: { kind: 'tap' },
      },
      {
        id: 'r1-shift',
        text: '무대 뒤 3레일의 빨래집게(집)는 그림자가 턱보다 작아요. 집게를 탭한 뒤 조명 쪽 2레일의 파란 칸을 탭하세요(끌어 놓아도 돼요). 스크린에 커질 그림자가 미리 보여요.',
        focus: 'backstage',
        until: { kind: 'planned', actionType: 'shift', cell: CELLS.clampRight }, // 정답: 조명 쪽 2레일·1열
      },
      {
        id: 'r1-beat1',
        text: '1박은 빈 박(○) — 손이 자유로운 박이에요. 아래 ‘▶ 한 박’ 버튼(키보드 N)을 눌러 1박을 진행하고, 스크린에서 커진 집게 그림자를 보세요.',
        focus: 'controls',
        until: { kind: 'beat', beat: 1 },
      },
      {
        id: 'r1-attach',
        text: '2박: 막내를 고른 채 ‘설치’를 누르면 작업대의 못이 골라져요. 무대 뒤 턱 바퀴(또는 집게)를 탭해 못으로 둘을 이으세요. 바퀴가 멈춰 있으면 연결선도 움직이지 않아요.',
        focus: 'workbench',
        until: { kind: 'planned', actionType: 'attach' },
      },
      {
        id: 'r1-tune',
        text: '3박: 턱 바퀴의 위상이 틀려 있어요. 무대 뒤 턱 바퀴(바퀴살 원)를 탭하고 ‘주기 4 · 위상 0’을 고르면 4의 배수 박마다 못이 집게를 튕겨요.',
        focus: 'backstage',
        until: { kind: 'planned', actionType: 'tune' },
      },
      {
        id: 'r1-beat4',
        text: '타임라인 4박(●)은 턱 필수 박 — 손이 연기에 묶여 다른 일을 못 해요. 예약 없이 두면 막내가 자리에서 직접 하품해요. ‘▶ 한 박’으로 4박까지 진행하세요.',
        focus: 'timeline',
        until: { kind: 'beat', beat: 4 },
      },
      {
        id: 'r1-handover',
        text: '남은 순서 — 5박: 조정 → 턱 바퀴 ‘가동’. 8박(●): 수동 연기 → ‘교대’(집게와 함께 하품하고 손 떼기). 9박: 이동 → 트랩. 막내 마감은 16박. 다 예약했으면 ‘시작’을 누르고 ‘재생’!',
        focus: 'timeline',
        until: { kind: 'tap' },
      },
    ],
  });
}

export const REHEARSAL1: LevelData = makeRehearsal1();
