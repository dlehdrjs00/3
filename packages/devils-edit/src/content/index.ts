/**
 * 사건 카드 모음 (서버 전용 — 클라이언트 번들에 포함 금지: 사실표가 들어 있다)
 * 소유: 콘텐츠 작업자. wallet-dishes.ts는 통합 책임자 고정.
 */
import type { CaseCard } from '../types';
import { walletDishes } from './wallet-dishes';

/** 기본 사건 순서: 지갑과 설거지 → 단체 과제 파일 → 합주실 예약 */
export const DEFAULT_CASE_ORDER: string[] = ['wallet-dishes', 'group-project', 'band-room'];

// TODO(콘텐츠 작업자): group-project.ts, band-room.ts 추가 후 여기에 등록
export const CASES: CaseCard[] = [walletDishes];

export function getCase(id: string): CaseCard {
  const c = CASES.find((x) => x.id === id);
  if (!c) throw new Error(`unknown case: ${id}`);
  return c;
}

export function hasCase(id: string): boolean {
  return CASES.some((x) => x.id === id);
}
