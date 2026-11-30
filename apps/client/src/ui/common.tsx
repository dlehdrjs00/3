/** 여러 화면이 함께 쓰는 작은 부품들 */
import type { ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { LineKind, Role } from '@de/devils-edit/client-safe';
import { ROLE_SHAPE, fmtRemaining } from '../lib/format';

/** A ▲ / B ● 모양 배지 (+ 배역 이름) */
export function RoleBadge({ role, name, me, small }: { role: Role; name?: string; me?: boolean; small?: boolean }) {
  return (
    <span class={`role-badge role-${role}${small ? ' small' : ''}`}>
      <span class="shape" aria-hidden="true">
        {ROLE_SHAPE[role]}
      </span>
      <span class="letter">{role}</span>
      {name ? <span class="name">{name}</span> : null}
      {me ? <span class="me-tag">나</span> : null}
    </span>
  );
}

export function SwornTag() {
  return (
    <span class="tag tag-sworn" title="선서 줄: 서버가 순번을 매긴 공식 질문·답">
      <span aria-hidden="true">{'\u{2696}'}</span> 선서
    </span>
  );
}

export function AutoTag() {
  return (
    <span class="tag tag-auto" title="마감까지 제출이 없어 서버가 자동으로 확정한 줄">
      자동
    </span>
  );
}

export interface LineLike {
  seq: number;
  speaker: Role;
  kind: LineKind;
  text: string;
  sworn: boolean;
  auto?: boolean;
}

/** 원문 한 줄: 줄 번호 · 화자(배역 이름 + 모양 배지) · 선서/자동 표시 · 원문 */
export function LineRow({
  line,
  characters,
  myRole,
  extra,
  className,
  id,
  fresh,
  marks,
  role,
}: {
  line: LineLike;
  characters: { A: string; B: string };
  myRole?: Role | 'juror' | null;
  extra?: ComponentChildren;
  className?: string;
  id?: string;
  /** 직전 턴에 올라온 줄 ('방금' 꼬리표) */
  fresh?: boolean;
  /** 줄 머리에 붙는 짧은 표시 (예: 캡처 소속). 화면 낭독기용 설명은 extra에 따로 둔다. */
  marks?: ComponentChildren;
  /** 목록 안에 놓일 때 'listitem' */
  role?: 'listitem';
}) {
  const silence = line.kind === 'silence';
  return (
    <div class={`line line-${line.speaker} kind-${line.kind}${fresh ? ' fresh' : ''}${className ? ` ${className}` : ''}`} data-seq={line.seq} id={id} role={role}>
      <span class="seq">
        <span aria-hidden="true">{line.seq}</span>
        <span class="sr-only">{`${line.seq}번 줄,`}</span>
      </span>
      <div class="line-body">
        <div class="line-meta">
          <RoleBadge role={line.speaker} name={characters[line.speaker]} me={myRole === line.speaker} small />
          {line.sworn ? <SwornTag /> : null}
          {line.kind === 'question' ? <span class="tag tag-kind">질문</span> : null}
          {line.kind === 'answer' ? <span class="tag tag-kind">답</span> : null}
          {line.auto ? <AutoTag /> : null}
          {fresh ? <span class="tag tag-fresh">방금</span> : null}
          {marks}
        </div>
        <div class={`line-text${silence ? ' silence' : ''}`}>
          {line.text}
          {silence ? <span class="sr-only"> (침묵)</span> : null}
        </div>
        {extra}
      </div>
    </div>
  );
}

/** 기본: 폰 세로(좁음)·폰 가로(낮음)에서 하단 고정 */
export const DOCK_FIXED_QUERY = '(max-width: 759px), (max-height: 520px)';

/**
 * 핵심 조작 막대 (제출·봉인·투표 제출).
 * fixedQuery에 맞는 화면(기본: 폰 세로·가로)에서는 화면 아래 고정 막대(.dock-fixed)가 되어 스크롤 없이 누를 수 있고,
 * 그 밖에서는 제자리에 두되 화면 아래에 붙는다(sticky). 화면 키보드가 뜨면 그 위로 올라간다(--kb).
 * 고정되었을 때의 높이를 --dock-h로 알려 본문 아래 여백·토스트 위치·스크롤 여백을 맞춘다.
 * 화면마다 배치가 달라서(예: 배심은 1단이면 투표 막대가 두 장 아래로 밀린다) fixedQuery를 따로 줄 수 있다.
 */
export function Dock({ children, label, className, fixedQuery = DOCK_FIXED_QUERY }: { children: ComponentChildren; label: string; className?: string; fixedQuery?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fixed, setFixed] = useState(() => typeof matchMedia === 'function' && matchMedia(fixedQuery).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(fixedQuery);
    const on = () => setFixed(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [fixedQuery]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const set = () => {
      root.style.setProperty('--dock-h', fixed ? `${Math.ceil(el.getBoundingClientRect().height)}px` : '0px');
    };
    set();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.style.removeProperty('--dock-h');
    };
  }, [fixed]);
  return (
    <div ref={ref} class={`dock${fixed ? ' dock-fixed' : ''}${className ? ` ${className}` : ''}`} role="group" aria-label={label}>
      {children}
    </div>
  );
}

