/** 화면 문구·표기 도우미 (순수 함수) */
import { GAME_TITLE } from '@de/devils-edit/client-safe';
import type {
  Apology,
  ExportData,
  GameView,
  IncompleteReason,
  LineKind,
  MyRole,
  Role,
  RoundStage,
  RoundStatus,
  Verdict,
} from '@de/devils-edit/client-safe';

export const ROLE_SHAPE: Record<Role, string> = { A: '\u{25B2}', B: '\u{25CF}' };

/** 'A ▲' / 'B ●' */
export function roleBadgeText(r: Role): string {
  return `${r} ${ROLE_SHAPE[r]}`;
}

export const STAGE_LABEL: Record<RoundStage, string> = {
  briefing: '브리핑',
  debate: '공방',
  cut: '발췌 잠금',
  jury: '비밀 배심',
  reveal: '원문 공개',
};

export function phaseLabel(v: GameView | null): string {
  if (!v) return '대기';
  if (v.phase === 'lobby') return '로비';
  if (v.phase === 'ended') return '종료';
  return v.round ? STAGE_LABEL[v.round.stage] : '진행 중';
}

export function myRoleLabel(v: GameView | null): string {
  const r = v?.round;
  if (!v || v.phase !== 'round' || !r) return '참가자';
  if (r.myRole === 'juror') return '배심원';
  return `${roleBadgeText(r.myRole)} ${r.characters[r.myRole]}`;
}

export const VERDICT_LABEL: Record<Verdict, string> = { true: '참', false: '거짓', hold: '판단 보류' };

export function apologyLabel(a: Apology, characters?: { A: string; B: string }): string {
  if (a === 'both') return '둘 다';
  if (a === 'hold') return '보류';
  return characters ? `${a} ${ROLE_SHAPE[a]} ${characters[a]}` : `${a} ${ROLE_SHAPE[a]}`;
}

export function truthMark(v: boolean): string {
  return v ? '참 \u{2714}' : '거짓 \u{2718}';
}

export const REASON_LABEL: Record<IncompleteReason | 'no-manual-line', string> = {
  forfeit: '배역이 기권해서 미완료로 닫혔어요.',
  absence: '배역이 오래 자리를 비워서 미완료로 닫혔어요.',
  'cut-missing': '캡처가 봉인되지 않아서 미완료로 닫혔어요.',
  'no-ballots': '유효한 배심표가 하나도 없어서 미완료로 닫혔어요.',
  'no-manual-line': '어느 배역이 직접 쓴 줄이 하나도 없어서 연습 판으로 처리했어요.',
};

export const STATUS_LABEL: Record<RoundStatus, string> = {
  live: '진행 중',
  ranked: '순위 반영',
  practice: '연습 판',
  incomplete: '미완료',
};

export function rankedText(status: Exclude<RoundStatus, 'live'>, ranked: boolean, reason: IncompleteReason | 'no-manual-line' | null): string {
  if (ranked) return '이 판 점수는 순위에 반영돼요.';
  const why = reason ? REASON_LABEL[reason] : status === 'practice' ? REASON_LABEL['no-manual-line'] : '미완료 판이에요.';
  return `순위에서 제외 — ${why}`;
}

export const KIND_LABEL: Record<LineKind, string> = {
  question: '선서 질문',
  answer: '선서 답',
  free: '자유 줄',
  silence: '침묵',
};

/** 점수 표기: 정수면 그대로, 아니면 소수 둘째 자리 */
export function fmtScore(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
}

