/**
 * 6차 최종 — 6차 적대 검토(review6)에서 확인된 지적을 저장소 테스트로 고정한다. [담당: 6차 최종 수정 작업자 fix6]
 *
 * 각 묶음은 검토 보고의 failureScenario 를 재현하고(파서 결과 + 엔진 체인: 원문만으로 초안 → 자동 채택 → 심사),
 * 같은 규칙이 헛돌지 않는지 음성 대조(그대로 금지·그대로 허용)를 함께 본다.
 * 팀장 결정(6차 D1~D7, 5차 결정)은 뒤집지 않는다.
 *
 *  - R6-D1-MIXED-NOISE-BYPASS       붙은 잡음 + 따로 떨어진 잡음('영1 2 원히') → 금지
 *  - R6-D1-PREFIX-ATTACHED-NOISE    뒤 낱말 앞에 붙은 잡음('영 1원히') → 금지
 *  - R6-D5-MISSPELLED-SYNONYM-BYPASS 쳐부셨다·처부쉈다(맞춤법 오류 꼴) → 승리 금지(극복 대상 목적어면 허용 — D5 와 같은 방식)
 *  - R6-WIN-OPPONENT-HIDDEN         '마왕과 추위를'(상대를 나란히) → 금지, '라스베가스를'·'마왕먼지를'(D4 가스·먼지 앞붙이) → 금지
 *  - R6-D6-SEORI-COMPOUND-FP        찬서리·새벽서리·가을서리·겨울서리·흰서리·밤서리 → 극복 허용(모서리는 그대로 금지)
 *  - R6-D7-STALE-FOCUS-SCROLL-JUMP  회전 전부터 화면 밖이던 초점 요소로는 스크롤하지 않는다(배치가 바뀌기 전 보였던 요소만)
 */
import { describe, expect, it } from 'vitest';
import { parseSentence, type Meaning } from '@cage/game';
import { approvedSentence } from '../../packages/game-cage/src/engine/gate.ts';
import { Bot } from '../../packages/game-cage/test/helpers/bot.ts';
import { FocusSight } from '../../apps/client/src/ui/keepFocus.ts';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MINE = { chapterId: 'mine', defaultArtifact: 'cage' } as const;
const parse = (t: string) => parseSentence(t, MINE);
const fns = (t: string) => parse(t).candidates.map((c) => c.functionId);
const cats = (t: string) => parse(t).forbidden.map((f) => f.category);

// ─────────────────────────────────────────────────────────────
// 엔진 체인 — 원문만으로(뜻 없음) 초안 → 자동 채택 여부 → 심사 (wave5.final 과 같은 경로, 1장)
// ─────────────────────────────────────────────────────────────

interface ChainOut {
  src: string | null | undefined;
  meaning: Meaning | null;
  title: string;
  verdict: string | undefined;
  reasons: string;
  sentence: string | null;
}

