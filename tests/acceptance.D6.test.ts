/**
 * 인수 테스트 D6 — 자동으로 확인할 수 있는 부분 (SPEC "인수 테스트" 표)
 *   실행: 터치 첫 플레이
 *   합격: 탭 선택→설치와 드래그 양쪽 지원. 실패한 사람이 어느 배우·어느 박을 고칠지 화면만 보고 설명 가능한지 관찰
 * 터치 조작과 사람 관찰은 `npm run e2e`(D6-*, N-*)와 docs/QA.md §9 플레이테스트로 넘긴다.
 * 여기서는 그 바탕이 되는 두 가지를 엔진·화면 순수 함수로 고정한다.
 *  (1) 실패 패널(src/ui/diagnose.ts diagnoseFailure)이 저장 대조군마다 "누가·몇 박"을 지목하는가
 *  (2) 첫 1분 안내(리허설 1)가 정답으로 인정하는 칸(R-12.12 until.planned.cell)이 실제로 교대가 성공하는 유일한 칸인가
 */
import { describe, expect, it } from 'vitest';
import { initialState, legalActions, planIssues, simulate, type FailRecord, type LevelData, type Plan } from '../src/core/index';
import { SOLUTIONS, getLevel } from '../src/levels/index';
import { REH1_A_ITEMS, planOf, type Item } from '../src/levels/solutions';
import { diagnoseFailure } from '../src/ui/diagnose';

function diagFor(level: LevelData, plan: Plan, f: FailRecord) {
  const full = simulate(level, plan);
  return diagnoseFailure(level, f, {
    reports: full.reports,
    struct: simulate(level, plan, { judge: false }),
    plan,
    issues: planIssues(level, plan),
  });
}

/** 대조군 id → 원인 줄이 지목해야 하는 [배우 이름, 박] (관측값을 고정) */
const WANT: Record<string, Array<[string, number]>> = {
  'reh1-small-clamp': [['막내', 8]], // 8박 교대 실패(장치 IoU 0.52)
  'reh2-twice': [['막내', 4]], // 4박 노출 +10, 5박 노출 +10
  'main-late-maknae': [['막내', 21]],
  'main-umbrella': [['막내', 2]],
  'main-wrong-phase': [['막내', 8]],
  'main-no-handover': [['막내', 11]], // R-5.10 STILL_BOUND
  'main-frozen-jaw': [['막내', 8]],
  'main-double-yawn': [['막내', 3]], // R-7.4b — 46박 제자리 실패의 원인은 3박 막내의 바퀴 주기
  'main-late-dul': [['둘째', 36]],
  'main-late-mat': [['맏이', 46]],
};

