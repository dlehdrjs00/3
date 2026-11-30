/**
 * analyze(text, dict, opts): 정규화 → 문자 부류 → 어절 분석(색인 조회 + 동적 계획법) → 형태·이동·오류.
 *
 * 결정 규칙(순서대로, wm-rules-1):
 *  R1 완전 덮기: 어절의 모든 글자가 단어로 덮여야 한다. 아니면 어절 전체가 오류 형태 하나.
 *  R2 긴 표현 우선: 단어 수가 가장 적은 분해. 같으면(보강) 이동어 단어가 더 많은 분해, 그래도 같으면
 *     앞 단어가 더 긴 분해. 보강 규칙은 띄어쓰기를 뺀 문자열로 이동어를 무료어 조합으로 바꾸는 우회를 막는다.
 *  R3 보조용언 자리: 앞 형태 꼬리가 허가 조건이면(같은 어절 또는 공백만 사이에 둔 앞 어절의 마지막 형태)
 *     보조용언 읽기(무료)를 고른다. 보조 전용 항목은 그 밖의 자리에서 분석되지 않는다.
 *  R4 동형어: 같은 구간·같은 구조에서 이동 표제어가 둘 이상이면 ambiguous + pendingSenses, 선택으로 확정.
 *     구조 우선순위: 용언·하다 활용 > 기본형 > 계사 결합 > 조사 결합 > 등록 표면형(앞선 구조만 비교).
 *  R5 무료/이동 동형은 compileDict 시점에 예외 표로만 해결(여기서는 충돌이 없다).
 *  R6 대명사 조사 결합형은 명시 목록(사전)으로만.
 *  R7 호격 조사는 배역명 뒤에서만(사전 컴파일 시 배역명에만 생성).
 *
 * 규칙 보강(wm-rules-1, docs/EXCEPTIONS.md 2절):
 *  조사 닫기: 조사·서술격 조사로 끝난 낱말 뒤에는 같은 어절에서 다른 낱말이 오지 않는다('4랑해', '너랑해', '일요일에'를 나눠 읽지 않음).
 *  용언 닫기: 용언 활용형(관형형·-기 명사형 제외) 뒤에는 같은 어절에서 용언(보조용언 포함)만 온다('사이'·'사전'을 [사다] + 체언으로 나누지 않음).
 *  숫자 어절: 숫자 토큰은 단위·조사만 받는다(어절 전체가 숫자 낱말 하나). 앞말에 붙은 숫자('사1랑')는 형식 오류.
 *  문맥 규칙: 맨형 '전'은 시간 앞말 뒤에서 [전], '자기'는 [전] 앞에서 [자다](세는 쪽으로만 바꾼다).
 */
import {
  MAX_TEXT_LEN,
  type Analysis,
  type AnalysisError,
  type AnalysisErrorCode,
  type AnalyzeOptions,
  type CompiledDict,
  type FreeCategoryId,
  type Morph,
  type MoveLine,
  type PendingSense,
  type SenseChoice,
  type Suggestion,
} from '../contracts.ts';
import { normalizeMoves } from '../ledger/pure.ts';
import type { Cand, Engine, NumSuffix, TailKey } from './compile.ts';
import { choseong, finalClass, jamoEditDistance, toJamo } from './hangul.ts';
import { charClass, normalizeText, TRANSPARENT_PUNCT, type CharClass } from './normalize.ts';

/** 이보다 긴 본문은 세부 분석 없이 전체를 오류 형태 하나로 둔다(TOO_LONG은 어차피 전송 불가) */
const HARD_CAP = MAX_TEXT_LEN * 5;
const MAX_SUGGESTIONS = 3;
/**
 * 편집거리 제안(비용이 큰 부분)을 계산하는 오류 어절 수 상한. 그 뒤 오류는 제안 없이 안내만 준다.
 * 무작위 글자로 채운 긴 본문이 서버·브라우저에서 분석 한 번에 수백 ms 를 쓰지 않게 한다.
 */
const MAX_NEAR_SUGGESTED = 4;

// ---------------------------------------------------------------------------
// 토큰
// ---------------------------------------------------------------------------

interface NumPart {
  start: number;
  end: number;
  text: string;
}

type Token =
  | { t: 'space'; start: number; end: number }
  | { t: 'punct'; start: number; end: number } // 경계 부호
  | { t: 'quote'; start: number; end: number } // 어절 밖 투명 부호
  | { t: 'jamo'; start: number; end: number }
  | { t: 'bad'; code: 'FOREIGN' | 'EMOJI' | 'CONTROL'; start: number; end: number }
  | { t: 'unit'; start: number; end: number; num: NumPart | null; syl: string[]; off: number[] };

interface CP {
  ch: string;
  start: number;
  end: number;
  cls: CharClass;
}

function codePoints(s: string): CP[] {
  const out: CP[] = [];
  for (let i = 0; i < s.length; ) {
    const cp = s.codePointAt(i) as number;
    const ch = String.fromCodePoint(cp);
    out.push({ ch, start: i, end: i + ch.length, cls: charClass(ch) });
    i += ch.length;
  }
  return out;
}

