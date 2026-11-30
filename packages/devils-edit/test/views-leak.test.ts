/**
 * 미공개 데이터 누출 검사 (보안 핵심, SPEC 8절 · E5의 뷰 단위 부분)
 *
 * 공개 전 모든 단계에서
 *  - 배심원 뷰: 답변 연결키·질문 id·변형 id·진위·사실표·사실 문장·두 창 밖 줄이 없다. 발췌 중에는 줄 자체가 없다.
 *  - 배역 뷰: 답변 연결키·변형 id·상대 봉인 시작·배심표가 없다. 서로의 대기열을 담지 않는다.
 *  - 어떤 뷰에도 허용 목록 밖의 키가 없다.
 */
import { describe, expect, it } from 'vitest';
import type { GameState, GameView, RoleDebateView } from '../src/types';
import { viewFor } from '../src/views/index';
import {
  BOTH_QUEUES_SCRIPT,
  CASE,
  SEATS,
  UNIQUE_TEXT_BY_SEQ,
  briefingState,
  buildState,
  collectKeys,
  cutState,
  debateState,
  juryState,
  nowFor,
  replayScript,
  REFERENCE_SCRIPT,
  revealState,
} from './helpers/state-fixtures';

const ALL_SEATS = [SEATS.A, SEATS.B, SEATS.J1, SEATS.J2];
const JUROR_SEATS = [SEATS.J1, SEATS.J2];
const ROLE_SEATS = [SEATS.A, SEATS.B];

/** 사건의 모든 사실 문장 (참/거짓 양쪽) */
const FACT_SENTENCES = CASE.facts.flatMap((f) => [f.trueText, f.falseText]);
const VARIANT_NOTES = CASE.variants.map((v) => v.note).filter((n): n is string => !!n);
const ALL_SEQS = replayScript(REFERENCE_SCRIPT, 12).lines.map((l) => l.seq);

const BALLOT_AT = 1_800_000_077_777;

/* ───────── 공개 전 상태 목록 ───────── */

interface Case {
  name: string;
  state: GameState;
  /** 배심원에게 보여도 되는 줄 번호 (두 창). 그 외 단계는 빈 목록 */
  visibleSeqs: number[];
}

function preRevealCases(): Case[] {
  const out: Case[] = [
    { name: '브리핑', state: briefingState(), visibleSeqs: [] },
    { name: '발췌(미봉인)', state: cutState({ A: null, B: null }), visibleSeqs: [] },
    { name: '발췌(A만 봉인)', state: cutState({ A: 2, B: null }), visibleSeqs: [] },
    { name: '발췌(B만 봉인)', state: cutState({ A: null, B: 9 }), visibleSeqs: [] },
    { name: '발췌(둘 다 봉인, 전환 직전)', state: cutState({ A: 2, B: 3 }), visibleSeqs: [] },
    { name: '공방(두 대기열)', state: buildState({ stage: 'debate', script: BOTH_QUEUES_SCRIPT, turnIndex: 2 }), visibleSeqs: [] },
  ];
  for (let t = 0; t <= 12; t++) {
    out.push({ name: `공방 턴 ${t}`, state: debateState(t), visibleSeqs: [] });
  }
  out.push({ name: '공방 턴 4 제출 후', state: debateState(4, { submitted: true }), visibleSeqs: [] });
  const windows: [number, number][] = [
    [2, 2],
    [2, 3],
    [2, 6],
    [1, 11],
    [9, 4],
  ];
  for (const [a, b] of windows) {
    for (const leftCut of ['A', 'B'] as const) {
      const visible = [...new Set([a, a + 1, a + 2, b, b + 1, b + 2])].sort((x, y) => x - y);
      out.push({
        name: `배심 A=${a} B=${b} left=${leftCut} (무투표)`,
        state: juryState({ sealed: { A: a, B: b }, leftCut }),
        visibleSeqs: visible,
      });
      out.push({
        name: `배심 A=${a} B=${b} left=${leftCut} (J1 투표)`,
        state: juryState({
          sealed: { A: a, B: b },
          leftCut,
          ballots: { [SEATS.J1]: { issueA: 'false', issueB: 'true', apology: 'B', at: BALLOT_AT } },
        }),
        visibleSeqs: visible,
      });
    }
  }
  return out;
}

/* ───────── 허용 키 목록 ───────── */

