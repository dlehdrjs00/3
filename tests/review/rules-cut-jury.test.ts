/**
 * 규칙 적합성 검토 — 가위질(발췌)·비밀 배심·점수·원문 공개
 * 기준: docs/original-brief.md '가위질·판정·점수' / SPEC 4~6, 8절
 */
import { describe, expect, it } from 'vitest';
import { getCase } from '../../packages/devils-edit/src/content/index';
import { isValidWindow, scoreBallot, scoreRound } from '../../packages/devils-edit/src/engine/rules';
import type { GameState, JurorJuryView, LineInput, RoleCutView, RoleJuryView, Verdict } from '../../packages/devils-edit/src/types';
import { T0, ok, play, politeDebate, rejectCode, seatA, seatB, startGame, tk, toDebate, viewOf, wd } from './rules-helpers';

const Q = (questionId: string): LineInput => ({ kind: 'question', questionId });
const F = (text: string): LineInput => ({ kind: 'free', text });
const ANS: LineInput = { kind: 'answer' };

/** 기준 장면 5줄 + 나머지 턴 자유 줄(고유 문장) → 발췌 단계 */
function cutOf(n = 3, variant = 'wd-v1', seed = 'cut-seed'): GameState {
  let s = toDebate(startGame(n, wd(variant), seed), T0 + 1_000);
  s = play(s, [Q('wd-q1'), Q('wd-q2')]);
  s = play(s, [ANS]);
  s = play(s, [F('실망이다')]);
  s = play(s, [ANS]);
  // 이후: 밀린 답·강제 질문을 지키며 고유 자유 줄
  return politeDebate(s);
}

function sealed(s: GameState, a: number, b: number): GameState {
  const c = s.round!.cut!;
  let x = ok(s, seatA(s), 'sealCut', { start: a }, c.startedAt + 1);
  x = ok(x, seatB(x), 'sealCut', { start: b }, c.startedAt + 2);
  expect(x.round!.stage).toBe('jury');
  return x;
}

describe('가위질: 연속 3개의 확정된 줄, 양쪽 화자 포함, 한 장씩, 봉인 후 변경 불가', () => {
  it('창 규칙(순수 함수): 범위 밖·정수 아님·한 사람만 있는 창은 거절', () => {
    const lines = [
      { seq: 1, speaker: 'A' as const },
      { seq: 2, speaker: 'A' as const },
      { seq: 3, speaker: 'B' as const },
      { seq: 4, speaker: 'B' as const },
      { seq: 5, speaker: 'B' as const },
    ];
    expect(isValidWindow(lines, 1)).toBe(true);
    expect(isValidWindow(lines, 2)).toBe(true);
    expect(isValidWindow(lines, 3)).toBe(false); // B·B·B
    expect(isValidWindow(lines, 0)).toBe(false);
    expect(isValidWindow(lines, 4)).toBe(false);
    expect(isValidWindow(lines, 1.5)).toBe(false);
    expect(isValidWindow(lines, '1')).toBe(false);
  });

  it('엔진: 모든 합법 창에 두 화자, 시작 줄만 고른다(글자 단위·순서 변경·해설 불가 — payload는 start 하나)', () => {
    const s = cutOf();
    const L = s.round!.debate!.lines;
    const v = viewOf(s, seatA(s)).round!.cut as RoleCutView;
    expect(v.validStarts).toEqual(Array.from({ length: L.length - 2 }, (_, i) => i + 1));
    expect(rejectCode(s, seatA(s), 'sealCut', { start: L.length - 1 }, s.round!.cut!.startedAt + 1)).toBe('bad-window');
    expect(rejectCode(s, seatA(s), 'sealCut', { start: 2, end: 3 }, s.round!.cut!.startedAt + 1)).toBe('bad-payload');
    expect(rejectCode(s, seatA(s), 'sealCut', { start: 2, text: '해설' }, s.round!.cut!.startedAt + 1)).toBe('bad-payload');
    expect(rejectCode(s, seatA(s), 'sealCut', { start: '2' }, s.round!.cut!.startedAt + 1)).toBe('bad-payload');
    const x = ok(s, seatA(s), 'sealCut', { start: 2 }, s.round!.cut!.startedAt + 1);
    expect(rejectCode(x, seatA(x), 'sealCut', { start: 3 }, s.round!.cut!.startedAt + 2)).toBe('already-sealed');
    expect(rejectCode(x, x.round!.jurors[0]!, 'sealCut', { start: 3 }, s.round!.cut!.startedAt + 2)).toBe('not-a-role');
  });

  it('같은 창을 내도 허용, 선택 중 상대 선택은 비공개(여부만), 양쪽 봉인 후 동시 공개', () => {
    const s = cutOf();
    const at = s.round!.cut!.startedAt + 1;
    const a = ok(s, seatA(s), 'sealCut', { start: 2 }, at);
    const bv = viewOf(a, seatB(a)).round!.cut as RoleCutView;
    expect(Object.keys(bv).sort()).toEqual(['deadline', 'graceUsed', 'kind', 'lines', 'mySeal', 'opponentSealed', 'validStarts']);
    expect(bv.opponentSealed).toBe(true);
    expect(bv.mySeal).toBeNull();
    const both = ok(a, seatB(a), 'sealCut', { start: 2 }, at + 1);
    expect(both.round!.stage).toBe('jury');
    const rv = viewOf(both, seatA(both)).round!.jury as RoleJuryView;
    expect(rv.cuts).toEqual({ A: 2, B: 2 });
    const jv = viewOf(both, both.round!.jurors[0]!).round!.jury as JurorJuryView;
    expect(jv.cards[0].lines.map((l) => l.seq)).toEqual([2, 3, 4]);
    expect(jv.cards[1].lines.map((l) => l.seq)).toEqual([2, 3, 4]);
    expect(jv.overlapSeqs).toEqual([2, 3, 4]);
  });
});

