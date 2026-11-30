/**
 * 실패 원인 추적(순수 함수): 실패 기록 하나를 받아 "누가 · 몇 박 · 무엇을 · 어떻게 고칠지"를 줄 단위로 만든다.
 * 판정 보고서(진행한 박)·구조 시뮬레이션(전체 계획, 교대 판정 포함)·계획 점검(거부될 행동)을 함께 본다.
 * 실패 패널·결과 카드가 쓰며, 화면만 보고 고칠 배우·박을 설명할 수 있게 하는 것이 목표(D6).
 * 7단계(R-12.14): 교대 뒤 장치가 박자를 놓친 실패는 엔진 반사실 지목(blameRoleCue — 행동 하나를 빼고 다시 계산)의 culprit 을 첫 지목으로,
 * 교대 처방의 '맞는 자리의 장치'는 probeRelink(다시 걸어 계산)로 교대가 성공할 때만 쓴다. 반사실 계산은 blameFor 가 캐시한다.
 * 8단계: 침입 장치 처방(G1)·사전 설치 역할 H = 0(G2)·잔여 원인 residual(G3)·옮겨 걸기 네 갈래(G4 phaseFix·anySubposeOk)·
 * 의심 반사실(G5 blameSuspicion — suspicionFor 가 캐시)·다른 부위 줄(G6)·culprit 없을 때 처방 단서(G7)·실제 신호 도구 이름(G9).
 * 8단계 보완(처방 따라하기 결함): B1 의심 처방은 교대 보존 검사를 통과한 것만(교대 장치를 빼라 하지 않음 — 값 바꾸기·넣기 처방),
 * B2 멈춘 바퀴 교대 처방은 probeWheelStart 로 계산한 가동 박(·위상·옮겨 걸기)만, 못 찾으면 '가동해도 … 성립하지 않음(계산해 봄)',
 * 교대 예약 없음 처방도 그 박에 교대를 넣어 계산(성립 안 하면 장치 처방), I-c 의심 (1) 갈래 culprit 은 의심도 내릴 때만(culpritSuspicion).
 */
import {
  actionsForBeat,
  blameRoleCue,
  blameSuspicion,
  cellLabel,
  clockLabel,
  describeAction,
  devicesInWindow,
  isRequiredBeat,
  josa,
  linkedActuators,
  probeRelink,
  requiredBeats,
  sceneAt,
  stepBeat,
  type BlameCandidate,
  type BlameOptions,
  type BlameResidual,
  type BlameResult,
  type BlameStepCandidate,
  type SuspicionBlame,
  type SuspicionOptions,
  probeWheelStart,
  type RoleBeat,
  type SuspicionCandidate,
  type WheelStartProbe,
} from '../core';
import type { Action, ActorId, BeatReport, CueCheck, FailRecord, LevelData, Plan, PlanIssue, RoleId, SimResult, ToolId } from '../core/types';

export interface DiagLine {
  text: string;
  beat: number | null;
  actorId: ActorId | null;
  kind: 'cause' | 'fix';
}

/** 끝의 괄호 묶음('빨래집게(2레일·1열)')을 뺀 낱말로 조사를 고른다 — '빨래집게(2레일·1열)는' */
export function josaParen(word: string, kind: Parameters<typeof josa>[1]): string {
  let base = word;
  while (base.endsWith(')')) {
    let depth = 0;
    let i = base.length - 1;
    for (; i >= 0; i--) {
      if (base[i] === ')') depth++;
      else if (base[i] === '(' && --depth === 0) break;
    }
    if (i <= 0) break;
    base = base.slice(0, i);
  }
  return word + josa(base, kind).slice(base.length);
}

function fix2(x: number): string {
  return (Math.round(x * 100) / 100).toFixed(2);
}

function nameOf(level: LevelData, id: ActorId | null | undefined): string {
  return (id && level.actors.find((a) => a.id === id)?.name) || '배우';
}

function isExitMove(a: { type: string; path?: unknown[] }): boolean {
  if (a.type !== 'move' || !Array.isArray(a.path) || !a.path.length) return false;
  const last = a.path[a.path.length - 1] as { exit?: string };
  return typeof last?.exit === 'string';
}

/** 그 배우의 교대 시도(판정 보고서가 있으면 그것, 없으면 구조 시뮬레이션) */
function handoverAttempts(actorId: ActorId, reports: readonly BeatReport[], struct: SimResult) {
  const out: Array<{ beat: number; ok: boolean; dev: number; devs: number[]; role: number; reason?: string }> = [];
  const seen = new Set<number>();
  for (const src of [reports, struct.reports]) {
    for (const r of src) {
      if (!r || seen.has(r.beat)) continue;
      for (const ho of r.handovers) {
        if (ho.actorId !== actorId) continue;
        seen.add(r.beat);
        out.push({
          beat: r.beat,
          ok: ho.ok,
          dev: ho.deviceIoU.length ? Math.min(...ho.deviceIoU) : 0,
          devs: [...ho.deviceIoU],
          role: ho.roleIoU.length ? Math.min(...ho.roleIoU) : 0,
          reason: ho.reason,
        });
      }
    }
  }
  return out.sort((a, b) => a.beat - b.beat);
}

/**
 * R-5.10(STILL_BOUND): 역할 소품을 쥔 배우가 exitBeat 에 퇴장하려 할 때 먼저 교대할 필수 박.
 * fromBeat 이후 exitBeat 전의 마지막 필수 박, 없으면 exitBeat 이후 첫 필수 박(그 뒤에 퇴장).
 */
export function handoverBeatFor(level: LevelData, roleId: RoleId, exitBeat: number, fromBeat = 1): number | null {
  const before = requiredBeats(level, roleId, Math.max(1, fromBeat), exitBeat - 1);
  if (before.length) return before[before.length - 1]!;
  return requiredBeats(level, roleId, Math.max(1, fromBeat, exitBeat), level.totalBeats)[0] ?? null;
}

/** STILL_BOUND 짧은 안내: "역할을 쥔 채 퇴장 불가 — 먼저 8박(●)에 교대" */
export function stillBoundText(level: LevelData, roleId: RoleId | null, exitBeat: number, fromBeat = 1): { text: string; beat: number | null } {
  const role = roleId ? level.roles.find((r) => r.id === roleId) : undefined;
  const nb = role ? handoverBeatFor(level, role.id, exitBeat, fromBeat) : null;
  const rn = role?.name ?? '역할';
  if (nb === null) return { text: `${rn} 역할을 쥔 채 퇴장 불가 — 먼저 교대`, beat: null };
  return {
    text: nb < exitBeat ? `${rn} 역할을 쥔 채 퇴장 불가 — 먼저 ${nb}박(●)에 교대` : `${rn} 역할을 쥔 채 퇴장 불가 — ${nb}박(●)에 교대한 뒤 퇴장`,
    beat: nb,
  };
}

/** 부위 큐 표시용: 필수 큐는 '턱 큐', 걸쇠 유지 검사(R-7.4b)는 '턱 제자리' */
export function cueLabel(level: LevelData, cc: CueCheck): string {
  const rn = level.roles.find((r) => r.id === cc.roleId)?.name ?? cc.roleId;
  return cc.kind === 'hold' ? `${rn} 제자리` : `${rn} 큐`;
}

/** 가장 나쁜 서브포즈 q: 'hold' 는 ious 인덱스 = q, 'required' 는 지정 서브포즈 순 */
export function worstCueSubpose(level: LevelData, cc: CueCheck): { q: number; iou: number } | null {
  if (!cc.ious.length) return null;
  let k = 0;
  cc.ious.forEach((v, i) => {
    if (v < cc.ious[k]!) k = i;
  });
  if (cc.kind === 'hold') return { q: k, iou: cc.ious[k]! };
  const role = level.roles.find((r) => r.id === cc.roleId);
  const q = role?.designatedSubposes[k];
  return q === undefined ? null : { q, iou: cc.ious[k]! };
}

/**
 * 교대 실패 사유(HandoverCheck.reason)의 장치 안내 꼬리(엔진 stuckDeviceHint, R-12.6) 읽기:
 *   " · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열), 바퀴가 멈춘 …(…), 연결 안 된 …(…)(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 바퀴 가동(다음 박부터 효력) / 못·캠 연결"
 * 항목 순서는 가동 중 → 바퀴가 멈춤 → 연결 안 됨. 엔진은 가동 중인 장치가 있으면 연결 안 된 예비 장치를 넣지 않는다 —
 * 단 교대의 장치 IoU 가 모든 지정 서브포즈에서 0.05 미만이면(연결된 장치가 목표와 거의 안 겹침, 6단계 D1) c 뒤에 a 도 붙인다. 꼬리가 없으면 null.
 */
export function handoverDeviceHint(reason: string | undefined): { part: string; running: string[]; unlinked: string[]; stopped: string[] } | null {
  if (!reason) return null;
  const m = / · (\S+) 창 안 장치: (.+?) — [^—]+$/.exec(reason);
  if (!m) return null;
  const running: string[] = [];
  const unlinked: string[] = [];
  const stopped: string[] = [];
  for (const it of m[2]!.split(', ')) {
    const u = /^연결 안 된 (.+?)\(장치로 치지 않음\)$/.exec(it);
    if (u) unlinked.push(u[1]!);
    else if (it.startsWith('바퀴가 멈춘 ')) stopped.push(it.slice('바퀴가 멈춘 '.length));
    else if (it.startsWith('가동 중인 ')) running.push(it.slice('가동 중인 '.length));
  }
  if (!running.length && !unlinked.length && !stopped.length) return null;
  return { part: m[1]!, running, unlinked, stopped };
}

/** 교대 실패 안내 전용(엔진 HINT_DEVICE_IOU_NEAR_ZERO 와 같은 값): 연결 장치 IoU 가 모든 지정 서브포즈에서 이보다 작으면 '거의 안 겹침'(D1) */
export const NEAR_ZERO_DEVICE_IOU = 0.05;

/**
 * 꼬리에 가동 중(c)과 연결 안 됨(a)이 함께 있는가 = 연결된 장치가 목표와 거의 안 겹쳐 엔진이 a 를 붙인 경우(D1, O-9 반례 T1).
 * deviceIoU(교대의 지정 서브포즈별 장치 IoU)가 주어지면 그 값으로도 확인한다 — 하나라도 0.05 이상이면 a 는 원인이 아니다(O-9 원칙).
 */
export function nearZeroLink(
  hint: { running: string[]; unlinked: string[] } | null,
  deviceIoU?: readonly number[],
): boolean {
  if (!hint || !hint.running.length || !hint.unlinked.length) return false;
  return !deviceIoU || !deviceIoU.length || deviceIoU.every((x) => !(x >= NEAR_ZERO_DEVICE_IOU));
}

/**
 * 못·캠을 연결 안 된 장치로 옮겨 걸었다고 계산해 본 결과(E2, 엔진 probeRelink):
 * ok = 그 장치로 교대가 성공함(tools = 성공한 장치 표시 이름 — 없으면 꼬리의 연결 안 된 장치 전부), false = 옮겨 걸어도 교대 실패(ious = 그때 장치 IoU).
 * 8단계 G4(ok = false 일 때만): phaseFix = 그 연결의 바퀴 위상만 바꾸면 교대가 성공하는 위상(tool = 그 장치 표시 이름, wheelName = 바퀴 이름),
 * anySubposeOk = 원래 위상에서 지정 자세 하나라도 장치 IoU ≥ 0.80(subposeTool = 그 장치) — '자리는 맞지만 박자가 맞지 않음'.
 */
export interface RelinkVerdict {
  ok: boolean;
  ious: readonly number[];
  tools?: readonly string[];
  phaseFix?: { tool: string; wheelName: string; period: number; phase: number } | null;
  anySubposeOk?: boolean;
  subposeTool?: string;
}

/**
 * 8단계 보완(B2): 멈춘 바퀴 교대 처방을 계산으로 확인한 결과(엔진 probeWheelStart — 교대 전 빈 박에 '가동'을 넣어 교대를 다시 계산).
 *  - 'start'  : start 박에 그 배우가 가동하면 교대 성공(가장 늦은 박)
 *  - 'retune' : 가동만으로는 안 되고, retune 박 조정의 위상을 바꾸고 start 박에 가동하면 교대 성공
 *  - 'relink' : 그래도 안 되고, 멈춘 장치에 건 못·캠을 창 안의 연결 안 된 장치로 옮겨 걸고 start 박에 가동하면 교대 성공
 *  - 'none'   : 교대 전 박마다 가동(과 기존 조정 위상)을 넣어 봤지만 교대가 성립하지 않음
 *  - 'unknown': 계산하지 못함(장치·바퀴를 못 찾음·예산 초과)
 * 이름은 표시용(배우·바퀴 이름).
 */
export interface RestartVerdict {
  kind: 'start' | 'retune' | 'relink' | 'none' | 'unknown';
  handoverBeat: number;
  wheelName: string;
  start?: { beat: number; actor: string };
  retune?: { beat: number; actor: string; period: number; phase: number };
  /** 'relink': relink.beat 박 {signal}을 {device}(연결 안 된 장치 표시 이름)로 옮겨 걸고 start 박에 가동 */
  relink?: { beat: number; signal: string; device: string };
}

/** B2: 멈춘 바퀴 처방 문구(stopped = 꼬리의 '바퀴가 멈춘' 장치 표시 이름들) */
export function restartFixText(stopped: readonly string[], rv: RestartVerdict | null | undefined): string {
  const who = stopped.join('·');
  const H = rv?.handoverBeat;
  if (rv?.kind === 'start' && rv.start)
    return `${who}의 바퀴가 멈춰 있음: ${rv.start.beat}박에 ${josa(rv.start.actor, '이/가')} ${rv.wheelName} ‘가동’(다음 박부터 효력 — 그러면 ${H}박 교대 성공, 다시 계산해 확인)`;
  if (rv?.kind === 'retune' && rv.retune && rv.start)
    return `${who}의 바퀴가 멈춰 있고 위상도 맞지 않음: ${rv.retune.beat}박 조정을 주기 ${rv.retune.period}·위상 ${josa(String(rv.retune.phase), '(으)로')} 바꾸고 ${rv.start.beat}박에 ${josa(rv.start.actor, '이/가')} ${rv.wheelName} ‘가동’(그러면 ${H}박 교대 성공 — 다시 계산해 확인)`;
  if (rv?.kind === 'relink' && rv.relink && rv.start)
    return `${who}의 바퀴가 멈춰 있고 연결된 장치도 목표와 맞지 않음: ${rv.relink.beat}박 ${josa(rv.relink.signal, '을/를')} ${josaParen(rv.relink.device, '(으)로')} 옮겨 걸고 ${rv.start.beat}박에 ${josa(rv.start.actor, '이/가')} ${rv.wheelName} ‘가동’(그러면 ${H}박 교대 성공 — 다시 계산해 확인)`;
  if (rv?.kind === 'none')
    return `${who}의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) ${H}박 교대가 성립하지 않음(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인`;
  if (rv?.kind === 'unknown')
    return `${who}의 바퀴가 멈춰 있음: 교대 전 박에 바퀴 ‘가동’(다음 박부터 효력) (계산으로 확인하지 못함 — 가동 박에 따라 장치 자세의 홀짝이 달라짐)`;
  return `${who}의 바퀴가 멈춰 있음: 교대 전 박에 바퀴 ‘가동’(다음 박부터 효력)`;
}

