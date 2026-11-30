/**
 * 8개 경로(DESIGN §14) 대본 — 실제 서버 + WebSocket. 봇은 각 좌석이 받은 view.actions 에서만 고른다.
 * 비밀 값은 서버 상태를 들여다보지 않고 **과거 뷰에 드러난 값(revealed)** 으로만 판단한다.
 * wrong: 잘못된 지역에 기능을 씀 → 관문 막힘 확인 → resetTrial → 회복.
 */
import { expect } from 'vitest';
import type { Meaning, RevealView } from '@cage/game';
import type { Duo } from './wsDuo.ts';

export type MineRoute = 'A' | 'B';
export type BelfryRoute = 'C' | 'D';
export type GardenRoute = 'E' | 'F';
export type Route = [MineRoute, BelfryRoute, GardenRoute];

export const MINE_SENTENCE = {
  A: '광부들은 이 새장에 어둠을 잡아두었다',
  B: '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다',
} as const;

export const MINE_MEANING: Record<MineRoute, Meaning> = {
  A: { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' },
  B: { artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' },
};
export const MINE_FUNCTION = { A: 'dark_contain', B: 'fire_spirit' } as const;

export const BELFRY_MEANING: Record<BelfryRoute, Meaning> = {
  C: { artifact: 'plate', action: 'resonate', target: 'sound', trigger: 'on_strike' },
  D: { artifact: 'plate', action: 'reflect', target: 'light', trigger: 'on_sunlight' },
};
export const BELFRY_FUNCTION = { C: 'resonate', D: 'reflect' } as const;

export const GARDEN_MEANING: Record<GardenRoute, Meaning> = {
  E: { artifact: 'bowl', action: 'carry', target: 'water', trigger: 'on_lift' },
  F: { artifact: 'bowl', action: 'filter', target: 'muddy_water', trigger: 'on_pour' },
};
export const GARDEN_FUNCTION = { E: 'water_carry', F: 'water_filter' } as const;

/** 1장 표식 기호 → 2장 탄 자국 화살이 가리킬 벽돌 면 (공유 규칙표 BURN_ARROW_FACE 와 같은 뜻) */
export const MARK_SYMBOL_TO_FACE: Record<string, 'east' | 'north' | 'west'> = { '▲': 'east', '●': 'north', '■': 'west' };
const FACE_WORD: Record<string, 'east' | 'north' | 'west'> = { 동쪽: 'east', 북쪽: 'north', 서쪽: 'west' };
/** 드러난 걸쇠 기호 → 레버 번호 */
const LATCH_SYMBOL_TO_CHOICE: Record<string, string> = { Ⅰ: '1', Ⅱ: '2', Ⅲ: '3' };

/** 경로 진행 중 관측한 값(검수 기록·단언용) */
export interface RouteLog {
  route: string;
  mark?: RevealView;
  latch?: RevealView;
  pattern?: RevealView;
  platform?: string;
  lever?: string;
  post?: string;
  burnFace?: string;
  releaseNode?: string;
  releaseLighting?: string;
  blackBandLabel?: string;
  carriedPlateTrace?: string;
  wrongGateMessages: string[];
  /** 되감기 전에 잘못 쓴 기능이 남긴 시험 사건 문장 — 관문 고착 기록에 남으면 안 된다 */
  wasteTexts: string[];
  resets: number;
  /** 미래 소켓 원문 수: 장이 바뀌는 시점(누출 검사 구간 나누기) */
  futureRawAt: Record<string, number>;
  pastRawAt: Record<string, number>;
  ops: string[];
}

export function newLog(route: string): RouteLog {
  return { route, wrongGateMessages: [], wasteTexts: [], resets: 0, futureRawAt: {}, pastRawAt: {}, ops: [] };
}

function markRaw(d: Duo, log: RouteLog, at: string) {
  log.futureRawAt[at] = d.rawCount('future');
  log.pastRawAt[at] = d.rawCount('past');
}

/** 관문 선택지 가운데 활성인 것이 정확히 기대한 하나인지 확인하고 누른다 */
async function pressGateChoice(d: Duo, choice: string | undefined): Promise<void> {
  const gates = d.findAll('past', 'pressGate');
  const ok = gates.filter((a) => a.enabled);
  expect(ok.length, `활성 관문: ${gates.map((g) => `${JSON.stringify(g.payload)}:${g.reason ?? 'ok'}`).join(', ')}`).toBe(1);
  expect(ok[0]!.payload.choice).toBe(choice);
  await d.act('past', 'pressGate', choice === undefined ? {} : { choice });
}

/** 잘못 쓴 뒤 관문이 막혔는지: 보이는 모든 관문 선택지를 실제로 눌러 본다 */
async function expectAllGatesLocked(d: Duo, log: RouteLog): Promise<void> {
  const gates = d.findAll('past', 'pressGate');
  expect(gates.length).toBeGreaterThan(0);
  for (const g of gates) {
    expect(g.enabled, `막혀야 할 관문이 열려 있다: ${JSON.stringify(g.payload)}`).toBe(false);
    const msg = await d.expectReject('past', 'pressGate', structuredClone(g.payload), 'gate_locked');
    log.wrongGateMessages.push(msg);
  }
}

/** 잘못된 곳에 기능을 쓰고, 그 사용이 남긴 시험 사건 문장을 기록한다 */
async function wasteFn(d: Duo, log: RouteLog, op: string, target?: string): Promise<void> {
  const before = d.pv().trial.events.length;
  await d.useFn(op, target);
  const evs = d.pv().trial.events;
  expect(evs.length, `${op} 사용은 시험 사건으로 남는다`).toBeGreaterThan(before);
  log.wasteTexts.push(...evs.slice(before));
}

async function resetTrial(d: Duo, log: RouteLog): Promise<void> {
  const resetsBefore = d.pv().trial.resets;
  await d.act('past', 'resetTrial');
  log.resets += 1;
  expect(d.pv().trial.resets).toBe(resetsBefore + 1);
  expect(d.fv().pastStatus.trialResets).toBe(resetsBefore + 1);
  expect(d.pv().revealed).toEqual([]);
}

// ─────────────────────────────────────────────────────────────
// 1장 · 갱도
// ─────────────────────────────────────────────────────────────

/** 1장: 안쪽 그을음 → 받침대 → 조사 → 기준 문장 정확히 입력(자동 채택) → 심사·제출 (시험 시작까지) */
export async function mineToTrial(d: Duo, route: MineRoute, opts: { title?: string } = {}): Promise<string> {
  expect(d.chapter()).toBe('mine');
  expect(d.phase()).toBe('explore');
  // 미래: 아직 출토 전 — 조사·논문 불가
  expect(d.findAll('future', 'investigate')).toEqual([]);
  expect(d.find('future', 'draftPaper')?.enabled).toBe(false);

  await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  await d.walkTo(route === 'A' ? 'crossroads' : 'furnace');
  await d.act('past', 'placeOnStand');
  expect(d.phase('future')).toBe('excavate');
  const cage = d.fv().museum.find((m) => m.id === 'cage')!;
  expect(cage.excavated).toBe(true);
  expect(cage.name).toBe('이름 모를 쇠살 물건'); // 기능 확정 전 이름

  await d.investigateAll('cage');
  const keys = ['cage.form.latched_hollow', 'soot@inner', route === 'A' ? 'ctx.mine.crossroads' : 'ctx.mine.furnace'];
  const pid = await d.draft({ rawText: MINE_SENTENCE[route], keys, title: opts.title ?? '' });
  const paper = d.paper(pid);
  expect(paper.meaningSource).toBe('auto');
  expect(paper.meaning).toEqual(MINE_MEANING[route]);
  expect(paper.parse.candidates[0]?.functionId).toBe(MINE_FUNCTION[route]);
  expect(d.phase()).toBe('review');
  const submitted = await d.reviewAndSubmit(pid);
  expect(submitted.review?.functionId).toBe(MINE_FUNCTION[route]);
  expect(submitted.review?.orthodox).toBe(true);
  expect(d.pv().grant?.functionId).toBe(MINE_FUNCTION[route]);
  expect(d.pv().reviewSignal.state).toBe('approved');
  return pid;
}

/** 과거 뷰: 드러난 표식 기호와 같은 기호의 발판 칸 */
function platformForRevealedMark(d: Duo): string {
  const rev = d.revealed('mark');
  expect(rev, '표식이 드러나야 한다').toBeTruthy();
  const node = d.pv().map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === rev!.symbol));
  expect(node, `기호 ${rev!.symbol} 발판`).toBeTruthy();
  return node!.id;
}

