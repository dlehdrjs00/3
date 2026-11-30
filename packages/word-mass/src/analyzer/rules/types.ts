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
}
