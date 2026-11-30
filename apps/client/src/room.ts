/**
 * 방 화면(#/room/ROOMID): 좌석 복귀 → 단계별 화면(로비 · 대화 · 종료).
 *
 * - 이 기기의 localStorage 'wm:seat:<roomId>' 로 resume 한다. 같은 방을 두 탭에서 열면 둘 다 같은 좌석으로 복귀한다.
 * - 뷰 교체: 받은 version 이 지금 version 이상이면 바꾼다(같은 버전 갱신 있음).
 * - 서버 시각 보정: offset = view.serverNow - Date.now() (받은 순간). 남은 시간 = endsAt - (Date.now() + offset).
 * - 사전 내용 지문: 뷰의 dictHash 가 이 화면 번들의 dictFingerprint(같은 버전 사전)와 다르면 새로 고침 안내 띠를 띄운다.
 *   서버가 최종 권한이므로 발송은 막지 않는다(서버가 다시 분석해 다르면 PREVIEW_MISMATCH 등으로 거절한다).
 */
import type { CommandEnvelope, CommandResponse, JoinResult } from '../../../packages/room-core/src/contracts.ts';
import { GAME_ID, type CompiledDict, type DictDef, type Seat, type WMView } from '../../../packages/word-mass/src/contracts.ts';
import { dictFingerprint } from '../../../packages/word-mass/src/dict/fingerprint.ts';
import { ChatScreen } from './chat.ts';
import { announce, h, replaceChildren } from './dom.ts';
import { EndedScreen } from './ended.ts';
import { newCommandId } from './ids.ts';
import { dictDefFor, dictFor } from './lex.ts';
import { LobbyScreen } from './lobby.ts';
import { connection, TransportError, type ConnEvent, type ConnStatus, type Connection } from './net.ts';
import { reasonFromError, reasonText } from './reasons.ts';
import { findSeatByCode, forgetSeat, loadSeat, saveSeat, type StoredSeat } from './storage.ts';
import { appBar } from './ui.ts';

export interface RoomCtx {
  readonly roomId: string;
  readonly seat: StoredSeat;
  readonly conn: Connection;
  readonly dict: CompiledDict;
  readonly def: DictDef;
  view(): WMView;
  version(): number;
  /** 서버 기준 지금 시각 */
  serverNow(): number;
  /** 명령 보내기(응답 뷰는 자동 반영). 전송 오류는 TransportError 로 던진다 */
  cmd(type: string, payload: unknown): Promise<CommandResponse>;
  /** 연결 상태(끊김 안내용) */
  connStatus(): ConnStatus;
  /** 새 판 등으로 다른 방으로 옮긴다 */
  goRoom(roomId: string): void;
  me(): Seat;
  other(): Seat;
  myName(): string;
  partnerName(): string;
}

export interface PhaseScreen {
  readonly el: HTMLElement;
  update(v: WMView, prev: WMView): void;
  onConn?(s: ConnStatus): void;
  destroy(): void;
}

export const DICT_MISMATCH_TEXT = '화면의 사전이 서버와 달라요. 새로 고침해 주세요';

/**
 * 사전 지문 안내 띠. aria-live 영역은 처음부터 문서에 있어야 읽히므로 빈 채로 만들어 두고 내용만 바꾼다.
 * 화면(로비·대화·종료)이 바뀔 때마다 그 화면의 안내 자리(.banners 또는 main 맨 앞)로 옮긴다.
 */
function dictBannerEl(): { el: HTMLElement; set(mismatch: boolean, version: string): void } {
  const el = h('div', { class: 'dict-banner', role: 'status', 'aria-live': 'polite', hidden: true });
  let shown = false;
  return {
    el,
    set(mismatch: boolean, version: string) {
      if (mismatch === shown) return;
      shown = mismatch;
      if (!mismatch) {
        el.hidden = true;
        el.textContent = '';
        return;
      }
      replaceChildren(
        el,
        h('span', { class: 'dict-banner-text' }, h('span', { 'aria-hidden': 'true' }, '! '), `${DICT_MISMATCH_TEXT}.`, h('small', { class: 'sub' }, ` (사전 ${version})`)),
        h('button', { type: 'button', class: 'btn small', onClick: () => location.reload() }, '새로 고침'),
      );
      el.hidden = false;
      announce(`${DICT_MISMATCH_TEXT}.`);
    },
  };
}

function messageScreen(root: HTMLElement, title: string, body: string, actions: HTMLElement[] = []): void {
  replaceChildren(
    root,
    h(
      'div',
      { class: 'page' },
      appBar(),
      h('main', { id: 'main', tabindex: '-1', class: 'page-main' }, h('section', { class: 'card notice-card' }, h('h1', null, title), h('p', null, body), h('div', { class: 'big-actions' }, ...actions, h('a', { class: 'btn', href: '#/' }, '처음 화면으로')))),
    ),
  );
}

