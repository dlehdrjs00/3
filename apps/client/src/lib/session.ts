/** 재접속 세션 저장 (localStorage 'de:session'). 저장소 접근은 모두 try/catch — 사생활 보호 모드 등에서 실패해도 게임은 돈다. */
export interface SavedSession {
  gameId: string;
  roomId: string;
  seatId: string;
  reconnectKey: string;
  roomCode: string;
}

export const SESSION_KEY = 'de:session';
export const NICKNAME_KEY = 'de:nickname';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function isSession(x: unknown): x is SavedSession {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return ['gameId', 'roomId', 'seatId', 'reconnectKey', 'roomCode'].every((k) => typeof o[k] === 'string' && (o[k] as string).length > 0);
}

export function loadSession(storage: KeyValueStorage | null = defaultStorage()): SavedSession | null {
  try {
    const raw = storage?.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isSession(parsed)) return null;
    const { gameId, roomId, seatId, reconnectKey, roomCode } = parsed;
    return { gameId, roomId, seatId, reconnectKey, roomCode };
  } catch {
    return null;
  }
}

export function saveSession(s: SavedSession, storage: KeyValueStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    /* 저장 실패는 무시 (재접속만 불가) */
  }
}

export function clearSession(storage: KeyValueStorage | null = defaultStorage()): void {
  try {
    storage?.removeItem(SESSION_KEY);
  } catch {
    /* 무시 */
  }
}

export function loadNickname(storage: KeyValueStorage | null = defaultStorage()): string {
  try {
    return storage?.getItem(NICKNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveNickname(n: string, storage: KeyValueStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(NICKNAME_KEY, n);
  } catch {
    /* 무시 */
  }
}
