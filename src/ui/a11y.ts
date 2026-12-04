/**
 * 키보드 접근성 도우미(5단계): 타임라인 로빙 tabindex 이동, 겹침 창(role=dialog) Tab 가두기, 다시 그린 DOM 의 초점 되살리기.
 * 계산은 순수 함수로 두어 단위 테스트(ux.test.ts)가 화면 없이 확인한다.
 */
import { josa } from '../core/messages';
import { normalizePlan } from '../core/plan';
import type { Plan } from '../core/types';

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

/**
 * 행동 바 안 키보드 선택 뒤 초점이 갈 '다음 단계' 후보(앞에서부터 처음 찾은 것).
 * 재재검수 O-115: 'lockRestore' = 잠긴 커서에서 'N박 보기'로 연 읽기 전용 행동 바의 잠금 칩 '↺ {D}박으로 복원…'(btn-lock-restore) —
 * 그 박을 고치는 유일한 다음 단계라 키보드·마우스·터치 모두 그 버튼으로(LOCK_RESTORE_SELECTOR). 없으면 다른 후보 없이 false(부른 쪽이 대체).
 */
export type FocusIntent = 'cats' | 'afterCat' | 'afterSub' | 'afterCand' | 'lockRestore';

/** (O-115) 행동 바 잠금 칩(잠긴 커서의 '↺ {D}박으로 복원…') */
export const LOCK_RESTORE_SELECTOR = '[data-testid="btn-lock-restore"]';

