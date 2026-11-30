/**
 * 규칙 감사(F1~F9) 회귀 테스트 — 감사관 재현 시나리오를 고정한다.
 *  F1 역할 소품을 쥔 채 퇴장 금지(R-5.8·R-5.10)      F2 턱 지정 자세 [1,3] (벌린 채 얼린 장치)
 *  F4 실수 한 번은 실패가 아니다(R-7.5)              F5 legalActions: run 1걸음·(걸음, 도착점)별 대표
 *  F6 1걸음 달리기 엄폐(문서화한 기하 성질)            F7 결정적 삼각함수만(R-1.4)
 *  F9 날개 n≡2 q0 의 목표∩창 = 0 (문서화한 기하 성질)
 * 재감사(3단계):
 *  RA3 교대 실패 안내 — 창 안의 연결 안 된 장치·바퀴 멈춘 장치를 이름·칸으로 알린다(R-5.8·R-12.6).
 *      4단계(R-12.6 대안 B): 장치 마스크 = 고정물 아님 ∧ 신호가 연결된 작동기 → 감사 S1·S2(연결 안 된 예비 장치)는 이제 성공.
 *      5단계(O-9): 가동 중인 바퀴에 걸린 장치는 '가동 중인 …' 항목 + '바퀴 주기·위상·장치 자리 확인' 처방(그때는 연결 안 된 예비 장치를 짚지 않음).
 *      세 경우의 사유 전문·순서 규칙은 core.rules5 가 고정한다.
 *  RA4 걸쇠 유지 큐(kind 'hold')의 ious 는 q0~q3 순, 필수 큐(kind 'required')는 지정 서브포즈 순 — UI 가 최악 자세를 고를 때의 계약
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  devicesInWindow,
  holdIoU,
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
import { actionsForBeat } from '../src/core/plan';
import { SUSPICION_ERROR, SUSPICION_EXPOSURE } from '../src/core/constants';
import { LEVELS, SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, MAIN_B_ITEMS, VARIANTS, editItems, planOf } from '../src/levels/solutions';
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

describe('F3 (R-7.4b) 빈 박에도 역할 부위는 걸쇠 자세를 지킨다 — 잠금 뒤 모든 빈 박, 잠금 전은 창 안 장치가 움직인 빈 박', () => {
  const lv = getLevel('main');

  it('감사 E3(턱 2박마다 하품): 잠금 전 6·10·…·42박은 +4 만, 잠금 뒤 46박부터 POST_EXIT_CUE', () => {
    const r = simulate(lv, planOf('main', VARIANTS.doubleYawn));
    expect(r.reports[5]!.errorAdded).toBe(4); // 6박: 턱 바퀴 첫 발화(5박 가동) — 교대 전이어도 검사
    expect(r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!.ok).toBe(true);
    // 잠금 전 빈 박도 창 안 장치가 움직이면 걸쇠 유지 검사 → +4 (POST_EXIT_CUE 는 잠금 뒤만)
    expect(r.reports[9]!.errorAdded).toBe(4);
    expect(r.reports[9]!.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'jaw')!.ok).toBe(false);
    expect(r.reports[9]!.failures).toEqual([]);
    expect(r.reports[8]!.errorAdded).toBe(0); // 9박: 집게가 움직이지 않는 빈 박은 검사하지 않음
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

describe('RA3 교대 실패 안내·장치 마스크 (R-5.8, R-12.6 대안 B: 고정물 아님 ∧ 신호가 연결된 작동기)', () => {
  const lv = getLevel('main');
  const ho8 = (items: Parameters<typeof planOf>[1]) => {
    const r = simulate(lv, planOf('main', items));
    return { r, ho: r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')! };
  };

  it('못을 안 건 집게: 장치 마스크가 비어 q1·q3 IoU 0 → 8박 교대 실패, 사유 꼬리 "연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음) — 못·캠 연결"', () => {
    const { ho } = ho8(editItems(MAIN_A_ITEMS, [[2, 'maknae']]));
    expect(ho.ok).toBe(false);
    // R-12.6 대안 B: 턱 창에 닿는 장치는 연결 안 된 집게뿐 → D = ∅ → IoU(D,Tp) = 0 (Tp 는 비어 있지 않음)
    expect(ho.deviceIoU).toEqual([0, 0]);
    expect(ho.roleIoU.every((x) => x >= 0.8)).toBe(true);
    expect(ho.reason).toBe(
      '턱: 장치 그림자 q1 IoU 0.00 < 0.80, 장치 그림자 q3 IoU 0.00 < 0.80 · 턱 창 안 장치: 연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음) — 못·캠 연결',
    );
  });

  it('가동하지 않은 바퀴: "바퀴가 멈춘 빨래집게" + 가동 처방 / 벌린 채 얼린 턱도 같은 안내', () => {
    const tail = ' · 턱 창 안 장치: 바퀴가 멈춘 빨래집게(2레일·1열) — 바퀴 가동(다음 박부터 효력)';
    const { ho } = ho8(editItems(MAIN_A_ITEMS, [[5, 'maknae']]));
    expect(ho.ok).toBe(false);
    // 연결은 됐으므로 장치 마스크에 든다(R-12.6) — 얼어 있는 닫힌 집게가 q1 에 0.13
    expect(ho.reason).toBe(`턱: 장치 그림자 q1 IoU 0.13 < 0.80${tail}`);
    const frozen = ho8(VARIANTS.frozenJaw).ho;
    expect(frozen.ok).toBe(false);
    expect(frozen.reason).toBe(`턱: 장치 그림자 q3 IoU 0.14 < 0.80${tail}`);
  });

  it('감사 S1·S2(연결 안 된 예비 장치가 머리 그림자 속에 숨음): R-12.6 대안 B 로 장치 마스크에서 빠져 교대 성공·결과 success', () => {
    // 관객 화면 전체 IoU 0.99 로 정상. 3단계(옛 R-12.6)에서는 예비 장치가 장치 마스크에 섞여 교대 실패였다(재감사 R3).
    const A = ho8(MAIN_A_ITEMS);
    const s1 = ho8(editItems(MAIN_A_ITEMS, [], [[6, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }]]));
    expect(s1.r.states[7]!.actuators.jawFan).toBeDefined(); // 예비 장치는 무대에 있다
    expect(s1.r.reports[7]!.minIoU).toBeGreaterThan(0.95);
    expect(s1.ho.ok).toBe(true);
    expect(s1.ho.reason).toBeUndefined();
    expect(s1.ho.deviceIoU).toEqual(A.ho.deviceIoU); // 예비 장치를 뺀 장치 마스크 = A 와 같다
    expect(s1.r.outcome.success).toBe(true);
    expect(s1.r.outcome.suspicionFinal).toBe(8);
    const B = simulate(lv, sol('main-B').plan).reports[7]!.handovers.find((h) => h.roleId === 'jaw')!;
    const s2r = simulate(lv, planOf('main', editItems(MAIN_B_ITEMS, [], [[6, 'maknae', { type: 'install', tool: 'clamp', cell: CELLS.clampRight }]])));
    const s2 = s2r.reports[7]!.handovers.find((h) => h.roleId === 'jaw')!;
    expect(s2r.states[7]!.actuators.clamp).toBeDefined();
    expect(s2.ok).toBe(true);
    expect(s2.reason).toBeUndefined();
    expect(s2.deviceIoU).toEqual(B.deviceIoU);
    expect(s2r.outcome.success).toBe(true);
    expect(s2r.outcome.suspicionFinal).toBe(12);
  });

  it('가동 중인 바퀴에 걸린 장치의 실패(잘못된 위상·작은 집게)는 "가동 중인 …" 꼬리 + 주기·위상·자리 처방(O-9), 성공한 교대에는 사유가 없다', () => {
    // 근거: 두 계획 모두 집게에 못(래치 아님)이 턱 바퀴에 걸렸고 그 바퀴는 5박 가동 → 8박 시작 상태에서 running(R-6.2)
    const running = ' — 바퀴 주기·위상·장치 자리 확인';
    const wpr = ho8(VARIANTS.wrongPhase);
    const wp = wpr.ho;
    expect(wp.ok).toBe(false);
    expect(wpr.r.states[7]!.wheels.jawWheel!.running).toBe(true);
    expect(wpr.r.states[7]!.signals.jawNail).toMatchObject({ type: 'nail', sourceId: 'jawWheel', actuatorId: 'clamp' });
    expect(wp.reason).toBe(`턱: 장치 그림자 q1 IoU 0.13 < 0.80 · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열)${running}`);
    const small = sol('reh1-small-clamp');
    const sres = simulate(getLevel('rehearsal1'), small.plan);
    const sr = sres.reports[7]!.handovers[0]!;
    expect(sr.ok).toBe(false);
    expect(sres.states[7]!.wheels.jawWheel!.running).toBe(true);
    // 리허설 1 의 집게는 3레일·1열에 그대로(1박 옮기기를 뺌) — 장치 자리를 처방에 넣는 까닭
    expect(sres.states[7]!.actuators.clamp!.cell).toEqual(CELLS.jawCanon);
    expect(sr.reason).toMatch(/ · 턱 창 안 장치: 가동 중인 빨래집게\(3레일·1열\) — 바퀴 주기·위상·장치 자리 확인$/);
    expect(sr.reason).not.toContain('연결 안 된');
    expect(sr.reason).not.toContain('바퀴가 멈춘');
    for (const id of ['main-A', 'main-B']) {
      const r = simulate(lv, sol(id).plan);
      for (const rep of r.reports) for (const h of rep.handovers) expect(h.reason, `${id} ${rep.beat}박`).toBeUndefined();
    }
  });

  it('devicesInWindow: 8박 턱 창에 A 는 집게만, S1 은 집게·턱 부채(도구 순), 고정물(머리 경첩)은 빠진다', () => {
    const scene = (items: Parameters<typeof planOf>[1], q: 0 | 1 | 2 | 3) => {
      const plan = planOf('main', items);
      const st = simulate(lv, plan, { judge: false, untilBeat: 7 }).states[7]!;
      return sceneAt(lv, st, actionsForBeat(plan, 8), 8, q);
    };
    expect(devicesInWindow(lv, scene(MAIN_A_ITEMS, 1), 'jaw')).toEqual(['clamp']);
    const s1 = editItems(MAIN_A_ITEMS, [], [[6, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }]]);
    expect(devicesInWindow(lv, scene(s1, 1), 'jaw')).toEqual(['clamp', 'jawFan']);
    expect(devicesInWindow(lv, scene(MAIN_A_ITEMS, 1), 'head')).not.toContain('headHinge');
  });
});

describe('RA4 큐 기록의 서브포즈 순서 계약 (R-7.4 필수 큐 / R-7.4b 걸쇠 유지)', () => {
  const lv = getLevel('main');
  const plan = sol('main-double-yawn').plan;
  const r = simulate(lv, plan);

  it('46박 턱 걸쇠 유지: kind hold, ious 4개 = q0~q3, 최악은 q1(0.14), q3 는 0.94(겉보기 정상)', () => {
    const rep = r.reports[45]!;
    const hold = rep.cueChecks.find((c) => c.roleId === 'jaw' && c.kind === 'hold')!;
    expect(hold.ok).toBe(false);
    expect(hold.ious.length).toBe(4);
    const worst = hold.ious.indexOf(Math.min(...hold.ious));
    expect(worst).toBe(1);
    expect(hold.ious[1]!).toBeLessThan(0.2);
    expect(hold.ious[3]!).toBeGreaterThan(0.9);
    // 지정 서브포즈([1,3])로 다시 매기면 q3 가 '최악'처럼 보이는 함정 — ious 인덱스가 곧 q 다
    expect(lv.roles.find((x) => x.id === 'jaw')!.designatedSubposes).toEqual([1, 3]);
    // 공개 API holdIoU 로 같은 값을 다시 계산할 수 있다(q 순)
    const again = ([0, 1, 2, 3] as const).map((q) => holdIoU(lv, sceneAt(lv, r.states[45]!, actionsForBeat(plan, 46), 46, q), 'jaw'));
    expect(again).toEqual(hold.ious);
    const f = r.outcome.failures.find((x) => x.reason === 'POST_EXIT_CUE' && x.beat === 46)!;
    expect(f.message).toContain('46박(턱 빈 박)');
    expect(f.message).toContain('제자리를 지키지 못함');
  });

  it('필수 큐(kind required)의 ious 길이 = 지정 서브포즈 수, 잠금 전 hold 기록은 창 안 장치가 움직인 턱 빈 박(n≡2)에만', () => {
    for (const rep of r.reports) {
      for (const c of rep.cueChecks) {
        if (c.kind === 'hold') {
          if (rep.beat <= r.outcome.lastExitBeat!) {
            expect(c.roleId, `${rep.beat}박 hold`).toBe('jaw');
            expect(rep.beat % 4, `${rep.beat}박 hold`).toBe(2);
          }
          expect(c.ious.length).toBe(4);
        } else {
          expect(c.kind).toBe('required');
          expect(c.ious.length).toBe(lv.roles.find((x) => x.id === c.roleId)!.designatedSubposes.length);
        }
      }
    }
  });
});
