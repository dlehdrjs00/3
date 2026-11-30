/**
 * 첫 판 튜토리얼 — 실제 사건과 무관한 가상 예시(서윤·도현)만 쓴다. 실제 사실표 단서 금지.
 * 연타로 질문 두 개 → 첫 ‘응’은 첫 질문에 답한다(FIFO) → 연결선.
 */
import { useRef, useState } from 'preact/hooks';
import { LineRow, type LineLike } from '../ui/common';
import { LinkCurve } from '../ui/link';

const CHAR = { A: '서윤', B: '도현' };

const L: LineLike[] = [
  { seq: 1, speaker: 'A', kind: 'question', text: '창문 네가 열었어?', sworn: true },
  { seq: 2, speaker: 'A', kind: 'question', text: '내 우산 가져간 것도?', sworn: true },
  { seq: 3, speaker: 'B', kind: 'answer', text: '응', sworn: true },
  { seq: 4, speaker: 'A', kind: 'free', text: '역시 네가 가져갔네', sworn: false },
  { seq: 5, speaker: 'B', kind: 'answer', text: '아니', sworn: true },
];

interface Step {
  title: string;
  body: string;
  show: number;
  link?: [number, number];
  capture?: [number, number];
  queue: { text: string; state: 'wait' | 'next' | 'done' }[];
}

const STEPS: Step[] = [
  {
    title: '연타로 질문 두 개',
    body: '서윤(A ▲)이 연타 토큰 1개를 써서 한 턴에 선서 질문 두 개를 연달아 내요.',
    show: 2,
    queue: [
      { text: '창문 네가 열었어?', state: 'next' },
      { text: '내 우산 가져간 것도?', state: 'wait' },
    ],
  },
  {
    title: '도현의 선서 답',
    body: '도현(B ●)이 선서 답을 내요. 내용은 서버가 사실대로 ‘응’ 또는 ‘아니’로 써요.',
    show: 3,
    queue: [
      { text: '창문 네가 열었어?', state: 'next' },
      { text: '내 우산 가져간 것도?', state: 'wait' },
    ],
  },
  {
    title: '이 ‘응’은 어느 질문의 답?',
    body: '이 ‘응’은 바로 위 우산 질문이 아니라 첫 질문(창문)에 대한 답이에요. 선서 답은 먼저 받은 질문부터 차례로 답해요.',
    show: 3,
    link: [3, 1],
    queue: [
      { text: '창문 네가 열었어?', state: 'done' },
      { text: '내 우산 가져간 것도?', state: 'next' },
    ],
  },
  {
    title: '잘라 내면 뜻이 바뀐다',
    body: '2~4줄만 캡처하면 ‘응’이 우산 질문의 답처럼 보여요. 한 글자도 고치지 않았는데요. 이것이 악마의 편집이에요.',
    show: 4,
    capture: [2, 4],
    queue: [
      { text: '창문 네가 열었어?', state: 'done' },
      { text: '내 우산 가져간 것도?', state: 'next' },
    ],
  },
  {
    title: '두 번째 답',
    body: '도현의 다음 선서 답 ‘아니’가 우산 질문에 대한 답이에요. 배심원은 줄 번호만 보고 이 연결을 추리해야 해요. 원문은 투표가 끝난 뒤 공개돼요.',
    show: 5,
    link: [5, 2],
    queue: [
      { text: '창문 네가 열었어?', state: 'done' },
      { text: '내 우산 가져간 것도?', state: 'done' },
    ],
  },
];

export function Tutorial() {
  const [i, setI] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const step = STEPS[i]!;
  const lines = L.slice(0, step.show);
  const inCapture = (s: number) => !!step.capture && s >= step.capture[0] && s <= step.capture[1];
  return (
    <section class="panel tutorial" aria-labelledby="tut-h">
      <h2 class="panel-title" id="tut-h">
        튜토리얼 · 첫 ‘응’은 어느 질문에 답할까?
      </h2>
      <p class="muted small">가상 예시예요. 이번 사건과는 관계없어요.</p>
      <div class="tut-step" aria-live="polite">
        <p class="tut-count">
          단계 {i + 1}/{STEPS.length} · <strong>{step.title}</strong>
        </p>
        <p class="tut-body">{step.body}</p>
      </div>
      <div class="tut-grid">
        <div class="lines with-gutter" ref={listRef} role="list" aria-label="예시 원문">
          {lines.map((l) => (
            <LineRow
              key={l.seq}
              line={l}
              characters={CHAR}
              role="listitem"
              className={`${step.link && step.link[1] === l.seq ? 'link-target' : ''}${step.link && step.link[0] === l.seq ? ' link-source' : ''}${inCapture(l.seq) ? ' tut-capture' : ''}`}
              extra={
                step.link && step.link[0] === l.seq ? (
                  <span class="link-label">
                    {'\u{21B3}'} {step.link[1]}번 질문에 대한 답
                  </span>
                ) : inCapture(l.seq) && step.capture && l.seq === step.capture[0] ? (
                  <span class="tag tag-capture">캡처 시작</span>
                ) : null
              }
            />
          ))}
          <LinkCurve containerRef={listRef} from={step.link?.[0] ?? null} to={step.link?.[1] ?? null} deps={[i]} />
        </div>
        <div class="tut-queue">
          <h3 class="small-title">도현이 받은 질문 (대기열)</h3>
          <ol class="queue-list">
            {step.queue.map((q, k) => (
              <li key={k} class={`queue-item q-${q.state}`}>
                <span class="queue-no">{k + 1}</span>
                <span class="queue-text">{q.text}</span>
                <span class="queue-state">{q.state === 'done' ? '\u{2714} 답함' : q.state === 'next' ? '다음 답' : '대기'}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      {/* 끝에 닿아도 disabled 대신 aria-disabled: 누르던 버튼에서 포커스가 사라지지 않게 */}
      <div class="row-actions">
        <button type="button" class="btn" aria-disabled={i === 0 || undefined} onClick={() => i > 0 && setI(i - 1)}>
          {'\u{2190}'} 이전
        </button>
        <button type="button" class="btn btn-primary" aria-disabled={i === STEPS.length - 1 || undefined} onClick={() => i < STEPS.length - 1 && setI(i + 1)}>
          다음 {'\u{2192}'}
        </button>
      </div>
    </section>
  );
}
