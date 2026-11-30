/**
 * 엔진: 공방 (E1 기준 장면·대응, E2 순서·중복·토큰, E3 대기열 용량, E4 자동 확정, 접근성, 브리핑 자동 시작)
 */
import { describe, expect, it } from 'vitest';
import {
  ACCESSIBLE_TURN_MS,
  BRIEFING_MS,
  BURST_TOKENS,
  DEBATE_LEAD_MS,
  SILENCE_TEXT,
  TURN_COUNT,
  TURN_MS,
  TUTORIAL_EXTRA_MS,
} from '../src/config';
import { applyCommand, seatOfRole, tick } from '../src/engine/index';
import { ERROR_MESSAGES, validStarts, windowSeqs } from '../src/engine/rules';
import type { GameState, LineInput } from '../src/types';
import {
  T0,
  currentSpeaker,
  finishDebate,
  ok,
  playTurn,
  rejectCode,
  started,
  submitNow,
  tk,
  toDebate,
  turnClose,
  turnOpen,
} from './helpers/engine-fixtures';

const E1_OPTS = { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v1' } };

function e1Debate(): GameState {
  return toDebate(started(3, E1_OPTS), T0 + 1_000);
}

const Q = (questionId: string): LineInput => ({ kind: 'question', questionId });
const ANS: LineInput = { kind: 'answer' };
const FREE = (text: string): LineInput => ({ kind: 'free', text });

/** 줄 요약 (seq·화자·종류·원문·연결) */
function brief(s: GameState) {
  return s.round!.debate!.lines.map((l) => ({
    seq: l.seq,
    speaker: l.speaker,
    kind: l.kind,
    text: l.text,
    sworn: l.sworn,
    ...(l.answersSeq !== undefined ? { answersSeq: l.answersSeq } : {}),
  }));
}

function windowText(s: GameState, start: number): string[] {
  const lines = s.round!.debate!.lines;
  return windowSeqs(start).map((q) => `${lines[q - 1]!.speaker}:${lines[q - 1]!.text}`);
}

describe('E1 기준 장면과 준호의 조기 연타', () => {
  it('기준 5줄: A 연타 질문 2 → B 답 → A 자유 → B 답', () => {
    let s = e1Debate();
    expect(s.round!.debate!.firstSpeaker).toBe('A');
    expect(seatOfRole(s, 'A')).toBe('s0');
    s = playTurn(s, [Q('wd-q1'), Q('wd-q2')]); // 턴 0 (연타)
    s = playTurn(s, [ANS]); // 턴 1
    s = playTurn(s, [FREE('실망이다')]); // 턴 2
    s = playTurn(s, [ANS]); // 턴 3
    expect(brief(s)).toEqual([
      { seq: 1, speaker: 'A', kind: 'question', text: '어제 설거지 네가 했어?', sworn: true },
      { seq: 2, speaker: 'A', kind: 'question', text: '내 지갑에 손댄 것도?', sworn: true },
      { seq: 3, speaker: 'B', kind: 'answer', text: '응', sworn: true, answersSeq: 1 },
      { seq: 4, speaker: 'A', kind: 'free', text: '실망이다', sworn: false },
      { seq: 5, speaker: 'B', kind: 'answer', text: '아니', sworn: true, answersSeq: 2 },
    ]);
    const d = s.round!.debate!;
    expect(d.tokens).toEqual({ A: BURST_TOKENS - 1, B: BURST_TOKENS });
    expect(d.questionsAsked).toEqual({ A: 2, B: 0 });
    expect(d.queues).toEqual({ A: [], B: [] });
    expect(d.manualLines).toEqual({ A: 3, B: 2 });
    expect(d.turns.map((t) => [t.turn, t.speaker, t.seqs, t.burst, t.auto])).toEqual([
      [0, 'A', [1, 2], true, false],
      [1, 'B', [3], false, false],
      [2, 'A', [4], false, false],
      [3, 'B', [5], false, false],
    ]);
    expect(d.lines.every((l) => l.auto === false)).toBe(true);
  });

  it('대응: B가 첫 답변 턴에 연타 → 3·4가 응/아니, 자유 줄은 5번, 토큰·창이 달라진다', () => {
    // 기준
    let base = e1Debate();
    base = playTurn(base, [Q('wd-q1'), Q('wd-q2')]);
    base = playTurn(base, [ANS]);
    base = playTurn(base, [FREE('실망이다')]);
    base = playTurn(base, [ANS]);
    // 대응
    let alt = e1Debate();
    alt = playTurn(alt, [Q('wd-q1'), Q('wd-q2')]);
    alt = playTurn(alt, [ANS, ANS]); // 턴 1 연타
    alt = playTurn(alt, [FREE('실망이다')]);
    expect(brief(alt)).toEqual([
      { seq: 1, speaker: 'A', kind: 'question', text: '어제 설거지 네가 했어?', sworn: true },
      { seq: 2, speaker: 'A', kind: 'question', text: '내 지갑에 손댄 것도?', sworn: true },
      { seq: 3, speaker: 'B', kind: 'answer', text: '응', sworn: true, answersSeq: 1 },
      { seq: 4, speaker: 'B', kind: 'answer', text: '아니', sworn: true, answersSeq: 2 },
      { seq: 5, speaker: 'A', kind: 'free', text: '실망이다', sworn: false },
    ]);
    // '응'의 원질문은 동일(1번)
    expect(base.round!.debate!.lines[2]!.answersSeq).toBe(1);
    expect(alt.round!.debate!.lines[2]!.answersSeq).toBe(1);
    // 둘째 답의 위치(5 vs 4)와 자원 소비(B 토큰 3 vs 2)가 다르다
    expect(base.round!.debate!.lines.find((l) => l.answersSeq === 2)!.seq).toBe(5);
    expect(alt.round!.debate!.lines.find((l) => l.answersSeq === 2)!.seq).toBe(4);
    expect(base.round!.debate!.tokens.B).toBe(3);
    expect(alt.round!.debate!.tokens.B).toBe(2);
    // 선택 가능한 창: 시작 번호 목록은 같아도 창의 내용이 달라진다
    const bl = base.round!.debate!.lines;
    const al = alt.round!.debate!.lines;
    expect(validStarts(bl)).toEqual([1, 2, 3]);
    expect(validStarts(al)).toEqual([1, 2, 3]);
    expect(windowText(base, 2)).toEqual(['A:내 지갑에 손댄 것도?', 'B:응', 'A:실망이다']);
    expect(windowText(alt, 2)).toEqual(['A:내 지갑에 손댄 것도?', 'B:응', 'B:아니']);
    expect(windowText(base, 3)).toEqual(['B:응', 'A:실망이다', 'B:아니']);
    expect(windowText(alt, 3)).toEqual(['B:응', 'B:아니', 'A:실망이다']);
    // 기준 장면의 1~3 창(오해를 푸는 공통 부분)은 양쪽 모두에 있다
    expect(windowText(base, 1)).toEqual(windowText(alt, 1));
    // 기준 장면에서 민지가 고르는 2~4 창: 대응 수에서는 '아니'가 들어와 덫이 풀린다
    expect(windowText(alt, 2)).toContain('B:아니');
    expect(windowText(base, 2)).not.toContain('B:아니');
  });

  it('대응 후 B 턴 3은 강제 질문 턴: 자유 줄 거절(must-ask-question), 질문은 통과', () => {
    let s = e1Debate();
    s = playTurn(s, [Q('wd-q1'), Q('wd-q2')]);
    s = playTurn(s, [ANS, ANS]);
    s = playTurn(s, [FREE('실망이다')]);
    expect(s.round!.debate!.turnIndex).toBe(3);
    expect(currentSpeaker(s)).toBe('B');
    const at = turnOpen(s);
    expect(rejectCode(s, 's1', 'submitTurn', { turnIndex: 3, lines: [FREE('난 결백해')] }, at)).toBe('must-ask-question');
    expect(rejectCode(s, 's1', 'submitTurn', { turnIndex: 3, lines: [ANS] }, at)).toBe('must-ask-question');
    const r = applyCommand(s, 's1', 'submitTurn', { turnIndex: 3, lines: [FREE('x')] }, at);
    expect(r).toEqual({ ok: false, code: 'must-ask-question', message: ERROR_MESSAGES['must-ask-question'] });
    const s2 = submitNow(s, [Q('wd-q5'), FREE('대답해 봐')]);
    expect(brief(s2).slice(5)).toEqual([
      { seq: 6, speaker: 'B', kind: 'question', text: '영수증도 네가 버렸어?', sworn: true },
      { seq: 7, speaker: 'B', kind: 'free', text: '대답해 봐', sworn: false },
    ]);
    // A의 다음 턴 첫 줄은 반드시 답
    const s3 = tk(s2, turnClose(s2));
    expect(rejectCode(s3, 's0', 'submitTurn', { turnIndex: 4, lines: [FREE('흥')] }, turnOpen(s3))).toBe('must-answer-first');
    const s4 = submitNow(s3, [ANS]);
    expect(s4.round!.debate!.lines[7]).toMatchObject({ seq: 8, speaker: 'A', kind: 'answer', text: '아니', answersSeq: 6 });
  });
});

describe('E2 순서·중복·토큰', () => {
  it('제출 순서 검사: 발언자·턴 번호·시간 창·중복', () => {
    const s = e1Debate();
    const d = s.round!.debate!;
    expect(d.startedAt).toBe(T0 + 1_000 + DEBATE_LEAD_MS);
    const open = turnOpen(s);
    const lines = [Q('wd-q1')];
    // 배심원
    expect(rejectCode(s, 's2', 'submitTurn', { turnIndex: 0, lines }, open)).toBe('not-a-role');
    // 상대(B)가 A의 턴에 제출 (턴 뒤집힌 패킷 포함)
    expect(rejectCode(s, 's1', 'submitTurn', { turnIndex: 0, lines: [FREE('먼저')] }, open)).toBe('not-your-turn');
    expect(rejectCode(s, 's1', 'submitTurn', { turnIndex: 1, lines: [FREE('먼저')] }, open)).toBe('not-your-turn');
    // 미래·과거 턴 번호
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 2, lines }, open)).toBe('wrong-turn');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: -1, lines }, open)).toBe('wrong-turn');
    // 카운트다운 중
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines }, open - 1)).toBe('turn-not-open');
    // 마감 시각 이후(호출자가 tick 안 함)
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines }, turnClose(s))).toBe('turn-closed');
    // 형식
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: '0', lines }, open)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0.5, lines }, open)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines: 'q' }, open)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0 }, open)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines, extra: 1 }, open)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines: [{ kind: 'silence' }] }, open)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines: [{ kind: 'question' }] }, open)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines: [{ kind: 'answer', seq: 1 }] }, open)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines: [] }, open)).toBe('bad-line-count');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines: [lines[0], lines[0], lines[0]] }, open)).toBe('bad-line-count');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines: [Q('wd-q5')] }, open)).toBe('not-your-question');
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 0, lines: [Q('zz')] }, open)).toBe('unknown-question');
    // 같은 턴 두 번째 제출 (마감 직전 중복)
    const s1 = submitNow(s, lines);
    expect(rejectCode(s1, 's0', 'submitTurn', { turnIndex: 0, lines }, turnClose(s) - 1)).toBe('already-submitted');
    // 제출해도 다음 턴은 앞당겨 열리지 않는다
    expect(s1.round!.debate!.turnIndex).toBe(0);
    expect(s1.round!.debate!.submitted).toBe(true);
    expect(tick(s1, turnClose(s) - 1)).toBeNull();
    expect(rejectCode(s1, 's1', 'submitTurn', { turnIndex: 1, lines: [ANS] }, turnClose(s) - 1)).toBe('not-your-turn');
    const s2 = tk(s1, turnClose(s));
    expect(s2.round!.debate!).toMatchObject({ turnIndex: 1, submitted: false });
    // 마감 이후에 늦게 도착한 턴 0 패킷: tick 후에는 B의 턴이므로 not-your-turn
    expect(rejectCode(s2, 's0', 'submitTurn', { turnIndex: 0, lines }, turnClose(s) + 1)).toBe('not-your-turn');
    // 줄 번호는 서버가 부여: 제출 결과로 seq 반환
    const r = applyCommand(s2, 's1', 'submitTurn', { turnIndex: 1, lines: [ANS] }, turnOpen(s2));
    expect(r.ok && r.result).toEqual({ seqs: [2] });
  });

  it('연타 3회 후 4번째 연타는 no-token, 토큰은 음수가 되지 않는다', () => {
    let s = e1Debate();
    // A: 턴 0, 2, 4에서 연타 (질문+자유 / 자유+자유 / 자유+자유)
    s = playTurn(s, [Q('wd-q1'), FREE('하나')]);
    s = playTurn(s, [ANS]);
    s = playTurn(s, [FREE('둘'), FREE('셋')]);
    s = playTurn(s, null); // 턴 3 B 시간 초과 → 강제 질문 턴이라 중립 질문 자동
    expect(s.round!.debate!.queues.A).toHaveLength(1);
    s = playTurn(s, [ANS, FREE('다섯')]);
    expect(s.round!.debate!.tokens.A).toBe(0);
    s = playTurn(s, null);
    expect(s.round!.debate!.turnIndex).toBe(6);
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 6, lines: [FREE('여섯'), FREE('일곱')] }, turnOpen(s))).toBe('no-token');
    s = submitNow(s, [FREE('여섯')]);
    expect(s.round!.debate!.tokens.A).toBe(0);
    s = finishDebate(s);
    expect(s.round!.debate!.tokens).toEqual({ A: 0, B: 3 });
  });

  it('묶음 일부가 틀리면 전체 거절(부분 커밋·토큰 청구 없음)', () => {
    const s = e1Debate();
    const bad = { turnIndex: 0, lines: [Q('wd-q1'), FREE('줄바꿈\n금지')] };
    expect(rejectCode(s, 's0', 'submitTurn', bad, turnOpen(s))).toBe('text-newline');
    const r = applyCommand(s, 's0', 'submitTurn', { turnIndex: 0, lines: [Q('wd-q1'), FREE('열여섯자를넘기는긴자유줄입니다요')] }, turnOpen(s));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe('text-too-long');
      expect(r.message).toContain('15자');
    }
    expect(s.round!.debate!.lines).toHaveLength(0);
    expect(s.round!.debate!.tokens.A).toBe(3);
  });
});

