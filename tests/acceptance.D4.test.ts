/**
 * 인수 테스트 D4 (SPEC "인수 테스트" 표)
 *   실행: 두 해법 재생, 잘못된 위상·인사 래치 미설치 대조
 *   합격: 두 해법은 통과, 정답 모양만 맞거나 마지막 인사를 못 하면 실패
 * "정답 모양만 맞음" = 장치 모양·칸(설치 행동)은 정답과 같고 위상·주기·연결(동력)만 틀린 변형.
 * SPEC: "타이밍·작은 턱은 거대한 몸통에 가려져 채점에서 사라지지 않게 해당 부위 큐를 따로 검사한다."
 * 3단계: 결함 F3(A 턱 바퀴 주기 2·위상 0 이 성공으로 판정)는 팀장 결정 R-7.4b(잠금 뒤 빈 박 걸쇠 유지 검사, CueCheck.kind 'hold',
 *   ious 는 q0~q3 네 값)로 해결됐다. 30변형 전부 실패해야 하고, 저장 대조군 main-double-yawn 이 그 변형이다.
 * 4단계: R-7.4b 를 잠금 전으로 확장 — 잠금 전 빈 박은 창 안 비고정 작동기가 그 박에 움직일 때만 검사, 실패는 +4 만.
 *   main-double-yawn 은 잠금 전 6·10·…·42박 +4 가 더 쌓여 의심 116 → SUSPICION 도 함께(첫 실패는 그대로 46박 POST_EXIT_CUE).
 *   R-12.6 대안 B(장치 마스크 = 신호가 연결된 비고정 작동기)는 A·B·대조군 값에 영향 없음(예비 장치가 없으므로).
 *   검수 추가(4단계): 잠금 전 타이밍 오차(main-early-double-yawn·main-flap-wing)가 몸통에 묻히지 않고 +4 로 드러나는지,
 *   main-wrong-phase 의심 208(= 4 × 52박)의 구성. 박 번호는 계획(바퀴 조정·가동 박, R-6.2 카운터)과 필수 박 잔여류에서 셈한다.
 * 5단계(검수 추가): 밸런스 관찰 R-7.6 — 최소 펄럭임 엄폐(맏이 21박 주기 2 → 25박 되돌림) 의심 16 < 정상 날개 들킴 18 < 오래 펄럭임 56.
 *   팀장 결정으로 가중치는 그대로 두고 이 대소만 고정한다(뒤집히면 알림). 재미·긴장 영향은 사람 플레이테스트(QA §10).
 */
import { describe, expect, it } from 'vitest';
import {
  CUE_IOU_MIN,
  IOU_GLOBAL_MIN,
  SUSPICION_ERROR,
  SUSPICION_EXPOSURE,
  isRequiredBeat,
  serializePlan,
  simulate,
  type Action,
  type CellRef,
  type LevelData,
  type SimResult,
  type SimState,
} from '../src/core/index';
import { SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, MAIN_B_ITEMS, VARIANTS, editItems, planOf, type Item } from '../src/levels/solutions';
import { CELLS } from '../src/levels/stage';
import { holdOracle } from './fixtures/holdOracle';

const level = getLevel('main');
const run = (items: Item[]): SimResult => simulate(level, planOf('main', items));
const A = run(MAIN_A_ITEMS);
const B = run(MAIN_B_ITEMS);
const ACTORS = ['maknae', 'dul', 'mat'];
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const errBeats = (r: SimResult) => r.reports.filter((x) => x.errorAdded > 0).map((x) => x.beat);
const holdFailBeats = (r: SimResult, roleId?: string) =>
  r.reports.filter((x) => x.cueChecks.some((c) => c.kind === 'hold' && (!roleId || c.roleId === roleId) && !c.ok)).map((x) => x.beat);
