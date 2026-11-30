/**
 * 배치 전환(회전·좁은↔넓은·낮은 화면) 때 초점 지키기. [담당: 클라이언트·UX]
 *
 * 화면은 배치에 따라 DOM 순서나 부모를 바꾼다(과거 화면: 좁은 배치는 이동 목록을 행동 패널 안에, 넓은 배치는 지도 카드 안에).
 *  - 같은 부모 안에서 key 형제가 옮겨지면 요소는 그대로지만 옮기는 순간 초점이 body 로 빠진다 → 같은 요소로 되돌린다.
 *  - 부모가 바뀌어 요소가 새로 만들어지면 옛 요소는 DOM 에서 빠진다 → 같은 열쇠(data-testid, 없으면 id)를 가진
 *    새 요소로 초점을 옮긴다. 같은 testid 가 여럿이면 data-payload(행동 버튼)와 그 안의 순번으로 가른다.
 * 사용자가 그사이 다른 곳에 초점을 두었으면 건드리지 않는다. 같은 열쇠가 없으면(그 조작이 사라짐) 억지로 옮기지 않는다.
 *  - 예외: 사라진 요소가 대체 초점 표시(data-focus-fallback="<id>") 안에 있었으면 그 id 의 요소(화면 제목)로 옮긴다.
 *    좁은 배치 전용 빠른 이동(JumpNav)은 넓은 배치에서 그리지 않으므로, 링크에 초점을 둔 채 회전하면 초점이 BODY 로 빠졌다
 *    (R4-CLIENT-JUMPNAV-ROTATE-FOCUS). 빠른 이동은 화면 머리 바로 뒤에 있으므로 화면 제목이 읽기 순서상 가장 가까운 자리다.
 * 초점을 지킨 요소(같은 요소·같은 열쇠의 새 요소·대체 초점)가 바뀐 배치에서 화면 밖이면 보이도록 스크롤한다(6차 D7).
 * 회전하면 문서 높이와 요소 위치가 바뀌어도 스크롤 위치는 대략 그대로라, 세로에서 보던 이동 버튼·지도 칸·소개 요약이
 * 가로에서 화면 위나 아래로 밀려나 있었다. block·inline 'nearest'(필요한 만큼만), 동작 줄이기 설정이면 부드러운 스크롤을
 * 쓰지 않는다. 기억한 초점이 없거나(body) 사용자가 그새 다른 곳에 초점을 두었으면 되돌리지도 스크롤하지도 않는다.
 * [6차 최종] 배치가 바뀌기 직전에 그 초점 요소가 화면 안이었을 때만 스크롤한다(R6-D7-STALE-FOCUS-SCROLL-JUMP) — 버튼을 탭해
 * 초점이 남은 채 스크롤로 멀리 가서 읽다가 회전하면, 회전과 상관없이 화면 밖이던 그 버튼 쪽으로 문서가 끌려갔다.
 * 회전 전의 보임 여부는 초점이 들어올 때·스크롤할 때 적어 둔 표본(FocusSight)으로 안다 — 배치 값이 바뀌는 렌더 때는 이미 창 크기가
 * 바뀌어 옛 DOM 이 새 창에 걸쳐 있으므로 그때 재면 회전 전 모습이 아니다.
 * [6차 통합] 배치 값이 그대로인 회전(태블릿 810×1080 ↔ 1080×810 — 두 방향 모두 넓은 배치)에서도 같은 규칙: 창 크기 변화가
 * 가라앉으면(SIGHT_SETTLE_MS 뒤) 크기가 바뀌기 직전 화면 안이던 초점 요소가 지금 화면 밖일 때만 보이게 스크롤한다
 * (FocusSight.shownBeforeResize). 배치 전환 경로가 이미 보이게 했거나(같은 차수의 revealed) 회전 전부터 화면 밖이었으면 하지 않는다.
 * E2E S4 [D7-ROTATE-REVEAL] 가 iPad 세로→가로에서 이동 버튼이 화면 밖(888/949 > 810)으로 남는 것을 찾았다.
 */
import { useLayoutEffect, useRef } from 'preact/hooks';

export interface FocusLike {
  getAttribute(name: string): string | null;
  readonly id?: string;
}

export interface FocusKey {
  attr: 'data-testid' | 'id';
  value: string;
  /** data-payload(같은 testid 를 여러 버튼이 쓰는 행동 버튼) */
  payload: string | null;
  /** 같은 (열쇠, payload) 요소들 가운데 문서 순서상 몇 번째인가 */
  ordinal: number;
}

/** 열쇠 속성 값으로 문서의 요소를 문서 순서대로 찾는 함수 */
export type FocusQuery<T> = (attr: FocusKey['attr'], value: string) => T[];