export async function playMine(
  d: Duo,
  route: MineRoute,
  log: RouteLog,
  opts: { wrong?: boolean; title?: string; onMineTrial?: (d: Duo) => void | Promise<void> } = {},
) {
  markRaw(d, log, 'mine');
  await mineToTrial(d, route, opts);
  if (opts.onMineTrial) await opts.onMineTrial(d);
  if (route === 'A') {
    if (opts.wrong) {
      // 엉뚱한 곳: 아무것도 가리지 않은 통로의 어둠을 담는다 → 새장이 차서 갈림길을 못 담는다
      await wasteFn(d, log, 'capture', 'tunnel');
      log.ops.push('capture@tunnel(낭비)');
      expect(d.contents('darkness')).toBe(1);
      expect(d.node('tunnel').darkness).toBe(0);
      expect(d.disabledReason('past', 'useFunction', { op: 'capture', target: 'crossroads' })).toContain('가득');
      await d.expectReject('past', 'useFunction', { op: 'capture', target: 'crossroads' }, 'vessel_full');
      await d.walkTo('plat_tri');
      await expectAllGatesLocked(d, log);
      await resetTrial(d, log);
      expect(d.pv().map.position).toBe('crossroads');
      expect(d.contents('darkness')).toBe(0);
      expect(d.node('tunnel').darkness).toBe(1);
      expect(d.node('crossroads').darkness).toBe(1);
      expect(d.pv().hand.find((h) => h.id === 'cage')!.traces.some((t) => t.key === 'dark_residue@inner')).toBe(false);
    }
    await d.useFn('capture', 'crossroads');
    log.ops.push('capture@crossroads');
    expect(d.contents('darkness')).toBe(1);
    expect(d.node('crossroads').darkness).toBe(0);
  } else {
    if (opts.wrong) {
      // 엉뚱한 곳 두 번: 화로 옆에서, 입구에서 빛새를 놓친다 → 불씨가 바닥난다
      await d.useFn('takeEmber');
      await wasteFn(d, log, 'releaseBird');
      await d.useFn('takeEmber');
      await d.walkTo('entrance');
      await wasteFn(d, log, 'releaseBird');
      log.ops.push('takeEmber·releaseBird@furnace(낭비)', 'takeEmber·releaseBird@entrance(낭비)');
      await d.walkTo('furnace');
      expect(d.resource('embers')).toBe(0);
      await d.expectReject('past', 'useFunction', { op: 'takeEmber' }, 'no_resource');
      expect(d.revealed('mark')).toBeUndefined();
      await d.walkTo('plat_cir');
      await expectAllGatesLocked(d, log);
      await resetTrial(d, log);
      expect(d.resource('embers')).toBe(2);
      expect(d.pv().map.position).toBe('furnace');
      expect(d.contents('ember')).toBe(0);
    }
    await d.useFn('takeEmber');
    expect(d.resource('embers')).toBe(1);
    expect(d.contents('ember')).toBe(1);
    await d.walkTo('crossroads');
    await d.useFn('releaseBird');
    log.ops.push('takeEmber@furnace', 'releaseBird@crossroads');
    expect(d.contents('ember')).toBe(0);
  }
  log.mark = d.revealed('mark');
  expect(log.mark).toBeTruthy();
  log.platform = platformForRevealedMark(d);
  await d.walkTo(log.platform);
  markRaw(d, log, 'mineGate');
  await pressGateChoice(d, undefined);
  expect(['gate', 'ended']).toContain(d.phase());
  expect(d.pv().layers.length).toBe(1);
  expect(d.fv().layers.length).toBe(1);
  expect(d.fv().layers[0]!.functionId).toBe(MINE_FUNCTION[route]);
}

