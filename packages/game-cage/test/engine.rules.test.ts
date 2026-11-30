/**
 * 규칙 엔진 — 결정론·불변·검증·되감기·빚·고착·이월 참조 (DESIGN §1~§9)
 */
import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  createInitialState,
  listActions,
  projectView,
  type GameCommand,
  type GameState,
  type Role,
} from '../src/index.ts';
import { Bot, deepFreeze, meta } from './helpers/bot.ts';
import { belfryToTrial, gardenToTrial, mineToTrial, playBelfry, playMine } from './helpers/routes.ts';

function toBelfry(seed: number, mine: 'A' | 'B'): Bot {
  const bot = new Bot(seed);
  playMine(bot, mine);
  bot.act('past', 'advance');
  return bot;
}

function toGarden(seed: number, belfry: 'C' | 'D'): Bot {
  const bot = toBelfry(seed, 'A');
  playBelfry(bot, belfry, { releaseAt: 'yard' });
  bot.act('future', 'advance');
  return bot;
}

describe('초기 상태 (§1, §3)', () => {
  it('같은 시드 → 같은 상태, 비밀 값은 정해진 범위', () => {
    const a = createInitialState({ seed: 42, practice: false });
    const b = createInitialState({ seed: 42, practice: false });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const marks = new Set<string>();
    const latches = new Set<string>();
    const patterns = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = createInitialState({ seed, practice: false }).secrets;
      expect(['tri', 'cir', 'sq']).toContain(s.mark);
      expect(['1', '2', '3']).toContain(s.latch);
      expect(['star', 'diamond', 'cross']).toContain(s.pattern);
      expect(Object.values(s.posts).sort()).toEqual(['cross', 'diamond', 'star']);
      marks.add(s.mark);
      latches.add(s.latch);
      patterns.add(s.pattern);
    }
    expect(marks.size).toBe(3);
    expect(latches.size).toBe(3);
    expect(patterns.size).toBe(3);
  });

  it('1장 초기화', () => {
    const s = createInitialState({ seed: 3, practice: true });
    expect(s.practice).toBe(true);
    expect(s.tick).toBe(0);
    expect(s.phase).toBe('explore');
    expect(s.chapter.id).toBe('mine');
    expect(s.chapter.world.position).toBe('entrance');
    expect(s.chapter.world.resources).toEqual({ embers: 2 });
    expect(s.chapter.world.nodes.tunnel!.darkness).toBe(1);
    expect(s.chapter.world.nodes.crossroads!.darkness).toBe(1);
    expect(s.chapter.world.nodes.entrance!.darkness).toBe(0);
    expect(s.chapter.artifacts.cage).toMatchObject({ excavated: false, placedAt: null, version: 1, stamp: 1, traces: [], contexts: [] });
    expect(s.chapter.knowledge).toEqual({ investigated: {}, partSeenStamp: {} });
    expect(s.chapter.papers).toEqual([]);
    expect(s.chapter.grant).toBeNull();
    expect(s.chapter.trial).toBeNull();
  });
});

