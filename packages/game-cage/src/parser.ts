/**
 * 한국어 표현 사전 → 가능한 구조(Meaning) 후보.  [담당: 문장사전·심사 작업자]
 * 순수 함수, 결정론적, 네트워크/모델 없음. 클라이언트(실시간 제안)와 서버(저장) 양쪽에서 쓴다.
 * Node 전용 API 를 쓰지 않는다(브라우저에서도 그대로 실행).
 *
 * 처리 순서 (DESIGN §11)
 *  1. 정규화: NFC, 문장부호 → 공백, 공백 정리. 띄어쓰기를 뺀 글자열과 낱말 첫머리 표시를 따로 만든다.
 *  2. 한글을 자모로 풀어(겹모음도 풀어서) 사전 표면형과 비교 — 띄어쓰기·어미·조사 변형 흡수.
 *  3. 금지 범주가 하나라도 있으면 후보 없이 forbidden 사유만 낸다.
 *  4. 슬롯 표현을 모두 찾고, 겹치면 긴 표현이 이긴다.
 *  5. 감지된 값의 조합마다 근거 사전 기능과 맞춰 보고, 빈 슬롯은 기능의 기본값으로 추정(inferred).
 *  6. 점수 내림차순, 동일 의미·동일 기능 중복 제거, 최대 4개.
 */
import type {
  ActionSlot,
  ArtifactId,
  ForbiddenCategory,
  FunctionDef,
  FunctionId,
  Meaning,
  ParseCandidate,
  ParseContext,
  ParseResult,
  TargetSlot,
  TriggerSlot,
} from './contract.ts';
import { CHAPTERS } from './content/chapters.ts';
import { FUNCTION_LIST } from './content/functions.ts';
import { ACTION_LABELS, ARTIFACT_TILE_LABELS, TARGET_LABELS, TRIGGER_LABELS } from './content/labels.ts';
import {
  ACTION_LEX,
  ARTIFACT_LEX,
  FIRE_CONTEXT,
  FORBIDDEN_LEX,
  NOUN_FOLLOW,
  SOUL_FORMS,
  TARGET_LEX,
  TRIGGER_LEX,
  type LexEntry,
  type LexForm,
} from './content/lexicon.ts';

// ─────────────────────────────────────────────────────────────
// 조사(받침) 처리
// ─────────────────────────────────────────────────────────────

export type JosaPair = '을/를' | '은/는' | '이/가' | '으로/로' | '과/와';

const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;

/** 마지막 소리 글자의 받침 정보. 따옴표·괄호·공백 등은 건너뛴다. */
function finalSound(word: string): { batchim: boolean; rieul: boolean } {
  const arr = Array.from(word);
  for (let i = arr.length - 1; i >= 0; i--) {
    const ch = arr[i] as string;
    const code = ch.codePointAt(0) ?? 0;
    if (code >= HANGUL_BASE && code <= HANGUL_LAST) {
      const t = (code - HANGUL_BASE) % 28;
      return { batchim: t !== 0, rieul: t === 8 };
    }
    if (/[0-9]/.test(ch)) {
      // 영 일 이 삼 사 오 육 칠 팔 구
      if ('0136'.includes(ch)) return { batchim: true, rieul: false };
      if ('178'.includes(ch)) return { batchim: true, rieul: true };
      return { batchim: false, rieul: false };
    }
    if (/[a-zA-Z]/.test(ch)) {
      const c = ch.toLowerCase();
      if (c === 'l') return { batchim: true, rieul: true };
      if (c === 'm' || c === 'n') return { batchim: true, rieul: false };
      return { batchim: false, rieul: false };
    }
  }
  return { batchim: false, rieul: false };
}

/**
 * 낱말 뒤에 받침에 맞는 조사를 붙여 돌려준다.
 * 예: josa('새장', '을/를') → '새장을', josa('청동판', '으로/로') → '청동판으로',
 *     josa('물', '으로/로') → '물로'(ㄹ 받침), josa('‘불의 혼’', '은/는') → '‘불의 혼’은'.
 */
export function josa(word: string, pair: JosaPair): string {
  const { batchim, rieul } = finalSound(word);
  if (pair === '으로/로') return word + (batchim && !rieul ? '으로' : '로');
  const [withBatchim, withoutBatchim] = pair.split('/') as [string, string];
  return word + (batchim ? withBatchim : withoutBatchim);
}

