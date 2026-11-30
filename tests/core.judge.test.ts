import { describe, expect, it } from 'vitest';
import {
  actionsForBeat,
  initialState,
  judgeScene,
  maskCount,
  sceneAt,
  sceneOfState,
  simulate,
  type Action,
  type LevelData,
} from '../src/core/index';
import { editItems, makeMiniLevel, miniPlan, MINI_ITEMS } from './fixtures/miniLevel';

type Item = [number, string, Action];
const run1 = (r: number, c: number): Action => ({ type: 'move', path: [{ r, c }], gait: 'run' });

describe('장면과 기본 판정 (R-3)', () => {
  const lv = makeMiniLevel();

  it('0박: 정본 배치 = 역할 소품 → IoU 1, 웅크린 배우는 목표 안에 숨는다', () => {
    const j = judgeScene(lv, sceneOfState(lv, initialState(lv)));
    expect(j.iou).toBe(1);
    expect(j.exposure).toEqual({ a: 0, b: 0, c: 0 });
    expect(Object.values(j.partIoU).every((x) => x === 1)).toBe(true);
    expect(j.bowClass).toBe('N');
    expect(maskCount(j.masks.missing)).toBe(0);
    expect(maskCount(j.masks.protrude)).toBe(0);
  });

  it('캐스터 id·종류 규칙, 바퀴·큐는 그림자 없음', () => {
    const r = simulate(lv, miniPlan(), { untilBeat: 2, judge: false });
    const sc = sceneOfState(lv, r.states[2]!);
    const ids = sc.casters.map((c) => `${c.kind}:${c.id}`);
    expect(ids).toEqual([
      'setPiece:set:body',
      'device:dev:clamp',
      'device:dev:pivot',
      'device:dev:umbrella',
      'fixture:fix:hinge',
      'rolePiece:role:jaw',
      'rolePiece:role:tail',
      'rolePiece:role:wing',
      'actorBody:body:a',
      'actorBody:body:b',
      'actorBody:body:c',
    ]);
    expect(sc.casters.find((c) => c.id === 'role:jaw')!.actorId).toBe('a');
    expect(sc.casters.find((c) => c.id === 'dev:clamp')!.depth).toBe(40);
  });

  it('설치물은 다음 박부터 장면에 들어간다 (R-5.9)', () => {
    const plan = miniPlan();
    const r = simulate(lv, plan, { untilBeat: 2, judge: false });
    const during1 = sceneAt(lv, r.states[0]!, actionsForBeat(plan, 1), 1, 3);
    expect(during1.casters.some((c) => c.id === 'dev:clamp')).toBe(false);
    const during2 = sceneAt(lv, r.states[1]!, actionsForBeat(plan, 2), 2, 0);
    expect(during2.casters.some((c) => c.id === 'dev:clamp')).toBe(true);
  });

  it('q3 장면 = 박 끝 상태 장면 (설치·교대 없는 박)', () => {
    const plan = miniPlan();
    const r = simulate(lv, plan, { untilBeat: 14, judge: false });
    for (const n of [11, 12, 13]) {
      const a = sceneAt(lv, r.states[n - 1]!, actionsForBeat(plan, n), n, 3);
      const b = sceneOfState(lv, r.states[n]!);
      expect(a.casters).toEqual(b.casters);
      expect(a.target).toEqual(b.target);
    }
  });

  it('집게를 조명 쪽으로 옮기면 턱 그림자가 커진다 (shift, 다음 박 효력)', () => {
    const items: Item[] = [
      [1, 'a', { type: 'install', tool: 'clamp', cell: { r: 1, c: 5 } }],
      [2, 'a', { type: 'shift', actuator: 'clamp', cell: { r: 0, c: 5 } }],
    ];
    const plan = miniPlan(items);
    const r = simulate(lv, plan, { untilBeat: 3 });
    const area = (sc: ReturnType<typeof sceneOfState>) => {
      const m = judgeScene(lv, { ...sc, casters: sc.casters.filter((c) => c.id === 'dev:clamp') }).masks.S;
      return maskCount(m);
    };
    const small = area(sceneOfState(lv, r.states[1]!));
    const during = area(sceneAt(lv, r.states[1]!, actionsForBeat(plan, 2), 2, 3));
    const big = area(sceneOfState(lv, r.states[2]!));
    expect(during).toBe(small);
    expect(big).toBeGreaterThan(small * 1.4);
    // 1레일(조명 쪽)의 집게 = 턱 부위와 같은 크기 → 턱 창 IoU 1
    expect(r.reports[2]!.subposes[3]!.partIoU.jaw).toBe(1);
  });

  it('shift 규칙: 고정물 불가, 대각선 불가, 도착 칸 비어 있어야', () => {
    const r = simulate(lv, miniPlan([[1, 'a', { type: 'install', tool: 'clamp', cell: { r: 1, c: 5 } }]]), { untilBeat: 1, judge: false });
    const s = r.states[1]!;
    const v = (a: Action) => r && simulate(lv, miniPlan([[1, 'a', { type: 'install', tool: 'clamp', cell: { r: 1, c: 5 } }], [2, 'a', a]]), { untilBeat: 2, judge: false }).reports[1]!.actions.find((x) => x.actorId === 'a')!;
    expect(v({ type: 'shift', actuator: 'hinge', cell: { r: 1, c: 4 } }).reason).toBe('FIXED_DEVICE');
    expect(v({ type: 'shift', actuator: 'clamp', cell: { r: 0, c: 4 } }).reason).toBe('BAD_SHIFT');
    expect(v({ type: 'shift', actuator: 'clamp', cell: { r: 1, c: 4 } }).ok).toBe(true);
    expect(v({ type: 'shift', actuator: 'clamp', cell: { r: 2, c: 5 } }).ok).toBe(true);
    expect(v({ type: 'install', tool: 'nail', cell: { r: 1, c: 4 } }).reason).toBe('WRONG_TOOL_TYPE');
    expect(s.actuators.clamp!.installedBy).toBe('a');
  });

  it('같은 박 같은 칸 설치: 뒤 배우 CELL_HAS_DEVICE', () => {
    const items: Item[] = [
      [1, 'a', { type: 'install', tool: 'clamp', cell: { r: 0, c: 4 } }],
      [1, 'c', { type: 'install', tool: 'umbrella', cell: { r: 0, c: 4 } }],
    ];
    const r = simulate(lv, miniPlan(items), { untilBeat: 1, judge: false });
    expect(r.reports[0]!.actions.find((x) => x.actorId === 'c')!.reason).toBe('CELL_HAS_DEVICE');
    expect(r.states[1]!.workbench.c).toContain('umbrella');
    expect(r.states[1]!.workbench.a).not.toContain('clamp');
  });
});

