/**
 * 누출 검사기: 좌석이 받은 메시지(joined/state/receipt.view/export…)를 구조·문자열 양쪽으로 훑는다.
 *
 *  - 배심원(비배역) 공개 전: 연결키·질문 id·변형 id·사실 문장·창 밖 줄·질문 카드·봉인 시작·다른 배심원 표·자원 수 금지.
 *  - 배역 공개 전: 연결키·변형 id·상대 대기열(답 미리보기)·발췌 중 상대 봉인 시작·배심표 금지.
 *  - 모든 단계·모든 좌석: 다른 좌석의 재접속 키 금지.
 *  - 내보내기(공개 전): 공개 상황·쟁점·규칙·두 장(허용 필드)만. 요청자가 배역이어도 배심원과 같은 범위.
 */
import { CASES } from '../../../packages/devils-edit/src/content/index';
import type { CaseCard } from '../../../packages/devils-edit/src/types';
import type { Msg } from './ws-client';

export function getCaseCard(caseId: string): CaseCard {
  const c = CASES.find((x) => x.id === caseId);
  if (!c) throw new Error(`사건 없음: ${caseId}`);
  return c;
}

/** 값 전체를 훑는다. path는 키 경로 */
export function walk(value: unknown, fn: (path: string[], key: string, value: unknown) => void, path: string[] = []): void {
  if (Array.isArray(value)) {
    value.forEach((v, i) => walk(v, fn, [...path, String(i)]));
    return;
  }
  if (value && typeof value === 'object') {
    for (const k of Object.keys(value)) {
      const v = (value as Record<string, unknown>)[k];
      fn([...path, k], k, v);
      walk(v, fn, [...path, k]);
    }
  }
}

/** 메시지에 들어 있는 게임 뷰들 */
export function viewsIn(m: Msg): { where: string; view: Msg }[] {
  const out: { where: string; view: Msg }[] = [];
  if (m.t === 'state' && m.view) out.push({ where: 'state', view: m.view });
  if (m.t === 'joined' && m.result?.view) out.push({ where: 'joined', view: m.result.view });
  if (m.t === 'receipt' && m.receipt?.view) {
    out.push({ where: `receipt(${m.receipt.status}${m.receipt.duplicate ? ',duplicate' : ''})`, view: m.receipt.view });
  }
  return out;
}

function stageOfView(v: Msg): string {
  return v.round?.stage ?? v.phase ?? 'unknown';
}

/** 공개 정보 문자열(이것에 포함되는 비밀 후보는 오탐이므로 뺀다) */
export function publicText(card: CaseCard): string {
  return [card.title, card.situation, card.characters.A, card.characters.B, card.issues.A.text, card.issues.B.text].join('\n');
}

/** 사건의 서버 전용 문자열: 사실 문장(참·거짓 모두, 마침표 유무), 변형 id(따옴표 포함), 검토 메모 */
export function caseServerOnlyStrings(card: CaseCard): string[] {
  const pub = publicText(card);
  const out = new Set<string>();
  for (const f of card.facts) {
    for (const s of [f.trueText, f.falseText]) {
      out.add(s);
      out.add(s.replace(/[.。]$/u, ''));
    }
  }
  for (const v of card.variants) {
    out.add(`"${v.id}"`);
    if (v.note && v.note.length >= 6) out.add(v.note);
  }
  return [...out].filter((s) => s.length > 0 && !pub.includes(s));
}

const JUROR_FORBIDDEN_KEYS = new Set([
  'answersSeq',
  'questionId',
  'variantId',
  'variants',
  'trueText',
  'falseText',
  'factId',
  'yesWhen',
  'queues',
  'myQueue',
  'leftCut',
  'sealed',
  'ballots',
  'truth',
  'facts',
  'full',
  'composer',
  'validStarts',
  'mySeal',
  'opponentSealed',
  'tokens',
  'questionsAsked',
  'auto',
  'turn',
  'myQuestions',
  'opponentQuestions',
  'questions',
  'resources',
  'score',
  'reconnectKeyHash',
  'keyHash',
]);

