/**
 * 판 흐름: 단계 전환·턴 마감·자동 확정·유예·공개 진입·시간 이벤트 (엔진 내부 — 소유: 엔진 작업자)
 *
 * 여기 함수들은 넘겨받은 상태 s를 "직접" 수정한다. 공개 API(engine/index.ts)가 항상 structuredClone한
 * 복제본만 넘기므로 입력 상태는 바뀌지 않는다.
 */
import {
  ACCESSIBLE_TURN_MS,
  BURST_TOKENS,
  CUT_MS,
  DEBATE_LEAD_MS,
  GRACE_MS,
  JURY_MS,
  LONG_ABSENCE_MS,
  TURN_COUNT,
  TURN_MS,
} from '../config';
import { pick, rngFor } from '../rng';
import type { DebateState, GameState, Role, RoundStatus } from '../types';
import { evaluateAuto, other, scoreRound, speakerOf, type BundleContext, type BundleResult } from './rules';
import { archiveCurrentRound } from './archive';
import { assertDebateInvariants } from './invariants';
import { lookupCase, lookupIssueTruth, lookupTruth } from './lookup';

const ROLES: readonly Role[] = ['A', 'B'];

type OkBundle = Extract<BundleResult, { ok: true }>;

/* ───────────── 공방 ───────────── */

/** 턴 t의 창 [open, close) */
export function turnWindow(d: Pick<DebateState, 'startedAt' | 'turnMs'>, t: number): { open: number; close: number } {
  const open = d.startedAt + t * d.turnMs;
  return { open, close: open + d.turnMs };
}

/** 공방 종료 시각 = 턴 0 시작 + 12턴 */
export function debateEndAt(d: Pick<DebateState, 'startedAt' | 'turnMs'>): number {
  return d.startedAt + TURN_COUNT * d.turnMs;
}

/**
 * 브리핑 → 공방. at = 시작 결정 시각(둘 다 준비한 now 또는 브리핑 마감 시각).
 * 접근성 모드는 두 배역이 모두 요청했을 때만. 턴 수·토큰은 모드와 무관하게 같다.
 */
export function startDebate(s: GameState, at: number): void {
  const r = s.round!;
  const accessible = r.briefing.accessibility.A && r.briefing.accessibility.B;
  r.debate = {
    firstSpeaker: r.firstSpeaker,
    accessible,
    turnMs: accessible ? ACCESSIBLE_TURN_MS : TURN_MS,
    startedAt: at + DEBATE_LEAD_MS,
    turnIndex: 0,
    submitted: false,
    lines: [],
    queues: { A: [], B: [] },
    tokens: { A: BURST_TOKENS, B: BURST_TOKENS },
    questionsAsked: { A: 0, B: 0 },
    manualLines: { A: 0, B: 0 },
    turns: [],
  };
  r.stage = 'debate';
}

/** 현재 턴 발언자 기준 묶음 검증 문맥 */
export function bundleContext(s: GameState, now: number): BundleContext {
  const d = s.round!.debate!;
  const speaker = speakerOf(d.turnIndex, d.firstSpeaker);
  const opp = other(speaker);
  return {
    card: lookupCase(s),
    truth: lookupTruth(s),
    turn: d.turnIndex,
    firstSpeaker: d.firstSpeaker,
    speaker,
    tokens: d.tokens[speaker],
    questionsAsked: d.questionsAsked[speaker],
    myQueue: d.queues[speaker],
    oppQueue: d.queues[opp],
    nextSeq: d.lines.length + 1,
    now,
    turnCount: TURN_COUNT,
  };
}

/**
 * 검증된 묶음을 현재 턴에 커밋한다(수동·자동 공통). 커밋 후 불변식 검사 — 위반이면 throw(버그).
 * 다음 턴은 여기서 열지 않는다(정해진 시각에 tick이 연다).
 */
export function commitBundle(d: DebateState, speaker: Role, res: OkBundle, at: number, auto: boolean): number[] {
  const opp = other(speaker);
  d.lines.push(...res.lines);
  d.queues[speaker] = res.myQueue;
  d.queues[opp] = res.oppQueue;
  d.tokens[speaker] -= res.tokensUsed;
  d.questionsAsked[speaker] += res.questionsAdded;
  if (!auto) d.manualLines[speaker] += res.lines.length;
  const seqs = res.lines.map((l) => l.seq);
  d.turns.push({ turn: d.turnIndex, speaker, seqs, auto, burst: res.lines.length === 2, at });
  d.submitted = true;
  assertDebateInvariants(d);
  return seqs;
}

