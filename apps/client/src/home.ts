/**
 * 홈: 방 만들기 · 초대 코드로 들어가기(6자) · 60초 혼자 연습 · 무료어/이동어 예시 · 종료·삭제 시점.
 *
 * 방 만들기(좌석 복구 계약 v2 R6·R7): 보내기 전에 보류 기록(요청 키)을 적는다. 응답을 잃으면(보낸 뒤 끊김) 이 화면이 있는 동안
 * 같은 키로 다시 보낸다. 15초 안에 다시 보내지 못해 결과를 모르면 기록을 남기고, 다시 누르면 **같은 기록·같은 키**로 보낸다
 * (같은 탭 연타도 같은 기록). 그래서 서버가 이미 만든 방이 있으면 새로 만들지 않고 그 방·좌석으로 간다.
 * 이 화면을 떠나면(의도한 떠남) 다시 보내지 않는다. 기록은 남아 다음 확인(앱 시작·홈·입장·종료 화면)에서 recover로 정리된다.
 * 홈을 열면 주인 없는 보류 기록을 확인해, 이미 앉아 있던 방을 찾으면 '이 기기에서 들어갔던 방' 목록에 더한다(자동 이동 없음).
 */
import { GAME_ID } from '../../../packages/word-mass/src/contracts.ts';
import { CURRENT_DICT_VERSION } from '../../../packages/word-mass/src/dict/registry.ts';
import { announce, h, replaceChildren, setLiveText } from './dom.ts';
import { dictDefFor } from './lex.ts';
import { CONNECT_TIMEOUT_MS, connection, type ConnStatus } from './net.ts';
import { CREATE_PURPOSE, ORPHAN_AFTER_MS, type PendingRecord } from './pending.ts';
import { reasonFromError, reasonText } from './reasons.ts';
import { sendSeatRequest, sweepRecords } from './seatreq.ts';
import { allSeats, clearCards, loadCards, storageAvailable } from './storage.ts';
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

/** 요청을 보낸 뒤 연결이 끊겨 다시 연결되기를 기다리는 동안(응답 유실 복구 중)의 문장 */
export const RESENDING_TEXT = '연결이 끊겼어요. 다시 연결되면 같은 요청으로 이어서 보내요(방이나 좌석이 둘 생기지 않아요).';

/**
 * 좌석 요청(create/join)을 기다리는 동안의 연결 문장. 이 요청을 기다리는 사이 연결이 한 번이라도 열렸으면(sawOpen) 끊긴 뒤에는
 * RESENDING_TEXT(같은 요청으로 이어서 보냄), 아니면 CONNECTING_TEXT. 연결 중·재연결 대기는 같은 문장(N1)
 */
export function seatRequestConnText(s: ConnStatus, openText: string, sawOpen: boolean): string {
  if (s.state === 'open') return openText;
  return sawOpen ? RESENDING_TEXT : CONNECTING_TEXT;
}

/** 기기 저장소를 못 쓰는 브라우저의 복구 범위 안내(좌석 복구 계약 v2 R6, ARCHITECTURE 10.2 결정 7) */
export const NO_STORAGE_TEXT =
  '이 브라우저에서는 새로 고치거나 탭을 닫으면 좌석으로 돌아오지 못할 수 있어요. 기기 저장소를 쓸 수 없어서, 연결이 끊겼다 돌아오는 것만 이 탭 안에서 이어져요. 새로 고친 뒤에는 내가 연 새 판이라도 초대 코드로 들어가면 상대 자리에 앉게 되니, 상대가 먼저 들어가게 해 주세요.';

/** 저장소를 못 쓸 때만 보이는 안내 문단(스스로 읽히지 않는 보통 문단) */
export function noStorageNote(): HTMLElement | null {
  return storageAvailable() ? null : h('p', { class: 'hint storage-note' }, NO_STORAGE_TEXT);
}