// ─────────────────────────────────────────────────────────────
// 정규화 · 자모 분해
// ─────────────────────────────────────────────────────────────

/** 겹모음·축약 모음을 풀어서 비교한다(가두+었 → 가뒀, 숨기+었 → 숨겼). */
const VOWEL_SPLIT: Record<number, string> = {
  0x116a: 'ᅩᅡ', // ㅘ → ㅗㅏ
  0x116b: 'ᅩᅢ', // ㅙ → ㅗㅐ
  0x116c: 'ᅩᅵ', // ㅚ → ㅗㅣ
  0x116f: 'ᅮᅥ', // ㅝ → ㅜㅓ
  0x1170: 'ᅮᅦ', // ㅞ → ㅜㅔ
  0x1171: 'ᅮᅵ', // ㅟ → ㅜㅣ
  0x1174: 'ᅳᅵ', // ㅢ → ㅡㅣ
  0x1167: 'ᅵᅥ', // ㅕ → ㅣㅓ
};

function decompose(ch: string): string {
  const code = ch.codePointAt(0) ?? 0;
  if (code < HANGUL_BASE || code > HANGUL_LAST) return ch.toLowerCase();
  const o = code - HANGUL_BASE;
  const l = Math.floor(o / 588);
  const vIdx = Math.floor((o % 588) / 28);
  const t = o % 28;
  const vCode = 0x1161 + vIdx;
  let out = String.fromCharCode(0x1100 + l);
  out += VOWEL_SPLIT[vCode] ?? String.fromCharCode(vCode);
  if (t) out += String.fromCharCode(0x11a7 + t); // 받침은 첫소리와 다른 코드 — 음절 경계가 섞이지 않는다
  return out;
}

function toJamo(s: string): string {
  let out = '';
  for (const ch of Array.from(s.replace(/\s+/g, ''))) out += decompose(ch);
  return out;
}

interface Prepared {
  /** 정규화된 원문 글자들(공백 포함) */
  normArr: string[];
  /** 공백을 뺀 글자들 */
  chars: string[];
  compact: string;
  /** chars[i] 가 낱말 첫 글자인가 */
  wordStart: boolean[];
  /** chars[i] 의 normArr 위치 */
  normIdx: number[];
  jamo: string;
  /** 자모 위치 → chars 위치 */
  owner: number[];
  /** chars 위치 → 자모 시작 위치 (끝에 jamo.length 보초) */
  charJ: number[];
}

function prepare(text: string): Prepared {
  const norm = text
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const normArr = Array.from(norm);
  const chars: string[] = [];
  const wordStart: boolean[] = [];
  const normIdx: number[] = [];
  let afterSpace = true;
  normArr.forEach((ch, i) => {
    if (ch === ' ') {
      afterSpace = true;
      return;
    }
    chars.push(ch);
    wordStart.push(afterSpace);
    normIdx.push(i);
    afterSpace = false;
  });
  let jamo = '';
  const owner: number[] = [];
  const charJ: number[] = [];
  chars.forEach((ch, i) => {
    charJ.push(jamo.length);
    const d = decompose(ch);
    for (let k = 0; k < d.length; k++) owner.push(i);
    jamo += d;
  });
  charJ.push(jamo.length);
  return { normArr, chars, compact: chars.join(''), wordStart, normIdx, jamo, owner, charJ };
}

// ─────────────────────────────────────────────────────────────
// 표면형 비교
// ─────────────────────────────────────────────────────────────

interface Compiled {
  spec: LexForm;
  j: string;
  order: number;
}

interface Span {
  /** 시작 글자(포함) */
  s: number;
  /** 끝 글자(미포함) */
  e: number;
}

function compileForm(spec: LexForm, order: number): Compiled {
  return { spec, j: toJamo(spec.s), order };
}

