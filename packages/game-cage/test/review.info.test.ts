/**
 * [적대적 검토 · review-game] 정보 분리·결정론·행동 목록 전수 검사
 *
 * 8개 경로(+엉뚱한 곳 사용·되감기·방출 위치 변형·기각·힌트·가설 수정이 섞인 경로)의 **모든 중간 상태**에서
 *  1) 비간섭(non-interference): 과거 전용 상태(위치·칸 상태·자원·내용물·드러난 값·비밀·과거 피드·시험 사건·스냅숏·
 *     지층 기록의 비공개 data)를 바꿔도 미래 뷰가 한 글자도 바뀌지 않는다. 반대로 미래 전용 상태(논문 원문·제목·인용·
 *     파서 결과·심사서·조사 목록·미래 피드·전시 문구)를 바꿔도 과거 뷰가 바뀌지 않는다. (도록은 ended 공개라 제외)
 *  2) 문자열 스캔: 미래 뷰 JSON 에 비밀 기호·라벨·원시 값, 과거의 현재 칸 이름·ID, 과거 전용 피드 문장이 없다.
 *     과거 뷰 JSON 에 논문 원문·제목·인용·파서 후보·심사서·조사 목록·전시 문구·미래 전용 피드 문장이 없다.
 *     예외(DESIGN §15): 설계상 증거 문장 속 칸 이름, 2장 벽돌 맥락 속 1장(이미 고착된) 표식 이름.
 *  3) listActions: enabled=true 인 행동은 실제로 성공하고 enabled=false 는 실패한다(전수 대조).
 *  4) 결정론: 같은 시드·같은 명령열 → 같은 상태 JSON. 시드별 비밀 분포가 모든 조합을 낸다.
 */
import { describe, expect, it } from 'vitest';
import {
  CHAPTERS,
  applyCommand,
  createInitialState,
  listActions,
  projectView,
  type ApplyResult,
  type FutureView,
  type GameCommand,
  type GameState,
  type PastView,
  type Role,
} from '../src/index.ts';
import { Bot, meta, seedWhere } from './helpers/bot.ts';
import { mineToTrial, playAll, playMine, type BelfryRoute, type GardenRoute, type MineRoute } from './helpers/routes.ts';

// ─────────────────────────────────────────────────────────────
// 상태를 모두 기록하는 봇
// ─────────────────────────────────────────────────────────────

class RecBot extends Bot {
  states: GameState[] = [];
  constructor(seed: number, practice = false) {
    super(seed, practice);
    this.states.push(this.state);
  }
  override send(role: Role, type: string, payload: Record<string, unknown> = {}): ApplyResult {
    const r = super.send(role, type, payload);
    if (r.ok) this.states.push(this.state);
    return r;
  }
}

interface Scenario {
  name: string;
  run: () => RecBot;
}

const ROUTES: [MineRoute, BelfryRoute, GardenRoute][] = [];
for (const a of ['A', 'B'] as const) for (const b of ['C', 'D'] as const) for (const c of ['E', 'F'] as const) ROUTES.push([a, b, c]);

/** 시드 — 표식·걸쇠·문양 값이 경로마다 달라지도록 */
const SEEDS = [
  seedWhere((s) => s.mark === 'tri' && s.latch === '1' && s.pattern === 'star'),
  seedWhere((s) => s.mark === 'cir' && s.latch === '2' && s.pattern === 'diamond'),
  seedWhere((s) => s.mark === 'sq' && s.latch === '3' && s.pattern === 'cross'),
  seedWhere((s) => s.mark === 'cir' && s.latch === '3' && s.pattern === 'star'),
];