/** 되찾은 좌석 안내(홈 상태 줄) */
export function foundSeatsText(codes: string[]): string {
  const list = codes.filter((c) => c).join(', ');
  return `응답을 받지 못했던 요청으로 이미 앉아 있던 방${list ? `(코드 ${list})` : ''}을 찾았어요. 아래 '이 기기에서 들어갔던 방'에서 돌아갈 수 있어요.`;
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

  /** 이 화면이 연 방 만들기 보류 기록. 결과를 모른 채 끝나면 남아 있어 다시 누를 때 같은 키로 보낸다 */
  let createRec: PendingRecord | null = null;
  const createBtn = h('button', { type: 'button', class: 'btn primary big' }, '방 만들기');
  createBtn.addEventListener('click', async () => {
    if (createBtn.getAttribute('aria-disabled') === 'true') return;
    // 누르는 동안 포커스를 잃지 않도록 disabled 대신 aria-disabled(C6)
    createBtn.setAttribute('aria-disabled', 'true');
    offStatus?.();
    let sawOpen = false;
    offStatus = conn.onStatus((st) => {
      if (st.state === 'open') sawOpen = true;
      setStatus(seatRequestConnText(st, '방을 만드는 중…', sawOpen));
    });
    try {
      // 보류 기록을 먼저 적고 그 키로 보낸다. joined면 seatreq가 좌석을 저장하고 기록을 지운다
      const r = await sendSeatRequest({
        spec: { kind: 'create', gameId: GAME_ID, params: {}, purpose: CREATE_PURPOSE },
        shared: false,
        reuse: createRec,
        signal: abort.signal,
        onRecord: (rec) => {
          createRec = rec;
        },
      });
      createRec = null;
      if (!alive) return;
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

  // 이 기기에서 들어가 있던 방(보류 기록 확인으로 되찾은 좌석·다른 탭이 저장한 좌석이 생기면 다시 그린다)
  const resumeList = h('section', { class: 'card resume' });
  let resumeKey = '';
  const renderResume = (): void => {
    const seats = allSeats();
    const key = seats.map((s) => `${s.roomId}:${s.code}`).join('|');
    if (key === resumeKey && resumeList.childNodes.length > 0) return;
    resumeKey = key;
    resumeList.hidden = seats.length === 0;
    if (seats.length === 0) {
      resumeList.textContent = '';
      return;
    }
    // 목록 안의 링크에 키보드 포커스가 있었으면 다시 그린 뒤 같은 방 링크로 돌려놓는다
    const focusedRoom = (document.activeElement as HTMLElement | null)?.closest?.('.resume-list a')?.getAttribute('href') ?? null;
    replaceChildren(
      resumeList,
      h('h2', null, '이 기기에서 들어갔던 방'),
      h(
        'ul',
        { class: 'resume-list' },
        seats.map((s) => h('li', null, h('a', { class: 'btn small', href: `#/room/${s.roomId}` }, `코드 ${s.code} · 돌아가기`))),
      ),
      h('p', { class: 'hint' }, '끝난 방은 24시간 뒤 지워져요. 지워진 방은 열리지 않아요.'),
    );
    if (focusedRoom) resumeList.querySelector<HTMLElement>(`a[href="${focusedRoom}"]`)?.focus({ preventScroll: true });
  };
  renderResume();
  const onStorage = (e: StorageEvent): void => {
    if (e.key === null || e.key.startsWith('wm:seat:')) renderResume();
  };
  window.addEventListener('storage', onStorage);

  // 주인 없는 보류 기록 확인(R6): 이미 앉아 있던 방을 찾으면 목록에 더하고 상태 줄로 한 번 알린다(자동 이동 없음).
  // 다른 탭이 아직 기다리는 기록이 있으면 그 탭이 사라졌을 때를 위해 조금 뒤 몇 번만 다시 본다
  let sweepTimer = 0;
  let sweepsLeft = 3;
  const sweep = (): void => {
    void sweepRecords().then(
      (res) => {
        if (!alive) return;
        if (res.found.length > 0) {
          renderResume();
          // 방 만들기를 기다리는 중이면 그 상태 문장을 덮지 않는다
          if (createBtn.getAttribute('aria-disabled') !== 'true') setStatus(foundSeatsText(res.found.map((f) => f.code)), true);
        }
        if ((res.waitingElsewhere > 0 || res.unchecked > 0) && sweepsLeft > 0) {
          sweepsLeft -= 1;
          sweepTimer = window.setTimeout(sweep, ORPHAN_AFTER_MS + 2_000);
        }
      },
      () => undefined,
    );
  };
  sweep();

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
      h('section', { class: 'card actions-card', 'aria-label': '시작하기' }, h('div', { class: 'big-actions' }, createBtn, practiceBtn), joinForm, status, noStorageNote()),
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
    window.clearTimeout(sweepTimer);
    window.removeEventListener('storage', onStorage);
    // 의도한 떠남: 방 만들기 자동 재전송을 멈춘다(보류 기록은 남겨 다음 확인에서 정리)
    abort.abort();
  };
}
