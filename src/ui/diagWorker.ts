/**
 * 실패 원인 진단 Worker(11단계 K1, O-46): 실패 패널의 원인·고칠 것 줄(diagnose.ts diagnoseFailure — 100~200ms)을 주 스레드 밖에서 계산한다.
 * 같은 코드(diagnoseFailure 를 그대로 import)·같은 입력이라 줄도 같다(결정적 — 시계·난수 없음, 진단 캐시는 결과가 캐시 이력과 무관).
 *
 * 메시지(주 스레드 → Worker, play.ts DiagWorkerClient):
 *  - { type: 'warm', levelId }  무대에 들어올 때 한 번 — 모듈 적재·레벨 찾기·엔진 JIT 예열(빈 계획 판정 몇 박 + 첫 실패 진단). 답 없음.
 *  - { type: 'diag', id, levelId, plan, reports, failures, struct?, issues?, budget? }  실패 패널의 대기 항목(패널 순서). reports = 판정 보고서 1..실패 박
 *    (주 스레드 판정 캐시 — Worker 에서 다시 판정하면 50~80ms 라 보냄, 구조화 복제 약 0.5ms). 구조 시뮬레이션(struct)·계획 점검(issues)도 주 스레드의
 *    Session 값을 보낸다 — 잰 값: 보내는 비용(주 스레드 구조화 복제) 약 2~4ms·290KB < Worker 다시 계산 13~28ms(차가운 Worker, 헤드리스 Chromium).
 *    빠지면(옛 요청 모양) Worker 가 계획으로 다시 계산한다(play.ts Session.recomputeStruct 와 같은 식이라 같은 값).
 *  - { type: 'cancel', id }  아직 시작하지 않은 그 요청은 계산하지 않는다. 이미 계산 중이면 끝까지 하고 답한다(주 스레드가 요청 id 로 버림).
 * 응답(Worker → 주 스레드): { type: 'diag', id, ok: true, lines: DiagLine[][](failures 순서), ms } / { type: 'diag', id, ok: false, error, ms }.
 * 항목 하나의 진단이 예외를 내면 그 항목은 [] — 주 스레드 동기 경로(play.ts diag)와 같은 처리. 요청 전체가 실패하면 ok:false → 주 스레드가 동기 계산으로 물러섬.
 *
 * 한 번에 한 요청: 주 스레드는 패널마다 줄 채우기를 하나만 두고(새 요청 전에 옛 요청 취소), Worker 는 받은 요청을 바로 계산하지 않고 다음 작업으로
 * 미뤄 그 사이 들어온 더 새 요청·취소가 있으면 낡은 요청을 건너뛴다(가장 새 요청만 계산).
 *
 * 12단계 L7 (a) 미리 진단(같은 스크립트의 둘째 Worker — play.ts prefetchWorker. 패널 Worker 와 따로 두어 낡은 미리 진단이 패널 요청을 막지 않음):
 *  - { type: 'prefetch', id, levelId, plan, from, acked, budget?, base? }  계획이 바뀌면(편집·복원·무대 들어오기 — 짧은 디바운스 뒤)·예측이 낡으면(되감기·'계속 보기')
 *    주 스레드가 보낸다. base = 주 스레드 판정 캐시에 이미 있는 1..k박 보고서·k박 끝 상태(패널 요청이 보고서를 보내는 것과 같은 까닭 — 같은 값).
 *    Worker 가 계획을 k+1박(base 없으면 0박)부터 한 박씩 판정해(play.ts Session.computeNext 와 같은 식 — stepBeat·actionsForBeat) from 박 이후 처음 실패 패널이 뜨는 박
 *    (a11y.ts nextPanel — afterBeat 와 같은 규칙: acked = '계속 보기'로 받아들인 실패 키)을 찾고, 그 박의 대기 항목(panelPending — 캐시 없음)을
 *    패널 Worker 와 같은 입력(판정 보고서 1..실패 박·구조 시뮬레이션·계획 점검·예산)으로 진단한다.
 *    응답 { type: 'prefetch', id, ok, beat(null = 패널 없음), failures, key(a11y.ts prefetchKey), lines, ms, simMs, structMs, diagMs }.
 *    단계(판정 16박·구조·항목 하나)마다 다음 작업으로 넘겨, 그 사이 온 취소·더 새 미리 진단이면 낡은 계산을 버린다(응답 없음). 패널 요청(diag)이 오면 먼저 계산한다.
 *  - { type: 'ping', id } → { type: 'pong', id }  (12단계 L7 (b)) 응답 기한을 넘긴 뒤 새 Worker 가 살아 있는지 확인 — 답할 때까지 주 스레드는 동기 경로.
 * 14단계 N3 (a) 대칭 경합: 미리 진단 Worker 도 진단 요청({ type: 'diag' })을 받는다 — miss 패널의 패널 Worker 요청이 기한(PREFETCH_RACE_MS)을 넘기면 주 스레드가 같은 요청을
 *  이쪽에도 보낸다. 메시지 처리는 위와 같다(진단 요청이 미리 진단보다 먼저, 가장 새 요청만, 취소는 같은 id 만 — 요청 id 는 두 Worker 가 같이 쓰는 증가 수라 겹치지 않음).
 */
