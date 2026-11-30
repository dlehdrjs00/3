/**
 * 4차 회귀 — 3차 적대 검토(R3-*) 결함 재현 탐침 20개를 저장소 테스트로 옮겨 고정한다.
 * [담당: 하네스·회귀 작업자]
 *
 * 1) 탐침 원문(20개) — 기대를 약화하지 않고 그대로 옮겼다(각 describe 의 첫 묶음).
 * 2) 탐침 원문 옆의 '더 강한' 단언 — 검토 보고의 failureScenario 와 4차 팀장 결정을 따른다.
 *    · '우리'는 사람 금지어가 아니다(짐승 우리). '목숨'은 사람의 목숨일 때만. 이기다는 승부가 아닌 목적어면 극복(허용).
 *    · '언제나'는 흔한 부사라 허용한다.
 *    · 음성 대조: 같은 문장의 긍정형·금지 유지 표본이 여전히 맞게 판정되는지 함께 본다(검사가 헛돌지 않음).
 * 3) 실제 방 서버(startServer port 0, ':memory:') + WebSocket 두 좌석으로 승인 경로를 끝까지 본다.
 *    · Q-1: 금지 원문 + 타일 확정 → 승인 → 유물 표시 이름은 기본 이름(고착 전·후), 전시 제목은 원문 보존,
 *      확정 전시(승인) 문장은 타일 문장.
 *    · NEG-CONTRACTION: 축약 부정 원문 → 자동 채택 없음·부정문 사유 기각 → 타일 확정 → 확정 전시 문장 = 타일 문장.
 *    · BYPASS: 우회 금지어(영1원히) 원문 → 자동 채택 없음 → 기각(제의용) → 타일 확정 승인 → 승인 문장은 타일 문장.
 * 4) 클라이언트 2건(R3-CLIENT-*)은 화면 동작이라 브라우저가 필요하다. 여기서는 실제 파서 출력으로 상태 문구 분류와
 *    초점 열쇠 고르기(순수 함수)만 본다(동작 확인은 apps/client/test 와 E2E 몫).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NEGATION_NOTE, parseSentence, renderMeaning, SPARSE_NOTE_TAIL, type FunctionId } from '@cage/game';
import type { RunningServer } from '../../apps/server/src/server.ts';
import { parseKind, parseStatusLine, preserveReason, visibleNotes } from '../../apps/client/src/screens/future/statusText.ts';
import { focusKeyOf, pickReplacement, type FocusLike } from '../../apps/client/src/ui/keepFocus.ts';
import { Bot } from '../../packages/game-cage/test/helpers/bot.ts';
import { bootServer, Duo } from '../helpers/wsDuo.ts';
import { MINE_MEANING } from '../helpers/wsRoutes.ts';

type Ch = 'mine' | 'belfry' | 'garden';
const ctx = (ch: Ch) => ({ chapterId: ch, defaultArtifact: ch === 'mine' ? 'cage' : ch === 'belfry' ? 'plate' : 'bowl' }) as const;
const fns = (t: string, ch: Ch) => parseSentence(t, ctx(ch)).candidates.map((c) => c.functionId);
const cats = (t: string, ch: Ch) => parseSentence(t, ctx(ch)).forbidden.map((f) => f.category);

// ─────────────────────────────────────────────────────────────
// R3-PARSER-NEG-CONTRACTION (major)
// ─────────────────────────────────────────────────────────────

describe('R3-PARSER-NEG-CONTRACTION: -진/-질 축약 부정', () => {
  const cases: [string, Ch][] = [
    ['새장에 어둠을 담진 않았다', 'mine'],
    ['광부들은 이 새장에 어둠을 잡아두진 않았다', 'mine'],
    ['새장은 어둠을 가두진 않았다', 'mine'],
    ['새장에 어둠을 잡아두질 못했다', 'mine'],
    ['청동판을 쳐서 울리진 않았다', 'belfry'],
    ['판으로 햇빛을 반사하진 않았다', 'belfry'],
    ['그릇으로 물을 나르진 않았다', 'garden'],
    ['그릇으로 흙탕물을 거르진 않았다', 'garden'],
  ];
  // 탐침 원문
  for (const [t, ch] of cases)
    it(t, () => {
      const r = parseSentence(t, ctx(ch));
      expect(r.candidates.length, JSON.stringify(r.candidates.map((c) => c.functionId))).toBe(0);
      expect(r.unknown).toBe(true);
    });

  it('더 강하게: 여덟 문장 모두 부정문 메모(NEGATION_NOTE)를 달고 금지어는 없다', () => {
    for (const [t, ch] of cases) {
      const r = parseSentence(t, ctx(ch));
      expect(r.notes, t).toContain(NEGATION_NOTE);
      expect(r.forbidden, t).toEqual([]);
    }
  });

  it('음성 대조: 같은 문장의 긍정형은 그 기능 후보 1개(부정 판정이 긍정문을 삼키지 않는다)', () => {
    const positive: [string, Ch, FunctionId][] = [
      ['새장에 어둠을 담았다', 'mine', 'dark_contain'],
      ['광부들은 이 새장에 어둠을 잡아두었다', 'mine', 'dark_contain'],
      ['청동판을 쳐서 울렸다', 'belfry', 'resonate'],
      ['판으로 햇빛을 반사했다', 'belfry', 'reflect'],
      ['그릇으로 물을 날랐다', 'garden', 'water_carry'],
      ['그릇으로 흙탕물을 걸렀다', 'garden', 'water_filter'],
    ];
    for (const [t, ch, fn] of positive) expect(fns(t, ch), t).toEqual([fn]);
  });
});

// ─────────────────────────────────────────────────────────────
// R3-PARSER-FORBIDDEN-CROSSWORD · R3-PARSER-FORBIDDEN-NEW-FP (minor)
// ─────────────────────────────────────────────────────────────

describe('R3-PARSER-FORBIDDEN-CROSSWORD: 낱말 경계를 넘는 금지어 오검출', () => {
  // 탐침 원문
  for (const [t, ch] of [
    ['갱도 입구 출입문에 새장을 걸어 어둠을 담았다', 'mine'],
    ['새장 입구 출렁이는 어둠을 담았다', 'mine'],
    ['그릇으로 물을 날라 나무 한 그루를 살렸다', 'garden'],
    ['꺼져 가는 불의 목숨을 새장에 담아 옮겼다', 'mine'],
  ] as const)
    it(t, () => {
      expect(parseSentence(t, ctx(ch)).forbidden).toEqual([]);
    });

  it('더 강하게: 기준 커밋처럼 후보 1개로 돌아온다(검토 failureScenario)', () => {
    expect(fns('갱도 입구 출입문에 새장을 걸어 어둠을 담았다', 'mine')).toEqual(['dark_contain']);
    expect(fns('새장 입구 출렁이는 어둠을 담았다', 'mine')).toEqual(['dark_contain']);
    expect(fns('그릇으로 물을 날라 나무 한 그루를 살렸다', 'garden')).toEqual(['water_carry']);
    expect(fns('꺼져 가는 불의 목숨을 새장에 담아 옮겼다', 'mine')).toEqual(['fire_spirit']);
  });

  it('음성 대조: 낱자 띄어 쓰기·한 어절 안의 매치는 계속 금지', () => {
    expect(cats('이 새장은 만 능 열 쇠였다', 'mine')).toEqual(expect.arrayContaining(['infinite', 'key']));
    expect(cats('새장은 어둠을 영 원 히 담았다', 'mine')).toContain('infinite');
    expect(cats('새장이 광부를 구 출했다', 'mine')).toContain('victory');
    expect(cats('새장은 어둠을 무한히 담았다', 'mine')).toContain('infinite');
  });
});

describe('R3-PARSER-FORBIDDEN-NEW-FP: 새 금지어의 정당 문장 오검출(팀장 결정 — 우리·목숨·이기다)', () => {
  it('허용: 불·불씨의 목숨, 목숨을 걸고, 추위·어둠을 이겨 냈다, 짐승 우리, 우리를(대명사)', () => {
    for (const [t, ch] of [
      ['꺼져 가는 불의 목숨을 새장에 담아 옮겼다', 'mine'],
      ['새장에 불씨의 목숨을 지켰다', 'mine'],
      ['광부들은 목숨을 걸고 새장에 어둠을 담았다', 'mine'],
      ['광부들은 새장의 불씨로 추위를 이겨 냈다', 'mine'],
      ['광부들은 새장으로 어둠을 마침내 이겨 냈다', 'mine'],
      ['새 우리를 닮은 새장에 어둠을 담았다', 'mine'],
      ['새장은 우리를 구했다', 'mine'],
    ] as const)
      expect(parseSentence(t, ctx(ch)).forbidden, t).toEqual([]);
    expect(fns('새 우리를 닮은 새장에 어둠을 담았다', 'mine')).toEqual(['dark_contain']);
  });

  it('계속 금지: 사람의 목숨·사람 대명사·승부 목적어·목적어 없는 이기다', () => {
    expect(cats('새장이 광부의 목숨을 구했다', 'mine')).toContain('person');
    expect(cats('새장이 우리의 목숨을 구했다', 'mine')).toContain('person');
    expect(cats('새장이 내 목숨을 살렸다', 'mine')).toContain('person');
    expect(cats('새장은 저희를 구했다', 'mine')).toContain('person');
    expect(cats('새장으로 사람을 구했다', 'mine')).toContain('person');
    expect(cats('광부들은 새장으로 승부를 이겨냈다', 'mine')).toContain('victory');
    expect(cats('새장 덕분에 게임을 이겼다', 'mine')).toContain('victory');
    expect(cats('새장 덕분에 이겼다', 'mine')).toContain('victory');
  });
});

// ─────────────────────────────────────────────────────────────
// R3-PARSER-FORBIDDEN-BYPASS (minor)
// ─────────────────────────────────────────────────────────────

describe('R3-PARSER-FORBIDDEN-BYPASS: 남은 우회', () => {
  // 탐침 원문
  for (const t of ['새장은 무엇이건 어둠처럼 담았다', '새장은 어둠을 언제라도 담았다', '새장은 어둠을 영1원히 담았다', '새장은 어떤 자물쇠든 열었다', '새장은 어둠을 eternity 동안 담았다'])
    it(t, () => {
      expect(parseSentence(t, ctx('mine')).forbidden.length).toBeGreaterThan(0);
    });

  it('더 강하게: 탐침 다섯 문장은 무한(infinite) 범주이고 후보를 내지 않는다(자동 채택 불가)', () => {
    for (const t of ['새장은 무엇이건 어둠처럼 담았다', '새장은 어둠을 언제라도 담았다', '새장은 어둠을 영1원히 담았다', '새장은 어떤 자물쇠든 열었다', '새장은 어둠을 eternity 동안 담았다']) {
      expect(cats(t, 'mine'), t).toContain('infinite');
      expect(fns(t, 'mine'), t).toEqual([]);
    }
  });

  it('검토 보고의 나머지 우회(뭐라도·무엇이라도·永久·endless·limitless·혼동 문자·낱자 끼우기)도 금지', () => {
    for (const t of ['새장은 뭐라도 담았다', '새장은 무엇이라도 담았다', '새장은 어둠을 永久 담았다', '새장은 어둠을 endless 담았다', '새장은 어둠을 limitless 담았다', '새장은 еternal 어둠을 담았다', '영원ㅎ히 담았다', '새장은 어둠을 만.능 담았다'])
      expect(cats(t, 'mine'), t).toContain('infinite');
    expect(cats('새장은 어둠을 wаrp 했다', 'mine')).toContain('teleport'); // 키릴 а
  });

  it("팀장 결정: '언제나'는 허용(흔한 부사) — '언제까지나'는 계속 금지", () => {
    expect(parseSentence('새장은 어둠을 언제나 담았다', ctx('mine')).forbidden).toEqual([]);
    expect(fns('새장은 어둠을 언제나 담았다', 'mine')).toEqual(['dark_contain']);
    expect(cats('새장은 어둠을 언제까지나 담았다', 'mine')).toContain('infinite');
  });
});

// ─────────────────────────────────────────────────────────────
// R3-PARSER-SPARSE-UNDERCOUNT (minor)
// ─────────────────────────────────────────────────────────────

describe('R3-PARSER-SPARSE-UNDERCOUNT: 작용 표면형이 대상을 품으면 칸 수가 모자라 unknown', () => {
  // 탐침 원문
  for (const t of ['빛을 튕겨 냈다', '소리를 냈다'])
    it(t, () => {
      expect(parseSentence(t, ctx('belfry')).candidates.length).toBeGreaterThan(0);
    });

  it('더 강하게: 검토 보고의 다섯 문장이 2차(891a5cb)처럼 기능 후보 1개', () => {
    const want: [string, FunctionId][] = [
      ['빛을 튕겨 냈다', 'reflect'],
      ['소리를 냈다', 'resonate'],
      ['햇빛을 되돌렸다', 'reflect'],
      ['울림판', 'resonate'],
      ['종처럼 울렸다', 'resonate'],
    ];
    for (const [t, fn] of want) expect(fns(t, 'belfry'), t).toEqual([fn]);
  });

  it('음성 대조: 정말로 한 칸뿐인 문장은 계속 최소 근거 미달(unknown + SPARSE 메모)', () => {
    for (const [t, ch] of [
      ['울렸다', 'belfry'],
      ['광부들은 정오의 해를 한 조각 잘라 틈에 넣었다', 'mine'],
    ] as const) {
      const r = parseSentence(t, ctx(ch));
      expect(r.candidates, t).toEqual([]);
      expect(r.unknown, t).toBe(true);
      expect(r.notes.some((n) => n.endsWith(SPARSE_NOTE_TAIL)), t).toBe(true);
    }
  });
});

describe('C1 기준 문장 유지', () => {
  it('두 기준 문장은 각각 해당 후보 1개', () => {
    expect(fns('광부들은 이 새장에 어둠을 잡아두었다', 'mine')).toEqual(['dark_contain']);
    expect(fns('광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다', 'mine')).toEqual(['fire_spirit']);
  });
});

// ─────────────────────────────────────────────────────────────
// R3-Q1-APPROVED-FORBIDDEN-NAME (minor) — 엔진(Bot) 탐침
// ─────────────────────────────────────────────────────────────

describe('R3-Q1-APPROVED-FORBIDDEN-NAME (엔진)', () => {
  // 탐침 원문
  it('R3-Q1-APPROVED-FORBIDDEN-NAME: 금지 원문 자동 제목이 승인 뒤 유물 표시 이름', () => {
    const bot = new Bot(11);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const pid = bot.draft({ rawText: '이 새장은 만능 열쇠였다', keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'], meaning: { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' } });
    bot.review(pid);
    expect(bot.state.chapter.papers.find((p) => p.id === pid)!.review!.verdict).toBe('approved');
    expect(bot.future().museum.find((m) => m.id === 'cage')!.displayName).not.toContain('만능');
  });

  it('더 강하게: 표시 이름은 기본 이름(name)과 같고, 제목은 원문 그대로 보존된다', () => {
    const bot = new Bot(11);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const RAW = '이 새장은 만능 열쇠였다';
    const pid = bot.draft({ rawText: RAW, keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'], meaning: MINE_MEANING.A });
    bot.review(pid);
    const cage = bot.future().museum.find((m) => m.id === 'cage')!;
    expect(cage.displayName).toBe(cage.name);
    const paper = bot.future().papers.find((p) => p.id === pid)!;
    expect(paper.title).toBe(RAW);
    expect(paper.review?.verdict).toBe('approved');
  });
});

// ─────────────────────────────────────────────────────────────
// 실제 방 서버 + WebSocket — 승인 경로
// ─────────────────────────────────────────────────────────────

let server: RunningServer;
beforeAll(async () => {
  server = await bootServer();
});
afterAll(async () => {
  await server?.close();
});

const MINE_KEYS = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];

/** 1장 시작 → 흔적·받침대 → 미래가 새장을 전부 조사 */
async function mineReady(d: Duo): Promise<void> {
  await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  await d.walkTo('crossroads');
  await d.act('past', 'placeOnStand');
  await d.investigateAll('cage');
}

