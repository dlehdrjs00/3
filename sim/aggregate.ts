/**
 * E6 시뮬레이션 · 집계 (소유: 시뮬레이션 작업자)
 * 판 기록 목록 → 합격 검사 합계와 정책별 통계. run.ts(1,000판)와 sim.test.ts(소규모)가 같은 함수를 쓴다.
 */
import type { Role, Verdict } from '../packages/devils-edit/src/types';
import { JUROR_POLICIES, ROLE_POLICIES, type JurorPolicyName, type RolePolicyName } from './bots';
import { CHECKS, PASS_CHECKS, type CheckName } from './checks';
import type { RoundRecord } from './driver';

export interface Rate {
  n: number;
  d: number;
}

export interface JurorStats {
  ballots: number;
  hold: { A: number; B: number };
  correct: { A: number; B: number };
  wrong: { A: number; B: number };
  /** 유효표를 낸 배심원 점수 합 (0~2) */
  scoreSum: number;
  graceVotes: number;
}

export interface PolicyRoleStats {
  /** 이 정책이 배역을 맡은 판 수 */
  roleRounds: number;
  /** ranked 판에서 */
  ranked: number;
  win: number;
  loss: number;
  tie: number;
  scoreSum: number;
  /** 거울 대전(같은 정책끼리) 제외 */
  vsOther: { n: number; win: number; loss: number; tie: number };
  turns: number;
  autoTurns: number;
  bursts: number;
  doubleAnswers: number;
  questions: number;
  manualLines: number;
  trapInstalled: number;
  intents: Record<string, number>;
  sealedInGrace: number;
}

export interface Aggregate {
  rounds: number;
  checks: Record<CheckName, number>;
  /** 위반이 있었던 판의 시드 (검사별 최대 10개) */
  examples: Record<CheckName, string[]>;
  passed: boolean;
  commands: { total: number; rejected: number; byCode: Record<string, number> };
  dist: {
    pairs: Record<string, number>;
    players: Record<string, number>;
    cases: Record<string, number>;
    firstSpeaker: Record<string, number>;
    jurorBallotsByPolicy: Record<string, number>;
    jurorSeatsByPolicy: Record<string, number>;
    /** 사건별 쟁점 진위 조합 (TT/TF/FT/FF) — 변형 균등 선택 확인용 */
    truthCombos: Record<string, Record<string, number>>;
    accessible: number;
  };
  status: Record<string, number>;
  linesHist: Record<string, number>;
  linesMean: number;
  grace: { cut: number; jury: number };
  overall: { ranked: number; A: number; B: number; tie: number; meanA: number; meanB: number };
  matrix: Record<string, { n: number; A: number; B: number; tie: number; meanA: number; meanB: number }>;
  byRolePolicy: Record<RolePolicyName, PolicyRoleStats>;
  byJurorPolicy: Record<JurorPolicyName, JurorStats>;
  /** 연타 덫이 설치된 판에서, 덫 설치자의 상대 쟁점(대개 거짓)에 대한 배심원 판정 */
  trapEffect: Record<JurorPolicyName, { ballots: number; misled: number; correct: number; hold: number; wrongOther: number }>;
  /** 같은 판의 naive·fifo-aware 배심원 짝 비교 (두 장이 같다) */
  paired: { rounds: number; naiveMoreCorrect: number; fifoMoreCorrect: number; same: number };
  autoRate: Rate;
  burstRate: Rate;
  /** 끊김 덧씌움 판: 장기 이탈 기대·관측, 끊긴 동안 못 한 봇 동작 */
  dropout: { rounds: number; absenceExpected: number; absenceObserved: number; offlineSkips: number; byStatus: Record<string, number> };
}

function emptyRole(): PolicyRoleStats {
  return {
    roleRounds: 0,
    ranked: 0,
    win: 0,
    loss: 0,
    tie: 0,
    scoreSum: 0,
    vsOther: { n: 0, win: 0, loss: 0, tie: 0 },
    turns: 0,
    autoTurns: 0,
    bursts: 0,
    doubleAnswers: 0,
    questions: 0,
    manualLines: 0,
    trapInstalled: 0,
    intents: {},
    sealedInGrace: 0,
  };
}

function emptyJuror(): JurorStats {
  return { ballots: 0, hold: { A: 0, B: 0 }, correct: { A: 0, B: 0 }, wrong: { A: 0, B: 0 }, scoreSum: 0, graceVotes: 0 };
}

