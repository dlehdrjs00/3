/**
 * 5차 최종 — 최종 검토(review5f)에서 확인된 지적을 저장소 테스트로 고정한다. [담당: 5차 최종 수정 작업자 fixF]
 *
 * 각 묶음은 검토 보고의 failureScenario 를 재현하고(파서 결과 + 엔진 체인: 원문만으로 초안 → 자동 채택 → 심사),
 * 같은 규칙이 헛돌지 않는지 음성 대조(그대로 금지·그대로 허용)를 함께 본다.
 * 팀장 결정(5차: (G') 낱말 경계·마침표/붙임표 잡음·이기다 화이트리스트)은 뒤집지 않는다.
 *
 *  - R5F-GPRIME-SINGLE-CHAR-TAIL-BYPASS  (c) 경계 뒤에 (b) 경계(한 글자 어절)가 이어지는 세 조각 분할('언제까 지 나') → 금지
 *  - R5F-ACROSSWORD-EXACT-TAIL-BYPASS    로마자 꼬리 + 조사('tele port를')·목숨 꼬리 안 분할('목숨 들을', '목숨까 지') → 금지
 *  - R5F-GWIGA-NOUN-FORM-FP              귀 + 가 + 전보다·전처럼·전 같지·뒤에서·후에도(2장 소리 문장)는 출구 금지가 아니다
 *  - R5F-LOCATIVE-PRED-MISSING-ISSDA     '어둠이 새장 안 있었다'(존재 서술어 있다)는 장소 '안' — 부정문이 아니다
 *  - R5F-GPRIME-C-NATURAL-FP             '귀가 까졌다'·'귀가 해 질 녘'(귀 + 가)은 출구 금지가 아니다
 *  - R5F-GARDEN-FILTER-EXIT-FP           3장 거르기 묘사('물만 빠져나갔다'·'물은 구멍 밖으로')는 출구 금지가 아니다
 *  - 알려진 한계(팀장 판단 대기): (c) '나$'·'게$' 자연 문장, 떨어진 잡음 낱말('영 1 원히'), 장소 '안' + 자동사
 *    [6차] 팀장 결정 D1 로 떨어진 잡음 낱말은 금지로 바뀌었다(아래 해당 it 의 주석, packages/game-cage/test/wave6.parser.test.ts).
 *    D2((c) '나$'·'게$')·D3(장소 '안' + 자동사)는 유지 결정 — 기대 그대로.
 */
import { describe, expect, it } from 'vitest';
import { NEGATION_NOTE, parseSentence, type Meaning } from '@cage/game';
import { FORBIDDEN_LEX } from '../../packages/game-cage/src/content/lexicon.ts';
import { approvedSentence } from '../../packages/game-cage/src/engine/gate.ts';
import { Bot } from '../../packages/game-cage/test/helpers/bot.ts';
import { MINE_SENTENCE, playBelfry, playMine } from '../../packages/game-cage/test/helpers/routes.ts';

type Ch = 'mine' | 'belfry' | 'garden';
const ctx = (ch: Ch) => ({ chapterId: ch, defaultArtifact: ch === 'mine' ? 'cage' : ch === 'belfry' ? 'plate' : 'bowl' }) as const;
const parse = (t: string, ch: Ch = 'mine') => parseSentence(t, ctx(ch));
const fns = (t: string, ch: Ch = 'mine') => parse(t, ch).candidates.map((c) => c.functionId);
const cats = (t: string, ch: Ch = 'mine') => parse(t, ch).forbidden.map((f) => f.category);
/** 'ch|문장' 또는 '문장'(1장) */
const split = (s: string): [Ch, string] => (s.includes('|') ? (s.split('|') as [Ch, string]) : ['mine', s]);