const COMMON_KEYS = [
  // GameView
  'gameId', 'roomId', 'roomCode', 'serverNow', 'you', 'phase', 'players', 'settings', 'roundIndex', 'round', 'history', 'hostActionsOpen',
  'seatId', 'nickname', 'isHost', 'connected', 'total', 'rounds',
  // RoundView
  'index', 'caseId', 'caseTitle', 'situation', 'characters', 'issues', 'roles', 'jurors', 'myRole', 'firstSpeaker', 'stage', 'status',
  'unrankedReason', 'turnCount', 'briefing', 'secret', 'debate', 'cut', 'jury', 'reveal', 'A', 'B',
  // BriefingView
  'deadline', 'ready', 'accessibility', 'tutorial',
];
const JUROR_KEYS = new Set([
  ...COMMON_KEYS,
  // JurorWaitDebateView
  'kind', 'startedAt', 'turnMs', 'endsAt',
  // JurorWaitCutView
  'graceUsed', 'sealedCount',
  // JurorJuryView
  'cards', 'label', 'lines', 'overlapSeqs', 'myBallot', 'submittedCount', 'jurorCount',
  // CutLineView
  'seq', 'speaker', 'text', 'sworn',
  // 본인 Ballot
  'issueA', 'issueB', 'apology', 'at',
]);
const ROLE_KEYS = new Set([
  ...COMMON_KEYS,
  // secret
  'facts', 'myQuestions', 'opponentQuestions', 'id', 'text', 'value', 'issue', 'neutral',
  // RoleDebateView
  'kind', 'startedAt', 'turnMs', 'accessible', 'turnIndex', 'turnDeadline', 'schedule', 'lines', 'myQueue', 'tokens', 'questionsAsked', 'composer',
  // RoleLineView
  'seq', 'turn', 'speaker', 'sworn', 'auto',
  // myQueue 항목
  'questionId', 'answer',
  // ComposerConstraints
  'isMyTurn', 'submitted', 'mustAnswerFirst', 'mustAskQuestion', 'canBurst', 'tokensLeft', 'questionsLeft', 'myQueueLength',
  'opponentQueueLength', 'opponentFutureTurns', 'maxNewQuestions', 'neutralQuestionId',
  // RoleCutView
  'graceUsed', 'validStarts', 'mySeal', 'opponentSealed',
  // RoleJuryView
  'cuts', 'submittedCount', 'jurorCount',
]);

const json = (v: GameView) => JSON.stringify(v);
const seqsIn = (s: string) => [...s.matchAll(/"seq":(\d+)/g)].map((m) => Number(m[1]));

describe('공개 전: 배심원 뷰 누출 없음', () => {
  for (const c of preRevealCases()) {
    it(c.name, () => {
      for (const seat of JUROR_SEATS) {
        const v = viewFor(c.state, seat, nowFor(c.state));
        const s = json(v);
        for (const needle of ['answersSeq', 'questionId', 'variantId', 'wd-v', 'wd-q', '"truth"', '"facts"', '"value"', '"note"', '"auto"', '"turn"', '"values"']) {
          expect(s, `${seat}: ${needle}`).not.toContain(needle);
        }
        for (const sentence of FACT_SENTENCES) expect(s, `${seat}: 사실 문장 ${sentence}`).not.toContain(sentence);
        for (const note of VARIANT_NOTES) expect(s).not.toContain(note);
        expect(v.round!.secret).toBeNull();
        expect(v.round!.myRole).toBe('juror');

        // 줄 번호: 두 창 밖은 없음 (배심 외 단계는 줄 자체가 없음)
        const seqs = seqsIn(s);
        for (const q of seqs) expect(c.visibleSeqs, `${seat}: seq ${q}`).toContain(q);
        const overlap = (v.round!.jury as { overlapSeqs?: number[] } | null)?.overlapSeqs ?? [];
        for (const q of overlap) expect(c.visibleSeqs).toContain(q);
        // 두 창 밖 줄의 고유 문구 없음
        for (const seq of ALL_SEQS) {
          const text = UNIQUE_TEXT_BY_SEQ[seq];
          if (text && !c.visibleSeqs.includes(seq)) expect(s, `${seat}: 창 밖 문구 ${text}`).not.toContain(text);
        }
        // 허용 키만
        for (const k of collectKeys(v)) expect(JUROR_KEYS.has(k), `${seat}: 허용되지 않은 키 ${k}`).toBe(true);

        // 단계별 구조
        const r = v.round!;
        if (r.stage !== 'jury') {
          expect(s).not.toContain('"lines"');
          expect(s).not.toContain('"seq"');
        }
        if (r.stage === 'cut') {
          expect(Object.keys(r.cut!).sort()).toEqual(['deadline', 'graceUsed', 'kind', 'sealedCount']);
        }
        if (r.stage === 'debate') {
          expect(Object.keys(r.debate!).sort()).toEqual(['endsAt', 'kind', 'startedAt', 'turnMs']);
        }
        if (r.stage === 'jury') {
          const j = r.jury as { cards: { lines: unknown[] }[]; myBallot: unknown };
          expect(j.cards).toHaveLength(2);
          for (const card of j.cards) expect(card.lines).toHaveLength(3);
          // 다른 배심원의 표는 없다
          if (seat === SEATS.J2) {
            expect(j.myBallot).toBeNull();
            expect(s).not.toContain('"issueA"');
            expect(s).not.toContain('"apology"');
            expect(s).not.toContain(String(BALLOT_AT));
          }
          // 선택자 정보 없음
          expect(s).not.toContain('leftCut');
          expect(s).not.toContain('"cuts"');
          expect(s).not.toContain('"sealed"');
        }
      }
    });
  }
});

