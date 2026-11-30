/**
 * 과거 기록 — 피드(최신순), 지난 지층 요약, 관문 확정 배너. [담당: 과거·로비 UI 작업자]
 */
import { CHAPTERS, type ActionView, type PastLayerSummary, type PastView } from '@cage/game';
import { Badge, Panel } from '../../ui/common.tsx';
import { FEED_SYMBOL } from './labels.ts';
import { actionKey } from './useSender.ts';

const FEED_VISIBLE = 8;

export function FeedPanel({ view }: { view: PastView }) {
  const list = view.feed.map((f, i) => ({ ...f, i })).reverse();
  const head = list.slice(0, FEED_VISIBLE);
  const rest = list.slice(FEED_VISIBLE);
  const item = (f: (typeof list)[number], first: boolean) => (
    <li key={f.i} class={`feed-item tone-${f.tone}${first ? ' is-latest' : ''}`}>
      <span class="feed-sym" aria-hidden="true">
        {FEED_SYMBOL[f.tone] ?? '◆'}
      </span>
      <span class="feed-text">{f.text}</span>
      <span class="feed-tick">시각 {f.tick}</span>
    </li>
  );
  return (
    <Panel title="현장 기록" class="past-feed">
      {list.length === 0 ? <p class="past-muted">아직 기록이 없다.</p> : null}
      <ol class="feed-list" data-testid="past-feed">
        {head.map((f, idx) => item(f, idx === 0))}
      </ol>
      {rest.length ? (
        <details class="feed-more">
          <summary>이전 기록 {rest.length}개</summary>
          <ol class="feed-list">{rest.map((f) => item(f, false))}</ol>
        </details>
      ) : null}
    </Panel>
  );
}

function LayerItem({ l }: { l: PastLayerSummary }) {
  return (
    <li class="layer">
      <p class="layer-head">
        <b>{CHAPTERS[l.chapterId]?.title ?? l.chapterId}</b>
        <span class="layer-fn">
          <span class="sym" aria-hidden="true">{l.icon}</span> {l.functionName}
        </span>
        {l.orthodox ? (
          <Badge tone="good" symbol="★">
            정설
          </Badge>
        ) : (
          <Badge tone="info" symbol="✓">
            확정 학설
          </Badge>
        )}
      </p>
      {l.events.length ? (
        <ol class="layer-events">
          {l.events.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ol>
      ) : null}
      {l.debts.length ? (
        <p class="layer-debts">
          <span aria-hidden="true">⊖ </span>다음 지층으로 넘긴 빚: {l.debts.join(' / ')}
        </p>
      ) : null}
    </li>
  );
}

export function LayersPanel({ view }: { view: PastView }) {
  if (!view.layers.length) return null;
  return (
    <Panel title="지난 지층" class="past-layers">
      <ol class="layer-list">
        {view.layers.map((l) => (
          <LayerItem key={l.gateId} l={l} />
        ))}
      </ol>
    </Panel>
  );
}

/** 관문 확정 배너 — 고착된 지층 결과 요약 + '다음 장으로' */
export function GateBanner({ view, run, pending }: { view: PastView; run: (a: ActionView) => void; pending: string | null }) {
  const phase = view.common.chapter.phase;
  if (phase !== 'gate' && phase !== 'ended') return null;
  const last = view.layers[view.layers.length - 1];
  const advance = view.actions.filter((a) => a.type === 'advance');
  return (
    <section class="past-gate" aria-labelledby="past-gate-title" data-testid="past-gate">
      <h2 class="past-gate-title" id="past-gate-title">
        <span aria-hidden="true">⊏⊐ </span>
        {phase === 'ended' ? '모든 지층이 고착되었다' : `관문이 열렸다 — ${view.common.chapter.title} 지층 고착`}
      </h2>
      {last ? (
        <ol class="layer-list">
          <LayerItem l={last} />
        </ol>
      ) : null}
      {phase === 'ended' ? (
        <p class="past-note">{view.common.practice ? '연습이 끝났다. ' : ''}도록이 열렸다 — 위쪽 ‘도록 다시 보기’로 볼 수 있다.</p>
      ) : (
        <p class="past-note">이 지층의 학설·사건·빚은 이제 바꿀 수 없다. 미래도 같은 결과를 보고 있다.</p>
      )}
      {advance.length ? (
        <div class="past-gate-actions">
          {advance.map((a) => (
            <button
              key={actionKey(a)}
              type="button"
              class="btn btn-primary past-advance"
              aria-disabled={!a.enabled || undefined}
              aria-busy={pending === actionKey(a) || undefined}
              data-testid="past-action-advance"
              onClick={() => a.enabled && run(a)}
            >
              다음 장으로 <span aria-hidden="true">▶</span>
            </button>
          ))}
          {advance.some((a) => !a.enabled && a.reason) ? (
            <p class="pa-reason">✕ {advance.find((a) => !a.enabled)?.reason}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
