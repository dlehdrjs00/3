/**
 * 실패 원인 추적(순수 함수): 실패 기록 하나를 받아 "누가 · 몇 박 · 무엇을 · 어떻게 고칠지"를 줄 단위로 만든다.
 * 판정 보고서(진행한 박)·구조 시뮬레이션(전체 계획, 교대 판정 포함)·계획 점검(거부될 행동)을 함께 본다.
 * 실패 패널·결과 카드가 쓰며, 화면만 보고 고칠 배우·박을 설명할 수 있게 하는 것이 목표(D6).
 */
import { actionsForBeat, cellLabel, clockLabel, describeAction, devicesInWindow, josa, linkedActuators, requiredBeats, sceneAt } from '../core';
import type { Action, ActorId, BeatReport, CueCheck, FailRecord, LevelData, Plan, PlanIssue, RoleId, SimResult } from '../core/types';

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
 * 교대 실패를 고칠 것(처방): 장치 안내 꼬리가 있으면 그에 맞게(가동 중 → 주기·위상·자리 / 멈춤 → 가동 / 연결 안 됨 → 연결),
 * 없으면 레일·위상·가동 점검. 가동 중인 장치가 있으면 연결 안 된 예비 장치는 원인이 아니므로 처방하지 않는다(O-9).
 * 예외(D1): 꼬리에 가동 중(c)과 연결 안 됨(a)이 함께 오면(연결된 장치가 목표와 거의 안 겹침) 맨 앞에
 * '못·캠을 맞는 자리의 장치(연결 안 된 …)로 옮겨 걸기'를 두고 c 처방을 '또는'으로 잇는다.
 * opts.link = 그 엉뚱한 연결 예약(박·도구 이름)을 알면 그 박을 짚는다.
 */
