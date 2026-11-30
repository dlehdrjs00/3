/**
 * 행동 후보 정리: legalActions 결과를 분류(이동·설치·조정·수동 연기·대기)하고,
 * 현재 선택(분류·하위 대상·걸음)에 맞는 후보와 무대 뒤 강조 대상을 만든다.
 */
import type { Action, ActionCategory, Gait, LevelData, SimState } from '../core/types';
import {
  actionTargets,
  ACTUATOR_KIND_GLYPH,
  categoryOf,
  sameTarget,
  sourceName,
  targetKey,
  toolName,
  type Target,
} from './labels';

export interface Pick {
  category: ActionCategory | null;
  /** 설치: 'tool:<id>' / 조정: 'src:<id>' 또는 'act:<id>' */
  sub: string | null;
  gait: Gait;
  /** 연결 후보를 탭으로 좁힌 대상(작동기 또는 동력원) */
  narrow: Target | null;
}

export function emptyPick(): Pick {
  return { category: null, sub: null, gait: 'walk', narrow: null };
}

export function byCategory(legal: Action[]): Record<ActionCategory, Action[]> {
  const out: Record<ActionCategory, Action[]> = { move: [], install: [], adjust: [], act: [], wait: [] };
  for (const a of legal) out[categoryOf(a)].push(a);
  return out;
}

function dedupeByTarget(list: Action[]): Action[] {
  const seen = new Set<string>();
  const out: Action[] = [];
  for (const a of list) {
    const t = actionTargets(a)[0];
    const k = t ? targetKey(t) : JSON.stringify(a);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a);
  }
  return out;
}

export function moveCandidates(legal: Action[], gait: Gait): Action[] {
  const moves = legal.filter((a) => a.type === 'move') as Extract<Action, { type: 'move' }>[];
  const primary = moves.filter((m) => m.gait === gait);
  // 걷기를 골랐어도 달리기로만 갈 수 있는 곳은 뒤에 붙인다(2칸)
  const rest = gait === 'walk' ? moves.filter((m) => m.gait !== gait && m.path.length >= 2) : [];
  return dedupeByTarget([...primary, ...rest]);
}

export interface SubOption {
  key: string;
  label: string;
  icon: string;
  count: number;
  target: Target | null;
}

/** 작업대 도구 아이콘 글자 */
export function toolIcon(level: LevelData, toolId: string): string {
  const t = level.tools.find((x) => x.id === toolId);
  if (!t) return '?';
  if (t.type === 'actuator') return ACTUATOR_KIND_GLYPH[t.kind];
  if (t.type === 'nail') return '못';
  if (t.type === 'cam') return '캠';
  return '래';
}

export function toolTypeLabel(level: LevelData, toolId: string): string {
  const t = level.tools.find((x) => x.id === toolId);
  if (!t) return '';
  if (t.type === 'actuator') return '작동기';
  if (t.type === 'nail') return '신호(못)';
  if (t.type === 'cam') return '신호(캠)';
  return '1회 래치';
}

/** 조정 분류의 하위 대상(바퀴·작동기) */
export function adjustSubs(level: LevelData, legal: Action[]): SubOption[] {
  const map = new Map<string, SubOption>();
  for (const a of legal) {
    if (a.type === 'tune' || a.type === 'start' || a.type === 'stop') {
      const key = `src:${a.wheel}`;
      const o = map.get(key) ?? { key, label: sourceName(level, a.wheel), icon: '⚙', count: 0, target: { kind: 'source', id: a.wheel } as Target };
      o.count++;
      map.set(key, o);
    } else if (a.type === 'shift') {
      const key = `act:${a.actuator}`;
      const o = map.get(key) ?? {
        key,
        label: `${toolName(level, a.actuator)} 옮기기`,
        icon: toolIcon(level, a.actuator),
        count: 0,
        target: { kind: 'actuator', toolId: a.actuator } as Target,
      };
      o.count++;
      map.set(key, o);
    }
  }
  return [...map.values()];
}

/** 설치 분류의 하위 대상(작업대 도구) — 후보가 없는 도구도 포함(사유 표시용) */
export function installSubs(level: LevelData, state: SimState, actorId: string, legal: Action[]): SubOption[] {
  const bench = state.workbench[actorId] ?? [];
  return bench.map((toolId) => {
    const count = legal.filter((a) => (a.type === 'install' || a.type === 'attach') && a.tool === toolId).length;
    return { key: `tool:${toolId}`, label: toolName(level, toolId), icon: toolIcon(level, toolId), count, target: null };
  });
}

/** 현재 선택에 보이는 후보 */
export function visibleCandidates(level: LevelData, legal: Action[], pick: Pick): Action[] {
  const cats = byCategory(legal);
  switch (pick.category) {
    case null:
    case 'move':
      return moveCandidates(legal, pick.gait);
    case 'install': {
      if (!pick.sub) return [];
      const toolId = pick.sub.slice(5);
      let list = cats.install.filter((a) => (a.type === 'install' || a.type === 'attach') && a.tool === toolId);
      if (pick.narrow) list = list.filter((a) => actionTargets(a).some((t) => sameTarget(t, pick.narrow)));
      return list;
    }
    case 'adjust': {
      if (!pick.sub) return [];
      if (pick.sub.startsWith('src:')) {
        const id = pick.sub.slice(4);
        return cats.adjust.filter((a) => (a.type === 'tune' || a.type === 'start' || a.type === 'stop') && a.wheel === id);
      }
      const id = pick.sub.slice(4);
      return cats.adjust.filter((a) => a.type === 'shift' && a.actuator === id);
    }
    case 'act':
      return cats.act;
    case 'wait':
      return cats.wait.length ? cats.wait : [{ type: 'wait' }];
  }
}

/** 무대 뒤 강조 대상 */
export function canvasTargets(level: LevelData, legal: Action[], pick: Pick, visible: Action[]): Target[] {
  const out: Target[] = [];
  const push = (t: Target) => {
    if (!out.some((x) => sameTarget(x, t))) out.push(t);
  };
  if (pick.category === 'adjust' && !pick.sub) {
    for (const s of adjustSubs(level, legal)) if (s.target) push(s.target);
    return out;
  }
  if (pick.category === 'adjust' && pick.sub?.startsWith('src:')) {
    push({ kind: 'source', id: pick.sub.slice(4) });
    return out;
  }
  for (const a of visible) for (const t of actionTargets(a)) push(t);
  return out;
}

/** 탭한 대상과 맞는 후보 */
export function matchTarget(visible: Action[], hit: Target): Action[] {
  return visible.filter((a) => actionTargets(a).some((t) => sameTarget(t, hit)));
}
