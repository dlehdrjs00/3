/**
 * 명령 처리기 (엔진 내부 — 소유: 엔진 작업자)
 *
 * 각 처리기는 복제된 상태 s를 직접 수정한다. 거절할 때는 { ok:false } 를 돌려주며, 공개 API가 복제본을 버리므로
 * 거절 시 상태는 그대로다. 검사 순서(공통): 단계(판 유무) → 권한(배역/배심원/방장) → 세부 단계 → payload 형식 → 규칙.
 */
import { GRACE_MS, MAX_PLAYERS, MAX_ROUNDS, MIN_PLAYERS, MIN_ROUNDS } from '../config';
import type { CommandType, ErrorCode, GameState, Role, SeatId } from '../types';
import { archiveCurrentRound } from './archive';
import { allJurorsVoted, bundleContext, commitBundle, enterReveal, startDebate, startJury, turnWindow } from './flow';
import { lookupRole } from './lookup';
import { isEmptyPayload, isLineInputShape, readObject } from './payload';
import { ERROR_MESSAGES, evaluateBundle, isApology, isValidWindow, isVerdict, speakerOf } from './rules';
import { beginRound } from './setup';

export type CommandFail = { ok: false; code: ErrorCode; message: string };
export type CommandDone = { ok: true; result?: unknown };
type Handler = (s: GameState, seatId: SeatId, payload: unknown, now: number) => CommandFail | CommandDone;

export function fail(code: ErrorCode, message?: string): CommandFail {
  return { ok: false, code, message: message ?? ERROR_MESSAGES[code] };
}
const DONE: CommandDone = { ok: true };

/* ───────────── 권한 ───────────── */

/** 방장 동작: 방장이거나, 방장이 끊겨 있으면 방 안의 누구나 */
export function canActAsHost(s: GameState, seatId: SeatId): boolean {
  if (!s.players.some((p) => p.seatId === seatId)) return false;
  if (seatId === s.hostSeatId) return true;
  const host = s.players.find((p) => p.seatId === s.hostSeatId);
  return !host || !host.connected;
}

/** 판 진행 중의 배역 확인: 판이 없으면 wrong-phase, 배역이 아니면 not-a-role */
function requireRole(s: GameState, seatId: SeatId): Role | CommandFail {
  if (s.phase !== 'round' || !s.round) return fail('wrong-phase');
  const role = lookupRole(s, seatId);
  if (role !== 'A' && role !== 'B') return fail('not-a-role');
  return role;
}

function requireJuror(s: GameState, seatId: SeatId, allowEnded = false): CommandFail | null {
  const phaseOk = s.phase === 'round' || (allowEnded && s.phase === 'ended');
  if (!phaseOk || !s.round) return fail('wrong-phase');
  if (lookupRole(s, seatId) !== 'juror') return fail('not-a-juror');
  return null;
}

/* ───────────── 처리기 ───────────── */

const setRounds: Handler = (s, seatId, payload) => {
  if (s.phase !== 'lobby') return fail('wrong-phase');
  if (!canActAsHost(s, seatId)) return fail('not-host');
  const p = readObject(payload, ['rounds'] as const);
  if (!p || typeof p.rounds !== 'number') return fail('bad-payload');
  const n = p.rounds;
  if (!Number.isInteger(n) || n < MIN_ROUNDS || n > MAX_ROUNDS) return fail('bad-rounds');
  s.settings.rounds = n;
  return DONE;
};

const start: Handler = (s, seatId, payload, now) => {
  if (s.phase !== 'lobby') return fail('wrong-phase');
  if (!canActAsHost(s, seatId)) return fail('not-host');
  if (!isEmptyPayload(payload)) return fail('bad-payload');
  if (s.players.length < MIN_PLAYERS || s.players.length > MAX_PLAYERS) return fail('not-enough-players');
  beginRound(s, 0, now);
  return DONE;
};