function matchForm(p: Prepared, f: Compiled): Span[] {
  const out: Span[] = [];
  if (!f.j) return out;
  const spec = f.spec;
  let from = 0;
  for (;;) {
    const k = p.jamo.indexOf(f.j, from);
    if (k < 0) break;
    from = k + 1;
    const s = p.owner[k] as number;
    if (p.charJ[s] !== k) continue; // 음절 첫머리에서 시작해야 한다
    const endK = k + f.j.length;
    const e = (p.owner[endK - 1] as number) + 1;
    if (spec.pos === 'n' && p.charJ[e] !== endK) continue; // 명사는 음절 경계에서 끝나야 한다
    if (spec.start && !p.wordStart[s]) continue;
    const after = p.chars.slice(e).join('');
    if (spec.next && !spec.next.test(after)) continue;
    if (spec.notNext && spec.notNext.test(after)) continue;
    if (spec.prev && !spec.prev.test(p.chars.slice(0, s).join(''))) continue;
    if (spec.needs && !spec.needs.test(p.compact)) continue;
    if (spec.pos === 'n' && !spec.next && !spec.free) {
      const boundary = e >= p.chars.length || p.wordStart[e] === true;
      if (!boundary && !NOUN_FOLLOW.test(after)) continue;
    }
    out.push({ s, e });
  }
  return out;
}

/** 표시용 원문 조각. 용언은 낱말 끝까지 늘려 보여 준다('잡아두' → '잡아두었다'). */
function surface(p: Prepared, span: Span, pos: 'n' | 'v'): string {
  let end = span.e;
  if (pos === 'v') while (end < p.chars.length && !p.wordStart[end]) end++;
  const a = p.normIdx[span.s] as number;
  const b = p.normIdx[end - 1] as number;
  return p.normArr.slice(a, b + 1).join('');
}

// ─────────────────────────────────────────────────────────────
// 사전 컴파일(모듈 로드 시 한 번)
// ─────────────────────────────────────────────────────────────

type Slot = keyof Meaning;
const SLOT_ORDER: Slot[] = ['artifact', 'action', 'target', 'trigger'];

interface SlotForm {
  slot: Slot;
  value: string;
  form: Compiled;
}

const SLOT_FORMS: SlotForm[] = (() => {
  const out: SlotForm[] = [];
  let order = 0;
  const add = (slot: Slot, entries: LexEntry<string>[]) => {
    for (const entry of entries) {
      for (const spec of entry.forms) out.push({ slot, value: entry.value, form: compileForm(spec, order++) });
    }
  };
  add('artifact', ARTIFACT_LEX);
  add('action', ACTION_LEX);
  add('target', TARGET_LEX);
  add('trigger', TRIGGER_LEX);
  return out;
})();

interface ForbiddenForm {
  category: ForbiddenCategory;
  reason: string;
  form: Compiled;
}

const FORBIDDEN_FORMS: ForbiddenForm[] = (() => {
  const out: ForbiddenForm[] = [];
  let order = 0;
  for (const entry of FORBIDDEN_LEX) {
    for (const spec of entry.forms) out.push({ category: entry.category, reason: entry.reason, form: compileForm(spec, order++) });
  }
  return out;
})();

const SOUL_COMPILED: Compiled[] = SOUL_FORMS.map((f, i) => compileForm(f, i));

function fillReason(template: string, canon: string): string {
  const quoted = `‘${canon}’`;
  return template
    .replace(/\{w:(을\/를|은\/는|이\/가|으로\/로|과\/와)\}/g, (_m, pair: string) => josa(quoted, pair as JosaPair))
    .replace(/\{w\}/g, quoted);
}

// ─────────────────────────────────────────────────────────────
// 감지
// ─────────────────────────────────────────────────────────────

interface Hit extends Span {
  slot: Slot;
  value: string;
  /** 자모 길이(겹칠 때 긴 쪽 우선) */
  jl: number;
  order: number;
  text: string;
}

function detectForbidden(p: Prepared): ParseResult['forbidden'] {
  const first = new Map<ForbiddenCategory, { s: number; order: number; text: string; reason: string }>();
  for (const ff of FORBIDDEN_FORMS) {
    for (const span of matchForm(p, ff.form)) {
      const prev = first.get(ff.category);
      if (prev && (prev.s < span.s || (prev.s === span.s && prev.order <= ff.form.order))) continue;
      first.set(ff.category, {
        s: span.s,
        order: ff.form.order,
        text: surface(p, span, ff.form.spec.pos),
        reason: fillReason(ff.reason, ff.form.spec.s),
      });
    }
  }
  return [...first.entries()]
    .sort((a, b) => a[1].s - b[1].s || a[1].order - b[1].order)
    .map(([category, h]) => ({ category, text: h.text, reason: h.reason }));
}

