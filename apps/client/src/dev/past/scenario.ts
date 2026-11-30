/**
 * 개발 하네스 전용 — 실제 엔진으로 과거 화면 상황을 만든다. [담당: 과거·로비 UI 작업자]
 *  - gen-fixtures.ts(노드)가 정적 픽스처를 만들 때
 *  - harness 의 ?fx=live (브라우저 안 엔진) 에서 미래 좌석을 대신 조작할 때
 * 앱 번들에는 들어가지 않는다(dev-past.html 에서만 동적 import).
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
  type GameState,
  type HintId,
  type PastView,
  type Role,
} from '@cage/game';

export interface Step {
  role: Role;
  type: string;
  payload?: Record<string, unknown>;
}

/** 명령 하나 적용. 실패하면 예외(픽스처 생성용) 또는 결과 반환(라이브용) */
export function apply(state: GameState, role: Role, type: string, payload: Record<string, unknown> = {}): GameState {
  const r = applyCommand(state, role, { type, payload } as Parameters<typeof applyCommand>[2]);
  if (!r.ok) throw new Error(`${role}.${type}(${JSON.stringify(payload)}) 실패: ${r.code} — ${r.message}`);
  return r.state;
}

export function tryApply(
  state: GameState,
  role: Role,
  type: string,
  payload: Record<string, unknown> = {},
): { ok: true; state: GameState } | { ok: false; message: string } {
  const r = applyCommand(state, role, { type, payload } as Parameters<typeof applyCommand>[2]);
  return r.ok ? { ok: true, state: r.state } : { ok: false, message: r.message };
}

/** 현재 장의 새 유물(받침대에 오른 것) */
export function currentNewArtifact(state: GameState): ArtifactId | null {
  const def = CHAPTERS[state.chapter.id];
  return def.newArtifacts.find((a) => state.chapter.artifacts[a]?.excavated) ?? null;
}

/** 미래 대행: 새 유물의 모든 부위를 조사 */
export function futureInvestigateAll(state: GameState): GameState {
  const art = currentNewArtifact(state);
  if (!art) throw new Error('아직 출토된 새 유물이 없다');
  let s = state;
  for (const p of ARTIFACTS[art].parts) s = apply(s, 'future', 'investigate', { artifactId: art, partId: p.id });
  return s;
}

/** 미래 대행: 기능 하나를 타일로 확정하고 조사한 증거 전부를 인용해 심사·제출까지 */
export function futureApprove(state: GameState, functionId: FunctionId): GameState {
  const f = FUNCTIONS[functionId];
  let s = futureInvestigateAll(state);
  const investigated = s.chapter.knowledge.investigated;
  const cited = collectEvidence(s.chapter)
    .filter((e) => e.artifactId === f.artifact && investigated[e.id] !== undefined)
    .map((e) => e.id);
  s = apply(s, 'future', 'draftPaper', {
    artifactId: f.artifact,
    rawText: '',
    title: '',
    meaning: { artifact: f.artifact, action: f.actions[0], target: f.targets[0], trigger: f.defaultTrigger },
    meaningSource: 'tiles',
    citedEvidenceIds: cited,
  });
  const paper = s.chapter.papers[s.chapter.papers.length - 1]!;
  s = apply(s, 'future', 'reviewPaper', { paperId: paper.id });
  s = apply(s, 'future', 'submitPaper', { paperId: paper.id });
  return s;
}

/** 미래 대행: 근거 없이 쓴 논문을 심사받아 '제의용 도구'로 만든다 */
export function futureRitual(state: GameState): GameState {
  const art = currentNewArtifact(state);
  if (!art) throw new Error('아직 출토된 새 유물이 없다');
  let s = apply(state, 'future', 'draftPaper', {
    artifactId: art,
    rawText: '광부들은 이 물건으로 순간이동을 했다',
    title: '순간이동 장치',
    meaning: null,
    citedEvidenceIds: [],
  });
  const paper = s.chapter.papers[s.chapter.papers.length - 1]!;
  s = apply(s, 'future', 'reviewPaper', { paperId: paper.id });
  return s;
}

export function futureHint(state: GameState, hintId: HintId): GameState {
  return apply(state, 'future', 'sendHint', { hintId });
}

