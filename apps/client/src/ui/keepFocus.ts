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
 * dep(배치 값)이 바뀌는 렌더 직전에 초점 요소와 그 열쇠를 기억했다가, DOM 이 바뀐 뒤 초점이 body 로 빠졌으면
 * 같은 요소(아직 붙어 있으면) 또는 같은 열쇠의 새 요소로 되돌린다.
 */
export function useKeepFocusAcross(dep: unknown) {
  const prev = useRef(dep);
  const keep = useRef<{ el: HTMLElement; key: FocusKey | null; fallback: string | null } | null>(null);
  if (prev.current !== dep) {
    prev.current = dep;
    const a = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    keep.current = a && a !== document.body ? { el: a, key: focusKeyOf(a, domQuery), fallback: fallbackFocusIdOf(a) } : null;
  }
  useLayoutEffect(() => {
    const k = keep.current;
    keep.current = null;
    if (!k) return;
    const now = document.activeElement;
    if (now && now !== document.body && now !== k.el) return;
    if (k.el.isConnected) {
      if (now !== k.el) k.el.focus({ preventScroll: true });
      return;
    }
    const next = k.key ? pickReplacement(k.key, domQuery) : null;
    if (next && focusable(next)) {
      next.focus({ preventScroll: true });
      return;
    }
    // 같은 열쇠의 조작이 이 배치에 없다 — 표시된 대체 초점(화면 제목)이 있으면 그리로
    if (!k.fallback) return;
    const f = document.getElementById(k.fallback);
    if (!f || !focusable(f)) return;
    if (!f.hasAttribute('tabindex')) f.setAttribute('tabindex', '-1');
    f.focus({ preventScroll: true });
  }, [dep]);
}
