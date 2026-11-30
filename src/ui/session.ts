/**
 * 한 판의 진행 상태(화면과 무관한 순수 로직).
 * - 판정 캐시(jStates/jReports): 한 박 진행·연속 재생·되감기가 모두 같은 stepBeat 결과를 쓴다(R-1.3).
 *   계획이 바뀌면 바뀐 박 이후 캐시를 무효화한다.
 * - 구조 시뮬레이션(struct): 계획 화면의 예측 상태(legalActions 입력)와 자동 연기 표시용(judge=false).
 */
import {
  actionsForBeat,
  computeOutcome,
  emptyPlan,
  initialState,
  isRequiredBeat,
  legalActions,
  planIssues,
  sceneOfState,
  setAction,
  simulate,
  stepBeat,
} from '../core';
import type {
  Action,
  ActorId,
  BeatActions,
  BeatReport,
  LevelData,
  Outcome,
  Plan,
  PlanIssue,
  Scene,
  SimResult,
  SimState,
} from '../core/types';

export interface SessionChange {
  plan?: boolean;
  cursor?: boolean;
}

export interface DisplayOutcome extends Outcome {
  complete: boolean;
}

export interface PreviewResult {
  state: SimState;
  report: BeatReport;
  scene: Scene;
  accepted: boolean;
  message?: string;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export class Session {
  readonly level: LevelData;
  plan: Plan;
  cursor = 0;
  planBeat = 1;
  private jStates: SimState[];
  private jReports: BeatReport[];
  struct!: SimResult;
  issues: PlanIssue[] = [];
  private listeners = new Set<(c: SessionChange) => void>();
  /** 계획이 바뀔 때마다 증가(메모 무효화용) */
  version = 0;
  private legalMemo = new Map<string, Action[]>();
  private previewMemo = new Map<string, PreviewResult | null>();

  constructor(level: LevelData, plan?: Plan | null) {
    this.level = level;
    this.plan = plan && plan.levelId === level.id && Array.isArray(plan.entries) ? plan : emptyPlan(level.id);
    this.jStates = [initialState(level)];
    this.jReports = [];
    this.recomputeStruct();
  }

  get total(): number {
    return this.level.totalBeats;
  }

  on(fn: (c: SessionChange) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(c: SessionChange): void {
    for (const fn of this.listeners) fn(c);
  }

  // ───────────── 판정 캐시 ─────────────

  /** 판정 시뮬레이션으로 계산된 마지막 박 */
  get computedUntil(): number {
    return this.jStates.length - 1;
  }

  /** n박 끝 상태까지 판정 캐시를 채운다(한 박씩 stepBeat). */
  ensure(n: number): void {
    n = clamp(Math.floor(n), 0, this.total);
    while (this.computedUntil < n) this.computeNext();
  }

  private computeNext(): void {
    const b = this.computedUntil + 1;
    const prev = this.jStates[b - 1];
    const { state, report } = stepBeat(this.level, prev, actionsForBeat(this.plan, b), { judge: true });
    this.jStates.push(state);
    this.jReports.push(report);
  }

  /** 화면을 멈추지 않도록 프레임마다 나눠 계산한다. 계획이 바뀌면 중단된다. */
  ensureAsync(n: number, onProgress?: (done: number, target: number) => void): Promise<boolean> {
    n = clamp(Math.floor(n), 0, this.total);
    const planAtStart = this.plan;
    return new Promise((resolve) => {
      const tick = () => {
        if (this.plan !== planAtStart) return resolve(false);
        const t0 = performance.now();
        while (this.computedUntil < n && performance.now() - t0 < 24) this.computeNext();
        onProgress?.(this.computedUntil, n);
        if (this.computedUntil >= n) resolve(true);
        else window.setTimeout(tick, 0);
      };
      tick();
    });
  }

  /** 현재 커서 상태(판정 캐시) */
  get state(): SimState {
    this.ensure(this.cursor);
    return this.jStates[this.cursor];
  }

  stateAt(n: number): SimState {
    n = clamp(n, 0, this.total);
    this.ensure(n);
    return this.jStates[n];
  }

  /** n박 보고서(이미 계산된 경우만) */
  report(n: number): BeatReport | undefined {
    return this.jReports[n - 1];
  }

  reports(): readonly BeatReport[] {
    return this.jReports;
  }

  // ───────────── 구조 시뮬레이션(예측) ─────────────

  recomputeStruct(): void {
    this.version++;
    this.legalMemo.clear();
    this.previewMemo.clear();
    this.struct = simulate(this.level, this.plan, { judge: false });
    this.issues = planIssues(this.level, this.plan);
  }

  /** 계획대로 진행했을 때의 n박 끝 예측 상태(구조) */
  predState(n: number): SimState {
    n = clamp(n, 0, this.total);
    if (n <= this.computedUntil) return this.jStates[n];
    return this.struct.states[Math.min(n, this.struct.states.length - 1)];
  }

  structReport(n: number): BeatReport | undefined {
    return this.struct.reports[n - 1];
  }

  /** 계획 박의 시작 상태(= 계획 박 −1 끝) */
  planStartState(): SimState {
    return this.predState(this.planBeat - 1);
  }

  legal(actorId: ActorId, beat = this.planBeat): Action[] {
    const key = `${actorId}|${beat}`;
    const hit = this.legalMemo.get(key);
    if (hit) return hit;
    const st = this.predState(beat - 1);
    let out: Action[];
    try {
      out = legalActions(this.level, st, actorId, beat);
    } catch {
      out = [];
    }
    this.legalMemo.set(key, out);
    return out;
  }

  /** 필수 박 충돌(R-5.7): 역할 소품을 쥔 배우의 그 역할 필수 박 */
  requiredConflict(actorId: ActorId, beat = this.planBeat): { roleId: string } | null {
    const st = this.predState(beat - 1);
    const a = st.actors[actorId];
    if (!a || !a.boundRole) return null;
    return isRequiredBeat(this.level, a.boundRole, beat) ? { roleId: a.boundRole } : null;
  }

  lockedAt(beat = this.planBeat): boolean {
    if (beat < 1 || beat > this.total) return true;
    return this.predState(beat - 1).locked;
  }

  issuesAt(beat: number, actorId?: ActorId): PlanIssue[] {
    return this.issues.filter((i) => i.beat === beat && (actorId === undefined || i.actorId === actorId));
  }

  // ───────────── 계획 편집 ─────────────

  setPlan(plan: Plan, fromBeat = 1): void {
    this.plan = plan;
    const keep = clamp(fromBeat - 1, 0, this.total);
    if (this.jStates.length > keep + 1) this.jStates.length = keep + 1;
    if (this.jReports.length > keep) this.jReports.length = keep;
    let cursorMoved = false;
    if (this.cursor > keep) {
      this.cursor = keep;
      cursorMoved = true;
    }
    this.recomputeStruct();
    this.emit({ plan: true, cursor: cursorMoved });
  }

  schedule(beat: number, actorId: ActorId, action: Action | null): void {
    if (beat < 1 || beat > this.total) return;
    const next = setAction(this.plan, beat, actorId, action);
    this.setPlan(next, beat);
  }

  // ───────────── 커서 ─────────────

  step(): BeatReport | null {
    if (this.cursor >= this.total) return null;
    this.ensure(this.cursor + 1);
    this.cursor += 1;
    if (this.planBeat <= this.cursor) this.planBeat = Math.min(this.total, this.cursor + 1);
    this.emit({ cursor: true });
    return this.report(this.cursor) ?? null;
  }

  rewind(): boolean {
    if (this.cursor <= 0) return false;
    this.cursor -= 1;
    this.planBeat = Math.min(this.total, this.cursor + 1);
    this.emit({ cursor: true });
    return true;
  }

  goto(n: number): void {
    if (!Number.isFinite(n)) return;
    n = clamp(Math.floor(n), 0, this.total);
    this.ensure(n);
    this.cursor = n;
    this.planBeat = Math.min(this.total, Math.max(1, n + 1));
    this.emit({ cursor: true });
  }

  setPlanBeat(n: number): void {
    this.planBeat = clamp(Math.floor(n), 1, this.total);
    this.emit({});
  }

  // ───────────── 분석 ─────────────

  /** 계산된 박 중 첫 실패 박 */
  firstFailureBeat(from = 1, to = this.computedUntil): number | null {
    for (let n = from; n <= to; n++) {
      const r = this.jReports[n - 1];
      if (r && r.failures.length > 0) return n;
    }
    return null;
  }

  /** 미리보기: 계획 박에 후보 행동을 적용한 다음 박 끝. report 는 엔진 판정(judge=true) 그대로 — 노출·윤곽·큐 예상이 진행 결과와 같은 값 */
  preview(actorId: ActorId, action: Action | null, beat = this.planBeat): PreviewResult | null {
    if (beat < 1 || beat > this.total) return null;
    const key = `${beat}|${action ? actorId + '|' + JSON.stringify(action) : '-'}`;
    if (this.previewMemo.has(key)) return this.previewMemo.get(key) ?? null;
    const res = this.previewUncached(actorId, action, beat);
    if (this.previewMemo.size > 64) this.previewMemo.clear();
    this.previewMemo.set(key, res);
    return res;
  }

  private previewUncached(actorId: ActorId, action: Action | null, beat: number): PreviewResult | null {
    const prev = this.predState(beat - 1);
    const acts: BeatActions = { ...actionsForBeat(this.plan, beat) };
    if (action) acts[actorId] = action;
    try {
      // 판정까지 계산한다(박 하나, 수 ms): 노출은 박 끝 자세가 아니라 네 서브포즈 최대값이라 끝 장면만으로는 예측이 틀릴 수 있다(재감사 R6)
      const { state, report } = stepBeat(this.level, prev, acts, { judge: true });
      const res = report.actions.find((a) => a.actorId === actorId);
      return {
        state,
        report,
        scene: sceneOfState(this.level, state),
        accepted: res ? res.ok : true,
        message: res && !res.ok ? res.message : undefined,
      };
    } catch {
      return null;
    }
  }

  /** 결과(엔진 computeOutcome 을 판정 캐시에 적용). 공연 끝까지 계산된 경우 complete. */
  outcome(): DisplayOutcome {
    const o = computeOutcome(this.level, this.jStates, this.jReports, true);
    return { ...o, complete: this.computedUntil >= this.total };
  }
}
