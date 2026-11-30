import { ACCESSIBLE_TURN_MS, BRIEFING_MS, TURN_MS, TUTORIAL_EXTRA_MS } from '@de/devils-edit/client-safe';
import type { FactView, GameView, QuestionCardView, Role, RoundView } from '@de/devils-edit/client-safe';
import { josa, nicknameOf, truthMark } from '../lib/format';
import { Countdown, Panel, RoleBadge, ScreenTitle } from '../ui/common';
import { useClient, useServerNow } from '../ui/hooks';
import { Tutorial } from './Tutorial';

export function CaseSummary({ view, r }: { view: GameView; r: RoundView }) {
  const who = (role: Role) => nicknameOf(view, r.roles[role]);
  return (
    <Panel title="사건" id="case" className="case">
      <p class="situation">{r.situation}</p>
      <div class="issues">
        {(['A', 'B'] as Role[]).map((role) => (
          <div key={role} class={`issue issue-${role}`}>
            <div class="issue-head">
              <span class="issue-label">쟁점 {role}</span>
              <RoleBadge role={role} name={r.characters[role]} me={r.myRole === role} small />
              <span class="muted small">맡은 사람: {who(role)}</span>
            </div>
            <p class="issue-text">‘{r.issues[role]}’</p>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function Assignments({ view, r }: { view: GameView; r: RoundView }) {
  return (
    <ul class="assignments">
      {(['A', 'B'] as Role[]).map((role) => (
        <li key={role}>
          <RoleBadge role={role} name={`${r.characters[role]} 역`} small /> {nicknameOf(view, r.roles[role])}
          {r.roles[role] === view.you.seatId ? <span class="me-tag">나</span> : null}
        </li>
      ))}
      <li>
        <span class="tag tag-juror">배심원</span> {r.jurors.map((s) => nicknameOf(view, s)).join(', ') || '없음'}
      </li>
    </ul>
  );
}

export function MyRoleBanner({ r }: { r: RoundView }) {
  if (r.myRole === 'juror') {
    return (
      <div class="role-banner role-banner-juror" role="note">
        <span class="role-banner-small">내 역할</span>
        <strong class="role-banner-big">배심원</strong>
        <span>공방은 보지 않고, 마지막에 두 장만 보고 판단해요.</span>
      </div>
    );
  }
  const me = r.myRole;
  return (
    <div class={`role-banner role-banner-${me}`} role="note">
      <span class="role-banner-small">내 역할</span>
      <strong class="role-banner-big">
        <RoleBadge role={me} name={`${r.characters[me]} 역`} />
      </strong>
      <span>
        {r.firstSpeaker === me ? '이번 판은 내가 먼저 말해요.' : `이번 판은 ${josa(r.characters[r.firstSpeaker], '이', '가')} 먼저 말해요.`}
      </span>
    </div>
  );
}

export function SecretFacts({ r, facts }: { r: RoundView; facts: FactView[] }) {
  const issueFacts = (['A', 'B'] as Role[]).map((role) => ({ role, fact: facts.find((f) => f.issue === role) ?? null }));
  return (
    <div class="secret">
      <p class="secret-warn">
        <span aria-hidden="true">{'\u{1F512}'}</span> 비공개 — 두 배역만 봐요. 배심원에게는 보내지 않아요.
      </p>
      <ul class="issue-truths">
        {issueFacts.map(({ role, fact }) => (
          <li key={role} class={`issue-truth issue-${role} ${fact?.value ? 'is-true' : 'is-false'}`}>
            <span class="issue-label">쟁점 {role}</span> ‘{r.issues[role]}’ →{' '}
            <strong class="truth">{fact ? truthMark(fact.value) : '알 수 없음'}</strong>
          </li>
        ))}
      </ul>
      <h3 class="small-title">사실표</h3>
      <ul class="fact-list">
        {facts.map((f) => (
          <li key={f.id} class={`fact${f.issue ? ` fact-issue issue-${f.issue}` : ''}`}>
            <span class="fact-text">{f.text}</span>
            {f.issue ? <span class="tag tag-issue">→ 쟁점 {f.issue}는 {f.value ? '참' : '거짓'}</span> : null}
          </li>
        ))}
      </ul>
      <p class="muted small">선서 답은 서버가 이 사실표대로 써요. 자유 줄에서는 거짓말도 할 수 있어요.</p>
    </div>
  );
}

export function QuestionCards({ title, cards, neutralNote }: { title: string; cards: QuestionCardView[]; neutralNote?: boolean }) {
  return (
    <div class="qcards">
      <h3 class="small-title">{title}</h3>
      <ul class="qcard-list">
        {cards.map((q) => (
          <li key={q.id} class="qcard">
            <span aria-hidden="true">{'\u{2696}'}</span> <span class="sr-only">선서 질문:</span> {q.text}
            {q.neutral ? <span class="tag tag-neutral">중립</span> : null}
          </li>
        ))}
      </ul>
      {neutralNote ? <p class="muted small">‘중립’ 질문: 아직 질문을 안 한 채 시간이 끝나면 자동으로 나가는 질문이에요.</p> : null}
    </div>
  );
}

function RoleActions({ view, r }: { view: GameView; r: RoundView }) {
  const client = useClient();
  const b = r.briefing!;
  const me = r.myRole as Role;
  const opp: Role = me === 'A' ? 'B' : 'A';
  const both = b.accessibility.A && b.accessibility.B;
  const mine = b.accessibility[me];
  const ready = b.ready[me];
  const setAcc = (want: boolean) =>
    void client.command('setAccessibility', { want }, { isStillValid: (v) => v.round?.stage === 'briefing' && !!v.round.briefing && v.round.briefing.accessibility[me] !== want });
  const setReady = (want: boolean) =>
    void client.command('ready', { ready: want }, { isStillValid: (v) => v.round?.stage === 'briefing' && !!v.round.briefing && v.round.briefing.ready[me] !== want });
  return (
    <Panel title="시작 준비" id="ready" className="ready-panel">
      <div class="switch-row">
        <label class="switch" for="acc-toggle">
          <input id="acc-toggle" type="checkbox" role="switch" checked={mine} aria-checked={mine} onChange={(e) => setAcc(e.currentTarget.checked)} aria-describedby="acc-help" />
          <span class="switch-track" aria-hidden="true">
            <span class="switch-thumb" />
          </span>
          <span class="switch-text">
            접근성 모드 요청 <span class="muted">(턴 {ACCESSIBLE_TURN_MS / 1000}초)</span>
          </span>
        </label>
      </div>
      <ul class="acc-status" id="acc-help">
        <li>
          <RoleBadge role={me} name={r.characters[me]} me small /> {mine ? '요청함 \u{2714}' : '요청 안 함'}
        </li>
        <li>
          <RoleBadge role={opp} name={r.characters[opp]} small /> {b.accessibility[opp] ? '요청함 \u{2714}' : '요청 안 함'}
        </li>
        <li class={both ? 'acc-on' : ''}>
          지금 설정: <strong>{both ? `${ACCESSIBLE_TURN_MS / 1000}초/턴 (접근성 모드)` : `${TURN_MS / 1000}초/턴`}</strong> — 두 사람이 모두 요청해야 적용돼요. 턴 수·토큰은 그대로예요. 바꾸면 양쪽 준비가 풀려요.
        </li>
      </ul>
      <button type="button" class={`btn btn-large btn-block ${ready ? '' : 'btn-primary'}`} aria-pressed={ready} onClick={() => setReady(!ready)}>
        {ready ? '\u{2714} 준비 완료 (누르면 취소)' : '준비 완료'}
      </button>
      <p class="muted small">
        {b.ready[opp] ? `${josa(nicknameOf(view, r.roles[opp]), '은', '는')} 준비됐어요.` : `${josa(nicknameOf(view, r.roles[opp]), '은', '는')} 아직 준비 중이에요.`} 두 배역이 모두 준비하면 바로 공방이 시작돼요.
      </p>
    </Panel>
  );
}

export function Briefing({ view }: { view: GameView }) {
  const r = view.round!;
  const b = r.briefing;
  const now = useServerNow(500);
  const isRole = r.myRole !== 'juror';
  return (
    <div class="screen briefing">
      <ScreenTitle sub={`사건 ${r.index + 1}/${view.settings.rounds} · 브리핑`}>{r.caseTitle}</ScreenTitle>
      <MyRoleBanner r={r} />
      {b ? (
        <div class="briefing-status">
          <Countdown deadline={b.deadline} now={now} label="브리핑 남은 시간" total={b.tutorial ? BRIEFING_MS + TUTORIAL_EXTRA_MS : BRIEFING_MS} urgentMs={10_000} />
          <p class="small">
            준비: <RoleBadge role="A" name={r.characters.A} small /> {b.ready.A ? '\u{2714} 완료' : '준비 중'} ·{' '}
            <RoleBadge role="B" name={r.characters.B} small /> {b.ready.B ? '\u{2714} 완료' : '준비 중'}
          </p>
        </div>
      ) : null}
      <div class="briefing-grid">
        <div class="col">
          <CaseSummary view={view} r={r} />
          <Panel title="역할 배정" id="assign">
            <Assignments view={view} r={r} />
          </Panel>
          {b?.tutorial ? <Tutorial /> : null}
        </div>
        <div class="col">
          {isRole && r.secret ? (
            <>
              <Panel title="내 비밀 사실표" id="secret" className="secret-panel">
                <SecretFacts r={r} facts={r.secret.facts} />
              </Panel>
              <Panel title="질문 카드" id="cards">
                <QuestionCards title="내가 물을 수 있는 질문 (1인 5회)" cards={r.secret.myQuestions} neutralNote />
                <QuestionCards title="상대가 나에게 물을 수 있는 질문" cards={r.secret.opponentQuestions} />
              </Panel>
              {b ? <RoleActions view={view} r={r} /> : null}
            </>
          ) : (
            <>
              <Panel title="배심원 안내" id="juror-note" className="panel-accent">
                <p>
                  <strong>공방 동안에는 대기 화면에 머물러요.</strong> 두 배역의 대화는 실시간으로 보지 않아요. 공방이 끝나면 두 사람이 각자 고른 연속 3줄
                  캡처 두 장(㉠/㉡)만 보게 돼요. 누가 어느 장을 골랐는지는 알려 주지 않아요.
                </p>
              </Panel>
              <Panel title="배심 규칙" id="jury-rules">
                <ul class="rule-list">
                  <li>쟁점 A·B 각각 참 / 거짓 / 판단 보류 중 하나를 고르세요. 사실과 맞으면 쟁점당 1점, 틀리거나 보류하면 0점.</li>
                  <li>
                    <span aria-hidden="true">{'\u{2696}'}</span> 선서 답(‘응/아니’)은 진실이지만, 그 사람이 받은 <strong>가장 오래된</strong> 질문에 대한 답이에요. 바로 위 질문의 답이 아닐
                    수 있어요.
                  </li>
                  <li>선서 표시 없는 자유 줄은 거짓말일 수 있어요.</li>
                  <li>‘이 두 장만 보면 누가 사과해야 할까?’ 표는 점수와 상관없어요. 원문 공개 뒤에 바꿀 수 있어요.</li>
                </ul>
              </Panel>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
