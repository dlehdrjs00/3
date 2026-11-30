import { MAX_PLAYERS, MAX_ROUNDS, MIN_PLAYERS, MIN_ROUNDS } from '@de/devils-edit/client-safe';
import type { GameView } from '@de/devils-edit/client-safe';
import { canHostAct, josa } from '../lib/format';
import { Panel, ScreenTitle } from '../ui/common';
import { copyText } from '../ui/shell';
import { useClient } from '../ui/hooks';

export function PlayerList({ view, showTotals }: { view: GameView; showTotals?: boolean }) {
  return (
    <ul class="player-list">
      {view.players.map((p) => (
        <li key={p.seatId} class={`player${p.connected ? '' : ' offline'}`}>
          <span class={`presence ${p.connected ? 'on' : 'off'}`}>
            <span aria-hidden="true">{p.connected ? '\u{25CF}' : '\u{25CB}'}</span>
            <span class="presence-text">{p.connected ? '접속 중' : '끊김'}</span>
          </span>
          <span class="player-name">
            {p.nickname}
            {p.seatId === view.you.seatId ? <span class="me-tag">나</span> : null}
          </span>
          {p.isHost ? (
            <span class="host-tag">
              <span aria-hidden="true">{'\u{1F451}'}</span> 방장
            </span>
          ) : null}
          {showTotals ? <span class="player-total">{p.total}점</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function Lobby({ view }: { view: GameView }) {
  const client = useClient();
  const n = view.players.length;
  const host = canHostAct(view);
  const rounds = view.settings.rounds;
  const enough = n >= MIN_PLAYERS && n <= MAX_PLAYERS;
  const startReason = n < MIN_PLAYERS ? `${MIN_PLAYERS}명 이상 모여야 시작할 수 있어요 (지금 ${n}명).` : n > MAX_PLAYERS ? `최대 ${MAX_PLAYERS}명까지예요.` : null;
  const hostName = view.players.find((p) => p.isHost)?.nickname ?? '방장';

  const setRounds = (r: number) => {
    const v = Math.max(MIN_ROUNDS, Math.min(MAX_ROUNDS, r));
    void client.command('setRounds', { rounds: v }, { isStillValid: (nv) => nv.phase === 'lobby' && nv.settings.rounds !== v });
  };

  return (
    <div class="screen lobby">
      <ScreenTitle sub="친구들이 모이면 시작해요">로비</ScreenTitle>
      <div class="lobby-grid">
        <Panel title="방 코드" id="code" className="room-code-panel">
          {/* 낭독기는 한 글자씩 읽도록 따로 (p에 aria-label은 무시되는 경우가 많다) */}
          <p class="room-code mono" aria-hidden="true">
            {view.roomCode}
          </p>
          <p class="sr-only">{`방 코드 ${view.roomCode.split('').join(' ')}`}</p>
          <button
            type="button"
            class="btn"
            onClick={async () => {
              const ok = await copyText(view.roomCode);
              client.toast(ok ? `방 코드 ${view.roomCode}를 복사했어요.` : '복사하지 못했어요. 코드를 직접 알려 주세요.', ok ? 'ok' : 'error');
            }}
          >
            코드 복사
          </button>
          <p class="muted">홈 화면에서 이 코드를 입력하면 들어올 수 있어요.</p>
        </Panel>

        <Panel title={`참가자 ${n}/${MAX_PLAYERS}`} id="players">
          <PlayerList view={view} />
        </Panel>

        <Panel title="설정" id="settings">
          {host ? (
            <div class="stepper" role="group" aria-labelledby="rounds-label">
              <span id="rounds-label" class="stepper-label">
                라운드(사건) 수
              </span>
              <button type="button" class="btn btn-square" aria-label="라운드 하나 줄이기" disabled={rounds <= MIN_ROUNDS} onClick={() => setRounds(rounds - 1)}>
                −
              </button>
              <output class="stepper-value" aria-live="polite">
                {rounds}
              </output>
              <button type="button" class="btn btn-square" aria-label="라운드 하나 늘리기" disabled={rounds >= MAX_ROUNDS} onClick={() => setRounds(rounds + 1)}>
                +
              </button>
              <span class="muted">
                ({MIN_ROUNDS}~{MAX_ROUNDS})
              </span>
            </div>
          ) : (
            <p>
              라운드 수: <strong>{rounds}</strong> (방장 {josa(hostName, '이', '가')} 정해요)
            </p>
          )}
          <p class="muted">판마다 배역이 돌아가며 바뀌어서, 모두가 배역과 배심원을 번갈아 맡아요.</p>
          {host ? (
            <div class="start-box">
              <button
                type="button"
                class="btn btn-primary btn-block btn-large"
                disabled={!enough}
                aria-describedby="start-reason"
                onClick={() => void client.command('start', {}, { isStillValid: (nv) => nv.phase === 'lobby' && nv.players.length >= MIN_PLAYERS })}
              >
                게임 시작
              </button>
              <p id="start-reason" class={`field-help${startReason ? ' warn' : ''}`}>
                {startReason ?? `${n}명으로 시작할 수 있어요.`}
              </p>
              {!view.you.isHost && view.hostActionsOpen ? <p class="muted">방장이 끊겨 있어서 누구나 시작할 수 있어요.</p> : null}
            </div>
          ) : (
            <p class="waiting">
              <span class="spinner" aria-hidden="true" /> 방장 {josa(hostName, '이', '가')} 시작하기를 기다리는 중… {startReason ? `(${startReason})` : ''}
            </p>
          )}
        </Panel>

        <Panel title="짧은 규칙" id="rules" className="rules">
          <ul class="rule-list">
            <li>
              <strong>공방 180초</strong>: A·B가 번갈아 12턴, 한 턴에 한 줄(연타 토큰을 쓰면 두 줄, 1인 3개).
            </li>
            <li>
              <strong>
                <span aria-hidden="true">{'\u{2696}'}</span> 선서 질문
              </strong>
              은 1인 5회. 서버가 사실대로 ‘응/아니’를 쓰고, 받은 질문 중 <strong>가장 오래된 것부터</strong> 답해요.
            </li>
            <li>
              <strong>자유 줄</strong>은 15자, 거짓말도 돼요. 선서 표시가 없어요.
            </li>
            <li>
              <strong>발췌</strong>: 각자 연속 3줄을 봉인. 두 사람 말이 모두 들어가야 해요.
            </li>
            <li>
              <strong>배심</strong>: 배심원은 두 장만 보고 쟁점마다 참/거짓/판단 보류. 맞히면 점수.
            </li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
