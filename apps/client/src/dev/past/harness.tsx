/**
 * 과거 화면 개발 하네스 (dev-past.html 전용). [담당: 과거·로비 UI 작업자]
 * App 을 거치지 않으므로 base.css·past.css·lobby.css 를 직접 가져오고 .app.role-past 로 감싼다.
 *
 *  ?fx=start|trial|debt|gate|fire|belfry|garden|practice|ritual  정적 픽스처(fixtures.gen.ts) + 가짜 send
 *  ?fx=live(&from=<픽스처 이름>)  브라우저 안에서 실제 엔진을 돌리며 미래 좌석을 개발 막대로 대신 조작
 *  ?screen=lobby                   로비 화면
 *  &conn=reconnecting              연결 상태 안내 확인
 *  &bare                           개발 막대 숨김(스크린숏용)
 */
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import type { ConnState } from '../../net/roomClient.ts';
import type { Send } from '../../ui/types.ts';
import '../../styles/base.css';
import '../../styles/lobby.css';
import '../../styles/past.css';
import './harness.css';
import { PastScreen } from '../../screens/PastScreen.tsx';
import { Lobby } from '../../screens/Lobby.tsx';
import { FIXTURES } from './fixtures.gen.ts';
import { FakeTopbar, FixtureLinks } from './chrome.tsx';

const params = new URLSearchParams(location.search);
const fx = params.get('fx') ?? 'start';
const screen = params.get('screen') ?? 'past';
const conn = (params.get('conn') ?? 'open') as ConnState;
const bare = params.has('bare');

function FixtureHarness() {
  const entry = FIXTURES[fx] ?? FIXTURES.start!;
  const [log, setLog] = useState<string[]>([]);
  const send: Send = async (type, payload) => {
    setLog((l) => [`${type} ${JSON.stringify(payload ?? {})}`, ...l].slice(0, 20));
    (window as unknown as { __sent: unknown[] }).__sent?.push({ type, payload: payload ?? {} });
    await new Promise((r) => setTimeout(r, 120));
    return null;
  };
  return (
    <div class={`app role-past${entry.view.common.practice ? ' is-practice' : ''}`}>
      <FakeTopbar roomCode={entry.view.common.roomCode} practice={entry.view.common.practice} />
      {bare ? null : (
        <div class="dev-bar no-print">
          <FixtureLinks />
          <p>
            <b>{fx}</b> — {entry.title} · 가짜 send(상태 안 바뀜)
          </p>
          {log.length ? (
            <ol class="dev-log" data-testid="dev-log">
              {log.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ol>
          ) : null}
        </div>
      )}
      <PastScreen view={entry.view} send={send} conn={conn} practice={entry.view.common.practice} />
    </div>
  );
}

function LiveLoader() {
  const [C, setC] = useState<ComponentType<{ from: string | null; bare: boolean; conn: ConnState }> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    import('./live.tsx')
      .then((m) => setC(() => m.LiveHarness))
      .catch((e: unknown) => setErr(String((e as Error)?.message ?? e)));
  }, []);
  if (err)
    return (
      <div class="app role-past">
        <p class="loading">엔진을 불러오지 못했다: {err}</p>
      </div>
    );
  if (!C)
    return (
      <div class="app role-past">
        <p class="loading">엔진을 불러오는 중…</p>
      </div>
    );
  return <C from={params.get('from')} bare={bare} conn={conn} />;
}

function LobbyHarness() {
  return (
    <>
      {bare ? null : (
        <div class="dev-bar no-print">
          <FixtureLinks />
          <p>로비 — 서버 없이 띄우면 버튼은 연결 오류를 보여 준다. ?room=CODE 로 초대 미리 채움 확인.</p>
        </div>
      )}
      <Lobby />
    </>
  );
}

(window as unknown as { __sent: unknown[] }).__sent = [];
const root = document.getElementById('app')!;
render(screen === 'lobby' ? <LobbyHarness /> : fx === 'live' ? <LiveLoader /> : <FixtureHarness />, root);
