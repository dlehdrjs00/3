/**
 * 미래 명령 — investigate / draftPaper / reviewPaper / submitPaper / requestRevision / sendHint (DESIGN §9)
 */
import type { Exhibit, GameState, Paper, ParseResult, ReviewReport } from '../contract.ts';
import { ARTIFACTS } from '../content/artifacts.ts';
import { FUNCTIONS } from '../content/functions.ts';
import { HINTS } from '../content/labels.ts';
import { evidenceOnPart, collectEvidence } from '../evidence.ts';
import { parseSentence } from '../parser.ts';
import { judgePaper } from '../judge.ts';
import { makeSnapshot, restoreSnapshot } from './mutate.ts';
import {
  LIMITS,
  parseEvidenceIds,
  parseMeaning,
  reqArtifactId,
  reqString,
  textField,
} from './payload.ts';
import { futureArtifactName } from './text.ts';
import { approvedSentence } from './gate.ts';
import {
  type Ctx,
  emit,
  fail,
  functionBelongsToChapter,
  isNewArtifact,
  josa,
  mustArtifact,
  nextId,
  pushFeed,
} from './util.ts';

export const HINT_KEEP = 12;
const PAPER_PHASES = ['excavate', 'review', 'trial'] as const;

function inPaperPhase(state: GameState): boolean {
  return (PAPER_PHASES as readonly string[]).includes(state.phase);
}

/** 논문 찾기 — 이미 고착된 논문(이전 장 포함)이면 already_fixed */
export function findPaper(state: GameState, paperId: string): Paper {
  if (state.layers.some((l) => l.paper.id === paperId)) {
    fail('already_fixed', '이 논문은 이미 지층에 고착되었다 — 이전 결말은 바꿀 수 없다.');
  }
  const paper = state.chapter.papers.find((p) => p.id === paperId);
  if (!paper) fail('unknown_paper', '그런 논문이 없다.');
  if (paper.status === 'fixed') fail('already_fixed', '이 논문은 이미 지층에 고착되었다.');
  return paper;
}

function emptyParse(text: string): ParseResult {
  return { text, candidates: [], forbidden: [], unknown: false, notes: [] };
}

/** 파서가 예외를 내도 초안 저장은 막지 않는다(해석 불가로 보존) */
function safeParse(text: string, chapterId: GameState['chapter']['id'], defaultArtifact: Paper['artifactId']): ParseResult {
  try {
    return parseSentence(text, { chapterId, defaultArtifact });
  } catch {
    return { text, candidates: [], forbidden: [], unknown: true, notes: ['전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.'] };
  }
}

function truncate(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length <= max ? s : chars.slice(0, max).join('');
}

