/**
 * 종료 화면: 집계 영수증(원문 없음) · 대화 시작 시각과 대화 시간(H8) · 삭제 시각 · 낱말 카드 저장 · 새 판.
 * 평가·점수·승패·화해·용서 판정 문구를 쓰지 않는다. 숫자만 보여 준다.
 *
 * 새 판(좌석 복구 계약 v2 R6·R7, ARCHITECTURE 10장):
 * - [새 판 열기]는 보내기 전에 보류 기록('rematch:<이 방>', 기기 공유 키)을 적고 그 요청 키로 create를 보낸다.
 *   응답을 잃으면(보낸 뒤 끊김) 이 화면이 있는 동안 다시 연결되는 대로 옛 방 좌석 복귀 뒤 **같은 키**로 다시 보낸다.
 *   서버는 같은 키를 한 번만 실행하므로, 이미 열린 새 판이면 처음 배정된 내 좌석으로 돌아온다(recovered) → 그 방으로 간다.
 *   끊긴 뒤 15초 안에 다시 보내지 못하면 결과 미확인으로 두고, 다시 연결되면 recover로 확인한다.
 * - 이 기기에 확인되지 않은 새 판 기록이 남아 있는 동안(이 탭·다른 탭·새로 고치기 전 화면·응답 전에 닫힌 탭) 새 판 코드가 보이면
 *   상자는 '새 판을 확인하고 있어요'이고 코드 입장([들어가기])을 보이지 않는다. 확인 결과 이 기기 요청이 연 판이면
 *   '새 판을 열었어요'([들어가기] = 내 좌석으로 복귀), 아니면 '상대가 새 판을 열었어요'([들어가기] = 코드 입장).
 *   6단계의 '누가 열었는지 확인하지 못했어요'와 그 상자의 코드 입장(내가 연 판의 상대 몫 좌석을 차지할 수 있던 길)은 없앴다.
 * - 두 참가자가 동시에 누르면 서버가 한 판만 연다. 진 쪽은 REMATCH_EXISTS를 받고(기록 삭제) 깜박임 없이 '상대가 새 판을 열었어요'.
 *   같은 기기 두 탭이 거의 동시에 서로 다른 키로 누르면 진 탭은 남은 키를 recover로 확인해 같은 좌석으로 간다(R7).
 * - 확인(recover)은 화면 연결이 옛 방에 묶여 있을 때만(서버에 닿는다는 뜻) 하고, 실패가 거듭되면 간격을 늘린다(최대 60초).
 * - 상자는 보일 내용이 바뀔 때만 다시 그린다(키보드 포커스 유지, N2). 상태 줄(aria-live)이 새 판 흐름의 문장을 들고 있을 때
 *   상자 내용이 바뀌면 상태 줄도 상자와 같은 사실로 바꾼다(N5). '확인 중'이던 상자가 결과로 바뀌면 그 결과를 한 번 알린다.
 * - 이 화면을 떠나면(의도한 떠남) 보내던 새 판 요청의 자동 재전송을 멈춘다. 기록은 남아 다음 확인에서 정리된다.
 */
import { GAME_ID, type AggregateReceipt, type WMView } from '../../../packages/word-mass/src/contracts.ts';
import { h, replaceChildren, setBusy, setLiveText } from './dom.ts';
import { noStorageNote, RESENDING_TEXT } from './home.ts';
import { josa, localDateTime } from './lex.ts';
import type { ConnStatus } from './net.ts';
import { groupByKey, rematchBoxKind, rematchPurpose, unconfirmedRematch, type PendingRecord, type RematchBoxKind } from './pending.ts';
import { reasonFromError, reasonText } from './reasons.ts';
import type { PhaseScreen, RoomCtx } from './room.ts';
import { sendSeatRequest, sweepRecords, type SweepResult } from './seatreq.ts';
import { findSeatByCode, saveCard, type SavedCard } from './storage.ts';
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
const OPENING_TEXT = '새 판을 여는 중…';
/** 이 탭이 보낸 새 판 요청을 15초 안에 다시 보내지 못함(결과 미확인) */
export const REMATCH_UNCONFIRMED_TEXT = '연결이 끊겨 새 판이 열렸는지 아직 확인하지 못했어요. 다시 연결되면 확인해요.';
/** 상자: 이 기기에 확인되지 않은 새 판 요청이 남아 있는데 새 판 코드가 보임(코드 입장 없음) */
export const REMATCH_CHECKING_TEXT = '새 판을 확인하고 있어요. 이 기기에서 보낸 새 판 요청의 결과를 서버에서 확인하면 [들어가기]가 보여요.';

