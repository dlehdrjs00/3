/**
 * wm-dict-1 무료 어휘(낱말류). 조사·어미·계사 문법 표는 분석 규칙(analyzer/rules)이 소유한다.
 * 공개 표는 작게 유지한다(ARCHITECTURE 3.6). 이 밖의 낱말은 이동어이거나 미등록이다.
 *
 * R6: 나·너·저의 조사 결합형은 아래 명시 목록으로만 만든다('나'+'가'는 없음 → '나가'는 [나가다]).
 */
import type { FreeLexemeDef } from '../../contracts.ts';

export const FREE_V1: FreeLexemeDef[] = [
  // ------------------------------------------------------------ 대명사
  {
    id: '나',
    cat: 'pronoun',
    pos: 'pron',
    particles: 'none',
    forms: [
      '나', '나는', '난', '나를', '날', '나도', '나만', '나한테', '나한텐', '나랑', '나하고', '내', '내가', '내게',
      '나야', '나의', '나보다', '나처럼', '나같이', '나까지', '나부터', '나에게', '나에겐', '나밖에', '나도요', '나요',
      '나였어', '나지', '나잖아', '나라고', '나니까', '나예요', '나만큼', '나도야', '나만이야',
    ],
  },
  {
    id: '너',
    cat: 'pronoun',
    pos: 'pron',
    particles: 'none',
    forms: [
      '너', '너는', '넌', '너를', '널', '너도', '너만', '너한테', '너한텐', '너랑', '너하고', '네', '네가', '니가', '네게',
      '너야', '너의', '너보다', '너처럼', '너같이', '너까지', '너부터', '너에게', '너에겐', '너밖에', '너도요',
      '너였어', '너지', '너잖아', '너라고', '너니까', '너만큼', '너도야', '너만이야',
    ],
  },
  {
    id: '저(대명사)',
    cat: 'pronoun',
    pos: 'pron',
    particles: 'none',
    forms: [
      '저', '저는', '전', '저를', '절', '저도', '저만', '저한테', '저랑', '저하고', '제', '제가', '제게', '저예요', '저의',
      '저보다', '저처럼', '저까지', '저부터', '저에게', '저도요', '저요', '저였어요', '저라고',
    ],
  },
  { id: '우리', cat: 'pronoun', pos: 'pron', forms: ['우리'], particles: 'all', copula: true },
  { id: '당신', cat: 'pronoun', pos: 'pron', forms: ['당신'], particles: 'all', copula: true },
  { id: '자기', cat: 'pronoun', pos: 'pron', forms: ['자기'], particles: 'all', copula: true },
  { id: '서로', cat: 'pronoun', pos: 'pron', forms: ['서로'], particles: 'all', copula: true },
  { id: '그(대명사)', cat: 'pronoun', pos: 'pron', forms: ['그'], particles: 'all', copula: false },
  { id: '걔', cat: 'pronoun', pos: 'pron', forms: ['걔', '얘', '쟤'], particles: 'all', copula: true },

  // ------------------------------------------------------------ 지시어
  { id: '이(관형사)', cat: 'demonstrative', pos: 'det', forms: ['이', '그', '저'], particles: 'none' },
  {
    id: '이거',
    cat: 'demonstrative',
    pos: 'pron',
    forms: ['이거', '그거', '저거', '이것', '그것', '저것'],
    particles: 'all',
    copula: true,
    extra: ['이걸', '그걸', '저걸', '이건', '그건', '저건', '이게', '그게', '저게'],
  },
  {
    id: '여기',
    cat: 'demonstrative',
    pos: 'pron',
    forms: ['여기', '거기', '저기'],
    particles: 'all',
    copula: true,
    extra: ['여기서', '거기서', '저기서'],
  },
  { id: '이리', cat: 'demonstrative', pos: 'adv', forms: ['이리', '그리', '저리'], particles: 'limited', extra: ['이리로', '그리로', '저리로'] },
  { id: '이렇게', cat: 'demonstrative', pos: 'adv', forms: ['이렇게', '그렇게', '저렇게'], particles: 'limited' },
  { id: '이런', cat: 'demonstrative', pos: 'det', forms: ['이런', '그런', '저런'], particles: 'none' },

  // ------------------------------------------------------------ 의문어
  { id: '뭐', cat: 'interrogative', pos: 'pron', forms: ['뭐', '무엇'], particles: 'all', copula: true, extra: ['뭘', '뭔', '뭔데', '뭔데요', '뭔지'] },
  { id: '누구', cat: 'interrogative', pos: 'pron', forms: ['누구'], particles: 'all', copula: true, extra: ['누가'] },
  { id: '어디', cat: 'interrogative', pos: 'pron', forms: ['어디'], particles: 'all', copula: true, extra: ['어디서'] },
  { id: '언제', cat: 'interrogative', pos: 'pron', forms: ['언제'], particles: 'all', copula: true },
  { id: '얼마', cat: 'interrogative', pos: 'pron', forms: ['얼마'], particles: 'all', copula: true },
  { id: '얼마나', cat: 'interrogative', pos: 'adv', forms: ['얼마나'], particles: 'limited' },
  {
    id: '왜',
    cat: 'interrogative',
    pos: 'adv',
    forms: ['왜', '어떻게'],
    particles: 'none',
    // 어떡해 = 어떻게 해(의문어 + 기능어 하다, 둘 다 무료)
    extra: ['왜요', '어떻게요', '어떡해', '어떡해요', '어떡하지', '어떡할래'],
  },
  { id: '무슨', cat: 'interrogative', pos: 'det', forms: ['무슨', '어떤', '몇', '어느'], particles: 'none' },

  // ------------------------------------------------------------ 기능적 하다·되다·있다·없다
  { id: '하다', cat: 'functional', pos: 'verb', stem: '하' },
  { id: '되다', cat: 'functional', pos: 'verb', stem: '되', extra: ['되어'] },
  { id: '있다', cat: 'functional', pos: 'verb', stem: '있', exclude: ['있자'] },
  { id: '없다', cat: 'functional', pos: 'verb', stem: '없', exclude: ['없자'] },

  // ------------------------------------------------------------ 응답
  {
    id: '응',
    cat: 'response',
    pos: 'interj',
    forms: ['응', '어', '네', '예', '아니', '아니요', '아뇨', '그래', '음', '아'],
    particles: 'none',
    extra: ['그래요'],
  },

  // ------------------------------------------------------------ 부정
  { id: '안', cat: 'negation', pos: 'adv', forms: ['안', '못'], particles: 'none' },
  { id: '않다', cat: 'negation', pos: 'verb', stem: '않', exclude: ['않자'] },
  {
    id: '말다',
    cat: 'negation',
    pos: 'verb',
    stem: '말',
    extra: ['마', '마요', '마라', '말라', '말라고'],
    // 만(관형형)과 는다/ㄴ다 계열(만다·만대 …)은 만들지 않는다: 조사 '만' + 낱말과 겹친다('나만다음' ≠ 나 + 만다 + 음)
    exclude: ['만', '만다', '만대', '만다고', '만다는', '만다니', '만다며', '만다면', '만대요', '만다니까', '만다는데'],
  },
  {
    id: '아니다',
    cat: 'negation',
    pos: 'adj',
    particles: 'none',
    forms: [
      '아니야', '아냐', '아니에요', '아니었어', '아니었어요', '아니었다', '아니었지', '아니었는데', '아니었으면', '아니지',
      '아니잖아', '아닌데', '아닌지', '아닐까', '아니고', '아니니까', '아니면', '아니라', '아니라고', '아닌', '아닐',
      '아닙니다', '아니다', '아니네', '아니래', '아니거든', '아니어도', '아니라서', '아니지만', '아니죠',
    ],
  },

  // ------------------------------------------------------------ 접속
  {
    id: '그리고',
    cat: 'conjunction',
    pos: 'conj',
    forms: ['그리고', '그런데', '근데', '그래서', '그러니까', '하지만', '그래도', '그럼', '그러면', '아니면', '또', '또는'],
    particles: 'none',
    extra: ['근데요', '그래서요', '그럼요', '그러니까요', '그런데요', '그리고요'],
  },

  // ------------------------------------------------------------ 진행 표현(이 여섯 개만)
  { id: '오늘', cat: 'progress', pos: 'noun', forms: ['오늘', '지금'], particles: 'all', copula: true },
  { id: '방금', cat: 'progress', pos: 'adv', forms: ['방금', '더'], particles: 'limited' },
  { id: '정말', cat: 'progress', pos: 'adv', forms: ['정말', '진짜'], particles: 'all', copula: true },

  // ------------------------------------------------------------ 보조용언(허가된 꼬리 뒤에서만 무료)
  { id: '주다(보조)', cat: 'aux', pos: 'verb', stem: '주', auxOnly: true, auxAfter: ['EO'] },
  { id: '보다(보조)', cat: 'aux', pos: 'verb', stem: '보', auxOnly: true, auxAfter: ['EO'] },
  { id: '버리다(보조)', cat: 'aux', pos: 'verb', stem: '버리', auxOnly: true, auxAfter: ['EO'] },
  { id: '두다(보조)', cat: 'aux', pos: 'verb', stem: '두', auxOnly: true, auxAfter: ['EO'] },
  { id: '놓다(보조)', cat: 'aux', pos: 'verb', stem: '놓', auxOnly: true, auxAfter: ['EO'], extra: ['놔', '놔요', '놨어'] },
  { id: '싶다(보조)', cat: 'aux', pos: 'adj', stem: '싶', auxOnly: true, auxAfter: ['GO'] },
  { id: '있다(보조)', cat: 'aux', pos: 'verb', stem: '있', auxOnly: true, auxAfter: ['GO', 'EO'], exclude: ['있자'] },
];