/** 턴 마감 처리: 미제출이면 자동 확정(줄의 at = 마감 시각) → 다음 턴. 12턴이 끝나면 발췌로. */
function closeTurn(s: GameState, at: number): void {
  const d = s.round!.debate!;
  if (!d.submitted) {
    const ctx = bundleContext(s, at);
    commitBundle(d, ctx.speaker, evaluateAuto(ctx), at, true);
  }
  d.turnIndex += 1;
  d.submitted = false;
  if (d.turnIndex >= TURN_COUNT) endDebate(s);
}

/** 공방 종료 → 수동 줄 0 판정 → 발췌 단계 (마감 = 공방 종료 시각 + CUT_MS) */
function endDebate(s: GameState): void {
  const r = s.round!;
  const d = r.debate!;
  if ((d.manualLines.A === 0 || d.manualLines.B === 0) && r.unrankedReason === null) {
    r.unrankedReason = 'no-manual-line';
  }
  const end = debateEndAt(d);
  r.cut = { startedAt: end, deadline: end + CUT_MS, graceUsed: false, sealed: { A: null, B: null } };
  r.stage = 'cut';
}

/* ───────────── 배심·공개 ───────────── */

/** 발췌 → 배심. 좌우(㉠/㉡)는 시드로 섞는다. */
export function startJury(s: GameState, at: number): void {
  const r = s.round!;
  const leftCut = pick(rngFor(s.seed, `m${s.match}:r${r.index}:left`), ROLES);
  r.jury = { startedAt: at, deadline: at + JURY_MS, graceUsed: false, leftCut, ballots: {} };
  r.stage = 'jury';
}

export function allJurorsVoted(s: GameState): boolean {
  const r = s.round!;
  const ballots = r.jury?.ballots ?? {};
  return r.jurors.every((j) => Object.prototype.hasOwnProperty.call(ballots, j));
}

/**
 * 공개 단계 진입(모든 경로 공통): 1차 사과표 잠금, 점수 계산, 판 상태 확정, ranked면 totals 반영, history 추가,
 * 끝난 판 전체를 서버 전용 보관(s.archive)에 추가.
 *  - score = (두 창 봉인 && 유효표 ≥ 1) ? scoreRound : null
 *  - 상태: incompleteReason 있음 → incomplete / unrankedReason 'absence' → incomplete('absence')
 *          / 'no-manual-line' → practice / 그 외 ranked
 */
export function enterReveal(s: GameState, at: number): void {
  const r = s.round!;
  const ballots = r.jury?.ballots ?? {};
  const apologyFirst: Record<string, (typeof ballots)[string]['apology']> = {};
  for (const seat of Object.keys(ballots)) apologyFirst[seat] = ballots[seat]!.apology;
  const bothSealed = !!r.cut && r.cut.sealed.A !== null && r.cut.sealed.B !== null;
  const score = bothSealed && Object.keys(ballots).length >= 1 ? scoreRound(ballots, lookupIssueTruth(s)) : null;

  if (r.incompleteReason === null && r.unrankedReason === 'absence') r.incompleteReason = 'absence';
  // 방어: 정상 흐름에서 미완료 사유가 없으면 반드시 점수가 있다(배심은 두 창 봉인 후에만 열리고 유효표 ≥ 1에서만 닫힘).
  if (r.incompleteReason === null && score === null) r.incompleteReason = 'no-ballots';

  let status: Exclude<RoundStatus, 'live'>;
  if (r.incompleteReason !== null) status = 'incomplete';
  else if (r.unrankedReason === 'no-manual-line') status = 'practice';
  else status = 'ranked';

  r.status = status;
  r.stage = 'reveal';
  r.reveal = { at, apologyFirst, apologyRevised: { ...apologyFirst }, score };

  if (status === 'ranked' && score) {
    const add = (seat: string, v: number) => {
      s.totals[seat] = (s.totals[seat] ?? 0) + v;
    };
    add(r.roles.A, score.roles.A);
    add(r.roles.B, score.roles.B);
    for (const seat of Object.keys(score.jurors)) add(seat, score.jurors[seat]!);
  }

  s.history.push({
    index: r.index,
    caseId: r.caseId,
    caseTitle: lookupCase(s).title,
    roles: { A: r.roles.A, B: r.roles.B },
    status,
    incompleteReason: status === 'incomplete' ? r.incompleteReason : status === 'practice' ? 'no-manual-line' : null,
    score: score ? structuredClone(score) : null,
    ranked: status === 'ranked',
    firstSpeaker: r.firstSpeaker,
  });

  // 서버 전용 보관(관찰자 기록 도구용): 이 판의 최종 상태 깊은 복사본. 흐름·판정·뷰는 읽지 않는다(engine/archive.ts).
  archiveCurrentRound(s, at);
}