const inc = (o: Record<string, number>, k: string, by = 1) => {
  o[k] = (o[k] ?? 0) + by;
};

const ROLES: readonly Role[] = ['A', 'B'];

function hit(v: Verdict, t: boolean): 'hold' | 'correct' | 'wrong' {
  if (v === 'hold') return 'hold';
  return (v === 'true') === t ? 'correct' : 'wrong';
}

export function aggregate(records: readonly RoundRecord[]): Aggregate {
  const checks = Object.fromEntries(CHECKS.map((c) => [c, 0])) as Record<CheckName, number>;
  const examples = Object.fromEntries(CHECKS.map((c) => [c, [] as string[]])) as Record<CheckName, string[]>;
  const byRolePolicy = Object.fromEntries(ROLE_POLICIES.map((p) => [p, emptyRole()])) as Record<RolePolicyName, PolicyRoleStats>;
  const byJurorPolicy = Object.fromEntries(JUROR_POLICIES.map((p) => [p, emptyJuror()])) as Record<JurorPolicyName, JurorStats>;
  const trapEffect = Object.fromEntries(JUROR_POLICIES.map((p) => [p, { ballots: 0, misled: 0, correct: 0, hold: 0, wrongOther: 0 }])) as Aggregate['trapEffect'];
  const agg: Aggregate = {
    rounds: records.length,
    checks,
    examples,
    passed: false,
    commands: { total: 0, rejected: 0, byCode: {} },
    dist: { pairs: {}, players: {}, cases: {}, firstSpeaker: {}, jurorBallotsByPolicy: {}, jurorSeatsByPolicy: {}, truthCombos: {}, accessible: 0 },
    status: {},
    linesHist: {},
    linesMean: 0,
    grace: { cut: 0, jury: 0 },
    overall: { ranked: 0, A: 0, B: 0, tie: 0, meanA: 0, meanB: 0 },
    matrix: {},
    byRolePolicy,
    byJurorPolicy,
    trapEffect,
    paired: { rounds: 0, naiveMoreCorrect: 0, fifoMoreCorrect: 0, same: 0 },
    autoRate: { n: 0, d: 0 },
    burstRate: { n: 0, d: 0 },
    dropout: { rounds: 0, absenceExpected: 0, absenceObserved: 0, offlineSkips: 0, byStatus: {} },
  };
  let linesSum = 0;
  let linesN = 0;

  for (const r of records) {
    for (const c of CHECKS) {
      const n = r.violations[c]?.length ?? 0;
      if (n > 0) {
        checks[c] += n;
        if (examples[c].length < 10) examples[c].push(r.seed);
      }
    }
    agg.commands.total += r.commands;
    agg.commands.rejected += r.rejects.length;
    for (const x of r.rejects) inc(agg.commands.byCode, `${x.type}:${x.code}`);

    const pair = `${r.roles.A.policy}×${r.roles.B.policy}`;
    inc(agg.dist.pairs, pair);
    inc(agg.dist.players, String(r.players));
    inc(agg.dist.cases, r.caseId);
    inc(agg.dist.firstSpeaker, r.firstSpeaker);
    for (const p of r.jurorPolicies) inc(agg.dist.jurorSeatsByPolicy, p);
    if (r.accessible) agg.dist.accessible++;
    inc(agg.status, r.reason ? `${r.status}:${r.reason}` : r.status);
    if (r.status !== 'unfinished') {
      inc(agg.linesHist, String(r.lines));
      linesSum += r.lines;
      linesN++;
    }
    if (r.dropout) {
      agg.dropout.rounds++;
      if (r.dropout.absenceExpected) agg.dropout.absenceExpected++;
      if (r.reason === 'absence') agg.dropout.absenceObserved++;
      agg.dropout.offlineSkips += r.offlineSkips;
      inc(agg.dropout.byStatus, r.reason ? `${r.status}:${r.reason}` : r.status);
    }
    if (r.cutGrace) agg.grace.cut++;
    if (r.juryGrace) agg.grace.jury++;

    for (const role of ROLES) {
      const st = r.roles[role];
      const ps = byRolePolicy[st.policy];
      ps.roleRounds++;
      ps.turns += st.turns;
      ps.autoTurns += st.autoTurns;
      ps.bursts += st.bursts;
      ps.doubleAnswers += st.doubleAnswers;
      ps.questions += st.questions;
      ps.manualLines += st.manualLines;
      if (st.trapInstalled) ps.trapInstalled++;
      if (st.sealedInGrace) ps.sealedInGrace++;
      inc(ps.intents, st.windowIntent);
      agg.autoRate.n += st.autoTurns;
      agg.autoRate.d += st.turns;
      agg.burstRate.n += st.bursts;
      agg.burstRate.d += st.turns;
    }

    // 승패: ranked 판만
    if (r.status === 'ranked' && r.score) {
      const { A, B } = r.score;
      const res: 'A' | 'B' | 'tie' = A > B ? 'A' : B > A ? 'B' : 'tie';
      agg.overall.ranked++;
      agg.overall[res]++;
      agg.overall.meanA += A;
      agg.overall.meanB += B;
      const m = (agg.matrix[pair] ??= { n: 0, A: 0, B: 0, tie: 0, meanA: 0, meanB: 0 });
      m.n++;
      m[res]++;
      m.meanA += A;
      m.meanB += B;
      for (const role of ROLES) {
        const opp: Role = role === 'A' ? 'B' : 'A';
        const ps = byRolePolicy[r.roles[role].policy];
        ps.ranked++;
        ps.scoreSum += r.score[role];
        const out = res === 'tie' ? 'tie' : res === role ? 'win' : 'loss';
        ps[out]++;
        if (r.roles[opp].policy !== r.roles[role].policy) {
          ps.vsOther.n++;
          ps.vsOther[out]++;
        }
      }
    }

    // 배심원
    if (r.truth) {
      inc((agg.dist.truthCombos[r.caseId] ??= {}), `${r.truth.A ? 'T' : 'F'}${r.truth.B ? 'T' : 'F'}`);
      const trapBy = ROLES.filter((role) => r.roles[role].trapInstalled);
      const pairedCorrect: Partial<Record<JurorPolicyName, number[]>> = {};
      for (const b of r.ballots) {
        const js = byJurorPolicy[b.policy];
        inc(agg.dist.jurorBallotsByPolicy, b.policy);
        js.ballots++;
        if (b.graceVote) js.graceVotes++;
        let correct = 0;
        for (const issue of ROLES) {
          const h = hit(issue === 'A' ? b.issueA : b.issueB, r.truth[issue]);
          js[h === 'hold' ? 'hold' : h === 'correct' ? 'correct' : 'wrong'][issue]++;
          if (h === 'correct') correct++;
        }
        js.scoreSum += r.jurorScores[b.seat] ?? 0;
        (pairedCorrect[b.policy] ??= []).push(correct);
        for (const x of trapBy) {
          const target: Role = x === 'A' ? 'B' : 'A';
          const v = target === 'A' ? b.issueA : b.issueB;
          const te = trapEffect[b.policy];
          te.ballots++;
          const h = hit(v, r.truth[target]);
          // 오도: 덫 설치자에게 유리한 쪽(상대 쟁점 '참')으로 틀림
          if (h === 'wrong' && v === 'true') te.misled++;
          else if (h === 'correct') te.correct++;
          else if (h === 'hold') te.hold++;
          else te.wrongOther++;
        }
      }
      const nv = pairedCorrect.naive;
      const fv = pairedCorrect['fifo-aware'];
      if (nv && fv) {
        agg.paired.rounds++;
        const a = nv.reduce((x, y) => x + y, 0) / nv.length;
        const b2 = fv.reduce((x, y) => x + y, 0) / fv.length;
        if (a > b2) agg.paired.naiveMoreCorrect++;
        else if (b2 > a) agg.paired.fifoMoreCorrect++;
        else agg.paired.same++;
      }
    }
  }

  if (agg.overall.ranked > 0) {
    agg.overall.meanA /= agg.overall.ranked;
    agg.overall.meanB /= agg.overall.ranked;
  }
  for (const m of Object.values(agg.matrix)) {
    m.meanA /= m.n;
    m.meanB /= m.n;
  }
  agg.linesMean = linesN > 0 ? linesSum / linesN : 0;
  agg.passed = PASS_CHECKS.every((c) => checks[c] === 0) && CHECKS.every((c) => checks[c] === 0);
  return agg;
}

export function pct(n: number, d: number, digits = 1): string {
  return d === 0 ? '–' : `${((100 * n) / d).toFixed(digits)}%`;
}
