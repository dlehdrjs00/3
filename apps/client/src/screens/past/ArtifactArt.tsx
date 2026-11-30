/**
 * 손에 든 유물의 단순 SVG 일러스트 — 새장/청동판/그릇/벽돌. [담당: 과거·로비 UI 작업자]
 * 흔적(trace key)과 담긴 것(contents)을 그림 위에 겹쳐 그린다. 모든 정보는 옆의 글 목록에도 있다(그림은 보조).
 */
import type { ArtifactId, ContentKind, PastArtifactView, TraceKey } from '@cage/game';

interface Props {
  artifact: PastArtifactView;
  size?: number;
}

function has(a: PastArtifactView, key: TraceKey): boolean {
  return a.traces.some((t) => t.key === key);
}

function contentAmount(a: PastArtifactView, ...kinds: ContentKind[]): number {
  return a.contents.filter((c) => kinds.includes(c.kind)).reduce((s, c) => s + c.amount, 0);
}

function Cage({ a }: { a: PastArtifactView }) {
  const bars = [30, 40, 50, 60, 70, 80, 90];
  const dark = contentAmount(a, 'darkness');
  const ember = contentAmount(a, 'ember');
  return (
    <g>
      {/* 손고리 */}
      <circle cx="60" cy="13" r="6" class="aa-metal" fill="none" stroke-width="3" />
      {/* 안쪽 흔적 — 살 뒤에 그린다 */}
      {has(a, 'soot@inner') ? <ellipse cx="60" cy="88" rx="26" ry="9" class="aa-soot" /> : null}
      {has(a, 'dark_residue@inner') ? <ellipse cx="56" cy="91" rx="16" ry="5" class="aa-residue" /> : null}
      {has(a, 'ember_scorch@inner') ? <ellipse cx="68" cy="86" rx="10" ry="5" class="aa-scorch" /> : null}
      {dark > 0 ? (
        <g class="aa-dark-orb">
          <circle cx="60" cy="62" r="15" />
          <circle cx="60" cy="62" r="8" class="aa-dark-core" />
        </g>
      ) : null}
      {ember > 0 ? (
        <g class="aa-ember-bird">
          <circle cx="60" cy="60" r="14" class="aa-ember-glow" />
          <path d="M48 62 L60 52 L72 62 L64 61 L60 70 L56 61 Z" />
        </g>
      ) : null}
      {/* 돔과 살 */}
      <path d="M24 98 L24 52 Q24 20 60 20 Q96 20 96 52 L96 98" class="aa-metal" fill="none" stroke-width="3" />
      {bars.map((x) => {
        const top = 20 + Math.pow(Math.abs(x - 60) / 36, 2) * 32;
        return <line key={x} x1={x} y1={top + 1} x2={x} y2="98" class="aa-metal" stroke-width="2" />;
      })}
      {/* 바깥 그을음 */}
      {has(a, 'soot@outer') ? (
        <g class="aa-soot-line">
          <path d="M22 70 L26 84" />
          <path d="M94 64 L98 80" />
          <path d="M40 30 Q50 26 58 28" />
        </g>
      ) : null}
      {/* 빗장 */}
      <rect x="92" y="60" width="14" height="8" rx="2" class="aa-latch" />
      {/* 밑판 */}
      <rect x="18" y="98" width="84" height="10" rx="2" class="aa-wood" />
    </g>
  );
}

