/**
 * 대화 화면(phase active).
 * 머리(남은 시간 · 상대 접속 · 지금 끝내기) / 주머니 / 손 내밀기 / 메시지 목록 / 작성기.
 * 휴대폰 세로: 머리 → 주머니 요약 → 메시지 → 하단 작성기. 넓은 화면(≥900px): 왼쪽 대화+작성기 | 오른쪽 주머니.
 * 높이가 낮은 가로 화면(휴대폰 가로): 왼쪽 대화+작성기 | 오른쪽 머리+주머니(메시지 자리를 먼저 지킨다).
 * 안내 줄·메시지·작성기는 .chat-col 하나로 묶여 있어 레이아웃마다 한 덩어리로 옮겨진다.
 */
import { LAST_CALL_MS, type ChatMessageView, type MoveLine, type SendPayload, type WMView } from '../../../packages/word-mass/src/contracts.ts';
import { Composer, type SendResult } from './composer.ts';
import { closeAllDialogs, confirmDialog, openBuilder, pickLexeme } from './dialogs.ts';
import { announce, h, replaceChildren, setBusy } from './dom.ts';
import { clearOrderCache, formatMoves, josa, lexemeLabel, localTime, mmss, orderMovesByText } from './lex.ts';
import type { ConnStatus } from './net.ts';
import { PocketPanel } from './pockets.ts';
import { reasonFromError, reasonFromOutcome, reasonText } from './reasons.ts';
import type { PhaseScreen, RoomCtx } from './room.ts';
import { motionToggle, reducedMotion } from './ui.ts';

const RECENT_RECEIVED_MSGS = 3;
const MAX_RECEIVED_CHIPS = 8;
/** 같은 좌석 다른 탭의 '보내는 중' 잠금 최대 시간. 그 탭이 닫히거나 응답을 못 받아 'pending off'가 오지 않아도 이 시간이 지나면 풀린다 */
export const OTHER_TAB_TIMEOUT_MS = 20_000;

export function receiptLine(ctxDict: Parameters<typeof formatMoves>[0], m: ChatMessageView): string {
  if (m.moves.length === 0) return '이동 없음(무료어만)';
  return `→ ${formatMoves(ctxDict, orderMovesByText(ctxDict, m.text, m.moves))}`;
}

/** 자동 확인(ack) 관찰 문턱: 비율이 낮아도 보인 높이로 판단하려고 잘게 나눈다(C10) */
const ACK_THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20);
/** 메시지가 화면(메시지 영역)의 이만큼 또는 자기 높이의 이만큼 보이면 본 것으로 친다 */
const ACK_VISIBLE = 0.6;


export class ChatScreen implements PhaseScreen {
  readonly el: HTMLElement;
  private readonly composer: Composer;
  private readonly pockets: PocketPanel;
  private readonly timerEl: HTMLElement;
  private readonly presenceEl: HTMLElement;
  private readonly lastCallEl: HTMLElement;
  private readonly signalEl: HTMLElement;
  private readonly listEl: HTMLOListElement;
  private readonly scrollEl: HTMLElement;
  private readonly actionStatus: HTMLElement;
  private readonly signalBtn: HTMLButtonElement;
  private readonly endBtn: HTMLButtonElement;
  private readonly items = new Map<number, HTMLLIElement>();
  private readonly ackSent = new Set<number>();
  private readonly ackWaiting = new Set<number>();
  private readonly observer: IntersectionObserver | null;
  private readonly channel: BroadcastChannel | null;
  private readonly timer: number;
  private readonly intro: HTMLDetailsElement | null;
  private introClosed = false;
  private signalKey = '';
  /** 마지막으로 그린 상대 손 내밀기 표제어(새로 생겼을 때만 알린다). 처음 그리기 전에는 undefined */
  private theirSignal: string | null | undefined = undefined;
  private draftIds: string[] = [];
  private lastSeq = 0;
  private lastCallShown = false;
  private lastCallDismissed = false;
  private otherTabPendingUntil = 0;
  private otherTabTimer = 0;
  /** 이 탭이 지금 send 응답을 기다리는 중인가(다른 탭 잠금 알림용) */
  private sendingNow = false;
  private timeUp = false;
  private timeUpKey = '';
  private ending = false;
  private busy = false;
  private onVisibility = (): void => this.flushAcks();
  /** 보내던 중에 탭이 닫히면 다른 탭의 잠금을 바로 푼다(시간 제한을 기다리지 않게) */
  private onPageHide = (): void => {
    if (this.sendingNow) this.postPending(false);
  };

