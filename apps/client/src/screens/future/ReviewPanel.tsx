/**
 * 심사서 패널 — 판정·기능·정설·사용한 증거(역할)·지지한 작용·부족한 근거·사유·다음 행동.
 * 기각은 '제의용 도구, 재검토 대기' 이며 수정 기회를 소모하지 않는다. [담당: 미래·도록 UI 작업자]
 */
import { FUNCTIONS, type PaperView } from '@cage/game';
import { Badge, Panel } from '../../ui/common.tsx';
import { MISSING_META, ROLE_META } from './labels.ts';
import { missingGroups } from './statusText.ts';

export function ReviewPanel(props: { paper: PaperView | undefined }) {
  const p = props.paper;
  const r = p?.review ?? null;
  if (!p || !r) {
    return (
      <Panel title="⚖ 심사서" class="fx-review" id="fx-review">
        <p class="fx-empty-line">{p ? `「${p.title || '제목 없음'}」은(는) 아직 심사 전입니다.` : '아직 받은 심사서가 없습니다 — 논문을 저장하고 심사를 받으세요.'}</p>
      </Panel>
    );
  }
  const f = r.functionId ? FUNCTIONS[r.functionId] : null;
  const approved = r.verdict === 'approved';
  // 승인 심사서의 missing(예: 관련 출토 맥락)은 실패가 아니라 정설로 가는 선택 항목이다
  const { required, optional } = missingGroups(r);
  return (
    <Panel title="⚖ 심사서" class={`fx-review ${approved ? 'is-approved' : 'is-rejected'}`} id="fx-review">
      <p class="fx-review-for">
        「{p.title || '제목 없음'}」 <span class="fx-mono fx-muted">{p.id}</span>
      </p>
      <div class={`fx-verdict ${approved ? 'v-ok' : 'v-no'}`} data-testid="future-verdict" data-verdict={r.verdict}>
        <span class="fx-verdict-sym" aria-hidden="true">
          {approved ? '✓' : '✕'}
        </span>
        <div>
          <p class="fx-verdict-main">{approved ? '승인' : '기각 — 제의용 도구, 재검토 대기'}</p>
          {approved ? null : <p class="fx-verdict-sub">수정 기회 소모 없음 — 고쳐서 몇 번이든 다시 심사받을 수 있습니다.</p>}
        </div>
      </div>
      <div class="fx-chips">
        {f ? (
          <Badge tone="info" symbol={f.icon}>
            기능 · {f.name}
          </Badge>
        ) : (
          <Badge tone="muted" symbol="·">
            기능 없음
          </Badge>
        )}
        {r.orthodox ? (
          <Badge tone="good" symbol="★">
            정설
          </Badge>
        ) : approved ? (
          <Badge tone="muted" symbol="☆">
            정설 아님 — 관련 맥락 없음
          </Badge>
        ) : null}
        <Badge tone="muted" symbol="≡">
          심사 당시 지층 v{r.artifactVersion}
        </Badge>
      </div>
      {p.reviewStale ? (
        <p class="fx-stale">
          <b aria-hidden="true">⟳</b> 유물 버전이 올라 낡은 심사서 — 다시 심사
        </p>
      ) : null}

      <h3 class="fx-sub">사용한 증거</h3>
      {r.usedEvidence.length === 0 ? (
        <p class="fx-muted">인용한 증거가 없습니다.</p>
      ) : (
        <ul class="fx-used">
          {r.usedEvidence.map((u, i) => {
            const m = ROLE_META[u.role];
            return (
              <li key={`${u.id}-${i}`} class={`fx-used-item role-${u.role}`}>
                <span class={`fx-role tone-${m.tone}`}>
                  <b aria-hidden="true">{m.sym}</b> {m.text}
                </span>
                <span class="fx-used-label">{u.label}</span>
                {u.note ? <span class="fx-used-note">— {u.note}</span> : null}
              </li>
            );
          })}
        </ul>
      )}

      {r.supportedActions.length > 0 ? (
        <>
          <h3 class="fx-sub">지지한 작용 (승인 시 과거에게 부여)</h3>
          <ul class="fx-bullets">
            {r.supportedActions.map((a) => (
              <li key={a.op}>
                {f ? <span aria-hidden="true">{f.icon} </span> : null}
                {a.label}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {required.length > 0 ? (
        <>
          <h3 class="fx-sub">부족한 근거</h3>
          <ul class="fx-bullets fx-missing">
            {required.map((m, i) => (
              <li key={i}>
                <b aria-hidden="true">{MISSING_META[m.kind]?.sym ?? '?'}</b> {MISSING_META[m.kind]?.text ?? m.kind} — {m.label}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {optional.length > 0 ? (
        <div class="fx-optional" data-testid="future-review-optional">
          <h3 class="fx-sub">
            <span aria-hidden="true">☆ </span>정설까지 더 필요한 근거(선택)
          </h3>
          <p class="fx-optional-note">승인·제출에는 지장이 없습니다. 채우면 정설 표식과 전시 일화가 붙습니다.</p>
          <ul class="fx-bullets fx-optional-list">
            {optional.map((m, i) => (
              <li key={i}>
                <span class="fx-optional-tag">
                  <b aria-hidden="true">＋</b> 선택
                </span>{' '}
                <b aria-hidden="true">{MISSING_META[m.kind]?.sym ?? '?'}</b> {MISSING_META[m.kind]?.text ?? m.kind} — {m.label}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {r.reasons.length > 0 ? (
        <>
          <h3 class="fx-sub">사유</h3>
          <ul class="fx-bullets">
            {r.reasons.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </>
      ) : null}

      {r.nextActions.length > 0 ? (
        <>
          <h3 class="fx-sub">다음 행동</h3>
          <ol class="fx-next">
            {r.nextActions.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </>
      ) : null}
    </Panel>
  );
}
