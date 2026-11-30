/**
 * 인수 테스트 D4 (SPEC "인수 테스트" 표)
 *   실행: 두 해법 재생, 잘못된 위상·인사 래치 미설치 대조
 *   합격: 두 해법은 통과, 정답 모양만 맞거나 마지막 인사를 못 하면 실패
 * "정답 모양만 맞음" = 장치 모양·칸(설치 행동)은 정답과 같고 위상·주기·연결(동력)만 틀린 변형.
 * SPEC: "타이밍·작은 턱은 거대한 몸통에 가려져 채점에서 사라지지 않게 해당 부위 큐를 따로 검사한다."
 */
import { describe, expect, it } from 'vitest';
import {
  isRequiredBeat,
  simulate,
  type Action,
  type LevelData,
  type SimResult,
  type SimState,
} from '../src/core/index';
import { SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, MAIN_B_ITEMS, VARIANTS, editItems, planOf, type Item } from '../src/levels/solutions';

const level = getLevel('main');
const run = (items: Item[]): SimResult => simulate(level, planOf('main', items));
const A = run(MAIN_A_ITEMS);
const B = run(MAIN_B_ITEMS);
const ACTORS = ['maknae', 'dul', 'mat'];

function toolOf(lv: LevelData, id: string) {
  return lv.tools.find((t) => t.id === id)!;
}

/** 플레이어가 놓은 부품(사전 배치 제외)의 도구 id·종류·칸 */
function partsOf(st: SimState) {
  const acts = Object.values(st.actuators).filter((a) => !a.preinstalled);
  const sigs = Object.values(st.signals);
  return {
    actuatorIds: new Set(acts.map((a) => a.toolId)),
    actuatorKinds: new Set(acts.map((a) => (toolOf(level, a.toolId) as { kind: string }).kind)),
    cells: new Set(acts.map((a) => `${a.cell.r},${a.cell.c}`)),
    rails: new Set(acts.map((a) => a.cell.r)),
    signalIds: new Set(sigs.map((s) => s.toolId)),
    driveTypes: new Set(sigs.filter((s) => s.type !== 'latch').map((s) => s.type)),
  };
}

function disjoint<T>(a: Set<T>, b: Set<T>): boolean {
  for (const x of a) if (b.has(x)) return false;
  return true;
}

/** 설치·고정 행동(장치의 모양·칸·연결 대상) 목록 */
function builds(items: Item[]): string[] {
  return items
    .filter(([, , a]) => a.type === 'install' || a.type === 'attach')
    .map(([b, who, a]) => `${b}:${who}:${JSON.stringify(a)}`)
    .sort();
}

/** 실패 진단용 요약(테스트 실패 시 diff 에 나온다) */
function summary(r: SimResult, roleId: string | null) {
  let holdMin = 1;
  if (roleId) {
    const role = level.roles.find((x) => x.id === roleId)!;
    const from = r.outcome.lastExitBeat ?? level.totalBeats;
    for (const rep of r.reports.slice(from)) {
      if (isRequiredBeat(level, roleId, rep.beat)) continue;
      for (const sj of rep.subposes) holdMin = Math.min(holdMin, sj.partIoU[role.partId] ?? 1);
    }
  }
  return {
    success: r.outcome.success,
    reasons: [...new Set(r.outcome.failures.map((f) => f.reason))].sort(),
    suspicion: r.outcome.suspicionFinal,
    handovers: r.reports.flatMap((x) => x.handovers.map((h) => `${x.beat}박 ${h.roleId}:${h.ok ? 'ok' : 'x'}`)),
    /** 마지막 퇴장 뒤 비필수 박의 그 부위 창 IoU 최솟값(현재 규칙에서는 채점되지 않음) */
    nonRequiredPartIoUMin: Number(holdMin.toFixed(2)),
  };
}

