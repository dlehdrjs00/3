/**
 * 사전 wm-dict-1 (분석 규칙 wm-rules-1).
 *
 * - moving.ts: 이동 표제어(1단계 핵심 어휘 + 2단계 카드 대화용 확장)
 * - free.ts: 무료 낱말류(대명사·지시어·의문어·기능어·응답·부정·접속·진행 표현·보조용언)
 * - freePolicy.ts: 공개 무료 정책 표 wm-free-1
 * - cards.ts: 시작 카드 3종과 카드별 골든 대화(M6)
 * - practice.ts: 60초 1인 연습 대본
 *
 * 방은 참가 시점 사전 버전으로 고정된다. 이 버전을 바꾸지 않고 낱말을 더할 때는 새 버전을 만든다(v1_1 참고).
 * 예문·openers·연습·골든 대화는 모두 analyze 가 통과해야 한다(tests/content.test.ts).
 */
import type { DictDef } from '../../contracts.ts';
import { CARDS_V1 } from './cards.ts';
import { FREE_V1 } from './free.ts';
import { FREE_POLICY_V1 } from './freePolicy.ts';
import { MOVING_V1 } from './moving.ts';
import { PRACTICE_V1 } from './practice.ts';

export { CARDS_V1, FREE_POLICY_V1, PRACTICE_V1 };

export const DICT_V1: DictDef = {
  version: 'wm-dict-1',
  rulesVersion: 'wm-rules-1',
  roleNames: { A: '서진', B: '하람' },
  moving: MOVING_V1,
  free: FREE_V1,
  freePolicy: FREE_POLICY_V1,
  cards: CARDS_V1,
  practice: PRACTICE_V1,
};