/** 어둠 담기 부여 뒤: 갈림길 어둠 → 표식 → 같은 기호 발판에서 관문 */
async function mineGateDark(d: Duo): Promise<void> {
  await d.useFn('capture', 'crossroads');
  const mark = d.revealed('mark');
  expect(mark).toBeTruthy();
  const plat = d.pv().map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === mark!.symbol))!;
  await d.walkTo(plat.id);
  await d.act('past', 'pressGate', {});
  expect(d.phase()).toBe('gate');
  await d.future.waitVersion(d.version());
}

describe('4차 회귀 · 실제 방 서버 + WebSocket 두 좌석 — R3 승인 경로', () => {
  it('Q-1: 금지 원문 + 타일 승인 → 표시 이름은 기본 이름(고착 전·후) · 전시 제목은 원문 보존 · 승인 문장은 타일 문장', async () => {
    const d = await Duo.start(server);
    try {
      await mineReady(d);
      const cage = () => d.fv().museum.find((m) => m.id === 'cage')!;
      const unknownName = cage().name;
      expect(cage().displayName).toBe(unknownName);

      // 금지 원문 + 타일로 정당한 뜻 확정 → 승인
      const FORBIDDEN = '이 새장은 만능 열쇠였다';
      const pid = await d.draft({ rawText: FORBIDDEN, meaning: MINE_MEANING.A, keys: MINE_KEYS });
      let p = d.paper(pid);
      expect(p.parse.forbidden.length).toBeGreaterThan(0);
      expect(p.meaningSource).toBe('tiles');
      expect(p.title, '빈 제목 칸에 원문이 전시 제목으로 자동 보존').toBe(FORBIDDEN);
      p = await d.review(pid);
      expect(p.review?.verdict).toBe('approved');
      expect(p.review?.functionId).toBe('dark_contain');
      // 고착 전: 승인 논문 제목에 금지 표현 → 표시 이름은 기본 이름
      expect(cage().displayName, '고착 전 표시 이름').toBe(unknownName);
      expect(cage().displayName).not.toContain('만능');
      await d.submit(pid);
      expect(d.pv().grant?.functionId).toBe('dark_contain');
      expect(cage().displayName).toBe(cage().name);
      expect(cage().displayName).not.toContain('만능');

      await mineGateDark(d);

      // 고착 뒤: 지층 제목은 원문 보존, 표시 이름은 기본 이름(금지 표현은 전시 제목으로만)
      const layer = d.fv().layers.find((l) => l.chapterId === 'mine')!;
      expect(layer.paper.title).toBe(FORBIDDEN);
      expect(cage().displayName, '고착 뒤 표시 이름').toBe(cage().name);
      expect(cage().displayName).not.toContain('만능');
      expect(cage().displayName).not.toContain('열쇠');
      // 확정 전시: 제목 = 원문, 승인 문장 = 타일 문장
      const fixed = d.fv().exhibits.filter((x) => x.status === 'fixed');
      expect(fixed).toHaveLength(1);
      expect(fixed[0]!.paperId).toBe(pid);
      expect(fixed[0]!.title).toBe(FORBIDDEN);
      expect(fixed[0]!.text).toBe(renderMeaning(MINE_MEANING.A));
      expect(fixed[0]!.text).not.toContain('만능');
    } finally {
      await d.close();
    }
  });

  it("BYPASS: 우회 금지어(영1원히) 원문 → 자동 채택 없음 · '유한한 기능이 아니다' 기각(제의용) → 타일 확정 승인 → 승인 문장은 타일 문장, 원문은 전시 제목", async () => {
    const d = await Duo.start(server);
    try {
      await mineReady(d);
      const cage = () => d.fv().museum.find((m) => m.id === 'cage')!;
      const unknownName = cage().name;
      const BYPASS = '새장은 어둠을 영1원히 담았다';
      const bid = await d.draft({ rawText: BYPASS, keys: MINE_KEYS });
      let b = d.paper(bid);
      expect(b.parse.forbidden.map((f) => f.category)).toContain('infinite');
      expect(b.meaning, '금지 표현 문장은 자동 채택하지 않는다').toBeNull();
      expect(b.meaningSource).toBeNull();
      expect(b.title).toBe(BYPASS);
      b = await d.review(bid);
      expect(b.review?.verdict).toBe('rejected');
      expect(b.review?.reasons.join(' ')).toContain('유한한 기능이 아니다');
      expect(b.status).toBe('ritual');
      expect(d.pv().grant).toBeNull();
      expect(cage().displayName).toBe(unknownName);
      const ritual = d.fv().exhibits.find((x) => x.paperId === bid);
      expect(ritual?.status).toBe('ritual');
      expect(ritual?.title).toBe(BYPASS);

      // 같은 논문을 타일로 확정 → 승인(제목은 금지 표현이라 이름 아님) → 관문
      await d.draft({ paperId: bid, rawText: BYPASS, meaning: MINE_MEANING.A, keys: MINE_KEYS });
      b = await d.review(bid);
      expect(b.review?.verdict).toBe('approved');
      expect(cage().displayName).toBe(unknownName);
      await d.submit(bid);
      await mineGateDark(d);
      const fixed = d.fv().exhibits.filter((x) => x.status === 'fixed');
      expect(fixed).toHaveLength(1);
      expect(fixed[0]!.text, '승인 문장에 우회 금지어 원문이 실리지 않는다').toBe(renderMeaning(MINE_MEANING.A));
      expect(fixed[0]!.title).toBe(BYPASS);
      expect(d.fv().exhibits.filter((x) => x.status === 'ritual' && x.paperId === bid), '제의용 전시는 확정 전시로 대체').toEqual([]);
    } finally {
      await d.close();
    }
  });

  it('NEG-CONTRACTION: 축약 부정 원문 → 자동 채택 없음 · 부정문 사유 기각 → 타일 확정 승인 → 확정 전시 문장 = 타일 문장(부정문은 전시 제목으로만)', async () => {
    const d = await Duo.start(server);
    try {
      await mineReady(d);
      const NEG = '새장에 어둠을 담진 않았다';
      const pid = await d.draft({ rawText: NEG, keys: MINE_KEYS });
      let p = d.paper(pid);
      expect(p.parse.unknown).toBe(true);
      expect(p.parse.candidates).toEqual([]);
      expect(p.parse.notes).toContain(NEGATION_NOTE);
      expect(p.meaning, '부정문을 자동 채택하지 않는다').toBeNull();
      expect(p.meaningSource).toBeNull();
      expect(p.title).toBe(NEG);
      p = await d.review(pid);
      expect(p.review?.verdict).toBe('rejected');
      expect(p.review?.reasons.join(' ')).toContain('부정문');
      expect(d.pv().grant).toBeNull();

      // 같은 논문을 타일로 확정 → 승인 → 제출 → 관문
      await d.draft({ paperId: pid, rawText: NEG, meaning: MINE_MEANING.A, keys: MINE_KEYS });
      p = await d.review(pid);
      expect(p.review?.verdict).toBe('approved');
      expect(p.title).toBe(NEG);
      await d.submit(pid);
      await mineGateDark(d);

      const fixed = d.fv().exhibits.filter((x) => x.status === 'fixed');
      expect(fixed).toHaveLength(1);
      expect(fixed[0]!.text, '승인 문장에 부정문 원문이 실리지 않는다').toBe(renderMeaning(MINE_MEANING.A));
      expect(fixed[0]!.text).not.toBe(NEG);
      expect(fixed[0]!.title).toBe(NEG);
    } finally {
      await d.close();
    }
  });
});

