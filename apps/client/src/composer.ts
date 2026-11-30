/**
 * 작성기: 입력칸 + 형태 칩 + 뜻 고르기 + 고칠 곳 + 이동 미리보기 + 보내기.
 * 본편 대화와 60초 연습이 같이 쓴다(보내기 동작만 host 가 정한다).
 *
 * - 분석은 서버와 같은 analyze(방의 사전 버전). 칩은 ledger/pure.ts 의 annotate.
 * - IME 조합 중(compositionstart~end, isComposing, keyCode 229)에는 "입력 중 · 참고용"으로 보이고 Enter 로 보내지 않는다.
 *   조합을 확정하는 Enter 는 확정만 한다. 줄바꿈은 넣지 않는다.
 * - 뜻 선택은 canonical 오프셋의 SenseChoice 로 보낸다. 글이 바뀌면 고른 구간의 시작 위치를 편집 위치에 맞춰 옮기고
 *   (낱말 넣기는 정확한 편집 위치, 타자·붙여넣기는 입력 직후 커서, 그 밖에는 앞뒤 공통 부분), 옮긴 자리에 같은 표면형의
 *   뜻 미선택 구간이 있을 때만 적용한다. 같은 표면형이 여럿일 때 "몇 번째"로 맞추면 앞에 같은 낱말을 넣는 순간 고른 뜻이
 *   다른 구간으로 옮겨 가므로 위치로 맞춘다. 조합 중("사과ㄹ"→"사과를")처럼 잠시 그 구간이 사라져도 위치가 살아 있으면
 *   고른 뜻을 보관했다가 다시 나타나면 적용한다(편집으로 그 구간이 지워지면 버린다).
 * - 조합 중에 [보내기] 버튼을 누르면(iOS 등은 버튼을 눌러도 입력칸 포커스·조합이 그대로다) 먼저 입력칸을 놓아 조합을 확정한 뒤 보낸다(C14).
 *   입력칸을 놓았는데도 조합 끝 사건이 오지 않으면(포커스가 없으니 조합은 끝난 것) 끝난 것으로 보고 보낸다(멈춰 있지 않게).
 *   그렇게 보내고 입력칸을 비운 직후, 입력칸에 포커스가 없는데 방금 조합하던 글자가 그대로 다시 들어오면(일부 모바일 IME의
 *   늦은 재입력) 지운다. 포커스가 있으면(사람이 입력하는 중) 건드리지 않는다.
 * - 보내는 동안 버튼은 disabled 대신 aria-disabled(키보드 포커스를 잃지 않게). 보낸 뒤에는 입력칸으로 포커스를 옮긴다
 *   (손가락으로 누른 경우는 화면 키보드를 띄우지 않도록 옮기지 않는다, C6).
 * - 고칠 수 있는 형태 칩(? 뜻 선택, ! 수정 필요)은 목록 항목 안의 버튼이고, 보이는 상태 글자가 그 이름이다(C7).
 */
import { analyze, choicesFor } from '../../../packages/word-mass/src/analyzer/index.ts';
import { MAX_TEXT_LEN, type Analysis, type CompiledDict, type MoveLine, type SendPayload, type SenseChoice } from '../../../packages/word-mass/src/contracts.ts';
import { annotate, STATUS_GLYPH, type MorphAnnotation, type Pocket } from '../../../packages/word-mass/src/ledger/pure.ts';
import { announce, h, replaceChildren } from './dom.ts';
import { formatMoves, formsOf, shortName, totalCount } from './lex.ts';
import type { Reason } from './reasons.ts';
import { cleanDraft, insertAt } from './text.ts';

export type SendResult = { ok: true } | { ok: false; reason: Reason };

export interface ComposerHost {
  dict: CompiledDict;
  partnerName(): string;
  mine(): Pocket;
  send(payload: SendPayload): Promise<SendResult>;
  /** 지금 보낼 수 없는 바깥 사정(연결 끊김·다른 탭에서 보내는 중·대화 종료). 없으면 null */
  blocked?(): string | null;
  /** 초안에 든 이동 표제어(주머니의 "주목 낱말"용) */
  onDraftLexemes?(ids: string[]): void;
}

interface Selection {
  /** 마지막으로 분석한 canonical 기준 구간 시작 */
  start: number;
  surface: string;
  lexemeId: string;
}

/** 편집 하나: canonical 의 [at, at+removed) 가 길이 added 인 글로 바뀌었다 */
interface Edit {
  at: number;
  removed: number;
  added: number;
}

/** 편집 하나로 설명되는가(앞·뒤 글이 그대로인가) */
function editFits(prev: string, next: string, e: Edit): boolean {
  return (
    e.at >= 0 &&
    e.at + e.removed <= prev.length &&
    next.length - prev.length === e.added - e.removed &&
    prev.slice(0, e.at) === next.slice(0, e.at) &&
    prev.slice(e.at + e.removed) === next.slice(e.at + e.added)
  );
}