function tokenize(s: string): Token[] {
  const cps = codePoints(s);
  const n = cps.length;
  const toks: Token[] = [];

  /** k부터 한글 음절(사이의 투명 부호 포함)을 모은다 */
  const scanHangul = (k: number): { syl: string[]; off: number[]; next: number } => {
    const syl: string[] = [];
    const off: number[] = [];
    let j = k;
    while (j < n) {
      const c = cps[j];
      if (c.cls === 'hangul') {
        syl.push(c.ch);
        off.push(c.start);
        j++;
        continue;
      }
      if (c.cls === 'quote' && syl.length > 0) {
        let q = j;
        while (q < n && cps[q].cls === 'quote') q++;
        if (q < n && cps[q].cls === 'hangul') {
          j = q;
          continue;
        }
      }
      break;
    }
    return { syl, off, next: j };
  };

  const runOf = (k: number, pred: (c: CP) => boolean): number => {
    let j = k;
    while (j < n && pred(cps[j])) j++;
    return j;
  };

  let k = 0;
  while (k < n) {
    const c = cps[k];
    switch (c.cls) {
      case 'space':
        toks.push({ t: 'space', start: c.start, end: c.end });
        k++;
        break;
      case 'punct':
        toks.push({ t: 'punct', start: c.start, end: c.end });
        k++;
        break;
      case 'quote':
        toks.push({ t: 'quote', start: c.start, end: c.end });
        k++;
        break;
      case 'digit': {
        let j = runOf(k, (x) => x.cls === 'digit');
        while (j + 1 < n && (cps[j].ch === ':' || cps[j].ch === '.') && cps[j + 1].cls === 'digit') {
          j = runOf(j + 1, (x) => x.cls === 'digit');
        }
        const num: NumPart = { start: c.start, end: cps[j - 1].end, text: s.slice(c.start, cps[j - 1].end) };
        const h = j < n && cps[j].cls === 'hangul' ? scanHangul(j) : { syl: [], off: [], next: j };
        const end = h.syl.length ? h.off[h.off.length - 1] + 1 : num.end;
        toks.push({ t: 'unit', start: num.start, end, num, syl: h.syl, off: h.off });
        k = h.next;
        break;
      }
      case 'hangul': {
        const h = scanHangul(k);
        toks.push({ t: 'unit', start: c.start, end: h.off[h.off.length - 1] + 1, num: null, syl: h.syl, off: h.off });
        k = h.next;
        break;
      }
      case 'jamo': {
        const j = runOf(k, (x) => x.cls === 'jamo');
        toks.push({ t: 'jamo', start: c.start, end: cps[j - 1].end });
        k = j;
        break;
      }
      case 'foreign': {
        const j = runOf(k, (x) => x.cls === 'foreign');
        toks.push({ t: 'bad', code: 'FOREIGN', start: c.start, end: cps[j - 1].end });
        k = j;
        break;
      }
      case 'control': {
        const j = runOf(k, (x) => x.cls === 'control');
        toks.push({ t: 'bad', code: 'CONTROL', start: c.start, end: cps[j - 1].end });
        k = j;
        break;
      }
      default: {
        // emoji, colon(숫자 사이가 아닌 ':')
        const j = runOf(k, (x) => x.cls === 'emoji' || x.cls === 'colon');
        toks.push({ t: 'bad', code: 'EMOJI', start: c.start, end: cps[j - 1].end });
        k = j;
        break;
      }
    }
  }
  return toks;
}

// ---------------------------------------------------------------------------
// 단어 읽기와 동적 계획법
// ---------------------------------------------------------------------------

interface Reading {
  kind: 'move' | 'free' | 'ambiguous';
  lexemeIds: string[];
  cand: Cand;
  tail: TailKey | null;
  /** 조사로 끝난 낱말(같은 어절에서 뒤에 낱말이 올 수 없다) */
  closes: boolean;
}

const readingCache = new WeakMap<Engine, Map<string, Reading | null>>();

function makeReading(list: Cand[]): Reading {
  const all = list.filter((c) => c.move);
  if (all.length) {
    // R4 '같은 구조': 구조 우선순위(용언·하다 활용 < 기본형 < 계사 < 조사 결합 < 등록 표면형)가 가장 앞선 읽기들만 비교한다.
    // 예: '사과하고' = [사과하다]+고(활용)가 [사과]+하고(조사)보다 앞선다 → 뜻 선택 없이 사과하다.
    const top = Math.min(...all.map((c) => c.prio));
    const movers = all.filter((c) => c.prio === top);
    const ids = [...new Set(movers.map((c) => c.lexemeId as string))].sort();
    return { kind: ids.length > 1 ? 'ambiguous' : 'move', lexemeIds: ids, cand: movers[0], tail: movers[0].tail, closes: movers[0].closes };
  }
  // 무료 읽기가 여럿이면(예: '네' = 대명사·응답) 같은 우선순위 안에서 응답을 대표로 보인다(설명용, 이동에는 영향 없음)
  const top = Math.min(...list.map((c) => c.prio));
  const tops = list.filter((c) => c.prio === top);
  const rep = tops.find((c) => c.freeCat === 'response') ?? tops[0];
  // 대표 읽기에 꼬리가 없으면 다른 무료 읽기의 단위·관형 꼬리(NUM·ADN)를 쓴다('네 거' = 너의 거). 보조용언 꼬리는 보태지 않는다.
  const tail = rep.tail ?? tops.find((c) => c.tail === 'ADN' || c.tail === 'NUM')?.tail ?? null;
  return { kind: 'free', lexemeIds: [], cand: rep, tail, closes: rep.closes };
}

/** 구간 표면형 key를 앞 꼬리 tailIn 아래에서 읽는다(R3·게이트 처리). 읽을 수 없으면 null */
function readingAt(engine: Engine, key: string, tailIn: TailKey | null): Reading | null {
  let cache = readingCache.get(engine);
  if (!cache) {
    cache = new Map();
    readingCache.set(engine, cache);
  }
  // 색인에 없는 문자열은 캐시하지 않는다(임의 입력으로 캐시가 끝없이 커지지 않게)
  if (!engine.index.has(key)) return null;
  const ck = `${tailIn ?? '-'}|${key}`;
  if (cache.has(ck)) return cache.get(ck) as Reading | null;
  const r = computeReading(engine, key, tailIn);
  cache.set(ck, r);
  return r;
}

