/** 화면 문구(한국어)와 짧은 라벨. 레벨 내용은 모두 LevelData 에서 읽는다. */
import { cellLabel as coreCellLabel } from '../core';
import { ACTION_CATEGORY, ACTION_LABEL } from '../core/constants';
import type {
  Action,
  ActionCategory,
  ActorId,
  ActorSpec,
  ActuatorKind,
  CellRef,
  ExitRef,
  FailReason,
  LevelData,
  SimState,
  SourceId,
  ToolId,
} from '../core/types';

export const CATEGORY_LABEL: Record<ActionCategory, string> = {
  move: '이동',
  install: '설치',
  adjust: '조정',
  act: '수동 연기',
  wait: '대기',
};
export const CATEGORY_ICON: Record<ActionCategory, string> = {
  move: '↦',
  install: '⊕',
  adjust: '⚙',
  act: '✋',
  wait: '⏸',
};
export const CATEGORY_ORDER: ActionCategory[] = ['move', 'install', 'adjust', 'act', 'wait'];

export function categoryOf(a: Action): ActionCategory {
  return (ACTION_CATEGORY[a.type] ?? 'wait') as ActionCategory;
}

export const ACTUATOR_KIND_LABEL: Record<ActuatorKind, string> = {
  clamp: '집게',
  pivot: '회전팔',
  fan: '부채',
  umbrella: '우산',
  hinge: '경첩',
};
/** 작동기 종류 아이콘 글자 (색 외 구별용) */
export const ACTUATOR_KIND_GLYPH: Record<ActuatorKind, string> = {
  clamp: '집',
  pivot: '축',
  fan: '부',
  umbrella: '우',
  hinge: '경',
};

export const FAIL_LABEL: Record<FailReason, string> = {
  SUSPICION: '의심 한도 도달',
  MISSED_BUS: '막차 놓침',
  POST_EXIT_CUE: '퇴장 뒤 부위 큐 실패',
  BOW: '마지막 인사 실패',
};

/** 레벨에 맞는 실패 이름(리허설에는 막차가 없으므로 '퇴장 마감 놓침') */
export function failLabel(level: LevelData, reason: FailReason): string {
  if (reason === 'MISSED_BUS' && level.busBeat === null) return '퇴장 마감 놓침';
  return FAIL_LABEL[reason];
}

export type ActorShape = 'circle' | 'square' | 'triangle' | 'diamond' | 'hex';
const SHAPES: ActorShape[] = ['circle', 'square', 'triangle', 'diamond', 'hex'];
export function actorShape(level: LevelData, actorId: ActorId): ActorShape {
  const i = level.actors.findIndex((a) => a.id === actorId);
  return SHAPES[(i < 0 ? 0 : i) % SHAPES.length];
}
export const SHAPE_CHAR: Record<ActorShape, string> = {
  circle: '●',
  square: '■',
  triangle: '▲',
  diamond: '◆',
  hex: '⬢',
};

export function isExitRef(x: CellRef | ExitRef): x is ExitRef {
  return (x as ExitRef).exit !== undefined;
}

/** 칸 이름 — 엔진 메시지와 같은 형식('2레일·3열') */
export function cellLabel(level: LevelData, c: CellRef): string {
  return coreCellLabel(level, c);
}

export function railShortName(level: LevelData, r: number): string {
  return level.rails[r]?.name ?? `${r + 1}레일`;
}

export function toolName(level: LevelData, id: ToolId): string {
  return level.tools.find((t) => t.id === id)?.name ?? id;
}

export function sourceName(level: LevelData, id: SourceId): string {
  return level.wheels.find((w) => w.id === id)?.name ?? level.cues.find((c) => c.id === id)?.name ?? id;
}

export function exitName(level: LevelData, id: string): string {
  return level.exits.find((e) => e.id === id)?.name ?? '출구';
}

export function actorSpec(level: LevelData, id: ActorId): ActorSpec | undefined {
  return level.actors.find((a) => a.id === id);
}

export function roleName(level: LevelData, roleId: string | null | undefined): string {
  if (!roleId) return '';
  return level.roles.find((r) => r.id === roleId)?.name ?? roleId;
}

/** 타임라인 칸용 짧은 2줄 라벨 */
export function shortActionLabel(level: LevelData, a: Action): [string, string] {
  switch (a.type) {
    case 'wait':
      return ['대기', ''];
    case 'perform':
      return ['연기', ''];
    case 'handover':
      return ['교대', ''];
    case 'move': {
      const last = a.path[a.path.length - 1];
      if (last && isExitRef(last)) return ['퇴장', '출구'];
      return [a.gait === 'run' ? '달리기' : '걷기', `${a.path.length}칸`];
    }
    case 'install':
      return ['설치', toolName(level, a.tool)];
    case 'attach':
      return ['연결', toolName(level, a.tool)];
    case 'tune':
      return ['조정', `${a.period}·${a.phase}`];
    case 'start':
      return ['가동', ''];
    case 'stop':
      return ['정지', ''];
    case 'shift':
      return ['옮김', toolName(level, a.actuator)];
    default:
      return [ACTION_LABEL[(a as Action).type] ?? '?', ''];
  }
}