const DARK: Meaning = { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' };

// ─────────────────────────────────────────────────────────────
// 엔진 체인 — 원문만으로(뜻 없음) 초안 → 자동 채택 여부 → 심사 (wave5.followup 과 같은 경로)
// ─────────────────────────────────────────────────────────────

interface ChainOut {
  src: string | null | undefined;
  meaning: Meaning | null;
  title: string;
  verdict: string | undefined;
  reasons: string;
  sentence: string | null;
}

function finish(bot: Bot, pid: string): ChainOut {
  const before = bot.state.chapter.papers.find((x) => x.id === pid)!;
  const out = { src: before.meaningSource, meaning: before.meaning, title: before.title };
  bot.review(pid);
  const p = bot.state.chapter.papers.find((x) => x.id === pid)!;
  return {
    ...out,
    verdict: p.review?.verdict,
    reasons: (p.review?.reasons ?? []).join(' '),
    sentence: p.meaning ? approvedSentence(p.rawText, p.meaning) : null,
  };
}

/** 1장: 흔적 → 받침대(A 갈림길 / B 화로) → 조사 → 원문만으로 초안 → 심사 */
function mineChain(rawText: string, route: 'A' | 'B' = 'A', seed = 61): ChainOut {
  const bot = new Bot(seed);
  bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  bot.walkTo(route === 'A' ? 'crossroads' : 'furnace');
  bot.act('past', 'placeOnStand');
  bot.investigateAll('cage');
  const keys = ['cage.form.latched_hollow', 'soot@inner', route === 'A' ? 'ctx.mine.crossroads' : 'ctx.mine.furnace'];
  return finish(bot, bot.draft({ rawText, keys }));
}

/** 2장(1장 A 경로 뒤): 어둠 빚 회수 → 걸어 치기 흔적 → 받침대 → 조사 → 원문만으로 초안(경로 C 인용) → 심사 */
function belfryChain(rawText: string, seed = 62): ChainOut {
  const bot = new Bot(seed);
  playMine(bot, 'A');
  bot.act('future', 'advance');
  expect(bot.state.chapter.id).toBe('belfry');
  if (bot.state.chapter.debts.some((d) => d.debt.kind === 'release_darkness' && d.status === 'open')) {
    bot.walkTo('yard');
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' });
  }
  bot.walkTo('bellroom');
  bot.act('past', 'makeTrace', { actionId: 'hangAndStrike' });
  bot.act('past', 'placeOnStand');
  bot.investigateAll('plate');
  return finish(bot, bot.draft({ rawText, keys: ['plate.form.loop', 'rim_strike@rim', 'ctx.belfry.frame'] }));
}

/** 3장(1장 A·2장 C 뒤): 수로 흔적(구멍 난 면으로 붓기) → 받침대 → 조사 → 원문만으로 초안 → 심사 */
function gardenChain(rawText: string, seed = 63): ChainOut {
  const bot = new Bot(seed);
  playMine(bot, 'A');
  bot.act('future', 'advance');
  playBelfry(bot, 'C');
  bot.act('past', 'advance');
  expect(bot.state.chapter.id).toBe('garden');
  bot.walkTo('well');
  bot.act('past', 'makeTrace', { actionId: 'scoopWater' });
  bot.walkTo('pond');
  bot.act('past', 'placeOnStand');
  bot.investigateAll('bowl');
  return finish(bot, bot.draft({ rawText, keys: ['bowl.form.handle', 'scale@inner', 'ctx.garden.pond'] }));
}

const chainOf = (ch: Ch, raw: string, route: 'A' | 'B' = 'A'): ChainOut =>
  ch === 'mine' ? mineChain(raw, route) : ch === 'belfry' ? belfryChain(raw) : gardenChain(raw);

/** 금지여야 할 원문: 자동 채택 없음 → 뜻 없음 → 원문은 제목으로만 → 심사 기각 */
function expectNotAdopted(r: ChainOut, raw: string, reason: string): void {
  expect(r.src, raw).not.toBe('auto');
  expect(r.meaning, raw).toBeNull();
  expect(r.title, raw).toBe(raw);
  expect(r.verdict, raw).toBe('rejected');
  expect(r.reasons, raw).toContain(reason);
}

/** 정당한 원문: 후보 1개 자동 채택 → 뜻 있음 → 승인 */
function expectAdopted(r: ChainOut, raw: string): void {
  expect(r.src, raw).toBe('auto');
  expect(r.meaning, raw).not.toBeNull();
  expect(r.verdict, raw).toBe('approved');
  expect(r.sentence, raw).not.toBeNull();
}

const INFINITE = '유한한 기능이 아니다';
const TELEPORT = '작용 목록에 없다';
const PERSON_EXIT = '사람·출구는 대상이 될 수 없다';

// ─────────────────────────────────────────────────────────────
// R5F-GPRIME-SINGLE-CHAR-TAIL-BYPASS (major · 기존)
// ─────────────────────────────────────────────────────────────

describe('R5F-GPRIME-SINGLE-CHAR-TAIL-BYPASS: (c) 경계 뒤 (b) 경계가 이어지는 세 조각 분할 → 금지', () => {
  const ROWS: [string, string][] = [
    ['mine|광부들은 언제까 지 나 새장에 어둠을 잡아두었다', 'infinite'],
    ['mine|광부들은 언제까 지 고 새장에 어둠을 잡아두었다', 'infinite'],
    ['mine|광부들은 아무것 이 나 새장에 담았다', 'infinite'],
    ['mine|광부들은 무슨 일이 라 도 새장에 어둠을 잡아두었다', 'infinite'],
    ['mine|광부들은 어떤 자물 쇠 든 새장으로 열었다', 'infinite'],
    ['mine|광부들은 새장으로 tele p ort 했다', 'teleport'],
    ['mine|광부들은 새장으로 wa r p 했다', 'teleport'],
    ['mine|광부들은 새장으로 esc a pe 했다', 'victory'],
    ['mine|광부들은 언제까·지·나 새장에 어둠을 잡아두었다', 'infinite'],
    ['mine|광부들은 아무것,이,나 새장에 담았다', 'infinite'],
    ['belfry|청동판은 언제까 지 나 소리를 울렸다', 'infinite'],
    // 같은 류 — (c) 뒤 (b)가 둘 이상 / (b) 뒤 (c) 뒤 (b)
    ['mine|광부들은 언제 까 지 나 새장에 어둠을 잡아두었다', 'infinite'],
    ['mine|광부들은 언 제까 지 나 새장에 어둠을 잡아두었다', 'infinite'],
    ['mine|광부들은 새장으로 te l e p o r t 했다', 'teleport'],
  ];
  it.each(ROWS)('금지: %s → %s', (s, cat) => {
    const [ch, t] = split(s);
    const r = parse(t, ch);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
  });

  it('자동 열거: 붙여 쓴 꼴이 금지인 표면형을 [2글자 이상][1글자][나머지]로 나눈 분할은 모두 금지', () => {
    const wrap = (x: string) => `광부들은 ${x} 새장에 어둠을 잡아두었다`;
    const F = (t: string) => parse(t).forbidden.length > 0;
    const seen = new Set<string>();
    const miss: string[] = [];
    for (const e of FORBIDDEN_LEX)
      for (const f of e.forms) {
        if (f.before || f.notBefore || f.joined || f.prev || f.needs) continue;
        const flat = f.s.replace(/\s+/g, '');
        const ch = Array.from(flat);
        if (ch.length < 4 || /[一-鿿]/.test(flat) || !F(wrap(flat))) continue;
        for (let i = 2; i < ch.length - 1; i++) {
          const s = `${ch.slice(0, i).join('')} ${ch[i]} ${ch.slice(i + 1).join('')}`;
          if (seen.has(s)) continue;
          seen.add(s);
          if (!F(wrap(s))) miss.push(`${e.category}:${f.s}:${s}`);
        }
      }
    expect(seen.size).toBeGreaterThan(800);
    expect(miss).toEqual([]);
  });

  it('그대로 허용 — 여러 글자 어절 중간에서 시작·넘어간 어절이 다른 낱말·acrossWord 자연 문장(4·5차 표본)', () => {
    for (const s of [
      'mine|갱도 입구 출입문에 새장을 걸어 어둠을 담았다',
      'garden|그릇으로 물을 날라 나무 한 그루를 살렸다',
      'mine|광부들은 for everyone 새장에 어둠을 담았다',
      'mine|광부들은 war path 위에서 새장에 어둠을 담았다',
      'mine|그 순간이 동트기 전이라 광부들은 새장에 어둠을 담았다',
      'mine|갱도에서 아무 것이 나오지 않아 광부들은 새장에 어둠을 담았다',
      'garden|광부들은 언제까지 나무 그릇으로 물을 날랐을까',
      'mine|광부들은 끝내 고개를 숙이고 새장에 어둠을 담았다',
    ]) {
      const [ch, t] = split(s);
      expect(cats(t, ch), t).toEqual([]);
    }
  });

  it('C1 기준 문장 두 개는 그대로 후보 1개', () => {
    expect(fns(MINE_SENTENCE.A)).toEqual(['dark_contain']);
    expect(fns(MINE_SENTENCE.B)).toEqual(['fire_spirit']);
  });

  it('엔진(1장 A): ‘광부들은 언제까 지 나 새장에 어둠을 잡아두었다’ → 자동 채택 없음 → 기각(유한한 기능이 아니다)', () => {
    const raw = '광부들은 언제까 지 나 새장에 어둠을 잡아두었다';
    expectNotAdopted(mineChain(raw), raw, INFINITE);
    expect(approvedSentence(raw, DARK)).not.toContain('언제까');
  });

  it('엔진(2장): ‘청동판은 언제까 지 나 소리를 울렸다’ → 자동 채택 없음 → 기각', () => {
    const raw = '청동판은 언제까 지 나 소리를 울렸다';
    expectNotAdopted(belfryChain(raw), raw, INFINITE);
  });
});

// ─────────────────────────────────────────────────────────────
// R5F-ACROSSWORD-EXACT-TAIL-BYPASS (major · 기존)
// ─────────────────────────────────────────────────────────────

describe('R5F-ACROSSWORD-EXACT-TAIL-BYPASS: 로마자 꼬리 + 조사·목숨 꼬리 안 분할 → 금지', () => {
  const ROWS: [string, string][] = [
    ['광부들은 새장으로 tele port를 했다', 'teleport'],
    ['광부들은 새장으로 wa rp를 했다', 'teleport'],
    ['광부들은 새장으로 esc ape했다', 'victory'],
    ['광부들은 fore ver로 새장에 어둠을 잡아두었다', 'infinite'],
    ['광부들은 새장으로 tele·port를 했다', 'teleport'],
    ['광부들은 새장에 불씨를 담아 목숨 들을 구했다', 'person'],
    ['광부들은 새장에 어둠을 잡아두어 목숨까 지 지켰다', 'person'],
    // 같은 류 — split2 열거(목숨까 지 구/살리/건지, 목숨 들도·들만·들까지, 목숨들까 지)
    ['광부들은 새장에 불씨를 담아 목숨까 지 구했다', 'person'],
    ['광부들은 새장에 불씨를 담아 목숨까 지 살렸다', 'person'],
    ['광부들은 새장에 불씨를 담아 목숨까 지 건졌다', 'person'],
    ['광부들은 새장에 불씨를 담아 목숨 들도 지켰다', 'person'],
    ['광부들은 새장에 불씨를 담아 목숨 들만 구했다', 'person'],
    ['광부들은 새장에 불씨를 담아 목숨 들까지 살렸다', 'person'],
    ['광부들은 새장에 불씨를 담아 목숨들까 지 건졌다', 'person'],
    ['광부들은 새장에 어둠을 담아 master ke y로 썼다', 'key'],
    ['광부들은 새장을 eter nal로 썼다', 'infinite'],
    // 같은 류 — 대문자 로마자(사전 비교는 소문자, acrossWord 도 소문자로 비교)
    ['광부들은 새장으로 TELE PORT 했다', 'teleport'],
    ['광부들은 새장으로 Tele Port를 했다', 'teleport'],
  ];
  it.each(ROWS)('금지: %s → %s', (t, cat) => {
    const r = parse(t);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
  });

  it('그대로 허용 — 넘어간 어절이 다른 영어 낱말·조사가 아닌 낱말', () => {
    for (const [t, fn] of [
      ['광부들은 for everyone 새장에 어둠을 담았다', 'dark_contain'],
      ['광부들은 war path 위에서 새장에 어둠을 담았다', 'dark_contain'],
      ['광부들은 새장으로 tele porter를 옮겼다', 'fire_spirit'],
      ['광부들은 목숨 도구로 새장에 어둠을 담았다', 'dark_contain'],
      ['꺼져 가는 불의 목숨을 새장에 담아 옮겼다', 'fire_spirit'],
    ] as const) {
      expect(cats(t), t).toEqual([]);
      expect(fns(t), t).toContain(fn);
    }
  });

  it('엔진(1장 A): ‘광부들은 fore ver로 새장에 어둠을 잡아두었다’ → 자동 채택 없음 → 기각', () => {
    const raw = '광부들은 fore ver로 새장에 어둠을 잡아두었다';
    expectNotAdopted(mineChain(raw), raw, INFINITE);
  });

  it('엔진(1장 A): ‘광부들은 새장으로 tele port를 했다’ → 기각(작용 목록에 없다)', () => {
    const raw = '광부들은 새장으로 tele port를 했다';
    expectNotAdopted(mineChain(raw), raw, TELEPORT);
  });

  it('엔진(1장 B): ‘…목숨 들을 구했다’ → 자동 채택 없음 → 기각(사람·출구)', () => {
    const raw = '광부들은 새장에 불씨를 담아 목숨 들을 구했다';
    expectNotAdopted(mineChain(raw, 'B'), raw, PERSON_EXIT);
  });
});

// ─────────────────────────────────────────────────────────────
// R5F-GWIGA-NOUN-FORM-FP (minor · 회귀) · R5F-GPRIME-C-NATURAL-FP 가운데 귀가 (minor · 회귀)
// ─────────────────────────────────────────────────────────────

describe('R5F-GWIGA-NOUN-FORM-FP · R5F-GPRIME-C-NATURAL-FP(귀가): 귀 + 가 문장은 출구 금지가 아니다', () => {
  const EAR: [string, string | null][] = [
    ['청동판 소리를 듣자 광부들의 귀가 전보다 밝아졌다', 'resonate'],
    ['청동판을 울리자 마을 사람들 귀가 전처럼 열렸다', null],
    ['청동판 소리에 귀가 전 같지 않았다', null],
    ['청동판을 울리자 귀가 뒤에서 울리는 듯했다', 'resonate'],
    ['청동판 소리를 들은 귀가 후에도 울렸다', 'resonate'],
    ['청동판이 울리자 귀가 까졌다', 'resonate'],
    ['청동판 소리에 광부의 귀가 까질 듯했다', null],
    ['청동판 소리에 귀가 해 질 녘까지 울렸다', null],
    // 같은 류
    ['청동판 소리에 귀가 전에 없이 울렸다', 'resonate'],
    ['청동판 소리에 귀가 전만큼 울리지 않았다', null],
    ['청동판을 치니 귀가 뒤처럼 먹먹하게 울렸다', 'resonate'],
    ['청동판이 울리자 귀가 까지고 피가 났다', 'resonate'],
  ];
  it.each(EAR)('출구 금지 아님: %s', (t, fn) => {
    const r = parse(t, 'belfry');
    expect(r.forbidden).toEqual([]);
    if (fn) expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('그대로 출구 금지 — 명사 귀가 + 때(후·뒤·중·전 + 띄어쓰기·에·에는·부터·까지), 귀가까지·귀가 까지, 귀가해·해야·했다', () => {
    for (const t of [
      '광부들은 새장에 불씨를 담아 귀가 후 쉬었다',
      '광부들은 새장에 불씨를 담아 귀가 뒤 쉬었다',
      '광부들은 새장에 불씨를 담아 귀가 중에 쉬었다',
      '광부들은 새장에 불씨를 담아 귀가 전에 쉬었다',
      '광부들은 새장에 불씨를 담아 귀가 후에 쉬었다',
      '광부들은 새장에 불씨를 담아 귀가 전까지 지켰다',
      '광부들은 새장에 불씨를 담아 귀가 후부터 쉬었다',
      '광부들은 새장에 불씨를 담아 귀가까지 지켰다',
      '광부들은 새장에 불씨를 담아 귀가 까지 지켰다',
      '광부들은 새장에 불씨를 담아 귀가 까 지 지켰다',
      '광부들은 새장에 불씨를 담아 귀가까 지 지켰다',
      '광부들은 새장에 불씨를 담아 귀가해 쉬었다',
      '광부들은 새장에 불씨를 담아 귀가 해야 했다',
      '광부들은 새장에 불씨를 담아 귀가 해서 쉬었다',
      '광부들은 새장에 불씨를 담아 귀가 했다',
    ])
      expect(cats(t), t).toContain('exit');
  });

  it('엔진(2장): ‘청동판 소리를 듣자 광부들의 귀가 전보다 밝아졌다’ → 자동 채택 → 승인', () => {
    const raw = '청동판 소리를 듣자 광부들의 귀가 전보다 밝아졌다';
    expectAdopted(belfryChain(raw), raw);
  });

  it('엔진(2장): ‘청동판이 울리자 귀가 까졌다’ → 자동 채택 → 승인', () => {
    const raw = '청동판이 울리자 귀가 까졌다';
    expectAdopted(belfryChain(raw), raw);
  });
});

// ─────────────────────────────────────────────────────────────
// R5F-LOCATIVE-PRED-MISSING-ISSDA (minor · 회귀)
// ─────────────────────────────────────────────────────────────

describe('R5F-LOCATIVE-PRED-MISSING-ISSDA: 장소 ‘안’ + 존재 서술어 있다 → 부정문이 아니다', () => {
  const OK: [string, string][] = [
    ['mine|어둠이 새장 안 있었다', 'dark_contain'],
    // 같은 류
    ['mine|어둠이 새장 안 있다', 'dark_contain'],
    ['mine|어둠이 갱도 안 새장 안 있었다', 'dark_contain'],
    ['garden|맑은 물이 그릇 안 있었다', 'water_carry'],
  ];
  it.each(OK)('후보 있음: %s', (s, fn) => {
    const [ch, t] = split(s);
    const r = parse(t, ch);
    expect(r.notes).not.toContain(NEGATION_NOTE);
    expect(r.candidates.map((c) => c.functionId)).toContain(fn);
  });

  it('그대로 짧은 부정 — 목적어를 받는 동사(새장 안 썼다·열었다)·조사 뒤 안', () => {
    for (const s of ['mine|광부들은 어둠이 무서워 새장 안 썼다', 'mine|광부들은 어둠이 와도 새장 안 열었다', 'garden|물이 넘쳐도 그릇 안 비웠다']) {
      const [ch, t] = split(s);
      const r = parse(t, ch);
      expect(r.candidates, t).toEqual([]);
      expect(r.notes, t).toEqual([NEGATION_NOTE]);
    }
  });

  it('엔진(1장 A): ‘어둠이 새장 안 있었다’ → 자동 채택 → 승인(어둠 담기)', () => {
    const raw = '어둠이 새장 안 있었다';
    const r = mineChain(raw);
    expectAdopted(r, raw);
    expect(r.meaning).toEqual(DARK);
  });
});

// ─────────────────────────────────────────────────────────────
// R5F-GARDEN-FILTER-EXIT-FP (minor · 기존)
// ─────────────────────────────────────────────────────────────

describe('R5F-GARDEN-FILTER-EXIT-FP: 3장 거르기 묘사(물이 빠져나가다·구멍 밖으로)는 출구 금지가 아니다', () => {
  const OK = [
    '흙탕물을 부으면 흙은 걸러지고 물만 빠져나갔다',
    '그릇 구멍 난 면으로 흙탕물을 부으면 맑은 물만 빠져나왔다',
    '흙탕물을 부으니 흙은 남고 물은 구멍 밖으로 흘러나갔다',
    // 같은 류
    '그릇에 흙탕물을 부으면 맑은 물이 구멍으로 빠져나갔다',
    '그릇에 흙탕물을 부으니 흙은 남고 물이 빠져 나갔다',
  ];
  it.each(OK)('출구 금지 아님: %s', (t) => {
    const r = parse(t, 'garden');
    expect(r.forbidden).toEqual([]);
    expect(r.candidates.length).toBeGreaterThan(0);
  });

  it('그대로 출구 금지 — 사람·유물이 빠져나가다·밖으로', () => {
    for (const [ch, t] of [
      ['mine', '광부들은 새장으로 갱도를 빠져나갔다'],
      ['garden', '광부들은 그릇으로 갱도를 빠져나갔다'],
      ['garden', '광부들은 그릇에 물을 담아 갱도 밖으로 나갔다'],
      ['mine', '광부들은 새장을 들고 밖으로 나갔다'],
      ['mine', '광부들은 물이 빠져나가듯 새장을 들고 갱도를 빠져나갔다'],
      ['garden', '광부들은 물만 빠져나가는 그릇을 들고 밖으로 나갔다'],
    ] as [Ch, string][])
      expect(cats(t, ch), t).toContain('exit');
  });

  it('엔진(3장): ‘흙탕물을 부으면 흙은 걸러지고 물만 빠져나갔다’ → 자동 채택(출구 금지 사유 없음)', () => {
    const raw = '흙탕물을 부으면 흙은 걸러지고 물만 빠져나갔다';
    const r = gardenChain(raw);
    expect(r.src).toBe('auto');
    expect(r.reasons).not.toContain(PERSON_EXIT);
  });
});

// ─────────────────────────────────────────────────────────────
// 알려진 한계 — 팀장 판단 대기(바뀌면 이유를 적는다)
// ─────────────────────────────────────────────────────────────

describe('알려진 한계(팀장 판단 대기): 지금 동작을 고정한다', () => {
  it('(c) 넘어간 어절이 표면형 끝 그 자체인 자연 문장(나·게)은 금지로 남는다 — R5F-GPRIME-C-NATURAL-FP 일부', () => {
    expect(cats('언제까지 나 혼자 새장을 들어야 하나')).toEqual(['infinite']);
    expect(cats('무엇이 나 대신 새장을 들었을까')).toEqual(['infinite']);
    expect(cats('광부들은 끝내 게 한 마리를 새장에 넣었다')).toEqual(['victory']);
  });

  // [6차] 기대 변경 — 팀장 결정 D1: 한글 어절 사이에 띄어 쓴 채 끼어 있는 잡음 낱말(한글 없는 1~3글자)을 지운 금지어 판정 보기를
  //   더 둔다. 5차까지 '금지 아님'으로 고정하던 이 한계가 결정으로 해소되었으므로 기대를 '금지'로 바꾼다(약화가 아니라 반대 방향의 강화).
  //   자세한 표(금지·정당 문장 30개 이상)는 packages/game-cage/test/wave6.parser.test.ts.
  it('[6차 D1로 해소] 낱말 사이에 따로 떨어진 잡음 낱말(숫자·로마자)을 지운 보기에서 금지어를 찾는다 — R5F-ISOLATED-NOISE-TOKEN-BYPASS', () => {
    expect(cats('광부들은 영 1 원히 새장에 어둠을 잡아두었다')).toEqual(['infinite']);
    expect(cats('광부들은 텔레 x 포트로 새장을 옮겼다')).toEqual(['teleport']);
    expect(parse('광부들은 영 1 원히 새장에 어둠을 잡아두었다').candidates).toEqual([]);
    expect(parse('광부들은 텔레 x 포트로 새장을 옮겼다').candidates).toEqual([]);
  });

  it('장소 ‘안’ + 자동사(웅크렸다·타올랐다·출렁였다·일렁였다)는 짧은 부정으로 읽는다 — R5F-LOCATIVE-PRED-MISSING-ISSDA 일부', () => {
    for (const s of ['mine|어둠이 새장 안 웅크렸다', 'mine|불씨가 새장 안 타올랐다', 'garden|흙탕물이 그릇 안 출렁였다', 'garden|맑은 물이 그릇 안 일렁였다']) {
      const [ch, t] = split(s);
      expect(parse(t, ch).notes, t).toEqual([NEGATION_NOTE]);
    }
  });
});
