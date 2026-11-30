/**
 * [담당: 미래·도록 UI 작업자] 미래(고고학자) 화면 — 차가운 지면과 돋보기.
 * 미래는 과거의 화면을 볼 수 없다. 아는 것은 조사한 증거와 과거의 단계 라벨뿐이다.
 * 휴대폰 세로: 유물 뷰어 → 증거 → 작성 → 심사서 → 논문 → 힌트·기록 한 열.
 * 태블릿·가로: 2열, 넓은 화면: 3열.
 */
import { useEffect, useState } from 'preact/hooks';
import type { ArtifactId, FutureView } from '@cage/game';
import type { FutureScreenProps } from '../ui/types.ts';
import { Badge, LiveRegion } from '../ui/common.tsx';
import { JumpNav } from '../ui/JumpNav.tsx';
import { WIDE_QUERY, useMedia } from './past/useMedia.ts';
import { SHORT_QUERY, introStartsOpen } from './past/layout.ts';
import { useKeepFocusAcross } from '../ui/keepFocus.ts';
import { ArtifactViewer } from './future/ArtifactViewer.tsx';
import { EvidenceBoard } from './future/EvidenceBoard.tsx';
import { PaperComposer } from './future/PaperComposer.tsx';
import { PaperList } from './future/PaperList.tsx';
import { ReviewPanel } from './future/ReviewPanel.tsx';
import { TrialPanel } from './future/TrialPanel.tsx';
import { HintPanel } from './future/HintPanel.tsx';
import { DebtsPanel, ExhibitsPanel, FeedPanel, GatePanel, LayersPanel } from './future/RecordPanels.tsx';
import {
  CITE_MAX,
  buildDraftPayload,
  draftFromPaper,
  emptyDraft,
  findAction,
  isPaperPhase,
  latestReviewed,
  paperArtifacts,
  safeParse,
  type DraftState,
} from './future/draft.ts';
import { PHASE_STEPS } from './future/labels.ts';
import { committed, useAct } from './future/useAct.ts';

