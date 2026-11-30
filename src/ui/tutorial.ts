/**
 * 튜토리얼 실행기: level.tutorial(TutorialStep[]) 을 순서대로 보여 준다.
 * until: tap(‘다음’ 버튼) / planned(그 종류 행동을 예약) / beat(커서가 그 박에 도달).
 */
import type { Action, CellRef, TutorialStep } from '../core/types';
import { actionTargetCell, autoPassNote } from './a11y';
import { h } from './dom';

export interface TutorialHost {
  focusEl(focus: TutorialStep['focus']): HTMLElement | null;
  /** hadFocus: 끝날 때 키보드 초점이 말풍선 안에 있었는가(그러면 화면이 초점을 이어받는다) */
  onDone(skipped: boolean, hadFocus?: boolean): void;
  cursor(): number;
  /** 칸 이름(예: '2레일·1열') — 틀린 칸 안내용 */
  cellName?(c: CellRef): string;
  /** 그 상자의 아래쪽이 보이는 한계 y(고정 도크와 가로로 겹칠 때만 도크 윗변). 없으면 도크 윗변 */
  visibleBottom?(r: DOMRect): number;
  /** 단계가 바뀌어 보인 뒤(화면이 키보드 사용자의 초점을 '한 박'으로 옮기는 등) */
  onStep?(step: TutorialStep): void;
  /**
   * 지금 계획이 이 직접 예약(planned) 단계를 이미 만족하나(8단계 G8-4, a11y.ts plannedStepSatisfied) — 그러면 그 단계를 자동으로 넘긴다.
   * 안내 다시 보기·안내보다 먼저 예약해 둔 경우 '이미 한 예약을 다시 하라'에 갇히지 않게.
   */
  planSatisfied?(step: TutorialStep): boolean;
}