/** #/join/CODE — 이 기기에 그 코드의 좌석이 있으면 복귀, 없으면 빈 좌석에 앉는다 */
export function mountJoin(root: HTMLElement, rawCode: string): () => void {
  const code = rawCode.replace(/[\s-]+/g, '').toUpperCase();
  let alive = true;
  replaceChildren(root, h('div', { class: 'page' }, appBar(), h('main', { id: 'main', tabindex: '-1', class: 'page-main' }, h('p', { class: 'boot', role: 'status' }, `코드 ${code}로 들어가는 중…`))));
  const conn = connection();
  const doJoin = async (): Promise<void> => {
    const known = findSeatByCode(code);
    if (known) {
      try {
        const r = await conn.resume(known.roomId, known.reconnectKey);
        if (!alive) return;
        location.replace(`#/room/${r.roomId}`);
        return;
      } catch (e) {
        const c = (e as { code?: string }).code;
        if (c === 'BAD_KEY' || c === 'ROOM_NOT_FOUND') forgetSeat(known.roomId);
        else throw e;
      }
    }
    const r: JoinResult = await conn.join(code);
    saveSeat({ roomId: r.roomId, seatId: r.seatId, reconnectKey: r.reconnectKey, code: (r.view as WMView).code ?? code });
    if (!alive) return;
    location.replace(`#/room/${r.roomId}`);
  };
  doJoin().catch((e: unknown) => {
    if (!alive) return;
    const reason = reasonFromError(e);
    const retry = h('button', { type: 'button', class: 'btn primary', onClick: () => mountJoin(root, code) }, '다시 시도');
    messageScreen(root, '들어가지 못했어요', reasonText(reason), reason.code === 'DISCONNECTED' || reason.code === 'INTERNAL' || reason.code === 'CLOSED' ? [retry] : []);
  });
  return () => {
    alive = false;
  };
}

