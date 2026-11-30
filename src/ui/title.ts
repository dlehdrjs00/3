/** 첫 화면: 제목·소개, '첫 리허설' / '계속하기' / 무대 선택 */
import { clockLabel } from '../core';
import type { LevelData } from '../core/types';
import { STEP_KEY_TEXT } from './a11y';
import { h } from './dom';
import type { SaveStore } from './save';

export interface TitleHost {
  store: SaveStore;
  levels: LevelData[];
  startFirst(): void;
  resume(): void;
  open(levelId: string): void;
}

export function buildTitle(host: TitleHost): HTMLElement {
  const { store, levels } = host;
  const data = store.data;
  const first = levels.find((l) => l.kind === 'rehearsal') ?? levels[0];
  const last = data.lastLevelId ? levels.find((l) => l.id === data.lastLevelId) : undefined;
  const lastSlot = last ? data.levels[last.id] : undefined;

  const btnFirst = h(
    'button',
    { class: 'btn big primary', type: 'button', 'data-testid': 'btn-first', disabled: !first },
    h('span', { class: 'ico' }, '🎭'),
    h('span', null, h('b', null, '첫 리허설'), h('small', null, first ? `${first.title} · 안내 포함` : '무대 없음')),
  );
  btnFirst.addEventListener('click', () => host.startFirst());

  const canResume = !!(last && lastSlot);
  const btnCont = h(
    'button',
    {
      class: 'btn big',
      type: 'button',
      'data-testid': 'btn-continue',
      disabled: !canResume,
      'aria-describedby': 'continue-desc',
    },
    h('span', { class: 'ico' }, '⏯'),
    h(
      'span',
      null,
      h('b', null, '계속하기'),
      h(
        'small',
        { id: 'continue-desc' },
        canResume && last && lastSlot
          ? `${last.title} · ${lastSlot.cursorBeat}박(${clockLabel(last, lastSlot.cursorBeat)})에서 이어서`
          : '저장된 기록 없음 — 첫 리허설부터',
      ),
    ),
  );
  btnCont.addEventListener('click', () => {
    if (canResume) host.resume();
  });

  const sorted = [...levels].sort((a, b) => a.order - b.order);
  const list = h(
    'ol',
    { class: 'stage-list', 'aria-label': '무대 선택' },
    sorted.map((lv, i) => {
      const slot = data.levels[lv.id];
      const cleared = slot?.cleared === true;
      const b = h(
        'button',
        { class: `stage${cleared ? ' cleared' : ''}`, type: 'button', 'data-testid': `stage-${lv.id}` },
        h('span', { class: 'stage-no' }, String(i + 1)),
        h(
          'span',
          { class: 'stage-body' },
          h('b', null, lv.title),
          h('small', null, `${lv.kind === 'main' ? '종합 무대' : '리허설'} · ${lv.totalBeats}박${lv.subtitle ? ' · ' + lv.subtitle : ''}`),
          slot && slot.cursorBeat > 0 ? h('small', { class: 'prog' }, `${slot.cursorBeat}박까지 진행`) : null,
        ),
        h('span', { class: `stage-badge ${cleared ? 'ok' : ''}` }, cleared ? '✓ 클리어' : '○ 미클리어'),
      );
      b.addEventListener('click', () => host.open(lv.id));
      return h('li', null, b);
    }),
  );

  return h(
    'div',
    { class: 'title-screen', 'data-testid': 'title' },
    h(
      'header',
      { class: 'title-hero' },
      h('div', { class: 'hero-art', 'aria-hidden': 'true' }, h('span', { class: 'dragon' }), h('span', { class: 'bus' }, '🚌')),
      h('h1', { tabindex: '-1', 'data-testid': 'title-heading' }, '용은 8시 57분 막차를 탄다'),
      h(
        'p',
        { class: 'lede' },
        '그림자 인형극 무대 뒤. 용의 턱을 연기하던 막내가 빨래집게에 역할을 넘기고, 날개 그림자에 숨어 막차를 타야 한다.',
      ),
      h('p', { class: 'muted small' }, '겹쳐 놓고 손을 빼는 순간을 직접 만드세요. 게임은 계획하는 동안 멈춰 있습니다.'),
    ),
    h('div', { class: 'title-actions' }, btnFirst, btnCont),
    h('h2', { class: 'sec' }, '무대 선택'),
    list,
    store.available ? null : h('p', { class: 'warn-box', role: 'status' }, '이 브라우저에서는 저장할 수 없습니다 — 새로고침하면 진행이 사라집니다.'),
    h('footer', { class: 'title-foot muted small' }, `조작: 탭·드래그 · 키보드 1/2/3 배우 · 화살표 대상 · Enter 확정 · ${STEP_KEY_TEXT} · P 재생 · Backspace 되감기 · 무대 첫 Tab = 행동 바로 건너뛰기`),
  );
}
