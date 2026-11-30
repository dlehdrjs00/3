/**
 * 4단계 회귀 테스트(ARCHITECTURE 9.1 S13): 순수 원장이 Object.prototype 키를 잔액으로 보지 않는다.
 * 검토 재현 r10_pure_proto: 'constructor'·'toString'·'__proto__'·'hasOwnProperty' → checkMoves ok:true,
 * applyMoves('constructor')가 잔액 객체를 오염시켰다. 서버 경로는 dict.moving.has로 먼저 걸러 영향이 없었지만,
 * 연습 모드(apps/client/src/practice.ts)·작성기 칩(annotate)이 같은 함수를 쓴다.
 */
import { describe, expect, it } from 'vitest';
import type { Analysis } from '../contracts.ts';
import { annotate, applyMoves, checkMoves, initialBalances, invariantViolations, type Balances } from './pure.ts';

const PROTO_KEYS = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', 'isPrototypeOf'];

describe('S13 pure.ts: 자기 속성만 잔액으로 본다', () => {
  it('Object.prototype 키는 잔액 0(부족)으로 거절, 사전 밖 id도 부족', () => {
    const bal = initialBalances(['사랑']);
    expect(checkMoves(bal, 'A', [{ lexemeId: '사랑', count: 1 }])).toEqual({ ok: true });
    expect(checkMoves(bal, 'A', [{ lexemeId: '사랑', count: 5 }])).toEqual({ ok: false, shortages: [{ lexemeId: '사랑', need: 5, have: 1 }] });
    expect(checkMoves(bal, 'A', [{ lexemeId: '없는말', count: 5 }])).toEqual({ ok: false, shortages: [{ lexemeId: '없는말', need: 5, have: 0 }] });
    for (const id of PROTO_KEYS) {
      expect(checkMoves(bal, 'A', [{ lexemeId: id, count: 1 }]), id).toEqual({ ok: false, shortages: [{ lexemeId: id, need: 1, have: 0 }] });
    }
  });

  it("applyMoves('constructor')는 예외(INSUFFICIENT)이고 잔액 객체를 오염시키지 않는다", () => {
    const bal = initialBalances(['사랑']);
    for (const id of PROTO_KEYS) expect(() => applyMoves(bal, 'A', [{ lexemeId: id, count: 1 }]), id).toThrow('INSUFFICIENT');
    expect(Object.keys(bal.A)).toEqual(['사랑']);
    expect(Object.keys(bal.B)).toEqual(['사랑']);
    expect(invariantViolations(bal, ['사랑'])).toEqual([]);
  });

  it('잔액 객체는 null-prototype: __proto__ 키에 써도 프로토타입이 바뀌지 않는다', () => {
    const bal = initialBalances(['사랑', '__proto__']);
    expect(Object.getPrototypeOf(bal.A)).toBeNull();
    expect(Object.getPrototypeOf(bal.B)).toBeNull();
    expect(Object.keys(bal.A).sort()).toEqual(['__proto__', '사랑']);
    // '__proto__'가 실제 표제어 id여도 다른 키와 똑같이 이동한다
    const next = applyMoves(bal, 'A', [{ lexemeId: '__proto__', count: 1 }]);
    expect(Object.getPrototypeOf(next.A)).toBeNull();
    expect(next.A['__proto__']).toBe(0);
    expect(next.B['__proto__']).toBe(2);
    expect(invariantViolations(next, ['사랑', '__proto__'])).toEqual([]);
    // 원본은 그대로
    expect(bal.A['__proto__']).toBe(1);
  });

  it('invariantViolations: 프로토타입 키는 없는 잔액으로 본다', () => {
    const bal: Balances = initialBalances(['사랑']);
    expect(invariantViolations(bal, ['사랑', 'constructor'])).toEqual(['constructor: A=undefined B=undefined']);
  });

  it("annotate: 주머니에 없는 'constructor' 이동은 '부족'", () => {
    const analysis: Analysis = {
      dictVersion: 'x',
      rulesVersion: 'x',
      input: 'c',
      canonical: 'c',
      notices: [],
      morphs: [{ start: 0, end: 1, surface: 'c', kind: 'move', lexemeId: 'constructor' }],
      errors: [],
      pendingSenses: [],
      invalidChoices: [],
      moves: [{ lexemeId: 'constructor', count: 1 }],
      ok: true,
    };
    expect(annotate(analysis, initialBalances(['사랑']).A)[0].status).toBe('short');
    // 평범한 객체 주머니(클라이언트 뷰의 pockets.mine)에서도 같다
    expect(annotate(analysis, { 사랑: 1 })[0].status).toBe('short');
  });
});