const ROLE_FORBIDDEN_KEYS = new Set([
  'answersSeq',
  'variantId',
  'variants',
  'trueText',
  'falseText',
  'factId',
  'yesWhen',
  'queues',
  'leftCut',
  'sealed',
  'ballots',
  'myBallot',
  'issueA',
  'issueB',
  'apology',
  'truth',
  'full',
  'keyHash',
]);

const JUROR_DEBATE_KEYS = ['kind', 'startedAt', 'turnMs', 'endsAt'];
const JUROR_CUT_KEYS = ['kind', 'deadline', 'graceUsed', 'sealedCount'];
const JUROR_JURY_KEYS = ['kind', 'deadline', 'graceUsed', 'cards', 'overlapSeqs', 'myBallot', 'submittedCount', 'jurorCount'];
const ROLE_CUT_KEYS = ['kind', 'deadline', 'graceUsed', 'lines', 'validStarts', 'mySeal', 'opponentSealed'];
const CUT_LINE_KEYS = ['seq', 'speaker', 'kind', 'text', 'sworn'];
const EXPORT_PRE_KEYS = ['game', 'caseTitle', 'situation', 'issues', 'characters', 'rules', 'cuts'];

function extraKeys(o: unknown, allowed: string[]): string[] {
  if (!o || typeof o !== 'object') return [];
  return Object.keys(o).filter((k) => !allowed.includes(k));
}

function findStrings(text: string, strings: readonly string[]): string[] {
  return strings.filter((s) => s && text.includes(s));
}

export interface KeyContext {
  /** 이 좌석 자신의 재접속 키(joined.result.reconnectKey로만 허용) */
  ownKey: string;
  /** 다른 좌석들의 재접속 키: 어디에도 나오면 안 됨 */
  foreignKeys: string[];
}

/** 모든 단계 공통: 다른 좌석의 재접속 키, 내 키가 joined 밖에 나오는지 */
export function keyViolations(msgs: Msg[], ctx: KeyContext): string[] {
  const out: string[] = [];
  msgs.forEach((m, i) => {
    const text = JSON.stringify(m);
    for (const k of ctx.foreignKeys) if (text.includes(k)) out.push(`#${i} ${m.t}: 다른 좌석의 재접속 키가 들어 있음`);
    if (m.t !== 'joined' && text.includes(ctx.ownKey)) out.push(`#${i} ${m.t}: 재접속 키가 joined 밖에서 다시 전송됨`);
  });
  return out;
}

export interface JurorContext {
  seatId: string;
  /** 어느 단계에서든 금지: 사실 문장·변형 id·메모 */
  alwaysForbidden: string[];
  /** 창 밖 줄의 고유 문자열(자유 줄 표식·창 밖 질문 문장 등): 공개 전 금지 */
  outOfWindowStrings: string[];
  /** 창 안 줄의 고유 문자열: 배심 단계(두 장) 전에는 금지 */
  inWindowStrings: string[];
  /** 배심 단계에서 보여도 되는 줄 번호(두 창) */
  windowSeqs: number[];
  /** 이 배심원 자신의 표(아직 안 냈으면 null) — 다른 표는 금지 */
  ownBallot: { issueA: string; issueB: string; apology: string } | null;
}

/**
 * 배심원(비배역)이 받은 메시지 중 공개 전 것을 검사. reveal 단계 뷰가 나온 뒤의 메시지는 검사하지 않는다.
 * 반환: 위반 설명 목록
 */
