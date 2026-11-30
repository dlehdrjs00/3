/**
 * 좌석별 뷰 투영 — 구조·내용 검사 (SPEC 8절)
 */
import { describe, expect, it } from 'vitest';
import { TURN_COUNT, TURN_MS } from '../src/config';
import { evaluateAuto, evaluateBundle, scheduleOf, speakerOf } from '../src/engine/rules';
import type { JurorJuryView, RevealView, RoleCutView, RoleDebateView, RoleJuryView } from '../src/types';
import { viewFor } from '../src/views/index';
import {
  BOTH_QUEUES_SCRIPT,
  CASE,
  DEBATE_START,
  REFERENCE_SCRIPT,
  SEATS,
  TRUTH,
  briefingState,
  buildState,
  collectRefs,
  cutState,
  debateState,
  deepFreeze,
  juryState,
  lobbyState,
  nowFor,
  replayScript,
  revealState,
} from './helpers/state-fixtures';

const roleDebate = (v: ReturnType<typeof viewFor>) => v.round!.debate as RoleDebateView;

describe('픽스처 원문은 규칙상 합법이다', () => {
  it('REFERENCE_SCRIPT 12턴을 rules.evaluateBundle/evaluateAuto로 그대로 재현할 수 있다', () => {
    for (let t = 0; t < TURN_COUNT; t++) {
      const before = replayScript(REFERENCE_SCRIPT, t);
      const after = replayScript(REFERENCE_SCRIPT, t + 1);
      const speaker = speakerOf(t, 'A');
      const ctx = {
        card: CASE,
        truth: TRUTH,
        turn: t,
        firstSpeaker: 'A' as const,
        speaker,
        tokens: before.tokens[speaker],
        questionsAsked: before.questionsAsked[speaker],
        myQueue: before.queues[speaker],
        oppQueue: before.queues[speaker === 'A' ? 'B' : 'A'],
        nextSeq: before.lines.length + 1,
        now: 0,
      };
      const script = REFERENCE_SCRIPT[t]!;
      const r = script.auto
        ? evaluateAuto(ctx)
        : evaluateBundle(
            ctx,
            script.lines.map((l) => (l.kind === 'question' ? { kind: 'question', questionId: l.questionId } : l.kind === 'free' ? { kind: 'free', text: l.text } : { kind: 'answer' })),
          );
      expect(r.ok, `턴 ${t}`).toBe(true);
      if (!r.ok) return;
      const expected = after.lines.slice(before.lines.length);
      expect(r.lines.map((l) => [l.seq, l.speaker, l.kind, l.text, l.answersSeq])).toEqual(
        expected.map((l) => [l.seq, l.speaker, l.kind, l.text, l.answersSeq]),
      );
    }
    const full = replayScript(REFERENCE_SCRIPT, TURN_COUNT);
    expect(full.lines.length).toBe(13);
    expect(full.queues).toEqual({ A: [], B: [] });
  });
});

