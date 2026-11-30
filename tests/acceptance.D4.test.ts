/**
 * 인수 테스트 D4 (SPEC "인수 테스트" 표)
 *   실행: 두 해법 재생, 잘못된 위상·인사 래치 미설치 대조
 *   합격: 두 해법은 통과, 정답 모양만 맞거나 마지막 인사를 못 하면 실패
 * "정답 모양만 맞음" = 장치 모양·칸(설치 행동)은 정답과 같고 위상·주기·연결(동력)만 틀린 변형.
 * SPEC: "타이밍·작은 턱은 거대한 몸통에 가려져 채점에서 사라지지 않게 해당 부위 큐를 따로 검사한다."
 * 3단계: 결함 F3(A 턱 바퀴 주기 2·위상 0 이 성공으로 판정)는 팀장 결정 R-7.4b(잠금 뒤 빈 박 걸쇠 유지 검사, CueCheck.kind 'hold',
 *   ious 는 q0~q3 네 값)로 해결됐다. 30변형 전부 실패해야 하고, 저장 대조군 main-double-yawn 이 그 변형이다.
 */
import { describe, expect, it } from 'vitest';
import {
  isRequiredBeat,
  serializePlan,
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
    for (const rep of r.reports)
      for (const c of rep.cueChecks) if (c.kind === 'hold' && c.roleId === roleId) holdMin = Math.min(holdMin, ...c.ious);
  }
  const first = r.outcome.failures[0];
  return {
    success: r.outcome.success,
    reasons: [...new Set(r.outcome.failures.map((f) => f.reason))].sort(),
    firstFailure: first ? `${first.beat}박 ${first.reason}` : null,
    suspicion: r.outcome.suspicionFinal,
    handovers: r.reports.flatMap((x) => x.handovers.map((h) => `${x.beat}박 ${h.roleId}:${h.ok ? 'ok' : 'x'}`)),
    /** 그 역할의 걸쇠 유지 검사(R-7.4b, 잠금 뒤 빈 박) IoU 최솟값 — 0.80 미만이면 POST_EXIT_CUE */
    holdIoUMin: Number(holdMin.toFixed(2)),
  };
}
const runCache = new Map<string, SimResult>();
const runCached = (key: string, items: Item[]): SimResult => {
  let r = runCache.get(key);
  if (!r) runCache.set(key, (r = run(items)));
  return r;
};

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
      const s = summary(runCached(v.name, v.items), v.roleId);
      expect(s.success, `관측 ${JSON.stringify(s)}`).toBe(false);
      expect(s.reasons.length, `관측 ${JSON.stringify(s)}`).toBeGreaterThan(0);
    });
  }

  it('D4 30변형 전부 실패(성공 0) — F3 해결 확인. 주기 2·위상 0(턱)은 필수 박·교대가 모두 맞아도 잠금 뒤 46박 걸쇠 유지로 실패', () => {
    const rows = variants.map((v) => ({ name: v.name, ...summary(runCached(v.name, v.items), v.roleId) }));
    expect(rows.filter((r) => r.success).map((r) => r.name)).toEqual([]);
    const f3 = rows.find((r) => r.name.startsWith('A 턱 바퀴 주기 2·위상 0'))!;
    expect(f3, '변형 이름').toBeTruthy();
    expect(f3.reasons).toEqual(['POST_EXIT_CUE']);
    expect(f3.firstFailure).toBe('46박 POST_EXIT_CUE');
    expect(f3.handovers).toEqual(['8박 jaw:ok', '19박 tail:ok', '39박 wing:ok']);
    expect(f3.holdIoUMin).toBeLessThan(0.8); // 관측 0.14
    // 저장 대조군 main-double-yawn 과 같은 계획
    expect(serializePlan(planOf('main', variants.find((v) => v.name === f3.name)!.items))).toBe(
      serializePlan(SOLUTIONS.find((x) => x.id === 'main-double-yawn')!.plan),
    );
  });
});

/**
 * R-7.4b(팀장 결정): 무대가 잠긴 뒤(n > lastExitBeat) 역할의 빈 박에는 q0~q3 모두
 * holdIoU(고정물 아닌 작동기 ∪ 역할 소품 ∩ W vs 부위 목표 ∩ W) ≥ 0.80. BeatReport.cueChecks 에 kind 'hold'(ious = q0~q3 네 값),
 * 필수 박 큐는 kind 'required'(ious = 지정 서브포즈 순). 실패는 오차(+4)와 POST_EXIT_CUE.
 */