export function cmdInvestigate(state: GameState, ctx: Ctx, p: Record<string, unknown>): void {
  if (state.phase === 'gate' || state.phase === 'ended') fail('wrong_phase', '지층이 고착되어 지금은 조사할 수 없다.');
  const ch = state.chapter;
  const artifactId = reqArtifactId(p, 'artifactId');
  const partId = reqString(p, 'partId', LIMITS.id);
  const art = ch.artifacts[artifactId];
  if (!art || !art.excavated) fail('invalid_payload', '전시실에 없는 유물이다(아직 출토되지 않았다).');
  const def = ARTIFACTS[artifactId];
  const part = def.parts.find((x) => x.id === partId);
  if (!part) fail('invalid_payload', '이 유물에 그런 부위는 없다.');

  const found = evidenceOnPart(ch, artifactId, partId);
  for (const e of found) ch.knowledge.investigated[e.id] = state.tick;
  ch.knowledge.partSeenStamp[`${artifactId}:${partId}`] = art.stamp;

  const name = futureArtifactName(state, artifactId);
  if (found.length === 0) {
    pushFeed(state, 'future', `${name} · ${part.name} 조사 — 특이 사항 없음.`, 'info');
  } else {
    pushFeed(state, 'future', `${name} · ${part.name} 조사 — 증거 ${found.length}건: ${found.map((e) => e.label).join(' / ')}`, 'info');
  }
  emit(state, ctx, 'investigated', `${name} · ${part.name} 조사 — 증거 ${found.length}건`, {
    artifactId,
    partId,
    count: found.length,
  });

  // 빛새 경로 빚: 화살이 가리키는 면을 조사하면 회수
  if (ch.id === 'belfry' && artifactId === 'brick') {
    const debt = ch.debts.find((d) => d.debt.kind === 'burn_mark' && d.status === 'open');
    if (debt && String(debt.debt.data.face) === partId) {
      debt.status = 'resolved';
      debt.resolution = { face: partId };
      pushFeed(state, 'future', '화살이 가리킨 면에서 지난 지층의 빛새 자국을 읽어 냈다 — 빚이 회수되었다.', 'good');
      pushFeed(state, 'past', '미래가 마당 벽돌의 탄 자국을 읽어 냈다 — 지난 장의 빚이 회수되었다.', 'good');
      const ev = emit(state, ctx, 'debtResolved', '탄 자국 벽돌의 화살이 가리킨 면에서 빛새 자국을 읽어 냈다', {
        debt: 'burn_mark',
        face: partId,
      });
      if (ch.trial) ch.trial.events.push(structuredClone(ev));
    }
  }
}

export function cmdDraftPaper(state: GameState, ctx: Ctx, p: Record<string, unknown>): void {
  const ch = state.chapter;
  const paperIdRaw = p.paperId;
  let existing: Paper | null = null;
  if (paperIdRaw !== undefined && paperIdRaw !== null && paperIdRaw !== '') {
    if (typeof paperIdRaw !== 'string' || paperIdRaw.length > LIMITS.id) fail('invalid_payload', '논문 ID 형식이 잘못되었다.');
    existing = findPaper(state, paperIdRaw);
  }
  if (!inPaperPhase(state)) fail('wrong_phase', '지금은 논문을 쓸 수 없다 — 유물이 발굴대에 올라온 뒤에 쓴다.');
  const artifactId = reqArtifactId(p, 'artifactId');
  const art = ch.artifacts[artifactId];
  if (!art) fail('invalid_payload', '이 지층에 없는 유물이다.');
  if (!isNewArtifact(ch.id, artifactId)) fail('paper_locked', '이월 유물·벽돌로는 새 논문을 쓸 수 없다 — 이 지층의 새 유물에 대해 써라.');
  if (!art.excavated) fail('invalid_payload', '아직 출토되지 않은 유물이다.');
  if (existing && existing.status === 'approved') {
    fail('paper_locked', '시험 중인 학설은 고칠 수 없다 — 가설 수정 요청으로 되돌린 뒤 고쳐라.');
  }

  const rawText = textField(p, 'rawText', LIMITS.rawText);
  let title = textField(p, 'title', LIMITS.title);
  let meaning = parseMeaning(p.meaning, ch.id);
  const msIn = p.meaningSource;
  if (msIn !== undefined && msIn !== null && msIn !== 'tiles' && msIn !== 'candidate') {
    fail('invalid_payload', '뜻 출처(meaningSource)는 tiles 또는 candidate 여야 한다.');
  }
  const cited = parseEvidenceIds(p.citedEvidenceIds);

  const parse = rawText.length > 0 ? safeParse(rawText, ch.id, artifactId) : emptyParse('');
  let meaningSource: Paper['meaningSource'];
  if (meaning) {
    meaningSource = (msIn as 'tiles' | 'candidate' | undefined | null) ?? 'tiles';
  } else if (parse.candidates.length === 1 && parse.forbidden.length === 0) {
    meaning = structuredClone(parse.candidates[0]!.meaning);
    meaningSource = 'auto';
  } else {
    meaningSource = null;
  }
  // 해석 불가·금지 표현 문장, 그리고 승인 문장이 원문이 아닌 경우(타일로 다른 뜻을 확정 — approvedSentence 와 같은 규칙)는
  // 제목이 비면 원문을 전시 제목으로 보존한다(DESIGN §9·§10 "전시 제목으로만 보존")
  const rawNotSentence = rawText.length > 0 && meaning !== null && approvedSentence(rawText, meaning) !== rawText;
  if (!title && rawText && (parse.unknown || parse.forbidden.length > 0 || rawNotSentence)) title = truncate(rawText, LIMITS.title);

  let paper: Paper;
  if (existing) {
    paper = existing;
    paper.artifactId = artifactId;
    paper.rawText = rawText;
    paper.title = title;
    paper.meaning = meaning;
    paper.meaningSource = meaningSource;
    paper.citedEvidenceIds = cited;
    paper.parse = parse;
    paper.review = null;
    paper.status = 'draft';
    paper.updatedTick = state.tick;
  } else {
    if (ch.papers.length >= LIMITS.papers) fail('invalid_payload', `논문은 한 지층에 ${LIMITS.papers}편까지 쓸 수 있다 — 기존 논문을 고쳐 써라.`);
    paper = {
      id: nextId(state, 'paper'),
      chapterId: ch.id,
      artifactId,
      rawText,
      title,
      meaning,
      meaningSource,
      citedEvidenceIds: cited,
      parse,
      review: null,
      status: 'draft',
      createdTick: state.tick,
      updatedTick: state.tick,
    };
    ch.papers.push(paper);
  }
  if (state.phase === 'excavate') state.phase = 'review';

  const meaningNote = meaning
    ? meaningSource === 'auto'
      ? ' 문장에서 뜻을 하나로 읽어 자동으로 채웠다.'
      : ''
    : parse.candidates.length >= 2
      ? ` 해석 후보가 ${parse.candidates.length}개다 — 하나를 골라라.`
      : ' 뜻이 아직 정해지지 않았다 — 타일로 확정하라.';
  pushFeed(state, 'future', `논문 초안을 저장했다(${paper.id}).${meaningNote}`, 'info');
  pushFeed(state, 'past', '미래가 무언가를 조사하고 적고 있다.', 'info');
  emit(state, ctx, 'paperDrafted', `논문 초안을 저장했다.${meaningNote}`, { paperId: paper.id });
}

