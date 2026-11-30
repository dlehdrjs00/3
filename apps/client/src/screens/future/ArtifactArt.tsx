/**
 * 유물 단순 SVG 일러스트 + 돋보기 렌즈. [담당: 미래·도록 UI 작업자]
 * 그림은 장식(aria-hidden)이고, 실제 조작은 옆의 부위 버튼이 맡는다(키보드·스크린리더).
 * 부위 표지는 모양+글자로 상태를 구별한다: ? 미조사 / ✓ 조사함 / △ 먼지가 흐트러짐.
 */
import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { ArtifactId, FuturePartView } from '@cage/game';

export const VIEW_W = 240;
export const VIEW_H = 180;
const LENS_R = 34;
const LENS_ZOOM = 2.2;

interface Pt {
  x: number;
  y: number;
}

/** 면 그림 위의 부위 위치(viewBox 좌표) */
export const HOTSPOTS: Record<ArtifactId, Record<string, Pt>> = {
  cage: {
    latch: { x: 178, y: 104 },
    outer: { x: 90, y: 92 },
    inner: { x: 120, y: 96 },
    ring: { x: 120, y: 70 },
    base: { x: 120, y: 96 },
    site: { x: 120, y: 120 },
  },
  plate: {
    face: { x: 106, y: 94 },
    rim: { x: 166, y: 134 },
    inner: { x: 120, y: 100 },
    loop: { x: 120, y: 70 },
    site: { x: 120, y: 120 },
  },
  bowl: {
    handle: { x: 30, y: 98 },
    side: { x: 164, y: 104 },
    inner: { x: 120, y: 94 },
    base: { x: 120, y: 96 },
    site: { x: 120, y: 120 },
  },
  brick: {
    top: { x: 182, y: 116 },
    east: { x: 182, y: 116 },
    north: { x: 182, y: 116 },
    west: { x: 182, y: 116 },
    site: { x: 120, y: 120 },
  },
};

export function hotspotOf(artifactId: ArtifactId, partId: string): Pt {
  return HOTSPOTS[artifactId]?.[partId] ?? { x: VIEW_W / 2, y: VIEW_H / 2 };
}

/** 돔 모양 새장 살의 윗끝 y */
function domeTop(x: number): number {
  const t = (x - 120) / 50;
  return 80 - 46 * Math.sqrt(Math.max(0, 1 - t * t));
}

function CageFront() {
  const bars = [76, 90, 105, 120, 135, 150, 164];
  return (
    <g>
      <ellipse cx="120" cy="156" rx="72" ry="7" class="a-shadow" />
      <path d="M70 138 V80 Q70 34 120 34 Q170 34 170 80 V138 Z" class="a-cagefill" />
      {bars.map((x) => (
        <line key={x} x1={x} y1="138" x2={x} y2={domeTop(x)} class="a-bar" />
      ))}
      <ellipse cx="120" cy="104" rx="50" ry="5" class="a-hoop" />
      <ellipse cx="120" cy="80" rx="50" ry="4" class="a-hoop" />
      <path d="M70 138 V80 Q70 34 120 34 Q170 34 170 80 V138" class="a-outline" />
      <line x1="120" y1="34" x2="120" y2="30" class="a-bar" />
      <circle cx="120" cy="22" r="8" class="a-ring" />
      <rect x="164" y="97" width="18" height="14" rx="2" class="a-latch" />
      <line x1="156" y1="104" x2="188" y2="104" class="a-bolt" />
      <rect x="56" y="136" width="128" height="14" rx="3" class="a-wood" />
    </g>
  );
}

function CageInside() {
  const spokes = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6);
  return (
    <g>
      <circle cx="120" cy="96" r="64" class="a-wood" />
      <circle cx="120" cy="96" r="58" class="a-floor" />
      {spokes.map((a, i) => (
        <line key={i} x1={120 + Math.cos(a) * 12} y1={96 + Math.sin(a) * 12} x2={120 + Math.cos(a) * 64} y2={96 + Math.sin(a) * 64} class="a-bar" />
      ))}
      <circle cx="120" cy="96" r="40" class="a-hoop" />
      <circle cx="120" cy="96" r="12" class="a-ring-thin" />
    </g>
  );
}

function CageTop() {
  return (
    <g>
      <path d="M30 168 Q120 30 210 168 Z" class="a-cagefill" />
      {[60, 90, 120, 150, 180].map((x) => (
        <line key={x} x1={x} y1="168" x2={120 + (x - 120) * 0.25} y2="96" class="a-bar" />
      ))}
      <path d="M30 168 Q120 30 210 168" class="a-outline" />
      <rect x="112" y="92" width="16" height="10" rx="2" class="a-latch" />
      <circle cx="120" cy="68" r="27" class="a-ring-big" />
    </g>
  );
}