describe('D6 실패 패널이 고칠 배우·박을 지목한다 — 저장 대조군 전부 (diagnoseFailure)', () => {
  const fails = SOLUTIONS.filter((s) => s.expect === 'fail');

  it('D6 대조군 목록: 실패 기대 해법 11개 모두 원인 표가 있다(main-no-latch 는 박 없는 BOW — 배우만 지목)', () => {
    expect(fails.map((s) => s.id).sort()).toEqual([...Object.keys(WANT), 'main-no-latch'].sort());
  });

  for (const sol of fails) {
    it(`D6 ${sol.id}: 첫 실패의 원인 줄 ≥ 1·고칠 것 ≥ 1, 배우 이름과 박 번호가 글자로 보인다`, () => {
      const level = getLevel(sol.levelId);
      const f = simulate(level, sol.plan).outcome.failures[0]!;
      const lines = diagFor(level, sol.plan, f);
      const seen = JSON.stringify(lines.map((l) => `${l.kind}:${l.beat ?? '-'}:${l.text}`));
      expect(lines.some((l) => l.kind === 'cause'), seen).toBe(true);
      expect(lines.some((l) => l.kind === 'fix'), seen).toBe(true);
      const names = level.actors.map((a) => a.name);
      expect(lines.some((l) => names.some((n) => l.text.includes(n))), seen).toBe(true);
      if (sol.id === 'main-no-latch') {
        expect(lines.some((l) => l.text.includes('맏이') && l.text.includes('인사 래치')), seen).toBe(true);
        return;
      }
      for (const [who, beat] of WANT[sol.id]!) {
        const hit = lines.find((l) => l.kind === 'cause' && l.beat === beat && l.text.includes(`${beat}박`) && l.text.includes(who));
        expect(hit, `${who} ${beat}박 원인 줄 — ${seen}`).toBeTruthy();
      }
      // 'N박 보기' 버튼이 생기는 줄(박 번호 있음)이 하나 이상
      expect(lines.some((l) => l.beat !== null && l.beat >= 1 && l.beat <= level.totalBeats), seen).toBe(true);
    });
  }

  it('D6 걸쇠 유지 실패(main-double-yawn) 원인 줄: 46박·턱 빈 박·제자리·가장 나쁜 자세 2/4(q1)', () => {
    const level = getLevel('main');
    const sol = SOLUTIONS.find((s) => s.id === 'main-double-yawn')!;
    const f = simulate(level, sol.plan).outcome.failures[0]!;
    const c46 = diagFor(level, sol.plan, f).find((l) => l.beat === 46)!;
    expect(c46.text).toContain('46박(턱 빈 박)');
    expect(c46.text).toContain('제자리');
    expect(c46.text).toContain('2/4');
    expect(c46.text).toContain('0.14');
  });

  it('D6 교대 없이 나가기(main-no-handover) 원인 줄: 11박 퇴장 거부 + 먼저 8박(●)에 교대 — 고칠 것은 8박', () => {
    const level = getLevel('main');
    const sol = SOLUTIONS.find((s) => s.id === 'main-no-handover')!;
    const f = simulate(level, sol.plan).outcome.failures[0]!;
    const lines = diagFor(level, sol.plan, f);
    expect(lines.find((l) => l.beat === 11)!.text).toContain('턱 역할을 쥔 채 퇴장 불가 — 먼저 8박(●)에 교대');
    expect(lines.some((l) => l.kind === 'fix' && l.beat === 8 && l.actorId === 'maknae')).toBe(true);
  });
});

describe('D6 첫 1분 안내 — 집게를 조명 쪽으로: 안내가 인정하는 칸 = 교대가 성공하는 유일한 칸 (R-12.12)', () => {
  const lv1 = getLevel('rehearsal1');

  it('D6 안내 2단계는 옮기기(shift)를 2레일·1열로만 인정하고, 기준 해법 reh1-A 의 1박 옮기기 칸과 같다', () => {
    const step = (lv1.tutorial ?? []).find((s) => s.until.kind === 'planned' && s.until.actionType === 'shift')!;
    expect(step).toBeTruthy();
    const cell = step.until.kind === 'planned' ? step.until.cell : undefined;
    expect(cell).toEqual({ r: 1, c: 0 });
    const shift1 = REH1_A_ITEMS.find(([b, , a]) => b === 1 && a.type === 'shift')!;
    expect(shift1[2].type === 'shift' && shift1[2].cell).toEqual(cell);
  });

  it('D6 1박에 고를 수 있는 옮기기 칸은 3곳(1레일·1열, 2레일·1열, 3레일·2열)이고, 그중 2레일·1열만 8박 교대·리허설 통과', () => {
    const shifts = legalActions(lv1, initialState(lv1), 'maknae', 1).filter((a) => a.type === 'shift');
    const cells = shifts.map((a) => (a.type === 'shift' ? `${a.cell.r},${a.cell.c}` : '')).sort();
    expect(cells).toEqual(['0,0', '1,0', '2,1']);
    const rows = shifts.map((a) => {
      const items = REH1_A_ITEMS.map((it): Item => (it[0] === 1 ? [1, 'maknae', a] : it));
      const r = simulate(lv1, planOf('rehearsal1', items));
      const h = r.reports[7]!.handovers[0]!;
      return { cell: a.type === 'shift' ? `${a.cell.r},${a.cell.c}` : '', success: r.outcome.success, handover: h.ok, dev: Math.min(...h.deviceIoU) };
    });
    expect(rows.filter((x) => x.success).map((x) => x.cell)).toEqual(['1,0']);
    expect(rows.filter((x) => x.handover).map((x) => x.cell)).toEqual(['1,0']);
    // 관측: 1레일·1열 장치 IoU 0.49(그림자가 너무 큼), 3레일·2열 0(창 밖), 2레일·1열 0.87
    for (const x of rows.filter((y) => y.cell !== '1,0')) expect(x.dev, x.cell).toBeLessThan(0.8);
  });
});