/** 엔진 안전장치: 승인 기능은 이 장의 새 유물·논문 유물의 기능이어야 한다 */
function guardReport(state: GameState, paper: Paper, report: ReviewReport): ReviewReport {
  const r: ReviewReport = structuredClone(report);
  const art = state.chapter.artifacts[paper.artifactId]!;
  r.artifactStamp = art.stamp;
  r.artifactVersion = art.version;
  r.chapterId = state.chapter.id;
  r.artifactId = paper.artifactId;
  r.tick = state.tick;
  if (r.verdict === 'approved') {
    const fid = r.functionId;
    if (!fid || !FUNCTIONS[fid] || FUNCTIONS[fid].artifact !== paper.artifactId || !functionBelongsToChapter(state.chapter.id, fid)) {
      r.verdict = 'rejected';
      r.orthodox = false;
      r.reasons = [...r.reasons, '이 논문의 유물과 다른 유물의 기능이다 — 이 지층의 새 유물이 한 일을 써라.'];
      r.missing = [...r.missing, { kind: 'meaning', label: '이 유물의 기능' }];
      r.nextActions = [...r.nextActions, '타일의 유물을 논문 대상 유물로 바꿔라.'];
    }
  }
  if (r.verdict !== 'approved') r.orthodox = false;
  return r;
}