function CageBottom() {
  return (
    <g>
      <rect x="34" y="50" width="172" height="92" rx="8" class="a-wood" />
      {[66, 82, 98, 114, 128].map((y, i) => (
        <path key={y} d={`M42 ${y} Q${90 + i * 6} ${y - 8} 120 ${y} T198 ${y + 2}`} class="a-grain" />
      ))}
      {[
        [46, 60],
        [194, 60],
        [46, 132],
        [194, 132],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="3" class="a-nail" />
      ))}
    </g>
  );
}

function PlateFront() {
  return (
    <g>
      <circle cx="120" cy="24" r="10" class="a-ring" />
      <rect x="113" y="32" width="14" height="12" rx="2" class="a-bronze" />
      <circle cx="120" cy="102" r="60" class="a-bronze" />
      <circle cx="120" cy="102" r="60" class="a-rim" />
      <circle cx="120" cy="102" r="50" class="a-hoop" />
      <path d="M86 78 Q100 66 118 64" class="a-shine" />
    </g>
  );
}

function PlateBack() {
  return (
    <g>
      <circle cx="120" cy="100" r="62" class="a-bronze-dark" />
      <circle cx="120" cy="100" r="62" class="a-rim" />
      <circle cx="120" cy="100" r="42" class="a-dash" />
      <circle cx="120" cy="100" r="22" class="a-dash" />
      <circle cx="120" cy="100" r="3" class="a-nail" />
    </g>
  );
}

function PlateTop() {
  return (
    <g>
      <rect x="36" y="104" width="168" height="34" rx="5" class="a-bronze" />
      <line x1="40" y1="112" x2="200" y2="112" class="a-shine" />
      <rect x="108" y="92" width="24" height="16" rx="3" class="a-bronze-dark" />
      <circle cx="120" cy="66" r="28" class="a-ring-big" />
      <path d="M100 52 Q120 40 140 52" class="a-wear" />
    </g>
  );
}

function BowlFront() {
  const holes: JSX.Element[] = [];
  for (const x of [146, 157, 168, 179]) {
    for (const y of [86, 97, 108, 119]) {
      if (x === 179 && y === 119) continue;
      holes.push(<circle key={`${x}-${y}`} cx={x} cy={y} r="2.6" class="a-hole" />);
    }
  }
  return (
    <g>
      <ellipse cx="120" cy="158" rx="66" ry="6" class="a-shadow" />
      <path d="M48 82 C10 82 10 122 54 120" class="a-handle" />
      <path d="M44 70 Q50 152 120 152 Q190 152 196 70 Z" class="a-clay" />
      <ellipse cx="120" cy="70" rx="76" ry="12" class="a-clay-light" />
      <ellipse cx="120" cy="70" rx="64" ry="8" class="a-clay-dark" />
      {holes}
      <path d="M70 96 Q74 130 104 140" class="a-shine" />
    </g>
  );
}

function BowlInside() {
  const dots = Array.from({ length: 9 }, (_, i) => -0.9 + i * 0.22);
  return (
    <g>
      <circle cx="120" cy="94" r="66" class="a-clay-light" />
      <circle cx="120" cy="94" r="52" class="a-clay-dark" />
      <circle cx="120" cy="94" r="34" class="a-dash" />
      {dots.map((a, i) => (
        <circle key={i} cx={120 + Math.cos(a) * 46} cy={94 + Math.sin(a) * 46} r="2.4" class="a-hole" />
      ))}
    </g>
  );
}

function BowlBottom() {
  return (
    <g>
      <circle cx="120" cy="96" r="60" class="a-clay" />
      <circle cx="120" cy="96" r="30" class="a-footring" />
      <path d="M70 60 q4 10 0 18 M168 64 q4 12 0 20 M150 140 q3 8 0 14" class="a-glaze" />
    </g>
  );
}

function BrickFace(props: { tag?: string }) {
  return (
    <g>
      <rect x="34" y="56" width="172" height="76" rx="4" class="a-brick" />
      <line x1="34" y1="94" x2="206" y2="94" class="a-mortar" />
      <line x1="92" y1="56" x2="92" y2="94" class="a-mortar" />
      <line x1="150" y1="94" x2="150" y2="132" class="a-mortar" />
      {[
        [56, 74],
        [130, 70],
        [178, 112],
        [70, 118],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" class="a-pit" />
      ))}
      {props.tag ? (
        <text x="194" y="50" class="a-tag" text-anchor="end">
          {props.tag}
        </text>
      ) : null}
    </g>
  );
}

