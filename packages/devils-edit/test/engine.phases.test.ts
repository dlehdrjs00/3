/**
 * 엔진: 발췌·배심·공개·점수·totals·연습·기권·장기 이탈·사과표 변경·종료·재경기
 */
import { describe, expect, it } from 'vitest';
import { CUT_MS, GRACE_MS, JURY_MS, LONG_ABSENCE_MS } from '../src/config';
import { nextWakeAt, seatOfRole, setPresence, tick } from '../src/engine/index';
import { rngFor } from '../src/rng';
import type { Ballot, GameOptions, GameState } from '../src/types';
import {
  T0,
  WD,
  finishDebate,
  makeLobby,
  manualLineFor,
  ok,
  playManualDebate,
  playTurn,
  rejectCode,
  sealBoth,
  started,
  tk,
  toDebate,
  toJury,
  turnClose,
  turnOpen,
} from './helpers/engine-fixtures';

const V = (issueA: Ballot['issueA'], issueB: Ballot['issueB'], apology: Ballot['apology'] = 'hold') => ({ issueA, issueB, apology });
const BOTH_FALSE: GameOptions = { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v2', 1: 'wd-v2', 2: 'wd-v2' } };

function toCut(n = 3, options: GameOptions = WD): GameState {
  return playManualDebate(toDebate(started(n, options), T0 + 1_000));
}

describe('발췌 잠금', () => {
  it('배역만·합법 창만·한 번만, 둘 다 봉인하면 배심 시작', () => {
    const s = toCut();
    const c = s.round!.cut!;
    expect(c.deadline - c.startedAt).toBe(CUT_MS);
    expect(c.sealed).toEqual({ A: null, B: null });
    const at = c.startedAt + 500;
    expect(rejectCode(s, 's2', 'sealCut', { start: 1 }, at)).toBe('not-a-role');
    for (const bad of [0, 11, 12, -3, 1.5]) expect(rejectCode(s, 's0', 'sealCut', { start: bad }, at)).toBe('bad-window');
    expect(rejectCode(s, 's0', 'sealCut', { start: '1' }, at)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'sealCut', {}, at)).toBe('bad-payload');
    const one = ok(s, 's0', 'sealCut', { start: 10 }, at);
    expect(one.round!.cut!.sealed).toEqual({ A: 10, B: null });
    expect(one.round!.stage).toBe('cut');
    expect(rejectCode(one, 's0', 'sealCut', { start: 3 }, at)).toBe('already-sealed');
    // 같은 창 허용
    const both = ok(one, 's1', 'sealCut', { start: 10 }, at + 1);
    expect(both.round!.stage).toBe('jury');
    const j = both.round!.jury!;
    expect(j).toMatchObject({ startedAt: at + 1, deadline: at + 1 + JURY_MS, graceUsed: false, ballots: {} });
    const expectLeft = rngFor(s.seed, `m${s.match}:r0:left`)() < 0.5 ? 'A' : 'B';
    expect(j.leftCut).toBe(expectLeft);
    expect(rejectCode(both, 's0', 'sealCut', { start: 3 }, at + 2)).toBe('wrong-phase');
  });

  it('좌우 섞기는 시드로 결정되고 A·B 모두 나온다', () => {
    const lefts = new Set<string>();
    for (let i = 0; i < 20; i++) lefts.add(toJury(3, WD, `left-${i}`).round!.jury!.leftCut);
    expect(lefts).toEqual(new Set(['A', 'B']));
    expect(toJury(3, WD, 'left-3').round!.jury!.leftCut).toBe(toJury(3, WD, 'left-3').round!.jury!.leftCut);
  });

  it('미봉인 → 유예 30초 1회, 재접속해도 유예 재시작 안 됨, 유예 후에도 미봉인이면 cut-missing', () => {
    let s = toCut();
    const c0 = s.round!.cut!;
    s = ok(s, 's0', 'sealCut', { start: 1 }, c0.startedAt + 100);
    expect(tick(s, c0.deadline - 1)).toBeNull();
    s = tk(s, c0.deadline);
    expect(s.round!.cut!).toMatchObject({ deadline: c0.deadline + GRACE_MS, graceUsed: true });
    // B가 끊겼다가 돌아와도 마감은 그대로
    s = setPresence(s, 's1', false, c0.deadline + 1_000)!;
    s = setPresence(s, 's1', true, c0.deadline + 2_000)!;
    expect(s.round!.cut!).toMatchObject({ deadline: c0.deadline + GRACE_MS, graceUsed: true });
    expect(nextWakeAt(s)).toBe(c0.deadline + GRACE_MS);
    s = tk(s, c0.deadline + GRACE_MS);
    const r = s.round!;
    expect(r.stage).toBe('reveal');
    expect(r.status).toBe('incomplete');
    expect(r.incompleteReason).toBe('cut-missing');
    expect(r.reveal).toEqual({ at: c0.deadline + GRACE_MS, apologyFirst: {}, apologyRevised: {}, score: null });
    expect(s.totals).toEqual({});
    expect(s.history).toEqual([
      { index: 0, caseId: 'wallet-dishes', caseTitle: '지갑과 설거지', roles: { A: 's0', B: 's1' }, status: 'incomplete', incompleteReason: 'cut-missing', score: null, ranked: false, firstSpeaker: 'A' },
    ]);
  });

  it('유예 중에 봉인하면 배심으로, 유예까지 끝난 마감 이후 봉인은 거절(tick 전에도)', () => {
    let s = toCut();
    const c0 = s.round!.cut!;
    // 유예 사용 전이라도 마감+유예 이후면 거절
    expect(rejectCode(s, 's0', 'sealCut', { start: 1 }, c0.deadline + GRACE_MS)).toBe('wrong-phase');
    s = tk(s, c0.deadline);
    expect(s.round!.cut!.graceUsed).toBe(true);
    expect(rejectCode(s, 's0', 'sealCut', { start: 1 }, c0.deadline + GRACE_MS)).toBe('wrong-phase');
    s = ok(s, 's0', 'sealCut', { start: 1 }, c0.deadline + 10);
    s = ok(s, 's1', 'sealCut', { start: 4 }, c0.deadline + 20);
    expect(s.round!.stage).toBe('jury');
    expect(s.round!.jury!.startedAt).toBe(c0.deadline + 20);
  });
});

