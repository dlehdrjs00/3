import { useState } from 'preact/hooks';
import { MAX_PLAYERS, MIN_PLAYERS, TEXT_ERROR_MESSAGES, checkText } from '@de/devils-edit/client-safe';
import { NICKNAME_MAX_GRAPHEMES } from '@de/room-core/contract';
import { normalizeRoomCode } from '../lib/netlogic';
import { loadNickname, saveNickname } from '../lib/session';
import { Panel, ScreenTitle } from '../ui/common';
import { useClient, useClientState } from '../ui/hooks';

const NICK_ERRORS: Record<string, string> = {
  empty: '닉네임을 입력하세요.',
  'too-long': `닉네임은 ${NICKNAME_MAX_GRAPHEMES}자까지예요.`,
  newline: TEXT_ERROR_MESSAGES.newline,
  'control-char': TEXT_ERROR_MESSAGES['control-char'],
};

export function Home() {
  const client = useClient();
  const busy = useClientState((s) => s.busy);
  const saved = useClientState((s) => s.savedSession);
  const conn = useClientState((s) => s.conn);
  const session = useClientState((s) => s.session);
  const [nick, setNick] = useState(() => loadNickname());
  const [code, setCode] = useState('');
  const [touched, setTouched] = useState(false);

  const chk = checkText(nick, NICKNAME_MAX_GRAPHEMES);
  const nickError = !chk.ok && (touched || chk.error !== 'empty') ? NICK_ERRORS[chk.error] : null;
  const codeOk = code.length === 4;

  const go = async (kind: 'create' | 'join') => {
    setTouched(true);
    if (!chk.ok) return;
    saveNickname(chk.text);
    if (kind === 'create') await client.create(chk.text);
    else if (codeOk) await client.join(code, chk.text);
  };

  const resuming = session !== null && conn !== 'online';

  return (
    <div class="screen home">
      <ScreenTitle sub={`${MIN_PLAYERS}~${MAX_PLAYERS}명 · 한 줄도 고치지 않고, 무엇을 잘라 내느냐로 판결이 바뀐다`}>
        <span aria-hidden="true">{'\u{2702} '}</span>악마의 편집
      </ScreenTitle>

      {resuming ? (
        <Panel className="panel-accent">
          <p>
            <strong>방 {session.roomCode}</strong>에 다시 연결하는 중이에요…
          </p>
          <button type="button" class="btn" onClick={() => client.leaveRoom()}>
            그만두고 처음 화면으로
          </button>
        </Panel>
      ) : saved ? (
        <Panel title="이어서 하기" id="resume" className="panel-accent">
          <p>
            지난번에 들어갔던 <strong class="mono">방 {saved.roomCode}</strong> 자리가 이 기기에 저장되어 있어요.
          </p>
          <div class="row-actions">
            <button type="button" class="btn btn-primary" disabled={busy} onClick={() => void client.resumeSaved()}>
              이어서 하기
            </button>
            <button type="button" class="btn btn-ghost" onClick={() => client.forgetSession()}>
              저장된 자리 지우기
            </button>
          </div>
        </Panel>
      ) : null}

      <form
        class="panel home-form"
        onSubmit={(e) => {
          // Enter: 방 코드가 있으면 입장 (실수로 새 방이 만들어지지 않게 코드 없으면 아무것도 안 함)
          e.preventDefault();
          if (codeOk) void go('join');
          else setTouched(true);
        }}
      >
        <div class="field">
          <label for="nick">닉네임</label>
          <input
            id="nick"
            class="input"
            type="text"
            autoComplete="nickname"
            enterKeyHint="go"
            value={nick}
            maxLength={40}
            aria-invalid={nickError ? true : undefined}
            aria-describedby="nick-help"
            onInput={(e) => setNick(e.currentTarget.value)}
            onBlur={() => setTouched(true)}
          />
          <div id="nick-help" class={`field-help${nickError ? ' error' : ''}`}>
            {nickError ?? `${chk.length}/${NICKNAME_MAX_GRAPHEMES}자 · 다른 사람에게 보이는 이름`}
          </div>
        </div>

        <div class="home-actions">
          <section class="home-card" aria-labelledby="create-h">
            <h2 id="create-h">새 방</h2>
            <p class="muted">방을 만들고 친구에게 방 코드를 알려 주세요.</p>
            <button type="button" class="btn btn-primary btn-block" disabled={busy} onClick={() => void go('create')}>
              방 만들기
            </button>
          </section>
          <section class="home-card" aria-labelledby="join-h">
            <h2 id="join-h">방 코드로 입장</h2>
            <label for="code" class="sr-only">
              방 코드 (4자)
            </label>
            <input
              id="code"
              class="input input-code mono"
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellcheck={false}
              placeholder="ABCD"
              value={code}
              maxLength={8}
              aria-describedby="code-help"
              onInput={(e) => {
                const n = normalizeRoomCode(e.currentTarget.value);
                e.currentTarget.value = n;
                setCode(n);
              }}
            />
            <div id="code-help" class="field-help">
              영문·숫자 4자 (자동으로 대문자)
            </div>
            <button type="submit" class="btn btn-block" disabled={busy || !codeOk}>
              입장
            </button>
          </section>
        </div>
      </form>

      <Panel title="이런 게임이에요" id="intro" className="intro">
        <ol class="steps">
          <li>두 사람이 배역(A ▲ / B ●)이 되어 12턴 동안 한 줄씩 공방을 주고받아요.</li>
          <li>
            선서 질문(<span aria-hidden="true">{'\u{2696}'}</span>)에는 서버가 사실대로 ‘응/아니’를 답해요. 단, <strong>먼저 받은 질문부터</strong> 답해요.
          </li>
          <li>공방이 끝나면 각자 연속 3줄을 캡처해 봉인해요. 한 글자도 고칠 수 없어요.</li>
          <li>나머지는 배심원. 두 장만 보고 쟁점의 참/거짓을 판단해요. 그다음 원문이 공개돼요.</li>
        </ol>
      </Panel>
    </div>
  );
}
