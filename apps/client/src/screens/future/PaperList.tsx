/**
 * 논문 목록 — 상태 배지, 심사 받기·제출·편집 불러오기·심사서 보기. [담당: 미래·도록 UI 작업자]
 */
import type { ActionView, FutureArtifactView, PaperView } from '@cage/game';
import { Badge, Panel } from '../../ui/common.tsx';
import { Btn } from './Btn.tsx';
import { findAction, isEditable, safeRender } from './draft.ts';
import { STATUS_META } from './labels.ts';

export interface PaperListProps {
  papers: PaperView[];
  actions: ActionView[];
  museum: FutureArtifactView[];
  canEdit: boolean;
  busy: string | null;
  selectedId: string | null;
  editingId: string | null;
  onReview: (id: string) => void;
  onSubmit: (id: string) => void;
  onEdit: (p: PaperView) => void;
  onSelect: (id: string) => void;
}

const SOURCE_LABEL: Record<string, string> = {
  tiles: '타일로 확정',
  candidate: '해석 후보 선택',
  auto: '문장에서 자동 채택',
};

export function StatusBadge(props: { paper: PaperView }) {
  const m = STATUS_META[props.paper.status];
  return (
    <Badge tone={m.tone} symbol={m.sym}>
      {m.text}
    </Badge>
  );
}

export function PaperList(props: PaperListProps) {
  const list = [...props.papers].sort((a, b) => b.updatedTick - a.updatedTick || (a.id < b.id ? 1 : -1));
  return (
    <Panel title="≣ 논문 목록" class="fx-papers">
      {list.length === 0 ? (
        <p class="fx-empty-line">아직 쓴 논문이 없습니다.</p>
      ) : (
        <ul class="fx-paper-list">
          {list.map((p) => {
            const review = findAction(props.actions, 'reviewPaper', (x) => x.paperId === p.id);
            const art = props.museum.find((a) => a.id === p.artifactId);
            const meaningText = safeRender(p.meaning);
            const editable = props.canEdit && isEditable(p);
            return (
              <li
                key={p.id}
                class={`fx-paper st-${p.status}${props.selectedId === p.id ? ' is-selected' : ''}${props.editingId === p.id ? ' is-editing' : ''}`}
              >
                <div class="fx-paper-head">
                  <StatusBadge paper={p} />
                  <strong class="fx-paper-title">{p.title || '제목 없음'}</strong>
                  <span class="fx-mono fx-muted">{p.id}</span>
                </div>
                <p class="fx-paper-status">{p.statusLabel}</p>
                {p.rawText ? <blockquote class="fx-paper-raw">{p.rawText}</blockquote> : null}
                <p class="fx-paper-line">
                  <span class="fx-slot-k">뜻</span> {meaningText ?? '(뜻 미확정)'}
                  {p.meaningSource ? <span class="fx-muted"> · {SOURCE_LABEL[p.meaningSource] ?? p.meaningSource}</span> : null}
                </p>
                <p class="fx-paper-line fx-muted">
                  유물 {art?.displayName ?? p.artifactId} · 인용 {p.citedEvidenceIds.length}개
                  {p.parse.candidates.length >= 2 && !p.meaning ? ` · 해석 후보 ${p.parse.candidates.length}개 — 골라야 함` : ''}
                </p>
                {p.reviewStale ? (
                  <p class="fx-stale">
                    <b aria-hidden="true">⟳</b> 유물 버전이 올라 낡은 심사서 — 다시 심사
                  </p>
                ) : null}
                {p.review ? (
                  <p class="fx-paper-line">
                    심사 결과:{' '}
                    {p.review.verdict === 'approved' ? (
                      <b class="tone-good">✓ 승인{p.review.orthodox ? ' · ★ 정설' : ''}</b>
                    ) : (
                      <b class="tone-bad">✕ 기각 — 제의용 도구, 재검토 대기</b>
                    )}
                  </p>
                ) : null}
                <div class="fx-actions">
                  {review ? (
                    <Btn
                      small
                      variant={p.status === 'draft' || p.status === 'revising' || p.reviewStale ? 'primary' : 'ghost'}
                      disabled={!review.enabled}
                      aria-disabled={props.busy ? true : undefined}
                      title={review.enabled ? undefined : review.reason}
                      onClick={() => !props.busy && props.onReview(p.id)}
                    >
                      {props.busy === `review:${p.id}` ? '심사 중…' : p.review ? '다시 심사 받기' : '심사 받기'}
                    </Btn>
                  ) : null}
                  {p.canSubmit ? (
                    <Btn
                      small
                      aria-disabled={props.busy ? true : undefined}
                      onClick={() => !props.busy && props.onSubmit(p.id)}
                      data-testid="future-submit"
                      data-paper-id={p.id}
                    >
                      {props.busy === `submit:${p.id}` ? '제출 중…' : '제출 — 과거에게 기능 부여'}
                    </Btn>
                  ) : null}
                  {editable ? (
                    <Btn small variant="ghost" disabled={props.editingId === p.id} onClick={() => props.onEdit(p)}>
                      {props.editingId === p.id ? '편집 중' : '편집 불러오기'}
                    </Btn>
                  ) : null}
                  {p.review ? (
                    <Btn small variant="ghost" aria-pressed={props.selectedId === p.id} onClick={() => props.onSelect(p.id)}>
                      심사서 보기
                    </Btn>
                  ) : null}
                </div>
                {review && !review.enabled && review.reason ? <p class="fx-help">{review.reason}</p> : null}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
