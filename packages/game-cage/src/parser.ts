/**
 * 한국어 표현 사전 → 가능한 구조(Meaning) 후보.  [담당: 문장사전·심사 작업자]
 * 순수 함수, 결정론적, 네트워크/모델 없음. 클라이언트(실시간 제안)와 서버(저장) 양쪽에서 쓴다.
 * Node 전용 API 를 쓰지 않는다(브라우저에서도 그대로 실행).
 *
 * 처리 순서 (DESIGN §11)
 *  1. 정규화: NFKC(전각·호환 자모), 한글 채움 문자 제거, 낱자 풀어쓰기 다시 모으기, NFC, 문장부호 → 공백, 공백 정리.
 *     띄어쓰기를 뺀 글자열과 낱말 첫머리 표시를 따로 만든다.
 *  2. 한글을 자모로 풀어(겹모음도 풀어서) 사전 표면형과 비교 — 띄어쓰기·어미·조사 변형 흡수.
 *  3. 금지 범주가 하나라도 있으면 후보 없이 forbidden 사유만 낸다.
 *  4. 슬롯 표현을 모두 찾고, 겹치면 긴 표현이 이긴다.
 *  5. 본동사(문장 끝 쪽 작용 표현)가 부정되었으면 후보 없이 unknown(부정문).
 *  6. 최소 근거(아래 MIN_EXPLICIT_SLOTS): 문장에서 맞은 칸이 모자라면 후보 없이 unknown.
 *  7. 감지된 값의 조합마다 근거 사전 기능과 맞춰 보고, 빈 슬롯은 기능의 기본값으로 추정(inferred).
 *  8. 점수 내림차순, 동일 의미·동일 기능 중복 제거, 최대 4개.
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

// ── 낱자 풀어쓰기(ㅇㅕㅇㅇㅝㄴㅎㅣ) 다시 모으기 ──
// NFKC 를 거치면 호환 자모(ㄱ U+3131…)·반각 자모는 조합형 첫소리(U+1100…)·가운뎃소리(U+1161…)가 되고
// 첫소리+가운뎃소리는 음절로 합쳐진다. 남은 낱자만 앞 음절의 받침·겹모음으로 붙인다.

const JAMO_L0 = 0x1100;
const JAMO_V0 = 0x1161;
/** 첫소리 번호 → 받침 번호(받침이 될 수 없는 ㄸ·ㅃ·ㅉ 은 0) */
const L_TO_T = [1, 2, 4, 7, 0, 8, 16, 17, 0, 19, 20, 21, 22, 0, 23, 24, 25, 26, 27];
/** 받침 + 첫소리 → 겹받침 */
const T_PLUS_L: Record<string, number> = {
  '1:9': 3,
  '4:12': 5,
  '4:18': 6,
  '8:0': 9,
  '8:6': 10,
  '8:7': 11,
  '8:9': 12,
  '8:16': 13,
  '8:17': 14,
  '8:18': 15,
  '17:9': 18,
};
/** 가운뎃소리 + 가운뎃소리 → 겹모음 */
const V_PLUS_V: Record<string, number> = { '8:0': 9, '8:1': 10, '8:20': 11, '13:4': 14, '13:5': 15, '13:20': 16, '18:20': 19 };
/** 받침 → [남는 받침, 다음 음절로 옮길 첫소리] (뒤에 모음 낱자가 올 때) */
const T_SPLIT: Record<number, [number, number]> = {
  1: [0, 0], 2: [0, 1], 3: [1, 9], 4: [0, 2], 5: [4, 12], 6: [4, 18], 7: [0, 3], 8: [0, 5], 9: [8, 0], 10: [8, 6],
  11: [8, 7], 12: [8, 9], 13: [8, 16], 14: [8, 17], 15: [8, 18], 16: [0, 6], 17: [0, 7], 18: [17, 9], 19: [0, 9],
  20: [0, 10], 21: [0, 11], 22: [0, 12], 23: [0, 14], 24: [0, 15], 25: [0, 16], 26: [0, 17], 27: [0, 18],
};
/** 낱자(조합형·호환·반각·옛한글 자모) */
const LOOSE_JAMO = /[ᄀ-ᇿㄱ-ㆎﾠ-ￜꥠ-꥿ힰ-퟿]/;
/** 한글 채움 문자 — 보이지 않는 '글자'라 문장부호 제거에 걸리지 않는다 */
const HANGUL_FILLER = /[ᅟᅠㅤﾠ]/g;

