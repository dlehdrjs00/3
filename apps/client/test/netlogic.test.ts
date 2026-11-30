import { describe, expect, it } from 'vitest';
import { ERROR_MESSAGES } from '@de/devils-edit/client-safe';
import {
  MAX_STALE_RETRIES,
  staleRetryDelay,
  STALE_GIVE_UP_MESSAGE,
  backoffDelay,
  decideReceipt,
  isNewerOrSame,
  makeCommandId,
  normalizeRoomCode,
  shouldRetryStale,
  wsUrlFor,
} from '../src/lib/netlogic';

type V = { stage: string };
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

describe('재연결 백오프', () => {
  it('0.5초에서 시작해 두 배씩, 최대 8초', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 50].map((a) => backoffDelay(a))).toEqual([500, 1000, 2000, 4000, 8000, 8000, 8000, 8000]);
  });
});

describe('commandId', () => {
  it('crypto.randomUUID가 있으면 그대로 사용', () => {
    expect(makeCommandId({ randomUUID: () => '123e4567-e89b-12d3-a456-426614174000' })).toBe('123e4567-e89b-12d3-a456-426614174000');
  });
  it('randomUUID가 없으면(비보안 컨텍스트) getRandomValues 대체', () => {
    const id = makeCommandId({ getRandomValues: <T extends ArrayBufferView | null>(a: T) => a });
    expect(id).toMatch(ID_RE);
  });
  it('crypto가 아예 없어도 형식에 맞고 서로 다르다', () => {
    const ids = new Set(Array.from({ length: 200 }, () => makeCommandId(undefined)));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(ID_RE);
  });
  it('randomUUID가 예외를 던져도 대체 생성', () => {
    expect(
      makeCommandId({
        randomUUID: () => {
          throw new Error('insecure');
        },
      }),
    ).toMatch(ID_RE);
  });
});

describe('영수증 처리 결정', () => {
  const pending = (over: Partial<{ retries: number; isStillValid: (v: V) => boolean }> = {}) => ({ retries: 0, ...over });

  it('대기 중이 아닌 commandId → 무시', () => {
    expect(decideReceipt<V>({ status: 'accepted' }, undefined, null)).toEqual({ kind: 'ignore' });
  });
  it('accepted → 조용히 종료', () => {
    expect(decideReceipt<V>({ status: 'accepted' }, pending(), null)).toEqual({ kind: 'resolve', outcome: 'accepted', toast: null });
  });
  it('rejected → 서버 메시지 토스트, 없으면 코드로 한국어 메시지', () => {
    expect(decideReceipt<V>({ status: 'rejected', code: 'no-token', message: '토큰 없음!' }, pending(), null)).toEqual({ kind: 'resolve', outcome: 'rejected', toast: '토큰 없음!' });
    expect(decideReceipt<V>({ status: 'rejected', code: 'queue-capacity' }, pending(), null)).toEqual({
      kind: 'resolve',
      outcome: 'rejected',
      toast: ERROR_MESSAGES['queue-capacity'],
    });
    expect(decideReceipt<V>({ status: 'rejected', code: 'zzz' }, pending(), null)).toMatchObject({ toast: '요청이 거절되었어요.' });
  });
  it('stale + 의도가 여전히 유효 → 1회 재시도', () => {
    const p = pending({ isStillValid: (v) => v.stage === 'debate' });
    expect(decideReceipt<V>({ status: 'stale', code: 'stale-version' }, p, { stage: 'debate' })).toEqual({ kind: 'retry' });
  });
  it('stale 재시도는 최대 횟수 전까지 계속(동시 투표 대비), 지연은 지터·횟수 비례', () => {
    for (let n = 0; n < MAX_STALE_RETRIES; n++) {
      expect(decideReceipt<V>({ status: 'stale' }, pending({ retries: n, isStillValid: () => true }), { stage: 'jury' })).toEqual({ kind: 'retry' });
    }
    expect(staleRetryDelay(1, () => 0)).toBe(30);
    expect(staleRetryDelay(1, () => 1)).toBe(150);
    expect(staleRetryDelay(3, () => 0.5)).toBe(270);
  });
  it('stale + 재시도 횟수 소진 → 포기 안내', () => {
    const p = pending({ retries: MAX_STALE_RETRIES, isStillValid: () => true });
    expect(decideReceipt<V>({ status: 'stale' }, p, { stage: 'debate' })).toEqual({ kind: 'resolve', outcome: 'stale', toast: STALE_GIVE_UP_MESSAGE });
  });
  it('stale + 의도가 더는 유효하지 않음 / 판단 함수 없음 / 뷰 없음 → 재시도 안 함', () => {
    expect(decideReceipt<V>({ status: 'stale' }, pending({ isStillValid: () => false }), { stage: 'cut' }).kind).toBe('resolve');
    expect(decideReceipt<V>({ status: 'stale' }, pending(), { stage: 'cut' }).kind).toBe('resolve');
    expect(decideReceipt<V>({ status: 'stale' }, pending({ isStillValid: () => true }), null).kind).toBe('resolve');
  });
  it('판단 함수가 예외를 던지면 재시도 안 함', () => {
    const p = pending({
      isStillValid: () => {
        throw new Error('boom');
      },
    });
    expect(shouldRetryStale(p, { stage: 'x' })).toBe(false);
  });
  it('duplicate → 원래 결과로 조용히 종료 (토스트·재시도 없음)', () => {
    expect(decideReceipt<V>({ status: 'rejected', code: 'turn-closed', duplicate: true }, pending(), null)).toEqual({ kind: 'resolve', outcome: 'rejected', toast: null });
    expect(decideReceipt<V>({ status: 'stale', duplicate: true }, pending({ isStillValid: () => true }), { stage: 'x' })).toEqual({
      kind: 'resolve',
      outcome: 'stale',
      toast: null,
    });
  });
});

describe('기타', () => {
  it('버전 비교', () => {
    expect(isNewerOrSame(5, 4)).toBe(true);
    expect(isNewerOrSame(4, 4)).toBe(true);
    expect(isNewerOrSame(3, 4)).toBe(false);
    expect(isNewerOrSame(Number.NaN, 0)).toBe(false);
  });
  it('방 코드: 대문자·영숫자·4자', () => {
    expect(normalizeRoomCode('ab-c9z')).toBe('ABC9');
    expect(normalizeRoomCode(' kq7m ')).toBe('KQ7M');
    expect(normalizeRoomCode('ｋｑ７ｍ')).toBe('KQ7M');
    expect(normalizeRoomCode('한글')).toBe('');
  });
  it('ws 주소: location 기준 ws/wss + /ws', () => {
    expect(wsUrlFor({ protocol: 'http:', host: 'localhost:5173' })).toBe('ws://localhost:5173/ws');
    expect(wsUrlFor({ protocol: 'https:', host: 'game.example' })).toBe('wss://game.example/ws');
  });
});