describe('로비·공통 필드', () => {
  it('로비: round null, 플레이어 목록·방장 표시·합계 0', () => {
    const s = lobbyState();
    const v = viewFor(s, SEATS.B, 123);
    expect(v.gameId).toBe('devils-edit');
    expect(v.serverNow).toBe(123);
    expect(v.phase).toBe('lobby');
    expect(v.round).toBeNull();
    expect(v.you).toEqual({ seatId: SEATS.B, nickname: '바다', isHost: false });
    expect(v.players).toHaveLength(4);
    expect(v.players[0]).toEqual({ seatId: SEATS.A, nickname: '하늘', connected: true, isHost: true, total: 0 });
    expect(v.hostActionsOpen).toBe(false);
    expect(viewFor(s, SEATS.A, 0).you.isHost).toBe(true);
  });

  it('방장이 끊겨 있으면 hostActionsOpen', () => {
    const v = viewFor(lobbyState({ hostConnected: false }), SEATS.J1, 0);
    expect(v.hostActionsOpen).toBe(true);
    expect(v.players[0]!.connected).toBe(false);
  });

  it('게임에 없는 좌석: 예외 없이 안전한 최소 뷰', () => {
    for (const s of [lobbyState(), debateState(4), juryState({ ballots: { [SEATS.J1]: { issueA: 'true', issueB: 'false', apology: 'A' } } }), revealState()]) {
      const v = viewFor(s, 'seat-nobody', 1);
      expect(v.you).toEqual({ seatId: 'seat-nobody', nickname: '', isHost: false });
      expect(v.round).toBeNull();
      expect(v.history).toEqual([]);
    }
  });

  it('totals와 history는 복사되어 들어간다 (참조 공유 없음)', () => {
    const s = revealState({ ballots: { [SEATS.J1]: { issueA: 'false', issueB: 'true', apology: 'B' } } });
    const v = viewFor(s, SEATS.J2, 0);
    expect(v.players.find((p) => p.seatId === SEATS.A)!.total).toBe(2);
    expect(v.players.find((p) => p.seatId === SEATS.J1)!.total).toBe(1);
    expect(v.players.find((p) => p.seatId === SEATS.J2)!.total).toBe(0);
    expect(v.history).toEqual(s.history);
    expect(v.history).not.toBe(s.history);
    expect(v.history[0]).not.toBe(s.history[0]);
  });

  it('모든 단계·좌석에서 입력 state를 바꾸지 않고, 상태와 참조를 공유하지 않는다', () => {
    const states = [
      lobbyState(),
      briefingState(),
      debateState(0),
      debateState(5),
      buildState({ stage: 'debate', script: BOTH_QUEUES_SCRIPT, turnIndex: 2 }),
      cutState({ A: 2, B: null }),
      juryState({ ballots: { [SEATS.J1]: { issueA: 'true', issueB: 'hold', apology: 'both' } } }),
      revealState({
        ballots: { [SEATS.J1]: { issueA: 'false', issueB: 'true', apology: 'B' }, [SEATS.J2]: { issueA: 'hold', issueB: 'hold', apology: 'hold' } },
        apologyRevised: { [SEATS.J1]: 'A' },
      }),
    ];
    for (const s of states) {
      const snapshot = JSON.stringify(s);
      deepFreeze(s);
      const stateRefs = collectRefs(s);
      for (const seat of [SEATS.A, SEATS.B, SEATS.J1, SEATS.J2]) {
        const v = viewFor(s, seat, nowFor(s));
        for (const ref of collectRefs(v)) expect(stateRefs.has(ref)).toBe(false);
      }
      expect(JSON.stringify(s)).toBe(snapshot);
    }
  });
});

