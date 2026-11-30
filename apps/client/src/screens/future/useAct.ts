/**
 * 명령 전송 도우미 — 한 번에 하나만 보내 중복 전송을 막고, 진행 중인 버튼을 표시한다.
 * [담당: 미래·도록 UI 작업자]
 */
import { useRef, useState } from 'preact/hooks';
import type { CommandType, GameView } from '@cage/game';
import type { CommandResult } from '../../net/roomClient.ts';
import type { Send } from '../../ui/types.ts';

export interface Act {
  /** 진행 중인 버튼 키(없으면 null) */
  busy: string | null;
  run: (key: string, type: CommandType, payload?: Record<string, unknown>) => Promise<CommandResult<GameView> | null>;
}

export function committed(res: CommandResult<GameView> | null): boolean {
  return !!res && res.receipt.status === 'committed';
}

export function useAct(send: Send): Act {
  const [busy, setBusy] = useState<string | null>(null);
  const inFlight = useRef(false);
  const run: Act['run'] = async (key, type, payload = {}) => {
    if (inFlight.current) return null;
    inFlight.current = true;
    setBusy(key);
    try {
      return await send(type, payload);
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };
  return { busy, run };
}
