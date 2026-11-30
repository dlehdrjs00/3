/** 박자 타임라인 — 가로 스크롤, 배우별 트랙. DOM 버튼 격자(탭·키보드·스크린리더). */
import { clockLabel, getAction, isRequiredBeat } from '../core';
import type { ActorId, LevelData } from '../core/types';
import { cellErrorText, exitDesc, gridMove } from './a11y';
import { h } from './dom';
import { errorCauses, stillBoundText } from './diagnose';
import { actorShape, failLabel, shortActionLabel } from './labels';
import type { Session } from './session';

export interface TimelineState {
  selectedActor: ActorId | null;
  planBeat: number;
  cursor: number;
  failBeat: number | null;
  inspectBeat: number | null;
  locked: boolean;
}

export interface TimelineCallbacks {
  onCell(beat: number, actorId: ActorId | null): void;
  /** 머리 칸: 계획 박 선택 + (진행한 박이면) 그 박 판정 검사 */
  onHead(beat: number): void;
}

export const CELL_W = 46;

export class Timeline {
  readonly el: HTMLElement;
  private scroller: HTMLElement;
  private grid: HTMLElement;
  private level: LevelData;
  private actorCells = new Map<string, HTMLButtonElement>();
  private headCells: HTMLButtonElement[] = [];
  private rowLabels = new Map<ActorId, HTMLElement>();
  private lastScrollBeat = -1;
  /** 로빙 tabindex: Tab 으로 멈추는 칸은 하나(0 줄 = 머리 칸, 1.. = 배우 줄). 화살표·Home/End·PageUp/Down 으로 옮긴다 */
  private active: { row: number; beat: number } = { row: 0, beat: 1 };

