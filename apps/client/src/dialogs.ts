/**
 * 대화상자·서랍(<dialog>). Esc 로 닫힌다(브라우저 기본 cancel). 바깥(배경)을 눌러도 닫힌다.
 * 닫히면 연 버튼(returnFocus)으로 포커스를 돌려준다. Safari 는 버튼을 눌러도 포커스를 주지 않으므로
 * document.activeElement 에 기대지 않고 연 버튼을 직접 받는다.
 * - confirmDialog: 확인 한 번(지금 끝내기)
 * - pickLexeme: 낱말 하나 고르기(손 내밀기)
 * - openBuilder: [낱말로 만들기] 서랍 — 키보드 없이 문장 완성
 */
import { freePalette } from '../../../packages/word-mass/src/analyzer/index.ts';
import type { CompiledDict } from '../../../packages/word-mass/src/contracts.ts';
import type { Pocket } from '../../../packages/word-mass/src/ledger/pure.ts';
import type { Composer } from './composer.ts';
import { announce, h, replaceChildren } from './dom.ts';
import { formsOf, shortName } from './lex.ts';
import { countGlyph } from './pockets.ts';

interface Opened {
  dialog: HTMLDialogElement;
  close(): void;
}

let dialogSeq = 0;
/** 지금 열려 있는 대화상자·서랍. 화면을 떠나거나 주소가 바뀌면 모두 닫는다(C3) */
const openDialogs = new Set<Opened>();

/** 열린 대화상자·서랍을 모두 닫는다(각자의 닫힘 처리 — 약속 해결·정리 — 를 그대로 거친다) */
export function closeAllDialogs(): void {
  for (const d of [...openDialogs]) d.close();
}

/**
 * <dialog> 를 연다. showModal 이 없는 브라우저(iOS 15.4 미만 Safari 등)에서는 open 속성 + 고정 배치 + 배경 막으로 대신하고,
 * 닫기는 open 속성을 지운 뒤 'close' 사건을 직접 보낸다(H1). 어느 경로든 닫힘 처리는 'close' 사건 한 곳에서 한다.
 */
function openDialog(className: string, title: string, body: HTMLElement[], onClosed?: () => void, returnFocus?: HTMLElement | null): Opened {
  dialogSeq += 1;
  const titleId = `dlg-title-${dialogSeq}`;
  const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  const opener = returnFocus ?? active;
  const closeBtn = h('button', { type: 'button', class: 'btn small ghost dlg-close', 'aria-label': '닫기' }, '닫기 ✕');
  const dialog = h(
    'dialog',
    { class: `dlg ${className}`, 'aria-labelledby': titleId },
    h('div', { class: 'dlg-inner' }, h('header', { class: 'dlg-head' }, h('h2', { id: titleId }, title), closeBtn), ...body),
  );
  let fallback = false;
  let closed = false;
  let backdrop: HTMLElement | null = null;
  const close = (): void => {
    if (closed) return;
    if (!fallback && dialog.open) {
      dialog.close();
      return;
    }
    dialog.removeAttribute('open');
    dialog.dispatchEvent(new Event('close'));
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    close();
  };
  const opened: Opened = { dialog, close };
  closeBtn.addEventListener('click', close);
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
  });
  dialog.addEventListener('close', () => {
    if (closed) return;
    closed = true;
    openDialogs.delete(opened);
    document.removeEventListener('keydown', onKey);
    backdrop?.remove();
    dialog.remove();
    onClosed?.();
    if (opener && document.contains(opener) && !(opener instanceof HTMLButtonElement && opener.disabled)) opener.focus({ preventScroll: true });
  });
  document.body.appendChild(dialog);
  openDialogs.add(opened);
  try {
    if (typeof (dialog as { showModal?: unknown }).showModal !== 'function') throw new Error('showModal 없음');
    dialog.showModal();
  } catch {
    // 대체 경로: 모달 흉내(고정 배치·배경 막·Esc)
    fallback = true;
    dialog.classList.add('dlg-fallback');
    dialog.setAttribute('open', '');
    backdrop = h('div', { class: 'dlg-fallback-backdrop', 'aria-hidden': 'true' });
    backdrop.addEventListener('click', close);
    document.body.insertBefore(backdrop, dialog);
    document.addEventListener('keydown', onKey);
  }
  return opened;
}

export function confirmDialog(opts: { title: string; body: string; confirm: string; cancel: string; danger?: boolean; returnFocus?: HTMLElement | null }): Promise<boolean> {
  return new Promise((resolve) => {
    let answer = false;
    const yes = h('button', { type: 'button', class: `btn ${opts.danger ? 'danger' : 'primary'}` }, opts.confirm);
    const no = h('button', { type: 'button', class: 'btn' }, opts.cancel);
    const d = openDialog('confirm', opts.title, [h('p', { class: 'dlg-body' }, opts.body), h('div', { class: 'dlg-actions' }, no, yes)], () => resolve(answer), opts.returnFocus);
    yes.addEventListener('click', () => {
      answer = true;
      d.close();
    });
    no.addEventListener('click', () => d.close());
    no.focus();
  });
}

