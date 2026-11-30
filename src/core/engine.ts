/**
 * 고정 박 엔진 (R-1, R-5, R-7, R-9, R-12): 상태·행동 검증·박 진행·전체 시뮬레이션.
 * 순수 함수. Date·Math.random 금지. 반복 순서는 레벨 배열 순.
 */
import type {
  Action,
  ActionResult,
  ActorId,
  BeatActions,
  BeatReport,
  CellRef,
  CueCheck,
  ExitRef,
  FailRecord,
  HandoverCheck,
  LevelData,
  Outcome,
  Plan,
  PlanIssue,
  SimOptions,
  SimResult,
  SimState,
  SubposeJudge,
  Subpose,
} from './types';
import {
  CUE_IOU_MIN,
  EXPOSURE_MAX,
  HANDOVER_IOU_MIN,
  IOU_GLOBAL_MIN,
  REACH,
  SUSPICION_ERROR,
  SUSPICION_EXPOSURE,
} from './constants';
import { chebyshev, inGrid, sameCell, cellIn } from './geom';
import { roleRequired } from './choreo';
import { clockLabel, clockSec } from './clock';
import { cellLabel, describeAction, josa } from './messages';
import { indexPlan } from './plan';
import { Fnv64, hashString, stableStringify } from './stable';
import type { Mask } from './mask';
import {
  actuatorAt,
  deadlineActors,
  designatedOf,
  isCellRef,
  isExitRef,
  levelIndex,
  resolveBeat,
  validateActionCore,
  type ResolvedBeat,
} from './resolve';
import { sceneFromResolved } from './scene';
import { devicesInWindow, evaluateScene, handoverIoU, holdIoU, linkedActuators } from './judge';

export { actionsForBeat } from './plan';

// ───────────────────────────── 상태 ─────────────────────────────

export function initialState(level: LevelData): SimState {
  const actors: SimState['actors'] = {};
  const workbench: SimState['workbench'] = {};
  for (const a of level.actors) {
    actors[a.id] = {
      id: a.id,
      cell: { r: a.start.r, c: a.start.c },
      exitedAtBeat: null,
      exitId: null,
      boarded: null,
      boundRole: a.roleId ?? null,
      posture: 'idle',
    };
    workbench[a.id] = [...a.workbench];
  }
  const rolePieces: SimState['rolePieces'] = {};
  const ix = levelIndex(level);
  for (const r of level.roles) {
    const part = ix.part.get(r.partId);
    rolePieces[r.id] = {
      roleId: r.id,
      present: level.actors.some((a) => a.roleId === r.id),
      p: part ? part.restP : 0,
    };
  }
  const actuators: SimState['actuators'] = {};
  for (const pre of level.preinstalled) {
    const tool = ix.tool.get(pre.toolId);
    actuators[pre.toolId] = {
      toolId: pre.toolId,
      cell: { r: pre.cell.r, c: pre.cell.c },
      p: pre.p ?? (tool && tool.type === 'actuator' ? tool.restP : 0),
      fixed: pre.fixed,
      preinstalled: true,
      bowStage: 0,
      installedAtBeat: 0,
      installedBy: null,
    };
  }
  const signals: SimState['signals'] = {};
  for (const ps of level.preinstalledSignals) {
    const tool = ix.tool.get(ps.toolId);
    if (!tool || tool.type === 'actuator') continue;
    signals[ps.toolId] = {
      toolId: ps.toolId,
      type: tool.type,
      sourceId: ps.sourceId,
      actuatorId: ps.actuatorId,
      spent: false,
      attachedAtBeat: 0,
    };
  }
  const wheels: SimState['wheels'] = {};
  for (const w of level.wheels) wheels[w.id] = { id: w.id, period: w.period, phase: w.phase, running: w.running };
  return {
    beat: 0,
    actors,
    rolePieces,
    actuators,
    signals,
    wheels,
    workbench,
    suspicion: 0,
    locked: false,
    lastExitBeat: null,
    bowTrack: { last: 'N', pendingStartBeat: null, completed: [] },
  };
}

export function cloneState(s: SimState): SimState {
  const actors: SimState['actors'] = {};
  for (const k of Object.keys(s.actors)) {
    const a = s.actors[k]!;
    actors[k] = { ...a, cell: a.cell ? { r: a.cell.r, c: a.cell.c } : null };
  }
  const rolePieces: SimState['rolePieces'] = {};
  for (const k of Object.keys(s.rolePieces)) rolePieces[k] = { ...s.rolePieces[k]! };
  const actuators: SimState['actuators'] = {};
  for (const k of Object.keys(s.actuators)) {
    const a = s.actuators[k]!;
    actuators[k] = { ...a, cell: { r: a.cell.r, c: a.cell.c } };
  }
  const signals: SimState['signals'] = {};
  for (const k of Object.keys(s.signals)) signals[k] = { ...s.signals[k]! };
  const wheels: SimState['wheels'] = {};
  for (const k of Object.keys(s.wheels)) wheels[k] = { ...s.wheels[k]! };
  const workbench: SimState['workbench'] = {};
  for (const k of Object.keys(s.workbench)) workbench[k] = [...s.workbench[k]!];
  return {
    beat: s.beat,
    actors,
    rolePieces,
    actuators,
    signals,
    wheels,
    workbench,
    suspicion: s.suspicion,
    locked: s.locked,
    lastExitBeat: s.lastExitBeat,
    bowTrack: {
      last: s.bowTrack.last,
      pendingStartBeat: s.bowTrack.pendingStartBeat,
      completed: s.bowTrack.completed.map((b) => ({ startBeat: b.startBeat, endBeat: b.endBeat })),
    },
  };
}