export function mountRoom(root: HTMLElement, roomId: string): () => void {
  const conn = connection();
  const seat = loadSeat(roomId);
  if (!seat) {
    messageScreen(root, '이 기기에는 이 방의 좌석 정보가 없어요', '좌석으로 돌아오려면 처음 들어간 기기·브라우저에서 열어야 해요. 아직 빈 좌석이 있다면 초대 코드로 들어갈 수 있어요.');
    return () => undefined;
  }

  let view: WMView | null = null;
  let version = -1;
  let offset = 0;
  let screen: PhaseScreen | null = null;
  let dict: CompiledDict | null = null;
  let def: DictDef | null = null;
  let destroyed = false;
  let connState: ConnStatus = conn.status;

  const banner = h('div', { class: 'conn-banner', role: 'status', hidden: true });
  const dictBanner = dictBannerEl();
  const host = h('div', { class: 'room-host' });
  replaceChildren(root, h('div', { class: 'room-shell' }, banner, host));
  replaceChildren(host, h('div', { class: 'page' }, appBar(), h('main', { id: 'main', tabindex: '-1', class: 'page-main' }, h('p', { class: 'boot', role: 'status' }, '방으로 돌아가는 중…'))));

  const ctx: RoomCtx = {
    roomId,
    seat,
    conn,
    get dict(): CompiledDict {
      return dict as CompiledDict;
    },
    get def(): DictDef {
      return def as DictDef;
    },
    view: () => view as WMView,
    version: () => version,
    serverNow: () => Date.now() + offset,
    connStatus: () => connState,
    async cmd(type: string, payload: unknown): Promise<CommandResponse> {
      const env: CommandEnvelope = { gameId: GAME_ID, roomId, commandId: newCommandId(), expectedVersion: version, type, payload };
      const res = await conn.command(env);
      if (!destroyed && res.view) applyView(res.view as WMView, res.version);
      return res;
    },
    goRoom(id: string) {
      location.hash = `#/room/${id}`;
    },
    me: () => (view as WMView).you,
    other: () => ((view as WMView).you === 'A' ? 'B' : 'A'),
    myName: () => (view as WMView).roleNames[(view as WMView).you],
    partnerName: () => {
      const v = view as WMView;
      return v.roleNames[v.you === 'A' ? 'B' : 'A'];
    },
  };

  function renderBanner(): void {
    const s = connState;
    if (s.state === 'open' || s.state === 'idle') {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    if (s.state === 'connecting') {
      banner.textContent = '✕ 서버에 연결하는 중… 보내던 명령은 연결되면 같은 번호로 다시 보내요.';
    } else {
      const sec = s.retryAt ? Math.max(0, Math.ceil((s.retryAt - Date.now()) / 1000)) : 0;
      replaceChildren(
        banner,
        `✕ 연결이 끊겼어요. ${sec}초 뒤 다시 연결해요. 보내던 명령은 같은 번호로 다시 보내요. `,
        h('button', { type: 'button', class: 'btn small', onClick: () => conn.retryNow() }, '지금 다시 연결'),
      );
    }
  }
  const bannerTimer = window.setInterval(() => {
    if (connState.state === 'waiting') renderBanner();
  }, 1000);

  function applyView(v: WMView, ver: number): void {
    if (destroyed || v.roomId !== roomId) return;
    if (view && ver < version) return;
    offset = v.serverNow - Date.now();
    const prev = view;
    view = v;
    version = ver;
    if (!dict || dict.version !== v.dictVersion) {
      dict = dictFor(v.dictVersion);
      def = dictDefFor(v.dictVersion);
      if (!dict || !def) {
        messageScreen(host, '이 방의 사전을 불러올 수 없어요', `이 방은 사전 ${v.dictVersion}으로 고정되어 있는데, 이 화면이 그 버전을 몰라요. 새로 고침해 주세요.`);
        return;
      }
    }
    // 사전 내용 지문(서버가 준 값이 없으면 비교하지 않는다)
    dictBanner.set(typeof v.dictHash === 'string' && v.dictHash !== '' && v.dictHash !== dictFingerprint(def as DictDef), v.dictVersion);
    if (!prev || !screen || prev.phase !== v.phase) {
      screen?.destroy();
      screen = v.phase === 'lobby' ? new LobbyScreen(ctx) : v.phase === 'active' ? new ChatScreen(ctx) : new EndedScreen(ctx);
      replaceChildren(host, screen.el);
      const slot = screen.el.querySelector<HTMLElement>('.banners') ?? screen.el.querySelector<HTMLElement>('main');
      slot?.prepend(dictBanner.el);
      screen.onConn?.(connState);
      const main = host.querySelector<HTMLElement>('#main');
      if (prev && main) main.focus({ preventScroll: true });
      document.title = v.phase === 'lobby' ? `로비 ${v.code} · 말의 질량 보존 메신저` : v.phase === 'active' ? '대화 중 · 말의 질량 보존 메신저' : '대화 끝 · 말의 질량 보존 메신저';
    } else {
      screen.update(v, prev);
    }
    // 서버가 돌려준 좌석 키를 다시 저장(같은 키)
    if (v.code && v.code !== seat?.code) saveSeat({ ...(seat as StoredSeat), code: v.code });
  }

  function gone(title: string, body: string): void {
    screen?.destroy();
    screen = null;
    forgetSeat(roomId);
    messageScreen(host, title, body);
  }

  const offEvents = conn.on((e: ConnEvent) => {
    if (destroyed) return;
    switch (e.t) {
      case 'view':
        if (e.roomId === roomId) applyView(e.view as WMView, e.version);
        return;
      case 'joined':
        if (e.result.roomId === roomId) applyView(e.result.view as WMView, e.result.version);
        return;
      case 'gone':
        if (e.roomId === roomId) gone('방이 지워졌어요', '보관 기한(종료 뒤 24시간)이 지나 방과 집계 영수증이 모두 삭제되었어요.');
        return;
      case 'resumeFailed':
        if (e.roomId === roomId) {
          if (e.code === 'ROOM_NOT_FOUND') gone('방을 찾을 수 없어요', `${e.message} 끝난 방은 24시간 뒤, 시작하지 않은 방은 6시간 뒤 지워져요.`);
          else gone('좌석으로 돌아오지 못했어요', reasonText(reasonFromError(new TransportError(e.code, e.message))));
        }
        return;
      default:
        return;
    }
  });
  const offStatus = conn.onStatus((s) => {
    connState = s;
    renderBanner();
    screen?.onConn?.(s);
  });

  conn.resume(roomId, seat.reconnectKey).catch((e: unknown) => {
    if (destroyed) return;
    const code = (e as { code?: string }).code;
    if (code === 'BAD_KEY' || code === 'ROOM_NOT_FOUND') return; // resumeFailed 에서 처리
    if (code === 'RELEASED') return;
    if (!view) messageScreen(host, '방에 연결하지 못했어요', `${reasonText(reasonFromError(e))}`, [h('button', { type: 'button', class: 'btn primary', onClick: () => location.reload() }, '다시 시도')]);
  });

  return () => {
    destroyed = true;
    window.clearInterval(bannerTimer);
    offEvents();
    offStatus();
    screen?.destroy();
    // 다른 방(새 판)으로 옮겨 가는 중이면 연결을 끊지 않는다
    const next = /^#\/room\/(.+)$/.exec(location.hash);
    if (!next || next[1] === roomId) conn.release();
  };
}
