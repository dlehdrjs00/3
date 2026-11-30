/**
 * 무작위 진행 드라이버 (엔진 테스트 보조 — 소유: 엔진 작업자)
 * 결정적 난수(rngFor)로 규칙 위반 시도를 섞어 가며 공방을 진행한다. 거절은 상태를 바꾸지 않아야 한다.
 */
import { expect } from 'vitest';
import { TURN_COUNT } from '../../src/config';
import { applyCommand, seatOfRole, tick } from '../../src/engine/index';
import { pick, rngFor } from '../../src/rng';
import type { GameState, LineInput, Role } from '../../src/types';
import { currentSpeaker, manualLineFor, turnClose, turnOpen } from './engine-fixtures';

const QUESTION_IDS = ['wd-q1', 'wd-q2', 'wd-q3', 'wd-q4', 'wd-q5', 'wd-q6', 'wd-q7', 'wd-q8', 'nope'];
const TEXTS = ['아니야', '난 몰라', '진짜야?', '설거지만 했어. 지갑은 아냐', '열여섯글자가넘는아주긴자유줄이에요', '', '  ', '줄\n바꿈', '좋아 👍'];

function randomLine(rand: () => number): LineInput {
  const k = rand();
  if (k < 0.3) return { kind: 'answer' };
  if (k < 0.65) return { kind: 'question', questionId: pick(rand, QUESTION_IDS) };
  return { kind: 'free', text: pick(rand, TEXTS) };
}

export interface RandomStats {
  accepted: number;
  rejected: Record<string, number>;
  autoTurns: number;
  bursts: number;
}

/** 공방 단계의 상태를 받아 12턴을 무작위로 진행해 발췌 단계 상태를 돌려준다 */
export function randomDebate(start: GameState, seed: string, stats: RandomStats): GameState {
  const rand = rngFor(seed, 'random-debate');
  let s = start;
  const tryCmd = (seat: string, payload: unknown, at: number): boolean => {
    const before = JSON.stringify(s);
    const r = applyCommand(s, seat, 'submitTurn', payload, at);
    expect(JSON.stringify(s)).toBe(before);
    if (r.ok) {
      stats.accepted++;
      s = r.state;
      return true;
    }
    stats.rejected[r.code] = (stats.rejected[r.code] ?? 0) + 1;
    return false;
  };
  for (let t = 0; t < TURN_COUNT; t++) {
    const d = s.round!.debate!;
    expect(d.turnIndex).toBe(t);
    const sp: Role = currentSpeaker(s);
    const me = seatOfRole(s, sp);
    const opp = seatOfRole(s, sp === 'A' ? 'B' : 'A');
    const open = turnOpen(s);
    const close = turnClose(s);
    const at = open + Math.floor(rand() * (close - open));
    // 방해 시도: 상대·지난/미래 턴·이른 제출
    if (rand() < 0.2) tryCmd(opp, { turnIndex: t, lines: [{ kind: 'free', text: '끼어들기' }] }, at);
    if (rand() < 0.2) tryCmd(me, { turnIndex: t + (rand() < 0.5 ? 1 : -1), lines: [{ kind: 'answer' }] }, at);
    if (rand() < 0.1) tryCmd(me, { turnIndex: t, lines: [{ kind: 'answer' }] }, open - 1);
    // 본 시도
    if (rand() < 0.75) {
      const n = rand() < 0.45 ? 2 : 1;
      const lines = Array.from({ length: n }, () => randomLine(rand));
      let done = tryCmd(me, { turnIndex: t, lines }, at);
      // 합법 연타(밀린 답/강제 질문/자유 + 자유) — 토큰이 떨어지면 no-token으로 거절된다
      if (!done && rand() < 0.4) done = tryCmd(me, { turnIndex: t, lines: [...manualLineFor(s), { kind: 'free', text: '덧붙임' }] }, at);
      if (!done && rand() < 0.6) done = tryCmd(me, { turnIndex: t, lines: manualLineFor(s) }, at);
      if (done) {
        if (s.round!.debate!.turns[s.round!.debate!.turns.length - 1]!.burst) stats.bursts++;
        // 마감 직전 중복
        tryCmd(me, { turnIndex: t, lines: manualLineFor(s) }, close - 1);
      }
    }
    if (!s.round!.debate!.submitted) stats.autoTurns++;
    const n = tick(s, close);
    expect(n).not.toBeNull();
    s = n!;
  }
  return s;
}
