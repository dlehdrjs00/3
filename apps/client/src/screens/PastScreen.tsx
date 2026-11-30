/**
 * [담당: 과거·로비 UI 작업자] 과거(광부) 화면 — 따뜻한 점광원과 손에 든 유물.
 * 휴대폰·좁은 화면은 한 열(지도 → 행동 → 신호 → 지금 칸 → 기능 → 유물 → 기록),
 * 가로·태블릿(≥768px)은 지도 열 + 패널 열 두 열.
 */
import { useEffect, useState } from 'preact/hooks';
import type { PastScreenProps } from '../ui/types.ts';
import { Badge, LiveRegion } from '../ui/common.tsx';
import { PastMap, MoveList, NodeAtlas } from './past/PastMap.tsx';
import { HerePanel } from './past/HerePanel.tsx';
import { HandPanel } from './past/HandPanel.tsx';
import { ActionPanel } from './past/ActionPanel.tsx';
import { GrantCard } from './past/GrantCard.tsx';
import { DebtsPanel, ResourcesPanel, SignalsPanel, TrialPanel } from './past/StatusPanels.tsx';
import { FeedPanel, GateBanner, LayersPanel } from './past/HistoryPanels.tsx';
import { PHASE_SYMBOL } from './past/labels.ts';
import { useSender } from './past/useSender.ts';
import { WIDE_QUERY, useMedia } from './past/useMedia.ts';

const CONN_NOTE: Record<string, string> = {
  connecting: '방에 연결하는 중이다.',
  reconnecting: '연결이 끊겨 다시 붙는 중이다 — 보낸 행동은 연결되면 같은 번호로 다시 전송된다.',
  closed: '연결이 끊겼다. 위쪽 ‘나가기’ 뒤 로비의 ‘이어하기’로 돌아올 수 있다.',
};

function PartnerBadge({ presence }: { presence: Record<string, { claimed: boolean; connected: boolean }> }) {
  const f = presence.future;
  if (!f || !f.claimed)
    return (
      <Badge tone="muted" symbol="○">
        미래 좌석 비어 있음
      </Badge>
    );
  return f.connected ? (
    <Badge tone="good" symbol="●">
      미래 접속 중
    </Badge>
  ) : (
    <Badge tone="warn" symbol="◌">
      미래 연결 끊김
    </Badge>
  );
}

export function PastScreen({ view, send, conn, practice }: PastScreenProps) {
  const { run, pending } = useSender(send);
  const wide = useMedia(WIDE_QUERY);
  const ch = view.common.chapter;
  // 역할 소개: 탐색 단계에서는 펼치고, 그 뒤로는 접어 둔다(장마다 새로)
  const [introOpen, setIntroOpen] = useState(ch.phase === 'explore');
  useEffect(() => {
    setIntroOpen(ch.phase === 'explore');
  }, [ch.id]);

  const latestFeed = view.feed[view.feed.length - 1];
  const isPractice = practice || view.common.practice;
  const connNote = conn && conn !== 'open' && conn !== 'idle' ? CONN_NOTE[conn] : null;

  return (
    <main class="theme-past past" data-phase={ch.phase} data-testid="past-screen">
      <header class="past-head">
        <div class="past-head-main">
          <p class="past-kicker">
            <span aria-hidden="true">⌂ </span>과거 · 광부 — {ch.index + 1} / {ch.total}장
          </p>
          <h1 class="past-title">{ch.title}</h1>
          <p class="past-place">
            {ch.place} · {ch.timeOfDay}
          </p>
        </div>
        <div class="past-head-badges">
          <Badge tone={ch.phase === 'trial' ? 'good' : ch.phase === 'gate' || ch.phase === 'ended' ? 'info' : 'warn'} symbol={PHASE_SYMBOL[ch.phase]}>
            단계: {ch.phaseLabel}
          </Badge>
          <PartnerBadge presence={view.common.presence} />
        </div>
      </header>

      {isPractice ? (
        <p class="past-banner past-practice" data-testid="past-practice-note">
          <span aria-hidden="true">◆ </span>연습: 위쪽 막대에서 미래 좌석으로 바꿔 조작하세요.
        </p>
      ) : null}
      {connNote ? (
        <p class="past-banner past-conn" role="status">
          <span aria-hidden="true">△ </span>
          {connNote}
        </p>
      ) : null}

      <details
        class="past-intro"
        open={introOpen}
        onToggle={(e) => setIntroOpen((e.currentTarget as HTMLDetailsElement).open)}
      >
        <summary>
          <span aria-hidden="true">✎ </span>역할 소개 — 과거의 광부
        </summary>
        <p>{ch.intro}</p>
        <p class="past-note">미래의 고고학자는 이 화면을 볼 수 없다. 둘 사이를 오가는 것은 유물에 남긴 흔적과, 승인된 기능의 아이콘·동작 힌트뿐이다.</p>
      </details>

      <GateBanner view={view} run={run} pending={pending} />

      {(() => {
        const mapCard = (
          <section class="panel past-mapcard" aria-label="지도" key="map">
            <h2 class="panel-title">
              <span aria-hidden="true">✺ </span>
              {ch.place} 지도
            </h2>
            <PastMap view={view} onMove={run} pendingKey={pending} />
            <MoveList view={view} onMove={run} pendingKey={pending} />
            <NodeAtlas view={view} />
          </section>
        );
        const here = <HerePanel view={view} key="here" />;
        const signals = <SignalsPanel view={view} key="signals" />;
        const actionsPanel = <ActionPanel view={view} run={run} pending={pending} key="actions" />;
        const rest = [
          <GrantCard view={view} key="grant" />,
          <DebtsPanel view={view} key="debts" />,
          <HandPanel view={view} key="hand" />,
          <ResourcesPanel view={view} key="res" />,
          <TrialPanel view={view} key="trial" />,
          <FeedPanel view={view} key="feed" />,
          <LayersPanel view={view} key="layers" />,
        ];
        // 넓은 화면: 지도 열 + 패널 열. 좁은 화면: 지도 → 행동 → 신호 → 지금 칸 → 나머지 (초점 순서 = 보이는 순서)
        return wide ? (
          <div class="past-grid is-wide">
            <div class="past-col past-col-field">
              {mapCard}
              {here}
            </div>
            <div class="past-col past-col-hand">
              {signals}
              {actionsPanel}
              {rest}
            </div>
          </div>
        ) : (
          <div class="past-grid">
            <div class="past-col">
              {mapCard}
              {actionsPanel}
              {signals}
              {here}
              {rest}
            </div>
          </div>
        );
      })()}
      <LiveRegion text={latestFeed ? latestFeed.text : ''} />
    </main>
  );
}
