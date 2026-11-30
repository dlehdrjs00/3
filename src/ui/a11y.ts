/**
 * 키보드 접근성 도우미(5단계): 타임라인 로빙 tabindex 이동, 겹침 창(role=dialog) Tab 가두기, 다시 그린 DOM 의 초점 되살리기.
 * 계산은 순수 함수로 두어 단위 테스트(ux.test.ts)가 화면 없이 확인한다.
 */

/** 타임라인 격자(0 줄 = 박 머리 칸, 1..rows-1 = 배우 줄)에서 키 하나로 옮겨 갈 칸. 해당 없는 키는 null. */
export function gridMove(key: string, row: number, beat: number, rows: number, total: number): { row: number; beat: number } | null {
  let r = row;
  let b = beat;
  switch (key) {
    case 'ArrowLeft':
      b -= 1;
      break;
    case 'ArrowRight':
      b += 1;
      break;
    case 'ArrowUp':
      r -= 1;
      break;
    case 'ArrowDown':
      r += 1;
      break;
    case 'Home':
      b = 1;
      break;
    case 'End':
      b = total;
      break;
    case 'PageUp':
      b -= 10;
      break;
    case 'PageDown':
      b += 10;
      break;
    default:
      return null;
  }
  return { row: Math.max(0, Math.min(rows - 1, r)), beat: Math.max(1, Math.min(total, b)) };
}

/**
 * Tab 가두기: 창 안 초점 가능한 요소 n 개 중 지금 i 번(창 밖이면 -1)에서 Tab(shift=false)/Shift+Tab 을 눌렀을 때
 * 브라우저 기본 이동을 막고 옮길 곳. null = 기본 이동을 그대로 둠(창 안에서 다음 요소로 가는 경우).
 */
export function trapTarget(n: number, i: number, shift: boolean): number | null {
  if (n <= 0) return -1; // 초점 가능한 것이 없으면 창 자체(호출 측이 처리)
  if (i < 0) return shift ? n - 1 : 0;
  if (shift && i === 0) return n - 1;
  if (!shift && i === n - 1) return 0;
  return null;
}

/** 창·패널 안에서 Tab 으로 갈 수 있는 요소(보이는 것만) */
export const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function focusables(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    if (el.closest('[hidden]')) return false;
    return el.getClientRects().length > 0;
  });
}

/** 진행 조작 버튼(되감기·한 박·재생)의 비활성 상태 — renderControls 와 초점 되살리기가 같은 규칙을 쓴다 */
export interface ControlState {
  cursor: number;
  total: number;
  playing: boolean;
  loading: boolean;
}

export function controlDisabled(s: ControlState): { rewind: boolean; step: boolean; play: boolean } {
  return {
    rewind: s.cursor <= 0 || s.loading,
    step: s.cursor >= s.total || s.playing || s.loading,
    play: (s.cursor >= s.total && !s.playing) || s.loading,
  };
}

/** 조작 버튼 대체 순서(겹침 창 'step' 대체와 같음): 한 박 → 재생/정지 → 되감기 → 메뉴(메뉴는 늘 쓸 수 있음) */
export const CONTROL_ORDER = ['btn-step', 'btn-play', 'btn-rewind', 'btn-menu'] as const;
export type ControlId = (typeof CONTROL_ORDER)[number];

/** 대체 순서에서 처음 쓸 수 있는 조작 버튼(비활성 상태 dis 기준). 모두 막혔으면 메뉴 */
export function controlFallback(dis: { rewind: boolean; step: boolean; play: boolean }): ControlId {
  const off: Record<ControlId, boolean> = { 'btn-step': dis.step, 'btn-play': dis.play, 'btn-rewind': dis.rewind, 'btn-menu': false };
  return CONTROL_ORDER.find((id) => !off[id]) ?? 'btn-menu';
}

/**
 * 다시 그린 뒤 초점 되살리기: 초점을 가졌던 요소가 쓸 수 없게 됐을 때(비활성·숨김·사라짐) 차례로 찾을 곳.
 * - same: 같은 testid 의 새 요소(다시 그린 칸) · zone: 같은 칸의 첫 요소 · group: 같은 묶음(role=group, 예: 배속)의 보이는 첫 버튼
 * - controls: 진행 조작 버튼(controlFallback) · portrait: 고른 배우(없으면 첫 배우) 초상
 * 진행 조작 줄(재생 중 '한 박' 비활성 B1, 0박 '되감기' 비활성 B2)과 세부 자세 막대(되감아 막대가 닫히며 '실패 원인' 버튼이 사라짐 B3)는
 * 조작 버튼으로, 행동 바·초상·그 밖은 예전처럼 초상으로 간다.
 */
