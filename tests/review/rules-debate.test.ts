/**
 * 규칙 적합성 검토 — 공방 규칙 (턴·시간·연타·선서·FIFO·용량·자동 확정·강제 질문·연습/미완료)
 * 기준: docs/original-brief.md '공방 규칙', '기준 장면과 대응', E1~E4 / SPEC 3절
 */
import { describe, expect, it } from 'vitest';
import {
  ACCESSIBLE_TURN_MS,
  BURST_TOKENS,
  MAX_QUESTIONS,
  SILENCE_TEXT,
  TURN_COUNT,
  TURN_MS,
} from '../../packages/devils-edit/src/config';
import { getCase } from '../../packages/devils-edit/src/content/index';
import { assertDebateInvariants } from '../../packages/devils-edit/src/engine/invariants';
import { futureTurnsOf, speakerOf } from '../../packages/devils-edit/src/engine/rules';
import type { GameState, LineInput } from '../../packages/devils-edit/src/types';
import {
  T0,
  ok,
  play,
  politeLine,
  rejectCode,
  seatA,
  seatB,
  setPresence,
  startGame,
  submitAt,
  submitReject,
  tk,
  toDebate,
  turnClose,
  turnOpen,
  wd,
} from './rules-helpers';

const Q = (questionId: string): LineInput => ({ kind: 'question', questionId });
const F = (text: string): LineInput => ({ kind: 'free', text });
const ANS: LineInput = { kind: 'answer' };

/** 지갑과 설거지 기준 변형(wd-v1: 설거지 참, 지갑 거짓) 공방 시작 상태 */
function wdDebate(variant = 'wd-v1', n = 3): GameState {
  return toDebate(startGame(n, wd(variant)), T0 + 1_000);
}

describe('공방 시간: 12턴 × 15초 = 정확히 180초, 정해진 시각에 다음 슬롯', () => {
  it('A·B 교대 12턴, 각 6턴, 턴 창이 빈틈없이 이어지고 공방 종료 = 시작 + 180초', () => {
    let s = wdDebate();
    const d0 = s.round!.debate!;
    expect(d0.turnMs).toBe(TURN_MS);
    const speakers: string[] = [];
    for (let t = 0; t < TURN_COUNT; t++) {
      expect(s.round!.debate!.turnIndex).toBe(t);
      expect(turnOpen(s)).toBe(d0.startedAt + t * 15_000);
      speakers.push(speakerOf(t, d0.firstSpeaker));
      s = play(s, null);
    }
    expect(speakers.filter((x) => x === 'A')).toHaveLength(6);
    expect(speakers.filter((x) => x === 'B')).toHaveLength(6);
    for (let t = 1; t < TURN_COUNT; t++) expect(speakers[t]).not.toBe(speakers[t - 1]);
    expect(s.round!.stage).toBe('cut');
    expect(s.round!.cut!.startedAt - d0.startedAt).toBe(180_000);
  });

  it('먼저 제출해도 다음 턴은 앞당겨지지 않는다: 상대는 정해진 시각 전에는 낼 수 없다', () => {
    let s = wdDebate();
    const open0 = turnOpen(s);
    s = submitAt(s, [Q('wd-q1')], open0 + 1_000);
    expect(s.round!.debate!.turnIndex).toBe(0);
    expect(s.round!.debate!.submitted).toBe(true);
    // 같은 턴 재제출 불가(입력만 잠김)
    expect(rejectCode(s, seatA(s), 'submitTurn', { turnIndex: 0, lines: [F('또')] }, open0 + 2_000)).toBe('already-submitted');
    // 상대(B)는 아직 자기 턴이 아님
    expect(rejectCode(s, seatB(s), 'submitTurn', { turnIndex: 1, lines: [ANS] }, open0 + 2_000)).toBe('not-your-turn');
    // 마감 1ms 전에도 변화 없음
    expect(tk(s, open0 + 14_999).round!.debate!.turnIndex).toBe(0);
    // 정각에 턴 1이 열리고 B가 바로 낼 수 있다
    const s1 = tk(s, open0 + 15_000);
    expect(s1.round!.debate!.turnIndex).toBe(1);
    const s2 = ok(s1, seatB(s1), 'submitTurn', { turnIndex: 1, lines: [ANS] }, open0 + 15_000);
    expect(s2.round!.debate!.lines.at(-1)!.text).toBe('응');
  });

  it('접근성 모드: 한쪽만 요청하면 15초, 두 배역이 모두 동의하면 25초/턴 — 턴 수·토큰은 그대로', () => {
    const base = startGame(3, wd('wd-v1'));
    let one = ok(base, seatA(base), 'setAccessibility', { want: true }, T0 + 500);
    one = toDebate(one, T0 + 1_000);
    expect(one.round!.debate!.turnMs).toBe(TURN_MS);

    let both = ok(base, seatA(base), 'setAccessibility', { want: true }, T0 + 500);
    both = ok(both, seatB(both), 'setAccessibility', { want: true }, T0 + 600);
    both = toDebate(both, T0 + 1_000);
    const d = both.round!.debate!;
    expect(d.accessible).toBe(true);
    expect(d.turnMs).toBe(ACCESSIBLE_TURN_MS);
    expect(d.tokens).toEqual({ A: BURST_TOKENS, B: BURST_TOKENS });
    let x = both;
    for (let t = 0; t < TURN_COUNT; t++) x = play(x, null);
    expect(x.round!.cut!.startedAt - d.startedAt).toBe(TURN_COUNT * ACCESSIBLE_TURN_MS);
    expect(x.round!.debate!.turns).toHaveLength(TURN_COUNT);
  });

  it('접근성 설정을 바꾸면 양쪽 준비가 풀린다(두 배역이 시작 전에 동의)', () => {
    let s = startGame(3, wd('wd-v1'));
    s = ok(s, seatA(s), 'ready', { ready: true }, T0 + 200);
    s = ok(s, seatB(s), 'setAccessibility', { want: true }, T0 + 300);
    expect(s.round!.briefing.ready).toEqual({ A: false, B: false });
    expect(s.round!.stage).toBe('briefing');
  });
});

