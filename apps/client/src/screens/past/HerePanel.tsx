/**
 * 현재 칸 카드 — 이름·밝기·어둠·받침대·시설(드러난 표식 포함)·설명. [담당: 과거·로비 UI 작업자]
 */
import type { PastView } from '@cage/game';
import { Badge } from '../../ui/common.tsx';
import { LIGHTING_TEXT, darknessGlyph } from './labels.ts';

export function HerePanel({ view }: { view: PastView }) {
  const n = view.map.nodes.find((x) => x.here) ?? view.map.nodes.find((x) => x.id === view.map.position);
  if (!n) return null;
  const L = LIGHTING_TEXT[n.lighting];
  const placedHere = view.hand.filter((a) => a.placedAt === n.id);
  return (
    <section class="panel past-here" aria-labelledby="past-here-title" data-testid="past-here">
      <h2 class="panel-title" id="past-here-title">
        <span class="here-sym" aria-hidden="true">
          ⌂
        </span>{' '}
        지금 선 칸 · {n.name}
      </h2>
      <p class="here-badges">
        <Badge tone="info" symbol={L.symbol}>
          {L.text}
        </Badge>
        {n.darkness > 0 ? (
          <Badge tone="warn" symbol={darknessGlyph(n.darkness)}>
            어둠 {n.darkness}단위
          </Badge>
        ) : (
          <Badge tone="muted" symbol="◻">
            어둠 없음
          </Badge>
        )}
        {n.stand ? (
          <Badge tone="info" symbol="⊓">
            {n.stand.name}
          </Badge>
        ) : null}
      </p>
      <p class="here-desc">{n.description}</p>
      {n.features.length ? (
        <ul class="here-features">
          {n.features.map((f) => (
            <li key={f.tag} class={f.symbol ? 'has-sym' : undefined}>
              <span class="feat-sym" aria-hidden="true">
                {f.symbol ?? '·'}
              </span>
              <span>{f.label}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {placedHere.map((a) => (
        <p key={a.id} class="here-placed">
          <span aria-hidden="true">⊓ </span>이 받침대에 {a.name}을(를) 올려 두었다 — 미래가 이 자리의 출토 맥락을 읽는다.
        </p>
      ))}
    </section>
  );
}