import { actionsForBeat, emptyPlan, initialState, planIssues, simulate, stepBeat } from '../core';
import type { BeatReport, FailRecord, Plan, PlanIssue, SimResult, SimState } from '../core/types';
import { getLevel } from '../levels';
import { nextPanel, prefetchKey, prefetchPlanKey } from './a11y';
import { diagnoseFailure, type DiagLine } from './diagnose';

export interface DiagWarmRequest {
  type: 'warm';
  levelId: string;
}

export interface DiagRequest {
  type: 'diag';
  id: number;
  levelId: string;
  plan: Plan;
  reports: readonly BeatReport[];
  failures: FailRecord[];
  /** 주 스레드의 구조 시뮬레이션·계획 점검(Session.struct·issues — 계획에서 나온 같은 값). 없으면 Worker 가 계획으로 다시 계산 */
  struct?: SimResult;
  issues?: PlanIssue[];
  /** 패널 예산 덮어쓰기(검수 훅 __game.diagBudget — K2 예산 측정용). 없으면 DIAG_PANEL_BUDGET */
  budget?: number;
}

export interface DiagCancel {
  type: 'cancel';
  id: number;
}

/** (12단계 L7 (a)) 미리 진단 요청 — 계획의 from 박 이후 첫 실패 패널을 판정·진단해 둔다 */
export interface DiagPrefetchRequest {
  type: 'prefetch';
  id: number;
  levelId: string;
  plan: Plan;
  /** 이 박부터(보낼 때의 커서 + 1) 패널이 뜨는 첫 박을 찾는다 */
  from: number;
  /** '계속 보기'로 받아들인 실패 키(a11y.ts failAckKey) — 그 실패만 있는 박에서는 멈추지 않음(afterBeat) */
  acked: string[];
  /** 패널 예산 덮어쓰기(검수 훅) — 패널 요청과 같음 */
  budget?: number;
  /**
   * 주 스레드가 이미 판정한 앞부분(play.ts Session 판정 캐시): reports = 1..k박 보고서, state = k박 끝 상태. 있으면 Worker 는 k+1박부터만 판정한다
   * (패널 요청이 판정 보고서를 보내는 것과 같은 까닭 — 같은 stepBeat 결과라 같은 값, 다시 판정하는 50~170ms 를 아낌). 없거나 모양이 다르면 0박부터.
   */
  base?: { reports: BeatReport[]; state: SimState };
}

/** (12단계 L7 (b)) 살아 있는지 확인 */
export interface DiagPing {
  type: 'ping';
  id: number;
}

export type DiagWorkerIn = DiagWarmRequest | DiagRequest | DiagCancel | DiagPrefetchRequest | DiagPing;

