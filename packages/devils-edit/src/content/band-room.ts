import type { CaseCard } from '../types';

/**
 * 사건 3 · 합주실 예약
 *
 * 구성 메모 (검토 문서: docs/content-review.md)
 *  - 쟁점 A: 다은이 토요일 예약을 취소했다(cancel_A) / 쟁점 B: 시우가 앰프를 고장 냈다(amp_B).
 *  - 사실 id 꼬리표 _A/_B 는 "누구의 행동인가"를 뜻한다. A가 묻는 질문은 모두 _B 사실, B가 묻는 질문은 모두 _A 사실.
 *  - 연타 덫
 *      다은: br-q1 '그 앰프 네가 썼어?'(대개 '응') → br-q2 '앰프 고장 낸 것도?'
 *      시우: br-q5 '토요일 예약 네가 했어?'(대개 '응') → br-q6 '예약 취소한 것도 너야?'
 *  - 해명 질문 (숨은 제약으로 묻는 사람 자신의 쟁점과 이어짐)
 *      다은: br-q3 '예약금 제때 보냈어?' — '아니'면 예약은 미납으로 자동 취소됐다(다은이 취소한 것이 아니다).
 *      시우: br-q7 '앰프에 음료 쏟았어?' — '응'이면 고장 원인은 음료다(시우가 고장 낸 것이 아니다).
 *  - "누가 사과해야 하는지"는 어디에도 정하지 않는다.
 */
