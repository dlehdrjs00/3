/**
 * 분석 규칙 wm-rules-1: 조사·계사·어미·보조용언 허가·명시한 예외·숫자 단위.
 * 이 표가 바뀌면 규칙 버전을 올린다(방은 참가 시점 규칙 버전으로 고정).
 * 예외 표(exceptions)는 docs/EXCEPTIONS.md 와 같은 내용을 유지한다.
 */
import type { CopulaDef, EndingDef, ExceptionDef, ParticleDef, RulesDef } from './types.ts';

// ---------------------------------------------------------------------------
// 조사
// ---------------------------------------------------------------------------

const DELIM_AFTER = ['eun', 'do', 'man', 'yo'];

const particles: ParticleDef[] = [
  { id: 'i', cons: '이', vowel: '가', note: '조사 -이/가' },
  { id: 'eun', cons: '은', vowel: '는', note: '조사 -은/는', limited: true, next: ['yo'] },
  { id: 'eul', cons: '을', vowel: '를', note: '조사 -을/를' },
  { id: 'ui', cons: '의', vowel: '의', note: '조사 -의' },
  { id: 'e', cons: '에', vowel: '에', note: '조사 -에', next: ['eun', 'do', 'man', 'yo'], contractNeun: true },
  { id: 'eseo', cons: '에서', vowel: '에서', note: '조사 -에서', next: ['eun', 'do', 'man', 'buteo', 'yo'], contractNeun: true },
  { id: 'ege', cons: '에게', vowel: '에게', note: '조사 -에게', next: DELIM_AFTER, contractNeun: true },
  { id: 'egeseo', cons: '에게서', vowel: '에게서', note: '조사 -에게서', next: ['eun', 'do'] },
  { id: 'hante', cons: '한테', vowel: '한테', note: '조사 -한테', next: ['eun', 'do', 'man', 'yo', 'seo'], contractNeun: true },
  { id: 'seo', cons: '서', vowel: '서', note: '조사 -서' },
  { id: 'kkaji', cons: '까지', vowel: '까지', note: '조사 -까지', limited: true, next: DELIM_AFTER, contractNeun: true, copula: true },
  { id: 'buteo', cons: '부터', vowel: '부터', note: '조사 -부터', limited: true, next: ['eun', 'do', 'yo'], contractNeun: true, copula: true },
  { id: 'boda', cons: '보다', vowel: '보다', note: '조사 -보다', next: ['eun', 'do', 'yo'], contractNeun: true },
  { id: 'cheoreom', cons: '처럼', vowel: '처럼', note: '조사 -처럼', next: DELIM_AFTER },
  { id: 'gachi', cons: '같이', vowel: '같이', note: '조사 -같이', next: ['eun', 'do', 'yo'] },
  { id: 'hago', cons: '하고', vowel: '하고', note: '조사 -하고', next: DELIM_AFTER, contractNeun: true },
  { id: 'rang', cons: '이랑', vowel: '랑', note: '조사 -이랑/랑', next: DELIM_AFTER },
  { id: 'wa', cons: '과', vowel: '와', note: '조사 -과/와', next: ['eun', 'do', 'man'] },
  { id: 'ro', cons: '으로', vowel: '로', rieul: '로', note: '조사 -으로/로', next: ['eun', 'do', 'man', 'yo', 'buteo'], contractNeun: true },
  { id: 'man', cons: '만', vowel: '만', note: '조사 -만', limited: true, next: ['eun', 'i', 'eul', 'yo'], copula: true },
  { id: 'do', cons: '도', vowel: '도', note: '조사 -도', limited: true, next: ['yo'], copula: true },
  { id: 'ina', cons: '이나', vowel: '나', note: '조사 -이나/나', limited: true },
  { id: 'irado', cons: '이라도', vowel: '라도', note: '조사 -이라도/라도', next: ['yo'] },
  { id: 'deun', cons: '이든', vowel: '든', note: '조사 -이든/든' },
  { id: 'mada', cons: '마다', vowel: '마다', note: '조사 -마다', next: ['yo'] },
  { id: 'bakke', cons: '밖에', vowel: '밖에', note: '조사 -밖에', next: ['yo'] },
  { id: 'daero', cons: '대로', vowel: '대로', note: '조사 -대로', next: ['yo'] },
  { id: 'jjeum', cons: '쯤', vowel: '쯤', note: '조사 -쯤', next: ['e', 'eun', 'do', 'yo'], copula: true },
  { id: 'mankeum', cons: '만큼', vowel: '만큼', note: '조사 -만큼', next: ['eun', 'do', 'man'] },
  { id: 'jocha', cons: '조차', vowel: '조차', note: '조사 -조차', next: ['yo'] },
  { id: 'yo', cons: '요', vowel: '요', note: '조사 -요', limited: true },
];

