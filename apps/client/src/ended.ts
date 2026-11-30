/**
 * 종료 화면: 집계 영수증(원문 없음) · 대화 시작 시각과 대화 시간(H8) · 삭제 시각 · 낱말 카드 저장 · 새 판.
 * 평가·점수·승패·화해·용서 판정 문구를 쓰지 않는다. 숫자만 보여 준다.
 * 새 판 요청 중 연결이 끊겨 결과를 모르면 "새 판이 열렸는지 확인 중"으로 두고, 다시 연결된 뒤 내 좌석 키가 없는 새 판을
 * '상대가 연 것'으로 단정하지 않는다(C15). 판정은 좌석 복귀로 받은 뷰로 한 번만 하고(열리지 않음 → [새 판 열기]를 다시 보인다,
 * 열렸지만 누가 열었는지 모름 → 그 안내), 새 판 상자는 보일 내용이 바뀔 때만 다시 그린다(키보드 포커스 유지, N2).
 */
import type { AggregateReceipt, WMView } from '../../../packages/word-mass/src/contracts.ts';
import { h, replaceChildren, setBusy, setLiveText } from './dom.ts';
import { josa, localDateTime } from './lex.ts';
import { reasonFromError, reasonText } from './reasons.ts';
import type { PhaseScreen, RoomCtx } from './room.ts';
import { findSeatByCode, saveCard, saveSeat, type SavedCard } from './storage.ts';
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
  }

  update(v: WMView): void {
    if (this.rematchState === 'checking' && this.ctx.conn.isBoundTo(this.ctx.roomId)) {
      // 다시 연결되어 좌석 복귀로 받은 뷰로 한 번 판정한다
      const code = v.ended?.rematchCode ?? null;
      if (!code) {
        this.rematchState = 'none';
        this.say('새 판이 열리지 않았어요. 다시 열어 주세요.', true);
      } else if (findSeatByCode(code)) {
        this.rematchState = 'none';
        this.say('');
      } else {
        this.rematchState = 'unknown';
        this.say(`새 판이 열렸어요(코드 ${code}). 누가 열었는지는 확인하지 못했어요.`);
      }
    }
    this.renderRematch(v);
  }

  destroy(): void {
    // 정리할 것 없음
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
    setLiveText(this.status, text, again);
  }

  private renderRematch(v: WMView): void {
    const code = v.ended?.rematchCode ?? null;
    const mine = code ? findSeatByCode(code) : null;
    const key =
      this.rematchState === 'checking' ? 'checking' : code ? `${mine ? 'mine' : this.rematchState === 'unknown' ? 'unknown' : 'theirs'}:${code}` : 'open';
    if (key === this.rematchKey) return;
    this.rematchKey = key;
    // 상자 안에 키보드 포커스가 있었으면 새로 그린 상자의 첫 단추(없으면 안내 문장)로 옮긴다(<body>로 사라지지 않게)
    const hadFocus = !!document.activeElement && this.rematchBox.contains(document.activeElement);
    this.drawRematch(code, !!mine);
    if (hadFocus) (this.rematchBox.querySelector<HTMLElement>('button') ?? this.rematchBox.querySelector<HTMLElement>('.rematch-note'))?.focus({ preventScroll: true });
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
      if (!mine && this.rematchState === 'unknown') {
        // 내가 연 판인데 응답만 잃었을 수도 있다: 상대가 열었다고 단정하지 않는다
        replaceChildren(
          this.rematchBox,
          h('p', { class: 'rematch-note' }, `새 판이 열렸어요: 코드 ${code} `, go),
          h(
            'p',
            { class: 'hint rematch-unknown' },
            '연결이 끊긴 사이에 열려 누가 열었는지 확인하지 못했어요. 상대가 연 판이면 [들어가기]를 누르세요. 내가 연 판이었다면 이 기기는 그 좌석 정보를 받지 못했어요 — 상대에게 코드를 알려 주고, 함께 처음 화면에서 새 방을 만들어 주세요.',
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
    this.say('새 판을 여는 중…');
    try {
      const r = await this.ctx.conn.create({ rematchOf: this.ctx.roomId });
      const code = (r.view as WMView).code;
      saveSeat({ roomId: r.roomId, seatId: r.seatId, reconnectKey: r.reconnectKey, code });
      this.ctx.goRoom(r.roomId);
    } catch (e) {
      this.busy = false;
      const b1 = btn();
      if (b1) setBusy(b1, false);
      const reason = reasonFromError(e);
      if (reason.code === 'RELEASED' || reason.code === 'CANCELLED') return;
      if (reason.code === 'DISCONNECTED') {
        // 서버가 새 판을 만들었는지 알 수 없다(C15): 다시 연결되어 뷰를 받으면 update()에서 판정한다
        this.rematchState = 'checking';
        this.say('연결이 끊겨 새 판이 열렸는지 확인 중이에요.');
        this.renderRematch(this.ctx.view());
        return;
      }
      this.say(`! ${reasonText(reason)}`, true);
      this.renderRematch(this.ctx.view());
    }
  }
}
