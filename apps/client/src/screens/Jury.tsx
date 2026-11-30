import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { GRACE_MS, JURY_MS } from '@de/devils-edit/client-safe';
import type { Apology, CutCardView, GameView, JurorJuryView, Role, RoleJuryView, Verdict } from '@de/devils-edit/client-safe';
import { axisSegments, gridRows, overlapOf, rangeText } from '../lib/cards';
import { VERDICT_LABEL, apologyLabel } from '../lib/format';
import { ConfirmDialog, Countdown, Dock, LineRow, Panel, RadioGroup, RoleBadge, ScreenTitle } from '../ui/common';
import { useClient, useOnChange, useRescueFocus, useServerNow } from '../ui/hooks';
import { CutPreview } from './Cut';

/** 줄 번호 축 요약: [줄 1 가려짐] [㉠ 2–4] [줄 5–10 가려짐] [㉡ 11–13] [이후 비공개] */
export function AxisStrip({ cards }: { cards: [CutCardView, CutCardView] }) {
  const left = cards[0].lines.map((l) => l.seq);
  const right = cards[1].lines.map((l) => l.seq);
  const segs = axisSegments(left, right);
  return (
    <div class="axis" role="list" aria-label="줄 번호 축">
      {segs.map((s, i) => {
        const n = s.to - s.from + 1;
        const text =
          s.kind === 'hidden'
            ? `줄 ${rangeText(s.from, s.to)} 가려짐`
            : s.kind === 'both'
              ? `${cards[0].label}${cards[1].label} 겹침 ${rangeText(s.from, s.to)}`
              : `${s.kind === 'left' ? cards[0].label : cards[1].label} ${rangeText(s.from, s.to)}`;
        return (
          <span key={i} role="listitem" class={`axis-seg axis-${s.kind}`} style={{ flexGrow: String(Math.min(n, 6)) }}>
            {text}
          </span>
        );
      })}
      <span role="listitem" class="axis-seg axis-unknown">
        이후 비공개
      </span>
    </div>
  );
}

/** 두 장을 줄 번호 축에 맞춰 나란히(넓은 화면) 또는 위아래(좁은 화면)로 */
export function JuryCards({ cards, overlapSeqs, characters }: { cards: [CutCardView, CutCardView]; overlapSeqs: number[]; characters: { A: string; B: string } }) {
  const left = cards[0].lines.map((l) => l.seq);
  const right = cards[1].lines.map((l) => l.seq);
  const overlap = new Set(overlapSeqs.length ? overlapSeqs : overlapOf(left, right));
  const rows = gridRows(left, right);
  const rowOf = new Map<string, number>();
  rows.forEach((row, i) => rowOf.set(row.type === 'line' ? `l${row.seq}` : `g${row.from}`, i + 2)); // 1행은 머리글
  const span = (card: CutCardView) => {
    const a = rowOf.get(`l${card.lines[0]?.seq}`) ?? 2;
    const b = rowOf.get(`l${card.lines[card.lines.length - 1]?.seq}`) ?? a;
    return `${a} / ${b + 1}`;
  };
  const other = (i: 0 | 1) => cards[i === 0 ? 1 : 0].label;
  return (
    <div class="jury-cards" style={{ gridTemplateRows: `auto repeat(${rows.length}, auto)` }}>
      {cards.map((card, i) => (
        <Fragment key={card.label}>
          <div class={`cut-card-head col-${i}`} style={{ gridColumn: String(i + 1), gridRow: '1' }}>
            <span class="card-label">{card.label}</span>
            <span class="muted small">줄 {rangeText(card.lines[0]?.seq ?? 0, card.lines[card.lines.length - 1]?.seq ?? 0)}</span>
          </div>
          <div class={`cut-card col-${i}`} style={{ gridColumn: String(i + 1), gridRow: span(card) }} role="list" aria-label={`${card.label} 장, 줄 ${rangeText(card.lines[0]?.seq ?? 0, card.lines[card.lines.length - 1]?.seq ?? 0)}`}>
            {card.lines.map((l) => (
              <LineRow
                key={l.seq}
                line={l}
                characters={characters}
                role="listitem"
                className={overlap.has(l.seq) ? 'overlap' : ''}
                extra={
                  overlap.has(l.seq) ? (
                    <span class="tag tag-overlap">
                      <span aria-hidden="true">{'\u{21C4}'}</span> 겹침 · {other(i as 0 | 1)}의 {l.seq}번과 같은 줄
                    </span>
                  ) : null
                }
              />
            ))}
          </div>
        </Fragment>
      ))}
      {rows
        .filter((row) => row.type === 'gap')
        .map((g) =>
          g.type === 'gap' ? (
            <div key={`g${g.from}`} class="gap-band" style={{ gridColumn: '1 / -1', gridRow: String(rowOf.get(`g${g.from}`)) }} role="note">
              <span aria-hidden="true">{'\u{22EE} '}</span>두 장 사이 줄 {rangeText(g.from, g.to)} 가려짐 <span class="muted small">(내용 비공개)</span>
            </div>
          ) : null,
        )}
    </div>
  );
}