function SiteStrata(props: { artifactId: ArtifactId }) {
  return (
    <g>
      <rect x="0" y="30" width="240" height="26" class="a-soil1" />
      <rect x="0" y="56" width="240" height="36" class="a-soil2" />
      <rect x="0" y="92" width="240" height="52" class="a-soil3" />
      <rect x="0" y="144" width="240" height="36" class="a-soil4" />
      {[40, 80, 160, 200].map((x) => (
        <line key={x} x1={x} y1="30" x2={x} y2="180" class="a-grid" />
      ))}
      {[
        [28, 70],
        [196, 64],
        [60, 160],
        [214, 156],
        [178, 104],
      ].map(([x, y]) => (
        <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="5" ry="3" class="a-pebble" />
      ))}
      <g transform="translate(120 118) scale(0.34) translate(-120 -96)">
        <FaceArt artifactId={props.artifactId} faceId="__front" />
      </g>
      <rect x="84" y="88" width="72" height="58" class="a-dig" />
    </g>
  );
}

/** 유물·면 → 그림 */
export function FaceArt(props: { artifactId: ArtifactId; faceId: string }) {
  const { artifactId: a, faceId: f } = props;
  if (f === 'site') return <SiteStrata artifactId={a} />;
  if (a === 'cage') {
    if (f === 'inside') return <CageInside />;
    if (f === 'top') return <CageTop />;
    if (f === 'bottom') return <CageBottom />;
    return <CageFront />;
  }
  if (a === 'plate') {
    if (f === 'back') return <PlateBack />;
    if (f === 'top') return <PlateTop />;
    return <PlateFront />;
  }
  if (a === 'bowl') {
    if (f === 'inside') return <BowlInside />;
    if (f === 'bottom') return <BowlBottom />;
    return <BowlFront />;
  }
  // 벽돌
  const tag = f === 'east' ? '동' : f === 'north' ? '북' : f === 'west' ? '서' : f === 'top' ? '위' : '';
  return <BrickFace tag={tag} />;
}

/** 조사해서 알게 된 흔적만 그림 위에 얹는다(미조사 흔적은 그리지 않는다) */
export interface TraceMark {
  key: string;
  label: string;
}

function arrowDir(label: string): number {
  if (label.includes('동쪽')) return 0;
  if (label.includes('북쪽')) return -90;
  if (label.includes('서쪽')) return 180;
  return -45;
}

export function TraceMarks(props: { artifactId: ArtifactId; faceId: string; marks: TraceMark[] }) {
  const { artifactId: a, faceId: f } = props;
  const has = (k: string) => props.marks.find((m) => m.key === k);
  const out: JSX.Element[] = [];
  if (a === 'cage') {
    if (has('soot@inner') && f === 'inside') {
      out.push(<ellipse key="si1" cx="112" cy="100" rx="34" ry="22" class="t-soot" />, <ellipse key="si2" cx="132" cy="86" rx="18" ry="12" class="t-soot" />);
    }
    if (has('soot@inner') && f === 'front') out.push(<ellipse key="sif" cx="120" cy="128" rx="40" ry="7" class="t-soot" />);
    if (has('soot@outer') && f === 'front') {
      out.push(<path key="so" d="M74 128 L78 92 M88 132 L92 84 M102 130 L104 96" class="t-soot-line" />);
    }
    if (has('dark_residue@inner') && f === 'inside') out.push(<ellipse key="dr" cx="138" cy="108" rx="16" ry="10" class="t-residue" />);
    if (has('ember_scorch@inner') && f === 'inside') {
      out.push(<path key="es" d="M92 82 q10 -14 22 -2 q-8 2 -10 10 q-6 -4 -12 -8 z" class="t-ember" />);
    }
  } else if (a === 'plate') {
    if (has('rim_strike@rim') && f === 'front') {
      for (const deg of [20, 60, 140, 210, 300]) {
        const r = (deg * Math.PI) / 180;
        out.push(<circle key={`rs${deg}`} cx={120 + Math.cos(r) * 60} cy={102 + Math.sin(r) * 60} r="4" class="t-dent" />);
      }
    }
    if (has('vibration@rim') && f === 'front') out.push(<circle key="vb" cx="120" cy="102" r="68" class="t-wave" />);
    if (has('polish@inner') && f === 'back') out.push(<ellipse key="po" cx="104" cy="84" rx="30" ry="14" class="t-polish" />);
    if (has('light_mark@inner') && f === 'back') out.push(<circle key="lm" cx="120" cy="100" r="16" class="t-light" />);
  } else if (a === 'bowl') {
    if (has('scale@inner') && f === 'inside') out.push(<circle key="sc" cx="120" cy="94" r="44" class="t-scale" />);
    if (has('silt@inner') && f === 'inside') {
      for (let i = 0; i < 9; i++) {
        const r = -0.9 + i * 0.22;
        out.push(<circle key={`sl${i}`} cx={120 + Math.cos(r) * 40} cy={94 + Math.sin(r) * 40} r="3.4" class="t-silt" />);
      }
    }
  } else if (a === 'brick') {
    const arrow = has('burn_arrow@top');
    if (arrow && f === 'top') {
      out.push(
        <g key="ba" transform={`translate(120 94) rotate(${arrowDir(arrow.label)})`}>
          <path d="M-40 0 H22 M8 -14 L28 0 L8 14" class="t-burn" />
        </g>,
      );
    }
  }
  return <g class="t-marks">{out}</g>;
}

