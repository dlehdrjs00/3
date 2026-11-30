/**
 * 역할별 뷰 투영 (서버 전용 판단: 상대 비공개 상태를 절대 포함하지 않는다). [담당: 엔진 작업자]
 *
 * DESIGN §12 정보 분리
 *  - PastView 에 없음 : 논문 원문·제목·인용·심사서, 미래 조사 목록, 전시 제목(끝나기 전).
 *  - FutureView 에 없음: 과거 위치·지도·칸 상태, secrets 값, world.revealed, 자원량, 손에 든 내용물, 과거 피드.
 * 상태를 통째로 펼치지 않고 필요한 필드만 골라 새로 만든다(가리기 방식 금지).
 */
import {
  CHAPTER_ORDER,
  GAME_ID,
  type ArtifactId,
  type CatalogEntry,
  type ChapterId,
  type ContentKind,
  type CatalogView,
  type CommonView,
  type DebtState,
  type FixedFunctionView,
  type FutureArtifactView,
  type FutureEvidenceView,
  type FutureView,
  type GameState,
  type GameView,
  type GrantView,
  type HintView,
  type LayerEvent,
  type LayerRecord,
  type LayerRecordView,
  type NodeDef,
  type NodeId,
  type Paper,
  type PaperView,
  type PastArtifactView,
  type PastLayerSummary,
  type PastNodeView,
  type PastView,
  type ResourceView,
  type Role,
  type ViewMeta,
} from './contract.ts';
import { ARTIFACTS } from './content/artifacts.ts';
import {
  BURN_DIARY,
  CHAPTERS,
  FINAL_SIGNAL_TEXT,
  PERSON_LABELS,
  PERSON_RULE_NOTE,
  RELEASE_DIARY,
  isPersonTag,
} from './content/chapters.ts';
import { FUNCTIONS } from './content/functions.ts';
import { DIRECTION_LABELS, HINTS, HINT_LIST, MARK_LABELS, PHASE_LABELS } from './content/labels.ts';
import { collectEvidence } from './evidence.ts';
import { applyCommand, listActions } from './engine.ts';
import { approvedSentence } from './engine/gate.ts';
import { parseSentence } from './parser.ts';
import {
  CONTENT_LABELS,
  FACILITY,
  debtView,
  futureArtifactName,
  pastStatusLabel,
  revealViews,
  secretLabel,
  type SecretKind,
} from './engine/text.ts';
import { fixedFunctionOf } from './engine/util.ts';

// ─────────────────────────────────────────────────────────────
// 공통
// ─────────────────────────────────────────────────────────────

function commonView(state: GameState, role: Role, meta: ViewMeta): CommonView {
  const def = CHAPTERS[state.chapter.id];
  return {
    gameId: GAME_ID,
    roomId: meta.roomId,
    roomCode: meta.roomCode,
    seatId: role,
    version: meta.version,
    practice: state.practice,
    presence: structuredClone(meta.presence ?? {}),
    chapter: {
      id: def.id,
      index: def.index,
      total: state.practice ? 1 : CHAPTER_ORDER.length,
      title: def.title,
      place: def.place,
      timeOfDay: def.timeOfDay,
      phase: state.phase,
      phaseLabel: PHASE_LABELS[state.phase],
      intro: def.intro[role],
    },
    ended: state.phase === 'ended',
  };
}

const CONTENT_KINDS: readonly ContentKind[] = ['darkness', 'ember', 'water'];
function isContentKind(k: string): k is ContentKind {
  return (CONTENT_KINDS as readonly string[]).includes(k);
}

/** 받침대 이름 문장 — 지금 장의 칸이면 받침대 이름만, 이전 장 칸이면 '1장 · 갱도의 …' */
function standLabel(current: ChapterId, nodeId: NodeId | null): string | null {
  if (!nodeId) return null;
  const here = CHAPTERS[current].nodes.find((n) => n.id === nodeId);
  if (here) return here.stand?.name ?? here.name;
  for (const ch of Object.values(CHAPTERS)) {
    const n = ch.nodes.find((x) => x.id === nodeId);
    if (n) return `${ch.title}의 ${n.stand?.name ?? n.name}`;
  }
  return null;
}

