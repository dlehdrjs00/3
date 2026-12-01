/**
 * 공방 작성기 사전 검증 (순수 함수).
 * 서버의 evaluateBundle 규칙을 ComposerConstraints(서버가 계산해 준 제약) 위에서 그대로 따라간다.
 * 최종 판정은 언제나 서버가 한다 — 여기서는 "보낼 수 없는 것을 미리 막고 이유를 보여 주는" 역할만.
 */
import { ERROR_MESSAGES, FREE_LINE_MAX, MAX_QUESTIONS, TEXT_ERROR_MESSAGES, checkFreeLine, graphemeLength } from '@de/devils-edit/client-safe';
import type { ComposerConstraints, LineInput, QuestionCardView } from '@de/devils-edit/client-safe';

export type LineMode = 'answer' | 'question' | 'free';

export interface LineDraft {
  mode: LineMode;
  questionId: string | null;
  text: string;
}

export interface Draft {
  burst: boolean;
  lines: [LineDraft, LineDraft];
}

export interface QueueEntry {
  seq: number;
  questionId: string;
  text: string;
  answer: string;
}

export interface ComposerContext {
  c: ComposerConstraints;
  myQuestions: QuestionCardView[];
  myQueue: QueueEntry[];
}

export interface ModeOption {
  mode: LineMode;
  enabled: boolean;
  /** 비활성 이유 (ERROR_MESSAGES 재사용) */
  reason: string | null;
}

export interface LineEval {
  index: 0 | 1;
  /** 실제로 쓰일 종류 (제약으로 고정되었거나, 고른 종류가 불가하면 대체) */
  mode: LineMode;
  /** 제약 때문에 종류가 하나로 고정됨 */
  forced: boolean;
  /** 고정된 이유 */
  forcedReason: string | null;
  options: ModeOption[];
  /** 내용 오류 (보여 줄 문구). 빈 자유 줄은 soft. */
  error: string | null;
  /** 오류가 "아직 안 씀" 수준이면 true (붉은 경고 대신 안내) */
  soft: boolean;
  /**
   * 오류 문구(서버와 같음)에 덧붙이는 화면 안내. 판정은 바꾸지 않는다.
   * 예: 보이는 글자는 15자 이내인데 앞뒤 공백 때문에 16자 이상 → "끝 공백을 지우면 보낼 수 있어요"
   * (모바일 키보드의 추천어 선택·마침표 두 번이 끝 공백을 자동으로 붙이는 경우 대비)
   */
  hint: string | null;
  /** 자유 줄 글자 수 (서버와 같은 checkFreeLine 기준: NFC, 앞뒤 공백·부호 포함) */
  length: number;
  max: number;
  /** 선서 답 미리보기 */
  answerPreview: QueueEntry | null;
  /** 이 줄에서 고를 수 있는 질문인지 */
  questionEnabled: boolean;
  input: LineInput | null;
}

export interface DraftEval {
  burst: boolean;
  burstEnabled: boolean;
  burstReason: string | null;
  lines: LineEval[];
  ok: boolean;
  /** 제출 불가 이유 (첫 문제) */
  blockReason: string | null;
  inputs: LineInput[] | null;
  questionsUsed: number;
  answersUsed: number;
}

export const EMPTY_LINE: LineDraft = { mode: 'free', questionId: null, text: '' };

export function emptyDraft(): Draft {
  return { burst: false, lines: [{ ...EMPTY_LINE }, { ...EMPTY_LINE }] };
}

const MODE_ORDER: LineMode[] = ['answer', 'question', 'free'];

function questionBlockReason(c: ComposerConstraints, used: number): string {
  if (c.questionsLeft - used <= 0) return ERROR_MESSAGES['question-budget'];
  return ERROR_MESSAGES['queue-capacity'];
}

/** 이번 턴 질문 상한: 서버가 준 maxNewQuestions(예산·대기열 용량·슬롯 반영)와 남은 예산 중 작은 값 */
export function questionCap(c: ComposerConstraints): number {
  return Math.max(0, Math.min(c.maxNewQuestions, c.questionsLeft, MAX_QUESTIONS));
}