/**
 * 옛 글의 위치 → 새 글의 위치. 바뀐 구간 안이면 -1.
 * 1) 정확한 편집(낱말 넣기)이 있으면 그것, 2) 편집 뒤 커서 위치로 본 넣기·지우기가 앞뒤 글과 맞으면 그것
 *    ("꺼져" 앞에 "꺼져 "를 붙여 넣으면 앞뒤 공통 부분만으로는 어느 쪽이 새 것인지 모른다),
 * 3) 아니면 앞뒤 공통 부분.
 */
function positionMapper(prev: string, next: string, edit: Edit | null, caret: number | null): (pos: number) => number {
  const byEdit = (e: Edit) => (pos: number) => (pos < e.at ? pos : pos >= e.at + e.removed ? pos - e.removed + e.added : -1);
  if (edit && editFits(prev, next, edit)) return byEdit(edit);
  if (caret !== null) {
    const d = next.length - prev.length;
    const guess: Edit | null = d > 0 ? { at: caret - d, removed: 0, added: d } : d < 0 ? { at: caret, removed: -d, added: 0 } : null;
    if (guess && editFits(prev, next, guess)) return byEdit(guess);
  }
  let p = 0;
  const max = Math.min(prev.length, next.length);
  while (p < max && prev.charCodeAt(p) === next.charCodeAt(p)) p++;
  let q = 0;
  while (q < max - p && prev.charCodeAt(prev.length - 1 - q) === next.charCodeAt(next.length - 1 - q)) q++;
  const delta = next.length - prev.length;
  return (pos) => (pos < p ? pos : pos >= prev.length - q ? pos + delta : -1);
}

export interface ComposerOptions {
  idPrefix: string;
  /** 보내기 버튼 앞에 둘 버튼(낱말로 만들기, 손 내밀기 등) */
  actions?: HTMLElement[];
  placeholder?: string;
}

const COMPOSE_END_GUARD_MS = 120;
/** 조합을 강제로 확정해 보낸 뒤, 포커스 없는 입력칸에 같은 조합 글자가 다시 들어오면 지우는 시간(C14) */
const GHOST_GUARD_MS = 1500;

export class Composer {
  readonly el: HTMLElement;
  private readonly ta: HTMLTextAreaElement;
  private readonly recvRow: HTMLElement;
  private readonly recvList: HTMLElement;
  private readonly imeFlag: HTMLElement;
  private readonly noticeEl: HTMLElement;
  private readonly morphRow: HTMLElement;
  private readonly senseArea: HTMLElement;
  private readonly errorPanel: HTMLElement;
  private readonly previewEl: HTMLElement;
  private readonly issueEl: HTMLElement;
  private readonly counterEl: HTMLElement;
  private readonly sendBtn: HTMLButtonElement;
  private readonly hintFixId: string;
  private readonly hintSenseId: string;

  private composing = false;
  private lastCompositionEnd = 0;
  /** 마지막 조합 글자(compositionupdate·end 의 data) */
  private lastComposedData = '';
  /** 조합 중 [보내기]로 보낸 뒤 다시 들어오면 지울 글자와 기한(C14) */
  private ghost: { text: string; until: number } | null = null;
  private caret = 0;
  private selections: Selection[] = [];
  private base!: Analysis;
  private final!: Analysis;
  private applied: SenseChoice[] = [];
  /** 다음 분석에서 뜻 선택 위치를 옮길 때 쓸 정확한 편집(낱말 넣기). 없으면 입력 직후 커서·앞뒤 공통 부분으로 짐작한다 */
  private pendingEdit: Edit | null = null;
  /** 마지막 입력 직후 커서(편집 위치 짐작용) */
  private caretAfterInput: number | null = null;
  private annots: MorphAnnotation[] = [];
  private openError: number | null = null;
  private sending = false;
  /** 조합 확정을 기다리는 중(보내기 두 번 방지) */
  private settling = false;
  /** 마지막으로 [보내기]를 누른 포인터 종류와 시각(손가락이면 보낸 뒤 입력칸으로 포커스를 옮기지 않는다) */
  private lastPointer: { type: string; at: number } | null = null;
  private issue: Reason | null = null;
  private disabledReason: string | null = null;
  private noticeTimer = 0;
  private lastDraftKey = '';
  private receivedKey = '';

