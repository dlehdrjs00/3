/**
 * 과거 명령 — move / makeTrace / placeOnStand / resolveDebt / resetTrial (DESIGN §4, §6)
 * useFunction 은 functions.ts, pressGate 는 gate.ts.
 */
import type { GameState } from '../contract.ts';
import { ARTIFACTS } from '../content/artifacts.ts';
import { FUNCTIONS } from '../content/functions.ts';
import { CHAPTERS, TRACE_EVENT_TEXT } from '../content/chapters.ts';
import { TRACE_PER_KEY, addContext, addTrace, restoreSnapshot, traceCount } from './mutate.ts';
import { reqString, LIMITS } from './payload.ts';
import { nodeName } from './text.ts';
import {
  type Ctx,
  emit,
  fail,
  hasFeature,
  isNewArtifact,
  josa,
  mustNode,
  nodeDef,
  pushFeed,
  recordTrialEvent,
} from './util.ts';

export function cmdMove(state: GameState, ctx: Ctx, p: Record<string, unknown>): void {
  const to = reqString(p, 'to', LIMITS.id);
  const ch = state.chapter;
  const target = mustNode(ch.id, to);
  const here = mustNode(ch.id, ch.world.position);
  if (!here.neighbors.includes(target.id)) fail('not_adjacent', `${josa(target.name, '은/는')} 지금 칸과 이어져 있지 않다.`);
  ch.world.position = target.id;
  const dark = (ch.world.nodes[target.id]?.darkness ?? 0) >= 1 ? ' 어둠이 고여 있다.' : '';
  pushFeed(state, 'past', `${josa(target.name, '으로/로')} 옮겼다.${dark}`, 'info');
  emit(state, ctx, 'moved', `${josa(target.name, '으로/로')} 옮겼다.`, { node: target.id });
}

export function cmdMakeTrace(state: GameState, ctx: Ctx, p: Record<string, unknown>): void {
  const actionId = reqString(p, 'actionId', LIMITS.id);
  const ch = state.chapter;
  const def = CHAPTERS[ch.id].traceActions.find((a) => a.id === actionId);
  if (!def) fail('invalid_payload', '이 장에서 할 수 없는 흔적 동작이다.');
  const here = nodeDef(ch.id, ch.world.position);
  if (def.requiresFeature && !hasFeature(here, def.requiresFeature)) {
    fail('not_here', '여기에는 이 동작에 필요한 시설이 없다.', { requiresFeature: def.requiresFeature });
  }
  if (!isNewArtifact(ch.id, def.artifact) || !ch.artifacts[def.artifact]) {
    fail('invalid_payload', '이 장의 새 유물에만 흔적을 남길 수 있다.');
  }
  if (traceCount(state, def.artifact, def.produces) >= TRACE_PER_KEY) {
    fail('invalid_payload', '같은 흔적이 이미 짙게 남았다 — 더 해도 달라지지 않는다. 다른 흔적을 남기거나 그대로 두어도 된다.');
  }
  const source = state.phase === 'trial' ? 'trial' : 'past';
  const tr = addTrace(state, def.artifact, def.produces, def.partId, def.traceLabel, source);
  if (actionId === 'hangAndStrike') {
    const plate = ch.artifacts.plate;
    if (plate) plate.state.hung = true;
  }
  // 일어난 일은 과거형 사건 문장으로(버튼 라벨 '…문지르기' 를 사건·지층에 그대로 쓰지 않는다)
  const did = TRACE_EVENT_TEXT[def.id] ?? def.label;
  pushFeed(state, 'past', `${did} — 흔적이 남았다: ${tr.label}`, 'good');
  const ev = emit(state, ctx, 'traceMade', `${did} — 흔적이 남았다.`, { traceId: tr.id, key: tr.key });
  if (state.phase === 'trial') recordTrialEvent(state, ev);
}

export function cmdPlaceOnStand(state: GameState, ctx: Ctx): void {
  if (state.phase !== 'explore') fail('wrong_phase', '받침대 배치는 탐색 단계에서만 한다(이미 올려 두었다).');
  const ch = state.chapter;
  const here = nodeDef(ch.id, ch.world.position);
  const stand = here?.stand;
  if (!here || !stand) fail('not_here', '여기에는 발굴 받침대가 없다.');
  const names: string[] = [];
  for (const aid of CHAPTERS[ch.id].newArtifacts) {
    const art = ch.artifacts[aid];
    if (!art) continue;
    // 맥락을 먼저 붙이고(출토 전이라 '먼지' 알림 없음) 출토 처리
    addContext(state, aid, stand.contextKey, stand.contextLabel, 'site');
    art.excavated = true;
    art.placedAt = here.id;
    names.push(ARTIFACTS[aid].unknownName);
  }
  state.phase = 'excavate';
  pushFeed(state, 'past', `${stand.name}에 물건을 올려 두었다. 이제 미래가 그것을 파낼 것이다.`, 'good');
  for (const n of names) pushFeed(state, 'future', `발굴대에 ${josa(n, '이/가')} 올라왔다. 부위를 돌려 보며 조사하라.`, 'good');
  emit(state, ctx, 'placed', `${stand.name}에 물건을 올려 두었다.`, { node: here.id });
}

