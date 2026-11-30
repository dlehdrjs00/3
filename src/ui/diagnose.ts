/**
 * 실패 원인 추적(순수 함수): 실패 기록 하나를 받아 "누가 · 몇 박 · 무엇을 · 어떻게 고칠지"를 줄 단위로 만든다.
 * 판정 보고서(진행한 박)·구조 시뮬레이션(전체 계획, 교대 판정 포함)·계획 점검(거부될 행동)을 함께 본다.
 * 실패 패널·결과 카드가 쓰며, 화면만 보고 고칠 배우·박을 설명할 수 있게 하는 것이 목표(D6).
 */
import { clockLabel, describeAction, josa, requiredBeats } from '../core';
import type { Action, ActorId, BeatReport, CueCheck, FailRecord, LevelData, Plan, PlanIssue, RoleId, SimResult } from '../core/types';

export interface DiagLine {
  text: string;
  beat: number | null;
  actorId: ActorId | null;
  kind: 'cause' | 'fix';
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
  const out: Array<{ beat: number; ok: boolean; dev: number; role: number; reason?: string }> = [];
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
 * 항목 순서는 가동 중 → 바퀴가 멈춤 → 연결 안 됨(엔진은 가동 중인 장치가 있으면 연결 안 된 예비 장치를 넣지 않는다). 꼬리가 없으면 null.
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

/**
 * 교대 실패를 고칠 것(처방): 장치 안내 꼬리가 있으면 그에 맞게(가동 중 → 주기·위상·자리 / 멈춤 → 가동 / 연결 안 됨 → 연결),
 * 없으면 레일·위상·가동 점검. 가동 중인 장치가 있으면 연결 안 된 예비 장치는 원인이 아니므로 처방하지 않는다(O-9).
 */
export function handoverFixText(reason: string | undefined): string {
  const hint = handoverDeviceHint(reason);
  if (!hint) return '장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인';
  const parts: string[] = [];
  if (hint.running.length) parts.push(`교대 전 박에 ${hint.running.join('·')}의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게`);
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
  kind: 'stop' | 'start' | 'tune' | 'install' | 'attach';
}

/**
 * 잠금 뒤 빈 박에 장치가 '움직임 없이 직전 자세와 다른 자세로 멈춰 있음'(CueCheck.moved=false, O-12) 일 때 고칠 박:
 * beforeBeat 전에 그 역할 장치에 동력을 주는 바퀴의 정지·가동·조정 예약 중 가장 최근 것들 — 정지가 있으면 마지막 정지와 그 뒤 예약
 * (정지 박이 먼저), 없으면 마지막 조정(과 그 뒤), 그것도 없으면 마지막 가동. 바퀴 예약이 하나도 없으면 그 장치 설치·신호 연결 박.
 */
export function stuckDevicePointers(level: LevelData, roleId: RoleId, ctx: { struct: SimResult; plan: Plan }, beforeBeat: number): StuckPointer[] {
  const who = (id: ActorId) => nameOf(level, id);
  const wheels = roleDeviceWheels(level, roleId, ctx, beforeBeat);
  const wheelIds = new Set(wheels.map((w) => w.wheelId));
  const wname = (id: string) => level.wheels.find((w) => w.id === id)?.name ?? id;
  const ents = ctx.plan.entries
    .filter((e) => (e.action.type === 'stop' || e.action.type === 'start' || e.action.type === 'tune') && wheelIds.has(e.action.wheel) && e.beat < beforeBeat)
    .filter((e) => acceptedEntry(ctx, e.beat, e.actor))
    .sort((a, b) => a.beat - b.beat);
  const lastIdx = (t: Action['type']) => {
    for (let i = ents.length - 1; i >= 0; i--) if (ents[i]!.action.type === t) return i;
    return -1;
  };
  const anchor = [lastIdx('stop'), lastIdx('tune'), lastIdx('start')].find((i) => i >= 0) ?? -1;
  if (anchor >= 0) {
    const out: StuckPointer[] = [];
    let stopped = false;
    for (const e of ents.slice(anchor, anchor + 3)) {
      const a = e.action;
      if (a.type === 'stop') {
        stopped = true;
        out.push({ beat: e.beat, actor: e.actor, kind: 'stop', text: `${e.beat}박 ${who(e.actor)}: ${wname(a.wheel)} 정지` });
      } else if (a.type === 'start') {
        out.push({ beat: e.beat, actor: e.actor, kind: 'start', text: `${e.beat}박 ${who(e.actor)}: ${wname(a.wheel)} ${stopped ? '재가동' : '가동'}` });
      } else if (a.type === 'tune') {
        out.push({ beat: e.beat, actor: e.actor, kind: 'tune', text: `${e.beat}박 ${who(e.actor)}: ${wname(a.wheel)} 주기 ${a.period}·위상 ${a.phase}로 조정` });
      }
    }
    return out;
  }
  // 바퀴 예약이 없으면 장치 설치·신호 연결 박
  const pool = roleDevicePool(level, roleId, ctx, beforeBeat);
  const out: StuckPointer[] = [];
  for (const e of ctx.plan.entries) {
    if (e.beat >= beforeBeat || !acceptedEntry(ctx, e.beat, e.actor)) continue;
    const a = e.action;
    if (a.type === 'install' && pool.has(a.tool)) out.push({ beat: e.beat, actor: e.actor, kind: 'install', text: `${e.beat}박 ${who(e.actor)}: ${describeAction(level, a)}` });
    else if (a.type === 'attach' && pool.has(a.actuator) && wheelIds.has(a.source))
      out.push({ beat: e.beat, actor: e.actor, kind: 'attach', text: `${e.beat}박 ${who(e.actor)}: ${describeAction(level, a)}` });
  }
  return out.sort((a, b) => a.beat - b.beat).slice(0, 3);
}

/** moved=false 처방: 고칠 박들의 종류에 맞춘 한 줄 */
function stuckFixText(rn: string, ptrs: StuckPointer[]): string {
  const head = `${rn} 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — `;
  const beats = (k: StuckPointer['kind']) => ptrs.filter((p) => p.kind === k).map((p) => `${p.beat}박`);
  if (ptrs.some((p) => p.kind === 'stop')) {
    const st = beats('stop');
    const sa = beats('start');
    return `${head}${st.join('·')} 정지${sa.length ? `·${sa.join('·')} 재가동을` : '를'} 빼거나 바퀴 위상을 다시 맞추기(멈춘 동안 필수 박 동작이 빠짐)`;
  }
  if (ptrs.some((p) => p.kind === 'tune')) return `${head}${beats('tune').join('·')} 주기·위상 조정에서 필수 박 동작이 빠지지 않게 바퀴 주기·위상을 다시 맞추기`;
  if (ptrs.some((p) => p.kind === 'start')) return `${head}${beats('start').join('·')} 가동 박과 바퀴 위상을 다시 맞추기`;
  if (ptrs.length) return `${head}장치 자리·못(쌍못) 연결과 바퀴 위상을 확인`;
  return `${head}바퀴 정지·재가동이나 주기 변경으로 필수 박 동작이 빠졌는지 확인`;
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
            ? `${nm}: ${role.name} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — ${handoverFixText(hf.reason)}`
            : ctx.plan.entries.some((e) => e.actor === id && e.action.type === 'handover')
              ? `${nm}: ${role.name} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 교대 예약이 판정되지 못함(거부): ${role.name} 자리·필수 박인지 확인`
              : `${nm}: ${role.name} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 교대 예약이 없음: 그 박에 자리에서 ‘교대’를 고르기(장치가 같은 모양으로 함께 움직여야 함)`,
          hf && hint ? Math.max(1, hf.beat - 1) : hf?.beat ?? boundBeat,
          id,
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
