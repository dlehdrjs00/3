/**
 * 보류 요청 기록(좌석 복구 계약 v2 R6·R7, ARCHITECTURE 10장) — create/join을 **보내기 전에** 이 기기 저장소에 적고,
 * 결과가 확정되면(좌석을 저장했거나 서버가 실행하지 않았다고 답함) 지운다. 응답을 잃어도 이 기록의 요청 키로
 * 같은 요청을 다시 보내거나(화면이 기다리는 동안) recover로 확인만 해서(화면이 사라진 뒤) 처음 배정된 좌석을 되찾는다.
 *
 * 'wm:req:<기록 ID>' = { key, kind, gameId, params, purpose, at, owner, touchedAt, released? }
 *  - key: 요청 키 원문(비밀, 32바이트 base64url 43자). 서버는 해시만 둔다. 화면·로그에 내지 않는다.
 *  - params: create는 options(cardId·dictVersion·rematchOf뿐, 원문 없음), join은 정규화한 초대 코드. **채팅 원문은 없다.**
 *  - purpose: 'create'(홈 방 만들기) | 'rematch:<끝난 방 ID>'(새 판) | 'join:<코드>'(코드 입장)
 *  - owner: 이 기록을 적은 탭(페이지 한 번 열림)의 ID. touchedAt: 주인 탭이 기다리는 동안 TOUCH_EVERY_MS마다 갱신.
 *  - released: 주인 탭이 더는 기다리지 않음(화면을 떠남·응답 없이 실패·페이지를 닫음).
 *
 * 기록 이름을 요청마다 따로 두는 이유: 같은 목적의 기록 하나를 여러 탭이 읽고-고쳐-쓰면 한쪽 쓰기를 잃는다(6단계 CN5-R2 실험).
 * 기기 공유 키(R7): 'rematch:<방>'·'join:<코드>'는 같은 목적의 기록이 이미 있으면 그 **키**를 다시 쓴다(기록은 탭마다 따로).
 * 그래서 같은 기기 두 탭이 같은 끝난 방에서 새 판을 누르거나 같은 코드로 들어가도 서버에는 같은 키가 가서 좌석이 하나다.
 * 다만 탭 사이 저장소 전파는 비동기라(Chromium은 렌더러마다 사본) 거의 동시에 열면 서로의 기록을 못 보고 키가 둘이 될 수 있다.
 * 탭 사이 잠금(Web Locks, openSharedRecord)이 있으면 기록 열기를 차례로 해 이 일을 줄이고, 그래도 키가 둘이 되면 진 탭이
 * 새 판 REMATCH_EXISTS(ended.ts)·입장 ROOM_FULL(room.ts, seatreq findSameDeviceJoinSeat) 뒤 이 기기의 남은 기록·좌석을 확인해 같은 좌석으로 간다.
 * 'create'(홈 방 만들기)는 공유하지 않는다: 두 탭이 각각 누르면 방이 둘인 것이 맞다(같은 탭 연타는 같은 기록).
 *
 * 보관: PENDING_REQUEST_TTL_MS(24시간)를 넘긴 기록(미래 시각 포함, 기기 시계가 크게 바뀐 경우)은 지우지 않고 '확인만'(stale)으로 본다.
 * 다시 보내거나 공유 키로 다시 쓰지 않고(서버 묘비가 이미 사라졌을 수 있다) recover로만 확인한다. recover는 실행하지 않으므로
 * 언제 보내도 안전하고, 기록을 말없이 지워 '상대가 새 판을 열었어요'로 잘못 판단해 상대 몫 좌석을 차지하는 일(8.2-1)이 생기지 않는다.
 * STALE_RECORD_DROP_MS(7일)를 넘긴 기록만 지운다(그때는 끝난 방·새 판 방이 모두 지워져 그 판단을 할 화면이 없다).
 * 서버는 지운 방의 요청을 24시간 묘비로 두고 방 최소 수명(6시간)이 있으므로, 다시 보내는 기록(24시간 안)은 지워진 방을 되살리지 않는다(R5).
 * 저장소를 못 쓰는 브라우저에서는 storage.ts가 이 탭 메모리에만 둔다(화면이 storageAvailable()로 안내).
 */
