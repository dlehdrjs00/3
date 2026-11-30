/**
 * 클라이언트 세션 저장소 (팀장 고정).
 * 화면 컴포넌트는 useSession() 으로 읽고, actions.* 로만 서버와 대화한다.
 * 1인 연습은 좌석 두 개(과거·미래)를 소켓 두 개로 동시에 잡고 activeSeat 로 교대한다.
 */
import { useEffect, useState } from 'preact/hooks';
import { GAME_ID, type CommandType, type GameView, type Role } from '@cage/game';
import { RoomClient, defaultWsUrl, type CommandResult, type ConnState, type SeatTicket } from '../net/roomClient.ts';
import type { Presence } from '@cage/room-core';
import { isRoomGone, roomGoneText } from '../ui/announce.ts';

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
  /**
   * 좌석별 마지막 오류 코드(방 클라이언트 onError). 연결이 'closed' 일 때 방이 사라진 경우
   * (room_not_found·room_expired·bad_reconnect_key)를 가려 '이어하기' 대신 새 방 안내를 보이는 데 쓴다.
   */
  lastErrorCode: Partial<Record<Role, string>>;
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
  lastErrorCode: {},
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

/**
 * 방 클라이언트가 알린 오류(복귀 실패·요청 없는 서버 오류). 마지막 오류 코드를 좌석별로 남기고,
 * 방이 사라진 오류면 그 좌석의 저장된 표를 지운다 — 로비 '이어하기' 목록에 다시 실패할 표가 남지 않게.
 */
function onClientError(role: Role, client: RoomClient<GameView>, e: { code: string; message: string }) {
  // 이미 버린(나가기·로비 실패 정리) 클라이언트의 늦은 알림은 무시한다
  if (clients[role] !== client) return;
  set({ lastErrorCode: { ...state.lastErrorCode, [role]: e.code } });
  if (isRoomGone(e.code)) {
    const seat = client.seat;
    if (seat) forgetTicket(seat);
    toast(roomGoneText(e.code), 'bad');
    return;
  }
  toast(`${e.message}`, 'bad');
}

function bind(role: Role, client: RoomClient<GameView>) {
  clients[role] = client;
  client.onView(({ view }) => set({ views: { ...state.views, [role]: view } }));
  client.onState((s) => set({ conn: { ...state.conn, [role]: s } }));
  client.onPresence((p) => set({ presence: p }));
  client.onError((e) => onClientError(role, client, e));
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

const ERR_TEXT: Record<string, string> = {
  room_not_found: '그런 방 코드가 없습니다.',
  seat_taken: '그 역할은 이미 다른 사람이 앉아 있습니다. 방 코드만으로는 좌석을 가져올 수 없습니다.',
  bad_reconnect_key: '재접속 키가 맞지 않습니다.',
  room_expired: '보관 기한이 지난 방입니다.',
  connect_timeout: '서버에 연결하지 못했습니다. 서버가 켜져 있는지, 같은 주소로 접속했는지 확인한 뒤 다시 시도하세요.',
  rate_limited: '틀린 방 코드를 너무 많이 넣었습니다. 1분 뒤 다시 시도하세요.',
  // RoomClient 는 결과를 모르는 입장 시도의 nonce 를 같은 탭 메모리에 5분 보관한다(서버 유효 시간 10분) —
  // 같은 방 코드·같은 역할로 다시 입장하면 그 nonce 로 자리를 되찾는다(3차 room-server).
  disconnected: '응답을 받기 전에 연결이 끊겼습니다. 같은 방 코드·같은 역할로 다시 입장하면 5분 안에는 자리를 되찾습니다.',
};

/** 오류 → 사용자 문구 (코드별 안내, 없으면 서버 메시지) */
export function errText(e: unknown): string {
  const err = (e ?? {}) as { code?: string; message?: string };
  return (err.code && ERR_TEXT[err.code]) || err.message || '알 수 없는 오류';
}

/**
 * 명령 전송이 거절(예외)로 끝났을 때 띄울 토스트 문구. null 이면 띄우지 않는다.
 *  - userClosed: 사용자가 '나가기'로 연결을 닫은 뒤 끝난 거절(닫힘 'closed') → 조용히.
 *  - 방이 사라진 뒤(lastErrorCode)의 'closed' 거절 → '방이 사라졌습니다' 안내.
 *  - 방이 사라진 오류 자체는 오류 알림(onError)이 이미 토스트를 띄웠다 → 두 번 띄우지 않는다.
 */
export function sendFailureText(e: unknown, ctx: { userClosed: boolean; lastErrorCode?: string | null }): string | null {
  const code = (e as { code?: string } | null)?.code;
  if (code === 'closed') {
    if (ctx.userClosed) return null;
    if (isRoomGone(ctx.lastErrorCode)) return roomGoneText(ctx.lastErrorCode);
  }
  if (isRoomGone(code) && ctx.lastErrorCode === code) return null;
  return errText(e);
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
      set({ mode: 'seat', activeSeat: seat, roomCode: r.roomCode, busy: false, lastErrorCode: {} });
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
      set({ mode: 'seat', activeSeat: seat, roomCode: r.roomCode, busy: false, lastErrorCode: {} });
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
      set({ mode: 'seat', activeSeat: role, roomCode: t.roomCode, busy: false, lastErrorCode: {} });
    } catch (e) {
      drop(role);
      const code = (e as { code?: string } | null)?.code;
      if (isRoomGone(code)) {
        // 다시 눌러도 같은 실패 — 저장된 표를 지운다
        forgetTicket(t);
        set({ busy: false, lobbyError: `${roomGoneText(code)} 이 좌석은 ‘이어하기’ 목록에서 지웠습니다.` });
        return;
      }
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
      set({ mode: 'practice', activeSeat: 'past', roomCode: created.roomCode, busy: false, lastErrorCode: {} });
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
      // '나가기'로 이 클라이언트를 닫았거나(목록에서 빠짐) 로비로 돌아간 뒤에 끝난 거절이면 조용히
      const userClosed = clients[seat!] !== c || state.mode === 'lobby';
      const text = sendFailureText(e, { userClosed, lastErrorCode: seat ? state.lastErrorCode[seat] : undefined });
      if (text) toast(text, 'bad');
      return null;
    }
  },

  leave() {
    for (const k of Object.keys(clients) as Role[]) {
      clients[k]?.close();
      delete clients[k];
    }
    set({ mode: 'lobby', activeSeat: null, roomCode: null, views: {}, conn: {}, presence: {}, lastErrorCode: {} });
  },
};
