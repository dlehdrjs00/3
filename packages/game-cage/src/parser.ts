/**
 * 한국어 표현 사전 → 가능한 구조(Meaning) 후보.  [담당: 문장사전·심사 작업자]
 * 순수 함수, 결정론적, 네트워크/모델 없음. 클라이언트(실시간 제안)와 서버(저장) 양쪽에서 쓴다.
 */
import type { Meaning, ParseContext, ParseResult } from './contract.ts';

export function parseSentence(_text: string, _ctx: ParseContext): ParseResult {
  throw new Error('parseSentence: 미구현 (문장사전 작업자 담당)');
}

/** 타일로 확정한 의미를 과거형 한국어 문장으로 조립 (예: "광부들은 새장을 열면 어둠을 담아 두었다.") */
export function renderMeaning(_m: Meaning): string {
  throw new Error('renderMeaning: 미구현 (문장사전 작업자 담당)');
}
