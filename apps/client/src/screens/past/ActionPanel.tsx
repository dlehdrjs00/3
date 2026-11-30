/**
 * 행동 패널 — view.actions 를 묶음(trace/stand/function/debt/trial/gate/advance)별로 그린다. [담당: 과거·로비 UI 작업자]
 *  - enabled=false 는 aria-disabled(초점은 받되 눌러도 안 보냄) + 이유 문장.
 *  - useFunction 은 동작(op)별로 모으고 grant.ops 의 힌트를 옆에 붙인다.
 *  - pressGate 는 '관문 통과', resetTrial 은 확인 대화 뒤 전송.
 */
import { useState } from 'preact/hooks';
import type { ActionView, PastView } from '@cage/game';
import { Panel } from '../../ui/common.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { commonReason, groupActions, splitByOp } from './actionGroups.ts';
import { LIGHTING_TEXT } from './labels.ts';
import { actionKey } from './useSender.ts';

interface Props {
  view: PastView;
  run: (a: ActionView) => void;
  pending: string | null;
}

function ActionButton(props: {
  action: ActionView;
  index: number;
  text: string;
  pending: string | null;
  onRun: (a: ActionView) => void;
  variant?: 'primary' | 'ghost' | 'danger';
  /** 묶음 공통 이유를 따로 보여 줄 때 그 문단 id */
  sharedReasonId?: string;
}) {
  const { action: a, index, text, pending, onRun, variant = 'primary', sharedReasonId } = props;
  const hideReason = !!sharedReasonId;
  const rid = `pa-reason-${index}`;
  const busy = pending === actionKey(a);
  const showReason = !a.enabled && !!a.reason && !hideReason;
  return (
    <li class={`pa-item${a.enabled ? '' : ' is-off'}`}>
      <button
        type="button"
        class={`btn btn-${a.enabled ? variant : 'ghost'} pa-btn`}
        aria-disabled={!a.enabled || undefined}
        aria-describedby={showReason ? rid : !a.enabled ? sharedReasonId : undefined}
        aria-label={a.label}
        aria-busy={busy || undefined}
        data-testid={`past-action-${a.type}`}
        data-payload={JSON.stringify(a.payload)}
        onClick={() => {
          if (a.enabled) onRun(a);
        }}
      >
        <span class="pa-btn-state" aria-hidden="true">
          {busy ? '◌' : a.enabled ? '▸' : '✕'}
        </span>
        <span class="pa-btn-body">
          <span class="pa-btn-text">{text}</span>
          {showReason ? (
            <span class="pa-btn-reason" id={rid}>
              {a.reason}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

export function ActionPanel({ view, run, pending }: Props) {
  const groups = groupActions(view.actions, view.common.chapter.phase);
  const [confirmReset, setConfirmReset] = useState<ActionView | null>(null);
  const here = view.map.nodes.find((n) => n.here);

  const onRun = (a: ActionView) => {
    if (a.type === 'resetTrial') {
      setConfirmReset(a);
      return;
    }
    run(a);
  };

  return (
    <Panel title="행동" class="past-actions" id="past-actions">
      {groups.length === 0 ? (
        <p class="past-muted">
          {view.common.chapter.phase === 'gate'
            ? '관문이 열렸다 — 위의 ‘다음 장으로’를 누르면 다음 지층이 열린다.'
            : view.common.chapter.phase === 'ended'
              ? '모든 지층이 고착되었다.'
              : '지금 할 수 있는 행동이 없다.'}
        </p>
      ) : null}
      {groups.map((g) => {
        const shared = commonReason(g.items);
        return (
          <div key={g.group} class={`pa-group pa-group-${g.group}`} role="group" aria-labelledby={`pa-g-${g.group}`}>
            <h3 class="pa-group-title" id={`pa-g-${g.group}`}>
              <span class="pa-group-sym" aria-hidden="true">
                {g.symbol}
              </span>{' '}
              {g.title}
            </h3>
            {g.note ? <p class="pa-note">{g.note}</p> : null}
            {g.group === 'debt' && here ? (
              <p class="pa-note">
                지금 선 칸: {here.name} — <span aria-hidden="true">{LIGHTING_TEXT[here.lighting].symbol}</span> {LIGHTING_TEXT[here.lighting].text}. 어디서
                푸느냐에 따라 다른 기록이 남는다.
              </p>
            ) : null}
            {g.group === 'function' ? (
              splitByOp(g.items, view.grant, here?.name).map((sec) => {
                const secShared = commonReason(sec.items);
                return (
                  <div key={sec.op} class="pa-op">
                    <p class="pa-op-title">
                      <span class="sym" aria-hidden="true">{view.grant?.icon ?? '◈'}</span> <b>{sec.label}</b>
                    </p>
                    {sec.hint ? (
                      <p class="pa-hint">
                        <span class="pa-hint-tag">동작 힌트</span> {sec.hint}
                      </p>
                    ) : null}
                    <ul class={`pa-list${sec.targeted ? ' pa-list-targets' : ''}`}>
                      {sec.items.map((it) => (
                        <ActionButton
                          key={it.index}
                          action={it.action}
                          index={it.index}
                          text={it.short}
                          pending={pending}
                          onRun={onRun}
                          sharedReasonId={secShared ? `pa-sr-${g.group}-${sec.op}` : undefined}
                        />
                      ))}
                    </ul>
                    {secShared ? (
                      <p class="pa-reason" id={`pa-sr-${g.group}-${sec.op}`}>
                        <span aria-hidden="true">✕ </span>
                        {secShared}
                      </p>
                    ) : null}
                  </div>
                );
              })
            ) : (
              <>
                <ul class={`pa-list${g.group === 'gate' && g.items.length > 1 ? ' pa-list-choices' : ''}`}>
                  {g.items.map((it) => (
                    <ActionButton
                      key={it.index}
                      action={it.action}
                      index={it.index}
                      text={
                        it.action.type === 'pressGate'
                          ? g.items.length > 1
                            ? it.action.label
                            : `관문 통과 — ${it.action.label}`
                          : it.action.type === 'advance'
                            ? '다음 장으로'
                            : it.action.label
                      }
                      pending={pending}
                      onRun={onRun}
                      variant={it.action.type === 'resetTrial' ? 'ghost' : 'primary'}
                      sharedReasonId={shared ? `pa-sr-${g.group}` : undefined}
                    />
                  ))}
                </ul>
                {shared ? (
                  <p class="pa-reason" id={`pa-sr-${g.group}`}>
                    <span aria-hidden="true">✕ </span>
                    {shared}
                  </p>
                ) : null}
              </>
            )}
            {g.group === 'trial' && view.trial.resets > 0 ? <p class="pa-note">지금까지 되감기 {view.trial.resets}회.</p> : null}
          </div>
        );
      })}
      <ConfirmDialog
        open={!!confirmReset}
        title="시험을 되감을까?"
        confirmLabel="↺ 되감기"
        onCancel={() => setConfirmReset(null)}
        onConfirm={() => {
          const a = confirmReset;
          setConfirmReset(null);
          if (a) run(a);
        }}
      >
        <p>
          <b>시험 시작 스냅숏으로 되돌립니다.</b>
        </p>
        <p>위치·자원·담긴 것·드러난 정보·흔적이 모두 시험을 시작할 때로 돌아가고, 기능 충전은 다시 가득 찬다.</p>
        <p>빚과 보상은 관문을 통과할 때만 확정되므로 되감아도 쌓이지 않는다.</p>
      </ConfirmDialog>
    </Panel>
  );
}