export function intentSelectors(intent: FocusIntent, hasSub: boolean, category: string | null): string[] {
  const cats = ['.ap-cats .btn.cat.on:not(.off)', '.ap-cats .btn.cat:not(.off)'];
  const cands = ['.ap-cands .cand.pend', '.ap-cands .cand', '[data-testid="btn-list"]'];
  switch (intent) {
    case 'lockRestore':
      return [LOCK_RESTORE_SELECTOR];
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

// ───────────────────────────── 7단계 E3: 접근성·키 잔여 ─────────────────────────────

/**
 * 진행 키(N·Space·P·Backspace, 한글 ㅜ·ㅔ·조합 중 KeyN·KeyP 포함)와 배우 숫자 키(1~9)의 자동 반복(keydown e.repeat)인가(E3-1).
 * true 면 기본 동작만 막고 무시한다 — 키를 누르고 있어도 박이 연달아 넘어가거나 배우 선택·해제가 되풀이되지 않게.
 */
export function repeatBlocked(key: string, code: string | undefined, repeat: boolean): boolean {
  if (!repeat) return false;
  return shortcutOf(key, code) !== null || key === ' ' || key === 'Spacebar' || key === 'Backspace' || /^[1-9]$/.test(key);
}

/** 숫자 키 배우 선택·해제 알림(#sr-live, E3-4): '막내 선택 — 3박'(계획 박) / '배우 선택 해제' */
export function actorSelectText(name: string | null, planBeat: number): string {
  return name ? `${name} 선택 — ${planBeat}박` : '배우 선택 해제';
}

/** 키 안내 문구(E3-7): 첫 화면 바닥글과 메뉴(menu-keys)가 같은 말을 쓴다 */
export const ACTOR_KEY_TEXT = '1·2·3 배우(다시 누르면 해제)';
export const ENTRY_KEY_TEXT = '무대에 들어오면 초점은 ‘행동 바로 건너뛰기’(안내가 있으면 ‘다음’) — Enter 로 행동 바';
/** 겹침 창 Tab 규칙(E3-2): 모달 창만 가두고 실패 원인 패널은 비모달 */
export const OVERLAY_TAB_TEXT = '소개·메뉴·결과 같은 창이 떠 있으면 Tab 은 창 안에서만(실패 원인 패널은 밖으로 나갈 수 있음, Esc 로 닫기)';

/** 첫 화면 바닥글 전문 */
export function titleKeysText(): string {
  return `조작: 탭·드래그 · 키보드 ${ACTOR_KEY_TEXT} · 화살표 대상 · Enter 확정 · ${STEP_KEY_TEXT} · P 재생 · Backspace 되감기 · ${ENTRY_KEY_TEXT}`;
}

/** 메뉴 키 안내(menu-keys) 전문 */
export function menuKeysText(): string {
  return (
    `키보드: ${ACTOR_KEY_TEXT} · 화살표 대상(무대 뒤 후보) · Enter 확정 · ${STEP_KEY_TEXT} · P 재생 · Backspace 되감기 · Esc 취소·창 닫기 · ` +
    `${ENTRY_KEY_TEXT} · 타임라인은 Tab 한 번에 들어가 화살표로 박·배우, Home·End 처음·끝 박, Enter 고르기 · ${OVERLAY_TAB_TEXT}`
  );
}

/** 안내 단계의 최소 모양(core TutorialStep 과 같은 until) */
export interface TutStepLike {
  until: { kind: 'tap' } | { kind: 'planned'; actionType: string; cell?: { r: number; c: number } } | { kind: 'beat'; beat: number };
}

/**
 * 안내 박 진행 보류(E3-8): 안내가 켜져 있고 지금 단계가 '다음'(tap)·직접 예약(planned) 단계면 사용자의 박 진행
 * (‘▶ 한 박’·N·Space·P/‘재생’)을 막는다. 박 진행 단계(beat)·안내 없음·끝난 안내는 막지 않는다. 검수 훅(__game.step·play)은 이 판정을 쓰지 않는다.
 */
export function tutorialHoldsBeat(active: boolean, step: TutStepLike | null | undefined): boolean {
  return active && !!step && step.until.kind !== 'beat';
}

/** 낱말 뒤 '을/를'만(core josa 와 같은 규칙) — 괄호 묶음을 사이에 끼울 때 쓴다 */
function eulReul(word: string): string {
  return josa(word, '을/를').slice(word.length);
}

const HOLD_ACTION: Record<string, string> = {
  shift: '장치 옮기기',
  install: '장치 설치',
  attach: '못·캠 연결',
  tune: '바퀴 주기·위상 조정',
  start: '바퀴 가동',
  stop: '바퀴 정지',
  move: '이동',
  handover: '교대',
  perform: '수동 연기',
  wait: '대기',
};

/**
 * 보류 안내 문구(E3-8): '먼저 안내를 따라 해 주세요 — ‘다음’을 누르세요. 안내를 끄려면 ‘건너뛰기’'
 * / '… — 장치 옮기기(2레일·1열)를 예약하세요. …'. tapLabel = 그 단계의 주 버튼 글자('다음'·마지막 단계 '시작').
 */
export function tutorialHoldText(step: TutStepLike, opts: { tapLabel?: string; cellName?: string } = {}): string {
  let what: string;
  if (step.until.kind === 'planned') {
    const noun = HOLD_ACTION[step.until.actionType] ?? '안내한 행동';
    what = `${noun}${opts.cellName ? `(${opts.cellName})` : ''}${eulReul(noun)} 예약하세요`;
  } else {
    const t = opts.tapLabel ?? '다음';
    what = `‘${t}’${eulReul(t)} 누르세요`;
  }
  return `먼저 안내를 따라 해 주세요 — ${what}. 안내를 끄려면 ‘건너뛰기’`;
}

/** 보류 중인 진행 버튼의 title(이유) */
export const HOLD_BUTTON_TITLE = '안내 단계를 먼저 따라 하세요(‘건너뛰기’로 안내를 끄면 바로 진행할 수 있음)';

/** 타임라인 배우 칸의 오차 표시(E3-5): 오차 박이면 '△ 오차 +4(꼬리 큐 0.63)', 까닭이 없으면 '△ 오차 +4(윤곽·큐)' */
export function cellErrorText(errorAdded: number, causes: string[]): string {
  if (!errorAdded) return '';
  return `△ 오차 +4(${causes.length ? causes.join(' · ') : '윤곽·큐'})`;
}

/**
 * 퇴장 칸 설명(E3-6): 행동 설명이 이미 '출구'로 끝나면(예: '퇴장 출구') '출구'를 되풀이하지 않는다.
 * '퇴장 출구' + 탑승 → '퇴장 출구 통과·탑승', '걷기 1칸' + 놓침 → '걷기 1칸 · 출구 통과·막차 놓침'.
 */
export function exitDesc(desc: string, boarded: boolean): string {
  const tail = boarded ? '통과·탑승' : '통과·막차 놓침';
  const d = desc.trim();
  if (!d) return `출구 ${tail}`;
  if (/출구$/.test(d)) return `${d} ${tail}`;
  return `${d} · 출구 ${tail}`;
}

/**
 * 실패 원인 줄의 표시 순서(E3-9, O-16): 첫 '고칠 것'을 맨 앞에, 그다음 원인들, 나머지 고칠 것.
 * 세로 휴대폰에서 첫 고칠 것과 그 [N박 보기]가 패널 스크롤 없이 보이게. 원인끼리·고칠 것끼리의 상대 순서는 그대로.
 * 15단계 [V6]: 줄(kind·text)을 주면 첫 고칠 것 바로 뒤에 이어진 '함께 고칠 것' 줄(그 처방의 다른 배우 편집 — isPartnerLine)도 첫 고칠 것 바로 다음에 둔다
 * (원인들 앞 — 배우가 다른 묶음 처방도 첫 화면에서 두 편집이 함께 보이게). kind 만 주면 예전과 같다.
 * 반환: 원래 줄 번호의 새 순서.
 */
export function diagDisplayOrder(lines: ReadonlyArray<'cause' | 'fix'> | ReadonlyArray<{ kind: 'cause' | 'fix'; text?: string }>): number[] {
  const kinds = lines.map((l) => (typeof l === 'string' ? l : l.kind));
  const texts = lines.map((l) => (typeof l === 'string' ? '' : l.text ?? ''));
  const firstFix = kinds.indexOf('fix');
  if (firstFix < 0) return kinds.map((_, i) => i);
  // 15단계 [V6] (O-82): 첫 고칠 것 바로 뒤(줄 순)에 이어진 '함께 고칠 것' 줄(J6 — 그 처방의 배우가 다른 편집)은 첫 고칠 것 바로 다음에(처방 하나를 한눈에 — 첫 고칠 것은 그대로 맨 앞)
  const partners: number[] = [];
  for (let i = firstFix + 1; i < kinds.length && kinds[i] === 'fix' && isPartnerLine(texts[i]!); i++) partners.push(i);
  const lead = new Set([firstFix, ...partners]);
  const causes = kinds.map((k, i) => (k === 'cause' ? i : -1)).filter((i) => i >= 0);
  const fixes = kinds.map((k, i) => (k === 'fix' && !lead.has(i) ? i : -1)).filter((i) => i >= 0);
  return [firstFix, ...partners, ...causes, ...fixes];
}

/** 15단계 [V6] '함께 고칠 것' 줄(10단계 J6 — 한 처방에 배우가 다른 편집이 함께 들어가 둘째 배우의 편집을 다음 고칠 것 줄로 낸 것: '함께 고칠 것({앞 편집}와 함께) — …')의 머리 */
export const DIAG_PARTNER_HEAD = '함께 고칠 것(';
export function isPartnerLine(text: string): boolean {
  return text.startsWith(DIAG_PARTNER_HEAD);
}

// ───────────────────────────── 8단계 G8: 안내·패널 흐름 ─────────────────────────────

/**
 * 연속 재생 중 안내 보류(G8-1): 사용자가 시작한 재생(‘재생’·P·‘계속 보기’)이 박 하나를 끝낸 뒤 안내가 '다음'(tap)·직접 예약(planned)
 * 단계로 넘어가 있으면 멈춘다(박 진행 단계 3/7·6/7 에서 시작한 재생이 4/7·7/7 을 지나 새지 않게).
 * 검수 훅(__game.play)이 시작한 재생은 userRun=false 라 멈추지 않는다(E3-8 과 같은 규칙).
 */
export function holdStopsPlay(userRun: boolean, active: boolean, step: TutStepLike | null | undefined): boolean {
  return userRun && tutorialHoldsBeat(active, step);
}

/**
 * 겹침 창이 떠 있을 때 받는 단축키(G8-3): Esc 는 늘(닫기). 비모달 실패 원인 패널이면 Backspace(직전 박 되감기)도 —
 * 되감아 커서가 실패 박 아래로 가면 낡은 패널이 닫힌다. 모달 창(소개·메뉴·결과·복원·내보내기)과 그 밖의 키(N·Space·P·숫자)는 막는다.
 */
export function overlayKeyAllowed(key: string, modal: boolean): boolean {
  if (key === 'Escape') return true;
  return !modal && key === 'Backspace';
}

/** 낡은 실패 패널을 닫을 때 #sr-live 문구(G8-3) — 계획이 바뀐 경우(예약·🗑 삭제·수정·복원·불러오기, 그 때문에 되감긴 경우 포함) */
export const STALE_PANEL_PLAN_TEXT = '계획이 바뀌어 실패 원인 창을 닫음 — 다시 진행해 확인';
/** 낡은 실패 패널을 닫을 때 #sr-live 문구(9단계 H7) — 계획은 그대로이고 커서만 실패 박 아래로 되감은 경우(뒤 화면 '⏮ 되감기'·Backspace) */
export const STALE_PANEL_REWIND_TEXT = '되감아 실패 원인 창을 닫음 — 다시 진행해 확인';

/** 실패 원인 패널이 낡은 까닭(9단계 H7): 계획이 바뀜 / 계획은 그대로 커서만 실패 박 아래로 되감음 */
export type StaleReason = 'plan' | 'rewind';

/**
 * 실패 원인 패널이 왜 낡았나(G8-3, 9단계 H7): 패널이 떠 있고(panelBeat ≠ null) 계획이 바뀌었으면 'plan'(커서가 함께 되감겼어도),
 * 계획은 그대로이고 커서만 패널의 실패 박 아래로 갔으면 'rewind', 커서가 실패 박 이상이고 계획이 그대로면 null(유지).
 */
export function failPanelStaleReason(panelBeat: number | null, planChanged: boolean, cursor: number): StaleReason | null {
  if (panelBeat === null) return null;
  if (planChanged) return 'plan';
  return cursor < panelBeat ? 'rewind' : null;
}

/**
 * 실패 원인 패널이 낡았나(G8-3): 패널이 떠 있고(panelBeat ≠ null) 계획이 바뀌었거나(예약·삭제·수정·복원·불러오기)
 * 커서가 패널의 실패 박 아래로 갔으면(되감기·계획 수정으로 되감김) true — 패널을 닫는다. 커서가 실패 박 이상이고 계획이 그대로면 유지.
 */
export function failPanelStale(panelBeat: number | null, planChanged: boolean, cursor: number): boolean {
  return failPanelStaleReason(panelBeat, planChanged, cursor) !== null;
}

/**
 * 한 조작에서 세션 알림이 여러 번 와 닫기 예약이 이미 있을 때(예: 커서 알림 뒤 같은 틱의 계획 알림) 까닭 합치기 —
 * 계획이 한 번이라도 바뀌었으면 'plan'(되감기 문구가 계획 변경을 가리지 않게), 아니면 있는 쪽.
 */
export function mergeStaleReason(a: StaleReason | null, b: StaleReason | null): StaleReason | null {
  return a === 'plan' || b === 'plan' ? 'plan' : (a ?? b);
}

/** 낡은 패널을 닫을 때 #sr-live 문구(9단계 H7): 계획이 바뀌었으면 STALE_PANEL_PLAN_TEXT, 되감기만이면 STALE_PANEL_REWIND_TEXT */
export function stalePanelText(reason: StaleReason): string {
  return reason === 'plan' ? STALE_PANEL_PLAN_TEXT : STALE_PANEL_REWIND_TEXT;
}

/**
 * 낡은 패널을 닫은 뒤 초점(G8-3): 초점이 패널 안이었으면 '▶ 한 박'(쓸 수 없으면 controlFallback 순서), 뒤 화면이었으면 그 자리(null).
 */
export function stalePanelFocus(focusInPanel: boolean, dis: { rewind: boolean; step: boolean; play: boolean }): ControlId | null {
  return focusInPanel ? controlFallback(dis) : null;
}

/** 계획 행동의 최소 모양(core Action 과 같은 필드만) */
export interface ActionLike {
  type: string;
  cell?: { r: number; c: number };
  path?: ReadonlyArray<unknown>;
}

/** 행동이 겨냥한 칸: 설치·옮기기는 그 칸, 이동은 도착 칸(출구면 없음), 그 밖은 null — 안내 '그 칸' 판정과 같은 규칙 */
export function actionTargetCell(a: ActionLike): { r: number; c: number } | null {
  if ((a.type === 'install' || a.type === 'shift') && a.cell) return a.cell;
  if (a.type === 'move' && a.path && a.path.length) {
    const last = a.path[a.path.length - 1] as { r?: unknown; c?: unknown } | null;
    return last && typeof last.r === 'number' && typeof last.c === 'number' ? { r: last.r, c: last.c } : null;
  }
  return null;
}

/**
 * 지금 계획이 안내의 직접 예약 단계를 이미 만족하나(G8-4): 그 종류 행동이 계획에 있고, 단계가 칸을 정했으면 그 칸을 겨냥한 행동.
 * 안내 다시 보기(또는 안내보다 먼저 예약해 둔 경우)에 그 단계를 자동으로 넘겨 '예약할 수 없는데 예약하라'에 갇히지 않게 한다.
 * tap·beat 단계는 false(‘다음’·박 진행으로 넘긴다).
 */
export function plannedStepSatisfied(step: TutStepLike, entries: ReadonlyArray<{ action: ActionLike }>): boolean {
  const u = step.until;
  if (u.kind !== 'planned') return false;
  return entries.some((e) => {
    if (e.action.type !== u.actionType) return false;
    if (!u.cell) return true;
    const got = actionTargetCell(e.action);
    return !!got && got.r === u.cell.r && got.c === u.cell.c;
  });
}

/** 안내 다시 보기의 되감기 박(G8-4): 진행한 박이 있으면 0박부터(잠긴 박에서 예약 단계에 갇히지 않게), 이미 0박이면 null(그대로) */
export function tutorialReplayFrom(cursor: number): number | null {
  return cursor > 0 ? 0 : null;
}

/** 자동으로 넘긴 안내 단계 알림(G8-4, 힌트 자리): '2단계는 이미 예약돼 넘김' / '4·5단계는 …' — 단계 번호는 1부터 */
export function autoPassNote(stepNumbers: ReadonlyArray<number>): string {
  return stepNumbers.length ? `${stepNumbers.join('·')}단계는 이미 예약돼 넘김` : '';
}

// ───────────────────────────── 10단계 J7: 실패 패널 먼저 표시·줄 나중 채움 ─────────────────────────────

/** 실패 패널 항목의 진단 줄 자리를 채우기 전 문구(그 자리 목록에 aria-busy="true") — 화면이 한 번 그려진 뒤 원인·고칠 것 줄로 바뀐다 */
export const DIAG_PENDING_TEXT = '원인 계산 중…';

/** rAF 가 멈춘 탭(백그라운드·미리보기 캡처)에서도 줄을 채우는 예비 시각(ms) — 보이는 탭에서는 rAF(다음 그리기)가 먼저 온다 */
export const DIAG_FILL_FALLBACK_MS = 250;

/** 실패 패널 항목의 진단 줄 자리(DOM 순서): pending = 아직 계산 전, lines = 원인·고칠 것 줄 수, buttons = 그 줄들의 [N박 보기] 수 */
export interface DiagSlotLike {
  pending: boolean;
  lines: number;
  buttons: number;
}

/**
 * 줄 채우기 중 이미 정해진 것(10단계 J7). 항목은 DOM 순서(앞 항목부터)로 채워지고, 첫 대기 항목 앞의 줄은 더 바뀌지 않는다.
 * - button: 패널의 첫 버튼(초점 규칙 — 열린 패널의 초점은 첫 버튼)이 든 항목 번호. 모든 항목이 정해졌는데 진단 버튼이 없으면 'row'
 *   (아래 버튼 줄의 '⏮ 직전 박'). 첫 버튼보다 앞에 대기 항목이 있으면 null(아직 모름 — 초점은 패널 자체).
 * - line: 패널의 첫 원인·고칠 것 줄이 든 항목 번호. 모든 항목이 정해졌는데 줄이 없으면 'none', 그보다 앞에 대기 항목이 있으면 null.
 */
export function diagSettled(slots: ReadonlyArray<DiagSlotLike>): { button: number | 'row' | null; line: number | 'none' | null } {
  let button: number | 'row' | null = null;
  let line: number | 'none' | null = null;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]!;
    if (s.pending) return { button, line };
    if (button === null && s.buttons > 0) button = i;
    if (line === null && s.lines > 0) line = i;
  }
  return { button: button ?? 'row', line: line ?? 'none' };
}

