/** 앱 셸: 첫 화면 ↔ 플레이 화면 전환, 저장 연결 */
import { emptyPlan } from '../core';
import type { LevelData, Plan, SolutionSpec } from '../core/types';
import { LEVELS, SOLUTIONS } from '../levels';
import { clear } from './dom';
import { PlayScreen } from './play';
import { SaveStore } from './save';
import { buildTitle } from './title';

export class App {
  readonly store = new SaveStore();
  readonly root: HTMLElement;
  play: PlayScreen | null = null;
  readonly levels: LevelData[];

  constructor(root: HTMLElement) {
    this.root = root;
    this.levels = [...LEVELS].sort((a, b) => a.order - b.order);
    window.addEventListener('pagehide', () => this.store.flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.store.flush();
    });
  }

  level(id: string): LevelData | undefined {
    return this.levels.find((l) => l.id === id);
  }

  goTitle(): void {
    this.play?.dispose();
    this.play = null;
    clear(this.root);
    document.title = '용은 8시 57분 막차를 탄다';
    this.root.appendChild(
      buildTitle({
        store: this.store,
        levels: this.levels,
        startFirst: () => {
          const first = this.levels.find((l) => l.kind === 'rehearsal') ?? this.levels[0];
          if (first) this.startLevel(first.id, { fresh: true, tutorial: true });
        },
        resume: () => {
          const id = this.store.data.lastLevelId;
          if (id && this.level(id)) this.startLevel(id, { resume: true });
        },
        open: (id) => this.startLevel(id, { resume: true }),
      }),
    );
    window.scrollTo(0, 0);
  }

  startLevel(id: string, opts: { resume?: boolean; tutorial?: boolean; plan?: Plan; fresh?: boolean; briefing?: boolean } = {}): void {
    const lv = this.level(id);
    if (!lv) return;
    this.play?.dispose();
    this.play = null;
    clear(this.root);
    const slot = this.store.slot(id);
    let plan: Plan | null = null;
    let cursor = 0;
    if (opts.plan) plan = opts.plan;
    else if (opts.fresh) plan = emptyPlan(id);
    else if (slot) {
      plan = slot.plan;
      cursor = opts.resume ? slot.cursorBeat : 0;
    }
    const tutorial = opts.tutorial ?? !this.store.data.tutorialDone[id];
    const hasTut = !!lv.tutorial?.length;
    // 안내 단계가 없는 무대(리허설 2·종합 무대)는 처음 들어올 때 소개 카드를 띄운다(QA 훅의 load 는 briefing:false)
    const briefing = opts.briefing ?? (!hasTut && !this.store.data.tutorialDone[id]);
    this.play = new PlayScreen(
      {
        store: this.store,
        goTitle: () => this.goTitle(),
        startLevel: (lid, o) => this.startLevel(lid, o ?? {}),
        nextLevelId: (lid) => {
          const i = this.levels.findIndex((l) => l.id === lid);
          return i >= 0 && i + 1 < this.levels.length ? this.levels[i + 1].id : null;
        },
        // 메뉴의 '참조 해법 불러오기'에는 참조 해법만(대조군·변형은 검수 훅 __game.solutions() 로만)
        solutions: (lid): SolutionSpec[] => SOLUTIONS.filter((s) => s.levelId === lid && s.reference),
        levelExists: (lid) => !!this.level(lid),
      },
      lv,
      { plan, cursor, tutorial: tutorial && hasTut, briefing },
    );
    this.play.mount(this.root);
    this.store.saveSlot(id, this.play.session.plan, cursor);
    document.title = `${lv.title} — 용은 8시 57분 막차를 탄다`;
    window.scrollTo(0, 0);
  }
}