/** 남은 시간 표기: 75초 → 1:15, 9초 → 9초 */
export function fmtRemaining(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function nicknameOf(v: GameView, seatId: string | null | undefined): string {
  if (!seatId) return '?';
  return v.players.find((p) => p.seatId === seatId)?.nickname ?? '(나간 사람)';
}

export function isMe(v: GameView, seatId: string): boolean {
  return v.you.seatId === seatId;
}

export function canHostAct(v: GameView): boolean {
  return v.you.isHost || v.hostActionsOpen;
}

export function roleOfSeat(v: GameView, seatId: string): MyRole | null {
  const r = v.round;
  if (!r) return null;
  if (r.roles.A === seatId) return 'A';
  if (r.roles.B === seatId) return 'B';
  if (r.jurors.includes(seatId)) return 'juror';
  return null;
}

/** 내보내기 데이터를 사람이 읽는 텍스트로 (서버가 준 허용 필드만 그대로 옮긴다) */
export function formatExport(d: ExportData): string {
  const out: string[] = [];
  const ch = d.characters;
  const sp = (r: Role) => `${ch[r]}(${roleBadgeText(r)})`;
  out.push(`《${d.game || GAME_TITLE}》 — ${d.caseTitle}`);
  out.push('');
  out.push(`[공개 상황] ${d.situation}`);
  out.push(`[쟁점 A] ${sp('A')}: ${d.issues.A}`);
  out.push(`[쟁점 B] ${sp('B')}: ${d.issues.B}`);
  if (d.rules?.length) {
    out.push('');
    out.push('[규칙]');
    for (const r of d.rules) out.push(`- ${r}`);
  }
  if (d.cuts?.length) {
    out.push('');
    out.push('[두 장]');
    for (const c of d.cuts) {
      out.push(`${c.label}`);
      for (const l of c.lines) out.push(`  ${l.seq}. ${sp(l.speaker)}${l.sworn ? ' \u{2696}선서' : ''}: ${l.text}`);
    }
  }
  if (d.full) {
    out.push('');
    out.push('[전체 원문]');
    for (const l of d.full.lines) {
      const link = typeof l.answersSeq === 'number' ? ` (\u{21B3} ${l.answersSeq}번 질문에 대한 답)` : '';
      out.push(`  ${l.seq}. ${sp(l.speaker)}${l.sworn ? ' \u{2696}선서' : ''}${l.auto ? ' [자동]' : ''}: ${l.text}${link}`);
    }
    out.push(`[진위] 쟁점 A ${truthMark(d.full.truth.A)} / 쟁점 B ${truthMark(d.full.truth.B)}`);
    const cA = d.full.cuts.A;
    const cB = d.full.cuts.B;
    out.push(`[캡처] A: ${cA == null ? '없음' : `${cA}\u{2013}${cA + 2}`} / B: ${cB == null ? '없음' : `${cB}\u{2013}${cB + 2}`}`);
    if (d.full.score) out.push(`[판 점수] A ${fmtScore(d.full.score.roles.A)} · B ${fmtScore(d.full.score.roles.B)} (유효표 ${d.full.score.validBallots})`);
  } else {
    out.push('');
    out.push('(원문 공개 전이라 공개 상황·쟁점·규칙·두 장만 담았어요.)');
  }
  return out.join('\n');
}

/** 끝의 문장부호·따옴표·괄호·공백은 건너뛰고 마지막 글자를 본다 ('했어?' → '어') */
function lastLetter(word: string): string {
  const chars = [...word.trim()];
  for (let i = chars.length - 1; i >= 0; i--) {
    const ch = chars[i]!;
    if (!/[\s.,!?…~'"‘’“”()（）[\]「」『』·\-]/u.test(ch)) return ch;
  }
  return '';
}

/** 받침에 따라 조사만 고르기: particle('지수', '이', '가') → '가'. 한글이 아니면 '이(가)' */
export function particle(word: string, withFinal: string, withoutFinal: string): string {
  const code = lastLetter(word).charCodeAt(0) - 0xac00;
  if (!(code >= 0 && code <= 11171)) return `${withFinal}(${withoutFinal})`;
  return code % 28 === 0 ? withoutFinal : withFinal;
}

/** 받침에 따라 조사 고르기: josa('지수', '이', '가') → '지수가' */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  return `${word}${particle(word, withFinal, withoutFinal)}`;
}
