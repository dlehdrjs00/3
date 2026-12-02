/**
 * QA 용 디버그 훅: window.__game
 * 화면 상태를 읽고 같은 Session(같은 stepBeat 캐시)을 조작한다. 결과는 구조적 복제본(JSON)으로 돌려준다.
 */
import { parsePlan, simulate } from '../core';
import type { Action, ActorId, BeatReport, Outcome, Plan, SimState } from '../core/types';
import { SOLUTIONS } from '../levels';
import type { App } from './app';
import { BackstageLayout } from './backstage';
import { diagnoseFailure } from './diagnose';
import { planGoals } from './goals';
import type { Target } from './labels';

export interface GameDebug {
  levelId(): string | null;
  beat(): number | null;
  state(): SimState | null;
  report(n: number): BeatReport | null;
  plan(): Plan | null;
  setPlan(plan: string | Plan): boolean;
  schedule(beat: number, actorId: ActorId, action: Action | null): Array<{ beat: number; actorId: string; reason: string; message: string }>;
  step(): BeatReport | null;
  rewind(): number | null;
  play(): void;
  pause(): void;
  load(levelId: string): boolean;
  outcome(): Outcome | null;
  // 보조
  goto(n: number): number | null;
  playing(): boolean;
  levels(): string[];
  ui(): Record<string, unknown> | null;
  select(actorId: ActorId | null): void;
  planBeat(n?: number): number | null;
  /** 무대 뒤 대상의 화면 좌표(탭 위치) */
  point(t: Target): { x: number; y: number } | null;
  /** 지금 강조된 후보 대상 */
  targets(): Target[];
  /** 현재 레벨의 저장된 해법(참조·대조군) */
  solutions(): Array<{ id: string; name: string; expect: 'pass' | 'fail'; plan: Plan }>;
  /** (추가) 할 일 점검표 — 화면 도크·소개 카드와 같은 내용 */
  goals(): Array<{ key: string; text: string; done: boolean; bad: boolean }>;
  /** (추가) 첫 실패(또는 n번째)의 원인·고칠 것 줄 — 실패 패널과 같은 내용. 판정은 그 실패 박까지 계산한다 */
  diagnose(index?: number): Array<{ kind: 'cause' | 'fix'; text: string; beat: number | null; actorId: string | null }>;
  /** (추가) 무대 뒤 상세 줄·숨긴 이름표 수 */
  backstage(): { detail: string; cellW: number; cellH: number } | null;
  /** (추가) 세 패널의 지금 화면 가시 비율 0~1(스크롤 없이, 고정 도크에 가린 부분 제외). timeline = max(전체, 미니) */
  panelsVisible(): { screen: number; backstage: number; timeline: number; timelineFull: number; timelineMini: number; mode: string } | null;
  /** (6단계) 플레이 화면 안 inert 요소 수 — 모달 창이 떠 있으면 배경 묶음 수(> 0), 닫히면 0(O-18) */
  inertCount(): number | null;
  /**
   * (9단계 H2 지연 측정 보조, 10단계 J7) 실패 원인 패널의 진단 계측: calls = diagnoseFailure 를 실제로 계산한 수(캐시 밖), hits = 캐시 적중 수,
   * ms·lastMs = 계산 시간 합·마지막(ms), lastKey = 마지막 캐시 키.
   * openMs = 마지막 패널을 showFailure 안에서 만드는 데 걸린 시간(호환 유지 — 10단계부터 껍데기만: 미룬 진단·박 진행·그리기 제외, 9단계까지는 진단 포함).
   * shellMs = 클릭(박 진행 시작) → 패널 DOM(껍데기), fillMs = 클릭 → 원인·고칠 것 줄 채움 끝(대기 중 null, 미룬 항목이 없으면 shellMs),
   * deferred = 마지막 패널에서 미룬 항목 수, canceled = 채우기 전에 패널이 닫히거나 바뀌어 취소된 수(누적).
   * reset=true 면 읽은 뒤 수를 0 으로(캐시는 그대로, 대기 중인 채우기는 끝나면 fillMs 를 다시 씀).
   */
  diagStats(reset?: boolean): {
    calls: number;
    hits: number;
    ms: number;
    lastMs: number;
    openMs: number;
    shellMs: number;
    fillMs: number | null;
    deferred: number;
    canceled: number;
    lastKey: string;
    /** (11단계 K1) 마지막 패널 줄을 Worker 로 채웠나(true)·동기 경로(false)·미룬 항목 없음(null) */
    worker: boolean | null;
    /** (11단계 K1) 마지막 Worker 응답의 Worker 안 계산 시간(ms) */
    workerMs: number | null;
    /** (11단계 K1) 그중 Worker 의 구조 시뮬레이션·계획 점검 시간(ms) */
    workerStructMs: number | null;
    /** (11단계 K1) 요청을 보내는(구조화 복제) 주 스레드 시간(ms) */
    postMs: number | null;
    /** (11단계 K1) 받은 줄을 패널에 넣은 주 스레드 시간(ms) */
    applyMs: number | null;
    /** (11단계 K1) 주 스레드에서 diagnoseFailure 를 부른 수(Worker 경로에서는 0 그대로) */
    syncCalls: number;
    workerCalls: number;
    fallbacks: number;
    dropped: number;
    /** (12단계 L7) 마지막 패널의 미리 진단: hit(열 때 바로 채움)·wait(계산 중인 같은 키를 기다려 채움)·miss(지금 경로)·off(꺼짐·Worker 못 씀)·null(대기 항목 없음) */
    pf: 'hit' | 'wait' | 'miss' | 'off' | null;
    /** (13단계 M3) 마지막 패널(wait)에서 기다리던 미리 진단이 기한을 넘겨 패널 경로에도 보낸 때(패널을 연 뒤 ms) — 경합 없음 null */
    raceAt: number | null;
    /** (13단계 M3) 마지막 패널 경합에서 쓴 쪽: prefetch·panel(먼저 온 응답 — 14단계 N3: 미리 진단 Worker·패널 Worker)·sync(동기 경로로 물러섬) — 경합 없음 null */
    raceWin: 'prefetch' | 'panel' | 'sync' | null;
    /** (14단계 N3) 마지막 패널이 경합 상태를 둔 쪽: wait(미리 진단을 기다림 — 13단계 M3)·miss(패널 Worker 요청이 먼저 — 대칭 경합)·null(hit·동기·미리 진단 끔) */
    raceFrom: 'wait' | 'miss' | null;
    /** (14단계 N3 (b)) 마지막 패널의 경합 기한(ms — 처음 기다린 쪽 Worker 를 못 믿으면 0, 아니면 PREFETCH_RACE_MS·diagRace 값) — 경합 상태 없음 null */
    raceLimit: number | null;
    /**
     * (12단계 L7) 미리 진단 누적 계측: sent·done·hits(쓴 횟수)·waits·waitHits(기다림)·misses·mismatches(키 어긋남)·canceled(취소)·dropped·errors·skipped,
     * lastMs·lastSimMs·lastStructMs·lastDiagMs(마지막 미리 진단의 Worker 안 계산 ms — 전체·판정·구조·진단), lastWallMs(보내고 받기까지), lastBeat, postMs,
     * (13단계 M3 경합) races(기한을 넘겨 패널 경로에도 보냄)·raceWinPrefetch·raceWinPanel(먼저 와서 쓴 쪽)·raceSync(동기로 물러섬)·raceLate(진 쪽 응답이 늦게 옴 — 패널에 넣지 않음)·
     * stalls(기한을 넘긴 미리 진단 Worker 가 끝내 답하지 않아 복구),
     * (14단계 N3 대칭 경합) missRaces(miss 패널의 패널 Worker 요청이 기한을 넘겨 미리 진단 Worker 에도 보냄)·missWinPanel·missWinPrefetch·missSync·missLate·
     * panelStalls(기한을 넘긴 패널 Worker 가 끝내 답하지 않아 복구)·fastRaces(처음 기다린 쪽 Worker 를 못 믿어 기한 0 으로 바로 경합 — wait·miss 합)
     */
    prefetch: Record<string, number | null>;
  } | null;
  /**
   * (11단계 K1) 진단 경로·Worker 상태: route 'worker'|'sync', broken(만들기 실패·오류 뒤), disabled(이 훅으로 끔), created·errors·timeouts(누적),
   * (14단계 N3 (b)) distrusted(멈춤 판정 뒤 아직 계산 요청에 기한 안에 답한 적 없음 — 이 Worker 를 처음 기다리는 패널은 경합 기한 0)·stalls(빚진 답을 끝내 받지 못해 복구),
   * budget(패널 예산 덮어쓰기, null = DIAG_PANEL_BUDGET). on 을 주면 Worker 경로를 켜거나 끈다(끄면 10단계 J7 동기 경로 — 같은 줄인지 비교용).
   */
  diagWorker(on?: boolean): ReturnType<import('./play').PlayScreen['diagWorkerInfo']> | null;
  /**
   * (12단계 L7) 미리 진단 상태·켬/끔: on 을 주면 켜거나 끈다(끄면 다음 패널부터 11단계 K1 경로, 켜면 지금 계획으로 다시 미리 진단), clear = 결과 캐시 비움.
   * 돌려주는 값: on·active(쓸 수 있나 — Worker ready·diagWorker 켬)·state(off·debounce·pending·ready·idle)·req(보낸 미리 진단 — id·from·받아들인 실패 수·경과 ms)·
   * pred(마지막 결과 — from·찾은 패널 박)·cache(결과 수)·worker(미리 진단 Worker 상태 — health ready|probing|down|broken·ping 계측·owing(13단계 M3 — 빚진 답 지켜봄)·stalls)·
   * stats(= diagStats().prefetch)·race(13단계 M3 — limitMs 기한·fill 지금 패널의 경합 상태 wait|race|panel|done|null·raced·raceId·waitMs 연 뒤 ms·last 마지막 경합 {prefetchId, panelId, win, from};
   * 14단계 N3 — fill 에 miss|raceMiss|alt 더함, from 지금 패널 wait|miss|null·altId 미리 진단 Worker 에 보낸 경합 진단 요청 id·limitNow 이 패널에 건 기한·
   * next {wait, miss} 지금 처음 기다리면 걸 기한(못 믿는 Worker 면 0)·distrusted {panel, prefetch} 멈춤 판정 뒤 아직 제때 답한 적 없음)
   */
  diagPrefetch(on?: boolean, opts?: { clear?: boolean }): ReturnType<import('./play').PlayScreen['diagPrefetchInfo']> | null;
  /**
   * (11단계 K1 검수) 실패 패널 줄을 넣기 전에 ms 만큼 더 기다리게 함(0 = 없음, 최대 10초) — '원인 계산 중…'이 보이는 동안의 탭·클릭·키를
   * 사람 반응 시간(100~500ms)으로 점검하는 e2e 용. Worker·동기 경로 모두. 돌려주는 값 = 지금 값. 페이지를 새로 열면 0.
   */
  diagHold(ms?: number): number | null;
  /**
   * (13단계 M3 측정) 미리 진단 기한(ms — 기다리던 미리 진단을 보낸 지 이만큼 지나도 답이 없으면 같은 대기 항목을 패널 Worker 에도 보내 먼저 온 결과를 씀 —
   * 14단계 N3: miss 패널의 패널 Worker 요청에도 같은 기한으로 미리 진단 Worker 에 보냄. 처음 기다리는 쪽 Worker 를 못 믿으면 이 값과 무관하게 0)
   * 덮어쓰기. ms 없음 = 읽기만, null = 기본(PREFETCH_RACE_MS). 어느 결과를 쓸지만 바뀌고 줄은 같다. 돌려주는 값 = 지금 값. 페이지를 새로 열면 기본
   */
  diagRace(ms?: number | null): number | null;
  /** (11단계 K2 측정) 패널 예산 덮어쓰기 — n = 가중 진행 박(48·64·96 …), null = 기본(DIAG_PANEL_BUDGET). 진단 캐시를 비운다. 돌려주는 값 = 지금 덮어쓰기 */
  diagBudget(n?: number | null): number | null;
  /**
   * (11단계 K1) 주 스레드 긴 작업(PerformanceObserver 'longtask', > 50ms) 기록 — 페이지를 연 뒤(또는 reset 뒤)부터. start·duration = performance.now 기준 ms.
   * 관측기는 작업이 끝난 뒤 비동기로 알리므로 잴 구간이 끝나고 한두 프레임 뒤에 읽는다. 브라우저가 longtask 를 지원하지 않으면 supported=false.
   */
  longTasks(reset?: boolean): { supported: boolean; tasks: Array<{ start: number; duration: number; name: string }> };
}

