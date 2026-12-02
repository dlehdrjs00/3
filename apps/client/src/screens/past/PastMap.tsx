/**
 * 과거 지도 — 등잔 점광원이 비추는 칸 그래프(SVG). [담당: 과거·로비 UI 작업자]
 *  - 현재 칸은 호박색 방사형 빛, 멀수록 어둡다. 어둠이 고인 칸은 빛을 먹는 검은 장막.
 *  - 칸 상태는 글자+형상: 어둠 단위 ◼, 받침대 ⊓, 시설 기호, 현재 위치 ⌂ 여기.
 *  - 인접 칸(=move 행동이 있는 칸)은 탭/클릭/Enter/Space 로 이동. 지도 밖 '이동' 목록도 같은 일을 한다.
 */
import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ActionView, PastView } from '@cage/game';
import { LIGHTING_TEXT, darknessGlyph } from './labels.ts';
import { layoutMap, mapHeight, nodeStatus, nodeStatusText, type LaidNode } from './mapLayout.ts';

interface Props {
  view: PastView;
  onMove: (a: ActionView) => void;
  pendingKey: string | null;
}

function moveKey(a: ActionView): string {
  return `move:${String(a.payload.to)}`;
}

/**
 * 지도 폭 측정 (ResizeObserver, 없으면 창 크기).
 * ref 는 SVG 를 담은 래퍼(.pm)가 아니라 그 안의 높이 0 측정 띠(.pm-measure)에 붙인다(W8-S4-RO-LOOP).
 * 래퍼를 관찰하면 잰 폭으로 다시 그린 지도 높이가 같은 프레임에 래퍼 높이를 바꿔 'ResizeObserver loop completed with
 * undelivered notifications.' 오류가 났다. 측정 띠는 폭만 따르므로 되먹임이 없고, 측정 시점(폭이 바뀐 그 프레임)은 예전과 같다.
 */
function useMeasure<T extends HTMLElement>(): [RefObject<T>, number, number] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<{ w: number; vh: number }>({ w: 340, vh: 740 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.clientWidth);
      const vh = typeof window !== 'undefined' ? window.innerHeight : 740;
      setSize((s) => (s.w === w && s.vh === vh ? s : { w: w > 0 ? w : s.w, vh }));
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return [ref, size.w, size.vh];
}

function nodeClass(l: LaidNode, movable: boolean): string {
  const n = l.node;
  const c = ['pm-node', `pm-d${Math.min(l.dist, 3)}`, `pm-lit-${n.lighting}`];
  if (n.here) c.push('is-here');
  if (movable) c.push('is-movable');
  if (n.darkness > 0) c.push('is-dark');
  return c.join(' ');
}

