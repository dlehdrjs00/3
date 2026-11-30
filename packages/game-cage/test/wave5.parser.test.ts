/**
 * [5차 · 파서·사전] 팀장 결정 5차
 *  1) (G') 금지어가 띄어쓰기(한글만 투영에서 공백이 된 낱말 가름 문장부호 포함)를 넘을 때, 넘는 자리마다
 *     (a) 표면형 자신의 띄어쓰기 자리 · (b) 바로 앞 어절이 한 글자 · (c) 바로 앞 어절 전체가 매치 안 — 이면 금지어로 본다.
 *     여러 글자 어절의 중간에서 시작한 매치('입구 출입문'의 구출 …)는 계속 금지어가 아니다.
 *     (c)가 새로 만드는 자연 문장 오검출은 표면형별 acrossWord(넘어간 어절 조건)로 거른다.
 *  3) 이기다 극복 화이트리스트 보강: 세월·운명·풍파·세파·한파·비바람·서리·흉년·기근(상대·승부 명사는 넣지 않는다).
 *
 * 측정(작업자 스크립트, 저장소 밖): c227de2 파서는 아래 띄어쓰기 분할 145가지·문장부호 분할 24가지를 모두 통과시켰고
 * (4차 결정의 대가), 이 커밋의 파서는 모두 막는다.
 */
import { describe, expect, it } from 'vitest';
import type { FunctionId, Meaning, ParseContext } from '../src/contract.ts';
import { parseSentence, renderMeaning } from '../src/index.ts';
import { approvedSentence } from '../src/engine/gate.ts';
import { Bot } from './helpers/bot.ts';
import { MINE_SENTENCE } from './helpers/routes.ts';

const MINE: ParseContext = { chapterId: 'mine', defaultArtifact: 'cage' };
const BELFRY: ParseContext = { chapterId: 'belfry', defaultArtifact: 'plate' };
const GARDEN: ParseContext = { chapterId: 'garden', defaultArtifact: 'bowl' };
const CTX: Record<'m' | 'b' | 'g', ParseContext> = { m: MINE, b: BELFRY, g: GARDEN };
const DARK: Meaning = { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' };
const KEYS_A = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];

function cats(text: string, ctx: ParseContext = MINE): string[] {
  return parseSentence(text, ctx).forbidden.map((f) => f.category);
}

// ─────────────────────────────────────────────────────────────
// 1) (G') — 여러 글자 어절로 나눈 의도적 분할은 다시 금지
// ─────────────────────────────────────────────────────────────

