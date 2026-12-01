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
import { announce, h, replaceChildren, setLiveText } from './dom.ts';
import { EndedScreen } from './ended.ts';
import { newCommandId } from './ids.ts';
import { noStorageNote, seatRequestConnText } from './home.ts';
import { clearOrderCache, dictDefFor, dictFor } from './lex.ts';
import { LobbyScreen } from './lobby.ts';
import { CONNECT_TIMEOUT_MS, connection, TransportError, type ConnEvent, type ConnStatus, type Connection } from './net.ts';
import { joinPurpose, listRecords } from './pending.ts';
import { reasonFromError, reasonText } from './reasons.ts';
import { findSameDeviceJoinSeat, sendSeatRequest, sweepRecords } from './seatreq.ts';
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
 * 사전 지문 안내 띠. 화면(로비·대화·종료)이 바뀔 때마다 그 화면의 안내 자리(.banners 또는 main 맨 앞)로 옮긴다.
 * 띠 자체는 낭독 영역(role=status·aria-live)이 아니다: 숨김에서 보임으로 바뀌는 순간은 띠가 스스로 읽힌다는 보장이 없고,
 * 띠가 낭독 영역이면서 announce()도 부르면 같은 안내가 두 번 읽힌다. 보일 때 문서에 늘 있는 #live(announce)로 한 번만 알리고,
 * 화면이 바뀌어 띠를 옮길 때는 다시 알리지 않는다(낭독 중복 점검).
 */