describe('E3 대기열 용량', () => {
  /** A 선공. 턴 0~9: 질문 예산을 남기고 대기열을 비운 채 턴 인덱스 10에 도달 */
  function toTurn10(): GameState {
    let s = e1Debate();
    s = playTurn(s, [Q('wd-q3')]); // 0 A 강제 질문 (A 1회)
    s = playTurn(s, [ANS]); // 1 B 답
    s = playTurn(s, [FREE('흠')]); // 2 A
    s = playTurn(s, [Q('wd-q6')]); // 3 B 강제 질문 (B 1회)
    s = playTurn(s, [ANS]); // 4 A 답
    for (let t = 5; t < 10; t++) s = playTurn(s, [FREE(`턴${t + 1}`)]);
    const d = s.round!.debate!;
    expect(d.turnIndex).toBe(10);
    expect(currentSpeaker(s)).toBe('A');
    expect(d.queues).toEqual({ A: [], B: [] });
    expect(d.questionsAsked).toEqual({ A: 1, B: 1 });
    expect(d.tokens.A).toBe(3);
    return s;
  }

  it('턴 11(인덱스 10)에 상대 미래 턴 1·대기열 0: 2문항 묶음은 queue-capacity', () => {
    const s = toTurn10();
    expect(rejectCode(s, 's0', 'submitTurn', { turnIndex: 10, lines: [Q('wd-q1'), Q('wd-q2')] }, turnOpen(s))).toBe('queue-capacity');
  });

  it('1문항만 내면 마지막 턴 마감에 자동 답 → 종료 시 미답 0', () => {
    let s = submitNow(toTurn10(), [Q('wd-q1')]);
    expect(s.round!.debate!.queues.B).toHaveLength(1);
    s = tk(s, turnClose(s)); // → 턴 11 (B)
    expect(s.round!.debate!.turnIndex).toBe(11);
    // 마지막 턴: 답 뒤 새 질문은 queue-capacity (A의 미래 턴 0)
    expect(rejectCode(s, 's1', 'submitTurn', { turnIndex: 11, lines: [ANS, Q('wd-q5')] }, turnOpen(s))).toBe('queue-capacity');
    s = tk(s, turnClose(s)); // 마감: 자동 답
    expect(s.round!.stage).toBe('cut');
    const d = s.round!.debate!;
    const last = d.lines[d.lines.length - 1]!;
    expect(last).toMatchObject({ speaker: 'B', kind: 'answer', auto: true, sworn: true, text: '응', answersSeq: d.lines.length - 1 });
    expect(d.queues).toEqual({ A: [], B: [] });
    expect(d.turnIndex).toBe(TURN_COUNT);
  });

  it('마지막 턴(인덱스 11) 새 질문은 queue-capacity (대기열이 비어 있어도)', () => {
    let s = submitNow(toTurn10(), [FREE('끝')]);
    s = tk(s, turnClose(s));
    expect(s.round!.debate!.queues.B).toHaveLength(0);
    expect(rejectCode(s, 's1', 'submitTurn', { turnIndex: 11, lines: [Q('wd-q5')] }, turnOpen(s))).toBe('queue-capacity');
    expect(rejectCode(s, 's1', 'submitTurn', { turnIndex: 11, lines: [FREE('아'), Q('wd-q5')] }, turnOpen(s))).toBe('queue-capacity');
    s = finishDebate(submitNow(s, [FREE('마지막')]));
    expect(s.round!.debate!.queues).toEqual({ A: [], B: [] });
  });
});

