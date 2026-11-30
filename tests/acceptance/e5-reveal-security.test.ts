/**
 * E5 · 같은 두 창·겹친 창·판단 보류·배역별 득점·공개 직전 재접속 (브리프 인수 표 E5)
 *
 * 합격 기준: 미공개 데이터 누출 없음. 투표와 점수가 한 번만 확정. 공개 후 줄 번호로 질문·대답 복원.
 *
 * 서버 수준: RoomManager + 실제 devilsEditAdapter + ':memory:' SQLite + 가짜 시계·수동 스케줄러.
 * 배심원 좌석의 소켓으로 나간 "모든" 메시지(state·receipt·joined·export)를 공개 전까지 모아 누출을 검사한다.
 * 진위는 서버 내부 점검용 manager.snapshot()의 상태로 얻어(클라이언트 경로 아님) 기대 점수를 독립 계산한다.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ServerMessage } from '../../packages/room-core/src/contract';
import { caseOf, issueTruthOf, truthOf } from '../../packages/devils-edit/src/engine/index';
import { answerFor } from '../../packages/devils-edit/src/engine/rules';
import type {
  ExportData,
  GameState,
  GameView,
  JurorJuryView,
  LineInput,
  RevealView,
  Verdict,
} from '../../packages/devils-edit/src/types';
import { T0, expectedBallotScore, okCmd, play, seat, startGame, timeoutRest, toDebate, view } from './helpers/engine';
import { Table, type Seat } from './helpers/room';

/* ───────────── 공방 대본 (판 0, A 선공, 사건 '지갑과 설거지') ─────────────
 *  1 A 질문 wd-q1 · 2 A 질문 wd-q2 (연타) · 3 B 답(→1) · 4 A ‘실망이다’ · 5 B 답(→2) · 6 A 자유
 *  7 B 질문 wd-q7(강제 질문) · 8 A 답(→7) · 9~13 자유. 창 밖 판별용 자유 줄은 모두 유일한 원문. */
const OUT_TEXT = (t: number) => `창밖비밀${t}`;
const SCRIPT: LineInput[][] = [
  [
    { kind: 'question', questionId: 'wd-q1' },
    { kind: 'question', questionId: 'wd-q2' },
  ],
  [{ kind: 'answer' }],
  [{ kind: 'free', text: '실망이다' }],
  [{ kind: 'answer' }],
  [{ kind: 'free', text: OUT_TEXT(4) }],
  [{ kind: 'question', questionId: 'wd-q7' }],
  [{ kind: 'answer' }],
  [{ kind: 'free', text: OUT_TEXT(7) }],
  [{ kind: 'free', text: OUT_TEXT(8) }],
  [{ kind: 'free', text: OUT_TEXT(9) }],
  [{ kind: 'free', text: OUT_TEXT(10) }],
  [{ kind: 'free', text: OUT_TEXT(11) }],
];
/** 줄 번호 → 원문 판별용: 질문 원문 */
const Q_TEXT: Record<number, string> = { 1: '어제 설거지 네가 했어?', 2: '내 지갑에 손댄 것도?', 7: '분리수거 네가 했어?' };
const UNIQUE_BY_SEQ: Record<number, string> = {
  1: Q_TEXT[1]!,
  2: Q_TEXT[2]!,
  4: '실망이다',
  6: OUT_TEXT(4),
  7: Q_TEXT[7]!,
  9: OUT_TEXT(7),
  10: OUT_TEXT(8),
  11: OUT_TEXT(9),
  12: OUT_TEXT(10),
  13: OUT_TEXT(11),
};

function openToDebate(nicks: string[], randomSeed: number): Table {
  const t = Table.open(nicks, randomSeed);
  t.okCmd(t.seats[0]!, 'start', {});
  expect(t.state().round!.caseId).toBe('wallet-dishes');
  t.okCmd(t.roleSeat('A'), 'ready', { ready: true });
  t.okCmd(t.roleSeat('B'), 'ready', { ready: true });
  expect(t.state().round!.stage).toBe('debate');
  return t;
}

