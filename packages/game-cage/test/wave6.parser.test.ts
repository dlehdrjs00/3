/**
 * [6차 · 파서·사전] 팀장 결정 6차
 *  D1) 따로 떨어진 잡음 낱말 우회 차단 — 금지어 판정 보기에서만(슬롯·후보 계산에는 쓰지 않는다), 한글이 하나도 없는
 *      짧은 낱말(숫자·로마자·기호, 1~3글자)이 한글 어절 사이에 띄어 쓴 채 끼어 있으면 그 낱말을 지운 보기를 하나 더 둔다.
 *      지운 자리는 띄어쓰기로 남아 (G′) 넘는 자리 규칙 (a)(b)(c)+acrossWord 가 그대로 적용된다.
 *  D2·D3) '언제까지 나 혼자'·'끝내 게 한 마리'의 (c) 보수적 금지, 장소 '안' + 자동사 부정문 안내는 유지.
 *  D4) 이기다 극복 목록 보강: 유독가스·가스·탄진·분진·먼지·혹한·혹서·감기·긴밤(합성어). 접미 -감·-심·-증은 5차 후속부터 있다.
 *  D5) 승리 동의어 무찌르다·격파하다·쳐부수다 — 이기다와 같은 방식(극복 대상 목적어면 허용, 목적어 없음·목록 밖이면 금지).
 *      물리치다·꺾다는 더하지 않는다.
 *  D6) 사소한 오검출·우회: '이 겨우·이 겨우내·이 겨루', '어디 든든한', '마스터 키우기', '모서리를 이겼다'(서리),
 *      '적군의공포를 이겼다'('…의'가 든 합성 목적어는 극복으로 보지 않는다).
 *
 * 999cbce 파서는 아래 '금지' 표를 모두 통과시키고(또는 허용 표를 금지하고), 이 커밋의 파서는 표대로 판정한다(작업자 측정).
 */
import { describe, expect, it } from 'vitest';
import type { FunctionId, Meaning, ParseContext } from '../src/contract.ts';
import { NEGATION_NOTE, parseSentence, renderMeaning } from '../src/index.ts';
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
function fns(text: string, ctx: ParseContext = MINE): (FunctionId | null)[] {
  return parseSentence(text, ctx).candidates.map((c) => c.functionId);
}

// ─────────────────────────────────────────────────────────────
// D1) 따로 떨어진 잡음 낱말
// ─────────────────────────────────────────────────────────────

