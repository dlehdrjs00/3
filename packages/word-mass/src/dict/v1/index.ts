/**
 * 사전 wm-dict-1 (분석 규칙 wm-rules-1).
 * cards·practice·freePolicy는 1단계 최소 자리표시다. 2단계 사전·콘텐츠 담당이 채운다
 * (골든 대화는 cards[].golden 에, 예문은 반드시 analyze가 통과해야 한다).
 */
import { PRACTICE_MS, type DictDef, type FreePolicy, type PracticeScript, type StartCard } from '../../contracts.ts';
import { FREE_V1 } from './free.ts';
import { MOVING_V1 } from './moving.ts';

export const FREE_POLICY_V1: FreePolicy = {
  version: 'wm-free-1',
  categories: [
    { id: 'particle', label: '조사', description: '앞말에 붙는 조사(이/가, 을/를, 은/는, 도, 만, 에서 …)', examples: ['-을', '-만', '-에서'] },
    { id: 'ending', label: '어미', description: '용언 끝의 어미(-어, -었어, -ㄹ게, -지 …)와 하다 결합의 하다 부분', examples: ['-었어', '-ㄹ게', '-지'] },
    { id: 'aux', label: '보조용언', description: '-어/-고 뒤의 주다·보다·버리다·두다·놓다·싶다·있다', examples: ['기다려 줘', '보고 싶어'] },
    { id: 'pronoun', label: '대명사', description: '나·너·저·우리·당신·자기·서로·걔 등', examples: ['나', '내가', '너도'] },
    { id: 'demonstrative', label: '지시어', description: '이·그·저, 이거·그거, 여기·거기, 이리, 이렇게, 이런', examples: ['그거', '여기', '이리'] },
    { id: 'interrogative', label: '의문어', description: '뭐·누구·어디·언제·왜·어떻게·얼마나·몇', examples: ['뭐', '왜', '얼마나'] },
    { id: 'functional', label: '기능어', description: '기능적 하다·되다·있다·없다(모든 활용)', examples: ['해', '돼', '있어'] },
    { id: 'response', label: '응답', description: '응·어·네·예·아니·아니요·그래·음·아', examples: ['응', '아니', '그래'] },
    { id: 'negation', label: '부정', description: '안·못, 않다·말다·아니다', examples: ['안', '못', '마'] },
    { id: 'conjunction', label: '접속', description: '그리고·근데·그래서·그러니까·하지만·그래도·그럼·아니면·또', examples: ['근데', '그래서'] },
    { id: 'progress', label: '진행 표현', description: '오늘·지금·방금·더·정말·진짜(이 여섯 개만)', examples: ['방금', '더', '진짜'] },
    { id: 'chip', label: '응답칩', description: 'ㅋㅋ·ㅎㅎ·ㅠㅠ(정확히 두 글자)', examples: ['ㅋㅋ', 'ㅎㅎ', 'ㅠㅠ'] },
    { id: 'number', label: '숫자', description: '정수 1~4자리+단위, 시각 H:MM', examples: ['10시', '5분만', '11:40'] },
    { id: 'name', label: '배역명', description: '방의 정해진 배역명과 호격·조사 결합형', examples: ['서진아', '하람이'] },
    { id: 'punct', label: '문장부호', description: ". , ? ! ~ … ' \" ( )", examples: ['?', '!', '…'] },
  ],
  notes: [
    "'하다'가 무료여도 '사랑하다'의 [사랑]은 이동한다.",
    '부정·인용도 센다: "사랑 안 해", "\'사랑\'이라고 했어"도 [사랑] 1개.',
    '이 밖의 낱말(예: 아직, 다, 내일, 빨리, 잠깐)은 등록된 이동어이거나 미등록이다.',
  ],
};

export const CARDS_V1: StartCard[] = [
  {
    id: 'last-train',
    title: '막차',
    premise: '막차 시간이 다가온다. 한 사람은 역에서 기다리고, 한 사람은 아직 오는 길이다.',
    roleNotes: { A: '역에서 기다리는 사람', B: '오는 길인 사람' },
    openers: ['역에서 기다릴게', '막차 놓쳤어'],
    golden: [],
  },
  {
    id: 'apology-night',
    title: '사과하는 밤',
    premise: '낮에 서운한 일이 있었다. 밤이 되어 먼저 말을 건다.',
    roleNotes: { A: '먼저 말을 거는 사람', B: '아직 서운한 사람' },
    openers: ['미안해', '아직 화났어?'],
    golden: [],
  },
  {
    id: 'free-talk',
    title: '자유 대화',
    premise: '정해진 상황 없이 오늘 하루를 이야기한다.',
    roleNotes: { A: '서진', B: '하람' },
    openers: ['오늘 뭐 했어?', '저녁 먹었어?'],
    golden: [],
  },
];

export const PRACTICE_V1: PracticeScript = {
  durationMs: PRACTICE_MS,
  turns: [
    { you: '저녁 먹었어?', partner: '응, 방금 먹었어', hint: '[저녁]과 [먹다]가 상대에게 건너간다.' },
    { you: '조금만 더 기다려', partner: '내가 얼마나 더 기다려야 해?', hint: '받은 [기다리다]로 다시 답할 수 있다.' },
  ],
};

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
