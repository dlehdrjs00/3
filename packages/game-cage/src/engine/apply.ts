/**
 * applyCommand — 순수·결정론 리듀서.
 * 입력 state 는 절대 변경하지 않는다(structuredClone 한 draft 만 고친다). 성공한 명령마다 tick+1, 실패는 상태 불변.
 * 검사 순서: 명령 종류 → 역할(wrong_role) → 단계(wrong_phase/already_fixed) → payload → 규칙.
 */
import {
  CHAPTER_ORDER,
  FUTURE_COMMANDS,
  PAST_COMMANDS,
  SHARED_COMMANDS,
  type ApplyResult,
  type CommandType,
  type GameCommand,
  type GameState,
  type Role,
} from '../contract.ts';
import { CHAPTERS } from '../content/chapters.ts';
import { buildChapter } from './init.ts';
import { cmdMakeTrace, cmdMove, cmdPlaceOnStand, cmdResetTrial, cmdResolveDebt } from './past.ts';
import { cmdUseFunction } from './functions.ts';
import { cmdPressGate } from './gate.ts';
import {
  cmdDraftPaper,
  cmdInvestigate,
  cmdRequestRevision,
  cmdReviewPaper,
  cmdSendHint,
  cmdSubmitPaper,
} from './future.ts';
import { asPayload } from './payload.ts';
import { type Ctx, RuleError, emit, fail, pushFeed } from './util.ts';

const PAST_ACTIVE = ['explore', 'excavate', 'review', 'trial'] as const;

function isCommandType(t: unknown): t is CommandType {
  return (
    typeof t === 'string' &&
    ((PAST_COMMANDS as readonly string[]).includes(t) ||
      (FUTURE_COMMANDS as readonly string[]).includes(t) ||
      (SHARED_COMMANDS as readonly string[]).includes(t))
  );
}

function cmdAdvance(state: GameState, ctx: Ctx): void {
  if (state.phase !== 'gate') fail('wrong_phase', '관문이 열린 뒤에만 다음 지층으로 넘어갈 수 있다.');
  const nextIndex = state.chapterIndex + 1;
  const nextId = CHAPTER_ORDER[nextIndex];
  if (!nextId) fail('wrong_phase', '마지막 지층이다.');
  const prevChapter = state.chapter;
  const prevLayer = state.layers.find((l) => l.chapterId === prevChapter.id) ?? null;
  state.chapter = buildChapter(state, nextId, prevChapter, prevLayer);
  state.chapterIndex = nextIndex;
  state.phase = 'explore';
  const def = CHAPTERS[nextId];
  const debtNote = state.chapter.debts.length > 0 ? ' 지난 지층의 빚이 남아 있다.' : '';
  pushFeed(state, 'past', `${def.title}로 넘어왔다.${debtNote}`, 'info');
  pushFeed(state, 'future', `${def.title}로 넘어왔다.${debtNote}`, 'info');
  emit(state, ctx, 'advanced', `${def.title}로 넘어왔다.`, { chapterId: nextId });
}

function dispatch(state: GameState, role: Role, type: CommandType, rawPayload: unknown, ctx: Ctx): void {
  // 역할
  if ((PAST_COMMANDS as readonly string[]).includes(type) && role !== 'past') fail('wrong_role', '과거(광부)만 할 수 있는 일이다.');
  if ((FUTURE_COMMANDS as readonly string[]).includes(type) && role !== 'future') fail('wrong_role', '미래(고고학자)만 할 수 있는 일이다.');

  if (type === 'advance') {
    asPayload(rawPayload);
    return cmdAdvance(state, ctx);
  }

  // 과거 공통 단계 검사 (pressGate 는 고착 후 already_fixed 를 직접 돌려준다)
  if (role === 'past' && type !== 'pressGate' && !(PAST_ACTIVE as readonly string[]).includes(state.phase)) {
    fail('wrong_phase', '지층이 고착되어 지금은 현장에서 할 수 있는 일이 없다.');
  }

  const payload = asPayload(rawPayload);
  switch (type) {
    case 'move':
      return cmdMove(state, ctx, payload);
    case 'makeTrace':
      return cmdMakeTrace(state, ctx, payload);
    case 'placeOnStand':
      return cmdPlaceOnStand(state, ctx);
    case 'useFunction':
      return cmdUseFunction(state, ctx, payload);
    case 'resolveDebt':
      return cmdResolveDebt(state, ctx, payload);
    case 'resetTrial':
      return cmdResetTrial(state, ctx);
    case 'pressGate':
      return cmdPressGate(state, ctx, payload);
    case 'investigate':
      return cmdInvestigate(state, ctx, payload);
    case 'draftPaper':
      return cmdDraftPaper(state, ctx, payload);
    case 'reviewPaper':
      return cmdReviewPaper(state, ctx, payload);
    case 'submitPaper':
      return cmdSubmitPaper(state, ctx, payload);
    case 'requestRevision':
      return cmdRequestRevision(state, ctx);
    case 'sendHint':
      return cmdSendHint(state, ctx, payload);
  }
}

export function applyCommand(state: GameState, role: Role, cmd: GameCommand): ApplyResult {
  if (role !== 'past' && role !== 'future') {
    return { ok: false, code: 'wrong_role', message: '알 수 없는 역할이다.' };
  }
  const type = (cmd as { type?: unknown } | null | undefined)?.type;
  if (!isCommandType(type)) return { ok: false, code: 'invalid_payload', message: '알 수 없는 명령이다.' };
  const draft = structuredClone(state);
  draft.tick = state.tick + 1;
  const ctx: Ctx = { role, events: [] };
  try {
    dispatch(draft, role, type, (cmd as { payload?: unknown }).payload, ctx);
  } catch (e) {
    if (e instanceof RuleError) {
      return e.details === undefined
        ? { ok: false, code: e.code, message: e.message }
        : { ok: false, code: e.code, message: e.message, details: e.details };
    }
    throw e;
  }
  return { ok: true, state: draft, events: ctx.events };
}
