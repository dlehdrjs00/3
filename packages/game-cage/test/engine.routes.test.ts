/**
 * C5 전수 리플레이 — 8개 경로(A/B × C/D × E/F)를 처음부터 ended 까지.
 * 각 경로는 엉뚱한 곳 사용 → 막힘 → resetTrial → 회복 도 함께 밟는다(routes.ts).
 */
import { describe, expect, it } from 'vitest';
import { applyCommand, createInitialState, type GameCommand } from '../src/index.ts';
import { Bot } from './helpers/bot.ts';
import { playAll, playMine, type BelfryRoute, type GardenRoute, type MineRoute } from './helpers/routes.ts';

const ROUTES: [MineRoute, BelfryRoute, GardenRoute][] = [];
for (const a of ['A', 'B'] as const) for (const b of ['C', 'D'] as const) for (const c of ['E', 'F'] as const) ROUTES.push([a, b, c]);

const FN: Record<string, string> = { A: '어둠 담기', B: '불의 혼 나르기', C: '공명', D: '반사', E: '물 옮기기', F: '물 거르기' };

describe('8개 경로 전수 리플레이', () => {
  ROUTES.forEach((r, i) => {
    it(`${r.join('')} — 처음부터 도록까지 (엉뚱한 사용·되감기 포함)`, () => {
      const seed = 101 + i * 37;
      const bot = new Bot(seed);
      const releaseAt = i % 2 === 0 ? 'yard' : 'stair';
      playAll(bot, r, { wrong: true, releaseAt });
      const s = bot.state;
      expect(s.phase).toBe('ended');
      expect(s.layers.map((l) => l.chapterId)).toEqual(['mine', 'belfry', 'garden']);
      expect(s.layers.map((l) => l.functionName)).toEqual(r.map((x) => FN[x]));
      // 보상은 관문당 한 번
      expect(Object.keys(s.rewards).sort()).toEqual(['gate.belfry', 'gate.garden', 'gate.mine']);
      expect(s.exhibits.filter((x) => x.status === 'fixed')).toHaveLength(3);

      const cat = bot.past().catalog!;
      expect(cat).toBeTruthy();
      expect(cat.entries).toHaveLength(3);
      expect(cat.route).toHaveLength(3);
      expect(cat.route.map((x) => x.functionName)).toEqual(r.map((x) => FN[x]));
      expect(cat.closing.endsWith('학계에서는 이것을 새장으로 본다.')).toBe(true);
      expect(bot.future().catalog).toEqual(cat);
      for (const e of cat.entries) {
        expect(e.sentence.length).toBeGreaterThan(0);
        expect(e.evidence.length).toBeGreaterThanOrEqual(2);
        expect(e.diary.length).toBeGreaterThan(0);
        expect(e.facilities.length).toBeGreaterThan(0);
      }
      // 빚: 1장 경로에 따라 2장에 회수 기록
      const belfry = s.layers[1]!;
      expect(belfry.resolvedDebts).toHaveLength(1);
      expect(belfry.resolvedDebts[0]!.debt.kind).toBe(r[0] === 'A' ? 'release_darkness' : 'burn_mark');
      // 마지막 신호는 2장 기능으로
      const last = s.layers[2]!.events[s.layers[2]!.events.length - 1]!;
      expect(last.kind).toBe('finalSignal');
      expect(last.data?.finalFunction).toBe(r[1] === 'C' ? 'resonate' : 'reflect');

      // 끝난 뒤에는 어떤 진행 명령도 받지 않는다
      expect(bot.actions('past')).toEqual([]);
      expect(bot.actions('future')).toEqual([]);

      // 결정론: 같은 시드 + 같은 명령열 → 같은 상태
      let replay = createInitialState({ seed, practice: false });
      for (const { role, cmd } of bot.log) {
        const res = applyCommand(replay, role, cmd as GameCommand);
        expect(res.ok).toBe(true);
        if (res.ok) replay = res.state;
      }
      expect(JSON.stringify(replay)).toBe(JSON.stringify(s));
    });
  });

  it('연습 모드는 1장 관문 뒤 바로 도록', () => {
    const bot = new Bot(7, true);
    playMine(bot, 'A', { wrong: false });
    expect(bot.state.phase).toBe('ended');
    const cat = bot.past().catalog!;
    expect(cat.practice).toBe(true);
    expect(cat.entries).toHaveLength(1);
    expect(cat.closing).toBe('학계에서는 이것을 새장으로 본다.');
    expect(bot.past().common.chapter.total).toBe(1);
  });
});
