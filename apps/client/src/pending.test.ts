/**
 * 보류 요청 기록(pending.ts) 단위 시험 — 좌석 복구 계약 v2 R1·R5·R6·R7.
 * 탭 여러 개는 같은 가짜 localStorage에 모듈을 새로 읽어 흉내 낸다(모듈마다 TAB_ID가 다르다).
 * 확인하는 것: 요청 키 형식, 보내기 전 기록(원문 없음), 기기 공유 키, 같은 탭 재사용, TTL, 망가진 값, 저장소 예외,
 * 주인 탭 판정(갱신·released·pagehide), 키 단위 삭제, 종료 화면 상자 판정.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PENDING_REQUEST_TTL_MS, REQUEST_KEY_RE } from '../../../packages/room-core/src/contracts.ts';
import { FakeLocalStorage, installWindow, uninstallWindow, type FakeEnv } from './test-fakes.ts';

type P = typeof import('./pending.ts');
const GAME = 'word-mass';
const ROOM = 'room_AAAAAAAAAAAA';
const T0 = 1_800_000_000_000;
let env: FakeEnv;

async function tab(): Promise<P> {
  vi.resetModules();
  return import('./pending.ts');
}

const rematch = (p: P, room = ROOM): Parameters<P['openRecord']>[0] => ({ kind: 'create', gameId: GAME, params: { rematchOf: room }, purpose: p.rematchPurpose(room) });
const joinSpec = (p: P, code: string): Parameters<P['openRecord']>[0] => ({ kind: 'join', gameId: GAME, params: code, purpose: p.joinPurpose(code) });
const createSpec = (p: P): Parameters<P['openRecord']>[0] => ({ kind: 'create', gameId: GAME, params: {}, purpose: p.CREATE_PURPOSE });
const recKeys = (): string[] => [...env.ls.map.keys()].filter((k) => k.startsWith('wm:req:'));

beforeEach(() => {
  env = installWindow(new FakeLocalStorage());
});

afterEach(() => {
  vi.useRealTimers();
  uninstallWindow();
});

describe('요청 키(R1)', () => {
  it('newRequestKey: 32바이트 base64url 43자(REQUEST_KEY_RE), 매번 다르다. 기록 ID·탭 ID는 비밀이 아닌 짧은 값', async () => {
    const ids = await import('./ids.ts');
    const keys = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const k = ids.newRequestKey();
      expect(k).toMatch(REQUEST_KEY_RE);
      expect(k).toHaveLength(43);
      keys.add(k);
    }
    expect(keys.size).toBe(300);
    expect(ids.newRecordId()).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(ids.newTabId()).toMatch(/^[A-Za-z0-9_-]{12}$/);
  });
});

describe('보류 기록(R6)', () => {
  it('보내기 전에 적는 기록은 키·종류·게임·내용(options/코드)·목적·시각·주인뿐이다(채팅 원문·IP 없음)', async () => {
    const p = await tab();
    const r = p.openRecord(rematch(p), { shared: true }, T0);
    expect(r.key).toMatch(REQUEST_KEY_RE);
    expect(recKeys()).toEqual([`wm:req:${r.id}`]);
    const stored = JSON.parse(env.ls.getItem(`wm:req:${r.id}`) as string) as Record<string, unknown>;
    expect(Object.keys(stored).sort()).toEqual(['at', 'gameId', 'key', 'kind', 'owner', 'params', 'purpose', 'touchedAt']);
    expect(stored).toMatchObject({ kind: 'create', gameId: GAME, params: { rematchOf: ROOM }, purpose: `rematch:${ROOM}`, at: T0, touchedAt: T0, owner: p.TAB_ID });
    const j = p.openRecord(joinSpec(p, 'K7QX2M'), { shared: true }, T0);
    expect(JSON.parse(env.ls.getItem(`wm:req:${j.id}`) as string)).toMatchObject({ kind: 'join', params: 'K7QX2M', purpose: 'join:K7QX2M' });
    expect(p.listRecords(T0).map((x) => x.id).sort()).toEqual([r.id, j.id].sort());
  });

  it('같은 탭: 같은 목적이면 같은 기록·같은 키(연타·[다시 시도]). 방 만들기는 reuse로만 같은 기록', async () => {
    const p = await tab();
    const a = p.openRecord(rematch(p), { shared: true }, T0);
    const b = p.openRecord(rematch(p), { shared: true }, T0 + 10);
    expect(b.id).toBe(a.id);
    expect(b.key).toBe(a.key);
    expect(recKeys()).toHaveLength(1);
    const c1 = p.openRecord(createSpec(p), { shared: false }, T0);
    const c2 = p.openRecord(createSpec(p), { shared: false, reuse: c1 }, T0 + 5);
    expect(c2.id).toBe(c1.id);
    expect(c2.key).toBe(c1.key);
    const c3 = p.openRecord(createSpec(p), { shared: false }, T0 + 6);
    expect(c3.key).not.toBe(c1.key);
    // reuse한 기록이 다른 곳에서 지워졌으면 새 키
    p.deleteRecord(c1.id);
    const c4 = p.openRecord(createSpec(p), { shared: false, reuse: c1 }, T0 + 7);
    expect(c4.key).not.toBe(c1.key);
  });

  it('R7 기기 공유 키: 다른 탭의 같은 끝난 방 새 판·같은 코드 입장은 같은 키를 쓰되 기록은 탭마다 따로(읽고-고쳐-쓰기 없음)', async () => {
    const t1 = await tab();
    const t2 = await tab();
    expect(t1.TAB_ID).not.toBe(t2.TAB_ID);
    const a = t1.openRecord(rematch(t1), { shared: true }, T0);
    const b = t2.openRecord(rematch(t2), { shared: true }, T0 + 3);
    expect(b.key).toBe(a.key);
    expect(b.id).not.toBe(a.id);
    expect(b.owner).toBe(t2.TAB_ID);
    const j1 = t1.openRecord(joinSpec(t1, 'K7QX2M'), { shared: true }, T0);
    const j2 = t2.openRecord(joinSpec(t2, 'K7QX2M'), { shared: true }, T0);
    expect(j2.key).toBe(j1.key);
    // 다른 방·다른 코드·방 만들기는 공유하지 않는다
    expect(t2.openRecord(rematch(t2, 'room_BBBBBBBBBBBB'), { shared: true }, T0).key).not.toBe(a.key);
    expect(t2.openRecord(joinSpec(t2, 'ZZZZZZ'), { shared: true }, T0).key).not.toBe(j1.key);
    const c1 = t1.openRecord(createSpec(t1), { shared: false }, T0);
    expect(t2.openRecord(createSpec(t2), { shared: false }, T0).key).not.toBe(c1.key);
    // 같은 목적인데 내용이 다르면(있을 수 없지만) 같은 키를 쓰지 않는다(REQUEST_KEY_REUSED 방지)
    const odd = t2.openRecord({ ...rematch(t2), params: { rematchOf: ROOM, cardId: 'x' } }, { shared: true }, T0);
    expect(odd.key).not.toBe(a.key);
    expect(t1.unconfirmedRematch(ROOM, T0).map((r) => r.id).sort()).toEqual([a.id, b.id, odd.id].sort());
  });

  it('deleteKey는 그 키를 쓰는 모든 탭의 기록을 지우고, deleteRecord는 하나만 지운다', async () => {
    const t1 = await tab();
    const t2 = await tab();
    const a = t1.openRecord(rematch(t1), { shared: true }, T0);
    const b = t2.openRecord(rematch(t2), { shared: true }, T0);
    const other = t1.openRecord(joinSpec(t1, 'K7QX2M'), { shared: true }, T0);
    t2.deleteRecord(b.id);
    expect(t1.listRecords(T0).map((r) => r.id).sort()).toEqual([a.id, other.id].sort());
    t2.openRecord(rematch(t2), { shared: true }, T0);
    expect(t1.deleteKey(a.key, T0)).toBe(2);
    expect(t1.listRecords(T0).map((r) => r.id)).toEqual([other.id]);
  });

  it('R5: PENDING_REQUEST_TTL_MS(24시간)를 넘긴 기록(미래 시각 포함)은 지우지 않고 확인만(stale): 다시 쓰지 않고, 확인 중으로 남는다', async () => {
    const p = await tab();
    const a = p.openRecord(rematch(p), { shared: true }, T0);
    expect(p.listRecords(T0 + PENDING_REQUEST_TTL_MS - 1).map((r) => [r.id, r.stale === true])).toEqual([[a.id, false]]);
    // 24시간이 지났다(또는 기기 시계가 앞으로 25시간 바뀜): 남아 있고 stale, 주인 탭이 기다리는 것으로 보지 않는다
    const later = T0 + PENDING_REQUEST_TTL_MS + 3_600_000;
    const seen = p.listRecords(later);
    expect(seen.map((r) => [r.id, r.stale])).toEqual([[a.id, true]]);
    expect(p.isLive(seen[0], later)).toBe(false);
    expect(recKeys()).toEqual([`wm:req:${a.id}`]);
    // 종료 화면 판단은 '확인 중'(상대가 열었다고 단정하지 않는다)
    expect(p.unconfirmedRematch(ROOM, later)).toHaveLength(1);
    expect(p.rematchBoxKind('K7QX2M', false, p.unconfirmedRematch(ROOM, later).length)).toBe('checking');
    // 같은 목적으로 다시 열어도 stale 기록의 키를 다시 보내지 않는다(새 키)
    const b = p.openRecord(rematch(p), { shared: true }, later);
    expect(b.key).not.toBe(a.key);
    // 저장 값에 stale 표시를 쓰지 않는다
    expect(Object.keys(JSON.parse(env.ls.getItem(`wm:req:${b.id}`) as string) as object)).not.toContain('stale');
    // 시계가 뒤로 25시간 바뀌어도(미래 시각 기록) stale이다
    const back = T0 - PENDING_REQUEST_TTL_MS - 3_600_000;
    expect(p.listRecords(back).find((r) => r.id === a.id)?.stale).toBe(true);
    // STALE_RECORD_DROP_MS(7일)를 넘기면 지운다
    expect(p.listRecords(T0 + p.STALE_RECORD_DROP_MS + 1).map((r) => r.id)).not.toContain(a.id);
    expect(env.ls.getItem(`wm:req:${a.id}`)).toBeNull();
  });

  it('망가진 기록(키 형식·종류·내용·JSON·기록 ID)은 무시하고 지운다', async () => {
    const p = await tab();
    const good = p.openRecord(rematch(p), { shared: true }, T0);
    const base = JSON.parse(env.ls.getItem(`wm:req:${good.id}`) as string) as Record<string, unknown>;
    env.ls.setItem('wm:req:AAAAAAAAAAAAAAAA', JSON.stringify({ ...base, key: 'short' }));
    env.ls.setItem('wm:req:BBBBBBBBBBBBBBBB', JSON.stringify({ ...base, kind: 'resume' }));
    env.ls.setItem('wm:req:CCCCCCCCCCCCCCCC', JSON.stringify({ ...base, kind: 'join', params: { x: 1 } }));
    env.ls.setItem('wm:req:DDDDDDDDDDDDDDDD', 'not json');
    env.ls.setItem('wm:req:bad id!', JSON.stringify(base));
    env.ls.setItem('wm:req:EEEEEEEEEEEEEEEE', JSON.stringify({ ...base, at: 'x' }));
    expect(p.listRecords(T0).map((r) => r.id)).toEqual([good.id]);
    expect(recKeys()).toEqual([`wm:req:${good.id}`]);
  });

  it('저장소 접근이 예외를 던지면 이 탭 메모리에만 두고 같은 판단을 한다(다른 탭과 공유되지 않음)', async () => {
    const g = globalThis as unknown as { window: Record<string, unknown> };
    Object.defineProperty(g.window, 'localStorage', {
      get() {
        throw new Error('blocked');
      },
    });
    const p = await tab();
    const st = await import('./storage.ts');
    expect(st.storageAvailable()).toBe(false);
    const a = p.openRecord(rematch(p), { shared: true }, T0);
    expect(p.openRecord(rematch(p), { shared: true }, T0).id).toBe(a.id);
    expect(p.unconfirmedRematch(ROOM, T0)).toHaveLength(1);
    p.deleteKey(a.key, T0);
    expect(p.listRecords(T0)).toEqual([]);
  });
});

describe('주인 탭 판정', () => {
  it('기다리는 탭은 TOUCH_EVERY_MS마다 갱신한다: 다른 탭에는 살아 있음. 끝내면(released) 곧바로 주인 없음', async () => {
    vi.useFakeTimers({ now: T0 });
    const t1 = await tab();
    const t2 = await tab();
    const a = t1.openRecord(rematch(t1), { shared: true });
    t1.beginWaiting(a.id);
    expect(t1.isWaitingHere(a.id)).toBe(true);
    vi.advanceTimersByTime(60_000);
    const seen = t2.listRecords()[0];
    expect(Date.now() - seen.touchedAt).toBeLessThanOrEqual(t1.TOUCH_EVERY_MS);
    expect(t2.isLive(seen)).toBe(true);
    expect(t2.groupByKey(t2.listRecords())[0]).toMatchObject({ live: true, waitingHere: false });
    expect(t1.groupByKey(t1.listRecords())[0]).toMatchObject({ live: true, waitingHere: true });
    t1.endWaiting(a.id);
    const after = t2.listRecords()[0];
    expect(after.released).toBe(true);
    expect(t2.isLive(after)).toBe(false);
    // 이 탭이 적었지만 기다리지 않는 기록도 주인 없음(결과 미확인으로 끝난 뒤 다른 화면이 확인)
    expect(t1.isLive(t1.listRecords()[0])).toBe(false);
    // 다시 기다리면 released가 풀린다
    t1.beginWaiting(a.id);
    expect(t2.isLive(t2.listRecords()[0])).toBe(true);
  });

  it('주인 탭이 갱신 없이 사라지면(비정상 종료) ORPHAN_AFTER_MS 뒤 주인 없음. pagehide면 곧바로 주인 없음', async () => {
    vi.useFakeTimers({ now: T0 });
    const t1 = await tab();
    const t2 = await tab();
    const a = t1.openRecord(rematch(t1), { shared: true });
    t1.beginWaiting(a.id);
    vi.clearAllTimers(); // 탭이 죽어 갱신이 멈춤
    vi.setSystemTime(T0 + t1.ORPHAN_AFTER_MS - 1);
    expect(t2.isLive(t2.listRecords()[0])).toBe(true);
    vi.setSystemTime(T0 + t1.ORPHAN_AFTER_MS + 1);
    expect(t2.isLive(t2.listRecords()[0])).toBe(false);

    const b = t1.openRecord(joinSpec(t1, 'K7QX2M'), { shared: true });
    t1.beginWaiting(b.id);
    expect(t2.isLive(t2.recordsFor('join:K7QX2M')[0])).toBe(true);
    env.fire('pagehide');
    expect(t2.recordsFor('join:K7QX2M')[0].released).toBe(true);
    expect(t2.isLive(t2.recordsFor('join:K7QX2M')[0])).toBe(false);
  });

  it('다른 탭이 결과를 확정해 기록을 지우면 기다리던 탭의 갱신이 되살리지 않는다', async () => {
    vi.useFakeTimers({ now: T0 });
    const t1 = await tab();
    const t2 = await tab();
    const a = t1.openRecord(rematch(t1), { shared: true });
    t1.beginWaiting(a.id);
    t2.deleteKey(a.key);
    vi.advanceTimersByTime(t1.TOUCH_EVERY_MS * 3);
    expect(recKeys()).toEqual([]);
    expect(t1.isWaitingHere(a.id)).toBe(false);
  });
});

describe('종료 화면 새 판 상자(R6)', () => {
  it('코드 없음 → open, 이 기기 좌석 → mine, 미확인 기록 → checking(코드 입장 없음), 그 밖 → theirs', async () => {
    const p = await tab();
    expect(p.rematchBoxKind(null, false, 0)).toBe('open');
    expect(p.rematchBoxKind(null, false, 2)).toBe('open');
    expect(p.rematchBoxKind('K7QX2M', true, 1)).toBe('mine');
    expect(p.rematchBoxKind('K7QX2M', false, 1)).toBe('checking');
    expect(p.rematchBoxKind('K7QX2M', false, 0)).toBe('theirs');
  });
});

describe('탭 사이 잠금으로 기기 공유 기록 열기(R7, openSharedRecord)', () => {
  /** 가짜 Web Locks: 한 번에 한 콜백만(차례로). hang이면 받은 요청을 내주지 않는다(얼어붙은 탭이 잠금을 쥔 상황) */
  function fakeLocks(o: { hang?: boolean; fail?: boolean } = {}): { locks: Parameters<P['openSharedRecord']>[0]; names: string[] } {
    const names: string[] = [];
    let tail: Promise<unknown> = Promise.resolve();
    return {
      names,
      locks: {
        request(name, options, cb) {
          names.push(name);
          if (o.fail) return Promise.reject(new Error('SecurityError'));
          if (o.hang) {
            return new Promise((_, reject) => {
              options.signal?.addEventListener('abort', () => reject(new Error('AbortError')));
            });
          }
          const run = tail.then(() => cb());
          tail = run.catch(() => undefined);
          return run;
        },
      },
    };
  }

  it('잠금 이름은 wm:req:<목적>. 잠금 안에서 연 기록은 openRecord(shared)와 같다(다른 탭의 같은 목적 기록이 보이면 그 키)', async () => {
    const t1 = await tab();
    const t2 = await tab();
    const { locks, names } = fakeLocks();
    const a = await t1.openSharedRecord(locks, joinSpec(t1, 'K7QX2M'));
    const b = await t2.openSharedRecord(locks, joinSpec(t2, 'K7QX2M'));
    expect(names).toEqual(['wm:req:join:K7QX2M', 'wm:req:join:K7QX2M']);
    expect(b.key).toBe(a.key);
    expect(b.id).not.toBe(a.id);
    // 같은 탭이 다시 열면(reuse) 같은 기록
    expect((await t1.openSharedRecord(locks, joinSpec(t1, 'K7QX2M'), { reuse: a })).id).toBe(a.id);
  });

  it('잠금이 실패하거나 LOCK_WAIT_MS 안에 오지 않으면 잠금 없이 연다(기록은 하나만)', async () => {
    const p = await tab();
    const failed = await p.openSharedRecord(fakeLocks({ fail: true }).locks, joinSpec(p, 'K7QX2M'));
    expect(failed.key).toMatch(REQUEST_KEY_RE);
    vi.useFakeTimers();
    const pending = p.openSharedRecord(fakeLocks({ hang: true }).locks, joinSpec(p, 'ZZZZZZ'));
    await vi.advanceTimersByTimeAsync(p.LOCK_WAIT_MS - 1);
    expect(recKeys()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    const late = await pending;
    expect(late.purpose).toBe('join:ZZZZZZ');
    expect(recKeys()).toHaveLength(2);
  });

  it('tabLocks: navigator.locks가 없으면(비보안 컨텍스트·옛 브라우저) null, 있으면 그것', async () => {
    const p = await tab();
    const fake = { request: () => Promise.resolve() };
    try {
      vi.stubGlobal('navigator', {});
      expect(p.tabLocks()).toBeNull();
      vi.stubGlobal('navigator', { locks: fake });
      expect(p.tabLocks()).toBe(fake);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