  constructor(
    private readonly host: ComposerHost,
    opts: ComposerOptions,
  ) {
    const id = opts.idPrefix;
    this.ta = h('textarea', {
      id: `${id}-input`,
      class: 'compose-input',
      rows: '1',
      lang: 'ko',
      placeholder: opts.placeholder ?? '답장을 쓰세요 · Enter로 보내기',
      enterkeyhint: 'send',
      autocomplete: 'off',
      autocorrect: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-describedby': `${id}-preview ${id}-ime`,
    });
    this.recvList = h('div', { class: 'chip-scroll recv-list' });
    this.recvRow = h('div', { class: 'recv-row', hidden: true }, h('span', { class: 'row-label' }, '받은 낱말'), this.recvList);
    this.imeFlag = h('span', { id: `${id}-ime`, class: 'ime-flag', hidden: true }, '입력 중 · 참고용');
    this.noticeEl = h('p', { class: 'notice', hidden: true });
    this.counterEl = h('span', { class: 'counter', hidden: true });
    this.morphRow = h('div', { class: 'morph-row chip-scroll', role: 'list', 'aria-label': '형태별 상태' });
    this.senseArea = h('div', { class: 'sense-area' });
    this.errorPanel = h('div', { class: 'error-panel', hidden: true });
    this.previewEl = h('p', { id: `${id}-preview`, class: 'preview' });
    this.issueEl = h('div', { class: 'issue', hidden: true });
    this.sendBtn = h('button', { type: 'button', class: 'btn primary send-btn', 'aria-describedby': `${id}-preview` }, '보내기');
    this.sendBtn.addEventListener('pointerdown', (e: PointerEvent) => {
      this.lastPointer = { type: e.pointerType, at: Date.now() };
    });
    this.sendBtn.addEventListener('click', () => {
      const touch = !!this.lastPointer && this.lastPointer.type === 'touch' && Date.now() - this.lastPointer.at < 1500;
      this.lastPointer = null;
      void this.trySend(touch);
    });
    this.hintFixId = `${id}-hint-fix`;
    this.hintSenseId = `${id}-hint-sense`;

    this.el = h(
      'section',
      { class: 'composer', 'aria-label': '답장 쓰기' },
      this.recvRow,
      h(
        'div',
        { class: 'compose-box' },
        h('label', { class: 'sr-only', for: `${id}-input` }, '답장 쓰기'),
        this.ta,
        h('div', { class: 'compose-flags' }, this.imeFlag, this.counterEl),
      ),
      this.noticeEl,
      this.morphRow,
      this.senseArea,
      this.errorPanel,
      this.issueEl,
      this.previewEl,
      h('div', { class: 'actions' }, ...(opts.actions ?? []), this.sendBtn),
      // 고칠 수 있는 칩 버튼의 설명(aria-describedby). 숨겨 두어도 설명으로 읽힌다
      h('span', { id: this.hintFixId, hidden: true }, '눌러서 고치기'),
      h('span', { id: this.hintSenseId, hidden: true }, '눌러서 뜻 고르기'),
    );

    this.bindInput();
    this.analyzeDraft();
    this.render();
  }

  // ---------------------------------------------------------------- 공개

  get text(): string {
    return this.ta.value;
  }

  get input(): HTMLTextAreaElement {
    return this.ta;
  }

  /** 주머니·연결 상태가 바뀌었을 때 다시 계산 */
  refresh(): void {
    this.analyzeDraft();
    this.render();
  }

  setText(text: string): void {
    const c = cleanDraft(text, text.length);
    this.ta.value = c.value;
    this.caret = c.caret;
    this.selections = [];
    this.issue = null;
    this.openError = null;
    this.refresh();
    this.autoGrow();
  }

  /** 화면을 떠날 때: 남은 타이머를 지운다(이 작성기·화면 DOM 을 붙잡지 않게) */
  destroy(): void {
    window.clearTimeout(this.noticeTimer);
  }

  /** 보낼 수 없게 막기(대화 종료 등). null 이면 풀기 */
  setDisabled(reason: string | null): void {
    this.disabledReason = reason;
    this.ta.readOnly = reason !== null || this.sending;
    this.render();
  }

  focus(): void {
    this.ta.focus();
  }

  /** 지금 미리보기 글(서랍 등에서 같이 보여 준다) */
  summary(): string {
    return this.state().text;
  }

  /** 받은 낱말 칩(최근 받은 메시지들의 이동 표제어) */
  setReceived(ids: string[]): void {
    const { dict } = this.host;
    const key = ids.join('|');
    if (key === this.receivedKey && this.recvList.childNodes.length === ids.length) return;
    this.receivedKey = key;
    replaceChildren(
      this.recvList,
      ids.map((lid) =>
        h(
          'button',
          {
            type: 'button',
            class: 'chip recv-chip',
            'aria-label': `받은 낱말 ${shortName(dict, lid)} 초안에 넣기(잔액은 그대로)`,
            onClick: () => this.insertLexeme(lid),
          },
          h('span', { 'aria-hidden': 'true' }, '＋ '),
          shortName(dict, lid),
        ),
      ),
    );
    this.recvRow.hidden = ids.length === 0;
  }

  /** 표제어의 기본 선택지(formOptions 첫째)를 커서 자리에 넣는다. 동형어면 그 뜻으로 고른다 */
  insertLexeme(lexemeId: string): void {
    const forms = formsOf(this.host.dict, lexemeId);
    const surface = forms[0]?.surface;
    if (!surface) {
      announce('넣을 수 있는 형태가 없어요.');
      return;
    }
    this.insert(surface, lexemeId);
  }

