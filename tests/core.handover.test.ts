import { describe, expect, it } from 'vitest';
import {
  actionsForBeat,
  planIssues,
  sceneAt,
  simulate,
  validateAction,
  type Action,
} from '../src/core/index';
import { resolveBeat } from '../src/core/resolve';
import { editItems, makeMiniLevel, miniPlan, MINI_ITEMS } from './fixtures/miniLevel';

type Item = [number, string, Action];

describe('교대 (R-5.8)', () => {
  const lv = makeMiniLevel();
  const plan = miniPlan();
  const res = simulate(lv, plan);

  it('성공: 같은 필수 박에 수동 연기 + 장치 동작, 박 끝에 손을 뗀다(원자적)', () => {
    const rep8 = res.reports[7]!;
    expect(rep8.handovers).toHaveLength(1);
    const h = rep8.handovers[0]!;
    expect(h).toMatchObject({ actorId: 'a', roleId: 'jaw', ok: true });
    expect(h.deviceIoU.every((x) => x >= 0.8)).toBe(true);
    expect(h.roleIoU.every((x) => x >= 0.8)).toBe(true);
    // 박 중에는 역할 소품이 아직 있고 수동 연기 중
    for (const q of [0, 1, 2, 3] as const) {
      const sc = sceneAt(lv, res.states[7]!, actionsForBeat(plan, 8), 8, q);
      expect(sc.casters.some((c) => c.id === 'role:jaw')).toBe(true);
      expect(sc.casters.some((c) => c.id === 'dev:clamp')).toBe(true);
    }
    const rb8 = resolveBeat(lv, res.states[7]!, actionsForBeat(plan, 8));
    expect(rb8.rolePieceP.jaw).toEqual([0.5, 1, 0.5, 0]);
    expect(rb8.actuatorP.clamp).toEqual([0.5, 1, 0.5, 0]);
    // 박 끝: 해방
    expect(res.states[7]!.actors.a!.boundRole).toBe('jaw');
    expect(res.states[7]!.rolePieces.jaw!.present).toBe(true);
    expect(res.states[8]!.actors.a!.boundRole).toBeNull();
    expect(res.states[8]!.rolePieces.jaw!.present).toBe(false);
    // 다음 박부터 역할 소품 없음, 장치가 턱을 맡는다
    const sc9 = sceneAt(lv, res.states[8]!, actionsForBeat(plan, 9), 9, 1);
    expect(sc9.casters.some((c) => c.id === 'role:jaw')).toBe(false);
    expect(res.reports[11]!.cueChecks.find((c) => c.roleId === 'jaw')!.ok).toBe(true);
    expect(rep8.events.some((e) => e.includes('교대 성공'))).toBe(true);
  });

  it('잘못된 위상이면 교대 실패: 계속 역할 소품을 쥔다', () => {
    const items = editItems(MINI_ITEMS, [[3, 'a']]); // 위상 조정 생략 → w1 위상 1
    const r = simulate(lv, miniPlan(items), { untilBeat: 12 });
    const h = r.reports[7]!.handovers[0]!;
    expect(h.ok).toBe(false);
    expect(h.deviceIoU[0]!).toBeLessThan(0.8);
    expect(h.roleIoU[0]!).toBeGreaterThanOrEqual(0.8);
    expect(h.reason).toContain('장치');
    expect(r.states[8]!.actors.a!.boundRole).toBe('jaw');
    expect(r.states[8]!.rolePieces.jaw!.present).toBe(true);
    // 연기는 했으므로 8박 턱 큐는 충족
    expect(r.reports[7]!.cueChecks.find((c) => c.roleId === 'jaw')!.ok).toBe(true);
    expect(r.reports[7]!.events.some((e) => e.includes('교대 실패'))).toBe(true);
    // 역할 소품을 쥔 채 9박에 떠나면 12박은 자리 비움 → 턱 큐 실패 +4
    const rep12 = r.reports[11]!;
    expect(rep12.events.some((e) => e.startsWith('자리 비움'))).toBe(true);
    expect(rep12.cueChecks.find((c) => c.roleId === 'jaw')!.ok).toBe(false);
    expect(rep12.errorAdded).toBe(4);
  });

  it('모양만 맞고 동력이 없으면 교대 실패', () => {
    const items = editItems(MINI_ITEMS, [[5, 'a']]); // 가동 생략
    const r = simulate(lv, miniPlan(items), { untilBeat: 8, judge: false });
    expect(r.reports[7]!.handovers[0]!.ok).toBe(false);
    expect(r.states[8]!.actors.a!.boundRole).toBe('jaw');
  });

  it('교대 판정은 judge=false 에서도 계산되어 상태를 바꾼다 (R-12.1)', () => {
    const r = simulate(lv, plan, { untilBeat: 10, judge: false });
    expect(r.reports[7]!.subposes).toEqual([]);
    expect(r.reports[7]!.handovers[0]!.ok).toBe(true);
    expect(r.states[8]!.actors.a!.boundRole).toBeNull();
  });

  it('교대·연기는 필수 박·자리·역할 소품이 있어야 한다 (R-12.2)', () => {
    const s0 = res.states[0]!;
    expect(validateAction(lv, s0, 'a', { type: 'handover' }, 3).reason).toBe('NOT_REQUIRED_BEAT');
    expect(validateAction(lv, s0, 'a', { type: 'perform' }, 4).ok).toBe(true);
    const away = structuredClone(s0);
    away.actors.a!.cell = { r: 2, c: 5 };
    expect(validateAction(lv, away, 'a', { type: 'handover' }, 4).reason).toBe('NOT_AT_POST');
    expect(validateAction(lv, res.states[8]!, 'a', { type: 'perform' }, 12).reason).toBe('NOT_BOUND');
  });
});

