/**
 * [적대적 검토 · review-game] 엔진 규칙 — 막힘(softlock)·행동 목록 불일치 재현 + 명세 규칙 전수 확인
 */
import { describe, expect, it } from 'vitest';
import {
  CHAPTERS,
  FUNCTIONS,
  applyCommand,
  listActions,
  type GameCommand,
  type GameState,
  type PastView,
} from '../src/index.ts';
import { Bot, seedWhere } from './helpers/bot.ts';
import { BELFRY_MEANING, MINE_SENTENCE, belfryToTrial, mineToTrial, playBelfry, playGarden, playMine } from './helpers/routes.ts';

const KEYS_A = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];

/** 같은 흔적 동작을 n 번 시도(거부돼도 계속) */
function spam(bot: Bot, actionId: string, n: number): number {
  let ok = 0;
  for (let i = 0; i < n; i++) if (bot.send('past', 'makeTrace', { actionId }).ok) ok++;
  return ok;
}

function toPlatform(bot: Bot): void {
  bot.walkTo(`plat_${bot.state.secrets.mark}`);
  bot.act('past', 'pressGate', {});
}

describe('review · 흔적 상한이 게임을 영구히 막지 않는다', () => {
  it('바깥 문지르기를 40번 눌러도 안쪽 흔적은 남길 수 있다(필수 근거를 잃지 않는다)', () => {
    const bot = new Bot(11);
    spam(bot, 'rubWickOuter', 40);
    const r = bot.send('past', 'makeTrace', { actionId: 'rubWickInner' });
    expect(r.ok, r.ok ? '' : `${r.code} ${r.message}`).toBe(true);
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const pid = bot.draft({ rawText: MINE_SENTENCE.A, keys: KEYS_A });
    bot.reviewAndSubmit(pid);
    bot.useFn('capture', 'crossroads');
    toPlatform(bot);
    expect(bot.state.phase).toBe('gate');
  });

  for (const route of ['A', 'B'] as const) {
    it(`안쪽 문지르기를 40번 눌러도 시험 중 기능(${route === 'A' ? '어둠 담기' : '불의 혼'})은 쓸 수 있고, 되감기·가설 수정 뒤에도 된다`, () => {
      const bot = new Bot(12);
      spam(bot, 'rubWickInner', 40);
      // mineToTrial 은 첫 흔적을 다시 남긴다 — 상한에 걸려도 진행은 막히지 않아야 한다
      bot.walkTo(route === 'A' ? 'crossroads' : 'furnace');
      bot.act('past', 'placeOnStand');
      bot.investigateAll('cage');
      const ctx = route === 'A' ? 'ctx.mine.crossroads' : 'ctx.mine.furnace';
      const pid = bot.draft({ rawText: MINE_SENTENCE[route], keys: ['cage.form.latched_hollow', 'soot@inner', ctx] });
      bot.reviewAndSubmit(pid);
      const use = () => {
        if (route === 'A') bot.useFn('capture', 'crossroads');
        else {
          bot.useFn('takeEmber');
          bot.walkTo('crossroads');
          bot.useFn('releaseBird');
        }
      };
      use();
      bot.act('past', 'resetTrial');
      // 시험 중 흔적을 더 남겨도(상한까지) 기능은 막히지 않는다
      spam(bot, 'rubWickOuter', 40);
      use();
      bot.act('future', 'requestRevision');
      bot.act('future', 'investigate', { artifactId: 'cage', partId: 'inner' });
      bot.reviewAndSubmit(pid);
      use();
      toPlatform(bot);
      expect(bot.state.phase).toBe('gate');
    });
  }

  for (const route of ['C', 'D'] as const) {
    it(`2장 ${route === 'C' ? '공명' : '반사'}: 흔적 동작을 40번씩 눌러도 시험 기능의 흔적(진동·빛 자국)이 남고 관문이 열린다`, () => {
      const bot = new Bot(13);
      playMine(bot, 'B');
      bot.act('past', 'advance');
      bot.walkTo('bellroom');
      spam(bot, 'hangAndStrike', 40);
      spam(bot, 'polishInner', 40);
      bot.walkTo(route === 'C' ? 'bellroom' : 'window');
      bot.act('past', 'placeOnStand');
      bot.investigateAll('plate');
      bot.investigateAll('brick');
      const keys = route === 'C' ? ['plate.form.loop', 'rim_strike@rim'] : ['plate.form.flat', 'polish@inner'];
      const pid = bot.draft({ meaning: BELFRY_MEANING[route], keys });
      bot.reviewAndSubmit(pid);
      if (route === 'C') bot.useFn('resonate');
      else bot.useFn('reflect', 'slit');
      expect(bot.state.chapter.world.revealed.latch).toBe(bot.state.secrets.latch);
      const want = route === 'C' ? 'vibration@rim' : 'light_mark@inner';
      expect(bot.state.chapter.artifacts.plate!.traces.some((t) => t.key === want)).toBe(true);
      bot.walkTo('levers');
      bot.act('past', 'pressGate', { choice: bot.state.secrets.latch });
      expect(bot.state.phase).toBe('gate');
    });
  }

  it('흔적 수는 유계다(상태 크기 보호): 동작마다 200번 눌러도 유물 흔적은 상한 이하', () => {
    const bot = new Bot(14);
    spam(bot, 'rubWickInner', 200);
    spam(bot, 'rubWickOuter', 200);
    expect(bot.state.chapter.artifacts.cage!.traces.length).toBeLessThanOrEqual(30);
    // 거부된 시도는 상태를 바꾸지 않고, 행동 목록에도 비활성 + 이유로 보인다
    const a = listActions(bot.state, 'past').find((x) => x.type === 'makeTrace' && x.payload.actionId === 'rubWickInner')!;
    expect(a.enabled).toBe(false);
    expect(a.reason).toBeTruthy();
  });
});