describe('비밀 배심', () => {
  it('배심원만·형식 엄격·1회만, 모두 제출하면 즉시 공개', () => {
    const s = toJury(4); // 배심원 s2, s3
    const at = s.round!.jury!.startedAt + 100;
    expect(rejectCode(s, 's0', 'submitBallot', V('true', 'false'), at)).toBe('not-a-juror');
    expect(rejectCode(s, 'nobody', 'submitBallot', V('true', 'false'), at)).toBe('not-a-juror');
    expect(rejectCode(s, 's2', 'submitBallot', { issueA: 'true', issueB: 'false' }, at)).toBe('bad-payload');
    expect(rejectCode(s, 's2', 'submitBallot', { issueA: 'yes', issueB: 'false', apology: 'A' }, at)).toBe('bad-payload');
    expect(rejectCode(s, 's2', 'submitBallot', { issueA: 'true', issueB: 'false', apology: 'C' }, at)).toBe('bad-payload');
    expect(rejectCode(s, 's2', 'submitBallot', { ...V('true', 'false'), at: 1 }, at)).toBe('bad-payload');
    const one = ok(s, 's2', 'submitBallot', V('true', 'false', 'A'), at);
    expect(one.round!.jury!.ballots).toEqual({ s2: { issueA: 'true', issueB: 'false', apology: 'A', at } });
    expect(one.round!.stage).toBe('jury');
    expect(rejectCode(one, 's2', 'submitBallot', V('false', 'false'), at + 1)).toBe('already-voted');
    const all = ok(one, 's3', 'submitBallot', V('hold', 'true', 'both'), at + 2);
    expect(all.round!.stage).toBe('reveal');
    expect(all.round!.reveal!.at).toBe(at + 2);
    expect(all.round!.reveal!.apologyFirst).toEqual({ s2: 'A', s3: 'both' });
    expect(all.round!.reveal!.apologyRevised).toEqual({ s2: 'A', s3: 'both' });
    expect(all.round!.status).toBe('ranked');
  });

  it('일부 배심원만 투표: 유예 1회 후 제출된 유효표로 계산', () => {
    let s = toJury(5, BOTH_FALSE); // 배심원 s2,s3,s4
    const j0 = s.round!.jury!;
    s = ok(s, 's3', 'submitBallot', V('false', 'true', 'B'), j0.startedAt + 10);
    s = tk(s, j0.deadline);
    expect(s.round!.jury!).toMatchObject({ deadline: j0.deadline + GRACE_MS, graceUsed: true });
    expect(s.round!.stage).toBe('jury');
    s = setPresence(setPresence(s, 's2', false, j0.deadline + 1)!, 's2', true, j0.deadline + 2)!;
    expect(s.round!.jury!.deadline).toBe(j0.deadline + GRACE_MS);
    s = tk(s, j0.deadline + GRACE_MS);
    const r = s.round!;
    expect(r.stage).toBe('reveal');
    expect(r.status).toBe('ranked');
    expect(r.reveal!.score).toEqual({ roles: { A: 2, B: 0 }, jurors: { s3: 1 }, validBallots: 1 });
    expect(s.totals).toEqual({ s0: 2, s1: 0, s3: 1 });
  });

  it('표가 하나도 없으면 유예 후 no-ballots 미완료', () => {
    let s = toJury(3);
    const j0 = s.round!.jury!;
    s = tk(s, j0.deadline);
    expect(s.round!.jury!.graceUsed).toBe(true);
    s = tk(s, j0.deadline + GRACE_MS);
    expect(s.round!).toMatchObject({ stage: 'reveal', status: 'incomplete', incompleteReason: 'no-ballots' });
    expect(s.round!.reveal!.score).toBeNull();
    expect(s.totals).toEqual({});
    expect(s.history[0]).toMatchObject({ status: 'incomplete', incompleteReason: 'no-ballots', ranked: false, score: null });
  });

  it('유예까지 끝난 배심 마감 이후 투표는 거절(tick 전에도)', () => {
    const s = toJury(3);
    const j0 = s.round!.jury!;
    expect(rejectCode(s, 's2', 'submitBallot', V('true', 'true'), j0.deadline + GRACE_MS)).toBe('wrong-phase');
    expect(ok(s, 's2', 'submitBallot', V('true', 'true'), j0.deadline + 5).round!.stage).toBe('reveal');
  });
});

