/**
 * 인수 테스트 D6 — 자동으로 확인할 수 있는 부분 (SPEC "인수 테스트" 표)
 *   실행: 터치 첫 플레이
 *   합격: 탭 선택→설치와 드래그 양쪽 지원. 실패한 사람이 어느 배우·어느 박을 고칠지 화면만 보고 설명 가능한지 관찰
 * 터치 조작과 사람 관찰은 `npm run e2e`(D6-*, N-*)와 docs/QA.md §9 플레이테스트로 넘긴다.
 * 여기서는 그 바탕이 되는 두 가지를 엔진·화면 순수 함수로 고정한다.
 *  (1) 실패 패널(src/ui/diagnose.ts diagnoseFailure)이 저장 대조군마다 "누가·몇 박"을 지목하는가
 *  (2) 첫 1분 안내(리허설 1)가 정답으로 인정하는 칸(R-12.12 until.planned.cell)이 실제로 교대가 성공하는 유일한 칸인가
 *  5단계(검수 추가): O-12 — 잠금 뒤 '멈춘 채 틀린 자세'(CueCheck.moved=false)의 원인을 바퀴 정지·재가동 박의 배우로 짚는가,
 *   O-9 — 교대 실패 꼬리가 장치 마스크에서 빠진 예비 장치를 짚지 않고 가동 중인 장치의 주기·위상·자리를 처방하는가
 *  6단계(검수 추가): D2 — 지목 반례 M1·M2·M3 에서 첫 지목이 '교대 뒤 꼬리 큐 첫 실패 박 F 이전 마지막 꼬리 장치 행동'인가,
 *   D1 — 못을 엉뚱한 장치에 건 T1 에서 꼬리가 가동 중인 장치와 연결 안 된 장치를 함께 짚는가(경계 IoU ≥ 0.05 는 a 생략)
 */