/** 결정성 검사용: 키 정렬 JSON → FNV-1a(64비트 상당) 16진수 */
export function stateHash(s: SimState): string {
  return hashString(stableStringify(s));
}

export function maskHash(m: Mask): string {
  const h = new Fnv64();
  h.updateString(`${m.w}x${m.h}:`);
  h.updateBytes(m.data);
  return h.hex();
}

// ───────────────────────────── 검증 ─────────────────────────────

export function validateAction(
  level: LevelData,
  state: SimState,
  actorId: ActorId,
  action: Action,
  beat: number,
): ActionResult {
  return validateActionCore(level, state, actorId, action, beat, null);
}

// ───────────────────────────── 박 진행 ─────────────────────────────

function nameOf(level: LevelData, actorId: ActorId): string {
  return levelIndex(level).actor.get(actorId)?.name ?? actorId;
}

/** 실패 시 고칠 곳을 알려 주는 한국어 */
function fmt(x: number): string {
  return x.toFixed(2);
}

/** 교대 실패 안내 전용(판정 값 아님, RULES 상수 아님): 연결 장치 IoU 가 모든 지정 서브포즈에서 이보다 작으면 '거의 안 겹침'(D1) */
const HINT_DEVICE_IOU_NEAR_ZERO = 0.05;

/**
 * 교대 실패 안내(R-5.8·R-12.6): 장치 그림자 IoU 가 모자란 교대에서, 부위 창 W 에 그림자가 닿은 비고정 작동기를
 * 박 시작 상태(prev — 장치 마스크·신호 계산과 같은 기준, R-6.2·R-12.6)로 셋으로 나눠 짚는다.
 *  c) 가동 중인 장치: 래치가 아닌 신호(못·캠)가 하나라도 박 시작에 running 인 바퀴에 걸림 — 장치는 신호대로 움직였는데
 *     모양이 안 맞았다 → 바퀴 주기·위상·장치 자리(레일·칸)를 확인.
 *  b) 바퀴가 멈춘 장치: 래치 아닌 신호만 걸렸고 그 바퀴가 모두 박 시작에 멈춰 있음 — 그림자가 제자리에 얼어 있다 → 바퀴 가동.
 *  a) 연결 안 된 장치(신호 0개): 장치 마스크에서 빠진다(R-12.6) → 그 장치로 교대하려면 못·캠 연결.
 *     c 가 하나라도 있으면 원칙적으로 a 는 넣지 않는다 — 마스크에서 이미 빠진 예비 장치는 실패 원인이 아니다(O-9, 예: wrongPhase
 *     + 예비 턱 부채 → 장치 IoU q1 0.13, 가동 중인 집게만 짚음).
 *     예외(6단계 D1, O-9 반례 T1): 교대의 장치 IoU(연결 장치 합집합, R-12.6 — 교대 판정 때 잰 지정 서브포즈 값 dev)가 **모든**
 *     지정 서브포즈에서 HINT_DEVICE_IOU_NEAR_ZERO(0.05) 미만이면, 연결된 장치가 목표와 거의 겹치지 않는다 — 못·캠을 엉뚱한 장치에
 *     걸고 맞는 자리의 장치는 연결하지 않았을 수 있으므로 c 가 있어도 a 를 c·b 뒤에 붙인다. 하나라도 0.05 이상이면 a 생략(위 원칙).
 * 꼬리 형식(UI diagnose 가 읽는 계약): ` · {부위} 창 안 장치: {항목 ', '} — {처방 ' / '}`, 항목 순서 c → b → a(같은 종류는 inWin 순),
 * 처방은 항목 종류 순서대로 중복 없이. 짚을 장치가 없으면 ''. 판정은 바꾸지 않는다.
 */