/** 초점 요소의 열쇠. data-testid 도 id 도 없으면 null(새 요소를 찾을 근거가 없다) */
export function focusKeyOf<T extends FocusLike>(el: T, query: FocusQuery<T>): FocusKey | null {
  const tid = el.getAttribute('data-testid');
  const attr: FocusKey['attr'] | null = tid ? 'data-testid' : el.id ? 'id' : null;
  if (!attr) return null;
  const value = attr === 'data-testid' ? tid! : el.id!;
  const payload = el.getAttribute('data-payload');
  const same = query(attr, value).filter((x) => x.getAttribute('data-payload') === payload);
  const ordinal = Math.max(0, same.indexOf(el));
  return { attr, value, payload, ordinal };
}

/** 새 DOM 에서 같은 열쇠의 요소를 고른다 — payload 가 같은 것 먼저, 그 안에서 순번(넘치면 마지막) */
export function pickReplacement<T extends FocusLike>(key: FocusKey, query: FocusQuery<T>): T | null {
  const all = query(key.attr, key.value);
  if (all.length === 0) return null;
  const same = all.filter((x) => x.getAttribute('data-payload') === key.payload);
  const pool = same.length > 0 ? same : all;
  return pool[Math.min(key.ordinal, pool.length - 1)] ?? null;
}

/** 대체 초점 표시를 찾을 수 있는 요소(DOM Element 의 closest) */
export interface FallbackHost extends FocusLike {
  closest(selector: string): FocusLike | null;
}

/**
 * 초점 요소가 대체 초점 표시(data-focus-fallback) 안에 있으면 그 값(대체 초점 요소 id), 아니면 null.
 * 같은 열쇠의 새 요소가 없을 때만 쓴다(useKeepFocusAcross).
 */
export function fallbackFocusIdOf(el: FallbackHost): string | null {
  const host = el.closest('[data-focus-fallback]');
  const id = host ? host.getAttribute('data-focus-fallback') : null;
  return id ? id : null;
}

