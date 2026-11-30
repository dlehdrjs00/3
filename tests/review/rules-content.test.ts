/**
 * 규칙 적합성 검토 — 사건 카드 콘텐츠·변형 균등 추첨(통계 검정)·모순 변형 거부·사과 판정 없음
 * 기준: docs/original-brief.md '첫 1분과 사건 카드' 둘째 문단 / SPEC 1.2
 */
import { describe, expect, it } from 'vitest';
import { CASES, getCase } from '../../packages/devils-edit/src/content/index';
import { validateCase, validateCases } from '../../packages/devils-edit/src/content/validate';
import { chooseVariant } from '../../packages/devils-edit/src/engine/setup';
import type { CaseCard, TruthVariant } from '../../packages/devils-edit/src/types';
import { ok, makeLobby, T0 } from './rules-helpers';

/** 카이제곱 통계량 */
function chiSquare(counts: number[], expected: number): number {
  return counts.reduce((acc, c) => acc + ((c - expected) * (c - expected)) / expected, 0);
}
/** p = 0.001 임계값 (자유도 1~7) */
const CHI_001: Record<number, number> = { 1: 10.83, 2: 13.82, 3: 16.27, 4: 18.47, 5: 20.52, 6: 22.46, 7: 24.32 };

function combo(card: CaseCard, v: TruthVariant): string {
  return `${v.values[card.issues.A.factId] ? 'T' : 'F'}${v.values[card.issues.B.factId] ? 'T' : 'F'}`;
}

describe('사건 카드: 3사건, 고정 질문 8개, 공개 쟁점 2개(A/B 귀속), 검토된 변형 ≥ 4, 4조합 모두', () => {
  it('세 사건의 제목·구성이 브리프와 같고 데이터 검증을 통과한다', () => {
    expect(CASES.map((c) => c.title)).toEqual(['지갑과 설거지', '단체 과제 파일', '합주실 예약']);
    for (const r of validateCases(CASES)) expect(r.errors, r.caseId).toEqual([]);
    for (const c of CASES) {
      expect(c.questions).toHaveLength(8);
      expect(c.questions.filter((q) => q.askedBy === 'A')).toHaveLength(4);
      expect(c.issues.A.role).toBe('A');
      expect(c.issues.B.role).toBe('B');
      expect(c.variants.length).toBeGreaterThanOrEqual(4);
      expect(new Set(c.variants.map((v) => combo(c, v)))).toEqual(new Set(['TT', 'TF', 'FT', 'FF']));
      // 중립 질문은 자기 질문이고 쟁점 사실을 직접 묻지 않는다
      for (const role of ['A', 'B'] as const) {
        const nq = c.questions.find((q) => q.id === c.neutralQuestion[role])!;
        expect(nq.askedBy).toBe(role);
        expect([c.issues.A.factId, c.issues.B.factId]).not.toContain(nq.factId);
      }
    }
  });

  it('누가 사과해야 하는지는 사실표로 정해 두지 않는다 (사실·변형·쟁점 어디에도 사과 판정 없음)', () => {
    for (const c of CASES) {
      const json = JSON.stringify({ facts: c.facts, variants: c.variants.map((v) => v.values), issues: c.issues });
      expect(json).not.toMatch(/사과|apolog|blame|guilt/iu);
    }
  });

  it('데이터 검증은 문장끼리 모순되는(제약 위반) 변형을 거부한다', () => {
    const card = structuredClone(getCase('wallet-dishes'));
    // '장을 보지 않았다' + '정산할 마트 영수증을 직접 버렸다' → 제약 위반
    card.variants.push({ id: 'wd-bad', values: { ...card.variants[0]!.values, receipt_A: true, shopping_A: false } });
    expect(validateCase(card).some((e) => e.includes('wd-bad') && e.includes('제약 위반'))).toBe(true);
  });

  it('지갑과 설거지: ‘집에 있었다’와 ‘편의점에 다녀왔다’가 함께 참인 변형에서 두 문장이 모순되지 않는다', () => {
    // 검수 발견(major) 수정: home_B 참 문장이 '내내 집에'였을 때 store_B 참 문장과 모순이었다 → '대부분 집에'로 고침.
    const card = getCase('wallet-dishes');
    const home = card.facts.find((f) => f.id === 'home_B')!;
    const store = card.facts.find((f) => f.id === 'store_B')!;
    expect(store.trueText).toContain('편의점에 다녀왔다');
    const both = card.variants.filter((v) => v.values.home_B && v.values.store_B).map((v) => v.id);
    if (both.length > 0) expect(home.trueText).not.toMatch(/내내|한 번도|줄곧/);
  });
});

describe('변형 추첨: 쟁점 참/거짓 4조합 균등 (카이제곱, p = 0.001)', () => {
  const SEEDS = 4_000;

  for (const card of CASES) {
    it(`${card.title}: ${SEEDS}개 시드에서 4조합 빈도가 균등`, () => {
      const counts: Record<string, number> = { TT: 0, TF: 0, FT: 0, FF: 0 };
      for (let i = 0; i < SEEDS; i++) counts[combo(card, chooseVariant(card, `seed-${i}`, 0, i % 3))]!++;
      const chi = chiSquare(Object.values(counts), SEEDS / 4);
      expect(chi, JSON.stringify(counts)).toBeLessThan(CHI_001[3]!);
    });

    it(`${card.title}: 같은 조합 안의 변형도 균등`, () => {
      const per: Record<string, Record<string, number>> = {};
      for (const v of card.variants) (per[combo(card, v)] ??= {})[v.id] = 0;
      const n = 8_000;
      for (let i = 0; i < n; i++) {
        const v = chooseVariant(card, `within-${i}`, 1, 0);
        per[combo(card, v)]![v.id]!++;
      }
      for (const [k, m] of Object.entries(per)) {
        const vals = Object.values(m);
        if (vals.length < 2) continue;
        const total = vals.reduce((a, b) => a + b, 0);
        const chi = chiSquare(vals, total / vals.length);
        expect(chi, `${k} ${JSON.stringify(m)}`).toBeLessThan(CHI_001[vals.length - 1]!);
      }
    });
  }

  it('엔진 경로(start)로 뽑은 첫 판 변형도 4조합 균등 — 판 번호·재경기 번호별로 독립', () => {
    const card = getCase('wallet-dishes');
    const counts: Record<string, number> = { TT: 0, TF: 0, FT: 0, FF: 0 };
    const N = 2_000;
    for (let i = 0; i < N; i++) {
      const s = ok(makeLobby(3, { caseOrder: ['wallet-dishes'] }, `eng-${i}`), 's0', 'start', {}, T0 + 10);
      const v = card.variants.find((x) => x.id === s.round!.variantId)!;
      counts[combo(card, v)]!++;
    }
    expect(chiSquare(Object.values(counts), N / 4), JSON.stringify(counts)).toBeLessThan(CHI_001[3]!);
    // 같은 시드라도 판 번호가 다르면 다른 추첨(라벨 분리)
    const diff = Array.from({ length: 200 }, (_, i) => chooseVariant(card, `same-${i}`, 0, 0).id !== chooseVariant(card, `same-${i}`, 0, 1).id);
    expect(diff.filter(Boolean).length).toBeGreaterThan(100);
  });
});
