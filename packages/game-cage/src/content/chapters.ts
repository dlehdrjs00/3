import type { ChapterDef, ChapterId } from '../contract.ts';
import { tileSet } from './labels.ts';

/**
 * 칸 그래프 — 인물·방해물·고정 자원·대상 시설.
 * 각 기능은 지정한 인접 칸 또는 연결된 시설에만 적용된다(거리 규칙은 functions.ts).
 *
 * 시설 태그(features) 의미 — 엔진이 해석한다
 *  mine   : furnace(불씨 자원), dark_pocket(표식 없는 어둠), mark(갈림길 표식), platform:<tri|cir|sq>
 *  belfry : frame(종틀·추, 걸쇠와 연결), sunbeam(햇빛), slit(관측 틈, 걸쇠 번호 새김), levers(레버 벽 = 관문)
 *  garden : well(우물물 자원), dry_bed, buoy(부표, 물 2 필요), filter_gate(막힌 거름판), signal_posts(신호대 = 관문)
 *  공통   : person:<id> — 인물. 지도에 보이기만 한다. 사람은 기능의 대상이 될 수 없으므로 엔진 판정(hasFeature)·
 *           기능 대상·작용 어디에도 쓰지 않는다. 시설 태그 뒤에 둔다(칸 대표 기호를 바꾸지 않게). 라벨은 PERSON_LABELS.
 */