/**
 * 줄을 채운 뒤 초점을 옮길까(10단계 J7): 패널을 띄울 때 첫 버튼을 아직 몰라 초점을 패널 자체(alertdialog, tabindex=-1)에 두었고
 * 초점이 그대로 패널 자체일 때만, 첫 버튼이 정해지면 그 버튼으로(채운 뒤 = 지금 초점 규칙). 사용자가 그 사이 Tab·클릭으로
 * 옮겼으면(패널 안 다른 버튼·뒤 화면·BODY) 건드리지 않는다.
 */
export function fillFocusMove(focusOnCard: boolean, button: number | 'row' | null): boolean {
  return focusOnCard && button !== null;
}

/**
 * 줄을 채운 뒤 초점 요소를 패널 안에서 보이게 스크롤할까(10단계 J7): 채우기 전에 사용자가 Tab·클릭으로 패널 안 버튼(예: 껍데기의 '⏮ 직전 박')으로
 * 옮겨 두었으면, 줄이 그 위에 끼어 버튼이 패널 스크롤 밖(아래)으로 밀릴 수 있다 — 초점 요소가 가려지지 않게 그 버튼만 가장 가깝게 보이게(초점은 그대로).
 * 초점이 패널 자체(곧 첫 버튼으로 옮김)이거나 패널 밖(뒤 화면)이면 하지 않는다 — 패널 스크롤은 그대로 0(첫 고칠 것이 보임, O-16).
 */
export function fillKeepFocusVisible(focusOnCard: boolean, focusInCard: boolean): boolean {
  return !focusOnCard && focusInCard;
}

/**
 * 줄을 채운 뒤 #sr-live 한 번(10단계 J7): 패널을 열 때 첫 줄이 아직 대기였으면(그래서 alertdialog 를 열 때 읽히지 않았으면)
 * 그 항목의 첫 표시 줄(diagDisplayOrder — 첫 고칠 것, 없으면 첫 원인)을 '고칠 것: …' / '원인: …'으로. 줄이 없으면 ''(알리지 않음).
 * 화면의 '고칠 것'·'원인' 표시(dmark)는 aria-hidden 이라 알림 머리말로 붙인다.
 */
export function diagReadyText(lines: ReadonlyArray<{ kind: 'cause' | 'fix'; text: string }>): string {
  if (!lines.length) return '';
  const d = lines[diagDisplayOrder(lines)[0]!]!;
  return `${d.kind === 'fix' ? '고칠 것' : '원인'}: ${d.text}`;
}

// ───────────────────────────── 11단계 K1: 진단 Worker·요청 id·폴백 ─────────────────────────────

/**
 * 진단 Worker 응답을 이만큼 기다려도 오지 않으면(ms) 그 Worker 를 버리고(다음 요청 때 새로 만듦) 이번 패널은 지금 방식(다음 작업에서 동기 계산)으로 채운다.
 * 헤드리스 Chromium 의 가장 무거운 패널 계산이 0.2초 안팎이라 느린 휴대폰(수 배)도 넉넉히 넘지 않는 값 — 멈춘 Worker 에 패널이 영영 '원인 계산 중…'으로 남지 않게.
 */
export const DIAG_WORKER_TIMEOUT_MS = 5000;

/**
 * 줄을 채울 때 첫 줄을 알릴 패널이면 같은 조작의 박 진행 알림(아직 영역에 쓰기 전)을 이만큼(ms)까지 붙잡아 '박 알림 · 고칠 것: …'을 한 번에 쓴다(11단계 K1 —
 * 10단계 J7 낭독 그대로). 줄 채움(헤드리스 Chromium 0.1~0.2초)보다 넉넉하고, 박 알림이 늦었다고 느끼기 전(1초 미만). 넘기면 박 알림을 먼저 쓴다.
 */
export const DIAG_ANNOUNCE_HOLD_MS = 600;

/** 실패 패널 줄을 어디서 계산하나(11단계 K1): 'worker' = 진단 Worker(주 스레드를 막지 않음), 'sync' = 10단계 J7 방식(그리기 뒤 다음 작업에서 주 스레드 계산) */
export type DiagRoute = 'worker' | 'sync';

/**
 * 계산 경로 고르기(11단계 K1): 브라우저에 Worker 가 있고, 이 페이지에서 Worker 를 만들다 실패하거나 오류(스크립트 적재 실패·messageerror)가 난 적이 없고,
 * 검수 훅으로 끄지 않았으면 Worker. 아니면 동기(같은 diagnoseFailure — 같은 줄).
 */
export function diagRoute(o: { workerApi: boolean; broken: boolean; disabled: boolean }): DiagRoute {
  return o.workerApi && !o.broken && !o.disabled ? 'worker' : 'sync';
}

/**
 * Worker 응답 처리(11단계 K1, 요청 id): 지금 패널이 기다리는 요청(waitingId)의 응답이면 — 계산이 됐으면(ok) 'apply'(패널에 채우고 캐시),
 * 요청 전체가 실패했으면 'fallback'(이 패널은 동기 계산으로). 다른 id 면 'drop' — 취소(Esc·되감기·계획 변경)·닫힌 패널·새 패널로 바뀐 낡은 응답은
 * 버린다(패널에도 캐시에도 넣지 않음 — 취소한 패널을 다시 열면 다시 계산, 10단계 J7 과 같음). id 는 한 페이지에서 되풀이되지 않는 증가 수.
 */
export function diagResponseAction(waitingId: number | null, gotId: number, ok: boolean): 'apply' | 'fallback' | 'drop' {
  if (waitingId === null || gotId !== waitingId) return 'drop';
  return ok ? 'apply' : 'fallback';
}

/**
 * 응답 모양 확인(11단계 K1): 보낸 대기 항목 수만큼 줄 묶음이 왔고 각 줄이 DiagLine 모양(kind cause|fix·text 문자열·beat 수 또는 null·actorId 문자열 또는 null)인가.
 * 아니면 계산 실패와 같게(동기로 물러섬) — Worker 와 주 스레드의 코드가 다른 판(캐시된 옛 Worker 스크립트 등)이어도 엉뚱한 줄을 넣지 않게.
 */
export function diagResponseValid(lines: unknown, expected: number): boolean {
  if (!Array.isArray(lines) || lines.length !== expected) return false;
  return lines.every(
    (ls) =>
      Array.isArray(ls) &&
      ls.every(
        (d) =>
          !!d &&
          typeof d === 'object' &&
          ((d as { kind?: unknown }).kind === 'cause' || (d as { kind?: unknown }).kind === 'fix') &&
          typeof (d as { text?: unknown }).text === 'string' &&
          ((d as { beat?: unknown }).beat === null || typeof (d as { beat?: unknown }).beat === 'number') &&
          ((d as { actorId?: unknown }).actorId === null || typeof (d as { actorId?: unknown }).actorId === 'string'),
      ),
  );
}

// ───────────────────────────── 12단계 L7: 미리 진단·Worker 복구 ─────────────────────────────

/**
 * '계속 보기'로 받아들인 실패의 키(사유·배우) — play.ts afterBeat 가 같은 실패에서 다시 멈추지 않게 쓰는 키와 같다.
 * 미리 진단(Worker)도 같은 키로 '다음에 패널이 뜨는 박'을 고른다(panelStops·nextPanel).
 */
export function failAckKey(f: { reason: string; actorId?: string | null }): string {
  return `${f.reason}:${f.actorId ?? ''}`;
}

/** 그 박의 실패가 실패 패널을 띄우나(play.ts afterBeat 규칙): 받아들인 키 밖의 실패가 하나라도 있으면. 패널 항목은 그 박의 실패 전부 */
export function panelStops(failures: ReadonlyArray<{ reason: string; actorId?: string | null }>, acked: ReadonlySet<string> | ReadonlyArray<string>): boolean {
  const has = (k: string) => (acked instanceof Set ? acked.has(k) : (acked as ReadonlyArray<string>).includes(k));
  return failures.some((f) => !has(failAckKey(f)));
}

/**
 * 실패 패널의 대기 항목(10단계 J7·11단계 K1 — 줄을 미뤄 채울 항목): 패널 순서(그 박 보고서의 실패 순서) 그대로, 진단 캐시에 없는 것.
 * 주 스레드 패널(showFailure)과 미리 진단(Worker — 계획이 바뀐 뒤라 캐시가 비어 있음: cached = 늘 false)이 같은 함수로 목록을 만든다.
 */
