import { describe, expect, it } from 'vitest';
import {
  BEAT_SEC,
  MAIN_START_SEC,
  checkLevel,
  clockLabel,
  clockSec,
  describeAction,
  formatClock,
  initialState,
  josa,
  legalActions,
  planIssues,
  rejectMessage,
  simulate,
  validateAction,
  type Action,
  type RejectReason,
} from '../src/core/index';
import { makeMiniLevel, miniPlan } from './fixtures/miniLevel';

describe('시계 (R-1.1)', () => {
  const lv = makeMiniLevel();
  it('n박 끝 시각 = 시작 + n×3초', () => {
    expect(MAIN_START_SEC).toBe(75270);
    expect(BEAT_SEC).toBe(3);
    expect(clockLabel(lv, 0)).toBe('20:54:30');
    expect(clockLabel(lv, 11)).toBe('20:55:03');
    expect(clockLabel(lv, 20)).toBe('20:55:30');
    expect(clockLabel(lv, 35)).toBe('20:56:15');
    expect(clockLabel(lv, 43)).toBe('20:56:39');
    expect(clockLabel(lv, 45)).toBe('20:56:45');
    expect(clockLabel(lv, 50)).toBe('20:57:00');
    expect(clockLabel(lv, 110)).toBe('21:00:00');
    expect(clockSec(lv, 50) - clockSec(lv, 0)).toBe(150);
    expect(formatClock(86400 + 61)).toBe('00:01:01');
  });
});

describe('레벨 정합성 검사', () => {
  it('테스트 소무대는 정상', () => {
    expect(checkLevel(makeMiniLevel())).toEqual([]);
  });
  it('문제를 한국어로 나열', () => {
    const lv = makeMiniLevel();
    lv.rails[1]!.z = 30; // 증가 순서 위반
    lv.actors[0]!.workbench.push('nope');
    lv.roles[0]!.required.residues = [5];
    lv.wheels[0]!.phase = 9;
    lv.actors[1]!.start = { r: 1, c: 5 }; // 가와 같은 시작 칸
    const issues = checkLevel(lv);
    expect(issues.length).toBeGreaterThanOrEqual(5);
    expect(issues.some((m) => m.includes('증가'))).toBe(true);
    expect(issues.some((m) => m.includes('nope'))).toBe(true);
    expect(issues.some((m) => m.includes('residue'))).toBe(true);
    expect(issues.some((m) => m.includes('phase'))).toBe(true);
    expect(issues.some((m) => m.includes('같은 시작 칸'))).toBe(true);
  });
});