function lineOptions(index: 0 | 1, c: ComposerConstraints, answersBefore: number, questionsBefore: number): {
  options: ModeOption[];
  forced: LineMode | null;
  forcedReason: string | null;
} {
  const cap = questionCap(c);
  const answerLeft = c.myQueueLength - answersBefore;
  if (index === 0 && c.mustAnswerFirst) {
    const r = ERROR_MESSAGES['must-answer-first'];
    return {
      options: [
        { mode: 'answer', enabled: true, reason: null },
        { mode: 'question', enabled: false, reason: r },
        { mode: 'free', enabled: false, reason: r },
      ],
      forced: 'answer',
      forcedReason: r,
    };
  }
  if (index === 0 && c.mustAskQuestion) {
    const r = ERROR_MESSAGES['must-ask-question'];
    const qOk = cap - questionsBefore >= 1;
    return {
      options: [
        { mode: 'answer', enabled: false, reason: r },
        { mode: 'question', enabled: qOk, reason: qOk ? null : questionBlockReason(c, questionsBefore) },
        { mode: 'free', enabled: false, reason: r },
      ],
      forced: 'question',
      forcedReason: r,
    };
  }
  const answerOk = answerLeft >= 1;
  const qOk = cap - questionsBefore >= 1;
  return {
    options: [
      { mode: 'answer', enabled: answerOk, reason: answerOk ? null : ERROR_MESSAGES['no-pending-question'] },
      { mode: 'question', enabled: qOk, reason: qOk ? null : questionBlockReason(c, questionsBefore) },
      { mode: 'free', enabled: true, reason: null },
    ],
    forced: null,
    forcedReason: null,
  };
}

function pickMode(draftMode: LineMode, options: ModeOption[], forced: LineMode | null): LineMode {
  if (forced) return forced;
  const chosen = options.find((o) => o.mode === draftMode);
  if (chosen?.enabled) return draftMode;
  return (options.find((o) => o.mode === 'free' && o.enabled) ?? options.find((o) => o.enabled))?.mode ?? 'free';
}

/** 작성 중인 묶음을 검증한다 (줄 순서대로 임시 상태를 진행하며). */
export function evaluateDraft(draft: Draft, ctx: ComposerContext): DraftEval {
  const { c } = ctx;
  const burstEnabled = c.canBurst && c.tokensLeft >= 1;
  const burst = draft.burst && burstEnabled;
  const count = burst ? 2 : 1;
  const lines: LineEval[] = [];
  let answersUsed = 0;
  let questionsUsed = 0;

  for (let i = 0; i < count; i++) {
    const index = i as 0 | 1;
    const d = draft.lines[index];
    const { options, forced, forcedReason } = lineOptions(index, c, answersUsed, questionsUsed);
    const mode = pickMode(d.mode, options, forced);
    const ev: LineEval = {
      index,
      mode,
      forced: forced !== null,
      forcedReason,
      options,
      error: null,
      soft: false,
      hint: null,
      length: 0,
      max: FREE_LINE_MAX,
      answerPreview: null,
      questionEnabled: options.find((o) => o.mode === 'question')?.enabled ?? false,
      input: null,
    };

    if (mode === 'answer') {
      const entry = ctx.myQueue[answersUsed] ?? null;
      ev.answerPreview = entry;
      if (c.myQueueLength - answersUsed < 1) {
        ev.error = ERROR_MESSAGES['no-pending-question'];
      } else {
        ev.input = { kind: 'answer' };
      }
      answersUsed++;
    } else if (mode === 'question') {
      const card = d.questionId ? ctx.myQuestions.find((q) => q.id === d.questionId) : undefined;
      if (!ev.questionEnabled) {
        ev.error = options.find((o) => o.mode === 'question')?.reason ?? ERROR_MESSAGES['queue-capacity'];
      } else if (!card) {
        ev.error = d.questionId ? ERROR_MESSAGES['not-your-question'] : '질문 카드를 하나 고르세요.';
        ev.soft = !d.questionId;
      } else {
        ev.input = { kind: 'question', questionId: card.id };
      }
      questionsUsed++;
    } else {
      const chk = checkFreeLine(d.text);
      ev.length = chk.length;
      if (!chk.ok) {
        ev.error = TEXT_ERROR_MESSAGES[chk.error];
        ev.soft = chk.error === 'empty';
        if (chk.error === 'too-long') ev.hint = edgeSpaceHint(chk.text);
      } else {
        ev.input = { kind: 'free', text: chk.text };
      }
    }
    lines.push(ev);
  }

  let blockReason: string | null = null;
  for (const l of lines) {
    if (!l.input) {
      blockReason = `줄 ${l.index + 1}: ${l.error ?? '내용을 확인하세요.'}`;
      break;
    }
  }
  if (!blockReason && questionsUsed > questionCap(c)) blockReason = ERROR_MESSAGES['queue-capacity'];
  const ok = blockReason === null;
  return {
    burst,
    burstEnabled,
    burstReason: burstEnabled ? null : ERROR_MESSAGES['no-token'],
    lines,
    ok,
    blockReason,
    inputs: ok ? lines.map((l) => l.input!) : null,
    questionsUsed,
    answersUsed,
  };
}

