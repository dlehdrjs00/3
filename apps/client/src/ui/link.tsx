/** 답 줄 → 질문 줄 연결 곡선 (줄 목록 왼쪽 여백에 SVG로 그린다) */
import type { RefObject } from 'preact';
import { useId, useLayoutEffect, useState } from 'preact/hooks';

interface Geom {
  y1: number;
  y2: number;
  h: number;
}

export function LinkCurve({
  containerRef,
  from,
  to,
  deps = [],
}: {
  containerRef: RefObject<HTMLElement | null>;
  /** 답 줄 seq */
  from: number | null;
  /** 질문 줄 seq */
  to: number | null;
  deps?: unknown[];
}) {
  const [g, setG] = useState<Geom | null>(null);
  const markerId = `arrow-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;

  useLayoutEffect(() => {
    const c = containerRef.current;
    if (!c || from == null || to == null) {
      setG(null);
      return;
    }
    const measure = () => {
      const a = c.querySelector<HTMLElement>(`[data-seq="${from}"]`);
      const b = c.querySelector<HTMLElement>(`[data-seq="${to}"]`);
      if (!a || !b) {
        setG(null);
        return;
      }
      const cr = c.getBoundingClientRect();
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      const mid = (r: DOMRect) => Math.min(r.height / 2, 24);
      setG({ y1: ar.top - cr.top + mid(ar), y2: br.top - cr.top + mid(br), h: Math.max(c.scrollHeight, c.clientHeight) });
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(c);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [containerRef, from, to, ...deps]);

  if (!g) return null;
  const x = 26;
  const bend = 4;
  const d = `M ${x} ${g.y1} C ${bend} ${g.y1}, ${bend} ${g.y2}, ${x} ${g.y2}`;
  return (
    <svg class="link-svg" width="32" height={g.h} viewBox={`0 0 32 ${g.h}`} aria-hidden="true" focusable="false">
      <defs>
        <marker id={markerId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" class="link-arrow" />
        </marker>
      </defs>
      <circle cx={x} cy={g.y1} r="3.5" class="link-dot" />
      <path d={d} class="link-path" marker-end={`url(#${markerId})`} />
    </svg>
  );
}
