/**
 * 규칙 적합성 검토 — 독립 판정기(oracle)로 무작위 공방 수백 판의 원문을 다시 읽어 브리프 규칙을 대조한다.
 * 엔진의 불변식 함수(invariants.ts)를 쓰지 않고, 브리프 문장만으로 다시 구현한 검사다.
 * 기준: docs/original-brief.md '공방 규칙' 전 문단
 */
import { describe, expect, it } from 'vitest';
import { BURST_TOKENS, MAX_QUESTIONS, SILENCE_TEXT, TURN_COUNT } from '../../packages/devils-edit/src/config';
import { applyCommand, caseOf, seatOfRole, truthOf } from '../../packages/devils-edit/src/engine/index';
import { pick, rngFor } from '../../packages/devils-edit/src/rng';
import type { GameState, Line, LineInput, Role } from '../../packages/devils-edit/src/types';
import { T0, startGame, tk, toDebate, turnClose, turnOpen } from './rules-helpers';

const other = (r: Role): Role => (r === 'A' ? 'B' : 'A');

/** 브리프만으로 계산: 턴 t 이후(t 제외) role의 발언 턴 수 */
function future(role: Role, t: number, first: Role): number {
  let n = 0;
  for (let k = t + 1; k < TURN_COUNT; k++) if ((k % 2 === 0 ? first : other(first)) === role) n++;
  return n;
}

function randomBundle(rand: () => number, s: GameState, sp: Role): LineInput[] {
  const card = caseOf(s);
  const mine = card.questions.filter((q) => q.askedBy === sp).map((q) => q.id);
  const one = (): LineInput => {
    const k = rand();
    if (k < 0.35) return { kind: 'answer' };
    if (k < 0.75) return { kind: 'question', questionId: pick(rand, mine) };
    return { kind: 'free', text: pick(rand, ['응', '아니', '몰라', '…', '진짜 아니야', '설거지만 했어. 지갑은 아냐']) };
  };
  return rand() < 0.4 ? [one(), one()] : [one()];
}

/** 무작위 공방: 턴마다 최대 4번 시도(거절되면 다른 묶음), 20%는 미제출 */
function randomDebate(caseId: string, seed: string): GameState {
  let s = toDebate(startGame(3, { caseOrder: [caseId] }, seed), T0 + 1_000);
  const rand = rngFor(seed, 'oracle');
  while (s.round!.stage === 'debate') {
    const d = s.round!.debate!;
    const sp: Role = d.turnIndex % 2 === 0 ? d.firstSpeaker : other(d.firstSpeaker);
    if (rand() >= 0.2) {
      for (let k = 0; k < 4; k++) {
        const r = applyCommand(s, seatOfRole(s, sp), 'submitTurn', { turnIndex: d.turnIndex, lines: randomBundle(rand, s, sp) }, turnOpen(s) + 1 + k);
        if (r.ok) {
          s = r.state;
          break;
        }
      }
    }
    s = tk(s, turnClose(s));
  }
  return s;
}