const setAccessibility: Handler = (s, seatId, payload, now) => {
  const role = requireRole(s, seatId);
  if (typeof role === 'object') return role;
  const r = s.round!;
  if (r.stage !== 'briefing' || now >= r.briefing.deadline) return fail('wrong-phase');
  const p = readObject(payload, ['want'] as const);
  if (!p || typeof p.want !== 'boolean') return fail('bad-payload');
  if (r.briefing.accessibility[role] !== p.want) {
    r.briefing.accessibility[role] = p.want;
    // 조건이 바뀌었으므로 양쪽 준비를 푼다
    r.briefing.ready = { A: false, B: false };
  }
  return DONE;
};

const ready: Handler = (s, seatId, payload, now) => {
  const role = requireRole(s, seatId);
  if (typeof role === 'object') return role;
  const r = s.round!;
  if (r.stage !== 'briefing' || now >= r.briefing.deadline) return fail('wrong-phase');
  const p = readObject(payload, ['ready'] as const);
  if (!p || typeof p.ready !== 'boolean') return fail('bad-payload');
  r.briefing.ready[role] = p.ready;
  if (r.briefing.ready.A && r.briefing.ready.B) startDebate(s, now);
  return DONE;
};

/**
 * 공방 제출. 검사 순서: not-a-role → wrong-phase → not-your-turn → bad-payload → wrong-turn
 *  → turn-not-open → turn-closed → already-submitted → evaluateBundle(규칙 코드)
 */
const submitTurn: Handler = (s, seatId, payload, now) => {
  const role = requireRole(s, seatId);
  if (typeof role === 'object') return role;
  const r = s.round!;
  const d = r.debate;
  if (r.stage !== 'debate' || !d) return fail('wrong-phase');
  if (speakerOf(d.turnIndex, d.firstSpeaker) !== role) return fail('not-your-turn');
  const p = readObject(payload, ['turnIndex', 'lines'] as const);
  if (!p || typeof p.turnIndex !== 'number' || !Number.isInteger(p.turnIndex) || !Array.isArray(p.lines)) {
    return fail('bad-payload');
  }
  if (!p.lines.every(isLineInputShape)) return fail('bad-payload');
  if (p.turnIndex !== d.turnIndex) return fail('wrong-turn');
  const w = turnWindow(d, d.turnIndex);
  if (now < w.open) return fail('turn-not-open');
  if (now >= w.close) return fail('turn-closed');
  if (d.submitted) return fail('already-submitted');
  const res = evaluateBundle(bundleContext(s, now), p.lines);
  if (!res.ok) return fail(res.code, res.message);
  const seqs = commitBundle(d, role, res, now, false);
  return { ok: true, result: { seqs } };
};

const sealCut: Handler = (s, seatId, payload, now) => {
  const role = requireRole(s, seatId);
  if (typeof role === 'object') return role;
  const r = s.round!;
  const c = r.cut;
  if (r.stage !== 'cut' || !c) return fail('wrong-phase');
  // 방어: 유예까지 끝난 마감 이후(호출자가 tick을 안 했어도) 봉인 불가
  if (now >= (c.graceUsed ? c.deadline : c.deadline + GRACE_MS)) return fail('wrong-phase');
  const p = readObject(payload, ['start'] as const);
  if (!p || typeof p.start !== 'number' || !Number.isFinite(p.start)) return fail('bad-payload');
  if (c.sealed[role] !== null) return fail('already-sealed');
  if (!isValidWindow(r.debate?.lines ?? [], p.start)) return fail('bad-window');
  c.sealed[role] = p.start;
  if (c.sealed.A !== null && c.sealed.B !== null) startJury(s, now);
  return DONE;
};

