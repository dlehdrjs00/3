/**
 * 공방 작성기: 줄 1 / 줄 2(연타), 각 줄 종류(선서 답 / 질문 카드 / 자유 입력).
 * 내 턴이 아니어도 초안을 쓸 수 있고, 제출은 내 턴에만 된다.
 * IME 조합 중(compositionstart~end, isComposing, keyCode 229)에는 Enter로 보내지 않는다.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { FREE_LINE_MAX } from '@de/devils-edit/client-safe';
import type { QuestionCardView, RoleDebateView } from '@de/devils-edit/client-safe';
import { MODE_LABEL, emptyDraft, evaluateDraft, submitGate, type Draft, type DraftEval, type LineDraft, type LineEval, type LineMode } from '../lib/composer';
import { useClient, useClientState } from '../ui/hooks';

const MODES: LineMode[] = ['answer', 'question', 'free'];

function isImeEnter(e: KeyboardEvent, composing: boolean): boolean {
  return composing || e.isComposing || e.keyCode === 229;
}

function LineEditor({
  idx,
  draft,
  ev,
  cards,
  neutralId,
  onChange,
  onEnter,
  inputRef,
}: {
  idx: 0 | 1;
  draft: LineDraft;
  ev: LineEval;
  cards: QuestionCardView[];
  neutralId: string;
  onChange: (d: LineDraft) => void;
  onEnter: () => void;
  inputRef?: (el: HTMLInputElement | null) => void;
}) {
  const composing = useRef(false);
  const name = `line${idx + 1}`;
  const disabledReasons = ev.options.filter((o) => !o.enabled && o.reason);
  const reasonId = `${name}-reasons`;
  return (
    <fieldset class={`line-editor mode-${ev.mode}`}>
      <legend class="line-editor-legend">
        줄 {idx + 1}
        {ev.forced ? <span class="tag tag-forced">고정: {MODE_LABEL[ev.mode]}</span> : null}
      </legend>
      <div class="mode-switch" role="radiogroup" aria-label={`줄 ${idx + 1} 종류`} aria-describedby={disabledReasons.length ? reasonId : undefined}>
        {MODES.map((m) => {
          const opt = ev.options.find((o) => o.mode === m)!;
          const id = `${name}-mode-${m}`;
          const checked = ev.mode === m;
          return (
            <label key={m} for={id} class={`mode-pill${checked ? ' checked' : ''}${opt.enabled ? '' : ' disabled'}`}>
              <input
                type="radio"
                id={id}
                name={`${name}-mode`}
                value={m}
                checked={checked}
                disabled={!opt.enabled}
                onChange={() => onChange({ ...draft, mode: m })}
              />
              <span class="mode-pill-text">
                {m !== 'free' ? <span aria-hidden="true">{'\u{2696} '}</span> : null}
                {MODE_LABEL[m]}
              </span>
            </label>
          );
        })}
      </div>
      {disabledReasons.length ? (
        <ul class="reasons" id={reasonId}>
          {disabledReasons.map((o) => (
            <li key={o.mode}>
              <span class="reason-mode">{MODE_LABEL[o.mode]} 불가:</span> {o.reason}
            </li>
          ))}
        </ul>
      ) : null}

      {ev.mode === 'answer' ? (
        <div class="answer-preview">
          {ev.answerPreview ? (
            <>
              <span class="muted small">서버가 사실표대로 쓰는 선서 답</span>
              <div>
                ‘{ev.answerPreview.text}’ <span aria-hidden="true">{'\u{2192}'}</span>
                <span class="sr-only">에 대한 답:</span> <strong class="answer-word">{ev.answerPreview.answer}</strong>
              </div>
            </>
          ) : (
            <span class="field-help warn">{ev.error ?? '답할 질문이 없어요.'}</span>
          )}
        </div>
      ) : null}

      {ev.mode === 'question' ? (
        <div class="question-pick" role="radiogroup" aria-label={`줄 ${idx + 1} 질문 카드`}>
          {cards.map((q) => {
            const id = `${name}-q-${q.id}`;
            const checked = draft.questionId === q.id;
            return (
              <label key={q.id} for={id} class={`qpick${checked ? ' checked' : ''}${ev.questionEnabled ? '' : ' disabled'}`}>
                <input
                  type="radio"
                  id={id}
                  name={`${name}-q`}
                  value={q.id}
                  checked={checked}
                  disabled={!ev.questionEnabled}
                  onChange={() => onChange({ ...draft, mode: 'question', questionId: q.id })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onEnter();
                    }
                  }}
                />
                <span class="qpick-mark" aria-hidden="true" />
                <span class="qpick-text">{q.text}</span>
                {q.neutral || q.id === neutralId ? <span class="tag tag-neutral">중립</span> : null}
              </label>
            );
          })}
          {ev.error ? <p class={`field-help${ev.soft ? '' : ' error'}`}>{ev.error}</p> : null}
        </div>
      ) : null}

      {ev.mode === 'free' ? (
        <div class="free-input">
          <label for={`${name}-text`} class="sr-only">
            줄 {idx + 1} 자유 입력 ({FREE_LINE_MAX}자)
          </label>
          <div class="free-row">
            <input
              id={`${name}-text`}
              ref={inputRef}
              class={`input${ev.error && !ev.soft ? ' invalid' : ''}`}
              type="text"
              enterKeyHint="send"
              autoComplete="off"
              placeholder="변명·도발·거짓말도 가능 (선서 아님)"
              value={draft.text}
              aria-invalid={ev.error && !ev.soft ? true : undefined}
              aria-describedby={`${name}-count ${name}-err`}
              onInput={(e) => onChange({ ...draft, mode: 'free', text: e.currentTarget.value })}
              onCompositionStart={() => {
                composing.current = true;
              }}
              onCompositionEnd={(e) => {
                composing.current = false;
                onChange({ ...draft, mode: 'free', text: e.currentTarget.value });
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                if (isImeEnter(e, composing.current)) return; // 조합 중 Enter는 글자 확정용
                e.preventDefault();
                onEnter();
              }}
            />
            <span id={`${name}-count`} class={`counter${ev.length > ev.max ? ' over' : ''}`} aria-label={`${ev.length}자 / ${ev.max}자`}>
              {ev.length}/{ev.max}
            </span>
          </div>
          <p id={`${name}-err`} class={`field-help${ev.error && !ev.soft ? ' error' : ''}`} aria-live="polite">
            {ev.error && !ev.soft ? ev.error : '공백·부호 포함, 줄바꿈 불가'}
          </p>
        </div>
      ) : null}
    </fieldset>
  );
}

export function Composer({ d, now, cards }: { d: RoleDebateView; now: number; cards: QuestionCardView[] }) {
  const client = useClient();
  const fixtureDraft = useClientState((s) => s.fixtureDraft);
  const [draft, setDraft] = useState<Draft>(() => fixtureDraft ?? emptyDraft());
  const [sending, setSending] = useState(false);
  const [justSent, setJustSent] = useState<number | null>(null);
  const line2Ref = useRef<HTMLInputElement | null>(null);
  const c = d.composer;
  const ev: DraftEval = evaluateDraft(draft, { c, myQuestions: cards, myQueue: d.myQueue });
  const gate = submitGate(ev, c, { now, startedAt: d.startedAt, turnDeadline: d.turnDeadline, sending });

  // 다른 턴으로 넘어가면 '방금 보냄' 표시 해제
  useEffect(() => {
    if (justSent !== null && justSent !== d.turnIndex) setJustSent(null);
  }, [d.turnIndex, justSent]);

  const submit = async () => {
    if (!gate.enabled || !ev.inputs) {
      if (gate.reason) client.announce(gate.reason);
      return;
    }
    const turnIndex = d.turnIndex;
    const sentDraft = draft;
    setSending(true);
    const outcome = await client.command(
      'submitTurn',
      { turnIndex, lines: ev.inputs },
      {
        isStillValid: (v) => {
          const nd = v.round?.debate;
          if (!nd || nd.kind !== 'role' || v.round?.stage !== 'debate') return false;
          if (nd.turnIndex !== turnIndex || !nd.composer.isMyTurn || nd.composer.submitted) return false;
          return evaluateDraft(sentDraft, { c: nd.composer, myQuestions: cards, myQueue: nd.myQueue }).ok;
        },
      },
    );
    setSending(false);
    if (outcome === 'accepted') {
      setDraft(emptyDraft());
      setJustSent(turnIndex);
      client.announce('이번 턴 제출 완료.');
    }
  };

  const setLine = (i: 0 | 1, ld: LineDraft) => {
    const lines: [LineDraft, LineDraft] = [...draft.lines] as [LineDraft, LineDraft];
    lines[i] = ld;
    setDraft({ ...draft, lines });
  };

  const onEnter = (i: 0 | 1) => {
    if (gate.enabled && ev.ok) {
      void submit();
    } else if (i === 0 && ev.burst && line2Ref.current) {
      line2Ref.current.focus();
    } else if (gate.reason || ev.blockReason) {
      client.announce(gate.reason ?? ev.blockReason ?? '');
    }
  };

  const locked = gate.locked || (justSent === d.turnIndex && c.isMyTurn);
  const secs = Math.max(0, Math.ceil((d.turnDeadline - now) / 1000));

  return (
    <section class={`composer${locked ? ' locked' : ''}${c.isMyTurn ? ' my-turn' : ''}`} aria-labelledby="composer-h">
      <div class="composer-head">
        <h2 id="composer-h" class="panel-title">
          작성기
        </h2>
        <span class={`turn-chip${c.isMyTurn ? ' mine' : ''}`}>{c.isMyTurn ? '지금 내 턴' : '초안 쓰는 중'}</span>
      </div>

      {locked ? (
        <div class="locked-box" role="status">
          <strong>{'\u{2714}'} 이번 턴 제출 완료</strong> — 다음 턴은 {secs}초 후
          <p class="muted small">다음 내 턴 초안은 상대 턴이 열리면 다시 쓸 수 있어요.</p>
        </div>
      ) : (
        <>
          {c.mustAskQuestion ? (
            <p class="hint hint-strong">
              아직 질문을 하지 않았어요. 이번 첫 줄은 선서 질문이에요. 시간이 다 되면 중립 질문 ‘{cards.find((q) => q.id === c.neutralQuestionId)?.text ?? '?'}’이 자동으로 나가요.
            </p>
          ) : null}
          {c.mustAnswerFirst ? <p class="hint hint-strong">밀린 질문이 {c.myQueueLength}개 있어요. 첫 줄은 가장 오래된 질문의 선서 답이에요.</p> : null}

          <div class="burst-row">
            <label class={`switch${ev.burstEnabled ? '' : ' disabled'}`} for="burst-toggle">
              <input
                id="burst-toggle"
                type="checkbox"
                role="switch"
                checked={ev.burst}
                aria-checked={ev.burst}
                disabled={!ev.burstEnabled}
                aria-describedby="burst-help"
                onChange={(e) => setDraft({ ...draft, burst: e.currentTarget.checked })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (ev.burstEnabled) setDraft({ ...draft, burst: !draft.burst });
                  }
                }}
              />
              <span class="switch-track" aria-hidden="true">
                <span class="switch-thumb" />
              </span>
              <span class="switch-text">연타 (줄 2 추가)</span>
            </label>
            <span id="burst-help" class={`field-help${ev.burstEnabled ? '' : ' warn'}`}>
              {ev.burstEnabled ? `토큰 1개 사용 · 남은 토큰 ${c.tokensLeft}개` : ev.burstReason}
            </span>
          </div>

          {ev.lines.map((le) => (
            <LineEditor
              key={le.index}
              idx={le.index}
              draft={draft.lines[le.index]}
              ev={le}
              cards={cards}
              neutralId={c.neutralQuestionId}
              onChange={(ld) => setLine(le.index, ld)}
              onEnter={() => onEnter(le.index)}
              inputRef={le.index === 1 ? (el) => (line2Ref.current = el) : undefined}
            />
          ))}

          <div class="submit-row">
            <button type="button" class="btn btn-primary btn-large btn-block" disabled={!gate.enabled} aria-describedby="submit-reason" onClick={() => void submit()}>
              {gate.label}
            </button>
            <p id="submit-reason" class={`field-help${gate.reason && c.isMyTurn ? ' warn' : ''}`} aria-live="polite">
              {gate.reason ?? `이번 턴 질문 ${ev.questionsUsed}개 · 남은 질문 ${c.questionsLeft}/5`}
            </p>
          </div>
          <p class="muted small">모든 줄은 서버가 번호를 매기고 바꿀 수 없어요. Enter로 제출 (한글 조합 중에는 보내지 않아요).</p>
        </>
      )}
    </section>
  );
}