  constructor(private readonly ctx: RoomCtx) {
    const v = ctx.view();
    const dict = ctx.dict;
    const partner = ctx.partnerName();

    // ---- 머리
    this.timerEl = h('span', { class: 'timer-num' }, '--:--');
    this.presenceEl = h('span', { class: 'presence' });
    this.endBtn = h('button', { type: 'button', class: 'btn danger-outline small' }, '지금 끝내기');
    this.endBtn.addEventListener('click', () => {
      if (!this.ending) void this.endNow();
    });
    const head = h(
      'header',
      { class: 'chat-head' },
      h('a', { class: 'brand compact', href: '#/', 'aria-label': '처음 화면으로(대화는 계속 열려 있어요)' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, '●○')),
      h('div', { class: 'timer', role: 'timer', 'aria-label': '남은 시간(서버 기준)' }, h('span', { class: 'timer-label' }, '남은 시간'), this.timerEl, h('small', { class: 'timer-sub' }, '서버 기준')),
      this.presenceEl,
      this.endBtn,
    );

    // ---- 안내 줄들
    // 손 내밀기 줄과 명령 안내 줄은 낭독 영역이 아니다(숨김↔보임을 오가고, 손 내밀기 줄은 다시 그리면 바뀌지 않은 줄까지 다시 읽힌다).
    // 그 사실은 문서에 늘 있는 #live(announce)로 한 번만 알린다: 내 손 내밀기·거두기·숨기기는 명령 결과에서,
    // 상대의 새 손 내밀기는 renderSignals에서, 명령 거절·오류는 showAction에서(낭독 중복 점검)
    this.lastCallEl = h('div', { class: 'lastcall', role: 'status', hidden: true });
    this.signalEl = h('div', { class: 'signals' });
    this.actionStatus = h('p', { class: 'action-status', hidden: true });

    // ---- 메시지
    this.listEl = h('ol', { class: 'msg-list' });
    const card = ctx.def.cards.find((c) => c.id === v.cardId);
    const intro = card
      ? h(
          'details',
          // 화면이 낮으면(작은 휴대폰·가로) 접어 두고 메시지 자리를 먼저 준다
          { class: 'card-intro', open: v.messages.length === 0 && window.innerHeight >= 760 },
          h('summary', null, h('strong', null, `카드: ${card.title}`), ' · 상황·배역 메모·제안 첫 문장'),
          h('p', null, card.premise),
          h('p', null, `내 배역 메모(${ctx.myName()}): ${card.roleNotes[v.you]}`),
          card.openers.length
            ? h(
                'div',
                { class: 'openers' },
                h('span', { class: 'row-label' }, '제안 첫 문장'),
                card.openers.map((o) => h('button', { type: 'button', class: 'btn small', onClick: () => this.composer.setText(o) }, o)),
              )
            : null,
        )
      : null;
    this.intro = intro;
    this.scrollEl = h('section', { class: 'messages', 'aria-label': '메시지' }, intro, h('div', { role: 'log', 'aria-label': '대화 기록' }, this.listEl));

    // ---- 작성기
    const builderBtn = h('button', { type: 'button', class: 'btn' }, '낱말로 만들기');
    this.signalBtn = h('button', { type: 'button', class: 'btn' }, '손 내밀기');
    this.composer = new Composer(
      {
        dict,
        partnerName: () => this.ctx.partnerName(),
        mine: () => this.ctx.view().pockets.mine,
        send: (p) => this.send(p),
        blocked: () => this.blockedReason(),
        onDraftLexemes: (ids) => {
          this.draftIds = ids;
          this.renderPockets();
        },
      },
      { idPrefix: 'chat', actions: [builderBtn, this.signalBtn] },
    );
    builderBtn.addEventListener('click', () =>
      openBuilder({
        dict,
        composer: this.composer,
        mine: () => this.ctx.view().pockets.mine,
        first: this.attention(),
        summary: () => this.composer.summary(),
        returnFocus: builderBtn,
      }),
    );
    this.signalBtn.addEventListener('click', () => void this.signal());

    // ---- 주머니
    const wide = window.matchMedia('(min-width: 900px)').matches;
    this.pockets = new PocketPanel({ dict, myName: ctx.myName(), partnerName: partner, openAll: wide });
    const side = h('aside', { class: 'side', 'aria-label': '주머니와 설정' }, this.pockets.el, h('div', { class: 'side-foot' }, motionToggle()));

    this.el = h(
      'div',
      { class: 'chat-layout' },
      head,
      side,
      h(
        'div',
        { class: 'chat-col' },
        h('div', { class: 'banners' }, this.lastCallEl, this.signalEl, this.actionStatus),
        h('main', { id: 'main', tabindex: '-1', class: 'chat-main' }, this.scrollEl),
        h('div', { class: 'composer-wrap' }, this.composer.el),
      ),
    );

    // ---- 자동 확인(받은 메시지가 화면에 보이면 ack)
    this.observer =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            (entries) => {
              for (const e of entries) {
                if (!e.isIntersecting) continue;
                // 메시지가 길어 자기 높이의 60%가 한 번에 보일 수 없어도, 메시지 영역의 60%를 채우면 본 것으로 친다(C10)
                const rootH = e.rootBounds?.height ?? this.scrollEl.clientHeight;
                const need = Math.min(rootH * ACK_VISIBLE, e.boundingClientRect.height * ACK_VISIBLE);
                if (e.intersectionRect.height + 0.5 < need) continue;
                const seq = Number((e.target as HTMLElement).dataset.seq);
                if (Number.isFinite(seq)) this.ackWaiting.add(seq);
              }
              this.flushAcks();
            },
            { root: this.scrollEl, threshold: ACK_THRESHOLDS },
          )
        : null;
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onPageHide);

    // ---- 다른 탭(같은 좌석)에서 보내는 중이면 버튼을 막는다
    let ch: BroadcastChannel | null = null;
    try {
      ch = typeof BroadcastChannel === 'function' ? new BroadcastChannel(`wm-room-${ctx.roomId}`) : null;
    } catch {
      ch = null;
    }
    this.channel = ch;
    if (ch) {
      ch.onmessage = (e: MessageEvent) => {
        const d = e.data as { t?: string; on?: boolean };
        if (d?.t !== 'pending') return;
        this.setOtherTabPending(!!d.on);
      };
    }

    // 처음 뷰: 이미 있는 메시지는 애니메이션 없이
    this.lastSeq = v.messages.reduce((mx, m) => Math.max(mx, m.seq), 0);
    this.renderAll(v);
    this.timer = window.setInterval(() => this.tick(), 250);
    this.tick();
    window.setTimeout(() => this.scrollToBottom(), 0);
  }

  // ---------------------------------------------------------------- 뷰 갱신

  update(v: WMView, prev: WMView): void {
    const fresh = v.messages.filter((m) => m.seq > this.lastSeq);
    // 새 메시지를 넣기 전에 '맨 아래 근처였는가'를 잰다(넣은 뒤에 재면 긴 메시지 하나로 '멀다'가 된다, C2)
    const wasNear = this.nearBottom();
    this.renderAll(v);
    if (fresh.length && !this.timeUp) {
      this.lastSeq = Math.max(this.lastSeq, ...fresh.map((m) => m.seq));
      const me = v.you;
      const sent = this.merge(fresh.filter((m) => m.from === me));
      const recv = this.merge(fresh.filter((m) => m.from !== me));
      const reduced = reducedMotion();
      if (sent.length) {
        this.pockets.showMoves(sent, 'mine', prev.pockets.mine, v.pockets.mine, reduced);
        announce(`보냈어요. ${formatMoves(this.ctx.dict, sent, '개')}가 ${this.ctx.partnerName()} 주머니로 건너갔어요.`);
      }
      if (recv.length) {
        this.pockets.showMoves(recv, 'theirs', prev.pockets.mine, v.pockets.mine, reduced);
        announce(`${formatMoves(this.ctx.dict, recv, '개')}가 내 주머니로 건너왔어요.`);
      }
      // 첫 메시지가 오가면 카드 소개를 한 번 접어 메시지 자리를 넓힌다(다시 펼칠 수 있음)
      if (this.intro && !this.introClosed) {
        this.introClosed = true;
        this.intro.open = false;
      }
      const mineNew = fresh.some((m) => m.from === me);
      if (mineNew || wasNear) this.scrollToBottom();
    }
    this.composer.refresh();
  }

  onConn(_s: ConnStatus): void {
    if (this.timeUp) this.renderTimeUp();
    this.composer.refresh();
  }

  destroy(): void {
    // 열린 서랍·확인 상자를 닫는다(종료 화면 위에 초안이 남지 않게, C3). 원문을 키로 쓰는 캐시도 비운다(C5)
    closeAllDialogs();
    clearOrderCache();
    this.composer.destroy();
    this.pockets.destroy();
    window.clearInterval(this.timer);
    window.clearTimeout(this.otherTabTimer);
    this.otherTabTimer = 0;
    this.observer?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pagehide', this.onPageHide);
    // 보내던 중에 화면을 떠나면(종료 등) 다른 탭이 시간 제한까지 기다리지 않게 먼저 알린다
    if (this.sendingNow) this.postPending(false);
    try {
      this.channel?.close();
    } catch {
      // 무시
    }
  }

  // ---------------------------------------------------------------- 다른 탭(같은 좌석)

  /** 다른 탭의 '보내는 중' 알림. 켜지면 시간 제한 타이머를 걸어 그 탭이 사라져도 스스로 풀리게 한다 */
  private setOtherTabPending(on: boolean): void {
    window.clearTimeout(this.otherTabTimer);
    this.otherTabTimer = 0;
    if (on) {
      this.otherTabPendingUntil = Date.now() + OTHER_TAB_TIMEOUT_MS;
      this.otherTabTimer = window.setTimeout(() => {
        this.otherTabTimer = 0;
        this.otherTabPendingUntil = 0;
        this.composer.refresh();
      }, OTHER_TAB_TIMEOUT_MS);
    } else {
      this.otherTabPendingUntil = 0;
    }
    this.composer.refresh();
  }

  private postPending(on: boolean): void {
    try {
      this.channel?.postMessage({ t: 'pending', on });
    } catch {
      // 닫힌 채널 등: 다른 탭은 시간 제한으로 풀린다
    }
  }

  // ---------------------------------------------------------------- 그리기

  private merge(msgs: ChatMessageView[]): MoveLine[] {
    const acc = new Map<string, number>();
    for (const m of msgs) for (const l of orderMovesByText(this.ctx.dict, m.text, m.moves)) acc.set(l.lexemeId, (acc.get(l.lexemeId) ?? 0) + l.count);
    return [...acc.entries()].map(([lexemeId, count]) => ({ lexemeId, count }));
  }

  private attention(): string[] {
    const v = this.ctx.view();
    const ids: string[] = [...this.draftIds];
    if (v.signals.mine) ids.push(v.signals.mine.lexemeId);
    if (v.signals.theirs) ids.push(v.signals.theirs.lexemeId);
    // 시간이 끝난 뒤에는 원문을 다시 읽지 않는다(원문을 키로 쓰는 캐시가 다시 차지 않게)
    if (this.timeUp) return [...new Set(ids)];
    for (let i = v.messages.length - 1; i >= 0; i--) {
      const m = v.messages[i];
      for (const l of orderMovesByText(this.ctx.dict, m.text, m.moves)) ids.push(l.lexemeId);
    }
    return [...new Set(ids)];
  }

  private renderPockets(): void {
    const v = this.ctx.view();
    this.pockets.update(v.pockets.mine, v.pockets.theirs, this.attention());
  }

  private renderAll(v: WMView): void {
    const partner = this.ctx.partnerName();
    const other = this.ctx.other();
    const online = v.seats[other].connected;
    this.presenceEl.textContent = `${partner} ${online ? '● 접속 중' : '✕ 연결 끊김'}`;
    this.presenceEl.className = `presence ${online ? 'ok' : 'off'}`;
    if (this.timeUp || (v.endsAt !== null && v.endsAt - this.ctx.serverNow() <= 0)) {
      // 서버 시각으로 시간이 끝났다: 연결이 끊겨 있어도 원문·손 내밀기를 화면에서 지운다(C4·C11)
      this.markTimeUp();
      this.renderPockets();
      this.syncSignalBtn(v);
      return;
    }
    this.renderMessages(v);
    this.renderSignals(v);
    this.renderPockets();
    // 받은 낱말 칩: 최근 받은 메시지들의 이동 표제어
    const recvIds: string[] = [];
    const theirs = v.messages.filter((m) => m.from !== v.you).slice(-RECENT_RECEIVED_MSGS).reverse();
    for (const m of theirs) {
      for (const l of orderMovesByText(this.ctx.dict, m.text, m.moves)) if (!recvIds.includes(l.lexemeId)) recvIds.push(l.lexemeId);
    }
    this.composer.setReceived(recvIds.slice(0, MAX_RECEIVED_CHIPS));
    this.syncSignalBtn(v);
  }

  private syncSignalBtn(v: WMView): void {
    this.signalBtn.disabled = !!v.signals.mine || this.timeUp;
    setBusy(this.signalBtn, this.busy);
    this.signalBtn.title = v.signals.mine ? '지금 내민 손을 먼저 거둬 주세요.' : '';
  }

  /** 시간 종료: 원문 목록·손 내밀기·받은 낱말 칩을 화면에서 지우고 안내를 바꾼다(한 번만) */
  private markTimeUp(): void {
    if (!this.timeUp) {
      this.timeUp = true;
      this.composer.setDisabled('시간이 다 됐어요.');
    }
    if (this.items.size > 0 || !this.listEl.querySelector('.timeup')) {
      for (const li of this.items.values()) this.observer?.unobserve(li);
      this.items.clear();
      this.ackWaiting.clear();
      replaceChildren(this.listEl, h('li', { class: 'empty hint timeup' }, '시간이 다 되어 원문을 화면에서 지웠어요.'));
    }
    this.signalKey = '';
    replaceChildren(this.signalEl);
    this.signalEl.hidden = true;
    this.composer.setReceived([]);
    clearOrderCache();
    this.renderTimeUp();
  }

  private renderTimeUp(): void {
    // 방 연결 배너와 같은 기준: 좌석 복귀(joined)까지 끝나야 '연결됨'. 열리자마자 닫히는 연결에서 문장이 오락가락 다시 읽히지 않게(N4)
    const connected = this.ctx.conn.isBoundTo(this.ctx.roomId);
    const key = connected ? 'on' : 'off';
    if (key === this.timeUpKey) return;
    this.timeUpKey = key;
    this.lastCallEl.hidden = false;
    replaceChildren(
      this.lastCallEl,
      h('span', null, connected ? '◷ 시간이 다 됐어요. 서버가 대화를 닫는 중이에요. 곧 집계 영수증을 보여 드려요.' : '◷ 시간이 다 됐어요. 연결되면 집계 영수증을 보여 드려요.'),
    );
  }

  private renderMessages(v: WMView): void {
    const dict = this.ctx.dict;
    const seen = new Set<number>();
    for (const m of v.messages) {
      seen.add(m.seq);
      const mine = m.from === v.you;
      let li = this.items.get(m.seq);
      if (!li) {
        const name = v.roleNames[m.from];
        li = h(
          'li',
          { class: `msg ${mine ? 'mine' : 'theirs'}`, dataset: { seq: String(m.seq) } },
          h('div', { class: 'msg-meta' }, h('span', { class: 'who' }, name), ' ', h('time', { datetime: new Date(m.at).toISOString() }, localTime(m.at))),
          h('p', { class: 'msg-text' }, m.text),
          // 비대화형 요소에 aria-label 대신: 화면 낭독기용 문장(sr-only) + 보이는 짧은 줄(aria-hidden), C17
          h('p', { class: 'sr-only' }, m.moves.length ? `${v.roleNames[m.from === 'A' ? 'B' : 'A']}에게 건너감: ${formatMoves(dict, orderMovesByText(dict, m.text, m.moves), '개')}` : '이동 없음, 무료어만'),
          h('p', { class: `msg-receipt${m.moves.length ? '' : ' none'}`, 'aria-hidden': 'true' }, receiptLine(dict, m)),
          mine ? h('p', { class: 'msg-ack', hidden: true }, '✓ 상대 확인') : null,
        );
        this.insertSorted(li, m.seq);
        this.items.set(m.seq, li);
        if (!mine && !m.acked) this.observer?.observe(li);
      }
      if (mine) {
        const ack = li.querySelector<HTMLElement>('.msg-ack');
        if (ack) ack.hidden = !m.acked;
      } else if (m.acked) {
        this.observer?.unobserve(li);
      }
    }
    for (const [seq, li] of this.items) {
      if (!seen.has(seq)) {
        this.observer?.unobserve(li);
        li.remove();
        this.items.delete(seq);
      }
    }
    if (v.messages.length === 0 && !this.listEl.querySelector('.empty')) {
      this.listEl.appendChild(h('li', { class: 'empty hint' }, '아직 메시지가 없어요. 첫 문장을 보내 보세요.'));
    } else if (v.messages.length > 0) {
      this.listEl.querySelector('.empty')?.remove();
    }
  }

  private insertSorted(li: HTMLLIElement, seq: number): void {
    const after = [...this.items.entries()].filter(([s]) => s > seq).sort((a, b) => a[0] - b[0])[0];
    if (after) this.listEl.insertBefore(li, after[1]);
    else this.listEl.appendChild(li);
  }

  private nearBottom(): boolean {
    const el = this.scrollEl;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }

  private scrollToBottom(): void {
    this.scrollEl.scrollTop = this.scrollEl.scrollHeight;
  }

  private renderSignals(v: WMView): void {
    const dict = this.ctx.dict;
    // 바뀐 게 없으면 다시 그리지 않는다(버튼 포커스 유지). 보내는 중 표시는 그린 버튼의 aria-disabled 만 바꾼다(C6)
    const key = JSON.stringify([v.signals.mine?.lexemeId ?? null, v.signals.theirs?.lexemeId ?? null]);
    if (key === this.signalKey) {
      for (const b of this.signalEl.querySelectorAll('button')) setBusy(b, this.busy);
      return;
    }
    this.signalKey = key;
    // 상대가 새로 손을 내밀었으면 한 번 알린다(화면을 처음 그릴 때 이미 있던 것은 알리지 않는다)
    const theirs = v.signals.theirs?.lexemeId ?? null;
    if (this.theirSignal !== undefined && theirs && theirs !== this.theirSignal) {
      announce(`${josa(this.ctx.partnerName(), '이', '가')} ${lexemeLabel(dict, theirs)}에 손을 내밀었어요. 잔액은 움직이지 않아요.`);
    }
    this.theirSignal = theirs;
    const rows: HTMLElement[] = [];
    if (v.signals.mine) {
      rows.push(
        h(
          'div',
          { class: 'signal mine' },
          h('span', null, `◇ ${lexemeLabel(dict, v.signals.mine.lexemeId)}에 손을 내밀었어요 · `),
          h('button', { type: 'button', class: 'btn small', 'aria-disabled': this.busy ? 'true' : undefined, onClick: () => void this.simple('withdrawSignal', '손을 거뒀어요.') }, '거두기'),
          h('small', { class: 'sub' }, ' 잔액은 움직이지 않아요'),
        ),
      );
    }
    if (v.signals.theirs) {
      rows.push(
        h(
          'div',
          { class: 'signal theirs' },
          h('span', null, `◆ ${josa(this.ctx.partnerName(), '이', '가')} ${lexemeLabel(dict, v.signals.theirs.lexemeId)}에 손을 내밀었어요 · `),
          h('button', { type: 'button', class: 'btn small', 'aria-disabled': this.busy ? 'true' : undefined, onClick: () => void this.simple('hideSignal', '내 화면에서 숨겼어요.') }, '숨기기'),
          h('small', { class: 'sub' }, ' 잔액은 움직이지 않아요'),
        ),
      );
    }
    replaceChildren(this.signalEl, rows);
    this.signalEl.hidden = rows.length === 0;
  }

  // ---------------------------------------------------------------- 시간

  private tick(): void {
    const v = this.ctx.view();
    if (v.phase !== 'active' || v.endsAt === null) return;
    const left = v.endsAt - this.ctx.serverNow();
    this.timerEl.textContent = mmss(left);
    this.timerEl.parentElement?.classList.toggle('low', left <= LAST_CALL_MS);
    if (left <= LAST_CALL_MS && left > 0 && !this.lastCallShown) {
      this.lastCallShown = true;
      if (!this.lastCallDismissed) {
        replaceChildren(
          this.lastCallEl,
          h('span', null, '◷ 1분 남았어요. 마지막 답장을 보내도 되고, 바로 끝내도 됩니다.'),
          h('button', { type: 'button', class: 'btn small ghost', onClick: () => this.dismissLastCall() }, '알겠어요'),
        );
        this.lastCallEl.hidden = false;
      }
    }
    if (left <= 0 && !this.timeUp) {
      this.markTimeUp();
      this.syncSignalBtn(v);
    }
  }

  private dismissLastCall(): void {
    this.lastCallDismissed = true;
    this.lastCallEl.hidden = true;
    this.composer.focus();
  }

  // ---------------------------------------------------------------- 명령

  private blockedReason(): string | null {
    const s = this.ctx.connStatus();
    if (s.state !== 'open') return '연결되면 보낼 수 있어요';
    if (this.otherTabPendingUntil > Date.now()) return '다른 탭에서 보내는 중이에요';
    if (this.timeUp) return '시간이 다 됐어요';
    return null;
  }

  private async send(p: SendPayload): Promise<SendResult> {
    this.sendingNow = true;
    this.postPending(true);
    try {
      const res = await this.ctx.cmd('send', p);
      if (res.outcome.status === 'accepted') return { ok: true };
      // STALE_VERSION 직후 받은 새 뷰의 마지막 메시지가 내 좌석 것이면 상대가 아니라 내 다른 탭(기기)이 먼저 보낸 것이다
      const v = this.ctx.view();
      const last = v.messages[v.messages.length - 1];
      const lastFromMe = !!last && last.from === v.you;
      return { ok: false, reason: reasonFromOutcome(res.outcome, this.ctx.dict, true, { lastFromMe }) };
    } catch (e) {
      return { ok: false, reason: reasonFromError(e) };
    } finally {
      this.sendingNow = false;
      this.postPending(false);
    }
  }

  private flushAcks(): void {
    if (document.visibilityState !== 'visible') return;
    const v = this.ctx.view();
    for (const seq of [...this.ackWaiting]) {
      this.ackWaiting.delete(seq);
      if (this.ackSent.has(seq)) continue;
      const m = v.messages.find((x) => x.seq === seq);
      if (!m || m.from === v.you || m.acked) continue;
      this.ackSent.add(seq);
      this.ctx.cmd('ack', { seq }).then(
        (res) => {
          if (res.outcome.status !== 'accepted' && res.outcome.code !== 'ROOM_CLOSED') this.ackSent.delete(seq);
        },
        () => this.ackSent.delete(seq),
      );
    }
  }

  private showAction(text: string): void {
    this.actionStatus.textContent = text;
    this.actionStatus.hidden = !text;
    if (text) announce(text);
  }

  private async simple(type: 'withdrawSignal' | 'hideSignal', okText: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.renderSignals(this.ctx.view());
    this.syncSignalBtn(this.ctx.view());
    this.showAction('');
    try {
      const res = await this.ctx.cmd(type, {});
      if (res.outcome.status === 'accepted') announce(okText);
      else this.showAction(`! ${reasonText(reasonFromOutcome(res.outcome, this.ctx.dict))}`);
    } catch (e) {
      this.showAction(`! ${reasonText(reasonFromError(e))}`);
    } finally {
      this.busy = false;
      if (this.ctx.view().phase === 'active') this.renderAll(this.ctx.view());
      // 누른 버튼(거두기·숨기기)이 사라졌으면 포커스를 잃지 않게 [손 내밀기]로 옮긴다
      this.keepFocus(() => this.signalBtn);
    }
  }

  /** 포커스가 사라진 요소·비활성 버튼에 남았으면 대신할 곳으로 옮긴다(키보드·화면 낭독기 사용자의 자리 유지) */
  private keepFocus(fallback: () => HTMLElement | null | undefined): void {
    const a = document.activeElement;
    const lost = !a || a === document.body || !a.isConnected || (a instanceof HTMLButtonElement && a.disabled);
    if (!lost) return;
    const el = fallback();
    if (el && el.isConnected && !(el instanceof HTMLButtonElement && el.disabled)) el.focus({ preventScroll: true });
  }

  private async signal(): Promise<void> {
    if (this.busy || this.timeUp) return;
    const id = await pickLexeme({
      dict: this.ctx.dict,
      mine: () => this.ctx.view().pockets.mine,
      theirs: () => this.ctx.view().pockets.theirs,
      partnerName: this.ctx.partnerName(),
      first: this.attention(),
      returnFocus: this.signalBtn,
    });
    if (!id || this.busy || this.timeUp) return;
    this.busy = true;
    this.syncSignalBtn(this.ctx.view());
    this.showAction('');
    try {
      const res = await this.ctx.cmd('signal', { lexemeId: id });
      if (res.outcome.status === 'accepted') announce(`${lexemeLabel(this.ctx.dict, id)}에 손을 내밀었어요. 잔액은 움직이지 않아요.`);
      else this.showAction(`! ${reasonText(reasonFromOutcome(res.outcome, this.ctx.dict))}`);
    } catch (e) {
      this.showAction(`! ${reasonText(reasonFromError(e))}`);
    } finally {
      this.busy = false;
      if (this.ctx.view().phase === 'active') this.renderAll(this.ctx.view());
      // 손을 내밀면 [손 내밀기]가 비활성이 되어 포커스가 사라진다 → 방금 생긴 [거두기]로
      this.keepFocus(() => this.signalEl.querySelector<HTMLButtonElement>('.signal.mine button') ?? this.signalBtn);
    }
  }

  private async endNow(): Promise<void> {
    const ok = await confirmDialog({
      title: '지금 대화를 끝낼까요?',
      body: '끝나면 두 사람 모두 더 보낼 수 없고, 원문은 바로 지워져요. 집계 영수증만 24시간 남아요.',
      confirm: '지금 끝내기',
      cancel: '계속 대화하기',
      danger: true,
      returnFocus: this.endBtn,
    });
    if (!ok || this.ending) return;
    this.ending = true;
    setBusy(this.endBtn, true);
    try {
      const res = await this.ctx.cmd('end', {});
      if (res.outcome.status !== 'accepted' && res.outcome.code !== 'ROOM_CLOSED') {
        this.showAction(`! ${reasonText(reasonFromOutcome(res.outcome, this.ctx.dict))}`);
        this.ending = false;
        setBusy(this.endBtn, false);
      }
    } catch (e) {
      this.showAction(`! ${reasonText(reasonFromError(e))}`);
      this.ending = false;
      setBusy(this.endBtn, false);
    }
  }
}

