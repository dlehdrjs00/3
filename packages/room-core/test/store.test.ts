import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RoomStore } from '../src/store';
import { makeTempDir } from './helpers/harness';

const room = (over: Partial<Parameters<RoomStore['insertRoom']>[0]> = {}) => ({
  gameId: 'g',
  roomId: 'r_1',
  roomCode: 'ABCD',
  version: 1,
  seed: 'seed',
  stateJson: '{"n":0}',
  createdAt: 1,
  updatedAt: 1,
  ...over,
});
const seat = (over: Partial<Parameters<RoomStore['insertRoom']>[1]> = {}) => ({
  gameId: 'g',
  roomId: 'r_1',
  seatId: 's_1',
  nickname: '방장',
  keyHash: 'h',
  createdAt: 1,
  ...over,
});

describe('RoomStore', () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    while (cleanups.length) cleanups.pop()!();
  });

  it(':memory: 에서 방·좌석·영수증을 저장하고 다시 읽는다', () => {
    const s = new RoomStore(':memory:');
    s.insertRoom(room(), seat());
    s.addSeat(seat({ seatId: 's_2', createdAt: 2 }), {
      gameId: 'g',
      roomId: 'r_1',
      prevVersion: 1,
      version: 2,
      stateJson: '{"n":1}',
      updatedAt: 2,
    });
    s.commit(
      { gameId: 'g', roomId: 'r_1', prevVersion: 2, version: 3, stateJson: '{"n":2}', updatedAt: 3 },
      { gameId: 'g', roomId: 'r_1', seatId: 's_1', commandId: 'c1', receiptJson: '{"status":"accepted"}', createdAt: 3 },
    );
    const [loaded] = s.loadAll();
    expect(loaded!.room).toMatchObject({ version: 3, stateJson: '{"n":2}', updatedAt: 3, roomCode: 'ABCD' });
    expect(loaded!.seats.map((x) => x.seatId)).toEqual(['s_1', 's_2']);
    expect(s.getReceipt('g', 'r_1', 's_1', 'c1')).toBe('{"status":"accepted"}');
    expect(s.getReceipt('g', 'r_1', 's_2', 'c1')).toBeNull();
    expect(s.getReceipt('other', 'r_1', 's_1', 'c1')).toBeNull();
    s.close();
  });

  it('같은 명령 영수증을 두 번 커밋하면 상태까지 통째로 되돌린다(이중 커밋 차단)', () => {
    const s = new RoomStore(':memory:');
    s.insertRoom(room(), seat());
    const rc = { gameId: 'g', roomId: 'r_1', seatId: 's_1', commandId: 'c1', receiptJson: '{}', createdAt: 2 };
    s.commit({ gameId: 'g', roomId: 'r_1', prevVersion: 1, version: 2, stateJson: '{"n":1}', updatedAt: 2 }, rc);
    expect(() =>
      s.commit({ gameId: 'g', roomId: 'r_1', prevVersion: 2, version: 3, stateJson: '{"n":2}', updatedAt: 3 }, rc),
    ).toThrow();
    expect(s.loadAll()[0]!.room.version).toBe(2);
    expect(s.loadAll()[0]!.room.stateJson).toBe('{"n":1}');
    s.close();
  });

  it('이전 버전이 다르면(낙관적 잠금) 갱신을 거부한다', () => {
    const s = new RoomStore(':memory:');
    s.insertRoom(room(), seat());
    expect(() =>
      s.commit({ gameId: 'g', roomId: 'r_1', prevVersion: 5, version: 6, stateJson: '{}', updatedAt: 2 }),
    ).toThrow();
    expect(s.loadAll()[0]!.room.version).toBe(1);
    s.close();
  });

  it('같은 게임 안에서 방 코드는 유일, 다른 게임은 같은 코드 허용', () => {
    const s = new RoomStore(':memory:');
    s.insertRoom(room(), seat());
    expect(() => s.insertRoom(room({ roomId: 'r_2' }), seat({ roomId: 'r_2' }))).toThrow();
    s.insertRoom(room({ gameId: 'h', roomId: 'r_3' }), seat({ gameId: 'h', roomId: 'r_3' }));
    expect(s.countRooms()).toBe(2);
    s.close();
  });

  it('deleteRoom은 방·좌석·영수증을 모두 지운다(다른 방은 그대로)', () => {
    const s = new RoomStore(':memory:');
    s.insertRoom(room(), seat());
    s.insertRoom(room({ roomId: 'r_2', roomCode: 'BBBB' }), seat({ roomId: 'r_2' }));
    s.saveReceipt({ gameId: 'g', roomId: 'r_1', seatId: 's_1', commandId: 'x', receiptJson: '{}', createdAt: 5 });
    s.saveReceipt({ gameId: 'g', roomId: 'r_2', seatId: 's_1', commandId: 'x', receiptJson: '{}', createdAt: 5 });
    s.deleteRoom('g', 'r_1');
    expect(s.countRooms()).toBe(1);
    expect(s.listReceipts('g', 'r_1')).toEqual([]);
    expect(s.listReceipts('g', 'r_2')).toHaveLength(1);
    expect(s.loadAll().map((x) => x.room.roomId)).toEqual(['r_2']);
    s.close();
  });

  it('파일 DB는 닫았다 열어도 그대로 남는다', () => {
    const tmp = makeTempDir();
    cleanups.push(tmp.cleanup);
    const path = join(tmp.dir, 'x.sqlite');
    const a = new RoomStore(path);
    a.insertRoom(room(), seat());
    a.close();
    const b = new RoomStore(path);
    expect(b.loadAll()).toHaveLength(1);
    expect(b.loadAll()[0]!.seats[0]!.keyHash).toBe('h');
    b.close();
  });
});
