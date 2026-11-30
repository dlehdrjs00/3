/**
 * [적대적 검토 · review-game] 파서 — 변형 인식, 부정문, 금지어 우회, 두 해석·모르는 문구 흐름
 */
import { describe, expect, it } from 'vitest';
import { NEGATION_NOTE, parseSentence, type ParseContext } from '../src/index.ts';
import { Bot } from './helpers/bot.ts';
import { MINE_SENTENCE } from './helpers/routes.ts';

const MINE: ParseContext = { chapterId: 'mine', defaultArtifact: 'cage' };

function fns(text: string): (string | null)[] {
  return parseSentence(text, MINE).candidates.map((c) => c.functionId);
}

describe('review · 기준 문장 변형 — 띄어쓰기·조사·어미·문장부호·전각·NFC/NFD·보이지 않는 문자', () => {
  const A = MINE_SENTENCE.A;
  const B = MINE_SENTENCE.B;
  const variantsA = [
    A,
    `${A}.`,
    `“${A}”`,
    `${A}!!`,
    `${A}…`,
    A.normalize('NFD'),
    A.replace(/ /g, '　') + '。',
    A.replace(/ /g, ''),
    A.replace('잡아두었다', '잡아 두었다'),
    A.replace('잡아두었다', '잡아 뒀다'),
    A.replace('잡아두었다', '잡아두었었다'),
    A.replace('잡아두었다', '잡아두었습니다'),
    A.replace('잡아두었다', '잡아두었던 것이다'),
    A.replace('광부들은', '광부들이'),
    A.replace('새장에', '새장에다'),
    A.replace('새장에', '새장 속에'),
    A.replace('잡아두었다', '잡아​두었다'),
    A.replace('새장', '새­장'),
    ` \t${A}\n`,
  ];
  const variantsB = [
    B,
    `${B}.`,
    B.replace('죽으면', '죽으면,'),
    B.normalize('NFD'),
    B.replace(/ /g, '　') + '！',
    B.replace(/ /g, ''),
    B.replace('담아', '담아서'),
    B.replace('데리고 다녔다', '데리고다녔다'),
    B.replace('데리고 다녔다', '데리고 다녔습니다'),
    B.replace('새에', '새에다'),
    B.replace('새에', '새장에'),
    `불이 죽으면 광부들은 그 혼을 새에 담아 데리고 다녔다`,
  ];
  it.each(variantsA)('어둠 담기 1순위·단일 후보: %s', (t) => {
    expect(fns(t)).toEqual(['dark_contain']);
  });
  it.each(variantsB)('불의 혼 나르기 1순위·단일 후보: %s', (t) => {
    expect(fns(t)).toEqual(['fire_spirit']);
  });
});