// ---------------------------------------------------------------------------
// 서술격 조사(이다) — 받침 뒤 / 모음 뒤
// ---------------------------------------------------------------------------

const copula: CopulaDef[] = [
  ['이야', '야'], ['이에요', '예요'], ['이었어', '였어'], ['이었어요', '였어요'], ['이었다', '였다'],
  ['이었지', '였지'], ['이었는데', '였는데'], ['이었으면', '였으면'], ['이었잖아', '였잖아'], ['이었구나', '였구나'],
  ['인데', '인데'], ['인데요', '인데요'], ['이지', '지'], ['이지만', '지만'], ['이죠', '죠'], ['이면', '면'],
  ['이라고', '라고'], ['이래', '래'], ['이래요', '래요'], ['일까', '일까'], ['일까요', '일까요'],
  ['이잖아', '잖아'], ['이잖아요', '잖아요'], ['이다', '다'], ['이고', '고'], ['이니까', '니까'],
  ['인지', '인지'], ['일지', '일지'], ['이라서', '라서'], ['이네', '네'], ['이네요', '네요'], ['이구나', '구나'],
  ['이거든', '거든'], ['이거든요', '거든요'], ['이냐', '냐'], ['이니', '니'], ['입니다', '입니다'], ['입니까', '입니까'],
  ['인', '인'], ['이어야', '여야'], ['이어도', '여도'], ['일걸', '일걸'],
].map(([cons, vowel]) => ({ cons, vowel, note: `서술격 조사 -${cons === vowel ? cons : `${cons}/${vowel}`}` }));

/** 조사(쯤·만·까지·부터·도) 바로 뒤에 붙는 서술격 조사 — 자주 쓰는 것만(어디쯤이야, 여기까지예요, 너만이잖아) */
const PARTICLE_COPULA = new Set(['이야', '이에요', '이었어', '이지', '인데', '이잖아', '이라고', '일까']);
const particleCopula: CopulaDef[] = copula.filter((c) => PARTICLE_COPULA.has(c.cons));

// ---------------------------------------------------------------------------
// 어미 표
// ---------------------------------------------------------------------------

const endings: EndingDef[] = [];
function E(d: EndingDef): void {
  endings.push(d);
}

// 어/아 계열(보조용언 '주다·보다' 등은 따로 낱말로 분석)
E({ id: 'eo', attach: 'eo', suffix: '', pos: 'both', tail: 'EO', note: '어미 -어/아' });
E({ id: 'eo-yo', attach: 'eo', suffix: '요', pos: 'both', note: '어미 -어요/아요' });
E({ id: 'eo-seo', attach: 'eo', suffix: '서', pos: 'both', note: '어미 -어서/아서' });
E({ id: 'eo-seoyo', attach: 'eo', suffix: '서요', pos: 'both', note: '어미 -어서요/아서요' });
E({ id: 'eo-do', attach: 'eo', suffix: '도', pos: 'both', tail: 'EODO', note: '어미 -어도/아도' });
E({ id: 'eo-ya', attach: 'eo', suffix: '야', pos: 'both', tail: 'EOYA', note: '어미 -어야/아야' });
E({ id: 'eo-yaji', attach: 'eo', suffix: '야지', pos: 'both', note: '어미 -어야지/아야지' });
E({ id: 'eo-yagesseo', attach: 'eo', suffix: '야겠어', pos: 'both', note: '어미 -어야겠어/아야겠어' });
E({ id: 'eo-yagetda', attach: 'eo', suffix: '야겠다', pos: 'both', note: '어미 -어야겠다/아야겠다' });
E({ id: 'eo-ra', attach: 'eo', suffix: '라', pos: 'v', note: '어미 -어라/아라(명령)' });