function detectSlots(p: Prepared): Hit[] {
  const all: Hit[] = [];
  for (const sf of SLOT_FORMS) {
    for (const span of matchForm(p, sf.form)) {
      all.push({
        ...span,
        slot: sf.slot,
        value: sf.value,
        jl: sf.form.j.length,
        order: sf.form.order,
        text: surface(p, span, sf.form.spec.pos),
      });
    }
  }
  // 겹치면 긴 표현이 이긴다 → 같은 길이면 앞에 나온 것 → 사전 순서
  all.sort((a, b) => b.jl - a.jl || a.s - b.s || a.order - b.order);
  const taken: boolean[] = [];
  const kept: Hit[] = [];
  for (const h of all) {
    let free = true;
    for (let i = h.s; i < h.e; i++) {
      if (taken[i]) {
        free = false;
        break;
      }
    }
    if (!free) continue;
    for (let i = h.s; i < h.e; i++) taken[i] = true;
    kept.push(h);
  }
  return kept.sort((a, b) => a.s - b.s || a.order - b.order);
}

function distinctValues<T extends string>(hits: Hit[], slot: Slot): T[] {
  const out: T[] = [];
  for (const h of hits) if (h.slot === slot && !out.includes(h.value as T)) out.push(h.value as T);
  return out;
}

// ─────────────────────────────────────────────────────────────
// 후보
// ─────────────────────────────────────────────────────────────

const UNKNOWN_NOTE = '전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.';
const FORBIDDEN_NOTE = '금지된 표현이 있어 해석 후보를 내지 않습니다. 문장은 전시 제목으로만 보존됩니다.';
/** 본동사가 부정된 문장 — 유물이 한 일을 주장하지 않으므로 후보를 내지 않는다(뜻 반전 방지) */
export const NEGATION_NOTE =
  '부정문(…지 않았다·못 …했다)은 유물이 한 일을 주장하지 않아 해석 후보를 내지 않습니다. 전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.';

// ─────────────────────────────────────────────────────────────
// 부정문 감지 — 문장 끝 쪽 본동사(마지막 작용 표현)가 부정되었는가
// ─────────────────────────────────────────────────────────────

/**
 * 본동사 바로 뒤(띄어쓰기 뺀 글자열)에 오는 부정: -지 않/못하/아니하, -ㄹ 수 없, -ㄴ 것이 아니.
 * 본동사와 부정 사이에는 어간·어미 몇 글자('하' 등)만 허용한다 — '새지 않게 담아 두었다' 처럼
 * 종속절 안의 부정은 본동사 뒤가 아니므로 걸리지 않는다.
 */
const NEG_AFTER =
  /^[가-힣]{0,3}?(?:지(?:는|도|조차|만|를)?(?:않|아니하|아니했|아니한|아니하였|못하|못했|못한|못하였)|(?:수|적|일|리)(?:가|이|는|도|조차)?없|(?:것|게|거|건)(?:이|은|는|도|만)?아니)/;
/** 본동사 앞 짧은 부정 부사 */
const NEG_ADVERB = new Set(['안', '못']);

function negatedMainVerb(p: Prepared, hits: Hit[]): boolean {
  let main: Hit | undefined;
  for (const h of hits) if (h.slot === 'action' && (!main || h.s > main.s)) main = h;
  if (!main) return false;
  if (NEG_AFTER.test(p.chars.slice(main.e).join(''))) return true;
  // '안잡아두었다'(붙여 씀) 또는 '안 잡아두었다'(띄어 씀)
  let ws = main.s;
  while (ws > 0 && !p.wordStart[ws]) ws--;
  const fused = p.chars.slice(ws, main.s).join('');
  if (NEG_ADVERB.has(fused)) return true;
  if (fused === '' && ws > 0) {
    let pw = ws - 1;
    while (pw > 0 && !p.wordStart[pw]) pw--;
    if (NEG_ADVERB.has(p.chars.slice(pw, ws).join(''))) return true;
  }
  return false;
}

function meaningKey(m: Meaning): string {
  return `${m.artifact}|${m.action}|${m.target}|${m.trigger}`;
}

function functionIndex(id: FunctionId | null): number {
  if (!id) return FUNCTION_LIST.length;
  return FUNCTION_LIST.findIndex((f) => f.id === id);
}

