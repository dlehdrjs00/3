/**
 * 네트워크 클라이언트의 순수 판단 로직 (테스트 대상).
 *  - 재연결 지수 백오프
 *  - commandId 생성
 *  - 영수증 처리 결정 (accepted/rejected/stale/duplicate)
 */
import { ERROR_MESSAGES } from '@de/devils-edit/client-safe';
import type { CommandReceipt } from '@de/room-core/contract';

export const BACKOFF_BASE_MS = 500;
export const BACKOFF_MAX_MS = 8_000;
export const COMMAND_TIMEOUT_MS = 8_000;
export const PING_INTERVAL_MS = 5_000;
export const REQUEST_TIMEOUT_MS = 8_000;
/**
 * 보낸 ping에 이만큼 아무 응답(서버 메시지)이 없으면 연결이 죽었다고 본다.
 * 반쯤 열린(좀비) 소켓 — 화면 잠금·앱 전환 뒤 복귀, 와이파이↔LTE 전환 — 은 close 이벤트가 오지 않아
 * '연결됨'으로 남은 채 아무것도 받지 못한다. 화면 복귀·온라인 전환 때와 주기 ping 때 이 시간으로 확인한다.
 */
export const LIVENESS_TIMEOUT_MS = 3_500;

/** attempt 0 → 0.5초, 1 → 1초, 2 → 2초 … 최대 8초 */
export function backoffDelay(attempt: number, base = BACKOFF_BASE_MS, max = BACKOFF_MAX_MS): number {
  const a = Math.max(0, Math.floor(attempt));
  return Math.min(max, base * 2 ** Math.min(a, 30));
}

interface CryptoLike {
  randomUUID?: () => string;
  getRandomValues?: <T extends ArrayBufferView | null>(array: T) => T;
}

const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/**
 * commandId: crypto.randomUUID가 있으면 사용(보안 컨텍스트 전용), 없으면 getRandomValues/Math.random 대체.
 * 결과는 항상 1~64자 [A-Za-z0-9_-].
 */
export function makeCommandId(c: CryptoLike | undefined = (globalThis as { crypto?: CryptoLike }).crypto): string {
  try {
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  } catch {
    /* 비보안 컨텍스트 등 */
  }
  const n = 22;
  let bytes: Uint8Array | null = null;
  try {
    if (c && typeof c.getRandomValues === 'function') bytes = c.getRandomValues(new Uint8Array(n));
  } catch {
    bytes = null;
  }
  let s = 'c-' + Date.now().toString(36) + '-';
  for (let i = 0; i < n; i++) {
    const r = bytes ? bytes[i]! : Math.floor(Math.random() * 256);
    s += ID_ALPHABET[r % ID_ALPHABET.length];
  }
  return s.slice(0, 64);
}

/**
 * stale 재시도 최대 횟수. 서버는 버전 검사를 엄격히 하므로(다른 좌석의 커밋도 버전을 올림)
 * 배심원 여러 명이 동시에 투표하면 한 번에 한 명씩만 통과한다. 의도가 유효한 동안 지터를 두고 몇 번 더 시도한다.
 */
export const MAX_STALE_RETRIES = 4;

/** n번째(1부터) 재시도 전 대기(ms): 30~150ms × n 의 무작위 지터 */
export function staleRetryDelay(n: number, rand: () => number = Math.random): number {
  return Math.round((30 + rand() * 120) * Math.max(1, n));
}

export interface PendingLike<V> {
  /** 지금까지 한 stale 재시도 횟수 */
  retries: number;
  /** 호출자가 준 "의도가 여전히 유효한가" 판단 */
  isStillValid?: (view: V) => boolean;
}

export type CommandOutcome = 'accepted' | 'rejected' | 'stale' | 'dropped' | 'fixture';

export type ReceiptAction =
  /** 대기 중인 명령이 아님(이미 처리했거나 모르는 id) → 무시 */
  | { kind: 'ignore' }
  /** 명령 종료 */
  | { kind: 'resolve'; outcome: Exclude<CommandOutcome, 'dropped' | 'fixture'>; toast: string | null }
  /** 최신 뷰 반영 후 새 commandId로 재시도 (최대 MAX_STALE_RETRIES회) */
  | { kind: 'retry' };

export const STALE_GIVE_UP_MESSAGE = '그사이 상황이 바뀌어서 요청을 보내지 않았어요. 화면을 확인하고 다시 해 주세요.';

/** stale 영수증을 받았을 때 재시도할지: 재시도 횟수가 남았고, 최신 뷰에서 의도가 여전히 유효할 때만 */
export function shouldRetryStale<V>(p: PendingLike<V>, latestView: V | null | undefined): boolean {
  if (p.retries >= MAX_STALE_RETRIES || !p.isStillValid || latestView == null) return false;
  try {
    return p.isStillValid(latestView) === true;
  } catch {
    return false;
  }
}

export function rejectionMessage(code: string | undefined, message: string | undefined): string {
  if (message && message.trim()) return message;
  const m = code ? (ERROR_MESSAGES as Record<string, string>)[code] : undefined;
  return m ?? '요청이 거절되었어요.';
}

/**
 * 영수증 처리 결정. latestView는 영수증에 실린 뷰를 반영한 "뒤"의 최신 뷰.
 *  - duplicate → 무시(원래 결과로 조용히 종료)
 *  - accepted → 조용히 종료
 *  - rejected → 한국어 메시지 토스트
 *  - stale → 의도가 유효하면 재시도(최대 MAX_STALE_RETRIES회), 아니면 안내 후 종료
 */
export function decideReceipt<V>(
  receipt: Pick<CommandReceipt<V>, 'status' | 'code' | 'message' | 'duplicate'>,
  pending: PendingLike<V> | undefined,
  latestView: V | null | undefined,
): ReceiptAction {
  if (!pending) return { kind: 'ignore' };
  if (receipt.duplicate) return { kind: 'resolve', outcome: receipt.status, toast: null };
  switch (receipt.status) {
    case 'accepted':
      return { kind: 'resolve', outcome: 'accepted', toast: null };
    case 'rejected':
      return { kind: 'resolve', outcome: 'rejected', toast: rejectionMessage(receipt.code, receipt.message) };
    case 'stale':
      if (shouldRetryStale(pending, latestView)) return { kind: 'retry' };
      return { kind: 'resolve', outcome: 'stale', toast: STALE_GIVE_UP_MESSAGE };
    default:
      return { kind: 'resolve', outcome: 'rejected', toast: rejectionMessage(receipt.code, receipt.message) };
  }
}

/** 버전이 같거나 새로우면 반영 */
export function isNewerOrSame(incoming: number, current: number): boolean {
  return Number.isFinite(incoming) && incoming >= current;
}

/** 방 코드 입력 정리: 영문·숫자만, 대문자, 4자 */
export function normalizeRoomCode(raw: string): string {
  return raw
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

/** ws/wss + '/ws' 주소 */
export function wsUrlFor(loc: { protocol: string; host: string }): string {
  const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${loc.host}/ws`;
}
