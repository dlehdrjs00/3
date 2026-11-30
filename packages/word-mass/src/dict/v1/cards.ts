/**
 * wm-dict-1 시작 카드 3종과 카드별 골든 대화(M6).
 *
 * 골든 대화 규칙(tests/content.test.ts가 고정):
 *  - 독립 초기 상태(모든 이동 표제어 A=1, B=1)에서 차례로 재생한다(dict/golden.ts의 checkGolden).
 *  - 수락되는 턴은 16개(8왕복), A부터 A·B 번갈아. 일부러 거절되는 턴은 16개에 세지 않는다.
 *  - 카드마다 단어 부족으로 거절되는 턴(expectReject 'INSUFFICIENT', moment 'giveup')이 있고,
 *    바로 이어 같은 사람이 다른 낱말로 바꿔 보내는 턴(moment 'rephrase', 수락)이 있다.
 *  - 동형어는 choices {surface, lexemeId}로 뜻을 정한다.
 *  - 카드 문구·턴 설명(note)은 관계나 감정을 판정하지 않는다. 화해·용서·승패 같은 평가 문구를 쓰지 않는다.
 *  - 이 카드는 wm-dict-1과 wm-dict-1.1에서 똑같이 통과해야 하므로 v1 낱말만 쓴다.
 */
import type { StartCard } from '../../contracts.ts';

const LAST_TRAIN: StartCard = {
  id: 'last-train',
  title: '막차를 기다리며',
  premise: '밤 11:40에 막차가 떠난다. 서진은 버스를 타고 역으로 가는 중이고, 하람은 역에서 기다린다.',
  roleNotes: {
    A: '서진: 버스를 타고 역으로 가는 중이다.',
    B: '하람: 역에 먼저 와서 막차를 기다린다.',
  },
  openers: ['하람아, 나 아직 버스야', '지금 어디야? 막차 11:40이야', '거의 다 왔어'],
  golden: [
    { seat: 'A', text: '하람아, 나 아직 버스야' },
    { seat: 'B', text: '지금 어디야? 막차 11:40이야' },
    { seat: 'A', text: '조금만 더 기다려' },
    {
      seat: 'B',
      text: '내가 얼마나 더 기다려야 해?',
      note: '항의하면서 받은 [기다리다]를 다시 쓰면 그 낱말이 서진에게 돌아간다.',
    },
    {
      seat: 'A',
      text: '조금만 더 기다려 줘',
      expectReject: 'INSUFFICIENT',
      moment: 'giveup',
      note: '[기다리다]는 돌아왔지만 [조금]은 하람에게 가 있어 문장 전체가 거절된다.',
    },
    {
      seat: 'A',
      text: '잠깐만 더 기다려 줘. 거의 다 왔어',
      moment: 'rephrase',
      note: '[조금] 대신 [잠깐]으로 같은 부탁을 한다.',
    },
    { seat: 'B', text: '놓치면 어떻게 해?' },
    { seat: 'A', text: '안 놓쳐. 다음 정류장에서 내릴게', note: '받은 [놓치다]로 바로 답한다.' },
    { seat: 'B', text: '역 앞에서 기다릴게. 뛰지 마' },
    { seat: 'A', text: '지금 뛰어 갈게', note: '"뛰지 마"와 함께 건너온 [뛰다]를 쓴다.' },
    { seat: 'B', text: '기차 들어와! 빨리 와' },
    { seat: 'A', text: '왔어! 막차 같이 타자' },
    { seat: 'B', text: '탔다! 막차 안 놓쳤어' },
    { seat: 'A', text: '기다려 줘서 고마워' },
    { seat: 'B', text: '고마우면 내일 커피 사' },
    { seat: 'A', text: '좋아. 커피는 내가 살게', note: '받은 [커피]와 [사다]로 대답한다.' },
    { seat: 'B', text: '좋아, 약속이야' },
  ],
};

