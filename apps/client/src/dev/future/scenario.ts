/**
 * 개발 하네스 전용 — 실제 엔진으로 미래 화면 상황을 만든다. [담당: 미래·도록 UI 작업자]
 * 앱 번들에는 들어가지 않는다(dev-future.html → harness.tsx 에서만 사용).
 * 모든 단계는 엔진 규칙(applyCommand)대로 진행한다. 실패하면 예외로 알린다.
 */
import {
  ARTIFACTS,
  CHAPTERS,
  FUNCTIONS,
  applyCommand,
  collectEvidence,
  createInitialState,
  projectView,
  type ArtifactId,
  type FunctionId,
  type FutureView,
  type GameCommand,
  type GameState,
  type Meaning,
  type PastView,
  type Role,
} from '@cage/game';

export const META = {
  roomId: 'dev-room',
  roomCode: 'FUT7K',
  presence: { past: { claimed: true, connected: true }, future: { claimed: true, connected: true } },
};

export function apply(state: GameState, role: Role, type: string, payload: Record<string, unknown> = {}): GameState {
  const r = applyCommand(state, role, { type, payload } as GameCommand);
  if (!r.ok) throw new Error(`${role}.${type}(${JSON.stringify(payload)}) 실패: ${r.code} — ${r.message}`);
  return r.state;
}

export function futureViewOf(state: GameState, version = 1): FutureView {
  return projectView(state, 'future', { ...META, version, seatId: 'future' }) as FutureView;
}

export function pastViewOf(state: GameState, version = 1): PastView {
  return projectView(state, 'past', { ...META, version, seatId: 'past' }) as PastView;
}

/** 최단 경로 이동(과거 대행) */
export function walkTo(state: GameState, to: string): GameState {
  const def = CHAPTERS[state.chapter.id];
  const from = state.chapter.world.position;
  if (from === to) return state;
  const prev = new Map<string, string>();
  const q = [from];
  const seen = new Set([from]);
  while (q.length) {
    const cur = q.shift()!;
    if (cur === to) break;
    for (const nb of def.nodes.find((x) => x.id === cur)?.neighbors ?? []) {
      if (seen.has(nb)) continue;
      seen.add(nb);
      prev.set(nb, cur);
      q.push(nb);
    }
  }
  const path: string[] = [];
  for (let c: string | undefined = to; c && c !== from; c = prev.get(c)) path.unshift(c);
  let s = state;
  for (const nid of path) s = apply(s, 'past', 'move', { to: nid });
  return s;
}

function investigate(state: GameState, artifactId: ArtifactId, parts?: string[]): GameState {
  let s = state;
  for (const p of parts ?? ARTIFACTS[artifactId].parts.map((x) => x.id)) {
    s = apply(s, 'future', 'investigate', { artifactId, partId: p });
  }
  return s;
}

/** 조사한 증거 중 key 가 맞는 것의 ID */
function evidenceIds(state: GameState, keys: string[]): string[] {
  const inv = state.chapter.knowledge.investigated;
  return collectEvidence(state.chapter)
    .filter((e) => keys.includes(e.key) && inv[e.id] !== undefined)
    .map((e) => e.id);
}

function lastPaperId(state: GameState): string {
  return state.chapter.papers[state.chapter.papers.length - 1]!.id;
}

function draft(
  state: GameState,
  p: { artifactId: ArtifactId; rawText?: string; title?: string; meaning?: Meaning | null; keys?: string[]; source?: 'tiles' | 'candidate' },
): GameState {
  return apply(state, 'future', 'draftPaper', {
    artifactId: p.artifactId,
    rawText: p.rawText ?? '',
    title: p.title ?? '',
    meaning: p.meaning ?? null,
    meaningSource: p.meaning ? (p.source ?? 'tiles') : null,
    citedEvidenceIds: evidenceIds(state, p.keys ?? []),
  });
}

function meaningOf(fid: FunctionId): Meaning {
  const f = FUNCTIONS[fid];
  return { artifact: f.artifact, action: f.actions[0]!, target: f.targets[0]!, trigger: f.defaultTrigger };
}

function approveAndSubmit(state: GameState, fid: FunctionId, keys: string[], text: { rawText?: string; title?: string } = {}): GameState {
  let s = draft(state, { artifactId: FUNCTIONS[fid].artifact, meaning: meaningOf(fid), keys, ...text });
  const pid = lastPaperId(s);
  s = apply(s, 'future', 'reviewPaper', { paperId: pid });
  s = apply(s, 'future', 'submitPaper', { paperId: pid });
  return s;
}