describe('의심 (R-7)', () => {
  it('오차 +4 는 박당 한 번: 자리 비운 박에 턱 큐 실패', () => {
    const lv = makeMiniLevel();
    const r = simulate(lv, miniPlan([[3, 'a', { type: 'move', path: [{ r: 2, c: 5 }], gait: 'walk' }]]), { untilBeat: 5 });
    const rep4 = r.reports[3]!;
    expect(rep4.cueChecks.find((c) => c.roleId === 'jaw')!.ok).toBe(false);
    expect(rep4.errorAdded).toBe(4);
    expect(rep4.exposureAdded).toBe(0);
    expect(rep4.suspicionAfter).toBe(4);
    expect(rep4.events.some((e) => e.startsWith('자리 비움'))).toBe(true);
    expect(r.reports[2]!.suspicionAfter).toBe(0);
    expect(r.outcome.failures).toEqual([]); // 실수 한 번은 허용
  });

  it('노출 +10 은 박당 한 번: 곧게 서서 달려 머리 밖으로 튀어나옴 → 돌출 위치 표시', () => {
    const lv = makeMiniLevel();
    const plan = miniPlan([[1, 'a', run1(0, 4)]]);
    const r = simulate(lv, plan, { untilBeat: 2 });
    const rep1 = r.reports[0]!;
    expect(rep1.exposureAdded).toBe(10);
    expect(rep1.exposedActors).toEqual(['a']);
    expect(rep1.maxExposure).toBeGreaterThan(0.3);
    expect(rep1.subposes.filter((s) => s.exposure.a! > 0.1).length).toBe(4); // 네 서브포즈 모두 노출이어도 +10 한 번
    expect(rep1.errorAdded).toBe(0); // 작은 돌출은 전체 IoU 0.90 을 깨지 않음
    expect(rep1.suspicionAfter).toBe(10);
    const j = judgeScene(lv, sceneAt(lv, r.states[0]!, actionsForBeat(plan, 1), 1, 3));
    expect(maskCount(j.masks.exposed)).toBeGreaterThan(0);
    expect(maskCount(j.masks.protrude)).toBeGreaterThanOrEqual(maskCount(j.masks.exposed));
    // 다음 박 웅크리면(대기) 다시 숨는다
    expect(r.reports[1]!.exposureAdded).toBe(0);
  });

  it('날개 아래에서는 서서 달려도 가려진다', () => {
    const lv = makeMiniLevel();
    const r = simulate(lv, miniPlan([[1, 'c', run1(0, 3)]]), { untilBeat: 1 });
    expect(r.reports[0]!.maxExposure).toBe(0);
    expect(r.reports[0]!.exposureAdded).toBe(0);
  });

  it('의심 ≥ 한도인 박에 SUSPICION 한 번 (한 번의 실수는 허용)', () => {
    const lv = makeMiniLevel();
    lv.suspicionLimit = 14;
    // 2박 노출 +10 (허용) → 3박 꼬리 자리 비움 +4 = 14 → 실패
    const r = simulate(lv, miniPlan([[2, 'b', run1(0, 1)]]), { untilBeat: 6 });
    const sus = r.outcome.failures.filter((f) => f.reason === 'SUSPICION');
    expect(sus).toHaveLength(1);
    expect(sus[0]!.beat).toBe(3);
    expect(r.reports[1]!.failures).toEqual([]);
    expect(r.outcome.suspicionPeak).toBe(r.outcome.suspicionFinal);
  });

  it('기본 한도 100: 누적이 100 에 닿는 첫 박에서 실패', () => {
    const lv = makeMiniLevel();
    lv.actors[1]!.roleId = null; // 나는 역할 없이 계속 서서 뛰어다님
    const items: Item[] = [];
    for (let n = 1; n <= 40; n++) items.push([n, 'b', run1(0, n % 2 === 1 ? 1 : 0)]);
    const r = simulate(lv, miniPlan(items));
    const first = r.reports.find((x) => x.suspicionAfter >= 100)!;
    const sus = r.outcome.failures.filter((f) => f.reason === 'SUSPICION');
    expect(sus).toHaveLength(1);
    expect(sus[0]!.beat).toBe(first.beat);
    expect(r.reports[first.beat - 2]!.suspicionAfter).toBeLessThan(100);
    expect(r.outcome.success).toBe(false);
  });
});