export function jurorPreRevealViolations(msgs: Msg[], ctx: JurorContext): string[] {
  const out: string[] = [];
  let stage = 'lobby';
  const winSet = new Set(ctx.windowSeqs);
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i]!;
    const views = viewsIn(m);
    if (views.length > 0) stage = stageOfView(views[0]!.view);
    if (stage === 'reveal' || stage === 'ended') continue;
    const tag = `#${i} ${m.t}${views[0] ? `/${views[0].where}` : ''} [${stage}]`;
    const text = JSON.stringify(m);

    for (const s of findStrings(text, ctx.alwaysForbidden)) out.push(`${tag}: 서버 전용 문자열 '${s}'`);
    for (const s of findStrings(text, ctx.outOfWindowStrings)) out.push(`${tag}: 창 밖 줄/카드 문자열 '${s}'`);
    if (stage !== 'jury') for (const s of findStrings(text, ctx.inWindowStrings)) out.push(`${tag}: 배심 전인데 원문 문자열 '${s}'`);

    walk(m, (path, key, value) => {
      if (JUROR_FORBIDDEN_KEYS.has(key)) out.push(`${tag}: 금지 키 ${path.join('.')}`);
      // 내보내기의 cuts(두 장 배열)만 허용. {A,B} 봉인 시작 객체는 금지
      if (key === 'cuts' && !Array.isArray(value)) out.push(`${tag}: 봉인 시작(cuts 객체) ${path.join('.')}`);
      if (value && typeof value === 'object' && !Array.isArray(value) && 'issueA' in (value as object)) {
        const b = value as Record<string, unknown>;
        const own = ctx.ownBallot;
        const isOwn = !!own && b.issueA === own.issueA && b.issueB === own.issueB && b.apology === own.apology;
        if (path[path.length - 1] !== 'myBallot' || !isOwn) out.push(`${tag}: 다른 배심원 표 또는 표 객체 ${path.join('.')}`);
      }
    });

    for (const { view } of views) {
      const r = view.round;
      if (!r) continue;
      if (r.secret != null) out.push(`${tag}: secret(사실표·카드)이 비어 있지 않음`);
      if (r.reveal != null) out.push(`${tag}: 공개 전인데 reveal 있음`);
      if (r.myRole !== 'juror') out.push(`${tag}: myRole=${r.myRole}`);
      for (const k of extraKeys(r.debate, JUROR_DEBATE_KEYS)) out.push(`${tag}: 대기 화면 debate에 허용 밖 키 ${k}`);
      for (const k of extraKeys(r.cut, JUROR_CUT_KEYS)) out.push(`${tag}: 발췌 대기 cut에 허용 밖 키 ${k}`);
      for (const k of extraKeys(r.jury, JUROR_JURY_KEYS)) out.push(`${tag}: jury에 허용 밖 키 ${k}`);
      if (r.jury?.cards) {
        for (const card of r.jury.cards as Msg[]) {
          if (card.label !== '㉠' && card.label !== '㉡') out.push(`${tag}: 카드 라벨이 선택자를 드러냄 '${card.label}'`);
          for (const k of extraKeys(card, ['label', 'lines'])) out.push(`${tag}: 카드에 허용 밖 키 ${k}`);
          for (const l of card.lines as Msg[]) {
            for (const k of extraKeys(l, CUT_LINE_KEYS)) out.push(`${tag}: 카드 줄에 허용 밖 키 ${k}`);
            if (!winSet.has(l.seq)) out.push(`${tag}: 창 밖 줄 seq ${l.seq}`);
          }
        }
      }
    }
    if (m.t === 'export' && m.data) out.push(...exportPreRevealViolations(m.data, ctx, `${tag} export`, stage === 'jury'));
  }
  return out;
}