const MARK_PLATFORM: Record<string, string> = { tri: 'plat_tri', cir: 'plat_cir', sq: 'plat_sq' };

export interface Scenario {
  title: string;
  state: GameState;
  /** 'catalog' 이면 도록 화면으로 연다 */
  screen?: 'future' | 'catalog';
}

/** 시나리오 이름 → 상태 */
export function buildScenarios(seed = 20261130): Record<string, Scenario> {
  const out: Record<string, Scenario> = {};
  const s0 = createInitialState({ seed, practice: false });
  out.explore = { title: '1장 탐색 — 발굴 대기', state: s0 };

  // 1장 받침대(갈림길) — 안쪽 그을음
  let s = apply(s0, 'past', 'makeTrace', { actionId: 'rubWickInner' });
  s = walkTo(s, 'crossroads');
  s = apply(s, 'past', 'placeOnStand', {});
  const placed = s;

  // 발굴: 일부 조사 → 과거가 바깥에도 흔적을 더해 먼지가 흐트러짐
  s = investigate(placed, 'cage', ['latch', 'inner', 'site']);
  s = apply(s, 'past', 'makeTrace', { actionId: 'rubWickOuter' });
  s = investigate(s, 'cage', ['ring']);
  out.excavate = { title: '1장 발굴 — 일부 조사, 먼지 흐트러짐', state: s };

  // 심사: 기각 논문 + 승인 심사서 + 후보 둘인 초안
  s = investigate(s, 'cage');
  s = draft(s, { artifactId: 'cage', rawText: '광부들은 가족에게 이 물건으로 순간이동을 했다', title: '<순간이동> 장치 & "만능" 새장' });
  s = apply(s, 'future', 'reviewPaper', { paperId: lastPaperId(s) });
  s = draft(s, {
    artifactId: 'cage',
    rawText: '광부들은 이 새장에 어둠을 잡아두었다',
    title: '어둠을 가두던 새장',
    keys: ['cage.form.latched_hollow', 'soot@inner', 'soot@outer', 'ctx.mine.crossroads', 'cage.material.iron_oak'],
  });
  s = apply(s, 'future', 'reviewPaper', { paperId: lastPaperId(s) });
  s = draft(s, { artifactId: 'cage', rawText: '새장에 어둠과 불씨를 담아 다녔다', title: '' });
  out.review = { title: '1장 심사 — 기각·승인·후보 2개', state: s };

  // 낡은 심사서: 심사 뒤 과거가 흔적을 더함
  out.stale = { title: '1장 심사 — 낡은 심사서', state: apply(s, 'past', 'makeTrace', { actionId: 'rubWickInner' }) };

  // 시험: 어둠 담기 승인 → 엉뚱한 칸 → 되감기 1회 → 힌트
  s = investigate(placed, 'cage');
  s = approveAndSubmit(s, 'dark_contain', ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'], {
    rawText: '광부들은 이 새장에 어둠을 잡아두었다',
    title: '어둠을 가두던 새장',
  });
  s = apply(s, 'future', 'sendHint', { hintId: 'open' });
  s = apply(s, 'past', 'useFunction', { op: 'capture', target: 'tunnel' });
  s = apply(s, 'past', 'resetTrial', {});
  s = apply(s, 'future', 'sendHint', { hintId: 'release' });
  out.trial = { title: '1장 시험 중 — 되감기 1회', state: s };

  // 관문 고착
  s = apply(s, 'past', 'useFunction', { op: 'capture', target: 'crossroads' });
  s = walkTo(s, MARK_PLATFORM[s.secrets.mark]!);
  s = apply(s, 'past', 'pressGate', {});
  out.gate = { title: '1장 관문 — 지층 고착', state: s };

  // 2장: 불의 혼 경로 → 탄 자국 벽돌 빚
  let f = apply(s0, 'past', 'makeTrace', { actionId: 'rubWickInner' });
  f = walkTo(f, 'furnace');
  f = apply(f, 'past', 'placeOnStand', {});
  f = investigate(f, 'cage');
  f = approveAndSubmit(f, 'fire_spirit', ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.furnace'], {
    rawText: '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다',
    title: '불새의 집',
  });
  f = apply(f, 'past', 'useFunction', { op: 'takeEmber' });
  f = walkTo(f, 'crossroads');
  f = apply(f, 'past', 'useFunction', { op: 'releaseBird' });
  f = walkTo(f, MARK_PLATFORM[f.secrets.mark]!);
  f = apply(f, 'past', 'pressGate', {});
  f = apply(f, 'past', 'advance', {});
  f = apply(f, 'past', 'makeTrace', { actionId: 'polishInner' });
  f = walkTo(f, 'window');
  f = apply(f, 'past', 'placeOnStand', {});
  f = investigate(f, 'brick', ['top']);
  f = investigate(f, 'plate', ['face', 'inner']);
  out.belfry = { title: '2장 종루 — 이월 새장·탄 자국 벽돌 빚', state: f };

  // 어둠 경로로 2장(반사) → 3장 정원(이월 청동판)
  let g = s; // 1장 gate
  g = apply(g, 'past', 'advance', {});
  g = walkTo(g, 'yard');
  g = apply(g, 'past', 'resolveDebt', { op: 'releaseDarkness' });
  g = apply(g, 'past', 'makeTrace', { actionId: 'polishInner' });
  g = walkTo(g, 'window');
  g = apply(g, 'past', 'placeOnStand', {});
  g = investigate(g, 'plate');
  // 기각 하나(제의용 도구로 남는다)
  g = draft(g, { artifactId: 'plate', rawText: '광부들은 이 판으로 모든 문을 열었다', title: '만능 <열쇠> 판' });
  g = apply(g, 'future', 'reviewPaper', { paperId: lastPaperId(g) });
  g = approveAndSubmit(g, 'reflect', ['plate.form.flat', 'polish@inner', 'ctx.belfry.window', 'ctx.belfry.black_band'], {
    title: '해를 자르는 판',
  });
  g = apply(g, 'past', 'useFunction', { op: 'reflect', target: 'slit' });
  g = walkTo(g, 'levers');
  g = apply(g, 'past', 'pressGate', { choice: g.secrets.latch });
  g = apply(g, 'past', 'advance', {});
  g = walkTo(g, 'well');
  g = apply(g, 'past', 'makeTrace', { actionId: 'scoopWater' });
  g = walkTo(g, 'pond');
  g = apply(g, 'past', 'placeOnStand', {});
  g = investigate(g, 'bowl', ['handle', 'inner', 'site']);
  g = investigate(g, 'plate', ['inner', 'site']);
  out.garden = { title: '3장 정원 — 이월 청동판', state: g };

  // 끝: 물 옮기기 → 신호
  let e = investigate(g, 'bowl');
  e = approveAndSubmit(e, 'water_carry', ['bowl.form.handle', 'scale@inner', 'ctx.garden.pond'], {
    rawText: '광부들은 그릇으로 물을 날랐다 <b>두 번</b> & "조심히"',
    title: '물 나르는 그릇',
  });
  for (let i = 0; i < 2; i++) {
    e = walkTo(e, 'well');
    e = apply(e, 'past', 'useFunction', { op: 'scoop' });
    e = walkTo(e, 'pond');
    e = apply(e, 'past', 'useFunction', { op: 'pour' });
  }
  e = walkTo(e, 'tower');
  const dir = (Object.keys(e.secrets.posts) as ('east' | 'west' | 'north')[]).find((d) => e.secrets.posts[d] === e.secrets.pattern)!;
  e = apply(e, 'past', 'pressGate', { choice: dir });
  out.ended = { title: '끝 — 미래 화면(도록 닫음)', state: e };
  out.catalog = { title: '도록 — 세 지층의 기록', state: e, screen: 'catalog' };

  // 연습 도록(1장만)
  let p = createInitialState({ seed: seed + 1, practice: true });
  p = apply(p, 'past', 'makeTrace', { actionId: 'rubWickInner' });
  p = walkTo(p, 'crossroads');
  p = apply(p, 'past', 'placeOnStand', {});
  p = investigate(p, 'cage');
  p = approveAndSubmit(p, 'dark_contain', ['cage.form.latched_hollow', 'soot@inner'], {});
  p = apply(p, 'past', 'useFunction', { op: 'capture', target: 'crossroads' });
  p = walkTo(p, MARK_PLATFORM[p.secrets.mark]!);
  p = apply(p, 'past', 'pressGate', {});
  out.practice = { title: '연습 도록 — 1장만', state: p, screen: 'catalog' };

  return out;
}
