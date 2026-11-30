/**
 * 플레이 화면: 관객 스크린 · 무대 뒤 · 박자 타임라인 + 배우 초상 · 행동 바 · 진행 조작.
 * 모든 진행(한 박·연속 재생·되감기)은 Session 의 stepBeat 캐시를 쓴다.
 */
import {
  actionsForBeat,
  cellAnchor,
  clockLabel,
  describeAction,
  getAction,
  judgeScene,
  parsePlan,
  rejectMessage,
  sceneAt,
  sceneOfState,
  serializePlan,
  truncatePlan,
  validateAction,
} from '../core';
import type { SceneMasks } from '../core';
import type {
  Action,
  ActionCategory,
  ActorId,
  BeatReport,
  LevelData,
  Plan,
  Scene,
  SimState,
  SolutionSpec,
  Subpose,
  ToolId,
} from '../core/types';
import { click } from './audio';
import { BackstageLayout, dropTarget, drawBackstage, hitTest, targetCenter } from './backstage';
import {
  adjustSubs,
  byCategory,
  canvasTargets,
  emptyPick,
  installSubs,
  matchTarget,
  toolIcon,
  toolTypeLabel,
  visibleCandidates,
  type Pick,
} from './candidates';
import { clear, fitCanvas, h, prefersReducedMotion, replaceChildren, toast } from './dom';
import {
  actionTargets,
  actorShape,
  actorStatus,
  candidateLabel,
  CATEGORY_ICON,
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  categoryOf,
  FAIL_LABEL,
  fix2,
  isExitRef,
  pct,
  roleName,
  sameTarget,
  SHAPE_CHAR,
  targetKey,
  type Target,
} from './labels';
import type { SaveStore } from './save';
import { drawScreen, type FrameKind, type ScreenFrame } from './screenRender';
import { Session } from './session';
import { Timeline } from './timeline';
import { TutorialRunner } from './tutorial';

export interface PlayHost {
  store: SaveStore;
  goTitle(): void;
  startLevel(id: string, opts?: { resume?: boolean; tutorial?: boolean; plan?: Plan }): void;
  nextLevelId(id: string): string | null;
  solutions(levelId: string): SolutionSpec[];
  levelExists(id: string): boolean;
}

interface DragState {
  kind: 'actor' | 'actuator' | 'tool' | 'none';
  id: string; // actorId / toolId
  owner: ActorId | null; // tool 소유 배우
  x0: number;
  y0: number;
  active: boolean;
  pointerId: number;
  ghost: HTMLElement | null;
  over: Target | null;
  action: { actorId: ActorId; action: Action } | null;
  reason: string | null;
  fromCanvas: boolean;
}

const SUB_MS = 260; // 1× 에서 서브포즈 하나의 표시 시간(박당 약 1초)

function isTextInput(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable;
}

export class PlayScreen {
  readonly root: HTMLElement;
  readonly level: LevelData;
  readonly session: Session;
  private host: PlayHost;

  selectedActor: ActorId | null = null;
  pick: Pick = emptyPick();
  pending: Action | null = null;
  private canvasFocus = -1;
  guides: boolean;
  speed: number;
  playing = false;
  anim: { beat: number; q: Subpose } | null = null;
  inspect: { beat: number; q: Subpose } | null = null;
  private failAck = new Set<string>();
  private failPanelBeat: number | null = null;
  private resultShown = false;
  private drag: DragState | null = null;
  private tutorial: TutorialRunner | null = null;
  private playToken = 0;
  private rafId = 0;
  private dirtyDom = true;
  private loading: string | null = null;
  private reduceMotion: boolean;
  private layout: BackstageLayout | null = null;
  private disposed = false;
  private unsub: Array<() => void> = [];

  // DOM refs
  private elClockTime!: HTMLElement;
  private elClockBeat!: HTMLElement;
  private elClockNext!: HTMLElement;
  private elGauge!: HTMLElement;
  private elGaugeFill!: HTMLElement;
  private elGaugeLabel!: HTMLElement;
  private elPortraits!: HTMLElement;
  private screenCanvas!: HTMLCanvasElement;
  private bsCanvas!: HTMLCanvasElement;
  private elFrameLabel!: HTMLElement;
  private elJudge!: HTMLElement;
  private elBsHint!: HTMLElement;
  private elAction!: HTMLElement;
  private elControls!: HTMLElement;
  private elOverlay!: HTMLElement;
  private elInspect!: HTMLElement;
  private btnPlay!: HTMLButtonElement;
  private btnStep!: HTMLButtonElement;
  private btnRewind!: HTMLButtonElement;
  private btnGuides!: HTMLButtonElement;
  private speedBtns: HTMLButtonElement[] = [];
  private timeline!: Timeline;
  private panels: Record<string, HTMLElement> = {};
  private ro: ResizeObserver | null = null;
  private elDock!: HTMLElement;
  private elGrid!: HTMLElement;
  private elBsPanel!: HTMLElement;
  private wideMq: MediaQueryList | null = null;
  private listOpen = false;
  private ghostInfo = new WeakMap<object, string>();

  constructor(host: PlayHost, level: LevelData, opts: { plan?: Plan | null; cursor?: number; tutorial?: boolean }) {
    this.host = host;
    this.level = level;
    this.session = new Session(level, opts.plan ?? null);
    const st = host.store.data.settings;
    this.guides = st.showGuides;
    this.speed = st.speed;
    this.reduceMotion = st.reduceMotion || prefersReducedMotion();
    this.root = this.build();
    this.unsub.push(
      this.session.on((c) => {
        if (c.plan) {
          this.failAck.clear();
          this.resultShown = false;
        }
        this.persist();
        this.invalidate(true);
      }),
    );
    const target = Math.max(0, Math.min(level.totalBeats, opts.cursor ?? 0));
    if (target > 0) {
      this.loading = `이어서 불러오는 중… 0/${target}박`;
      void this.session
        .ensureAsync(target, (d, t) => {
          this.loading = `이어서 불러오는 중… ${d}/${t}박`;
          this.invalidate(true);
        })
        .then((ok) => {
          this.loading = null;
          if (ok) this.session.goto(target);
          this.invalidate(true);
        });
    }
    const tut = level.tutorial;
    if (opts.tutorial && tut && tut.length) this.startTutorial();
    this.invalidate(true);
  }

  // ───────────────────────────── 구성 ─────────────────────────────

