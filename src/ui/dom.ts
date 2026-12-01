/** 작은 DOM 도우미 (외부 의존성 없음). */

export type Child = Node | string | number | null | undefined | false;
export type Attrs = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...children: Array<Child | Child[]>
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k === 'text') el.textContent = String(v);
      else if (k === 'html') el.innerHTML = String(v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v as Record<string, string>);
      else if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else if (k === 'disabled' || k === 'hidden' || k === 'checked' || k === 'draggable') {
        if (v) el.setAttribute(k, '');
        (el as unknown as Record<string, unknown>)[k] = Boolean(v);
      } else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  appendChildren(el, children);
  return el;
}

export function appendChildren(el: Element, children: Array<Child | Child[]>): void {
  for (const c of children) {
    if (Array.isArray(c)) appendChildren(el, c);
    else if (c === null || c === undefined || c === false) continue;
    else if (typeof c === 'string' || typeof c === 'number') el.appendChild(document.createTextNode(String(c)));
    else el.appendChild(c);
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export function replaceChildren(el: Element, ...children: Array<Child | Child[]>): void {
  clear(el);
  appendChildren(el, children);
}

let toastTimer: number | undefined;
/** 화면 하단 짧은 알림(aria-live polite). */
export function toast(msg: string, ms = 2600): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), ms);
}

export function hideToast(): void {
  const el = document.getElementById('toast');
  if (el) el.classList.remove('show');
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
}

/** 아직 영역에 쓰지 않은(30ms 대기 중) 알림과 그 타이머 — 짧은 사이에 겹친 알림은 마지막 것만 쓴다(전과 같은 최종 문구) */
let livePending: string | null = null;
let liveTimer: number | undefined;
/** 대기 중인 알림을 붙잡아 둔 중인가(11단계 K1 holdAnnounce) */
let liveHeld = false;
/** 잠깐 지키는 알림(hold): 그 시간 안에 오는 다른 알림 끝에 이어 붙여 덮어쓰이지 않게 한다 */
let liveHold: { text: string; until: number } | null = null;

/**
 * 화면에는 보이지 않는 스크린리더 알림(aria-live polite) — 예약 확인·박 진행 알림이 함께 쓰는 하나의 영역(O-18).
 * append: 같은 조작에서 먼저 낸 알림이 아직 쓰이기 전이면 그 뒤에 ' · '로 이어 붙인다(예: 예약 확인 · 낡은 실패 패널 닫힘, G8-3).
 * hold(ms): 이 알림을 그 시간 동안 지킨다 — 곧이어 오는 다른 알림(초점이 옮겨 간 후보의 상세 줄 등) 끝에 붙여, 마지막 문구에서 빠지지 않게.
 */
export function announce(msg: string, opts: { append?: boolean; hold?: number } = {}): void {
  let el = document.getElementById('sr-live');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sr-live';
    el.className = 'sr-only';
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    el.setAttribute('role', 'status');
    el.setAttribute('data-testid', 'sr-live');
    document.body.appendChild(el);
  }
  // 붙잡아 둔 알림(holdAnnounce)이 있으면 새 알림은 그 뒤에 잇는다 — 붙잡은 박 알림이 덮여 사라지지 않게(append 와 같음)
  let text = (opts.append || liveHeld) && livePending ? `${livePending} · ${msg}` : msg;
  liveHeld = false;
  const now = Date.now();
  if (liveHold && now >= liveHold.until) liveHold = null;
  if (opts.hold) liveHold = { text: msg, until: now + opts.hold };
  else if (liveHold && !text.includes(liveHold.text)) text = `${text} · ${liveHold.text}`;
  el.textContent = '';
  livePending = text;
  writeLiveIn(el, 30);
}

/** 대기 중인 알림(livePending)을 ms 뒤에 영역에 쓴다(그 사이 새 알림이 오면 그 알림이 다시 정함) */
function writeLiveIn(el: HTMLElement, ms: number): void {
  if (liveTimer !== undefined) window.clearTimeout(liveTimer);
  liveTimer = window.setTimeout(() => {
    if (livePending !== null) el.textContent = livePending;
    livePending = null;
    liveTimer = undefined;
    liveHeld = false;
  }, ms);
}

/**
 * 아직 쓰지 않은 알림을 최대 ms 동안 붙잡는다(11단계 K1): 실패 패널의 원인·고칠 것 줄을 Worker 가 계산하는 동안(약 0.1~0.2초) 같은 조작의 박 진행 알림을
 * 붙잡아 두었다가, 줄을 채울 때 announce(…, { append: true }) 로 '박 알림 · 고칠 것: …'을 한 번에 쓴다(10단계 J7 과 같은 낭독 — 박 알림을 두 번 읽지 않음).
 * 그 시간 안에 채우지 못하면 박 알림만 먼저 쓰인다. 붙잡을 알림이 없으면(이미 쓰임) false.
 */
export function holdAnnounce(ms: number): boolean {
  const el = document.getElementById('sr-live');
  if (!el || livePending === null || liveTimer === undefined) return false;
  writeLiveIn(el, ms);
  liveHeld = true;
  return true;
}

/** 붙잡은 알림을 놓는다(보통 알림처럼 30ms 뒤 씀) — 줄 채우기가 취소됐거나 알릴 줄이 없을 때 */
export function releaseAnnounce(): void {
  const el = document.getElementById('sr-live');
  if (el && livePending !== null && liveHeld) writeLiveIn(el, 30);
  liveHeld = false;
}

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** devicePixelRatio 대응 캔버스 크기 맞춤. 반환: CSS 픽셀 크기 */
export function fitCanvas(canvas: HTMLCanvasElement): { w: number; h: number; dpr: number } {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  const w = Math.max(1, Math.round(rect.width));
  const hh = Math.max(1, Math.round(rect.height));
  const pw = Math.round(w * dpr);
  const ph = Math.round(hh * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h: hh, dpr };
}