function runDebate(t: Table): void {
  for (let turn = 0; turn < 12; turn++) {
    t.advanceTo(t.turnOpen(turn) + 50);
    const sp = t.state().round!.debate!.firstSpeaker === 'A' ? (turn % 2 === 0 ? 'A' : 'B') : turn % 2 === 0 ? 'B' : 'A';
    t.okCmd(t.roleSeat(sp), 'submitTurn', { turnIndex: turn, lines: SCRIPT[turn] });
    t.advanceTo(t.turnClose(turn));
  }
  const s = t.state();
  expect(s.round!.stage).toBe('cut');
  expect(s.round!.debate!.lines.length).toBe(13);
}

function seal(t: Table, a: number, b: number): void {
  t.advanceTo(t.time.now + 1_000);
  t.okCmd(t.roleSeat('A'), 'sealCut', { start: a });
  t.okCmd(t.roleSeat('B'), 'sealCut', { start: b });
  expect(t.state().round!.stage).toBe('jury');
}

/** 메시지 안의 모든 GameView */
function viewsIn(m: ServerMessage): GameView[] {
  const out: GameView[] = [];
  if (m.t === 'state') out.push(m.view as GameView);
  if (m.t === 'joined' && m.result.view) out.push(m.result.view as GameView);
  if (m.t === 'receipt' && m.receipt.view) out.push(m.receipt.view as GameView);
  return out;
}

/** 공개(reveal) 뷰가 처음 실린 메시지 직전까지 */
function beforeReveal(log: ServerMessage[]): ServerMessage[] {
  const i = log.findIndex((m) => viewsIn(m).some((v) => v.round?.stage === 'reveal' || v.phase === 'ended'));
  return i < 0 ? log.slice() : log.slice(0, i);
}

function walk(o: unknown, fn: (rec: Record<string, unknown>) => void): void {
  if (Array.isArray(o)) for (const v of o) walk(v, fn);
  else if (o && typeof o === 'object') {
    fn(o as Record<string, unknown>);
    for (const v of Object.values(o)) walk(v, fn);
  }
}

/**
 * 배심원 소켓 메시지 누출 검사(공개 전).
 * allowedSeqs = 두 창의 줄 번호. 그 밖의 줄 번호·원문, 연결키, 질문 id, 변형 id, 사실 문장·진위, 다른 좌석 키는 없어야 한다.
 */
function assertJurorNoLeak(msgs: ServerMessage[], allowedSeqs: number[], state: GameState, others: Seat[]): void {
  expect(msgs.length).toBeGreaterThan(0);
  const card = caseOf(state);
  const allowed = new Set(allowedSeqs);
  const txt = JSON.stringify(msgs);
  for (const k of ['"answersSeq"', '"questionId"', '"variantId"', '"facts"', '"truth"', '"myQueue"', '"leftCut"', '"ballots"', '"full"']) {
    expect(txt, `키 ${k}`).not.toContain(k);
  }
  for (const v of card.variants) {
    expect(txt).not.toContain(`"${v.id}"`);
    if (v.note) expect(txt).not.toContain(v.note);
  }
  for (const q of card.questions) expect(txt).not.toContain(`"${q.id}"`);
  for (const f of card.facts) {
    expect(txt).not.toContain(f.trueText);
    expect(txt).not.toContain(f.falseText);
    expect(txt).not.toContain(`"${f.id}"`);
  }
  for (const [seq, text] of Object.entries(UNIQUE_BY_SEQ)) {
    if (!allowed.has(Number(seq))) expect(txt, `창 밖 ${seq}번 원문`).not.toContain(text);
  }
  for (const o of others) expect(txt).not.toContain(o.reconnectKey);
  // 줄처럼 생긴 객체: 허용 필드만, 줄 번호는 두 창 안
  let lineObjs = 0;
  walk(msgs, (rec) => {
    if ('seq' in rec || 'speaker' in rec) {
      lineObjs++;
      expect(Object.keys(rec).sort()).toEqual(['kind', 'seq', 'speaker', 'sworn', 'text']);
      expect(allowed.has(rec.seq as number), `창 밖 줄 번호 ${String(rec.seq)}`).toBe(true);
    }
  });
  // 모든 뷰: 비밀 없음, 공방 원문 없음
  for (const m of msgs) {
    for (const v of viewsIn(m)) {
      if (!v.round) continue;
      expect(v.round.myRole).toBe('juror');
      expect(v.round.secret).toBeNull();
      expect(v.round.reveal).toBeNull();
      if (v.round.debate) expect(v.round.debate.kind).toBe('juror');
      if (v.round.cut) expect(v.round.cut.kind).toBe('juror');
      if (v.round.jury) expect(v.round.jury.kind).toBe('juror');
    }
  }
  if (allowedSeqs.length) expect(lineObjs).toBeGreaterThan(0);
}

