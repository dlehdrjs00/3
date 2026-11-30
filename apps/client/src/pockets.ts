/**
 * 주머니: 내 주머니 / 상대 주머니(수량만).
 * 주목 낱말(이번 판에 움직였거나, 초안에 있거나, 손 내밀기 대상)을 먼저 칩으로, 나머지는 접힌 전체 목록(검색).
 * 칩 = 기호 + 표제어 + 수량. 기호: ●(1개) ●●(2개) ✕(0개).
 * 수락된 이동은 칩이 날아가는 애니메이션(Web Animations API) 또는 움직임 줄이기에서는 "저녁 1→0" 숫자로 보인다.
 */
import type { CompiledDict, MoveLine } from '../../../packages/word-mass/src/contracts.ts';
import type { Pocket } from '../../../packages/word-mass/src/ledger/pure.ts';
import { h, replaceChildren } from './dom.ts';
import { shortName } from './lex.ts';

export type Side = 'mine' | 'theirs';

/** 움직인 칩을 강조해 두는 시간 */
const RECENT_MS = 2500;

export function countGlyph(n: number): string {
  if (n <= 0) return '✕';
  return '●'.repeat(Math.min(n, 4));
}

const collator = (() => {
  try {
    return new Intl.Collator('ko');
  } catch {
    return null;
  }
})();

export interface PocketPanelOptions {
  dict: CompiledDict;
  myName: string;
  partnerName: string;
  /** 넓은 화면에서 전체 목록을 펼쳐 둔다 */
  openAll?: boolean;
}

export class PocketPanel {
  readonly el: HTMLElement;
  private readonly mineRow: HTMLElement;
  private readonly theirsRow: HTMLElement;
  private readonly deltaEl: HTMLElement;
  private readonly tbody: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly summaryCount: HTMLElement;
  private readonly allIds: string[];
  private ghosts = new Set<HTMLElement>();
  /** 날아가는 칩 정리 타이머(화면을 떠날 때 모두 지워 이 패널·화면 DOM 을 붙잡지 않게) */
  private ghostTimers = new Set<number>();
  private mine: Pocket = {};
  private theirs: Pocket = {};
  private attention: string[] = [];
  private deltaTimer = 0;
  /** 방금 움직인 칩(side|id → 표시 끝 시각). 줄을 다시 그려도(초안이 바뀌는 등) 강조가 남게 한다 */
  private readonly recent = new Map<string, number>();
  private recentTimer = 0;

