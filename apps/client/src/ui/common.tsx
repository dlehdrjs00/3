/**
 * 공용 UI 조각 (팀장 고정 — 화면 작업자는 수정하지 말고 자기 폴더에 새 컴포넌트를 만든다).
 * 상태는 색만으로 구별하지 않는다: 항상 기호(형상) + 글자를 함께 쓴다.
 */
import type { ComponentChildren, JSX } from 'preact';

export type Tone = 'info' | 'good' | 'warn' | 'bad' | 'muted';

const TONE_SYMBOL: Record<Tone, string> = {
  info: '◆',
  good: '✓',
  warn: '△',
  bad: '✕',
  muted: '·',
};

/** 상태 배지: 기호 + 글자 (색은 보조) */
export function Badge(props: { tone: Tone; children: ComponentChildren; symbol?: string; title?: string }) {
  return (
    <span class={`badge tone-${props.tone}`} title={props.title}>
      <span class="badge-sym" aria-hidden="true">
        {props.symbol ?? TONE_SYMBOL[props.tone]}
      </span>
      <span class="badge-text">{props.children}</span>
    </span>
  );
}

export type ButtonProps = JSX.IntrinsicElements['button'] & { variant?: 'primary' | 'ghost' | 'danger'; small?: boolean };

/** 기본 type="button" — rest 의 type(예: submit)이 덮어쓴다. disabled·aria-* 모두 통과. */
export function Button(props: ButtonProps) {
  const { variant = 'primary', small, class: cls, className, ...rest } = props;
  const extra = [cls, className].filter((x) => typeof x === 'string' && x).join(' ');
  return <button type="button" {...rest} class={`btn btn-${variant}${small ? ' btn-sm' : ''}${extra ? ` ${extra}` : ''}`} />;
}

export function Panel(props: { title?: ComponentChildren; children: ComponentChildren; class?: string; id?: string; headingLevel?: 2 | 3 }) {
  const H = (props.headingLevel === 3 ? 'h3' : 'h2') as 'h2';
  return (
    <section class={`panel ${props.class ?? ''}`} id={props.id} aria-label={typeof props.title === 'string' ? props.title : undefined}>
      {props.title ? <H class="panel-title">{props.title}</H> : null}
      {props.children}
    </section>
  );
}

/** 스크린리더 알림 영역 */
export function LiveRegion(props: { text: string }) {
  return (
    <div class="sr-only" role="status" aria-live="polite">
      {props.text}
    </div>
  );
}