function Plate({ a }: { a: PastArtifactView }) {
  return (
    <g>
      <path d="M52 22 Q60 8 68 22" class="aa-bronze-line" fill="none" stroke-width="4" />
      {has(a, 'vibration@rim') ? (
        <g class="aa-vibe">
          <path d="M12 48 Q6 66 12 84" />
          <path d="M108 48 Q114 66 108 84" />
          <path d="M6 42 Q-2 66 6 90" />
          <path d="M114 42 Q122 66 114 90" />
        </g>
      ) : null}
      <circle cx="60" cy="66" r="42" class="aa-bronze" />
      <circle cx="60" cy="66" r="42" class="aa-bronze-line" fill="none" stroke-width="4" />
      <circle cx="60" cy="66" r="34" class="aa-bronze-inner" />
      {has(a, 'polish@inner') ? <ellipse cx="50" cy="56" rx="18" ry="9" class="aa-shine" transform="rotate(-25 50 56)" /> : null}
      {has(a, 'light_mark@inner') ? (
        <g class="aa-light">
          <circle cx="66" cy="72" r="9" />
          <path d="M66 58 L66 52 M66 86 L66 92 M52 72 L46 72 M80 72 L86 72" />
        </g>
      ) : null}
      {has(a, 'rim_strike@rim') ? (
        <g class="aa-strike">
          {[0, 1, 2, 3, 4].map((i) => {
            const ang = (-30 + i * 14) * (Math.PI / 180);
            const x = 60 + Math.cos(ang) * 40;
            const y = 66 + Math.sin(ang) * 40;
            return <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r="2.6" />;
          })}
        </g>
      ) : null}
    </g>
  );
}

function Bowl({ a }: { a: PastArtifactView }) {
  const water = contentAmount(a, 'water');
  return (
    <g>
      {/* 손잡이 */}
      <path d="M96 52 Q116 52 112 70 Q108 82 92 80" class="aa-clay-line" fill="none" stroke-width="6" />
      <path d="M14 44 L106 44 Q102 100 60 104 Q18 100 14 44 Z" class="aa-clay" />
      {water > 0 ? <path d="M20 56 L100 56 Q96 96 60 99 Q24 96 20 56 Z" class="aa-water" /> : null}
      {has(a, 'scale@inner') ? <path d="M22 62 Q60 70 98 62" class="aa-scale" fill="none" /> : null}
      {/* 구멍 난 면 */}
      <g class="aa-holes">
        {[0, 1, 2].map((r) =>
          [0, 1, 2, 3].map((c) => <circle key={`${r}-${c}`} cx={30 + c * 8 + (r % 2) * 4} cy={70 + r * 8} r="2" />),
        )}
      </g>
      {has(a, 'silt@inner') ? (
        <g class="aa-silt">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle key={i} cx={28 + i * 7} cy={92 - (i % 2) * 4} r="2.4" />
          ))}
        </g>
      ) : null}
      <ellipse cx="60" cy="44" rx="46" ry="7" class="aa-clay-rim" />
    </g>
  );
}

function Brick() {
  return (
    <g>
      <path d="M14 50 L60 30 L106 50 L60 70 Z" class="aa-brick-top" />
      <path d="M14 50 L14 84 L60 104 L60 70 Z" class="aa-brick-side" />
      <path d="M60 70 L60 104 L106 84 L106 50 Z" class="aa-brick-front" />
      <path d="M44 50 L72 46 L66 42 M72 46 L68 52" class="aa-burn" fill="none" />
    </g>
  );
}

const ART_NAME: Record<ArtifactId, string> = { cage: '새장', plate: '청동판', bowl: '그릇', brick: '벽돌' };

export function ArtifactArt({ artifact, size = 120 }: Props) {
  const marks = artifact.traces.map((t) => t.label.split(' — ')[0]).join(', ');
  const held = artifact.contents.map((c) => `${c.label} ${c.amount}`).join(', ');
  const desc = `${ART_NAME[artifact.id]} 그림${marks ? ` — 흔적: ${marks}` : ' — 흔적 없음'}${held ? ` — 담긴 것: ${held}` : ''}`;
  return (
    <svg class={`aa aa-${artifact.id}`} viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={desc}>
      {artifact.id === 'cage' ? <Cage a={artifact} /> : null}
      {artifact.id === 'plate' ? <Plate a={artifact} /> : null}
      {artifact.id === 'bowl' ? <Bowl a={artifact} /> : null}
      {artifact.id === 'brick' ? <Brick /> : null}
    </svg>
  );
}