export function panelPending<F>(failures: ReadonlyArray<F>, cached: (f: F) => boolean): F[] {
  return failures.filter((f) => !cached(f));
}

/**
 * 다음 실패 패널(12단계 L7 미리 진단): from 박부터 판정 보고서를 차례로 보아 처음 패널이 뜨는 박(panelStops)과 그 박의 대기 항목(캐시 없음 — panelPending).
 * reports[i] = (i+1)박 보고서. 그런 박이 없으면 null. Worker 는 계획을 판정하며 이 함수로 멈추고, 주 스레드는 계산 중인 미리 진단이 지금 패널과
 * 같은 패널을 계산하는지(기다릴지) 이 함수로 본다 — 같은 함수라 어긋나지 않는다.
 */
export function nextPanel<F extends { reason: string; actorId?: string | null }>(
  reports: ReadonlyArray<{ beat: number; failures: ReadonlyArray<F> }>,
  from: number,
  acked: ReadonlySet<string> | ReadonlyArray<string>,
): { beat: number; failures: F[] } | null {
  for (let i = Math.max(0, from - 1); i < reports.length; i++) {
    const r = reports[i]!;
    if (panelStops(r.failures, acked)) return { beat: r.beat, failures: panelPending(r.failures, () => false) };
  }
  return null;
}

/**
 * 미리 진단 계획 키(정규화): 같은 계획이면 같은 키. 계획 편집(setAction)·불러오기(parsePlan)·복원(truncatePlan)은 모두 normalizePlan 꼴(같은 (박·배우)는 마지막 하나,
 * 박·배우 순)이라 그 꼴의 항목 JSON 이 키다(진단 캐시 키 diagnose.ts planKeyOf 와 같은 글). 정규화 꼴이 아닌 계획(항목 순서·중복이 다름)은 null —
 * 키가 같아도 진단 입력이 달라질 수 있으니 미리 진단을 쓰지 않는다(지금 경로).
 */
export function prefetchPlanKey(plan: Plan): string | null {
  if (!plan || !Array.isArray(plan.entries)) return null;
  const raw = JSON.stringify(plan.entries);
  return JSON.stringify(normalizePlan(plan).entries) === raw ? `${plan.levelId}|${raw}` : null;
}

/** 대기 항목 키(실패 기록의 박·사유·배우·역할·문구 — 진단 캐시 키와 같은 필드, 패널 순서) */
export function failuresKey(fs: ReadonlyArray<{ beat: number; reason: string; actorId?: string | null; roleId?: string | null; message: string }>): string {
  return JSON.stringify(fs.map((f) => [f.beat, f.reason, f.actorId ?? null, f.roleId ?? null, f.message]));
}

/**
 * 미리 진단 키(12단계 L7): 레벨 id·정규화한 계획(prefetchPlanKey)·실패 박·대기 항목(패널 순서)·예산(덮어쓰기 없으면 'd' = DIAG_PANEL_BUDGET).
 * 패널이 열릴 때 이 키가 미리 진단 결과와 같으면 그 줄로 바로 채운다. 진단 입력(판정 보고서 1..실패 박·구조 시뮬레이션·계획 점검)은 모두 계획에서 나오므로
 * 계획·박·항목·예산이 같으면 같은 줄이다(결정적 — diagnoseFailure 에 시계·난수 없음).
 */
export function prefetchKey(o: {
  levelId: string;
  planKey: string;
  beat: number;
  failures: ReadonlyArray<{ beat: number; reason: string; actorId?: string | null; roleId?: string | null; message: string }>;
  budget?: number | null;
}): string {
  return `${o.levelId}\n${o.planKey}\n${o.beat}\n${failuresKey(o.failures)}\n${typeof o.budget === 'number' ? o.budget : 'd'}`;
}

/**
 * 패널이 열릴 때 미리 진단을 쓰나(12단계 L7): 키가 없으면(정규화 꼴이 아닌 계획 등) 'miss', 결과가 있으면 'hit'(그 줄로 바로 채움),
 * 계산 중인 미리 진단이 같은 키를 계산하는 중이면 'wait'(새 요청 없이 그 응답을 기다림), 아니면 'miss'(지금 경로 — 패널 Worker 요청).
 */
export function prefetchUse(key: string | null, ready: (k: string) => boolean, inflightKey: string | null): 'hit' | 'wait' | 'miss' {
  if (key === null) return 'miss';
  if (ready(key)) return 'hit';
  return inflightKey !== null && inflightKey === key ? 'wait' : 'miss';
}

/**
 * 미리 진단 예측이 낡았나(12단계 L7): 예측 = 그 미리 진단을 보낼 때의 시작 박(from = 커서 + 1)·받아들인 실패 키·찾은 패널 박(beat — 아직 응답 전이면 undefined,
 * 패널이 없으면 null). 커서가 from 앞으로 되감겼거나(그 앞 박에서 패널이 뜰 수 있음), 찾은 패널 박을 지났거나('계속 보기'·박 건너뛰기),
 * 받아들인 실패가 바뀌었으면 낡음 — 다시 미리 진단한다.
 */
export function prefetchStale(pred: { from: number; ackKey: string; beat?: number | null }, now: { cursor: number; ackKey: string }): boolean {
  const next = now.cursor + 1;
  if (now.ackKey !== pred.ackKey) return true;
  if (next < pred.from) return true;
  return typeof pred.beat === 'number' && next > pred.beat;
}

/** 계획이 바뀐 뒤 미리 진단을 보내기까지(ms) — 편집 연타·끌기 중 바뀜은 마지막 것만 계산. '편집 → 1초 뒤 실패 박'(O-52 실제 흐름)보다 충분히 짧게 */
export const PREFETCH_DEBOUNCE_MS = 150;

/** 미리 진단 결과를 이만큼(키 수)까지만 둔다(가장 오래 쓰지 않은 것부터 버림) — 되돌리기·복원으로 같은 계획에 돌아오면 다시 쓰되 메모리는 작게 */
export const PREFETCH_CACHE_MAX = 8;

/** 작은 LRU(Map 삽입 순서): get 은 쓴 것을 맨 뒤로, put 은 넣고 max 를 넘으면 가장 앞(가장 오래 쓰지 않은 것)부터 버린다. 버린 키 목록을 돌려줌 */
export function lruGet<K, V>(m: Map<K, V>, k: K): V | undefined {
  const v = m.get(k);
  if (v !== undefined) {
    m.delete(k);
    m.set(k, v);
  }
  return v;
}
export function lruPut<K, V>(m: Map<K, V>, k: K, v: V, max: number): K[] {
  m.delete(k);
  m.set(k, v);
  const out: K[] = [];
  while (m.size > Math.max(1, max)) {
    const first = m.keys().next().value as K;
    m.delete(first);
    out.push(first);
  }
  return out;
}

/**
 * 진단 Worker 상태(12단계 L7 (b) 복구): 'ready' = 요청을 보냄, 'probing' = 응답 확인(ping) 중 — 동기 경로, 'down' = ping 에도 답이 없음 — 동기 경로
 * (다음 무대에 들어올 때 다시 확인), 'broken' = 만들기 실패·스크립트 오류 — 이 페이지는 동기 경로(11단계 K1 그대로).
 */
export type WorkerHealth = 'ready' | 'probing' | 'down' | 'broken';
/**
 * 상태 바꿈 사건: timeout = 이 Worker 가 응답 기한(DIAG_WORKER_TIMEOUT_MS)을 넘김(버리고 새로 만들어 ping), suspect = 짝 Worker 가 기한을 넘김
 * (같은 스크립트 — 이 Worker 도 ping 으로 확인), pong = ping 응답, probeTimeout = ping 에 기한 안에 답이 없음, retry = 'down' 에서 다시 확인(무대 들어오기),
 * error = 스크립트 적재 실패·messageerror·만들기 실패.
 */
export type WorkerHealthEvent = 'timeout' | 'suspect' | 'pong' | 'probeTimeout' | 'retry' | 'error';

/** Worker 상태 전이(12단계 L7 (b)) — 무응답 뒤에는 새 Worker 가 ping 에 답할 때까지 동기 경로(패널마다 5초씩 기다리지 않음) */
export function workerHealthNext(h: WorkerHealth, ev: WorkerHealthEvent): WorkerHealth {
  if (h === 'broken' || ev === 'error') return 'broken';
  switch (ev) {
    case 'pong':
      return 'ready';
    case 'timeout':
    case 'suspect':
      return h === 'down' ? 'down' : 'probing';
    case 'probeTimeout':
      return h === 'probing' ? 'down' : h;
    case 'retry':
      return h === 'down' ? 'probing' : h;
  }
  return h;
}

/** 이 상태에서 Worker 로 요청을 보내나(아니면 동기 경로 — 미리 진단은 보내지 않음) */
export function workerUsable(h: WorkerHealth): boolean {
  return h === 'ready';
}

/** 'down' 에서 무대에 들어올 때 다시 확인(retry)하는 최대 횟수(한 페이지) — 멈춘 환경에서 Worker 를 끝없이 만들지 않게 */
export const WORKER_RETRY_MAX = 2;

// ───────────────────────────── 13단계 M3: 미리 진단 기다림 경합 ─────────────────────────────