describe('브리핑', () => {
  it('모두에게 공개 상황·쟁점·역할 배정·BriefingView, 배심원은 secret null', () => {
    const s = briefingState();
    for (const seat of [SEATS.A, SEATS.B, SEATS.J1, SEATS.J2]) {
      const r = viewFor(s, seat, nowFor(s)).round!;
      expect(r.stage).toBe('briefing');
      expect(r.caseTitle).toBe('지갑과 설거지');
      expect(r.situation).toBe(CASE.situation);
      expect(r.issues).toEqual({ A: '민지가 영수증을 버렸다', B: '준호가 지갑에 손댔다' });
      expect(r.characters).toEqual({ A: '민지', B: '준호' });
      expect(r.roles).toEqual({ A: SEATS.A, B: SEATS.B });
      expect(r.jurors).toEqual([SEATS.J1, SEATS.J2]);
      expect(r.firstSpeaker).toBe('A');
      expect(r.turnCount).toBe(12);
      expect(r.briefing).toEqual({ deadline: s.round!.briefing.deadline, ready: { A: false, B: false }, accessibility: { A: false, B: false }, tutorial: true });
      expect(r.debate).toBeNull();
      expect(r.cut).toBeNull();
      expect(r.jury).toBeNull();
      expect(r.reveal).toBeNull();
    }
    expect(viewFor(s, SEATS.J1, 0).round!.myRole).toBe('juror');
    expect(viewFor(s, SEATS.J1, 0).round!.secret).toBeNull();
    expect(viewFor(s, SEATS.J2, 0).round!.secret).toBeNull();
  });

  it('배역: 사실표 전체(쟁점 표시)와 내 질문·상대 질문 카드(중립 표시)', () => {
    const s = briefingState();
    const a = viewFor(s, SEATS.A, 0).round!;
    expect(a.myRole).toBe('A');
    const sec = a.secret!;
    expect(sec.facts).toHaveLength(8);
    expect(sec.facts.find((f) => f.id === 'dishes_B')).toEqual({ id: 'dishes_B', text: '준호가 어제 설거지를 했다.', value: true, issue: null });
    expect(sec.facts.find((f) => f.id === 'wallet_B')).toEqual({ id: 'wallet_B', text: '준호는 민지의 지갑에 손대지 않았다.', value: false, issue: 'B' });
    expect(sec.facts.find((f) => f.id === 'receipt_A')).toEqual({ id: 'receipt_A', text: '민지는 영수증을 버리지 않았다.', value: false, issue: 'A' });
    expect(sec.facts.filter((f) => f.issue !== null).map((f) => f.issue)).toEqual(['A', 'B']);
    expect(sec.myQuestions.map((q) => q.id)).toEqual(['wd-q1', 'wd-q2', 'wd-q3', 'wd-q4']);
    expect(sec.myQuestions.filter((q) => q.neutral).map((q) => q.id)).toEqual(['wd-q3']);
    expect(sec.myQuestions[0]).toEqual({ id: 'wd-q1', text: '어제 설거지 네가 했어?', neutral: false });
    expect(sec.opponentQuestions.map((q) => q.id)).toEqual(['wd-q5', 'wd-q6', 'wd-q7', 'wd-q8']);
    expect(sec.opponentQuestions.filter((q) => q.neutral).map((q) => q.id)).toEqual(['wd-q6']);

    const b = viewFor(s, SEATS.B, 0).round!.secret!;
    expect(b.myQuestions.map((q) => q.id)).toEqual(['wd-q5', 'wd-q6', 'wd-q7', 'wd-q8']);
    expect(b.opponentQuestions.map((q) => q.id)).toEqual(['wd-q1', 'wd-q2', 'wd-q3', 'wd-q4']);
    expect(b.facts).toEqual(sec.facts);
  });
});

