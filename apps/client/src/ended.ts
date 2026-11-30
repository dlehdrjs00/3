/**
 * 종료 화면: 집계 영수증(원문 없음) · 대화 시작 시각과 대화 시간(H8) · 삭제 시각 · 낱말 카드 저장 · 새 판.
 * 평가·점수·승패·화해·용서 판정 문구를 쓰지 않는다. 숫자만 보여 준다.
 * 새 판 요청 중 연결이 끊겨 결과를 모르면 "새 판이 열렸는지 확인 중"으로 두고, 다시 연결된 뒤 내 좌석 키가 없는 새 판을
 * '상대가 연 것'으로 단정하지 않는다(C15). 판정은 좌석 복귀로 받은 뷰로 한 번만 하고(열리지 않음 → [새 판 열기]를 다시 보인다,
 * 열렸지만 누가 열었는지 모름 → 그 안내), 새 판 상자는 보일 내용이 바뀔 때만 다시 그린다(키보드 포커스 유지, N2).
 * 클라이언트 N5: 결과를 잃은 새 판 요청(create)이 한 번이라도 있었던 방에서는, 그 뒤에 생긴 새 판도(옛 연결의 create가
 * 늦게 처리됐을 수 있으므로) 이 기기에 좌석이 없으면 '누가 열었는지 확인하지 못했어요'로 그린다. 상태 줄(aria-live)이 새 판
 * 흐름의 문장(여는 중·확인 중·열리지 않음·오류)을 들고 있을 때 상자 내용이 바뀌면 상태 줄도 상자와 같은 사실로 바꾼다.
 * CN5-R: 그 표시는 화면 메모리가 아니라 이 기기 저장소(storage.ts 'wm:rematchAsk:<방 ID>:<요청 토큰>')에 요청마다 따로 둔다.
 * 보낼 때 pending, 끊겨 결과를 잃으면 lost, 성공·거절 응답을 받으면 그 요청의 pending만 지운다. 그래서 새로 고친 화면, 같은 방
 * 종료 화면을 연 다른 탭, 응답 전에 닫힌 탭 뒤의 화면도 같은 판단을 한다. 다른 탭이 좌석·표시를 바꾸면(storage 사건) 상자를 다시
 * 그린다(같은 기기 탭이 연 새 판은 '새 판을 열었어요'로 바뀐다).
 * CN5-R2: 같은 기기 두 탭이 거의 동시에 누르고 이긴 탭이 응답 전에 닫히면, 진 탭의 거절(REMATCH_EXISTS)은 자기 표시만 지우고
 * 닫힌 탭의 pending은 남는다. 그래서 그 새 판을 '상대가 열었어요'로 단정하지 않고, 상태 줄도 서버 문장('…로 들어가 주세요')
 * 대신 상자와 같은 '누가 열었는지 확인하지 못했어요'를 쓴다. 다른 기기끼리 동시에 누른 흔한 경우는 남는 표시가 없어 그대로다.
 */
import type { AggregateReceipt, WMView } from '../../../packages/word-mass/src/contracts.ts';
import { h, replaceChildren, setBusy, setLiveText } from './dom.ts';
import { newRematchToken } from './ids.ts';
import { josa, localDateTime } from './lex.ts';
import { reasonFromError, reasonText } from './reasons.ts';
import type { PhaseScreen, RoomCtx } from './room.ts';
import { affectsRematch, findSeatByCode, loadRematchAsk, noteRematchAsk, saveCard, saveSeat, settleRematchAsk, type SavedCard } from './storage.ts';
import { appBar } from './ui.ts';

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function lineName(l: { headword: string; senseLabel?: string }): string {
  return l.senseLabel ? `${l.headword}(${l.senseLabel})` : l.headword;
}

/** 대화 시간: "12분 5초", 1분 미만 "45초" */
export function durationText(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return m > 0 ? `${m}분 ${sec}초` : `${sec}초`;
}

