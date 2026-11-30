/**
 * 외부 내보내기 (SPEC 9절, 소유: 뷰 작업자, 서버 전용)
 *
 *  - 원문 공개 전: 사건 제목·공개 상황·쟁점·배역 이름·규칙 요약 + (두 창이 모두 봉인되었으면) 두 장의 허용 필드만.
 *    요청자가 배역이어도 같다. 선택자 정보(누가 어느 장을 골랐는지)는 넣지 않는다.
 *  - 공개 후: full에 전체 원문(연결키 포함)·두 쟁점 진위·창·점수 추가.
 *  - 판이 없거나(로비) 방에 없는 좌석이면 빈 내용의 안전한 값.
 */
import {
  ACCESSIBLE_TURN_MS,
  BURST_TOKENS,
  CUT_MS,
  CUT_SIZE,
  FREE_LINE_MAX,
  GAME_TITLE,
  GRACE_MS,
  JURY_MS,
  MAX_QUESTIONS,
  TURN_COUNT,
  TURN_MS,
} from '../config';
import type { ExportData, GameState, SeatId } from '../types';
import { caseOfRound, copyScore, cutLine, issueTruth, orderedCards, revealLine, truthOfRound } from './project';

const sec = (ms: number) => Math.round(ms / 1000);

/** 한국어 규칙 요약 (공개 정보만) */
export function rulesSummary(): string[] {
  return [
    `두 배역 A·B가 교대로 ${TURN_COUNT}턴(각 ${TURN_COUNT / 2}턴), 턴당 ${sec(TURN_MS)}초 동안 같은 대화를 쓴다. 접근성 모드는 턴당 ${sec(ACCESSIBLE_TURN_MS)}초.`,
    `한 턴에 한 줄. 연타 토큰(1인 ${BURST_TOKENS}개)을 하나 쓰면 그 턴에 두 줄을 낸다. 모든 줄은 확정 후 바꿀 수 없다.`,
    `선서 질문은 카드에서 골라 상대에게 묻는다(1인 최대 ${MAX_QUESTIONS}회).`,
    '선서 답 ‘응/아니’는 그 사람이 받은 가장 오래된 미응답 질문에 대한 답이며, 서버가 사실대로 쓴다.',
    '밀린 질문이 있으면 자기 턴 첫 줄은 반드시 그 답이다. 상대가 남은 턴 안에 답할 수 없는 질문은 낼 수 없다.',
    `자유 줄은 공백·부호 포함 ${FREE_LINE_MAX}자까지이며 선서 표시가 없다. 변명·도발·거짓말도 할 수 있다.`,
    `각 배역은 두 사람의 말이 모두 들어간 연속 ${CUT_SIZE}줄을 한 장씩 잘라 봉인한다(${sec(CUT_MS)}초). 글자 수정·순서 변경·해설은 불가.`,
    `배심원은 두 장만 보고 두 쟁점에 참/거짓/판단 보류를, 그리고 누가 사과해야 할지를 비밀 투표한다(${sec(JURY_MS)}초).`,
    `미제출이 있으면 발췌·배심 단계마다 한 번만 ${sec(GRACE_MS)}초 더 준다.`,
    '배역 A는 표마다 ‘A 쟁점 거짓’이면 1점, ‘B 쟁점 참’이면 1점(B는 반대). 판 점수는 유효표 평균(0~2점).',
    '배심원은 사실과 맞힌 쟁점마다 1점(오답·보류 0점). 사과표는 점수에 쓰지 않는다.',
  ];
}

function emptyExport(): ExportData {
  return {
    game: GAME_TITLE,
    caseTitle: '',
    situation: '',
    issues: { A: '', B: '' },
    characters: { A: '', B: '' },
    rules: rulesSummary(),
    cuts: [],
  };
}

export function buildExport(state: GameState, seatId: SeatId): ExportData {
  const me = state.players.find((p) => p.seatId === seatId);
  const round = state.round;
  if (!me || !round || state.phase === 'lobby') return emptyExport();

  const card = caseOfRound(round);
  const data: ExportData = {
    game: GAME_TITLE,
    caseTitle: card.title,
    situation: card.situation,
    issues: { A: card.issues.A.text, B: card.issues.B.text },
    characters: { A: card.characters.A, B: card.characters.B },
    rules: rulesSummary(),
    cuts: [],
  };

  // 두 장: 두 창이 모두 봉인되었을 때만, 허용 필드만, 라벨 ㉠/㉡ (선택자 정보 없음)
  const cards = orderedCards(round);
  if (cards) {
    data.cuts = [
      { label: '㉠', lines: cards.left.map(cutLine) },
      { label: '㉡', lines: cards.right.map(cutLine) },
    ];
  }

  // 원문 공개 이후에만 full
  if (round.stage === 'reveal') {
    const truth = truthOfRound(card, round);
    data.full = {
      lines: (round.debate?.lines ?? []).map(revealLine),
      truth: issueTruth(card, truth),
      cuts: {
        A: typeof round.cut?.sealed.A === 'number' ? round.cut.sealed.A : null,
        B: typeof round.cut?.sealed.B === 'number' ? round.cut.sealed.B : null,
      },
      score: copyScore(round.reveal?.score),
    };
  }
  return data;
}
