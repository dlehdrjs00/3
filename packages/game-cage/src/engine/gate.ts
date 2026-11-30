/**
 * pressGate — 관문 조건(DESIGN §7)과 고착(§8: LayerRecord, 다음 장 빚, 보상 관문당 1회, 전시품).
 */
import type {
  Debt,
  EvidenceSnapshot,
  Exhibit,
  GameState,
  Meaning,
  LayerEvent,
  LayerRecord,
} from '../contract.ts';
import { BURN_ARROW_FACE } from '../content/artifacts.ts';
import { CHAPTERS, FINAL_SIGNAL_FALLBACK, FINAL_SIGNAL_TEXT, FUNCTION_DIARY } from '../content/chapters.ts';
import { FUNCTIONS } from '../content/functions.ts';
import { ACTION_LABELS, ARTIFACT_TILE_LABELS, DIRECTION_LABELS, TARGET_LABELS, TRIGGER_LABELS } from '../content/labels.ts';
import { collectEvidence } from '../evidence.ts';
import { rawTextExpresses, renderMeaning } from '../parser.ts';
import { LIMITS, optString } from './payload.ts';
import { DEBT_LABEL_BURN, FACILITY, debtLabelRelease, secretData, secretLabel } from './text.ts';
import {
  addFacility,
  type Ctx,
  emit,
  fail,
  hasFeature,
  mustNode,
  nextId,
  platformShape,
  pushFeed,
} from './util.ts';

const LEVER_CHOICES = ['1', '2', '3'] as const;
const POST_CHOICES = ['east', 'west', 'north'] as const;

/** 장별 관문 선택지 (listActions 용) */
export function gateChoices(chapterId: GameState['chapter']['id']): (string | undefined)[] {
  if (chapterId === 'belfry') return [...LEVER_CHOICES];
  if (chapterId === 'garden') return [...POST_CHOICES];
  return [undefined];
}

export type FinalSignalFunction = keyof typeof FINAL_SIGNAL_TEXT;

/**
 * 3장 마지막 신호에 쓰는 이월 청동판의 고착 기능(2장 지층 기록).
 * 청동판이 이 장에 없거나 2장 기록이 비정상이면 null — 관문은 막지 않고 기본 문구로 떨어진다
 * (빚·이월은 다음 장을 막지 않는다는 원칙).
 */
export function finalSignalFunction(state: GameState): FinalSignalFunction | null {
  if (state.chapter.id !== 'garden') return null;
  if (!state.chapter.artifacts.plate) return null;
  const layers = Array.isArray(state.layers) ? state.layers : [];
  const belfry = layers.find((l) => l?.chapterId === 'belfry');
  if (!belfry || belfry.artifactId !== 'plate') return null;
  const fid = belfry.functionId;
  return fid === 'resonate' || fid === 'reflect' ? fid : null;
}

/** 관문 선택지 라벨. 3장은 2장에 고착된 청동판 기능(◎ 공명 / ◇ 반사)을 함께 보인다. payload({choice})는 바꾸지 않는다. */
export function gateChoiceLabel(state: GameState, choice: string | undefined): string {
  const chapterId = state.chapter.id;
  if (chapterId === 'belfry') return `${choice}번 레버 당기기`;
  if (chapterId === 'garden') {
    const dir = DIRECTION_LABELS[choice as keyof typeof DIRECTION_LABELS] ?? choice;
    const fn = finalSignalFunction(state);
    if (!fn) return `${dir} 기둥으로 마지막 신호 내기`;
    return `${FUNCTIONS[fn].icon} ${FINAL_SIGNAL_TEXT[fn].choice} ${dir} 기둥으로 마지막 신호 내기`;
  }
  return '발판을 밟아 관문 열기';
}

/**
 * 승인 문장(도록·확정 전시·제의용 전시 문장). 결정론 — 파서 결과(parser.ts rawTextExpresses)만 쓴다.
 *  - 뜻이 확정되었고 원문이 그 뜻을 그대로 말하면 → 원문.
 *  - 뜻이 확정되었는데 원문이 비었거나 해석 불가·금지 표현·부정문·최소 근거 미달이거나 다른 뜻을 말하면
 *    → 타일 조립 문장(safeRenderMeaning). 원문은 전시 제목으로 남는다(cmdDraftPaper 가 빈 제목에 보존).
 *  - 뜻이 없으면(제의용 전시) → 원문, 원문도 없으면 '(뜻 미확정)'.
 */
export function approvedSentence(rawText: string, meaning: Meaning | null): string {
  const raw = typeof rawText === 'string' ? rawText : '';
  if (!meaning) return raw.trim().length > 0 ? raw : '(뜻 미확정)';
  let says = false;
  try {
    says = rawTextExpresses(raw, meaning);
  } catch {
    says = false;
  }
  return says ? raw : safeRenderMeaning(meaning);
}

