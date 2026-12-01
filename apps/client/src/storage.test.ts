/**
 * 기기 저장소(storage.ts) 단위 시험 — 7단계 좌석 복구.
 * vitest 환경은 node라 window가 없으므로, 시험마다 가짜 window.localStorage를 끼우고 모듈을 새로 읽는다(메모리 보관도 새로).
 * - 저장소가 되면 메모리에 따로 두지 않는다(다른 탭이 지운 좌석·보류 기록이 이 탭에서 되살아나지 않게)
 * - 저장소가 막히면(접근 예외·용량 초과) 이 탭 메모리로 같은 판단을 하고 storageAvailable()이 false
 * - 6단계 새 판 요청 표시('wm:rematchAsk:*')는 clearLegacyRematchAsk()로 모두 지운다
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeLocalStorage } from './test-fakes.ts';

type Storage = typeof import('./storage.ts');

const ROOM = 'room_AAAAAAAA';
let ls: FakeLocalStorage;
let st: Storage;
const g = globalThis as unknown as { window?: unknown };

beforeEach(async () => {
  ls = new FakeLocalStorage();
  g.window = { localStorage: ls };
  vi.resetModules();
  st = await import('./storage.ts');
});

afterEach(() => {
  delete g.window;
});

describe('기기 저장소', () => {
  it('좌석 저장·읽기·잊기. 저장소가 되면 다른 탭이 지운 좌석이 이 탭에서 되살아나지 않는다(메모리 사본 없음)', () => {
    st.saveSeat({ roomId: ROOM, seatId: 'A', reconnectKey: 'k'.repeat(43), code: 'ABCDEF' });
    expect(st.loadSeat(ROOM)?.seatId).toBe('A');
    expect(st.findSeatByCode('abcdef')?.roomId).toBe(ROOM);
    // 다른 탭이 지움(같은 localStorage)
    ls.removeItem(`wm:seat:${ROOM}`);
    expect(st.loadSeat(ROOM)).toBeNull();
    expect(st.allSeats()).toEqual([]);
    expect(st.storageAvailable()).toBe(true);
    expect(ls.map.has('wm:probe')).toBe(false);
  });

  it('localStorage 접근이 예외를 던지면 이 탭 메모리로 같은 판단을 하고 storageAvailable()은 false', async () => {
    g.window = Object.defineProperty({}, 'localStorage', {
      get() {
        throw new Error('blocked');
      },
    });
    vi.resetModules();
    const s2: Storage = await import('./storage.ts');
    expect(s2.storageAvailable()).toBe(false);
    s2.saveSeat({ roomId: ROOM, seatId: 'B', reconnectKey: 'k'.repeat(43), code: 'ABCDEF' });
    expect(s2.loadSeat(ROOM)?.seatId).toBe('B');
    expect(s2.store.keys()).toContain(`wm:seat:${ROOM}`);
    s2.forgetSeat(ROOM);
    expect(s2.loadSeat(ROOM)).toBeNull();
  });

  it('쓰기만 실패(용량 초과)하면 그 값은 메모리에 남아 읽히고, 저장소가 다시 되면 저장소로 옮겨 쓴다', () => {
    ls.full = true;
    expect(st.storageAvailable()).toBe(false);
    st.store.set('wm:x', '1');
    expect(ls.map.has('wm:x')).toBe(false);
    expect(st.store.get('wm:x')).toBe('1');
    ls.full = false;
    st.store.set('wm:x', '2');
    expect(ls.map.get('wm:x')).toBe('2');
    ls.removeItem('wm:x');
    expect(st.store.get('wm:x')).toBeNull();
  });

  it("옛 새 판 요청 표시('wm:rematchAsk:*', 토큰 있는 키·없는 키)는 모두 지우고 다른 값은 그대로 둔다", () => {
    ls.setItem(`wm:rematchAsk:${ROOM}`, JSON.stringify({ s: 'lost', at: 1 }));
    ls.setItem(`wm:rematchAsk:${ROOM}:tok1`, JSON.stringify({ s: 'pending', at: 1 }));
    ls.setItem('wm:rematchAsk:room_OTHER___:x', JSON.stringify({ s: 'pending', at: 1 }));
    st.saveSeat({ roomId: ROOM, seatId: 'A', reconnectKey: 'k'.repeat(43), code: 'ABCDEF' });
    ls.setItem('wm:cards', '[]');
    expect(st.clearLegacyRematchAsk()).toBe(3);
    expect([...ls.map.keys()].filter((k) => k.startsWith('wm:rematchAsk:'))).toEqual([]);
    expect(ls.map.has(`wm:seat:${ROOM}`)).toBe(true);
    expect(ls.map.has('wm:cards')).toBe(true);
    expect(st.clearLegacyRematchAsk()).toBe(0);
  });
});
