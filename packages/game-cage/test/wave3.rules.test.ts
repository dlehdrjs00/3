/**
 * 3차 규칙·콘텐츠 보강
 *  - SA-R73 3장 마지막 신호는 2장에 고착된 청동판 기능(공명/반사)으로 — 라벨·사용 시설·사건 문장·도록
 *  - SA-R51 칸 그래프의 인물 — 과거 지도에만, 판정·기능 대상·작용과 무관
 *  - SA-R10 1장 과거 소개문은 실명(새장), 쓰임은 모른다는 뜻을 살린다
 *  - Q-1   고착 전 유물 표시 이름은 심사 승인·제출 논문 제목만
 *  - RR-14 claimAll 은 1인 연습에서만
 */
import { describe, expect, it } from 'vitest';
import {
  ARTIFACTS,
  CHAPTERS,
  FUNCTIONS,
  applyCommand,
  buildCatalog,
  cageAdapter,
  createInitialState,
  listActions,
  projectView,
  type FutureView,
  type GameCommand,
  type GameState,
  type PastView,
} from '../src/index.ts';
import { hasFeature } from '../src/engine/util.ts';
import { FINAL_SIGNAL_TEXT } from '../src/content/chapters.ts';
import { RoomError } from '../../room-core/src/protocol.ts';
import { RoomService } from '../../room-core/src/service.ts';
import { MemoryStore } from '../../room-core/src/store-memory.ts';
import { Bot, meta } from './helpers/bot.ts';
import {
  MINE_SENTENCE,
  gardenToTrial,
  playAll,
  playBelfry,
  playMine,
  type BelfryRoute,
  type GardenRoute,
  type MineRoute,
} from './helpers/routes.ts';

const DIRS = ['east', 'west', 'north'] as const;
const DIR_KO = { east: '동쪽', west: '서쪽', north: '북쪽' } as const;

/** 3장 시험 중, 문양이 드러난 채 신호대에 선 봇 */
function gardenAtTower(seed: number, belfry: BelfryRoute): Bot {
  const bot = new Bot(seed);
  playMine(bot, 'A');
  bot.act('future', 'advance');
  playBelfry(bot, belfry);
  bot.act('past', 'advance');
  gardenToTrial(bot, 'F');
  bot.useFn('filter', 'channel');
  bot.walkTo('tower');
  expect(bot.state.chapter.world.revealed.pattern).toBe(bot.state.secrets.pattern);
  return bot;
}

function rightPost(state: GameState): (typeof DIRS)[number] {
  return DIRS.find((d) => state.secrets.posts[d] === state.secrets.pattern)!;
}

function gateActions(state: GameState) {
  return listActions(state, 'past').filter((a) => a.type === 'pressGate');
}

// ─────────────────────────────────────────────────────────────
// SA-R73
// ─────────────────────────────────────────────────────────────

