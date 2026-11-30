/**
 * 8개 경로(DESIGN §14) 리플레이 대본 — 봇은 listActions 에 있는 행동만 고른다.
 * wrong: 엉뚱한 곳 사용 → 막힘 → resetTrial → 회복 을 함께 밟는다.
 */
import { expect } from 'vitest';
import type { Meaning } from '../../src/index.ts';
import { Bot } from './bot.ts';

export type MineRoute = 'A' | 'B';
export type BelfryRoute = 'C' | 'D';
export type GardenRoute = 'E' | 'F';

export const MINE_SENTENCE = {
  A: '광부들은 이 새장에 어둠을 잡아두었다',
  B: '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다',
} as const;

/** 과거 뷰: 드러난 값의 기호와 같은 기호를 가진 발판 칸 */
function platformForRevealedMark(bot: Bot): string {
  const pv = bot.past();
  const rev = pv.revealed.find((r) => r.kind === 'mark');
  expect(rev, '표식이 드러나야 한다').toBeTruthy();
  const node = pv.map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === rev!.symbol));
  expect(node).toBeTruthy();
  return node!.id;
}

/** 활성화된 관문 선택지 하나를 누른다(드러난 뒤에는 맞는 것만 활성) */
function pressEnabledGate(bot: Bot): void {
  const gates = bot.actions('past').filter((a) => a.type === 'pressGate');
  const ok = gates.filter((a) => a.enabled);
  expect(ok.length, `활성 관문: ${gates.map((g) => `${JSON.stringify(g.payload)}:${g.reason ?? 'ok'}`).join(', ')}`).toBe(1);
  bot.act('past', 'pressGate', ok[0]!.payload);
}

/** 1장: 안쪽 그을음 → 받침대 → 조사 → 기준 문장 자동 채택 → 심사·제출 (시험 시작까지) */
export function mineToTrial(bot: Bot, route: MineRoute): string {
  const s0 = bot.state;
  expect(s0.chapter.id).toBe('mine');
  expect(s0.phase).toBe('explore');
  bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  bot.walkTo(route === 'A' ? 'crossroads' : 'furnace');
  bot.act('past', 'placeOnStand');
  expect(bot.state.phase).toBe('excavate');

  bot.investigateAll('cage');
  const keys = ['cage.form.latched_hollow', 'soot@inner', route === 'A' ? 'ctx.mine.crossroads' : 'ctx.mine.furnace'];
  const pid = bot.draft({ rawText: MINE_SENTENCE[route], keys });
  const paper = bot.state.chapter.papers.find((p) => p.id === pid)!;
  expect(paper.meaningSource).toBe('auto');
  expect(paper.meaning?.artifact).toBe('cage');
  expect(bot.state.phase).toBe('review');
  bot.reviewAndSubmit(pid);
  expect(bot.state.chapter.grant?.functionId).toBe(route === 'A' ? 'dark_contain' : 'fire_spirit');
  expect(bot.state.chapter.papers.find((p) => p.id === pid)!.review!.orthodox).toBe(true);
  return pid;
}

export function playMine(bot: Bot, route: MineRoute, opts: { wrong?: boolean } = {}): void {
  mineToTrial(bot, route);
  const w = () => bot.state.chapter.world;
  if (route === 'A') {
    if (opts.wrong) {
      // 엉뚱한 곳: 아무것도 가리지 않은 통로의 어둠을 담는다 → 새장이 차서 갈림길을 못 담는다
      bot.useFn('capture', 'tunnel');
      expect(w().vessel.darkness).toBe(1);
      expect(bot.disabledReason('past', 'useFunction', { op: 'capture', target: 'crossroads' })).toContain('가득');
      bot.expectFail('past', 'useFunction', { op: 'capture', target: 'crossroads' }, 'vessel_full');
      bot.walkTo('plat_tri');
      bot.expectFail('past', 'pressGate', {}, 'gate_locked');
      bot.act('past', 'resetTrial');
      expect(w().position).toBe('crossroads');
      expect(w().vessel.darkness ?? 0).toBe(0);
      expect(w().nodes.tunnel!.darkness).toBe(1);
      expect(w().nodes.crossroads!.darkness).toBe(1);
      expect(bot.state.chapter.artifacts.cage!.traces.some((t) => t.key === 'dark_residue@inner')).toBe(false);
      expect(bot.state.chapter.trial!.resets).toBe(1);
    }
    bot.useFn('capture', 'crossroads');
    expect(w().revealed.mark).toBe(bot.state.secrets.mark);
  } else {
    if (opts.wrong) {
      // 엉뚱한 곳 두 번: 화로 옆에서, 입구에서 빛새를 놓친다 → 불씨가 바닥난다
      bot.useFn('takeEmber');
      bot.useFn('releaseBird');
      bot.useFn('takeEmber');
      bot.walkTo('entrance');
      bot.useFn('releaseBird');
      bot.walkTo('furnace');
      expect(w().resources.embers).toBe(0);
      bot.expectFail('past', 'useFunction', { op: 'takeEmber' }, 'no_resource');
      expect(w().revealed.mark).toBeUndefined();
      bot.act('past', 'resetTrial');
      expect(w().resources.embers).toBe(2);
      expect(w().position).toBe('furnace');
      expect(w().vessel.ember ?? 0).toBe(0);
    }
    bot.useFn('takeEmber');
    bot.walkTo('crossroads');
    bot.useFn('releaseBird');
    expect(w().revealed.mark).toBe(bot.state.secrets.mark);
  }
  bot.walkTo(platformForRevealedMark(bot));
  bot.act('past', 'pressGate', {});
  expect(['gate', 'ended']).toContain(bot.state.phase);
}

