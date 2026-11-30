/**
 * 역할별 뷰 — 정보 분리(§12)·도록(§13)·행동 목록
 */
import { describe, expect, it } from 'vitest';
import {
  ARTIFACTS,
  CHAPTERS,
  FUNCTIONS,
  HINT_LIST,
  LATCH_LABELS,
  MARK_LABELS,
  PATTERN_LABELS,
  applyCommand,
  createInitialState,
  projectView,
  type FutureView,
  type GameCommand,
  type GameState,
  type PastView,
} from '../src/index.ts';
import { Bot, meta, seedWhere } from './helpers/bot.ts';
import { belfryToTrial, gardenToTrial, mineToTrial, playAll, playBelfry, playGarden, playMine } from './helpers/routes.ts';

const SECRET_SEED = seedWhere((s) => s.mark === 'tri' && s.latch === '2' && s.pattern === 'star');
const FUTURE_FORBIDDEN_KEYS = ['"position":', '"revealed":', '"resources":', '"vessel":', '"secrets":', '"feedPast":', '"world":'];

function expectNoKeys(json: string) {
  for (const k of FUTURE_FORBIDDEN_KEYS) expect(json, `미래 뷰에 ${k}`).not.toContain(k);
  // 비밀의 원시 값도 문자열 값으로 실려 가지 않는다
  for (const v of ['"tri"', '"star"', '"cir"', '"sq"', '"diamond"', '"cross"']) expect(json, `미래 뷰에 ${v}`).not.toContain(v);
}