/**
 * 미리 진단 기한(ms, 그 미리 진단을 보낸 때부터 — 미리 진단 Worker 시간과 같은 잣대): 패널이 계산 중인 같은 키의 미리 진단을 기다리는데(wait) 보낸 지 이만큼이
 * 지나도 답이 없으면(미리 진단 Worker 만 멈춤·저사양 기기에서 느림) 같은 대기 항목을 패널 경로(패널 Worker — 쓸 수 없으면 동기)에도 보내 먼저 온 결과를 쓴다.
 * 같은 키는 결정적이라 어느 쪽이 이겨도 같은 줄이다. 값(13단계 측정 — 헤드리스 Chromium 1280·Pixel 7, 부하 1.6~4.6): 정상 미리 진단 Worker 시간(보내고 받기까지)
 * 863표본 p50 252·p99 405·최대 500ms 의 2배 — 정상 wait 은 경합 없이 미리 진단이 채우고(넘은 표본 0), 멈춘 미리 진단에서도 가장 나쁜 때(넣자마자 한 박 — 미리 진단을
 * 막 보냄)에 이 값 + 패널 Worker 시간 ≈ 0.9~1.1초(< 1.5초) 안에 채운다(1500 이면 1.45~1.53초로 넘음, 500 이면 정상 최대와 같아 헛경합).
 * 시간은 어느 결과를 쓸지만 정하고 줄 내용은 바꾸지 않는다(결정성 그대로).
 */
export const PREFETCH_RACE_MS = 1000;

/** 패널을 열어 기다리기 시작할 때 경합(패널 경로에도 보냄)까지 남은 시간(ms): 그 미리 진단을 보낸 지 ageMs — 기한을 이미 넘겼으면 0(바로) */
export function prefetchRaceDelay(ageMs: number, limitMs: number = PREFETCH_RACE_MS): number {
  const age = Number.isFinite(ageMs) ? Math.max(0, ageMs) : 0;
  const lim = Number.isFinite(limitMs) ? Math.max(0, limitMs) : PREFETCH_RACE_MS;
  return Math.max(0, lim - age);
}

/**
 * 패널 줄을 기다리는 경합 상태(13단계 M3 → 14단계 N3 대칭으로 넓힘). 두 Worker 가 같은 스크립트라 어느 쪽이든 같은 대기 항목을 계산할 수 있다.
 * 'prefetch' 쪽 = 미리 진단 Worker(미리 진단 응답, 또는 14단계 N3 경합으로 보낸 진단 요청의 응답), 'panel' 쪽 = 패널 Worker(진단 요청의 응답).
 *  - 'wait'  (M3) 계산 중인 같은 키의 미리 진단만 기다림 — 기한 전
 *  - 'race'  (M3) 기한을 넘긴 미리 진단 + 패널 Worker 에 새로 보낸 같은 대기 항목, 둘 다 기다림(먼저 온 것을 씀)
 *  - 'panel' (M3) 패널 Worker 에 새로 보낸 요청만(미리 진단이 실패·키 어긋남·취소·멈춤 판정으로 빠짐)
 *  - 'miss'  (N3) 패널을 열 때 패널 Worker 에 보낸 요청만(미리 진단 없음 — miss) — 기한 전
 *  - 'raceMiss' (N3) 기한을 넘긴 그 패널 Worker 요청 + 미리 진단 Worker 에 새로 보낸 같은 대기 항목(진단 요청), 둘 다 기다림
 *  - 'alt'   (N3) 미리 진단 Worker 에 새로 보낸 그 진단 요청만(패널 Worker 쪽이 빠짐)
 *  - 'done'  채움·동기 경로로 물러섬(뒤에 온 응답은 모두 버림)
 */
export type WaitRace = 'wait' | 'race' | 'panel' | 'miss' | 'raceMiss' | 'alt' | 'done';

/**
 * 사건: due = 경합 기한(prefetchRaceDelay·raceLimitMs), prefetchOk / prefetchBad = 미리 진단 Worker 응답(키·줄 모양이 맞음 / 계산 실패·키 어긋남, 그 Worker 오류·멈춤 판정·취소도 bad —
 * 14단계 N3: 'raceMiss'·'alt' 에서는 그 Worker 에 보낸 진단 요청의 응답), panelOk / panelBad = 패널 Worker 응답(줄 모양이 맞음 / 계산 실패·모양 다름·그 Worker 오류·멈춤 판정),
 * deadline = 패널 기한(DIAG_WORKER_TIMEOUT_MS — 기다리는 쪽 모두 무응답).
 */
export type WaitRaceEvent = 'due' | 'prefetchOk' | 'prefetchBad' | 'panelOk' | 'panelBad' | 'deadline';

/**
 * 할 일: send = 패널 Worker 에 같은 대기 항목을 보냄(13단계 M3 — 보낼 수 없으면 이 함수가 대신 'sync'), sendAlt = (14단계 N3) 미리 진단 Worker 에 같은 대기 항목을 진단 요청으로 보냄
 * (보낼 수 없으면 이 함수가 대신 'sync'), sync = 동기 경로로 채움(10단계 J7),
 * applyPrefetch / applyPanel = 그 쪽 응답의 줄로 채움(다른 쪽은 버림 — 요청은 취소, 미리 진단은 끝나면 미리 진단 캐시에만), drop = 이 응답은 버림(기다리지 않는 쪽·늦은 쪽),
 * timeout = 기다리던 Worker 를 기한 넘김으로 처리(12단계 L7 (b) 복구 — 새 Worker·ping)하고 동기 경로로, none = 그대로 기다림.
 */
export type WaitRaceAction = 'none' | 'send' | 'sendAlt' | 'sync' | 'applyPrefetch' | 'applyPanel' | 'drop' | 'timeout';

/** (14단계 N3) 지금 보낼 수 있는 Worker — panel = 패널 Worker(diagWorker.route() === 'worker'), prefetch = 미리 진단 Worker(prefetchWorker.route() === 'worker') */
export interface RaceCanSend {
  panel: boolean;
  prefetch: boolean;
}

/**
 * 패널 줄 경합 상태 전이(13단계 M3·14단계 N3 — 순수, play.ts 가 그대로 따름). canSend = 지금 각 Worker 로 보낼 수 있나(boolean 이면 두 Worker 모두 같은 값 — 13단계 호출 그대로).
 * 원칙(두 방향 같음):
 *  (1) 먼저 온 맞는 결과를 쓰고 뒤에 온 것은 버린다(같은 키·같은 입력 — 같은 줄).
 *  (2) 처음 기다리던 쪽이 기한을 넘기면 다른 Worker 에도 같은 대기 항목을 보낸다(wait → 패널 Worker, miss → 미리 진단 Worker). 보낼 수 없으면(확인 중·멈춤·오류)
 *      기한을 넘긴 쪽을 더 믿지 않고 동기 경로.
 *  (3) 한쪽이 빠지면(실패·멈춤 판정) 남은 쪽이 새로 보낸 요청이면 그것을 기다리고, 이미 기한을 넘긴 쪽만 남으면 더 기다리지 않고 동기 경로.
 *  (4) 기한 전에 처음 쪽이 빠지면 기다릴 쪽이 없으므로 다른 Worker 로 옮긴다(보낼 수 없으면 동기 — 12단계 L7 rerouteFill). 계산 예외처럼 결정적인 실패는 다른 Worker 에서도
 *      같은 실패라 거기서 다시 (3)으로 동기가 된다(한 번 더 오가는 값만 듦 — 드문 경우).
 * 미리 진단을 끈 페이지(검수 훅)의 miss 패널은 경합 상태를 두지 않는다(play.ts — 11단계 K1 경로 그대로).
 */
export function waitRaceNext(s: WaitRace, ev: WaitRaceEvent, canSend: boolean | RaceCanSend): { state: WaitRace; action: WaitRaceAction } {
  const can: RaceCanSend = typeof canSend === 'boolean' ? { panel: canSend, prefetch: canSend } : canSend;
  const toPanel = (): { state: WaitRace; action: WaitRaceAction } => (can.panel ? { state: 'race', action: 'send' } : { state: 'done', action: 'sync' });
  const toAlt = (to: 'raceMiss' | 'alt'): { state: WaitRace; action: WaitRaceAction } => (can.prefetch ? { state: to, action: 'sendAlt' } : { state: 'done', action: 'sync' });
  switch (s) {
    case 'wait':
      switch (ev) {
        case 'due':
          return toPanel();
        case 'prefetchOk':
          return { state: 'done', action: 'applyPrefetch' };
        case 'prefetchBad': {
          // 기다릴 쪽이 없음 — 패널 경로로(12단계 L7 rerouteFill 과 같음)
          const r = toPanel();
          return r.action === 'send' ? { state: 'panel', action: 'send' } : r;
        }
        case 'deadline':
          return { state: 'done', action: 'timeout' };
        default:
          return { state: s, action: 'drop' };
      }
    case 'race':
      switch (ev) {
        case 'prefetchOk':
          return { state: 'done', action: 'applyPrefetch' };
        case 'panelOk':
          return { state: 'done', action: 'applyPanel' };
        case 'prefetchBad':
          return { state: 'panel', action: 'none' };
        case 'panelBad':
          return { state: 'done', action: 'sync' };
        case 'deadline':
          return { state: 'done', action: 'timeout' };
        default:
          return { state: s, action: 'none' };
      }
    case 'panel':
      switch (ev) {
        case 'panelOk':
          return { state: 'done', action: 'applyPanel' };
        case 'panelBad':
          return { state: 'done', action: 'sync' };
        case 'deadline':
          return { state: 'done', action: 'timeout' };
        case 'due':
          return { state: s, action: 'none' };
        default:
          return { state: s, action: 'drop' };
      }
    // ── 14단계 N3: miss 패널(패널 Worker 요청이 먼저) — 13단계 wait 의 거울(미리 진단 ↔ 패널 Worker) ──
    case 'miss':
      switch (ev) {
        case 'due':
          // 기한을 넘긴 패널 Worker 요청 — 미리 진단 Worker 에도 보냄. 보낼 수 없으면(확인 중·멈춤·오류) 동기 경로(wait 의 due 와 같음)
          return toAlt('raceMiss');
        case 'panelOk':
          return { state: 'done', action: 'applyPanel' };
        case 'panelBad':
          // 기한 전 패널 Worker 실패(오류·멈춤 판정·계산 실패) — 기다릴 쪽이 없음: 미리 진단 Worker 로(wait 의 prefetchBad 와 같음, 보낼 수 없으면 동기)
          return toAlt('alt');
        case 'deadline':
          return { state: 'done', action: 'timeout' };
        default:
          return { state: s, action: 'drop' };
      }
    case 'raceMiss':
      switch (ev) {
        case 'panelOk':
          return { state: 'done', action: 'applyPanel' };
        case 'prefetchOk':
          return { state: 'done', action: 'applyPrefetch' };
        case 'panelBad':
          // 패널 Worker 쪽이 빠짐(멈춤 판정·오류) — 남은 미리 진단 Worker 요청은 기한에 새로 보낸 것: 기다림
          return { state: 'alt', action: 'none' };
        case 'prefetchBad':
          // 미리 진단 Worker 쪽이 빠짐 — 남은 것은 이미 기한을 넘긴 패널 Worker 요청뿐: 동기 경로(13단계 race 의 panelBad 와 같은 원칙)
          return { state: 'done', action: 'sync' };
        case 'deadline':
          return { state: 'done', action: 'timeout' };
        default:
          return { state: s, action: 'none' };
      }
    case 'alt':
      switch (ev) {
        case 'prefetchOk':
          return { state: 'done', action: 'applyPrefetch' };
        case 'prefetchBad':
          return { state: 'done', action: 'sync' };
        case 'deadline':
          return { state: 'done', action: 'timeout' };
        case 'due':
          return { state: s, action: 'none' };
        default:
          return { state: s, action: 'drop' };
      }
    case 'done':
      return { state: 'done', action: ev === 'due' || ev === 'deadline' ? 'none' : 'drop' };
  }
  return { state: s, action: 'none' };
}

