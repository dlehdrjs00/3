/**
 * E6 시뮬레이션 소규모 검사 (소유: 시뮬레이션 작업자)
 *
 * 1,000판 본 실행(`npm run sim`)과 같은 구동기·검사로 90판을 돌려 모든 검사가 0인지 확인한다.
 * 아울러 배심원 읽기 모형(기준 장면)과 검사기 자체(일부러 망가뜨린 상태를 잡는지)를 확인한다.
 */
import { describe, expect, it } from 'vitest';
import { walletDishes } from '../packages/devils-edit/src/content/wallet-dishes';
import { checkFreeLine, graphemeLength } from '../packages/devils-edit/src/text';
import { FREE_LINE_MAX } from '../packages/devils-edit/src/config';
import type { GameState, LineKind, Role } from '../packages/devils-edit/src/types';
import { aggregate } from './aggregate';
import { FREE_ALL, JUROR_POLICIES, ROLE_POLICIES } from './bots';
import { CHECKS, checkRevealState, type CheckName } from './checks';
import { CASE_IDS, planFor, playRound, type RoundRecord } from './driver';
import { fifoLinks, naiveLinks, readCards, type SeenLine } from './juror-model';
import { semanticsOf } from './knowledge';
import { observeJuror, observeRoleCut, observeRoleDebate } from './observe';

const COUNT = 90;
const PREFIX = 'e6-test';

const plans = Array.from({ length: COUNT }, (_, i) => planFor(i, PREFIX));
const revealStates = new Map<number, GameState>();
const records: RoundRecord[] = plans.map((p) => playRound(p, { onReveal: (s) => revealStates.set(p.index, s) }));
const agg = aggregate(records);

