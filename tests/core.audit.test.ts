/**
 * 규칙 감사(F1~F9) 회귀 테스트 — 감사관 재현 시나리오를 고정한다.
 *  F1 역할 소품을 쥔 채 퇴장 금지(R-5.8·R-5.10)      F2 턱 지정 자세 [1,3] (벌린 채 얼린 장치)
 *  F4 실수 한 번은 실패가 아니다(R-7.5)              F5 legalActions: run 1걸음·(걸음, 도착점)별 대표
 *  F6 1걸음 달리기 엄폐(문서화한 기하 성질)            F7 결정적 삼각함수만(R-1.4)
 *  F9 날개 n≡2 q0 의 목표∩창 = 0 (문서화한 기하 성질)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  initialState,
  legalActions,
  maskCount,
  planIssues,
  rasterize,
  sceneAt,
  simulate,
  stepBeat,
  validateAction,
  type Action,
  type CellRef,
  type LevelData,
} from '../src/core/index';
import { SUSPICION_ERROR, SUSPICION_EXPOSURE } from '../src/core/constants';
import { LEVELS, SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, VARIANTS, editItems, planOf } from '../src/levels/solutions';
import { CELLS, ROLES } from '../src/levels/stage';
import { makeMiniLevel } from './fixtures/miniLevel';

const walk = (c: CellRef): Action => ({ type: 'move', path: [{ r: c.r, c: c.c }], gait: 'walk' });
const exitWalk = (id: string): Action => ({ type: 'move', path: [{ exit: id }], gait: 'walk' });
const sol = (id: string) => SOLUTIONS.find((s) => s.id === id)!;

describe('F1 역할 소품을 쥔 채로는 나갈 수 없다 (R-5.8 원자적 교대, R-5.10)', () => {
  const lv = makeMiniLevel();
  const s0 = initialState(lv);

  it('쥔 배우: 걷기·달리기 퇴장 모두 STILL_BOUND + 전용 문구, 놓은 배우는 통과', () => {
    const s = structuredClone(s0);
    s.actors.a!.cell = { r: 2, c: 2 }; // 출구 옆, 아직 턱을 쥠
    const r = validateAction(lv, s, 'a', exitWalk('exit'), 2);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('STILL_BOUND');
    expect(r.message).toContain('역할 소품을 쥔 채로는 나갈 수 없음');
    const s2 = structuredClone(s0);
    s2.actors.a!.cell = { r: 2, c: 3 };
    const run: Action = { type: 'move', path: [{ r: 2, c: 2 }, { exit: 'exit' }], gait: 'run' };
    expect(validateAction(lv, s2, 'a', run, 2).message).toContain('역할 소품을 쥔 채로는 나갈 수 없음');
    // 같은 칸 이동(빈 박)은 여전히 자유 (R-12.3)
    expect(validateAction(lv, s2, 'a', walk({ r: 2, c: 2 }), 2).ok).toBe(true);
    s.actors.a!.boundRole = null;
    expect(validateAction(lv, s, 'a', exitWalk('exit'), 2).ok).toBe(true);
  });

  it('stepBeat: 거부된 퇴장은 대기 — 배우는 무대에 남고 퇴장 기록 없음', () => {
    const s = structuredClone(s0);
    s.actors.a!.cell = { r: 2, c: 2 };
    const { state, report } = stepBeat(lv, s, { a: exitWalk('exit') }, { judge: false });
    expect(state.actors.a!.cell).toEqual({ r: 2, c: 2 });
    expect(state.actors.a!.exitedAtBeat).toBeNull();
    expect(report.exits).toEqual([]);
  });

  it('legalActions: 쥔 배우에게는 퇴장이 메뉴에 없다', () => {
    const s = structuredClone(s0);
    s.actors.a!.cell = { r: 2, c: 2 };
    const has = (acts: Action[]) => acts.some((a) => a.type === 'move' && 'exit' in a.path[a.path.length - 1]!);
    expect(has(legalActions(lv, s, 'a', 2))).toBe(false);
    s.actors.a!.boundRole = null;
    expect(has(legalActions(lv, s, 'a', 2))).toBe(true);
  });

  it('종합 무대: 8박 교대만 빼면(감사 E1d) 11박 트랩 거부 → 막차 놓침, 계획 점검에도 표시', () => {
    const lvm = getLevel('main');
    const plan = planOf('main', VARIANTS.noHandover);
    const r = simulate(lvm, plan);
    expect(r.outcome.success).toBe(false);
    expect(r.outcome.exitBeats.maknae).toBeNull();
    expect(r.outcome.failures.some((f) => f.reason === 'MISSED_BUS' && f.actorId === 'maknae')).toBe(true);
    const issue = planIssues(lvm, plan).find((i) => i.beat === 11 && i.actorId === 'maknae');
    expect(issue?.message).toContain('역할 소품을 쥔 채로는 나갈 수 없음');
  });

  it('감사 E1d2·E1e: 교대 전에 일찍 나가도(6·7박, 맏이 40·41박) 거부된다', () => {
    const lvm = getLevel('main');
    const early = editItems(
      MAIN_A_ITEMS,
      [
        [8, 'maknae'],
        [10, 'maknae'],
        [11, 'maknae'],
        [39, 'mat'],
        [42, 'mat'],
        [43, 'mat'],
      ],
      [
        [6, 'maknae', walk(CELLS.pass)],
        [7, 'maknae', exitWalk('trap')],
        [40, 'mat', walk(CELLS.pass)],
        [41, 'mat', exitWalk('trap')],
      ],
    );
    const r = simulate(lvm, planOf('main', early));
    expect(r.outcome.success).toBe(false);
    expect(r.reports[6]!.actions.find((a) => a.actorId === 'maknae')!.ok).toBe(false);
    expect(r.outcome.exitBeats.maknae).toBeNull();
    expect(r.outcome.exitBeats.mat).toBeNull();
  });

  it('기준 해법 A·B·리허설은 교대 뒤에만 나가므로 그대로 통과', () => {
    for (const id of ['main-A', 'main-B', 'reh1-A', 'reh2-A']) {
      const s = sol(id);
      expect(simulate(getLevel(s.levelId), s.plan).outcome.success, id).toBe(true);
    }
  });
});

describe('F2 턱 지정 자세는 활짝(q1)과 닫힘(q3) — 벌린 채 얼린 장치를 거른다', () => {
  const lv = getLevel('main');

  it('ROLES.jaw.designatedSubposes = [1, 3] (세 레벨 모두)', () => {
    expect(ROLES.jaw.designatedSubposes).toEqual([1, 3]);
    for (const l of LEVELS) {
      const jaw = l.roles.find((r) => r.id === 'jaw');
      if (jaw) expect(jaw.designatedSubposes, l.id).toEqual([1, 3]);
    }
  });

  it('감사 E2(집게를 p=1 로 얼림): 4·8·12박 턱 큐 실패(q3), 8박 교대 실패(장치 q3 < 0.80)', () => {
    const r = simulate(lv, planOf('main', VARIANTS.frozenJaw));
    const st = r.states[20]!;
    expect(st.actuators.clamp!.p).toBe(1);
    expect(st.wheels.jawWheel!.running).toBe(false);
    for (const n of [4, 8, 12]) {
      const cue = r.reports[n - 1]!.cueChecks.find((c) => c.roleId === 'jaw')!;
      expect(cue.ok, `${n}박`).toBe(false);
      expect(cue.ious[0]!, `${n}박 q1`).toBeGreaterThanOrEqual(0.8); // 활짝만 보면 맞는다
      expect(cue.ious[1]!, `${n}박 q3`).toBeLessThan(0.8);
    }
    const ho = r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!;
    expect(ho.ok).toBe(false);
    expect(ho.deviceIoU[0]!).toBeGreaterThanOrEqual(0.8);
    expect(ho.deviceIoU[1]!).toBeLessThan(0.8);
    expect(r.outcome.success).toBe(false);
  });

  it('해법 A: 8박 교대와 턱 큐가 q1·q3 모두 0.80 이상', () => {
    const r = simulate(lv, sol('main-A').plan);
    const ho = r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!;
    expect(ho.ok).toBe(true);
    expect(ho.deviceIoU.length).toBe(2);
    expect(Math.min(...ho.deviceIoU, ...ho.roleIoU)).toBeGreaterThanOrEqual(0.8);
    for (const n of [4, 8, 12, 44, 100]) {
      const cue = r.reports[n - 1]!.cueChecks.find((c) => c.roleId === 'jaw')!;
      expect(cue.ok, `${n}박`).toBe(true);
    }
  });
});

describe('F3 (제안 R-7.4b) 잠금 뒤 비필수 박에도 역할 부위는 걸쇠 자세를 지킨다', () => {
  const lv = getLevel('main');

  it('감사 E3(턱 2박마다 하품): 필수 박은 다 맞아도 잠금 뒤 46박부터 POST_EXIT_CUE', () => {
    const r = simulate(lv, planOf('main', VARIANTS.doubleYawn));
    expect(r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!.ok).toBe(true);
    expect(r.reports[9]!.errorAdded).toBe(0); // 잠금 전 빈 박은 아직 검사하지 않음
    expect(r.outcome.success).toBe(false);
    expect(r.outcome.postExitCueFailures[0]).toBe(46);
    const f = r.outcome.failures.find((x) => x.reason === 'POST_EXIT_CUE')!;
    expect(f.roleId).toBe('jaw');
    expect(f.message).toContain('빈 박');
  });

  it('해법 A·B 는 잠금 뒤 모든 박·역할의 걸쇠 유지 IoU ≥ 0.80, 인사 래치 미설치는 BOW 만(턱 창에 머리 인사가 섞이지 않음)', () => {
    for (const id of ['main-A', 'main-B']) {
      const r = simulate(lv, sol(id).plan);
      expect(r.outcome.success, id).toBe(true);
      const lock = r.outcome.lastExitBeat!;
      for (const rep of r.reports.filter((x) => x.beat > lock)) {
        expect(rep.cueChecks.length, `${id} ${rep.beat}박`).toBe(lv.roles.length);
        for (const c of rep.cueChecks) expect(c.ok, `${id} ${rep.beat}박 ${c.roleId}`).toBe(true);
      }
    }
    const nl = simulate(lv, sol('main-no-latch').plan);
    expect([...new Set(nl.outcome.failures.map((f) => f.reason))]).toEqual(['BOW']);
  });
});

describe('F4 실수 한 번(+4 또는 +10)으로는 실패하지 않는다 (R-7.5)', () => {
  it('모든 레벨의 의심 한도는 한 박 최대 가산(+10+4)보다 크다', () => {
    for (const l of LEVELS) expect(l.suspicionLimit, l.id).toBeGreaterThan(SUSPICION_EXPOSURE + SUSPICION_ERROR);
  });

  it('리허설 2: 서서 달리기 한 번은 돌출·의심 증가만(통과), 두 번 들키면 실패', () => {
    const lv = getLevel('rehearsal2');
    const run = simulate(lv, sol('reh2-run').plan);
    expect(run.outcome.success).toBe(true);
    expect(run.reports[5]!.exposureAdded).toBe(10);
    expect(run.reports[5]!.exposedActors).toEqual(['maknae']);
    expect(run.outcome.suspicionFinal).toBe(14);
    const rest = simulate(lv, sol('reh2-rest-walk').plan);
    expect(rest.outcome.success).toBe(true);
    expect(rest.reports[3]!.exposureAdded).toBe(10);
    const twice = simulate(lv, sol('reh2-twice').plan);
    expect(twice.outcome.success).toBe(false);
    const f = twice.outcome.failures.find((x) => x.reason === 'SUSPICION')!;
    expect(f.beat).toBe(5);
  });
});

describe('F5 legalActions: run 1걸음 포함, (걸음, 도착점)별 대표 하나', () => {
  const DIRS = [-1, 0, 1].flatMap((dr) => [-1, 0, 1].filter((dc) => dr || dc).map((dc) => [dr, dc] as const));
  const destKey = (a: Action): string =>
    a.type === 'move' ? `${a.gait}:${JSON.stringify(a.path[a.path.length - 1])}` : JSON.stringify(a);

  function allMoves(level: LevelData, here: CellRef): Action[] {
    const out: Action[] = [];
    const nb = (c: CellRef) => DIRS.map(([dr, dc]) => ({ r: c.r + dr, c: c.c + dc }));
    for (const m of nb(here)) {
      out.push({ type: 'move', path: [m], gait: 'walk' }, { type: 'move', path: [m], gait: 'run' });
      for (const d of nb(m)) out.push({ type: 'move', path: [m, d], gait: 'run' });
      for (const ex of level.exits) out.push({ type: 'move', path: [m, { exit: ex.id }], gait: 'run' });
    }
    for (const ex of level.exits) {
      out.push({ type: 'move', path: [{ exit: ex.id }], gait: 'walk' }, { type: 'move', path: [{ exit: ex.id }], gait: 'run' });
    }
    return out;
  }

  it('미니 무대 0박: 이웃 칸 1걸음 달리기가 있다', () => {
    const lv = makeMiniLevel();
    const acts = legalActions(lv, initialState(lv), 'a', 1);
    expect(acts.some((a) => a.type === 'move' && a.gait === 'run' && a.path.length === 1 && 'r' in a.path[0]!)).toBe(true);
  });

  it('A·B·리허설 해법 상태: validate 통과 이동의 (걸음, 도착점)은 모두 메뉴에 있고, 메뉴는 도착점당 하나·전부 유효', () => {
    for (const id of ['main-A', 'main-B', 'reh1-A', 'reh2-A']) {
      const s = sol(id);
      const lv = getLevel(s.levelId);
      const res = simulate(lv, s.plan, { judge: false });
      for (let n = 1; n <= Math.min(lv.totalBeats, 46); n++) {
        const st = res.states[n - 1]!;
        for (const a of lv.actors) {
          const here = st.actors[a.id]!.cell;
          if (!here) continue;
          const legal = legalActions(lv, st, a.id, n);
          for (const x of legal) expect(validateAction(lv, st, a.id, x, n).ok).toBe(true);
          const moveKeys = legal.filter((x) => x.type === 'move').map(destKey);
          expect(new Set(moveKeys).size, `${id} ${n}박 ${a.id}`).toBe(moveKeys.length);
          const have = new Set(moveKeys);
          for (const c of allMoves(lv, here)) {
            if (!validateAction(lv, st, a.id, c, n).ok) continue;
            const last = c.type === 'move' ? c.path[c.path.length - 1]! : null;
            const roundTrip = !!last && 'r' in last && last.r === here.r && last.c === here.c;
            if (!roundTrip) expect(have.has(destKey(c)), `${id} ${n}박 ${a.id} ${JSON.stringify(c)}`).toBe(true);
          }
        }
      }
    }
  });
});

describe('F6·F9 문서화한 기하 성질 (stage.ts 머리말)', () => {
  it('F6 리허설 2: n≡2 박 1걸음 달리기로 통로 진입은 가려진다(≤ 0.10), 쉬는 박은 드러난다', () => {
    const lv = getLevel('rehearsal2');
    const run1 = (c: CellRef): Action => ({ type: 'move', path: [{ r: c.r, c: c.c }], gait: 'run' });
    const hidden = simulate(lv, planOf('rehearsal2', [
      [6, 'maknae', run1(CELLS.pass)],
      [7, 'maknae', exitWalk('trap')],
    ]));
    expect(hidden.reports[5]!.maxExposure).toBeLessThanOrEqual(0.1);
    expect(hidden.outcome.suspicionFinal).toBe(0);
    const shown = simulate(lv, planOf('rehearsal2', [
      [4, 'maknae', run1(CELLS.pass)],
      [5, 'maknae', exitWalk('trap')],
    ]));
    expect(shown.reports[3]!.exposureAdded).toBe(10);
  });

  it('F9 날개: n≡2 박 q0 는 목표 날개 ∩ 창 = 0 픽셀, q1~q3 와 n≡3 의 q0·q1 은 창 안에 목표가 있다', () => {
    const lv = getLevel('main');
    const wing = lv.parts.find((p) => p.id === 'wing')!;
    const res = simulate(lv, sol('main-A').plan, { judge: false });
    const px = (n: number) =>
      ([0, 1, 2, 3] as const).map((q) => maskCount(rasterize(lv, [sceneAt(lv, res.states[n - 1]!, {}, n, q).target.wing!]), wing.window!, lv));
    const up = px(6);
    const down = px(7);
    expect(up[0]).toBe(0);
    expect(Math.min(up[1]!, up[2]!, up[3]!)).toBeGreaterThan(0);
    expect(Math.min(down[0]!, down[1]!)).toBeGreaterThan(0);
  });
});

describe('F7 결정적 삼각함수만 쓴다 (R-1.4)', () => {
  it('src/core·src/levels 에 Math 삼각함수·Math.random·Date 호출이 없다', () => {
    const bad = /\bMath\.(sin|cos|tan|asin|acos|atan2?|random)\s*\(|\bDate\.now\s*\(|\bnew Date\s*\(/;
    const hits: string[] = [];
    for (const dir of ['src/core', 'src/levels']) {
      for (const f of readdirSync(dir)) {
        if (!f.endsWith('.ts')) continue;
        readFileSync(join(dir, f), 'utf8')
          .split('\n')
          .forEach((line, i) => {
            if (bad.test(line)) hits.push(`${dir}/${f}:${i + 1}: ${line.trim()}`);
          });
      }
    }
    expect(hits).toEqual([]);
  });
});