/** 상태에서 아직 답을 기다리는 쪽(기한 넘김 처리 대상 — 'timeout' 때 이 쪽 Worker 를 복구로) */
export function waitRaceOwed(s: WaitRace): { prefetch: boolean; panel: boolean } {
  return {
    prefetch: s === 'wait' || s === 'race' || s === 'raceMiss' || s === 'alt',
    panel: s === 'race' || s === 'panel' || s === 'miss' || s === 'raceMiss',
  };
}

// ───────────────────────────── 14단계 N3: 대칭 경합·멈춤 판정 뒤 기한 ─────────────────────────────

/** (14단계 N3) 패널을 열 때 경합 시작 상태: 계산 중인 미리 진단을 기다리면(wait) 'wait', 패널 Worker 에 보냈으면(miss) 'miss' */
export function raceStart(src: 'prefetch' | 'panel'): WaitRace {
  return src === 'prefetch' ? 'wait' : 'miss';
}

/** (14단계 N3) 상태에서 처음 기다린 쪽(경합 기한이 걸린 쪽) — 'wait'·'race'·'panel' 은 미리 진단, 'miss'·'raceMiss'·'alt' 는 패널 Worker, 'done' 은 없음 */
export function raceFirst(s: WaitRace): 'prefetch' | 'panel' | null {
  if (s === 'wait' || s === 'race' || s === 'panel') return 'prefetch';
  if (s === 'miss' || s === 'raceMiss' || s === 'alt') return 'panel';
  return null;
}

/**
 * (14단계 N3 (b)) Worker 손잡이 믿음 상태 전이 — 경합 기한을 쓸지(믿음)·바로 경합할지(못 믿음). 사건:
 *  stall = 그 Worker 가 멈춤 판정을 받음(응답 기한 DIAG_WORKER_TIMEOUT_MS 넘김·빚진 답 없음(owe)·ping 무응답 — 12단계 L7 (b)·13단계 M3 복구 사건),
 *  prompt = 그 Worker 가 계산 요청(진단·미리 진단)에 보낸 때부터 기한(PREFETCH_RACE_MS) 안에 답함 — 정상이라는 근거,
 *  slow = 기한을 넘겨 답함(근거 아님 — 상태 그대로).
 * ping 답(pong)은 계산 요청이 아니므로 근거가 아니다(검토관 Y1: 복구한 Worker 는 ping 에 답하고 다음 미리 진단에서 다시 멈춤).
 */
export function workerTrustNext(distrusted: boolean, ev: 'stall' | 'prompt' | 'slow'): boolean {
  if (ev === 'stall') return true;
  if (ev === 'prompt') return false;
  return distrusted;
}

/**
 * (14단계 N3 (b)) 경합 기한(ms — 처음 기다리는 요청을 보낸 때부터): 그 쪽 Worker 를 못 믿으면(untrusted) 0 — 바로 다른 Worker 에도 보낸다. 아니면 limitMs(PREFETCH_RACE_MS).
 * 못 믿음 = 이 페이지에서 멈춤 판정을 받은 뒤 아직 기한 안에 답한 적이 없음(workerTrustNext) 또는 지금 기한을 넘긴 요청에 아직 아무 답도 없음(owe — 앞 패널이 경합을 시작한 요청,
 * 멈춤 판정 전). 근거: 기한은 '정상 Worker 라면 답이 올 시간'의 상한(정상 최대 500ms 의 2배)이라, 정상이라는 근거가 없는(멈춘 적 있고 그 뒤 제때 답한 적 없는, 또는 이미 기한을
 * 넘긴 요청을 안고 있는) Worker 를 기한까지 다시 기다릴 까닭이 없다. 13단계 기한은 미리 진단을 보낸 때부터라 멈춤 복구 직후 다시 보낸 미리 진단을 기다리는 패널은 거의 1초를
 * 기다렸다(검토관 Y1 MM805 976ms). 시간은 어느 결과를 쓸지만 정하고 줄은 같다.
 */
export function raceLimitMs(untrusted: boolean, limitMs: number = PREFETCH_RACE_MS): number {
  if (untrusted) return 0;
  return Number.isFinite(limitMs) ? Math.max(0, limitMs) : PREFETCH_RACE_MS;
}

// ───────────────────────────── 독립 검수 수정(15단계 뒤): RV2 퇴장 후 잠금 ─────────────────────────────

/**
 * (RV2 — D5 '마지막 퇴장 뒤 조작 불가') 지금 커서가 잠겼을 때(마지막 퇴장 뒤 — 커서 상태 locked)의 이유 문구.
 * 잠긴 커서에서는 어느 박을 열어 보든(지난 박 포함) 계획·커서를 바꾸지 않는다 — 고치려면 되감기·리허설 복원으로 잠기기 전 박으로 간다.
 * '무대 입력 잠김'으로 시작한다(행동 바가 🔒 를 붙이고, D5-UI-5 가 '잠김'을 본다).
 */
export function cursorLockText(lastExitBeat: number | null): string {
  if (lastExitBeat === null || !Number.isFinite(lastExitBeat)) return '무대 입력 잠김 — 마지막 퇴장 뒤라 지난 박 계획도 읽기만 할 수 있습니다';
  const before = Math.max(0, lastExitBeat - 1);
  return `무대 입력 잠김 — ${lastExitBeat}박 마지막 퇴장 뒤라 지난 박 계획도 읽기만 할 수 있습니다. 고치려면 ⏮ 되감기·‘리허설 복원’으로 ${before}박 이전으로 돌아가세요`;
}

/** 계획 박이 앞으로 잠길 박일 때(지금 커서는 아직 잠기지 않음 — 기존 문구) */
export const PLAN_BEAT_LOCK_TEXT = '무대 입력 잠김 — 장치가 공연을 이어갑니다';

/**
 * (RV2) 계획 편집을 막는 이유(null = 편집 가능). 우선순위: 불러오는 중 > 재생 중 > 지금 커서 잠김(지난 박을 열어 봐도) > 계획 박 잠김.
 * 15단계까지는 계획 박의 시작 상태만 봐서(lockedAt(planBeat)), 43박에 잠긴 커서에서 '이전 박 계획'으로 43박을 열면 그 박 시작(42박 끝)이
 * 잠기기 전이라 예약 삭제·바꾸기가 열렸고, 지우면 42박으로 되감겨 퇴장이 취소됐다(독립 검수 lock.py).
 * 명시적 시간 조작(되감기·리허설 복원·처음부터 관람)은 이 함수와 무관하게 늘 허용 — 그 뒤 커서가 잠기기 전이면 다시 편집할 수 있다.
 */
export function planEditBlock(o: {
  loading: string | null;
  playing: boolean;
  cursorLocked: boolean;
  lastExitBeat: number | null;
  planBeatLocked: () => boolean;
}): string | null {
  if (o.loading) return o.loading;
  if (o.playing) return '재생 중 — 정지하면 계획할 수 있습니다';
  if (o.cursorLocked) return cursorLockText(o.lastExitBeat);
  if (o.planBeatLocked()) return PLAN_BEAT_LOCK_TEXT;
  return null;
}

// ───────────────────────────── 재검수(1864b0b) RV9·RV10: 잠긴 실패 화면 안내·실패 중 이어하기 ─────────────────────────────

/**
 * (RV9) 리허설 복원 창이 처음 고르는 박 — play.ts openRestore 의 기본값 계산과 같은 식.
 * defaultBeat = 창을 연 곳이 넘긴 박(실패 패널 = 그 실패 박, 메뉴 = 커서+1, 잠금 칩 = 마지막 퇴장 박 — 재재검수 O-112: 실패 패널·결과 창의 'N박 보기'로
 * 연 같은 커서면 그 실패 박(lockRestoreTarget); 없으면 커서) → 그 직전 박(커서 이하).
 * 지금 커서가 잠겼으면(lockAt = 마지막 퇴장 박) 잠기기 전 박(lockAt−1)을 넘지 않는다(RV2 — 복원한 뒤 바로 고칠 수 있게).
 */