/** renderMeaning(parser.ts) 이 실패해도 문장이 비지 않도록 */
export function safeRenderMeaning(m: Meaning): string {
  try {
    const s = renderMeaning(m);
    if (typeof s === 'string' && s.length > 0) return s;
  } catch {
    /* 아래 대체 문장 */
  }
  return `광부들은 ${ARTIFACT_TILE_LABELS[m.artifact]}(으)로 ${TRIGGER_LABELS[m.trigger]} ${TARGET_LABELS[m.target]}(을)를 ${ACTION_LABELS[m.action]}.`;
}

export function cmdPressGate(state: GameState, ctx: Ctx, p: Record<string, unknown>): void {
  if (state.phase === 'gate' || state.phase === 'ended') fail('already_fixed', '이 관문은 이미 열렸고 지층 기록이 고착되었다.');
  const ch = state.chapter;
  if (state.phase !== 'trial' || !ch.grant || !ch.trial) {
    fail('no_function', '부여된 기능이 없다 — 관문은 승인된 학설의 기능으로만 열린다.');
  }
  const choice = optString(p, 'choice', 10);
  const here = mustNode(ch.id, ch.world.position);
  const w = ch.world;
  let gateEvent: { kind: string; text: string; data?: Record<string, string> };

  if (ch.id === 'mine') {
    if (choice !== undefined) fail('invalid_payload', '이 관문에는 고를 것이 없다.');
    const shape = platformShape(here);
    if (!shape) fail('gate_locked', '관문은 발판 위에서만 열 수 있다.');
    if (!w.revealed.mark) fail('gate_locked', '표식을 아직 읽지 못했다.');
    if (shape !== w.revealed.mark || shape !== state.secrets.mark) fail('gate_locked', '발판이 꿈쩍하지 않는다.');
    addFacility(state, FACILITY.platformGate);
    gateEvent = { kind: 'gateOpened', text: '표식과 같은 무늬의 발판을 밟자 관문이 열렸다', data: secretData('mark', shape) };
  } else if (ch.id === 'belfry') {
    if (!hasFeature(here, 'levers')) fail('gate_locked', '레버 벽 앞에서만 관문을 열 수 있다.');
    if (choice === undefined || !(LEVER_CHOICES as readonly string[]).includes(choice)) {
      fail('invalid_payload', '당길 레버(1·2·3)를 골라야 한다.');
    }
    if (!w.revealed.latch) fail('gate_locked', '어느 걸쇠가 풀리는지 아직 모른다.');
    if (choice !== w.revealed.latch || choice !== state.secrets.latch) fail('gate_locked', '레버가 걸쇠에 걸려 움직이지 않는다.');
    if (ch.debts.some((d) => d.status !== 'resolved')) fail('debt_open', '지난 지층의 빚이 아직 회수되지 않았다.');
    addFacility(state, FACILITY.levers);
    gateEvent = { kind: 'leverPulled', text: '떨린 걸쇠의 레버를 당기자 관문이 열렸다', data: secretData('latch', choice) };
  } else {
    if (!hasFeature(here, 'signal_posts')) fail('gate_locked', '신호대에서만 마지막 신호를 낼 수 있다.');
    if (choice === undefined || !(POST_CHOICES as readonly string[]).includes(choice)) {
      fail('invalid_payload', '신호를 보낼 기둥(동쪽·서쪽·북쪽)을 골라야 한다.');
    }
    if (!w.revealed.pattern) fail('gate_locked', '어느 문양으로 신호를 내야 하는지 아직 모른다.');
    const post = state.secrets.posts[choice as (typeof POST_CHOICES)[number]];
    if (post !== w.revealed.pattern || post !== state.secrets.pattern) fail('gate_locked', '기둥 문양이 맞지 않아 신호가 닿지 않는다.');
    if (ch.debts.some((d) => d.status !== 'resolved')) fail('debt_open', '지난 지층의 빚이 아직 회수되지 않았다.');
    // 이월된 청동판으로 마지막 신호(2장 고착 기능대로). 청동판·2장 기록이 비정상이면 기본 문구.
    const finalFn = finalSignalFunction(state);
    if (finalFn) {
      const f = FUNCTIONS[finalFn];
      addFacility(state, FINAL_SIGNAL_TEXT[finalFn].facility);
      addFacility(state, FACILITY.signalPosts);
      gateEvent = {
        kind: 'finalSignal',
        text: `${FINAL_SIGNAL_TEXT[finalFn].action}(종루에서 고착된 ${f.icon} ${f.name}) — 같은 문양의 기둥으로 마지막 신호가 닿았다`,
        data: { ...secretData('pattern', post), finalFunction: finalFn },
      };
    } else {
      addFacility(state, FACILITY.signalPosts);
      gateEvent = { kind: 'finalSignal', text: FINAL_SIGNAL_FALLBACK, data: secretData('pattern', post) };
    }
  }

  fixLayer(state, ctx, gateEvent);
}

