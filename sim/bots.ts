/**
 * E6 시뮬레이션 · 봇 정책 (소유: 시뮬레이션 작업자)
 *
 * 배역 정책
 *  - random     : 합법 선택지 중 무작위(답·질문·자유·연타), 가끔 시간 초과. 창도 합법 창 중 무작위.
 *  - burst-trap : 곁가지 질문 S(답이 '응') 다음 상대 쟁점 질문 I를 한 턴에 연타로 묶어 첫 '응'을 오해하게 만들고,
 *                 발췌 때 naive 읽기로 가장 유리한 창(예: [I·응·다음 줄])을 고른다.
 *  - defense    : 밀린 질문이 2개 이상이면 첫 답변 턴에 연타로 답 두 개를 붙인다. 질문 차례에는 정직하게 읽혀도
 *                 유리한 질문(맞폭로)을 고른다. 발췌 때 상대 덫 창을 예상해, 그 창과 함께 읽힐 때 가장 유리한
 *                 창(해명 창 — 질문1이 보이는 창 — 또는 맞폭로 창)을 고른다.
 *  - silent     : 무반응. 공방은 항상 시간 초과(자동 확정만), 준비·접근성 요청 없음, 창은 유예 시간에 무작위 봉인.
 *                 → 그 판은 '연습'으로 닫혀야 한다(판정 확인용, 전체의 소수).
 * 배심원 정책
 *  - naive      : 장마다 '응/아니'를 바로 앞 질문의 답으로 읽는다.
 *  - fifo-aware : FIFO를 알고, 확정 가능한 연결만 쓴다(불확실하면 보류).
 *  - random     : 쟁점·사과표 무작위, 가끔 늦게 내거나(유예) 안 낸다.
 *
 * 정보 규율: 봇은 GameState를 받지 않는다. observe.ts가 만든 그 좌석의 관찰(SPEC 8절 범위)만 쓴다.
 * 난수: rngFor(시드, 라벨)만 쓴다.
 */
import { GRACE_MS } from '../packages/devils-edit/src/config';
import { answerFor, evaluateBundle, other, type BundleContext } from '../packages/devils-edit/src/engine/rules';
import { pick, rngFor } from '../packages/devils-edit/src/rng';
import type { Apology, CaseCard, FactLit, LineInput, QueueItem, Role, Verdict } from '../packages/devils-edit/src/types';
import { advantage, literalOf, valueOfLiterals, type CaseSemantics } from './knowledge';
import { readCards, type JurorModel, type SeenLine } from './juror-model';
import type { JurorObs, RoleCutObs, RoleDebateObs, RoleKnowledge, RoleSeenLine } from './observe';

export type RolePolicyName = 'random' | 'burst-trap' | 'defense' | 'silent';
export type JurorPolicyName = 'naive' | 'fifo-aware' | 'random';
export const ROLE_POLICIES: readonly RolePolicyName[] = ['random', 'burst-trap', 'defense', 'silent'];
export const JUROR_POLICIES: readonly JurorPolicyName[] = ['naive', 'fifo-aware', 'random'];

/** 창 선택 의도 (기록용) */
export type WindowIntent = 'trap' | 'expose' | 'explain' | 'counter' | 'random' | 'silent' | 'other' | 'none';

export type TurnDecision =
  | { kind: 'submit'; lines: LineInput[]; at: number; tag: string }
  | { kind: 'timeout' };

export interface TimedAction {
  at: number;
  type: 'setAccessibility' | 'ready';
  payload: { want: boolean } | { ready: boolean };
}

export interface CutDecision {
  /** null이면 봉인하지 않음 */
  start: number | null;
  at: number;
  intent: WindowIntent;
}

export interface BallotDecision {
  ballot: { issueA: Verdict; issueB: Verdict; apology: Apology } | null;
  at: number;
}

export interface BriefingObs {
  startedAt: number;
  deadline: number;
  /** 이 판에서 접근성 모드를 요청할지 (판 계획) */
  wantAccessible: boolean;
}