/** 배역 소켓 메시지 검사(공개 전): 연결키·변형 id·배심표 없음 */
function assertRoleNoLeak(msgs: ServerMessage[], state: GameState): void {
  const txt = JSON.stringify(msgs);
  expect(txt).not.toContain('"answersSeq"');
  expect(txt).not.toContain('"variantId"');
  expect(txt).not.toContain('"ballots"');
  expect(txt).not.toContain('"myBallot"');
  for (const v of caseOf(state).variants) expect(txt).not.toContain(`"${v.id}"`);
}

const windowSeqs = (start: number) => [start, start + 1, start + 2];

/** 진위 조합에 맞는 결정적 난수 시드 찾기 (방을 열고 시작해서 snapshot으로 확인) */
function seedFor(combo: { A: boolean; B: boolean }, nicks: string[]): number {
  for (let sd = 1; sd < 600; sd++) {
    const t = Table.open(nicks, sd);
    t.okCmd(t.seats[0]!, 'start', {});
    const tr = issueTruthOf(t.state());
    t.close();
    if (tr.A === combo.A && tr.B === combo.B) return sd;
  }
  throw new Error('시드를 찾지 못함');
}

let open: Table[] = [];
afterEach(() => {
  for (const t of open) t.close();
  open = [];
});

describe('E5 · 3인 방(배심원 1명): 같은 두 창 + 두 쟁점 모두 보류(유효표)', () => {
  it('같은 창 두 장·겹침 = 3줄 전부, 누출 0, 보류/보류 유효표로 ranked 완주, 점수 0·0·0', () => {
    const t = openToDebate(['민지', '준호', '배심'], 11);
    open.push(t);
    runDebate(t);
    seal(t, 2, 2);
    const [J] = t.jurorSeats();
    expect(t.jurorSeats().length).toBe(1);
    const jv = J!.wire.lastView()!.round!.jury as JurorJuryView;
    expect(jv.cards.map((c) => c.lines.map((l) => l.seq))).toEqual([
      [2, 3, 4],
      [2, 3, 4],
    ]);
    expect(jv.overlapSeqs).toEqual([2, 3, 4]);
    expect(jv.jurorCount).toBe(1);

    // 공개 전 내보내기(배심원·배역): 공개 상황·쟁점·규칙·두 장만
    const exJ = t.exportFor(J!) as ExportData;
    expect(exJ.full).toBeUndefined();
    expect(exJ.cuts.map((c) => c.lines.map((l) => l.seq))).toEqual([
      [2, 3, 4],
      [2, 3, 4],
    ]);
    const exA = t.exportFor(t.roleSeat('A')) as ExportData;
    expect(exA.full).toBeUndefined();
    expect(JSON.stringify(exA)).not.toContain(OUT_TEXT(4));

    const r = t.okCmd(J!, 'submitBallot', { issueA: 'hold', issueB: 'hold', apology: 'hold' });
    expect(r.status).toBe('accepted');
    const s = t.state();
    expect(s.round!.stage).toBe('reveal');
    expect(s.round!.status).toBe('ranked');
    expect(s.round!.reveal!.score).toEqual({ roles: { A: 0, B: 0 }, jurors: { [J!.seatId]: 0 }, validBallots: 1 });
    const rv = J!.wire.lastView()!.round!.reveal!;
    expect(rv.ballots).toEqual([{ seatId: J!.seatId, issueA: 'hold', issueB: 'hold' }]);
    expect(rv.myFirstApology).toBe('hold');
    expect(rv.ranked).toBe(true);

    assertJurorNoLeak(beforeReveal(J!.log), windowSeqs(2), s, [t.roleSeat('A'), t.roleSeat('B')]);
    assertRoleNoLeak(beforeReveal(t.roleSeat('A').log), s);
    assertRoleNoLeak(beforeReveal(t.roleSeat('B').log), s);
    expect(t.logger.errors).toEqual([]);
  });

  it('무응답(표 0)은 보류표와 구분: 45초 + 유예 30초 뒤 미완료(no-ballots), 점수 없음, 합계 반영 없음', () => {
    const t = openToDebate(['민지', '준호', '배심'], 12);
    open.push(t);
    runDebate(t);
    seal(t, 2, 2);
    const j = t.state().round!.jury!;
    t.advanceTo(j.deadline + 1);
    expect(t.state().round!.jury!).toMatchObject({ graceUsed: true, deadline: j.deadline + 30_000 });
    t.advanceTo(j.deadline + 30_000 + 1);
    const s = t.state();
    expect(s.round!.stage).toBe('reveal');
    expect(s.round!).toMatchObject({ status: 'incomplete', incompleteReason: 'no-ballots' });
    expect(s.round!.reveal!.score).toBeNull();
    expect(Object.values(s.totals).every((v) => v === 0)).toBe(true);
    expect(s.history.at(-1)).toMatchObject({ ranked: false, status: 'incomplete', incompleteReason: 'no-ballots' });
  });
});