// ─────────────────────────────────────────────────────────────
// 2장 · 종루
// ─────────────────────────────────────────────────────────────

/** 빛새 경로 빚: 미래가 벽돌 윗면의 탄 자국을 읽고, 화살이 가리키는 면을 실제로 조사한다 */
async function readBurnMark(d: Duo, log: RouteLog, expectFace?: string): Promise<void> {
  const brick = d.fv().museum.find((m) => m.id === 'brick');
  expect(brick?.excavated, '빛새 경로: 2장 시작부터 탄 자국 벽돌이 전시실에 있다').toBe(true);
  expect(d.fv().debts.find((x) => x.kind === 'burn_mark')?.status).toBe('open');
  await d.investigate('brick', 'top');
  const arrow = d.fv().evidence.find((e) => e.artifactId === 'brick' && e.key === 'burn_arrow@top');
  expect(arrow, '윗면 탄 자국').toBeTruthy();
  const m = /(동쪽|북쪽|서쪽) 면/.exec(arrow!.label);
  expect(m, arrow!.label).toBeTruthy();
  const face = FACE_WORD[m![1]!]!;
  if (expectFace) expect(face, '탄 자국 화살은 1장에서 실제로 드러난 표식을 가리킨다').toBe(expectFace);
  // 다른 면을 먼저 조사 → 빚은 그대로
  const wrong = (['east', 'north', 'west'] as const).find((f) => f !== face)!;
  await d.investigate('brick', wrong);
  expect(d.fv().debts.find((x) => x.kind === 'burn_mark')?.status).toBe('open');
  expect(d.fv().feed.at(-1)?.text ?? '').toContain('특이 사항 없음');
  // 가리킨 면 조사 → 회수
  await d.investigate('brick', face);
  expect(d.fv().debts.find((x) => x.kind === 'burn_mark')?.status).toBe('resolved');
  expect(d.pv().debts.find((x) => x.kind === 'burn_mark')?.status).toBe('resolved');
  const flight = d.fv().evidence.find((e) => e.artifactId === 'brick' && e.key === 'ctx.brick.flight');
  expect(flight?.label ?? '').toContain('빛새');
  log.burnFace = face;
}

