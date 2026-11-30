/**
 * 과거 행동 묶기 (순수 함수 — 단위 테스트 대상). [담당: 과거·로비 UI 작업자]
 * view.actions 를 group 별로 모으고 정해진 순서로 늘어놓는다. 이동(move)은 지도·이동 목록이 맡는다.
 */
import type { ActionView, GrantView, Phase } from '@cage/game';
import { groupMeta } from './labels.ts';

export interface ActionGroup {
  group: string;
  title: string;
  symbol: string;
  note?: string;
  items: { action: ActionView; index: number }[];
}

export function groupActions(actions: ActionView[], phase: Phase): ActionGroup[] {
  const map = new Map<string, ActionGroup>();
  actions.forEach((a, index) => {
    if (a.type === 'move' || a.group === 'move') return;
    // 관문 단계의 '다음 장으로'는 관문 배너가 맡는다
    if (a.group === 'advance' && phase === 'gate') return;
    const g = a.group || 'other';
    if (!map.has(g)) {
      const m = groupMeta(g);
      map.set(g, { group: g, title: m.title, symbol: m.symbol, note: 'note' in m ? m.note : undefined, items: [] });
    }
    map.get(g)!.items.push({ action: a, index });
  });
  return [...map.values()].sort((a, b) => groupMeta(a.group).order - groupMeta(b.group).order);
}

export interface OpSection {
  op: string;
  label: string;
  hint: string | null;
  /** 대상(칸)을 고르는 동작인가 — 버튼을 대상 격자로 늘어놓는다 */
  targeted: boolean;
  items: { action: ActionView; index: number; short: string }[];
}

/**
 * 기능 묶음을 동작(op)별로 나눈다. 버튼 글자는 '→ 대상' 으로 줄이고, 대상이 없는 동작은 '지금 칸(이름)에서'.
 * (전체 문구는 버튼의 접근성 이름으로 남긴다)
 */
export function splitByOp(items: ActionGroup['items'], grant: GrantView | null, hereName?: string): OpSection[] {
  const out: OpSection[] = [];
  const find = (op: string) => out.find((s) => s.op === op);
  for (const op of grant?.ops ?? []) out.push({ op: op.op, label: op.label, hint: op.hint, targeted: false, items: [] });
  for (const it of items) {
    const op = typeof it.action.payload.op === 'string' ? it.action.payload.op : '';
    let sec = find(op);
    if (!sec) {
      sec = { op, label: it.action.label, hint: null, targeted: false, items: [] };
      out.push(sec);
    }
    const arrow = it.action.label.lastIndexOf(' → ');
    const hasTarget = typeof it.action.payload.target === 'string';
    if (hasTarget) sec.targeted = true;
    const short =
      arrow >= 0 ? `→ ${it.action.label.slice(arrow + 3)}` : !hasTarget ? (hereName ? `지금 칸(${hereName})에서` : '지금 칸에서') : it.action.label;
    sec.items.push({ ...it, short });
  }
  return out.filter((s) => s.items.length > 0);
}

/** 모든 action 의 enabled=false 이유가 같다면 하나로 줄여 보여 준다 */
export function commonReason(items: { action: ActionView }[]): string | null {
  if (items.length < 2) return null;
  const rs = items.map((i) => (i.action.enabled ? null : (i.action.reason ?? '')));
  if (rs.some((r) => r === null)) return null;
  return rs.every((r) => r === rs[0]) && rs[0] ? rs[0] : null;
}