function PhaseSteps(props: { phase: FutureView['common']['chapter']['phase'] }) {
  const cur = props.phase === 'ended' ? PHASE_STEPS.length : PHASE_STEPS.findIndex((s) => s.id === props.phase);
  return (
    <ol class="fx-steps" aria-label="장 진행 단계">
      {PHASE_STEPS.map((s, i) => {
        const state = i < cur ? 'done' : i === cur ? 'now' : 'todo';
        return (
          <li key={s.id} class={`fx-step is-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <span class="fx-step-sym" aria-hidden="true">
              {state === 'done' ? '●' : state === 'now' ? '◉' : '○'}
            </span>
            <span>{s.label}</span>
            {state === 'now' ? <span class="sr-only"> (지금)</span> : state === 'done' ? <span class="sr-only"> (지남)</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** 과거 좌석 접속 현황(방 단위 공개 메타데이터) — 기호 + 글자 */
function PartnerBadge({ presence }: { presence: FutureView['common']['presence'] }) {
  const p = presence.past;
  if (!p || !p.claimed)
    return (
      <Badge tone="muted" symbol="○">
        과거 좌석 비어 있음
      </Badge>
    );
  return p.connected ? (
    <Badge tone="good" symbol="●">
      과거 접속 중
    </Badge>
  ) : (
    <Badge tone="warn" symbol="◌">
      과거 연결 끊김
    </Badge>
  );
}

export function FutureScreen(props: FutureScreenProps) {
  const v = props.view;
  const ch = v.common.chapter;
  const act = useAct(props.send);
  // 좁은 화면(한 열)에서만 '빠른 이동'을 보인다
  const wide = useMedia(WIDE_QUERY);
  const short = useMedia(SHORT_QUERY);
  // 회전으로 배치가 바뀌어 조작 요소가 옮겨지거나 새로 그려져도 같은 조작(같은 data-testid·id)에 초점을 둔다
  useKeepFocusAcross(wide);
  const [draft, setDraft] = useState<DraftState>(() => emptyDraft());
  const [selectedPaper, setSelectedPaper] = useState<string | null>(null);

  // 역할 소개: 유물을 기다리는 탐색 단계에서만 펼친다. 연습에서는 위쪽 '연습 안내'가 맡으므로 접어 두고
  // 발굴대·문장 입력을 첫 화면 가까이 둔다. 낮은 화면(높이 ≤480px)도 접은 채 시작한다(과거 화면과 같은 규칙).
  const introDefault = () => introStartsOpen({ phase: ch.phase, practice: !!(props.practice || v.common.practice), short });
  const [introOpen, setIntroOpen] = useState<boolean>(introDefault);

  // 장이 바뀌면 작성 상태를 비운다
  useEffect(() => {
    setDraft(emptyDraft());
    setSelectedPaper(null);
    setIntroOpen(introDefault());
  }, [ch.id]);

  const writable = paperArtifacts(v.museum);
  const newPending = v.museum.some((a) => !a.excavated && !a.carriedFrom && a.id !== 'brick');
  const ended = v.common.ended || ch.phase === 'ended';
  const canInvestigate = !ended && ch.phase !== 'gate' && v.museum.some((a) => a.excavated);
  const hintAction = findAction(v.actions, 'sendHint');
  const draftAction = findAction(v.actions, 'draftPaper');
  const reviseAction = findAction(v.actions, 'requestRevision');
  const advanceAction = findAction(v.actions, 'advance');

  const reviewPaper = v.papers.find((p) => p.id === selectedPaper && p.review) ?? latestReviewed(v.papers);
  const lastLayer = v.layers[v.layers.length - 1];

  const toggleCite = (id: string) => {
    const has = draft.cited.includes(id);
    if (!has && draft.cited.length >= CITE_MAX) return;
    setDraft({ ...draft, cited: has ? draft.cited.filter((x) => x !== id) : [...draft.cited, id] });
  };

  const onInvestigate = (artifactId: ArtifactId, partId: string) => {
    void act.run(`inv:${artifactId}:${partId}`, 'investigate', { artifactId, partId });
  };

  const onSave = async (alsoReview: boolean) => {
    const artifactId = draft.artifactId && writable.some((a) => a.id === draft.artifactId) ? draft.artifactId : (writable[0]?.id ?? null);
    const d = { ...draft, artifactId };
    const parse = d.rawText.trim() && artifactId ? safeParse(d.rawText, ch.id, artifactId) : ({ ok: false } as const);
    const payload = buildDraftPayload(d, parse, v.evidence, v.papers);
    if (!payload) return;
    const before = new Set(v.papers.map((p) => p.id));
    const res = await act.run(alsoReview ? 'draft+review' : 'draft', 'draftPaper', { ...payload });
    if (!committed(res)) return;
    const nv = res!.view as FutureView;
    const saved = payload.paperId ?? nv.papers?.find((p) => !before.has(p.id))?.id ?? null;
    setDraft({ ...d, paperId: saved });
    if (saved && alsoReview) {
      const r2 = await props.send('reviewPaper', { paperId: saved });
      if (committed(r2)) setSelectedPaper(saved);
    }
  };

  const onReview = async (paperId: string) => {
    const res = await act.run(`review:${paperId}`, 'reviewPaper', { paperId });
    if (committed(res)) setSelectedPaper(paperId);
  };

  const lastFeed = v.feed[v.feed.length - 1]?.text ?? '';

  return (
    <main class="theme-future fx-screen" aria-labelledby="fx-chapter-title" data-testid="future-screen">
      <LiveRegion text={lastFeed} />
      <header class="fx-head">
        <div class="fx-head-top">
          <div class="fx-head-titles">
            <p class="fx-kicker">
              미래 · 고고학자의 전시실 — {ch.index + 1}/{ch.total} 지층 · {ch.place} · {ch.timeOfDay}
            </p>
            <h1 class="fx-title" id="fx-chapter-title" tabIndex={-1}>
              {ch.title}
            </h1>
          </div>
          <div class="fx-chips">
            <Badge tone="info" symbol="◉">
              {ch.phaseLabel}
            </Badge>
            {v.common.practice ? (
              <Badge tone="warn" symbol="✎">
                연습
              </Badge>
            ) : (
              <PartnerBadge presence={v.common.presence} />
            )}
          </div>
        </div>
        <PhaseSteps phase={ch.phase} />
        <details
          class="fx-intro-box"
          open={introOpen}
          onToggle={(e) => setIntroOpen((e.currentTarget as HTMLDetailsElement).open)}
        >
          <summary>
            <span aria-hidden="true">⌕ </span>역할 소개 — 미래의 고고학자
          </summary>
          <p class="fx-intro">{ch.intro}</p>
        </details>
        <div class="fx-past" role="group" aria-label="과거 상태">
          <span class="fx-past-k">
            <span aria-hidden="true">⌂</span> 과거
          </span>
          <span class="fx-past-label">{v.pastStatus.label}</span>
          {v.pastStatus.trialActive ? (
            <Badge tone="warn" symbol="⚑">
              시험 중
            </Badge>
          ) : (
            <Badge tone="muted" symbol="·">
              시험 아님
            </Badge>
          )}
          {v.pastStatus.trialResets > 0 ? (
            <Badge tone="warn" symbol="↺">
              되감기 {v.pastStatus.trialResets}회
            </Badge>
          ) : null}
        </div>
      </header>

      {wide ? null : (
        <JumpNav
          testid="future-jump"
          fallback="fx-chapter-title"
          items={[
            { target: 'fx-viewer', label: '유물 뷰어', sym: '⌕' },
            { target: 'fx-evidence', label: '증거', sym: '≡' },
            ...(!ended && ch.phase !== 'gate' ? [{ target: 'fx-composer', label: '논문 작성', sym: '✎' }] : []),
            { target: 'fx-review', label: '심사서', sym: '⚖' },
            { target: 'fx-hints', label: '힌트', sym: '⇢' },
          ]}
        />
      )}
      {ch.phase === 'gate' ? (
        <GatePanel layer={lastLayer} advance={advanceAction} busy={act.busy} onAdvance={() => void act.run('advance', 'advance', {})} />
      ) : null}
      {ended ? (
        <section class="panel fx-ended" aria-label="도록 완성">
          <p>
            <b aria-hidden="true">■</b> 모든 지층이 고착되었습니다. 도록은 화면 오른쪽 아래 ‘도록 다시 보기’로 열 수 있습니다.
          </p>
        </section>
      ) : null}
      {v.grant ? (
        <TrialPanel
          grant={v.grant}
          resets={v.pastStatus.trialResets}
          canRevise={!!reviseAction?.enabled}
          reviseReason={reviseAction?.reason}
          busy={act.busy}
          onRevise={() => void act.run('revise', 'requestRevision', {})}
        />
      ) : null}

      <div class="fx-layout">
        <div class="fx-col fx-col-a">
          <ArtifactViewer
            museum={v.museum}
            evidence={v.evidence}
            newPending={newPending}
            canInvestigate={canInvestigate}
            investigateReason={ch.phase === 'gate' || ended ? '지층이 고착되어 지금은 조사할 수 없습니다.' : undefined}
            busy={act.busy}
            onInvestigate={onInvestigate}
          />
          <EvidenceBoard
            evidence={v.evidence}
            museum={v.museum}
            cited={draft.cited}
            onToggle={toggleCite}
            onClear={() => setDraft({ ...draft, cited: [] })}
          />
        </div>
        <div class="fx-col fx-col-b">
          {!ended && ch.phase !== 'gate' ? (
            <PaperComposer
              chapterId={ch.id}
              artifacts={writable}
              evidence={v.evidence}
              papers={v.papers}
              tiles={v.tiles}
              draftAction={draftAction}
              draft={draft}
              setDraft={setDraft}
              busy={act.busy}
              onSave={(r) => void onSave(r)}
            />
          ) : null}
          <ReviewPanel paper={reviewPaper} />
          <PaperList
            papers={v.papers}
            actions={v.actions}
            museum={v.museum}
            canEdit={isPaperPhase(ch.phase)}
            busy={act.busy}
            selectedId={reviewPaper?.id ?? null}
            editingId={draft.paperId}
            onReview={(id) => void onReview(id)}
            onSubmit={(id) => void act.run(`submit:${id}`, 'submitPaper', { paperId: id })}
            onEdit={(p) => {
              setDraft(draftFromPaper(p));
              setSelectedPaper(p.review ? p.id : selectedPaper);
              document.getElementById('fx-raw')?.focus();
            }}
            onSelect={(id) => setSelectedPaper(id)}
          />
        </div>
        <div class="fx-col fx-col-c">
          <HintPanel
            palette={v.hintPalette}
            sent={v.hintsSent}
            grant={v.grant}
            enabled={!!hintAction?.enabled && !ended && ch.phase !== 'gate'}
            reason={ended || ch.phase === 'gate' ? '지층이 고착된 뒤에는 힌트를 보낼 수 없습니다.' : hintAction?.reason}
            busy={act.busy}
            onSend={(hintId) => void act.run(`hint:${hintId}`, 'sendHint', { hintId })}
          />
          <DebtsPanel debts={v.debts} />
          <ExhibitsPanel exhibits={v.exhibits} />
          <LayersPanel layers={v.layers} />
          <FeedPanel feed={v.feed} />
        </div>
      </div>
    </main>
  );
}