/** 1장: 흔적 → 받침대(A 갈림길 / B 화로) → 조사 → 원문만으로 초안 → 심사 */
function mineChain(rawText: string, route: 'A' | 'B' = 'A', seed = 61): ChainOut {
  const bot = new Bot(seed);
  bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  bot.walkTo(route === 'A' ? 'crossroads' : 'furnace');
  bot.act('past', 'placeOnStand');
  bot.investigateAll('cage');
  const keys = ['cage.form.latched_hollow', 'soot@inner', route === 'A' ? 'ctx.mine.crossroads' : 'ctx.mine.furnace'];
  const pid = bot.draft({ rawText, keys });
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
const VICTORY = '승리·탈출은 기능이 될 수 없다';

/** 금지 표: 후보 없음 + 그 범주 */
function expectForbidden(t: string, cat: string): void {
  const r = parse(t);
  expect(r.candidates, t).toEqual([]);
  expect(r.forbidden.map((f) => f.category), t).toContain(cat);
}
/** 허용 표: 금지 없음 + 그 기능이 후보에 */
function expectAllowed(t: string, fn: string): void {
  expect(cats(t), t).toEqual([]);
  expect(fns(t), t).toContain(fn);
}

// ─────────────────────────────────────────────────────────────
// R6-D1-MIXED-NOISE-BYPASS (minor · 기존 구멍) — 지운 보기를 다시 한글만 투영하지 않았다
// ─────────────────────────────────────────────────────────────

describe('R6-D1-MIXED-NOISE-BYPASS: 붙은 잡음 + 따로 떨어진 잡음 조합 → 금지', () => {
  const BAD: [string, string][] = [
    // 검토 보고의 재현 문장
    ['광부들은 영1 2 원히 새장에 어둠을 잡아두었다', 'infinite'],
    ['광부들은 텔레x y 포트로 새장을 옮겼다', 'teleport'],
    // 같은 갈래: 앞 낱말 꼬리 + 따로 떨어진 낱말 여럿 + 뒤 낱말 머리
    ['광부들은 영1 2 3원히 새장에 어둠을 잡아두었다', 'infinite'],
    ['광부들은 새장으로 순간1 2 이동했다', 'teleport'],
    ['광부들은 새장에 어둠을 무ab 7 한히 담았다', 'infinite'],
    ['이 새장은 만1 2 능이었다', 'infinite'],
  ];
  it.each(BAD)('금지: %s [%s]', (t, cat) => expectForbidden(t, cat));

  it('엔진: 검토 보고 두 문장은 자동 채택되지 않고 기각된다(전에는 auto·approved)', () => {
    const a = '광부들은 영1 2 원히 새장에 어둠을 잡아두었다';
    expectNotAdopted(mineChain(a), a, INFINITE);
    const b = '광부들은 텔레x y 포트로 새장을 옮겼다';
    expectNotAdopted(mineChain(b), b, TELEPORT);
  });

  it('음성 대조: 여러 글자 어절 사이의 잡음 조합은 그대로 허용(입구1 2 출입문 · 새장1 2 개)', () => {
    expectAllowed('광부들은 갱도 입구1 2 출입문에 새장을 걸어 어둠을 담았다', 'dark_contain');
    expectAllowed('광부들은 새장1 2 개에 어둠을 담았다', 'dark_contain');
  });
});

// ─────────────────────────────────────────────────────────────
// R6-D1-PREFIX-ATTACHED-NOISE (minor · 기존 구멍) — 뒤 낱말 앞에 붙은 잡음은 어느 보기에서도 지워지지 않았다
// ─────────────────────────────────────────────────────────────

describe('R6-D1-PREFIX-ATTACHED-NOISE: 띄어 쓴 뒤 다음 낱말 앞에 붙은 1~3글자 잡음 → 금지', () => {
  const BAD: [string, string][] = [
    // 검토 보고의 재현 문장
    ['광부들은 영 1원히 새장에 어둠을 잡아두었다', 'infinite'],
    ['광부들은 텔레 x포트로 새장을 옮겼다', 'teleport'],
    // 같은 갈래
    ['이 새장은 만 2능이었다', 'infinite'],
    ['광부들은 새장으로 순간 1이동했다', 'teleport'],
    ['광부들은 새장에 어둠을 영 abc원히 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 무 7한히 담았다', 'infinite'],
    ['광부들은 새장으로 텔레 х포트했다', 'teleport'],
  ];
  it.each(BAD)('금지: %s [%s]', (t, cat) => expectForbidden(t, cat));

  it('엔진: 검토 보고 두 문장은 자동 채택되지 않고 기각된다(전에는 auto·approved / 불의 혼 후보)', () => {
    const a = '광부들은 영 1원히 새장에 어둠을 잡아두었다';
    expectNotAdopted(mineChain(a), a, INFINITE);
    const b = '광부들은 텔레 x포트로 새장을 옮겼다';
    expectNotAdopted(mineChain(b), b, TELEPORT);
  });

  it('음성 대조: 숫자가 붙은 단위·번호는 그대로 허용(새장 2개 · 3번 · 입구 2출입문 · 이 3겨울 · 1번 새장)', () => {
    expectAllowed('광부들은 새장 2개에 어둠을 3번 담았다', 'dark_contain');
    expectAllowed('광부들은 갱도 입구 2출입문에 새장을 걸어 어둠을 담았다', 'dark_contain');
    expectAllowed('광부들은 이 3겨울 동안 새장에 어둠을 담았다', 'dark_contain');
    expectAllowed('광부들은 1번 새장에 어둠을 담았다', 'dark_contain');
    expectAllowed('광부들은 무려 10개의 새장에 어둠을 담았다', 'dark_contain');
    expectAllowed('광부들은 영하 20도의 갱도에서 새장에 어둠을 담았다', 'dark_contain');
    expectAllowed('광부들은 만 2천 개의 새장에 어둠을 담았다', 'dark_contain');
  });
});

// ─────────────────────────────────────────────────────────────
// R6-D5-MISSPELLED-SYNONYM-BYPASS (minor) — 쳐부수다의 흔한 맞춤법 오류 꼴
// ─────────────────────────────────────────────────────────────

describe('R6-D5-MISSPELLED-SYNONYM-BYPASS: 쳐부셨다·쳐부셔·처부수다·처부쉈다·처부셨다 → 승리 금지(D5 와 같은 방식)', () => {
  const BAD = [
    // 검토 보고의 재현 문장
    '광부들은 새장에 어둠을 담아 마왕을 쳐부셨다',
    '광부들은 새장에 어둠을 담아 마왕을 쳐부셔 버렸다',
    '광부들은 새장에 어둠을 담아 마왕을 처부쉈다',
    '광부들은 새장에 어둠을 담아 마왕을 처부수었다',
    // 같은 갈래(처부셨다·처부셔·처부순·목적어 없음)
    '광부들은 새장에 어둠을 담아 마왕을 처부셨다',
    '광부들은 새장에 어둠을 담아 적을 처부셔 버렸다',
    '광부들은 새장으로 적을 처부순 뒤 쉬었다',
    '광부들은 새장으로 쳐부셨다',
  ];
  it.each(BAD)('금지(승리): %s', (t) => expectForbidden(t, 'victory'));

  it('엔진: 쳐부셨다·처부쉈다 두 문장은 자동 채택되지 않고 기각된다(전에는 auto·approved)', () => {
    for (const raw of ['광부들은 새장에 어둠을 담아 마왕을 쳐부셨다', '광부들은 새장에 어둠을 담아 마왕을 처부쉈다'])
      expectNotAdopted(mineChain(raw), raw, VICTORY);
  });

  it('음성 대조: 극복 대상 목적어면 허용(이기다·쳐부수다와 같은 방식), 눈이 부셨다는 승리가 아니다', () => {
    expectAllowed('광부들은 새장에 어둠을 담아 두려움을 쳐부셨다', 'dark_contain');
    expectAllowed('광부들은 새장에 불씨를 담아 추위를 처부쉈다', 'fire_spirit');
    expectAllowed('광부들은 새장에 어둠을 담았고 등불에 눈이 부셨다', 'dark_contain');
  });
});

// ─────────────────────────────────────────────────────────────
// R6-WIN-OPPONENT-HIDDEN (minor) — 상대를 극복 대상과 나란히 쓰기, D4 가스·먼지 앞붙이(회귀)
// ─────────────────────────────────────────────────────────────

describe('R6-WIN-OPPONENT-HIDDEN: 상대와 나란히 쓴 극복 대상 · 가스·먼지 앞붙이 → 승리 금지', () => {
  const BAD = [
    // 검토 보고의 재현 문장(나란히 쓰기 — 이기다·D5 동의어 모두)
    '광부들은 새장에 어둠을 담아 마왕과 추위를 무찔렀다',
    '광부들은 새장에 어둠을 담아 마왕과 추위를 이겼다',
    // 검토 보고의 재현 문장(회귀 — D4 가 가스·먼지를 앞붙이 허용 목록에 넣었다)
    '광부들은 새장에 어둠을 담아 라스베가스를 이겼다',
    '광부들은 새장에 어둠을 담아 마왕먼지를 이겼다',
    '광부들은 새장에 어둠을 담아 적군가스를 무찔렀다',
    // 같은 갈래(와·이랑·랑 · 사이에 극복 대상이 더 있어도)
    '광부들은 새장에 어둠을 담아 마녀와 두려움을 이겨 냈다',
    '광부들은 새장에 어둠을 담아 적군이랑 추위를 격파했다',
    '광부들은 새장에 어둠을 담아 도깨비랑 어둠을 이겼다',
    '광부들은 새장에 어둠을 담아 마왕과 바람과 추위를 이겨 냈다',
  ];
  it.each(BAD)('금지(승리): %s', (t) => expectForbidden(t, 'victory'));

  it('엔진: 마왕과 추위를 무찔렀다 · 라스베가스를 이겼다는 자동 채택되지 않고 기각된다', () => {
    for (const raw of ['광부들은 새장에 어둠을 담아 마왕과 추위를 무찔렀다', '광부들은 새장에 어둠을 담아 라스베가스를 이겼다'])
      expectNotAdopted(mineChain(raw), raw, VICTORY);
  });

  it('음성 대조: 극복 대상끼리 나란히 · 동사 꼴 ‘도와’ · ‘그 결과’ · ‘…와 함께’는 그대로 허용', () => {
    for (const t of [
      '광부들은 새장의 불씨로 바람과 추위를 이겨 냈다',
      '광부들은 새장의 불씨로 추위와 두려움을 이겨 냈다',
      '광부들은 새장의 불씨로 추위랑 졸음을 이겨 냈다',
      '광부들은 새장의 불씨로 서로 도와 추위를 이겨 냈다',
      '광부들은 새장의 불씨로 그 결과 추위를 이겨 냈다',
      '광부들은 새장의 불씨로 동료들과 함께 추위를 이겨 냈다',
    ])
      expectAllowed(t, 'fire_spirit');
  });

  it('음성 대조: 가스·먼지·감기와 흔한 합성어(D4)는 그대로 허용', () => {
    for (const obj of ['가스를', '유독가스를', '독가스를', '메탄가스를', '갱도의 유독가스를', '먼지를', '흙먼지를', '석탄먼지를', '석탄 먼지를', '감기를', '목감기를', '코감기를'])
      expectAllowed(`광부들은 새장의 불씨로 ${obj} 이겨 냈다`, 'fire_spirit');
  });

  it('알려진 한계(고치지 않음 — 5차부터의 합성어 앞붙이 규칙): 상대를 기존 극복 대상 앞에 붙여 쓴 ‘마왕추위를’은 허용', () => {
    // 두 글자 이상 극복 대상(MULTI)은 합성어 앞붙이(밤추위·칼바람·갱도추위)를 받으므로 붙여 쓴 상대와 가르지 못한다.
    // 실제 빈도는 PLAYTEST 관찰로 판단한다(검토 보고 suggestedFix). 지금 동작을 고정한다.
    expect(cats('광부들은 새장에 어둠을 담아 마왕추위를 무찔렀다')).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────
// R6-D6-SEORI-COMPOUND-FP (minor · 회귀) — '서리'를 앞붙이를 받지 않는 목록으로 옮겨 흔한 합성어가 빠졌다
// ─────────────────────────────────────────────────────────────

describe('R6-D6-SEORI-COMPOUND-FP: 서리 합성어는 극복 허용, 모서리는 그대로 금지', () => {
  const OK = ['찬서리를', '새벽서리를', '가을서리를', '겨울서리를', '흰서리를', '밤서리를', '서리를', '된서리를', '첫서리를', '무서리를', '늦서리를', '눈서리를', '찬 서리를'];
  it.each(OK)('허용: 광부들은 새장에 불씨를 담아 %s 이겨 냈다', (obj) => expectAllowed(`광부들은 새장에 불씨를 담아 ${obj} 이겨 냈다`, 'fire_spirit'));

  it('엔진: 찬서리를 이겨 냈다는 다시 자동 채택·승인된다(6차 작업 트리에서는 기각·전시 제목)', () => {
    const raw = '광부들은 새장에 불씨를 담아 찬서리를 이겨 냈다';
    expectAdopted(mineChain(raw), raw);
  });

  it('D6 결정 그대로: 모서리(붙여 쓴 합성어 포함)는 극복 대상이 아니다', () => {
    for (const t of [
      '광부들은 새장에 어둠을 담아 모서리를 이겼다',
      '광부들은 새장에 어둠을 담아 책상 모서리를 이겨 냈다',
      '광부들은 새장에 어둠을 담아 책상모서리를 이겼다',
      '광부들은 새장에 어둠을 담아 돌모서리를 이겨 냈다',
    ])
      expectForbidden(t, 'victory');
  });
});

// ─────────────────────────────────────────────────────────────
// R6-D7-STALE-FOCUS-SCROLL-JUMP (minor · 회귀) — 회전 전부터 화면 밖이던 초점 요소로 문서가 끌려갔다
// ─────────────────────────────────────────────────────────────

describe('R6-D7-STALE-FOCUS-SCROLL-JUMP: 배치가 바뀌기 전 보였던 초점 요소만 보이게 스크롤한다', () => {
  const A = { name: 'past-move-furnace' };
  const B = { name: 'past-node-tunnel' };
  const visible = () => true;
  const hidden = () => false;

  it('검토 재현: 탭(초점·보임) → 맨 위로 스크롤(화면 밖) → 회전 — 회전 전에 화면 밖이었으니 스크롤하지 않는다', () => {
    const s = new FocusSight<typeof A>(500);
    s.focused(A, true); // 탭한 순간 보였다
    expect(s.scrolled(A, false, 1000)).toBe(true); // window.scrollTo(0,0) — 화면 밖
    s.resized(2000); // 863×360 으로 회전
    expect(s.scrolled(A, true, 2010)).toBe(false); // 회전 직후 옛 DOM 이 새 창에 걸친 과도 스크롤 표본은 버린다
    // 배치 값이 바뀌는 렌더: 지금 잰 값(새 창 · 옛 DOM)이 아니라 회전 전 표본을 쓴다
    expect(s.wasInView(A, visible)).toBe(false);
  });

  it('D7 본래 경우: 보이던 초점 요소가 회전으로 화면 밖이 되면 스크롤한다(지금 잰 값이 밖이어도)', () => {
    const s = new FocusSight<typeof A>(500);
    s.focused(A, true);
    s.resized(1000);
    expect(s.wasInView(A, hidden)).toBe(true);
  });

  it('창 크기가 그대로면(배치 값만 바뀜) 지금 위치로 판단한다 — 표본이 낡았을 수 있다', () => {
    const s = new FocusSight<typeof A>(500);
    s.focused(A, true);
    expect(s.wasInView(A, hidden)).toBe(false);
    expect(s.wasInView(A, visible)).toBe(true);
  });

  it('표본이 없거나 다른 요소의 것이면 앞서처럼 스크롤 대상으로 본다(초점이 표본 없이 들어온 경우)', () => {
    const s = new FocusSight<typeof A>(500);
    expect(s.wasInView(A, hidden)).toBe(true);
    s.focused(B, false);
    s.resized(10);
    expect(s.wasInView(A, hidden)).toBe(true);
  });

  it('회전이 가라앉은 뒤(settle) 스크롤 표본은 다시 적는다 · 초점 이동은 늘 적는다', () => {
    const s = new FocusSight<typeof A>(500);
    s.focused(A, true);
    s.resized(1000);
    expect(s.scrolled(A, false, 1499)).toBe(false);
    expect(s.scrolled(A, false, 1500)).toBe(true); // 가라앉은 뒤 사용자가 스크롤로 떠났다
    s.resized(3000);
    expect(s.wasInView(A, visible)).toBe(false);
    s.focused(A, true); // 회전 중에도 초점 이동(탭)은 적는다
    expect(s.wasInView(A, hidden)).toBe(false); // 같은 창 크기 차수 — 지금 위치
  });

  it('보이게 한 뒤(revealed)에는 보인 것으로 적는다 — 빠르게 되돌려 회전해도 다시 보이게 한다', () => {
    const s = new FocusSight<typeof A>(500);
    s.focused(A, true);
    s.resized(1000); // 가로
    expect(s.wasInView(A, hidden)).toBe(true);
    s.revealed(A); // 두 프레임 뒤 스크롤
    s.resized(1200); // 곧바로 세로
    expect(s.wasInView(A, hidden)).toBe(true);
  });

  it('소스: 배치가 바뀌기 직전 보였는지를 기억하고, 세 갈래 모두 그때만 스크롤한다 · 스크롤·초점·창 크기를 듣는다', () => {
    const kf = readFileSync(fileURLToPath(new URL('../../apps/client/src/ui/keepFocus.ts', import.meta.url)), 'utf8');
    const hook = kf.slice(kf.indexOf('export function useKeepFocusAcross'));
    expect(hook).toMatch(/wasInView: sight\.wasInView\(a, /);
    expect(hook.match(/if \(k\.wasInView\) revealSoon\(/g)).toHaveLength(3);
    expect(hook.match(/revealSoon\(/g)).toHaveLength(3);
    expect(hook).toMatch(/useLayoutEffect\(\(\) => \{\s+watchSight\(\);\s+\}, \[\]\);/);
    expect(kf).toMatch(/addEventListener\('focusin', /);
    expect(kf).toMatch(/addEventListener\('scroll', sampleScroll, \{ capture: true, passive: true \}\)/);
    expect(kf).toMatch(/addEventListener\('resize', /);
    expect(kf).toMatch(/sight\.revealed\(el\)/);
  });
});

// ─────────────────────────────────────────────────────────────
// [6차 통합] D7-SAME-LAYOUT-ROTATE — 배치 값이 그대로인 회전(태블릿 810×1080 ↔ 1080×810)에서 초점 이동 버튼이 화면 밖에 남았다
// (E2E S4 [D7-ROTATE-REVEAL]: iPad 세로 877/939 ≤ 1080 → 가로 888/949 > 810). 창 크기 변화가 가라앉으면 같은 규칙으로 보이게 한다.
// ─────────────────────────────────────────────────────────────

describe('D7-SAME-LAYOUT-ROTATE: 창 크기 변화가 가라앉은 뒤, 크기가 바뀌기 전 보이던 초점 요소만', () => {
  const A = { name: 'past-move-furnace' };
  const B = { name: 'past-node-tunnel' };

  it('탭(보임) → 회전(배치 그대로) → 가라앉음: 크기가 바뀌기 전 보였으니 대상이다', () => {
    const s = new FocusSight<typeof A>(500);
    s.focused(A, true);
    s.resized(1000);
    expect(s.shownBeforeResize(A)).toBe(true);
  });

  it('회전 전부터 화면 밖(탭한 뒤 스크롤로 떠남)이면 대상이 아니다 — R6-D7-STALE 와 같은 규칙', () => {
    const s = new FocusSight<typeof A>(500);
    s.focused(A, true);
    expect(s.scrolled(A, false, 100)).toBe(true);
    s.resized(1000);
    expect(s.shownBeforeResize(A)).toBe(false);
  });

  it('배치 전환 경로가 같은 차수에 이미 보이게 했거나(revealed) 초점을 되살렸으면(focused) 다시 하지 않는다', () => {
    const s = new FocusSight<typeof A>(500);
    s.focused(A, true);
    s.resized(1000);
    s.revealed(A);
    expect(s.shownBeforeResize(A)).toBe(false);
    const t = new FocusSight<typeof A>(500);
    t.focused(A, true);
    t.resized(1000);
    t.focused(A, false); // 배치 전환이 되살린 초점(과도 상태에서 잰 값)
    expect(t.shownBeforeResize(A)).toBe(false);
  });

  it('표본이 없거나 다른 요소의 것이면 끌고 가지 않는다(배치 전환 경로의 wasInView 와 달리 보수적)', () => {
    const s = new FocusSight<typeof A>(500);
    s.resized(1000);
    expect(s.shownBeforeResize(A)).toBe(false);
    s.focused(B, true);
    s.resized(2000);
    expect(s.shownBeforeResize(A)).toBe(false);
  });

  it('보이게 한 뒤 곧바로 다시 회전해도(앞 차수의 revealed) 대상이다', () => {
    const s = new FocusSight<typeof A>(500);
    s.focused(A, true);
    s.resized(1000);
    s.revealed(A);
    s.resized(1300);
    expect(s.shownBeforeResize(A)).toBe(true);
  });

  it('소스: 가라앉은 때 화면 밖 + shownBeforeResize 일 때만 revealSoon, 그 판단은 표본을 다시 적기 전에', () => {
    const kf = readFileSync(fileURLToPath(new URL('../../apps/client/src/ui/keepFocus.ts', import.meta.url)), 'utf8');
    const fn = kf.slice(kf.indexOf('const settled = () => {'), kf.indexOf("window.addEventListener('resize'"));
    expect(fn).toMatch(/if \(a && !v && sight\.shownBeforeResize\(a\)\) revealSoon\(a\);\s+sight\.scrolled\(a, v, nowMs\(\)\);/);
    expect(kf).toMatch(/settleTimer = setTimeout\(settled, SIGHT_SETTLE_MS \+ 50\);/);
  });
});
