/**
 * 60초 혼자 연습(#/practice). 서버 없이 dict.def.practice 의 미리 쓴 답장을 그대로 돌린다.
 * 상대는 "연습용 미리 쓴 답장 · 사람 아님"으로 표시한다. 본편에는 이런 상대가 절대 없다.
 * 잔액 계산은 ledger/pure.ts(applyMoves·checkMoves)로 서버와 같다.
 */
import { analyze, choicesFor } from '../../../packages/word-mass/src/analyzer/index.ts';
import type { MoveLine, SendPayload, SenseChoice } from '../../../packages/word-mass/src/contracts.ts';
import { CURRENT_DICT_VERSION } from '../../../packages/word-mass/src/dict/registry.ts';
import { applyMoves, checkMoves, initialBalances, normalizeMoves, sameMoves, type Balances } from '../../../packages/word-mass/src/ledger/pure.ts';
import { Composer, type SendResult } from './composer.ts';
import { closeAllDialogs, openBuilder } from './dialogs.ts';
import { announce, h, replaceChildren } from './dom.ts';
import { clearOrderCache, dictFor, formatMoves, josa, mmss, orderMovesByText, shortName } from './lex.ts';
import { PocketPanel } from './pockets.ts';
import { motionToggle, reducedMotion } from './ui.ts';

const REPLY_DELAY_MS = 1000;
const BADGE = '연습용 미리 쓴 답장 · 사람 아님';

interface PracticeMsg {
  seq: number;
  from: 'A' | 'B';
  text: string;
  moves: MoveLine[];
}

