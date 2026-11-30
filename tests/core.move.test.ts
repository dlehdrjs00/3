import { describe, expect, it } from 'vitest';
import {
  cellAnchor,
  initialState,
  legalActions,
  planIssues,
  sceneAt,
  simulate,
  stepBeat,
  validateAction,
  type Action,
} from '../src/core/index';
import { resolveBeat } from '../src/core/resolve';
import { editItems, makeMiniLevel, miniPlan, MINI_ITEMS } from './fixtures/miniLevel';

type Item = [number, string, Action];
const walk = (r: number, c: number): Action => ({ type: 'move', path: [{ r, c }], gait: 'walk' });
const exitWalk: Action = { type: 'move', path: [{ exit: 'exit' }], gait: 'walk' };

describe('이동 검증 (R-5.3)', () => {
  const lv = makeMiniLevel();
  const s0 = initialState(lv); // 가 (1,5), 나 (1,0), 다 (1,3)
  const v = (actor: string, a: Action, beat = 2) => validateAction(lv, s0, actor, a, beat);

  it('walk = 정확히 1걸음, run = 1~2걸음', () => {
    expect(v('a', walk(2, 5)).ok).toBe(true);
    expect(v('a', { type: 'move', path: [{ r: 2, c: 5 }, { r: 2, c: 4 }], gait: 'walk' }).reason).toBe('BAD_PATH');
    expect(v('a', { type: 'move', path: [{ r: 1, c: 4 }, { r: 0, c: 3 }], gait: 'run' }).ok).toBe(true);
    expect(v('a', { type: 'move', path: [{ r: 2, c: 5 }], gait: 'run' }).ok).toBe(true);
    expect(
      v('a', { type: 'move', path: [{ r: 2, c: 5 }, { r: 2, c: 4 }, { r: 2, c: 3 }], gait: 'run' }).reason,
    ).toBe('BAD_PATH');
    expect(v('a', { type: 'move', path: [], gait: 'walk' }).reason).toBe('BAD_PATH');
  });

  it('인접·격자·막힌 칸·점유', () => {
    expect(v('a', walk(1, 3)).reason).toBe('NOT_ADJACENT');
    expect(v('a', walk(1, 5)).reason).toBe('NOT_ADJACENT'); // 제자리
    expect(v('a', walk(3, 5)).reason).toBe('OUT_OF_GRID');
    expect(v('c', walk(0, 2), 1).reason).toBe('BLOCKED');
    expect(v('a', { type: 'move', path: [{ r: 1, c: 4 }, { r: 1, c: 3 }], gait: 'run' }).reason).toBe('CELL_OCCUPIED');
    expect(v('a', { type: 'move', path: [{ r: 1, c: 4 }, { r: 1, c: 3 }], gait: 'run' }).message).toContain('다');
  });

  it('출구: exit.from 칸에서만, 경로의 마지막이어야 한다', () => {
    // 출구 경로 구조 검사는 교대를 마친(역할 소품을 놓은) 배우로 본다 — 쥔 채로는 아예 못 나간다(아래 테스트)
    const free = structuredClone(s0);
    free.actors.a!.boundRole = null;
    expect(validateAction(lv, free, 'a', exitWalk, 2).reason).toBe('NOT_ADJACENT');
    const s = structuredClone(free);
    s.actors.a!.cell = { r: 2, c: 2 };
    expect(validateAction(lv, s, 'a', exitWalk, 2).ok).toBe(true);
    expect(
      validateAction(lv, s, 'a', { type: 'move', path: [{ exit: 'exit' }, { r: 2, c: 3 }], gait: 'run' }, 2).reason,
    ).toBe('BAD_PATH');
    expect(validateAction(lv, s, 'a', { type: 'move', path: [{ exit: 'nope' }], gait: 'walk' }, 2).reason).toBe('BAD_PATH');
    // 달려서 직전 걸음 칸이 exit.from 이면 출구 가능
    const s2 = structuredClone(free);
    s2.actors.a!.cell = { r: 2, c: 3 };
    expect(validateAction(lv, s2, 'a', { type: 'move', path: [{ r: 2, c: 2 }, { exit: 'exit' }], gait: 'run' }, 2).ok).toBe(true);
  });

  it('같은 박 같은 도착 칸: 배열 앞 배우만 (R-12.1)', () => {
    const { report, state } = stepBeat(lv, s0, { a: walk(2, 4), c: walk(2, 4) }, { judge: false });
    expect(report.actions.find((x) => x.actorId === 'a')!.ok).toBe(true);
    const rc = report.actions.find((x) => x.actorId === 'c')!;
    expect(rc.reason).toBe('CELL_OCCUPIED');
    expect(rc.message).toContain('이번 박');
    expect(state.actors.a!.cell).toEqual({ r: 2, c: 4 });
    expect(state.actors.c!.cell).toEqual({ r: 1, c: 3 });
  });

  it('잘못된 입력: UNKNOWN_ACTOR, BAD_ACTION', () => {
    expect(v('zz', walk(0, 0)).reason).toBe('UNKNOWN_ACTOR');
    expect(v('a', { type: 'dance' } as unknown as Action).reason).toBe('BAD_ACTION');
  });
});