describe('순수성·결정론', () => {
  it('deep-freeze 한 상태에 모든 가능한 행동을 적용해도 입력은 그대로', () => {
    const bot = new Bot(11);
    const checkpoints: GameState[] = [];
    checkpoints.push(bot.state);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    checkpoints.push(bot.state);
    bot.investigateAll('cage');
    checkpoints.push(bot.state);
    mineToTrialFromInvestigated(bot);
    checkpoints.push(bot.state);
    for (const st of checkpoints) {
      const frozen = deepFreeze(structuredClone(st));
      const before = JSON.stringify(frozen);
      for (const role of ['past', 'future'] as Role[]) {
        projectView(frozen, role, meta(role));
        for (const a of listActions(frozen, role)) {
          const r = applyCommand(frozen, role, { type: a.type, payload: a.payload } as GameCommand);
          if (r.ok) {
            expect(r.state).not.toBe(frozen);
            expect(r.state.tick).toBe(frozen.tick + 1);
          }
        }
      }
      expect(JSON.stringify(frozen)).toBe(before);
    }
  });

  it('실패한 명령은 상태를 바꾸지 않고 tick 도 그대로', () => {
    const s = createInitialState({ seed: 1, practice: false });
    const before = JSON.stringify(s);
    const r = applyCommand(s, 'past', { type: 'move', payload: { to: 'crossroads' } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('not_adjacent');
    expect(JSON.stringify(s)).toBe(before);
  });
});

/** mineToTrial 의 조사 이후 부분(이미 조사한 상태에서) */
function mineToTrialFromInvestigated(bot: Bot): void {
  const pid = bot.draft({ rawText: '광부들은 이 새장에 어둠을 잡아두었다', keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'] });
  bot.reviewAndSubmit(pid);
}

describe('검증: 역할·단계·payload (§4, §9)', () => {
  it('wrong_role / wrong_phase', () => {
    const bot = new Bot(5);
    bot.expectFail('past', 'investigate', { artifactId: 'cage', partId: 'inner' }, 'wrong_role');
    bot.expectFail('future', 'move', { to: 'tunnel' }, 'wrong_role');
    bot.expectFail('future', 'resetTrial', {}, 'wrong_role');
    bot.expectFail('past', 'sendHint', { hintId: 'rub' }, 'wrong_role');
    bot.expectFail('future', 'draftPaper', { artifactId: 'cage', rawText: '', title: '', meaning: null, citedEvidenceIds: [] }, 'wrong_phase');
    bot.expectFail('past', 'advance', {}, 'wrong_phase');
    bot.expectFail('past', 'resetTrial', {}, 'wrong_phase');
    bot.expectFail('future', 'requestRevision', {}, 'wrong_phase');
    bot.expectFail('future', 'investigate', { artifactId: 'cage', partId: 'inner' }, 'invalid_payload'); // 아직 출토 전
  });

  it('invalid_payload: 타입·알 수 없는 ID·길이', () => {
    const bot = new Bot(5);
    bot.expectFail('past', 'fly', {}, 'invalid_payload');
    bot.expectFail('past', 'move', { to: 3 }, 'invalid_payload');
    bot.expectFail('past', 'move', { to: 'moon' }, 'invalid_payload');
    bot.expectFail('past', 'move', {}, 'invalid_payload');
    bot.expectFail('past', 'move', { to: 'x'.repeat(500) }, 'invalid_payload');
    bot.expectFail('past', 'makeTrace', { actionId: 'polishInner' }, 'invalid_payload'); // 2장 동작
    bot.expectFail('past', 'resolveDebt', { op: 'releaseDarkness' }, 'invalid_payload');
    expect(applyCommand(bot.state, 'past', { type: 'move', payload: 'tunnel' } as unknown as GameCommand)).toMatchObject({
      ok: false,
      code: 'invalid_payload',
    });
    bot.expectFail('past', 'placeOnStand', {}, 'not_here');
    bot.expectFail('past', 'move', { to: 'crossroads' }, 'not_adjacent');

    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.expectFail('past', 'placeOnStand', {}, 'wrong_phase');
    bot.expectFail('future', 'investigate', { artifactId: 'cage', partId: 'wing' }, 'invalid_payload');
    bot.expectFail('future', 'investigate', { artifactId: 'sword', partId: 'inner' }, 'invalid_payload');
    bot.expectFail('future', 'investigate', { artifactId: 'plate', partId: 'rim' }, 'invalid_payload');
    bot.expectFail('future', 'sendHint', { hintId: 'teleport' }, 'invalid_payload');
    const base = { artifactId: 'cage', rawText: '', title: '', meaning: null, citedEvidenceIds: [] };
    bot.expectFail('future', 'draftPaper', { ...base, rawText: '가'.repeat(201) }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, title: '나'.repeat(61) }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, rawText: 5 }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, citedEvidenceIds: 'tr.1' }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, citedEvidenceIds: [1] }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, artifactId: 'sword' }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, artifactId: 'plate' }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, paperId: 'paper.99' }, 'unknown_paper');
    const m = { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' };
    bot.expectFail('future', 'draftPaper', { ...base, meaning: { ...m, target: 'person' } }, 'forbidden_slot');
    bot.expectFail('future', 'draftPaper', { ...base, meaning: { ...m, action: 'teleport' } }, 'forbidden_slot');
    bot.expectFail('future', 'draftPaper', { ...base, meaning: { ...m, trigger: 'sometimes' } }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, meaning: { ...m, artifact: 'bowl' } }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, meaning: 'dark' }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, meaningSource: 'magic' }, 'invalid_payload');
    bot.expectFail('future', 'reviewPaper', { paperId: 'paper.1' }, 'unknown_paper');
    bot.expectFail('future', 'submitPaper', { paperId: 'paper.1' }, 'unknown_paper');
    // 기능 없이 과거가 문을 누르거나 기능을 쓰면 막힌다
    bot.expectFail('past', 'useFunction', { op: 'capture', target: 'crossroads' }, 'no_function');
    bot.walkTo(`plat_${bot.state.secrets.mark}`);
    bot.expectFail('past', 'pressGate', {}, 'no_function');
  });

  it('기능별 오류 코드: out_of_range · not_here · vessel_empty · invalid_payload(어둠 없음)', () => {
    const bot = new Bot(8);
    mineToTrial(bot, 'A');
    bot.expectFail('past', 'useFunction', { op: 'takeEmber' }, 'invalid_payload'); // 이 기능의 동작이 아님
    bot.expectFail('past', 'useFunction', { op: 'capture' }, 'invalid_payload'); // 대상 없음
    bot.walkTo('entrance');
    bot.expectFail('past', 'useFunction', { op: 'capture', target: 'crossroads' }, 'out_of_range');
    bot.expectFail('past', 'useFunction', { op: 'capture', target: 'entrance' }, 'invalid_payload');
    bot.act('past', 'resetTrial');

    const b2 = new Bot(8);
    mineToTrial(b2, 'B');
    b2.expectFail('past', 'useFunction', { op: 'releaseBird' }, 'vessel_empty');
    b2.walkTo('entrance');
    b2.expectFail('past', 'useFunction', { op: 'takeEmber' }, 'not_here');
    b2.walkTo('furnace');
    b2.useFn('takeEmber');
    b2.expectFail('past', 'useFunction', { op: 'takeEmber' }, 'vessel_full');
    b2.expectFail('past', 'useFunction', { op: 'takeEmber', target: 'entrance' }, 'out_of_range');
  });
});