export function mountPractice(root: HTMLElement): () => void {
  const dict = dictFor(CURRENT_DICT_VERSION);
  if (!dict) {
    replaceChildren(root, h('p', { class: 'boot' }, '사전을 불러오지 못했어요. 새로 고침해 주세요.'));
    return () => undefined;
  }
  const script = dict.def.practice;
  const names = dict.def.roleNames;
  const me = names.A;
  const partner = names.B;
  const turns = Array.isArray(script.turns) ? script.turns : [];
  const duration = script.durationMs > 0 ? script.durationMs : 60_000;

  let bal: Balances = initialBalances(dict.movingIds);
  let msgs: PracticeMsg[] = [];
  let turn = 0;
  let waiting = false;
  let ended = false;
  let endsAt = Date.now() + duration;
  let replyTimer = 0;
  let draftIds: string[] = [];

  const timerEl = h('span', { class: 'timer-num' }, mmss(duration));
  const endBtn = h('button', { type: 'button', class: 'btn danger-outline small' }, '연습 끝내기');
  const hintEl = h('div', { class: 'practice-hint', 'aria-live': 'polite' });
  // 숨김↔보임을 오가는 안내 줄은 낭독 영역으로 두지 않고 announce()로 한 번만 알린다(두 번 읽힘 방지)
  const noticeEl = h('p', { class: 'action-status', hidden: true });
  const listEl = h('ol', { class: 'msg-list' });
  const scrollEl = h('section', { class: 'messages', 'aria-label': '연습 메시지' }, h('div', { role: 'log', 'aria-label': '연습 대화 기록' }, listEl));
  const pockets = new PocketPanel({ dict, myName: me, partnerName: partner, openAll: window.matchMedia('(min-width: 900px)').matches });

  const builderBtn = h('button', { type: 'button', class: 'btn' }, '낱말로 만들기');
  const composer = new Composer(
    {
      dict,
      partnerName: () => partner,
      mine: () => bal.A,
      send: (p) => sendLocal(p),
      blocked: () => (ended ? '연습이 끝났어요' : waiting ? `${partner}의 미리 쓴 답장을 기다리는 중` : null),
      onDraftLexemes: (ids) => {
        draftIds = ids;
        renderPockets();
      },
    },
    { idPrefix: 'practice', actions: [builderBtn] },
  );
  builderBtn.addEventListener('click', () => openBuilder({ dict, composer, mine: () => bal.A, first: attention(), summary: () => composer.summary(), returnFocus: builderBtn }));

  const head = h(
    'header',
    { class: 'chat-head' },
    h('a', { class: 'brand compact', href: '#/', 'aria-label': '처음 화면으로' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, '●○')),
    h('div', { class: 'timer', role: 'timer', 'aria-label': '연습 남은 시간' }, h('span', { class: 'timer-label' }, '연습'), timerEl),
    h('span', { class: 'presence practice-partner' }, `${partner} `, h('span', { class: 'badge' }, BADGE)),
    endBtn,
  );
  const side = h('aside', { class: 'side', 'aria-label': '주머니와 설정' }, pockets.el, h('div', { class: 'side-foot' }, motionToggle()));
  const layout = h(
    'div',
    { class: 'chat-layout practice' },
    head,
    side,
    h(
      'div',
      { class: 'chat-col' },
      h('div', { class: 'banners' }, hintEl, noticeEl),
      h('main', { id: 'main', tabindex: '-1', class: 'chat-main' }, scrollEl),
      h('div', { class: 'composer-wrap' }, composer.el),
    ),
  );
  replaceChildren(root, layout);
  document.title = '60초 혼자 연습 · 말의 질량 보존 메신저';

  function attention(): string[] {
    const ids = [...draftIds];
    for (let i = msgs.length - 1; i >= 0; i--) for (const l of orderMovesByText(dict!, msgs[i].text, msgs[i].moves)) ids.push(l.lexemeId);
    return [...new Set(ids)];
  }

  function renderPockets(): void {
    pockets.update(bal.A, bal.B, attention());
  }

  function notice(text: string): void {
    noticeEl.textContent = text;
    noticeEl.hidden = !text;
    if (text) announce(text);
  }

  function renderHint(): void {
    if (ended) {
      hintEl.hidden = true;
      return;
    }
    const t = turns[turn];
    hintEl.hidden = false;
    if (!t) {
      replaceChildren(hintEl, h('p', null, '미리 쓴 답장은 여기까지예요. 남은 시간 동안 더 보내 볼 수 있어요(답장은 오지 않아요).'));
      return;
    }
    replaceChildren(
      hintEl,
      h('p', null, h('strong', null, `연습 ${turn + 1}/${turns.length}`), ` · 제안: “${t.you}” `, h('button', { type: 'button', class: 'btn small', onClick: () => composer.setText(t.you) }, '제안 다시 넣기')),
      t.hint ? h('p', { class: 'hint' }, t.hint) : null,
    );
  }

  function addMessage(m: PracticeMsg): void {
    const isMe = m.from === 'A';
    const moves = orderMovesByText(dict!, m.text, m.moves);
    listEl.querySelector('.empty')?.remove();
    listEl.appendChild(
      h(
        'li',
        { class: `msg ${isMe ? 'mine' : 'theirs'}`, dataset: { seq: String(m.seq) } },
        h('div', { class: 'msg-meta' }, h('span', { class: 'who' }, isMe ? me : partner), isMe ? null : h('span', { class: 'badge' }, BADGE)),
        h('p', { class: 'msg-text' }, m.text),
        h('p', { class: `msg-receipt${moves.length ? '' : ' none'}` }, moves.length ? `→ ${formatMoves(dict!, moves)}` : '이동 없음(무료어만)'),
      ),
    );
    scrollEl.scrollTop = scrollEl.scrollHeight;
  }

  function apply(from: 'A' | 'B', text: string, moves: MoveLine[]): void {
    const before = { ...bal.A };
    bal = applyMoves(bal, from, moves);
    const m: PracticeMsg = { seq: msgs.length + 1, from, text, moves: normalizeMoves(moves) };
    msgs = [...msgs, m];
    addMessage(m);
    renderPockets();
    const ordered = orderMovesByText(dict!, text, m.moves);
    if (ordered.length) {
      pockets.showMoves(ordered, from === 'A' ? 'mine' : 'theirs', before, bal.A, reducedMotion());
      announce(from === 'A' ? `보냈어요. ${formatMoves(dict!, ordered, '개')}가 ${partner} 주머니로 건너갔어요.` : `${formatMoves(dict!, ordered, '개')}가 내 주머니로 건너왔어요.`);
    }
  }

  async function sendLocal(p: SendPayload): Promise<SendResult> {
    if (ended) return { ok: false, reason: { code: 'ROOM_CLOSED', headline: '연습이 끝났어요.', guidance: '[다시 하기]를 눌러 보세요.' } };
    const a = analyze(p.text, dict!, { choices: p.choices });
    if (!a.ok) return { ok: false, reason: { code: 'ANALYSIS_ERROR', headline: '고칠 곳이 있어요.', guidance: '표시된 칩을 눌러 고쳐 주세요.' } };
    if (!sameMoves(a.moves, p.preview.moves)) return { ok: false, reason: { code: 'PREVIEW_MISMATCH', headline: '이동 내역이 바뀌었어요.', guidance: '다시 확인해 주세요.', reanalyze: true } };
    const check = checkMoves(bal, 'A', a.moves);
    if (!check.ok) {
      const list = check.shortages.map((s) => `${shortName(dict!, s.lexemeId)}(필요 ${s.need} · 있음 ${s.have})`).join(', ');
      return { ok: false, reason: { code: 'INSUFFICIENT', headline: `주머니에 모자라 문장 전체를 보낼 수 없어요. 모자란 낱말: ${list}`, guidance: '다른 낱말로 바꿔 보세요.', shortages: check.shortages } };
    }
    apply('A', a.canonical, a.moves);
    notice('');
    if (turn < turns.length) {
      waiting = true;
      composer.refresh();
      replyTimer = window.setTimeout(reply, REPLY_DELAY_MS);
    }
    return { ok: true };
  }

  function reply(): void {
    waiting = false;
    if (ended) return;
    const t = turns[turn];
    turn += 1;
    if (t) {
      let a = analyze(t.partner, dict!);
      if (a.pendingSenses.length) {
        // 미리 쓴 답장의 동형어는 첫째 뜻으로 고른다
        const choices: SenseChoice[] = a.pendingSenses.flatMap((ps) => choicesFor(a, ps.candidates[0].lexemeId).filter((c) => c.start === ps.start));
        a = analyze(t.partner, dict!, { choices });
      }
      if (!a.ok) {
        notice(`${partner}의 미리 쓴 답장을 이 사전으로 분석할 수 없어 건너뛰었어요.`);
      } else {
        const check = checkMoves(bal, 'B', a.moves);
        if (!check.ok) {
          const list = check.shortages.map((s) => shortName(dict!, s.lexemeId)).join(', ');
          notice(`${partner} 주머니에 ${list}이(가) 모자라 이 미리 쓴 답장은 건너뛰었어요. 잔액 규칙은 연습에서도 같아요.`);
        } else {
          apply('B', a.canonical, a.moves);
        }
      }
    }
    renderHint();
    const next = turns[turn];
    if (next && composer.text.trim() === '') composer.setText(next.you);
    composer.refresh();
  }

  function finish(): void {
    if (ended) return;
    ended = true;
    waiting = false;
    window.clearTimeout(replyTimer);
    window.clearInterval(tickTimer);
    timerEl.textContent = '00:00';
    composer.setDisabled('연습이 끝났어요');
    renderHint();
    // 간단 집계
    const per = new Map<string, { ab: number; ba: number }>();
    for (const m of msgs) {
      for (const l of m.moves) {
        const e = per.get(l.lexemeId) ?? { ab: 0, ba: 0 };
        if (m.from === 'A') e.ab += l.count;
        else e.ba += l.count;
        per.set(l.lexemeId, e);
      }
    }
    const rows = [...per.entries()].map(([id, e]) =>
      h(
        'tr',
        null,
        h('th', { scope: 'row' }, shortName(dict!, id)),
        h('td', { 'data-label': `${me}→${partner}` }, String(e.ab)),
        h('td', { 'data-label': `${partner}→${me}` }, String(e.ba)),
        h('td', { 'data-label': `끝 잔액(${me} · ${partner})` }, `${bal.A[id]} · ${bal.B[id]}`),
      ),
    );
    const again = h('button', { type: 'button', class: 'btn primary' }, '다시 하기');
    again.addEventListener('click', () => {
      cleanup();
      cleanup = mountPractice(root);
    });
    const summary = h(
      'section',
      { class: 'card practice-summary', 'aria-label': '연습 집계' },
      h('h2', null, '연습이 끝났어요'),
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'receipt-table stack' },
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, '표제어'), h('th', { scope: 'col' }, `${me}→${partner}`), h('th', { scope: 'col' }, `${partner}→${me}`), h('th', { scope: 'col' }, `끝 잔액(${me} · ${partner})`))),
          h('tbody', null, rows.length ? rows : h('tr', null, h('td', { colspan: '4', class: 'hint' }, '움직인 낱말이 없어요.'))),
        ),
      ),
      h('p', null, `메시지 ${msgs.length}개 · ${me} ${msgs.filter((m) => m.from === 'A').length} · ${partner}(미리 쓴 답장) ${msgs.filter((m) => m.from === 'B').length}`),
      h('p', { class: 'hint' }, '본편에서는 미리 쓴 답장 없이, 초대한 사람과 서버 기준 20분 동안 대화해요.'),
      h('div', { class: 'big-actions' }, again, h('a', { class: 'btn', href: '#/' }, '처음 화면으로')),
    );
    listEl.appendChild(h('li', { class: 'summary-item' }, summary));
    scrollEl.scrollTop = scrollEl.scrollHeight;
    announce('연습이 끝났어요. 간단 집계를 보여 드려요.');
  }

  endBtn.addEventListener('click', finish);

  const tick = (): void => {
    const left = endsAt - Date.now();
    timerEl.textContent = mmss(left);
    if (left <= 0) finish();
  };
  const tickTimer = window.setInterval(tick, 250);

  listEl.appendChild(h('li', { class: 'empty hint' }, `${josa(partner, '은', '는')} ${BADGE}이에요. 제안 문장이 초안에 들어가 있어요. 그대로 보내거나 고쳐서 보내 보세요.`));
  renderPockets();
  renderHint();
  if (turns[0]) composer.setText(turns[0].you);
  endsAt = Date.now() + duration;
  tick();

  let cleanup = (): void => {
    ended = true;
    closeAllDialogs();
    clearOrderCache();
    composer.destroy();
    pockets.destroy();
    window.clearTimeout(replyTimer);
    window.clearInterval(tickTimer);
  };
  return () => cleanup();
}
