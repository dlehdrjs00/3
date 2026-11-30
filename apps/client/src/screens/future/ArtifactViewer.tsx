/**
 * 유물 뷰어 — 전시실 탭, 면 돌리기(◀ ▶·화살표 키), 부위별 돋보기 조사. [담당: 미래·도록 UI 작업자]
 */
import { useState } from 'preact/hooks';
import type { ArtifactId, FutureArtifactView, FutureEvidenceView } from '@cage/game';
import { Badge, Panel } from '../../ui/common.tsx';
import { Btn } from './Btn.tsx';
import { ArtifactStage, partStatusText, partSymbol } from './ArtifactArt.tsx';
import { KIND_META, chapterTitle } from './labels.ts';

export interface ArtifactViewerProps {
  museum: FutureArtifactView[];
  evidence: FutureEvidenceView[];
  /** 이 장의 새 유물이 아직 받침대에 오르지 않았다 */
  newPending: boolean;
  canInvestigate: boolean;
  investigateReason?: string;
  busy: string | null;
  onInvestigate: (artifactId: ArtifactId, partId: string) => void;
}

function EmptyStand() {
  return (
    <svg class="fx-stage-svg fx-empty-svg" viewBox="0 0 240 180" aria-hidden="true" focusable="false">
      <rect x="0" y="0" width="240" height="180" class="a-ground" />
      <ellipse cx="120" cy="128" rx="70" ry="10" class="a-shadow" />
      <rect x="66" y="112" width="108" height="16" rx="3" class="a-stand" />
      <rect x="96" y="128" width="48" height="30" class="a-stand" />
      <path d="M86 104 h68" class="a-dash" />
      <text x="120" y="80" text-anchor="middle" class="a-wait">…</text>
    </svg>
  );
}