function grantView(state: GameState): GrantView | null {
  const g = state.chapter.grant;
  if (!g) return null;
  const f = FUNCTIONS[g.functionId];
  return {
    functionId: f.id,
    name: f.name,
    icon: f.icon,
    artifactId: f.artifact,
    rangeLabel: f.rangeLabel,
    chargeKind: f.chargeKind,
    chargesLeft: g.chargesLeft,
    charges: f.charges,
    chargesLabel: f.chargesLabel,
    targetsLabel: f.targetsLabel,
    ops: structuredClone(f.ops),
    hintIds: [...f.hintIds],
  };
}

function fixedFunctions(state: GameState): FixedFunctionView[] {
  return state.layers.map((l) => ({
    chapterId: l.chapterId,
    functionId: l.functionId,
    name: l.functionName,
    icon: FUNCTIONS[l.functionId].icon,
    artifactId: l.artifactId,
  }));
}

function fixedFunctionRef(state: GameState, id: ArtifactId): { functionId: FixedFunctionView['functionId']; name: string; icon: string } | null {
  const fid = fixedFunctionOf(state, id);
  if (!fid) return null;
  return { functionId: fid, name: FUNCTIONS[fid].name, icon: FUNCTIONS[fid].icon };
}

function hintViews(state: GameState): HintView[] {
  return state.chapter.hints.map((h) => ({
    id: h.id,
    hintId: h.hintId,
    icon: HINTS[h.hintId].icon,
    label: HINTS[h.hintId].label,
    tick: h.tick,
  }));
}

/** 과거 시점 사건 문장: 비밀 값을 풀어 쓴다(과거 전용·도록 전용) */
function pastEventText(ev: LayerEvent): string {
  const d = ev.data;
  if (d && typeof d.secret === 'string' && typeof d.value === 'string') {
    const l = secretLabel(d.secret as SecretKind, d.value);
    return `${ev.text} (${l.symbol} ${l.label})`;
  }
  return ev.text;
}

// ─────────────────────────────────────────────────────────────
// 과거 뷰
// ─────────────────────────────────────────────────────────────