describe('되감기 (resetTrial / requestRevision)', () => {
  it('되감기 후 자원·위치·흔적·드러난 정보 복원, stamp 상승, 빚·보상 미적립', () => {
    const bot = new Bot(21);
    mineToTrial(bot, 'B');
    const snap = structuredClone(bot.state.chapter.trial!.snapshot);
    const stamp0 = bot.state.chapter.artifacts.cage!.stamp;
    bot.useFn('takeEmber');
    bot.walkTo('crossroads');
    bot.useFn('releaseBird');
    bot.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
    expect(bot.state.chapter.world.revealed.mark).toBeTruthy();
    expect(bot.state.chapter.artifacts.cage!.traces.find((t) => t.key === 'soot@outer')?.source).toBe('trial');
    const trialTraceIds = bot.state.chapter.artifacts.cage!.traces.map((t) => t.id);
    bot.act('past', 'resetTrial');
    const ch = bot.state.chapter;
    expect(ch.world).toEqual(snap.world);
    expect(ch.world.resources.embers).toBe(2);
    expect(ch.world.position).toBe('furnace');
    expect(ch.world.revealed).toEqual({});
    expect(ch.world.facilitiesUsed).toEqual([]);
    expect(ch.artifacts.cage!.traces).toEqual(snap.artifacts.cage.traces);
    expect(ch.artifacts.cage!.version).toBe(snap.artifacts.cage.version);
    expect(ch.artifacts.cage!.stamp).toBeGreaterThan(stamp0 + 2);
    expect(ch.grant!.chargesLeft).toBe(1);
    expect(ch.trial!.events).toEqual([]);
    expect(ch.trial!.resets).toBe(1);
    expect(bot.state.layers).toEqual([]);
    expect(bot.state.rewards).toEqual({});
    // 다시 만든 흔적은 새 ID
    bot.useFn('takeEmber');
    const scorch = bot.state.chapter.artifacts.cage!.traces.find((t) => t.key === 'ember_scorch@inner')!;
    expect(trialTraceIds).not.toContain(scorch.id);
  });

  it('requestRevision: 기능 회수 + 스냅숏 복원 + 논문 revising + 다시 심사 필요', () => {
    const bot = new Bot(22);
    const pid = mineToTrial(bot, 'A');
    bot.useFn('capture', 'crossroads');
    bot.act('future', 'requestRevision');
    const ch = bot.state.chapter;
    expect(bot.state.phase).toBe('review');
    expect(ch.grant).toBeNull();
    expect(ch.trial).toBeNull();
    expect(ch.world.nodes.crossroads!.darkness).toBe(1);
    expect(ch.world.revealed).toEqual({});
    expect(ch.papers.find((p) => p.id === pid)!.status).toBe('revising');
    bot.expectFail('past', 'useFunction', { op: 'capture', target: 'crossroads' }, 'no_function');
    bot.expectFail('future', 'submitPaper', { paperId: pid }, 'not_approved');
    // 다시 조사·심사·제출하면 시험 재개
    bot.investigateAll('cage');
    bot.reviewAndSubmit(pid);
    expect(bot.state.chapter.grant?.functionId).toBe('dark_contain');
  });

  it('낡은 심사서: 심사 후 흔적이 더해지면 stale_review, 다시 심사하면 제출 가능', () => {
    const bot = new Bot(23);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const pid = bot.draft({ rawText: '광부들은 이 새장에 어둠을 잡아두었다', keys: ['cage.form.latched_hollow', 'soot@inner'] });
    bot.review(pid);
    expect(bot.state.chapter.papers[0]!.status).toBe('reviewed');
    bot.act('past', 'makeTrace', { actionId: 'rubWickOuter' }); // 과거는 review 중에도 흔적 추가 가능
    bot.expectFail('future', 'submitPaper', { paperId: pid }, 'stale_review');
    const pv = bot.future().papers[0]!;
    expect(pv.reviewStale).toBe(true);
    expect(pv.status).toBe('stale');
    expect(pv.canSubmit).toBe(false);
    expect(bot.state.chapter.papers[0]!.status).toBe('reviewed'); // 상태는 표시만
    expect(bot.disabledReason('future', 'submitPaper', { paperId: pid })).toContain('낡은');
    bot.review(pid);
    expect(bot.future().papers[0]!.canSubmit).toBe(true);
    bot.submit(pid);
    expect(bot.state.phase).toBe('trial');
    // 승인(시험 중) 논문은 고칠 수 없다
    bot.expectFail('future', 'draftPaper', { paperId: pid, artifactId: 'cage', rawText: '', title: '', meaning: null, citedEvidenceIds: [] }, 'paper_locked');
    bot.expectFail('future', 'reviewPaper', { paperId: pid }, 'paper_locked');
    bot.expectFail('future', 'submitPaper', { paperId: pid }, 'wrong_phase');
  });

  it('기각은 제의용 전시 1개만 유지·갱신하고 수정 기회를 소모하지 않는다', () => {
    const bot = new Bot(24);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const pid = bot.draft({ rawText: '광부들은 이 새장으로 순간이동을 했다', title: '순간이동 새장', keys: ['cage.form.latched_hollow'] });
    expect(bot.state.chapter.papers[0]!.meaning).toBeNull();
    for (let i = 0; i < 4; i++) bot.review(pid);
    const rituals = bot.state.exhibits.filter((x) => x.status === 'ritual');
    expect(rituals).toHaveLength(1);
    expect(rituals[0]!.label).toBe('제의용 도구, 재검토 대기');
    expect(bot.state.chapter.papers[0]!.status).toBe('ritual');
    expect(bot.past().reviewSignal.state).toBe('ritual');
    // 고쳐 쓰면 승인 가능, 승인되면 제의용 전시는 사라진다
    bot.draft({ paperId: pid, rawText: '광부들은 이 새장에 어둠을 잡아두었다', keys: ['cage.form.latched_hollow', 'soot@inner'] });
    bot.review(pid);
    expect(bot.state.chapter.papers[0]!.status).toBe('reviewed');
    expect(bot.state.exhibits.filter((x) => x.status === 'ritual')).toHaveLength(0);
  });
});