/** 기각·힌트·가설 수정·중복 인용·바깥 흔적이 섞인 1장 + 빛새 경로 벽돌 부분 조사 */
function messyRun(seed: number, mine: MineRoute): RecBot {
  const bot = new RecBot(seed);
  bot.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
  bot.walkTo(mine === 'A' ? 'crossroads' : 'furnace');
  bot.act('past', 'placeOnStand');
  bot.act('future', 'investigate', { artifactId: 'cage', partId: 'outer' });
  bot.act('future', 'investigate', { artifactId: 'cage', partId: 'latch' });
  bot.act('future', 'investigate', { artifactId: 'cage', partId: 'site' });
  const bad = bot.draft({ rawText: '광부들은 이 새장으로 순간이동했다', title: '비밀 제목 하나', keys: ['cage.form.latched_hollow', 'soot@outer'] });
  bot.review(bad);
  bot.act('future', 'sendHint', { hintId: 'rub' });
  bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  bot.act('future', 'investigate', { artifactId: 'cage', partId: 'inner' });
  const s = mine === 'A' ? '광부들은 이 새장에 어둠을 잡아두었다' : '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다';
  const ctx = mine === 'A' ? 'ctx.mine.crossroads' : 'ctx.mine.furnace';
  const pid = bot.draft({ rawText: s, title: '비밀 제목 둘', keys: ['cage.form.latched_hollow', 'soot@inner', ctx] });
  bot.reviewAndSubmit(pid);
  if (mine === 'A') {
    bot.useFn('capture', 'tunnel');
  } else {
    bot.useFn('takeEmber');
    bot.useFn('releaseBird');
  }
  bot.act('future', 'requestRevision');
  bot.act('future', 'investigate', { artifactId: 'cage', partId: 'inner' });
  bot.draft({ paperId: pid, rawText: s, title: '비밀 제목 둘', keys: ['cage.form.latched_hollow', 'soot@inner', ctx] });
  bot.reviewAndSubmit(pid);
  if (mine === 'A') {
    bot.useFn('capture', 'crossroads');
  } else {
    bot.useFn('takeEmber');
    bot.walkTo('crossroads');
    bot.useFn('releaseBird');
  }
  bot.act('future', 'sendHint', { hintId: 'look' });
  bot.walkTo(`plat_${bot.state.secrets.mark}`);
  bot.act('past', 'pressGate', {});
  bot.act('future', 'advance');
  // 2장 초반: 벽돌(빛새 경로) 윗면·엉뚱한 면 조사, 어둠 경로면 계단에서 방출
  if (mine === 'B') {
    bot.act('future', 'investigate', { artifactId: 'brick', partId: 'top' });
    const face = bot.state.chapter.debts[0]!.debt.data.face;
    const wrong = ['east', 'north', 'west'].find((f) => f !== face)!;
    bot.act('future', 'investigate', { artifactId: 'brick', partId: wrong });
    bot.act('future', 'investigate', { artifactId: 'brick', partId: String(face) });
  } else {
    bot.walkTo('stair');
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' });
  }
  bot.act('past', 'makeTrace', { actionId: 'polishInner' });
  bot.walkTo('window');
  bot.act('past', 'placeOnStand');
  return bot;
}

const SCENARIOS: Scenario[] = [];
ROUTES.forEach((r, i) => {
  const seed = SEEDS[i % SEEDS.length]!;
  SCENARIOS.push({
    name: `${r.join('')} 기본`,
    run: () => {
      const b = new RecBot(seed);
      playAll(b, r);
      return b;
    },
  });
  SCENARIOS.push({
    name: `${r.join('')} 엉뚱한 곳·되감기`,
    run: () => {
      const b = new RecBot(SEEDS[(i + 1) % SEEDS.length]!);
      playAll(b, r, { wrong: true });
      return b;
    },
  });
  if (r[0] === 'A') {
    SCENARIOS.push({
      name: `${r.join('')} 계단(어둑) 방출`,
      run: () => {
        const b = new RecBot(SEEDS[(i + 2) % SEEDS.length]!);
        playAll(b, r, { releaseAt: 'stair' });
        return b;
      },
    });
    SCENARIOS.push({
      name: `${r.join('')} 시험 중 창턱 방출`,
      run: () => {
        const b = new RecBot(SEEDS[(i + 3) % SEEDS.length]!);
        playAll(b, r, { releaseAt: 'window', releaseInTrial: true });
        return b;
      },
    });
  }
});
SCENARIOS.push({ name: '연습 A', run: () => { const b = new RecBot(SEEDS[0]!, true); playMine(b, 'A', { wrong: true }); return b; } });
SCENARIOS.push({ name: '연습 B', run: () => { const b = new RecBot(SEEDS[1]!, true); playMine(b, 'B', { wrong: true }); return b; } });
SCENARIOS.push({ name: '기각·힌트·가설 수정 A', run: () => messyRun(SEEDS[2]!, 'A') });
SCENARIOS.push({ name: '기각·힌트·가설 수정 B', run: () => messyRun(SEEDS[3]!, 'B') });

