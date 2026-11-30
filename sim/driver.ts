/**
 * E6 시뮬레이션 · 한 판 구동기 (소유: 시뮬레이션 작업자)
 *
 * 가짜 시계로 엔진 공개 API만 직접 구동한다:
 *   createGame → addPlayer → setRounds → start → (B 선공 판이면: 라운드 0 즉시 기권 → nextRound)
 *   → 브리핑(접근성·준비) → 턴마다 제출 또는 시간 초과(tick) → sealCut → submitBallot → 공개 → nextRound(종료)
 * 모든 명령 전에 tick(now)를 먼저 적용한다(room-core와 같은 계약). 시간을 되돌리지 않는다.
 */
import { GRACE_MS, LONG_ABSENCE_MS, TURN_COUNT } from '../packages/devils-edit/src/config';
import {
  addPlayer,
  applyCommand,
  caseOf,
  createGame,
  issueTruthOf,
  nextWakeAt,
  seatOfRole,
  setPresence,
  tick,
} from '../packages/devils-edit/src/engine/index';
import { speakerOf } from '../packages/devils-edit/src/engine/rules';
import { rngFor } from '../packages/devils-edit/src/rng';
import type { GameState, IncompleteReason, Role, RoundStatus, SeatId, Verdict } from '../packages/devils-edit/src/types';
import {
  findTrap,
  makeJurorBot,
  makeRoleBot,
  type JurorBot,
  type JurorPolicyName,
  type RoleBot,
  type RolePolicyName,
  type WindowIntent,
} from './bots';
import { checkRevealState, type CheckName, type Violations } from './checks';
import { semanticsOf } from './knowledge';
import { observeJuror, observeRoleCut, observeRoleDebate, type RoleSeenLine } from './observe';

export const SIM_T0 = 1_700_000_000_000;
/** 한 판(브리핑 150초 + 공방 최대 303초 + 발췌 60초 + 배심 75초 ≈ 10분)의 넉넉한 상한: 이 안에 공개·종료가 없으면 교착 */
export const SIM_MAX_MS = 30 * 60 * 1000;

export interface RoundPlan {
  index: number;
  seed: string;
  players: number;
  caseId: string;
  /** true면 라운드 0을 즉시 기권으로 넘기고 라운드 1(B 선공)을 측정 */
  bFirst: boolean;
  rolePolicies: { A: RolePolicyName; B: RolePolicyName };
  /** 측정 판 round.jurors 순서대로의 배심원 정책 */
  jurorPolicies: JurorPolicyName[];
  wantAccessible: { A: boolean; B: boolean };
  /** 배역 하나가 측정 판 도중 끊겼다가 돌아온다 (브리핑 시작 + offsetMs 에 끊기고 durationMs 뒤 복귀). 없으면 null */
  dropout: { role: Role; offsetMs: number; durationMs: number } | null;
}

export interface BallotRecord {
  seat: SeatId;
  policy: JurorPolicyName;
  issueA: Verdict;
  issueB: Verdict;
  apology: string;
  graceVote: boolean;
}

export interface RoleRoundStats {
  policy: RolePolicyName;
  manualLines: number;
  autoTurns: number;
  turns: number;
  bursts: number;
  doubleAnswers: number;
  questions: number;
  tags: Record<string, number>;
  window: number | null;
  windowIntent: WindowIntent;
  sealedInGrace: boolean;
  trapInstalled: boolean;
}

export interface RoundRecord {
  index: number;
  seed: string;
  players: number;
  caseId: string;
  firstSpeaker: Role;
  roundIndex: number;
  accessible: boolean;
  status: Exclude<RoundStatus, 'live'> | 'unfinished';
  reason: IncompleteReason | 'no-manual-line' | null;
  roles: { A: RoleRoundStats; B: RoleRoundStats };
  jurorPolicies: JurorPolicyName[];
  truth: { A: boolean; B: boolean } | null;
  score: { A: number; B: number } | null;
  jurorScores: Record<SeatId, number>;
  ballots: BallotRecord[];
  lines: number;
  cutGrace: boolean;
  juryGrace: boolean;
  /** 실행한 명령 수(봇 + 구동기) / 거절 */
  commands: number;
  rejects: { type: string; code: string; seat: SeatId }[];
  exceptions: string[];
  violations: Violations;
  /** 측정 판 공개 시각 − 게임 생성 시각 (가짜 시계) */
  simMs: number;
  /** 끊김 덧씌움: 실제 끊긴·복귀 시각과 장기 이탈 기대 여부 */
  dropout: { role: Role; at: number; until: number; absenceExpected: boolean } | null;
  /** 끊긴 동안 하지 못한 봇 동작 수 */
  offlineSkips: number;
}