describe('공방', () => {
  it('배심원: 시계만 (startedAt, turnMs, endsAt)', () => {
    const s = debateState(4);
    const d = viewFor(s, SEATS.J1, nowFor(s)).round!.debate;
    expect(d).toEqual({ kind: 'juror', startedAt: DEBATE_START, turnMs: TURN_MS, endsAt: DEBATE_START + 12 * TURN_MS });
  });

  it('배역: 원문(연결키 없음)·일정·턴 마감·자원·내 대기열(답 미리보기)', () => {
    const s = debateState(1);
    const d = roleDebate(viewFor(s, SEATS.B, nowFor(s)));
    expect(d.kind).toBe('role');
    expect(d.turnIndex).toBe(1);
    expect(d.turnDeadline).toBe(DEBATE_START + 2 * TURN_MS);
    expect(d.schedule).toEqual(scheduleOf('A'));
    expect(d.schedule).toHaveLength(12);
    expect(d.accessible).toBe(false);
    expect(d.lines).toEqual([
      { seq: 1, turn: 0, speaker: 'A', kind: 'question', text: '어제 설거지 네가 했어?', sworn: true, auto: false },
      { seq: 2, turn: 0, speaker: 'A', kind: 'question', text: '내 지갑에 손댄 것도?', sworn: true, auto: false },
    ]);
    expect(d.myQueue).toEqual([
      { seq: 1, questionId: 'wd-q1', text: '어제 설거지 네가 했어?', answer: '응' },
      { seq: 2, questionId: 'wd-q2', text: '내 지갑에 손댄 것도?', answer: '아니' },
    ]);
    expect(d.tokens).toEqual({ A: 2, B: 3 });
    expect(d.questionsAsked).toEqual({ A: 2, B: 0 });
    // A는 받은 질문이 없다
    expect(roleDebate(viewFor(s, SEATS.A, nowFor(s))).myQueue).toEqual([]);
  });

  it('기준 장면 5줄이 화면 원문대로 보인다', () => {
    const s = debateState(4);
    const d = roleDebate(viewFor(s, SEATS.A, nowFor(s)));
    expect(d.lines.map((l) => [l.seq, l.speaker, l.kind, l.text, l.sworn])).toEqual([
      [1, 'A', 'question', '어제 설거지 네가 했어?', true],
      [2, 'A', 'question', '내 지갑에 손댄 것도?', true],
      [3, 'B', 'answer', '응', true],
      [4, 'A', 'free', '실망이다', false],
      [5, 'B', 'answer', '아니', true],
    ]);
  });

  it('A와 B는 각자 자기 대기열만 받는다', () => {
    const s = buildState({ stage: 'debate', script: BOTH_QUEUES_SCRIPT, turnIndex: 2 });
    const a = roleDebate(viewFor(s, SEATS.A, nowFor(s)));
    const b = roleDebate(viewFor(s, SEATS.B, nowFor(s)));
    expect(a.myQueue).toEqual([{ seq: 4, questionId: 'wd-q5', text: '영수증도 네가 버렸어?', answer: '아니' }]);
    expect(b.myQueue).toEqual([{ seq: 2, questionId: 'wd-q2', text: '내 지갑에 손댄 것도?', answer: '아니' }]);
    expect(a.composer.myQueueLength).toBe(1);
    expect(a.composer.opponentQueueLength).toBe(1);
    expect(a.composer.mustAnswerFirst).toBe(true);
    expect(b.composer.isMyTurn).toBe(false);
  });

  describe('composer (입력 제약)', () => {
    it('턴 10: A 발언(첫 발언자 A), B 대기열 0 → opponentFutureTurns 1, maxNewQuestions 1', () => {
      const s = debateState(10);
      expect(s.round!.debate!.queues.B).toEqual([]);
      const c = roleDebate(viewFor(s, SEATS.A, nowFor(s))).composer;
      expect(c.isMyTurn).toBe(true);
      expect(c.submitted).toBe(false);
      expect(c.opponentFutureTurns).toBe(1);
      expect(c.opponentQueueLength).toBe(0);
      expect(c.maxNewQuestions).toBe(1);
      expect(c.canBurst).toBe(true);
      expect(c.tokensLeft).toBe(2);
      expect(c.questionsLeft).toBe(2);
      expect(c.mustAnswerFirst).toBe(false);
      expect(c.mustAskQuestion).toBe(false);
      expect(c.neutralQuestionId).toBe('wd-q3');
      // 같은 턴의 B 쪽 입력 제약: 내 턴 아님
      const cb = roleDebate(viewFor(s, SEATS.B, nowFor(s))).composer;
      expect(cb.isMyTurn).toBe(false);
      expect(cb.neutralQuestionId).toBe('wd-q6');
    });

    it('턴 11: B의 maxNewQuestions 0 (상대 미래 턴 0)', () => {
      const s = debateState(11);
      const c = roleDebate(viewFor(s, SEATS.B, nowFor(s))).composer;
      expect(c.isMyTurn).toBe(true);
      expect(c.opponentFutureTurns).toBe(0);
      expect(c.maxNewQuestions).toBe(0);
    });

    it('강제 질문 턴: 턴 0의 A, 턴 5의 B는 mustAskQuestion', () => {
      const s0 = debateState(0);
      const a0 = roleDebate(viewFor(s0, SEATS.A, nowFor(s0))).composer;
      expect(a0.isMyTurn).toBe(true);
      expect(a0.mustAskQuestion).toBe(true);
      expect(a0.mustAnswerFirst).toBe(false);
      expect(a0.opponentFutureTurns).toBe(6);
      expect(a0.maxNewQuestions).toBe(2);

      const s5 = debateState(5);
      const b5 = roleDebate(viewFor(s5, SEATS.B, nowFor(s5))).composer;
      expect(b5.isMyTurn).toBe(true);
      expect(b5.mustAskQuestion).toBe(true);
      expect(b5.mustAnswerFirst).toBe(false);
      expect(b5.questionsLeft).toBe(5);
    });

    it('대기열이 있으면 mustAnswerFirst (강제 질문보다 우선)', () => {
      const s = debateState(1);
      const c = roleDebate(viewFor(s, SEATS.B, nowFor(s))).composer;
      expect(c.isMyTurn).toBe(true);
      expect(c.mustAnswerFirst).toBe(true);
      expect(c.mustAskQuestion).toBe(false);
      expect(c.myQueueLength).toBe(2);
      // 첫 줄은 답이므로 연타로 낼 수 있는 새 질문은 1개
      expect(c.maxNewQuestions).toBe(1);
    });

    it('제출 후에는 submitted, 상대에게는 submitted false', () => {
      const s = debateState(4, { submitted: true });
      expect(roleDebate(viewFor(s, SEATS.A, nowFor(s))).composer.submitted).toBe(true);
      expect(roleDebate(viewFor(s, SEATS.B, nowFor(s))).composer.submitted).toBe(false);
    });
  });
});