const COMBOS = [
  { A: true, B: true },
  { A: true, B: false },
  { A: false, B: true },
  { A: false, B: false },
];
const NICKS4 = ['민지', '준호', '배심1', '배심2'];

describe('E5 · 4인 방(배심원 2명): 겹친 창 · 판단 보류 · 배역별 득점 · 공개 직전 재접속 · 1회 확정', () => {
  for (const combo of COMBOS) {
    const tag = `${combo.A ? 'T' : 'F'}${combo.B ? 'T' : 'F'}`;
    it(`쟁점 진위 ${tag}: 끝까지 진행해 누출 0, 투표·점수 1회 확정, 공개 후 질문·대답 복원, 사과표 변경 후 점수 불변`, () => {
      const t = openToDebate(NICKS4, seedFor(combo, NICKS4));
      open.push(t);
      const truth = issueTruthOf(t.state());
      expect(truth).toEqual(combo);
      runDebate(t);
      seal(t, 2, 1); // 민지 2~4, 준호 1~3 → 겹침 2·3
      const [J1, J2] = t.jurorSeats();
      const A = t.roleSeat('A');
      const B = t.roleSeat('B');

      // 배심원 화면: 겹친 두 장
      const jv = J1!.wire.lastView()!.round!.jury as JurorJuryView;
      const leftRole = t.state().round!.jury!.leftCut;
      const starts = { A: 2, B: 1 };
      expect(jv.cards[0].lines.map((l) => l.seq)).toEqual(windowSeqs(starts[leftRole]));
      expect(jv.cards[1].lines.map((l) => l.seq)).toEqual(windowSeqs(starts[leftRole === 'A' ? 'B' : 'A']));
      expect(jv.overlapSeqs).toEqual([2, 3]);
      t.exportFor(J1!); // 공개 전 내보내기도 로그(누출 검사 대상)에 포함

      // 배심원 1: 투표 → 같은 commandId 재전송(duplicate) → 다른 commandId 재투표(already-voted)
      const b1 = { issueA: 'false' as Verdict, issueB: 'true' as Verdict, apology: 'B' as const };
      const v1 = t.cmd(J1!, 'submitBallot', b1, { commandId: `vote-${tag}-J1` });
      expect(v1.status).toBe('accepted');
      const verAfterVote = t.version();
      const dup = t.cmd(J1!, 'submitBallot', b1, { commandId: `vote-${tag}-J1`, expectedVersion: verAfterVote - 1 });
      expect(dup).toMatchObject({ status: 'accepted', duplicate: true, version: v1.version });
      expect(t.version()).toBe(verAfterVote);
      const again = t.cmd(J1!, 'submitBallot', { issueA: 'true', issueB: 'false', apology: 'A' }, { commandId: `vote-${tag}-J1b` });
      expect(again).toMatchObject({ status: 'rejected', code: 'already-voted' });
      expect(t.state().round!.jury!.ballots[J1!.seatId]).toMatchObject(b1);
      // 배역은 투표할 수 없다
      expect(t.cmd(A, 'submitBallot', b1)).toMatchObject({ status: 'rejected', code: 'not-a-juror' });

      // 배심원 2: 공개 직전 끊김 → 마감 경과(유예 +30초 1회) → 재접속: 같은 자리, 배심 뷰, 유예 재시작 없음
      t.disconnect(J2!);
      const jury0 = t.state().round!.jury!;
      t.advanceTo(jury0.deadline + 1);
      const graceDeadline = jury0.deadline + 30_000;
      expect(t.state().round!.jury!).toMatchObject({ graceUsed: true, deadline: graceDeadline });
      t.advanceTo(t.time.now + 10_000);
      const res = t.resume(J2!);
      const rv0 = res.view as GameView;
      expect(res.seatId).toBe(J2!.seatId);
      expect(rv0.round!.stage).toBe('jury');
      const rj = rv0.round!.jury as JurorJuryView;
      expect(rj).toMatchObject({ kind: 'juror', graceUsed: true, deadline: graceDeadline, myBallot: null, submittedCount: 1, jurorCount: 2 });
      expect(rj.cards.map((c) => c.lines.map((l) => l.seq)).sort()).toEqual([windowSeqs(1), windowSeqs(2)].sort());
      expect(rv0.round!.secret).toBeNull();
      expect(t.state().round!.jury!.deadline).toBe(graceDeadline);

      // 배심원 2 투표(쟁점 A 보류) → 즉시 공개
      const b2 = { issueA: 'hold' as Verdict, issueB: (truth.B ? 'true' : 'false') as Verdict, apology: 'both' as const };
      t.okCmd(J2!, 'submitBallot', b2, { commandId: `vote-${tag}-J2` });
      const s = t.state();
      expect(s.round!.stage).toBe('reveal');
      expect(s.round!.status).toBe('ranked');

      // ── 누출 검사: 공개 전까지 배심원 소켓으로 나간 모든 메시지 ──
      assertJurorNoLeak(beforeReveal(J1!.log), windowSeqs(1).concat(4), s, [A, B, J2!]);
      assertJurorNoLeak(beforeReveal(J2!.log), windowSeqs(1).concat(4), s, [A, B, J1!]);
      assertRoleNoLeak(beforeReveal(A.log), s);
      assertRoleNoLeak(beforeReveal(B.log), s);

      // ── 점수: 브리프 규칙을 독립 계산 ──
      const e1 = expectedBallotScore(b1, truth);
      const e2 = expectedBallotScore(b2, truth);
      const expected = {
        roles: { A: (e1.A + e2.A) / 2, B: (e1.B + e2.B) / 2 },
        jurors: { [J1!.seatId]: e1.juror, [J2!.seatId]: e2.juror },
        validBallots: 2,
      };
      expect(s.round!.reveal!.score).toEqual(expected);
      const totalsExpected = {
        [A.seatId]: expected.roles.A,
        [B.seatId]: expected.roles.B,
        [J1!.seatId]: e1.juror,
        [J2!.seatId]: e2.juror,
      };
      expect(s.totals).toEqual(totalsExpected);
      expect(s.history.length).toBe(1);
      expect(s.history[0]).toMatchObject({ ranked: true, status: 'ranked', score: expected });

      // ── 공개 뷰: 모두에게 같은 원문·연결키, 줄 번호로 질문·대답 복원 ──
      const reveal = J2!.wire.lastView()!.round!.reveal as RevealView;
      expect(reveal.truth).toEqual(truth);
      expect(reveal.cuts).toEqual({ A: 2, B: 1 });
      expect(reveal.leftCut).toBe(leftRole);
      expect(reveal.score).toEqual(expected);
      expect(reveal.apologyFirst).toEqual({ A: 0, B: 1, both: 1, hold: 0 });
      const factsTruth = Object.fromEntries(reveal.facts.map((f) => [f.id, f.value]));
      expect(factsTruth).toEqual(truthOf(s));
      const bySeq = new Map(reveal.lines.map((l) => [l.seq, l]));
      const qCards = new Map([...reveal.questions.A, ...reveal.questions.B].map((c) => [c.id, c.text]));
      const pairs = reveal.lines
        .filter((l) => l.kind === 'answer')
        .map((l) => {
          const q = bySeq.get(l.answersSeq!)!;
          expect(q.kind).toBe('question');
          expect(q.speaker).not.toBe(l.speaker);
          expect(qCards.get(q.questionId!)).toBe(q.text);
          // 답은 사실표대로(공개된 사실표로 검증 가능)
          expect(l.text).toBe(answerFor(caseOf(s), truthOf(s), q.questionId!));
          return [l.seq, q.seq, q.text];
        });
      expect(pairs).toEqual([
        [3, 1, Q_TEXT[1]],
        [5, 2, Q_TEXT[2]],
        [8, 7, Q_TEXT[7]],
      ]);
      // 다른 좌석(배역)도 같은 공개 원문을 받는다
      expect((A.wire.lastView()!.round!.reveal as RevealView).lines).toEqual(reveal.lines);

      // ── 공개 후 재전송·재투표·사과표 변경: 점수·합계 불변 ──
      const late = t.cmd(J1!, 'submitBallot', b1, { commandId: `vote-${tag}-J1` });
      expect(late).toMatchObject({ status: 'accepted', duplicate: true, version: v1.version });
      expect(t.cmd(J2!, 'submitBallot', b2)).toMatchObject({ status: 'rejected' });
      t.okCmd(J1!, 'reviseApology', { apology: 'A' });
      t.okCmd(J2!, 'reviseApology', { apology: 'hold' });
      t.okCmd(J2!, 'reviseApology', { apology: 'A' });
      expect(t.cmd(A, 'reviseApology', { apology: 'B' })).toMatchObject({ status: 'rejected', code: 'not-a-juror' });
      const s2 = t.state();
      expect(s2.round!.reveal!.score).toEqual(expected);
      expect(s2.totals).toEqual(totalsExpected);
      expect(s2.history.length).toBe(1);
      const rv2 = J1!.wire.lastView()!.round!.reveal as RevealView;
      expect(rv2.apologyFirst).toEqual({ A: 0, B: 1, both: 1, hold: 0 });
      expect(rv2.apologyRevised).toEqual({ A: 2, B: 0, both: 0, hold: 0 });
      expect(rv2.myRevisedApology).toBe('A');
      expect(rv2.score).toEqual(expected);
      expect(t.logger.errors).toEqual([]);
    });
  }
});

