/**
 * 과거 화면 격자 칸 순서 (순수 값 — test/past-layout.test.ts). [담당: 클라이언트·UX]
 *
 * 시각 순서 = DOM 순서 = 탭 순서.
 *  - 좁은 배치(휴대폰 세로): 행동(이동 포함)이 맨 앞 — 할 일이 첫 화면에 보이게(팀장 결정).
 *  - 넓은 배치(≥768px): 지도 열이 먼저, 패널 열에서 신호 → 행동(키보드 Shift+Tab 경로: 행동 → 지도, E2E S5).
 * 두 배치는 **같은 칸 집합**의 순서만 다르다 — 칸들은 한 부모 아래 key 고정 형제라 회전해도 다시 만들어지지 않는다.
 */
export const PAST_SLOT_ORDER = {
  narrow: ['actions', 'intro', 'field', 'signals', 'rest'],
  wide: ['intro', 'field', 'signals', 'actions', 'rest'],
} as const;

export type PastSlotName = (typeof PAST_SLOT_ORDER)['wide'][number];