export function cmdReviewPaper(state: GameState, ctx: Ctx, p: Record<string, unknown>): void {
  const paperId = reqString(p, 'paperId', LIMITS.id);
  const paper = findPaper(state, paperId);
  if (!inPaperPhase(state)) fail('wrong_phase', '지금은 심사할 수 없다.');
  if (paper.status === 'approved') fail('paper_locked', '이미 제출되어 시험 중인 학설이다.');
  const ch = state.chapter;
  const art = mustArtifact(ch, paper.artifactId);

  const raw = judgePaper({
    chapterId: ch.id,
    artifactId: paper.artifactId,
    artifactStamp: art.stamp,
    artifactVersion: art.version,
    meaning: paper.meaning ? structuredClone(paper.meaning) : null,
    parse: structuredClone(paper.parse),
    citedEvidenceIds: [...paper.citedEvidenceIds],
    evidence: collectEvidence(ch),
    investigated: Object.keys(ch.knowledge.investigated),
    tick: state.tick,
  });
  const report = guardReport(state, paper, raw);
  paper.review = report;
  paper.updatedTick = state.tick;

  if (report.verdict === 'approved') {
    paper.status = 'reviewed';
    state.exhibits = state.exhibits.filter((x) => !(x.paperId === paper.id && x.status === 'ritual'));
    const fdef = report.functionId ? FUNCTIONS[report.functionId] : null;
    pushFeed(
      state,
      'future',
      `심사 결과: 승인 — ${fdef ? `${fdef.icon} ${fdef.name}` : ''}${report.orthodox ? ' · 정설 요건 충족' : ''}. 제출하면 과거에게 기능이 부여된다.`,
      'good',
    );
    pushFeed(state, 'past', '미래의 학설이 심사를 통과했다 — 제출을 기다린다.', 'info');
  } else {
    paper.status = 'ritual';
    const text = approvedSentence(paper.rawText, paper.meaning);
    const title = paper.title.trim() || '무명 유물';
    const found = state.exhibits.find((x) => x.paperId === paper.id && x.status === 'ritual');
    if (found) {
      found.title = title;
      found.text = text;
      found.tick = state.tick;
      found.artifactId = paper.artifactId;
    } else {
      const ex: Exhibit = {
        id: nextId(state, 'exhibit'),
        chapterId: ch.id,
        artifactId: paper.artifactId,
        paperId: paper.id,
        title,
        text,
        status: 'ritual',
        label: '제의용 도구, 재검토 대기',
        tick: state.tick,
      };
      state.exhibits.push(ex);
    }
    pushFeed(state, 'future', `심사 결과: 기각 — 제의용 도구, 재검토 대기. ${report.reasons[0] ?? ''}`.trim(), 'warn');
    pushFeed(state, 'past', '미래의 학설이 기각되었다 — 제의용 도구, 재검토 대기.', 'warn');
  }
  emit(state, ctx, 'paperReviewed', report.verdict === 'approved' ? '심사 결과: 승인' : '심사 결과: 기각 — 제의용 도구, 재검토 대기', {
    paperId: paper.id,
    verdict: report.verdict,
  });
}