/**
 * 교대 실패를 고칠 것(처방): 장치 안내 꼬리가 있으면 그에 맞게(가동 중 → 주기·위상·자리 / 멈춤 → 가동 / 연결 안 됨 → 연결),
 * 없으면 레일·위상·가동 점검. 가동 중인 장치가 있으면 연결 안 된 예비 장치는 원인이 아니므로 처방하지 않는다(O-9).
 * 예외(D1): 꼬리에 가동 중(c)과 연결 안 됨(a)이 함께 오면(연결된 장치가 목표와 거의 안 겹침) 맨 앞에 옮겨 걸기 처방을 두고
 * c 처방을 '또는'으로 잇는다. 옮겨 걸기 문구는 opts.relink(E2 — 다시 걸어 교대를 계산해 본 결과)로 정한다:
 *  - relink.ok = true  → '못·캠을 맞는 자리의 장치(연결 안 된 …)로 옮겨 걸기'(그 장치로 교대가 성공함이 계산으로 확인됨)
 *  - relink.ok = false, phaseFix 있음(8단계 G4) → '창 안의 연결 안 된 장치(…)는 자리는 맞음 — {b}박 {못·캠}을 그 장치로 옮겨 걸고
 *    {바퀴} 위상을 {p}로 조정(교대 전 빈 박)'(위상만 바꾼 가정으로 교대 성공이 계산으로 확인됨)
 *  - relink.ok = false, anySubposeOk(G4) → '창 안의 연결 안 된 장치(…)는 자리는 맞지만 박자가 맞지 않음 — {b}박 {못·캠}을 옮겨 걸고 바퀴 주기·위상 확인'
 *  - relink.ok = false, 그 밖 → '창 안의 연결 안 된 장치(…)도 지금 자리로는 맞지 않음(… 장치 IoU …) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결'
 *  - relink 없음(연결 예약을 못 찾아 계산 못 함) → 중립 '창 안의 연결 안 된 장치(…)로 옮겨 걸어 보기'
 * opts.link = 그 엉뚱한 연결 예약(박·도구 이름)을 알면 그 박을 짚는다.
 */
export function handoverFixText(
  reason: string | undefined,
  opts: { deviceIoU?: readonly number[]; link?: { beat: number; tool: string } | null; relink?: RelinkVerdict | null; restart?: RestartVerdict | null } = {},
): string {
  const hint = handoverDeviceHint(reason);
  if (!hint) return '장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인';
  const parts: string[] = [];
  const near = nearZeroLink(hint, opts.deviceIoU);
  if (near) {
    const NEAR = '연결된 장치가 목표와 거의 겹치지 않음: ';
    const all = hint.unlinked.join('·');
    const rl = opts.relink ?? null;
    const what = opts.link ? `${opts.link.beat}박 ${josa(opts.link.tool, '을/를')} ` : '못·캠을 ';
    if (rl && !rl.ok && rl.phaseFix) {
      // G4: 자리는 맞고 박자(위상)만 틀림 — 위상만 바꾼 가정으로 교대 성공이 계산으로 확인됨
      const pf = rl.phaseFix;
      parts.push(
        `${NEAR}창 안의 연결 안 된 장치(${pf.tool})는 자리는 맞음 — ${what}그 장치로 옮겨 걸고 ${pf.wheelName} 위상을 ${josa(String(pf.phase), '(으)로')} 조정(교대 전 빈 박)`,
      );
    } else if (rl && !rl.ok && rl.anySubposeOk) {
      // G4: 지정 자세 하나는 맞음(자리는 맞음) — 어느 위상으로도 교대가 성립하진 않아 주기·위상을 확인하게 한다
      parts.push(`${NEAR}창 안의 연결 안 된 장치(${rl.subposeTool ?? all})는 자리는 맞지만 박자가 맞지 않음 — ${what}옮겨 걸고 바퀴 주기·위상 확인`);
    } else if (rl && !rl.ok) {
      // E2: 옮겨 걸어도 교대 실패 — '맞는 자리'라고 단정하지 않는다
      const low = rl.ious.length > 0 && Math.min(...rl.ious) < 0.8;
      const who = opts.link ? what : '';
      const ev = low ? `(${who}옮겨 걸어도 장치 IoU ${rl.ious.map(fix2).join('/')} < 0.80)` : `(${who}옮겨 걸어도 교대 실패)`;
      parts.push(`${NEAR}창 안의 연결 안 된 장치(${all})도 지금 자리로는 맞지 않음${ev} — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결`);
    } else {
      // 조사는 괄호 앞 낱말('장치', 받침 없음)에 맞춘다
      const spare = rl ? `맞는 자리의 장치(연결 안 된 ${rl.tools?.length ? rl.tools.join('·') : all})로` : `창 안의 연결 안 된 장치(${all})로`;
      const verb = rl ? '옮겨 걸기' : '옮겨 걸어 보기';
      parts.push(
        opts.link
          ? `${NEAR}${opts.link.beat}박 ${opts.link.tool} 연결을 ${spare} ${verb}`
          : `${NEAR}못·캠을 ${spare} ${verb}(교대 전 빈 박(○)에 연결)`,
      );
    }
  }
  if (hint.running.length)
    parts.push(`${near ? '또는 ' : ''}교대 전 박에 ${hint.running.join('·')}의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게`);
  // B2: 멈춘 바퀴 — 가동 박을 계산으로 확인한 결과(opts.restart)로 박·배우를 정한다. 확인 못 하면 단서를 붙인다(restartFixText)
  if (hint.stopped.length) parts.push(restartFixText(hint.stopped, opts.restart));
  // B2 'relink' 이면 연결 안 된 장치로 옮겨 거는 처방이 이미 앞에 있다
  if (hint.unlinked.length && !hint.running.length && opts.restart?.kind !== 'relink')
    parts.push(`${hint.part} 창 안 ${hint.unlinked.join('·')}에 신호가 없어 장치로 치지 않음: 교대 전 빈 박(○)에 못·캠으로 바퀴에 연결`);
  return parts.join(' / ');
}

/** 걸쇠 유지(hold) 실패의 까닭 말: moved=false(잠금 뒤에만) 는 '멈춘 채 틀린 자세', 그 밖(움직임·옛 기록)은 '빈 박에 움직임' */
export function holdWhy(cc: Pick<CueCheck, 'moved'>): string {
  return cc.moved === false ? '멈춘 채 틀린 자세' : '빈 박에 움직임';
}

/**
 * 이동·행동 미리보기 문장(엔진이 그 박을 진행할 때와 같은 판정 보고서): 경고(◉ 노출·△ 오차)를 맨 앞에 둔다 —
 * 휴대폰에서 판정 줄이 가로로 넘쳐도 경고가 보이는 칸 안에 남게(O-8·L-11). warn = 경고 부분('' = 없음), rest = 수치 부분.
 */
export function previewParts(
  level: LevelData,
  r: Pick<BeatReport, 'minIoU' | 'maxExposure' | 'exposureAdded' | 'errorAdded' | 'exposedActors' | 'cueChecks'>,
): { warn: string; rest: string } {
  const names = r.exposedActors.map((id) => level.actors.find((a) => a.id === id)?.name ?? id).join('·');
  const warn: string[] = [];
  if (r.exposureAdded) warn.push(`◉ +${r.exposureAdded} 노출 예상(${names})`);
  if (r.errorAdded) {
    const why = errorCauses(level, r).join(' · ');
    warn.push(`△ +${r.errorAdded} 오차 예상${why ? `(${why})` : ''}`);
  }
  return { warn: warn.join(' · '), rest: `윤곽 IoU 최소 ${fix2(r.minIoU)} · 노출 최대 ${Math.round(r.maxExposure * 100)}%` };
}

export function previewInfo(level: LevelData, r: Parameters<typeof previewParts>[1]): string {
  const { warn, rest } = previewParts(level, r);
  return warn ? `${warn} · ${rest}` : rest;
}

/**
 * 오차 +4 의 까닭(짧은 글): 걸쇠 유지 실패는 '턱 제자리 0.14: 빈 박에 움직임'(움직이지 않고 틀린 자세면 '…: 멈춘 채 틀린 자세'),
 * 필수 큐 실패는 '꼬리 큐 0.63', 윤곽은 '윤곽 IoU 0.88'. 판정 막대·타임라인·미니 타임라인·미리보기·실패 원인 줄이 같은 말을 쓴다.
 */
export function errorCauses(level: LevelData, rep: Pick<BeatReport, 'cueChecks' | 'minIoU'>): string[] {
  const out: string[] = [];
  for (const cc of rep.cueChecks) {
    if (cc.ok) continue;
    const min = cc.ious.length ? Math.min(...cc.ious) : 0;
    out.push(cc.kind === 'hold' ? `${cueLabel(level, cc)} ${fix2(min)}: ${holdWhy(cc)}` : `${cueLabel(level, cc)} ${fix2(min)}`);
  }
  if (rep.minIoU < 0.9) out.push(`윤곽 IoU ${fix2(rep.minIoU)}`);
  return out;
}

/**
 * 박 진행 알림 한 줄(스크린리더 polite 영역 하나, O-18): '3박 20:53:30 — ✓ 문제 없음 · 의심 0/30'.
 * 실패 > 오차(까닭) > 노출(누가) 순. failName = 실패 사유 이름(화면 라벨과 같게 호출 측이 준다).
 */
export function beatAnnouncement(
  level: LevelData,
  rep: Pick<BeatReport, 'beat' | 'failures' | 'errorAdded' | 'exposureAdded' | 'exposedActors' | 'suspicionAfter' | 'cueChecks' | 'minIoU'>,
  failName: (f: FailRecord) => string = (f) => f.reason,
): string {
  const parts: string[] = [];
  if (rep.failures.length) parts.push(`✕ 실패: ${rep.failures.map((f) => `${failName(f)}${f.actorId ? `(${nameOf(level, f.actorId)})` : ''}`).join(', ')}`);
  if (rep.errorAdded) {
    const why = errorCauses(level, rep).join(' · ');
    parts.push(`△ 오차 +4${why ? `(${why})` : ''}`);
  }
  if (rep.exposureAdded) parts.push(`◉ 노출 +10(${rep.exposedActors.map((a) => nameOf(level, a)).join('·')})`);
  if (!parts.length) parts.push('✓ 문제 없음');
  return `${rep.beat}박 ${clockLabel(level, rep.beat)} — ${parts.join(' · ')} · 의심 ${rep.suspicionAfter}/${level.suspicionLimit}`;
}

/** 그 역할 장치: 역할을 처음 맡은 배우가 만든 비고정 작동기(없으면 비고정 작동기 전부) */
function roleDevicePool(level: LevelData, roleId: RoleId, ctx: { struct: SimResult }, beat: number): Set<string> {
  const holder = level.actors.find((a) => a.roleId === roleId);
  const st = ctx.struct.states[Math.min(beat, ctx.struct.states.length - 1)];
  if (!st) return new Set();
  const acts = Object.values(st.actuators).filter((a) => !a.fixed);
  const mine = acts.filter((a) => holder && a.installedBy === holder.id);
  return new Set((mine.length ? mine : acts).map((a) => a.toolId));
}

/** 그 역할 장치(역할을 처음 맡은 배우가 만든 작동기)를 움직이는 바퀴와, 계획에서 그 바퀴를 조정·연결한 박 */
function roleDeviceWheels(level: LevelData, roleId: RoleId, ctx: { struct: SimResult; plan: Plan }, beat: number) {
  const st = ctx.struct.states[Math.min(beat, ctx.struct.states.length - 1)];
  if (!st) return [];
  const pool = roleDevicePool(level, roleId, ctx, beat);
  const out: Array<{ wheelId: string; name: string; period: number; phase: number; running: boolean; tune: { beat: number; actor: ActorId } | null; attach: { beat: number; actor: ActorId; tool: string } | null }> = [];
  for (const sg of Object.values(st.signals)) {
    if (!pool.has(sg.actuatorId)) continue;
    const w = st.wheels[sg.sourceId];
    if (!w || out.some((o) => o.wheelId === w.id)) continue;
    const spec = level.wheels.find((x) => x.id === w.id);
    const tunes = ctx.plan.entries.filter((e) => e.action.type === 'tune' && e.action.wheel === w.id && e.beat <= beat);
    const t = tunes[tunes.length - 1];
    const at = ctx.plan.entries.find((e) => e.action.type === 'attach' && e.action.source === w.id && e.action.actuator === sg.actuatorId);
    out.push({
      wheelId: w.id,
      name: spec?.name ?? w.id,
      period: w.period,
      phase: w.phase,
      running: w.running,
      tune: t ? { beat: t.beat, actor: t.actor } : null,
      attach: at && at.action.type === 'attach' ? { beat: at.beat, actor: at.actor, tool: at.action.tool } : null,
    });
  }
  return out;
}

/** 구조 시뮬레이션에서 그 박 그 배우의 행동이 받아들여졌는가(보고서가 없으면 받아들여진 것으로 본다) */
function acceptedEntry(ctx: { struct: SimResult }, beat: number, actor: ActorId): boolean {
  const r = ctx.struct.reports[beat - 1];
  const res = r?.actions.find((x) => x.actorId === actor);
  return !res || res.ok;
}

