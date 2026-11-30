/**
 * MemoryStore — 테스트·임시 실행용 메모리 저장소. [담당: 방 서버 작업자]
 * 모든 키는 (gameId, roomId) 네임스페이스. 넣고 꺼낼 때 복사해 바깥에서 바꿔도 저장 내용이 변하지 않는다.
 */
import type { Receipt } from './protocol.ts';
import type { RoomRecord, RoomStore, SeatRecord } from './store.ts';

const SEP = '\u0000';
const k = (...parts: string[]) => parts.join(SEP);

function copyRoom(r: RoomRecord): RoomRecord {
  return { ...r, options: structuredClone(r.options) };
}
/** SQLite 저장소와 같은 규칙: 영수증은 JSON 으로 저장한다(BigInt·순환은 오류, 함수는 버림) */
function copyReceipt(r: Receipt): Receipt {
  const { duplicate: _dup, ...rest } = r; // 전송 시 덧붙이는 표시 — 저장하지 않는다
  return JSON.parse(JSON.stringify(rest)) as Receipt;
}

export class MemoryStore implements RoomStore {
  private rooms = new Map<string, RoomRecord>();
  private codes = new Map<string, string>();
  /** (gameId, 생성 claimNonce 해시) → roomId */
  private nonces = new Map<string, string>();
  private seats = new Map<string, SeatRecord>();
  private receipts = new Map<string, Receipt>();

  insertRoom(room: RoomRecord): void {
    const rk = k(room.gameId, room.roomId);
    const ck = k(room.gameId, room.roomCode);
    if (this.rooms.has(rk)) throw new Error(`이미 있는 방: ${room.gameId}/${room.roomId}`);
    if (this.codes.has(ck)) throw new Error(`이미 쓰는 방 코드: ${room.gameId}/${room.roomCode}`);
    const nonce = room.claimNonceHash ?? null;
    const nk = nonce === null ? null : k(room.gameId, nonce);
    if (nk !== null && this.nonces.has(nk)) throw new Error(`이미 쓴 claimNonce: ${room.gameId}`);
    this.rooms.set(rk, copyRoom({ ...room, claimNonceHash: nonce }));
    this.codes.set(ck, room.roomId);
    if (nk !== null) this.nonces.set(nk, room.roomId);
  }

  getRoom(gameId: string, roomId: string): RoomRecord | null {
    const r = this.rooms.get(k(gameId, roomId));
    return r ? copyRoom(r) : null;
  }

  getRoomByCode(gameId: string, roomCode: string): RoomRecord | null {
    const id = this.codes.get(k(gameId, roomCode));
    return id === undefined ? null : this.getRoom(gameId, id);
  }

  getRoomByClaimNonce(gameId: string, claimNonceHash: string): RoomRecord | null {
    const id = this.nonces.get(k(gameId, claimNonceHash));
    return id === undefined ? null : this.getRoom(gameId, id);
  }

  claimSeat(seat: SeatRecord): boolean {
    if (!this.rooms.has(k(seat.gameId, seat.roomId))) return false;
    const sk = k(seat.gameId, seat.roomId, seat.seatId);
    if (this.seats.has(sk)) return false;
    this.seats.set(sk, { ...seat, claimNonceHash: seat.claimNonceHash ?? null });
    return true;
  }

  rekeySeat(args: { gameId: string; roomId: string; seatId: string; claimNonceHash: string; keyHash: string }): boolean {
    const sk = k(args.gameId, args.roomId, args.seatId);
    const seat = this.seats.get(sk);
    if (!seat || seat.claimNonceHash == null || seat.claimNonceHash !== args.claimNonceHash) return false;
    this.seats.set(sk, { ...seat, keyHash: args.keyHash });
    return true;
  }

  getSeat(gameId: string, roomId: string, seatId: string): SeatRecord | null {
    const s = this.seats.get(k(gameId, roomId, seatId));
    return s ? { ...s } : null;
  }

  listSeats(gameId: string, roomId: string): SeatRecord[] {
    const prefix = k(gameId, roomId) + SEP;
    const out: SeatRecord[] = [];
    for (const [key, s] of this.seats) if (key.startsWith(prefix)) out.push({ ...s });
    return out.sort((a, b) => a.claimedAt - b.claimedAt || (a.seatId < b.seatId ? -1 : a.seatId > b.seatId ? 1 : 0));
  }

  getReceipt(gameId: string, roomId: string, seatId: string, commandId: string): Receipt | null {
    const r = this.receipts.get(k(gameId, roomId, seatId, commandId));
    return r ? copyReceipt(r) : null;
  }

  putReceipt(gameId: string, roomId: string, receipt: Receipt): void {
    const key = k(gameId, roomId, receipt.seatId, receipt.commandId);
    if (this.receipts.has(key)) return; // 처음 영수증이 이긴다
    this.receipts.set(key, copyReceipt(receipt));
  }

  commit(args: {
    gameId: string;
    roomId: string;
    expectedVersion: number;
    nextVersion: number;
    stateJson: string;
    receipt: Receipt;
    now: number;
  }): boolean {
    const rk = k(args.gameId, args.roomId);
    const room = this.rooms.get(rk);
    if (!room || room.version !== args.expectedVersion) return false;
    const key = k(args.gameId, args.roomId, args.receipt.seatId, args.receipt.commandId);
    if (this.receipts.has(key)) return false; // 같은 명령이 이미 처리됨
    // 실패할 수 있는 일(영수증 직렬화)을 먼저 끝낸다 — 그 뒤로는 던지지 않으므로 부분 커밋이 없다
    const stored = copyReceipt(args.receipt);
    // 단일 스레드라 여기서부터는 끼어들 수 없다 — 상태·버전·영수증을 함께 바꾼다
    this.rooms.set(rk, { ...room, stateJson: args.stateJson, version: args.nextVersion, updatedAt: args.now });
    this.receipts.set(key, stored);
    return true;
  }

  /** 보관 기한이 `before` 보다 이전에 끝난 방을 지운다 (좌석·영수증 포함). 지운 방 수 */
  purgeExpired(before: number): number {
    let n = 0;
    for (const [rk, room] of this.rooms) {
      if (room.expiresAt === null || room.expiresAt >= before) continue;
      this.rooms.delete(rk);
      this.codes.delete(k(room.gameId, room.roomCode));
      if (room.claimNonceHash != null) this.nonces.delete(k(room.gameId, room.claimNonceHash));
      const prefix = rk + SEP;
      for (const key of [...this.seats.keys()]) if (key.startsWith(prefix)) this.seats.delete(key);
      for (const key of [...this.receipts.keys()]) if (key.startsWith(prefix)) this.receipts.delete(key);
      n += 1;
    }
    return n;
  }

  close(): void {
    /* 메모리 저장소는 닫을 것이 없다 */
  }
}
