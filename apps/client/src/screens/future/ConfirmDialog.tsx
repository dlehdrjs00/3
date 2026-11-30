/**
 * 확인 대화 상자 — 되돌리기 어려운 명령 전에. Esc·취소로 닫힌다. [담당: 미래·도록 UI 작업자]
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Btn } from './Btn.tsx';

export function ConfirmDialog(props: {
  title: string;
  children: ComponentChildren;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        props.onCancel();
      } else if (e.key === 'Tab' && boxRef.current) {
        // 대화 상자 안에서만 초점 순환
        const items = boxRef.current.querySelectorAll<HTMLElement>('button');
        if (items.length === 0) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, []);
  return (
    <div class="fx-dialog-backdrop" onClick={(e) => e.target === e.currentTarget && props.onCancel()}>
      <div class="fx-dialog" role="alertdialog" aria-modal="true" aria-labelledby="fx-dialog-title" aria-describedby="fx-dialog-body" ref={boxRef}>
        <h2 id="fx-dialog-title" class="fx-dialog-title">
          {props.title}
        </h2>
        <div id="fx-dialog-body" class="fx-dialog-body">
          {props.children}
        </div>
        <div class="fx-actions fx-dialog-actions">
          <button type="button" class="btn btn-ghost" ref={cancelRef} onClick={props.onCancel}>
            {props.cancelLabel ?? '취소'}
          </button>
          <Btn variant={props.danger ? 'danger' : 'primary'} onClick={props.onConfirm}>
            {props.confirmLabel}
          </Btn>
        </div>
      </div>
    </div>
  );
}
