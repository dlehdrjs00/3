/**
 * 클라이언트 세션 저장소 (팀장 고정).
 * 화면 컴포넌트는 useSession() 으로 읽고, actions.* 로만 서버와 대화한다.
 * 1인 연습은 좌석 두 개(과거·미래)를 소켓 두 개로 동시에 잡고 activeSeat 로 교대한다.
 */
import { useEffect, useState } from 'preact/hooks';
import { GAME_ID, type CommandType, type GameView, type Role } from '@cage/game';
import { RoomClient, defaultWsUrl, type CommandResult, type ConnState, type SeatTicket } from '../net/roomClient.ts';
import type { Presence } from '@cage/room-core';

export type Mode = 'lobby' | 'seat' | 'practice';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'warn' | 'bad';
}

export interface SessionState {
  mode: Mode;
  activeSeat: Role | null;
  roomCode: string | null;
  views: Partial<Record<Role, GameView>>;
  conn: Partial<Record<Role, ConnState>>;
  presence: Presence;
  busy: boolean;
  toasts: Toast[];
  savedTickets: SeatTicket[];
  lobbyError: string | null;
}

const STORAGE_KEY = `${GAME_ID}:tickets:v1`;

function loadTickets(): SeatTicket[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const arr = raw ? (JSON.parse(raw) as SeatTicket[]) : [];
    return Array.isArray(arr) ? arr.filter((t) => t && t.gameId === GAME_ID).slice(0, 8) : [];
  } catch {
    return [];
  }
}
function saveTickets(list: SeatTicket[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    /* 저장 불가 환경 무시 */
  }
}

let state: SessionState = {
  mode: 'lobby',
  activeSeat: null,
  roomCode: null,
  views: {},
  conn: {},
  presence: {},
  busy: false,
  toasts: [],
  savedTickets: typeof localStorage !== 'undefined' ? loadTickets() : [],
  lobbyError: null,
};
const listeners = new Set<() => void>();
const clients: Partial<Record<Role, RoomClient<GameView>>> = {};
let toastSeq = 0;

function set(patch: Partial<SessionState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function getSession(): SessionState {
  return state;
}

export function useSession(): SessionState {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return state;
}

export function toast(text: string, tone: Toast['tone'] = 'info') {
  const id = ++toastSeq;
  set({ toasts: [...state.toasts, { id, text, tone }].slice(-4) });
  setTimeout(() => set({ toasts: state.toasts.filter((t) => t.id !== id) }), 5200);
}

function rememberTicket(t: SeatTicket) {
  const list = [t, ...state.savedTickets.filter((x) => !(x.roomId === t.roomId && x.seatId === t.seatId))];
  saveTickets(list);
  set({ savedTickets: list });
}

export function forgetTicket(t: SeatTicket) {
  const list = state.savedTickets.filter((x) => !(x.roomId === t.roomId && x.seatId === t.seatId));
  saveTickets(list);
  set({ savedTickets: list });
}

function bind(role: Role, client: RoomClient<GameView>) {
  clients[role] = client;
  client.onView(({ view }) => set({ views: { ...state.views, [role]: view } }));
  client.onState((s) => set({ conn: { ...state.conn, [role]: s } }));
  client.onPresence((p) => set({ presence: p }));
  client.onError((e) => toast(`${e.message}`, 'bad'));
}

function wsUrl(): string {
  const override = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('ws') : null;
  return override ?? defaultWsUrl();
}

/** 서버에 닿지 않으면 RoomClient 는 계속 재연결한다 — 로비 동작은 이 시간 안에 끝나지 않으면 포기하고 소켓을 닫는다. */
const LOBBY_TIMEOUT_MS = 10000;

function withTimeout<T>(p: Promise<T>, onTimeout: () => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout();
      reject(Object.assign(new Error('timeout'), { code: 'connect_timeout' }));
    }, LOBBY_TIMEOUT_MS);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** 실패한 로비 시도의 소켓을 정리한다 */
function drop(...roles: Role[]) {
  for (const r of roles) {
    clients[r]?.close();
    delete clients[r];
  }
  set({ views: {}, conn: {} });
}

function errText(e: unknown): string {
  const err = e as { code?: string; message?: string };
  const map: Record<string, string> = {
    room_not_found: '그런 방 코드가 없습니다.',
    seat_taken: '그 역할은 이미 다른 사람이 앉아 있습니다. 방 코드만으로는 좌석을 가져올 수 없습니다.',
    bad_reconnect_key: '재접속 키가 맞지 않습니다.',
    room_expired: '보관 기한이 지난 방입니다.',
    connect_timeout: '서버에 연결하지 못했습니다. 서버가 켜져 있는지, 같은 주소로 접속했는지 확인한 뒤 다시 시도하세요.',
  };
  return (err.code && map[err.code]) || err.message || '알 수 없는 오류';
}

