/**
 * 엔진 공용 도구 — 규칙 오류, 조사(받침) 처리, 정의 조회, 피드, 카운터 ID.
 */
import type {
  Artifact,
  ArtifactId,
  ChapterDef,
  ChapterId,
  ChapterState,
  FeedEntry,
  FunctionId,
  GameState,
  LayerEvent,
  NodeDef,
  NodeId,
  Role,
  RuleErrorCode,
} from '../contract.ts';
import { CHAPTERS, isPersonTag } from '../content/chapters.ts';
import { ARTIFACTS } from '../content/artifacts.ts';
import { FUNCTIONS } from '../content/functions.ts';

/** 규칙 위반 — applyCommand 가 잡아 { ok:false } 로 바꾼다 */
export class RuleError extends Error {
  constructor(
    public code: RuleErrorCode,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export function fail(code: RuleErrorCode, message: string, details?: unknown): never {
  throw new RuleError(code, message, details);
}

// ─────────────────────────────────────────────────────────────
// 한국어 조사
// ─────────────────────────────────────────────────────────────

function lastHangul(word: string): { batchim: boolean; rieul: boolean } | null {
  const chars = Array.from(word.trim());
  for (let i = chars.length - 1; i >= 0; i--) {
    const c = chars[i]!.charCodeAt(0);
    if (c >= 0xac00 && c <= 0xd7a3) {
      const jong = (c - 0xac00) % 28;
      return { batchim: jong !== 0, rieul: jong === 8 };
    }
    if (/[0-9]/.test(chars[i]!)) {
      // 숫자: 1,3,6,7,8,0 은 받침 있음(일·삼·육·칠·팔·영)
      const d = chars[i]!;
      return { batchim: '136780'.includes(d), rieul: '178'.includes(d) };
    }
    if (/[A-Za-z]/.test(chars[i]!)) return { batchim: false, rieul: false };
  }
  return null;
}

/** 조사 붙이기: josa('새장','을/를') → '새장을' */
export function josa(word: string, pair: '이/가' | '을/를' | '은/는' | '으로/로' | '과/와' | '아/야' | '이다/다'): string {
  const info = lastHangul(word);
  const [withB, withoutB] = pair.split('/') as [string, string];
  if (!info) return `${word}${withB === '으로' ? '(으)로' : withB}`;
  if (pair === '으로/로') return `${word}${info.batchim && !info.rieul ? '으로' : '로'}`;
  return `${word}${info.batchim ? withB : withoutB}`;
}

// ─────────────────────────────────────────────────────────────
// 정의 조회
// ─────────────────────────────────────────────────────────────

export function chapterDef(id: ChapterId): ChapterDef {
  return CHAPTERS[id];
}

export function nodeDef(chapterId: ChapterId, nodeId: NodeId): NodeDef | undefined {
  return CHAPTERS[chapterId].nodes.find((n) => n.id === nodeId);
}

export function mustNode(chapterId: ChapterId, nodeId: NodeId): NodeDef {
  const n = nodeDef(chapterId, nodeId);
  if (!n) fail('invalid_payload', '이 장에 없는 칸이다.');
  return n;
}

/** 시설 판정. 인물 태그(person:)는 시설이 아니다 — 사람은 기능의 대상·작용·관문 판정에 쓰이지 않는다. */
export function hasFeature(node: NodeDef | undefined, tag: string): boolean {
  if (isPersonTag(tag)) return false;
  return !!node && node.features.includes(tag);
}

export function platformShape(node: NodeDef | undefined): string | null {
  const f = node?.features.find((t) => t.startsWith('platform:'));
  return f ? f.slice('platform:'.length) : null;
}

export function getArtifact(chapter: ChapterState, id: ArtifactId): Artifact | undefined {
  return chapter.artifacts[id];
}

export function mustArtifact(chapter: ChapterState, id: ArtifactId): Artifact {
  const a = chapter.artifacts[id];
  if (!a) fail('invalid_payload', '이 장에 없는 유물이다.');
  return a;
}

/** 현재 장의 새 유물인가(논문·흔적 대상) */
export function isNewArtifact(chapterId: ChapterId, id: ArtifactId): boolean {
  return CHAPTERS[chapterId].newArtifacts.includes(id);
}

/** 이 장에서 승인될 수 있는 기능인가 (기능의 유물이 이 장의 새 유물) */
export function functionBelongsToChapter(chapterId: ChapterId, fid: FunctionId): boolean {
  return isNewArtifact(chapterId, FUNCTIONS[fid].artifact);
}

export function isArtifactId(v: unknown): v is ArtifactId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ARTIFACTS, v);
}

/** 유물이 지층에 고착된 기능을 가졌는가 */
export function fixedFunctionOf(state: GameState, id: ArtifactId): FunctionId | null {
  for (const l of state.layers) if (l.artifactId === id) return l.functionId;
  return null;
}

// ─────────────────────────────────────────────────────────────
// 카운터 ID · 피드 · 사건
// ─────────────────────────────────────────────────────────────

export function nextId(state: GameState, kind: keyof GameState['counters']): string {
  state.counters[kind] += 1;
  const prefix = kind === 'trace' ? 'tr' : kind === 'exhibit' ? 'ex' : kind;
  return `${prefix}.${state.counters[kind]}`;
}

export const FEED_LIMIT = 40;

export function pushFeed(state: GameState, role: Role, text: string, tone: FeedEntry['tone'] = 'info'): void {
  const list = role === 'past' ? state.chapter.feedPast : state.chapter.feedFuture;
  list.push({ tick: state.tick, text, tone });
  if (list.length > FEED_LIMIT) list.splice(0, list.length - FEED_LIMIT);
}

/** 명령 처리 중 모이는 사건(영수증 events) — 발신 역할 시점의 문장 */
export interface Ctx {
  role: Role;
  events: LayerEvent[];
}

export function emit(state: GameState, ctx: Ctx, kind: string, text: string, data?: LayerEvent['data']): LayerEvent {
  const ev: LayerEvent = data ? { tick: state.tick, kind, text, data } : { tick: state.tick, kind, text };
  ctx.events.push(ev);
  return ev;
}

/** 시험 중이면 trial.events 에 기록 */
export function recordTrialEvent(state: GameState, ev: LayerEvent): void {
  if (state.chapter.trial) state.chapter.trial.events.push(structuredClone(ev));
}

export function addFacility(state: GameState, name: string): void {
  if (!state.chapter.world.facilitiesUsed.includes(name)) state.chapter.world.facilitiesUsed.push(name);
}

/** 문자 수(코드 포인트) */
export function charLen(s: string): number {
  return Array.from(s).length;
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