describe('SA-R73 마지막 신호 — 종루 청동판', () => {
  const CASES = [
    { route: 'C' as const, fn: 'resonate' as const, prefix: '◎ 청동판을 울려', facility: '청동판(공명)', fnLabel: '◎ 공명' },
    { route: 'D' as const, fn: 'reflect' as const, prefix: '◇ 청동판으로 빛을 던져', facility: '청동판(반사)', fnLabel: '◇ 반사' },
  ];

  for (const c of CASES) {
    it(`2장 ${c.route}(${c.fnLabel}) → 3장 관문 라벨·사용 시설·사건 문장·도록 마지막 면`, () => {
      const bot = gardenAtTower(300 + c.route.charCodeAt(0), c.route);
      expect(bot.state.chapter.artifacts.plate?.carriedFrom).toBe('belfry');

      // 라벨은 청동판 기능을 보이고, payload 는 그대로 {choice}
      const gates = gateActions(bot.state);
      expect(gates.map((g) => g.payload)).toEqual(DIRS.map((d) => ({ choice: d })));
      expect(gates.map((g) => g.label)).toEqual(DIRS.map((d) => `${c.prefix} ${DIR_KO[d]} 기둥으로 마지막 신호 내기`));
      // 드러난 뒤에는 맞는 기둥 하나만 활성
      expect(gates.filter((g) => g.enabled).map((g) => g.payload)).toEqual([{ choice: rightPost(bot.state) }]);

      bot.act('past', 'pressGate', { choice: rightPost(bot.state) });
      expect(bot.state.phase).toBe('ended');

      const layer = bot.state.layers[2]!;
      expect(layer.chapterId).toBe('garden');
      expect(layer.facilitiesUsed).toEqual(expect.arrayContaining([c.facility, '신호 기둥', '거름판']));
      const ev = layer.events.at(-1)!;
      expect(ev.kind).toBe('finalSignal');
      expect(ev.text).toContain(FINAL_SIGNAL_TEXT[c.fn].action);
      expect(ev.text).toContain(c.fnLabel);
      expect(ev.data?.finalFunction).toBe(c.fn);

      // 도록 마지막 면: 사용 시설·실제 사용 경로·사건
      const cat = bot.past().catalog!;
      const last = cat.entries[2]!;
      expect(last.facilities).toContain(c.facility);
      expect(cat.route[2]!.facilities).toContain(c.facility);
      expect(last.events.some((e) => e.includes('청동판') && e.includes(c.fnLabel))).toBe(true);
      expect(cat.closing).toBe(`${FINAL_SIGNAL_TEXT[c.fn].diary} 학계에서는 이것을 새장으로 본다.`);
      expect(bot.future().catalog).toEqual(cat);

      // 미래 지층 뷰: 시설 이름은 공유되지만 사건 data(문양 값)는 없다
      const fl = bot.future().layers[2]!;
      expect(fl.facilitiesUsed).toContain(c.facility);
      expect(fl.events.every((e) => !('data' in e))).toBe(true);
    });
  }

  it('3장 탐색 단계에서도(시험 전) 라벨이 청동판 기능을 보인다 — 비활성 이유와 함께', () => {
    const bot = new Bot(77);
    playMine(bot, 'B');
    bot.act('future', 'advance');
    playBelfry(bot, 'D');
    bot.act('past', 'advance');
    bot.walkTo('tower');
    const gates = gateActions(bot.state);
    expect(gates.map((g) => g.label)).toEqual(DIRS.map((d) => `◇ 청동판으로 빛을 던져 ${DIR_KO[d]} 기둥으로 마지막 신호 내기`));
    expect(gates.every((g) => !g.enabled && (g.reason ?? '').length > 0)).toBe(true);
  });

  it('청동판이 없거나 2장 기록이 비정상이어도 관문은 막히지 않는다 — 안전한 기본 문구', () => {
    const base = gardenAtTower(311, 'C');
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const variants: Record<string, (s: any) => void> = {
      '청동판 없음': (s) => {
        delete s.chapter.artifacts.plate;
      },
      '2장 지층 없음': (s) => {
        s.layers = s.layers.filter((l: any) => l.chapterId !== 'belfry');
      },
      '2장 기능이 청동판 기능이 아님': (s) => {
        s.layers.find((l: any) => l.chapterId === 'belfry').functionId = 'water_carry';
      },
      '2장 유물이 청동판이 아님': (s) => {
        s.layers.find((l: any) => l.chapterId === 'belfry').artifactId = 'cage';
      },
    };
    /* eslint-enable @typescript-eslint/no-explicit-any */
    for (const [name, mutate] of Object.entries(variants)) {
      const s = structuredClone(base.state);
      mutate(s);
      const gates = gateActions(s);
      expect(gates.map((g) => g.label), name).toEqual(DIRS.map((d) => `${DIR_KO[d]} 기둥으로 마지막 신호 내기`));
      expect(gates.filter((g) => g.enabled).map((g) => g.payload), name).toEqual([{ choice: rightPost(s) }]);
      const r = applyCommand(s, 'past', { type: 'pressGate', payload: { choice: rightPost(s) } } as GameCommand);
      expect(r.ok, name).toBe(true);
      if (!r.ok) continue;
      expect(r.state.phase).toBe('ended');
      const layer = r.state.layers.at(-1)!;
      expect(layer.chapterId).toBe('garden');
      expect(layer.facilitiesUsed, name).toContain('신호 기둥');
      expect(layer.facilitiesUsed.some((f) => f.startsWith('청동판')), name).toBe(false);
      const ev = layer.events.at(-1)!;
      expect(ev.kind).toBe('finalSignal');
      expect(ev.text, name).not.toContain('청동판');
      expect(ev.text.length).toBeGreaterThan(0);
      expect(ev.data?.finalFunction, name).toBeUndefined();
      const cat = buildCatalog(r.state);
      expect(cat.closing, name).toBe('학계에서는 이것을 새장으로 본다.');
    }
  });
});

// ─────────────────────────────────────────────────────────────
// SA-R51
// ─────────────────────────────────────────────────────────────

const PERSON = /^person:/;