// 과거 었/았 계열
const PAST: Array<[string, EndingDef['tail']?]> = [
  ['어'], ['어요'], ['다'], ['지'], ['죠'], ['네'], ['네요'], ['는데'], ['는데요'], ['으니까'], ['을까'], ['을까요'],
  ['으면', 'MYEON'], ['잖아'], ['잖아요'], ['거든'], ['거든요'], ['고'], ['지만'], ['니'], ['냐'], ['나'], ['구나'],
  ['어도', 'EODO'], ['어야', 'EOYA'], ['을'], ['던'], ['는지'], ['대'], ['습니다'], ['습니까'], ['다고'], ['을걸'], ['을지'],
  ['으니'], ['더라'], ['겠어'],
  // 간접 인용형(-었다는/-었다니/-었다며/-었다면/-었대요/-었다니까/-었냐고)
  ['다는'], ['다니'], ['다며'], ['다면'], ['대요'], ['다니까'], ['다는데'], ['냐고'],
];
for (const [suffix, tail] of PAST) {
  E({ id: `past-${suffix}`, attach: 'past', suffix, pos: 'both', tail, note: `어미 -었${suffix}/았${suffix}(과거)` });
}

// 으 계열(받침 뒤 '으' 삽입, ㄹ 어간은 ㄴ·ㅅ 앞에서 ㄹ 탈락)
const EU: Array<[string, 'v' | 'both', EndingDef['tail']?]> = [
  ['면', 'both', 'MYEON'], ['면서', 'both'], ['니까', 'both'], ['니까요', 'both'], ['세요', 'both'], ['셔', 'both'],
  ['셨어', 'both'], ['셨어요', 'both'], ['셨지', 'both'], ['셨네', 'both'], ['셨는데', 'both'], ['셨으면', 'both'],
  ['시고', 'both'], ['시면', 'both'], ['시지', 'both'], ['신', 'both'], ['려고', 'v'], ['려고요', 'v'], ['려면', 'v'], ['러', 'v'],
  // 명령 인용형(먹으라고, 가라고). 줄임형 -(으)래(가래)는 두지 않는다: 부사 '오래'가 오다 + 래로 읽힌다
  ['라고', 'v'],
  // 까닭(더우니, 먹으니): 없으면 '더우니'가 더 + [울다]로 읽힌다
  ['니', 'both'],
];
for (const [suffix, pos, tail] of EU) {
  E({ id: `eu-${suffix}`, attach: 'eu', suffix, pos, tail, note: `어미 -(으)${suffix}` });
}

// 받침 ㄴ/ㄹ 더하기 계열
const JONG: Array<['ㄴ' | 'ㄹ', string, 'v' | 'a' | 'both', string]> = [
  ['ㄴ', '', 'both', '관형형 -(으)ㄴ'],
  ['ㄹ', '', 'both', '관형형 -(으)ㄹ'],
  ['ㄹ', '게', 'both', '어미 -(으)ㄹ게(약속)'],
  ['ㄹ', '게요', 'both', '어미 -(으)ㄹ게요(약속)'],
  ['ㄹ', '까', 'both', '어미 -(으)ㄹ까'],
  ['ㄹ', '까요', 'both', '어미 -(으)ㄹ까요'],
  ['ㄹ', '래', 'v', '어미 -(으)ㄹ래'],
  ['ㄹ', '래요', 'v', '어미 -(으)ㄹ래요'],
  ['ㄹ', '지', 'both', '어미 -(으)ㄹ지'],
  ['ㄹ', '걸', 'both', '어미 -(으)ㄹ걸'],
  ['ㄹ', '거야', 'both', '어미 -(으)ㄹ 거야'],
  ['ㄹ', '거예요', 'both', '어미 -(으)ㄹ 거예요'],
  ['ㄹ', '텐데', 'both', '어미 -(으)ㄹ 텐데'],
  ['ㄴ', '지', 'a', '어미 -(으)ㄴ지'],
  ['ㄴ', '데', 'a', '어미 -(으)ㄴ데'],
  ['ㄴ', '데요', 'a', '어미 -(으)ㄴ데요'],
];
for (const [jamo, suffix, pos, note] of JONG) {
  E({ id: `jong-${jamo}${suffix}`, attach: 'jong', jamo, suffix, pos, note });
}

// 습니다/ㅂ니다
E({ id: 'formal-da', attach: 'formal', suffix: '니다', pos: 'both', note: '어미 -습니다/ㅂ니다' });
E({ id: 'formal-kka', attach: 'formal', suffix: '니까', pos: 'both', note: '어미 -습니까/ㅂ니까' });