async function releaseDarkness(d: Duo, log: RouteLog, at: string): Promise<void> {
  await d.walkTo(at);
  const node = d.node(at);
  const cage = () => d.pv().hand.find((h) => h.id === 'cage')!;
  expect(cage().contents.find((c) => c.kind === 'darkness')?.amount).toBe(1);
  await d.act('past', 'resolveDebt', { op: 'releaseDarkness' });
  expect(cage().contents.find((c) => c.kind === 'darkness')).toBeUndefined();
  const debt = d.pv().debts.find((x) => x.kind === 'release_darkness')!;
  expect(debt.status).toBe('resolved');
  expect(debt.resolutionText ?? '').toContain(node.name);
  log.releaseNode = at;
  log.releaseLighting = node.lighting;
}

export async function belfryToTrial(
  d: Duo,
  route: BelfryRoute,
  log: RouteLog,
  opts: { releaseAt?: string; releaseInTrial?: boolean; burnReadLate?: boolean } = {},
): Promise<string> {
  expect(d.chapter()).toBe('belfry');
  expect(d.phase()).toBe('explore');
  const pv = d.pv();
  const darkOpen = pv.debts.some((x) => x.kind === 'release_darkness' && x.status === 'open');
  const burn = pv.debts.some((x) => x.kind === 'burn_mark');
  // 이월 새장(읽기 전용 증거)이 전시실에 바로 보인다
  const carried = d.fv().museum.find((m) => m.id === 'cage');
  expect(carried?.carriedFrom).toBe('mine');
  expect(carried?.fixedFunction?.functionId).toBeDefined();

  if (burn && !opts.burnReadLate) await readBurnMark(d, log, log.mark ? MARK_SYMBOL_TO_FACE[log.mark.symbol] : undefined);
  if (darkOpen && !opts.releaseInTrial) await releaseDarkness(d, log, opts.releaseAt ?? 'yard');

  if (route === 'C') {
    await d.walkTo('bellroom');
    await d.act('past', 'makeTrace', { actionId: 'hangAndStrike' });
  } else {
    await d.act('past', 'makeTrace', { actionId: 'polishInner' });
    await d.walkTo('window');
  }
  await d.act('past', 'placeOnStand');
  await d.investigateAll('plate');
  if (log.releaseNode && !opts.releaseInTrial) {
    // 이전 결과의 실제 참조: 방출한 칸이 청동판 출토 맥락에 남는다
    const band = d.fv().evidence.find((e) => e.key === 'ctx.belfry.black_band');
    expect(band, '검은 띠 맥락').toBeTruthy();
    expect(band!.label).toContain(d.node(log.releaseNode).name);
    log.blackBandLabel = band!.label;
  }

  const keys =
    route === 'C'
      ? ['plate.form.loop', 'rim_strike@rim', 'ctx.belfry.frame']
      : ['plate.form.flat', 'polish@inner', 'ctx.belfry.window'];
  const pid = await d.draft({ meaning: BELFRY_MEANING[route], keys, title: route === 'C' ? '울리는 판' : '해를 자르는 판' });
  await d.reviewAndSubmit(pid);
  expect(d.pv().grant?.functionId).toBe(BELFRY_FUNCTION[route]);
  return pid;
}