import { PENDING_REQUEST_TTL_MS, REQUEST_KEY_RE } from '../../../packages/room-core/src/contracts.ts';
import { newRecordId, newRequestKey, newTabId } from './ids.ts';
import { store } from './storage.ts';

export type RequestKind = 'create' | 'join';

export interface PendingRecord {
  /** 기록 ID(저장 이름 'wm:req:<id>'). 비밀이 아니다 */
  id: string;
  /** 요청 키 원문(비밀, R1) */
  key: string;
  kind: RequestKind;
  gameId: string;
  /** create: options, join: 정규화한 초대 코드 */
  params: unknown;
  /** 'create' | 'rematch:<끝난 방 ID>' | 'join:<코드>' */
  purpose: string;
  /** 처음 적은 시각 */
  at: number;
  /** 적은 탭 */
  owner: string;
  /** 주인 탭이 마지막으로 '아직 기다림'을 적은 시각 */
  touchedAt: number;
  /** 주인 탭이 더는 기다리지 않음 */
  released?: boolean;
  /**
   * 읽을 때 붙이는 표시(저장하지 않음): PENDING_REQUEST_TTL_MS를 넘겼다(미래 시각 포함). 다시 보내지 않고 recover로 확인만 한다.
   * 주인 탭이 기다리는 것으로 보지 않는다(isLive false).
   */
  stale?: boolean;
}

export interface RecordSpec {
  kind: RequestKind;
  gameId: string;
  params: unknown;
  purpose: string;
}

/** 보류 기록 저장 이름 앞부분(다른 모듈은 storage 사건 거르기에만 쓴다) */
export const REC_PREFIX = 'wm:req:';
const RECORD_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
/** 이 시간을 넘긴 기록은 지운다(확인만 하는 기록이라도). 끝난 방·새 판 방이 모두 지워진 뒤라 판단에 쓰일 일이 없다 */
export const STALE_RECORD_DROP_MS = 7 * 24 * 60 * 60 * 1000;
/** 주인 탭이 기다리는 동안 touchedAt을 갱신하는 간격 */
export const TOUCH_EVERY_MS = 5_000;
/** 이만큼 갱신이 없으면 주인 탭이 기다리지 않는 것으로 본다(백그라운드 탭의 타이머 지연을 감안해 넉넉히) */
export const ORPHAN_AFTER_MS = 20_000;
/** 이 탭의 ID(페이지를 새로 열면 새 ID) */
export const TAB_ID = newTabId();