export function restoreDefaultBeat(defaultBeat: number | undefined, cursor: number, lockAt: number | null): number {
  const max = Math.max(0, cursor);
  let pick = Math.max(0, Math.min(max, (defaultBeat ?? cursor) - 1));
  if (lockAt !== null) pick = Math.min(pick, Math.max(0, lockAt - 1));
  return pick;
}

/** 실패 원인 패널 꼬리 문구(잠기지 않은 커서 — 'N박 보기'에서 그 박 계획을 바로 고칠 수 있음) */
export const FAIL_TAIL_TEXT = '‘N박 보기’를 누르면 그 박의 세부 자세(누락·돌출·노출 표시)를 보고 그 배우의 그 박 계획을 바로 고칠 수 있습니다.';

/**
 * (RV9) 실패 원인 패널 꼬리 문구. 지금 커서가 잠겼으면(마지막 퇴장 뒤 — RV2) 'N박 보기'는 그 박 계획을 읽기만 하므로(jumpTo 안내 '…읽기만 — 고치려면
 * ‘{D}박으로 복원…’', 행동 바 잠금 칩 '↺ {D}박으로 복원…' — 재재검수 O-112: 이 패널에서 'N박 보기'를 거치면 D 는 이 꼬리의 기본 박과 같다, lockRestoreTarget)
 * 실제 버튼 순서 '원인 확인(N박 보기) → 복원(↺ 리허설 복원…) → 수정'을 알린다.
 * restoreBeat = 이 패널의 '↺ 리허설 복원…'이 여는 창의 기본 박(restoreDefaultBeat(패널 박, 커서, 마지막 퇴장 박)) — 지금 실패 박의 패널이면 L−1.
 * 잠기지 않았으면 15단계까지의 문구 그대로(FAIL_TAIL_TEXT).
 */
export function failTailText(o: { locked: boolean; lastExitBeat: number | null; restoreBeat: number }): string {
  if (!o.locked) return FAIL_TAIL_TEXT;
  const L = o.lastExitBeat !== null && Number.isFinite(o.lastExitBeat) ? `${o.lastExitBeat}박 ` : '';
  return `🔒 ${L}마지막 퇴장 뒤라 무대 입력이 잠겨 있습니다. ‘N박 보기’로 원인을 확인한 뒤 ‘↺ 리허설 복원…’(기본 ${Math.max(0, o.restoreBeat)}박)으로 돌아가 그 박 계획을 고치세요.`;
}

/**
 * (RV10) '계속하기'로 저장 커서 C 에 이어 열 때 되살릴 실패 표시. failedAt(b) = b박 보고에 실패가 있나(판정 캐시 — C 까지 계산된 뒤).
 * - panel: C 가 끝 박 전(0 < C < total)이고 C 박에 실패가 있으면 C — 그 박에서 '한 박'으로 실패에 닿았을 때와 같은 실패 원인 패널을 다시 띄운다.
 *   끝 박(C = total)은 결과 창이 먼저다(RV5 resultDue — 결과 창의 '✕ {첫 실패 박}박 실패 원인 보기'로 패널에 간다).
 * - last: C 이하에서 가장 늦게 실패한 박(검사 막대의 '{b}박 실패 원인 다시 보기' — 세션 안에서는 실패 패널을 띄울 때 정해진다). 없으면 null.
 * 새로고침하면 실패 확인 집합(failAck)은 비므로 C 박 패널은 그 박 실패 전부로 다시 뜬다(세션 안 '한 박'으로 처음 닿았을 때와 같음).
 */
export function resumeFailBeats(cursor: number, total: number, failedAt: (beat: number) => boolean): { panel: number | null; last: number | null } {
  const c = Math.max(0, Math.min(Math.floor(cursor), total));
  let last: number | null = null;
  for (let b = c; b >= 1; b--) {
    if (failedAt(b)) {
      last = b;
      break;
    }
  }
  return { panel: c >= 1 && c < total && last === c ? c : null, last };
}

// ───────────────────────────── 독립 검수 수정(15단계 뒤): RV5 마지막 박의 결과 창·'다음 무대' ─────────────────────────────

/**
 * (RV5) 마지막 박에 와서 결과 창을 (다시) 띄울지. 결과 창은 한 번 띄우면 resultShown 으로 막아 두는데,
 * 커서가 마지막 박 아래로 내려가면(처음부터 관람·되감기·복원·안내 다시 보기 — 어느 길이든) 다시 띄울 수 있게 풀린다(resultRearm).
 * 실패 패널을 띄운 박이면(새 실패) 그쪽이 먼저다.
 */
export function resultDue(cursor: number, total: number, resultShown: boolean, freshFailure = false): boolean {
  return !freshFailure && cursor >= total && !resultShown;
}

/** (RV5) 커서가 움직인 뒤 resultShown 을 풀지: 마지막 박 아래로 내려가면 다음에 마지막 박에 닿을 때 결과 창을 다시 띄운다 */
export function resultRearm(cursor: number, total: number): boolean {
  return cursor < total;
}

// ───────────────────────────── 재검수(1864b0b) RV6·RV7: 리허설 복원 창을 닫은 뒤 돌아갈 곳·모달 창과 재생 ─────────────────────────────

/**
 * (RV6) 리허설 복원 창을 연 화면. 결과 창('↺ 리허설 복원…')·실패 원인 패널(그 박 — '↺ 리허설 복원…')·메뉴('↺ 리허설 복원…')·
 * 잠금 이유('↺ N박으로 복원…' — 겹침 창 없이 연 곳).
 */
export type RestoreOrigin = { kind: 'result' } | { kind: 'fail'; beat: number } | { kind: 'menu' } | { kind: 'lock' };

/**
 * (RV6) 복원 창을 여는 순간 떠 있던 창으로 연 화면을 정한다: 실패 원인 패널이 떠 있으면(failBeat ≠ null) 그 박의 패널,
 * 결과 창이 떠 있으면 결과 창, 그 밖에는 잠금 이유 버튼(why='lock')이면 'lock', 아니면 'menu'.
 * 떠 있던 창이 먼저다 — 비모달 실패 패널을 연 채 뒤 화면의 잠금 이유 버튼으로 열어도 취소하면 그 패널로 돌아간다(연 화면 그대로).
 */
export function restoreOrigin(o: { failBeat: number | null; resultOpen: boolean; why: 'fail' | 'lock' }): RestoreOrigin {
  if (o.failBeat !== null) return { kind: 'fail', beat: o.failBeat };
  if (o.resultOpen) return { kind: 'result' };
  return o.why === 'lock' ? { kind: 'lock' } : { kind: 'menu' };
}

/**
 * (RV6) 복원 창을 닫은 뒤 다시 띄울 창.
 * - 확정('↺ 이 박으로 복원'): 복원한 커서가 마지막 박이면 결과 창(resultDue 와 같은 기준 — 한 박·재생으로 닿은 것과 같은 창), 아니면 없음.
 * - 취소('취소'·Esc·바깥 탭): 연 화면으로 — 결과 창에서 열었으면 그 결과 창(커서가 아직 마지막 박일 때), 실패 패널에서 열었으면 그 박의 패널
 *   (커서가 아직 그 박 이상일 때 — 낡은 패널은 다시 열지 않음, failPanelStale), 메뉴·잠금 이유에서 열었으면 없음(닫기만 — 초점은 연 요소로).
 */
export function restoreReturn(origin: RestoreOrigin, o: { confirmed: boolean; cursor: number; total: number }): 'result' | 'fail' | null {
  if (o.confirmed || origin.kind === 'result') return resultDue(o.cursor, o.total, false) ? 'result' : null;
  if (origin.kind === 'fail') return failPanelStale(origin.beat, false, o.cursor) ? null : 'fail';
  return null;
}

/**
 * (RV7) 겹침 창을 열 때 연속 재생을 멈출지: 모달 창(메뉴·리허설 복원·내보내기·소개·결과)은 연 동안 시계를 세운다 — 박을 고르거나 읽는 동안
 * 박이 넘어가 마지막 박 결과 창·실패 패널이 그 창을 덮지 않게. 닫아도 재생을 다시 시작하지 않는다(사용자가 '재생'을 다시 누름).
 * 비모달 실패 원인 패널은 재생이 이미 멈춘 뒤에 뜨므로 해당 없음.
 */
export function overlayPauses(modal: boolean, playing: boolean): boolean {
  return modal && playing;
}

// ───────────────────────────── 재검수(1864b0b) RV6 보강: 결과 창을 Esc·바깥 탭으로 닫은 뒤 '🏁 결과' 다시 열기 ─────────────────────────────

/**
 * (RV6 보강) 진행 조작 줄의 '🏁 결과'(결과 다시 보기, btn-result-reopen)를 보일지.
 * 결과 창은 모달이라 Esc·바깥 탭으로 닫힌다(접근성 — 그 길은 그대로). 닫으면 커서는 마지막 박에 남고 한 박·재생은 비활성이라
 * 결과·'다음 무대'로 돌아갈 화면 길이 없었다(1864b0b·1ba1c57 — 휴대폰은 카드 바깥을 탭하기 쉽다). 그 상태에서만 보인다:
 * 커서가 마지막 박이고(total > 0), 결과 창이 떠 있지 않고, 다른 모달 창(메뉴·리허설 복원·내보내기·소개)도 없을 때.
 * 비모달 실패 원인 패널은 막지 않는다(마지막 박 실패 패널·결과 창 '✕ {b}박 실패 원인 보기'로 연 패널에서도 결과로 돌아갈 수 있게).
 * 누르면 showResult() — 한 박·재생으로 닿은 것과 같은 결과 창(성공이면 '다음 무대', 실패면 첫 실패 원인·'✕ {b}박 실패 원인 보기'), 초점은 그 창의 첫 버튼.
 * 보이는 동안 play.ts 는 그때 늘 비활성인 '재생'을 숨기고 그 자리에 둔다(진행 조작 줄 대상 수 그대로 — 360px 에서도 한 줄).
 */