function personTags(): { chapter: keyof typeof CHAPTERS; node: string; tag: string }[] {
  const out: { chapter: keyof typeof CHAPTERS; node: string; tag: string }[] = [];
  for (const ch of Object.values(CHAPTERS)) {
    for (const n of ch.nodes) for (const t of n.features) if (PERSON.test(t)) out.push({ chapter: ch.id, node: n.id, tag: t });
  }
  return out;
}

/** 모든 경로의 모든 중간 상태 */
function routeStates(r: [MineRoute, BelfryRoute, GardenRoute], seed: number): { bot: Bot; states: GameState[] } {
  const bot = new Bot(seed);
  playAll(bot, r, { wrong: true, releaseAt: 'window' });
  const states: GameState[] = [];
  let s = createInitialState({ seed, practice: false });
  states.push(s);
  for (const { role, cmd } of bot.log) {
    const res = applyCommand(s, role, cmd as GameCommand);
    expect(res.ok).toBe(true);
    if (res.ok) s = res.state;
    states.push(s);
  }
  return { bot, states };
}

describe('SA-R51 칸 그래프의 인물', () => {
  it('장마다 인물 1~2명 — 이야기와 맞는 자리(1장 동료 광부, 3장 신호를 기다리는 아이)', () => {
    const tags = personTags();
    for (const id of ['mine', 'belfry', 'garden'] as const) {
      const n = tags.filter((t) => t.chapter === id).length;
      expect(n, id).toBeGreaterThanOrEqual(1);
      expect(n, id).toBeLessThanOrEqual(2);
    }
    // 인물 태그는 기존 시설 태그 뒤에 둔다(칸 대표 기호를 바꾸지 않게)
    for (const ch of Object.values(CHAPTERS)) {
      for (const n of ch.nodes) {
        const firstPerson = n.features.findIndex((t) => PERSON.test(t));
        if (firstPerson >= 0) expect(n.features.slice(firstPerson).every((t) => PERSON.test(t)), n.id).toBe(true);
      }
    }
  });

  it('과거 지도에는 ☺ 기호 + 글자(누구인지·대상이 아님)로 보인다', () => {
    const bot = new Bot(5);
    const check = (pv: PastView) => {
      const def = CHAPTERS[pv.common.chapter.id];
      for (const n of def.nodes) {
        const tags = n.features.filter((t) => PERSON.test(t));
        const nv = pv.map.nodes.find((x) => x.id === n.id)!;
        for (const tag of tags) {
          const f = nv.features.find((x) => x.tag === tag);
          expect(f, `${n.id} ${tag}`).toBeTruthy();
          expect(f!.symbol).toBe('☺');
          expect(f!.label).not.toContain('person:');
          expect(f!.label).toContain('사람은 기능의 대상이 아니다');
        }
      }
      return pv.map.nodes.flatMap((x) => x.features.filter((f) => PERSON.test(f.tag)).map((f) => f.label));
    };
    const mineLabels = check(bot.past());
    expect(mineLabels.some((l) => l.includes('광부'))).toBe(true);
    playMine(bot, 'A');
    bot.act('future', 'advance');
    check(bot.past());
    playBelfry(bot, 'C');
    bot.act('past', 'advance');
    const gardenLabels = check(bot.past());
    expect(gardenLabels.some((l) => l.includes('아이') && l.includes('신호'))).toBe(true);
    // 신호대 칸의 대표 기호(첫 기호)는 여전히 기둥 문양이다
    const tower = bot.past().map.nodes.find((n) => n.id === 'tower')!;
    expect(tower.features[0]!.tag.startsWith('signal_posts:')).toBe(true);
  });

  it('hasFeature 는 인물 태그를 시설로 보지 않는다', () => {
    const tags = personTags();
    expect(tags.length).toBeGreaterThan(0);
    for (const t of tags) {
      const node = CHAPTERS[t.chapter].nodes.find((n) => n.id === t.node)!;
      expect(hasFeature(node, t.tag)).toBe(false);
    }
  });

  it('인물은 판정·기능 대상·작용에 쓰이지 않는다 — 인물 태그를 지워도 모든 상태·행동 목록이 같다', () => {
    const tags = personTags();
    expect(tags.length).toBeGreaterThan(0);
    const routes: [MineRoute, BelfryRoute, GardenRoute][] = [
      ['A', 'C', 'F'],
      ['B', 'D', 'E'],
    ];
    for (const [i, r] of routes.entries()) {
      const seed = 900 + i;
      const { bot, states } = routeStates(r, seed);
      const withPersons = states.map((s) => JSON.stringify([listActions(s, 'past'), listActions(s, 'future')]));
      // 과거 뷰에서 인물 항목만 걷어 낸 것 / 미래 뷰 전체
      const pastNoPerson = (s: GameState) => {
        const pv = projectView(s, 'past', meta('past')) as PastView;
        for (const n of pv.map.nodes) n.features = n.features.filter((f) => !PERSON.test(f.tag));
        return JSON.stringify(pv);
      };
      const futureJson = (s: GameState) => JSON.stringify(projectView(s, 'future', meta('future')));
      const viewsWith = states.map((s) => [pastNoPerson(s), futureJson(s)]);
      // 인물 태그를 잠시 지운다
      const saved: [{ features: string[] }, string[]][] = Object.values(CHAPTERS).flatMap((ch) =>
        ch.nodes.map((n) => [n, [...n.features]] as [{ features: string[] }, string[]]),
      );
      try {
        for (const [n] of saved) n.features = n.features.filter((t) => !PERSON.test(t));
        let s = createInitialState({ seed, practice: false });
        expect(JSON.stringify([listActions(s, 'past'), listActions(s, 'future')])).toBe(withPersons[0]);
        bot.log.forEach(({ role, cmd }, k) => {
          const res = applyCommand(s, role, cmd as GameCommand);
          expect(res.ok, `${r.join('')} #${k} ${cmd.type}`).toBe(true);
          if (!res.ok) return;
          s = res.state;
          expect(JSON.stringify(s)).toBe(JSON.stringify(states[k + 1]));
          expect(JSON.stringify([listActions(s, 'past'), listActions(s, 'future')]), `${r.join('')} #${k}`).toBe(withPersons[k + 1]);
          // 인물은 과거 지도 항목만 더한다: 그 밖의 과거 뷰·미래 뷰는 글자 하나까지 같다
          expect(pastNoPerson(s), `${r.join('')} #${k} 과거 뷰`).toBe(viewsWith[k + 1]![0]);
          expect(futureJson(s), `${r.join('')} #${k} 미래 뷰`).toBe(viewsWith[k + 1]![1]);
        });
      } finally {
        for (const [n, f] of saved) n.features = f;
      }
    }
  });

  it('인물은 미래에게 내려가지 않는다(미래 뷰·도록 어디에도)', () => {
    const { states } = routeStates(['A', 'D', 'E'], 913);
    const labels = new Set<string>();
    for (const s of states) {
      const pv = projectView(s, 'past', meta('past')) as PastView;
      for (const n of pv.map.nodes) for (const f of n.features) if (PERSON.test(f.tag)) labels.add(f.label);
    }
    expect(labels.size).toBeGreaterThanOrEqual(2);
    for (const s of states) {
      const fv = JSON.stringify(projectView(s, 'future', meta('future')) as FutureView);
      expect(fv).not.toContain('person:');
      expect(fv).not.toContain('☺');
      for (const l of labels) expect(fv).not.toContain(l);
    }
  });
});

