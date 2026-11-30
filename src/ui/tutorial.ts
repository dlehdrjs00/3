/**
 * 튜토리얼 실행기: level.tutorial(TutorialStep[]) 을 순서대로 보여 준다.
 * until: tap(‘다음’ 버튼) / planned(그 종류 행동을 예약) / beat(커서가 그 박에 도달).
 */
import type { Action, CellRef, TutorialStep } from '../core/types';
import { h } from './dom';

export interface TutorialHost {
  focusEl(focus: TutorialStep['focus']): HTMLElement | null;
  onDone(skipped: boolean): void;
  cursor(): number;
  /** 칸 이름(예: '2레일·1열') — 틀린 칸 안내용 */
  cellName?(c: CellRef): string;
}

/** 예약 행동이 겨냥한 칸: 설치·옮기기는 그 칸, 이동은 도착 칸(출구면 없음) */
function targetCell(a: Action): CellRef | null {
  if (a.type === 'install' || a.type === 'shift') return a.cell;
  if (a.type === 'move') {
    const last = a.path[a.path.length - 1];
    return last && 'r' in last ? last : null;
  }
  return null;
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
    // 왼쪽: 머리줄(안내·단계·조건) + 본문, 오른쪽: 건너뛰기/다음 — 휴대폰 도크 높이를 아끼려고 두 칸으로 놓는다
    this.el = h(
      'div',
      { class: 'tutorial', role: 'dialog', 'aria-live': 'polite', 'aria-label': '안내', 'data-testid': 'tutorial' },
      h(
        'div',
        { class: 'tut-main' },
        h('div', { class: 'tut-head' }, h('span', { class: 'tut-badge' }, '안내'), this.countEl, this.hintEl),
        this.textEl,
      ),
      h('div', { class: 'tut-actions' }, skip, this.nextBtn),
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
    this.nextBtn.textContent = this.idx === this.steps.length - 1 ? '시작' : '다음';
    this.hintEl.textContent =
      st.until.kind === 'planned'
        ? '· 직접 예약하면 넘어가요'
        : st.until.kind === 'beat'
          ? `· ${st.until.beat}박까지 진행하면 넘어가요`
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
    const reduce = document.documentElement.classList.contains('reduce-motion') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // 강조 패널이 도크에 가려지면 아래가 보이도록(위가 화면 밖으로 나가지 않는 만큼) 올리고, 위로 벗어났으면 내린다
    let dy = 0;
    if (r.top < 0) dy = r.top - 8;
    else if (r.bottom > dockTop - 4) dy = Math.min(r.bottom - dockTop + 8, Math.max(0, r.top - 8));
    if (Math.abs(dy) > 2) window.scrollBy({ top: dy, behavior: reduce ? 'auto' : 'smooth' });
  }

  advance(): void {
    this.idx++;
    this.show();
  }

  /** 예약 통지. until.cell 이 있으면 그 칸을 겨냥한 예약만 인정하고, 아니면 다시 해 보라고 안내한다. */
  onPlanned(action: Action): void {
    const st = this.step;
    if (!this.active || !st || st.until.kind !== 'planned' || st.until.actionType !== action.type) return;
    const want = st.until.cell;
    if (want) {
      const got = targetCell(action);
      if (!got || got.r !== want.r || got.c !== want.c) {
        const name = this.host.cellName ? this.host.cellName(want) : `${want.r + 1}레일·${want.c + 1}열`;
        this.hintEl.textContent = `· ✕ 그 칸이 아니에요 — ${name} 칸으로 다시 예약해 보세요`;
        this.el.classList.add('tut-retry');
        return;
      }
    }
    this.el.classList.remove('tut-retry');
    this.advance();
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
