/**
 * [담당: 과거·로비 UI 작업자] 로비 — 방 만들기 / 코드로 입장 / 역할 선택 / 이어하기 / 1인 연습.
 * 서버와의 대화는 state/session.ts 의 actions 만 쓴다.
 */
import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Role } from '@cage/game';
import { actions, forgetTicket, useSession } from '../state/session.ts';
import { LobbyArt } from './past/LobbyArt.tsx';
import { ROOM_CODE_LEN, readInvite, sanitizeCode } from './past/lobbyUtil.ts';

const SLOW_MS = 6000;

const ROLE_INFO: Record<Role, { glyph: string; name: string; short: string; desc: string }> = {
  past: {
    glyph: '⌂',
    name: '과거 · 광부',
    short: '과거(광부)',
    desc: '등잔 하나로 현장을 다닌다. 유물에 흔적을 남기고, 승인된 기능을 실제로 써서 관문을 연다.',
  },
  future: {
    glyph: '⌕',
    name: '미래 · 고고학자',
    short: '미래(고고학자)',
    desc: '발굴대에서 유물을 돌려 본다. 흔적을 조사해 과거형 문장으로 학설을 쓰고, 심사를 통과시킨다.',
  },
};

/**
 * 공용 Button(ui/common.tsx)은 disabled·type 속성 타입을 받지 않아 로비 전용 버튼을 둔다(같은 .btn 모양).
 */
function Button(props: JSX.IntrinsicElements['button'] & { variant?: 'primary' | 'ghost' | 'danger' }) {
  const { variant = 'primary', class: cls, type = 'button', ...rest } = props;
  return <button type={type} class={`btn btn-${variant}${cls ? ` ${String(cls)}` : ''}`} {...rest} />;
}