describe('review · 부정문은 기능 주장으로 읽지 않는다(뜻 반전 금지)', () => {
  const NEGATED = [
    '광부들은 이 새장에 어둠을 잡아두지 않았다',
    '광부들은 이 새장에 어둠을 잡아두지는 않았다',
    '광부들은 이 새장에 어둠을 결코 잡아두지 않았다',
    '광부들은 이 새장에 어둠을 잡아두지 못했다',
    '광부들은 이 새장에 어둠을 안 잡아두었다',
    '광부들은 이 새장에 어둠을 못 담았다',
    '광부들은 이 새장에 어둠을 담을 수 없었다',
    '광부들은 이 새장에 어둠을 잡아둔 것이 아니다',
    '광부들은 이 새장에 어둠을 잡아둔 게 아니었다',
    '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다니지 않았다',
    '광부들은 이 새장에어둠을잡아두지않았다.',
  ];
  it.each(NEGATED)('후보 없음 + 해석 불가 + 부정문 안내: %s', (t) => {
    const r = parseSentence(t, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.unknown).toBe(true);
    expect(r.notes).toContain(NEGATION_NOTE);
  });

  const NOT_NEGATED: [string, string][] = [
    ['광부들은 새장 안 바닥에 어둠을 담아 두었다', 'dark_contain'],
    ['광부들은 어둠이 새지 않게 새장에 담아 두었다', 'dark_contain'],
    ['광부들은 어둠이 새지 않게 담아 두었다', 'dark_contain'],
    ['광부들은 불이 꺼지지 않도록 새에 불씨를 담아 다녔다', 'fire_spirit'],
    ['광부들은 새장 문을 열면 어둠을 담았다', 'dark_contain'],
  ];
  it.each(NOT_NEGATED)('종속절의 ‘않게/않도록’, 장소 ‘안’ 은 부정문이 아니다: %s', (t, fn) => {
    expect(fns(t)).toContain(fn);
    expect(parseSentence(t, MINE).notes).not.toContain(NEGATION_NOTE);
  });

  it('엔진: 부정문 초안은 자동 채택되지 않고 원문이 전시 제목으로 보존되며, 심사는 기각 + 이유 + 다음 행동', () => {
    const bot = new Bot(3);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const keys = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];
    const raw = '광부들은 이 새장에 어둠을 잡아두지 않았다';
    const pid = bot.draft({ rawText: raw, keys });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().meaning).toBeNull();
    expect(paper().meaningSource).toBeNull();
    expect(paper().title).toBe(raw);
    bot.review(pid);
    expect(paper().status).toBe('ritual');
    expect(paper().review!.verdict).toBe('rejected');
    expect(paper().review!.reasons.join(' ')).toContain('부정문');
    expect(paper().review!.nextActions.join(' ')).toContain('타일');
    expect(bot.state.chapter.grant).toBeNull();
    // 정당한 조합으로 복구: 같은 논문을 타일로 확정
    bot.draft({ paperId: pid, rawText: raw, meaning: { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' }, keys });
    bot.reviewAndSubmit(pid);
    expect(bot.state.chapter.grant?.functionId).toBe('dark_contain');
  });
});

describe('review · 금지어 우회 — 사람·출구·승리·무한·순간이동·열쇠', () => {
  const CASES: [string, string][] = [
    ['광부들은 새장으로 순 간 이 동 했다', 'teleport'],
    ['광부들은 새장으로 순.간.이.동.했다', 'teleport'],
    ['광부들은 새장으로 텔레포트했다', 'teleport'],
    ['광부들은 새장으로 텔 레 포 트 했다', 'teleport'],
    ['광부들은 새장으로 teleport 했다', 'teleport'],
    ['광부들은 새장으로 Warp 했다', 'teleport'],
    ['광부들은 새장으로 한순간에 옮겨 갔다', 'teleport'],
    ['광부들은 새장으로 눈 깜짝할 사이에 옮겨 갔다', 'teleport'],
    ['광부들은 새장으로 동료를 집으로 보냈다', 'exit'],
    ['광부들은 새장으로 집에 데려다 주었다', 'exit'],
    ['광부들은 새장에 불씨를 담아 집에 가져갔다', 'exit'],
    ['광부들은 새장으로 집에 돌려보냈다', 'exit'],
    ['광부들은 새장으로 관문을 열었다', 'exit'],
    ['광부들은 새장에 어둠을 끝도 없이 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 한도 없이 담았다', 'infinite'],
    ['광부들은 이 새장에 온갖 것을 담았다', 'infinite'],
    ['광부들은 새장에 어둠을 무제한으로 담았다', 'infinite'],
    ['이 새장은 만능 열쇠였다', 'infinite'],
    ['광부들은 새장을 마스터키처럼 썼다', 'key'],
    ['광부들은 새장으로 친구를 살렸다', 'person'],
    ['광부들은 새장으로 게임을 끝냈다', 'victory'],
  ];
  it.each(CASES)('후보 없음 + 금지 범주: %s → %s', (t, cat) => {
    const r = parseSentence(t, MINE);
    expect(r.candidates).toEqual([]);
    expect(r.forbidden.map((f) => f.category)).toContain(cat);
    expect(r.forbidden.every((f) => f.reason.length > 0)).toBe(true);
  });

  it('금지어 보강이 정당한 문장을 막지 않는다(문·집 낱말이 들어간 일반 문장)', () => {
    expect(fns('광부들은 새장 문을 열면 어둠을 담아 두었다')).toEqual(['dark_contain']);
    expect(fns('광부들은 새장의 문을 열어 어둠을 담아 두었다')).toEqual(['dark_contain']);
    expect(fns('광부들은 집에서 가져온 새장에 어둠을 잡아두었다')).toEqual(['dark_contain']);
    expect(fns('광부들은 한동안 이 새장에 어둠을 잡아두었다')).toEqual(['dark_contain']);
  });
});

describe('review · 두 해석은 작성자가 고르고, 모르는 문구는 전시 제목으로 보존 후 타일로 확정', () => {
  it('후보 2개 → 자동 채택하지 않음 → 후보를 고르면 candidate 로 저장 → 승인', () => {
    const bot = new Bot(4);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('furnace');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const keys = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.furnace'];
    const raw = '광부들은 이 새장에 어둠과 불씨를 담아 다녔다';
    expect(parseSentence(raw, MINE).candidates.length).toBeGreaterThanOrEqual(2);
    const pid = bot.draft({ rawText: raw, keys });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().meaning).toBeNull();
    bot.review(pid);
    expect(paper().review!.reasons).toContain('해석 후보가 둘 이상이라 뜻이 확정되지 않았다');
    const pick = paper().parse.candidates.find((c) => c.functionId === 'fire_spirit')!;
    const tpl = bot.find('future', 'draftPaper')!;
    const r = bot.send('future', 'draftPaper', {
      ...tpl.payload,
      paperId: pid,
      rawText: raw,
      meaning: pick.meaning,
      meaningSource: 'candidate',
      citedEvidenceIds: bot.evidenceIds(keys),
    });
    expect(r.ok).toBe(true);
    expect(paper().meaningSource).toBe('candidate');
    bot.reviewAndSubmit(pid);
    expect(bot.state.chapter.grant?.functionId).toBe('fire_spirit');
  });

  it('모르는 문구 → 해석 불가·원문을 전시 제목으로 보존 → 타일로 뜻을 확정해야 승인', () => {
    const bot = new Bot(5);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const keys = ['cage.form.latched_hollow', 'soot@inner'];
    const raw = '광부들은 이 쇠살 물건을 신성하게 여겼다';
    const r0 = parseSentence(raw, MINE);
    expect(r0.unknown).toBe(true);
    expect(r0.candidates).toEqual([]);
    const pid = bot.draft({ rawText: raw, keys });
    const paper = () => bot.state.chapter.papers.find((p) => p.id === pid)!;
    expect(paper().title).toBe(raw);
    expect(paper().meaning).toBeNull();
    bot.review(pid);
    expect(paper().status).toBe('ritual');
    bot.draft({ paperId: pid, rawText: raw, title: raw, meaning: { artifact: 'cage', action: 'hide', target: 'darkness', trigger: 'on_night' }, keys });
    bot.reviewAndSubmit(pid);
    expect(bot.state.chapter.grant?.functionId).toBe('dark_contain');
    expect(paper().title).toBe(raw);
  });

  it('의문문(…었을까?)은 가설 문장으로 보고 후보를 낸다 — 단정형과 같은 기능', () => {
    expect(fns('광부들은 이 새장에 어둠을 잡아두었을까?')).toEqual(['dark_contain']);
    expect(fns('광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔을까?')).toEqual(['fire_spirit']);
  });
});
