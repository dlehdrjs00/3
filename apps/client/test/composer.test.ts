import { describe, expect, it } from 'vitest';
import {
  ERROR_MESSAGES,
  TEXT_ERROR_MESSAGES,
  TURN_COUNT,
  composerConstraints,
  evaluateBundle,
  scheduleOf,
} from '@de/devils-edit/client-safe';
import type { CaseCard, ComposerConstraints, LineInput, QueueItem, QuestionCardView, Role } from '@de/devils-edit/client-safe';
import { emptyDraft, evaluateDraft, submitGate, type Draft, type LineDraft, type LineMode } from '../src/lib/composer';

/** 테스트 전용 가짜 사건 카드 (실제 콘텐츠와 무관) */
const CARD: CaseCard = {
  id: 'test-case',
  title: '테스트',
  situation: '테스트',
  characters: { A: '가', B: '나' },
  issues: { A: { role: 'A', text: 'A 쟁점', factId: 'f1' }, B: { role: 'B', text: 'B 쟁점', factId: 'f2' } },
  facts: [
    { id: 'f1', trueText: 't1', falseText: 'x1' },
    { id: 'f2', trueText: 't2', falseText: 'x2' },
  ],
  questions: [
    { id: 'qa1', askedBy: 'A', text: '가 질문1?', factId: 'f2', yesWhen: true },
    { id: 'qa2', askedBy: 'A', text: '가 질문2?', factId: 'f2', yesWhen: false },
    { id: 'qb1', askedBy: 'B', text: '나 질문1?', factId: 'f1', yesWhen: true },
    { id: 'qb2', askedBy: 'B', text: '나 질문2?', factId: 'f1', yesWhen: false },
  ],
  neutralQuestion: { A: 'qa1', B: 'qb1' },
  constraints: [],
  variants: [],
};
const TRUTH = { f1: true, f2: false };

const CARDS: Record<Role, QuestionCardView[]> = {
  A: [
    { id: 'qa1', text: '가 질문1?', neutral: true },
    { id: 'qa2', text: '가 질문2?', neutral: false },
  ],
  B: [
    { id: 'qb1', text: '나 질문1?', neutral: true },
    { id: 'qb2', text: '나 질문2?', neutral: false },
  ],
};

interface Ctx {
  turn: number;
  speaker: Role;
  tokens: number;
  asked: number;
  myQueue: QueueItem[];
  oppQueue: QueueItem[];
}

function constraints(x: Ctx, extra: Partial<ComposerConstraints> = {}): ComposerConstraints {
  return {
    ...composerConstraints({
      turn: x.turn,
      firstSpeaker: 'A',
      speaker: x.speaker,
      tokens: x.tokens,
      questionsAsked: x.asked,
      myQueue: x.myQueue,
      oppQueue: x.oppQueue,
      isMyTurn: true,
      submitted: false,
      neutralQuestionId: x.speaker === 'A' ? 'qa1' : 'qb1',
    }),
    ...extra,
  };
}

function queueView(q: QueueItem[]) {
  return q.map((i) => ({ ...i, text: '?', answer: '응' }));
}

function line(mode: LineMode, extra: Partial<LineDraft> = {}): LineDraft {
  return { mode, questionId: null, text: '', ...extra };
}

function draft(burst: boolean, a: LineDraft, b: LineDraft = line('free')): Draft {
  return { burst, lines: [a, b] };
}

function serverEval(x: Ctx, inputs: LineInput[]) {
  return evaluateBundle(
    {
      card: CARD,
      truth: TRUTH,
      turn: x.turn,
      firstSpeaker: 'A',
      speaker: x.speaker,
      tokens: x.tokens,
      questionsAsked: x.asked,
      myQueue: x.myQueue,
      oppQueue: x.oppQueue,
      nextSeq: 100,
      now: 0,
    },
    inputs,
  );
}

const q = (n: number, base = 1): QueueItem[] => Array.from({ length: n }, (_, i) => ({ seq: base + i, questionId: 'qb1' }));

