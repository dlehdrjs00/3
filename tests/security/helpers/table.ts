/**
 * 실서버(WebSocket) 위에서 한 판을 진행하는 시험 운전기.
 * 좌석마다 연결이 바뀌어도(재접속) 받은 메시지를 좌석 단위로 모아 둔다 → 누출 검사 대상.
 * 운전 판단(누구 차례인지, 합법 창 등)은 서버 내부 스냅샷을 읽는다(시험 전용, 클라이언트에는 안 감).
 */
import { randomUUID } from 'node:crypto';
import { devilsEditAdapter } from '@de/devils-edit/adapter';
import type { GameState, GameView, Role } from '../../../packages/devils-edit/src/types';
import type { SecServer } from './server';
import { SecClient, type Msg } from './ws-client';

export const GAME_ID = 'devils-edit';

export class Seat {
  clients: SecClient[] = [];
  seatId = '';
  key = '';
  roomId = '';
  roomCode = '';
  constructor(
    readonly label: string,
    readonly nickname: string,
  ) {}
  get client(): SecClient {
    return this.clients[this.clients.length - 1]!;
  }
  /** 이 좌석이 모든 연결에서 받은 메시지(시간순) */
  messages(): Msg[] {
    return this.clients.flatMap((c) => c.messages);
  }
}

let reqSeq = 0;
export const newReqId = () => `r${++reqSeq}`;
export const newCommandId = () => randomUUID().replace(/-/g, '').slice(0, 24);

export async function createRoom(server: SecServer, seat: Seat): Promise<Msg> {
  const c = await SecClient.connect(server.url, seat.label);
  seat.clients.push(c);
  const reqId = newReqId();
  c.send({ t: 'create', reqId, gameId: GAME_ID, nickname: seat.nickname });
  const m = await c.waitFor((x) => (x.t === 'joined' || x.t === 'join-error') && x.reqId === reqId);
  if (m.t !== 'joined') throw new Error(`create 실패: ${JSON.stringify(m)}`);
  seat.seatId = m.result.seatId;
  seat.key = m.result.reconnectKey;
  seat.roomId = m.result.roomId;
  seat.roomCode = m.result.roomCode;
  return m;
}

export async function joinRoom(server: SecServer, seat: Seat, roomCode: string): Promise<Msg> {
  const c = await SecClient.connect(server.url, seat.label);
  seat.clients.push(c);
  const reqId = newReqId();
  c.send({ t: 'join', reqId, gameId: GAME_ID, roomCode, nickname: seat.nickname });
  const m = await c.waitFor((x) => (x.t === 'joined' || x.t === 'join-error') && x.reqId === reqId);
  if (m.t !== 'joined') throw new Error(`join 실패: ${JSON.stringify(m)}`);
  seat.seatId = m.result.seatId;
  seat.key = m.result.reconnectKey;
  seat.roomId = m.result.roomId;
  seat.roomCode = m.result.roomCode;
  return m;
}

export class Table {
  readonly seats: Seat[] = [];
  constructor(readonly server: SecServer) {}

  static async open(server: SecServer, nicknames: string[]): Promise<Table> {
    const t = new Table(server);
    const host = new Seat('p0', nicknames[0]!);
    await createRoom(server, host);
    t.seats.push(host);
    for (let i = 1; i < nicknames.length; i++) {
      const s = new Seat(`p${i}`, nicknames[i]!);
      await joinRoom(server, s, host.roomCode);
      t.seats.push(s);
    }
    await t.settle();
    return t;
  }

  get host(): Seat {
    return this.seats[0]!;
  }
  get roomId(): string {
    return this.host.roomId;
  }

  state(): GameState {
    const snap = this.server.app.manager.snapshot(GAME_ID, this.roomId);
    if (!snap) throw new Error('방 스냅샷 없음');
    return snap.state as GameState;
  }
  version(): number {
    return this.server.app.manager.snapshot(GAME_ID, this.roomId)!.version;
  }
  now(): number {
    return this.server.app.manager.now();
  }
  /** 운전 판단용 뷰(서버 내부 계산 — 시험 전용) */
  viewOf(seat: Seat): GameView {
    return devilsEditAdapter.view(this.state(), seat.seatId, this.now());
  }
  seatOfRole(role: Role | 'J1' | 'J2' | 'J3'): Seat {
    const r = this.state().round!;
    let id: string;
    if (role === 'A' || role === 'B') id = r.roles[role];
    else id = r.jurors[Number(role.slice(1)) - 1]!;
    const s = this.seats.find((x) => x.seatId === id);
    if (!s) throw new Error(`좌석 없음: ${role}`);
    return s;
  }

  /** 모든 접속 좌석이 서버가 보낸 앞선 메시지를 다 받을 때까지 */
  async settle(): Promise<void> {
    await Promise.all(this.seats.filter((s) => s.clients.length && !s.client.isClosed).map((s) => s.client.settle()));
  }

  /** 명령 전송 → 영수증 */
  async cmd(
    seat: Seat,
    type: string,
    payload: unknown = {},
    opts: { expectedVersion?: number; commandId?: string; envelope?: Record<string, unknown> } = {},
  ): Promise<Msg> {
    const commandId = opts.commandId ?? newCommandId();
    const envelope = {
      gameId: GAME_ID,
      roomId: seat.roomId,
      commandId,
      expectedVersion: opts.expectedVersion ?? this.version(),
      type,
      payload,
      ...(opts.envelope ?? {}),
    };
    seat.client.send({ t: 'command', envelope });
    const m = await seat.client.waitFor((x) => x.t === 'receipt' && x.receipt.commandId === String(envelope.commandId).slice(0, 64));
    await this.settle();
    return m.receipt as Msg;
  }

