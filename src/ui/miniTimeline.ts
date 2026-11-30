/**
 * 미니 타임라인 — 좁은 화면(세로 휴대폰·세로 태블릿·휴대폰 가로)에서 아래 도크(또는 도면 아래)에 늘 보이는 박자 요약.
 * 현재 박 앞뒤 몇 박 × 배우: 필수 ● / 빈 ○ / 예약 글자 / 충돌 ⚠ / 실패 ✕ / 노출 ◉ / 현재·계획 박.
 * 칸 하나하나는 작지만 띠 전체가 하나의 터치 대상(높이 ≥ 44px)이고, 탭한 위치로 박(가로)과 배우(세로 줄)를 고른다.
 * 전체 타임라인(가로 스크롤 격자)은 그대로 아래에 있다.
 */
import { clockLabel, getAction, isRequiredBeat } from '../core';
import type { ActorId, LevelData } from '../core/types';
import { h, replaceChildren } from './dom';
import { errorCauses } from './diagnose';
import { actorShape, failLabel, shortActionLabel } from './labels';
import type { Session } from './session';
import type { TimelineState } from './timeline';

export interface MiniTimelineCallbacks {
  /** 배우 줄을 탭: 그 배우·그 박 계획 */
  onCell(beat: number, actorId: ActorId | null): void;
  /** 박 머리 줄을 탭: 계획 박(진행한 박이면 그 박 판정 보기) */
  onHead(beat: number): void;
  /** '전체' 버튼: 전체 타임라인으로 스크롤(다시 누르면 위로) */
  onAll(): void;
}

/** 박 한 칸의 최소 폭(px)·머리 줄 높이·배우 이름 칸 폭 */
export const MINI_COL_MIN = 34;
export const MINI_HEAD_H = 13;
export const MINI_LABEL_W = 24;

/**
 * 보여 줄 박 구간 [start, start+k-1]: 초점 박(계획 박 또는 다음 진행 박)의 앞에 약 1/4, 뒤에 나머지.
 * 초점이 구간 밖으로 나가지 않고 1..total 안에 머문다.
 */
export function miniWindow(total: number, k: number, focus: number): { start: number; end: number } {
  const kk = Math.max(1, Math.min(total, Math.floor(k)));
  const f = Math.max(1, Math.min(total, focus));
  const before = Math.max(1, Math.floor(kk / 4));
  let start = f - before;
  start = Math.max(1, Math.min(total - kk + 1, start));
  return { start, end: start + kk - 1 };
}

/** 탭 좌표(띠 기준) → 박·배우 줄. 이름 칸을 누르면 박 = null(지금 초점 박), 머리 줄이면 row = -1 */
export function miniHit(
  x: number,
  y: number,
  geo: { width: number; labelW: number; headH: number; rowH: number; k: number; start: number; rows: number },
): { beat: number | null; row: number } {
  const colW = (geo.width - geo.labelW) / Math.max(1, geo.k);
  const row = y < geo.headH ? -1 : Math.max(0, Math.min(geo.rows - 1, Math.floor((y - geo.headH) / Math.max(1, geo.rowH))));
  if (x < geo.labelW) return { beat: null, row };
  const col = Math.max(0, Math.min(geo.k - 1, Math.floor((x - geo.labelW) / Math.max(1, colW))));
  return { beat: geo.start + col, row };
}

export class MiniTimeline {
  readonly el: HTMLElement;
  private grid: HTMLButtonElement;
  private allBtn: HTMLButtonElement;
  private level: LevelData;
  private cb: MiniTimelineCallbacks;
  private k = 9;
  private start = 1;
  private last: { s: Session; ts: TimelineState } | null = null;
  private ro: ResizeObserver | null = null;

