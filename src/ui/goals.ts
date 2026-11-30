/**
 * '할 일' 점검표: 지금 계획을 구조 시뮬레이션(judge=false, 교대 판정은 항상 계산 — R-12.1 4단계)으로 돌린 결과에서
 * 배우별로 남은 일(역할 넘기기·마감 안 퇴장·마지막 인사 래치)을 뽑는다. 튜토리얼이 끝난 뒤에도 무엇을 할지 화면에 남긴다.
 * 순수 함수(테스트 가능). 판정(오차·노출·큐)은 보지 않는다 — 그건 진행해서 확인한다.
 */
import { clockLabel, josa } from '../core';
import type { ActorId, LevelData, SimResult } from '../core/types';

export interface GoalItem {
  key: string;
  actorId: ActorId | null;
  text: string;
  done: boolean;
  /** 계획에 있지만 실패할 것(교대 실패·마감 초과) */
  bad: boolean;
  beat: number | null;
}

function fix2(x: number): string {
  return (Math.round(x * 100) / 100).toFixed(2);
}

export function planGoals(level: LevelData, struct: SimResult): GoalItem[] {
  const out: GoalItem[] = [];
  const states = struct.states;
  const last = states[states.length - 1];
  for (const a of level.actors) {
    const role = a.roleId ? level.roles.find((r) => r.id === a.roleId) : null;
    if (role && a.deadlineBeat !== null) {
      let okBeat: number | null = null;
      let fail: { beat: number; text: string } | null = null;
      for (const rep of struct.reports) {
        for (const ho of rep.handovers) {
          if (ho.actorId !== a.id) continue;
          if (ho.ok && okBeat === null) okBeat = rep.beat;
          if (!ho.ok && !fail && okBeat === null) {
            const dev = ho.deviceIoU.length ? Math.min(...ho.deviceIoU) : 0;
            const rol = ho.roleIoU.length ? Math.min(...ho.roleIoU) : 0;
            const why = ho.reason ? ho.reason : dev < 0.8 ? `장치 그림자가 ${josa(role.name, '와/과')} 안 맞음(장치 IoU ${fix2(dev)} < 0.80)` : `역할 IoU ${fix2(rol)}`;
            fail = { beat: rep.beat, text: why };
          }
        }
        if (okBeat !== null) break;
      }
      if (okBeat !== null) {
        out.push({ key: `ho:${a.id}`, actorId: a.id, text: `${a.name}: ${okBeat}박 교대로 ${josa(role.name, '을/를')} 장치에 넘김`, done: true, bad: false, beat: okBeat });
      } else if (fail) {
        out.push({ key: `ho:${a.id}`, actorId: a.id, text: `${a.name}: ${fail.beat}박 교대 실패 예상 — ${fail.text}`, done: false, bad: true, beat: fail.beat });
      } else {
        out.push({
          key: `ho:${a.id}`,
          actorId: a.id,
          text: `${a.name}: ${role.name} 필수 박(●)에 ‘교대’ 예약 — 장치가 같은 박에 함께 움직여야 손을 뗌`,
          done: false,
          bad: false,
          beat: null,
        });
      }
    }
    if (a.deadlineBeat !== null) {
      const fin = last?.actors[a.id];
      const exitName = level.exits[0]?.name ?? '출구';
      if (fin && fin.exitedAtBeat !== null) {
        const b = fin.exitedAtBeat;
        if (b <= a.deadlineBeat)
          out.push({ key: `exit:${a.id}`, actorId: a.id, text: `${a.name}: ${b}박(${clockLabel(level, b)}) 퇴장 — 마감 ${a.deadlineBeat}박 안`, done: true, bad: false, beat: b });
        else
          out.push({
            key: `exit:${a.id}`,
            actorId: a.id,
            text: `${a.name}: ${b}박 퇴장 예정 — 마감 ${a.deadlineBeat}박보다 ${b - a.deadlineBeat}박 늦음`,
            done: false,
            bad: true,
            beat: b,
          });
      } else {
        out.push({
          key: `exit:${a.id}`,
          actorId: a.id,
          text: `${a.name}: ${a.deadlineBeat}박(${clockLabel(level, a.deadlineBeat)})까지 ${josa(exitName, '(으)로')} 퇴장 예약`,
          done: false,
          bad: false,
          beat: a.deadlineBeat,
        });
      }
    }
  }
  if (level.bow) {
    const cueIds = new Set(level.cues.map((c) => c.id));
    const latched = last ? Object.values(last.signals).find((s) => s.type === 'latch' && cueIds.has(s.sourceId)) : undefined;
    const cue = level.cues[0];
    const latchTool = level.tools.find((t) => t.type === 'latch');
    const owner = latchTool ? level.actors.find((a) => a.workbench.includes(latchTool.id)) : undefined;
    if (latched)
      out.push({
        key: 'bow',
        actorId: owner?.id ?? null,
        text: `마지막 인사: ${latched.attachedAtBeat}박에 ${josa(latchTool?.name ?? '래치', '을/를')} ${cue?.name ?? '큐'}에 연결`,
        done: true,
        bad: false,
        beat: latched.attachedAtBeat,
      });
    else
      out.push({
        key: 'bow',
        actorId: owner?.id ?? null,
        text: `마지막 인사(${level.bow.windowStart}~${level.bow.windowEnd}박): ${owner ? josa(owner.name, '이/가') + ' ' : ''}${josa(latchTool?.name ?? '래치', '을/를')} ${cue?.name ?? '큐'}에 연결`,
        done: false,
        bad: false,
        beat: null,
      });
  }
  return out;
}