describe('정보 분리 — FutureView', () => {
  it('1장: 드러난 표식(▲ 세모)·과거 위치 칸 이름이 미래 뷰에 없다', () => {
    const bot = new Bot(SECRET_SEED);
    expect(bot.state.secrets.mark).toBe('tri');
    mineToTrial(bot, 'A');
    bot.useFn('capture', 'crossroads');
    expect(bot.past().revealed[0]).toMatchObject({ kind: 'mark', valueLabel: '세모', symbol: '▲' });
    bot.walkTo('tunnel');
    let json = JSON.stringify(bot.future());
    expect(json).not.toContain('▲');
    expect(json).not.toContain('세모');
    expect(json).not.toContain('좁은 통로');
    expectNoKeys(json);
    bot.walkTo('entrance');
    json = JSON.stringify(bot.future());
    expect(json).not.toContain('갱도 입구');
    // 관문 뒤(지층 기록 공개)에도 표식 값은 미래에게 가지 않는다
    bot.walkTo('plat_tri');
    bot.act('past', 'pressGate', {});
    json = JSON.stringify(bot.future());
    expect(json).not.toContain('▲');
    expect(json).not.toContain('세모');
    expect(json).not.toContain('"embers"');
    expectNoKeys(json);
    // 과거에게는 보인다
    expect(JSON.stringify(bot.past())).toContain('▲');
  });

  it('2장: 걸쇠 Ⅱ·둘째 걸쇠, 3장: 문양 ★·별 이 미래 뷰에 없다', () => {
    const bot = new Bot(SECRET_SEED);
    playMine(bot, 'A');
    bot.act('past', 'advance');
    bot.walkTo('stair');
    bot.walkTo('yard');
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' });
    belfryToTrial(bot, 'C');
    bot.useFn('resonate');
    expect(bot.past().revealed.find((r) => r.kind === 'latch')!.symbol).toBe('Ⅱ');
    bot.walkTo('stair');
    let json = JSON.stringify(bot.future());
    for (const s of [LATCH_LABELS['2'].symbol, LATCH_LABELS['2'].label, '나선 계단']) expect(json).not.toContain(s);
    expectNoKeys(json);
    bot.walkTo('levers');
    bot.act('past', 'pressGate', { choice: '2' });
    json = JSON.stringify(bot.future());
    for (const s of [LATCH_LABELS['2'].symbol, LATCH_LABELS['2'].label]) expect(json).not.toContain(s);
    bot.act('future', 'advance');

    gardenToTrial(bot, 'F');
    bot.useFn('filter', 'channel');
    expect(bot.past().revealed.find((r) => r.kind === 'pattern')!.symbol).toBe('★');
    bot.walkTo('well');
    bot.walkTo('gate_in');
    bot.walkTo('bed');
    json = JSON.stringify(bot.future());
    for (const s of [PATTERN_LABELS.star.symbol, PATTERN_LABELS.star.label, '마른 화단', '정원 문', '◆', '✚']) expect(json).not.toContain(s);
    expectNoKeys(json);
    // 과거는 신호대 기둥 문양을 모두 본다
    const tower = bot.past().map.nodes.find((n) => n.id === 'tower')!;
    expect(tower.features.filter((f) => f.tag.startsWith('signal_posts:')).map((f) => f.symbol).sort()).toEqual(['★', '◆', '✚'].sort());
  });

  it('미래 뷰: 미조사 증거 없음, 조사 후 changed, 되감기로 사라진 증거는 present:false', () => {
    const bot = new Bot(61);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    let fv = bot.future();
    expect(fv.evidence).toEqual([]);
    const cage = () => bot.future().museum.find((m) => m.id === 'cage')!;
    expect(cage().name).toBe('이름 모를 쇠살 물건');
    expect(cage().excavated).toBe(true);
    bot.act('future', 'investigate', { artifactId: 'cage', partId: 'inner' });
    fv = bot.future();
    expect(fv.evidence.map((e) => e.key)).toEqual(['soot@inner']);
    expect(fv.evidence[0]!.present).toBe(true);
    const part = (id: string) => cage().faces.flatMap((f) => f.parts).find((p) => p.id === id)!;
    expect(part('inner')).toMatchObject({ investigated: true, changed: false });
    expect(part('latch')).toMatchObject({ investigated: false, changed: false });
    bot.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
    expect(part('inner').changed).toBe(true);
    // 바뀐 내용은 다시 조사해야 보인다
    expect(bot.future().evidence.some((e) => e.key === 'soot@outer')).toBe(false);
    bot.act('future', 'investigate', { artifactId: 'cage', partId: 'inner' });
    expect(part('inner').changed).toBe(false);

    // 시험 중 생긴 흔적을 조사 → 되감기 → present:false
    bot.investigateAll('cage');
    const pid = bot.draft({ rawText: '광부들은 이 새장에 어둠을 잡아두었다', keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'] });
    bot.reviewAndSubmit(pid);
    bot.useFn('capture', 'crossroads');
    bot.act('future', 'investigate', { artifactId: 'cage', partId: 'inner' });
    const residue = bot.future().evidence.find((e) => e.key === 'dark_residue@inner')!;
    expect(residue.present).toBe(true);
    bot.act('past', 'resetTrial');
    fv = bot.future();
    const gone = fv.evidence.find((e) => e.id === residue.id)!;
    expect(gone.present).toBe(false);
    expect(fv.pastStatus).toEqual({ label: '과거가 현장 시험 중 · 되감기 1회', trialActive: true, trialResets: 1 });
    expect(part('inner').changed).toBe(true);
  });

  it('미래 뷰 필드: 이름은 고착 후 공개, 논문 상태 라벨, 행동 목록', () => {
    const bot = new Bot(62);
    mineToTrial(bot, 'B');
    let fv: FutureView = bot.future();
    expect(fv.museum[0]!.name).toBe('이름 모를 쇠살 물건');
    expect(fv.papers[0]).toMatchObject({ status: 'approved', reviewStale: false, canSubmit: false, statusLabel: '승인 — 과거가 현장 시험 중' });
    expect(fv.grant).toMatchObject({ functionId: 'fire_spirit', chargesLeft: 1, charges: 1 });
    expect(fv.tiles.artifacts.map((t) => t.value)).toEqual(['cage']);
    expect(fv.hintPalette).toHaveLength(11);
    const inv = fv.actions.filter((a) => a.type === 'investigate');
    expect(inv).toHaveLength(6); // 새장 6부위
    expect(fv.actions.some((a) => a.type === 'requestRevision' && a.enabled)).toBe(true);
    expect(fv.actions.filter((a) => a.type === 'draftPaper')).toHaveLength(1);
    expect(fv.actions.filter((a) => a.type === 'sendHint')).toHaveLength(11);
    bot.useFn('takeEmber');
    bot.walkTo('crossroads');
    bot.useFn('releaseBird');
    bot.walkTo(`plat_${bot.state.secrets.mark}`);
    bot.act('past', 'pressGate', {});
    fv = bot.future();
    expect(fv.museum[0]!.name).toBe('빗장 있는 속 빈 새장');
    expect(fv.museum[0]!.fixedFunction).toMatchObject({ functionId: 'fire_spirit', icon: '✦' });
    expect(fv.fixedFunctions).toHaveLength(1);
    expect(fv.layers[0]!.resourcesAfter).toEqual({});
    expect(fv.layers[0]!.events.every((e) => e.data === undefined)).toBe(true);
    expect(fv.layers[0]!.debts[0]!.data).toEqual({});
    expect(fv.exhibits.filter((x) => x.status === 'fixed')).toHaveLength(1);
    expect(fv.actions.map((a) => a.type)).toEqual(['advance']);
  });
});

describe('정보 분리 — PastView', () => {
  it('논문 원문·제목·인용·심사서가 과거 뷰에 없다 (도록 공개 전까지)', () => {
    const bot = new Bot(63);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    expect(bot.past().reviewSignal.state).toBe('pending');
    bot.investigateAll('cage');
    const TITLE = '갈림길의 밤을 담던 쇠살 그릇';
    const RAW = '광부들은 이 새장에 어둠을 잡아두었다';
    const pid = bot.draft({ rawText: RAW, title: TITLE, keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'] });
    bot.review(pid);
    const check = (pv: PastView) => {
      const json = JSON.stringify({ ...pv, catalog: null });
      expect(json).not.toContain(TITLE);
      expect(json).not.toContain(RAW);
      expect(json).not.toContain('citedEvidenceIds');
      expect(json).not.toContain('"review":');
      expect(json).not.toContain('usedEvidence');
      expect(json).not.toContain('investigated');
      expect(json).not.toContain('"exhibits":');
    };
    check(bot.past());
    bot.submit(pid);
    const pv = bot.past();
    check(pv);
    expect(pv.reviewSignal.state).toBe('approved');
    expect(pv.reviewSignal.label).toContain('어둠 담기');
    expect(pv.grant).toMatchObject({ functionId: 'dark_contain', icon: '◐' });

    // 행동 목록: 담기 × (현재 칸 + 인접 칸), 관문 1개(비활성 + 이유)
    const fn = pv.actions.filter((a) => a.type === 'useFunction');
    expect(fn.map((a) => a.payload.target).sort()).toEqual(['crossroads', 'plat_cir', 'plat_sq', 'plat_tri', 'tunnel'].sort());
    expect(fn.find((a) => a.payload.target === 'plat_tri')).toMatchObject({ enabled: false });
    expect(fn.find((a) => a.payload.target === 'crossroads')!.enabled).toBe(true);
    const gate = pv.actions.filter((a) => a.type === 'pressGate');
    expect(gate).toHaveLength(1);
    expect(gate[0]!.enabled).toBe(false);
    expect(gate[0]!.reason).toBeTruthy();
    expect(pv.actions.some((a) => a.type === 'resetTrial')).toBe(true);
    expect(pv.trial).toEqual({ active: true, resets: 0, events: [] });

    bot.useFn('capture', 'crossroads');
    bot.walkTo(`plat_${bot.state.secrets.mark}`);
    bot.act('past', 'pressGate', {});
    check(bot.past());
  });

  it('과거 지도 시설 라벨: 표식·발판·화로·레버·벽돌', () => {
    const seed = seedWhere((s) => s.mark === 'tri');
    const bot = new Bot(seed);
    const feat = (id: string) => bot.past().map.nodes.find((n) => n.id === id)!.features;
    expect(feat('crossroads')).toEqual([{ tag: 'mark', label: '바닥 표식 — 어둠에 묻혀 읽을 수 없다' }]);
    expect(feat('plat_tri')).toEqual([{ tag: 'platform:tri', label: '세모 발판 ▲', symbol: '▲' }]);
    expect(feat('furnace')[0]!.label).toBe('화로 — 남은 불씨 2');
    const pv = bot.past();
    expect(pv.resources).toEqual([{ id: 'embers', label: '화로 불씨', amount: 2, max: 2, icon: '✦' }]);
    expect(pv.map.position).toBe('entrance');
    expect(pv.map.nodes.find((n) => n.id === 'entrance')!.here).toBe(true);
    expect(pv.map.nodes.find((n) => n.id === 'tunnel')!.adjacent).toBe(true);
    expect(pv.map.edges).toHaveLength(6);
    expect(pv.reviewSignal.state).toBe('none');
    mineToTrial(bot, 'B');
    bot.useFn('takeEmber');
    expect(feat('furnace')[0]!.label).toBe('화로 — 남은 불씨 1');
    expect(bot.past().hand[0]!.contents).toEqual([{ kind: 'ember', label: '빛새(불씨)', amount: 1 }]);
    bot.walkTo('crossroads');
    bot.useFn('releaseBird');
    expect(feat('crossroads')).toEqual([{ tag: 'mark', label: '바닥 표식: ▲ 세모', symbol: '▲' }]);
    bot.walkTo('plat_tri');
    bot.act('past', 'pressGate', {});
    bot.act('past', 'advance');
    expect(feat('yard').some((f) => f.tag === 'burnt_brick' && f.label.includes('탄 자국 벽돌'))).toBe(true);
    expect(feat('levers')[0]!.label).toContain('레버');
    expect(bot.past().debts[0]).toMatchObject({ kind: 'burn_mark', status: 'open' });
  });
});

describe('도록 (§13)', () => {
  function catalogText(bot: Bot): string {
    return JSON.stringify(bot.past().catalog);
  }
  const NOON = '정오에 잠깐 밤이 왔다';

  it("'정오에 잠깐 밤이 왔다' 는 어둠 경로 + 햇빛 칸 방출에서만", () => {
    // 어둠 + 마당(sun)
    const sun = new Bot(71);
    playAll(sun, ['A', 'C', 'E'], { releaseAt: 'yard' });
    expect(catalogText(sun)).toContain(NOON);
    expect(sun.past().catalog!.entries[0]!.diary).toBe(`${NOON}.`);
    // 어둠 + 창턱(sun, 시험 중 방출)
    const win = new Bot(72);
    playAll(win, ['A', 'D', 'F'], { releaseAt: 'window', releaseInTrial: true });
    expect(win.past().catalog!.entries[0]!.diary).toBe(`${NOON}.`);
    // 어둠 + 종실(dim)
    const dim = new Bot(73);
    playAll(dim, ['A', 'C', 'F'], { releaseAt: 'bellroom' });
    expect(catalogText(dim)).not.toContain(NOON);
    expect(dim.past().catalog!.entries[0]!.diary).toBe('종실 구석이 한낮에도 밤 같았다.');
    // 빛새 경로
    const burn = new Bot(74);
    playAll(burn, ['B', 'D', 'E']);
    expect(catalogText(burn)).not.toContain(NOON);
    expect(burn.past().catalog!.entries[0]!.diary).toBe('종루 벽돌에 불새가 스친 탄 자국이 아직 따뜻했다.');
    // 끝나기 전 과거 뷰 어디에도 없다
    const mid = new Bot(75);
    playMine(mid, 'A');
    mid.act('past', 'advance');
    mid.act('past', 'resolveDebt', { op: 'releaseDarkness' });
    expect(JSON.stringify(mid.past())).not.toContain(NOON);
    expect(JSON.stringify(mid.future())).not.toContain(NOON);
  });

  it('도록 항목: 제목·문장·증거·시설·일화·경로·제의용 도구·끝맺음', () => {
    const bot = new Bot(76);
    // 1장에서 한 번 기각(제의용 도구)을 남긴 뒤 진행
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const bad = bot.draft({ rawText: '광부들은 새장으로 모든 문을 열었다', title: '만능 새장', keys: ['cage.form.latched_hollow'] });
    bot.review(bad);
    const pid = bot.draft({ rawText: '광부들은 이 새장에 어둠을 잡아두었다', title: '어둠 새장', keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'] });
    bot.reviewAndSubmit(pid);
    bot.useFn('capture', 'crossroads');
    bot.walkTo(`plat_${bot.state.secrets.mark}`);
    bot.act('past', 'pressGate', {});
    bot.act('future', 'advance');
    playBelfry(bot, 'D', { releaseAt: 'stair' });
    bot.act('future', 'advance');
    playGarden(bot, 'F');
    const cat = bot.future().catalog!;
    expect(cat.entries[0]).toMatchObject({
      chapterId: 'mine',
      artifactName: '빗장 있는 속 빈 새장',
      title: '어둠 새장',
      sentence: '광부들은 이 새장에 어둠을 잡아두었다',
      functionName: '어둠 담기',
      icon: '◐',
      orthodox: true,
      diary: '나선 계단 한 칸이 한낮에도 밤 같았다.',
    });
    expect(cat.entries[0]!.anecdote).toContain('갈림길');
    expect(cat.entries[0]!.evidence.map((e) => e.key)).toEqual(['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads']);
    expect(cat.entries[0]!.events.some((e) => e.includes('표식이 드러났다') && /[▲●■]/.test(e))).toBe(true);
    expect(cat.entries[1]!.title).toBe('해를 자르는 판');
    expect(cat.entries[1]!.events[0]).toContain('나선 계단');
    expect(cat.entries[2]!.title).toBe('무명 유물 3');
    expect(cat.entries[2]!.sentence.length).toBeGreaterThan(0);
    expect(cat.route.map((r) => r.artifactName)).toEqual(['빗장 있는 속 빈 새장', '고리 달린 청동판', '손잡이와 구멍 난 면이 있는 수로 그릇']);
    expect(cat.route[1]!.facilities).toEqual(expect.arrayContaining(['창턱 햇빛', '관측 틈', '걸쇠 레버']));
    expect(cat.rituals).toEqual([{ title: '만능 새장', text: '광부들은 새장으로 모든 문을 열었다', chapterId: 'mine' }]);
    expect(cat.closing).toBe('저녁 무렵 청동판 빛이 먼 망루에 닿았다. 학계에서는 이것을 새장으로 본다.');
    // 끝난 뒤에는 과거 뷰도 도록으로 제목을 본다
    expect(JSON.stringify(bot.past().catalog)).toContain('어둠 새장');
  });
});

describe('정보 분리 — 8개 경로 전 구간 훑기', () => {
  // 내용 데이터가 미래에게 원래 보여 주는 문장(받침대 맥락·기능 설명 등)에 들어 있는 칸 이름은 제외
  const corpus = JSON.stringify({
    FUNCTIONS,
    ARTIFACTS,
    HINT_LIST,
    tiles: Object.values(CHAPTERS).map((c) => c.tiles),
    intro: Object.values(CHAPTERS).map((c) => c.intro.future),
    stands: Object.values(CHAPTERS).flatMap((c) => c.nodes.map((n) => n.stand?.contextLabel ?? '')),
  });
  const SECRET_OF = { mine: 'mark', belfry: 'latch', garden: 'pattern' } as const;
  function secretStrings(st: GameState): string[] {
    const kind = SECRET_OF[st.chapter.id];
    const l =
      kind === 'mark' ? MARK_LABELS[st.secrets.mark] : kind === 'latch' ? LATCH_LABELS[st.secrets.latch] : PATTERN_LABELS[st.secrets.pattern];
    return [l.label, l.symbol];
  }

  const ROUTES = [
    ['A', 'C', 'E'],
    ['A', 'D', 'F'],
    ['B', 'C', 'F'],
    ['B', 'D', 'E'],
    ['A', 'C', 'F'],
    ['A', 'D', 'E'],
    ['B', 'C', 'E'],
    ['B', 'D', 'F'],
  ] as const;
  ROUTES.forEach((r, i) => {
    it(`${r.join('')}: 모든 중간 상태에서 미래 뷰에 과거 위치·이 장 비밀 값이 없고, 과거 뷰에 논문 문장이 없다`, () => {
      const seed = 900 + i * 13;
      const bot = new Bot(seed);
      playAll(bot, [...r], { wrong: true, releaseAt: i % 2 ? 'stair' : 'window' });
      let st = createInitialState({ seed, practice: false });
      let checked = 0;
      for (const { role, cmd } of bot.log) {
        const res = applyCommand(st, role, cmd as GameCommand);
        expect(res.ok).toBe(true);
        if (!res.ok) break;
        st = res.state;
        if (st.phase === 'ended') break;
        const fjson = JSON.stringify(projectView(st, 'future', meta('future')));
        const ch = CHAPTERS[st.chapter.id];
        const posName = ch.nodes.find((n) => n.id === st.chapter.world.position)!.name;
        const releaseNode = st.chapter.debts.find((d) => d.debt.kind === 'release_darkness')?.resolution?.node;
        const releaseName = ch.nodes.find((n) => n.id === releaseNode)?.name;
        if (!corpus.includes(posName) && posName !== releaseName) {
          expect(fjson, `미래 뷰에 과거 위치 '${posName}' (${cmd.type})`).not.toContain(posName);
          checked++;
        }
        for (const s of secretStrings(st)) expect(fjson, `미래 뷰에 비밀 '${s}' (${st.chapter.id} ${cmd.type})`).not.toContain(s);
        expect(fjson).not.toContain('"position":');
        expect(fjson).not.toContain('"vessel":');
        expect(fjson).not.toContain('"revealed":');
        const pjson = JSON.stringify(projectView(st, 'past', meta('past')));
        for (const p of [...st.chapter.papers, ...st.layers.map((l) => l.paper)]) {
          if (p.rawText) expect(pjson, '과거 뷰에 논문 원문').not.toContain(p.rawText);
          if (p.title) expect(pjson, '과거 뷰에 논문 제목').not.toContain(p.title);
        }
      }
      expect(checked).toBeGreaterThan(8);
    });
  });
});