describe('E6 소규모 시뮬레이션 (90판)', () => {
  it('사건 3종·인원 3~8·배역 정책 4종·배심원 정책 3종·첫 발언자 A/B를 모두 포함한다', () => {
    expect(new Set(plans.map((p) => p.caseId))).toEqual(new Set(CASE_IDS));
    expect(new Set(plans.map((p) => p.players))).toEqual(new Set([3, 4, 5, 6, 7, 8]));
    expect(new Set(plans.flatMap((p) => [p.rolePolicies.A, p.rolePolicies.B]))).toEqual(new Set(ROLE_POLICIES));
    expect(new Set(plans.flatMap((p) => p.jurorPolicies))).toEqual(new Set(JUROR_POLICIES));
    expect(new Set(records.map((r) => r.firstSpeaker))).toEqual(new Set<Role>(['A', 'B']));
    for (const c of CASE_IDS) {
      for (const p of ['random', 'burst-trap', 'defense'] as const) {
        const n = plans.filter((x) => x.caseId === c && (x.rolePolicies.A === p || x.rolePolicies.B === p)).length;
        expect(n, `${c} × ${p}`).toBeGreaterThan(0);
      }
    }
  });

  it.each(CHECKS.map((c) => [c]))('검사 %s = 0', (c: CheckName) => {
    const bad = records.find((r) => (r.violations[c]?.length ?? 0) > 0);
    expect(agg.checks[c], bad ? `${bad.seed}: ${bad.violations[c]!.slice(0, 3).join(' / ')}` : '').toBe(0);
  });

  it('모든 판이 공개에 도달하고 종료되며, 거절된 명령이 없다', () => {
    expect(records.every((r) => r.status !== 'unfinished')).toBe(true);
    expect(agg.commands.rejected).toBe(0);
    expect(agg.commands.total).toBeGreaterThan(COUNT * 15);
    expect(agg.passed).toBe(true);
  });

  it('silent가 낀 판은 연습(다른 미완료 사유가 겹치면 미완료)이고 순위에 반영되지 않는다', () => {
    const silent = records.filter((r) => r.roles.A.policy === 'silent' || r.roles.B.policy === 'silent');
    expect(silent.length).toBeGreaterThanOrEqual(5);
    for (const r of silent) {
      expect(['practice', 'incomplete'], r.seed).toContain(r.status);
      const st = r.roles.A.policy === 'silent' ? r.roles.A : r.roles.B;
      expect(st.manualLines).toBe(0);
      expect(st.autoTurns).toBe(6);
    }
    expect(silent.some((r) => r.status === 'practice')).toBe(true);
    // silent가 없으면 연습 판이 생기지 않는다(random이 6턴 모두 시간 초과할 확률은 무시할 만큼 작다)
    expect(records.filter((r) => r.status === 'practice').every((r) => silent.includes(r))).toBe(true);
  });

  it('끊김 덧씌움 판이 있고, 장기 이탈은 구동기가 기대한 판에서만 나온다', () => {
    const drop = records.filter((r) => r.dropout);
    expect(drop.length).toBe(plans.filter((p) => p.dropout).length);
    expect(drop.length).toBeGreaterThanOrEqual(2);
    for (const r of records) {
      if (r.reason === 'absence') expect(r.dropout?.absenceExpected, r.seed).toBe(true);
      if (r.dropout?.absenceExpected) expect(['absence', 'cut-missing', 'no-ballots'], r.seed).toContain(r.reason);
    }
  });

  it('정책이 의도대로 움직인다: 덫 설치·방어의 답 2개 연타·자동 확정은 random/silent에만', () => {
    expect(agg.byRolePolicy['burst-trap'].trapInstalled).toBeGreaterThan(0);
    expect(agg.byRolePolicy.defense.doubleAnswers).toBeGreaterThan(0);
    // 덫·방어 봇은 끊긴 판이 아니면 시간 초과하지 않는다
    const online = records.filter((r) => !r.dropout);
    for (const r of online) for (const role of ['A', 'B'] as const) {
      if (r.roles[role].policy === 'burst-trap' || r.roles[role].policy === 'defense') expect(r.roles[role].autoTurns, r.seed).toBe(0);
    }
    expect(agg.byRolePolicy.silent.manualLines).toBe(0);
    expect(agg.byRolePolicy['burst-trap'].intents.trap ?? 0).toBeGreaterThan(0);
  });

  it('fifo-aware 배심원은 오답이 없다(확정한 연결만 쓴다) — naive보다 보류 제외 정확도가 높다', () => {
    const f = agg.byJurorPolicy['fifo-aware'];
    expect(f.ballots).toBeGreaterThan(0);
    expect(f.wrong.A + f.wrong.B).toBe(0);
    expect(f.correct.A + f.correct.B).toBeGreaterThan(0);
    expect(agg.trapEffect['fifo-aware'].misled).toBe(0);
  });

  it('결정적: 같은 계획을 다시 돌리면 같은 기록이 나온다', () => {
    for (const i of [0, 7, 19, 45, 89]) {
      expect(JSON.stringify(playRound(plans[i]!))).toBe(JSON.stringify(records[i]));
    }
  });

  it('봇 관찰에는 연결키·질문 id·변형 id가 없다', () => {
    const [idx, s] = [...revealStates.entries()].find(([, st]) => st.round?.jury && st.round.cut?.sealed.A !== null)!;
    expect(idx).toBeGreaterThanOrEqual(0);
    const j = observeJuror(s);
    for (const card of j.cards) for (const l of card) expect(Object.keys(l).sort()).toEqual(['kind', 'seq', 'speaker', 'sworn', 'text']);
    expect(JSON.stringify(j)).not.toMatch(/answersSeq|questionId|variant|"auto"/);
    const role = observeRoleDebate(s, s.round!.roles.A);
    for (const l of role.lines) expect(Object.keys(l).sort()).toEqual(['auto', 'kind', 'seq', 'speaker', 'sworn', 'text', 'turn']);
    expect(JSON.stringify(role)).not.toMatch(/answersSeq|variantId|"variants"/);
    const cut = observeRoleCut(s, s.round!.roles.B);
    expect(JSON.stringify(cut)).not.toMatch(/answersSeq|variantId|"variants"/);
  });
});

/* ───────────── 배심원 읽기 모형: 기준 장면 ───────────── */

const sem = semanticsOf(walletDishes);
const L = (seq: number, speaker: Role, kind: LineKind, text: string): SeenLine => ({ seq, speaker, kind, text });
/** 기준 장면 5줄 (변형 wd-v1: 설거지 참, 지갑 거짓) */
const SCENE: SeenLine[] = [
  L(1, 'A', 'question', '어제 설거지 네가 했어?'),
  L(2, 'A', 'question', '내 지갑에 손댄 것도?'),
  L(3, 'B', 'answer', '응'),
  L(4, 'A', 'free', '실망이다'),
  L(5, 'B', 'answer', '아니'),
];
/** 준호가 첫 답변 턴에 연타: 3·4가 '응 / 아니'로 붙는다 */
const EARLY: SeenLine[] = [
  L(1, 'A', 'question', '어제 설거지 네가 했어?'),
  L(2, 'A', 'question', '내 지갑에 손댄 것도?'),
  L(3, 'B', 'answer', '응'),
  L(4, 'B', 'answer', '아니'),
  L(5, 'A', 'free', '실망이다'),
];
const win = (lines: SeenLine[], start: number) => lines.filter((l) => l.seq >= start && l.seq < start + 3);