function computeReading(engine: Engine, key: string, tailIn: TailKey | null): Reading | null {
  const list = engine.index.get(key);
  if (!list) return null;
  const permitted = (c: Cand): boolean => tailIn !== null && !!c.gate && c.gate.includes(tailIn);
  // R3: 허가 자리에서는 보조용언 읽기(무료)
  const aux = list.filter((c) => c.gateKind === 'aux' && permitted(c));
  if (aux.length) return makeReading(aux);
  const plain = list.filter((c) => c.gateKind === null);
  // 이동어가 있으면 단위·의존 명사 읽기보다 이동어(보수적)
  if (plain.some((c) => c.move)) return makeReading(plain);
  const gated = list.filter((c) => (c.gateKind === 'unit' || c.gateKind === 'bound') && permitted(c));
  if (gated.length) return makeReading(gated);
  if (plain.length) return makeReading(plain);
  return null;
}

interface Word {
  len: number;
  reading: Reading;
}

interface Decomp {
  count: number;
  moving: number;
  lens: number[];
  words: Word[];
}

/** R2(+보강) 비교: a가 b보다 나은가 */
function better(a: Decomp, b: Decomp): boolean {
  if (a.count !== b.count) return a.count < b.count;
  if (a.moving !== b.moving) return a.moving > b.moving;
  const n = Math.min(a.lens.length, b.lens.length);
  for (let i = 0; i < n; i++) if (a.lens[i] !== b.lens[i]) return a.lens[i] > b.lens[i];
  return false;
}

const TAIL_INDEX: Record<string, number> = { '-': 0, EO: 1, GO: 2, JI: 3, GE: 4, EOYA: 5, EODO: 6, MYEON: 7, NUM: 8, ADN: 9 };

/** 용언 활용형 읽기인가(어미가 붙은 용언·하다 결합·보조용언, 활용하는 낱말의 등록 표면형) */
function isPredicate(r: Reading): boolean {
  return r.cand.endingId !== undefined;
}

/**
 * 용언 닫기: 이 낱말 뒤에는 같은 어절에서 용언만 올 수 있는가.
 * 관형형(뒤에 의존 명사·체언이 온다)과 -기 명사형(먹기전에)은 닫지 않는다.
 */
function endsPredicate(r: Reading): boolean {
  return isPredicate(r) && r.tail !== 'ADN' && r.cand.endingId !== 'base-기';
}

/**
 * 어절 syl[start..] 의 최선 분해(R1·R2). loose 가 true 면 '조사 닫기'·'용언 닫기'를 풀고 푼다(띄어쓰기 제안용, 판정에는 쓰지 않는다).
 */
function solveFrom(engine: Engine, syl: string[], start: number, tailIn: TailKey | null, loose = false): Decomp | null {
  const n = syl.length;
  const memo = new Map<number, Decomp | null>();
  /** afterPred: 같은 어절에서 바로 앞 낱말이 용언 활용형(용언 닫기) */
  const best = (pos: number, tail: TailKey | null, afterPred: boolean): Decomp | null => {
    if (pos === n) return { count: 0, moving: 0, lens: [], words: [] };
    const mk = pos * 32 + TAIL_INDEX[tail ?? '-'] * 2 + (afterPred ? 1 : 0);
    if (memo.has(mk)) return memo.get(mk) as Decomp | null;
    let bestD: Decomp | null = null;
    const maxL = Math.min(engine.maxLen, n - pos);
    let key = '';
    const keys: string[] = [];
    for (let l = 1; l <= maxL; l++) {
      key += syl[pos + l - 1];
      keys.push(key);
    }
    for (let l = maxL; l >= 1; l--) {
      const r = readingAt(engine, keys[l - 1], tail);
      if (!r) continue;
      // 조사 닫기: 조사로 끝난 낱말은 어절의 마지막 낱말이어야 한다
      if (r.closes && !loose && pos + l < n) continue;
      // 용언 닫기: 용언 활용형 뒤에는 용언만
      if (afterPred && !loose && !isPredicate(r)) continue;
      const rest = best(pos + l, r.tail, endsPredicate(r));
      if (!rest) continue;
      const cand: Decomp = {
        count: rest.count + 1,
        moving: rest.moving + (r.kind === 'free' ? 0 : 1),
        lens: [l, ...rest.lens],
        words: [{ len: l, reading: r }, ...rest.words],
      };
      if (!bestD || better(cand, bestD)) bestD = cand;
    }
    memo.set(mk, bestD);
    return bestD;
  };
  return best(start, tailIn, false);
}

// ---------------------------------------------------------------------------
// 숫자(3.7)
// ---------------------------------------------------------------------------

type NumKind = 'int' | 'time' | 'bad';

function numKind(text: string): NumKind {
  if (/^[0-9]{1,4}$/.test(text)) return 'int';
  const m = /^([0-9]{1,2}):([0-9]{2})$/.exec(text);
  if (m && Number(m[1]) <= 23 && Number(m[2]) <= 59) return 'time';
  return 'bad';
}

// ---------------------------------------------------------------------------
// 오류 안내(3.9)
// ---------------------------------------------------------------------------

type JamoEntry = { key: string; jamo: string[]; mover: string | null };

/** 오류 제안용 지연 색인(정렬된 표면형 → 길이별·초성별). 처음 오류가 날 때 한 번 만든다 */
function lazyIndex(engine: Engine): { byLen: Map<number, string[]>; byCho: Map<string, string[]> } {
  if (!engine.lazy.byLen || !engine.lazy.byCho) {
    const byLen = new Map<number, string[]>();
    const byCho = new Map<string, string[]>();
    const keys = [...engine.index.keys()].sort();
    for (const k of keys) {
      const list = engine.index.get(k) as Cand[];
      if (!list.some((c) => c.gateKind === null)) continue;
      let b = byLen.get(k.length);
      if (!b) byLen.set(k.length, (b = []));
      b.push(k);
      const ch = choseong(k);
      let c = byCho.get(ch);
      if (!c) byCho.set(ch, (c = []));
      c.push(k);
    }
    engine.lazy.byLen = byLen;
    engine.lazy.byCho = byCho;
  }
  return { byLen: engine.lazy.byLen, byCho: engine.lazy.byCho };
}