function stuckDeviceHint(
  level: LevelData,
  prev: SimState,
  partName: string,
  inWin: ReadonlySet<string>,
  dev: readonly number[],
): string {
  const ix = levelIndex(level);
  const running: string[] = [];
  const stopped: string[] = [];
  const unlinked: string[] = [];
  for (const id of inWin) {
    const a = prev.actuators[id];
    if (!a || a.fixed) continue;
    const sigs = Object.values(prev.signals).filter((sg) => sg.actuatorId === id);
    const name = `${ix.tool.get(id)?.name ?? id}(${cellLabel(level, a.cell)})`;
    const wheelOf = (sourceId: string) => prev.wheels[sourceId];
    if (sigs.length === 0) unlinked.push(`연결 안 된 ${name}(장치로 치지 않음)`);
    else if (sigs.some((sg) => sg.type !== 'latch' && wheelOf(sg.sourceId)?.running === true)) running.push(`가동 중인 ${name}`);
    else if (sigs.every((sg) => sg.type !== 'latch' && wheelOf(sg.sourceId) !== undefined && !wheelOf(sg.sourceId)!.running))
      stopped.push(`바퀴가 멈춘 ${name}`);
  }
  // a 를 보일지: c 가 없으면 늘, c 가 있으면 연결 장치가 모든 지정 서브포즈에서 목표와 거의 안 겹칠 때만(D1)
  const nearZero = dev.length > 0 && dev.every((x) => !(x >= HINT_DEVICE_IOU_NEAR_ZERO));
  const shown = running.length && !nearZero ? [] : unlinked;
  const items = [...running, ...stopped, ...shown];
  if (!items.length) return '';
  const fixes: string[] = [];
  if (running.length) fixes.push('바퀴 주기·위상·장치 자리 확인');
  if (stopped.length) fixes.push('바퀴 가동(다음 박부터 효력)');
  if (shown.length) fixes.push('못·캠 연결');
  return ` · ${partName} 창 안 장치: ${items.join(', ')} — ${fixes.join(' / ')}`;
}

