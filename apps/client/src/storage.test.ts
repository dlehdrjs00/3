/**
 * 새 판 요청 표시(wm:rematchAsk:<방 ID>:<요청 토큰>) 단위 시험 — 클라이언트 CN5-R·CN5-R2.
 * vitest 환경은 node라 window가 없으므로, 시험마다 가짜 window.localStorage를 끼우고 모듈을 새로 읽는다(메모리 보관도 새로).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Storage = typeof import('./storage.ts');

class FakeLocalStorage {
  readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  key(i: number): string | null {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string): string | null {
    return this.map.has(k) ? (this.map.get(k) as string) : null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, String(v));
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

const ROOM = 'room_AAAAAAAA';
const H = 60 * 60 * 1000;
const T0 = 1_800_000_000_000;
let ls: FakeLocalStorage;
let st: Storage;
const g = globalThis as unknown as { window?: unknown };

const askKeys = (room = ROOM): string[] => [...ls.map.keys()].filter((k) => k === `wm:rematchAsk:${room}` || k.startsWith(`wm:rematchAsk:${room}:`));

beforeEach(async () => {
  ls = new FakeLocalStorage();
  g.window = { localStorage: ls };
  vi.resetModules();
  st = await import('./storage.ts');
});

afterEach(() => {
  delete g.window;
});

describe('새 판 요청 표시(요청 토큰)', () => {
  it('pending을 적고 같은 토큰으로 settle하면 표시가 없어진다. 값은 {s, at}뿐(원문·코드 없음)', () => {
    st.noteRematchAsk(ROOM, 'pending', 'tok1', T0);
    expect(askKeys()).toEqual([`wm:rematchAsk:${ROOM}:tok1`]);
    expect(ls.getItem(`wm:rematchAsk:${ROOM}:tok1`)).toBe(JSON.stringify({ s: 'pending', at: T0 }));
    expect(st.loadRematchAsk(ROOM, T0 + 1000)).toBe('pending');
    st.settleRematchAsk(ROOM, 'tok1', T0 + 1000);
    expect(st.loadRematchAsk(ROOM, T0 + 1000)).toBeNull();
    expect(askKeys()).toEqual([]);
  });

  it('CN5-R2: 같은 기기 두 탭의 요청 — 한쪽 settle은 자기 표시만 지우고, 다른 요청의 pending이 남으면 pending 그대로', () => {
    st.noteRematchAsk(ROOM, 'pending', 'tabA', T0);
    st.noteRematchAsk(ROOM, 'pending', 'tabB', T0 + 5);
    st.settleRematchAsk(ROOM, 'tabB', T0 + 50);
    expect(st.loadRematchAsk(ROOM, T0 + 50)).toBe('pending');
    expect(askKeys()).toEqual([`wm:rematchAsk:${ROOM}:tabA`]);
    st.settleRematchAsk(ROOM, 'tabA', T0 + 60);
    expect(st.loadRematchAsk(ROOM, T0 + 60)).toBeNull();
  });

  it('다른 기기와 동시에 눌러 진 흔한 경우: 내 요청 하나뿐이면 거절 settle 뒤 표시가 없다(상대가 연 판으로 보일 수 있음)', () => {
    st.noteRematchAsk(ROOM, 'pending', 'only', T0);
    st.settleRematchAsk(ROOM, 'only', T0 + 30);
    expect(st.loadRematchAsk(ROOM, T0 + 30)).toBeNull();
  });

  it('lost는 settle해도 남고 pending으로 덮이지 않는다. 다른 요청이 pending이어도 방 전체는 lost', () => {
    st.noteRematchAsk(ROOM, 'pending', 'x', T0);
    st.noteRematchAsk(ROOM, 'lost', 'x', T0 + 10);
    st.settleRematchAsk(ROOM, 'x', T0 + 20);
    st.noteRematchAsk(ROOM, 'pending', 'x', T0 + 30);
    expect(ls.getItem(`wm:rematchAsk:${ROOM}:x`)).toBe(JSON.stringify({ s: 'lost', at: T0 + 10 }));
    st.noteRematchAsk(ROOM, 'pending', 'y', T0 + 40);
    expect(st.loadRematchAsk(ROOM, T0 + 40)).toBe('lost');
    st.settleRematchAsk(ROOM, 'y', T0 + 50);
    expect(st.loadRematchAsk(ROOM, T0 + 50)).toBe('lost');
    expect(askKeys()).toEqual([`wm:rematchAsk:${ROOM}:x`]);
  });

  it('48시간이 지난 표시는 무시하고 지운다. 47시간 된 lost는 유효. 새로 적을 때 다른 방의 오래된 표시도 지운다', () => {
    st.noteRematchAsk(ROOM, 'lost', 'old', T0);
    expect(st.loadRematchAsk(ROOM, T0 + 47 * H)).toBe('lost');
    expect(st.loadRematchAsk(ROOM, T0 + 49 * H)).toBeNull();
    expect(askKeys()).toEqual([]);
    st.noteRematchAsk('room_OTHER___', 'pending', 'p', T0);
    st.noteRematchAsk(ROOM, 'pending', 'q', T0 + 49 * H);
    expect(askKeys('room_OTHER___')).toEqual([]);
    expect(askKeys()).toEqual([`wm:rematchAsk:${ROOM}:q`]);
  });

  it('망가진 값·토큰 꼴이 틀린 키는 무시하고 지운다', () => {
    ls.setItem(`wm:rematchAsk:${ROOM}:a`, '{"s":"weird","at":1}');
    ls.setItem(`wm:rematchAsk:${ROOM}:b`, 'not json');
    ls.setItem(`wm:rematchAsk:${ROOM}:c`, JSON.stringify({ s: 'pending', at: 'x' }));
    ls.setItem(`wm:rematchAsk:${ROOM}:bad token!`, JSON.stringify({ s: 'pending', at: T0 }));
    ls.setItem(`wm:rematchAsk:${ROOM}:`, JSON.stringify({ s: 'pending', at: T0 }));
    ls.setItem(`wm:rematchAsk:${ROOM}:d`, JSON.stringify([{ s: 'pending', at: T0 }]));
    expect(st.loadRematchAsk(ROOM, T0)).toBeNull();
    expect(askKeys()).toEqual([]);
  });

  it('옛 형식(토큰 없는 키 {s, at})도 읽는다: 어느 요청의 것인지 모르므로 settle로 지우지 않고, 만료·좌석 잊기로만 지운다', () => {
    ls.setItem(`wm:rematchAsk:${ROOM}`, JSON.stringify({ s: 'pending', at: T0 }));
    expect(st.loadRematchAsk(ROOM, T0 + 1000)).toBe('pending');
    st.noteRematchAsk(ROOM, 'pending', 'new1', T0 + 1000);
    st.settleRematchAsk(ROOM, 'new1', T0 + 2000);
    expect(st.loadRematchAsk(ROOM, T0 + 2000)).toBe('pending');
    expect(st.loadRematchAsk(ROOM, T0 + 49 * H)).toBeNull();
    ls.setItem(`wm:rematchAsk:${ROOM}`, JSON.stringify({ s: 'lost', at: T0 }));
    st.noteRematchAsk(ROOM, 'pending', 'new2', T0 + 1000);
    expect(st.loadRematchAsk(ROOM, T0 + 1000)).toBe('lost');
    st.saveSeat({ roomId: ROOM, seatId: 'A', reconnectKey: 'k', code: 'ABCDEF' });
    st.forgetSeat(ROOM);
    expect(askKeys()).toEqual([]);
    expect(st.loadSeat(ROOM)).toBeNull();
  });

  it('앞부분이 같은 다른 방 ID의 표시는 섞이지 않는다(affectsRematch 포함)', () => {
    st.noteRematchAsk(`${ROOM}X`, 'pending', 't', T0);
    expect(st.loadRematchAsk(ROOM, T0)).toBeNull();
    st.forgetSeat(ROOM);
    expect(st.loadRematchAsk(`${ROOM}X`, T0)).toBe('pending');
    expect(st.affectsRematch(`wm:rematchAsk:${ROOM}:t`, ROOM)).toBe(true);
    expect(st.affectsRematch(`wm:rematchAsk:${ROOM}`, ROOM)).toBe(true);
    expect(st.affectsRematch(`wm:rematchAsk:${ROOM}X:t`, ROOM)).toBe(false);
    expect(st.affectsRematch(`wm:seat:${ROOM}X`, ROOM)).toBe(true);
    expect(st.affectsRematch(null, ROOM)).toBe(true);
    expect(st.affectsRematch('wm:cards', ROOM)).toBe(false);
  });

  it('localStorage 접근이 예외를 던져도 이 탭 메모리로 같은 판단을 한다', async () => {
    g.window = Object.defineProperty({}, 'localStorage', {
      get() {
        throw new Error('blocked');
      },
    });
    vi.resetModules();
    const s2: Storage = await import('./storage.ts');
    s2.noteRematchAsk(ROOM, 'pending', 'm1', T0);
    s2.noteRematchAsk(ROOM, 'pending', 'm2', T0);
    s2.settleRematchAsk(ROOM, 'm2', T0);
    expect(s2.loadRematchAsk(ROOM, T0)).toBe('pending');
    s2.settleRematchAsk(ROOM, 'm1', T0);
    expect(s2.loadRematchAsk(ROOM, T0)).toBeNull();
  });
});