function matchesFunction(f: FunctionDef, m: Partial<Meaning>): boolean {
  return (
    (m.artifact === undefined || f.artifact === m.artifact) &&
    (m.action === undefined || f.actions.includes(m.action)) &&
    (m.target === undefined || f.targets.includes(m.target)) &&
    (m.trigger === undefined || f.triggers.includes(m.trigger))
  );
}

/** 근거 사전에 없는 조합일 때 빈 슬롯을 채울 가장 가까운 기능 */
function closestFunction(m: Partial<Meaning>): FunctionDef | undefined {
  let best: FunctionDef | undefined;
  let bestScore = -1;
  for (const f of FUNCTION_LIST) {
    const sc =
      (m.artifact !== undefined && f.artifact === m.artifact ? 8 : 0) +
      (m.action !== undefined && f.actions.includes(m.action) ? 4 : 0) +
      (m.target !== undefined && f.targets.includes(m.target) ? 2 : 0) +
      (m.trigger !== undefined && f.triggers.includes(m.trigger) ? 1 : 0);
    if (sc > bestScore) {
      best = f;
      bestScore = sc;
    }
  }
  return best;
}

interface Draft {
  meaning: Meaning;
  functionId: FunctionId | null;
  inferred: Slot[];
  score: number;
}

function buildCandidates(hits: Hit[], ctx: ParseContext): Draft[] {
  const artifacts = distinctValues<ArtifactId>(hits, 'artifact');
  const actions = distinctValues<ActionSlot>(hits, 'action');
  const targets = distinctValues<TargetSlot>(hits, 'target');
  const triggers = distinctValues<TriggerSlot>(hits, 'trigger');
  const artifactInferred = artifacts.length === 0;
  const artList: ArtifactId[] = artifactInferred ? [ctx.defaultArtifact] : artifacts;
  const actList: (ActionSlot | undefined)[] = actions.length ? actions : [undefined];
  const tgtList: (TargetSlot | undefined)[] = targets.length ? targets : [undefined];
  const trgList: (TriggerSlot | undefined)[] = triggers.length ? triggers : [undefined];

  // 문장 끝 쪽 작용이 본동사('담아 데리고 다녔다' → 데리고 다니다)
  let mainAction: ActionSlot | undefined;
  let mainPos = -1;
  for (const h of hits) {
    if (h.slot === 'action' && h.s > mainPos) {
      mainPos = h.s;
      mainAction = h.value as ActionSlot;
    }
  }
  const chapterArtifacts: ArtifactId[] = CHAPTERS[ctx.chapterId]?.newArtifacts ?? [];

  const drafts: Draft[] = [];
  const score = (m: Meaning, explicit: number, fn: boolean, ac: ActionSlot | undefined): number =>
    explicit * 10 +
    (fn ? 30 : 0) +
    (ac !== undefined && ac === mainAction ? 3 : 0) +
    (chapterArtifacts.includes(m.artifact) ? 2 : 0) +
    (m.artifact === ctx.defaultArtifact ? 1 : 0);

  for (const artifact of artList) {
    for (const ac of actList) {
      for (const tg of tgtList) {
        for (const tr of trgList) {
          const partial: Partial<Meaning> = { artifact };
          if (ac !== undefined) partial.action = ac;
          if (tg !== undefined) partial.target = tg;
          if (tr !== undefined) partial.trigger = tr;
          const explicit =
            (artifactInferred ? 0 : 1) + (ac !== undefined ? 1 : 0) + (tg !== undefined ? 1 : 0) + (tr !== undefined ? 1 : 0);
          const fns = FUNCTION_LIST.filter((f) => matchesFunction(f, partial));
          const fill = (f: FunctionDef): { meaning: Meaning; inferred: Slot[] } => {
            const inferred: Slot[] = [];
            if (artifactInferred) inferred.push('artifact');
            if (ac === undefined) inferred.push('action');
            if (tg === undefined) inferred.push('target');
            if (tr === undefined) inferred.push('trigger');
            return {
              meaning: {
                artifact,
                action: ac ?? (f.actions[0] as ActionSlot),
                target: tg ?? (f.targets[0] as TargetSlot),
                trigger: tr ?? f.defaultTrigger,
              },
              inferred,
            };
          };
          if (fns.length) {
            for (const f of fns) {
              const { meaning, inferred } = fill(f);
              drafts.push({ meaning, functionId: f.id, inferred, score: score(meaning, explicit, true, ac) });
            }
          } else {
            const near = closestFunction(partial);
            if (!near) continue;
            const { meaning, inferred } = fill(near);
            drafts.push({ meaning, functionId: null, inferred, score: score(meaning, explicit, false, ac) });
          }
        }
      }
    }
  }

  const sorted = drafts.sort(
    (a, b) =>
      b.score - a.score ||
      functionIndex(a.functionId) - functionIndex(b.functionId) ||
      (meaningKey(a.meaning) < meaningKey(b.meaning) ? -1 : meaningKey(a.meaning) > meaningKey(b.meaning) ? 1 : 0),
  );

  // 동일 의미 중복 제거 → 근거 사전 기능이 하나라도 맞으면 그것만, 기능마다 가장 좋은 해석 하나
  const seenMeaning = new Set<string>();
  const unique = sorted.filter((d) => {
    const k = meaningKey(d.meaning);
    if (seenMeaning.has(k)) return false;
    seenMeaning.add(k);
    return true;
  });
  const withFn = unique.filter((d) => d.functionId !== null);
  if (withFn.length === 0) return unique.slice(0, 4);
  const seenFn = new Set<FunctionId>();
  return withFn
    .filter((d) => {
      const id = d.functionId as FunctionId;
      if (seenFn.has(id)) return false;
      seenFn.add(id);
      return true;
    })
    .slice(0, 4);
}