/** 표면형의 생성 순서(작을수록 대표형: 같은 거리 제안의 순서를 정한다) */
function firstSeq(engine: Engine, key: string): number {
  const list = engine.index.get(key);
  if (!list) return Number.MAX_SAFE_INTEGER;
  let m = Number.MAX_SAFE_INTEGER;
  for (const c of list) if (c.gateKind === null && c.seq < m) m = c.seq;
  return m;
}

function soleMover(engine: Engine, key: string): string | null {
  const list = engine.index.get(key);
  if (!list) return null;
  const ids = [...new Set(list.filter((c) => c.move && c.gateKind === null).map((c) => c.lexemeId as string))];
  return ids.length === 1 ? ids[0] : null;
}

function bucket(engine: Engine, len: number): JamoEntry[] {
  if (!engine.lazy.jamoBuckets) engine.lazy.jamoBuckets = new Map();
  let b = engine.lazy.jamoBuckets.get(len);
  if (!b) {
    const keys = lazyIndex(engine).byLen.get(len) ?? [];
    b = keys.map((key) => ({ key, jamo: toJamo(key), mover: soleMover(engine, key) }));
    engine.lazy.jamoBuckets.set(len, b);
  }
  return b;
}

/** 자모 편집거리로 가까운 등록 표면형 */
function nearSuggestions(engine: Engine, surface: string, pool?: string[]): Suggestion[] {
  const target = toJamo(surface);
  const limit = target.length <= 3 ? 1 : 2;
  const found: Array<{ key: string; d: number; mover: string | null }> = [];
  if (pool) {
    for (const key of pool) {
      const d = jamoEditDistance(target, toJamo(key), limit);
      if (d <= limit) found.push({ key, d, mover: null });
    }
  } else {
    if (surface.length > engine.maxLen + 1) return [];
    for (let L = Math.max(1, surface.length - 1); L <= surface.length + 1; L++) {
      for (const e of bucket(engine, L)) {
        const d = jamoEditDistance(target, e.jamo, limit);
        if (d <= limit && d > 0) found.push({ key: e.key, d, mover: e.mover });
      }
    }
  }
  found.sort(
    (a, b) =>
      a.d - b.d ||
      Math.abs(a.key.length - surface.length) - Math.abs(b.key.length - surface.length) ||
      (a.mover ? 0 : 1) - (b.mover ? 0 : 1) ||
      firstSeq(engine, a.key) - firstSeq(engine, b.key) ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
  return found.slice(0, MAX_SUGGESTIONS).map((f) => sug(f.key, f.key, f.mover ?? undefined));
}

function sug(label: string, replacement: string, lexemeId?: string): Suggestion {
  return lexemeId ? { label, replacement, lexemeId } : { label, replacement };
}

function dedupeSuggestions(list: Suggestion[]): Suggestion[] {
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const s of list) {
    if (seen.has(s.replacement)) continue;
    seen.add(s.replacement);
    out.push(s);
    if (out.length >= MAX_SUGGESTIONS) break;
  }
  return out;
}

const DELETE_SUGGESTION: Suggestion = { label: '지우기', replacement: '' };

function jamoSuggestions(engine: Engine, text: string): Suggestion[] {
  const out: Suggestion[] = [];
  const chips = engine.rules.chips;
  const chars = [...text];
  // 같은 글자 반복(ㅋㅋㅋ, ㅎㅎㅎ, ㅠㅠㅠ, ㅜㅜ) → 응답칩
  for (const chip of chips) {
    const c = chip[0];
    if (chars.every((x) => x === c) || (c === 'ㅠ' && chars.every((x) => x === 'ㅠ' || x === 'ㅜ'))) {
      out.push(sug(`${chip} 칩`, chip));
    }
  }
  const mapped = engine.rules.jamoSuggest[text];
  if (mapped) out.push(sug(mapped, mapped, soleMover(engine, mapped) ?? undefined));
  // 초성 일치 등록어
  const { byCho } = lazyIndex(engine);
  const same = byCho.get(text);
  if (same) {
    const ranked = [...same].sort((a, b) => {
      const ma = soleMover(engine, a) ? 0 : 1;
      const mb = soleMover(engine, b) ? 0 : 1;
      return ma - mb || a.length - b.length || firstSeq(engine, a) - firstSeq(engine, b) || (a < b ? -1 : a > b ? 1 : 0);
    });
    for (const k of ranked) out.push(sug(k, k, soleMover(engine, k) ?? undefined));
  }
  return dedupeSuggestions(out);
}

// ---------------------------------------------------------------------------
// 형태 만들기
// ---------------------------------------------------------------------------

function morph(start: number, end: number, canonical: string, kind: Morph['kind'], extra: Partial<Morph> = {}): Morph {
  const m: Morph = { start, end, surface: canonical.slice(start, end), kind };
  if (extra.lexemeId !== undefined) m.lexemeId = extra.lexemeId;
  if (extra.candidates !== undefined) m.candidates = extra.candidates;
  if (extra.freeCat !== undefined) m.freeCat = extra.freeCat;
  if (extra.note !== undefined) m.note = extra.note;
  return m;
}

function errorOf(code: AnalysisErrorCode, start: number, end: number, canonical: string, message: string, suggestions: Suggestion[]): AnalysisError {
  return { code, start, end, surface: canonical.slice(start, end), message, suggestions };
}

// ---------------------------------------------------------------------------
// 본체
// ---------------------------------------------------------------------------

/** 분석 한 번의 공유 상태 */
interface UnitCtx {
  engine: Engine;
  canonical: string;
  morphs: Morph[];
  errors: AnalysisError[];
  ambiguous: Morph[];
  /** 문맥 규칙용 낱말 목록(어절 순서) */
  words: WordInfo[];
  roleHint: string;
  /** 남은 편집거리 제안 계산 횟수 */
  nearBudget: number;
}

