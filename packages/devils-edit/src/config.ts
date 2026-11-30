/** 《악마의 편집》 규칙 상수 (고정 계약). 플레이테스트 후 조정은 이 파일에서만 한다. */

export const GAME_ID = 'devils-edit' as const;
export const GAME_TITLE = '악마의 편집';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;

/** 공방: A·B 교대 12턴, 각 6턴 */
export const TURN_COUNT = 12;
/** 기본 턴 길이 15초 → 정확히 180초 */
export const TURN_MS = 15_000;
/** 접근성 모드 턴 길이 25초 (두 배역이 시작 전에 동의해야 함). 턴 수와 자원은 그대로. */
export const ACCESSIBLE_TURN_MS = 25_000;
/** 공방 시작 전 동기화 여유(카운트다운). 턴 0은 debate.startedAt에 열린다. */
export const DEBATE_LEAD_MS = 3_000;

/** 1인당 연타 토큰 */
export const BURST_TOKENS = 3;
/** 1인당 선서 질문 최대 횟수 */
export const MAX_QUESTIONS = 5;
/** 자유 줄 최대 길이(사용자 인식 글자, 공백·부호 포함) */
export const FREE_LINE_MAX = 15;
/** 고정 질문 최대 길이 */
export const QUESTION_MAX = 15;
/** 한 턴 최대 줄 수 (연타 사용 시) */
export const MAX_LINES_PER_TURN = 2;

/** 발췌(가위질) 창 길이: 연속 3줄 */
export const CUT_SIZE = 3;
/** 발췌 단계 30초 */
export const CUT_MS = 30_000;
/** 배심 단계 45초 */
export const JURY_MS = 45_000;
/** 미제출이 있을 때 각 단계 1회 추가 유예 30초 (재접속해도 재시작 안 함) */
export const GRACE_MS = 30_000;

/** 브리핑 최대 시간(두 배역이 모두 '준비'하면 즉시 시작) */
export const BRIEFING_MS = 90_000;
/** 첫 판(튜토리얼 포함) 브리핑 추가 시간 */
export const TUTORIAL_EXTRA_MS = 60_000;

/** 배역이 연속으로 이만큼 끊겨 있으면 '장기 이탈' → 그 판은 미완료(순위 제외) */
export const LONG_ABSENCE_MS = 60_000;

/** 기본 라운드(사건) 수, 허용 범위 */
export const DEFAULT_ROUNDS = 3;
export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 8;

/** 방 보관 기한: 마지막 활동 후 6시간 */
export const RETENTION_MS = 6 * 60 * 60 * 1000;

/** 선서 답 표기 */
export const ANSWER_YES = '응';
export const ANSWER_NO = '아니';
/** 침묵(자동 확정) 표기 */
export const SILENCE_TEXT = '…';

export interface RuleSet {
  turnCount: number;
  turnMs: number;
  burstTokens: number;
  maxQuestions: number;
  freeLineMax: number;
  cutSize: number;
  cutMs: number;
  juryMs: number;
  graceMs: number;
}

export function ruleSet(accessible: boolean): RuleSet {
  return {
    turnCount: TURN_COUNT,
    turnMs: accessible ? ACCESSIBLE_TURN_MS : TURN_MS,
    burstTokens: BURST_TOKENS,
    maxQuestions: MAX_QUESTIONS,
    freeLineMax: FREE_LINE_MAX,
    cutSize: CUT_SIZE,
    cutMs: CUT_MS,
    juryMs: JURY_MS,
    graceMs: GRACE_MS,
  };
}
