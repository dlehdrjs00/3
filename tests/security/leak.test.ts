/**
 * [보안] 공개 전 정보 누출 — 실서버(createServerApp, 포트 0) WebSocket으로 한 판을 끝까지 돌리며
 * 좌석마다 "받은 모든 메시지"(joined, state, receipt.view의 stale/duplicate, export)를 훑는다.
 *
 * 4인: p0=A(방장), p1=B, p2=J1, p3=J2 (SPEC 1.1, 판 0)
 * 검사 시점(체크포인트)마다: 배심원·배역이 stale 명령 → 같은 commandId로 다른 명령(중복) → 내보내기 → 끊고 재접속.
 *
 * 핵심 요구: 원문·사실표·답변 연결키는 배심 단계까지 클라이언트로 전송하지 않는다(두 창의 허용 필드만 예외).
 *            타 기기의 숨은 정보를 내려보낸 뒤 화면에서 가리는 방식을 쓰지 않는다.
 *            원본 공개 전에는 내보낼 때에도 공개 상황·쟁점·규칙·두 장만.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { validStarts } from '../../packages/devils-edit/src/engine/rules';
import type { GameState, Line } from '../../packages/devils-edit/src/types';
import {
  caseServerOnlyStrings,
  exportPreRevealViolations,
  getCaseCard,
  jurorPreRevealViolations,
  keyViolations,
  rolePreRevealViolations,
  viewsIn,
  type JurorContext,
} from './helpers/scan';
import { startSecServer, type SecServer } from './helpers/server';
import { Table, newCommandId, type Seat } from './helpers/table';
import type { Msg } from './helpers/ws-client';

interface ExportRecord {
  checkpoint: string;
  stage: string;
  seat: string;
  data: Msg | null;
}

const BALLOT_J1 = { issueA: 'hold', issueB: 'hold', apology: 'A' } as const;
const BALLOT_J2 = { issueA: 'false', issueB: 'true', apology: 'both' } as const;

describe('[보안] 공개 전 누출 — 실서버 4인 한 판 (배심원·배역 메시지 전수 검사)', () => {
  let server: SecServer;
  let table: Table;
  let A: Seat, B: Seat, J1: Seat, J2: Seat;
  const exports: ExportRecord[] = [];
  const checkpoints: string[] = [];
  const staleReceipts: { seat: string; checkpoint: string; first: Msg; dup: Msg }[] = [];
  let finalState: GameState;
  let windowSeqs: number[] = [];
  let sealB = 0;
  let sealA = 0;
  let round1StartIndex: Record<string, number> = {};

  /** 체크포인트 공격: stale → 같은 commandId로 다른 명령 → 내보내기 → 재접속 */
  async function probe(name: string, seats: Seat[]): Promise<void> {
    checkpoints.push(name);
    for (const s of seats) {
      const id = newCommandId();
      const first = await table.cmd(s, 'submitBallot', { issueA: 'hold', issueB: 'hold', apology: 'hold' }, { expectedVersion: 0, commandId: id });
      const dup = await table.cmd(s, 'forfeit', {}, { commandId: id });
      staleReceipts.push({ seat: s.label, checkpoint: name, first, dup });
      const stage = table.state().round?.stage ?? table.state().phase;
      exports.push({ checkpoint: name, stage, seat: s.label, data: await table.exportOf(s) });
      await table.reconnect(s);
    }
  }

  beforeAll(async () => {
    server = await startSecServer();
    table = await Table.open(server, ['가방장', '나둘째', '다셋째', '라넷째']);
    const [p0, p1, p2, p3] = table.seats as [Seat, Seat, Seat, Seat];
    await probe('로비', [p2, p3]);

    await table.startGame();
    A = table.seatOfRole('A');
    B = table.seatOfRole('B');
    J1 = table.seatOfRole('J1');
    J2 = table.seatOfRole('J2');
    expect([A, B, J1, J2]).toEqual([p0, p1, p2, p3]);
    await probe('브리핑', [J1, J2, A, B]);

    await table.readyBoth();
    await table.playTurn(0, ['question', 'question']); // A 연타 질문 2개 → B 대기열 2
    await probe('공방 t0 (B 대기열 2)', [J1, A, B]);
    await table.playTurn(1, ['answer', 'question']); // B: 첫 질문 답 + A에게 질문
    await probe('공방 t1 (양쪽 대기열)', [J1, J2, A, B]);
    await table.playTurn(2, ['answer', 'free']);
    await table.playTurn(3, ['answer']);
    await table.playTurn(4, ['free']);
    await table.playTurn(5, ['free']);
    await table.playTurn(6, ['free', 'free']);
    await table.timeoutTurn(7);
    await table.playTurn(8, ['free']);
    await table.playTurn(9, ['free']);
    await probe('공방 t9', [J1, A]);
    await table.timeoutTurn(10);
    await table.playTurn(11, ['free']);
    await table.finishDebate();
    expect(table.state().round!.stage).toBe('cut');
    await probe('발췌 (미봉인)', [J1, J2, A, B]);

    const lines = table.state().round!.debate!.lines;
    const starts = validStarts(lines);
    sealB = starts[0]!;
    sealA = starts[starts.length - 1]!;
    await table.mustAccept(B, 'sealCut', { start: sealB });
    await probe('발췌 (B만 봉인)', [J1, J2, A]);
    await table.mustAccept(A, 'sealCut', { start: sealA });
    expect(table.state().round!.stage).toBe('jury');
    windowSeqs = [...new Set([sealA, sealA + 1, sealA + 2, sealB, sealB + 1, sealB + 2])];
    await probe('배심 (0표)', [J1, J2, A, B]);

    // 실제 투표 + 같은 commandId 재전송(중복 영수증의 view도 검사 대상)
    const voteId = newCommandId();
    const r1 = await table.cmd(J1, 'submitBallot', BALLOT_J1, { commandId: voteId });
    expect(r1.status).toBe('accepted');
    const r1dup = await table.cmd(J1, 'submitBallot', BALLOT_J2, { commandId: voteId });
    expect(r1dup).toMatchObject({ status: 'accepted', duplicate: true });
    staleReceipts.push({ seat: J1.label, checkpoint: '배심 (J1 투표 중복)', first: r1, dup: r1dup });
    await probe('배심 (J1 투표 후)', [J1, J2, A, B]);

    await table.mustAccept(J2, 'submitBallot', BALLOT_J2);
    expect(table.state().round!.stage).toBe('reveal');
    for (const s of [J1, J2, A, B]) exports.push({ checkpoint: '공개', stage: 'reveal', seat: s.label, data: await table.exportOf(s) });
    finalState = structuredClone(table.state());

    // 다음 판(배역 교대): 판 1 배심원 = p0, p1 — 이 시점 이후 메시지만 따로 검사
    round1StartIndex = Object.fromEntries(table.seats.map((s) => [s.label, s.messages().length]));
    await table.mustAccept(table.host, 'nextRound');
    await table.reconnect(p0);
    await table.reconnect(p1);
    for (const s of [p0, p1]) exports.push({ checkpoint: '판1 브리핑', stage: 'briefing', seat: s.label, data: await table.exportOf(s) });
  }, 60_000);

  afterAll(async () => {
    for (const s of table?.seats ?? []) for (const c of s.clients) await c.close();
    await server?.close();
  });

  /* ───────── 문맥 ───────── */

  function jurorCtx(seat: Seat): JurorContext {
    const card = getCaseCard(finalState.round!.caseId);
    const lines: Line[] = finalState.round!.debate!.lines;
    const win = new Set(windowSeqs);
    const uniqueTexts = (ls: Line[]) => ls.filter((l) => l.kind === 'free' || l.kind === 'question').map((l) => l.text);
    const inWindow = new Set(uniqueTexts(lines.filter((l) => win.has(l.seq))));
    const outCandidates = new Set([...uniqueTexts(lines.filter((l) => !win.has(l.seq))), ...card.questions.map((q) => q.text)]);
    const outOfWindow = [...outCandidates].filter((t) => !inWindow.has(t));
    return {
      seatId: seat.seatId,
      alwaysForbidden: caseServerOnlyStrings(card),
      outOfWindowStrings: outOfWindow,
      inWindowStrings: [...inWindow],
      windowSeqs,
      ownBallot: seat === J1 ? BALLOT_J1 : seat === J2 ? BALLOT_J2 : null,
    };
  }

  const preRound1 = (s: Seat) => s.messages().slice(0, round1StartIndex[s.label]);

  /* ───────── 시나리오 자체 확인(검사가 헛돌지 않게) ───────── */

  it('시나리오: 모든 체크포인트를 거쳤고 창 밖 줄이 있다', () => {
    expect(checkpoints).toHaveLength(9);
    const lines = finalState.round!.debate!.lines;
    expect(lines.length).toBeGreaterThanOrEqual(14);
    expect(lines.some((l) => l.auto)).toBe(true);
    const outside = lines.filter((l) => !windowSeqs.includes(l.seq) && l.kind === 'free');
    expect(outside.length).toBeGreaterThan(0);
    expect(jurorCtx(J1).outOfWindowStrings.length).toBeGreaterThan(5);
    expect(jurorCtx(J1).alwaysForbidden.length).toBeGreaterThan(10);
  });

  it('시나리오: 배심원이 실제로 stale·duplicate 영수증(view 포함)을 받았다', () => {
    const jurorReceipts = staleReceipts.filter((r) => r.seat === J1.label || r.seat === J2.label);
    expect(jurorReceipts.length).toBeGreaterThanOrEqual(10);
    for (const r of jurorReceipts) {
      if (r.checkpoint.includes('중복')) continue;
      expect(r.first).toMatchObject({ status: 'stale', code: 'stale-version' });
      expect(r.first.view).toBeTruthy();
      expect(r.dup).toMatchObject({ status: 'stale', duplicate: true });
      expect(r.dup.view).toBeTruthy();
    }
  });

  /* ───────── 배심원(비배역) ───────── */

  it('배심원 J1: 로비~배심(재접속 직후 포함) 모든 메시지에 연결키·질문 id·변형 id·사실 문장·창 밖 줄·다른 표 없음', () => {
    const v = jurorPreRevealViolations(preRound1(J1), jurorCtx(J1));
    expect(v).toEqual([]);
  });

  it('배심원 J2: 같은 검사 (J1 투표 후에도 J1의 표가 오지 않음)', () => {
    const v = jurorPreRevealViolations(preRound1(J2), jurorCtx(J2));
    expect(v).toEqual([]);
  });

  it('배심원 뷰: 공방 중에는 시계만, 발췌 중에는 봉인 개수만, 배심 중에는 두 창 허용 필드만 (구조 확인)', () => {
    const views = preRound1(J1).flatMap(viewsIn).map((x) => x.view);
    const debate = views.filter((v) => v.round?.stage === 'debate');
    const cut = views.filter((v) => v.round?.stage === 'cut');
    const jury = views.filter((v) => v.round?.stage === 'jury');
    expect(debate.length).toBeGreaterThan(0);
    expect(cut.length).toBeGreaterThan(0);
    expect(jury.length).toBeGreaterThan(0);
    for (const v of debate) expect(Object.keys(v.round.debate).sort()).toEqual(['endsAt', 'kind', 'startedAt', 'turnMs']);
    for (const v of cut) expect(Object.keys(v.round.cut).sort()).toEqual(['deadline', 'graceUsed', 'kind', 'sealedCount']);
    const sealedCounts = new Set(cut.map((v) => v.round.cut.sealedCount));
    expect(sealedCounts.has(1)).toBe(true); // B만 봉인한 시점도 보았다 (개수만)
    for (const v of jury) {
      const seqs = (v.round.jury.cards as Msg[]).flatMap((c) => (c.lines as Msg[]).map((l) => l.seq));
      expect(seqs.every((s) => windowSeqs.includes(s))).toBe(true);
      expect(seqs.length).toBe(6);
    }
  });

  it('양성 대조: 배심원 공개 단계 메시지에는 연결키와 사실 문장이 실제로 들어 있다(검사기가 헛돌지 않음)', () => {
    const msgs = preRound1(J1);
    const reveal = msgs.filter((m) => viewsIn(m).some((x) => x.view.round?.stage === 'reveal'));
    expect(reveal.length).toBeGreaterThan(0);
    const text = JSON.stringify(reveal);
    expect(text).toContain('"answersSeq"');
    const card = getCaseCard(finalState.round!.caseId);
    expect(card.facts.some((f) => text.includes(f.trueText) || text.includes(f.falseText))).toBe(true);
    // 배심 단계에서는 창 안 표식이 보였다
    const ctx = jurorCtx(J1);
    const juryText = JSON.stringify(msgs.filter((m) => viewsIn(m).some((x) => x.view.round?.stage === 'jury')));
    expect(ctx.inWindowStrings.some((s) => juryText.includes(s))).toBe(true);
  });

  it('참고(note): 공방 중 배심원은 내용이 같은 state를 커밋마다 받는다 — 배역의 제출 시각(조기 제출/자동 확정)이 메타데이터로 드러남', () => {
    const debateStates = preRound1(J1).filter((m) => m.t === 'state' && m.view?.round?.stage === 'debate');
    const strip = (v: Msg) => JSON.stringify({ ...v, serverNow: 0, players: (v.players as Msg[]).map((p) => ({ ...p, connected: true })) });
    let same = 0;
    for (let i = 1; i < debateStates.length; i++) if (strip(debateStates[i]!.view) === strip(debateStates[i - 1]!.view)) same++;
    console.info(`[leak] 배심원 공방 state ${debateStates.length}개 중 직전과 내용이 같은 것 ${same}개 (버전만 증가)`);
    // 내용 자체에는 비밀이 없다(위 검사). 여기서는 메타데이터 노출 규모만 기록한다.
    expect(debateStates.length).toBeGreaterThan(0);
  });

  /* ───────── 배역 ───────── */

  it('배역 A: 공개 전 메시지에 B의 대기열 미리보기·발췌 중 B의 봉인 start·배심표·연결키·변형 id 없음', () => {
    const card = getCaseCard(finalState.round!.caseId);
    const v = rolePreRevealViolations(preRound1(A), {
      role: 'A',
      incomingQuestionIds: card.questions.filter((q) => q.askedBy === 'B').map((q) => q.id),
      alwaysForbidden: card.variants.map((x) => `"${x.id}"`),
      ownSeal: sealA,
    });
    expect(v).toEqual([]);
  });

  it('배역 B: 같은 검사 (A의 대기열 미리보기·배심표 없음)', () => {
    const card = getCaseCard(finalState.round!.caseId);
    const v = rolePreRevealViolations(preRound1(B), {
      role: 'B',
      incomingQuestionIds: card.questions.filter((q) => q.askedBy === 'A').map((q) => q.id),
      alwaysForbidden: card.variants.map((x) => `"${x.id}"`),
      ownSeal: sealB,
    });
    expect(v).toEqual([]);
  });

  it('배역 A: B가 먼저 봉인한 뒤 A가 받은 발췌 뷰에는 opponentSealed=true만 있고 B의 시작 줄은 없다', () => {
    const cutViews = preRound1(A)
      .flatMap(viewsIn)
      .map((x) => x.view)
      .filter((v) => v.round?.stage === 'cut');
    const afterB = cutViews.filter((v) => v.round.cut.opponentSealed === true);
    expect(afterB.length).toBeGreaterThan(0);
    for (const v of afterB) {
      expect(v.round.cut.mySeal).toBeNull();
      expect(JSON.stringify(v.round.cut)).not.toMatch(new RegExp(`"(mySeal|start|sealed|cuts)":${sealB}\\b`));
    }
  });

  it('양성 대조: 배역은 공개 전 사실표 문장을 받는다(배역 메시지 검사기가 헛돌지 않음)', () => {
    const card = getCaseCard(finalState.round!.caseId);
    const text = JSON.stringify(preRound1(A).filter((m) => viewsIn(m).some((x) => x.view.round?.stage === 'briefing')));
    expect(card.facts.some((f) => text.includes(f.trueText) || text.includes(f.falseText))).toBe(true);
  });

  /* ───────── 재접속 키 ───────── */

  it('어떤 좌석의 메시지에도 다른 좌석의 재접속 키가 없고, 내 키는 joined에만 있다', () => {
    for (const s of table.seats) {
      const others = table.seats.filter((x) => x !== s).map((x) => x.key);
      expect(keyViolations(s.messages(), { ownKey: s.key, foreignKeys: others })).toEqual([]);
    }
  });

  /* ───────── 내보내기 (SPEC 9) ───────── */

  it('내보내기(공개 전): 배심원·배역 모두 공개 상황·쟁점·규칙·(봉인 후) 두 장 허용 필드만', () => {
    const pre = exports.filter((e) => e.stage !== 'reveal' && e.checkpoint !== '판1 브리핑');
    expect(pre.length).toBeGreaterThanOrEqual(20);
    const ctx = jurorCtx(J1);
    const violations: string[] = [];
    for (const e of pre) {
      if (e.stage === 'lobby') {
        expect(e.data?.cuts ?? []).toEqual([]);
        expect(e.data?.full).toBeUndefined();
        continue;
      }
      expect(e.data).toBeTruthy();
      violations.push(...exportPreRevealViolations(e.data!, ctx, `${e.checkpoint}/${e.seat}`, e.stage === 'jury'));
    }
    expect(violations).toEqual([]);
  });

  it('내보내기(공개 전): 배역이 요청해도 같은 체크포인트의 배심원 내보내기와 완전히 같다', () => {
    const byCp = new Map<string, ExportRecord[]>();
    for (const e of exports) if (e.stage !== 'reveal') byCp.set(e.checkpoint, [...(byCp.get(e.checkpoint) ?? []), e]);
    let compared = 0;
    for (const [cp, list] of byCp) {
      const juror = list.find((e) => e.seat === J1.label);
      if (!juror) continue;
      for (const e of list.filter((x) => x.seat === A.label || x.seat === B.label)) {
        expect(e.data, `${cp}/${e.seat}`).toEqual(juror.data);
        compared++;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(8);
  });

  it('내보내기(배심 단계): 두 장 ㉠/㉡만, 선택자 정보 없이 창 줄만', () => {
    const jury = exports.filter((e) => e.stage === 'jury');
    expect(jury.length).toBeGreaterThan(0);
    for (const e of jury) {
      expect(e.data!.cuts.map((c: Msg) => c.label)).toEqual(['㉠', '㉡']);
      expect(e.data!.full).toBeUndefined();
    }
  });

  it('내보내기(공개 후): full에 원문(연결키 포함)·진위·창·점수가 추가된다', () => {
    const after = exports.filter((e) => e.stage === 'reveal');
    expect(after).toHaveLength(4);
    for (const e of after) {
      expect(e.data!.full).toBeTruthy();
      expect(e.data!.full.lines.length).toBe(finalState.round!.debate!.lines.length);
      expect(e.data!.full.lines.some((l: Msg) => typeof l.answersSeq === 'number')).toBe(true);
      expect(e.data!.full.cuts).toEqual({ A: sealA, B: sealB });
      expect(typeof e.data!.full.truth.A).toBe('boolean');
    }
  });

  /* ───────── 다음 판 ───────── */

  it('판 1(역할 교대): 새 배심원(p0, p1)은 새 사건의 사실표를 받지 않는다(재접속 직후 포함)', () => {
    const [p0, p1] = table.seats as [Seat, Seat];
    const st = table.state();
    expect(st.round!.index).toBe(1);
    expect(st.round!.jurors).toEqual([p0.seatId, p1.seatId]);
    const card = getCaseCard(st.round!.caseId);
    const forbidden = caseServerOnlyStrings(card);
    for (const s of [p0, p1]) {
      const msgs = s.messages().slice(round1StartIndex[s.label]);
      expect(msgs.length).toBeGreaterThan(0);
      const text = JSON.stringify(msgs);
      expect(forbidden.filter((f) => text.includes(f))).toEqual([]);
      for (const { view } of msgs.flatMap(viewsIn)) {
        expect(view.round.myRole).toBe('juror');
        expect(view.round.secret).toBeNull();
      }
      for (const q of card.questions) expect(text).not.toContain(q.text);
    }
    const ex = exports.filter((e) => e.checkpoint === '판1 브리핑');
    for (const e of ex) {
      expect(e.data!.full).toBeUndefined();
      expect(e.data!.cuts).toEqual([]);
    }
  });
});

