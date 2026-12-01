/**
 * 상태 기계 (소유: 엔진 작업자). 서명은 고정 계약 — 바꾸지 말 것.
 * 모든 함수는 순수: 입력 state를 변경하지 않는다(structuredClone 후 수정해 반환).
 * 시간은 항상 인자로 받은 now(ms)만 쓴다. 난수는 rng.ts의 rngFor(seed, 라벨)만 쓴다.
 *
 * 구성
 *  - setup.ts      : 역할 배정(SPEC 1.1)·변형 선택(SPEC 1.2)·브리핑 생성
 *  - flow.ts       : 단계 전환·턴 마감 자동 확정·유예·공개 진입·시간 이벤트(tick/nextWakeAt의 근거)
 *  - commands.ts   : 명령별 처리기(권한·형식·규칙 검사)
 *  - archive.ts    : 끝난 판 서버 전용 보관(s.archive, 관찰자 기록 도구용 — 흐름·판정·뷰는 읽지 않음)
 *  - invariants.ts : 커밋 후 불변식 검사(위반 = 엔진 버그 → throw)
 *  - payload.ts    : payload 형식 검사
 *  - lookup.ts     : 조회 보조
 *
 * 설계 선택(명시)
 *  - 'ended'에서도 round는 마지막 판의 공개 상태로 남긴다(마지막 공개 화면용). 재경기(rematch) 때 null.
 *  - 장기 이탈은 "판 진행 중 연속" 끊김: max(disconnectedAt, 브리핑 시작) + LONG_ABSENCE_MS ≤ 시각, 단계 briefing~cut.
 *    'absence'는 'no-manual-line'보다 무거우므로 덮어쓴다('no-manual-line'은 이미 다른 사유가 있으면 기록하지 않음).
 *  - tick은 지난 시간 이벤트를 시각 순서대로 모두 처리한다(같은 시각이면 장기 이탈 먼저). 따라서 오랫동안
 *    깨어나지 않았다가 한 번에 처리해도, 마감마다 깨어난 경우와 결과가 같다.
 *  - applyCommand는 내부에서 tick을 돌리지 않는다(호출자 책임). 대신 마감 시각을 방어적으로 검사한다
 *    (공방 턴 마감 이후 제출 → turn-closed, 유예까지 끝난 발췌/배심 마감 이후 → wrong-phase, 브리핑 마감 이후 → wrong-phase).
 */
import { MAX_PLAYERS, DEFAULT_ROUNDS } from '../config';
import type { CaseCard, ErrorCode, GameOptions, GameState, MyRole, Role, SeatId } from '../types';
import { COMMAND_HANDLERS, fail, isCommandType } from './commands';
import { applyEvent, nextEvent } from './flow';
import { lookupCase, lookupIssueTruth, lookupRole, lookupSeatOfRole, lookupTruth } from './lookup';

export interface CreateGameInit {
  roomId: string;
  roomCode: string;
  seed: string;
  hostSeatId: SeatId;
  hostNickname: string;
  now: number;
  options?: GameOptions;
}

export type EngineResult =
  | { ok: true; state: GameState; result?: unknown }
  | { ok: false; code: ErrorCode; message: string };

export function createGame(init: CreateGameInit): GameState {
  return {
    schema: 1,
    roomId: init.roomId,
    roomCode: init.roomCode,
    seed: init.seed,
    hostSeatId: init.hostSeatId,
    players: [
      { seatId: init.hostSeatId, nickname: init.hostNickname, joinedAt: init.now, connected: true, disconnectedAt: null },
    ],
    settings: { rounds: DEFAULT_ROUNDS },
    phase: 'lobby',
    roundIndex: -1,
    round: null,
    history: [],
    totals: {},
    match: 0,
    options: init.options ? structuredClone(init.options) : {},
  };
}
/**
 * 로비에서 새 좌석 등록. 같은 seatId 재등록은 무시(상태 그대로 반환).
 * 로비가 아니거나 가득 찼으면 등록하지 않고 상태를 그대로 돌려준다(호출자는 canAddPlayer로 먼저 확인한다).
 */
export function addPlayer(state: GameState, seatId: SeatId, nickname: string, now: number): GameState {
  if (state.players.some((p) => p.seatId === seatId)) return state;
  if (!canAddPlayer(state)) return state;
  const s = structuredClone(state);
  s.players.push({ seatId, nickname, joinedAt: now, connected: true, disconnectedAt: null });
  return s;
}
/** 로비가 아니거나 8명이면 false */
export function canAddPlayer(state: GameState): boolean {
  return state.phase === 'lobby' && state.players.length < MAX_PLAYERS;
}
/**
 * 접속 상태 변경. 변화 없으면 null.
 * 유예·마감은 건드리지 않는다(재접속해도 유예가 재시작되지 않음). 장기 이탈 판정은 tick에서.
 */
export function setPresence(state: GameState, seatId: SeatId, connected: boolean, now: number): GameState | null {
  const i = state.players.findIndex((p) => p.seatId === seatId);
  if (i < 0) return null;
  if (state.players[i]!.connected === connected) return null;
  const s = structuredClone(state);
  const p = s.players[i]!;
  p.connected = connected;
  p.disconnectedAt = connected ? null : now;
  return s;
}
/** 명령 처리. 호출자는 먼저 tick(state, now)를 적용해 둔다(엔진도 마감 시각을 방어적으로 검사). */
export function applyCommand(state: GameState, seatId: SeatId, type: string, payload: unknown, now: number): EngineResult {
  if (!isCommandType(type)) return fail('unknown-command');
  const s = structuredClone(state);
  const r = COMMAND_HANDLERS[type](s, seatId, payload, now);
  if (!r.ok) return r;
  return r.result === undefined ? { ok: true, state: s } : { ok: true, state: s, result: r.result };
}
/** 시간 경과 처리(턴 마감·자동 확정·단계 전환·유예). 변화 없으면 null. 여러 마감이 지났으면 한 번에 모두 처리. */
export function tick(state: GameState, now: number): GameState | null {
  const first = nextEvent(state);
  if (!first || first.at > now) return null;
  const s = structuredClone(state);
  // 한 판에서 생길 수 있는 이벤트 수는 수십 개 — 넉넉한 상한으로 무한 반복(버그)을 잡는다.
  for (let guard = 0; ; guard++) {
    if (guard > 1000) throw new Error('[엔진] tick: 이벤트 처리가 끝나지 않아요(버그).');
    const ev = nextEvent(s);
    if (!ev || ev.at > now) break;
    applyEvent(s, ev);
  }
  return s;
}
/**
 * 다음 마감 시각: 브리핑 마감, (공방 중) 현재 턴 마감, 발췌/배심 마감, 판 진행 중 끊긴 배역의 장기 이탈 시각 중
 * 가장 이른 것. 이미 지난 시각일 수도 있다(그러면 호출자가 즉시 tick). 없으면 null.
 */
export function nextWakeAt(state: GameState): number | null {
  return nextEvent(state)?.at ?? null;
}
/* ── 조회 헬퍼 ── */
export function caseOf(state: GameState): CaseCard {
  return lookupCase(state);
}
export function truthOf(state: GameState): Record<string, boolean> {
  return lookupTruth(state);
}
export function issueTruthOf(state: GameState): { A: boolean; B: boolean } {
  return lookupIssueTruth(state);
}
export function roleOf(state: GameState, seatId: SeatId): MyRole | null {
  return lookupRole(state, seatId);
}
export function seatOfRole(state: GameState, role: Role): SeatId {
  return lookupSeatOfRole(state, role);
}
