/**
 * 하네스 공용 조각 — 가짜 상단 막대와 픽스처 고르기 링크. [담당: 과거·로비 UI 작업자]
 */
import type { ConnState } from '../../net/roomClient.ts';
import { FIXTURES } from './fixtures.gen.ts';

const params = new URLSearchParams(location.search);
const fx = params.get('fx') ?? 'start';
const screen = params.get('screen') ?? 'past';
const conn = (params.get('conn') ?? 'open') as ConnState;
const bare = params.has('bare');

function link(q: string): string {
  const p = new URLSearchParams(q);
  if (bare) p.set('bare', '');
  if (params.get('conn')) p.set('conn', params.get('conn')!);
  return `?${p.toString().replace(/=(&|$)/g, '$1')}`;
}

/** App 상단 막대를 흉내 낸다(배치 확인용 — 실제 막대는 App.tsx 소유) */
export function FakeTopbar(props: { roomCode: string; practice: boolean }) {
  return (
    <header class="topbar">
      <div class="topbar-left">
        <strong class="brand">학계에서는 이것을 새장으로 본다</strong>
        <span class="room-code">
          방 <b>{props.roomCode}</b>
        </span>
        <span class={`badge tone-${conn === 'open' ? 'good' : 'warn'}`}>
          <span class="badge-sym" aria-hidden="true">
            {conn === 'open' ? '✓' : '△'}
          </span>
          <span class="badge-text">{conn === 'open' ? '연결됨' : '다시 연결 중'}</span>
        </span>
      </div>
      <div class="topbar-right">
        {props.practice ? (
          <div class="seat-switch" role="group" aria-label="연습 좌석 교대">
            <button type="button" class="btn btn-primary btn-sm" aria-pressed="true">
              ⌂ 과거 · 광부
            </button>
            <button type="button" class="btn btn-ghost btn-sm" aria-pressed="false">
              ⌕ 미래 · 고고학자
            </button>
          </div>
        ) : (
          <span class="badge tone-info">
            <span class="badge-sym" aria-hidden="true">
              ⌂
            </span>
            <span class="badge-text">과거 · 광부</span>
          </span>
        )}
        <button type="button" class="btn btn-ghost btn-sm">
          나가기
        </button>
      </div>
    </header>
  );
}

export function FixtureLinks() {
  return (
    <div class="dev-bar-row">
      <b>픽스처</b>
      {Object.entries(FIXTURES).map(([k, f]) => (
        <a key={k} href={link(`fx=${k}`)} aria-current={k === fx && screen === 'past' ? 'page' : undefined} title={f.title}>
          {k}
        </a>
      ))}
      <a href={link('fx=live')} aria-current={fx === 'live' ? 'page' : undefined}>
        live
      </a>
      <a href={link('screen=lobby')} aria-current={screen === 'lobby' ? 'page' : undefined}>
        lobby
      </a>
    </div>
  );
}

