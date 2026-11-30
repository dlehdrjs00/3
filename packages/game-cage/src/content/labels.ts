import type {
  ActionSlot,
  ArtifactId,
  HintDef,
  HintId,
  Phase,
  TargetSlot,
  TileSet,
  TriggerSlot,
} from '../contract.ts';

export const PHASE_LABELS: Record<Phase, string> = {
  explore: '탐색·흔적 확정',
  excavate: '발굴·조사',
  review: '가설 초안·심사',
  trial: '과거의 현장 시험',
  gate: '관문 확정',
  ended: '도록',
};

export const ARTIFACT_TILE_LABELS: Record<ArtifactId, string> = {
  cage: '새장',
  plate: '청동판',
  bowl: '수로 그릇',
  brick: '탄 자국 벽돌',
};

/** 작용 타일(사람·출구·승리·무한·순간이동 없음) */
export const ACTION_LABELS: Record<ActionSlot, string> = {
  contain: '담아 두다',
  carry: '나르다·데리고 다니다',
  resonate: '울리다(공명)',
  reflect: '비추다(반사)',
  filter: '거르다',
  break: '부수다',
  burn: '태우다',
  hide: '숨기다',
};

/** 대상 타일 */
export const TARGET_LABELS: Record<TargetSlot, string> = {
  darkness: '어둠',
  fire_spirit: '불의 혼',
  sound: '소리·울림',
  light: '빛',
  water: '물',
  muddy_water: '흙탕물',
  bird: '새',
  wind: '바람',
};

/** 발동 조건 타일 */
export const TRIGGER_LABELS: Record<TriggerSlot, string> = {
  on_open: '열면',
  on_fire_dies: '불이 죽으면',
  on_strike: '치면',
  on_sunlight: '해가 비치면',
  on_lift: '들어 올리면',
  on_pour: '부으면',
  on_night: '밤이 되면',
};

export function tileSet(artifacts: ArtifactId[]): TileSet {
  return {
    artifacts: artifacts.map((value) => ({ value, label: ARTIFACT_TILE_LABELS[value] })),
    actions: (Object.keys(ACTION_LABELS) as ActionSlot[]).map((value) => ({ value, label: ACTION_LABELS[value] })),
    targets: (Object.keys(TARGET_LABELS) as TargetSlot[]).map((value) => ({ value, label: TARGET_LABELS[value] })),
    triggers: (Object.keys(TRIGGER_LABELS) as TriggerSlot[]).map((value) => ({ value, label: TRIGGER_LABELS[value] })),
  };
}

/** 미래→과거 제한 채널: 동작 힌트(동사만; 명사·위치 없음) */
export const HINTS: Record<HintId, HintDef> = {
  rub: { id: 'rub', icon: '≈', label: '문지르기' },
  open: { id: 'open', icon: '⊐', label: '열기' },
  carry: { id: 'carry', icon: '→', label: '나르기' },
  release: { id: 'release', icon: '↑', label: '놓아주기' },
  strike: { id: 'strike', icon: '×', label: '치기' },
  polish: { id: 'polish', icon: '○', label: '닦기' },
  hang: { id: 'hang', icon: '⊤', label: '매달기' },
  scoop: { id: 'scoop', icon: '∪', label: '뜨기' },
  pour: { id: 'pour', icon: '▽', label: '붓기' },
  look: { id: 'look', icon: '◉', label: '살펴보기' },
  wait: { id: 'wait', icon: '…', label: '기다리기' },
};
export const HINT_LIST: HintDef[] = Object.values(HINTS);

/** 비밀 값 표시 */
export const MARK_LABELS = {
  tri: { label: '세모', symbol: '▲' },
  cir: { label: '동그라미', symbol: '●' },
  sq: { label: '네모', symbol: '■' },
} as const;
export const LATCH_LABELS = {
  '1': { label: '첫째 걸쇠', symbol: 'Ⅰ' },
  '2': { label: '둘째 걸쇠', symbol: 'Ⅱ' },
  '3': { label: '셋째 걸쇠', symbol: 'Ⅲ' },
} as const;
export const PATTERN_LABELS = {
  star: { label: '별', symbol: '★' },
  diamond: { label: '마름모', symbol: '◆' },
  cross: { label: '십자', symbol: '✚' },
} as const;
export const DIRECTION_LABELS = {
  east: '동쪽',
  west: '서쪽',
  north: '북쪽',
} as const;

export const ROLE_LABELS = {
  past: '과거 · 광부',
  future: '미래 · 고고학자',
} as const;