export function stepBeat(
  level: LevelData,
  prev: SimState,
  actions: BeatActions,
  opts?: { judge?: boolean },
): { state: SimState; report: BeatReport } {
  const judge = opts?.judge !== false;
  const ix = levelIndex(level);
  const rb: ResolvedBeat = resolveBeat(level, prev, actions);
  const n = rb.beat;
  const events: string[] = [];

  for (const r of rb.results) {
    const nm = nameOf(level, r.actorId);
    if (!r.ok) events.push(`${nm}: 거부 — ${describeAction(level, r.action)} (${r.message ?? ''})`);
    else if (r.auto) events.push(`${nm}: 자동 수동 연기`);
    else if (r.action.type !== 'wait') events.push(`${nm}: ${describeAction(level, r.action)}`);
  }
  for (const a of rb.absent) {
    const role = ix.role.get(a.roleId)!;
    events.push(`자리 비움: ${nameOf(level, a.actorId)} — ${n}박 ${role.name} 필수 연기를 못 함(자리 ${cellLabel(level, role.post)})`);
  }
  for (const sid of rb.fired) {
    const sg = prev.signals[sid]!;
    if (sg.type === 'latch') {
      events.push(`${ix.tool.get(sid)?.name ?? sid} 발화 → ${ix.tool.get(sg.actuatorId)?.name ?? sg.actuatorId}`);
    }
  }

  // 4. 서브포즈 장면 → 판정 / 교대 판정(항상)
  const subposes: SubposeJudge[] = [];
  const hvDev: number[][] = rb.handovers.map(() => []);
  const hvRole: number[][] = rb.handovers.map(() => []);
  const hDes = rb.handovers.map((h) => designatedOf(ix.role.get(h.roleId)!));
  /** 교대 부위 창에 그림자가 닿은 장치(지정 서브포즈 합집합) — 교대 실패 안내(stuckDeviceHint)용, 판정 값은 바꾸지 않음 */
  const hInWin: Array<Set<string>> = rb.handovers.map(() => new Set<string>());
  // R-7.4b 걸쇠 유지 검사: 역할 빈 박마다 4개 서브포즈 걸쇠 유지 IoU 를 잰다.
  //  - 잠금 뒤(prev.locked): 항상 검사(실패 = 오차 +4 + POST_EXIT_CUE).
  //  - 잠금 전: 고정물 아닌 작동기가 이 박 안에서 움직이고(p(q) ≠ 직전 박 끝 p) 그 그림자가 부위 창에 닿을 때만 검사(실패 = 오차 +4).
  // holdMoved[k] = '움직인 비고정 작동기(moving)의 그림자가 그 역할 부위 창에 닿음'(devicesInWindow). 잠금 전과 뒤 모두 계산해
  // CueCheck.moved 로 남긴다 — 잠금 전에는 검사 발동 조건이라 판정에 영향을 주고, 잠금 뒤에는 실패 문구(O-12)만 가른다.
  const holdCand = judge ? level.roles.filter((r) => !roleRequired(r, n)) : [];
  const holdIoUs: number[][] = holdCand.map(() => []);
  const moving = new Set<string>();
  for (const id of Object.keys(rb.actuatorP)) {
    const a = prev.actuators[id];
    if (!a || a.fixed) continue;
    if (rb.actuatorP[id]!.some((x) => Math.abs(x - a.p) > 1e-9)) moving.add(id);
  }
  const holdMoved: boolean[] = holdCand.map(() => false);
  // R-12.6 장치 마스크: 고정물 아니면서 신호(못·캠·래치)가 하나라도 연결된 작동기만 — 연결 안 된 예비 장치는 기계가 아니다.
  const linked = linkedActuators(prev);
  for (let q = 0 as Subpose; q < 4; q = (q + 1) as Subpose) {
    const needH = hDes.some((d) => d.includes(q));
    if (!judge && !needH) continue;
    const scene = sceneFromResolved(level, rb, q);
    if (judge) subposes.push(evaluateScene(level, scene, false).judge);
    holdCand.forEach((r, k) => {
      holdIoUs[k]!.push(holdIoU(level, scene, r.id, linked));
      // 잠금 전: 검사 여부를 정한다(R-7.4b). 잠금 뒤: 검사는 항상 — 여기선 CueCheck.moved(POST_EXIT_CUE 문구)만 정한다.
      if (!holdMoved[k] && moving.size > 0) {
        const partId = ix.role.get(r.id)!.partId;
        if (devicesInWindow(level, scene, partId).some((id) => moving.has(id))) holdMoved[k] = true;
      }
    });
    for (let h = 0; h < rb.handovers.length; h++) {
      if (!hDes[h]!.includes(q)) continue;
      const roleId = rb.handovers[h]!.roleId;
      const v = handoverIoU(level, scene, roleId, linked);
      hvDev[h]!.push(v.device);
      hvRole[h]!.push(v.role);
      const partId = ix.role.get(roleId)!.partId;
      for (const id of devicesInWindow(level, scene, partId)) hInWin[h]!.add(id);
    }
  }

  const handovers: HandoverCheck[] = rb.handovers.map((h, k) => {
    const role = ix.role.get(h.roleId)!;
    const part = ix.part.get(role.partId);
    const des = hDes[k]!;
    const dev = hvDev[k]!;
    const rol = hvRole[k]!;
    const reasons: string[] = [];
    dev.forEach((x, i) => {
      if (!(x >= HANDOVER_IOU_MIN)) reasons.push(`장치 그림자 q${des[i]} IoU ${fmt(x)} < ${fmt(HANDOVER_IOU_MIN)}`);
    });
    rol.forEach((x, i) => {
      if (!(x >= HANDOVER_IOU_MIN)) reasons.push(`역할 소품 q${des[i]} IoU ${fmt(x)} < ${fmt(HANDOVER_IOU_MIN)}`);
    });
    const ok = reasons.length === 0;
    const hc: HandoverCheck = { actorId: h.actorId, roleId: h.roleId, ok, deviceIoU: dev, roleIoU: rol };
    if (!ok) {
      const devBad = dev.some((x) => !(x >= HANDOVER_IOU_MIN));
      const hint = devBad ? stuckDeviceHint(level, prev, part?.name ?? role.name, hInWin[k]!, dev) : '';
      hc.reason = `${part?.name ?? role.name}: ${reasons.join(', ')}${hint}`;
    }
    return hc;
  });

  // 부위 큐 (R-7.4)
  const cueChecks: CueCheck[] = [];
  if (judge) {
    for (const role of level.roles) {
      if (!roleRequired(role, n)) continue;
      const ious = designatedOf(role).map((q) => subposes[q]!.partIoU[role.partId] ?? subposes[q]!.iou);
      cueChecks.push({ roleId: role.id, partId: role.partId, ok: ious.every((x) => x >= CUE_IOU_MIN), ious, kind: 'required' });
    }
    holdCand.forEach((role, k) => {
      if (!prev.locked && !holdMoved[k]) return;
      const ious = holdIoUs[k]!;
      cueChecks.push({ roleId: role.id, partId: role.partId, ok: ious.every((x) => x >= CUE_IOU_MIN), ious, kind: 'hold', moved: holdMoved[k]! });
    });
  }

  let minIoU = 1;
  let maxExposure = 0;
  const exposedSet = new Set<ActorId>();
  for (const sj of subposes) {
    if (sj.iou < minIoU) minIoU = sj.iou;
    for (const a of level.actors) {
      const e = sj.exposure[a.id] ?? 0;
      if (e > maxExposure) maxExposure = e;
      if (e > EXPOSURE_MAX) exposedSet.add(a.id);
    }
  }
  const exposedActors = level.actors.filter((a) => exposedSet.has(a.id)).map((a) => a.id);
  const errorAdded: 0 | 4 =
    judge && (minIoU < IOU_GLOBAL_MIN || cueChecks.some((c) => !c.ok)) ? (SUSPICION_ERROR as 4) : 0;
  const exposureAdded: 0 | 10 = judge && maxExposure > EXPOSURE_MAX ? (SUSPICION_EXPOSURE as 10) : 0;

  // 5. 박 끝 적용
  const s = cloneState(prev);
  s.beat = n;
  for (const id of Object.keys(rb.actuatorP)) {
    const a = s.actuators[id];
    if (!a) continue;
    a.p = rb.actuatorP[id]![3];
    a.bowStage = rb.actuatorStage[id] ?? 0;
  }
  for (const rid of Object.keys(rb.rolePieceP)) {
    const rp = s.rolePieces[rid];
    if (rp) rp.p = rb.rolePieceP[rid]![3];
  }
  for (const sid of rb.latchSpent) {
    const sg = s.signals[sid];
    if (sg) sg.spent = true;
  }
  const exits: BeatReport['exits'] = [];
  for (const actor of level.actors) {
    const st = s.actors[actor.id];
    if (!st) continue;
    const eff = rb.effective[actor.id] ?? { type: 'wait' };
    if (st.cell) st.posture = 'idle';
    switch (eff.type) {
      case 'install': {
        const tool = ix.tool.get(eff.tool);
        s.actuators[eff.tool] = {
          toolId: eff.tool,
          cell: { r: eff.cell.r, c: eff.cell.c },
          p: tool && tool.type === 'actuator' ? tool.restP : 0,
          fixed: false,
          preinstalled: false,
          bowStage: 0,
          installedAtBeat: n,
          installedBy: actor.id,
        };
        s.workbench[actor.id] = (s.workbench[actor.id] ?? []).filter((t) => t !== eff.tool);
        break;
      }
      case 'attach': {
        const tool = ix.tool.get(eff.tool);
        if (tool && tool.type !== 'actuator') {
          s.signals[eff.tool] = {
            toolId: eff.tool,
            type: tool.type,
            sourceId: eff.source,
            actuatorId: eff.actuator,
            spent: false,
            attachedAtBeat: n,
          };
        }
        s.workbench[actor.id] = (s.workbench[actor.id] ?? []).filter((t) => t !== eff.tool);
        break;
      }
      case 'tune': {
        const w = s.wheels[eff.wheel];
        if (w) {
          w.period = eff.period;
          w.phase = eff.phase;
        }
        break;
      }
      case 'start':
      case 'stop': {
        const w = s.wheels[eff.wheel];
        if (w) w.running = eff.type === 'start';
        break;
      }
      case 'shift': {
        const a = s.actuators[eff.actuator];
        if (a) a.cell = { r: eff.cell.r, c: eff.cell.c };
        break;
      }
      case 'move': {
        const last = eff.path[eff.path.length - 1]!;
        st.posture = eff.gait === 'run' ? 'run' : 'walk';
        if (isExitRef(last)) {
          st.cell = null;
          st.exitedAtBeat = n;
          st.exitId = last.exit;
          st.boarded = actor.deadlineBeat == null ? true : n <= actor.deadlineBeat;
          exits.push({ actorId: actor.id, exitId: last.exit, boarded: st.boarded });
          const ex = ix.exit.get(last.exit);
          events.push(
            `${actor.name}: ${ex?.name ?? '출구'} 통과 ${clockLabel(level, n)} — ${st.boarded ? '탑승 가능' : '막차 놓침'}`,
          );
        } else if (isCellRef(last)) {
          st.cell = { r: last.r, c: last.c };
        }
        break;
      }
      default:
        break;
    }
  }
  for (const h of handovers) {
    const role = ix.role.get(h.roleId)!;
    if (h.ok) {
      const rp = s.rolePieces[h.roleId];
      if (rp) rp.present = false;
      const st = s.actors[h.actorId];
      if (st) st.boundRole = null;
      events.push(`${nameOf(level, h.actorId)}: ${role.name} 교대 성공 — 박 끝에 손을 뗌`);
    } else {
      events.push(`${nameOf(level, h.actorId)}: ${role.name} 교대 실패 — ${h.reason ?? ''} (역할 소품을 계속 쥠)`);
    }
  }

  // 6. 의심 → 실패 → 잠금
  const failures: FailRecord[] = [];
  s.suspicion = prev.suspicion + errorAdded + exposureAdded;
  if (errorAdded) {
    const pn = (c: CueCheck) => ix.part.get(c.partId)?.name ?? c.partId;
    const badReq = cueChecks.filter((c) => !c.ok && c.kind !== 'hold').map(pn);
    const badHold = cueChecks.filter((c) => !c.ok && c.kind === 'hold').map(pn);
    events.push(
      `오차 +${errorAdded}: 최소 IoU ${fmt(minIoU)}` +
        (badReq.length ? ` · 부위 큐 실패(${badReq.join('·')})` : '') +
        (badHold.length ? ` · 제자리 실패(${badHold.join('·')})` : ''),
    );
  }
  if (exposureAdded) {
    events.push(
      `노출 +${exposureAdded}: ${exposedActors.map((a) => nameOf(level, a)).join('·')} (최대 ${Math.round(maxExposure * 100)}%)`,
    );
  }
  if (judge && prev.suspicion < level.suspicionLimit && s.suspicion >= level.suspicionLimit) {
    failures.push({
      beat: n,
      reason: 'SUSPICION',
      message: `${n}박(${clockLabel(level, n)}) 의심 ${s.suspicion} — 한도 ${level.suspicionLimit} 도달. 오차·노출이 난 박을 고치세요`,
    });
  }
  for (const actor of level.actors) {
    if (actor.deadlineBeat !== n) continue;
    const st = s.actors[actor.id];
    if (st && st.exitedAtBeat === null) {
      failures.push({
        beat: n,
        reason: 'MISSED_BUS',
        actorId: actor.id,
        message: level.busBeat != null
          ? `${actor.name}: ${n}박(${clockLabel(level, n)})까지 출구에 도달하지 못해 막차를 놓침`
          : `${actor.name}: ${n}박(${clockLabel(level, n)})까지 출구에 도달하지 못함 — 퇴장 마감 놓침`,
      });
    }
  }
  if (judge && prev.locked && prev.lastExitBeat !== null && n > prev.lastExitBeat) {
    for (const c of cueChecks) {
      if (c.ok) continue;
      const role = ix.role.get(c.roleId)!;
      failures.push({
        beat: n,
        reason: 'POST_EXIT_CUE',
        roleId: c.roleId,
        message: roleRequired(role, n)
          ? `마지막 퇴장 뒤 ${n}박 ${role.name} 큐 실패 — ${role.name} 장치의 모양·위상·주기를 확인하세요`
          : c.moved
            ? `마지막 퇴장 뒤 ${n}박(${role.name} 빈 박) ${josa(role.name, '이/가')} 제자리를 지키지 못함 — 엉뚱한 박에 움직이는 ${role.name} 장치의 주기·위상·못을 확인하세요`
            : `마지막 퇴장 뒤 ${n}박(${role.name} 빈 박) ${josa(role.name, '이/가')} 제자리를 지키지 못함 — ${role.name} 장치가 직전 자세와 다른 자세로 멈춰 있음: 바퀴 정지·재가동·주기 변경이나 장치 옮기기로 필수 박 동작·자세가 어긋났는지 확인하세요`,
      });
    }
  }

  // 인사 분류열 (R-8.2, R-12.4)
  if (judge && level.bow) {
    const bt = s.bowTrack;
    for (const sj of subposes) {
      const c = sj.bowClass;
      if (c === 'B' && bt.last !== 'B') {
        bt.pendingStartBeat = n;
        bt.last = 'B';
      } else if (c === 'N' && bt.last === 'B') {
        bt.completed.push({ startBeat: bt.pendingStartBeat ?? n, endBeat: n });
        bt.pendingStartBeat = null;
        bt.last = 'N';
      }
    }
    const before = prev.bowTrack.completed.length;
    for (const b of bt.completed.slice(before)) events.push(`인사 완주 (${b.startBeat}→${b.endBeat}박)`);
    if (n === level.totalBeats) {
      const { inWindow, early } = bowCounts(level, s);
      if (!(inWindow === 1 && early === 0)) {
        const bw = level.bow;
        let why: string;
        if (early > 0) why = `이른 인사 ${early}회(${bw.windowStart}박 이전 시작)`;
        else if (inWindow === 0) why = '인사 0회 — 인사 래치를 기계식 큐에 연결했는지 확인하세요';
        else why = `인사 ${inWindow}회 — 정확히 한 번이어야 함`;
        failures.push({
          beat: n,
          reason: 'BOW',
          message: `${bw.windowStart}~${bw.windowEnd}박 인사 판정 실패: ${why}`,
        });
      }
    }
  }

  const dl = deadlineActors(level);
  if (!s.locked && dl.length > 0) {
    if (dl.every((id) => s.actors[id]?.exitedAtBeat != null)) {
      s.locked = true;
      s.lastExitBeat = n;
      events.push(`마지막 배우 퇴장 — 무대 입력 잠김(${n}박)`);
    }
  }

  const report: BeatReport = {
    beat: n,
    clockSec: clockSec(level, n),
    actions: rb.results,
    subposes,
    minIoU,
    maxExposure,
    exposedActors,
    cueChecks,
    handovers,
    errorAdded,
    exposureAdded,
    suspicionAfter: s.suspicion,
    exits,
    failures,
    events,
  };
  return { state: s, report };
}

