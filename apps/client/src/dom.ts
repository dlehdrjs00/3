/**
 * 아주 작은 DOM 도우미(프레임워크 없음).
 * h('button', { class: 'btn', onClick: fn, 'aria-label': '…' }, '글자')
 */
export type Child = Node | string | number | null | undefined | false | Child[];

export type Attrs = {
  [key: string]: unknown;
  class?: string;
  style?: string;
  dataset?: Record<string, string>;
};

/** 속성 대신 프로퍼티로 넣어야 하는 것 */
const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'open', 'indeterminate', 'readOnly', 'tabIndex']);

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) applyAttrs(el, attrs);
  append(el, children);
  return el;
}

export function applyAttrs(el: HTMLElement, attrs: Attrs): void {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) {
      if (PROPS.has(k)) (el as unknown as Record<string, unknown>)[k] = k === 'value' ? '' : false;
      continue;
    }
    if (k === 'class') {
      el.className = String(v);
    } else if (k === 'style') {
      el.setAttribute('style', String(v));
    } else if (k === 'dataset') {
      for (const [dk, dv] of Object.entries(v as Record<string, string>)) el.dataset[dk] = dv;
    } else if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    } else if (PROPS.has(k)) {
      (el as unknown as Record<string, unknown>)[k] = v;
    } else if (v === true) {
      el.setAttribute(k, '');
    } else {
      el.setAttribute(k, String(v));
    }
  }
}

export function append(parent: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(parent, c);
    else if (c instanceof Node) parent.appendChild(c);
    else parent.appendChild(document.createTextNode(String(c)));
  }
}

/** 자식 전부를 바꾼다 */
export function replaceChildren(parent: Element, ...children: Child[]): void {
  parent.textContent = '';
  append(parent, children);
}

export function clear(el: Element): void {
  el.textContent = '';
}

/** 버튼을 '잠시 누를 수 없음'으로: disabled 대신 aria-disabled(포커스를 잃지 않게, C6). 클릭은 처리기에서 무시한다 */
export function setBusy(el: HTMLElement, busy: boolean): void {
  if (busy) el.setAttribute('aria-disabled', 'true');
  else el.removeAttribute('aria-disabled');
}

/**
 * role=status·aria-live 문단의 문장을 바꾼다. 그 문단이 스스로 읽히므로 announce()와 함께 쓰지 않는다(두 번 읽힘, N1).
 * 같은 문장이면 그대로 둔다. again 이면(같은 안내를 다시 알려야 할 때) 한 번 비웠다가 다시 써서 다시 읽히게 한다.
 */
export function setLiveText(el: HTMLElement, text: string, again = false): void {
  if (el.textContent !== text) {
    el.textContent = text;
    return;
  }
  if (!again || !text) return;
  el.textContent = '';
  window.setTimeout(() => {
    if (el.textContent === '') el.textContent = text;
  }, 30);
}

/** 시각적으로 숨긴 화면 낭독기용 글자 */
export function srOnly(text: string): HTMLSpanElement {
  return h('span', { class: 'sr-only' }, text);
}

/**
 * 화면 상태 알림(aria-live="polite" 영역). 같은 글을 연달아 알려도 다시 읽히도록 한 번 비운다.
 * 아직 내보내지 않은 앞선 알림(30ms 안)은 버리지 않고 뒤에 잇는다(예: '보냈어요' + '건너왔어요'가 한꺼번에 생길 때).
 */
let liveTimer = 0;
let liveQueue: string[] = [];
export function announce(text: string): void {
  const live = document.getElementById('live');
  if (!live || !text) return;
  if (!liveQueue.includes(text)) liveQueue.push(text);
  live.textContent = '';
  window.clearTimeout(liveTimer);
  liveTimer = window.setTimeout(() => {
    live.textContent = liveQueue.join(' ');
    liveQueue = [];
  }, 30);
}
