/**
 * 과거 화면 배치 순서와 회전 안전성 (순수 값 + 소스 검사). [담당: 클라이언트·UX]
 *  - 좁은 배치: 행동이 맨 앞(지도보다 먼저). 넓은 배치: 지도 열이 행동보다 먼저(E2E S5 Shift+Tab 경로).
 *  - 낮고 넓은 배치(높이 ≤480px, LAND-1): 지도 열 먼저는 같고 패널 열 안에서만 행동 → 신호.
 *    5차(결정 7): 장 머리·관문 배너까지 두 열 격자에 넣어 행동 패널이 장 머리와 같은 줄에서 시작한다(첫 행동 버튼이
 *    휴대폰 가로 첫 화면 안). CSS 격자 영역을 열 순서로 읽은 순서 = DOM 순서인지 past.css 를 읽어 확인한다.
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
  it('CSS 는 order 속성으로 순서를 바꾸지 않는다(초점 순서와 어긋남)', () => {
    expect(pastCss).not.toMatch(/(^|[\s;{])order:/m);
  });
});

/** past.css 에서 `선택자 {` 로 시작하는 첫 블록의 grid-template-areas → 줄마다 칸 이름 배열 */
function areasOf(css: string, selector: string): string[][] {
  const i = css.indexOf(`${selector} {`);
  if (i < 0) throw new Error(`past.css 에 ${selector} 블록이 없다`);
  const block = css.slice(i, css.indexOf('}', i));
  const m = block.match(/grid-template-areas:\s*((?:'[^']*'\s*)+);/);
  if (!m) throw new Error(`${selector} 에 grid-template-areas 가 없다`);
  return [...m[1]!.matchAll(/'([^']*)'/g)].map((x) => x[1]!.trim().split(/\s+/));
}
/** 열 순서로 읽기 — 왼쪽 열 위→아래, 그다음 열. 두 열에 걸친 칸은 처음 나온 자리에서 한 번만 */
function columnMajor(rows: string[][]): string[] {
  const seen: string[] = [];
  const cols = rows[0]!.length;
  for (let c = 0; c < cols; c++)
    for (const r of rows) {
      const n = r[c]!;
      if (n !== '.' && !seen.includes(n)) seen.push(n);
    }
  return seen;
}
function blockOf(css: string, selector: string): string {
  const i = css.indexOf(`${selector} {`);
  if (i < 0) throw new Error(`past.css 에 ${selector} 블록이 없다`);
  return css.slice(i, css.indexOf('}', i));
}
const pastCss = readFileSync(fileURLToPath(new URL('../src/styles/past.css', import.meta.url)), 'utf8');
const WS = ".past[data-layout='wideShort']";
const WS_GATE = `${WS}:is([data-phase='gate'], [data-phase='ended'])`;
/** 낮고 넓은 배치에서 main 격자의 DOM 순서: 장 머리 → 관문 배너(관문·끝 단계) → 격자 칸들 */
const WS_DOM = ['head', 'gate', ...PAST_SLOT_ORDER.wideShort];

describe('CSS 격자 — 열 순서로 읽은 시각 순서 = DOM 순서 (5차 결정 7)', () => {
  it('넓은 배치(.past-grid.is-wide): 지도 열 → 신호 → 행동 → 나머지 = PAST_SLOT_ORDER.wide', () => {
    expect(columnMajor(areasOf(pastCss, '.past-grid.is-wide'))).toEqual([...PAST_SLOT_ORDER.wide]);
  });
  it('낮고 넓은 배치: 왼쪽 열 머리 → 관문 → 소개 → 지도, 오른쪽 열 행동 → 신호 → 나머지 — 행동은 장 머리와 같은 첫 줄', () => {
    const rows = areasOf(pastCss, WS);
    expect(rows).toEqual([
      ['head', 'actions'],
      ['gate', 'actions'],
      ['intro', 'actions'],
      ['field', 'actions'],
      ['field', 'signals'],
      ['field', 'rest'],
    ]);
    expect(columnMajor(rows)).toEqual(WS_DOM);
  });
  it('관문·끝 단계: 머리·관문 배너·소개는 두 열에 걸친다(배너 안 다음 장 단추가 내려가지 않게) — 순서는 같다', () => {
    const rows = areasOf(pastCss, WS_GATE);
    expect(rows.slice(0, 3)).toEqual([
      ['head', 'head'],
      ['gate', 'gate'],
      ['intro', 'intro'],
    ]);
    expect(columnMajor(rows)).toEqual(WS_DOM);
  });
  it('main 이 격자, .past-grid 는 상자 없음(display: contents) — 칸 DOM 은 그대로', () => {
    const main = blockOf(pastCss, WS);
    expect(main).toMatch(/display: grid;/);
    // 왼쪽 위 세 줄(머리·관문·소개)은 제 높이만 — 행동 칸이 넘치는 높이는 넷째 줄(auto)이 받아 머리·소개 사이에 빈틈이 없다
    expect(main).toMatch(/grid-template-rows: minmax\(min-content, 0px\) minmax\(min-content, 0px\) minmax\(min-content, 0px\) auto auto 1fr;/);
    // 빈 관문 줄에 간격이 두 번 들어가지 않게 줄 간격 0(항목 위 여백으로 띄움)
    expect(main).toMatch(/row-gap: 0;/);
    expect(blockOf(pastCss, `${WS} > .past-grid`)).toMatch(/display: contents;/);
    expect(blockOf(pastCss, `${WS} > .past-head`)).toMatch(/grid-area: head;/);
    expect(blockOf(pastCss, `${WS} > .past-gate`)).toMatch(/grid-area: gate;/);
    for (const k of PAST_SLOT_ORDER.wideShort) expect(blockOf(pastCss, `${WS} > .past-grid > .past-slot-${k}`)).toMatch(new RegExp(`grid-area: ${k};`));
  });
  it('낮은 화면 머리 줄이기 규칙은 past.css 에 있다 — 개발 하네스(tutorial.css 를 읽지 않음)도 App 과 같은 모양', () => {
    const tut = readFileSync(fileURLToPath(new URL('../src/styles/tutorial.css', import.meta.url)), 'utf8');
    const base = readFileSync(fileURLToPath(new URL('../src/styles/base.css', import.meta.url)), 'utf8');
    const harness = read('dev/past/harness.tsx');
    const short = pastCss.slice(pastCss.indexOf('@media (max-height: 480px) {'));
    expect(short).toMatch(/^@media \(max-height: 480px\) \{\s*\.past \{[^}]*padding-top: 8px;[^}]*\}\s*\.past-head \{/);
    expect(short).toMatch(/\.past-head-main \{[^}]*display: flex;/);
    expect(tut).not.toMatch(/\.past(-head|-title|-kicker|-place|-banner)?\s*[,{]/);
    expect(base).toMatch(/@media \(max-height: 480px\) \{\s*\.topbar \{\s*position: static;\s*padding-top: 4px;\s*padding-bottom: 4px;/);
    expect(harness).toMatch(/import '\.\.\/\.\.\/styles\/past\.css';/);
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
  it('main 에 data-layout 을 붙이고, 장 머리·관문 배너는 격자 앞의 main 직계 형제(낮고 넓은 배치에서 main 격자의 항목)', () => {
    expect(screen).toMatch(/<main class="theme-past past" data-phase=\{ch\.phase\} data-layout=\{layout\}/);
    const iHead = screen.indexOf('<header class="past-head">');
    const iGate = screen.indexOf('<GateBanner ');
    const iGrid = screen.indexOf('<div class={`past-grid');
    expect(iHead).toBeGreaterThan(0);
    expect(iHead).toBeLessThan(iGate);
    expect(iGate).toBeLessThan(iGrid);
    // 관문 배너는 관문·끝 단계에만 그린다 — CSS 의 data-phase 갈래(gate·ended)와 같은 조건
    const gate = read('screens/past/HistoryPanels.tsx');
    expect(gate).toMatch(/if \(phase !== 'gate' && phase !== 'ended'\) return null;/);
  });
  it('각 칸은 고정 key 를 가진다', () => {
    for (const k of PAST_SLOT_ORDER.wide) expect(screen).toContain(`key="${k}"`);
  });
  it('되감기 확인 대화는 행동 패널이 아니라 PastScreen 이 그린다', () => {
    expect(panel).not.toMatch(/ConfirmDialog/);
    expect(screen).toMatch(/<ConfirmDialog[\s\S]*시험을 되감을까/);
  });
});