describe('한 턴 한 줄 · 연타 토큰 3개 · 순번 고정', () => {
  it('토큰 없이 2줄 불가, 3줄·0줄 불가, 4번째 연타 거절, 토큰은 음수가 되지 않는다', () => {
    let s = wdDebate();
    expect(submitReject(s, [Q('wd-q1'), Q('wd-q2'), F('셋')])).toBe('bad-line-count');
    expect(submitReject(s, [])).toBe('bad-line-count');
    // A: 턴 0·2·4에 연타 3회
    s = play(s, [Q('wd-q1'), F('하나')]);
    s = play(s, [ANS]);
    s = play(s, [F('둘'), F('셋')]);
    s = play(s, [Q('wd-q5')]);
    s = play(s, [ANS, F('다섯')]);
    expect(s.round!.debate!.tokens.A).toBe(0);
    s = play(s, [F('비')]);
    // 턴 6: 4번째 연타
    expect(submitReject(s, [F('여섯'), F('일곱')])).toBe('no-token');
    expect(s.round!.debate!.tokens.A).toBe(0);
    s = play(s, [F('한 줄은 됨')]);
    expect(s.round!.debate!.tokens.A).toBe(0);
  });

  it('모든 줄은 서버가 1부터 연속 순번을 매기고, 이후 명령으로 바뀌지 않는다', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q1'), Q('wd-q2')]);
    const first = JSON.stringify(s.round!.debate!.lines);
    for (let t = 1; t < TURN_COUNT; t++) s = play(s, politeLine(s));
    const lines = s.round!.debate!.lines;
    lines.forEach((l, i) => expect(l.seq).toBe(i + 1));
    expect(JSON.stringify(lines.slice(0, 2))).toBe(first);
  });

  it('어느 연속 세 줄도 한 사람이 독점하지 못한다 (두 사람 모두 매 턴 연타해도)', () => {
    let s = wdDebate();
    // A 턴 0·2·4 연타, B 턴 1·3·5 연타
    s = play(s, [Q('wd-q1'), Q('wd-q2')]);
    s = play(s, [ANS, ANS]);
    s = play(s, [F('가'), F('나')]);
    s = play(s, [Q('wd-q5'), F('다')]);
    s = play(s, [ANS, F('라')]);
    s = play(s, [F('마'), F('바')]);
    for (let t = 6; t < TURN_COUNT; t++) s = play(s, politeLine(s));
    const L = s.round!.debate!.lines;
    for (let i = 2; i < L.length; i++) {
      expect(new Set([L[i - 2]!.speaker, L[i - 1]!.speaker, L[i]!.speaker]).size).toBe(2);
    }
    assertDebateInvariants(s.round!.debate!);
  });
});