describe('E4 자동 확정', () => {
  it('침묵: silence·선서 아님·‘…’·대기열과 질문 수 불변·질문을 만들지 않음', () => {
    let s = e1Debate();
    s = playTurn(s, [Q('wd-q1')]);
    s = playTurn(s, [ANS]);
    const before = structuredClone(s.round!.debate!);
    const close2 = turnClose(s);
    s = playTurn(s, null); // 턴 2 A: 밀린 답 없음, 이미 질문함 → 침묵
    const d = s.round!.debate!;
    const l = d.lines[2]!;
    expect(l).toEqual({ seq: 3, turn: 2, speaker: 'A', kind: 'silence', text: SILENCE_TEXT, sworn: false, auto: true, at: close2 });
    expect(l.questionId).toBeUndefined();
    expect(l.answersSeq).toBeUndefined();
    expect(d.queues).toEqual(before.queues);
    expect(d.questionsAsked).toEqual(before.questionsAsked);
    expect(d.tokens).toEqual(before.tokens);
    expect(d.manualLines).toEqual(before.manualLines);
    expect(d.turns[2]).toMatchObject({ turn: 2, speaker: 'A', seqs: [3], auto: true, burst: false });
  });

  it('강제 질문 턴 시간 초과 → 카드의 중립 질문 자동', () => {
    let s = e1Debate();
    s = playTurn(s, null); // 턴 0 A: 강제 질문 → wd-q3
    const l = s.round!.debate!.lines[0]!;
    expect(l).toMatchObject({ seq: 1, speaker: 'A', kind: 'question', questionId: 'wd-q3', text: '어젯밤 집에 있었어?', sworn: true, auto: true });
    expect(l.at).toBe(turnClose(s, 0));
    expect(s.round!.debate!.questionsAsked.A).toBe(1);
    expect(s.round!.debate!.queues.B).toEqual([{ seq: 1, questionId: 'wd-q3' }]);
    expect(s.round!.debate!.manualLines.A).toBe(0);
  });

  it('밀린 질문 있는 턴 시간 초과 → 가장 오래된 질문의 답', () => {
    let s = e1Debate();
    s = playTurn(s, [Q('wd-q2'), Q('wd-q1')]); // 지갑(거짓) 먼저, 설거지(참) 나중
    s = playTurn(s, null);
    const d = s.round!.debate!;
    expect(d.lines[2]).toMatchObject({ seq: 3, speaker: 'B', kind: 'answer', text: '아니', answersSeq: 1, auto: true, sworn: true });
    expect(d.queues.B).toEqual([{ seq: 2, questionId: 'wd-q1' }]);
    expect(d.tokens.B).toBe(3);
  });
});

