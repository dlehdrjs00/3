/**
 * 한국어 표현 사전 → 가능한 구조(Meaning) 후보.  [담당: 문장사전·심사 작업자]
 * 순수 함수, 결정론적, 네트워크/모델 없음. 클라이언트(실시간 제안)와 서버(저장) 양쪽에서 쓴다.
 * Node 전용 API 를 쓰지 않는다(브라우저에서도 그대로 실행).
 *
 * 처리 순서 (DESIGN §11)
 *  1. 정규화: NFKC(전각·호환 자모), 한글 채움 문자 제거, 낱자 풀어쓰기 다시 모으기, NFC, 문장부호 → 공백, 공백 정리.
 *     띄어쓰기를 뺀 글자열과 낱말 첫머리 표시를 따로 만든다.
 *  2. 한글을 자모로 풀어(겹모음도 풀어서) 사전 표면형과 비교 — 띄어쓰기·어미·조사 변형 흡수.
 *  3. 금지 범주가 하나라도 있으면 후보 없이 forbidden 사유만 낸다. 금지어가 띄어쓰기를 넘을 때는 표면형 자신의 띄어쓰기·
 *     낱자 띄어 쓰기·앞 어절 전체가 매치 안((G') — '텔레 포트')만 인정하고 (c)는 표면형별 acrossWord 로 자연 문장을 거른다
 *     (crossingAllowed). 혼동 문자 접기·한글만 투영 보기, [6차] 따로 떨어진 잡음 낱말을 지운 보기·한글 사이 잡음 틈을 한꺼번에 지운 보기에서도
 *     한 번 더 비교한다(forbiddenViews).
 *  4. 슬롯 표현을 모두 찾고(원시 hits), 겹치면 긴 표현이 이긴다.
 *  5. 본동사(문장 끝 쪽 작용 표현)가 부정되었으면 후보 없이 unknown(부정문). -진/-질 축약 포함.
 *  6. 최소 근거(아래 MIN_EXPLICIT_SLOTS): 문장에서 맞은 칸이 모자라면 후보 없이 unknown.
 *     칸 수에는 남은 작용 표현 안에 든 대상 낱말도 센다(evidencedSlots).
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
  /** 정규화된 원문(공백 포함) */
  norm: string;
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

/**
 * strict: 받침이 이미 있는 음절에 낱자를 더 붙여 겹받침을 만들지 않고, 받침 뒤 모음 낱자에 받침을 떼어 주지도 않는다
 * (금지어 판정 보기 전용). '영원ㅎ히'를 '영웒히'(ㄴ+ㅎ=ㄶ)로, '영ㅡ원히'를 '여으원히'로 모으면 '영원'이 사라지므로,
 * 금지어는 '영원 히'·'영 원히'로도 한 번 더 본다.
 */
