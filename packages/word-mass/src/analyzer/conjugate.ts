/**
 * 용언 활용 생성: 어간 + 불규칙 표시 + 품사 → (표면형, 꼬리 표지, 설명) 전체.
 *
 * 규칙으로 자동 처리: ㄹ 탈락(알다→아는/아세요/압니다/안다), 으 탈락(아프다→아파), 모음 축약
 * (기다리+어→기다려, 오+아→와, 보+아→봐, 주+어→줘, 되+어→돼, 가+아→가), 하다(해/했/한/할/합).
 * 불규칙 표시로 처리: ㅂ(고맙다→고마워/고마운), ㄷ(듣다→들어/들으면), 르(모르다→몰라),
 * ㅅ(낫다→나아), ㅎ(그렇다→그래/그런), 러(이르다→이르러).
 */
import type { Irregular, TailTag } from '../contracts.ts';
import {
  addJong,
  choOf,
  decompose,
  isBrightVowel,
  jongOf,
  jungOf,
  lastChar,
  removeJong,
  replaceLast,
  withJong,
  withJung,
  JUNG,
} from './hangul.ts';
import type { EndingDef, RulesDef } from './rules/types.ts';

export type StemPos = 'v' | 'a';

export interface ConjForm {
  surface: string;
  tail?: TailTag;
  note: string;
  endingId: string;
}

export type StemKind =
  | 'ha' // ~하
  | 'rieul' // ㄹ 받침(ㄹ 탈락)
  | 'b' // ㅂ 불규칙
  | 'd' // ㄷ 불규칙
  | 's' // ㅅ 불규칙
  | 'h' // ㅎ 불규칙
  | 'reu' // 르 불규칙
  | 'reo' // 러 불규칙
  | 'eu' // ㅡ로 끝나는 모음 어간(으 탈락)
  | 'vowel' // 그 밖의 모음 어간
  | 'cons'; // 그 밖의 받침 어간

export function classifyStem(stem: string, irregular?: Irregular): StemKind {
  if (!stem) throw new Error('빈 어간');
  const last = lastChar(stem);
  const d = decompose(last);
  const jong = jongOf(last);
  switch (irregular) {
    case 'ㅂ':
      if (jong !== 'ㅂ') throw new Error(`ㅂ 불규칙인데 받침이 ㅂ이 아님: ${stem}`);
      return 'b';
    case 'ㄷ':
      if (jong !== 'ㄷ') throw new Error(`ㄷ 불규칙인데 받침이 ㄷ이 아님: ${stem}`);
      return 'd';
    case 'ㅅ':
      if (jong !== 'ㅅ') throw new Error(`ㅅ 불규칙인데 받침이 ㅅ이 아님: ${stem}`);
      return 's';
    case 'ㅎ':
      if (jong !== 'ㅎ') throw new Error(`ㅎ 불규칙인데 받침이 ㅎ이 아님: ${stem}`);
      return 'h';
    case '르':
      if (last !== '르' || stem.length < 2) throw new Error(`르 불규칙인데 어간이 ~르가 아님: ${stem}`);
      return 'reu';
    case '러':
      if (last !== '르') throw new Error(`러 불규칙인데 어간이 ~르가 아님: ${stem}`);
      return 'reo';
    default:
      break;
  }
  if (last === '하') return 'ha';
  if (jong === 'ㄹ') return 'rieul';
  if (d.jong !== 0) return 'cons';
  if (JUNG[d.jung] === 'ㅡ') return 'eu';
  return 'vowel';
}

/** 어/아 선택: 마지막 음절 모음이 양성이면 '아' */
function eoa(syllable: string): string {
  return isBrightVowel(jungOf(syllable)) ? '아' : '어';
}