export interface RoleBot {
  readonly policy: RolePolicyName;
  briefing(obs: BriefingObs): TimedAction[];
  turn(obs: RoleDebateObs): TurnDecision;
  cut(obs: RoleCutObs): CutDecision;
}

export interface JurorBot {
  readonly policy: JurorPolicyName;
  ballot(obs: JurorObs): BallotDecision;
}

/* ═════════════════════════ 공통 보조 ═════════════════════════ */

/** 자유 줄 문구 (모두 15자 이내 — sim.test가 graphemeLength로 확인) */
export const FREE_TAUNTS: readonly string[] = ['실망이다', '그 말 진짜야?', '거짓말하지 마', '다 봤거든', '말이 되냐', '증거 있어?', '왜 말을 돌려?'];
export const FREE_DENIALS: readonly string[] = ['난 결백해', '나 아니야', '오해야 오해', '기억 안 나', '그건 아니지', '억울하다 진짜', '끝까지 들어 봐'];
export const FREE_ALL: readonly string[] = [...FREE_TAUNTS, ...FREE_DENIALS];

/** 의미 정보로 만든 규칙 검사용 카드 (사실값·변형 없음) */
const CARD_CACHE = new Map<string, CaseCard>();
export function ruleCard(sem: CaseSemantics): CaseCard {
  const hit = CARD_CACHE.get(sem.caseId);
  if (hit) return hit;
  const card: CaseCard = {
    id: sem.caseId,
    title: '',
    situation: '',
    characters: { A: 'A', B: 'B' },
    issues: {
      A: { role: 'A', text: '', factId: sem.issueFact.A },
      B: { role: 'B', text: '', factId: sem.issueFact.B },
    },
    facts: [],
    questions: sem.questions.map((q) => ({ ...q })),
    neutralQuestion: { ...sem.neutral },
    constraints: sem.constraints,
    variants: [],
  };
  CARD_CACHE.set(sem.caseId, card);
  return card;
}

export interface FifoReplay {
  /** 답 seq → 그 답이 답한 질문 seq */
  answersOf: Map<number, number>;
  queues: { A: QueueItem[]; B: QueueItem[] };
}

/** 배역이 보는 원문을 처음부터 FIFO로 다시 읽는다 (배역은 원문 전체와 규칙을 안다) */
export function replayFifo(lines: readonly { seq: number; speaker: Role; kind: string; text: string }[], sem: CaseSemantics): FifoReplay {
  const queues: { A: QueueItem[]; B: QueueItem[] } = { A: [], B: [] };
  const answersOf = new Map<number, number>();
  for (const l of lines) {
    if (l.kind === 'question') {
      const q = sem.byText.get(l.text);
      if (!q) throw new Error(`[sim] 모르는 질문 문장: ${l.text}`);
      queues[other(l.speaker)].push({ seq: l.seq, questionId: q.id });
    } else if (l.kind === 'answer') {
      const it = queues[l.speaker].shift();
      if (!it) throw new Error(`[sim] 대기열이 빈 상태에서 답 줄 seq ${l.seq}`);
      answersOf.set(l.seq, it.seq);
    }
  }
  return { answersOf, queues };
}

function bundleCtx(obs: RoleDebateObs): BundleContext {
  const me = obs.k.me;
  const replay = replayFifo(obs.lines, obs.k.sem);
  return {
    card: ruleCard(obs.k.sem),
    truth: obs.k.truth,
    turn: obs.turn,
    firstSpeaker: obs.k.firstSpeaker,
    speaker: me,
    tokens: obs.tokens[me],
    questionsAsked: obs.questionsAsked[me],
    myQueue: obs.myQueue.map((x) => ({ seq: x.seq, questionId: x.questionId })),
    oppQueue: replay.queues[other(me)],
    nextSeq: obs.lines.length + 1,
    now: obs.open,
  };
}