describe('인사 (R-8)', () => {
  function bowWheelLevel(): LevelData {
    const lv = makeMiniLevel();
    for (const a of lv.actors) a.deadlineBeat = null; // 잠기지 않게(다가 바퀴를 돌릴 수 있게)
    lv.tools.push({ id: 'nailH', type: 'nail', name: '머리 못', pins: [2] });
    lv.wheels.push({ id: 'w4', name: '머리 바퀴', cell: { r: 2, c: 3 }, period: 3, phase: 0, allowedPeriods: [3], running: false });
    lv.preinstalledSignals.push({ toolId: 'nailH', sourceId: 'w4', actuatorId: 'hinge' });
    return lv;
  }
  const noLatchNoExitC = editItems(MINI_ITEMS, [
    [8, 'c'],
    [15, 'c'],
    [16, 'c'],
  ]);

  it('1회: 래치가 기계식 큐에서 재생 → 창 안 완주 1회, 성공', () => {
    const lv = makeMiniLevel();
    const r = simulate(lv, miniPlan());
    expect(r.states[40]!.bowTrack.completed).toEqual([{ startBeat: 36, endBeat: 37 }]);
    expect(r.outcome.bowCount).toBe(1);
    expect(r.outcome.earlyBows).toBe(0);
    expect(r.outcome.success).toBe(true);
    const classes = r.reports.slice(35, 37).flatMap((x) => x.subposes.map((s) => s.bowClass));
    expect(classes[0]).toBe('N');
    expect(classes[3]).toBe('B');
    expect(classes[7]).toBe('N');
  });

  it('0회: 래치 미설치 → BOW 실패(마지막 박)', () => {
    const lv = makeMiniLevel();
    const r = simulate(lv, miniPlan(editItems(MINI_ITEMS, [[8, 'c']])));
    expect(r.outcome.bowCount).toBe(0);
    const bow = r.outcome.failures.filter((f) => f.reason === 'BOW');
    expect(bow).toHaveLength(1);
    expect(bow[0]!.beat).toBe(40);
    expect(bow[0]!.message).toContain('0회');
    expect(r.outcome.success).toBe(false);
  });

  it('2회: 창 안에서 두 번 숙이면 실패', () => {
    const lv = bowWheelLevel();
    const r = simulate(lv, miniPlan([...noLatchNoExitC, [33, 'c', { type: 'start', wheel: 'w4' }]]));
    expect(r.states[40]!.bowTrack.completed).toEqual([
      { startBeat: 35, endBeat: 36 },
      { startBeat: 38, endBeat: 39 },
    ]);
    expect(r.outcome.bowCount).toBe(2);
    expect(r.outcome.earlyBows).toBe(0);
    expect(r.outcome.failures.find((f) => f.reason === 'BOW')!.message).toContain('2회');
  });

  it('이른 인사: 창 시작 전에 숙이면 실패', () => {
    const lv = bowWheelLevel();
    const r = simulate(lv, miniPlan([...noLatchNoExitC, [29, 'c', { type: 'start', wheel: 'w4' }]]));
    expect(r.states[40]!.bowTrack.completed[0]).toEqual({ startBeat: 32, endBeat: 33 });
    expect(r.outcome.earlyBows).toBe(1);
    expect(r.outcome.failures.find((f) => f.reason === 'BOW')!.message).toContain('이른 인사');
    expect(r.outcome.success).toBe(false);
  });

  it('판정을 끈 시뮬레이션은 인사·의심 값을 비워 둔다 (R-12.8)', () => {
    const lv = makeMiniLevel();
    const r = simulate(lv, miniPlan(), { judge: false });
    expect(r.outcome.bowCount).toBe(0);
    expect(r.outcome.suspicionFinal).toBe(0);
    expect(r.outcome.failures).toEqual([]);
    expect(r.outcome.success).toBe(false);
    expect(r.reports.every((x) => x.subposes.length === 0 && x.cueChecks.length === 0)).toBe(true);
  });
});