// 동사 현재 평서 는다/ㄴ다 계열
E({ id: 'nda-da', attach: 'nda', suffix: '다', pos: 'v', note: '어미 -는다/ㄴ다' });
E({ id: 'nda-dae', attach: 'nda', suffix: '대', pos: 'v', note: '어미 -는대/ㄴ대' });
E({ id: 'nda-dago', attach: 'nda', suffix: '다고', pos: 'v', note: '어미 -는다고/ㄴ다고' });
// 간접 인용형(먹는다는, 간다니, 사랑한다며, 온다면, 간대요, 간다니까, 간다는데)
for (const suffix of ['다는', '다니', '다며', '다면', '대요', '다니까', '다는데']) {
  E({ id: `nda-${suffix}`, attach: 'nda', suffix, pos: 'v', note: `어미 -는${suffix}/ㄴ${suffix}(인용)` });
}

// 그대로 계열
const BASE: Array<[string, 'v' | 'a' | 'both', string, EndingDef['tail']?]> = [
  ['다', 'both', '어미 -다(기본형)'],
  ['고', 'both', '어미 -고', 'GO'],
  ['지', 'both', '어미 -지', 'JI'],
  ['죠', 'both', '어미 -죠'],
  ['지만', 'both', '어미 -지만'],
  ['게', 'both', '어미 -게', 'GE'],
  ['기', 'both', '어미 -기(명사형)'],
  ['네', 'both', '어미 -네'],
  ['네요', 'both', '어미 -네요'],
  ['자', 'v', '어미 -자(권유)'],
  ['는', 'v', '관형형 -는'],
  ['는데', 'v', '어미 -는데'],
  ['는데요', 'v', '어미 -는데요'],
  ['는지', 'v', '어미 -는지'],
  ['는구나', 'v', '어미 -는구나'],
  ['구나', 'a', '어미 -구나'],
  ['대', 'a', '어미 -대'],
  ['다고', 'a', '어미 -다고'],
  ['냐', 'both', '어미 -냐'],
  ['니', 'both', '어미 -니'],
  ['나', 'both', '어미 -나'],
  ['나요', 'both', '어미 -나요'],
  ['잖아', 'both', '어미 -잖아'],
  ['잖아요', 'both', '어미 -잖아요'],
  ['거든', 'both', '어미 -거든'],
  ['거든요', 'both', '어미 -거든요'],
  ['겠어', 'both', '어미 -겠어'],
  ['겠어요', 'both', '어미 -겠어요'],
  ['겠다', 'both', '어미 -겠다'],
  ['겠지', 'both', '어미 -겠지'],
  ['더라', 'both', '어미 -더라'],
  ['던', 'both', '관형형 -던'],
  // 간접 인용형: 권유(가자고)·물음(먹냐고)·형용사 평서(미안하다는, 좋다며, 아프다니, 싫대요)
  ['자고', 'v', '어미 -자고(권유 인용)'],
  ['냐고', 'both', '어미 -냐고(물음 인용)'],
  ['다는', 'a', '어미 -다는(인용)'],
  ['다니', 'a', '어미 -다니(인용)'],
  ['다며', 'a', '어미 -다며(인용)'],
  ['다면', 'a', '어미 -다면'],
  ['다는데', 'a', '어미 -다는데(인용)'],
  ['다니까', 'a', '어미 -다니까(인용)'],
  ['대요', 'a', '어미 -대요(인용)'],
  ['다고요', 'a', '어미 -다고요(인용)'],
];
for (const [suffix, pos, note, tail] of BASE) {
  E({ id: `base-${suffix}`, attach: 'base', suffix, pos, tail, note });
}

// ---------------------------------------------------------------------------
// 명시한 예외(R5) — docs/EXCEPTIONS.md 와 같은 내용
// ---------------------------------------------------------------------------

