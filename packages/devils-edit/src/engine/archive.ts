/**
 * 끝난 판 보관 (엔진 내부, 서버 전용 — 관찰자 기록 도구 tools/playtest-report.ts용)
 *
 * 문제: 다음 사건(nextRound)으로 넘어가면 직전 판의 RoundState(원문·봉인·배심표·사과표)가 사라지고
 * history 요약만 남는다. 3판을 마친 뒤 사실 기록을 보려면 끝난 판 전체가 서버 상태에 남아 있어야 한다.
 *
 * 설계(명시)
 *  - 판이 공개 단계에 들어가는 순간(공통 진입 함수 enterReveal의 마지막) 그 판의 RoundState 깊은 복사본을
 *    s.archive 끝에 추가한다. 정상 종료·연습·미완료(기권·장기 이탈·창 미봉인·유효표 0) 모든 경로가 여기로 온다.
 *  - 공개 후 사과표 변경(reviseApology)이 성공하면 같은 판의 보관본을 "현재 판 전체의 깊은 복사본"으로 다시 쓴다
 *    (upsert). 공개 단계에서 판 상태를 바꾸는 명령은 reviseApology뿐이므로 보관본은 항상 그 판의 최종본과 같다.
 *    nextRound 시점에 교체하는 방식은 마지막 판('ended'에서도 사과표 변경 가능)과 재경기 직전 변경을 놓치므로 쓰지 않는다.
 *  - 같은 판의 식별: (match, round.index). 재경기(rematch)는 보관을 지우지 않는다 — match 번호로 구분.
 *  - 상한 ARCHIVE_MAX판: 넘으면 가장 오래된 판부터 버린다(상태 JSON이 무한히 커지지 않게).
 *  - 흐름·판정·뷰는 s.archive를 읽지 않는다. 뷰는 화이트리스트 투영이라 이 필드가 클라이언트로 나가지 않는다.
 *  - 호출자는 이미 structuredClone한 상태 s를 넘긴다(공개 API 순수성은 engine/index.ts가 보장).
 */
import type { ArchivedRound, GameState } from '../types';

/** 보관 최대 판 수 (MAX_ROUNDS 8 × 재경기 4회 분량) */
export const ARCHIVE_MAX = 32;

/**
 * 현재 판(s.round)을 보관에 넣거나(처음) 같은 판의 보관본을 최신 상태로 바꾼다(사과표 변경 후).
 * closedAt은 처음 넣을 때의 시각을 유지한다.
 */
export function archiveCurrentRound(s: GameState, at: number): void {
  const r = s.round;
  if (!r) return;
  const list: ArchivedRound[] = Array.isArray(s.archive) ? s.archive : [];
  const copy = structuredClone(r);
  const i = list.findIndex((e) => e.match === s.match && e.round.index === r.index);
  if (i >= 0) {
    list[i] = { match: s.match, round: copy, closedAt: list[i]!.closedAt };
  } else {
    list.push({ match: s.match, round: copy, closedAt: at });
    while (list.length > ARCHIVE_MAX) list.shift();
  }
  s.archive = list;
}