describe('이동 보간과 실루엣 (R-5.3)', () => {
  const lv = makeMiniLevel();
  const s0 = initialState(lv);

  it('2걸음 달리기: q1 = 첫 칸, q3 = 도착, 실루엣 run', () => {
    const rb = resolveBeat(lv, s0, { a: { type: 'move', path: [{ r: 1, c: 4 }, { r: 0, c: 3 }], gait: 'run' } });
    const m = rb.motion.a!;
    expect(m.sil).toBe('run');
    expect(m.pos[1]).toEqual(cellAnchor(lv, { r: 1, c: 4 }));
    expect(m.pos[3]).toEqual(cellAnchor(lv, { r: 0, c: 3 }));
    const p0 = cellAnchor(lv, { r: 1, c: 5 });
    const p1 = cellAnchor(lv, { r: 1, c: 4 });
    expect(m.pos[0]!.x).toBeCloseTo((p0.x + p1.x) / 2, 12);
  });

  it('1걸음 걷기: f=(q+1)/4 등간격', () => {
    const rb = resolveBeat(lv, s0, { a: walk(2, 5) });
    const A = cellAnchor(lv, { r: 1, c: 5 });
    const B = cellAnchor(lv, { r: 2, c: 5 });
    rb.motion.a!.pos.forEach((p, q) => expect(p!.z).toBeCloseTo(A.z + ((B.z - A.z) * (q + 1)) / 4, 12));
    expect(rb.motion.a!.sil).toBe('walk');
  });

  it('출구로 끝나는 이동은 q3 에서 무대에서 사라진다', () => {
    const s = structuredClone(s0);
    s.actors.a!.cell = { r: 2, c: 2 };
    s.actors.a!.boundRole = null; // 교대를 마친 배우
    for (const q of [0, 1, 2] as const) {
      expect(sceneAt(lv, s, { a: exitWalk }, 1, q).casters.some((c) => c.id === 'body:a')).toBe(true);
    }
    expect(sceneAt(lv, s, { a: exitWalk }, 1, 3).casters.some((c) => c.id === 'body:a')).toBe(false);
    const { state, report } = stepBeat(lv, s, { a: exitWalk }, { judge: false });
    expect(state.actors.a!.cell).toBeNull();
    expect(state.actors.a!.exitedAtBeat).toBe(1);
    expect(report.exits).toEqual([{ actorId: 'a', exitId: 'exit', boarded: true }]);
  });
});

