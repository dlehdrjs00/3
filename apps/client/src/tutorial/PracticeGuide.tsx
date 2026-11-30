/**
 * 1인 연습 안내 패널 — 공개 튜토리얼. [담당: ux-tutorial]
 *  - 지금 할 일 · 어느 좌석으로 바꿔야 하는지 · 왜(규칙 한 줄) · 진행 체크리스트.
 *  - 단계 판정은 연습에서 받아 둔 두 좌석 뷰(practiceViews)만으로 한다. 본편(2인)에서는 이 컴포넌트를 그리지 않는다.
 *  - 상태는 기호 + 글자로 구별한다(색은 보조).
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Role } from '@cage/game';
import { Badge, Button } from '../ui/common.tsx';
import type { PracticeViews } from '../state/selectors.ts';
import { SEAT_GLYPH, SEAT_NAME } from '../state/selectors.ts';
import { useMedia } from '../screens/past/useMedia.ts';
import { STEP_STATUS_TEXT, deriveTutorial, type TutorialTip } from './steps.ts';

export const TUT_TITLE_ID = 'tut-title';
const PUBLIC_NOTE = '공개 튜토리얼 — 연습에서만 두 좌석 화면을 함께 본다. 본편에서는 서로의 화면을 볼 수 없다.';
/** 넓은 화면: 할 일·왜·요령·단계 목록을 펼쳐 둔다. 좁은 화면: 할 일과 주의만 보이고 나머지는 접는다 */
const WIDE_GUIDE = '(min-width: 900px) and (min-height: 600px)';

function Tips({ tips }: { tips: TutorialTip[] }) {
  return (
    <ul class="tut-tips">
      {tips.map((tip, i) => (
        <li key={i} class={`tut-tip is-${tip.tone}`}>
          <span class="tut-tip-sym" aria-hidden="true">
            {tip.tone === 'warn' ? '△' : '◆'}
          </span>
          <span class="sr-only">{tip.tone === 'warn' ? '주의: ' : '참고: '}</span>
          <span>{tip.text}</span>
        </li>
      ))}
    </ul>
  );
}

export interface PracticeGuideProps {
  views: PracticeViews;
  activeSeat: Role;
  onSwitch: (role: Role) => void;
  /** 좌석이 바뀌어야 하는 단계로 넘어가면 화면 밖에서도 보이게 알린다 */
  onNotify?: (text: string) => void;
}