describe('선서 질문·답: FIFO, 서버가 사실표대로, 자유 줄은 선서 아님', () => {
  it('E1 기준 5줄: A 턴0 두 줄, B 턴1 한 줄, A·B 다음 턴 각 한 줄 → ‘응’은 1번, ‘아니’는 2번에 답함', () => {
    let s = wdDebate('wd-v1');
    s = play(s, [Q('wd-q1'), Q('wd-q2')]);
    s = play(s, [ANS]);
    s = play(s, [F('실망이다')]);
    s = play(s, [ANS]);
    const L = s.round!.debate!.lines;
    expect(L.map((l) => [l.seq, l.speaker, l.kind, l.text, l.sworn])).toEqual([
      [1, 'A', 'question', '어제 설거지 네가 했어?', true],
      [2, 'A', 'question', '내 지갑에 손댄 것도?', true],
      [3, 'B', 'answer', '응', true],
      [4, 'A', 'free', '실망이다', false],
      [5, 'B', 'answer', '아니', true],
    ]);
    expect(L[2]!.answersSeq).toBe(1);
    expect(L[4]!.answersSeq).toBe(2);
    // 대응 수: 준호가 첫 답변 턴에 연타하면 3·4가 ‘응 / 아니’, 원질문 동일, 토큰 소비 다름
    let t = wdDebate('wd-v1');
    t = play(t, [Q('wd-q1'), Q('wd-q2')]);
    t = play(t, [ANS, ANS]);
    const M = t.round!.debate!.lines;
    expect(M.slice(2).map((l) => [l.seq, l.text, l.answersSeq])).toEqual([
      [3, '응', 1],
      [4, '아니', 2],
    ]);
    expect(t.round!.debate!.tokens.B).toBe(BURST_TOKENS - 1);
    expect(s.round!.debate!.tokens.B).toBe(BURST_TOKENS);
  });

  it('모든 변형에서 선서 답 = 사실표 (wd-q1·wd-q2를 연속으로 물으면 그 순서대로 답)', () => {
    const card = getCase('wallet-dishes');
    for (const v of card.variants) {
      let s = wdDebate(v.id);
      s = play(s, [Q('wd-q1'), Q('wd-q2')]);
      s = play(s, [ANS, ANS]);
      const L = s.round!.debate!.lines;
      expect(L[2]!.text).toBe(v.values.dishes_B ? '응' : '아니');
      expect(L[3]!.text).toBe(v.values.wallet_B ? '응' : '아니');
    }
  });

  it('밀린 질문이 있으면 첫 줄은 반드시 답 — 자유 줄·질문으로 시작하면 거절', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q1')]);
    expect(submitReject(s, [F('먼저 말할래')])).toBe('must-answer-first');
    expect(submitReject(s, [Q('wd-q5')])).toBe('must-answer-first');
    expect(submitReject(s, [F('먼저'), ANS])).toBe('must-answer-first');
  });

  it('둘째 줄: 다음 밀린 질문에 답 / 새 질문 / 자유 줄 모두 가능', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q1'), Q('wd-q2')]);
    expect(submitAt(s, [ANS, ANS]).round!.debate!.queues.B).toHaveLength(0);
    expect(submitAt(s, [ANS, Q('wd-q5')]).round!.debate!.queues.A).toHaveLength(1);
    expect(submitAt(s, [ANS, F('그건 아니고')]).round!.debate!.lines.at(-1)!.sworn).toBe(false);
  });

  it('같은 턴에 낸 질문 둘은 모두 상대(같은 사람)의 대기열에 순서대로 들어간다', () => {
    let s = wdDebate();
    s = submitAt(s, [Q('wd-q2'), Q('wd-q1')]);
    expect(s.round!.debate!.queues.B.map((x) => x.questionId)).toEqual(['wd-q2', 'wd-q1']);
    expect(s.round!.debate!.queues.A).toEqual([]);
  });

  it('선서 질문은 인당 5회: 두 개를 한 턴에 내면 2회 소비, 6번째는 거절', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q1'), Q('wd-q2')]); // A 2
    expect(s.round!.debate!.questionsAsked.A).toBe(2);
    s = play(s, [ANS]);
    s = play(s, [Q('wd-q3'), Q('wd-q4')]); // A 4
    s = play(s, [ANS]);
    s = play(s, [Q('wd-q1')]); // A 5 (같은 질문 다시 — 1회 소비)
    expect(s.round!.debate!.questionsAsked.A).toBe(MAX_QUESTIONS);
    s = play(s, [ANS]);
    expect(submitReject(s, [Q('wd-q2')])).toBe('question-budget');
  });

  it('선서 답 내용·선서 표시·침묵은 클라이언트가 만들 수 없다 (서버가 사실표대로 작성)', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q2')]);
    expect(submitReject(s, [{ kind: 'answer', text: '응' }])).toBe('bad-payload');
    expect(submitReject(s, [ANS, { kind: 'free', text: '응', sworn: true }])).toBe('bad-payload');
    expect(submitReject(s, [ANS, { kind: 'silence' }])).toBe('bad-payload');
    expect(submitReject(s, [{ kind: 'answer', answersSeq: 1 }])).toBe('bad-payload');
    const x = submitAt(s, [ANS]);
    expect(x.round!.debate!.lines.at(-1)).toMatchObject({ text: '아니', sworn: true, answersSeq: 1 });
  });

  it('자기 카드에 없는 질문(상대 질문·없는 id)은 거절', () => {
    const s = wdDebate();
    expect(submitReject(s, [Q('wd-q5')])).toBe('not-your-question');
    expect(submitReject(s, [Q('nope')])).toBe('unknown-question');
  });
});