function featureViews(state: GameState, node: NodeDef): PastNodeView['features'] {
  const ch = state.chapter;
  const w = ch.world;
  const ns = w.nodes[node.id] ?? { darkness: 0, flags: {} };
  const out: PastNodeView['features'] = [];
  for (const tag of node.features) {
    if (isPersonTag(tag)) {
      // 인물: 지도에 보이기만 한다(과거 전용 — 미래 뷰에는 지도가 없다)
      const who = PERSON_LABELS[ch.id]?.[tag] ?? '사람';
      out.push({ tag, label: `${who} (${PERSON_RULE_NOTE})`, symbol: '☺' });
      continue;
    }
    if (tag.startsWith('platform:')) {
      const shape = tag.slice('platform:'.length) as keyof typeof MARK_LABELS;
      const l = MARK_LABELS[shape];
      out.push(l ? { tag, label: `${l.label} 발판 ${l.symbol}`, symbol: l.symbol } : { tag, label: '발판' });
      continue;
    }
    switch (tag) {
      case 'furnace':
        out.push({ tag, label: `화로 — 남은 불씨 ${w.resources.embers ?? 0}`, symbol: '✦' });
        break;
      case 'dark_pocket':
        out.push({ tag, label: ns.darkness >= 1 ? '고인 어둠 — 바닥에 아무것도 없다' : '어둠이 걷힌 빈 바닥' });
        break;
      case 'mark': {
        const v = w.revealed.mark;
        if (v) {
          const l = secretLabel('mark', v);
          out.push({ tag, label: `바닥 표식: ${l.symbol} ${l.label}`, symbol: l.symbol });
        } else {
          out.push({ tag, label: '바닥 표식 — 어둠에 묻혀 읽을 수 없다' });
        }
        break;
      }
      case 'frame':
        out.push({ tag, label: '종틀과 추 — 쇠줄이 레버 벽의 걸쇠로 이어진다' });
        break;
      case 'sunbeam':
        out.push({ tag, label: '창턱 햇빛 — 정오의 해가 곧게 든다', symbol: '☼' });
        break;
      case 'slit': {
        const v = w.revealed.latch;
        if (v && w.facilitiesUsed.includes(FACILITY.slit)) {
          const l = secretLabel('latch', v);
          out.push({ tag, label: `관측 틈 새김: ${l.symbol} ${l.label}`, symbol: l.symbol });
        } else {
          out.push({ tag, label: '관측 틈 — 안쪽 새김이 너무 어둡다' });
        }
        break;
      }
      case 'levers': {
        const v = w.revealed.latch;
        if (v) {
          const l = secretLabel('latch', v);
          out.push({ tag, label: `레버 벽 — 레버 셋·걸쇠 셋 (풀릴 걸쇠: ${l.symbol} ${l.label})`, symbol: l.symbol });
        } else {
          out.push({ tag, label: '레버 벽 — 레버 셋·걸쇠 셋 (Ⅰ Ⅱ Ⅲ)' });
        }
        break;
      }
      case 'well':
        out.push({ tag, label: `우물 — 남은 물 ${w.resources.well_water ?? 0}`, symbol: '∪' });
        break;
      case 'dry_bed':
        out.push({ tag, label: '마른 화단 — 갈라진 흙' });
        break;
      case 'buoy': {
        const v = w.revealed.pattern;
        if (ns.flags.buoyUp && v) {
          const l = secretLabel('pattern', v);
          out.push({ tag, label: `선 부표 — 깃발 문양: ${l.symbol} ${l.label}`, symbol: l.symbol });
        } else {
          out.push({ tag, label: `쓰러진 부표 — 물 ${Math.min(Number(ns.flags.water ?? 0), 2)}/2` });
        }
        break;
      }
      case 'filter_gate': {
        const v = w.revealed.pattern;
        if (ns.flags.flowing && v) {
          const l = secretLabel('pattern', v);
          out.push({ tag, label: `흐르는 수로 — 수차 문양: ${l.symbol} ${l.label}`, symbol: l.symbol });
        } else {
          out.push({ tag, label: '막힌 거름판 — 수차가 멈췄다' });
        }
        break;
      }
      case 'signal_posts':
        for (const dir of ['east', 'west', 'north'] as const) {
          const l = secretLabel('pattern', state.secrets.posts[dir]);
          out.push({ tag: `signal_posts:${dir}`, label: `${DIRECTION_LABELS[dir]} 기둥: ${l.symbol} ${l.label}`, symbol: l.symbol });
        }
        break;
      default:
        out.push({ tag, label: tag });
    }
  }
  // 2장 빛새 경로: 마당의 탄 자국 벽돌(행동 불필요)
  const brick = ch.artifacts.brick;
  if (brick && brick.placedAt === node.id) {
    out.push({ tag: 'burnt_brick', label: '탄 자국 벽돌 — 화살 모양 그을음이 남아 있다 (미래가 읽을 일)' });
  }
  if (ns.flags.nightPatch) out.push({ tag: 'night_patch', label: '한낮에도 밤 같은 자리 — 풀어 준 어둠이 머문다' });
  if (ns.flags.briefNight) out.push({ tag: 'brief_night', label: '풀어 준 어둠이 햇빛 속에 흩어진 자리' });
  return out;
}

function mapView(state: GameState): PastView['map'] {
  const ch = state.chapter;
  const def = CHAPTERS[ch.id];
  const here = def.nodes.find((n) => n.id === ch.world.position);
  const nodes: PastNodeView[] = def.nodes.map((n) => ({
    id: n.id,
    name: n.name,
    x: n.x,
    y: n.y,
    neighbors: [...n.neighbors],
    lighting: n.lighting,
    darkness: ch.world.nodes[n.id]?.darkness ?? 0,
    here: n.id === ch.world.position,
    adjacent: !!here && here.neighbors.includes(n.id),
    stand: n.stand ? { id: n.stand.id, name: n.stand.name } : null,
    features: featureViews(state, n),
    description: n.description,
  }));
  const seen = new Set<string>();
  const edges: [NodeId, NodeId][] = [];
  for (const n of def.nodes) {
    for (const m of n.neighbors) {
      const [a, b] = n.id < m ? [n.id, m] : [m, n.id];
      const k = `${a}|${b}`;
      if (seen.has(k)) continue;
      seen.add(k);
      edges.push([a, b]);
    }
  }
  return { nodes, edges, position: ch.world.position };
}