const APOLOGY_NIGHT: StartCard = {
  id: 'apology-night',
  title: '사과해야 하는 밤',
  premise: '낮에 만나기로 한 약속에 서진이 늦었고, 그 뒤로 둘 다 연락하지 않았다. 밤이 되어 서진이 먼저 말을 건다.',
  roleNotes: {
    A: '서진: 낮 약속에 늦게 왔고, 밤에 먼저 말을 건다.',
    B: '하람: 낮 약속에 먼저 와서 기다렸다.',
  },
  openers: ['하람아, 자?', '아까 일 미안해', '혹시 아직 화났어?'],
  golden: [
    { seat: 'A', text: '하람아, 자?' },
    { seat: 'B', text: '아니, 안 자. 왜?' },
    { seat: 'A', text: '아까 일 미안해' },
    { seat: 'B', text: '뭐가 미안한데?', note: '되물으면서 [미안]이 서진에게 돌아간다.' },
    { seat: 'A', text: '약속에 늦어서 미안해' },
    { seat: 'B', text: '늦은 건 괜찮아. 연락이 없어서 서운했어' },
    {
      seat: 'A',
      text: '미안해. 진짜 미안해',
      expectReject: 'INSUFFICIENT',
      moment: 'giveup',
      note: '[미안] 두 개가 모두 하람에게 가 있어 문장 전체가 거절된다.',
    },
    {
      seat: 'A',
      text: '연락 안 한 건 내가 잘못했어. 내 탓이야',
      moment: 'rephrase',
      note: '하람이 [미안]을 쥐고 있어도 [잘못]·[탓]으로 책임을 말한다.',
    },
    { seat: 'B', text: '그럼 사과해', note: '사과를 요구하는 말에 쓴 [사과하다]가 서진에게 건너간다.' },
    {
      seat: 'A',
      text: '사과할게. 다음부터는 꼭 먼저 연락할게',
      note: '[미안]과 [사과하다]는 따로 움직인다. [미안]이 없어도 [사과하다]는 쓸 수 있다.',
    },
    {
      seat: 'B',
      text: '사과는 알겠어. 솔직히 걱정도 했어',
      choices: [{ surface: '사과', lexemeId: '사과하다' }],
    },
    { seat: 'A', text: '걱정했어? 진짜?' },
    { seat: 'B', text: '응. 무슨 일 있나 했어' },
    { seat: 'A', text: '걱정해 줘서 고마워' },
    { seat: 'B', text: '내일 얼굴 보고 얘기하자' },
    { seat: 'A', text: '응. 내일은 안 늦을게', note: '받은 [내일]과 남은 [늦다]로 답한다.' },
    { seat: 'B', text: '그래. 잘 자' },
  ],
};

const FREE_TALK: StartCard = {
  id: 'free-talk',
  title: '자유 대화',
  premise: '정해진 상황 없이 오늘 하루를 이야기한다. 무엇을 묻고 어떤 낱말을 아낄지는 두 사람이 정한다.',
  roleNotes: {
    A: '서진: 먼저 말을 건다.',
    B: '하람: 서진의 말에 답한다.',
  },
  openers: ['저녁 먹었어?', '오늘 하루 힘들었어?', '주말에 뭐 해?'],
  golden: [
    { seat: 'A', text: '저녁 먹었어?' },
    { seat: 'B', text: '응, 방금 먹었어. 너는?' },
    { seat: 'A', text: '나는 아직. 일이 방금 끝났어' },
    { seat: 'B', text: '오늘 많이 바빴어?' },
    { seat: 'A', text: '응, 많이 바빴어. 너무 피곤해', note: '받은 [많이]·[바쁘다]를 그대로 돌려 쓴다.' },
    { seat: 'B', text: '고생했어. 빨리 밥 먹어' },
    { seat: 'A', text: '뭐 먹을까? 너는 뭐 먹었어?', note: '[먹다]를 두 번 쓰니 두 개가 건너간다.' },
    { seat: 'B', text: '저녁으로 사과 먹었어', choices: [{ surface: '사과', lexemeId: '사과#과일' }] },
    { seat: 'A', text: '사과? 그게 저녁이야?', choices: [{ surface: '사과', lexemeId: '사과#과일' }] },
    { seat: 'B', text: '응. 맛있었어 ㅋㅋ' },
    {
      seat: 'A',
      text: '나는 피곤해서 그냥 자고 싶어',
      expectReject: 'INSUFFICIENT',
      moment: 'giveup',
      note: '[피곤]은 앞에서 하람에게 보냈다.',
    },
    { seat: 'A', text: '나는 힘들어서 그냥 자고 싶어', moment: 'rephrase', note: '[피곤] 대신 [힘들다]로 말한다.' },
    { seat: 'B', text: '그래도 뭐 좀 먹고 자' },
    { seat: 'A', text: '알았어. 조금만 먹고 잘게' },
    { seat: 'B', text: '주말에 영화 볼래?' },
    { seat: 'A', text: '좋아. 주말에 보자' },
    { seat: 'B', text: '잘 자. 내일 연락할게' },
  ],
};

export const CARDS_V1: StartCard[] = [LAST_TRAIN, APOLOGY_NIGHT, FREE_TALK];
