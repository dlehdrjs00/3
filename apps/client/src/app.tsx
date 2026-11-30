import { useEffect, useRef, useState } from 'preact/hooks';
import type { GameView } from '@de/devils-edit/client-safe';
import { STAGE_LABEL } from './lib/format';
import { Briefing } from './screens/Briefing';
import { CutJuror, CutRole } from './screens/Cut';
import { DebateJuror, DebateRole } from './screens/Debate';
import { Ended } from './screens/Ended';
import { Home } from './screens/Home';
import { JuryJuror, JuryRole } from './screens/Jury';
import { Lobby } from './screens/Lobby';
import { Reveal } from './screens/Reveal';
import { ConfirmDialog, Panel, ScreenTitle } from './ui/common';
import { useClient, useClientState, useViewportInsets } from './ui/hooks';
import { ConnBanner, LiveAnnouncer, StatusBar, Toasts } from './ui/shell';

export function screenKey(v: GameView | null): string {
  if (!v) return 'home';
  if (v.phase !== 'round' || !v.round) return v.phase;
  return `r${v.round.index}-${v.round.stage}`;
}

function Waiting({ text }: { text: string }) {
  return (
    <div class="screen">
      <ScreenTitle>잠시만요</ScreenTitle>
      <Panel>
        <p class="waiting">
          <span class="spinner" aria-hidden="true" /> {text}
        </p>
      </Panel>
    </div>
  );
}

function RoundScreen({ view }: { view: GameView }) {
  const r = view.round;
  if (!r) return <Waiting text="판 정보를 불러오는 중…" />;
  switch (r.stage) {
    case 'briefing':
      return <Briefing view={view} />;
    case 'debate':
      if (!r.debate) return <Waiting text="공방 정보를 불러오는 중…" />;
      return r.debate.kind === 'role' ? <DebateRole view={view} /> : <DebateJuror view={view} />;
    case 'cut':
      if (!r.cut) return <Waiting text="발췌 정보를 불러오는 중…" />;
      return r.cut.kind === 'role' ? <CutRole view={view} /> : <CutJuror view={view} />;
    case 'jury':
      if (!r.jury) return <Waiting text="배심 정보를 불러오는 중…" />;
      return r.jury.kind === 'juror' ? <JuryJuror view={view} /> : <JuryRole view={view} />;
    case 'reveal':
      if (!r.reveal) return <Waiting text="공개 정보를 불러오는 중…" />;
      return <Reveal view={view} />;
    default:
      return <Waiting text="알 수 없는 단계예요." />;
  }
}

/** 배역 전용: 기권 (브리핑·공방·발췌 중) */
function ForfeitBar({ view }: { view: GameView }) {
  const client = useClient();
  const [open, setOpen] = useState(false);
  const r = view.round;
  if (!r || r.myRole === 'juror' || !['briefing', 'debate', 'cut'].includes(r.stage)) return null;
  const idx = r.index;
  return (
    <div class="forfeit-bar">
      <button type="button" class="btn btn-ghost btn-small" onClick={() => setOpen(true)}>
        이 판 기권하기
      </button>
      <ConfirmDialog
        open={open}
        title="정말 기권할까요?"
        confirmLabel="기권"
        danger
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          void client.command('forfeit', {}, { isStillValid: (v) => v.round?.index === idx && ['briefing', 'debate', 'cut'].includes(v.round.stage) });
        }}
      >
        <p>이 판은 미완료로 닫히고 순위 점수에서 빠져요. 그때까지의 원문이 공개돼요.</p>
      </ConfirmDialog>
    </div>
  );
}

export function App() {
  const client = useClient();
  const view = useClientState((s) => s.view);
  const key = screenKey(view);
  const first = useRef(true);
  useViewportInsets();

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    const h = document.getElementById('screen-title');
    h?.focus({ preventScroll: true });
    const r = view?.round;
    if (view?.phase === 'round' && r) client.announce(`단계: ${STAGE_LABEL[r.stage]}`);
    else if (view?.phase === 'lobby') client.announce('로비');
    else if (view?.phase === 'ended') client.announce('최종 결과');
  }, [key]);

  let screen;
  if (!view) screen = <Home />;
  else if (view.phase === 'lobby') screen = <Lobby view={view} />;
  else if (view.phase === 'ended') screen = <Ended view={view} />;
  else screen = <RoundScreen view={view} />;

  return (
    <div class="app">
      <a class="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <StatusBar />
      <ConnBanner />
      <main id="main" class="main" data-screen={key}>
        {screen}
        {view ? <ForfeitBar view={view} /> : null}
      </main>
      <Toasts />
      <LiveAnnouncer />
    </div>
  );
}