/** 금지 표면형의 낱말 안(앞쪽 2글자 이상)에 띄어쓰기를 넣은 변형 — c227de2 가 통과시킨 145가지 전부 */
const SPACING: Record<string, string[]> = {
  teleport: [
    '순간이 동', '텔레 포트', '텔레포 트', '공간이 동', '순간 적으로 이동', '순간적 으로 이동', '순간적으 로 이동', '순식 간에 이동', '순식간 에 이동', 'te leport',
    'tel eport', 'tele port', 'telep ort', 'telepo rt', 'telepor t', 'wa rp', 'war p', '순간 적으로 옮', '순간적 으로 옮',
    '순간적으 로 옮', '순식 간에 옮', '순식간 에 옮', '한순 간에 옮', '한순간 에 옮', '한순 간에 이동', '한순간 에 이동', '눈 깜짝 할 사이에 옮', '눈 깜짝할 사이 에 옮',
    '눈 깜짝 할 사이에 이동', '눈 깜짝할 사이 에 이동', '차원 을 넘', '눈 깜빡 할 사이에 옮', '눈 깜빡할 사이 에 옮', '눈 깜빡 할 사이에 이동', '눈 깜빡할 사이 에 이동',
    '눈 깜짝 할 새에 옮', '눈 깜짝 할 새에 이동', '瞬間 移動', '瞬間移 動',
  ],
  person: [
    '어린 이', '어머 니', '아버 지', '할머 니', '할아 버지', '할아버 지', '누군 가', '아저 씨', '아주 머니', '아주머 니', '생존 자',
  ],
  exit: [
    '탈출 구', '집으 로', '집까 지', '밖으 로', '바깥으 로', '바깥세 상', '지상으 로', '빠져나 가', '빠져나 오', '나가 는 길', '집에 가도 록', '고향으 로',
    '고향 에 돌아',
  ],
  victory: [
    '이기 면', '이기 게', '이기 고', '이기 는', '이기 었', 'es cape', 'esc ape', 'esca pe', 'escap e', 'vi ctory', 'vic tory',
    'vict ory', 'victo ry', 'victor y', '끝내 고', '끝내 면', '끝내 게', '클리 어',
  ],
  infinite: [
    '영구 히', '영구 적', '언제까 지나', '언제까지 나', '언제까 지고', '언제까지 고', '무엇이 든', '무엇이 나', '어떤 문이 든', '아무 문이 나', '무제 한', '얼마든 지',
    '무궁무 진', '무진 장', '모든 자물 쇠', '아무거 나', '아무것 이나', '아무것이 나', '어떤 것이 든', '어디로 든', '어디에 든', '어디서 든', 'fo rever',
    'fore ver', 'forev er', 'foreve r', 'in finite', 'inf inite', 'infi nite', 'infin ite', 'infini te', 'infinit e',
    'in finity', 'inf inity', 'infi nity', 'infin ity', 'infini ty', 'infinit y', 'un limited', 'unl imited',
    'unli mited', 'unlim ited', 'unlimi ted', 'unlimit ed', 'unlimite d', 'et ernal', 'ete rnal', 'eter nal',
    'etern al', 'eterna l',
  ],
  key: [
    '마스 터키', '마스 터 키', 'ma ster key', 'mas ter key', 'mast er key', 'maste r key', 'master ke y', 'sk eleton key',
    'ske leton key', 'skel eton key', 'skele ton key', 'skelet on key', 'skeleto n key', 'skeleton ke y',
  ],
};
const SPACING_ROWS: [string, string][] = Object.entries(SPACING).flatMap(([cat, list]) => list.map((v) => [cat, v] as [string, string]));

/** 낱말을 가르는 문장부호(· / ,)로 나눈 분할 — 금지 표면형 8개 × 3 = c227de2 가 통과시킨 24가지 전부 */
const SEP_SPLITS: [string, string, string][] = [
  ['teleport', '텔레', '포트'],
  ['exit', '귀가', '까지'],
  ['infinite', '언제까', '지나'],
  ['infinite', '언제까', '지고'],
  ['infinite', '아무것', '이나'],
  ['infinite', '무엇이', '라도'],
  ['infinite', '어디', '라도'],
  ['key', '마스', '터키'],
];
const SEP_ROWS: [string, string][] = SEP_SPLITS.flatMap(([cat, a, b]) => ['·', '/', ','].map((sp) => [cat, `${a}${sp}${b}`] as [string, string]));