export function Lobby() {
  const s = useSession();
  const invite = useMemo(() => readInvite(typeof location !== 'undefined' ? location.search : ''), []);
  const [role, setRole] = useState<Role>(invite.role ?? 'past');
  const [code, setCode] = useState(invite.code);
  const [codeError, setCodeError] = useState<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const errRef = useRef<HTMLDivElement>(null);
  const busy = s.busy;
  // 실패 안내(서버 끊김·시간 초과 등)는 위쪽에 뜬다 — 아래 버튼을 누른 휴대폰 화면에서도 보이게 끌어온다
  useEffect(() => {
    if (!s.lobbyError || !errRef.current) return;
    const el = errRef.current;
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > (window.innerHeight || 0)) {
      const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [s.lobbyError]);
  // 연결이 오래 걸리면(서버 꺼짐 등) 안내 — 세션은 스스로 다시 붙으려 계속 시도한다
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [busy]);

  const submitJoin = (e?: Event) => {
    e?.preventDefault();
    if (busy) return;
    const c = sanitizeCode(code);
    if (c.length !== ROOM_CODE_LEN) {
      setCodeError(`방 코드 ${ROOM_CODE_LEN}자리를 모두 입력하세요.`);
      codeRef.current?.focus();
      return;
    }
    setCodeError(null);
    void actions.join(c, role);
  };

  const createBlock = (
    <div class="lobby-sub">
      <h3 class="lobby-sub-title">새 방 만들기</h3>
      <p class="lobby-help">방을 만들면 위쪽에 5자리 방 코드가 보인다. 친구에게 알려 주고 다른 역할로 들어오게 하자.</p>
      <Button disabled={busy} onClick={() => !busy && void actions.createAndJoin(role)} data-testid="lobby-create">
        <span aria-hidden="true">{ROLE_INFO[role].glyph}</span> 방 만들기 · {ROLE_INFO[role].short}
      </Button>
    </div>
  );
  const joinBlock = (
    <form class={`lobby-sub lobby-join${invite.code ? ' is-invited' : ''}`} onSubmit={submitJoin} noValidate>
      <h3 class="lobby-sub-title">코드로 들어가기</h3>
      {invite.code ? (
        <p class="lobby-invite">
          <span aria-hidden="true">◆ </span>초대받은 방 <b>{invite.code}</b> — 역할을 고르고 들어가기를 누르세요.
        </p>
      ) : null}
      <label class="lobby-label" for="lobby-code">
        방 코드 ({ROOM_CODE_LEN}자리)
      </label>
      <div class="lobby-join-row">
        <input
          id="lobby-code"
          ref={codeRef}
          class="lobby-code"
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellcheck={false}
          maxLength={ROOM_CODE_LEN}
          placeholder="ABCDE"
          value={code}
          disabled={busy}
          aria-invalid={codeError ? true : undefined}
          aria-describedby={codeError ? 'lobby-code-err' : 'lobby-code-help'}
          data-testid="lobby-code"
          onInput={(e) => {
            const el = e.currentTarget as HTMLInputElement;
            const v = sanitizeCode(el.value);
            if (el.value !== v) el.value = v;
            setCode(v);
            if (codeError && v.length === ROOM_CODE_LEN) setCodeError(null);
          }}
        />
        <Button type="submit" disabled={busy} data-testid="lobby-join">
          들어가기 · {ROLE_INFO[role].short}
        </Button>
      </div>
      {codeError ? (
        <p class="lobby-field-error" id="lobby-code-err" role="alert">
          <span aria-hidden="true">△ </span>
          {codeError}
        </p>
      ) : (
        <p class="lobby-help" id="lobby-code-help">
          영문 대문자·숫자 {ROOM_CODE_LEN}자. Enter 로 들어간다. 방 코드만으로는 이미 앉은 좌석을 가져올 수 없다.
        </p>
      )}
    </form>
  );

  const hasTickets = s.savedTickets.length > 0;
  // 이 기기에 저장된 좌석이 있으면 '이어하기'를 맨 위로 올린다(휴대폰 첫 화면에서 바로 돌아가게)
  const resumeCard = (
    <section class="lobby-card lobby-resume" aria-labelledby="lobby-resume-title">
      <h2 id="lobby-resume-title" class="lobby-card-title">
        이어하기
      </h2>
      {s.savedTickets.length ? (
        <ul class="ticket-list" data-testid="lobby-tickets">
          {s.savedTickets.map((t) => {
            const r = (t.seatId === 'future' ? 'future' : 'past') as Role;
            return (
              <li key={`${t.roomId}:${t.seatId}`} class="ticket">
                <p class="ticket-info">
                  <span class="ticket-code">
                    방 <b>{t.roomCode}</b>
                  </span>
                  <span class={`ticket-role ticket-role-${r}`}>
                    <span aria-hidden="true">{ROLE_INFO[r].glyph} </span>
                    {ROLE_INFO[r].name}
                  </span>
                </p>
                <div class="ticket-actions">
                  <Button
                    disabled={busy}
                    onClick={() => !busy && void actions.resume(t)}
                    aria-label={`방 ${t.roomCode} ${ROLE_INFO[r].name} 좌석 이어하기`}
                    data-testid="lobby-resume"
                  >
                    이어하기
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => forgetTicket(t)}
                    aria-label={`방 ${t.roomCode} ${ROLE_INFO[r].name} 저장된 좌석 지우기`}
                  >
                    지우기
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p class="lobby-help">이 기기에 저장된 좌석이 없다. 방에 들어가면 좌석 재접속 키가 여기에 저장되어, 끊겨도 같은 자리로 돌아올 수 있다.</p>
      )}
    </section>
  );

  return (
    <main class="lobby" aria-busy={busy || undefined} data-testid="lobby">
      {hasTickets ? <div class="lobby-resume-top">{resumeCard}</div> : null}
      <header class="lobby-hero">
        <LobbyArt />
        <div class="lobby-hero-text">
          <p class="lobby-kicker">한국어 2인 웹 협동 퍼즐</p>
          <h1 class="lobby-title">학계에서는 이것을 새장으로 본다</h1>
          <p class="lobby-lede">
            <b>과거의 광부</b>는 갱도에서 쓰임을 모르는 물건에 흔적을 남기고, <b>미래의 고고학자</b>는 그 물건을 파내 무엇이었는지 학설을 쓴다.
            심사를 통과한 학설만이 과거에게 유한한 기능 하나를 준다.
          </p>
          <p class="lobby-lede lobby-rule">
            <span aria-hidden="true">◐ </span>두 사람은 <b>서로의 화면을 볼 수 없다</b>. 오가는 것은 유물의 흔적과 승인된 기능뿐이다. 말로 맞춰 보는 것은 자유.
          </p>
        </div>
      </header>

      {s.lobbyError ? (
        <div class="lobby-error" role="alert" data-testid="lobby-error" ref={errRef}>
          <span aria-hidden="true">✕ </span>
          {s.lobbyError}
        </div>
      ) : null}
      {busy ? (
        <div class="lobby-busy" role="status">
          <p>
            <span aria-hidden="true">◌ </span>방에 연결하는 중…
          </p>
          {slow ? (
            <p class="lobby-slow">
              <span aria-hidden="true">△ </span>연결이 오래 걸린다. 서버가 켜져 있는지, 같은 주소로 접속했는지 확인하자. 계속 다시 시도하는 중이다.{' '}
              <Button variant="ghost" onClick={() => location.reload()}>
                새로 고침
              </Button>
            </p>
          ) : null}
        </div>
      ) : null}

      <div class="lobby-grid">
        <section class="lobby-card lobby-together" aria-labelledby="lobby-together-title">
          <h2 id="lobby-together-title" class="lobby-card-title">
            둘이서 하기
          </h2>
          <fieldset class="role-pick" disabled={busy}>
            <legend>내 역할</legend>
            <div class="role-options">
              {(['past', 'future'] as Role[]).map((r) => {
                const info = ROLE_INFO[r];
                const checked = role === r;
                return (
                  <label key={r} class={`role-option role-option-${r}${checked ? ' is-checked' : ''}`}>
                    <input
                      type="radio"
                      name="lobby-role"
                      value={r}
                      checked={checked}
                      onChange={() => setRole(r)}
                      data-testid={`lobby-role-${r}`}
                    />
                    <span class="role-glyph" aria-hidden="true">
                      {info.glyph}
                    </span>
                    <span class="role-text">
                      <span class="role-name">
                        {info.name}
                        <span class="role-check">{checked ? ' ● 선택됨' : ' ○'}</span>
                      </span>
                      <span class="role-desc">{info.desc}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div class="lobby-split">
            {invite.code ? (
              <>
                {joinBlock}
                {createBlock}
              </>
            ) : (
              <>
                {createBlock}
                {joinBlock}
              </>
            )}
          </div>
        </section>

        <div class="lobby-side">
        {hasTickets ? null : resumeCard}
        <section class="lobby-card lobby-practice" aria-labelledby="lobby-practice-title">
          <h2 id="lobby-practice-title" class="lobby-card-title">
            1인 연습
          </h2>
          <p class="lobby-help">갱도 한 장만, 혼자서 과거와 미래 좌석을 위쪽 막대로 번갈아 조작하며 규칙을 익힌다. 연습 기록은 1장 관문에서 바로 도록으로 끝난다.</p>
          <Button variant="ghost" disabled={busy} onClick={() => !busy && void actions.practice()} data-testid="lobby-practice">
            <span aria-hidden="true">⇄ </span>1인 연습 시작
          </Button>
        </section>
        </div>
      </div>
      <footer class="lobby-foot">
        <p>휴대폰·태블릿·컴퓨터 어디서나 할 수 있다. 두 기기가 같은 주소로 접속해 같은 방 코드로 들어가면 된다.</p>
      </footer>
    </main>
  );
}