describe('한국어 메시지', () => {
  const lv = makeMiniLevel();
  it('describeAction: 자연스러운 한 줄', () => {
    expect(describeAction(lv, { type: 'install', tool: 'clamp', cell: { r: 1, c: 2 } })).toBe('집게를 2레일·3열에 설치');
    expect(describeAction(lv, { type: 'attach', tool: 'nail', source: 'w1', actuator: 'clamp' })).toBe('못을 턱 바퀴에 고정하고 집게에 연결');
    expect(describeAction(lv, { type: 'tune', wheel: 'w1', period: 4, phase: 0 })).toBe('턱 바퀴를 주기 4·위상 0으로 조정');
    expect(describeAction(lv, { type: 'tune', wheel: 'w1', period: 4, phase: 2 })).toBe('턱 바퀴를 주기 4·위상 2로 조정');
    expect(describeAction(lv, { type: 'start', wheel: 'w1' })).toBe('턱 바퀴 가동');
    expect(describeAction(lv, { type: 'stop', wheel: 'w1' })).toBe('턱 바퀴 정지');
    expect(describeAction(lv, { type: 'shift', actuator: 'clamp', cell: { r: 0, c: 5 } })).toBe('집게를 1레일·6열로 옮기기');
    expect(describeAction(lv, { type: 'move', path: [{ r: 2, c: 2 }], gait: 'walk' })).toBe('걸어서 3레일·3열로 이동');
    expect(describeAction(lv, { type: 'move', path: [{ r: 2, c: 2 }, { exit: 'exit' }], gait: 'run' })).toBe(
      '달려서 3레일·3열 → 출구로 퇴장',
    );
    expect(describeAction(lv, { type: 'wait' })).toBe('대기');
    expect(describeAction(lv, { type: 'perform' })).toBe('수동 연기');
    expect(describeAction(lv, { type: 'handover' })).toContain('교대');
  });

  it('조사', () => {
    expect(josa('집게', '을/를')).toBe('집게를');
    expect(josa('못', '을/를')).toBe('못을');
    expect(josa('3열', '(으)로')).toBe('3열로');
    expect(josa('출구', '(으)로')).toBe('출구로');
    expect(josa('위상 0', '(으)로')).toBe('위상 0으로');
    expect(josa('막내', '이/가')).toBe('막내가');
    expect(josa('맏이', '은/는')).toBe('맏이는');
    expect(josa('ABC', '을/를')).toBe('ABC을(를)');
  });

  it('rejectMessage: 모든 사유에 한국어 문구', () => {
    const reasons: RejectReason[] = [
      'LOCKED', 'EXITED', 'REQUIRED_BEAT_CONFLICT', 'NOT_AT_POST', 'NOT_BOUND', 'NOT_REQUIRED_BEAT', 'OUT_OF_REACH',
      'NOT_ADJACENT', 'BLOCKED', 'CELL_OCCUPIED', 'OUT_OF_GRID', 'NO_TOOL', 'WRONG_TOOL_TYPE', 'CELL_HAS_DEVICE',
      'NO_SUCH_SOURCE', 'NO_SUCH_ACTUATOR', 'ACTUATOR_ALREADY_LINKED', 'CAM_PERIOD_MISMATCH', 'CUE_NEEDS_LATCH',
      'BAD_PERIOD', 'BAD_PHASE', 'FIXED_DEVICE', 'BAD_SHIFT', 'BAD_PATH', 'STILL_BOUND', 'UNKNOWN_ACTOR', 'BAD_ACTION',
    ];
    for (const r of reasons) expect(rejectMessage(r)).toMatch(/[가-힣]/);
    expect(rejectMessage('REQUIRED_BEAT_CONFLICT')).toBe('필수 박 — 작업과 연기를 동시에 예약할 수 없음');
  });
});

describe('legalActions (UI 메뉴)', () => {
  const lv = makeMiniLevel();
  const s0 = initialState(lv);

  it('돌려준 행동은 모두 validateAction 통과', () => {
    for (const actor of ['a', 'b', 'c']) {
      for (const beat of [1, 2, 4]) {
        const acts = legalActions(lv, s0, actor, beat);
        expect(acts.length).toBeGreaterThan(0);
        for (const a of acts) expect(validateAction(lv, s0, actor, a, beat).ok).toBe(true);
      }
    }
  });

  it('빈 박: 설치(손 닿는 빈 칸)·이동·바퀴 조정이 들어 있다', () => {
    const acts = legalActions(lv, s0, 'a', 1);
    const has = (p: (a: Action) => boolean) => acts.some(p);
    expect(has((a) => a.type === 'install' && a.tool === 'clamp' && a.cell.r === 0 && a.cell.c === 5)).toBe(true);
    expect(has((a) => a.type === 'install' && a.cell.c === 3)).toBe(false); // 손이 닿지 않음
    expect(has((a) => a.type === 'tune' && a.wheel === 'w1' && a.period === 2 && a.phase === 1)).toBe(true);
    expect(has((a) => a.type === 'start' && a.wheel === 'w1')).toBe(true);
    expect(has((a) => a.type === 'stop')).toBe(false);
    expect(has((a) => a.type === 'move' && a.gait === 'walk')).toBe(true);
    // 아직 설치한 작동기가 없으므로 연결 대상은 사전 배치된 머리 경첩뿐
    const att = acts.filter((a) => a.type === 'attach');
    expect(att.length).toBeGreaterThan(0);
    expect(att.every((a) => a.type === 'attach' && a.actuator === 'hinge')).toBe(true);
    // 달리기: 도착점당 하나
    const runs = acts.filter((a) => a.type === 'move' && a.gait === 'run');
    const dests = runs.map((a) => (a.type === 'move' ? JSON.stringify(a.path[a.path.length - 1]) : ''));
    expect(new Set(dests).size).toBe(dests.length);
    expect(runs.length).toBeGreaterThan(0);
  });

  it('필수 박: 대기·연기·교대만', () => {
    const types = new Set(legalActions(lv, s0, 'a', 4).map((a) => a.type));
    expect([...types].sort()).toEqual(['handover', 'perform', 'wait']);
  });

  it('출구 옆 칸에서는 퇴장이 메뉴에 있다(교대를 마친 배우)', () => {
    const s = structuredClone(s0);
    s.actors.a!.boundRole = null;
    s.actors.a!.cell = { r: 2, c: 3 };
    const acts = legalActions(lv, s, 'a', 2);
    expect(acts.some((a) => a.type === 'move' && a.gait === 'run' && 'exit' in a.path[a.path.length - 1]!)).toBe(true);
    s.actors.a!.cell = { r: 2, c: 2 };
    const acts2 = legalActions(lv, s, 'a', 2);
    expect(acts2.some((a) => a.type === 'move' && a.gait === 'walk' && 'exit' in a.path[0]!)).toBe(true);
  });
});

