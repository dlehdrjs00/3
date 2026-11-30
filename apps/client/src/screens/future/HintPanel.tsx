/**
 * 힌트 보내기 — 제한 채널: 기능 아이콘과 동작 힌트만(쪽지 없음). [담당: 미래·도록 UI 작업자]
 */
import { type GrantView, type HintDef, type HintView } from '@cage/game';
import { Panel } from '../../ui/common.tsx';

export function HintPanel(props: {
  palette: HintDef[];
  sent: HintView[];
  grant: GrantView | null;
  enabled: boolean;
  reason?: string;
  busy: string | null;
  onSend: (hintId: string) => void;
}) {
  const related = new Set<string>(props.grant ? props.grant.hintIds ?? [] : []);
  const recent = [...props.sent].reverse();
  return (
    <Panel title="⇢ 힌트 보내기" class="fx-hints" id="fx-hints">
      <p class="fx-help">기능 아이콘과 동작 힌트만 보낼 수 있습니다 (쪽지 없음).</p>
      <div class="fx-hint-grid" role="group" aria-label="동작 힌트">
        {props.palette.map((h) => {
          const key = `hint:${h.id}`;
          const rel = related.has(h.id);
          return (
            <button
              key={h.id}
              type="button"
              class={`fx-hint${rel ? ' is-related' : ''}`}
              disabled={!props.enabled}
              aria-disabled={props.busy ? true : undefined}
              title={props.enabled ? undefined : props.reason}
              onClick={() => !props.busy && props.onSend(h.id)}
              aria-label={`${h.label} 힌트 보내기${rel ? ' (부여한 기능의 동작)' : ''}`}
            >
              <span class="fx-hint-icon" aria-hidden="true">
                {h.icon}
              </span>
              <span class="fx-hint-label">{props.busy === key ? '보내는 중…' : h.label}</span>
              {rel ? (
                <span class="fx-hint-rel" aria-hidden="true">
                  {props.grant?.icon} 기능
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {!props.enabled && props.reason ? <p class="fx-help">{props.reason}</p> : null}
      <h3 class="fx-sub">보낸 힌트</h3>
      {recent.length === 0 ? (
        <p class="fx-muted">아직 보낸 힌트가 없습니다.</p>
      ) : (
        <ol class="fx-sent" aria-label="보낸 힌트 기록(최근 순)">
          {recent.map((h) => (
            <li key={h.id}>
              <span class="fx-hint-icon-sm" aria-hidden="true">
                {h.icon}
              </span>{' '}
              {h.label} <span class="fx-muted">· tick {h.tick}</span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