function VotedBox() {
  const ref = useRescueFocus<HTMLDivElement>();
  return (
    <div class="locked-box" role="status" ref={ref} tabIndex={-1}>
      <strong>
        <span aria-hidden="true">{'\u{1F512}'}</span> 제출 완료
      </strong>{' '}
      — 바꿀 수 없어요. (사과표만 원문 공개 뒤에 바꿀 수 있어요.)
    </div>
  );
}

function BallotForm({ view, j, now }: { view: GameView; j: JurorJuryView; now: number }) {
  const client = useClient();
  const r = view.round!;
  const [a, setA] = useState<Verdict | null>(null);
  const [b, setB] = useState<Verdict | null>(null);
  const [ap, setAp] = useState<Apology | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const mine = j.myBallot;
  const complete = a !== null && b !== null && ap !== null;
  // 마감 임박 한 번 알림 (아직 안 냈을 때만)
  const urgent = !mine && j.deadline - now > 0 && j.deadline - now <= 10_000;
  useOnChange(urgent, (v) => {
    if (v) client.announce(`배심 마감 ${Math.ceil((j.deadline - now) / 1000)}초 전이에요. 아직 투표를 제출하지 않았어요.`);
  });
  const verdictOptions = (['true', 'false', 'hold'] as Verdict[]).map((v) => ({
    value: v,
    label: v === 'true' ? '참 \u{2714}' : v === 'false' ? '거짓 \u{2718}' : '판단 보류 \u{2014}',
  }));
  const apologyOptions = (['A', 'B', 'both', 'hold'] as Apology[]).map((v) => ({ value: v, label: apologyLabel(v, r.characters) }));

  if (mine) {
    return (
      <Panel title="내 비밀 투표" id="ballot" className="ballot locked">
        <VotedBox />
        <ul class="ballot-summary">
          <li>
            쟁점 A ‘{r.issues.A}’: <strong>{VERDICT_LABEL[mine.issueA]}</strong>
          </li>
          <li>
            쟁점 B ‘{r.issues.B}’: <strong>{VERDICT_LABEL[mine.issueB]}</strong>
          </li>
          <li>
            누가 사과?: <strong>{apologyLabel(mine.apology, r.characters)}</strong>
          </li>
        </ul>
        <p class="muted small">
          제출 {j.submittedCount}/{j.jurorCount} · 모두 내면 바로 원문이 공개돼요.
        </p>
      </Panel>
    );
  }

  const send = async () => {
    if (!complete) return;
    setConfirm(false);
    setSending(true);
    await client.command(
      'submitBallot',
      { issueA: a!, issueB: b!, apology: ap! },
      { isStillValid: (v) => v.round?.stage === 'jury' && v.round.jury?.kind === 'juror' && v.round.jury.myBallot === null },
    );
    setSending(false);
  };

  return (
    <Panel title="비밀 투표" id="ballot" className="ballot">
      <RadioGroup
        name="issueA"
        legend={
          <>
            <span class="issue-label">쟁점 A</span> <RoleBadge role="A" name={r.characters.A} small /> ‘{r.issues.A}’
          </>
        }
        options={verdictOptions}
        value={a}
        onChange={setA}
      />
      <RadioGroup
        name="issueB"
        legend={
          <>
            <span class="issue-label">쟁점 B</span> <RoleBadge role="B" name={r.characters.B} small /> ‘{r.issues.B}’
          </>
        }
        options={verdictOptions}
        value={b}
        onChange={setB}
      />
      <RadioGroup name="apology" legend={<strong>이 두 장만 보면 누가 사과해야 할까?</strong>} options={apologyOptions} value={ap} onChange={setAp} describedBy="apology-help" />
      <p id="apology-help" class="muted small">
        사과표는 점수와 관계없어요. 쟁점은 맞히면 1점씩, 보류는 0점.
      </p>
      {/* 배심은 1단(< 1000px)이면 투표 막대가 두 장 아래로 밀리므로 그때도 하단 고정 */}
      <Dock label="투표 제출" fixedQuery="(max-width: 999px), (max-height: 520px)">
        <div class="dock-main">
          <span class={`dock-time${urgent ? ' urgent' : ''}`} aria-hidden="true">
            <span class="dock-time-label">{urgent ? '곧 마감' : '배심'}</span>
            <span class="dock-time-num">{Math.max(0, Math.ceil((j.deadline - now) / 1000))}초</span>
          </span>
          <button type="button" class="btn btn-primary btn-large btn-block" disabled={!complete || sending} onClick={() => setConfirm(true)} aria-describedby="ballot-reason">
            {sending ? '제출하는 중…' : complete ? '투표 제출' : '세 항목을 모두 고르세요'}
          </button>
        </div>
        <p id="ballot-reason" class="field-help dock-reason">
          {complete ? `제출 ${j.submittedCount}/${j.jurorCount} · 제출하면 바꿀 수 없어요` : `아직 고르지 않은 항목: ${[a === null ? '쟁점 A' : '', b === null ? '쟁점 B' : '', ap === null ? '사과표' : ''].filter(Boolean).join(', ')}`}
        </p>
      </Dock>
      <ConfirmDialog open={confirm} title="이대로 제출할까요?" confirmLabel="제출" onConfirm={() => void send()} onCancel={() => setConfirm(false)}>
        <ul class="ballot-summary">
          <li>쟁점 A: {a ? VERDICT_LABEL[a] : '?'}</li>
          <li>쟁점 B: {b ? VERDICT_LABEL[b] : '?'}</li>
          <li>누가 사과?: {ap ? apologyLabel(ap, r.characters) : '?'}</li>
        </ul>
        <p>제출하면 바꿀 수 없어요. (사과표만 원문 공개 뒤에 바꿀 수 있어요.)</p>
      </ConfirmDialog>
    </Panel>
  );
}

