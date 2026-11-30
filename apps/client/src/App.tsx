/**
 * 앱 라우팅 (팀장 고정 → ux-tutorial 보강). 로비 → 좌석 화면(과거/미래) → 도록.
 * 1인 연습은 상단 교대 막대로 과거/미래를 번갈아 조작하고, 연습에서만 '연습 안내'(공개 튜토리얼)를 그린다.
 *
 * 정보 분리: 화면은 activeView()(활성 좌석 뷰)만 받는다. 두 좌석 뷰를 함께 읽는 길은 practiceViews() 하나이며
 * 연습이 아니면 null 이다(state/selectors.ts · test/separation.test.ts).
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { FutureView, GameView, PastView, Role } from '@cage/game';
import { actions, toast, useSession } from './state/session.ts';
import { activeView, practiceViews, withLivePresence } from './state/selectors.ts';
import { Lobby } from './screens/Lobby.tsx';
import { PastScreen } from './screens/PastScreen.tsx';
import { FutureScreen } from './screens/FutureScreen.tsx';
import { CatalogScreen } from './screens/CatalogScreen.tsx';
import { PracticeGuide, TUT_TITLE_ID } from './tutorial/PracticeGuide.tsx';
import { Badge, Button } from './ui/common.tsx';
import { closedNote, connAnnouncement, isRoomGone, presenceAnnouncement, viewAnnouncement } from './ui/announce.ts';
import type { ConnState } from './net/roomClient.ts';
import type { Send } from './ui/types.ts';

const CONN_LABEL: Record<string, { text: string; tone: 'good' | 'warn' | 'bad' | 'info' }> = {
  open: { text: '연결됨', tone: 'good' },
  connecting: { text: '연결 중', tone: 'info' },
  reconnecting: { text: '다시 연결 중', tone: 'warn' },
  closed: { text: '끊김', tone: 'bad' },
  idle: { text: '대기', tone: 'info' },
};
/** 연결이 닫혔고 그 이유가 방이 사라진 것일 때 상단 막대 배지 */
const ROOM_GONE_LABEL = { text: '방 사라짐', tone: 'bad' as const };

/**
 * 연결이 끊겼을 때 화면 위쪽에 보이는 안내(기호 + 글자).
 * 'closed' 는 마지막 오류 코드로 가른다 — 방이 사라졌으면(room_not_found·room_expired·bad_reconnect_key)
 * '이어하기'로 돌아올 수 없으니 새 방을 만들라고 안내한다(ui/announce.ts closedNote).
 */
function connNoteFor(conn: ConnState | undefined, lastErrorCode: string | undefined): string | null {
  if (conn === 'connecting') return '방에 연결하는 중이다.';
  if (conn === 'reconnecting') return '연결이 끊겨 다시 붙는 중이다 — 보낸 행동은 연결되면 같은 번호로 다시 전송된다.';
  if (conn === 'closed') return closedNote(lastErrorCode);
  return null;
}

function Toasts() {
  const s = useSession();
  return (
    <div class="toasts" role="status" aria-live="polite">
      {s.toasts.map((t) => (
        <div key={t.id} class={`toast tone-${t.tone}`}>
          <span aria-hidden="true">{t.tone === 'bad' ? '✕' : t.tone === 'warn' ? '△' : t.tone === 'good' ? '✓' : '◆'}</span> {t.text}
        </div>
      ))}
    </div>
  );
}

/**
 * 중요한 상태 변화 알림(aria-live). 활성 좌석 뷰 하나와 그 좌석의 연결 상태만 본다.
 * 같은 문장이 다시 와도 읽히도록 순번을 key 로 붙여 노드를 갈아 끼운다.
 */
function Announcer({ view, conn, lastErrorCode }: { view: GameView | undefined; conn: ConnState | undefined; lastErrorCode: string | undefined }) {
  const prevView = useRef<GameView | undefined>(view);
  const prevConn = useRef<ConnState | undefined>(conn);
  const prevGone = useRef<boolean>(isRoomGone(lastErrorCode));
  const [polite, setPolite] = useState<{ n: number; text: string }>({ n: 0, text: '' });
  const [urgent, setUrgent] = useState<{ n: number; text: string }>({ n: 0, text: '' });
  useEffect(() => {
    const parts = [viewAnnouncement(prevView.current, view), presenceAnnouncement(prevView.current, view)].filter(Boolean);
    prevView.current = view;
    if (parts.length) setPolite((p) => ({ n: p.n + 1, text: parts.join(' ') }));
  }, [view]);
  useEffect(() => {
    const gone = isRoomGone(lastErrorCode);
    const goneNow = gone && !prevGone.current;
    prevGone.current = gone;
    let a = connAnnouncement(prevConn.current, conn, lastErrorCode);
    // 오류 알림이 'closed' 보다 늦게 오면(같은 렌더에 묶이지 않은 경우) 방이 사라졌다는 안내를 따로 한 번 더 한다
    if (!a && goneNow && conn === 'closed') a = connAnnouncement('open', 'closed', lastErrorCode);
    prevConn.current = conn;
    if (!a) return;
    const ann = a;
    if (ann.urgent) setUrgent((p) => ({ n: p.n + 1, text: ann.text }));
    else setPolite((p) => ({ n: p.n + 1, text: ann.text }));
  }, [conn, lastErrorCode]);
  return (
    <>
      <div class="sr-only" role="status" aria-live="polite" data-testid="announce-polite">
        <span key={polite.n}>{polite.text}</span>
      </div>
      <div class="sr-only" role="alert" aria-live="assertive" data-testid="announce-urgent">
        <span key={urgent.n}>{urgent.text}</span>
      </div>
    </>
  );
}