/** 창 안 완주 인사 수, 이른 인사 수 (R-8.2, R-12.4) */
export function bowCounts(level: LevelData, s: SimState): { inWindow: number; early: number } {
  const bw = level.bow;
  if (!bw) return { inWindow: 0, early: 0 };
  let inWindow = 0;
  let early = 0;
  for (const b of s.bowTrack.completed) {
    if (b.startBeat < bw.windowStart) early++;
    else if (b.startBeat <= bw.windowEnd && b.endBeat >= bw.windowStart && b.endBeat <= bw.windowEnd) inWindow++;
  }
  if (s.bowTrack.pendingStartBeat !== null && s.bowTrack.pendingStartBeat < bw.windowStart) early++;
  return { inWindow, early };
}

// ───────────────────────────── 전체 시뮬레이션 ─────────────────────────────

export function simulate(level: LevelData, plan: Plan, opts?: SimOptions): SimResult {
  const judge = opts?.judge !== false;
  const until = Math.max(0, Math.min(opts?.untilBeat ?? level.totalBeats, level.totalBeats));
  const idx = indexPlan(plan);
  const states: SimState[] = [initialState(level)];
  const reports: BeatReport[] = [];
  for (let n = 1; n <= until; n++) {
    const { state, report } = stepBeat(level, states[n - 1]!, idx.get(n) ?? {}, { judge });
    states.push(state);
    reports.push(report);
  }
  return { levelId: level.id, states, reports, outcome: computeOutcome(level, states, reports, judge) };
}

