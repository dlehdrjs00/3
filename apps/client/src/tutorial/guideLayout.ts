/**
 * 연습 안내 배치 (순수 값 — test/tutorial.test.ts). [담당: 클라이언트·UX]
 *
 *  - full  : 넓고 높은 화면(≥900×900). 할 일·왜·요령·단계 목록을 펼쳐 둔다(공개 튜토리얼 안내도 머리에).
 *  - bar   : 그보다 낮거나 좁지만 폭이 641px 이상(태블릿 가로·휴대폰 가로·노트북). 머리 한 줄에 제목과
 *            '왜 · 요령 · 단계 목록' 접기 단추를 나란히 두고, 그 아래 좌석 차례·바꾸기 단추·할 일만 보인다(LAND-1).
 *  - stack : 좁은 화면(≤640px, 휴대폰 세로). 좌석 차례·할 일 → 접힌 '왜 · 요령 · 단계 목록' 순서(예전과 같음).
 * 어느 배치든 '지금 할 일'과 좌석 바꾸기 단추, 주의(△) 요령은 늘 보인다. DOM 순서 = 보이는 순서.
 */
export const GUIDE_FULL_QUERY = '(min-width: 900px) and (min-height: 900px)';
export const GUIDE_ROOMY_QUERY = '(min-width: 641px)';

export type GuideMode = 'full' | 'bar' | 'stack';

export function guideMode(full: boolean, roomy: boolean): GuideMode {
  if (full) return 'full';
  return roomy ? 'bar' : 'stack';
}
