/**
 * 인수 테스트 D1 (SPEC "인수 테스트" 표)
 *   실행: 기준 입력열을 처음부터 110박까지 실행
 *   합격: 세 명 탑승, 장치만으로 인사 정확히 한 번. 20/35/45박 마감과 각각 한 박 초과도 별도 검사
 * 기준 입력열 = 해법 main-A(RULES R-11 기준 진행표). 판정 시뮬레이션(judge=true)으로 0→110박.
 */
import { describe, expect, it } from 'vitest';
import { checkLevel, clockLabel, simulate, type Action, type CellRef, type LevelData, type SimResult } from '../src/core/index';
import { SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, VARIANTS, editItems, planOf, type Item } from '../src/levels/solutions';
import { CELLS } from '../src/levels/stage';

const level = getLevel('main');
const walk = (c: CellRef): Action => ({ type: 'move', path: [{ r: c.r, c: c.c }], gait: 'walk' });
const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
const run = (items: Item[]): SimResult => simulate(level, planOf('main', items));

const A = run(MAIN_A_ITEMS);
const ACTORS = ['maknae', 'dul', 'mat'] as const;

describe('D1 기준 입력열을 처음부터 110박까지 실행 — 세 명 탑승, 장치만으로 인사 정확히 한 번', () => {
  it('D1 0박 초기 자세부터 110박까지 판정 시뮬레이션이 끝까지 돈다 (states 111개, 보고서 110개)', () => {
    expect(level.totalBeats).toBe(110);
    expect(A.states.length).toBe(111);
    expect(A.reports.length).toBe(110);
    expect(A.states[0]!.beat).toBe(0);
    expect(A.states[110]!.beat).toBe(110);
    // 판정 시뮬레이션: 박마다 서브포즈 4개를 판정했다
    expect(A.reports.every((r) => r.subposes.length === 4)).toBe(true);
  });

  it('D1 세 명 탑승 — 막내 11박, 둘째 27박, 맏이 43박에 트랩 통과, 모두 boarded', () => {
    for (const id of ACTORS) expect(A.outcome.boarded[id]).toBe(true);
    expect(A.outcome.exitBeats).toEqual({ maknae: 11, dul: 27, mat: 43 });
    // 각자 마감 박 이하
    for (const a of level.actors) expect(A.outcome.exitBeats[a.id]!).toBeLessThanOrEqual(a.deadlineBeat!);
  });

  it('D1 의심 100 미만 — 최종·최고 의심 모두 한도 아래, 실패 기록 0, 성공', () => {
    expect(A.outcome.suspicionFinal).toBeLessThan(level.suspicionLimit);
    expect(A.outcome.suspicionPeak).toBeLessThan(level.suspicionLimit);
    expect(A.outcome.suspicionFinal).toBeLessThan(20); // 관측 8: 실수 몇 번 수준
    expect(A.outcome.failures).toEqual([]);
    expect(A.outcome.success).toBe(true);
  });

  it('D1 인사 정확히 1회 — 103~110박 창 안에서 시작·완주, 이른 인사 0', () => {
    const bw = level.bow!;
    expect(bw.windowStart).toBe(103);
    expect(bw.windowEnd).toBe(110);
    expect(A.outcome.bowCount).toBe(1);
    expect(A.outcome.earlyBows).toBe(0);
    const done = A.states[110]!.bowTrack.completed;
    expect(done.length).toBe(1);
    expect(done[0]!.startBeat).toBeGreaterThanOrEqual(103);
    expect(done[0]!.endBeat).toBeLessThanOrEqual(110);
    expect(done[0]!.endBeat).toBeGreaterThan(done[0]!.startBeat);
    // 중립→숙임→중립: 창 안 분류열에 B 가 나타나고, 그 앞뒤가 N
    const cls = A.reports
      .slice(102, 110)
      .flatMap((r) => r.subposes.map((s) => s.bowClass))
      .filter((c) => c !== 'X');
    const firstB = cls.indexOf('B');
    const lastB = cls.lastIndexOf('B');
    expect(firstB).toBeGreaterThan(0);
    expect(cls[firstB - 1]).toBe('N');
    expect(cls[lastB + 1]).toBe('N');
    expect(cls.slice(firstB, lastB + 1).every((c) => c === 'B')).toBe(true);
    // 103박 이전에는 숙임(B) 분류가 한 번도 없다
    const beforeB = A.reports.slice(0, 102).some((r) => r.subposes.some((s) => s.bowClass === 'B'));
    expect(beforeB).toBe(false);
  });

  it('D1 장치만으로 — 마지막 퇴장(43박) 뒤 배우·역할 소품이 무대에 없고 입력 0, 인사는 맏이가 건 래치가 발화', () => {
    const last = A.outcome.lastExitBeat!;
    expect(last).toBe(43);
    expect(last).toBeLessThan(level.bow!.windowStart);
    let onStage = 0;
    let rolePieces = 0;
    for (let n = last; n <= 110; n++) {
      const s = A.states[n]!;
      expect(s.locked).toBe(true);
      onStage += Object.values(s.actors).filter((a) => a.cell !== null).length;
      rolePieces += Object.values(s.rolePieces).filter((r) => r.present).length;
    }
    expect(onStage).toBe(0); // 배우 몸 없음
    expect(rolePieces).toBe(0); // 손으로 쥔 역할 소품도 없음 (세 교대 모두 성공)
    let inputs = 0; // 계획 입력(대기 아닌 행동)
    let autos = 0; // 자동 수동 연기(손으로 한 연기)
    let hands = 0; // 교대 시도
    for (let n = last + 1; n <= 110; n++) {
      const r = A.reports[n - 1]!;
      inputs += r.actions.filter((a) => a.action.type !== 'wait').length;
      autos += r.actions.filter((a) => a.auto).length;
      hands += r.handovers.length;
    }
    expect(inputs).toBe(0);
    expect(autos).toBe(0);
    expect(hands).toBe(0);
    // 인사 래치: 9박에 맏이가 커튼콜 큐→머리 경첩에 연결, 105박에 발화해 소진
    const latch = A.states[110]!.signals.bowLatch!;
    expect(latch.sourceId).toBe('curtainCue');
    expect(latch.actuatorId).toBe('headHinge');
    expect(latch.spent).toBe(true);
    expect(A.states[104]!.signals.bowLatch!.spent).toBe(false);
    expect(A.reports[104]!.events.some((e) => e.includes('인사 래치 발화'))).toBe(true);
    // 마지막 퇴장 뒤 필수 부위 큐 모두 충족 (POST_EXIT_CUE 0)
    const post = A.reports.slice(last).flatMap((r) => r.cueChecks);
    expect(post.length).toBeGreaterThan(60); // 관측 83
    expect(post.every((c) => c.ok)).toBe(true);
    expect(Math.min(...post.flatMap((c) => c.ious))).toBeGreaterThanOrEqual(0.8); // 관측 최저 0.918
    expect(A.outcome.postExitCueFailures).toEqual([]);
  });

  it('D1 SPEC 시각 — 11박 20:55:03, 43박 20:56:39, 50박 20:57:00, 110박 21:00:00 (시작 20:54:30, 박 3초)', () => {
    expect(clockLabel(level, 0)).toBe('20:54:30');
    const want: Array<[number, string]> = [
      [11, '20:55:03'],
      [43, '20:56:39'],
      [50, '20:57:00'],
      [110, '21:00:00'],
    ];
    for (const [n, t] of want) {
      expect(clockLabel(level, n)).toBe(t);
      expect(A.reports[n - 1]!.clockSec).toBe(level.clock.startSec + n * 3);
    }
    expect(level.busBeat).toBe(50);
    // 퇴장 이벤트 문구에 같은 시각이 찍힌다
    expect(A.reports[10]!.events.some((e) => e.includes('막내') && e.includes('20:55:03') && e.includes('탑승'))).toBe(true);
    expect(A.reports[42]!.events.some((e) => e.includes('맏이') && e.includes('20:56:39') && e.includes('탑승'))).toBe(true);
  });

  it('D1 마감 박 = (막차 50박×3초 − 출구 뒤 소요)/3초 — 막내 90초→20, 둘째 45초→35, 맏이 15초→45 (SPEC 표)', () => {
    const want = { maknae: [90, 20, '20:55:30'], dul: [45, 35, '20:56:15'], mat: [15, 45, '20:56:45'] } as const;
    for (const a of level.actors) {
      const [sec, beat, clock] = want[a.id as keyof typeof want];
      expect(a.afterExit!.seconds).toBe(sec);
      expect(a.deadlineBeat).toBe(beat);
      expect((level.busBeat! * level.clock.beatSec - a.afterExit!.seconds) / level.clock.beatSec).toBe(beat);
      expect(clockLabel(level, beat)).toBe(clock);
    }
  });
});