function handView(state: GameState): PastArtifactView[] {
  const ch = state.chapter;
  const def = CHAPTERS[ch.id];
  const ids = (Object.keys(ch.artifacts) as ArtifactId[]).filter((id) => id !== 'brick');
  ids.sort((a, b) => Number(def.newArtifacts.includes(b)) - Number(def.newArtifacts.includes(a)));
  return ids.map((id) => {
    const art = ch.artifacts[id]!;
    const contents: PastArtifactView['contents'] = [];
    if (def.newArtifacts.includes(id)) {
      for (const [k, v] of Object.entries(ch.world.vessel)) {
        if (v > 0 && isContentKind(k)) contents.push({ kind: k, label: CONTENT_LABELS[k] ?? k, amount: v });
      }
    } else if (Number(art.state.darkness ?? 0) > 0) {
      contents.push({ kind: 'darkness', label: CONTENT_LABELS.darkness!, amount: Number(art.state.darkness) });
    }
    return {
      id,
      name: ARTIFACTS[id].name,
      placedAt: art.placedAt,
      placedLabel: standLabel(ch.id, art.placedAt),
      traces: art.traces.map((t) => ({
        id: t.id,
        key: t.key,
        partId: t.partId,
        location: t.location,
        label: t.label,
        createdTick: t.createdTick,
      })),
      contents,
      fixedFunction: fixedFunctionRef(state, id),
    };
  });
}

const RESOURCE_META: Record<string, { label: string; icon: string; max: number }> = {
  embers: { label: '화로 불씨', icon: '✦', max: 2 },
  well_water: { label: '우물물', icon: '∪', max: 3 },
};

function resourceViews(state: GameState): ResourceView[] {
  return Object.entries(state.chapter.world.resources).map(([id, amount]) => {
    const m = RESOURCE_META[id] ?? { label: id, icon: '·', max: amount };
    return { id, label: m.label, amount, max: m.max, icon: m.icon };
  });
}

function reviewSignal(state: GameState): PastView['reviewSignal'] {
  const ch = state.chapter;
  if (ch.grant) {
    const f = FUNCTIONS[ch.grant.functionId];
    return { state: 'approved', label: `승인된 학설: ${f.icon} ${f.name} — ${f.ops.map((o) => o.label).join(' · ')}` };
  }
  if (state.phase === 'gate' || state.phase === 'ended') {
    const l = state.layers[state.layers.length - 1];
    if (l) return { state: 'approved', label: `고착된 학설: ${FUNCTIONS[l.functionId].icon} ${l.functionName}` };
  }
  if (state.phase === 'explore') return { state: 'none', label: '아직 물건을 받침대에 올리지 않았다' };
  let latest: (typeof ch.papers)[number] | null = null;
  for (const p of ch.papers) if (!latest || p.updatedTick >= latest.updatedTick) latest = p;
  if (latest && latest.status === 'ritual') return { state: 'ritual', label: '제의용 도구, 재검토 대기' };
  return { state: 'pending', label: '미래가 조사·작성 중' };
}

function pastLayers(state: GameState): PastLayerSummary[] {
  return state.layers.map((l) => ({
    chapterId: l.chapterId,
    gateId: l.gateId,
    functionName: l.functionName,
    icon: FUNCTIONS[l.functionId].icon,
    orthodox: l.orthodox,
    events: l.events.map(pastEventText),
    debts: l.debts.map((d) => d.label),
  }));
}

function pastView(state: GameState, meta: ViewMeta): PastView {
  const ch = state.chapter;
  return {
    role: 'past',
    common: commonView(state, 'past', meta),
    map: mapView(state),
    hand: handView(state),
    resources: resourceViews(state),
    grant: grantView(state),
    fixedFunctions: fixedFunctions(state),
    revealed: revealViews(state),
    debts: ch.debts.map((d) => debtView(state, d, 'past')),
    hints: hintViews(state),
    reviewSignal: reviewSignal(state),
    trial: {
      active: !!ch.trial,
      resets: ch.trial?.resets ?? 0,
      events: (ch.trial?.events ?? []).map(pastEventText),
    },
    actions: listActions(state, 'past'),
    feed: structuredClone(ch.feedPast),
    layers: pastLayers(state),
    catalog: state.phase === 'ended' ? buildCatalog(state) : null,
  };
}

// ─────────────────────────────────────────────────────────────
// 미래 뷰
// ─────────────────────────────────────────────────────────────

