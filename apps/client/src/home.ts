/**
 * 홈: 방 만들기 · 초대 코드로 들어가기(6자) · 60초 혼자 연습 · 무료어/이동어 예시 · 종료·삭제 시점.
 */
import { CURRENT_DICT_VERSION } from '../../../packages/word-mass/src/dict/registry.ts';
import { announce, h, replaceChildren, setLiveText } from './dom.ts';
import { dictDefFor } from './lex.ts';
import { CONNECT_TIMEOUT_MS, connection, type ConnStatus } from './net.ts';
import { reasonFromError, reasonText } from './reasons.ts';
import { allSeats, clearCards, loadCards, saveSeat } from './storage.ts';
import { appBar, freePolicyTable, movingExamples, NO_ACCOUNT_LINE, RULE_LINE, timingNote } from './ui.ts';

const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

export function normalizeCodeInput(s: string): string {
  return s.replace(/[\s-]+/g, '').toUpperCase().slice(0, 6);
}

/** 연결을 기다리는 동안의 문장(15초 안에 안 되면 실패 화면·안내로 바뀐다) */
export const CONNECTING_TEXT = `서버에 연결하는 중이에요(${Math.round(CONNECT_TIMEOUT_MS / 1000)}초 안에 안 되면 알려 드려요).`;

/**
 * 요청을 기다리는 동안 보일 연결 상태 문장(홈·입장 화면 공용, C1).
 * '연결 중'과 '재연결 대기'는 한 상태로 보고 같은 문장을 돌려준다: 시도마다 role=status 문장이 바뀌어
 * 화면 낭독기가 다시 읽지 않게(N1, 방 연결 배너 C8과 같은 기준).
 */
export function pendingConnText(s: ConnStatus, openText: string): string {
  return s.state === 'open' ? openText : CONNECTING_TEXT;
}

export function mountHome(root: HTMLElement): () => void {
  const def = dictDefFor(CURRENT_DICT_VERSION);
  const conn = connection();
  const status = h('p', { class: 'form-status', role: 'status', 'aria-live': 'polite' });
  let alive = true;
  /** 화면을 떠나면 아직 보내지 못한 방 만들기를 취소한다(나중에 연결이 돌아와도 실행되지 않게) */
  const abort = new AbortController();
  let offStatus: (() => void) | null = null;
  /** 상태 문단(role=status)은 스스로 읽히므로 announce()로 다시 알리지 않는다(N1) */
  const setStatus = (text: string, again = false): void => setLiveText(status, text, again);

  const createBtn = h('button', { type: 'button', class: 'btn primary big' }, '방 만들기');
  createBtn.addEventListener('click', async () => {
    if (createBtn.getAttribute('aria-disabled') === 'true') return;
    // 누르는 동안 포커스를 잃지 않도록 disabled 대신 aria-disabled(C6)
    createBtn.setAttribute('aria-disabled', 'true');
    offStatus?.();
    offStatus = conn.onStatus((st) => setStatus(pendingConnText(st, '방을 만드는 중…')));
    try {
      const r = await conn.create({}, { signal: abort.signal });
      if (!alive) return;
      saveSeat({ roomId: r.roomId, seatId: r.seatId, reconnectKey: r.reconnectKey, code: (r.view as { code?: string }).code ?? '' });
      location.hash = `#/room/${r.roomId}`;
    } catch (e) {
      if (!alive) return;
      offStatus?.();
      offStatus = null;
      setStatus(reasonText(reasonFromError(e)), true);
      createBtn.removeAttribute('aria-disabled');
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
      setStatus('초대 코드는 6자예요(0·O·1·I·L 제외). 다시 확인해 주세요.', true);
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
    try {
      drawCards(cards);
    } catch (e) {
      // 저장 값이 어떻든 홈은 그린다(C12)
      console.warn('[홈] 저장한 낱말 카드를 그리지 못했어요', e);
      cardsBox.hidden = true;
    }
  };
  const drawCards = (cards: ReturnType<typeof loadCards>): void => {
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
      h(
        'section',
        { class: 'card' },
        h('h2', null, '끝과 삭제'),
        timingNote(),
        h('p', { class: 'hint end-hint' }, '대화가 시작되면 누구든 언제든 대화 화면 위쪽(남은 시간 옆)의 [지금 끝내기]로 바로 끝낼 수 있어요. 남은 1분에는 안내만 하고 막지 않아요.'),
      ),
      cardsBox,
    ),
  );
  replaceChildren(root, page);
  return () => {
    alive = false;
    offStatus?.();
    abort.abort();
  };
}