/** 목록 버튼용 한 줄 라벨 (엔진 describeAction 이 없을 때의 대체이자 짧은 형태) */
export function candidateLabel(level: LevelData, a: Action): string {
  switch (a.type) {
    case 'wait':
      return '대기 (걸쇠가 자세 유지)';
    case 'perform':
      return '수동 연기';
    case 'handover':
      return '교대 — 연기하며 장치에 넘기고 손 떼기';
    case 'move': {
      const steps = a.path.map((p) => (isExitRef(p) ? exitName(level, p.exit) : cellLabel(level, p)));
      return `${a.gait === 'run' ? '달려서' : '걸어서'} → ${steps.join(' → ')}`;
    }
    case 'install':
      return `${toolName(level, a.tool)} → ${cellLabel(level, a.cell)}`;
    case 'attach':
      return `${toolName(level, a.tool)} → ${sourceName(level, a.source)} · ${toolName(level, a.actuator)}`;
    case 'tune':
      return `${sourceName(level, a.wheel)} 주기 ${a.period} · 위상 ${a.phase}`;
    case 'start':
      return `${sourceName(level, a.wheel)} 가동`;
    case 'stop':
      return `${sourceName(level, a.wheel)} 정지`;
    case 'shift':
      return `${toolName(level, a.actuator)} → ${cellLabel(level, a.cell)}`;
  }
}

export type ActorStatusKey = 'role' | 'free' | 'boarded' | 'missed' | 'exited';
export interface ActorStatus {
  key: ActorStatusKey;
  text: string;
  /** 좁은 배지용 */
  short: string;
  symbol: string;
}

/** 배우 상태 배지: 역할 중 / 자유 / 퇴장·탑승 / 막차 놓침 (색 + 글자 + 형상) */
export function actorStatus(level: LevelData, state: SimState, actorId: ActorId): ActorStatus {
  const st = state.actors[actorId];
  const spec = actorSpec(level, actorId);
  if (!st) return { key: 'free', text: '자유', short: '자유', symbol: '○' };
  if (st.cell === null || st.exitedAtBeat !== null) {
    if (st.boarded === true) return { key: 'boarded', text: '퇴장·탑승', short: '탑승', symbol: '✓' };
    if (st.boarded === false) return { key: 'missed', text: '막차 놓침', short: '놓침', symbol: '✕' };
    return { key: 'exited', text: '퇴장', short: '퇴장', symbol: '↗' };
  }
  if (spec?.deadlineBeat != null && state.beat > spec.deadlineBeat) {
    return { key: 'missed', text: '막차 놓침', short: '놓침', symbol: '✕' };
  }
  if (st.boundRole) return { key: 'role', text: `${roleName(level, st.boundRole)} 역할 중`, short: '역할', symbol: '◆' };
  return { key: 'free', text: '자유', short: '자유', symbol: '○' };
}

export function sameTarget(a: Target | null | undefined, b: Target | null | undefined): boolean {
  if (!a || !b) return false;
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'cell':
      return a.cell.r === (b as typeof a).cell.r && a.cell.c === (b as typeof a).cell.c;
    case 'exit':
      return a.exitId === (b as typeof a).exitId;
    case 'actuator':
      return a.toolId === (b as typeof a).toolId;
    case 'source':
      return a.id === (b as typeof a).id;
    case 'actor':
      return a.actorId === (b as typeof a).actorId;
  }
}

/** 무대 뒤에서 탭·드래그 대상 */
export type Target =
  | { kind: 'cell'; cell: CellRef }
  | { kind: 'exit'; exitId: string }
  | { kind: 'actuator'; toolId: ToolId }
  | { kind: 'source'; id: SourceId }
  | { kind: 'actor'; actorId: ActorId };

export function targetKey(t: Target): string {
  switch (t.kind) {
    case 'cell':
      return `cell:${t.cell.r},${t.cell.c}`;
    case 'exit':
      return `exit:${t.exitId}`;
    case 'actuator':
      return `act:${t.toolId}`;
    case 'source':
      return `src:${t.id}`;
    case 'actor':
      return `actor:${t.actorId}`;
  }
}

/** 후보 행동의 무대 뒤 대상(강조·탭 판정용). 여러 개일 수 있다(연결 = 동력원 + 작동기). */
export function actionTargets(a: Action): Target[] {
  switch (a.type) {
    case 'move': {
      const last = a.path[a.path.length - 1];
      if (!last) return [];
      return [isExitRef(last) ? { kind: 'exit', exitId: last.exit } : { kind: 'cell', cell: last }];
    }
    case 'install':
      return [{ kind: 'cell', cell: a.cell }];
    case 'attach':
      return [
        { kind: 'actuator', toolId: a.actuator },
        { kind: 'source', id: a.source },
      ];
    case 'tune':
    case 'start':
    case 'stop':
      return [{ kind: 'source', id: a.wheel }];
    case 'shift':
      return [{ kind: 'cell', cell: a.cell }];
    default:
      return [];
  }
}

export function actionKey(a: Action): string {
  return JSON.stringify(a);
}

export function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}
export function fix2(x: number): string {
  return (Math.round(x * 100) / 100).toFixed(2);
}