function toCandidate(d: Draft, hits: Hit[]): ParseCandidate {
  const matched: ParseCandidate['matched'] = [];
  for (const slot of SLOT_ORDER) {
    if (d.inferred.includes(slot)) continue;
    const h = hits.find((x) => x.slot === slot && x.value === d.meaning[slot]);
    if (h) matched.push({ slot, text: h.text });
  }
  return {
    meaning: d.meaning,
    functionId: d.functionId,
    inferred: d.inferred,
    matched,
    score: d.score,
    gloss: renderMeaning(d.meaning),
  };
}

function slotLabel(slot: Slot, value: string): string {
  switch (slot) {
    case 'artifact':
      return ARTIFACT_TILE_LABELS[value as ArtifactId];
    case 'action':
      return ACTION_LABELS[value as ActionSlot];
    case 'target':
      return TARGET_LABELS[value as TargetSlot];
    case 'trigger':
      return TRIGGER_LABELS[value as TriggerSlot];
  }
}

const SLOT_NAMES: Record<Slot, string> = {
  artifact: '유물',
  action: '작용',
  target: '대상',
  trigger: '발동 조건',
};

/**
 * 자유 문장 → 의미 후보.
 * - 금지 범주 감지 → candidates [], forbidden 사유.
 * - 작용·대상·발동 조건이 하나도 없으면 → unknown true, notes ['전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.'].
 * - 본동사가 부정된 문장('잡아두지 않았다', '못 담았다') → unknown true, notes [NEGATION_NOTE] (뜻을 뒤집어 채택하지 않는다).
 */
export function parseSentence(text: string, ctx: ParseContext): ParseResult {
  const raw = typeof text === 'string' ? text : '';
  const p = prepare(raw);

  const forbidden = detectForbidden(p);
  if (forbidden.length) {
    return { text: raw, candidates: [], forbidden, unknown: false, notes: [FORBIDDEN_NOTE] };
  }

  const hits = detectSlots(p);
  const meaningful = hits.some((h) => h.slot !== 'artifact');
  if (!meaningful) {
    return { text: raw, candidates: [], forbidden: [], unknown: true, notes: [UNKNOWN_NOTE] };
  }
  if (negatedMainVerb(p, hits)) {
    return { text: raw, candidates: [], forbidden: [], unknown: true, notes: [NEGATION_NOTE] };
  }

  const drafts = buildCandidates(hits, ctx);
  if (drafts.length === 0) {
    return { text: raw, candidates: [], forbidden: [], unknown: true, notes: [UNKNOWN_NOTE] };
  }
  const candidates = drafts.map((d) => toCandidate(d, hits));

  const notes: string[] = [];
  if (candidates.length >= 2) notes.push('해석이 둘 이상입니다. 후보 가운데 하나를 고르거나 타일로 확정하세요.');
  const top = candidates[0] as ParseCandidate;
  for (const slot of top.inferred) {
    const label = `‘${slotLabel(slot, top.meaning[slot])}’`;
    notes.push(
      slot === 'artifact'
        ? `유물이 문장에 없어 ${josa(label, '으로/로')} 보았습니다.`
        : `${josa(SLOT_NAMES[slot], '이/가')} 문장에 없어 근거 사전에 따라 ${josa(label, '으로/로')} 추정했습니다.`,
    );
  }
  if (top.functionId === null) notes.push('근거 사전에 없는 조합입니다. 이대로 심사하면 기각됩니다.');
  if (!FIRE_CONTEXT.test(p.compact) && SOUL_COMPILED.some((f) => matchForm(p, f).length > 0)) {
    notes.push('‘혼’이 무엇의 혼인지 문장에 없어 대상으로 읽지 않았습니다.');
  }
  return { text: raw, candidates, forbidden: [], unknown: false, notes };
}