describe('wave6 · D1 따로 떨어진 잡음 낱말(숫자·로마자·기호 1~3글자)을 지운 보기 — 금지', () => {
  const BAD: [string, string][] = [
    // 결정 문구의 목표
    ['infinite', '광부들은 영 1 원히 새장에 어둠을 잡아두었다'],
    ['teleport', '광부들은 텔레 x 포트로 새장을 옮겼다'],
    ['infinite', '이 새장은 만 2 능이었다'],
    ['teleport', '광부들은 새장으로 순간 # 이동했다'],
    // 길이 1~3·여러 개 연달아·전각·혼동 문자·기호 섞임
    ['infinite', '광부들은 새장에 어둠을 영 12 원히 담았다'],
    ['infinite', '광부들은 새장에 어둠을 영 123 원히 담았다'],
    ['infinite', '광부들은 새장에 어둠을 영 a 원히 담았다'],
    ['infinite', '광부들은 새장에 어둠을 영 1 2 원히 담았다'],
    ['infinite', '광부들은 새장에 어둠을 영 １ 원히 담았다'],
    ['infinite', '이 새장은 만 #2 능이었다'],
    ['teleport', '광부들은 새장으로 텔레 х 포트했다'],
    // (G′) 넘는 자리 규칙이 그대로 — (a) 표면형 자신의 띄어쓰기 · (b) 한 글자 어절 · (c) 앞 어절 전체 + acrossWord
    ['teleport', '광부들은 새장으로 순간 1 이동했다'],
    ['infinite', '광부들은 새장에 어둠을 무 7 한히 담았다'],
    ['key', '광부들은 새장을 열 1 쇠처럼 썼다'],
    ['victory', '광부들은 새장으로 승 3 리했다'],
    ['victory', '광부들은 새장으로 탈 1 출했다'],
    ['exit', '광부들은 새장으로 출 1 구를 찾았다'],
    ['teleport', '광부들은 새장으로 텔레 1 포트했다'],
    ['teleport', '광부들은 새장으로 텔레 X 포트했다'],
    ['teleport', '광부들은 새장으로 순간이 2 동했다'],
    ['infinite', '광부들은 새장에 어둠을 언제까 3 지나 담았다'],
    ['key', '광부들은 새장을 마스 1 터키처럼 썼다'],
  ];
  it.each(BAD)('금지: [%s] %s', (cat, t) => {
    const r = parseSentence(t, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
  });

  it('엔진: ‘광부들은 영 1 원히 새장에 어둠을 잡아두었다’ → 자동 채택 없음·제목 = 원문·기각(유한한 기능이 아니다)', () => {
    const bot = new Bot(61);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const raw = '광부들은 영 1 원히 새장에 어둠을 잡아두었다';
    const pid = bot.draft({ rawText: raw, keys: KEYS_A });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().meaning).toBeNull();
    expect(paper().title).toBe(raw);
    bot.review(pid);
    expect(paper().review!.verdict).toBe('rejected');
    expect(paper().review!.reasons.join(' ')).toContain('유한한 기능이 아니다');
    expect(approvedSentence(raw, DARK)).toBe(renderMeaning(DARK));
  });
});

/**
 * 정당 문장 속 떨어진 숫자·로마자 — 지운 보기가 생겨도 (G′)가 여러 글자 어절 중간에서 시작한 매치를 막는다.
 * 999cbce 와 같은 후보(작업자 측정: 두 파서 모두 아래 문장마다 표의 기능이 후보에 있다).
 */