export async function playBelfry(
  d: Duo,
  route: BelfryRoute,
  log: RouteLog,
  opts: { wrong?: boolean; releaseAt?: string; releaseInTrial?: boolean; releaseFirstAt?: string; burnReadLate?: boolean } = {},
): Promise<void> {
  markRaw(d, log, 'belfry');
  const dark = d.pv().debts.some((x) => x.kind === 'release_darkness');
  const releaseAt = opts.releaseAt ?? 'yard';
  await belfryToTrial(d, route, log, opts);
  const g = () => d.pv().grant!;
  const plateTraces = () => d.pv().hand.find((h) => h.id === 'plate')!.traces.map((t) => t.key);

  if (dark && opts.releaseInTrial && opts.releaseFirstAt) {
    // 시험 중 방출 → 되감기: 빚이 다시 열리고 새장에 어둠이 돌아온다(빚은 관문 통과 때 한 번만 확정)
    const start = d.pv().map.position;
    await releaseDarkness(d, log, opts.releaseFirstAt);
    await resetTrial(d, log);
    expect(d.pv().map.position).toBe(start);
    expect(d.pv().debts.find((x) => x.kind === 'release_darkness')?.status).toBe('open');
    expect(d.pv().hand.find((h) => h.id === 'cage')!.contents.find((c) => c.kind === 'darkness')?.amount).toBe(1);
    expect(d.node(opts.releaseFirstAt).darkness).toBe(0);
    log.releaseNode = undefined;
    log.releaseLighting = undefined;
  }

  if (route === 'C') {
    if (opts.wrong) {
      // 연결된 시설(종틀)이 없는 칸에서 울림 두 번 → 횟수 소진 → 관문 막힘 → 되감기
      await d.walkTo('stair');
      await wasteFn(d, log, 'resonate');
      await wasteFn(d, log, 'resonate');
      log.ops.push('resonate@stair×2(낭비)');
      expect(g().chargesLeft).toBe(0);
      await d.expectReject('past', 'useFunction', { op: 'resonate' }, 'no_charge');
      await d.walkTo('levers');
      await expectAllGatesLocked(d, log);
      await resetTrial(d, log);
      expect(g().chargesLeft).toBe(2);
      expect(d.pv().map.position).toBe('bellroom');
      expect(plateTraces()).not.toContain('vibration@rim');
    }
    await d.useFn('resonate');
    log.ops.push('resonate@bellroom');
    expect(plateTraces()).toContain('vibration@rim');
  } else {
    if (opts.wrong) {
      // 관측 틈이 아닌 칸으로 반사 두 번 → 횟수 소진 → 관문 막힘 → 되감기
      await wasteFn(d, log, 'reflect', 'stair');
      await wasteFn(d, log, 'reflect', 'stair');
      log.ops.push('reflect→stair×2(낭비)');
      await d.expectReject('past', 'useFunction', { op: 'reflect', target: 'slit' }, 'no_charge');
      await d.walkTo('levers');
      await expectAllGatesLocked(d, log);
      await resetTrial(d, log);
      expect(g().chargesLeft).toBe(2);
      expect(d.pv().map.position).toBe('window');
      expect(plateTraces()).not.toContain('light_mark@inner');
    }
    await d.useFn('reflect', 'slit');
    log.ops.push('reflect→slit');
    expect(plateTraces()).toContain('light_mark@inner');
  }
  log.latch = d.revealed('latch');
  expect(log.latch, '걸쇠 번호가 드러나야 한다').toBeTruthy();
  const lever = LATCH_SYMBOL_TO_CHOICE[log.latch!.symbol]!;
  expect(lever).toBeDefined();
  log.lever = lever;
  await d.walkTo('levers');
  if (opts.burnReadLate && d.pv().debts.some((x) => x.kind === 'burn_mark' && x.status === 'open')) {
    // 미래가 벽돌을 읽기 전에는 관문이 debt_open — 회수 행동(조사)은 시험 중에도 가능하다
    await d.expectReject('past', 'pressGate', { choice: lever }, 'debt_open');
    await readBurnMark(d, log, log.mark ? MARK_SYMBOL_TO_FACE[log.mark.symbol] : undefined);
    // 조사는 지식이라 되감기로 취소되지 않는다: 되감아도 빚은 회수된 채로 남고, 다시 쓰면 그대로 통과
    await resetTrial(d, log);
    expect(d.pv().debts.find((x) => x.kind === 'burn_mark')?.status).toBe('resolved');
    expect(d.fv().debts.find((x) => x.kind === 'burn_mark')?.status).toBe('resolved');
    if (route === 'C') await d.useFn('resonate');
    else await d.useFn('reflect', 'slit');
    expect(d.revealed('latch')?.symbol).toBe(log.latch!.symbol);
    await d.walkTo('levers');
  }
  if (dark && opts.releaseInTrial) {
    await d.expectReject('past', 'pressGate', { choice: lever }, 'debt_open');
    await releaseDarkness(d, log, releaseAt);
    // 시험 중 방출도 청동판 출토 맥락에 남는다 — 미래가 다시 조사해야 보인다
    await d.investigate('plate', 'site');
    const band = d.fv().evidence.find((e) => e.key === 'ctx.belfry.black_band' && e.present);
    expect(band, '검은 띠 맥락').toBeTruthy();
    expect(band!.label).toContain(d.node(releaseAt).name);
    log.blackBandLabel = band!.label;
    await d.walkTo('levers');
  }
  markRaw(d, log, 'belfryGate');
  await pressGateChoice(d, lever);
  expect(d.phase()).toBe('gate');
  expect(d.pv().layers.length).toBe(2);
}

