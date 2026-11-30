/**
 * 인수 테스트 D2 (SPEC "인수 테스트" 표)
 *   실행: 첫 필수 박과 빈 박에 같은 설치를 예약
 *   합격: 필수 박 충돌은 미리 표시. 빈 박에 네 번째 일손 없이 첫 교대 가능
 * 첫 필수 박 = 막내·턱 4박(n≡0 mod 4). 같은 설치 = 막내 작업대의 빨래집게를 2레일·1열에.
 */
import { describe, expect, it } from 'vitest';
import {
  initialState,
  isRequiredBeat,
  planIssues,
  requiredBeats,
  simulate,
  validateAction,
  type Action,
} from '../src/core/index';
import { SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, VARIANTS, editItems, planOf } from '../src/levels/solutions';
import { CELLS } from '../src/levels/stage';
import { Session } from '../src/ui/session';

const level = getLevel('main');
const INSTALL: Action = { type: 'install', tool: 'clamp', cell: CELLS.clampRight };
const planAt = (beat: number) => planOf('main', [[beat, 'maknae', INSTALL]]);

describe('D2 첫 필수 박과 빈 박에 같은 설치를 예약 — 필수 박 충돌은 미리 표시', () => {
  it('D2 첫 필수 박은 턱 4박, 1~3박은 빈 박 (R-4.4)', () => {
    expect(requiredBeats(level, 'jaw', 1, 20)).toEqual([4, 8, 12, 16, 20]);
    for (const b of [1, 2, 3]) expect(isRequiredBeat(level, 'jaw', b)).toBe(false);
    expect(isRequiredBeat(level, 'jaw', 4)).toBe(true);
  });

  it('D2 필수 박(4박) 설치 예약 → 시뮬레이션 전 구조 검사(planIssues)에 REQUIRED_BEAT_CONFLICT 로 미리 표시', () => {
    const issues = planIssues(level, planAt(4));
    expect(issues.length).toBe(1);
    expect(issues[0]!.beat).toBe(4);
    expect(issues[0]!.actorId).toBe('maknae');
    expect(issues[0]!.reason).toBe('REQUIRED_BEAT_CONFLICT');
    expect(issues[0]!.message).toContain('4박');
    expect(issues[0]!.message).toContain('턱');
    // 행동 검증 단독으로도 같은 사유(예약 시점에 UI 가 묻는 함수)
    const r = validateAction(level, initialState(level), 'maknae', INSTALL, 4);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('REQUIRED_BEAT_CONFLICT');
  });

  it('D2 UI 세션도 진행 전에(판정 캐시 0박) 충돌을 알린다 — requiredConflict·issuesAt, 4박 메뉴에 설치 없음', () => {
    const s = new Session(level, planAt(4));
    expect(s.computedUntil).toBe(0); // 아직 한 박도 진행하지 않음
    expect(s.requiredConflict('maknae', 4)).toEqual({ roleId: 'jaw' });
    expect(s.requiredConflict('maknae', 3)).toBeNull();
    expect(s.issuesAt(4, 'maknae').map((i) => i.reason)).toEqual(['REQUIRED_BEAT_CONFLICT']);
    expect(s.issuesAt(3, 'maknae')).toEqual([]);
    const legal4 = s.legal('maknae', 4).map((a) => a.type);
    expect(legal4).not.toContain('install');
    expect(legal4).not.toContain('move');
    expect(new Set(legal4)).toEqual(new Set(['wait', 'perform', 'handover']));
    expect(s.legal('maknae', 3).some((a) => a.type === 'install')).toBe(true);
  });

  it('D2 필수 박 충돌 예약: 그 박은 대기로 처리되고 자동 수동 연기는 수행 — 턱 큐 충족, 집게는 설치되지 않음', () => {
    const r = simulate(level, planAt(4));
    const rep = r.reports[3]!;
    const mine = rep.actions.filter((a) => a.actorId === 'maknae');
    expect(mine.map((a) => [a.ok, a.reason ?? null, a.auto ?? false, a.action.type])).toEqual([
      [false, 'REQUIRED_BEAT_CONFLICT', false, 'install'],
      [true, null, true, 'perform'],
    ]);
    const cue = rep.cueChecks.find((c) => c.roleId === 'jaw')!;
    expect(cue.ok).toBe(true);
    expect(Math.min(...cue.ious)).toBeGreaterThanOrEqual(0.9); // 관측 1.00 (손으로 정확히 하품)
    expect(rep.errorAdded).toBe(0);
    expect(r.states[4]!.actuators.clamp).toBeUndefined();
    expect(r.states[4]!.workbench.maknae).toContain('clamp');
    expect(r.states[4]!.rolePieces.jaw!.p).toBe(0); // 하품 뒤 닫힘
  });

  it('D2 빈 박(3박) 같은 설치 예약 → 문제없음: planIssues 0, 3박 끝에 집게 설치', () => {
    expect(planIssues(level, planAt(3))).toEqual([]);
    const r = simulate(level, planAt(3));
    const mine = r.reports[2]!.actions.filter((a) => a.actorId === 'maknae');
    expect(mine.map((a) => [a.ok, a.action.type])).toEqual([[true, 'install']]);
    const clamp = r.states[3]!.actuators.clamp!;
    expect(clamp.cell).toEqual(CELLS.clampRight);
    expect(clamp.installedAtBeat).toBe(3);
    expect(clamp.installedBy).toBe('maknae');
    expect(r.states[3]!.workbench.maknae).not.toContain('clamp');
  });
});