function syllable(l: number, v: number, t: number): string {
  return String.fromCharCode(HANGUL_BASE + (l * 21 + v) * 28 + t);
}

function composeLooseJamo(s: string): string {
  const out: string[] = [];
  for (const ch of Array.from(s)) {
    const c = ch.codePointAt(0) ?? 0;
    const prevCh = out[out.length - 1];
    const pc = prevCh === undefined ? -1 : (prevCh.codePointAt(0) ?? -1);
    const prevSyl = pc >= HANGUL_BASE && pc <= HANGUL_LAST ? pc - HANGUL_BASE : -1;
    if (c >= JAMO_L0 && c <= JAMO_L0 + 18) {
      // 첫소리 낱자: 앞 음절의 받침(또는 겹받침)으로
      const li = c - JAMO_L0;
      if (prevSyl >= 0) {
        const t = prevSyl % 28;
        const base = prevSyl - t;
        const nt = t === 0 ? (L_TO_T[li] ?? 0) : (T_PLUS_L[`${t}:${li}`] ?? 0);
        if (nt) {
          out[out.length - 1] = String.fromCharCode(HANGUL_BASE + base + nt);
          continue;
        }
      }
      out.push(' ');
      continue;
    }
    if (c >= JAMO_V0 && c <= JAMO_V0 + 20) {
      // 가운뎃소리 낱자: 앞 음절과 겹모음, 또는 앞 음절 받침을 데려와 새 음절
      const vi = c - JAMO_V0;
      if (prevSyl >= 0) {
        const t = prevSyl % 28;
        const l = Math.floor(prevSyl / 588);
        const v = Math.floor((prevSyl % 588) / 28);
        if (t === 0) {
          const nv = V_PLUS_V[`${v}:${vi}`];
          if (nv !== undefined) {
            out[out.length - 1] = syllable(l, nv, 0);
            continue;
          }
        } else {
          const [keep, move] = T_SPLIT[t] as [number, number];
          out[out.length - 1] = syllable(l, v, keep);
          out.push(syllable(move, vi, 0));
          continue;
        }
      }
      out.push(' ');
      continue;
    }
    if (LOOSE_JAMO.test(ch)) {
      // 붙일 곳 없는 받침 낱자·옛한글 자모 → 끼워 넣은 잡음으로 보고 공백
      out.push(' ');
      continue;
    }
    out.push(ch);
  }
  return out.join('');
}

/**
 * 비교용 정규화: NFKC(전각 영문 ｔｅｌｅｐｏｒｔ → teleport, 호환 자모 → 조합형) → 채움 문자 제거 →
 * 낱자 모으기 → NFC → 문장부호를 공백으로 → 공백 정리.
 */