export interface StuckPointer {
  beat: number;
  actor: ActorId;
  text: string;
  kind: 'stop' | 'start' | 'tune' | 'shift' | 'install' | 'attach';
  /** true = 첫 지목(첫 큐 실패 박 F 직전의 마지막 장치·바퀴 행동, 같은 박이면 모두), false = 둘째(참고 하나) */
  primary: boolean;
  /** shift: 옮기기 전 칸(예 '1레일·5열') — 처방 '원래 자리(…)로' */
  from?: string;
}

/** 사전 설치 역할(처음부터 아무 배우도 쥐지 않은 역할 — 리허설 2 턱): 교대 없이 장치가 맡으므로 H = 0(레벨 시작)으로 본다(8단계 G2) */
export function preinstalledRole(level: LevelData, roleId: RoleId): boolean {
  return level.roles.some((r) => r.id === roleId) && !level.actors.some((a) => a.roleId === roleId);
}

/** 그 역할의 마지막 성공 교대 박(beforeBeat 전) — 판정 보고서 먼저, 없으면 구조 시뮬레이션(교대 판정은 늘 계산됨). 사전 설치 역할은 0(G2) */
function roleHandoverBeat(
  roleId: RoleId,
  ctx: { struct: SimResult; reports?: readonly BeatReport[] },
  beforeBeat: number,
  level?: LevelData,
): number | null {
  for (const src of [ctx.reports ?? [], ctx.struct.reports]) {
    let last: number | null = null;
    for (const r of src) if (r && r.beat < beforeBeat && r.handovers.some((h) => h.roleId === roleId && h.ok)) last = Math.max(last ?? 0, r.beat);
    if (last !== null) return last;
  }
  return level && preinstalledRole(level, roleId) ? 0 : null;
}

/**
 * 잠금 뒤 '멈춘 채 틀린 자세'를 고칠 박의 기준(6단계 D2): 그 역할의 교대 박 H 뒤에서 그 역할 부위 큐(필수 'required' 또는
 * 걸쇠 유지 'hold')가 처음 실패한 박 F. 판정 보고서가 없거나 교대가 없으면 F = beforeBeat. level 을 주면 사전 설치 역할은 H = 0(G2).
 * 반환 kind = F 박에 실패한 큐의 종류(문구 '●…큐' / '○…제자리').
 */
export function roleBreakBeat(
  roleId: RoleId,
  ctx: { struct: SimResult; reports?: readonly BeatReport[] },
  beforeBeat: number,
  level?: LevelData,
): { handover: number | null; first: number; kind: 'required' | 'hold' | null } {
  const H = roleHandoverBeat(roleId, ctx, beforeBeat, level);
  if (H === null || !ctx.reports?.length) return { handover: H, first: beforeBeat, kind: null };
  let best: { first: number; kind: 'required' | 'hold' } | null = null;
  for (const r of ctx.reports) {
    if (!r || r.beat <= H || r.beat > beforeBeat || (best && r.beat >= best.first)) continue;
    const cc = r.cueChecks.find((c) => c.roleId === roleId && !c.ok);
    if (cc) best = { first: r.beat, kind: cc.kind === 'hold' ? 'hold' : 'required' };
  }
  return { handover: H, first: best?.first ?? beforeBeat, kind: best?.kind ?? null };
}

/** 교대 박 H 의 장치 마스크에 든 연결 장치(R-12.6: 박 시작에 신호가 걸린 비고정 작동기 중 지정 서브포즈에 부위 창에 닿은 것) */
function handoverDevices(level: LevelData, roleId: RoleId, ctx: { struct: SimResult; plan: Plan }, H: number): Set<string> {
  const role = level.roles.find((r) => r.id === roleId);
  // H = 0(사전 설치 역할, G2): 0박 상태의 연결 장치를 1박 지정 서브포즈 장면으로 본다
  const prev = ctx.struct.states[Math.max(0, H - 1)];
  const out = new Set<string>();
  if (!role || !prev) return out;
  const linked = linkedActuators(prev);
  const beat = Math.max(1, H);
  const acts = actionsForBeat(ctx.plan, beat);
  for (const q of role.designatedSubposes) {
    for (const id of devicesInWindow(level, sceneAt(level, prev, acts, beat, q), role.partId)) {
      const a = prev.actuators[id];
      if (a && !a.fixed && linked.has(id)) out.add(id);
    }
  }
  return out;
}

/** 장치·바퀴 행동이 같은 대상(같은 바퀴 / 같은 작동기)을 건드리는가 — 둘째 지목을 고를 때 */
function sameTarget(a: Action, b: Action): boolean {
  const key = (x: Action): string | null =>
    x.type === 'tune' || x.type === 'start' || x.type === 'stop'
      ? `w:${x.wheel}`
      : x.type === 'shift'
        ? `a:${x.actuator}`
        : x.type === 'install'
          ? `a:${x.tool}`
          : x.type === 'attach'
            ? `a:${x.actuator}`
            : null;
  const ka = key(a);
  return ka !== null && ka === key(b);
}

/**
 * 잠금 뒤 빈 박에 장치가 '움직임 없이 직전 자세와 다른 자세로 멈춰 있음'(CueCheck.moved=false, O-12) 일 때 고칠 박(6단계 D2 지목 기준):
 *  1) 그 역할의 교대 박 H 뒤 첫 부위 큐 실패 박 F(roleBreakBeat).
 *  2) 그 역할 장치 = H 의 장치 마스크에 든 연결 장치(handoverDevices)와 그 동력 바퀴. 교대가 없으면 예전 장치 묶음(roleDevicePool).
 *  3) F 전(박 < F — 행동은 다음 박부터 효력) 그 장치·바퀴에 대한 받아들여진 계획 행동(정지·가동·조정·옮기기·설치·연결) 중
 *     가장 늦은 박의 것을 첫 지목(같은 박에 여럿이면 모두).
 *  4) 둘째 하나: 첫 지목이 정지면 그 바퀴의 다음 재가동(F 뒤여도 — 정지·재가동 짝), 아니면 그 전의 같은 대상 행동(바퀴 이전 조정·
 *     작동기 설치), 없으면 그 전의 가장 늦은 행동.
 *  해당 행동이 없으면 예전 방식(그 장치 설치·신호 연결 박).
 * 7단계(R-12.14)부터는 반사실 지목(culprit)이 없을 때의 대체다. opts.exclude = 지목하지 않을 (박, 배우) 키(`${박}|${배우}`) —
 * 반사실 지목의 noop 후보(같은 값 조정·가동 중 가동·정지 중 정지: 빼도 결과가 같음)를 넘긴다.
 */
export function stuckDevicePointers(
  level: LevelData,
  roleId: RoleId,
  ctx: { struct: SimResult; plan: Plan; reports?: readonly BeatReport[] },
  beforeBeat: number,
  opts: { exclude?: ReadonlySet<string> } = {},
): StuckPointer[] {
  const who = (id: ActorId) => nameOf(level, id);
  const role = level.roles.find((r) => r.id === roleId);
  const rn = role?.name ?? roleId;
  const brk = roleBreakBeat(roleId, ctx, beforeBeat, level);
  const F = brk.first;
  const fromH = brk.handover !== null ? handoverDevices(level, roleId, ctx, brk.handover) : new Set<string>();
  const devs = fromH.size ? fromH : roleDevicePool(level, roleId, ctx, beforeBeat);
  // 동력 바퀴: 교대 박 시작·F 박 시작 상태의 신호 + 계획의 연결 예약(F 전)
  const wheelIds = new Set<string>();
  const isWheel = (id: string) => level.wheels.some((w) => w.id === id);
  for (const idx of [brk.handover !== null ? brk.handover - 1 : -1, F - 1, beforeBeat - 1]) {
    const st = idx >= 0 ? ctx.struct.states[Math.min(idx, ctx.struct.states.length - 1)] : undefined;
    for (const sg of Object.values(st?.signals ?? {})) if (devs.has(sg.actuatorId) && isWheel(sg.sourceId)) wheelIds.add(sg.sourceId);
  }
  for (const e of ctx.plan.entries)
    if (e.action.type === 'attach' && e.beat < F && devs.has(e.action.actuator) && isWheel(e.action.source)) wheelIds.add(e.action.source);
  const touches = (a: Action): boolean =>
    ((a.type === 'stop' || a.type === 'start' || a.type === 'tune') && wheelIds.has(a.wheel)) ||
    (a.type === 'shift' && devs.has(a.actuator)) ||
    (a.type === 'install' && devs.has(a.tool)) ||
    (a.type === 'attach' && (devs.has(a.actuator) || wheelIds.has(a.source)));
  const order = (id: ActorId) => level.actors.findIndex((a) => a.id === id);
  const accepted = (e: { beat: number; actor: ActorId }) => acceptedEntry(ctx, e.beat, e.actor);
  const skip = (e: { beat: number; actor: ActorId }) => !!opts.exclude?.has(`${e.beat}|${e.actor}`);
  const ents = ctx.plan.entries
    .filter((e) => e.beat < F && touches(e.action) && accepted(e) && !skip(e))
    .sort((a, b) => a.beat - b.beat || order(a.actor) - order(b.actor));
  if (!ents.length) return legacyStuckPointers(level, ctx, devs, wheelIds, beforeBeat);

  const stoppedBefore = (wheel: string, beat: number) =>
    ctx.plan.entries.some((x) => x.action.type === 'stop' && x.action.wheel === wheel && x.beat < beat && accepted(x));
  const brkTail =
    brk.kind === 'hold' ? ` — 그 뒤 ${F}박(○) ${rn} 제자리부터 어긋남` : brk.kind === 'required' ? ` — 그 뒤 ${F}박(●) ${rn} 큐부터 어긋남` : '';
  const make = (e: (typeof ents)[number], primary: boolean): StuckPointer => {
    const a = e.action;
    const head = `${e.beat}박 ${who(e.actor)}: `;
    const tail = primary ? brkTail : '';
    switch (a.type) {
      case 'stop':
        return { beat: e.beat, actor: e.actor, primary, kind: 'stop', text: `${head}${describeAction(level, a)}${tail}` };
      case 'start': {
        const re = stoppedBefore(a.wheel, e.beat);
        const wn = level.wheels.find((w) => w.id === a.wheel)?.name ?? a.wheel;
        return { beat: e.beat, actor: e.actor, primary, kind: 'start', text: `${head}${wn} ${re ? '재가동' : '가동'}${tail}` };
      }
      case 'shift': {
        const st = ctx.struct.states[e.beat - 1];
        const c0 = st?.actuators[a.actuator]?.cell;
        const from = c0 ? cellLabel(level, c0) : undefined;
        return {
          beat: e.beat,
          actor: e.actor,
          primary,
          kind: 'shift',
          from,
          text: `${head}${describeAction(level, a)}${from ? `(원래 ${from})` : ''}${tail}`,
        };
      }
      case 'tune':
        return { beat: e.beat, actor: e.actor, primary, kind: 'tune', text: `${head}${describeAction(level, a)}${tail}` };
      case 'install':
        return { beat: e.beat, actor: e.actor, primary, kind: 'install', text: `${head}${describeAction(level, a)}${tail}` };
      default:
        return { beat: e.beat, actor: e.actor, primary, kind: 'attach', text: `${head}${describeAction(level, a)}${tail}` };
    }
  };
  const b1 = ents[ents.length - 1]!.beat;
  const first = ents.filter((e) => e.beat === b1);
  const out = first.map((e) => make(e, true));
  let second: (typeof ents)[number] | undefined;
  const stopWheels = first.flatMap((e) => (e.action.type === 'stop' ? [e.action.wheel] : []));
  if (stopWheels.length) {
    second = ctx.plan.entries
      .filter((x) => x.action.type === 'start' && stopWheels.includes(x.action.wheel) && x.beat > b1 && accepted(x))
      .sort((a, b) => a.beat - b.beat)[0];
  }
  if (!second) {
    // 그 전의 행동 중 첫 지목과 가장 가까운 것: 같은 대상·같은 종류(이전 조정 = 그 전 값) → 같은 대상의 설치(옮기기면 원래 자리) → 같은 대상 → 아무것
    const earlier = ents.filter((e) => e.beat < b1);
    const last = <T,>(xs: T[]): T | undefined => xs[xs.length - 1];
    const sameT = earlier.filter((e) => first.some((p) => sameTarget(p.action, e.action)));
    second =
      last(sameT.filter((e) => first.some((p) => p.action.type === e.action.type))) ??
      (first.some((p) => p.action.type === 'shift') ? last(sameT.filter((e) => e.action.type === 'install')) : undefined) ??
      last(sameT) ??
      last(earlier);
  }
  if (second) out.push(make(second, false));
  return out;
}

/** 예전 방식(장치·바퀴 행동이 하나도 없을 때): 그 장치 설치·신호 연결 박 */
function legacyStuckPointers(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  pool: Set<string>,
  wheelIds: Set<string>,
  beforeBeat: number,
): StuckPointer[] {
  const out: StuckPointer[] = [];
  for (const e of ctx.plan.entries) {
    if (e.beat >= beforeBeat || !acceptedEntry(ctx, e.beat, e.actor)) continue;
    const a = e.action;
    const text = `${e.beat}박 ${nameOf(level, e.actor)}: ${describeAction(level, a)}`;
    if (a.type === 'install' && pool.has(a.tool)) out.push({ beat: e.beat, actor: e.actor, kind: 'install', primary: true, text });
    else if (a.type === 'attach' && pool.has(a.actuator) && wheelIds.has(a.source)) out.push({ beat: e.beat, actor: e.actor, kind: 'attach', primary: true, text });
  }
  return out.sort((a, b) => a.beat - b.beat).slice(0, 3);
}

/**
 * moved=false 처방: 첫 지목 행동 종류에 맞춘 한 줄(정지·재가동 / 옮기기 / 조정 / 가동 / 설치·연결).
 * opts.was = 조정의 '그 전 값'(반사실 지목 후보의 박 시작 값 '주기 P·위상 Q', null = 쓰지 않음). 없으면 둘째 지목(이전 조정) 글에서 읽는다.
 */
