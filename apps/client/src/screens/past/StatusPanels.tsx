/**
 * 과거 상태 패널들 — 미래 심사 신호, 드러난 정보, 받은 힌트, 빚, 자원, 시험 상태. [담당: 과거·로비 UI 작업자]
 * 모든 상태는 기호 + 글자. 색은 보조.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { CHAPTERS, type PastView } from '@cage/game';
import { Badge, Panel } from '../../ui/common.tsx';
import { SIGNAL_META } from './labels.ts';

/** 미래 심사 신호(자유 문장·제목 없이 상태만) */
export function ReviewSignal({ view }: { view: PastView }) {
  const s = view.reviewSignal;
  const m = SIGNAL_META[s.state] ?? SIGNAL_META.none;
  return (
    <div class={`sig-block past-signal sig-${s.state}`} data-testid="past-signal">
      <h3 class="sig-block-title">미래 심사 신호</h3>
      <p class="sig-row">
        <span class={`sig-sym tone-${m.tone}`} aria-hidden="true">
          {m.symbol}
        </span>
        <span class="sig-text">
          <b class="sig-title">{m.title}</b>
          <span class="sig-label">{s.label}</span>
        </span>
      </p>
    </div>
  );
}

/** 드러난 정보 — 기호와 글자를 크게 */
export function RevealedPanel({ view }: { view: PastView }) {
  return (
    <div class="sig-block past-revealed" data-testid="past-revealed">
      <h3 class="sig-block-title">드러난 정보</h3>
      {view.revealed.length ? (
        <ul class="rv-list">
          {view.revealed.map((r) => (
            <li key={r.kind} class="rv">
              <span class="rv-sym" aria-hidden="true">
                {r.symbol}
              </span>
              <span class="rv-text">
                <b class="rv-value">{r.valueLabel}</b>
                <span class="rv-label">{r.label}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p class="past-muted">
          <span aria-hidden="true">? </span>아직 없다. 기능을 맞는 곳에 쓰면 숨은 표식이 보인다.
        </p>
      )}
    </div>
  );
}

/** 받은 힌트 — 미래가 보낸 동작 힌트(아이콘+동사). 최신 강조 */
export function HintsPanel({ view }: { view: PastView }) {
  const list = [...view.hints].sort((a, b) => b.tick - a.tick);
  const latest = list[0];
  // 새 힌트가 오면 잠깐 반짝(움직임 줄이기 설정이면 base.css 가 멈춘다)
  const [flash, setFlash] = useState<string | null>(null);
  const seen = useRef<string | null>(latest?.id ?? null);
  useEffect(() => {
    if (!latest || latest.id === seen.current) return;
    seen.current = latest.id;
    setFlash(latest.id);
    const t = setTimeout(() => setFlash(null), 2400);
    return () => clearTimeout(t);
  }, [latest?.id]);

  return (
    <div class="sig-block past-hints" data-testid="past-hints">
      <h3 class="sig-block-title">미래가 보낸 동작 힌트</h3>
      {list.length ? (
        <ol class="hint-list">
          {list.map((h, i) => (
            <li key={h.id} class={`hint${i === 0 ? ' is-latest' : ''}${flash === h.id ? ' is-flash' : ''}`}>
              <span class="hint-icon" aria-hidden="true">
                {h.icon}
              </span>
              <span class="hint-label">{h.label}</span>
              {i === 0 ? (
                <Badge tone="good" symbol="★">
                  최신
                </Badge>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p class="past-muted">아직 받은 신호가 없다.</p>
      )}
      <p class="past-note">미래는 동사(아이콘)만 보낼 수 있다 — 무엇을, 어디서는 직접 찾아야 한다.</p>
      <div class="sr-only" role="status" aria-live="polite">
        {flash && latest ? `미래가 보낸 신호: ${latest.label}` : ''}
      </div>
    </div>
  );
}

/** 신호와 단서 — 미래 심사 신호·드러난 정보·받은 힌트를 한 패널에 */
export function SignalsPanel({ view }: { view: PastView }) {
  return (
    <section class="panel past-signals" aria-labelledby="past-signals-title" id="past-signals">
      <h2 class="panel-title" id="past-signals-title">
        신호와 단서
      </h2>
      <div class="sig-grid">
        <RevealedPanel view={view} />
        <ReviewSignal view={view} />
        <HintsPanel view={view} />
      </div>
    </section>
  );
}

export function DebtsPanel({ view }: { view: PastView }) {
  if (!view.debts.length) return null;
  return (
    <Panel title="지난 지층의 빚" class="past-debts">
      <ul class="debt-list">
        {view.debts.map((d, i) => (
          <li key={`${d.kind}-${i}`} class={`debt debt-${d.status}`}>
            <p class="debt-head">
              {d.status === 'open' ? (
                <Badge tone="warn" symbol="△">
                  열림 — 관문 전에 회수
                </Badge>
              ) : (
                <Badge tone="good" symbol="✓">
                  회수함
                </Badge>
              )}
              <span class="debt-from">{CHAPTERS[d.fromChapter]?.title ?? d.fromChapter}에서 넘어옴</span>
            </p>
            <p class="debt-label">{d.label}</p>
            <p class="debt-prompt">{d.prompt}</p>
            {d.resolutionText ? <p class="debt-res">{d.resolutionText}</p> : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function ResourcesPanel({ view }: { view: PastView }) {
  if (!view.resources.length) return null;
  return (
    <Panel title="자원" class="past-resources">
      <ul class="res-list">
        {view.resources.map((r) => (
          <li key={r.id} class="res">
            <span class="res-icon" aria-hidden="true">
              {r.icon}
            </span>
            <span class="res-label">{r.label}</span>
            <span class="res-pips" aria-hidden="true">
              {Array.from({ length: Math.max(0, Math.min(10, r.max)) }, (_, i) => (i < r.amount ? '●' : '○')).join('')}
            </span>
            <b class="res-amount">
              {r.amount}/{r.max}
            </b>
          </li>
        ))}
      </ul>
      <p class="past-note">고정 자원 — 되감으면 시험 시작 때 양으로 돌아간다.</p>
    </Panel>
  );
}

export function TrialPanel({ view }: { view: PastView }) {
  const t = view.trial;
  const phase = view.common.chapter.phase;
  if (!t.active && t.resets === 0 && t.events.length === 0) return null;
  return (
    <Panel title="현장 시험" class="past-trial">
      <p class="trial-head">
        {t.active ? (
          <Badge tone="good" symbol="▶">
            시험 중
          </Badge>
        ) : (
          <Badge tone="muted" symbol="■">
            {phase === 'gate' || phase === 'ended' ? '시험 끝 — 고착됨' : '시험 아님'}
          </Badge>
        )}
        <Badge tone={t.resets > 0 ? 'warn' : 'muted'} symbol="↺">
          되감기 {t.resets}회
        </Badge>
      </p>
      {t.events.length ? (
        <>
          <h3 class="past-mini">이번 시험의 사건</h3>
          <ol class="trial-events">
            {t.events.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ol>
        </>
      ) : (
        <p class="past-muted">이번 시험에서 아직 일어난 일이 없다.</p>
      )}
    </Panel>
  );
}