function dictBannerEl(): { el: HTMLElement; set(mismatch: boolean, version: string): void } {
  const el = h('div', { class: 'dict-banner', hidden: true });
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

/** 코드 입장 전 확인을 끝내지 못했을 때(새 판 보류 기록이 남음) 쓰는 내부 오류 코드 */
const CHECK_FAILED = 'CHECK_FAILED';

/** 코드 입장 전 확인 문장 */
export function joinCheckingText(code: string): string {
  return `코드 ${code}로 들어가기 전에 이 기기에서 보낸 요청의 결과를 확인하는 중이에요.`;
}

/** 코드 입장이 ROOM_FULL로 끝난 뒤 같은 기기 다른 탭의 좌석을 확인하는 동안의 문장(R7 보완) */
export function joinSameDeviceText(code: string): string {
  return `코드 ${code}의 방이 다 찼다고 해요. 이 기기의 다른 탭이 먼저 들어갔는지 확인하는 중이에요.`;
}

export const JOIN_CHECK_FAILED_TEXT =
  '이 기기에서 보낸 새 판 요청의 결과를 아직 확인하지 못했어요. 그 요청으로 이 코드의 방에 이미 내 좌석이 생겼을 수 있어서, 확인하기 전에는 이 코드로 들어가지 않아요(상대 몫 좌석을 차지하지 않게). 연결을 확인한 뒤 다시 시도해 주세요.';

/**
 * #/join/CODE — 이 기기에 그 코드의 좌석이 있으면 복귀, 없으면 빈 좌석에 앉는다.
 * - 좌석 복구 계약 v2 R6: 들어가기 전에 이 기기의 미확인 보류 기록(새 판·다른 입장·방 만들기)을 recover로 먼저 확인한다.
 *   내가 연 새 판의 응답을 잃은 뒤 이 화면으로 와도, 확인 결과 이 코드의 좌석이 내 것이면 그 좌석으로 돌아간다
 *   (일반 입장으로 상대 몫 좌석을 차지하지 않는다). 확인하지 못한 새 판 기록이 남으면 들어가지 않고 [다시 시도]를 보인다.
 * - 입장은 기기 공유 키('join:<코드>', R7)로 보낸다: 같은 기기 두 탭이 같은 코드로 들어가도 한 좌석이다.
 *   거의 동시에 열어 키가 둘이 되면(탭 사이 저장소 전파가 늦음) 진 탭은 ROOM_FULL을 받는다. 그 탭은 실패 화면 전에
 *   이 기기의 다른 탭 좌석·기록을 확인해(findSameDeviceJoinSeat, 최대 1.5초) 같은 B 좌석으로 간다. 찾지 못하면 실패 화면.
 *   응답을 잃으면(보낸 뒤 끊김) 이 화면이 있는 동안 같은 키로 다시 보낸다. 15초 안에 못 보내면 실패 화면 [다시 시도](같은 키).
 * - 화면을 떠나면(의도한 떠남, [그만두고 처음 화면으로]) 자동 재전송을 멈춘다. 아직 보내지 않았으면 서버는 모르고(C1),
 *   이미 보냈으면 기록이 남아 이미 앉은 좌석을 나중에 되찾을 수 있다(홈 목록, 자동 이동 없음). 좌석 반납은 범위 밖(R9).
 * - 연결을 기다리는 동안 연결 상태를 보인다.
 * - 좌석 복귀 경로도 새 입장처럼 15초 안에 복귀하지 못하면 연결을 놓고 실패 화면([다시 시도])으로 바꾼다(N3).
 *   복귀 중에는 연결 상태가 오락가락해도(열리자마자 닫힘 등) 상태 문장을 바꾸지 않는다(N1).
 * - [다시 시도]는 새로 그린 화면의 정리 함수를 이어받는다(바깥에서 돌려준 정리 함수가 언제나 마지막 시도를 정리).
 */
export function mountJoin(root: HTMLElement, rawCode: string): () => void {
  let cleanup = mountJoinOnce(root, rawCode, (next) => {
    cleanup = next;
  });
  return () => cleanup();
}

function mountJoinOnce(root: HTMLElement, rawCode: string, replaceCleanup: (next: () => void) => void): () => void {
  const code = rawCode.replace(/[\s-]+/g, '').toUpperCase();
  let alive = true;
  const abort = new AbortController();
  const statusEl = h('p', { class: 'boot', role: 'status' }, `코드 ${code}로 들어가는 중…`);
  replaceChildren(
    root,
    h(
      'div',
      { class: 'page' },
      appBar(),
      h('main', { id: 'main', tabindex: '-1', class: 'page-main' }, statusEl, h('p', null, h('a', { class: 'btn small ghost', href: '#/' }, '그만두고 처음 화면으로')), noStorageNote()),
    ),
  );
  const conn = connection();
  let offStatus: () => void = () => undefined;
  const setStatus = (t: string): void => {
    if (alive) setLiveText(statusEl, t);
  };
  let resumingRoom: string | null = null;
  let resumeTimer = 0;
  /** 이 기기의 그 코드 좌석으로 복귀. 복귀했으면(또는 화면이 사라졌으면) true, 좌석 정보가 틀려 지웠으면 false */
  const resumeKnown = async (known: StoredSeat): Promise<boolean> => {
    resumingRoom = known.roomId;
    setStatus(`코드 ${code} 좌석으로 돌아가는 중이에요(${Math.round(CONNECT_TIMEOUT_MS / 1000)}초 안에 안 되면 알려 드려요).`);
    const timeout = new Promise<never>((_, reject) => {
      resumeTimer = window.setTimeout(() => reject(new TransportError('CONNECT_TIMEOUT', '서버에 연결하지 못했어요.')), CONNECT_TIMEOUT_MS);
    });
    try {
      const r = await Promise.race([conn.resume(known.roomId, known.reconnectKey), timeout]);
      window.clearTimeout(resumeTimer);
      if (!alive) return true;
      location.replace(`#/room/${r.roomId}`);
      return true;
    } catch (e) {
      window.clearTimeout(resumeTimer);
      if (!alive) return true;
      resumingRoom = null;
      const c = (e as { code?: string }).code;
      if (c === 'CONNECT_TIMEOUT') {
        // 15초 안에 복귀하지 못했다: 재연결을 멈추고(연결을 놓는다) 실패 화면으로
        if (conn.boundRoom() === known.roomId) conn.release();
        throw e;
      }
      if (c === 'BAD_KEY' || c === 'ROOM_NOT_FOUND') {
        forgetSeat(known.roomId);
        return false;
      }
      throw e;
    }
  };
  const doJoin = async (): Promise<void> => {
    const known = findSeatByCode(code);
    if (known && (await resumeKnown(known))) return;
    // 들어가기 전에 이 기기의 미확인 보류 기록(이 코드 입장 기록 말고)을 확인한다(R6). 다른 탭이 아직 기다리는 기록은 읽기만 한다
    const mineJoin = joinPurpose(code);
    const notThisJoin = (r: { purpose: string }): boolean => r.purpose !== mineJoin;
    if (listRecords().some(notThisJoin)) {
      setStatus(joinCheckingText(code));
      const res = await sweepRecords({ filter: notThisJoin, peekLive: true });
      if (!alive) return;
      const found = findSeatByCode(code);
      if (found && (await resumeKnown(found))) return;
      if (!alive) return;
      // 확인하지 못한 새 판 기록이 남았다: 그 새 판이 이 코드일 수 있으므로 일반 입장하지 않는다
      if (res.unchecked > 0 && listRecords().some((r) => r.purpose.startsWith('rematch:'))) {
        throw new TransportError(CHECK_FAILED, JOIN_CHECK_FAILED_TEXT);
      }
    }
    let sawOpen = false;
    offStatus = conn.onStatus((st) => {
      if (st.state === 'open') sawOpen = true;
      setStatus(seatRequestConnText(st, `코드 ${code}로 들어가는 중…`, sawOpen));
    });
    // 기기 공유 키로 보낸다. joined면 seatreq가 좌석을 저장하고 기록을 지운다
    let myKey: string | null = null;
    let r: JoinResult;
    try {
      r = await sendSeatRequest({
        spec: { kind: 'join', gameId: GAME_ID, params: code, purpose: mineJoin },
        shared: true,
        signal: abort.signal,
        onRecord: (rec) => {
          myKey = rec.key;
        },
      });
    } catch (e) {
      // R7 보완: 같은 기기의 다른 탭이 거의 동시에 다른 키로 같은 코드에 먼저 앉았을 수 있다(탭 사이 저장소 전파가 늦어 키가 둘).
      // 실패 화면 전에 이 기기의 그 탭 좌석·기록을 확인해 같은 B 좌석으로 간다(실행 없이 확인만, 이 기기 저장소의 키만)
      if (!alive || !(e instanceof TransportError) || e.code !== 'ROOM_FULL' || !e.info.reply) throw e;
      offStatus();
      setStatus(joinSameDeviceText(code));
      const seat = await findSameDeviceJoinSeat(code, { exceptKey: myKey, signal: abort.signal });
      if (!alive) return;
      if (seat && (await resumeKnown(seat))) return;
      throw e;
    }
    if (!alive) return;
    location.replace(`#/room/${r.roomId}`);
  };
  doJoin().catch((e: unknown) => {
    if (!alive) return;
    offStatus();
    const reason = reasonFromError(e);
    const retry = h(
      'button',
      {
        type: 'button',
        class: 'btn primary',
        onClick: () => {
          alive = false;
          replaceCleanup(mountJoinOnce(root, code, replaceCleanup));
        },
      },
      '다시 시도',
    );
    const retryable = ['DISCONNECTED', 'INTERNAL', 'CLOSED', 'CONNECT_TIMEOUT', 'RATE_LIMITED', 'UNCONFIRMED', CHECK_FAILED].includes(reason.code);
    if (reason.code === CHECK_FAILED) messageScreen(root, '들어가기 전에 확인하지 못했어요', JOIN_CHECK_FAILED_TEXT, [retry]);
    else messageScreen(root, '들어가지 못했어요', reasonText(reason), retryable ? [retry] : []);
    root.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true });
  });
  return () => {
    alive = false;
    offStatus();
    window.clearTimeout(resumeTimer);
    // 의도한 떠남: 입장 자동 재전송을 멈춘다(보낸 적이 있으면 보류 기록은 남아 다음 확인에서 정리)
    abort.abort();
    // 이 화면이 시작한 좌석 복귀가 끝나기 전에 떠나면(그 방 화면으로 가는 것이 아니면) 연결을 놓는다
    if (resumingRoom && !location.hash.startsWith(`#/room/${resumingRoom}`) && conn.boundRoom() === resumingRoom) conn.release();
  };
}

