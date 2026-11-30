/**
 * 로비: 큰 초대 코드 + 링크 복사, 두 좌석 상태, 시작 카드 3종, 무료 정책 표, 이동어 예시, 종료·삭제 시점, [시작] 토글.
 * 상대가 아직 안 들어왔으면 "상대를 기다리는 중" — 봇은 없다.
 */
import type { CardId, Seat, WMView } from '../../../packages/word-mass/src/contracts.ts';
import { announce, h, setBusy, setLiveText } from './dom.ts';
import { josa } from './lex.ts';
import { reasonFromError, reasonFromOutcome, reasonText } from './reasons.ts';
import type { PhaseScreen, RoomCtx } from './room.ts';
import { appBar, freePolicyTable, movingExamples, RULE_LINE, timingNote } from './ui.ts';

export function joinLink(code: string): string {
  return `${location.origin}${location.pathname}#/join/${code}`;
}

async function copyText(text: string, fallbackInput: HTMLInputElement): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 아래 대체 방법
  }
  try {
    fallbackInput.focus();
    fallbackInput.select();
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

export class LobbyScreen implements PhaseScreen {
  readonly el: HTMLElement;
  private readonly seatEls: Record<Seat, { joined: HTMLElement; conn: HTMLElement; ready: HTMLElement; row: HTMLElement }>;
  private readonly startBtn: HTMLButtonElement;
  private readonly startNote: HTMLElement;
  private readonly cmdStatus: HTMLElement;
  private readonly cardBtns = new Map<CardId, HTMLButtonElement>();
  private busy = false;

  constructor(private readonly ctx: RoomCtx) {
    const v = ctx.view();
    const def = ctx.def;
    const me = v.you;
    const link = joinLink(v.code);
    const linkInput = h('input', { type: 'text', class: 'link-input', readonly: true, value: link, 'aria-label': '초대 링크' });
    const copyBtn = h('button', { type: 'button', class: 'btn' }, '링크 복사');
    // 스스로 읽히는 낭독 영역(aria-live): announce()로 다시 알리지 않는다(두 번 읽힘). 같은 결과를 다시 누르면 비웠다가 다시 써서 다시 읽힌다
    const copyStatus = h('span', { class: 'hint', 'aria-live': 'polite' });
    copyBtn.addEventListener('click', async () => {
      const ok = await copyText(link, linkInput);
      setLiveText(copyStatus, ok ? '✓ 링크를 복사했어요. 상대에게 보내 주세요.' : '복사하지 못했어요. 위 링크를 길게 눌러 복사해 주세요.', true);
    });

    const mkSeat = (s: Seat): { joined: HTMLElement; conn: HTMLElement; ready: HTMLElement; row: HTMLElement } => {
      const joined = h('span', { class: 'state' });
      const conn = h('span', { class: 'state' });
      const ready = h('span', { class: 'state' });
      const row = h(
        'li',
        { class: `seat-row${s === me ? ' me' : ''}` },
        h('span', { class: 'seat-name' }, v.roleNames[s], s === me ? h('small', null, ' (나)') : null),
        joined,
        conn,
        ready,
      );
      return { joined, conn, ready, row };
    };
    this.seatEls = { A: mkSeat('A'), B: mkSeat('B') };

    this.startBtn = h('button', { type: 'button', class: 'btn primary big start-btn', 'aria-pressed': 'false' }, '시작');
    this.startBtn.addEventListener('click', () => void this.toggleReady());
    this.startNote = h('p', { class: 'start-note', 'aria-live': 'polite' });
    // 명령 거절·오류 안내: 스스로 읽히는 낭독 영역이므로 announce()와 함께 쓰지 않는다(setLiveText만)
    this.cmdStatus = h('p', { class: 'form-status', 'aria-live': 'polite' });

    // 시작 카드 3종
    const cards = h(
      'div',
      { class: 'cards', role: 'radiogroup', 'aria-label': '시작 카드 고르기' },
      def.cards.map((c) => {
        const b = h(
          'button',
          { type: 'button', class: 'start-card', role: 'radio', 'aria-checked': 'false', dataset: { card: c.id } },
          h('span', { class: 'card-check', 'aria-hidden': 'true' }),
          h('strong', { class: 'card-title' }, c.title),
          h('span', { class: 'card-premise' }, c.premise),
          h(
            'span',
            { class: 'card-roles' },
            (['A', 'B'] as Seat[]).map((s) => h('span', { class: `card-role${s === me ? ' mine' : ''}` }, `${v.roleNames[s]}${s === me ? '(나)' : ''}: ${c.roleNotes[s]}`)),
          ),
          c.openers.length ? h('span', { class: 'card-openers' }, '제안 첫 문장: ', c.openers.map((o) => `“${o}”`).join(' · ')) : null,
        );
        b.addEventListener('click', () => void this.selectCard(c.id));
        this.cardBtns.set(c.id, b);
        return b;
      }),
    );
    cards.addEventListener('keydown', (e: KeyboardEvent) => {
      if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const list = [...this.cardBtns.values()];
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      const n = (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      list[n].focus();
    });

    this.el = h(
      'div',
      { class: 'page lobby' },
      appBar(),
      h(
        'main',
        { id: 'main', tabindex: '-1', class: 'page-main' },
        h(
          'section',
          { class: 'card invite' },
          h('h1', null, '대화방 로비'),
          h('p', { class: 'hint' }, '상대에게 초대 코드나 링크를 보내 주세요.'),
          // 비대화형 요소에 aria-label 대신 sr-only 문장(한 글자씩) + 보이는 큰 코드(aria-hidden), C17
          h('p', { class: 'sr-only' }, `초대 코드 ${v.code.split('').join(' ')}`),
          h('p', { class: 'big-code', 'aria-hidden': 'true' }, v.code),
          h('div', { class: 'link-row' }, linkInput, copyBtn),
          copyStatus,
        ),
        h(
          'section',
          { class: 'card seats' },
          h('h2', null, '두 좌석'),
          h('ul', { class: 'seat-list' }, this.seatEls.A.row, this.seatEls.B.row),
          h('div', { class: 'start-box' }, this.startBtn, this.startNote),
          this.cmdStatus,
          timingNote(),
        ),
        h(
          'section',
          { class: 'card' },
          h('h2', null, '시작 카드'),
          h('p', { class: 'hint' }, '상황과 배역 메모를 정해요. 카드를 바꾸면 두 사람의 [시작]이 풀려요.'),
          cards,
        ),
        h('section', { class: 'card' }, h('h2', null, '규칙'), h('p', { class: 'rule' }, RULE_LINE), freePolicyTable(def)),
        h('section', { class: 'card' }, h('h2', null, '이동어 예시'), movingExamples(def)),
      ),
    );
    this.render(v);
  }

  update(v: WMView): void {
    this.render(v);
  }

  destroy(): void {
    // 정리할 타이머 없음
  }

  private render(v: WMView): void {
    const me = v.you;
    const other: Seat = me === 'A' ? 'B' : 'A';
    for (const s of ['A', 'B'] as Seat[]) {
      const st = v.seats[s];
      const els = this.seatEls[s];
      els.joined.textContent = st.joined ? '● 들어옴' : '○ 아직 안 들어옴';
      els.joined.className = `state ${st.joined ? 'ok' : 'wait'}`;
      els.conn.textContent = !st.joined ? '' : st.connected ? '● 접속 중' : '✕ 연결 끊김';
      els.conn.className = `state ${st.connected ? 'ok' : 'off'}`;
      els.conn.hidden = !st.joined;
      els.ready.textContent = st.ready ? '✓ 준비' : '○ 준비 전';
      els.ready.className = `state ${st.ready ? 'ok' : 'wait'}`;
    }
    const partnerJoined = v.seats[other].joined;
    const myReady = v.seats[me].ready;
    const theirReady = v.seats[other].ready;
    this.startBtn.setAttribute('aria-pressed', String(myReady));
    const startText = myReady ? '✓ 시작을 눌렀어요(다시 누르면 취소)' : '시작';
    if (this.startBtn.textContent !== startText) this.startBtn.textContent = startText;
    // 상대가 없을 때만 진짜로 막고(disabled), 보내는 중에는 aria-disabled 로 포커스를 지킨다(C6)
    this.startBtn.disabled = !partnerJoined && !myReady;
    setBusy(this.startBtn, this.busy);
    const partner = v.roleNames[other];
    let note: string;
    if (!partnerJoined) note = `상대를 기다리는 중이에요. ${partner} 좌석이 비어 있어요. 초대 코드를 보내 주세요.`;
    else if (myReady && !theirReady) note = `${josa(partner, '이', '가')} [시작]을 누르면 서버 기준 20분이 시작돼요.`;
    else if (!myReady && theirReady) note = `${josa(partner, '은', '는')} 준비됐어요. [시작]을 누르면 바로 시작해요.`;
    else note = '두 사람 모두 [시작]을 누르면 서버 기준 20분이 시작돼요.';
    // 같은 문장을 다시 쓰지 않는다(aria-live 가 뷰마다 다시 읽지 않게, C8)
    if (this.startNote.textContent !== note) this.startNote.textContent = note;
    for (const [id, b] of this.cardBtns) {
      const on = id === v.cardId;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('selected', on);
      setBusy(b, this.busy);
    }
  }

  private async toggleReady(): Promise<void> {
    if (this.busy || this.startBtn.disabled) return;
    const v = this.ctx.view();
    const ready = !v.seats[v.you].ready;
    await this.run('ready', { ready }, ready ? '시작을 눌렀어요.' : '시작을 취소했어요.');
  }

  private async selectCard(cardId: CardId): Promise<void> {
    if (this.busy || this.ctx.view().cardId === cardId) return;
    const title = this.ctx.def.cards.find((c) => c.id === cardId)?.title ?? cardId;
    await this.run('selectCard', { cardId }, `시작 카드를 '${title}'(으)로 바꿨어요.`);
  }

  private async run(type: string, payload: unknown, okText: string): Promise<void> {
    this.busy = true;
    this.cmdStatus.textContent = '';
    this.render(this.ctx.view());
    try {
      const res = await this.ctx.cmd(type, payload);
      if (res.outcome.status === 'accepted') {
        announce(okText);
      } else {
        const r = reasonFromOutcome(res.outcome, this.ctx.dict, false);
        setLiveText(this.cmdStatus, `! ${reasonText(r)}`, true);
      }
    } catch (e) {
      setLiveText(this.cmdStatus, `! ${reasonText(reasonFromError(e))}`, true);
    } finally {
      this.busy = false;
      // 단계가 바뀌었으면(시작) 이 화면은 이미 사라졌다
      if (this.ctx.view().phase === 'lobby' && this.el.isConnected) {
        this.render(this.ctx.view());
        // 키보드로 누른 버튼이 사라지거나 막혀 포커스를 잃었으면 같은 역할의 버튼으로 돌려준다(C6)
        const a = document.activeElement;
        if (!a || a === document.body || !a.isConnected) {
          const back = type === 'ready' ? this.startBtn : this.cardBtns.get(this.ctx.view().cardId);
          if (back && !back.disabled) back.focus({ preventScroll: true });
        }
      }
    }
  }
}
