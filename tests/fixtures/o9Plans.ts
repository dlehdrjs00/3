/**
 * O-9 교대 실패 꼬리(engine stuckDeviceHint) 6단계 D1 재현 계획 고정물 — 엔진 테스트(tests/core.rules6.test.ts)·UX(handoverFixText)·
 * 검수(e2e)가 같은 계획을 쓰도록 둔다. 출처: 검토관 phase5 adv9.ts·mkplans.ts(T1).
 *
 * 팀장 결정(D1): 교대의 장치 IoU(연결 장치 합집합, R-12.6)가 모든 지정 서브포즈에서 0.05 미만이면(연결된 장치가 목표와 거의 안 겹침)
 * '가동 중인 …'(c)이 있어도 '연결 안 된 …'(a)을 c·b 뒤에 붙이고 처방도 종류 순서대로 중복 없이. 하나라도 0.05 이상이면 a 생략.
 */
import type { CellRef } from '../../src/core/index';
import { MAIN_A_ITEMS, editItems, type Item } from '../../src/levels/solutions';

/**
 * T1: A 에서 막내가 1박 빨래집게를 2레일·1열(맞는 자리)에 놓고, 2박 턱 부채를 2레일·2열(엉뚱한 자리)에,
 * 3박 못을 턱 바퀴 → 턱 부채에, 5박 턱 바퀴 주기 4·위상 0, 6박 가동, 8박 교대.
 * 장치 마스크 = 턱 부채(2레일·2열)뿐 → 장치 IoU q1·q3 모두 0.00 → 꼬리에 연결 안 된 빨래집게도 짚는다.
 */
export const T1_ITEMS: Item[] = editItems(
  MAIN_A_ITEMS,
  [
    [1, 'maknae'],
    [2, 'maknae'],
    [3, 'maknae'],
    [5, 'maknae'],
  ],
  [
    [1, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } }],
    [2, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 1, c: 1 } }],
    [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'jawFan' }],
    [5, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
    [6, 'maknae', { type: 'start', wheel: 'jawWheel' }],
  ],
);

/** T1 의 8박 교대 사유 꼬리(앞부분 '턱: 장치 그림자 …' 뒤에 붙는 부분) — 계약 문장에서 조립 */
export const T1_TAIL =
  ' · 턱 창 안 장치: 가동 중인 턱 부채(2레일·2열), 연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음)' +
  ' — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결';

/**
 * 경계(계획): 빨래집게를 원래 자리 3레일·1열(작은 그림자)에 둔 채 못으로 턱 바퀴에 연결, 예비 턱 부채를 2레일·1열에(연결 안 함),
 * 턱 바퀴 주기 4·위상 phase, 6박 가동. phase 1 이면 8박에 못이 발화하지 않아(c = (8+1) mod 4 = 1 ∉ {0}) 집게가 닫힌 채 →
 * 장치 IoU 두 서브포즈 모두 0.80 미만이지만 0.05 이상 → a 생략(가동 중인 빨래집게만).
 */
export function smallClampSpareFanItems(phase: number): Item[] {
  const spareCell: CellRef = { r: 1, c: 0 };
  return editItems(
    MAIN_A_ITEMS,
    [
      [1, 'maknae'],
      [2, 'maknae'],
      [3, 'maknae'],
      [5, 'maknae'],
    ],
    [
      [1, 'maknae', { type: 'install', tool: 'jawFan', cell: spareCell }],
      [2, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 2, c: 0 } }],
      [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }],
      [5, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase }],
      [6, 'maknae', { type: 'start', wheel: 'jawWheel' }],
    ],
  );
}