  async mustAccept(seat: Seat, type: string, payload: unknown = {}): Promise<Msg> {
    const r = await this.cmd(seat, type, payload);
    if (r.status !== 'accepted') throw new Error(`${seat.label} ${type} 거절: ${JSON.stringify(r).slice(0, 400)}`);
    return r;
  }

  async exportOf(seat: Seat): Promise<Msg | null> {
    const reqId = newReqId();
    seat.client.send({ t: 'export', reqId });
    const m = await seat.client.waitFor((x) => x.t === 'export' && x.reqId === reqId);
    return m.data as Msg | null;
  }

  /** 연결을 끊고 새 연결로 resume (같은 좌석) */
  async reconnect(seat: Seat): Promise<Msg> {
    await seat.client.close();
    await this.settleOthers(seat);
    const c = await SecClient.connect(this.server.url, seat.label);
    seat.clients.push(c);
    const reqId = newReqId();
    c.send({ t: 'resume', reqId, gameId: GAME_ID, roomId: seat.roomId, seatId: seat.seatId, reconnectKey: seat.key });
    const m = await c.waitFor((x) => (x.t === 'joined' || x.t === 'join-error') && x.reqId === reqId);
    if (m.t !== 'joined') throw new Error(`resume 실패: ${JSON.stringify(m)}`);
    await this.settle();
    return m;
  }

  private async settleOthers(except: Seat): Promise<void> {
    await Promise.all(this.seats.filter((s) => s !== except && s.clients.length && !s.client.isClosed).map((s) => s.client.settle()));
  }

  async advanceTo(at: number): Promise<void> {
    this.server.ft!.advanceTo(at);
    await this.settle();
  }

  /* ───────── 판 진행 ───────── */

  async startGame(): Promise<void> {
    await this.mustAccept(this.host, 'start');
  }

  async readyBoth(): Promise<void> {
    await this.mustAccept(this.seatOfRole('A'), 'ready', { ready: true });
    await this.mustAccept(this.seatOfRole('B'), 'ready', { ready: true });
    const d = this.state().round!.debate!;
    await this.advanceTo(d.startedAt);
  }

  turnOpenAt(t: number): number {
    const d = this.state().round!.debate!;
    return d.startedAt + t * d.turnMs;
  }

  speakerOf(t: number): Role {
    const first = this.state().round!.debate!.firstSpeaker;
    return t % 2 === 0 ? first : first === 'A' ? 'B' : 'A';
  }

  /** 턴 t가 열리는 시각까지 진행(앞 턴 마감 처리 포함) */
  async openTurn(t: number): Promise<void> {
    await this.advanceTo(Math.max(this.now(), this.turnOpenAt(t)));
    const idx = this.state().round!.debate!.turnIndex;
    if (idx !== t) throw new Error(`턴 ${t}을 기대했는데 turnIndex=${idx}`);
  }

  /** 턴 t 묶음 payload(제출하지 않음) */
  linesFor(t: number, spec: Array<'answer' | 'question' | 'free'>, freeTexts: string[] = []): unknown[] {
    const d = this.state().round!.debate!;
    const role = this.speakerOf(t);
    const seat = this.seatOfRole(role);
    const view = this.viewOf(seat);
    const mine = view.round!.secret!.myQuestions.filter((q) => !q.neutral);
    let qi = d.questionsAsked[role];
    let fi = 0;
    return spec.map((k) => {
      if (k === 'answer') return { kind: 'answer' };
      if (k === 'question') return { kind: 'question', questionId: mine[qi++ % mine.length]!.id };
      return { kind: 'free', text: freeTexts[fi++] ?? markerFor(t, fi - 1) };
    });
  }

  /**
   * 턴 t의 발언자로 묶음 제출(턴 t가 열릴 때까지 시계를 진행).
   * spec: 'answer' | 'question' | 'free' 나열. free는 표식 문자열(markerFor)로, question은 내 카드에서 순서대로.
   */
  async playTurn(t: number, spec: Array<'answer' | 'question' | 'free'>, freeTexts: string[] = []): Promise<Msg> {
    await this.openTurn(t);
    const seat = this.seatOfRole(this.speakerOf(t));
    return this.mustAccept(seat, 'submitTurn', { turnIndex: t, lines: this.linesFor(t, spec, freeTexts) });
  }

  /** 턴 t를 제출하지 않고 마감(자동 확정)까지 보낸다 */
  async timeoutTurn(t: number): Promise<void> {
    await this.openTurn(t);
    await this.advanceTo(this.turnOpenAt(t + 1));
  }

  /** 공방 종료(12턴 마감)까지 */
  async finishDebate(): Promise<void> {
    await this.advanceTo(this.turnOpenAt(12));
  }
}

/** 턴 t의 k번째 자유 줄 표식 (고유, 15자 이내) */
export function markerFor(t: number, k: number): string {
  return `표식${String(t).padStart(2, '0')}${k}끝`;
}
