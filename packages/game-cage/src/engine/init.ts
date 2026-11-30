/**
 * 장 초기화 — createInitialState / advance (DESIGN §3)
 */
import {
  CHAPTER_ORDER,
  GAME_ID,
  STATE_SCHEMA,
  type Artifact,
  type ArtifactId,
  type ChapterId,
  type ChapterState,
  type DebtState,
  type GameState,
  type LayerRecord,
  type WorldState,
} from '../contract.ts';
import { CHAPTERS } from '../content/chapters.ts';
import { BURN_ARROW_FACE } from '../content/artifacts.ts';
import { DIRECTION_LABELS, MARK_LABELS } from '../content/labels.ts';
import { drawSecrets } from './rng.ts';

const INITIAL_RESOURCES: Record<ChapterId, Record<string, number>> = {
  mine: { embers: 2 },
  belfry: {},
  garden: { well_water: 3 },
};

export function initialResources(id: ChapterId): Record<string, number> {
  return { ...INITIAL_RESOURCES[id] };
}

function freshWorld(id: ChapterId): WorldState {
  const def = CHAPTERS[id];
  const nodes: WorldState['nodes'] = {};
  for (const n of def.nodes) nodes[n.id] = { darkness: n.darkness ?? 0, flags: {} };
  return {
    position: def.start,
    nodes,
    resources: initialResources(id),
    vessel: {},
    revealed: {},
    facilitiesUsed: [],
  };
}

function freshArtifact(id: ArtifactId): Artifact {
  return {
    id,
    version: 1,
    stamp: 1,
    excavated: false,
    placedAt: null,
    traces: [],
    contexts: [],
    state: {},
  };
}

/** 이월 유물: 이전 장 유물을 복사해 전시실에 바로 보이게 한다(읽기 전용 증거) */
function carryArtifact(prev: Artifact, from: ChapterId): Artifact {
  const a = structuredClone(prev);
  a.excavated = true;
  a.carriedFrom = from;
  a.state = {};
  a.traces = a.traces.map((t) => ({ ...t, source: 'carryover' as const }));
  return a;
}

/**
 * 장 상태 만들기. prevChapter/prevLayer 는 advance 때만(이월 유물·빚 회수 사건).
 * counters 를 쓰므로 state 를 제자리 변경한다(호출자는 복제본을 넘길 것).
 */
export function buildChapter(
  state: GameState,
  id: ChapterId,
  prevChapter: ChapterState | null,
  prevLayer: LayerRecord | null,
): ChapterState {
  const def = CHAPTERS[id];
  const artifacts: ChapterState['artifacts'] = {};
  for (const aid of def.newArtifacts) artifacts[aid] = freshArtifact(aid);

  const debts: DebtState[] = (prevLayer?.debts ?? []).map((d) => ({
    debt: structuredClone(d),
    status: 'open' as const,
    resolution: null,
  }));

  if (prevChapter && prevLayer) {
    // 1장 → 2장: 새장 이월 / 2장 → 3장: 청동판 이월
    const carryId: ArtifactId | null = id === 'belfry' ? 'cage' : id === 'garden' ? 'plate' : null;
    const prevArt = carryId ? prevChapter.artifacts[carryId] : undefined;
    if (carryId && prevArt) {
      const carried = carryArtifact(prevArt, prevChapter.id);
      const release = debts.find((d) => d.debt.kind === 'release_darkness');
      if (carryId === 'cage' && release) {
        const amount = Number(release.debt.data.amount ?? 1);
        carried.state.darkness = amount > 0 ? amount : 1;
      }
      artifacts[carryId] = carried;
    }

    // 빛새 경로: 탄 자국 벽돌이 마당에 출토된 채 등장
    const burn = debts.find((d) => d.debt.kind === 'burn_mark');
    if (id === 'belfry' && burn) {
      const sym = String(burn.debt.data.symbol ?? '');
      const mark = sym === 'tri' || sym === 'cir' || sym === 'sq' ? sym : state.secrets.mark;
      const face = BURN_ARROW_FACE[mark];
      const brick = freshArtifact('brick');
      brick.excavated = true;
      brick.placedAt = def.start;
      state.counters.trace += 1;
      brick.traces.push({
        id: `tr.${state.counters.trace}`,
        artifactId: 'brick',
        key: 'burn_arrow@top',
        partId: 'top',
        location: 'top',
        label: `화살 모양 탄 자국 — ${DIRECTION_LABELS[face]} 면을 가리킨다`,
        chapterId: id,
        createdTick: state.tick,
        layerVersion: 1,
        source: 'debt',
      });
      state.counters.ctx += 1;
      brick.contexts.push({
        id: `ctx.${state.counters.ctx}`,
        artifactId: 'brick',
        key: 'ctx.brick.flight',
        partId: face,
        label: `그을린 깃털 자국과 갱도 갈림길 흙 — 1장의 빛새가 ${MARK_LABELS[mark].label} 표식을 비추고 이 벽돌을 스쳐 날아갔다`,
        chapterId: id,
        createdTick: state.tick,
      });
      artifacts.brick = brick;
    }
  }

  return {
    id,
    world: freshWorld(id),
    artifacts,
    knowledge: { investigated: {}, partSeenStamp: {} },
    papers: [],
    grant: null,
    trial: null,
    debts,
    hints: [],
    feedPast: [{ tick: state.tick, text: `${def.title} — ${def.timeOfDay}. ${def.intro.past}`, tone: 'info' }],
    feedFuture: [{ tick: state.tick, text: `${def.title} — 새 지층이 열렸다. ${def.intro.future}`, tone: 'info' }],
  };
}

export function createInitialState(opts: { seed: number; practice: boolean }): GameState {
  const seed = Number.isFinite(opts.seed) ? Math.trunc(opts.seed) >>> 0 : 0;
  const state: GameState = {
    schema: STATE_SCHEMA,
    gameId: GAME_ID,
    seed,
    practice: opts.practice === true,
    tick: 0,
    chapterIndex: 0,
    phase: 'explore',
    // 아래에서 채운다
    chapter: undefined as unknown as ChapterState,
    layers: [],
    rewards: {},
    exhibits: [],
    secrets: drawSecrets(seed),
    counters: { trace: 0, ctx: 0, paper: 0, hint: 0, exhibit: 0 },
  };
  state.chapter = buildChapter(state, CHAPTER_ORDER[0]!, null, null);
  return state;
}