describe('발췌', () => {
  it('배역: 원문·합법 창·내 봉인·상대 봉인 여부만', () => {
    const s = cutState({ A: 2, B: null });
    const a = viewFor(s, SEATS.A, nowFor(s)).round!.cut as RoleCutView;
    expect(Object.keys(a).sort()).toEqual(['deadline', 'graceUsed', 'kind', 'lines', 'mySeal', 'opponentSealed', 'validStarts']);
    expect(a.kind).toBe('role');
    expect(a.lines).toHaveLength(13);
    expect(a.validStarts).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(a.mySeal).toBe(2);
    expect(a.opponentSealed).toBe(false);
    const b = viewFor(s, SEATS.B, nowFor(s)).round!.cut as RoleCutView;
    expect(b.mySeal).toBeNull();
    expect(b.opponentSealed).toBe(true);
    expect(viewFor(s, SEATS.B, 0).round!.debate).toBeNull();
  });

  it('배심원: 봉인 개수만', () => {
    const s = cutState({ A: 2, B: null });
    expect(viewFor(s, SEATS.J1, nowFor(s)).round!.cut).toEqual({ kind: 'juror', deadline: s.round!.cut!.deadline, graceUsed: false, sealedCount: 1 });
    const s0 = cutState({ A: null, B: null });
    expect((viewFor(s0, SEATS.J2, 0).round!.cut as { sealedCount: number }).sealedCount).toBe(0);
  });
});

