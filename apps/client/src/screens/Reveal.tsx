import { useMemo, useRef, useState } from 'preact/hooks';
import { CUT_SIZE } from '@de/devils-edit/client-safe';
import type { Apology, GameView, RevealLineView, RevealView, Role, RoundView } from '@de/devils-edit/client-safe';
import { inWindow, rangeText } from '../lib/cards';
import { REASON_LABEL, VERDICT_LABEL, apologyLabel, canHostAct, fmtScore, nicknameOf, rankedText, truthMark } from '../lib/format';
import { LineRow, Panel, RadioGroup, RoleBadge, ScreenTitle } from '../ui/common';
import { useClient } from '../ui/hooks';
import { LinkCurve } from '../ui/link';

const APOLOGIES: Apology[] = ['A', 'B', 'both', 'hold'];

function cardLabelFor(rv: RevealView, role: Role): string | null {
  if (!rv.leftCut) return null;
  return rv.leftCut === role ? '\u{3260}' : '\u{3261}';
}

function defaultLink(rv: RevealView): number | null {
  const inAny = (s: number) => inWindow(s, rv.cuts.A, CUT_SIZE) || inWindow(s, rv.cuts.B, CUT_SIZE);
  const ans = rv.lines.filter((l) => typeof l.answersSeq === 'number');
  return (ans.find((l) => inAny(l.seq)) ?? ans[0])?.seq ?? null;
}

function RevealTranscript({ r, rv }: { r: RoundView; rv: RevealView }) {
  const [sel, setSel] = useState<number | null>(() => defaultLink(rv));
  const ref = useRef<HTMLDivElement>(null);
  const bySeq = useMemo(() => new Map(rv.lines.map((l) => [l.seq, l])), [rv.lines]);
  const answeredBy = useMemo(() => {
    const m = new Map<number, number>();
    for (const l of rv.lines) if (typeof l.answersSeq === 'number') m.set(l.answersSeq, l.seq);
    return m;
  }, [rv.lines]);
  const selLine = sel != null ? bySeq.get(sel) : undefined;
  const target = selLine?.answersSeq ?? null;
  const capTag = (role: Role) => {
    const lbl = cardLabelFor(rv, role);
    return `${role}의 캡처${lbl ? ` · 배심원에게 ${lbl}` : ''}`;
  };

  const extraFor = (l: RevealLineView) => {
    const parts = [];
    if (rv.cuts.A === l.seq)
      parts.push(
        <span key="ca" class="tag tag-cap-A">
          {capTag('A')} ({rangeText(l.seq, l.seq + 2)})
        </span>,
      );
    if (rv.cuts.B === l.seq)
      parts.push(
        <span key="cb" class="tag tag-cap-B">
          {capTag('B')} ({rangeText(l.seq, l.seq + 2)})
        </span>,
      );
    if (typeof l.answersSeq === 'number') {
      const on = sel === l.seq;
      parts.push(
        <button key="ans" type="button" class={`link-btn${on ? ' on' : ''}`} aria-pressed={on} onClick={() => setSel(on ? null : l.seq)}>
          {'\u{21B3}'} {l.answersSeq}번 질문에 대한 답
        </button>,
      );
    }
    if (l.kind === 'question') {
      const by = answeredBy.get(l.seq);
      if (by != null) {
        parts.push(
          <button key="q" type="button" class={`link-btn subtle${target === l.seq ? ' on' : ''}`} aria-pressed={target === l.seq} onClick={() => setSel(target === l.seq ? null : by)}>
            {by}번 줄이 이 질문에 답함
          </button>,
        );
      }
    }
    const a = inWindow(l.seq, rv.cuts.A, CUT_SIZE);
    const b = inWindow(l.seq, rv.cuts.B, CUT_SIZE);
    if (a || b) parts.push(<span key="sr" class="sr-only">{`${a ? 'A의 캡처' : ''}${a && b ? '와 ' : ''}${b ? 'B의 캡처' : ''}에 포함된 줄`}</span>);
    return parts.length ? <div class="line-extra">{parts}</div> : null;
  };

  return (
    <Panel title={`전체 원문 (${rv.lines.length}줄)`} id="full" className="reveal-transcript">
      <ul class="legend">
        <li>
          <span class="legend-swatch cap-A-swatch" aria-hidden="true" /> A의 캡처 = 실선 테두리
          {rv.cuts.A != null ? ` · 줄 ${rangeText(rv.cuts.A, rv.cuts.A + 2)}` : ' · 없음'}
        </li>
        <li>
          <span class="legend-swatch cap-B-swatch" aria-hidden="true" /> B의 캡처 = 점선 테두리
          {rv.cuts.B != null ? ` · 줄 ${rangeText(rv.cuts.B, rv.cuts.B + 2)}` : ' · 없음'}
        </li>
      </ul>
      <p class="muted small">‘↳’ 버튼을 누르면 그 선서 답이 실제로 답한 질문이 노란 테두리로 강조되고, 왼쪽에 연결선이 그려져요.</p>
      <div class="lines with-gutter reveal-lines" ref={ref} role="list" aria-label="전체 원문">
        {rv.lines.map((l) => {
          const a = inWindow(l.seq, rv.cuts.A, CUT_SIZE);
          const b = inWindow(l.seq, rv.cuts.B, CUT_SIZE);
          const cls = [
            a ? 'cap-A' : '',
            b ? 'cap-B' : '',
            a && rv.cuts.A === l.seq ? 'cap-A-start' : '',
            a && rv.cuts.A! + 2 === l.seq ? 'cap-A-end' : '',
            b && rv.cuts.B === l.seq ? 'cap-B-start' : '',
            b && rv.cuts.B! + 2 === l.seq ? 'cap-B-end' : '',
            target === l.seq ? 'link-target' : '',
            sel === l.seq ? 'link-source' : '',
          ]
            .filter(Boolean)
            .join(' ');
          // 캡처 소속을 줄마다 글자로도 표시 (색·테두리만으로 구별하지 않게). 낭독기용 설명은 extraFor의 sr-only 문장.
          const marks =
            a || b ? (
              <span class="cap-marks" aria-hidden="true">
                {a ? <span class="tag tag-cap-mark-A">A 캡처</span> : null}
                {b ? <span class="tag tag-cap-mark-B">B 캡처</span> : null}
              </span>
            ) : null;
          return <LineRow key={l.seq} line={l} characters={r.characters} className={cls} extra={extraFor(l)} marks={marks} role="listitem" />;
        })}
        <LinkCurve containerRef={ref} from={sel} to={target} deps={[rv.lines.length]} />
      </div>
    </Panel>
  );
}