/** 주 스레드 긴 작업 기록(11단계 K1 — 검수 관측용, 화면·진단과 무관) */
const longTaskLog: { supported: boolean; tasks: Array<{ start: number; duration: number; name: string }> } = { supported: false, tasks: [] };
function observeLongTasks(): void {
  try {
    const types = (PerformanceObserver as unknown as { supportedEntryTypes?: readonly string[] }).supportedEntryTypes ?? [];
    if (!types.includes('longtask')) return;
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        longTaskLog.tasks.push({ start: e.startTime, duration: e.duration, name: e.name });
        if (longTaskLog.tasks.length > 500) longTaskLog.tasks.shift();
      }
    });
    po.observe({ type: 'longtask', buffered: true });
    longTaskLog.supported = true;
  } catch {
    longTaskLog.supported = false;
  }
}

function copy<T>(x: T): T {
  return x === undefined ? (null as T) : (JSON.parse(JSON.stringify(x)) as T);
}

export function installDebug(app: App): void {
  observeLongTasks();
  const p = () => app.play;
  const api: GameDebug = {
    levelId: () => p()?.level.id ?? null,
    beat: () => p()?.session.cursor ?? null,
    state: () => (p() ? copy(p()!.session.state) : null),
    report: (n) => (p() ? copy(p()!.reportAt(n) ?? null) : null),
    plan: () => (p() ? copy(p()!.session.plan) : null),
    setPlan: (plan) => {
      const ps = p();
      if (!ps) return false;
      const pl = typeof plan === 'string' ? parsePlan(plan) : parsePlan(JSON.stringify(plan));
      if (pl.levelId !== ps.level.id) {
        app.startLevel(pl.levelId, { plan: pl, tutorial: false, briefing: false, focusEntry: false });
        return !!app.play;
      }
      ps.pause();
      ps.session.setPlan(pl, 1);
      ps.session.goto(0);
      return true;
    },
    schedule: (beat, actorId, action) => {
      const ps = p();
      if (!ps) return [];
      ps.scheduleAt(beat, actorId, action);
      return copy(ps.session.issuesAt(beat, actorId));
    },
    step: () => {
      const ps = p();
      if (!ps) return null;
      ps.pause();
      return copy(ps.step());
    },
    rewind: () => {
      const ps = p();
      if (!ps) return null;
      ps.rewind();
      return ps.session.cursor;
    },
    play: () => p()?.play(),
    pause: () => p()?.pause(),
    load: (levelId) => {
      if (!app.level(levelId)) return false;
      app.startLevel(levelId, { tutorial: false, resume: false, briefing: false, focusEntry: false });
      return true;
    },
    outcome: () => {
      const ps = p();
      if (!ps) return null;
      return copy(simulate(ps.level, ps.session.plan).outcome);
    },
    goto: (n) => {
      const ps = p();
      if (!ps) return null;
      ps.pause();
      ps.session.goto(n);
      return ps.session.cursor;
    },
    playing: () => !!p()?.playing,
    levels: () => app.levels.map((l) => l.id),
    ui: () => {
      const ps = p();
      if (!ps) return null;
      return {
        selectedActor: ps.selectedActor,
        planBeat: ps.session.planBeat,
        cursor: ps.session.cursor,
        guides: ps.guides,
        speed: ps.speed,
        playing: ps.playing,
        locked: ps.session.state.locked,
        computedUntil: ps.session.computedUntil,
        pick: copy(ps.pick),
        failBeat: ps.session.firstFailureBeat(),
        /** (추가) 배치 모드: wide · land(휴대폰 가로) · narrow(세로) */
        mode: ps.mode,
      };
    },
    select: (actorId) => p()?.selectActor(actorId),
    point: (t) => p()?.targetClientPoint(t) ?? null,
    targets: () => copy(p()?.candidateTargets() ?? []),
    solutions: () => {
      const ps = p();
      if (!ps) return [];
      return copy(SOLUTIONS.filter((x) => x.levelId === ps.level.id).map((x) => ({ id: x.id, name: x.name, expect: x.expect, plan: x.plan })));
    },
    goals: () => {
      const ps = p();
      if (!ps) return [];
      return copy(planGoals(ps.level, ps.session.struct).map((g) => ({ key: g.key, text: g.text, done: g.done, bad: g.bad })));
    },
    diagnose: (index = 0) => {
      const ps = p();
      if (!ps) return [];
      const full = simulate(ps.level, ps.session.plan);
      const f = full.outcome.failures[index];
      if (!f) return [];
      return copy(
        diagnoseFailure(ps.level, f, { reports: full.reports, struct: ps.session.struct, plan: ps.session.plan, issues: ps.session.issues }).map((d) => ({
          kind: d.kind,
          text: d.text,
          beat: d.beat,
          actorId: d.actorId,
        })),
      );
    },
    backstage: () => {
      const ps = p();
      if (!ps) return null;
      const detail = document.querySelector('[data-testid=bs-detail]')?.textContent ?? '';
      const r = document.querySelector<HTMLCanvasElement>('[data-testid=backstage]')?.getBoundingClientRect();
      if (!r) return null;
      const L = new BackstageLayout(ps.level, Math.round(r.width), Math.round(r.height));
      return { detail, cellW: Math.round(L.cellW), cellH: Math.round(L.cellH) };
    },
    panelsVisible: () => p()?.panelsVisible() ?? null,
    inertCount: () => p()?.inertCount() ?? null,
    diagStats: (reset = false) => {
      const ps = p();
      if (!ps) return null;
      const st = ps.diagStats;
      const out = { ...st };
      if (reset) {
        Object.assign(st, { calls: 0, hits: 0, ms: 0, lastMs: 0, openMs: 0, shellMs: 0, fillMs: null, deferred: 0, canceled: 0 });
        Object.assign(st, { worker: null, workerMs: null, workerStructMs: null, postMs: null, applyMs: null, syncCalls: 0, workerCalls: 0, fallbacks: 0, dropped: 0 });
        ps.resetPrefetchStats();
      }
      return out as unknown as ReturnType<GameDebug['diagStats']>;
    },
    diagPrefetch: (on, opts) => {
      const ps = p();
      if (!ps) return null;
      if (typeof on === 'boolean') ps.setDiagPrefetch(on, !!opts?.clear);
      else if (opts?.clear) ps.setDiagPrefetch(ps.diagPrefetchInfo().on, true);
      return ps.diagPrefetchInfo();
    },
    diagWorker: (on) => {
      const ps = p();
      if (!ps) return null;
      if (typeof on === 'boolean') ps.setDiagWorker(on);
      return ps.diagWorkerInfo();
    },
    diagHold: (ms) => {
      const ps = p();
      if (!ps) return null;
      return ps.setDiagHold(ms);
    },
    diagRace: (ms) => {
      const ps = p();
      if (!ps) return null;
      return ps.setDiagRace(ms);
    },
    diagBudget: (n) => {
      const ps = p();
      if (!ps) return null;
      if (n !== undefined) ps.setDiagBudget(n);
      return ps.diagWorkerInfo().budget;
    },
    longTasks: (reset = false) => {
      const out = { supported: longTaskLog.supported, tasks: longTaskLog.tasks.map((t) => ({ ...t })) };
      if (reset) longTaskLog.tasks.length = 0;
      return out;
    },
    planBeat: (n) => {
      const ps = p();
      if (!ps) return null;
      if (n !== undefined) ps.setPlanBeat(n);
      return ps.session.planBeat;
    },
  };
  (window as unknown as { __game: GameDebug }).__game = api;
}