describe('배심원이 보는 두 장: 줄 번호·화자·선서 여부만, 좌우 섞기, 겹친 줄 같은 번호, 가려진 줄 비공개', () => {
  it('허용 필드만: 연결 ID·질문 id·자동 여부·턴·시각·선택자 없음, 가려진 줄의 내용 없음, 전체 줄 수 없음', () => {
    const s = sealed(cutOf(), 2, 4);
    const j = s.round!.jurors[0]!;
    const v = viewOf(s, j);
    const jv = v.round!.jury as JurorJuryView;
    expect(Object.keys(jv).sort()).toEqual(['cards', 'deadline', 'graceUsed', 'jurorCount', 'kind', 'myBallot', 'overlapSeqs', 'submittedCount']);
    expect(jv.cards.map((c) => c.label)).toEqual(['㉠', '㉡']);
    for (const c of jv.cards) {
      expect(Object.keys(c).sort()).toEqual(['label', 'lines']);
      for (const l of c.lines) expect(Object.keys(l).sort()).toEqual(['kind', 'seq', 'speaker', 'sworn', 'text']);
    }
    expect(jv.overlapSeqs).toEqual([4]);
    const json = JSON.stringify(v);
    expect(json).not.toContain('answersSeq');
    expect(json).not.toContain('questionId');
    const shown = new Set([2, 3, 4, 5, 6]);
    for (const l of s.round!.debate!.lines) {
      if (!shown.has(l.seq) && l.kind === 'free') expect(json).not.toContain(l.text);
    }
    expect(v.round!.secret).toBeNull();
    expect(v.round!.debate).toBeNull();
    expect(v.round!.cut).toBeNull();
  });

  it('좌우(㉠/㉡)는 선택자와 무관하게 섞인다: 여러 시드에서 A 창이 왼쪽인 비율 ≈ 1/2', () => {
    let leftA = 0;
    const N = 200;
    for (let i = 0; i < N; i++) {
      const s = sealed(cutOf(3, 'wd-v1', `lr-${i}`), 1, 5);
      const jv = viewOf(s, s.round!.jurors[0]!).round!.jury as JurorJuryView;
      if (jv.cards[0].lines[0]!.seq === 1) leftA++;
    }
    // 이항(200, 0.5)의 99.9% 구간 대략 77~123
    expect(leftA).toBeGreaterThan(77);
    expect(leftA).toBeLessThan(123);
  });
});