/** 화면이 바뀔 때(로비→좌석, 좌석 교대, 도록 열림) 맨 위로 올리고, 필요하면 제목으로 초점을 옮긴다 */
function focusHeading(selector: string) {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

/**
 * 명령 뒤 초점 지키기 — 누른 버튼이 사라지거나(받침대에 올린 뒤 '받침대' 묶음이 없어짐) 잠깐 비활성이 되어
 * 초점이 body 로 빠지면, 같은 버튼(다시 살아났으면) 또는 그 버튼을 담고 있던 가장 가까운 패널로 되돌린다.
 * 사용자가 포인터로 다른 곳을 누른 뒤라면 건드리지 않는다. 키보드 사용자가 처음부터 다시 Tab 하지 않게 한다.
 */
function useFocusRescue(dep: unknown) {
  const last = useRef<{ el: HTMLElement; anchors: HTMLElement[]; at: number } | null>(null);
  const pointerAt = useRef(0);
  useEffect(() => {
    const onIn = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || t === document.body || !(t instanceof Element)) return;
      const anchors: HTMLElement[] = [];
      for (let p = t.parentElement; p && p !== document.body; p = p.parentElement) {
        if (p.matches('section, aside, [role="group"], [role="tabpanel"], main')) anchors.push(p);
      }
      last.current = { el: t, anchors, at: performance.now() };
    };
    const onPointer = () => {
      pointerAt.current = performance.now();
    };
    document.addEventListener('focusin', onIn);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      const a = document.activeElement;
      if (a && a !== document.body) return;
      const l = last.current;
      if (!l || pointerAt.current > l.at) return;
      if (l.el.isConnected && !(l.el as HTMLButtonElement).disabled) {
        l.el.focus({ preventScroll: true });
        return;
      }
      const target = l.anchors.find((x) => x.isConnected) ?? document.querySelector<HTMLElement>('main h1');
      if (!target) return;
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [dep]);
}

