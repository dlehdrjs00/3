/**
 * 미래·도록 화면 개발 하네스. [담당: 미래·도록 UI 작업자]
 * 실행: CAGE_CLIENT_PORT=5175 npx vite --config apps/client/vite.config.ts → /dev-future.html?fx=review
 * 서버 없이 브라우저 안에서 실제 엔진으로 픽스처를 만들고, 가짜 send 가 미래 명령을 엔진에 적용한다.
 * 과거 쪽 행동은 아래 '과거 대행' 막대로 흉내 낸다. 앱 번들에는 포함되지 않는다.
 */
import { render } from 'preact';
import { useMemo, useRef, useState } from 'preact/hooks';
import { applyCommand, listActions, type CommandType, type FutureView, type GameCommand, type GameState, type GameView } from '@cage/game';
import { FutureScreen } from '../../screens/FutureScreen.tsx';
import { CatalogScreen } from '../../screens/CatalogScreen.tsx';
import type { CommandResult } from '../../net/roomClient.ts';
import { buildScenarios, futureViewOf, META } from './scenario.ts';
import '../../styles/base.css';
import '../../styles/future.css';
import '../../styles/catalog.css';

interface DevToast {
  id: number;
  text: string;
  tone: 'good' | 'warn' | 'bad' | 'info';
}

let toastSeq = 0;
let cmdSeq = 0;

function Harness() {
  const params = new URLSearchParams(location.search);
  const fx = params.get('fx') ?? 'review';
  const built = useMemo(() => {
    try {
      return { ok: true as const, scenarios: buildScenarios() };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : String(e) };
    }
  }, []);
  const initial = built.ok ? (built.scenarios[fx] ?? built.scenarios.review) : undefined;
  const [state, setState] = useState<GameState | null>(initial?.state ?? null);
  const [version, setVersion] = useState(1);
  const [showCatalog, setShowCatalog] = useState(initial?.screen === 'catalog');
  const [toasts, setToasts] = useState<DevToast[]>([]);
  const [pastPick, setPastPick] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  // 가짜 send 는 연달아 불릴 수 있으므로(저장 → 심사) 최신 상태를 ref 로 읽는다
  const live = useRef<{ state: GameState | null; version: number }>({ state: initial?.state ?? null, version: 1 });

  const toast = (text: string, tone: DevToast['tone']) => {
    const id = ++toastSeq;
    setToasts((t) => [...t, { id, text, tone }].slice(-3));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  };

  if (!built.ok || !state) {
    return (
      <main style={{ padding: '16px' }}>
        <h1>하네스 픽스처를 만들지 못했습니다</h1>
        <pre style={{ whiteSpace: 'pre-wrap' }}>{built.ok ? '상태 없음' : built.error}</pre>
      </main>
    );
  }

  const view = futureViewOf(state, version);

  const applyAs = (role: 'past' | 'future', type: string, payload: Record<string, unknown>) => {
    const cur = live.current.state!;
    const r = applyCommand(cur, role, { type, payload } as GameCommand);
    const commandId = `dev-${++cmdSeq}`;
    setLog((l) => [`${role}.${type} ${JSON.stringify(payload)} → ${r.ok ? '커밋' : `거부(${r.code})`}`, ...l].slice(0, 12));
    if (r.ok) {
      live.current = { state: r.state, version: live.current.version + 1 };
      setState(r.state);
      setVersion(live.current.version);
      return { ok: true as const, state: r.state, commandId };
    }
    toast(r.message, 'warn');
    return { ok: false as const, code: r.code, message: r.message, commandId };
  };

  /** 가짜 send — 서버 영수증 모양을 흉내 낸다 */
  const send = async (type: CommandType, payload: Record<string, unknown> = {}): Promise<CommandResult<GameView> | null> => {
    await new Promise((res) => setTimeout(res, 120));
    const r = applyAs('future', type, payload);
    const nextVersion = live.current.version;
    const nextState = live.current.state!;
    return {
      receipt: r.ok
        ? { commandId: r.commandId, seatId: 'future', type, status: 'committed', version: nextVersion }
        : { commandId: r.commandId, seatId: 'future', type, status: 'rejected', version: nextVersion, error: { code: r.code, message: r.message } },
      version: nextVersion,
      view: futureViewOf(nextState, nextVersion),
    };
  };

  const pastActions = listActions(state, 'past').filter((a) => a.enabled);
  const scenarioNames = Object.keys(built.scenarios);

  return (
    <div class="app role-future">
      <header class="topbar dev-bar">
        <div class="topbar-left">
          <strong class="brand">미래·도록 하네스</strong>
          <span class="room-code">
            방 <b>{META.roomCode}</b>
          </span>
        </div>
        <nav class="topbar-right" aria-label="픽스처">
          {scenarioNames.map((k) => (
            <a key={k} href={`?fx=${k}`} class={`dev-fx${k === fx ? ' is-on' : ''}`} aria-current={k === fx ? 'page' : undefined}>
              {k}
            </a>
          ))}
        </nav>
      </header>
      <details class="dev-past no-print">
        <summary>과거 대행 · 명령 기록</summary>
        <div class="dev-past-row">
          <label>
            과거 행동{' '}
            <select value={String(pastPick)} onChange={(e) => setPastPick(Number((e.currentTarget as HTMLSelectElement).value))}>
              {pastActions.map((a, i) => (
                <option key={i} value={String(i)}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            disabled={pastActions.length === 0}
            onClick={() => {
              const a = pastActions[pastPick] ?? pastActions[0];
              if (a) applyAs('past', a.type, a.payload);
              setPastPick(0);
            }}
          >
            과거로 실행
          </button>
        </div>
        <ol class="dev-log">
          {log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ol>
      </details>
      {view.catalog && showCatalog ? (
        <CatalogScreen catalog={view.catalog} roomCode={META.roomCode} onBack={() => setShowCatalog(false)} />
      ) : (
        <FutureScreen view={view as FutureView} send={send} conn="open" practice={false} />
      )}
      {view.catalog && !showCatalog ? (
        <div class="catalog-reopen">
          <button type="button" class="btn btn-primary" onClick={() => setShowCatalog(true)}>
            도록 다시 보기
          </button>
        </div>
      ) : null}
      <div class="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} class={`toast tone-${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

const style = document.createElement('style');
style.textContent = `
.dev-bar { position: static; }
.dev-fx { display:inline-flex; align-items:center; min-height:32px; padding:0 8px; border-radius:6px; border:1px solid var(--line); color:inherit; text-decoration:none; font-size:.85rem; }
.dev-fx.is-on { border:2px solid var(--accent); font-weight:700; }
.dev-past { margin: 8px 12px 0; padding: 6px 10px; border:1px dashed var(--line); border-radius:8px; font-size:.88rem; }
.dev-past-row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-top:6px; }
.dev-past select { max-width: 100%; min-height: 36px; }
.dev-log { margin:6px 0 0; padding-left:1.2em; font-family: ui-monospace, monospace; font-size:.75rem; overflow-wrap:anywhere; }
`;
document.head.appendChild(style);

render(<Harness />, document.getElementById('app')!);