describe('배심원 카드의 줄 종류(kind) — 자동 확정 여부 노출', () => {
  it('[결함] 손으로 쓴 ‘…’(자유 줄)과 시간 초과 자동 ‘…’(침묵)이 배심원에게 구별되어 보인다', () => {
    // 턴 0 A 질문, 턴 1 B 답, 턴 2 A가 직접 ‘…’, 턴 3 B 시간 초과(강제 질문 → 중립 질문 자동), 턴 4 A 답, 턴 5 B 시간 초과(…)
    let s = toDebate(startGame(3, wd('wd-v1'), 'kind-seed'), T0 + 1_000);
    s = play(s, [Q('wd-q1')]);
    s = play(s, [ANS]);
    s = play(s, [F('…')]);
    s = play(s, null);
    s = play(s, [ANS]);
    s = play(s, null);
    const L = s.round!.debate!.lines;
    expect(L[2]).toMatchObject({ seq: 3, kind: 'free', text: '…', auto: false });
    expect(L[5]).toMatchObject({ seq: 6, kind: 'silence', text: '…', auto: true });
    s = politeDebate(s);
    const x = sealed(s, 3, 4);
    const jv = viewOf(x, x.round!.jurors[0]!).round!.jury as JurorJuryView;
    const all = [...jv.cards[0].lines, ...jv.cards[1].lines];
    const manual = all.find((l) => l.seq === 3)!;
    const auto = all.find((l) => l.seq === 6)!;
    // SPEC 5: 배심원에게 auto는 보내지 않는다 — 그런데 kind 'silence'가 곧 auto다.
    const strip = (l: typeof manual) => ({ ...l, seq: 0, speaker: 'A' });
    expect(strip(auto)).toEqual(strip(manual));
  });
});

describe('비밀 배심: 쟁점별 참/거짓/보류 + 사과 질문 A/B/둘 다/보류', () => {
  it('세 항목 모두 유효해야 하고 1회만, 배심원만', () => {
    const s = sealed(cutOf(4), 1, 3);
    const [j1] = s.round!.jurors as [string];
    const at = s.round!.jury!.startedAt + 1;
    expect(rejectCode(s, j1, 'submitBallot', { issueA: 'true', issueB: 'maybe', apology: 'A' }, at)).toBe('bad-payload');
    expect(rejectCode(s, j1, 'submitBallot', { issueA: 'true', issueB: 'true' }, at)).toBe('bad-payload');
    expect(rejectCode(s, j1, 'submitBallot', { issueA: 'true', issueB: 'true', apology: 'nobody' }, at)).toBe('bad-payload');
    expect(rejectCode(s, seatA(s), 'submitBallot', { issueA: 'true', issueB: 'true', apology: 'A' }, at)).toBe('not-a-juror');
    const x = ok(s, j1, 'submitBallot', { issueA: 'hold', issueB: 'hold', apology: 'hold' }, at);
    expect(rejectCode(x, j1, 'submitBallot', { issueA: 'true', issueB: 'true', apology: 'A' }, at + 1)).toBe('already-voted');
    // 다른 배심원·배역은 공개 전에 남의 표를 볼 수 없다 (제출 수만)
    const other = viewOf(x, s.round!.jurors[1]!).round!.jury as JurorJuryView;
    expect(other.myBallot).toBeNull();
    expect(other.submittedCount).toBe(1);
    expect(JSON.stringify(viewOf(x, seatA(x)))).not.toContain('"hold"');
  });
});