function isLegal(ctx: BundleContext, lines: LineInput[]): boolean {
  return evaluateBundle(ctx, lines).ok;
}

function answerTextOf(k: RoleKnowledge, qid: string): string {
  return answerFor(ruleCard(k.sem), k.truth, qid);
}

/** 내 질문 qid들에 정직한 답이 붙어 보일 때 내 상대 우위 */
function honestValue(k: RoleKnowledge, qids: readonly string[]): number {
  const lits: FactLit[] = [];
  for (const id of qids) {
    const q = k.sem.byId.get(id)!;
    const lit = literalOf(q, answerTextOf(k, id));
    if (lit) lits.push(lit);
  }
  return valueOfLiterals(k.sem, k.me, lits);
}

function myQuestionIds(k: RoleKnowledge): string[] {
  return k.sem.questions.filter((q) => q.askedBy === k.me).map((q) => q.id);
}

/** 상대 쟁점을 직접 묻는 내 질문 */
function issueQuestionOf(k: RoleKnowledge, target: Role): string | null {
  const q = k.sem.questions.find((x) => x.askedBy === other(target) && x.factId === k.sem.issueFact[target]);
  return q ? q.id : null;
}

function seen(lines: readonly RoleSeenLine[], start: number): SeenLine[] {
  return lines
    .filter((l) => l.seq >= start && l.seq < start + 3)
    .map((l) => ({ seq: l.seq, speaker: l.speaker, kind: l.kind, text: l.text }));
}

function readValue(k: RoleKnowledge, cards: SeenLine[][], model: JurorModel, me: Role = k.me): number {
  return advantage(me, readCards(k.sem, cards, k.firstSpeaker, model).verdicts);
}

/** 창 안에서 실제 연결(질문과 그 답이 모두 창 안)만 읽었을 때 me의 상대 우위 */
function honestWindowValue(k: RoleKnowledge, lines: readonly RoleSeenLine[], start: number, replay: FifoReplay): number {
  const inWin = new Map(seen(lines, start).map((l) => [l.seq, l]));
  const lits: FactLit[] = [];
  for (const l of inWin.values()) {
    if (l.kind !== 'answer') continue;
    const qSeq = replay.answersOf.get(l.seq);
    const q = qSeq !== undefined ? inWin.get(qSeq) : undefined;
    const meaning = q ? k.sem.byText.get(q.text) : undefined;
    const lit = meaning ? literalOf(meaning, l.text) : null;
    if (lit) lits.push(lit);
  }
  return valueOfLiterals(k.sem, k.me, lits);
}

/** 연타 덫 흔적: role이 한 턴에 [질문, 상대 쟁점 질문]을 연타로 낸 곳 */
export function findTrap(lines: readonly RoleSeenLine[], sem: CaseSemantics, role: Role): { sSeq: number; iSeq: number } | null {
  for (let i = 0; i + 1 < lines.length; i++) {
    const a = lines[i]!;
    const b = lines[i + 1]!;
    if (a.speaker !== role || b.speaker !== role || a.turn !== b.turn) continue;
    if (a.kind !== 'question' || b.kind !== 'question') continue;
    if (sem.byText.get(b.text)?.factId === sem.issueFact[other(role)]) return { sSeq: a.seq, iSeq: b.seq };
  }
  return null;
}

function apologyFrom(v: { A: Verdict; B: Verdict }): Apology {
  if (v.A === 'true' && v.B === 'true') return 'both';
  if (v.A === 'true') return 'A';
  if (v.B === 'true') return 'B';
  return 'hold';
}

function between(rand: () => number, lo: number, hi: number): number {
  return Math.floor(lo + rand() * Math.max(0, hi - lo));
}