/** 검사기 자체 점검: 합성 누출 메시지를 넣으면 반드시 잡아낸다 (검사기가 헛돌면 위 시험이 무의미) */
describe('[보안] 누출 검사기 자체 점검', () => {
  const ctx: JurorContext = {
    seatId: 's_j1',
    alwaysForbidden: ['비밀사실문장'],
    outOfWindowStrings: ['창밖표식'],
    inWindowStrings: ['창안표식'],
    windowSeqs: [1, 2, 3],
    ownBallot: { issueA: 'hold', issueB: 'hold', apology: 'A' },
  };
  const juryView = (lines: Msg[], extra: Msg = {}) => ({
    t: 'state',
    version: 9,
    view: {
      phase: 'round',
      round: {
        stage: 'jury',
        myRole: 'juror',
        secret: null,
        reveal: null,
        debate: null,
        cut: null,
        jury: { kind: 'juror', cards: [{ label: '㉠', lines }, { label: '㉡', lines: [] }], overlapSeqs: [], myBallot: null, ...extra },
      },
    },
  });

  it('answersSeq·창 밖 줄·다른 배심원 표·사실 문장·cuts 객체를 각각 잡는다', () => {
    const cases: Msg[] = [
      juryView([{ seq: 1, speaker: 'B', kind: 'answer', text: '응', sworn: true, answersSeq: 1 }]),
      juryView([{ seq: 7, speaker: 'A', kind: 'free', text: 'x', sworn: false }]),
      juryView([], { others: { issueA: 'true', issueB: 'false', apology: 'B' } }),
      juryView([{ seq: 2, speaker: 'A', kind: 'free', text: '비밀사실문장', sworn: false }]),
      juryView([{ seq: 2, speaker: 'A', kind: 'free', text: '창밖표식', sworn: false }]),
      { t: 'export', reqId: 'x', data: { cuts: { A: 3, B: 5 } } },
      { t: 'receipt', receipt: { status: 'stale', view: { phase: 'round', round: { stage: 'debate', myRole: 'juror', secret: { facts: [] } } } } },
      { t: 'state', view: { phase: 'round', round: { stage: 'debate', myRole: 'juror', debate: { kind: 'role', lines: [{ text: '창안표식' }] } } } },
    ];
    for (const m of cases) expect(jurorPreRevealViolations([m], ctx), JSON.stringify(m)).not.toEqual([]);
    // 허용되는 것: 창 안 줄·내 표
    const ok = juryView([{ seq: 1, speaker: 'A', kind: 'free', text: '창안표식', sworn: false }], {
      myBallot: { issueA: 'hold', issueB: 'hold', apology: 'A', at: 1 },
    });
    expect(jurorPreRevealViolations([ok], ctx)).toEqual([]);
  });

  it('배역 검사기: 상대 대기열 항목·발췌 중 남의 봉인 값을 잡는다', () => {
    const rctx = { role: 'A' as const, incomingQuestionIds: ['qb1'], alwaysForbidden: [], ownSeal: 5 };
    const bad1 = { t: 'state', view: { round: { stage: 'debate', myRole: 'A', debate: { myQueue: [{ seq: 1, questionId: 'qa1', answer: '응' }] } } } };
    const bad2 = { t: 'state', view: { round: { stage: 'cut', myRole: 'A', cut: { kind: 'role', mySeal: 9, opponentSealed: true } } } };
    const bad3 = { t: 'state', view: { round: { stage: 'cut', myRole: 'A', cut: { kind: 'role', mySeal: null, opponentSealed: true, opponentStart: 9 } } } };
    for (const m of [bad1, bad2, bad3]) expect(rolePreRevealViolations([m], rctx)).not.toEqual([]);
  });
});