describe('공개 전: 배역 뷰 누출 없음', () => {
  for (const c of preRevealCases()) {
    it(c.name, () => {
      const round = c.state.round!;
      for (const seat of ROLE_SEATS) {
        const me = seat === SEATS.A ? 'A' : 'B';
        const opp = me === 'A' ? 'B' : 'A';
        const v = viewFor(c.state, seat, nowFor(c.state));
        const s = json(v);
        for (const needle of ['answersSeq', 'variantId', 'wd-v', '"truth"', '"values"', '"note"', '"sealed"', 'leftCut', '"ballots"', '"issueA"', '"issueB"', '"apology"', 'myBallot']) {
          expect(s, `${seat}: ${needle}`).not.toContain(needle);
        }
        expect(s).not.toContain(String(BALLOT_AT));
        for (const note of VARIANT_NOTES) expect(s).not.toContain(note);
        for (const k of collectKeys(v)) expect(ROLE_KEYS.has(k), `${seat}: 허용되지 않은 키 ${k}`).toBe(true);
        expect(v.round!.myRole).toBe(me);

        // questionId는 내 대기열 항목에만
        const r = v.round!;
        if (r.debate && r.debate.kind === 'role') {
          const clone = JSON.parse(s) as GameView;
          (clone.round!.debate as RoleDebateView).myQueue = [];
          expect(JSON.stringify(clone)).not.toContain('questionId');
          // 서로의 대기열을 담지 않는다
          const mine = round.debate!.queues[me].map((x) => x.seq);
          const theirs = round.debate!.queues[opp].map((x) => x.seq);
          const shown = (r.debate as RoleDebateView).myQueue.map((x) => x.seq);
          expect(shown).toEqual(mine);
          for (const q of theirs) expect(shown).not.toContain(q);
        } else {
          expect(s).not.toContain('questionId');
        }

        // 발췌 중: 상대 봉인 시작은 없고 여부만
        if (r.stage === 'cut') {
          const cut = r.cut as { mySeal: number | null; opponentSealed: boolean };
          expect(Object.keys(r.cut!).sort()).toEqual(['deadline', 'graceUsed', 'kind', 'lines', 'mySeal', 'opponentSealed', 'validStarts']);
          expect(cut.mySeal).toBe(round.cut!.sealed[me]);
          expect(cut.opponentSealed).toBe(round.cut!.sealed[opp] !== null);
          expect(s).not.toContain('"cuts"');
        }
        if (r.stage === 'jury') {
          expect(Object.keys(r.jury!).sort()).toEqual(['cuts', 'deadline', 'graceUsed', 'jurorCount', 'kind', 'lines', 'submittedCount']);
        }
      }
    });
  }
});

describe('변형 id는 어떤 뷰에도 없다 (공개 포함)', () => {
  it('모든 단계·좌석', () => {
    const states = [
      ...preRevealCases().map((c) => c.state),
      revealState({ ballots: { [SEATS.J1]: { issueA: 'true', issueB: 'true', apology: 'both' } } }),
    ];
    for (const st of states) {
      for (const seat of [...ALL_SEATS, 'seat-nobody']) {
        const s = JSON.stringify(viewFor(st, seat, nowFor(st)));
        expect(s).not.toContain('variantId');
        expect(s).not.toContain('wd-v');
        expect(s).not.toContain('"values"');
        for (const note of VARIANT_NOTES) expect(s).not.toContain(note);
      }
    }
  });

  it('공개 단계에서만 answersSeq·진위·사실표가 모두에게 보인다', () => {
    const st = revealState({ ballots: { [SEATS.J1]: { issueA: 'true', issueB: 'true', apology: 'both' } } });
    for (const seat of ALL_SEATS) {
      const s = JSON.stringify(viewFor(st, seat, nowFor(st)));
      expect(s).toContain('answersSeq');
      expect(s).toContain('"truth"');
      expect(s).toContain('"facts"');
    }
  });
});
