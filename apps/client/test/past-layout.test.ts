/**
 * 과거 화면 배치 순서와 회전 안전성 (순수 값 + 소스 검사). [담당: 클라이언트·UX]
 *  - 좁은 배치: 행동이 맨 앞(지도보다 먼저). 넓은 배치: 지도 열이 행동보다 먼저(E2E S5 Shift+Tab 경로).
 *  - 낮고 넓은 배치(높이 ≤480px, LAND-1): 지도 열 먼저는 같고 패널 열 안에서만 행동 → 신호.
 *  - 두 배치는 같은 칸 집합 — 순서만 바뀐다(한 부모 아래 key 형제 → Preact 가 다시 만들지 않는다).
 *  - 되감기 확인 대화는 행동 패널 바깥(PastScreen)에 있다 — 회전으로 패널 DOM 이 옮겨져도 모달이 닫히지 않게.
 * 실제 브라우저 회전 확인은 Playwright 스크립트(보고서 qaRecords)로 했다.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PAST_SLOT_ORDER, SHORT_QUERY, introStartsOpen, pastLayout } from '../src/screens/past/layout.ts';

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
  it('세 배치는 같은 칸 집합(중복 없음) — 회전은 순서만 바꾼다', () => {
    const a = [...PAST_SLOT_ORDER.narrow].sort();
    const b = [...PAST_SLOT_ORDER.wide].sort();
    const c = [...PAST_SLOT_ORDER.wideShort].sort();
    expect(a).toEqual(b);
    expect(c).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
  });
  it('낮고 넓은 배치(LAND-1): 지도 열이 행동보다 먼저인 것은 같고, 패널 열 안에서만 행동 → 신호', () => {
    const w = PAST_SLOT_ORDER.wideShort;
    expect(w.indexOf('field')).toBeLessThan(w.indexOf('actions'));
    expect(w.indexOf('actions')).toBeLessThan(w.indexOf('signals'));
    expect(w.indexOf('signals')).toBeLessThan(w.indexOf('rest'));
    // 넓은 배치와 다른 점은 행동·신호 두 칸의 자리뿐
    const swapped = [...PAST_SLOT_ORDER.wide].map((k) => (k === 'signals' ? 'actions' : k === 'actions' ? 'signals' : k));
    expect([...w]).toEqual(swapped);
  });
  it('배치 고르기: 좁으면 높이와 상관없이 좁은 배치, 넓고 낮으면 wideShort', () => {
    expect(pastLayout(false, false)).toBe('narrow');
    expect(pastLayout(false, true)).toBe('narrow');
    expect(pastLayout(true, false)).toBe('wide');
    expect(pastLayout(true, true)).toBe('wideShort');
    expect(SHORT_QUERY).toBe('(max-height: 480px)');
  });
  it('CSS 격자: 낮고 넓은 배치는 오른쪽 열을 행동 → 신호 → 나머지로 그린다(DOM 순서와 같은 시각 순서)', () => {
    const css = readFileSync(fileURLToPath(new URL('../src/styles/past.css', import.meta.url)), 'utf8');
    expect(css).toMatch(/\.past-grid\.is-wide\.is-short \{[^}]*grid-template-areas:\s*'intro intro'\s*'field actions'\s*'field signals'\s*'field rest';/);
    // CSS order 로 순서를 바꾸지 않는다(초점 순서와 어긋남)
    expect(css).not.toMatch(/\.past-slot[^{]*\{[^}]*\border:/);
  });
});

describe('역할 소개 시작 상태 (LAND-1 — 낮은 화면은 접어서 시작)', () => {
  it('탐색 단계·2인·보통 높이만 펼친다', () => {
    expect(introStartsOpen({ phase: 'explore', practice: false, short: false })).toBe(true);
    expect(introStartsOpen({ phase: 'explore', practice: true, short: false })).toBe(false);
    expect(introStartsOpen({ phase: 'explore', practice: false, short: true })).toBe(false);
    expect(introStartsOpen({ phase: 'trial', practice: false, short: false })).toBe(false);
  });
});

describe('회전 안전성 (소스 검사)', () => {
  const screen = read('screens/PastScreen.tsx');
  const panel = read('screens/past/ActionPanel.tsx');
  it('격자 칸은 한 부모 아래 order.map 으로 그린다(배치마다 다른 부모를 쓰지 않는다)', () => {
    expect(screen).toMatch(/order\.map\(\(k\) => slots\[k\]\)/);
    expect(screen).not.toMatch(/past-col-hand/);
  });
  it('배치 값(narrow·wide·wideShort)으로 칸 순서를 고르고 격자에 is-short 를 붙인다', () => {
    expect(screen).toMatch(/const order = PAST_SLOT_ORDER\[layout\]/);
    expect(screen).toMatch(/is-short/);
  });
  it('각 칸은 고정 key 를 가진다', () => {
    for (const k of PAST_SLOT_ORDER.wide) expect(screen).toContain(`key="${k}"`);
  });
  it('되감기 확인 대화는 행동 패널이 아니라 PastScreen 이 그린다', () => {
    expect(panel).not.toMatch(/ConfirmDialog/);
    expect(screen).toMatch(/<ConfirmDialog[\s\S]*시험을 되감을까/);
  });
});
