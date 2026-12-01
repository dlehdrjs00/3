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
 */
import { emptyPlan, planIssues, simulate } from '../core';
import type { BeatReport, FailRecord, Plan, PlanIssue, SimResult } from '../core/types';
import { getLevel } from '../levels';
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

export type DiagWorkerIn = DiagWarmRequest | DiagRequest | DiagCancel;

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

// ── Worker 안에서만: 메시지 처리 ──
interface WorkerScope {
  postMessage(m: DiagResponse): void;
  onmessage: ((e: MessageEvent<DiagWorkerIn>) => void) | null;
}
const scope = globalThis as unknown as WorkerScope & { WorkerGlobalScope?: unknown; document?: unknown };
if (typeof scope.WorkerGlobalScope !== 'undefined' && typeof scope.document === 'undefined') {
  let next: DiagRequest | null = null;
  let scheduled = false;
  const run = () => {
    scheduled = false;
    const req = next;
    next = null;
    if (req) scope.postMessage(computeDiag(req));
  };
  scope.onmessage = (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'warm') warmUp(m.levelId);
    // 가장 새 요청만 — 아직 시작하지 않은 옛 요청은 버린다(주 스레드에는 패널 줄 채우기가 하나뿐)
    next = nextPending(next, m);
    if (m.type === 'diag' && !scheduled) {
      scheduled = true;
      setTimeout(run, 0);
    }
  };
}