function checkOracle(s: GameState): string[] {
  const errs: string[] = [];
  const d = s.round!.debate!;
  const card = caseOf(s);
  const truth = truthOf(s);
  const first = d.firstSpeaker;
  const queue: Record<Role, Line[]> = { A: [], B: [] };
  const asked: Record<Role, number> = { A: 0, B: 0 };
  const bursts: Record<Role, number> = { A: 0, B: 0 };
  const manual: Record<Role, number> = { A: 0, B: 0 };
  const L = d.lines;
  L.forEach((l, i) => l.seq !== i + 1 && errs.push(`순번 ${i + 1} ≠ ${l.seq}`));
  for (let i = 2; i < L.length; i++) if (L[i]!.speaker === L[i - 1]!.speaker && L[i]!.speaker === L[i - 2]!.speaker) errs.push(`세 줄 독점 ${i - 1}~${i + 1}`);
  if (d.turns.length !== TURN_COUNT) errs.push(`턴 기록 ${d.turns.length}`);

  for (let t = 0; t < TURN_COUNT; t++) {
    const rec = d.turns[t]!;
    const sp: Role = t % 2 === 0 ? first : other(first);
    if (rec.speaker !== sp) errs.push(`턴 ${t} 발언자`);
    const lines = rec.seqs.map((q) => L[q - 1]!);
    if (lines.length < 1 || lines.length > 2) errs.push(`턴 ${t} 줄 수 ${lines.length}`);
    if (lines.some((l) => l.speaker !== sp || l.turn !== t)) errs.push(`턴 ${t} 줄 소속`);
    const pending0 = queue[sp].length;
    const forced = asked[sp] === 0 && pending0 === 0 && future(other(sp), t, first) >= 1;
    if (pending0 > 0 && lines[0]!.kind !== 'answer') errs.push(`턴 ${t}: 밀린 답이 있는데 첫 줄 ${lines[0]!.kind}`);
    if (forced && lines[0]!.kind !== 'question') errs.push(`턴 ${t}: 강제 질문 턴인데 첫 줄 ${lines[0]!.kind}`);
    if (rec.auto) {
      if (lines.length !== 1 || !lines[0]!.auto) errs.push(`턴 ${t}: 자동 확정은 1줄`);
      const l = lines[0]!;
      if (pending0 > 0) {
        if (l.kind !== 'answer') errs.push(`턴 ${t}: 자동 확정은 밀린 답이어야`);
      } else if (forced) {
        if (l.kind !== 'question' || l.questionId !== card.neutralQuestion[sp]) errs.push(`턴 ${t}: 자동 확정은 중립 질문이어야`);
      } else if (l.kind !== 'silence' || l.text !== SILENCE_TEXT || l.sworn) errs.push(`턴 ${t}: 자동 확정은 ‘…’이어야`);
    } else {
      manual[sp] += lines.length;
      if (lines.length === 2) bursts[sp]++;
      if (lines.some((l) => l.auto)) errs.push(`턴 ${t}: 수동 줄에 auto 표시`);
    }
    for (const l of lines) {
      if (l.kind === 'question') {
        const q = card.questions.find((x) => x.id === l.questionId);
        if (!q || q.askedBy !== sp || q.text !== l.text || !l.sworn) errs.push(`줄 ${l.seq}: 질문 형식`);
        asked[sp]++;
        queue[other(sp)].push(l);
        if (queue[other(sp)].length > future(other(sp), t, first)) errs.push(`줄 ${l.seq}: 받는 사람 대기열 ${queue[other(sp)].length} > 미래 턴 ${future(other(sp), t, first)}`);
      } else if (l.kind === 'answer') {
        const q = queue[sp].shift();
        if (!q) {
          errs.push(`줄 ${l.seq}: 답할 질문 없음`);
          continue;
        }
        if (l.answersSeq !== q.seq) errs.push(`줄 ${l.seq}: FIFO 위반(${l.answersSeq} ≠ ${q.seq})`);
        const qd = card.questions.find((x) => x.id === q.questionId)!;
        const want = truth[qd.factId] === qd.yesWhen ? '응' : '아니';
        if (l.text !== want || !l.sworn) errs.push(`줄 ${l.seq}: 선서 답 ${l.text} ≠ 사실표 ${want}`);
      } else if (l.sworn) errs.push(`줄 ${l.seq}: 자유/침묵 줄에 선서 표시`);
    }
  }
  for (const r of ['A', 'B'] as Role[]) {
    if (queue[r].length !== 0) errs.push(`종료 시 ${r} 미답 ${queue[r].length}`);
    if (asked[r] > MAX_QUESTIONS || asked[r] !== d.questionsAsked[r]) errs.push(`${r} 질문 수 ${asked[r]}/${d.questionsAsked[r]}`);
    if (d.tokens[r] !== BURST_TOKENS - bursts[r] || d.tokens[r] < 0) errs.push(`${r} 토큰 ${d.tokens[r]} ≠ ${BURST_TOKENS} - ${bursts[r]}`);
    if (manual[r] !== d.manualLines[r]) errs.push(`${r} 수동 줄 ${manual[r]}/${d.manualLines[r]}`);
  }
  const practice = manual.A === 0 || manual.B === 0;
  if (practice !== (s.round!.unrankedReason === 'no-manual-line')) errs.push(`연습 판 판정 불일치`);
  return errs;
}

describe('독립 판정기: 무작위 공방 360판의 원문이 브리프 규칙을 모두 지킨다', () => {
  for (const caseId of ['wallet-dishes', 'group-project', 'band-room']) {
    it(`${caseId}: 120판`, () => {
      const bad: string[] = [];
      let bursts = 0;
      let autos = 0;
      for (let i = 0; i < 120; i++) {
        const s = randomDebate(caseId, `oracle-${caseId}-${i}`);
        expect(s.round!.stage).toBe('cut');
        const e = checkOracle(s);
        if (e.length) bad.push(`#${i}: ${e.slice(0, 3).join(' / ')}`);
        bursts += s.round!.debate!.turns.filter((t) => t.burst).length;
        autos += s.round!.debate!.turns.filter((t) => t.auto).length;
      }
      expect(bad.slice(0, 5)).toEqual([]);
      // 표본이 실제로 다양한지(연타·자동 확정 모두 발생)
      expect(bursts).toBeGreaterThan(50);
      expect(autos).toBeGreaterThan(50);
    });
  }
});
