/**
 * 계획(입력열) 편집 유틸. 모두 불변 갱신.
 * 정규형: (beat, actor) 당 1개, beat 오름차순 → actor 사전순.
 */
import type { Action, ActorId, BeatActions, Plan, PlanEntry } from './types';
import { stableStringify } from './stable';

export function emptyPlan(levelId: string): Plan {
  return { levelId, entries: [] };
}

function cmpEntry(a: PlanEntry, b: PlanEntry): number {
  if (a.beat !== b.beat) return a.beat - b.beat;
  return a.actor < b.actor ? -1 : a.actor > b.actor ? 1 : 0;
}

/** 같은 키는 마지막 것만 남기고 정렬 */
export function normalizePlan(plan: Plan): Plan {
  const map = new Map<string, PlanEntry>();
  for (const e of plan.entries) map.set(`${e.beat}\u0000${e.actor}`, e);
  const entries = [...map.values()].map((e) => ({ beat: e.beat, actor: e.actor, action: e.action }));
  entries.sort(cmpEntry);
  return { levelId: plan.levelId, entries };
}

/** (beat, actor) 의 행동을 설정. null = 삭제 */
export function setAction(plan: Plan, beat: number, actor: ActorId, action: Action | null): Plan {
  const entries = plan.entries.filter((e) => !(e.beat === beat && e.actor === actor));
  if (action) entries.push({ beat, actor, action });
  return normalizePlan({ levelId: plan.levelId, entries });
}

export function getAction(plan: Plan, beat: number, actor: ActorId): Action | undefined {
  let found: Action | undefined;
  for (const e of plan.entries) if (e.beat === beat && e.actor === actor) found = e.action;
  return found;
}

/** afterBeat 보다 뒤의 항목을 지운다 (beat ≤ afterBeat 만 남김) */
export function truncatePlan(plan: Plan, afterBeat: number): Plan {
  return normalizePlan({ levelId: plan.levelId, entries: plan.entries.filter((e) => e.beat <= afterBeat) });
}

/** 안정적 JSON (beat, actor 정렬, 키 정렬) */
export function serializePlan(plan: Plan): string {
  return stableStringify(normalizePlan(plan));
}

export function parsePlan(json: string): Plan {
  const raw: unknown = JSON.parse(json);
  if (!raw || typeof raw !== 'object') throw new Error('계획 형식 오류: 객체가 아님');
  const o = raw as { levelId?: unknown; entries?: unknown };
  if (typeof o.levelId !== 'string') throw new Error('계획 형식 오류: levelId 없음');
  if (!Array.isArray(o.entries)) throw new Error('계획 형식 오류: entries 없음');
  const entries: PlanEntry[] = [];
  for (const e of o.entries as unknown[]) {
    if (!e || typeof e !== 'object') throw new Error('계획 형식 오류: 항목');
    const x = e as { beat?: unknown; actor?: unknown; action?: unknown };
    if (typeof x.beat !== 'number' || !Number.isInteger(x.beat)) throw new Error('계획 형식 오류: beat');
    if (typeof x.actor !== 'string') throw new Error('계획 형식 오류: actor');
    if (!x.action || typeof x.action !== 'object' || typeof (x.action as { type?: unknown }).type !== 'string') {
      throw new Error('계획 형식 오류: action');
    }
    entries.push({ beat: x.beat, actor: x.actor, action: x.action as Action });
  }
  return normalizePlan({ levelId: o.levelId, entries });
}

/** 한 박의 배우별 행동 (같은 키가 여럿이면 마지막) */
export function actionsForBeat(plan: Plan, beat: number): BeatActions {
  const out: BeatActions = {};
  for (const e of plan.entries) if (e.beat === beat) out[e.actor] = e.action;
  return out;
}

/** 박 → 배우별 행동 색인 (시뮬레이션용) */
export function indexPlan(plan: Plan): Map<number, BeatActions> {
  const m = new Map<number, BeatActions>();
  for (const e of plan.entries) {
    let ba = m.get(e.beat);
    if (!ba) {
      ba = {};
      m.set(e.beat, ba);
    }
    ba[e.actor] = e.action;
  }
  return m;
}

/** 여러 항목을 한 번에 넣은 계획(해법 작성용) */
export function planFrom(levelId: string, items: Array<[number, ActorId, Action]>): Plan {
  return normalizePlan({ levelId, entries: items.map(([beat, actor, action]) => ({ beat, actor, action })) });
}