describe('review · 행동 목록(listActions) — 논문 수 상한', () => {
  it('한 지층에 논문 12편이면 새 논문 템플릿은 비활성 + 이유, 기존 논문 고쳐 쓰기는 된다', () => {
    const bot = new Bot(15);
    bot.walkTo('furnace');
    bot.act('past', 'placeOnStand');
    for (let i = 0; i < 12; i++) {
      const tpl = bot.find('future', 'draftPaper')!;
      expect(tpl.enabled).toBe(true);
      expect(bot.send('future', 'draftPaper', tpl.payload).ok).toBe(true);
    }
    const tpl = bot.find('future', 'draftPaper')!;
    const r = applyCommand(bot.state, 'future', { type: 'draftPaper', payload: tpl.payload } as GameCommand);
    expect(r.ok).toBe(false);
    expect(tpl.enabled).toBe(false);
    expect(tpl.reason).toContain('12편');
    // 고쳐 쓰기는 가능
    expect(bot.send('future', 'draftPaper', { ...tpl.payload, paperId: 'paper.3', rawText: MINE_SENTENCE.B }).ok).toBe(true);
  });
});

describe('review · 명세 규칙 확인', () => {
  it('되감기는 흔적·맥락·지층 버전·자원·내용물·드러난 값을 당시로 복원하고, 같은 빚을 여러 번 적립할 수 없다', () => {
    const bot = new Bot(16);
    mineToTrial(bot, 'A');
    const cage0 = structuredClone(bot.state.chapter.artifacts.cage!);
    const world0 = structuredClone(bot.state.chapter.world);
    for (let i = 0; i < 3; i++) {
      bot.useFn('capture', 'crossroads');
      bot.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
      expect(bot.state.chapter.artifacts.cage!.version).toBeGreaterThan(cage0.version);
      bot.act('past', 'resetTrial');
      const c = bot.state.chapter.artifacts.cage!;
      expect(c.version).toBe(cage0.version);
      expect(c.traces).toEqual(cage0.traces);
      expect(c.contexts).toEqual(cage0.contexts);
      expect(c.stamp).toBeGreaterThan(cage0.stamp);
      expect(bot.state.chapter.world).toEqual(world0);
    }
    bot.useFn('capture', 'crossroads');
    toPlatform(bot);
    const layer = bot.state.layers[0]!;
    expect(layer.debts).toEqual([expect.objectContaining({ kind: 'release_darkness', data: { amount: 1 } })]);
    expect(layer.events.filter((e) => e.kind === 'capture')).toHaveLength(1);
    expect(Object.keys(bot.state.rewards)).toEqual(['gate.mine']);
  });

  it('완료 보상은 관문 ID당 한 번 — 다시 누르기·되감기·가설 수정·재전송으로 늘지 않는다', () => {
    const bot = new Bot(17);
    playMine(bot, 'B', { wrong: true });
    const before = JSON.stringify(bot.state);
    for (const role of ['past', 'future'] as const) {
      for (const [type, payload] of [
        ['pressGate', {}],
        ['resetTrial', {}],
        ['requestRevision', {}],
        ['submitPaper', { paperId: bot.state.layers[0]!.paper.id }],
        ['reviewPaper', { paperId: bot.state.layers[0]!.paper.id }],
        ['draftPaper', { paperId: bot.state.layers[0]!.paper.id, artifactId: 'cage', rawText: '만능', title: '', meaning: null, citedEvidenceIds: [] }],
      ] as const) {
        const r = applyCommand(bot.state, role, { type, payload } as unknown as GameCommand);
        expect(r.ok, `${role} ${type}`).toBe(false);
      }
    }
    expect(JSON.stringify(bot.state)).toBe(before);
    expect(bot.state.exhibits.filter((x) => x.status === 'fixed')).toHaveLength(1);
  });

  it('관문 통과 뒤 이전 지층 기록(결말·빚·논문)은 끝까지 바뀌지 않는다', () => {
    const bot = new Bot(18);
    playMine(bot, 'A');
    const mineLayer = JSON.stringify(bot.state.layers[0]);
    const minePaper = bot.state.layers[0]!.paper.id;
    bot.act('past', 'advance');
    for (const type of ['reviewPaper', 'submitPaper'] as const) {
      const r = applyCommand(bot.state, 'future', { type, payload: { paperId: minePaper } } as GameCommand);
      expect(r.ok === false && r.code).toBe('already_fixed');
    }
    playBelfry(bot, 'D', { releaseAt: 'stair', wrong: true });
    expect(JSON.stringify(bot.state.layers[0])).toBe(mineLayer);
    const belfryLayer = JSON.stringify(bot.state.layers[1]);
    bot.act('future', 'advance');
    playGarden(bot, 'F', { wrong: true });
    expect(JSON.stringify(bot.state.layers[0])).toBe(mineLayer);
    expect(JSON.stringify(bot.state.layers[1])).toBe(belfryLayer);
  });

  // 2장 어둠 빚: 어느 칸에서 풀어도(시험 전·시험 중) 공명·반사 어느 경로도 막히지 않고, '정오에 잠깐 밤이 왔다'는 햇빛 칸에서만
  const BELFRY_NODES = CHAPTERS.belfry.nodes.map((n) => n.id);
  for (const node of BELFRY_NODES) {
    for (const route of ['C', 'D'] as const) {
      for (const inTrial of [false, true]) {
        it(`어둠 빚을 ${node}에서 ${inTrial ? '시험 중' : '시험 전'} 풀어도 ${route} 경로가 막히지 않는다`, () => {
          const bot = new Bot(seedWhere((s) => s.latch === '3'));
          playMine(bot, 'A');
          bot.act('past', 'advance');
          playBelfry(bot, route, { releaseAt: node, releaseInTrial: inTrial, wrong: true });
          bot.act('past', 'advance');
          playGarden(bot, 'E');
          const cat = (bot.past() as PastView).catalog!;
          const sun = CHAPTERS.belfry.nodes.find((n) => n.id === node)!.lighting === 'sun';
          expect(JSON.stringify(cat).includes('정오에 잠깐 밤이 왔다')).toBe(sun);
          // 이전 결과의 실제 참조: 청동판 출토 맥락의 검은 띠
          const plateCtx = bot.state.layers[1]!;
          expect(plateCtx.resolvedDebts[0]!.resolution).toMatchObject({ node });
        });
      }
    }
  }

  it('빛새 경로: 벽돌 읽기는 시험 중·시험 전 언제나 가능하고, 되감아도 회수 상태가 유지된다', () => {
    const bot = new Bot(19);
    playMine(bot, 'B');
    bot.act('future', 'advance');
    belfryToTrial(bot, 'C');
    // belfryToTrial 이 벽돌을 이미 모두 조사했다 → 회수됨. 되감기로 취소되지 않는다
    expect(bot.state.chapter.debts[0]!.status).toBe('resolved');
    bot.act('past', 'resetTrial');
    bot.act('future', 'requestRevision');
    expect(bot.state.chapter.debts[0]!.status).toBe('resolved');
  });

  it('기각은 수정 기회를 소모하지 않는다 — 30번 기각 뒤에도 같은 논문으로 승인·관문 통과', () => {
    const bot = new Bot(20);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const pid = bot.draft({ rawText: '이 새장은 만능 열쇠였다', title: '만능 열쇠였다', keys: KEYS_A });
    for (let i = 0; i < 30; i++) {
      bot.review(pid);
      expect(bot.state.chapter.papers[0]!.status).toBe('ritual');
    }
    expect(bot.state.exhibits.filter((x) => x.status === 'ritual')).toHaveLength(1);
    expect(bot.past().reviewSignal).toEqual({ state: 'ritual', label: '제의용 도구, 재검토 대기' });
    bot.draft({ paperId: pid, rawText: MINE_SENTENCE.A, title: '만능 열쇠였다', keys: KEYS_A });
    bot.reviewAndSubmit(pid);
    expect(bot.state.chapter.grant).toMatchObject({ functionId: 'dark_contain', chargesLeft: FUNCTIONS.dark_contain.charges });
    bot.useFn('capture', 'crossroads');
    toPlatform(bot);
    expect(bot.state.phase).toBe('gate');
  });

  it("금지 문장('만능 열쇠였다')은 제목을 비워 두어도 전시 제목으로 보존되고, 과거에게는 내려가지 않으며 상태를 바꾸지 못한다", () => {
    const bot = new Bot(24);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    for (const raw of ['이 새장은 만능 열쇠였다', '광부들은 이 새장으로 순간이동했다', '광부들은 이 새장으로 사람을 집으로 돌려보냈다']) {
      const pid = bot.draft({ rawText: raw, keys: KEYS_A });
      const paper = bot.state.chapter.papers.find((p) => p.id === pid)!;
      expect(paper.parse.notes.join(' ')).toContain('전시 제목으로만 보존');
      expect(paper.title).toBe(raw);
      expect(paper.meaning).toBeNull();
      bot.review(pid);
      const ex = bot.state.exhibits.find((x) => x.paperId === pid)!;
      expect(ex).toMatchObject({ title: raw, status: 'ritual', label: '제의용 도구, 재검토 대기' });
      expect(bot.state.chapter.grant).toBeNull();
      expect(JSON.stringify(bot.past())).not.toContain(raw);
    }
  });

  it('유물 버전이 오르면 제출 전 심사서는 낡음(stale) 표시 + 제출 거부(stale_review), 상태에는 reviewed 로 남는다', () => {
    const bot = new Bot(21);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    bot.investigateAll('cage');
    const pid = bot.draft({ rawText: MINE_SENTENCE.A, keys: KEYS_A });
    bot.review(pid);
    bot.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
    const pv = bot.future().papers.find((p) => p.id === pid)!;
    expect(pv).toMatchObject({ status: 'stale', reviewStale: true, canSubmit: false });
    expect(bot.state.chapter.papers[0]!.status).toBe('reviewed');
    bot.expectFail('future', 'submitPaper', { paperId: pid }, 'stale_review');
  });

  it('과거만 문을 누름 / 미래만 제출 반복 → 어느 쪽도 관문을 넘지 못한다', () => {
    // 과거만: 모든 칸에서 모든 관문 선택지
    const bot = new Bot(22);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    for (const n of CHAPTERS.mine.nodes) {
      const s: GameState = { ...structuredClone(bot.state) };
      s.chapter.world.position = n.id;
      const r = applyCommand(s, 'past', { type: 'pressGate', payload: {} } as GameCommand);
      expect(r.ok).toBe(false);
    }
    // 미래만: 과거가 흔적·배치를 하지 않으면 출토 전이라 쓸 수도 없다
    const solo = new Bot(23);
    for (let i = 0; i < 5; i++) {
      for (const a of listActions(solo.state, 'future')) {
        if (a.enabled && a.type !== 'advance') solo.send('future', a.type, a.payload);
      }
    }
    expect(solo.state.phase).toBe('explore');
    expect(solo.state.layers).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────
// 전수 표 검사 — 기능 거리·대상 규칙(§5), 근거 사전 조합만 승인(§10), 금지 표현 전수(§11)
// ─────────────────────────────────────────────────────────────

import {
  ACTION_LABELS,
  ARTIFACTS,
  TARGET_LABELS,
  TRIGGER_LABELS,
  judgePaper,
  parseSentence,
  type ArtifactId,
  type ChapterId,
  type EvidenceItem,
  type FunctionId,
  type Meaning,
} from '../src/index.ts';
import { gardenToTrial as gardenTrial } from './helpers/routes.ts';
import { ACTION_LEX, ARTIFACT_LEX, FORBIDDEN_LEX, TARGET_LEX, TRIGGER_LEX } from '../src/content/lexicon.ts';

describe('review · 기능 거리·대상 전수(§5) — 모든 위치 × 모든 대상 칸', () => {
  const TARGET_OPS = new Set(['capture', 'reflect', 'filter']);
  function trialFor(fid: FunctionId): Bot {
    const bot = new Bot(41);
    if (fid === 'dark_contain' || fid === 'fire_spirit') {
      mineToTrial(bot, fid === 'dark_contain' ? 'A' : 'B');
      return bot;
    }
    playMine(bot, 'B');
    bot.act('past', 'advance');
    if (fid === 'resonate' || fid === 'reflect') {
      belfryToTrial(bot, fid === 'resonate' ? 'C' : 'D');
      return bot;
    }
    playBelfry(bot, 'C');
    bot.act('past', 'advance');
    gardenTrial(bot, fid === 'water_carry' ? 'E' : 'F');
    return bot;
  }
  for (const fid of Object.keys(FUNCTIONS) as FunctionId[]) {
    it(`${FUNCTIONS[fid].name}: 범위 밖 대상은 out_of_range, 대상 필수 동작에 대상이 없으면 invalid_payload, 범위 안은 규칙대로`, () => {
      const bot = trialFor(fid);
      const ch = bot.state.chapter;
      const nodes = CHAPTERS[ch.id].nodes;
      const bad: string[] = [];
      for (const here of nodes) {
        const s = structuredClone(bot.state);
        s.chapter.world.position = here.id;
        for (const op of FUNCTIONS[fid].ops.map((o) => o.op)) {
          for (const t of [undefined, ...nodes.map((n) => n.id)]) {
            const payload = t === undefined ? { op } : { op, target: t };
            const r = applyCommand(s, 'past', { type: 'useFunction', payload } as GameCommand);
            const code = r.ok ? 'ok' : r.code;
            const inRange1 = t === here.id || here.neighbors.includes(t ?? '');
            let want: string | null = null;
            if (TARGET_OPS.has(op)) {
              if (t === undefined) want = 'invalid_payload';
              else if (op === 'reflect') {
                if (here.lighting !== 'sun') want = 'not_here';
                else if (t === here.id || !here.neighbors.includes(t)) want = 'out_of_range';
              } else if (!inRange1) want = 'out_of_range';
            } else if (t !== undefined && t !== here.id) want = 'out_of_range';
            if (want && code !== want) bad.push(`${here.id} ${op}→${t}: ${code} (기대 ${want})`);
            if (!want && !r.ok && r.code === 'out_of_range') bad.push(`${here.id} ${op}→${t}: 범위 안인데 out_of_range`);
            if (!r.ok && !['out_of_range', 'invalid_payload', 'not_here', 'no_resource', 'vessel_full', 'vessel_empty', 'no_charge'].includes(r.code)) {
              bad.push(`${here.id} ${op}→${t}: 예상 밖 코드 ${r.code}`);
            }
          }
        }
      }
      expect(bad.slice(0, 20)).toEqual([]);
    });
  }
});

describe('review · 근거 사전 조합만 승인(§10) — 1,792개 뜻 전수', () => {
  const CHAPTER_OF: Record<ArtifactId, ChapterId> = { cage: 'mine', plate: 'belfry', bowl: 'garden', brick: 'belfry' };
  const TRACE_KEYS: Record<ArtifactId, string[]> = {
    cage: ['soot@inner', 'soot@outer', 'dark_residue@inner', 'ember_scorch@inner'],
    plate: ['rim_strike@rim', 'polish@inner', 'vibration@rim', 'light_mark@inner'],
    bowl: ['scale@inner', 'silt@inner'],
    brick: ['burn_arrow@top'],
  };
  const CTX_KEYS: Record<ArtifactId, string[]> = {
    cage: ['ctx.mine.crossroads', 'ctx.mine.furnace'],
    plate: ['ctx.belfry.frame', 'ctx.belfry.window', 'ctx.belfry.black_band'],
    bowl: ['ctx.garden.pond', 'ctx.garden.channel'],
    brick: ['ctx.brick.flight'],
  };
  function evidenceFor(a: ArtifactId): EvidenceItem[] {
    const ch = CHAPTER_OF[a];
    const out: EvidenceItem[] = ARTIFACTS[a].staticEvidence.map((s) => ({ id: s.id, artifactId: a, partId: s.partId, kind: s.kind, key: s.key, label: s.label, chapterId: ch }));
    TRACE_KEYS[a].forEach((k, i) => out.push({ id: `tr.${a}.${i}`, artifactId: a, partId: k.split('@')[1]!, kind: 'trace', key: k, label: k, chapterId: ch }));
    CTX_KEYS[a].forEach((k, i) => out.push({ id: `ctx.${a}.${i}`, artifactId: a, partId: 'site', kind: 'context', key: k, label: k, chapterId: ch }));
    return out;
  }
  it('모든 증거를 갖춰도 승인되는 뜻은 근거 사전 조합뿐이고, 기능 ID 가 정확히 그 조합의 것이다', () => {
    let approved = 0;
    const bad: string[] = [];
    for (const artifact of Object.keys(ARTIFACTS) as ArtifactId[]) {
      const ev = evidenceFor(artifact);
      for (const action of Object.keys(ACTION_LABELS) as Meaning['action'][]) {
        for (const target of Object.keys(TARGET_LABELS) as Meaning['target'][]) {
          for (const trigger of Object.keys(TRIGGER_LABELS) as Meaning['trigger'][]) {
            const m: Meaning = { artifact, action, target, trigger };
            const want = Object.values(FUNCTIONS).find(
              (f) => f.artifact === artifact && f.actions.includes(action) && f.targets.includes(target) && f.triggers.includes(trigger),
            );
            const r = judgePaper({
              chapterId: CHAPTER_OF[artifact],
              artifactId: artifact,
              artifactStamp: 1,
              artifactVersion: 1,
              meaning: m,
              parse: null,
              citedEvidenceIds: ev.map((e) => e.id),
              evidence: ev,
              investigated: ev.map((e) => e.id),
              tick: 1,
            });
            if ((r.verdict === 'approved') !== !!want) bad.push(`${JSON.stringify(m)} → ${r.verdict}`);
            if (r.verdict === 'approved') {
              approved++;
              if (r.functionId !== want!.id) bad.push(`${JSON.stringify(m)} 기능 ${r.functionId} ≠ ${want!.id}`);
              if (!r.orthodox) bad.push(`${JSON.stringify(m)} 맥락까지 인용했는데 정설이 아님`);
            } else {
              if (r.reasons.length === 0 || r.nextActions.length === 0) bad.push(`${JSON.stringify(m)} 사유·다음 행동 없음`);
              if (r.supportedActions.length > 0 && !want) bad.push(`${JSON.stringify(m)} 사전 밖인데 지지한 작용이 있음`);
            }
          }
        }
      }
    }
    expect(bad.slice(0, 20)).toEqual([]);
    // 사전 조합 수와 일치
    const dict = Object.values(FUNCTIONS).reduce((n, f) => n + f.actions.length * f.targets.length * f.triggers.length, 0);
    expect(approved).toBe(dict);
  });

  it('각 기능: 형태만·흔적만·맥락만·형태+맥락·같은 ID 두 번 → 기각, 형태+흔적 → 승인, +관련 맥락 → 정설', () => {
    for (const f of Object.values(FUNCTIONS)) {
      const ev = evidenceFor(f.artifact);
      const form = ev.find((e) => e.kind === 'form' && f.requiredForm.includes(e.key))!;
      const tr = ev.find((e) => e.kind === 'trace' && (f.requiredTrace as string[]).includes(e.key))!;
      const ctx = ev.find((e) => e.kind === 'context' && f.orthodoxContext.includes(e.key))!;
      const m: Meaning = { artifact: f.artifact, action: f.actions[0]!, target: f.targets[0]!, trigger: f.defaultTrigger };
      const judge = (ids: string[]) =>
        judgePaper({ chapterId: CHAPTER_OF[f.artifact], artifactId: f.artifact, artifactStamp: 1, artifactVersion: 1, meaning: m, parse: null, citedEvidenceIds: ids, evidence: ev, investigated: ev.map((e) => e.id), tick: 1 });
      for (const ids of [[form.id], [tr.id], [ctx.id], [form.id, ctx.id], [form.id, tr.id, tr.id], [form.id, form.id, tr.id]]) {
        expect(judge(ids).verdict, `${f.id} ${ids.join(',')}`).toBe('rejected');
      }
      expect(judge([form.id, ctx.id]).reasons).toContain('장소만으로 동적 흔적을 대신할 수 없다');
      const dup = judge([form.id, tr.id, tr.id]);
      expect(dup.usedEvidence.filter((l) => l.role === 'trace')).toHaveLength(1);
      expect(dup.usedEvidence[2]).toMatchObject({ role: 'invalid', note: '같은 증거를 두 번 셀 수 없다' });
      expect(judge([form.id, tr.id])).toMatchObject({ verdict: 'approved', functionId: f.id, orthodox: false });
      expect(judge([form.id, tr.id, ctx.id])).toMatchObject({ verdict: 'approved', functionId: f.id, orthodox: true });
    }
  });

  it('바깥 그을음은 안쪽 잔여물 근거가 될 수 없다(두 새장 기능 모두)', () => {
    for (const fid of ['dark_contain', 'fire_spirit'] as const) {
      const f = FUNCTIONS[fid];
      const ev = evidenceFor('cage');
      const m: Meaning = { artifact: 'cage', action: f.actions[0]!, target: f.targets[0]!, trigger: f.defaultTrigger };
      const out = ev.find((e) => e.key === 'soot@outer')!;
      const r = judgePaper({ chapterId: 'mine', artifactId: 'cage', artifactStamp: 1, artifactVersion: 1, meaning: m, parse: null, citedEvidenceIds: ['cage.latch.form', out.id], evidence: ev, investigated: ev.map((e) => e.id), tick: 1 });
      expect(r.verdict).toBe('rejected');
      expect(r.usedEvidence[1]).toMatchObject({ role: 'neutral', note: '바깥 흔적은 안쪽 잔여물 근거가 될 수 없다' });
      expect(r.missing.some((x) => x.kind === 'trace')).toBe(true);
    }
  });
});

describe('review · 금지 표현 전수(§11) — 사전의 모든 금지 표면형이 후보를 막는다', () => {
  it('금지 사전의 표면형마다 문장에 넣으면 해당 범주로 감지되고 후보가 없다', () => {
    const bad: string[] = [];
    for (const entry of FORBIDDEN_LEX) {
      for (const form of entry.forms) {
        // [4차 후속] 앞 문맥(before)이 있어야 하는 표면형(사람 + 수량 + 의 목숨)은 그 문맥의 예시를 앞에 붙인다.
        // 예시가 문맥 조건을 실제로 만족하는지도 함께 본다(다른 before 표면형이 생기면 여기서 드러난다).
        const lead = form.before ? '아이 하나의 ' : '';
        if (form.before && !form.before.test(`광부들은 이 새장으로 ${lead.trimEnd()}`)) bad.push(`${entry.category}: ${form.s} (문맥 예시 불일치)`);
        const w = lead + form.s;
        const sentence =
          entry.category === 'person' ? `광부들은 이 새장으로 ${w}를 어둠에 담아 두었다` : `광부들은 이 새장으로 ${w} 어둠을 담아 두었다`;
        const r = parseSentence(sentence, { chapterId: 'mine', defaultArtifact: 'cage' });
        if (!r.forbidden.some((f) => f.category === entry.category) || r.candidates.length > 0) bad.push(`${entry.category}: ${w}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('뜻 슬롯 사전·타일·기능 표 어디에도 사람·출구·승리·무한·순간이동·열쇠 낱말이 없다', () => {
    const banned = ['사람', '출구', '승리', '탈출', '무한', '만능', '순간이동', '텔레포트', '열쇠', '영원'];
    const slotForms = [...ARTIFACT_LEX, ...ACTION_LEX, ...TARGET_LEX, ...TRIGGER_LEX].flatMap((e) => e.forms.map((f) => f.s));
    const tiles = Object.values(CHAPTERS).flatMap((c) => [...c.tiles.actions, ...c.tiles.targets, ...c.tiles.triggers, ...c.tiles.artifacts].map((t) => `${t.value} ${t.label}`));
    const fnText = Object.values(FUNCTIONS).flatMap((f) => [...f.actions, ...f.targets, ...f.triggers, f.targetsLabel, ...f.ops.map((o) => `${o.label} ${o.hint}`)]);
    for (const s of [...slotForms, ...tiles, ...fnText]) for (const b of banned) expect(s, s).not.toContain(b);
  });
});