export function App() {
  const s = useSession();
  const [showCatalog, setShowCatalog] = useState(true);
  /** 다음 렌더 뒤 초점을 옮길 대상(선택자) */
  const focusNext = useRef<string | null>(null);
  const prevMode = useRef(s.mode);

  const rawView = activeView(s);
  // 상대 접속 배지가 다음 뷰까지 낡지 않게 최신 presence 를 덮는다(같은 입력이면 같은 객체)
  const view = useMemo(() => (rawView ? withLivePresence(rawView, s.presence) : undefined), [rawView, s.presence]);
  const pv = practiceViews(s);
  useFocusRescue(view);
  const catalogOpen = !!(view?.catalog && view.common.ended && showCatalog);
  const role: Role | null = s.activeSeat;

  // 로비 → 좌석 화면: 맨 위 + 제목 초점(연습은 안내 제목)
  useEffect(() => {
    if (prevMode.current === 'lobby' && s.mode !== 'lobby') {
      focusNext.current = s.mode === 'practice' ? `#${TUT_TITLE_ID}` : 'main h1';
    }
    prevMode.current = s.mode;
    if (typeof window !== 'undefined') window.scrollTo(0, 0);
  }, [s.mode]);
  // 좌석 교대 · 도록 열림/닫힘: 맨 위로 (도록이 열리고 닫힐 때는 그 화면 제목으로 초점)
  const prevCatalog = useRef(catalogOpen);
  useEffect(() => {
    if (prevCatalog.current !== catalogOpen) {
      focusNext.current = catalogOpen ? '#cat-title' : 'main h1';
      prevCatalog.current = catalogOpen;
    }
    if (typeof window !== 'undefined' && s.mode !== 'lobby') window.scrollTo(0, 0);
  }, [s.activeSeat, catalogOpen]);
  // 초점 이동은 화면이 그려진 뒤
  useEffect(() => {
    if (!focusNext.current) return;
    const sel = focusNext.current;
    const el = document.querySelector(sel);
    if (!el) return;
    focusNext.current = null;
    focusHeading(sel);
  });

  if (s.mode === 'lobby' || !role) {
    return (
      <>
        <Lobby />
        <Toasts />
      </>
    );
  }

  const conn = s.conn[role];
  const send: Send = (type, payload) => actions.send(type, payload ?? {}, role);
  const practice = s.mode === 'practice';
  const lastErrorCode = s.lastErrorCode[role];
  const connNote = connNoteFor(conn, lastErrorCode);
  const roomGone = conn === 'closed' && isRoomGone(lastErrorCode);
  const c = roomGone ? ROOM_GONE_LABEL : CONN_LABEL[conn ?? 'idle']!;

  const switchFromGuide = (r: Role) => {
    focusNext.current = `#${TUT_TITLE_ID}`;
    actions.switchSeat(r);
  };

  return (
    <div class={`app role-${role}${practice ? ' is-practice' : ''}`}>
      {/*
        알림·토스트는 맨 앞에 고정 key 로 둔다. Preact 10 의 자식 비교는 앞쪽 형제가 종류를 바꾸면(과거↔미래↔도록 화면)
        뒤쪽의 빈 자리(null)에 걸려 형제 컴포넌트를 새로 만들 수 있다 — 그러면 알림 상태가 사라진다.
        같은 이유로 조건부 조각(연결 배너·도록 다시 보기)은 늘 있는 빈 칸(slot) 안에 넣는다.
      */}
      <Announcer key="announcer" view={view} conn={conn} lastErrorCode={lastErrorCode} />
      <Toasts key="toasts" />
      <header class="topbar" key="topbar">
        <div class="topbar-left">
          <strong class="brand">
            <span class="brand-full">학계에서는 이것을 새장으로 본다</span>
            <span class="brand-short" aria-hidden="true">
              새장
            </span>
          </strong>
          {s.roomCode ? (
            <span class="room-code" aria-label={`방 코드 ${s.roomCode}`}>
              <span class="room-code-k">방</span> <b data-testid="room-code">{s.roomCode}</b>
            </span>
          ) : null}
          <Badge tone={c.tone}>{c.text}</Badge>
        </div>
        <div class="topbar-right">
          {practice ? (
            <div class="seat-switch" role="group" aria-label="연습 좌석 교대">
              {(['past', 'future'] as Role[]).map((r) => (
                <Button
                  key={r}
                  small
                  variant={r === role ? 'primary' : 'ghost'}
                  aria-pressed={r === role}
                  onClick={() => actions.switchSeat(r)}
                  data-testid={`seat-switch-${r}`}
                >
                  {r === 'past' ? '⌂ 과거' : '⌕ 미래'}
                </Button>
              ))}
            </div>
          ) : (
            <Badge tone="info" symbol={role === 'past' ? '⌂' : '⌕'}>
              {role === 'past' ? '과거 · 광부' : '미래 · 고고학자'}
            </Badge>
          )}
          <Button small variant="ghost" onClick={() => actions.leave()} data-testid="topbar-leave">
            나가기
          </Button>
        </div>
      </header>
      <div class="slot" key="conn-slot">
        {connNote ? (
          <p
            class={`conn-banner tone-${conn === 'closed' ? 'bad' : 'warn'} no-print`}
            data-testid="conn-banner"
            data-gone={roomGone ? 'true' : undefined}
          >
            <span aria-hidden="true">{conn === 'closed' ? '✕ ' : '△ '}</span>
            {connNote}
          </p>
        ) : null}
      </div>
      {practice && pv ? (
        <div class="tut-wrap" key="tut">
          <PracticeGuide views={pv} activeSeat={role} onSwitch={switchFromGuide} onNotify={(t) => toast(t, 'info')} />
        </div>
      ) : null}
      {!view ? (
        <main class="loading" aria-busy="true" key="loading">
          지층을 불러오는 중…
        </main>
      ) : catalogOpen ? (
        <CatalogScreen key="catalog" catalog={view.catalog!} roomCode={s.roomCode} onBack={() => setShowCatalog(false)} />
      ) : view.role === 'past' ? (
        <PastScreen key="past" view={view as PastView} send={send} conn={conn} practice={practice} />
      ) : (
        <FutureScreen key="future" view={view as FutureView} send={send} conn={conn} practice={practice} />
      )}
      <div class="slot" key="reopen-slot">
        {view?.catalog && view.common.ended && !showCatalog ? (
          <div class="catalog-reopen">
            <Button onClick={() => setShowCatalog(true)} data-testid="catalog-reopen">
              도록 다시 보기
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
