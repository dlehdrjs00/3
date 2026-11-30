/**
 * 버전 있는 문법 표의 형식(조사·계사·어미·보조용언·예외·숫자 단위).
 * 표 자체는 rules/<버전>.ts 에 두고 rules/index.ts 에 등록한다. 방은 규칙 버전으로 고정된다.
 */
import type { TailTag } from '../../contracts.ts';

/** 조사 하나. 앞말 끝소리에 따라 모양이 바뀐다. */
export interface ParticleDef {
  id: string;
  /** 받침 뒤 형태 */
  cons: string;
  /** 모음 뒤 형태 */
  vowel: string;
  /** ㄹ 받침 뒤 형태(없으면 cons). 예: 으로/로 → ㄹ 받침 뒤 '로' */
  rieul?: string;
  /** 화면 설명. 예: '조사 -을/를' */
  note: string;
  /** 'limited' 범위(만·도·은/는·요·이나/나·까지·부터)에 드는가 */
  limited?: boolean;
  /** 뒤에 이어 붙을 수 있는 조사 id(조사 사슬) */
  next?: string[];
  /** 모음으로 끝나는 조사 뒤에서 '는'이 받침 ㄴ으로 줄어드는 형태를 허용(한테는→한텐) */
  contractNeun?: boolean;
  /**
   * 앞말 바로 뒤의 이 조사에 서술격 조사가 이어질 수 있다(어디쯤이야, 너만이야, 여기까지야).
   * 조사 사슬의 첫 조사일 때만, RulesDef.particleCopula 의 형태만 붙는다(색인 크기를 작게 유지).
   */
  copula?: boolean;
}

/** 서술격 조사(이다) 활용형 하나 */
export interface CopulaDef {
  /** 받침 뒤 */
  cons: string;
  /** 모음 뒤 */
  vowel: string;
  note: string;
}

/**
 * 어미가 붙는 어간 이형태.
 * - eo: 어/아형(먹어, 기다려, 와, 해, 고마워, 들어, 몰라)
 * - past: 과거형(어/아형 + ㅆ: 먹었, 갔, 했)
 * - eu: 으 삽입형(먹으, 기다리, 고마우, 들으; ㄹ 어간은 ㄴ·ㅅ 앞에서 ㄹ 탈락)
 * - jong: 받침 ㄴ/ㄹ 더하기(먹은, 기다린, 안←알, 고마운, 들은)
 * - formal: 습니다/ㅂ니다
 * - nda: 동사 현재 평서 는다/ㄴ다 계열
 * - base: 어간 그대로(먹고, 알지; ㄹ 어간은 ㄴ 앞에서 ㄹ 탈락: 아는, 아네)
 */
export type Attach = 'eo' | 'past' | 'eu' | 'jong' | 'formal' | 'nda' | 'base';

export type EndingPos = 'v' | 'a' | 'both';

export interface EndingDef {
  id: string;
  attach: Attach;
  /** jong 계열: 더할 받침 */
  jamo?: 'ㄴ' | 'ㄹ';
  /** 이형태 뒤에 붙는 글자 */
  suffix: string;
  /** 동사 전용(v)·형용사 전용(a)·공통(both) */
  pos: EndingPos;
  /** 보조용언 허가용 꼬리 표지 */
  tail?: TailTag;
  /** 화면 설명. 예: '어미 -었어' */
  note: string;
}

/**
 * 명시한 예외(R5): 무료/이동 동형 충돌 또는 원치 않는 동형을 이 표로만 해결한다.
 * drop: 이 표면형에서 없앨 읽기. 이동 표제어 id 또는 'free:<무료 id>'.
 */
export interface ExceptionDef {
  surface: string;
  drop: string[];
  /** 남는 읽기 */
  keep: string;
  /** 왜 이렇게 정했는가 */
  reason: string;
}

