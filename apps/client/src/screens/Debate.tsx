import { useEffect, useRef } from 'preact/hooks';
import { BURST_TOKENS, MAX_QUESTIONS, TURN_COUNT } from '@de/devils-edit/client-safe';
import type { GameView, JurorWaitDebateView, Role, RoleDebateView, RoundView } from '@de/devils-edit/client-safe';
import { ROLE_SHAPE, nicknameOf } from '../lib/format';
import { Countdown, LineRow, Panel, RoleBadge, ScreenTitle, TokenMeter } from '../ui/common';
import { useClient, useServerNow } from '../ui/hooks';
import { SecretFacts } from './Briefing';
import { Composer } from './Composer';

/** 12칸 펄스 타임라인: 지난 턴 채움(✓), 현재 턴 강조(지금), 각 칸 A/B 글자 */
export function PulseTimeline({ schedule, current, me, characters }: { schedule: Role[]; current: number; me: Role | null; characters: { A: string; B: string } }) {
  return (
    <ol class="pulse" aria-label={`공방 타임라인 ${schedule.length}턴`}>
      {schedule.map((s, t) => {
        const state = t < current ? 'past' : t === current ? 'now' : 'future';
        const label = `턴 ${t + 1}, ${s} ${characters[s]}${me === s ? '(나)' : ''}, ${state === 'past' ? '지남' : state === 'now' ? '지금' : '예정'}`;
        return (
          <li key={t} class={`pulse-cell pulse-${s} ${state}${me === s ? ' mine' : ''}`} aria-current={state === 'now' ? 'step' : undefined}>
            <span class="sr-only">{label}</span>
            <span class="pulse-shape" aria-hidden="true">
              {ROLE_SHAPE[s]}
            </span>
            <span class="pulse-letter" aria-hidden="true">
              {s}
            </span>
            <span class="pulse-state" aria-hidden="true">
              {state === 'past' ? '\u{2713}' : state === 'now' ? '지금' : t + 1}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function LeadOverlay({ startedAt, now }: { startedAt: number; now: number }) {
  if (now >= startedAt) return null;
  const s = Math.max(1, Math.ceil((startedAt - now) / 1000));
  return (
    <div class="lead-overlay" role="status" aria-live="assertive">
      <span class="lead-label">공방 시작까지</span>
      <span class="lead-num">{s}</span>
    </div>
  );
}

function Transcript({ lines, characters, me, turnIndex }: { lines: RoleDebateView['lines']; characters: { A: string; B: string }; me: Role; turnIndex: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const count = lines.length;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 맨 아래 근처에 있을 때만 따라 내려간다
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [count]);
  return (
    <Panel title={`원문 (${count}줄)`} id="transcript" className="transcript-panel">
      <div class="lines transcript" ref={ref} tabIndex={0} aria-label="공방 원문" role="log" aria-live="off">
        {count === 0 ? <p class="muted">아직 줄이 없어요. 첫 턴에 첫 줄이 올라와요.</p> : null}
        {lines.map((l) => (
          <LineRow key={l.seq} line={l} characters={characters} myRole={me} className={l.turn === turnIndex - 1 ? 'fresh' : ''} />
        ))}
      </div>
    </Panel>
  );
}

function Resources({ d, me, r }: { d: RoleDebateView; me: Role; r: RoundView }) {
  const opp: Role = me === 'A' ? 'B' : 'A';
  return (
    <div class="resources">
      <div class="res-col">
        <RoleBadge role={me} name={r.characters[me]} me small />
        <TokenMeter left={d.tokens[me]} total={BURST_TOKENS} label="연타 토큰" />
        <div class="meter">
          <span class="meter-label">남은 질문</span>
          <span class="meter-num">
            {MAX_QUESTIONS - d.questionsAsked[me]}/{MAX_QUESTIONS}
          </span>
        </div>
      </div>
      <div class="res-col">
        <RoleBadge role={opp} name={r.characters[opp]} small />
        <TokenMeter left={d.tokens[opp]} total={BURST_TOKENS} label="연타 토큰" />
        <div class="meter">
          <span class="meter-label">남은 질문</span>
          <span class="meter-num">
            {MAX_QUESTIONS - d.questionsAsked[opp]}/{MAX_QUESTIONS}
          </span>
        </div>
      </div>
    </div>
  );
}

function MyQueue({ d }: { d: RoleDebateView }) {
  const [first, ...rest] = d.myQueue;
  return (
    <Panel title="내가 답할 질문 (먼저 받은 순)" id="queue" className="queue-panel">
      {first ? (
        <>
          <p class="next-answer">
            <span class="next-label">다음 답:</span> ‘{first.text}’ <span aria-hidden="true">{'\u{2192}'}</span>
            <span class="sr-only">에 대한 답은</span> <strong class="answer-word">{first.answer}</strong>
            <span class="muted small"> ({first.seq}번 줄)</span>
          </p>
          {rest.length ? (
            <ol class="queue-list" start={2}>
              {rest.map((q) => (
                <li key={q.seq} class="queue-item">
                  ‘{q.text}’ → {q.answer} <span class="muted small">({q.seq}번 줄)</span>
                </li>
              ))}
            </ol>
          ) : null}
        </>
      ) : (
        <p class="muted">밀린 질문이 없어요.</p>
      )}
      <p class="small">
        상대가 아직 답하지 않은 내 질문: <strong>{d.composer.opponentQueueLength}개</strong> (상대 남은 턴 {d.composer.opponentFutureTurns})
      </p>
    </Panel>
  );
}

export function DebateRole({ view }: { view: GameView }) {
  const client = useClient();
  const r = view.round!;
  const d = r.debate as RoleDebateView;
  const me = r.myRole as Role;
  const now = useServerNow(200);
  const started = now >= d.startedAt;
  const speaker = d.schedule[d.turnIndex] ?? null;
  const mine = speaker === me;
  const opp: Role = me === 'A' ? 'B' : 'A';
  const turnShown = Math.min(d.turnIndex + 1, TURN_COUNT);

  // 화면 낭독기 알림: 새로 확정된 상대 줄(과 자동 줄) + 턴 전환을 한 번에 읽어 준다
  const prevLines = useRef(d.lines.length);
  const prevTurn = useRef(d.turnIndex);
  useEffect(() => {
    const parts: string[] = [];
    if (d.lines.length > prevLines.current) {
      for (const l of d.lines.slice(prevLines.current)) {
        if (l.speaker === me && !l.auto) continue;
        const body = l.kind === 'silence' ? '침묵' : l.text;
        parts.push(`${l.seq}번 ${r.characters[l.speaker]}${l.sworn ? ' 선서' : ''}${l.auto ? ' 자동' : ''}: ${body}`);
      }
    }
    if (d.turnIndex !== prevTurn.current && d.turnIndex < d.schedule.length) {
      parts.push(`턴 ${d.turnIndex + 1}/${d.schedule.length} 시작 — ${d.schedule[d.turnIndex] === me ? '내 턴이에요' : '상대 턴이에요'}`);
    }
    prevLines.current = d.lines.length;
    prevTurn.current = d.turnIndex;
    if (parts.length) client.announce(parts.join('. '));
  }, [d.lines.length, d.turnIndex]);

  return (
    <div class="screen debate">
      <ScreenTitle sub={`${r.caseTitle} · 공방${d.accessible ? ' · 접근성 모드 25초/턴' : ''}`}>
        턴 {turnShown}/{d.schedule.length}
      </ScreenTitle>
      <LeadOverlay startedAt={d.startedAt} now={now} />
      <div class="turnbar" role="group" aria-label="턴 상태">
        <div class={`turn-who ${mine ? 'mine' : 'theirs'}`}>
          {speaker ? (
            <>
              <RoleBadge role={speaker} name={r.characters[speaker]} me={mine} />
              <span class="turn-who-text">{mine ? '내 턴' : `상대(${r.characters[opp]}) 턴`}</span>
            </>
          ) : (
            <span>공방 종료</span>
          )}
        </div>
        {started ? (
          <Countdown deadline={d.turnDeadline} now={now} label="턴 남은 시간" total={d.turnMs} big />
        ) : (
          <Countdown deadline={d.startedAt} now={now} label="공방 시작까지" big />
        )}
        <PulseTimeline schedule={d.schedule} current={d.turnIndex} me={me} characters={r.characters} />
      </div>
      <div class="debate-grid">
        <div class="col">
          <Transcript lines={d.lines} characters={r.characters} me={me} turnIndex={d.turnIndex} />
          <MyQueue d={d} />
        </div>
        <div class="col">
          <Composer d={d} now={now} cards={r.secret?.myQuestions ?? []} />
          <Panel title="자원" id="res">
            <Resources d={d} me={me} r={r} />
          </Panel>
          {r.secret ? (
            <details class="panel details">
              <summary>내 비밀 사실표 보기</summary>
              <SecretFacts r={r} facts={r.secret.facts} />
            </details>
          ) : null}
          <p class="muted small">
            배역: <RoleBadge role="A" name={`${r.characters.A}`} small /> {nicknameOf(view, r.roles.A)} · <RoleBadge role="B" name={r.characters.B} small />{' '}
            {nicknameOf(view, r.roles.B)}
          </p>
        </div>
      </div>
    </div>
  );
}

export function DebateJuror({ view }: { view: GameView }) {
  const r = view.round!;
  const d = r.debate as JurorWaitDebateView;
  const now = useServerNow(500);
  const total = d.endsAt - d.startedAt;
  const started = now >= d.startedAt;
  const turn = started ? Math.min(TURN_COUNT, Math.floor((now - d.startedAt) / d.turnMs) + 1) : 0;
  return (
    <div class="screen debate-juror">
      <ScreenTitle sub={`${r.caseTitle} · 배심원 대기`}>공방 진행 중</ScreenTitle>
      <LeadOverlay startedAt={d.startedAt} now={now} />
      <Panel className="panel-accent wait-panel">
        <p class="wait-big">
          <span class="spinner" aria-hidden="true" /> 두 배역이 공방 중이에요
        </p>
        <Countdown deadline={d.endsAt} now={now} label="공방 종료까지" total={total} urgentMs={15_000} big />
        <p class="muted">
          {started ? `대략 턴 ${turn}/${TURN_COUNT}` : '곧 시작해요'} · 배심원은 대화를 실시간으로 보지 않아요. 끝나면 캡처 두 장만 받아요.
        </p>
      </Panel>
      <Panel title="규칙 복습" id="review">
        <ul class="rule-list">
          <li>
            <strong>
              <span aria-hidden="true">{'\u{2696}'}</span> 선서 답
            </strong>
            (‘응/아니’)은 진실이에요. 하지만 그 사람이 받은 <strong>가장 오래된 미응답 질문</strong>에 답한 거예요. 바로 위 질문의 답이 아닐 수 있어요.
          </li>
          <li>
            <strong>연타</strong>: 한 턴에 두 줄을 낼 수 있어요(1인 3번). 질문 두 개가 연달아 나오면 다음 ‘응’은 첫 질문에 답해요.
          </li>
          <li>
            <strong>자유 줄</strong>(선서 표시 없음)은 거짓말일 수 있어요.
          </li>
          <li>
            확신이 없으면 <strong>판단 보류</strong>도 돼요. 보류는 0점이지만 틀려도 0점이에요.
          </li>
        </ul>
      </Panel>
      <Panel title="이번 사건" id="case-mini">
        <p class="situation">{r.situation}</p>
        <ul class="issue-mini">
          <li>
            <span class="issue-label">쟁점 A</span> <RoleBadge role="A" name={r.characters.A} small /> ‘{r.issues.A}’
          </li>
          <li>
            <span class="issue-label">쟁점 B</span> <RoleBadge role="B" name={r.characters.B} small /> ‘{r.issues.B}’
          </li>
        </ul>
      </Panel>
    </div>
  );
}