/** 단계가 정해진 시각 안에 넘어가지 않음 = 교착 (엔진 예외와 구별해 기록) */
class StuckError extends Error {}

class Runner {
  now: number;
  commands = 0;
  rejects: { type: string; code: string; seat: SeatId }[] = [];
  /** 엔진 호출이 입력 상태를 바꾼 경우 (순수성 위반) */
  impure: string[] = [];
  offlineSkips = 0;
  /** 예정된 접속 변화 (시각순) */
  private presence: { at: number; seat: SeatId; connected: boolean }[] = [];
  constructor(
    public state: GameState,
    now: number,
  ) {
    this.now = now;
  }
  /** 엔진 호출 전후로 입력 상태의 JSON이 같은지 본다 */
  private pure<T>(what: string, f: () => T): T {
    const before = JSON.stringify(this.state);
    const out = f();
    if (JSON.stringify(this.state) !== before) this.impure.push(what);
    return out;
  }
  schedulePresence(seat: SeatId, connected: boolean, at: number): void {
    this.presence.push({ at, seat, connected });
    this.presence.sort((x, y) => x.at - y.at);
  }
  private tickTo(to: number): void {
    const n = this.pure(`tick@${to}`, () => tick(this.state, to));
    if (n) this.state = n;
    this.now = to;
  }
  /** to까지 시간을 보낸다. 그 사이 예정된 접속 변화는 제 시각에 (그 시각까지 tick한 뒤) 적용한다. */
  advance(to: number): void {
    if (to < this.now) throw new Error(`[sim] 시간 역행 ${to} < ${this.now}`);
    while (this.presence.length > 0 && this.presence[0]!.at <= to) {
      const ev = this.presence.shift()!;
      const at = Math.max(ev.at, this.now);
      this.tickTo(at);
      const n = this.pure(`setPresence@${at}`, () => setPresence(this.state, ev.seat, ev.connected, at));
      if (n) this.state = n;
    }
    this.tickTo(to);
  }
  online(seat: SeatId): boolean {
    return this.state.players.find((p) => p.seatId === seat)?.connected === true;
  }
  /** 봇 동작: 그 시각에 끊겨 있으면 하지 못한다 */
  act(seat: SeatId, type: string, payload: unknown, at: number): boolean {
    this.advance(Math.max(at, this.now));
    if (!this.online(seat)) {
      this.offlineSkips++;
      return false;
    }
    return this.cmd(seat, type, payload, this.now);
  }
  cmd(seat: SeatId, type: string, payload: unknown, at: number): boolean {
    this.advance(Math.max(at, this.now));
    this.commands++;
    const r = this.pure(`${type}@${this.now}`, () => applyCommand(this.state, seat, type, payload, this.now));
    if (r.ok) {
      this.state = r.state;
      return true;
    }
    this.rejects.push({ type, code: r.code, seat });
    return false;
  }
  /** 다음 깨울 시각으로 진행 (없으면 false) */
  wake(): boolean {
    const w = nextWakeAt(this.state);
    if (w === null) return false;
    this.advance(Math.max(w, this.now));
    return true;
  }
  stage(): string {
    return this.state.phase === 'round' ? (this.state.round?.stage ?? 'none') : this.state.phase;
  }
}

function emptyRoleStats(policy: RolePolicyName): RoleRoundStats {
  return {
    policy,
    manualLines: 0,
    autoTurns: 0,
    turns: 0,
    bursts: 0,
    doubleAnswers: 0,
    questions: 0,
    tags: {},
    window: null,
    windowIntent: 'none',
    sealedInGrace: false,
    trapInstalled: false,
  };
}

const ROLES: readonly Role[] = ['A', 'B'];

export interface PlayOptions {
  /** 테스트용: 측정 판 공개 직후 상태를 onReveal로 넘긴다 */
  onReveal?: (state: GameState) => void;
}