// ─────────────────────────────────────────────────────────────
// SA-R10
// ─────────────────────────────────────────────────────────────

describe('SA-R10 1장 과거 소개문 — 실명', () => {
  it('과거는 새장을 실명으로 보되, 무엇에 쓰던 물건인지는 모른다', () => {
    const intro = CHAPTERS.mine.intro.past;
    expect(intro).not.toContain('이름 모를');
    expect(intro).not.toContain(ARTIFACTS.cage.unknownName);
    expect(intro).toContain(ARTIFACTS.cage.name);
    expect(intro).toMatch(/무엇에 쓰던 물건인지는? 아무도 모른다/);
    for (const t of CHAPTERS.mine.traceActions) expect(t.label).toContain('새장');
    // 과거 소개문 어디에도 미래용 '이름 모를' 이름이 없다
    for (const ch of Object.values(CHAPTERS)) {
      for (const a of Object.values(ARTIFACTS)) expect(ch.intro.past, `${ch.id} ${a.id}`).not.toContain(a.unknownName);
    }
    const bot = new Bot(3);
    expect(bot.past().common.chapter.intro).toBe(intro);
    expect(bot.past().hand[0]!.name).toBe(ARTIFACTS.cage.name);
    expect(bot.past().feed[0]!.text).toContain(intro);
    // 미래 쪽은 그대로 이름 모를 물건
    expect(bot.future().common.chapter.intro).toContain(ARTIFACTS.cage.unknownName);
  });
});

// ─────────────────────────────────────────────────────────────
// Q-1
// ─────────────────────────────────────────────────────────────

