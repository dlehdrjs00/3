import type { FunctionDef, FunctionId } from '../contract.ts';

/**
 * 근거 사전 — 승인 가능한 기능은 여기에 명시한 조합뿐이다.
 * 필수 근거 = 호환 형태(requiredForm) + 동적 흔적(requiredTrace). 장소(맥락)만으로 흔적을 대신할 수 없다.
 * 관련 맥락(orthodoxContext)까지 3종 충족 시 정설 표식 + 추가 전시 일화.
 * 사람·출구·승리·무한·순간이동은 어떤 기능의 대상/작용에도 없다.
 */
export const FUNCTIONS: Record<FunctionId, FunctionDef> = {
  dark_contain: {
    id: 'dark_contain',
    name: '어둠 담기',
    icon: '◐',
    artifact: 'cage',
    actions: ['contain', 'hide'],
    targets: ['darkness'],
    triggers: ['on_open', 'on_night'],
    defaultTrigger: 'on_open',
    requiredForm: ['cage.form.latched_hollow'],
    requiredTrace: ['soot@inner'],
    orthodoxContext: ['ctx.mine.crossroads'],
    orthodoxAnecdote:
      '갈림길 바닥층에서 안쪽만 그을린 새장 세 점이 더 나왔다. 학계는 갈림길마다 어둠을 덜어 표식을 읽던 관습으로 본다.',
    range: 1,
    rangeLabel: '지금 선 칸 또는 인접한 칸',
    charges: 1,
    chargeKind: 'vessel',
    chargesLabel: '새장 용량: 어둠 1단위',
    targetsLabel: '어둠이 고인 칸',
    ops: [
      {
        op: 'capture',
        label: '새장을 열어 어둠 담기',
        hint: '열면 가까운 칸의 어둠 1단위가 새장으로 빨려 든다. 담은 어둠은 나중에 풀 수 있다.',
      },
    ],
    hintIds: ['open', 'release'],
  },

  fire_spirit: {
    id: 'fire_spirit',
    name: '불의 혼 나르기',
    icon: '✦',
    artifact: 'cage',
    actions: ['carry', 'contain'],
    targets: ['fire_spirit'],
    triggers: ['on_fire_dies', 'on_open'],
    defaultTrigger: 'on_fire_dies',
    requiredForm: ['cage.form.latched_hollow'],
    requiredTrace: ['soot@inner', 'ember_scorch@inner'],
    orthodoxContext: ['ctx.mine.furnace'],
    orthodoxAnecdote:
      '화로 재층에서 깃털 모양 그을음이 함께 나왔다. 학계는 꺼져 가는 불씨를 새에 담아 옮기던 관습으로 본다.',
    range: 0,
    rangeLabel: '지금 선 칸',
    charges: 1,
    chargeKind: 'vessel',
    chargesLabel: '빛새 1마리(불씨 1개)씩',
    targetsLabel: '화로의 남은 불씨 → 표식이 있는 칸',
    ops: [
      {
        op: 'takeEmber',
        label: '화로에서 불씨 담기',
        hint: '화로 옆에서 열면 남은 불씨 1개가 새가 되어 새장에 깃든다(화로 불씨 차감).',
      },
      {
        op: 'releaseBird',
        label: '빛새 놓아주기',
        hint: '놓아준 칸을 빛새가 한 번 환히 비추고 날아간다.',
      },
    ],
    hintIds: ['carry', 'release'],
  },

  resonate: {
    id: 'resonate',
    name: '공명',
    icon: '◎',
    artifact: 'plate',
    actions: ['resonate'],
    targets: ['sound'],
    triggers: ['on_strike'],
    defaultTrigger: 'on_strike',
    requiredForm: ['plate.form.loop'],
    requiredTrace: ['rim_strike@rim', 'vibration@rim'],
    orthodoxContext: ['ctx.belfry.frame'],
    orthodoxAnecdote:
      '종틀 기둥 아래에서 같은 음높이로 깎은 걸쇠 세 개가 나왔다. 학계는 청동판의 울림으로 잠금을 찾던 종루의 관습으로 본다.',
    range: 'linked',
    rangeLabel: '연결된 시설(종틀에 이어진 걸쇠)',
    charges: 2,
    chargeKind: 'uses',
    chargesLabel: '울림 2회',
    targetsLabel: '종틀에 매단 판 → 이어진 걸쇠',
    ops: [
      {
        op: 'resonate',
        label: '추를 놓아 청동판 울리기',
        hint: '종틀에 매단 판을 추로 치면, 이어진 시설 가운데 같은 음을 가진 것이 떨린다.',
      },
    ],
    hintIds: ['hang', 'strike'],
  },

  reflect: {
    id: 'reflect',
    name: '반사',
    icon: '◇',
    artifact: 'plate',
    actions: ['reflect'],
    targets: ['light'],
    triggers: ['on_sunlight'],
    defaultTrigger: 'on_sunlight',
    requiredForm: ['plate.form.flat'],
    requiredTrace: ['polish@inner', 'light_mark@inner'],
    orthodoxContext: ['ctx.belfry.window'],
    orthodoxAnecdote:
      '창턱 먼지층에 둥글게 바랜 자국이 줄지어 있었다. 학계는 해를 받아 관측 틈을 비추던 종루의 관습으로 본다.',
    range: 1,
    rangeLabel: '햇빛 드는 칸에서 인접한 칸으로',
    charges: 2,
    chargeKind: 'uses',
    chargesLabel: '해 기울기 2회',
    targetsLabel: '햇빛 드는 칸 → 인접한 칸 하나',
    ops: [
      {
        op: 'reflect',
        label: '햇빛을 인접 칸으로 반사',
        hint: '햇빛 드는 곳에서 판을 기울이면 인접한 칸 하나에 빛이 꽂힌다.',
      },
    ],
    hintIds: ['polish', 'look'],
  },

  water_carry: {
    id: 'water_carry',
    name: '물 옮기기',
    icon: '◡',
    artifact: 'bowl',
    actions: ['carry'],
    targets: ['water'],
    triggers: ['on_lift'],
    defaultTrigger: 'on_lift',
    requiredForm: ['bowl.form.handle'],
    requiredTrace: ['scale@inner'],
    orthodoxContext: ['ctx.garden.pond'],
    orthodoxAnecdote:
      '연못가 진흙층에서 손잡이가 닳은 그릇 조각이 여럿 나왔다. 학계는 마른 철마다 물을 날라 부표를 띄우던 관습으로 본다.',
    range: 0,
    rangeLabel: '지금 선 칸',
    charges: 1,
    chargeKind: 'vessel',
    chargesLabel: '그릇 용량: 물 1',
    targetsLabel: '우물 → 부표가 있는 연못',
    ops: [
      { op: 'scoop', label: '우물에서 물 뜨기', hint: '우물 옆에서 들어 올리면 물 1이 담긴다(우물물 차감).' },
      { op: 'pour', label: '지금 칸에 물 붓기', hint: '담은 물을 지금 선 칸에 붓는다.' },
    ],
    hintIds: ['scoop', 'pour', 'carry'],
  },

  water_filter: {
    id: 'water_filter',
    name: '물 거르기',
    icon: '⋮',
    artifact: 'bowl',
    actions: ['filter'],
    targets: ['muddy_water', 'water'],
    triggers: ['on_pour'],
    defaultTrigger: 'on_pour',
    requiredForm: ['bowl.form.perforated'],
    requiredTrace: ['silt@inner'],
    orthodoxContext: ['ctx.garden.channel'],
    orthodoxAnecdote:
      '거름판 아래 고운 모래층에서 구멍 크기가 같은 그릇 셋이 나왔다. 학계는 막힌 수로를 그릇으로 걸러 뚫던 관습으로 본다.',
    range: 1,
    rangeLabel: '지금 선 칸 또는 인접한 칸',
    charges: 2,
    chargeKind: 'uses',
    chargesLabel: '거름망 여유 2회',
    targetsLabel: '막힌 수로의 거름판',
    ops: [{ op: 'filter', label: '그릇으로 물 거르기', hint: '흙탕물을 구멍 난 면으로 부어 한 칸의 막힘을 거른다.' }],
    hintIds: ['pour', 'look'],
  },
};

export const FUNCTION_LIST: FunctionDef[] = Object.values(FUNCTIONS);
