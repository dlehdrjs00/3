/**
 * 규칙 적합성 검토 — 클라이언트 작성기 사전 검증(apps/client/src/lib/composer.ts)이
 * 서버 판정(applyCommand → evaluateBundle)과 다른 판정을 내리는 경우가 있는지 차등 검사
 * 기준: docs/original-brief.md '공방 규칙' / SPEC 3.3, 8절(ComposerConstraints 기준 턴), 11절
 */
import { describe, expect, it } from 'vitest';
import { evaluateDraft, submitGate, type Draft, type LineDraft } from '../../apps/client/src/lib/composer';
import { TURN_COUNT } from '../../packages/devils-edit/src/config';
import { applyCommand, caseOf, seatOfRole } from '../../packages/devils-edit/src/engine/index';
import { futureTurnsOf, speakerOf } from '../../packages/devils-edit/src/engine/rules';
import { pick, rngFor } from '../../packages/devils-edit/src/rng';
import type { GameState, LineInput, RoleDebateView } from '../../packages/devils-edit/src/types';
import { T0, startGame, tk, toDebate, turnClose, turnOpen, viewOf } from './rules-helpers';

const ANS: LineInput = { kind: 'answer' };
const F = (text: string): LineInput => ({ kind: 'free', text });
const Q = (questionId: string): LineInput => ({ kind: 'question', questionId });

function toLineDraft(l: LineInput): LineDraft {
  if (l.kind === 'answer') return { mode: 'answer', questionId: null, text: '' };
  if (l.kind === 'question') return { mode: 'question', questionId: l.questionId, text: '' };
  return { mode: 'free', questionId: null, text: l.text };
}

function toDraft(b: LineInput[]): Draft {
  const empty: LineDraft = { mode: 'free', questionId: null, text: '' };
  return { burst: b.length === 2, lines: [toLineDraft(b[0]!), b[1] ? toLineDraft(b[1]) : empty] };
}

function candidates(s: GameState, speaker: 'A' | 'B'): LineInput[][] {
  const card = caseOf(s);
  const mine = card.questions.filter((q) => q.askedBy === speaker).map((q) => q.id);
  const theirs = card.questions.find((q) => q.askedBy !== speaker)!.id;
  const singles: LineInput[] = [ANS, ...mine.map(Q), Q(theirs), F('좋아'), F('열여섯글자가넘는아주긴자유줄이에'), F(''), F('줄\n바꿈')];
  const out: LineInput[][] = singles.map((x) => [x]);
  for (const a of singles) for (const b of singles) out.push([a, b]);
  return out;
}

interface Mismatch {
  turn: number;
  bundle: string;
  server: string;
  client: string;
}

/** 한 판을 무작위(합법 묶음 중 선택 또는 미제출)로 진행하며 매 턴 시작 시점에 전 후보 묶음을 차등 비교 */
function diffGame(caseId: string, seed: string, mismatches: Mismatch[]): number {
  let s = toDebate(startGame(3, { caseOrder: [caseId] }, seed), T0 + 1_000);
  const rand = rngFor(seed, 'composer-diff');
  let compared = 0;
  for (let t = 0; t < TURN_COUNT; t++) {
    const d = s.round!.debate!;
    const sp = speakerOf(d.turnIndex, d.firstSpeaker);
    const seat = seatOfRole(s, sp);
    const at = turnOpen(s);
    const v = viewOf(s, seat, at).round!;
    const dv = v.debate as RoleDebateView;
    expect(dv.composer.isMyTurn).toBe(true);
    const accepted: LineInput[][] = [];
    for (const b of candidates(s, sp)) {
      const r = applyCommand(s, seat, 'submitTurn', { turnIndex: d.turnIndex, lines: b }, at);
      const ev = evaluateDraft(toDraft(b), { c: dv.composer, myQuestions: v.secret!.myQuestions, myQueue: dv.myQueue });
      const clientOk = ev.ok && JSON.stringify(ev.inputs) === JSON.stringify(b);
      compared++;
      if (r.ok !== clientOk) {
        mismatches.push({
          turn: d.turnIndex,
          bundle: JSON.stringify(b),
          server: r.ok ? 'accept' : r.code,
          client: clientOk ? 'accept' : `${ev.blockReason ?? 'mode-changed'}`,
        });
      }
      if (r.ok) accepted.push(b);
    }
    const choice = rand() < 0.2 || accepted.length === 0 ? null : pick(rand, accepted);
    if (choice) {
      const r = applyCommand(s, seat, 'submitTurn', { turnIndex: d.turnIndex, lines: choice }, at);
      if (!r.ok) throw new Error('합법 묶음이 거절됨');
      s = r.state;
    }
    s = tk(s, turnClose(s));
  }
  expect(s.round!.stage).toBe('cut');
  return compared;
}

