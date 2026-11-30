/**
 * 앱 라우팅 (팀장 고정). 로비 → 좌석 화면(과거/미래) → 도록.
 * 1인 연습은 상단 교대 막대로 과거/미래를 번갈아 조작한다.
 */
import { useState } from 'preact/hooks';
import type { FutureView, PastView, Role } from '@cage/game';
import { actions, useSession } from './state/session.ts';
import { Lobby } from './screens/Lobby.tsx';
import { PastScreen } from './screens/PastScreen.tsx';
import { FutureScreen } from './screens/FutureScreen.tsx';
import { CatalogScreen } from './screens/CatalogScreen.tsx';
import { Badge, Button } from './ui/common.tsx';
import type { Send } from './ui/types.ts';

const CONN_LABEL: Record<string, { text: string; tone: 'good' | 'warn' | 'bad' | 'info' }> = {
  open: { text: '연결됨', tone: 'good' },
  connecting: { text: '연결 중', tone: 'info' },
  reconnecting: { text: '다시 연결 중', tone: 'warn' },
  closed: { text: '끊김', tone: 'bad' },
  idle: { text: '대기', tone: 'info' },
};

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

export function App() {
  const s = useSession();
  const [showCatalog, setShowCatalog] = useState(true);

  if (s.mode === 'lobby' || !s.activeSeat) {
    return (
      <>
        <Lobby />
        <Toasts />
      </>
    );
  }

  const role: Role = s.activeSeat;
  const view = s.views[role];
  const conn = s.conn[role];
  const send: Send = (type, payload) => actions.send(type, payload ?? {}, role);
  const practice = s.mode === 'practice';
  const c = CONN_LABEL[conn ?? 'idle'];

  return (
    <div class={`app role-${role}${practice ? ' is-practice' : ''}`}>
      <header class="topbar">
        <div class="topbar-left">
          <strong class="brand">
            <span class="brand-full">학계에서는 이것을 새장으로 본다</span>
            <span class="brand-short" aria-hidden="true">새장</span>
          </strong>
          {s.roomCode ? (
            <span class="room-code" aria-label={`방 코드 ${s.roomCode}`}>
              방 <b>{s.roomCode}</b>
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
          <Button small variant="ghost" onClick={() => actions.leave()}>
            나가기
          </Button>
        </div>
      </header>
      {!view ? (
        <main class="loading" aria-busy="true">
          지층을 불러오는 중…
        </main>
      ) : view.catalog && view.common.ended && showCatalog ? (
        <CatalogScreen catalog={view.catalog} roomCode={s.roomCode} onBack={() => setShowCatalog(false)} />
      ) : view.role === 'past' ? (
        <PastScreen view={view as PastView} send={send} conn={conn} practice={practice} />
      ) : (
        <FutureScreen view={view as FutureView} send={send} conn={conn} practice={practice} />
      )}
      {view?.catalog && view.common.ended && !showCatalog ? (
        <div class="catalog-reopen">
          <Button onClick={() => setShowCatalog(true)}>도록 다시 보기</Button>
        </div>
      ) : null}
      <Toasts />
    </div>
  );
}