/** getBoundingClientRect 의 네 변 */
export interface BoxLike {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** 보이는 영역 — 뷰포트 크기와 위·아래 가림(따라 내려오는 막대를 비키는 scroll-padding) */
export interface ViewBox {
  width: number;
  height: number;
  insetTop?: number;
  insetBottom?: number;
}

/** 한 축: 영역보다 작으면 다 들어와야 보이는 것, 영역보다 크면 영역과 겹치기만 해도 보이는 것(어느 쪽으로 스크롤해도 다 못 보인다) */
function axisHidden(a0: number, a1: number, v0: number, v1: number, slack: number): boolean {
  if (a1 - a0 > v1 - v0) return a1 <= v0 || a0 >= v1;
  return a0 < v0 - slack || a1 > v1 + slack;
}

/**
 * 요소가 보이는 영역 밖(일부라도 잘림)인가. 크기 없는 상자는 밖으로 보지 않는다(스크롤할 대상이 없다).
 * slack(기본 1px) 이하의 어긋남은 무시한다 — 소수점 좌표 때문에 이미 보이는 요소를 스크롤하지 않게.
 */
export function isOutOfView(r: BoxLike, v: ViewBox, slack = 1): boolean {
  if (r.right - r.left <= 0 && r.bottom - r.top <= 0) return false;
  const top = v.insetTop ?? 0;
  const bottom = v.height - (v.insetBottom ?? 0);
  return axisHidden(r.top, r.bottom, top, bottom, slack) || axisHidden(r.left, r.right, 0, v.width, slack);
}

/** 계산된 scroll-padding 값(px)만 숫자로 — 'auto'·백분율·빈 값은 0 */
export function scrollPaddingPx(v: string | null | undefined): number {
  const m = /^\s*(-?\d+(?:\.\d+)?)px\s*$/.exec(v ?? '');
  const n = m ? Number(m[1]) : 0;
  return n > 0 ? n : 0;
}

/** 보이게 하는 스크롤 옵션 — 필요한 만큼만(nearest), 동작 줄이기면 즉시 */
export function revealOptions(reduceMotion: boolean): ScrollIntoViewOptions {
  return { block: 'nearest', inline: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' };
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function currentView(): ViewBox {
  const de = document.documentElement;
  const cs = getComputedStyle(de);
  return {
    width: de.clientWidth || window.innerWidth,
    height: de.clientHeight || window.innerHeight,
    insetTop: scrollPaddingPx(cs.scrollPaddingTop),
    insetBottom: scrollPaddingPx(cs.scrollPaddingBottom),
  };
}

/** 창 크기 변화가 가라앉았다고 보는 시간(ms) — 휴대폰 회전은 resize 를 여러 번 잇달아 낸다 */
export const SIGHT_SETTLE_MS = 500;

/**
 * 초점 요소가 화면 안이었는지의 마지막 표본 — 배치가 바뀌기 직전 그 요소가 보였는지 답한다(6차 최종 R6-D7-STALE-FOCUS-SCROLL-JUMP).
 *  - 초점이 들어올 때(focused)는 늘 적는다. 스크롤할 때(scrolled)도 적되, 창 크기가 바뀐 뒤 settleMs 동안은 적지 않는다:
 *    회전 직후 배치 값이 바뀌기 전에는 옛 DOM 이 새 창에 걸친 과도 상태라(스크롤 위치 조정 이벤트도 이때 온다) 회전 전 모습이 아니다.
 *  - 창 크기가 바뀔 때마다 차수(epoch)를 올린다. 표본이 그 앞 차수의 것이면 창 크기가 바뀌기 전 표본이므로 그대로 답하고,
 *    같은 차수면(창 크기는 그대로, 배치 값만 바뀜) 지금 위치로 판단한다(measureNow — 아직 옛 DOM 그대로다).
 *  - 표본이 없거나 다른 요소의 것이면 모른다 — 앞서처럼(6차 D7) 스크롤 대상으로 본다.
 *  - 보이게 한 뒤(revealed)에는 지금 차수에서 보인 것으로 적는다(곧바로 되돌려 회전해도 다시 보이게).
 * DOM 없이 시험할 수 있게 요소는 무엇이든(T) 받고 시각은 호출자가 준다.
 */
export class FocusSight<T> {
  private seen: { el: T; inView: boolean; epoch: number } | null = null;
  private epoch = 0;
  private frozenUntil = Number.NEGATIVE_INFINITY;
  private readonly settleMs: number;
  constructor(settleMs = SIGHT_SETTLE_MS) {
    this.settleMs = settleMs;
  }
  /** 창 크기가 바뀌었다 */
  resized(now: number): void {
    this.epoch++;
    this.frozenUntil = now + this.settleMs;
  }
  /** 초점이 들어왔다 — 늘 적는다(사용자의 탭·키보드 이동, 되살린 초점) */
  focused(el: T | null, inView: boolean): void {
    if (el !== null) this.seen = { el, inView, epoch: this.epoch };
  }
  /** 스크롤했다(또는 창 크기 변화가 가라앉았다) — 적었으면 true. 창 크기가 막 바뀐 동안은 적지 않는다 */
  scrolled(el: T | null, inView: boolean, now: number): boolean {
    if (el === null || now < this.frozenUntil) return false;
    this.seen = { el, inView, epoch: this.epoch };
    return true;
  }
  /** 보이게 했다(또는 이미 보였다) */
  revealed(el: T): void {
    this.seen = { el, inView: true, epoch: this.epoch };
  }
  /**
   * 창 크기 변화가 가라앉은 때: 마지막 표본이 크기가 바뀌기 전(앞 차수)의 el 것이고 그때 화면 안이었는가.
   * 같은 차수의 표본(배치 전환이 되살린 초점·보이게 한 뒤·가라앉은 뒤 스크롤)이 있으면 false — 이미 처리했거나 크기 변화 뒤의 사용자 동작이다.
   * 표본이 없으면 false(모르면 끌고 가지 않는다).
   */
  shownBeforeResize(el: T): boolean {
    const s = this.seen;
    return !!s && s.el === el && s.epoch !== this.epoch && s.inView;
  }
  /** 배치가 바뀌기 직전 el 이 화면 안이었는가 */
  wasInView(el: T, measureNow: () => boolean): boolean {
    const s = this.seen;
    if (!s || s.el !== el) return true;
    if (s.epoch !== this.epoch) return s.inView;
    return measureNow();
  }
}

const sight = new FocusSight<Element>();
let sightWatching = false;
let settleTimer: ReturnType<typeof setTimeout> | undefined;

/** 지금 초점 요소와 그것이 화면 안인지(초점이 body 면 null) */
function activeSight(): [Element | null, boolean] {
  const a = document.activeElement;
  if (!a || a === document.body || a === document.documentElement) return [null, false];
  return [a, !isOutOfView(a.getBoundingClientRect(), currentView())];
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** 초점·스크롤·창 크기를 한 번만 듣는다(과거 화면·미래 화면·연습 안내가 같이 쓴다) */
function watchSight() {
  if (sightWatching || typeof document === 'undefined' || typeof window === 'undefined') return;
  sightWatching = true;
  const sampleScroll = () => {
    const [a, v] = activeSight();
    sight.scrolled(a, v, nowMs());
  };
  document.addEventListener('focusin', () => {
    const [a, v] = activeSight();
    sight.focused(a, v);
  }, true);
  document.addEventListener('scroll', sampleScroll, { capture: true, passive: true });
  // 창 크기 변화가 가라앉으면: 크기가 바뀌기 전 보이던 초점 요소가 지금 화면 밖이면 보이게(배치 값이 그대로인 회전 — 6차 통합), 그리고 표본을 다시 적는다
  const settled = () => {
    const [a, v] = activeSight();
    if (a && !v && sight.shownBeforeResize(a)) revealSoon(a);
    sight.scrolled(a, v, nowMs());
  };
  window.addEventListener('resize', () => {
    sight.resized(nowMs());
    if (settleTimer !== undefined) clearTimeout(settleTimer);
    settleTimer = setTimeout(settled, SIGHT_SETTLE_MS + 50);
  });
}

let revealing: Element | null = null;

function nextFrame(f: () => void) {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => f());
  else f();
}

/**
 * 배치가 자리를 잡은 뒤 초점이 아직 el 에 있고 el 이 화면 밖이면 보이게 스크롤한다.
 * 두 프레임 뒤에 잰다: 배치가 바뀐 프레임의 레이아웃 뒤에 ResizeObserver 가 지도 폭을 다시 재 지도 높이가 바뀐다
 * (PastMap useMeasure). 한 프레임 뒤(그 전)에 재면 옛 높이로 목표를 잡아 스크롤한 뒤에도 지도 칸이 화면 밖에 남았다.
 * 같은 요소를 여러 장치(과거 화면·연습 안내)가 같은 회전에 부탁해도 한 번만.
 */
function revealSoon(el: Element) {
  if (revealing === el) return;
  revealing = el;
  nextFrame(() =>
    nextFrame(() => {
      if (revealing === el) revealing = null;
      if (document.activeElement !== el || !el.isConnected) return;
      const out = isOutOfView(el.getBoundingClientRect(), currentView());
      sight.revealed(el);
      if (!out) return;
      el.scrollIntoView(revealOptions(prefersReducedMotion()));
    }),
  );
}

function domQuery(attr: FocusKey['attr'], value: string): HTMLElement[] {
  if (attr === 'id') {
    const el = document.getElementById(value);
    return el ? [el] : [];
  }
  const esc = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(value) : value.replace(/["\\]/g, '\\$&');
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${esc}"]`));
}

function focusable(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if ((el as HTMLButtonElement).disabled) return false;
  return el.getClientRects().length > 0;
}

/**
 * dep(배치 값)이 바뀌는 렌더 직전에 초점 요소와 그 열쇠, 그리고 그때(배치가 바뀌기 전) 그 요소가 화면 안이었는지를 기억했다가,
 * DOM 이 바뀐 뒤 초점이 body 로 빠졌으면 같은 요소(아직 붙어 있으면) 또는 같은 열쇠의 새 요소로 되돌린다.
 * 초점을 지킨 요소가 화면 밖이면 보이게 스크롤한다(revealSoon) — 배치가 바뀌기 전 화면 안이었던 경우만(wasInView).
 */
export function useKeepFocusAcross(dep: unknown) {
  const prev = useRef(dep);
  const keep = useRef<{ el: HTMLElement; key: FocusKey | null; fallback: string | null; wasInView: boolean } | null>(null);
  if (prev.current !== dep) {
    prev.current = dep;
    const a = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    keep.current =
      a && a !== document.body
        ? {
            el: a,
            key: focusKeyOf(a, domQuery),
            fallback: fallbackFocusIdOf(a),
            wasInView: sight.wasInView(a, () => !isOutOfView(a.getBoundingClientRect(), currentView())),
          }
        : null;
  }
  useLayoutEffect(() => {
    watchSight();
  }, []);
  useLayoutEffect(() => {
    const k = keep.current;
    keep.current = null;
    // 기억한 초점이 없다(배치가 바뀔 때 초점이 body) — 되돌리지도 스크롤하지도 않는다
    if (!k) return;
    const now = document.activeElement;
    // 사용자가 그사이 다른 곳에 초점을 두었다 — 건드리지 않는다
    if (now && now !== document.body && now !== k.el) return;
    if (k.el.isConnected) {
      if (now !== k.el) k.el.focus({ preventScroll: true });
      if (k.wasInView) revealSoon(k.el);
      return;
    }
    const next = k.key ? pickReplacement(k.key, domQuery) : null;
    if (next && focusable(next)) {
      next.focus({ preventScroll: true });
      if (k.wasInView) revealSoon(next);
      return;
    }
    // 같은 열쇠의 조작이 이 배치에 없다 — 표시된 대체 초점(화면 제목)이 있으면 그리로
    if (!k.fallback) return;
    const f = document.getElementById(k.fallback);
    if (!f || !focusable(f)) return;
    if (!f.hasAttribute('tabindex')) f.setAttribute('tabindex', '-1');
    f.focus({ preventScroll: true });
    if (k.wasInView) revealSoon(f);
  }, [dep]);
}