/** 어/아형(먹어, 기다려, 와, 해, 고마워, 들어, 몰라, 아파) */
export function eoForm(stem: string, irregular?: Irregular): string {
  const kind = classifyStem(stem, irregular);
  const last = lastChar(stem);
  switch (kind) {
    case 'ha':
      return replaceLast(stem, '해');
    case 'cons':
    case 'rieul':
      return stem + eoa(last);
    case 'b': {
      // 돕다·곱다만 '와', 나머지는 '워'
      const head = replaceLast(stem, removeJong(last));
      return head + (stem === '돕' || stem === '곱' ? '와' : '워');
    }
    case 'd':
      return replaceLast(stem, withJong(last, 'ㄹ')) + eoa(last);
    case 's':
      return replaceLast(stem, removeJong(last)) + eoa(last);
    case 'h': {
      // 그렇 → 그래, 이렇 → 이래
      const base = removeJong(last);
      return replaceLast(stem, withJung(base, 'ㅐ'));
    }
    case 'reu': {
      const prev = stem.slice(-2, -1);
      const head = stem.slice(0, -2) + withJong(prev, 'ㄹ');
      return head + (isBrightVowel(jungOf(prev)) ? '라' : '러');
    }
    case 'reo':
      return stem + '러';
    case 'eu': {
      // 으 탈락: 아프 → 아파, 쓰 → 써, 배고프 → 배고파
      const prev = stem.length >= 2 ? stem.slice(-2, -1) : '';
      const vowel = prev && isBrightVowel(jungOf(prev)) ? 'ㅏ' : 'ㅓ';
      return replaceLast(stem, withJung(last, vowel));
    }
    case 'vowel': {
      const j = jungOf(last);
      switch (j) {
        case 'ㅏ':
        case 'ㅓ':
        case 'ㅐ':
        case 'ㅔ':
        case 'ㅕ':
        case 'ㅖ':
        case 'ㅒ':
        case 'ㅑ':
          return stem; // 가+아→가, 서+어→서, 보내+어→보내
        case 'ㅗ':
          return replaceLast(stem, withJung(last, 'ㅘ')); // 오→와, 보→봐
        case 'ㅜ':
          return replaceLast(stem, withJung(last, 'ㅝ')); // 주→줘, 두→둬
        case 'ㅣ':
          return replaceLast(stem, withJung(last, 'ㅕ')); // 기다리→기다려, 지→져
        case 'ㅚ':
          return replaceLast(stem, withJung(last, 'ㅙ')); // 되→돼
        default:
          return stem + eoa(last); // 쉬→쉬어
      }
    }
  }
}

/** 과거형 어간(어/아형 + ㅆ): 먹었, 갔, 했, 기다렸, 몰랐, 고마웠 */
export function pastStem(stem: string, irregular?: Irregular): string {
  const eo = eoForm(stem, irregular);
  return replaceLast(eo, addJong(lastChar(eo), 'ㅆ'));
}

/** 으 삽입 이형태(먹으, 기다리, 고마우, 들으, 나으, 그러; ㄹ 어간은 그대로) */
export function euStem(stem: string, irregular?: Irregular): string {
  const kind = classifyStem(stem, irregular);
  const last = lastChar(stem);
  switch (kind) {
    case 'b':
      return replaceLast(stem, removeJong(last)) + '우';
    case 'd':
      return replaceLast(stem, withJong(last, 'ㄹ')) + '으';
    case 's':
      return replaceLast(stem, removeJong(last)) + '으';
    case 'h':
      return replaceLast(stem, removeJong(last));
    case 'cons':
      return stem + '으';
    default:
      return stem;
  }
}

function firstCho(s: string): string {
  return s ? choOf(s[0]) : '';
}