export interface DiagResponse {
  type: 'diag';
  id: number;
  ok: boolean;
  lines?: DiagLine[][];
  error?: string;
  /** Worker 안 계산 시간(ms, 구조 시뮬레이션 포함) — 계측만 */
  ms: number;
  /** 그중 구조 시뮬레이션·계획 점검(같은 계획이면 0에 가까움) — 계측만 */
  structMs?: number;
}

/** (12단계 L7 (a)) 미리 진단 응답. beat = null 이면 from 이후 패널이 뜨지 않음(줄 없음) */
export interface DiagPrefetchResponse {
  type: 'prefetch';
  id: number;
  ok: boolean;
  beat: number | null;
  /** 그 박의 대기 항목(패널 순서) */
  failures?: FailRecord[];
  /** a11y.ts prefetchKey — 주 스레드가 같은 식으로 다시 만들어 맞춰 봄(어긋나면 쓰지 않음) */
  key?: string;
  lines?: DiagLine[][];
  error?: string;
  /** Worker 안 시간(ms, 계측만): 전체(단계 사이 쉼 제외)·판정·구조·진단 */
  ms: number;
  simMs?: number;
  structMs?: number;
  diagMs?: number;
}

export interface DiagPong {
  type: 'pong';
  id: number;
}

export type DiagWorkerOut = DiagResponse | DiagPrefetchResponse | DiagPong;

/** 같은 계획의 구조 시뮬레이션·계획 점검(마지막 하나만 둠 — '계속 보기' 뒤 다음 패널은 같은 계획) */
let structMemo: { key: string; struct: SimResult; issues: PlanIssue[] } | null = null;

function structFor(levelId: string, plan: Plan): { struct: SimResult; issues: PlanIssue[] } {
  const key = `${levelId}|${JSON.stringify(plan.entries)}`;
  if (structMemo && structMemo.key === key) return structMemo;
  const level = getLevel(levelId);
  structMemo = { key, struct: simulate(level, plan, { judge: false }), issues: planIssues(level, plan) };
  return structMemo;
}

/**
 * 요청 하나 계산(순수 — 테스트가 그대로 부름). 항목은 패널 순서로 계산한다: diagnoseFailure 는 같은 박의 앞선 실패를 먼저 진단해
 * 패널 공유 예산을 같은 순서로 쓰므로 어느 순서로 불러도 같지만, 앞 항목의 계산이 뒤 항목의 캐시가 된다.
 */
export function computeDiag(req: DiagRequest): DiagResponse {
  const t0 = performance.now();
  try {
    const level = getLevel(req.levelId);
    const { struct, issues } = req.struct && req.issues ? { struct: req.struct, issues: req.issues } : structFor(req.levelId, req.plan);
    const structMs = performance.now() - t0;
    const opts = typeof req.budget === 'number' ? { budget: req.budget } : {};
    const lines = req.failures.map((f) => {
      try {
        return diagnoseFailure(level, f, { reports: req.reports, struct, plan: req.plan, issues }, opts);
      } catch {
        return [];
      }
    });
    return { type: 'diag', id: req.id, ok: true, lines, ms: performance.now() - t0, structMs };
  } catch (e) {
    return { type: 'diag', id: req.id, ok: false, error: String(e), ms: performance.now() - t0 };
  }
}

/** 예열: 레벨 찾기 + 빈 계획 판정(첫 실패 박까지, 최대 20박) + 그 실패 진단 — 엔진·진단 코드의 첫 실행 비용을 첫 패널 전에 낸다 */
export function warmUp(levelId: string): void {
  try {
    const level = getLevel(levelId);
    const plan = emptyPlan(level.id);
    const full = simulate(level, plan, { untilBeat: Math.min(20, level.totalBeats) });
    const f = full.reports.flatMap((r) => r.failures)[0];
    if (!f) return;
    const { struct, issues } = structFor(level.id, plan);
    diagnoseFailure(level, f, { reports: full.reports.slice(0, f.beat), struct, plan, issues });
  } catch {
    // 예열 실패는 무시(진단 요청은 따로 계산·오류 처리)
  }
}