export function mountRoom(root: HTMLElement, roomId: string): () => void {
  const conn = connection();
  const seat = loadSeat(roomId);
  if (!seat) {
    // 앞 방에 묶여 있던 연결을 놓는다(그 방 좌석이 '접속 중'으로 남지 않게, C16)
    conn.release();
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

  // 연결 배너(C8): 상태 문장(role=status)은 상태가 바뀔 때만 다시 쓰고, 초 읽기는 aria-hidden 칸의 글자만 바꾸며,
  // [지금 다시 연결] 버튼은 한 번 만들어 재사용한다(매초 다시 읽히거나 포커스를 잃지 않게)
  const bannerText = h('span', { class: 'conn-text', role: 'status' });
  const bannerCount = h('span', { class: 'conn-count', 'aria-hidden': 'true' });
  const retryBtn = h('button', { type: 'button', class: 'btn small', hidden: true, onClick: () => conn.retryNow() }, '지금 다시 연결');
  const banner = h('div', { class: 'conn-banner', hidden: true }, bannerText, bannerCount, retryBtn);
  let bannerKey = '';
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
    // 좌석 복귀(joined)까지 끝나야 '연결됨'이다. 연결 중·재연결 대기·열렸지만 복귀 전은 한 덩어리 '끊김'으로 본다:
    // 열리자마자 닫히는 연결에서도 상태 문장이 오락가락 다시 읽히지 않게
    const up = s.state === 'idle' || (s.state === 'open' && conn.isBoundTo(roomId));
    const key = up ? 'ok' : view ? 'down' : 'first';
    if (key !== bannerKey) {
      bannerKey = key;
      if (key === 'ok') {
        banner.hidden = true;
        bannerText.textContent = '';
      } else {
        banner.hidden = false;
        bannerText.textContent = key === 'first' ? '서버에 연결하는 중…' : '✕ 연결이 끊겼어요. 보내던 명령은 연결되면 같은 번호로 다시 보내요.';
      }
    }
    if (key === 'ok') return;
    const count = s.state === 'waiting' && s.retryAt ? ` ${Math.max(0, Math.ceil((s.retryAt - Date.now()) / 1000))}초 뒤 다시 연결해요.` : ' 다시 연결하는 중…';
    if (bannerCount.textContent !== count) bannerCount.textContent = count;
    // 끊긴 동안 버튼은 계속 보인다(연결 시도 중에 잠깐 숨기면 그 버튼의 키보드 포커스가 사라진다). 대기 중이 아니면 눌러도 아무 일 없다
    retryBtn.hidden = false;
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

  /** 지워진 방 안내: 마지막으로 본 단계에 맞춘다(C13: 시작하지 않은 방은 6시간 뒤 지워진다) */
  function goneText(): string {
    const phase = view?.phase;
    if (phase === 'lobby') return '시작하지 않은 방은 만든 지 6시간이 지나면 지워져요. 이 방도 그래서 지워졌어요. 처음 화면에서 새 방을 만들어 주세요.';
    if (phase === 'ended') return '보관 기한(종료 뒤 24시간)이 지나 방과 집계 영수증이 모두 삭제되었어요.';
    return '방이 서버에서 지워졌어요. 끝난 방은 24시간 뒤, 시작하지 않은 방은 6시간 뒤 지워져요.';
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
        if (e.result.roomId === roomId) {
          applyView(e.result.view as WMView, e.result.version);
          renderBanner();
        }
        return;
      case 'gone':
        if (e.roomId === roomId) gone('방이 지워졌어요', goneText());
        return;
      case 'resumeFailed':
        if (e.roomId === roomId) {
          if (e.code === 'ROOM_NOT_FOUND') gone('방을 찾을 수 없어요', view ? goneText() : `${e.message} 끝난 방은 24시간 뒤, 시작하지 않은 방은 6시간 뒤 지워져요.`);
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
    screen = null;
    clearOrderCache();
    // 다른 방(새 판)으로 옮겨 가는 중이면 연결을 끊지 않는다
    const next = /^#\/room\/(.+)$/.exec(location.hash);
    if (!next || next[1] === roomId) conn.release();
  };
}