/** politeLine으로 턴 t 직전까지 진행 */
function upTo(t: number, variant = 'wd-v1'): GameState {
  let s = wdDebate(variant);
  while (s.round!.debate!.turnIndex < t) s = play(s, politeLine(s));
  return s;
}

describe('대기열 용량: 받는 사람의 남은 미래 턴, 연타 가정 없음, 두 줄 임시 상태 순차 검증', () => {
  it('E3: 턴 11(인덱스 10)에서 상대 미래 턴 1·대기열 0이면 2문항 묶음 거절, 1문항은 통과 → 12턴 자동 답 → 미답 0', () => {
    const s = upTo(10);
    const d = s.round!.debate!;
    expect(d.queues.B).toHaveLength(0);
    expect(futureTurnsOf('B', 10, d.firstSpeaker)).toBe(1);
    expect(submitReject(s, [Q('wd-q1'), Q('wd-q2')])).toBe('queue-capacity');
    let x = play(s, [Q('wd-q1')]);
    x = play(x, null); // 턴 12: B 자동 답
    expect(x.round!.stage).toBe('cut');
    const last = x.round!.debate!.lines.at(-1)!;
    expect(last).toMatchObject({ speaker: 'B', kind: 'answer', auto: true, sworn: true });
    expect(x.round!.debate!.queues).toEqual({ A: [], B: [] });
  });

  it('마지막 턴(인덱스 11) 새 질문 불가 — 발언자가 아직 질문을 안 했더라도', () => {
    const s = upTo(11);
    expect(submitReject(s, [Q('wd-q5')])).toBe('queue-capacity');
  });

  it('추가 직후 대기열 길이 = 미래 턴이면 허용, 넘으면 거절 (상대 토큰이 남아 있어도)', () => {
    // 턴 8(A): B 미래 턴 9·11 = 2, B 대기열 0 → 2문항 OK
    const s8 = upTo(8);
    expect(s8.round!.debate!.queues.B).toHaveLength(0);
    expect(s8.round!.debate!.tokens.B).toBe(BURST_TOKENS);
    const ok2 = submitAt(s8, [Q('wd-q1'), Q('wd-q2')]);
    expect(ok2.round!.debate!.queues.B).toHaveLength(2);
    // 턴 9 B가 하나만 답하면 대기열 1, 턴 10(A): B 미래 턴 1 → 새 질문은 2 > 1 → 거절(B가 연타로 둘 다 답할 수 있어도)
    let s = tk(ok2, turnClose(ok2));
    s = play(s, [ANS]);
    expect(s.round!.debate!.queues.B).toHaveLength(1);
    expect(s.round!.debate!.tokens.B).toBeGreaterThan(0);
    expect(submitReject(s, [Q('wd-q3')])).toBe('queue-capacity');
  });

  it('두 줄을 임시 상태에서 순서대로 검증: 밀린 질문 1개에 답 두 개 → 묶음 전체 거절, 토큰·줄 불변', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q1')]);
    const before = s.round!.debate!;
    expect(submitReject(s, [ANS, ANS])).toBe('no-pending-question');
    expect(s.round!.debate!.tokens.B).toBe(before.tokens.B);
    expect(s.round!.debate!.lines).toHaveLength(1);
  });

  it('첫 줄(질문)은 유효해도 둘째 줄이 16자면 묶음 전체 거절 — 질문 수·대기열에 반영되지 않음', () => {
    const s = wdDebate();
    expect(submitReject(s, [Q('wd-q1'), F('열여섯글자가넘는아주긴자유줄이에')])).toBe('text-too-long');
    expect(s.round!.debate!.questionsAsked.A).toBe(0);
    expect(s.round!.debate!.queues.B).toEqual([]);
  });
});