/**
 * Worker 의 '다음에 계산할 요청' 갱신(순수 — 테스트): 새 진단 요청은 아직 시작하지 않은 옛 요청을 밀어낸다(가장 새 요청만 — 주 스레드에는 패널 줄 채우기가
 * 하나뿐이라 옛 요청은 이미 취소된 것), 취소는 그 id 가 아직 대기 중일 때만 지운다, 예열은 대기 요청을 건드리지 않는다.
 */
export function nextPending(next: DiagRequest | null, m: DiagWorkerIn): DiagRequest | null {
  if (m.type === 'diag') return m;
  if (m.type === 'cancel') return next && next.id === m.id ? null : next;
  return next;
}

/** (12단계 L7 (a)) 미리 진단 자리 갱신(순수 — 테스트): 새 미리 진단이 옛 것을 밀어내고, 취소는 같은 id 만. 패널 요청·예열·ping 은 건드리지 않음 */
export function nextPrefetch(next: DiagPrefetchRequest | null, m: DiagWorkerIn): DiagPrefetchRequest | null {
  if (m.type === 'prefetch') return m;
  if (m.type === 'cancel') return next && next.id === m.id ? null : next;
  return next;
}

/**
 * 미리 진단 계산(12단계 L7 (a)) — 단계마다 yield(판정 16박마다·구조·항목 하나마다): Worker 는 그 사이 온 취소·새 요청을 보고 낡은 계산을 버린다.
 * 판정은 play.ts Session.computeNext 와 같은 식(0박 상태부터 stepBeat(level, prev, actionsForBeat(plan, b), { judge: true }) 한 박씩) — 패널의 판정 보고서와 같은 값.
 * 진단 입력도 패널(computeDiag·play.ts diag)과 같다: 판정 보고서 1..실패 박, 구조 시뮬레이션·계획 점검(structFor = Session.recomputeStruct 와 같은 식), 예산.
 */
export function* prefetchSteps(req: DiagPrefetchRequest): Generator<void, DiagPrefetchResponse, void> {
  let busy = 0;
  let t = performance.now();
  const lap = () => {
    const now = performance.now();
    const d = now - t;
    busy += d;
    return d;
  };
  const pause = () => {
    lap();
  };
  const resume = () => {
    t = performance.now();
  };
  try {
    const level = getLevel(req.levelId);
    const planKey = prefetchPlanKey(req.plan);
    if (planKey === null) return { type: 'prefetch', id: req.id, ok: false, beat: null, error: '정규화 꼴이 아닌 계획', ms: lap() };
    const acked = new Set(req.acked);
    let st = initialState(level);
    const reports: BeatReport[] = [];
    let found: { beat: number; failures: FailRecord[] } | null = null;
    let simMs = 0;
    // 주 스레드가 판정해 둔 앞부분(1..k박)이 있으면 그 뒤부터 — 그 안에서 패널이 뜨는 박이 있으면(from ≤ b ≤ k) 판정 없이 찾음
    const base = req.base;
    let start = 1;
    if (base && Array.isArray(base.reports) && base.state && base.reports.length <= level.totalBeats && base.reports.every((r, i) => r && r.beat === i + 1)) {
      reports.push(...base.reports);
      st = base.state;
      start = base.reports.length + 1;
      found = nextPanel(reports, req.from, acked);
    }
    for (let b = start; !found && b <= level.totalBeats; b++) {
      const t0 = performance.now();
      const { state, report } = stepBeat(level, st, actionsForBeat(req.plan, b), { judge: true });
      st = state;
      reports.push(report);
      simMs += performance.now() - t0;
      if (b >= req.from) {
        found = nextPanel([report], 1, acked);
        if (found) break;
      }
      if (b % 16 === 0) {
        pause();
        yield;
        resume();
      }
    }
    if (!found) return { type: 'prefetch', id: req.id, ok: true, beat: null, ms: busy + lap(), simMs };
    const { beat, failures } = found;
    // 진단 입력 = 판정 보고서 1..실패 박(패널과 같음 — 앞부분을 받아 k > 실패 박이어도 잘라 씀)
    if (reports.length > beat) reports.length = beat;
    const key = prefetchKey({ levelId: level.id, planKey, beat, failures, budget: req.budget });
    pause();
    yield;
    resume();
    const t1 = performance.now();
    const { struct, issues } = structFor(level.id, req.plan);
    const structMs = performance.now() - t1;
    const opts = typeof req.budget === 'number' ? { budget: req.budget } : {};
    const lines: DiagLine[][] = [];
    let diagMs = 0;
    for (const f of failures) {
      pause();
      yield;
      resume();
      const t2 = performance.now();
      try {
        lines.push(diagnoseFailure(level, f, { reports, struct, plan: req.plan, issues }, opts));
      } catch {
        lines.push([]);
      }
      diagMs += performance.now() - t2;
    }
    return { type: 'prefetch', id: req.id, ok: true, beat, failures, key, lines, ms: busy + lap(), simMs, structMs, diagMs };
  } catch (e) {
    return { type: 'prefetch', id: req.id, ok: false, beat: null, error: String(e), ms: busy + lap() };
  }
}

