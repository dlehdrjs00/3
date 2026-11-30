import { describe, expect, it } from 'vitest';
import {
  actionsForBeat,
  emptyPlan,
  getAction,
  judgeScene,
  maskHash,
  parsePlan,
  sceneOfState,
  serializePlan,
  setAction,
  simulate,
  stateHash,
  stepBeat,
  truncatePlan,
  cloneState,
  type Plan,
} from '../src/core/index';
import { makeMiniLevel, miniPlan } from './fixtures/miniLevel';

const lv = makeMiniLevel();
const plan = miniPlan();

describe('결정성 (R-1.3, R-1.4, D5)', () => {
  it('같은 계획 두 번 → 모든 박의 stateHash·보고서 동일', () => {
    const a = simulate(lv, plan);
    const b = simulate(lv, plan);
    expect(a.states.map(stateHash)).toEqual(b.states.map(stateHash));
    expect(JSON.stringify(a.reports)).toBe(JSON.stringify(b.reports));
    expect(a.outcome).toEqual(b.outcome);
  });

  it('states[k] 에서 다시 stepBeat → 같은 다음 상태·보고서 (되감기 = states[n-1] 로 복귀)', () => {
    const full = simulate(lv, plan);
    for (const k of [0, 3, 7, 8, 15, 35, 39]) {
      const { state, report } = stepBeat(lv, full.states[k]!, actionsForBeat(plan, k + 1));
      expect(stateHash(state)).toBe(stateHash(full.states[k + 1]!));
      expect(JSON.stringify(report)).toBe(JSON.stringify(full.reports[k]));
    }
  });

  it('8박 직후 되감고 같은 입력을 반복해 끝까지 → 처음부터 돌린 것과 동일, 최종 마스크 동일', () => {
    const full = simulate(lv, plan);
    // 한 박씩 진행하다 8박에서 7박으로 되감고 다시 진행
    let states = [full.states[0]!];
    for (let n = 1; n <= 8; n++) states.push(stepBeat(lv, states[n - 1]!, actionsForBeat(plan, n)).state);
    states = states.slice(0, 8); // 되감기: states[7] 이 현재
    for (let n = 8; n <= lv.totalBeats; n++) states.push(stepBeat(lv, states[n - 1]!, actionsForBeat(plan, n)).state);
    expect(states.map(stateHash)).toEqual(full.states.map(stateHash));
    const m1 = judgeScene(lv, sceneOfState(lv, states[lv.totalBeats]!)).masks;
    const m2 = judgeScene(lv, sceneOfState(lv, full.states[lv.totalBeats]!)).masks;
    expect(maskHash(m1.S)).toBe(maskHash(m2.S));
    expect(maskHash(m1.T)).toBe(maskHash(m2.T));
  });

  it('stepBeat 는 prev 를 바꾸지 않는다 (순수 함수)', () => {
    const r = simulate(lv, plan, { untilBeat: 7 });
    const before = stateHash(r.states[7]!);
    stepBeat(lv, r.states[7]!, actionsForBeat(plan, 8));
    expect(stateHash(r.states[7]!)).toBe(before);
    const c = cloneState(r.states[7]!);
    expect(stateHash(c)).toBe(before);
    c.actors.a!.cell!.r = 0;
    expect(stateHash(r.states[7]!)).toBe(before);
  });

  it('판정 on/off 는 구조 상태(배우·장치·신호·바퀴·작업대)를 바꾸지 않는다', () => {
    const a = simulate(lv, plan);
    const b = simulate(lv, plan, { judge: false });
    for (let n = 0; n <= lv.totalBeats; n++) {
      const pick = (s: (typeof a.states)[number]) =>
        JSON.stringify([s.actors, s.actuators, s.signals, s.wheels, s.workbench, s.rolePieces, s.locked, s.lastExitBeat]);
      expect(pick(b.states[n]!)).toBe(pick(a.states[n]!));
    }
  });

  it('stateHash 는 키 순서와 무관, 내용이 다르면 다름', () => {
    const s = simulate(lv, plan, { untilBeat: 3 }).states[3]!;
    const reverseKeys = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(reverseKeys);
      if (v && typeof v === 'object') {
        return Object.fromEntries(Object.entries(v as Record<string, unknown>).reverse().map(([k, x]) => [k, reverseKeys(x)]));
      }
      return v;
    };
    const shuffled = reverseKeys(s) as typeof s;
    expect(Object.keys(shuffled)[0]).not.toBe(Object.keys(s)[0]);
    expect(stateHash(shuffled)).toBe(stateHash(s));
    const t = cloneState(s);
    t.suspicion += 1;
    expect(stateHash(t)).not.toBe(stateHash(s));
    expect(stateHash(s)).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('계획 직렬화·편집 (plan.ts)', () => {
  it('직렬화 왕복이 같고, 왕복 계획의 시뮬레이션도 같다', () => {
    const text = serializePlan(plan);
    const back = parsePlan(text);
    expect(serializePlan(back)).toBe(text);
    expect(stateHash(simulate(lv, back).states[40]!)).toBe(stateHash(simulate(lv, plan).states[40]!));
  });

  it('정렬(beat → actor) 과 키 정렬로 안정적: 입력 순서가 달라도 같은 문자열', () => {
    const shuffled: Plan = { levelId: plan.levelId, entries: [...plan.entries].reverse() };
    expect(serializePlan(shuffled)).toBe(serializePlan(plan));
    const p = parsePlan(serializePlan(plan));
    for (let k = 1; k < p.entries.length; k++) {
      const x = p.entries[k - 1]!;
      const y = p.entries[k]!;
      expect(x.beat < y.beat || (x.beat === y.beat && x.actor < y.actor)).toBe(true);
    }
  });

  it('setAction 불변 갱신·덮어쓰기·삭제, getAction, truncatePlan', () => {
    const p0 = emptyPlan('mini');
    const p1 = setAction(p0, 3, 'a', { type: 'perform' });
    expect(p0.entries).toEqual([]);
    expect(getAction(p1, 3, 'a')).toEqual({ type: 'perform' });
    const p2 = setAction(p1, 3, 'a', { type: 'wait' });
    expect(p2.entries).toHaveLength(1);
    expect(getAction(p2, 3, 'a')).toEqual({ type: 'wait' });
    const p3 = setAction(setAction(p2, 9, 'b', { type: 'wait' }), 3, 'a', null);
    expect(p3.entries.map((e) => [e.beat, e.actor])).toEqual([[9, 'b']]);
    expect(truncatePlan(plan, 8).entries.every((e) => e.beat <= 8)).toBe(true);
    expect(truncatePlan(plan, 8).entries.length).toBeLessThan(plan.entries.length);
  });

  it('같은 (beat, actor) 가 여럿이면 마지막 것이 유효', () => {
    const dup: Plan = {
      levelId: 'mini',
      entries: [
        { beat: 2, actor: 'a', action: { type: 'perform' } },
        { beat: 2, actor: 'a', action: { type: 'wait' } },
      ],
    };
    expect(actionsForBeat(dup, 2)).toEqual({ a: { type: 'wait' } });
    expect(getAction(dup, 2, 'a')).toEqual({ type: 'wait' });
    expect(parsePlan(serializePlan(dup)).entries).toHaveLength(1);
  });

  it('잘못된 JSON 은 거부', () => {
    expect(() => parsePlan('{}')).toThrow();
    expect(() => parsePlan('{"levelId":"x","entries":[{"beat":"1","actor":"a","action":{"type":"wait"}}]}')).toThrow();
    expect(() => parsePlan('nope')).toThrow();
  });
});