function stuckFixText(rn: string, ptrs: StuckPointer[], opts: { was?: string | null } = {}): string {
  const head = roleFixHead(rn);
  if (!ptrs.length) return `${head}바퀴 정지·재가동·주기 변경이나 장치 옮기기로 필수 박 동작·자세가 어긋났는지 확인`;
  const prim = ptrs.filter((p) => p.primary);
  const beatsOf = (k: StuckPointer['kind'], list = prim) => [...new Set(list.filter((p) => p.kind === k).map((p) => `${p.beat}박`))];
  const parts: string[] = [];
  if (prim.some((p) => p.kind === 'stop')) {
    const st = beatsOf('stop');
    const sa = beatsOf('start', ptrs);
    parts.push(`${st.join('·')} 정지${sa.length ? `·${sa.join('·')} 재가동을` : '를'} 빼거나 바퀴 위상을 다시 맞추기(멈춘 동안 필수 박 동작이 빠짐)`);
  }
  for (const p of prim.filter((x) => x.kind === 'shift'))
    parts.push(`${p.beat}박 옮기기를 빼거나 장치를 원래 자리${p.from ? `(${p.from})` : ''}로 되돌리기(옮긴 자리에선 그림자 크기·위치가 목표와 달라짐)`);
  if (prim.some((p) => p.kind === 'tune')) {
    const prevTune = ptrs.find((p) => !p.primary && p.kind === 'tune');
    const was = opts.was !== undefined ? opts.was ?? undefined : prevTune ? /주기 \d+·위상 \d+/.exec(prevTune.text)?.[0] : undefined;
    parts.push(`${beatsOf('tune').join('·')} 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게${was ? ` · 그 전 값 ${was}` : ''})`);
  }
  if (prim.some((p) => p.kind === 'start') && !prim.some((p) => p.kind === 'stop')) parts.push(`${beatsOf('start').join('·')} 가동 박과 바퀴 위상을 다시 맞추기`);
  if (prim.some((p) => p.kind === 'install')) parts.push(`${beatsOf('install').join('·')} 설치 자리(레일·열 — 조명 쪽일수록 그림자가 큼)를 확인`);
  if (prim.some((p) => p.kind === 'attach')) parts.push(`${beatsOf('attach').join('·')} 못·캠 연결(어느 바퀴·어느 장치)과 바퀴 위상을 확인`);
  return `${head}${parts.join(' / ')}`;
}

/** 장치 처방 머리(잠금 뒤 걸쇠 유지·필수 박 큐·의심 공통) */
function roleFixHead(rn: string): string {
  return `${rn} 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — `;
}

// ───────────── 반사실 지목(R-12.14, 7단계 E1) ─────────────

/**
 * 실패 패널의 반사실 지목 계산 한도: 시도 8회(엔진 기본) · 진행 박 수 160(결정적 상한 — 판정 1박 ≈ 1~2ms 라 최악에도 체감 지연이 없게).
 * 지금 사례(종합 무대 M1~M13·O-12)는 시도 1~6회·진행 2~67박이라 한도에 닿지 않는다.
 */
export const DIAG_BLAME_LIMITS: Readonly<{ maxSims: number; maxSimBeats: number }> = { maxSims: 8, maxSimBeats: 160 };

const BLAME_CACHE_MAX = 24;
const blameCache = new Map<string, BlameResult | null>();

/**
 * 실패 패널의 의심 반사실(blameSuspicion, 8단계 G5) 한도: 시도 8회 · 진행 박 수 100. 의심 반사실은 교대 뒤 역할 큐 culprit 이 없을 때만 부른다.
 * 근거(브라우저 실측, 패널 열림까지): culprit 이 없는 저장 해법 main-wrong-phase 55박 SUSPICION 이 진행 박 160 이면 200~222ms,
 * 120 이면 177~219ms(Pixel 7 에뮬레이션·1280×800)라 200ms 를 넘어 100 으로 낮춤(판정 1박 ≈ 1.5~2ms). 의심 culprit 시험 하나는
 * 최대 failBeat − 후보 박 + 1 박이라 S 직전 후보(U8: 9박 → 32박 = 24박)는 그대로 찾는다.
 * 8단계 보완(B1): 교대 보존 검사·값 바꾸기 가정 시험(판정 없는 진행, 1박 ≈ 0.07ms)은 따로 900박(≈ 60ms)까지.
 */
export const DIAG_SUSPICION_LIMITS: Readonly<{ maxSims: number; maxSimBeats: number; maxProbeBeats: number }> = { maxSims: 8, maxSimBeats: 100, maxProbeBeats: 900 };

const suspicionCache = new Map<string, SuspicionBlame | null>();

function lruGet<T>(m: Map<string, T>, key: string): { hit: boolean; v?: T } {
  if (!m.has(key)) return { hit: false };
  const v = m.get(key)!;
  m.delete(key);
  m.set(key, v);
  return { hit: true, v };
}

function lruSet<T>(m: Map<string, T>, key: string, v: T): void {
  m.set(key, v);
  while (m.size > BLAME_CACHE_MAX) m.delete(m.keys().next().value as string);
}

/** 반사실 계산 횟수(캐시 밖에서 실제로 계산한 횟수 — 테스트·측정용) */
export const blameComputeCount = { role: 0, suspicion: 0 };

/**
 * 의심 반사실 지목(엔진 blameSuspicion)을 실패 패널용으로 부른다 — 같은 계획·같은 실패 박(과 한도)은 한 번만 계산(LRU).
 * 예외가 나면 null(일반 문구로).
 */
export function suspicionFor(
  level: LevelData,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  failBeat: number,
  opts: SuspicionOptions = {},
): SuspicionBlame | null {
  const o: SuspicionOptions = { ...DIAG_SUSPICION_LIMITS, ...opts };
  const key = `${level.id}|S|${failBeat}|${Math.min(failBeat, ctx.reports.length)}|${o.maxSims}|${o.maxSimBeats}|${o.maxProbeBeats}|${JSON.stringify(o.prefer ?? [])}|${JSON.stringify(ctx.plan.entries)}`;
  const c = lruGet(suspicionCache, key);
  if (c.hit) return c.v ?? null;
  let r: SuspicionBlame | null = null;
  try {
    blameComputeCount.suspicion++;
    r = blameSuspicion(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, failBeat, o);
  } catch {
    r = null;
  }
  lruSet(suspicionCache, key, r);
  return r;
}

/**
 * 반사실 지목(엔진 blameRoleCue)을 실패 패널용으로 부른다 — 같은 계획·같은 역할·같은 실패 박(과 한도)은 한 번만 계산(LRU).
 * sim = 구조 시뮬레이션 states(계획 전체) + 판정 보고서(진행한 박) — 엔진 계약상 같은 답. untilBeat = 실패 박(F 를 그 이하에서만 찾음).
 * 예외가 나면 null(지목 없이 예전 안내로).
 */
export function blameFor(
  level: LevelData,
  roleId: RoleId,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  untilBeat: number,
  opts: BlameOptions = {},
): BlameResult | null {
  const o: BlameOptions = { ...DIAG_BLAME_LIMITS, ...opts, untilBeat };
  const limit = Math.min(untilBeat, ctx.reports.length);
  const base = `${level.id}|${roleId}|${limit}|${o.maxSims}|${o.maxSimBeats}|${JSON.stringify(ctx.plan.entries)}`;
  // 8단계 보완: residual·의심 셈(trackSuspicion)을 한 결과는 그보다 적게 요청한 것에도 쓴다(같은 culprit·같은 시험 — 덧붙인 셈만 다름)
  const flags = (r: boolean, t: boolean) => `|${r ? 'R' : 'r'}${t ? 'T' : 't'}`;
  const wantR = o.residual !== false;
  const wantT = !!o.trackSuspicion;
  const key = base + flags(wantR, wantT);
  for (const [r, t] of [[wantR, wantT], [true, wantT], [wantR, true], [true, true]] as const) {
    if ((wantR && !r) || (wantT && !t)) continue;
    const c = lruGet(blameCache, base + flags(r, t));
    if (c.hit) {
      const v = c.v ?? null;
      return v && !wantR && v.residual ? { ...v, residual: null } : v;
    }
  }
  let r: BlameResult | null = null;
  try {
    blameComputeCount.role++;
    r = blameRoleCue(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, roleId, o);
  } catch {
    r = null;
  }
  lruSet(blameCache, key, r);
  return r;
}

/** 반사실 지목 캐시 비우기(테스트·측정용 — 역할 큐·의심 둘 다, 계산 횟수도 0 으로) */
export function clearBlameCache(): void {
  blameCache.clear();
  suspicionCache.clear();
  blameComputeCount.role = 0;
  blameComputeCount.suspicion = 0;
}

/** 'F박(●) 꼬리 큐' / 'F박(○) 턱 제자리'(걸쇠 유지 — 화면의 cueLabel 과 같은 말) */
function blameCueText(rn: string, bl: Pick<BlameResult, 'failBeat' | 'failKind'>): string {
  return bl.failKind === 'hold' ? `${bl.failBeat}박(○) ${rn} 제자리` : `${bl.failBeat}박(●) ${rn} 큐`;
}

/** 그 바퀴를 b 박 전에 정지한 받아들여진 예약이 있는가('재가동' 문구) */
function stoppedBeforeBeat(ctx: { struct: SimResult; plan: Plan }, wheel: string, beat: number): boolean {
  return ctx.plan.entries.some((x) => x.action.type === 'stop' && x.action.wheel === wheel && x.beat < beat && acceptedEntry(ctx, x.beat, x.actor));
}

/** 그 바퀴를 b 박 뒤 처음 다시 가동한 받아들여진 예약(정지·재가동 짝) */
function nextRestart(ctx: { struct: SimResult; plan: Plan }, wheel: string, beat: number): { beat: number; actor: ActorId } | null {
  const e = ctx.plan.entries
    .filter((x) => x.action.type === 'start' && x.action.wheel === wheel && x.beat > beat && acceptedEntry(ctx, x.beat, x.actor))
    .sort((a, b) => a.beat - b.beat)[0];
  return e ? { beat: e.beat, actor: e.actor } : null;
}

/** 후보 행동 설명: describeAction + 재가동 / 옮기기 원래 자리(역할 큐·의심 반사실 후보 공통) */
function blameActText(level: LevelData, c: BlameStepCandidate, ctx: { struct: SimResult; plan: Plan }): string {
  const a = c.action;
  if (a.type === 'start') {
    const wn = level.wheels.find((w) => w.id === a.wheel)?.name ?? a.wheel;
    return `${wn} ${stoppedBeforeBeat(ctx, a.wheel, c.beat) ? '재가동' : '가동'}`;
  }
  if (a.type === 'shift' && c.before.kind === 'actuator' && c.before.cell) return `${describeAction(level, a)}(원래 ${cellLabel(level, c.before.cell)})`;
  return describeAction(level, a);
}

/** 조정 후보의 '그 전 값'(박 시작 상태의 주기·위상) — 지금 값과 같으면 null(문구 생략) */
function tuneBefore(c: BlameStepCandidate | undefined): string | null {
  if (!c || c.action.type !== 'tune' || c.before.kind !== 'wheel') return null;
  if (c.before.period === c.action.period && c.before.phase === c.action.phase) return null;
  return `주기 ${c.before.period}·위상 ${c.before.phase}`;
}

/** culprit 원인 줄: '{b}박 {배우}: {행동} — 이 행동을 빼면 {F}박(●) {부위} 큐가 통과함(다시 계산해 확인)' */
export function culpritCauseText(level: LevelData, bl: BlameResult, ctx: { struct: SimResult; plan: Plan }): string {
  const c = bl.culprit!;
  const rn = level.roles.find((r) => r.id === bl.roleId)?.name ?? bl.roleId;
  return `${c.beat}박 ${nameOf(level, c.actor)}: ${blameActText(level, c, ctx)} — 이 행동을 빼면 ${blameCueText(rn, bl)}가 통과함(다시 계산해 확인)`;
}

/**
 * culprit 처방(첫 고칠 것): 행동 종류별.
 *  - 조정: '{b}박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 P·위상 Q)' — 그 전 값이 지금 값과 같으면 괄호 생략
 *  - 정지: 정지 다음 박이 그 역할 필수 박(●)이면 '정지(·짝 재가동)를 빼기'(다음 박 재가동으로는 그 박 동작이 이미 빠짐),
 *          빈 박(○)이면 '정지를 빼거나 바로 다음 박에 재가동'(짝 재가동이 더 늦으면 '그 재가동을 다음 박으로 당기기')
 *  - 옮기기: '옮기기를 빼거나 장치를 원래 자리(…)로 되돌리기' · 가동 · 설치 · 연결
 */
export function culpritFixText(level: LevelData, bl: BlameResult, ctx: { struct: SimResult; plan: Plan }): string {
  const c = bl.culprit!;
  const a = c.action;
  const rn = level.roles.find((r) => r.id === bl.roleId)?.name ?? bl.roleId;
  const b = c.beat;
  if (c.via === 'intruder') {
    // 8단계 G1: 그 역할 교대 장치 밖의 장치(연결 여부 무관 — 큰 우산·연결 안 된 예비 장치)가 부위 창에 그림자를 드리움(R-7.4 부위 큐는 창 안 모든 그림자)
    const ih = intruderFixHead(rn, bl.failKind);
    if (a.type === 'install') return `${ih}${b}박 ${toolNameOf(level, a.tool)} 설치를 빼거나 ${rn} 창에 그림자가 닿지 않는 칸에 두기`;
    if (a.type === 'shift') return `${ih}${b}박 ${toolNameOf(level, a.actuator)} 옮기기를 빼거나 ${rn} 창에 그림자가 닿지 않는 칸으로 옮기기`;
  }
  const head = c.via === 'intruder' ? intruderFixHead(rn, bl.failKind) : roleFixHead(rn);
  switch (a.type) {
    case 'tune': {
      const was = tuneBefore(c);
      return `${head}${b}박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기${was ? `(그 전 값 ${was})` : ''}`;
    }
    case 'stop': {
      const nb = b + 1;
      const re = nextRestart(ctx, a.wheel, b);
      if (isRequiredBeat(level, bl.roleId, nb) || (re && re.beat <= nb))
        return `${head}${b}박 정지${re ? `·${re.beat}박 재가동을` : '를'} 빼기${
          isRequiredBeat(level, bl.roleId, nb) ? `(${nb}박이 ${rn} 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)` : ''
        }`;
      const why = '(멈춘 박이 빈 박(○)뿐이면 필수 박 동작이 빠지지 않음)';
      if (re) return `${head}${b}박 정지를 빼거나 ${re.beat}박 재가동을 ${nb}박으로 당기기${why}`;
      return `${head}${b}박 정지를 빼거나 바로 다음 박(${nb}박)에 재가동${why}`;
    }
    case 'shift': {
      const from = c.before.kind === 'actuator' && c.before.cell ? `(${cellLabel(level, c.before.cell)})` : '';
      return `${head}${b}박 옮기기를 빼거나 장치를 원래 자리${from}로 되돌리기(옮긴 자리에선 그림자 크기·위치가 목표와 달라짐)`;
    }
    case 'start':
      return `${head}${b}박 ${stoppedBeforeBeat(ctx, a.wheel, b) ? '재가동' : '가동'}을 빼거나 가동 박·바퀴 주기·위상을 다시 맞추기`;
    case 'install':
      return `${head}${b}박 설치를 빼거나 설치 자리(레일·열 — 조명 쪽일수록 그림자가 큼)를 바꾸기`;
    default:
      return `${head}${b}박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기`;
  }
}

