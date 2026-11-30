/**
 * 60초 1인 연습 대본(PracticeScript). 상대 답장은 미리 쓴 것이며, 화면에는 "연습용 미리 쓴 답장(사람 아님)"으로 표시한다.
 *
 * 규칙(tests/content.test.ts가 고정):
 *  - 독립 초기 상태(모든 이동 표제어 1:1)에서 나(A) → 연습 상대(B) 순서로 차례로 재생하면 모든 턴이 수락된다.
 *  - 첫 왕복은 "저녁 먹었어?" → "응, 방금 먹었어".
 *  - hint는 그 왕복이 무엇을 보여 주는지 한 문장으로 말한다(연습 상대 답장이 온 뒤 보인다).
 */
import { PRACTICE_MS, type PracticeScript } from '../../contracts.ts';

export const PRACTICE_V1: PracticeScript = {
  durationMs: PRACTICE_MS,
  turns: [
    {
      you: '저녁 먹었어?',
      partner: '응, 방금 먹었어',
      hint: '보낸 낱말은 상대 주머니로 건너가요. 응·방금 같은 무료어는 잔액이 없어요.',
    },
    {
      you: '조금만 더 기다려',
      partner: '내가 얼마나 더 기다려야 해?',
      hint: '상대가 받은 낱말을 다시 쓰면 그 낱말이 내 주머니로 돌아와요.',
    },
    {
      you: '더 기다려',
      partner: '알았어. 기다릴게',
      hint: '돌아온 [기다리다]로 다시 말할 수 있어요. [조금]은 아직 상대에게 있어요.',
    },
    {
      you: '고마워',
      partner: '나도 고마워',
      hint: '"나도"는 무료이고 [고맙다]만 건너가요. 낱말이 모자라면 문장 전체가 거절되고 초안은 남아요.',
    },
  ],
};