/** 마감 카운트다운 (글자 + 막대). total이 있으면 남은 비율 막대 표시. */
export function Countdown({
  deadline,
  now,
  label,
  total,
  urgentMs = 5000,
  big,
}: {
  deadline: number;
  now: number;
  label: string;
  total?: number;
  urgentMs?: number;
  big?: boolean;
}) {
  const remain = Math.max(0, deadline - now);
  const urgent = remain <= urgentMs && remain > 0;
  const pct = total ? Math.max(0, Math.min(100, (remain / total) * 100)) : null;
  return (
    <div class={`countdown${urgent ? ' urgent' : ''}${big ? ' big' : ''}`}>
      <div class="countdown-row">
        <span class="countdown-label">{label}</span>
        <span class="countdown-value" aria-hidden="true">
          {fmtRemaining(remain)}
        </span>
        <span class="sr-only">{`${label} ${fmtRemaining(remain)} 남음`}</span>
        {urgent ? <span class="tag tag-urgent">곧 마감</span> : null}
      </div>
      {pct !== null ? (
        <div class="bar" aria-hidden="true">
          <div class="bar-fill" style={{ width: `${pct}%` }} />
        </div>
      ) : null}
    </div>
  );
}

/** 연타 토큰 ●●○ + 숫자 */
export function TokenMeter({ left, total, label }: { left: number; total: number; label: string }) {
  const dots = Array.from({ length: total }, (_, i) => (i < left ? '\u{25CF}' : '\u{25CB}')).join('');
  return (
    <div class="meter">
      <span class="meter-label">{label}</span>
      <span class="meter-dots" aria-hidden="true">
        {dots}
      </span>
      <span class="meter-num">
        {left}/{total}
      </span>
    </div>
  );
}

/** 확인 대화상자 (네이티브 <dialog> — Esc로 닫힘, 포커스 가둠) */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = '취소',
  onConfirm,
  onCancel,
  danger,
}: {
  open: boolean;
  title: string;
  children?: ComponentChildren;
  confirmLabel: string;
  /** null이면 취소 버튼 없이 확인 버튼 하나만 */
  cancelLabel?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      const a = document.activeElement;
      returnTo.current = a instanceof HTMLElement && a !== document.body ? a : null;
      try {
        d.showModal();
      } catch {
        d.setAttribute('open', '');
      }
      // 되돌릴 수 없는 위험 동작(기권 등)은 실수로 Enter를 눌러도 실행되지 않게 취소에 첫 포커스
      (danger && cancelRef.current ? cancelRef.current : confirmRef.current)?.focus();
    } else if (!open && d.open) {
      d.close();
      // 닫히면 연 버튼으로 포커스를 돌려준다 (그 버튼이 사라졌거나 비활성이면 각 화면이 알아서 옮긴다)
      const back = returnTo.current;
      returnTo.current = null;
      if (back && back.isConnected && !(back as HTMLButtonElement).disabled) back.focus({ preventScroll: true });
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      class="dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h2 id={titleId} class="dialog-title">
        {title}
      </h2>
      <div class="dialog-body">{children}</div>
      <div class="dialog-actions">
        {cancelLabel !== null ? (
          <button type="button" ref={cancelRef} class="btn" onClick={onCancel}>
            {cancelLabel}
          </button>
        ) : null}
        <button type="button" ref={confirmRef} class={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

export interface RadioOption<T extends string> {
  value: T;
  label: ComponentChildren;
  hint?: string;
  disabled?: boolean;
}

/** 네이티브 라디오 묶음 (화살표 키 이동) — role=radiogroup + 큰 터치 대상 */
export function RadioGroup<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  disabled,
  layout = 'row',
  describedBy,
}: {
  name: string;
  legend: ComponentChildren;
  options: RadioOption<T>[];
  value: T | null;
  onChange: (v: T) => void;
  disabled?: boolean;
  layout?: 'row' | 'column';
  describedBy?: string;
}) {
  const legendId = `${name}-legend`;
  return (
    <div class={`radio-group layout-${layout}`} role="radiogroup" aria-labelledby={legendId} aria-describedby={describedBy} aria-disabled={disabled || undefined}>
      <div class="radio-legend" id={legendId}>
        {legend}
      </div>
      <div class="radio-options">
        {options.map((o) => {
          const id = `${name}-${o.value}`;
          const checked = value === o.value;
          const off = disabled || o.disabled;
          return (
            <label key={o.value} class={`radio-pill${checked ? ' checked' : ''}${off ? ' disabled' : ''}`} for={id}>
              <input
                type="radio"
                id={id}
                name={name}
                value={o.value}
                checked={checked}
                disabled={off}
                onChange={() => onChange(o.value)}
              />
              <span class="radio-mark" aria-hidden="true" />
              <span class="radio-text">
                {o.label}
                {o.hint ? <span class="radio-hint">{o.hint}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

export function Panel({ title, children, className, headingLevel = 2, id }: { title?: ComponentChildren; children: ComponentChildren; className?: string; headingLevel?: 2 | 3; id?: string }) {
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section class={`panel${className ? ` ${className}` : ''}`} aria-labelledby={title && id ? `${id}-h` : undefined}>
      {title ? (
        <H class="panel-title" id={id ? `${id}-h` : undefined}>
          {title}
        </H>
      ) : null}
      {children}
    </section>
  );
}

/** 화면 제목 (단계가 바뀌면 포커스를 받는다) */
export function ScreenTitle({ children, sub }: { children: ComponentChildren; sub?: ComponentChildren }) {
  return (
    <header class="screen-head">
      <h1 id="screen-title" tabIndex={-1}>
        {children}
      </h1>
      {sub ? <p class="screen-sub">{sub}</p> : null}
    </header>
  );
}
