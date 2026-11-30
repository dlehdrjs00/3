/**
 * useFunction — 기능별 실행 규칙 (DESIGN §5).
 * 엉뚱한 곳에 써도 오류가 아니라 '낭비'(상태 변화 + 경고 피드). 그래서 막힐 수 있고 resetTrial 로 회복한다.
 */
import type { FunctionId, GameState, NodeDef } from '../contract.ts';
import { FUNCTIONS } from '../content/functions.ts';
import { TRACE_LABELS } from '../content/artifacts.ts';
import { addTrace } from './mutate.ts';
import { LIMITS, optString, reqString } from './payload.ts';
import { FACILITY, secretData, secretLabel } from './text.ts';
import { addFacility, type Ctx, emit, fail, hasFeature, josa, mustNode, pushFeed, recordTrialEvent } from './util.ts';

function trialEvent(state: GameState, ctx: Ctx, kind: string, text: string, data?: Record<string, string | number | boolean>) {
  const ev = emit(state, ctx, kind, text, data);
  recordTrialEvent(state, ev);
  return ev;
}

function waste(state: GameState, ctx: Ctx, pastText: string, eventText: string, node: NodeDef) {
  pushFeed(state, 'past', pastText, 'warn');
  trialEvent(state, ctx, 'wasted', eventText, { node: node.id });
}

/** 범위 안 칸인가: range 0 = 현재 칸, 1 = 현재 또는 인접 */
function targetInRange(here: NodeDef, target: NodeDef, includeHere: boolean): boolean {
  if (target.id === here.id) return includeHere;
  return here.neighbors.includes(target.id);
}

function consumeCharge(state: GameState): void {
  const g = state.chapter.grant!;
  if (g.chargesLeft < 1) fail('no_charge', '이번 시험에서 쓸 수 있는 횟수를 다 썼다. 되감기로 처음부터 다시 할 수 있다.');
  g.chargesLeft -= 1;
}

function vesselEmpty(v: Record<string, number>): boolean {
  return Object.values(v).every((n) => !n);
}

function revealMark(state: GameState, ctx: Ctx, text: string): void {
  const w = state.chapter.world;
  const mark = state.secrets.mark;
  w.revealed.mark = mark;
  addFacility(state, FACILITY.markFloor);
  const l = secretLabel('mark', mark);
  pushFeed(state, 'past', `갈림길 바닥 표식이 드러났다: ${l.symbol} ${l.label}.`, 'good');
  trialEvent(state, ctx, 'markRevealed', text, secretData('mark', mark));
}

function revealLatch(state: GameState, ctx: Ctx, kind: string, text: string, pastPrefix: string): void {
  const w = state.chapter.world;
  const latch = state.secrets.latch;
  w.revealed.latch = latch;
  const l = secretLabel('latch', latch);
  pushFeed(state, 'past', `${pastPrefix} ${l.symbol} ${l.label}.`, 'good');
  trialEvent(state, ctx, kind, text, secretData('latch', latch));
}

function revealPattern(state: GameState, ctx: Ctx, kind: string, text: string, pastPrefix: string): void {
  const w = state.chapter.world;
  const pattern = state.secrets.pattern;
  w.revealed.pattern = pattern;
  const l = secretLabel('pattern', pattern);
  pushFeed(state, 'past', `${pastPrefix} ${l.symbol} ${l.label}.`, 'good');
  trialEvent(state, ctx, kind, text, secretData('pattern', pattern));
}