describe('planIssues', () => {
  const lv = makeMiniLevel();
  it('기준 해법은 문제 없음, 연쇄 거부도 표시', () => {
    expect(planIssues(lv, miniPlan())).toEqual([]);
    const bad = miniPlan([
      [1, 'a', { type: 'attach', tool: 'nail', source: 'w1', actuator: 'clamp' }], // 설치 전
      [2, 'a', { type: 'move', path: [{ r: 1, c: 3 }], gait: 'walk' }], // 인접 아님
    ]);
    const issues = planIssues(lv, bad);
    expect(issues.map((i) => [i.beat, i.actorId, i.reason])).toEqual([
      [1, 'a', 'NO_SUCH_ACTUATOR'],
      [2, 'a', 'NOT_ADJACENT'],
    ]);
    expect(issues.every((i) => /[가-힣]/.test(i.message))).toBe(true);
  });

  it('BeatReport 형태: judge=true 는 서브포즈 4개, 시각 포함', () => {
    const r = simulate(lv, miniPlan(), { untilBeat: 3 });
    expect(r.reports).toHaveLength(3);
    expect(r.reports[0]!.subposes).toHaveLength(4);
    expect(r.reports[0]!.subposes.map((s) => s.q)).toEqual([0, 1, 2, 3]);
    expect(r.reports[2]!.clockSec).toBe(clockSec(lv, 3));
    expect(r.states).toHaveLength(4);
    expect(r.levelId).toBe('mini');
  });
});

describe('형식이 깨진 행동(저장 데이터 손상 등)에도 예외 없이 거부', () => {
  const lv = makeMiniLevel();
  const s0 = initialState(lv);
  const broken = [
    { type: 'install', tool: 'clamp' },
    { type: 'move', gait: 'walk' },
    { type: 'move', path: [null], gait: 'walk' },
    { type: 'attach' },
    { type: 'tune', wheel: 'w1' },
    { type: 'shift', actuator: 'hinge' },
    { type: 'fly' },
  ] as unknown as Action[];
  it('validateAction·simulate·describeAction 이 던지지 않는다', () => {
    for (const a of broken) {
      const r = validateAction(lv, s0, 'a', a, 1);
      expect(r.ok).toBe(false);
      expect(typeof describeAction(lv, a)).toBe('string');
    }
    const plan = { levelId: 'mini', entries: broken.map((action, k) => ({ beat: k + 1, actor: 'a', action })) };
    const res = simulate(lv, plan);
    expect(res.reports).toHaveLength(lv.totalBeats);
    const issues = planIssues(lv, { ...plan, entries: [...plan.entries, { beat: 99, actor: 'zz', action: { type: 'wait' } }] });
    expect(issues.filter((i) => i.actorId === 'a').length).toBe(broken.length);
    expect(issues.some((i) => i.reason === 'UNKNOWN_ACTOR')).toBe(true);
  });
});