describe('마감·탑승·잠금 (R-5.10, R-9)', () => {
  const lv = makeMiniLevel(); // 가 마감 14박
  const base = editItems(MINI_ITEMS, [
    [9, 'a'],
    [10, 'a'],
    [11, 'a'],
    [12, 'a'],
    [10, 'b'],
    [13, 'b'],
    [14, 'b'],
    [15, 'c'],
    [16, 'c'],
  ]);
  const route = (aStep3: number): Item[] => [
    ...base,
    [9, 'a', walk(2, 4)],
    [10, 'a', walk(2, 3)],
    [aStep3, 'a', walk(2, 2)],
    [aStep3 + 1, 'a', exitWalk],
    [10, 'b', walk(2, 1)],
    [aStep3 + 2, 'b', walk(2, 2)],
    [aStep3 + 3, 'b', exitWalk],
    [aStep3 + 4, 'c', walk(2, 2)],
    [aStep3 + 5, 'c', exitWalk],
  ];

  it('출구 도달 박 = 마감 박 → 탑승', () => {
    const r = simulate(lv, miniPlan(route(13)));
    expect(r.outcome.exitBeats.a).toBe(14);
    expect(r.outcome.boarded.a).toBe(true);
    expect(r.outcome.failures.filter((f) => f.reason === 'MISSED_BUS')).toEqual([]);
    expect(r.outcome.success).toBe(true);
  });

  it('마감 + 1 → MISSED_BUS (마감 박에 기록), boarded=false', () => {
    const r = simulate(lv, miniPlan(route(14)));
    expect(r.outcome.exitBeats.a).toBe(15);
    expect(r.outcome.boarded.a).toBe(false);
    const miss = r.outcome.failures.filter((f) => f.reason === 'MISSED_BUS');
    expect(miss).toHaveLength(1);
    expect(miss[0]).toMatchObject({ beat: 14, actorId: 'a' });
    expect(miss[0]!.message).toContain('가');
    expect(r.outcome.success).toBe(false);
    // 구조 시뮬레이션도 MISSED_BUS 는 기록 (R-12.8)
    const rs = simulate(lv, miniPlan(route(14)), { judge: false });
    expect(rs.outcome.failures.map((f) => f.reason)).toEqual(['MISSED_BUS']);
  });

  it('퇴장하지 않으면 마감 박에 MISSED_BUS, boarded=null', () => {
    const r = simulate(lv, miniPlan(base), { judge: false });
    expect(r.outcome.boarded.a).toBeNull();
    expect(r.outcome.failures.filter((f) => f.reason === 'MISSED_BUS').map((f) => [f.beat, f.actorId])).toEqual([
      [14, 'a'],
      [24, 'b'],
      [30, 'c'],
    ]);
  });

  it('마지막 배우가 퇴장한 박 끝에 잠금 → 이후 모든 무대 입력 LOCKED, 장치는 계속', () => {
    const plan = miniPlan();
    const r = simulate(lv, plan);
    expect(r.states[15]!.locked).toBe(false);
    expect(r.states[16]!.locked).toBe(true);
    expect(r.states[16]!.lastExitBeat).toBe(16);
    expect(r.outcome.lastExitBeat).toBe(16);
    expect(r.reports[15]!.events.some((e) => e.includes('잠김'))).toBe(true);
    expect(validateAction(lv, r.states[16]!, 'a', walk(2, 3), 17).reason).toBe('LOCKED');
    expect(validateAction(lv, r.states[16]!, 'c', { type: 'stop', wheel: 'w3' }, 17).reason).toBe('LOCKED');
    expect(legalActions(lv, r.states[16]!, 'b', 17)).toEqual([{ type: 'wait' }]);
    const late = miniPlan([...MINI_ITEMS, [20, 'c', { type: 'stop', wheel: 'w3' }]]);
    expect(planIssues(lv, late)).toEqual([expect.objectContaining({ beat: 20, actorId: 'c', reason: 'LOCKED' })]);
    // 장치는 잠금 뒤에도 신호대로
    expect(r.reports[19]!.cueChecks.every((c) => c.ok)).toBe(true);
    expect(r.outcome.postExitCueFailures).toEqual([]);
  });

  it('마감 있는 배우가 없으면 잠기지 않는다 (R-12.5)', () => {
    const lv2 = makeMiniLevel();
    for (const a of lv2.actors) a.deadlineBeat = null;
    const r = simulate(lv2, miniPlan(), { judge: false });
    expect(r.states[40]!.locked).toBe(false);
    expect(r.outcome.boarded).toEqual({ a: true, b: true, c: true });
  });

  it('잠금 뒤 큐 실패 → POST_EXIT_CUE (박마다)', () => {
    // 다가 교대(10박) 뒤 퇴장 전에 날개 바퀴를 멈춘다(13박) → 잠금(16박) 뒤 날개 필수 박마다 큐 실패
    const items: Item[] = [...MINI_ITEMS, [13, 'c', { type: 'stop', wheel: 'w3' }]];
    const r = simulate(lv, miniPlan(items));
    expect(r.states[16]!.locked).toBe(true);
    const post = r.outcome.failures.filter((f) => f.reason === 'POST_EXIT_CUE');
    expect(post.length).toBeGreaterThan(0);
    expect(post.every((f) => f.beat > 16 && f.roleId === 'wing')).toBe(true);
    expect(r.outcome.postExitCueFailures).toEqual([...new Set(post.map((f) => f.beat))]);
    expect(r.outcome.success).toBe(false);
    expect(post[0]!.message).toContain('날개');
  });
});
