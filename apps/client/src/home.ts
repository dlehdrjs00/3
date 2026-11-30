/**
 * 홈: 방 만들기 · 초대 코드로 들어가기(6자) · 60초 혼자 연습 · 무료어/이동어 예시 · 종료·삭제 시점.
 */
import { CURRENT_DICT_VERSION } from '../../../packages/word-mass/src/dict/registry.ts';
import { announce, h, replaceChildren } from './dom.ts';
import { dictDefFor } from './lex.ts';
import { connection } from './net.ts';
import { reasonFromError, reasonText } from './reasons.ts';
import { allSeats, clearCards, loadCards, saveSeat } from './storage.ts';
import { appBar, freePolicyTable, movingExamples, NO_ACCOUNT_LINE, RULE_LINE, timingNote } from './ui.ts';

const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

export function normalizeCodeInput(s: string): string {
  return s.replace(/[\s-]+/g, '').toUpperCase().slice(0, 6);
}

export function mountHome(root: HTMLElement): () => void {
  const def = dictDefFor(CURRENT_DICT_VERSION);
  const status = h('p', { class: 'form-status', 'aria-live': 'polite' });

  const createBtn = h('button', { type: 'button', class: 'btn primary big' }, '방 만들기');
  createBtn.addEventListener('click', async () => {
    createBtn.disabled = true;
    status.textContent = '방을 만드는 중…';
    try {
      const r = await connection().create({});
      saveSeat({ roomId: r.roomId, seatId: r.seatId, reconnectKey: r.reconnectKey, code: (r.view as { code?: string }).code ?? '' });
      location.hash = `#/room/${r.roomId}`;
    } catch (e) {
      status.textContent = reasonText(reasonFromError(e));
      createBtn.disabled = false;
    }
  });

  const codeInput = h('input', {
    type: 'text',
    id: 'join-code',
    class: 'code-input',
    inputmode: 'text',
    autocomplete: 'off',
    autocapitalize: 'characters',
    autocorrect: 'off',
    spellcheck: 'false',
    maxlength: '8',
    placeholder: '예: K7QX2M',
    'aria-describedby': 'join-help',
    enterkeyhint: 'go',
  });
  const joinBtn = h('button', { type: 'submit', class: 'btn big' }, '초대 코드로 들어가기');
  codeInput.addEventListener('input', () => {
    const v = normalizeCodeInput(codeInput.value);
    if (v !== codeInput.value) codeInput.value = v;
  });
  const joinForm = h(
    'form',
    { class: 'join-form', novalidate: true },
    h('label', { for: 'join-code', class: 'field-label' }, '초대 코드(6자)'),
    h('div', { class: 'join-row' }, codeInput, joinBtn),
    h('p', { id: 'join-help', class: 'hint' }, '영문 대문자와 숫자 6자예요. 0·O·1·I·L은 쓰지 않아요.'),
  );
  joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = normalizeCodeInput(codeInput.value);
    if (!CODE_RE.test(code)) {
      status.textContent = '초대 코드는 6자예요(0·O·1·I·L 제외). 다시 확인해 주세요.';
      announce(status.textContent);
      codeInput.focus();
      return;
    }
    location.hash = `#/join/${code}`;
  });

  const practiceBtn = h('a', { class: 'btn big', href: '#/practice' }, '60초 혼자 연습');

  // 이 기기에서 들어가 있던 방
  const seats = allSeats();
  const resumeList =
    seats.length > 0
      ? h(
          'section',
          { class: 'card resume' },
          h('h2', null, '이 기기에서 들어갔던 방'),
          h(
            'ul',
            { class: 'resume-list' },
            seats.map((s) => h('li', null, h('a', { class: 'btn small', href: `#/room/${s.roomId}` }, `코드 ${s.code} · 돌아가기`))),
          ),
          h('p', { class: 'hint' }, '끝난 방은 24시간 뒤 지워져요. 지워진 방은 열리지 않아요.'),
        )
      : null;

  // 저장한 낱말 카드
  const cardsBox = h('section', { class: 'card saved-cards' });
  const renderCards = (): void => {
    const cards = loadCards();
    if (cards.length === 0) {
      cardsBox.hidden = true;
      return;
    }
    cardsBox.hidden = false;
    replaceChildren(
      cardsBox,
      h('h2', null, '이 기기에 저장한 낱말 카드'),
      h(
        'ul',
        { class: 'card-list' },
        cards.slice(0, 5).map((c) =>
          h(
            'li',
            null,
            `${new Date(c.endedAt).toLocaleDateString('ko-KR')} · 움직인 낱말 ${c.lines.length}개 · `,
            c.lines
              .slice(0, 6)
              .map((l) => l.headword)
              .join(' · '),
          ),
        ),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn small ghost',
          onClick: () => {
            clearCards();
            renderCards();
            announce('저장한 낱말 카드를 지웠어요.');
          },
        },
        '저장한 카드 모두 지우기',
      ),
    );
  };
  renderCards();

  const freeSummary = def
    ? h(
        'ul',
        { class: 'free-summary' },
        def.freePolicy.categories.map((c) => h('li', null, h('span', { class: 'chip st-free' }, `○ ${c.label}`), ' ', c.examples.join(' · '))),
      )
    : null;

  const page = h(
    'div',
    { class: 'page home' },
    appBar(),
    h(
      'main',
      { id: 'main', tabindex: '-1', class: 'page-main' },
      h(
        'section',
        { class: 'hero' },
        h('h1', null, '말의 질량 보존 메신저'),
        h('p', { class: 'rule' }, RULE_LINE),
        h('p', { class: 'hint' }, NO_ACCOUNT_LINE),
      ),
      h('section', { class: 'card actions-card', 'aria-label': '시작하기' }, h('div', { class: 'big-actions' }, createBtn, practiceBtn), joinForm, status),
      resumeList,
      h(
        'section',
        { class: 'card' },
        h('h2', null, '무료어 — 마음껏 써요'),
        h('p', { class: 'hint' }, '조사·어미·대명사·응답 같은 말은 잔액이 없어요.'),
        freeSummary,
        def
          ? h(
              'details',
              { class: 'more' },
              h('summary', null, '무료 정책 표 전체 보기'),
              freePolicyTable(def),
            )
          : null,
      ),
      h('section', { class: 'card' }, h('h2', null, '이동어 — 쓰면 건너가요'), def ? movingExamples(def) : null),
      h('section', { class: 'card' }, h('h2', null, '끝과 삭제'), timingNote(), h('p', { class: 'hint' }, '누구든 언제든 [지금 끝내기]로 바로 끝낼 수 있어요. 남은 1분에는 안내만 하고 막지 않아요.')),
      cardsBox,
    ),
  );
  replaceChildren(root, page);
  return () => undefined;
}