/** 한 배우만 퇴장 박을 바꾼 계획: (exitBeat−1)박에 통로로 걷고 exitBeat 박에 트랩으로 */
function exitAt(actor: string, oldWalkBeat: number, exitBeat: number): Item[] {
  return editItems(
    MAIN_A_ITEMS,
    [
      [oldWalkBeat, actor],
      [oldWalkBeat + 1, actor],
    ],
    [
      [exitBeat - 1, actor, walk(CELLS.pass)],
      [exitBeat, actor, walkOut],
    ],
  );
}

const DEADLINE_CASES = [
  { actor: 'maknae', name: '막내', oldWalk: 10, deadline: 20, late: VARIANTS.lateMaknae },
  { actor: 'dul', name: '둘째', oldWalk: 26, deadline: 35, late: VARIANTS.lateDul },
  { actor: 'mat', name: '맏이', oldWalk: 42, deadline: 45, late: VARIANTS.lateMat },
] as const;

describe('D1 마감 박 정각 퇴장은 탑승, 한 박 초과는 막차를 놓침 — 배우별 별도 검사', () => {
  for (const c of DEADLINE_CASES) {
    it(`D1 ${c.name} ${c.deadline}박 정각 출구 도달 → 탑승(출구 도달이 마감과 같으면 탑승), 나머지는 기준대로`, () => {
      const r = run(exitAt(c.actor, c.oldWalk, c.deadline));
      expect(r.outcome.exitBeats[c.actor]).toBe(c.deadline);
      expect(r.outcome.boarded[c.actor]).toBe(true);
      expect(r.reports[c.deadline - 1]!.exits).toEqual([{ actorId: c.actor, exitId: 'trap', boarded: true }]);
      expect(r.outcome.failures.filter((f) => f.reason === 'MISSED_BUS')).toEqual([]);
      for (const id of ACTORS) expect(r.outcome.boarded[id]).toBe(true);
      expect(r.outcome.success).toBe(true);
    });

    it(`D1 ${c.name} 한 박 초과(${c.deadline + 1}박) → MISSED_BUS(${c.deadline}박 기록), 장치가 완벽해도 그 배우만 놓침`, () => {
      const r = run(c.late);
      expect(r.outcome.exitBeats[c.actor]).toBe(c.deadline + 1);
      expect(r.outcome.boarded[c.actor]).toBe(false);
      const missed = r.outcome.failures.filter((f) => f.reason === 'MISSED_BUS');
      expect(missed.length).toBe(1);
      expect(missed[0]!.actorId).toBe(c.actor);
      expect(missed[0]!.beat).toBe(c.deadline);
      expect(missed[0]!.message).toContain(c.name);
      // 다른 실패 사유 없음 — 장치·엄폐는 그대로 완벽
      expect(new Set(r.outcome.failures.map((f) => f.reason))).toEqual(new Set(['MISSED_BUS']));
      for (const id of ACTORS) if (id !== c.actor) expect(r.outcome.boarded[id]).toBe(true);
      expect(r.outcome.suspicionFinal).toBeLessThan(level.suspicionLimit);
      expect(r.outcome.success).toBe(false);
    });
  }

  it('D1 세 배우 모두 마감 박(20/35/45) 정각에 통과해도 전원 탑승 — 성공 (main-deadline-exact)', () => {
    const r = run(VARIANTS.deadlineExact);
    expect(r.outcome.exitBeats).toEqual({ maknae: 20, dul: 35, mat: 45 });
    for (const id of ACTORS) expect(r.outcome.boarded[id]).toBe(true);
    expect(r.outcome.success).toBe(true);
  });
});

