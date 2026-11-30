/**
 * 화면이 쓰는 클라이언트 인터페이스와 공통 상태.
 * 실제 서버용(LiveClient, net.ts)과 개발용 픽스처(FixtureClient)가 같은 모양을 구현한다.
 */
import type { CommandMap, CommandType, GameView } from '@de/devils-edit/client-safe';
import type { Draft } from './lib/composer';
import type { CommandOutcome } from './lib/netlogic';
import type { SavedSession } from './lib/session';
import { createStore, type Store } from './lib/store';

export type ConnState = 'idle' | 'connecting' | 'online' | 'reconnecting' | 'replaced';
export type ToastKind = 'info' | 'error' | 'ok';

export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}

export interface ClientState {
  mode: 'live' | 'fixture';
  conn: ConnState;
  /** 방에 들어가 있는 세션 */
  session: SavedSession | null;
  /** 홈 화면의 '이어서 하기' 후보 */
  savedSession: SavedSession | null;
  view: GameView | null;
  version: number;
  toasts: Toast[];
  /** 화면 낭독기 알림 (aria-live) */
  announcement: { id: number; text: string };
  /** 'replaced' 등 연결 안내 */
  notice: string | null;
  /** 입장·복귀 요청 진행 중 */
  busy: boolean;
  /** 픽스처 전용: 작성기 초안 미리 채우기 */
  fixtureDraft: Draft | null;
}

export interface CommandOptions {
  /** stale 영수증을 받았을 때 최신 뷰에서 이 의도가 여전히 유효한지 */
  isStillValid?: (view: GameView) => boolean;
}

export interface GameClient {
  readonly mode: 'live' | 'fixture';
  readonly store: Store<ClientState>;
  /** 서버 시계 기준 현재 시각(ms) */
  serverNow(): number;
  create(nickname: string): Promise<boolean>;
  join(roomCode: string, nickname: string): Promise<boolean>;
  /** 저장된 세션으로 복귀 */
  resumeSaved(): Promise<boolean>;
  /** 저장된 세션 지우기 */
  forgetSession(): void;
  /** 방 화면을 떠나 홈으로 (세션은 남겨 둔다) */
  leaveRoom(): void;
  command<T extends CommandType>(type: T, payload: CommandMap[T], opts?: CommandOptions): Promise<CommandOutcome>;
  requestExport(): Promise<unknown>;
  toast(text: string, kind?: ToastKind): void;
  dismissToast(id: number): void;
  announce(text: string): void;
}

export function initialState(mode: 'live' | 'fixture'): ClientState {
  return {
    mode,
    conn: 'idle',
    session: null,
    savedSession: null,
    view: null,
    version: 0,
    toasts: [],
    announcement: { id: 0, text: '' },
    notice: null,
    busy: false,
    fixtureDraft: null,
  };
}

let toastSeq = 0;

/** 토스트·알림 공통 구현 */
export abstract class BaseClient {
  readonly store: Store<ClientState>;
  private timers = new Map<number, ReturnType<typeof setTimeout>>();

  protected constructor(readonly mode: 'live' | 'fixture') {
    this.store = createStore(initialState(mode));
  }

  toast(text: string, kind: ToastKind = 'info'): void {
    const id = ++toastSeq;
    this.store.set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
    const ms = kind === 'error' ? 7000 : 4500;
    this.timers.set(
      id,
      setTimeout(() => this.dismissToast(id), ms),
    );
  }

  dismissToast(id: number): void {
    const t = this.timers.get(id);
    if (t) clearTimeout(t);
    this.timers.delete(id);
    this.store.set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
  }

  announce(text: string): void {
    this.store.set((s) => ({ announcement: { id: s.announcement.id + 1, text } }));
  }
}

let current: GameClient | null = null;

export function setClient(c: GameClient): void {
  current = c;
}

export function getClient(): GameClient {
  if (!current) throw new Error('client not initialised');
  return current;
}