/** 분석된 낱말 하나(문맥 규칙용) */
interface WordInfo {
  /** canonical 기준 낱말 구간 */
  start: number;
  end: number;
  /** 낱말의 음절(투명 부호 제외) */
  text: string;
  /** 낱말 본체(lex 부분) 형태의 morphs 안 위치 */
  mi: number;
  kind: 'move' | 'free' | 'ambiguous' | 'number';
  lexemeId?: string;
  freeId?: string;
  endingId?: string;
  /** 낱말이 조사 없이 본체 하나로만 되어 있는가 */
  bare: boolean;
  /** 숫자 낱말·단위 낱말의 단위 */
  unit?: string;
}

export function analyze(text: string, dict: CompiledDict, opts?: AnalyzeOptions): Analysis {
  const engine = dict.engine as Engine;
  const input = typeof text === 'string' ? text : '';
  const { canonical, notices } = normalizeText(input);
  const morphs: Morph[] = [];
  const errors: AnalysisError[] = [];
  const ambiguous: Morph[] = [];
  const roleHint = `이름은 배역명 ${engine.roleNames.join('·')}만 쓸 수 있어요.`;

  if (canonical.length === 0) {
    errors.push(errorOf('EMPTY', 0, 0, canonical, '빈 메시지는 보낼 수 없어요. 낱말을 하나 이상 써 주세요.', []));
    return finish(dict, input, canonical, notices, morphs, errors, ambiguous, opts);
  }
  const tooLong = canonical.length > MAX_TEXT_LEN;
  if (tooLong) {
    errors.push(
      errorOf(
        'TOO_LONG',
        MAX_TEXT_LEN,
        canonical.length,
        canonical,
        `메시지는 ${MAX_TEXT_LEN}자까지 쓸 수 있어요(지금 ${canonical.length}자). 뒷부분을 줄여 주세요.`,
        [],
      ),
    );
    if (canonical.length > HARD_CAP) {
      morphs.push(morph(0, canonical.length, canonical, 'error'));
      return finish(dict, input, canonical, notices, morphs, errors, ambiguous, opts);
    }
  }

  // 어차피 보낼 수 없는 긴 본문에는 편집거리 제안을 계산하지 않는다
  const ctx: UnitCtx = { engine, canonical, morphs, errors, ambiguous, words: [], roleHint, nearBudget: tooLong ? 0 : MAX_NEAR_SUGGESTED };
  let prevTail: TailKey | null = null;
  for (const tok of tokenize(canonical)) {
    switch (tok.t) {
      case 'space':
        morphs.push(morph(tok.start, tok.end, canonical, 'space'));
        if (!engine.rules.auxAcrossSpace) prevTail = null;
        break;
      case 'quote':
        morphs.push(morph(tok.start, tok.end, canonical, 'punct', { freeCat: 'punct', note: '문장부호' }));
        break;
      case 'punct':
        morphs.push(morph(tok.start, tok.end, canonical, 'punct', { freeCat: 'punct', note: '문장부호' }));
        prevTail = null;
        break;
      case 'jamo': {
        const t = canonical.slice(tok.start, tok.end);
        if (engine.rules.chips.includes(t)) {
          morphs.push(morph(tok.start, tok.end, canonical, 'free', { freeCat: 'chip', note: '응답칩' }));
        } else {
          morphs.push(morph(tok.start, tok.end, canonical, 'error'));
          errors.push(
            errorOf(
              'JAMO',
              tok.start,
              tok.end,
              canonical,
              `낱자모(초성)만으로는 쓸 수 없어요: "${t}". 완성된 글자로 쓰거나 제안을 눌러 주세요. 응답칩은 ${engine.rules.chips.join('·')}만 돼요.`,
              jamoSuggestions(engine, t),
            ),
          );
        }
        prevTail = null;
        break;
      }
      case 'bad': {
        const t = canonical.slice(tok.start, tok.end);
        morphs.push(morph(tok.start, tok.end, canonical, 'error'));
        const msg =
          tok.code === 'FOREIGN'
            ? `로마자·외국 문자는 쓸 수 없어요: "${t}". 등록어 고르기에서 한국어 낱말을 골라 주세요.`
            : tok.code === 'EMOJI'
              ? `이모지·기호는 쓸 수 없어요: "${t}". 등록어 고르기에서 낱말을 골라 주세요.`
              : '보이지 않는 제어 문자가 들어 있어요. 지우고 다시 써 주세요.';
        errors.push(errorOf(tok.code, tok.start, tok.end, canonical, msg, [DELETE_SUGGESTION]));
        prevTail = null;
        break;
      }
      case 'unit': {
        prevTail = analyzeUnit(ctx, tok, prevTail);
        break;
      }
    }
  }
  applyContextRules(ctx);
  return finish(dict, input, canonical, notices, morphs, errors, ambiguous, opts);
}

/** 숫자 토큰이 앞말 한글에 붙어 있는가(사이에 투명 부호만 있어도 붙은 것으로 본다: '사1랑', '사"1랑') */
function numberGlued(canonical: string, start: number): boolean {
  let i = start - 1;
  while (i >= 0 && TRANSPARENT_PUNCT.has(canonical[i])) i--;
  if (i < 0) return false;
  const c = canonical.charCodeAt(i);
  return c >= 0xac00 && c <= 0xd7a3;
}

/**
 * 띄어쓰기 제안: syl 을 '조사 닫기'·'용언 닫기' 없이 풀어 보고, 조사로 끝난 낱말 뒤·용언 뒤 체언 앞마다 띄우면 조각마다 분석되는지 본다.
 * 띄울 음절 위치(그 음절 앞에 공백) 목록을 돌려준다. 고칠 수 없으면 null.
 * '요'로 끝나는 조각 뒤, 한 음절 활용형 뒤, 모든 조각이 한 음절인 경우는 띄우지 않는다('일요 일에', '사 이', '전 날' 같은 엉뚱한 제안을 하지 않음).
 */