/** 표제어·숫자만 담은 SVG 카드 */
export function cardSvg(r: AggregateReceipt, names: { A: string; B: string }): string {
  const W = 640;
  const rowH = 30;
  const top = 132;
  const lines = r.lines.slice(0, 40);
  const H = top + Math.max(1, lines.length) * rowH + 96;
  const font = `'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',system-ui,sans-serif`;
  const date = new Date(r.endedAt).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
  const rows = lines
    .map((l, i) => {
      const y = top + i * rowH;
      return [
        `<text x="32" y="${y}" font-size="17" fill="#1d2b27">${xml(lineName(l))}</text>`,
        `<text x="250" y="${y}" font-size="16" fill="#1d2b27">${l.sentAtoB}</text>`,
        `<text x="340" y="${y}" font-size="16" fill="#1d2b27">${l.sentBtoA}</text>`,
        `<text x="430" y="${y}" font-size="16" fill="#1d2b27">${l.returned}</text>`,
        `<text x="520" y="${y}" font-size="16" fill="#1d2b27">${l.final.A} · ${l.final.B}</text>`,
      ].join('');
    })
    .join('');
  const empty = lines.length === 0 ? `<text x="32" y="${top}" font-size="16" fill="#55615d">움직인 낱말이 없어요.</text>` : '';
  const more = r.lines.length > lines.length ? `<text x="32" y="${H - 64}" font-size="13" fill="#55615d">외 ${r.lines.length - lines.length}개</text>` : '';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${xml(font)}">`,
    `<rect width="${W}" height="${H}" rx="18" fill="#f6f3ec"/>`,
    `<text x="32" y="48" font-size="24" font-weight="700" fill="#1d2b27">낱말 카드</text>`,
    `<text x="32" y="74" font-size="14" fill="#55615d">${xml(date)} · 사전 ${xml(r.dictVersion)}</text>`,
    `<text x="32" y="104" font-size="13" fill="#55615d">낱말</text>`,
    `<text x="250" y="104" font-size="13" fill="#55615d">${xml(names.A)}→${xml(names.B)}</text>`,
    `<text x="340" y="104" font-size="13" fill="#55615d">${xml(names.B)}→${xml(names.A)}</text>`,
    `<text x="430" y="104" font-size="13" fill="#55615d">반대 방향</text>`,
    `<text x="520" y="104" font-size="13" fill="#55615d">끝 ${xml(names.A)} · ${xml(names.B)}</text>`,
    rows,
    empty,
    more,
    `<text x="32" y="${H - 36}" font-size="14" fill="#1d2b27">총 이동 ${xml(names.A)}→${xml(names.B)} ${r.totalMoved.AtoB} · ${xml(names.B)}→${xml(names.A)} ${r.totalMoved.BtoA} · 메시지 ${r.messageCount.A + r.messageCount.B}</text>`,
    `</svg>`,
  ].join('');
}

function download(name: string, text: string, type: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name, class: 'sr-only' }, name);
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1000);
}

const NOT_OPENED_TEXT = '새 판이 열리지 않았어요. 다시 열어 주세요.';

function unknownOpenedText(code: string): string {
  return `새 판이 열렸어요(코드 ${code}). 누가 열었는지는 확인하지 못했어요.`;
}

export class EndedScreen implements PhaseScreen {
  readonly el: HTMLElement;
  private readonly rematchBox: HTMLElement;
  private readonly status: HTMLElement;
  /** 새 판 상자에 지금 그려 둔 내용의 열쇠(같으면 다시 그리지 않는다) */
  private rematchKey = '';
  private busy = false;
  /**
   * 새 판 요청의 결과: none(모를 것 없음) · checking(응답 전에 연결이 끊겨 확인 중) ·
   * unknown(다시 연결된 뒤 새 판이 있음을 봤지만 내가 연 것인지 모름)
   */
  private rematchState: 'none' | 'checking' | 'unknown' = 'none';
  /** 다른 탭이 이 기기 저장소의 좌석 키·새 판 요청 표시를 바꾸면 새 판 상자를 다시 그린다(CN5-R) */
  private readonly onStorage = (e: StorageEvent): void => {
    if (!affectsRematch(e.key, this.ctx.roomId)) return;
    this.renderRematch(this.ctx.view());
  };
  /** 새 판 흐름이 상태 줄에 마지막으로 쓴 문장(없으면 null). 상태 줄이 아직 이 문장이면 상자가 바뀔 때 함께 맞춘다 */
  private rematchSaid: string | null = null;