describe('마감 자동 확정: 밀린 답 1개, 없으면 ‘…’, 강제 질문이면 중립 질문 — 토큰 청구 없음', () => {
  it('강제 질문 턴 시간 초과 → 카드의 중립 질문, 밀린 답 → 가장 오래된 질문 1개만, 그 외 → ‘…’', () => {
    const card = getCase('wallet-dishes');
    let s = wdDebate();
    s = play(s, null); // 턴 0 A: 강제 질문 → 중립 질문
    const L = s.round!.debate!.lines;
    expect(L[0]).toMatchObject({ kind: 'question', questionId: card.neutralQuestion.A, auto: true, sworn: true, speaker: 'A' });
    expect(s.round!.debate!.manualLines.A).toBe(0);
    expect(s.round!.debate!.questionsAsked.A).toBe(1);
    // 턴 1 B: 밀린 답(중립 질문)이 있으므로 자유 줄로 시작할 수 없다
    expect(submitReject(s, [F('흠')])).toBe('must-answer-first');
  });

  it('밀린 질문이 2개여도 자동 확정은 가장 오래된 1개에 대한 답 1줄', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q2'), Q('wd-q1')]);
    s = play(s, null);
    const L = s.round!.debate!.lines;
    expect(L).toHaveLength(3);
    expect(L[2]).toMatchObject({ kind: 'answer', answersSeq: 1, text: '아니', auto: true });
    expect(s.round!.debate!.queues.B.map((x) => x.seq)).toEqual([2]);
    expect(s.round!.debate!.tokens.B).toBe(BURST_TOKENS);
  });

  it('밀린 답이 없고 강제 질문도 아니면 ‘…’(선서 아님, 대기열·질문 수 불변)', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q1')]);
    s = play(s, [ANS]);
    s = play(s, null); // 턴 2 A: 이미 질문함, 밀린 답 없음 → 침묵
    const last = s.round!.debate!.lines.at(-1)!;
    expect(last).toMatchObject({ kind: 'silence', text: SILENCE_TEXT, sworn: false, auto: true, speaker: 'A' });
    expect(last.questionId).toBeUndefined();
    expect(last.answersSeq).toBeUndefined();
    expect(s.round!.debate!.queues).toEqual({ A: [], B: [] });
    expect(s.round!.debate!.questionsAsked.A).toBe(1);
    expect(s.round!.debate!.tokens.A).toBe(BURST_TOKENS);
  });

  it('토큰은 처리된 두 줄에만 청구: 거절된 2줄·자동 확정·1줄 제출은 청구 없음', () => {
    let s = wdDebate();
    expect(submitReject(s, [Q('wd-q1'), Q('nope')])).toBe('unknown-question');
    s = play(s, [Q('wd-q1')]);
    expect(s.round!.debate!.tokens.A).toBe(BURST_TOKENS);
    s = play(s, null);
    expect(s.round!.debate!.tokens.B).toBe(BURST_TOKENS);
    s = play(s, [F('하나'), F('둘')]);
    expect(s.round!.debate!.tokens.A).toBe(BURST_TOKENS - 1);
  });
});