const exceptions: ExceptionDef[] = [
  {
    surface: '안',
    drop: ['알다'],
    keep: '부정 부사 안(무료)',
    reason: '단독 "안"은 거의 언제나 부정 부사다. 알다의 관형형 "안"은 만들지 않는다(명세 R5).',
  },
  {
    surface: '아니',
    drop: ['알다'],
    keep: '응답 아니(무료)',
    reason: '단독 "아니"는 응답이다. 알다+니("아니?")는 만들지 않는다(명세 R5). 물음은 "알아?"로 쓴다.',
  },
  {
    surface: '아냐',
    drop: ['알다'],
    keep: '부정 아니다의 "아냐"(무료)',
    reason: '"아냐"는 거의 언제나 "아니야"의 준말이다. 알다+냐("아냐?")는 만들지 않는다. 물음은 "알아?"로 쓴다.',
  },
  {
    surface: '말',
    drop: ['free:말다'],
    keep: '명사 말(이동, 말하다의 어근)',
    reason: '단독 "말"은 명사다. 말다의 관형형 "말"("하지 말 것")은 만들지 않는다. 금지는 "하지 마"·"말고"로 쓴다.',
  },
  {
    surface: '잘',
    drop: ['자다'],
    keep: '부사 잘(이동)',
    reason: '"잘 자"의 "잘"은 부사다. 자다의 관형형 "잘"("잘 시간")은 만들지 않는다. 같은 뜻은 "자는 시간"·"잘게"로 쓴다.',
  },
  {
    surface: '전',
    drop: ['전'],
    keep: '대명사 전(저는의 준말, 무료)',
    reason: '맨형 "전"은 "저는"의 준말(대명사)로 읽는다. 시간 명사 [전]은 조사 결합형(전에·전부터·전까지·전엔·전이야)으로 센다. 맨형도 "먹기 전", "10분 전"처럼 시간 앞말 뒤에서는 문맥 규칙으로 [전]이다.',
  },
  {
    surface: '자기',
    drop: ['자다'],
    keep: '대명사 자기(무료)',
    reason: '단독 "자기"는 대명사·호칭으로 읽는다. 자다의 명사형 "자기"는 만들지 않는다. 다만 바로 뒤에 시간 명사 [전]이 오면("자기 전에", "자기 전") 문맥 규칙으로 [자다]로 센다.',
  },
];

export const WM_RULES_1: RulesDef = {
  version: 'wm-rules-1',
  particles,
  maxParticleChain: 3,
  copula,
  particleCopula,
  endings,
  auxPermits: {
    주: ['EO'],
    보: ['EO'],
    버리: ['EO'],
    두: ['EO'],
    놓: ['EO'],
    싶: ['GO'],
    있: ['GO', 'EO'],
  },
  auxAcrossSpace: true,
  exceptions,
  numberUnits: ['시', '분', '초', '시간', '일', '월', '년', '개', '번', '명', '살', '주', '층', '원', '정거장'],
  vocative: { cons: '아', vowel: '야', note: '호격 조사 -아/야' },
  nameSuffix: '이',
  chips: ['ㅋㅋ', 'ㅎㅎ', 'ㅠㅠ'],
  jamoSuggest: { ㅇㅇ: '응', ㄴㄴ: '아니', ㅇㅋ: '응', ㄱㅅ: '고마워' },
  adnominalEndings: ['jong-ㄴ', 'jong-ㄹ', 'base-는', 'base-던', 'past-을', 'past-던'],
  boundNouns: [
    { base: '거', particles: 'all', copula: true, extra: ['걸', '건', '건데', '건지'] },
    { base: '것', particles: 'all', copula: true, extra: [] },
    { base: '수', particles: 'all', copula: false, extra: [] },
  ],
  numberHosts: ['몇'],
  // 의존 명사 거·것·수를 받는 무료 관형어: 지시·의문 관형사, 소유 대명사(내·네·제), 누구(누구 거야?)
  adnominalHosts: ['이', '그', '저', '이런', '그런', '저런', '무슨', '어떤', '어느', '내', '네', '제', '누구'],
  context: {
    timeNoun: {
      lexemeId: '전',
      bare: '전',
      bareFreeId: '저(대명사)',
      note: '명사 전(시간, 앞말 문맥)',
      afterEndings: ['base-기'],
      afterUnits: ['초', '분', '시간', '시', '일', '주', '월', '년'],
      afterLexemes: ['시간', '조금', '아까', '하루'],
    },
    nominalizedBeforeTime: [
      { surface: '자기', freeId: '자기', lexemeId: '자다', endingId: 'base-기', note: '어미 -기(명사형) · 시간 명사 앞' },
    ],
  },
};