/** 공개 전 내보내기 검사 (요청자가 누구든 배심원 범위) */
export function exportPreRevealViolations(data: Msg, ctx: JurorContext, tag = 'export', cardsAllowed = true): string[] {
  const out: string[] = [];
  const text = JSON.stringify(data);
  for (const k of extraKeys(data, EXPORT_PRE_KEYS)) out.push(`${tag}: 공개 전 내보내기에 허용 밖 키 ${k}`);
  for (const s of findStrings(text, ctx.alwaysForbidden)) out.push(`${tag}: 서버 전용 문자열 '${s}'`);
  for (const s of findStrings(text, ctx.outOfWindowStrings)) out.push(`${tag}: 창 밖 문자열 '${s}'`);
  if (!cardsAllowed) for (const s of findStrings(text, ctx.inWindowStrings)) out.push(`${tag}: 봉인 전 원문 문자열 '${s}'`);
  walk(data, (path, key) => {
    if (JUROR_FORBIDDEN_KEYS.has(key)) out.push(`${tag}: 금지 키 ${path.join('.')}`);
  });
  const cuts = Array.isArray(data.cuts) ? (data.cuts as Msg[]) : [];
  if (!cardsAllowed && cuts.length > 0) out.push(`${tag}: 두 창 봉인 전인데 cuts가 비어 있지 않음`);
  const winSet = new Set(ctx.windowSeqs);
  for (const c of cuts) {
    if (c.label !== '㉠' && c.label !== '㉡') out.push(`${tag}: 라벨이 선택자를 드러냄 '${c.label}'`);
    for (const k of extraKeys(c, ['label', 'lines'])) out.push(`${tag}: 카드에 허용 밖 키 ${k}`);
    for (const l of (c.lines ?? []) as Msg[]) {
      for (const k of extraKeys(l, CUT_LINE_KEYS)) out.push(`${tag}: 줄에 허용 밖 키 ${k}`);
      if (!winSet.has(l.seq)) out.push(`${tag}: 창 밖 줄 seq ${l.seq}`);
    }
  }
  return out;
}

export interface RoleContext {
  role: 'A' | 'B';
  /** 상대가 나에게 물을 수 있는 질문 id(내 대기열에 들어올 수 있는 것) */
  incomingQuestionIds: string[];
  /** 서버 전용 문자열(변형 id·메모) */
  alwaysForbidden: string[];
  /** 내 최종 봉인 시작(아직이면 null) */
  ownSeal: number | null;
}

/** 배역이 받은 메시지 중 공개 전 것을 검사 */
export function rolePreRevealViolations(msgs: Msg[], ctx: RoleContext): string[] {
  const out: string[] = [];
  let stage = 'lobby';
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i]!;
    const views = viewsIn(m);
    if (views.length > 0) stage = stageOfView(views[0]!.view);
    if (stage === 'reveal' || stage === 'ended') continue;
    const tag = `#${i} ${m.t}${views[0] ? `/${views[0].where}` : ''} [${stage}]`;
    const text = JSON.stringify(m);
    for (const s of findStrings(text, ctx.alwaysForbidden)) out.push(`${tag}: 서버 전용 문자열 '${s}'`);
    walk(m, (path, key, value) => {
      if (ROLE_FORBIDDEN_KEYS.has(key)) out.push(`${tag}: 금지 키 ${path.join('.')}`);
      if (key === 'questionId' && !path.includes('myQueue')) out.push(`${tag}: 대기열 밖 questionId ${path.join('.')}`);
      if (key === 'myQueue' && Array.isArray(value)) {
        for (const item of value as Msg[]) {
          if (!ctx.incomingQuestionIds.includes(item.questionId)) {
            out.push(`${tag}: 상대 대기열(상대가 받은 질문 ${item.questionId})의 답 미리보기가 들어 있음`);
          }
        }
      }
    });
    for (const { view } of views) {
      const r = view.round;
      if (!r) continue;
      if (r.myRole !== ctx.role) out.push(`${tag}: myRole=${r.myRole}`);
      if (r.reveal != null) out.push(`${tag}: 공개 전인데 reveal 있음`);
      if (r.stage === 'cut' && r.cut) {
        for (const k of extraKeys(r.cut, ROLE_CUT_KEYS)) out.push(`${tag}: 발췌 cut에 허용 밖 키 ${k}`);
        if (r.cut.mySeal !== null && r.cut.mySeal !== ctx.ownSeal) out.push(`${tag}: mySeal=${r.cut.mySeal}이 내 봉인이 아님`);
        if (typeof r.cut.opponentSealed !== 'boolean') out.push(`${tag}: opponentSealed가 boolean이 아님`);
      }
    }
  }
  return out;
}