describe('작성기 사전 검증 = 서버 판정 (내 턴, 모든 후보 묶음)', () => {
  it('세 사건 × 여러 시드 무작위 진행: 서버가 받는 묶음은 클라이언트도 허용, 서버가 거절하면 클라이언트도 막는다', () => {
    const mismatches: Mismatch[] = [];
    let compared = 0;
    for (const caseId of ['wallet-dishes', 'group-project', 'band-room']) {
      for (let i = 0; i < 12; i++) compared += diffGame(caseId, `cmp-${caseId}-${i}`, mismatches);
    }
    expect(compared).toBeGreaterThan(10_000);
    expect(mismatches.slice(0, 10)).toEqual([]);
  });
});

describe('제출 버튼 시간 경계 = 서버 턴 창 [시작, 마감)', () => {
  it('공방 시작 전·마감 정각에는 막고, 시작 정각·마감 1ms 전에는 연다', () => {
    const s = toDebate(startGame(3, { caseOrder: ['wallet-dishes'] }), T0 + 1_000);
    const seat = seatOfRole(s, 'A');
    const v = viewOf(s, seat, turnOpen(s)).round!;
    const dv = v.debate as RoleDebateView;
    const ev = evaluateDraft(toDraft([Q('wd-q1')]), { c: dv.composer, myQuestions: v.secret!.myQuestions, myQueue: dv.myQueue });
    expect(ev.ok).toBe(true);
    const gate = (now: number) => submitGate(ev, dv.composer, { now, startedAt: dv.startedAt, turnDeadline: dv.turnDeadline, sending: false }).enabled;
    expect(gate(dv.startedAt - 1)).toBe(false);
    expect(gate(dv.startedAt)).toBe(true);
    expect(gate(dv.turnDeadline - 1)).toBe(true);
    expect(gate(dv.turnDeadline)).toBe(false);
    expect(dv.turnDeadline).toBe(turnClose(s));
  });
});

describe('먼저 제출한 뒤: 그 턴 입력만 잠기고 다음 초안을 미리 작성할 수 있어야 한다', () => {
  it('[결함] 내 턴에 먼저 제출하면 남은 시간 동안 작성기 제약이 "나의 다음 턴" 기준이 아니라 끝난 현재 턴 기준이다', () => {
    let s = toDebate(startGame(3, { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v1' } }), T0 + 1_000);
    const seat = seatOfRole(s, 'A');
    const at = turnOpen(s) + 1_000;
    const r = applyCommand(s, seat, 'submitTurn', { turnIndex: 0, lines: [Q('wd-q1'), Q('wd-q2')] }, at);
    if (!r.ok) throw new Error(r.code);
    s = r.state;
    const dv = viewOf(s, seat, at + 1).round!.debate as RoleDebateView;
    expect(dv.composer.submitted).toBe(true);
    // 이번 턴(0)은 잠겼다. 남은 시간에 쓰는 초안은 나의 다음 턴(2)에 낼 것이므로 그 턴 기준 제약이어야 한다.
    // (클라이언트 Composer.tsx는 이 구간에 작성기 자체를 숨겨 초안을 쓸 수 없게 한다)
    expect(dv.composer.opponentFutureTurns).toBe(futureTurnsOf('B', 2, 'A'));
  });
});