describe('배심', () => {
  const juror = (s: ReturnType<typeof juryState>, seat: string = SEATS.J1) => viewFor(s, seat, nowFor(s)).round!.jury as JurorJuryView;

  it('같은 두 창: 두 장 동일, overlapSeqs 3개', () => {
    const j = juror(juryState({ sealed: { A: 2, B: 2 } }));
    expect(j.cards[0].lines).toEqual(j.cards[1].lines);
    expect(j.cards.map((c) => c.label)).toEqual(['㉠', '㉡']);
    expect(j.cards[0].lines.map((l) => l.seq)).toEqual([2, 3, 4]);
    expect(j.cards[1].lines.map((l) => l.seq)).toEqual([2, 3, 4]);
    expect(j.overlapSeqs).toEqual([2, 3, 4]);
  });

  it('겹친 창 (2와 3 시작) → overlap [3,4], 줄은 허용 필드만', () => {
    const j = juror(juryState({ sealed: { A: 2, B: 3 }, leftCut: 'A' }));
    expect(j.cards[0].lines).toEqual([
      { seq: 2, speaker: 'A', kind: 'question', text: '내 지갑에 손댄 것도?', sworn: true },
      { seq: 3, speaker: 'B', kind: 'answer', text: '응', sworn: true },
      { seq: 4, speaker: 'A', kind: 'free', text: '실망이다', sworn: false },
    ]);
    expect(j.cards[1].lines.map((l) => l.seq)).toEqual([3, 4, 5]);
    expect(j.overlapSeqs).toEqual([3, 4]);
  });

  it('떨어진 창 → overlap 없음', () => {
    const j = juror(juryState({ sealed: { A: 2, B: 6 } }));
    expect(j.cards[0].lines.map((l) => l.seq)).toEqual([2, 3, 4]);
    expect(j.cards[1].lines.map((l) => l.seq)).toEqual([6, 7, 8]);
    expect(j.overlapSeqs).toEqual([]);
  });

  it("leftCut 'B'면 cards[0](㉠)이 B의 창", () => {
    const j = juror(juryState({ sealed: { A: 2, B: 6 }, leftCut: 'B' }));
    expect(j.cards[0].label).toBe('㉠');
    expect(j.cards[0].lines.map((l) => l.seq)).toEqual([6, 7, 8]);
    expect(j.cards[1].label).toBe('㉡');
    expect(j.cards[1].lines.map((l) => l.seq)).toEqual([2, 3, 4]);
  });

  it('본인 표만 + 제출 수·배심원 수', () => {
    const s = juryState({ ballots: { [SEATS.J1]: { issueA: 'true', issueB: 'false', apology: 'A', at: 1_800_000_055_555 } } });
    const j1 = juror(s, SEATS.J1);
    expect(j1.myBallot).toEqual({ issueA: 'true', issueB: 'false', apology: 'A', at: 1_800_000_055_555 });
    expect(j1.submittedCount).toBe(1);
    expect(j1.jurorCount).toBe(2);
    const j2 = juror(s, SEATS.J2);
    expect(j2.myBallot).toBeNull();
    expect(j2.submittedCount).toBe(1);
  });

  it('배역: 두 창 시작·원문·제출 수', () => {
    const s = juryState({ sealed: { A: 2, B: 3 }, ballots: { [SEATS.J2]: { issueA: 'hold', issueB: 'hold', apology: 'hold' } } });
    const a = viewFor(s, SEATS.A, nowFor(s)).round!.jury as RoleJuryView;
    expect(a.kind).toBe('role');
    expect(a.cuts).toEqual({ A: 2, B: 3 });
    expect(a.lines).toHaveLength(13);
    expect(a.submittedCount).toBe(1);
    expect(a.jurorCount).toBe(2);
    expect(Object.keys(a).sort()).toEqual(['cuts', 'deadline', 'graceUsed', 'jurorCount', 'kind', 'lines', 'submittedCount']);
  });
});