/** 고착 전 유물 표시 이름으로 쓸 수 있는 논문: 심사 승인(reviewed)·제출(approved)된 것만. 기각·미심사·수정 중은 제외 */
function titleCountsAsName(p: Paper): boolean {
  return (p.status === 'reviewed' || p.status === 'approved') && p.review?.verdict === 'approved' && p.title.trim().length > 0;
}

/**
 * 제목을 유물 표시 이름으로 쓸 수 있으면 다듬은 제목, 아니면 null.
 * 금지 표현(사람·출구·승리·무한·순간이동 등)이 든 제목은 전시 제목으로만 보존하고 유물 이름으로 쓰지 않는다
 * (R3-Q1 — 금지 원문을 타일로 확정해 승인하면 자동 보존된 원문 제목이 이름이 되던 빈틈, 고착 전·후 모두).
 * 판정은 파서(parseSentence)의 forbidden 만 본다 — 결정론. 파서가 예외를 내면 쓰지 않는다(기본 이름).
 */
function titleAsName(title: string, chapterId: ChapterId, artifactId: ArtifactId): string | null {
  const t = title.trim();
  if (!t) return null;
  try {
    return parseSentence(t, { chapterId, defaultArtifact: artifactId }).forbidden.length === 0 ? t : null;
  } catch {
    return null;
  }
}

function museumView(state: GameState): FutureArtifactView[] {
  const ch = state.chapter;
  const def = CHAPTERS[ch.id];
  const ids = Object.keys(ch.artifacts) as ArtifactId[];
  const rank = (id: ArtifactId) => (def.newArtifacts.includes(id) ? 0 : id === 'brick' ? 2 : 1);
  ids.sort((a, b) => rank(a) - rank(b));
  return ids.map((id) => {
    const art = ch.artifacts[id]!;
    const adef = ARTIFACTS[id];
    const name = futureArtifactName(state, id);
    const layer = state.layers.find((l) => l.artifactId === id);
    // 고착 뒤에는 지층 전시 제목, 고착 전에는 가장 최근 승인 논문 제목. 그 제목에 금지 표현이 있으면 기본 이름(name)
    let displayName = name;
    if (layer) displayName = titleAsName(layer.paper.title, layer.chapterId, id) ?? name;
    else {
      const titled = ch.papers.filter((p) => p.artifactId === id && titleCountsAsName(p)).sort((a, b) => b.updatedTick - a.updatedTick)[0];
      if (titled) displayName = titleAsName(titled.title, titled.chapterId, id) ?? name;
    }
    return {
      id,
      name,
      displayName,
      version: art.version,
      stamp: art.stamp,
      excavated: art.excavated,
      carriedFrom: art.carriedFrom ?? null,
      faces: adef.faces.map((f) => ({
        id: f.id,
        name: f.name,
        parts: f.parts.map((pid) => {
          const key = `${id}:${pid}`;
          const seen = ch.knowledge.partSeenStamp[key];
          const investigated = art.excavated && seen !== undefined;
          return {
            id: pid,
            name: adef.parts.find((p) => p.id === pid)?.name ?? pid,
            investigated,
            changed: investigated && seen !== art.stamp,
          };
        }),
      })),
      fixedFunction: fixedFunctionRef(state, id),
    };
  });
}

function evidenceView(state: GameState): FutureEvidenceView[] {
  const ch = state.chapter;
  const current = collectEvidence(ch);
  const entries = Object.entries(ch.knowledge.investigated).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const fallbackArtifact = CHAPTERS[ch.id].newArtifacts[0]!;
  return entries.map(([id, tick]) => {
    const e = current.find((x) => x.id === id);
    if (e) {
      const v: FutureEvidenceView = {
        id: e.id,
        artifactId: e.artifactId,
        partId: e.partId,
        kind: e.kind,
        key: e.key,
        label: e.label,
        chapterId: e.chapterId,
        present: true,
        investigatedTick: tick,
      };
      if (e.location !== undefined) v.location = e.location;
      if (e.createdTick !== undefined) v.createdTick = e.createdTick;
      if (e.layerVersion !== undefined) v.layerVersion = e.layerVersion;
      return v;
    }
    // 되감기로 사라진 증거 — 인용 불가(내용은 지층에 남지 않았다)
    return {
      id,
      artifactId: fallbackArtifact,
      partId: '',
      kind: id.startsWith('ctx.') ? 'context' : 'trace',
      key: '',
      label: '현재 지층에 없는 증거 — 되감기로 사라졌다(인용 불가)',
      chapterId: ch.id,
      present: false,
      investigatedTick: tick,
    };
  });
}