describe('공개·점수', () => {
  it('두 쟁점 거짓 변형에서 거짓/참 → A 2, B 0, 배심원 1 — 사과표를 바꿔도 같다', () => {
    const base = toJury(3, BOTH_FALSE);
    const at = base.round!.jury!.startedAt + 1;
    for (const apology of ['A', 'B', 'both', 'hold'] as const) {
      const s = ok(base, 's2', 'submitBallot', V('false', 'true', apology), at);
      expect(s.round!.reveal!.score).toEqual({ roles: { A: 2, B: 0 }, jurors: { s2: 1 }, validBallots: 1 });
      expect(s.totals).toEqual({ s0: 2, s1: 0, s2: 1 });
      expect(s.history[0]).toMatchObject({ status: 'ranked', ranked: true, incompleteReason: null, score: { roles: { A: 2, B: 0 } } });
    }
  });

  it('두 쟁점 모두 보류도 유효표(무응답과 구분)', () => {
    const j = toJury(3, BOTH_FALSE);
    const s = ok(j, 's2', 'submitBallot', V('hold', 'hold', 'hold'), j.round!.jury!.startedAt + 1);
    expect(s.round!.status).toBe('ranked');
    expect(s.round!.reveal!.score).toEqual({ roles: { A: 0, B: 0 }, jurors: { s2: 0 }, validBallots: 1 });
    expect(s.totals).toEqual({ s0: 0, s1: 0, s2: 0 });
  });

  it('배역 점수는 유효표 평균, 배심원은 자기 점수', () => {
    let s = toJury(5, BOTH_FALSE);
    const at = s.round!.jury!.startedAt + 1;
    s = ok(s, 's2', 'submitBallot', V('false', 'true'), at); // A2 B0 j1
    s = ok(s, 's3', 'submitBallot', V('true', 'false'), at); // A0 B2 j1
    s = ok(s, 's4', 'submitBallot', V('false', 'false'), at); // A1 B1 j2
    expect(s.round!.reveal!.score).toEqual({ roles: { A: 1, B: 1 }, jurors: { s2: 1, s3: 1, s4: 2 }, validBallots: 3 });
  });

  it('reviseApology: 1차 표를 낸 배심원만, 점수 불변', () => {
    let s = toJury(4, BOTH_FALSE);
    const at = s.round!.jury!.startedAt + 1;
    expect(rejectCode(s, 's2', 'reviseApology', { apology: 'A' }, at)).toBe('wrong-phase');
    s = ok(s, 's2', 'submitBallot', V('false', 'true', 'B'), at);
    s = tk(s, s.round!.jury!.deadline);
    s = tk(s, s.round!.jury!.deadline);
    expect(s.round!.stage).toBe('reveal');
    const score = structuredClone(s.round!.reveal!.score);
    const totals = structuredClone(s.totals);
    expect(rejectCode(s, 's3', 'reviseApology', { apology: 'A' }, at + 1)).toBe('not-voted');
    expect(rejectCode(s, 's0', 'reviseApology', { apology: 'A' }, at + 1)).toBe('not-a-juror');
    expect(rejectCode(s, 's2', 'reviseApology', { apology: 'Z' }, at + 1)).toBe('bad-payload');
    const r = ok(s, 's2', 'reviseApology', { apology: 'both' }, at + 2);
    expect(r.round!.reveal!.apologyFirst).toEqual({ s2: 'B' });
    expect(r.round!.reveal!.apologyRevised).toEqual({ s2: 'both' });
    expect(r.round!.reveal!.score).toEqual(score);
    expect(r.totals).toEqual(totals);
    expect(r.round!.jury!.ballots.s2!.apology).toBe('B');
  });

  it('연습 판(no-manual-line): 점수는 계산하되 totals에 넣지 않는다', () => {
    let s = toDebate(started(3, BOTH_FALSE), T0 + 1_000);
    // B는 한 줄도 직접 내지 않는다
    for (let t = 0; t < 12; t++) {
      const sp = t % 2 === 0 ? 'A' : 'B';
      if (sp === 'A') {
        const d = s.round!.debate!;
        s = playTurn(s, d.queues.A.length > 0 ? [{ kind: 'answer' }] : d.questionsAsked.A === 0 ? [{ kind: 'question', questionId: 'wd-q4' }] : [{ kind: 'free', text: '말' }]);
      } else s = playTurn(s, null);
    }
    expect(s.round!.stage).toBe('cut');
    expect(s.round!.debate!.manualLines.B).toBe(0);
    expect(s.round!.unrankedReason).toBe('no-manual-line');
    s = sealBoth(s, 1, 2, s.round!.cut!.startedAt + 1);
    s = ok(s, 's2', 'submitBallot', V('false', 'true'), s.round!.jury!.startedAt + 1);
    expect(s.round!.status).toBe('practice');
    expect(s.round!.reveal!.score).toEqual({ roles: { A: 2, B: 0 }, jurors: { s2: 1 }, validBallots: 1 });
    expect(s.totals).toEqual({});
    expect(s.history[0]).toMatchObject({ status: 'practice', incompleteReason: 'no-manual-line', ranked: false });
  });

  it('ranked 판만 누적: ranked → 연습 → ranked', () => {
    const j0 = toJury(3, BOTH_FALSE);
    let s = ok(j0, 's2', 'submitBallot', V('false', 'true'), j0.round!.jury!.startedAt + 1); // r0: s0 A=2, s1 B=0, s2 j=1
    expect(s.totals).toEqual({ s0: 2, s1: 0, s2: 1 });
    s = ok(s, 's0', 'nextRound', {}, s.round!.reveal!.at + 1); // r1: A=s2, B=s0, J=s1
    s = finishDebate(toDebate(s, s.round!.briefing.startedAt + 1)); // 모두 자동 → 연습
    expect(s.round!.unrankedReason).toBe('no-manual-line');
    s = sealBoth(s, 1, 1, s.round!.cut!.startedAt + 1);
    s = ok(s, 's1', 'submitBallot', V('true', 'true'), s.round!.jury!.startedAt + 1);
    expect(s.round!.status).toBe('practice');
    expect(s.totals).toEqual({ s0: 2, s1: 0, s2: 1 });
    s = ok(s, 's0', 'nextRound', {}, s.round!.reveal!.at + 1); // r2: A=s1, B=s2, J=s0
    expect(s.round!.roles).toEqual({ A: 's1', B: 's2' });
    s = playManualDebate(toDebate(s, s.round!.briefing.startedAt + 1));
    s = sealBoth(s, 3, 4, s.round!.cut!.startedAt + 1);
    s = ok(s, 's0', 'submitBallot', V('true', 'false'), s.round!.jury!.startedAt + 1); // A(s1)=0, B(s2)=2, j(s0)=1
    expect(s.round!.status).toBe('ranked');
    expect(s.totals).toEqual({ s0: 3, s1: 0, s2: 3 });
    expect(s.history.map((h) => [h.index, h.status, h.ranked])).toEqual([
      [0, 'ranked', true],
      [1, 'practice', false],
      [2, 'ranked', true],
    ]);
  });
});