  constructor(private readonly opts: PocketPanelOptions) {
    const { dict } = opts;
    this.allIds = [...dict.movingIds].sort((a, b) => {
      const x = shortName(dict, a);
      const y = shortName(dict, b);
      return collator ? collator.compare(x, y) : x < y ? -1 : x > y ? 1 : 0;
    });
    this.mineRow = h('div', { class: 'chip-scroll pocket-chips', role: 'list', 'aria-label': '내 주머니 주목 낱말' });
    this.theirsRow = h('div', { class: 'chip-scroll pocket-chips', role: 'list', 'aria-label': `${opts.partnerName} 주머니 주목 낱말` });
    this.deltaEl = h('p', { class: 'delta', hidden: true });
    this.search = h('input', {
      type: 'search',
      class: 'search',
      placeholder: '낱말 찾기',
      'aria-label': '주머니 전체 낱말에서 찾기',
      enterkeyhint: 'search',
    });
    this.search.addEventListener('input', () => this.renderAll());
    this.tbody = h('tbody');
    this.summaryCount = h('span');
    const details = h(
      'details',
      { class: 'pocket-all', open: !!opts.openAll },
      h('summary', { class: 'pocket-all-summary' }, this.summaryCount),
      h(
        'div',
        { class: 'pocket-all-body' },
        this.search,
        h(
          'table',
          { class: 'pocket-table' },
          h('caption', { class: 'sr-only' }, '모든 이동 낱말의 잔액'),
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, '낱말'), h('th', { scope: 'col' }, '내 주머니'), h('th', { scope: 'col' }, `${opts.partnerName} 주머니`))),
          this.tbody,
        ),
      ),
    );
    this.el = h(
      'section',
      { class: 'pockets', 'aria-label': '주머니' },
      h('div', { class: 'pocket-row', dataset: { side: 'mine' } }, h('h2', { class: 'row-label' }, '내 주머니'), this.mineRow),
      h('div', { class: 'pocket-row', dataset: { side: 'theirs' } }, h('h2', { class: 'row-label' }, `${opts.partnerName} 주머니`, h('span', { class: 'sub' }, ' (수량만)')), this.theirsRow),
      this.deltaEl,
      details,
    );
  }

  update(mine: Pocket, theirs: Pocket, attention: string[]): void {
    this.mine = mine;
    this.theirs = theirs;
    this.attention = attention.filter((id, i) => attention.indexOf(id) === i && this.opts.dict.moving.has(id));
    this.renderRows();
    this.renderAll();
  }

  private chip(side: Side, id: string): HTMLElement {
    const n = (side === 'mine' ? this.mine : this.theirs)[id] ?? 0;
    const name = shortName(this.opts.dict, id);
    const changed = (this.recent.get(`${side}|${id}`) ?? 0) > Date.now();
    return h(
      'span',
      {
        class: `chip pchip${n === 0 ? ' empty' : ''}${changed ? ' changed' : ''}`,
        role: 'listitem',
        dataset: { pocket: side, lex: id },
      },
      // 비대화형 목록 항목에 aria-label 대신 보이는 글자 + sr-only 단위(C17): "저녁 1개"로 읽힌다
      h('span', { class: 'glyph', 'aria-hidden': 'true' }, countGlyph(n)),
      ' ',
      name,
      ' ',
      h('b', { class: 'num' }, String(n)),
      h('span', { class: 'sr-only' }, '개'),
    );
  }

  private renderRows(): void {
    const ids = this.attention;
    if (ids.length === 0) {
      replaceChildren(this.mineRow, h('span', { class: 'hint' }, '움직인 낱말·초안의 낱말이 여기 먼저 보여요.'));
      replaceChildren(this.theirsRow, h('span', { class: 'hint' }, '모든 낱말은 각자 1개씩으로 시작해요.'));
      return;
    }
    replaceChildren(this.mineRow, ids.map((id) => this.chip('mine', id)));
    replaceChildren(this.theirsRow, ids.map((id) => this.chip('theirs', id)));
  }

  private renderAll(): void {
    const q = this.search.value.trim();
    const { dict } = this.opts;
    const rows: HTMLElement[] = [];
    for (const id of this.allIds) {
      const name = shortName(dict, id);
      const lx = dict.moving.get(id);
      if (q && !name.includes(q) && !(lx?.gloss ?? '').includes(q)) continue;
      const a = this.mine[id] ?? 0;
      const b = this.theirs[id] ?? 0;
      rows.push(
        h(
          'tr',
          { dataset: { lex: id } },
          h('th', { scope: 'row' }, name),
          h('td', { dataset: { pocket: 'mine', lex: id } }, h('span', { 'aria-hidden': 'true', class: 'glyph' }, countGlyph(a)), ' ', String(a)),
          h('td', { dataset: { pocket: 'theirs', lex: id } }, h('span', { 'aria-hidden': 'true', class: 'glyph' }, countGlyph(b)), ' ', String(b)),
        ),
      );
    }
    if (rows.length === 0) rows.push(h('tr', null, h('td', { colspan: '3', class: 'hint' }, '찾는 낱말이 없어요. 이 사전에 없는 낱말은 쓸 수 없어요.')));
    replaceChildren(this.tbody, rows);
    this.summaryCount.textContent = `전체 낱말 ${this.allIds.length}개 보기 · 찾기`;
  }

  /** 화면을 떠날 때: 날아가던 칩을 모두 치운다 */
  destroy(): void {
    window.clearTimeout(this.deltaTimer);
    window.clearTimeout(this.recentTimer);
    for (const t of this.ghostTimers) window.clearTimeout(t);
    this.ghostTimers.clear();
    for (const g of this.ghosts) {
      for (const a of g.getAnimations()) a.cancel();
      g.remove();
    }
    this.ghosts.clear();
  }

  /** 칩(또는 그 줄) 위치 */
  private anchor(side: Side, id: string): DOMRect | null {
    const row = side === 'mine' ? this.mineRow : this.theirsRow;
    const chip = row.querySelector<HTMLElement>(`[data-lex="${CSS.escape(id)}"]`);
    const rowRect = row.getBoundingClientRect();
    if (rowRect.width === 0 || rowRect.height === 0) return null;
    if (chip) {
      const r = chip.getBoundingClientRect();
      const inside = r.right > rowRect.left && r.left < rowRect.right;
      if (inside && r.width > 0) return r;
      try {
        chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {
        // 무시
      }
      const r2 = chip.getBoundingClientRect();
      if (r2.width > 0 && r2.right > rowRect.left && r2.left < rowRect.right) return r2;
    }
    return rowRect;
  }

  /**
   * 수락된 이동 보이기. from: 낱말이 떠난 주머니.
   * reduced=true 면 애니메이션 없이 잔량 변동 숫자만.
   */
  showMoves(moves: readonly MoveLine[], from: Side, beforeMine: Pocket, afterMine: Pocket, reduced: boolean): void {
    if (moves.length === 0) return;
    const { dict } = this.opts;
    const delta = moves.map((m) => `${shortName(dict, m.lexemeId)} ${beforeMine[m.lexemeId] ?? 0}→${afterMine[m.lexemeId] ?? 0}`).join(' · ');
    this.deltaEl.textContent = `${from === 'mine' ? '방금 보냄' : '방금 받음'} · 내 주머니 ${delta}`;
    this.deltaEl.hidden = false;
    window.clearTimeout(this.deltaTimer);
    this.deltaTimer = window.setTimeout(() => {
      this.deltaEl.hidden = true;
    }, 6000);

    const to: Side = from === 'mine' ? 'theirs' : 'mine';
    // 움직인 칩 강조(테두리 + 움직임 줄이기가 아니면 한 번 깜박임). 2.5초 뒤 강조를 걷는다
    const until = Date.now() + RECENT_MS;
    for (const m of moves) {
      this.recent.set(`mine|${m.lexemeId}`, until);
      this.recent.set(`theirs|${m.lexemeId}`, until);
      const dst = (to === 'mine' ? this.mineRow : this.theirsRow).querySelector<HTMLElement>(`[data-lex="${CSS.escape(m.lexemeId)}"]`);
      const src = (from === 'mine' ? this.mineRow : this.theirsRow).querySelector<HTMLElement>(`[data-lex="${CSS.escape(m.lexemeId)}"]`);
      for (const el of [src, dst]) {
        if (!el) continue;
        el.classList.remove('changed');
        void el.offsetWidth;
        el.classList.add('changed');
      }
    }
    window.clearTimeout(this.recentTimer);
    this.recentTimer = window.setTimeout(() => {
      this.recent.clear();
      this.renderRows();
    }, RECENT_MS + 50);
    if (reduced || typeof Element.prototype.animate !== 'function') return;

    moves.slice(0, 8).forEach((m, i) => {
      const a = this.anchor(from, m.lexemeId);
      const b = this.anchor(to, m.lexemeId);
      if (!a || !b) return;
      const ghost = h('span', { class: 'chip fly-chip', 'aria-hidden': 'true' }, `${shortName(dict, m.lexemeId)} ${m.count}`);
      ghost.style.left = `${a.left}px`;
      ghost.style.top = `${a.top}px`;
      document.body.appendChild(ghost);
      this.ghosts.add(ghost);
      const dx = b.left + b.width / 2 - (a.left + a.width / 2);
      const dy = b.top + b.height / 2 - (a.top + a.height / 2);
      const anim = ghost.animate(
        [
          { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
          { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 18}px) scale(1.08)`, opacity: 1, offset: 0.5 },
          { transform: `translate(${dx}px, ${dy}px) scale(0.9)`, opacity: 0 },
        ],
        { duration: 520, delay: i * 60, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'both' },
      );
      let timer = 0;
      const done = (): void => {
        ghost.remove();
        this.ghosts.delete(ghost);
        window.clearTimeout(timer);
        this.ghostTimers.delete(timer);
      };
      anim.onfinish = done;
      anim.oncancel = done;
      timer = window.setTimeout(done, 1500);
      this.ghostTimers.add(timer);
    });
  }
}
