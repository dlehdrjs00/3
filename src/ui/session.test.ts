/**
 * UI 세션(화면과 무관한 진행 로직) 단위 테스트.
 * 한 박 진행·되감기·재생이 같은 stepBeat 캐시를 쓰는지, 계획 변경 시 캐시 무효화·자동 되감기가 맞는지 본다.
 */
import { describe, expect, it } from 'vitest';
import { simulate, stateHash } from '../core';
import { makeMiniLevel, miniPlan } from '../../tests/fixtures/miniLevel';
import { byCategory, emptyPick, moveCandidates, visibleCandidates } from './candidates';
import { actionTargets, actorStatus, shortActionLabel } from './labels';
import { Session } from './session';

function mini() {
  const level = makeMiniLevel();
  return { level, plan: miniPlan() };
}

describe('Session — 같은 시뮬레이션(R-1.3)', () => {
  it('한 박씩 진행한 상태 = simulate 상태, 되감고 다시 진행해도 같다', () => {
    const { level, plan } = mini();
    const s = new Session(level, plan);
    for (let i = 0; i < 12; i++) s.step();
    const ref = simulate(level, plan, { untilBeat: 12 });
    expect(stateHash(s.state)).toBe(stateHash(ref.states[12]!));
    const h8 = stateHash(s.stateAt(8));
    for (let i = 0; i < 4; i++) s.rewind();
    expect(s.cursor).toBe(8);
    expect(stateHash(s.state)).toBe(h8);
    s.step();
    expect(stateHash(s.state)).toBe(stateHash(ref.states[9]!));
    expect(s.report(9)?.suspicionAfter).toBe(ref.reports[8]!.suspicionAfter);
  });

  it('지난 박 계획을 고치면 그 박 직전으로 되감고 이후 캐시를 버린다', () => {
    const { level, plan } = mini();
    const s = new Session(level, plan);
    for (let i = 0; i < 10; i++) s.step();
    expect(s.computedUntil).toBe(10);
    s.schedule(5, 'b', { type: 'wait' });
    expect(s.cursor).toBe(4);
    expect(s.computedUntil).toBe(4);
    // 미래 박 수정은 커서를 움직이지 않는다
    s.step();
    s.schedule(20, 'c', { type: 'wait' });
    expect(s.cursor).toBe(5);
  });

  it('필수 박 충돌(R-5.7)을 예약 전에 알려 준다', () => {
    const { level } = mini();
    const s = new Session(level, null);
    // 꼬리(나)는 홀수 박이 필수 박
    expect(s.requiredConflict('b', 3)).toEqual({ roleId: 'tail' });
    expect(s.requiredConflict('b', 2)).toBeNull();
    // 필수 박의 합법 행동에는 작업·이동이 없다
    const legal = s.legal('b', 3);
    const cats = byCategory(legal);
    expect(cats.move.length + cats.install.length + cats.adjust.length).toBe(0);
  });

  it('미리보기는 계획을 바꾸지 않고 다음 박 끝 상태를 준다', () => {
    const { level } = mini();
    const s = new Session(level, null);
    const legal = s.legal('a', 1);
    const install = legal.find((a) => a.type === 'install');
    expect(install).toBeTruthy();
    const pv = s.preview('a', install!, 1);
    expect(pv?.accepted).toBe(true);
    expect(Object.keys(pv!.state.actuators)).toContain('clamp');
    expect(s.plan.entries.length).toBe(0);
  });

  it('결과(computeOutcome)는 기준 해법에서 성공', () => {
    const { level, plan } = mini();
    const s = new Session(level, plan);
    s.ensure(level.totalBeats);
    s.goto(level.totalBeats);
    const o = s.outcome();
    expect(o.complete).toBe(true);
    expect(o.success).toBe(true);
    expect(o.bowCount).toBe(1);
  });
});

describe('후보 정리·라벨', () => {
  it('이동 후보는 도착 칸당 하나, 걷기 우선', () => {
    const { level } = mini();
    const s = new Session(level, null);
    const legal = s.legal('c', 4);
    const moves = moveCandidates(legal, 'walk');
    const keys = moves.map((m) => JSON.stringify(actionTargets(m)[0]));
    expect(new Set(keys).size).toBe(keys.length);
    expect(visibleCandidates(level, legal, emptyPick()).length).toBe(moves.length);
  });

  it('짧은 라벨과 상태 배지', () => {
    const { level } = mini();
    expect(shortActionLabel(level, { type: 'install', tool: 'clamp', cell: { r: 0, c: 4 } })).toEqual(['설치', '집게']);
    expect(shortActionLabel(level, { type: 'move', path: [{ exit: 'exit' }], gait: 'walk' })[0]).toBe('퇴장');
    const s = new Session(level, null);
    expect(actorStatus(level, s.state, 'a').key).toBe('role');
  });
});
