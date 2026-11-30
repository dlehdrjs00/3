/**
 * 확인 대화 — <dialog> 모달(포커스 가둠·Esc 닫기는 브라우저가 맡는다). [담당: 과거·로비 UI 작업자]
 * showModal 이 없는 환경에서는 window.confirm 으로 대신한다.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

interface Props {
  open: boolean;
  title: string;
  children: ComponentChildren;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

let seq = 0;

export function ConfirmDialog({ open, title, children, confirmLabel, cancelLabel = '취소', onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idRef = useRef(`cd-${++seq}`);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      returnFocus.current = (document.activeElement as HTMLElement | null) ?? null;
      if (typeof d.showModal === 'function') {
        d.showModal();
      } else {
        // 아주 오래된 브라우저: 기본 확인 창
        const ok = window.confirm(`${title}`);
        if (ok) onConfirm();
        else onCancel();
      }
    } else if (!open && d.open) {
      d.close();
      returnFocus.current?.focus?.();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      class="past-dialog"
      aria-labelledby={`${idRef.current}-t`}
      aria-describedby={`${idRef.current}-b`}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h2 class="past-dialog-title" id={`${idRef.current}-t`}>
        {title}
      </h2>
      <div class="past-dialog-body" id={`${idRef.current}-b`}>
        {children}
      </div>
      <div class="past-dialog-actions">
        <button type="button" class="btn btn-primary" onClick={onConfirm} data-testid="confirm-ok">
          {confirmLabel}
        </button>
        <button type="button" class="btn btn-ghost" onClick={onCancel} autoFocus data-testid="confirm-cancel">
          {cancelLabel}
        </button>
      </div>
    </dialog>
  );
}