/** 어미 하나를 붙인 표면형. 붙일 수 없으면 null */
export function attachEnding(stem: string, irregular: Irregular | undefined, e: EndingDef): string | null {
  const kind = classifyStem(stem, irregular);
  const last = lastChar(stem);
  const consFinal = kind === 'cons' || kind === 'b' || kind === 'd' || kind === 's' || kind === 'h';
  switch (e.attach) {
    case 'eo':
      return eoForm(stem, irregular) + e.suffix;
    case 'past':
      return pastStem(stem, irregular) + e.suffix;
    case 'eu': {
      if (kind === 'rieul') {
        const c = firstCho(e.suffix);
        // ㄹ 탈락: ㄴ·ㅅ 앞(아세요, 아니까), 그 밖에는 그대로(알면, 알려고)
        if (c === 'ㄴ' || c === 'ㅅ') return replaceLast(stem, removeJong(last)) + e.suffix;
        return stem + e.suffix;
      }
      return euStem(stem, irregular) + e.suffix;
    }
    case 'jong': {
      const jamo = e.jamo as string;
      if (kind === 'rieul') {
        return replaceLast(stem, addJong(removeJong(last), jamo)) + e.suffix; // 알→안/알, 힘들→힘든
      }
      const base = euStem(stem, irregular);
      return replaceLast(base, addJong(lastChar(base), jamo)) + e.suffix;
    }
    case 'formal': {
      if (consFinal) return stem + '습' + e.suffix; // 먹습니다, 고맙습니다, 듣습니다
      if (kind === 'rieul') return replaceLast(stem, addJong(removeJong(last), 'ㅂ')) + e.suffix; // 압니다
      return replaceLast(stem, addJong(last, 'ㅂ')) + e.suffix; // 합니다, 기다립니다
    }
    case 'nda': {
      if (consFinal) return stem + '는' + e.suffix; // 먹는다, 듣는다
      if (kind === 'rieul') return replaceLast(stem, addJong(removeJong(last), 'ㄴ')) + e.suffix; // 안다, 운다
      return replaceLast(stem, addJong(last, 'ㄴ')) + e.suffix; // 한다, 기다린다
    }
    case 'base': {
      if (kind === 'rieul' && firstCho(e.suffix) === 'ㄴ') {
        return replaceLast(stem, removeJong(last)) + e.suffix; // 아는, 아네, 아니
      }
      return stem + e.suffix;
    }
  }
}

/**
 * 존재사형 어간(있다·없다와 그 합성어: 맛있다, 재밌다, 맛없다)인가.
 * 마지막 음절이 '없'이거나 모음 ㅣ + 받침 ㅆ(있, 밌)이면 그렇다.
 */
export function isExistentialStem(stem: string): boolean {
  const last = lastChar(stem);
  if (last === '없') return true;
  return jongOf(last) === 'ㅆ' && jungOf(last) === 'ㅣ';
}

/**
 * 존재사형 어간이 받는 어미인가: 품사와 상관없이 동사 어미(있는, 맛있는데, 재밌는지)를 받되
 * 는다/ㄴ다 계열(있는다)과 받침 ㄴ 관형형(맛있은)은 받지 않고, 형용사 어미는 그대로 계열만 받는다(있다고, 없대, 맛있다며).
 */
function existentialTakes(e: EndingDef): boolean {
  if (e.attach === 'nda') return false;
  if (e.attach === 'jong' && e.jamo === 'ㄴ') return false;
  if (e.pos === 'a') return e.attach === 'base';
  return true;
}

/**
 * 어간의 모든 활용형(어미 표 순서 = 우선순위, 같은 표면형은 처음 것만 남김).
 */
export function conjugate(stem: string, irregular: Irregular | undefined, pos: StemPos, rules: RulesDef): ConjForm[] {
  const out: ConjForm[] = [];
  const seen = new Set<string>();
  const existential = isExistentialStem(stem);
  for (const e of rules.endings) {
    if (existential) {
      if (!existentialTakes(e)) continue;
    } else if (e.pos !== 'both' && e.pos !== pos) continue;
    const surface = attachEnding(stem, irregular, e);
    if (surface === null || seen.has(surface)) continue;
    seen.add(surface);
    out.push({ surface, tail: e.tail, note: e.note, endingId: e.id });
  }
  return out;
}

const hadaCache = new WeakMap<RulesDef, Record<StemPos, ConjForm[]>>();

/**
 * 하다 자체 활용 표(해, 해요, 했어, 할게, 하자, 하지, 한, 한지, 하는, 해야, 하면, 하니까 …).
 * 어미 표에 하다 이형태(해/했/한/할/합/한다)를 붙여 만든다. 하다 어근 결합형의 뒷부분으로 쓴다.
 */
export function hadaTable(pos: StemPos, rules: RulesDef): ConjForm[] {
  let t = hadaCache.get(rules);
  if (!t) {
    t = { v: conjugate('하', undefined, 'v', rules), a: conjugate('하', undefined, 'a', rules) };
    hadaCache.set(rules, t);
  }
  return t[pos];
}