describe('D2 빈 박에 네 번째 일손 없이 첫 교대 가능 (main-A 8박)', () => {
  const A = simulate(level, planOf('main', MAIN_A_ITEMS));

  it('D2 무대에는 세 배우뿐이고 계획의 모든 행동도 이 셋의 것', () => {
    expect(level.actors.map((a) => a.id)).toEqual(['maknae', 'dul', 'mat']);
    const actors = new Set(MAIN_A_ITEMS.map(([, a]) => a));
    expect([...actors].every((a) => ['maknae', 'dul', 'mat'].includes(a))).toBe(true);
    expect(planIssues(level, planOf('main', MAIN_A_ITEMS))).toEqual([]);
  });

  it('D2 막내의 장치 준비(설치·고정·조정·가동)는 모두 턱 빈 박, 4박은 지시 없이 자동 하품', () => {
    const work = MAIN_A_ITEMS.filter(([b, a, act]) => a === 'maknae' && b < 8 && act.type !== 'wait');
    expect(work.map(([b, , act]) => `${b}:${act.type}`)).toEqual(['1:install', '2:attach', '3:tune', '5:start']);
    for (const [b] of work) expect(isRequiredBeat(level, 'jaw', b)).toBe(false);
    expect(MAIN_A_ITEMS.some(([b, a]) => b === 4 && a === 'maknae')).toBe(false);
    const auto4 = A.reports[3]!.actions.find((a) => a.actorId === 'maknae')!;
    expect(auto4.auto).toBe(true);
    expect(auto4.action.type).toBe('perform');
  });

  it('D2 8박 교대 HandoverCheck ok — 지정 자세마다 장치·역할 마스크 IoU ≥ 0.80, 박 끝에 막내 손이 빔', () => {
    const hs = A.reports[7]!.handovers;
    expect(hs.length).toBe(1);
    const h = hs[0]!;
    expect(h.actorId).toBe('maknae');
    expect(h.roleId).toBe('jaw');
    expect(h.ok).toBe(true);
    expect(h.deviceIoU.length).toBe(2); // 지정 서브포즈 q1·q3
    for (const x of h.deviceIoU) expect(x).toBeGreaterThanOrEqual(0.8); // 관측 0.87 / 0.94
    for (const x of h.roleIoU) expect(x).toBeGreaterThanOrEqual(0.8); // 관측 1.00 / 1.00
    expect(A.states[7]!.actors.maknae!.boundRole).toBe('jaw');
    expect(A.states[8]!.actors.maknae!.boundRole).toBeNull();
    expect(A.states[8]!.rolePieces.jaw!.present).toBe(false);
    // 이후 막내는 계속 자유(boundRole null) — 다시 역할을 쥐지 않는다
    for (let n = 8; n <= 11; n++) expect(A.states[n]!.actors.maknae!.boundRole).toBeNull();
  });

  it('D2 교대 뒤 장치 혼자 턱을 이어 간다 — 12·16·20박 턱 큐 충족, 의심 증가 없음', () => {
    for (const n of [12, 16, 20]) {
      const rep = A.reports[n - 1]!;
      const cue = rep.cueChecks.find((c) => c.roleId === 'jaw')!;
      expect(cue.ok).toBe(true);
      expect(rep.errorAdded).toBe(0);
      expect(rep.actions.filter((a) => a.actorId === 'maknae' && a.auto)).toEqual([]);
    }
  });
});

/**
 * R-5.10(팀장 결정): 역할 소품을 쥔 배우(boundRole ≠ null)는 출구로 나갈 수 없다(STILL_BOUND). 손은 교대(R-5.8)로만 뗀다.
 * D2 의 '필수 박 충돌은 미리 표시'와 같은 방식으로, 교대 전 퇴장 예약도 진행 전에 표시돼야 한다.
 */