/** 2장 빚 회수: 새장 속 어둠을 원하는 칸에서 풀기 */
export function cmdResolveDebt(state: GameState, ctx: Ctx, p: Record<string, unknown>): void {
  const op = reqString(p, 'op', LIMITS.id);
  if (op !== 'releaseDarkness') fail('invalid_payload', '알 수 없는 회수 동작이다.');
  const ch = state.chapter;
  if (ch.id !== 'belfry') fail('invalid_payload', '이 장에는 풀어 줄 어둠이 없다.');
  const debt = ch.debts.find((d) => d.debt.kind === 'release_darkness' && d.status === 'open');
  if (!debt) fail('invalid_payload', '풀어 줄 어둠이 없다(빚이 없거나 이미 회수했다).');
  const cage = ch.artifacts.cage;
  if (!cage || Number(cage.state.darkness ?? 0) < 1) fail('vessel_empty', '새장이 비어 있다.');
  const here = mustNode(ch.id, ch.world.position);
  cage.state.darkness = 0;
  debt.status = 'resolved';
  debt.resolution = { node: here.id, lighting: here.lighting };
  const nodeState = ch.world.nodes[here.id];
  if (here.lighting === 'sun') {
    // 정오의 햇빛 칸: 어둠은 잠깐 머물다 흩어진다(지속 효과 없음)
    if (nodeState) nodeState.flags.briefNight = true;
  } else if (nodeState) {
    nodeState.darkness = Math.max(nodeState.darkness, 1);
    nodeState.flags.nightPatch = true;
  }
  // 이전 결과의 실제 참조 — 청동판 출토 맥락에 검은 띠
  if (ch.artifacts.plate) {
    addContext(state, 'plate', 'ctx.belfry.black_band', `같은 층 ${here.name} 자리에서 한낮의 그을음 없는 검은 띠`, 'site');
  }
  const brief = here.lighting === 'sun';
  pushFeed(
    state,
    'past',
    brief
      ? `${here.name}에서 새장을 열어 어둠을 풀었다. 한낮의 햇빛 속에서 잠깐 어둑해졌다가 흩어졌다.`
      : `${here.name}에서 새장을 열어 어둠을 풀었다. 그 자리가 한낮에도 밤처럼 어두워졌다.`,
    'good',
  );
  pushFeed(state, 'future', '과거가 지난 지층의 새장 속 어둠을 풀었다.', 'info');
  const ev = emit(
    state,
    ctx,
    'debtResolved',
    brief ? '새장의 어둠을 풀어 주었다 — 한낮에 잠깐 어둑해졌다가 흩어졌다' : '새장의 어둠을 풀어 주었다 — 그 자리는 한낮에도 어두웠다',
    { debt: 'release_darkness', node: here.id, lighting: here.lighting },
  );
  recordTrialEvent(state, ev);
}

export function cmdResetTrial(state: GameState, ctx: Ctx): void {
  const ch = state.chapter;
  if (state.phase !== 'trial' || !ch.trial || !ch.grant) fail('wrong_phase', '되감을 시험이 없다.');
  restoreSnapshot(state);
  const trial = ch.trial;
  trial.events = [];
  trial.pending = [];
  trial.resets += 1;
  ch.grant.chargesLeft = FUNCTIONS[ch.grant.functionId].charges;
  pushFeed(
    state,
    'past',
    `시험을 처음부터 다시 시작했다(되감기 ${trial.resets}회). ${nodeName(state, ch.world.position)} — 자원·내용물·흔적이 시험 시작 때로 돌아갔다.`,
    'warn',
  );
  pushFeed(state, 'future', `과거가 시험을 처음부터 다시 시작했다(되감기 ${trial.resets}회). 시험 중 생긴 흔적은 사라졌다.`, 'warn');
  emit(state, ctx, 'trialReset', '시험을 처음부터 다시 시작했다.', { resets: trial.resets });
}