export const CHAPTERS: Record<ChapterId, ChapterDef> = {
  mine: {
    id: 'mine',
    index: 0,
    gateId: 'gate.mine',
    title: '1장 · 갱도',
    place: '갱도',
    timeOfDay: '땅속의 밤',
    intro: {
      past:
        '등잔 하나와 빗장 있는 속 빈 새장 하나를 들고 갱도에 들어왔다. 새장이라고 부르지만, 무엇에 쓰던 물건인지는 아무도 모른다 — 쓰임은 미래의 설명이 정한다. 첫 1분 — 심지를 새장 안쪽이든 바깥이든 문질러 흔적을 남기고, 발굴 받침대에 올려 두자. 미래의 누군가가 그것을 파낼 것이다.',
      future:
        '차가운 발굴대 위로 이름 모를 쇠살 물건이 올라오기를 기다린다. 올라오면 돌려 보며 부위·재질·출토 맥락을 조사하고, 이것이 무엇이었는지 과거형 문장으로 설명하라. 설명이 기능을 부여한다.',
    },
    start: 'entrance',
    newArtifacts: ['cage'],
    traceActions: [
      {
        id: 'rubWickInner',
        label: '등잔 심지를 새장 안쪽에 문지르기',
        artifact: 'cage',
        produces: 'soot@inner',
        partId: 'inner',
        traceLabel: '안쪽 살과 바닥에 번진 검은 그을음 — 심지로 문지른 결',
      },
      {
        id: 'rubWickOuter',
        label: '등잔 심지를 새장 바깥에 문지르기',
        artifact: 'cage',
        produces: 'soot@outer',
        partId: 'outer',
        traceLabel: '바깥 살에 묻은 그을음 줄 — 안쪽은 깨끗하다',
      },
    ],
    tiles: tileSet(['cage']),
    nodes: [
      {
        id: 'entrance',
        name: '갱도 입구',
        x: 10,
        y: 50,
        neighbors: ['furnace', 'tunnel'],
        lighting: 'lamp',
        features: ['person:partner'],
        description: '등잔 불빛이 닿는 마지막 자리. 안쪽으로 갈수록 어둡다.',
      },
      {
        id: 'furnace',
        name: '화로 방',
        x: 28,
        y: 18,
        neighbors: ['entrance'],
        lighting: 'lamp',
        features: ['furnace'],
        stand: {
          id: 'stand.furnace',
          name: '화로 옆 받침대',
          contextKey: 'ctx.mine.furnace',
          contextLabel: '출토 맥락: 화로 옆 받침대 — 재층과 숯 조각 사이에서 출토',
        },
        description: '꺼져 가는 화로. 불씨가 몇 개 남아 있다.',
      },
      {
        id: 'tunnel',
        name: '좁은 통로',
        x: 34,
        y: 66,
        neighbors: ['entrance', 'crossroads'],
        lighting: 'dark',
        darkness: 1,
        features: ['dark_pocket'],
        description: '천장이 낮은 통로. 어둠이 한 겹 고여 있지만 바닥에 아무것도 없다.',
      },
      {
        id: 'crossroads',
        name: '어두운 갈림길',
        x: 58,
        y: 50,
        neighbors: ['tunnel', 'plat_tri', 'plat_cir', 'plat_sq'],
        lighting: 'dark',
        darkness: 1,
        features: ['mark'],
        stand: {
          id: 'stand.crossroads',
          name: '갈림길 옆 받침대',
          contextKey: 'ctx.mine.crossroads',
          contextLabel: '출토 맥락: 어두운 갈림길 옆 받침대 — 갈림길 바닥 흙층에서 출토',
        },
        description: '세 갈래로 갈라지는 자리. 짙은 어둠이 등잔 빛을 한 뼘 앞에서 삼킨다. 바닥에 무언가 새겨져 있다.',
      },
      {
        id: 'plat_tri',
        name: '세모 발판',
        x: 84,
        y: 20,
        neighbors: ['crossroads'],
        lighting: 'dark',
        features: ['platform:tri'],
        description: '세모 무늬가 새겨진 발판. 너머에 관문이 있다.',
      },
      {
        id: 'plat_cir',
        name: '동그라미 발판',
        x: 90,
        y: 50,
        neighbors: ['crossroads'],
        lighting: 'dark',
        features: ['platform:cir'],
        description: '동그라미 무늬가 새겨진 발판. 너머에 관문이 있다.',
      },
      {
        id: 'plat_sq',
        name: '네모 발판',
        x: 84,
        y: 80,
        neighbors: ['crossroads'],
        lighting: 'dark',
        features: ['platform:sq'],
        description: '네모 무늬가 새겨진 발판. 너머에 관문이 있다.',
      },
    ],
  },

  belfry: {
    id: 'belfry',
    index: 1,
    gateId: 'gate.belfry',
    title: '2장 · 종루',
    place: '종루',
    timeOfDay: '정오',
    intro: {
      past:
        '갱도를 지나 정오의 종루에 올랐다. 지난 장의 일이 아직 끝나지 않았다. 새로 손에 쥔 청동판을 매달아 치든, 눕혀 닦든 흔적을 남기고 받침대에 올려 두자.',
      future:
        '같은 층위에서 이름 모를 청동 판이 나온다. 지난 지층에 고착된 학설은 바꿀 수 없다. 그 위에 새 흔적과 새 유물을 읽어라.',
    },
    start: 'yard',
    newArtifacts: ['plate'],
    traceActions: [
      {
        id: 'hangAndStrike',
        label: '청동판을 종틀에 매달고 테두리 치기',
        artifact: 'plate',
        requiresFeature: 'frame',
        produces: 'rim_strike@rim',
        partId: 'rim',
        traceLabel: '테두리를 따라 난 둥근 타격흔 — 같은 자리를 여러 번 친 결',
      },
      {
        id: 'polishInner',
        label: '청동판을 눕혀 안쪽 면 닦기',
        artifact: 'plate',
        produces: 'polish@inner',
        partId: 'inner',
        traceLabel: '안쪽 면의 고른 광택 — 천으로 오래 문지른 결',
      },
    ],
    tiles: tileSet(['plate', 'cage', 'brick']),
    nodes: [
      {
        id: 'yard',
        name: '종루 마당',
        x: 10,
        y: 72,
        neighbors: ['stair'],
        lighting: 'sun',
        features: ['person:child'],
        description: '정오의 햇살이 마당을 하얗게 덮었다.',
      },
      {
        id: 'stair',
        name: '나선 계단',
        x: 34,
        y: 50,
        neighbors: ['yard', 'bellroom', 'window'],
        lighting: 'dim',
        features: [],
        description: '돌계단이 위로 감겨 올라간다. 빛이 조금만 든다.',
      },
      {
        id: 'bellroom',
        name: '종실',
        x: 56,
        y: 20,
        neighbors: ['stair', 'levers'],
        lighting: 'dim',
        features: ['frame'],
        stand: {
          id: 'stand.frame',
          name: '종틀 옆 받침대',
          contextKey: 'ctx.belfry.frame',
          contextLabel: '출토 맥락: 종틀 옆 받침대 — 종틀 기둥 아래 쇳가루층에서 출토',
        },
        description: '빈 종틀과 굵은 추가 매달려 있다. 종틀에서 뻗은 쇠줄이 레버 벽 쪽 걸쇠로 이어진다.',
      },
      {
        id: 'window',
        name: '남쪽 창턱',
        x: 56,
        y: 80,
        neighbors: ['stair', 'slit'],
        lighting: 'sun',
        features: ['sunbeam'],
        stand: {
          id: 'stand.window',
          name: '창턱 받침대',
          contextKey: 'ctx.belfry.window',
          contextLabel: '출토 맥락: 남쪽 창턱 받침대 — 햇빛 드는 창턱 먼지층에서 출토',
        },
        description: '정오의 해가 곧게 들어오는 창턱.',
      },
      {
        id: 'slit',
        name: '관측 틈',
        x: 80,
        y: 68,
        neighbors: ['window', 'levers'],
        lighting: 'dim',
        features: ['slit'],
        description: '벽에 뚫린 가는 틈. 안쪽에 무언가 새겨져 있지만 너무 어둡다.',
      },
      {
        id: 'levers',
        name: '레버 벽',
        x: 86,
        y: 32,
        neighbors: ['bellroom', 'slit'],
        lighting: 'dim',
        features: ['levers'],
        description: '레버 셋과 걸쇠 셋이 나란히 있다. 맞는 레버를 당기면 관문이 열린다.',
      },
    ],
  },

  garden: {
    id: 'garden',
    index: 2,
    gateId: 'gate.garden',
    title: '3장 · 정원',
    place: '정원',
    timeOfDay: '늦은 오후',
    intro: {
      past:
        '종루를 내려와 마른 정원에 닿았다. 손에 든 옹기 그릇으로 물을 떠 들든, 흙탕물을 붓든 흔적을 남기고 받침대에 올려 두자. 종루의 청동판으로 마지막 신호를 내야 한다.',
      future:
        '마지막 지층. 이름 모를 옹기 그릇이 나온다. 종루에서 고착된 청동판의 흔적도 이 층의 증거로 함께 올라온다.',
    },
    start: 'gate_in',
    newArtifacts: ['bowl'],
    traceActions: [
      {
        id: 'scoopWater',
        label: '그릇 손잡이를 잡고 우물물을 떠 들고 있기',
        artifact: 'bowl',
        requiresFeature: 'well',
        produces: 'scale@inner',
        partId: 'inner',
        traceLabel: '안쪽에 고리 모양 물때 — 물을 담아 둔 높이에서 멈춘 선',
      },
      {
        id: 'pourSilt',
        label: '수로의 흙탕물을 구멍 난 면으로 붓기',
        artifact: 'bowl',
        requiresFeature: 'filter_gate',
        produces: 'silt@inner',
        partId: 'inner',
        traceLabel: '안쪽 구멍 둘레의 고운 흙 거름 흔적',
      },
    ],
    tiles: tileSet(['bowl', 'plate']),
    nodes: [
      {
        id: 'gate_in',
        name: '정원 문',
        x: 8,
        y: 50,
        neighbors: ['well', 'bed'],
        lighting: 'sun',
        features: [],
        description: '낮은 돌담 사이의 문. 정원은 바싹 말라 있다.',
      },
      {
        id: 'well',
        name: '우물',
        x: 32,
        y: 20,
        neighbors: ['gate_in', 'channel'],
        lighting: 'sun',
        features: ['well'],
        description: '두레박 없는 우물. 손으로 뜰 만큼의 물이 남아 있다.',
      },
      {
        id: 'bed',
        name: '마른 화단',
        x: 32,
        y: 80,
        neighbors: ['gate_in', 'pond'],
        lighting: 'sun',
        features: ['dry_bed'],
        description: '갈라진 흙과 시든 줄기.',
      },
      {
        id: 'pond',
        name: '마른 연못',
        x: 62,
        y: 80,
        neighbors: ['bed', 'tower'],
        lighting: 'sun',
        features: ['buoy'],
        stand: {
          id: 'stand.pond',
          name: '연못가 받침대',
          contextKey: 'ctx.garden.pond',
          contextLabel: '출토 맥락: 마른 연못가 받침대 — 부표 줄 옆 갈라진 진흙층에서 출토',
        },
        description: '바닥이 드러난 연못에 부표가 쓰러져 있다. 물이 차면 일어설 것이다.',
      },
      {
        id: 'channel',
        name: '막힌 수로',
        x: 62,
        y: 20,
        neighbors: ['well', 'tower'],
        lighting: 'sun',
        features: ['filter_gate'],
        stand: {
          id: 'stand.channel',
          name: '수로 옆 받침대',
          contextKey: 'ctx.garden.channel',
          contextLabel: '출토 맥락: 막힌 수로 옆 받침대 — 거름판 아래 고운 모래층에서 출토',
        },
        description: '흙이 막은 거름판 뒤로 작은 수차가 멈춰 있다.',
      },
      {
        id: 'tower',
        name: '신호대',
        x: 90,
        y: 50,
        neighbors: ['pond', 'channel'],
        lighting: 'sun',
        features: ['signal_posts', 'person:child'],
        description: '세 방향으로 기둥이 서 있다. 기둥마다 문양이 그려져 있다. 여기서 마지막 신호를 낸다.',
      },
    ],
  },
};