function normalizeText(text: string): string {
  let s = text.normalize('NFKC').replace(HANGUL_FILLER, ' ');
  if (LOOSE_JAMO.test(s)) s = composeLooseJamo(s);
  return s
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function prepare(text: string): Prepared {
  const norm = normalizeText(text);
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
/** 최소 근거에 못 미쳐 후보를 내지 않을 때 안내 끝말(심사 사유 판별에도 쓴다) */
export const SPARSE_NOTE_TAIL = '나머지 칸을 추정으로 채워 뜻을 지어내지 않습니다.';

/*
 * 최소 근거 규칙 — 사용자가 쓰지 않은 뜻을 지어내지 않는다(DESIGN §11 "모르는 문구는 전시 제목으로 보존").
 *  (가) 문장에서 실제로 맞은 칸(유물·작용·대상·발동 조건 가운데 서로 다른 칸 수)이 2개 이상이어야 후보를 낸다.
 *       유물은 문장에 쓴 경우만 센다 — 문장에 없어 논문 대상 유물(defaultArtifact)로 본 것은 세지 않는다.
 *       예: '…틈에 넣었다'(작용 하나) → unknown, '종판을 울리게 했다'(유물+작용) → 공명, '어둠을 잡아두었다'(작용+대상) → 어둠 담기.
 *  (나) 근거 사전에 맞는 기능이 하나도 없어 '가장 가까운 기능'에서 빈 칸을 빌려 와야 하는 조합(functionId null)은
 *       작용·대상·발동 조건 가운데 2개 이상이 문장에서 맞아야 한다(빌려 오는 추정이 한 칸 이하).
 *       예: '새장을 부수었다'(유물+작용, 기능 없음) → unknown, '새장에 바람을 담았다'(작용+대상) → 기능 없는 후보(심사에서 기각).
 */
const MIN_EXPLICIT_SLOTS = 2;
const MIN_EXPLICIT_CORE_WITHOUT_FUNCTION = 2;
const FORBIDDEN_NOTE = '금지된 표현이 있어 해석 후보를 내지 않습니다. 문장은 전시 제목으로만 보존됩니다.';
/** 본동사가 부정된 문장 — 유물이 한 일을 주장하지 않으므로 후보를 내지 않는다(뜻 반전 방지) */
export const NEGATION_NOTE =
  '부정문(…지 않았다·못 …했다)은 유물이 한 일을 주장하지 않아 해석 후보를 내지 않습니다. 전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.';

// ─────────────────────────────────────────────────────────────
// 부정문 감지 — 문장 끝 쪽 본동사(마지막 작용 표현)가 부정되었는가
// ─────────────────────────────────────────────────────────────

/*
 * 부정이 본동사 자체에 걸렸을 때만 부정문이다. 본동사 낱말과 그 바로 뒤 낱말(보조 용언·부정 용언)만 본다.
 *  - 긴 부정: 본동사 낱말 끝이 '-지(는·도·만…)'이고 다음 낱말이 '않/못하/아니하…'   (잡아두지 않았다, 보관하지는 않았다)
 *             붙여 쓴 '잡아두지않았다'도 같다.
 *  - 보조 용언: 본동사가 '-아/-어/-게/-고'로 끝나고 다음 낱말이 '두지·놓지·주지·하지…' + 부정 (담아 놓지 않았다, 울리게 하지 않았다)
 *  - 명사구 부정: 본동사 관형형(-ㄴ/-ㄹ/-던) 바로 뒤 '수·적·리 + 없', '것·게 + 아니' (담을 수 없었다, 잡아둔 것이 아니다)
 *  - 짧은 부정: 본동사 바로 앞 '안·못' (안 잡아두었다, 못 담았다)
 * 본동사 뒤에 붙은 다른 동사의 부정 절('담았지만 새지 않았다', '잡아두어 길을 잃지 않았다')과
 * 종속절 '않게·않도록', 장소 '안'은 부정문이 아니다.
 */
const NEG_V = '(?:않|아니하|아니했|아니한|아니하였|아니해|못하|못했|못한|못하였|못해)';
const JI = '지(?:는|도|조차|만|를|가)?';
/** 보조 용언 어간(활용 축약형 포함) */
const AUX = '(?:두|둬|뒀|놓|놔|놨|주|줘|줬|버리|버려|버렸|내|냈|하|해|했|드리|드려|드렸|보|봐|봤|대|댔|있|가|갔|오|와|왔|시키|시켜|시켰)';
/** 본동사 낱말 안에서 바로 부정(붙여 씀 포함). 앞 두 글자까지는 어간 나머지('하'·'시키'·'리')로 본다 */
const RE_FUSED_NEG = new RegExp(`^[^지]{0,2}${JI}${NEG_V}`);
/** 본동사 낱말이 '-지'로 끝남 → 다음 낱말이 부정 용언이어야 한다 */
const RE_JI_END = new RegExp(`^[^지]{0,2}${JI}$`);
const RE_NEG_START = new RegExp(`^${NEG_V}`);
/** 다음 낱말이 보조 용언 + 부정(붙여 씀) / 보조 용언 + '-지' */
const RE_AUX_FUSED_NEG = new RegExp(`^${AUX}${JI}${NEG_V}`);
const RE_AUX_JI = new RegExp(`^${AUX}${JI}$`);
/** 보조 용언 앞 본동사 끝(연결 어미) */
const RE_AUX_LINK = /^(?:아|어|여|게|고|서|아서|어서|여서|려|으려|려고|으려고)?$/;
/** 관형형 뒤 명사구 부정 */
const RE_NOMINAL_NEG = /^(?:(?:수|적|리)(?:가|이|는|도|조차)?없|(?:것|게|거|건)(?:이|은|는|도|만)?아니)/;
/** 관형형이 아닌데 받침 ㄴ 으로 끝나는 연결 어미(…지만·…으면) — 명사구 부정 앞 글자로 인정하지 않는다 */
const NOT_ADNOMINAL = new Set(['만', '면']);
/** 본동사 앞 짧은 부정 부사 */
const NEG_ADVERB = new Set(['안', '못']);

/** i 가 든 낱말의 끝(미포함) */
function wordEndAt(p: Prepared, i: number): number {
  let e = i + 1;
  while (e < p.chars.length && !p.wordStart[e]) e++;
  return e;
}

/** i 가 든 낱말의 시작 */
function wordStartAt(p: Prepared, i: number): number {
  let s = i;
  while (s > 0 && !p.wordStart[s]) s--;
  return s;
}

/** 받침이 ㄴ·ㄹ 인 글자(관형형 어미 자리) */
function adnominalEnding(ch: string | undefined): boolean {
  if (!ch || NOT_ADNOMINAL.has(ch)) return false;
  const code = ch.codePointAt(0) ?? 0;
  if (code < HANGUL_BASE || code > HANGUL_LAST) return false;
  const t = (code - HANGUL_BASE) % 28;
  return t === 4 || t === 8;
}

/** [s, e) 에 놓인 용언(본동사)이 부정되었는가 */
function predicateNegated(p: Prepared, s: number, e: number): boolean {
  const we = wordEndAt(p, e - 1);
  const tail = p.chars.slice(e, we).join('');
  const w1End = we < p.chars.length ? wordEndAt(p, we) : we;
  const w1 = p.chars.slice(we, w1End).join('');
  const w2 = w1End < p.chars.length ? p.chars.slice(w1End, wordEndAt(p, w1End)).join('') : '';

  // 사전 표면형이 '-지'까지 품은 경우('담지')는 그 '지'부터 본다
  const tails = p.chars[e - 1] === '지' ? [tail, `지${tail}`] : [tail];
  for (const t of tails) {
    if (RE_FUSED_NEG.test(t)) return true;
    if (RE_JI_END.test(t) && RE_NEG_START.test(w1)) return true;
  }
  if (RE_AUX_LINK.test(tail)) {
    if (RE_AUX_FUSED_NEG.test(w1)) return true;
    if (RE_AUX_JI.test(w1) && RE_NEG_START.test(w2)) return true;
  }
  // 명사구 부정: 관형형 어미 바로 뒤(같은 낱말에 붙었거나 다음 낱말 첫머리)
  const seq = tail + w1 + w2;
  for (let i = 0; i <= Math.min(tail.length, 2); i++) {
    const before = i === 0 ? p.chars[e - 1] : tail[i - 1];
    if (adnominalEnding(before) && RE_NOMINAL_NEG.test(seq.slice(i))) return true;
  }
  // '안잡아두었다'(붙여 씀) 또는 '안 잡아두었다'(띄어 씀)
  const ws = wordStartAt(p, s);
  const fused = p.chars.slice(ws, s).join('');
  if (NEG_ADVERB.has(fused)) return true;
  if (fused === '' && ws > 0) {
    const pw = wordStartAt(p, ws - 1);
    if (NEG_ADVERB.has(p.chars.slice(pw, ws).join(''))) return true;
  }
  return false;
}

/**
 * 작용 표현이 하나도 없을 때: 사전에 없는 동사가 본동사이므로 문장 끝 서술어의 부정을 본다
 * ('새장에 어둠을 모으지 않았다' — 대상·유물만으로 후보를 만들면 뜻이 뒤집힌다).
 */
function finalPredicateNegated(p: Prepared): boolean {
  const n = p.chars.length;
  if (n === 0) return false;
  const starts: number[] = [];
  for (let i = 0; i < n; i++) if (p.wordStart[i]) starts.push(i);
  const word = (k: number): string => {
    const s = starts[k];
    if (s === undefined) return '';
    return p.chars.slice(s, starts[k + 1] ?? n).join('');
  };
  const k = starts.length - 1;
  const last = word(k);
  const prev = word(k - 1);
  const prev2 = word(k - 2);
  const fusedNeg = new RegExp(`${JI}${NEG_V}`);
  if (fusedNeg.test(last)) return true; // 모으지않았다
  if (RE_NEG_START.test(last) && new RegExp(`${JI}$`).test(prev)) return true; // 모으지 않았다
  // 모을 수 없었다 · 모은 것이 아니다
  if (RE_NOMINAL_NEG.test(prev + last) && adnominalEnding(Array.from(prev2).pop())) return true;
  if (RE_NOMINAL_NEG.test(last) && adnominalEnding(Array.from(prev).pop())) return true;
  // 안 모았다 · 못 모았다
  if (NEG_ADVERB.has(prev)) return true;
  return false;
}

function negatedMainVerb(p: Prepared, hits: Hit[]): boolean {
  let main: Hit | undefined;
  for (const h of hits) if (h.slot === 'action' && (!main || h.s > main.s)) main = h;
  if (!main) return finalPredicateNegated(p);
  return predicateNegated(p, main.s, main.e);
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

/** '‘넣었다’(작용)·‘새장’(유물)' — 문장에서 읽힌 칸을 문장 순서대로 */
function readList(hits: Hit[]): string {
  const seen = new Set<Slot>();
  const parts: string[] = [];
  for (const h of hits) {
    if (seen.has(h.slot)) continue;
    seen.add(h.slot);
    parts.push(`‘${h.text}’(${SLOT_NAMES[h.slot]})`);
  }
  return parts.join('·');
}

function sparseResult(raw: string, hits: Hit[], noFunction: boolean): ParseResult {
  const list = readList(hits);
  const detail = noFunction
    ? `문장에서 읽은 것은 ${list}뿐이고 근거 사전에 맞는 기능이 없습니다 — ${SPARSE_NOTE_TAIL}`
    : `문장에서 읽은 것은 ${list}뿐입니다 — ${SPARSE_NOTE_TAIL}`;
  return { text: raw, candidates: [], forbidden: [], unknown: true, notes: [UNKNOWN_NOTE, detail] };
}

/**
 * 자유 문장 → 의미 후보.
 * - 금지 범주 감지 → candidates [], forbidden 사유.
 * - 작용·대상·발동 조건이 하나도 없으면 → unknown true, notes ['전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.'].
 * - 본동사가 부정된 문장('잡아두지 않았다', '못 담았다') → unknown true, notes [NEGATION_NOTE] (뜻을 뒤집어 채택하지 않는다).
 * - 최소 근거 규칙(MIN_EXPLICIT_SLOTS 위 설명)에 못 미치면 → unknown true, notes [UNKNOWN_NOTE, '…{SPARSE_NOTE_TAIL}'].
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
  const present = SLOT_ORDER.filter((slot) => hits.some((h) => h.slot === slot));
  if (present.length < MIN_EXPLICIT_SLOTS) return sparseResult(raw, hits, false);

  const drafts = buildCandidates(hits, ctx);
  if (drafts.length === 0) {
    return { text: raw, candidates: [], forbidden: [], unknown: true, notes: [UNKNOWN_NOTE] };
  }
  if (drafts.every((d) => d.functionId === null)) {
    const core = present.filter((slot) => slot !== 'artifact').length;
    if (core < MIN_EXPLICIT_CORE_WITHOUT_FUNCTION) return sparseResult(raw, hits, true);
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
// 원문이 확정된 뜻을 말하는가 — 도록·전시 '승인 문장' 판정(engine/gate.ts approvedSentence)
// ─────────────────────────────────────────────────────────────

/** 장 순서대로 이 유물이 새로 나오는 장(파서 점수용 맥락일 뿐 판정에는 영향 없음) */
function chapterOfArtifact(artifact: ArtifactId): ParseContext['chapterId'] {
  for (const id of Object.keys(CHAPTERS) as ParseContext['chapterId'][]) {
    if (CHAPTERS[id]?.newArtifacts.includes(artifact)) return id;
  }
  return 'mine';
}

/**
 * 원문 그대로를 '승인 문장'으로 쓸 수 있는가. 결정론적이며 파서 결과만 쓴다.
 * false: 원문이 비었거나, 금지 표현(forbidden)·해석 불가(unknown: 사전에 없음·부정문·최소 근거 미달)이거나,
 *        문장에서 읽힌 칸 가운데 확정된 뜻과 다른 값이 있을 때(어둠 문장 + 불의 혼 타일).
 * true : 문장에서 읽힌 칸마다 확정된 뜻의 값이 들어 있다(문장에 없던 칸은 무엇이든 — 근거 사전으로 추정되는 자리).
 * 유물을 문장에 쓰지 않았으면 확정된 뜻의 유물(논문 대상 유물)로 본다.
 */
export function rawTextExpresses(text: string, meaning: Meaning): boolean {
  if (typeof text !== 'string' || text.trim().length === 0) return false;
  const r = parseSentence(text, { chapterId: chapterOfArtifact(meaning.artifact), defaultArtifact: meaning.artifact });
  if (r.forbidden.length > 0 || r.unknown || r.candidates.length === 0) return false;
  const hits = detectSlots(prepare(text));
  for (const slot of SLOT_ORDER) {
    const said = distinctValues<string>(hits, slot);
    if (said.length > 0 && !said.includes(meaning[slot])) return false;
  }
  return true;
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