describe('관문 고착 (§7, §8)', () => {
  it('관문 후 이전 논문 명령은 already_fixed, 보상은 중복되지 않는다', () => {
    const bot = new Bot(31);
    playMine(bot, 'A');
    const pid = bot.state.layers[0]!.paper.id;
    expect(bot.state.phase).toBe('gate');
    expect(bot.state.rewards['gate.mine']).toBeTypeOf('number');
    const fixedCount = () => bot.state.exhibits.filter((x) => x.status === 'fixed').length;
    expect(fixedCount()).toBe(1);
    bot.expectFail('past', 'pressGate', {}, 'already_fixed');
    bot.expectFail('future', 'reviewPaper', { paperId: pid }, 'already_fixed');
    bot.expectFail('future', 'submitPaper', { paperId: pid }, 'already_fixed');
    bot.expectFail('future', 'requestRevision', {}, 'already_fixed');
    bot.expectFail('past', 'resetTrial', {}, 'wrong_phase');
    bot.expectFail('past', 'move', { to: 'crossroads' }, 'wrong_phase');
    bot.expectFail('future', 'investigate', { artifactId: 'cage', partId: 'inner' }, 'wrong_phase');
    expect(bot.state.chapter.papers[0]!.status).toBe('fixed');
    expect(bot.state.layers[0]!.debts).toEqual([
      expect.objectContaining({ kind: 'release_darkness', fromChapter: 'mine', data: { amount: 1 } }),
    ]);
    expect(bot.state.layers[0]!.orthodox).toBe(true);
    expect(bot.state.layers[0]!.anecdote).toBeTruthy();
    expect(bot.state.layers[0]!.diary).toBe('아빠가 갱도에서 밤 한 줌을 새장에 담아 왔다.');
    expect(bot.state.layers[0]!.resourcesAfter).toEqual({ embers: 2 });

    bot.act('future', 'advance');
    expect(bot.state.chapter.id).toBe('belfry');
    bot.expectFail('future', 'reviewPaper', { paperId: pid }, 'already_fixed');
    bot.expectFail('future', 'submitPaper', { paperId: pid }, 'already_fixed');
    bot.expectFail(
      'future',
      'draftPaper',
      { paperId: pid, artifactId: 'plate', rawText: '', title: '', meaning: null, citedEvidenceIds: [] },
      'already_fixed',
    );
    bot.expectFail('past', 'pressGate', { choice: '1' }, 'no_function');
    expect(fixedCount()).toBe(1);
    expect(Object.keys(bot.state.rewards)).toEqual(['gate.mine']);
  });

  it('빛새 경로 고착: burn_mark 빚, 불씨 차감 기록', () => {
    const bot = new Bot(32);
    playMine(bot, 'B');
    const l = bot.state.layers[0]!;
    expect(l.functionId).toBe('fire_spirit');
    expect(l.debts[0]).toMatchObject({ kind: 'burn_mark', data: { symbol: bot.state.secrets.mark } });
    expect(l.resourcesAfter).toEqual({ embers: 1 });
    expect(l.facilitiesUsed).toEqual(expect.arrayContaining(['화로', '갈림길 바닥 표식', '발판 관문']));
    expect(l.events.map((e) => e.kind)).toEqual(['emberTaken', 'birdFlew', 'markRevealed', 'gateOpened']);
  });

  it('틀린 발판·틀린 레버는 gate_locked + 이유, 상태 불변', () => {
    const bot = new Bot(33);
    mineToTrial(bot, 'A');
    bot.walkTo(`plat_${bot.state.secrets.mark}`);
    expect(bot.expectFail('past', 'pressGate', {}, 'gate_locked')).toContain('표식');
    bot.walkTo('crossroads');
    bot.useFn('capture', 'crossroads');
    const wrong = (['tri', 'cir', 'sq'] as const).find((m) => m !== bot.state.secrets.mark)!;
    bot.walkTo(`plat_${wrong}`);
    expect(bot.expectFail('past', 'pressGate', {}, 'gate_locked')).toContain('꿈쩍');
    bot.walkTo('crossroads');
    expect(bot.expectFail('past', 'pressGate', {}, 'gate_locked')).toContain('발판 위');
    bot.expectFail('past', 'pressGate', { choice: '1' }, 'invalid_payload');
  });
});

