/**
 * 상태 조회 보조 (엔진 내부 — 소유: 엔진 작업자). 공개 API는 engine/index.ts의 caseOf·truthOf 등.
 */
import { getCase } from '../content/index';
import type { CaseCard, GameState, MyRole, Role, SeatId } from '../types';

export function lookupCase(s: GameState): CaseCard {
  if (!s.round) throw new Error('진행 중인 판이 없어요(round === null).');
  return getCase(s.round.caseId);
}

/** 이번 판 사실표(복사본 — 콘텐츠 상수를 바깥에서 바꾸지 못하게) */
export function lookupTruth(s: GameState): Record<string, boolean> {
  const card = lookupCase(s);
  const v = card.variants.find((x) => x.id === s.round!.variantId);
  if (!v) throw new Error(`사건 ${card.id}에 변형 ${s.round!.variantId}이(가) 없어요.`);
  return { ...v.values };
}

export function lookupIssueTruth(s: GameState): { A: boolean; B: boolean } {
  const card = lookupCase(s);
  const t = lookupTruth(s);
  const a = t[card.issues.A.factId];
  const b = t[card.issues.B.factId];
  if (typeof a !== 'boolean' || typeof b !== 'boolean') throw new Error(`사건 ${card.id}: 쟁점 사실값 누락`);
  return { A: a, B: b };
}

export function lookupRole(s: GameState, seatId: SeatId): MyRole | null {
  const r = s.round;
  if (!r) return null;
  if (r.roles.A === seatId) return 'A';
  if (r.roles.B === seatId) return 'B';
  if (r.jurors.includes(seatId)) return 'juror';
  return null;
}

export function lookupSeatOfRole(s: GameState, role: Role): SeatId {
  if (!s.round) throw new Error('진행 중인 판이 없어요(round === null).');
  return s.round.roles[role];
}