/** 상태·보고서 열에서 결과를 계산한다 (UI 가 한 박씩 쌓은 캐시에도 쓸 수 있음) */
export function computeOutcome(level: LevelData, states: SimState[], reports: BeatReport[], judge = true): Outcome {
  const final = states[states.length - 1]!;
  const failures: FailRecord[] = [];
  for (const r of reports) for (const f of r.failures) failures.push(f);
  failures.sort((a, b) => a.beat - b.beat);
  const boarded: Outcome['boarded'] = {};
  const exitBeats: Outcome['exitBeats'] = {};
  for (const a of level.actors) {
    const st = final.actors[a.id];
    boarded[a.id] = st ? st.boarded : null;
    exitBeats[a.id] = st ? st.exitedAtBeat : null;
  }
  let peak = 0;
  for (const s of states) if (s.suspicion > peak) peak = s.suspicion;
  const { inWindow, early } = bowCounts(level, final);
  const postExit = [...new Set(failures.filter((f) => f.reason === 'POST_EXIT_CUE').map((f) => f.beat))];
  const complete = final.beat >= level.totalBeats;
  const allBoarded = level.actors.every((a) => a.deadlineBeat == null || final.actors[a.id]?.boarded === true);
  const bowOk = !level.bow || (inWindow === 1 && early === 0);
  return {
    success:
      judge && complete && failures.length === 0 && allBoarded && final.suspicion < level.suspicionLimit && bowOk,
    failures,
    boarded,
    exitBeats,
    lastExitBeat: final.lastExitBeat,
    suspicionFinal: final.suspicion,
    suspicionPeak: peak,
    bowCount: inWindow,
    earlyBows: early,
    postExitCueFailures: postExit,
  };
}

