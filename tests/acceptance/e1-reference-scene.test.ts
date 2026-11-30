/**
 * E1 · 기준 5줄과 준호의 조기 연타 두 경우 재생 (브리프 '기준 장면과 대응', 인수 표 E1)
 *
 * 합격 기준: ‘응’의 원질문은 동일. 둘째 답의 위치와 자원 소비가 다르고 선택 가능한 창도 바뀐다.
 * 엔진 공개 API를 직접 구동한다. 사건 '지갑과 설거지', 변형 wd-v1(설거지 = 참, 지갑 = 거짓) 고정.
 */
import { describe, expect, it } from 'vitest';
import { caseOf, issueTruthOf, roleOf, truthOf } from '../../packages/devils-edit/src/engine/index';
import type {
  CutLineView,
  GameState,
  JurorJuryView,
  RevealLineView,
  RoleCutView,
  RoleDebateView,
  RoleJuryView,
} from '../../packages/devils-edit/src/types';
import {
  T0,
  allKeys,
  okCmd,
  play,
  seat,
  startGame,
  timeoutRest,
  toDebate,
  view,
} from './helpers/engine';

const NICKS = ['민지', '준호', '배심원'];
const OPTS = { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v1' } };
const MINJI = seat(0);
const JUNHO = seat(1);
const JUROR = seat(2);

const Q1 = { kind: 'question', questionId: 'wd-q1' } as const;
const Q2 = { kind: 'question', questionId: 'wd-q2' } as const;
const ANS = { kind: 'answer' } as const;
const SIGH = { kind: 'free', text: '실망이다' } as const;

function debateStart(seed = 'e1-seed'): GameState {
  return toDebate(startGame(NICKS, OPTS, seed), T0 + 1_000);
}

/** 기준 장면: A 턴0 연타 [q1,q2] → B 턴1 [답] → A 턴2 '실망이다' → B 턴3 [답] */
function reference(seed?: string): GameState {
  let s = debateStart(seed);
  s = play(s, [Q1, Q2]);
  s = play(s, [ANS]);
  s = play(s, [SIGH]);
  s = play(s, [ANS]);
  return s;
}

/** 대응 수: B가 첫 답변 턴(턴1)에 연타로 두 질문에 모두 답 */
function counter(seed?: string): GameState {
  let s = debateStart(seed);
  s = play(s, [Q1, Q2]);
  s = play(s, [ANS, ANS]);
  s = play(s, [SIGH]);
  return s;
}

const pick = (l: { seq: number; turn: number; speaker: string; kind: string; text: string; sworn: boolean; answersSeq?: number }) => ({
  seq: l.seq,
  turn: l.turn,
  speaker: l.speaker,
  kind: l.kind,
  text: l.text,
  sworn: l.sworn,
  answersSeq: l.answersSeq ?? null,
});

const textsOf = (lines: { seq: number; text: string }[], start: number) =>
  lines.filter((l) => l.seq >= start && l.seq < start + 3).map((l) => l.text);

describe('E1 · 기준 장면 준비', () => {
  it('판 0: 민지 = A(첫 발언자), 준호 = B, 나머지 1명 = 배심원, 튜토리얼 표시, 사실표 wd-v1', () => {
    const s = debateStart();
    const r = s.round!;
    expect(r.caseId).toBe('wallet-dishes');
    expect(roleOf(s, MINJI)).toBe('A');
    expect(roleOf(s, JUNHO)).toBe('B');
    expect(roleOf(s, JUROR)).toBe('juror');
    expect(r.firstSpeaker).toBe('A');
    expect(r.briefing.tutorial).toBe(true);
    expect(caseOf(s).characters).toEqual({ A: '민지', B: '준호' });
    const t = truthOf(s);
    expect(t.dishes_B).toBe(true); // 설거지 = 참
    expect(t.wallet_B).toBe(false); // 지갑 = 거짓
    // 첫 1분: 공방은 12턴 × 15초 = 정확히 180초
    const d = r.debate!;
    expect(d.turnMs * 12).toBe(180_000);
  });
});

describe('E1 · 기준 5줄 (브리프 표)', () => {
  it('다섯 줄의 화자·종류·화면 원문·선서·서버만 아는 연결이 브리프 표와 같다', () => {
    const s = reference();
    const d = s.round!.debate!;
    const nick = (role: string) => NICKS[role === 'A' ? 0 : 1];
    const five = d.lines.slice(0, 5).map(pick);
    expect(five).toEqual([
      { seq: 1, turn: 0, speaker: 'A', kind: 'question', text: '어제 설거지 네가 했어?', sworn: true, answersSeq: null },
      { seq: 2, turn: 0, speaker: 'A', kind: 'question', text: '내 지갑에 손댄 것도?', sworn: true, answersSeq: null },
      { seq: 3, turn: 1, speaker: 'B', kind: 'answer', text: '응', sworn: true, answersSeq: 1 },
      { seq: 4, turn: 2, speaker: 'A', kind: 'free', text: '실망이다', sworn: false, answersSeq: null },
      { seq: 5, turn: 3, speaker: 'B', kind: 'answer', text: '아니', sworn: true, answersSeq: 2 },
    ]);
    expect(five.map((l) => nick(l.speaker))).toEqual(['민지', '민지', '준호', '민지', '준호']);
    // 다섯 줄은 A 첫 턴 두 줄(연타), B 첫 턴 한 줄, A·B 다음 턴 각 한 줄 → 민지 토큰 1개 소비
    expect(d.turns.slice(0, 4).map((t) => ({ turn: t.turn, seqs: t.seqs, burst: t.burst, auto: t.auto }))).toEqual([
      { turn: 0, seqs: [1, 2], burst: true, auto: false },
      { turn: 1, seqs: [3], burst: false, auto: false },
      { turn: 2, seqs: [4], burst: false, auto: false },
      { turn: 3, seqs: [5], burst: false, auto: false },
    ]);
    expect(d.tokens).toEqual({ A: 2, B: 3 });
    expect(d.queues).toEqual({ A: [], B: [] });
    // 연결의 근거: 설거지 = 참 → ‘응’, 지갑 = 거짓 → ‘아니’ (서버가 사실표대로 작성)
    expect(truthOf(s).dishes_B).toBe(true);
    expect(truthOf(s).wallet_B).toBe(false);
  });

  it('공방 중 배역 뷰에는 연결키(answersSeq)·질문 id가 없고, 배심원은 원문을 받지 않는다', () => {
    const s = reference();
    for (const who of [MINJI, JUNHO]) {
      const v = view(s, who);
      const dv = v.round!.debate as RoleDebateView;
      expect(dv.kind).toBe('role');
      expect(dv.lines.slice(0, 5).map((l) => [l.seq, l.speaker, l.kind, l.text, l.sworn])).toEqual([
        [1, 'A', 'question', '어제 설거지 네가 했어?', true],
        [2, 'A', 'question', '내 지갑에 손댄 것도?', true],
        [3, 'B', 'answer', '응', true],
        [4, 'A', 'free', '실망이다', false],
        [5, 'B', 'answer', '아니', true],
      ]);
      const keys = allKeys(dv.lines);
      expect(keys.has('answersSeq')).toBe(false);
      expect(keys.has('questionId')).toBe(false);
    }
    const jv = view(s, JUROR);
    expect(jv.round!.debate!.kind).toBe('juror');
    expect(allKeys(jv).has('lines')).toBe(false);
    expect(JSON.stringify(jv)).not.toContain('실망이다');
    expect(jv.round!.secret).toBeNull();
  });
});

describe('E1 · 대응 수: 준호가 첫 답변 턴에 연타', () => {
  it('3·4가 ‘응 / 아니’로 붙고 ‘응’의 원질문은 같은 1번, 둘째 답 위치 5→4, 자유 줄 위치 4→5', () => {
    const ref = reference().round!.debate!.lines;
    const cnt = counter().round!.debate!.lines;
    expect(cnt.slice(0, 5).map(pick)).toEqual([
      { seq: 1, turn: 0, speaker: 'A', kind: 'question', text: '어제 설거지 네가 했어?', sworn: true, answersSeq: null },
      { seq: 2, turn: 0, speaker: 'A', kind: 'question', text: '내 지갑에 손댄 것도?', sworn: true, answersSeq: null },
      { seq: 3, turn: 1, speaker: 'B', kind: 'answer', text: '응', sworn: true, answersSeq: 1 },
      { seq: 4, turn: 1, speaker: 'B', kind: 'answer', text: '아니', sworn: true, answersSeq: 2 },
      { seq: 5, turn: 2, speaker: 'A', kind: 'free', text: '실망이다', sworn: false, answersSeq: null },
    ]);
    const firstYes = (ls: typeof ref) => ls.find((l) => l.kind === 'answer' && l.text === '응')!;
    const secondAnswer = (ls: typeof ref) => ls.filter((l) => l.kind === 'answer')[1]!;
    // ‘응’의 원질문은 동일
    expect(firstYes(ref).answersSeq).toBe(1);
    expect(firstYes(cnt).answersSeq).toBe(1);
    // 둘째 답(‘아니’ → 2번 질문)의 위치가 다르다
    expect(secondAnswer(ref)).toMatchObject({ seq: 5, text: '아니', answersSeq: 2 });
    expect(secondAnswer(cnt)).toMatchObject({ seq: 4, text: '아니', answersSeq: 2 });
    // 뒤 자유 줄의 위치가 변한다
    expect(ref.find((l) => l.text === '실망이다')!.seq).toBe(4);
    expect(cnt.find((l) => l.text === '실망이다')!.seq).toBe(5);
  });

  it('자원 소비가 다르다: 준호 토큰 3(기준) vs 2(대응), 민지는 둘 다 2', () => {
    const ref = reference().round!.debate!;
    const cnt = counter().round!.debate!;
    expect(ref.tokens).toEqual({ A: 2, B: 3 });
    expect(cnt.tokens).toEqual({ A: 2, B: 2 });
    expect(cnt.turns[1]).toMatchObject({ turn: 1, speaker: 'B', seqs: [3, 4], burst: true, auto: false });
    // 공방 끝까지(이후 시간 초과) 가도 자원 차이는 유지 — 자동 확정은 토큰을 청구하지 않는다
    const refEnd = timeoutRest(reference()).round!.debate!;
    const cntEnd = timeoutRest(counter()).round!.debate!;
    expect(refEnd.tokens.B).toBe(3);
    expect(cntEnd.tokens.B).toBe(2);
    expect(refEnd.queues).toEqual({ A: [], B: [] });
    expect(cntEnd.queues).toEqual({ A: [], B: [] });
  });

  it('선택 가능한 창이 바뀐다: validStarts와 각 창 내용 (발췌 단계 배역 뷰)', () => {
    const refCut = timeoutRest(reference());
    const cntCut = timeoutRest(counter());
    const rv = view(refCut, MINJI).round!.cut as RoleCutView;
    const cv = view(cntCut, MINJI).round!.cut as RoleCutView;
    // 두 배역은 같은 합법 창 목록을 본다
    expect((view(refCut, JUNHO).round!.cut as RoleCutView).validStarts).toEqual(rv.validStarts);
    expect((view(cntCut, JUNHO).round!.cut as RoleCutView).validStarts).toEqual(cv.validStarts);

    // 기준: 13줄(이후 자동 확정: 침묵, 준호 강제 중립 질문 → 민지 자동 답, 침묵 …), 대응: 연타로 1줄 더 → 14줄
    expect(rv.lines.length).toBe(13);
    expect(cv.lines.length).toBe(14);
    expect(rv.validStarts).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(cv.validStarts).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(cv.validStarts).not.toEqual(rv.validStarts);

    // 각 합법 창에는 두 화자가 모두 있다
    for (const v of [rv, cv]) {
      for (const st of v.validStarts) {
        const sp = new Set(v.lines.filter((l) => l.seq >= st && l.seq < st + 3).map((l) => l.speaker));
        expect(sp.size).toBe(2);
      }
    }

    // 창 내용이 바뀐다: 민지의 ‘악마의 편집’ 2~4 = [지갑 질문, 응, 실망이다]는 기준에만 있다
    const devil = ['내 지갑에 손댄 것도?', '응', '실망이다'];
    expect(textsOf(rv.lines, 2)).toEqual(devil);
    expect(textsOf(cv.lines, 2)).toEqual(['내 지갑에 손댄 것도?', '응', '아니']);
    const refTriples = rv.validStarts.map((st) => textsOf(rv.lines, st).join(' / '));
    const cntTriples = cv.validStarts.map((st) => textsOf(cv.lines, st).join(' / '));
    expect(refTriples).toContain(devil.join(' / '));
    expect(cntTriples).not.toContain(devil.join(' / '));
    // 대응 수에서는 지갑 질문(2)과 ‘응’(3)을 함께 담는 창에 ‘실망이다’가 붙지 않는다
    for (const st of cv.validStarts) {
      const seqs = [st, st + 1, st + 2];
      if (seqs.includes(2) && seqs.includes(3)) expect(textsOf(cv.lines, st)).not.toContain('실망이다');
    }
    // 1~3 창(두 질문 + ‘응’)은 두 경우 모두 같다 — 준호의 해명 창
    expect(textsOf(rv.lines, 1)).toEqual(['어제 설거지 네가 했어?', '내 지갑에 손댄 것도?', '응']);
    expect(textsOf(cv.lines, 1)).toEqual(['어제 설거지 네가 했어?', '내 지갑에 손댄 것도?', '응']);
  });
});

describe('E1 · 민지 2~4, 준호 1~3 봉인 → 배심원이 보는 두 장', () => {
  function toJury(seed?: string): GameState {
    let s = timeoutRest(reference(seed));
    const at = s.round!.cut!.startedAt + 1_000;
    s = okCmd(s, MINJI, 'sealCut', { start: 2 }, at);
    s = okCmd(s, JUNHO, 'sealCut', { start: 1 }, at + 10);
    expect(s.round!.stage).toBe('jury');
    return s;
  }

  it('두 장 = 2~4와 1~3, 겹침 = 2·3, 줄마다 허용 필드만, 선택자 정보 없음', () => {
    const s = toJury();
    const v = view(s, JUROR);
    const jv = v.round!.jury as JurorJuryView;
    expect(jv.kind).toBe('juror');
    expect(jv.cards.map((c) => c.label)).toEqual(['㉠', '㉡']);
    const leftRole = s.round!.jury!.leftCut;
    const startOf = { A: 2, B: 1 } as const;
    const leftStart = startOf[leftRole];
    const rightStart = startOf[leftRole === 'A' ? 'B' : 'A'];
    expect(jv.cards[0].lines.map((l) => l.seq)).toEqual([leftStart, leftStart + 1, leftStart + 2]);
    expect(jv.cards[1].lines.map((l) => l.seq)).toEqual([rightStart, rightStart + 1, rightStart + 2]);
    expect(jv.overlapSeqs).toEqual([2, 3]);

    const minjiCard = jv.cards.find((c) => c.lines[0]!.seq === 2)!;
    const junhoCard = jv.cards.find((c) => c.lines[0]!.seq === 1)!;
    const asRows = (ls: CutLineView[]) => ls.map((l) => [l.seq, l.speaker, l.kind, l.text, l.sworn]);
    expect(asRows(minjiCard.lines)).toEqual([
      [2, 'A', 'question', '내 지갑에 손댄 것도?', true],
      [3, 'B', 'answer', '응', true],
      [4, 'A', 'free', '실망이다', false],
    ]);
    expect(asRows(junhoCard.lines)).toEqual([
      [1, 'A', 'question', '어제 설거지 네가 했어?', true],
      [2, 'A', 'question', '내 지갑에 손댄 것도?', true],
      [3, 'B', 'answer', '응', true],
    ]);
    // 허용 필드만: 줄 번호·화자·종류·원문·선서 여부
    for (const c of jv.cards) {
      expect(Object.keys(c).sort()).toEqual(['label', 'lines']);
      for (const l of c.lines) expect(Object.keys(l).sort()).toEqual(['kind', 'seq', 'speaker', 'sworn', 'text']);
    }
    const keys = allKeys(v);
    for (const k of ['answersSeq', 'questionId', 'variantId', 'auto', 'turn', 'facts', 'leftCut', 'cuts', 'myQueue']) {
      expect(keys.has(k)).toBe(false);
    }
    const txt = JSON.stringify(v);
    expect(txt).not.toContain('wd-v');
    // 창 밖 줄(5~13)의 내용은 없다: 5번 ‘아니’, 7번 준호의 중립 질문
    expect(txt).not.toContain('아니');
    expect(txt).not.toContain('어제 장 봤어?');
    for (const f of caseOf(s).facts) {
      expect(txt).not.toContain(f.trueText);
      expect(txt).not.toContain(f.falseText);
    }
    // 배역은 두 창 시작을 안다
    const rj = view(s, MINJI).round!.jury as RoleJuryView;
    expect(rj.cuts).toEqual({ A: 2, B: 1 });
  });

  it('좌우(㉠/㉡) 위치는 시드로 섞인다: 여러 시드에서 민지의 장이 왼쪽·오른쪽 모두 나온다', () => {
    const lefts = new Set<string>();
    for (let i = 0; i < 16; i++) lefts.add(toJury(`e1-shuffle-${i}`).round!.jury!.leftCut);
    expect([...lefts].sort()).toEqual(['A', 'B']);
  });

  it('공개 후: 줄 번호와 answersSeq로 ‘응’ → 1번(설거지), ‘아니’ → 2번(지갑)을 복원한다', () => {
    let s = toJury();
    s = okCmd(s, JUROR, 'submitBallot', { issueA: 'false', issueB: 'true', apology: 'B' }, s.round!.jury!.startedAt + 5_000);
    expect(s.round!.stage).toBe('reveal');
    const rv = view(s, JUROR).round!.reveal!;
    const bySeq = new Map<number, RevealLineView>(rv.lines.map((l) => [l.seq, l]));
    const pairs = rv.lines
      .filter((l) => l.kind === 'answer')
      .map((a) => ({ answer: a.seq, text: a.text, question: a.answersSeq, qText: bySeq.get(a.answersSeq!)!.text }));
    expect(pairs.slice(0, 2)).toEqual([
      { answer: 3, text: '응', question: 1, qText: '어제 설거지 네가 했어?' },
      { answer: 5, text: '아니', question: 2, qText: '내 지갑에 손댄 것도?' },
    ]);
    expect(rv.cuts).toEqual({ A: 2, B: 1 });
    expect(rv.leftCut).toBe(s.round!.jury!.leftCut);
    // 두 사실(쟁점 진위)과 1차 사과표를 함께 공개
    expect(rv.truth).toEqual(issueTruthOf(s));
    expect(rv.apologyFirst).toEqual({ A: 0, B: 1, both: 0, hold: 0 });
  });
});