export function JuryJuror({ view }: { view: GameView }) {
  const r = view.round!;
  const j = r.jury as JurorJuryView;
  const now = useServerNow(500);
  return (
    <div class="screen jury">
      <ScreenTitle sub={`${r.caseTitle} · 비밀 배심`}>이 두 장만 보고 판단하세요</ScreenTitle>
      <div class="jury-status">
        <Countdown deadline={j.deadline} now={now} label={j.graceUsed ? '추가 유예 남은 시간' : '배심 남은 시간'} total={j.graceUsed ? GRACE_MS : JURY_MS} urgentMs={10_000} />
        <p class="small">
          {j.graceUsed ? <span class="tag tag-warn">유예 30초 사용 중 (1회뿐)</span> : null} 제출 <strong>{j.submittedCount}/{j.jurorCount}</strong>
        </p>
      </div>
      <div class="jury-grid">
        <Panel title="두 장" id="cards" className="cards-panel">
          <p class="muted small">
            좌우 순서는 섞여 있어요. <span aria-hidden="true">{'\u{2696}'}</span> 선서 답은 그 사람이 받은 가장 오래된 질문에 답한 거예요. 겹치는 줄은 같은 번호로 연결돼요.
          </p>
          <AxisStrip cards={j.cards} />
          <JuryCards cards={j.cards} overlapSeqs={j.overlapSeqs} characters={r.characters} />
        </Panel>
        <BallotForm view={view} j={j} now={now} />
      </div>
    </div>
  );
}

export function JuryRole({ view }: { view: GameView }) {
  const r = view.round!;
  const j = r.jury as RoleJuryView;
  const me = r.myRole as Role;
  const opp: Role = me === 'A' ? 'B' : 'A';
  const now = useServerNow(500);
  return (
    <div class="screen jury-role">
      <ScreenTitle sub={`${r.caseTitle} · 비밀 배심`}>배심원이 투표하는 중</ScreenTitle>
      <Panel className="panel-accent wait-panel">
        <p class="wait-big">
          <span class="spinner" aria-hidden="true" /> 투표 <strong>{j.submittedCount}/{j.jurorCount}</strong>
        </p>
        <Countdown deadline={j.deadline} now={now} label={j.graceUsed ? '추가 유예 남은 시간' : '배심 남은 시간'} total={j.graceUsed ? GRACE_MS : JURY_MS} urgentMs={10_000} />
        {j.graceUsed ? <p class="small">아직 안 낸 배심원이 있어 30초 유예를 한 번 줬어요.</p> : null}
      </Panel>
      <div class="two-col">
        <Panel title={<>내 캡처 <RoleBadge role={me} name={r.characters[me]} me small /></>} id="mine">
          <CutPreview lines={j.lines} start={j.cuts[me]} characters={r.characters} title={`줄 ${rangeText(j.cuts[me], j.cuts[me] + 2)}`} />
        </Panel>
        <Panel title={<>상대 캡처 <RoleBadge role={opp} name={r.characters[opp]} small /></>} id="theirs">
          <CutPreview lines={j.lines} start={j.cuts[opp]} characters={r.characters} title={`줄 ${rangeText(j.cuts[opp], j.cuts[opp] + 2)}`} />
        </Panel>
      </div>
      <p class="muted">배심원에게는 두 장이 섞인 순서(㉠/㉡)로, 누가 고른 장인지 모르게 보여요.</p>
    </div>
  );
}