export function handoverFixText(
  reason: string | undefined,
  opts: { deviceIoU?: readonly number[]; link?: { beat: number; tool: string } | null } = {},
): string {
  const hint = handoverDeviceHint(reason);
  if (!hint) return '장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인';
  const parts: string[] = [];
  const near = nearZeroLink(hint, opts.deviceIoU);
  if (near) {
    // 조사는 괄호 앞 낱말('장치', 받침 없음)에 맞춘다
    const spare = `맞는 자리의 장치(연결 안 된 ${hint.unlinked.join('·')})로`;
    parts.push(
      opts.link
        ? `연결된 장치가 목표와 거의 겹치지 않음: ${opts.link.beat}박 ${opts.link.tool} 연결을 ${spare} 옮겨 걸기`
        : `연결된 장치가 목표와 거의 겹치지 않음: 못·캠을 ${spare} 옮겨 걸기(교대 전 빈 박(○)에 연결)`,
    );
  }
  if (hint.running.length)
    parts.push(`${near ? '또는 ' : ''}교대 전 박에 ${hint.running.join('·')}의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게`);
  if (hint.stopped.length) parts.push(`${hint.stopped.join('·')}의 바퀴가 멈춰 있음: 교대 전 박에 바퀴 ‘가동’(다음 박부터 효력)`);
  if (hint.unlinked.length && !hint.running.length)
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

/** 그 역할의 마지막 성공 교대 박(beforeBeat 전) — 판정 보고서 먼저, 없으면 구조 시뮬레이션(교대 판정은 늘 계산됨) */
function roleHandoverBeat(roleId: RoleId, ctx: { struct: SimResult; reports?: readonly BeatReport[] }, beforeBeat: number): number | null {
  for (const src of [ctx.reports ?? [], ctx.struct.reports]) {
    let last: number | null = null;
    for (const r of src) if (r && r.beat < beforeBeat && r.handovers.some((h) => h.roleId === roleId && h.ok)) last = Math.max(last ?? 0, r.beat);
    if (last !== null) return last;
  }
  return null;
}

/**
 * 잠금 뒤 '멈춘 채 틀린 자세'를 고칠 박의 기준(6단계 D2): 그 역할의 교대 박 H 뒤에서 그 역할 부위 큐(필수 'required' 또는
 * 걸쇠 유지 'hold')가 처음 실패한 박 F. 판정 보고서가 없거나 교대가 없으면 F = beforeBeat.
 * 반환 kind = F 박에 실패한 큐의 종류(문구 '●…큐' / '○…제자리').
 */
export function roleBreakBeat(
  roleId: RoleId,
  ctx: { struct: SimResult; reports?: readonly BeatReport[] },
  beforeBeat: number,
): { handover: number | null; first: number; kind: 'required' | 'hold' | null } {
  const H = roleHandoverBeat(roleId, ctx, beforeBeat);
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
  const prev = ctx.struct.states[H - 1];
  const out = new Set<string>();
  if (!role || !prev) return out;
  const linked = linkedActuators(prev);
  const acts = actionsForBeat(ctx.plan, H);
  for (const q of role.designatedSubposes) {
    for (const id of devicesInWindow(level, sceneAt(level, prev, acts, H, q), role.partId)) {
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
 */
export function stuckDevicePointers(
  level: LevelData,
  roleId: RoleId,
  ctx: { struct: SimResult; plan: Plan; reports?: readonly BeatReport[] },
  beforeBeat: number,
): StuckPointer[] {
  const who = (id: ActorId) => nameOf(level, id);
  const role = level.roles.find((r) => r.id === roleId);
  const rn = role?.name ?? roleId;
  const brk = roleBreakBeat(roleId, ctx, beforeBeat);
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
  const ents = ctx.plan.entries
    .filter((e) => e.beat < F && touches(e.action) && accepted(e))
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

/** moved=false 처방: 첫 지목 행동 종류에 맞춘 한 줄(정지·재가동 / 옮기기 / 조정 / 가동 / 설치·연결) */
function stuckFixText(rn: string, ptrs: StuckPointer[]): string {
  const head = `${rn} 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — `;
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
    const was = prevTune ? /주기 \d+·위상 \d+/.exec(prevTune.text)?.[0] : undefined;
    parts.push(`${beatsOf('tune').join('·')} 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게${was ? ` · 그 전 값 ${was}` : ''})`);
  }
  if (prim.some((p) => p.kind === 'start') && !prim.some((p) => p.kind === 'stop')) parts.push(`${beatsOf('start').join('·')} 가동 박과 바퀴 위상을 다시 맞추기`);
  if (prim.some((p) => p.kind === 'install')) parts.push(`${beatsOf('install').join('·')} 설치 자리(레일·열 — 조명 쪽일수록 그림자가 큼)를 확인`);
  if (prim.some((p) => p.kind === 'attach')) parts.push(`${beatsOf('attach').join('·')} 못·캠 연결(어느 바퀴·어느 장치)과 바퀴 위상을 확인`);
  return `${head}${parts.join(' / ')}`;
}

/**
 * D1: 교대 꼬리의 '가동 중인 {도구}({칸})' 항목(running)에 못·캠을 건 연결 예약 — beforeBeat 전, 받아들여진 것 중 가장 늦은 것.
 * 도구는 이름+칸 글자로 맞춘다(꼬리 글은 엔진 stuckDeviceHint 형식).
 */
function wrongLinkEntry(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  running: string[],
  beforeBeat: number,
): { beat: number; actor: ActorId; tool: string; desc: string } | null {
  const st = ctx.struct.states[Math.max(0, beforeBeat - 1)];
  const ids = new Set<string>();
  for (const t of level.tools) {
    const a = st?.actuators[t.id];
    if (a && running.includes(`${t.name}(${cellLabel(level, a.cell)})`)) ids.add(t.id);
  }
  let best: { beat: number; actor: ActorId; tool: string; desc: string } | null = null;
  for (const e of ctx.plan.entries) {
    const a = e.action;
    if (a.type !== 'attach' || e.beat >= beforeBeat || !ids.has(a.actuator) || !acceptedEntry(ctx, e.beat, e.actor)) continue;
    if (!best || e.beat > best.beat)
      best = { beat: e.beat, actor: e.actor, tool: level.tools.find((t) => t.id === a.tool)?.name ?? a.tool, desc: describeAction(level, a) };
  }
  return best;
}

export function diagnoseFailure(
  level: LevelData,
  f: FailRecord,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan; issues: PlanIssue[] },
): DiagLine[] {
  const lines: DiagLine[] = [];
  const cause = (text: string, beat: number | null, actorId: ActorId | null = null) => lines.push({ text, beat, actorId, kind: 'cause' });
  const fix = (text: string, beat: number | null = null, actorId: ActorId | null = null) => lines.push({ text, beat, actorId, kind: 'fix' });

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
        fix(
          hf
            ? `${nm}: ${role.name} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — ${handoverFixText(hf.reason, { deviceIoU: hf.devs, link: link ? { beat: link.beat, tool: link.tool } : null })}`
            : ctx.plan.entries.some((e) => e.actor === id && e.action.type === 'handover')
              ? `${nm}: ${role.name} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 교대 예약이 판정되지 못함(거부): ${role.name} 자리·필수 박인지 확인`
              : `${nm}: ${role.name} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 교대 예약이 없음: 그 박에 자리에서 ‘교대’를 고르기(장치가 같은 모양으로 함께 움직여야 함)`,
          link ? link.beat : hf && hint ? Math.max(1, hf.beat - 1) : hf?.beat ?? boundBeat,
          link ? link.actor : id,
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
      let cueErr = 0;
      let iouErr = 0;
      for (const r of ctx.reports) {
        if (!r || r.beat > f.beat) continue;
        if (r.errorAdded) {
          err.push(r.beat);
          for (const cc of r.cueChecks) {
            if (cc.ok) continue;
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
      if (exp.length) fix('드러난 박에 그 배우를 날개가 올라가는 박(●)에 걷게 하거나, 서지 말고 수그려 걷기', exp[0].beat, exp[0].actor);
      if (holdBeats.size) {
        // 걸쇠 유지 실패(R-7.4b, 잠금 전이면 +4 만): 그 역할 장치를 움직이는 바퀴를 마지막으로 조정한 박·배우를 가리킨다
        const [rid, bs] = [...holdBeats][0]!;
        const rn = level.roles.find((x) => x.id === rid)?.name ?? rid;
        const tuned = roleDeviceWheels(level, rid, ctx, bs[0]!).find((w) => w.tune);
        const stillFirst = holdStill.get(rid)?.[0] === bs[0];
        const ptrs = stillFirst ? stuckDevicePointers(level, rid, ctx, bs[0]!) : [];
        if (stillFirst) fix(stuckFixText(rn, ptrs), ptrs[0]?.beat ?? bs[0]!, ptrs[0]?.actor ?? null);
        else fix(
          `${rn} 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — ${
            tuned ? `${tuned.tune!.beat}박 ${josa(nameOf(level, tuned.tune!.actor), '이/가')} 맞춘 ${tuned.name}(주기 ${tuned.period}·위상 ${tuned.phase})와 못(쌍못) 확인` : '바퀴 주기·위상·못(쌍못) 확인'
          }`,
          tuned ? tuned.tune!.beat : bs[0]!,
          tuned ? tuned.tune!.actor : null,
        );
      }
      if (err.length && (cueErr || iouErr || !holdBeats.size)) fix('오차 박을 탭해 누락(파랑 빗금)·돌출(주황 점)을 보고 장치 위치·위상을 고치기', err[0]);
      break;
    }
    case 'POST_EXIT_CUE': {
      const role = level.roles.find((r) => r.id === f.roleId);
      const holder = level.actors.find((a) => a.roleId === f.roleId);
      const r = ctx.reports.find((x) => x && x.beat === f.beat);
      const ccs = r?.cueChecks.filter((c) => c.roleId === f.roleId) ?? [];
      const cc = ccs.find((c) => !c.ok) ?? ccs[0];
      const rn = role?.name ?? '부위';
      if (cc && cc.kind === 'hold' && cc.moved === false && role) {
        // R-7.4b(O-12): 잠금 뒤 빈 박에 장치가 움직이지 않았는데 직전 자세(목표)와 다른 자세로 멈춰 있음 — 정지·재가동·주기 변경으로 필수 박 동작이 빠짐
        const w = worstCueSubpose(level, cc);
        cause(
          `${f.beat}박(${rn} 빈 박)에 ${rn} 장치가 움직임 없이 직전 자세와 다른 자세로 멈춰 있음 — 필수 박 동작이 빠짐${w ? ` (제자리 IoU 최저 ${fix2(w.iou)} < 0.80, ${w.q + 1}/4 자세)` : ''}`,
          f.beat,
        );
        const ptrs = stuckDevicePointers(level, role.id, ctx, f.beat);
        for (const p of ptrs) cause(p.text, p.beat, p.actor);
        fix(stuckFixText(rn, ptrs), ptrs[0]?.beat ?? f.beat, ptrs[0]?.actor ?? null);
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
        fix(
          `${rn} 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — 바퀴 주기·위상·못(쌍못) 확인`,
          pointed ? wheels.find((x) => x.tune)!.tune!.beat : f.beat,
          pointed ? wheels.find((x) => x.tune)!.tune!.actor : null,
        );
        break;
      }
      cause(
        `${f.beat}박 ${rn} 큐 실패${cc ? `(창 IoU ${cc.ious.map(fix2).join('/')} < 0.80)` : ''} — 배우가 모두 나간 뒤라 장치만 남음`,
        f.beat,
      );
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
  return lines;
}
