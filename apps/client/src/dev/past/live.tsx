/**
 * 하네스 라이브 모드 — 브라우저 안에서 실제 엔진으로 과거 명령을 적용하고, 미래 좌석은 개발 막대로 대신 조작한다.
 * [담당: 과거·로비 UI 작업자] (엔진이 작업 중이어도 정적 픽스처 모드는 영향받지 않도록 동적 import 로만 불린다)
 */
import { useRef, useState } from 'preact/hooks';
import {
  CHAPTERS,
  FUNCTION_LIST,
  HINT_LIST,
  createInitialState,
  type FunctionId,
  type GameState,
  type HintId,
} from '@cage/game';
import type { ConnState } from '../../net/roomClient.ts';
import type { Send } from '../../ui/types.ts';
import { PastScreen } from '../../screens/PastScreen.tsx';
import { buildScenarios, futureApprove, futureHint, futureRitual, futureInvestigateAll, pastViewOf, tryApply } from './scenario.ts';
import { FakeTopbar, FixtureLinks } from './chrome.tsx';

interface Props {
  from: string | null;
  bare: boolean;
  conn: ConnState;
}

function initial(from: string | null): GameState {
  if (from) {
    const s = buildScenarios()[from];
    if (s) return s.state;
  }
  return createInitialState({ seed: 20261130, practice: false });
}

export function LiveHarness({ from, bare, conn }: Props) {
  const [state, setStateRaw] = useState<GameState>(() => initial(from));
  const ref = useRef(state);
  const [version, setVersion] = useState(1);
  const [log, setLog] = useState<{ text: string; tone: 'good' | 'warn' }[]>([]);
  const [fn, setFn] = useState<FunctionId | ''>('');
  const [hint, setHint] = useState<HintId>('open');

  const setState = (s: GameState) => {
    ref.current = s;
    setStateRaw(s);
    setVersion((v) => v + 1);
  };
  const note = (text: string, tone: 'good' | 'warn') => setLog((l) => [{ text, tone }, ...l].slice(0, 20));

  const send: Send = async (type, payload) => {
    const r = tryApply(ref.current, 'past', type, payload ?? {});
    if (r.ok) {
      setState(r.state);
      note(`과거 ${type} ${JSON.stringify(payload ?? {})}`, 'good');
    } else {
      note(`거절: ${r.message}`, 'warn');
    }
    await new Promise((res) => setTimeout(res, 60));
    return null;
  };

  const future = (label: string, f: (s: GameState) => GameState) => {
    try {
      setState(f(ref.current));
      note(`미래 ${label}`, 'good');
    } catch (e) {
      note(`미래 ${label} 실패: ${(e as Error).message}`, 'warn');
    }
  };

  const ch = CHAPTERS[state.chapter.id];
  const fnChoices = FUNCTION_LIST.filter((f) => ch.newArtifacts.includes(f.artifact));
  const chosen = (fn || fnChoices[0]?.id) as FunctionId | undefined;
  const view = pastViewOf(state, version);

  return (
    <div class={`app role-past${view.common.practice ? ' is-practice' : ''}`}>
      <FakeTopbar roomCode={view.common.roomCode} practice={view.common.practice} />
      {bare ? null : (
        <div class="dev-bar no-print">
          <FixtureLinks />
          <div class="dev-bar-row">
            <b>미래 대행</b>
            <button type="button" onClick={() => future('전부 조사', futureInvestigateAll)}>
              전부 조사
            </button>
            <select value={chosen} onChange={(e) => setFn((e.currentTarget as HTMLSelectElement).value as FunctionId)} aria-label="승인할 기능">
              {fnChoices.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.icon} {f.name}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => chosen && future(`학설 승인·제출(${chosen})`, (s) => futureApprove(s, chosen))}>
              학설 승인·제출
            </button>
            <button type="button" onClick={() => future('기각 논문', futureRitual)}>
              기각 논문
            </button>
            <select value={hint} onChange={(e) => setHint((e.currentTarget as HTMLSelectElement).value as HintId)} aria-label="보낼 힌트">
              {HINT_LIST.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.icon} {h.label}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => future(`힌트 ${hint}`, (s) => futureHint(s, hint))}>
              힌트 보내기
            </button>
            <button
              type="button"
              onClick={() =>
                future('가설 수정 요청', (s) => {
                  const r = tryApply(s, 'future', 'requestRevision', {});
                  if (!r.ok) throw new Error(r.message);
                  return r.state;
                })
              }
            >
              가설 수정 요청
            </button>
            <button type="button" onClick={() => setState(initial(from))}>
              처음부터
            </button>
          </div>
          <p>
            비밀(개발용): 표식 {state.secrets.mark} · 걸쇠 {state.secrets.latch} · 문양 {state.secrets.pattern} · 단계 {state.phase} · tick {state.tick}
          </p>
          {log.length ? (
            <ol class="dev-log" data-testid="dev-log">
              {log.map((l, i) => (
                <li key={i}>
                  {l.tone === 'warn' ? '△ ' : '✓ '}
                  {l.text}
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      )}
      <PastScreen view={view} send={send} conn={conn} practice={view.common.practice} />
    </div>
  );
}
