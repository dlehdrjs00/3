/**
 * 테스트 전용 더미 게임 어댑터 (실제 게임 엔진 없이 room-core를 검증한다).
 *
 * - 카운터: 'inc' 명령으로 증가(payload.by, 기본 1). 적용된 명령은 ops에 기록(op 이름 + 실제 발신 좌석).
 * - 좌석별 비밀 문자열: 각 좌석의 뷰에는 자기 비밀만 들어간다. 다른 좌석의 비밀은 절대 뷰에 없다.
 * - 타이머: 'start' 후 tickMs마다 tick으로 ticks가 증가한다(nextWakeAt = timer.nextAt).
 * - 로비 정원: capacity(기본 maxSeats). 시작 후에는 canJoin이 join-closed.
 * - 'fail' → ok:false, 'boom' → throw (입력 상태를 일부러 변경한 뒤 던진다), 'whoami' → 결과에 발신 좌석.
 */
import type { GameAdapter, JoinErrorCode } from '../../src/contract';

export interface DummySeat {
  seatId: string;
  nickname: string;
  secret: string;
  connected: boolean;
}

export interface DummyState {
  roomCode: string;
  seed: string;
  phase: 'lobby' | 'playing';
  hostSeatId: string;
  counter: number;
  ops: Array<{ op: string; by: string }>;
  seats: DummySeat[];
  timer: { nextAt: number | null; ticks: number };
}

export interface DummyView {
  phase: DummyState['phase'];
  counter: number;
  ticks: number;
  me: { seatId: string; nickname: string; secret: string } | null;
  others: Array<{ seatId: string; nickname: string; connected: boolean }>;
  opsCount: number;
}

export interface DummyOptions {
  gameId?: string;
  maxSeats?: number;
  minSeats?: number;
  capacity?: number;
  tickMs?: number;
  retentionMs?: number;
  withExport?: boolean;
}

/** 좌석의 비밀 문자열. 테스트가 메시지 캡처에서 이 값을 찾아 누출을 검사한다. */
export function secretFor(seatId: string): string {
  return `TOP-SECRET-${seatId}-비밀`;
}

export function createDummyAdapter(opts: DummyOptions = {}): GameAdapter<DummyState, DummyView> & {
  calls: { command: number; tick: number };
} {
  const gameId = opts.gameId ?? 'dummy';
  const maxSeats = opts.maxSeats ?? 4;
  const capacity = opts.capacity ?? maxSeats;
  const tickMs = opts.tickMs ?? 1_000;
  const calls = { command: 0, tick: 0 };

  const adapter: GameAdapter<DummyState, DummyView> & { calls: typeof calls } = {
    gameId,
    minSeats: opts.minSeats ?? 1,
    maxSeats,
    retentionMs: opts.retentionMs ?? 60 * 60 * 1000,
    calls,

    createState(ctx) {
      return {
        roomCode: ctx.roomCode,
        seed: ctx.seed,
        phase: 'lobby',
        hostSeatId: ctx.hostSeatId,
        counter: 0,
        ops: [],
        seats: [{ seatId: ctx.hostSeatId, nickname: ctx.hostNickname, secret: secretFor(ctx.hostSeatId), connected: false }],
        timer: { nextAt: null, ticks: 0 },
      };
    },

    canJoin(state): { ok: true } | { ok: false; code: JoinErrorCode; message: string } {
      if (state.phase !== 'lobby') return { ok: false, code: 'join-closed', message: '이미 시작했어요.' };
      if (state.seats.length >= capacity) return { ok: false, code: 'room-full', message: '정원이 찼어요.' };
      return { ok: true };
    },

    join(state, seat) {
      return {
        ...state,
        seats: [...state.seats, { seatId: seat.seatId, nickname: seat.nickname, secret: secretFor(seat.seatId), connected: false }],
      };
    },

    presence(state, seatId, connected) {
      const seat = state.seats.find((s) => s.seatId === seatId);
      if (!seat || seat.connected === connected) return null;
      return { ...state, seats: state.seats.map((s) => (s.seatId === seatId ? { ...s, connected } : s)) };
    },

    command(state, seatId, type, payload, now) {
      calls.command++;
      const p = (payload ?? {}) as Record<string, unknown>;
      switch (type) {
        case 'inc': {
          const by = typeof p.by === 'number' ? p.by : 1;
          const op = typeof p.op === 'string' ? p.op : `inc-${state.ops.length}`;
          return {
            ok: true,
            state: { ...state, counter: state.counter + by, ops: [...state.ops, { op, by: seatId }] },
            result: { counter: state.counter + by },
          };
        }
        case 'start': {
          if (seatId !== state.hostSeatId) return { ok: false, code: 'not-host', message: '방장만 시작할 수 있어요.' };
          if (state.phase !== 'lobby') return { ok: false, code: 'already-started', message: '이미 시작했어요.' };
          return { ok: true, state: { ...state, phase: 'playing', timer: { nextAt: now + tickMs, ticks: 0 } } };
        }
        case 'whoami':
          return { ok: true, state: { ...state, ops: [...state.ops, { op: 'whoami', by: seatId }] }, result: { seatId } };
        case 'fail':
          return { ok: false, code: 'nope', message: '일부러 거절했어요.' };
        case 'boom': {
          // 순수 함수 계약 위반 + 예외: room-core가 상태를 되돌리는지 확인한다.
          (state as { counter: number }).counter = -999;
          throw new Error('일부러 던진 예외');
        }
        default:
          return { ok: false, code: 'unknown-command', message: `알 수 없는 명령: ${type}` };
      }
    },

    tick(state, now) {
      calls.tick++;
      const at = state.timer.nextAt;
      if (at == null || now < at) return null;
      const steps = Math.floor((now - at) / tickMs) + 1;
      return { ...state, timer: { nextAt: at + steps * tickMs, ticks: state.timer.ticks + steps } };
    },

    nextWakeAt(state) {
      return state.timer.nextAt;
    },

    view(state, seatId): DummyView {
      const me = state.seats.find((s) => s.seatId === seatId);
      return {
        phase: state.phase,
        counter: state.counter,
        ticks: state.timer.ticks,
        me: me ? { seatId: me.seatId, nickname: me.nickname, secret: me.secret } : null,
        others: state.seats
          .filter((s) => s.seatId !== seatId)
          .map((s) => ({ seatId: s.seatId, nickname: s.nickname, connected: s.connected })),
        opsCount: state.ops.length,
      };
    },
  };
  if (opts.withExport !== false) {
    adapter.exportFor = (state, seatId) => {
      const me = state.seats.find((s) => s.seatId === seatId);
      return { counter: state.counter, mine: me?.secret ?? null };
    };
  }
  return adapter;
}