const PAPER_STATUS_LABELS: Record<PaperView['status'], string> = {
  draft: '초안 — 심사 전',
  reviewed: '심사 통과 — 제출 가능',
  stale: '낡은 심사서 — 유물이 바뀌었다, 다시 심사',
  ritual: '제의용 도구, 재검토 대기',
  approved: '승인 — 과거가 현장 시험 중',
  revising: '가설 수정 중 — 다시 심사',
  fixed: '지층에 고착',
};

function paperViews(state: GameState): PaperView[] {
  const ch = state.chapter;
  return ch.papers.map((p) => {
    const art = ch.artifacts[p.artifactId];
    const locked = p.status === 'approved' || p.status === 'fixed';
    const reviewStale = !!p.review && !!art && !locked && p.review.artifactStamp !== art.stamp;
    const canSubmit = p.status === 'reviewed' && applyCommand(state, 'future', { type: 'submitPaper', payload: { paperId: p.id } }).ok;
    const view: PaperView = { ...structuredClone(p), reviewStale, canSubmit, statusLabel: PAPER_STATUS_LABELS[p.status] };
    if (p.status === 'reviewed' && reviewStale) {
      view.status = 'stale';
      view.statusLabel = PAPER_STATUS_LABELS.stale;
    } else if (p.status === 'reviewed' && !canSubmit) {
      view.statusLabel = ch.grant ? '심사 통과 — 다른 학설이 시험 중' : '심사 통과 — 지금은 제출할 수 없다';
    }
    return view;
  });
}

/** 미래에게 보내는 지층 기록: 사건 data(비밀 값·칸 ID)·자원량·빚 data 를 걷어 낸다 */
function futureLayer(l: LayerRecord): LayerRecordView {
  const clean = (d: DebtState): DebtState => {
    let resolution: DebtState['resolution'] = null;
    if (d.resolution) {
      const { node: _node, ...rest } = d.resolution;
      resolution = rest;
    }
    return { debt: { ...structuredClone(d.debt), data: {} }, status: d.status, resolution };
  };
  return {
    gateId: l.gateId,
    chapterId: l.chapterId,
    functionId: l.functionId,
    functionName: l.functionName,
    artifactId: l.artifactId,
    paper: structuredClone(l.paper),
    orthodox: l.orthodox,
    anecdote: l.anecdote,
    events: l.events.map((e) => ({ tick: e.tick, kind: e.kind, text: e.text })),
    facilitiesUsed: [...l.facilitiesUsed],
    debts: l.debts.map((d) => ({ ...structuredClone(d), data: {} })),
    resolvedDebts: l.resolvedDebts.map(clean),
    diary: l.diary,
    resourcesAfter: {},
    tick: l.tick,
  };
}

function futureView(state: GameState, meta: ViewMeta): FutureView {
  const ch = state.chapter;
  return {
    role: 'future',
    common: commonView(state, 'future', meta),
    museum: museumView(state),
    evidence: evidenceView(state),
    papers: paperViews(state),
    tiles: structuredClone(CHAPTERS[ch.id].tiles),
    grant: grantView(state),
    fixedFunctions: fixedFunctions(state),
    debts: ch.debts.map((d) => debtView(state, d, 'future')),
    pastStatus: {
      label: pastStatusLabel(state.phase, ch.trial?.resets ?? 0),
      trialActive: !!ch.trial,
      trialResets: ch.trial?.resets ?? 0,
    },
    hintPalette: structuredClone(HINT_LIST),
    hintsSent: hintViews(state),
    exhibits: structuredClone(state.exhibits),
    layers: state.layers.map(futureLayer),
    actions: listActions(state, 'future'),
    feed: structuredClone(ch.feedFuture),
    catalog: state.phase === 'ended' ? buildCatalog(state) : null,
  };
}

