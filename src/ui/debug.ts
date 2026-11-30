/**
 * QA 용 디버그 훅: window.__game
 * 화면 상태를 읽고 같은 Session(같은 stepBeat 캐시)을 조작한다. 결과는 구조적 복제본(JSON)으로 돌려준다.
 */
import { parsePlan, simulate } from '../core';
import type { Action, ActorId, BeatReport, Outcome, Plan, SimState } from '../core/types';
import { SOLUTIONS } from '../levels';
import type { App } from './app';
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
}

function copy<T>(x: T): T {
  return x === undefined ? (null as T) : (JSON.parse(JSON.stringify(x)) as T);
}

export function installDebug(app: App): void {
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
        app.startLevel(pl.levelId, { plan: pl, tutorial: false });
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
      app.startLevel(levelId, { tutorial: false, resume: false });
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
    planBeat: (n) => {
      const ps = p();
      if (!ps) return null;
      if (n !== undefined) ps.setPlanBeat(n);
      return ps.session.planBeat;
    },
  };
  (window as unknown as { __game: GameDebug }).__game = api;
}