describe('빚 회수 (§6)와 이월 참조 (§3)', () => {
  it('어둠 경로: 2장 진입 시 새장 이월(어둠 1) + release_darkness 빚, 관문 전 회수 필수', () => {
    const bot = toBelfry(41, 'A');
    const ch = bot.state.chapter;
    expect(ch.artifacts.cage).toMatchObject({ excavated: true, carriedFrom: 'mine', state: { darkness: 1 } });
    expect(ch.artifacts.cage!.traces.every((t) => t.source === 'carryover')).toBe(true);
    expect(ch.artifacts.cage!.traces.some((t) => t.key === 'dark_residue@inner')).toBe(true);
    expect(ch.artifacts.brick).toBeUndefined();
    expect(ch.world.position).toBe('yard');
    expect(ch.world.resources).toEqual({});
    expect(ch.debts).toHaveLength(1);
    expect(ch.debts[0]).toMatchObject({ status: 'open', debt: { kind: 'release_darkness' } });
    expect(bot.past().hand.find((h) => h.id === 'cage')!.contents).toEqual([{ kind: 'darkness', label: '담긴 어둠', amount: 1 }]);
    // 이월 유물로는 새 논문 불가
    bot.act('past', 'makeTrace', { actionId: 'polishInner' });
    bot.walkTo('window');
    bot.act('past', 'placeOnStand');
    bot.expectFail('future', 'draftPaper', { artifactId: 'cage', rawText: '', title: '', meaning: null, citedEvidenceIds: [] }, 'paper_locked');
    bot.expectFail('past', 'makeTrace', { actionId: 'rubWickInner' }, 'invalid_payload');
  });

  it('시험 중 방출 → 되감기 → 빚 다시 열림·검은 띠 사라짐 → 다른 칸에서 다시 방출(지속 어둠)', () => {
    const bot = toBelfry(42, 'A');
    belfryToTrial(bot, 'D', { releaseInTrial: true });
    // 창턱(햇빛)에서 방출 → 잠깐의 밤
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' });
    let ch = bot.state.chapter;
    expect(ch.debts[0]!.status).toBe('resolved');
    expect(ch.debts[0]!.resolution).toEqual({ node: 'window', lighting: 'sun' });
    expect(ch.world.nodes.window!.darkness).toBe(0);
    const band = ch.artifacts.plate!.contexts.find((c) => c.key === 'ctx.belfry.black_band')!;
    expect(band.label).toBe('같은 층 남쪽 창턱 자리에서 한낮의 그을음 없는 검은 띠');
    bot.expectFail('past', 'resolveDebt', { op: 'releaseDarkness' }, 'invalid_payload');
    bot.act('past', 'resetTrial');
    ch = bot.state.chapter;
    expect(ch.debts[0]!.status).toBe('open');
    expect(ch.artifacts.cage!.state.darkness).toBe(1);
    expect(ch.artifacts.plate!.contexts.some((c) => c.key === 'ctx.belfry.black_band')).toBe(false);
    // 계단(dim)에서 방출 → 그 칸은 지속 어둠. 반사는 막히지 않는다
    bot.walkTo('stair');
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' });
    ch = bot.state.chapter;
    expect(ch.world.nodes.stair!.darkness).toBe(1);
    expect(ch.artifacts.plate!.contexts.find((c) => c.key === 'ctx.belfry.black_band')!.label).toContain('나선 계단');
    bot.expectFail('past', 'useFunction', { op: 'reflect', target: 'bellroom' }, 'not_here'); // 계단엔 햇빛이 없다(충전 소모 없음)
    expect(ch.grant!.chargesLeft).toBe(2);
    bot.walkTo('window');
    bot.useFn('reflect', 'slit');
    bot.walkTo('levers');
    bot.act('past', 'pressGate', { choice: bot.state.secrets.latch });
    const l = bot.state.layers[1]!;
    expect(l.resolvedDebts[0]!.resolution).toEqual({ node: 'stair', lighting: 'dim' });
    expect(bot.state.layers[0]!.debts).toHaveLength(1); // 이전 지층 기록은 그대로
  });

  it('미래는 청동판 출토 맥락에서 검은 띠(이전 결과의 실제 참조)를 조사할 수 있다', () => {
    const bot = toBelfry(43, 'A');
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' }); // 마당 — 청동판 출토 전
    expect(bot.state.chapter.artifacts.plate!.contexts).toHaveLength(1);
    bot.walkTo('bellroom');
    bot.act('past', 'makeTrace', { actionId: 'hangAndStrike' });
    expect(bot.state.chapter.artifacts.plate!.state.hung).toBe(true);
    bot.act('past', 'placeOnStand');
    bot.act('future', 'investigate', { artifactId: 'plate', partId: 'site' });
    const ev = bot.future().evidence.filter((e) => e.partId === 'site');
    expect(ev.map((e) => e.key).sort()).toEqual(['ctx.belfry.black_band', 'ctx.belfry.frame']);
    expect(ev.find((e) => e.key === 'ctx.belfry.black_band')!.label).toContain('종루 마당');
  });

  it('빛새 경로: 탄 자국 벽돌 등장, 가리키는 면 조사로 회수(다른 면은 특이 사항 없음), 되감기로 취소되지 않음', () => {
    const bot = toBelfry(44, 'B');
    const ch = bot.state.chapter;
    const mark = bot.state.secrets.mark;
    const face = { tri: 'east', cir: 'north', sq: 'west' }[mark];
    const faceName = { east: '동쪽', north: '북쪽', west: '서쪽' }[face];
    const markName = { tri: '세모', cir: '동그라미', sq: '네모' }[mark];
    expect(ch.artifacts.cage!.state.darkness ?? 0).toBe(0);
    const brick = ch.artifacts.brick!;
    expect(brick.excavated).toBe(true);
    expect(brick.traces[0]).toMatchObject({ key: 'burn_arrow@top', partId: 'top', label: `화살 모양 탄 자국 — ${faceName} 면을 가리킨다` });
    expect(brick.contexts[0]).toMatchObject({ key: 'ctx.brick.flight', partId: face });
    expect(brick.contexts[0]!.label).toBe(`그을린 깃털 자국과 갱도 갈림길 흙 — 1장의 빛새가 ${markName} 표식을 비추고 이 벽돌을 스쳐 날아갔다`);
    expect(bot.past().map.nodes.find((n) => n.id === 'yard')!.features.some((f) => f.tag === 'burnt_brick')).toBe(true);
    expect(bot.find('past', 'resolveDebt')).toBeUndefined();

    belfryToTrial(bot, 'C', {}); // 벽돌 전 부위 조사 → 회수
    expect(bot.state.chapter.debts[0]!.status).toBe('resolved');
    expect(bot.state.chapter.debts[0]!.resolution).toEqual({ face });
    bot.act('past', 'resetTrial');
    expect(bot.state.chapter.debts[0]!.status).toBe('resolved');

    // 다른 면만 조사하면 회수되지 않는다
    const b2 = toBelfry(44, 'B');
    b2.act('past', 'makeTrace', { actionId: 'polishInner' });
    b2.walkTo('window');
    b2.act('past', 'placeOnStand');
    const other = ['east', 'north', 'west'].find((f) => f !== face)!;
    b2.act('future', 'investigate', { artifactId: 'brick', partId: other });
    expect(b2.state.chapter.debts[0]!.status).toBe('open');
    expect(b2.state.chapter.feedFuture[b2.state.chapter.feedFuture.length - 1]!.text).toContain('특이 사항 없음');
    b2.expectFail('future', 'draftPaper', { artifactId: 'brick', rawText: '', title: '', meaning: null, citedEvidenceIds: [] }, 'paper_locked');
  });

  it('3장: 청동판 이월(2장 시험 흔적 포함 — 다음 층의 증거)', () => {
    for (const r of ['C', 'D'] as const) {
      const bot = toGarden(45, r);
      const ch = bot.state.chapter;
      expect(ch.id).toBe('garden');
      expect(ch.world.resources).toEqual({ well_water: 3 });
      expect(ch.debts).toEqual([]);
      expect(ch.artifacts.cage).toBeUndefined();
      const plate = ch.artifacts.plate!;
      expect(plate).toMatchObject({ excavated: true, carriedFrom: 'belfry' });
      const key = r === 'C' ? 'vibration@rim' : 'light_mark@inner';
      const tr = plate.traces.find((t) => t.key === key)!;
      expect(tr.source).toBe('carryover');
      expect(tr.chapterId).toBe('belfry');
      expect(plate.contexts.some((c) => c.key === 'ctx.belfry.black_band')).toBe(true);
      // 미래가 이월 청동판의 흔적을 조사해 볼 수 있다
      bot.act('future', 'investigate', { artifactId: 'plate', partId: tr.partId });
      expect(bot.future().evidence.some((e) => e.id === tr.id && e.present && e.chapterId === 'belfry')).toBe(true);
      expect(bot.future().museum.find((m) => m.id === 'plate')!.name).toBe('고리 달린 청동판');
    }
  });

  it('3장 관문은 맞는 기둥에서만, 2장 기능으로 마지막 신호', () => {
    const bot = toGarden(46, 'C');
    gardenToTrial(bot, 'F');
    bot.useFn('filter', 'channel');
    bot.walkTo('tower');
    const posts = bot.state.secrets.posts;
    const right = (Object.keys(posts) as (keyof typeof posts)[]).find((d) => posts[d] === bot.state.secrets.pattern)!;
    for (const d of ['east', 'west', 'north'] as const) {
      if (d !== right) expect(bot.expectFail('past', 'pressGate', { choice: d }, 'gate_locked')).toContain('문양');
    }
    bot.expectFail('past', 'pressGate', { choice: 'south' }, 'invalid_payload');
    bot.act('past', 'pressGate', { choice: right });
    expect(bot.state.phase).toBe('ended');
    const ev = bot.state.layers[2]!.events.at(-1)!;
    expect(ev.text).toContain('청동판을 신호대에 매달아 울린다');
  });
});

