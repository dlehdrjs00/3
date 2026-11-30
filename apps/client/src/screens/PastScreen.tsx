/**
 * [담당: 과거·로비 UI 작업자 → 3차 클라이언트·UX] 과거(광부) 화면 — 따뜻한 점광원과 손에 든 유물.
 *
 * 배치 (시각 순서 = DOM 순서 = 탭 순서)
 *  - 좁은 화면(<768px, 휴대폰 세로): 장·단계 요약 → 행동(이동 포함) → 역할 소개 → 지도·지금 칸 → 신호와 단서
 *    → 기능·빚·손 유물·자원·시험 → 현장 기록·지난 지층. 할 일이 첫 화면에 보이게 행동을 앞에 둔다(팀장 결정).
 *  - 넓은 화면(≥768px, 가로·태블릿): 역할 소개(두 열 걸침) → 지도 열(지도·이동·지금 칸) | 패널 열(신호 → 행동 → 나머지).
 *
 * 회전(좁은↔넓은)에도 상태가 사라지지 않게: 격자 칸들을 **한 부모 아래 key 고정 형제**로 두고 순서만 바꾼다
 * (Preact 는 같은 부모 안의 key 형제를 옮길 뿐 다시 만들지 않는다). 넓은 배치의 두 열은 CSS 격자 영역으로 그린다.
 * 되감기 확인 대화(<dialog> 모달)는 옮겨지는 칸 바깥(화면 끝)에 두고, 회전으로 초점이 빠지면 같은 요소로 되돌린다.
 */
import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ActionView } from '@cage/game';
import type { PastScreenProps } from '../ui/types.ts';
import { Badge, LiveRegion } from '../ui/common.tsx';
import { JumpNav } from '../ui/JumpNav.tsx';
import { PastMap, MoveList, NodeAtlas } from './past/PastMap.tsx';
import { HerePanel } from './past/HerePanel.tsx';
import { HandPanel } from './past/HandPanel.tsx';
import { ActionPanel } from './past/ActionPanel.tsx';
import { ConfirmDialog } from './past/ConfirmDialog.tsx';
import { GrantCard } from './past/GrantCard.tsx';
import { DebtsPanel, ResourcesPanel, SignalsPanel, TrialPanel } from './past/StatusPanels.tsx';
import { FeedPanel, GateBanner, LayersPanel } from './past/HistoryPanels.tsx';
import { PHASE_SYMBOL } from './past/labels.ts';
import { useSender } from './past/useSender.ts';
import { WIDE_QUERY, useMedia } from './past/useMedia.ts';
import { PAST_SLOT_ORDER, type PastSlotName } from './past/layout.ts';

/**
 * 배치가 바뀌는 렌더 직전에 초점 요소를 기억했다가, DOM 이 옮겨지며 초점이 body 로 빠졌으면 같은 요소로 되돌린다.
 */
function useKeepFocusAcross(dep: unknown) {
  const prev = useRef(dep);
  const keep = useRef<HTMLElement | null>(null);
  if (prev.current !== dep) {
    prev.current = dep;
    const a = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    keep.current = a && a !== document.body ? a : null;
  }
  useLayoutEffect(() => {
    const el = keep.current;
    keep.current = null;
    if (!el) return;
    const now = document.activeElement;
    if (now && now !== document.body && now !== el) return;
    if (el.isConnected) el.focus({ preventScroll: true });
  }, [dep]);
}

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
  useKeepFocusAcross(wide);
  // 되감기 확인 — 행동 패널 바깥에 둔다(회전으로 패널 DOM 이 옮겨져도 모달이 유지되게)
  const [confirmReset, setConfirmReset] = useState<ActionView | null>(null);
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

      <GateBanner view={view} run={run} pending={pending} />

      {(() => {
        const slots: Record<PastSlotName, JSX.Element> = {
          actions: (
            <div class="past-slot past-slot-actions" key="actions">
              <ActionPanel
                view={view}
                run={run}
                pending={pending}
                onAskReset={setConfirmReset}
                moves={wide ? null : <MoveList view={view} onMove={run} pendingKey={pending} />}
              />
            </div>
          ),
          intro: (
            <details
              class="past-slot past-slot-intro past-intro"
              key="intro"
              open={introOpen}
              onToggle={(e) => setIntroOpen((e.currentTarget as HTMLDetailsElement).open)}
            >
              <summary>
                <span aria-hidden="true">✎ </span>역할 소개 — 과거의 광부
              </summary>
              <p>{ch.intro}</p>
              <p class="past-note">미래의 고고학자는 이 화면을 볼 수 없다. 둘 사이를 오가는 것은 유물에 남긴 흔적과, 승인된 기능의 아이콘·동작 힌트뿐이다.</p>
            </details>
          ),
          field: (
            <div class="past-slot past-slot-field past-col" key="field">
              <section class="panel past-mapcard" aria-label="지도" id="past-mapcard">
                <h2 class="panel-title">
                  <span aria-hidden="true">✺ </span>
                  {ch.place} 지도
                </h2>
                <PastMap view={view} onMove={run} pendingKey={pending} />
                {wide ? <MoveList view={view} onMove={run} pendingKey={pending} /> : null}
                <NodeAtlas view={view} />
              </section>
              <HerePanel view={view} />
            </div>
          ),
          signals: (
            <div class="past-slot past-slot-signals" key="signals">
              <SignalsPanel view={view} />
            </div>
          ),
          rest: (
            <div class="past-slot past-slot-rest past-col" key="rest">
              <GrantCard view={view} />
              <DebtsPanel view={view} />
              <HandPanel view={view} />
              <ResourcesPanel view={view} />
              <TrialPanel view={view} />
              <FeedPanel view={view} />
              <LayersPanel view={view} />
            </div>
          ),
        };
        const order = wide ? PAST_SLOT_ORDER.wide : PAST_SLOT_ORDER.narrow;
        return <div class={`past-grid${wide ? ' is-wide' : ''}`}>{order.map((k) => slots[k])}</div>;
      })()}
      <LiveRegion text={latestFeed ? latestFeed.text : ''} />
      <ConfirmDialog
        open={!!confirmReset}
        title="시험을 되감을까?"
        confirmLabel="↺ 되감기"
        onCancel={() => setConfirmReset(null)}
        onConfirm={() => {
          const a = confirmReset;
          setConfirmReset(null);
          if (a) run(a);
        }}
      >
        <p>
          <b>시험 시작 스냅숏으로 되돌립니다.</b>
        </p>
        <p>위치·자원·담긴 것·드러난 정보·흔적이 모두 시험을 시작할 때로 돌아가고, 기능 충전은 다시 가득 찬다.</p>
        <p>빚과 보상은 관문을 통과할 때만 확정되므로 되감아도 쌓이지 않는다.</p>
      </ConfirmDialog>
    </main>
  );
}