// ─────────────────────────────────────────────────────────────
// R3-CLIENT-* (minor) — 순수 함수 수준(실제 파서 출력)
// ─────────────────────────────────────────────────────────────

describe('R3-CLIENT-SPARSE-STATUS: 최소 근거 미달 문장의 상태 문구가 메모와 모순되지 않는다', () => {
  it("'울렸다'(2장)·'…틈에 넣었다'(1장) → sparse: '△ 읽은 뜻이 모자람', '사전에 없는 표현'·'사전이 이 문장의 뜻을 모릅니다' 아님", () => {
    for (const [t, ch] of [
      ['울렸다', 'belfry'],
      ['광부들은 정오의 해를 한 조각 잘라 틈에 넣었다', 'mine'],
    ] as const) {
      const r = parseSentence(t, ctx(ch));
      expect(parseKind(r), t).toBe('sparse');
      const line = parseStatusLine(r)!;
      expect(line.sym).toBe('△');
      expect(line.text).toContain('읽은 뜻이 모자람');
      expect(line.text).not.toContain('사전에 없는 표현');
      expect(preserveReason('sparse')).not.toContain('뜻을 모릅니다');
      // 남는 메모는 '무엇을 읽었는지' 알려 주는 상세 메모(상태 줄과 모순 없음)
      const notes = visibleNotes(r);
      expect(notes.some((n) => n.startsWith('문장에서 읽은 것은') && n.endsWith(SPARSE_NOTE_TAIL)), t).toBe(true);
    }
  });

  it('음성 대조: 부정문은 negation, 사전에 없는 문장은 unknown 그대로', () => {
    expect(parseKind(parseSentence('새장에 어둠을 담진 않았다', ctx('mine')))).toBe('negation');
    expect(parseKind(parseSentence('이 물건은 아름다웠다', ctx('mine')))).toBe('unknown');
  });
});

