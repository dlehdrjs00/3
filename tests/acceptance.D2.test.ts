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
import { getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, planOf } from '../src/levels/solutions';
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