/** 노드까지 최단 경로로 이동 */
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
    const n = def.nodes.find((x) => x.id === cur);
    for (const nb of n?.neighbors ?? []) {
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

export const META = {
  roomId: 'dev-room',
  roomCode: 'DEV34',
  version: 1,
  presence: { past: { claimed: true, connected: true }, future: { claimed: true, connected: true } },
};

export function pastViewOf(state: GameState, version = 1): PastView {
  return projectView(state, 'past', { ...META, version, seatId: 'past' }) as PastView;
}

const MARK_PLATFORM: Record<string, string> = { tri: 'plat_tri', cir: 'plat_cir', sq: 'plat_sq' };

/** 시나리오: 이름 → 상태. 실제 엔진 규칙대로 진행한다. */
export function buildScenarios(seed = 20261130): Record<string, { title: string; state: GameState }> {
  const out: Record<string, { title: string; state: GameState }> = {};

  // 1장 시작
  const s0 = createInitialState({ seed, practice: false });
  out.start = { title: '1장 시작 — 탐색', state: s0 };

  // 연습
  out.practice = { title: '1인 연습 — 1장 시작', state: createInitialState({ seed, practice: true }) };

  // 1장: 안쪽 그을음 → 갈림길 받침대
  let s = apply(s0, 'past', 'makeTrace', { actionId: 'rubWickInner' });
  s = walkTo(s, 'crossroads');
  s = apply(s, 'past', 'placeOnStand', {});
  const placed = s;

  // 기각(제의용 도구)
  out.ritual = { title: '1장 심사 기각 — 제의용 도구', state: futureRitual(futureInvestigateAll(placed)) };

  // 어둠 담기 시험: 엉뚱한 곳 → 되감기 → 갈림길 담기 → 표식 드러남
  s = futureApprove(placed, 'dark_contain');
  s = futureHint(s, 'open');
  s = apply(s, 'past', 'useFunction', { op: 'capture', target: 'tunnel' });
  s = apply(s, 'past', 'resetTrial', {});
  s = futureHint(s, 'release');
  s = apply(s, 'past', 'useFunction', { op: 'capture', target: 'crossroads' });
  out.trial = { title: '1장 시험 중 — 표식 드러남(되감기 1회)', state: s };

  // 관문 확정
  s = walkTo(s, MARK_PLATFORM[s.secrets.mark]!);
  s = apply(s, 'past', 'pressGate', {});
  out.gate = { title: '1장 관문 확정 — 다음 장으로', state: s };

  // 2장: 빚 열림
  s = apply(s, 'past', 'advance', {});
  s = apply(s, 'past', 'makeTrace', { actionId: 'polishInner' });
  s = walkTo(s, 'stair');
  out.debt = { title: '2장 종루 — 어둠 빚 열림', state: s };

  // 2장 반사 시험(빚 미회수)
  s = walkTo(s, 'window');
  s = apply(s, 'past', 'placeOnStand', {});
  s = futureApprove(s, 'reflect');
  s = futureHint(s, 'look');
  s = apply(s, 'past', 'useFunction', { op: 'reflect', target: 'slit' });
  out.belfry = { title: '2장 반사 시험 — 걸쇠 드러남, 빚 미회수', state: s };

  // 빚 회수(햇빛 칸) → 레버 → 3장
  s = walkTo(s, 'stair');
  s = walkTo(s, 'yard');
  s = apply(s, 'past', 'resolveDebt', { op: 'releaseDarkness' });
  s = walkTo(s, 'levers');
  s = apply(s, 'past', 'pressGate', { choice: s.secrets.latch });
  s = apply(s, 'past', 'advance', {});
  s = walkTo(s, 'well');
  s = apply(s, 'past', 'makeTrace', { actionId: 'scoopWater' });
  out.garden = { title: '3장 정원 — 지난 지층 둘', state: s };

  // 1장 불의 혼 시험: 화로 받침대 → 불씨 담기
  let f = apply(s0, 'past', 'makeTrace', { actionId: 'rubWickInner' });
  f = walkTo(f, 'furnace');
  f = apply(f, 'past', 'placeOnStand', {});
  f = futureApprove(f, 'fire_spirit');
  f = futureHint(f, 'carry');
  f = apply(f, 'past', 'useFunction', { op: 'takeEmber' });
  out.fire = { title: '1장 불의 혼 시험 — 빛새를 든 채', state: f };

  return out;
}
