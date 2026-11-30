/**
 * 시험 중 — 부여 기능 표시와 가설 수정 요청(시험 시작으로 되감기). [담당: 미래·도록 UI 작업자]
 */
import { useState } from 'preact/hooks';
import type { GrantView } from '@cage/game';
import { Badge, Panel } from '../../ui/common.tsx';
import { Btn } from './Btn.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';

export function TrialPanel(props: {
  grant: GrantView;
  resets: number;
  canRevise: boolean;
  reviseReason?: string;
  busy: string | null;
  onRevise: () => void;
}) {
  const g = props.grant;
  const [ask, setAsk] = useState(false);
  return (
    <Panel title="⚑ 과거의 현장 시험" class="fx-trial">
      <div class="fx-grant">
        <span class="fx-grant-icon" aria-hidden="true">
          {g.icon}
        </span>
        <div class="fx-grant-main">
          <p class="fx-grant-name">
            부여한 기능 · <strong>{g.name}</strong>
          </p>
          <div class="fx-chips">
            <Badge tone="info" symbol="◎">
              {g.rangeLabel}
            </Badge>
            <Badge tone={g.chargesLeft > 0 ? 'good' : 'warn'} symbol="▮">
              남은 횟수 {g.chargesLeft}/{g.charges} · {g.chargesLabel}
            </Badge>
            {props.resets > 0 ? (
              <Badge tone="warn" symbol="↺">
                되감기 {props.resets}회
              </Badge>
            ) : null}
          </div>
          <p class="fx-help">대상: {g.targetsLabel}</p>
        </div>
      </div>
      <ul class="fx-ops">
        {g.ops.map((o) => (
          <li key={o.op}>
            <strong>
              <span aria-hidden="true">{g.icon} </span>
              {o.label}
            </strong>
            <span class="fx-muted"> — {o.hint}</span>
          </li>
        ))}
      </ul>
      <p class="fx-help">과거가 이 기능만 쓸 수 있습니다. 미래는 계속 조사하고 동작 힌트를 보낼 수 있습니다.</p>
      <div class="fx-actions">
        <Btn
          variant="danger"
          disabled={!props.canRevise}
          aria-disabled={props.busy ? true : undefined}
          title={props.canRevise ? undefined : props.reviseReason}
          onClick={() => !props.busy && setAsk(true)}
        >
          {props.busy === 'revise' ? '요청 중…' : '↺ 가설 수정 요청(시험 시작으로 되감기)'}
        </Btn>
      </div>
      {ask ? (
        <ConfirmDialog
          title="가설 수정을 요청할까요?"
          confirmLabel="수정 요청 — 되감기"
          danger
          onCancel={() => setAsk(false)}
          onConfirm={() => {
            setAsk(false);
            props.onRevise();
          }}
        >
          <p>
            과거에게 준 <strong>{g.name}</strong> 기능이 회수되고, 현장과 유물이 시험 시작 때 지층으로 되돌아갑니다.
          </p>
          <p>승인 논문은 ‘수정 중’이 되며 다시 심사를 받아야 합니다.</p>
        </ConfirmDialog>
      ) : null}
    </Panel>
  );
}