function spacingFix(engine: Engine, syl: string[], tailIn: TailKey | null): number[] | null {
  const loose = solveFrom(engine, syl, 0, tailIn, true);
  if (!loose) return null;
  const cuts: number[] = [];
  let pos = 0;
  for (let i = 0; i < loose.words.length - 1; i++) {
    const w = loose.words[i];
    pos += w.len;
    const next = loose.words[i + 1].reading;
    if (w.reading.closes) {
      if (syl[pos - 1] === '요') return null;
      cuts.push(pos);
    } else if (endsPredicate(w.reading) && !isPredicate(next)) {
      // 한 음절 활용형 뒤(사이 → 사 + 이, 사전 → 사 + 전)는 미등록 낱말을 쪼갠 것일 때가 많아 제안하지 않는다
      if (w.len < 2) return null;
      cuts.push(pos);
    }
  }
  if (cuts.length === 0) return null;
  const bounds = [0, ...cuts, syl.length];
  // 모든 조각이 한 음절이면(전날 → 전 날) 미등록어를 쪼갠 것으로 보고 제안하지 않는다
  if (bounds.every((b, i) => i === 0 || b - bounds[i - 1] === 1)) return null;
  for (let i = 0; i + 1 < bounds.length; i++) {
    const piece = syl.slice(bounds[i], bounds[i + 1]);
    if (!solveFrom(engine, piece, 0, i === 0 ? tailIn : null)) return null;
  }
  return cuts;
}

/** 어절 원문 [start,end)에 음절 위치 cuts 앞마다 공백을 넣은 문자열 */
function withSpaces(canonical: string, start: number, end: number, off: number[], cuts: number[]): string {
  let out = '';
  let cur = start;
  for (const c of cuts) {
    out += canonical.slice(cur, off[c]) + ' ';
    cur = off[c];
  }
  return out + canonical.slice(cur, end);
}

