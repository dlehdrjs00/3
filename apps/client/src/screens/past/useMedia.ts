/**
 * 미디어 쿼리 구독 — 좁은 화면과 넓은 화면에서 DOM 순서 자체를 바꿔(초점 순서 = 보이는 순서) 배치하려고 쓴다.
 */
import { useEffect, useState } from 'preact/hooks';

export const WIDE_QUERY = '(min-width: 768px)';

export function useMedia(query: string, fallback = false): boolean {
  const get = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback);
  const [match, setMatch] = useState<boolean>(get);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', on);
      return () => mq.removeEventListener('change', on);
    }
    mq.addListener(on);
    return () => mq.removeListener(on);
  }, [query]);
  return match;
}