describe('기권·장기 이탈', () => {
  it('forfeit: 배역이 브리핑·공방·발췌 중에 → 즉시 공개, 미완료, 점수 없음', () => {
    const brief = started(3);
    expect(rejectCode(brief, 's2', 'forfeit', {}, T0 + 200)).toBe('not-a-role');
    expect(rejectCode(brief, 's0', 'forfeit', { why: 'x' }, T0 + 200)).toBe('bad-payload');
    const f1 = ok(brief, 's1', 'forfeit', {}, T0 + 200);
    expect(f1.round!).toMatchObject({ stage: 'reveal', status: 'incomplete', incompleteReason: 'forfeit', forfeitedBy: 'B' });
    expect(f1.round!.reveal).toEqual({ at: T0 + 200, apologyFirst: {}, apologyRevised: {}, score: null });
    expect(f1.history[0]).toMatchObject({ status: 'incomplete', incompleteReason: 'forfeit', ranked: false });

    let deb = toDebate(started(3), T0 + 1_000);
    deb = playTurn(deb, [{ kind: 'question', questionId: 'wd-q1' }]);
    const f2 = ok(deb, 's0', 'forfeit', {}, turnClose(deb) - 1);
    expect(f2.round!).toMatchObject({ stage: 'reveal', incompleteReason: 'forfeit', forfeitedBy: 'A' });
    expect(f2.round!.debate!.lines).toHaveLength(1);
    expect(nextWakeAt(f2)).toBeNull();

    const cut = toCut();
    expect(ok(cut, 's0', 'forfeit', {}, cut.round!.cut!.startedAt + 1).round!.incompleteReason).toBe('forfeit');

    const jury = toJury(3);
    expect(rejectCode(jury, 's0', 'forfeit', {}, jury.round!.jury!.startedAt + 1)).toBe('wrong-phase');
  });

  it('공방 중 배역이 60초 이상 끊기면 absence → 흐름은 계속, 공개 때 미완료', () => {
    let s = toDebate(started(3, BOTH_FALSE), T0 + 1_000);
    const off = s.round!.debate!.startedAt + 20_000;
    s = setPresence(s, 's1', false, off)!;
    expect(nextWakeAt(s)).toBe(s.round!.debate!.startedAt + 15_000); // 턴 0 마감이 이탈 판정보다 이르다
    s = tk(s, off + LONG_ABSENCE_MS - 1);
    expect(s.round!.unrankedReason).toBeNull();
    expect(nextWakeAt(s)).toBe(off + LONG_ABSENCE_MS);
    s = tk(s, off + LONG_ABSENCE_MS);
    expect(s.round!.unrankedReason).toBe('absence');
    expect(s.round!.stage).toBe('debate');
    s = setPresence(s, 's1', true, off + LONG_ABSENCE_MS + 5)!;
    s = finishDebate(s);
    expect(s.round!.unrankedReason).toBe('absence'); // no-manual-line이 덮어쓰지 않는다
    s = sealBoth(s, 1, 2, s.round!.cut!.startedAt + 1);
    s = ok(s, 's2', 'submitBallot', V('false', 'true'), s.round!.jury!.startedAt + 1);
    expect(s.round!).toMatchObject({ status: 'incomplete', incompleteReason: 'absence' });
    expect(s.round!.reveal!.score).not.toBeNull();
    expect(s.totals).toEqual({});
    expect(s.history[0]).toMatchObject({ status: 'incomplete', incompleteReason: 'absence', ranked: false });
  });

  it('60초 전에 돌아오면 이탈 아님, 배심원 이탈은 무관, 판 시작 전 끊김은 브리핑 시작부터 센다', () => {
    let s = toDebate(started(3), T0 + 1_000);
    const t1 = s.round!.debate!.startedAt + 1_000;
    s = setPresence(s, 's0', false, t1)!;
    s = setPresence(s, 's0', true, t1 + LONG_ABSENCE_MS - 1)!;
    s = setPresence(s, 's2', false, t1)!; // 배심원
    s = finishDebate(s);
    expect(s.round!.unrankedReason).toBe('no-manual-line');

    // 로비에서부터 끊긴 두 사람: 접속자가 2명 미만이라 접속 여부 무시하고 s0·s1이 배역, 방장이 끊겨 s2가 시작
    let lobby = makeLobby(3);
    lobby = setPresence(lobby, 's0', false, T0 - 500_000)!;
    lobby = setPresence(lobby, 's1', false, T0 - 400_000)!;
    const br0 = ok(lobby, 's2', 'start', {}, T0 + 10);
    expect(br0.round!.roles).toEqual({ A: 's0', B: 's1' });
    const br = br0.round!.briefing.startedAt;
    expect(nextWakeAt(br0)).toBe(br + LONG_ABSENCE_MS); // 끊긴 시각이 아니라 판(브리핑) 시작부터 60초
    expect(tick(br0, br + LONG_ABSENCE_MS - 1)).toBeNull();
    const marked = tk(br0, br + LONG_ABSENCE_MS);
    expect(marked.round!.unrankedReason).toBe('absence');
    expect(marked.round!.stage).toBe('briefing');
    expect(nextWakeAt(marked)).toBe(marked.round!.briefing.deadline);
  });

  it('공방 끝 무렵 이탈한 배역 → 발췌 중 absence, 미봉인이라 cut-missing으로 닫힘(사유는 cut-missing 유지)', () => {
    let s = toDebate(started(3), T0 + 1_000);
    for (let t = 0; t < 11; t++) s = playTurn(s, manualLineFor(s));
    const off = turnOpen(s, 11);
    s = setPresence(s, 's1', false, off)!; // 턴 11(B) 시작에 끊김
    s = tk(s, turnClose(s));
    const c = s.round!.cut!;
    expect(s.round!.stage).toBe('cut');
    s = ok(s, 's0', 'sealCut', { start: 1 }, c.startedAt + 1);
    s = tk(s, c.deadline); // 유예
    expect(s.round!.unrankedReason).toBeNull();
    s = tk(s, off + LONG_ABSENCE_MS);
    expect(s.round!).toMatchObject({ stage: 'cut', unrankedReason: 'absence' });
    s = tk(s, c.deadline + GRACE_MS);
    expect(s.round!).toMatchObject({ stage: 'reveal', status: 'incomplete', incompleteReason: 'cut-missing', unrankedReason: 'absence' });
    // 발췌 단계에서 처음 끊긴 경우는 60초가 차기 전에 발췌(30+유예 30)가 먼저 닫힌다
    let t = toCut();
    const c2 = t.round!.cut!;
    t = setPresence(t, 's1', false, c2.startedAt + 1)!;
    t = tk(t, c2.deadline + GRACE_MS);
    expect(t.round!).toMatchObject({ stage: 'reveal', incompleteReason: 'cut-missing', unrankedReason: null });
    expect(nextWakeAt(t)).toBeNull();
  });
});