export const BELFRY_MEANING: Record<BelfryRoute, Meaning> = {
  C: { artifact: 'plate', action: 'resonate', target: 'sound', trigger: 'on_strike' },
  D: { artifact: 'plate', action: 'reflect', target: 'light', trigger: 'on_sunlight' },
};

/** 2장: (어둠 빚 회수) → 흔적 → 받침대 → 조사(벽돌 포함) → 타일 논문 → 심사·제출 */
export function belfryToTrial(
  bot: Bot,
  route: BelfryRoute,
  opts: { releaseAt?: string; releaseInTrial?: boolean } = {},
): string {
  expect(bot.state.chapter.id).toBe('belfry');
  const darkOpen = bot.state.chapter.debts.some((d) => d.debt.kind === 'release_darkness' && d.status === 'open');
  const burn = bot.state.chapter.debts.some((d) => d.debt.kind === 'burn_mark');
  const releaseAt = opts.releaseAt ?? 'yard';
  if (darkOpen && !opts.releaseInTrial) {
    bot.walkTo(releaseAt);
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' });
  }
  if (route === 'C') {
    bot.walkTo('bellroom');
    bot.act('past', 'makeTrace', { actionId: 'hangAndStrike' });
  } else {
    bot.act('past', 'makeTrace', { actionId: 'polishInner' });
    bot.walkTo('window');
  }
  bot.act('past', 'placeOnStand');
  bot.investigateAll('plate');
  if (burn) bot.investigateAll('brick');

  const keys =
    route === 'C'
      ? ['plate.form.loop', 'rim_strike@rim', 'ctx.belfry.frame']
      : ['plate.form.flat', 'polish@inner', 'ctx.belfry.window'];
  const pid = bot.draft({ meaning: BELFRY_MEANING[route], keys, title: route === 'C' ? '울리는 판' : '해를 자르는 판' });
  bot.reviewAndSubmit(pid);
  return pid;
}

export function playBelfry(
  bot: Bot,
  route: BelfryRoute,
  opts: { wrong?: boolean; releaseAt?: string; releaseInTrial?: boolean } = {},
): void {
  const dark = bot.state.chapter.debts.some((d) => d.debt.kind === 'release_darkness');
  const releaseAt = opts.releaseAt ?? 'yard';
  belfryToTrial(bot, route, opts);
  const w = () => bot.state.chapter.world;
  const g = () => bot.state.chapter.grant!;
  if (route === 'C') {
    if (opts.wrong) {
      // 다른 칸에서 울림 두 번 → 횟수 소진 → 되감기
      bot.walkTo('stair');
      bot.useFn('resonate');
      bot.useFn('resonate');
      expect(g().chargesLeft).toBe(0);
      bot.expectFail('past', 'useFunction', { op: 'resonate' }, 'no_charge');
      bot.act('past', 'resetTrial');
      expect(g().chargesLeft).toBe(2);
      expect(w().position).toBe('bellroom');
    }
    bot.useFn('resonate');
    expect(w().revealed.latch).toBe(bot.state.secrets.latch);
    expect(bot.state.chapter.artifacts.plate!.traces.some((t) => t.key === 'vibration@rim')).toBe(true);
  } else {
    if (opts.wrong) {
      // 엉뚱한 반사 두 번 → 횟수 소진 → 되감기
      bot.useFn('reflect', 'stair');
      bot.useFn('reflect', 'stair');
      bot.expectFail('past', 'useFunction', { op: 'reflect', target: 'slit' }, 'no_charge');
      bot.act('past', 'resetTrial');
      expect(g().chargesLeft).toBe(2);
      expect(w().position).toBe('window');
    }
    bot.useFn('reflect', 'slit');
    expect(w().revealed.latch).toBe(bot.state.secrets.latch);
    expect(bot.state.chapter.artifacts.plate!.traces.some((t) => t.key === 'light_mark@inner')).toBe(true);
  }
  bot.walkTo('levers');
  if (dark && opts.releaseInTrial) {
    const correct = { choice: bot.state.secrets.latch };
    bot.expectFail('past', 'pressGate', correct, 'debt_open');
    bot.walkTo(releaseAt);
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' });
    bot.walkTo('levers');
  }
  pressEnabledGate(bot);
  expect(bot.state.phase).toBe('gate');
}