/** 2장 어둠 방출 일기(칸별) — '정오에 잠깐 밤이 왔다'는 실제로 햇빛 드는 칸에 낮에 풀었을 때만 */
export const RELEASE_DIARY: Record<string, string> = {
  yard: '정오에 잠깐 밤이 왔다.',
  window: '정오에 잠깐 밤이 왔다.',
  stair: '나선 계단 한 칸이 한낮에도 밤 같았다.',
  bellroom: '종실 구석이 한낮에도 밤 같았다.',
  slit: '관측 틈 안쪽이 한낮에도 밤 같았다.',
  levers: '레버 벽 앞이 한낮에도 밤 같았다.',
};

/** 장별 기능 일기 — 전시품 옆 아이의 일기 한 줄 */
export const FUNCTION_DIARY: Record<string, string> = {
  dark_contain: '아빠가 갱도에서 밤 한 줌을 새장에 담아 왔다.',
  fire_spirit: '불이 꺼지려 하자 아빠가 불새를 새장에 데리고 다녔다.',
  resonate: '종이 울리자 걸쇠 하나가 덜컥 대답했다.',
  reflect: '청동판이 해를 한 조각 잘라 틈에 넣었다.',
  water_carry: '그릇으로 물을 두 번 날라 부표를 띄웠다.',
  water_filter: '구멍 난 그릇이 수로의 흙을 걸러 물길을 열었다.',
};