export function projectView(state: GameState, role: Role, meta: ViewMeta): GameView {
  if (role === 'past') return pastView(state, meta);
  if (role === 'future') return futureView(state, meta);
  throw new Error(`projectView: 알 수 없는 역할 ${String(role)}`);
}

// ─────────────────────────────────────────────────────────────
// 도록 (DESIGN §13)
// ─────────────────────────────────────────────────────────────

/** 유물별 최종 일기 (§8-3): 새장은 2장 빚 회수 결과가 있으면 그 일기 */
function finalDiary(state: GameState, l: LayerRecord): string {
  if (l.chapterId === 'mine') {
    const belfry = state.layers.find((x) => x.chapterId === 'belfry');
    const rel = belfry?.resolvedDebts.find((d) => d.status === 'resolved' && d.debt.kind === 'release_darkness');
    if (rel?.resolution?.node !== undefined) {
      const diary = RELEASE_DIARY[String(rel.resolution.node)];
      if (diary) return diary;
    }
    const burn = belfry?.resolvedDebts.find((d) => d.status === 'resolved' && d.debt.kind === 'burn_mark');
    if (burn) return BURN_DIARY;
  }
  return l.diary;
}

function debtSentence(d: DebtState): string | null {
  if (d.status !== 'resolved' || !d.resolution) return null;
  if (d.debt.kind === 'release_darkness') {
    const node = CHAPTERS.belfry.nodes.find((n) => n.id === d.resolution?.node);
    const where = node ? node.name : '어느 자리';
    return d.resolution.lighting === 'sun'
      ? `지난 지층의 새장 어둠을 ${where}에서 풀었다 — 햇빛 속에서 잠깐 어둑했다가 흩어졌다`
      : `지난 지층의 새장 어둠을 ${where}에서 풀었다 — 그 자리는 한낮에도 어두웠다`;
  }
  const face = String(d.resolution.face ?? '');
  const faceName = face in DIRECTION_LABELS ? `${DIRECTION_LABELS[face as keyof typeof DIRECTION_LABELS]} 면` : '한 면';
  return `벽돌 ${faceName}의 탄 자국에서 지난 지층의 빛새를 확인했다`;
}

export function buildCatalog(state: GameState): CatalogView {
  const entries: CatalogEntry[] = state.layers.map((l, i) => {
    const events = l.events.filter((e) => e.kind !== 'debtResolved').map(pastEventText);
    for (const d of l.resolvedDebts) {
      const s = debtSentence(d);
      if (s) events.unshift(s);
    }
    return {
      chapterId: l.chapterId,
      gateId: l.gateId,
      artifactId: l.artifactId,
      artifactName: ARTIFACTS[l.artifactId].name,
      title: l.paper.title.trim() || `무명 유물 ${i + 1}`,
      sentence: approvedSentence(l.paper.rawText, l.paper.meaning),
      functionName: l.functionName,
      icon: FUNCTIONS[l.functionId].icon,
      orthodox: l.orthodox,
      anecdote: l.anecdote,
      evidence: structuredClone(l.paper.citedEvidence),
      facilities: [...l.facilitiesUsed],
      diary: finalDiary(state, l),
      events,
    };
  });
  const route = state.layers.map((l) => ({
    chapterId: l.chapterId,
    functionName: l.functionName,
    artifactName: ARTIFACTS[l.artifactId].name,
    facilities: [...l.facilitiesUsed],
  }));
  const rituals = state.exhibits
    .filter((x) => x.status === 'ritual')
    .map((x) => ({ title: x.title, text: x.text, chapterId: x.chapterId }));
  // 맺음말: 3장 관문에서 실제로 청동판을 쓴 기능(마지막 신호 사건 기록)대로
  const garden = state.layers.find((l) => l.chapterId === 'garden');
  const signal = garden?.events.find((e) => e.kind === 'finalSignal');
  const used = signal?.data?.finalFunction;
  const finalFn = used === 'resonate' || used === 'reflect' ? used : null;
  const closing = finalFn ? `${FINAL_SIGNAL_TEXT[finalFn].diary} 학계에서는 이것을 새장으로 본다.` : '학계에서는 이것을 새장으로 본다.';
  return {
    title: state.practice ? '도록 — 연습 지층' : '도록 — 세 지층의 기록',
    practice: state.practice,
    entries,
    route,
    rituals,
    closing,
  };
}