export const GARDEN_MEANING: Record<GardenRoute, Meaning> = {
  E: { artifact: 'bowl', action: 'carry', target: 'water', trigger: 'on_lift' },
  F: { artifact: 'bowl', action: 'filter', target: 'muddy_water', trigger: 'on_pour' },
};

/** 3장: 흔적 → 받침대 → 조사 → 타일 논문 → 심사·제출 */
export function gardenToTrial(bot: Bot, route: GardenRoute): string {
  expect(bot.state.chapter.id).toBe('garden');
  if (route === 'E') {
    bot.walkTo('well');
    bot.act('past', 'makeTrace', { actionId: 'scoopWater' });
    bot.walkTo('pond');
  } else {
    bot.walkTo('channel');
    bot.act('past', 'makeTrace', { actionId: 'pourSilt' });
  }
  bot.act('past', 'placeOnStand');
  bot.investigateAll('bowl');
  const keys =
    route === 'E'
      ? ['bowl.form.handle', 'scale@inner', 'ctx.garden.pond']
      : ['bowl.form.perforated', 'silt@inner', 'ctx.garden.channel'];
  const pid = bot.draft({ meaning: GARDEN_MEANING[route], keys, rawText: route === 'E' ? '광부들은 그릇으로 물을 날랐다' : '' });
  bot.reviewAndSubmit(pid);
  return pid;
}

export function playGarden(bot: Bot, route: GardenRoute, opts: { wrong?: boolean } = {}): void {
  gardenToTrial(bot, route);
  const w = () => bot.state.chapter.world;
  if (route === 'E') {
    if (opts.wrong) {
      // 물 낭비 두 번 → 우물물 부족 → 되감기
      bot.walkTo('well');
      bot.useFn('scoop');
      bot.useFn('pour');
      bot.useFn('scoop');
      bot.walkTo('channel');
      bot.useFn('pour');
      bot.walkTo('well');
      bot.useFn('scoop');
      bot.walkTo('pond');
      bot.useFn('pour');
      bot.walkTo('well');
      expect(w().resources.well_water).toBe(0);
      bot.expectFail('past', 'useFunction', { op: 'scoop' }, 'no_resource');
      bot.act('past', 'resetTrial');
      expect(w().resources.well_water).toBe(3);
      expect(w().position).toBe('pond');
      expect(w().nodes.pond!.flags.water ?? 0).toBe(0);
    }
    for (let i = 0; i < 2; i++) {
      bot.walkTo('well');
      bot.useFn('scoop');
      bot.walkTo('pond');
      bot.useFn('pour');
    }
    expect(w().nodes.pond!.flags.buoyUp).toBe(true);
  } else {
    if (opts.wrong) {
      // 엉뚱한 거르기 두 번 → 여유 소진 → 되감기
      bot.useFn('filter', 'well');
      bot.useFn('filter', 'tower');
      bot.expectFail('past', 'useFunction', { op: 'filter', target: 'channel' }, 'no_charge');
      bot.act('past', 'resetTrial');
      expect(bot.state.chapter.grant!.chargesLeft).toBe(2);
    }
    bot.useFn('filter', 'channel');
    expect(w().nodes.channel!.flags.flowing).toBe(true);
  }
  expect(w().revealed.pattern).toBe(bot.state.secrets.pattern);
  bot.walkTo('tower');
  pressEnabledGate(bot);
  expect(bot.state.phase).toBe('ended');
}

/** 처음부터 ended 까지 */
export function playAll(
  bot: Bot,
  r: [MineRoute, BelfryRoute, GardenRoute],
  opts: { wrong?: boolean; releaseAt?: string; releaseInTrial?: boolean } = {},
): void {
  playMine(bot, r[0], opts);
  bot.act('future', 'advance');
  playBelfry(bot, r[1], opts);
  bot.act('past', 'advance');
  playGarden(bot, r[2], opts);
}
