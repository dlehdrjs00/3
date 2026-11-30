import { useMemo, useState } from 'preact/hooks';
import { CUT_MS, CUT_SIZE, GRACE_MS } from '@de/devils-edit/client-safe';
import type { GameView, JurorWaitCutView, Role, RoleCutView } from '@de/devils-edit/client-safe';
import { inWindow, rangeText } from '../lib/cards';
import { ConfirmDialog, Countdown, LineRow, Panel, RoleBadge, ScreenTitle } from '../ui/common';
import { useClient, useServerNow } from '../ui/hooks';

function invalidReason(start: number, total: number): string {
  if (start + CUT_SIZE - 1 > total) return '끝에서는 연속 3줄을 만들 수 없어요';
  return '두 사람의 말이 모두 들어가야 해요';
}

export function CutPreview({ lines, start, characters, title }: { lines: RoleCutView['lines']; start: number | null; characters: { A: string; B: string }; title: string }) {
  const win = start == null ? [] : lines.filter((l) => inWindow(l.seq, start, CUT_SIZE));
  return (
    <div class="cut-card preview">
      <div class="cut-card-head">{title}</div>
      {win.length ? (
        win.map((l) => <LineRow key={l.seq} line={{ seq: l.seq, speaker: l.speaker, kind: l.kind, text: l.text, sworn: l.sworn }} characters={characters} />)
      ) : (
        <p class="muted">시작 줄을 고르면 여기에 미리 보여요.</p>
      )}
    </div>
  );
}