  private build(): HTMLElement {
    const L = this.level;
    const home = h('button', { class: 'btn icon', type: 'button', 'aria-label': '처음 화면으로', 'data-testid': 'btn-home' }, '‹');
    home.addEventListener('click', () => this.host.goTitle());
    this.elClockTime = h('span', { class: 'time', 'data-testid': 'clock' });
    this.elClockBeat = h('span', { class: 'beat', 'data-testid': 'beat' });
    this.elClockNext = h('span', { class: 'next' });
    this.elGaugeFill = h('div', { class: 'g-fill' });
    this.elGaugeLabel = h('span', { class: 'g-label' });
    this.elGauge = h(
      'div',
      { class: 'gauge', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(L.suspicionLimit), 'data-testid': 'gauge' },
      h('div', { class: 'g-track' }, this.elGaugeFill, h('div', { class: 'g-limit', title: '한도' })),
      this.elGaugeLabel,
    );
    const top = h(
      'header',
      { class: 'topbar' },
      home,
      h('div', { class: 'tb-title' }, h('strong', null, L.title), L.subtitle ? h('span', null, L.subtitle) : null),
      h('div', { class: 'tb-clock', 'aria-live': 'polite' }, this.elClockTime, this.elClockBeat, this.elClockNext),
      this.elGauge,
    );

    this.elPortraits = h('section', { class: 'portraits', 'aria-label': '배우', 'data-focus': 'portraits' });
    this.elPortraits.style.setProperty('--n-actors', String(Math.max(1, L.actors.length)));
    this.elPortraits.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest('[data-actor]');
      if (b) this.selectActor(b.getAttribute('data-actor'), true);
    });

    // 관객 스크린
    this.screenCanvas = h('canvas', { class: 'screen-canvas', role: 'img', 'aria-label': '관객 스크린', 'data-testid': 'screen' });
    this.btnGuides = h('button', { class: 'btn toggle small guides-btn', type: 'button', 'aria-pressed': 'false', 'data-testid': 'btn-guides' }, '◌ 목표 윤곽');
    this.btnGuides.addEventListener('click', () => this.setGuides(!this.guides));
    this.elFrameLabel = h('span', { class: 'frame-label' });
    this.elJudge = h('div', { class: 'judge-line', 'data-testid': 'judge-line', 'aria-live': 'polite' });
    this.elInspect = h('div', { class: 'inspect-bar', hidden: true });
    const screenPanel = h(
      'section',
      { class: 'panel screen-panel', 'aria-label': '관객 스크린', 'data-focus': 'screen' },
      h('div', { class: 'panel-title slim' }, h('span', null, '관객 스크린'), this.elFrameLabel),
      h('div', { class: 'screen-wrap', style: { aspectRatio: `${L.screen.width} / ${L.screen.height}` } }, this.screenCanvas, this.btnGuides),
      this.elInspect,
      this.elJudge,
    );

    // 무대 뒤
    this.bsCanvas = h('canvas', {
      class: 'bs-canvas',
      tabindex: '0',
      role: 'application',
      'aria-label': '무대 뒤 도면: 배우·칸·장치를 탭하세요. 화살표나 Tab 으로 후보를 고르고 Enter 로 확정',
      'data-testid': 'backstage',
    });
    this.elBsHint = h('span', { class: 'bs-hint' });
    const bsPanel = h(
      'section',
      { class: 'panel backstage-panel', 'aria-label': '무대 뒤', 'data-focus': 'backstage' },
      h('div', { class: 'panel-title slim' }, h('span', null, '무대 뒤 · 위에서 본 도면'), h('span', { class: 'spacer' }), this.elBsHint),
      h('div', { class: 'bs-wrap' }, this.bsCanvas),
    );
    this.bindCanvas();

    // 타임라인
    this.timeline = new Timeline(L, {
      onCell: (beat, actorId) => this.onTimelineCell(beat, actorId),
      onHead: (beat) => this.onHeadCell(beat),
    });

    // 행동 바 + 조작
    this.elAction = h('section', { class: 'action-panel', 'aria-label': '행동', 'data-testid': 'action-panel', 'data-focus': 'workbench' });
    this.elControls = this.buildControls();
    const dock = h('div', { class: 'dock', 'data-testid': 'dock' }, this.elAction, this.elControls);
    this.elDock = dock;

    this.elOverlay = h('div', { class: 'overlay-host' });

    const grid = h('div', { class: 'stage-grid' }, screenPanel, bsPanel, this.timeline.el);
    this.elGrid = grid;
    this.elBsPanel = bsPanel;
    const root = h('div', { class: 'play', 'data-testid': 'play' }, top, this.elPortraits, grid, dock, this.elOverlay);
    this.panels = {
      screen: screenPanel,
      backstage: bsPanel,
      timeline: this.timeline.el,
      portraits: this.elPortraits,
      controls: this.elControls,
      workbench: this.elAction,
    };
    return root;
  }

  private buildControls(): HTMLElement {
    this.btnRewind = h('button', { class: 'btn ctl', type: 'button', 'data-testid': 'btn-rewind', 'aria-label': '직전 박 되감기 (Backspace)' }, h('span', { class: 'ico' }, '⏮'), h('span', null, '되감기'));
    this.btnStep = h('button', { class: 'btn ctl primary', type: 'button', 'data-testid': 'btn-step', 'aria-label': '한 박 진행 (Space)' }, h('span', { class: 'ico' }, '▶'), h('span', null, '한 박'));
    this.btnPlay = h('button', { class: 'btn ctl', type: 'button', 'data-testid': 'btn-play', 'aria-label': '연속 재생 (P)' }, h('span', { class: 'ico' }, '⏵⏵'), h('span', null, '재생'));
    this.btnRewind.addEventListener('click', () => this.rewind());
    this.btnStep.addEventListener('click', () => this.step());
    this.btnPlay.addEventListener('click', () => (this.playing ? this.pause() : this.play()));
    const speeds = h('div', { class: 'seg', role: 'group', 'aria-label': '배속' });
    for (const sp of [1, 2, 4]) {
      const b = h('button', { class: 'btn seg-btn', type: 'button', 'data-testid': `btn-speed-${sp}`, 'aria-pressed': 'false' }, `${sp}×`);
      b.addEventListener('click', () => this.setSpeed(sp));
      this.speedBtns.push(b);
      speeds.appendChild(b);
    }
    const menu = h('button', { class: 'btn ctl', type: 'button', 'data-testid': 'btn-menu', 'aria-label': '메뉴' }, h('span', { class: 'ico' }, '☰'), h('span', null, '메뉴'));
    menu.addEventListener('click', () => this.openMenu());
    return h('nav', { class: 'controls', 'aria-label': '진행 조작', 'data-focus': 'controls' }, this.btnRewind, this.btnStep, this.btnPlay, speeds, menu);
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.root);
    this.ro = new ResizeObserver(() => {
      this.layout = null;
      this.invalidate(false);
      this.tutorial?.position();
    });
    this.ro.observe(this.screenCanvas);
    this.ro.observe(this.bsCanvas);
    const dockRo = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--dock-h', `${Math.ceil(this.elDock.getBoundingClientRect().height)}px`);
      this.tutorial?.position();
    });
    dockRo.observe(this.elDock);
    this.unsub.push(() => dockRo.disconnect());
    const onKey = (e: KeyboardEvent) => this.onKey(e);
    window.addEventListener('keydown', onKey);
    this.unsub.push(() => window.removeEventListener('keydown', onKey));
    const onResize = () => this.tutorial?.position();
    window.addEventListener('resize', onResize);
    this.unsub.push(() => window.removeEventListener('resize', onResize));
    // 넓은 화면: 행동 바를 타임라인 옆 칸으로, 좁은 화면: 아래 도크로
    try {
      this.wideMq = window.matchMedia('(min-width: 760px) and (orientation: landscape), (min-width: 980px)');
    } catch {
      this.wideMq = null;
    }
    const place = () => {
      const wide = !!this.wideMq?.matches;
      if (wide && this.elAction.parentElement !== this.elGrid) {
        this.elGrid.appendChild(this.elAction);
        this.elAction.classList.add('panel', 'in-grid');
      } else if (!wide && this.elAction.parentElement !== this.elDock) {
        this.elDock.insertBefore(this.elAction, this.elControls);
        this.elAction.classList.remove('panel', 'in-grid');
      }
      this.invalidate(true);
    };
    place();
    if (this.wideMq) {
      const mq = this.wideMq;
      mq.addEventListener?.('change', place);
      this.unsub.push(() => mq.removeEventListener?.('change', place));
    }
    if (this.tutorial) this.elDock.prepend(this.tutorial.el);
    this.invalidate(true);
  }

  private isWide(): boolean {
    return !!this.wideMq?.matches;
  }

  /** 좁은 화면에서 행동 바가 열려도 무대 뒤가 보이도록 스크롤 */
  private ensureBackstageVisible(): void {
    if (this.isWide()) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const r = this.elBsPanel.getBoundingClientRect();
        const dockTop = this.elDock.getBoundingClientRect().top;
        if (r.bottom > dockTop - 4) {
          const dy = Math.min(r.bottom - dockTop + 6, Math.max(0, r.top - 4));
          if (dy > 0) window.scrollBy({ top: dy, behavior: this.reduceMotion ? 'auto' : 'smooth' });
        } else if (r.top < 0) {
          window.scrollBy({ top: r.top - 6, behavior: this.reduceMotion ? 'auto' : 'smooth' });
        }
      }),
    );
  }

  dispose(): void {
    this.disposed = true;
    this.pause();
    this.ro?.disconnect();
    for (const u of this.unsub) u();
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.host.store.flush();
    this.root.remove();
  }

  // ───────────────────────────── 상태 도우미 ─────────────────────────────

  private persist(): void {
    this.host.store.saveSlot(this.level.id, this.session.plan, this.session.cursor);
  }

  invalidate(dom: boolean): void {
    if (dom) this.dirtyDom = true;
    if (this.rafId || this.disposed) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0;
      this.renderNow();
    });
  }

  /** 계획 조작 가능 여부 */
  private planningBlocked(): string | null {
    if (this.loading) return this.loading;
    if (this.playing) return '재생 중 — 정지하면 계획할 수 있습니다';
    if (this.session.lockedAt(this.session.planBeat)) return '무대 입력 잠김 — 장치가 공연을 이어갑니다';
    return null;
  }

  private legalNow(): Action[] {
    if (!this.selectedActor || this.planningBlocked()) return [];
    return this.session.legal(this.selectedActor);
  }

  private visibleNow(legal = this.legalNow()): Action[] {
    if (!this.selectedActor) return [];
    return visibleCandidates(this.level, legal, this.pick);
  }

  /** 화면에 그릴 상태(무대 뒤) */
  private viewState(): { state: SimState; banner: string | null } {
    const s = this.session;
    if (this.anim) return { state: s.stateAt(this.anim.beat - 1), banner: `${this.anim.beat}박 진행 중 (${this.anim.q + 1}/4)` };
    if (this.inspect) return { state: s.stateAt(this.inspect.beat - 1), banner: `${this.inspect.beat}박 검사 (${this.inspect.q + 1}/4)` };
    if (!this.playing && s.planBeat - 1 > s.cursor && this.selectedActor) {
      return { state: s.predState(s.planBeat - 1), banner: `${s.planBeat}박 시작 예측(계획대로라면)` };
    }
    return { state: s.state, banner: null };
  }

  private frameKind(): FrameKind {
    const L = this.level;
    const shown = this.anim ? this.anim.beat : this.session.cursor;
    if (L.busBeat !== null && shown >= L.busBeat) return 'bus';
    const st = this.anim ? this.session.stateAt(this.anim.beat - 1) : this.session.state;
    if (st.locked) return 'platform';
    return 'stage';
  }

  // ───────────────────────────── 렌더 ─────────────────────────────

  private renderNow(): void {
    if (this.disposed) return;
    if (this.dirtyDom) {
      this.dirtyDom = false;
      this.renderTop();
      this.renderPortraits();
      this.renderAction();
      this.renderControls();
      this.renderJudgeLine();
      this.timeline.update(this.session, {
        selectedActor: this.selectedActor,
        planBeat: this.session.planBeat,
        cursor: this.session.cursor,
        failBeat: this.failPanelBeat,
        inspectBeat: this.inspect?.beat ?? null,
        locked: this.session.state.locked,
      });
    }
    this.renderScreen();
    this.renderBackstage();
  }

  private renderTop(): void {
    const s = this.session;
    const L = this.level;
    const shownBeat = this.anim ? this.anim.beat : s.cursor;
    this.elClockTime.textContent = clockLabel(L, shownBeat);
    this.elClockBeat.textContent = `${shownBeat}/${L.totalBeats}박`;
    let next = '';
    if (L.busBeat !== null && shownBeat < L.busBeat) next = `막차 ${clockLabel(L, L.busBeat)}까지 ${L.busBeat - shownBeat}박`;
    else if (shownBeat < L.totalBeats) next = `공연 끝 ${clockLabel(L, L.totalBeats)}까지 ${L.totalBeats - shownBeat}박`;
    else next = '공연 끝';
    this.elClockNext.textContent = next;
    const sus = s.state.suspicion;
    const lim = L.suspicionLimit;
    const ratio = Math.min(1, sus / Math.max(1, lim));
    this.elGaugeFill.style.width = `${ratio * 100}%`;
    const level = ratio >= 1 ? 'over' : ratio >= 0.7 ? 'danger' : ratio >= 0.4 ? 'warn' : 'ok';
    this.elGauge.className = `gauge ${level}`;
    const sym = level === 'over' ? '✕' : level === 'danger' ? '▲' : level === 'warn' ? '△' : '○';
    this.elGaugeLabel.textContent = `${sym} 의심 ${sus}/${lim}`;
    this.elGauge.setAttribute('aria-valuenow', String(sus));
    this.elGauge.setAttribute('aria-label', `의심 ${sus}, 한도 ${lim}${level === 'over' ? ' 실패' : ''}`);
    this.elGauge.style.setProperty('--ticks', String(Math.max(1, Math.round(lim / 10))));
  }

  private renderPortraits(): void {
    const L = this.level;
    const s = this.session;
    const st = this.anim ? s.stateAt(this.anim.beat - 1) : s.state;
    const cur = this.anim ? this.anim.beat - 1 : s.cursor;
    replaceChildren(
      this.elPortraits,
      L.actors.map((a, idx) => {
        const ast = st.actors[a.id];
        const status = actorStatus(L, st, a.id);
        const initialRole = roleName(L, a.roleId);
        let deadline = '퇴장 의무 없음';
        let remain = '';
        if (a.deadlineBeat !== null) {
          deadline = `마감 ${clockLabel(L, a.deadlineBeat)}`;
          if (ast && ast.exitedAtBeat !== null) remain = `${ast.exitedAtBeat}박 ${clockLabel(L, ast.exitedAtBeat)} 퇴장`;
          else {
            const left = a.deadlineBeat - cur;
            remain = left >= 0 ? `남은 ${left}박` : `${-left}박 늦음`;
          }
        } else if (ast && ast.exitedAtBeat !== null) remain = `${ast.exitedAtBeat}박 퇴장`;
        const sel = this.selectedActor === a.id;
        const shape = actorShape(L, a.id);
        return h(
          'button',
          {
            class: `portrait st-${status.key}${sel ? ' sel' : ''}`,
            type: 'button',
            'data-actor': a.id,
            'data-testid': `portrait-${a.id}`,
            'aria-pressed': sel ? 'true' : 'false',
            'aria-label': `${idx + 1}번 배우 ${a.name}${initialRole ? ', ' + initialRole + ' 역' : ''}, ${deadline}, ${remain}, 상태 ${status.text}${
              a.afterExit ? `, 출구 뒤 ${a.afterExit.label} ${a.afterExit.seconds}초` : ''
            }`,
            title: a.afterExit ? `출구 뒤: ${a.afterExit.label} (${a.afterExit.seconds}초)` : undefined,
          },
          h(
            'span',
            { class: 'p-body' },
            h(
              'span',
              { class: 'p-name' },
              h('span', { class: `glyph shape-${shape}`, style: { background: a.color } }, a.glyph),
              h('span', { class: 'p-nm' }, a.name, initialRole ? h('small', null, ` · ${initialRole}`) : null),
              h('kbd', { class: 'p-key' }, String(idx + 1)),
            ),
            h('span', { class: 'p-dl' }, deadline),
            h(
              'span',
              { class: 'p-row' },
              h('span', { class: `badge b-${status.key}` }, `${status.symbol} ${status.short}`),
              remain ? h('span', { class: 'p-remain' }, remain) : null,
            ),
          ),
        );
      }),
    );
  }

  private renderControls(): void {
    const s = this.session;
    this.btnRewind.disabled = s.cursor <= 0 || !!this.loading;
    this.btnStep.disabled = s.cursor >= s.total || this.playing || !!this.loading;
    this.btnPlay.disabled = (s.cursor >= s.total && !this.playing) || !!this.loading;
    this.btnPlay.classList.toggle('on', this.playing);
    this.btnPlay.setAttribute('aria-pressed', this.playing ? 'true' : 'false');
    replaceChildren(
      this.btnPlay,
      h('span', { class: 'ico' }, this.playing ? '⏸' : '⏵⏵'),
      h('span', null, this.playing ? '정지' : '재생'),
    );
    this.speedBtns.forEach((b, i) => {
      const sp = [1, 2, 4][i];
      b.classList.toggle('on', sp === this.speed);
      b.setAttribute('aria-pressed', sp === this.speed ? 'true' : 'false');
    });
    this.btnGuides.classList.toggle('on', this.guides);
    this.btnGuides.setAttribute('aria-pressed', this.guides ? 'true' : 'false');
    this.btnGuides.textContent = this.guides ? '◉ 목표 윤곽 켬' : '◌ 목표 윤곽';
  }

  /** 지금 관객 스크린에 보일 장면 */
  private currentScene(): { scene: Scene; beat: number; q: Subpose | null } {
    const s = this.session;
    const L = this.level;
    const sub = this.anim ?? this.inspect;
    if (sub) {
      const prev = s.stateAt(sub.beat - 1);
      return { scene: sceneAt(L, prev, actionsForBeat(s.plan, sub.beat), sub.beat, sub.q), beat: sub.beat, q: sub.q };
    }
    return { scene: sceneOfState(L, s.state), beat: s.cursor, q: null };
  }

  private ghost(): { scene: Scene; label: string; bad: boolean; info: string } | null {
    if (this.anim || this.inspect || this.playing || this.loading) return null;
    const s = this.session;
    const actor = this.drag?.action?.actorId ?? this.selectedActor;
    const action = this.drag?.action?.action ?? this.pending;
    const beat = s.planBeat;
    if (this.planningBlocked()) return null;
    if (beat <= s.cursor) return null; // 지난 박은 지금 장면과 비교할 수 없다
    let pv = null as ReturnType<Session['preview']>;
    if (actor && action) pv = s.preview(actor, action, beat);
    else {
      const acts = actionsForBeat(s.plan, beat);
      if (!Object.values(acts).some(Boolean)) return null;
      pv = s.preview(this.level.actors[0].id, null, beat);
    }
    if (!pv) return null;
    let info = this.ghostInfo.get(pv) ?? '';
    if (!this.ghostInfo.has(pv)) {
      try {
        const j = judgeScene(this.level, pv.scene);
        const maxExp = Math.max(0, ...Object.values(j.exposure));
        info = `전체 IoU ${fix2(j.iou)} · 최대 노출 ${pct(maxExp)}${maxExp > 0.1 ? ' ◉ 노출 위험' : ''}`;
      } catch {
        info = '';
      }
      this.ghostInfo.set(pv, info);
    }
    return {
      scene: pv.scene,
      label: `미리보기 ${beat}박 끝`,
      bad: !pv.accepted,
      info: pv.accepted ? info : `거부: ${pv.message ?? ''}`,
    };
  }

  private screenFrame(kind: FrameKind): ScreenFrame {
    const L = this.level;
    const s = this.session;
    const shown = this.anim ? this.anim.beat : s.cursor;
    const tick = this.anim ? this.anim.beat * 4 + this.anim.q : shown * 4 + 3;
    const st = s.state;
    const riders = L.actors
      .filter((a) => st.actors[a.id]?.boarded === true)
      .map((a) => ({ glyph: a.glyph, color: a.color, shape: actorShape(L, a.id), label: a.name }));
    if (kind === 'bus') {
      const missed = L.actors.filter((a) => st.actors[a.id]?.boarded === false || (a.deadlineBeat !== null && st.actors[a.id]?.cell));
      return {
        kind,
        tick,
        riders,
        caption: `🚌 차창 — ${clockLabel(L, L.totalBeats)}까지 장치가 공연${missed.length ? ` · 놓침: ${missed.map((a) => a.name).join('·')}` : ''}`,
      };
    }
    if (kind === 'platform') {
      return { kind, tick, riders, caption: `승강장 · 막차 ${L.busBeat !== null ? clockLabel(L, L.busBeat) : ''} 대기${L.busBeat !== null ? ` (${Math.max(0, L.busBeat - shown)}박 뒤)` : ''}` };
    }
    return { kind, tick };
  }

  private renderScreen(): void {
    const c = this.screenCanvas;
    const { w, h: hh } = fitCanvas(c);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const { scene } = this.currentScene();
    let masks: SceneMasks | null = null;
    if (this.guides) {
      try {
        masks = judgeScene(this.level, scene).masks;
      } catch {
        masks = null;
      }
    }
    const ghost = this.ghost();
    const kind = this.frameKind();
    drawScreen(ctx, w, hh, this.level, {
      scene,
      ghost: ghost?.scene ?? null,
      ghostLabel: ghost?.label,
      ghostBad: ghost?.bad,
      guides: this.guides,
      masks,
      frame: this.screenFrame(kind),
      reduceMotion: this.reduceMotion,
      failed: this.failPanelBeat !== null && (this.inspect?.beat === this.failPanelBeat || this.session.cursor === this.failPanelBeat),
    });
    this.elFrameLabel.textContent = kind === 'bus' ? '· 차창' : kind === 'platform' ? '· 승강장' : '';
    const desc = `관객 스크린 ${this.anim ? this.anim.beat + '박 진행 중' : this.session.cursor + '박 끝'}. 그림자 ${scene.casters.length}개.${ghost ? ' ' + ghost.label + ' ' + ghost.info : ''}`;
    c.setAttribute('aria-label', desc);
  }

  private actorPositions(beat: number, q: Subpose): Record<ActorId, { x: number; z: number } | null> {
    const L = this.level;
    const prev = this.session.stateAt(beat - 1);
    const rep = this.session.report(beat);
    const out: Record<ActorId, { x: number; z: number } | null> = {};
    for (const a of L.actors) {
      const st = prev.actors[a.id];
      if (!st || !st.cell) {
        out[a.id] = null;
        continue;
      }
      const res = rep?.actions.find((x) => x.actorId === a.id);
      const act = res?.ok ? res.action : null;
      const start = cellAnchor(L, st.cell);
      if (!act || act.type !== 'move') {
        out[a.id] = { x: start.x, z: start.z };
        continue;
      }
      const pts: Array<{ x: number; z: number } | null> = [{ x: start.x, z: start.z }];
      for (const p of act.path) {
        if (isExitRef(p)) {
          const e = L.exits.find((x) => x.id === p.exit);
          pts.push(e ? { x: e.pos.x, z: e.pos.z } : null);
        } else {
          const an = cellAnchor(L, p);
          pts.push({ x: an.x, z: an.z });
        }
      }
      const last = act.path[act.path.length - 1];
      if (q === 3 && last && isExitRef(last)) {
        out[a.id] = null;
        continue;
      }
      const k = act.path.length;
      const t = ((q + 1) / 4) * k;
      const seg = Math.min(k - 1, Math.floor(t));
      const f = t - seg;
      const A = pts[seg];
      const B = pts[seg + 1] ?? A;
      if (!A || !B) out[a.id] = A ?? B;
      else out[a.id] = { x: A.x + (B.x - A.x) * f, z: A.z + (B.z - A.z) * f };
    }
    return out;
  }

  private actorNotes(): Record<ActorId, string> {
    const notes: Record<ActorId, string> = {};
    const beat = this.anim?.beat ?? this.inspect?.beat ?? null;
    if (beat === null) return notes;
    const rep = this.session.report(beat);
    if (!rep) return notes;
    for (const r of rep.actions) {
      if (!r.ok) continue;
      const st = this.session.stateAt(beat - 1).actors[r.actorId];
      const role = roleName(this.level, st?.boundRole ?? null);
      switch (r.action.type) {
        case 'perform':
        case 'wait':
          if (r.auto || r.action.type === 'perform') notes[r.actorId] = `${role} 연기 중`;
          break;
        case 'handover':
          notes[r.actorId] = `${role} 교대 중`;
          break;
        case 'move':
          notes[r.actorId] = r.action.gait === 'run' ? '달리는 중' : '걷는 중';
          break;
        case 'install':
        case 'attach':
          notes[r.actorId] = '설치 중';
          break;
        default:
          notes[r.actorId] = '조정 중';
      }
    }
    return notes;
  }

  private getLayout(w: number, hh: number): BackstageLayout {
    if (!this.layout || this.layout.w !== w || this.layout.h !== hh) this.layout = new BackstageLayout(this.level, w, hh);
    return this.layout;
  }

  private renderBackstage(): void {
    const c = this.bsCanvas;
    const { w, h: hh } = fitCanvas(c);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const L = this.getLayout(w, hh);
    const { state, banner } = this.viewState();
    const legal = this.legalNow();
    const visible = this.visibleNow(legal);
    const cands = this.selectedActor && !this.anim ? canvasTargets(this.level, legal, this.pick, visible) : [];
    const pendingT = this.pending ? actionTargets(this.pending)[0] ?? null : null;
    const sub = this.anim ?? this.inspect;
    drawBackstage(ctx, L, {
      state,
      actorPos: sub ? this.actorPositions(sub.beat, sub.q) : undefined,
      selectedActor: this.selectedActor,
      candidates: cands,
      pending: pendingT,
      focus: this.canvasFocus >= 0 && cands[this.canvasFocus] ? cands[this.canvasFocus] : null,
      dragOver: this.drag?.active ? this.drag.over : null,
      dragOverOk: !!this.drag?.action,
      actorNotes: this.actorNotes(),
      banner: this.loading ?? banner,
      locked: !this.anim && !this.inspect && this.session.state.locked,
      showReach: !!this.selectedActor && !this.anim,
    });
    this.elBsHint.textContent = this.selectedActor
      ? cands.length
        ? `파란 ＋ 대상 ${cands.length}곳 — 탭하거나 끌어 놓기`
        : ''
      : '배우를 탭해 고르세요';
  }

  private renderJudgeLine(): void {
    const s = this.session;
    const L = this.level;
    const beat = this.inspect?.beat ?? s.cursor;
    const rep = beat > 0 ? s.report(beat) : undefined;
    clear(this.elJudge);
    if (this.inspect) {
      const bar = this.elInspect;
      bar.hidden = false;
      replaceChildren(
        bar,
        h('span', null, `🔍 ${this.inspect.beat}박 세부 자세`),
        ([0, 1, 2, 3] as Subpose[]).map((q) => {
          const b = h(
            'button',
            { class: `btn seg-btn${this.inspect?.q === q ? ' on' : ''}`, type: 'button', 'aria-pressed': this.inspect?.q === q ? 'true' : 'false' },
            `${q + 1}/4`,
          );
          b.addEventListener('click', () => {
            if (this.inspect) this.inspect = { beat: this.inspect.beat, q };
            this.invalidate(true);
          });
          return b;
        }),
        (() => {
          const b = h('button', { class: 'btn ghost small', type: 'button', 'data-testid': 'btn-inspect-close' }, '닫기');
          b.addEventListener('click', () => {
            this.inspect = null;
            this.invalidate(true);
          });
          return b;
        })(),
      );
    } else this.elInspect.hidden = true;

    if (this.loading) {
      this.elJudge.textContent = this.loading;
      return;
    }
    if (!rep) {
      const pending = this.ghost();
      this.elJudge.appendChild(
        h('span', { class: 'j-item' }, beat === 0 ? `0박 초기 자세 · ${clockLabel(L, 0)}` : `${beat}박`),
      );
      if (pending) this.elJudge.appendChild(h('span', { class: `j-item ${pending.bad ? 'bad' : 'info'}` }, `${pending.label}: ${pending.info}`));
      return;
    }
    const items: HTMLElement[] = [];
    items.push(h('span', { class: 'j-item' }, `${beat}박 끝 ${clockLabel(L, beat)}`));
    const iouOk = !rep.errorAdded;
    items.push(h('span', { class: `j-item ${rep.minIoU >= 0.9 ? 'ok' : 'bad'}` }, `${rep.minIoU >= 0.9 ? '✓' : '△'} 윤곽 IoU 최소 ${fix2(rep.minIoU)}`));
    items.push(
      h(
        'span',
        { class: `j-item ${rep.exposureAdded ? 'bad' : 'ok'}` },
        `${rep.exposureAdded ? '◉' : '✓'} 노출 최대 ${pct(rep.maxExposure)}${rep.exposedActors.length ? ' (' + rep.exposedActors.map((id) => L.actors.find((a) => a.id === id)?.name ?? id).join('·') + ')' : ''}`,
      ),
    );
    for (const cc of rep.cueChecks) {
      const rn = roleName(L, cc.roleId);
      items.push(h('span', { class: `j-item ${cc.ok ? 'ok' : 'bad'}` }, `${cc.ok ? '✓' : '✕'} ${rn} 큐 ${cc.ious.map(fix2).join('/')}`));
    }
    for (const ho of rep.handovers) {
      const an = L.actors.find((a) => a.id === ho.actorId)?.name ?? ho.actorId;
      items.push(
        h(
          'span',
          { class: `j-item ${ho.ok ? 'ok' : 'bad'}` },
          `${ho.ok ? '✓ 교대 성공' : '✕ 교대 실패'}: ${an} (장치 ${ho.deviceIoU.map(fix2).join('/')} · 역할 ${ho.roleIoU.map(fix2).join('/')})${ho.reason ? ' — ' + ho.reason : ''}`,
        ),
      );
    }
    const add = rep.errorAdded + rep.exposureAdded;
    items.push(h('span', { class: `j-item ${add ? 'bad' : ''}` }, `의심 ${add ? '+' + add : '+0'} → ${rep.suspicionAfter}`));
    for (const f of rep.failures) items.push(h('span', { class: 'j-item bad strong' }, `✕ ${FAIL_LABEL[f.reason]}: ${f.message}`));
    void iouOk;
    for (const it of items) this.elJudge.appendChild(it);
    const ev = rep.events.slice(0, 4);
    if (ev.length) this.elJudge.appendChild(h('span', { class: 'j-events' }, ev.join(' · ')));
  }

  // ───────────────────────────── 행동 바 ─────────────────────────────

  private renderAction(): void {
    const el = this.elAction;
    const s = this.session;
    const L = this.level;
    clear(el);
    const actorId = this.selectedActor;
    el.classList.toggle('open', !!actorId);
    if (!actorId) {
      el.appendChild(
        h(
          'div',
          { class: `ap-hint ${s.state.locked ? 'lock' : 'idle'}` },
          s.state.locked
            ? h('strong', null, '🔒 무대 입력 잠김 — 장치가 공연을 이어갑니다 (관람 속도만 바꿀 수 있음)')
            : h('span', null, '배우를 고르세요 — 초상이나 무대 뒤 배우를 탭, 또는 키 ', h('kbd', null, '1'), h('kbd', null, '2'), h('kbd', null, '3')),
        ),
      );
      return;
    }
    const spec = L.actors.find((a) => a.id === actorId);
    if (!spec) return;
    const beat = s.planBeat;
    const start = s.planStartState();
    const ast = start.actors[actorId];
    const status = actorStatus(L, start, actorId);

    // 머리줄: 배우 · 계획 박
    const prevB = h('button', { class: 'btn icon small', type: 'button', 'aria-label': '이전 박 계획', 'data-testid': 'btn-planbeat-prev' }, '◀');
    const nextB = h('button', { class: 'btn icon small', type: 'button', 'aria-label': '다음 박 계획', 'data-testid': 'btn-planbeat-next' }, '▶');
    prevB.disabled = beat <= 1;
    nextB.disabled = beat >= s.total;
    prevB.addEventListener('click', () => this.setPlanBeat(beat - 1));
    nextB.addEventListener('click', () => this.setPlanBeat(beat + 1));
    const close = h('button', { class: 'btn icon small', type: 'button', 'aria-label': '선택 취소 (Esc)', 'data-testid': 'btn-ap-close' }, '✕');
    close.addEventListener('click', () => this.selectActor(null));
    const req = s.requiredConflict(actorId, beat);
    el.appendChild(
      h(
        'div',
        { class: 'ap-head' },
        h('span', { class: `glyph shape-${actorShape(L, actorId)}`, style: { background: spec.color } }, spec.glyph),
        h('strong', null, spec.name),
        h('span', { class: `badge b-${status.key}` }, `${status.symbol} ${status.text}`),
        h('span', { class: 'spacer' }),
        prevB,
        h(
          'span',
          { class: `ap-beat${req ? ' req' : ''}`, 'data-testid': 'plan-beat' },
          h('b', null, `${beat}박`),
          h('small', null, ` ${req ? '● 필수' : '○ 빈 박'} · ${clockLabel(L, beat)}`),
        ),
        nextB,
        close,
      ),
    );

    const blocked = this.planningBlocked();
    if (blocked) {
      el.appendChild(h('div', { class: 'ap-reason lock' }, blocked.startsWith('무대') ? '🔒 ' + blocked : blocked));
      return;
    }
    if (!ast || ast.cell === null) {
      el.appendChild(h('div', { class: 'ap-reason' }, `${spec.name}은(는) 이미 퇴장했습니다.`));
      return;
    }

    // 현재 예약
    const entry = getAction(s.plan, beat, actorId);
    const issues = s.issuesAt(beat, actorId);
    const sr = s.structReport(beat)?.actions.find((r) => r.actorId === actorId);
    const entryRow = h('div', { class: 'ap-entry' });
    if (entry) {
      const del = h('button', { class: 'btn small danger', type: 'button', 'data-testid': 'btn-delete-entry' }, '삭제');
      del.addEventListener('click', () => this.schedule(actorId, null));
      const edit = h('button', { class: 'btn small', type: 'button', 'data-testid': 'btn-edit-entry' }, '수정');
      edit.addEventListener('click', () => {
        this.pick = { ...emptyPick(), category: categoryOf(entry), sub: this.subFor(entry) };
        this.invalidate(true);
      });
      entryRow.append(
        h('span', { class: issues.length ? 'warn' : 'ok' }, issues.length ? '⚠ 예약(거부될 행동):' : '✓ 예약:'),
        h('span', { class: 'ap-entry-text' }, describeAction(L, entry)),
        edit,
        del,
      );
    } else {
      const auto = sr?.auto;
      entryRow.append(
        h('span', { class: 'muted' }, auto ? `예약 없음 → 자리에 있어 ${roleName(L, ast.boundRole)} 자동 연기` : '예약 없음 → 대기(걸쇠가 직전 자세 유지)'),
      );
    }
    el.appendChild(entryRow);
    for (const i of issues) el.appendChild(h('div', { class: 'ap-reason' }, `⚠ ${i.message}`));

    // 분류 탭
    const legal = s.legal(actorId, beat);
    const cats = byCategory(legal);
    const reqMsg = req ? `${beat}박은 ${roleName(L, req.roleId)} 필수 박 — 작업과 연기를 동시에 예약할 수 없음` : null;
    const tabs = h('div', { class: 'ap-cats', role: 'tablist', 'aria-label': '행동 분류' });
    for (const cat of CATEGORY_ORDER) {
      const n = cat === 'wait' ? 1 : cats[cat].length;
      const conflict = req && (cat === 'move' || cat === 'install' || cat === 'adjust');
      const disabled = n === 0 || !!conflict;
      const why = conflict ? reqMsg : n === 0 ? this.emptyReason(cat, start, actorId, beat) : '';
      const on = this.pick.category === cat || (this.pick.category === null && cat === 'move' && n > 0 && !conflict);
      const b = h(
        'button',
        {
          class: `btn cat${on ? ' on' : ''}${disabled ? ' off' : ''}`,
          type: 'button',
          role: 'tab',
          'aria-selected': on ? 'true' : 'false',
          'aria-disabled': disabled ? 'true' : 'false',
          'data-testid': `cat-${cat}`,
          title: why || undefined,
          'aria-label': `${CATEGORY_LABEL[cat]}${disabled ? ' — 불가: ' + why : ` 후보 ${n}개`}`,
        },
        h('span', { class: 'ico' }, disabled && conflict ? '⛔' : CATEGORY_ICON[cat]),
        h('span', null, CATEGORY_LABEL[cat]),
        cat !== 'wait' ? h('small', null, disabled ? '불가' : String(n)) : null,
      );
      b.addEventListener('click', () => {
        if (disabled) {
          toast(why || '할 수 있는 행동이 없음');
          return;
        }
        this.setCategory(cat);
      });
      tabs.appendChild(b);
    }
    el.appendChild(tabs);
    if (reqMsg) el.appendChild(h('div', { class: 'ap-reason req', 'data-testid': 'req-conflict' }, `⛔ ${reqMsg}`));

    // 작업대(드래그 원천)
    const benchTools = start.workbench[actorId] ?? [];
    const showBench = this.isWide() || this.pick.category === null || this.pick.category === 'install' || this.pick.category === 'move';
    if (benchTools.length && showBench) {
      const bench = h('div', { class: 'ap-bench', 'data-focus': 'workbench' }, h('span', { class: 'ap-label' }, '작업대'));
      for (const sub of installSubs(L, start, actorId, legal)) {
        const toolId = sub.key.slice(5);
        const disabled = sub.count === 0 || !!req;
        const on = this.pick.category === 'install' && this.pick.sub === sub.key;
        const chip = h(
          'button',
          {
            class: `chip tool${on ? ' on' : ''}${disabled ? ' off' : ''}`,
            type: 'button',
            'data-tool': toolId,
            'data-testid': `tool-${toolId}`,
            'aria-pressed': on ? 'true' : 'false',
            'aria-label': `${sub.label} (${toolTypeLabel(L, toolId)})${disabled ? ' — 지금은 놓을 곳 없음' : ' — 탭 후 칸 선택, 또는 칸으로 끌기'}`,
            title: disabled ? (req ? reqMsg ?? '' : '손 닿는 곳에 놓을 자리가 없음') : '탭한 뒤 칸을 고르거나, 무대 뒤로 끌어다 놓기',
          },
          h('span', { class: 'ico' }, sub.icon),
          h('span', null, sub.label),
          h('small', null, toolTypeLabel(L, toolId)),
        );
        chip.addEventListener('click', () => {
          if (this.drag?.active) return;
          if (disabled) {
            toast(req ? reqMsg ?? '' : `${sub.label}: 손 닿는 곳에 놓을 자리가 없음`);
            return;
          }
          this.pick = { ...emptyPick(), category: 'install', sub: sub.key };
          this.pending = null;
          this.canvasFocus = -1;
          this.invalidate(true);
        });
        chip.addEventListener('pointerdown', (ev) => {
          if (disabled) return;
          this.beginDrag(ev, 'tool', toolId, actorId, false);
        });
        bench.appendChild(chip);
      }
      el.appendChild(bench);
    }

    // 하위 선택(걸음·바퀴·작동기)
    const cat = this.pick.category ?? (cats.move.length && !req ? 'move' : null);
    if (cat === 'move' && !req) {
      const g = h('div', { class: 'ap-sub' }, h('span', { class: 'ap-label' }, '걸음'));
      for (const gait of ['walk', 'run'] as const) {
        const n = cats.move.filter((m) => m.type === 'move' && m.gait === gait).length;
        const b = h(
          'button',
          { class: `chip${this.pick.gait === gait ? ' on' : ''}${n ? '' : ' off'}`, type: 'button', 'aria-pressed': this.pick.gait === gait ? 'true' : 'false', 'data-testid': `gait-${gait}` },
          gait === 'walk' ? '🚶 걷기 1칸(수그림)' : '🏃 달리기 1~2칸(곧게 섬)',
        );
        b.addEventListener('click', () => {
          if (!n) return toast('그 걸음으로 갈 수 있는 칸이 없음');
          this.pick = { ...this.pick, category: 'move', gait };
          this.pending = null;
          this.invalidate(true);
        });
        g.appendChild(b);
      }
      el.appendChild(g);
    }
    if (cat === 'adjust') {
      const subs = adjustSubs(L, legal);
      const g = h('div', { class: 'ap-sub' }, h('span', { class: 'ap-label' }, '대상'));
      for (const sub of subs) {
        const on = this.pick.sub === sub.key;
        const b = h(
          'button',
          { class: `chip${on ? ' on' : ''}`, type: 'button', 'aria-pressed': on ? 'true' : 'false', 'data-testid': `sub-${sub.key.replace(':', '-')}` },
          h('span', { class: 'ico' }, sub.icon),
          sub.label,
        );
        b.addEventListener('click', () => {
          this.pick = { ...this.pick, category: 'adjust', sub: sub.key };
          this.pending = null;
          this.invalidate(true);
        });
        g.appendChild(b);
      }
      el.appendChild(g);
    }

    // 후보 목록 (좁은 화면에서 무대 뒤 대상이 있으면 접어 두고 '목록' 버튼으로 연다)
    const visible = this.visibleNow(legal);
    const boardTargets = canvasTargets(L, legal, this.pick, visible).length;
    // 무대 뒤 탭만으로 하나를 고를 수 있을 때만 목록을 접는다(같은 대상을 공유하는 후보가 있으면 펼침)
    const keys = visible.map((a) => {
      const t = actionTargets(a)[0];
      return t ? targetKey(t) : null;
    });
    const uniqueOnBoard = keys.every((k) => k !== null) && new Set(keys).size === keys.length;
    const collapsible = !this.isWide() && boardTargets > 0 && visible.length > 0 && uniqueOnBoard && !this.pick.narrow;
    if (collapsible && !this.listOpen) {
      const tg = h(
        'button',
        { class: 'chip list-toggle', type: 'button', 'aria-expanded': 'false', 'data-testid': 'btn-list' },
        `☰ 목록으로 고르기 (${visible.length})`,
      );
      tg.addEventListener('click', () => {
        this.listOpen = true;
        this.invalidate(true);
      });
      el.appendChild(h('div', { class: 'ap-sub' }, h('span', { class: 'ap-tip inline' }, '무대 뒤 파란 ＋ 를 탭'), tg));
    } else if (visible.length) {
      const list = h('div', { class: 'ap-cands', role: 'listbox', 'aria-label': '후보 행동' });
      visible.forEach((a, i) => {
        const isEntry = entry && JSON.stringify(entry) === JSON.stringify(a);
        const label = a.type === 'tune' ? `주기 ${a.period} · 위상 ${a.phase}` : candidateLabel(L, a);
        const b = h(
          'button',
          {
            class: `cand${isEntry ? ' on' : ''}${this.pending && JSON.stringify(this.pending) === JSON.stringify(a) ? ' pend' : ''}`,
            type: 'button',
            role: 'option',
            'aria-selected': isEntry ? 'true' : 'false',
            'data-testid': `cand-${i}`,
            title: describeAction(L, a),
          },
          label,
        );
        b.addEventListener('click', () => this.schedule(actorId, a));
        b.addEventListener('focus', () => this.setPending(a));
        b.addEventListener('pointerenter', (ev) => {
          if ((ev as PointerEvent).pointerType === 'mouse') this.setPending(a);
        });
        b.addEventListener('pointerleave', (ev) => {
          if ((ev as PointerEvent).pointerType === 'mouse' && this.pending === a) this.setPending(null);
        });
        list.appendChild(b);
      });
      el.appendChild(list);
    } else if (cat === 'install' && !this.pick.sub) {
      el.appendChild(h('div', { class: 'ap-tip' }, '작업대 도구를 탭하거나 무대 뒤 칸으로 끌어다 놓으세요.'));
    } else if (cat === 'adjust' && !this.pick.sub) {
      el.appendChild(h('div', { class: 'ap-tip' }, '무대 뒤에서 강조된 바퀴·작동기를 탭하거나 위 대상을 고르세요.'));
    }

    // 미리보기 문구
    const g = this.ghost();
    if (g) el.appendChild(h('div', { class: `ap-preview${g.bad ? ' bad' : ''}`, 'data-testid': 'preview-line' }, `👁 ${g.label}: ${g.info}`));
  }

  private emptyReason(cat: ActionCategory, st: SimState, actorId: ActorId, beat: number): string {
    const a = st.actors[actorId];
    switch (cat) {
      case 'move':
        return '갈 수 있는 이웃 칸이 없음';
      case 'install':
        return (st.workbench[actorId] ?? []).length ? '손 닿는 곳에 놓을 자리가 없음' : '작업대가 비어 있음';
      case 'adjust':
        return '손 닿는 바퀴·작동기가 없음';
      case 'act': {
        if (!a?.boundRole) return rejectMessage('NOT_BOUND');
        const req = this.session.requiredConflict(actorId, beat);
        if (!req) return `${beat}박은 ${roleName(this.level, a.boundRole)} 필수 박이 아님`;
        return rejectMessage('NOT_AT_POST');
      }
      default:
        return '';
    }
  }

  private subFor(a: Action): string | null {
    switch (a.type) {
      case 'install':
      case 'attach':
        return `tool:${a.tool}`;
      case 'tune':
      case 'start':
      case 'stop':
        return `src:${a.wheel}`;
      case 'shift':
        return `act:${a.actuator}`;
      default:
        return null;
    }
  }

  // ───────────────────────────── 조작 ─────────────────────────────

  selectActor(id: string | null, toggle = false): void {
    if (id && !this.level.actors.some((a) => a.id === id)) return;
    if (toggle && id === this.selectedActor) id = null;
    this.selectedActor = id;
    this.pick = emptyPick();
    this.pending = null;
    this.canvasFocus = -1;
    this.listOpen = false;
    if (id && this.session.planBeat <= this.session.cursor) this.session.setPlanBeat(this.session.cursor + 1);
    this.invalidate(true);
    if (id) this.ensureBackstageVisible();
  }

  setCategory(cat: ActionCategory): void {
    const legal = this.legalNow();
    let sub: string | null = null;
    if (cat === 'install' && this.selectedActor) {
      const subs = installSubs(this.level, this.session.planStartState(), this.selectedActor, legal).filter((s) => s.count > 0);
      if (subs.length === 1) sub = subs[0].key;
    }
    if (cat === 'adjust') {
      const subs = adjustSubs(this.level, legal);
      if (subs.length === 1) sub = subs[0].key;
    }
    this.pick = { ...emptyPick(), category: cat, sub, gait: this.pick.gait };
    this.pending = null;
    this.canvasFocus = -1;
    this.listOpen = false;
    this.invalidate(true);
  }

  setPlanBeat(n: number): void {
    this.session.setPlanBeat(n);
    this.pick = { ...emptyPick(), gait: this.pick.gait };
    this.pending = null;
    this.canvasFocus = -1;
    this.invalidate(true);
  }

  setPending(a: Action | null): void {
    this.pending = a;
    this.invalidate(false);
    // 미리보기 문구 갱신(가벼움)
    const line = this.elAction.querySelector('[data-testid="preview-line"]');
    const g = this.ghost();
    if (g) {
      if (line) {
        line.textContent = `👁 ${g.label}: ${g.info}`;
        line.classList.toggle('bad', g.bad);
      } else this.elAction.appendChild(h('div', { class: `ap-preview${g.bad ? ' bad' : ''}`, 'data-testid': 'preview-line' }, `👁 ${g.label}: ${g.info}`));
    }
  }

  /** 계획 박에 배우 행동 예약 (null = 삭제) */
  schedule(actorId: ActorId, action: Action | null, beat = this.session.planBeat): void {
    if (this.planningBlocked()) {
      toast(this.planningBlocked() ?? '');
      return;
    }
    const s = this.session;
    if (this.anim) {
      this.playToken++;
      this.anim = null;
    }
    const wasCursor = s.cursor;
    s.schedule(beat, actorId, action);
    if (s.cursor < wasCursor) toast(`${beat}박을 고쳐 ${s.cursor}박으로 되감았습니다`);
    s.setPlanBeat(beat);
    this.pending = null;
    this.canvasFocus = -1;
    if (action) {
      const issues = s.issuesAt(beat, actorId);
      if (issues.length) toast(`⚠ ${issues[0].message}`);
      else toast(`${beat}박 ${this.level.actors.find((a) => a.id === actorId)?.name ?? ''}: ${describeAction(this.level, action)}`);
      this.tutorial?.onPlanned(action.type);
      // 같은 분류는 유지하되 하위 좁힘은 푼다
      this.pick = { ...this.pick, narrow: null };
    } else toast(`${beat}박 예약 삭제`);
    this.invalidate(true);
  }

  setGuides(on: boolean): void {
    this.guides = on;
    this.host.store.setSettings({ showGuides: on });
    this.invalidate(true);
  }

  setSpeed(sp: number): void {
    this.speed = sp;
    this.host.store.setSettings({ speed: sp });
    this.invalidate(true);
  }

  private delay(ms: number, token: number): Promise<boolean> {
    return new Promise((res) => window.setTimeout(() => res(token === this.playToken && !this.disposed), ms));
  }

  /** 한 박 진행(같은 stepBeat 캐시). 애니메이션은 표시만 */
  step(): BeatReport | null {
    if (this.loading) return null;
    if (this.playing) return null;
    this.inspect = null;
    const rep = this.session.step();
    if (!rep) return null;
    this.afterBeat(rep, false);
    if (!this.reduceMotion) void this.animateBeat(this.session.cursor, ++this.playToken, 70);
    return rep;
  }

  private async animateBeat(beat: number, token: number, ms: number): Promise<boolean> {
    for (const q of [0, 1, 2, 3] as Subpose[]) {
      if (token !== this.playToken) return false;
      this.anim = { beat, q };
      this.invalidate(q === 0);
      if (!(await this.delay(ms, token))) {
        if (token === this.playToken) this.anim = null;
        return false;
      }
    }
    if (token === this.playToken) {
      this.anim = null;
      this.invalidate(true);
    }
    return true;
  }

  rewind(): void {
    if (this.loading) return;
    this.pause();
    this.anim = null;
    this.inspect = null;
    this.closeOverlay();
    this.session.rewind();
    this.resultShown = false;
    this.failPanelBeat = null;
    this.invalidate(true);
  }

  play(): void {
    if (this.playing || this.loading) return;
    if (this.session.cursor >= this.session.total) return;
    this.playing = true;
    this.inspect = null;
    this.closeOverlay();
    this.pending = null;
    const token = ++this.playToken;
    this.invalidate(true);
    void this.playLoop(token);
  }

  pause(): void {
    if (!this.playing && !this.anim) return;
    this.playing = false;
    this.playToken++;
    this.anim = null;
    this.invalidate(true);
  }

  private async playLoop(token: number): Promise<void> {
    const s = this.session;
    while (token === this.playToken && this.playing && s.cursor < s.total) {
      const n = s.cursor + 1;
      s.ensure(n);
      const sub = this.reduceMotion ? 0 : SUB_MS / this.speed;
      if (sub > 0) {
        const ok = await this.animateBeat(n, token, sub);
        if (!ok) return;
      } else if (!(await this.delay((SUB_MS * 4) / this.speed, token))) return;
      if (token !== this.playToken) return;
      const rep = s.step();
      if (!rep) break;
      if (this.afterBeat(rep, true)) return;
    }
    if (token === this.playToken) {
      this.playing = false;
      this.anim = null;
      this.invalidate(true);
    }
  }

  /** 박 끝 처리: 실패면 멈춤·원인 패널, 끝이면 결과. 멈췄으면 true */
  private afterBeat(rep: BeatReport, playing: boolean): boolean {
    if (this.host.store.extras.sound) click(rep.failures.length ? 'fail' : rep.errorAdded || rep.exposureAdded ? 'accent' : 'beat');
    this.tutorial?.onBeat(this.session.cursor);
    const fresh = rep.failures.filter((f) => !this.failAck.has(`${f.reason}:${f.actorId ?? ''}`));
    if (fresh.length) {
      if (playing) {
        this.playing = false;
        this.playToken++;
        this.anim = null;
      }
      this.showFailure(rep.beat);
      return true;
    }
    if (this.session.cursor >= this.session.total && !this.resultShown) {
      if (playing) {
        this.playing = false;
        this.playToken++;
        this.anim = null;
      }
      this.showResult();
      return true;
    }
    this.invalidate(true);
    return false;
  }

  // ───────────────────────────── 무대 뒤 입력 ─────────────────────────────

  private canvasXY(ev: { clientX: number; clientY: number }): { x: number; y: number; inside: boolean } {
    const r = this.bsCanvas.getBoundingClientRect();
    const x = ev.clientX - r.left;
    const y = ev.clientY - r.top;
    return { x, y, inside: x >= 0 && y >= 0 && x <= r.width && y <= r.height };
  }

  private bindCanvas(): void {
    const c = this.bsCanvas;
    c.addEventListener('pointerdown', (ev) => {
      if (this.loading) return;
      const { x, y } = this.canvasXY(ev);
      const L = this.layout;
      if (!L) return;
      const st = this.viewState().state;
      const hits = hitTest(L, st, x, y);
      const first = hits[0];
      if (!this.planningBlocked() && first && (first.kind === 'actor' || first.kind === 'actuator')) {
        const id = first.kind === 'actor' ? first.actorId : first.toolId;
        this.beginDrag(ev, first.kind, id, first.kind === 'actor' ? first.actorId : null, true);
      } else {
        // 끌 수 없는 곳: 탭으로만 처리
        this.beginDrag(ev, 'none', '', null, true);
      }
    });
    c.addEventListener('keydown', (ev) => this.onCanvasKey(ev));
    c.addEventListener('blur', () => {
      if (this.canvasFocus >= 0) {
        this.canvasFocus = -1;
        this.invalidate(false);
      }
    });
  }

  private beginDrag(ev: PointerEvent, kind: DragState['kind'], id: string, owner: ActorId | null, fromCanvas: boolean): void {
    this.drag = { kind, id, owner, x0: ev.clientX, y0: ev.clientY, active: false, pointerId: ev.pointerId, ghost: null, over: null, action: null, reason: null, fromCanvas };
    const move = (e: PointerEvent) => this.onDragMove(e);
    const up = (e: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      this.onDragEnd(e, false);
    };
    const cancel = (e: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      this.onDragEnd(e, true);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    if (!fromCanvas) ev.preventDefault();
  }

  private onDragMove(ev: PointerEvent): void {
    const d = this.drag;
    if (!d || ev.pointerId !== d.pointerId) return;
    if (!d.active) {
      if (d.kind === 'none') return;
      if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 9) return;
      d.active = true;
      const label =
        d.kind === 'tool'
          ? `${toolIcon(this.level, d.id)} ${this.level.tools.find((t) => t.id === d.id)?.name ?? d.id}`
          : d.kind === 'actor'
            ? `${this.level.actors.find((a) => a.id === d.id)?.glyph ?? ''} 이동`
            : `${this.level.tools.find((t) => t.id === d.id)?.name ?? d.id} 옮기기`;
      d.ghost = h('div', { class: 'drag-ghost', 'aria-hidden': 'true' }, label);
      document.body.appendChild(d.ghost);
      if (d.kind === 'actor' && d.id !== this.selectedActor) this.selectActor(d.id);
    }
    if (d.ghost) {
      d.ghost.style.left = `${ev.clientX}px`;
      d.ghost.style.top = `${ev.clientY}px`;
    }
    const { x, y, inside } = this.canvasXY(ev);
    const L = this.layout;
    let over: Target | null = null;
    if (inside && L) {
      if (d.kind === 'tool' && this.toolType(d.id) !== 'actuator') {
        over = hitTest(L, this.viewState().state, x, y).find((t) => t.kind === 'actuator' || t.kind === 'source') ?? null;
      } else over = dropTarget(L, x, y);
    }
    if (!sameTarget(over, d.over)) {
      d.over = over;
      const res = over ? this.dropAction(d, over) : null;
      d.action = res && 'action' in res ? res : null;
      d.reason = res && 'reason' in res ? res.reason : null;
      if (d.ghost) d.ghost.classList.toggle('bad', !!over && !d.action);
      this.invalidate(false);
    }
  }

  private onDragEnd(ev: PointerEvent, cancelled: boolean): void {
    const d = this.drag;
    this.drag = null;
    d?.ghost?.remove();
    if (!d) return;
    if (!d.active) {
      // 탭
      if (!cancelled && d.fromCanvas) this.onCanvasTap(ev);
      this.invalidate(false);
      return;
    }
    if (cancelled) {
      this.invalidate(true);
      return;
    }
    if (d.action) this.schedule(d.action.actorId, d.action.action);
    else if (d.over) toast(`놓을 수 없음: ${d.reason ?? '할 수 없는 행동'}`);
    this.invalidate(true);
  }

  private toolType(toolId: ToolId): string | null {
    return this.level.tools.find((t) => t.id === toolId)?.type ?? null;
  }

  /** 드래그 결과 행동(또는 거부 사유) */
  private dropAction(d: DragState, over: Target): { actorId: ActorId; action: Action } | { reason: string } {
    const s = this.session;
    const L = this.level;
    const beat = s.planBeat;
    const start = s.planStartState();
    const why = (actorId: ActorId, a: Action): string => {
      try {
        const r = validateAction(L, start, actorId, a, beat);
        return r.ok ? '다른 배우와 겹침' : r.message ?? (r.reason ? rejectMessage(r.reason) : '할 수 없음');
      } catch {
        return '할 수 없음';
      }
    };
    if (d.kind === 'none') return { reason: '' };
    if (d.kind === 'actor') {
      const legal = s.legal(d.id, beat);
      const moves = legal.filter((a) => a.type === 'move' && actionTargets(a).some((t) => sameTarget(t, over)));
      const walk = moves.find((m) => m.type === 'move' && m.gait === (this.pick.gait ?? 'walk')) ?? moves[0];
      if (walk) return { actorId: d.id, action: walk };
      const probe: Action =
        over.kind === 'exit' ? { type: 'move', path: [{ exit: over.exitId }], gait: 'walk' } : over.kind === 'cell' ? { type: 'move', path: [over.cell], gait: 'walk' } : { type: 'wait' };
      return { reason: why(d.id, probe) };
    }
    if (d.kind === 'tool') {
      const owner = d.owner ?? this.selectedActor;
      if (!owner) return { reason: '배우를 먼저 고르세요' };
      const legal = s.legal(owner, beat);
      const m = legal.filter((a) => (a.type === 'install' || a.type === 'attach') && a.tool === d.id && actionTargets(a).some((t) => sameTarget(t, over)));
      if (m.length === 1) return { actorId: owner, action: m[0] };
      if (m.length > 1) return { actorId: owner, action: m[0] };
      if (over.kind === 'cell') return { reason: why(owner, { type: 'install', tool: d.id, cell: over.cell }) };
      return { reason: this.session.requiredConflict(owner, beat) ? rejectMessage('REQUIRED_BEAT_CONFLICT') : '여기에는 연결할 수 없음' };
    }
    // 작동기 옮기기: 선택한 배우 → 다른 배우 순
    const order = [this.selectedActor, ...L.actors.map((a) => a.id)].filter((x, i, arr): x is string => !!x && arr.indexOf(x) === i);
    if (over.kind !== 'cell') return { reason: '작동기는 칸으로만 옮길 수 있음' };
    for (const actorId of order) {
      const legal = s.legal(actorId, beat);
      const m = legal.find((a) => a.type === 'shift' && a.actuator === d.id && sameTarget({ kind: 'cell', cell: a.cell }, over));
      if (m) return { actorId, action: m };
    }
    return { reason: this.selectedActor ? why(this.selectedActor, { type: 'shift', actuator: d.id, cell: over.cell }) : '손 닿는 배우가 없음' };
  }

  private onCanvasTap(ev: { clientX: number; clientY: number }): void {
    const L = this.layout;
    if (!L || this.loading) return;
    const { x, y } = this.canvasXY(ev);
    const st = this.viewState().state;
    const hits = hitTest(L, st, x, y);
    if (!hits.length) {
      if (this.selectedActor) this.selectActor(null);
      return;
    }
    const blocked = this.planningBlocked();
    if (!blocked && this.selectedActor) {
      const legal = this.legalNow();
      const visible = this.visibleNow(legal);
      // 1) 지금 보이는 후보 대상
      for (const t of hits) {
        const m = matchTarget(visible, t);
        if (m.length === 1 || (m.length > 1 && m.every((a) => JSON.stringify(a) === JSON.stringify(m[0])))) {
          this.schedule(this.selectedActor, m[0]);
          return;
        }
        if (m.length > 1) {
          this.pick = { ...this.pick, narrow: t };
          this.pending = null;
          this.listOpen = true;
          if (this.pick.category !== 'adjust') toast('후보가 여러 개 — 아래 목록에서 고르세요');
          this.invalidate(true);
          return;
        }
      }
      // 2) 조정 대상(바퀴·작동기) 고르기
      for (const t of hits) {
        if (t.kind === 'source' || (t.kind === 'actuator' && !hits.some((x) => x.kind === 'actor'))) {
          const key = t.kind === 'source' ? `src:${t.id}` : `act:${t.toolId}`;
          if (adjustSubs(this.level, legal).some((s) => s.key === key)) {
            this.pick = { ...emptyPick(), category: 'adjust', sub: key, gait: this.pick.gait };
            this.pending = null;
            this.invalidate(true);
            return;
          }
        }
      }
    }
    // 3) 배우 선택
    const actorHit = hits.find((t) => t.kind === 'actor');
    if (actorHit && actorHit.kind === 'actor') {
      this.selectActor(actorHit.actorId, true);
      return;
    }
    if (blocked) {
      toast(blocked);
      return;
    }
    // 4) 불가 사유 설명
    if (this.selectedActor) {
      const cellHit = hits.find((t) => t.kind === 'cell' || t.kind === 'exit');
      if (cellHit && (this.pick.category === null || this.pick.category === 'move')) {
        const probe: Action =
          cellHit.kind === 'exit' ? { type: 'move', path: [{ exit: cellHit.exitId }], gait: 'walk' } : { type: 'move', path: [(cellHit as { cell: { r: number; c: number } }).cell], gait: 'walk' };
        try {
          const r = validateAction(this.level, this.session.planStartState(), this.selectedActor, probe, this.session.planBeat);
          if (!r.ok) toast(`갈 수 없음: ${r.message ?? (r.reason ? rejectMessage(r.reason) : '')}`);
        } catch {
          /* 무시 */
        }
      } else if (cellHit && this.pick.category === 'install' && this.pick.sub) {
        const toolId = this.pick.sub.slice(5);
        if (cellHit.kind === 'cell') {
          try {
            const r = validateAction(this.level, this.session.planStartState(), this.selectedActor, { type: 'install', tool: toolId, cell: cellHit.cell }, this.session.planBeat);
            if (!r.ok) toast(`놓을 수 없음: ${r.message ?? (r.reason ? rejectMessage(r.reason) : '')}`);
          } catch {
            /* 무시 */
          }
        }
      }
    }
  }

  private onCanvasKey(ev: KeyboardEvent): void {
    const legal = this.legalNow();
    const visible = this.visibleNow(legal);
    const cands = this.selectedActor ? canvasTargets(this.level, legal, this.pick, visible) : [];
    const k = ev.key;
    if ((k === 'ArrowRight' || k === 'ArrowDown' || (k === 'Tab' && !ev.shiftKey)) && cands.length) {
      if (k === 'Tab' && this.canvasFocus >= cands.length - 1) {
        this.canvasFocus = -1;
        return; // 다음 요소로 포커스 이동 허용
      }
      ev.preventDefault();
      ev.stopPropagation();
      this.canvasFocus = (this.canvasFocus + 1) % cands.length;
      this.focusPendingFromCanvas(cands, visible);
    } else if ((k === 'ArrowLeft' || k === 'ArrowUp' || (k === 'Tab' && ev.shiftKey)) && cands.length) {
      if (k === 'Tab' && this.canvasFocus <= 0) {
        this.canvasFocus = -1;
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      this.canvasFocus = (this.canvasFocus - 1 + cands.length) % cands.length;
      this.focusPendingFromCanvas(cands, visible);
    } else if (k === 'Enter' && this.canvasFocus >= 0 && cands[this.canvasFocus]) {
      ev.preventDefault();
      ev.stopPropagation();
      const t = cands[this.canvasFocus];
      const m = matchTarget(visible, t);
      if (m.length && this.selectedActor) this.schedule(this.selectedActor, m[0]);
      else if (t.kind === 'source' || t.kind === 'actuator') {
        this.pick = { ...emptyPick(), category: 'adjust', sub: t.kind === 'source' ? `src:${t.id}` : `act:${t.toolId}` };
        this.canvasFocus = -1;
        this.invalidate(true);
      }
    }
  }

  private focusPendingFromCanvas(cands: Target[], visible: Action[]): void {
    const t = cands[this.canvasFocus];
    const m = t ? matchTarget(visible, t) : [];
    this.setPending(m[0] ?? null);
    this.invalidate(false);
  }

  private onKey(e: KeyboardEvent): void {
    if (this.disposed) return;
    if (isTextInput(document.activeElement)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (this.elOverlay.querySelector('.overlay.modal') && k !== 'Escape') return;
    if (document.activeElement === this.bsCanvas && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Tab'].includes(k)) return;
    if (/^[1-9]$/.test(k)) {
      const a = this.level.actors[Number(k) - 1];
      if (a) {
        e.preventDefault();
        this.selectActor(a.id, true);
      }
      return;
    }
    if (k === ' ' || k === 'Spacebar') {
      const ae = document.activeElement as HTMLElement | null;
      if (ae && ae.tagName === 'BUTTON' && ae !== this.btnStep) return; // 버튼 활성화는 그대로
      e.preventDefault();
      this.step();
      return;
    }
    if (k === 'p' || k === 'P' || k === 'ㅔ') {
      e.preventDefault();
      if (this.playing) this.pause();
      else this.play();
      return;
    }
    if (k === 'Backspace') {
      e.preventDefault();
      this.rewind();
      return;
    }
    if (k === 'Escape') {
      if (this.elOverlay.firstChild) {
        this.closeOverlay();
        return;
      }
      if (this.inspect) {
        this.inspect = null;
      } else if (this.pending || this.pick.sub || this.pick.category) {
        this.pick = { ...emptyPick(), gait: this.pick.gait };
        this.pending = null;
      } else this.selectActor(null);
      this.invalidate(true);
      return;
    }
    if ((k === 'ArrowRight' || k === 'ArrowLeft' || k === 'ArrowUp' || k === 'ArrowDown') && this.selectedActor) {
      const ae = document.activeElement as HTMLElement | null;
      // 후보 목록 안에서는 화살표로 이웃 후보로 이동
      if (ae && ae.classList.contains('cand')) {
        const list = [...this.elAction.querySelectorAll<HTMLButtonElement>('.cand')];
        const i = list.indexOf(ae as HTMLButtonElement);
        const j = k === 'ArrowRight' || k === 'ArrowDown' ? i + 1 : i - 1;
        if (list[j]) {
          e.preventDefault();
          list[j].focus();
        }
        return;
      }
      if (ae && (ae.tagName === 'BUTTON' || ae.closest('.tl-scroll'))) return;
      e.preventDefault();
      this.bsCanvas.focus();
      this.onCanvasKey(new KeyboardEvent('keydown', { key: k }));
      return;
    }
    if (k === 'Enter' && this.pending && this.selectedActor && document.activeElement === document.body) {
      e.preventDefault();
      this.schedule(this.selectedActor, this.pending);
    }
  }

  // ───────────────────────────── 타임라인 ─────────────────────────────

  private onTimelineCell(beat: number, actorId: ActorId | null): void {
    if (this.playing) this.pause();
    this.inspect = null;
    if (actorId) {
      if (this.selectedActor !== actorId) {
        this.selectedActor = actorId;
      }
      this.session.setPlanBeat(beat);
      const entry = getAction(this.session.plan, beat, actorId);
      this.pick = entry ? { ...emptyPick(), category: categoryOf(entry), sub: this.subFor(entry) } : emptyPick();
      this.pending = null;
      this.canvasFocus = -1;
    } else this.session.setPlanBeat(beat);
    this.invalidate(true);
  }

  private onHeadCell(beat: number): void {
    if (this.playing) this.pause();
    this.session.setPlanBeat(beat);
    this.pick = { ...emptyPick(), gait: this.pick.gait };
    this.pending = null;
    this.canvasFocus = -1;
    const rep = this.session.report(beat);
    if (rep && beat <= this.session.cursor) {
      this.inspect = { beat, q: this.worstQ(rep) };
      if (rep.errorAdded || rep.exposureAdded || rep.failures.length) this.guides = true;
      if (!this.isWide()) {
        const r = this.panels.screen.getBoundingClientRect();
        if (r.top < 0) window.scrollBy({ top: r.top - 6, behavior: this.reduceMotion ? 'auto' : 'smooth' });
      }
    } else this.inspect = null;
    this.invalidate(true);
  }

  private worstQ(rep: BeatReport): Subpose {
    let best: Subpose = 3;
    let score = Infinity;
    for (const sj of rep.subposes) {
      const exp = Math.max(0, ...Object.values(sj.exposure));
      const sc = sj.iou - exp * 2;
      if (sc < score) {
        score = sc;
        best = sj.q;
      }
    }
    return best;
  }

  // ───────────────────────────── 겹침 창 ─────────────────────────────

  private closeOverlay(): void {
    clear(this.elOverlay);
    this.failPanelBeat = null;
  }

  private overlay(card: HTMLElement, modal = true): void {
    clear(this.elOverlay);
    const wrap = h('div', { class: `overlay${modal ? ' modal' : ''}` }, card);
    if (modal) {
      wrap.addEventListener('click', (e) => {
        if (e.target === wrap) this.closeOverlay();
      });
    }
    this.elOverlay.appendChild(wrap);
    const f = card.querySelector<HTMLElement>('button, textarea, input');
    f?.focus({ preventScroll: true });
  }

  showFailure(beat: number): void {
    const s = this.session;
    const L = this.level;
    const rep = s.report(beat);
    if (!rep) return;
    this.failPanelBeat = beat;
    this.guides = true;
    this.inspect = { beat, q: this.worstQ(rep) };
    const items = rep.failures.map((f) => {
      const an = f.actorId ? L.actors.find((a) => a.id === f.actorId)?.name : null;
      return h(
        'li',
        null,
        h('strong', null, `✕ ${FAIL_LABEL[f.reason]}`),
        h('span', null, ` · ${f.beat}박 ${clockLabel(L, f.beat)}${an ? ` · ${an}` : ''}${f.roleId ? ` · ${roleName(L, f.roleId)}` : ''}`),
        h('div', { class: 'msg' }, f.message),
      );
    });
    const rw = h('button', { class: 'btn', type: 'button', 'data-testid': 'btn-fail-rewind' }, '⏮ 직전 박 되감기');
    rw.addEventListener('click', () => {
      this.closeOverlay();
      this.inspect = null;
      this.rewind();
    });
    const rs = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'btn-fail-restore' }, '↺ 리허설 복원…');
    rs.addEventListener('click', () => this.openRestore(beat));
    const cont = h('button', { class: 'btn ghost', type: 'button', 'data-testid': 'btn-fail-continue' }, '계속 보기');
    cont.addEventListener('click', () => {
      for (const f of rep.failures) this.failAck.add(`${f.reason}:${f.actorId ?? ''}`);
      this.closeOverlay();
      this.inspect = null;
      this.invalidate(true);
      if (s.cursor < s.total) this.play();
      else this.showResult();
    });
    const hint = this.fixHint(rep);
    const card = h(
      'div',
      { class: 'card fail-card', role: 'alertdialog', 'aria-label': '실패 원인', 'data-testid': 'fail-panel' },
      h('h2', null, `${beat}박에서 멈춤 — 실패`),
      h('ul', { class: 'fail-list' }, items),
      hint ? h('p', { class: 'hint' }, hint) : null,
      h('p', { class: 'muted small' }, '관객 스크린에 그 박의 가장 나쁜 세부 자세와 누락·돌출·노출 표시가 켜졌습니다. 타임라인 ✕ 칸도 확인하세요.'),
      h('div', { class: 'row' }, rw, rs, cont),
    );
    this.overlay(card, false);
    if (this.host.store.extras.sound) click('fail');
    this.invalidate(true);
  }

  private fixHint(rep: BeatReport): string {
    const L = this.level;
    const f = rep.failures[0];
    if (!f) return '';
    const an = f.actorId ? L.actors.find((a) => a.id === f.actorId) : null;
    switch (f.reason) {
      case 'MISSED_BUS':
        return `고칠 곳: ${an?.name ?? '배우'}이(가) ${an?.deadlineBeat ?? ''}박(${an?.deadlineBeat ? clockLabel(L, an.deadlineBeat) : ''})까지 출구에 닿도록 더 일찍 교대하고 이동하세요.`;
      case 'SUSPICION':
        return '고칠 곳: 타임라인 판정 줄의 △(+4 오차)·◉(+10 노출) 박을 탭해 어느 배우가 튀어나왔는지 보세요.';
      case 'POST_EXIT_CUE':
        return '고칠 곳: 마지막 퇴장 뒤에는 장치만 남습니다. 그 부위 장치의 위상·연결을 확인하세요.';
      case 'BOW':
        return '고칠 곳: 마지막 인사는 기계식 큐에 연결한 1회 래치가 해야 합니다.';
    }
  }

  openRestore(defaultBeat?: number): void {
    const s = this.session;
    const max = Math.max(0, s.cursor);
    let pickB = Math.max(0, Math.min(max, (defaultBeat ?? s.cursor) - 1));
    const out = h('output', { class: 'restore-out' });
    const range = h('input', { type: 'range', min: '0', max: String(max), value: String(pickB), 'aria-label': '되돌릴 박', 'data-testid': 'restore-range' }) as HTMLInputElement;
    const trunc = h('input', { type: 'checkbox', id: 'restore-trunc', 'data-testid': 'restore-trunc' }) as HTMLInputElement;
    const upd = () => {
      pickB = Number(range.value);
      out.textContent = `${pickB}박 끝 (${clockLabel(this.level, pickB)})으로 되돌리기`;
    };
    range.addEventListener('input', upd);
    upd();
    const quick = h('div', { class: 'row wrap' });
    const quicks: Array<[string, number]> = [['처음(0박)', 0]];
    if (defaultBeat) quicks.push([`실패 직전(${Math.max(0, defaultBeat - 1)}박)`, Math.max(0, defaultBeat - 1)]);
    for (const a of this.level.actors) if (a.deadlineBeat !== null && a.deadlineBeat < max) quicks.push([`${a.name} 마감 전(${a.deadlineBeat - 1}박)`, a.deadlineBeat - 1]);
    for (const [label, b] of quicks) {
      const btn = h('button', { class: 'chip', type: 'button' }, label);
      btn.addEventListener('click', () => {
        range.value = String(Math.max(0, Math.min(max, b)));
        upd();
      });
      quick.appendChild(btn);
    }
    const ok = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'btn-restore-ok' }, '↺ 이 박으로 복원');
    ok.addEventListener('click', () => {
      this.closeOverlay();
      this.inspect = null;
      this.pause();
      if (trunc.checked) s.setPlan(truncatePlan(s.plan, pickB), pickB + 1);
      s.goto(pickB);
      this.failPanelBeat = null;
      this.resultShown = false;
      toast(`${pickB}박으로 리허설 복원${trunc.checked ? ' — 이후 계획 지움' : ''}`);
      this.invalidate(true);
    });
    const cancel = h('button', { class: 'btn ghost', type: 'button' }, '취소');
    cancel.addEventListener('click', () => this.closeOverlay());
    this.overlay(
      h(
        'div',
        { class: 'card', role: 'dialog', 'aria-label': '리허설 복원', 'data-testid': 'restore-panel' },
        h('h2', null, '리허설 복원'),
        h('p', { class: 'muted' }, '되돌릴 박을 고르세요. 계획은 그대로 두고 그 박부터 다시 고칠 수 있습니다.'),
        range,
        out,
        quick,
        h('label', { class: 'check', for: 'restore-trunc' }, trunc, ' 그 박 이후 계획 지우기'),
        h('div', { class: 'row' }, ok, cancel),
      ),
    );
  }

  showResult(): void {
    const s = this.session;
    const L = this.level;
    this.resultShown = true;
    const o = s.outcome();
    if (o.success) this.host.store.markCleared(L.id);
    const rows = L.actors.map((a) => {
      const eb = o.exitBeats[a.id];
      const b = o.boarded[a.id];
      return h(
        'tr',
        null,
        h('th', { scope: 'row' }, h('span', { class: `glyph shape-${actorShape(L, a.id)}`, style: { background: a.color } }, a.glyph), ` ${a.name}`),
        h('td', null, eb !== null ? `${eb}박` : '—'),
        h('td', null, eb !== null ? clockLabel(L, eb) : '—'),
        h('td', null, a.deadlineBeat === null ? '의무 없음' : b === true ? '✓ 탑승' : '✕ 놓침'),
      );
    });
    const replay = h('button', { class: 'btn', type: 'button', 'data-testid': 'btn-result-replay' }, '⏵ 처음부터 관람');
    replay.addEventListener('click', () => {
      this.closeOverlay();
      s.goto(0);
      this.play();
    });
    const fix = h('button', { class: 'btn', type: 'button', 'data-testid': 'btn-result-fix' }, '↺ 리허설 복원…');
    fix.addEventListener('click', () => this.openRestore(o.failures[0]?.beat ?? s.cursor));
    const next = this.host.nextLevelId(L.id);
    const nextB = next
      ? (() => {
          const b = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'btn-result-next' }, '다음 무대 ▶');
          b.addEventListener('click', () => this.host.startLevel(next, { tutorial: true }));
          return b;
        })()
      : null;
    const title = h('button', { class: 'btn ghost', type: 'button', 'data-testid': 'btn-result-title' }, '처음 화면');
    title.addEventListener('click', () => this.host.goTitle());
    const fails = o.failures.slice(0, 6).map((f) => h('li', null, `✕ ${f.beat}박 ${FAIL_LABEL[f.reason]} — ${f.message}`));
    const card = h(
      'div',
      { class: `card result-card ${o.success ? 'win' : 'lose'}`, role: 'dialog', 'aria-label': '결과', 'data-testid': 'result' },
      h('h2', null, o.success ? '🎉 성공 — 용은 막차를 탔다' : '✕ 실패'),
      o.success
        ? h('p', null, '세 배우가 같은 차창 밖으로, 자기 없이 인사하는 용을 봅니다.')
        : h('p', null, '어느 배우·어느 박을 고칠지 아래 기록과 타임라인 ✕ 칸을 보세요.'),
      h(
        'table',
        { class: 'result-table' },
        h('thead', null, h('tr', null, h('th', null, '배우'), h('th', null, '퇴장 박'), h('th', null, '시각'), h('th', null, '탑승'))),
        h('tbody', null, rows),
      ),
      h(
        'p',
        { class: 'result-stats' },
        `의심 최종 ${o.suspicionFinal} / 최고 ${o.suspicionPeak} (한도 ${L.suspicionLimit})`,
        L.bow ? ` · 인사 ${o.bowCount}회${o.earlyBows ? ` · 이른 인사 ${o.earlyBows}회` : ''} (기준: ${L.bow.windowStart}~${L.bow.windowEnd}박 정확히 1회)` : '',
      ),
      fails.length ? h('ul', { class: 'fail-list' }, fails) : null,
      h('div', { class: 'row wrap' }, nextB, replay, fix, title),
    );
    this.overlay(card);
    this.invalidate(true);
  }

  openMenu(): void {
    const s = this.session;
    const L = this.level;
    const btn = (label: string, testid: string, fn: () => void, cls = 'btn') => {
      const b = h('button', { class: cls, type: 'button', 'data-testid': testid }, label);
      b.addEventListener('click', fn);
      return b;
    };
    const sound = this.host.store.extras.sound;
    const items: HTMLElement[] = [
      btn('↺ 리허설 복원…', 'menu-restore', () => this.openRestore(s.cursor + 1)),
      btn('⇅ 계획 내보내기 / 가져오기', 'menu-export', () => this.openExport()),
      btn(sound ? '🔊 박 소리 끄기' : '🔈 박 소리 켜기', 'menu-sound', () => {
        this.host.store.setExtras({ sound: !sound });
        if (!sound) click('accent');
        this.closeOverlay();
      }),
      btn(this.reduceMotion ? '움직임 줄이기 끄기' : '움직임 줄이기 켜기', 'menu-motion', () => {
        this.reduceMotion = !this.reduceMotion;
        this.host.store.setSettings({ reduceMotion: this.reduceMotion });
        this.closeOverlay();
        this.invalidate(true);
      }),
    ];
    if (L.tutorial?.length) items.push(btn('? 안내 다시 보기', 'menu-tutorial', () => {
      this.closeOverlay();
      this.startTutorial();
    }));
    const sols = this.host.solutions(L.id).filter((x) => x.expect === 'pass');
    for (const sol of sols) {
      items.push(
        btn(`📜 참조 해법 불러오기: ${sol.name}`, `menu-sol-${sol.id}`, () => {
          if (!window.confirm(`참조 해법 "${sol.name}"으로 계획을 바꿉니다. 지금 계획은 사라집니다. (스포일러)`)) return;
          this.closeOverlay();
          this.pause();
          s.setPlan(sol.plan, 1);
          s.goto(0);
          toast(`참조 해법 "${sol.name}"을 불러왔습니다 — 재생해 보세요`);
        }),
      );
    }
    items.push(btn('⌂ 처음 화면', 'menu-title', () => this.host.goTitle(), 'btn ghost'));
    items.push(btn('닫기', 'menu-close', () => this.closeOverlay(), 'btn ghost'));
    this.overlay(
      h(
        'div',
        { class: 'card menu-card', role: 'dialog', 'aria-label': '메뉴', 'data-testid': 'menu' },
        h('h2', null, '메뉴'),
        h('p', { class: 'muted small' }, '키보드: 1·2·3 배우 · 화살표/Tab 대상 · Enter 확정 · Space 한 박 · P 재생 · Backspace 되감기 · Esc 취소'),
        h('div', { class: 'col' }, items),
      ),
    );
  }

  openExport(): void {
    const s = this.session;
    const ta = h('textarea', { class: 'plan-text', rows: '6', readonly: true, 'aria-label': '현재 계획 JSON', 'data-testid': 'export-text' }) as HTMLTextAreaElement;
    ta.value = serializePlan(s.plan);
    const copy = h('button', { class: 'btn', type: 'button', 'data-testid': 'btn-copy' }, '복사');
    copy.addEventListener('click', async () => {
      ta.select();
      try {
        await navigator.clipboard.writeText(ta.value);
        toast('복사했습니다');
      } catch {
        try {
          document.execCommand('copy');
          toast('복사했습니다');
        } catch {
          toast('복사하지 못했습니다 — 글자를 직접 선택해 복사하세요');
        }
      }
    });
    const inp = h('textarea', { class: 'plan-text', rows: '6', placeholder: '여기에 계획 JSON 을 붙여 넣으세요', 'aria-label': '가져올 계획 JSON', 'data-testid': 'import-text' }) as HTMLTextAreaElement;
    const imp = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'btn-import' }, '가져오기');
    const err = h('p', { class: 'err', role: 'alert' });
    imp.addEventListener('click', () => {
      try {
        const plan = parsePlan(inp.value);
        if (plan.levelId !== this.level.id) {
          if (this.host.levelExists(plan.levelId)) {
            this.host.startLevel(plan.levelId, { plan });
            return;
          }
          err.textContent = `알 수 없는 무대: ${plan.levelId}`;
          return;
        }
        this.closeOverlay();
        this.pause();
        s.setPlan(plan, 1);
        s.goto(0);
        toast(`계획을 가져왔습니다 (${plan.entries.length}개 행동)`);
      } catch (e) {
        err.textContent = `가져오기 실패: ${(e as Error).message}`;
      }
    });
    const close = h('button', { class: 'btn ghost', type: 'button' }, '닫기');
    close.addEventListener('click', () => this.closeOverlay());
    this.overlay(
      h(
        'div',
        { class: 'card', role: 'dialog', 'aria-label': '계획 내보내기와 가져오기', 'data-testid': 'export-panel' },
        h('h2', null, '계획 내보내기 / 가져오기'),
        h('label', null, '현재 계획 (복사용)'),
        ta,
        h('div', { class: 'row' }, copy),
        h('label', null, '가져오기'),
        inp,
        err,
        h('div', { class: 'row' }, imp, close),
      ),
    );
  }

  // ───────────────────────────── 튜토리얼 ─────────────────────────────

  startTutorial(): void {
    const steps = this.level.tutorial;
    if (!steps?.length) return;
    this.tutorial?.finish(true);
    this.tutorial = new TutorialRunner(steps, {
      focusEl: (f) => (f ? this.panels[f] ?? null : null),
      cursor: () => this.session.cursor,
      onDone: () => {
        this.host.store.setTutorialDone(this.level.id);
        this.tutorial = null;
      },
    });
    if (this.root.isConnected) this.elDock.prepend(this.tutorial.el);
    requestAnimationFrame(() => this.tutorial?.position());
  }

  // ───────────────────────────── QA 훅 ─────────────────────────────

  /** 판정 캐시에서 n박 보고서(필요하면 계산) */
  reportAt(n: number): BeatReport | undefined {
    this.session.ensure(n);
    return this.session.report(n);
  }

  scheduleAt(beat: number, actorId: ActorId, action: Action | null): void {
    this.session.schedule(beat, actorId, action);
    this.invalidate(true);
  }

  /** 무대 뒤 대상의 화면(client) 좌표 — QA 스크립트가 실제 탭 위치를 찾을 때 쓴다 */
  targetClientPoint(t: Target): { x: number; y: number } | null {
    const r = this.bsCanvas.getBoundingClientRect();
    const L = this.getLayout(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)));
    const p = targetCenter(L, this.viewState().state, t);
    return p ? { x: r.left + p.x, y: r.top + p.y } : null;
  }

  /** 현재 무대 뒤에 강조된 후보 대상 */
  candidateTargets(): Target[] {
    const legal = this.legalNow();
    return this.selectedActor ? canvasTargets(this.level, legal, this.pick, this.visibleNow(legal)) : [];
  }

  shapeChar(actorId: ActorId): string {
    return SHAPE_CHAR[actorShape(this.level, actorId)];
  }
}
