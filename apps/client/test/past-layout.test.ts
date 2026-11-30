/**
 * 과거 화면 배치 순서와 회전 안전성 (순수 값 + 소스 검사). [담당: 클라이언트·UX]
 *  - 좁은 배치: 행동이 맨 앞(지도보다 먼저). 넓은 배치: 지도 열이 행동보다 먼저(E2E S5 Shift+Tab 경로).
 *  - 두 배치는 같은 칸 집합 — 순서만 바뀐다(한 부모 아래 key 형제 → Preact 가 다시 만들지 않는다).
 *  - 되감기 확인 대화는 행동 패널 바깥(PastScreen)에 있다 — 회전으로 패널 DOM 이 옮겨져도 모달이 닫히지 않게.
 * 실제 브라우저 회전 확인은 Playwright 스크립트(보고서 qaRecords)로 했다.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PAST_SLOT_ORDER } from '../src/screens/past/layout.ts';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), 'utf8');

describe('과거 화면 칸 순서', () => {
  it('좁은 배치: 행동이 맨 앞, 지도는 그 뒤', () => {
    const n = PAST_SLOT_ORDER.narrow;
    expect(n[0]).toBe('actions');
    expect(n.indexOf('actions')).toBeLessThan(n.indexOf('field'));
    expect(n.indexOf('field')).toBeLessThan(n.indexOf('rest'));
  });
  it('넓은 배치: 지도 열(field)이 행동보다 먼저 — 넓은 화면의 기존 탭 순서 유지', () => {
    const w = PAST_SLOT_ORDER.wide;
    expect(w.indexOf('field')).toBeLessThan(w.indexOf('signals'));
    expect(w.indexOf('signals')).toBeLessThan(w.indexOf('actions'));
  });
  it('두 배치는 같은 칸 집합(중복 없음) — 회전은 순서만 바꾼다', () => {
    const a = [...PAST_SLOT_ORDER.narrow].sort();
    const b = [...PAST_SLOT_ORDER.wide].sort();
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
  });
});

describe('회전 안전성 (소스 검사)', () => {
  const screen = read('screens/PastScreen.tsx');
  const panel = read('screens/past/ActionPanel.tsx');
  it('격자 칸은 한 부모 아래 order.map 으로 그린다(배치마다 다른 부모를 쓰지 않는다)', () => {
    expect(screen).toMatch(/order\.map\(\(k\) => slots\[k\]\)/);
    expect(screen).not.toMatch(/past-col-hand/);
  });
  it('각 칸은 고정 key 를 가진다', () => {
    for (const k of PAST_SLOT_ORDER.wide) expect(screen).toContain(`key="${k}"`);
  });
  it('되감기 확인 대화는 행동 패널이 아니라 PastScreen 이 그린다', () => {
    expect(panel).not.toMatch(/ConfirmDialog/);
    expect(screen).toMatch(/<ConfirmDialog[\s\S]*시험을 되감을까/);
  });
});