export interface SubmitGate {
  enabled: boolean;
  /** 버튼 글자 */
  label: string;
  /** 비활성 이유 (보조 문구) */
  reason: string | null;
  /** 제출 완료로 잠긴 상태 */
  locked: boolean;
}

/** 제출 버튼 상태 — 초안은 언제든 쓸 수 있지만 제출은 내 턴에만 */
export function submitGate(
  ev: DraftEval,
  c: ComposerConstraints,
  t: { now: number; startedAt: number; turnDeadline: number; sending: boolean },
): SubmitGate {
  const secs = (ms: number) => Math.max(0, Math.ceil(ms / 1000));
  if (t.now < t.startedAt) {
    return { enabled: false, label: '내 턴에 제출', reason: `공방이 ${secs(t.startedAt - t.now)}초 후 시작돼요.`, locked: false };
  }
  if (!c.isMyTurn) {
    return { enabled: false, label: '내 턴에 제출', reason: `상대 턴이에요. 초안은 미리 써 둘 수 있어요 (내 턴까지 ${secs(t.turnDeadline - t.now)}초).`, locked: false };
  }
  if (c.submitted) {
    return { enabled: false, label: '제출 완료', reason: `이번 턴 제출 완료 — 다음 턴은 ${secs(t.turnDeadline - t.now)}초 후`, locked: true };
  }
  if (t.now >= t.turnDeadline) {
    return { enabled: false, label: '마감됨', reason: ERROR_MESSAGES['turn-closed'], locked: false };
  }
  if (t.sending) return { enabled: false, label: '보내는 중…', reason: null, locked: false };
  if (!ev.ok) return { enabled: false, label: ev.burst ? '연타 제출 (2줄)' : '제출 (1줄)', reason: ev.blockReason, locked: false };
  return { enabled: true, label: ev.burst ? '연타 제출 (2줄 · 토큰 1개)' : '제출 (1줄)', reason: null, locked: false };
}

/** 작성기의 줄 종류 이름 — 게임 용어(선서 답 / 선서 질문 / 자유 줄)와 같게 */
export const MODE_LABEL: Record<LineMode, string> = {
  answer: '선서 답',
  question: '선서 질문',
  free: '자유 줄',
};

export { MODE_ORDER };

/**
 * 앞뒤 공백 때문에만 15자를 넘었을 때의 안내 (판정은 서버와 같은 checkFreeLine 그대로).
 * 공백을 빼도 15자를 넘으면 null.
 */
export function edgeSpaceHint(nfcText: string): string | null {
  if (graphemeLength(nfcText.trim()) > FREE_LINE_MAX) return null;
  const lead = nfcText !== nfcText.trimStart();
  const trail = nfcText !== nfcText.trimEnd();
  if (!lead && !trail) return null;
  const where = lead && trail ? '앞뒤' : trail ? '끝' : '앞';
  return `${where} 공백도 1자로 세요. ${where} 공백을 지우면 보낼 수 있어요.`;
}
