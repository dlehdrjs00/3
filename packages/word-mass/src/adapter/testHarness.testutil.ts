/**
 * 테스트 전용: room-core + word-mass 어댑터 + 가짜 분석기를 한 번에 띄우는 도우미.
 */
import { DatabaseSync } from 'node:sqlite';
import type { CommandResponse, Requester } from '../../../room-core/src/contracts.ts';
import { createRoomCore, type RoomCore } from '../../../room-core/src/roomCore.ts';
import { GAME_ID, type CompiledDict, type Seat, type SenseChoice, type WMView } from '../contracts.ts';
import { FAKE_V1_TABLE, FakeClock, fakeAnalyze, fakePreview, makeFakeDict } from './fakeEngine.testutil.ts';
import { createWordMassAdapter } from './wordMassAdapter.ts';

export const FAKE_DICTS: Record<string, CompiledDict> = {
  'fake-1': makeFakeDict('fake-1'),
  // v2에서는 '진짜'가 이동어가 된다(사전 버전 고정 검사용)
  'fake-2': makeFakeDict('fake-2', { ...FAKE_V1_TABLE, 진짜: '진짜' }, 'fake-rules-2'),
};

export function fakeGetDict(version: string): CompiledDict {
  const d = FAKE_DICTS[version];
  if (!d) throw new Error(`사전 버전 없음: ${version}`);
  return d;
}

export interface Harness {
  db: DatabaseSync;
  clock: FakeClock;
  core: RoomCore;
  online: Map<string, Set<Seat>>;
  events: string[];
}

export function makeHarness(
  opts: { db?: DatabaseSync; clock?: FakeClock; currentDictVersion?: string; allowDictOverride?: boolean } = {},
): Harness {
  const db = opts.db ?? new DatabaseSync(':memory:');
  const clock = opts.clock ?? new FakeClock();
  const online = new Map<string, Set<Seat>>();
  const adapter = createWordMassAdapter({
    getDict: fakeGetDict,
    analyze: fakeAnalyze,
    currentDictVersion: opts.currentDictVersion ?? 'fake-1',
    allowDictOverride: opts.allowDictOverride,
    presence: (roomId) => online.get(roomId) ?? new Set(),
  });
  const core = createRoomCore({ db, clock });
  core.register(adapter);
  const events: string[] = [];
  core.onRoomChanged((_g, r) => events.push(r));
  return { db, clock, core, online, events };
}

export interface Room {
  roomId: string;
  code: string;
  A: Requester;
  B: Requester;
  keys: { A: string; B: string };
}

let cmdCounter = 0;
export function newCommandId(prefix = 'c'): string {
  cmdCounter += 1;
  return `${prefix}${cmdCounter}`;
}

export function version(h: Harness, roomId: string): number {
  return Number(h.db.prepare('SELECT version FROM core_rooms WHERE room_id = ?').get(roomId)?.version);
}

export function viewOf(h: Harness, r: Room, seat: Seat): WMView {
  return h.core.view(GAME_ID, r.roomId, seat) as WMView;
}

/** A가 만들고 B가 들어온 로비 */
export function lobby(h: Harness, options: unknown = {}): Room {
  const a = h.core.create(GAME_ID, options, null);
  const code = (a.view as WMView).code;
  const b = h.core.join(GAME_ID, code);
  return {
    roomId: a.roomId,
    code,
    A: { gameId: GAME_ID, roomId: a.roomId, seatId: 'A' },
    B: { gameId: GAME_ID, roomId: a.roomId, seatId: 'B' },
    keys: { A: a.reconnectKey, B: b.reconnectKey },
  };
}

export function cmd(
  h: Harness,
  r: Room,
  seat: Seat,
  type: string,
  payload: unknown,
  o: { version?: number; commandId?: string } = {},
): CommandResponse {
  return h.core.command(r[seat], {
    gameId: GAME_ID,
    roomId: r.roomId,
    commandId: o.commandId ?? newCommandId(),
    expectedVersion: o.version ?? version(h, r.roomId),
    type,
    payload,
  });
}

/** 둘 다 준비 → 대화 시작 */
export function activeRoom(h: Harness, options: unknown = {}): Room {
  const r = lobby(h, options);
  const ra = cmd(h, r, 'A', 'ready', { ready: true });
  const rb = cmd(h, r, 'B', 'ready', { ready: true });
  if (ra.outcome.status !== 'accepted' || rb.outcome.status !== 'accepted') throw new Error('시작 실패');
  return r;
}

export function sendPayload(text: string, choices: SenseChoice[] = [], dictVersion = 'fake-1') {
  return { text, choices, preview: fakePreview(text, fakeGetDict(dictVersion), choices) };
}

export function send(
  h: Harness,
  r: Room,
  seat: Seat,
  text: string,
  o: { version?: number; commandId?: string; choices?: SenseChoice[]; dictVersion?: string } = {},
): CommandResponse {
  return cmd(h, r, seat, 'send', sendPayload(text, o.choices, o.dictVersion), o);
}

export function balances(h: Harness, roomId: string): Record<string, { A: number; B: number }> {
  const out: Record<string, { A: number; B: number }> = {};
  for (const row of h.db.prepare('SELECT lexeme_id, a, b FROM wm_balances WHERE room_id = ? ORDER BY lexeme_id').all(roomId)) {
    out[String(row.lexeme_id)] = { A: Number(row.a), B: Number(row.b) };
  }
  return out;
}

export function rowCount(h: Harness, table: string, roomId?: string): number {
  const sql = roomId ? `SELECT COUNT(*) AS n FROM ${table} WHERE room_id = ?` : `SELECT COUNT(*) AS n FROM ${table}`;
  return Number((roomId ? h.db.prepare(sql).get(roomId) : h.db.prepare(sql).get())?.n);
}
