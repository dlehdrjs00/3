/**
 * 과거 화면 격자 칸 순서 (순수 값 — test/past-layout.test.ts). [담당: 클라이언트·UX]
 *
 * 시각 순서 = DOM 순서 = 탭 순서.
 *  - 좁은 배치(휴대폰 세로): 행동(이동 포함)이 맨 앞 — 할 일이 첫 화면에 보이게(팀장 결정).
 *  - 넓은 배치(≥768px): 지도 열이 먼저, 패널 열에서 신호 → 행동(키보드 Shift+Tab 경로: 행동 → 지도, E2E S5).
 *  - 낮고 넓은 배치(≥768px 이면서 높이 ≤480px — 휴대폰 가로, LAND-1): 지도 열이 먼저인 것은 같고,
 *    패널 열 안에서만 행동 → 신호로 바꾼다(첫 행동 버튼을 첫 화면 가까이). 같은 열 안의 순서를 DOM 으로 바꿔
 *    시각 순서와 탭 순서가 어긋나지 않는다(CSS order 를 쓰지 않는다).
 * 세 배치는 **같은 칸 집합**의 순서만 다르다 — 칸들은 한 부모 아래 key 고정 형제라 회전해도 다시 만들어지지 않는다.
 */
export const PAST_SLOT_ORDER = {
  narrow: ['actions', 'intro', 'field', 'signals', 'rest'],
  wide: ['intro', 'field', 'signals', 'actions', 'rest'],
  wideShort: ['intro', 'field', 'actions', 'signals', 'rest'],
} as const;

export type PastSlotName = (typeof PAST_SLOT_ORDER)['wide'][number];
export type PastLayout = keyof typeof PAST_SLOT_ORDER;

/** 낮은 화면(휴대폰 가로 등). base.css 의 상단 막대 고정 해제·tutorial.css 의 머리 줄이기와 같은 문턱 */
export const SHORT_QUERY = '(max-height: 480px)';

/** 넓은가(≥768px)·낮은가(높이 ≤480px) → 배치. 좁은 화면은 높이와 상관없이 좁은 배치 */
export function pastLayout(wide: boolean, short: boolean): PastLayout {
  if (!wide) return 'narrow';
  return short ? 'wideShort' : 'wide';
}

/**
 * 역할 소개를 펼친 채 시작하는가(장마다 새로 정한다).
 *  - 탐색 단계에서만 펼친다. 연습은 위쪽 '연습 안내'가 할 일을 알려 주므로 접는다.
 *  - 낮은 화면(높이 ≤480px)은 소개가 첫 화면을 다 차지하지 않게 접은 채 시작한다(LAND-1). 요약 줄은 늘 보인다.
 */
export function introStartsOpen(o: { phase: string; practice: boolean; short: boolean }): boolean {
  return o.phase === 'explore' && !o.practice && !o.short;
}