describe('강제 질문: 아직 질문 안 함 + 밀린 답 없이 새 턴 + 상대에게 답할 차례 남음', () => {
  it('턴 0(A): 자유 줄·답으로 시작하면 must-ask-question, 질문으로 시작하면 둘째 줄은 자유', () => {
    const s = wdDebate();
    expect(submitReject(s, [F('안녕')])).toBe('must-ask-question');
    expect(submitReject(s, [ANS])).toBe('must-ask-question');
    expect(submitReject(s, [F('안녕'), Q('wd-q1')])).toBe('must-ask-question');
    const x = submitAt(s, [Q('wd-q1'), F('대답해')]);
    expect(x.round!.debate!.lines).toHaveLength(2);
  });

  it('B가 질문 없이 밀린 답을 다 처리한 뒤 새 턴을 맞으면 그 턴 첫 줄은 질문, 시간 초과 시 B의 중립 질문', () => {
    const card = getCase('wallet-dishes');
    let s = wdDebate();
    s = play(s, [Q('wd-q1')]);
    s = play(s, [ANS]); // B 대기열 0, 질문 0
    s = play(s, [F('그래?')]);
    expect(submitReject(s, [F('난 결백해')])).toBe('must-ask-question');
    const x = play(s, null);
    expect(x.round!.debate!.lines.at(-1)).toMatchObject({ speaker: 'B', kind: 'question', questionId: card.neutralQuestion.B, auto: true });
  });

  it('이미 받은 선서 답 처리가 먼저: 질문 0회라도 밀린 답이 있으면 첫 줄은 답, 둘째 줄은 자유 줄 가능', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q1')]);
    expect(submitReject(s, [Q('wd-q5')])).toBe('must-answer-first');
    const x = submitAt(s, [ANS, F('됐지?')]);
    expect(x.round!.debate!.lines.slice(-2).map((l) => l.kind)).toEqual(['answer', 'free']);
  });

  it('마지막 턴(상대에게 답할 차례 없음)에는 질문 0회여도 강제 질문이 아니다', () => {
    // A가 턴 0·2·4·6·8에 한 문항씩(총 5) → B는 매 턴 밀린 답이 있어 질문할 일이 없다 → 턴 11에 B 질문 0회
    let s = wdDebate();
    const qs = ['wd-q1', 'wd-q2', 'wd-q3', 'wd-q4', 'wd-q1'];
    for (let t = 0; t < 11; t++) {
      const sp = speakerOf(t, s.round!.debate!.firstSpeaker);
      s = play(s, sp === 'A' ? (t <= 8 ? [Q(qs[t / 2]!)] : [F('끝')]) : [ANS]);
    }
    const d = s.round!.debate!;
    expect(d.turnIndex).toBe(11);
    expect(d.questionsAsked.B).toBe(0);
    expect(d.queues.B).toHaveLength(0);
    const x = submitAt(s, [F('마지막 말')]);
    expect(x.round!.debate!.lines.at(-1)!.kind).toBe('free');
  });
});