const submitBallot: Handler = (s, seatId, payload, now) => {
  const bad = requireJuror(s, seatId);
  if (bad) return bad;
  const r = s.round!;
  const j = r.jury;
  if (r.stage !== 'jury' || !j) return fail('wrong-phase');
  if (now >= (j.graceUsed ? j.deadline : j.deadline + GRACE_MS)) return fail('wrong-phase');
  const p = readObject(payload, ['issueA', 'issueB', 'apology'] as const);
  if (!p || !isVerdict(p.issueA) || !isVerdict(p.issueB) || !isApology(p.apology)) return fail('bad-payload');
  if (Object.prototype.hasOwnProperty.call(j.ballots, seatId)) return fail('already-voted');
  j.ballots[seatId] = { issueA: p.issueA, issueB: p.issueB, apology: p.apology, at: now };
  if (allJurorsVoted(s)) enterReveal(s, now);
  return DONE;
};

/**
 * 공개 후 사과표 변경. 마지막 판 공개 화면이 'ended'에서도 남아 있으므로 거기서도 허용한다. 점수는 바꾸지 않는다.
 * 같은 판의 서버 전용 보관본(s.archive)도 최종본으로 다시 쓴다(engine/archive.ts).
 */
const reviseApology: Handler = (s, seatId, payload, now) => {
  const bad = requireJuror(s, seatId, true);
  if (bad) return bad;
  const r = s.round!;
  if (r.stage !== 'reveal' || !r.reveal) return fail('wrong-phase');
  const p = readObject(payload, ['apology'] as const);
  if (!p || !isApology(p.apology)) return fail('bad-payload');
  if (!Object.prototype.hasOwnProperty.call(r.reveal.apologyFirst, seatId)) return fail('not-voted');
  r.reveal.apologyRevised[seatId] = p.apology;
  archiveCurrentRound(s, now);
  return DONE;
};

/**
 * 다음 사건. 마지막 판이면 phase 'ended'.
 * 설계 선택: ended에서도 round(마지막 판의 공개 상태)를 null로 지우지 않고 그대로 둔다 — 마지막 공개 화면을
 * 계속 볼 수 있게. 최종 결과는 history·totals에 있다. rematch 때 round = null.
 */
const nextRound: Handler = (s, seatId, payload, now) => {
  if (s.phase !== 'round' || !s.round || s.round.stage !== 'reveal') return fail('wrong-phase');
  if (!canActAsHost(s, seatId)) return fail('not-host');
  if (!isEmptyPayload(payload)) return fail('bad-payload');
  const next = s.roundIndex + 1;
  if (next >= s.settings.rounds) {
    s.phase = 'ended';
  } else {
    beginRound(s, next, now);
  }
  return DONE;
};

const forfeit: Handler = (s, seatId, payload, now) => {
  const role = requireRole(s, seatId);
  if (typeof role === 'object') return role;
  const r = s.round!;
  if (r.stage !== 'briefing' && r.stage !== 'debate' && r.stage !== 'cut') return fail('wrong-phase');
  if (!isEmptyPayload(payload)) return fail('bad-payload');
  r.incompleteReason = 'forfeit';
  r.forfeitedBy = role;
  enterReveal(s, now);
  return DONE;
};

const rematch: Handler = (s, seatId, payload) => {
  if (s.phase !== 'ended') return fail('wrong-phase');
  if (!canActAsHost(s, seatId)) return fail('not-host');
  if (!isEmptyPayload(payload)) return fail('bad-payload');
  // 서버 전용 보관(s.archive)은 지우지 않는다 — 판마다 match 번호가 있어 경기별로 구분된다.
  s.phase = 'lobby';
  s.totals = {};
  s.history = [];
  s.match += 1;
  s.roundIndex = -1;
  s.round = null;
  return DONE;
};

export const COMMAND_HANDLERS: Record<CommandType, Handler> = {
  setRounds,
  start,
  setAccessibility,
  ready,
  submitTurn,
  sealCut,
  submitBallot,
  reviseApology,
  nextRound,
  forfeit,
  rematch,
};

export function isCommandType(t: unknown): t is CommandType {
  return typeof t === 'string' && Object.prototype.hasOwnProperty.call(COMMAND_HANDLERS, t);
}
