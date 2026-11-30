/**
 * 증거 보드 — 조사한 증거만. 종류(기호+글자)·위치·생성 시점, 인용 선택. [담당: 미래·도록 UI 작업자]
 */
import type { ArtifactId, FutureArtifactView, FutureEvidenceView } from '@cage/game';
import { Panel } from '../../ui/common.tsx';
import { Btn } from './Btn.tsx';
import { CITE_MAX } from './draft.ts';
import { KIND_META, LOCATION_LABELS } from './labels.ts';

export interface EvidenceBoardProps {
  evidence: FutureEvidenceView[];
  museum: FutureArtifactView[];
  cited: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
}

export function KindBadge(props: { kind: FutureEvidenceView['kind'] }) {
  const m = KIND_META[props.kind];
  return (
    <span class={`kind-badge kind-${props.kind}`}>
      <span aria-hidden="true">{m.sym}</span> {m.text}
    </span>
  );
}

function partName(museum: FutureArtifactView[], artifactId: ArtifactId, partId: string): string {
  const a = museum.find((x) => x.id === artifactId);
  for (const f of a?.faces ?? []) {
    const p = f.parts.find((x) => x.id === partId);
    if (p) return p.name;
  }
  return partId;
}

function timeText(e: FutureEvidenceView): string {
  const seen = `조사 tick ${e.investigatedTick}`;
  if (e.kind === 'trace' && e.createdTick !== undefined) {
    return `생성 tick ${e.createdTick}${e.layerVersion !== undefined ? ` · 지층 v${e.layerVersion}` : ''} · ${seen}`;
  }
  if (e.kind === 'context' && e.createdTick !== undefined) return `생성 tick ${e.createdTick} · ${seen}`;
  if (e.kind === 'form' || e.kind === 'material') return `처음부터 있던 것 · ${seen}`;
  return seen;
}

export function EvidenceBoard(props: EvidenceBoardProps) {
  const groups: { id: ArtifactId; name: string; carried: boolean; items: FutureEvidenceView[] }[] = [];
  const order = props.museum.map((m) => m.id);
  for (const e of props.evidence) {
    let g = groups.find((x) => x.id === e.artifactId);
    if (!g) {
      const m = props.museum.find((x) => x.id === e.artifactId);
      g = { id: e.artifactId, name: m?.displayName ?? e.artifactId, carried: !!m?.carriedFrom, items: [] };
      groups.push(g);
    }
    g.items.push(e);
  }
  groups.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const citedSet = new Set(props.cited);
  const full = props.cited.length >= CITE_MAX;

  return (
    <Panel title="≡ 증거 보드" class="fx-evidence" id="fx-evidence">
      <div class="fx-row-between">
        <p class="fx-muted fx-tight">조사한 것만 보입니다. 체크하면 논문에 인용합니다.</p>
        <p class="fx-cite-count" aria-live="polite">
          인용 <b>{props.cited.length}</b>/{CITE_MAX}
        </p>
      </div>
      <ul class="fx-legend" aria-label="증거 종류">
        {(['form', 'material', 'trace', 'context'] as const).map((k) => (
          <li key={k}>
            <KindBadge kind={k} />
          </li>
        ))}
      </ul>
      {props.evidence.length === 0 ? (
        <p class="fx-empty-line">아직 조사한 증거가 없습니다 — 유물 부위를 돋보기로 조사하세요.</p>
      ) : (
        groups.map((g) => (
          <section key={g.id} class="fx-ev-group" aria-label={`${g.name}의 증거`}>
            <h3 class="fx-ev-group-title">
              {g.name}
              {g.carried ? <span class="fx-tab-tag">⌗ 이전 지층</span> : null}
            </h3>
            <ul class="fx-ev-list">
              {g.items.map((e) => {
                const checked = citedSet.has(e.id);
                const disabled = !e.present || (!checked && full);
                return (
                  <li key={e.id} class={`fx-ev kind-${e.kind}${e.present ? '' : ' is-gone'}${checked ? ' is-cited' : ''}`}>
                    <label class="fx-ev-row">
                      <input
                        type="checkbox"
                        checked={checked && e.present}
                        disabled={disabled}
                        onChange={() => props.onToggle(e.id)}
                        aria-describedby={`fx-ev-meta-${e.id}`}
                      />
                      <span class="fx-ev-body">
                        <span class="fx-ev-meta" id={`fx-ev-meta-${e.id}`}>
                          <KindBadge kind={e.kind} />
                          {e.present && e.partId ? <span class="fx-chip">부위 {partName(props.museum, e.artifactId, e.partId)}</span> : null}
                          {e.location ? <span class="fx-chip">위치 {LOCATION_LABELS[e.location] ?? e.location}</span> : null}
                          <span class="fx-chip fx-mono">{e.id}</span>
                        </span>
                        <span class="fx-ev-label">{e.label}</span>
                        <span class="fx-ev-time">{timeText(e)}</span>
                        {!e.present ? (
                          <span class="fx-ev-gone">
                            <b aria-hidden="true">✕</b> 되감기로 사라짐 — 인용 불가
                          </span>
                        ) : null}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      {props.cited.length > 0 ? (
        <div class="fx-actions">
          <Btn small variant="ghost" onClick={props.onClear}>
            인용 모두 해제
          </Btn>
        </div>
      ) : null}
    </Panel>
  );
}