/** 한 판을 처음부터 끝까지 구동해 기록을 돌려준다(예외도 기록으로 남긴다) */
export function playRound(plan: RoundPlan, opts: PlayOptions = {}): RoundRecord {
  const rec: RoundRecord = {
    index: plan.index,
    seed: plan.seed,
    players: plan.players,
    caseId: plan.caseId,
    firstSpeaker: plan.bFirst ? 'B' : 'A',
    roundIndex: plan.bFirst ? 1 : 0,
    accessible: false,
    status: 'unfinished',
    reason: null,
    roles: { A: emptyRoleStats(plan.rolePolicies.A), B: emptyRoleStats(plan.rolePolicies.B) },
    jurorPolicies: plan.jurorPolicies.slice(),
    truth: null,
    score: null,
    jurorScores: {},
    ballots: [],
    lines: 0,
    cutGrace: false,
    juryGrace: false,
    commands: 0,
    rejects: [],
    exceptions: [],
    violations: {},
    simMs: 0,
    dropout: null,
    offlineSkips: 0,
  };
  const flag = (k: CheckName, msg: string) => ((rec.violations[k] ??= []).push(msg));
  let run: Runner | null = null;
  try {
    const T0 = SIM_T0;
    let s = createGame({
      roomId: `sim-${plan.index}`,
      roomCode: `S${String(plan.index).padStart(4, '0')}`,
      seed: plan.seed,
      hostSeatId: 's0',
      hostNickname: '봇0',
      now: T0,
      options: { caseOrder: [plan.caseId] },
    });
    for (let i = 1; i < plan.players; i++) s = addPlayer(s, `s${i}`, `봇${i}`, T0 + i);
    if (s.players.length !== plan.players) throw new Error(`[sim] 입장 ${s.players.length}명 ≠ ${plan.players}`);
    run = new Runner(s, T0 + plan.players);
    const limit = T0 + SIM_MAX_MS;
    const r = run;
    r.cmd('s0', 'setRounds', { rounds: plan.bFirst ? 2 : 1 }, T0 + 10);
    r.cmd('s0', 'start', {}, T0 + 20);
    if (plan.bFirst) {
      // 워밍업: 라운드 0은 A가 즉시 기권 → 공개(미완료) → 다음 판. 측정하지 않는다.
      r.cmd(seatOfRole(r.state, 'A'), 'forfeit', {}, r.now + 500);
      r.cmd('s0', 'nextRound', {}, r.now + 500);
    }
    const st = r.state;
    if (st.phase !== 'round' || !st.round || st.round.index !== rec.roundIndex || st.round.stage !== 'briefing') {
      throw new Error(`[sim] 측정 판 브리핑에 도달하지 못함 (phase ${st.phase}, stage ${st.round?.stage})`);
    }
    const round = st.round;
    if (round.firstSpeaker !== rec.firstSpeaker) flag('turnStructure', `첫 발언자 ${round.firstSpeaker} (기대 ${rec.firstSpeaker})`);
    const totalsBefore = { ...st.totals };
    const seats = { A: round.roles.A, B: round.roles.B };
    const bots: Record<Role, RoleBot> = {
      A: makeRoleBot(plan.rolePolicies.A, plan.seed, 'A'),
      B: makeRoleBot(plan.rolePolicies.B, plan.seed, 'B'),
    };
    if (round.jurors.length !== plan.jurorPolicies.length) throw new Error('[sim] 배심원 수와 정책 수가 다름');
    const jurors: { seat: SeatId; bot: JurorBot }[] = round.jurors.map((seat, i) => ({
      seat,
      bot: makeJurorBot(plan.jurorPolicies[i]!, plan.seed, `${i}:${seat}`),
    }));

    /* ── 브리핑 ── */
    const b = round.briefing;
    let dropAt = 0;
    let dropUntil = 0;
    if (plan.dropout) {
      dropAt = b.startedAt + plan.dropout.offsetMs;
      dropUntil = dropAt + plan.dropout.durationMs;
      r.schedulePresence(seats[plan.dropout.role], false, dropAt);
      r.schedulePresence(seats[plan.dropout.role], true, dropUntil);
    }
    const actions = ROLES.flatMap((role) =>
      bots[role]
        .briefing({ startedAt: b.startedAt, deadline: b.deadline, wantAccessible: plan.wantAccessible[role] })
        .map((a) => ({ ...a, seat: seats[role] })),
    ).sort((x, y) => x.at - y.at);
    for (const a of actions) {
      if (r.stage() !== 'briefing' || a.at >= b.deadline) break;
      r.act(a.seat, a.type, a.payload, a.at);
    }
    if (r.stage() === 'briefing') r.advance(b.deadline);
    if (r.stage() !== 'debate') throw new StuckError(`브리핑 마감 뒤에도 공방이 아님: ${r.stage()}`);
    rec.accessible = r.state.round!.debate!.accessible;

    /* ── 공방 ── */
    for (let guard = 0; r.stage() === 'debate'; guard++) {
      if (guard > TURN_COUNT + 2 || r.now > limit) break;
      const d = r.state.round!.debate!;
      const t = d.turnIndex;
      const open = d.startedAt + t * d.turnMs;
      const close = open + d.turnMs;
      const role = speakerOf(t, d.firstSpeaker);
      const seat = seats[role];
      if (r.now < open) r.advance(open);
      const stats = rec.roles[role];
      stats.turns++;
      // 끊긴 배역은 턴이 열려도 결정하지 못한다(자동 확정으로 넘어간다)
      const dec = r.online(seat) ? bots[role].turn(observeRoleDebate(r.state, seat)) : ({ kind: 'timeout' } as const);
      if (dec.kind === 'timeout' && !r.online(seat)) r.offlineSkips++;
      if (dec.kind === 'submit') {
        const at = Math.min(Math.max(dec.at, open), close - 1);
        if (r.act(seat, 'submitTurn', { turnIndex: t, lines: dec.lines }, at)) {
          stats.tags[dec.tag] = (stats.tags[dec.tag] ?? 0) + 1;
          if (dec.lines.length === 2) {
            stats.bursts++;
            if (dec.lines.every((x) => x.kind === 'answer')) stats.doubleAnswers++;
          }
        }
      }
      if (!r.state.round!.debate!.submitted && r.state.round!.debate!.turnIndex === t) stats.autoTurns++;
      r.advance(close);
    }
    if (r.stage() !== 'cut') throw new StuckError(`12턴 마감 뒤에도 발췌가 아님: ${r.stage()}`);

    /* ── 발췌 ── */
    const cutState = r.state.round!.cut!;
    const cutDecisions = ROLES.map((role) => ({ role, seat: seats[role], dec: bots[role].cut(observeRoleCut(r.state, seats[role])) }));
    for (const { role, dec } of cutDecisions) {
      rec.roles[role].windowIntent = dec.start === null ? 'none' : dec.intent;
      rec.roles[role].sealedInGrace = dec.start !== null && dec.at >= cutState.deadline;
    }
    // 봉인 시도 목록 (시각순). 끊겨서 못 했으면 복귀 2초 뒤에 한 번 더 시도한다(재접속한 사람이 발췌 화면으로 돌아옴).
    const seals = cutDecisions
      .filter((x) => x.dec.start !== null)
      .map((x) => ({ role: x.role, seat: x.seat, start: x.dec.start!, at: x.dec.at, retry: false }));
    while (seals.length > 0 && r.stage() === 'cut') {
      seals.sort((x, y) => x.at - y.at);
      const a = seals.shift()!;
      const skipsBefore = r.offlineSkips;
      if (r.act(a.seat, 'sealCut', { start: a.start }, a.at)) rec.roles[a.role].window = a.start;
      else if (r.offlineSkips > skipsBefore && !a.retry && plan.dropout?.role === a.role) {
        // 다시 시도는 유예까지 포함한 마지막 마감 전에만 (봉인 안 한 사람이 있으면 유예는 반드시 열린다)
        const retryAt = dropUntil + 2_000;
        if (retryAt > r.now && retryAt < cutState.deadline + GRACE_MS) seals.push({ ...a, at: retryAt, retry: true });
      }
    }
    for (let guard = 0; r.stage() === 'cut' && guard < 10 && r.now <= limit; guard++) r.wake();

    /* ── 배심 ── */
    if (r.stage() === 'jury') {
      const obs = observeJuror(r.state);
      const juryDeadline = r.state.round!.jury!.deadline;
      const decs = jurors.map((j) => ({ ...j, dec: j.bot.ballot(obs) })).sort((x, y) => x.dec.at - y.dec.at);
      for (const { seat, bot, dec } of decs) {
        if (!dec.ballot) continue;
        if (r.stage() !== 'jury') break;
        if (r.act(seat, 'submitBallot', dec.ballot, dec.at)) {
          rec.ballots.push({ seat, policy: bot.policy, ...dec.ballot, graceVote: dec.at >= juryDeadline });
        }
      }
      for (let guard = 0; r.stage() === 'jury' && guard < 10 && r.now <= limit; guard++) r.wake();
    }

    /* ── 공개 ── */
    const fin = r.state;
    if (r.stage() !== 'reveal' || r.now > limit) {
      flag('deadlock', `공개 미도달: stage ${r.stage()}, 경과 ${r.now - T0}ms`);
    } else {
      const fr = fin.round!;
      const fd = fr.debate!;
      rec.simMs = r.now - T0;
      rec.status = fr.status === 'live' ? 'unfinished' : fr.status;
      rec.reason = fr.incompleteReason ?? fr.unrankedReason ?? null;
      rec.truth = issueTruthOf(fin);
      rec.lines = fd.lines.length;
      rec.cutGrace = !!fr.cut?.graceUsed;
      rec.juryGrace = !!fr.jury?.graceUsed;
      rec.score = fr.reveal?.score ? { ...fr.reveal.score.roles } : null;
      rec.jurorScores = fr.reveal?.score ? { ...fr.reveal.score.jurors } : {};
      const sem = semanticsOf(caseOf(fin));
      const seenAll: RoleSeenLine[] = fd.lines.map((l) => ({ ...l }));
      for (const role of ROLES) {
        const st2 = rec.roles[role];
        st2.manualLines = fd.manualLines[role];
        st2.questions = fd.questionsAsked[role];
        st2.trapInstalled = findTrap(seenAll, sem, role) !== null;
        if (st2.window !== (fr.cut?.sealed[role] ?? null)) flag('illegalWindow', `${role} 기록 창 ${st2.window} ≠ 봉인 ${fr.cut?.sealed[role]}`);
      }
      if (plan.dropout) {
        // 장기 이탈 기대: 판 진행 중(브리핑~발췌) 연속 60초 이상 끊김 (SPEC 7). 발췌가 끝난 시각 = 배심 시작 또는 공개.
        const cutEnd = fr.jury ? fr.jury.startedAt : fr.reveal!.at;
        const from = Math.max(dropAt, b.startedAt);
        rec.dropout = {
          role: plan.dropout.role,
          at: dropAt - T0,
          until: dropUntil - T0,
          absenceExpected: from + LONG_ABSENCE_MS <= Math.min(dropUntil, cutEnd),
        };
      }
      opts.onReveal?.(fin);
      let found: Violations;
      try {
        found = checkRevealState(fin, totalsBefore, { absenceExpected: rec.dropout?.absenceExpected ?? false });
      } catch (e) {
        // 검사기가 읽지 못할 만큼 상태 모양이 깨졌다 = 턴 구조 오류로 본다(엔진 예외와 구별)
        found = { turnStructure: [`검사 중 예외: ${e instanceof Error ? e.message : String(e)}`] };
      }
      for (const [k, list] of Object.entries(found)) {
        for (const m of list ?? []) flag(k as CheckName, m);
      }
      // 공개는 안정 상태: 남은 타이머가 없어야 한다(있으면 서버가 헛도는 타이머를 건다)
      if (nextWakeAt(fin) !== null) flag('idleTimer', `공개 후 nextWakeAt=${nextWakeAt(fin)}`);
      if (tick(fin, r.now + SIM_MAX_MS) !== null) flag('idleTimer', '공개 후 먼 미래 tick이 상태를 바꿈');
      // 마무리: 다음 판 → 종료(측정 판이 마지막 판)
      r.cmd('s0', 'nextRound', {}, r.now + 1_000);
      if (r.state.phase !== 'ended') flag('deadlock', `nextRound 후 phase ${r.state.phase}`);
      else if (nextWakeAt(r.state) !== null || tick(r.state, r.now + SIM_MAX_MS) !== null) flag('idleTimer', '종료 후 타이머가 남음');
    }
  } catch (e) {
    if (e instanceof StuckError) {
      flag('deadlock', e.message);
    } else {
      rec.exceptions.push(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
      flag('engineException', rec.exceptions[rec.exceptions.length - 1]!);
    }
  }
  if (run) {
    rec.commands = run.commands;
    rec.rejects = run.rejects;
    rec.offlineSkips = run.offlineSkips;
    for (const x of run.rejects) flag('rejectedCommand', `${x.seat} ${x.type}: ${x.code}`);
    for (const x of run.impure) flag('impureEngine', `입력 상태 변경: ${x}`);
  }
  return rec;
}

/* ───────────── 판 계획 ───────────── */

/** 주 정책 조합 9종 (silent는 따로 소수 덧씌움) */
export const MAIN_PAIRS: readonly [RolePolicyName, RolePolicyName][] = [
  ['random', 'random'],
  ['random', 'burst-trap'],
  ['random', 'defense'],
  ['burst-trap', 'random'],
  ['burst-trap', 'burst-trap'],
  ['burst-trap', 'defense'],
  ['defense', 'random'],
  ['defense', 'burst-trap'],
  ['defense', 'defense'],
];

export const CASE_IDS: readonly string[] = ['wallet-dishes', 'group-project', 'band-room'];
const JUROR_ROTATION: readonly JurorPolicyName[] = ['naive', 'fifo-aware', 'random'];

export function seedFor(prefix: string, index: number): string {
  return `${prefix}-${String(index).padStart(4, '0')}`;
}

/**
 * 판 계획 (결정적).
 *  - 정책 조합 = i % 9, 사건 = ⌊i/9⌋ % 3, 인원 = 3 + (i + 2⌊i/27⌋) % 6 → 27판마다 9조합·3사건·6인원이 모두 나오고,
 *    162판이면 (조합, 사건, 인원) 162가지가 정확히 한 번씩 나온다.
 *  - silent 덧씌움: i % 25 = 7 → A, i % 25 = 19 → B, i % 100 = 45 → 둘 다 (≈ 9%).
 *  - 배심원 정책: k번째 배심원 = [naive, fifo-aware, random][(i + k) % 3] (같은 판에서 정책끼리 짝 비교 가능).
 *  - B 선공·접근성 모드는 시드 난수로 분배.
 *  - 끊김 덧씌움: i % 40 = 13 → A, i % 40 = 33 → B가 측정 판 도중 끊겼다 돌아온다(시각·길이는 시드 난수).
 */
export function planFor(index: number, prefix: string): RoundPlan {
  const seed = seedFor(prefix, index);
  const players = 3 + ((index + 2 * Math.floor(index / 27)) % 6);
  const caseId = CASE_IDS[Math.floor(index / 9) % 3]!;
  let [pa, pb] = MAIN_PAIRS[index % 9]!;
  if (index % 25 === 7) pa = 'silent';
  if (index % 25 === 19) pb = 'silent';
  if (index % 100 === 45) [pa, pb] = ['silent', 'silent'];
  const rand = rngFor(seed, 'plan');
  const bFirst = rand() < 0.5;
  const access = rand();
  const wantAccessible = access < 0.1 ? { A: true, B: true } : access < 0.15 ? { A: true, B: false } : { A: false, B: false };
  const jurorPolicies = Array.from({ length: players - 2 }, (_, k) => JUROR_ROTATION[(index + k) % 3]!);
  // 끊김 덧씌움(5%): 절반은 짧게(15~50초, 장기 이탈 아님), 절반은 길게(65~150초)
  const dropRole: Role | null = index % 40 === 13 ? 'A' : index % 40 === 33 ? 'B' : null;
  const dropout = dropRole
    ? {
        role: dropRole,
        offsetMs: 10_000 + Math.floor(rand() * 250_000),
        durationMs: rand() < 0.5 ? 15_000 + Math.floor(rand() * 35_000) : 65_000 + Math.floor(rand() * 85_000),
      }
    : null;
  return { index, seed, players, caseId, bFirst, rolePolicies: { A: pa, B: pb }, jurorPolicies, wantAccessible, dropout };
}