describe('D4 걸쇠 유지 대조군 — 엉뚱한 박에 하품하는 턱(main-double-yawn)은 실패, 두 해법은 잠금 뒤 제자리를 지킴 (R-7.4b)', () => {
  const DY = runCached('main-double-yawn', VARIANTS.doubleYawn);

  it('D4 대조군은 정답 A 와 설치·고정이 같고 턱 바퀴 조정(주기 2)만 다름 — 필수 박 큐·교대·탑승은 모두 맞음', () => {
    expect(builds(VARIANTS.doubleYawn)).toEqual(builds(MAIN_A_ITEMS));
    expect(DY.reports.flatMap((x) => x.handovers).every((h) => h.ok)).toBe(true);
    for (const id of ACTORS) expect(DY.outcome.boarded[id]).toBe(true);
    expect(DY.outcome.lastExitBeat).toBe(43);
    expect(DY.outcome.bowCount).toBe(1);
    // 잠금 뒤 턱 필수 박(48·52…) 큐는 충족 — 필수 박만 보면 정답처럼 보인다
    for (const rep of DY.reports.slice(43)) {
      const req = rep.cueChecks.find((c) => c.roleId === 'jaw' && c.kind !== 'hold');
      if (req) expect(req.ok, `${rep.beat}박`).toBe(true);
    }
  });

  it('D4 46박(턱 빈 박): 전체 IoU 는 0.90 이상(몸통에 묻힘)인데 hold 큐 q1 이 0.80 미만 → 오차 +4, POST_EXIT_CUE(첫 실패)', () => {
    const rep = DY.reports[45]!;
    expect(isRequiredBeat(level, 'jaw', 46)).toBe(false);
    expect(rep.minIoU).toBeGreaterThanOrEqual(0.9); // 관측 0.97 — 전체 IoU 만으로는 못 잡는다
    const hold = rep.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'jaw')!;
    expect(hold.ok).toBe(false);
    expect(hold.ious.length).toBe(4); // q0~q3 (지정 서브포즈 순번이 아님)
    const worst = hold.ious.indexOf(Math.min(...hold.ious));
    expect(worst).toBe(1); // 관측 0.27/0.14/0.27/0.94 → q1
    expect(hold.ious[worst]!).toBeLessThan(0.8);
    expect(hold.ious[3]!).toBeGreaterThanOrEqual(0.8); // 박 끝(q3)만 보면 정상처럼 보임
    expect(rep.errorAdded).toBe(4);
    const f = DY.outcome.failures[0]!;
    expect([f.beat, f.reason, f.roleId]).toEqual([46, 'POST_EXIT_CUE', 'jaw']);
    expect(f.message).toContain('46박(턱 빈 박)');
    expect(f.message).toContain('제자리를 지키지 못함');
  });

  it('D4 대조군의 POST_EXIT_CUE 박 = 잠금 뒤 턱 빈 박 중 집게가 움직이는 46·50·…·110박(n≡2 mod 4) 17개, 실패 사유는 그것뿐', () => {
    const beats = DY.outcome.postExitCueFailures;
    expect(beats.length).toBe(17);
    expect(beats[0]).toBe(46);
    expect(beats[beats.length - 1]).toBe(110);
    for (const b of beats) expect(b % 4, `${b}박`).toBe(2);
    expect(new Set(DY.outcome.failures.map((x) => x.reason))).toEqual(new Set(['POST_EXIT_CUE']));
    expect(DY.outcome.success).toBe(false);
    expect(DY.outcome.suspicionFinal).toBeLessThan(level.suspicionLimit); // 관측 76 — 의심이 아니라 걸쇠 유지로 실패
  });

  it('D4 hold 큐는 잠긴 뒤 빈 박에만, 필수 박 큐는 kind required·ious 길이 = 지정 서브포즈 수', () => {
    for (const r of [A, B, DY]) {
      const lock = r.outcome.lastExitBeat!;
      for (const rep of r.reports) {
        for (const c of rep.cueChecks) {
          const role = level.roles.find((x) => x.id === c.roleId)!;
          if (c.kind === 'hold') {
            expect(rep.beat, `${rep.beat}박 ${c.roleId}`).toBeGreaterThan(lock);
            expect(isRequiredBeat(level, c.roleId, rep.beat), `${rep.beat}박 ${c.roleId}`).toBe(false);
            expect(c.ious.length).toBe(4);
          } else {
            expect(isRequiredBeat(level, c.roleId, rep.beat), `${rep.beat}박 ${c.roleId}`).toBe(true);
            expect(c.ious.length).toBe(role.designatedSubposes.length);
          }
        }
      }
      // 잠금 뒤 모든 박, 세 역할 중 그 박이 빈 박인 역할마다 hold 큐가 하나씩
      for (const rep of r.reports.slice(lock)) {
        const want = level.roles.filter((ro) => !isRequiredBeat(level, ro.id, rep.beat)).map((ro) => ro.id).sort();
        const got = rep.cueChecks.filter((c) => c.kind === 'hold').map((c) => c.roleId).sort();
        expect(got, `${rep.beat}박`).toEqual(want);
      }
    }
  });

  it('D4 두 해법은 잠금 뒤 모든 hold 큐 통과 — 역할별 최저 IoU ≥ 0.80 (여유 기록)', () => {
    const mins = (r: SimResult) => {
      const m: Record<string, number> = {};
      for (const rep of r.reports) for (const c of rep.cueChecks) if (c.kind === 'hold') m[c.roleId] = Math.min(m[c.roleId] ?? 1, ...c.ious);
      return m;
    };
    for (const [name, r] of [
      ['A', A],
      ['B', B],
    ] as const) {
      const m = mins(r);
      expect(Object.keys(m).sort(), name).toEqual(['jaw', 'tail', 'wing']);
      for (const [role, v] of Object.entries(m)) expect(v, `${name} ${role}`).toBeGreaterThanOrEqual(0.8);
      expect(r.outcome.postExitCueFailures, name).toEqual([]);
    }
    // 관측: A 턱 0.94 · 꼬리 0.90 · 날개 1.00 / B 턱 0.90 · 꼬리 0.88 · 날개 1.00
    expect(mins(B).tail!).toBeLessThan(0.9);
  });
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