describe('D4 두 해법 재생 — 둘 다 통과, 부품·배치가 실제로 다름', () => {
  for (const [name, r] of [
    ['main-A 집게/회전축', A],
    ['main-B 부채/캠', B],
  ] as const) {
    it(`D4 ${name} 통과 — 전원 탑승, 세 교대 성공, 인사 1회, 의심 < 100`, () => {
      expect(r.outcome.failures).toEqual([]);
      expect(r.outcome.success).toBe(true);
      for (const id of ACTORS) expect(r.outcome.boarded[id]).toBe(true);
      const hs = r.reports.flatMap((x) => x.handovers);
      expect(hs.map((h) => h.roleId).sort()).toEqual(['jaw', 'tail', 'wing']);
      expect(hs.every((h) => h.ok)).toBe(true);
      expect(r.outcome.bowCount).toBe(1);
      expect(r.outcome.suspicionFinal).toBeLessThan(level.suspicionLimit);
    });
  }

  it('D4 두 해법의 부품(작동기 종류·도구)과 배치(설치 칸·레일)가 겹치지 않는다 — 공유는 인사 래치뿐', () => {
    const pa = partsOf(A.states[110]!);
    const pb = partsOf(B.states[110]!);
    // 관측: A = 집게·회전팔(clamp·pivot) + 못, B = 부채(fan) + 캠
    expect(pa.actuatorIds.size).toBe(3);
    expect(pb.actuatorIds.size).toBe(3);
    expect(disjoint(pa.actuatorIds, pb.actuatorIds)).toBe(true);
    expect(disjoint(pa.actuatorKinds, pb.actuatorKinds)).toBe(true);
    expect(disjoint(pa.driveTypes, pb.driveTypes)).toBe(true);
    expect([...pa.driveTypes]).toEqual(['nail']);
    expect([...pb.driveTypes]).toEqual(['cam']);
    expect(disjoint(pa.cells, pb.cells)).toBe(true);
    expect(disjoint(pa.rails, pb.rails)).toBe(true); // A 1·2레일, B 3레일
    const sharedSignals = [...pa.signalIds].filter((x) => pb.signalIds.has(x));
    expect(sharedSignals).toEqual(['bowLatch']);
    // 계획의 설치 행동도 하나도 같지 않다
    expect(builds(MAIN_A_ITEMS).filter((x) => builds(MAIN_B_ITEMS).includes(x))).toEqual([
      expect.stringContaining('bowLatch'),
    ]);
  });
});

describe('D4 잘못된 위상·인사 래치 미설치 대조', () => {
  it('D4 잘못된 위상(main-wrong-phase): 장치 모양·칸은 A 와 같은데 8박 교대 실패 → 손을 못 떼고 실패', () => {
    expect(builds(VARIANTS.wrongPhase)).toEqual(builds(MAIN_A_ITEMS));
    const r = run(VARIANTS.wrongPhase);
    const h = r.reports[7]!.handovers[0]!;
    expect(h.roleId).toBe('jaw');
    expect(h.ok).toBe(false);
    expect(Math.min(...h.deviceIoU)).toBeLessThan(0.8); // 관측 q1 0.13
    expect(h.reason).toContain('장치 그림자');
    expect(r.states[8]!.actors.maknae!.boundRole).toBe('jaw');
    expect(r.outcome.boarded.maknae).not.toBe(true);
    expect(r.outcome.failures.map((f) => f.reason)).toContain('MISSED_BUS');
    expect(r.outcome.success).toBe(false);
  });

  it('D4 인사 래치 미설치(main-no-latch): 다른 것은 모두 맞는데 인사 0회 → BOW 하나로 실패', () => {
    const r = run(VARIANTS.noLatch);
    expect(r.outcome.success).toBe(false);
    expect(r.outcome.failures.map((f) => f.reason)).toEqual(['BOW']);
    expect(r.outcome.failures[0]!.beat).toBe(110);
    expect(r.outcome.failures[0]!.message).toContain('인사 0회');
    expect(r.outcome.bowCount).toBe(0);
    for (const id of ACTORS) expect(r.outcome.boarded[id]).toBe(true);
    expect(r.reports.flatMap((x) => x.handovers).every((h) => h.ok)).toBe(true);
    expect(r.outcome.suspicionFinal).toBe(A.outcome.suspicionFinal);
    // 머리는 103~110박 내내 숙이지 않음
    expect(r.reports.slice(102).some((x) => x.subposes.some((s) => s.bowClass === 'B'))).toBe(false);
  });
});

/** 해법의 바퀴 조정만 바꾼 변형 전부(같은 부품·같은 칸·같은 연결) */
function tuneVariants(tag: string, items: Item[]) {
  const out: Array<{ name: string; items: Item[]; roleId: string }> = [];
  const roleOfWheel: Record<string, string> = { jawWheel: 'jaw', tailWheel: 'tail', wingWheel: 'wing' };
  for (const [b, who, a] of items) {
    if (a.type !== 'tune') continue;
    const w = level.wheels.find((x) => x.id === a.wheel)!;
    for (const per of w.allowedPeriods) {
      for (let ph = 0; ph < per; ph++) {
        if (per === a.period && ph === a.phase) continue;
        const alt = items.map((it): Item => (it[0] === b && it[1] === who ? [b, who, { ...a, period: per, phase: ph }] : it));
        out.push({
          name: `${tag} ${w.name} 주기 ${per}·위상 ${ph} (정답 주기 ${a.period}·위상 ${a.phase})`,
          items: alt,
          roleId: roleOfWheel[a.wheel]!,
        });
      }
    }
  }
  return out;
}