/** 한글 덩어리(숫자 머리 포함) 하나를 분석해 형태를 붙이고, 다음 어절로 넘길 꼬리를 돌려준다 */
function analyzeUnit(ctx: UnitCtx, tok: Extract<Token, { t: 'unit' }>, tailIn: TailKey | null): TailKey | null {
  const { engine, canonical, morphs, errors, ambiguous, roleHint } = ctx;
  const { syl, off, num } = tok;
  const sylStart = (i: number): number => off[i];
  const sylEnd = (i: number): number => off[i] + 1;
  const tokText = canonical.slice(tok.start, tok.end);
  const fail = (code: AnalysisErrorCode, message: string, suggestions: Suggestion[]): null => {
    morphs.push(morph(tok.start, tok.end, canonical, 'error'));
    errors.push(errorOf(code, tok.start, tok.end, canonical, message, suggestions));
    return null;
  };

  // --- 숫자 어절(3.7): 숫자 낱말 하나(정수·시각 + 단위 + 조사)만. 뒤에 다른 말이 붙으면 형식 오류
  if (num) {
    const kind = numKind(num.text);
    if (kind === 'bad') return fail('NUMBER_FORMAT', numberMessage(num.text), [DELETE_SUGGESTION]);
    const table = kind === 'time' ? engine.timeSuffix : engine.intSuffix;
    const info: NumSuffix | undefined = syl.length === 0 ? { unitLen: 0 } : table.get(syl.join(''));
    // 숫자 낱말 뒤에 다른 말이 붙었으면 숫자 낱말 뒤를 띄운 어절(고칠 수 없으면 null)
    const numberFix = (): string | null => {
      if (info) return tokText;
      for (let k = syl.length - 1; k >= 0; k--) {
        if (k > 0 && !table.has(syl.slice(0, k).join(''))) continue;
        const rest = syl.slice(k);
        const restTail: TailKey | null = k === 0 ? 'NUM' : null;
        const inner = solveFrom(engine, rest, 0, restTail) ? [] : spacingFix(engine, rest, restTail);
        if (!inner) continue;
        return withSpaces(canonical, tok.start, tok.end, off, [k, ...inner.map((c) => c + k)]);
      }
      return null;
    };
    if (numberGlued(canonical, tok.start)) {
      // 바꾸기 결과는 '앞말 + 공백 + 숫자 어절'이 되므로 버튼 글자는 앞말까지 보여 준다(바꾸는 구간은 숫자 어절)
      const fixed = numberFix();
      let p = tok.start;
      while (p > 0 && (TRANSPARENT_PUNCT.has(canonical[p - 1]) || charClass(canonical[p - 1]) === 'hangul')) p--;
      return fail(
        'NUMBER_FORMAT',
        `숫자는 앞말과 띄어 써 주세요: "${tokText}".`,
        fixed === null ? [] : [sug(`${canonical.slice(p, tok.start)} ${fixed}`, ` ${fixed}`)],
      );
    }
    if (!info) {
      const fixed = numberFix();
      if (fixed !== null) {
        return fail('NUMBER_FORMAT', `숫자 뒤에는 단위와 조사만 붙여 쓸 수 있어요: "${tokText}". 뒤에 오는 말은 띄어 써 주세요.`, [
          sug(fixed, fixed),
        ]);
      }
      return fail('UNREGISTERED', `등록되지 않은 말이에요: "${tokText}". 숫자는 단위와 조사만 붙여 쓸 수 있어요.`, []);
    }
    const unitLen = info.unitLen;
    const label = kind === 'time' ? '시각' : '숫자';
    const unitEnd = unitLen > 0 ? sylEnd(unitLen - 1) : num.end;
    const mi = morphs.length;
    morphs.push(morph(num.start, unitEnd, canonical, 'free', { freeCat: 'number', note: unitLen > 0 ? `${label} + 단위` : label }));
    let cursor = unitEnd;
    if (syl.length > unitLen) {
      const ps = sylStart(unitLen);
      if (ps > cursor) morphs.push(morph(cursor, ps, canonical, 'punct', { freeCat: 'punct', note: '문장부호' }));
      morphs.push(morph(ps, sylEnd(syl.length - 1), canonical, 'free', { freeCat: 'particle', note: info.restNote ?? '조사' }));
      cursor = sylEnd(syl.length - 1);
    }
    const w: WordInfo = { start: num.start, end: cursor, text: tokText, mi, kind: 'number', bare: syl.length === 0 };
    if (unitLen > 0) w.unit = syl.slice(0, unitLen).join('');
    ctx.words.push(w);
    // 맨 숫자 뒤에서만 띄어 쓴 단위를 받는다('3 개'). 단위·조사가 붙은 숫자 뒤로는 꼬리를 넘기지 않는다
    return syl.length === 0 ? 'NUM' : null;
  }

  // --- 분해
  const decomp = solveFrom(engine, syl, 0, tailIn);

  // --- R1 실패: 어절 전체가 오류 하나
  if (!decomp) {
    const surface = syl.join('');
    // 조사 뒤·용언 뒤에 붙여 쓴 말: 띄어쓰기 제안
    const cuts = spacingFix(engine, syl, tailIn);
    if (cuts) {
      const fixed = withSpaces(canonical, tok.start, tok.end, off, cuts);
      return fail('UNREGISTERED', `조사나 용언 뒤에 오는 말은 띄어 써 주세요: "${tokText}".`, [sug(fixed, fixed)]);
    }
    if (engine.particleOnly.has(surface)) {
      return fail('PARTICLE_ALONE', `조사·어미만 따로 쓸 수 없어요: "${surface}". 앞말에 붙여 써 주세요.`, []);
    }
    const role = engine.roleNames.find((r) => surface.startsWith(r));
    if (role) {
      return fail(
        'NAME',
        `배역명 뒤에 붙은 말을 확인해 주세요: "${surface}". 배역명은 ${engine.roleNames.join('·')}이고, 받침 뒤 부름말은 "-아", 모음 뒤는 "-야"예요.`,
        nameSuggestions(engine, role, surface),
      );
    }
    const looksLikeName = surface.length >= 2 && /[아야]$/.test(surface);
    let near: Suggestion[] = [];
    if (ctx.nearBudget > 0) {
      ctx.nearBudget--;
      near = nearSuggestions(engine, surface);
    }
    return fail(
      'UNREGISTERED',
      `등록되지 않은 말이에요: "${surface}". 제안을 누르거나 등록어 고르기에서 골라 주세요.${looksLikeName ? ' ' + roleHint : ''}`,
      near,
    );
  }

  // --- 형태 만들기: 부분 구간 → canonical 구간, 부분 사이 투명 부호는 punct 형태
  let cursor = tok.start;
  const pushGap = (upto: number): void => {
    if (upto > cursor) morphs.push(morph(cursor, upto, canonical, 'punct', { freeCat: 'punct', note: '문장부호' }));
  };
  const place = (start: number, end: number, kind: Morph['kind'], extra: Partial<Morph>): Morph => {
    pushGap(start);
    const m = morph(start, end, canonical, kind, extra);
    morphs.push(m);
    cursor = end;
    return m;
  };

  let pos = 0;
  let lastTail: TailKey | null = tailIn;
  for (const w of decomp.words) {
    const r = w.reading;
    let p = pos;
    let mi = -1;
    for (const part of r.cand.parts) {
      const start = sylStart(p);
      const end = sylEnd(p + part.len - 1);
      if (part.lex && mi < 0) mi = morphs.length + (start > cursor ? 1 : 0);
      if (part.lex && r.kind === 'move') {
        place(start, end, 'move', { lexemeId: r.lexemeIds[0], note: part.note });
      } else if (part.lex && r.kind === 'ambiguous') {
        const m = place(start, end, 'ambiguous', { candidates: [...r.lexemeIds], note: part.note });
        ambiguous.push(m);
      } else {
        const cat: FreeCategoryId = part.freeCat ?? r.cand.freeCat ?? 'ending';
        place(start, end, 'free', { freeCat: cat, note: part.note });
      }
      p += part.len;
    }
    const info: WordInfo = {
      start: sylStart(pos),
      end: sylEnd(pos + w.len - 1),
      text: syl.slice(pos, pos + w.len).join(''),
      mi,
      kind: r.kind,
      bare: r.cand.parts.length === 1,
    };
    if (r.kind === 'move') info.lexemeId = r.lexemeIds[0];
    if (r.cand.freeId !== undefined) info.freeId = r.cand.freeId;
    if (r.cand.endingId !== undefined) info.endingId = r.cand.endingId;
    if (r.cand.freeId?.startsWith('unit:')) info.unit = r.cand.freeId.slice(5);
    ctx.words.push(info);
    pos += w.len;
    lastTail = r.tail;
  }
  return lastTail;
}

/**
 * 문맥 규칙(wm-rules-1 context): 같은 어절 안이거나 공백 하나만 사이에 둔 앞뒤 낱말을 보고 무료 읽기를 이동 표제어로 바꾼다.
 *  1) 명사형 복원: '자기' 뒤에 [전]이나 맨형 '전'이 오면 '자기'는 [자다](-기 명사형)
 *  2) 맨형 시간 명사: '전' 앞이 -기 명사형·시간 단위 숫자(10분)·단위(몇 분)·정한 이동어(조금·아까·하루·시간)면 [전]
 * 세는 쪽으로만 바꾼다(이동어를 무료로 바꾸지 않는다).
 */