export function resultReopenVisible(cursor: number, total: number, resultOpen: boolean, modalOpen: boolean): boolean {
  return total > 0 && cursor >= total && !resultOpen && !modalOpen;
}

// ───────────────────────────── 재재검수(a97aae9) O-112·O-115: 잠긴 커서의 'N박 보기' — 실패 맥락 복원 박·잠금 칩·초점 ─────────────────────────────

/**
 * (O-112) 실패 맥락: 잠긴 커서 C(마지막 퇴장 L)에서 실패 원인 패널(패널 박 F) 또는 결과 창 첫 실패 줄(그 실패 박 F)의 'N박 보기'로 박을 열었을 때 기억하는 것.
 * restoreBeat D = restoreDefaultBeat(F, C, L) — 그 패널 꼬리 '(기본 D박)'·패널 '↺ 리허설 복원…'(결과 창이면 결과 창 '↺ 리허설 복원…') 기본값과 같은 식.
 * 같은 실패에 패널은 D, 보기 뒤 잠금 칩은 L−1 로 두 숫자를 보이던 것(main-late-dul 50박 35박 패널: 34 ↔ 42)을 한 숫자로 맞춘다.
 */
export interface LockedFailContext {
  /** 'N박 보기'를 누른 실패 패널의 박(결과 창이면 첫 실패 박) */
  failBeat: number;
  /** 맥락을 만든 커서 */
  cursor: number;
  /** 그때 마지막 퇴장 박(잠금 박) */
  lockAt: number;
  /** 그 패널 복원 기본 박 D */
  restoreBeat: number;
}

/**
 * (O-112) 'N박 보기'를 누른 순간의 실패 맥락. 실패 박이 없거나(실패 맥락 없는 보기) 커서가 잠기지 않았으면(lockAt null) null —
 * 잠기지 않은 커서는 그 박을 바로 고칠 수 있어 기억할 것이 없다.
 */
export function lockedFailContext(failBeat: number | null | undefined, cursor: number, lockAt: number | null): LockedFailContext | null {
  if (failBeat === null || failBeat === undefined || !Number.isFinite(failBeat)) return null;
  if (lockAt === null || !Number.isFinite(lockAt) || !Number.isFinite(cursor)) return null;
  return { failBeat, cursor, lockAt, restoreBeat: restoreDefaultBeat(failBeat, cursor, lockAt) };
}

/**
 * (O-112) 기억한 실패 맥락을 지금도 쓸 수 있나: 같은 커서·같은 잠금 박일 때만(커서가 바뀌면 — 복원·되감기·goto·한 박 — 쓰지 않음).
 * play.ts 는 커서·계획이 바뀌는 알림마다 맥락을 지우고, 쓸 때마다 이 비교로 한 번 더 막는다.
 */
export function lockedFailContextValid(ctx: LockedFailContext | null, cursor: number, lockAt: number | null): ctx is LockedFailContext {
  return !!ctx && lockAt !== null && ctx.cursor === cursor && ctx.lockAt === lockAt;
}

/**
 * (O-112) 행동 바 잠금 칩 '↺ {D}박으로 복원…'(btn-lock-restore)이 여는 리허설 복원 창.
 * - from: openRestore(from, 'lock') 에 넘길 박 — 쓸 수 있는 실패 맥락이 있으면 그 실패 박 F, 없으면 마지막 퇴장 박 L(RV2 그대로)
 * - beat: 창 기본값 D = restoreDefaultBeat(from, 커서, L) — 맥락이 있으면 그 패널 꼬리 '(기본 D박)'과 같고, 없으면 L−1
 * - fromFail: 실패 맥락을 썼나
 * 잠금 이유 본문 cursorLockText('…{L−1}박 이전으로 돌아가세요')는 그대로다(D ≤ L−1 이라 참).
 */
export function lockRestoreTarget(ctx: LockedFailContext | null, cursor: number, lockAt: number): { from: number; beat: number; fromFail: boolean } {
  const fromFail = lockedFailContextValid(ctx, cursor, lockAt);
  const from = fromFail ? ctx.failBeat : lockAt;
  return { from, beat: restoreDefaultBeat(from, cursor, lockAt), fromFail };
}

/** (O-112) 잠금 칩 보이는 글 — '↺ {D}박으로 복원…' */
export function lockRestoreText(restoreBeat: number): string {
  return `↺ ${Math.max(0, restoreBeat)}박으로 복원…`;
}

/**
 * (O-115) 잠금 칩의 접근 가능한 이름. 보이는 글의 낱말('{D}박으로 복원…' — 아이콘 ↺ 말고)을 맨 앞에 그대로 두고(WCAG 2.5.3 이름 속 라벨 — 음성 조작 '34박으로 복원'),
 * 리허설 복원 창을 연다는 것과 복원하면 보던 박(행동 바의 계획 박 planBeat)·배우의 계획을 고칠 수 있다는 것을 담는다.
 * 보던 박이 마지막 퇴장 박 L 뒤면(planBeat > L) D 로 복원해도 그 박은 예측 잠금(PLAN_BEAT_LOCK_TEXT)이라 바로 고칠 수 없으므로 L 박 퇴장 전 계획을 고친다고 밝힌다.
 * gone(그 박 시작에 그 배우가 이미 퇴장 — 행동 바 '이미 퇴장했습니다'와 같은 판단)이면 복원해도 그 박 계획은 고칠 수 없으므로 퇴장 전 박을 고친다고 밝힌다(O-123).
 */
export function lockRestoreLabel(o: { restoreBeat: number; planBeat: number; actorName: string; lockAt: number; gone?: boolean }): string {
  const d = Math.max(0, o.restoreBeat);
  const who = `${o.planBeat}박 ${o.actorName}`.trim();
  const head = `${d}박으로 복원… — 리허설 복원 창을 엽니다.`;
  if (o.planBeat > o.lockAt) return `${head} 복원하면 ${o.lockAt}박 마지막 퇴장 전 계획을 고칠 수 있습니다(보던 ${who} — 그 퇴장 뒤 박)`;
  // O-123: 그 박 시작에 그 배우가 이미 퇴장했으면(복원해도 계획은 그대로라 여전히 퇴장 뒤) 그 박 계획을 고친다고 약속하지 않는다
  if (o.gone) return `${head} 복원하면 ${o.actorName} 퇴장 전 박의 계획을 고칠 수 있습니다(보던 ${who} — 이미 퇴장한 뒤)`;
  return `${head} 복원하면 ${who} 계획을 고칠 수 있습니다`;
}

/**
 * (O-112) 잠긴 커서에서 'N박 보기'로 배우의 박을 열었을 때 행동 바 머리줄 안내(flash) — '{b}박 {배우}: {L}박 마지막 퇴장 뒤라 읽기만 — 고치려면 ‘{D}박으로 복원…’'.
 * D 는 잠금 칩과 같은 박(lockRestoreTarget — 실패 맥락이 있으면 그 패널 기본값, 없으면 L−1). 글 모양은 RV9 그대로.
 */
export function lockedJumpText(o: { beat: number; actorName: string; lockAt: number; restoreBeat: number }): string {
  return `${o.beat}박 ${o.actorName}: ${o.lockAt}박 마지막 퇴장 뒤라 읽기만 — 고치려면 ‘${Math.max(0, o.restoreBeat)}박으로 복원…’`;
}

/**
 * (O-115) 다시 그리기 전 초점을 기억해 다시 그린 뒤 돌려줄지(play.ts captureFocus). 지금까지는 키보드 초점(:focus-visible)이거나 다음 단계 의도가 있을 때만이었다.
 * 잠금 칩(btn-lock-restore)은 마우스·터치로 'N박 보기'를 눌러 초점을 받았어도 지킨다 — 안내 flash 가 끝나거나 다른 알림으로 행동 바를 다시 그리면
 * 그 버튼이 새로 만들어져 초점이 BODY 로 떨어지기 때문(같은 testid 로 다시 둠).
 */
export function keepFocusOnRedraw(o: { keyboard: boolean; intent: boolean; testid: string | null }): boolean {
  return o.keyboard || o.intent || o.testid === 'btn-lock-restore';
}

/**
 * (O-115) 잠긴 커서에서 'N박 보기'(jumpTo) 뒤 다시 그린 행동 바에서 초점을 둘 곳.
 * - 배우가 있는 줄(행동 바를 읽기 전용으로 엶): 'lockRestore'(잠금 칩) — 키보드·마우스·터치 모두
 * - 잠기지 않은 커서: 키보드면 'cats'(분류 버튼 — 지금 그대로), 아니면 없음
 * - 배우 없는 줄: 없음
 * guard = 잠긴 커서의 보기라 다시 그린 뒤 초점이 BODY 면 진행 조작 줄 버튼(controlButton)으로 대체할지 — 칩을 못 찾았거나 배우 없는 줄.
 */
export function jumpFocusPlan(o: { locked: boolean; hasActor: boolean; keyboard: boolean }): { intent: FocusIntent | null; guard: boolean } {
  if (o.locked) return { intent: o.hasActor ? 'lockRestore' : null, guard: true };
  return { intent: o.keyboard && o.hasActor ? 'cats' : null, guard: false };
}