export function partSymbol(p: FuturePartView): string {
  if (p.changed) return '△';
  if (p.investigated) return '✓';
  return '?';
}

export function partStatusText(p: FuturePartView): string {
  if (p.changed) return '먼지가 흐트러짐 — 다시 조사';
  if (p.investigated) return '조사함';
  return '미조사';
}

/**
 * 면 그림 + 부위 표지 + 돋보기 렌즈.
 * focusPart 가 있으면 렌즈가 그 부위로, 없으면 포인터를 따라간다.
 */
export function ArtifactStage(props: {
  artifactId: ArtifactId;
  faceId: string;
  parts: FuturePartView[];
  focusPart: string | null;
  onPick: (partId: string) => void;
  disabled?: boolean;
  marks?: TraceMark[];
}) {
  const marks = props.marks ?? [];
  const svgRef = useRef<SVGSVGElement>(null);
  const [pointer, setPointer] = useState<Pt | null>(null);
  const lensId = `lens-${props.artifactId}-${props.faceId}`;
  const focus = props.focusPart ? hotspotOf(props.artifactId, props.focusPart) : null;
  const lens = focus ?? pointer;

  const toView = (e: PointerEvent): Pt | null => {
    const el = svgRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: ((e.clientX - r.left) / r.width) * VIEW_W, y: ((e.clientY - r.top) / r.height) * VIEW_H };
  };

  return (
    <svg
      ref={svgRef}
      class="fx-stage-svg"
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      aria-hidden="true"
      focusable="false"
      onPointerMove={(e) => setPointer(toView(e as unknown as PointerEvent))}
      onPointerLeave={() => setPointer(null)}
    >
      <defs>
        <clipPath id={lensId}>
          <circle cx={lens?.x ?? 0} cy={lens?.y ?? 0} r={LENS_R} />
        </clipPath>
      </defs>
      <rect x="0" y="0" width={VIEW_W} height={VIEW_H} class="a-ground" />
      <FaceArt artifactId={props.artifactId} faceId={props.faceId} />
      <TraceMarks artifactId={props.artifactId} faceId={props.faceId} marks={marks} />
      {props.parts.map((p) => {
        const h = hotspotOf(props.artifactId, p.id);
        const st = p.changed ? 'changed' : p.investigated ? 'seen' : 'unseen';
        return (
          <g
            key={p.id}
            class={`hs hs-${st}${props.focusPart === p.id ? ' hs-focus' : ''}`}
            transform={`translate(${h.x} ${h.y})`}
            onClick={() => {
              if (!props.disabled) props.onPick(p.id);
            }}
          >
            {p.changed ? (
              <g class="hs-dust">
                <circle cx="-17" cy="-9" r="1.6" />
                <circle cx="16" cy="-13" r="1.3" />
                <circle cx="18" cy="10" r="1.7" />
                <circle cx="-14" cy="14" r="1.2" />
              </g>
            ) : null}
            <circle r="12" class="hs-ring" />
            <text y="4.5" text-anchor="middle" class="hs-sym">
              {partSymbol(p)}
            </text>
          </g>
        );
      })}
      {lens ? (
        <g class="lens" pointer-events="none">
          <g clip-path={`url(#${lensId})`}>
            <rect x="0" y="0" width={VIEW_W} height={VIEW_H} class="a-ground lens-bg" />
            <g transform={`translate(${lens.x} ${lens.y}) scale(${LENS_ZOOM}) translate(${-lens.x} ${-lens.y})`}>
              <FaceArt artifactId={props.artifactId} faceId={props.faceId} />
              <TraceMarks artifactId={props.artifactId} faceId={props.faceId} marks={marks} />
            </g>
            <circle cx={lens.x - 12} cy={lens.y - 14} r={LENS_R * 0.35} class="lens-glare" />
          </g>
          <circle cx={lens.x} cy={lens.y} r={LENS_R} class="lens-ring" />
          <line
            x1={lens.x + LENS_R * 0.72}
            y1={lens.y + LENS_R * 0.72}
            x2={lens.x + LENS_R * 1.45}
            y2={lens.y + LENS_R * 1.45}
            class="lens-handle"
          />
        </g>
      ) : null}
    </svg>
  );
}
