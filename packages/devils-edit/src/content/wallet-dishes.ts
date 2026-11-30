import type { CaseCard } from '../types';

/**
 * 사건 1 · 지갑과 설거지 (기준 장면 E1의 사건 — 통합 책임자 고정)
 *  - wd-q1 '어제 설거지 네가 했어?' / wd-q2 '내 지갑에 손댄 것도?' 는 기준 장면 원문이므로 바꾸지 말 것.
 *  - 변형 wd-v1 은 기준 장면용 (설거지 = 참, 지갑 = 거짓, 영수증 = 거짓).
 *  - 준호(B)의 연타 덫 쌍: wd-q7 '분리수거 네가 했어?' + wd-q5 '영수증도 네가 버렸어?'
 *    (모든 변형에서 준호에게 '응'이 나오는 곁가지 질문이 하나 이상 있다)
 */
export const walletDishes: CaseCard = {
  id: 'wallet-dishes',
  title: '지갑과 설거지',
  situation:
    '자취방을 함께 쓰는 민지와 준호. 어젯밤 민지 지갑에서 만 원이 사라졌고, 생활비 정산에 쓸 마트 영수증도 보이지 않는다. 아침 싱크대는 이상하리만큼 깨끗했다.',
  characters: { A: '민지', B: '준호' },
  issues: {
    A: { role: 'A', text: '민지가 영수증을 버렸다', factId: 'receipt_A' },
    B: { role: 'B', text: '준호가 지갑에 손댔다', factId: 'wallet_B' },
  },
  facts: [
    { id: 'receipt_A', trueText: '민지는 정산할 마트 영수증을 직접 버렸다.', falseText: '민지는 영수증을 버리지 않았다.' },
    { id: 'wallet_B', trueText: '준호는 어젯밤 민지의 지갑에 손을 댔다.', falseText: '준호는 민지의 지갑에 손대지 않았다.' },
    { id: 'dishes_B', trueText: '준호가 어제 설거지를 했다.', falseText: '준호는 어제 설거지를 하지 않았다.' },
    { id: 'home_B', trueText: '준호는 어젯밤 대부분 집에 있었다.', falseText: '준호는 어젯밤 늦게까지 밖에 있었다.' },
    { id: 'store_B', trueText: '준호는 어젯밤 편의점에 다녀왔다.', falseText: '준호는 어젯밤 편의점에 가지 않았다.' },
    { id: 'shopping_A', trueText: '민지는 어제 마트에서 장을 봤다.', falseText: '민지는 어제 장을 보지 않았다.' },
    { id: 'recycle_A', trueText: '민지가 어젯밤 분리수거를 했다.', falseText: '민지는 어젯밤 분리수거를 하지 않았다.' },
    { id: 'table_A', trueText: '민지는 지갑을 식탁 위에 두었다.', falseText: '민지는 지갑을 가방 안에 넣어 두었다.' },
  ],
  questions: [
    { id: 'wd-q1', askedBy: 'A', text: '어제 설거지 네가 했어?', factId: 'dishes_B', yesWhen: true },
    { id: 'wd-q2', askedBy: 'A', text: '내 지갑에 손댄 것도?', factId: 'wallet_B', yesWhen: true },
    { id: 'wd-q3', askedBy: 'A', text: '어젯밤 집에 있었어?', factId: 'home_B', yesWhen: true },
    { id: 'wd-q4', askedBy: 'A', text: '편의점 다녀왔어?', factId: 'store_B', yesWhen: true },
    { id: 'wd-q5', askedBy: 'B', text: '영수증도 네가 버렸어?', factId: 'receipt_A', yesWhen: true },
    { id: 'wd-q6', askedBy: 'B', text: '어제 장 봤어?', factId: 'shopping_A', yesWhen: true },
    { id: 'wd-q7', askedBy: 'B', text: '분리수거 네가 했어?', factId: 'recycle_A', yesWhen: true },
    { id: 'wd-q8', askedBy: 'B', text: '지갑 식탁에 뒀어?', factId: 'table_A', yesWhen: true },
  ],
  neutralQuestion: { A: 'wd-q3', B: 'wd-q6' },
  constraints: [
    {
      kind: 'implies',
      if: { fact: 'receipt_A', value: true },
      then: { fact: 'shopping_A', value: true },
      reason: '장을 보지 않았다면 버릴 마트 영수증이 없다.',
    },
    {
      kind: 'implies',
      if: { fact: 'wallet_B', value: true },
      then: { fact: 'home_B', value: true },
      reason: '지갑은 집 안에 있었으므로 손대려면 어젯밤 집에 있었어야 한다.',
    },
    {
      kind: 'implies',
      if: { fact: 'dishes_B', value: true },
      then: { fact: 'home_B', value: true },
      reason: '어제 설거지를 했다면 어젯밤 늦게까지 밖에 있었을 수 없다.',
    },
  ],
  variants: [
    {
      id: 'wd-v1',
      note: '기준 장면: 영수증 거짓 · 지갑 거짓 · 설거지 참',
      values: { receipt_A: false, wallet_B: false, dishes_B: true, home_B: true, store_B: true, shopping_A: true, recycle_A: true, table_A: true },
    },
    {
      id: 'wd-v2',
      note: '둘 다 결백, 준호는 밤새 밖에 있었다 (민지는 분리수거만 함 → 준호의 덫 재료)',
      values: { receipt_A: false, wallet_B: false, dishes_B: false, home_B: false, store_B: true, shopping_A: false, recycle_A: true, table_A: false },
    },
    {
      id: 'wd-v3',
      note: '민지가 영수증을 버림, 준호 결백',
      values: { receipt_A: true, wallet_B: false, dishes_B: true, home_B: true, store_B: false, shopping_A: true, recycle_A: true, table_A: true },
    },
    {
      id: 'wd-v4',
      note: '민지가 영수증을 버림, 준호는 설거지도 안 함',
      values: { receipt_A: true, wallet_B: false, dishes_B: false, home_B: true, store_B: true, shopping_A: true, recycle_A: false, table_A: false },
    },
    {
      id: 'wd-v5',
      note: '준호가 지갑에 손댐, 설거지로 무마',
      values: { receipt_A: false, wallet_B: true, dishes_B: true, home_B: true, store_B: true, shopping_A: true, recycle_A: false, table_A: true },
    },
    {
      id: 'wd-v6',
      note: '준호가 지갑에 손댐, 민지는 장도 안 봄',
      values: { receipt_A: false, wallet_B: true, dishes_B: false, home_B: true, store_B: false, shopping_A: false, recycle_A: true, table_A: true },
    },
    {
      id: 'wd-v7',
      note: '둘 다 유죄',
      values: { receipt_A: true, wallet_B: true, dishes_B: true, home_B: true, store_B: true, shopping_A: true, recycle_A: true, table_A: false },
    },
    {
      id: 'wd-v8',
      note: '둘 다 유죄, 준호는 설거지 안 함',
      values: { receipt_A: true, wallet_B: true, dishes_B: false, home_B: true, store_B: false, shopping_A: true, recycle_A: false, table_A: true },
    },
  ],
};
