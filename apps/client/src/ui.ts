/**
 * 여러 화면이 같이 쓰는 조각: 윗줄, 움직임 줄이기 토글, 무료 정책 표, 이동어 예시, 종료·삭제 시점 안내.
 */
import type { DictDef } from '../../../packages/word-mass/src/contracts.ts';
import { h } from './dom.ts';
import { loadReduceMotion, saveReduceMotion } from './storage.ts';

// ------------------------------------------------------------------ 움직임 줄이기

let reduceMotionPref = loadReduceMotion();
const motionListeners = new Set<(v: boolean) => void>();

export function reduceMotionSetting(): boolean {
  return reduceMotionPref;
}

/** 시스템 설정(prefers-reduced-motion) 또는 이 기기 토글 */
export function reducedMotion(): boolean {
  if (reduceMotionPref) return true;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function setReduceMotion(v: boolean): void {
  reduceMotionPref = v;
  saveReduceMotion(v);
  document.documentElement.classList.toggle('reduce-motion', v);
  for (const fn of motionListeners) fn(v);
}

document.documentElement.classList.toggle('reduce-motion', reduceMotionPref);

export function motionToggle(): HTMLElement {
  const box = h('input', { type: 'checkbox', class: 'toggle-input', checked: reduceMotionPref });
  box.addEventListener('change', () => setReduceMotion(box.checked));
  const sync = (v: boolean): void => {
    box.checked = v;
  };
  motionListeners.add(sync);
  return h('label', { class: 'toggle' }, box, h('span', null, '움직임 줄이기'));
}

// ------------------------------------------------------------------ 윗줄

export function appBar(...extra: HTMLElement[]): HTMLElement {
  return h(
    'header',
    { class: 'app-bar' },
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, '●○'), ' 말의 질량 보존 메신저'),
    h('div', { class: 'bar-extra' }, ...extra, motionToggle()),
  );
}

// ------------------------------------------------------------------ 규칙 안내

export const RULE_LINE = '모든 이동 낱말은 각자 1개씩. 보내면 상대 주머니로 건너가고, 상대가 다시 써야 돌아옵니다.';
export const TIMING_LINE = '둘 다 시작을 누르면 서버 기준 20분. 끝나면 원문은 즉시 삭제, 집계 영수증은 24시간 뒤 삭제';
export const NO_ACCOUNT_LINE = '계정·가입 없음, 현금·점수 없음.';

/** 무료 정책 표: freePolicy 의 범주·설명·예시·notes 전부 */
export function freePolicyTable(def: DictDef, compact = false): HTMLElement {
  const fp = def.freePolicy;
  const rows = fp.categories.map((c) =>
    h(
      'tr',
      null,
      h('th', { scope: 'row' }, `○ ${c.label}`),
      compact ? null : h('td', { 'data-label': '설명' }, c.description),
      h('td', { class: 'ex', 'data-label': '예시' }, c.examples.join(' · ')),
    ),
  );
  return h(
    'div',
    { class: 'policy' },
    h(
      'div',
      { class: 'table-wrap' },
      h(
        'table',
        { class: 'policy-table stack' },
        h('caption', null, `무료 정책(${fp.version}) — 잔액 없이 마음껏 쓰는 말`),
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, '범주'), compact ? null : h('th', { scope: 'col' }, '설명'), h('th', { scope: 'col' }, '예시'))),
        h('tbody', null, rows),
      ),
    ),
    fp.notes.length ? h('ul', { class: 'policy-notes' }, fp.notes.map((n) => h('li', null, n))) : null,
  );
}

/** 이동어 예시: 저녁·기다리다·미안·사랑 + 예문 */
export const EXAMPLE_MOVING = ['저녁', '기다리다', '미안', '사랑'];

export function movingExamples(def: DictDef): HTMLElement {
  const items = EXAMPLE_MOVING.map((id) => def.moving.find((m) => m.id === id))
    .filter((m): m is NonNullable<typeof m> => !!m)
    .map((m) =>
      h(
        'li',
        { class: 'example-item' },
        h('span', { class: 'chip st-use' }, `● ${m.headword}`),
        h('span', { class: 'example-text' }, m.examples.map((e) => `“${e}”`).join(' · ')),
        h('small', { class: 'gloss' }, m.gloss),
      ),
    );
  return h(
    'div',
    { class: 'examples' },
    h('ul', { class: 'example-list' }, items),
    h('p', { class: 'hint' }, '이동어를 한 번 쓸 때마다 1개가 상대 주머니로 건너가요. 부정·인용도 셉니다("사랑 안 해"도 [사랑] 1개).'),
  );
}

export function timingNote(): HTMLElement {
  return h('p', { class: 'timing' }, h('span', { 'aria-hidden': 'true' }, '◷ '), TIMING_LINE, '.');
}