describe('작성기 사전 검증', () => {
  it('밀린 질문이 있으면 줄 1은 선서 답으로 고정되고 다른 종류는 이유와 함께 비활성', () => {
    const x: Ctx = { turn: 4, speaker: 'A', tokens: 2, asked: 2, myQueue: q(1, 6), oppQueue: [] };
    const c = constraints(x);
    const ev = evaluateDraft(draft(false, line('free', { text: '아무 말' })), { c, myQuestions: CARDS.A, myQueue: queueView(x.myQueue) });
    expect(ev.lines[0]!.mode).toBe('answer');
    expect(ev.lines[0]!.forced).toBe(true);
    const opts = Object.fromEntries(ev.lines[0]!.options.map((o) => [o.mode, o]));
    expect(opts.free!.enabled).toBe(false);
    expect(opts.free!.reason).toBe(ERROR_MESSAGES['must-answer-first']);
    expect(opts.question!.reason).toBe(ERROR_MESSAGES['must-answer-first']);
    expect(ev.ok).toBe(true);
    expect(ev.inputs).toEqual([{ kind: 'answer' }]);
    expect(ev.lines[0]!.answerPreview?.seq).toBe(6);
  });

  it('강제 질문 턴이면 줄 1은 질문만 — 카드를 고르기 전에는 제출 불가(안내만)', () => {
    const x: Ctx = { turn: 0, speaker: 'A', tokens: 3, asked: 0, myQueue: [], oppQueue: [] };
    const c = constraints(x);
    expect(c.mustAskQuestion).toBe(true);
    const ctx = { c, myQuestions: CARDS.A, myQueue: [] };
    const ev = evaluateDraft(draft(false, line('free', { text: '안녕' })), ctx);
    expect(ev.lines[0]!.mode).toBe('question');
    expect(ev.lines[0]!.forcedReason).toBe(ERROR_MESSAGES['must-ask-question']);
    expect(ev.ok).toBe(false);
    expect(ev.lines[0]!.soft).toBe(true);
    const ok = evaluateDraft(draft(false, line('question', { questionId: 'qa2' })), ctx);
    expect(ok.ok).toBe(true);
    expect(ok.inputs).toEqual([{ kind: 'question', questionId: 'qa2' }]);
  });

  it('토큰이 0이면 연타 비활성 + 이유, 초안의 연타 표시는 무시', () => {
    const x: Ctx = { turn: 2, speaker: 'A', tokens: 0, asked: 2, myQueue: [], oppQueue: [] };
    const ev = evaluateDraft(draft(true, line('free', { text: '하나' }), line('free', { text: '둘' })), { c: constraints(x), myQuestions: CARDS.A, myQueue: [] });
    expect(ev.burstEnabled).toBe(false);
    expect(ev.burstReason).toBe(ERROR_MESSAGES['no-token']);
    expect(ev.burst).toBe(false);
    expect(ev.lines).toHaveLength(1);
    expect(ev.inputs).toEqual([{ kind: 'free', text: '하나' }]);
  });

  it('E3: 턴 11(인덱스 10)에서 상대 미래 턴 1 → 질문 두 개 묶음 불가, 하나는 가능', () => {
    const x: Ctx = { turn: 10, speaker: 'A', tokens: 2, asked: 1, myQueue: [], oppQueue: [] };
    const c = constraints(x);
    expect(c.opponentFutureTurns).toBe(1);
    expect(c.maxNewQuestions).toBe(1);
    const ctx = { c, myQuestions: CARDS.A, myQueue: [] };
    const ev = evaluateDraft(draft(true, line('question', { questionId: 'qa1' }), line('question', { questionId: 'qa2' })), ctx);
    expect(ev.lines[1]!.questionEnabled).toBe(false);
    expect(ev.lines[1]!.options.find((o) => o.mode === 'question')!.reason).toBe(ERROR_MESSAGES['queue-capacity']);
    expect(ev.lines[1]!.mode).toBe('free'); // 불가한 종류는 고를 수 없으므로 자유 입력으로 대체
    expect(ev.ok).toBe(false);
    const one = evaluateDraft(draft(false, line('question', { questionId: 'qa1' })), ctx);
    expect(one.ok).toBe(true);
    expect(serverEval(x, one.inputs!).ok).toBe(true);
    expect(serverEval(x, [{ kind: 'question', questionId: 'qa1' }, { kind: 'question', questionId: 'qa2' }]).ok).toBe(false);
  });

  it('마지막 턴 새 질문 불가 (상대 미래 턴 0)', () => {
    const x: Ctx = { turn: TURN_COUNT - 1, speaker: 'B', tokens: 1, asked: 1, myQueue: [], oppQueue: [] };
    const c = constraints(x);
    expect(c.opponentFutureTurns).toBe(0);
    const ev = evaluateDraft(draft(false, line('question', { questionId: 'qb1' })), { c, myQuestions: CARDS.B, myQueue: [] });
    expect(ev.lines[0]!.questionEnabled).toBe(false);
    expect(ev.lines[0]!.options.find((o) => o.mode === 'question')!.reason).toBe(ERROR_MESSAGES['queue-capacity']);
  });

  it('질문 예산 5회 소진 → question-budget 이유', () => {
    const x: Ctx = { turn: 2, speaker: 'A', tokens: 2, asked: 5, myQueue: [], oppQueue: [] };
    const ev = evaluateDraft(draft(false, line('question', { questionId: 'qa1' })), { c: constraints(x), myQuestions: CARDS.A, myQueue: [] });
    expect(ev.lines[0]!.options.find((o) => o.mode === 'question')!.reason).toBe(ERROR_MESSAGES['question-budget']);
  });

  it('밀린 질문 2개 + 연타 → 줄 2도 선서 답 가능, 미리보기는 두 번째 질문', () => {
    const x: Ctx = { turn: 5, speaker: 'B', tokens: 1, asked: 1, myQueue: [{ seq: 3, questionId: 'qa1' }, { seq: 4, questionId: 'qa2' }], oppQueue: [] };
    const mq = [
      { seq: 3, questionId: 'qa1', text: '첫 질문', answer: '응' },
      { seq: 4, questionId: 'qa2', text: '둘째 질문', answer: '아니' },
    ];
    const ev = evaluateDraft(draft(true, line('answer'), line('answer')), { c: constraints(x), myQuestions: CARDS.B, myQueue: mq });
    expect(ev.ok).toBe(true);
    expect(ev.lines[1]!.answerPreview?.text).toBe('둘째 질문');
    expect(ev.inputs).toEqual([{ kind: 'answer' }, { kind: 'answer' }]);
  });

  it('E4: 자유 줄 15자 통과, 16자 거절, 분해형 한글은 조합형과 같은 길이, 줄바꿈 거절', () => {
    const x: Ctx = { turn: 2, speaker: 'A', tokens: 2, asked: 2, myQueue: [], oppQueue: [] };
    const ctx = { c: constraints(x), myQuestions: CARDS.A, myQueue: [] };
    const fifteen = '설거지만 했어. 지갑은 아냐';
    const ok = evaluateDraft(draft(false, line('free', { text: fifteen })), ctx);
    expect(ok.lines[0]!.length).toBe(15);
    expect(ok.ok).toBe(true);
    const bad = evaluateDraft(draft(false, line('free', { text: fifteen + '!' })), ctx);
    expect(bad.lines[0]!.length).toBe(16);
    expect(bad.ok).toBe(false);
    expect(bad.lines[0]!.error).toBe(TEXT_ERROR_MESSAGES['too-long']);
    const nfd = evaluateDraft(draft(false, line('free', { text: fifteen.normalize('NFD') })), ctx);
    expect(nfd.lines[0]!.length).toBe(15);
    expect(nfd.ok).toBe(true);
    const nl = evaluateDraft(draft(false, line('free', { text: '한 줄\n두 줄' })), ctx);
    expect(nl.lines[0]!.error).toBe(TEXT_ERROR_MESSAGES.newline);
    const empty = evaluateDraft(draft(false, line('free', { text: '   ' })), ctx);
    expect(empty.ok).toBe(false);
    expect(empty.lines[0]!.soft).toBe(true);
  });

  it('클라이언트가 통과시킨 묶음은 서버 evaluateBundle도 통과시키고, 그대로의 초안이면 판정이 같다 (전수 비교)', () => {
    const schedule = scheduleOf('A');
    const modes: LineMode[] = ['answer', 'question', 'free'];
    let compared = 0;
    let mismatches: string[] = [];
    for (let turn = 0; turn < TURN_COUNT; turn++) {
      const speaker = schedule[turn]!;
      for (const tokens of [0, 1, 3]) {
        for (const asked of [0, 1, 4, 5]) {
          for (const myQ of [0, 1, 2]) {
            for (const oppQ of [0, 1, 2]) {
              const x: Ctx = { turn, speaker, tokens, asked, myQueue: q(myQ, 1), oppQueue: q(oppQ, 50) };
              const c = constraints(x);
              const ctx = { c, myQuestions: CARDS[speaker], myQueue: queueView(x.myQueue) };
              for (const burst of [false, true]) {
                for (const m1 of modes) {
                  for (const m2 of modes) {
                    const qid = speaker === 'A' ? 'qa2' : 'qb2';
                    const mk = (m: LineMode): LineDraft => line(m, { questionId: m === 'question' ? qid : null, text: m === 'free' ? '말' : '' });
                    const d = draft(burst, mk(m1), mk(m2));
                    const ev = evaluateDraft(d, ctx);
                    if (ev.ok) {
                      const s = serverEval(x, ev.inputs!);
                      if (!s.ok) mismatches.push(`client ok/server ${s.code} @ t${turn} ${JSON.stringify(x)} ${JSON.stringify(ev.inputs)}`);
                    }
                    // 대체(고정·불가) 없이 초안 그대로 평가된 경우: 판정이 일치해야 한다
                    const literal = ev.lines.every((l, i) => l.mode === d.lines[i]!.mode);
                    if (literal && ev.burst === burst) {
                      const inputs: LineInput[] = ev.lines.map((l) =>
                        l.mode === 'answer' ? { kind: 'answer' } : l.mode === 'question' ? { kind: 'question', questionId: qid } : { kind: 'free', text: '말' },
                      );
                      const s = serverEval(x, inputs);
                      compared++;
                      if (s.ok !== ev.ok) mismatches.push(`client ${ev.ok}/server ${s.ok ? 'ok' : s.code} @ ${JSON.stringify(x)} ${JSON.stringify(inputs)}`);
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    mismatches = mismatches.slice(0, 5);
    expect(mismatches).toEqual([]);
    expect(compared).toBeGreaterThan(500);
  });
});

describe('제출 버튼 상태', () => {
  const x: Ctx = { turn: 2, speaker: 'A', tokens: 2, asked: 2, myQueue: [], oppQueue: [] };
  const okEv = evaluateDraft(draft(false, line('free', { text: '좋아' })), { c: constraints(x), myQuestions: CARDS.A, myQueue: [] });
  const t = { now: 10_000, startedAt: 0, turnDeadline: 15_000, sending: false };

  it('내 턴·미제출·유효 → 활성', () => {
    expect(submitGate(okEv, constraints(x), t).enabled).toBe(true);
  });
  it('내 턴이 아니면 "내 턴에 제출" (초안은 유지)', () => {
    const g = submitGate(okEv, constraints(x, { isMyTurn: false }), t);
    expect(g.enabled).toBe(false);
    expect(g.label).toBe('내 턴에 제출');
  });
  it('제출 후에는 잠김 + 다음 턴까지 남은 초', () => {
    const g = submitGate(okEv, constraints(x, { submitted: true }), t);
    expect(g.locked).toBe(true);
    expect(g.reason).toBe('이번 턴 제출 완료 — 다음 턴은 5초 후');
  });
  it('공방 시작 전·마감 후·전송 중에는 비활성', () => {
    expect(submitGate(okEv, constraints(x), { ...t, now: -2000 }).enabled).toBe(false);
    expect(submitGate(okEv, constraints(x), { ...t, now: 15_000 }).reason).toBe(ERROR_MESSAGES['turn-closed']);
    expect(submitGate(okEv, constraints(x), { ...t, sending: true }).label).toBe('보내는 중…');
  });
  it('빈 초안은 이유와 함께 비활성', () => {
    const ev = evaluateDraft(emptyDraft(), { c: constraints(x), myQuestions: CARDS.A, myQueue: [] });
    const g = submitGate(ev, constraints(x), t);
    expect(g.enabled).toBe(false);
    expect(g.reason).toContain('줄 1');
  });
});

describe('자유 줄 앞뒤 공백 안내 (판정은 서버와 같음, 화면 안내만 추가)', () => {
  it('보이는 글자 15자 + 끝 공백 → 서버와 같은 오류 + 끝 공백 안내', async () => {
    const { edgeSpaceHint } = await import('../src/lib/composer');
    expect(edgeSpaceHint('설거지만 했어. 지갑은 아냐 ')).toBe('끝 공백도 1자로 세요. 끝 공백을 지우면 보낼 수 있어요.');
    expect(edgeSpaceHint(' 설거지만 했어. 지갑은 아냐')).toBe('앞 공백도 1자로 세요. 앞 공백을 지우면 보낼 수 있어요.');
    expect(edgeSpaceHint(' 설거지만 했어. 지갑은 아냐 ')).toBe('앞뒤 공백도 1자로 세요. 앞뒤 공백을 지우면 보낼 수 있어요.');
    // 공백을 빼도 넘으면 안내 없음, 공백이 없으면 안내 없음
    expect(edgeSpaceHint('설거지만 했어. 지갑은 아냐! ')).toBeNull();
    expect(edgeSpaceHint('설거지만 했어. 지갑은 아냐!')).toBeNull();
  });
});
