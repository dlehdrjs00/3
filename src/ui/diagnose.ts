/**
 * 실패 원인 추적(순수 함수): 실패 기록 하나를 받아 "누가 · 몇 박 · 무엇을 · 어떻게 고칠지"를 줄 단위로 만든다.
 * 판정 보고서(진행한 박)·구조 시뮬레이션(전체 계획, 교대 판정 포함)·계획 점검(거부될 행동)을 함께 본다.
 * 실패 패널·결과 카드가 쓰며, 화면만 보고 고칠 배우·박을 설명할 수 있게 하는 것이 목표(D6).
 */
import { clockLabel, josa, requiredBeats } from '../core';
import type { ActorId, BeatReport, CueCheck, FailRecord, LevelData, Plan, PlanIssue, RoleId, SimResult } from '../core/types';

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

/** 그 역할 장치(역할을 처음 맡은 배우가 만든 작동기)를 움직이는 바퀴와, 계획에서 그 바퀴를 조정·연결한 박 */
function roleDeviceWheels(level: LevelData, roleId: RoleId, ctx: { struct: SimResult; plan: Plan }, beat: number) {
  const holder = level.actors.find((a) => a.roleId === roleId);
  const st = ctx.struct.states[Math.min(beat, ctx.struct.states.length - 1)];
  if (!st) return [];
  const acts = Object.values(st.actuators).filter((a) => !a.fixed);
  const mine = acts.filter((a) => holder && a.installedBy === holder.id);
  const pool = new Set((mine.length ? mine : acts).map((a) => a.toolId));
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
      if (role && !okHo)
        fix(
          `${nm}: ${role.name} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인`,
          failHo[0]?.beat ?? boundBeat,
          id,
        );
      fix(`${nm}: ${dl}박(${clockLabel(level, dl)})까지 출구에 닿도록 ${role ? '더 일찍 교대하고 ' : ''}이동`, dl, id);
      break;
    }
    case 'SUSPICION': {
      const err: number[] = [];
      const exp: Array<{ beat: number; who: string }> = [];
      for (const r of ctx.reports) {
        if (!r || r.beat > f.beat) continue;
        if (r.errorAdded) err.push(r.beat);
        if (r.exposureAdded)
          exp.push({ beat: r.beat, who: r.exposedActors.map((a) => `${nameOf(level, a)} ${Math.round(r.maxExposure * 100)}%`).join('·') });
      }
      for (const e of exp.slice(0, 3)) cause(`${e.beat}박 노출 +10 — ${e.who} 몸이 용 밖으로 드러남`, e.beat);
      if (exp.length > 3) cause(`그 밖에 노출 ${exp.length - 3}박`, null);
      if (err.length) {
        const first = err.slice(0, 6).join('·');
        cause(`오차 +4 ${err.length}박(${first}${err.length > 6 ? '…' : ''}) — 그림자 윤곽 IoU < 0.90 또는 부위 큐 실패`, err[0]);
      }
      if (exp.length) fix('드러난 박에 그 배우를 날개가 올라가는 박(●)에 걷게 하거나, 서지 말고 수그려 걷기', exp[0].beat);
      if (err.length) fix('오차 박을 탭해 누락(파랑 빗금)·돌출(주황 점)을 보고 장치 위치·위상을 고치기', err[0]);
      break;
    }
    case 'POST_EXIT_CUE': {
      const role = level.roles.find((r) => r.id === f.roleId);
      const holder = level.actors.find((a) => a.roleId === f.roleId);
      const r = ctx.reports.find((x) => x && x.beat === f.beat);
      const ccs = r?.cueChecks.filter((c) => c.roleId === f.roleId) ?? [];
      const cc = ccs.find((c) => !c.ok) ?? ccs[0];
      const rn = role?.name ?? '부위';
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