/** 예약 행동이 겨냥한 칸: 설치·옮기기는 그 칸, 이동은 도착 칸(출구면 없음) — 자동 통과 판정(a11y.ts)과 같은 규칙 */
function targetCell(a: Action): CellRef | null {
  return actionTargetCell(a);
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
      // 모달이 아닌 안내 말풍선(화면을 조작하며 읽음) — 초점을 가두지 않으므로 dialog 가 아니라 이름 붙은 영역
      { class: 'tutorial', role: 'region', 'aria-live': 'polite', 'aria-label': '안내', 'data-testid': 'tutorial' },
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
    // 직접 예약 단계를 지금 계획이 이미 만족하면 자동으로 넘긴다(G8-4) — 넘긴 단계 번호는 힌트 자리에 남긴다.
    // 마지막 단계는 넘기지 않는다(생성 중에 안내가 끝나 버리지 않게 — 끝은 늘 사용자의 '시작'·건너뛰기·박 진행)
    const passed: number[] = [];
    while (this.idx < this.steps.length - 1 && this.step && this.step.until.kind === 'planned' && this.host.planSatisfied?.(this.step)) {
      passed.push(this.idx + 1);
      this.idx++;
    }
    const st = this.step;
    if (!st) return this.finish(false);
    const hadFocus = this.el.contains(document.activeElement);
    this.textEl.textContent = st.text;
    this.el.classList.remove('tut-retry', 'tut-hold');
    this.hintEl.removeAttribute('role');
    this.hintEl.removeAttribute('data-testid');
    this.countEl.textContent = `${this.idx + 1} / ${this.steps.length}`;
    this.nextBtn.hidden = st.until.kind !== 'tap';
    this.nextBtn.textContent = this.idx === this.steps.length - 1 ? '시작' : '다음';
    const base =
      st.until.kind === 'planned'
        ? '· 직접 예약하면 넘어가요'
        : st.until.kind === 'beat'
          ? `· ${st.until.beat}박까지 진행하면 넘어가요`
          : '';
    this.hintEl.textContent = passed.length ? `· ${autoPassNote(passed)} ${base}`.trim() : base;
    this.setFocus(st.focus);
    // 키보드로 '다음'을 눌러 그 버튼이 숨으면(직접 예약·박 진행 단계) 초점을 강조한 영역의 첫 버튼으로 옮긴다 — 본문으로 떨어지지 않게
    if (hadFocus && this.nextBtn.hidden && !this.el.contains(document.activeElement)) {
      const sel = 'button:not([disabled]), [tabindex]:not([tabindex="-1"])';
      const t = [...(this.focused?.querySelectorAll<HTMLElement>(sel) ?? [])].find((x) => x.getClientRects().length > 0);
      (t ?? this.el.querySelector<HTMLElement>('[data-testid="btn-tut-skip"]'))?.focus({ preventScroll: true });
    }
    this.host.onStep?.(st);
    if (st.until.kind === 'beat' && this.host.cursor() >= st.until.beat) {
      window.setTimeout(() => this.onBeat(this.host.cursor()), 0);
    }
  }

  /** 지금 단계의 '다음' 버튼 글자('다음' / 마지막 단계 '시작') */
  tapLabel(): string {
    return this.nextBtn.textContent || '다음';
  }

  /**
   * 박 진행 보류 안내(7단계 E3-8): 'tap'·'planned' 단계에서 사용자가 박을 넘기려 하면 힌트 자리에 이유를 띄운다(role=status).
   * 단계가 바뀌면(show) 지워진다.
   */
  hold(text: string): void {
    if (!this.active) return;
    const again = this.el.classList.contains('tut-hold') && this.hintEl.textContent === text;
    this.el.classList.remove('tut-retry');
    this.el.classList.add('tut-hold');
    this.hintEl.setAttribute('role', 'status');
    this.hintEl.setAttribute('data-testid', 'tut-hold');
    if (again) {
      // 같은 문구를 다시 누르면 비웠다가 채워 스크린리더가 한 번 더 읽게 한다
      const el = this.hintEl;
      el.textContent = '';
      window.setTimeout(() => {
        if (this.active && this.el.classList.contains('tut-hold')) el.textContent = text;
      }, 30);
    } else this.hintEl.textContent = text;
    this.position();
  }

  /** 안내 카드의 주 버튼(화면 진입 시 초점, O-17): 보이는 '다음'/'시작', 없으면 '건너뛰기' */
  mainButton(): HTMLButtonElement | null {
    if (!this.active) return null;
    if (!this.nextBtn.hidden) return this.nextBtn;
    return this.el.querySelector<HTMLButtonElement>('[data-testid="btn-tut-skip"]');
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
    const dockTop = this.host.visibleBottom ? this.host.visibleBottom(r) : this.el.closest('.dock')?.getBoundingClientRect().top ?? window.innerHeight;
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

  /**
   * 예약 통지. until.cell 이 있으면 그 칸을 겨냥한 예약만 인정하고, 아니면 다시 해 보라고 안내한다(R-12.12).
   * 반환: false = 틀린 칸이라 이 단계에 머묾(화면은 같은 박을 다시 고치게 계획 박을 되돌린다).
   */
  onPlanned(action: Action): boolean {
    const st = this.step;
    if (!this.active || !st || st.until.kind !== 'planned' || st.until.actionType !== action.type) return true;
    const want = st.until.cell;
    if (want) {
      const got = targetCell(action);
      if (!got || got.r !== want.r || got.c !== want.c) {
        const name = this.host.cellName ? this.host.cellName(want) : `${want.r + 1}레일·${want.c + 1}열`;
        const gotName = got ? (this.host.cellName ? this.host.cellName(got) : `${got.r + 1}레일·${got.c + 1}열`) : '';
        this.hintEl.textContent = `✕ 그 칸이 아니에요${gotName ? `(${gotName})` : ''} — ${name} 칸으로 다시 예약해 보세요`;
        this.el.classList.remove('tut-hold');
        this.hintEl.removeAttribute('data-testid');
        this.el.classList.add('tut-retry');
        this.hintEl.setAttribute('role', 'alert');
        this.position();
        return false;
      }
    }
    this.el.classList.remove('tut-retry');
    this.hintEl.removeAttribute('role');
    this.advance();
    return true;
  }

  onBeat(cursor: number): void {
    const st = this.step;
    if (this.active && st && st.until.kind === 'beat' && cursor >= st.until.beat) this.advance();
  }

  finish(skipped: boolean): void {
    if (!this.active) return;
    this.active = false;
    const hadFocus = this.el.contains(document.activeElement);
    this.focused?.classList.remove('tut-focus');
    this.el.remove();
    this.host.onDone(skipped, hadFocus);
  }
}
