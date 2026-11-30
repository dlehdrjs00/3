/**
 * wm_ 테이블 접근 계층(준비된 문장 캐시 + 행 변환).
 * 트랜잭션 경계는 room-core가 관리한다. 여기서는 BEGIN/COMMIT을 부르지 않는다.
 */
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { CardId, EndReason, MoveLine, Phase, Seat } from '../contracts.ts';
import type { LedgerRow } from './aggregate.ts';

export interface RoomRow {
  roomId: string;
  dictVersion: string;
  rulesVersion: string;
  cardId: CardId;
  phase: Phase;
  ready: Record<Seat, boolean>;
  joined: Record<Seat, boolean>;
  createdAt: number;
  startedAt: number | null;
  endsAt: number | null;
  endedAt: number | null;
  endReason: EndReason | null;
  endedBy: Seat | null;
  purgeAt: number | null;
  nextSeq: number;
  aggregateJson: string | null;
  rematchCode: string | null;
  /** 새 판 방 id(9.1 S8). 옛 개발 DB의 행은 null일 수 있다 */
  rematchRoomId: string | null;
}

export interface MessageRow {
  seq: number;
  sender: Seat;
  text: string;
  moves: MoveLine[];
  at: number;
  commandId: string;
  acked: boolean;
}

export interface SignalRow {
  seat: Seat;
  lexemeId: string;
  at: number;
  hidden: boolean;
}

const SQL = {
  getRoom: 'SELECT * FROM wm_rooms WHERE room_id = ?',
  insertRoom: `INSERT INTO wm_rooms (room_id, dict_version, rules_version, card_id, phase, created_at, next_seq)
               VALUES (?, ?, ?, ?, 'lobby', ?, 1)`,
  setJoinedA: 'UPDATE wm_rooms SET joined_a = 1 WHERE room_id = ?',
  setJoinedB: 'UPDATE wm_rooms SET joined_b = 1 WHERE room_id = ?',
  setCard: 'UPDATE wm_rooms SET card_id = ?, ready_a = 0, ready_b = 0 WHERE room_id = ?',
  setReadyA: 'UPDATE wm_rooms SET ready_a = ? WHERE room_id = ?',
  setReadyB: 'UPDATE wm_rooms SET ready_b = ? WHERE room_id = ?',
  start: "UPDATE wm_rooms SET phase = 'active', started_at = ?, ends_at = ? WHERE room_id = ? AND phase = 'lobby'",
  bumpSeq: 'UPDATE wm_rooms SET next_seq = next_seq + 1 WHERE room_id = ? AND next_seq = ?',
  setRematch: 'UPDATE wm_rooms SET rematch_code = ?, rematch_room_id = ? WHERE room_id = ?',
  roomsRematchingTo: 'SELECT room_id FROM wm_rooms WHERE rematch_room_id = ? ORDER BY room_id',
  clearRematchTo: 'UPDATE wm_rooms SET rematch_code = NULL, rematch_room_id = NULL WHERE rematch_room_id = ?',
  clearRematch: 'UPDATE wm_rooms SET rematch_code = NULL, rematch_room_id = NULL WHERE room_id = ?',
  finish: `UPDATE wm_rooms SET phase = 'ended', ended_at = ?, end_reason = ?, ended_by = ?, purge_at = ?,
             aggregate_json = ?, ready_a = 0, ready_b = 0
           WHERE room_id = ? AND phase <> 'ended'`,
  expiredRooms: "SELECT room_id FROM wm_rooms WHERE phase = 'active' AND ends_at <= ? ORDER BY ends_at, room_id",
  purgeRooms: `SELECT room_id FROM wm_rooms
               WHERE (phase = 'ended' AND purge_at <= ?) OR (phase = 'lobby' AND created_at <= ?)
               ORDER BY room_id`,

  insertBalance: 'INSERT INTO wm_balances (room_id, lexeme_id, a, b) VALUES (?, ?, ?, ?)',
  balances: 'SELECT lexeme_id, a, b FROM wm_balances WHERE room_id = ? ORDER BY lexeme_id',
  balance: 'SELECT a, b FROM wm_balances WHERE room_id = ? AND lexeme_id = ?',
  moveAtoB: 'UPDATE wm_balances SET a = a - ?, b = b + ? WHERE room_id = ? AND lexeme_id = ?',
  moveBtoA: 'UPDATE wm_balances SET a = a + ?, b = b - ? WHERE room_id = ? AND lexeme_id = ?',

  insertLedger: `INSERT INTO wm_ledger (room_id, seq, command_id, dict_version, lexeme_id, count, from_seat, to_seat)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ledger: 'SELECT seq, lexeme_id, count, from_seat, to_seat FROM wm_ledger WHERE room_id = ? ORDER BY seq, lexeme_id',

  insertMessage: `INSERT INTO wm_messages (room_id, seq, sender, text, moves_json, at, command_id, acked)
                  VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
  messages: 'SELECT seq, sender, text, moves_json, at, command_id, acked FROM wm_messages WHERE room_id = ? ORDER BY seq',
  message: 'SELECT seq, sender, acked FROM wm_messages WHERE room_id = ? AND seq = ?',
  ackMessage: 'UPDATE wm_messages SET acked = 1 WHERE room_id = ? AND seq = ?',
  messageCounts: 'SELECT sender, COUNT(*) AS n FROM wm_messages WHERE room_id = ? GROUP BY sender',

  signals: 'SELECT seat, lexeme_id, at, hidden FROM wm_signals WHERE room_id = ?',
  insertSignal: 'INSERT INTO wm_signals (room_id, seat, lexeme_id, at, hidden) VALUES (?, ?, ?, ?, ?)',
  deleteSignal: 'DELETE FROM wm_signals WHERE room_id = ? AND seat = ?',
  hideSignal: 'UPDATE wm_signals SET hidden = 1 WHERE room_id = ? AND seat = ?',
  rememberHide: 'INSERT OR IGNORE INTO wm_signal_hides (room_id, seat, lexeme_id) VALUES (?, ?, ?)',
  isHidden: 'SELECT 1 AS x FROM wm_signal_hides WHERE room_id = ? AND seat = ? AND lexeme_id = ?',

  delMessages: 'DELETE FROM wm_messages WHERE room_id = ?',
  delLedger: 'DELETE FROM wm_ledger WHERE room_id = ?',
  delSignals: 'DELETE FROM wm_signals WHERE room_id = ?',
  delHides: 'DELETE FROM wm_signal_hides WHERE room_id = ?',
  delBalances: 'DELETE FROM wm_balances WHERE room_id = ?',
  delRoom: 'DELETE FROM wm_rooms WHERE room_id = ?',
} as const;