  constructor(level: LevelData, cb: MiniTimelineCallbacks) {
    this.level = level;
    this.cb = cb;
    this.grid = h('button', {
      class: 'mt-grid',
      type: 'button',
      'data-testid': 'mini-grid',
      'aria-describedby': undefined,
    }) as HTMLButtonElement;
    this.allBtn = h(
      'button',
      { class: 'btn mt-all', type: 'button', 'data-testid': 'btn-mini-all', 'aria-label': '전체 타임라인 보기' },
      h('span', { class: 'ico' }, '⇅'),
      h('span', null, '전체'),
    ) as HTMLButtonElement;
    this.allBtn.addEventListener('click', () => this.cb.onAll());
    this.el = h(
      'section',
      { class: 'mini-tl', 'data-testid': 'mini-timeline', 'aria-label': '박자 미니 타임라인', 'data-focus': 'timeline' },
      this.grid,
      this.allBtn,
    );
    this.el.style.setProperty('--mt-rows', String(Math.max(1, level.actors.length)));
    this.grid.addEventListener('click', (ev) => this.onTap(ev));
    this.grid.addEventListener('keydown', (ev) => this.onKey(ev));
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => {
        const k = this.fitK();
        if (k !== this.k && this.last) this.update(this.last.s, this.last.ts);
      });
      this.ro.observe(this.grid);
    }
  }

  dispose(): void {
    this.ro?.disconnect();
  }

  private fitK(): number {
    const w = this.grid.clientWidth;
    if (!w) return this.k;
    return Math.max(3, Math.min(31, Math.floor((w - MINI_LABEL_W - 4) / MINI_COL_MIN)));
  }

  /** 실제 그려진 머리 줄 높이·이름 칸 폭(화면 모드마다 CSS 가 조금 다르다) */
  private headH(): number {
    return (this.grid.querySelector('.mt-h') as HTMLElement | null)?.offsetHeight || MINI_HEAD_H;
  }

  private labelW(): number {
    return (this.grid.querySelector('.mt-corner') as HTMLElement | null)?.offsetWidth || MINI_LABEL_W;
  }

  private rowH(): number {
    const n = Math.max(1, this.level.actors.length);
    const inner = this.grid.clientHeight - this.headH() - 2;
    return inner > 0 ? inner / n : 13;
  }

  private onTap(ev: MouseEvent): void {
    const ts = this.last?.ts;
    if (!ts) return;
    if (ev.detail === 0) {
      // 키보드(Enter/Space): 전체 타임라인으로
      this.cb.onAll();
      return;
    }
    const r = this.grid.getBoundingClientRect();
    const hit = miniHit(ev.clientX - r.left - 1, ev.clientY - r.top - 1, {
      width: r.width - 2,
      labelW: this.labelW(),
      headH: this.headH(),
      rowH: this.rowH(),
      k: this.k,
      start: this.start,
      rows: this.level.actors.length,
    });
    const focus = ts.selectedActor ? ts.planBeat : Math.min(this.level.totalBeats, ts.cursor + 1);
    if (hit.row < 0) {
      this.cb.onHead(hit.beat ?? focus);
      return;
    }
    const actor = this.level.actors[hit.row]?.id ?? null;
    this.cb.onCell(hit.beat ?? focus, actor);
  }

  private onKey(ev: KeyboardEvent): void {
    const ts = this.last?.ts;
    if (!ts) return;
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      ev.stopPropagation();
      const d = ev.key === 'ArrowLeft' ? -1 : 1;
      const b = Math.max(1, Math.min(this.level.totalBeats, ts.planBeat + d));
      this.cb.onCell(b, ts.selectedActor);
    }
  }

  update(s: Session, ts: TimelineState): void {
    this.last = { s, ts };
    const L = this.level;
    this.k = this.fitK();
    const focus = ts.selectedActor ? ts.planBeat : Math.min(L.totalBeats, Math.max(ts.cursor + 1, 1));
    const { start, end } = miniWindow(L.totalBeats, this.k, focus);
    this.start = start;
    const k = end - start + 1;
    this.grid.style.setProperty('--mt-k', String(k));
    const cells: HTMLElement[] = [];
    cells.push(h('span', { class: 'mt-corner' }, '박'));
    const planIdx = ts.planBeat;
    for (let n = start; n <= end; n++) {
      const r = s.report(n);
      let cls = 'mt-h';
      let mark = '';
      if (n <= ts.cursor) cls += ' done';
      if (n === ts.cursor) cls += ' cur';
      if (n === planIdx) cls += ' plan';
      if (L.busBeat === n) cls += ' bus';
      if (L.bow && n >= L.bow.windowStart && n <= L.bow.windowEnd) cls += ' bow';
      if (r) {
        if (r.failures.length) {
          cls += ' fail';
          mark = '✕';
        } else if (r.exposureAdded) {
          cls += ' exp';
          mark = '◉';
        } else if (r.errorAdded) {
          cls += ' err';
          mark = '△';
        } else cls += ' ok';
      }
      if (n === ts.failBeat) cls += ' failbeat';
      if (n === ts.inspectBeat) cls += ' inspect';
      const why = r && r.errorAdded ? errorCauses(L, r).join(' · ') : '';
      cells.push(h('span', { class: cls, title: why ? `${n}박 오차 +4: ${why}` : null }, `${n}${mark}`));
    }
    const descParts: string[] = [];
    L.actors.forEach((a, i) => {
      cells.push(
        h(
          'span',
          { class: `mt-label${ts.selectedActor === a.id ? ' sel' : ''}`, style: { gridRow: String(i + 2) } },
          h('span', { class: `glyph shape-${actorShape(L, a.id)}`, style: { background: a.color } }, a.glyph),
        ),
      );
      for (let n = start; n <= end; n++) {
        const prev = s.predState(n - 1);
        const ast = prev.actors[a.id];
        const bound = ast?.boundRole ?? null;
        const gone = !ast || ast.cell === null;
        const req = bound ? isRequiredBeat(L, bound, n) : false;
        const entry = getAction(s.plan, n, a.id);
        const issues = s.issuesAt(n, a.id);
        const sr = s.structReport(n);
        const res = sr?.actions.find((x) => x.actorId === a.id);
        const r = s.report(n);
        let cls = 'mt-c';
        if (req) cls += ' req';
        if (gone) cls += ' gone';
        if (prev.locked) cls += ' locked';
        if (n <= ts.cursor) cls += ' done';
        if (n === ts.cursor) cls += ' cur';
        if (n === planIdx) cls += ' plan';
        if (ts.selectedActor === a.id && n === planIdx) cls += ' sel';
        if (a.deadlineBeat === n) cls += ' deadline';
        if (entry) cls += ' has';
        let text = req ? '●' : bound ? '○' : '';
        let word = '';
        if (entry) word = shortActionLabel(L, entry)[0];
        else if (req && res && res.ok && !res.auto && res.action.type === 'wait' && !gone) word = '비움';
        else if (res?.auto) word = '자동';
        else if (gone) word = '—';
        const ho = sr?.handovers.find((x) => x.actorId === a.id);
        if (entry?.type === 'handover' && ho) word = ho.ok ? '교대✓' : '교대✕';
        text += word;
        let flag = '';
        if (r && r.failures.some((f) => f.actorId === a.id)) {
          flag = '✕';
          cls += ' fail';
        } else if (issues.length) {
          flag = '⚠';
          cls += ' issue';
        } else if (r && r.exposedActors.includes(a.id)) {
          flag = '◉';
          cls += ' exp';
        }
        cells.push(h('span', { class: cls, style: { gridRow: String(i + 2) } }, text, flag ? h('b', { class: 'mt-flag' }, flag) : null));
        if (n === planIdx) {
          descParts.push(
            `${a.name} ${req ? '필수 박' : bound ? '빈 박' : ''} ${word || '예약 없음'}${issues.length ? ' 충돌' : ''}${flag === '✕' ? ' 실패' : ''}`.replace(/\s+/g, ' '),
          );
        }
      }
    });
    replaceChildren(this.grid, cells);
    const failR = ts.failBeat !== null ? s.report(ts.failBeat) : undefined;
    const curR = ts.cursor > 0 ? s.report(ts.cursor) : undefined;
    const curWhy = curR?.errorAdded ? ` ${ts.cursor}박 오차 +4: ${errorCauses(L, curR).join(' · ')}.` : '';
    this.grid.setAttribute(
      'aria-label',
      `박자 미니 타임라인 ${start}~${end}박. 현재 ${ts.cursor}박(${clockLabel(L, ts.cursor)}), 계획 ${planIdx}박: ${descParts.join(', ')}.${curWhy}${
        failR?.failures.length ? ` 실패 ${ts.failBeat}박: ${failR.failures.map((f) => failLabel(L, f.reason)).join(', ')}.` : ''
      } 탭한 위치의 박과 배우를 고릅니다. 좌우 화살표로 계획 박 이동, Enter 는 전체 타임라인.`,
    );
  }
}