function composeLooseJamo(s: string, strict = false): string {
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
        const nt = t === 0 ? (L_TO_T[li] ?? 0) : strict ? 0 : (T_PLUS_L[`${t}:${li}`] ?? 0);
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
        if (t === 0 && !strict) {
          const nv = V_PLUS_V[`${v}:${vi}`];
          if (nv !== undefined) {
            out[out.length - 1] = syllable(l, nv, 0);
            continue;
          }
        } else if (t !== 0 && !strict) {
          const [keep, move] = T_SPLIT[t] as [number, number];
          out[out.length - 1] = syllable(l, v, keep);
          out.push(syllable(move, vi, 0));
          continue;
        }
        // strict: 받침을 떼어 옮기지 않는다 — '영ㅡ원히'(ㅡ를 줄표처럼)를 '여으원히'로 모으면 '영원'이 사라진다.
        // 공백으로 두면 '영 원히'(낱자 띄어 쓰기)로 금지어 비교에 걸린다(R4-PARSER-BYPASS-JAMO-VOWEL).
        // [5차 후속] 받침 없는 음절 + 모음 낱자도 겹모음으로 모으지 않는다 — '무ㅣ한히'를 '뮈한히'로, '구ㅣ출'을 '귀출'로 모으면
        // 금지어가 사라진다. 공백으로 두면 '무 한히'·'구 출'(낱자 띄어 쓰기)로 걸린다(R5-JAMO-VOWEL-COMPOUND-BYPASS).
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
 * 비교용 정규화 앞 단계: NFKC(전각 영문 ｔｅｌｅｐｏｒｔ → teleport, 호환 자모 → 조합형) → 채움 문자 제거 →
 * 낱자 모으기 → NFC. 문장부호는 아직 남아 있다(금지어 '한글만 투영'이 이 단계 문자열을 쓴다).
 */
function normalizeBase(text: string, strict = false): string {
  let s = text.normalize('NFKC').replace(HANGUL_FILLER, ' ');
  if (LOOSE_JAMO.test(s)) s = composeLooseJamo(s, strict);
  return s.normalize('NFC');
}

/** 비교용 정규화 뒤 단계: 문장부호를 공백으로 → 공백 정리 */
function finishNormalize(s: string): string {
  return s
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function prepare(text: string): Prepared {
  return prepareNormalized(finishNormalize(normalizeBase(text)));
}

function prepareNormalized(norm: string): Prepared {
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
  return { norm, normArr, chars, compact: chars.join(''), wordStart, normIdx, jamo, owner, charJ };
}

// ── 금지어 판정 전용 보기: 혼동 문자 접기 · 한글만 투영 ──

/**
 * 키릴·그리스 문자 가운데 로마자와 모양이 같은 것 → 로마자(금지어 판정에만 쓴다).
 * 'wаrp'(а = U+0430)·'еternal'(е = U+0435) 같은 우회를 로마자 금지어로 비교하기 위해서다.
 */
const CONFUSABLE_LATIN: Record<string, string> = {
  // 키릴 소문자·대문자
  а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x',
  і: 'i', ї: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ԛ: 'q', ԝ: 'w', һ: 'h', ӏ: 'l', ɡ: 'g',
  А: 'a', В: 'b', Е: 'e', Ё: 'e', К: 'k', М: 'm', Н: 'h', О: 'o', Р: 'p', С: 'c', Т: 't', У: 'y', Х: 'x',
  І: 'i', Ї: 'i', Ј: 'j', Ѕ: 's', Ԁ: 'd', Ԛ: 'q', Ԝ: 'w', Һ: 'h', Ӏ: 'l',
  // 그리스 소문자·대문자
  α: 'a', β: 'b', ε: 'e', ζ: 'z', η: 'n', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ω: 'w', γ: 'y',
  Α: 'a', Β: 'b', Ε: 'e', Ζ: 'z', Η: 'h', Ι: 'i', Κ: 'k', Μ: 'm', Ν: 'n', Ο: 'o', Ρ: 'p', Τ: 't', Υ: 'y', Χ: 'x',
  // 로마자 변형
  ı: 'i', ɑ: 'a', ʏ: 'y',
};
const CONFUSABLE_RE = new RegExp(`[${Object.keys(CONFUSABLE_LATIN).join('')}]`, 'g');

function foldConfusables(s: string): string {
  return s.replace(CONFUSABLE_RE, (ch) => CONFUSABLE_LATIN[ch] ?? ch);
}

/**
 * 낱말을 가르는 문장부호(가운뎃점·쉼표·빗금·괄호·말줄임·줄표 –—―·물결·느낌표·물음표·쌍점·따옴표 …).
 * 한글만 투영에서 지우지 않고 공백으로 둔다('입구·출입문', '입구/출입문', '나무(한 그루)').
 * 그 밖의 비한글(숫자·로마자·한자·마침표·붙임표 -·_*+=^#@ …)은 낱말 안에 끼워 넣은 잡음으로 보고 지운다.
 * 마침표·붙임표(-)는 띄어쓰기 없이 두 한글 낱말을 가르는 일이 드물고 '텔레.포트'·'무제-한' 같은 끼워 넣기에 쓰이므로 잡음 쪽에 둔다
 * (줄표 –—―는 가르는 쪽).
 */
const WORD_SEPARATOR = /[·・‧∙•,，、。/／\\()（）[\]［］{}｛｝「」『』【】〈〉《》<>＜＞…‥|｜–—―~～!?！？:;：；'"‘’“”`´]/u;

/**
 * 한글만 투영(금지어 판정에만 쓴다 — 슬롯 감지·후보에는 쓰지 않는다).
 * 한글 음절 바로 뒤에 띄어쓰기 없이 붙은 비한글 연속(길이 무관)이 다음 한글 앞에서 끝나면:
 *  - 낱말 안 잡음뿐이면 지운다: '영1원히'·'영123원히'·'영a원히'·'무_한히'·'순간*이동' → 영원히·무한히·순간이동.
 *  - 낱말을 가르는 문장부호가 하나라도 있으면 공백 하나로 둔다: '입구·출입문' → '입구 출입문'(여러 글자 어절 경계 — 허용),
 *    '만.능'·'영(永)원히' → '만 능'·'영 원히'(낱자 띄어 쓰기 — 금지), '언제.까지나' → '언제 까지나'(띄어 쓴 표면형 — 금지)
 *    (R4-PARSER-PROJECT-CROSSWORD).
 *  - [5차 후속] 잡음 뒤에 띄어 썼으면 그 띄어쓰기를 공백 하나로 남긴다: '영1 원히' → '영 원히'(낱자 띄어 쓰기 — 그대로 금지),
 *    '입구1 출입문'·'나무1 한 그루' → '입구 출입문'·'나무 한 그루'(여러 글자 어절 경계 — 허용). 전에는 공백까지 지워
 *    '입구출입문'(구출)·'나무한'(무한)으로 붙였다(R5-PROJECT-JOIN-FP). '텔레1 포트'는 '텔레 포트'가 되어 (G')를 따른다.
 */
function projectHangul(s: string): string {
  return s.replace(/([가-힣])([^\s가-힣]+)(\s*)(?=[가-힣])/g, (_m, h: string, run: string, sp: string) =>
    WORD_SEPARATOR.test(run) || sp ? `${h} ` : h,
  );
}

/** [6차 D1] 따로 떨어진 잡음 낱말 — 한글 음절이 하나도 없는 1~3글자 낱말(숫자·로마자·한자 …; 기호는 finishNormalize 에서 이미 공백) */
const NOISE_WORD = /^[^가-힣]{1,3}$/u;
const HAS_HANGUL = /[가-힣]/;

/**
 * [6차 D1 — 팀장 결정] 따로 떨어진 잡음 낱말을 지운 보기(금지어 판정에만 — 슬롯·후보에는 쓰지 않는다).
 * 정규화한 글자열(문장부호는 이미 공백)에서 한글이 든 두 어절 사이에 띄어 쓴 채 끼어 있는 잡음 낱말(NOISE_WORD — 여럿 연달아도)을
 * 지우고 그 자리를 띄어쓰기 하나로 남긴다. 그러면 (G′) 넘는 자리 규칙 (a)(b)(c)+acrossWord 가 그대로 적용된다:
 * '영 1 원히' → '영 원히'((b) — 금지), '텔레 x 포트로' → '텔레 포트로'((c) — 금지), '만 2 능' → '만 능'((b) — 금지),
 * '입구 2 출입문' → '입구 출입문'·'나무 3 한 그루' → '나무 한 그루'(여러 글자 어절 중간에서 시작 — 허용),
 * '언제까지 2 나무 그릇' → '언제까지 나무'(acrossWord — 허용). 문장 처음·끝의 낱말('1 번 새장', '… 영 1'),
 * 4글자 이상 낱말('영 1234 원히'), 한글이 든 낱말('영 1번')은 지우지 않는다(결정 문구의 범위).
 * 로마자 금지어 자체('win'·'exit')는 지우기 전 보기가 잡는다(R5F-ISOLATED-NOISE-TOKEN-BYPASS).
 */
function dropIsolatedNoise(norm: string): string {
  const words = norm.split(' ');
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    let j = i;
    while (j < words.length && NOISE_WORD.test(words[j] as string)) j++;
    if (j > i && i > 0 && j < words.length && HAS_HANGUL.test(words[i - 1] as string) && HAS_HANGUL.test(words[j] as string)) {
      i = j;
      continue;
    }
    const end = Math.max(j, i + 1);
    for (let k = i; k < end; k++) out.push(words[k] as string);
    i = end;
  }
  return out.join(' ');
}

/**
 * [6차 최종] 한글과 한글 사이의 잡음 틈을 한꺼번에 지운 보기(금지어 판정에만). 한글만 투영(붙은 잡음)과 D1(따로 떨어진 잡음 낱말)을
 * 따로 적용하면 둘을 섞은 꼴이 남았다: '영1 2 원히'(붙은 꼬리 + 따로 떨어진 낱말 — R6-D1-MIXED-NOISE-BYPASS),
 * '영 1원히'(띄어 쓴 뒤 다음 낱말 앞에 붙은 잡음 — R6-D1-PREFIX-ATTACHED-NOISE).
 * 정규화한 글자열(문장부호는 이미 공백)에서 한글 두 글자 사이의 비한글·공백 연속(틈)을 본다:
 *  - 공백이 없으면(낱말 안 잡음) 지운다 — 한글만 투영과 같다('영1원히' → '영원히').
 *  - 공백이 있으면 띄어쓰기 하나로 남긴다. 단 앞 낱말 꼬리(길이 무관 — 한글만 투영과 같다)를 뺀 조각, 곧 따로 떨어진 낱말과
 *    다음 낱말 앞에 붙은 잡음은 저마다 1~3글자여야 한다(D1 의 범위): '영1 2 원히'·'영 1원히'·'텔레x y 포트로' → '영 원히'·'텔레 포트로'.
 *    그 뒤는 (G′) 넘는 자리 규칙 (a)(b)(c)+acrossWord 가 그대로 적용된다('입구 2출입문' → '입구 출입문' — 허용).
 * 틈에 공백만 있으면(보통 띄어쓰기) 그대로라, 잡음이 없는 문장에서는 이 보기가 생기지 않는다.
 */
function stripNoiseGaps(norm: string): string {
  return norm.replace(/([가-힣])([^가-힣]+)(?=[가-힣])/g, (m: string, h: string, gap: string, at: number, all: string) => {
    const parts = gap.split(' ');
    if (parts.length === 1) return h;
    const tail = parts[parts.length - 1] as string;
    const ok = parts.slice(1, -1).every((w) => NOISE_WORD.test(w)) && (tail === '' || NOISE_WORD.test(tail));
    if (!ok) return m;
    // 다음 낱말 앞에 붙은 숫자 + 단위 명사(+ 조사)는 잡음이 아니다: '모든 3곳에'·'끝 3장에서'·'만 2천 개'·'영하 20도의'·'약 3km에서'
    if (tail !== '' && /\p{N}/u.test(tail) && COUNTER_WORD.test(/^\S*/.exec(all.slice(at + m.length))?.[0] ?? '')) return m;
    return `${h} `;
  });
}

/**
 * [6차 최종] 숫자 뒤에 붙어 '숫자 + 단위(+ 조사)' 한 낱말을 이루는 한글 — 이것이면 앞의 숫자는 잡음이 아니다(stripNoiseGaps).
 * '1원히'(원 + 히)·'2능'·'1이동'은 단위 + 조사로 끝나지 않으므로 잡음 숫자로 지운다.
 */
const COUNTERS =
  '곳|군데|개|개월|번|번째|장|명|분|초|시|시간|도|층|년|해|달|월|일|주|주일|살|배|가지|마리|그루|채|칸|줄|쪽|권|대|척|벌|켤레|송이|자루|잔|병|통|차례|바퀴|걸음|겹|단|리|천|만|억|백|십|원|회|차|등|위|호|겨울|밤|세기|평|근|톤|인|조|교대|갱|구역|미터|킬로|그램|리터|센티';
const COUNTER_PARTICLES =
  '에서|에게|에는|에도|으로|로|에|의|을|를|이|가|은|는|도|만|까지|부터|씩|째|쯤|짜리|와|과|이나|나|마다|밖에|뿐|이고|이며|이면|만큼|동안|간|여|가량';
const COUNTER_WORD = new RegExp(`^(?:${COUNTERS})?(?:${COUNTER_PARTICLES})?$`);

/**
 * 금지어를 비교할 보기들(달라지는 것만, 이 순서로): 원문(혼동 문자를 로마자로 접음) → 한글만 투영 →
 * 겹받침을 만들지 않고 낱자를 모은 원문 → 그것의 한글만 투영 → [6차 D1] 앞 보기마다 따로 떨어진 잡음 낱말을 지운 것 →
 * [6차 최종] 앞 보기마다 한글 사이 잡음 틈을 한꺼번에 지운 것(stripNoiseGaps).
 */
function forbiddenViews(text: string, p: Prepared): Prepared[] {
  const bases = [normalizeBase(text)];
  if (LOOSE_JAMO.test(text.normalize('NFKC'))) bases.push(normalizeBase(text, true));
  const norms: string[] = [];
  for (const b of bases) {
    const folded = foldConfusables(b);
    for (const n of [finishNormalize(folded), finishNormalize(projectHangul(folded))]) if (!norms.includes(n)) norms.push(n);
  }
  const first = [...norms];
  for (const n of first) {
    const d = dropIsolatedNoise(n);
    if (!norms.includes(d)) norms.push(d);
  }
  for (const n of first) {
    const g = stripNoiseGaps(n);
    if (!norms.includes(g)) norms.push(g);
  }
  return norms.map((n) => (n === p.norm ? p : prepareNormalized(n)));
}

// ─────────────────────────────────────────────────────────────
// 표면형 비교
// ─────────────────────────────────────────────────────────────

interface Compiled {
  spec: LexForm;
  j: string;
  order: number;
  /** 표면형 자신의 띄어쓰기 자리(띄어쓰기를 뺀 글자 위치) — 금지어가 낱말 경계를 넘어도 되는 자리 */
  gaps: Set<number>;
}

interface Span {
  /** 시작 글자(포함) */
  s: number;
  /** 끝 글자(미포함) */
  e: number;
  /** 표면형이 마지막 음절 중간에서 끝났다('담지'가 '담진'에 맞음) */
  cut: boolean;
}

function compileForm(spec: LexForm, order: number): Compiled {
  const gaps = new Set<number>();
  let k = 0;
  let afterSpace = false;
  for (const ch of Array.from(spec.s)) {
    if (/\s/.test(ch)) {
      afterSpace = true;
      continue;
    }
    if (afterSpace && k > 0) gaps.add(k);
    afterSpace = false;
    k++;
  }
  return { spec, j: toJamo(spec.s), order, gaps };
}

/** 매치 앞 원문(띄어쓰기 살림, 끝 공백 뺌) — LexForm.before / notBefore 비교용 */
function textBefore(p: Prepared, s: number): string {
  const a = p.normIdx[s] ?? p.normArr.length;
  return p.normArr.slice(0, a).join('').trimEnd();
}

/**
 * 금지어 매치가 띄어쓰기를 넘어도 되는가(팀장 결정 5차 — (G')).
 * 넘는 자리마다 다음 가운데 하나여야 한다.
 *  (a) 표면형 자신의 띄어쓰기 자리('순간 이동', '빠져 나가')
 *  (b) 그 자리 바로 앞 어절이 한 글자('만 능', '영 원 히' — 낱자 띄어 쓰기)
 *  (c) 그 자리 바로 앞 어절 전체가 매치 안에 있다 — 매치가 그 어절 첫머리에서 시작했거나 앞 넘는 자리부터 이어져
 *      어절 전체를 덮는다('텔레 포트', '순간이 동', '마스 터키', '언제까 지나' — 여러 글자 어절로 나눈 의도적 분할).
 *  (b)는 (c)에 들지만(한 글자 어절은 매치 안에 있다) 결정 문구대로 따로 적어 둔다.
 * 여러 글자 어절의 중간에서 시작한 매치가 경계를 넘으면 금지어가 아니다 — '입구 출입문'(구출)·'나무 한 그루'(무한)·
 * '그릇만 능숙하게'(만능)·'운영 원칙'(영원)·'사마귀 가득'(귀가). 낱말을 가르는 문장부호는 한글만 투영에서 공백이 되므로
 * ('텔레·포트' → '텔레 포트', '입구·출입문' → '입구 출입문') 같은 규칙이 그대로 적용된다.
 * joined 표면형은 자신의 띄어쓰기 자리 말고는 넘지 않는다('이 길로'·'이 긴 갱도'는 이길·이긴이 아니다).
 * (c)로 넘은 매치는 표면형에 acrossWord 가 있으면, 마지막으로 (c)로 넘어간 자리(acrossRegion)가 그것에 맞아야 한다
 * ('그 순간이 동트기 전'·'무엇이 나왔다'·'끝내 고개를' 같은 자연 문장 — LexForm.acrossWord 설명).
 */
function crossingAllowed(p: Prepared, span: Span, f: Compiled): boolean {
  // 매치 첫 글자를 품은 어절의 첫머리
  let wordFrom = span.s;
  while (wordFrom > 0 && !p.wordStart[wordFrom]) wordFrom--;
  let lastC = -1;
  for (let b = span.s + 1; b < span.e; b++) {
    if (!p.wordStart[b]) continue;
    const prevFrom = wordFrom;
    wordFrom = b;
    if (f.gaps.has(b - span.s)) continue; // (a)
    if (f.spec.joined) return false;
    if (b - prevFrom === 1) continue; // (b)
    if (prevFrom >= span.s) {
      lastC = b; // (c)
      continue;
    }
    return false;
  }
  if (lastC >= 0 && f.spec.acrossWord && !f.spec.acrossWord.test(acrossRegion(p, span, f, lastC))) return false;
  return true;
}

/**
 * (c)로 넘어간 자리(acrossWord 로 비교할 글자열, 띄어쓰기 뺌, 로마자는 소문자): 마지막 (c) 경계 lastC 의 어절부터,
 * [5차 최종] 그 뒤 매치 안에서 (b) 경계(한 글자 어절 — 낱자 띄어 쓰기)로 이어지는 어절까지 이어 붙이고, 마지막 어절은 끝까지 넣는다.
 * '언제까 지 나' → '지나', '무슨 일이 라 도' → '라도', 'tele p ort' → 'port', '언제까 지나' → '지나', '순간이 동했다' → '동했다'.
 * 표면형 자신의 띄어쓰기 자리((a))에서는 멈춘다 — 'mast er key' → 'er', '목숨까 지 지켰다'(표면형 '목숨까지 지키') → '지'.
 * 전에는 lastC 의 어절 하나만 보아 '언제까 지 나'가 '지'만 비교되어 통과했다(R5F-GPRIME-SINGLE-CHAR-TAIL-BYPASS).
 * 로마자는 소문자로 비교한다 — 'TELE PORT'가 'tele port'와 같게(사전 비교는 자모 풀기에서 이미 소문자).
 */
function acrossRegion(p: Prepared, span: Span, f: Compiled, lastC: number): string {
  let from = lastC;
  let end = wordEndAt(p, lastC);
  while (end - from === 1 && end < span.e && !f.gaps.has(end - span.s)) {
    from = end;
    end = wordEndAt(p, end);
  }
  return p.chars.slice(lastC, end).join('').toLowerCase();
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
    if ((spec.pos === 'n' || spec.syllableEnd) && p.charJ[e] !== endK) continue; // 명사(와 syllableEnd 용언)는 음절 경계에서 끝나야 한다
    if (spec.start && !p.wordStart[s]) continue;
    const after = p.chars.slice(e).join('');
    // nextInWord: 같은 어절 안의 뒤 글자(어절 끝이면 '') + 다음 어절이 있으면 공백 하나 + 다음 어절 — '열쇠 살짝'은 ' 살짝'이라
    // /^살/ 에 맞지 않는다. [5차 최종] 다음 어절을 공백으로 갈라 붙여 '귀가 전 같지'(' 같지')·'귀가 전에 없이'('에 없이')를 가른다.
    const nextText = spec.nextInWord ? textAfterInWord(p, e) : after;
    if (spec.next && !spec.next.test(nextText)) continue;
    if (spec.notNext && spec.notNext.test(nextText)) continue;
    if (spec.prev && !spec.prev.test(p.chars.slice(0, s).join(''))) continue;
    if (spec.before && !spec.before.test(textBefore(p, s))) continue;
    if (spec.notBefore && spec.notBefore.test(textBefore(p, s))) continue;
    if (spec.needs && !spec.needs.test(p.compact)) continue;
    if (spec.pos === 'n' && !spec.next && !spec.free) {
      const boundary = e >= p.chars.length || p.wordStart[e] === true;
      if (!boundary && !NOUN_FOLLOW.test(after)) continue;
    }
    out.push({ s, e, cut: p.charJ[e] !== endK });
  }
  return out;
}

/** LexForm.nextInWord 용: e 부터 그 어절 끝까지 + (다음 어절이 있으면) 공백 하나 + 다음 어절 */
function textAfterInWord(p: Prepared, e: number): string {
  const n = p.chars.length;
  const inWordEnd = e < n && !p.wordStart[e] ? wordEndAt(p, e) : e;
  const inWord = p.chars.slice(e, inWordEnd).join('');
  return inWordEnd < n ? `${inWord} ${p.chars.slice(inWordEnd, wordEndAt(p, inWordEnd)).join('')}` : inWord;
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
  /** 표면형 품사(명사 n · 용언 v) */
  pos: 'n' | 'v';
  /** 자모 길이(겹칠 때 긴 쪽 우선) */
  jl: number;
  order: number;
  text: string;
}

type ForbiddenHit = { s: number; order: number; text: string; reason: string };

function detectForbiddenIn(p: Prepared): Map<ForbiddenCategory, ForbiddenHit> {
  const first = new Map<ForbiddenCategory, ForbiddenHit>();
  for (const ff of FORBIDDEN_FORMS) {
    for (const span of matchForm(p, ff.form)) {
      if (!crossingAllowed(p, span, ff.form)) continue;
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
  return first;
}

/**
 * 금지 범주 감지. 원문(혼동 문자를 로마자로 접은 것)에서 먼저 찾고, 한글만 투영한 보기에서 새로 나온 범주를 뒤에 붙인다.
 */
function detectForbidden(text: string, p: Prepared): ParseResult['forbidden'] {
  const out: ParseResult['forbidden'] = [];
  const seen = new Set<ForbiddenCategory>();
  for (const view of forbiddenViews(text, p)) {
    const found = [...detectForbiddenIn(view).entries()].sort((a, b) => a[1].s - b[1].s || a[1].order - b[1].order);
    for (const [category, h] of found) {
      if (seen.has(category)) continue;
      seen.add(category);
      out.push({ category, text: h.text, reason: h.reason });
    }
  }
  return out;
}

/** 슬롯 표현을 모두 찾는다(겹침 정리 전의 원시 hits) */
function collectSlotHits(p: Prepared): Hit[] {
  const all: Hit[] = [];
  for (const sf of SLOT_FORMS) {
    for (const span of matchForm(p, sf.form)) {
      all.push({
        ...span,
        slot: sf.slot,
        value: sf.value,
        pos: sf.form.spec.pos,
        jl: sf.form.j.length,
        order: sf.form.order,
        text: surface(p, span, sf.form.spec.pos),
      });
    }
  }
  return all;
}

/** 겹침 정리: 겹치면 긴 표현이 이긴다 → 같은 길이면 앞에 나온 것 → 사전 순서 */
function resolveOverlaps(raw: Hit[]): Hit[] {
  const all = [...raw].sort((a, b) => b.jl - a.jl || a.s - b.s || a.order - b.order);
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

function detectSlots(p: Prepared): Hit[] {
  return resolveOverlaps(collectSlotHits(p));
}

/**
 * 최소 근거 (가)에 세는 칸: 겹침 정리 뒤 남은 칸 + 남은 작용 표현 안에 든 대상 낱말.
 * '빛을 튕겨'·'소리를 냈다'·'햇빛을 되돌렸다'는 긴 작용 표현이 대상 '빛'·'소리'·'햇빛'을 품어
 * 겹침 정리에서 대상 칸이 사라지지만, 문장에는 대상이 쓰여 있으므로 센다(R3-PARSER-SPARSE-UNDERCOUNT).
 * 후보 값은 여전히 겹침 정리 뒤 hits(긴 표현)로만 정한다.
 */
function evidencedSlots(kept: Hit[], raw: Hit[]): Slot[] {
  const present = new Set<Slot>(kept.map((h) => h.slot));
  for (const a of kept) {
    if (a.slot !== 'action') continue;
    if (raw.some((t) => t.slot === 'target' && t.s >= a.s && t.e <= a.e)) present.add('target');
  }
  return SLOT_ORDER.filter((slot) => present.has(slot));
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
 *       [4차] 겹침 정리에서 긴 작용 표현에 묻힌 대상 낱말('빛을 튕겨'의 빛, '소리를 냈다'의 소리)도 대상 칸으로 센다.
 *       예: '…틈에 넣었다'(작용 하나) → unknown, '종판을 울리게 했다'(유물+작용) → 공명, '어둠을 잡아두었다'(작용+대상) → 어둠 담기,
 *           '빛을 튕겨 냈다'(작용+작용 속 대상) → 반사.
 *  (나) 근거 사전에 맞는 기능이 하나도 없어 '가장 가까운 기능'에서 빈 칸을 빌려 와야 하는 조합(functionId null)은
 *       작용·대상·발동 조건 가운데 2개 이상이 문장에서 맞아야 한다(빌려 오는 추정이 한 칸 이하).
 *       (나)는 겹침 정리 뒤 칸만 센다 — 작용 속 대상을 세면 가까운 기능에서 다른 대상을 빌려 온 후보가 생긴다('새장으로 빛을 튕겼다').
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
 *             붙여 쓴 '잡아두지않았다'도 같다. [4차] '-지는→-진', '-지를→-질' 축약도 같다(담진 않았다, 잡아두질 못했다).
 *             '못 했다'처럼 띄어 쓴 부정 용언도 '못했다'로 본다.
 *  - 보조 용언: 본동사가 '-아/-어/-게/-고'로 끝나고 다음 낱말이 '두지·놓지·주지·하지…'(축약 '두진'…) + 부정 (담아 놓지 않았다, 울리게 하지 않았다)
 *  - 명사구 부정: 본동사 관형형(-ㄴ/-ㄹ/-던) 바로 뒤 '수·적·리·일·법·바 + 없', '것·게 + 아니'
 *                 (담을 수 없었다, 담은 적은 없었다, 담는 일이 없었다, 잡아둔 것이 아니다)
 *                 [5차 후속] 보조 용언 '보다' 관형형(담아 본 적이 없었다), 부사 두 개까지(적이 한 번도 없었다),
 *                 필요·기억·까닭·이유·경우·예, 조사 마저·까지·이란·이라곤, '-ㄹ 줄 몰랐다'(R5-NEG-NOMINAL-GAPS)
 *  - 짧은 부정: 본동사 바로 앞 '안·못' (안 잡아두었다, 못 담았다)
 * 본동사 뒤에 붙은 다른 동사의 부정 절('담았지만 새지 않았다', '잡아두어 길을 잃지 않았다')과
 * 종속절 '않게·않도록', 장소 '안'(+ 존재·위치 서술어 — '새장 안 가득했다'), '담을 수밖에 없었다'는 부정문이 아니다.
 * 작용 표현이 없을 때(finalPredicateNegated)도 같은 규칙(jiNegReach·auxNegReach·nominalNegReach)을 문장 끝 서술어에 쓴다.
 */
const NEG_V = '(?:않|아니하|아니했|아니한|아니하였|아니해|못하|못했|못한|못하였|못해)';
/** '-지' 어미와 그 축약(-지는→-진, -지를→-질) */
const JI = '(?:지(?:는|도|조차|만|를|가)?|진|질)';
/** '-지' 앞에 올 수 있는 어간 나머지(두 글자까지) — '-지' 자신과 축약형은 제외 */
const STEM_REST = '[^지진질]{0,2}';
/** 보조 용언 어간(활용 축약형 포함) */
const AUX = '(?:두|둬|뒀|놓|놔|놨|주|줘|줬|버리|버려|버렸|내|냈|하|해|했|드리|드려|드렸|보|봐|봤|대|댔|있|가|갔|오|와|왔|시키|시켜|시켰)';
/** 본동사 낱말 안에서 바로 부정(붙여 씀 포함). 앞 두 글자까지는 어간 나머지('하'·'시키'·'리')로 본다 */
const RE_FUSED_NEG = new RegExp(`^${STEM_REST}${JI}${NEG_V}`);
/** 본동사 낱말이 '-지'(축약 포함)로 끝남 → 다음 낱말이 부정 용언이어야 한다 */
const RE_JI_END = new RegExp(`^${STEM_REST}${JI}$`);
const RE_NEG_START = new RegExp(`^${NEG_V}`);
/** 다음 낱말이 보조 용언 + 부정(붙여 씀) / 보조 용언 + '-지' */
const RE_AUX_FUSED_NEG = new RegExp(`^${AUX}${JI}${NEG_V}`);
const RE_AUX_JI = new RegExp(`^${AUX}${JI}$`);
/** 보조 용언 앞 본동사 끝(연결 어미) */
const RE_AUX_LINK = /^(?:아|어|여|게|고|서|아서|어서|여서|려|으려|려고|으려고)?$/;
/**
 * 관형형 뒤 명사구 부정. [4차 후속] 의존 명사 '일·법·바'와 조사 '은·만'(만은)을 더했다
 * (담은 적은 없었다, 담는 일이 없었다, 담는 법이 없었다, 담은 바가 없다 — R4-PARSER-NEG-NOMINAL).
 * [5차 후속] 명사 '필요·기억·까닭·이유·경우·예', 조사 '마저·까지·이란·이라곤 …', 명사(+조사)와 '없' 사이 부사 두 개까지
 * ('적이 한 번도 없었다', '일은 결코 없었다'), '-ㄹ 줄 몰랐다/모른다'를 더했다(R5-NEG-NOMINAL-GAPS).
 * 낱말 사이 띄어쓰기는 빼고 비교한다('한 번도' → '한번도').
 * '담을 수밖에 없었다'(수 + 밖에)·'담은 적이 있었다'·'담는 일이 많았다'·'담을 줄 알았다'는 해당하지 않는다.
 */
const NOMINAL_ADVERB = '(?:단한번도|한번도|한차례도|단한차례도|전혀|결코|절대로|절대|거의|좀처럼|도무지|아예|여태껏|여태|지금껏|이제껏)';
const RE_NOMINAL_NEG = new RegExp(
  '^(?:' +
    `(?:수|적|리|일|법|바|필요|기억|까닭|이유|경우|예)(?:이란|이라곤|이라고는|은커녕|조차|마저도|마저|까지는|까지도|까지|만은|만|도|은|는|이|가)?${NOMINAL_ADVERB}{0,2}없` +
    `|(?:것|게|거|건)(?:이|은|는|도|만)?${NOMINAL_ADVERB}{0,2}아니` +
    `|줄(?:은|도|을)?${NOMINAL_ADVERB}{0,2}(?:몰|모르|모른)` +
    ')',
);
/**
 * [5차 후속] 보조 용언 '보다'의 관형형 — '담아 본 적이 없었다', '걸러 본 일이 없었다', '담아봤던 적이'.
 * 연결 어미(-아/-어/-여)는 본동사 낱말에 붙어 있거나(담아 | 본) 표면형 뒤 나머지에 있다(담 | 아본).
 */
const RE_EXPERIENCE_AUX = /^(?:아|어|여)?(?:본|봤던|보았던|보던|봤을|볼)/;
/** 명사구 부정을 볼 때 본동사 뒤로 읽는 낱말 수('본 | 적이 | 단 | 한 | 번도 | 없었다') */
const NOMINAL_MAX_WORDS = 7;
/** 관형형이 아닌데 받침 ㄴ 으로 끝나는 연결 어미(…지만·…으면) — 명사구 부정 앞 글자로 인정하지 않는다 */
const NOT_ADNOMINAL = new Set(['만', '면']);
/** 본동사 앞 짧은 부정 부사 */
const NEG_ADVERB = new Set(['안', '못']);
/** '-지' 로 끝나는 사전 표면형('담지')이 그 글자 또는 축약형('담진'·'담질')에 맞았을 때 그 글자부터 다시 본다 */
const JI_SYLLABLES = new Set(['지', '진', '질']);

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

const RE_JI_TAIL = new RegExp(`${JI}$`);

/**
 * 낱말 목록에서 '-지' 뒤에 띄어 쓴 부정 용언 '못 했다'·'아니 했다'를 한 낱말로 붙인다('담지 못 했다' → '담지 못했다').
 * lead = 목록 첫 낱말 바로 앞 낱말. '못 해냈다'처럼 '-지' 뒤가 아니면 붙이지 않는다(짧은 부정 '못'으로 본다).
 */
function joinSplitNegation(words: string[], lead = ''): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i] as string;
    const next = words[i + 1];
    const before = i === 0 ? lead : (words[i - 1] as string);
    if ((w === '못' || w === '아니') && next !== undefined && /^(?:하|했|한|해)/.test(next) && RE_JI_TAIL.test(before)) {
      out.push(w + next);
      i++;
      continue;
    }
    out.push(w);
  }
  return out;
}

/*
 * 부정 규칙 셋 — 돌려주는 값은 부정 표현이 끝나는 낱말(0 = 본동사 낱말, 1 = 다음 낱말, 2 = 그다음), 부정이 아니면 -1.
 * tail = 본동사 어간 바로 뒤 같은 낱말의 나머지, w1·w2 = 다음 두 낱말.
 */
function jiNegReach(tail: string, w1: string): number {
  if (RE_FUSED_NEG.test(tail)) return 0;
  if (RE_JI_END.test(tail) && RE_NEG_START.test(w1)) return 1;
  return -1;
}

function auxNegReach(tail: string, w1: string, w2: string): number {
  if (!RE_AUX_LINK.test(tail)) return -1;
  if (RE_AUX_FUSED_NEG.test(w1)) return 1;
  if (RE_AUX_JI.test(w1) && RE_NEG_START.test(w2)) return 2;
  return -1;
}

/** 받침 없는 한글 음절(연결 어미 -아/-어/-여·-려·-러 … 자리) */
function openSyllable(ch: string | undefined): boolean {
  const code = ch?.codePointAt(0) ?? 0;
  return code >= HANGUL_BASE && code <= HANGUL_LAST && (code - HANGUL_BASE) % 28 === 0;
}

/**
 * 명사구 부정: 관형형 어미(before 또는 tail 앞 두 글자 안) 바로 뒤 '수 없'·'것이 아니'·'줄 몰랐'.
 * [5차 후속] 보조 용언 '보다' 관형형('담아 본 적이 없었다')도 관형형 자리로 본다. words = 본동사 낱말 뒤 낱말들
 * (부사를 건너뛰므로 셋보다 길 수 있다). 돌려주는 값은 부정 표현이 끝나는 낱말(0 = 본동사 낱말, k = words[k-1]).
 */
function nominalNegReach(before: string | undefined, tail: string, words: string[]): number {
  const seq = tail + words.join('');
  const reachOf = (end: number): number => {
    let acc = tail.length;
    if (end <= acc) return 0;
    for (let k = 0; k < words.length; k++) {
      acc += (words[k] as string).length;
      if (end <= acc) return k + 1;
    }
    return words.length;
  };
  for (let i = 0; i <= Math.min(tail.length, 2); i++) {
    const b = i === 0 ? before : tail[i - 1];
    const rest = seq.slice(i);
    const starts: number[] = [];
    if (adnominalEnding(b)) starts.push(0);
    const x = RE_EXPERIENCE_AUX.exec(rest);
    if (x && (/^(?:아|어|여)./.test(x[0]) || openSyllable(b))) starts.push(x[0].length);
    for (const from of starts) {
      const m = RE_NOMINAL_NEG.exec(rest.slice(from));
      if (m) return reachOf(i + from + m[0].length);
    }
  }
  return -1;
}

/** [s, e) 에 놓인 용언(본동사)이 부정되었는가. cut = 표면형이 마지막 음절 중간에서 끝남 */
function predicateNegated(p: Prepared, s: number, e: number, cut: boolean): boolean {
  const we = wordEndAt(p, e - 1);
  const tail = p.chars.slice(e, we).join('');
  const following: string[] = [];
  for (let i = we; i < p.chars.length && following.length < NOMINAL_MAX_WORDS; ) {
    const end = wordEndAt(p, i);
    following.push(p.chars.slice(i, end).join(''));
    i = end;
  }
  const joined = joinSplitNegation(following, p.chars.slice(wordStartAt(p, s), we).join(''));
  const [w1 = '', w2 = ''] = joined;

  // 사전 표면형이 '-지'까지 품은 경우('담지')는 그 '지'(또는 축약 '진'·'질')부터 본다
  const last = p.chars[e - 1] as string;
  const tails = JI_SYLLABLES.has(last) && (last === '지' || cut) ? [tail, `${last}${tail}`] : [tail];
  for (const t of tails) if (jiNegReach(t, w1) >= 0) return true;
  if (auxNegReach(tail, w1, w2) >= 0) return true;
  if (nominalNegReach(last, tail, joined) >= 0) return true;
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
 * 본동사 낱말을 마지막·그 앞·그 앞앞 낱말로 놓고, 어간 길이를 모르므로 그 낱말의 모든 글자 자리를 어간 끝으로 보아
 * predicateNegated 와 같은 규칙을 쓴다. 부정 표현이 문장 마지막 낱말에서 끝나야 한다('모으지 않고 버렸다'는 부정문 아님).
 */
function finalPredicateNegated(p: Prepared, hits: Hit[]): boolean {
  const n = p.chars.length;
  if (n === 0) return false;
  const raw: string[] = [];
  for (let i = 0; i < n; ) {
    const end = wordEndAt(p, i);
    raw.push(p.chars.slice(i, end).join(''));
    i = end;
  }
  const words = joinSplitNegation(raw);
  const k = words.length - 1;
  const at = (i: number): string => (i >= 0 ? (words[i] ?? '') : '');
  // '-지 않'·보조 용언 부정은 본동사 낱말이 마지막·그 앞·그 앞앞, 명사구 부정은 부사를 건너뛰므로 더 앞까지 본다
  for (let back = 0; back < NOMINAL_MAX_WORDS; back++) {
    const word = at(k - back);
    if (!word) continue;
    const w1 = back >= 1 ? at(k - back + 1) : '';
    const w2 = back >= 2 ? at(k) : '';
    const rest = words.slice(k - back + 1, k + 1);
    const chars = Array.from(word);
    for (let i = 0; i <= chars.length; i++) {
      const before = i > 0 ? chars[i - 1] : undefined;
      const tail = chars.slice(i).join('');
      if (back <= 2 && jiNegReach(tail, w1) === back) return true;
      if (back <= 2 && auxNegReach(tail, w1, w2) === back) return true;
      if (nominalNegReach(before, tail, rest) === back) return true;
    }
  }
  // 안 모았다 · 못 모았다 — 단 조사 없는 유물·장소 명사 뒤 '안' + 존재·위치 서술어는 장소('어둠이 새장 안 가득했다')
  if (NEG_ADVERB.has(at(k - 1))) return !(at(k - 1) === '안' && placeAnBeforeLastWord(p, hits));
  return false;
}

/** 장소 '안' 앞에 조사 없이 올 수 있는 장소 낱말(낱말 전체가 같을 때만 — '보통 안'·'여기 안'은 짧은 부정) */
const PLACE_NOUNS = new Set(['갱도', '굴', '동굴', '방', '상자', '집', '창고', '광산', '구덩이', '통로', '종루', '정원', '수로', '우물', '연못']);

/**
 * [5차 후속] 장소 '안' 뒤에 올 수 있는 존재·위치 서술어(문장 마지막 낱말의 첫머리) — 가득하다·차다·고이다·머물다·맴돌다·
 * 감돌다·서리다·깃들다·퍼지다·번지다·쌓이다·남다·숨다·갇히다·잠기다·빛나다·흐르다·떠돌다·스미다 ….
 * 이 밖의 동사('썼다·열었다·샀다·버렸다·챙겼다·쳤다·비웠다·씻었다')는 목적어 조사를 뺀 짧은 부정으로 본다
 * ('새장 안 썼다' = 새장을 안 썼다 — R5-AN-PLACE-NEG-FLIP).
 * [5차 최종] 가장 기본인 존재 서술어 '있다'(있었다·있는·있어 …)를 더했다 — 목적어를 받지 않아 '새장(을) 안 있었다'로 읽을 수 없다
 * ('어둠이 새장 안 있었다' — R5F-LOCATIVE-PRED-MISSING-ISSDA). 자동사(웅크리다·타오르다·출렁이다·일렁이다)는 팀장 판단 대기.
 */
const LOCATIVE_PRED =
  /^(?:있(?:다|었|어|는|고|던|을|으|음|$)|가득|찼|찬|찰|차(?:다|고|서|며|면|도|올|있|오르|$)|고이|고였|고인|고여|머물|머무|머문|맴돌|맴도|맴돈|감돌|감도|감돈|서리|서렸|서린|어리|어렸|깃들|깃든|퍼지|퍼졌|퍼져|번지|번졌|번져|쌓이|쌓였|쌓인|쌓여|남았|남아|남은|남는|살았|살아|숨어|숨었|숨은|갇혀|갇혔|갇힌|잠들|잠든|잠겨|잠겼|잠긴|빛났|빛나|빛난|흘렀|흐르|흐른|흘러|떠돌|떠도|들어차|들어찼|스며|스몄|스민|스미)/;

/**
 * 문장 끝 서술어 바로 앞 '안'이 장소 명사인가(R4-PARSER-NEG-AN-PLACE). 그 앞 낱말 전체가 유물 명사(사전 hit)이거나
 * 장소 낱말(PLACE_NOUNS)이고 조사가 붙지 않았으며, [5차 후속] 마지막 낱말이 존재·위치 서술어(LOCATIVE_PRED)일 때만 장소로 본다.
 * '새장에 안'·'어둠을 안'·'어둠 안'(목적어 조사 생략)·모르는 낱말 뒤 '안'·'새장 안 썼다'는 짧은 부정으로 본다(뜻 반전 방지 — 보수적).
 */
function placeAnBeforeLastWord(p: Prepared, hits: Hit[]): boolean {
  const lastStart = wordStartAt(p, p.chars.length - 1);
  if (lastStart === 0) return false;
  if (!LOCATIVE_PRED.test(p.chars.slice(lastStart).join(''))) return false;
  const anStart = wordStartAt(p, lastStart - 1);
  if (p.chars.slice(anStart, lastStart).join('') !== '안' || anStart === 0) return false;
  const prevStart = wordStartAt(p, anStart - 1);
  const word = p.chars.slice(prevStart, anStart).join('');
  if (PLACE_NOUNS.has(word)) return true;
  return hits.some((h) => h.slot === 'artifact' && h.pos === 'n' && h.s === prevStart && h.e === anStart);
}

function negatedMainVerb(p: Prepared, hits: Hit[]): boolean {
  let main: Hit | undefined;
  for (const h of hits) if (h.slot === 'action' && (!main || h.s > main.s)) main = h;
  if (!main) return finalPredicateNegated(p, hits);
  return predicateNegated(p, main.s, main.e, main.cut);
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

  const forbidden = detectForbidden(raw, p);
  if (forbidden.length) {
    return { text: raw, candidates: [], forbidden, unknown: false, notes: [FORBIDDEN_NOTE] };
  }

  const rawHits = collectSlotHits(p);
  const hits = resolveOverlaps(rawHits);
  const meaningful = hits.some((h) => h.slot !== 'artifact');
  if (!meaningful) {
    return { text: raw, candidates: [], forbidden: [], unknown: true, notes: [UNKNOWN_NOTE] };
  }
  if (negatedMainVerb(p, hits)) {
    return { text: raw, candidates: [], forbidden: [], unknown: true, notes: [NEGATION_NOTE] };
  }
  if (evidencedSlots(hits, rawHits).length < MIN_EXPLICIT_SLOTS) return sparseResult(raw, hits, false);
  const present = SLOT_ORDER.filter((slot) => hits.some((h) => h.slot === slot));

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