  /** 문자열을 커서 자리에 넣는다(잔액 불변, 서버 호출 없음) */
  insert(piece: string, lexemeId?: string): void {
    if (this.ta.readOnly) return;
    const focused = document.activeElement === this.ta;
    const caret = focused ? (this.ta.selectionStart ?? this.ta.value.length) : Math.min(this.caret, this.ta.value.length);
    const before = this.ta.value;
    const r = insertAt(before, caret, piece);
    // 입력칸 값이 canonical(+끝 공백)과 같을 때만 정확한 편집 위치를 canonical 위치로 쓸 수 있다
    if (before.startsWith(this.base.canonical) && r.at + r.removed <= this.base.canonical.length) {
      this.pendingEdit = { at: r.at, removed: r.removed, added: r.added };
    }
    this.ta.value = r.value;
    this.caret = r.caret;
    this.issue = null;
    this.analyzeDraft();
    if (lexemeId) this.pickSenseInRange(lexemeId, r.start, r.end);
    this.analyzeDraft();
    this.render();
    this.autoGrow();
    try {
      this.ta.setSelectionRange(this.caret, this.caret);
    } catch {
      // 무시
    }
    announce(`초안에 넣었어요: ${piece}`);
  }

  /** 마지막 낱말(어절 또는 부호) 지우기 — 키보드 없이 고칠 수 있게 */
  deleteLastWord(): void {
    if (this.ta.readOnly) return;
    const v = this.ta.value.replace(/\s+$/u, '');
    const m = /(\S+)$/u.exec(v);
    const next = m ? v.slice(0, v.length - m[1].length) : '';
    this.ta.value = next;
    this.caret = next.length;
    this.issue = null;
    this.refresh();
    this.autoGrow();
  }

  clearDraft(): void {
    this.setText('');
  }

  // ---------------------------------------------------------------- 입력 처리