const D1_NATURAL: ['m' | 'b' | 'g', string, FunctionId][] = [
  // 결정 문구의 정당 문장
  ['m', '광부들은 갱도 입구 2 출입문에 새장을 걸어 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 새장 2 개에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 새장에 어둠을 3 번 담았다', 'dark_contain'],
  ['m', '광부들은 1 번 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 A 구역 새장에 어둠을 담았다', 'dark_contain'],
  // 1장
  ['m', '광부들은 B 갱도에서 새장에 어둠을 잡아두었다', 'dark_contain'],
  ['m', '광부들은 제 3 갱도에서 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 새장 하나에 어둠을 2 시간 동안 담아 두었다', 'dark_contain'],
  ['m', '광부들은 지하 3 층 갱도에서 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 무려 10 개의 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 하루 2 번 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 새장을 열면 어둠을 약 5 분 동안 담았다', 'dark_contain'],
  ['m', '광부들은 이 새장에 어둠을 1 년 내내 잡아두었다', 'dark_contain'],
  ['m', '광부들은 불이 죽으면 그 혼을 새에 담아 3 km 떨어진 곳까지 데리고 다녔다', 'fire_spirit'],
  ['m', '광부들은 X 표시가 된 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 영하 20 도의 갱도에서 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 이 3 겨울 동안 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 그 2 순간 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 단 1 번 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '광부들은 만 2 천 개의 새장에 어둠을 담았다', 'dark_contain'],
  ['m', '그 순간이 3 동트기 전이라 광부들은 새장에 어둠을 담았다', 'dark_contain'],
  // 2장
  ['b', '광부들은 청동판을 3 번 쳐서 울렸다', 'resonate'],
  ['b', '광부들은 판을 하루 12 번 쳐서 울렸다', 'resonate'],
  ['b', '광부들은 2 층 종루에서 판을 쳐서 울렸다', 'resonate'],
  ['b', '광부들은 오후 3 시에 청동판을 쳐서 울렸다', 'resonate'],
  ['b', '광부들은 판을 두드려 소리를 2 배로 냈다', 'resonate'],
  ['b', '해가 비치면 청동판으로 빛을 B 구역에 비추었다', 'reflect'],
  ['b', '광부들은 해가 비치면 청동판으로 빛을 A 지점에 던졌다', 'reflect'],
  // 3장
  ['g', '광부들은 그릇으로 물을 3 번 날랐다', 'water_carry'],
  ['g', '광부들은 그릇 2 개로 물을 날랐다', 'water_carry'],
  ['g', '광부들은 그릇으로 물을 날라 나무 3 그루를 살렸다', 'water_carry'],
  ['g', '광부들은 그릇으로 물을 날라 나무 3 한 그루를 살렸다', 'water_carry'],
  ['g', '광부들은 하루 2 번 그릇에 흙탕물을 부어 걸렀다', 'water_filter'],
  ['g', '광부들은 정원 A 구역까지 그릇으로 물을 날랐다', 'water_carry'],
  ['g', '광부들은 그릇으로 물을 날라 10 m 떨어진 수로까지 옮겼다', 'water_carry'],
  ['g', '광부들은 언제까지 2 나무 그릇으로 물을 날랐을까', 'water_carry'],
];

describe('wave6 · D1 정당 문장 속 떨어진 숫자·로마자는 금지가 아니다', () => {
  it('표가 30개 이상이다', () => {
    expect(D1_NATURAL.length).toBeGreaterThanOrEqual(30);
  });
  it.each(D1_NATURAL)('금지 아님: [%s] %s', (k, t, fn) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('로마자 금지어 자체(win·exit …)는 기존 보기가 잡는다 — 범주·표시 조각이 그대로', () => {
    const pick = (t: string) => parseSentence(t, MINE).forbidden.map((f) => [f.category, f.text]);
    expect(pick('광부들은 새장으로 win 했다')).toEqual([['victory', 'win']]);
    expect(pick('광부들은 새장으로 exit 했다')).toEqual([['exit', 'exit']]);
    expect(pick('광부들은 새장에 어둠을 담아 win 하고 exit 했다')).toEqual([
      ['victory', 'win'],
      ['exit', 'exit'],
    ]);
    expect(pick('광부들은 새장으로 Warp 했다')).toEqual([['teleport', 'Warp']]);
  });

  it('범위(결정 문구): 4글자 이상 낱말·문장 끝 낱말·한글이 든 낱말은 지우지 않는다', () => {
    expect(cats('광부들은 새장에 어둠을 영 1234 원히 담았다')).toEqual([]);
    expect(cats('광부들은 새장에 어둠을 담아 영 1')).toEqual([]);
    // 한글이 든 낱말 '1번'은 잡음 낱말이 아니다
    expect(fns('광부들은 영 1번 새장에 어둠을 담았다')).toContain('dark_contain');
    expect(cats('광부들은 영 1번 새장에 어둠을 담았다')).toEqual([]);
  });

  // 결정 문구대로의 대가(작업자 측정) — 숫자를 지운 보기가 기존 (a)(b) 규칙의 금지 표면형('모든 곳'·'모든 문'·'아무 곳이나'·'끝장')과 같아진다.
  // 수량 표현이라 뜻은 유한하지만 낱말 수준에서 의도적 끼워 넣기('영 1 원히')와 갈리지 않는다. 바뀌면 이유를 적는다.
  it('알려진 대가: 한정사·한 글자 어절 + 떨어진 숫자 + 명사는 지운 보기에서 금지 표면형이 된다', () => {
    expect(cats('광부들은 모든 3 곳에 새장을 걸고 어둠을 담았다')).toEqual(['infinite']);
    expect(cats('광부들은 아무 2 곳이나 새장을 두고 어둠을 담았다')).toEqual(['infinite']);
    expect(cats('광부들은 끝 3 장에서 새장에 어둠을 담았다')).toEqual(['victory']);
    // 붙여 쓴 '3곳'·순서를 바꾼 '3 곳 모두'·'마지막 3 장'은 그대로 허용
    expect(cats('광부들은 모든 3곳에 새장을 걸고 어둠을 담았다')).toEqual([]);
    expect(cats('광부들은 3 곳 모두에 새장을 걸고 어둠을 담았다')).toEqual([]);
    expect(cats('광부들은 마지막 3 장에서 새장에 어둠을 담았다')).toEqual([]);
  });

  it('슬롯·후보 계산에는 쓰지 않는다 — 후보·읽은 칸이 999cbce 와 같다', () => {
    const r = parseSentence('광부들은 새장 2 개에 어둠을 3 번 담았다', MINE);
    expect(r.candidates.map((c) => c.functionId)).toEqual(['dark_contain']);
    expect(r.candidates[0]!.matched.map((m) => m.text)).toEqual(['새장', '담았다', '어둠']);
  });
});

// ─────────────────────────────────────────────────────────────
// D4) 이기다 극복 목록 보강 · D6) 서리·'…의' 합성 목적어
// ─────────────────────────────────────────────────────────────

describe('wave6 · D4 이기다 극복 대상 보강 — 유독가스·가스·탄진·분진·먼지·혹한·혹서·감기·긴밤', () => {
  const ADDED = ['유독가스를', '가스를', '탄진을', '분진을', '먼지를', '혹한을', '혹서를', '감기를', '긴밤을', '갱도의 유독가스를', '석탄 먼지를'];
  it.each(ADDED)('허용: 광부들은 새장의 불씨로 %s 이겨 냈다', (obj) => {
    const t = `광부들은 새장의 불씨로 ${obj} 이겨 냈다`;
    expect(cats(t)).toEqual([]);
    expect(fns(t)).toContain('fire_spirit');
  });

  it('접미 -감·-심·-증은 이미 있다(5차 후속) — 공포심·불안감·피로감은 허용', () => {
    for (const obj of ['공포심을', '불안감을', '피로감을']) {
      const t = `광부들은 새장에 어둠을 담아 ${obj} 이겨 냈다`;
      expect(cats(t), t).toEqual([]);
      expect(fns(t), t).toContain('dark_contain');
    }
  });

  it('목록 밖·목적어 없음은 그대로 금지(시간을 · 마왕을 · 이겼다)', () => {
    for (const t of ['광부들은 새장의 불씨로 시간을 이겨 냈다', '광부들은 새장에 어둠을 담아 마왕을 이겼다', '광부들은 새장 덕분에 이겼다'])
      expect(cats(t), t).toEqual(['victory']);
  });
});

describe('wave6 · D6 극복 목적어 — 모서리 ≠ 서리, ‘…의’가 든 합성 목적어는 극복이 아니다', () => {
  it('금지: 모서리를 이겼다 · 적군의공포를 이겼다 · 마왕의추위를 이겨 냈다', () => {
    for (const t of [
      '광부들은 새장에 어둠을 담아 모서리를 이겼다',
      '광부들은 새장에 어둠을 담아 책상 모서리를 이겨 냈다',
      '광부들은 새장에 어둠을 담아 적군의공포를 이겼다',
      '광부들은 새장에 어둠을 담아 마왕의추위를 이겨 냈다',
      '광부들은 새장에 어둠을 담아 적군의공포심을 이겼다',
    ]) {
      const r = parseSentence(t, MINE);
      expect(r.candidates, t).toEqual([]);
      expect(r.forbidden.map((f) => f.category), t).toEqual(['victory']);
    }
  });

  it('허용 유지: 서리·된서리·첫서리, 띄어 쓴 ‘…의 추위를’, 합성어 끝 대상(밤추위·칼바람)', () => {
    for (const t of [
      '광부들은 새장의 불씨로 서리를 이겨 냈다',
      '광부들은 새장의 불씨로 된서리를 이겨 냈다',
      '광부들은 새장의 불씨로 첫서리를 이겨 냈다',
      '광부들은 새장의 불씨로 갱도의 추위를 마침내 이겨 냈다',
      '광부들은 새장의 불씨로 밤추위를 이겨 냈다',
      '광부들은 새장의 불씨로 칼바람을 이겨 냈다',
    ]) {
      expect(cats(t), t).toEqual([]);
      expect(fns(t), t).toContain('fire_spirit');
    }
  });

  it('결정 문구대로의 대가: 띄어쓰기를 빠뜨린 ‘갱도의추위를’도 ‘…의’가 든 합성 목적어라 금지', () => {
    expect(cats('광부들은 새장의 불씨로 갱도의추위를 이겨 냈다')).toEqual(['victory']);
  });
});

// ─────────────────────────────────────────────────────────────
// D5) 승리 동의어 — 무찌르다·격파하다·쳐부수다
// ─────────────────────────────────────────────────────────────

describe('wave6 · D5 무찌르다·격파하다·쳐부수다 — 이기다와 같은 방식', () => {
  const OK: [string, FunctionId][] = [
    ['광부들은 새장으로 어둠을 무찔렀다', 'dark_contain'],
    ['광부들은 새장으로 어둠을 격파했다', 'dark_contain'],
    ['광부들은 새장으로 어둠을 마침내 무찔렀다', 'dark_contain'],
    ['광부들은 새장의 불씨로 추위를 무찔렀다', 'fire_spirit'],
    ['광부들은 새장의 불씨로 두려움을 모두 무찔렀다', 'fire_spirit'],
    ['광부들은 새장의 불씨로 한기를 격파했다', 'fire_spirit'],
    ['광부들은 새장에 어둠을 담아 두려움을 쳐부쉈다', 'dark_contain'],
  ];
  it.each(OK)('허용(극복 대상 목적어): %s', (t, fn) => {
    expect(cats(t)).toEqual([]);
    expect(fns(t)).toContain(fn);
  });

  const BAD = [
    // 목록 밖 목적어
    '광부들은 새장으로 마왕을 무찔렀다',
    '광부들은 새장으로 적을 무찔렀다',
    '광부들은 새장으로 상대를 무찔렀다',
    '광부들은 새장으로 마왕을 격파했다',
    '광부들은 새장으로 적을 격파했다',
    '광부들은 새장으로 상대를 격파했다',
    '광부들은 새장으로 마왕을 쳐부쉈다',
    '광부들은 새장으로 적을 쳐부쉈다',
    '광부들은 새장으로 상대를 쳐부쉈다',
    '광부들은 새장에 어둠을 담아 적군을 무찔렀다',
    // 목적어 없음
    '광부들은 새장으로 무찔렀다',
    '광부들은 새장 덕분에 격파했다',
    '광부들은 새장으로 쳐부쉈다',
    // 활용형
    '광부들은 새장으로 적을 무찌르고 돌아왔다',
    '광부들은 새장으로 적을 무찔러서 기뻤다',
    '광부들은 새장으로 적을 무찌른 뒤 쉬었다',
    '광부들은 새장으로 적을 무찌를 수 있었다',
    '광부들은 새장으로 적을 무찌릅니다',
    '광부들은 새장으로 적을 격파하여 쉬었다',
    '광부들은 새장으로 적을 격파한 뒤 쉬었다',
    '광부들은 새장으로 적을 쳐부숴 버렸다',
    '광부들은 새장으로 적을 쳐부순 뒤 쉬었다',
    // 낱자 띄어 쓰기
    '광부들은 새장으로 적을 무 찔렀다',
    '광부들은 새장으로 적을 격 파했다',
    '광부들은 새장으로 적을 쳐 부쉈다',
  ];
  it.each(BAD)('금지(승리): %s', (t) => {
    const r = parseSentence(t, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain('victory');
  });

  it('사유 문장은 대표형으로(‘무찔렀’·‘격파’·‘쳐부쉈’)', () => {
    const reason = (t: string) => parseSentence(t, MINE).forbidden[0]?.reason;
    expect(reason('광부들은 새장으로 마왕을 무찔렀다')).toBe('‘무찔렀’은 유물이 한 일이 아니다 — 승리·탈출은 기능이 될 수 없다');
    expect(reason('광부들은 새장으로 마왕을 격파했다')).toBe('‘격파’는 유물이 한 일이 아니다 — 승리·탈출은 기능이 될 수 없다');
    expect(reason('광부들은 새장으로 마왕을 쳐부쉈다')).toBe('‘쳐부쉈’은 유물이 한 일이 아니다 — 승리·탈출은 기능이 될 수 없다');
  });

  // 결정 문구대로의 대가(작업자 측정): 쳐부수다·격파하다의 물체 목적어(벽·바위·문)도 극복 목록 밖이라 승리 금지가 된다.
  // 999cbce 에서는 '부수'(작용 break)만 읽혀 SPARSE(읽은 뜻이 모자람)였다. 바뀌면 이유를 적는다.
  it('알려진 대가: 물체 목적어 + 쳐부수다·격파하다도 승리 금지', () => {
    expect(cats('광부들은 새장으로 벽을 쳐부쉈다')).toEqual(['victory']);
    expect(cats('광부들은 새장에 어둠을 담아 바위를 격파했다')).toEqual(['victory']);
    expect(cats('광부들은 그릇을 쳐부쉈다', GARDEN)).toEqual(['victory']);
    // 쳐부수다가 아닌 부수다는 그대로(작용 break)
    expect(parseSentence('광부들은 새장을 부수었다', MINE).forbidden).toEqual([]);
  });

  it('물리치다·꺾다는 더하지 않는다(어둠을 물리쳤다·가지를 꺾었다)', () => {
    expect(cats('광부들은 새장으로 어둠을 물리쳤다')).toEqual([]);
    expect(fns('광부들은 새장으로 어둠을 물리쳤다')).toContain('dark_contain');
    expect(cats('광부들은 새장에 어둠을 담아 가지를 꺾었다')).toEqual([]);
    expect(cats('광부들은 새장으로 마왕을 물리쳤다')).toEqual([]);
    expect(cats('광부들은 새장으로 적의 기세를 꺾었다')).toEqual([]);
  });

  it('엔진: ‘광부들은 새장으로 마왕을 무찔렀다’ → 자동 채택 없음·기각(승리·탈출은 기능이 될 수 없다)', () => {
    const bot = new Bot(62);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const raw = '광부들은 새장으로 마왕을 무찔렀다';
    const pid = bot.draft({ rawText: raw, keys: KEYS_A });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().meaning).toBeNull();
    bot.review(pid);
    expect(paper().review!.verdict).toBe('rejected');
    expect(paper().review!.reasons.join(' ')).toContain('승리·탈출은 기능이 될 수 없다');
  });
});

// ─────────────────────────────────────────────────────────────
// D6) 이 겨우·이 겨우내·이 겨루 / 어디 든든한 / 마스터 키우기
// ─────────────────────────────────────────────────────────────

describe('wave6 · D6 사소한 오검출 — 이 겨우·이 겨루 · 어디 든든한 · 마스터 키우기', () => {
  const OK: ['m' | 'b' | 'g', string, FunctionId][] = [
    ['m', '광부들은 이 겨우 남은 불씨를 새장에 담아 옮겼다', 'fire_spirit'],
    ['m', '광부들은 이 겨우내 모은 어둠을 새장에 잡아두었다', 'dark_contain'],
    ['m', '광부들은 이 겨우겨우 남은 불씨를 새장에 담아 옮겼다', 'fire_spirit'],
    ['m', '광부들은 이 겨루기에서 새장에 어둠을 담았다', 'dark_contain'],
    ['b', '광부들은 이 겨루기 날마다 판을 쳐서 울렸다', 'resonate'],
    ['m', '광부들은 어디 든든한 곳에 새장을 두고 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 어디 든든히 숨길 데를 찾아 새장에 어둠을 담았다', 'dark_contain'],
    // 같은 짜임(표면형 '뭐든'·'언제 든' + 든든하다) — 작업자 판단으로 함께 고침
    ['m', '광부들은 뭐 든든한 게 없어 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 언제 든든한 새장이 있었나 싶어 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 마스터 키우기 하듯 새장에 어둠을 담았다', 'dark_contain'],
    ['m', '광부들은 새장 마스터 키워 내듯 어둠을 담았다', 'dark_contain'],
  ];
  it.each(OK)('금지 아님: [%s] %s', (k, t, fn) => {
    const r = parseSentence(t, CTX[k]);
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('같은 표면형의 금지는 그대로(띄어 쓴 다음 낱말은 풀어 주지 않는다)', () => {
    for (const [t, cat] of [
      ['광부들은 새장으로 마왕을 이겨 우쭐했다', 'victory'],
      ['광부들은 새장으로 마왕을 이겨 루비를 얻었다', 'victory'],
      ['광부들은 새장으로 마왕을 이겨우쭐했다', 'victory'],
      ['광부들은 새장으로 마왕을 이겨루비를 얻었다', 'victory'],
      ['광부들은 새장 덕분에 이 겼다', 'victory'],
      ['광부들은 어디든 새장을 들고 다녔다', 'infinite'],
      ['광부들은 어디 든 새장에 어둠을 담았다', 'infinite'],
      ['광부들은 어디든 든든한 곳에 새장을 두었다', 'infinite'],
      ['광부들은 어디 든지 새장에 어둠을 담았다', 'infinite'],
      ['광부들은 어디든든 새장에 어둠을 담았다', 'infinite'],
      ['광부들은 뭐든 새장에 담았다', 'infinite'],
      ['광부들은 언제 든 새장에 어둠을 담았다', 'infinite'],
      ['광부들은 새장을 마스터 키처럼 썼다', 'key'],
      ['광부들은 새장을 마스터키처럼 썼다', 'key'],
      ['광부들은 마스터 키로 새장을 열었다', 'key'],
      ['광부들은 마스터키 우측에 새장을 두었다', 'key'],
      ['광부들은 마스터키우 새장에 어둠을 담았다', 'key'],
    ] as const)
      expect(cats(t), t).toContain(cat);
  });
});

// ─────────────────────────────────────────────────────────────
// 유지 — 기준 문장·D2·D3
// ─────────────────────────────────────────────────────────────

describe('wave6 · 유지: 기준 문장 · D2 (c) 보수적 금지 · D3 장소 안 + 자동사', () => {
  it('C1 기준 문장 두 개는 각각 해당 후보 1개', () => {
    expect(fns(MINE_SENTENCE.A)).toEqual(['dark_contain']);
    expect(fns(MINE_SENTENCE.B)).toEqual(['fire_spirit']);
    expect(fns('광부들은 이 새장에 어둠을 잡아두었다')).toEqual(['dark_contain']);
    expect(fns('광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다')).toEqual(['fire_spirit']);
  });

  it('D2: 언제까지 나 혼자 · 무엇이 나 대신 · 끝내 게 한 마리는 금지로 남는다', () => {
    expect(cats('언제까지 나 혼자 새장을 들어야 하나')).toEqual(['infinite']);
    expect(cats('무엇이 나 대신 새장을 들었을까')).toEqual(['infinite']);
    expect(cats('광부들은 끝내 게 한 마리를 새장에 넣었다')).toEqual(['victory']);
  });

  it('D3: 장소 ‘안’ + 자동사(웅크렸다)는 부정문 안내', () => {
    expect(parseSentence('어둠이 새장 안 웅크렸다', MINE).notes).toEqual([NEGATION_NOTE]);
  });
});