describe('Q-1 고착 전 유물 표시 이름', () => {
  it('심사 승인·제출된 논문 제목만 표시 이름 — 기각·미심사·수정 중 제목은 쓰지 않는다, 고착 뒤에는 전시 제목', () => {
    const bot = new Bot(21);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const unknown = ARTIFACTS.cage.unknownName;
    const shown = () => bot.future().museum.find((m) => m.id === 'cage')!.displayName;
    const paper = (id: string) => bot.state.chapter.papers.find((p) => p.id === id)!;

    // 금지 표현 문장: 원문이 전시 제목으로 보존되지만 유물 이름이 되면 안 된다
    const bad = bot.draft({ rawText: '광부들은 이 새장이 만능 열쇠였다', keys: ['cage.form.latched_hollow'] });
    expect(paper(bad).title.length).toBeGreaterThan(0);
    expect(shown()).toBe(unknown);
    bot.review(bad);
    expect(paper(bad).status).toBe('ritual');
    expect(shown()).toBe(unknown);

    // 미심사 초안의 제목도 쓰지 않는다
    const keys = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];
    const good = bot.draft({ rawText: MINE_SENTENCE.A, title: '어둠 새장', keys });
    expect(paper(good).status).toBe('draft');
    expect(shown()).toBe(unknown);

    // 심사 승인 → 표시
    bot.review(good);
    expect(paper(good).status).toBe('reviewed');
    expect(shown()).toBe('어둠 새장');

    // 더 나중에 기각된 다른 논문이 있어도 승인 논문 제목을 유지
    const bad2 = bot.draft({ rawText: '광부들은 새장으로 모든 문을 열었다', title: '만능 새장', keys: ['cage.form.latched_hollow'] });
    bot.review(bad2);
    expect(paper(bad2).status).toBe('ritual');
    expect(shown()).toBe('어둠 새장');

    // 제출(시험 중) → 표시
    bot.submit(good);
    expect(paper(good).status).toBe('approved');
    expect(shown()).toBe('어둠 새장');

    // 가설 수정 요청 → 다시 심사 전이므로 쓰지 않는다
    bot.act('future', 'requestRevision');
    expect(paper(good).status).toBe('revising');
    expect(shown()).toBe(unknown);

    // 다시 심사·제출 → 시험 → 관문 고착 → 지층의 전시 제목
    bot.review(good);
    bot.submit(good);
    bot.useFn('capture', 'crossroads');
    const mark = bot.state.secrets.mark;
    bot.walkTo({ tri: 'plat_tri', cir: 'plat_cir', sq: 'plat_sq' }[mark]);
    bot.act('past', 'pressGate', {});
    expect(bot.state.layers[0]!.paper.title).toBe('어둠 새장');
    expect(shown()).toBe('어둠 새장');
  });
});

// ─────────────────────────────────────────────────────────────
// RR-14
// ─────────────────────────────────────────────────────────────

describe('RR-14 claimAll 은 1인 연습에서만', () => {
  it('normalizeOptions: practice 없이 claimAll 이면 한국어 오류로 거절', () => {
    const n = cageAdapter.normalizeOptions!;
    expect(() => n({ claimAll: true })).toThrow(/연습/);
    expect(() => n({ claimAll: true, practice: false })).toThrow(/연습/);
    expect(n({ claimAll: true, practice: true })).toEqual({ claimAll: true, practice: true });
    expect(n({ claimAll: false })).toEqual({ claimAll: false });
    expect(n({ practice: true })).toEqual({ practice: true });
  });

  it('방 서비스: 본편 claimAll 방 생성은 bad_request, 연습 claimAll 은 두 좌석 점유', () => {
    const svc = new RoomService(new MemoryStore(), [cageAdapter]);
    let err: unknown = null;
    try {
      svc.createRoom(cageAdapter.gameId, { claimAll: true });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(RoomError);
    expect((err as RoomError).code).toBe('bad_request');
    expect((err as RoomError).message).toContain('연습');
    const ok = svc.createRoom(cageAdapter.gameId, { claimAll: true, practice: true });
    expect(ok.claimed?.map((c) => c.seatId).sort()).toEqual(['future', 'past']);
    const plain = svc.createRoom(cageAdapter.gameId, {});
    expect(plain.claimed).toBeUndefined();
  });
});

// 결정론 확인용 — 같은 시드·같은 명령열이면 같은 상태(바뀐 관문 포함)
describe('결정론 — 3장 관문 포함 전 경로', () => {
  it('ADF 경로 재생 일치', () => {
    const { bot, states } = routeStates(['A', 'D', 'F'], 4242);
    expect(JSON.stringify(states.at(-1))).toBe(JSON.stringify(bot.state));
    expect(FUNCTIONS.reflect.icon).toBe('◇');
  });
});