describe('E5 · 서버 재시작(SQLite 복원)을 끼워도 투표·점수는 한 번만 확정', () => {
  it('배심 중 재시작 → 배심원 복귀(배심 뷰) → 투표 → 공개 → 다시 재시작해도 합계·기록 1회', () => {
    const t = openToDebate(['민지', '준호', '배심'], 14);
    open.push(t);
    runDebate(t);
    seal(t, 3, 1);
    const [J] = t.jurorSeats();
    const truth = issueTruthOf(t.state());
    t.restart();
    t.advanceTo(t.time.now + 2_000);
    const res = t.resume(J!);
    const v = res.view as GameView;
    expect(v.round!.stage).toBe('jury');
    expect(v.round!.jury!.kind).toBe('juror');
    expect(v.round!.secret).toBeNull();
    const ballot = { issueA: 'true' as Verdict, issueB: 'true' as Verdict, apology: 'both' as const };
    const r = t.cmd(J!, 'submitBallot', ballot, { commandId: 'restart-vote' });
    expect(r.status).toBe('accepted');
    const e = expectedBallotScore(ballot, truth);
    const A = t.roleSeat('A');
    const B = t.roleSeat('B');
    const want = { [A.seatId]: e.A, [B.seatId]: e.B, [J!.seatId]: e.juror };
    expect(t.state().totals).toEqual(want);
    assertJurorNoLeak(beforeReveal(J!.log), [1, 2, 3, 4, 5], t.state(), [A, B]);

    t.restart();
    t.advanceTo(t.time.now + 60_000);
    t.resume(J!);
    // 재시작 뒤 같은 commandId 재전송 → 저장된 처음 영수증 (SQLite receipts)
    const dup = t.cmd(J!, 'submitBallot', ballot, { commandId: 'restart-vote' });
    expect(dup).toMatchObject({ status: 'accepted', duplicate: true, version: r.version });
    const s = t.state();
    expect(s.totals).toEqual(want);
    expect(s.history.length).toBe(1);
    expect(s.round!.reveal!.score!.validBallots).toBe(1);
    expect(t.logger.errors).toEqual([]);
  });
});

