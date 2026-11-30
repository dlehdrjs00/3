/**
 * 손에 든 유물 — 일러스트 + 흔적 목록(부위·위치·설명) + 담긴 것 + 고정 기능 칩. [담당: 과거·로비 UI 작업자]
 */
import { ARTIFACTS, CHAPTERS, type PastView } from '@cage/game';
import { Panel } from '../../ui/common.tsx';
import { ArtifactArt } from './ArtifactArt.tsx';
import { LOCATION_TEXT } from './labels.ts';

function partName(artifactId: keyof typeof ARTIFACTS, partId: string): string {
  return ARTIFACTS[artifactId]?.parts.find((p) => p.id === partId)?.name ?? partId;
}

/** 받침대 이름: 지금 장 지도에 없으면(이월 유물) 이전 장의 칸에서 찾는다 */
function standName(view: PastView, id: string): string {
  const here = view.map.nodes.find((n) => n.id === id);
  if (here) return here.stand?.name ?? here.name;
  for (const ch of Object.values(CHAPTERS)) {
    const n = ch.nodes.find((x) => x.id === id);
    if (n) return `${ch.title}의 ${n.stand?.name ?? n.name}`;
  }
  return id;
}

export function HandPanel({ view }: { view: PastView }) {
  return (
    <Panel title="손에 든 유물" class="past-hand" id="past-hand">
      {view.hand.length === 0 ? <p class="past-muted">손에 든 것이 없다.</p> : null}
      <ul class="hand-list">
        {view.hand.map((a) => (
          <li key={a.id} class="hand-item" data-testid={`past-hand-${a.id}`}>
            <div class="hand-art">
              <ArtifactArt artifact={a} />
            </div>
            <div class="hand-body">
              <h3 class="hand-name">{a.name}</h3>
              <p class="hand-chips">
                {a.fixedFunction ? (
                  <span class="chip chip-fixed">
                    <span class="sym" aria-hidden="true">{a.fixedFunction.icon}</span> {a.fixedFunction.name} · 고정 기능
                  </span>
                ) : null}
                {a.placedAt ? (
                  <span class="chip">
                    <span aria-hidden="true">⊓</span> {a.placedLabel ?? standName(view, a.placedAt)}에 올려 둔 적 있음
                  </span>
                ) : (
                  <span class="chip chip-muted">
                    <span aria-hidden="true">⊓</span> 아직 받침대에 올리지 않음
                  </span>
                )}
              </p>
              <div class="hand-contents">
                <h4 class="past-mini">담긴 것</h4>
                {a.contents.length ? (
                  <ul class="contents-list">
                    {a.contents.map((c) => (
                      <li key={c.label}>
                        <span aria-hidden="true">◉</span> {c.label} <b>×{c.amount}</b>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p class="past-muted">비어 있다.</p>
                )}
              </div>
              <div class="hand-traces">
                <h4 class="past-mini">남긴 흔적 ({a.traces.length})</h4>
                {a.traces.length ? (
                  <ul class="trace-list">
                    {a.traces.map((t) => (
                      <li key={t.id}>
                        <p class="trace-where">
                          <span class="trace-part">{partName(a.id, t.partId)}</span>
                          <span class="trace-loc">
                            <span aria-hidden="true">◎</span> {LOCATION_TEXT[t.location] ?? t.location}
                          </span>
                          <span class="trace-tick" title="생성 시점(논리 시계)">
                            시각 {t.createdTick}
                          </span>
                        </p>
                        <p class="trace-label">{t.label}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p class="past-muted">아직 흔적이 없다 — 행동의 ‘흔적 남기기’로 남긴다. 흔적은 미래가 읽는 유일한 증거다.</p>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