  private bindInput(): void {
    const ta = this.ta;
    const rememberCaret = (): void => {
      this.caret = ta.selectionStart ?? ta.value.length;
    };
    ta.addEventListener('compositionstart', () => {
      this.composing = true;
      this.lastComposedData = '';
      this.render();
    });
    ta.addEventListener('compositionupdate', (e: CompositionEvent) => {
      this.lastComposedData = e.data ?? '';
    });
    ta.addEventListener('compositionend', (e: CompositionEvent) => {
      this.composing = false;
      this.lastCompositionEnd = Date.now();
      if (e.data) this.lastComposedData = e.data;
      if (this.dropGhost()) return;
      this.cleanNow();
      this.onTextChanged();
    });
    ta.addEventListener('beforeinput', (e: InputEvent) => {
      if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') e.preventDefault();
    });
    ta.addEventListener('input', (e: Event) => {
      const ie = e as InputEvent;
      if (this.dropGhost()) return;
      if (!this.composing && !ie.isComposing) this.cleanNow();
      this.onTextChanged();
    });
    ta.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      // 줄바꿈은 넣지 않는다
      e.preventDefault();
      const imeActive = this.composing || e.isComposing || e.keyCode === 229;
      const justComposed = Date.now() - this.lastCompositionEnd < COMPOSE_END_GUARD_MS;
      if (imeActive || justComposed) return; // 조합 확정만
      if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      void this.trySend();
    });
    for (const ev of ['select', 'keyup', 'click', 'focus', 'blur']) ta.addEventListener(ev, rememberCaret);
  }

  private onTextChanged(): void {
    this.caret = this.ta.selectionStart ?? this.ta.value.length;
    this.caretAfterInput = this.caret;
    this.issue = null;
    this.openError = null;
    this.analyzeDraft();
    this.render();
    this.autoGrow();
  }

  /**
   * 조합 중 [보내기]로 보내고 비운 입력칸에, 포커스가 없는데 방금 조합하던 글자만 그대로 다시 들어왔으면 지운다(C14).
   * 포커스가 돌아왔거나 기한이 지났으면 감시를 끝낸다(사람이 친 글자는 건드리지 않는다).
   */
  private dropGhost(): boolean {
    const g = this.ghost;
    if (!g) return false;
    if (Date.now() > g.until || document.activeElement === this.ta) {
      this.ghost = null;
      return false;
    }
    if (this.ta.value !== g.text) return false;
    this.ghost = null;
    this.ta.value = '';
    this.composing = false;
    this.caret = 0;
    this.refresh();
    this.autoGrow();
    return true;
  }

  /** 보이지 않는 문자·공백·분해형 정리(조합 중이 아닐 때만) */
  private cleanNow(): void {
    if (this.composing) return;
    const ta = this.ta;
    const caret = ta.selectionStart ?? ta.value.length;
    const c = cleanDraft(ta.value, caret);
    if (!c.changed) return;
    ta.value = c.value;
    try {
      if (document.activeElement === ta) ta.setSelectionRange(c.caret, c.caret);
    } catch {
      // 무시
    }
    this.caret = c.caret;
    if (c.removedInvisible) this.showNotice('보이지 않는 문자를 지웠어요.');
    else if (c.composedNfc) this.showNotice('풀어 쓴 한글을 완성형 글자로 합쳤어요.');
  }

  private showNotice(text: string): void {
    this.noticeEl.textContent = text;
    this.noticeEl.hidden = false;
    announce(text);
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.noticeEl.hidden = true;
    }, 5000);
  }

  private autoGrow(): void {
    const ta = this.ta;
    ta.style.height = 'auto';
    const max = 132;
    ta.style.height = `${Math.min(ta.scrollHeight, max)}px`;
    ta.style.overflowY = ta.scrollHeight > max ? 'auto' : 'hidden';
  }

  // ---------------------------------------------------------------- 분석

  private analyzeDraft(): void {
    const { dict } = this.host;
    const text = this.ta.value;
    const base = analyze(text, dict);
    // 저장된 뜻 선택을 편집 위치만큼 옮겨, 옮긴 자리의 같은 표면형 뜻 미선택 구간에 다시 맞춘다
    const prevCanonical = this.base ? this.base.canonical : '';
    const map =
      prevCanonical === base.canonical ? (pos: number) => pos : positionMapper(prevCanonical, base.canonical, this.pendingEdit, this.caretAfterInput);
    this.pendingEdit = null;
    this.caretAfterInput = null;
    const kept: Selection[] = [];
    const dormant: Selection[] = [];
    const applied: SenseChoice[] = [];
    for (const sel of this.selections) {
      const start = map(sel.start);
      if (start < 0) continue; // 그 구간이 편집으로 지워짐
      const slot = base.pendingSenses.find((p) => p.start === start && p.surface === sel.surface);
      if (!slot) {
        // 지금은 그 자리에 같은 표면형 구간이 없다(조합 중 등). 위치만 옮겨 보관한다
        if (!dormant.some((d) => d.start === start)) dormant.push({ start, surface: sel.surface, lexemeId: sel.lexemeId });
        continue;
      }
      if (!slot.candidates.some((c) => c.lexemeId === sel.lexemeId)) continue;
      if (applied.some((a) => a.start === slot.start)) continue;
      kept.push({ start, surface: sel.surface, lexemeId: sel.lexemeId });
      applied.push({ start: slot.start, end: slot.end, surface: slot.surface, lexemeId: sel.lexemeId });
    }
    this.selections = [...kept, ...dormant.filter((d) => !kept.some((k) => k.start === d.start))];
    // 보내는 뜻 선택은 문장 순서(구간 시작 순)로
    applied.sort((a, b) => a.start - b.start);
    this.applied = applied;
    this.base = base;
    this.final = applied.length ? analyze(text, dict, { choices: applied }) : base;
    this.annots = annotate(this.final, this.host.mine());

    if (this.host.onDraftLexemes) {
      const ids = new Set<string>();
      for (const m of this.final.morphs) {
        if (m.kind === 'move' && m.lexemeId) ids.add(m.lexemeId);
        if (m.kind === 'ambiguous') for (const c of m.candidates ?? []) ids.add(c);
      }
      const list = [...ids];
      const key = list.join('|');
      if (key !== this.lastDraftKey) {
        this.lastDraftKey = key;
        this.host.onDraftLexemes(list);
      }
    }
  }

  /** 방금 넣은 구간 안의 뜻 미선택 구간을 그 표제어로 고른다(choicesFor) */
  private pickSenseInRange(lexemeId: string, start: number, end: number): void {
    const candidates = choicesFor(this.base, lexemeId).filter((c) => c.start < end && c.end > start);
    for (const c of candidates) this.choose(c.surface, c.start, lexemeId);
  }

  /** start 는 지금 base(마지막 분석) 기준 */
  private choose(surface: string, start: number, lexemeId: string | null): void {
    this.selections = this.selections.filter((s) => s.start !== start);
    if (lexemeId) this.selections.push({ start, surface, lexemeId });
  }

  /** 지금 이동 내역(문장 순서) */
  private movesInOrder(): MoveLine[] {
    const order: string[] = [];
    for (const m of this.final.morphs) if (m.kind === 'move' && m.lexemeId && !order.includes(m.lexemeId)) order.push(m.lexemeId);
    return order.map((lexemeId) => ({ lexemeId, count: this.final.moves.find((x) => x.lexemeId === lexemeId)?.count ?? 0 })).filter((m) => m.count > 0);
  }

  private shortages(): Array<{ lexemeId: string; need: number; have: number }> {
    const mine = this.host.mine();
    return this.movesInOrder()
      .map((m) => ({ lexemeId: m.lexemeId, need: m.count, have: mine[m.lexemeId] ?? 0 }))
      .filter((s) => s.have < s.need);
  }

  /** 보낼 수 있는가 + 미리보기 글 */
  private state(): { sendable: boolean; text: string; tone: 'ok' | 'free' | 'block' | 'empty' } {
    const { dict } = this.host;
    const f = this.final;
    const partner = this.host.partnerName();
    const outside = this.disabledReason ?? this.host.blocked?.() ?? null;
    if (f.canonical.length === 0) return { sendable: false, text: '글을 쓰거나 [낱말로 만들기]로 골라 보세요.', tone: 'empty' };
    if (f.errors.length > 0) {
      const tooLong = f.errors.find((e) => e.code === 'TOO_LONG');
      if (tooLong) return { sendable: false, text: `보낼 수 없어요: ${tooLong.message}`, tone: 'block' };
      const first = f.errors[0];
      return {
        sendable: false,
        text: `보낼 수 없어요: 고칠 곳 ${f.errors.length}군데(! 칩). 먼저 "${first.surface}"을(를) 눌러 고쳐 주세요.`,
        tone: 'block',
      };
    }
    if (f.invalidChoices.length > 0) return { sendable: false, text: '보낼 수 없어요: 고른 뜻이 문장과 맞지 않아요. 다시 골라 주세요.', tone: 'block' };
    if (f.pendingSenses.length > 0) {
      const list = f.pendingSenses.map((p) => p.surface).join(', ');
      return { sendable: false, text: `보낼 수 없어요: 뜻을 골라 주세요(? 칩) — ${list}`, tone: 'block' };
    }
    const short = this.shortages();
    if (short.length > 0) {
      const list = short.map((s) => `${shortName(dict, s.lexemeId)}(필요 ${s.need} · 있음 ${s.have})`).join(', ');
      return { sendable: false, text: `보낼 수 없어요: 주머니에 모자라요 — ${list}. 문장 전체가 거절돼요.`, tone: 'block' };
    }
    const moves = this.movesInOrder();
    const mine = this.host.mine();
    let text: string;
    let tone: 'ok' | 'free';
    if (moves.length === 0) {
      text = '이동 없음 — 무료어만';
      tone = 'free';
    } else {
      const left = moves.map((m) => `${shortName(dict, m.lexemeId)} ${(mine[m.lexemeId] ?? 0) - m.count}`).join(' · ');
      text = `보내면 ${partner}에게: ${formatMoves(dict, moves, '개')} (내게 남는 것: ${left})`;
      tone = 'ok';
    }
    if (outside) return { sendable: false, text: `${text} · ${outside}`, tone: 'block' };
    return { sendable: f.ok, text, tone };
  }

  // ---------------------------------------------------------------- 그리기

  private render(): void {
    const { dict } = this.host;
    const f = this.final;
    this.imeFlag.hidden = !this.composing;
    const len = f.canonical.length;
    this.counterEl.hidden = len < MAX_TEXT_LEN - 40;
    this.counterEl.textContent = `${len}/${MAX_TEXT_LEN}자`;
    this.counterEl.classList.toggle('over', len > MAX_TEXT_LEN);

    // 형태 칩
    const chips: HTMLElement[] = [];
    for (const an of this.annots) {
      if (an.status === 'space') continue;
      const m = f.morphs[an.index];
      let surface = m.surface;
      const chosen = m.kind === 'move' && m.lexemeId && (m.candidates?.length ?? 0) > 1;
      if (chosen) {
        const lbl = dict.moving.get(m.lexemeId as string)?.senseLabel;
        if (lbl) surface = `${surface}(${lbl})`;
      }
      const label = `${STATUS_GLYPH[an.status]} ${surface} ${an.label}`;
      const cls = `chip morph st-${an.status}${this.composing ? ' tentative' : ''}`;
      const title = m.note ?? (m.kind === 'move' && m.lexemeId ? shortName(dict, m.lexemeId) : '');
      if (an.status === 'sense' || an.status === 'error' || chosen) {
        // 목록 항목 안의 버튼: 이름 = 보이는 상태 글자, 설명 = '눌러서 고치기/뜻 고르기'(C7)
        chips.push(
          h(
            'span',
            { role: 'listitem', class: 'chip-item' },
            h(
              'button',
              {
                type: 'button',
                class: cls,
                title: title || undefined,
                'aria-describedby': an.status === 'error' ? this.hintFixId : this.hintSenseId,
                onClick: () => this.onChipClick(m.start, an.status),
              },
              label,
            ),
          ),
        );
      } else {
        // 문법 설명은 목록 항목의 이름을 덮지 않도록 안쪽 글자의 풍선 도움말로만 둔다
        chips.push(h('span', { class: cls, role: 'listitem' }, h('span', { title: title || undefined }, label)));
      }
    }
    replaceChildren(this.morphRow, chips);
    this.morphRow.hidden = chips.length === 0;

    // 뜻 고르기(뜻이 둘 이상인 구간마다 한 줄)
    const rows: HTMLElement[] = [];
    for (const p of this.base.pendingSenses) {
      const sel = this.selections.find((s) => s.start === p.start && s.surface === p.surface);
      rows.push(
        h(
          'div',
          { class: 'sense-row', role: 'group', 'aria-label': `"${p.surface}" 뜻 고르기`, dataset: { start: String(p.start) } },
          h('span', { class: 'row-label' }, `? "${p.surface}" 뜻:`),
          p.candidates.map((c) =>
            h(
              'button',
              {
                type: 'button',
                class: `btn small sense-btn${sel?.lexemeId === c.lexemeId ? ' selected' : ''}`,
                'aria-pressed': sel?.lexemeId === c.lexemeId ? 'true' : 'false',
                disabled: this.ta.readOnly,
                dataset: { lex: c.lexemeId },
                onClick: () => {
                  this.choose(p.surface, p.start, sel?.lexemeId === c.lexemeId ? null : c.lexemeId);
                  this.issue = null;
                  this.refresh();
                  this.senseArea
                    .querySelector<HTMLButtonElement>(`.sense-row[data-start="${p.start}"] button[data-lex="${CSS.escape(c.lexemeId)}"]`)
                    ?.focus({ preventScroll: true });
                  announce(sel?.lexemeId === c.lexemeId ? `"${p.surface}" 뜻 선택을 지웠어요.` : `"${p.surface}" 뜻: ${c.label}`);
                },
              },
              sel?.lexemeId === c.lexemeId ? `● ${c.label}` : c.label,
            ),
          ),
        ),
      );
    }
    replaceChildren(this.senseArea, rows);
    this.senseArea.hidden = rows.length === 0;

    // 고칠 곳(! 칩을 눌렀을 때)
    this.renderErrorPanel();

    // 서버 거절 사유
    if (this.issue) {
      replaceChildren(
        this.issueEl,
        h('strong', null, '! ', this.issue.headline),
        this.issue.guidance ? h('span', { class: 'issue-guide' }, ' ', this.issue.guidance) : null,
      );
      this.issueEl.hidden = false;
    } else {
      this.issueEl.hidden = true;
      this.issueEl.textContent = '';
    }

    // 미리보기·버튼
    const st = this.state();
    this.previewEl.textContent = this.composing ? `입력 중 · 참고용 — ${st.text}` : st.text;
    this.previewEl.className = `preview tone-${st.tone}`;
    const n = totalCount(this.movesInOrder());
    this.sendBtn.textContent = this.sending ? '보내는 중…' : n > 0 ? `보내기 (${n}개 이동)` : '보내기 (이동 없음)';
    // 보내는 중에는 disabled 대신 aria-disabled: 키보드로 누른 버튼에서 포커스가 <body>로 사라지지 않게(C6)
    this.sendBtn.disabled = !this.sending && !st.sendable;
    if (this.sending) this.sendBtn.setAttribute('aria-disabled', 'true');
    else this.sendBtn.removeAttribute('aria-disabled');
    this.ta.readOnly = this.sending || this.disabledReason !== null;
  }

  private onChipClick(start: number, status: string): void {
    if (status === 'error') {
      const idx = this.final.errors.findIndex((e) => e.start === start);
      this.openError = this.openError === idx ? null : idx;
      this.render();
      const first = this.errorPanel.querySelector<HTMLElement>('button');
      first?.focus();
      return;
    }
    const row = this.senseArea.querySelector<HTMLElement>(`.sense-row[data-start="${start}"]`);
    const btn = row?.querySelector<HTMLButtonElement>('button');
    if (btn) {
      btn.focus();
      row?.classList.add('flash');
      window.setTimeout(() => row?.classList.remove('flash'), 700);
    }
  }

  private renderErrorPanel(): void {
    const err = this.openError !== null ? this.final.errors[this.openError] : undefined;
    if (!err) {
      this.errorPanel.hidden = true;
      this.errorPanel.textContent = '';
      this.openError = null;
      return;
    }
    const close = (): void => {
      this.openError = null;
      this.render();
      this.focusIfDesktop();
    };
    replaceChildren(
      this.errorPanel,
      h('p', { class: 'error-msg' }, `! ${err.message}`),
      h(
        'div',
        { class: 'error-actions' },
        err.suggestions.map((s) =>
          h(
            'button',
            {
              type: 'button',
              class: 'btn small',
              disabled: this.ta.readOnly,
              onClick: () => this.applySuggestion(err.start, err.end, s.replacement, s.lexemeId),
            },
            s.replacement === '' ? '이 부분 지우기' : `"${s.label}"(으)로 바꾸기`,
          ),
        ),
        h('button', { type: 'button', class: 'btn small ghost', onClick: close }, '닫기'),
      ),
    );
    this.errorPanel.hidden = false;
    this.errorPanel.onkeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
  }

  /** canonical [start,end) 구간을 바꾼다. 입력칸 값은 cleanDraft 로 canonical(+끝 공백)과 같게 유지된다 */
  private applySuggestion(start: number, end: number, replacement: string, lexemeId?: string): void {
    this.cleanNow();
    let v = this.ta.value;
    if (!v.startsWith(this.final.canonical)) v = this.final.canonical;
    let next = v.slice(0, start) + replacement + v.slice(end);
    const c = cleanDraft(next, start + replacement.length);
    next = c.value;
    this.ta.value = next;
    this.caret = c.caret;
    this.openError = null;
    this.issue = null;
    this.analyzeDraft();
    if (lexemeId && replacement) this.pickSenseInRange(lexemeId, start, start + replacement.length);
    this.refresh();
    this.autoGrow();
    announce(replacement ? `"${replacement}"(으)로 바꿨어요.` : '그 부분을 지웠어요.');
    this.focusIfDesktop();
  }

  /** 휴대폰 화면 키보드를 띄우지 않도록, 정밀 포인터 환경에서만 입력칸으로 돌아간다 */
  private focusIfDesktop(): void {
    try {
      if (window.matchMedia('(pointer: fine)').matches) this.ta.focus({ preventScroll: true });
    } catch {
      // 무시
    }
  }

  // ---------------------------------------------------------------- 보내기

  /** 조합이 끝날 때까지(최대 ms) 기다린다 */
  private waitCompositionEnd(ms: number): Promise<void> {
    if (!this.composing) return Promise.resolve();
    return new Promise((resolve) => {
      const done = (): void => {
        window.clearTimeout(timer);
        this.ta.removeEventListener('compositionend', done);
        resolve();
      };
      const timer = window.setTimeout(done, ms);
      this.ta.addEventListener('compositionend', done);
    });
  }

  private async trySend(touch = false): Promise<void> {
    if (this.sending || this.settling) return;
    const forcedCommit = this.composing;
    if (this.composing) {
      // 조합 중에 [보내기]: 입력칸을 놓아 조합을 먼저 확정한다(확정 전 글자로 보내고 비운 뒤 조합 글자가 다시 들어오지 않게, C14)
      this.settling = true;
      try {
        this.ta.blur();
        await this.waitCompositionEnd(400);
      } finally {
        this.settling = false;
      }
      if (this.composing && document.activeElement !== this.ta) {
        // 입력칸을 놓았는데 조합 끝 사건이 오지 않았다: 포커스가 없으니 조합은 끝난 것으로 본다(계속 막혀 있지 않게)
        this.composing = false;
        this.lastCompositionEnd = Date.now();
      }
      if (this.composing) {
        const t = '입력 중인 글자를 확정한 뒤 다시 눌러 주세요.';
        this.render();
        announce(t);
        return;
      }
    }
    this.cleanNow();
    this.analyzeDraft();
    const st = this.state();
    if (!st.sendable) {
      this.render();
      announce(st.text);
      return;
    }
    const sentText = this.ta.value;
    const payload: SendPayload = {
      text: sentText,
      choices: this.applied.map((c) => ({ ...c })),
      preview: { canonical: this.final.canonical, moves: this.final.moves.map((m) => ({ ...m })) },
    };
    this.sending = true;
    this.issue = null;
    this.render();
    let result: SendResult;
    try {
      result = await this.host.send(payload);
    } catch {
      result = { ok: false, reason: { code: 'INTERNAL', headline: '보내지 못했어요.', guidance: '잠시 뒤 다시 눌러 주세요.' } };
    }
    this.sending = false;
    if (result.ok) {
      if (this.ta.value === sentText) {
        this.ta.value = '';
        this.caret = 0;
        this.selections = [];
        // 조합을 강제로 확정해 보냈다면, 비운 입력칸에 그 조합 글자가 늦게 다시 들어오는지 잠깐 지켜본다(C14)
        if (forcedCommit && this.lastComposedData) this.ghost = { text: this.lastComposedData, until: Date.now() + GHOST_GUARD_MS };
      }
      this.issue = null;
    } else {
      this.issue = result.reason;
      if (result.reason.clearChoices) this.selections = [];
      announce(`${result.reason.headline} ${result.reason.guidance}`.trim());
    }
    this.analyzeDraft();
    this.render();
    this.autoGrow();
    // 보낸 뒤(수락·거절 모두) 포커스가 버튼·<body>에 있으면 입력칸으로(키보드 사용자의 자리 유지). 손가락으로 눌렀으면 키보드를 띄우지 않게 그대로
    const a = document.activeElement;
    const lost = !a || a === document.body || a === this.sendBtn || !a.isConnected;
    if (lost && !touch && this.el.isConnected && !this.ta.readOnly) this.ta.focus({ preventScroll: true });
  }
}