  constructor(private readonly ctx: RoomCtx) {
    const v = ctx.view();
    const names = v.roleNames;
    const ended = v.ended;
    // 스스로 읽히는 상태 문단: announce()로 다시 알리지 않는다
    this.status = h('p', { class: 'form-status', 'aria-live': 'polite' });
    this.rematchBox = h('div', { class: 'rematch' });

    let body: HTMLElement[];
    if (!ended) {
      body = [h('section', { class: 'card' }, h('h1', null, '대화가 끝났어요'), h('p', null, '집계 영수증을 불러오는 중이에요.'))];
    } else {
      const r = ended.receipt;
      const reason = ended.reason === 'manual' ? '직접 종료' : '시간 만료';
      const by = ended.reason === 'manual' && ended.by ? ` · ${josa(names[ended.by], '이', '가')} 끝냈어요` : '';
      const table = h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'receipt-table stack' },
          h('caption', null, '표제어별 이동 집계'),
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              h('th', { scope: 'col' }, '표제어'),
              h('th', { scope: 'col' }, `${names.A}→${names.B}`),
              h('th', { scope: 'col' }, `${names.B}→${names.A}`),
              h('th', { scope: 'col' }, '반대 방향으로 건너간 수'),
              h('th', { scope: 'col' }, '한 방향만'),
              h('th', { scope: 'col' }, `끝 잔액(${names.A} · ${names.B})`),
            ),
          ),
          h(
            'tbody',
            null,
            r.lines.length === 0
              ? h('tr', null, h('td', { colspan: '6', class: 'hint' }, '이번 판에는 움직인 이동어가 없어요.'))
              : r.lines.map((l) =>
                  h(
                    'tr',
                    { dataset: { lex: l.lexemeId } },
                    h('th', { scope: 'row' }, lineName(l)),
                    h('td', { 'data-label': `${names.A}→${names.B}` }, String(l.sentAtoB)),
                    h('td', { 'data-label': `${names.B}→${names.A}` }, String(l.sentBtoA)),
                    h('td', { 'data-label': '반대 방향으로 건너간 수' }, String(l.returned)),
                    h('td', { 'data-label': '한 방향만' }, l.oneWay ? '예 →' : '아니요 ⇄'),
                    h('td', { 'data-label': `끝 잔액(${names.A} · ${names.B})` }, `${l.final.A} · ${l.final.B}`),
                  ),
                ),
          ),
        ),
      );
      const oneWay = r.lines.filter((l) => l.oneWay);
      const saveBtn = h('button', { type: 'button', class: 'btn' }, '낱말 카드 저장');
      saveBtn.addEventListener('click', () => this.saveCardNow(r));
      const started = r.startedAt;
      const when =
        started !== null
          ? h(
              'dl',
              { class: 'ended-when' },
              h('dt', null, '대화 시작'),
              h('dd', { class: 'started-at' }, localDateTime(started)),
              h('dt', null, '대화 시간'),
              h('dd', { class: 'duration' }, durationText(r.endedAt - started)),
            )
          : h('p', { class: 'hint ended-when' }, '대화를 시작하기 전에 끝났어요.');
      body = [
        h(
          'section',
          { class: 'card ended-head' },
          h('h1', null, `대화가 끝났어요(${reason})`),
          h('p', { class: 'hint' }, `${localDateTime(ended.at)}${by}`),
          when,
          h('p', { class: 'purge' }, `◷ 이 기록은 ${localDateTime(ended.purgeAt)}에 삭제됩니다.`),
          h('p', { class: 'hint' }, '원문은 대화가 끝나는 순간 서버에서 지워졌어요. 아래에는 낱말과 숫자만 있어요.'),
        ),
        h(
          'section',
          { class: 'card' },
          h('h2', null, '집계 영수증'),
          table,
          h(
            'dl',
            { class: 'totals' },
            h('dt', null, '총 이동'),
            h('dd', null, `${names.A}→${names.B} ${r.totalMoved.AtoB}개 · ${names.B}→${names.A} ${r.totalMoved.BtoA}개`),
            h('dt', null, '메시지 수'),
            h('dd', null, `${names.A} ${r.messageCount.A} · ${names.B} ${r.messageCount.B}`),
            h('dt', null, '한 방향만 이동한 말'),
            h('dd', null, oneWay.length ? oneWay.map((l) => lineName(l)).join(' · ') : '없음'),
          ),
        ),
        h('section', { class: 'card' }, h('h2', null, '다음'), h('div', { class: 'big-actions' }, saveBtn), this.rematchBox, this.status),
      ];
    }
    this.el = h('div', { class: 'page ended' }, appBar(), h('main', { id: 'main', tabindex: '-1', class: 'page-main' }, ...body));
    this.renderRematch(v);
    window.addEventListener('storage', this.onStorage);
  }

  update(v: WMView): void {
    if (this.rematchState === 'checking' && this.ctx.conn.isBoundTo(this.ctx.roomId)) {
      // 다시 연결되어 좌석 복귀로 받은 뷰로 한 번 판정한다
      const code = v.ended?.rematchCode ?? null;
      if (!code) {
        this.rematchState = 'none';
        this.sayRematch(NOT_OPENED_TEXT, true);
      } else if (findSeatByCode(code)) {
        this.rematchState = 'none';
        this.sayRematch('');
      } else {
        this.rematchState = 'unknown';
        this.sayRematch(unknownOpenedText(code));
      }
    }
    this.renderRematch(v);
  }

  destroy(): void {
    window.removeEventListener('storage', this.onStorage);
  }

  private saveCardNow(r: AggregateReceipt): void {
    const v = this.ctx.view();
    const card: SavedCard = {
      savedAt: Date.now(),
      endedAt: r.endedAt,
      dictVersion: r.dictVersion,
      roleNames: { A: v.roleNames.A, B: v.roleNames.B },
      messageCount: { ...r.messageCount },
      totalMoved: { ...r.totalMoved },
      lines: r.lines.map((l) => ({
        headword: lineName(l),
        sentAtoB: l.sentAtoB,
        sentBtoA: l.sentBtoA,
        returned: l.returned,
        oneWay: l.oneWay,
        final: { ...l.final },
      })),
    };
    const n = saveCard(card);
    const d = new Date(r.endedAt);
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    try {
      // 파일 이름은 ASCII 로(일부 브라우저는 한글 이름을 'download'로 바꾼다)
      download(`word-card-${stamp}.svg`, cardSvg(r, v.roleNames), 'image/svg+xml');
    } catch {
      // 내려받기를 못 해도 기기 저장은 됐다
    }
    this.say(`✓ 낱말 카드를 이 기기에 저장했어요(모두 ${n}장). SVG 파일도 내려받았어요.`, true);
  }

  private say(text: string, again = false): void {
    this.rematchSaid = null;
    setLiveText(this.status, text, again);
  }

  /** 새 판 흐름의 상태 문장(상자가 바뀌면 renderRematch가 상자와 같은 사실로 맞춘다) */
  private sayRematch(text: string, again = false): void {
    setLiveText(this.status, text, again);
    this.rematchSaid = text;
  }

  /** 새 판 상자 열쇠에 맞는 상태 문장. 'open'은 맞출 문장이 없다(null) */
  private boxSentence(key: string, code: string | null): string | null {
    if (!code) return null;
    if (key.startsWith('mine:')) return `새 판을 열었어요(코드 ${code}).`;
    if (key.startsWith('unknown:')) return unknownOpenedText(code);
    if (key.startsWith('theirs:')) return `상대가 새 판을 열었어요(코드 ${code}).`;
    return null;
  }

  /** syncStatus=false: 상태 줄은 부른 쪽이 곧 정한다(오류 응답 직후) */
  private renderRematch(v: WMView, syncStatus = true): void {
    // 이 탭이 새 판 요청을 보내는 중(busy)에는 상자도 상태 줄도 바꾸지 않는다: 그 사이 보인 새 판은 내 요청의 결과일 수 있고,
    // 응답(성공 → 새 로비, 오류·끊김 → 여기서 다시 그림)이 곧 정한다(누른 쪽 상자가 잠깐 '누가 열었는지 모름'으로 깜박이지 않게)
    if (this.busy) return;
    const code = v.ended?.rematchCode ?? null;
    const mine = code ? findSeatByCode(code) : null;
    const key =
      this.rematchState === 'checking' ? 'checking' : code ? `${mine ? 'mine' : this.unknownWho() ? 'unknown' : 'theirs'}:${code}` : 'open';
    if (key === this.rematchKey) return;
    const prevKey = this.rematchKey;
    this.rematchKey = key;
    // 상자 안에 키보드 포커스가 있었으면 새로 그린 상자의 첫 단추(없으면 안내 문장)로 옮긴다(<body>로 사라지지 않게)
    const hadFocus = !!document.activeElement && this.rematchBox.contains(document.activeElement);
    this.drawRematch(code, !!mine);
    if (hadFocus) (this.rematchBox.querySelector<HTMLElement>('button') ?? this.rematchBox.querySelector<HTMLElement>('.rematch-note'))?.focus({ preventScroll: true });
    // 상태 줄이 새 판 흐름의 문장(예: '열리지 않았어요')을 아직 들고 있으면 상자와 같은 사실로 맞춘다(클라이언트 N5)
    if (!syncStatus || this.rematchSaid === null || this.status.textContent !== this.rematchSaid) return;
    const sentence = this.boxSentence(key, code);
    if (sentence !== null) this.sayRematch(sentence);
    else if (key === 'open' && prevKey !== 'checking' && prevKey !== 'open' && prevKey !== '') this.sayRematch('');
  }

  /**
   * 이 기기에 좌석이 없는 새 판을 '누가 열었는지 모름'으로 그릴지: 이 기기가 이 방에서 보낸 새 판 요청 가운데 결과를 모르는 것이
   * 있으면 그렇다(이 화면이든 새로 고치기 전 화면이든 다른 탭이든, CN5-R)
   */
  private unknownWho(): boolean {
    return this.rematchState === 'unknown' || loadRematchAsk(this.ctx.roomId) !== null;
  }

  private drawRematch(code: string | null, mine: boolean): void {
    if (this.rematchState === 'checking') {
      // 새 판 요청 뒤 연결이 끊겨 결과를 모른다: 다시 연결되어 뷰를 받을 때까지 기다린다
      replaceChildren(this.rematchBox, h('p', { class: 'rematch-note', tabindex: '-1' }, '새 판이 열렸는지 확인 중이에요. 다시 연결되면 알려 드려요.'));
      return;
    }
    if (code) {
      const go = h('button', { type: 'button', class: 'btn primary' }, '들어가기');
      go.addEventListener('click', () => {
        const seat = findSeatByCode(code);
        if (seat) this.ctx.goRoom(seat.roomId);
        else location.hash = `#/join/${code}`;
      });
      if (!mine && this.unknownWho()) {
        // 내가 연 판인데 응답만 잃었거나, 결과를 잃은 내 요청이 늦게 처리됐을 수도 있다: 상대가 열었다고 단정하지 않는다
        const why =
          this.rematchState === 'unknown'
            ? '연결이 끊긴 사이에 열려 누가 열었는지 확인하지 못했어요.'
            : '이 기기에서 보낸 새 판 요청의 결과를 확인하지 못해서, 이 새 판도 누가 열었는지 확인하지 못했어요.';
        replaceChildren(
          this.rematchBox,
          h('p', { class: 'rematch-note' }, `새 판이 열렸어요: 코드 ${code} `, go),
          h(
            'p',
            { class: 'hint rematch-unknown' },
            `${why} 상대가 연 판이면 [들어가기]를 누르세요. 내가 연 판이었다면 이 기기는 그 좌석 정보를 받지 못했어요 — 상대에게 코드를 알려 주고, 함께 처음 화면에서 새 방을 만들어 주세요.`,
          ),
        );
        return;
      }
      replaceChildren(this.rematchBox, h('p', { class: 'rematch-note' }, mine ? `새 판을 열었어요: 코드 ${code} ` : `상대가 새 판을 열었어요: 코드 ${code} `, go));
      return;
    }
    const btn = h('button', { type: 'button', class: 'btn primary rematch-open' }, '새 판 열기');
    if (this.busy) setBusy(btn, true);
    btn.addEventListener('click', () => void this.openRematch());
    replaceChildren(this.rematchBox, btn, h('p', { class: 'hint' }, '빈 이력과 새 지급(각자 1개씩)으로 같은 상대와 다시 해요. 상대에게는 새 코드가 보여요.'));
  }

  private async openRematch(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    // 누르는 동안 포커스를 잃지 않도록 disabled 대신 aria-disabled(C6)
    const btn = (): HTMLElement | null => this.rematchBox.querySelector<HTMLElement>('.rematch-open');
    const b0 = btn();
    if (b0) setBusy(b0, true);
    this.sayRematch('새 판을 여는 중…');
    // 응답 전에 이 탭이 닫히거나 화면을 떠나도 새로 고친 화면·다른 탭이 결과를 모른다는 것을 알도록 먼저 적는다(CN5-R).
    // 요청마다 토큰을 따로 두어, 결과를 알게 되면 이 요청의 표시만 지운다(CN5-R2)
    const token = newRematchToken();
    noteRematchAsk(this.ctx.roomId, 'pending', token);
    try {
      const r = await this.ctx.conn.create({ rematchOf: this.ctx.roomId });
      const code = (r.view as WMView).code;
      saveSeat({ roomId: r.roomId, seatId: r.seatId, reconnectKey: r.reconnectKey, code });
      settleRematchAsk(this.ctx.roomId, token);
      this.ctx.goRoom(r.roomId);
    } catch (e) {
      this.busy = false;
      const b1 = btn();
      if (b1) setBusy(b1, false);
      const reason = reasonFromError(e);
      // 화면을 떠남: 요청이 서버에 닿았는지 모르므로 pending 표시를 그대로 둔다
      if (reason.code === 'RELEASED' || reason.code === 'CANCELLED') return;
      if (reason.code === 'DISCONNECTED') {
        // 서버가 새 판을 만들었는지 알 수 없다(C15): 다시 연결되어 뷰를 받으면 update()에서 판정한다.
        // 그 판정 뒤에도 이 요청이 옛 연결에서 늦게 처리될 수 있으므로 표시(lost)를 이 기기에 남긴다(클라이언트 N5·CN5-R)
        noteRematchAsk(this.ctx.roomId, 'lost', token);
        this.rematchState = 'checking';
        this.sayRematch('연결이 끊겨 새 판이 열렸는지 확인 중이에요.');
        this.renderRematch(this.ctx.view());
        return;
      }
      // 서버가 거절했다(이 요청은 새 판을 만들지 않음): 이 요청의 pending 표시만 지운다. 상자를 먼저 맞추고 상태 줄은 이 오류로 둔다
      settleRematchAsk(this.ctx.roomId, token);
      this.renderRematch(this.ctx.view(), false);
      const code = this.ctx.view().ended?.rematchCode ?? null;
      if (reason.code === 'REMATCH_EXISTS' && code && this.rematchKey === `unknown:${code}`) {
        // 이 기기의 다른 요청(응답 전에 닫힌 탭 등) 결과를 모른다: 서버 문장('…로 들어가 주세요')은 상대가 연 판이라고 들리므로
        // 상자와 같은 사실을 말한다(CN5-R2). 다른 기기끼리 동시에 누른 흔한 경우는 상자가 '상대가 열었어요'라 서버 문장 그대로다
        this.sayRematch(unknownOpenedText(code), true);
        return;
      }
      this.sayRematch(`! ${reasonText(reason)}`, true);
    }
  }
}