export function CutRole({ view }: { view: GameView }) {
  const client = useClient();
  const r = view.round!;
  const c = r.cut as RoleCutView;
  const me = r.myRole as Role;
  const now = useServerNow(500);
  const valid = useMemo(() => new Set(c.validStarts), [c.validStarts]);
  const sealed = c.mySeal !== null;
  const [selected, setSelected] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(c.validStarts[0] ?? null);
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const shown = sealed ? c.mySeal : selected;

  const move = (dir: 1 | -1) => {
    const list = c.validStarts;
    if (!list.length) return;
    const cur = active ?? list[0]!;
    const i = list.indexOf(cur);
    const next = list[Math.max(0, Math.min(list.length - 1, (i < 0 ? 0 : i) + dir))]!;
    setActive(next);
    document.getElementById(`cut-opt-${next}`)?.scrollIntoView({ block: 'nearest' });
  };

  const choose = (s: number) => {
    if (sealed || !valid.has(s)) return;
    setSelected(s);
    setActive(s);
  };

  const seal = async () => {
    if (selected == null) return;
    setConfirm(false);
    setSending(true);
    const start = selected;
    await client.command('sealCut', { start }, { isStillValid: (v) => v.round?.stage === 'cut' && v.round.cut?.kind === 'role' && v.round.cut.mySeal === null && v.round.cut.validStarts.includes(start) });
    setSending(false);
  };

  return (
    <div class="screen cut">
      <ScreenTitle sub={`${r.caseTitle} · 발췌 잠금`}>캡처할 연속 3줄 고르기</ScreenTitle>
      <div class="cut-status">
        <Countdown deadline={c.deadline} now={now} label={c.graceUsed ? '추가 유예 남은 시간' : '발췌 남은 시간'} total={c.graceUsed ? GRACE_MS : CUT_MS} urgentMs={8000} />
        <p class="small">
          {c.graceUsed ? <span class="tag tag-warn">유예 30초 사용 중 (1회뿐)</span> : null} 상대:{' '}
          <strong>{c.opponentSealed ? '\u{2714} 봉인 완료' : '\u{2026} 아직 고르는 중'}</strong> · 나: <strong>{sealed ? '\u{2714} 봉인 완료' : '고르는 중'}</strong>
        </p>
      </div>
      <div class="cut-grid">
        <Panel title="원문에서 시작 줄 고르기" id="pick">
          <p class="muted small">
            {sealed
              ? `봉인했어요: 줄 ${rangeText(c.mySeal!, c.mySeal! + 2)}. 더는 바꿀 수 없어요.`
              : '시작 줄을 누르면 그 줄부터 3줄이 캡처돼요. 키보드: ↑↓로 이동, Enter로 선택. 고를 수 있는 시작 줄에만 ○ 표시가 있어요.'}
          </p>
          <div
            class={`lines cut-list${sealed ? ' sealed' : ''}`}
            role="listbox"
            tabIndex={sealed ? -1 : 0}
            aria-label="캡처 시작 줄"
            aria-disabled={sealed || undefined}
            aria-activedescendant={!sealed && active != null ? `cut-opt-${active}` : undefined}
            onKeyDown={(e) => {
              if (sealed) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                move(1);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                move(-1);
              } else if (e.key === 'Home') {
                e.preventDefault();
                if (c.validStarts.length) setActive(c.validStarts[0]!);
              } else if (e.key === 'End') {
                e.preventDefault();
                if (c.validStarts.length) setActive(c.validStarts[c.validStarts.length - 1]!);
              } else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (active != null) choose(active);
              }
            }}
          >
            {c.lines.map((l) => {
              const isStart = valid.has(l.seq);
              const inSel = inWindow(l.seq, shown, CUT_SIZE);
              const isSelStart = shown === l.seq;
              return (
                <div
                  key={l.seq}
                  id={`cut-opt-${l.seq}`}
                  role="option"
                  aria-selected={isSelStart}
                  aria-disabled={!isStart || sealed}
                  class={`cut-opt${isStart ? ' can-start' : ' no-start'}${inSel ? ' in-window' : ''}${isSelStart ? ' win-start' : ''}${active === l.seq && !sealed ? ' active' : ''}`}
                  onClick={() => choose(l.seq)}
                  title={isStart ? `${l.seq}번 줄부터 3줄` : invalidReason(l.seq, c.lines.length)}
                >
                  <span class={`cut-mark ${isSelStart ? 'sel' : isStart ? 'can' : 'none'}`} aria-hidden="true" />
                  <LineRow
                    line={l}
                    characters={r.characters}
                    myRole={me}
                    extra={isSelStart ? <span class="tag tag-capture">캡처 {rangeText(l.seq, l.seq + 2)}</span> : null}
                  />
                  {!isStart ? <span class="sr-only">{`시작 줄로 고를 수 없음: ${invalidReason(l.seq, c.lines.length)}`}</span> : null}
                </div>
              );
            })}
          </div>
        </Panel>
        <div class="col">
          <Panel title="미리보기" id="preview">
            <p class="muted small">배심원에게는 줄 번호·화자·선서 여부·원문만 보여요. 누가 고른 장인지는 숨겨요.</p>
            <CutPreview lines={c.lines} start={shown} characters={r.characters} title={shown != null ? `내 캡처 · 줄 ${rangeText(shown, shown + 2)}` : '내 캡처'} />
            {sealed ? (
              <div class="locked-box" role="status">
                <strong>{'\u{1F512}'} 봉인 완료</strong> — 상대 봉인을 기다려요. {c.opponentSealed ? '상대도 봉인했어요.' : ''}
              </div>
            ) : (
              <>
                <button type="button" class="btn btn-primary btn-large btn-block" disabled={selected == null || sending} onClick={() => setConfirm(true)}>
                  {sending ? '봉인하는 중…' : selected == null ? '시작 줄을 고르세요' : `줄 ${rangeText(selected, selected + 2)} 봉인`}
                </button>
                <p class="muted small">같은 창을 골라도 돼요. 선택하는 동안 상대 선택은 보이지 않아요.</p>
              </>
            )}
          </Panel>
          <p class="small muted">
            나: <RoleBadge role={me} name={r.characters[me]} me small />
          </p>
        </div>
      </div>
      <ConfirmDialog open={confirm} title="이 3줄을 봉인할까요?" confirmLabel="봉인" onConfirm={() => void seal()} onCancel={() => setConfirm(false)}>
        <p>봉인하면 바꿀 수 없어요.</p>
        <CutPreview lines={c.lines} start={selected} characters={r.characters} title={selected != null ? `줄 ${rangeText(selected, selected + 2)}` : ''} />
      </ConfirmDialog>
    </div>
  );
}

export function CutJuror({ view }: { view: GameView }) {
  const r = view.round!;
  const c = r.cut as JurorWaitCutView;
  const now = useServerNow(500);
  return (
    <div class="screen cut-juror">
      <ScreenTitle sub={`${r.caseTitle} · 발췌 잠금`}>캡처 봉인 대기</ScreenTitle>
      <Panel className="panel-accent wait-panel">
        <p class="wait-big">
          <span class="spinner" aria-hidden="true" /> 두 배역이 캡처를 고르는 중
        </p>
        <p class="seal-count" aria-live="polite">
          봉인 <strong>{c.sealedCount}/2</strong>
        </p>
        <Countdown deadline={c.deadline} now={now} label={c.graceUsed ? '추가 유예 남은 시간' : '발췌 남은 시간'} total={c.graceUsed ? GRACE_MS : CUT_MS} urgentMs={8000} />
        {c.graceUsed ? <p class="small">한 명이 아직이라 30초 유예를 한 번 줬어요.</p> : null}
        <p class="muted">둘 다 봉인하면 바로 비밀 배심이 시작돼요. 두 장은 좌우가 섞여서 ㉠/㉡로 보여요.</p>
      </Panel>
    </div>
  );
}
