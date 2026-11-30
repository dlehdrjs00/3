/**
 * 공방 불변식 검사 (버그 탐지용 — 소유: 엔진 작업자)
 *
 * 엔진은 묶음 커밋(수동·자동) 직후마다 이 함수를 부른다. 위반이면 throw 한다.
 * 정상 규칙(rules.evaluateBundle/evaluateAuto)으로는 절대 위반될 수 없으므로, throw는 곧 엔진 버그다.
 * 시뮬레이션·테스트도 아무 시점의 DebateState에 그대로 쓸 수 있다.
 */
import { BURST_TOKENS, MAX_QUESTIONS, TURN_COUNT } from '../config';
import type { DebateState, Role } from '../types';
import { futureTurnsOf, other } from './rules';

const ROLES: readonly Role[] = ['A', 'B'];

export class InvariantError extends Error {
  constructor(message: string) {
    super(`[엔진 불변식 위반] ${message}`);
    this.name = 'InvariantError';
  }
}

/** 위반 목록 (빈 배열이면 정상) */
export function debateInvariantViolations(d: DebateState, turnCount = TURN_COUNT): string[] {
  const out: string[] = [];

  // 1) seq 1..n 연속
  d.lines.forEach((l, i) => {
    if (l.seq !== i + 1) out.push(`줄 번호 불연속: ${i + 1}번째 줄의 seq=${l.seq}`);
  });

  // 2) 어느 연속 세 줄도 한 화자가 독점하지 않음
  for (let i = 2; i < d.lines.length; i++) {
    const a = d.lines[i - 2]!.speaker;
    if (a === d.lines[i - 1]!.speaker && a === d.lines[i]!.speaker) {
      out.push(`연속 3줄 독점: seq ${i - 1}~${i + 1} 모두 ${a}`);
    }
  }

  // 3) 토큰 0~3, 질문 0~5
  for (const r of ROLES) {
    const t = d.tokens[r];
    if (!Number.isInteger(t) || t < 0 || t > BURST_TOKENS) out.push(`토큰 범위 밖: ${r}=${t}`);
    const q = d.questionsAsked[r];
    if (!Number.isInteger(q) || q < 0 || q > MAX_QUESTIONS) out.push(`질문 수 범위 밖: ${r}=${q}`);
  }

  // 4) 각 배역 대기열 길이 ≤ 그 배역의 남은 미래 턴 수
  //    기준 턴 = 마지막으로 커밋된 턴 (제출됐으면 현재 턴, 아니면 직전 턴). 공방 종료 후에는 11 → 미래 턴 0 → 미답 0.
  const lastCommitted = Math.min(d.submitted ? d.turnIndex : d.turnIndex - 1, turnCount - 1);
  for (const r of ROLES) {
    const cap = lastCommitted < 0 ? 0 : futureTurnsOf(r, lastCommitted, d.firstSpeaker, turnCount);
    if (d.queues[r].length > cap) out.push(`대기열 초과: ${r} 대기열 ${d.queues[r].length} > 남은 미래 턴 ${cap}`);
  }

  // 5) 대기열 항목은 상대가 낸 질문 줄이며 아직 답이 없다 (FIFO = seq 오름차순)
  const answered = new Set<number>();
  for (const l of d.lines) {
    if (l.kind !== 'answer') continue;
    const q = l.answersSeq !== undefined ? d.lines[l.answersSeq - 1] : undefined;
    if (!q || q.kind !== 'question' || q.speaker !== other(l.speaker) || q.seq >= l.seq) {
      out.push(`답변 연결 오류: seq ${l.seq} → ${String(l.answersSeq)}`);
    } else if (answered.has(q.seq)) {
      out.push(`같은 질문에 두 번 답함: seq ${q.seq}`);
    } else {
      answered.add(q.seq);
    }
  }
  for (const r of ROLES) {
    let prev = 0;
    for (const it of d.queues[r]) {
      const q = d.lines[it.seq - 1];
      if (!q || q.kind !== 'question' || q.speaker !== other(r) || q.questionId !== it.questionId) {
        out.push(`대기열 항목 오류: ${r} ← seq ${it.seq}`);
      } else if (answered.has(it.seq)) {
        out.push(`이미 답한 질문이 대기열에 있음: ${r} ← seq ${it.seq}`);
      }
      if (it.seq <= prev) out.push(`대기열 순서 오류(FIFO 아님): ${r}`);
      prev = it.seq;
    }
  }
  // 질문 수 = 실제 질문 줄 수
  for (const r of ROLES) {
    const n = d.lines.filter((l) => l.kind === 'question' && l.speaker === r).length;
    if (n !== d.questionsAsked[r]) out.push(`질문 수 불일치: ${r} 기록 ${d.questionsAsked[r]} ≠ 질문 줄 ${n}`);
  }
  return out;
}

export function assertDebateInvariants(d: DebateState, turnCount = TURN_COUNT): void {
  const v = debateInvariantViolations(d, turnCount);
  if (v.length > 0) throw new InvariantError(v.join(' / '));
}