/** 미리 진단을 한 번에 끝까지(순수 — 테스트·비교용, Worker 는 단계마다 쉼) */
export function computePrefetch(req: DiagPrefetchRequest): DiagPrefetchResponse {
  const it = prefetchSteps(req);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

// ── Worker 안에서만: 메시지 처리 ──
interface WorkerScope {
  postMessage(m: DiagWorkerOut): void;
  onmessage: ((e: MessageEvent<DiagWorkerIn>) => void) | null;
}
const scope = globalThis as unknown as WorkerScope & { WorkerGlobalScope?: unknown; document?: unknown };
if (typeof scope.WorkerGlobalScope !== 'undefined' && typeof scope.document === 'undefined') {
  let next: DiagRequest | null = null;
  /** (12단계 L7) 아직 시작하지 않은 미리 진단(가장 새 것 하나)·계산 중인 미리 진단(단계 사이) */
  let nextPf: DiagPrefetchRequest | null = null;
  let running: { id: number; it: Generator<void, DiagPrefetchResponse, void>; canceled: boolean } | null = null;
  let scheduled = false;
  const kick = () => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(run, 0);
  };
  const run = () => {
    scheduled = false;
    // 패널 요청이 먼저(11단계 K1 그대로 — 한 번에 계산)
    const req = next;
    next = null;
    if (req) {
      scope.postMessage(computeDiag(req));
      if (running || nextPf) kick();
      return;
    }
    // 계산 중인 미리 진단: 취소됐거나 더 새 미리 진단이 와 있으면 버림(응답 없음 — 주 스레드는 이미 그 요청을 놓음)
    if (running && (running.canceled || nextPf)) running = null;
    if (!running && nextPf) {
      running = { id: nextPf.id, it: prefetchSteps(nextPf), canceled: false };
      nextPf = null;
    }
    if (!running) return;
    const r = running.it.next();
    if (r.done) {
      running = null;
      scope.postMessage(r.value);
      if (nextPf) kick();
      return;
    }
    kick();
  };
  scope.onmessage = (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'ping') {
      scope.postMessage({ type: 'pong', id: m.id });
      return;
    }
    if (m.type === 'warm') warmUp(m.levelId);
    if (m.type === 'cancel' && running && running.id === m.id) running.canceled = true;
    // 가장 새 요청만 — 아직 시작하지 않은 옛 요청은 버린다(주 스레드에는 패널 줄 채우기가 하나뿐)
    next = nextPending(next, m);
    nextPf = nextPrefetch(nextPf, m);
    if (m.type === 'diag' || m.type === 'prefetch') kick();
  };
}