function fixLayer(state: GameState, ctx: Ctx, gateEvent: { kind: string; text: string; data?: Record<string, string> }): void {
  const ch = state.chapter;
  const def = CHAPTERS[ch.id];
  const grant = ch.grant!;
  const trial = ch.trial!;
  const fdef = FUNCTIONS[grant.functionId];
  const paper = ch.papers.find((p) => p.id === grant.paperId);
  if (!paper || !paper.meaning) fail('not_approved', '승인된 논문을 찾을 수 없다.');

  const ev = emit(state, ctx, gateEvent.kind, gateEvent.text, gateEvent.data);
  const events: LayerEvent[] = [...structuredClone(trial.events), structuredClone(ev)];

  // 인용 증거 스냅숏(현재 지층 기준, 없으면 심사서 기록으로 보충)
  const evidence = collectEvidence(ch);
  const citedEvidence: EvidenceSnapshot[] = [];
  const seen = new Set<string>();
  for (const id of paper.citedEvidenceIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const e = evidence.find((x) => x.id === id);
    if (e) {
      citedEvidence.push({ id: e.id, kind: e.kind, key: e.key, label: e.label, artifactId: e.artifactId });
    }
  }

  // 다음 장 빚
  const debts: Debt[] = [];
  if (ch.id === 'mine' && grant.functionId === 'dark_contain') {
    const amount = Math.max(1, ch.world.vessel.darkness ?? 0);
    debts.push({ kind: 'release_darkness', fromChapter: 'mine', data: { amount }, label: debtLabelRelease() });
  } else if (ch.id === 'mine' && grant.functionId === 'fire_spirit') {
    const mark = state.secrets.mark;
    debts.push({ kind: 'burn_mark', fromChapter: 'mine', data: { symbol: mark, face: BURN_ARROW_FACE[mark] }, label: DEBT_LABEL_BURN });
  }

  const orthodox = paper.review?.orthodox === true;
  const record: LayerRecord = {
    gateId: def.gateId,
    chapterId: ch.id,
    functionId: grant.functionId,
    functionName: fdef.name,
    artifactId: fdef.artifact,
    paper: {
      id: paper.id,
      rawText: paper.rawText,
      title: paper.title,
      meaning: structuredClone(paper.meaning),
      citedEvidence,
    },
    orthodox,
    anecdote: orthodox ? fdef.orthodoxAnecdote : null,
    events,
    facilitiesUsed: [...ch.world.facilitiesUsed],
    debts,
    resolvedDebts: structuredClone(ch.debts.filter((d) => d.status === 'resolved')),
    diary: FUNCTION_DIARY[grant.functionId] ?? '',
    resourcesAfter: { ...ch.world.resources },
    tick: state.tick,
  };

  const untitledName = `무명 유물 ${state.layers.length + 1}`;
  paper.status = 'fixed';
  paper.updatedTick = state.tick;
  state.layers.push(record);

  // 보상: 관문 ID당 한 번
  if (state.rewards[def.gateId] === undefined) {
    // 같은 논문의 제의용 전시는 확정 전시로 대체
    state.exhibits = state.exhibits.filter((x) => !(x.paperId === paper.id && x.status === 'ritual'));
    const exhibit: Exhibit = {
      id: nextId(state, 'exhibit'),
      chapterId: ch.id,
      artifactId: fdef.artifact,
      paperId: paper.id,
      title: paper.title.trim() || untitledName,
      text: approvedSentence(paper.rawText, paper.meaning),
      status: 'fixed',
      label: orthodox ? '정설' : '확정 학설',
      tick: state.tick,
    };
    state.exhibits.push(exhibit);
    state.rewards[def.gateId] = state.tick;
  }

  ch.grant = null;
  ch.trial = null;
  const last = state.practice || ch.id === 'garden';
  state.phase = last ? 'ended' : 'gate';

  // 피드
  let pastText = `${gateEvent.text}.`;
  const d = gateEvent.data;
  if (d?.secret) {
    const l = secretLabel(d.secret as 'mark' | 'latch' | 'pattern', String(d.value));
    pastText = `${gateEvent.text} (${l.symbol} ${l.label}).`;
  }
  pushFeed(state, 'past', `${pastText} 지층 기록이 고착되었다 — ${fdef.icon} ${fdef.name}.`, 'good');
  pushFeed(
    state,
    'future',
    `관문이 열렸다. 학설이 지층에 고착되었다 — ${fdef.icon} ${fdef.name}${orthodox ? ' (정설)' : ''}.`,
    'good',
  );
  if (last) {
    pushFeed(state, 'past', '모든 지층이 고착되었다. 도록이 펼쳐진다.', 'good');
    pushFeed(state, 'future', '모든 지층이 고착되었다. 도록이 펼쳐진다.', 'good');
  }
}