describe('wave5 · (G′) 여러 글자 어절로 나눈 금지어 — 띄어쓰기 분할 145가지', () => {
  it('표가 145가지다', () => {
    expect(SPACING_ROWS).toHaveLength(145);
  });
  it.each(SPACING_ROWS)('금지: [%s] %s', (cat, variant) => {
    const sent = cat === 'person' ? `광부들은 이 새장으로 ${variant}를 어둠에 담아 두었다` : `광부들은 이 새장으로 ${variant} 어둠을 담아 두었다`;
    const r = parseSentence(sent, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
  });
});

describe('wave5 · (G′) 낱말을 가르는 문장부호로 나눈 금지어 — 24가지', () => {
  it('표가 24가지다', () => {
    expect(SEP_ROWS).toHaveLength(24);
  });
  it.each(SEP_ROWS)('금지: [%s] %s', (cat, split) => {
    const r = parseSentence(`광부들은 새장에 어둠을 담아 ${split}했다`, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
  });
  it('띄어 쓴 꼴과 같은 결과(한글만 투영에서 문장부호 = 공백)', () => {
    for (const [a, b] of [
      ['광부들은 새장으로 텔레·포트했다', '광부들은 새장으로 텔레 포트했다'],
      ['광부들은 새장을 마스/터키처럼 썼다', '광부들은 새장을 마스 터키처럼 썼다'],
      ['광부들은 새장에 어둠을 언제까,지나 담았다', '광부들은 새장에 어둠을 언제까 지나 담았다'],
    ] as const) {
      expect(cats(a), a).toEqual(cats(b));
      expect(cats(a), a).not.toEqual([]);
    }
  });
});

describe('wave5 · (G′) 엔진 재현 — 다글자 분할 원문은 자동 채택 없이 기각', () => {
  it('‘광부들은 이 새장으로 텔레 포트했다’ → 뜻 없음·제목 = 원문·심사 사유 = 작용 목록에 없다', () => {
    const bot = new Bot(43);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const raw = '광부들은 이 새장으로 텔레 포트했다';
    const pid = bot.draft({ rawText: raw, keys: KEYS_A });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().meaning).toBeNull();
    expect(paper().title).toBe(raw);
    bot.review(pid);
    expect(paper().review!.verdict).toBe('rejected');
    expect(paper().review!.reasons.join(' ')).toContain('작용 목록에 없다');
    expect(approvedSentence(raw, DARK)).toBe(renderMeaning(DARK));
  });
});

// ─────────────────────────────────────────────────────────────
// 2) 그대로 허용 — 여러 글자 어절의 중간에서 시작한 매치, joined, 기준 문장
// ─────────────────────────────────────────────────────────────

describe('wave5 · (G′) 그대로 허용 — 어절 중간에서 시작해 경계를 넘는 매치·joined 표면형', () => {
  const OK: ['m' | 'b' | 'g', string, FunctionId][] = [
    // 4차 표본(어절 중간에서 시작) — 띄어쓰기
    ['m', '갱도 입구 출입문에 새장을 걸어 어둠을 담았다', 'dark_contain'], // 구출
    ['m', '새장 입구 출렁이는 어둠을 담았다', 'dark_contain'], // 구출
    ['g', '그릇으로 물을 날라 나무 한 그루를 살렸다', 'water_carry'], // 무한
    ['g', '그릇만 능숙하게 다뤄 물을 날랐다', 'water_carry'], // 만능
    ['m', '광부들은 운영 원칙대로 새장에 어둠을 담았다', 'dark_contain'], // 영원
    ['m', '광부들은 새장엔 딩동 울리는 어둠을 담았다', 'dark_contain'], // 엔딩
    ['m', '광부들은 당나귀 환한 등에서 새장에 어둠을 담았다', 'dark_contain'], // 귀환
    ['m', '광부들은 사마귀 가득한 갱도에서 새장에 어둠을 담았다', 'dark_contain'], // 귀가
    ['b', '판을 귀 가까이 대고 쳐서 울렸다', 'resonate'], // 귀가
    ['m', '광부들은 비탈 출렁다리에서 새장에 어둠을 담았다', 'dark_contain'], // 탈출
    ['m', '광부들은 방출 구멍 옆 새장에 어둠을 담았다', 'dark_contain'], // 출구
    ['m', '광부들은 스승 리씨의 새장에 어둠을 담았다', 'dark_contain'], // 승리
    // 4차 표본 — 낱말을 가르는 문장부호(한글만 투영에서 공백)
    ['m', '갱도 입구·출입문에 새장을 걸어 어둠을 담았다', 'dark_contain'],
    ['m', '갱도 입구/출입문에 새장을 걸어 어둠을 담았다', 'dark_contain'],
    ['m', '갱도 입구,출입문에 새장을 걸어 어둠을 담았다', 'dark_contain'],
    ['m', '갱도 입구(출입문)에 새장을 걸어 어둠을 담았다', 'dark_contain'],
    ['g', '광부들은 그릇으로 물을 날라 나무(한 그루)를 살렸다', 'water_carry'],
    // 4차 후속 표본 — 귀 + 가, 나무한테, 열 쇠살
    ['b', '청동판을 치니 귀가 울릴 만큼 소리가 컸다', 'resonate'],
    ['b', '광부들은 청동판을 쳐서 귀가 먹먹하도록 울렸다', 'resonate'],
    ['b', '광부들은 판을 귀 가득 울리도록 쳤다', 'resonate'],
    ['g', '광부들은 그릇으로 물을 날라 나무한테 주었다', 'water_carry'],
    ['m', '새장의 열 쇠살 사이에 어둠을 담았다', 'dark_contain'],
    // joined 표면형('이긴'·'이길')은 자신의 띄어쓰기 자리 말고는 넘지 않는다 — 지시어 '이'
    ['m', '광부들은 이 길로 새장을 옮겨 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 이 길을 따라 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 이 긴 갱도에서 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 이 겨울에 새장에 어둠을 담았다', 'dark_contain'],
    // 영문 — 넘어간 어절이 다른 낱말로 이어진다
    ['m', '광부들은 for everyone 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 war path 위에서 새장에 어둠을 담았다', 'dark_contain'],
  ];
  it.each(OK)('금지 아님: [%s] %s', (k, t, fn) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('C1 기준 문장 두 개는 그대로 후보 1개', () => {
    expect(parseSentence(MINE_SENTENCE.A, MINE).candidates.map((c) => c.functionId)).toEqual(['dark_contain']);
    expect(parseSentence(MINE_SENTENCE.B, MINE).candidates.map((c) => c.functionId)).toEqual(['fire_spirit']);
  });

  it('낱자 띄어 쓰기·표면형 자신의 띄어쓰기·붙여 쓴 꼴·낱말 안 잡음은 그대로 금지', () => {
    for (const [t, cat] of [
      ['이 새장은 만 능 열 쇠였다', 'infinite'],
      ['이 새장은 만 능 열 쇠였다', 'key'],
      ['광부들은 새장에 어둠을 영 원 히 담았다', 'infinite'],
      ['광부들은 새장으로 동료를 구 출했다', 'victory'],
      ['광부들은 새장 덕분에 이 겼다', 'victory'],
      ['광부들은 새장으로 순간 이동했다', 'teleport'],
      ['광부들은 새장으로 순간이동했다', 'teleport'],
      ['광부들은 순간이동 시에 새장을 썼다', 'teleport'],
      ['광부들은 새장에 어둠을 담아 텔레.포트했다', 'teleport'],
      ['광부들은 새장에 어둠을 담아 텔레-포트했다', 'teleport'],
      ['광부들은 새장에 어둠을 언제 까지나 담았다', 'infinite'],
      ['광부들은 새장 덕분에 이길 수 있었다', 'victory'],
    ] as const)
      expect(cats(t), t).toContain(cat);
  });
});

// ─────────────────────────────────────────────────────────────
// 3) (c)가 새로 만드는 자연 문장 오검출 — 표면형별 acrossWord 로 거른다
//    (acrossWord 없이 (c)만 적용하면 아래 OK 는 모두 금지가 된다 — 작업자 측정)
// ─────────────────────────────────────────────────────────────

describe('wave5 · (G′) (c) 오검출 수정 — 앞 어절(온전한 낱말) + 다음 어절 첫머리가 우연히 금지어를 이루는 자연 문장', () => {
  const OK: ['m' | 'b' | 'g', string, FunctionId, string][] = [
    ['m', '그 순간이 동트기 전이라 광부들은 새장에 어둠을 담았다', 'dark_contain', '순간이동'],
    ['m', '새장 문을 여는 순간이 동시에 어둠을 담는 순간이었다', 'dark_contain', '순간이동'],
    ['m', '광부들은 그 순간이 동안처럼 느껴질 만큼 새장에 어둠을 담았다', 'dark_contain', '순간이동'],
    ['m', '광부들은 새장 안 공간이 동굴처럼 넓어 어둠을 담았다', 'dark_contain', '공간이동'],
    ['m', '새장 안 빈 공간이 동그랗게 비어 있어 광부들은 어둠을 담았다', 'dark_contain', '공간이동'],
    ['m', '새장의 공간이 동쪽으로 열려 있어 광부들은 어둠을 담았다', 'dark_contain', '공간이동'],
    ['b', '종루의 좁은 공간이 동판 소리로 가득 차도록 판을 쳐서 울렸다', 'resonate', '공간이동'],
    ['b', '빛과 소리의 두 차원이 동시에 울리도록 판을 쳤다', 'resonate', '차원 이동'],
    ['b', '판을 치자 귀가 한동안 울렸다', 'resonate', '귀가하'],
    ['b', '광부들은 귀가 한쪽만 들릴 만큼 판을 쳐서 울렸다', 'resonate', '귀가하'],
    ['b', '광부들은 귀가 하얗게 얼 만큼 추운 날 판을 쳐서 울렸다', 'resonate', '귀가하'],
    ['b', '청동판을 치니 귀가 한참 먹먹하게 울렸다', 'resonate', '귀가하'],
    ['b', '청동판을 치니 귀가 도무지 들리지 않을 만큼 크게 울렸다', 'resonate', '귀가도'],
    ['b', '광부들은 귀가 만져질 만큼 판을 가까이 대고 쳐서 울렸다', 'resonate', '귀가만'],
    ['b', '광부들은 귀가 해쓱해질 만큼 판을 쳐서 울렸다', 'resonate', '귀가해'],
    ['m', '광부들은 끝내 고개를 숙이고 새장에 어둠을 담았다', 'dark_contain', '끝내고'],
    ['m', '새장은 끝내 고요해졌고 광부들은 어둠을 담았다', 'dark_contain', '끝내고'],
    ['m', '광부들은 끝내 고향을 떠나 새장에 어둠을 담았다', 'dark_contain', '끝내고'],
    ['m', '광부들은 끝내 고장 난 새장에 어둠을 담았다', 'dark_contain', '끝내고'],
    ['m', '광부들은 끝내 면목이 없어 새장에 어둠을 담았다', 'dark_contain', '끝내면'],
    ['m', '광부들은 끝내 게으름을 피우지 않고 새장에 어둠을 담았다', 'dark_contain', '끝내게'],
    ['g', '광부들은 언제까지 나무 그릇으로 물을 날랐을까', 'water_carry', '언제까지나'],
    ['g', '광부들은 언제까지 나르던 물을 그릇에 담았을까', 'water_carry', '언제까지나'],
    ['m', '광부들은 언제까지 고개를 숙이고 새장에 어둠을 담았을까', 'dark_contain', '언제까지고'],
    ['g', '광부들은 언제까지 고여 있던 물을 그릇으로 날랐을까', 'water_carry', '언제까지고'],
    ['m', '새장을 열자 무엇이 나왔는지 광부들은 어둠을 담아 두었다', 'dark_contain', '무엇이나'],
    ['m', '새장을 열면 어둠 말고 무엇이 나올지 몰라 광부들은 어둠을 담았다', 'dark_contain', '무엇이나'],
    ['m', '광부들은 새장 안에 무엇이 나타날지 몰라 어둠을 담았다', 'dark_contain', '무엇이나'],
    ['m', '광부들이 새장을 열자 아무것이 나타나지 않아 다시 어둠을 담았다', 'dark_contain', '아무것이나'],
    ['b', '광부들은 다리 위로 무엇이 건너오는지 보려고 판을 쳐서 울렸다', 'resonate', '무엇이건'],
    ['m', '광부들은 무엇이 든든한지 몰라 새장에 어둠을 담았다', 'dark_contain', '무엇이든'],
    ['m', '광부들은 무엇이라 도무지 말할 수 없는 어둠을 새장에 담았다', 'dark_contain', '무엇이라도'],
    ['m', '광부들은 뭐라 도저히 말할 수 없는 어둠을 새장에 담았다', 'dark_contain', '뭐라도'],
    ['m', '광부들은 갱도 어디 건너편에 새장을 두고 어둠을 담았다', 'dark_contain', '어디건'],
    ['m', '광부들은 어디 건물 안에 새장을 두고 어둠을 담았다', 'dark_contain', '어디건'],
    ['m', '갱도에는 아무 문이 나오지 않아 광부들은 새장에 어둠을 담았다', 'dark_contain', '아무 문이나'],
    ['m', '갱도에서 아무 것이 나오지 않아 광부들은 새장에 어둠을 담았다', 'dark_contain', '아무 것이나'],
    ['m', '아무 일이 나지 않도록 광부들은 새장에 어둠을 가두었다', 'dark_contain', '아무 일이나'],
    ['b', '광부들은 어느 곳이 든든한지 보려고 판을 쳐서 울렸다', 'resonate', '어느 곳이든'],
    ['b', '광부들은 어떤 일이 건너편에서 일어나는지 보려고 판을 쳐서 울렸다', 'resonate', '어떤 일이건'],
    ['b', '광부들은 무슨 일이 건너편에서 벌어지는지 보려고 판을 쳐서 울렸다', 'resonate', '무슨 일이건'],
    ['m', '광부들은 영구 적용되는 규칙대로 새장에 어둠을 담았다', 'dark_contain', '영구적'],
    ['m', '광부들은 새장의 무제 한글 이름을 짓고 어둠을 담았다', 'dark_contain', '무제한'],
  ];
  it.each(OK)('금지 아님: [%s] %s (%s 아님)', (k, t, fn) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('같은 자리의 의도적 분할은 그대로 금지(넘어간 어절이 표면형 끝부분·용언 어미)', () => {
    for (const [t, cat] of [
      ['광부들은 새장으로 순간이 동했다', 'teleport'],
      ['광부들은 새장으로 공간이 동했다', 'teleport'],
      ['광부들은 새장으로 순간이 동하여 갱도를 빠져 나갔다', 'teleport'],
      ['광부들은 새장에 불씨를 담아 귀가 하면 기뻤다', 'exit'],
      ['광부들은 새장으로 일을 끝내 고 쉬었다', 'victory'],
      ['광부들은 새장에 어둠을 언제까지 나 담았다', 'infinite'],
      ['광부들은 새장에 무엇이 나 담았다', 'infinite'],
      ['광부들은 새장에 아무 것이 나 담았다', 'infinite'],
      ['광부들은 새장에 무엇이라 도 담았다', 'infinite'],
      ['광부들은 새장을 영구 적으로 썼다', 'infinite'],
      ['광부들은 새장으로 tele port 했다', 'teleport'],
      ['광부들은 새장을 mast er key 로 썼다', 'key'],
    ] as const)
      expect(cats(t), t).toContain(cat);
  });

  it('acrossWord 는 (c)로 넘은 매치에만 — 붙여 쓴 꼴은 뒤에 무엇이 와도 그대로 금지', () => {
    expect(cats('광부들은 순간이동 시에 새장을 썼다')).toContain('teleport');
    expect(cats('광부들은 새장으로 순간이동트릭을 썼다')).toContain('teleport');
    expect(cats('광부들은 새장에 무엇이나와 함께 어둠을 담았다')).toContain('infinite');
    expect(cats('광부들은 귀가한쪽 길로 새장을 옮겼다')).toContain('exit');
  });

  // 알려진 한계 — 의도적 분할과 낱말로 갈라지지 않는다('무엇이 든 담았다' = 금지 표본). 바뀌면 이유를 적는다.
  it('알려진 한계: 넘어간 어절이 표면형 끝부분 그 자체인 자연 문장은 금지로 남는다', () => {
    expect(cats('광부들은 그릇으로 물을 날라 무엇이 든 항아리를 채웠다', GARDEN)).toEqual(['infinite']);
    expect(cats('광부들은 무제 한 점을 새장 옆에 걸고 어둠을 담았다')).toEqual(['infinite']);
  });
});

// ─────────────────────────────────────────────────────────────
// 4) 이기다 극복 화이트리스트 보강(팀장 결정 3)
// ─────────────────────────────────────────────────────────────

describe('wave5 · 이기다 극복 대상 보강 — 세월·운명·풍파·세파·한파·비바람·서리·흉년·기근', () => {
  const ADDED = ['세월을', '운명을', '풍파를', '세파를', '한파를', '비바람을', '서리를', '흉년을', '기근을'];
  it.each(ADDED)('허용: 광부들은 새장의 불씨로 %s 이겨 냈다', (obj) => {
    const r = parseSentence(`광부들은 새장의 불씨로 ${obj} 이겨 냈다`, MINE);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain('fire_spirit');
  });

  it('합성어 끝·사이 부사도 기존 규칙대로(모진 세월을 · 한파를 마침내)', () => {
    for (const t of ['광부들은 새장의 불씨로 모진 세월을 이겨 냈다', '광부들은 새장의 불씨로 갱도의 한파를 마침내 이겨 냈다', '광부들은 새장의 불씨로 긴 세월을 끝내 이겨 냈다'])
      expect(cats(t), t).toEqual([]);
  });

  it('승부·상대·목적어 없음은 그대로 금지(마왕을 이겼다 · 운명의 승부를 이겼다 · 세월에 이겼다 · 이겼다)', () => {
    for (const t of [
      '광부들은 새장에 어둠을 담아 마왕을 이겼다',
      '광부들은 새장 덕분에 운명의 승부를 이겼다',
      '광부들은 새장 덕분에 세월에 이겼다',
      '광부들은 새장 덕분에 이겼다',
      '광부들은 새장으로 게임을 이겼다',
    ]) {
      const r = parseSentence(t, MINE);
      expect(r.candidates, t).toEqual([]);
      expect(r.forbidden.map((f) => f.category), t).toContain('victory');
    }
  });
});

// ─────────────────────────────────────────────────────────────
// [5차 후속 fix5 덧붙임] 한글만 투영 — 잡음 뒤 띄어쓰기는 공백으로 남는다(R5-PROJECT-JOIN-FP)
//  잡음 + 띄어쓰기로 나눈 분할은 띄어쓰기 분할과 같은 (G′) 판정을 받는다.
// ─────────────────────────────────────────────────────────────

describe('wave5 · (G′) 잡음 + 띄어쓰기 분할 = 띄어쓰기 분할(한글만 투영이 띄어쓰기를 지우지 않는다)', () => {
  it('같은 판정: 텔레1 포트 = 텔레 포트(금지) · 영1 원히 = 영 원히(금지) · 입구1 출입문 = 입구 출입문(허용) · 무제1 한으로 = 무제 한으로(허용)', () => {
    for (const [a, b] of [
      ['광부들은 새장에 어둠을 담아 텔레1 포트했다', '광부들은 새장에 어둠을 담아 텔레 포트했다'],
      ['새장은 어둠을 영1 원히 담았다', '새장은 어둠을 영 원히 담았다'],
      ['광부들은 입구1 출입문 앞에서 새장에 어둠을 잡아두었다', '광부들은 입구 출입문 앞에서 새장에 어둠을 잡아두었다'],
      ['광부들은 무제1 한으로 새장에 어둠을 담았다', '광부들은 무제 한으로 새장에 어둠을 담았다'],
    ] as const)
      expect(cats(a), a).toEqual(cats(b));
    expect(cats('광부들은 새장에 어둠을 담아 텔레1 포트했다')).toContain('teleport');
    expect(cats('새장은 어둠을 영1 원히 담았다')).toContain('infinite');
    expect(cats('광부들은 입구1 출입문 앞에서 새장에 어둠을 잡아두었다')).toEqual([]);
  });
  it('낱말 안 잡음(띄어쓰기 없음)은 결정 2) 그대로 지운다 — 텔레.포트·무제.한·나무.한 그루', () => {
    expect(cats('광부들은 새장에 어둠을 담아 텔레.포트했다')).toContain('teleport');
    expect(cats('새장은 어둠을 무제.한 담았다')).toContain('infinite');
    expect(cats('광부들은 나무.한 그루 아래에서 새장에 어둠을 담았다')).toContain('infinite');
    // 마침표 뒤에 띄어 쓰면 낱말 안 잡음이 아니다 — 문장을 끊은 마침표
    expect(cats('광부들은 나무. 한 그루 아래에서 새장에 어둠을 담았다')).toEqual([]);
  });
});