// ─────────────────────────────────────────────────────────────
// 3장 · 정원
// ─────────────────────────────────────────────────────────────

export async function gardenToTrial(d: Duo, route: GardenRoute, log: RouteLog, belfry: BelfryRoute): Promise<string> {
  expect(d.chapter()).toBe('garden');
  // 이전 결과의 실제 참조: 2장 시험 흔적이 남은 청동판이 이 층의 증거로 올라온다
  const plate = d.fv().museum.find((m) => m.id === 'plate');
  expect(plate?.carriedFrom).toBe('belfry');
  expect(plate?.fixedFunction?.functionId).toBe(BELFRY_FUNCTION[belfry]);
  const carriedKey = belfry === 'C' ? 'vibration@rim' : 'light_mark@inner';
  await d.investigate('plate', belfry === 'C' ? 'rim' : 'inner');
  const carriedTrace = d.fv().evidence.find((e) => e.artifactId === 'plate' && e.key === carriedKey);
  expect(carriedTrace, `이월 청동판 흔적 ${carriedKey}`).toBeTruthy();
  log.carriedPlateTrace = `${carriedKey}: ${carriedTrace!.label}`;
  // 이월 유물로는 새 논문을 쓸 수 없다
  expect(d.find('future', 'draftPaper')?.payload.artifactId).toBe('bowl');

  if (route === 'E') {
    await d.walkTo('well');
    await d.act('past', 'makeTrace', { actionId: 'scoopWater' });
    await d.walkTo('pond');
  } else {
    await d.walkTo('channel');
    await d.act('past', 'makeTrace', { actionId: 'pourSilt' });
  }
  await d.act('past', 'placeOnStand');
  await d.investigateAll('bowl');
  const keys =
    route === 'E'
      ? ['bowl.form.handle', 'scale@inner', 'ctx.garden.pond']
      : ['bowl.form.perforated', 'silt@inner', 'ctx.garden.channel'];
  const pid = await d.draft({
    meaning: GARDEN_MEANING[route],
    keys,
    rawText: route === 'E' ? '광부들은 그릇으로 물을 날랐다' : '',
  });
  await d.reviewAndSubmit(pid);
  expect(d.pv().grant?.functionId).toBe(GARDEN_FUNCTION[route]);
  return pid;
}

