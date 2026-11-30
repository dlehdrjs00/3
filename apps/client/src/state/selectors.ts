/**
 * 세션 → 화면이 읽을 뷰 고르기 (순수 함수). [담당: ux-tutorial]
 *
 * 정보 분리 원칙: 2인 본편(mode 'seat')에서는 **활성 좌석의 뷰만** 읽는다. 다른 좌석의 뷰를 참조하는 길은
 * practiceViews() 하나뿐이고, 그것은 1인 연습(공개 튜토리얼)에서만 값을 돌려준다.
 * (본편 세션에는 애초에 다른 좌석 소켓이 없지만, 코드 경로로도 분리해 둔다 — test/separation.test.ts 가 확인)
 */
import type { FutureView, GameView, PastView, Role } from '@cage/game';
import type { SessionState } from './session.ts';

type ViewsOnly = Pick<SessionState, 'mode' | 'activeSeat' | 'views'>;

/** 지금 조작하는 좌석의 뷰 (본편·연습 공통) */
export function activeView(s: ViewsOnly): GameView | undefined {
  if (!s.activeSeat) return undefined;
  const v = s.views[s.activeSeat];
  // 뷰의 좌석이 활성 좌석과 다르면 쓰지 않는다(방어)
  return v && v.role === s.activeSeat ? v : undefined;
}

export interface PracticeViews {
  past?: PastView;
  future?: FutureView;
}

/**
 * 1인 연습(공개 튜토리얼) 전용: 두 좌석 뷰를 함께 돌려준다.
 * 본편이거나, 받은 뷰가 연습 방 뷰가 아니면 null — 안내 패널은 이때 그려지지 않는다.
 */
export function practiceViews(s: ViewsOnly): PracticeViews | null {
  if (s.mode !== 'practice') return null;
  const past = s.views.past;
  const future = s.views.future;
  const out: PracticeViews = {};
  if (past) {
    if (past.role !== 'past' || !past.common.practice) return null;
    out.past = past;
  }
  if (future) {
    if (future.role !== 'future' || !future.common.practice) return null;
    out.future = future;
  }
  return out;
}

/**
 * 좌석 접속 현황(presence)은 뷰보다 자주 바뀐다(상대가 들어오거나 끊겨도 새 뷰가 오지 않는다).
 * 방 클라이언트가 받은 최신 presence(방 단위 공개 메타데이터 — 숨은 게임 정보 아님)를 뷰의 common 에 덮어 준다.
 */
export function withLivePresence<V extends GameView>(view: V, presence: SessionState['presence'] | undefined): V {
  if (!presence || Object.keys(presence).length === 0) return view;
  const same = JSON.stringify(view.common.presence) === JSON.stringify(presence);
  if (same) return view;
  return { ...view, common: { ...view.common, presence: { ...presence } } };
}

export const SEAT_GLYPH: Record<Role, string> = { past: '⌂', future: '⌕' };
export const SEAT_NAME: Record<Role, string> = { past: '과거 · 광부', future: '미래 · 고고학자' };