// ───────────────────────────── 계획 점검·메뉴 ─────────────────────────────

/** 구조 시뮬레이션(judge=false)으로 거부될 행동 + 필수 박 충돌 */
export function planIssues(level: LevelData, plan: Plan): PlanIssue[] {
  const res = simulate(level, plan, { judge: false });
  const out: PlanIssue[] = [];
  const ix = levelIndex(level);
  for (const e of plan.entries) {
    if (!ix.actor.has(e.actor)) {
      out.push({ beat: e.beat, actorId: e.actor, reason: 'UNKNOWN_ACTOR', message: `알 수 없는 배우 '${e.actor}'` });
    } else if (!(Number.isInteger(e.beat) && e.beat >= 1 && e.beat <= level.totalBeats)) {
      out.push({ beat: e.beat, actorId: e.actor, reason: 'BAD_ACTION', message: `${e.beat}박은 무대 박 범위(1~${level.totalBeats}) 밖` });
    }
  }
  for (const r of res.reports) {
    for (const a of r.actions) {
      if (a.ok || a.auto) continue;
      out.push({ beat: r.beat, actorId: a.actorId, reason: a.reason ?? 'BAD_ACTION', message: a.message ?? '' });
    }
  }
  out.sort((x, y) => x.beat - y.beat);
  return out;
}

const DIRS: ReadonlyArray<[number, number]> = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

/**
 * UI 메뉴용 전수: validateAction 을 통과하는 행동만. 이동은 (걸음 방식, 도착점)별 대표 경로 하나씩
 * (walk 1걸음, run 1걸음·2걸음 — 위 주석). 이동 외 행동은 손 닿는 대상 전부.
 */
