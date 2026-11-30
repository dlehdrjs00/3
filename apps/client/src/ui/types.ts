/** 화면 컴포넌트 공통 props (팀장 고정) */
import type { CatalogView, CommandType, FutureView, GameView, PastView } from '@cage/game';
import type { CommandResult, ConnState } from '../net/roomClient.ts';

export type Send = (type: CommandType, payload?: Record<string, unknown>) => Promise<CommandResult<GameView> | null>;

export interface PastScreenProps {
  view: PastView;
  send: Send;
  conn: ConnState | undefined;
  practice: boolean;
}

export interface FutureScreenProps {
  view: FutureView;
  send: Send;
  conn: ConnState | undefined;
  practice: boolean;
}

export interface CatalogScreenProps {
  catalog: CatalogView;
  roomCode: string | null;
  onBack?: () => void;
}