describe('필수 박 충돌 (R-5.7) 과 무지시 자동 연기 (R-5.2)', () => {
  const lv = makeMiniLevel();

  it('첫 필수 박에 설치 예약 → REQUIRED_BEAT_CONFLICT 미리 표시, 그 박은 자동 연기', () => {
    const items: Item[] = [[4, 'a', { type: 'install', tool: 'clamp', cell: { r: 0, c: 5 } }]];
    const plan = miniPlan(items);
    const issues = planIssues(lv, plan);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ beat: 4, actorId: 'a', reason: 'REQUIRED_BEAT_CONFLICT' });
    expect(issues[0]!.message).toBe('4박은 턱 필수 박 — 작업과 연기를 동시에 예약할 수 없음');
    const r = simulate(lv, plan, { untilBeat: 4 });
    const acts = r.reports[3]!.actions.filter((x) => x.actorId === 'a');
    expect(acts.map((x) => [x.ok, x.auto ?? false, x.action.type])).toEqual([
      [false, false, 'install'],
      [true, true, 'perform'],
    ]);
    expect(r.states[4]!.actuators.clamp).toBeUndefined();
    expect(r.reports[3]!.cueChecks.find((c) => c.roleId === 'jaw')!.ok).toBe(true);
  });

  it('같은 설치를 빈 박에 예약하면 충돌 없음 — 네 번째 일손 없이 첫 교대 가능 (D2 축소판)', () => {
    expect(planIssues(lv, miniPlan())).toEqual([]);
    const r = simulate(lv, miniPlan(), { untilBeat: 8, judge: false });
    expect(r.reports[7]!.handovers[0]!.ok).toBe(true);
  });

  it('필수 박에는 이동도 거부, 대기·연기·교대만 허용', () => {
    const s0 = simulate(lv, miniPlan([]), { untilBeat: 0 }).states[0]!;
    expect(validateAction(lv, s0, 'b', { type: 'move', path: [{ r: 0, c: 0 }], gait: 'walk' }, 1).reason).toBe('REQUIRED_BEAT_CONFLICT');
    expect(validateAction(lv, s0, 'b', { type: 'wait' }, 1).ok).toBe(true);
    expect(validateAction(lv, s0, 'b', { type: 'perform' }, 1).ok).toBe(true);
    expect(validateAction(lv, s0, 'b', { type: 'move', path: [{ r: 0, c: 0 }], gait: 'walk' }, 2).ok).toBe(true);
  });

  it('무지시 배우는 자기 자리에서 필수 연기를 자동 수행 (빈 계획)', () => {
    const r = simulate(lv, miniPlan([]), { untilBeat: 8 });
    for (const rep of r.reports) {
      const autos = rep.actions.filter((x) => x.auto).map((x) => x.actorId).sort();
      const expected: string[] = [];
      if (rep.beat % 4 === 0) expected.push('a');
      if (rep.beat % 2 === 1) expected.push('b');
      if (rep.beat % 4 === 2 || rep.beat % 4 === 3) expected.push('c');
      expect(autos).toEqual(expected.sort());
      expect(rep.errorAdded).toBe(0);
      expect(rep.exposureAdded).toBe(0);
    }
  });
});
