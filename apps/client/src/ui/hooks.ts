import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import { getClient, type ClientState, type GameClient } from '../client';
import type { Store } from '../lib/store';

export function useClient(): GameClient {
  return getClient();
}

/** 저장소 구독: 선택한 값이 바뀔 때만 다시 그린다 */
export function useStore<T extends object, S>(store: Store<T>, select: (s: T) => S): S {
  const [, force] = useReducer((x: number) => x + 1, 0);
  const selRef = useRef(select);
  selRef.current = select;
  const value = select(store.get());
  const valRef = useRef(value);
  valRef.current = value;
  useEffect(() => {
    const check = () => {
      const next = selRef.current(store.get());
      if (!Object.is(next, valRef.current)) force(0);
    };
    const unsub = store.subscribe(check);
    check();
    return unsub;
  }, [store]);
  return value;
}

export function useClientState<S>(select: (s: ClientState) => S): S {
  return useStore(getClient().store, select);
}

/** 서버 시계 기준 현재 시각. intervalMs마다 다시 그린다. */
export function useServerNow(intervalMs = 250): number {
  const client = getClient();
  const [now, setNow] = useState(() => client.serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(client.serverNow()), intervalMs);
    return () => clearInterval(id);
  }, [client, intervalMs]);
  return now;
}

/** 값이 바뀌는 순간 콜백 (처음 마운트 때는 부르지 않음) */
export function useOnChange<T>(value: T, fn: (next: T, prev: T) => void): void {
  const prev = useRef(value);
  useEffect(() => {
    if (!Object.is(prev.current, value)) {
      const p = prev.current;
      prev.current = value;
      fn(value, p);
    }
  });
}

/**
 * 화면 키보드 대응 (visualViewport).
 *  - --kb: 레이아웃 뷰포트 아래쪽이 키보드에 가려진 높이(px). 하단 고정 막대(.dock)를 키보드 위로 올린다.
 *    (iOS Safari는 키보드가 떠도 레이아웃 뷰포트가 그대로라 이 값이 필요하다.
 *     Android Chrome은 index.html의 interactive-widget=resizes-content로 레이아웃 자체가 줄어 0에 가깝다.)
 *  - html[data-kb]: 키보드가 떠 있는 동안. 고정 턴 막대를 풀어 입력란이 보일 자리를 만든다.
 *  - 포커스된 입력란이 하단 막대나 키보드 뒤에 숨으면 보이는 곳까지 스크롤한다.
 * 실기기(소프트 키보드)에서만 확인 가능 — 에뮬레이션에서는 키보드가 뜨지 않는다.
 */
export function kbInset(innerHeight: number, vvHeight: number, vvOffsetTop: number): number {
  const v = Math.round(innerHeight - vvHeight - vvOffsetTop);
  return v > 0 ? v : 0;
}

export function useViewportInsets(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let tallest = vv.height;
    let lastW = vv.width;
    let raf = 0;
    /** 이번 갱신에서 입력란을 보이는 곳으로 옮길지 (키보드가 뜨거나 포커스가 바뀔 때만 — 사용자가 스크롤할 때는 건드리지 않는다) */
    let ensure = false;
    const update = () => {
      raf = 0;
      const doEnsure = ensure;
      ensure = false;
      // 회전하면 기준 높이를 새로 잡는다
      if (Math.abs(vv.width - lastW) > 40) {
        tallest = vv.height;
        lastW = vv.width;
      }
      tallest = Math.max(tallest, vv.height);
      const a = document.activeElement;
      const editing = a instanceof HTMLElement && (a.matches('input[type="text"], input:not([type]), textarea') || a.isContentEditable);
      const inset = kbInset(window.innerHeight, vv.height, vv.offsetTop);
      // 주소 막대가 접히는 정도(수십 px)는 키보드로 보지 않는다
      const kbOpen = editing && (inset > 80 || vv.height < tallest * 0.75);
      root.style.setProperty('--kb', `${inset > 80 ? inset : 0}px`);
      if (kbOpen) root.setAttribute('data-kb', '');
      else root.removeAttribute('data-kb');
      if (doEnsure && kbOpen && a instanceof HTMLElement) {
        // 고정 막대는 --dock-h, 넓은 화면의 붙는(sticky) 막대는 --dock-h가 0이라 실제 높이를 잰다(키보드 위에 붙어 입력란을 가림)
        const dockEl = document.querySelector('.dock');
        const dockH = parseFloat(getComputedStyle(root).getPropertyValue('--dock-h')) || (dockEl ? dockEl.getBoundingClientRect().height : 0);
        const r = a.getBoundingClientRect();
        const visibleTop = vv.offsetTop + 8;
        const visibleBottom = vv.offsetTop + vv.height - dockH - 8;
        if (r.bottom > visibleBottom) window.scrollBy(0, r.bottom - visibleBottom);
        else if (r.top < visibleTop) window.scrollBy(0, r.top - visibleTop);
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    const scheduleEnsure = () => {
      ensure = true;
      schedule();
    };
    vv.addEventListener('resize', scheduleEnsure);
    vv.addEventListener('scroll', schedule);
    window.addEventListener('focusin', scheduleEnsure);
    window.addEventListener('focusout', schedule);
    update();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      vv.removeEventListener('resize', scheduleEnsure);
      vv.removeEventListener('scroll', schedule);
      window.removeEventListener('focusin', scheduleEnsure);
      window.removeEventListener('focusout', schedule);
      root.style.removeProperty('--kb');
      root.removeAttribute('data-kb');
    };
  }, []);
}

/** 포커스가 사라진 상태(앞서 포커스된 버튼이 사라지거나 비활성화됨)라면 이 요소로 옮긴다. 포커스를 빼앗지는 않는다. */
export function focusIfLost(el: HTMLElement | null): void {
  if (!el) return;
  const a = document.activeElement;
  if (!a || a === document.body || a === document.documentElement || !a.isConnected || (a as HTMLButtonElement).disabled) {
    el.focus({ preventScroll: true });
  }
}

/** 마운트될 때 포커스가 사라져 있으면 이 요소로 (제출 완료 상자 등) */
export function useRescueFocus<T extends HTMLElement>(): { current: T | null } {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    // 같은 틱의 대화상자 닫힘·버튼 비활성화가 끝난 뒤에 확인한다
    const id = setTimeout(() => focusIfLost(ref.current), 0);
    return () => clearTimeout(id);
  }, []);
  return ref;
}

export function usePrefersReducedMotion(): boolean {
  const [v, setV] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setV(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return v;
}
