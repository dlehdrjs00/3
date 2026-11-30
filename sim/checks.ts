/**
 * E6 시뮬레이션 · 판 단위 검사 (소유: 시뮬레이션 작업자)
 *
 * 공개 단계에 도달한 판의 최종 상태를 엔진 밖에서 다시 계산해 확인한다. 위반 1건마다 문자열 하나.
 * 합격 조건(E6): 교착·미답·불법 창·연속 3줄 독점·초과 자원·seq 불연속·엔진 예외·거절된 봇 명령이 모두 0.
 * 추가 무결성: 선서 답 연결·턴 구조·점수·판 상태·배심원 추론 모형 건전성.
 */
import { BURST_TOKENS, MAX_QUESTIONS, TURN_COUNT } from '../packages/devils-edit/src/config';
import { caseOf, issueTruthOf, truthOf } from '../packages/devils-edit/src/engine/index';
import { answerFor, isValidWindow, scoreRound, speakerOf, validStarts } from '../packages/devils-edit/src/engine/rules';
import type { GameState, Role } from '../packages/devils-edit/src/types';
import { fifoLinks, type SeenLine } from './juror-model';

export const CHECKS = [
  'deadlock',
  'unanswered',
  'illegalWindow',
  'monopoly',
  'resourceOveruse',
  'seqGap',
  'engineException',
  'rejectedCommand',
  'answerLink',
  'turnStructure',
  'scoreMismatch',
  'statusMismatch',
  'idleTimer',
  'impureEngine',
  'jurorModelUnsound',
] as const;
export type CheckName = (typeof CHECKS)[number];

/** 합격 조건(브리프 E6)에 해당하는 검사 */
export const PASS_CHECKS: readonly CheckName[] = [
  'deadlock',
  'unanswered',
  'illegalWindow',
  'monopoly',
  'resourceOveruse',
  'seqGap',
  'engineException',
  'rejectedCommand',
];

export const CHECK_LABELS: Record<CheckName, string> = {
  deadlock: '교착 (최대 시각 안에 공개·종료 미도달)',
  unanswered: '종료 시 미답 (대기열이 비지 않음)',
  illegalWindow: '불법 창 (봉인 창이 isValidWindow 위반)',
  monopoly: '연속 3줄 한 화자 독점',
  resourceOveruse: '초과 자원 (토큰 <0·연타 >3·질문 >5)',
  seqGap: 'seq 불연속',
  engineException: '엔진 예외',
  rejectedCommand: '거절된 봇 명령',
  answerLink: '선서 답 연결·내용 오류 (FIFO 재계산과 불일치)',
  turnStructure: '턴 구조 오류 (12턴·발언자·턴당 1~2줄·자동 1줄)',
  scoreMismatch: '점수·합계 불일치 (scoreRound 재계산)',
  statusMismatch: '판 상태 불일치 (연습/미완료/정상 재판정)',
  idleTimer: '공개·종료 뒤 남은 타이머 (nextWakeAt ≠ null 또는 tick이 상태를 바꿈)',
  impureEngine: '엔진 순수성 위반 (tick·applyCommand가 입력 상태를 바꿈)',
  jurorModelUnsound: '배심원 추론 모형 자기 점검 (확정 연결 ≠ 실제 연결, 가능 세계 0)',
};

export type Violations = Partial<Record<CheckName, string[]>>;

function push(v: Violations, k: CheckName, msg: string): void {
  (v[k] ??= []).push(msg);
}

const ROLES: readonly Role[] = ['A', 'B'];

export interface CheckOptions {
  /** 구동기가 계산한 "장기 이탈이어야 하는가" (배역이 판 진행 중 연속 60초 이상 끊김) */
  absenceExpected?: boolean;
}