describe('E5 · 누출 검사기 자기 점검', () => {
  it('검사기는 빈 검사가 아니다: 배역 로그·공개 후 로그를 넣으면 실패하고, 배심원 로그는 모든 단계를 담고 있다', () => {
    const t = openToDebate(['민지', '준호', '배심'], 13);
    open.push(t);
    runDebate(t);
    seal(t, 2, 1);
    const [J] = t.jurorSeats();
    t.okCmd(J!, 'submitBallot', { issueA: 'true', issueB: 'false', apology: 'hold' });
    const s = t.state();
    const pre = beforeReveal(J!.log);
    // 배심원 로그는 로비·브리핑·공방·발췌·배심 단계의 뷰를 모두 담는다
    const stages = new Set(pre.flatMap(viewsIn).map((v) => v.round?.stage ?? v.phase));
    expect([...stages].sort()).toEqual(['briefing', 'cut', 'debate', 'jury', 'lobby'].sort());
    expect(pre.some((m) => m.t === 'joined')).toBe(true);
    expect(pre.some((m) => m.t === 'receipt')).toBe(true);
    // 공개 후 메시지에는 연결키가 있다(검사 구간이 공개 직전에서 잘렸는지 확인)
    expect(JSON.stringify(J!.log.slice(pre.length))).toContain('"answersSeq"');
    expect(() => assertJurorNoLeak(J!.log, windowSeqs(1).concat(4), s, [])).toThrow();
    // 배역 로그(원문 전체 보유)를 배심원 검사기에 넣으면 실패
    expect(() => assertJurorNoLeak(beforeReveal(t.roleSeat('A').log), windowSeqs(1).concat(4), s, [])).toThrow();
    // 정상: 배심원 공개 전 로그는 통과
    assertJurorNoLeak(pre, windowSeqs(1).concat(4), s, [t.roleSeat('A'), t.roleSeat('B')]);
  });
});