  constructor(level: LevelData, cb: TimelineCallbacks) {
    this.level = level;
    const N = level.totalBeats;
    this.grid = h('div', {
      class: 'tl-grid',
      role: 'grid',
      'aria-label': '박자 타임라인 — 화살표로 칸 이동, Home·End 처음·끝 박, Enter 로 고르기',
      style: { gridTemplateColumns: `var(--tl-label-w) repeat(${N}, ${CELL_W}px)` },
    });
    // grid → row → (columnheader | rowheader | gridcell) 구조(O-18). 줄 묶음(.tl-row)은 display: contents 라 CSS 격자 배치는 그대로.
    // 칸은 버튼 그대로(Enter·Space·클릭으로 고르기)이고 역할만 격자 칸으로 알린다.
    // 머리 줄
    const headRow = h('div', { class: 'tl-row', role: 'row' });
    headRow.appendChild(h('div', { class: 'tl-corner tl-label', role: 'columnheader' }, h('span', null, '박'), h('small', null, '판정')));
    for (let n = 1; n <= N; n++) {
      const b = h('button', {
        class: 'tl-head',
        type: 'button',
        role: 'columnheader',
        'data-beat': n,
        'data-head': '1',
        'data-testid': `tl-head-${n}`,
        tabindex: n === 1 ? '0' : '-1',
      });
      this.headCells.push(b);
      headRow.appendChild(b);
    }
    this.grid.appendChild(headRow);
    // 배우 줄
    for (const a of level.actors) {
      const row = h('div', { class: 'tl-row', role: 'row' });
      const lab = h(
        'div',
        { class: 'tl-label tl-actor-label', role: 'rowheader', style: { '--actor': a.color } as unknown as Record<string, string> },
        h('span', { class: `glyph shape-${actorShape(level, a.id)}`, style: { background: a.color } }, a.glyph),
        h('span', { class: 'tl-actor-name' }, a.name),
      );
      this.rowLabels.set(a.id, lab);
      row.appendChild(lab);
      for (let n = 1; n <= N; n++) {
        const b = h('button', {
          class: 'tl-cell',
          type: 'button',
          role: 'gridcell',
          'data-beat': n,
          'data-actor': a.id,
          'data-testid': `tl-${a.id}-${n}`,
          tabindex: '-1',
        });
        this.actorCells.set(`${a.id}:${n}`, b);
        row.appendChild(b);
      }
      this.grid.appendChild(row);
    }
    this.scroller = h('div', { class: 'tl-scroll', tabindex: '-1' }, this.grid);
    this.el = h(
      'section',
      { class: 'panel timeline-panel', 'data-testid': 'timeline', 'aria-label': '박자 타임라인', 'data-focus': 'timeline' },
      h(
        'div',
        { class: 'panel-title' },
        h('h2', { class: 'pt-h' }, '박자 타임라인'),
        h('span', { class: 'legend' }, '● 필수 박 · ○ 빈 박 · ⚠ 충돌 · △+4 오차 · ◉+10 노출 · ✕ 실패 · 머리 칸 탭 = 그 박 보기'),
      ),
      this.scroller,
    );
    // 격자 안 화살표: 이웃 칸으로 초점만 옮김(고르기는 Enter/Space = 버튼 누르기). 창(window) 단축키로 새지 않게 막는다
    this.grid.addEventListener('keydown', (ev) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = (ev.target as HTMLElement).closest('button');
      if (!t) return;
      const pos = this.posOf(t);
      if (!pos) return;
      const mv = gridMove(ev.key, pos.row, pos.beat, level.actors.length + 1, N);
      if (!mv) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.setActive(mv.row, mv.beat, true);
    });
    this.grid.addEventListener('focusin', (ev) => {
      const t = (ev.target as HTMLElement).closest('button');
      const pos = t ? this.posOf(t) : null;
      if (pos) this.setActive(pos.row, pos.beat, false);
    });
    this.grid.addEventListener('click', (ev) => {
      const t = (ev.target as HTMLElement).closest('button');
      if (!t) return;
      const beat = Number(t.getAttribute('data-beat'));
      if (!beat) return;
      if (t.getAttribute('data-head')) cb.onHead(beat);
      else cb.onCell(beat, (t.getAttribute('data-actor') as ActorId | null) ?? null);
    });
  }

  private cellAt(row: number, beat: number): HTMLButtonElement | undefined {
    if (row <= 0) return this.headCells[beat - 1];
    const a = this.level.actors[row - 1];
    return a ? this.actorCells.get(`${a.id}:${beat}`) : undefined;
  }

  private posOf(el: Element): { row: number; beat: number } | null {
    const beat = Number(el.getAttribute('data-beat'));
    if (!beat) return null;
    if (el.getAttribute('data-head')) return { row: 0, beat };
    const i = this.level.actors.findIndex((a) => a.id === el.getAttribute('data-actor'));
    return i >= 0 ? { row: i + 1, beat } : null;
  }

  /** Tab 이 멈출 칸을 (row, beat) 로 옮긴다(이전 칸은 tabindex -1). focus=true 면 그 칸에 초점 */
  private setActive(row: number, beat: number, focus: boolean): void {
    const prev = this.cellAt(this.active.row, this.active.beat);
    const next = this.cellAt(row, beat);
    if (!next) return;
    if (prev && prev !== next) prev.tabIndex = -1;
    next.tabIndex = 0;
    this.active = { row, beat };
    if (focus) next.focus({ preventScroll: false });
  }

  /** 지금 Tab 이 멈추는 칸(검수·테스트용) */
  activeCell(): HTMLButtonElement | undefined {
    return this.cellAt(this.active.row, this.active.beat);
  }

  update(s: Session, ts: TimelineState): void {
    const L = this.level;
    const N = L.totalBeats;
    // 로빙 tabindex: 격자 안에 초점이 없으면 Tab 정지 칸을 계획 박(고른 배우 줄, 없으면 머리 줄)으로 맞춘다
    if (!this.grid.contains(document.activeElement)) {
      const row = ts.selectedActor ? L.actors.findIndex((a) => a.id === ts.selectedActor) + 1 : 0;
      this.setActive(Math.max(0, row), Math.max(1, Math.min(N, ts.planBeat)), false);
    }
    for (let n = 1; n <= N; n++) {
      const hc = this.headCells[n - 1];
      const marks: string[] = [];
      let cls = 'tl-head';
      if (L.busBeat === n) {
        marks.push('🚌막차');
        cls += ' bus';
      }
      if (n === N) {
        marks.push('끝');
        cls += ' end';
      }
      if (L.bow && n >= L.bow.windowStart && n <= L.bow.windowEnd) cls += ' bow';
      if (n === ts.cursor) cls += ' cursor';
      if (n === ts.planBeat) cls += ' plan';
      if (n <= ts.cursor) cls += ' done';
      if (n === ts.failBeat) cls += ' failbeat';
      if (n === ts.inspectBeat) cls += ' inspect';
      const clock = clockLabel(L, n);
      // 판정 표시(진행한 박): ✓ / △+4 오차 / ◉+10 노출 / ✕ 실패
      const r = s.report(n);
      let judge = '';
      let jl = '';
      if (r) {
        const parts: string[] = [];
        if (r.failures.length) {
          cls += ' fail';
          parts.push('✕');
        }
        if (r.errorAdded) {
          cls += ' err';
          parts.push('△+4');
        }
        if (r.exposureAdded) {
          cls += ' exp';
          parts.push('◉+10');
        }
        if (!parts.length) {
          cls += ' ok';
          parts.push('✓');
        }
        judge = parts.join('');
        jl = `판정: ${r.failures.length ? '실패 ' + r.failures.map((f) => failLabel(L, f.reason)).join(', ') + ', ' : ''}${
          r.errorAdded ? `오차 +4(${errorCauses(L, r).join(' · ') || '윤곽·부위 큐'}), ` : ''
        }${r.exposureAdded ? '노출 +10, ' : ''}의심 ${r.suspicionAfter}`;
      }
      // 배우 칸 aria 에도 그 박의 오차(△)를 — 줄(배우)을 따라 읽는 스크린리더 사용자가 머리 칸까지 가지 않아도 알게(7단계 E3-5)
      const errText = r ? cellErrorText(r.errorAdded, r.errorAdded ? errorCauses(L, r) : []) : '';
      hc.className = cls;
      hc.textContent = '';
      hc.appendChild(h('span', { class: 'n' }, String(n)));
      const sub = judge || (marks.length ? marks.join(' ') : n % 5 === 0 || n === 1 ? clock.slice(3) : '');
      hc.appendChild(h('span', { class: judge ? 'j' : 't' }, sub));
      if (jl) hc.title = `${n}박 ${jl}`;
      else hc.removeAttribute('title');
      hc.setAttribute(
        'aria-label',
        `${n}박 ${clock}${marks.length ? ' ' + marks.join(' ') : ''}${n === ts.cursor ? ' 현재 박' : ''}${n === ts.planBeat ? ' 계획 박' : ''}${jl ? ', ' + jl : ', 아직 진행 전'}`,
      );

      for (const a of L.actors) {
        const cell = this.actorCells.get(`${a.id}:${n}`);
        if (!cell) continue;
        const prev = s.predState(n - 1);
        const ast = prev.actors[a.id];
        const bound = ast?.boundRole ?? null;
        const gone = !ast || ast.cell === null;
        const req = bound ? isRequiredBeat(L, bound, n) : false;
        const entry = getAction(s.plan, n, a.id);
        const issues = s.issuesAt(n, a.id);
        const sr = s.structReport(n);
        const res = sr?.actions.find((x) => x.actorId === a.id);
        let c = 'tl-cell';
        if (req) c += ' req';
        else if (bound) c += ' free-beat';
        if (gone) c += ' gone';
        if (prev.locked) c += ' locked';
        if (a.deadlineBeat === n) c += ' deadline';
        if (a.deadlineBeat !== null && n > a.deadlineBeat) c += ' past-deadline';
        if (n === ts.cursor) c += ' cursor';
        if (n === ts.planBeat) c += ' plan';
        if (n <= ts.cursor) c += ' done';
        if (ts.selectedActor === a.id && n === ts.planBeat) c += ' sel';
        if (L.busBeat === n) c += ' bus';
        if (issues.length) c += ' issue';
        const myFails = r ? r.failures.filter((f) => f.actorId === a.id) : [];
        const exposed = !!r && r.exposedActors.includes(a.id);
        if (myFails.length) c += ' fail';
        if (exposed) c += ' exposed';
        if (entry) c += ' has';
        const exitHere = sr?.exits.find((e) => e.actorId === a.id);
        cell.textContent = '';
        const mark = req ? '●' : bound ? '○' : '';
        if (mark) cell.appendChild(h('span', { class: 'mk' }, mark));
        let desc = '';
        const ho = sr?.handovers.find((x) => x.actorId === a.id);
        // R-5.10: 역할을 쥔 채 퇴장 예약 → 거부(STILL_BOUND). 교대할 필수 박을 칸 안에 제안
        const bound2 = issues.find((i) => i.reason === 'STILL_BOUND');
        const sb = bound2 ? stillBoundText(L, bound, n, ts.cursor + 1) : null;
        if (entry) {
          let [l1, l2] = shortActionLabel(L, entry);
          let bad2 = entry.type === 'handover' && !!ho && !ho.ok;
          if (entry.type === 'handover' && ho) {
            l2 = ho.ok ? '✓성공' : '✕실패';
            if (!ho.ok) c += ' ho-fail';
          }
          if (sb) {
            l2 = sb.beat !== null && sb.beat !== n ? `🔒${sb.beat}박교대` : '🔒교대먼저';
            bad2 = true;
            c += ' bound-exit';
          }
          cell.appendChild(h('span', { class: 'l1' }, l1));
          if (l2) cell.appendChild(h('span', { class: `l2${bad2 ? ' bad' : ''}` }, l2));
          desc = `${l1} ${sb ? sb.text : l2}`.trim();
        } else if (req && res && res.ok && !res.auto && res.action.type === 'wait' && !gone) {
          cell.appendChild(h('span', { class: 'l1 bad' }, '자리'));
          cell.appendChild(h('span', { class: 'l2 bad' }, '비움'));
          desc = '자리 비움 — 필수 연기를 못 함';
          c += ' absent';
        } else if (res?.auto) {
          cell.appendChild(h('span', { class: 'l1 auto' }, '자동'));
          cell.appendChild(h('span', { class: 'l2 auto' }, '연기'));
          desc = '자동 수동 연기';
        } else if (gone) {
          cell.appendChild(h('span', { class: 'l1 dim' }, '—'));
          desc = '퇴장함';
        }
        if (exitHere) {
          cell.appendChild(h('span', { class: 'exit-tag' }, exitHere.boarded ? '탑승' : '늦음'));
          // '퇴장 출구 출구 통과…' 처럼 '출구'가 겹치지 않게(E3-6)
          desc = exitDesc(desc, exitHere.boarded);
        }
        cell.className = c;
        if (issues.length) cell.appendChild(h('span', { class: 'warn' }, '⚠'));
        if (a.deadlineBeat === n) cell.appendChild(h('span', { class: 'dl-tag' }, '마감'));
        const issueText = issues.map((i) => (i.reason === 'STILL_BOUND' && sb ? sb.text : i.message));
        cell.title = issueText.join('\n');
        // 칸 상태(노출·실패·현재 박·고른 칸)를 글자로도(O-18): 색·테두리만으로 알리지 않는다
        const sel = ts.selectedActor === a.id && n === ts.planBeat;
        cell.setAttribute('aria-selected', sel ? 'true' : 'false');
        cell.setAttribute(
          'aria-label',
          `${a.name} ${n}박${req ? ' 필수 박' : bound ? ' 빈 박' : ''}${n === ts.cursor ? ' (현재 박)' : ''}${sel ? ' (고른 칸)' : ''}: ${desc || '예약 없음'}${
            myFails.length ? `, ✕ 실패: ${myFails.map((f) => failLabel(L, f.reason)).join(', ')}` : ''
          }${errText ? `, ${errText}` : ''}${exposed ? ', ◉ 노출 +10(몸이 드러남)' : ''}${issues.length ? ', 충돌: ' + issueText.join(', ') : ''}${a.deadlineBeat === n ? ', 마감 박' : ''}`,
        );
      }
    }
    for (const a of L.actors) {
      const lab = this.rowLabels.get(a.id);
      lab?.classList.toggle('sel', ts.selectedActor === a.id);
    }
    this.scrollTo(ts.planBeat, ts.cursor);
  }

  scrollTo(beat: number, cursor: number, force = false): void {
    if (!force && beat === this.lastScrollBeat) return;
    this.lastScrollBeat = beat;
    const labelW = (this.rowLabels.values().next().value as HTMLElement | undefined)?.offsetWidth ?? 70;
    const x = labelW + (beat - 1) * CELL_W;
    const view = this.scroller.clientWidth;
    const left = this.scroller.scrollLeft;
    const minVis = left + labelW + CELL_W * 0.5;
    const maxVis = left + view - CELL_W * 1.5;
    if (force || x < minVis || x > maxVis) {
      this.scroller.scrollLeft = Math.max(0, x - labelW - CELL_W * 2);
    }
    void cursor;
  }

  focusCell(beat: number, actorId: ActorId): void {
    const row = this.level.actors.findIndex((a) => a.id === actorId) + 1;
    if (row > 0) this.setActive(row, beat, true);
  }
}
