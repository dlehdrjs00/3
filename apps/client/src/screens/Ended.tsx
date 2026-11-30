import type { GameView } from '@de/devils-edit/client-safe';
import { STATUS_LABEL, canHostAct, fmtScore, nicknameOf, REASON_LABEL } from '../lib/format';
import { Panel, RoleBadge, ScreenTitle } from '../ui/common';
import { useClient } from '../ui/hooks';

export function Ended({ view }: { view: GameView }) {
  const client = useClient();
  const host = canHostAct(view);
  const sorted = [...view.players].sort((a, b) => b.total - a.total || a.nickname.localeCompare(b.nickname, 'ko'));
  let rank = 0;
  let prev: number | null = null;
  const ranked = sorted.map((p, i) => {
    if (prev === null || Math.abs(p.total - prev) > 1e-9) rank = i + 1;
    prev = p.total;
    return { p, rank };
  });
  return (
    <div class="screen ended">
      <ScreenTitle sub={`${view.history.length}판 완료`}>최종 결과</ScreenTitle>
      <div class="two-col">
        <Panel title="순위표" id="standings">
          <ol class="standings">
            {ranked.map(({ p, rank }) => (
              <li key={p.seatId} class={`standing${rank === 1 ? ' first' : ''}`}>
                <span class="standing-rank">
                  {rank === 1 ? <span aria-hidden="true">{'\u{1F3C6} '}</span> : null}
                  {rank}위
                </span>
                <span class="standing-name">
                  {p.nickname}
                  {p.seatId === view.you.seatId ? <span class="me-tag">나</span> : null}
                </span>
                <span class="standing-total">{fmtScore(p.total)}점</span>
              </li>
            ))}
          </ol>
          <p class="muted small">순위 반영 판의 점수만 더했어요. 배역은 판 점수(0~2), 배심원은 맞힌 쟁점 수(0~2).</p>
        </Panel>
        <Panel title="판마다 기록" id="history">
          <ol class="history">
            {view.history.map((h) => (
              <li key={h.index} class={`history-item status-${h.status}`}>
                <div class="history-head">
                  <strong>
                    {h.index + 1}판 · {h.caseTitle}
                  </strong>
                  <span class={`tag ${h.ranked ? 'tag-ok' : 'tag-warn'}`}>{h.ranked ? '순위 반영' : STATUS_LABEL[h.status]}</span>
                </div>
                <div class="history-roles">
                  <RoleBadge role="A" small /> {nicknameOf(view, h.roles.A)} {h.score ? <strong>{fmtScore(h.score.roles.A)}</strong> : null} ·{' '}
                  <RoleBadge role="B" small /> {nicknameOf(view, h.roles.B)} {h.score ? <strong>{fmtScore(h.score.roles.B)}</strong> : null}
                </div>
                {h.score ? (
                  <div class="muted small">
                    배심원:{' '}
                    {Object.entries(h.score.jurors)
                      .map(([s, n]) => `${nicknameOf(view, s)} ${fmtScore(n)}`)
                      .join(', ') || '없음'}
                  </div>
                ) : null}
                {!h.ranked && h.incompleteReason ? <div class="muted small">{REASON_LABEL[h.incompleteReason]}</div> : null}
              </li>
            ))}
          </ol>
        </Panel>
      </div>
      <Panel className="next-panel">
        {host ? (
          <button type="button" class="btn btn-primary btn-large btn-block" onClick={() => void client.command('rematch', {}, { isStillValid: (v) => v.phase === 'ended' })}>
            같은 인원으로 다시 하기
          </button>
        ) : (
          <p class="waiting">방장이 재경기를 열면 로비로 돌아가요.</p>
        )}
        <button type="button" class="btn btn-ghost btn-block" onClick={() => client.leaveRoom()}>
          처음 화면으로
        </button>
      </Panel>
    </div>
  );
}