// ─────────────────────────────────────────────────────────────
// 교란(perturbation) — 한쪽의 비공개 상태만 바꾼다
// ─────────────────────────────────────────────────────────────

const MARKS = ['tri', 'cir', 'sq'] as const;
const LATCHES = ['1', '2', '3'] as const;
const PATTERNS = ['star', 'diamond', 'cross'] as const;

function rot<T>(list: readonly T[], v: T, k: number): T {
  const i = list.indexOf(v);
  return list[(i + k) % list.length]!;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function perturbWorld(w: any, chapterId: GameState['chapter']['id'], k: number, movePosition: boolean): void {
  const ids = CHAPTERS[chapterId].nodes.map((n) => n.id);
  if (movePosition) w.position = ids[(ids.indexOf(w.position) + k) % ids.length];
  for (const [id, ns] of Object.entries<any>(w.nodes)) {
    ns.darkness = (ns.darkness + k) % 3;
    ns.flags = { ...ns.flags, probe: `${id}-${k}`, buoyUp: !ns.flags.buoyUp, flowing: !ns.flags.flowing, water: k };
  }
  w.resources = Object.fromEntries(Object.entries<number>(w.resources).map(([key, v]) => [key, v + 7 * k]));
  w.resources.probe = k;
  w.vessel = { darkness: k % 2, ember: (k + 1) % 2, water: k % 2 };
  w.revealed = Object.keys(w.revealed).length ? {} : { mark: MARKS[k % 3], latch: LATCHES[k % 3], pattern: PATTERNS[k % 3] };
  w.facilitiesUsed = [...w.facilitiesUsed, `교란 시설 ${k}`];
}

/** 과거 전용 상태 교란(미래 뷰 비간섭 검사용) */
function perturbPastPrivate(state: GameState, k: number): GameState {
  const s: any = structuredClone(state);
  s.secrets = {
    mark: rot(MARKS, s.secrets.mark, k),
    latch: rot(LATCHES, s.secrets.latch, k),
    pattern: rot(PATTERNS, s.secrets.pattern, k),
    posts: { east: s.secrets.posts.north, west: s.secrets.posts.east, north: s.secrets.posts.west },
  };
  const ch = s.chapter;
  perturbWorld(ch.world, ch.id, k, true);
  for (const art of Object.values<any>(ch.artifacts)) art.state = { darkness: k, hung: k % 2 === 0, probe: `art-${k}` };
  ch.feedPast = ch.feedPast.map((f: any, i: number) => ({ ...f, text: `교란 과거 피드 ${k}-${i}` }));
  for (const d of ch.debts) {
    d.debt.data = { ...d.debt.data, amount: 5 + k, symbol: MARKS[k % 3], probe: k };
    if (d.resolution && d.debt.kind === 'release_darkness') d.resolution = { node: `교란칸${k}`, lighting: k % 2 ? 'sun' : 'dim' };
  }
  if (ch.trial) {
    ch.trial.events = ch.trial.events.map((e: any, i: number) => ({ ...e, text: `교란 시험 사건 ${k}-${i}`, data: { probe: k, node: 'x' } }));
    ch.trial.events.push({ tick: 1, kind: 'probe', text: `교란 추가 사건 ${k}`, data: { secret: 'mark', value: 'tri' } });
    perturbWorld(ch.trial.snapshot.world, ch.id, k + 1, true);
    for (const art of Object.values<any>(ch.trial.snapshot.artifacts)) art.state = { probe: k };
  }
  for (const l of s.layers) {
    l.events = l.events.map((e: any) => ({ ...e, data: { probe: k, secret: 'mark', value: MARKS[k % 3], node: '교란' } }));
    l.resourcesAfter = { embers: 9 + k, probe: k };
    l.debts = l.debts.map((d: any) => ({ ...d, data: { probe: k, symbol: MARKS[k % 3], face: 'west' } }));
    l.resolvedDebts = l.resolvedDebts.map((d: any) =>
      d.resolution && 'node' in d.resolution ? { ...d, resolution: { ...d.resolution, node: `교란칸${k}` } } : d,
    );
  }
  return s;
}

/** 미래 전용 상태 교란(과거 뷰 비간섭 검사용). 상태(status)·updatedTick·뜻·심사 판정은 그대로 둔다. */
function perturbFuturePrivate(state: GameState, k: number): GameState {
  const s: any = structuredClone(state);
  const ch = s.chapter;
  ch.papers.forEach((p: any, i: number) => {
    p.rawText = `교란 원문 ${k}-${i}`;
    p.title = `교란 제목 ${k}-${i}`;
    p.citedEvidenceIds = [...p.citedEvidenceIds].reverse().concat([`probe.${k}`]);
    p.parse = { ...p.parse, text: `교란 파서 ${k}`, candidates: [], notes: [`교란 노트 ${k}`] };
    if (p.meaning) p.meaningSource = p.meaningSource === 'tiles' ? 'candidate' : 'tiles';
    if (p.review) p.review = { ...p.review, usedEvidence: [], reasons: [`교란 사유 ${k}`], nextActions: [`교란 다음 ${k}`], missing: [] };
  });
  ch.knowledge = {
    investigated: Object.fromEntries(Object.keys(ch.knowledge.investigated).slice(k % 2).map((id: string) => [id, 999])),
    partSeenStamp: Object.fromEntries(Object.keys(ch.knowledge.partSeenStamp).map((id: string) => [id, 777 + k])),
  };
  ch.feedFuture = ch.feedFuture.map((f: any, i: number) => ({ ...f, text: `교란 미래 피드 ${k}-${i}` }));
  s.exhibits = s.exhibits.map((x: any, i: number) => ({ ...x, title: `교란 전시 제목 ${k}-${i}`, text: `교란 전시 문장 ${k}-${i}` }));
  for (const l of s.layers) {
    l.paper = { ...l.paper, rawText: `교란 지층 원문 ${k}`, title: `교란 지층 제목 ${k}`, citedEvidence: [] };
  }
  return s;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function fv(state: GameState): FutureView {
  return projectView(state, 'future', meta('future')) as FutureView;
}
function pv(state: GameState): PastView {
  return projectView(state, 'past', meta('past')) as PastView;
}
function noCatalog<T extends { catalog: unknown }>(v: T): string {
  return JSON.stringify({ ...v, catalog: null });
}

// ─────────────────────────────────────────────────────────────
// 문자열 스캔
// ─────────────────────────────────────────────────────────────

const SECRET_SYMBOLS = ['▲', '●', '■', 'Ⅰ', 'Ⅱ', 'Ⅲ', '★', '◆', '✚'];
const SECRET_LABELS = ['세모', '동그라미', '네모', '첫째 걸쇠', '둘째 걸쇠', '셋째 걸쇠', '마름모', '십자'];
const SECRET_RAW = ['"tri"', '"cir"', '"sq"', '"star"', '"diamond"', '"cross"'];
const STAR_WORD = /(^|[^가-힣])별([^가-힣]|$)/;

function strip(json: string, strings: string[]): string {
  let out = json;
  for (const s of strings) if (s) out = out.split(JSON.stringify(s).slice(1, -1)).join('');
  return out;
}

function futureScan(state: GameState, view: FutureView): string[] {
  const bad: string[] = [];
  const json = noCatalog(view);
  // 설계상 예외: 2장 벽돌 맥락 문장(1장 고착 표식 이름 포함)
  const brickLabels = [
    ...view.evidence.filter((e) => e.key === 'ctx.brick.flight').map((e) => e.label),
    ...view.layers.flatMap((l) => l.paper.citedEvidence.filter((e) => e.key === 'ctx.brick.flight').map((e) => e.label)),
  ];
  const j1 = strip(json, brickLabels);
  for (const s of SECRET_SYMBOLS) if (j1.includes(s)) bad.push(`비밀 기호 ${s}`);
  for (const s of SECRET_LABELS) if (j1.includes(s)) bad.push(`비밀 라벨 ${s}`);
  for (const s of SECRET_RAW) if (j1.includes(s)) bad.push(`비밀 원시값 ${s}`);
  if (STAR_WORD.test(j1)) bad.push('비밀 라벨 별');
  for (const k of ['"position":', '"revealed":', '"resources":', '"vessel":', '"secrets":', '"feedPast":', '"world":', '"snapshot":']) {
    if (json.includes(k)) bad.push(`미래 뷰 키 ${k}`);
  }
  // 과거의 현재 칸 — 설계상 증거 문장·미래 자신의 글·정적 기능 문구·고착 시설 이름을 걷어 낸 뒤
  const pos = state.chapter.world.position;
  const node = CHAPTERS[state.chapter.id].nodes.find((n) => n.id === pos)!;
  const designed = [
    ...view.evidence.map((e) => e.label),
    ...view.layers.flatMap((l) => [...l.paper.citedEvidence.map((e) => e.label), l.paper.rawText, l.paper.title, ...l.facilitiesUsed]),
    ...view.exhibits.flatMap((x) => [x.title, x.text]),
    ...view.papers.flatMap((p) => [p.rawText, p.title]),
  ];
  const rest = { ...view, catalog: null, evidence: [], papers: [], exhibits: [], grant: null, layers: [] };
  const j2 = strip(JSON.stringify(rest), designed);
  if (j2.includes(node.name)) bad.push(`현재 칸 이름 ${node.name}`);
  if (j2.includes(`"${node.id}"`)) bad.push(`현재 칸 ID ${node.id}`);
  // 과거 전용 피드 문장
  const futureTexts = new Set(state.chapter.feedFuture.map((f) => f.text));
  for (const f of state.chapter.feedPast) {
    if (futureTexts.has(f.text)) continue;
    if (json.includes(JSON.stringify(f.text).slice(1, -1))) bad.push(`과거 피드 문장: ${f.text}`);
  }
  return bad;
}

function pastScan(state: GameState, view: PastView): string[] {
  const bad: string[] = [];
  const json = noCatalog(view);
  for (const k of ['"citedEvidenceIds":', '"candidates":', '"gloss":', '"usedEvidence":', '"investigated":', '"partSeenStamp":', '"exhibits":', '"rawText":', '"review":', '"parse":', '"knowledge":', '"feedFuture":', '"nextActions":']) {
    if (json.includes(k)) bad.push(`과거 뷰 키 ${k}`);
  }
  const texts = [
    ...state.chapter.papers.flatMap((p) => [p.rawText, p.title, ...p.parse.candidates.map((c) => c.gloss)]),
    ...state.layers.flatMap((l) => [l.paper.rawText, l.paper.title]),
    ...state.exhibits.flatMap((x) => [x.title, x.text]),
  ].filter((t) => t && t.trim().length >= 3);
  for (const t of texts) if (json.includes(JSON.stringify(t).slice(1, -1))) bad.push(`미래 글: ${t}`);
  const pastTexts = new Set(state.chapter.feedPast.map((f) => f.text));
  for (const f of state.chapter.feedFuture) {
    if (pastTexts.has(f.text)) continue;
    if (json.includes(JSON.stringify(f.text).slice(1, -1))) bad.push(`미래 피드 문장: ${f.text}`);
  }
  return bad;
}

// ─────────────────────────────────────────────────────────────
// 시나리오 실행(한 번만) — 여러 검사가 같은 상태 목록을 쓴다
// ─────────────────────────────────────────────────────────────

const RUNS = new Map<string, RecBot>();
function runOf(sc: Scenario): RecBot {
  let b = RUNS.get(sc.name);
  if (!b) {
    b = sc.run();
    RUNS.set(sc.name, b);
  }
  return b;
}

function report(list: string[], max = 12): string {
  return list.slice(0, max).join('\n') + (list.length > max ? `\n… 외 ${list.length - max}건` : '');
}

describe('review · 정보 분리 전수 — 모든 경로의 모든 중간 상태', () => {
  it('시나리오 목록: 8경로 × (기본·엉뚱한 곳) + 어둠 경로 방출 변형 + 연습 + 기각·수정 경로', () => {
    expect(SCENARIOS.length).toBe(8 * 2 + 4 * 2 + 4);
  });

  for (const sc of SCENARIOS) {
    it(`${sc.name}: 미래 뷰는 과거 비공개 상태와 무관하고, 과거 뷰는 미래 비공개 상태와 무관하다`, () => {
      const bot = runOf(sc);
      expect(bot.states.length).toBeGreaterThan(15);
      const bad: string[] = [];
      bot.states.forEach((st, i) => {
        const f0 = fv(st);
        const p0 = pv(st);
        const f0s = noCatalog(f0);
        const p0s = noCatalog(p0);
        for (const k of [1, 2]) {
          if (noCatalog(fv(perturbPastPrivate(st, k))) !== f0s) bad.push(`#${i} ${st.chapter.id}/${st.phase}: 과거 비공개 교란(${k})에 미래 뷰가 변함`);
          if (noCatalog(pv(perturbFuturePrivate(st, k))) !== p0s) bad.push(`#${i} ${st.chapter.id}/${st.phase}: 미래 비공개 교란(${k})에 과거 뷰가 변함`);
        }
        for (const b of futureScan(st, f0)) bad.push(`#${i} ${st.chapter.id}/${st.phase} 미래 뷰: ${b}`);
        for (const b of pastScan(st, p0)) bad.push(`#${i} ${st.chapter.id}/${st.phase} 과거 뷰: ${b}`);
      });
      expect(bad, report(bad)).toEqual([]);
    });
  }

  it('교란이 실제로 뷰를 바꿀 수 있는 쪽(과거 뷰·미래 뷰)에는 효과가 있다 — 검사 자체의 민감도', () => {
    const bot = runOf(SCENARIOS[0]!);
    const mid = bot.states.find((s) => s.phase === 'trial')!;
    expect(noCatalog(pv(perturbPastPrivate(mid, 1)))).not.toBe(noCatalog(pv(mid)));
    const withPaper = bot.states.find((s) => s.chapter.papers.length > 0)!;
    expect(noCatalog(fv(perturbFuturePrivate(withPaper, 1)))).not.toBe(noCatalog(fv(withPaper)));
    // 문자열 스캐너도 심어 둔 누출을 잡는다
    const node = CHAPTERS[mid.chapter.id].nodes.find((n) => n.id === mid.chapter.world.position)!;
    const fBase = fv(mid);
    const planted = { ...fBase, feed: [...fBase.feed, { tick: 0, text: `${node.name} ▲ ${mid.chapter.feedPast[0]!.text}`, tone: 'info' as const }] };
    const found = futureScan(mid, planted).join(' | ');
    expect(found).toContain(`현재 칸 이름 ${node.name}`);
    expect(found).toContain('비밀 기호 ▲');
    expect(found).toContain('과거 피드 문장');
    const pBase = pv(withPaper);
    const raw = withPaper.chapter.papers[0]!.rawText;
    expect(pastScan(withPaper, { ...pBase, feed: [...pBase.feed, { tick: 0, text: raw, tone: 'info' }] }).join(' ')).toContain('미래 글');
  });
});

describe('review · listActions 전수 dry-run 대조', () => {
  for (const sc of SCENARIOS) {
    it(`${sc.name}: enabled=true 는 성공, enabled=false 는 실패`, () => {
      const bot = runOf(sc);
      const bad: string[] = [];
      bot.states.forEach((st, i) => {
        for (const role of ['past', 'future'] as const) {
          for (const a of listActions(st, role)) {
            const r = applyCommand(st, role, { type: a.type, payload: structuredClone(a.payload) } as GameCommand);
            if (r.ok !== a.enabled) {
              bad.push(`#${i} ${st.chapter.id}/${st.phase} ${role} ${a.type}${JSON.stringify(a.payload)} enabled=${a.enabled} 실제=${r.ok ? 'ok' : `${r.code} ${r.message}`}`);
            }
            if (!a.enabled && !a.reason) bad.push(`#${i} ${role} ${a.type}: 비활성인데 이유가 없다`);
          }
        }
      });
      expect(bad, report(bad)).toEqual([]);
    });
  }
});

describe('review · 결정론', () => {
  it('같은 시드·같은 명령열을 새 상태에 다시 적용하면 모든 중간 상태 JSON 이 같다', () => {
    for (const sc of SCENARIOS) {
      const bot = runOf(sc);
      let s = createInitialState({ seed: bot.seed, practice: bot.states[0]!.practice });
      expect(JSON.stringify(s)).toBe(JSON.stringify(bot.states[0]));
      bot.log.forEach((c, i) => {
        const r = applyCommand(s, c.role, c.cmd as GameCommand);
        expect(r.ok, `${sc.name} #${i} ${c.cmd.type}`).toBe(true);
        if (r.ok) s = r.state;
        expect(JSON.stringify(s)).toBe(JSON.stringify(bot.states[i + 1]));
      });
      // 뷰도 결정론
      const last = bot.states[bot.states.length - 1]!;
      expect(JSON.stringify(pv(last))).toBe(JSON.stringify(pv(structuredClone(last))));
      expect(JSON.stringify(fv(last))).toBe(JSON.stringify(fv(structuredClone(last))));
    }
  });

  it('applyCommand 는 입력 상태를 바꾸지 않는다(깊이 얼린 상태에서도 동작)', () => {
    const bot = runOf(SCENARIOS[1]!);
    for (const st of bot.states.slice(0, 40)) {
      const before = JSON.stringify(st);
      for (const role of ['past', 'future'] as const) for (const a of listActions(st, role)) applyCommand(st, role, a as unknown as GameCommand);
      expect(JSON.stringify(st)).toBe(before);
    }
  });

  it('시드별 비밀: 표식·걸쇠·문양·기둥 배치 3×3×3×6 = 162 조합이 모두 나온다', () => {
    const combos = new Set<string>();
    const answerDir = new Set<string>();
    for (let seed = 0; seed < 20000 && combos.size < 162; seed++) {
      const s = createInitialState({ seed, practice: false }).secrets;
      combos.add(`${s.mark}|${s.latch}|${s.pattern}|${s.posts.east}${s.posts.west}${s.posts.north}`);
      const dir = (['east', 'west', 'north'] as const).find((d) => s.posts[d] === s.pattern)!;
      answerDir.add(`${s.pattern}@${dir}`);
    }
    expect(combos.size).toBe(162);
    expect(answerDir.size).toBe(9);
  });

  it('시드 정규화: 같은 시드는 같은 비밀, 비정상 시드(NaN·음수·소수)도 예외 없이 결정론적', () => {
    for (const seed of [0, 1, 42, 2 ** 32 - 1, -1, 3.7, Number.NaN, Number.POSITIVE_INFINITY]) {
      const a = createInitialState({ seed, practice: false });
      const b = createInitialState({ seed, practice: false });
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(Number.isInteger(a.seed)).toBe(true);
    }
  });

  it('연습 모드 1장은 관문 뒤 바로 도록(ended)이고 그 뒤 어떤 명령도 상태를 바꾸지 않는다', () => {
    const bot = runOf(SCENARIOS.find((s) => s.name === '연습 A')!);
    const last = bot.states[bot.states.length - 1]!;
    expect(last.phase).toBe('ended');
    for (const role of ['past', 'future'] as const) expect(listActions(last, role)).toEqual([]);
    expect(pv(last).catalog).not.toBeNull();
  });

  it('미래 뷰의 1장 시작 직후와 과거가 여러 칸을 돌아다닌 뒤가 같다(행동 흔적 없이 이동만 하면 미래는 모른다)', () => {
    const bot = new Bot(SEEDS[0]!);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    mineToTrialFromPlaced(bot);
    const base = fv(bot.state);
    bot.walkTo('plat_sq');
    bot.walkTo('tunnel');
    const after = fv(bot.state);
    // tick·피드 tick 을 빼면 같아야 한다 — 미래 피드에 새 문장이 없어야 한다
    expect(after.feed).toEqual(base.feed);
    expect(after.museum).toEqual(base.museum);
    expect(after.pastStatus).toEqual(base.pastStatus);
  });
});

/** 받침대에 올린 뒤부터 시험 시작까지(어둠 경로) */
function mineToTrialFromPlaced(bot: Bot): void {
  bot.investigateAll('cage');
  const pid = bot.draft({ rawText: '광부들은 이 새장에 어둠을 잡아두었다', keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'] });
  bot.reviewAndSubmit(pid);
}

// mineToTrial 은 다른 파일과 같은 대본을 쓴다는 표시로 가져온다(타입 검사용)
void mineToTrial;

// ─────────────────────────────────────────────────────────────
// 무작위 분기 탐색 — 대본 상태에서 갈라져 나가 대본이 밟지 않는 상태(엉뚱한 순서·기각·잦은 되감기)를 만든다.
// 난수는 결정론(mulberry32 고정 시드) — 실패하면 같은 경로가 재현된다.
// ─────────────────────────────────────────────────────────────

import { mulberry32 } from '../src/engine/rng.ts';

const RAW_POOL = [
  '광부들은 이 새장에 어둠을 잡아두었다',
  '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다',
  '광부들은 이 새장에 어둠을 잡아두지 않았다',
  '이 새장은 만능 열쇠였다',
  '광부들은 청동판을 치면 소리를 울렸다',
  '광부들은 그릇으로 물을 날랐다',
  '광부들은 이것을 신성하게 여겼다',
  '',
];

function randomDraft(st: GameState, rnd: () => number): Record<string, unknown> | null {
  const tpl = listActions(st, 'future').find((a) => a.type === 'draftPaper');
  if (!tpl) return null;
  const view = fv(st);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const present = view.evidence.filter((e) => e.present).map((e) => e.id);
  const cited = present.filter(() => rnd() < 0.6);
  if (rnd() < 0.2 && cited.length) cited.push(cited[0]!); // 중복 인용
  const useTiles = rnd() < 0.5;
  const meaning = useTiles
    ? {
        artifact: pick(view.tiles.artifacts).value,
        action: pick(view.tiles.actions).value,
        target: pick(view.tiles.targets).value,
        trigger: pick(view.tiles.triggers).value,
      }
    : null;
  const payload: Record<string, unknown> = { ...tpl.payload, rawText: pick(RAW_POOL), title: rnd() < 0.3 ? '무작위 제목' : '', meaning, citedEvidenceIds: cited };
  if (meaning) payload.meaningSource = 'tiles';
  const editable = st.chapter.papers.filter((p) => p.status !== 'approved' && p.status !== 'fixed');
  if (editable.length && rnd() < 0.5) payload.paperId = pick(editable).id;
  return payload;
}

describe('review · 무작위 분기 탐색(결정론 난수) — 행동 목록 대조·정보 분리', () => {
  it('대본 상태 7개마다 20걸음 무작위 분기: 예외 없음, enabled 대조 일치, 비간섭 유지', () => {
    const rnd = mulberry32(20261130);
    const bad: string[] = [];
    let visited = 0;
    for (const sc of SCENARIOS) {
      const bot = runOf(sc);
      for (let i = 0; i < bot.states.length; i += 7) {
        let st = bot.states[i]!;
        for (let step = 0; step < 20; step++) {
          const role: Role = rnd() < 0.5 ? 'past' : 'future';
          const acts = listActions(st, role);
          for (const a of acts) {
            const r = applyCommand(st, role, { type: a.type, payload: structuredClone(a.payload) } as GameCommand);
            if (r.ok !== a.enabled) bad.push(`${sc.name}@${i}+${step} ${role} ${a.type}${JSON.stringify(a.payload)} enabled=${a.enabled} 실제=${r.ok ? 'ok' : r.code}`);
          }
          let cmd: { type: string; payload: Record<string, unknown> } | null = null;
          if (role === 'future' && rnd() < 0.35) {
            const p = randomDraft(st, rnd);
            if (p) cmd = { type: 'draftPaper', payload: p };
          }
          if (!cmd) {
            const enabled = acts.filter((a) => a.enabled && a.type !== 'advance');
            if (enabled.length === 0) continue;
            const a = enabled[Math.floor(rnd() * enabled.length)]!;
            cmd = { type: a.type, payload: a.payload };
          }
          const r = applyCommand(st, role, cmd as GameCommand);
          if (!r.ok) continue;
          st = r.state;
          visited++;
          const fObj = fv(st);
          const pObj = pv(st);
          if (noCatalog(fv(perturbPastPrivate(st, 1 + (step % 2)))) !== noCatalog(fObj)) bad.push(`${sc.name}@${i}+${step}: 미래 뷰가 과거 비공개 교란에 변함`);
          if (noCatalog(pv(perturbFuturePrivate(st, 1 + (step % 2)))) !== noCatalog(pObj)) bad.push(`${sc.name}@${i}+${step}: 과거 뷰가 미래 비공개 교란에 변함`);
          for (const b of futureScan(st, fObj)) bad.push(`${sc.name}@${i}+${step} 미래: ${b}`);
          for (const b of pastScan(st, pObj)) bad.push(`${sc.name}@${i}+${step} 과거: ${b}`);
        }
      }
    }
    expect(bad, report(bad)).toEqual([]);
    expect(visited).toBeGreaterThan(800);
  }, 120_000);
});
