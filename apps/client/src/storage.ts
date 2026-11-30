/**
 * 이 기기에만 남기는 값(localStorage). 사생활 보호 모드 등에서 접근이 막힐 수 있으므로 모두 try/catch 하고,
 * 막혀 있으면 이 탭 안의 메모리에만 보관한다.
 *
 * - 'wm:seat:<roomId>' = { roomId, seatId, reconnectKey, code } — 좌석으로 돌아오는 유일한 수단
 * - 'wm:cards'          = 저장한 낱말 카드(표제어·숫자만, 원문 없음)
 * - 'wm:reduceMotion'   = '1' | '0' — 움직임 줄이기 설정
 * - 'wm:rematchAsk:<roomId>:<요청 토큰>' = { s: 'pending' | 'lost', at } — 이 기기가 끝난 방 <roomId>에서 보낸 새 판 요청(create)
 *   하나의 결과를 모른다는 표시(원문·코드 없음, 토큰은 요청마다 새로 만든 무작위 값). 그 방에 이런 표시가 하나라도 있으면
 *   새로 고침한 화면과 같은 방의 다른 탭도 이 기기에 좌석이 없는 새 판을 '상대가 열었다'고 단정하지 않는다(클라이언트 N5·CN5-R).
 *   요청마다 키가 따로라서, 한 탭이 결과를 알게 되면 자기 표시만 지우고 다른 탭이 보낸 요청의 표시는 남는다(CN5-R2).
 *   한 값에 토큰 목록을 담으면 두 탭이 거의 동시에 읽고-고쳐-쓸 때 한쪽 쓰기를 잃으므로(Chromium 실험 59/60) 키를 나눴다.
 *   48시간 뒤(끝난 방 기록은 24시간 뒤 지워진다)나 그 방 좌석을 잊을 때 지운다. 토큰 없는 옛 형식 'wm:rematchAsk:<roomId>'
 *   = { s, at }도 같은 뜻으로 읽되, 어느 요청의 것인지 모르므로 결과를 알게 돼도 지우지 않는다(만료·좌석 잊기로만 지움).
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
const REMATCH_ASK_PREFIX = 'wm:rematchAsk:';
const REMATCH_ASK_TTL_MS = 48 * 60 * 60 * 1000;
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
  for (const k of rematchAskKeys(roomId)) removeItem(k);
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

/**
 * 끝난 방에서 이 기기가 보낸 새 판 요청의 결과 표시.
 * - pending: 보냈고 아직 응답이 없다(다른 탭에서 보내는 중이거나, 응답 전에 탭이 닫혔거나 화면을 떠났다)
 * - lost: 응답 전에 연결이 끊겨 결과를 잃었다. 판정 뒤에도 옛 연결의 요청이 늦게 처리될 수 있어 지우지 않는다
 */
export type RematchAsk = 'pending' | 'lost';

/** 요청 토큰 형식(ids.ts newRematchToken: base64url). 이 꼴이 아닌 키는 망가진 값으로 보고 지운다 */
const ASK_TOKEN_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** 이 방의 새 판 요청 표시 키 전부(토큰 없는 옛 형식 키 포함). 다른 방(앞부분만 같은 ID)의 키는 넣지 않는다 */
function rematchAskKeys(roomId: string): string[] {
  const legacy = REMATCH_ASK_PREFIX + roomId;
  const head = legacy + ':';
  return allKeys().filter((k) => k === legacy || k.startsWith(head));
}

/** 키 하나를 읽는다. 오래됐거나(48시간) 망가진 값(토큰 꼴이 틀린 키 포함)은 지우고 null */
function readAsk(key: string, now: number): RematchAsk | null {
  const raw = getItem(key);
  if (raw === null) return null;
  const rest = key.slice(REMATCH_ASK_PREFIX.length);
  const colon = rest.indexOf(':');
  if (colon < 0 || ASK_TOKEN_RE.test(rest.slice(colon + 1))) {
    try {
      const v = JSON.parse(raw) as unknown;
      if (isObj(v) && (v.s === 'pending' || v.s === 'lost') && isNum(v.at) && Math.abs(now - v.at) < REMATCH_ASK_TTL_MS) return v.s;
    } catch {
      // 아래에서 지운다
    }
  }
  removeItem(key);
  return null;
}

/**
 * 이 방에 결과를 모르는 새 판 요청이 있는지: 하나라도 lost면 'lost', pending만 있으면 'pending', 없으면 null.
 * 읽으면서 오래됐거나 망가진 표시는 지운다
 */
export function loadRematchAsk(roomId: string, now: number = Date.now()): RematchAsk | null {
  let out: RematchAsk | null = null;
  for (const k of rematchAskKeys(roomId)) {
    const s = readAsk(k, now);
    if (s === 'lost') out = 'lost';
    else if (s === 'pending' && out === null) out = 'pending';
  }
  return out;
}

/**
 * 새 판 요청(토큰 token)을 보내기 직전(pending)이나 그 요청의 결과를 잃었을 때(lost) 적는다. 이 요청의 표시가 이미 lost면
 * pending으로 덮지 않는다. 다른 요청의 표시는 건드리지 않는다(읽고-고쳐-쓰기가 없어 두 탭이 동시에 적어도 잃지 않는다)
 */
export function noteRematchAsk(roomId: string, s: RematchAsk, token: string, now: number = Date.now()): void {
  // 모든 방의 오래된 표시를 지운다(끝난 방 기록이 지워진 뒤까지 남지 않게)
  for (const k of allKeys()) {
    if (k.startsWith(REMATCH_ASK_PREFIX)) readAsk(k, now);
  }
  const key = `${REMATCH_ASK_PREFIX}${roomId}:${token}`;
  if (s === 'pending' && readAsk(key, now) === 'lost') return;
  setItem(key, JSON.stringify({ s, at: now }));
}

/**
 * 결과를 알게 된 요청(성공해 좌석을 저장했거나 서버가 거절함): 그 요청의 pending 표시만 지운다(lost는 늦게 처리될 수 있어 남긴다).
 * 같은 기기 다른 탭이 보낸 요청의 표시는 남는다 — 그 요청이 새 판을 만들었을 수 있다(CN5-R2)
 */
export function settleRematchAsk(roomId: string, token: string, now: number = Date.now()): void {
  const key = `${REMATCH_ASK_PREFIX}${roomId}:${token}`;
  if (readAsk(key, now) === 'pending') removeItem(key);
}

/** 다른 탭의 저장소 변경(storage 사건)이 이 방 종료 화면의 새 판 상자에 영향을 주는가: 좌석 키·이 방 표시·전체 지움 */
export function affectsRematch(key: string | null, roomId: string): boolean {
  if (key === null || key.startsWith(SEAT_PREFIX)) return true;
  const legacy = REMATCH_ASK_PREFIX + roomId;
  return key === legacy || key.startsWith(legacy + ':');
}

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
