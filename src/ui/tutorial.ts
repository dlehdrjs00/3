/**
 * 튜토리얼 실행기: level.tutorial(TutorialStep[]) 을 순서대로 보여 준다.
 * until: tap(‘다음’ 버튼) / planned(그 종류 행동을 예약) / beat(커서가 그 박에 도달).
 */
import type { ActionType, TutorialStep } from '../core/types';
import { h } from './dom';

export interface TutorialHost {
  focusEl(focus: TutorialStep['focus']): HTMLElement | null;
  onDone(skipped: boolean): void;
  cursor(): number;
}

export class TutorialRunner {
  readonly el: HTMLElement;
  private idx = 0;
  private steps: TutorialStep[];
  private host: TutorialHost;
  private focused: HTMLElement | null = null;
  private textEl: HTMLElement;
  private countEl: HTMLElement;
  private nextBtn: HTMLButtonElement;
  private hintEl: HTMLElement;
  active = true;

  constructor(steps: TutorialStep[], host: TutorialHost) {
    this.steps = steps;
    this.host = host;
    this.textEl = h('p', { class: 'tut-text' });
    this.countEl = h('span', { class: 'tut-count' });
    this.hintEl = h('span', { class: 'tut-hint' });
    this.nextBtn = h('button', { class: 'btn primary small', type: 'button', 'data-testid': 'btn-tut-next' }, '다음');
    this.nextBtn.addEventListener('click', () => this.advance());
    const skip = h('button', { class: 'btn ghost small', type: 'button', 'data-testid': 'btn-tut-skip' }, '건너뛰기');
    skip.addEventListener('click', () => this.finish(true));
    this.el = h(
      'div',
      { class: 'tutorial', role: 'dialog', 'aria-live': 'polite', 'aria-label': '안내', 'data-testid': 'tutorial' },
      h('div', { class: 'tut-head' }, h('span', { class: 'tut-badge' }, '안내'), this.countEl),
      this.textEl,
      h('div', { class: 'tut-actions' }, this.hintEl, h('span', { class: 'spacer' }), skip, this.nextBtn),
    );
    this.show();
  }

  get step(): TutorialStep | null {
    return this.steps[this.idx] ?? null;
  }

  private show(): void {
    const st = this.step;
    if (!st) return this.finish(false);
    this.textEl.textContent = st.text;
    this.countEl.textContent = `${this.idx + 1} / ${this.steps.length}`;
    this.nextBtn.hidden = st.until.kind !== 'tap';
    this.hintEl.textContent =
      st.until.kind === 'planned'
        ? '👉 직접 예약하면 다음으로'
        : st.until.kind === 'beat'
          ? `👉 ${st.until.beat}박까지 진행하면 다음으로`
          : '';
    this.setFocus(st.focus);
    if (st.until.kind === 'beat' && this.host.cursor() >= st.until.beat) {
      window.setTimeout(() => this.onBeat(this.host.cursor()), 0);
    }
  }

  private setFocus(f: TutorialStep['focus']): void {
    this.focused?.classList.remove('tut-focus');
    this.focused = f ? this.host.focusEl(f) : null;
    this.focused?.classList.add('tut-focus');
    requestAnimationFrame(() => this.position());
  }

  /** 말풍선은 아래 도크 맨 위에 붙어 있어 패널을 가리지 않는다. 강조 패널이 화면 밖이면 보이게 스크롤한다. */
  position(): void {
    const f = this.focused;
    if (!f || !f.isConnected || f.closest('.dock')) return;
    const r = f.getBoundingClientRect();
    const dockTop = this.el.closest('.dock')?.getBoundingClientRect().top ?? window.innerHeight;
    if (r.top < 0 || r.top > dockTop - 40) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollBy({ top: r.top - 8, behavior: reduce ? 'auto' : 'smooth' });
    }
  }

  advance(): void {
    this.idx++;
    this.show();
  }

  onPlanned(t: ActionType): void {
    const st = this.step;
    if (this.active && st && st.until.kind === 'planned' && st.until.actionType === t) this.advance();
  }

  onBeat(cursor: number): void {
    const st = this.step;
    if (this.active && st && st.until.kind === 'beat' && cursor >= st.until.beat) this.advance();
  }

  finish(skipped: boolean): void {
    if (!this.active) return;
    this.active = false;
    this.focused?.classList.remove('tut-focus');
    this.el.remove();
    this.host.onDone(skipped);
  }
}