export const CREATE_PURPOSE = 'create';
export function rematchPurpose(roomId: string): string {
  return `rematch:${roomId}`;
}
export function joinPurpose(code: string): string {
  return `join:${code}`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 키를 정렬한 JSON(같은 내용 판정용, 서버 지문 R2와 같은 정렬) */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  if (isObj(v)) {
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

function parseRecord(id: string, raw: string): PendingRecord | null {
  if (!RECORD_ID_RE.test(id)) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(v)) return null;
  if (typeof v.key !== 'string' || !REQUEST_KEY_RE.test(v.key)) return null;
  if (v.kind !== 'create' && v.kind !== 'join') return null;
  if (typeof v.gameId !== 'string' || typeof v.purpose !== 'string' || typeof v.owner !== 'string') return null;
  if (!isNum(v.at) || !isNum(v.touchedAt)) return null;
  if (v.kind === 'join' && typeof v.params !== 'string') return null;
  if (v.kind === 'create' && !isObj(v.params)) return null;
  return {
    id,
    key: v.key,
    kind: v.kind,
    gameId: v.gameId,
    params: v.params,
    purpose: v.purpose,
    at: v.at,
    owner: v.owner,
    touchedAt: v.touchedAt,
    ...(v.released === true ? { released: true } : {}),
  };
}

function writeRecord(r: PendingRecord): void {
  const { id, stale: _stale, ...rest } = r;
  store.set(REC_PREFIX + id, JSON.stringify(rest));
}

/**
 * 이 기기의 보류 기록 전부(오래된 순). 망가진 기록과 STALE_RECORD_DROP_MS가 지난 기록은 지운다.
 * PENDING_REQUEST_TTL_MS가 지난 기록(미래 시각 포함)은 stale로 표시해 돌려준다(확인만, 다시 보내지 않음).
 */
export function listRecords(now: number = Date.now()): PendingRecord[] {
  const out: PendingRecord[] = [];
  for (const k of store.keys()) {
    if (!k.startsWith(REC_PREFIX)) continue;
    const raw = store.get(k);
    const r = raw === null ? null : parseRecord(k.slice(REC_PREFIX.length), raw);
    const age = r ? Math.abs(now - r.at) : 0;
    if (!r || age > STALE_RECORD_DROP_MS) {
      store.remove(k);
      if (r) waiting.delete(r.id);
      continue;
    }
    // 미래 시각(시계가 크게 바뀜)도 오래된 것과 같이 본다
    out.push(age > PENDING_REQUEST_TTL_MS ? { ...r, stale: true } : r);
  }
  return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function loadRecord(id: string, now: number = Date.now()): PendingRecord | null {
  return listRecords(now).find((r) => r.id === id) ?? null;
}

/** 이 목적의 기록들 */
export function recordsFor(purpose: string, now: number = Date.now()): PendingRecord[] {
  return listRecords(now).filter((r) => r.purpose === purpose);
}

/** 이 끝난 방에서 이 기기가 보낸 새 판 요청 가운데 아직 확인되지 않은 것 */
export function unconfirmedRematch(roomId: string, now: number = Date.now()): PendingRecord[] {
  return recordsFor(rematchPurpose(roomId), now);
}

/**
 * 보내기 전에 기록을 연다(R6). 다시 보내는 경우(같은 탭 연타·[다시 시도])는 같은 기록·같은 키를 돌려준다.
 * - reuse: 이 화면이 앞서 연 기록. 아직 남아 있고 내용이 같으면 그 기록을 이 탭 것으로 다시 잡는다.
 * - shared(R7, 'rematch:*'·'join:*'): 같은 목적·같은 내용의 기록이 있으면 그 키를 쓴다.
 *   이 탭이 적은 기록이면 그 기록을, 다른 탭 기록이면 같은 키로 이 탭 기록을 따로 적는다(읽고-고쳐-쓰기 없음).
 * - 그 밖: 새 요청 키.
 */
export function openRecord(spec: RecordSpec, opts: { shared?: boolean; reuse?: PendingRecord | null } = {}, now: number = Date.now()): PendingRecord {
  // 확인만 하는(stale) 기록의 키는 다시 보내지 않는다: 같은 탭 재사용·기기 공유 키 후보에서 뺀다
  const all = listRecords(now).filter((r) => !r.stale);
  const same = (r: PendingRecord): boolean =>
    r.kind === spec.kind && r.gameId === spec.gameId && r.purpose === spec.purpose && stableJson(r.params) === stableJson(spec.params);
  const mine = (r: PendingRecord): PendingRecord => {
    const next: PendingRecord = { ...r, owner: TAB_ID, touchedAt: now };
    delete next.released;
    writeRecord(next);
    return next;
  };
  const reuse = opts.reuse;
  if (reuse) {
    const prev = all.find((r) => r.id === reuse.id && r.key === reuse.key);
    if (prev && same(prev)) return mine(prev);
  }
  if (opts.shared) {
    const peers = all.filter(same);
    const own = peers.find((r) => r.owner === TAB_ID);
    if (own) return mine(own);
    if (peers.length > 0) {
      const rec: PendingRecord = { id: newRecordId(), key: peers[0].key, ...spec, at: now, owner: TAB_ID, touchedAt: now };
      writeRecord(rec);
      return rec;
    }
  }
  const rec: PendingRecord = { id: newRecordId(), key: newRequestKey(), ...spec, at: now, owner: TAB_ID, touchedAt: now };
  writeRecord(rec);
  return rec;
}

/** 탭 사이 잠금(Web Locks API)의 쓰는 만큼. 보안 컨텍스트(HTTPS·localhost)의 Chrome 69+·Safari 15.4+에 있다 */
interface TabLocks {
  request(name: string, options: { signal?: AbortSignal }, cb: () => unknown): Promise<unknown>;
}

/** 탭 사이 잠금을 기다리는 최대 시간. 넘으면 잠금 없이 연다(얼어붙은 탭이 잠금을 받아 놓고 못 푸는 경우 대비) */
export const LOCK_WAIT_MS = 1000;

/** 이 브라우저의 탭 사이 잠금. 없으면(비보안 컨텍스트 LAN 주소·옛 브라우저·시험 환경) null */
export function tabLocks(): TabLocks | null {
  try {
    const l = (globalThis as { navigator?: { locks?: TabLocks } }).navigator?.locks;
    return l && typeof l.request === 'function' ? l : null;
  } catch {
    return null;
  }
}

/**
 * 기기 공유 기록(shared)을 같은 목적의 기록을 여는 다른 탭과 차례로 연다(Web Locks 'wm:req:<목적>', R7).
 * 잠금은 기록을 읽고 쓰는 동안만 잡는다(응답을 기다리는 동안 잡지 않는다). 잠금을 쓸 수 없거나 LOCK_WAIT_MS 안에 못 받으면 openRecord와 같다.
 * 탭 사이 저장소 전파는 잠금과 별개로 비동기라 이것만으로 키 하나를 보장하지는 못한다: 키가 둘이 되면 진 탭은
 * 새 판 REMATCH_EXISTS·입장 ROOM_FULL 뒤 이 기기의 남은 기록·좌석을 확인해 같은 좌석으로 간다(ended.ts·room.ts).
 */
export async function openSharedRecord(locks: TabLocks, spec: RecordSpec, opts: { reuse?: PendingRecord | null } = {}): Promise<PendingRecord> {
  let rec: PendingRecord | null = null;
  const give = new AbortController();
  const timer = setTimeout(() => give.abort(), LOCK_WAIT_MS);
  try {
    await locks.request(REC_PREFIX + spec.purpose, { signal: give.signal }, () => {
      rec = openRecord(spec, { shared: true, reuse: opts.reuse }, Date.now());
    });
  } catch {
    // 잠금 실패(보안 오류·기다림 초과): 잠금 없이
  } finally {
    clearTimeout(timer);
  }
  return rec ?? openRecord(spec, { shared: true, reuse: opts.reuse }, Date.now());
}

export function deleteRecord(id: string): void {
  waiting.delete(id);
  store.remove(REC_PREFIX + id);
}

/** 이 키의 결과가 확정됨: 이 키를 쓰는 기록(다른 탭 기록 포함)을 모두 지운다. 지운 개수 */
export function deleteKey(key: string, now: number = Date.now()): number {
  let n = 0;
  for (const r of listRecords(now)) {
    if (r.key !== key) continue;
    deleteRecord(r.id);
    n += 1;
  }
  return n;
}

// ---------------------------------------------------------------- 이 탭이 기다리는 기록(주인 표시)

/** 이 탭에서 응답을 기다리는(자동으로 다시 보낼) 기록 ID */
const waiting = new Set<string>();
let touchTimer = 0;

function patch(id: string, f: (r: PendingRecord) => PendingRecord): void {
  const raw = store.get(REC_PREFIX + id);
  const r = raw === null ? null : parseRecord(id, raw);
  if (r) writeRecord(f(r));
}

function touchAll(): void {
  const now = Date.now();
  for (const id of [...waiting]) {
    const raw = store.get(REC_PREFIX + id);
    if (raw === null) {
      // 다른 탭이 결과를 확정해 지웠다
      waiting.delete(id);
      continue;
    }
    patch(id, (r) => {
      const next: PendingRecord = { ...r, owner: TAB_ID, touchedAt: now };
      delete next.released;
      return next;
    });
  }
  if (waiting.size === 0) stopTouching();
}

function stopTouching(): void {
  if (touchTimer) window.clearInterval(touchTimer);
  touchTimer = 0;
}

/** 이 탭이 이 기록의 응답을 기다리기 시작한다(주기적으로 touchedAt 갱신) */
export function beginWaiting(id: string): void {
  waiting.add(id);
  touchAll();
  if (!touchTimer && waiting.size > 0) touchTimer = window.setInterval(touchAll, TOUCH_EVERY_MS);
}

/** 이 탭이 더는 기다리지 않는다. 기록이 남아 있으면 released로 표시해 다른 화면이 곧바로 확인할 수 있게 한다 */
export function endWaiting(id: string): void {
  waiting.delete(id);
  if (waiting.size === 0) stopTouching();
  patch(id, (r) => ({ ...r, released: true }));
}

export function isWaitingHere(id: string): boolean {
  return waiting.has(id);
}

/** 이 기록의 주인 탭이 아직 기다리는가(이 탭이면 waiting, 다른 탭이면 released가 아니고 최근에 갱신) */
export function isLive(r: PendingRecord, now: number = Date.now()): boolean {
  if (r.stale) return false;
  if (waiting.has(r.id)) return true;
  if (r.owner === TAB_ID) return false;
  return !r.released && now - r.touchedAt <= ORPHAN_AFTER_MS && r.touchedAt - now <= ORPHAN_AFTER_MS;
}

export interface KeyGroup {
  key: string;
  records: PendingRecord[];
  /** 이 키를 기다리는 탭이 있다(이 탭 또는 최근에 갱신한 다른 탭) */
  live: boolean;
  /** 이 탭이 이 키를 기다린다 */
  waitingHere: boolean;
}

/** 기록을 요청 키별로 묶는다(같은 키를 여러 탭이 쓸 수 있다, R7). 오래된 키부터 */
export function groupByKey(records: PendingRecord[], now: number = Date.now()): KeyGroup[] {
  const map = new Map<string, KeyGroup>();
  for (const r of records) {
    let g = map.get(r.key);
    if (!g) {
      g = { key: r.key, records: [], live: false, waitingHere: false };
      map.set(r.key, g);
    }
    g.records.push(r);
    if (isLive(r, now)) g.live = true;
    if (waiting.has(r.id)) g.waitingHere = true;
  }
  return [...map.values()];
}

// 페이지를 닫거나 새로 고치면(pagehide) 이 탭이 기다리던 기록을 released로 표시한다: 다음 화면이 20초를 기다리지 않고 곧바로 확인한다.
// 뒤로 가기 캐시에서 돌아오면(pageshow persisted) 다시 주인 표시를 갱신한다
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pagehide', () => {
    for (const id of waiting) patch(id, (r) => ({ ...r, released: true }));
  });
  window.addEventListener('pageshow', (e: Event) => {
    if ((e as PageTransitionEvent).persisted) touchAll();
  });
}

/**
 * 종료 화면 새 판 상자(R6): 새 판 코드가 없으면 [새 판 열기](open). 있으면 이 기기에 그 좌석이 있을 때 mine('새 판을 열었어요'),
 * 이 기기에 확인되지 않은 새 판 요청 기록이 남아 있으면 checking('새 판을 확인하고 있어요', 코드 입장 [들어가기] 없음),
 * 둘 다 아니면 theirs('상대가 새 판을 열었어요', 코드 입장).
 */
export type RematchBoxKind = 'open' | 'mine' | 'checking' | 'theirs';
export function rematchBoxKind(code: string | null, haveSeat: boolean, unconfirmed: number): RematchBoxKind {
  if (!code) return 'open';
  if (haveSeat) return 'mine';
  return unconfirmed > 0 ? 'checking' : 'theirs';
}