describe('접근성 모드·브리핑', () => {
  it('두 배역 모두 동의해야 25초/턴, 한쪽만이면 15초 — 턴 수·토큰 동일', () => {
    const base = started(3);
    let both = ok(base, 's0', 'setAccessibility', { want: true }, T0 + 200);
    both = ok(both, 's1', 'setAccessibility', { want: true }, T0 + 201);
    both = toDebate(both, T0 + 300);
    expect(both.round!.debate!).toMatchObject({ accessible: true, turnMs: ACCESSIBLE_TURN_MS, tokens: { A: 3, B: 3 } });
    const fin = finishDebate(both);
    expect(fin.round!.debate!.lines).toHaveLength(TURN_COUNT);
    expect(fin.round!.cut!.startedAt - both.round!.debate!.startedAt).toBe(TURN_COUNT * ACCESSIBLE_TURN_MS);

    const one = toDebate(ok(base, 's1', 'setAccessibility', { want: true }, T0 + 200), T0 + 300);
    expect(one.round!.debate!).toMatchObject({ accessible: false, turnMs: TURN_MS, tokens: { A: 3, B: 3 } });
    expect(finishDebate(one).round!.cut!.startedAt - one.round!.debate!.startedAt).toBe(180_000);
  });

  it('접근성 값을 바꾸면 양쪽 준비가 풀린다(같은 값이면 유지)', () => {
    let s = ok(started(3), 's0', 'ready', { ready: true }, T0 + 200);
    expect(s.round!.briefing.ready).toEqual({ A: true, B: false });
    const same = ok(s, 's1', 'setAccessibility', { want: false }, T0 + 210);
    expect(same.round!.briefing.ready).toEqual({ A: true, B: false });
    s = ok(s, 's1', 'setAccessibility', { want: true }, T0 + 210);
    expect(s.round!.briefing.ready).toEqual({ A: false, B: false });
    expect(s.round!.briefing.accessibility).toEqual({ A: false, B: true });
    s = ok(s, 's0', 'ready', { ready: true }, T0 + 220);
    s = ok(s, 's0', 'ready', { ready: false }, T0 + 221);
    s = ok(s, 's1', 'ready', { ready: true }, T0 + 222);
    expect(s.round!.stage).toBe('briefing');
  });

  it('브리핑 마감 → tick이 자동 시작 (startedAt = 마감 + 3초), 접근성은 그때의 동의로', () => {
    let s = started(3, undefined, 'seed-1', T0);
    s = ok(s, 's0', 'setAccessibility', { want: true }, T0 + 1);
    s = ok(s, 's1', 'setAccessibility', { want: true }, T0 + 2);
    s = ok(s, 's0', 'ready', { ready: true }, T0 + 3);
    const deadline = T0 + BRIEFING_MS + TUTORIAL_EXTRA_MS;
    expect(s.round!.briefing.deadline).toBe(deadline);
    expect(tick(s, deadline - 1)).toBeNull();
    const d = tick(s, deadline)!;
    expect(d.round!.stage).toBe('debate');
    expect(d.round!.debate!).toMatchObject({ startedAt: deadline + DEBATE_LEAD_MS, accessible: true, turnMs: ACCESSIBLE_TURN_MS, turnIndex: 0 });
    // 늦게 깨어나도 같은 시작 시각
    const late = tick(s, deadline + 2_000)!;
    expect(late.round!.debate!.startedAt).toBe(deadline + DEBATE_LEAD_MS);
  });
});