/**
 * 이동 낱말 목록(검색) — 누르면 onPick.
 * mine/theirs 는 그릴 때마다 읽는다(서랍을 연 동안 메시지가 오가도 개수가 최신).
 */
function lexemeList(
  dict: CompiledDict,
  mineOf: () => Pocket,
  theirsOf: (() => Pocket) | null,
  partnerName: string,
  onPick: (id: string, li: HTMLElement) => void,
  first: string[] = [],
): { el: HTMLElement; refresh(): void } {
  const search = h('input', { type: 'search', class: 'search', placeholder: '표제어 찾기(예: 저녁, 기다리다)', 'aria-label': '표제어 찾기', enterkeyhint: 'search' });
  const list = h('ul', { class: 'lex-list' });
  const ids = [...new Set([...first.filter((id) => dict.moving.has(id)), ...[...dict.movingIds].sort((a, b) => shortName(dict, a).localeCompare(shortName(dict, b), 'ko'))])];
  const render = (): void => {
    const q = search.value.trim();
    const mine = mineOf();
    const theirs = theirsOf ? theirsOf() : null;
    const items: HTMLElement[] = [];
    for (const id of ids) {
      const name = shortName(dict, id);
      const lx = dict.moving.get(id);
      if (q && !name.includes(q) && !(lx?.gloss ?? '').includes(q)) continue;
      const n = mine[id] ?? 0;
      const li = h('li', { class: 'lex-item' });
      const btn = h(
        'button',
        { type: 'button', class: 'lex-btn', 'aria-label': `${name}, 내 주머니 ${n}개${theirs ? `, ${partnerName} 주머니 ${theirs[id] ?? 0}개` : ''}. ${lx?.gloss ?? ''}` },
        h('span', { class: 'lex-name' }, name),
        h('span', { class: 'lex-gloss' }, lx?.gloss ?? ''),
        h('span', { class: `lex-count${n === 0 ? ' empty' : ''}` }, `${countGlyph(n)} 나 ${n}`, theirs ? ` · ${partnerName} ${theirs[id] ?? 0}` : ''),
      );
      btn.addEventListener('click', () => onPick(id, li));
      li.appendChild(btn);
      items.push(li);
    }
    if (items.length === 0) items.push(h('li', { class: 'hint' }, '찾는 낱말이 없어요. 이 방 사전에 등록된 낱말만 쓸 수 있어요.'));
    replaceChildren(list, items);
  };
  search.addEventListener('input', render);
  render();
  return { el: h('div', { class: 'lex-picker' }, search, list), refresh: render };
}

/** 손 내밀기: 낱말 하나 고르기 */
export function pickLexeme(opts: {
  dict: CompiledDict;
  mine: () => Pocket;
  theirs: () => Pocket;
  partnerName: string;
  first?: string[];
  returnFocus?: HTMLElement | null;
}): Promise<string | null> {
  return new Promise((resolve) => {
    let picked: string | null = null;
    const body = [
      h(
        'p',
        { class: 'dlg-body' },
        `낱말 하나를 골라 ${opts.partnerName}에게 조용히 보여 줘요. 소리·진동은 없고, 잔액은 움직이지 않아요. 상대가 그 낱말을 보낼지는 상대가 정해요.`,
      ),
      lexemeList(
        opts.dict,
        opts.mine,
        opts.theirs,
        opts.partnerName,
        (id) => {
          picked = id;
          d.close();
        },
        opts.first,
      ).el,
    ];
    const d = openDialog('drawer picker', '손 내밀기 — 낱말 고르기', body, () => resolve(picked), opts.returnFocus);
    d.dialog.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
  });
}

