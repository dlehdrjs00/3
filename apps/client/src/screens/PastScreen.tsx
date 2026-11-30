/**
 * [담당: 과거·로비 UI 작업자 → 3·4차 클라이언트·UX] 과거(광부) 화면 — 따뜻한 점광원과 손에 든 유물.
 *
 * 배치 (시각 순서 = DOM 순서 = 탭 순서) — 칸 순서는 past/layout.ts
 *  - 좁은 화면(<768px, 휴대폰 세로): 장·단계 요약 → 행동(이동 포함) → 역할 소개 → 지도·지금 칸 → 신호와 단서
 *    → 기능·빚·손 유물·자원·시험 → 현장 기록·지난 지층. 할 일이 첫 화면에 보이게 행동을 앞에 둔다(팀장 결정).
 *  - 넓은 화면(≥768px, 가로·태블릿): 역할 소개(두 열 걸침) → 지도 열(지도·이동·지금 칸) | 패널 열(신호 → 행동 → 나머지).
 *  - 낮고 넓은 화면(≥768px·높이 ≤480px, 휴대폰 가로 — LAND-1·5차 결정 7): 왼쪽 열 = 장 머리 → (관문 배너) → 역할 소개
 *    → 지도·지금 칸, 오른쪽 열 = 행동 → 신호 → 나머지. 행동 패널이 장 머리와 같은 높이에서 시작해 첫 행동 버튼이 첫 화면
 *    안에 든다. <main data-layout="wideShort"> 가 격자가 되고 .past-grid 는 display: contents(past.css) — DOM 은 그대로라
 *    회전해도 칸을 다시 만들지 않는다. 역할 소개는 접은 채 시작한다.
 *
 * 회전(좁은↔넓은)에도 상태가 사라지지 않게: 격자 칸들을 **한 부모 아래 key 고정 형제**로 두고 순서만 바꾼다
 * (Preact 는 같은 부모 안의 key 형제를 옮길 뿐 다시 만들지 않는다). 넓은 배치의 두 열은 CSS 격자 영역으로 그린다.
 * 되감기 확인 대화(<dialog> 모달)는 옮겨지는 칸 바깥(화면 끝)에 둔다.
 * 이동 목록은 배치마다 다른 부모(좁은: 행동 패널 안, 넓은: 지도 카드 안)에 그려 회전 때 새로 만들어진다 —
 * 초점은 ui/keepFocus.ts 가 같은 data-testid 의 새 버튼으로 옮긴다(R3-CLIENT-ROTATE-MOVE-FOCUS).
 */
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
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
import { PAST_SLOT_ORDER, SHORT_QUERY, introStartsOpen, pastLayout, type PastSlotName } from './past/layout.ts';
import { useKeepFocusAcross } from '../ui/keepFocus.ts';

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
  const short = useMedia(SHORT_QUERY);
  const layout = pastLayout(wide, short);
  // 배치가 바뀌어(회전) 초점 요소가 옮겨지거나 새로 만들어져도 같은 조작에 초점을 둔다
  useKeepFocusAcross(layout);
  // 되감기 확인 — 행동 패널 바깥에 둔다(회전으로 패널 DOM 이 옮겨져도 모달이 유지되게)
  const [confirmReset, setConfirmReset] = useState<ActionView | null>(null);
  const ch = view.common.chapter;
  const isPractice = practice || view.common.practice;
  // 역할 소개: 탐색 단계에서는 펼치고, 그 뒤로는 접어 둔다(장마다 새로).
  // 연습은 위쪽 '연습 안내'가 할 일을 알려 주므로 접어서 시작한다. 낮은 화면(휴대폰 가로)도 소개가 첫 화면을
  // 다 차지하지 않게 접어서 시작한다(LAND-1 — 요약 줄은 늘 보인다). 규칙은 past/layout.ts introStartsOpen.
  const introDefault = () => introStartsOpen({ phase: ch.phase, practice: isPractice, short });
  const [introOpen, setIntroOpen] = useState(introDefault);
  useEffect(() => {
    setIntroOpen(introDefault());
  }, [ch.id]);

  const latestFeed = view.feed[view.feed.length - 1];

  return (
    <main class="theme-past past" data-phase={ch.phase} data-layout={layout} data-testid="past-screen">
      <header class="past-head">
        <div class="past-head-main">
          <p class="past-kicker">
            <span aria-hidden="true">⌂ </span>과거 · 광부 — {ch.index + 1} / {ch.total}장
          </p>
          <h1 class="past-title" id="past-chapter-title" tabIndex={-1}>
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
          {/*
            연습: 상대 좌석은 같은 사람이라 접속 배지 대신 '연습 중' 배지. 예전의 한 줄 띠(연습 중 — 위쪽 안내…)는
            낮은 화면에서 첫 행동을 한 줄 더 밀어내므로 머리 배지로 옮겼다(LAND-1).
          */}
          {isPractice ? (
            <span class="past-practice-badge" data-testid="past-practice-note">
              <Badge tone="warn" symbol="✎">
                연습 중 — 할 일은 위쪽 ‘연습 안내’
              </Badge>
            </span>
          ) : (
            <PartnerBadge presence={view.common.presence} />
          )}
        </div>
      </header>

      {wide ? null : (
        <JumpNav
          testid="past-jump"
          fallback="past-chapter-title"
          items={[
            { target: 'past-actions', label: '행동', sym: '▸' },
            { target: 'past-mapcard', label: '지도', sym: '✺' },
            { target: 'past-signals', label: '신호와 단서', sym: '◆' },
            ...(view.grant ? [{ target: 'past-grantcard', label: '기능 카드', sym: view.grant.icon }] : []),
            { target: 'past-hand', label: '유물', sym: '◇' },
          ]}
        />
      )}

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
        const order = PAST_SLOT_ORDER[layout];
        return <div class={`past-grid${wide ? ' is-wide' : ''}${layout === 'wideShort' ? ' is-short' : ''}`}>{order.map((k) => slots[k])}</div>;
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
