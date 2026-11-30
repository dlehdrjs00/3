/**
 * 사전 wm-dict-1.1 (분석 규칙 wm-rules-1) — 사전 버전 고정 시연.
 *
 * wm-dict-1.1 = wm-dict-1 + 이동 표제어 4개(택시·첫차·지하철·편의점). 나머지(무료 어휘·무료 정책·카드·연습·배역명·규칙 버전)는
 * wm-dict-1 객체를 그대로 재사용한다. 그래서 1.1은 1의 상위집합이다.
 *
 * 방은 참가 시점의 사전 버전으로 고정된다:
 *  - wm-dict-1 방에서는 "택시"가 여전히 미등록(UNREGISTERED)이다.
 *  - wm-dict-1.1 방에서는 [택시]가 이동어이고, 처음에 A=1, B=1로 지급된다.
 * 기존 표제어의 id·뜻은 바꾸지 않는다(안정 ID). 낱말을 빼거나 뜻을 바꾸려면 또 새 버전을 만든다.
 */
import type { DictDef, MovingLexemeDef } from '../../contracts.ts';
import { DICT_V1 } from '../v1/index.ts';

const noun = (id: string, gloss: string, examples: string[]): MovingLexemeDef => ({
  id,
  headword: id,
  gloss,
  pos: 'noun',
  forms: [id],
  examples,
});

/** 1.1에서 새로 더한 이동 표제어(wm-dict-1에는 없다) */
export const ADDED_IN_V1_1: MovingLexemeDef[] = [
  noun('택시', '돈을 내고 타는 승용차', ['택시 타고 갈게', '택시가 안 와']),
  noun('첫차', '그날 처음 떠나는 차', ['첫차 타고 갈게', '첫차가 몇 시야?']),
  noun('지하철', '땅속으로 다니는 전철', ['지하철 탔어', '지하철로 갈게']),
  noun('편의점', '늘 열려 있는 작은 가게', ['편의점 앞이야', '편의점에서 기다릴게']),
];

export const DICT_V1_1: DictDef = {
  ...DICT_V1,
  version: 'wm-dict-1.1',
  moving: [...DICT_V1.moving, ...ADDED_IN_V1_1],
};