function buoyLabel(d: Duo): string {
  return d.node('pond').features.find((f) => f.tag === 'buoy')?.label ?? '';
}

export async function playGarden(d: Duo, route: GardenRoute, log: RouteLog, belfry: BelfryRoute, opts: { wrong?: boolean } = {}) {
  markRaw(d, log, 'garden');
  await gardenToTrial(d, route, log, belfry);
  if (route === 'E') {
    if (opts.wrong) {
      // 물 낭비 세 번(우물 옆·수로·연못 한 번) → 우물물 바닥 → 관문 막힘 → 되감기
      await d.walkTo('well');
      await d.useFn('scoop');
      await wasteFn(d, log, 'pour');
      await d.useFn('scoop');
      await d.walkTo('channel');
      await wasteFn(d, log, 'pour');
      await d.walkTo('well');
      await d.useFn('scoop');
      await d.walkTo('pond');
      await d.useFn('pour');
      log.ops.push('pour@well·channel(낭비)', 'pour@pond 1회(부족)');
      expect(buoyLabel(d)).toContain('1/2');
      await d.walkTo('well');
      expect(d.resource('well_water')).toBe(0);
      await d.expectReject('past', 'useFunction', { op: 'scoop' }, 'no_resource');
      await d.walkTo('tower');
      await expectAllGatesLocked(d, log);
      await resetTrial(d, log);
      expect(d.resource('well_water')).toBe(3);
      expect(d.pv().map.position).toBe('pond');
      expect(buoyLabel(d)).toContain('0/2');
    }
    for (let i = 0; i < 2; i++) {
      await d.walkTo('well');
      await d.useFn('scoop');
      await d.walkTo('pond');
      await d.useFn('pour');
    }
    log.ops.push('scoop@well→pour@pond ×2');
    expect(buoyLabel(d)).toContain('선 부표');
  } else {
    if (opts.wrong) {
      // 거름판이 없는 칸 두 곳을 거름 → 횟수 소진 → 관문 막힘 → 되감기
      await wasteFn(d, log, 'filter', 'well');
      await wasteFn(d, log, 'filter', 'tower');
      log.ops.push('filter→well·tower(낭비)');
      await d.expectReject('past', 'useFunction', { op: 'filter', target: 'channel' }, 'no_charge');
      await d.walkTo('tower');
      await expectAllGatesLocked(d, log);
      await resetTrial(d, log);
      expect(d.pv().grant!.chargesLeft).toBe(2);
      expect(d.pv().map.position).toBe('channel');
    }
    await d.useFn('filter', 'channel');
    log.ops.push('filter→channel');
    expect(d.node('channel').features.find((f) => f.tag === 'filter_gate')?.label ?? '').toContain('흐르는 수로');
  }
  log.pattern = d.revealed('pattern');
  expect(log.pattern, '신호 문양이 드러나야 한다').toBeTruthy();
  await d.walkTo('tower');
  const posts = d.node('tower').features.filter((f) => f.tag.startsWith('signal_posts:'));
  expect(posts.length).toBe(3);
  const post = posts.find((f) => f.symbol === log.pattern!.symbol);
  expect(post, '드러난 문양과 같은 기둥').toBeTruthy();
  log.post = post!.tag.slice('signal_posts:'.length);
  markRaw(d, log, 'gardenGate');
  await pressGateChoice(d, log.post);
  expect(d.phase()).toBe('ended');
  expect(d.pv().common.ended).toBe(true);
  expect(d.fv().common.ended).toBe(true);
}