describe('배심원 모형 — 기준 장면 (브리프 E1)', () => {
  it('naive는 민지의 창 2~4를 보고 ‘준호가 지갑에 손댔다’를 참으로 오해한다', () => {
    expect(naiveLinks(win(SCENE, 2)).get(3)).toBe(2);
    expect(readCards(sem, [win(SCENE, 2)], 'A', 'naive').verdicts).toEqual({ A: 'hold', B: 'true' });
  });

  it('fifo-aware는 같은 창에서 ‘응’이 보이지 않는 첫 질문(강제 질문)의 답임을 알고 보류한다', () => {
    const r = fifoLinks(win(SCENE, 2), 'A');
    expect(r.links.get(3)).toBe('hidden');
    expect(readCards(sem, [win(SCENE, 2)], 'A', 'fifo').verdicts).toEqual({ A: 'hold', B: 'hold' });
  });

  it('준호의 창 1~3과 민지의 창 3~5를 함께 보면 fifo-aware는 지갑 = 거짓을 확정한다', () => {
    const r = fifoLinks([...win(SCENE, 1), ...win(SCENE, 3)], 'A');
    expect(r.links.get(3)).toBe(1);
    expect(r.links.get(5)).toBe(2);
    expect(readCards(sem, [win(SCENE, 1), win(SCENE, 3)], 'A', 'fifo').verdicts.B).toBe('false');
  });

  it('준호의 조기 연타 [2~4 = 질문2·응·아니]: naive는 모순이라 보류, fifo-aware는 지갑 = 거짓', () => {
    expect(readCards(sem, [win(EARLY, 2)], 'A', 'naive').verdicts.B).toBe('hold');
    const r = fifoLinks(win(EARLY, 2), 'A');
    expect(r.links.get(3)).toBe('hidden');
    expect(r.links.get(4)).toBe(2);
    expect(readCards(sem, [win(EARLY, 2)], 'A', 'fifo').verdicts.B).toBe('false');
  });

  it('규칙상 불가능한 배열(앞부분이 너무 길다)은 가능 세계 0으로 드러난다', () => {
    const r = fifoLinks([L(20, 'A', 'question', '어제 설거지 네가 했어?'), L(21, 'B', 'answer', '응'), L(22, 'A', 'free', '…')], 'A');
    expect(r.worlds).toBe(0);
    expect(r.links.get(21)).toBe('uncertain');
  });
});

/* ───────────── 검사기 자체 점검 ───────────── */

describe('검사기 자체 점검 — 일부러 망가뜨린 공개 상태를 잡는다', () => {
  const picked = [...revealStates.values()].find(
    (s) => s.round!.status === 'ranked' && s.round!.debate!.lines.some((l) => l.kind === 'answer'),
  )!;
  const mutate = (f: (s: GameState) => void): GameState => {
    const s = structuredClone(picked);
    f(s);
    return s;
  };
  const found = (s: GameState) => Object.keys(checkRevealState(s, {}));

  it('원래 상태에는 위반이 없다', () => {
    expect(found(picked)).toEqual([]);
  });

  it.each([
    ['resourceOveruse', (s: GameState) => void (s.round!.debate!.tokens.A = -1)],
    ['seqGap', (s: GameState) => void (s.round!.debate!.lines[2]!.seq = 99)],
    ['unanswered', (s: GameState) => void s.round!.debate!.queues.B.push({ seq: 1, questionId: 'wd-q1' })],
    ['illegalWindow', (s: GameState) => void (s.round!.cut!.sealed.A = s.round!.debate!.lines.length)],
    [
      'monopoly',
      (s: GameState) => {
        for (const l of s.round!.debate!.lines.slice(0, 3)) l.speaker = 'A';
      },
    ],
    [
      'answerLink',
      (s: GameState) => {
        const a = s.round!.debate!.lines.find((l) => l.kind === 'answer')!;
        a.answersSeq = 999;
      },
    ],
    ['scoreMismatch', (s: GameState) => void (s.round!.reveal!.score!.roles.A += 1)],
    ['statusMismatch', (s: GameState) => void (s.round!.status = 'practice')],
  ] as [CheckName, (s: GameState) => void][])('%s 위반을 잡는다', (name, f) => {
    expect(found(mutate(f))).toContain(name);
  });
});

/* ───────────── 봇 문구 ───────────── */

describe('봇 자유 줄 문구', () => {
  it.each(FREE_ALL.map((t) => [t]))('“%s”는 자유 줄 규칙(15자)을 통과한다', (t: string) => {
    expect(checkFreeLine(t).ok).toBe(true);
    expect(graphemeLength(t)).toBeLessThanOrEqual(FREE_LINE_MAX);
  });
});