export function PracticeGuide({ views, activeSeat, onSwitch, onNotify }: PracticeGuideProps) {
  const t = useMemo(() => deriveTutorial(views), [views.past, views.future]);
  const wide = useMedia(WIDE_GUIDE);
  const [listOpen, setListOpen] = useState<boolean>(wide);
  useEffect(() => setListOpen(wide), [wide]);

  // 단계가 넘어가면 알림(화면 읽기 프로그램 + 좌석을 바꿔야 하면 토스트)
  const [live, setLive] = useState('');
  const prev = useRef<string | null>(t.now?.id ?? (t.complete ? 'complete' : null));
  useEffect(() => {
    const key = t.now?.id ?? (t.complete ? 'complete' : null);
    if (key === prev.current) return;
    prev.current = key;
    if (!t.now) {
      setLive('연습 안내: 모든 단계를 마쳤다. 도록이 열렸다.');
      return;
    }
    const seatText = t.now.seat ? `${SEAT_GLYPH[t.now.seat]} ${t.now.seat === 'past' ? '과거' : '미래'}` : '';
    const msg = `연습 안내 ${t.now.index + 1}/${t.now.total}: ${t.now.title}${seatText ? ` — ${seatText} 좌석` : ''}`;
    // 좌석을 바꿔야 하면 토스트(화면에 보이고 role=status 로 읽힘) 하나로, 아니면 안내 자체의 알림 영역으로 — 두 번 읽히지 않게
    if (t.now.seat && t.now.seat !== activeSeat && onNotify) {
      setLive('');
      onNotify(`다음: ${seatText} 좌석 차례 — ${t.now.title} (연습 안내 ${t.now.index + 1}/${t.now.total})`);
    } else setLive(msg);
  }, [t.now?.id, t.complete]);

  const now = t.now;
  const needSwitch = !!now?.seat && now.seat !== activeSeat;
  const warnTips = now?.tips.filter((x) => x.tone === 'warn') ?? [];
  const infoTips = now?.tips.filter((x) => x.tone !== 'warn') ?? [];
  const why = now ? (
    <p class="tut-line tut-why">
      <span class="tut-k">왜</span> {now.why}
    </p>
  ) : null;

  return (
    <aside class="tut no-print" aria-labelledby={TUT_TITLE_ID} data-testid="tut-guide" data-step={now?.id ?? 'complete'}>
      <div class="tut-head">
        <h2 class="tut-title" id={TUT_TITLE_ID} tabIndex={-1}>
          <span aria-hidden="true">✎ </span>연습 안내
          <span class="tut-count">
            {now ? `${now.index + 1}/${now.total} 단계` : `${t.steps.length}/${t.steps.length} 끝`}
          </span>
        </h2>
        {wide || !now ? <p class="tut-public">{PUBLIC_NOTE}</p> : null}
      </div>

      {now ? (
        <div class="tut-now" data-testid="tut-now">
          <p class="tut-seat-row">
            {now.seat ? (
              <Badge tone={needSwitch ? 'warn' : 'good'} symbol={SEAT_GLYPH[now.seat]}>
                {SEAT_NAME[now.seat]} 차례
              </Badge>
            ) : null}
            <b class="tut-step-name">{now.title}</b>
            {needSwitch ? (
              <Button small class="tut-switch" onClick={() => onSwitch(now.seat!)} data-testid="tut-switch">
                <span aria-hidden="true">{SEAT_GLYPH[now.seat!]} </span>
                {now.seat === 'past' ? '과거' : '미래'} 좌석으로 바꾸기
              </Button>
            ) : now.seat ? (
              <span class="tut-here">
                <span aria-hidden="true">✓ </span>지금 이 좌석에서 한다
              </span>
            ) : null}
          </p>
          <p class="tut-line tut-todo">
            <span class="tut-k">할 일</span> {now.todo}
          </p>
          {wide ? why : null}
          {/* 주의(△)는 좁은 화면에서도 늘 보인다 */}
          {(wide ? now.tips : warnTips).length ? <Tips tips={wide ? now.tips : warnTips} /> : null}
        </div>
      ) : (
        <div class="tut-now tut-complete" data-testid="tut-now">
          <p class="tut-line">
            <b>
              <span aria-hidden="true">✓ </span>연습 완료
            </b>{' '}
            — 1장 관문을 넘어 도록이 열렸다. 도록에서 인쇄하거나 HTML·JSON으로 저장할 수 있다.
          </p>
          <p class="tut-line tut-why">
            <span class="tut-k">본편</span> 두 사람이 각자 기기로 한 좌석씩 맡는다. 서로의 화면은 보이지 않고, 오가는 것은 유물의 흔적과 승인된 기능의 아이콘·동작 힌트뿐이다. 갱도 → 종루 → 정원 3장.
          </p>
        </div>
      )}

      <details class="tut-list" open={listOpen} onToggle={(e) => setListOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>
          {wide ? '단계 목록' : now ? '왜 · 요령 · 단계 목록' : '단계 목록'} <span class="tut-list-count">({t.doneCount}/{t.steps.length} 끝남)</span>
        </summary>
        {!wide && now ? (
          <div class="tut-more">
            {why}
            {infoTips.length ? <Tips tips={infoTips} /> : null}
            <p class="tut-public">{PUBLIC_NOTE}</p>
          </div>
        ) : null}
        <ol class="tut-steps" aria-label="연습 단계">
          {t.steps.map((s, i) => {
            const st = STEP_STATUS_TEXT[s.status];
            return (
              <li key={s.id} class={`tut-step is-${s.status}`} aria-current={s.status === 'now' ? 'step' : undefined} data-step={s.id}>
                <span class="tut-step-sym" aria-hidden="true">
                  {st.sym}
                </span>
                <span class="tut-step-title">
                  {i + 1}. {s.title}
                </span>
                {s.seat ? (
                  <span class="tut-step-seat">
                    <span aria-hidden="true">{SEAT_GLYPH[s.seat]}</span>
                    <span class="sr-only"> {s.seat === 'past' ? '과거' : '미래'} 좌석</span>
                  </span>
                ) : null}
                {/* 기호(✓ ▶ ○)가 상태를 형상으로 구별한다. '지금'은 글자로도 보이고, 나머지는 화면 읽기용 글자 */}
                {s.status === 'now' ? <span class="tut-step-state">{st.text}</span> : <span class="sr-only"> ({st.text})</span>}
              </li>
            );
          })}
        </ol>
      </details>
      <div class="sr-only" role="status" aria-live="polite">
        {live}
      </div>
    </aside>
  );
}