/** 처음부터 도록까지 */
export async function playAll(
  d: Duo,
  r: Route,
  opts: {
    wrong?: boolean;
    releaseAt?: string;
    releaseInTrial?: boolean;
    releaseFirstAt?: string;
    burnReadLate?: boolean;
    title?: string;
    onMineTrial?: (d: Duo) => void | Promise<void>;
  } = {},
): Promise<RouteLog> {
  const log = newLog(r.join(''));
  await playMine(d, r[0], log, opts);
  await d.act('future', 'advance');
  expect(d.chapter()).toBe('belfry');
  await playBelfry(d, r[1], log, opts);
  await d.act('past', 'advance');
  expect(d.chapter()).toBe('garden');
  await playGarden(d, r[2], log, r[1], opts);
  markRaw(d, log, 'ended');
  return log;
}

// ─────────────────────────────────────────────────────────────
// 정보 분리(누출) 검사 — 서버 상태를 보지 않고, 과거 뷰에 드러난 값을 기준으로 미래 원문을 뒤진다
// ─────────────────────────────────────────────────────────────

const RAW_VALUE: Record<string, string> = {
  '▲': 'tri',
  '●': 'cir',
  '■': 'sq',
  '★': 'star',
  '◆': 'diamond',
  '✚': 'cross',
};

/** 드러난 비밀 값에서 찾아볼 문자열들: 기호, 값 이름(두 글자 이상), JSON 원값 */
export function secretNeedles(rev: RevealView | undefined): string[] {
  if (!rev) return [];
  const out = [rev.symbol];
  if (Array.from(rev.valueLabel).length >= 2) out.push(rev.valueLabel);
  const rawv = RAW_VALUE[rev.symbol];
  if (rawv) out.push(`"${rawv}"`);
  return out;
}

/** 미래 원문에 있으면 안 되는 과거 전용 키(JSON 키 형태 — 같은 낱말이 값으로 쓰이는 경우와 구분) */
export const PAST_ONLY_KEYS = ['"secrets":', '"revealed":', '"position":', '"map":', '"resources":', '"vessel":', '"feedPast":', '"seed":'];
/** 과거 원문에 있으면 안 되는 미래 전용 키(도록 공개 전) */
export const FUTURE_ONLY_KEYS = [
  '"papers":',
  '"citedEvidenceIds":',
  '"citedEvidence":',
  '"usedEvidence":',
  '"nextActions":',
  '"investigated":',
  '"partSeenStamp":',
  '"exhibits":',
  '"evidence":',
  '"feedFuture":',
  '"knowledge":',
];

export function findLeaks(raw: string[], needles: string[]): { needle: string; index: number; excerpt: string }[] {
  const hits: { needle: string; index: number; excerpt: string }[] = [];
  raw.forEach((text, index) => {
    for (const n of needles) {
      const at = text.indexOf(n);
      if (at >= 0) hits.push({ needle: n, index, excerpt: text.slice(Math.max(0, at - 120), at + 80) });
    }
  });
  return hits;
}
