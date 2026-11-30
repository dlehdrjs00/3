/**
 * 미래·도록 화면용 버튼 — 공용 Button(ui/common.tsx)이 disabled·type 속성 타입을 받지 않아
 * 같은 .btn 모양으로 따로 둔다. [담당: 미래·도록 UI 작업자]
 */
import type { JSX } from 'preact';

export type BtnProps = JSX.IntrinsicElements['button'] & { variant?: 'primary' | 'ghost' | 'danger'; small?: boolean };

export function Btn(props: BtnProps) {
  const { variant = 'primary', small, class: cls, type, ...rest } = props;
  const extra = typeof cls === 'string' ? cls : '';
  return <button type={type ?? 'button'} class={`btn btn-${variant}${small ? ' btn-sm' : ''} ${extra}`} {...rest} />;
}