// ─────────────────────────────────────────────────────────────
// 타일 의미 → 과거형 문장
// ─────────────────────────────────────────────────────────────

/** 문장 조립용 대상 명사(타일 라벨의 '소리·울림' 같은 병기 대신 한 낱말) */
const TARGET_NOUN: Record<TargetSlot, string> = {
  darkness: '어둠',
  fire_spirit: '불의 혼',
  sound: '소리',
  light: '빛',
  water: '물',
  muddy_water: '흙탕물',
  bird: '새',
  wind: '바람',
};

const LIVING: TargetSlot[] = ['fire_spirit', 'bird'];

function pastVerb(action: ActionSlot, target: TargetSlot): string {
  switch (action) {
    case 'contain':
      return '담아 두었다';
    case 'carry':
      return LIVING.includes(target) ? '데리고 다녔다' : '날랐다';
    case 'resonate':
      return '울렸다';
    case 'reflect':
      return '비추었다';
    case 'filter':
      return '걸렀다';
    case 'break':
      return '부수었다';
    case 'burn':
      return '태웠다';
    case 'hide':
      return '숨겨 두었다';
  }
}

/** 담는 계열은 '{유물}에', 나머지는 '{유물}(으)로' */
function instrument(artifact: string, action: ActionSlot): string {
  return action === 'contain' || action === 'hide' || action === 'carry' ? `${artifact}에` : josa(artifact, '으로/로');
}

/**
 * 타일로 확정한 의미를 과거형 한국어 문장으로 조립한다.
 * 기본형: "광부들은 {유물}을(를) {조건} {대상}을(를) {작용 과거형}." (예: "광부들은 새장을 열면 어둠을 담아 두었다.")
 * 유물을 목적어로 받지 않는 조건(불이 죽으면·해가 비치면·밤이 되면)은 "광부들은 {조건} {유물}에/으로 {대상}을 …" 으로 쓴다.
 */
export function renderMeaning(m: Meaning): string {
  const art = ARTIFACT_TILE_LABELS[m.artifact] ?? String(m.artifact);
  const tgt = josa(TARGET_NOUN[m.target] ?? String(m.target), '을/를');
  const verb = pastVerb(m.action, m.target);
  const artObj = josa(art, '을/를');
  switch (m.trigger) {
    case 'on_open':
      return `광부들은 ${artObj} 열면 ${tgt} ${verb}.`;
    case 'on_strike':
      return `광부들은 ${artObj} 치면 ${tgt} ${verb}.`;
    case 'on_lift':
      return `광부들은 ${artObj} 들어 올리면 ${tgt} ${verb}.`;
    case 'on_pour':
      return `광부들은 ${art}에 부으면 ${tgt} ${verb}.`;
    case 'on_fire_dies':
    case 'on_sunlight':
    case 'on_night': {
      const cond = m.trigger === 'on_fire_dies' ? '불이 죽으면' : m.trigger === 'on_sunlight' ? '해가 비치면' : '밤이 되면';
      const v2 = m.action === 'carry' ? `담아 ${verb}` : verb;
      return `광부들은 ${cond} ${instrument(art, m.action)} ${tgt} ${v2}.`;
    }
    default:
      return `광부들은 ${artObj} ${TRIGGER_LABELS[m.trigger as TriggerSlot] ?? ''} ${tgt} ${verb}.`.replace(/\s+/g, ' ');
  }
}