export function legalActions(level: LevelData, state: SimState, actorId: ActorId, beat: number): Action[] {
  const ix = levelIndex(level);
  const st = state.actors[actorId];
  const cand: Action[] = [{ type: 'wait' }];
  if (!st || !st.cell || state.locked) return cand;
  const here = st.cell;
  const out: Action[] = [];
  const push = (a: Action): void => {
    if (validateActionCore(level, state, actorId, a, beat, null).ok) out.push(a);
  };
  push({ type: 'wait' });
  push({ type: 'perform' });
  push({ type: 'handover' });

  // 이동 (R-5.3): (걸음 방식, 도착점)마다 대표 경로 하나.
  //  - walk: 정확히 1걸음 — 이웃 칸 8방향 + 지금 칸에서 나갈 수 있는 출구.
  //  - run: 1~2걸음 — 1걸음으로 닿는 도착점(이웃 칸·출구)은 1걸음 경로가 대표, 그 밖(체비셰프 2 칸, 한 칸 건너 출구)은
  //    배열 순(8방향 순) 첫 2걸음 경로가 대표. 제자리로 돌아오는 2걸음(도착 = 출발)은 메뉴에 넣지 않는다.
  const nbrs: CellRef[] = [];
  for (const [dr, dc] of DIRS) {
    const c = { r: here.r + dr, c: here.c + dc };
    if (inGrid(level, c)) nbrs.push(c);
  }
  for (const c of nbrs) push({ type: 'move', path: [c], gait: 'walk' });
  for (const ex of level.exits) {
    if (cellIn(ex.from, here)) push({ type: 'move', path: [{ exit: ex.id }], gait: 'walk' });
  }
  const runSeen = new Set<string>();
  const pushRun = (a: Action, key: string): void => {
    if (runSeen.has(key)) return;
    if (validateActionCore(level, state, actorId, a, beat, null).ok) {
      out.push(a);
      runSeen.add(key);
    }
  };
  // run 1걸음
  for (const c of nbrs) pushRun({ type: 'move', path: [c], gait: 'run' }, `${c.r},${c.c}`);
  for (const ex of level.exits) {
    if (cellIn(ex.from, here)) pushRun({ type: 'move', path: [{ exit: ex.id }], gait: 'run' }, `exit:${ex.id}`);
  }
  // run 2걸음
  for (const m of nbrs) {
    if (cellIn(level.blocked, m)) continue;
    for (const [dr, dc] of DIRS) {
      const d = { r: m.r + dr, c: m.c + dc };
      if (!inGrid(level, d) || sameCell(d, here)) continue;
      pushRun({ type: 'move', path: [m, d], gait: 'run' }, `${d.r},${d.c}`);
    }
    for (const ex of level.exits) {
      if (cellIn(ex.from, m)) pushRun({ type: 'move', path: [m, { exit: ex.id } as ExitRef], gait: 'run' }, `exit:${ex.id}`);
    }
  }

  const wb = state.workbench[actorId] ?? [];
  // install
  for (const tid of wb) {
    const tool = ix.tool.get(tid);
    if (!tool || tool.type !== 'actuator') continue;
    for (let r = here.r - REACH; r <= here.r + REACH; r++) {
      for (let c = here.c - REACH; c <= here.c + REACH; c++) {
        const cell = { r, c };
        if (!inGrid(level, cell)) continue;
        push({ type: 'install', tool: tid, cell });
      }
    }
  }
  // attach
  const sources = [...level.wheels.map((w) => ({ id: w.id, cell: w.cell })), ...level.cues.map((q) => ({ id: q.id, cell: q.cell }))];
  const actIds: string[] = [];
  for (const t of level.tools) if (state.actuators[t.id]) actIds.push(t.id);
  for (const tid of wb) {
    const tool = ix.tool.get(tid);
    if (!tool || tool.type === 'actuator') continue;
    for (const src of sources) {
      if (chebyshev(here, src.cell) > REACH) continue;
      for (const aid of actIds) push({ type: 'attach', tool: tid, source: src.id, actuator: aid });
    }
  }
  // tune / start / stop
  for (const w of level.wheels) {
    if (chebyshev(here, w.cell) > REACH) continue;
    const ws = state.wheels[w.id];
    if (!ws) continue;
    for (const per of w.allowedPeriods) {
      for (let ph = 0; ph < per; ph++) push({ type: 'tune', wheel: w.id, period: per, phase: ph });
    }
    push(ws.running ? { type: 'stop', wheel: w.id } : { type: 'start', wheel: w.id });
  }
  // shift
  for (const aid of actIds) {
    const a = state.actuators[aid]!;
    if (a.fixed || chebyshev(here, a.cell) > REACH) continue;
    const dests: CellRef[] = [];
    for (let r = 0; r < level.rails.length; r++) if (r !== a.cell.r) dests.push({ r, c: a.cell.c });
    for (const dc of [-1, 1]) dests.push({ r: a.cell.r, c: a.cell.c + dc });
    for (const d of dests) {
      if (!inGrid(level, d)) continue;
      if (actuatorAt(level, state, d, aid) !== null) continue;
      push({ type: 'shift', actuator: aid, cell: d });
    }
  }
  return out;
}
