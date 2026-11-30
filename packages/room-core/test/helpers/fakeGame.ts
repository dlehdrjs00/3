/**
 * 테스트용 가짜 게임 — 좌석별 비밀 값을 가진 작은 계수기 게임.
 * room-core 와 apps/server 테스트가 함께 쓴다.
 *  - 좌석 red / blue. 각 좌석은 자기 비밀(secret)과 자기 쪽지(note)만 본다.
 *  - 명령: inc {by:1~10} · whisper {text} · boom(어댑터 예외) · mutateThenReject(제자리 변경 후 거부)
 */
import type { GameAdapter } from '../../src/adapter.ts';

export interface SecretState {
  seed: number;
  mode: 'normal' | 'hard';
  counter: number;
  secrets: Record<string, string>;
  notes: Record<string, string>;
  log: string[];
}

export interface SecretView {
  seatId: string;
  roomId: string;
  roomCode: string;
  version: number;
  mode: string;
  counter: number;
  mySecret: string;
  myNote: string | null;
  log: string[];
  presence: Record<string, { claimed: boolean; connected: boolean }>;
}

export const SEATS = ['red', 'blue'] as const;

/** 좌석 비밀 문자열 — 원문 메시지에서 찾아보기 쉽게 고유한 꼴로 */
export function secretFor(seed: number, seatId: string): string {
  return `${seatId.toUpperCase()}-비밀-${seed.toString(16).padStart(8, '0')}`;
}

export function makeSecretGame(gameId = 'test-secret', opts: { retentionMs?: number } = {}): GameAdapter<SecretState, SecretView> {
  return {
    gameId,
    seats: SEATS,
    retentionMs: opts.retentionMs,
    createState({ seed, options }) {
      const secrets: Record<string, string> = {};
      for (const s of SEATS) secrets[s] = secretFor(seed, s);
      return { seed, mode: options.mode === 'hard' ? 'hard' : 'normal', counter: 0, secrets, notes: {}, log: [] };
    },
    apply(state, seatId, command) {
      const payload = (command.payload ?? {}) as Record<string, unknown>;
      switch (command.type) {
        case 'inc': {
          const by = payload.by;
          if (typeof by !== 'number' || !Number.isInteger(by) || by < 1 || by > 10) {
            return { ok: false, code: 'invalid_payload', message: '1~10 사이 정수만 더할 수 있다.', details: { by } };
          }
          return {
            ok: true,
            state: { ...state, counter: state.counter + by, log: [...state.log, `${seatId}+${by}`] },
            events: [`${seatId} 가 ${by} 올렸다`],
          };
        }
        case 'whisper': {
          const text = payload.text;
          if (typeof text !== 'string') return { ok: false, code: 'invalid_payload', message: '쪽지는 글이어야 한다.' };
          return { ok: true, state: { ...state, notes: { ...state.notes, [seatId]: text } } };
        }
        case 'boom':
          throw new Error('가짜 게임 폭발');
        case 'mutateThenReject':
          state.counter = 999; // 규칙 위반 어댑터 흉내 — 저장본은 안전해야 한다
          return { ok: false, code: 'nope', message: '거부' };
        default:
          return { ok: false, code: 'unknown_command', message: `모르는 명령: ${command.type}` };
      }
    },
    view(state, seatId, meta) {
      return {
        seatId,
        roomId: meta.roomId,
        roomCode: meta.roomCode,
        version: meta.version,
        mode: state.mode,
        counter: state.counter,
        mySecret: state.secrets[seatId]!,
        myNote: state.notes[seatId] ?? null,
        log: state.log,
        presence: meta.presence,
      };
    },
    normalizeOptions(options) {
      const out: Record<string, unknown> = {};
      for (const [key, v] of Object.entries(options)) {
        if (key === 'claimAll') {
          if (typeof v !== 'boolean') throw new Error('claimAll 은 참/거짓');
          out.claimAll = v;
        } else if (key === 'mode') {
          if (v !== 'normal' && v !== 'hard') throw new Error('mode 는 normal/hard');
          out.mode = v;
        } else {
          throw new Error(`모르는 옵션: ${key}`);
        }
      }
      return out;
    },
  };
}

/** 되감을 수 있는 결정론 난수원 (xorshift32) */
export function seqRandom(seed = 0x9e3779b9) {
  let x = seed >>> 0 || 1;
  const fn = (n: number): Uint8Array => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      x ^= x << 13;
      x >>>= 0;
      x ^= x >>> 17;
      x ^= x << 5;
      x >>>= 0;
      out[i] = x & 0xff;
    }
    return out;
  };
  return Object.assign(fn, {
    reset(s = seed) {
      x = s >>> 0 || 1;
    },
  });
}

/** 수동으로 돌리는 시계 */
export function manualClock(start = 1_700_000_000_000) {
  let t = start;
  return Object.assign(() => t, {
    advance(ms: number) {
      t += ms;
    },
    set(v: number) {
      t = v;
    },
  });
}