export type FocusZone = 'action' | 'portraits' | 'inspect' | 'controls' | 'other';
export type RescueStep = 'same' | 'zone' | 'group' | 'controls' | 'portrait';

export function rescueOrder(zone: FocusZone): RescueStep[] {
  switch (zone) {
    case 'controls':
      // 아주 좁은 폭(≤ 359px)의 배속 버튼은 누르면 숨고 다음 배속 버튼이 보인다 → 같은 묶음의 보이는 버튼 먼저
      return ['group', 'controls'];
    case 'inspect':
      return ['same', 'zone', 'controls'];
    case 'action':
    case 'portraits':
      return ['same', 'zone', 'portrait'];
    case 'other':
      return ['same', 'portrait'];
  }
}

/** 키보드로 보이는 초점인가(:focus-visible). 지원하지 않는 브라우저는 true(초점을 지켜 주는 쪽) */
export function keyboardFocused(el: Element | null): boolean {
  if (!el) return false;
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}

/** 행동 바 안 키보드 선택 뒤 초점이 갈 '다음 단계' 후보(앞에서부터 처음 찾은 것) */
export type FocusIntent = 'cats' | 'afterCat' | 'afterSub' | 'afterCand';

export function intentSelectors(intent: FocusIntent, hasSub: boolean, category: string | null): string[] {
  const cats = ['.ap-cats .btn.cat.on:not(.off)', '.ap-cats .btn.cat:not(.off)'];
  const cands = ['.ap-cands .cand.pend', '.ap-cands .cand', '[data-testid="btn-list"]'];
  switch (intent) {
    case 'cats':
    case 'afterCand':
      return cats;
    case 'afterSub':
      return cands;
    case 'afterCat':
      if (category === 'move' || hasSub) return [...cands, '.ap-sub .chip.on', ...cats];
      return ['.ap-bench .chip.tool:not(.off)', '.ap-sub .chip:not(.off)', ...cands, ...cats];
  }
}

/**
 * 창 단위 단축키(6단계 D3): N(한글 자판 ㅜ) = 한 박, P(ㅔ) = 재생/정지. 한글 조합 중(key 'Process')이면 물리 키(code)로 본다.
 * 해당 없는 키는 null. (Space 는 spaceSteps 가 따로 판단한다.)
 */
export function shortcutOf(key: string, code?: string): 'step' | 'play' | null {
  if (key === 'n' || key === 'N' || key === 'ㅜ' || (key === 'Process' && code === 'KeyN')) return 'step';
  if (key === 'p' || key === 'P' || key === 'ㅔ' || (key === 'Process' && code === 'KeyP')) return 'play';
  return null;
}

/** 초점 요소를 화면 없이 판단하기 위한 최소 모양(테스트는 가짜 객체를 넘긴다) */
export interface FocusLike {
  tagName: string;
  getAttribute(name: string): string | null;
  isContentEditable?: boolean;
}

const OPERABLE_ROLES = new Set([
  'button',
  'link',
  'tab',
  'checkbox',
  'radio',
  'switch',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'gridcell',
  'columnheader',
  'rowheader',
  'slider',
  'spinbutton',
  'combobox',
  'textbox',
  'searchbox',
  'treeitem',
]);

/** 조작 요소인가: 버튼·링크(href)·입력·선택·글 상자·summary·편집 가능, 또는 조작 역할(role=button·tab·option·gridcell…) */
export function isOperable(el: FocusLike | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'SUMMARY') return true;
  if (tag === 'A' && el.getAttribute('href') !== null) return true;
  if (el.isContentEditable) return true;
  const role = el.getAttribute('role');
  return !!role && OPERABLE_ROLES.has(role);
}

/**
 * Space 가 '한 박'인가(6단계 D3, O-13): 초점이 조작 요소 밖(본문·캔버스 등)이거나 '한 박' 버튼 자신일 때만 true.
 * 조작 요소(분류 버튼·후보·타임라인 칸·링크 …)에 초점이 있으면 false — 그 요소를 누르는 표준 동작을 그대로 둔다.
 * 초점 위치와 무관하게 늘 한 박인 키는 N(shortcutOf).
 */
export function spaceSteps(el: FocusLike | null, stepButton: FocusLike | null): boolean {
  if (!el) return true;
  if (stepButton && el === stepButton) return true;
  return !isOperable(el);
}

/** 키 안내 문구(메뉴·첫 화면 바닥글·안내가 같은 말을 쓴다) */
export const STEP_KEY_TEXT = 'N 한 박(Space 는 버튼 밖에서)';