describe('E5 · 공개 전 배심원 뷰의 파생 정보 (검수 발견)', () => {
  it('[결함] 배심 단계 배심원 뷰가 unrankedReason "no-manual-line"으로 "한 배역의 모든 줄이 자동 확정"임을 공개 전에 알려 준다', () => {
    // A는 판 내내 손으로 내지 않고(모두 자동), B만 한 줄 낸다 → 연습 판
    let s = toDebate(startGame(['민지', '준호', '배심원'], { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v1' } }, 'e5-practice'), T0 + 1_000);
    s = play(s, null); // A 턴0 시간 초과 → 중립 질문 자동
    s = play(s, [{ kind: 'answer' }]); // B 손으로 답
    s = timeoutRest(s);
    const at = s.round!.cut!.startedAt + 100;
    s = okCmd(s, seat(0), 'sealCut', { start: 1 }, at);
    s = okCmd(s, seat(1), 'sealCut', { start: 1 }, at);
    expect(s.round!.stage).toBe('jury');
    const jv = view(s, seat(2));
    // SPEC 5: 배심원에게는 두 장의 줄 번호·화자·선서 여부·종류·원문만, auto는 보내지 않는다.
    // 'no-manual-line'은 "A의 줄은 전부 서버 자동 확정"이라는 가려진 auto 정보를 그대로 드러낸다.
    expect(jv.round!.unrankedReason).not.toBe('no-manual-line');
  });
});

describe('E5 · 공방 중 배심원 소켓의 부수 채널 (검수 발견)', () => {
  /**
   * 두 방은 같은 결정적 시드로 열고, 턴 0에서만 다르다:
   *  X: A가 중립 질문 wd-q3을 손으로 제출 / Y: A가 시간 초과 → 서버가 같은 중립 질문 wd-q3을 자동 확정.
   * 원문·창·표가 모두 같고 다른 것은 SPEC 5가 배심원에게 숨긴 auto(턴별 수동/자동)뿐이다.
   */
  function run(manualTurn0: boolean): { log: ServerMessage[]; lines: string } {
    const t = openToDebate(['민지', '준호', '배심'], 21);
    open.push(t);
    const script: (LineInput[] | null)[] = [
      manualTurn0 ? [{ kind: 'question', questionId: 'wd-q3' }] : null,
      [{ kind: 'answer' }],
      [{ kind: 'free', text: '그래서?' }],
      [{ kind: 'question', questionId: 'wd-q7' }],
      [{ kind: 'answer' }],
      ...Array.from({ length: 7 }, (_, i) => [{ kind: 'free', text: `말 ${i + 5}` } as LineInput]),
    ];
    for (let turn = 0; turn < 12; turn++) {
      t.advanceTo(t.turnOpen(turn) + 50);
      const lines = script[turn];
      if (lines) t.okCmd(t.roleSeat(turn % 2 === 0 ? 'A' : 'B'), 'submitTurn', { turnIndex: turn, lines });
      t.advanceTo(t.turnClose(turn));
    }
    seal(t, 1, 2);
    const [J] = t.jurorSeats();
    const d = t.state().round!.debate!;
    return {
      log: beforeReveal(J!.log),
      lines: JSON.stringify(d.lines.map((l) => [l.seq, l.speaker, l.kind, l.text, l.sworn])),
    };
  }

  it('배역이 손으로 냈는지/시간 초과였는지(auto)와 무관하게 배심원이 받는 메시지 흐름(개수·종류)이 같다 — 공방 중 배심원 메시지는 내용이 바뀔 때만', () => {
    // 검수 발견 D3 수정: room-core가 좌석별로 직전에 보낸 뷰와 같으면(serverNow 제외) 발행하지 않는다.
    const X = run(true);
    const Y = run(false);
    // 전제: 원문(허용 필드)은 완전히 같다 — 다른 것은 숨은 auto뿐
    expect(X.lines).toBe(Y.lines);
    const shape = (log: ServerMessage[]) => log.map((m) => m.t);
    expect(shape(X.log)).toEqual(shape(Y.log));
    // 알려진 잔여 한계(docs/acceptance-report.md E5): 다음에 받는 메시지의 version 증가 폭은 커밋 수를 반영하므로
    // "공방 중 수동 제출 횟수의 총계"는 추정 가능하다(어느 턴·어떤 내용인지는 아님). 좌석별 버전 체계가 필요한 후속 과제.
  });
});

describe('E5 · 브리프 점수 예시 (엔진)', () => {
  it('두 쟁점이 모두 거짓인 변형(wd-v1)에서 배심원이 거짓/참 → 민지 2, 준호 0, 배심원 1. 사과표를 바꿔도 같다', () => {
    let s = toDebate(startGame(['민지', '준호', '배심원'], { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v1' } }, 'e5'), T0 + 1_000);
    expect(issueTruthOf(s)).toEqual({ A: false, B: false });
    expect(caseOf(s).issues.A.text).toBe('민지가 영수증을 버렸다');
    expect(caseOf(s).issues.B.text).toBe('준호가 지갑에 손댔다');
    s = play(s, [{ kind: 'question', questionId: 'wd-q1' }]);
    s = play(s, [{ kind: 'answer' }]);
    s = timeoutRest(s);
    const at = s.round!.cut!.startedAt + 100;
    s = okCmd(s, seat(0), 'sealCut', { start: 1 }, at);
    s = okCmd(s, seat(1), 'sealCut', { start: 2 }, at);
    s = okCmd(s, seat(2), 'submitBallot', { issueA: 'false', issueB: 'true', apology: 'A' }, at + 100);
    expect(s.round!.stage).toBe('reveal');
    const want = { roles: { A: 2, B: 0 }, jurors: { [seat(2)]: 1 }, validBallots: 1 };
    expect(s.round!.reveal!.score).toEqual(want);
    expect(s.totals).toEqual({ [seat(0)]: 2, [seat(1)]: 0, [seat(2)]: 1 });
    for (const ap of ['B', 'both', 'hold'] as const) {
      s = okCmd(s, seat(2), 'reviseApology', { apology: ap }, at + 200);
      expect(s.round!.reveal!.score).toEqual(want);
      expect(s.totals).toEqual({ [seat(0)]: 2, [seat(1)]: 0, [seat(2)]: 1 });
      expect(view(s, seat(2)).round!.reveal!.score).toEqual(want);
    }
  });
});