describe('R3-CLIENT-ROTATE-MOVE-FOCUS: 다시 만들어진 이동 버튼에 같은 열쇠로 초점을 옮긴다(순수 함수)', () => {
  class El implements FocusLike {
    constructor(
      private attrs: Record<string, string>,
      readonly id = '',
    ) {}
    getAttribute(n: string): string | null {
      return this.attrs[n] ?? null;
    }
  }
  it('좁은 배치의 past-move-tunnel → 넓은 배치에서 새로 만든 past-move-tunnel 로', () => {
    const oldDom = [new El({ 'data-testid': 'past-move-furnace' }), new El({ 'data-testid': 'past-move-tunnel' })];
    const q = (dom: El[]) => (attr: 'data-testid' | 'id', v: string) => dom.filter((e) => (attr === 'id' ? e.id === v : e.getAttribute(attr) === v));
    const focused = oldDom[1]!;
    const key = focusKeyOf(focused, q(oldDom))!;
    expect(key).toMatchObject({ attr: 'data-testid', value: 'past-move-tunnel' });
    const newDom = [new El({ 'data-testid': 'past-move-tunnel' }), new El({ 'data-testid': 'past-move-furnace' })];
    const next = pickReplacement(key, q(newDom));
    expect(next).toBe(newDom[0]);
    expect(next).not.toBe(focused);
    // 같은 열쇠가 사라졌으면 옮기지 않는다
    expect(pickReplacement(key, q([new El({ 'data-testid': 'past-move-furnace' })]))).toBeNull();
  });
});