const union = (...xs: number[][]) => [...new Set(xs.flat())].sort((a, b) => a - b);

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
    /** 그 역할의 걸쇠 유지 검사(R-7.4b: 잠금 뒤 빈 박 + 잠금 전 창 안 장치가 움직인 빈 박) IoU 최솟값 — 0.80 미만이면 +4, 잠금 뒤면 POST_EXIT_CUE */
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

  it('D4 잘못된 위상 의심 208 = 4 × 52박: A 의 꼬리 5·7박 + 턱 필수 박 큐 실패 12~108박(25) + 잠금 전 턱 빈 박 걸쇠 유지 실패 7~107박(26, R-7.4b 확장). 첫 실패는 그대로 20박 MISSED_BUS', () => {
    const r = runCached('main-wrong-phase', VARIANTS.wrongPhase);
    // 근거(R-6.2·6.3): 턱 바퀴 5박 가동 → 6박부터 카운터 c = (n + 1) mod 4, 못은 c = 0(A 의 위상 0 이 n ≡ 0 에 하품하는 자리)에 발화
    //   → n ≡ 3 (mod 4) 박마다 하품. 턱 필수 박은 n ≡ 0 이므로 하품 박은 모두 턱 빈 박.
    const yawn = range(6, level.totalBeats).filter((n) => (n + 1) % 4 === 0);
    expect([yawn[0], yawn[yawn.length - 1], yawn.length]).toEqual([7, 107, 26]);
    for (const n of yawn) expect(isRequiredBeat(level, 'jaw', n), `${n}박`).toBe(false);
    // 교대 실패로 아무도 못 나가 무대가 끝까지 잠기지 않음 → 모든 박이 '잠금 전': 걸쇠 유지 실패는 +4 만, POST_EXIT_CUE 없음
    expect(r.outcome.lastExitBeat).toBeNull();
    expect(r.outcome.postExitCueFailures).toEqual([]);
    expect(holdFailBeats(r, 'jaw')).toEqual(yawn);
    for (const n of yawn) expect(r.reports[n - 1]!.failures.filter((f) => f.reason === 'POST_EXIT_CUE'), `${n}박`).toEqual([]);
    // 턱을 쥔 채 통로(10박 이동)에 갇힌 막내는 12박부터 필수 박 연기를 못 함 → 턱 필수 박 큐 실패(4·8박은 자리에서 수동 연기로 충족)
    const reqJaw = r.reports.filter((x) => x.cueChecks.some((c) => c.kind !== 'hold' && c.roleId === 'jaw' && !c.ok)).map((x) => x.beat);
    expect(reqJaw).toEqual(range(12, 108).filter((n) => n % 4 === 0));
    const aErr = errBeats(A);
    expect(aErr).toEqual([5, 7]); // A 의 기본 오차: 꼬리 필수 큐
    const want = union(aErr, yawn, reqJaw);
    expect(errBeats(r)).toEqual(want);
    expect(want.length).toBe(52); // 7박은 A 의 꼬리 오차와 겹쳐 한 번만 +4
    expect(r.outcome.suspicionFinal).toBe(SUSPICION_ERROR * want.length);
    expect(r.outcome.suspicionFinal).toBe(208);
    // 3단계 규칙(잠금 뒤에만 걸쇠 유지 검사)이었다면 4 × |{5,7} ∪ 필수 박 25개| = 108 — 차이 100 = 잠금 전 걸쇠 유지 11~107박 25개
    expect(SUSPICION_ERROR * union(aErr, reqJaw).length).toBe(108);
    const first = r.outcome.failures[0]!;
    expect([first.beat, first.reason]).toEqual([20, 'MISSED_BUS']);
    expect(new Set(r.outcome.failures.map((f) => f.reason))).toEqual(new Set(['MISSED_BUS', 'SUSPICION']));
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

  it('D4 30변형 전부 실패(성공 0) — F3 해결 확인. 주기 2·위상 0(턱)은 필수 박·교대가 모두 맞아도 잠금 뒤 46박 걸쇠 유지로 실패(+ 누적 의심)', () => {
    const rows = variants.map((v) => ({ name: v.name, ...summary(runCached(v.name, v.items), v.roleId) }));
    expect(rows.filter((r) => r.success).map((r) => r.name)).toEqual([]);
    const f3 = rows.find((r) => r.name.startsWith('A 턱 바퀴 주기 2·위상 0'))!;
    expect(f3, '변형 이름').toBeTruthy();
    expect(f3.reasons).toEqual(['POST_EXIT_CUE', 'SUSPICION']); // 4단계: 잠금 전 빈 박 +4 누적으로 의심 116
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
 * R-7.4b(팀장 결정, 4단계 확장): 역할의 빈 박에는 q0~q3 모두 holdIoU(장치 마스크 작동기 ∪ 역할 소품 ∩ W vs 부위 목표 ∩ W) ≥ 0.80.
 *  - 잠금 뒤(n > lastExitBeat): 모든 빈 박 검사, 실패 = 오차(+4)와 POST_EXIT_CUE.
 *  - 잠금 전: 고정물 아닌 작동기가 그 박에 움직이고(직전 박 끝 자세와 다름) 그림자가 부위 창에 닿는 빈 박만, 실패 = 오차(+4)만.
 * BeatReport.cueChecks 에 kind 'hold'(ious = q0~q3 네 값), 필수 박 큐는 kind 'required'(ious = 지정 서브포즈 순).
 */
describe('D4 걸쇠 유지 대조군 — 엉뚱한 박에 하품하는 턱(main-double-yawn)은 실패, 두 해법은 빈 박에 제자리를 지킴 (R-7.4b)', () => {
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

  it('D4 대조군의 POST_EXIT_CUE 박 = 잠금 뒤 턱 빈 박 중 집게가 움직이는 46·50·…·110박(n≡2 mod 4) 17개, 첫 실패 46박', () => {
    // 근거: 턱 바퀴 5박 가동(6박부터)·주기 2·위상 0 → 짝수 박마다 하품. 턱 필수 박 n≡0(mod 4) → 빈 박 하품은 n≡2.
    const want: number[] = [];
    for (let n = 44; n <= level.totalBeats; n++) if (n % 2 === 0 && !isRequiredBeat(level, 'jaw', n)) want.push(n);
    expect(DY.outcome.postExitCueFailures).toEqual(want);
    expect(want.length).toBe(17);
    expect(want[0]).toBe(46);
    expect(want[want.length - 1]).toBe(110);
    const f = DY.outcome.failures[0]!;
    expect([f.beat, f.reason]).toEqual([46, 'POST_EXIT_CUE']);
    expect(DY.outcome.success).toBe(false);
  });

  it('D4 대조군 잠금 전: 6·10·…·42박(n≡2, 10개) 턱 걸쇠 유지 실패 → +4 만(그 박에 실패 기록 없음)', () => {
    const want: number[] = [];
    for (let n = 6; n <= DY.outcome.lastExitBeat!; n++) if (n % 2 === 0 && !isRequiredBeat(level, 'jaw', n)) want.push(n);
    expect(want).toEqual([6, 10, 14, 18, 22, 26, 30, 34, 38, 42]);
    const pre = DY.reports
      .filter((x) => x.beat <= DY.outcome.lastExitBeat! && x.cueChecks.some((c) => c.kind === 'hold' && !c.ok))
      .map((x) => x.beat);
    expect(pre).toEqual(want);
    for (const n of want) {
      expect(DY.reports[n - 1]!.errorAdded, `${n}박`).toBe(4);
      expect(DY.reports[n - 1]!.failures, `${n}박`).toEqual([]);
    }
  });

  it('D4 대조군 실패 사유 = {POST_EXIT_CUE, SUSPICION}: 의심 116 = 8 + 4×(10+17), 한도 100 은 94박에 도달', () => {
    expect(new Set(DY.outcome.failures.map((x) => x.reason))).toEqual(new Set(['POST_EXIT_CUE', 'SUSPICION']));
    // A 의 기본 오차 8(5·7박 꼬리 필수 큐) + 잠금 전 걸쇠 유지 10박 + 잠금 뒤 17박
    expect(A.outcome.suspicionFinal).toBe(8);
    expect(DY.outcome.suspicionFinal).toBe(8 + 4 * (10 + 17));
    expect(DY.outcome.suspicionFinal).toBe(116);
    // 잠금(43박) 때 의심 48 → 잠금 뒤 4씩: 48 + 4k ≥ 100 ⇔ k ≥ 13 → 13번째 잠금 뒤 실패 박 = 46 + 4×12 = 94
    expect(DY.reports[42]!.suspicionAfter).toBe(48);
    const sus = DY.outcome.failures.filter((x) => x.reason === 'SUSPICION');
    expect(sus.map((x) => x.beat)).toEqual([94]);
    expect(DY.outcome.postExitCueFailures[12]).toBe(94);
  });

  it('D4 hold 큐는 빈 박에만 — 잠금 뒤 모든 빈 박, 잠금 전에는 창 안 장치가 움직인 빈 박(A·B 0개, 대조군 턱 n≡2 10개). 필수 박 큐는 kind required·ious 길이 = 지정 서브포즈 수', () => {
    const plans = new Map<SimResult, ReturnType<typeof planOf>>([
      [A, planOf('main', MAIN_A_ITEMS)],
      [B, planOf('main', MAIN_B_ITEMS)],
      [DY, planOf('main', VARIANTS.doubleYawn)],
    ]);
    for (const r of [A, B, DY]) {
      const lock = r.outcome.lastExitBeat!;
      const preLock: string[] = [];
      for (const rep of r.reports) {
        for (const c of rep.cueChecks) {
          const role = level.roles.find((x) => x.id === c.roleId)!;
          if (c.kind === 'hold') {
            expect(isRequiredBeat(level, c.roleId, rep.beat), `${rep.beat}박 ${c.roleId}`).toBe(false);
            expect(c.ious.length).toBe(4);
            if (rep.beat <= lock) preLock.push(`${rep.beat}:${c.roleId}`);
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
      // 잠금 전 hold 기록 = 독립 판정기(창 안 비고정 작동기가 직전 박 끝 자세와 다르게 움직인 빈 박)
      const plan = plans.get(r)!;
      const oracle: string[] = [];
      for (let n = 1; n <= lock; n++) for (const h of holdOracle(level, plan, r, n)) oracle.push(`${n}:${h.roleId}`);
      expect(preLock).toEqual(oracle);
      if (r === DY) expect(preLock).toEqual([6, 10, 14, 18, 22, 26, 30, 34, 38, 42].map((n) => `${n}:jaw`));
      else expect(preLock).toEqual([]);
    }
  });

  it('D4 두 해법은 모든 hold 큐 통과(잠금 전 기록 0, 잠금 뒤 전부 ≥ 0.80) — 역할별 최저 IoU (여유 기록)', () => {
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

/**
 * SPEC: "타이밍·작은 턱은 거대한 몸통에 가려져 채점에서 사라지지 않게 해당 부위 큐를 따로 검사한다."
 * 4단계(R-7.4b 잠금 전 확장): 잠금 전 빈 박에 창 안 장치가 움직이면 걸쇠 유지 검사 — 실패는 +4 만(POST_EXIT_CUE 아님).
 * 두 저장 대조군은 '통과'하지만 엉뚱한 박의 움직임이 박마다 +4 로 의심에 남는다(전체 IoU 만 보면 0.90 이상이라 사라졌을 값).
 */
describe('D4 잠금 전 타이밍 오차는 몸통에 묻히지 않고 +4 로 드러난다 — main-early-double-yawn·main-flap-wing (R-7.4b 확장)', () => {
  const CASES = [
    {
      id: 'main-early-double-yawn',
      items: VARIANTS.earlyDoubleYawn,
      roleId: 'jaw',
      // 3박 턱 바퀴 주기 2·위상 0, 5박 가동(6박부터) → 짝수 박마다 하품, 24박 둘째가 주기 4·위상 0 으로 고침(25박부터)
      //   → 6~24박 짝수 박 중 턱 빈 박(n ≢ 0 mod 4)
      beats: range(6, 24).filter((n) => n % 2 === 0 && !isRequiredBeat(level, 'jaw', n)),
      want: [6, 10, 14, 18, 22],
      fixedFrom: 25,
      susp: 28,
    },
    {
      id: 'main-flap-wing',
      items: VARIANTS.flapWing,
      roleId: 'wing',
      // 5박 날개 바퀴 주기 2·위상 0, 9박 가동(10박부터) → 쌍못이 매 박 발화해 매 박 펄럭임, 33박 주기 4·위상 2 로 고침(34박부터)
      //   → 10~33박 중 날개 빈 박(필수 박 n ≡ 2,3 mod 4 가 아닌 박)
      beats: range(10, 33).filter((n) => !isRequiredBeat(level, 'wing', n)),
      want: [12, 13, 16, 17, 20, 21, 24, 25, 28, 29, 32, 33],
      fixedFrom: 34,
      susp: 56,
    },
  ];

  for (const c of CASES) {
    it(`D4 ${c.id}: 잠금 전 ${c.roleId} 빈 박 ${c.want.length}개 — 전체 IoU ≥ 0.90(몸통에 묻힘)인데 걸쇠 유지 실패 → 박마다 +4, 실패 기록 없이 통과(의심 ${c.susp})`, () => {
      const r = runCached(c.id, c.items);
      expect(serializePlan(planOf('main', c.items))).toBe(serializePlan(SOLUTIONS.find((x) => x.id === c.id)!.plan));
      expect(c.beats).toEqual(c.want);
      expect(r.outcome.success).toBe(true);
      expect(r.outcome.failures).toEqual([]);
      expect(r.outcome.postExitCueFailures).toEqual([]);
      const lock = r.outcome.lastExitBeat!;
      expect(lock).toBe(43);
      for (const n of c.beats) {
        const rep = r.reports[n - 1]!;
        expect(r.states[n - 1]!.locked, `${n}박 시작 잠금`).toBe(false);
        expect(rep.minIoU, `${n}박 전체 IoU`).toBeGreaterThanOrEqual(IOU_GLOBAL_MIN); // 전체 IoU 만으로는 +4 가 붙지 않는 박
        const h = rep.cueChecks.find((x) => x.kind === 'hold' && x.roleId === c.roleId);
        expect(h, `${n}박 hold 큐`).toBeTruthy();
        expect(h!.ok).toBe(false);
        expect(h!.ious.length).toBe(4);
        expect(Math.min(...h!.ious)).toBeLessThan(CUE_IOU_MIN);
        expect(rep.errorAdded, `${n}박`).toBe(SUSPICION_ERROR);
        expect(rep.failures, `${n}박`).toEqual([]); // 잠금 전 → +4 만
      }
      // 걸쇠 유지 실패 = 그 박들뿐, +4 박 = A 의 5·7박(꼬리 필수 큐) + 그 박들
      expect(holdFailBeats(r)).toEqual(c.beats);
      expect(errBeats(r)).toEqual(union(errBeats(A), c.beats));
      expect(r.outcome.suspicionFinal).toBe(A.outcome.suspicionFinal + SUSPICION_ERROR * c.beats.length);
      expect(r.outcome.suspicionFinal).toBe(c.susp);
    });

    it(`D4 ${c.id}: 고친 박(${c.fixedFrom}박)부터 잠금까지는 빈 박에 움직이지 않아 걸쇠 유지 기록·오차 0 — 정상 장치에는 벌점이 붙지 않음`, () => {
      const r = runCached(c.id, c.items);
      for (const n of range(c.fixedFrom, r.outcome.lastExitBeat!)) {
        expect(r.reports[n - 1]!.cueChecks.filter((x) => x.kind === 'hold'), `${n}박`).toEqual([]);
        expect(r.reports[n - 1]!.errorAdded, `${n}박`).toBe(0);
      }
    });
  }

  it('D4 펄럭임 엄폐는 공짜가 아니다: 둘째가 날개 쉬는 24·25박에 나갈 때 펄럭임이 가려 노출 +10 은 없지만(0.10 이하) 의심 56 — 정상 날개로 같은 박에 나가면 노출 +10 한 번, 의심 18', () => {
    const fw = runCached('main-flap-wing', VARIANTS.flapWing);
    expect(fw.outcome.exitBeats.dul).toBe(25);
    expect(fw.reports[23]!.maxExposure).toBeLessThanOrEqual(0.1);
    expect(fw.reports[23]!.exposureAdded).toBe(0);
    const walk = (cell: CellRef): Action => ({ type: 'move', path: [{ r: cell.r, c: cell.c }], gait: 'walk' });
    const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
    const normal = runCached(
      'A-dul-24-25',
      editItems(MAIN_A_ITEMS, [[26, 'dul'], [27, 'dul']], [[24, 'dul', walk(CELLS.pass)], [25, 'dul', walkOut]]),
    );
    expect(normal.outcome.success).toBe(true);
    expect(normal.reports[23]!.exposureAdded).toBe(SUSPICION_EXPOSURE);
    expect(normal.reports[23]!.exposedActors).toEqual(['dul']);
    expect(holdFailBeats(normal)).toEqual([]);
    expect(normal.outcome.suspicionFinal).toBe(A.outcome.suspicionFinal + SUSPICION_EXPOSURE);
    expect(fw.outcome.suspicionFinal).toBeGreaterThan(normal.outcome.suspicionFinal);
  });

  it('D4 (5단계 밸런스 관찰, R-7.6) 최소 펄럭임 엄폐: 맏이가 21박에 날개 바퀴 주기 2·위상 0, 25박에 주기 4·위상 2 로 되돌림 → 더 펄럭이는 날개 빈 박은 24·25박 둘뿐 → 의심 16 < 정상 날개 들킴 18 < 오래 펄럭임 56', () => {
    // 계획에서 셈(R-6.2 c = (n + phase) mod period, 쌍못 pins [0,1], 조정은 다음 박부터 효력):
    //   22~25박은 주기 2·위상 0 → 매 박 발화, 정상(주기 4·위상 2)은 n ≡ 2,3 (mod 4)만 → 더 발화하는 박 = 24·25 = 날개 빈 박
    const pins = (level.tools.find((t) => t.id === 'wingNail') as { pins: number[] }).pins;
    const fires = (period: number, phase: number, n: number) => pins.map((p) => p % period).includes((n + phase) % period);
    const extra = range(22, 25).filter((n) => fires(2, 0, n) && !fires(4, 2, n));
    expect(extra).toEqual([24, 25]);
    for (const n of extra) expect(isRequiredBeat(level, 'wing', n), `${n}박`).toBe(false);
    const walk = (cell: CellRef): Action => ({ type: 'move', path: [{ r: cell.r, c: cell.c }], gait: 'walk' });
    const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
    const exit2425 = editItems(MAIN_A_ITEMS, [[26, 'dul'], [27, 'dul']], [[24, 'dul', walk(CELLS.pass)], [25, 'dul', walkOut]]);
    const mini = runCached(
      'miniflap',
      editItems(exit2425, [], [
        [21, 'mat', { type: 'tune', wheel: 'wingWheel', period: 2, phase: 0 }],
        [25, 'mat', { type: 'tune', wheel: 'wingWheel', period: 4, phase: 2 }],
      ]),
    );
    const normal = runCached('A-dul-24-25', exit2425);
    expect(mini.outcome.success).toBe(true);
    expect(mini.outcome.failures).toEqual([]);
    expect(mini.outcome.exitBeats.dul).toBe(25);
    // 24박: 올라간 날개가 통로의 둘째를 가려 노출 +10 없음 — 대신 24·25박 날개 걸쇠 유지 실패(잠금 전 → +4 만)
    expect(mini.reports[23]!.maxExposure).toBeLessThanOrEqual(0.1);
    expect(mini.reports.filter((x) => x.exposureAdded > 0)).toEqual([]);
    expect(holdFailBeats(mini, 'wing')).toEqual(extra);
    for (const n of extra) {
      const h = mini.reports[n - 1]!.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'wing')!;
      expect(h.ok, `${n}박`).toBe(false);
      expect(h.moved, `${n}박 — 그 박에 날개가 움직임`).toBe(true);
      expect(mini.reports[n - 1]!.failures, `${n}박 — 잠금(43박) 전`).toEqual([]);
    }
    expect(errBeats(mini)).toEqual(union(errBeats(A), extra));
    expect(mini.outcome.suspicionFinal).toBe(A.outcome.suspicionFinal + SUSPICION_ERROR * extra.length);
    expect(mini.outcome.suspicionFinal).toBe(16);
    expect(normal.outcome.suspicionFinal).toBe(18);
    expect(runCached('main-flap-wing', VARIANTS.flapWing).outcome.suspicionFinal).toBe(56);
    // 팀장 결정(R-7.6): 가중치는 원 요구 값 — 두 실수의 차이 2 는 사람 플레이테스트에서 관찰(QA §10)
    expect(normal.outcome.suspicionFinal - mini.outcome.suspicionFinal).toBe(SUSPICION_EXPOSURE - 2 * SUSPICION_ERROR);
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