/* ───────────── 시간 이벤트 ───────────── */

export type EngineEvent =
  | { kind: 'absence'; at: number; role: Role }
  | { kind: 'briefing-deadline'; at: number }
  | { kind: 'turn-deadline'; at: number; turn: number }
  | { kind: 'cut-deadline'; at: number }
  | { kind: 'jury-deadline'; at: number };

/**
 * 배역 장기 이탈 판정 시각. 판 진행 중(briefing~cut) "연속" LONG_ABSENCE_MS 끊김을 센다:
 * 판이 시작되기 전부터 끊겨 있었다면 판 시작(브리핑 시작) 시각부터 센다.
 * 이미 'absence'로 표시됐거나 판이 live가 아니면 null.
 */
export function absenceAt(s: GameState, role: Role): number | null {
  const r = s.round;
  if (s.phase !== 'round' || !r || r.status !== 'live') return null;
  if (r.stage !== 'briefing' && r.stage !== 'debate' && r.stage !== 'cut') return null;
  if (r.unrankedReason === 'absence') return null;
  const p = s.players.find((x) => x.seatId === r.roles[role]);
  if (!p || p.connected || p.disconnectedAt === null) return null;
  return Math.max(p.disconnectedAt, r.briefing.startedAt) + LONG_ABSENCE_MS;
}

/** 지금 상태에서 예정된 시간 이벤트 전부 (시각 무관) */
export function pendingEvents(s: GameState): EngineEvent[] {
  const r = s.round;
  if (s.phase !== 'round' || !r) return [];
  const out: EngineEvent[] = [];
  for (const role of ROLES) {
    const t = absenceAt(s, role);
    if (t !== null) out.push({ kind: 'absence', at: t, role });
  }
  switch (r.stage) {
    case 'briefing':
      out.push({ kind: 'briefing-deadline', at: r.briefing.deadline });
      break;
    case 'debate':
      if (r.debate && r.debate.turnIndex < TURN_COUNT) {
        out.push({ kind: 'turn-deadline', at: turnWindow(r.debate, r.debate.turnIndex).close, turn: r.debate.turnIndex });
      }
      break;
    case 'cut':
      if (r.cut) out.push({ kind: 'cut-deadline', at: r.cut.deadline });
      break;
    case 'jury':
      if (r.jury) out.push({ kind: 'jury-deadline', at: r.jury.deadline });
      break;
    case 'reveal':
      break;
  }
  return out;
}

/** 가장 이른 이벤트. 같은 시각이면 장기 이탈을 먼저 본다(그 시각까지 판이 진행 중이었으므로). */
export function nextEvent(s: GameState): EngineEvent | null {
  const evs = pendingEvents(s);
  if (evs.length === 0) return null;
  evs.sort((a, b) => a.at - b.at || (a.kind === 'absence' ? -1 : 0) - (b.kind === 'absence' ? -1 : 0));
  return evs[0]!;
}

/** 이벤트 하나를 처리한다(s 직접 수정). 모든 이벤트는 반드시 상태를 바꾼다(무한 반복 방지). */
export function applyEvent(s: GameState, ev: EngineEvent): void {
  const r = s.round!;
  switch (ev.kind) {
    case 'absence':
      // 'no-manual-line'(연습)보다 무거운 사유(미완료)이므로 덮어쓴다.
      r.unrankedReason = 'absence';
      return;
    case 'briefing-deadline':
      startDebate(s, ev.at);
      return;
    case 'turn-deadline':
      closeTurn(s, ev.at);
      return;
    case 'cut-deadline': {
      const c = r.cut!;
      if (c.sealed.A !== null && c.sealed.B !== null) {
        startJury(s, ev.at); // 방어: 둘 다 봉인하면 즉시 배심으로 넘어가므로 정상 흐름에서는 오지 않음
      } else if (!c.graceUsed) {
        c.deadline += GRACE_MS;
        c.graceUsed = true;
      } else {
        r.incompleteReason = 'cut-missing';
        enterReveal(s, ev.at);
      }
      return;
    }
    case 'jury-deadline': {
      const j = r.jury!;
      const votes = Object.keys(j.ballots).length;
      if (!allJurorsVoted(s) && !j.graceUsed) {
        j.deadline += GRACE_MS;
        j.graceUsed = true;
      } else if (votes >= 1) {
        enterReveal(s, ev.at);
      } else {
        r.incompleteReason = 'no-ballots';
        enterReveal(s, ev.at);
      }
      return;
    }
  }
}