/** 공개 단계 상태(측정 판)를 검사한다. roundStartTotals: 측정 판 시작 전 합계(측정 판 반영분만 비교) */
export function checkRevealState(s: GameState, roundStartTotals: Record<string, number>, opts: CheckOptions = {}): Violations {
  const v: Violations = {};
  const r = s.round;
  if (!r || r.stage !== 'reveal') {
    push(v, 'deadlock', `공개 단계가 아님: ${r?.stage ?? 'round 없음'}`);
    return v;
  }
  const d = r.debate;
  if (!d) {
    push(v, 'turnStructure', '공방 상태 없음');
    return v;
  }
  const card = caseOf(s);
  const truth = truthOf(s);
  const lines = d.lines;
  const fs = d.firstSpeaker;

  // seq 연속
  lines.forEach((l, i) => {
    if (l.seq !== i + 1) push(v, 'seqGap', `${i + 1}번째 줄 seq=${l.seq}`);
  });

  // 연속 3줄 독점
  for (let i = 2; i < lines.length; i++) {
    if (lines[i]!.speaker === lines[i - 1]!.speaker && lines[i]!.speaker === lines[i - 2]!.speaker) {
      push(v, 'monopoly', `seq ${i - 1}~${i + 1} 모두 ${lines[i]!.speaker}`);
    }
  }

  // 턴 구조
  if (d.turnIndex !== TURN_COUNT) push(v, 'turnStructure', `공방 종료 후 turnIndex=${d.turnIndex}`);
  if (d.turns.length !== TURN_COUNT) push(v, 'turnStructure', `턴 기록 ${d.turns.length}개`);
  const bursts: Record<Role, number> = { A: 0, B: 0 };
  let next = 1;
  d.turns.forEach((tr, t) => {
    if (tr.turn !== t) push(v, 'turnStructure', `턴 기록 ${t}의 turn=${tr.turn}`);
    if (tr.speaker !== speakerOf(t, fs)) push(v, 'turnStructure', `턴 ${t} 발언자 ${tr.speaker}`);
    if (tr.seqs.length < 1 || tr.seqs.length > 2) push(v, 'turnStructure', `턴 ${t} 줄 수 ${tr.seqs.length}`);
    if (tr.auto && tr.seqs.length !== 1) push(v, 'turnStructure', `턴 ${t} 자동 확정 ${tr.seqs.length}줄`);
    if (tr.burst !== (tr.seqs.length === 2)) push(v, 'turnStructure', `턴 ${t} burst 표시 오류`);
    tr.seqs.forEach((sq) => {
      if (sq !== next) push(v, 'turnStructure', `턴 ${t} seq ${sq} (기대 ${next})`);
      next++;
      const l = lines[sq - 1];
      if (!l || l.turn !== t || l.speaker !== tr.speaker || l.auto !== tr.auto) push(v, 'turnStructure', `턴 ${t} 줄 ${sq} 기록 불일치`);
    });
    if (tr.burst) bursts[tr.speaker]++;
  });
  if (next - 1 !== lines.length) push(v, 'turnStructure', `턴 기록 줄 ${next - 1} ≠ 원문 ${lines.length}`);

  // 자원
  for (const role of ROLES) {
    const tok = d.tokens[role];
    if (tok < 0 || tok > BURST_TOKENS) push(v, 'resourceOveruse', `${role} 토큰 ${tok}`);
    if (bursts[role] > BURST_TOKENS) push(v, 'resourceOveruse', `${role} 연타 ${bursts[role]}회`);
    if (BURST_TOKENS - bursts[role] !== tok) push(v, 'resourceOveruse', `${role} 토큰 ${tok} ≠ 3 − 연타 ${bursts[role]}`);
    const qn = lines.filter((l) => l.kind === 'question' && l.speaker === role).length;
    if (qn > MAX_QUESTIONS || d.questionsAsked[role] > MAX_QUESTIONS) push(v, 'resourceOveruse', `${role} 질문 ${qn}/${d.questionsAsked[role]}`);
    if (qn !== d.questionsAsked[role]) push(v, 'resourceOveruse', `${role} 질문 수 기록 ${d.questionsAsked[role]} ≠ 질문 줄 ${qn}`);
    const manual = lines.filter((l) => l.speaker === role && !l.auto).length;
    if (manual !== d.manualLines[role]) push(v, 'turnStructure', `${role} 수동 줄 기록 ${d.manualLines[role]} ≠ ${manual}`);
  }

  // 선서 답: FIFO 재계산과 사실표대로의 내용
  const q: Record<Role, { seq: number; questionId: string }[]> = { A: [], B: [] };
  for (const l of lines) {
    if (l.kind === 'question') {
      const def = card.questions.find((x) => x.id === l.questionId);
      if (!def || def.askedBy !== l.speaker || def.text !== l.text || !l.sworn) push(v, 'answerLink', `질문 줄 ${l.seq} 내용 오류`);
      q[l.speaker === 'A' ? 'B' : 'A'].push({ seq: l.seq, questionId: l.questionId ?? '' });
    } else if (l.kind === 'answer') {
      const it = q[l.speaker].shift();
      if (!it) push(v, 'answerLink', `답 줄 ${l.seq}: 대기열 빔`);
      else {
        if (l.answersSeq !== it.seq) push(v, 'answerLink', `답 줄 ${l.seq} → ${l.answersSeq} (FIFO는 ${it.seq})`);
        if (l.text !== answerFor(card, truth, it.questionId)) push(v, 'answerLink', `답 줄 ${l.seq} 내용 ${l.text}`);
      }
      if (!l.sworn) push(v, 'answerLink', `답 줄 ${l.seq} 선서 표시 없음`);
    } else if (l.sworn) {
      push(v, 'answerLink', `${l.kind} 줄 ${l.seq}에 선서 표시`);
    }
  }
  // 종료 시 미답
  for (const role of ROLES) {
    if (d.queues[role].length > 0) push(v, 'unanswered', `${role} 대기열 ${d.queues[role].length}개 남음`);
    if (q[role].length > 0) push(v, 'unanswered', `${role} 재계산 대기열 ${q[role].length}개 남음`);
  }

  // 불법 창
  const c = r.cut;
  for (const role of ROLES) {
    const st = c?.sealed[role] ?? null;
    if (st !== null && !isValidWindow(lines, st)) push(v, 'illegalWindow', `${role} 창 ${st}`);
  }
  for (const st of validStarts(lines)) {
    const sp = new Set(lines.slice(st - 1, st + 2).map((l) => l.speaker));
    if (sp.size !== 2) push(v, 'illegalWindow', `합법 창 목록의 ${st}에 한 화자만`);
  }

  // 점수·합계
  const ballots = r.jury?.ballots ?? {};
  const bothSealed = !!c && c.sealed.A !== null && c.sealed.B !== null;
  const expectScore = bothSealed && Object.keys(ballots).length > 0 ? scoreRound(ballots, issueTruthOf(s)) : null;
  if (JSON.stringify(expectScore) !== JSON.stringify(r.reveal?.score ?? null)) push(v, 'scoreMismatch', '공개 점수 ≠ scoreRound 재계산');

  // 판 상태 재판정
  // 우선순위: 창 미봉인·유효표 0 > 장기 이탈 > 수동 줄 0(연습) (SPEC 6·7, 엔진 enterReveal)
  const noManual = d.manualLines.A === 0 || d.manualLines.B === 0;
  const absence = opts.absenceExpected === true;
  const expectReason = !bothSealed ? 'cut-missing' : Object.keys(ballots).length === 0 ? 'no-ballots' : absence ? 'absence' : null;
  const expectStatus = expectReason ? 'incomplete' : noManual ? 'practice' : 'ranked';
  const expectUnranked = absence ? 'absence' : noManual ? 'no-manual-line' : null;
  if (r.status !== expectStatus) push(v, 'statusMismatch', `상태 ${r.status} (기대 ${expectStatus})`);
  if ((r.incompleteReason ?? null) !== expectReason) push(v, 'statusMismatch', `미완료 사유 ${r.incompleteReason} (기대 ${expectReason})`);
  if ((r.unrankedReason ?? null) !== expectUnranked) push(v, 'statusMismatch', `순위 제외 사유 ${r.unrankedReason} (기대 ${expectUnranked})`);

  // 합계: ranked일 때만 이번 판 점수가 더해진다
  const delta: Record<string, number> = {};
  for (const seat of new Set([...Object.keys(s.totals), ...Object.keys(roundStartTotals)])) {
    const dlt = (s.totals[seat] ?? 0) - (roundStartTotals[seat] ?? 0);
    if (Math.abs(dlt) > 1e-9) delta[seat] = dlt;
  }
  const expectDelta: Record<string, number> = {};
  if (r.status === 'ranked' && expectScore) {
    const add = (seat: string, x: number) => {
      if (x !== 0) expectDelta[seat] = (expectDelta[seat] ?? 0) + x;
    };
    add(r.roles.A, expectScore.roles.A);
    add(r.roles.B, expectScore.roles.B);
    for (const [seat, x] of Object.entries(expectScore.jurors)) add(seat, x);
  }
  const norm = (o: Record<string, number>) => JSON.stringify(Object.keys(o).sort().map((k) => [k, Math.round(o[k]! * 1e9) / 1e9]));
  if (norm(delta) !== norm(expectDelta)) push(v, 'scoreMismatch', `합계 변화 ${norm(delta)} ≠ 기대 ${norm(expectDelta)}`);

  // 배심원 추론 모형 건전성: 모든 합법 단일 창과 봉인된 두 장의 합집합에서, 확정 연결은 실제 연결과 같아야 한다
  const bySeq = new Map(lines.map((l) => [l.seq, l]));
  const asSeen = (st: number): SeenLine[] =>
    lines.slice(st - 1, st + 2).map((l) => ({ seq: l.seq, speaker: l.speaker, kind: l.kind, text: l.text }));
  const probes: SeenLine[][] = validStarts(lines).map(asSeen);
  if (bothSealed) probes.push([...asSeen(c!.sealed.A!), ...asSeen(c!.sealed.B!)]);
  for (const seenLines of probes) {
    const res = fifoLinks(seenLines, fs);
    const label = `[${[...new Set(seenLines.map((l) => l.seq))].join(',')}]`;
    if (res.worlds === 0) push(v, 'jurorModelUnsound', `${label} 가능 세계 0`);
    for (const [a, link] of res.links) {
      const real = bySeq.get(a)?.answersSeq;
      const visible = new Set(seenLines.map((l) => l.seq));
      if (typeof link === 'number' && link !== real) push(v, 'jurorModelUnsound', `${label} 답 ${a} → ${link} (실제 ${real})`);
      if (link === 'hidden' && real !== undefined && visible.has(real)) push(v, 'jurorModelUnsound', `${label} 답 ${a} 숨김 판정 (실제 ${real} 보임)`);
    }
  }
  return v;
}