export interface RulesDef {
  version: string;
  particles: ParticleDef[];
  /** 조사 사슬 최대 길이 */
  maxParticleChain: number;
  copula: CopulaDef[];
  /** 조사 뒤에 붙는 서술격 조사 형태(copula 의 일부: 쯤이야, 까지야, 만이에요) */
  particleCopula: CopulaDef[];
  endings: EndingDef[];
  /**
   * 보조용언 허가 규칙: 어간 → 허가하는 앞 형태 꼬리. 사전의 auxAfter가 없으면 이 표를 쓴다.
   * 사전이 auxAfter를 주면 이 표에 있는 꼬리만 허용한다(검증).
   */
  auxPermits: Record<string, TailTag[]>;
  /** 보조용언 꼬리가 앞 어절에서 넘어오는가(사이에 공백·투명 부호만 있을 때) */
  auxAcrossSpace: boolean;
  exceptions: ExceptionDef[];
  /** 3.7 숫자 뒤 단위 */
  numberUnits: string[];
  /** 호격 조사(R7: 배역명 뒤에서만) */
  vocative: { cons: string; vowel: string; note: string };
  /** 받침 있는 배역명 뒤 접사 '이'(서진이, 서진이가) */
  nameSuffix: string;
  /** 무료 응답칩(정확히 이 글자만) */
  chips: string[];
  /** 낱자모 문자열 → 제안(예: ㅇㅇ → 응) */
  jamoSuggest: Record<string, string>;
  /** 관형형 꼬리를 주는 어미 id(뒤에 의존 명사 거·것·수가 올 수 있음: 갈 거야, 먹을 수 있어) */
  adnominalEndings: string[];
  /** 관형형 뒤에서만 무료로 분석되는 의존 명사(어미 일부로 본다) */
  boundNouns: Array<{ base: string; particles: 'all' | 'limited' | 'none'; copula: boolean; extra: string[] }>;
  /** 숫자처럼 단위를 받는 무료어(몇 시, 몇 번) */
  numberHosts: string[];
  /**
   * 관형형처럼 뒤에 의존 명사 거·것·수를 받는 무료어(그런 거, 무슨 거야, 내 거).
   * 이동어가 아닌 무료 표면형만 쓴다(이동어 표면형이면 compileDict 가 throw).
   */
  adnominalHosts: string[];
  /** 문맥 규칙(앞뒤 낱말을 보고 읽기를 바꾸는 명시 규칙). 없으면 문맥 규칙 없음 */
  context?: ContextRulesDef;
}

/**
 * 문맥 규칙: 한 어절 안이나 공백 하나만 사이에 둔 바로 앞뒤 낱말을 보고 무료 읽기를 이동 표제어로 바꾼다.
 * 이동어를 무료로 바꾸는 규칙은 두지 않는다(세는 쪽으로만 바꾼다).
 * 사전에 해당 표제어가 없으면 그 규칙은 쓰지 않는다.
 */
export interface ContextRulesDef {
  /**
   * 시간 명사(전): 맨형은 다른 무료어(대명사)로 남기되, 아래 앞말 뒤에서는 그 시간 명사로 센다.
   * 조사 결합형(전에·전부터)은 사전의 이동 표제어 그대로 센다.
   */
  timeNoun?: {
    lexemeId: string;
    /** 맨형 표면형 */
    bare: string;
    /** 맨형의 무료 읽기 id */
    bareFreeId: string;
    note: string;
    /** 앞말 어미(이 어미로 끝난 용언 뒤: 먹기 전) */
    afterEndings: string[];
    /** 앞말 단위(숫자+이 단위 또는 몇+이 단위 뒤: 10분 전, 몇 시간 전) */
    afterUnits: string[];
    /** 앞말 이동 표제어(조금 전, 아까 전, 하루 전) */
    afterLexemes: string[];
  };
  /**
   * 명사형 복원: 대명사 등으로 고정한 표면형(예외 표)이 시간 명사 앞에 오면 용언의 명사형으로 센다.
   * 예: '자기 전에' → [자다] + [전].
   */
  nominalizedBeforeTime?: Array<{ surface: string; freeId: string; lexemeId: string; endingId: string; note: string }>;
}