/** [낱말로 만들기] 서랍 */
export function openBuilder(opts: {
  dict: CompiledDict;
  composer: Composer;
  mine: () => Pocket;
  first?: string[];
  summary: () => string;
  returnFocus?: HTMLElement | null;
}): void {
  const { dict, composer } = opts;
  const draftEl = h('p', { class: 'draft-mini', 'aria-live': 'polite' });
  const sumEl = h('p', { class: 'draft-sum' });
  const refreshDraft = (): void => {
    draftEl.textContent = composer.text.trim() ? `초안: ${composer.text}` : '초안이 비어 있어요. 아래에서 낱말을 눌러 넣어 보세요.';
    sumEl.textContent = opts.summary();
  };
  const tabMoving = h('button', { type: 'button', role: 'tab', id: 'bt-moving', class: 'tab', 'aria-selected': 'true', 'aria-controls': 'bp-moving' }, '이동어(주머니 낱말)');
  const tabFree = h('button', { type: 'button', role: 'tab', id: 'bt-free', class: 'tab', 'aria-selected': 'false', 'aria-controls': 'bp-free', tabindex: '-1' }, '무료 낱말');
  const panelMoving = h('div', { role: 'tabpanel', id: 'bp-moving', class: 'tabpanel', 'aria-labelledby': 'bt-moving' });
  const panelFree = h('div', { role: 'tabpanel', id: 'bp-free', class: 'tabpanel', 'aria-labelledby': 'bt-free', hidden: true });

  const select = (which: 'moving' | 'free'): void => {
    const m = which === 'moving';
    tabMoving.setAttribute('aria-selected', String(m));
    tabFree.setAttribute('aria-selected', String(!m));
    tabMoving.tabIndex = m ? 0 : -1;
    tabFree.tabIndex = m ? -1 : 0;
    panelMoving.hidden = !m;
    panelFree.hidden = m;
  };
  tabMoving.addEventListener('click', () => select('moving'));
  tabFree.addEventListener('click', () => select('free'));
  for (const t of [tabMoving, tabFree]) {
    t.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = t === tabMoving ? tabFree : tabMoving;
        select(next === tabMoving ? 'moving' : 'free');
        next.focus();
      }
    });
  }

  // 이동어: 표제어 → 활용·조사 선택지
  let openLi: HTMLElement | null = null;
  panelMoving.appendChild(
    h('p', { class: 'hint' }, '낱말을 누르면 쓸 수 있는 형태가 나와요. 형태를 누르면 초안 커서 자리에 들어가요(잔액은 보낼 때만 움직여요).'),
  );
  panelMoving.appendChild(
    lexemeList(
      dict,
      opts.mine,
      null,
      '',
      (id, li) => {
        if (openLi && openLi !== li) openLi.querySelector('.form-list')?.remove();
        const existing = li.querySelector('.form-list');
        if (existing) {
          existing.remove();
          openLi = null;
          return;
        }
        openLi = li;
        const forms = formsOf(dict, id);
        const fl = h(
          'div',
          { class: 'form-list', role: 'group', 'aria-label': `${shortName(dict, id)} 형태 고르기` },
          forms.length === 0
            ? h('span', { class: 'hint' }, '넣을 수 있는 형태가 없어요.')
            : forms.map((f) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn small form-btn',
                    onClick: () => {
                      composer.insert(f.surface, id);
                      refreshDraft();
                    },
                  },
                  h('span', null, f.surface),
                  h('small', null, ` ${f.label}`),
                ),
              ),
        );
        li.appendChild(fl);
        fl.querySelector<HTMLButtonElement>('button')?.focus();
      },
      opts.first,
    ).el,
  );

  // 무료 팔레트
  for (const g of freePalette(dict)) {
    panelFree.appendChild(
      h(
        'section',
        { class: 'palette-group' },
        h('h3', null, `○ ${g.label}`),
        h(
          'div',
          { class: 'palette-items' },
          g.items.map((it) =>
            h(
              'button',
              {
                type: 'button',
                class: 'btn small free-btn',
                'aria-label': `무료 낱말 ${it} 넣기`,
                onClick: () => {
                  composer.insert(it);
                  refreshDraft();
                },
              },
              it,
            ),
          ),
        ),
      ),
    );
  }

  const editRow = h(
    'div',
    { class: 'draft-edit' },
    h(
      'button',
      {
        type: 'button',
        class: 'btn small',
        onClick: () => {
          composer.deleteLastWord();
          refreshDraft();
          announce('마지막 낱말을 지웠어요.');
        },
      },
      '⌫ 마지막 낱말 지우기',
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'btn small ghost',
        onClick: () => {
          composer.clearDraft();
          refreshDraft();
          announce('초안을 모두 지웠어요.');
        },
      },
      '모두 지우기',
    ),
  );
  const done = h('button', { type: 'button', class: 'btn primary' }, '다 만들었어요 · 닫기');
  const d = openDialog(
    'drawer builder',
    '낱말로 만들기',
    [
      h('div', { class: 'draft-bar' }, draftEl, editRow),
      h('div', { class: 'tabs', role: 'tablist', 'aria-label': '낱말 종류' }, tabMoving, tabFree),
      h('div', { class: 'builder-scroll' }, panelMoving, panelFree),
      h('footer', { class: 'dlg-foot' }, sumEl, done),
    ],
    undefined,
    opts.returnFocus,
  );
  done.addEventListener('click', () => d.close());
  refreshDraft();
  tabMoving.focus();
}
