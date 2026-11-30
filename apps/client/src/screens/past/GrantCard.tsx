/**
 * 기능 카드 — 미래의 학설이 승인되어 부여된 유한한 기능 1개 + 이전 장에서 고정된 기능 칩. [담당: 과거·로비 UI 작업자]
 */
import { ARTIFACTS, CHAPTERS, type PastView } from '@cage/game';
import { Panel } from '../../ui/common.tsx';


function Pips({ left, max }: { left: number; max: number }) {
  const n = Math.max(0, Math.min(12, max));
  return (
    <span class="pips" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} class={i < left ? 'pip is-on' : 'pip'}>
          {i < left ? '●' : '○'}
        </span>
      ))}
    </span>
  );
}

export function GrantCard({ view }: { view: PastView }) {
  const g = view.grant;
  const vessel = g ? g.chargeKind === 'vessel' : false; // 그릇형: 충전 수가 남은 횟수가 아니라 용량(DESIGN §5)
  const held = g ? (view.hand.find((h) => h.id === g.artifactId)?.contents ?? []) : [];
  return (
    <Panel title="기능 카드" class="past-grant" id="past-grantcard">
      {g ? (
        <div class="gc" data-testid="past-grant">
          <div class="gc-head">
            <span class="gc-icon" aria-hidden="true">
              {g.icon}
            </span>
            <div class="gc-head-text">
              <p class="gc-name">{g.name}</p>
              <p class="gc-sub">{ARTIFACTS[g.artifactId]?.name ?? g.artifactId} · 미래가 승인한 학설이 준 기능</p>
            </div>
          </div>
          <dl class="gc-rows">
            <div class="gc-row">
              <dt>
                <span aria-hidden="true">↔</span> 거리
              </dt>
              <dd>{g.rangeLabel}</dd>
            </div>
            <div class="gc-row">
              <dt>
                <span aria-hidden="true">◍</span> {vessel ? '용량' : '충전'}
              </dt>
              <dd>
                {vessel ? (
                  <>
                    <b>{g.charges}</b> — {g.chargesLabel}
                    <span class="gc-now">
                      {' '}
                      · 지금:{' '}
                      {held.length ? held.map((c) => `${c.label} ${c.amount}`).join(', ') : '비어 있음'}
                    </span>
                  </>
                ) : (
                  <>
                    <Pips left={g.chargesLeft} max={g.charges} />{' '}
                    <b>
                      {g.chargesLeft}/{g.charges}
                    </b>{' '}
                    남음 — {g.chargesLabel}
                    {g.chargesLeft <= 0 ? <span class="gc-empty"> · 다 썼다(되감으면 다시 찬다)</span> : null}
                  </>
                )}
              </dd>
            </div>
            <div class="gc-row">
              <dt>
                <span aria-hidden="true">◎</span> 대상
              </dt>
              <dd>{g.targetsLabel}</dd>
            </div>
          </dl>
          <h3 class="past-mini">동작</h3>
          <ul class="gc-ops">
            {g.ops.map((o) => (
              <li key={o.op}>
                <p class="gc-op-label">
                  <span class="sym" aria-hidden="true">{g.icon}</span> {o.label}
                </p>
                <p class="gc-op-hint">{o.hint}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p class="past-muted" data-testid="past-grant-empty">
          <span aria-hidden="true">○ </span>
          아직 부여된 기능이 없다. 미래의 학설이 심사를 통과해 제출되면 유한한 기능 1개가 여기에 나타난다.
        </p>
      )}
      {view.fixedFunctions.length ? (
        <div class="gc-fixed">
          <h3 class="past-mini">이전 장에서 고정된 기능</h3>
          <ul class="chip-list">
            {view.fixedFunctions.map((f) => (
              <li key={`${f.chapterId}-${f.functionId}`} class="chip chip-fixed">
                <span class="sym" aria-hidden="true">{f.icon}</span> {f.name}
                <small>
                  {' '}
                  · {CHAPTERS[f.chapterId]?.title ?? f.chapterId} · {ARTIFACTS[f.artifactId]?.name ?? f.artifactId}
                </small>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Panel>
  );
}