describe('미래 논문 (§9)', () => {
  it('기준 문장 정확 입력 → 자동 채택, 두 해석이면 고르게 둔다, 해석 불가 문장은 제목으로 보존', () => {
    const bot = new Bot(51);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('furnace');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const p1 = bot.draft({ rawText: '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다', keys: ['cage.form.latched_hollow'] });
    const paper1 = bot.state.chapter.papers.find((p) => p.id === p1)!;
    expect(paper1.meaningSource).toBe('auto');
    expect(paper1.meaning).toEqual({ artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' });
    expect(paper1.parse.candidates[0]!.functionId).toBe('fire_spirit');

    const p2 = bot.draft({ rawText: '새장에 어둠과 불씨를 담아 다녔다', keys: [] });
    const paper2 = bot.state.chapter.papers.find((p) => p.id === p2)!;
    expect(paper2.parse.candidates.length).toBeGreaterThanOrEqual(2);
    expect(paper2.meaning).toBeNull();
    expect(paper2.meaningSource).toBeNull();

    const p3 = bot.draft({ rawText: '푸른 노래가 흘렀다', keys: [] });
    const paper3 = bot.state.chapter.papers.find((p) => p.id === p3)!;
    expect(paper3.parse.unknown).toBe(true);
    expect(paper3.title).toBe('푸른 노래가 흘렀다');
    expect(paper3.meaning).toBeNull();

    // 타일로 직접 확정
    const p4 = bot.draft({ meaning: { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' }, keys: [] });
    expect(bot.state.chapter.papers.find((p) => p.id === p4)!.meaningSource).toBe('tiles');
    expect(bot.state.phase).toBe('review');
  });

  it('바깥 그을음만 남기면 어떤 논문도 승인 불가, 안쪽을 추가로 문지르면 승인 가능', () => {
    const bot = new Bot(52);
    bot.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const allIds = bot.future().evidence.map((e) => e.id);
    const meanings = [
      { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' },
      { artifact: 'cage', action: 'hide', target: 'darkness', trigger: 'on_night' },
      { artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' },
      { artifact: 'cage', action: 'contain', target: 'fire_spirit', trigger: 'on_open' },
    ] as const;
    for (const m of meanings) {
      const r = bot.send('future', 'draftPaper', { artifactId: 'cage', rawText: '', title: '', meaning: m, citedEvidenceIds: allIds });
      expect(r.ok).toBe(true);
      const pid = bot.state.chapter.papers.at(-1)!.id;
      bot.review(pid);
      const paper = bot.state.chapter.papers.at(-1)!;
      expect(paper.review!.verdict).toBe('rejected');
      expect(paper.status).toBe('ritual');
    }
    for (const sentence of ['광부들은 이 새장에 어둠을 잡아두었다', '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다']) {
      const pid = bot.draft({ rawText: sentence, keys: ['cage.form.latched_hollow', 'soot@outer', 'ctx.mine.crossroads'] });
      bot.review(pid);
      const paper = bot.state.chapter.papers.find((p) => p.id === pid)!;
      expect(paper.review!.verdict).toBe('rejected');
      const outerId = bot.evidenceIds(['soot@outer'])[0]!;
      const outerLine = paper.review!.usedEvidence.find((u) => u.id === outerId);
      expect(outerLine?.role).toBe('neutral');
      expect(outerLine?.note).toContain('바깥 흔적은 안쪽 잔여물 근거가 될 수 없다');
    }
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.act('future', 'investigate', { artifactId: 'cage', partId: 'inner' });
    const pid = bot.draft({ rawText: '광부들은 이 새장에 어둠을 잡아두었다', keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'] });
    bot.review(pid);
    expect(bot.state.chapter.papers.find((p) => p.id === pid)!.review!.verdict).toBe('approved');
    bot.submit(pid);
    expect(bot.state.phase).toBe('trial');
  });

  it('다른 유물(이월 새장)의 기능으로는 이 지층 논문이 승인되지 않는다', () => {
    const bot = toBelfry(54, 'A');
    bot.act('past', 'resolveDebt', { op: 'releaseDarkness' });
    bot.act('past', 'makeTrace', { actionId: 'polishInner' });
    bot.walkTo('window');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    bot.investigateAll('plate');
    const pid = bot.draft({
      meaning: { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' },
      keys: ['cage.form.latched_hollow', 'soot@inner', 'plate.form.flat', 'polish@inner'],
    });
    expect(bot.state.chapter.papers[0]!.artifactId).toBe('plate');
    bot.review(pid);
    const paper = bot.state.chapter.papers[0]!;
    expect(paper.review!.verdict).toBe('rejected');
    expect(paper.status).toBe('ritual');
    bot.expectFail('future', 'submitPaper', { paperId: pid }, 'not_approved');
  });

  it('신호는 최근 12개만, 과거에게 아이콘+동사만', () => {
    const bot = new Bot(53);
    for (let i = 0; i < 15; i++) bot.act('future', 'sendHint', { hintId: i % 2 ? 'rub' : 'open' });
    expect(bot.state.chapter.hints).toHaveLength(12);
    expect(bot.state.chapter.hints.at(-1)!.id).toBe('hint.15');
    const hv = bot.past().hints.at(-1)!;
    expect(hv).toMatchObject({ hintId: 'open', icon: '⊐', label: '열기' });
  });
});