/** culprit 이 없을 때 첫 지목 줄 끝에 붙이는 말(시험했으면 '하나만 빼서는 고쳐지지 않음', 한도로 못 했으면 '확인하지 못함') */
export const NO_SINGLE_FIX = ' (이 행동 하나만 빼서는 고쳐지지 않음 — 여러 행동이 겹쳤을 수 있음)';
export const NOT_CHECKED = ' (다시 계산 한도를 넘어 확인하지 못함 — 여러 행동이 겹쳤을 수 있음)';

/** 8단계 G7: culprit(과 묶음)이 없을 때 첫 고칠 것 끝에 붙이는 단서 — D2 대체 지목을 처방으로 단정하지 않는다. F = 그 역할 큐가 처음 실패한 박 */
export function mayNotFixText(F: number): string {
  return ` (이 행동 하나만 바꿔서는 고쳐지지 않을 수 있음 — ${F}박 앞 장치 행동들을 함께 확인)`;
}

/** 8단계 G3: culprit(또는 묶음)만 고친 계획에서 그 역할 큐가 다시 어긋나는 박 — 첫 고칠 것 끝에 붙인다 */
export function residualText(rn: string, r: BlameResidual): string {
  const where = r.kind === 'hold' ? `${r.beat}박(○) ${rn} 제자리` : `${r.beat}박(●) ${rn} 큐`;
  return ` (이것만 고치면 ${where}에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)`;
}

/** 8단계 G1: 침입 장치 처방 머리 — '꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — ' */
function intruderFixHead(rn: string, kind: 'required' | 'hold'): string {
  return `${rn} 창에 다른 장치 그림자가 들면 ${rn} ${kind === 'hold' ? '제자리가' : '큐가'} 어긋남 — `;
}

function toolNameOf(level: LevelData, id: string): string {
  return level.tools.find((t) => t.id === id)?.name ?? id;
}

/**
 * 교대 뒤 그 역할 큐 실패의 지목 줄(R-12.14): 반사실 지목 bl 이 있으면 그것으로, 없으면 D2 지목(stuckDevicePointers)으로.
 *  - culprit 있음: 원인 = culprit 줄(+ 정지면 짝 재가동 줄), 고칠 것 = culpritFixText([b박 보기] = 그 박·그 배우)
 *  - culprit 없음(bl 은 있음): D2 지목(noop 후보 제외) 첫 줄 끝에 NO_SINGLE_FIX(그 행동을 시험해 안 고쳐짐) / NOT_CHECKED(한도로 시험 못 함).
 *    보조 묶음(culpritGroup — 같은 값을 다시 건 noop 과 함께 빼면 고쳐짐)이 있으면 그 줄과 '함께 빼기' 처방.
 *    묶음도 없으면 D2 처방 끝에 mayNotFixText(F)(8단계 G7 — 걸쇠 유지·필수 박 두 갈래 모두)
 *  - bl 없음(교대 성공·교대 뒤 큐 실패가 없음 등): 예전 D2 지목 그대로
 *  - 8단계 G3: culprit(또는 묶음)의 residual 이 있으면 첫 고칠 것 끝에 residualText. G1: culprit.via = 'intruder' 면 침입 장치 처방(culpritFixText)
 */
function roleBlameLines(
  level: LevelData,
  roleId: RoleId,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  beforeBeat: number,
  bl: BlameResult | null,
): { causes: DiagLine[]; fix: DiagLine } {
  const rn = level.roles.find((r) => r.id === roleId)?.name ?? roleId;
  const L = (kind: DiagLine['kind'], text: string, beat: number | null, actorId: ActorId | null): DiagLine => ({ kind, text, beat, actorId });
  if (bl?.culprit) {
    const c = bl.culprit;
    const causes = [L('cause', culpritCauseText(level, bl, ctx), c.beat, c.actor)];
    if (c.action.type === 'stop') {
      const re = nextRestart(ctx, c.action.wheel, c.beat);
      const wn = level.wheels.find((w) => w.id === (c.action as { wheel: string }).wheel)?.name ?? '바퀴';
      if (re) causes.push(L('cause', `${re.beat}박 ${nameOf(level, re.actor)}: ${wn} 재가동`, re.beat, re.actor));
    }
    return { causes, fix: L('fix', `${culpritFixText(level, bl, ctx)}${bl.residual ? residualText(rn, bl.residual) : ''}`, c.beat, c.actor) };
  }
  const noop = new Set((bl?.candidates ?? []).filter((x) => x.noop).map((x) => `${x.beat}|${x.actor}`));
  const ptrs = stuckDevicePointers(level, roleId, ctx, beforeBeat, { exclude: noop });
  const candOf = (p: { beat: number; actor: ActorId }) => bl?.candidates.find((x) => x.beat === p.beat && x.actor === p.actor);
  const group = bl?.culpritGroup ?? null;
  const causes: DiagLine[] = [];
  for (const p of ptrs) {
    if (group && !p.primary) continue; // 묶음 줄이 그 자리를 대신한다
    const cd = candOf(p);
    const tail = bl && p.primary ? (cd?.tested && cd.fixes === false ? NO_SINGLE_FIX : NOT_CHECKED) : '';
    causes.push(L('cause', `${p.text}${tail}`, p.beat, p.actor));
  }
  const prim = ptrs.find((p) => p.primary);
  const was = bl && prim?.kind === 'tune' ? tuneBefore(candOf(prim)) : undefined;
  if (bl && group) {
    const all = [group.lead, ...group.restatements];
    const beats = all.map((x) => `${x.beat}박`).join('·');
    const who = [...new Set(all.map((x) => nameOf(level, x.actor)))].join('·');
    const rs = group.restatements;
    causes.push(
      L(
        'cause',
        `${beats} ${who}: ${blameActText(level, group.lead, ctx)}(${rs.map((x) => `${x.beat}박`).join('·')}은 같은 값 다시 걸기) — ${all.length === 2 ? '둘 다' : '모두'} 빼면 ${blameCueText(rn, bl)}가 통과함(다시 계산해 확인)`,
        rs[0]!.beat,
        rs[0]!.actor,
      ),
    );
    const kw = group.lead.action.type === 'tune' ? '조정을' : group.lead.action.type === 'stop' ? '정지를' : '가동을';
    const gw = tuneBefore(group.lead);
    const fixText =
      group.lead.action.type === 'tune'
        ? `${roleFixHead(rn)}${beats} ${kw} 함께 빼거나 바퀴 주기·위상을 다시 맞추기${gw ? `(그 전 값 ${gw})` : ''}`
        : `${roleFixHead(rn)}${beats} ${kw} 함께 빼기`;
    return { causes, fix: L('fix', `${fixText}${bl.residual ? residualText(rn, bl.residual) : ''}`, group.lead.beat, group.lead.actor) };
  }
  // G7: 반사실 지목을 했는데 culprit·묶음이 없으면 D2 대체 처방을 단정하지 않는다(그 역할 큐가 처음 실패한 박 F 를 함께 적음)
  const caveat = bl ? mayNotFixText(bl.failBeat) : '';
  return { causes, fix: L('fix', `${stuckFixText(rn, ptrs, was !== undefined ? { was } : {})}${caveat}`, ptrs[0]?.beat ?? beforeBeat, ptrs[0]?.actor ?? null) };
}

/**
 * D1: 교대 꼬리의 '가동 중인 {도구}({칸})' 항목(running)에 못·캠을 건 연결 예약 — beforeBeat 전, 받아들여진 것 중 가장 늦은 것.
 * 도구는 이름+칸 글자로 맞춘다(꼬리 글은 엔진 stuckDeviceHint 형식). entryIndex = plan.entries 안의 위치(E2 probeRelink 용).
 */
function wrongLinkEntry(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  running: string[],
  beforeBeat: number,
): { beat: number; actor: ActorId; tool: string; desc: string; entryIndex: number } | null {
  const ids = toolsByLabel(level, ctx, running, beforeBeat);
  let best: { beat: number; actor: ActorId; tool: string; desc: string; entryIndex: number } | null = null;
  ctx.plan.entries.forEach((e, i) => {
    const a = e.action;
    if (a.type !== 'attach' || e.beat >= beforeBeat || !ids.includes(a.actuator) || !acceptedEntry(ctx, e.beat, e.actor)) return;
    // 같은 박이면 뒤 항목(같은 (박, 배우) 키는 마지막이 유효)
    if (!best || e.beat >= best.beat)
      best = { beat: e.beat, actor: e.actor, tool: level.tools.find((t) => t.id === a.tool)?.name ?? a.tool, desc: describeAction(level, a), entryIndex: i };
  });
  return best;
}

/** 꼬리 글의 '{도구}({칸})' 표시 이름 → 도구 id(beforeBeat 시작 상태의 자리로 맞춤) */
function toolsByLabel(level: LevelData, ctx: { struct: SimResult }, labels: readonly string[], beforeBeat: number): ToolId[] {
  const st = ctx.struct.states[Math.max(0, beforeBeat - 1)];
  const out: ToolId[] = [];
  for (const t of level.tools) {
    const a = st?.actuators[t.id];
    if (a && labels.includes(`${t.name}(${cellLabel(level, a.cell)})`)) out.push(t.id);
  }
  return out;
}

/**
 * 교대 예약이 없는 교대 실패의 처방: 그 박(boundBeat — 퇴장 거부 문구가 가리킨 교대 박)에 '교대'를 넣어 그 박을 다시 계산해 본다(판정 없이 한 박).
 * 성립하면(또는 계산할 수 없으면) '교대 예약이 없음: 그 박에 자리에서 ‘교대’를 고르기 …', 성립하지 않으면(장치가 없거나 모양이 다름)
 * '교대만 넣어서는 성립하지 않음(계산해 봄)'과 장치 처방 — 계산 확인 없이 교대 추가를 단정하지 않는다(8단계 보완, B2 와 같은 원칙).
 */