describe('공개', () => {
  const ballots = {
    [SEATS.J1]: { issueA: 'false', issueB: 'true', apology: 'B' },
    [SEATS.J2]: { issueA: 'hold', issueB: 'false', apology: 'both' },
  } as const;

  it('모든 좌석에 같은 RevealView (본인 myFirstApology·myRevisedApology만 다름)', () => {
    const s = revealState({ ballots, apologyRevised: { [SEATS.J1]: 'A' } });
    const views = [SEATS.A, SEATS.B, SEATS.J1, SEATS.J2].map((seat) => viewFor(s, seat, nowFor(s)).round!.reveal!);
    const strip = (r: RevealView) => JSON.stringify({ ...r, myFirstApology: null, myRevisedApology: null });
    for (const r of views) expect(strip(r)).toBe(strip(views[0]!));
    expect(views[2]!.myRevisedApology).toBe('A');
    expect(views[3]!.myRevisedApology).toBeNull();
    expect(views[0]!.myRevisedApology).toBeNull();
  });

  it('answersSeq로 질문·대답을 복원한다: ‘응’(3)→1, ‘아니’(5)→2', () => {
    const s = revealState({ ballots });
    const r = viewFor(s, SEATS.J1, nowFor(s)).round!.reveal!;
    expect(r.lines).toHaveLength(13);
    const bySeq = new Map(r.lines.map((l) => [l.seq, l]));
    const l3 = bySeq.get(3)!;
    const l5 = bySeq.get(5)!;
    expect(l3.text).toBe('응');
    expect(l3.answersSeq).toBe(1);
    expect(bySeq.get(l3.answersSeq!)!.text).toBe('어제 설거지 네가 했어?');
    expect(bySeq.get(l3.answersSeq!)!.questionId).toBe('wd-q1');
    expect(l5.text).toBe('아니');
    expect(l5.answersSeq).toBe(2);
    expect(bySeq.get(l5.answersSeq!)!.text).toBe('내 지갑에 손댄 것도?');
    expect(bySeq.get(l5.answersSeq!)!.questionId).toBe('wd-q2');
    // 자유 줄에는 연결키가 없다
    expect('answersSeq' in bySeq.get(4)!).toBe(false);
    expect('questionId' in bySeq.get(4)!).toBe(false);
    expect(bySeq.get(13)!.auto).toBe(true);
  });

  it('창·진위·사실표·배심표·사과표 집계·점수·순위 반영', () => {
    const s = revealState({ ballots, sealed: { A: 2, B: 3 }, leftCut: 'B', apologyRevised: { [SEATS.J1]: 'A' } });
    const r = viewFor(s, SEATS.B, nowFor(s)).round!.reveal!;
    expect(r.status).toBe('ranked');
    expect(r.ranked).toBe(true);
    expect(r.reason).toBeNull();
    expect(r.cuts).toEqual({ A: 2, B: 3 });
    expect(r.leftCut).toBe('B');
    expect(r.truth).toEqual({ A: false, B: false });
    expect(r.facts).toHaveLength(8);
    expect(r.facts.find((f) => f.id === 'wallet_B')).toEqual({ id: 'wallet_B', text: '준호는 민지의 지갑에 손대지 않았다.', value: false, issue: 'B' });
    expect(r.ballots).toEqual([
      // 사과표는 개인별로 공개하지 않는다(집계만) — 통합 책임자 결정(SPEC 8)
      { seatId: SEATS.J1, issueA: 'false', issueB: 'true' },
      { seatId: SEATS.J2, issueA: 'hold', issueB: 'false' },
    ]);
    expect(r.apologyFirst).toEqual({ A: 0, B: 1, both: 1, hold: 0 });
    // 변경 후: J1이 B → A, J2는 그대로 both
    expect(r.apologyRevised).toEqual({ A: 1, B: 0, both: 1, hold: 0 });
    // J1: A 2, B 0, 배심원 1 / J2: A 0, B 1, 배심원 1 → 평균 A 1, B 0.5
    expect(r.score).toEqual({ roles: { A: 1, B: 0.5 }, jurors: { [SEATS.J1]: 1, [SEATS.J2]: 1 }, validBallots: 2 });
  });

  it('엔진이 apologyRevised에 전체 사본을 두어도 같은 집계', () => {
    const s = revealState({ ballots, apologyRevised: { [SEATS.J1]: 'A', [SEATS.J2]: 'both' } });
    const r = viewFor(s, SEATS.J2, nowFor(s)).round!.reveal!;
    expect(r.apologyRevised).toEqual({ A: 1, B: 0, both: 1, hold: 0 });
    expect(r.myRevisedApology).toBe('both');
  });

  it('연습·미완료 판: ranked false, 사유 표시, 배심이 없으면 leftCut null', () => {
    const p = revealState({ ballots, status: 'practice' });
    p.round!.unrankedReason = 'no-manual-line';
    const rp = viewFor(p, SEATS.A, 0).round!.reveal!;
    expect(rp.status).toBe('practice');
    expect(rp.ranked).toBe(false);
    expect(rp.reason).toBe('no-manual-line');

    const f = revealState({ status: 'incomplete', noJury: true, sealed: { A: 2, B: null } });
    f.round!.incompleteReason = 'cut-missing';
    f.round!.unrankedReason = 'cut-missing';
    const rf = viewFor(f, SEATS.J1, 0).round!.reveal!;
    expect(rf.status).toBe('incomplete');
    expect(rf.reason).toBe('cut-missing');
    expect(rf.leftCut).toBeNull();
    expect(rf.cuts).toEqual({ A: 2, B: null });
    expect(rf.ballots).toEqual([]);
    expect(rf.score).toBeNull();
    expect(rf.apologyFirst).toEqual({ A: 0, B: 0, both: 0, hold: 0 });
  });

  it('공개 단계에는 단계별 진행 뷰가 없고 배심원 secret은 여전히 null', () => {
    const s = revealState({ ballots });
    const v = viewFor(s, SEATS.J1, 0).round!;
    expect(v.debate).toBeNull();
    expect(v.cut).toBeNull();
    expect(v.jury).toBeNull();
    expect(v.briefing).toBeNull();
    expect(v.secret).toBeNull();
    expect(viewFor(s, SEATS.A, 0).round!.secret).not.toBeNull();
  });
});
