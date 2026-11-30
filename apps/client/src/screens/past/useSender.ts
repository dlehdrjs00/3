/**
 * 명령 전송 도우미 — 같은 버튼을 연달아 눌러 기능을 두 번 낭비하지 않도록, 응답이 올 때까지 다음 전송을 막는다.
 * 연결이 끊겨 영수증이 늦어도 화면이 영영 잠기지 않게 몇 초 뒤 풀어 준다(재전송은 방 클라이언트가 맡는다).
 */
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { ActionView } from '@cage/game';
import type { Send } from '../../ui/types.ts';

export const SEND_LOCK_MS = 4000;

export function actionKey(a: Pick<ActionView, 'type' | 'payload'>): string {
  if (a.type === 'move') return `move:${String(a.payload.to)}`;
  return `${a.type}:${JSON.stringify(a.payload ?? {})}`;
}

export function useSender(send: Send) {
  const [pending, setPending] = useState<string | null>(null);
  const lock = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const release = useCallback(() => {
    lock.current = null;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (alive.current) setPending(null);
  }, []);

  const run = useCallback(
    async (a: Pick<ActionView, 'type' | 'payload'>) => {
      if (lock.current) return;
      const key = actionKey(a);
      lock.current = key;
      setPending(key);
      timer.current = setTimeout(release, SEND_LOCK_MS);
      try {
        await send(a.type, a.payload ?? {});
      } finally {
        if (lock.current === key) release();
      }
    },
    [send, release],
  );

  return { run, pending };
}