export function ArtifactViewer(props: ArtifactViewerProps) {
  const shown = props.museum.filter((a) => a.excavated);
  const [selected, setSelected] = useState<ArtifactId | null>(null);
  const [faceIdx, setFaceIdx] = useState<Partial<Record<ArtifactId, number>>>({});
  const [focusPart, setFocusPart] = useState<string | null>(null);

  const art = shown.find((a) => a.id === selected) ?? shown[0];

  if (!art) {
    return (
      <Panel title="⌕ 유물 뷰어" class="fx-viewer" id="fx-viewer">
        <div class="fx-empty">
          <EmptyStand />
          <p class="fx-empty-text">
            <strong>발굴 대기</strong> — 과거가 받침대에 올려 둘 때까지
          </p>
          <p class="fx-muted">받침대에 오르면 이곳 발굴대에 바로 나타납니다. 그동안 동작 힌트를 보낼 수 있습니다.</p>
        </div>
      </Panel>
    );
  }

  const faces = art.faces;
  const idx = Math.min(faceIdx[art.id] ?? 0, Math.max(0, faces.length - 1));
  const face = faces[idx]!;
  const rotate = (d: number) => {
    const n = faces.length;
    setFaceIdx({ ...faceIdx, [art.id]: (idx + d + n) % n });
    setFocusPart(null);
  };
  const onStageKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      rotate(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      rotate(1);
    }
  };
  const onTabKey = (e: KeyboardEvent, i: number) => {
    let j = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % shown.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + shown.length) % shown.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = shown.length - 1;
    if (j < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const next = shown[j]!;
    setSelected(next.id);
    setFocusPart(null);
    const el = document.getElementById(`fx-tab-${next.id}`);
    el?.focus();
  };

  const investigate = (partId: string) => {
    if (!props.canInvestigate || props.busy) return;
    props.onInvestigate(art.id, partId);
  };

  const evOf = (partId: string) => props.evidence.filter((e) => e.present && e.artifactId === art.id && e.partId === partId);
  const panelId = `fx-tabpanel-${art.id}`;

  return (
    <Panel title="⌕ 유물 뷰어" class="fx-viewer" id="fx-viewer">
      {props.newPending ? (
        <p class="fx-note">
          <span aria-hidden="true">…</span> 새 유물 발굴 대기 — 과거가 받침대에 올려 둘 때까지. 이전 지층 유물은 먼저 볼 수 있습니다.
        </p>
      ) : null}
      <div class="fx-tabs" role="tablist" aria-label="전시실 유물">
        {shown.map((a, i) => (
          <button
            key={a.id}
            id={`fx-tab-${a.id}`}
            type="button"
            role="tab"
            class={`fx-tab${a.id === art.id ? ' is-on' : ''}`}
            aria-selected={a.id === art.id}
            aria-controls={panelId}
            tabIndex={a.id === art.id ? 0 : -1}
            onClick={() => {
              setSelected(a.id);
              setFocusPart(null);
            }}
            onKeyDown={(e) => onTabKey(e as unknown as KeyboardEvent, i)}
          >
            <span class="fx-tab-name">{a.displayName}</span>
            {a.carriedFrom ? <span class="fx-tab-tag">⌗ 이전 지층</span> : a.id === 'brick' ? <span class="fx-tab-tag">△ 빚의 흔적</span> : <span class="fx-tab-tag">◆ 이 지층</span>}
          </button>
        ))}
      </div>

      <div class="fx-tabpanel" role="tabpanel" id={panelId} aria-labelledby={`fx-tab-${art.id}`}>
        <div class="fx-art-head">
          <h3 class="fx-art-name">{art.displayName}</h3>
          {art.displayName !== art.name ? <p class="fx-art-sub">본래 표기: {art.name}</p> : null}
          <div class="fx-chips">
            {art.carriedFrom ? (
              <Badge tone="muted" symbol="⌗">
                이전 지층 · {chapterTitle(art.carriedFrom)} — 읽기 전용 증거
              </Badge>
            ) : null}
            {art.fixedFunction ? (
              <Badge tone="good" symbol={art.fixedFunction.icon}>
                고정 기능 · {art.fixedFunction.name}
              </Badge>
            ) : null}
            <Badge tone="info" symbol="≡">
              지층 v{art.version}
            </Badge>
          </div>
        </div>

        <div class="fx-rotate" role="group" aria-label="유물 돌리기">
          <Btn variant="ghost" class="fx-rot-btn" aria-label="이전 면으로 돌리기" onClick={() => rotate(-1)}>
            ◀
          </Btn>
          <p class="fx-face-name" aria-live="polite">
            <strong>{face.name}</strong> <span class="fx-muted">({idx + 1}/{faces.length})</span>
          </p>
          <Btn variant="ghost" class="fx-rot-btn" aria-label="다음 면으로 돌리기" onClick={() => rotate(1)}>
            ▶
          </Btn>
        </div>

        <div
          class="fx-stage"
          tabIndex={0}
          role="group"
          aria-label={`${art.displayName} — ${face.name}. 왼쪽·오른쪽 화살표 키로 돌립니다.`}
          onKeyDown={(e) => onStageKey(e as unknown as KeyboardEvent)}
        >
          <ArtifactStage
            artifactId={art.id}
            faceId={face.id}
            parts={face.parts}
            focusPart={focusPart}
            onPick={investigate}
            disabled={!props.canInvestigate || !!props.busy}
            marks={props.evidence.filter((e) => e.present && e.kind === 'trace' && e.artifactId === art.id).map((e) => ({ key: e.key, label: e.label }))}
          />
        </div>

        <div class="fx-face-pills" role="group" aria-label="면 바로 가기">
          {faces.map((f, i) => (
            <button
              key={f.id}
              type="button"
              class={`fx-pill${i === idx ? ' is-on' : ''}`}
              aria-pressed={i === idx}
              data-testid={`future-face-${f.id}`}
              onClick={() => {
                setFaceIdx({ ...faceIdx, [art.id]: i });
                setFocusPart(null);
              }}
            >
              {f.name}
            </button>
          ))}
        </div>

        <ul class="fx-parts" aria-label={`${face.name}의 부위`}>
          {face.parts.map((p) => {
            const found = evOf(p.id);
            const st = p.changed ? 'changed' : p.investigated ? 'seen' : 'unseen';
            const key = `inv:${art.id}:${p.id}`;
            return (
              <li key={p.id} class={`fx-part fx-part-${st}`}>
                <button
                  type="button"
                  class="fx-part-btn"
                  disabled={!props.canInvestigate}
                  aria-disabled={props.busy ? true : undefined}
                  title={props.canInvestigate ? undefined : props.investigateReason}
                  onClick={() => investigate(p.id)}
                  onMouseEnter={() => setFocusPart(p.id)}
                  onMouseLeave={() => setFocusPart(null)}
                  onFocus={() => setFocusPart(p.id)}
                  onBlur={() => setFocusPart(null)}
                  aria-label={`${p.name} 돋보기로 조사 — ${partStatusText(p)}`}
                  data-testid={`future-part-${p.name}`}
                >
                  <span class="fx-part-lens" aria-hidden="true">
                    ⌕
                  </span>
                  <span class="fx-part-name">{p.name}</span>
                  <span class={`fx-part-state st-${st}`} aria-hidden="true">
                    <b>{partSymbol(p)}</b> {props.busy === key ? '조사 중…' : partStatusText(p)}
                  </span>
                </button>
                {p.investigated ? (
                  found.length > 0 ? (
                    <ul class="fx-part-ev">
                      {found.map((e) => (
                        <li key={e.id}>
                          <span class={`kind kind-${e.kind}`} aria-hidden="true">
                            {KIND_META[e.kind].sym}
                          </span>
                          <span class="sr-only">{KIND_META[e.kind].text}: </span>
                          {e.label}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p class="fx-part-none">— 특이 사항 없음</p>
                  )
                ) : null}
              </li>
            );
          })}
        </ul>
        {!props.canInvestigate && props.investigateReason ? <p class="fx-muted">{props.investigateReason}</p> : null}
      </div>
    </Panel>
  );
}