function applyContextRules(ctx: UnitCtx): void {
  const { engine, canonical, morphs, words } = ctx;
  const tn = engine.context.timeNoun;
  if (!tn || words.length < 2) return;
  const adjacent = (a: WordInfo, b: WordInfo): boolean => {
    const gap = canonical.slice(a.end, b.start);
    return gap === '' || gap === ' ';
  };
  const isBareTime = (w: WordInfo): boolean => w.kind === 'free' && w.bare && w.freeId === tn.bareFreeId && w.text === tn.bare;
  const isTime = (w: WordInfo): boolean => w.kind === 'move' && w.lexemeId === tn.lexemeId;
  const promote = (w: WordInfo, lexemeId: string, note: string): void => {
    const m = morphs[w.mi];
    morphs[w.mi] = morph(m.start, m.end, canonical, 'move', { lexemeId, note });
    w.kind = 'move';
    w.lexemeId = lexemeId;
  };
  for (let i = 0; i + 1 < words.length; i++) {
    const w = words[i];
    const nb = engine.context.nominalized.get(w.text);
    if (!nb || w.kind !== 'free' || !w.bare || w.freeId !== nb.freeId) continue;
    const next = words[i + 1];
    if (!adjacent(w, next) || !(isTime(next) || isBareTime(next))) continue;
    promote(w, nb.lexemeId, nb.note);
    w.endingId = nb.endingId;
  }
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    if (!isBareTime(w)) continue;
    const prev = words[i - 1];
    if (!adjacent(prev, w)) continue;
    const ok =
      (prev.endingId !== undefined && tn.afterEndings.has(prev.endingId)) ||
      (prev.unit !== undefined && tn.afterUnits.has(prev.unit)) ||
      (prev.kind === 'move' && prev.lexemeId !== undefined && tn.afterLexemes.has(prev.lexemeId));
    if (ok) promote(w, tn.lexemeId, tn.note);
  }
}

/** 배역명 잘못 결합 제안: 부름말(서진야 → 서진아)을 먼저, 그다음 가까운 배역명 결합형 */
function nameSuggestions(engine: Engine, role: string, surface: string): Suggestion[] {
  const out: Suggestion[] = [];
  const rest = surface.slice(role.length);
  if (rest === '아' || rest === '야') {
    const voc = role + (finalClass(role) === 'vowel' ? engine.rules.vocative.vowel : engine.rules.vocative.cons);
    out.push(sug(voc, voc));
  }
  out.push(...nearSuggestions(engine, surface, engine.nameSurfaces));
  return dedupeSuggestions(out);
}

function numberMessage(t: string): string {
  return `숫자는 1~4자리 정수(+단위)나 시각(예: 11:40)만 쓸 수 있어요: "${t}". 날짜는 "12월 25일"처럼 단위로 써 주세요.`;
}

/** 뜻 선택 반영, 이동 집계, ok 판정 */
function finish(
  dict: CompiledDict,
  input: string,
  canonical: string,
  notices: Analysis['notices'],
  morphs: Morph[],
  errors: AnalysisError[],
  ambiguous: Morph[],
  opts?: AnalyzeOptions,
): Analysis {
  const engine = dict.engine as Engine;
  const invalidChoices: SenseChoice[] = [];
  const byspan = new Map<string, Morph>();
  for (const m of ambiguous) byspan.set(`${m.start}:${m.end}`, m);
  const resolved = new Map<string, string>();
  const choices = Array.isArray(opts?.choices) ? (opts?.choices as SenseChoice[]) : [];
  for (const raw of choices) {
    const ch = sanitizeChoice(raw);
    if (!ch) {
      invalidChoices.push(copyChoice(raw));
      continue;
    }
    const key = `${ch.start}:${ch.end}`;
    const m = byspan.get(key);
    if (!m || m.surface !== ch.surface || !(m.candidates ?? []).includes(ch.lexemeId)) {
      invalidChoices.push(ch);
      continue;
    }
    const prev = resolved.get(key);
    if (prev !== undefined) {
      if (prev !== ch.lexemeId) invalidChoices.push(ch);
      continue;
    }
    resolved.set(key, ch.lexemeId);
  }
  const pendingSenses: PendingSense[] = [];
  for (const m of ambiguous) {
    const key = `${m.start}:${m.end}`;
    const chosen = resolved.get(key);
    if (chosen !== undefined) {
      m.kind = 'move';
      const cands = m.candidates as string[];
      const note = m.note;
      delete m.candidates;
      delete m.note;
      m.lexemeId = chosen;
      m.candidates = cands;
      if (note !== undefined) m.note = note;
    } else {
      pendingSenses.push({
        start: m.start,
        end: m.end,
        surface: m.surface,
        candidates: (m.candidates as string[]).map((id) => ({ lexemeId: id, label: engine.senseLabels.get(id) ?? id })),
      });
    }
  }
  const raw: MoveLine[] = [];
  for (const m of morphs) if (m.kind === 'move' && m.lexemeId) raw.push({ lexemeId: m.lexemeId, count: 1 });
  const moves = normalizeMoves(raw);
  return {
    dictVersion: dict.version,
    rulesVersion: dict.rulesVersion,
    input,
    canonical,
    notices,
    morphs,
    errors,
    pendingSenses,
    invalidChoices,
    moves,
    ok: errors.length === 0 && pendingSenses.length === 0 && invalidChoices.length === 0,
  };
}

function sanitizeChoice(c: unknown): SenseChoice | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  if (!Number.isInteger(o.start) || !Number.isInteger(o.end)) return null;
  if (typeof o.surface !== 'string' || typeof o.lexemeId !== 'string') return null;
  return { start: o.start as number, end: o.end as number, surface: o.surface, lexemeId: o.lexemeId };
}

function copyChoice(c: unknown): SenseChoice {
  const o = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
  return {
    start: Number.isInteger(o.start) ? (o.start as number) : -1,
    end: Number.isInteger(o.end) ? (o.end as number) : -1,
    surface: typeof o.surface === 'string' ? o.surface : '',
    lexemeId: typeof o.lexemeId === 'string' ? o.lexemeId : '',
  };
}