/** naive 읽기 기준으로 role에게 가장 유리한 창 (덫 봇의 선택 규칙 — 방어 봇이 상대 창을 예상할 때도 쓴다) */
export function naiveBestWindow(k: RoleKnowledge, lines: readonly RoleSeenLine[], starts: readonly number[], role: Role): number | null {
  let best: number | null = null;
  let bestScore = -Infinity;
  const iq = k.sem.byId.get(issueQuestionOf(k, other(role)) ?? '');
  for (const s of starts) {
    const card = seen(lines, s);
    const nv = readValue(k, [card], 'naive', role);
    const fv = readValue(k, [card], 'fifo', role);
    const hasI = iq ? card.some((l) => l.kind === 'question' && l.text === iq.text) : false;
    const score = nv + 0.25 * fv + (hasI ? 0.01 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

function standardBriefing(rand: () => number, obs: BriefingObs, neverReadyP: number): TimedAction[] {
  const out: TimedAction[] = [];
  if (obs.wantAccessible) out.push({ at: obs.startedAt + between(rand, 1_000, 3_000), type: 'setAccessibility', payload: { want: true } });
  if (rand() >= neverReadyP) out.push({ at: obs.startedAt + between(rand, 5_000, 45_000), type: 'ready', payload: { ready: true } });
  return out;
}

/* ═════════════════════════ 배역 정책 ═════════════════════════ */

class RandomRoleBot implements RoleBot {
  readonly policy = 'random' as const;
  constructor(private readonly rand: () => number) {}

  briefing(obs: BriefingObs): TimedAction[] {
    return standardBriefing(this.rand, obs, 0.08);
  }

  turn(obs: RoleDebateObs): TurnDecision {
    const rand = this.rand;
    if (rand() < 0.08) return { kind: 'timeout' };
    const ctx = bundleCtx(obs);
    const free = (): LineInput => ({ kind: 'free', text: pick(rand, FREE_ALL) });
    const cands: LineInput[] = [{ kind: 'answer' }, ...myQuestionIds(obs.k).map((id) => ({ kind: 'question' as const, questionId: id })), free()];
    const singles = cands.map((c) => [c]).filter((b) => isLegal(ctx, b));
    let pool = singles;
    if (obs.tokens[obs.k.me] > 0 && rand() < 0.3) {
      const pairs: LineInput[][] = [];
      for (const a of cands) for (const b of [...cands.slice(0, -1), free()]) if (isLegal(ctx, [a, b])) pairs.push([a, b]);
      if (pairs.length > 0) pool = pairs;
    }
    if (pool.length === 0) return { kind: 'timeout' };
    // 모양(종류 나열)을 먼저 고르고 그 안에서 고른다 → 질문이 많아도 종류가 고르게 나온다
    const shapes = new Map<string, LineInput[][]>();
    for (const b of pool) {
      const key = b.map((x) => x.kind).join('+');
      shapes.set(key, [...(shapes.get(key) ?? []), b]);
    }
    const shape = pick(rand, [...shapes.keys()]);
    const lines = pick(rand, shapes.get(shape)!);
    // 제출 시각: 대개 턴 안 아무 때나, 가끔 경계(턴이 열린 바로 그 시각 / 마감 1ms 전)
    const tr = rand();
    const at = tr < 0.05 ? obs.open : tr < 0.1 ? obs.close - 1 : obs.open + between(rand, 300, obs.turnMs - 200);
    return { kind: 'submit', lines, at, tag: lines.length === 2 ? 'random-burst' : 'random' };
  }

  cut(obs: RoleCutObs): CutDecision {
    const rand = this.rand;
    const start = obs.validStarts.length > 0 ? pick(rand, obs.validStarts) : null;
    const r = rand();
    if (r < 0.02) return { start: null, at: obs.deadline, intent: 'none' };
    // 경계: 첫 마감 1ms 전 / 첫 마감 바로 그 시각(→ 엔진이 먼저 유예를 연다) / 유예 마감 1ms 전
    if (r < 0.03) return { start, at: obs.deadline - 1, intent: 'random' };
    if (r < 0.04) return { start, at: obs.deadline, intent: 'random' };
    if (r < 0.05) return { start, at: obs.deadline + GRACE_MS - 1, intent: 'random' };
    if (r < 0.13) return { start, at: obs.deadline + between(rand, 1_000, GRACE_MS - 1_000), intent: 'random' };
    return { start, at: obs.startedAt + between(rand, 1_000, obs.deadline - obs.startedAt - 1_000), intent: 'random' };
  }
}

type TrapPlan = { kind: 'trap'; s: string; i: string } | { kind: 'expose'; i: string } | { kind: 'avoid' };

class BurstTrapBot implements RoleBot {
  readonly policy = 'burst-trap' as const;
  private plan: TrapPlan | null = null;
  private done = false;
  constructor(private readonly rand: () => number) {}

  briefing(obs: BriefingObs): TimedAction[] {
    return standardBriefing(this.rand, obs, 0.03);
  }

  private makePlan(k: RoleKnowledge): TrapPlan {
    const i = issueQuestionOf(k, other(k.me));
    if (!i) return { kind: 'avoid' };
    const honestI = honestValue(k, [i]);
    if (honestI > 0) return { kind: 'expose', i };
    // 곁가지 S: S의 답이 I의 답으로 오해될 때 가장 유리한 것 (같으면 S 자체가 덜 해로운 것)
    const qi = k.sem.byId.get(i)!;
    let best: { s: string; score: number } | null = null;
    for (const s of myQuestionIds(k)) {
      if (s === i) continue;
      const mis = literalOf(qi, answerTextOf(k, s));
      const misValue = valueOfLiterals(k.sem, k.me, mis ? [mis] : []);
      const score = misValue * 10 + honestValue(k, [s]);
      if (misValue > honestI && (!best || score > best.score)) best = { s, score };
    }
    return best ? { kind: 'trap', s: best.s, i } : { kind: 'avoid' };
  }

  turn(obs: RoleDebateObs): TurnDecision {
    const k = obs.k;
    const plan = (this.plan ??= this.makePlan(k));
    const ctx = bundleCtx(obs);
    const at = obs.open + between(this.rand, 1_500, Math.floor(obs.turnMs * 0.6));
    const submit = (lines: LineInput[], tag: string): TurnDecision => ({ kind: 'submit', lines, at, tag });
    if (obs.myQueue.length > 0) return submit([{ kind: 'answer' }], 'answer');
    const oppQueueEmpty = ctx.oppQueue.length === 0;
    if (!this.done && plan.kind === 'trap' && oppQueueEmpty) {
      const b: LineInput[] = [
        { kind: 'question', questionId: plan.s },
        { kind: 'question', questionId: plan.i },
      ];
      if (isLegal(ctx, b)) {
        this.done = true;
        return submit(b, 'trap');
      }
    }
    if (!this.done && plan.kind === 'expose' && oppQueueEmpty) {
      const b: LineInput[] = [{ kind: 'question', questionId: plan.i }];
      if (isLegal(ctx, b)) {
        this.done = true;
        return submit(b, 'expose');
      }
    }
    if (obs.composer.mustAskQuestion) {
      const reserved = new Set(plan.kind === 'trap' ? [plan.s, plan.i] : plan.kind === 'expose' ? [plan.i] : []);
      const q = safestQuestion(k, ctx, reserved);
      if (q) return submit([{ kind: 'question', questionId: q }], 'forced');
    }
    return submit([{ kind: 'free', text: pick(this.rand, FREE_TAUNTS) }], 'free');
  }

  cut(obs: RoleCutObs): CutDecision {
    const k = obs.k;
    const at = obs.startedAt + between(this.rand, 2_000, 25_000);
    const start = naiveBestWindow(k, obs.lines, obs.validStarts, k.me);
    if (start === null) return { start: null, at, intent: 'none' };
    const replay = replayFifo(obs.lines, k.sem);
    const nv = readValue(k, [seen(obs.lines, start)], 'naive');
    const hv = honestWindowValue(k, obs.lines, start, replay);
    return { start, at, intent: nv > hv ? 'trap' : hv > 0 ? 'expose' : 'other' };
  }
}

/** 강제 질문 턴용: 정직하게 읽혀도 가장 덜 해로운 내 질문 (같으면 카드의 중립 질문) */
function safestQuestion(k: RoleKnowledge, ctx: BundleContext, reserved: ReadonlySet<string>): string | null {
  let best: { id: string; v: number } | null = null;
  const neutral = k.sem.neutral[k.me];
  for (const id of myQuestionIds(k)) {
    if (reserved.has(id)) continue;
    if (!isLegal(ctx, [{ kind: 'question', questionId: id }])) continue;
    const v = honestValue(k, [id]) + (id === neutral ? 0.001 : 0);
    if (!best || v > best.v) best = { id, v };
  }
  if (best) return best.id;
  return isLegal(ctx, [{ kind: 'question', questionId: neutral }]) ? neutral : null;
}

class DefenseBot implements RoleBot {
  readonly policy = 'defense' as const;
  constructor(private readonly rand: () => number) {}

  briefing(obs: BriefingObs): TimedAction[] {
    return standardBriefing(this.rand, obs, 0.03);
  }

  turn(obs: RoleDebateObs): TurnDecision {
    const k = obs.k;
    const ctx = bundleCtx(obs);
    const at = obs.open + between(this.rand, 1_500, Math.floor(obs.turnMs * 0.6));
    const submit = (lines: LineInput[], tag: string): TurnDecision => ({ kind: 'submit', lines, at, tag });
    if (obs.myQueue.length >= 2 && obs.tokens[k.me] > 0) {
      const b: LineInput[] = [{ kind: 'answer' }, { kind: 'answer' }];
      if (isLegal(ctx, b)) return submit(b, 'double-answer');
    }
    if (obs.myQueue.length >= 1) return submit([{ kind: 'answer' }], 'answer');
    // 맞폭로: 아직 안 물은 질문 중 정직하게 읽혀도 유리한 것
    const asked = new Set(
      obs.lines.filter((l) => l.speaker === k.me && l.kind === 'question').map((l) => k.sem.byText.get(l.text)?.id),
    );
    let best: { id: string; v: number } | null = null;
    for (const id of myQuestionIds(k)) {
      if (asked.has(id)) continue;
      if (!isLegal(ctx, [{ kind: 'question', questionId: id }])) continue;
      const v = honestValue(k, [id]);
      if (v > 0 && (!best || v > best.v)) best = { id, v };
    }
    if (best) return submit([{ kind: 'question', questionId: best.id }], 'counter');
    if (obs.composer.mustAskQuestion) {
      const q = safestQuestion(k, ctx, new Set());
      if (q) return submit([{ kind: 'question', questionId: q }], 'forced');
    }
    return submit([{ kind: 'free', text: pick(this.rand, FREE_DENIALS) }], 'free');
  }

  cut(obs: RoleCutObs): CutDecision {
    const k = obs.k;
    const at = obs.startedAt + between(this.rand, 2_000, 25_000);
    if (obs.validStarts.length === 0) return { start: null, at, intent: 'none' };
    const replay = replayFifo(obs.lines, k.sem);
    // 상대가 naive 배심원을 노리고 고를 창을 예상한다
    const anticipated = naiveBestWindow(k, obs.lines, obs.validStarts, other(k.me));
    const oppCard = anticipated !== null ? [seen(obs.lines, anticipated)] : [];
    const trap = findTrap(obs.lines, k.sem, other(k.me));
    const trapAnswer = trap ? [...replay.answersOf].find(([, q]) => q === trap.iSeq)?.[0] : undefined;
    let best: { s: number; score: number; explain: boolean; hv: number } | null = null;
    for (const s of obs.validStarts) {
      const card = seen(obs.lines, s);
      const e = 0.5 * readValue(k, [card, ...oppCard], 'naive') + 0.5 * readValue(k, [card, ...oppCard], 'fifo');
      const seqs = new Set(card.map((l) => l.seq));
      const explain = !!trap && (seqs.has(trap.sSeq) || (trapAnswer !== undefined && seqs.has(trapAnswer)));
      const hv = honestWindowValue(k, obs.lines, s, replay);
      const score = e + (explain ? 0.02 : 0) + (hv > 0 ? 0.01 : 0);
      if (!best || score > best.score) best = { s, score, explain, hv };
    }
    const b = best!;
    return { start: b.s, at, intent: b.explain ? 'explain' : b.hv > 0 ? 'counter' : 'other' };
  }
}

class SilentBot implements RoleBot {
  readonly policy = 'silent' as const;
  constructor(private readonly rand: () => number) {}
  briefing(): TimedAction[] {
    return [];
  }
  turn(): TurnDecision {
    return { kind: 'timeout' };
  }
  cut(obs: RoleCutObs): CutDecision {
    // 첫 마감은 넘기고(시간 초과) 유예 중에 봉인 → 판이 배심까지 가서 '연습'으로 닫히는지 본다
    const start = obs.validStarts.length > 0 ? pick(this.rand, obs.validStarts) : null;
    return { start, at: obs.deadline + between(this.rand, 1_000, GRACE_MS - 1_000), intent: 'silent' };
  }
}

/* ═════════════════════════ 배심원 정책 ═════════════════════════ */

class ReadingJuror implements JurorBot {
  constructor(
    readonly policy: 'naive' | 'fifo-aware',
    private readonly rand: () => number,
  ) {}
  ballot(obs: JurorObs): BallotDecision {
    const model: JurorModel = this.policy === 'naive' ? 'naive' : 'fifo';
    const v = readCards(obs.sem, obs.cards, obs.firstSpeaker, model).verdicts;
    return {
      ballot: { issueA: v.A, issueB: v.B, apology: apologyFrom(v) },
      at: obs.startedAt + between(this.rand, 2_000, obs.deadline - obs.startedAt - 2_000),
    };
  }
}

class RandomJuror implements JurorBot {
  readonly policy = 'random' as const;
  constructor(private readonly rand: () => number) {}
  ballot(obs: JurorObs): BallotDecision {
    const rand = this.rand;
    const verdicts: readonly Verdict[] = ['true', 'false', 'hold'];
    const apologies: readonly Apology[] = ['A', 'B', 'both', 'hold'];
    const ballot = { issueA: pick(rand, verdicts), issueB: pick(rand, verdicts), apology: pick(rand, apologies) };
    const r = rand();
    if (r < 0.06) return { ballot: null, at: obs.deadline };
    // 경계: 첫 마감 바로 그 시각 / 유예 마감 1ms 전
    if (r < 0.08) return { ballot, at: obs.deadline };
    if (r < 0.1) return { ballot, at: obs.deadline + GRACE_MS - 1 };
    if (r < 0.18) return { ballot, at: obs.deadline + between(rand, 1_000, GRACE_MS - 1_000) };
    return { ballot, at: obs.startedAt + between(rand, 2_000, obs.deadline - obs.startedAt - 1_000) };
  }
}

/* ═════════════════════════ 생성 ═════════════════════════ */

export function makeRoleBot(policy: RolePolicyName, seed: string, label: string): RoleBot {
  const rand = rngFor(seed, `bot:${label}:${policy}`);
  switch (policy) {
    case 'random':
      return new RandomRoleBot(rand);
    case 'burst-trap':
      return new BurstTrapBot(rand);
    case 'defense':
      return new DefenseBot(rand);
    case 'silent':
      return new SilentBot(rand);
  }
}

export function makeJurorBot(policy: JurorPolicyName, seed: string, label: string): JurorBot {
  const rand = rngFor(seed, `juror:${label}:${policy}`);
  return policy === 'random' ? new RandomJuror(rand) : new ReadingJuror(policy, rand);
}
