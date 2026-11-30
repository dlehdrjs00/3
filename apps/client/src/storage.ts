/**
 * 이 기기에만 남기는 값(localStorage). 사생활 보호 모드 등에서 접근이 막힐 수 있으므로 모두 try/catch 하고,
 * 막혀 있으면 이 탭 안의 메모리에만 보관한다.
 *
 * - 'wm:seat:<roomId>' = { roomId, seatId, reconnectKey, code } — 좌석으로 돌아오는 유일한 수단
 * - 'wm:cards'          = 저장한 낱말 카드(표제어·숫자만, 원문 없음)
 * - 'wm:reduceMotion'   = '1' | '0' — 움직임 줄이기 설정
 */

export interface StoredSeat {
  roomId: string;
  seatId: string;
  reconnectKey: string;
  code: string;
}

export interface SavedCardLine {
  headword: string;
  sentAtoB: number;
  sentBtoA: number;
  returned: number;
  oneWay: boolean;
  final: { A: number; B: number };
}

export interface SavedCard {
  savedAt: number;
  endedAt: number;
  dictVersion: string;
  roleNames: { A: string; B: string };
  messageCount: { A: number; B: number };
  totalMoved: { AtoB: number; BtoA: number };
  lines: SavedCardLine[];
}

const SEAT_PREFIX = 'wm:seat:';
const CARDS_KEY = 'wm:cards';
const MOTION_KEY = 'wm:reduceMotion';
const MAX_CARDS = 50;

const memory = new Map<string, string>();

function getItem(key: string): string | null {
  try {
    const v = window.localStorage.getItem(key);
    if (v !== null) return v;
  } catch {
    // 막힘: 메모리 사용
  }
  return memory.has(key) ? (memory.get(key) as string) : null;
}

function setItem(key: string, value: string): void {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 막힘: 메모리에만 남는다
  }
}

function removeItem(key: string): void {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 무시
  }
}

function allKeys(): string[] {
  const keys = new Set<string>(memory.keys());
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k) keys.add(k);
    }
  } catch {
    // 무시
  }
  return [...keys];
}

function isStoredSeat(v: unknown): v is StoredSeat {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.roomId === 'string' && typeof o.seatId === 'string' && typeof o.reconnectKey === 'string' && typeof o.code === 'string';
}

export function loadSeat(roomId: string): StoredSeat | null {
  const raw = getItem(SEAT_PREFIX + roomId);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    return isStoredSeat(v) && v.roomId === roomId ? v : null;
  } catch {
    return null;
  }
}

export function saveSeat(seat: StoredSeat): void {
  setItem(SEAT_PREFIX + seat.roomId, JSON.stringify({ roomId: seat.roomId, seatId: seat.seatId, reconnectKey: seat.reconnectKey, code: seat.code }));
}

export function forgetSeat(roomId: string): void {
  removeItem(SEAT_PREFIX + roomId);
}

export function allSeats(): StoredSeat[] {
  const out: StoredSeat[] = [];
  for (const k of allKeys()) {
    if (!k.startsWith(SEAT_PREFIX)) continue;
    const s = loadSeat(k.slice(SEAT_PREFIX.length));
    if (s) out.push(s);
  }
  return out;
}

export function findSeatByCode(code: string): StoredSeat | null {
  const c = code.toUpperCase();
  return allSeats().find((s) => s.code.toUpperCase() === c) ?? null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function isCardLine(v: unknown): v is SavedCardLine {
  if (!isObj(v)) return false;
  return (
    typeof v.headword === 'string' &&
    isNum(v.sentAtoB) &&
    isNum(v.sentBtoA) &&
    isNum(v.returned) &&
    typeof v.oneWay === 'boolean' &&
    isObj(v.final) &&
    isNum(v.final.A) &&
    isNum(v.final.B)
  );
}

/** 저장된 카드 하나를 줄 단위까지 검사한다. 틀린 줄이 하나라도 있으면 그 카드를 버린다(C12: 망가진 값이 홈을 막지 않게) */
function isSavedCard(v: unknown): v is SavedCard {
  if (!isObj(v)) return false;
  return (
    isNum(v.savedAt) &&
    isNum(v.endedAt) &&
    typeof v.dictVersion === 'string' &&
    isObj(v.roleNames) &&
    typeof v.roleNames.A === 'string' &&
    typeof v.roleNames.B === 'string' &&
    isObj(v.messageCount) &&
    isNum(v.messageCount.A) &&
    isNum(v.messageCount.B) &&
    isObj(v.totalMoved) &&
    isNum(v.totalMoved.AtoB) &&
    isNum(v.totalMoved.BtoA) &&
    Array.isArray(v.lines) &&
    v.lines.every(isCardLine)
  );
}

export function loadCards(): SavedCard[] {
  const raw = getItem(CARDS_KEY);
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter(isSavedCard) : [];
  } catch {
    return [];
  }
}

export function saveCard(card: SavedCard): number {
  const cards = loadCards();
  // 같은 판(끝난 시각·배역 같음)을 두 번 저장하면 하나로 둔다
  const rest = cards.filter((c) => !(c.endedAt === card.endedAt && c.dictVersion === card.dictVersion));
  rest.unshift(card);
  const kept = rest.slice(0, MAX_CARDS);
  setItem(CARDS_KEY, JSON.stringify(kept));
  return kept.length;
}

export function clearCards(): void {
  removeItem(CARDS_KEY);
}

export function loadReduceMotion(): boolean {
  return getItem(MOTION_KEY) === '1';
}

export function saveReduceMotion(on: boolean): void {
  setItem(MOTION_KEY, on ? '1' : '0');
}