function Truth({ r, rv }: { r: RoundView; rv: RevealView }) {
  return (
    <Panel title="쟁점의 진실" id="truth" className="truth-panel">
      <ul class="issue-truths">
        {(['A', 'B'] as Role[]).map((role) => (
          <li key={role} class={`issue-truth issue-${role} ${rv.truth[role] ? 'is-true' : 'is-false'}`}>
            <span class="issue-label">쟁점 {role}</span> <RoleBadge role={role} name={r.characters[role]} small /> ‘{r.issues[role]}’ →{' '}
            <strong class="truth">{truthMark(rv.truth[role])}</strong>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Scores({ view, r, rv }: { view: GameView; r: RoundView; rv: RevealView }) {
  const s = rv.score;
  return (
    <Panel title="판 점수" id="score" className="score-panel">
      <p class={`rank-note ${rv.ranked ? 'ok' : 'warn'}`}>{rankedText(rv.status, rv.ranked, rv.reason)}</p>
      {s ? (
        <>
          <div class="score-roles">
            {(['A', 'B'] as Role[]).map((role) => (
              <div key={role} class={`score-role score-${role}`}>
                <RoleBadge role={role} name={r.characters[role]} small />
                <span class="score-who">{nicknameOf(view, r.roles[role])}</span>
                <span class="score-num">{fmtScore(s.roles[role])}</span>
                <span class="muted small">/ 2 (유효표 평균)</span>
              </div>
            ))}
          </div>
          <h3 class="small-title">배심표 (유효표 {s.validBallots})</h3>
          <ul class="ballot-list">
            {rv.ballots.map((b) => (
              <li key={b.seatId} class="ballot-row">
                <span class="ballot-who">
                  {nicknameOf(view, b.seatId)}
                  {b.seatId === view.you.seatId ? <span class="me-tag">나</span> : null}
                </span>
                <span>
                  A: <strong>{VERDICT_LABEL[b.issueA]}</strong>
                </span>
                <span>
                  B: <strong>{VERDICT_LABEL[b.issueB]}</strong>
                </span>
                <span class="ballot-score">배심 점수 {fmtScore(s.jurors[b.seatId] ?? 0)}/2</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p class="muted">{rv.reason ? REASON_LABEL[rv.reason] : '점수가 없어요.'}</p>
      )}
    </Panel>
  );
}

function ApologyPanel({ view, r, rv }: { view: GameView; r: RoundView; rv: RevealView }) {
  const client = useClient();
  const myFirst = rv.myFirstApology;
  const [local, setLocal] = useState<Apology | null>(null);
  const current = local ?? rv.myRevisedApology ?? myFirst;
  const max = Math.max(1, ...APOLOGIES.map((a) => Math.max(rv.apologyFirst[a], rv.apologyRevised[a])));
  const roundIndex = r.index;
  const revise = (apology: Apology) => {
    setLocal(apology);
    void client.command('reviseApology', { apology }, { isStillValid: (v) => v.round?.stage === 'reveal' && v.round.index === roundIndex });
  };
  return (
    <Panel title="누가 사과해야 할까? (점수와 무관)" id="apology" className="apology-panel">
      <div class="tally" role="table" aria-label="사과표 집계">
        <div class="tally-row tally-head" role="row">
          <span role="columnheader">선택</span>
          <span role="columnheader">1차 (투표 때)</span>
          <span role="columnheader">원문 공개 후</span>
        </div>
        {APOLOGIES.map((a) => (
          <div key={a} class="tally-row" role="row">
            <span role="cell" class="tally-label">
              {apologyLabel(a, r.characters)}
            </span>
            <span role="cell" class="tally-cell">
              <span class="tally-bar first" style={{ width: `${(rv.apologyFirst[a] / max) * 100}%` }} aria-hidden="true" />
              <span class="tally-num">{rv.apologyFirst[a]}표</span>
            </span>
            <span role="cell" class="tally-cell">
              <span class="tally-bar revised" style={{ width: `${(rv.apologyRevised[a] / max) * 100}%` }} aria-hidden="true" />
              <span class="tally-num">
                {rv.apologyRevised[a]}표{rv.apologyRevised[a] !== rv.apologyFirst[a] ? (rv.apologyRevised[a] > rv.apologyFirst[a] ? ' \u{25B2}' : ' \u{25BC}') : ''}
              </span>
            </span>
          </div>
        ))}
      </div>
      {myFirst ? (
        <>
          <RadioGroup
            name="revise"
            legend="원문을 본 지금, 내 사과표 바꾸기"
            options={APOLOGIES.map((a) => ({ value: a, label: apologyLabel(a, r.characters) }))}
            value={current}
            onChange={revise}
            describedBy="revise-help"
          />
          <p id="revise-help" class="muted small">
            점수는 고정이에요. 사과표는 인상 비교에만 써요. (1차: {apologyLabel(myFirst, r.characters)})
          </p>
        </>
      ) : null}
    </Panel>
  );
}

export function Reveal({ view }: { view: GameView }) {
  const client = useClient();
  const r = view.round!;
  const rv = r.reveal!;
  const last = r.index + 1 >= view.settings.rounds;
  const host = canHostAct(view);
  const hostName = view.players.find((p) => p.isHost)?.nickname ?? '방장';
  const roundIndex = r.index;
  return (
    <div class="screen reveal">
      <ScreenTitle sub={`사건 ${r.index + 1}/${view.settings.rounds} · ${r.caseTitle}`}>원문 공개</ScreenTitle>
      <p class={`status-banner ${rv.ranked ? 'ok' : 'warn'}`} role="status">
        <strong>{rv.ranked ? '\u{2714} 순위 반영' : rv.status === 'practice' ? '연습 판' : '미완료'}</strong> — {rankedText(rv.status, rv.ranked, rv.reason)}
      </p>
      <div class="reveal-grid">
        <div class="col">
          <Truth r={r} rv={rv} />
          <RevealTranscript r={r} rv={rv} />
        </div>
        <div class="col">
          <Scores view={view} r={r} rv={rv} />
          <ApologyPanel view={view} r={r} rv={rv} />
          {rv.resources ? (
            <Panel title="자원 사용" id="resources" className="resources-panel">
              <ul class="resource-list">
                {(['A', 'B'] as Role[]).map((role) => (
                  <li key={role} class={`resource-row resource-${role}`}>
                    <RoleBadge role={role} name={r.characters[role]} small />
                    <span>
                      선서 질문 <strong>{rv.resources!.questionsAsked[role]}</strong>/5
                    </span>
                    <span>
                      연타 사용 <strong>{3 - rv.resources!.tokensLeft[role]}</strong>/3
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          <details class="panel details">
            <summary>질문 카드 (두 배역)</summary>
            {(['A', 'B'] as Role[]).map((role) => (
              <div key={role} class="question-cards-reveal">
                <h3 class="small-title">
                  <RoleBadge role={role} name={r.characters[role]} small /> 질문 카드
                </h3>
                <ul class="question-list">
                  {rv.questions[role].map((q) => (
                    <li key={q.id}>
                      <span aria-hidden="true">{'\u{2696} '}</span>
                      {q.text}
                      {q.neutral ? <span class="tag tag-neutral">중립</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </details>
          <details class="panel details">
            <summary>전체 사실표 ({rv.facts.length}개)</summary>
            <ul class="fact-list">
              {rv.facts.map((f) => (
                <li key={f.id} class={`fact${f.issue ? ` fact-issue issue-${f.issue}` : ''}`}>
                  <span class="fact-text">{f.text}</span>
                  {f.issue ? <span class="tag tag-issue">→ 쟁점 {f.issue}는 {f.value ? '참' : '거짓'}</span> : null}
                </li>
              ))}
            </ul>
          </details>
          <Panel className="next-panel">
            {host ? (
              <button
                type="button"
                class="btn btn-primary btn-large btn-block"
                onClick={() => void client.command('nextRound', {}, { isStillValid: (v) => v.round?.stage === 'reveal' && v.roundIndex === roundIndex })}
              >
                {last ? '최종 결과 보기' : '다음 사건'}
              </button>
            ) : (
              <p class="waiting">
                <span class="spinner" aria-hidden="true" /> {hostName}(방장)이 {last ? '최종 결과를 열' : '다음 사건을 시작할'} 때까지 기다려요.
              </p>
            )}
            {!view.you.isHost && view.hostActionsOpen ? <p class="muted small">방장이 끊겨 있어서 누구나 진행할 수 있어요.</p> : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}