describe('종료·재경기', () => {
  it('3판 진행 후 ended — 마지막 공개 상태 유지, 재경기로 로비', () => {
    let s = started(3, BOTH_FALSE);
    for (let r = 0; r < 3; r++) {
      expect(s.roundIndex).toBe(r);
      s = playManualDebate(toDebate(s, s.round!.briefing.startedAt + 1));
      s = sealBoth(s, 1, 2, s.round!.cut!.startedAt + 1);
      const juror = s.round!.jurors[0]!;
      s = ok(s, juror, 'submitBallot', V('false', 'false'), s.round!.jury!.startedAt + 1);
      expect(s.round!.stage).toBe('reveal');
      if (r < 2) expect(rejectCode(s, 's1', 'nextRound', {}, s.round!.reveal!.at + 1)).toBe('not-host');
      s = ok(s, 's0', 'nextRound', {}, s.round!.reveal!.at + 1);
    }
    expect(s.phase).toBe('ended');
    expect(s.roundIndex).toBe(2);
    expect(s.round!.stage).toBe('reveal');
    expect(s.history).toHaveLength(3);
    expect(Object.values(s.totals).reduce((a, b) => a + b, 0)).toBe(3 * (1 + 1 + 2));
    expect(nextWakeAt(s)).toBeNull();
    expect(tick(s, T0 + 10_000_000)).toBeNull();
    expect(rejectCode(s, 's0', 'nextRound', {}, T0 + 10_000_000)).toBe('wrong-phase');
    expect(rejectCode(s, 's0', 'start', {}, T0 + 10_000_000)).toBe('wrong-phase');
    // 마지막 공개 화면에서도 사과표 변경 가능
    const juror = s.round!.jurors[0]!;
    expect(ok(s, juror, 'reviseApology', { apology: 'A' }, T0 + 10_000_000).round!.reveal!.apologyRevised[juror]).toBe('A');

    expect(rejectCode(s, 's1', 'rematch', {}, T0 + 10_000_001)).toBe('not-host');
    const again = ok(s, 's0', 'rematch', {}, T0 + 10_000_001);
    expect(again).toMatchObject({ phase: 'lobby', roundIndex: -1, round: null, history: [], totals: {}, match: 1 });
    expect(again.players).toEqual(s.players);
    expect(again.settings).toEqual(s.settings);
    expect(rejectCode(again, 's0', 'rematch', {}, T0 + 10_000_002)).toBe('wrong-phase');
    const r0 = ok(again, 's0', 'start', {}, T0 + 10_000_003);
    expect(r0.round!).toMatchObject({ index: 0, firstSpeaker: 'A' });
    expect(r0.round!.briefing.tutorial).toBe(true);
  });

  it('라운드 수 1이면 첫 판 뒤 바로 ended, 방장이 끊기면 누구나 nextRound', () => {
    let s = ok(ok(makeLobby(3), 's0', 'setRounds', { rounds: 1 }, T0), 's0', 'start', {}, T0 + 1);
    s = ok(s, 's0', 'forfeit', {}, T0 + 2);
    s = setPresence(s, 's0', false, T0 + 3)!;
    s = ok(s, 's2', 'nextRound', {}, T0 + 4);
    expect(s.phase).toBe('ended');
    expect(ok(s, 's1', 'rematch', {}, T0 + 5).phase).toBe('lobby');
  });
});