describe('D4 정답 모양만 맞음 — 장치 모양·칸은 정답과 같고 위상·주기만 틀린 변형은 실패', () => {
  const variants = [...tuneVariants('A', MAIN_A_ITEMS), ...tuneVariants('B', MAIN_B_ITEMS)];

  it('D4 변형 목록: 해법 A·B 각 바퀴의 허용 주기×위상 중 정답이 아닌 조합 30개', () => {
    expect(variants.length).toBe(30);
    for (const v of variants) {
      const base = v.name.startsWith('A') ? MAIN_A_ITEMS : MAIN_B_ITEMS;
      expect(builds(v.items)).toEqual(builds(base));
    }
  });

  for (const v of variants) {
    it(`D4 정답 모양만 맞음: ${v.name} → 실패해야 함`, () => {
      const s = summary(run(v.items), v.roleId);
      expect(s.success, `관측 ${JSON.stringify(s)}`).toBe(false);
    });
  }
});

describe('D4 정답 모양만 맞음 — 연결(동력·신호원)만 틀린 변형은 실패', () => {
  const noise: Array<{ name: string; items: Item[]; why: string }> = [
    {
      name: 'A 턱 바퀴 가동 생략(동력 없는 연결선)',
      items: editItems(MAIN_A_ITEMS, [[5, 'maknae']]),
      why: 'MISSED_BUS',
    },
    {
      name: 'B 턱 바퀴 가동 생략(동력 없는 연결선)',
      items: editItems(MAIN_B_ITEMS, [[5, 'maknae']]),
      why: 'MISSED_BUS',
    },
    {
      name: 'A 턱 못을 날개 바퀴에 연결(신호원만 틀림)',
      items: editItems(MAIN_A_ITEMS, [[2, 'maknae']], [[2, 'maknae', { type: 'attach', tool: 'jawNail', source: 'wingWheel', actuator: 'clamp' } as Action]]),
      why: 'MISSED_BUS',
    },
    {
      name: 'A 인사 래치를 커튼콜 큐 대신 날개 바퀴에 연결(이른 인사)',
      items: editItems(MAIN_A_ITEMS, [[9, 'mat']], [[9, 'mat', { type: 'attach', tool: 'bowLatch', source: 'wingWheel', actuator: 'headHinge' } as Action]]),
      why: 'BOW',
    },
    {
      name: 'B 인사 래치를 커튼콜 큐 대신 날개 바퀴에 연결(이른 인사)',
      items: editItems(MAIN_B_ITEMS, [[9, 'mat']], [[9, 'mat', { type: 'attach', tool: 'bowLatch', source: 'wingWheel', actuator: 'headHinge' } as Action]]),
      why: 'BOW',
    },
    { name: 'A 벌린 채 얼린 턱(main-frozen-jaw)', items: VARIANTS.frozenJaw, why: 'MISSED_BUS' },
  ];

  for (const v of noise) {
    it(`D4 연결만 틀림: ${v.name} → 실패(${v.why})`, () => {
      const r = run(v.items);
      expect(r.outcome.success).toBe(false);
      expect(r.outcome.failures.map((f) => f.reason)).toContain(v.why);
    });
  }

  it('D4 이른 인사 변형: 래치가 10박에 발화해 인사가 103박 이전에 시작 → 이른 인사 1, 창 안 0', () => {
    const r = run(noise[3]!.items);
    expect(r.outcome.earlyBows).toBeGreaterThanOrEqual(1);
    expect(r.outcome.bowCount).toBe(0);
    expect(r.outcome.failures.find((f) => f.reason === 'BOW')!.message).toContain('이른 인사');
  });

  it('D4 저장된 대조군 중 "모양만 맞음" 계열은 모두 expect=fail 로 등록돼 있다', () => {
    for (const id of ['main-wrong-phase', 'main-no-latch', 'main-frozen-jaw', 'main-no-handover']) {
      const s = SOLUTIONS.find((x) => x.id === id);
      expect(s, id).toBeTruthy();
      expect(s!.expect).toBe('fail');
    }
  });
});
