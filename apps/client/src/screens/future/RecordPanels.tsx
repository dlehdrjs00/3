/**
 * 기록 패널 — 빚 안내, 전시실(제의용 도구/확정/정설), 지층 기록, 피드, 관문 고착 결과.
 * 모든 문구는 텍스트 노드로 그린다. [담당: 미래·도록 UI 작업자]
 */
import { ARTIFACTS, FUNCTIONS, type ActionView, type DebtView, type ExhibitView, type FeedEntry, type LayerRecordView } from '@cage/game';
import { Badge, Panel } from '../../ui/common.tsx';
import { Btn } from './Btn.tsx';
import { approvedText } from './draft.ts';
import { FEED_SYM, KIND_META, chapterTitle } from './labels.ts';

export function DebtsPanel(props: { debts: DebtView[] }) {
  if (props.debts.length === 0) return null;
  return (
    <Panel title="⚖ 지난 지층의 빚" class="fx-debts">
      <ul class="fx-debt-list">
        {props.debts.map((d, i) => (
          <li key={`${d.kind}-${i}`} class={`fx-debt st-${d.status}`}>
            <div class="fx-paper-head">
              {d.status === 'open' ? (
                <Badge tone="warn" symbol="○">
                  열림
                </Badge>
              ) : (
                <Badge tone="good" symbol="●">
                  회수됨
                </Badge>
              )}
              <span class="fx-muted">{chapterTitle(d.fromChapter)}에서</span>
            </div>
            <p class="fx-debt-label">{d.label}</p>
            <p class="fx-help">{d.prompt}</p>
            {d.resolutionText ? <p class="fx-debt-res">{d.resolutionText}</p> : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function ExhibitsPanel(props: { exhibits: ExhibitView[] }) {
  const list = [...props.exhibits].sort((a, b) => b.tick - a.tick);
  return (
    <Panel title="▦ 전시실" class="fx-exhibits">
      {list.length === 0 ? (
        <p class="fx-muted">아직 전시품이 없습니다.</p>
      ) : (
        <ul class="fx-exhibit-list">
          {list.map((x) => (
            <li key={x.id} class={`fx-exhibit st-${x.status}`}>
              <div class="fx-paper-head">
                {x.status === 'ritual' ? (
                  <Badge tone="bad" symbol="✕">
                    {x.label}
                  </Badge>
                ) : x.label === '정설' ? (
                  <Badge tone="good" symbol="★">
                    정설
                  </Badge>
                ) : (
                  <Badge tone="info" symbol="■">
                    {x.label}
                  </Badge>
                )}
                <span class="fx-muted">{chapterTitle(x.chapterId)}</span>
              </div>
              <p class="fx-exhibit-title">{x.title}</p>
              <p class="fx-exhibit-text">{x.text}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function LayerCard(props: { layer: LayerRecordView; headingLevel?: 3 | 4 }) {
  const l = props.layer;
  const f = FUNCTIONS[l.functionId];
  const H = (props.headingLevel === 4 ? 'h4' : 'h3') as 'h3';
  return (
    <article class="fx-layer">
      <H class="fx-layer-title">
        <span aria-hidden="true">{f?.icon ?? '■'} </span>
        {chapterTitle(l.chapterId)} — {l.functionName}
      </H>
      <div class="fx-chips">
        {l.orthodox ? (
          <Badge tone="good" symbol="★">
            정설
          </Badge>
        ) : (
          <Badge tone="info" symbol="■">
            확정 학설
          </Badge>
        )}
        <Badge tone="muted" symbol="⌗">
          {ARTIFACTS[l.artifactId]?.name ?? l.artifactId}
        </Badge>
      </div>
      <p class="fx-layer-paper">
        <span class="fx-slot-k">제목</span> {l.paper.title || '(제목 없음)'}
      </p>
      <blockquote class="fx-paper-raw">{approvedText(l.paper.rawText, l.paper.meaning)}</blockquote>
      {l.anecdote ? <p class="fx-anecdote">★ {l.anecdote}</p> : null}
      {l.paper.citedEvidence.length > 0 ? (
        <>
          <p class="fx-sub">고정된 증거</p>
          <ul class="fx-bullets">
            {l.paper.citedEvidence.map((e) => (
              <li key={e.id}>
                <span aria-hidden="true">{KIND_META[e.kind]?.sym ?? '·'} </span>
                {KIND_META[e.kind]?.text ?? e.kind} · {e.label}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {l.events.length > 0 ? (
        <>
          <p class="fx-sub">이번 시험의 사건</p>
          <ol class="fx-bullets">
            {l.events.map((e, i) => (
              <li key={i}>{e.text}</li>
            ))}
          </ol>
        </>
      ) : null}
      {l.facilitiesUsed.length > 0 ? (
        <p class="fx-help">
          <span class="fx-slot-k">사용 시설</span> {l.facilitiesUsed.join(' · ')}
        </p>
      ) : null}
      {l.debts.length > 0 ? (
        <p class="fx-help">
          <span class="fx-slot-k">다음 지층의 빚</span> {l.debts.map((d) => d.label).join(' / ')}
        </p>
      ) : null}
      <p class="fx-diary">“{l.diary}”</p>
    </article>
  );
}

export function LayersPanel(props: { layers: LayerRecordView[] }) {
  return (
    <Panel title="≡ 지층 기록" class="fx-layers">
      {props.layers.length === 0 ? (
        <p class="fx-muted">아직 고착된 지층이 없습니다.</p>
      ) : (
        props.layers.map((l) => <LayerCard key={l.gateId} layer={l} />)
      )}
    </Panel>
  );
}

export function FeedPanel(props: { feed: FeedEntry[] }) {
  const list = [...props.feed].reverse().slice(0, 40);
  return (
    <Panel title="◌ 발굴 일지" class="fx-feed">
      {list.length === 0 ? (
        <p class="fx-muted">기록 없음</p>
      ) : (
        <ol class="fx-feed-list" aria-label="발굴 일지(최근 순)">
          {list.map((e, i) => (
            <li key={`${e.tick}-${i}`} class={`fx-feed-item tone-${e.tone}`}>
              <span class="fx-feed-sym" aria-hidden="true">
                {FEED_SYM[e.tone]}
              </span>
              <span class="fx-feed-text">{e.text}</span>
              <span class="fx-feed-tick">시각 {e.tick}</span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

/** 관문 단계: 지층 고착 결과 + 다음 장으로 */
export function GatePanel(props: { layer: LayerRecordView | undefined; advance: ActionView | undefined; busy: string | null; onAdvance: () => void }) {
  return (
    <Panel title="⛩ 관문이 열렸다 — 지층 고착" class="fx-gate">
      {props.layer ? <LayerCard layer={props.layer} /> : <p class="fx-muted">지층 기록을 불러오는 중…</p>}
      {props.advance ? (
        <div class="fx-actions">
          <Btn
            disabled={!props.advance.enabled}
            aria-disabled={props.busy ? true : undefined}
            title={props.advance.reason}
            onClick={() => !props.busy && props.onAdvance()}
            data-testid="future-advance"
          >
            {props.busy === 'advance' ? '넘어가는 중…' : '다음 장으로 ▶'}
          </Btn>
        </div>
      ) : null}
      <p class="fx-help">고착된 지층은 바꿀 수 없습니다. 이 장의 학설·빚·일기는 다음 지층의 증거가 됩니다.</p>
    </Panel>
  );
}