export function cmdSubmitPaper(state: GameState, ctx: Ctx, p: Record<string, unknown>): void {
  const paperId = reqString(p, 'paperId', LIMITS.id);
  const paper = findPaper(state, paperId);
  const ch = state.chapter;
  if (state.phase === 'trial' || ch.grant) fail('wrong_phase', '이미 승인된 학설로 시험 중이다 — 바꾸려면 가설 수정을 요청하라.');
  if (state.phase !== 'review' && state.phase !== 'excavate') fail('wrong_phase', '지금은 제출할 수 없다.');
  const review = paper.review;
  if (paper.status !== 'reviewed' || !review || review.verdict !== 'approved' || !review.functionId) {
    fail('not_approved', '심사를 통과한 논문만 제출할 수 있다.');
  }
  const art = mustArtifact(ch, paper.artifactId);
  if (review.artifactStamp !== art.stamp) {
    fail('stale_review', '심사 뒤에 유물이 바뀌었다 — 낡은 심사서다. 다시 조사하고 심사를 받아라.');
  }
  const fid = review.functionId;
  if (!functionBelongsToChapter(ch.id, fid) || FUNCTIONS[fid].artifact !== paper.artifactId) {
    fail('not_approved', '이 지층의 유물 기능이 아니다.');
  }
  const fdef = FUNCTIONS[fid];
  ch.grant = { functionId: fid, paperId: paper.id, chapterId: ch.id, chargesLeft: fdef.charges, grantedTick: state.tick };
  ch.trial = { startedTick: state.tick, snapshot: makeSnapshot(state), events: [], pending: [], resets: 0 };
  paper.status = 'approved';
  paper.updatedTick = state.tick;
  state.phase = 'trial';
  pushFeed(
    state,
    'past',
    `미래의 학설이 승인되었다 — ${fdef.icon} ${fdef.name}. ${fdef.ops.map((o) => o.label).join(' · ')}. (${fdef.rangeLabel} · ${fdef.chargesLabel})`,
    'good',
  );
  pushFeed(state, 'future', `학설을 제출했다 — 과거에게 ${fdef.icon} ${josa(fdef.name, '이/가')} 부여되었다. 과거의 현장 시험을 기다린다.`, 'good');
  emit(state, ctx, 'paperSubmitted', `학설을 제출했다 — ${fdef.name} 기능 부여`, { paperId: paper.id, functionId: fid });
}

export function cmdRequestRevision(state: GameState, ctx: Ctx): void {
  if (state.phase === 'gate' || state.phase === 'ended') fail('already_fixed', '학설이 이미 지층에 고착되었다.');
  const ch = state.chapter;
  if (state.phase !== 'trial' || !ch.trial || !ch.grant) fail('wrong_phase', '시험 중일 때만 가설 수정을 요청할 수 있다.');
  restoreSnapshot(state);
  const paper = ch.papers.find((x) => x.id === ch.grant!.paperId);
  if (paper) {
    paper.status = 'revising';
    paper.updatedTick = state.tick;
  }
  const fname = FUNCTIONS[ch.grant.functionId].name;
  ch.grant = null;
  ch.trial = null;
  state.phase = 'review';
  pushFeed(state, 'past', `미래가 가설 수정을 요청했다 — ${josa(fname, '이/가')} 회수되고 현장이 시험 시작 때로 되돌아갔다.`, 'warn');
  pushFeed(state, 'future', '가설 수정을 요청했다 — 기능이 회수되었고 유물은 시험 전 지층으로 되돌아갔다. 다시 조사하고 심사를 받아라.', 'warn');
  emit(state, ctx, 'revisionRequested', '가설 수정을 요청했다.');
}

export function cmdSendHint(state: GameState, ctx: Ctx, p: Record<string, unknown>): void {
  if (state.phase === 'gate' || state.phase === 'ended') fail('wrong_phase', '지금은 신호를 보낼 수 없다.');
  const hintId = reqString(p, 'hintId', LIMITS.id);
  if (!Object.prototype.hasOwnProperty.call(HINTS, hintId)) fail('invalid_payload', '알 수 없는 신호다.');
  const h = HINTS[hintId as keyof typeof HINTS];
  const ch = state.chapter;
  ch.hints.push({ id: nextId(state, 'hint'), hintId: h.id, tick: state.tick, chapterId: ch.id });
  if (ch.hints.length > HINT_KEEP) ch.hints.splice(0, ch.hints.length - HINT_KEEP);
  pushFeed(state, 'past', `미래의 신호: ${h.icon} ${h.label}`, 'info');
  pushFeed(state, 'future', `과거에게 신호를 보냈다: ${h.icon} ${h.label}`, 'info');
  emit(state, ctx, 'hintSent', `신호: ${h.icon} ${h.label}`, { hintId: h.id });
}
