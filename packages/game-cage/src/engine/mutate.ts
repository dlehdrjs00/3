/**
 * 상태 변경 도구 — 흔적·맥락 추가(버전·도장), 시험 스냅숏 만들기·복원.
 * 모두 복제본(draft)을 제자리 변경한다.
 */
import type {
  ArtifactId,
  ContextItem,
  GameState,
  PartId,
  Trace,
  TraceKey,
  TraceLocation,
  TrialSnapshot,
} from '../contract.ts';
import { fail, isNewArtifact, nextId, pushFeed } from './util.ts';
import { futureArtifactName } from './text.ts';

/**
 * 흔적 상한(상태 크기 보호).
 *  - 과거의 흔적 동작(makeTrace)은 **같은 흔적 키마다** TRACE_PER_KEY 개까지. 키마다 따로 세므로
 *    한 동작을 아무리 눌러도 다른 흔적(예: 안쪽 그을음)을 남길 자리는 남는다 — 필수 근거를 잃지 않는다.
 *  - 기능 사용이 남기는 흔적(시험 효과)은 동작 상한과 무관하게 남는다(기능이 흔적 때문에 막히면 안 된다).
 *    시험당 효과 흔적은 충전·자원으로 유한하고 되감기로 사라지므로, 전체 상한은 안전장치로만 둔다.
 */
export const TRACE_PER_KEY = 8;
export const TRACE_LIMIT = 30;
/** 효과 흔적까지 포함한 절대 상한(도달 불가한 안전장치) */
export const TRACE_HARD_LIMIT = TRACE_LIMIT + 16;

/** 같은 키의 흔적 수 */
export function traceCount(state: GameState, artifactId: ArtifactId, key: TraceKey): number {
  return state.chapter.artifacts[artifactId]?.traces.filter((t) => t.key === key).length ?? 0;
}

function dustFeed(state: GameState, artifactId: ArtifactId): void {
  const art = state.chapter.artifacts[artifactId];
  if (!art || !art.excavated) return;
  pushFeed(state, 'future', `${futureArtifactName(state, artifactId)}의 먼지가 흐트러졌다 — 다시 조사하면 달라진 점이 보일 것이다.`, 'info');
}

export function addTrace(
  state: GameState,
  artifactId: ArtifactId,
  key: TraceKey,
  partId: PartId,
  label: string,
  source: Trace['source'],
  opts: { effect?: boolean } = {},
): Trace {
  const art = state.chapter.artifacts[artifactId];
  if (!art) fail('invalid_payload', '이 장에 없는 유물이다.');
  const limit = opts.effect ? TRACE_HARD_LIMIT : TRACE_LIMIT;
  if (art.traces.length >= limit) fail('invalid_payload', '이 유물에는 더 흔적을 남길 자리가 없다.');
  art.version += 1;
  art.stamp += 1;
  const location = (key.split('@')[1] ?? 'inner') as TraceLocation;
  const tr: Trace = {
    id: nextId(state, 'trace'),
    artifactId,
    key,
    partId,
    location,
    label,
    chapterId: state.chapter.id,
    createdTick: state.tick,
    layerVersion: art.version,
    source,
  };
  art.traces.push(tr);
  dustFeed(state, artifactId);
  return tr;
}

export function addContext(state: GameState, artifactId: ArtifactId, key: string, label: string, partId: PartId = 'site'): ContextItem {
  const art = state.chapter.artifacts[artifactId];
  if (!art) fail('invalid_payload', '이 장에 없는 유물이다.');
  art.stamp += 1;
  const item: ContextItem = {
    id: nextId(state, 'ctx'),
    artifactId,
    key,
    partId,
    label,
    chapterId: state.chapter.id,
    createdTick: state.tick,
  };
  art.contexts.push(item);
  dustFeed(state, artifactId);
  return item;
}

export function makeSnapshot(state: GameState): TrialSnapshot {
  const ch = state.chapter;
  return structuredClone({
    tick: state.tick,
    world: ch.world,
    artifacts: ch.artifacts as TrialSnapshot['artifacts'],
    debts: ch.debts,
  });
}

function contentKey(a: unknown): string {
  if (!a || typeof a !== 'object') return '';
  const { stamp: _s, ...rest } = a as Record<string, unknown>;
  return JSON.stringify(rest);
}

/**
 * 시험 스냅숏 복원(resetTrial / requestRevision 공통).
 *  - world·artifacts·debts 를 시험 시작 상태로.
 *  - 복원된 유물 stamp = 현재 stamp + 1 (이 장의 새 유물은 항상, 이월 유물은 내용이 달라졌을 때만).
 *  - burn_mark 빚 회수는 미래의 지식(조사)이므로 되감기로 취소되지 않는다.
 */
export function restoreSnapshot(state: GameState): void {
  const ch = state.chapter;
  const trial = ch.trial;
  if (!trial) fail('wrong_phase', '진행 중인 시험이 없다.');
  const snap = structuredClone(trial.snapshot);
  const prevArtifacts = ch.artifacts;
  const prevDebts = ch.debts;

  const restored: GameState['chapter']['artifacts'] = {};
  for (const id of Object.keys(snap.artifacts) as ArtifactId[]) {
    const r = snap.artifacts[id];
    if (!r) continue;
    const cur = prevArtifacts[id];
    if (cur) {
      const changed = contentKey(cur) !== contentKey(r);
      r.stamp = changed || isNewArtifact(ch.id, id) ? Math.max(cur.stamp, r.stamp) + 1 : cur.stamp;
    }
    restored[id] = r;
  }
  ch.artifacts = restored;
  ch.world = snap.world;
  ch.debts = snap.debts.map((d) => {
    if (d.debt.kind === 'burn_mark') {
      const cur = prevDebts.find((p) => p.debt.kind === 'burn_mark');
      if (cur && cur.status === 'resolved') return structuredClone(cur);
    }
    return d;
  });
}