/**
 * 흔적 동작의 사건 문장(과거형) — 사건·과거 피드·지층 기록·도록에 남는다.
 * 행동 버튼 라벨(traceActions[].label, '…문지르기')은 명령형 그대로 두고, 일어난 일은 이 문장으로 적는다.
 * 표에 없는 동작이면 버튼 라벨로 떨어진다(engine/past.ts).
 */
export const TRACE_EVENT_TEXT: Record<string, string> = {
  rubWickInner: '등잔 심지를 새장 안쪽에 문질렀다',
  rubWickOuter: '등잔 심지를 새장 바깥에 문질렀다',
  hangAndStrike: '청동판을 종틀에 매달고 테두리를 쳤다',
  polishInner: '청동판을 눕혀 안쪽 면을 닦았다',
  scoopWater: '그릇 손잡이를 잡고 우물물을 떠 들고 있었다',
  pourSilt: '수로의 흙탕물을 구멍 난 면으로 부었다',
};

/** 빛새 경로 빚 회수 일기 */
export const BURN_DIARY = '종루 벽돌에 불새가 스친 탄 자국이 아직 따뜻했다.';

/**
 * 마지막 신호(2장 고착 기능별) — 3장 관문에서 이월된 청동판을 쓴다.
 *  action  : 사건 문장 앞부분(과거형 — 다른 지층 사건과 시제를 맞춘다),
 *  choice  : 관문 행동 라벨 앞부분('◎ 청동판을 울려 동쪽 기둥으로 마지막 신호 내기' — 버튼이라 연결형 그대로),
 *  facility: 사용 시설 기록, diary: 도록 맺음말.
 */
export const FINAL_SIGNAL_TEXT: Record<'resonate' | 'reflect', { action: string; choice: string; facility: string; diary: string }> = {
  resonate: {
    action: '청동판을 신호대에 매달아 울렸다',
    choice: '청동판을 울려',
    facility: '청동판(공명)',
    diary: '저녁 무렵 청동판 소리가 정원 끝까지 갔다.',
  },
  reflect: {
    action: '청동판으로 노을빛을 던졌다',
    choice: '청동판으로 빛을 던져',
    facility: '청동판(반사)',
    diary: '저녁 무렵 청동판 빛이 먼 망루에 닿았다.',
  },
};

/** 청동판이 없거나 2장 기록이 비정상일 때의 마지막 신호 문장(관문은 막지 않는다) */
export const FINAL_SIGNAL_FALLBACK = '같은 문양의 기둥을 골라 마지막 신호를 냈다 — 신호가 닿았다';

/**
 * 칸 그래프의 인물(과거 지도 전용). 과거 광부는 아이의 아빠이고, 도록에는 아이의 일기가 실린다.
 * 사람은 기능의 대상이 될 수 없다 — 라벨에도 그 규칙을 함께 적는다.
 */
export const PERSON_LABELS: Record<ChapterId, Record<string, string>> = {
  mine: {
    'person:partner': '동료 광부 — 먼저 올라가 입구 밧줄을 붙들어 준다',
  },
  belfry: {
    'person:child': '아이 — 종루 마당에서 아빠가 올라간 탑을 올려다본다',
  },
  garden: {
    'person:child': '아이 — 신호대 곁에서 저녁의 마지막 신호를 기다린다',
  },
};

export const PERSON_RULE_NOTE = '사람은 기능의 대상이 아니다';

/** 인물 태그인가 */
export function isPersonTag(tag: string): boolean {
  return tag.startsWith('person:');
}