export function cmdUseFunction(state: GameState, ctx: Ctx, p: Record<string, unknown>): void {
  const ch = state.chapter;
  if (state.phase !== 'trial' || !ch.grant || !ch.trial) fail('no_function', '아직 부여된 기능이 없다 — 미래의 학설이 승인되어야 한다.');
  const grant = ch.grant;
  const fdef = FUNCTIONS[grant.functionId];
  const op = reqString(p, 'op', LIMITS.id);
  if (!fdef.ops.some((o) => o.op === op)) fail('invalid_payload', `'${fdef.name}' 기능에는 그런 동작이 없다.`);
  const targetId = optString(p, 'target', LIMITS.id);
  const here = mustNode(ch.id, ch.world.position);
  const target = targetId !== undefined ? mustNode(ch.id, targetId) : undefined;

  const fid: FunctionId = grant.functionId;
  const w = ch.world;

  // 거리 0 동작에 다른 칸 대상을 주면 범위 밖
  const needsTarget = op === 'capture' || op === 'reflect' || op === 'filter';
  if (!needsTarget && target && target.id !== here.id) fail('out_of_range', `${fdef.rangeLabel}에서만 쓸 수 있다.`);
  if (needsTarget && !target) fail('invalid_payload', '대상 칸(target)을 골라야 한다.');

  switch (fid) {
    case 'dark_contain': {
      const t = target!;
      if (!targetInRange(here, t, true)) fail('out_of_range', `${josa(t.name, '은/는')} 범위 밖이다 — ${fdef.rangeLabel}.`);
      const ns = w.nodes[t.id]!;
      if (ns.darkness < 1) fail('invalid_payload', `${t.name}에는 담을 어둠이 없다.`);
      if ((w.vessel.darkness ?? 0) >= 1) fail('vessel_full', '새장이 이미 어둠으로 가득 찼다.');
      ns.darkness -= 1;
      w.vessel.darkness = (w.vessel.darkness ?? 0) + 1;
      addTrace(state, 'cage', 'dark_residue@inner', 'inner', TRACE_LABELS['dark_residue@inner']!, 'trial', { effect: true });
      if (hasFeature(t, 'mark')) {
        pushFeed(state, 'past', `${t.name}의 어둠을 새장에 담았다. 어둠이 걷혔다.`, 'good');
        trialEvent(state, ctx, 'capture', '새장을 열어 갈림길에 고인 어둠을 담았다', { node: t.id });
        revealMark(state, ctx, '어둠이 걷힌 갈림길 바닥에서 표식이 드러났다');
      } else {
        addFacility(state, FACILITY.pocket);
        pushFeed(state, 'past', `${t.name}의 어둠을 새장에 담았다. 그러나 그 어둠은 아무것도 가리고 있지 않았다 — 새장이 가득 찼다.`, 'warn');
        trialEvent(state, ctx, 'capture', '새장을 열어 아무것도 가리지 않은 어둠을 담았다 — 새장이 가득 찼다', { node: t.id });
      }
      return;
    }

    case 'fire_spirit': {
      if (op === 'takeEmber') {
        if (!hasFeature(here, 'furnace')) fail('not_here', '여기에는 화로가 없다.');
        if ((w.resources.embers ?? 0) < 1) fail('no_resource', '화로에 남은 불씨가 없다.');
        if (!vesselEmpty(w.vessel)) fail('vessel_full', '새장에 이미 무언가 들어 있다.');
        w.resources.embers = (w.resources.embers ?? 0) - 1;
        w.vessel.ember = 1;
        addTrace(state, 'cage', 'ember_scorch@inner', 'inner', TRACE_LABELS['ember_scorch@inner']!, 'trial', { effect: true });
        addFacility(state, FACILITY.furnace);
        pushFeed(state, 'past', `화로의 남은 불씨 하나가 빛새가 되어 새장에 깃들었다(남은 불씨 ${w.resources.embers}).`, 'good');
        trialEvent(state, ctx, 'emberTaken', '화로의 남은 불씨 하나가 빛새가 되어 새장에 깃들었다');
        return;
      }
      // releaseBird
      if ((w.vessel.ember ?? 0) < 1) fail('vessel_empty', '새장에 빛새가 없다.');
      w.vessel.ember = 0;
      if (hasFeature(here, 'mark')) {
        pushFeed(state, 'past', `${here.name}에서 빛새를 놓아주었다. 빛새가 바닥을 환히 비추고 날아갔다.`, 'good');
        trialEvent(state, ctx, 'birdFlew', '빛새를 놓아주자 갈림길을 환히 비추고 날아갔다', { node: here.id });
        revealMark(state, ctx, '빛새가 비춘 갈림길 바닥에서 표식이 드러났다');
      } else {
        trialEvent(state, ctx, 'birdFlew', '빛새를 놓아주었다', { node: here.id });
        waste(
          state,
          ctx,
          `${here.name}에서 빛새를 놓아주었다. 빛새가 엉뚱한 곳에서 날아갔다 — 비출 것이 없었다(남은 불씨 ${w.resources.embers ?? 0}).`,
          '빛새가 엉뚱한 곳에서 날아갔다',
          here,
        );
      }
      return;
    }

    case 'resonate': {
      consumeCharge(state);
      if (hasFeature(here, 'frame')) {
        const plate = ch.artifacts.plate;
        if (plate) plate.state.hung = true;
        addTrace(state, 'plate', 'vibration@rim', 'rim', TRACE_LABELS['vibration@rim']!, 'trial', { effect: true });
        addFacility(state, FACILITY.frame);
        revealLatch(
          state,
          ctx,
          'resonated',
          '종틀에 매단 청동판을 추로 치자 이어진 걸쇠 하나가 같은 음으로 떨렸다',
          '종틀에 판을 매달고 추로 쳤다. 쇠줄을 따라 걸쇠 하나가 같은 음으로 떨렸다:',
        );
      } else {
        waste(
          state,
          ctx,
          `${here.name}에서 판을 울렸다. 연결된 시설이 없어 울림이 흩어졌다(남은 울림 ${grant.chargesLeft}).`,
          '연결된 시설이 없어 울림이 흩어졌다',
          here,
        );
      }
      return;
    }

    case 'reflect': {
      const t = target!;
      const ns = w.nodes[here.id]!;
      if (here.lighting !== 'sun' || ns.darkness >= 1) fail('not_here', '여기에는 햇빛이 없다 — 햇빛 드는 칸에서만 반사할 수 있다.');
      if (t.id === here.id || !here.neighbors.includes(t.id)) fail('out_of_range', `${josa(t.name, '은/는')} 인접한 칸이 아니다.`);
      consumeCharge(state);
      if (hasFeature(t, 'slit')) {
        addTrace(state, 'plate', 'light_mark@inner', 'inner', TRACE_LABELS['light_mark@inner']!, 'trial', { effect: true });
        addFacility(state, FACILITY.sunbeam);
        addFacility(state, FACILITY.slit);
        revealLatch(
          state,
          ctx,
          'reflected',
          '창턱 햇빛을 관측 틈으로 반사하자 안쪽 새김이 드러났다',
          `햇빛을 ${josa(t.name, '으로/로')} 반사했다. 틈 안쪽 새김이 드러났다:`,
        );
      } else {
        waste(
          state,
          ctx,
          `햇빛을 ${josa(t.name, '으로/로')} 반사했다. 빛이 엉뚱한 벽에 꽂혔다(남은 기울기 ${grant.chargesLeft}).`,
          '빛이 엉뚱한 벽에 꽂혔다',
          t,
        );
      }
      return;
    }

    case 'water_carry': {
      if (op === 'scoop') {
        if (!hasFeature(here, 'well')) fail('not_here', '여기에는 우물이 없다.');
        if ((w.resources.well_water ?? 0) < 1) fail('no_resource', '우물에 뜰 물이 남지 않았다.');
        if ((w.vessel.water ?? 0) >= 1) fail('vessel_full', '그릇에 이미 물이 있다.');
        w.resources.well_water = (w.resources.well_water ?? 0) - 1;
        w.vessel.water = 1;
        addFacility(state, FACILITY.well);
        pushFeed(state, 'past', `우물물을 한 그릇 떴다(남은 우물물 ${w.resources.well_water}).`, 'good');
        trialEvent(state, ctx, 'scooped', '우물물 한 그릇을 떴다');
        return;
      }
      // pour
      if ((w.vessel.water ?? 0) < 1) fail('vessel_empty', '그릇이 비어 있다.');
      w.vessel.water = 0;
      if (hasFeature(here, 'buoy')) {
        const ns = w.nodes[here.id]!;
        const n = Number(ns.flags.water ?? 0) + 1;
        ns.flags.water = n;
        addFacility(state, FACILITY.buoy);
        if (n >= 2 && !ns.flags.buoyUp) {
          ns.flags.buoyUp = true;
          pushFeed(state, 'past', '연못에 물을 부었다. 물이 차오르자 부표가 일어섰다.', 'good');
          trialEvent(state, ctx, 'poured', '연못에 물을 부었다', { node: here.id, water: n });
          revealPattern(state, ctx, 'buoyFloated', '부표가 일어서며 깃발 문양이 드러났다', '부표 깃발 문양이 드러났다:');
        } else {
          pushFeed(state, 'past', `연못에 물을 부었다(${Math.min(n, 2)}/2). 부표가 조금 흔들렸다.`, 'info');
          trialEvent(state, ctx, 'poured', '연못에 물을 부었다', { node: here.id, water: n });
        }
      } else {
        waste(
          state,
          ctx,
          `${here.name}에 물을 부었다. 물이 흙에 스며들었다(남은 우물물 ${w.resources.well_water ?? 0}).`,
          '물이 흙에 스며들었다',
          here,
        );
      }
      return;
    }

    case 'water_filter': {
      const t = target!;
      if (!targetInRange(here, t, true)) fail('out_of_range', `${josa(t.name, '은/는')} 범위 밖이다 — ${fdef.rangeLabel}.`);
      consumeCharge(state);
      const ns = w.nodes[t.id]!;
      if (hasFeature(t, 'filter_gate') && !ns.flags.flowing) {
        ns.flags.flowing = true;
        addFacility(state, FACILITY.filterGate);
        addFacility(state, FACILITY.waterwheel);
        revealPattern(
          state,
          ctx,
          'channelOpened',
          '거름판의 흙을 걸러 내자 수차가 돌며 문양이 드러났다',
          `${t.name}의 흙을 걸러 냈다. 물이 흐르고 수차가 돌며 문양이 드러났다:`,
        );
      } else {
        waste(
          state,
          ctx,
          `${t.name}에 그릇을 대고 걸렀다. 거를 막힘이 없어 흙탕물만 흘려보냈다(남은 여유 ${grant.chargesLeft}).`,
          '거를 막힘이 없는 곳에 흙탕물을 흘려보냈다',
          t,
        );
      }
      return;
    }
  }
}