export const bandRoom: CaseCard = {
  id: 'band-room',
  title: '합주실 예약',
  situation:
    '같은 밴드 동아리의 다은과 시우. 공연 전 마지막 토요일 합주실 예약이 사라져 다른 팀이 그 시간을 가져갔다. 지난 합주 뒤 앰프 하나가 고장 났다는 사장님 문자도 와 있다.',
  characters: { A: '다은', B: '시우' },
  issues: {
    A: { role: 'A', text: '다은이 토요일 예약을 취소했다', factId: 'cancel_A' },
    B: { role: 'B', text: '시우가 앰프를 고장 냈다', factId: 'amp_B' },
  },
  facts: [
    { id: 'cancel_A', trueText: '다은은 토요일 합주실 예약을 직접 취소했다.', falseText: '다은은 토요일 합주실 예약을 취소하지 않았다.' },
    { id: 'book_A', trueText: '다은이 토요일 합주실을 자기 이름으로 예약했다.', falseText: '토요일 합주실은 다은이 아닌 다른 사람 이름으로 예약됐다.' },
    { id: 'spill_A', trueText: '다은은 지난 합주 때 그 앰프 위에 음료를 쏟았다.', falseText: '다은은 지난 합주 때 음료를 쏟은 적이 없다.' },
    { id: 'lock_A', trueText: '다은이 지난 합주 뒤 마지막으로 문을 잠그고 나왔다.', falseText: '다은은 지난 합주 뒤 문단속을 하지 않고 먼저 나왔다.' },
    { id: 'amp_B', trueText: '시우는 지난 합주 때 그 앰프를 고장 냈다.', falseText: '시우는 그 앰프를 고장 내지 않았다.' },
    { id: 'used_B', trueText: '시우는 지난 합주 때 고장 난 그 앰프를 썼다.', falseText: '시우는 지난 합주 때 그 앰프를 쓰지 않았다.' },
    { id: 'paid_B', trueText: '시우는 맡기로 한 예약금을 제때 보냈다.', falseText: '시우가 예약금을 안 보내 토요일 예약이 자동 취소됐다.' },
    { id: 'stay_B', trueText: '시우는 지난 합주가 끝난 뒤 혼자 남아 더 연습했다.', falseText: '시우는 지난 합주가 끝나자 바로 나왔다.' },
  ],
  questions: [
    // 다은(A)이 시우(B)에게
    { id: 'br-q1', askedBy: 'A', text: '그 앰프 네가 썼어?', factId: 'used_B', yesWhen: true },
    { id: 'br-q2', askedBy: 'A', text: '앰프 고장 낸 것도?', factId: 'amp_B', yesWhen: true },
    { id: 'br-q3', askedBy: 'A', text: '예약금 제때 보냈어?', factId: 'paid_B', yesWhen: true },
    { id: 'br-q4', askedBy: 'A', text: '끝나고 혼자 남았어?', factId: 'stay_B', yesWhen: true },
    // 시우(B)가 다은(A)에게
    { id: 'br-q5', askedBy: 'B', text: '토요일 예약 네가 했어?', factId: 'book_A', yesWhen: true },
    { id: 'br-q6', askedBy: 'B', text: '예약 취소한 것도 너야?', factId: 'cancel_A', yesWhen: true },
    { id: 'br-q7', askedBy: 'B', text: '앰프에 음료 쏟았어?', factId: 'spill_A', yesWhen: true },
    { id: 'br-q8', askedBy: 'B', text: '마지막에 문 잠갔어?', factId: 'lock_A', yesWhen: true },
  ],
  neutralQuestion: { A: 'br-q4', B: 'br-q8' },
  constraints: [
    {
      kind: 'implies',
      if: { fact: 'cancel_A', value: true },
      then: { fact: 'book_A', value: true },
      reason: '합주실 예약은 예약한 사람 이름으로만 취소할 수 있다.',
    },
    {
      kind: 'implies',
      if: { fact: 'paid_B', value: false },
      then: { fact: 'cancel_A', value: false },
      reason: '예약금 미납으로 예약이 자동 취소됐다면 다은이 직접 취소한 것이 아니다.',
    },
    {
      kind: 'implies',
      if: { fact: 'amp_B', value: true },
      then: { fact: 'used_B', value: true },
      reason: '그 앰프를 쓰지 않았다면 시우가 고장 낼 수 없었다.',
    },
    {
      kind: 'atMostOne',
      lits: [
        { fact: 'amp_B', value: true },
        { fact: 'spill_A', value: true },
      ],
      reason: '앰프 위에 음료가 쏟아졌다면 그것이 고장 원인이므로 시우가 따로 고장 낸 것이 아니다.',
    },
    {
      kind: 'atMostOne',
      lits: [
        { fact: 'lock_A', value: true },
        { fact: 'stay_B', value: true },
      ],
      reason: '시우가 혼자 남아 연습했다면 마지막으로 문을 잠그고 나온 사람은 다은이 아니다.',
    },
  ],
  variants: [
    {
      id: 'br-v1',
      note: 'TT · 다은이 직접 취소, 시우가 앰프를 고장 냄, 문은 다은이 잠금',
      values: { cancel_A: true, book_A: true, spill_A: false, lock_A: true, amp_B: true, used_B: true, paid_B: true, stay_B: false },
    },
    {
      id: 'br-v2',
      note: 'TT · 다은이 직접 취소, 시우는 혼자 남아 연습하다 앰프를 고장 냄',
      values: { cancel_A: true, book_A: true, spill_A: false, lock_A: false, amp_B: true, used_B: true, paid_B: true, stay_B: true },
    },
    {
      id: 'br-v3',
      note: 'TF · 다은이 취소했고 앰프 고장은 다은이 쏟은 음료 탓, 시우는 앰프를 쓰기만 함 (다은의 덫이 통하는 판)',
      values: { cancel_A: true, book_A: true, spill_A: true, lock_A: true, amp_B: false, used_B: true, paid_B: true, stay_B: false },
    },
    {
      id: 'br-v4',
      note: 'TF · 다은이 취소, 시우는 앰프를 쓰고 혼자 남았지만 고장 내지 않음 (고장 경위는 사실표 밖)',
      values: { cancel_A: true, book_A: true, spill_A: false, lock_A: false, amp_B: false, used_B: true, paid_B: true, stay_B: true },
    },
    {
      id: 'br-v5',
      note: 'FT · 예약금 미납으로 자동 취소, 시우가 앰프를 고장 냄 (시우의 덫이 통하는 판)',
      values: { cancel_A: false, book_A: true, spill_A: false, lock_A: true, amp_B: true, used_B: true, paid_B: false, stay_B: false },
    },
    {
      id: 'br-v6',
      note: 'FT · 예약자는 다은이 아니고(다은은 취소할 수 없음), 시우가 앰프를 고장 냄, 문은 다은이 잠금',
      values: { cancel_A: false, book_A: false, spill_A: false, lock_A: true, amp_B: true, used_B: true, paid_B: true, stay_B: false },
    },
    {
      id: 'br-v7',
      note: 'FF · 예약금 미납 자동 취소, 앰프는 다은이 쏟은 음료 탓, 시우는 혼자 남아 연습했지만 그 앰프는 쓰지 않음',
      values: { cancel_A: false, book_A: true, spill_A: true, lock_A: false, amp_B: false, used_B: false, paid_B: false, stay_B: true },
    },
    {
      id: 'br-v8',
      note: 'FF · 둘 다 쟁점 행동을 하지 않음 (예약이 사라진 경위·고장 경위는 사실표 밖: 가게 착오·낡은 앰프)',
      values: { cancel_A: false, book_A: true, spill_A: false, lock_A: true, amp_B: false, used_B: true, paid_B: true, stay_B: false },
    },
  ],
};