describe('D1 마감 공식은 레벨 점검기가 지킨다 (R-12.13) · 막차 없는 리허설의 마감 문구', () => {
  /** 레벨 데이터 깊은 복사 후 배우 하나의 마감 박만 바꾼다 */
  const withDeadline = (lv: LevelData, actorId: string, beat: number): LevelData => {
    const copy = JSON.parse(JSON.stringify(lv)) as LevelData;
    copy.actors.find((a) => a.id === actorId)!.deadlineBeat = beat;
    return copy;
  };

  it('D1 checkLevel: 종합 무대 마감 20/35/45 는 공식 ⌊(50×3 − 소요)/3⌋ 과 같아 문제 0, 한 박이라도 다르면 그 배우를 지목해 거부', () => {
    expect(checkLevel(level)).toEqual([]);
    for (const [id, good] of [
      ['maknae', 20],
      ['dul', 35],
      ['mat', 45],
    ] as const) {
      for (const bad of [good - 1, good + 1]) {
        const issues = checkLevel(withDeadline(level, id, bad));
        expect(issues.length, `${id} ${bad}`).toBeGreaterThan(0);
        expect(issues.join(' '), `${id} ${bad}`).toContain(id);
        expect(issues.join(' '), `${id} ${bad}`).toContain(String(good)); // 공식이 낸 기대값을 함께 알려 준다
      }
    }
  });

  it('D1 막차가 없는 리허설(busBeat null)은 공식 검사 대상이 아니고, 놓치면 "퇴장 마감 놓침"(막차 문구 아님)', () => {
    for (const id of ['rehearsal1', 'rehearsal2']) {
      const lv = getLevel(id);
      expect(lv.busBeat).toBeNull();
      expect(checkLevel(lv)).toEqual([]);
    }
    const sol = SOLUTIONS.find((s) => s.id === 'reh1-small-clamp')!;
    const r = simulate(getLevel('rehearsal1'), sol.plan);
    const missed = r.outcome.failures.filter((f) => f.reason === 'MISSED_BUS');
    expect(missed.length).toBe(1);
    expect(missed[0]!.beat).toBe(16);
    expect(missed[0]!.message).toContain('퇴장 마감 놓침');
    expect(missed[0]!.message).not.toContain('막차');
    // 종합 무대(막차 있음)는 '막차를 놓침'
    const late = run(VARIANTS.lateMaknae).outcome.failures.find((f) => f.reason === 'MISSED_BUS')!;
    expect(late.message).toContain('막차를 놓침');
  });
});
