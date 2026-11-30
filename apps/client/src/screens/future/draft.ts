/**
 * 논문 작성 상태와 순수 도우미. [담당: 미래·도록 UI 작업자]
 * 화면 상태(DraftState) → draftPaper payload 로 바꾸는 규칙을 한곳에 모은다.
 */
import {
  parseSentence,
  renderMeaning,
  type ActionView,
  type ArtifactId,
  type ChapterId,
  type FutureArtifactView,
  type FutureEvidenceView,
  type Meaning,
  type PaperView,
  type ParseCandidate,
  type ParseResult,
  type Phase,
} from '@cage/game';

export const RAW_MAX = 200;
export const TITLE_MAX = 60;
export const CITE_MAX = 24;

/**
 * 뜻 확정 방식
 *  - auto     : 서버에 맡김(후보가 정확히 1개면 자동 채택, 아니면 뜻 미확정)
 *  - candidate: 작성자가 고른 파서 후보
 *  - tiles    : 타일 조립
 */
export type MeaningChoice = { kind: 'auto' } | { kind: 'candidate'; meaning: Meaning } | { kind: 'tiles' };

export interface DraftState {
  /** 고쳐 쓰는 논문 ID(없으면 새 논문) */
  paperId: string | null;
  artifactId: ArtifactId | null;
  rawText: string;
  title: string;
  choice: MeaningChoice;
  tiles: Partial<Meaning>;
  cited: string[];
}

export function emptyDraft(artifactId: ArtifactId | null = null): DraftState {
  return { paperId: null, artifactId, rawText: '', title: '', choice: { kind: 'auto' }, tiles: {}, cited: [] };
}

/** 글자 수(코드 포인트 기준 — 서버와 같은 방식) */
export function charCount(s: string): number {
  return Array.from(s).length;
}

export function clip(s: string, max: number): string {
  const a = Array.from(s);
  return a.length <= max ? s : a.slice(0, max).join('');
}

export function isPaperPhase(phase: Phase): boolean {
  return phase === 'excavate' || phase === 'review' || phase === 'trial';
}

/** 논문을 쓸 수 있는 유물: 이 장의 새 유물(이월·벽돌 제외) 중 출토된 것 */
export function paperArtifacts(museum: FutureArtifactView[]): FutureArtifactView[] {
  return museum.filter((a) => a.excavated && !a.carriedFrom && a.id !== 'brick');
}

export function meaningEquals(a: Meaning | null | undefined, b: Meaning | null | undefined): boolean {
  if (!a || !b) return false;
  return a.artifact === b.artifact && a.action === b.action && a.target === b.target && a.trigger === b.trigger;
}

export function completeTiles(t: Partial<Meaning>): Meaning | null {
  if (t.artifact && t.action && t.target && t.trigger) {
    return { artifact: t.artifact, action: t.action, target: t.target, trigger: t.trigger };
  }
  return null;
}

export type SafeParse = { ok: true; result: ParseResult } | { ok: false };

/** 파서가 아직 준비되지 않았거나 예외를 내면 ok:false ('사전 준비 중') */
export function safeParse(text: string, chapterId: ChapterId, defaultArtifact: ArtifactId): SafeParse {
  try {
    const result = parseSentence(text, { chapterId, defaultArtifact });
    if (!result || !Array.isArray(result.candidates)) return { ok: false };
    return { ok: true, result };
  } catch {
    return { ok: false };
  }
}

export function safeRender(m: Meaning | null): string | null {
  if (!m) return null;
  try {
    const s = renderMeaning(m);
    return typeof s === 'string' && s.length > 0 ? s : null;
  } catch {
    return null;
  }
}

/** 현재 후보 목록에서 고른 후보 찾기(문장이 바뀌어 사라졌으면 null) */
export function chosenCandidate(choice: MeaningChoice, candidates: ParseCandidate[]): ParseCandidate | null {
  if (choice.kind !== 'candidate') return null;
  return candidates.find((c) => meaningEquals(c.meaning, choice.meaning)) ?? null;
}

export interface ResolvedMeaning {
  meaning: Meaning | null;
  source: 'tiles' | 'candidate' | null;
  /** 저장하면 어떻게 되는지 사람이 읽는 설명 */
  note: string;
  /** 미리보기 문장 */
  preview: string | null;
}