describe('연습/미완료: 수동 확정 줄 없음·기권·장기 이탈 → 순위 점수 제외', () => {
  function finish(s: GameState, ballot = { issueA: 'false', issueB: 'true', apology: 'A' }): GameState {
    let x = s;
    const c = x.round!.cut!;
    x = ok(x, seatA(x), 'sealCut', { start: 1 }, c.startedAt + 1);
    x = ok(x, seatB(x), 'sealCut', { start: 1 }, c.startedAt + 2);
    for (const j of x.round!.jurors) x = ok(x, j, 'submitBallot', ballot, x.round!.jury!.startedAt + 1);
    expect(x.round!.stage).toBe('reveal');
    return x;
  }

  it('B가 판 내내 손으로 낸 줄이 없으면 연습 판: 점수는 계산하되 totals에 넣지 않는다', () => {
    let s = wdDebate();
    for (let t = 0; t < TURN_COUNT; t++) {
      const sp = speakerOf(t, s.round!.debate!.firstSpeaker);
      s = play(s, sp === 'A' ? politeLine(s) : null);
    }
    const x = finish(s);
    expect(x.round!.status).toBe('practice');
    expect(x.totals).toEqual({});
    expect(x.history.at(-1)).toMatchObject({ status: 'practice', ranked: false });
  });

  it('A가 판 내내 거절만 당하고 수동 확정 줄이 없어도 연습 판', () => {
    let s = wdDebate();
    for (let t = 0; t < TURN_COUNT; t++) {
      const sp = speakerOf(t, s.round!.debate!.firstSpeaker);
      if (sp === 'A') {
        submitReject(s, [F('열여섯글자가넘는아주긴자유줄이에')]);
        s = play(s, null);
      } else s = play(s, politeLine(s));
    }
    expect(s.round!.debate!.manualLines.A).toBe(0);
    expect(finish(s).round!.status).toBe('practice');
  });

  it('두 배역이 각각 한 줄이라도 손으로 확정하면 순위 판', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q1')]);
    s = play(s, [ANS]);
    for (let t = 2; t < TURN_COUNT; t++) s = play(s, null);
    const x = finish(s);
    expect(x.round!.status).toBe('ranked');
    expect(Object.keys(x.totals).length).toBeGreaterThan(0);
  });

  it('기권 → 미완료(순위 제외), 장기 이탈 → 미완료', () => {
    let s = wdDebate();
    s = play(s, [Q('wd-q1')]);
    const f = ok(s, seatB(s), 'forfeit', {}, turnOpen(s) + 1);
    expect(f.round!.status).toBe('incomplete');
    expect(f.round!.incompleteReason).toBe('forfeit');
    expect(f.totals).toEqual({});

    let a = setPresence(s, seatA(s), false, turnOpen(s))!;
    for (let t = 1; t < TURN_COUNT; t++) a = play(a, null);
    expect(a.round!.unrankedReason).toBe('absence');
  });
});

describe('침묵은 새 쟁점이나 선서 답을 위조하지 않는다 (E4)', () => {
  it('아무도 손대지 않은 판의 자동 줄은 질문(중립)·선서 답·‘…’뿐이고 자유 문장이 없다', () => {
    let s = wdDebate();
    for (let t = 0; t < TURN_COUNT; t++) s = play(s, null);
    const card = getCase('wallet-dishes');
    for (const l of s.round!.debate!.lines) {
      expect(l.auto).toBe(true);
      expect(['question', 'answer', 'silence']).toContain(l.kind);
      if (l.kind === 'question') expect([card.neutralQuestion.A, card.neutralQuestion.B]).toContain(l.questionId);
      if (l.kind === 'silence') expect(l.sworn).toBe(false);
    }
    expect(s.round!.debate!.queues).toEqual({ A: [], B: [] });
  });
});