export const actions = {
  async createAndJoin(seat: Role) {
    set({ busy: true, lobbyError: null });
    try {
      const c = new RoomClient<GameView>(wsUrl());
      bind(seat, c);
      const r = await withTimeout(
        (async () => {
          const created = await c.create(GAME_ID, {});
          return c.join(GAME_ID, created.roomCode, seat);
        })(),
        () => drop(seat),
      );
      rememberTicket(c.seat!);
      set({ mode: 'seat', activeSeat: seat, roomCode: r.roomCode, busy: false });
    } catch (e) {
      drop(seat);
      set({ busy: false, lobbyError: errText(e) });
    }
  },

  async join(roomCode: string, seat: Role) {
    set({ busy: true, lobbyError: null });
    try {
      const c = new RoomClient<GameView>(wsUrl());
      bind(seat, c);
      const r = await withTimeout(c.join(GAME_ID, roomCode.trim().toUpperCase(), seat), () => drop(seat));
      rememberTicket(c.seat!);
      set({ mode: 'seat', activeSeat: seat, roomCode: r.roomCode, busy: false });
    } catch (e) {
      drop(seat);
      set({ busy: false, lobbyError: errText(e) });
    }
  },

  async resume(t: SeatTicket) {
    set({ busy: true, lobbyError: null });
    const role = t.seatId as Role;
    try {
      const c = new RoomClient<GameView>(wsUrl());
      bind(role, c);
      await withTimeout(c.resume(t), () => drop(role));
      set({ mode: 'seat', activeSeat: role, roomCode: t.roomCode, busy: false });
    } catch (e) {
      drop(role);
      set({ busy: false, lobbyError: errText(e) });
    }
  },

  /** 1인 연습: 갱도 한 장, 양쪽 좌석을 한 사람이 교대 조작 (공개 튜토리얼) */
  async practice() {
    set({ busy: true, lobbyError: null });
    try {
      const past = new RoomClient<GameView>(wsUrl());
      bind('past', past);
      const created = await withTimeout(
        (async () => {
          const created = await past.create(GAME_ID, { practice: true, claimAll: true });
          const tickets = created.claimed ?? [];
          const pt = tickets.find((x) => x.seatId === 'past');
          const ft = tickets.find((x) => x.seatId === 'future');
          if (!pt || !ft) throw new Error('연습 좌석을 받지 못했습니다');
          await past.resume({ gameId: GAME_ID, roomId: pt.roomId, roomCode: pt.roomCode, seatId: 'past', reconnectKey: pt.reconnectKey });
          const fut = new RoomClient<GameView>(wsUrl());
          bind('future', fut);
          await fut.resume({ gameId: GAME_ID, roomId: ft.roomId, roomCode: ft.roomCode, seatId: 'future', reconnectKey: ft.reconnectKey });
          return created;
        })(),
        () => drop('past', 'future'),
      );
      set({ mode: 'practice', activeSeat: 'past', roomCode: created.roomCode, busy: false });
    } catch (e) {
      drop('past', 'future');
      set({ busy: false, lobbyError: errText(e) });
    }
  },

  switchSeat(role: Role) {
    if (state.mode === 'practice') set({ activeSeat: role });
  },

  /** 활성 좌석(또는 지정 좌석)으로 명령 전송. 거부/낡음은 토스트로 알린다. */
  async send(type: CommandType, payload: Record<string, unknown> = {}, role?: Role): Promise<CommandResult<GameView> | null> {
    const seat = role ?? state.activeSeat;
    const c = seat ? clients[seat] : undefined;
    if (!c) return null;
    try {
      const res = await c.send(type, payload);
      const r = res.receipt;
      if (r.status === 'rejected' && r.error) toast(r.error.message, 'warn');
      if (r.status === 'stale') toast('그사이 상태가 바뀌었습니다. 최신 화면으로 갱신했으니 다시 시도하세요.', 'warn');
      return res;
    } catch (e) {
      toast(errText(e), 'bad');
      return null;
    }
  },

  leave() {
    for (const k of Object.keys(clients) as Role[]) {
      clients[k]?.close();
      delete clients[k];
    }
    set({ mode: 'lobby', activeSeat: null, roomCode: null, views: {}, conn: {}, presence: {} });
  },
};