/** 화면의 선택 → 실제 보낼 뜻 */
export function resolveMeaning(d: DraftState, parse: SafeParse): ResolvedMeaning {
  const candidates = parse.ok ? parse.result.candidates : [];
  const forbidden = parse.ok ? parse.result.forbidden : [];
  if (d.choice.kind === 'tiles') {
    const m = completeTiles(d.tiles);
    if (!m) return { meaning: null, source: null, note: '타일 네 칸(유물·작용·대상·발동 조건)을 모두 골라야 뜻이 확정됩니다.', preview: null };
    return { meaning: m, source: 'tiles', note: '타일로 조립한 뜻으로 저장합니다.', preview: safeRender(m) };
  }
  if (d.choice.kind === 'candidate') {
    const c = chosenCandidate(d.choice, candidates);
    if (c) return { meaning: c.meaning, source: 'candidate', note: '고른 해석 후보로 저장합니다.', preview: c.gloss || safeRender(c.meaning) };
  }
  // auto
  if (forbidden.length === 0 && candidates.length === 1) {
    const c = candidates[0]!;
    return { meaning: null, source: null, note: '해석 후보가 하나뿐이라 저장하면 자동으로 채택됩니다.', preview: c.gloss || safeRender(c.meaning) };
  }
  if (candidates.length >= 2) {
    return { meaning: null, source: null, note: `해석 후보가 ${candidates.length}개입니다 — 하나를 고르거나 타일로 확정하세요.`, preview: null };
  }
  return { meaning: null, source: null, note: '뜻이 아직 정해지지 않았습니다 — 심사 전에 타일로 확정하세요.', preview: null };
}

/** 인용 목록: 현재 존재하는(되감기로 사라지지 않은) 증거만, 순서 유지, 최대 CITE_MAX */
export function citablePrune(cited: string[], evidence: FutureEvidenceView[]): string[] {
  const ok = new Set(evidence.filter((e) => e.present).map((e) => e.id));
  const out: string[] = [];
  for (const id of cited) if (ok.has(id) && !out.includes(id)) out.push(id);
  return out.slice(0, CITE_MAX);
}

export interface DraftPayload {
  paperId?: string;
  artifactId: ArtifactId;
  rawText: string;
  title: string;
  meaning: Meaning | null;
  meaningSource: 'tiles' | 'candidate' | null;
  citedEvidenceIds: string[];
}

/** 고쳐 쓸 수 있는 논문인가(시험 중·고착은 불가) */
export function isEditable(p: PaperView | undefined): boolean {
  return !!p && p.status !== 'approved' && p.status !== 'fixed';
}

export function buildDraftPayload(d: DraftState, parse: SafeParse, evidence: FutureEvidenceView[], papers: PaperView[]): DraftPayload | null {
  if (!d.artifactId) return null;
  const r = resolveMeaning(d, parse);
  const payload: DraftPayload = {
    artifactId: d.artifactId,
    rawText: clip(d.rawText.trim(), RAW_MAX),
    title: clip(d.title.trim(), TITLE_MAX),
    meaning: r.meaning,
    meaningSource: r.source,
    citedEvidenceIds: citablePrune(d.cited, evidence),
  };
  const editing = d.paperId ? papers.find((p) => p.id === d.paperId) : undefined;
  if (editing && isEditable(editing)) payload.paperId = editing.id;
  return payload;
}

/** 논문 → 작성 상태(편집 불러오기) */
export function draftFromPaper(p: PaperView): DraftState {
  let choice: MeaningChoice = { kind: 'auto' };
  let tiles: Partial<Meaning> = {};
  if (p.meaning && p.meaningSource === 'tiles') {
    choice = { kind: 'tiles' };
    tiles = { ...p.meaning };
  } else if (p.meaning && p.meaningSource === 'candidate') {
    choice = { kind: 'candidate', meaning: { ...p.meaning } };
  }
  return {
    paperId: p.id,
    artifactId: p.artifactId,
    rawText: p.rawText,
    title: p.title,
    choice,
    tiles,
    cited: [...p.citedEvidenceIds],
  };
}

/** 허용 명령 목록에서 찾기 */
export function findAction(actions: ActionView[], type: string, match?: (p: Record<string, unknown>) => boolean): ActionView | undefined {
  return actions.find((a) => a.type === type && (!match || match(a.payload)));
}

/** 가장 최근에 심사받은 논문 */
export function latestReviewed(papers: PaperView[]): PaperView | undefined {
  let best: PaperView | undefined;
  for (const p of papers) {
    if (!p.review) continue;
    if (!best || (best.review && p.review.tick >= best.review.tick)) best = p;
  }
  return best;
}

/** 승인 문장: 원문이 있으면 원문, 없으면 타일 조립 문장 */
export function approvedText(rawText: string, meaning: Meaning | null): string {
  if (rawText.trim()) return rawText;
  return safeRender(meaning) ?? '(뜻 미확정)';
}