describe('D2 첫 교대 전에는 손을 뗄 수 없다 — 교대 전 퇴장 예약도 미리 표시 (R-5.10 STILL_BOUND)', () => {
  const noHand = planOf('main', VARIANTS.noHandover); // main-A 에서 8박 교대만 뺌 → 11박 트랩
  const NH = simulate(level, noHand);

  it('D2 교대를 뺀 계획: 진행 전 구조 검사에 11박 막내 STILL_BOUND 가 뜨고, 다른 문제는 그 뒤 연쇄(통로 막힘)뿐', () => {
    const issues = planIssues(level, noHand);
    const sb = issues.filter((i) => i.reason === 'STILL_BOUND');
    expect(sb.map((i) => [i.beat, i.actorId])).toEqual([[11, 'maknae']]);
    expect(sb[0]!.message).toContain('쥔 채');
    expect(sb[0]!.message).toContain('교대');
    // 맨 처음 문제가 STILL_BOUND(원인), 나머지는 11박 뒤(통로에 남은 막내 때문에 생긴 연쇄)
    expect(issues[0]!.reason).toBe('STILL_BOUND');
    for (const i of issues) expect(i.beat).toBeGreaterThanOrEqual(11);
  });

  it('D2 UI 세션: 진행 전에 issuesAt(11)=STILL_BOUND, 11박 메뉴에 출구 이동이 없음(8박 교대를 넣으면 다시 생김)', () => {
    const s = new Session(level, noHand);
    expect(s.computedUntil).toBe(0);
    expect(s.issuesAt(11, 'maknae').map((i) => i.reason)).toEqual(['STILL_BOUND']);
    const exitMoves = (sess: Session) =>
      sess.legal('maknae', 11).filter((a) => a.type === 'move' && a.path.some((p) => 'exit' in p));
    expect(exitMoves(s)).toEqual([]);
    const fixed = new Session(level, planOf('main', MAIN_A_ITEMS));
    expect(fixed.issuesAt(11, 'maknae')).toEqual([]);
    expect(exitMoves(fixed).length).toBeGreaterThan(0);
  });

  it('D2 그대로 실행하면 11박 퇴장 거부 → 막내는 턱을 쥔 채 통로에 남아 20박 MISSED_BUS, 통로가 막혀 둘째·맏이도 놓침', () => {
    const a11 = NH.reports[10]!.actions.find((a) => a.actorId === 'maknae')!;
    expect(a11.ok).toBe(false);
    expect(a11.reason).toBe('STILL_BOUND');
    expect(NH.states[11]!.actors.maknae!.boundRole).toBe('jaw');
    expect(NH.states[11]!.actors.maknae!.exitedAtBeat).toBeNull();
    expect(NH.states[11]!.actors.maknae!.cell).toEqual(CELLS.pass); // 통로 칸에 남음
    expect(NH.reports[7]!.handovers).toEqual([]); // 8박은 교대 시도 없이 자동 하품만
    const first = NH.outcome.failures[0]!;
    expect([first.reason, first.beat, first.actorId]).toEqual(['MISSED_BUS', 20, 'maknae']);
    for (const id of ['maknae', 'dul', 'mat']) expect(NH.outcome.boarded[id]).not.toBe(true);
    expect(NH.outcome.success).toBe(false);
    expect(SOLUTIONS.find((x) => x.id === 'main-no-handover')!.expect).toBe('fail');
  });

  it('D2 교대가 실패해도(잘못된 위상·작은 집게) 손을 못 떼므로 같은 STILL_BOUND — 출구는 교대 성공으로만 열린다', () => {
    const wp = simulate(level, planOf('main', VARIANTS.wrongPhase));
    expect(wp.reports[7]!.handovers[0]!.ok).toBe(false);
    expect(wp.reports[10]!.actions.find((a) => a.actorId === 'maknae')!.reason).toBe('STILL_BOUND');
    const lv1 = getLevel('rehearsal1');
    const small = simulate(lv1, SOLUTIONS.find((x) => x.id === 'reh1-small-clamp')!.plan);
    expect(small.reports[7]!.handovers[0]!.ok).toBe(false);
    expect(small.reports[8]!.actions.find((a) => a.actorId === 'maknae')!.reason).toBe('STILL_BOUND');
    // 같은 계획에 교대만 성공시키면(집게를 2레일로 옮김 = reh1-A) 9박에 나간다
    const ok = simulate(lv1, SOLUTIONS.find((x) => x.id === 'reh1-A')!.plan);
    expect(ok.reports[7]!.handovers[0]!.ok).toBe(true);
    expect(ok.outcome.exitBeats.maknae).toBe(9);
  });

  it('D2 둘째·맏이도 교대를 빼면 나갈 수 없다(퇴장 박이 역할 필수 박이면 REQUIRED_BEAT_CONFLICT 가 먼저 표시) — 모두 탑승 실패', () => {
    for (const [b, who] of [
      [19, 'dul'],
      [39, 'mat'],
    ] as const) {
      const items = editItems(MAIN_A_ITEMS, [[b, who]]);
      const issues = planIssues(level, planOf('main', items)).filter((i) => i.actorId === who);
      expect(issues.length, who).toBeGreaterThan(0);
      expect(issues.every((i) => i.reason === 'REQUIRED_BEAT_CONFLICT' || i.reason === 'STILL_BOUND'), who).toBe(true);
      const r = simulate(level, planOf('main', items));
      expect(r.outcome.boarded[who], who).not.toBe(true);
      expect(r.states[50]!.actors[who]!.boundRole, who).not.toBeNull();
    }
  });
});