type Stmts = { -readonly [K in keyof typeof SQL]: StatementSync };

const cache = new WeakMap<DatabaseSync, Stmts>();

function stmts(db: DatabaseSync): Stmts {
  let s = cache.get(db);
  if (!s) {
    const out = {} as Stmts;
    for (const k of Object.keys(SQL) as Array<keyof typeof SQL>) out[k] = db.prepare(SQL[k]);
    s = out;
    cache.set(db, s);
  }
  return s;
}

const num = (v: unknown): number => Number(v);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export class WmStore {
  private readonly s: Stmts;
  constructor(readonly db: DatabaseSync) {
    this.s = stmts(db);
  }

  getRoom(roomId: string): RoomRow | null {
    const r = this.s.getRoom.get(roomId);
    if (!r) return null;
    return {
      roomId: String(r.room_id),
      dictVersion: String(r.dict_version),
      rulesVersion: String(r.rules_version),
      cardId: String(r.card_id) as CardId,
      phase: String(r.phase) as Phase,
      ready: { A: num(r.ready_a) === 1, B: num(r.ready_b) === 1 },
      joined: { A: num(r.joined_a) === 1, B: num(r.joined_b) === 1 },
      createdAt: num(r.created_at),
      startedAt: numOrNull(r.started_at),
      endsAt: numOrNull(r.ends_at),
      endedAt: numOrNull(r.ended_at),
      endReason: strOrNull(r.end_reason) as EndReason | null,
      endedBy: strOrNull(r.ended_by) as Seat | null,
      purgeAt: numOrNull(r.purge_at),
      nextSeq: num(r.next_seq),
      aggregateJson: strOrNull(r.aggregate_json),
      rematchCode: strOrNull(r.rematch_code),
      rematchRoomId: strOrNull(r.rematch_room_id),
    };
  }

  insertRoom(roomId: string, dictVersion: string, rulesVersion: string, cardId: CardId, now: number): void {
    this.s.insertRoom.run(roomId, dictVersion, rulesVersion, cardId, now);
  }

  setJoined(roomId: string, seat: Seat): void {
    (seat === 'A' ? this.s.setJoinedA : this.s.setJoinedB).run(roomId);
  }

  setCard(roomId: string, cardId: CardId): void {
    this.s.setCard.run(cardId, roomId);
  }

  setReady(roomId: string, seat: Seat, ready: boolean): void {
    (seat === 'A' ? this.s.setReadyA : this.s.setReadyB).run(ready ? 1 : 0, roomId);
  }

  start(roomId: string, startedAt: number, endsAt: number): void {
    expectOne(this.s.start.run(startedAt, endsAt, roomId).changes, '시작');
  }

  /** next_seq를 하나 올린다(낙관적 확인: 읽은 값과 같을 때만) */
  takeSeq(roomId: string, seq: number): void {
    expectOne(this.s.bumpSeq.run(roomId, seq).changes, '순번');
  }

  /** 옛 방에 새 판 코드·방 id를 기록한다(이전 기록은 덮어쓴다. 존재 확인은 호출자가 먼저 한다) */
  setRematch(roomId: string, code: string, newRoomId: string): boolean {
    return Number(this.s.setRematch.run(code, newRoomId, roomId).changes) === 1;
  }

  /** 새 판으로 roomId를 가리키는 옛 방들 */
  roomsRematchingTo(roomId: string): string[] {
    return this.s.roomsRematchingTo.all(roomId).map((r) => String(r.room_id));
  }

  /** roomId를 새 판으로 가리키던 옛 방들의 새 판 정보를 비운다 */
  clearRematchTo(roomId: string): void {
    this.s.clearRematchTo.run(roomId);
  }

  /** 이 방의 새 판 정보를 비운다 */
  clearRematch(roomId: string): void {
    this.s.clearRematch.run(roomId);
  }

  finish(
    roomId: string,
    endedAt: number,
    reason: EndReason,
    endedBy: Seat | null,
    purgeAt: number,
    aggregateJson: string,
  ): void {
    expectOne(this.s.finish.run(endedAt, reason, endedBy, purgeAt, aggregateJson, roomId).changes, '종료');
  }

  expiredRoomIds(now: number): string[] {
    return this.s.expiredRooms.all(now).map((r) => String(r.room_id));
  }

  purgeableRoomIds(now: number, lobbyCreatedBefore: number): string[] {
    return this.s.purgeRooms.all(now, lobbyCreatedBefore).map((r) => String(r.room_id));
  }

  insertBalances(roomId: string, lexemeIds: readonly string[], a: number, b: number): void {
    for (const id of lexemeIds) this.s.insertBalance.run(roomId, id, a, b);
  }

  balances(roomId: string): Map<string, { A: number; B: number }> {
    const m = new Map<string, { A: number; B: number }>();
    for (const r of this.s.balances.all(roomId)) m.set(String(r.lexeme_id), { A: num(r.a), B: num(r.b) });
    return m;
  }

  balance(roomId: string, lexemeId: string): { A: number; B: number } | null {
    const r = this.s.balance.get(roomId, lexemeId);
    return r ? { A: num(r.a), B: num(r.b) } : null;
  }

  /** 잔액 이동. CHECK 제약이 음수·총량 변화를 막는다(위반 시 예외 → core가 전체 롤백) */
  move(roomId: string, lexemeId: string, count: number, from: Seat): void {
    const st = from === 'A' ? this.s.moveAtoB : this.s.moveBtoA;
    expectOne(st.run(count, count, roomId, lexemeId).changes, '잔액');
  }

  insertLedger(
    roomId: string,
    seq: number,
    commandId: string,
    dictVersion: string,
    lexemeId: string,
    count: number,
    from: Seat,
    to: Seat,
  ): void {
    this.s.insertLedger.run(roomId, seq, commandId, dictVersion, lexemeId, count, from, to);
  }

  ledger(roomId: string): LedgerRow[] {
    return this.s.ledger.all(roomId).map((r) => ({
      seq: num(r.seq),
      lexemeId: String(r.lexeme_id),
      count: num(r.count),
      from: String(r.from_seat) as Seat,
      to: String(r.to_seat) as Seat,
    }));
  }

  insertMessage(
    roomId: string,
    seq: number,
    sender: Seat,
    text: string,
    moves: MoveLine[],
    at: number,
    commandId: string,
  ): void {
    this.s.insertMessage.run(roomId, seq, sender, text, JSON.stringify(moves), at, commandId);
  }

  messages(roomId: string): MessageRow[] {
    return this.s.messages.all(roomId).map((r) => ({
      seq: num(r.seq),
      sender: String(r.sender) as Seat,
      text: String(r.text),
      moves: JSON.parse(String(r.moves_json)) as MoveLine[],
      at: num(r.at),
      commandId: String(r.command_id),
      acked: num(r.acked) === 1,
    }));
  }

  message(roomId: string, seq: number): { seq: number; sender: Seat; acked: boolean } | null {
    const r = this.s.message.get(roomId, seq);
    return r ? { seq: num(r.seq), sender: String(r.sender) as Seat, acked: num(r.acked) === 1 } : null;
  }

  ack(roomId: string, seq: number): void {
    this.s.ackMessage.run(roomId, seq);
  }

  messageCounts(roomId: string): { A: number; B: number } {
    const out = { A: 0, B: 0 };
    for (const r of this.s.messageCounts.all(roomId)) {
      const s = String(r.sender);
      if (s === 'A' || s === 'B') out[s] = num(r.n);
    }
    return out;
  }

  signals(roomId: string): Partial<Record<Seat, SignalRow>> {
    const out: Partial<Record<Seat, SignalRow>> = {};
    for (const r of this.s.signals.all(roomId)) {
      const seat = String(r.seat) as Seat;
      out[seat] = { seat, lexemeId: String(r.lexeme_id), at: num(r.at), hidden: num(r.hidden) === 1 };
    }
    return out;
  }

  insertSignal(roomId: string, seat: Seat, lexemeId: string, at: number, hidden = false): void {
    this.s.insertSignal.run(roomId, seat, lexemeId, at, hidden ? 1 : 0);
  }

  deleteSignal(roomId: string, seat: Seat): void {
    this.s.deleteSignal.run(roomId, seat);
  }

  hideSignal(roomId: string, seat: Seat): void {
    this.s.hideSignal.run(roomId, seat);
  }

  /** 받은 사람이 숨긴 (요청자 좌석, 낱말)을 그 판 동안 기억한다(9.1 S9) */
  rememberHide(roomId: string, requester: Seat, lexemeId: string): void {
    this.s.rememberHide.run(roomId, requester, lexemeId);
  }

  isHidden(roomId: string, requester: Seat, lexemeId: string): boolean {
    return this.s.isHidden.get(roomId, requester, lexemeId) !== undefined;
  }

  /** 종료 즉시 지울 행: 원문·원장·손 내밀기(숨김 기록 포함)·잔액 */
  deleteLiveRows(roomId: string): void {
    this.s.delMessages.run(roomId);
    this.s.delLedger.run(roomId);
    this.s.delSignals.run(roomId);
    this.s.delHides.run(roomId);
    this.s.delBalances.run(roomId);
  }

  /** 방의 모든 wm_ 행 삭제. 이 방을 새 판으로 가리키던 옛 방의 새 판 정보도 비운다 */
  purge(roomId: string): void {
    this.deleteLiveRows(roomId);
    this.s.delRoom.run(roomId);
    this.s.clearRematchTo.run(roomId);
  }
}

function expectOne(changes: number | bigint, what: string): void {
  if (Number(changes) !== 1) throw new Error(`wm 저장소 갱신 실패(${what})`);
}