export function PastMap({ view, onMove, pendingKey }: Props) {
  const [measureRef, width, vh] = useMeasure<HTMLDivElement>();
  const { nodes, edges, position } = view.map;
  const height = mapHeight(width, vh);
  const layout = useMemo(() => layoutMap(nodes, edges, position, width, height), [nodes, edges, position, width, height]);
  const moves = useMemo(() => {
    const m: Record<string, ActionView> = {};
    for (const a of view.actions) if (a.type === 'move' && typeof a.payload.to === 'string') m[a.payload.to] = a;
    return m;
  }, [view.actions]);
  const here = layout.byId[position];
  const glowR = Math.max(layout.width, layout.height) * 0.62;
  const title = `${view.common.chapter.place} 지도 — 지금 위치 ${here?.node.name ?? ''}. 점선 고리 칸을 누르면 이동한다.`;

  // 위치가 바뀌면 화면 읽기 프로그램에 알린다
  const [announce, setAnnounce] = useState('');
  const prevPos = useRef(position);
  useEffect(() => {
    if (prevPos.current !== position && here) setAnnounce(`${here.node.name}에 섰다. ${nodeStatusText(here.node)}`);
    prevPos.current = position;
  }, [position, here]);

  const activate = (id: string) => {
    const a = moves[id];
    if (a && a.enabled) onMove(a);
  };

  return (
    <div class="pm">
      <div class="pm-measure" ref={measureRef} aria-hidden="true" />
      <svg
        class="pm-svg"
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        width={layout.width}
        height={layout.height}
        role="group"
        aria-label={title}
        data-testid="past-map"
      >
        <defs>
          <radialGradient id="pm-lamp">
            <stop offset="0%" stop-color="#ffcf7a" stop-opacity="0.62" />
            <stop offset="18%" stop-color="#ffb547" stop-opacity="0.4" />
            <stop offset="45%" stop-color="#d9822b" stop-opacity="0.16" />
            <stop offset="100%" stop-color="#d9822b" stop-opacity="0" />
          </radialGradient>
          <radialGradient id="pm-sun">
            <stop offset="0%" stop-color="#fff3c4" stop-opacity="0.42" />
            <stop offset="100%" stop-color="#fff3c4" stop-opacity="0" />
          </radialGradient>
          <radialGradient id="pm-veil">
            <stop offset="0%" stop-color="#000" stop-opacity="0.92" />
            <stop offset="60%" stop-color="#000" stop-opacity="0.7" />
            <stop offset="100%" stop-color="#000" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect class="pm-bg" x="0" y="0" width={layout.width} height={layout.height} rx="12" />
        {here ? (
          <g class="pm-lamp" style={{ transform: `translate(${here.px}px, ${here.py}px)` }} aria-hidden="true">
            <circle r={glowR} fill="url(#pm-lamp)" />
          </g>
        ) : null}
        <g aria-hidden="true">
          {layout.nodes
            .filter((l) => l.node.lighting === 'sun')
            .map((l) => (
              <circle key={`sun-${l.id}`} cx={l.px} cy={l.py} r={l.r * 2.8} fill="url(#pm-sun)" />
            ))}
        </g>
        <g class="pm-edges" aria-hidden="true">
          {edges.map(([a, b]) => {
            const la = layout.byId[a];
            const lb = layout.byId[b];
            if (!la || !lb) return null;
            const path = (a === position && moves[b]) || (b === position && moves[a]);
            return (
              <line
                key={`${a}|${b}`}
                class={`pm-edge${path ? ' is-path' : ''}`}
                x1={la.px}
                y1={la.py}
                x2={lb.px}
                y2={lb.py}
              />
            );
          })}
        </g>
        <g aria-hidden="true">
          {layout.nodes
            .filter((l) => l.node.darkness > 0)
            .map((l) => (
              <circle key={`veil-${l.id}`} cx={l.px} cy={l.py} r={l.r * (2 + Math.min(2, l.node.darkness) * 0.5)} fill="url(#pm-veil)" />
            ))}
        </g>
        {layout.nodes.map((l) => {
          const a = moves[l.id];
          const movable = !!a && a.enabled && !l.node.here;
          const n = l.node;
          const lt = l.label;
          const nameY = lt.top - l.py + layout.nameSize * 1.02;
          const statusY = nameY + layout.statusSize * 1.3;
          const lx = lt.cx - l.px;
          const busy = a ? pendingKey === moveKey(a) : false;
          const aria = n.here
            ? `지금 위치: ${n.name}. ${LIGHTING_TEXT[n.lighting].text}. ${nodeStatusText(n)}`
            : movable
              ? `${a!.label}. ${LIGHTING_TEXT[n.lighting].text}${nodeStatusText(n) ? `. ${nodeStatusText(n)}` : ''}`
              : `${n.name} — 멀리 있는 칸. ${nodeStatusText(n)}`;
          return (
            <g
              key={l.id}
              class={nodeClass(l, movable)}
              transform={`translate(${l.px.toFixed(1)} ${l.py.toFixed(1)})`}
              role={movable ? 'button' : 'img'}
              // SVG 는 속성 이름이 대소문자를 가린다 — 반드시 소문자 tabindex
              tabindex={movable ? 0 : n.here ? -1 : undefined}
              aria-label={aria}
              aria-busy={busy || undefined}
              data-node={l.id}
              data-testid={`past-node-${l.id}`}
              onClick={movable ? () => activate(l.id) : undefined}
              onKeyDown={
                movable
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                        e.preventDefault();
                        activate(l.id);
                      }
                    }
                  : undefined
              }
            >
              <title>{aria}</title>
              {movable ? <circle class="pm-hit" r={Math.max(24, l.r + 8)} /> : null}
              <circle class="pm-focus" r={l.r + 6} />
              {n.here ? <circle class="pm-halo" r={l.r + 9} /> : null}
              <circle class="pm-disc" r={l.r} />
              {movable ? <circle class="pm-ring" r={l.r + 4} /> : null}
              {l.glyph ? (
                <text class="pm-glyph" y="0" dy="0.36em" text-anchor="middle" style={{ fontSize: `${Math.round(l.r * 1.05)}px` }}>
                  {l.glyph}
                </text>
              ) : null}
              <text class="pm-name" x={lx} y={nameY} text-anchor="middle" style={{ fontSize: `${layout.nameSize}px` }}>
                {n.name}
              </text>
              {l.status ? (
                <text class="pm-status" x={lx} y={statusY} text-anchor="middle" style={{ fontSize: `${layout.statusSize}px` }}>
                  {l.status}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <p class="pm-legend">
        <span>
          <b aria-hidden="true">⌂</b> 여기
        </span>
        <span>
          <b aria-hidden="true">◼</b> 어둠 1단위
        </span>
        <span>
          <b aria-hidden="true">⊓</b> 받침대
        </span>
        <span>
          <b aria-hidden="true" class="pm-legend-ring">◌</b> 점선 고리 = 갈 수 있는 칸
        </span>
      </p>
      <div class="sr-only" role="status" aria-live="polite">
        {announce}
      </div>
    </div>
  );
}

/** 지도 밖 이동 목록(접근성·한 손 조작용) */
export function MoveList({ view, onMove, pendingKey }: Props) {
  const moves = view.actions.filter((a) => a.type === 'move');
  if (moves.length === 0) return null;
  const byId = Object.fromEntries(view.map.nodes.map((n) => [n.id, n]));
  return (
    <nav class="pm-moves" aria-label="이동">
      <h3 class="past-subtitle">
        <span aria-hidden="true">→</span> 이동
      </h3>
      <ul class="pm-move-list">
        {moves.map((a) => {
          const to = String(a.payload.to);
          const n = byId[to];
          const st = n ? nodeStatus({ ...n, here: false }) : '';
          const busy = pendingKey === moveKey(a);
          return (
            <li key={to}>
              <button
                type="button"
                class="btn btn-ghost pm-move"
                aria-disabled={!a.enabled || undefined}
                aria-busy={busy || undefined}
                data-testid={`past-move-${to}`}
                onClick={() => a.enabled && onMove(a)}
              >
                <span class="pm-move-label">
                  <span aria-hidden="true">→ </span>
                  {a.label}
                </span>
                {n ? (
                  <span class="pm-move-meta">
                    <span aria-hidden="true">{LIGHTING_TEXT[n.lighting].symbol}</span> {LIGHTING_TEXT[n.lighting].text}
                    {st ? <span aria-hidden="true"> · {st}</span> : null}
                  </span>
                ) : null}
              </button>
              {!a.enabled && a.reason ? <p class="pa-reason">✕ {a.reason}</p> : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** 모든 칸 살펴보기(멀리 있는 칸의 시설·어둠도 글자로) */
export function NodeAtlas({ view }: { view: PastView }) {
  return (
    <details class="pm-atlas">
      <summary>
        <span aria-hidden="true">☰</span> 모든 칸 살펴보기 ({view.map.nodes.length})
      </summary>
      <ul class="pm-atlas-list">
        {view.map.nodes.map((n) => (
          <li key={n.id} class={n.here ? 'is-here' : undefined}>
            <p class="pm-atlas-name">
              <b>{n.name}</b>
              {n.here ? <span class="pm-atlas-tag"> ⌂ 여기</span> : n.adjacent ? <span class="pm-atlas-tag"> → 인접</span> : null}
            </p>
            <p class="pm-atlas-meta">
              <span aria-hidden="true">{LIGHTING_TEXT[n.lighting].symbol}</span> {LIGHTING_TEXT[n.lighting].text}
              {n.darkness > 0 ? ` · ${darknessGlyph(n.darkness)} 어둠 ${n.darkness}단위` : ''}
              {n.stand ? ` · ⊓ ${n.stand.name}` : ''}
            </p>
            {n.features.length ? (
              <ul class="pm-atlas-feats">
                {n.features.map((f) => (
                  <li key={f.tag}>
                    <span aria-hidden="true">{f.symbol ?? '·'}</span> {f.label}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