/** 확인(recover) 사이 최소 간격과 실패가 거듭될 때의 최대 간격 */
const CHECK_MIN_GAP_MS = 3_000;
const CHECK_MAX_GAP_MS = 60_000;
/** 확인되지 않은 기록이 있는 동안 상자를 다시 판단하는 주기(저장소 읽기만, 확인은 위 간격을 지킨다) */
const RECHECK_EVERY_MS = 5_000;
/** REMATCH_EXISTS 뒤 새 판 코드가 담긴 뷰를 기다리며 [새 판 열기]를 막아 두는 최대 시간 */
const EXISTS_HOLD_MS = 5_000;

export class EndedScreen implements PhaseScreen {
  readonly el: HTMLElement;
  private readonly rematchBox: HTMLElement;
  private readonly status: HTMLElement;
  /** 새 판 상자에 지금 그려 둔 내용의 열쇠(같으면 다시 그리지 않는다) */
  private rematchKey = '';
  /** 이 탭이 새 판 요청을 보내는 중(응답을 기다림) */
  private busy = false;
  /** 이 탭이 연 새 판 요청 기록. 결과를 모른 채 끝나면 남아 있어 다시 누를 때 같은 키로 보낸다 */
  private rematchRec: PendingRecord | null = null;
  /** 화면을 떠나면 보내던 새 판 요청의 자동 재전송을 멈춘다(의도한 떠남) */
  private readonly abort = new AbortController();
  private destroyed = false;
  /** 확인(recover) 진행 중 */
  private checking = false;
  private lastCheckAt = 0;
  private checkFails = 0;
  private readonly recheckTimer: number;
  /** 이 탭이 보낸 새 판 요청이 결과 미확인으로 끝났다: 확인이 끝나면 결과를 상태 줄로 알린다 */
  private announceCheck = false;
  /** 다른 탭이 이 기기 저장소의 좌석·보류 기록을 바꾸면 새 판 상자를 다시 판단한다 */
  private readonly onStorage = (e: StorageEvent): void => {
    if (e.key !== null && !e.key.startsWith('wm:seat:') && !e.key.startsWith('wm:req:')) return;
    this.renderRematch(this.ctx.view());
  };
  /** 새 판 흐름이 상태 줄에 마지막으로 쓴 문장(없으면 null). 상태 줄이 아직 이 문장이면 상자가 바뀔 때 함께 맞춘다 */
  private rematchSaid: string | null = null;
  /**
   * REMATCH_EXISTS를 받았는데 옛 방 뷰에 아직 새 판 코드가 없다(서버의 뷰 발행이 거절 응답보다 늦게 옴): 이 시각까지 [새 판 열기]를
   * 누를 수 없게 두어(진 쪽 깜박임 방지) 곧 올 뷰로 '상대가 새 판을 열었어요'를 그린다
   */
  private existsUntil = 0;
  private existsTimer = 0;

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
        h('section', { class: 'card' }, h('h2', null, '다음'), h('div', { class: 'big-actions' }, saveBtn), this.rematchBox, this.status, noStorageNote()),
      ];
    }
    this.el = h('div', { class: 'page ended' }, appBar(), h('main', { id: 'main', tabindex: '-1', class: 'page-main' }, ...body));
    this.renderRematch(v);
    window.addEventListener('storage', this.onStorage);
    this.recheckTimer = window.setInterval(() => {
      // '확인 중' 상자도 다시 판단한다: 앱 시작 확인(main.ts) 등 이 화면 밖의 확인이 기록을 정리했으면 저장된 좌석으로 상자를 바꾼다
      // (그 확인은 이 화면에 알리지 않고, 같은 탭의 저장은 storage 사건도 오지 않는다)
      if (!this.destroyed && (unconfirmedRematch(this.ctx.roomId).length > 0 || this.rematchKey.startsWith('checking:'))) this.renderRematch(this.ctx.view());
    }, RECHECK_EVERY_MS);
  }

  update(v: WMView): void {
    // 다시 연결되어 좌석 복귀로 받은 뷰도 여기로 온다: 상자를 다시 판단하고 남은 기록을 확인한다
    this.renderRematch(v);
  }

  onConn(s: ConnStatus): void {
    if (!this.busy) return;
    // 보내던 새 판 요청의 응답을 잃음: 다시 연결되면 같은 요청으로 이어서 보낸다(net.ts)
    if (s.state !== 'open') this.sayRematch(RESENDING_TEXT);
    else if (this.status.textContent === RESENDING_TEXT) this.sayRematch(OPENING_TEXT);
  }

  destroy(): void {
    this.destroyed = true;
    window.removeEventListener('storage', this.onStorage);
    window.clearInterval(this.recheckTimer);
    window.clearTimeout(this.existsTimer);
    // 의도한 떠남: 보내던 새 판 요청의 자동 재전송을 멈춘다(기록은 남김)
    this.abort.abort();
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

  /** 새 판 상자 열쇠에 맞는 상태 문장. 'open'·'checking'은 맞출 문장이 없다(null) */
  private boxSentence(key: string, code: string | null): string | null {
    if (!code) return null;
    if (key.startsWith('mine:')) return `새 판을 열었어요(코드 ${code}).`;
    if (key.startsWith('theirs:')) return `상대가 새 판을 열었어요(코드 ${code}).`;
    return null;
  }

  /** syncStatus=false: 상태 줄은 부른 쪽이 곧 정한다(오류 응답 직후) */
  private renderRematch(v: WMView, syncStatus = true): void {
    if (this.destroyed) return;
    // 이 탭이 새 판 요청을 보내는 중(busy)에는 상자도 상태 줄도 바꾸지 않는다: 그 사이 보인 새 판은 내 요청의 결과일 수 있고,
    // 응답(성공 → 새 로비, 거절·결과 미확인 → 여기서 다시 그림)이 곧 정한다(두 참가자 동시 새 판의 진 쪽이 깜박이지 않게)
    if (this.busy) return;
    const code = v.ended?.rematchCode ?? null;
    const mine = code ? findSeatByCode(code) : null;
    const kind = rematchBoxKind(code, !!mine, unconfirmedRematch(this.ctx.roomId).length);
    if (this.pressedThenExists) {
      if (mine) {
        // [새 판 열기]를 누른 탭: 같은 기기 다른 탭(다른 키)이 연 새 판의 좌석이 확인됐다 → 그 좌석으로 간다(R7)
        this.pressedThenExists = false;
        this.ctx.goRoom(mine.roomId);
        return;
      }
      if (kind !== 'checking') this.pressedThenExists = false;
    }
    const key = kind === 'open' ? 'open' : `${kind}:${code}`;
    if (key !== this.rematchKey) {
      const prevKey = this.rematchKey;
      this.rematchKey = key;
      // 상자 안에 키보드 포커스가 있었으면 새로 그린 상자의 첫 단추(없으면 안내 문장)로 옮긴다(<body>로 사라지지 않게)
      const hadFocus = !!document.activeElement && this.rematchBox.contains(document.activeElement);
      this.drawRematch(kind, code);
      if (hadFocus) (this.rematchBox.querySelector<HTMLElement>('button') ?? this.rematchBox.querySelector<HTMLElement>('.rematch-note'))?.focus({ preventScroll: true });
      const sentence = this.boxSentence(key, code);
      if (sentence !== null && prevKey.startsWith('checking:') && !this.announceCheck) {
        // '확인 중'이던 상자가 결과로 바뀌었다: 그 결과를 한 번 알린다(새로 고친 뒤의 확인 등)
        this.sayRematch(sentence);
      } else if (syncStatus && this.rematchSaid !== null && this.status.textContent === this.rematchSaid) {
        // 상태 줄이 새 판 흐름의 문장을 아직 들고 있으면 상자와 같은 사실로 맞춘다(클라이언트 N5)
        if (sentence !== null) this.sayRematch(sentence);
        else if (key === 'open' && prevKey !== 'open' && prevKey !== '') this.sayRematch('');
      }
    }
    this.maybeCheck();
  }

  private drawRematch(kind: RematchBoxKind, code: string | null): void {
    if (kind === 'checking') {
      // 이 기기가 보낸 새 판 요청의 결과를 모른다: 내가 연 판일 수 있으므로 코드 입장([들어가기])을 보이지 않는다(R6)
      replaceChildren(this.rematchBox, h('p', { class: 'rematch-note rematch-checking', tabindex: '-1' }, REMATCH_CHECKING_TEXT));
      return;
    }
    if (code && (kind === 'mine' || kind === 'theirs')) {
      const go = h('button', { type: 'button', class: 'btn primary' }, '들어가기');
      go.addEventListener('click', () => {
        const seat = findSeatByCode(code);
        if (seat) this.ctx.goRoom(seat.roomId);
        else if (unconfirmedRematch(this.ctx.roomId).length > 0) this.renderRematch(this.ctx.view());
        else location.hash = `#/join/${code}`;
      });
      replaceChildren(this.rematchBox, h('p', { class: 'rematch-note' }, kind === 'mine' ? `새 판을 열었어요: 코드 ${code} ` : `상대가 새 판을 열었어요: 코드 ${code} `, go));
      return;
    }
    const btn = h('button', { type: 'button', class: 'btn primary rematch-open' }, '새 판 열기');
    if (this.busy || Date.now() < this.existsUntil) setBusy(btn, true);
    btn.addEventListener('click', () => void this.openRematch());
    replaceChildren(this.rematchBox, btn, h('p', { class: 'hint' }, '빈 이력과 새 지급(각자 1개씩)으로 같은 상대와 다시 해요. 상대에게는 새 코드가 보여요.'));
  }

  /**
   * 주인 없는 새 판 기록을 recover로 확인한다(R6). 화면 연결이 옛 방에 묶여 있을 때만(서버에 닿음), 확인 사이 간격을 지킨다.
   * peek: 다른 탭이 아직 기다리는 키도 읽기만 한다(REMATCH_EXISTS를 받은 뒤 남은 키 확인, R7)
   */
  private maybeCheck(peek = false): void {
    if (this.destroyed || this.busy || this.checking) return;
    const recs = unconfirmedRematch(this.ctx.roomId);
    if (recs.length === 0) {
      this.checkFails = 0;
      return;
    }
    const now = Date.now();
    if (!peek && !groupByKey(recs, now).some((g) => !g.live)) return; // 다른 탭이 기다리는 중: 그 탭이 정하거나 주인이 사라지면 확인
    if (!this.ctx.conn.isBoundTo(this.ctx.roomId)) return; // 연결되면(update) 다시 온다
    const gap = Math.min(CHECK_MAX_GAP_MS, CHECK_MIN_GAP_MS * 2 ** this.checkFails);
    if (!peek && now - this.lastCheckAt < gap) return; // 주기 판단(RECHECK_EVERY_MS)이 다시 부른다
    this.checking = true;
    this.lastCheckAt = now;
    const purpose = rematchPurpose(this.ctx.roomId);
    void sweepRecords({ filter: (r) => r.purpose === purpose, peekLive: peek }).then(
      (res) => this.afterCheck(res),
      () => this.afterCheck(null),
    );
  }

  private afterCheck(res: SweepResult | null): void {
    this.checking = false;
    if (this.destroyed) return;
    this.checkFails = !res || res.unchecked > 0 ? this.checkFails + 1 : 0;
    const v = this.ctx.view();
    this.renderRematch(v, true);
    if (this.destroyed || this.busy || unconfirmedRematch(this.ctx.roomId).length > 0) return;
    if (this.announceCheck) {
      // 이 탭이 보낸 요청의 결과 미확인 → 확인 끝: 결과를 한 번 알린다(상자 맞춤이 이미 같은 문장을 썼으면 다시 읽히지 않는다)
      this.announceCheck = false;
      this.sayRematch(this.boxSentence(this.rematchKey, v.ended?.rematchCode ?? null) ?? NOT_OPENED_TEXT);
    }
  }

  /** [새 판 열기]를 눌렀는데 이미 새 판이 있다(REMATCH_EXISTS)고 들은 뒤, 이 기기의 다른 기록을 확인하는 중 */
  private pressedThenExists = false;

  private async openRematch(): Promise<void> {
    if (this.busy || this.destroyed || Date.now() < this.existsUntil) return;
    this.busy = true;
    this.announceCheck = false;
    this.pressedThenExists = false;
    // 누르는 동안 포커스를 잃지 않도록 disabled 대신 aria-disabled(C6)
    const btn = (): HTMLElement | null => this.rematchBox.querySelector<HTMLElement>('.rematch-open');
    const b0 = btn();
    if (b0) setBusy(b0, true);
    this.sayRematch(OPENING_TEXT);
    try {
      // 보내기 전에 보류 기록(기기 공유 키)을 적고 그 키로 보낸다. 같은 탭에서 다시 누르면 같은 기록·같은 키(R7)
      const r = await sendSeatRequest({
        spec: { kind: 'create', gameId: GAME_ID, params: { rematchOf: this.ctx.roomId }, purpose: rematchPurpose(this.ctx.roomId) },
        shared: true,
        reuse: this.rematchRec,
        signal: this.abort.signal,
        conn: this.ctx.conn,
        onRecord: (rec) => {
          this.rematchRec = rec;
        },
      });
      this.rematchRec = null;
      if (this.destroyed) return;
      this.ctx.goRoom(r.roomId);
    } catch (e) {
      this.busy = false;
      const b1 = btn();
      if (b1) setBusy(b1, false);
      if (this.destroyed) return;
      const reason = reasonFromError(e);
      // 화면을 떠남(의도한 떠남): 기록은 남아 다음 확인에서 정리된다
      if (reason.code === 'RELEASED' || reason.code === 'CANCELLED') return;
      if (reason.code === 'UNCONFIRMED' || reason.code === 'DISCONNECTED') {
        // 응답 유실 뒤 15초 안에 다시 보내지 못했다: 기록을 남기고, 다시 연결되면 recover로 확인해 결과를 알린다
        this.announceCheck = true;
        this.renderRematch(this.ctx.view(), false);
        this.sayRematch(REMATCH_UNCONFIRMED_TEXT, true);
        return;
      }
      if (reason.code === 'REMATCH_EXISTS') {
        // 이미 새 판이 있다. 이 기기의 다른 탭(다른 키)이 연 판일 수 있다: 좌석이 이미 저장됐으면 그리로, 남은 기록이 있으면 확인(R7)
        const code = this.ctx.view().ended?.rematchCode ?? null;
        const seat = code ? findSeatByCode(code) : null;
        if (seat) {
          this.ctx.goRoom(seat.roomId);
          return;
        }
        if (unconfirmedRematch(this.ctx.roomId).length > 0) {
          this.pressedThenExists = true;
          this.renderRematch(this.ctx.view(), false);
          this.maybeCheck(true);
          return;
        }
        if (!code) {
          // 서버는 이미 새 판이 있다는데 이 화면의 옛 방 뷰에는 아직 코드가 없다(뷰 발행이 거절 응답보다 늦음): 곧 올 뷰가 상자를
          // '상대가 새 판을 열었어요'로 바꿀 때까지 [새 판 열기]를 누를 수 없게 둔다(다시 눌러도 같은 거절). 오지 않으면 몇 초 뒤 풀린다
          this.existsUntil = Date.now() + EXISTS_HOLD_MS;
          const b2 = btn();
          if (b2) setBusy(b2, true);
          window.clearTimeout(this.existsTimer);
          this.existsTimer = window.setTimeout(() => {
            this.existsUntil = 0;
            const b3 = btn();
            if (!this.destroyed && !this.busy && b3) setBusy(b3, false);
          }, EXISTS_HOLD_MS);
        }
      }
      // 서버가 거절했다(이 요청은 새 판을 만들지 않음, 기록 삭제됨): 상자를 먼저 맞추고 상태 줄은 이 오류로 둔다.
      // 두 참가자 동시 새 판의 진 쪽: 상자 '상대가 새 판을 열었어요', 상태 줄은 서버 문장('…로 들어가 주세요')
      this.renderRematch(this.ctx.view(), false);
      this.sayRematch(`! ${reasonText(reason)}`, true);
    }
  }
}