function noHandoverText(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  roleId: RoleId,
  actor: ActorId | null,
  beat: number | null,
  nm: string,
  rn: string,
): string {
  const head = `${nm}: ${rn} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
  const plain = `${head}교대 예약이 없음: 그 박에 자리에서 ‘교대’를 고르기(장치가 같은 모양으로 함께 움직여야 함)`;
  const st = beat !== null && beat >= 1 ? ctx.struct.states[beat - 1] : undefined;
  if (!st || !actor) return plain;
  let ok: boolean | null = null;
  try {
    const rep = stepBeat(level, st, { ...actionsForBeat(ctx.plan, beat!), [actor]: { type: 'handover' } }, { judge: false }).report;
    const h = rep.handovers.find((x) => x.roleId === roleId);
    ok = h ? h.ok : null;
  } catch {
    ok = null;
  }
  if (ok !== false) return plain;
  return `${head}교대 예약이 없고, ${beat}박에 ‘교대’를 넣어도 장치 그림자가 ${josa(rn, '와/과')} 맞지 않아 성립하지 않음(계산해 봄) — 먼저 ${rn} 창에 장치를 두고 못·캠으로 바퀴에 연결해 같은 모양으로 움직이게 한 뒤 교대`;
}

/** B2 멈춘 바퀴 확인 한도: 판정 없는 진행 박 수(1박 ≈ 0.07ms) — 가동 칸·위상 조합을 다 보아도 수십 ms 안 */
export const DIAG_RESTART_LIMITS: Readonly<{ maxSimBeats: number }> = { maxSimBeats: 800 };

/**
 * B2: 꼬리의 '바퀴가 멈춘' 장치(stopped 표시 이름 — 첫 장치)의 동력 바퀴에 교대 전 빈 박 '가동'을 넣어 교대를 계산해 본다(엔진 probeWheelStart).
 * 결과: verdict(문구용) + 처방 줄 [N박 보기] 칸(at = 가동 칸, tuneAt = 바꿀 조정 칸). 장치·바퀴를 못 찾거나 예외면 'unknown'.
 */
function restartVerdict(
  level: LevelData,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  stopped: readonly string[],
  roleId: RoleId,
  handoverBeat: number,
  unlinked: readonly string[] = [],
): { verdict: RestartVerdict; at: { beat: number; actor: ActorId } | null; tuneAt: { beat: number; actor: ActorId } | null } {
  const unknown = (wheelName: string) => ({ verdict: { kind: 'unknown' as const, handoverBeat, wheelName }, at: null, tuneAt: null });
  const st = ctx.struct.states[Math.max(0, handoverBeat - 1)];
  const ids = toolsByLabel(level, ctx, stopped, handoverBeat);
  const sg = st ? Object.values(st.signals).find((x) => x.type !== 'latch' && ids.includes(x.actuatorId) && level.wheels.some((w) => w.id === x.sourceId)) : undefined;
  if (!sg) return unknown('바퀴');
  const wheelName = level.wheels.find((w) => w.id === sg.sourceId)?.name ?? sg.sourceId;
  // 멈춘 장치에 그 신호를 건 연결 예약(받아들여진 것 중 교대 박 전 마지막) — 창 안에 연결 안 된 장치가 있으면 옮겨 걸기도 시험
  let linkIdx = -1;
  ctx.plan.entries.forEach((e, i) => {
    const a = e.action;
    if (a.type !== 'attach' || a.tool !== sg.toolId || a.actuator !== sg.actuatorId || e.beat >= handoverBeat || !acceptedEntry(ctx, e.beat, e.actor)) return;
    if (linkIdx < 0 || e.beat >= ctx.plan.entries[linkIdx]!.beat) linkIdx = i;
  });
  const spare = unlinked.length ? toolsByLabel(level, ctx, unlinked, handoverBeat) : [];
  let p: WheelStartProbe | null = null;
  try {
    p = probeWheelStart(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, roleId, handoverBeat, sg.sourceId, {
      ...DIAG_RESTART_LIMITS,
      ...(linkIdx >= 0 && spare.length ? { relink: { entryIndex: linkIdx, actuators: spare } } : {}),
    });
  } catch {
    p = null;
  }
  if (!p) return unknown(wheelName);
  if (p.start) return { verdict: { kind: 'start', handoverBeat, wheelName, start: { beat: p.start.beat, actor: nameOf(level, p.start.actor) } }, at: p.start, tuneAt: null };
  if (p.retune)
    return {
      verdict: {
        kind: 'retune',
        handoverBeat,
        wheelName,
        start: { beat: p.retune.start.beat, actor: nameOf(level, p.retune.start.actor) },
        retune: { beat: p.retune.beat, actor: nameOf(level, p.retune.actor), period: p.retune.period, phase: p.retune.phase },
      },
      at: p.retune.start,
      tuneAt: { beat: p.retune.beat, actor: p.retune.actor },
    };
  if (p.relinked) {
    const lbl = (id: string) => {
      const t = level.tools.find((x) => x.id === id);
      const a = st?.actuators[id];
      return t && a ? `${t.name}(${cellLabel(level, a.cell)})` : id;
    };
    return {
      verdict: {
        kind: 'relink',
        handoverBeat,
        wheelName,
        start: { beat: p.relinked.start.beat, actor: nameOf(level, p.relinked.start.actor) },
        relink: { beat: p.relinked.beat, signal: toolNameOf(level, sg.toolId), device: lbl(p.relinked.actuator) },
      },
      at: p.relinked.start,
      tuneAt: { beat: p.relinked.beat, actor: p.relinked.actor },
    };
  }
  return p.exhausted ? unknown(wheelName) : { verdict: { kind: 'none', handoverBeat, wheelName }, at: null, tuneAt: null };
}

/**
 * E2: 엉뚱한 연결 예약(link)의 못·캠을 꼬리의 '연결 안 된' 장치로 옮겨 걸었다고 계산해 교대를 본다(엔진 probeRelink, 안내 전용).
 * 하나라도 교대가 성공하면 ok(그 장치들만 tools). 모두 실패하면 ok=false(첫 장치의 IoU)이고, 8단계 G4 로
 *  - 어느 장치든 위상만 바꾼 가정으로 성공(probe.phaseFix)하면 phaseFix(그 장치·바퀴·위상 — 계산으로 확인된 것이라 다른 장치를 계산 못 했어도 씀),
 *  - 아니면 계산할 수 없는 장치가 있으면 null(중립 문구),
 *  - 아니면 원래 위상에서 지정 자세 하나라도 장치 IoU ≥ 0.80(probe.anySubposeOk)인 장치가 있으면 anySubposeOk(그 장치 subposeTool).
 * 계산할 수 없으면(장치를 못 찾음·연결이 거부됨) null.
 */
function relinkVerdict(
  level: LevelData,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  link: { entryIndex: number },
  unlinked: readonly string[],
  roleId: RoleId,
  handoverBeat: number,
): RelinkVerdict | null {
  const st = ctx.struct.states[Math.max(0, handoverBeat - 1)];
  const ids = toolsByLabel(level, ctx, unlinked, handoverBeat);
  if (!ids.length) return null;
  const label = (id: string) => {
    const t = level.tools.find((x) => x.id === id);
    const a = st?.actuators[id];
    return t && a ? `${t.name}(${cellLabel(level, a.cell)})` : id;
  };
  const okTools: string[] = [];
  let bad: number[] | null = null;
  let unknown = false;
  let phaseFix: RelinkVerdict['phaseFix'] = null;
  let subposeTool: string | null = null;
  for (const id of ids) {
    let p: ReturnType<typeof probeRelink> = null;
    try {
      p = probeRelink(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, link.entryIndex, id, { roleId, handoverBeat });
    } catch {
      p = null;
    }
    if (!p || !p.attachOk) {
      unknown = true;
      continue;
    }
    if (p.handoverOk) okTools.push(label(id));
    else {
      if (!bad) bad = p.deviceIoU;
      if (!phaseFix && p.phaseFix)
        phaseFix = {
          tool: label(id),
          wheelName: level.wheels.find((w) => w.id === p!.phaseFix!.wheel)?.name ?? p.phaseFix.wheel,
          period: p.phaseFix.period,
          phase: p.phaseFix.phase,
        };
      if (!subposeTool && p.anySubposeOk) subposeTool = label(id);
    }
  }
  if (okTools.length) return { ok: true, ious: [], tools: okTools };
  if (phaseFix && bad) return { ok: false, ious: bad, phaseFix, anySubposeOk: !!subposeTool, ...(subposeTool ? { subposeTool } : {}) };
  if (unknown || !bad) return null;
  if (subposeTool) return { ok: false, ious: bad, phaseFix: null, anySubposeOk: true, subposeTool };
  return { ok: false, ious: bad, phaseFix: null, anySubposeOk: false };
}

/**
 * 8단계 G9: 그 역할 장치에 실제로 걸린 신호 도구 이름(못·캠 — 인사 래치 제외, 도구 순): 턱 '못', 꼬리 '꼬리 못', 날개 '쌍못'.
 * 그 박 시작 상태에서 그 역할 장치(교대 장치, 없으면 처음 맡은 배우가 만든 작동기)에 걸린 것. 없으면 일반 표현 '못·캠'.
 */
export function roleSignalText(level: LevelData, roleId: RoleId, ctx: { struct: SimResult; plan: Plan; reports?: readonly BeatReport[] }, beat: number): string {
  const st = ctx.struct.states[Math.min(Math.max(0, beat - 1), ctx.struct.states.length - 1)];
  if (!st) return '못·캠';
  const H = roleHandoverBeat(roleId, ctx, beat, level);
  const fromH = H !== null ? handoverDevices(level, roleId, ctx, H) : new Set<string>();
  const pool = fromH.size ? fromH : roleDevicePool(level, roleId, ctx, beat);
  const ids = new Set<string>();
  for (const sg of Object.values(st.signals)) if (pool.has(sg.actuatorId) && sg.type !== 'latch') ids.add(sg.toolId);
  const names = level.tools.filter((t) => ids.has(t.id)).map((t) => t.name);
  return names.length ? names.join('·') : '못·캠';
}

/** B1: culprit 반사실에서 새로 성공한 교대 — '15박 꼬리 교대' */
function securedText(level: LevelData, secured: readonly RoleBeat[] | undefined): string {
  return (secured ?? []).map((x) => `${x.beat}박 ${level.roles.find((r) => r.id === x.roleId)?.name ?? x.roleId} 교대`).join('·');
}

/** 의심 culprit 의 원래 계획 항목 행동(값 바꾸기 후보면 바꾸기 전 행동) */
function originalAction(c: BlameStepCandidate & Partial<Pick<SuspicionCandidate, 'change' | 'inserted'>>, ctx: { plan: Plan }): Action {
  return c.change && !c.inserted ? ctx.plan.entries[c.entryIndex]?.action ?? c.action : c.action;
}

/**
 * 8단계 G5 (2) 원인 줄: drop '{b}박 {배우}: {행동} — 이 행동을 빼면 {F}박까지 의심 {after} < {한도}(다시 계산해 확인)'.
 * 8단계 보완(B1) 값 바꾸기·넣기: '… — 조정을 주기 P·위상 p로 바꾸면 …' / '… — 설치 칸을 {칸}으로 바꾸면 …' /
 * '{b}박 {배우}: (빈 칸) — {바퀴}를 주기 P·위상 p로 조정하면 …'. 새로 성공한 교대가 있으면 '…, 15박 꼬리 교대도 성공'.
 */
export function suspicionCauseText(
  level: LevelData,
  sb: Pick<SuspicionBlame, 'after' | 'limit' | 'failBeat'> & { secured?: readonly RoleBeat[] },
  c: BlameStepCandidate & Partial<Pick<SuspicionCandidate, 'change' | 'inserted'>>,
  ctx: { struct: SimResult; plan: Plan },
): string {
  const tail = `${sb.failBeat}박까지 의심 ${sb.after} < ${sb.limit}${sb.secured?.length ? `, ${securedText(level, sb.secured)}도 성공` : ''}(다시 계산해 확인)`;
  const who = `${c.beat}박 ${nameOf(level, c.actor)}`;
  const ch = c.change;
  if (ch?.kind === 'tune' && c.inserted && c.action.type === 'tune') {
    const wid = c.action.wheel;
    const wn = level.wheels.find((w) => w.id === wid)?.name ?? '바퀴';
    return `${who}: (빈 칸) — ${josa(wn, '을/를')} 주기 ${ch.period}·위상 ${josa(String(ch.phase), '(으)로')} 조정해 넣으면 ${tail}`;
  }
  const orig = originalAction(c, ctx);
  if (ch?.kind === 'tune') return `${who}: ${describeAction(level, orig)} — 조정을 주기 ${ch.period}·위상 ${josa(String(ch.phase), '(으)로')} 바꾸면 ${tail}`;
  if (ch?.kind === 'install') return `${who}: ${describeAction(level, orig)} — 설치 칸을 ${josa(cellLabel(level, ch.cell), '(으)로')} 바꾸면 ${tail}`;
  return `${who}: ${blameActText(level, c, ctx)} — 이 행동을 빼면 ${tail}`;
}

/**
 * 8단계 G5 (2): 의심 반사실 culprit 처방(행동 종류별). 머리 '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — '.
 *  설치 '{b}박 {도구} 설치를 빼거나 그림자가 목표 윤곽·부위 창을 가리지 않는 칸에 두기' · 옮기기 '…옮기기를 빼거나 원래 자리(…)로 되돌리기'
 *  · 조정 '…조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 …)' · 정지 '…정지(·짝 재가동)를 빼기' · 가동 · 연결
 * 8단계 보완(B1) 값 바꾸기·넣기(교대를 앞둔 장치 — 빼면 교대가 안 되므로 값만 바꿈):
 *  조정 '{b}박 조정을 주기 P·위상 p로 바꾸기(지금 주기 P·위상 q)' · 설치 '{b}박 {도구} 설치 칸을 {칸}으로 바꾸기(지금 {칸})'
 *  · 넣기 '{b}박에 {배우}가 {바퀴}를 주기 P·위상 p로 조정(그 박 빈 칸에 넣기)'. 새로 성공하는 교대가 있으면 끝에 ' — {H}박 {부위} 교대도 성립'.
 */
export function suspicionFixText(
  level: LevelData,
  c: BlameStepCandidate & Partial<Pick<SuspicionCandidate, 'change' | 'inserted'>>,
  ctx: { struct: SimResult; plan: Plan },
  secured?: readonly RoleBeat[],
): string {
  const head = '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — ';
  const a = c.action;
  const b = c.beat;
  const sec = secured?.length ? ` — ${securedText(level, secured)}도 성립` : '';
  const ch = c.change;
  if (ch?.kind === 'tune' && a.type === 'tune') {
    const wn = level.wheels.find((w) => w.id === a.wheel)?.name ?? '바퀴';
    if (c.inserted)
      return `${head}${b}박에 ${josa(nameOf(level, c.actor), '이/가')} ${josa(wn, '을/를')} 주기 ${ch.period}·위상 ${josa(String(ch.phase), '(으)로')} 조정(그 박 빈 칸에 넣기)${sec}`;
    const o = originalAction(c, ctx);
    const now = o.type === 'tune' ? `(지금 주기 ${o.period}·위상 ${o.phase})` : '';
    return `${head}${b}박 조정을 주기 ${ch.period}·위상 ${josa(String(ch.phase), '(으)로')} 바꾸기${now}${sec}`;
  }
  if (ch?.kind === 'install' && a.type === 'install') {
    const o = originalAction(c, ctx);
    const now = o.type === 'install' ? `(지금 ${cellLabel(level, o.cell)})` : '';
    return `${head}${b}박 ${toolNameOf(level, a.tool)} 설치 칸을 ${josa(cellLabel(level, ch.cell), '(으)로')} 바꾸기${now}${sec}`;
  }
  switch (a.type) {
    case 'install':
      return `${head}${b}박 ${toolNameOf(level, a.tool)} 설치를 빼거나 그림자가 목표 윤곽·부위 창을 가리지 않는 칸에 두기${sec}`;
    case 'shift': {
      const from = c.before.kind === 'actuator' && c.before.cell ? `(${cellLabel(level, c.before.cell)})` : '';
      return `${head}${b}박 ${toolNameOf(level, a.actuator)} 옮기기를 빼거나 원래 자리${from}로 되돌리기${sec}`;
    }
    case 'tune': {
      const was = tuneBefore(c);
      return `${head}${b}박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기${was ? `(그 전 값 ${was})` : ''}${sec}`;
    }
    case 'stop': {
      const re = nextRestart(ctx, a.wheel, b);
      return `${head}${b}박 정지${re ? `·${re.beat}박 재가동을` : '를'} 빼기(멈춘 동안 필수 박 동작이 빠짐)${sec}`;
    }
    case 'start':
      return `${head}${b}박 ${stoppedBeforeBeat(ctx, a.wheel, b) ? '재가동' : '가동'}을 빼거나 가동 박·바퀴 주기·위상을 다시 맞추기${sec}`;
    default:
      return `${head}${b}박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기${sec}`;
  }
}

/** G6 다른 부위 줄 최대 역할 수 */
export const OTHER_ROLE_MAX = 2;

/**
 * 8단계 G6: 실패 박까지 다른 역할도 어긋났으면 그 역할마다 원인 줄 하나(처음 어긋난 박 순, 최대 OTHER_ROLE_MAX 개):
 *  (a) 교대(사전 설치 역할은 0박) 뒤 그 역할 큐 실패 → 반사실 지목(blameFor, 캐시)
 *      '다른 부위도 어긋남: {부위} {F}박({●|○})부터 — {b}박 {배우}: {행동}' [b박 보기 · 그 배우]
 *  (b) 성공한 교대 없이 교대 실패 → 기존 교대 처방 지목(D1: 엉뚱한 연결 예약)
 *      '다른 부위도 어긋남: {부위} {H}박(●) 교대 실패부터 — {b}박 {배우}: {행동}'
 *  지목이 없으면 '…부터 (원인 하나로 정해지지 않음)' [교대 박 보기 · 교대한(하려던) 배우] — 사전 설치 역할이면 [F박 보기].
 * mainRole(이 패널이 짚은 역할)은 빼고, 지목이 이 패널의 원인 행동(mainCulprit)과 같으면(같은 행동이 그 부위도 설명) 줄을 넣지 않는다.
 * 8단계 보완: explained(이 패널의 의심 culprit 반사실에서 교대가 새로 성공한 역할 — SuspicionBlame.secured)도 같은 행동이 설명하므로 뺀다.
 * 비용: 판정 보고서로 그 역할이 실제로 어긋났는지 먼저 보고, 어긋난 역할만 반사실 지목(같은 계획·같은 실패 박은 캐시).
 */
export function otherRoleLines(
  level: LevelData,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  failBeat: number,
  mainRole: RoleId | null,
  mainCulprit: { beat: number; actor: ActorId } | null,
  blameOpts?: BlameOptions,
  explained: readonly RoleId[] = [],
): DiagLine[] {
  const reps = ctx.reports.filter((r) => r && r.beat <= failBeat);
  const found: Array<{ rn: string; F: number; kind: 'required' | 'hold' | 'handover'; who: { beat: number; actor: ActorId; text: string } | null; go: { beat: number; actor: ActorId | null } }> = [];
  for (const role of level.roles) {
    if (role.id === mainRole || explained.includes(role.id)) continue;
    let H: number | null = null;
    let hoActor: ActorId | null = null;
    for (const r of reps)
      for (const h of r.handovers)
        if (h.roleId === role.id && h.ok) {
          H = r.beat;
          hoActor = h.actorId;
        }
    if (H === null && preinstalledRole(level, role.id)) H = 0;
    if (H !== null) {
      const h0 = H;
      if (!reps.some((r) => r.beat > h0 && r.cueChecks.some((c) => c.roleId === role.id && !c.ok))) continue;
      // residual 은 이 줄에 쓰지 않는다 — 찾지 않아 지연을 줄임(캐시에 residual 까지 한 결과가 있으면 그것을 씀)
      const bl = blameFor(level, role.id, ctx, failBeat, { ...blameOpts, residual: false });
      if (!bl) continue;
      const c = bl.culprit;
      if (c && mainCulprit && c.beat === mainCulprit.beat && c.actor === mainCulprit.actor) continue;
      found.push({
        rn: role.name,
        F: bl.failBeat,
        kind: bl.failKind,
        who: c ? { beat: c.beat, actor: c.actor, text: blameActText(level, c, ctx) } : null,
        go: c ? { beat: c.beat, actor: c.actor } : bl.handoverBeat >= 1 ? { beat: bl.handoverBeat, actor: hoActor } : { beat: bl.failBeat, actor: null },
      });
      continue;
    }
    let hf: { beat: number; actor: ActorId; reason?: string; devs: number[] } | null = null;
    for (const r of reps) {
      const h = r.handovers.find((x) => x.roleId === role.id && !x.ok);
      if (h) {
        hf = { beat: r.beat, actor: h.actorId, reason: h.reason, devs: [...h.deviceIoU] };
        break;
      }
    }
    if (!hf) continue;
    const hint = handoverDeviceHint(hf.reason);
    const link = hint && nearZeroLink(hint, hf.devs) ? wrongLinkEntry(level, ctx, hint.running, hf.beat) : null;
    if (link && mainCulprit && link.beat === mainCulprit.beat && link.actor === mainCulprit.actor) continue;
    found.push({
      rn: role.name,
      F: hf.beat,
      kind: 'handover',
      who: link ? { beat: link.beat, actor: link.actor, text: link.desc } : null,
      go: link ? { beat: link.beat, actor: link.actor } : { beat: hf.beat, actor: hf.actor },
    });
  }
  return found
    .sort((a, b) => a.F - b.F)
    .slice(0, OTHER_ROLE_MAX)
    .map((x) => {
      const where = `${x.rn} ${x.F}박(${x.kind === 'hold' ? '○' : '●'})${x.kind === 'handover' ? ' 교대 실패' : ''}부터`;
      const text = x.who
        ? `다른 부위도 어긋남: ${where} — ${x.who.beat}박 ${nameOf(level, x.who.actor)}: ${x.who.text}`
        : `다른 부위도 어긋남: ${where} (원인 하나로 정해지지 않음)`;
      return { kind: 'cause' as const, text, beat: x.go.beat, actorId: x.go.actor };
    });
}

/**
 * 실패 하나의 원인·고칠 것 줄. opts.blame = 반사실 지목 한도 덮어쓰기(테스트용 — 기본 DIAG_BLAME_LIMITS), opts.suspicion = 의심 반사실 한도(기본 DIAG_SUSPICION_LIMITS).
 * 반사실 지목(R-12.14)을 쓰는 곳: 잠금 뒤 걸쇠 유지 moved=false(POST_EXIT_CUE hold), 잠금 뒤 필수 박 큐 실패(POST_EXIT_CUE required),
 * 교대 뒤 그 역할 큐 실패가 섞인 의심(SUSPICION — 8단계 G5: 없으면 의심 반사실 blameSuspicion). 교대 처방의 옮겨 걸기 문구는 probeRelink 로 정한다(E2·G4).
 * 8단계 G6: 실패 박까지 다른 역할도 어긋났으면(교대 뒤 큐 실패·교대 실패) 주 실패 줄 뒤에 '다른 부위도 어긋남: …' 원인 줄(최대 2개 역할 — otherRoleLines).
 */
export function diagnoseFailure(
  level: LevelData,
  f: FailRecord,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan; issues: PlanIssue[] },
  opts: { blame?: BlameOptions; suspicion?: SuspicionOptions } = {},
): DiagLine[] {
  const lines: DiagLine[] = [];
  const cause = (text: string, beat: number | null, actorId: ActorId | null = null) => lines.push({ text, beat, actorId, kind: 'cause' });
  const fix = (text: string, beat: number | null = null, actorId: ActorId | null = null) => lines.push({ text, beat, actorId, kind: 'fix' });
  // 의심 실패(SUSPICION)면 culprit 반사실의 의심도 센다(I-c — 같은 계산으로 (1) 갈래 culprit 이 의심도 내리는지 확인)
  const blame = (roleId: RoleId) => blameFor(level, roleId, ctx, f.beat, f.reason === 'SUSPICION' ? { ...opts.blame, trackSuspicion: true } : opts.blame);
  // G6: 이 패널이 짚은 역할(다른 부위 줄에서 뺌)과 원인 행동(같은 행동이 다른 부위도 설명하면 그 줄은 뺌)
  let mainRole: RoleId | null = null;
  let mainCulprit: { beat: number; actor: ActorId } | null = null;
  let explained: RoleId[] = [];

  switch (f.reason) {
    case 'MISSED_BUS': {
      const id = f.actorId ?? null;
      const spec = level.actors.find((a) => a.id === id);
      const nm = nameOf(level, id);
      const dl = spec?.deadlineBeat ?? f.beat;
      const role = spec?.roleId ? level.roles.find((r) => r.id === spec.roleId) : null;
      const hos = id ? handoverAttempts(id, ctx.reports, ctx.struct) : [];
      const okHo = hos.find((x) => x.ok);
      const failHo = hos.filter((x) => !x.ok);
      for (const hf of failHo.slice(0, 2)) {
        if (okHo && hf.beat > okHo.beat) continue;
        cause(
          `${hf.beat}박 ${nm} 교대 실패 — ${hf.reason ?? (hf.dev < 0.8 ? `장치 그림자가 ${josa(role?.name ?? '역할', '와/과')} 안 맞음(장치 IoU ${fix2(hf.dev)} < 0.80)` : `역할 IoU ${fix2(hf.role)}`)}`,
          hf.beat,
          id,
        );
      }
      // D1(O-9 반례 T1): 연결된 장치가 목표와 거의 안 겹치고(꼬리에 c 와 a 가 함께) — 못·캠을 엉뚱한 장치에 건 연결 예약을 짚는다
      const hf0 = role && !okHo ? failHo[0] : undefined;
      const hint0 = handoverDeviceHint(hf0?.reason);
      const link = hf0 && nearZeroLink(hint0, hf0.devs) ? wrongLinkEntry(level, ctx, hint0!.running, hf0.beat) : null;
      mainRole = role?.id ?? null;
      if (link) mainCulprit = { beat: link.beat, actor: link.actor };
      if (hf0 && link && hint0) {
        cause(
          `${link.beat}박 ${nameOf(level, link.actor)}: ${link.desc} — 연결된 ${hint0.running.join('·')}의 그림자가 ${role!.name} 목표와 거의 겹치지 않음(장치 IoU ${hf0.devs.map(fix2).join('/')}), ${hint0.part} 창 안 ${josaParen(hint0.unlinked.join('·'), '은/는')} 연결 안 됨`,
          link.beat,
          link.actor,
        );
      }
      const rejected = ctx.issues.filter((i) => i.actorId === id && i.beat <= dl + 2);
      let boundBeat: number | null = null;
      for (const i of rejected.slice(0, 2)) {
        if (i.reason === 'STILL_BOUND') {
          const sb = stillBoundText(level, role?.id ?? null, i.beat);
          if (boundBeat === null) boundBeat = sb.beat;
          cause(`${i.beat}박 ${nm} 퇴장 거부: ${sb.text}`, i.beat, id);
        } else cause(`${i.beat}박 ${nm} 행동 거부 — ${i.message}`, i.beat, id);
      }
      const exits = ctx.plan.entries.filter((e) => e.actor === id && isExitMove(e.action as { type: string; path?: unknown[] }));
      const lateExit = exits.find((e) => e.beat > dl);
      if (!exits.length) cause(`${nm}의 퇴장(출구로 이동) 예약이 없음`, null, id);
      else if (lateExit && !rejected.some((i) => i.beat === lateExit.beat))
        cause(`${nm} 퇴장 예약이 ${lateExit.beat}박 — 마감 ${dl}박(${clockLabel(level, dl)})보다 ${lateExit.beat - dl}박 늦음`, lateExit.beat, id);
      if (role && !okHo) {
        // 교대 실패 사유에 장치 안내 꼬리(연결 안 된 장치 / 바퀴가 멈춘 장치)가 있으면 처방을 그에 맞춘다(R-12.6)
        const hf = failHo[0];
        const hint = handoverDeviceHint(hf?.reason);
        // E2: 엉뚱한 연결의 못·캠을 연결 안 된 장치로 옮겨 걸었다고 계산해 '맞는 자리' 단정 여부를 정한다(연결 예약을 못 찾으면 중립 문구)
        const relink = hf && link && hint0 ? relinkVerdict(level, ctx, link, hint0.unlinked, role.id, hf.beat) : null;
        // B2: 바퀴가 멈춘 장치 — 교대 전 빈 박에 '가동'을 넣어(필요하면 기존 조정 위상도 바꿔) 교대가 성공하는 박을 계산으로 찾는다
        const restart = hf && hint?.stopped.length ? restartVerdict(level, ctx, hint.stopped, role.id, hf.beat, hint.unlinked) : null;
        const rk = restart?.verdict.kind;
        const rsGo = link ? null : rk === 'start' ? restart!.at : rk === 'retune' || rk === 'relink' ? restart!.tuneAt : null;
        fix(
          hf
            ? `${nm}: ${role.name} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — ${handoverFixText(hf.reason, { deviceIoU: hf.devs, link: link ? { beat: link.beat, tool: link.tool } : null, relink, restart: restart?.verdict ?? null })}`
            : ctx.plan.entries.some((e) => e.actor === id && e.action.type === 'handover')
              ? `${nm}: ${role.name} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 교대 예약이 판정되지 못함(거부): ${role.name} 자리·필수 박인지 확인`
              : noHandoverText(level, ctx, role.id, id, boundBeat, nm, role.name),
          link ? link.beat : rsGo ? rsGo.beat : hf && hint ? Math.max(1, hf.beat - 1) : hf?.beat ?? boundBeat,
          link ? link.actor : rsGo ? rsGo.actor : id,
        );
      }
      fix(`${nm}: ${dl}박(${clockLabel(level, dl)})까지 출구에 닿도록 ${role ? '더 일찍 교대하고 ' : ''}이동`, dl, id);
      break;
    }
    case 'SUSPICION': {
      const err: number[] = [];
      const exp: Array<{ beat: number; who: string; actor: ActorId | null }> = [];
      // 오차 까닭별 박: 걸쇠 유지(빈 박에 움직임 / 멈춘 채 틀린 자세, R-7.4b) / 필수 박 부위 큐 / 윤곽 IoU
      const holdBeats = new Map<RoleId, number[]>();
      const holdStill = new Map<RoleId, number[]>(); // moved=false 박(잠금 뒤에만)
      const cueRoles: RoleId[] = []; // 오차 박에 부위 큐(필수·걸쇠 유지)가 실패한 역할, 첫 실패 박 순
      let cueErr = 0;
      let iouErr = 0;
      for (const r of ctx.reports) {
        if (!r || r.beat > f.beat) continue;
        if (r.errorAdded) {
          err.push(r.beat);
          for (const cc of r.cueChecks) {
            if (cc.ok) continue;
            if (!cueRoles.includes(cc.roleId)) cueRoles.push(cc.roleId);
            if (cc.kind === 'hold') {
              holdBeats.set(cc.roleId, [...(holdBeats.get(cc.roleId) ?? []), r.beat]);
              if (cc.moved === false) holdStill.set(cc.roleId, [...(holdStill.get(cc.roleId) ?? []), r.beat]);
            }
            else cueErr++;
          }
          if (r.minIoU < 0.9) iouErr++;
        }
        if (r.exposureAdded)
          exp.push({
            beat: r.beat,
            who: r.exposedActors.map((a) => `${nameOf(level, a)} ${Math.round(r.maxExposure * 100)}%`).join('·'),
            actor: r.exposedActors[0] ?? null,
          });
      }
      // 'N박 보기'가 드러난 배우를 고르도록 배우 id 를 넘긴다(O-1)
      for (const e of exp.slice(0, 3)) cause(`${e.beat}박 노출 +10 — ${e.who} 몸이 용 밖으로 드러남`, e.beat, e.actor);
      if (exp.length > 3) cause(`그 밖에 노출 ${exp.length - 3}박`, null);
      if (err.length) {
        const first = err.slice(0, 6).join('·');
        const why: string[] = [];
        for (const [rid, bs] of holdBeats) {
          const still = holdStill.get(rid)?.length ?? 0;
          const moved = bs.length - still;
          const kinds = still === 0 ? '빈 박에 움직임' : moved === 0 ? '멈춘 채 틀린 자세' : `빈 박에 움직임 ${moved}박·멈춘 채 틀린 자세 ${still}박`;
          why.push(`${level.roles.find((x) => x.id === rid)?.name ?? rid} 제자리 실패 ${bs.length}박(${kinds})`);
        }
        if (cueErr) why.push('필수 박 부위 큐 실패');
        if (iouErr) why.push('그림자 윤곽 IoU < 0.90');
        cause(`오차 +4 ${err.length}박(${first}${err.length > 6 ? '…' : ''}) — ${why.length ? why.join(' · ') : '그림자 윤곽 IoU < 0.90 또는 부위 큐 실패'}`, err[0]);
      }
      // 8단계 G5 갈래 순서: (1) 교대 뒤 역할 큐 반사실 지목(R-12.14 — 첫 실패 역할부터 둘까지, culprit 이 있을 때만 줄을 더함)
      //  → (2) 없으면 의심 반사실(blameSuspicion) culprit → (3) 둘 다 없으면 일반 문구(첫 고칠 것 [N박 보기] = 의심이 가장 많이 쌓인 구간 시작 박)
      // 8단계 보완(I-c): (1) 의 역할 큐 culprit 은 그것을 뺀 계획의 실패 박 의심이 한도 미만일 때만(의심 반사실에서 맨 앞에 시험) 첫 고칠 것으로 쓴다.
      // 아니면(그 역할 큐는 고쳐져도 의심은 다른 역할 때문에 그대로) (1) 을 버리고 (2) 로 — 그 역할 culprit 은 '다른 부위도 어긋남' 줄로 남는다(G6).
      let culprit: ReturnType<typeof roleBlameLines> | null = null;
      let culpritRole: RoleId | null = null;
      let sb: SuspicionBlame | null = null;
      for (const rid of cueRoles.slice(0, 2)) {
        const bl = blame(rid);
        if (bl?.culprit) {
          const c0 = bl.culprit;
          // 역할 큐 반사실을 판정 진행으로 이어 셌으면 그 값으로, 아니면(교대 전 culprit) 의심 반사실에서 맨 앞에 시험
          let keep: boolean;
          if (bl.culpritSuspicion) keep = bl.culpritSuspicion.ok;
          else {
            sb = suspicionFor(level, ctx, f.beat, { ...opts.suspicion, prefer: [{ beat: c0.beat, actor: c0.actor }] });
            keep = !sb || (!!sb.culprit && !sb.culprit.change && !sb.culprit.inserted && sb.culprit.beat === c0.beat && sb.culprit.actor === c0.actor);
          }
          if (keep) {
            culprit = roleBlameLines(level, rid, ctx, f.beat, bl);
            culpritRole = rid;
            mainCulprit = c0;
          }
          break;
        }
      }
      mainRole = culpritRole;
      if (!culprit && !sb) sb = suspicionFor(level, ctx, f.beat, opts.suspicion);
      const sc = culprit ? null : sb?.culprit ?? null;
      if (culprit) lines.push(...culprit.causes);
      else if (sb && sc) {
        cause(suspicionCauseText(level, sb, sc, ctx), sc.beat, sc.actor);
        mainCulprit = sc;
        explained = sb.secured.map((x) => x.roleId);
      }
      // (2) 의심 반사실 culprit 처방이 첫 고칠 것(빼면 — 또는 값을 바꾸면 — 실패 박까지 의심 < 한도·교대 보존이 계산으로 확인됨)
      if (sc && sb) fix(suspicionFixText(level, sc, ctx, sb.secured), sc.beat, sc.actor);
      // (3) 의심이 가장 많이 쌓인 구간(peak) — 그 안의 첫 노출·오차 박을 [N박 보기]로
      const peak = !culprit && !sc ? sb?.peak ?? null : null;
      const inPeak = (b: number) => !!peak && b >= peak.from && b <= peak.to;
      const exp0 = (peak && exp.find((e) => inPeak(e.beat))) || exp[0];
      const err0 = (peak && err.find(inPeak)) ?? err[0];
      const showErrFix = err.length > 0 && (iouErr > 0 || (!culprit && !sc && (cueErr > 0 || !holdBeats.size)));
      const errFix = () => {
        const tail = peak && err0 !== err[0] ? ` — 의심이 가장 많이 쌓인 ${peak.from}~${peak.to}박(+${peak.added})부터` : '';
        fix(`오차 박을 탭해 누락(파랑 빗금)·돌출(주황 점)을 보고 장치 위치·위상을 고치기${tail}`, err0);
      };
      // (3) 구간 시작 박이 노출 박이 아니면 오차 처방을 첫 고칠 것으로
      const errFirst = !!peak && showErrFix && !exp.some((e) => e.beat === peak.from);
      if (errFirst) errFix();
      if (exp0) fix('드러난 박에 그 배우를 날개가 올라가는 박(●)에 걷게 하거나, 서지 말고 수그려 걷기', exp0.beat, exp0.actor);
      if (culprit) lines.push(culprit.fix);
      if (holdBeats.size && [...holdBeats.keys()][0] !== culpritRole) {
        // 걸쇠 유지 실패(R-7.4b, 잠금 전이면 +4 만): 그 역할 장치를 움직이는 바퀴를 마지막으로 조정한 박·배우를 가리킨다
        const [rid, bs] = [...holdBeats][0]!;
        const rn = level.roles.find((x) => x.id === rid)?.name ?? rid;
        const tuned = roleDeviceWheels(level, rid, ctx, bs[0]!).find((w) => w.tune);
        const stillFirst = holdStill.get(rid)?.[0] === bs[0];
        // G9: 그 역할 장치에 실제로 걸린 신호 도구 이름(턱 '못', 날개 '쌍못' …)
        const sig = roleSignalText(level, rid, ctx, bs[0]!);
        if (stillFirst) lines.push(roleBlameLines(level, rid, ctx, bs[0]!, blame(rid)).fix);
        else fix(
          `${rn} 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — ${
            tuned ? `${tuned.tune!.beat}박 ${josa(nameOf(level, tuned.tune!.actor), '이/가')} 맞춘 ${tuned.name}(주기 ${tuned.period}·위상 ${tuned.phase})와 ${sig} 확인` : `바퀴 주기·위상·${sig} 확인`
          }`,
          tuned ? tuned.tune!.beat : bs[0]!,
          tuned ? tuned.tune!.actor : null,
        );
      }
      if (showErrFix && !errFirst) errFix();
      break;
    }
    case 'POST_EXIT_CUE': {
      const role = level.roles.find((r) => r.id === f.roleId);
      const holder = level.actors.find((a) => a.roleId === f.roleId);
      const r = ctx.reports.find((x) => x && x.beat === f.beat);
      const ccs = r?.cueChecks.filter((c) => c.roleId === f.roleId) ?? [];
      const cc = ccs.find((c) => !c.ok) ?? ccs[0];
      const rn = role?.name ?? '부위';
      mainRole = role?.id ?? null;
      if (cc && cc.kind === 'hold' && cc.moved === false && role) {
        // R-7.4b(O-12): 잠금 뒤 빈 박에 장치가 움직이지 않았는데 직전 자세(목표)와 다른 자세로 멈춰 있음 — 정지·재가동·주기 변경으로 필수 박 동작이 빠짐
        const w = worstCueSubpose(level, cc);
        cause(
          `${f.beat}박(${rn} 빈 박)에 ${rn} 장치가 움직임 없이 직전 자세와 다른 자세로 멈춰 있음 — 필수 박 동작이 빠짐${w ? ` (제자리 IoU 최저 ${fix2(w.iou)} < 0.80, ${w.q + 1}/4 자세)` : ''}`,
          f.beat,
        );
        // R-12.14: 반사실 지목(culprit) — 없으면 D2 지목(noop 제외) + '하나만 빼서는 고쳐지지 않음'
        const bl = blame(role.id);
        mainCulprit = bl?.culprit ?? null;
        const rb = roleBlameLines(level, role.id, ctx, f.beat, bl);
        lines.push(...rb.causes, rb.fix);
        break;
      }
      if (cc && cc.kind === 'hold') {
        // R-7.4b: 잠금 뒤 빈 박에 장치가 엉뚱하게 움직임(걸쇠가 직전 자세를 지키지 못함)
        const w = worstCueSubpose(level, cc);
        cause(
          `${f.beat}박(${rn} 빈 박)에 ${rn} 장치가 제자리를 지키지 못함 — 엉뚱한 박에 움직임${w ? ` (제자리 IoU 최저 ${fix2(w.iou)} < 0.80, ${w.q + 1}/4 자세)` : ''}`,
          f.beat,
        );
        const wheels = role ? roleDeviceWheels(level, role.id, ctx, f.beat) : [];
        const per = role?.required.period ?? 0;
        let pointed = false;
        for (const wh of wheels.slice(0, 2)) {
          const who = wh.tune ? nameOf(level, wh.tune.actor) : holder?.name ?? '배우';
          const off = per > 0 && wh.period % per !== 0 && per % wh.period === 0;
          const txt = `${wh.name} 주기 ${wh.period}·위상 ${wh.phase}${
            off ? ` — ${rn} 필수 박은 ${per}박마다(●)인데 주기 ${wh.period}라 빈 박(○)에도 움직임` : ''
          }`;
          if (wh.tune) {
            cause(`${wh.tune.beat}박 ${who}: ${txt}`, wh.tune.beat, wh.tune.actor);
            pointed = true;
          } else cause(txt, null, holder?.id ?? null);
        }
        // G9: 그 역할 장치에 실제로 걸린 신호 도구 이름(턱 '못' …) — 없으면 '못·캠'
        fix(
          `${rn} 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — 바퀴 주기·위상·${role ? roleSignalText(level, role.id, ctx, f.beat) : '못·캠'} 확인`,
          pointed ? wheels.find((x) => x.tune)!.tune!.beat : f.beat,
          pointed ? wheels.find((x) => x.tune)!.tune!.actor : null,
        );
        break;
      }
      cause(
        `${f.beat}박 ${rn} 큐 실패${cc ? `(창 IoU ${cc.ious.map(fix2).join('/')} < 0.80)` : ''} — 배우가 모두 나간 뒤라 장치만 남음`,
        f.beat,
      );
      // R-12.14: 교대 뒤 그 역할 큐가 처음 실패한 박 F 와 그 원인 행동(반사실 지목)
      const bl = role ? blame(role.id) : null;
      if (role && bl) {
        mainCulprit = bl.culprit;
        const rb = roleBlameLines(level, role.id, ctx, f.beat, bl);
        lines.push(...rb.causes);
        if (bl.handoverBeat === 0) {
          // G2: 사전 설치 역할(리허설 2 턱) — 교대가 없다. [N박 보기]는 처음 어긋난 박
          cause(`처음부터 장치가 맡은 ${rn}(교대 없음) — ${blameCueText(rn, bl)}부터 어긋남`, bl.failBeat, null);
        } else {
          const hoActor = ctx.reports[bl.handoverBeat - 1]?.handovers.find((h) => h.roleId === role.id && h.ok)?.actorId ?? holder?.id ?? null;
          cause(`${bl.handoverBeat}박 ${nameOf(level, hoActor)} 교대는 성공 — 그 뒤 ${blameCueText(rn, bl)}부터 어긋남`, bl.handoverBeat, hoActor);
        }
        lines.push(rb.fix);
        break;
      }
      if (holder) {
        const hos = handoverAttempts(holder.id, ctx.reports, ctx.struct);
        const ok = hos.find((x) => x.ok);
        if (ok) cause(`${ok.beat}박 ${holder.name} 교대는 성공 — 그 뒤 장치가 박자를 놓침(위상·주기·정지 확인)`, ok.beat, holder.id);
        else if (hos.length) cause(`${hos[0].beat}박 ${holder.name} 교대 실패(장치 IoU ${fix2(hos[0].dev)})`, hos[0].beat, holder.id);
      }
      fix(`${role?.name ?? '그 부위'} 장치가 필수 박(●)마다 같은 모양으로 움직이게: 위치(레일)·위상·가동을 고치기`, f.beat);
      break;
    }
    case 'BOW': {
      const latchTool = level.tools.find((t) => t.type === 'latch');
      const owner = latchTool ? level.actors.find((a) => a.workbench.includes(latchTool.id)) : undefined;
      const planned = ctx.plan.entries.find((e) => e.action.type === 'attach' && latchTool && (e.action as { tool: string }).tool === latchTool.id);
      const bad = planned ? ctx.issues.find((i) => i.beat === planned.beat && i.actorId === planned.actor) : undefined;
      if (!planned) cause(`${latchTool?.name ?? '래치'} 연결 예약이 없음 — 105박 커튼콜에 머리가 숙여지지 않음`, null, owner?.id ?? null);
      else if (bad) cause(`${planned.beat}박 ${latchTool?.name ?? '래치'} 연결이 거부됨 — ${bad.message}`, planned.beat, planned.actor);
      else cause(f.message, f.beat);
      fix(
        `${owner ? josa(owner.name, '이/가') + ' ' : ''}퇴장 전 빈 박에 ‘설치 → ${latchTool?.name ?? '래치'}’를 커튼콜 큐·머리 경첩에 연결`,
        planned?.beat ?? null,
        owner?.id ?? null,
      );
      break;
    }
  }
  if (f.reason === 'MISSED_BUS' || f.reason === 'SUSPICION' || f.reason === 'POST_EXIT_CUE') {
    // G6: 주 실패 줄(원인 줄들) 뒤 — 첫 고칠 것 앞에 넣는다(표시 순서: 첫 고칠 것 → 원인들 → 나머지 고칠 것)
    const more = otherRoleLines(level, ctx, f.beat, mainRole, mainCulprit, opts.blame, explained);
    if (more.length) {
      const i = lines.findIndex((l) => l.kind === 'fix');
      lines.splice(i < 0 ? lines.length : i, 0, ...more);
    }
  }
  return lines;
}