import { describe, expect, it } from 'vitest';
import { initialState, legalActions, planIssues, simulate, type Action, type FailRecord, type LevelData, type Plan } from '../src/core/index';
import { SOLUTIONS, getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, REH1_A_ITEMS, VARIANTS, editItems, planOf, type Item } from '../src/levels/solutions';
import { CELLS } from '../src/levels/stage';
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

  // 5단계(O-12): 잠금 뒤 제자리 실패가 '움직임'이 아니라 '멈춰 있음'(CueCheck.moved=false)일 때, 원인을 바퀴 정지·재가동 박의 그 배우로 짚는가
  it('D6 (O-12) A + 둘째 30박 꼬리 바퀴 정지·32박 재가동·34·35박 퇴장: 44박(꼬리 빈 박) 멈춘 채 틀린 자세 — 원인 30·32박 둘째, 고칠 것 첫 줄 30박 둘째', () => {
    const level = getLevel('main');
    const walk: Action = { type: 'move', path: [{ r: CELLS.pass.r, c: CELLS.pass.c }], gait: 'walk' };
    const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
    const items = editItems(
      MAIN_A_ITEMS,
      [[26, 'dul'], [27, 'dul']],
      [
        [30, 'dul', { type: 'stop', wheel: 'tailWheel' }],
        [32, 'dul', { type: 'start', wheel: 'tailWheel' }],
        [34, 'dul', walk],
        [35, 'dul', walkOut],
      ],
    );
    const plan = planOf('main', items);
    const r = simulate(level, plan);
    // 계획에서 셈: 둘째 35박 탑승(마감 35), 맏이 43박 → 잠금 43박. 44박은 잠금 뒤 첫 꼬리 빈 박
    expect(r.outcome.exitBeats.dul).toBe(35);
    expect(r.outcome.lastExitBeat).toBe(43);
    const f = r.outcome.failures[0]!;
    expect(`${f.beat}박 ${f.reason} ${f.roleId}`).toBe('44박 POST_EXIT_CUE tail');
    const hold = r.reports[43]!.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'tail')!;
    expect(hold.ok).toBe(false);
    expect(hold.moved).toBe(false);
    expect(r.states[43]!.actuators.tailArm!.p).toBe(r.states[44]!.actuators.tailArm!.p); // 44박에 꼬리 회전팔이 움직이지 않음
    expect(f.message).toContain('꼬리 장치가 직전 자세와 다른 자세로 멈춰 있음');
    expect(f.message).not.toContain('엉뚱한 박에 움직');
    const lines = diagFor(level, plan, f);
    const seen = JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`));
    expect(lines.find((l) => l.kind === 'cause' && l.beat === 44)?.text, seen).toContain('움직임 없이 직전 자세와 다른 자세로 멈춰 있음');
    expect(lines.some((l) => l.kind === 'cause' && l.beat === 30 && l.actorId === 'dul' && l.text.includes('30박 둘째: 꼬리 바퀴 정지')), seen).toBe(true);
    expect(lines.some((l) => l.kind === 'cause' && l.beat === 32 && l.actorId === 'dul' && l.text.includes('32박 둘째: 꼬리 바퀴 재가동')), seen).toBe(true);
    const fix = lines.find((l) => l.kind === 'fix')!;
    expect([fix.actorId, fix.beat], seen).toEqual(['dul', 30]);
    expect(fix.text).toContain('30박 정지·32박 재가동을 빼거나 바퀴 위상을 다시 맞추기');
  });

  // 5단계(O-9): 교대 실패 꼬리가 장치 마스크에서 이미 빠진 예비 장치를 짚지 않고, 실제 원인(가동 중인 집게의 위상)을 처방하는가
  it('D6 (O-9) 잘못된 위상 + 6박 예비 턱 부채(연결 안 함): 8박 교대 실패 꼬리 = 가동 중인 빨래집게(2레일·1열)만, 처방 = 주기·위상·자리(못·캠 없음) — 7박 막내', () => {
    const level = getLevel('main');
    const items = editItems(VARIANTS.wrongPhase, [], [[6, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.jawCanon }]]);
    const plan = planOf('main', items);
    const r = simulate(level, plan);
    expect(r.reports[5]!.actions.find((a) => a.actorId === 'maknae')).toMatchObject({ ok: true, action: { type: 'install', tool: 'jawFan' } });
    const h8 = r.reports[7]!.handovers[0]!;
    expect(h8.ok).toBe(false);
    const TAIL = '턱: 장치 그림자 q1 IoU 0.13 < 0.80 · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열) — 바퀴 주기·위상·장치 자리 확인';
    expect(h8.reason).toBe(TAIL);
    // 예비 부채가 없는 저장 대조군 main-wrong-phase 와 글자까지 같다(예비 장치는 원인이 아님)
    expect(simulate(level, planOf('main', VARIANTS.wrongPhase)).reports[7]!.handovers[0]!.reason).toBe(TAIL);
    const f = r.outcome.failures[0]!;
    expect(`${f.beat}박 ${f.reason}`).toBe('20박 MISSED_BUS');
    const lines = diagFor(level, plan, f);
    const seen = JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`));
    const c8 = lines.find((l) => l.kind === 'cause' && l.beat === 8)!;
    expect(c8.text, seen).toContain(TAIL);
    expect(c8.text).not.toMatch(/턱 부채|연결 안 된/);
    const fix7 = lines.find((l) => l.kind === 'fix' && l.beat === 7)!;
    expect(fix7.actorId, seen).toBe('maknae');
    expect(fix7.text).toContain('교대 전 박에 빨래집게(2레일·1열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인');
    expect(lines.some((l) => l.text.includes('못·캠')), seen).toBe(false);
  });

  // 6단계(D2): 잠금 뒤 '멈춘 채 틀린 자세'의 지목 기준 — 교대 박 뒤 그 역할 부위 큐가 처음 실패한 박 F 이전(박 < F)의
  // 마지막 장치·바퀴 행동을 첫 지목으로. 계획은 검토관 반례(M1·M2·M3)를 여기서 다시 적고, F·지목 박은 규칙에서 손으로 셈한다.
  //  꼬리: 필수 박 = 홀수 박(R-4.4), 해법 A 꼬리 바퀴 주기 2·위상 0, 꼬리 못 핀 1 → (n + 위상) mod 주기 = 1 인 박에 발화(R-6.2·R-6.3).
  //  조정·정지·재가동은 다음 박부터(R-5.9), 옮기기는 박 끝에 적용(R-12.1).
  //  M1 24박 주기 4·위상 0 → 25박부터 n mod 4 = 1 에만 발화: 25 발화, 27(27 mod 4 = 3) 발화 없음 → F = 27, 첫 지목 24박 조정(28박 되돌림은 F 뒤)
  //  M2 M1 + 31박 정지·32박 재가동 → F 는 그대로 27, 31·32박은 F 뒤라 지목하지 않음
  //  M3 22박 꼬리 회전팔 옮기기 → 23박(●)부터 다른 칸에서 토글 → F = 23, 첫 지목 22박 옮기기(교대 전 조립 2·4·6·8박이 아님)
  it('D6 (O-12 지목 반례 M1·M2·M3) 44박 멈춘 채 틀린 자세 — 첫 지목 = 교대 뒤 꼬리 큐 첫 실패 박 F 이전 마지막 꼬리 장치 행동(M1·M2 24박 조정, M3 22박 옮기기)', () => {
    const level = getLevel('main');
    const walk: Action = { type: 'move', path: [{ r: CELLS.pass.r, c: CELLS.pass.c }], gait: 'walk' };
    const walkOut: Action = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
    const late: Item[] = [
      [34, 'dul', walk],
      [35, 'dul', walkOut],
    ];
    const tune = (period: number, phase: number): Action => ({ type: 'tune', wheel: 'tailWheel', period, phase });
    const m1 = editItems(MAIN_A_ITEMS, [[26, 'dul'], [27, 'dul']], [[24, 'dul', tune(4, 0)], [28, 'dul', tune(2, 0)], ...late]);
    const cases: Array<{ id: string; items: Item[]; F: number; first: number; never: number[] }> = [
      { id: 'M1', items: m1, F: 27, first: 24, never: [] },
      { id: 'M2', items: [...m1, [31, 'dul', { type: 'stop', wheel: 'tailWheel' }], [32, 'dul', { type: 'start', wheel: 'tailWheel' }]], F: 27, first: 24, never: [31, 32] },
      ...([
        ['M3a', { r: 1, c: 4 }],
        ['M3b', { r: 2, c: 4 }],
        ['M3c', { r: 0, c: 3 }],
      ] as const).map(([id, cell]) => ({
        id,
        items: editItems(MAIN_A_ITEMS, [], [[22, 'dul', { type: 'shift', actuator: 'tailArm', cell: { r: cell.r, c: cell.c } }]]),
        F: 23,
        first: 22,
        never: [] as number[],
      })),
    ];
    for (const c of cases) {
      const plan = planOf('main', c.items);
      const r = simulate(level, plan);
      const rejected = r.reports.flatMap((rep) => rep.actions.filter((a) => !a.ok && !a.auto).map((a) => `${rep.beat}:${a.actorId}:${a.action.type}`));
      expect(rejected, c.id).toEqual([]);
      expect(r.reports[18]!.handovers.find((h) => h.actorId === 'dul')?.ok, c.id).toBe(true);
      const f = r.outcome.failures[0]!;
      expect(`${f.beat}박 ${f.reason} ${f.roleId}`, c.id).toBe('44박 POST_EXIT_CUE tail');
      expect(r.reports[43]!.cueChecks.find((x) => x.kind === 'hold' && x.roleId === 'tail')?.moved, c.id).toBe(false);
      // F: 19박 교대 뒤 꼬리 큐(필수·걸쇠 유지)가 처음 실패한 박 — 손 셈과 엔진 보고서가 같은가
      const F = r.reports.find((rep) => rep.beat > 19 && rep.cueChecks.some((x) => x.roleId === 'tail' && !x.ok))?.beat;
      expect(F, c.id).toBe(c.F);
      const lines = diagFor(level, plan, f);
      const seen = `${c.id} ${JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`))}`;
      const ptr = lines.filter((l) => l.kind === 'cause' && l.beat !== 44);
      expect([ptr[0]?.actorId, ptr[0]?.beat], seen).toEqual(['dul', c.first]);
      expect(ptr[0]!.text, seen).toContain(`그 뒤 ${c.F}박(●) 꼬리 큐부터 어긋남`);
      const fix = lines.find((l) => l.kind === 'fix')!;
      expect([fix.actorId, fix.beat], seen).toEqual(['dul', c.first]);
      for (const n of c.never) expect(lines.some((l) => l.beat === n || l.text.includes(`${n}박`)), `${seen} — ${n}박 지목 없어야 함`).toBe(false);
    }
  });

  // 6단계(D1): 교대 장치 IoU(연결 장치 합집합)가 모든 지정 서브포즈에서 0.05 미만이면 '가동 중인 …'(c) 뒤에 '연결 안 된 …'(a)도 짚는다.
  //  T1: 막내 1박 빨래집게 2레일·1열(맞는 자리), 2박 턱 부채 2레일·2열(엉뚱한 자리), 3박 못 턱 바퀴 → 턱 부채, 5박 주기 4·위상 0, 6박 가동.
  //   턱 바퀴는 7박부터 돌고 8박 = (8 + 0) mod 4 = 0 → 못 발화, 부채가 열리지만 그림자가 턱 창 밖 → 장치 IoU 0/0.
  //  경계: 집게를 3레일·1열에 둔 채 못으로 연결, 예비 턱 부채 2레일·1열(연결 안 함), 위상 1 → 8박 (8 + 1) mod 4 = 1 이라 발화 없음 → 집게가 닫힌 채
  //   장치 IoU 가 0.80 미만이지만 0.05 이상 → a 생략(지금처럼).
  it('D6 (O-9 반례 T1) 못을 엉뚱한 장치에 건 교대 실패 — 꼬리에 가동 중인 턱 부채와 연결 안 된 빨래집게를 함께, 고칠 것 3박 막내 못 옮겨 걸기 / 경계(IoU ≥ 0.05)는 a 생략', () => {
    const level = getLevel('main');
    const setup: Array<[number, string]> = [
      [1, 'maknae'],
      [2, 'maknae'],
      [3, 'maknae'],
      [5, 'maknae'],
    ];
    const t1 = planOf(
      'main',
      editItems(MAIN_A_ITEMS, setup, [
        [1, 'maknae', { type: 'install', tool: 'clamp', cell: CELLS.clampRight }],
        [2, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 1, c: 1 } }],
        [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'jawFan' }],
        [5, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
        [6, 'maknae', { type: 'start', wheel: 'jawWheel' }],
      ]),
    );
    const r = simulate(level, t1);
    for (const n of [1, 2, 3, 5, 6]) expect(r.reports[n - 1]!.actions.find((a) => a.actorId === 'maknae')?.ok, `${n}박`).toBe(true);
    const h8 = r.reports[7]!.handovers[0]!;
    expect(h8.ok).toBe(false);
    expect(Math.max(...h8.deviceIoU)).toBeLessThan(0.05);
    const T1_TAIL =
      ' · 턱 창 안 장치: 가동 중인 턱 부채(2레일·2열), 연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결';
    expect((h8.reason ?? '').endsWith(T1_TAIL), h8.reason).toBe(true);
    const f = r.outcome.failures[0]!;
    expect(`${f.beat}박 ${f.reason}`).toBe('20박 MISSED_BUS');
    const lines = diagFor(level, t1, f);
    const seen = JSON.stringify(lines.map((l) => `${l.kind}:${l.actorId ?? '-'}:${l.beat ?? '-'}:${l.text}`));
    expect(lines.find((l) => l.kind === 'cause' && l.beat === 8)?.text, seen).toContain(T1_TAIL);
    expect(lines.some((l) => l.kind === 'cause' && l.beat === 3 && l.actorId === 'maknae'), seen).toBe(true);
    const fix = lines.find((l) => l.kind === 'fix')!;
    expect([fix.actorId, fix.beat], seen).toEqual(['maknae', 3]);
    expect(fix.text, seen).toContain('빨래집게(2레일·1열))로 옮겨 걸기');

    const edge = planOf(
      'main',
      editItems(MAIN_A_ITEMS, setup, [
        [1, 'maknae', { type: 'install', tool: 'jawFan', cell: CELLS.clampRight }],
        [2, 'maknae', { type: 'install', tool: 'clamp', cell: CELLS.jawCanon }],
        [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }],
        [5, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 1 }],
        [6, 'maknae', { type: 'start', wheel: 'jawWheel' }],
      ]),
    );
    const re = simulate(level, edge);
    const e8 = re.reports[7]!.handovers[0]!;
    expect(e8.ok).toBe(false);
    expect(Math.min(...e8.deviceIoU)).toBeGreaterThanOrEqual(0.05);
    expect(Math.max(...e8.deviceIoU)).toBeLessThan(0.8);
    expect(e8.reason).toContain('· 턱 창 안 장치: 가동 중인 빨래집게(3레일·1열) — 바퀴 주기·위상·장치 자리 확인');
    expect(e8.reason).not.toMatch(/연결 안 된|못·캠/);
    const el = diagFor(level, edge, re.outcome.failures[0]!);
    expect(el.some((l) => /옮겨 걸기|못·캠/.test(l.text)), JSON.stringify(el.map((l) => l.text))).toBe(false);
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