describe('점수: 사실표로 계산, 사과표는 점수에 안 씀, 평균·동점, 전부 보류는 유효표', () => {
  it('브리프 예시: 영수증·지갑 둘 다 거짓 변형에서 배심원이 거짓/참 → 민지(A) 2, 준호(B) 0, 배심원 1 — 사과표를 바꿔도 같다', () => {
    const card = getCase('wallet-dishes');
    const v1 = card.variants.find((v) => v.id === 'wd-v1')!;
    expect(v1.values.receipt_A).toBe(false);
    expect(v1.values.wallet_B).toBe(false);
    const s = sealed(cutOf(3, 'wd-v1'), 1, 3);
    const j = s.round!.jurors[0]!;
    const x = ok(s, j, 'submitBallot', { issueA: 'false', issueB: 'true', apology: 'A' }, s.round!.jury!.startedAt + 1);
    expect(x.round!.stage).toBe('reveal');
    expect(x.round!.reveal!.score).toEqual({ roles: { A: 2, B: 0 }, jurors: { [j]: 1 }, validBallots: 1 });
    const totals = { ...x.totals };
    expect(totals[seatA(x)]).toBe(2);
    expect(totals[seatB(x)]).toBe(0);
    expect(totals[j]).toBe(1);
    // 공개 후 사과표 변경: 자율, 점수·누계 고정, 1차 집계 불변
    const y = ok(x, j, 'reviseApology', { apology: 'B' }, x.round!.reveal!.at + 1);
    expect(y.round!.reveal!.score).toEqual(x.round!.reveal!.score);
    expect(y.totals).toEqual(totals);
    const rv = viewOf(y, j).round!.reveal!;
    expect(rv.apologyFirst).toEqual({ A: 1, B: 0, both: 0, hold: 0 });
    expect(rv.apologyRevised).toEqual({ A: 0, B: 1, both: 0, hold: 0 });
    // 같은 표를 다른 사과표로 냈어도 점수는 같다
    const z = ok(s, j, 'submitBallot', { issueA: 'false', issueB: 'true', apology: 'both' }, s.round!.jury!.startedAt + 1);
    expect(z.round!.reveal!.score).toEqual(x.round!.reveal!.score);
  });

  it('표 하나의 점수 = 브리프 공식 (모든 판정 9종 × 진위 4종을 독립 계산과 대조)', () => {
    const vs: Verdict[] = ['true', 'false', 'hold'];
    for (const tA of [true, false])
      for (const tB of [true, false])
        for (const a of vs)
          for (const b of vs) {
            const expA = (a === 'false' ? 1 : 0) + (b === 'true' ? 1 : 0);
            const expB = (b === 'false' ? 1 : 0) + (a === 'true' ? 1 : 0);
            const right = (v: Verdict, t: boolean) => (v === 'hold' ? 0 : (v === 'true') === t ? 1 : 0);
            expect(scoreBallot({ issueA: a, issueB: b }, { A: tA, B: tB })).toEqual({ A: expA, B: expB, juror: right(a, tA) + right(b, tB) });
          }
  });

  it('배역 판 점수 = 유효표 평균(0~2), 동점 허용, 두 쟁점 전부 보류도 유효표(분모 포함)', () => {
    const truth = { A: false, B: false };
    const tie = scoreRound({ j1: { issueA: 'false', issueB: 'true' }, j2: { issueA: 'true', issueB: 'false' } }, truth)!;
    expect(tie.roles).toEqual({ A: 1, B: 1 });
    const withHold = scoreRound({ j1: { issueA: 'false', issueB: 'true' }, j2: { issueA: 'hold', issueB: 'hold' } }, truth)!;
    expect(withHold.validBallots).toBe(2);
    expect(withHold.roles).toEqual({ A: 1, B: 0 });
    expect(withHold.jurors).toEqual({ j1: 1, j2: 0 });
    expect(scoreRound({}, truth)).toBeNull();
  });

  it('엔진: 전부 보류 표만 있어도 유효표 1 → 순위 판(무응답 0표와 구분)', () => {
    const s = sealed(cutOf(3), 1, 3);
    const j = s.round!.jurors[0]!;
    const x = ok(s, j, 'submitBallot', { issueA: 'hold', issueB: 'hold', apology: 'hold' }, s.round!.jury!.startedAt + 1);
    expect(x.round!.status).toBe('ranked');
    expect(x.round!.reveal!.score).toEqual({ roles: { A: 0, B: 0 }, jurors: { [j]: 0 }, validBallots: 1 });
    const none = tk(s, s.round!.jury!.deadline + 30_000);
    expect(none.round!.status).toBe('incomplete');
    expect(none.round!.reveal!.score).toBeNull();
  });

  it('인간 배심원 1명(3인 방)으로 완주 — 배심원 수 6명(8인 방)도 같은 공식', () => {
    const s8 = sealed(cutOf(8), 2, 2);
    expect(s8.round!.jurors).toHaveLength(6);
    let x = s8;
    const verdicts: [Verdict, Verdict][] = [
      ['false', 'true'],
      ['false', 'true'],
      ['true', 'false'],
      ['hold', 'hold'],
      ['false', 'hold'],
      ['hold', 'true'],
    ];
    x.round!.jurors.forEach((j, i) => {
      x = ok(x, j, 'submitBallot', { issueA: verdicts[i]![0], issueB: verdicts[i]![1], apology: 'both' }, s8.round!.jury!.startedAt + 1 + i);
    });
    expect(x.round!.stage).toBe('reveal');
    // A: 2+2+0+0+1+1 = 6 → 1, B: 0+0+2+0+0+0 = 2 → 1/3
    expect(x.round!.reveal!.score!.roles.A).toBeCloseTo(1);
    expect(x.round!.reveal!.score!.roles.B).toBeCloseTo(1 / 3);
  });
});

