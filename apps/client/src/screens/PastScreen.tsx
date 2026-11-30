/**
 * [담당: 과거·로비 UI 작업자] 과거(광부) 화면 — 따뜻한 점광원과 손에 든 유물.
 * 휴대폰·좁은 화면은 한 열(지도 → 행동 → 신호 → 지금 칸 → 기능 → 유물 → 기록),
 * 가로·태블릿(≥768px)은 지도 열 + 패널 열 두 열.
 */
import { useEffect, useState } from 'preact/hooks';
import type { PastScreenProps } from '../ui/types.ts';
import { Badge, LiveRegion } from '../ui/common.tsx';
import { JumpNav } from '../ui/JumpNav.tsx';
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

// 연결 끊김 안내는 App 의 공통 배너(conn-banner)와 알림(Announcer)이 맡는다.
export function PastScreen({ view, send, practice }: PastScreenProps) {
  const { run, pending } = useSender(send);
  const wide = useMedia(WIDE_QUERY);
  const ch = view.common.chapter;
  const isPractice = practice || view.common.practice;
  // 역할 소개: 탐색 단계에서는 펼치고, 그 뒤로는 접어 둔다(장마다 새로).
  // 연습에서는 위쪽 '연습 안내'가 할 일을 알려 주므로 처음부터 접어 지도·행동을 첫 화면 가까이 둔다.
  const [introOpen, setIntroOpen] = useState(ch.phase === 'explore' && !isPractice);
  useEffect(() => {
    setIntroOpen(ch.phase === 'explore' && !isPractice);
  }, [ch.id]);

  const latestFeed = view.feed[view.feed.length - 1];

  return (
    <main class="theme-past past" data-phase={ch.phase} data-testid="past-screen">
      <header class="past-head">
        <div class="past-head-main">
          <p class="past-kicker">
            <span aria-hidden="true">⌂ </span>과거 · 광부 — {ch.index + 1} / {ch.total}장
          </p>
          <h1 class="past-title" tabIndex={-1}>
            {ch.title}
          </h1>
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

      {wide ? null : (
        <JumpNav
          testid="past-jump"
          items={[
            { target: 'past-actions', label: '행동', sym: '▸' },
            { target: 'past-mapcard', label: '지도', sym: '✺' },
            { target: 'past-signals', label: '신호와 단서', sym: '◆' },
            ...(view.grant ? [{ target: 'past-grantcard', label: '기능 카드', sym: view.grant.icon }] : []),
            { target: 'past-hand', label: '유물', sym: '◇' },
          ]}
        />
      )}
      {isPractice ? (
        <p class="past-banner past-practice" data-testid="past-practice-note">
          <span aria-hidden="true">◆ </span>연습 중 — 위쪽 ‘연습 안내’가 다음 할 일과 바꿀 좌석을 알려 준다.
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
          <section class="panel past-mapcard" aria-label="지도" key="map" id="past-mapcard">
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
