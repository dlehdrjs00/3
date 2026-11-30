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