describe('원문 공개: 투표 잠김 후 두 창·연결선(answersSeq)·두 사실·1차 사과표', () => {
  it('공개 뷰는 모두에게 같고, 줄 번호로 질문·대답을 복원할 수 있다', () => {
    const s = sealed(cutOf(4), 2, 3);
    let x = s;
    for (const j of s.round!.jurors) x = ok(x, j, 'submitBallot', { issueA: 'false', issueB: 'true', apology: 'B' }, s.round!.jury!.startedAt + 1);
    const views = x.players.map((p) => viewOf(x, p.seatId).round!.reveal!);
    for (const v of views) {
      const { myRevisedApology: _m, myFirstApology: _f, ...rest } = v;
      const { myRevisedApology: _n, myFirstApology: _g, ...base } = views[0]!;
      expect(rest).toEqual(base);
    }
    const rv = views[0]!;
    expect(rv.cuts).toEqual({ A: 2, B: 3 });
    expect(rv.truth).toEqual({ A: false, B: false });
    expect(rv.facts).toHaveLength(8);
    expect(rv.apologyFirst).toEqual({ A: 0, B: 2, both: 0, hold: 0 });
    const L = rv.lines;
    const ans3 = L.find((l) => l.seq === 3)!;
    const ans5 = L.find((l) => l.seq === 5)!;
    expect(ans3).toMatchObject({ text: '응', answersSeq: 1 });
    expect(ans5).toMatchObject({ text: '아니', answersSeq: 2 });
    expect(L.find((l) => l.seq === 1)!.questionId).toBe('wd-q1');
    expect(L.find((l) => l.seq === 2)!.questionId).toBe('wd-q2');
  });

  it('1차 표가 없는 배심원은 사과표를 바꿀 수 없다(not-voted), 배역도 불가', () => {
    const s = sealed(cutOf(4), 2, 3);
    const [j1, j2] = s.round!.jurors as [string, string];
    let x = ok(s, j1, 'submitBallot', { issueA: 'true', issueB: 'true', apology: 'A' }, s.round!.jury!.startedAt + 1);
    x = tk(x, x.round!.jury!.deadline + 30_000);
    expect(x.round!.stage).toBe('reveal');
    expect(rejectCode(x, j2, 'reviseApology', { apology: 'B' }, x.round!.reveal!.at + 1)).toBe('not-voted');
    expect(rejectCode(x, seatA(x), 'reviseApology', { apology: 'B' }, x.round!.reveal!.at + 1)).toBe('not-a-juror');
  });
});
